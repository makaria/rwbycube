import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type LightingMode = "studio" | "glossy" | "unlit";

export interface StudioLightingRig {
  warmEnvironment(): void;
  rebakeEnvironment(): void;
  setMode(mode: LightingMode): void;
  updateShadow(camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

export interface StudioLightingOptions {
  deferEnvironmentBake?: boolean;
}

function createSoftShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0, "rgba(0, 0, 0, 1)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0.35)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function isDarkScheme(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches === true
  );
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

  const shadowTex = createSoftShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(4.4, 1.45);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: isDarkScheme() ? 0.36 : 0.2,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.name = "cube-contact-shadow";
  shadowMesh.renderOrder = -1;
  shadowMesh.visible = shadowTex !== null && initialMode !== "unlit";
  scene.add(shadowMesh);

  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _camForward = new THREE.Vector3();

  const syncShadowVisibility = (mode: LightingMode): void => {
    if (!shadowTex || mode === "unlit") {
      shadowMesh.visible = false;
      return;
    }
    shadowMesh.visible = true;
    shadowMat.opacity = isDarkScheme() ? 0.36 : 0.2;
  };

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
    renderer.toneMapping =
      mode === "unlit" ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.08;
    syncShadowVisibility(mode);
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
    updateShadow(camera: THREE.PerspectiveCamera) {
      if (!shadowMesh.visible) return;
      camera.matrixWorld.extractBasis(_camRight, _camUp, _camForward);
      shadowMesh.position
        .copy(_camUp)
        .multiplyScalar(-2.15)
        .addScaledVector(_camForward, -1.1);
      shadowMesh.quaternion.copy(camera.quaternion);
    },
    dispose() {
      disposed = true;
      scene.remove(hemiLight, keyLight, fillLight, shadowMesh);
      scene.environment = null;
      envRenderTarget?.dispose();
      envRenderTarget = null;
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex?.dispose();
    },
  };
}
