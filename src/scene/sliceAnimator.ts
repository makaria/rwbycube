import * as THREE from "three";
import {
  MOVE_SPECS,
  RotationMatrix3,
  applyMove,
  type Axis,
  type CubeState,
  type LayerCoord,
  type Move,
} from "../engine/index.ts";
import type { CubeMeshRig } from "./cube/cubeGeometry.ts";
import { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "./mathBridge.ts";

export type MoveIntent = "user" | "silent" | "autosolve";

export interface CommitMeta {
  readonly source: "drag" | "key" | "program";
  readonly intent: MoveIntent;
  readonly dragMs?: number;
  readonly intensity?: number;
  readonly batchRemaining?: number;
  readonly batchTotal?: number;
}

interface QueuedTurn {
  move: Move;
  durationSec?: number;
  source: "key" | "program";
  intent: MoveIntent;
  batchRemaining?: number;
  batchTotal?: number;
}

interface ActiveSpring {
  angle: number;
  velocity: number;
  targetAngle: number;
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
  spring?: ActiveSpring;
}

interface ActiveDrag {
  axis: Axis;
  layer: LayerCoord;
  angle: number;
  attachedCubies: THREE.Group[];
}

interface CenterAlignEntry {
  cubieId: string;
  group: THREE.Group;
  startQuat: THREE.Quaternion;
  targetQuat: THREE.Quaternion;
  basePos: THREE.Vector3;
  normal: THREE.Vector3;
}

interface CenterAlignTween {
  entries: CenterAlignEntry[];
  refOrient: RotationMatrix3;
  elapsed: number;
  duration: number;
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
  private readonly dragHighlight: THREE.LineSegments;
  private readonly axisVec = new THREE.Vector3();
  private readonly dragAxisVec = new THREE.Vector3();
  private readonly slerpQuat = new THREE.Quaternion();
  private readonly onCommit?: (nextState: CubeState, move: Move, meta: CommitMeta) => void;

  private readonly queue: QueuedTurn[] = [];
  private active: ActiveTurn | null = null;
  private drag: ActiveDrag | null = null;
  private centerAlign: CenterAlignTween | null = null;
  private state: CubeState;

  constructor(
    cubeRig: CubeMeshRig,
    initialState: CubeState,
    onCommit?: (nextState: CubeState, move: Move, meta: CommitMeta) => void,
  ) {
    this.cubeRig = cubeRig;
    this.state = initialState;
    this.onCommit = onCommit;
    const highlightBox = new THREE.BoxGeometry(1, 1, 1);
    const highlightEdges = new THREE.EdgesGeometry(highlightBox);
    highlightBox.dispose();
    const highlightMaterial = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.dragHighlight = new THREE.LineSegments(highlightEdges, highlightMaterial);
    this.dragHighlight.name = "active-slice-highlight";
    this.dragHighlight.visible = false;
    this.pivot.add(this.dragHighlight);
    this.cubeRig.cubeGroup.add(this.pivot);
    this.snapMeshesToState(initialState);
  }

  private snapMeshesToState(state: CubeState): void {
    for (const cubie of state.cubies) {
      const group = this.cubeRig.cubieGroups.get(cubie.id);
      if (!group) continue;
      group.position.set(cubie.pos[0], cubie.pos[1], cubie.pos[2]);
      rotationMatrixToQuaternion(cubie.orientation, group.quaternion);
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
      this.dragHighlight.visible = false;
      this.detachCubies(this.drag.attachedCubies);
      this.drag = null;
    }
    if (this.centerAlign) {
      this.centerAlign = null;
      this.snapMeshesToState(this.state);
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

    const meta: CommitMeta = {
      source: next.source,
      intent: next.intent,
      ...(next.batchRemaining !== undefined ? { batchRemaining: next.batchRemaining } : {}),
      ...(next.batchTotal !== undefined ? { batchTotal: next.batchTotal } : {}),
    };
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
    return (
      this.active !== null ||
      this.queue.length > 0 ||
      this.drag !== null ||
      this.centerAlign !== null
    );
  }

  hasQueuedTurns(): boolean {
    return this.queue.length > 0;
  }

  /**
   * Immediately finishes and commits an in-flight single turn or center-align tween
   * so rapid consecutive drags start with zero lockout.
   */
  flushActiveTurn(): boolean {
    if (this.active !== null && this.queue.length === 0) {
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
      return true;
    }
    if (this.centerAlign !== null) {
      const refOrient = this.centerAlign.refOrient;
      this.centerAlign = null;
      this.commitAlignedCenters(refOrient);
      return true;
    }
    return false;
  }

  /**
   * Smoothly rotates any non-upright center cubies to match the solved corner reference frame
   * without triggering `onCommit` (preserving move count, TPS, and solve history).
   */
  alignCentersSmoothly(durationSec = 0.36): boolean {
    if (this.active !== null || this.queue.length > 0 || this.drag !== null || this.centerAlign) {
      return false;
    }

    const refCorner = this.state.cubies.find(
      (c) => Math.abs(c.home[0]) + Math.abs(c.home[1]) + Math.abs(c.home[2]) === 3,
    );
    const refOrient = refCorner?.orientation ?? RotationMatrix3.IDENTITY;
    const targetQuat = rotationMatrixToQuaternion(refOrient);

    const entries: CenterAlignEntry[] = [];
    for (const cubie of this.state.cubies) {
      const isCenter =
        Math.abs(cubie.home[0]) + Math.abs(cubie.home[1]) + Math.abs(cubie.home[2]) === 1;
      if (!isCenter || cubie.orientation.equals(refOrient)) continue;
      const group = this.cubeRig.cubieGroups.get(cubie.id);
      if (!group) continue;
      entries.push({
        cubieId: cubie.id,
        group,
        startQuat: rotationMatrixToQuaternion(cubie.orientation),
        targetQuat: targetQuat.clone(),
        basePos: new THREE.Vector3(cubie.pos[0], cubie.pos[1], cubie.pos[2]),
        normal: new THREE.Vector3(cubie.pos[0], cubie.pos[1], cubie.pos[2]),
      });
    }

    if (entries.length === 0) return false;

    if (prefersReducedMotion() || durationSec <= 0) {
      this.commitAlignedCenters(refOrient);
      return true;
    }

    this.centerAlign = {
      entries,
      refOrient,
      elapsed: 0,
      duration: durationSec,
    };
    return true;
  }

  private commitAlignedCenters(refOrient: RotationMatrix3): void {
    this.state = {
      cubies: this.state.cubies.map((cubie) => {
        const isCenter =
          Math.abs(cubie.home[0]) + Math.abs(cubie.home[1]) + Math.abs(cubie.home[2]) === 1;
        return isCenter ? { ...cubie, orientation: refOrient } : cubie;
      }),
    };
    this.snapMeshesToState(this.state);
  }

  beginDrag(axis: Axis, layer: LayerCoord): boolean {
    if (this.active !== null || this.queue.length > 0 || this.drag !== null) {
      return false;
    }
    const attachedCubies = this.attachLayerToPivot(axis, layer);
    if (axis === "x") {
      this.dragHighlight.position.set(layer, 0, 0);
      this.dragHighlight.scale.set(0.99, 3.01, 3.01);
    } else if (axis === "y") {
      this.dragHighlight.position.set(0, layer, 0);
      this.dragHighlight.scale.set(3.01, 0.99, 3.01);
    } else {
      this.dragHighlight.position.set(0, 0, layer);
      this.dragHighlight.scale.set(3.01, 3.01, 0.99);
    }
    this.dragHighlight.visible = true;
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

  finishDrag(
    targetQuarterTurns: -1 | 0 | 1 | 2,
    move: Move | null,
    dragMs: number,
    releaseVelocity = 0,
  ): void {
    if (!this.drag) return;
    const { axis, angle, attachedCubies } = this.drag;
    this.drag = null;
    this.dragHighlight.visible = false;

    const clampedVel = Math.max(-22, Math.min(22, Number.isFinite(releaseVelocity) ? releaseVelocity : 0));
    const intensity = Math.min(1, Math.max(0.3, Math.abs(clampedVel) / 10));
    const targetAngle = targetQuarterTurns * (Math.PI / 2);
    const meta: CommitMeta = { source: "drag", intent: "user", dragMs, intensity };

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

    this.dragAxisVec.set(
      axis === "x" ? 1 : 0,
      axis === "y" ? 1 : 0,
      axis === "z" ? 1 : 0,
    );

    this.active = {
      move,
      axis: this.dragAxisVec,
      startAngle: angle,
      targetAngle,
      elapsed: 0,
      duration: 0.45,
      attachedCubies,
      meta,
      spring: {
        angle,
        velocity: clampedVel,
        targetAngle,
      },
    };
  }

  enqueueMove(
    move: Move,
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void {
    if (this.drag) return;
    if (this.centerAlign) {
      this.centerAlign = null;
      this.snapMeshesToState(this.state);
    }
    this.queue.push({
      move,
      durationSec,
      source: options?.source ?? "key",
      intent: options?.intent ?? "user",
    });
  }

  enqueueMoves(
    moves: readonly Move[],
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void {
    if (this.drag || moves.length === 0) return;
    if (this.centerAlign) {
      this.centerAlign = null;
      this.snapMeshesToState(this.state);
    }
    const source = options?.source ?? "program";
    const intent = options?.intent ?? "user";
    const batchTotal = moves.length;
    for (let i = 0; i < batchTotal; i++) {
      this.queue.push({
        move: moves[i],
        durationSec,
        source,
        intent,
        batchTotal,
        batchRemaining: batchTotal - 1 - i,
      });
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

    if (this.centerAlign) {
      this.centerAlign.elapsed += dt;
      const t = Math.min(1, this.centerAlign.elapsed / this.centerAlign.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const lift = 0.08 * Math.sin(Math.PI * t);

      for (const entry of this.centerAlign.entries) {
        this.slerpQuat.copy(entry.startQuat).slerp(entry.targetQuat, eased);
        entry.group.quaternion.copy(this.slerpQuat);
        entry.group.position.copy(entry.basePos).addScaledVector(entry.normal, lift);
      }

      if (t >= 1) {
        const refOrient = this.centerAlign.refOrient;
        this.centerAlign = null;
        this.commitAlignedCenters(refOrient);
      }
      return true;
    }
    if (!this.active && !this.startNextTurn()) {
      return false;
    }
    if (!this.active) {
      // Instant reduced-motion commit already updated meshes this frame.
      return true;
    }

    this.active.elapsed += dt;
    let angle: number;
    let finished: boolean;

    if (this.active.spring) {
      const spring = this.active.spring;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      const k = 520;
      const c = 45.6; // Critically damped (ζ ≈ 1.0) so flicks carry momentum with zero bounce.

      for (let i = 0; i < steps; i++) {
        const acc = k * (spring.targetAngle - spring.angle) - c * spring.velocity;
        spring.velocity += acc * h;
        spring.angle += spring.velocity * h;
      }

      angle = spring.angle;
      finished =
        (Math.abs(spring.targetAngle - spring.angle) < 0.003 &&
          Math.abs(spring.velocity) < 0.04) ||
        this.active.elapsed >= 0.45;
    } else {
      const t = Math.min(1, this.active.elapsed / this.active.duration);
      const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out
      angle =
        this.active.startAngle + (this.active.targetAngle - this.active.startAngle) * eased;
      finished = t >= 1;
    }

    this.axisVec.copy(this.active.axis);
    this.pivot.quaternion.setFromAxisAngle(this.axisVec, angle);

    if (finished) {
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
    this.pivot.remove(this.dragHighlight);
    this.dragHighlight.geometry.dispose();
    (this.dragHighlight.material as THREE.Material).dispose();
    this.cubeRig.cubeGroup.remove(this.pivot);
  }
}
