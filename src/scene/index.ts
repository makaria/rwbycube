export { CubeViewport, type CubeViewportOptions } from "./CubeViewport.ts";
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
export { setupStudioLighting, type StudioLightingRig } from "./lighting/studioLighting.ts";
export { moveSpecToAxisAngle, rotationMatrixToQuaternion } from "./math/mathBridge.ts";
