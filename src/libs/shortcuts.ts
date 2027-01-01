import type { CubeFace } from "../engine/index.ts";

export type FaceMoveShortcutId =
  | "move.U"
  | "move.U'"
  | "move.D"
  | "move.D'"
  | "move.L"
  | "move.L'"
  | "move.R"
  | "move.R'"
  | "move.F"
  | "move.F'"
  | "move.B"
  | "move.B'";

export type UtilityShortcutId =
  | "action.undo"
  | "action.redo"
  | "action.retry"
  | "action.newGame"
  | "action.hint"
  | "action.resetView";

export type ShortcutActionId = FaceMoveShortcutId | UtilityShortcutId;

/** Canonical combo string: optional `Mod+`, `Alt+`, `Shift+` + key token. */
export type ShortcutCombo = string;

export type ShortcutMap = Readonly<Record<ShortcutActionId, ShortcutCombo | null>>;

export type ShortcutPresetId = "standard" | "speedcuber";

export interface FaceShortcutRow {
  readonly face: CubeFace;
  readonly name: string;
  readonly cwId: FaceMoveShortcutId;
  readonly ccwId: FaceMoveShortcutId;
}

export interface UtilityShortcutItem {
  readonly id: UtilityShortcutId;
  readonly label: string;
}

export const FACE_SHORTCUT_ROWS: readonly FaceShortcutRow[] = [
  { face: "U", name: "Up", cwId: "move.U", ccwId: "move.U'" },
  { face: "D", name: "Down", cwId: "move.D", ccwId: "move.D'" },
  { face: "L", name: "Left", cwId: "move.L", ccwId: "move.L'" },
  { face: "R", name: "Right", cwId: "move.R", ccwId: "move.R'" },
  { face: "F", name: "Front", cwId: "move.F", ccwId: "move.F'" },
  { face: "B", name: "Back", cwId: "move.B", ccwId: "move.B'" },
];

export const UTILITY_SHORTCUT_ITEMS: readonly UtilityShortcutItem[] = [
  { id: "action.undo", label: "Undo" },
  { id: "action.redo", label: "Redo" },
  { id: "action.retry", label: "Retry" },
  { id: "action.newGame", label: "New Game" },
  { id: "action.hint", label: "Hint" },
  { id: "action.resetView", label: "Reset View" },
];

export const SHORTCUT_ACTION_IDS: readonly ShortcutActionId[] = [
  ...FACE_SHORTCUT_ROWS.flatMap((row) => [row.cwId, row.ccwId]),
  ...UTILITY_SHORTCUT_ITEMS.map((item) => item.id),
];

export const SHORTCUT_ACTION_LABELS: Readonly<Record<ShortcutActionId, string>> = {
  "move.U": "Up (U)",
  "move.U'": "Up CCW (U')",
  "move.D": "Down (D)",
  "move.D'": "Down CCW (D')",
  "move.L": "Left (L)",
  "move.L'": "Left CCW (L')",
  "move.R": "Right (R)",
  "move.R'": "Right CCW (R')",
  "move.F": "Front (F)",
  "move.F'": "Front CCW (F')",
  "move.B": "Back (B)",
  "move.B'": "Back CCW (B')",
  "action.undo": "Undo",
  "action.redo": "Redo",
  "action.retry": "Retry",
  "action.newGame": "New Game",
  "action.hint": "Hint",
  "action.resetView": "Reset View",
};

export const MOVE_SHORTCUT_TARGET: Readonly<
  Record<FaceMoveShortcutId, { readonly face: CubeFace; readonly modifier: "" | "'" }>
> = {
  "move.U": { face: "U", modifier: "" },
  "move.U'": { face: "U", modifier: "'" },
  "move.D": { face: "D", modifier: "" },
  "move.D'": { face: "D", modifier: "'" },
  "move.L": { face: "L", modifier: "" },
  "move.L'": { face: "L", modifier: "'" },
  "move.R": { face: "R", modifier: "" },
  "move.R'": { face: "R", modifier: "'" },
  "move.F": { face: "F", modifier: "" },
  "move.F'": { face: "F", modifier: "'" },
  "move.B": { face: "B", modifier: "" },
  "move.B'": { face: "B", modifier: "'" },
};

export const STANDARD_SHORTCUTS: ShortcutMap = {
  "move.U": "U",
  "move.U'": "Shift+U",
  "move.D": "D",
  "move.D'": "Shift+D",
  "move.L": "L",
  "move.L'": "Shift+L",
  "move.R": "R",
  "move.R'": "Shift+R",
  "move.F": "F",
  "move.F'": "Shift+F",
  "move.B": "B",
  "move.B'": "Shift+B",
  "action.undo": "Mod+Z",
  "action.redo": "Mod+Shift+Z",
  "action.retry": null,
  "action.newGame": null,
  "action.hint": null,
  "action.resetView": null,
};

