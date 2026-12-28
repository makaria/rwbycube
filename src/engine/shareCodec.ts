import { ALL_MOVES } from "./moves.ts";
import type { TimelineEntry } from "./timeline.ts";
import { CUBE_FACES, type CubeFace, type Move } from "./types.ts";

export interface ShareThemeColors {
  readonly id: string;
  readonly faces: Readonly<Record<CubeFace, { readonly color: string }>>;
}

export const DEFAULT_SHARE_PRESET_IDS = ["rwby-default", "rwby-chibi", "classic"] as const;

export interface SharedSolvePayload {
  readonly scramble: Move[];
  readonly entries: TimelineEntry[];
  readonly totalMs: number;
  readonly assisted: boolean;
  readonly themeId?: string;
  readonly customColors?: Readonly<Record<CubeFace, string>>;
}

const CODEC_PREFIX = "v1_";
const CODEC_VERSION = 1;

const MOVE_TO_INDEX = new Map<Move, number>(ALL_MOVES.map((m, idx) => [m, idx]));

class BitWriter {
  private readonly bytes: number[] = [];
  private currentByte = 0;
  private bitPos = 0;

  writeBits(value: number, bitCount: number): void {
    for (let i = bitCount - 1; i >= 0; i--) {
      const bit = (value >>> i) & 1;
      this.currentByte = (this.currentByte << 1) | bit;
      this.bitPos += 1;
      if (this.bitPos === 8) {
        this.bytes.push(this.currentByte);
        this.currentByte = 0;
        this.bitPos = 0;
      }
    }
  }

  writeUint8(value: number): void {
    this.writeBits(value & 0xff, 8);
  }

  writeUint16(value: number): void {
    this.writeBits((value >>> 8) & 0xff, 8);
    this.writeBits(value & 0xff, 8);
  }

  writeUint32(value: number): void {
    this.writeBits((value >>> 24) & 0xff, 8);
    this.writeBits((value >>> 16) & 0xff, 8);
    this.writeBits((value >>> 8) & 0xff, 8);
    this.writeBits(value & 0xff, 8);
  }

  finish(): Uint8Array {
    if (this.bitPos > 0) {
      this.bytes.push(this.currentByte << (8 - this.bitPos));
    }
    return new Uint8Array(this.bytes);
  }
}

class BitReader {
  private readonly bytes: Uint8Array;
  private byteIdx = 0;
  private bitPos = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  readBits(bitCount: number): number {
    let val = 0;
    for (let i = 0; i < bitCount; i++) {
      if (this.byteIdx >= this.bytes.length) {
        throw new Error("Unexpected end of shared solve payload");
      }
      const bit = (this.bytes[this.byteIdx] >>> (7 - this.bitPos)) & 1;
      val = (val << 1) | bit;
      this.bitPos += 1;
      if (this.bitPos === 8) {
        this.byteIdx += 1;
        this.bitPos = 0;
      }
    }
    return val;
  }

  readUint8(): number {
    return this.readBits(8);
  }

  readUint16(): number {
    return (this.readUint8() << 8) | this.readUint8();
  }

  readUint32(): number {
    return (
      ((this.readUint8() << 24) >>> 0) +
      (this.readUint8() << 16) +
      (this.readUint8() << 8) +
      this.readUint8()
    );
  }
}

function quantizeGapMs(gapMs: number): number {
  const g = Math.max(0, Math.round(gapMs));
  if (g <= 1200) return Math.round(g / 10); // 0..120 (10ms steps)
  if (g <= 5000) return 120 + Math.round((g - 1200) / 50); // 121..196 (50ms steps)
  return Math.min(255, 196 + Math.round((g - 5000) / 250)); // 197..255 (250ms steps)
}

