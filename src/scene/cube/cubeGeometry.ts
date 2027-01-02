import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  CUBE_FACES,
  FACE_NORMALS,
  getCubieHomeFaces,
  type CubeFace,
  type CubeState,
  type GridVector3,
} from "../../engine/index.ts";
import type { CubeMaterialBank } from "./cubeMaterials.ts";

/** Total cube width is 2 + 0.95 = 2.95; half-diagonal is (2.95 / 2) * sqrt(3) ≈ 2.55. */
export const CUBE_BOUNDING_RADIUS = 2.6;

/** Spacing between neighboring cubie centers is 1.0, leaving a 0.05 seam gap. */
export const CUBIE_SIZE = 0.95;
export const CUBIE_BEVEL_SEGMENTS = 4;
export const CUBIE_BEVEL_RADIUS = 0.085;

/** Stops right where the cubie bevel begins: 0.95 - 2 * 0.085 = 0.78. */
export const STICKER_SIZE = CUBIE_SIZE - 2 * CUBIE_BEVEL_RADIUS;
export const STICKER_CORNER_RADIUS = 0.09;
export const STICKER_CURVE_SEGMENTS = 5;

/** Pushes stickers 0.003 units proud of the cubie face (0.475) to prevent GPU Z-fighting flicker. */
export const STICKER_Z_OFFSET = 0.003;

export interface CubeGapMetrics {
  readonly gap: number;
  readonly cubieSize: number;
  readonly bevelRadius: number;
  readonly stickerSize: number;
  readonly stickerCornerRadius: number;
  readonly stickerFaceDistance: number;
}

/**
 * Computes cubie & sticker dimensions for a normalized cell gap (`0` = seamless, `1` = standard).
 */
export function computeCubeGapMetrics(gap: number): CubeGapMetrics {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(gap) ? gap : 1));
  const cubieSize = 0.996 - clamped * (0.996 - CUBIE_SIZE);
  const bevelRadius = 0.002 + clamped * (CUBIE_BEVEL_RADIUS - 0.002);
  const stickerSize = cubieSize - 2 * bevelRadius;
  const stickerCornerRadius = 0.002 + clamped * (STICKER_CORNER_RADIUS - 0.002);
  const stickerFaceDistance = cubieSize / 2 + STICKER_Z_OFFSET;
  return {
    gap: clamped,
    cubieSize,
    bevelRadius,
    stickerSize,
    stickerCornerRadius,
    stickerFaceDistance,
  };
}

/**
 * Spherical inner core hiding gaps between cubies without protruding through corners
 * during slice rotations (`1.38 < 1 + CUBIE_SIZE / 2 - CUBIE_BEVEL_RADIUS = 1.39`).
 */
export const CORE_RADIUS = 1.38;
const CORE_WIDTH_SEGMENTS = 32;
const CORE_HEIGHT_SEGMENTS = 24;

export interface CubeMeshRig {
  readonly cubeGroup: THREE.Group;
  readonly cubieGroups: ReadonlyMap<string, THREE.Group>;
  readonly pickableMeshes: readonly THREE.Mesh[];
  getHoverHalfExtent(): number;
  syncMaterials(): void;
  setStickerGap(gap: number): void;
  dispose(): void;
}

interface StickerSlot {
  readonly mesh: THREE.Mesh;
  readonly face: CubeFace;
  readonly tileIndex: number; // 0..8 for 3x3 full-face image slicing
}

function createRoundedStickerGeometry(
  size: number,
  radius: number,
  curveSegments: number,
  uvRegion: { u0: number; v0: number; uSpan: number; vSpan: number } = {
    u0: 0,
    v0: 0,
    uSpan: 1,
    vSpan: 1,
  },
): THREE.ShapeGeometry {
  const half = size / 2;
  const r = Math.min(radius, half);
  const shape = new THREE.Shape();

  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const geometry = new THREE.ShapeGeometry(shape, curveSegments);
  geometry.center();

  // ShapeGeometry defaults UVs to raw shape coords; remap to [u0, u0 + uSpan] x [v0, v0 + vSpan].
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const uNorm = (pos.getX(i) + half) / size;
    const vNorm = (pos.getY(i) + half) / size;
    uv.setXY(i, uvRegion.u0 + uNorm * uvRegion.uSpan, uvRegion.v0 + vNorm * uvRegion.vSpan);
  }
  uv.needsUpdate = true;

  return geometry;
}

