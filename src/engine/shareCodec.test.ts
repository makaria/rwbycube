import { describe, expect, it } from "vitest";
import { CLASSIC_CUBE_THEME, RWBY_DEFAULT_THEME } from "../themes/index.ts";
import { generateScramble } from "./moves.ts";
import { decodeSolveShare, encodeSolveShare } from "./shareCodec.ts";
import type { TimelineEntry } from "./timeline.ts";

describe("engine/shareCodec", () => {
  it("round-trips a 55-move timed solve under 220 characters", () => {
    const scramble = generateScramble(20);
    const solveMoves = generateScramble(55);
    let atMs = 0;
    const entries: TimelineEntry[] = solveMoves.map((move, i) => {
      const gapMs = i === 0 ? 0 : i % 10 === 0 ? 1850 : 140;
      atMs += gapMs;
      return { move, atMs, gapMs };
    });

    const encoded = encodeSolveShare({
      scramble,
      entries,
      totalMs: atMs,
      assisted: false,
      theme: CLASSIC_CUBE_THEME,
    });

    expect(encoded.startsWith("v1_")).toBe(true);
    expect(encoded.length).toBeLessThan(220);

    const decoded = decodeSolveShare(encoded);
    expect(decoded.scramble).toEqual(scramble);
    expect(decoded.entries.map((e) => e.move)).toEqual(solveMoves);
    expect(decoded.totalMs).toBe(atMs);
    expect(decoded.assisted).toBe(false);
    expect(decoded.themeId).toBe(CLASSIC_CUBE_THEME.id);
    expect(decoded.entries[10].gapMs).toBe(1850);
  });

  it("round-trips custom theme hex colors", () => {
    const customTheme = {
      ...RWBY_DEFAULT_THEME,
      id: "custom-1",
      builtIn: false,
      faces: {
        ...RWBY_DEFAULT_THEME.faces,
        U: { ...RWBY_DEFAULT_THEME.faces.U, color: "#123456" },
      },
    };

    const encoded = encodeSolveShare({
      scramble: ["R", "U"],
      entries: [
        { move: "U'", atMs: 0, gapMs: 0 },
        { move: "R'", atMs: 220, gapMs: 220 },
      ],
      totalMs: 220,
      assisted: true,
      theme: customTheme,
    });

    const decoded = decodeSolveShare(encoded);
    expect(decoded.assisted).toBe(true);
    expect(decoded.customColors?.U).toBe("#123456");
    expect(decoded.customColors?.R).toBe("#CC0000");
  });

  it("rejects malformed or truncated share payloads", () => {
    expect(() => decodeSolveShare("bad_123")).toThrow(/Invalid share link/);
    expect(() => decodeSolveShare("v1_AA")).toThrow();
  });
});
