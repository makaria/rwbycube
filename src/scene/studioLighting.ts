import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type LightingMode = "studio" | "glossy" | "unlit";

export interface StudioLightingRig {
  setMode(mode: LightingMode): void;
  dispose(): void;
}

/**
 * Sets up switchable lighting modes (`studio`, `glossy`, `unlit`) using baked
 * `RoomEnvironment` IBL reflections + Hemisphere/Directional lights.
 */
export function setupStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialMode: LightingMode = "studio",
): StudioLightingRig {
  // Bake studio environment once with 0.04 blur sigma, then dispose temporary scene/generator immediately.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.75);
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.65);
  keyLight.position.set(5, 8, 6);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
  fillLight.position.set(-6, -4, -5);

  scene.add(hemiLight, keyLight, fillLight);

  const setMode = (mode: LightingMode): void => {
    if (mode === "unlit") {
      scene.environment = null;
      hemiLight.intensity = 0;
      keyLight.intensity = 0;
      fillLight.intensity = 0;
      return;
    }

    scene.environment = envRenderTarget.texture;
    if (mode === "glossy") {
      scene.environmentIntensity = 1.0;
      hemiLight.intensity = 0.15;
      keyLight.intensity = 0.95;
      fillLight.intensity = 0.35;
      return;
    }

    // Balanced "studio" default: soft ambient lift avoids dark/muddy shaded faces.
    scene.environmentIntensity = 0.65;
    hemiLight.intensity = 0.75;
    keyLight.intensity = 0.65;
    fillLight.intensity = 0.45;
  };

  setMode(initialMode);

  return {
    setMode,
    dispose() {
      scene.remove(hemiLight, keyLight, fillLight);
      scene.environment = null;
      envRenderTarget.dispose();
    },
  };
}
