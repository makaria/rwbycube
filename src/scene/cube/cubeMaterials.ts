import * as THREE from "three";
import { loadFaceImage } from "../../libs/imageStore.ts";
import { CUBE_FACES, type CubeFace, type CubeTheme, type FaceImageLayout } from "../../themes/index.ts";
import type { LightingMode } from "../lighting/studioLighting.ts";

function createFaceLabelTexture(
  face: CubeFace,
  label: string,
  hexColor: string,
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 256, 256);

  const color = new THREE.Color(hexColor);
  const lum = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  const ink = lum > 0.35 ? "rgba(17, 24, 39, 0.85)" : "rgba(255, 255, 255, 0.92)";

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 104px system-ui, -apple-system, sans-serif";
  ctx.fillText(face, 128, 108);

  const shortName = label.split(" ")[0] ?? label;
  ctx.font = "600 34px system-ui, -apple-system, sans-serif";
  ctx.fillText(shortName, 128, 178);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/**
 * Owns Three.js PBR (`MeshPhysicalMaterial`) and Unlit (`MeshBasicMaterial` with `toneMapped: false`)
 * materials + loaded sticker textures. Caches per-face signatures to avoid redundant GPU texture rebuilds.
 */
export class CubeMaterialBank {
  private readonly pbrBodyMaterial: THREE.MeshPhysicalMaterial;
  private readonly pbrCoreMaterial: THREE.MeshStandardMaterial;
  private readonly pbrStickers: Record<CubeFace, THREE.MeshPhysicalMaterial>;

  private readonly unlitBodyMaterial: THREE.MeshBasicMaterial;
  private readonly unlitCoreMaterial: THREE.MeshBasicMaterial;
  private readonly unlitStickers: Record<CubeFace, THREE.MeshBasicMaterial>;

  private readonly loadedTextures = new Map<CubeFace, THREE.Texture>();
  private readonly faceSignature = new Map<CubeFace, string>();
  private readonly faceLayouts = new Map<CubeFace, FaceImageLayout | null>();
  private readonly loader = new THREE.TextureLoader();
  private readonly maxAnisotropy: number;

  private currentTheme: CubeTheme;
  private showFaceLabels: boolean;
  private lightingMode: LightingMode;
  private themeGeneration = 0;

  constructor(
    initialTheme: CubeTheme,
    options?: {
      showFaceLabels?: boolean;
      maxAnisotropy?: number;
      lightingMode?: LightingMode;
    },
  ) {
    this.currentTheme = initialTheme;
    this.showFaceLabels = options?.showFaceLabels ?? false;
    this.maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 1);
    this.lightingMode = options?.lightingMode ?? "studio";

