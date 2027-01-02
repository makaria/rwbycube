import * as THREE from "three";
import { FACE_NORMALS, type GridVector3 } from "../../engine/index.ts";
import type { CubeMeshRig } from "../cube/cubeGeometry.ts";
import type { SliceAnimator } from "../sliceAnimator.ts";
import {
  findMoveForSlice,
  resolveDragSlice,
  snapNormalToFace,
  type DragSliceCandidate,
} from "./dragMath.ts";

type DragPhase = "IDLE" | "DRAG_PENDING" | "DRAG_SLICE";

const MOUSE_DRAG_THRESHOLD_PX = 7;
const TOUCH_DRAG_THRESHOLD_PX = 10;
const COMMIT_ANGLE_RAD = 0.40; // ~23°
const FLICK_VELOCITY_RAD_S = 2.0;
const DOUBLE_TURN_ANGLE_RAD = 2.25; // ~129°
const DOUBLE_TURN_FLICK_ANGLE_RAD = 1.55;
const DOUBLE_TURN_FLICK_VELOCITY_RAD_S = 5.5;
const VELOCITY_BUFFER_SIZE = 8;
const VELOCITY_WINDOW_MS = 75;
const VELOCITY_STALE_MS = 35;

export interface PointerSurface {
  style: { cursor: string };
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
  setPointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
  releasePointerCapture?(pointerId: number): void;
}

/**
 * Explicit state machine (`IDLE -> DRAG_PENDING -> DRAG_SLICE`) bridging Three.js Raycaster
 * pointer hits with `SliceAnimator` and a narrow camera-lock callback.
 */
export class CubeDragController {
  private readonly domElement: PointerSurface;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cubeRig: CubeMeshRig;
  private readonly sliceAnimator: SliceAnimator;
  private readonly onCameraEnabledChange: (enabled: boolean) => void;
  private readonly requestRender: () => void;
  private readonly onDetentCross?: () => void;
  private readonly getHoverHalfExtent: () => number;
  private readonly now: () => number;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly worldNormal = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();
  private readonly hitPoint = new THREE.Vector3();
  private readonly hoverBox = new THREE.Box3(
    new THREE.Vector3(-1.475, -1.475, -1.475),
    new THREE.Vector3(1.475, 1.475, 1.475),
  );
  private readonly sampleTimes = new Float64Array(VELOCITY_BUFFER_SIZE);
  private readonly sampleAngles = new Float64Array(VELOCITY_BUFFER_SIZE);

  private phase: DragPhase = "IDLE";
  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startMs = 0;
  private lastAngle = 0;
  private sampleCount = 0;
  private sampleHead = 0;
  private crossedDetent = false;
  private cubiePos: GridVector3 = [0, 0, 0];
  private faceNormal: GridVector3 = [0, 0, 1];
  private sliceCandidate: DragSliceCandidate | null = null;
  private cachedRect: { left: number; top: number; width: number; height: number } | null = null;

  constructor(options: {
    domElement: PointerSurface;
    camera: THREE.PerspectiveCamera;
    cubeRig: CubeMeshRig;
    sliceAnimator: SliceAnimator;
    onCameraEnabledChange: (enabled: boolean) => void;
    requestRender: () => void;
    onDetentCross?: () => void;
    getHoverHalfExtent?: () => number;
    now?: () => number;
  }) {
    this.domElement = options.domElement;
    this.camera = options.camera;
    this.cubeRig = options.cubeRig;
    this.sliceAnimator = options.sliceAnimator;
    this.onCameraEnabledChange = options.onCameraEnabledChange;
    this.requestRender = options.requestRender;
    this.onDetentCross = options.onDetentCross;
    this.getHoverHalfExtent = options.getHoverHalfExtent ?? (() => this.cubeRig.getHoverHalfExtent());
    this.now = options.now ?? (() => performance.now());

    // Capture-phase pointerdown runs before OrbitControls/ArcballControls so cube hits preempt orbiting.
    this.domElement.addEventListener("pointerdown", this.handlePointerDown as EventListener, {
      capture: true,
    });
    this.domElement.addEventListener("pointermove", this.handlePointerMove as EventListener);
    this.domElement.addEventListener("pointerup", this.handlePointerUp as EventListener);
    this.domElement.addEventListener("pointercancel", this.handlePointerCancel as EventListener);
  }

  invalidateRect(): void {
    this.cachedRect = null;
  }

  private getElementRect(): { left: number; top: number; width: number; height: number } {
    if (!this.cachedRect) {
      this.cachedRect = this.domElement.getBoundingClientRect();
    }
    return this.cachedRect;
  }