function getStickerEuler(face: CubeFace): THREE.Euler {
  switch (face) {
    case "R":
      return new THREE.Euler(0, Math.PI / 2, 0);
    case "L":
      return new THREE.Euler(0, -Math.PI / 2, 0);
    case "U":
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case "D":
      return new THREE.Euler(Math.PI / 2, 0, 0);
    case "F":
      return new THREE.Euler(0, 0, 0);
    case "B":
      return new THREE.Euler(0, Math.PI, 0);
  }
}

/**
 * Canonical upright (col, row) tile index (0..8) on a face for 3x3 image slicing.
 * col: 0 (left) .. 2 (right), row: 0 (bottom) .. 2 (top) matching WebGL UV origin.
 */
function getTileIndex(face: CubeFace, home: GridVector3): number {
  const [hx, hy, hz] = home;
  let uCoord = 0;
  let vCoord = 0;

  switch (face) {
    case "F":
      uCoord = hx;
      vCoord = hy;
      break;
    case "B":
      uCoord = -hx;
      vCoord = hy;
      break;
    case "R":
      uCoord = -hz;
      vCoord = hy;
      break;
    case "L":
      uCoord = hz;
      vCoord = hy;
      break;
    case "U":
      uCoord = hx;
      vCoord = -hz;
      break;
    case "D":
      uCoord = hx;
      vCoord = hz;
      break;
  }

  const col = uCoord + 1; // 0..2
  const row = vCoord + 1; // 0..2
  return row * 3 + col;
}

/**
 * Builds the 3D cube scene-graph (`cubeGroup -> core + 26 cubieGroups -> body + 1..3 stickers`)
 * using shared GPU geometries (including 9 pre-sliced 3x3 UV geometries for full-face portraits).
 */
