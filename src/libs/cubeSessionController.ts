import {
  applyMoves,
  computeReplayTurnMs,
  computeSessionState,
  computeTps,
  createFreshSession,
  createSolvedCube,
  generateScramble,
  invertMove,
  isSolved,
  isSolverCancelledError,
  parseMoveSequence,
  recordMove,
  scaleGapMs,
  stepCursor,
  type CubeFace,
  type CubeState,
  type Move,
  type MoveModifier,
  type ReplayMode,
  type SolveCheckMode,
  type SolveOptions,
  type SolveResult,
  type SolveSession,
} from "../engine/index.ts";
import { shouldAutoAlignCenters, themeHasImages, type CubeTheme } from "../themes/index.ts";
import type { CommitMeta, MoveIntent } from "../scene/index.ts";
import type { CubePersistenceAdapter } from "./cubePersistence.ts";
import {
  encodeSolveShareCode,
  formatSolveSharePayload,
  shareContent,
  type InitialShareResult,
  type ShareOutcome,
  type SharePayload,
} from "./share.ts";
import {
  MOVE_SHORTCUT_TARGET,
  buildShortcutLookup,
  eventToShortcutCombo,
  type FaceMoveShortcutId,
  type ShortcutActionId,
} from "./shortcuts.ts";
import type { PersistedSolveRecord, UnreadableHistoryEntry } from "./solveHistory.ts";
import type { JsonStore } from "./store.ts";
import type { ViewerPrefs } from "./viewerPrefs.ts";

