import { applyMoves, createSolvedCube, isSolved } from "../cubeState.ts";
import { FACE_NORMALS, MOVE_SPECS, invertMove } from "../moves.ts";
import { RotationMatrix3 } from "../rotationMatrix.ts";
import { CUBE_FACES, type CubeFace, type CubeState, type Move, type MoveBase } from "../types.ts";

export type CenterTwistCount = 0 | 1 | 2 | 3;

type SliceBase = "M" | "E" | "S";

// 180-degree single-center macros (preserve all solved corners & edges).
const CENTER_180_MACROS: readonly (readonly Move[])[] = [
  ["R", "L", "U2", "R'", "L'", "U", "R", "L", "U2", "R'", "L'", "U"],
  ["R", "L", "D2", "R'", "L'", "D", "R", "L", "D2", "R'", "L'", "D"],
  ["U", "D", "F2", "U'", "D'", "F", "U", "D", "F2", "U'", "D'", "F"],
  ["U", "D", "B2", "U'", "D'", "B", "U", "D", "B2", "U'", "D'", "B"],
  ["U", "D", "R2", "U'", "D'", "R", "U", "D", "R2", "U'", "D'", "R"],
  ["U", "D", "L2", "U'", "D'", "L", "U", "D", "L2", "U'", "D'", "L"],
];

const SLICE_OPP_PAIR: Readonly<Record<SliceBase, readonly [CubeFace, CubeFace]>> = {
  M: ["R", "L"],
  E: ["U", "D"],
  S: ["F", "B"],
};

const SLICE_SETUPS: readonly (readonly [SliceBase, Move, Move])[] = [
  ["M", "E", "M'"],
  ["M", "E'", "M'"],
  ["M", "E2", "M'"],
  ["M", "S", "M'"],
  ["M", "S'", "M'"],
  ["M", "S2", "M'"],
  ["E", "M", "E'"],
  ["E", "M'", "E'"],
  ["E", "M2", "E'"],
  ["E", "S", "E'"],
  ["E", "S'", "E'"],
  ["E", "S2", "E'"],
  ["S", "M", "S'"],
  ["S", "M'", "S'"],
  ["S", "M2", "S'"],
  ["S", "E", "S'"],
  ["S", "E'", "S'"],
  ["S", "E2", "S'"],
];

const SUFFIXES = ["", "'", "2"] as const;

interface CenterTable {
  readonly parentState: Int32Array;
  readonly parentMacro: (readonly Move[] | null)[];
}

let cachedTable: CenterTable | null = null;

function encodeTwists(twists: Record<CubeFace, CenterTwistCount>): number {
  let code = 0;
  for (let i = 0; i < CUBE_FACES.length; i++) {
    code |= twists[CUBE_FACES[i]] << (2 * i);
  }
  return code;
}

function addTwistCodes(a: number, b: number): number {
  let out = 0;
  for (let i = 0; i < 6; i++) {
    const shift = 2 * i;
    const sum = (((a >> shift) & 3) + ((b >> shift) & 3)) & 3;
    out |= sum << shift;
  }
  return out;
}

function negTwistCode(a: number): number {
  let out = 0;
  for (let i = 0; i < 6; i++) {
    const shift = 2 * i;
    const inv = (4 - ((a >> shift) & 3)) & 3;
    out |= inv << shift;
  }
  return out;
}

function ensureCenterTable(): CenterTable {
  if (cachedTable) return cachedTable;

  const solved = createSolvedCube();
  const macros = new Map<number, readonly Move[]>();

  const registerMacro = (seq: readonly Move[]) => {
    const st = applyMoves(solved, seq);
    if (!isSolved(st, "color")) return;
    const code = encodeTwists(getCenterTwists(st));
    if (code === 0) return;
    const prev = macros.get(code);
    if (!prev || seq.length < prev.length) {
      macros.set(code, seq);
    }
  };

  for (const [A, B, Ainv] of SLICE_SETUPS) {
    const conj: readonly Move[] = [A, B, Ainv];
    const conjInv: readonly Move[] = [A, invertMove(B), Ainv];
    const bBase = MOVE_SPECS[B].base as SliceBase;
    const [f1, f2] = SLICE_OPP_PAIR[bBase];

    for (const s1 of SUFFIXES) {
      const X = `${f1}${s1}` as Move;
      registerMacro([...conj, X, ...conjInv, invertMove(X)]);
      const Y = `${f2}${s1}` as Move;
      registerMacro([...conj, Y, ...conjInv, invertMove(Y)]);
    }

    for (const s1 of SUFFIXES) {
      for (const s2 of SUFFIXES) {
        const X = `${f1}${s1}` as Move;
        const Y = `${f2}${s2}` as Move;
        registerMacro([...conj, X, Y, ...conjInv, invertMove(Y), invertMove(X)]);
      }
    }
  }

  for (const seq of CENTER_180_MACROS) {
    registerMacro(seq);
  }

  const dist = new Int32Array(4096).fill(1e9);
  const parentState = new Int32Array(4096).fill(-1);
  const parentMacro: (readonly Move[] | null)[] = new Array(4096).fill(null);
  dist[0] = 0;

  const buckets: number[][] = Array.from({ length: 64 }, () => []);
  buckets[0].push(0);

  const macroList = Array.from(macros.entries(), ([delta, seq]) => ({
    stepFromSolved: negTwistCode(delta),
    seq,
    cost: seq.length,
  }));

  for (let d = 0; d < buckets.length; d++) {
    const q = buckets[d];
    for (let qi = 0; qi < q.length; qi++) {
      const u = q[qi];
      if (dist[u] !== d) continue;
      for (const m of macroList) {
        const v = addTwistCodes(u, m.stepFromSolved);
        const nd = d + m.cost;
        if (nd < dist[v] && nd < buckets.length) {
          dist[v] = nd;
          parentState[v] = u;
          parentMacro[v] = m.seq;
          buckets[nd].push(v);
        }
      }
    }
  }

  cachedTable = { parentState, parentMacro };
  return cachedTable;
}

