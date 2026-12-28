import * as THREE from "three";
import type { MoveSpec, RotationMatrix3 } from "../engine/index.ts";

const _mat4 = new THREE.Matrix4();

/**
 * Converts an exact integer `RotationMatrix3` from Layer A into a `THREE.Quaternion`
 * so 3D meshes sync directly to canonical cube state with zero drift.
 * Pass `out` to avoid allocating a new `Quaternion` in per-turn hot paths.
 */
export function rotationMatrixToQuaternion(
  matrix: RotationMatrix3,
  out: THREE.Quaternion = new THREE.Quaternion(),
): THREE.Quaternion {
  const m = matrix.toTuple();
  _mat4.set(
    m[0], m[1], m[2], 0,
    m[3], m[4], m[5], 0,
    m[6], m[7], m[8], 0,
    0, 0, 0, 1,
  );
  return out.setFromRotationMatrix(_mat4);
}

/**
 * Converts a `MoveSpec` into a Three.js unit axis vector and right-hand-rule angle (radians).
 */
export function moveSpecToAxisAngle(spec: MoveSpec): { axis: THREE.Vector3; angle: number } {
  const axis = new THREE.Vector3(
    spec.axis === "x" ? 1 : 0,
    spec.axis === "y" ? 1 : 0,
    spec.axis === "z" ? 1 : 0,
  );
  const angle = spec.quarterTurns * (Math.PI / 2);
  return { axis, angle };
}
