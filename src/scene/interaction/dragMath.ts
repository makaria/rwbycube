import * as THREE from "three";
import {
  CUBE_FACES,
  FACE_NORMALS,
  MOVE_SPECS,
  type Axis,
  type CubeFace,
  type GridVector3,
  type LayerCoord,
  type Move,
} from "../../engine/index.ts";

export interface DragSliceCandidate {
  readonly axis: Axis;
  readonly layer: LayerCoord;
  /** +1 or -1: dragging along `screenDir` rotates the slice by `+angle * sign` around `+axis`. */
  readonly sign: -1 | 1;
  readonly screenDirX: number;
  readonly screenDirY: number;
  /** Projected screen pixels per radian along the tangent direction (clamped for touch ergonomics). */
  readonly pxPerRad: number;
}

const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _rotVec = new THREE.Vector3();

const AXIS_NORMALS: ReadonlyArray<{ axis: Axis; vec: readonly [number, number, number] }> = [
  { axis: "x", vec: [1, 0, 0] },
  { axis: "y", vec: [0, 1, 0] },
  { axis: "z", vec: [0, 0, 1] },
];

export function snapNormalToFace(worldNormal: THREE.Vector3): CubeFace {
  let bestFace: CubeFace = "F";
  let bestDot = -Infinity;
  for (const face of CUBE_FACES) {
    const [nx, ny, nz] = FACE_NORMALS[face];
    const dot = nx * worldNormal.x + ny * worldNormal.y + nz * worldNormal.z;
    if (dot > bestDot) {
      bestDot = dot;
      bestFace = face;
    }
  }
  return bestFace;
}

function projectToScreen(
  worldPoint: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  out: THREE.Vector3,
): void {
  out.copy(worldPoint).project(camera);
  out.x = (out.x * 0.5 + 0.5) * width;
  out.y = (-out.y * 0.5 + 0.5) * height;
}

/**
 * Given a raycasted sticker hit and a 2D screen drag delta `(deltaX, deltaY)`,
 * projects the two candidate 3D face tangents to screen space and locks onto
 * the slice axis & rotation sign that best matches the user's drag direction.
 */
export function resolveDragSlice(params: {
  cubiePos: GridVector3;
  faceNormal: GridVector3;
  worldHitPoint: THREE.Vector3;
  deltaX: number;
  deltaY: number;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
}): DragSliceCandidate | null {
  const { cubiePos, faceNormal, worldHitPoint, deltaX, deltaY, camera, width, height } = params;
  if (Math.hypot(deltaX, deltaY) < 1e-4) return null;

  _normal.set(faceNormal[0], faceNormal[1], faceNormal[2]);
  projectToScreen(worldHitPoint, camera, width, height, _p0);

  let bestAbsDot = -1;
  let bestCandidate: DragSliceCandidate | null = null;

  for (const candidateAxis of AXIS_NORMALS) {
    const [tx, ty, tz] = candidateAxis.vec;
    // Skip the axis parallel to the clicked face normal; only the 2 orthogonal tangents can rotate this face.
    if (Math.abs(tx * faceNormal[0] + ty * faceNormal[1] + tz * faceNormal[2]) > 0.1) {
      continue;
    }

    _tangent.set(tx, ty, tz);
    _p1.copy(worldHitPoint).add(_tangent);
    projectToScreen(_p1, camera, width, height, _p1);

    let sx = _p1.x - _p0.x;
    let sy = _p1.y - _p0.y;
    const len = Math.hypot(sx, sy);
    if (len < 1e-4) continue;
    sx /= len;
    sy /= len;

    const dot = sx * deltaX + sy * deltaY;
    const absDot = Math.abs(dot);
    if (absDot <= bestAbsDot) continue;

    bestAbsDot = absDot;
    const dirSign = dot >= 0 ? 1 : -1;
    _tangent.multiplyScalar(dirSign);
    sx *= dirSign;
    sy *= dirSign;

    // Right-hand-rule rotation vector = faceNormal x dragTangent
    _rotVec.crossVectors(_normal, _tangent);
    const axis: Axis =
      Math.abs(_rotVec.x) > 0.5 ? "x" : Math.abs(_rotVec.y) > 0.5 ? "y" : "z";
    const axisIdx = axis === "x" ? 0 : axis === "y" ? 1 : 2;
    const rawSign = axis === "x" ? _rotVec.x : axis === "y" ? _rotVec.y : _rotVec.z;
    const sign: -1 | 1 = rawSign >= 0 ? 1 : -1;

    const pxPerRad = Math.max(70, Math.min(135, len * 1.05));

    bestCandidate = {
      axis,
      layer: cubiePos[axisIdx],
      sign,
      screenDirX: sx,
      screenDirY: sy,
      pxPerRad,
    };
  }

  return bestCandidate;
}

/**
 * Looks up the canonical `Move` matching `(axis, layer, quarterTurns)`.
 */
export function findMoveForSlice(axis: Axis, layer: LayerCoord, quarterTurns: -1 | 1 | 2): Move {
  for (const spec of Object.values(MOVE_SPECS)) {
    if (spec.axis === axis && spec.layer === layer && spec.quarterTurns === quarterTurns) {
      return spec.move;
    }
  }
  throw new Error(`No MoveSpec for axis=${axis}, layer=${layer}, quarterTurns=${quarterTurns}`);
}