function quarterOf(move: Move): number {
  if (move.endsWith("2")) return 2;
  if (move.endsWith("'")) return 3;
  return 1;
}

function moveFromBaseQuarter(base: MoveBase, qMod4: number): Move | null {
  const q = ((qMod4 % 4) + 4) % 4;
  if (q === 0) return null;
  if (q === 1) return base;
  if (q === 2) return `${base}2` as Move;
  return `${base}'` as Move;
}

/**
 * Simplifies a move sequence by combining/cancelling consecutive moves on the same rotation axis.
 */
export function simplifyMoves(moves: readonly Move[]): Move[] {
  const out: Move[] = [];
  let i = 0;

  while (i < moves.length) {
    const axis = MOVE_SPECS[moves[i]].axis;
    const counts = new Map<MoveBase, number>();

    while (i < moves.length && MOVE_SPECS[moves[i]].axis === axis) {
      const move = moves[i];
      const base = MOVE_SPECS[move].base;
      counts.set(base, (counts.get(base) ?? 0) + quarterOf(move));
      i++;
    }

    // If previous emitted moves are on the same axis (e.g., after an intervening run cancelled),
    // merge them into `counts` so they simplify together.
    while (out.length > 0 && MOVE_SPECS[out[out.length - 1]].axis === axis) {
      const prev = out.pop()!;
      const base = MOVE_SPECS[prev].base;
      counts.set(base, (counts.get(base) ?? 0) + quarterOf(prev));
    }

    for (const [base, q] of counts) {
      const combined = moveFromBaseQuarter(base, q);
      if (combined) out.push(combined);
    }
  }

  return out;
}

/**
 * Returns how many clockwise quarter-turns each face's center cubie needs to align
 * with the cube's solved corner reference frame (0 = upright, 1 = 90° CW, 2 = 180°, 3 = 90° CCW).
 */
export function getCenterTwists(state: CubeState): Record<CubeFace, CenterTwistCount> {
  const refCorner = state.cubies.find(
    (c) => Math.abs(c.home[0]) + Math.abs(c.home[1]) + Math.abs(c.home[2]) === 3,
  );
  const refOrient = refCorner?.orientation ?? RotationMatrix3.IDENTITY;

  const twists = {} as Record<CubeFace, CenterTwistCount>;
  for (const face of CUBE_FACES) {
    const [nx, ny, nz] = FACE_NORMALS[face];
    const center = state.cubies.find(
      (c) => c.pos[0] === nx && c.pos[1] === ny && c.pos[2] === nz,
    );
    if (!center) {
      twists[face] = 0;
      continue;
    }

    const spec = MOVE_SPECS[face];
    const step = RotationMatrix3.fromAxisQuarterTurns(spec.axis, spec.quarterTurns);
    let cur = center.orientation;
    let found: CenterTwistCount = 0;
    for (let k = 0 as CenterTwistCount; k < 4; k = (k + 1) as CenterTwistCount) {
      if (cur.equals(refOrient)) {
        found = k;
        break;
      }
      cur = step.multiply(cur);
    }
    twists[face] = found;
  }

  return twists;
}

/**
 * Given a color-solved `CubeState`, returns a minimum-macro sequence of moves that orients
 * all 6 center cubies upright (Supercube solved) without disturbing corners or edges.
 */
export function solveSupercubeCenters(state: CubeState): Move[] {
  let code = encodeTwists(getCenterTwists(state));
  if (code === 0) return [];

  const { parentState, parentMacro } = ensureCenterTable();
  const out: Move[] = [];
  while (code !== 0) {
    const macro = parentMacro[code];
    if (!macro) break;
    out.push(...macro);
    code = parentState[code];
  }
  return simplifyMoves(out);
}

/**
 * Appends Supercube center-orientation moves to a color-solve sequence and simplifies
 * any cancelling boundary moves.
 */
export function appendSupercubeCenterMoves(
  state: CubeState,
  colorMoves: readonly Move[],
): Move[] {
  const afterColor = applyMoves(state, colorMoves);
  const centerMoves = solveSupercubeCenters(afterColor);
  if (centerMoves.length === 0) return [...colorMoves];
  return simplifyMoves([...colorMoves, ...centerMoves]);
}
