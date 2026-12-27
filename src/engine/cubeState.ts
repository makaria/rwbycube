import { FACE_NORMALS, MOVE_SPECS } from "./moves.ts";
import { RotationMatrix3, gridVectorsEqual } from "./rotationMatrix.ts";
import {
  CUBE_FACES,
  type Axis,
  type CubeFace,
  type CubeState,
  type CubieState,
  type GridVector3,
  type LayerCoord,
  type Move,
  type SolveCheckMode,
} from "./types.ts";

const AXIS_INDEX: Readonly<Record<Axis, 0 | 1 | 2>> = { x: 0, y: 1, z: 2 };

/**
 * Builds the 26 exterior cubies of a solved 3x3x3 cube (excluding the hidden (0,0,0) core).
 */
export function createSolvedCube(): CubeState {
  const coords: readonly LayerCoord[] = [-1, 0, 1];
  const cubies: CubieState[] = [];

  for (const x of coords) {
    for (const y of coords) {
      for (const z of coords) {
        if (x === 0 && y === 0 && z === 0) continue;
        const pos: GridVector3 = [x, y, z];
        cubies.push({
          id: `${x},${y},${z}`,
          home: pos,
          pos,
          orientation: RotationMatrix3.IDENTITY,
        });
      }
    }
  }

  return { cubies };
}

export function getCubieHomeFaces(home: GridVector3): CubeFace[] {
  const faces: CubeFace[] = [];
  if (home[0] === 1) faces.push("R");
  if (home[0] === -1) faces.push("L");
  if (home[1] === 1) faces.push("U");
  if (home[1] === -1) faces.push("D");
  if (home[2] === 1) faces.push("F");
  if (home[2] === -1) faces.push("B");
  return faces;
}

export function applyMove(state: CubeState, move: Move): CubeState {
  const spec = MOVE_SPECS[move];
  const axisIdx = AXIS_INDEX[spec.axis];
  const rot = RotationMatrix3.fromAxisQuarterTurns(spec.axis, spec.quarterTurns);

  return {
    cubies: state.cubies.map((cubie) => {
      if (cubie.pos[axisIdx] !== spec.layer) return cubie;
      return {
        ...cubie,
        pos: rot.transformVector(cubie.pos),
        orientation: rot.multiply(cubie.orientation),
      };
    }),
  };
}

export function applyMoves(state: CubeState, moves: readonly Move[]): CubeState {
  let next = state;
  for (const move of moves) {
    next = applyMove(next, move);
  }
  return next;
}

export interface FaceSticker {
  readonly cubieId: string;
  readonly homeFace: CubeFace;
  readonly pos: GridVector3;
}

/**
 * Returns the 9 stickers currently visible on `face`, along with each sticker's `homeFace` color.
 */
export function getFaceStickers(state: CubeState, face: CubeFace): FaceSticker[] {
  const targetNormal = FACE_NORMALS[face];
  const axisIdx: 0 | 1 | 2 = targetNormal[0] !== 0 ? 0 : targetNormal[1] !== 0 ? 1 : 2;
  const layerCoord = targetNormal[axisIdx];

  const stickers: FaceSticker[] = [];
  for (const cubie of state.cubies) {
    if (cubie.pos[axisIdx] !== layerCoord) continue;
    for (const homeFace of getCubieHomeFaces(cubie.home)) {
      const worldNormal = cubie.orientation.transformVector(FACE_NORMALS[homeFace]);
      if (gridVectorsEqual(worldNormal, targetNormal)) {
        stickers.push({ cubieId: cubie.id, homeFace, pos: cubie.pos });
        break;
      }
    }
  }

  return stickers;
}

/**
 * Checks whether the cube is solved:
 * - `"color"`: every face has 9 stickers of the same color (center orientation ignored).
 * - `"picture"`: every cubie shares one rigid-body orientation and relative position (for image faces).
 */
export function isSolved(state: CubeState, mode: SolveCheckMode = "color"): boolean {
  if (mode === "picture") {
    const refOrient = state.cubies[0]?.orientation ?? RotationMatrix3.IDENTITY;
    return state.cubies.every(
      (cubie) =>
        cubie.orientation.equals(refOrient) &&
        gridVectorsEqual(cubie.pos, refOrient.transformVector(cubie.home)),
    );
  }

  for (const face of CUBE_FACES) {
    const stickers = getFaceStickers(state, face);
    if (stickers.length !== 9) return false;
    const expected = stickers[0].homeFace;
    if (stickers.some((s) => s.homeFace !== expected)) return false;
  }

  return true;
}