/** Heise / qCube two-handed speedcubing layout. */
export const SPEEDCUBER_SHORTCUTS: ShortcutMap = {
  "move.U": "J",
  "move.U'": "F",
  "move.D": "S",
  "move.D'": "L",
  "move.L": "D",
  "move.L'": "E",
  "move.R": "I",
  "move.R'": "K",
  "move.F": "H",
  "move.F'": "G",
  "move.B": "W",
  "move.B'": "O",
  "action.undo": "Mod+Z",
  "action.redo": "Mod+Shift+Z",
  "action.retry": null,
  "action.newGame": null,
  "action.hint": null,
  "action.resetView": null,
};

export const DEFAULT_SHORTCUTS: ShortcutMap = STANDARD_SHORTCUTS;

export const SHORTCUT_PRESETS: Readonly<Record<ShortcutPresetId, ShortcutMap>> = {
  standard: STANDARD_SHORTCUTS,
  speedcuber: SPEEDCUBER_SHORTCUTS,
};

const PURE_MODIFIER_KEYS = new Set([
  "Shift",
  "Control",
  "Meta",
  "Alt",
  "AltGraph",
  "OS",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Dead",
  "Unidentified",
]);

const RESERVED_KEYS = new Set(["Escape", "Tab"]);

const NAMED_KEYS = new Set([
  "Enter",
  "Backspace",
  "Delete",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "F1",
  "F2",
  "F3",
  "F4",
  "F5",
  "F6",
  "F7",
  "F8",
  "F9",
  "F10",
  "F11",
  "F12",
]);

const PUNCTUATION_CODE_TO_TOKEN: Readonly<Record<string, string>> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

const VALID_PUNCTUATION_TOKENS = new Set(Object.values(PUNCTUATION_CODE_TO_TOKEN));

const MODIFIER_ORDER = ["Mod", "Alt", "Shift"] as const;

export interface KeyEventLike {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

function buildCombo(
  token: string,
  mods: { mod: boolean; alt: boolean; shift: boolean },
): ShortcutCombo {
  const parts: string[] = [];
  if (mods.mod) parts.push("Mod");
  if (mods.alt) parts.push("Alt");
  if (mods.shift) parts.push("Shift");
  parts.push(token);
  return parts.join("+");
}

function normalizeKeyToken(token: string): string | null {
  if (token === "Space" || token === " ") return "Space";
  if (NAMED_KEYS.has(token)) return token;
  if (/^[0-9]$/.test(token)) return token;
  if (/^Numpad[0-9]$/.test(token)) return token;
  if (VALID_PUNCTUATION_TOKENS.has(token)) return token;
  if (/^[a-z]$/i.test(token)) return token.toUpperCase();
  return null;
}

/** Converts a DOM `KeyboardEvent` into a canonical shortcut combo, or `null` if ignored/reserved. */
export function eventToShortcutCombo(event: KeyEventLike): ShortcutCombo | null {
  if (PURE_MODIFIER_KEYS.has(event.key) || RESERVED_KEYS.has(event.key)) {
    return null;
  }

  let token: string | null = null;

  if (event.code === "Space" || event.key === " ") {
    token = "Space";
  } else if (NAMED_KEYS.has(event.key)) {
    token = event.key;
  } else {
    const digitMatch = /^Digit([0-9])$/.exec(event.code);
    if (digitMatch) {
      token = digitMatch[1];
    } else if (/^Numpad([0-9])$/.test(event.code)) {
      token = event.code;
    } else if (Object.prototype.hasOwnProperty.call(PUNCTUATION_CODE_TO_TOKEN, event.code)) {
      token = PUNCTUATION_CODE_TO_TOKEN[event.code];
    } else if (/^[a-z]$/i.test(event.key)) {
      token = event.key.toUpperCase();
    } else {
      // Fallback for macOS Option+letter or IME layouts where event.key is non-ASCII.
      const codeMatch = /^Key([A-Z])$/.exec(event.code);
      if (codeMatch) {
        token = codeMatch[1];
      }
    }
  }

  if (!token) return null;

  return buildCombo(token, {
    mod: Boolean(event.metaKey || event.ctrlKey),
    alt: Boolean(event.altKey),
    shift: Boolean(event.shiftKey),
  });
}

export function normalizeShortcutCombo(raw: string): ShortcutCombo | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const segments = trimmed.split("+");
  // Handle literal "+"? Not supported as key token (Equal is "-/="), reject empty segments.
  if (segments.some((part) => part.length === 0)) return null;

  const rawKey = segments[segments.length - 1];
  const token = normalizeKeyToken(rawKey);
  if (!token) return null;

  let mod = false;
  let alt = false;
  let shift = false;

  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i];
    if (segment === "Mod" || segment === "Ctrl" || segment === "Meta" || segment === "Cmd") {
      mod = true;
    } else if (segment === "Alt" || segment === "Option") {
      alt = true;
    } else if (segment === "Shift") {
      shift = true;
    } else {
      return null;
    }
  }

  const canonical = buildCombo(token, { mod, alt, shift });
  // Ensure normalized modifier order is valid.
  const parts = canonical.split("+");
  for (let i = 0; i < parts.length - 1; i++) {
    if (!MODIFIER_ORDER.includes(parts[i] as (typeof MODIFIER_ORDER)[number])) {
      return null;
    }
  }
  return canonical;
}

