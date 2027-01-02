import * as THREE from "three";
import type { CubeFace, CubeState, Move, MoveModifier } from "../engine/index.ts";
import type { CubeTheme } from "../themes/index.ts";
import {
  CubeCameraRig,
  MAX_CAMERA_ZOOM_RATIO,
  MIN_CAMERA_ZOOM_RATIO,
  computeIdealCameraDistance,
  computeRescaledCameraDistance,
  type CameraMode,
} from "./camera/cameraController.ts";
import { CubeAppearance } from "./cube/cubeAppearance.ts";
import { HintArrowEffect } from "./hintArrow.ts";
import { CubeDragController } from "./interaction/dragController.ts";
import { SliceAnimator, type CommitMeta, type MoveIntent } from "./sliceAnimator.ts";
import { SolveBurstEffect } from "./solveBurst.ts";
import {
  setupStudioLighting,
  type LightingMode,
  type StudioLightingRig,
} from "./studioLighting.ts";

export {
  MAX_CAMERA_ZOOM_RATIO,
  MIN_CAMERA_ZOOM_RATIO,
  computeIdealCameraDistance,
  computeRescaledCameraDistance,
};

export interface CubeViewportOptions {
  theme: CubeTheme;
  state: CubeState;
  cameraMode?: CameraMode;
  lightingMode?: LightingMode;
  deferStartup?: boolean;
  onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    meta?: CommitMeta,
  ) => void;
  onDetentCross?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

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
 * Standalone Three.js viewport orchestrating lighting, `CubeCameraRig`, `CubeAppearance`,
 * `SliceAnimator`, `CubeDragController`, effects, and the demand-driven render loop.
 */
export class CubeViewport {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cameraRig: CubeCameraRig;
  private readonly lighting: StudioLightingRig;
  private readonly appearance: CubeAppearance;
  private readonly sliceAnimator: SliceAnimator;
  private readonly dragController: CubeDragController;
  private readonly hintArrow: HintArrowEffect;
  private readonly solveBurst: SolveBurstEffect;
  private readonly resizeObserver: ResizeObserver;

  private readonly onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    meta?: CommitMeta,
  ) => void;
  private readonly onContextLost?: () => void;
  private readonly onContextRestored?: () => void;

  private lastWidth = 0;
  private lastHeight = 0;
  private lastBufferWidth = 0;
  private lastBufferHeight = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private needsRender = true;
  private contextLost = false;
  private disposed = false;

  constructor(container: HTMLElement, options: CubeViewportOptions) {
    this.container = container;
    this.onStateChange = options.onStateChange;
    this.onContextLost = options.onContextLost;
    this.onContextRestored = options.onContextRestored;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const lightingMode = options.lightingMode ?? "studio";

    this.scene = new THREE.Scene();
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "default",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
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

    this.appearance = new CubeAppearance({
      state: options.state,
      theme: options.theme,
      lightingMode,
      maxAnisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
      onVisualChange: this.requestRender,
    });
    this.scene.add(this.appearance.rig.cubeGroup);
    this.hintArrow = new HintArrowEffect(this.appearance.rig.cubeGroup);
    this.solveBurst = new SolveBurstEffect(this.scene);

    this.sliceAnimator = new SliceAnimator(
      this.appearance.rig,
      options.state,
      (nextState, move, meta) => {
        this.onStateChange?.(nextState, move, meta);
      },
    );

    this.cameraRig = new CubeCameraRig({
      width: initialSize.cssWidth,
      height: initialSize.cssHeight,
      domElement: this.renderer.domElement,
      scene: this.scene,
      mode: options.cameraMode ?? "orbit",
      onChange: this.requestRender,
    });

    this.dragController = new CubeDragController({
      domElement: this.renderer.domElement,
      camera: this.cameraRig.camera,
      cubeRig: this.appearance.rig,
      sliceAnimator: this.sliceAnimator,
      onCameraEnabledChange: (enabled) => this.cameraRig.setEnabled(enabled),
      requestRender: this.requestRender,
      onDetentCross: options.onDetentCross,
      getHoverHalfExtent: () => this.appearance.getHoverHalfExtent(),
    });

    this.lastWidth = initialSize.cssWidth;
    this.lastHeight = initialSize.cssHeight;
    this.lastBufferWidth = initialSize.bufferWidth;
    this.lastBufferHeight = initialSize.bufferHeight;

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
        await viewport.renderer.compileAsync(viewport.scene, viewport.cameraRig.camera);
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

    this.lastWidth = cssWidth;
    this.lastHeight = cssHeight;
    this.lastBufferWidth = bufferWidth;
    this.lastBufferHeight = bufferHeight;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(bufferWidth, bufferHeight, false);
    this.cameraRig.resize(cssWidth, cssHeight);
    this.dragController.invalidateRect();
    this.requestRender();
  }

  private readonly handleViewportResize = (): void => {
    this.resize(this.container.clientWidth, this.container.clientHeight);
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

    const sliceMoved = this.sliceAnimator.update(dt);
    const hintMoved = this.hintArrow.update(dt);
    const burstMoved = this.solveBurst.update(dt);
    const cameraMoved = this.cameraRig.update(dt);

    if (this.needsRender || cameraMoved || sliceMoved || burstMoved || hintMoved) {
      this.hintArrow.updateCamera(this.cameraRig.camera);
      this.lighting.updateShadow(this.cameraRig.camera);
      this.renderer.render(this.scene, this.cameraRig.camera);
      this.needsRender = false;
    }

    if (
      cameraMoved ||
      this.cameraRig.isAnimating() ||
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
    const canonicalFace = this.cameraRig.mapViewFace(viewFace);
    this.enqueueMove(`${canonicalFace}${modifier}` as Move, durationSec, options);
  }

  resetCube(state: CubeState): void {
    this.sliceAnimator.syncState(state);
    this.onStateChange?.(state, null);
    this.requestRender();
  }

  setTheme(theme: CubeTheme): void {
    this.appearance.applyTheme(theme);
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
    this.hintArrow.updateCamera(this.cameraRig.camera);
    this.requestRender();
  }

  setHorizontalOverlayInset(insetPx: number): void {
    this.cameraRig.setOverlayInset(insetPx);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraRig.setMode(mode);
  }

  setLightingMode(mode: LightingMode): void {
    this.lighting.setMode(mode);
    this.appearance.setLightingMode(mode);
  }

  resetCamera(): void {
    this.cameraRig.resetView();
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
    this.cameraRig.dispose();
    this.appearance.dispose();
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
