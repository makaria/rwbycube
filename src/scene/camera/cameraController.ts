import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { CubeFace } from "../../engine/index.ts";
import { CUBE_BOUNDING_RADIUS } from "../cube/cubeGeometry.ts";
import { prefersReducedMotion } from "../reducedMotion.ts";
import { mapViewFaceToCanonical } from "./viewBasis.ts";

export type CameraMode = "orbit" | "free-tumble";

type ArcballModule = typeof import("three/addons/controls/ArcballControls.js");
type ArcballCtor = ArcballModule["ArcballControls"];

export interface CameraControlsLike {
  enabled: boolean;
  minDistance: number;
  maxDistance: number;
  target?: THREE.Vector3;
  update(): void;
  dispose(): void;
  addEventListener(type: "start" | "change", listener: () => void): void;
  removeEventListener(type: "start" | "change", listener: () => void): void;
  setCamera?(camera: THREE.Camera): void;
}

export interface CameraControlsFactory {
  createOrbit: (camera: THREE.PerspectiveCamera, domElement: HTMLElement) => CameraControlsLike;
  loadArcball: (
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    scene: THREE.Scene,
  ) => Promise<CameraControlsLike>;
}

/** 38° vertical FOV feels like a natural ~50mm studio lens without wide-angle distortion. */
export const CAMERA_FOV_DEG = 38;
export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 100;
export const MIN_CAMERA_ZOOM_RATIO = 0.55;
export const MAX_CAMERA_ZOOM_RATIO = 2.1;

/** Default front-top-right isometric view showing R (Ruby), U (Cinder), and F (Blake). */
const DEFAULT_CAMERA_DIR = new THREE.Vector3(1, 0.85, 1.15).normalize();
const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP_VECTOR = new THREE.Vector3(0, 1, 0);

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

export interface CubeCameraRigOptions {
  width: number;
  height: number;
  domElement: HTMLElement;
  scene: THREE.Scene;
  mode?: CameraMode;
  onChange: () => void;
  controlsFactory?: CameraControlsFactory;
}

/**
 * Deep camera rig owning `PerspectiveCamera`, zoom-preserving resize framing,
 * overlay-inset smoothing/clamping, reset-view tweening, view-relative move mapping,
 * and Orbit <-> lazy Arcball controls switching with persisted `enabled` state.
 */
