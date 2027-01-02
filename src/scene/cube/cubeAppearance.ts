import type { CubeState } from "../../engine/index.ts";
import type { CubeTheme } from "../../themes/index.ts";
import type { LightingMode } from "../studioLighting.ts";
import { createCubeMeshRig, type CubeMeshRig } from "./cubeGeometry.ts";
import { CubeMaterialBank } from "./cubeMaterials.ts";

export interface CubeAppearanceOptions {
  state: CubeState;
  theme: CubeTheme;
  lightingMode: LightingMode;
  maxAnisotropy: number;
  resolveImageSrc?: (key: string) => Promise<string | null>;
  onVisualChange: () => void;
}

/**
 * Deep appearance module unifying `CubeMaterialBank` and `CubeMeshRig` behind
 * one atomic interface with a single `onVisualChange` callback and dispose guard.
 */
export class CubeAppearance {
  readonly rig: CubeMeshRig;
  private readonly materials: CubeMaterialBank;
  private readonly onVisualChange: () => void;
  private disposed = false;

  constructor(options: CubeAppearanceOptions) {
    this.onVisualChange = options.onVisualChange;

    this.materials = new CubeMaterialBank(options.theme, {
      maxAnisotropy: options.maxAnisotropy,
      lightingMode: options.lightingMode,
      resolveImageSrc: options.resolveImageSrc,
      onTextureReady: () => {
        if (this.disposed || !this.rig) return;
        this.rig.syncMaterials();
        this.onVisualChange();
      },
    });

    this.rig = createCubeMeshRig(options.state, this.materials, options.theme.stickerGap ?? 1);
  }

  getHoverHalfExtent(): number {
    return this.rig.getHoverHalfExtent();
  }

  applyTheme(theme: CubeTheme): void {
    if (this.disposed) return;
    this.materials.applyTheme(theme);
    this.rig.setStickerGap(theme.stickerGap ?? 1);
    this.rig.syncMaterials();
    this.onVisualChange();
  }

  setLightingMode(mode: LightingMode): void {
    if (this.disposed) return;
    this.materials.setLightingMode(mode);
    this.rig.syncMaterials();
    this.onVisualChange();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rig.dispose();
    this.materials.dispose();
  }
}