    this.pbrBodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x1b1d22,
      roughness: 0.4,
      metalness: 0.08,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
    });
    this.pbrCoreMaterial = new THREE.MeshStandardMaterial({
      color: 0x0e1014,
      roughness: 0.85,
      metalness: 0.05,
    });

    this.unlitBodyMaterial = new THREE.MeshBasicMaterial({
      color: 0x23262e,
      toneMapped: false,
    });
    this.unlitCoreMaterial = new THREE.MeshBasicMaterial({
      color: 0x0e1014,
      toneMapped: false,
    });

    this.pbrStickers = {
      U: this.createPbrStickerMaterial(),
      D: this.createPbrStickerMaterial(),
      F: this.createPbrStickerMaterial(),
      B: this.createPbrStickerMaterial(),
      R: this.createPbrStickerMaterial(),
      L: this.createPbrStickerMaterial(),
    };
    this.unlitStickers = {
      U: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      D: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      F: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      B: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      R: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      L: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    };

    this.syncPbrFinish();
    this.applyTheme(initialTheme);
  }

  private createPbrStickerMaterial(): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.14,
    });
  }

  private syncPbrFinish(): void {
    const isGlossy = this.lightingMode === "glossy";
    const roughness = isGlossy ? 0.14 : 0.22;
    const clearcoat = isGlossy ? 0.92 : 0.55;
    for (const face of CUBE_FACES) {
      this.pbrStickers[face].roughness = roughness;
      this.pbrStickers[face].clearcoat = clearcoat;
    }
  }

  private setFaceAppearance(
    face: CubeFace,
    colorHex: string | number,
    map: THREE.Texture | null,
  ): void {
    const pbr = this.pbrStickers[face];
    pbr.color.set(colorHex);
    pbr.map = map;
    pbr.needsUpdate = true;

    const unlit = this.unlitStickers[face];
    unlit.color.set(colorHex);
    unlit.map = map;
    unlit.needsUpdate = true;
  }

  getBodyMaterial(): THREE.Material {
    return this.lightingMode === "unlit" ? this.unlitBodyMaterial : this.pbrBodyMaterial;
  }

  getCoreMaterial(): THREE.Material {
    return this.lightingMode === "unlit" ? this.unlitCoreMaterial : this.pbrCoreMaterial;
  }

  getStickerMaterial(face: CubeFace): THREE.Material {
    return this.lightingMode === "unlit" ? this.unlitStickers[face] : this.pbrStickers[face];
  }

  getFaceImageLayout(face: CubeFace): FaceImageLayout | null {
    return this.faceLayouts.get(face) ?? null;
  }

  setLightingMode(mode: LightingMode): void {
    if (mode === this.lightingMode) return;
    this.lightingMode = mode;
    this.syncPbrFinish();
  }

  setShowFaceLabels(enabled: boolean, onTextureReady?: () => void): void {
    if (enabled === this.showFaceLabels) return;
    this.showFaceLabels = enabled;
    this.applyTheme(this.currentTheme, onTextureReady);
  }

  private loadTextureUrl(
    face: CubeFace,
    url: string,
    generation: number,
    onTextureReady?: () => void,
  ): void {
    this.loader.load(url, (texture) => {
      if (generation !== this.themeGeneration) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = this.maxAnisotropy;
      this.setFaceAppearance(face, 0xffffff, texture);
      this.loadedTextures.set(face, texture);
      onTextureReady?.();
    });
  }

  applyTheme(theme: CubeTheme, onTextureReady?: () => void): void {
    this.currentTheme = theme;
    const generation = ++this.themeGeneration;

    for (const face of CUBE_FACES) {
      const faceTheme = theme.faces[face];
      const imageSrc = faceTheme.image?.src ?? "";
      const layout: FaceImageLayout | null = imageSrc
        ? (faceTheme.image?.layout ?? "full-face")
        : null;
      this.faceLayouts.set(face, layout);

      const signature = `${faceTheme.color}|${imageSrc}|${layout ?? ""}|${this.showFaceLabels ? faceTheme.label : ""}`;
      if (this.faceSignature.get(face) === signature) {
        continue;
      }
      this.faceSignature.set(face, signature);

      const previousTex = this.loadedTextures.get(face);
      if (previousTex) {
        this.setFaceAppearance(face, faceTheme.color, null);
        previousTex.dispose();
        this.loadedTextures.delete(face);
      }

      if (imageSrc) {
        this.setFaceAppearance(face, faceTheme.color, null);
        if (imageSrc.startsWith("idb:")) {
          const idbKey = imageSrc.slice(4);
          void loadFaceImage(idbKey).then((dataUrl) => {
            if (!dataUrl || generation !== this.themeGeneration) return;
            this.loadTextureUrl(face, dataUrl, generation, onTextureReady);
          });
        } else {
          this.loadTextureUrl(face, imageSrc, generation, onTextureReady);
        }
      } else if (this.showFaceLabels) {
        const labelTex = createFaceLabelTexture(
          face,
          faceTheme.label,
          faceTheme.color,
          this.maxAnisotropy,
        );
        if (labelTex) {
          this.setFaceAppearance(face, 0xffffff, labelTex);
          this.loadedTextures.set(face, labelTex);
        } else {
          this.setFaceAppearance(face, faceTheme.color, null);
        }
      } else {
        this.setFaceAppearance(face, faceTheme.color, null);
      }
    }
  }

  dispose(): void {
    this.themeGeneration += 1;
    this.faceSignature.clear();
    this.faceLayouts.clear();
    for (const tex of this.loadedTextures.values()) {
      tex.dispose();
    }
    this.loadedTextures.clear();

    for (const face of CUBE_FACES) {
      this.pbrStickers[face].dispose();
      this.unlitStickers[face].dispose();
    }
    this.pbrBodyMaterial.dispose();
    this.pbrCoreMaterial.dispose();
    this.unlitBodyMaterial.dispose();
    this.unlitCoreMaterial.dispose();
  }
}
