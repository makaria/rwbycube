import { getFaceStickers } from "../cubeState.ts";
import { FACE_NORMALS } from "../moves.ts";
import type { CubeFace, CubeState, GridVector3 } from "../types.ts";

export const SOLVED_FACELETS =
  "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";

const FACE_ORDER: readonly CubeFace[] = ["U", "R", "F", "D", "L", "B"];

/**
 * Generates the 9 canonical grid coordinates for a face in Kociemba's
 * row-major top-left -> bottom-right order when looking directly at that face.
 */
function buildFaceCoords(face: CubeFace): readonly GridVector3[] {
  const coords: GridVector3[] = [];
  const levels = [1, 0, -1] as const;
  const asc = [-1, 0, 1] as const;

  switch (face) {
    case "U":
      for (const z of asc) for (const x of asc) coords.push([x, 1, z]);
      break;
    case "R":
      for (const y of levels) for (const z of levels) coords.push([1, y, z]);
      break;
    case "F":
      for (const y of levels) for (const x of asc) coords.push([x, y, 1]);
      break;
    case "D":
      for (const z of levels) for (const x of asc) coords.push([x, -1, z]);
      break;
    case "L":
      for (const y of levels) for (const z of asc) coords.push([-1, y, z]);
      break;
    case "B":
      for (const y of levels) for (const x of levels) coords.push([x, y, -1]);
      break;
  }

  return coords;
}

const FACE_COORDS: Readonly<Record<CubeFace, readonly GridVector3[]>> = {
  U: buildFaceCoords("U"),
  R: buildFaceCoords("R"),
  F: buildFaceCoords("F"),
  D: buildFaceCoords("D"),
  L: buildFaceCoords("L"),
  B: buildFaceCoords("B"),
};

/**
 * Converts a canonical `CubeState` into a 54-character Kociemba facelet string
 * (`U R F D L B` order, 9 stickers per face).
 *
 * Normalizes sticker colors against the 6 current center cubies so states
 * rotated by middle-slice moves (`M`, `E`, `S`) solve cleanly using outer moves.
 */
export function cubeStateToFacelets(state: CubeState): string {
  const stickersByFace = new Map<CubeFace, Map<string, CubeFace>>();
  const homeToCurrentCenter = new Map<CubeFace, CubeFace>();

  for (const face of FACE_ORDER) {
    const stickers = getFaceStickers(state, face);
    const posMap = new Map<string, CubeFace>();
    const [cx, cy, cz] = FACE_NORMALS[face];
    const centerKey = `${cx},${cy},${cz}`;

    for (const sticker of stickers) {
      const key = `${sticker.pos[0]},${sticker.pos[1]},${sticker.pos[2]}`;
      posMap.set(key, sticker.homeFace);
      if (key === centerKey) {
        homeToCurrentCenter.set(sticker.homeFace, face);
      }
    }
    stickersByFace.set(face, posMap);
  }

  let out = "";
  for (const face of FACE_ORDER) {
    const posMap = stickersByFace.get(face)!;
    for (const [x, y, z] of FACE_COORDS[face]) {
      const homeFace = posMap.get(`${x},${y},${z}`);
      if (!homeFace) {
        throw new Error(`Missing sticker on face ${face} at (${x},${y},${z})`);
      }
      const normalized = homeToCurrentCenter.get(homeFace);
      if (!normalized) {
        throw new Error(`Missing center mapping for home face ${homeFace}`);
      }
      out += normalized;
    }
  }

  return out;
}
