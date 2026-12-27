import * as THREE from "three";
import { CUBE_FACES, type CubeFace, type CubeTheme } from "../../themes/index.ts";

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
 * Owns Three.js PBR (Physically Based Rendering) materials and loaded sticker textures.
 * Caches per-face signatures to avoid redundant GPU texture rebuilds and cleanly `.dispose()`s replaced textures.
 */
export class CubeMaterialBank {
  readonly bodyMaterial: THREE.MeshPhysicalMaterial;
  readonly coreMaterial: THREE.MeshStandardMaterial;

  private readonly stickerMaterials: Record<CubeFace, THREE.MeshPhysicalMaterial>;
  private readonly loadedTextures = new Map<CubeFace, THREE.Texture>();
  private readonly faceSignature = new Map<CubeFace, string>();
  private readonly loader = new THREE.TextureLoader();
  private readonly maxAnisotropy: number;
  private currentTheme: CubeTheme;
  private showFaceLabels: boolean;
  private themeGeneration = 0;

  constructor(
    initialTheme: CubeTheme,
    options?: { showFaceLabels?: boolean; maxAnisotropy?: number },
  ) {
    this.currentTheme = initialTheme;
    this.showFaceLabels = options?.showFaceLabels ?? false;
    this.maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 1);

    // Satin charcoal (#1b1d22) stays slightly lighter than Blake's #111111 stickers so seams read clearly.
    this.bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x1b1d22,
      roughness: 0.4, // 0 = mirror, 1 = chalk; 0.4 gives soft satin plastic
      metalness: 0.08, // non-metallic plastic with a subtle touch of depth
      clearcoat: 0.22, // gentle topcoat sheen along beveled edges
      clearcoatRoughness: 0.35,
    });

    // Matte dark interior box so gaps between turning cubies never reflect distracting highlights.
    this.coreMaterial = new THREE.MeshStandardMaterial({
      color: 0x0e1014,
      roughness: 0.85,
      metalness: 0.05,
    });

    this.stickerMaterials = {
      U: this.createStickerMaterial(),
      D: this.createStickerMaterial(),
      F: this.createStickerMaterial(),
      B: this.createStickerMaterial(),
      R: this.createStickerMaterial(),
      L: this.createStickerMaterial(),
    };

    this.applyTheme(initialTheme);
  }

  private createStickerMaterial(): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.16, // glossy sticker surface
      metalness: 0.02, // plastic/vinyl tile (non-metallic)
      clearcoat: 0.85, // crisp studio highlight so even pure black (#111111) reads clearly
      clearcoatRoughness: 0.12,
    });
  }

  getStickerMaterial(face: CubeFace): THREE.MeshPhysicalMaterial {
    return this.stickerMaterials[face];
  }

  setShowFaceLabels(enabled: boolean, onTextureReady?: () => void): void {
    if (enabled === this.showFaceLabels) return;
    this.showFaceLabels = enabled;
    this.applyTheme(this.currentTheme, onTextureReady);
  }

  applyTheme(theme: CubeTheme, onTextureReady?: () => void): void {
    this.currentTheme = theme;
    const generation = ++this.themeGeneration;

    for (const face of CUBE_FACES) {
      const faceTheme = theme.faces[face];
      const imageSrc = faceTheme.image?.src ?? "";
      const signature = `${faceTheme.color}|${imageSrc}|${this.showFaceLabels ? faceTheme.label : ""}`;
      if (this.faceSignature.get(face) === signature) {
        continue;
      }
      this.faceSignature.set(face, signature);

      const mat = this.stickerMaterials[face];
      const previousTex = this.loadedTextures.get(face);
      if (previousTex) {
        mat.map = null;
        previousTex.dispose();
        this.loadedTextures.delete(face);
      }

      if (imageSrc) {
        mat.color.set(faceTheme.color);
        this.loader.load(imageSrc, (texture) => {
          // Discard textures that finish loading after the user already switched themes.
          if (generation !== this.themeGeneration) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = this.maxAnisotropy;
          mat.color.set(0xffffff);
          mat.map = texture;
          mat.needsUpdate = true;
          this.loadedTextures.set(face, texture);
          onTextureReady?.();
        });
      } else if (this.showFaceLabels) {
        const labelTex = createFaceLabelTexture(
          face,
          faceTheme.label,
          faceTheme.color,
          this.maxAnisotropy,
        );
        if (labelTex) {
          mat.color.set(0xffffff);
          mat.map = labelTex;
          this.loadedTextures.set(face, labelTex);
        } else {
          mat.color.set(faceTheme.color);
          mat.map = null;
        }
      } else {
        mat.color.set(faceTheme.color);
        mat.map = null;
      }

      mat.needsUpdate = true;
    }
  }

  dispose(): void {
    this.themeGeneration += 1;
    this.faceSignature.clear();
    for (const tex of this.loadedTextures.values()) {
      tex.dispose();
    }
    this.loadedTextures.clear();

    for (const face of CUBE_FACES) {
      this.stickerMaterials[face].dispose();
    }
    this.bodyMaterial.dispose();
    this.coreMaterial.dispose();
  }
}
