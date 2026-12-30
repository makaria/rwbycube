import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type LightingMode = "studio" | "glossy" | "unlit";

export interface StudioLightingRig {
  warmEnvironment(): void;
  rebakeEnvironment(): void;
  setMode(mode: LightingMode): void;
  dispose(): void;
}

export interface StudioLightingOptions {
  deferEnvironmentBake?: boolean;
}

/**
 * Sets up switchable lighting modes (`studio`, `glossy`, `unlit`) using baked
 * `RoomEnvironment` IBL reflections + Hemisphere/Directional lights.
 */
export function setupStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialMode: LightingMode = "studio",
  options?: StudioLightingOptions,
): StudioLightingRig {
  let envRenderTarget: THREE.WebGLRenderTarget | null = null;
  let currentMode: LightingMode = initialMode;
  let disposed = false;

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.75);
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.65);
  keyLight.position.set(5, 8, 6);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
  fillLight.position.set(-6, -4, -5);

  scene.add(hemiLight, keyLight, fillLight);

  const applyEnvironmentIntensity = (mode: LightingMode): void => {
    if (!envRenderTarget || mode === "unlit") {
      scene.environment = null;
      return;
    }
    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity = mode === "glossy" ? 1.0 : 0.65;
  };

  const warmEnvironment = (): void => {
    if (disposed || envRenderTarget !== null || currentMode === "unlit") {
      return;
    }
    // Bake studio environment once at 64px (16x fewer pixels than 256px) with 0.04 blur sigma,
    // then dispose temporary scene/generator immediately.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envRenderTarget = pmrem.fromScene(roomEnv, 0.04, 0.1, 100, { size: 64 });
    roomEnv.dispose();
    pmrem.dispose();
    applyEnvironmentIntensity(currentMode);
  };

  const applyMode = (mode: LightingMode, bakeIfNeeded: boolean): void => {
    currentMode = mode;
    if (mode === "unlit") {
      scene.environment = null;
      hemiLight.intensity = 0;
      keyLight.intensity = 0;
      fillLight.intensity = 0;
      return;
    }

    if (bakeIfNeeded) {
      warmEnvironment();
    } else {
      applyEnvironmentIntensity(mode);
    }

    if (mode === "glossy") {
      hemiLight.intensity = 0.15;
      keyLight.intensity = 0.95;
      fillLight.intensity = 0.35;
      return;
    }

    // Balanced "studio" default: soft ambient lift avoids dark/muddy shaded faces.
    hemiLight.intensity = 0.75;
    keyLight.intensity = 0.65;
    fillLight.intensity = 0.45;
  };

  applyMode(initialMode, !options?.deferEnvironmentBake);

  const rebakeEnvironment = (): void => {
    if (disposed) return;
    envRenderTarget?.dispose();
    envRenderTarget = null;
    scene.environment = null;
    if (currentMode !== "unlit") {
      warmEnvironment();
    }
  };

  return {
    warmEnvironment,
    rebakeEnvironment,
    setMode(mode: LightingMode) {
      applyMode(mode, true);
    },
    dispose() {
      disposed = true;
      scene.remove(hemiLight, keyLight, fillLight);
      scene.environment = null;
      envRenderTarget?.dispose();
      envRenderTarget = null;
    },
  };
}
