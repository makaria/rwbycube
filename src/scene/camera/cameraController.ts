import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type CameraMode = "orbit" | "free-tumble";

type ArcballModule = typeof import("three/addons/controls/ArcballControls.js");
type ArcballCtor = ArcballModule["ArcballControls"];

interface CameraControlsLike {
  enabled: boolean;
  minDistance: number;
  maxDistance: number;
  update(): void;
  dispose(): void;
  addEventListener(type: "start" | "change", listener: () => void): void;
  removeEventListener(type: "start" | "change", listener: () => void): void;
  setCamera?(camera: THREE.Camera): void;
}

const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3(0, 0, 0);

/**
 * Manages switching between standard `OrbitControls` (default, keeps +Y upright)
 * and lazily loaded `ArcballControls` (`free-tumble`, removes pole lock).
 */
export class CubeCameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly onStart: () => void;
  private readonly onChange: () => void;

  private mode: CameraMode;
  private controls: CameraControlsLike;
  private arcballCtor: ArcballCtor | null = null;
  private modeGeneration = 0;
  private minDistance = 3;
  private maxDistance = 20;
  private disposed = false;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    scene: THREE.Scene,
    options: { mode?: CameraMode; onStart: () => void; onChange: () => void },
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.scene = scene;
    this.onStart = options.onStart;
    this.onChange = options.onChange;
    this.mode = options.mode ?? "orbit";
    this.controls = this.createOrbitControls();
    if (this.mode === "free-tumble") {
      void this.loadAndAttachArcball(this.modeGeneration);
    }
  }

  private createOrbitControls(): OrbitControls {
    const orbit = new OrbitControls(this.camera, this.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.enablePan = false;
    orbit.minDistance = this.minDistance;
    orbit.maxDistance = this.maxDistance;
    orbit.addEventListener("start", this.onStart);
    orbit.addEventListener("change", this.onChange);
    return orbit;
  }

  private createArcballControls(ArcballControlsCtor: ArcballCtor): CameraControlsLike {
    const arcball = new ArcballControlsCtor(this.camera, this.domElement, this.scene);
    arcball.setGizmosVisible(false);
    arcball.enablePan = false;
    arcball.enableFocus = false;
    arcball.enableAnimations = true;
    arcball.dampingFactor = 18;
    arcball.minDistance = this.minDistance;
    arcball.maxDistance = this.maxDistance;
    arcball.addEventListener("start", this.onStart);
    arcball.addEventListener("change", this.onChange);
    return arcball as unknown as CameraControlsLike;
  }

  private async loadAndAttachArcball(generation: number): Promise<void> {
    if (!this.arcballCtor) {
      const mod = await import("three/addons/controls/ArcballControls.js");
      this.arcballCtor = mod.ArcballControls;
    }
    if (this.disposed || generation !== this.modeGeneration || this.mode !== "free-tumble") {
      return;
    }
    this.detachControls();
    this.controls = this.createArcballControls(this.arcballCtor);
    this.controls.update();
    this.onChange();
  }

  private detachControls(): void {
    this.controls.removeEventListener("start", this.onStart);
    this.controls.removeEventListener("change", this.onChange);
    this.controls.dispose();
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
      this.controls = this.createOrbitControls();
      this.controls.update();
      return;
    }

    if (this.arcballCtor) {
      this.detachControls();
      this.controls = this.createArcballControls(this.arcballCtor);
      this.controls.update();
    } else {
      void this.loadAndAttachArcball(generation);
    }
  }

  setDistanceBounds(minDistance: number, maxDistance: number): void {
    this.minDistance = minDistance;
    this.maxDistance = maxDistance;
    this.controls.minDistance = minDistance;
    this.controls.maxDistance = maxDistance;
  }

  getTarget(out: THREE.Vector3): THREE.Vector3 {
    if (this.controls instanceof OrbitControls) {
      return out.copy(this.controls.target);
    }
    return out.copy(ORIGIN);
  }

  setTarget(target: THREE.Vector3): void {
    if (this.controls instanceof OrbitControls) {
      this.controls.target.copy(target);
    }
  }

  setEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  update(): void {
    this.controls.update();
  }

  syncAfterResize(): void {
    if (this.controls instanceof OrbitControls) {
      this.controls.update();
    } else {
      this.controls.setCamera?.(this.camera);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.detachControls();
  }
}
