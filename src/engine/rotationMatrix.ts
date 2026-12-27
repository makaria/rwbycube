import type { Axis, GridVector3, LayerCoord } from "./types.ts";

/**
 * Row-major exact integer 3x3 rotation matrix entries.
 */
export type RotationMatrixTuple = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export function gridVectorsEqual(a: GridVector3, b: GridVector3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/**
 * Immutable integer 3x3 rotation matrix for exact 90° / 180° cubie transforms.
 * Using exact integer arithmetic eliminates floating-point drift across arbitrary move sequences.
 */
export class RotationMatrix3 {
  static readonly IDENTITY = new RotationMatrix3([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  readonly entries: RotationMatrixTuple;

  constructor(entries: RotationMatrixTuple) {
    this.entries = Object.freeze([...entries]) as unknown as RotationMatrixTuple;
  }

  /**
   * Builds an exact 90° or 180° rotation matrix around `+axis` using the right-hand rule.
   */
  static fromAxisQuarterTurns(axis: Axis, quarterTurns: -1 | 1 | 2): RotationMatrix3 {
    if (quarterTurns === 2) {
      const single = RotationMatrix3.fromAxisQuarterTurns(axis, 1);
      return single.multiply(single);
    }
    if (axis === "x") {
      return new RotationMatrix3(
        quarterTurns === 1 ? [1, 0, 0, 0, 0, -1, 0, 1, 0] : [1, 0, 0, 0, 0, 1, 0, -1, 0],
      );
    }
    if (axis === "y") {
      return new RotationMatrix3(
        quarterTurns === 1 ? [0, 0, 1, 0, 1, 0, -1, 0, 0] : [0, 0, -1, 0, 1, 0, 1, 0, 0],
      );
    }
    return new RotationMatrix3(
      quarterTurns === 1 ? [0, -1, 0, 1, 0, 0, 0, 0, 1] : [0, 1, 0, -1, 0, 0, 0, 0, 1],
    );
  }

  /**
   * Returns the row-major matrix product `this * other`.
   */
  multiply(other: RotationMatrix3): RotationMatrix3 {
    const a = this.entries;
    const b = other.entries;
    return new RotationMatrix3([
      a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
      a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
      a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
      a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
      a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
      a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
      a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
      a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
      a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
    ]);
  }

  /**
   * Applies `this * vector` to an integer grid coordinate or face normal.
   */
  transformVector(vector: GridVector3): GridVector3 {
    const m = this.entries;
    return [
      (m[0] * vector[0] + m[1] * vector[1] + m[2] * vector[2]) as LayerCoord,
      (m[3] * vector[0] + m[4] * vector[1] + m[5] * vector[2]) as LayerCoord,
      (m[6] * vector[0] + m[7] * vector[1] + m[8] * vector[2]) as LayerCoord,
    ];
  }

  equals(other: RotationMatrix3): boolean {
    for (let i = 0; i < 9; i++) {
      if (this.entries[i] !== other.entries[i]) return false;
    }
    return true;
  }

  toTuple(): RotationMatrixTuple {
    return this.entries;
  }
}
