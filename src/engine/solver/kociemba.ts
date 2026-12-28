import { applyMove, createSolvedCube } from "../cubeState.ts";
import type { CubeFace, Move, SolveCheckMode } from "../types.ts";
import { cubeStateToFacelets } from "./facelets.ts";

interface CubieCube {
  cp: Uint8Array; // length 8
  co: Uint8Array; // length 8
  ep: Uint8Array; // length 12
  eo: Uint8Array; // length 12
}

export interface SolveOptions {
  maxLength?: number;
  timeoutMs?: number;
  solveCheckMode?: SolveCheckMode;
}

export interface SolveResult {
  moves: Move[];
  phase1Length: number;
  phase2Length: number;
  elapsedMs: number;
}

const CORNER_FACELETS: readonly (readonly [number, number, number])[] = [
  [8, 9, 20], // URF
  [6, 18, 38], // UFL
  [0, 36, 47], // ULB
  [2, 45, 11], // UBR
  [29, 26, 15], // DFR
  [27, 44, 24], // DLF
  [33, 53, 42], // DBL
  [35, 17, 51], // DRB
];

const CORNER_COLORS: readonly (readonly [CubeFace, CubeFace, CubeFace])[] = [
  ["U", "R", "F"],
  ["U", "F", "L"],
  ["U", "L", "B"],
  ["U", "B", "R"],
  ["D", "F", "R"],
  ["D", "L", "F"],
  ["D", "B", "L"],
  ["D", "R", "B"],
];

const EDGE_FACELETS: readonly (readonly [number, number])[] = [
  [5, 10], // UR
  [7, 19], // UF
  [3, 37], // UL
  [1, 46], // UB
  [32, 16], // DR
  [28, 25], // DF
  [30, 43], // DL
  [34, 52], // DB
  [23, 12], // FR
  [21, 41], // FL
  [50, 39], // BL
  [48, 14], // BR
];

const EDGE_COLORS: readonly (readonly [CubeFace, CubeFace])[] = [
  ["U", "R"],
  ["U", "F"],
  ["U", "L"],
  ["U", "B"],
  ["D", "R"],
  ["D", "F"],
  ["D", "L"],
  ["D", "B"],
  ["F", "R"],
  ["F", "L"],
  ["B", "L"],
  ["B", "R"],
];

const N_TWIST = 2187; // 3^7
const N_FLIP = 2048; // 2^11
const N_SLICE = 495; // C(12, 4)
const N_CP = 40320; // 8!
const N_UD_EP = 40320; // 8!
const N_SLICE_EP = 24; // 4!

const ALL_OUTER_MOVES: readonly Move[] = [
  "U", "U2", "U'",
  "R", "R2", "R'",
  "F", "F2", "F'",
  "D", "D2", "D'",
  "L", "L2", "L'",
  "B", "B2", "B'",
];
const PHASE2_MOVE_INDICES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16] as const;

function createIdentityCubie(): CubieCube {
  return {
    cp: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}

function multiplyCubie(a: CubieCube, b: CubieCube): CubieCube {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    cp[i] = a.cp[b.cp[i]];
    co[i] = (a.co[b.cp[i]] + b.co[i]) % 3;
  }

  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    ep[i] = a.ep[b.ep[i]];
    eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2;
  }

  return { cp, co, ep, eo };
}

