import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHORTCUTS,
  SPEEDCUBER_SHORTCUTS,
  STANDARD_SHORTCUTS,
  assignShortcut,
  buildShortcutLookup,
  detectShortcutPreset,
  eventToShortcutCombo,
  formatControlTipsShortcuts,
  formatShortcutDisplay,
  isValidShortcutCombo,
  normalizeShortcutCombo,
  parseShortcutMap,
} from "./shortcuts.ts";

describe("shortcuts", () => {
  describe("eventToShortcutCombo", () => {
    it("parses letters with canonical modifier order", () => {
      expect(eventToShortcutCombo({ key: "r", code: "KeyR" })).toBe("R");
      expect(eventToShortcutCombo({ key: "R", code: "KeyR", shiftKey: true })).toBe("Shift+R");
      expect(
        eventToShortcutCombo({ key: "z", code: "KeyZ", metaKey: true, shiftKey: true }),
      ).toBe("Mod+Shift+Z");
      expect(
        eventToShortcutCombo({ key: "a", code: "KeyA", ctrlKey: true, altKey: true }),
      ).toBe("Mod+Alt+A");
    });

    it("uses event.code for digits and punctuation even when Shift is held", () => {
      expect(eventToShortcutCombo({ key: "!", code: "Digit1", shiftKey: true })).toBe("Shift+1");
      expect(eventToShortcutCombo({ key: "0", code: "Digit0" })).toBe("0");
      expect(eventToShortcutCombo({ key: ":", code: "Semicolon", shiftKey: true })).toBe("Shift+;");
      expect(eventToShortcutCombo({ key: "Numpad4", code: "Numpad4" })).toBe("Numpad4");
      expect(eventToShortcutCombo({ key: " ", code: "Space" })).toBe("Space");
    });

    it("falls back to event.code Key* for macOS Option+letter and IME inputs", () => {
      expect(eventToShortcutCombo({ key: "®", code: "KeyR", altKey: true })).toBe("Alt+R");
      expect(eventToShortcutCombo({ key: "Process", code: "KeyI" })).toBe("I");
    });

    it("parses navigation and function keys", () => {
      expect(eventToShortcutCombo({ key: "ArrowLeft", code: "ArrowLeft" })).toBe("ArrowLeft");
      expect(eventToShortcutCombo({ key: "Enter", code: "Enter" })).toBe("Enter");
      expect(eventToShortcutCombo({ key: "F2", code: "F2" })).toBe("F2");
    });

    it("ignores pure modifiers and reserved keys", () => {
      expect(eventToShortcutCombo({ key: "Shift", code: "ShiftLeft", shiftKey: true })).toBeNull();
      expect(eventToShortcutCombo({ key: "Control", code: "ControlLeft", ctrlKey: true })).toBeNull();
      expect(eventToShortcutCombo({ key: "Meta", code: "MetaLeft", metaKey: true })).toBeNull();
      expect(eventToShortcutCombo({ key: "Alt", code: "AltLeft", altKey: true })).toBeNull();
      expect(eventToShortcutCombo({ key: "Escape", code: "Escape" })).toBeNull();
      expect(eventToShortcutCombo({ key: "Tab", code: "Tab" })).toBeNull();
    });
  });

  describe("normalizeShortcutCombo / isValidShortcutCombo", () => {
    it("normalizes modifier aliases and rejects invalid combos", () => {
      expect(normalizeShortcutCombo("Shift+Ctrl+r")).toBe("Mod+Shift+R");
      expect(normalizeShortcutCombo("Option+u")).toBe("Alt+U");
      expect(isValidShortcutCombo("Mod+Shift+Z")).toBe(true);
      expect(isValidShortcutCombo("Shift+Mod+Z")).toBe(false);
      expect(isValidShortcutCombo("Escape")).toBe(false);
      expect(isValidShortcutCombo("")).toBe(false);
    });
  });

  describe("parseShortcutMap", () => {
    it("returns default shortcuts when missing or corrupt", () => {
      expect(parseShortcutMap(undefined)).toEqual(DEFAULT_SHORTCUTS);
      expect(parseShortcutMap("bad")).toEqual(DEFAULT_SHORTCUTS);
    });

    it("validates fields independently, preserves null unbinds, and deduplicates conflicts", () => {
      const parsed = parseShortcutMap({
        "move.R": "I",
        "move.U": "I", // duplicates move.R -> cleared to null
        "action.retry": null,
        "action.hint": "Shift+Ctrl+h", // normalized to Mod+Shift+H
        "action.resetView": 123, // invalid -> default null
      });

      // FACE_SHORTCUT_ROWS lists U before R, so U claims "I" first and R becomes null.
      expect(parsed["move.U"]).toBe("I");
      expect(parsed["move.R"]).toBeNull();
      expect(parsed["action.retry"]).toBeNull();
      expect(parsed["action.hint"]).toBe("Mod+Shift+H");
      expect(parsed["action.resetView"]).toBeNull();
      expect(parsed["move.L"]).toBe(STANDARD_SHORTCUTS["move.L"]);
    });
  });

  describe("assignShortcut", () => {
    it("clears the previous owner on conflict and supports unbinding", () => {
      const { next, replacedAction } = assignShortcut(STANDARD_SHORTCUTS, "action.retry", "R");
      expect(replacedAction).toBe("move.R");
      expect(next["action.retry"]).toBe("R");
      expect(next["move.R"]).toBeNull();

      const unbound = assignShortcut(next, "action.retry", null);
      expect(unbound.replacedAction).toBeNull();
      expect(unbound.next["action.retry"]).toBeNull();
    });
  });

  describe("detectShortcutPreset & buildShortcutLookup", () => {
    it("detects standard, speedcuber, and custom presets", () => {
      expect(detectShortcutPreset(STANDARD_SHORTCUTS)).toBe("standard");
      expect(detectShortcutPreset(SPEEDCUBER_SHORTCUTS)).toBe("speedcuber");
      const { next } = assignShortcut(STANDARD_SHORTCUTS, "action.retry", "0");
      expect(detectShortcutPreset(next)).toBe("custom");
    });

    it("builds a lookup omitting unbound actions", () => {
      const lookup = buildShortcutLookup(SPEEDCUBER_SHORTCUTS);
      expect(lookup.get("I")).toBe("move.R");
      expect(lookup.get("K")).toBe("move.R'");
      expect(lookup.get("Mod+Z")).toBe("action.undo");
      expect(lookup.size).toBe(14);
    });
  });

  describe("formatting", () => {
    it("formats combos differently for Mac and non-Mac", () => {
      expect(formatShortcutDisplay("Mod+Z", true)).toBe("⌘Z");
      expect(formatShortcutDisplay("Mod+Shift+Z", true)).toBe("⇧⌘Z");
      expect(formatShortcutDisplay("Shift+R", true)).toBe("⇧R");
      expect(formatShortcutDisplay("Alt+N", true)).toBe("⌥N");
      expect(formatShortcutDisplay("ArrowLeft", true)).toBe("←");

      expect(formatShortcutDisplay("Mod+Z", false)).toBe("Ctrl+Z");
      expect(formatShortcutDisplay("Mod+Shift+Z", false)).toBe("Ctrl+Shift+Z");
      expect(formatShortcutDisplay("Shift+R", false)).toBe("Shift+R");
      expect(formatShortcutDisplay("Numpad4", false)).toBe("Num4");
    });

    it("formats control tips summary dynamically", () => {
      expect(formatControlTipsShortcuts(STANDARD_SHORTCUTS, true)).toBe(
        "Keys: U D L R F B (Shift = ') · ⌘Z Undo",
      );
      expect(formatControlTipsShortcuts(SPEEDCUBER_SHORTCUTS, false)).toBe(
        "Keys: Speedcuber (I/K J/F D/E H/G S/L W/O) · Ctrl+Z Undo",
      );
      const custom = assignShortcut(STANDARD_SHORTCUTS, "action.undo", null).next;
      expect(formatControlTipsShortcuts(custom, false)).toBe("Keys: Custom");
    });
  });
});
