import * as THREE from "three";
import {
  MOVE_SPECS,
  applyMove,
  type Axis,
  type CubeState,
  type LayerCoord,
  type Move,
} from "../../engine/index.ts";
import type { CubeMeshRig } from "../cube/cubeGeometry.ts";
import { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "../math/mathBridge.ts";

export interface CommitMeta {
  readonly source: "drag" | "key" | "program";
  readonly dragMs?: number;
}

interface QueuedTurn {
  move: Move;
  durationSec?: number;
  source: "key" | "program";
}

interface ActiveTurn {
  move: Move | null;
  axis: THREE.Vector3;
  startAngle: number;
  targetAngle: number;
  elapsed: number;
  duration: number;
  attachedCubies: THREE.Group[];
  meta: CommitMeta;
}

interface ActiveDrag {
  axis: Axis;
  layer: LayerCoord;
  angle: number;
  attachedCubies: THREE.Group[];
}

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Animates queued and pointer-dragged cube slice turns using a reusable `THREE.Group` pivot + `.attach()`
 * and snaps all cubie meshes to exact canonical `CubeState` after every turn.
 */
export class SliceAnimator {
  private readonly cubeRig: CubeMeshRig;
  private readonly pivot = new THREE.Group();
  private readonly axisVec = new THREE.Vector3();
  private readonly onCommit?: (nextState: CubeState, move: Move, meta: CommitMeta) => void;

  private readonly queue: QueuedTurn[] = [];
  private active: ActiveTurn | null = null;
  private drag: ActiveDrag | null = null;
  private state: CubeState;

  constructor(
    cubeRig: CubeMeshRig,
    initialState: CubeState,
    onCommit?: (nextState: CubeState, move: Move, meta: CommitMeta) => void,
  ) {
    this.cubeRig = cubeRig;
    this.state = initialState;
    this.onCommit = onCommit;
    this.cubeRig.cubeGroup.add(this.pivot);
    this.snapMeshesToState(initialState);
  }

  private snapMeshesToState(state: CubeState): void {
    for (const cubie of state.cubies) {
      const group = this.cubeRig.cubieGroups.get(cubie.id);
      if (!group) continue;
      group.position.set(cubie.pos[0], cubie.pos[1], cubie.pos[2]);
      group.quaternion.copy(rotationMatrixToQuaternion(cubie.orientation));
    }
  }

  private attachLayerToPivot(axis: Axis, layer: LayerCoord): THREE.Group[] {
    this.pivot.position.set(0, 0, 0);
    this.pivot.quaternion.identity();

    const axisIdx = AXIS_INDEX[axis];
    const attached: THREE.Group[] = [];
    for (const cubie of this.state.cubies) {
      if (cubie.pos[axisIdx] !== layer) continue;
      const group = this.cubeRig.cubieGroups.get(cubie.id);
      if (!group) continue;
      this.pivot.attach(group);
      attached.push(group);
    }
    return attached;
  }

  private detachCubies(groups: readonly THREE.Group[]): void {
    for (const group of groups) {
      this.cubeRig.cubeGroup.attach(group);
    }
    this.pivot.quaternion.identity();
  }

  private detachActiveOrDrag(): void {
    if (this.active) {
      this.detachCubies(this.active.attachedCubies);
      this.active = null;
    }
    if (this.drag) {
      this.detachCubies(this.drag.attachedCubies);
      this.drag = null;
    }
  }

  private startNextTurn(): boolean {
    if (this.drag) return false;
    const next = this.queue.shift();
    if (!next) return false;

    const spec = MOVE_SPECS[next.move];
    const { axis, angle } = moveSpecToAxisAngle(spec);
    const duration = prefersReducedMotion()
      ? 0
      : (next.durationSec ??
        (this.queue.length >= 2 ? 0.08 : spec.quarterTurns === 2 ? 0.21 : 0.16));

    const meta: CommitMeta = { source: next.source };
    if (duration <= 0) {
      this.state = applyMove(this.state, next.move);
      this.snapMeshesToState(this.state);
      this.onCommit?.(this.state, next.move, meta);
      return true;
    }

    const attachedCubies = this.attachLayerToPivot(spec.axis, spec.layer);
    this.active = {
      move: next.move,
      axis,
      startAngle: 0,
      targetAngle: angle,
      elapsed: 0,
      duration,
      attachedCubies,
      meta,
    };
    return true;
  }

  getState(): CubeState {
    return this.state;
  }

  isAnimating(): boolean {
    return this.active !== null || this.queue.length > 0 || this.drag !== null;
  }

  beginDrag(axis: Axis, layer: LayerCoord): boolean {
    if (this.active !== null || this.queue.length > 0 || this.drag !== null) {
      return false;
    }
    const attachedCubies = this.attachLayerToPivot(axis, layer);
    this.drag = { axis, layer, angle: 0, attachedCubies };
    return true;
  }

  setDragAngle(angleRad: number): void {
    if (!this.drag) return;
    this.drag.angle = angleRad;
    this.axisVec.set(
      this.drag.axis === "x" ? 1 : 0,
      this.drag.axis === "y" ? 1 : 0,
      this.drag.axis === "z" ? 1 : 0,
    );
    this.pivot.quaternion.setFromAxisAngle(this.axisVec, angleRad);
  }

  finishDrag(targetQuarterTurns: -1 | 0 | 1 | 2, move: Move | null, dragMs: number): void {
    if (!this.drag) return;
    const { axis, angle, attachedCubies } = this.drag;
    this.drag = null;

    const targetAngle = targetQuarterTurns * (Math.PI / 2);
    const meta: CommitMeta = { source: "drag", dragMs };

    if (prefersReducedMotion()) {
      this.detachCubies(attachedCubies);
      if (move !== null) {
        this.state = applyMove(this.state, move);
        this.snapMeshesToState(this.state);
        this.onCommit?.(this.state, move, meta);
      } else {
        this.snapMeshesToState(this.state);
      }
      return;
    }

    const axisVector = new THREE.Vector3(
      axis === "x" ? 1 : 0,
      axis === "y" ? 1 : 0,
      axis === "z" ? 1 : 0,
    );

    this.active = {
      move,
      axis: axisVector,
      startAngle: angle,
      targetAngle,
      elapsed: 0,
      duration: 0.11,
      attachedCubies,
      meta,
    };
  }

  enqueueMove(move: Move, durationSec?: number, source: "key" | "program" = "key"): void {
    if (this.drag) return;
    this.queue.push({ move, durationSec, source });
  }

  enqueueMoves(moves: readonly Move[], durationSec?: number, source: "key" | "program" = "program"): void {
    if (this.drag) return;
    for (const move of moves) {
      this.queue.push({ move, durationSec, source });
    }
  }

  syncState(state: CubeState): void {
    this.queue.length = 0;
    this.detachActiveOrDrag();
    this.state = state;
    this.snapMeshesToState(state);
  }

  /**
   * Advances the active slice turn by `dt` seconds.
   * Returns `true` if any mesh moved or snapped this frame.
   */
  update(dt: number): boolean {
    if (this.drag) return false;
    if (!this.active && !this.startNextTurn()) {
      return false;
    }
    if (!this.active) {
      // Instant reduced-motion commit already updated meshes this frame.
      return true;
    }

    this.active.elapsed += dt;
    const t = Math.min(1, this.active.elapsed / this.active.duration);
    const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out
    const angle =
      this.active.startAngle + (this.active.targetAngle - this.active.startAngle) * eased;

    this.axisVec.copy(this.active.axis);
    this.pivot.quaternion.setFromAxisAngle(this.axisVec, angle);

    if (t >= 1) {
      const committedMove = this.active.move;
      const meta = this.active.meta;
      this.detachCubies(this.active.attachedCubies);
      this.active = null;

      if (committedMove !== null) {
        this.state = applyMove(this.state, committedMove);
        this.snapMeshesToState(this.state);
        this.onCommit?.(this.state, committedMove, meta);
      } else {
        this.snapMeshesToState(this.state);
      }
    }

    return true;
  }

  dispose(): void {
    this.queue.length = 0;
    this.detachActiveOrDrag();
    this.cubeRig.cubeGroup.remove(this.pivot);
  }
}