export function faceletsToCubieCube(facelets: string): CubieCube {
  if (facelets.length !== 54) {
    throw new Error(`Expected 54 facelets, got ${facelets.length}`);
  }

  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);

  for (let i = 0; i < 8; i++) {
    const [f0, f1, f2] = CORNER_FACELETS[i];
    const c0 = facelets[f0];
    const c1 = facelets[f1];
    const c2 = facelets[f2];

    let ori = 0;
    if (c0 === "U" || c0 === "D") ori = 0;
    else if (c1 === "U" || c1 === "D") ori = 1;
    else if (c2 === "U" || c2 === "D") ori = 2;
    else throw new Error(`Invalid corner colors at slot ${i}`);

    const col1 = ori === 0 ? c1 : ori === 1 ? c2 : c0;
    const col2 = ori === 0 ? c2 : ori === 1 ? c0 : c1;

    let matched = -1;
    for (let j = 0; j < 8; j++) {
      if (CORNER_COLORS[j][1] === col1 && CORNER_COLORS[j][2] === col2) {
        matched = j;
        break;
      }
    }
    if (matched === -1) {
      throw new Error(`Unknown corner at slot ${i}: ${c0}${c1}${c2}`);
    }
    cp[i] = matched;
    co[i] = ori;
  }

  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);

  for (let i = 0; i < 12; i++) {
    const [f0, f1] = EDGE_FACELETS[i];
    const c0 = facelets[f0];
    const c1 = facelets[f1];

    let matched = -1;
    let ori = 0;
    for (let j = 0; j < 12; j++) {
      if (EDGE_COLORS[j][0] === c0 && EDGE_COLORS[j][1] === c1) {
        matched = j;
        ori = 0;
        break;
      }
      if (EDGE_COLORS[j][0] === c1 && EDGE_COLORS[j][1] === c0) {
        matched = j;
        ori = 1;
        break;
      }
    }
    if (matched === -1) {
      throw new Error(`Unknown edge at slot ${i}: ${c0}${c1}`);
    }
    ep[i] = matched;
    eo[i] = ori;
  }

  return { cp, co, ep, eo };
}

function nCr(n: number, r: number): number {
  if (r < 0 || r > n) return 0;
  if (r === 0 || r === n) return 1;
  let num = 1;
  let den = 1;
  for (let i = 1; i <= r; i++) {
    num *= n - i + 1;
    den *= i;
  }
  return Math.round(num / den);
}

function getTwist(c: CubieCube): number {
  let ret = 0;
  for (let i = 0; i < 7; i++) ret = ret * 3 + c.co[i];
  return ret;
}

function setTwist(c: CubieCube, twist: number): void {
  let parity = 0;
  let t = twist;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = t % 3;
    parity += c.co[i];
    t = Math.floor(t / 3);
  }
  c.co[7] = (3 - (parity % 3)) % 3;
}

function getFlip(c: CubieCube): number {
  let ret = 0;
  for (let i = 0; i < 11; i++) ret = ret * 2 + c.eo[i];
  return ret;
}

function setFlip(c: CubieCube, flip: number): void {
  let parity = 0;
  let f = flip;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = f % 2;
    parity += c.eo[i];
    f = Math.floor(f / 2);
  }
  c.eo[11] = (2 - (parity % 2)) % 2;
}

function getUdSlice(c: CubieCube): number {
  let s = 0;
  let k = 3;
  for (let j = 11; j >= 0; j--) {
    if (c.ep[j] >= 8) {
      k--;
    } else if (k >= 0) {
      s += nCr(j, k);
    }
  }
  return s;
}

function setUdSlice(c: CubieCube, slice: number): void {
  let x = slice;
  let k = 3;
  let sliceEdge = 8;
  let otherEdge = 0;
  for (let j = 11; j >= 0; j--) {
    if (k < 0 || x >= nCr(j, k)) {
      if (k >= 0) x -= nCr(j, k);
      c.ep[j] = otherEdge++;
    } else {
      c.ep[j] = sliceEdge++;
      k--;
    }
  }
}

function encodePerm(arr: Uint8Array, offset: number, length: number): number {
  let code = 0;
  for (let i = length - 1; i > 0; i--) {
    let s = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (arr[offset + j] > arr[offset + i]) s++;
    }
    code = (code + s) * i;
  }
  return code;
}

function decodePerm(arr: Uint8Array, offset: number, length: number, code: number, baseVal = 0): void {
  const used = new Uint8Array(length);
  const digits = new Uint8Array(length);
  let x = code;
  for (let i = 1; i < length; i++) {
    digits[i] = x % (i + 1);
    x = Math.floor(x / (i + 1));
  }
  for (let i = length - 1; i >= 0; i--) {
    let count = digits[i];
    let v = length - 1;
    while (v >= 0) {
      if (!used[v]) {
        if (count === 0) break;
        count--;
      }
      v--;
    }
    used[v] = 1;
    arr[offset + i] = baseVal + v;
  }
}

