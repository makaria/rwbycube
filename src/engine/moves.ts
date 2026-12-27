import type { Axis, CubeFace, GridVector3, LayerCoord, Move, MoveBase, MoveSpec } from "./types.ts";

export const FACE_NORMALS: Readonly<Record<CubeFace, GridVector3>> = {
  R: [1, 0, 0],
  L: [-1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
};

interface BaseSpec {
  readonly axis: Axis;
  readonly layer: LayerCoord;
  /** Right-hand-rule quarter-turn sign for a clockwise (unmodified) face turn. */
  readonly cwQuarterTurn: -1 | 1;
}

const BASE_SPECS: Readonly<Record<MoveBase, BaseSpec>> = {
  R: { axis: "x", layer: 1, cwQuarterTurn: -1 },
  L: { axis: "x", layer: -1, cwQuarterTurn: 1 },
  M: { axis: "x", layer: 0, cwQuarterTurn: 1 }, // Follows L
  U: { axis: "y", layer: 1, cwQuarterTurn: -1 },
  D: { axis: "y", layer: -1, cwQuarterTurn: 1 },
  E: { axis: "y", layer: 0, cwQuarterTurn: 1 }, // Follows D
  F: { axis: "z", layer: 1, cwQuarterTurn: -1 },
  B: { axis: "z", layer: -1, cwQuarterTurn: 1 },
  S: { axis: "z", layer: 0, cwQuarterTurn: -1 }, // Follows F
};

const MOVE_BASES: readonly MoveBase[] = ["U", "D", "F", "B", "R", "L", "M", "E", "S"];
const OUTER_BASES: readonly CubeFace[] = ["U", "D", "F", "B", "R", "L"];

function buildMoveSpecs(): Record<Move, MoveSpec> {
  const specs = {} as Record<Move, MoveSpec>;
  for (const base of MOVE_BASES) {
    const { axis, layer, cwQuarterTurn } = BASE_SPECS[base];
    const invQuarterTurn: -1 | 1 = cwQuarterTurn === 1 ? -1 : 1;
    specs[base] = { move: base, base, axis, layer, quarterTurns: cwQuarterTurn };
    specs[`${base}'`] = { move: `${base}'`, base, axis, layer, quarterTurns: invQuarterTurn };
    specs[`${base}2`] = { move: `${base}2`, base, axis, layer, quarterTurns: 2 };
  }
  return specs;
}

/**
 * Single source of truth for all 27 moves, shared by the pure engine and Three.js animations.
 */
export const MOVE_SPECS: Readonly<Record<Move, MoveSpec>> = buildMoveSpecs();

export const ALL_MOVES: readonly Move[] = Object.keys(MOVE_SPECS) as Move[];

export const OUTER_MOVES: readonly Move[] = OUTER_BASES.flatMap((base) => [
  base,
  `${base}'` as Move,
  `${base}2` as Move,
]);

export function isMove(value: string): value is Move {
  return Object.prototype.hasOwnProperty.call(MOVE_SPECS, value);
}

export function invertMove(move: Move): Move {
  if (move.endsWith("2")) return move;
  if (move.endsWith("'")) return move.slice(0, -1) as Move;
  return `${move}'` as Move;
}

export function parseMoveSequence(notation: string): Move[] {
  const trimmed = notation.trim();
  if (!trimmed) return [];
  const tokens = trimmed.split(/\s+/);
  return tokens.map((token) => {
    if (!isMove(token)) {
      throw new Error(`Invalid move token: "${token}"`);
    }
    return token;
  });
}

export function formatMoveSequence(moves: readonly Move[]): string {
  return moves.join(" ");
}

/**
 * Generates a WCA-style random outer-face scramble:
 * - Never repeats the same face consecutively (e.g. R R')
 * - Never repeats the same axis twice consecutively across opposite faces (e.g. R L R)
 */
export function generateScramble(length = 20, rng: () => number = Math.random): Move[] {
  const scramble: Move[] = [];
  const modifiers = ["", "'", "2"] as const;

  let prevBase: CubeFace | null = null;
  let prevAxis: Axis | null = null;
  let prevAxisCount = 0;

  for (let i = 0; i < length; i++) {
    const candidates = OUTER_BASES.filter((base) => {
      if (base === prevBase) return false;
      const { axis } = BASE_SPECS[base];
      if (axis === prevAxis && prevAxisCount >= 2) return false;
      return true;
    });

    const base = candidates[Math.floor(rng() * candidates.length)];
    const mod = modifiers[Math.floor(rng() * modifiers.length)];
    const { axis } = BASE_SPECS[base];

    if (axis === prevAxis) {
      prevAxisCount += 1;
    } else {
      prevAxis = axis;
      prevAxisCount = 1;
    }
    prevBase = base;
    scramble.push(`${base}${mod}` as Move);
  }

  return scramble;
}
