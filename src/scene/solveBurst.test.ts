import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RWBY_DEFAULT_THEME } from "../themes/index.ts";
import { SolveBurstEffect } from "./solveBurst.ts";

describe("scene/SolveBurstEffect", () => {
  it("marks position buffer as DynamicDrawUsage, animates cleanly, and disposes", () => {
    const scene = new THREE.Scene();
    const burst = new SolveBurstEffect(scene);

    const points = scene.children[0] as THREE.Points;
    const positionAttr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    expect(positionAttr.usage).toBe(THREE.DynamicDrawUsage);
    expect(burst.isActive()).toBe(false);
    expect(burst.update(0.016)).toBe(false);

    burst.trigger(RWBY_DEFAULT_THEME);
    expect(burst.isActive()).toBe(true);
    expect(points.visible).toBe(true);

    expect(burst.update(0.5)).toBe(true);
    expect(burst.isActive()).toBe(true);

    expect(burst.update(1.0)).toBe(true);
    expect(burst.isActive()).toBe(false);
    expect(points.visible).toBe(false);

    expect(() => burst.dispose()).not.toThrow();
    expect(scene.children.length).toBe(0);
  });
});
