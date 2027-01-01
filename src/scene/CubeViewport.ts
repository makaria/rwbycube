import * as THREE from "three";
import type { CubeFace, CubeState, Move, MoveModifier } from "../engine/index.ts";
import type { CubeTheme } from "../themes/index.ts";
import { CubeCameraController, type CameraMode } from "./camera/cameraController.ts";
import { mapViewFaceToCanonical } from "./camera/viewBasis.ts";
import {
  CUBE_BOUNDING_RADIUS,
  createCubeMeshRig,
  type CubeMeshRig,
} from "./cube/cubeGeometry.ts";
import { CubeMaterialBank } from "./cube/cubeMaterials.ts";
import { HintArrowEffect } from "./hintArrow.ts";
import { CubeDragController } from "./interaction/dragController.ts";
import { SliceAnimator, type CommitMeta, type MoveIntent } from "./sliceAnimator.ts";
import { SolveBurstEffect } from "./solveBurst.ts";
import {
  setupStudioLighting,
  type LightingMode,
  type StudioLightingRig,
} from "./studioLighting.ts";

export interface CubeViewportOptions {
  theme: CubeTheme;
  state: CubeState;
  cameraMode?: CameraMode;
  lightingMode?: LightingMode;
  deferStartup?: boolean;
  onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    animating: boolean,
    meta?: CommitMeta,
  ) => void;
  onDetentCross?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

/** 38° vertical FOV feels like a natural ~50mm studio lens without wide-angle distortion. */
const CAMERA_FOV_DEG = 38;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 100;

export const MIN_CAMERA_ZOOM_RATIO = 0.55;
export const MAX_CAMERA_ZOOM_RATIO = 2.1;

export interface DevicePixelBoxSize {
  readonly inlineSize: number;
  readonly blockSize: number;
}

/**
 * Computes CSS and drawing-buffer pixel dimensions, preferring exact
 * `ResizeObserverEntry.devicePixelContentBoxSize` integers when available
 * and capping effective DPR at `maxDpr`.
 */
export function computeDrawingBufferSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  devicePixelBox?: DevicePixelBoxSize | null,
  maxDpr = 2,
): { cssWidth: number; cssHeight: number; bufferWidth: number; bufferHeight: number } {
  const safeCssW = Math.max(1, Math.round(cssWidth));
  const safeCssH = Math.max(1, Math.round(cssHeight));
  const rawDpr = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const effectiveDpr = Math.min(rawDpr, maxDpr);

  if (devicePixelBox && devicePixelBox.inlineSize > 0 && devicePixelBox.blockSize > 0) {
    const scale = rawDpr > maxDpr ? maxDpr / rawDpr : 1;
    return {
      cssWidth: safeCssW,
      cssHeight: safeCssH,
      bufferWidth: Math.max(1, Math.round(devicePixelBox.inlineSize * scale)),
      bufferHeight: Math.max(1, Math.round(devicePixelBox.blockSize * scale)),
    };
  }

  return {
    cssWidth: safeCssW,
    cssHeight: safeCssH,
    bufferWidth: Math.max(1, Math.round(safeCssW * effectiveDpr)),
    bufferHeight: Math.max(1, Math.round(safeCssH * effectiveDpr)),
  };
}

/**
 * Computes the ideal camera distance for `width x height` so the cube fits comfortably
 * inside both vertical and horizontal FOVs with extra HUD clearance on short viewports.
 */
export function computeIdealCameraDistance(
  width: number,
  height: number,
  fovDeg: number = CAMERA_FOV_DEG,
): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;

  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const limitingHalfFov = Math.min(vFov, hFov) / 2;

  const hudPadding =
    safeH <= 540
      ? 1.32
      : safeH >= 740
        ? 1.15
        : 1.32 - ((safeH - 540) / 200) * (1.32 - 1.15);
  return (CUBE_BOUNDING_RADIUS / Math.sin(limitingHalfFov)) * hudPadding;
}

/**
 * Rescales the current camera distance after a viewport resize so user zoom is preserved
 * relative to the new ideal framing distance.
 */
