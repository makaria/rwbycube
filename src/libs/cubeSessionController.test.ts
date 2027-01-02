import { describe, expect, it, vi } from "vitest";
import {
  SolverCancelledError,
  applyMove,
  applyMoves,
  createSolvedCube,
  type CubeState,
  type Move,
} from "../engine/index.ts";
import { RWBY_DEFAULT_THEME } from "../themes/index.ts";
import {
  createCubePersistence,
  createMemoryStorageBackend,
} from "./cubePersistence.ts";
import {
  CubeSessionController,
  type SessionSolverHandle,
  type SessionViewportHandle,
} from "./cubeSessionController.ts";
import { createMemoryStorage } from "./store.ts";
import { createViewerPrefsStore } from "./viewerPrefs.ts";

function createFakeViewport(initialState: CubeState = createSolvedCube()) {
  let state = initialState;
  let animating = false;
  const enqueued: Move[] = [];
  const vp: SessionViewportHandle = {
    isAnimating: () => animating,
    getCubeState: () => state,
    resetCube: (next) => {
      state = next;
    },
    enqueueMove: (move) => {
      enqueued.push(move);
      state = applyMove(state, move);
    },
    enqueueMoves: (moves) => {
      enqueued.push(...moves);
      state = applyMoves(state, moves);
    },
    enqueueViewMove: (face, mod = "") => {
      const m = `${face}${mod}` as Move;
      enqueued.push(m);
      state = applyMove(state, m);
    },
    alignCentersSmoothly: vi.fn(),
    triggerSolveBurst: vi.fn(),
    setHintMove: vi.fn(),
    resetCamera: vi.fn(),
  };
  return {
    vp,
    enqueued,
    setState: (s: CubeState) => {
      state = s;
    },
    setAnimating: (a: boolean) => {
      animating = a;
    },
  };
}

function createHarness(options?: {
  initialSession?: Parameters<typeof createCubePersistence>[0];
  solver?: Partial<SessionSolverHandle>;
  initialShare?: ConstructorParameters<typeof CubeSessionController>[0]["initialShare"];
  scramble?: Move[];
}) {
  let clockMs = 1000;
  const backend = createMemoryStorageBackend(
    options?.initialSession?.backend ? undefined : undefined,
  );
  const persistence = createCubePersistence({
    backend: options?.initialSession?.backend ?? backend,
    legacyStorage: null,
    onRestoreIssue: vi.fn(),
  });
  const prefsStore = createViewerPrefsStore(createMemoryStorage(), { isDesktop: true });
  const solver: SessionSolverHandle = {
    warmUp: options?.solver?.warmUp ?? vi.fn(),
    cancel: options?.solver?.cancel ?? vi.fn(),
    solve:
      options?.solver?.solve ??
      vi.fn(async () => ({ moves: ["R'"] as Move[], phase1Length: 1, phase2Length: 0, elapsedMs: 1 })),
  };
  const viewport = createFakeViewport();
  const controller = new CubeSessionController({
    persistence,
    solver,
    viewerPrefsStore: prefsStore,
    initialTheme: RWBY_DEFAULT_THEME,
    initialPrefs: prefsStore.get(),
    initialShare: options?.initialShare ?? { session: null, themeOverride: null, error: null },
    now: () => clockMs,
    scrambleGenerator: () => options?.scramble ?? ["R"],
    share: async () => "copied",
    replaceUrl: vi.fn(),
    getLocation: () => ({ origin: "https://example.test", pathname: "/" }),
  });
  controller.attachViewport(viewport.vp);

  return {
    controller,
    persistence,
    prefsStore,
    solver,
    viewport,
    advanceClock: (ms: number) => {
      clockMs += ms;
    },
  };
}

