import * as THREE from "three";
import { CUBE_FACES, FACE_NORMALS, OPPOSITE_FACE, type CubeFace } from "../../engine/index.ts";

// Hoisted module temporaries for zero per-call allocations.
const _camFront = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _frontVec = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();

function findClosestFace(
  targetDir: THREE.Vector3,
  excludeNormal?: THREE.Vector3,
): CubeFace {
  let bestFace: CubeFace = "F";
  let bestDot = -Infinity;

  for (const face of CUBE_FACES) {
    const [nx, ny, nz] = FACE_NORMALS[face];
    if (excludeNormal) {
      const ortho = nx * excludeNormal.x + ny * excludeNormal.y + nz * excludeNormal.z;
      if (Math.abs(ortho) > 0.01) continue;
    }
    const dot = nx * targetDir.x + ny * targetDir.y + nz * targetDir.z;
    if (dot > bestDot) {
      bestDot = dot;
      bestFace = face;
    }
  }

  return bestFace;
}

function findExactFace(normal: THREE.Vector3): CubeFace {
  for (const face of CUBE_FACES) {
    const [nx, ny, nz] = FACE_NORMALS[face];
    if (
      Math.round(normal.x) === nx &&
      Math.round(normal.y) === ny &&
      Math.round(normal.z) === nz
    ) {
      return face;
    }
  }
  return "R";
}

/**
 * Maps a viewer-relative face (`R`, `U`, `F`, etc. from the player's current perspective)
 * to the nearest canonical cube face in world/cube coordinates.
 */
export function mapViewFaceToCanonical(
  viewFace: CubeFace,
  cameraQuat: THREE.Quaternion,
): CubeFace {
  // Camera looks down -Z locally, so +Z points from the cube origin toward the camera.
  _camFront.set(0, 0, 1).applyQuaternion(cameraQuat).normalize();
  _camUp.set(0, 1, 0).applyQuaternion(cameraQuat).normalize();

  const frontFace = findClosestFace(_camFront);
  const [fx, fy, fz] = FACE_NORMALS[frontFace];
  _frontVec.set(fx, fy, fz);

  const upFace = findClosestFace(_camUp, _frontVec);
  const [ux, uy, uz] = FACE_NORMALS[upFace];
  _upVec.set(ux, uy, uz);

  // Right-handed basis: Up x Front = Right (+Y x +Z = +X).
  _rightVec.crossVectors(_upVec, _frontVec);
  const rightFace = findExactFace(_rightVec);

  switch (viewFace) {
    case "F":
      return frontFace;
    case "B":
      return OPPOSITE_FACE[frontFace];
    case "U":
      return upFace;
    case "D":
      return OPPOSITE_FACE[upFace];
    case "R":
      return rightFace;
    case "L":
      return OPPOSITE_FACE[rightFace];
  }
}
