import * as THREE from "three";
import { ArcballControls } from "three/addons/controls/ArcballControls.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type CameraMode = "orbit" | "free-tumble";

const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3(0, 0, 0);

/**
 * Manages switching between standard `OrbitControls` (default, keeps +Y upright)
 * and `ArcballControls` (`free-tumble`, removes pole lock).
 */
export class CubeCameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly onStart: () => void;
  private readonly onChange: () => void;

  private mode: CameraMode;
  private controls: OrbitControls | ArcballControls;
  private minDistance = 3;
  private maxDistance = 20;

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
    this.controls = this.createControls(this.mode);
  }

  private createControls(mode: CameraMode): OrbitControls | ArcballControls {
    if (mode === "free-tumble") {
      const arcball = new ArcballControls(this.camera, this.domElement, this.scene);
      arcball.setGizmosVisible(false);
      arcball.enablePan = false;
      arcball.enableFocus = false;
      arcball.enableAnimations = true;
      arcball.dampingFactor = 18;
      arcball.minDistance = this.minDistance;
      arcball.maxDistance = this.maxDistance;
      arcball.addEventListener("start", this.onStart);
      arcball.addEventListener("change", this.onChange);
      return arcball;
    }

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
    this.detachControls();
    this.mode = mode;

    // Restore +Y up before attaching OrbitControls so it never gets stuck upside down.
    if (mode === "orbit") {
      this.camera.up.copy(UP_VECTOR);
      this.camera.lookAt(ORIGIN);
    }

    this.controls = this.createControls(mode);
    this.controls.update();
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

  dispose(): void {
    this.detachControls();
  }
}
