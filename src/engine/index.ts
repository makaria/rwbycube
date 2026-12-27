export {
  CUBE_FACES,
  OPPOSITE_FACE,
  type Axis,
  type CubeFace,
  type CubeState,
  type CubieState,
  type GridVector3,
  type LayerCoord,
  type Move,
  type MoveBase,
  type MoveModifier,
  type MoveSpec,
  type SolveCheckMode,
} from "./types.ts";

export {
  RotationMatrix3,
  gridVectorsEqual,
  type RotationMatrixTuple,
} from "./rotationMatrix.ts";

export {
  ALL_MOVES,
  FACE_NORMALS,
  MOVE_SPECS,
  OUTER_MOVES,
  formatMoveSequence,
  generateScramble,
  invertMove,
  isMove,
  parseMoveSequence,
} from "./moves.ts";

export {
  applyMove,
  applyMoves,
  createSolvedCube,
  getCubieHomeFaces,
  getFaceStickers,
  isSolved,
  type FaceSticker,
} from "./cubeState.ts";

export {
  computeReplayTurnMs,
  scaleGapMs,
  type ReplayMode,
  type ReplayScaleOptions,
  type TimelineEntry,
} from "./timeline.ts";

export {
  SOLVED_FACELETS,
  cubeStateToFacelets,
  getBestNextMove,
  solveCube,
  warmUpSolver,
  type SolveOptions,
  type SolveResult,
} from "./solver/index.ts";

export {
  SolverClient,
  type SolverClientDeps,
  type SolverWorkerLike,
} from "./solver/solverClient.ts";

export {
  computeSessionState,
  computeTps,
  createFreshSession,
  recordMove,
  stepCursor,
  type SolveSession,
  type TimerPhase,
} from "./session.ts";

export {
  decodeSolveShare,
  encodeSolveShare,
  type SharedSolvePayload,
} from "./shareCodec.ts";
