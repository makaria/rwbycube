import * as THREE from "three";
import { loadFaceImage } from "../../libs/imageStore.ts";
import { CUBE_FACES, type CubeFace, type CubeTheme, type FaceImageLayout } from "../../themes/index.ts";
import type { LightingMode } from "../studioLighting.ts";

/**
 * Computes aspect-preserving `contain` draw coordinates inside a square canvas
 * so non-square uploads center over the face background color without stretching.
 */
export function computeContainDrawRect(
  imgWidth: number,
  imgHeight: number,
  canvasSize: number,
): { dx: number; dy: number; drawW: number; drawH: number } {
  if (imgWidth <= 0 || imgHeight <= 0 || canvasSize <= 0) {
    return { dx: 0, dy: 0, drawW: canvasSize, drawH: canvasSize };
  }
  const scale = Math.min(canvasSize / imgWidth, canvasSize / imgHeight);
  const drawW = Math.round(imgWidth * scale);
  const drawH = Math.round(imgHeight * scale);
  const dx = Math.round((canvasSize - drawW) / 2);
  const dy = Math.round((canvasSize - drawH) / 2);
  return { dx, dy, drawW, drawH };
}

type DrawableImage = CanvasImageSource & {
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
};

function drawLabelBadge(
  ctx: CanvasRenderingContext2D,
  size: number,
  face: CubeFace,
  label: string,
): void {
  const shortName = label.split(" ")[0] ?? label;
  const text = `${face} · ${shortName}`;
  const fontSize = Math.round(size * 0.068);
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const metrics = ctx.measureText(text);
  const padX = Math.round(size * 0.045);
  const boxW = Math.min(size * 0.84, Math.ceil(metrics.width) + padX * 2);
  const boxH = Math.round(fontSize * 1.65);
  const x = Math.round((size - boxW) / 2);
  const y = Math.round(size * 0.84 - boxH / 2);
  const r = Math.round(boxH / 2);

  ctx.fillStyle = "rgba(15, 17, 23, 0.76)";
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, size / 2, y + boxH / 2 + 1, boxW - padX);
}