describe("libs/cubeSessionController", () => {
  it("runs a full WCA solve lifecycle and saves history while excluding auto-solve", async () => {
    const h = createHarness({ scramble: ["R"] });
    await h.controller.hydrate();

    h.controller.handleScramble();
    expect(h.controller.getSnapshot().session.phase).toBe("idle");

    // First move starts the clock
    const solvedState = createSolvedCube();
    h.controller.handleViewportCommit(solvedState, "R'", { source: "drag", intent: "user" });
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().history).toHaveLength(1);
    });
    const snap = h.controller.getSnapshot();
    expect(snap.session.phase).toBe("solved");
    expect(h.viewport.vp.triggerSolveBurst).toHaveBeenCalledTimes(1);

    // Auto-solve does NOT save a second history record
    h.controller.handleViewportCommit(solvedState, "R'", {
      source: "program",
      intent: "autosolve",
      batchRemaining: 0,
      batchTotal: 1,
    });
    expect(h.controller.getSnapshot().history).toHaveLength(1);
    expect(h.controller.getSnapshot().toast).toMatch(/not saved to history/i);

    h.controller.dispose();
  });

  it("resumes the WCA timer when restoring a mid-solve session whose totalMs is 0", async () => {
    const h = createHarness({
      initialSession: {
        backend: createMemoryStorageBackend({
          configs: {
            "rwbycube:active-session": {
              scramble: ["R", "U"],
              entries: [
                { move: "U'", atMs: 0, gapMs: 0 },
                { move: "F", atMs: 2500, gapMs: 2500 },
              ],
              cursor: 2,
              phase: "solving",
              assisted: false,
              totalMs: 0,
            },
          },
        }),
      },
    });
    await h.controller.hydrate();

    expect(h.controller.getLiveElapsedMs()).toBe(2500);
    h.advanceClock(1200);
    expect(h.controller.getLiveElapsedMs()).toBe(3700);
    h.controller.dispose();
  });

  it("re-enables active-session saving after leaving a shared replay for a New Game", async () => {
    const h = createHarness({
      scramble: ["F"],
      initialShare: {
        session: {
          scramble: ["R"],
          entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
          cursor: 0,
          phase: "idle",
          assisted: false,
          totalMs: 1200,
        },
        themeOverride: null,
        error: null,
      },
    });
    await h.controller.hydrate();

    // During shared replay, stepping must NOT overwrite persisted active session
    h.controller.stepToCursor(1);
    expect(await h.persistence.loadActiveSession()).toBeNull();

    // Starting a New Game re-enables active-session persistence
    h.controller.handleScramble();
    expect((await h.persistence.loadActiveSession())?.scramble).toEqual(["F"]);
    h.controller.dispose();
  });

  it("suppresses error toasts when Hint or Auto-Solve is cancelled with SolverCancelledError", async () => {
    const h = createHarness({
      solver: {
        solve: () => Promise.reject(new SolverCancelledError()),
      },
    });
    await h.controller.hydrate();
    h.viewport.setState(applyMove(createSolvedCube(), "R"));

    await h.controller.handleHint();
    expect(h.controller.getSnapshot().toast).toBeNull();

    await h.controller.handleAutoSolve();
    expect(h.controller.getSnapshot().toast).toBeNull();
    h.controller.dispose();
  });

  it("handles custom scramble crafting, 255-move cap, cancel restore, and keyboard gating", async () => {
    const h = createHarness({ scramble: ["R"] });
    await h.controller.hydrate();
    h.controller.handleScramble();

    h.controller.enterCustomScramble();
    expect(h.controller.getSnapshot().customScrambleMoves).toEqual([]);
    expect(h.controller.applyCustomNotation("R U F2").ok).toBe(true);
    expect(h.controller.getSnapshot().customScrambleMoves).toEqual(["R", "U", "F2"]);

    h.controller.undoCustomScrambleMove();
    expect(h.controller.getSnapshot().customScrambleMoves).toEqual(["R", "U"]);

    const tooLong = Array.from({ length: 256 }, () => "R").join(" ");
    expect(h.controller.applyCustomNotation(tooLong).ok).toBe(false);

    h.controller.cancelCustomScramble();
    expect(h.controller.getSnapshot().customScrambleMoves).toBeNull();
    expect(h.controller.getSnapshot().session.scramble).toEqual(["R"]);

    // Keyboard dispatch respects keyboardBlocked
    const preventDefault = vi.fn();
    h.controller.syncContext({
      activeTheme: RWBY_DEFAULT_THEME,
      prefs: h.prefsStore.get(),
      keyboardBlocked: true,
    });
    h.controller.handleKeyDown({
      key: "r",
      code: "KeyR",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      target: null,
      preventDefault,
    } as unknown as KeyboardEvent);
    expect(preventDefault).not.toHaveBeenCalled();

    h.controller.dispose();
  });

  it("supports React 19 StrictMode stop/remount without losing listeners or solver", async () => {
    const h = createHarness({
      scramble: ["R"],
      initialShare: {
        session: {
          scramble: ["R"],
          entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
          cursor: 0,
          phase: "idle",
          assisted: false,
          totalMs: 1200,
        },
        themeOverride: null,
        error: null,
      },
    });
    const listener = vi.fn();
    h.controller.subscribe(listener);

    // Side effect (enabling replay bar) must happen on start()/hydrate(), not in constructor
    expect(h.prefsStore.get().showReplayBar).toBe(false);

    h.controller.start();
    h.controller.stop();
    const nextSolver: SessionSolverHandle = {
      warmUp: vi.fn(),
      cancel: vi.fn(),
      solve: vi.fn(async () => ({ moves: ["U'"] as Move[], phase1Length: 1, phase2Length: 0, elapsedMs: 1 })),
    };
    h.controller.attachSolver(nextSolver);
    h.controller.start();
    await vi.waitFor(() => {
      expect(h.prefsStore.get().showReplayBar).toBe(true);
    });

    h.controller.handleScramble();
    expect(nextSolver.warmUp).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalled();
    h.controller.dispose();
  });
});