function dequantizeGapMs(byte: number): number {
  if (byte <= 120) return byte * 10;
  if (byte <= 196) return 1200 + (byte - 120) * 50;
  return 5000 + (byte - 196) * 250;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [255, 255, 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const byte of bytes) {
    bin += String.fromCharCode(byte);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a scramble, move timeline, quantized laps, and theme colors into a compact
 * URL-safe string (`v1_...`).
 */
export function encodeSolveShare(params: {
  scramble: readonly Move[];
  entries: readonly TimelineEntry[];
  totalMs: number;
  assisted: boolean;
  theme?: ShareThemeColors;
  presetIds?: readonly string[];
}): string {
  const writer = new BitWriter();
  const presets = params.presetIds ?? DEFAULT_SHARE_PRESET_IDS;
  const presetIndex = params.theme ? presets.indexOf(params.theme.id) : 0;
  const hasCustomColors = params.theme !== undefined && presetIndex < 0;
  const hasLaps = params.entries.length > 0 && params.entries.length <= 450;

  let flags = 0;
  if (params.assisted) flags |= 1;
  if (hasLaps) flags |= 2;
  if (hasCustomColors) flags |= 4;

  writer.writeUint8(CODEC_VERSION);
  writer.writeUint8(flags);
  writer.writeUint32(Math.max(0, Math.round(params.totalMs)));

  if (hasCustomColors && params.theme) {
    for (const face of CUBE_FACES) {
      const [r, g, b] = parseHexRgb(params.theme.faces[face].color);
      writer.writeUint8(r);
      writer.writeUint8(g);
      writer.writeUint8(b);
    }
  } else {
    writer.writeUint8(Math.max(0, presetIndex));
  }

  writer.writeUint8(Math.min(255, params.scramble.length));
  writer.writeUint16(Math.min(65535, params.entries.length));

  for (const move of params.scramble.slice(0, 255)) {
    const idx = MOVE_TO_INDEX.get(move);
    if (idx === undefined) throw new Error(`Unknown move in scramble: ${move}`);
    writer.writeBits(idx, 5);
  }

  for (const entry of params.entries) {
    const idx = MOVE_TO_INDEX.get(entry.move);
    if (idx === undefined) throw new Error(`Unknown move in entries: ${entry.move}`);
    writer.writeBits(idx, 5);
  }

  if (hasLaps) {
    for (const entry of params.entries) {
      writer.writeUint8(quantizeGapMs(entry.gapMs));
    }
  }

  return `${CODEC_PREFIX}${toBase64Url(writer.finish())}`;
}

export function decodeSolveShare(
  encoded: string,
  presetIds: readonly string[] = DEFAULT_SHARE_PRESET_IDS,
): SharedSolvePayload {
  if (!encoded.startsWith(CODEC_PREFIX)) {
    throw new Error("Invalid share link prefix");
  }

  const bytes = fromBase64Url(encoded.slice(CODEC_PREFIX.length));
  const reader = new BitReader(bytes);

  const version = reader.readUint8();
  if (version !== CODEC_VERSION) {
    throw new Error(`Unsupported share payload version: ${version}`);
  }

  const flags = reader.readUint8();
  const assisted = (flags & 1) !== 0;
  const hasLaps = (flags & 2) !== 0;
  const hasCustomColors = (flags & 4) !== 0;
  const totalMs = reader.readUint32();

  let themeId: string | undefined;
  let customColors: Record<CubeFace, string> | undefined;

  if (hasCustomColors) {
    const colors = {} as Record<CubeFace, string>;
    for (const face of CUBE_FACES) {
      colors[face] = rgbToHex(reader.readUint8(), reader.readUint8(), reader.readUint8());
    }
    customColors = colors;
  } else {
    const presetIdx = reader.readUint8();
    themeId = presetIds[presetIdx] ?? presetIds[0] ?? DEFAULT_SHARE_PRESET_IDS[0];
  }

  const scrambleLen = reader.readUint8();
  const entryLen = reader.readUint16();

  const scramble: Move[] = [];
  for (let i = 0; i < scrambleLen; i++) {
    const move = ALL_MOVES[reader.readBits(5)];
    if (!move) throw new Error("Invalid move index in shared scramble");
    scramble.push(move);
  }

  const moves: Move[] = [];
  for (let i = 0; i < entryLen; i++) {
    const move = ALL_MOVES[reader.readBits(5)];
    if (!move) throw new Error("Invalid move index in shared entries");
    moves.push(move);
  }

  const entries: TimelineEntry[] = [];
  let runningAtMs = 0;
  for (let i = 0; i < entryLen; i++) {
    const gapMs = hasLaps ? dequantizeGapMs(reader.readUint8()) : i === 0 ? 0 : 250;
    runningAtMs = i === 0 ? 0 : runningAtMs + gapMs;
    entries.push({
      move: moves[i],
      atMs: runningAtMs,
      gapMs: i === 0 ? 0 : gapMs,
    });
  }

  return {
    scramble,
    entries,
    totalMs,
    assisted,
    themeId,
    customColors,
  };
}
