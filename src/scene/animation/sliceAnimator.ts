import * as THREE from "three";
import {
  MOVE_SPECS,
  applyMove,
  type CubeState,
  type Move,
} from "../../engine/index.ts";
import type { CubeMeshRig } from "../cube/cubeGeometry.ts";
import { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "../math/mathBridge.ts";

interface QueuedTurn {
  move: Move;
  durationSec?: number;
}

interface ActiveTurn {
  move: Move;
  axis: THREE.Vector3;
  targetAngle: number;
  elapsed: number;
  duration: number;
  attachedCubies: THREE.Group[];
}

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;

/**
 * Animates queued cube slice turns using a reusable `THREE.Group` pivot + `.attach()`
 * and snaps all cubie meshes to exact canonical `CubeState` after every turn.
 */
export class SliceAnimator {
  private readonly cubeRig: CubeMeshRig;
  private readonly pivot = new THREE.Group();
  private readonly axisVec = new THREE.Vector3();
  private readonly onCommit?: (nextState: CubeState, move: Move) => void;

  private readonly queue: QueuedTurn[] = [];
  private active: ActiveTurn | null = null;
  private state: CubeState;

  constructor(
    cubeRig: CubeMeshRig,
    initialState: CubeState,
    onCommit?: (nextState: CubeState, move: Move) => void,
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

  private detachActiveCubies(): void {
    if (!this.active) return;
    for (const group of this.active.attachedCubies) {
      this.cubeRig.cubeGroup.attach(group);
    }
    this.pivot.quaternion.identity();
    this.active = null;
  }

  private startNextTurn(): boolean {
    const next = this.queue.shift();
    if (!next) return false;

    const spec = MOVE_SPECS[next.move];
    const { axis, angle } = moveSpecToAxisAngle(spec);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const duration = reducedMotion
      ? 0
      : (next.durationSec ??
        (this.queue.length >= 2 ? 0.08 : spec.quarterTurns === 2 ? 0.21 : 0.16));

    if (duration <= 0) {
      this.state = applyMove(this.state, next.move);
      this.snapMeshesToState(this.state);
      this.onCommit?.(this.state, next.move);
      return true;
    }

    this.pivot.position.set(0, 0, 0);
    this.pivot.quaternion.identity();

    const axisIdx = AXIS_INDEX[spec.axis];
    const attachedCubies: THREE.Group[] = [];
    for (const cubie of this.state.cubies) {
      if (cubie.pos[axisIdx] !== spec.layer) continue;
      const group = this.cubeRig.cubieGroups.get(cubie.id);
      if (!group) continue;
      this.pivot.attach(group);
      attachedCubies.push(group);
    }

    this.active = {
      move: next.move,
      axis,
      targetAngle: angle,
      elapsed: 0,
      duration,
      attachedCubies,
    };
    return true;
  }

  getState(): CubeState {
    return this.state;
  }

  isAnimating(): boolean {
    return this.active !== null || this.queue.length > 0;
  }

  enqueueMove(move: Move, durationSec?: number): void {
    this.queue.push({ move, durationSec });
  }

  enqueueMoves(moves: readonly Move[], durationSec?: number): void {
    for (const move of moves) {
      this.queue.push({ move, durationSec });
    }
  }

  syncState(state: CubeState): void {
    this.queue.length = 0;
    this.detachActiveCubies();
    this.state = state;
    this.snapMeshesToState(state);
  }

  /**
   * Advances the active slice turn by `dt` seconds.
   * Returns `true` if any mesh moved or snapped this frame.
   */
  update(dt: number): boolean {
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
    this.axisVec.copy(this.active.axis);
    this.pivot.quaternion.setFromAxisAngle(this.axisVec, this.active.targetAngle * eased);

    if (t >= 1) {
      const committedMove = this.active.move;
      this.detachActiveCubies();
      this.state = applyMove(this.state, committedMove);
      this.snapMeshesToState(this.state);
      this.onCommit?.(this.state, committedMove);
    }

    return true;
  }

  dispose(): void {
    this.queue.length = 0;
    this.detachActiveCubies();
    this.cubeRig.cubeGroup.remove(this.pivot);
  }
}