export interface SessionViewportHandle {
  isAnimating(): boolean;
  getCubeState(): CubeState;
  resetCube(state: CubeState): void;
  enqueueMove(
    move: Move,
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void;
  enqueueMoves(
    moves: readonly Move[],
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void;
  enqueueViewMove(
    viewFace: CubeFace,
    modifier?: MoveModifier,
    durationSec?: number,
    options?: { source?: "key" | "program"; intent?: MoveIntent },
  ): void;
  alignCentersSmoothly(durationSec?: number): void;
  triggerSolveBurst(theme: CubeTheme): void;
  setHintMove(move: Move | null): void;
  resetCamera(): void;
}

export interface SessionSolverHandle {
  warmUp(): void;
  cancel(): void;
  solve(state: CubeState, options?: SolveOptions): Promise<SolveResult>;
}

export interface SessionAudioHandle {
  playTurnClick(intensity?: number): void;
  playSolvedChime(): void;
  vibrate(pattern: number): void;
}

export interface ShareTarget {
  scramble: readonly Move[];
  entries: readonly SolveSession["entries"][number][];
  totalMs: number;
  assisted: boolean;
  solved?: boolean;
  theme?: CubeTheme;
}

export interface CubeSessionDeps {
  persistence: CubePersistenceAdapter;
  solver?: SessionSolverHandle | null;
  viewerPrefsStore: JsonStore<ViewerPrefs>;
  initialTheme: CubeTheme;
  initialPrefs: ViewerPrefs;
  initialShare: InitialShareResult;
  audio?: SessionAudioHandle;
  share?: (payload: SharePayload) => Promise<ShareOutcome>;
  getLocation?: () => { origin: string; pathname: string };
  replaceUrl?: (url: string) => void;
  now?: () => number;
  scrambleGenerator?: (length: number) => Move[];
  setTimeoutFn?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface CubeSessionSnapshot {
  readonly session: SolveSession;
  readonly history: PersistedSolveRecord[];
  readonly unreadableHistory: UnreadableHistoryEntry[];
  readonly storageAvailable: boolean;
  readonly shareError: string | null;
  readonly contextLost: boolean;
  readonly webglError: string | null;
  readonly animating: boolean;
  readonly replayPlaying: boolean;
  readonly replayMode: ReplayMode;
  readonly replaySpeed: number;
  readonly pausedNoticeMs: number | null;
  readonly hintMove: Move | null;
  readonly hintBusy: boolean;
  readonly customScrambleMoves: Move[] | null;
  readonly toast: string | null;
  readonly shareCopied: boolean;
  readonly currentlySolved: boolean;
  readonly autoSolveAlreadySolved: boolean;
  readonly needsCenterAlign: boolean;
  readonly tps: number;
  readonly hasScramble: boolean;
  readonly canRedo: boolean;
  readonly canRetry: boolean;
  readonly solveBannerKey: string;
}

const MAX_SCRAMBLE_MOVES = 255;
const HISTORY_CAP = 100;
const TOAST_MS = 1800;
const COPIED_RESET_MS = 1800;
const HINT_SPINNER_DELAY_MS = 100;
const SMART_PAUSE_NOTICE_MS = 1200;

export function resolveSolveCheckMode(pictureMode: boolean): SolveCheckMode {
  return pictureMode ? "picture" : "color";
}

export function resolveAutoSolveCheckMode(pictureMode: boolean, theme: CubeTheme): SolveCheckMode {
  return pictureMode || themeHasImages(theme) ? "picture" : "color";
}

const noopAudio: SessionAudioHandle = {
  playTurnClick: () => {},
  playSolvedChime: () => {},
  vibrate: () => {},
};

/**
 * Deep, framework-free session controller owning WCA timing, persistence hydration/autosave,
 * replay scheduling, custom scramble crafting, solver assist, sharing, and keyboard shortcuts.
 */
export class CubeSessionController {
  private readonly persistence: CubePersistenceAdapter;
  private solver: SessionSolverHandle | null;
  private readonly viewerPrefsStore: JsonStore<ViewerPrefs>;
  private readonly audio: SessionAudioHandle;
  private readonly shareFn: (payload: SharePayload) => Promise<ShareOutcome>;
  private readonly getLocation: () => { origin: string; pathname: string };
  private readonly replaceUrl: (url: string) => void;
  private readonly now: () => number;
  private readonly scrambleGenerator: (length: number) => Move[];
  private readonly setTimeoutFn: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimeoutFn: (id: ReturnType<typeof setTimeout>) => void;

  private readonly listeners = new Set<() => void>();
  private viewport: SessionViewportHandle | null = null;
  private activeTheme: CubeTheme;
  private prefs: ViewerPrefs;
  private shortcutLookup: ReadonlyMap<string, ShortcutActionId>;
  private keyboardBlocked = false;

  private session: SolveSession;
  private history: PersistedSolveRecord[] = [];
  private unreadableHistory: UnreadableHistoryEntry[] = [];
  private storageAvailable = true;
  private shareError: string | null;
  private contextLost = false;
  private webglError: string | null = null;
  private animating = false;
  private replayPlaying = false;
  private replayMode: ReplayMode = "smart";
  private replaySpeed = 1;
  private pausedNoticeMs: number | null = null;
  private hintMove: Move | null = null;
  private hintBusy = false;
  private customScrambleMoves: Move[] | null = null;
  private preCustomSession: SolveSession | null = null;
  private toast: string | null = null;
  private shareCopied = false;
  private solveCount = 0;

  private hydrationDone = false;
  private userTouchedSession = false;
  private suppressSessionSave: boolean;
  private autoSolving = false;
  private solveStartPerf: number | null = null;
  private lastSavedSession: SolveSession | null = null;
  private active = true;
  private hydrateGeneration = 0;

  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private hintSpinnerTimer: ReturnType<typeof setTimeout> | null = null;
  private replayTimer: ReturnType<typeof setTimeout> | null = null;

  private cachedCubeStateKey: {
    scramble: readonly Move[];
    entries: SolveSession["entries"];
    cursor: number;
    state: CubeState;
  } | null = null;
  private snapshot: CubeSessionSnapshot;

  constructor(deps: CubeSessionDeps) {
    this.persistence = deps.persistence;
    this.solver = deps.solver ?? null;
    this.viewerPrefsStore = deps.viewerPrefsStore;
    this.activeTheme = deps.initialTheme;
    this.prefs = deps.initialPrefs;
    this.shortcutLookup = buildShortcutLookup(deps.initialPrefs.shortcuts);
    this.audio = deps.audio ?? noopAudio;
    this.shareFn = deps.share ?? ((payload) => shareContent(payload, true));
    this.getLocation =
      deps.getLocation ??
      (() =>
        typeof window !== "undefined"
          ? { origin: window.location.origin, pathname: window.location.pathname }
          : { origin: "", pathname: "/" });
    this.replaceUrl =
      deps.replaceUrl ??
      ((url) => {
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", url);
        }
      });
    this.now = deps.now ?? (() => performance.now());
    this.scrambleGenerator = deps.scrambleGenerator ?? generateScramble;
    this.setTimeoutFn = deps.setTimeoutFn ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
    this.clearTimeoutFn = deps.clearTimeoutFn ?? ((id) => globalThis.clearTimeout(id));

    this.session = deps.initialShare.session ?? createFreshSession();
    this.shareError = deps.initialShare.error;
    this.suppressSessionSave =
      deps.initialShare.session !== null && deps.initialShare.session.entries.length > 0;

    this.snapshot = this.buildSnapshot();
  }

  private getCurrentCubeState(): CubeState {
    if (
      this.cachedCubeStateKey &&
      this.cachedCubeStateKey.scramble === this.session.scramble &&
      this.cachedCubeStateKey.entries === this.session.entries &&
      this.cachedCubeStateKey.cursor === this.session.cursor
    ) {
      return this.cachedCubeStateKey.state;
    }
    const state = computeSessionState(
      this.session.scramble,
      this.session.entries,
      this.session.cursor,
    );
    this.cachedCubeStateKey = {
      scramble: this.session.scramble,
      entries: this.session.entries,
      cursor: this.session.cursor,
      state,
    };
    return state;
  }

  private buildSnapshot(): CubeSessionSnapshot {
    const currentCubeState = this.getCurrentCubeState();
    const colorSolved = isSolved(currentCubeState, "color");
    const currentlySolved = this.prefs.pictureMode
      ? isSolved(currentCubeState, "picture")
      : colorSolved;
    const autoSolveAlreadySolved = isSolved(
      currentCubeState,
      resolveAutoSolveCheckMode(this.prefs.pictureMode, this.activeTheme),
    );
    const needsCenterAlign = this.prefs.pictureMode && colorSolved && !currentlySolved;
    const tps = computeTps(this.session.entries.length, this.session.totalMs);
    const hasScramble = this.session.scramble.length > 0;
    const canRedo = this.session.cursor < this.session.entries.length;
    const canRetry =
      this.session.cursor > 0 ||
      this.session.entries.length > 0 ||
      (!hasScramble && !currentlySolved);

    return {
      session: this.session,
      history: this.history,
      unreadableHistory: this.unreadableHistory,
      storageAvailable: this.storageAvailable,
      shareError: this.shareError,
      contextLost: this.contextLost,
      webglError: this.webglError,
      animating: this.animating,
      replayPlaying: this.replayPlaying,
      replayMode: this.replayMode,
      replaySpeed: this.replaySpeed,
      pausedNoticeMs: this.pausedNoticeMs,
      hintMove: this.hintMove,
      hintBusy: this.hintBusy,
      customScrambleMoves: this.customScrambleMoves,
      toast: this.toast,
      shareCopied: this.shareCopied,
      currentlySolved,
      autoSolveAlreadySolved,
      needsCenterAlign,
      tps,
      hasScramble,
      canRedo,
      canRetry,
      solveBannerKey: String(this.solveCount),
    };
  }

  private emit(): void {
    if (!this.active) return;
    this.snapshot = this.buildSnapshot();
    this.persistSessionIfNeeded();
    for (const listener of this.listeners) {
      listener();
    }
  }

  private persistSessionIfNeeded(): void {
    if (
      !this.hydrationDone ||
      !this.storageAvailable ||
      this.suppressSessionSave ||
      this.session === this.lastSavedSession
    ) {
      return;
    }
    this.lastSavedSession = this.session;
    if (this.session.scramble.length === 0 && this.session.entries.length === 0) {
      void this.persistence.saveActiveSession(null);
      return;
    }
    void this.persistence.saveActiveSession({
      scramble: this.session.scramble,
      entries: this.session.entries,
      cursor: this.session.cursor,
      phase: this.session.phase,
      assisted: this.session.assisted,
      totalMs: this.session.totalMs,
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): CubeSessionSnapshot => this.snapshot;

  getLiveElapsedMs(): number | null {
    if (this.session.phase !== "solving" || this.replayPlaying || this.solveStartPerf === null) {
      return null;
    }
    return this.now() - this.solveStartPerf;
  }

  attachViewport(viewport: SessionViewportHandle | null): void {
    this.viewport = viewport;
    if (viewport) {
      viewport.setHintMove(this.hintMove);
    }
  }

  attachSolver(solver: SessionSolverHandle | null): void {
    this.solver = solver;
  }

  start(): void {
    this.active = true;
    void this.hydrate();
  }

  stop(): void {
    this.active = false;
    this.hydrateGeneration += 1;
    this.stopReplayInternal(false);
    this.clearHintSpinner();
    this.solver?.cancel();
    if (this.toastTimer !== null) {
      this.clearTimeoutFn(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.copiedTimer !== null) {
      this.clearTimeoutFn(this.copiedTimer);
      this.copiedTimer = null;
    }
  }

  syncContext(params: {
    activeTheme: CubeTheme;
    prefs: ViewerPrefs;
    keyboardBlocked: boolean;
  }): void {
    const themeChanged = this.activeTheme !== params.activeTheme;
    const prefsChanged = this.prefs !== params.prefs;
    const shortcutChanged = this.prefs.shortcuts !== params.prefs.shortcuts;

    this.activeTheme = params.activeTheme;
    this.prefs = params.prefs;
    this.keyboardBlocked = params.keyboardBlocked;
    if (shortcutChanged) {
      this.shortcutLookup = buildShortcutLookup(params.prefs.shortcuts);
    }
    if (themeChanged || prefsChanged) {
      this.emit();
    }
  }

  setContextLost(lost: boolean): void {
    if (this.contextLost === lost) return;
    this.contextLost = lost;
    this.emit();
  }

  setWebglError(message: string | null): void {
    if (this.webglError === message) return;
    this.webglError = message;
    this.emit();
  }

  private showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer !== null) this.clearTimeoutFn(this.toastTimer);
    this.toastTimer = this.setTimeoutFn(() => {
      this.toastTimer = null;
      this.toast = null;
      this.emit();
    }, TOAST_MS);
    this.emit();
  }

  private clearHintSpinner(): void {
    if (this.hintSpinnerTimer !== null) {
      this.clearTimeoutFn(this.hintSpinnerTimer);
      this.hintSpinnerTimer = null;
    }
    if (this.hintBusy) {
      this.hintBusy = false;
    }
  }

  async hydrate(): Promise<void> {
    const gen = ++this.hydrateGeneration;
    if (this.suppressSessionSave && !this.viewerPrefsStore.get().showReplayBar) {
      this.viewerPrefsStore.set({ ...this.viewerPrefsStore.get(), showReplayBar: true });
    }

    const available = await this.persistence.isAvailable();
    if (!this.active || gen !== this.hydrateGeneration) return;
    if (!available) {
      this.storageAvailable = false;
      this.hydrationDone = true;
      this.emit();
      return;
    }

    const skipSessionRestore = this.suppressSessionSave || this.session.scramble.length > 0;
    const [loadedHistory, restoredSession] = await Promise.all([
      this.persistence.loadHistory(),
      skipSessionRestore ? Promise.resolve(null) : this.persistence.loadActiveSession(),
    ]);
    if (!this.active || gen !== this.hydrateGeneration) return;

    this.history = loadedHistory.entries;
    this.unreadableHistory = loadedHistory.unreadable;

    if (restoredSession && !this.userTouchedSession) {
      const nextSession: SolveSession = {
        scramble: restoredSession.scramble,
        entries: restoredSession.entries,
        cursor: restoredSession.cursor,
        phase: restoredSession.phase,
        assisted: restoredSession.assisted,
        totalMs: restoredSession.totalMs,
      };
      this.session = nextSession;
      this.lastSavedSession = nextSession;

      // Bug fix: recordMove() keeps totalMs=0 while solving; resume from the latest entry timestamp.
      if (restoredSession.phase === "solving") {
        const lastEntryMs =
          restoredSession.entries.length > 0
            ? restoredSession.entries[restoredSession.entries.length - 1]!.atMs
            : 0;
        const resumeMs = restoredSession.totalMs > 0 ? restoredSession.totalMs : lastEntryMs;
        this.solveStartPerf = this.now() - resumeMs;
      }

      this.viewport?.resetCube(
        computeSessionState(
          restoredSession.scramble,
          restoredSession.entries,
          restoredSession.cursor,
        ),
      );
    }

    this.hydrationDone = true;
    this.emit();
  }

  handleViewportCommit(nextState: CubeState, move: Move | null, meta?: CommitMeta): void {
    const nextAnimating = this.viewport ? this.viewport.isAnimating() : false;
    const animChanged = this.animating !== nextAnimating;
    this.animating = nextAnimating;

    if (move === null || meta?.intent === "silent") {
      if (animChanged) this.emit();
      return;
    }

    if (meta?.intent === "autosolve") {
      if (this.prefs.soundEnabled) {
        this.audio.playTurnClick(meta.intensity);
      }
      if (meta.batchRemaining === 0) {
        this.autoSolving = false;
        const totalAutoMoves = meta.batchTotal ?? 0;
        this.session = createFreshSession();
        this.hintMove = null;
        this.viewport?.setHintMove(null);
        this.solveStartPerf = null;
        this.viewport?.triggerSolveBurst(this.activeTheme);
        if (this.prefs.soundEnabled) {
          this.audio.playSolvedChime();
        }
        this.showToast(`Auto-solved in ${totalAutoMoves} moves (not saved to history)`);
      } else if (animChanged) {
        this.emit();
      }
      return;
    }

    if (this.prefs.soundEnabled) {
      this.audio.playTurnClick(meta?.intensity);
    }
    if (meta?.source === "drag") {
      this.audio.vibrate(10);
    }

    if (this.customScrambleMoves !== null) {
      if (this.customScrambleMoves.length >= MAX_SCRAMBLE_MOVES) {
        this.viewport?.resetCube(applyMoves(createSolvedCube(), this.customScrambleMoves));
        this.showToast(`Maximum ${MAX_SCRAMBLE_MOVES} scramble moves reached`);
        return;
      }
      this.customScrambleMoves = [...this.customScrambleMoves, move];
      this.emit();
      return;
    }

    const cur = this.session;
    this.userTouchedSession = true;
    let elapsedMs = 0;
    if (cur.entries.length === 0 || cur.cursor === 0) {
      this.solveStartPerf = this.now();
      elapsedMs = 0;
    } else if (this.solveStartPerf !== null) {
      elapsedMs = this.now() - this.solveStartPerf;
    }

    const updated = recordMove(cur, move, elapsedMs, {
      dragMs: meta?.dragMs,
      markAssisted: meta?.source === "program",
      solveCheckMode: resolveSolveCheckMode(this.prefs.pictureMode),
    });
    this.session = updated;
    this.hintMove = null;
    this.viewport?.setHintMove(null);

    if (updated.phase === "solved" && cur.phase !== "solved") {
      this.solveCount += 1;
      this.viewport?.triggerSolveBurst(this.activeTheme);
      if (this.prefs.soundEnabled) {
        this.audio.playSolvedChime();
      }
      if (!this.prefs.pictureMode && shouldAutoAlignCenters(this.activeTheme)) {
        if (!isSolved(nextState, "picture")) {
          this.viewport?.alignCentersSmoothly();
        }
      }
      void this.persistence
        .recordSolve({
          totalMs: updated.totalMs,
          moveCount: updated.entries.length,
          assisted: updated.assisted,
          themeId: this.activeTheme.id,
          scramble: updated.scramble,
          entries: updated.entries,
        })
        .then((saved) => {
          if (saved && this.active) {
            this.history = [saved, ...this.history].slice(0, HISTORY_CAP);
            this.emit();
          }
        });
    }

    this.emit();
  }

  private stopReplayInternal(shouldEmit = true): void {
    const hadState = this.replayPlaying || this.pausedNoticeMs !== null || this.replayTimer !== null;
    if (this.replayTimer !== null) {
      this.clearTimeoutFn(this.replayTimer);
      this.replayTimer = null;
    }
    this.replayPlaying = false;
    this.pausedNoticeMs = null;
    if (shouldEmit && hadState) {
      this.emit();
    }
  }

  private scheduleNextReplay(curCursor: number): void {
    if (!this.active || !this.replayPlaying) return;
    if (curCursor >= this.session.entries.length) {
      this.stopReplayInternal(true);
      return;
    }

    const entry = this.session.entries[curCursor]!;
    const scaledGap =
      curCursor === 0 ? 120 : scaleGapMs(entry.gapMs, this.replayMode, this.replaySpeed);
    const nextPausedNotice =
      this.replayMode === "smart" && entry.gapMs > SMART_PAUSE_NOTICE_MS ? entry.gapMs : null;
    if (nextPausedNotice !== this.pausedNoticeMs) {
      this.pausedNoticeMs = nextPausedNotice;
      this.emit();
    }

    this.replayTimer = this.setTimeoutFn(() => {
      this.replayTimer = null;
      if (!this.active || !this.replayPlaying || !this.viewport) return;

      const nextEntry = this.session.entries[curCursor + 1];
      const nextScaledGap = nextEntry
        ? scaleGapMs(nextEntry.gapMs, this.replayMode, this.replaySpeed)
        : 260;
      const turnSec = computeReplayTurnMs(nextScaledGap, this.replaySpeed) / 1000;

      this.viewport.enqueueMove(entry.move, turnSec, { source: "program", intent: "silent" });
      this.session = stepCursor(this.session, curCursor + 1);
      this.pausedNoticeMs = null;
      this.emit();

      this.scheduleNextReplay(curCursor + 1);
    }, scaledGap);
  }

  readonly setReplayPlaying = (next: boolean | ((prev: boolean) => boolean)): void => {
    const target = typeof next === "function" ? next(this.replayPlaying) : next;
    if (target === this.replayPlaying) return;
    if (!target) {
      this.stopReplayInternal(true);
      return;
    }
    this.replayPlaying = true;
    if (this.session.cursor >= this.session.entries.length) {
      this.viewport?.resetCube(computeSessionState(this.session.scramble, [], 0));
      this.session = stepCursor(this.session, 0);
    }
    this.emit();
    this.scheduleNextReplay(this.session.cursor);
  };

  readonly setReplayMode = (mode: ReplayMode): void => {
    if (mode === this.replayMode) return;
    this.replayMode = mode;
    if (this.replayPlaying) {
      if (this.replayTimer !== null) this.clearTimeoutFn(this.replayTimer);
      this.replayTimer = null;
      this.emit();
      this.scheduleNextReplay(this.session.cursor);
    } else {
      this.emit();
    }
  };

  readonly setReplaySpeed = (speed: number): void => {
    if (speed === this.replaySpeed) return;
    this.replaySpeed = speed;
    if (this.replayPlaying) {
      if (this.replayTimer !== null) this.clearTimeoutFn(this.replayTimer);
      this.replayTimer = null;
      this.emit();
      this.scheduleNextReplay(this.session.cursor);
    } else {
      this.emit();
    }
  };

  readonly stepToCursor = (targetCursor: number): void => {
    this.stopReplayInternal(false);
    const vp = this.viewport;
    if (!vp) return;
    const cur = this.session;
    const clamped = Math.max(0, Math.min(targetCursor, cur.entries.length));
    const delta = clamped - cur.cursor;
    if (delta === 0) {
      this.emit();
      return;
    }

    if (delta === 1) {
      vp.enqueueMove(cur.entries[cur.cursor]!.move, 0.14, { source: "program", intent: "silent" });
    } else if (delta === -1) {
      vp.enqueueMove(invertMove(cur.entries[cur.cursor - 1]!.move), 0.14, {
        source: "program",
        intent: "silent",
      });
    } else {
      vp.resetCube(computeSessionState(cur.scramble, cur.entries, clamped));
    }

    this.session = stepCursor(cur, clamped);
    this.emit();
  };

  readonly handleScramble = (): void => {
    this.stopReplayInternal(false);
    const vp = this.viewport;
    if (!vp || vp.isAnimating()) return;
    this.solver?.cancel();
    this.solver?.warmUp();
    this.userTouchedSession = true;
    // Bug fix: leaving a shared replay for a New Game re-enables active-session persistence.
    this.suppressSessionSave = false;

    const scramble = this.scrambleGenerator(this.prefs.scrambleLength);
    this.session = createFreshSession(scramble);
    this.hintMove = null;
    vp.setHintMove(null);
    this.solveStartPerf = null;

    vp.resetCube(createSolvedCube());
    vp.enqueueMoves(scramble, 0.065, { source: "program", intent: "silent" });
    this.emit();
  };

  readonly handleHint = async (): Promise<void> => {
    const vp = this.viewport;
    const solver = this.solver;
    if (!vp || !solver || vp.isAnimating()) return;
    const state = vp.getCubeState();
    const solveCheckMode = resolveSolveCheckMode(this.prefs.pictureMode);
    if (isSolved(state, solveCheckMode)) return;

    this.clearHintSpinner();
    this.hintSpinnerTimer = this.setTimeoutFn(() => {
      this.hintSpinnerTimer = null;
      this.hintBusy = true;
      this.emit();
    }, HINT_SPINNER_DELAY_MS);

    try {
      const result = await solver.solve(state, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode,
      });
      if (!this.active) return;
      this.hintMove = result.moves[0] ?? null;
      vp.setHintMove(this.hintMove);
      this.clearHintSpinner();
      this.emit();
    } catch (err) {
      this.clearHintSpinner();
      if (!this.active || isSolverCancelledError(err)) {
        this.emit();
        return;
      }
      this.showToast("Could not compute hint");
    }
  };

  readonly handleAutoSolve = async (): Promise<void> => {
    this.stopReplayInternal(false);
    const vp = this.viewport;
    const solver = this.solver;
    if (!vp || !solver || vp.isAnimating()) return;
    const state = vp.getCubeState();
    const solveCheckMode = resolveAutoSolveCheckMode(this.prefs.pictureMode, this.activeTheme);
    if (isSolved(state, solveCheckMode)) return;

    this.clearHintSpinner();
    this.hintSpinnerTimer = this.setTimeoutFn(() => {
      this.hintSpinnerTimer = null;
      this.hintBusy = true;
      this.emit();
    }, HINT_SPINNER_DELAY_MS);

    try {
      const result = await solver.solve(state, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode,
      });
      if (!this.active) return;
      this.clearHintSpinner();
      if (result.moves.length > 0) {
        this.autoSolving = true;
        this.solveStartPerf = null;
        this.hintMove = null;
        vp.setHintMove(null);
        this.animating = true;
        vp.enqueueMoves(result.moves, 0.12, { source: "program", intent: "autosolve" });
      }
      this.emit();
    } catch (err) {
      this.clearHintSpinner();
      this.autoSolving = false;
      if (!this.active || isSolverCancelledError(err)) {
        this.emit();
        return;
      }
      this.showToast("Auto-solve timed out");
    }
  };

  readonly handleRetry = (): void => {
    this.stopReplayInternal(false);
    this.solver?.cancel();
    this.autoSolving = false;
    this.userTouchedSession = true;
    this.suppressSessionSave = false;
    const hasScramble = this.session.scramble.length > 0;
    this.session = createFreshSession(hasScramble ? this.session.scramble : []);
    this.hintMove = null;
    this.viewport?.setHintMove(null);
    this.solveStartPerf = null;
    this.viewport?.resetCube(
      hasScramble ? applyMoves(createSolvedCube(), this.session.scramble) : createSolvedCube(),
    );
    this.emit();
  };

  readonly handleShare = async (target?: ShareTarget): Promise<void> => {
    const src = target ?? this.session;
    if (src.entries.length === 0 && src.scramble.length === 0) {
      this.showToast("Scramble or solve first to share");
      return;
    }
    const code = encodeSolveShareCode({
      scramble: src.scramble,
      entries: src.entries,
      totalMs: src.totalMs,
      assisted: src.assisted,
      theme: target?.theme ?? this.activeTheme,
    });
    const loc = this.getLocation();
    const url = `${loc.origin}${loc.pathname}?r=${code}`;
    const payload = formatSolveSharePayload({
      scramble: src.scramble,
      entries: src.entries,
      totalMs: src.totalMs,
      assisted: src.assisted,
      solved: target ? (target.solved ?? target.totalMs > 0) : this.session.phase === "solved",
      url,
    });
    const outcome = await this.shareFn(payload);
    if (!this.active) return;

    if (outcome === "copied") {
      this.shareCopied = true;
      if (this.copiedTimer !== null) this.clearTimeoutFn(this.copiedTimer);
      this.copiedTimer = this.setTimeoutFn(() => {
        this.copiedTimer = null;
        this.shareCopied = false;
        this.emit();
      }, COPIED_RESET_MS);
      this.showToast("Share link copied!");
    } else if (outcome === "failed") {
      this.replaceUrl(`?r=${code}`);
      this.showToast("Share URL updated in address bar");
    }
  };

  readonly enterCustomScramble = (): void => {
    this.stopReplayInternal(false);
    this.solver?.cancel();
    this.autoSolving = false;
    this.preCustomSession = this.session;
    this.customScrambleMoves = [];
    this.hintMove = null;
    this.viewport?.setHintMove(null);
    this.solveStartPerf = null;
    this.viewport?.resetCube(createSolvedCube());
    this.emit();
  };

  readonly undoCustomScrambleMove = (): void => {
    const cur = this.customScrambleMoves;
    if (!cur || cur.length === 0) return;
    const vp = this.viewport;
    if (!vp || vp.isAnimating()) return;
    const lastMove = cur[cur.length - 1]!;
    this.customScrambleMoves = cur.slice(0, -1);
    vp.enqueueMove(invertMove(lastMove), 0.14, { source: "program", intent: "silent" });
    this.emit();
  };

  readonly clearCustomScramble = (): void => {
    if (this.customScrambleMoves === null) return;
    this.customScrambleMoves = [];
    this.viewport?.resetCube(createSolvedCube());
    this.emit();
  };

  readonly applyCustomNotation = (raw: string): { ok: boolean; error?: string } => {
    let parsed: Move[];
    try {
      parsed = parseMoveSequence(raw);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Invalid move notation",
      };
    }
    if (parsed.length === 0) {
      return { ok: false, error: "Enter at least one move (e.g. R U R' F2)" };
    }
    if (parsed.length > MAX_SCRAMBLE_MOVES) {
      return { ok: false, error: `Maximum ${MAX_SCRAMBLE_MOVES} moves allowed` };
    }
    this.customScrambleMoves = parsed;
    this.viewport?.resetCube(applyMoves(createSolvedCube(), parsed));
    this.emit();
    return { ok: true };
  };

