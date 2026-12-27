export { CubeViewport, type CubeViewportOptions } from "./CubeViewport.ts";
export { SliceAnimator, type CommitMeta } from "./animation/sliceAnimator.ts";
export { CubeCameraController, type CameraMode } from "./camera/cameraController.ts";
export { mapViewFaceToCanonical } from "./camera/viewBasis.ts";
export { CubeDragController } from "./interaction/dragController.ts";
export { findMoveForSlice, resolveDragSlice, snapNormalToFace } from "./interaction/dragMath.ts";
export {
  CORE_RADIUS,
  CUBIE_BEVEL_RADIUS,
  CUBIE_SIZE,
  CUBE_BOUNDING_RADIUS,
  STICKER_CORNER_RADIUS,
  STICKER_SIZE,
  STICKER_Z_OFFSET,
  createCubeMeshRig,
  type CubeMeshRig,
} from "./cube/cubeGeometry.ts";
export { CubeMaterialBank } from "./cube/cubeMaterials.ts";
export { SolveBurstEffect } from "./effects/solveBurst.ts";
export {
  setupStudioLighting,
  type LightingMode,
  type StudioLightingRig,
} from "./lighting/studioLighting.ts";
export { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "./math/mathBridge.ts";
