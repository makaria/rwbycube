import type { RotationMatrix3 } from "./rotationMatrix.ts";

export { CUBE_FACES, OPPOSITE_FACE, type CubeFace } from "../themes/types.ts";

export type Axis = "x" | "y" | "z";
export type LayerCoord = -1 | 0 | 1;
export type GridVector3 = readonly [LayerCoord, LayerCoord, LayerCoord];

export type MoveBase = "U" | "D" | "F" | "B" | "R" | "L" | "M" | "E" | "S";
export type MoveModifier = "" | "'" | "2";
export type Move = `${MoveBase}${MoveModifier}`;

export interface MoveSpec {
  readonly move: Move;
  readonly base: MoveBase;
  readonly axis: Axis;
  readonly layer: LayerCoord;
  /** Right-hand-rule quarter turns around +axis (-1 = -90°, +1 = +90°, 2 = 180°). */
  readonly quarterTurns: -1 | 1 | 2;
}

export interface CubieState {
  readonly id: string;
  readonly home: GridVector3;
  readonly pos: GridVector3;
  readonly orientation: RotationMatrix3;
}

export interface CubeState {
  readonly cubies: readonly CubieState[];
}

export type SolveCheckMode = "color" | "picture";