interface SolverTables {
  moveCubes: readonly CubieCube[];
  twistMove: Uint16Array;
  flipMove: Uint16Array;
  sliceMove: Uint16Array;
  cpMove: Uint16Array;
  udEpMove: Uint16Array;
  sliceEpMove: Uint8Array;
  sliceTwistPrune: Uint8Array;
  sliceFlipPrune: Uint8Array;
  sliceCpPrune: Uint8Array;
  sliceUdEpPrune: Uint8Array;
}

let cachedTables: SolverTables | null = null;

function buildMoveCubes(): CubieCube[] {
  const solved = createSolvedCube();
  const baseFaces: readonly CubeFace[] = ["U", "R", "F", "D", "L", "B"];
  const cubes: CubieCube[] = [];

  for (const face of baseFaces) {
    const quarter = faceletsToCubieCube(cubeStateToFacelets(applyMove(solved, face)));
    const half = multiplyCubie(quarter, quarter);
    const inv = multiplyCubie(half, quarter);
    cubes.push(quarter, half, inv);
  }

  return cubes;
}

function buildPruneTable(
  sizeA: number,
  sizeB: number,
  moveCount: number,
  moveA: Uint16Array | Uint8Array,
  moveB: Uint16Array | Uint8Array,
  moveIndexMap?: readonly number[],
): Uint8Array {
  const total = sizeA * sizeB;
  const table = new Uint8Array(total);
  table.fill(255);
  table[0] = 0;

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;

  while (head < tail) {
    const idx = queue[head++];
    const depth = table[idx];
    const a = Math.floor(idx / sizeB);
    const b = idx % sizeB;

    for (let m = 0; m < moveCount; m++) {
      const mA = moveIndexMap ? moveIndexMap[m] : m;
      const nextA = moveA[a * (moveIndexMap ? 18 : moveCount) + mA];
      const nextB = moveB[b * moveCount + m];
      const nextIdx = nextA * sizeB + nextB;
      if (table[nextIdx] === 255) {
        table[nextIdx] = depth + 1;
        queue[tail++] = nextIdx;
      }
    }
  }

  return table;
}

function initTables(): SolverTables {
  if (cachedTables) return cachedTables;

  const moveCubes = buildMoveCubes();
  const twistMove = new Uint16Array(N_TWIST * 18);
  const flipMove = new Uint16Array(N_FLIP * 18);
  const sliceMove = new Uint16Array(N_SLICE * 18);

  const tmp = createIdentityCubie();
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(tmp, i);
    for (let m = 0; m < 18; m++) {
      twistMove[i * 18 + m] = getTwist(multiplyCubie(tmp, moveCubes[m]));
    }
  }

  for (let i = 0; i < N_FLIP; i++) {
    setFlip(tmp, i);
    for (let m = 0; m < 18; m++) {
      flipMove[i * 18 + m] = getFlip(multiplyCubie(tmp, moveCubes[m]));
    }
  }

  for (let i = 0; i < N_SLICE; i++) {
    setUdSlice(tmp, i);
    for (let m = 0; m < 18; m++) {
      sliceMove[i * 18 + m] = getUdSlice(multiplyCubie(tmp, moveCubes[m]));
    }
  }

  const cpMove = new Uint16Array(N_CP * 10);
  const udEpMove = new Uint16Array(N_UD_EP * 10);
  const sliceEpMove = new Uint8Array(N_SLICE_EP * 10);

  for (let i = 0; i < N_CP; i++) {
    decodePerm(tmp.cp, 0, 8, i, 0);
    for (let m = 0; m < 10; m++) {
      const next = multiplyCubie(tmp, moveCubes[PHASE2_MOVE_INDICES[m]]);
      cpMove[i * 10 + m] = encodePerm(next.cp, 0, 8);
    }
  }

  const udTmp = createIdentityCubie();
  for (let i = 0; i < N_UD_EP; i++) {
    decodePerm(udTmp.ep, 0, 8, i, 0);
    for (let m = 0; m < 10; m++) {
      const next = multiplyCubie(udTmp, moveCubes[PHASE2_MOVE_INDICES[m]]);
      udEpMove[i * 10 + m] = encodePerm(next.ep, 0, 8);
    }
  }

  const sliceTmp = createIdentityCubie();
  for (let i = 0; i < N_SLICE_EP; i++) {
    decodePerm(sliceTmp.ep, 8, 4, i, 8);
    for (let m = 0; m < 10; m++) {
      const next = multiplyCubie(sliceTmp, moveCubes[PHASE2_MOVE_INDICES[m]]);
      sliceEpMove[i * 10 + m] = encodePerm(next.ep, 8, 4);
    }
  }

  const sliceTwistPrune = buildPruneTable(N_SLICE, N_TWIST, 18, sliceMove, twistMove);
  const sliceFlipPrune = buildPruneTable(N_SLICE, N_FLIP, 18, sliceMove, flipMove);
  const sliceCpPrune = buildPruneTable(N_SLICE_EP, N_CP, 10, sliceEpMove, cpMove);
  const sliceUdEpPrune = buildPruneTable(N_SLICE_EP, N_UD_EP, 10, sliceEpMove, udEpMove);

  cachedTables = {
    moveCubes,
    twistMove,
    flipMove,
    sliceMove,
    cpMove,
    udEpMove,
    sliceEpMove,
    sliceTwistPrune,
    sliceFlipPrune,
    sliceCpPrune,
    sliceUdEpPrune,
  };
  return cachedTables;
}