function compositeImageOverColor(
  image: DrawableImage | null | undefined,
  bgHex: string,
  anisotropy: number,
  labelOverlay?: { face: CubeFace; label: string },
): THREE.CanvasTexture | null {
  if (typeof document === "undefined" || !image) return null;
  const imgW = image.naturalWidth || image.width || 512;
  const imgH = image.naturalHeight || image.height || 512;
  const size = Math.min(1024, Math.max(512, imgW, imgH));

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);
  const { dx, dy, drawW, drawH } = computeContainDrawRect(imgW, imgH, size);
  ctx.drawImage(image, dx, dy, drawW, drawH);

  if (labelOverlay) {
    drawLabelBadge(ctx, size, labelOverlay.face, labelOverlay.label);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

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
  private readonly pbrCoreMaterial: THREE.MeshBasicMaterial;
  private readonly pbrStickers: Record<CubeFace, THREE.MeshPhysicalMaterial>;

  private readonly unlitBodyMaterial: THREE.MeshBasicMaterial;
  private readonly unlitCoreMaterial: THREE.MeshBasicMaterial;
  private readonly unlitStickers: Record<CubeFace, THREE.MeshBasicMaterial>;

  private readonly loadedTextures = new Map<CubeFace, THREE.Texture>();
  private readonly faceSignature = new Map<CubeFace, string>();
  private readonly faceLayouts = new Map<CubeFace, FaceImageLayout | null>();
  private readonly faceGeneration = new Map<CubeFace, number>();
  private readonly loader = new THREE.TextureLoader();
  private readonly maxAnisotropy: number;
  private readonly defaultOnTextureReady?: () => void;
  private readonly resolveImageSrc: (key: string) => Promise<string | null>;

  private lightingMode: LightingMode;

  constructor(
    initialTheme: CubeTheme,
    options?: {
      maxAnisotropy?: number;
      lightingMode?: LightingMode;
      onTextureReady?: () => void;
      resolveImageSrc?: (key: string) => Promise<string | null>;
    },
  ) {
    this.maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 1);
    this.defaultOnTextureReady = options?.onTextureReady;
    this.resolveImageSrc = options?.resolveImageSrc ?? loadFaceImage;
    this.lightingMode = options?.lightingMode ?? "studio";

    this.pbrBodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x1b1d22,
      roughness: 0.4,
      metalness: 0.08,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
    });
    this.pbrCoreMaterial = new THREE.MeshBasicMaterial({
      color: 0x0e1014,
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

  private loadTextureUrl(
    face: CubeFace,
    url: string,
    bgHex: string,
    generation: number,
    onTextureReady?: () => void,
    labelOverlay?: { face: CubeFace; label: string },
  ): void {
    this.loader.load(
      url,
      (loadedTex) => {
        if (generation !== this.faceGeneration.get(face)) {
          loadedTex.dispose();
          return;
        }

        const composited = compositeImageOverColor(
          loadedTex.image as DrawableImage | undefined,
          bgHex,
          this.maxAnisotropy,
          labelOverlay,
        );

        let finalTex: THREE.Texture;
        if (composited) {
          loadedTex.dispose();
          finalTex = composited;
        } else {
          loadedTex.colorSpace = THREE.SRGBColorSpace;
          loadedTex.anisotropy = this.maxAnisotropy;
          finalTex = loadedTex;
        }

        const prevTex = this.loadedTextures.get(face);
        if (prevTex && prevTex !== finalTex) {
          prevTex.dispose();
        }
        this.setFaceAppearance(face, 0xffffff, finalTex);
        this.loadedTextures.set(face, finalTex);
        onTextureReady?.();
      },
      undefined,
      () => {
        if (generation !== this.faceGeneration.get(face)) return;
        console.warn(`[CubeMaterialBank] Failed to load texture for face ${face}`);
      },
    );
  }

  applyTheme(theme: CubeTheme, onTextureReady?: () => void): void {
    const showLabels = Boolean(theme.showFaceLabels);
    const notifyReady = onTextureReady ?? this.defaultOnTextureReady;

    for (const face of CUBE_FACES) {
      const faceTheme = theme.faces[face];
      const imageSrc = faceTheme.image?.src ?? "";
      const layout: FaceImageLayout | null = imageSrc
        ? (faceTheme.image?.layout ?? "full-face")
        : null;
      this.faceLayouts.set(face, layout);

      const signature = `${faceTheme.color}|${imageSrc}|${layout ?? ""}|${showLabels ? faceTheme.label : ""}`;
      if (this.faceSignature.get(face) === signature) {
        continue;
      }
      this.faceSignature.set(face, signature);
      const generation = (this.faceGeneration.get(face) ?? 0) + 1;
      this.faceGeneration.set(face, generation);

      const previousTex = this.loadedTextures.get(face);
      if (previousTex) {
        this.setFaceAppearance(face, faceTheme.color, null);
        previousTex.dispose();
        this.loadedTextures.delete(face);
      }

      if (imageSrc) {
        this.setFaceAppearance(face, faceTheme.color, null);
        const overlay = showLabels ? { face, label: faceTheme.label } : undefined;
        if (imageSrc.startsWith("idb:")) {
          const idbKey = imageSrc.slice(4);
          void this.resolveImageSrc(idbKey).then((dataUrl) => {
            if (!dataUrl || generation !== this.faceGeneration.get(face)) return;
            this.loadTextureUrl(face, dataUrl, faceTheme.color, generation, notifyReady, overlay);
          });
        } else {
          this.loadTextureUrl(face, imageSrc, faceTheme.color, generation, notifyReady, overlay);
        }
      } else if (showLabels) {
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
    this.faceGeneration.clear();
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