  private updateRaycaster(clientX: number, clientY: number, forceFreshRect = false): boolean {
    if (forceFreshRect) {
      this.cachedRect = this.domElement.getBoundingClientRect();
    }
    const rect = this.getElementRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private raycastHoverCube(clientX: number, clientY: number, forceFreshRect = false): boolean {
    if (!this.updateRaycaster(clientX, clientY, forceFreshRect)) return false;
    const h = this.getHoverHalfExtent();
    this.hoverBox.min.set(-h, -h, -h);
    this.hoverBox.max.set(h, h, h);
    return this.raycaster.ray.intersectsBox(this.hoverBox);
  }

  private resetVelocityBuffer(): void {
    this.sampleCount = 0;
    this.sampleHead = 0;
  }

  private recordSample(timeMs: number, angle: number): void {
    this.sampleTimes[this.sampleHead] = timeMs;
    this.sampleAngles[this.sampleHead] = angle;
    this.sampleHead = (this.sampleHead + 1) & (VELOCITY_BUFFER_SIZE - 1);
    if (this.sampleCount < VELOCITY_BUFFER_SIZE) {
      this.sampleCount += 1;
    }
  }

  private computeReleaseVelocity(nowMs: number): number {
    if (this.sampleCount < 2) return 0;
    const latestIdx = (this.sampleHead - 1 + VELOCITY_BUFFER_SIZE) & (VELOCITY_BUFFER_SIZE - 1);
    const latestMs = this.sampleTimes[latestIdx];
    if (nowMs - latestMs > VELOCITY_STALE_MS) return 0;
    const latestAngle = this.sampleAngles[latestIdx];

    let olderIdx = latestIdx;
    for (let i = 1; i < this.sampleCount; i++) {
      const idx = (this.sampleHead - 1 - i + VELOCITY_BUFFER_SIZE) & (VELOCITY_BUFFER_SIZE - 1);
      if (latestMs - this.sampleTimes[idx] <= VELOCITY_WINDOW_MS) {
        olderIdx = idx;
      } else {
        break;
      }
    }

    const dtMs = latestMs - this.sampleTimes[olderIdx];
    if (dtMs < 8) return 0;
    return (latestAngle - this.sampleAngles[olderIdx]) / (dtMs / 1000);
  }

  private raycastCube(clientX: number, clientY: number): THREE.Intersection | null {
    if (!this.updateRaycaster(clientX, clientY, true)) return null;

    const hits = this.raycaster.intersectObjects(
      this.cubeRig.pickableMeshes as unknown as THREE.Object3D[],
      false,
    );
    return hits[0] ?? null;
  }

  private cancelActiveDrag(): void {
    if (this.phase === "DRAG_SLICE") {
      this.sliceAnimator.finishDrag(0, null, 0);
      this.requestRender();
    }
    this.resetToIdle();
  }

  private resetToIdle(): void {
    this.phase = "IDLE";
    this.activePointerId = null;
    this.sliceCandidate = null;
    this.lastAngle = 0;
    this.crossedDetent = false;
    this.resetVelocityBuffer();
    this.onCameraEnabledChange(true);
    this.domElement.style.cursor = "grab";
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === "mouse") return;

    // Multi-touch (e.g. pinch-zoom): abort any pending slice drag cleanly so camera zoom works.
    if (this.activePointerId !== null && event.pointerId !== this.activePointerId) {
      this.cancelActiveDrag();
      return;
    }

    if (this.sliceAnimator.hasQueuedTurns()) return;
    let hit = this.raycastCube(event.clientX, event.clientY);
    if (!hit || !hit.face) return;

    if (this.sliceAnimator.isAnimating()) {
      // Only flush an active turn once we know the pointer hit an actual cubie mesh (not a corner AABB miss).
      this.sliceAnimator.flushActiveTurn();
      hit = this.raycastCube(event.clientX, event.clientY);
      if (!hit || !hit.face) return;
    }

    const cubieId = hit.object.userData.cubieId as string | undefined;
    if (!cubieId) return;
    const cubie = this.sliceAnimator.getState().cubies.find((c) => c.id === cubieId);
    if (!cubie) return;

    hit.object.updateWorldMatrix(true, false);
    this.normalMatrix.getNormalMatrix(hit.object.matrixWorld);
    this.worldNormal.copy(hit.face.normal).applyMatrix3(this.normalMatrix).normalize();

    const snappedFace = snapNormalToFace(this.worldNormal);
    this.faceNormal = FACE_NORMALS[snappedFace];
    this.cubiePos = cubie.pos;
    this.hitPoint.copy(hit.point);

    this.activePointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startMs = this.now();
    this.lastAngle = 0;
    this.crossedDetent = false;
    this.resetVelocityBuffer();
    this.phase = "DRAG_PENDING";

    this.onCameraEnabledChange(false);
    this.domElement.setPointerCapture?.(event.pointerId);
    this.domElement.style.cursor = "grabbing";
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.phase === "IDLE") {
      if (event.pointerType === "mouse" && !this.sliceAnimator.isAnimating()) {
        this.domElement.style.cursor = this.raycastHoverCube(event.clientX, event.clientY)
          ? "pointer"
          : "grab";
      }
      return;
    }

