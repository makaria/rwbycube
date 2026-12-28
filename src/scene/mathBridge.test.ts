import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  ALL_MOVES,
  MOVE_SPECS,
  RotationMatrix3,
  applyMove,
  createSolvedCube,
} from "../engine/index.ts";
import { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "./mathBridge.ts";

describe("scene/mathBridge", () => {
  it("maps RotationMatrix3.IDENTITY to the identity quaternion", () => {
    const out = new THREE.Quaternion();
    const q = rotationMatrixToQuaternion(RotationMatrix3.IDENTITY, out);
    expect(q).toBe(out);
    expect(q.x).toBeCloseTo(0, 6);
    expect(q.y).toBeCloseTo(0, 6);
    expect(q.z).toBeCloseTo(0, 6);
    expect(q.w).toBeCloseTo(1, 6);
  });

  it("matches Layer A positions and orientations with Three.js quaternions for all 27 moves", () => {
    const baseState = applyMove(createSolvedCube(), "R");
    const qPrev = new THREE.Quaternion();
    const qActual = new THREE.Quaternion();

    for (const move of ALL_MOVES) {
      const spec = MOVE_SPECS[move];
      const { axis, angle } = moveSpecToAxisAngle(spec);
      const qMove = new THREE.Quaternion().setFromAxisAngle(axis, angle);
      const nextState = applyMove(baseState, move);
      const axisIdx = spec.axis === "x" ? 0 : spec.axis === "y" ? 1 : 2;

      for (let i = 0; i < baseState.cubies.length; i++) {
        const prev = baseState.cubies[i];
        const next = nextState.cubies[i];

        if (prev.pos[axisIdx] !== spec.layer) {
          expect(next.pos).toEqual(prev.pos);
          expect(next.orientation.equals(prev.orientation)).toBe(true);
          continue;
        }

        const expectedPos = new THREE.Vector3(prev.pos[0], prev.pos[1], prev.pos[2]).applyQuaternion(
          qMove,
        );
        expect(expectedPos.x).toBeCloseTo(next.pos[0], 5);
        expect(expectedPos.y).toBeCloseTo(next.pos[1], 5);
        expect(expectedPos.z).toBeCloseTo(next.pos[2], 5);

        rotationMatrixToQuaternion(prev.orientation, qPrev);
        const qExpected = qMove.clone().multiply(qPrev);
        rotationMatrixToQuaternion(next.orientation, qActual);
        expect(Math.abs(qActual.dot(qExpected))).toBeGreaterThan(0.999999);
      }
    }
  });
});