export function createCubeMeshRig(
  state: CubeState,
  materials: CubeMaterialBank,
  initialGap = 1,
): CubeMeshRig {
  const cubeGroup = new THREE.Group();
  const cubieGroups = new Map<string, THREE.Group>();
  const pickableMeshes: THREE.Mesh[] = [];
  const bodyMeshes: THREE.Mesh[] = [];
  const stickerSlotsByFace: Record<CubeFace, StickerSlot[]> = {
    U: [],
    D: [],
    F: [],
    B: [],
    R: [],
    L: [],
  };

  const coreGeometry = new THREE.SphereGeometry(
    CORE_RADIUS,
    CORE_WIDTH_SEGMENTS,
    CORE_HEIGHT_SEGMENTS,
  );

  function buildGapGeometries(metrics: CubeGapMetrics): {
    cubieGeo: RoundedBoxGeometry;
    fullStickerGeo: THREE.ShapeGeometry;
    slicedStickerGeos: THREE.ShapeGeometry[] | null;
  } {
    const cubieGeo = new RoundedBoxGeometry(
      metrics.cubieSize,
      metrics.cubieSize,
      metrics.cubieSize,
      CUBIE_BEVEL_SEGMENTS,
      metrics.bevelRadius,
    );
    const fullStickerGeo = createRoundedStickerGeometry(
      metrics.stickerSize,
      metrics.stickerCornerRadius,
      STICKER_CURVE_SEGMENTS,
    );
    return { cubieGeo, fullStickerGeo, slicedStickerGeos: null };
  }

  function getSlicedStickerGeos(
    geometries: { slicedStickerGeos: THREE.ShapeGeometry[] | null },
    metrics: CubeGapMetrics,
  ): THREE.ShapeGeometry[] {
    if (geometries.slicedStickerGeos) {
      return geometries.slicedStickerGeos;
    }
    const sliced: THREE.ShapeGeometry[] = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        sliced.push(
          createRoundedStickerGeometry(
            metrics.stickerSize,
            metrics.stickerCornerRadius,
            STICKER_CURVE_SEGMENTS,
            {
              u0: col / 3,
              v0: row / 3,
              uSpan: 1 / 3,
              vSpan: 1 / 3,
            },
          ),
        );
      }
    }
    geometries.slicedStickerGeos = sliced;
    return sliced;
  }

  let currentMetrics = computeCubeGapMetrics(initialGap);
  let activeGeometries = buildGapGeometries(currentMetrics);

  const coreMesh = new THREE.Mesh(coreGeometry, materials.getCoreMaterial());
  cubeGroup.add(coreMesh);

  for (const cubie of state.cubies) {
    const group = new THREE.Group();
    group.name = cubie.id;

    const body = new THREE.Mesh(activeGeometries.cubieGeo, materials.getBodyMaterial());
    body.userData.cubieId = cubie.id;
    bodyMeshes.push(body);
    pickableMeshes.push(body);
    group.add(body);

    for (const face of getCubieHomeFaces(cubie.home)) {
      const [nx, ny, nz] = FACE_NORMALS[face];
      const tileIndex = getTileIndex(face, cubie.home);
      const isFullFace = materials.getFaceImageLayout(face) === "full-face";
      const sticker = new THREE.Mesh(
        isFullFace
          ? getSlicedStickerGeos(activeGeometries, currentMetrics)[tileIndex]
          : activeGeometries.fullStickerGeo,
        materials.getStickerMaterial(face),
      );
      sticker.userData.cubieId = cubie.id;
      sticker.position.set(
        nx * currentMetrics.stickerFaceDistance,
        ny * currentMetrics.stickerFaceDistance,
        nz * currentMetrics.stickerFaceDistance,
      );
      sticker.rotation.copy(getStickerEuler(face));
      stickerSlotsByFace[face].push({ mesh: sticker, face, tileIndex });
      pickableMeshes.push(sticker);
      group.add(sticker);
    }

    cubieGroups.set(cubie.id, group);
    cubeGroup.add(group);
  }

  return {
    cubeGroup,
    cubieGroups,
    pickableMeshes,
    getHoverHalfExtent() {
      return 1 + currentMetrics.cubieSize / 2;
    },
    syncMaterials() {
      coreMesh.material = materials.getCoreMaterial();
      const bodyMat = materials.getBodyMaterial();
      for (const mesh of bodyMeshes) {
        mesh.material = bodyMat;
      }
      for (const face of CUBE_FACES) {
        const stickerMat = materials.getStickerMaterial(face);
        const isFullFace = materials.getFaceImageLayout(face) === "full-face";
        for (const slot of stickerSlotsByFace[face]) {
          slot.mesh.material = stickerMat;
          const nextGeom = isFullFace
            ? getSlicedStickerGeos(activeGeometries, currentMetrics)[slot.tileIndex]
            : activeGeometries.fullStickerGeo;
          if (slot.mesh.geometry !== nextGeom) {
            slot.mesh.geometry = nextGeom;
          }
        }
      }
    },
    setStickerGap(gap: number) {
      const nextMetrics = computeCubeGapMetrics(gap);
      if (Math.abs(nextMetrics.gap - currentMetrics.gap) < 1e-4) {
        return;
      }

      const prevGeometries = activeGeometries;
      activeGeometries = buildGapGeometries(nextMetrics);
      currentMetrics = nextMetrics;

      for (const mesh of bodyMeshes) {
        mesh.geometry = activeGeometries.cubieGeo;
      }

      for (const face of CUBE_FACES) {
        const [nx, ny, nz] = FACE_NORMALS[face];
        const isFullFace = materials.getFaceImageLayout(face) === "full-face";
        for (const slot of stickerSlotsByFace[face]) {
          slot.mesh.geometry = isFullFace
            ? getSlicedStickerGeos(activeGeometries, nextMetrics)[slot.tileIndex]
            : activeGeometries.fullStickerGeo;
          slot.mesh.position.set(
            nx * nextMetrics.stickerFaceDistance,
            ny * nextMetrics.stickerFaceDistance,
            nz * nextMetrics.stickerFaceDistance,
          );
        }
      }

      prevGeometries.cubieGeo.dispose();
      prevGeometries.fullStickerGeo.dispose();
      if (prevGeometries.slicedStickerGeos) {
        for (const geom of prevGeometries.slicedStickerGeos) {
          geom.dispose();
        }
      }
    },
    dispose() {
      coreGeometry.dispose();
      activeGeometries.cubieGeo.dispose();
      activeGeometries.fullStickerGeo.dispose();
      if (activeGeometries.slicedStickerGeos) {
        for (const geom of activeGeometries.slicedStickerGeos) {
          geom.dispose();
        }
      }
    },
  };
}
