import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export interface StudioLightingRig {
  dispose(): void;
}

/**
 * Sets up a two-light photography rig plus baked studio Image-Based Lighting (IBL)
 * via `RoomEnvironment` + `PMREMGenerator` so glossy stickers and dark plastic catch soft reflections.
 */
export function setupStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): StudioLightingRig {
  // Bake studio environment once with 0.04 blur sigma, then dispose temporary scene/generator immediately.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRenderTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  // Neutral main key light from front-top-right.
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
  keyLight.position.set(5, 8, 6);
  scene.add(keyLight);

  // Subtle cool fill light from the opposite corner so shaded faces keep depth.
  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.35);
  fillLight.position.set(-6, -4, -5);
  scene.add(fillLight);

  return {
    dispose() {
      scene.remove(keyLight, fillLight);
      scene.environment = null;
      envRenderTarget.dispose();
    },
  };
}
