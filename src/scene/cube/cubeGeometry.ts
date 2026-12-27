import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  CUBE_FACES,
  FACE_NORMALS,
  getCubieHomeFaces,
  type CubeFace,
  type CubeState,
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
const STICKER_FACE_DISTANCE = CUBIE_SIZE / 2 + STICKER_Z_OFFSET;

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
  syncMaterials(materials: CubeMaterialBank): void;
  dispose(): void;
}

function createRoundedStickerGeometry(
  size: number,
  radius: number,
  curveSegments: number,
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

  // ShapeGeometry defaults UVs to raw shape coords; normalize to [0, 1] for CanvasTexture & image maps.
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + half) / size, (pos.getY(i) + half) / size);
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
 * Builds the 3D cube scene-graph (`cubeGroup -> core + 26 cubieGroups -> body + 1..3 stickers`)
 * using 3 shared GPU geometries across all pieces.
 */
export function createCubeMeshRig(state: CubeState, materials: CubeMaterialBank): CubeMeshRig {
  const cubeGroup = new THREE.Group();
  const cubieGroups = new Map<string, THREE.Group>();
  const pickableMeshes: THREE.Mesh[] = [];
  const bodyMeshes: THREE.Mesh[] = [];
  const stickerMeshesByFace: Record<CubeFace, THREE.Mesh[]> = {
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
  const cubieGeometry = new RoundedBoxGeometry(
    CUBIE_SIZE,
    CUBIE_SIZE,
    CUBIE_SIZE,
    CUBIE_BEVEL_SEGMENTS,
    CUBIE_BEVEL_RADIUS,
  );
  const stickerGeometry = createRoundedStickerGeometry(
    STICKER_SIZE,
    STICKER_CORNER_RADIUS,
    STICKER_CURVE_SEGMENTS,
  );

  const coreMesh = new THREE.Mesh(coreGeometry, materials.getCoreMaterial());
  cubeGroup.add(coreMesh);

  for (const cubie of state.cubies) {
    const group = new THREE.Group();
    group.name = cubie.id;

    const body = new THREE.Mesh(cubieGeometry, materials.getBodyMaterial());
    body.userData.cubieId = cubie.id;
    bodyMeshes.push(body);
    pickableMeshes.push(body);
    group.add(body);

    for (const face of getCubieHomeFaces(cubie.home)) {
      const [nx, ny, nz] = FACE_NORMALS[face];
      const sticker = new THREE.Mesh(stickerGeometry, materials.getStickerMaterial(face));
      sticker.userData.cubieId = cubie.id;
      sticker.position.set(
        nx * STICKER_FACE_DISTANCE,
        ny * STICKER_FACE_DISTANCE,
        nz * STICKER_FACE_DISTANCE,
      );
      sticker.rotation.copy(getStickerEuler(face));
      stickerMeshesByFace[face].push(sticker);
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
    syncMaterials(nextMaterials: CubeMaterialBank) {
      coreMesh.material = nextMaterials.getCoreMaterial();
      const bodyMat = nextMaterials.getBodyMaterial();
      for (const mesh of bodyMeshes) {
        mesh.material = bodyMat;
      }
      for (const face of CUBE_FACES) {
        const stickerMat = nextMaterials.getStickerMaterial(face);
        for (const mesh of stickerMeshesByFace[face]) {
          mesh.material = stickerMat;
        }
      }
    },
    dispose() {
      coreGeometry.dispose();
      cubieGeometry.dispose();
      stickerGeometry.dispose();
    },
  };
}