  readonly cancelCustomScramble = (): void => {
    const prev = this.preCustomSession ?? createFreshSession();
    this.preCustomSession = null;
    this.customScrambleMoves = null;
    this.session = prev;
    this.viewport?.resetCube(computeSessionState(prev.scramble, prev.entries, prev.cursor));
    this.emit();
  };

  readonly commitCustomScramble = (options?: { share?: boolean }): void => {
    const moves = this.customScrambleMoves;
    if (!moves || moves.length === 0) return;
    this.solver?.warmUp();
    this.userTouchedSession = true;
    this.suppressSessionSave = false;
    this.preCustomSession = null;
    this.customScrambleMoves = null;
    this.session = createFreshSession(moves);
    this.hintMove = null;
    this.viewport?.setHintMove(null);
    this.solveStartPerf = null;
    this.emit();
    if (options?.share) {
      void this.handleShare({
        scramble: moves,
        entries: [],
        totalMs: 0,
        assisted: false,
        solved: false,
      });
    }
  };

  readonly handleReplayRecord = (rec: PersistedSolveRecord): void => {
    this.stopReplayInternal(false);
    this.solver?.cancel();
    this.autoSolving = false;
    this.customScrambleMoves = null;
    this.preCustomSession = null;
    this.userTouchedSession = true;
    this.suppressSessionSave = false;
    if (!this.viewerPrefsStore.get().showReplayBar) {
      this.viewerPrefsStore.set({ ...this.viewerPrefsStore.get(), showReplayBar: true });
    }
    this.session = {
      scramble: rec.scramble,
      entries: rec.entries,
      cursor: 0,
      phase: "idle",
      assisted: rec.assisted,
      totalMs: rec.totalMs,
    };
    this.hintMove = null;
    this.viewport?.setHintMove(null);
    this.solveStartPerf = null;
    this.viewport?.resetCube(applyMoves(createSolvedCube(), rec.scramble));
    this.emit();
  };

