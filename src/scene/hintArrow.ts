import * as THREE from "three";
import { MOVE_SPECS, type LayerCoord, type Move } from "../engine/index.ts";
import { moveSpecToAxisAngle } from "./mathBridge.ts";

const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);
const OUTLINE_RENDER_ORDER = 2;
const CORE_RENDER_ORDER = 3;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

class CircularArcCurve extends THREE.Curve<THREE.Vector3> {
  private readonly radius: number;
  private readonly zOffset: number;
  private readonly startTheta: number;
  private readonly sweep: number;

  constructor(radius: number, zOffset: number, startTheta: number, sweep: number) {
    super();
    this.radius = radius;
    this.zOffset = zOffset;
    this.startTheta = startTheta;
    this.sweep = sweep;
  }

  override getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    const theta = this.startTheta + this.sweep * t;
    return optionalTarget.set(
      Math.cos(theta) * this.radius,
      Math.sin(theta) * this.radius,
      this.zOffset,
    );
  }
}

interface ArrowPart {
  readonly group: THREE.Group;
  readonly outlineCone: THREE.Mesh;
  readonly coreCone: THREE.Mesh;
  outlineTube: THREE.Mesh | null;
  coreTube: THREE.Mesh | null;
}

/**
 * Renders a high-contrast dual-layer 3D curved arrow for the current `Hint` move:
 * - Face-mounted arrow when an outer target face points toward the camera.
 * - Camera-facing outer-rim arrow for back/bottom outer faces (`D`, `L`, `B`) and middle slices (`M`, `E`, `S`).
 * Allocation-free inside `update(dt)` and `updateCamera(camera)`.
 */
export class HintArrowEffect {
  private readonly parent: THREE.Object3D;
  private readonly rootGroup = new THREE.Group();
  private readonly pulseGroup = new THREE.Group();
  private readonly facePart: ArrowPart;
  private readonly rimPart: ArrowPart;