    if (event.pointerId !== this.activePointerId) return;

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;

    if (this.phase === "DRAG_PENDING") {
      const thresholdPx =
        event.pointerType === "touch" ? TOUCH_DRAG_THRESHOLD_PX : MOUSE_DRAG_THRESHOLD_PX;
      if (Math.hypot(dx, dy) < thresholdPx) return;

      const rect = this.getElementRect();
      const candidate = resolveDragSlice({
        cubiePos: this.cubiePos,
        faceNormal: this.faceNormal,
        worldHitPoint: this.hitPoint,
        deltaX: dx,
        deltaY: dy,
        camera: this.camera,
        width: rect.width || 1,
        height: rect.height || 1,
      });

      if (!candidate || !this.sliceAnimator.beginDrag(candidate.axis, candidate.layer)) {
        this.resetToIdle();
        return;
      }

      this.sliceCandidate = candidate;
      this.resetVelocityBuffer();
      this.crossedDetent = false;
      this.recordSample(this.startMs, 0);
      this.phase = "DRAG_SLICE";
    }

    if (this.phase === "DRAG_SLICE" && this.sliceCandidate) {
      const projPx =
        dx * this.sliceCandidate.screenDirX + dy * this.sliceCandidate.screenDirY;
      const rawAngle = Math.max(-Math.PI, Math.min(Math.PI, projPx / this.sliceCandidate.pxPerRad));
      const angle = rawAngle * this.sliceCandidate.sign;

      const now = this.now();
      this.recordSample(now, angle);
      this.lastAngle = angle;

      if (!this.crossedDetent && Math.abs(angle) >= COMMIT_ANGLE_RAD) {
        this.crossedDetent = true;
        if (event.pointerType === "touch") {
          this.onDetentCross?.();
        }
      }

      this.sliceAnimator.setDragAngle(angle);
      this.requestRender();
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) return;
    if (this.domElement.hasPointerCapture?.(event.pointerId)) {
      this.domElement.releasePointerCapture?.(event.pointerId);
    }

    if (this.phase === "DRAG_SLICE" && this.sliceCandidate) {
      const now = this.now();
      const releaseVelocity = this.computeReleaseVelocity(now);
      const absAngle = Math.abs(this.lastAngle);
      const absVel = Math.abs(releaseVelocity);
      const velSameDir = releaseVelocity * this.lastAngle >= 0;
      let quarterTurns: -1 | 0 | 1 | 2 = 0;

      if (
        absAngle >= DOUBLE_TURN_ANGLE_RAD ||
        (absAngle >= DOUBLE_TURN_FLICK_ANGLE_RAD &&
          velSameDir &&
          absVel >= DOUBLE_TURN_FLICK_VELOCITY_RAD_S)
      ) {
        quarterTurns = 2;
      } else if (absAngle >= COMMIT_ANGLE_RAD) {
        quarterTurns = this.lastAngle >= 0 ? 1 : -1;
      } else if (absVel >= FLICK_VELOCITY_RAD_S && absAngle > 0.10) {
        quarterTurns = releaseVelocity >= 0 ? 1 : -1;
      }

      const move =
        quarterTurns === 0
          ? null
          : findMoveForSlice(this.sliceCandidate.axis, this.sliceCandidate.layer, quarterTurns);

      this.sliceAnimator.finishDrag(quarterTurns, move, now - this.startMs, releaseVelocity);
      this.requestRender();
    }

    this.resetToIdle();
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) return;
    this.cancelActiveDrag();
  };

  dispose(): void {
    this.cancelActiveDrag();
    this.domElement.removeEventListener("pointerdown", this.handlePointerDown as EventListener, {
      capture: true,
    });
    this.domElement.removeEventListener("pointermove", this.handlePointerMove as EventListener);
    this.domElement.removeEventListener("pointerup", this.handlePointerUp as EventListener);
    this.domElement.removeEventListener("pointercancel", this.handlePointerCancel as EventListener);
  }
}