  readonly handleClearShareError = (): void => {
    this.shareError = null;
    this.suppressSessionSave = false;
    this.replaceUrl(this.getLocation().pathname);
    this.emit();
  };

  readonly applyHintMove = (move: Move): void => {
    this.hintMove = null;
    this.viewport?.setHintMove(null);
    this.viewport?.enqueueMove(move, 0.16, { source: "program", intent: "user" });
    this.emit();
  };

  readonly resetCamera = (): void => {
    this.viewport?.resetCamera();
  };

  readonly deleteHistoryRecord = (rec: PersistedSolveRecord): void => {
    this.history = this.history.filter((item) => item.id !== rec.id);
    if (rec.dbId !== undefined) {
      void this.persistence.deleteHistoryEntry(rec.dbId);
    }
    this.emit();
  };

  readonly deleteUnreadableRecord = (id: number): void => {
    this.unreadableHistory = this.unreadableHistory.filter((item) => item.id !== id);
    void this.persistence.deleteHistoryEntry(id);
    this.emit();
  };

  readonly clearHistoryRecords = (): void => {
    this.history = [];
    this.unreadableHistory = [];
    void this.persistence.clearHistory();
    this.emit();
  };

  readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.prefs.keyboardShortcuts || this.autoSolving || this.keyboardBlocked) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "SELECT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }

    const combo = eventToShortcutCombo(event);
    if (!combo) return;

    if (
      (combo === "Space" || combo === "Enter") &&
      target?.closest?.("button, a, summary, [role='button']")
    ) {
      return;
    }

    const action = this.shortcutLookup.get(combo);
    if (!action) return;

    if (action.startsWith("move.")) {
      const moveTarget = MOVE_SHORTCUT_TARGET[action as FaceMoveShortcutId];
      event.preventDefault();
      this.stopReplayInternal(false);
      this.viewport?.enqueueViewMove(moveTarget.face, moveTarget.modifier, undefined, {
        source: "key",
        intent: "user",
      });
      this.emit();
      return;
    }

    switch (action) {
      case "action.undo":
        event.preventDefault();
        if (this.customScrambleMoves !== null) {
          this.undoCustomScrambleMove();
        } else {
          this.stepToCursor(this.session.cursor - 1);
        }
        break;
      case "action.redo":
        event.preventDefault();
        if (this.customScrambleMoves === null) {
          this.stepToCursor(this.session.cursor + 1);
        }
        break;
      case "action.retry":
        if (event.repeat || this.customScrambleMoves !== null) return;
        event.preventDefault();
        this.handleRetry();
        break;
      case "action.newGame":
        if (event.repeat || this.customScrambleMoves !== null) return;
        event.preventDefault();
        this.handleScramble();
        break;
      case "action.hint":
        if (event.repeat || this.customScrambleMoves !== null) return;
        event.preventDefault();
        void this.handleHint();
        break;
      case "action.resetView":
        if (event.repeat) return;
        event.preventDefault();
        this.resetCamera();
        break;
    }
  };

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
