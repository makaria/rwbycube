import * as THREE from "three";
import { CUBE_FACES, type CubeTheme } from "../themes/index.ts";

const PARTICLE_COUNT = 96;
const DURATION_SEC = 1.4;

/**
 * Lightweight GPU particle burst colored with the active theme's 6 face colors.
 * Sleeps at 0% GPU when inactive and allocates zero objects inside `update()`.
 */
export class SolveBurstEffect {
  private readonly scene: THREE.Scene;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly points: THREE.Points;

  private readonly positions = new Float32Array(PARTICLE_COUNT * 3);
  private readonly velocities = new Float32Array(PARTICLE_COUNT * 3);
  private readonly colors = new Float32Array(PARTICLE_COUNT * 3);
  private readonly tmpColor = new THREE.Color();

  private active = false;
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(this.positions, 3);
    positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", positionAttr);
    this.geometry.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));

    this.material = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.visible = false;
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  trigger(theme: CubeTheme): void {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const face = CUBE_FACES[i % CUBE_FACES.length];
      this.tmpColor.set(theme.faces[face].color);
      this.colors[i * 3] = this.tmpColor.r;
      this.colors[i * 3 + 1] = this.tmpColor.g;
      this.colors[i * 3 + 2] = this.tmpColor.b;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.6 + Math.random() * 3.4;

      this.positions[i * 3] = Math.sin(phi) * Math.cos(theta) * 0.9;
      this.positions[i * 3 + 1] = Math.cos(phi) * 0.9;
      this.positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * 0.9;

      this.velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.velocities[i * 3 + 1] = Math.cos(phi) * speed + 1.2;
      this.velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.elapsed = 0;
    this.active = true;
    this.material.opacity = 1;
    this.points.visible = true;
  }

  isActive(): boolean {
    return this.active;
  }

  update(dt: number): boolean {
    if (!this.active) return false;
    this.elapsed += dt;
    const t = Math.min(1, this.elapsed / DURATION_SEC);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const idx = i * 3;
      this.velocities[idx + 1] -= 4.8 * dt;
      this.positions[idx] += this.velocities[idx] * dt;
      this.positions[idx + 1] += this.velocities[idx + 1] * dt;
      this.positions[idx + 2] += this.velocities[idx + 2] * dt;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = 1 - t * t;

    if (t >= 1) {
      this.active = false;
      this.points.visible = false;
    }

    return true;
  }

  dispose(): void {
    this.scene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}