export class CubeCameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly onChange: () => void;
  private readonly controlsFactory: CameraControlsFactory;

  private mode: CameraMode;
  private controls: CameraControlsLike;
  private arcballCtor: ArcballCtor | null = null;
  private modeGeneration = 0;
  private enabled = true;
  private disposed = false;

  private width: number;
  private height: number;
  private idealDistance = 8.2;
  private currentOverlayInsetPx = 0;
  private targetOverlayInsetPx = 0;

  private readonly prevCamPos = new THREE.Vector3();
  private readonly prevCamQuat = new THREE.Quaternion();
  private readonly tweenTarget = new THREE.Vector3();
  private readonly resizeTarget = new THREE.Vector3();
  private readonly resizeOffset = new THREE.Vector3();

  private resetTween: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startUp: THREE.Vector3;
    startTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  constructor(options: CubeCameraRigOptions) {
    this.domElement = options.domElement;
    this.scene = options.scene;
    this.onChange = options.onChange;
    this.mode = options.mode ?? "orbit";
    this.width = Math.max(1, options.width);
    this.height = Math.max(1, options.height);

    this.controlsFactory = options.controlsFactory ?? {
      createOrbit: (camera, domElement) => {
        const orbit = new OrbitControls(camera, domElement);
        orbit.enableDamping = true;
        orbit.dampingFactor = 0.08;
        orbit.enablePan = false;
        return orbit;
      },
      loadArcball: async (camera, domElement, scene) => {
        if (!this.arcballCtor) {
          const mod = await import("three/addons/controls/ArcballControls.js");
          this.arcballCtor = mod.ArcballControls;
        }
        const arcball = new this.arcballCtor(camera, domElement, scene);
        arcball.setGizmosVisible(false);
        arcball.enablePan = false;
        arcball.enableFocus = false;
        arcball.enableAnimations = true;
        arcball.dampingFactor = 8;
        return arcball as unknown as CameraControlsLike;
      },
    };

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV_DEG,
      this.width / this.height,
      CAMERA_NEAR,
      CAMERA_FAR,
    );

    this.controls = this.attachControls(this.controlsFactory.createOrbit(this.camera, this.domElement));
    this.applyResponsiveFraming(this.width, this.height);
    this.camera.position.copy(DEFAULT_CAMERA_DIR).multiplyScalar(this.idealDistance);
    this.camera.lookAt(ORIGIN);
    this.controls.update();

    if (this.mode === "free-tumble") {
      void this.loadAndAttachArcball(this.modeGeneration);
    }
  }

  private readonly handleControlsStart = (): void => {
    this.resetTween = null;
  };

  private readonly handleControlsChange = (): void => {
    this.onChange();
  };

  private attachControls(controls: CameraControlsLike): CameraControlsLike {
    controls.enabled = this.enabled;
    controls.minDistance = this.idealDistance * MIN_CAMERA_ZOOM_RATIO;
    controls.maxDistance = this.idealDistance * MAX_CAMERA_ZOOM_RATIO;
    controls.addEventListener("start", this.handleControlsStart);
    controls.addEventListener("change", this.handleControlsChange);
    return controls;
  }

  private detachControls(): void {
    this.controls.removeEventListener("start", this.handleControlsStart);
    this.controls.removeEventListener("change", this.handleControlsChange);
    this.controls.dispose();
  }

  private async loadAndAttachArcball(generation: number): Promise<void> {
    const nextControls = await this.controlsFactory.loadArcball(
      this.camera,
      this.domElement,
      this.scene,
    );
    if (this.disposed || generation !== this.modeGeneration || this.mode !== "free-tumble") {
      nextControls.dispose();
      return;
    }
    this.detachControls();
    this.controls = this.attachControls(nextControls);
    this.controls.update();
    this.onChange();
  }

  private applyCameraViewOffset(): void {
    if (this.currentOverlayInsetPx > 0.5 && this.width > 0 && this.height > 0) {
      const offsetX = Math.min(this.currentOverlayInsetPx / 2, this.width * 0.28);
      this.camera.setViewOffset(
        this.width,
        this.height,
        offsetX,
        0,
        this.width,
        this.height,
      );
    } else if (this.camera.view) {
      this.camera.clearViewOffset();
    }
  }

  private applyResponsiveFraming(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.applyCameraViewOffset();

    this.idealDistance = computeIdealCameraDistance(this.width, this.height, CAMERA_FOV_DEG);
    this.controls.minDistance = this.idealDistance * MIN_CAMERA_ZOOM_RATIO;
    this.controls.maxDistance = this.idealDistance * MAX_CAMERA_ZOOM_RATIO;
  }

  private getTarget(out: THREE.Vector3): THREE.Vector3 {
    if (this.controls.target) {
      return out.copy(this.controls.target);
    }
    return out.copy(ORIGIN);
  }

  private setTarget(target: THREE.Vector3): void {
    if (this.controls.target) {
      this.controls.target.copy(target);
    }
  }

  getMode(): CameraMode {
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    const generation = ++this.modeGeneration;

    if (mode === "orbit") {
      this.detachControls();
      // Restore +Y up before attaching OrbitControls so it never gets stuck upside down.
      this.camera.up.copy(UP_VECTOR);
      this.camera.lookAt(ORIGIN);
      this.controls = this.attachControls(
        this.controlsFactory.createOrbit(this.camera, this.domElement),
      );
      this.controls.update();
      this.onChange();
      return;
    }

    if (this.arcballCtor) {
      const arcball = new this.arcballCtor(this.camera, this.domElement, this.scene);
      arcball.setGizmosVisible(false);
      arcball.enablePan = false;
      arcball.enableFocus = false;
      arcball.enableAnimations = true;
      arcball.dampingFactor = 8;
      this.detachControls();
      this.controls = this.attachControls(arcball as unknown as CameraControlsLike);
      this.controls.update();
      this.onChange();
    } else {
      void this.loadAndAttachArcball(generation);
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.controls.enabled = enabled;
  }

  resize(width: number, height: number): void {
    const prevIdeal = this.idealDistance;
    this.applyResponsiveFraming(width, height);

    this.getTarget(this.resizeTarget);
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

    if (this.controls.setCamera) {
      this.controls.setCamera(this.camera);
    } else {
      this.controls.update();
    }
  }

  setOverlayInset(insetPx: number): void {
    const next = Math.max(0, insetPx);
    if (next === this.targetOverlayInsetPx && next === this.currentOverlayInsetPx) return;
    this.targetOverlayInsetPx = next;

    if (prefersReducedMotion()) {
      this.currentOverlayInsetPx = next;
      this.applyCameraViewOffset();
    }
    this.onChange();
  }

  resetView(): void {
    const endPos = DEFAULT_CAMERA_DIR.clone().multiplyScalar(this.idealDistance);
    if (prefersReducedMotion()) {
      this.resetTween = null;
      this.camera.position.copy(endPos);
      this.camera.up.copy(UP_VECTOR);
      this.setTarget(ORIGIN);
      this.camera.lookAt(ORIGIN);
      this.controls.update();
      this.onChange();
      return;
    }

    this.resetTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startUp: this.camera.up.clone(),
      startTarget: this.getTarget(new THREE.Vector3()),
      elapsed: 0,
      duration: 0.35,
    };
    this.onChange();
  }

  mapViewFace(viewFace: CubeFace): CubeFace {
    return mapViewFaceToCanonical(viewFace, this.camera.quaternion);
  }

  isAnimating(): boolean {
    return this.resetTween !== null || Math.abs(this.targetOverlayInsetPx - this.currentOverlayInsetPx) > 0.5;
  }

  /**
   * Advances reset tween, overlay-inset smoothing, and controls damping with zero per-frame allocations.
   * Returns `true` when the camera or projection changed this frame.
   */
  update(dt: number): boolean {
    let changed = false;

    if (this.resetTween) {
      this.resetTween.elapsed += dt;
      const t = Math.min(1, this.resetTween.elapsed / this.resetTween.duration);
      const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out
      this.camera.position.lerpVectors(this.resetTween.startPos, this.resetTween.endPos, eased);
      this.camera.up.lerpVectors(this.resetTween.startUp, UP_VECTOR, eased).normalize();
      this.tweenTarget.lerpVectors(this.resetTween.startTarget, ORIGIN, eased);
      this.setTarget(this.tweenTarget);
      if (this.mode === "free-tumble") {
        this.camera.lookAt(ORIGIN);
      }
      if (t >= 1) {
        this.resetTween = null;
      }
      changed = true;
    }

    const overlayDiff = this.targetOverlayInsetPx - this.currentOverlayInsetPx;
    if (Math.abs(overlayDiff) > 0.5) {
      this.currentOverlayInsetPx += overlayDiff * (1 - Math.exp(-14 * dt));
      if (Math.abs(this.targetOverlayInsetPx - this.currentOverlayInsetPx) <= 0.5) {
        this.currentOverlayInsetPx = this.targetOverlayInsetPx;
      }
      this.applyCameraViewOffset();
      changed = true;
    } else if (this.currentOverlayInsetPx !== this.targetOverlayInsetPx) {
      this.currentOverlayInsetPx = this.targetOverlayInsetPx;
      this.applyCameraViewOffset();
      changed = true;
    }

    this.prevCamPos.copy(this.camera.position);
    this.prevCamQuat.copy(this.camera.quaternion);
    this.controls.update();

    const moved =
      this.prevCamPos.distanceToSquared(this.camera.position) > 1e-8 ||
      1 - Math.abs(this.prevCamQuat.dot(this.camera.quaternion)) > 1e-8;

    return changed || moved;
  }

  dispose(): void {
    this.disposed = true;
    this.resetTween = null;
    this.detachControls();
  }
}
