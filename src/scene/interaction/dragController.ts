import * as THREE from "three";
import { FACE_NORMALS, type GridVector3 } from "../../engine/index.ts";
import type { CubeCameraController } from "../camera/cameraController.ts";
import type { CubeMeshRig } from "../cube/cubeGeometry.ts";
import type { SliceAnimator } from "../sliceAnimator.ts";
import {
  findMoveForSlice,
  resolveDragSlice,
  snapNormalToFace,
  type DragSliceCandidate,
} from "./dragMath.ts";

type DragPhase = "IDLE" | "DRAG_PENDING" | "DRAG_SLICE";

const DRAG_THRESHOLD_PX = 7;
const RADIANS_PER_PIXEL = 0.011;
const COMMIT_ANGLE_RAD = 0.44; // ~25°
const FLICK_VELOCITY_RAD_S = 2.2;
const DOUBLE_TURN_ANGLE_RAD = (3 * Math.PI) / 4; // 135°
const CUBE_HOVER_BOX = new THREE.Box3(
  new THREE.Vector3(-1.475, -1.475, -1.475),
  new THREE.Vector3(1.475, 1.475, 1.475),
);

/**
 * Explicit state machine (`IDLE -> DRAG_PENDING -> DRAG_SLICE`) bridging Three.js Raycaster
 * pointer hits with `SliceAnimator` and `CubeCameraController`.
 */
export class CubeDragController {
  private readonly domElement: HTMLElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cubeRig: CubeMeshRig;
  private readonly sliceAnimator: SliceAnimator;
  private readonly cameraController: CubeCameraController;
  private readonly requestRender: () => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly worldNormal = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();
  private readonly hitPoint = new THREE.Vector3();

  private phase: DragPhase = "IDLE";
  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startMs = 0;
  private lastMoveMs = 0;
  private lastAngle = 0;
  private angularVelocity = 0;
  private cubiePos: GridVector3 = [0, 0, 0];
  private faceNormal: GridVector3 = [0, 0, 1];
  private sliceCandidate: DragSliceCandidate | null = null;
  private cachedRect: DOMRect | null = null;

  constructor(options: {
    domElement: HTMLElement;
    camera: THREE.PerspectiveCamera;
    cubeRig: CubeMeshRig;
    sliceAnimator: SliceAnimator;
    cameraController: CubeCameraController;
    requestRender: () => void;
  }) {
    this.domElement = options.domElement;
    this.camera = options.camera;
    this.cubeRig = options.cubeRig;
    this.sliceAnimator = options.sliceAnimator;
    this.cameraController = options.cameraController;
    this.requestRender = options.requestRender;

    // Capture-phase pointerdown runs before OrbitControls/ArcballControls so cube hits preempt orbiting.
    this.domElement.addEventListener("pointerdown", this.handlePointerDown, { capture: true });
    this.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.domElement.addEventListener("pointercancel", this.handlePointerCancel);
  }

  invalidateRect(): void {
    this.cachedRect = null;
  }

  private getElementRect(): DOMRect {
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

  private raycastHoverCube(clientX: number, clientY: number): boolean {
    if (!this.updateRaycaster(clientX, clientY, false)) return false;
    return this.raycaster.ray.intersectsBox(CUBE_HOVER_BOX);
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
    this.angularVelocity = 0;
    this.cameraController.setEnabled(true);
    this.domElement.style.cursor = "grab";
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === "mouse") return;

    // Multi-touch (e.g. pinch-zoom): abort any pending slice drag cleanly so camera zoom works.
    if (this.activePointerId !== null && event.pointerId !== this.activePointerId) {
      this.cancelActiveDrag();
      return;
    }

    if (this.sliceAnimator.isAnimating()) return;

    const hit = this.raycastCube(event.clientX, event.clientY);
    if (!hit || !hit.face) return;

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
    this.startMs = performance.now();
    this.lastMoveMs = this.startMs;
    this.lastAngle = 0;
    this.angularVelocity = 0;
    this.phase = "DRAG_PENDING";

    this.cameraController.setEnabled(false);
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
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

      const candidate = resolveDragSlice({
        cubiePos: this.cubiePos,
        faceNormal: this.faceNormal,
        worldHitPoint: this.hitPoint,
        deltaX: dx,
        deltaY: dy,
        camera: this.camera,
        width: this.domElement.clientWidth || 1,
        height: this.domElement.clientHeight || 1,
      });

      if (!candidate || !this.sliceAnimator.beginDrag(candidate.axis, candidate.layer)) {
        this.resetToIdle();
        return;
      }

      this.sliceCandidate = candidate;
      this.phase = "DRAG_SLICE";
    }

    if (this.phase === "DRAG_SLICE" && this.sliceCandidate) {
      const projPx =
        dx * this.sliceCandidate.screenDirX + dy * this.sliceCandidate.screenDirY;
      const rawAngle = Math.max(-Math.PI, Math.min(Math.PI, projPx * RADIANS_PER_PIXEL));
      const angle = rawAngle * this.sliceCandidate.sign;

      const now = performance.now();
      const dtSec = Math.max(0.004, (now - this.lastMoveMs) / 1000);
      this.angularVelocity = (angle - this.lastAngle) / dtSec;
      this.lastAngle = angle;
      this.lastMoveMs = now;

      this.sliceAnimator.setDragAngle(angle);
      this.requestRender();
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) return;
    if (this.domElement.hasPointerCapture?.(event.pointerId)) {
      this.domElement.releasePointerCapture(event.pointerId);
    }

    if (this.phase === "DRAG_SLICE" && this.sliceCandidate) {
      const absAngle = Math.abs(this.lastAngle);
      let quarterTurns: -1 | 0 | 1 | 2 = 0;

      if (absAngle >= DOUBLE_TURN_ANGLE_RAD) {
        quarterTurns = 2;
      } else if (
        absAngle >= COMMIT_ANGLE_RAD ||
        (Math.abs(this.angularVelocity) >= FLICK_VELOCITY_RAD_S && absAngle > 0.12)
      ) {
        quarterTurns = this.lastAngle >= 0 ? 1 : -1;
      }

      const move =
        quarterTurns === 0
          ? null
          : findMoveForSlice(this.sliceCandidate.axis, this.sliceCandidate.layer, quarterTurns);

      this.sliceAnimator.finishDrag(quarterTurns, move, performance.now() - this.startMs);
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
    this.domElement.removeEventListener("pointerdown", this.handlePointerDown, { capture: true });
    this.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.domElement.removeEventListener("pointerup", this.handlePointerUp);
    this.domElement.removeEventListener("pointercancel", this.handlePointerCancel);
  }
}