export function computeRescaledCameraDistance(
  currentDist: number,
  prevIdealDist: number,
  nextIdealDist: number,
): number {
  const ratio =
    prevIdealDist > 0 && currentDist > 1e-4 ? currentDist / prevIdealDist : 1;
  const clampedRatio = Math.max(
    MIN_CAMERA_ZOOM_RATIO,
    Math.min(MAX_CAMERA_ZOOM_RATIO, ratio),
  );
  return nextIdealDist * clampedRatio;
}

/** Default front-top-right isometric view showing R (Ruby), U (Cinder), and F (Blake). */
const DEFAULT_CAMERA_DIR = new THREE.Vector3(1, 0.85, 1.15).normalize();
const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP_VECTOR = new THREE.Vector3(0, 1, 0);

function yieldToMain(): Promise<void> {
  if (typeof window !== "undefined") {
    const win = window as Window & { scheduler?: { yield?: () => Promise<void> } };
    if (win.scheduler && typeof win.scheduler.yield === "function") {
      return win.scheduler.yield();
    }
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Standalone Three.js viewport for rendering and animating the 3x3x3 magic cube.
 * Owns its WebGLRenderer, camera framing, camera controller, slice animator, and demand-driven render loop.
 */
export class CubeViewport {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cameraController: CubeCameraController;
  private readonly lighting: StudioLightingRig;
  private readonly materials: CubeMaterialBank;
  private readonly cubeRig: CubeMeshRig;
  private readonly sliceAnimator: SliceAnimator;
  private readonly dragController: CubeDragController;
  private readonly hintArrow: HintArrowEffect;
  private readonly solveBurst: SolveBurstEffect;

  private readonly resizeObserver: ResizeObserver;
  private readonly prevCamPos = new THREE.Vector3();
  private readonly prevCamQuat = new THREE.Quaternion();
  private readonly tweenTarget = new THREE.Vector3();
  private readonly resizeTarget = new THREE.Vector3();
  private readonly resizeOffset = new THREE.Vector3();
  private readonly onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    animating: boolean,
    meta?: CommitMeta,
  ) => void;
  private readonly onContextLost?: () => void;
  private readonly onContextRestored?: () => void;

  private idealDistance = 8.2;
  private lastWidth = 0;
  private lastHeight = 0;
  private lastBufferWidth = 0;
  private lastBufferHeight = 0;
  private currentOverlayInsetPx = 0;
  private targetOverlayInsetPx = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private needsRender = true;
  private contextLost = false;
  private disposed = false;

  private resetTween: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startUp: THREE.Vector3;
    startTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  constructor(container: HTMLElement, options: CubeViewportOptions) {
    this.container = container;
    this.onStateChange = options.onStateChange;
    this.onContextLost = options.onContextLost;
    this.onContextRestored = options.onContextRestored;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const lightingMode = options.lightingMode ?? "studio";

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, CAMERA_NEAR, CAMERA_FAR);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "default",
    });
    // sRGB + NeutralToneMapping preserves exact RWBY palette colors without shifting yellows/whites.
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping =
      lightingMode === "unlit" ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Set drawing-buffer dimensions explicitly in integer device pixels (DPR capped at 2).
    const initialSize = computeDrawingBufferSize(width, height, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(initialSize.bufferWidth, initialSize.bufferHeight, false);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.lighting = setupStudioLighting(this.scene, this.renderer, lightingMode, {
      deferEnvironmentBake: options.deferStartup,
    });
    this.materials = new CubeMaterialBank(options.theme, {
      maxAnisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
      lightingMode,
      onTextureReady: () => {
        if (this.disposed || !this.cubeRig) return;
        this.cubeRig.syncMaterials(this.materials);
        this.requestRender();
      },
    });
    this.cubeRig = createCubeMeshRig(
      options.state,
      this.materials,
      options.theme.stickerGap ?? 1,
    );
    this.scene.add(this.cubeRig.cubeGroup);
    this.hintArrow = new HintArrowEffect(this.cubeRig.cubeGroup);
    this.solveBurst = new SolveBurstEffect(this.scene);

    this.sliceAnimator = new SliceAnimator(this.cubeRig, options.state, (nextState, move, meta) => {
      this.onStateChange?.(nextState, move, this.sliceAnimator.isAnimating(), meta);
    });

    this.cameraController = new CubeCameraController(
      this.camera,
      this.renderer.domElement,
      this.scene,
      {
        mode: options.cameraMode ?? "orbit",
        onStart: this.handleControlsStart,
        onChange: this.handleControlsChange,
      },
    );

    this.dragController = new CubeDragController({
      domElement: this.renderer.domElement,
      camera: this.camera,
      cubeRig: this.cubeRig,
      sliceAnimator: this.sliceAnimator,
      cameraController: this.cameraController,
      requestRender: this.requestRender,
      onDetentCross: options.onDetentCross,
    });

    this.lastWidth = initialSize.cssWidth;
    this.lastHeight = initialSize.cssHeight;
    this.lastBufferWidth = initialSize.bufferWidth;
    this.lastBufferHeight = initialSize.bufferHeight;
    this.updateResponsiveFraming(initialSize.cssWidth, initialSize.cssHeight);
    this.camera.position.copy(DEFAULT_CAMERA_DIR).multiplyScalar(this.idealDistance);
    this.camera.lookAt(ORIGIN);
    this.cameraController.update();

    this.renderer.domElement.addEventListener("dblclick", this.handleDoubleClick);
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const devBox = entry.devicePixelContentBoxSize?.[0] ?? null;
      this.resize(entry.contentRect.width, entry.contentRect.height, devBox);
    });
    try {
      this.resizeObserver.observe(container, { box: "device-pixel-content-box" });
    } catch {
      this.resizeObserver.observe(container);
    }

    window.addEventListener("resize", this.handleViewportResize);
    window.addEventListener("orientationchange", this.handleViewportResize);
    window.visualViewport?.addEventListener("resize", this.handleViewportResize);

    if (!options.deferStartup) {
      this.requestRender();
    }
  }

  /**
   * Staged async factory that yields between scene creation, PMREM baking, and shader
   * compilation to keep the main thread responsive during startup.
   */
  static async create(
    container: HTMLElement,
    options: CubeViewportOptions,
    isCancelled?: () => boolean,
  ): Promise<CubeViewport | null> {
    if (isCancelled?.()) return null;

    const viewport = new CubeViewport(container, { ...options, deferStartup: true });
    try {
      await yieldToMain();
      if (isCancelled?.()) {
        viewport.dispose();
        return null;
      }

      viewport.lighting.warmEnvironment();

      await yieldToMain();
      if (isCancelled?.()) {
        viewport.dispose();
        return null;
      }

      if (typeof viewport.renderer.compileAsync === "function") {
        await viewport.renderer.compileAsync(viewport.scene, viewport.camera);
        if (isCancelled?.()) {
          viewport.dispose();
          return null;
        }
      }

      viewport.requestRender();
      return viewport;
    } catch (err) {
      viewport.dispose();
      throw err;
    }
  }

  private applyCameraViewOffset(): void {
    if (this.currentOverlayInsetPx > 0.5 && this.lastWidth > 0 && this.lastHeight > 0) {
      const offsetX = Math.min(this.currentOverlayInsetPx / 2, this.lastWidth * 0.28);
      this.camera.setViewOffset(
        this.lastWidth,
        this.lastHeight,
        offsetX,
        0,
        this.lastWidth,
        this.lastHeight,
      );
    } else if (this.camera.view) {
      this.camera.clearViewOffset();
    }
  }

  private updateResponsiveFraming(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.applyCameraViewOffset();

    this.idealDistance = computeIdealCameraDistance(safeW, safeH, CAMERA_FOV_DEG);
    this.cameraController.setDistanceBounds(
      this.idealDistance * MIN_CAMERA_ZOOM_RATIO,
      this.idealDistance * MAX_CAMERA_ZOOM_RATIO,
    );
  }

  private resize(
    width: number,
    height: number,
    devicePixelBox: DevicePixelBoxSize | null = null,
  ): void {
    if (this.disposed) return;
    const { cssWidth, cssHeight, bufferWidth, bufferHeight } = computeDrawingBufferSize(
      width,
      height,
      window.devicePixelRatio || 1,
      devicePixelBox,
    );

    if (
      cssWidth === this.lastWidth &&
      cssHeight === this.lastHeight &&
      bufferWidth === this.lastBufferWidth &&
      bufferHeight === this.lastBufferHeight
    ) {
      return;
    }

    const prevIdeal = this.idealDistance;
    this.lastWidth = cssWidth;
    this.lastHeight = cssHeight;
    this.lastBufferWidth = bufferWidth;
    this.lastBufferHeight = bufferHeight;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(bufferWidth, bufferHeight, false);
    this.updateResponsiveFraming(cssWidth, cssHeight);

    this.cameraController.getTarget(this.resizeTarget);
    this.resizeOffset.copy(this.camera.position).sub(this.resizeTarget);
    if (this.resizeOffset.lengthSq() > 1e-8) {
      const nextDist = computeRescaledCameraDistance(
        this.resizeOffset.length(),
        prevIdeal,
        this.idealDistance,
      );
      this.resizeOffset.setLength(nextDist);
      this.camera.position.copy(this.resizeTarget).add(this.resizeOffset);
    }

    if (this.resetTween) {
      this.resetTween.endPos.copy(DEFAULT_CAMERA_DIR).multiplyScalar(this.idealDistance);
    }

    this.cameraController.syncAfterResize();
    this.dragController.invalidateRect();
    this.requestRender();
  }

  private readonly handleViewportResize = (): void => {
    this.resize(this.container.clientWidth, this.container.clientHeight);
  };

  private readonly handleControlsStart = (): void => {
    this.resetTween = null;
  };

  private readonly handleControlsChange = (): void => {
    this.requestRender();
  };

  private readonly handleDoubleClick = (): void => {
    this.resetCamera();
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onContextLost?.();
  };

  private readonly handleContextRestored = (): void => {
    if (this.disposed) return;
    this.contextLost = false;
    this.lighting.rebakeEnvironment();
    this.onContextRestored?.();
    this.requestRender();
  };

  readonly requestRender = (): void => {
    if (this.disposed || this.contextLost) return;
    this.needsRender = true;
    if (this.rafId === null) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  private readonly renderFrame = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed || this.contextLost) return;

    // Clamp delta time to 50ms so switching browser tabs never causes a huge tween jump.
    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;

    if (this.resetTween) {
      this.resetTween.elapsed += dt;
      const t = Math.min(1, this.resetTween.elapsed / this.resetTween.duration);
      const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out
      this.camera.position.lerpVectors(this.resetTween.startPos, this.resetTween.endPos, eased);
      this.camera.up.lerpVectors(this.resetTween.startUp, UP_VECTOR, eased).normalize();
      this.tweenTarget.lerpVectors(this.resetTween.startTarget, ORIGIN, eased);
      this.cameraController.setTarget(this.tweenTarget);
      if (this.cameraController.getMode() === "free-tumble") {
        this.camera.lookAt(ORIGIN);
      }
      if (t >= 1) {
        this.resetTween = null;
      }
      this.needsRender = true;
    }

    let overlayAnimating = false;
    const overlayDiff = this.targetOverlayInsetPx - this.currentOverlayInsetPx;
    if (Math.abs(overlayDiff) > 0.5) {
      this.currentOverlayInsetPx += overlayDiff * (1 - Math.exp(-14 * dt));
      if (Math.abs(this.targetOverlayInsetPx - this.currentOverlayInsetPx) <= 0.5) {
        this.currentOverlayInsetPx = this.targetOverlayInsetPx;
      } else {
        overlayAnimating = true;
      }
      this.applyCameraViewOffset();
      this.needsRender = true;
    } else if (this.currentOverlayInsetPx !== this.targetOverlayInsetPx) {
      this.currentOverlayInsetPx = this.targetOverlayInsetPx;
      this.applyCameraViewOffset();
      this.needsRender = true;
    }

    const sliceMoved = this.sliceAnimator.update(dt);
    const hintMoved = this.hintArrow.update(dt);
    const burstMoved = this.solveBurst.update(dt);

    this.prevCamPos.copy(this.camera.position);
    this.prevCamQuat.copy(this.camera.quaternion);
    this.cameraController.update();

    // Stop requesting frames once damping and slice animations settle so idle GPU drops to 0%.
    const moved =
      this.prevCamPos.distanceToSquared(this.camera.position) > 1e-8 ||
      1 - Math.abs(this.prevCamQuat.dot(this.camera.quaternion)) > 1e-8;

    if (this.needsRender || moved || sliceMoved || burstMoved || hintMoved) {
      this.hintArrow.updateCamera(this.camera);
      this.lighting.updateShadow(this.camera);
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }

    if (
      moved ||
      overlayAnimating ||
      this.resetTween !== null ||
      this.sliceAnimator.isAnimating() ||
      this.hintArrow.isActive() ||
      this.solveBurst.isActive()
    ) {
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  getCubeState(): CubeState {
    return this.sliceAnimator.getState();
  }

  isAnimating(): boolean {
    return this.sliceAnimator.isAnimating();
  }

  enqueueMove(
    move: Move,
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void {
    this.sliceAnimator.enqueueMove(move, durationSec, options);
    this.requestRender();
  }

  enqueueMoves(
    moves: readonly Move[],
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void {
    if (moves.length === 0) return;
    this.sliceAnimator.enqueueMoves(moves, durationSec, options);
    this.requestRender();
  }

  enqueueViewMove(
    viewFace: CubeFace,
    modifier: MoveModifier = "",
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void {
    const canonicalFace = mapViewFaceToCanonical(viewFace, this.camera.quaternion);
    this.enqueueMove(`${canonicalFace}${modifier}` as Move, durationSec, options);
  }

  resetCube(state: CubeState): void {
    this.sliceAnimator.syncState(state);
    this.onStateChange?.(state, null, false);
    this.requestRender();
  }

  setTheme(theme: CubeTheme): void {
    this.materials.applyTheme(theme, () => {
      this.cubeRig.syncMaterials(this.materials);
      this.requestRender();
    });
    this.cubeRig.setStickerGap(theme.stickerGap ?? 1);
    this.cubeRig.syncMaterials(this.materials);
    this.requestRender();
  }

  alignCentersSmoothly(durationSec?: number): void {
    if (this.sliceAnimator.alignCentersSmoothly(durationSec)) {
      this.requestRender();
    }
  }

  triggerSolveBurst(theme: CubeTheme): void {
    this.solveBurst.trigger(theme);
    this.requestRender();
  }

  setHintMove(move: Move | null): void {
    this.hintArrow.setMove(move);
    this.hintArrow.updateCamera(this.camera);
    this.requestRender();
  }

  setHorizontalOverlayInset(insetPx: number): void {
    const next = Math.max(0, insetPx);
    if (next === this.targetOverlayInsetPx && next === this.currentOverlayInsetPx) return;
    this.targetOverlayInsetPx = next;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      this.currentOverlayInsetPx = next;
      this.applyCameraViewOffset();
    }
    this.requestRender();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraController.setMode(mode);
    this.requestRender();
  }

  setLightingMode(mode: LightingMode): void {
    this.lighting.setMode(mode);
    this.materials.setLightingMode(mode);
    this.cubeRig.syncMaterials(this.materials);
    this.renderer.toneMapping =
      mode === "unlit" ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    this.requestRender();
  }

  resetCamera(): void {
    const endPos = DEFAULT_CAMERA_DIR.clone().multiplyScalar(this.idealDistance);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      this.resetTween = null;
      this.camera.position.copy(endPos);
      this.camera.up.copy(UP_VECTOR);
      this.cameraController.setTarget(ORIGIN);
      this.camera.lookAt(ORIGIN);
      this.cameraController.update();
      this.requestRender();
      return;
    }

    this.resetTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startUp: this.camera.up.clone(),
      startTarget: this.cameraController.getTarget(new THREE.Vector3()),
      elapsed: 0,
      duration: 0.35,
    };
    this.requestRender();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver.disconnect();
    window.removeEventListener("resize", this.handleViewportResize);
    window.removeEventListener("orientationchange", this.handleViewportResize);
    window.visualViewport?.removeEventListener("resize", this.handleViewportResize);
    this.renderer.domElement.removeEventListener("dblclick", this.handleDoubleClick);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );

    this.dragController.dispose();
    this.hintArrow.dispose();
    this.sliceAnimator.dispose();
    this.solveBurst.dispose();
    this.cameraController.dispose();
    this.cubeRig.dispose();
    this.materials.dispose();
    this.lighting.dispose();
    this.renderer.dispose();
    if (!this.contextLost) {
      this.renderer.forceContextLoss();
    }

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