  private readonly outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0x0f1117,
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
    depthWrite: false,
  });
  private readonly coreMaterial = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 1,
    toneMapped: false,
    depthWrite: false,
  });

  private readonly outlineConeGeo = new THREE.ConeGeometry(0.185, 0.34, 12);
  private readonly coreConeGeo = new THREE.ConeGeometry(0.135, 0.26, 12);

  private readonly tangentVec = new THREE.Vector3();
  private readonly faceNormalVec = new THREE.Vector3();
  private readonly invRootQuat = new THREE.Quaternion();
  private readonly localCamVec = new THREE.Vector3();

  private currentMove: Move | null = null;
  private specLayer: LayerCoord = 0;
  private visible = false;
  private elapsed = 0;

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
    this.rootGroup.name = "hint-arrow-root";
    this.rootGroup.visible = false;

    this.facePart = this.createArrowPart("hint-arrow-face");
    this.rimPart = this.createArrowPart("hint-arrow-rim");
    this.pulseGroup.add(this.facePart.group, this.rimPart.group);
    this.rootGroup.add(this.pulseGroup);
    this.parent.add(this.rootGroup);
  }

  private createArrowPart(name: string): ArrowPart {
    const group = new THREE.Group();
    group.name = name;
    group.visible = false;

    const outlineCone = new THREE.Mesh(this.outlineConeGeo, this.outlineMaterial);
    outlineCone.renderOrder = OUTLINE_RENDER_ORDER;
    const coreCone = new THREE.Mesh(this.coreConeGeo, this.coreMaterial);
    coreCone.renderOrder = CORE_RENDER_ORDER;
    group.add(outlineCone, coreCone);

    return { group, outlineCone, coreCone, outlineTube: null, coreTube: null };
  }

  private clearPartTubes(part: ArrowPart): void {
    if (part.outlineTube) {
      part.group.remove(part.outlineTube);
      part.outlineTube.geometry.dispose();
      part.outlineTube = null;
    }
    if (part.coreTube) {
      part.group.remove(part.coreTube);
      part.coreTube.geometry.dispose();
      part.coreTube = null;
    }
  }

  private buildPartArc(
    part: ArrowPart,
    radius: number,
    zOffset: number,
    startTheta: number,
    sweep: number,
    sign: number,
  ): void {
    this.clearPartTubes(part);
    const endTheta = startTheta + sweep;
    const curve = new CircularArcCurve(radius, zOffset, startTheta, sweep);
    const outlineTubeGeo = new THREE.TubeGeometry(curve, 28, 0.088, 10, false);
    const coreTubeGeo = new THREE.TubeGeometry(curve, 28, 0.056, 10, false);

    const outlineTube = new THREE.Mesh(outlineTubeGeo, this.outlineMaterial);
    outlineTube.renderOrder = OUTLINE_RENDER_ORDER;
    const coreTube = new THREE.Mesh(coreTubeGeo, this.coreMaterial);
    coreTube.renderOrder = CORE_RENDER_ORDER;

    part.outlineTube = outlineTube;
    part.coreTube = coreTube;
    part.group.add(outlineTube, coreTube);

    const endX = Math.cos(endTheta) * radius;
    const endY = Math.sin(endTheta) * radius;
    this.tangentVec.set(-sign * Math.sin(endTheta), sign * Math.cos(endTheta), 0).normalize();

    part.outlineCone.position.set(endX, endY, zOffset);
    part.outlineCone.quaternion.setFromUnitVectors(LOCAL_Y, this.tangentVec);
    part.coreCone.position.set(endX, endY, zOffset);
    part.coreCone.quaternion.setFromUnitVectors(LOCAL_Y, this.tangentVec);
  }

  setMove(move: Move | null): void {
    if (move === null) {
      this.currentMove = null;
      this.visible = false;
      this.rootGroup.visible = false;
      this.facePart.group.visible = false;
      this.rimPart.group.visible = false;
      return;
    }

    if (move === this.currentMove) {
      this.visible = true;
      this.rootGroup.visible = true;
      return;
    }

    this.currentMove = move;
    this.visible = true;
    this.elapsed = 0;

    const spec = MOVE_SPECS[move];
    const { axis, angle } = moveSpecToAxisAngle(spec);
    const sign = angle >= 0 ? 1 : -1;
    this.specLayer = spec.layer;

    // Always build the camera-facing rim arrow so back/bottom outer faces and middle slices read clearly.
    const rimArcSpan = spec.quarterTurns === 2 ? Math.PI * 0.72 : Math.PI * 0.46;
    this.buildPartArc(
      this.rimPart,
      1.78,
      spec.layer * 1.0,
      -sign * (rimArcSpan / 2),
      sign * rimArcSpan,
      sign,
    );

    if (spec.layer !== 0) {
      const faceArcSpan = spec.quarterTurns === 2 ? Math.PI * 0.92 : Math.PI * 0.62;
      this.buildPartArc(
        this.facePart,
        0.72,
        spec.layer * 1.64,
        -sign * (faceArcSpan / 2) + Math.PI * 0.25,
        sign * faceArcSpan,
        sign,
      );
      this.faceNormalVec.copy(axis).multiplyScalar(spec.layer);
      this.facePart.group.visible = true;
      this.rimPart.group.visible = false;
    } else {
      this.clearPartTubes(this.facePart);
      this.faceNormalVec.set(0, 0, 0);
      this.facePart.group.visible = false;
      this.rimPart.group.visible = true;
    }

    this.rootGroup.quaternion.setFromUnitVectors(LOCAL_Z, axis);
    this.invRootQuat.copy(this.rootGroup.quaternion).invert();
    this.pulseGroup.scale.set(1, 1, 1);
    this.coreMaterial.opacity = 1;
    this.outlineMaterial.opacity = 0.9;
    this.rootGroup.visible = true;
  }

  updateCamera(camera: THREE.PerspectiveCamera): void {
    if (!this.visible) return;
    const camDist = Math.max(1e-4, camera.position.length());
    const showFace =
      this.specLayer !== 0 && this.faceNormalVec.dot(camera.position) / camDist > 0.25;

    this.facePart.group.visible = showFace;
    this.rimPart.group.visible = !showFace;

    if (!showFace) {
      this.localCamVec.copy(camera.position).applyQuaternion(this.invRootQuat);
      this.rimPart.group.rotation.z = Math.atan2(this.localCamVec.y, this.localCamVec.x);
    }
  }

  getCurrentMove(): Move | null {
    return this.currentMove;
  }

  isActive(): boolean {
    return this.visible && !prefersReducedMotion();
  }

  update(dt: number, camera?: THREE.PerspectiveCamera): boolean {
    if (!this.visible) return false;
    if (camera) {
      this.updateCamera(camera);
    }
    if (prefersReducedMotion()) {
      this.pulseGroup.scale.set(1, 1, 1);
      this.coreMaterial.opacity = 1;
      this.outlineMaterial.opacity = 0.9;
      return false;
    }

    this.elapsed += dt;
    const wave = Math.sin(this.elapsed * 4.5);
    const s = 1 + 0.03 * wave;
    this.pulseGroup.scale.set(s, s, s);
    this.coreMaterial.opacity = 0.84 + 0.16 * wave;
    this.outlineMaterial.opacity = 0.76 + 0.14 * wave;
    return true;
  }

  dispose(): void {
    this.clearPartTubes(this.facePart);
    this.clearPartTubes(this.rimPart);
    this.parent.remove(this.rootGroup);
    this.outlineConeGeo.dispose();
    this.coreConeGeo.dispose();
    this.outlineMaterial.dispose();
    this.coreMaterial.dispose();
  }
}
