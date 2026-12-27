import * as THREE from "three";
import type { CubeFace, CubeState, Move, MoveModifier } from "../engine/index.ts";
import type { CubeTheme } from "../themes/index.ts";
import { SliceAnimator, type CommitMeta } from "./animation/sliceAnimator.ts";
import { CubeCameraController, type CameraMode } from "./camera/cameraController.ts";
import { mapViewFaceToCanonical } from "./camera/viewBasis.ts";
import {
  CUBE_BOUNDING_RADIUS,
  createCubeMeshRig,
  type CubeMeshRig,
} from "./cube/cubeGeometry.ts";
import { CubeMaterialBank } from "./cube/cubeMaterials.ts";
import { SolveBurstEffect } from "./effects/solveBurst.ts";
import { CubeDragController } from "./interaction/dragController.ts";
import {
  setupStudioLighting,
  type LightingMode,
  type StudioLightingRig,
} from "./lighting/studioLighting.ts";

export interface CubeViewportOptions {
  theme: CubeTheme;
  state: CubeState;
  cameraMode?: CameraMode;
  lightingMode?: LightingMode;
  showFaceLabels?: boolean;
  onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    animating: boolean,
    meta?: CommitMeta,
  ) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

/** 38° vertical FOV feels like a natural ~50mm studio lens without wide-angle distortion. */
const CAMERA_FOV_DEG = 38;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 100;

/** Default front-top-right isometric view showing R (Ruby), U (Cinder), and F (Blake). */
const DEFAULT_CAMERA_DIR = new THREE.Vector3(1, 0.85, 1.15).normalize();
const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP_VECTOR = new THREE.Vector3(0, 1, 0);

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
  private readonly solveBurst: SolveBurstEffect;

  private readonly resizeObserver: ResizeObserver;
  private readonly prevCamPos = new THREE.Vector3();
  private readonly prevCamQuat = new THREE.Quaternion();
  private readonly tweenTarget = new THREE.Vector3();
  private readonly onStateChange?: (
    state: CubeState,
    lastMove: Move | null,
    animating: boolean,
    meta?: CommitMeta,
  ) => void;
  private readonly onContextLost?: () => void;
  private readonly onContextRestored?: () => void;

  private idealDistance = 8.2;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private needsRender = true;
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
      powerPreference: "high-performance",
    });
    // sRGB + NeutralToneMapping preserves exact RWBY palette colors without shifting yellows/whites.
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping =
      lightingMode === "unlit" ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Cap DPR at 2 so 3x mobile displays don't render 9x pixels unnecessarily.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.lighting = setupStudioLighting(this.scene, this.renderer, lightingMode);
    this.materials = new CubeMaterialBank(options.theme, {
      showFaceLabels: options.showFaceLabels,
      maxAnisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
      lightingMode,
    });
    this.cubeRig = createCubeMeshRig(options.state, this.materials);
    this.scene.add(this.cubeRig.cubeGroup);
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
    });

    this.updateResponsiveFraming(width, height);
    this.camera.position.copy(DEFAULT_CAMERA_DIR).multiplyScalar(this.idealDistance);
    this.camera.lookAt(ORIGIN);
    this.cameraController.update();

    this.renderer.domElement.addEventListener("dblclick", this.handleDoubleClick);
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      this.resize(entry.contentRect.width, entry.contentRect.height);
    });
    this.resizeObserver.observe(container);

    this.requestRender();
  }

  private updateResponsiveFraming(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Frame against min(vFOV, hFOV) so tall portrait phones (375x812) never clip left/right edges.
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const limitingHalfFov = Math.min(vFov, hFov) / 2;

    this.idealDistance = (CUBE_BOUNDING_RADIUS / Math.sin(limitingHalfFov)) * 1.12;
    this.cameraController.setDistanceBounds(this.idealDistance * 0.55, this.idealDistance * 2.1);
  }

  private resize(width: number, height: number): void {
    if (this.disposed) return;
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(safeW, safeH, false);
    this.updateResponsiveFraming(safeW, safeH);
    this.requestRender();
  }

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
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onContextLost?.();
  };

  private readonly handleContextRestored = (): void => {
    this.onContextRestored?.();
    this.requestRender();
  };

  readonly requestRender = (): void => {
    if (this.disposed) return;
    this.needsRender = true;
    if (this.rafId === null) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  private readonly renderFrame = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed) return;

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

    const sliceMoved = this.sliceAnimator.update(dt);
    const burstMoved = this.solveBurst.update(dt);

    this.prevCamPos.copy(this.camera.position);
    this.prevCamQuat.copy(this.camera.quaternion);
    this.cameraController.update();

    // Stop requesting frames once damping and slice animations settle so idle GPU drops to 0%.
    const moved =
      this.prevCamPos.distanceToSquared(this.camera.position) > 1e-8 ||
      1 - Math.abs(this.prevCamQuat.dot(this.camera.quaternion)) > 1e-8;

    if (this.needsRender || moved || sliceMoved || burstMoved) {
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }

    if (
      moved ||
      this.resetTween !== null ||
      this.sliceAnimator.isAnimating() ||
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

  enqueueMove(move: Move, durationSec?: number): void {
    this.sliceAnimator.enqueueMove(move, durationSec);
    this.requestRender();
  }

  enqueueMoves(moves: readonly Move[], durationSec?: number): void {
    if (moves.length === 0) return;
    this.sliceAnimator.enqueueMoves(moves, durationSec);
    this.requestRender();
  }

  enqueueViewMove(viewFace: CubeFace, modifier: MoveModifier = "", durationSec?: number): void {
    const canonicalFace = mapViewFaceToCanonical(viewFace, this.camera.quaternion);
    this.enqueueMove(`${canonicalFace}${modifier}` as Move, durationSec);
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
    this.cubeRig.syncMaterials(this.materials);
    this.requestRender();
  }

  setShowFaceLabels(enabled: boolean): void {
    this.materials.setShowFaceLabels(enabled, () => {
      this.cubeRig.syncMaterials(this.materials);
      this.requestRender();
    });
    this.cubeRig.syncMaterials(this.materials);
    this.requestRender();
  }

  triggerSolveBurst(theme: CubeTheme): void {
    this.solveBurst.trigger(theme);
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
    this.renderer.domElement.removeEventListener("dblclick", this.handleDoubleClick);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );

    this.dragController.dispose();
    this.sliceAnimator.dispose();
    this.solveBurst.dispose();
    this.cameraController.dispose();
    this.cubeRig.dispose();
    this.materials.dispose();
    this.lighting.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