export function isValidShortcutCombo(value: unknown): value is ShortcutCombo {
  if (typeof value !== "string") return false;
  const normalized = normalizeShortcutCombo(value);
  return normalized !== null && normalized === value;
}

export function parseShortcutMap(raw: unknown): ShortcutMap {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SHORTCUTS };
  }
  const candidate = raw as Record<string, unknown>;
  const result = {} as Record<ShortcutActionId, ShortcutCombo | null>;
  const seen = new Set<ShortcutCombo>();

  for (const id of SHORTCUT_ACTION_IDS) {
    let combo: ShortcutCombo | null;
    if (Object.prototype.hasOwnProperty.call(candidate, id)) {
      const value = candidate[id];
      if (value === null) {
        combo = null;
      } else if (typeof value === "string") {
        combo = normalizeShortcutCombo(value) ?? DEFAULT_SHORTCUTS[id];
      } else {
        combo = DEFAULT_SHORTCUTS[id];
      }
    } else {
      combo = DEFAULT_SHORTCUTS[id];
    }

    if (combo !== null) {
      if (seen.has(combo)) {
        combo = null;
      } else {
        seen.add(combo);
      }
    }

    result[id] = combo;
  }

  return result;
}

export function assignShortcut(
  map: ShortcutMap,
  actionId: ShortcutActionId,
  combo: ShortcutCombo | null,
): { next: ShortcutMap; replacedAction: ShortcutActionId | null } {
  const next = { ...map } as Record<ShortcutActionId, ShortcutCombo | null>;
  let replacedAction: ShortcutActionId | null = null;

  if (combo !== null) {
    for (const id of SHORTCUT_ACTION_IDS) {
      if (id !== actionId && next[id] === combo) {
        next[id] = null;
        replacedAction = id;
      }
    }
  }

  next[actionId] = combo;
  return { next, replacedAction };
}

export function buildShortcutLookup(map: ShortcutMap): ReadonlyMap<ShortcutCombo, ShortcutActionId> {
  const lookup = new Map<ShortcutCombo, ShortcutActionId>();
  for (const id of SHORTCUT_ACTION_IDS) {
    const combo = map[id];
    if (combo !== null && !lookup.has(combo)) {
      lookup.set(combo, id);
    }
  }
  return lookup;
}

function mapsEqual(a: ShortcutMap, b: ShortcutMap): boolean {
  for (const id of SHORTCUT_ACTION_IDS) {
    if (a[id] !== b[id]) return false;
  }
  return true;
}

export function detectShortcutPreset(map: ShortcutMap): ShortcutPresetId | "custom" {
  if (mapsEqual(map, STANDARD_SHORTCUTS)) return "standard";
  if (mapsEqual(map, SPEEDCUBER_SHORTCUTS)) return "speedcuber";
  return "custom";
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? navigator.platform ?? navigator.userAgent ?? "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

const MAC_KEY_SYMBOLS: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Backspace: "⌫",
  Delete: "⌦",
  Enter: "↩",
};

function formatKeyToken(token: string, isMac: boolean): string {
  if (token.startsWith("Numpad")) {
    return `Num${token.slice(6)}`;
  }
  if (isMac && Object.prototype.hasOwnProperty.call(MAC_KEY_SYMBOLS, token)) {
    return MAC_KEY_SYMBOLS[token];
  }
  return token;
}

export function formatShortcutDisplay(combo: ShortcutCombo, isMac = isMacPlatform()): string {
  const parts = combo.split("+");
  const keyToken = parts[parts.length - 1];
  let hasMod = false;
  let hasAlt = false;
  let hasShift = false;

  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "Mod") hasMod = true;
    else if (parts[i] === "Alt") hasAlt = true;
    else if (parts[i] === "Shift") hasShift = true;
  }

  const formattedKey = formatKeyToken(keyToken, isMac);

  if (isMac) {
    const prefix = `${hasAlt ? "⌥" : ""}${hasShift ? "⇧" : ""}${hasMod ? "⌘" : ""}`;
    return `${prefix}${formattedKey}`;
  }

  const labels: string[] = [];
  if (hasMod) labels.push("Ctrl");
  if (hasAlt) labels.push("Alt");
  if (hasShift) labels.push("Shift");
  labels.push(formattedKey);
  return labels.join("+");
}

export function formatControlTipsShortcuts(map: ShortcutMap, isMac = isMacPlatform()): string {
  const preset = detectShortcutPreset(map);
  const parts: string[] = [];

  if (preset === "standard") {
    parts.push("Keys: U D L R F B (Shift = ')");
  } else if (preset === "speedcuber") {
    parts.push("Keys: Speedcuber (I/K J/F D/E H/G S/L W/O)");
  } else {
    parts.push("Keys: Custom");
  }

  const undo = map["action.undo"];
  if (undo) {
    parts.push(`${formatShortcutDisplay(undo, isMac)} Undo`);
  }

  return parts.join(" · ");
}
