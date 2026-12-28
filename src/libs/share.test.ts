import { afterEach, describe, expect, it, vi } from "vitest";
import { formatSolveSharePayload, parseSharePayload, shareContent } from "./share.ts";

describe("libs/share", () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("parses structured SharePayload and omits non-HTTP URLs from shareData.url", () => {
    const httpParsed = parseSharePayload({
      title: "RWBY Cube",
      text: "Solved in 10.00s",
      url: "https://example.com/?r=v1_abc",
    });
    expect(httpParsed.shareData).toEqual({
      title: "RWBY Cube",
      text: "Solved in 10.00s",
      url: "https://example.com/?r=v1_abc",
    });
    expect(httpParsed.clipboardText).toBe("Solved in 10.00s\nhttps://example.com/?r=v1_abc");

    const fileParsed = parseSharePayload({
      title: "RWBY Cube",
      text: "Solved",
      url: "file:///index.html?r=v1_abc",
    });
    expect(fileParsed.shareData.url).toBeUndefined();
    expect(fileParsed.clipboardText).toContain("file:///index.html?r=v1_abc");
  });

  it("formats solved and unsolved solve share payloads", () => {
    const solved = formatSolveSharePayload({
      scramble: ["R", "U"],
      entries: [
        { move: "U'", atMs: 0, gapMs: 0 },
        { move: "R'", atMs: 500, gapMs: 500 },
      ],
      totalMs: 2000,
      assisted: false,
      solved: true,
      url: "https://example.com/?r=v1_1",
    });
    expect(solved.text).toBe("RWBY Cube — Solved in 2.00s (2 moves · 1.0 TPS)");

    const unsolved = formatSolveSharePayload({
      scramble: ["R", "U", "F"],
      entries: [],
      totalMs: 0,
      assisted: false,
      solved: false,
      url: "https://example.com/?r=v1_2",
    });
    expect(unsolved.text).toBe("RWBY Cube — 3-move scramble · 0 moves");
  });

  it("uses navigator.share when enabled, respects AbortError, and falls back to clipboard", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, "navigator", {
      value: { share: shareMock, clipboard: { writeText: writeTextMock } },
      configurable: true,
    });

    expect(await shareContent({ text: "Hi", url: "https://example.com" }, true)).toBe("shared");
    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).not.toHaveBeenCalled();

    const abortErr = new Error("cancelled");
    abortErr.name = "AbortError";
    shareMock.mockRejectedValueOnce(abortErr);
    expect(await shareContent({ text: "Hi", url: "https://example.com" }, true)).toBe("aborted");
    expect(writeTextMock).not.toHaveBeenCalled();

    shareMock.mockRejectedValueOnce(new Error("unsupported"));
    expect(await shareContent({ text: "Hi", url: "https://example.com" }, true)).toBe("copied");
    expect(writeTextMock).toHaveBeenCalledWith("Hi\nhttps://example.com");
  });
});
