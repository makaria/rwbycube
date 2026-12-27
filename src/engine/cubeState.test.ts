import { describe, expect, it } from "vitest";
import {
  ALL_MOVES,
  RotationMatrix3,
  applyMove,
  applyMoves,
  computeReplayTurnMs,
  createSolvedCube,
  formatMoveSequence,
  generateScramble,
  invertMove,
  isSolved,
  parseMoveSequence,
  scaleGapMs,
} from "./index.ts";

function cubieById(state: ReturnType<typeof createSolvedCube>, id: string) {
  const cubie = state.cubies.find((c) => c.id === id);
  if (!cubie) throw new Error(`Missing cubie ${id}`);
  return cubie;
}

function statesEqual(
  a: ReturnType<typeof createSolvedCube>,
  b: ReturnType<typeof createSolvedCube>,
): boolean {
  return a.cubies.every((c, i) => {
    const other = b.cubies[i];
    return (
      c.id === other.id &&
      c.pos[0] === other.pos[0] &&
      c.pos[1] === other.pos[1] &&
      c.pos[2] === other.pos[2] &&
      c.orientation.equals(other.orientation)
    );
  });
}

describe("RotationMatrix3", () => {
  it("supports immutable identity, axis quarter-turns, multiplication, and vector transforms", () => {
    const rotY = RotationMatrix3.fromAxisQuarterTurns("y", 1);
    expect(rotY.transformVector([1, 0, 0])).toEqual([0, 0, -1]);
    expect(rotY.multiply(RotationMatrix3.IDENTITY).equals(rotY)).toBe(true);
    expect(
      rotY
        .multiply(rotY)
        .equals(RotationMatrix3.fromAxisQuarterTurns("y", 2)),
    ).toBe(true);
    expect(
      rotY
        .multiply(RotationMatrix3.fromAxisQuarterTurns("y", -1))
        .equals(RotationMatrix3.IDENTITY),
    ).toBe(true);
  });
});

describe("cubeState", () => {
  it("creates a solved cube with 26 exterior cubies", () => {
    const solved = createSolvedCube();
    expect(solved.cubies).toHaveLength(26);
    expect(isSolved(solved, "color")).toBe(true);
    expect(isSolved(solved, "picture")).toBe(true);
  });

  it("matches right-hand-rule positions for R, U, F on the (1,1,1) corner", () => {
    const solved = createSolvedCube();
    // R turns -90° around +X: (1,1,1) -> (1,1,-1)
    expect(cubieById(applyMove(solved, "R"), "1,1,1").pos).toEqual([1, 1, -1]);
    // U turns -90° around +Y: (1,1,1) -> (-1,1,1)
    expect(cubieById(applyMove(solved, "U"), "1,1,1").pos).toEqual([-1, 1, 1]);
    // F turns -90° around +Z: (1,1,1) -> (1,-1,1)
    expect(cubieById(applyMove(solved, "F"), "1,1,1").pos).toEqual([1, -1, 1]);
  });

  it("satisfies order and inverse invariants for all 27 moves", () => {
    const solved = createSolvedCube();

    for (const move of ALL_MOVES) {
      const order = move.endsWith("2") ? 2 : 4;
      let cur = solved;
      for (let i = 0; i < order; i++) {
        cur = applyMove(cur, move);
      }
      expect(statesEqual(cur, solved)).toBe(true);

      const roundTrip = applyMove(applyMove(solved, move), invertMove(move));
      expect(statesEqual(roundTrip, solved)).toBe(true);
    }
  });

  it("commutes opposite faces and returns to solved after (R U R' U') x 6", () => {
    const solved = createSolvedCube();

    expect(statesEqual(applyMoves(solved, ["R", "L"]), applyMoves(solved, ["L", "R"]))).toBe(true);
    expect(statesEqual(applyMoves(solved, ["U", "D"]), applyMoves(solved, ["D", "U"]))).toBe(true);
    expect(statesEqual(applyMoves(solved, ["F", "B"]), applyMoves(solved, ["B", "F"]))).toBe(true);

    const sexyMove = parseMoveSequence("R U R' U'");
    let cur = solved;
    for (let i = 0; i < 6; i++) {
      cur = applyMoves(cur, sexyMove);
    }
    expect(statesEqual(cur, solved)).toBe(true);
  });

  it("distinguishes color-solved vs picture-solved when a center is twisted", () => {
    const solved = createSolvedCube();

    // Twist only the U center cubie (0,1,0) by 90° around Y
    const twistedCenter = {
      cubies: solved.cubies.map((c) =>
        c.id === "0,1,0"
          ? { ...c, orientation: RotationMatrix3.fromAxisQuarterTurns("y", 1) }
          : c,
      ),
    };
    expect(isSolved(twistedCenter, "color")).toBe(true);
    expect(isSolved(twistedCenter, "picture")).toBe(false);

    // Whole-cube rotation (U + E' + D') keeps both color and picture solved
    const rotatedCube = applyMoves(solved, ["U", "E'", "D'"]);
    expect(isSolved(rotatedCube, "color")).toBe(true);
    expect(isSolved(rotatedCube, "picture")).toBe(true);
    expect(rotatedCube.cubies[0].orientation.equals(RotationMatrix3.IDENTITY)).toBe(false);
  });
});

describe("moves & scramble", () => {
  it("parses and formats move sequences and rejects invalid tokens", () => {
    const moves = parseMoveSequence("R  U' F2   M'");
    expect(formatMoveSequence(moves)).toBe("R U' F2 M'");
    expect(parseMoveSequence("   ")).toEqual([]);
    expect(() => parseMoveSequence("R X U")).toThrow(/Invalid move token/);
  });

  it("generates valid 20-move scrambles without redundant axis repetitions", () => {
    const scramble = generateScramble(20);
    expect(scramble).toHaveLength(20);

    for (let i = 1; i < scramble.length; i++) {
      expect(scramble[i][0]).not.toBe(scramble[i - 1][0]);
    }
    for (let i = 2; i < scramble.length; i++) {
      const a = scramble[i - 2][0];
      const b = scramble[i - 1][0];
      const c = scramble[i][0];
      const axisOf = (ch: string) =>
        ch === "R" || ch === "L" ? "x" : ch === "U" || ch === "D" ? "y" : "z";
      expect(axisOf(a) === axisOf(b) && axisOf(b) === axisOf(c)).toBe(false);
    }

    const scrambled = applyMoves(createSolvedCube(), scramble);
    expect(isSolved(scrambled, "color")).toBe(false);
  });
});

describe("timeline scaling", () => {
  it("scales gaps cleanly across exact, uniform, and smart modes", () => {
    expect(scaleGapMs(500, "exact", 2)).toBe(250);
    expect(scaleGapMs(1200, "uniform", 1, { uniformMs: 300 })).toBe(300);

    // Smart mode: 1:1 up to 800ms, smoothly compressed and capped above
    expect(scaleGapMs(450, "smart", 1)).toBe(450);
    const compressed = scaleGapMs(3200, "smart", 1);
    expect(compressed).toBeGreaterThan(800);
    expect(compressed).toBeLessThanOrEqual(1800);
    expect(scaleGapMs(60000, "smart", 1)).toBe(1800);

    expect(computeReplayTurnMs(90, 1)).toBe(76.5);
    expect(computeReplayTurnMs(900, 1)).toBe(180);
  });
});