function isRedundantMove(face: number, lastFace: number): boolean {
  return face === lastFace || (lastFace >= 3 && face === lastFace - 3);
}

export function warmUpKociemba(): void {
  initTables();
}

export function solveCubieState(startCubie: CubieCube, options?: SolveOptions): SolveResult {
  const startMs = performance.now();
  const maxLength = options?.maxLength ?? 22;
  const timeoutMs = options?.timeoutMs ?? 2000;
  const tables = initTables();

  const twist0 = getTwist(startCubie);
  const flip0 = getFlip(startCubie);
  const slice0 = getUdSlice(startCubie);

  if (
    twist0 === 0 &&
    flip0 === 0 &&
    slice0 === 0 &&
    encodePerm(startCubie.cp, 0, 8) === 0 &&
    encodePerm(startCubie.ep, 0, 8) === 0 &&
    encodePerm(startCubie.ep, 8, 4) === 0
  ) {
    return { moves: [], phase1Length: 0, phase2Length: 0, elapsedMs: performance.now() - startMs };
  }

  const stack1 = new Int8Array(maxLength);
  const stack2 = new Int8Array(maxLength);
  let bestResult: SolveResult | null = null;
  let bestLength = maxLength + 1;
  let firstFoundMs = 0;
  let nodes = 0;
  let timedOut = false;

  const shouldStop = (): boolean => {
    const now = performance.now();
    if (now - startMs > timeoutMs) return true;
    // Once a valid solution is found, spend up to 25ms refining for a shorter one.
    if (bestResult !== null && now - firstFoundMs > 25) return true;
    return false;
  };

  const searchPhase2 = (
    cp: number,
    udEp: number,
    sliceEp: number,
    depth2: number,
    rem: number,
    lastFace: number,
  ): boolean => {
    const h = Math.max(
      tables.sliceCpPrune[sliceEp * N_CP + cp],
      tables.sliceUdEpPrune[sliceEp * N_UD_EP + udEp],
    );
    if (h > rem) return false;
    if (rem === 0) return cp === 0 && udEp === 0 && sliceEp === 0;

    if ((++nodes & 4095) === 0 && shouldStop()) {
      timedOut = true;
      return false;
    }

    for (let m = 0; m < 10; m++) {
      const globalMove = PHASE2_MOVE_INDICES[m];
      const face = Math.floor(globalMove / 3);
      if (isRedundantMove(face, lastFace)) continue;

      stack2[depth2 - rem] = globalMove;
      if (
        searchPhase2(
          tables.cpMove[cp * 10 + m],
          tables.udEpMove[udEp * 10 + m],
          tables.sliceEpMove[sliceEp * 10 + m],
          depth2,
          rem - 1,
          face,
        )
      ) {
        return true;
      }
      if (timedOut) return false;
    }

    return false;
  };

  const enterPhase2 = (depth1: number): boolean => {
    let cur = startCubie;
    for (let i = 0; i < depth1; i++) {
      cur = multiplyCubie(cur, tables.moveCubes[stack1[i]]);
    }

    const cp = encodePerm(cur.cp, 0, 8);
    const udEp = encodePerm(cur.ep, 0, 8);
    const sliceEp = encodePerm(cur.ep, 8, 4);
    const lastFace = depth1 > 0 ? Math.floor(stack1[depth1 - 1] / 3) : -1;

    const maxDepth2 = bestLength - 1 - depth1;
    const minDepth2 = Math.max(
      tables.sliceCpPrune[sliceEp * N_CP + cp],
      tables.sliceUdEpPrune[sliceEp * N_UD_EP + udEp],
    );
    if (minDepth2 > maxDepth2) return false;

    for (let depth2 = minDepth2; depth2 <= maxDepth2; depth2++) {
      if (searchPhase2(cp, udEp, sliceEp, depth2, depth2, lastFace)) {
        const moves: Move[] = [];
        for (let i = 0; i < depth1; i++) moves.push(ALL_OUTER_MOVES[stack1[i]]);
        for (let i = 0; i < depth2; i++) moves.push(ALL_OUTER_MOVES[stack2[i]]);
        if (bestResult === null) firstFoundMs = performance.now();
        bestLength = moves.length;
        bestResult = {
          moves,
          phase1Length: depth1,
          phase2Length: depth2,
          elapsedMs: performance.now() - startMs,
        };
        return bestLength <= depth1;
      }
      if (timedOut) return false;
    }
    return false;
  };

  const searchPhase1 = (
    twist: number,
    flip: number,
    slice: number,
    depth1: number,
    rem: number,
    lastFace: number,
  ): boolean => {
    const h = Math.max(
      tables.sliceTwistPrune[slice * N_TWIST + twist],
      tables.sliceFlipPrune[slice * N_FLIP + flip],
    );
    if (h > rem) return false;
    if (rem === 0) {
      if (twist !== 0 || flip !== 0 || slice !== 0) return false;
      return enterPhase2(depth1);
    }

    // Avoid revisiting G1 mid-Phase-1 when depth1 > 0 (Phase 2 already handles G1 -> solved)
    if (rem < depth1 && twist === 0 && flip === 0 && slice === 0) return false;

    if ((++nodes & 4095) === 0 && shouldStop()) {
      timedOut = true;
      return false;
    }

    for (let m = 0; m < 18; m++) {
      const face = Math.floor(m / 3);
      if (isRedundantMove(face, lastFace)) continue;

      stack1[depth1 - rem] = m;
      if (
        searchPhase1(
          tables.twistMove[twist * 18 + m],
          tables.flipMove[flip * 18 + m],
          tables.sliceMove[slice * 18 + m],
          depth1,
          rem - 1,
          face,
        )
      ) {
        return true;
      }
      if (timedOut) return false;
    }

    return false;
  };

  const minDepth1 = Math.max(
    tables.sliceTwistPrune[slice0 * N_TWIST + twist0],
    tables.sliceFlipPrune[slice0 * N_FLIP + flip0],
  );

  for (let depth1 = minDepth1; depth1 < bestLength; depth1++) {
    if (searchPhase1(twist0, flip0, slice0, depth1, depth1, -1)) {
      break;
    }
    if (timedOut) break;
  }

  if (!bestResult) {
    throw new Error(`No solution found within ${maxLength} moves (timeout ${timeoutMs}ms)`);
  }

  return bestResult;
}
