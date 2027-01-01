# Lesson 05 — Lighting, PBR Materials & Textures

- **Prerequisites**: [Lesson 04](./04-geometry-scene-graph-and-uv-slicing.md).
- **Files Covered**:
  - [src/scene/studioLighting.ts](../../src/scene/studioLighting.ts)
  - [src/scene/cube/cubeMaterials.ts](../../src/scene/cube/cubeMaterials.ts)
  - [src/themes/types.ts](../../src/themes/types.ts)
  - [src/themes/presets.ts](../../src/themes/presets.ts)
  - [src/themes/chibiAssets.ts](../../src/themes/chibiAssets.ts)
- **Key Concepts Learned**: sRGB vs Linear color spaces, Image-Based Lighting (IBL) with `RoomEnvironment` + `PMREMGenerator`, `HemisphereLight` & `DirectionalLight`, PBR `MeshPhysicalMaterial` (`roughness`, `metalness`, `clearcoat`), `unlit` `MeshBasicMaterial`, `CanvasTexture` compositing, anisotropy, async generation guards, and texture disposal.

---

## 1. Mental Model: Light + Material + Color Space

A 3D mesh is invisible without a **material**, and a physically-based material looks flat black without **light**.

```text
  Light Sources (studioLighting.ts)
    ├── RoomEnvironment baked via PMREMGenerator (soft studio reflections all around)
    ├── HemisphereLight (sky white + ground slate ambient bounce)
    ├── keyLight (DirectionalLight from top-front-right [5, 8, 6])
    └── fillLight (cool DirectionalLight from opposite [-6, -4, -5])
          │
          ▼
  PBR Material (MeshPhysicalMaterial in cubeMaterials.ts)
    ├── color / map (sRGB texture of solid color, label, or Chibi portrait)
    ├── roughness (0 = mirror, 1 = chalk)
    ├── metalness (0 = plastic/vinyl, 1 = bare metal)
    └── clearcoat (glossy lacquer top coat so black stickers shine!)
          │
          ▼
  Tone Mapping & Output (CubeViewport.ts)
    └── Linear light math → NeutralToneMapping → SRGBColorSpace monitor pixels
```

### The sRGB vs Linear Trap

Monitors display **sRGB** (gamma-encoded), while Three.js computes light physics in **linear** light (`linear ≈ sRGB^2.2`).

Two critical rules follow from this:
1. **Color textures (`CanvasTexture`, PNG portraits) MUST set `texture.colorSpace = THREE.SRGBColorSpace`** so Three.js converts them to linear before lighting—otherwise colors look washed out!
2. **Low green channels collapse**: For example, `#FF4500` has `R = 1.0`, `G = 0.27` in sRGB, which becomes `G = 0.27^2.2 ≈ 0.056` in linear—almost pure red under bright studio lights! Always judge cube palettes under real 3D lighting (which is why Cinder uses ember orange `#FF7A00` instead).

---

## 2. One-by-One Code Walkthrough

### A. Studio Lighting & IBL: [src/scene/studioLighting.ts](../../src/scene/studioLighting.ts)

`setupStudioLighting()` gives the cube a soft, crisp studio look using **zero expensive shadow-casting point lights**:

- **`HemisphereLight(0xffffff, 0xcbd5e1, 0.75)`**: Simulates soft sky bounce from above and cool floor bounce from below so no face turns muddy black.
- **`keyLight` (`DirectionalLight`, `[5, 8, 6]`)** and **`fillLight` (`DirectionalLight`, `[-6, -4, -5]`, cool tint `0xdbeafe`)**: Classic 2-point photography rig carving crisp bevel highlights along the `RoundedBoxGeometry` edges.
- **Image-Based Lighting (IBL) via `PMREMGenerator` + `RoomEnvironment`**:
  - `RoomEnvironment` is a built-in Three.js mini-room filled with bright softbox panels.
  - `pmrem.fromScene(roomEnv, 0.04, 0.1, 100, { size: 64 })` bakes that room into a tiny **64×64** prefiltered environment map (`16×` fewer pixels than the default `256px`!).
  - **Immediately disposes** the temporary `roomEnv` and `pmrem` right after baking—keeping only `envRenderTarget`.
  - Setting `scene.environment = envRenderTarget.texture` makes every plastic bevel and glossy sticker reflect realistic softbox streaks!

Compare the **three lighting modes** in `applyMode()`:

| Mode | `environmentIntensity` | `hemi` | `key` | `fill` | Material / Tone Mapping |
| :--- | :-: | :-: | :-: | :-: | :--- |
| **`studio`** *(default)* | `0.65` | `0.75` | `0.65` | `0.45` | PBR `MeshPhysicalMaterial`, `NeutralToneMapping` |
| **`glossy`** | `1.00` | `0.15` | `0.95` | `0.35` | PBR with lower roughness (`0.14`) & higher clearcoat (`0.92`) |
| **`unlit`** | *(null)* | `0` | `0` | `0` | `MeshBasicMaterial` with `toneMapped: false` & `NoToneMapping` (1:1 flat colors!) |

And remember `rebakeEnvironment()`: when WebGL loses and restores context, `CubeViewport` calls this to discard the dead GPU render target and re-bake `RoomEnvironment`.

### B. Theme Data Structures: [src/themes/types.ts](../../src/themes/types.ts), [presets.ts](../../src/themes/presets.ts), [chibiAssets.ts](../../src/themes/chibiAssets.ts)

- Each `CubeTheme` defines 6 faces (`U, D, F, B, R, L`), optional `stickerGap` (`0..1`), `showFaceLabels`, and `autoAlignCenters`.
- Built-in presets in `presets.ts`:
  - **`RWBY_DEFAULT_THEME`** (loaded from `themes/rwby.theme.json`): Ruby/Weiss (`R/L`), Blake/Yang (`F/B`), Cinder/Ozpin (`U/D`).
  - **`RWBY_CHIBI_THEME`**: Uses `stickerGap: 0.2`, `autoAlignCenters: true`, and transparent 512×512 PNG portraits from `chibiAssets.ts` with `layout: "full-face"`.
  - **`CLASSIC_CUBE_THEME`**: Standard speedcube palette.

### C. Materials & Texture Pipeline: [src/scene/cube/cubeMaterials.ts](../../src/scene/cube/cubeMaterials.ts)

`CubeMaterialBank` maintains **two parallel material sets**: PBR (`MeshPhysicalMaterial`) and Unlit (`MeshBasicMaterial` with `toneMapped: false`), swapping instantaneously when the user changes Lighting Mode without rebuilding textures!

Look closely at the **black-on-black legibility trick**:
- **Cubie body** (`pbrBodyMaterial`): Satin charcoal `0x1b1d22` (`roughness: 0.4`, `metalness: 0.08`, `clearcoat: 0.22`).
- **Stickers** (`createPbrStickerMaterial`): Glossy vinyl (`roughness: 0.22`, `metalness: 0.02`, `clearcoat: 0.55` in studio; `roughness: 0.14`, `clearcoat: 0.92` in glossy).
- Because the stickers have higher `clearcoat` and lower `roughness` than the body, **Blake's `#111111` black face** catches bright specular reflections while the seams stay matte dark!

#### Compositing Transparent Portraits (`compositeImageOverColor`)

The RWBY Chibi PNGs have **transparent backgrounds**. If you dropped them onto a sticker raw, transparent pixels would show as black/white holes.

Instead, `compositeImageOverColor()`:
1. Creates an offscreen `<canvas>` (`512` to `1024px` square).
2. Fills it with `faceTheme.color` (e.g. Ruby's `#CC0000`).
3. Calls **`computeContainDrawRect(imgW, imgH, size)`** to center the portrait while preserving its aspect ratio (no squishing!).
4. Optionally draws a dark translucent pill badge (`drawLabelBadge`) like `"R · Ruby"` when `showFaceLabels` is enabled.
5. Wraps the canvas in `new THREE.CanvasTexture(canvas)` with:
   - `texture.colorSpace = THREE.SRGBColorSpace`
   - `texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())` (keeps stickers sharp when viewed at steep grazing angles!).

#### Label-Only Textures (`createFaceLabelTexture`)

When a face has no image and `showFaceLabels` is true, `createFaceLabelTexture()` paints the face letter (`R`) and short name (`Ruby`) onto a `256×256` canvas, automatically picking dark or light ink using relative luminance (`0.2126*r + 0.7152*g + 0.0722*b`).

#### Three Essential Production Safeguards

1. **Per-face signature cache (`this.faceSignature`)**:
   ```ts
   const signature = `${faceTheme.color}|${imageSrc}|${layout ?? ""}|${showLabels ? faceTheme.label : ""}`;
   if (this.faceSignature.get(face) === signature) continue;
   ```
   Editing the Red face in the Theme Editor never destroys/rebuilds the other 5 GPU textures!
2. **Async `faceGeneration` guard**:
   If a user clicks themes rapidly while an image is still loading via `TextureLoader` (or `idb:` IndexedDB lookup), the older callback sees `generation !== this.faceGeneration.get(face)` and **immediately calls `loadedTex.dispose()`** instead of overwriting the new theme or leaking VRAM!
3. **Complete `.dispose()`**:
   Disposes every loaded `THREE.Texture`, all 12 sticker materials, both body materials, and both core materials.

---

## 3. Hands-On Lab

### Lab 1: Run the Image Framing Math Test
```bash
pnpm test src/scene/cube/cubeMaterials.test.ts
```

Check [src/scene/cube/cubeMaterials.test.ts](../../src/scene/cube/cubeMaterials.test.ts) to see how `computeContainDrawRect` handles wide, tall, square, and zero-sized images.

### Lab 2: Compare All 3 Lighting Modes Live
Run `pnpm dev`, open **Settings**, and toggle between **Studio**, **Glossy**, and **Off (Unlit)**:
- Look at the **edges and bevels** of Blake's black face (`F`): notice how `Studio` and `Glossy` catch softbox reflections via `RoomEnvironment` IBL, while `Off (Unlit)` shows pure flat hex colors.
- Switch to **RWBY Chibi (3×3 Picture)** in **Themes** and toggle **Face Labels** to see `drawLabelBadge()` vs `createFaceLabelTexture()` in action.

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>studioLighting.ts</code> call <code>roomEnv.dispose()</code> and <code>pmrem.dispose()</code> right after <code>pmrem.fromScene(...)</code>?</strong></summary>

Because once `PMREMGenerator` bakes the environment into `envRenderTarget`, the temporary `RoomEnvironment` scene (its meshes, materials, geometries) and the generator's internal WebGL resources are no longer needed. Disposing them immediately frees that GPU memory.
</details>

<details>
<summary><strong>2. Why does <code>unlit</code> mode set both <code>toneMapped: false</code> on materials and <code>THREE.NoToneMapping</code> on the renderer?</strong></summary>

To display exact 1:1 theme hex colors and portrait artwork with zero glare, shading, or tone-mapping shift.
</details>

<details>
<summary><strong>3. What bug does the <code>faceGeneration</code> counter prevent in <code>CubeMaterialBank</code>?</strong></summary>

An async race condition + VRAM leak: if theme A's image finishes loading *after* the user already switched to theme B, the stale callback sees its `generation` is outdated, disposes `loadedTex` immediately, and refuses to apply it to the cube.
</details>

<details>
<summary><strong>4. Why does <code>compositeImageOverColor()</code> call <code>loadedTex.dispose()</code> after creating the <code>CanvasTexture</code>?</strong></summary>

Because `loadedTex` was only needed to decode the PNG pixels into `loadedTex.image`. Once those pixels are drawn onto the composited offscreen `<canvas>` (`finalTex`), keeping `loadedTex` alive would duplicate the texture in GPU memory.
</details>

---

[← Lesson 04](./04-geometry-scene-graph-and-uv-slicing.md) · [Course Index](./README.md) · [Next: Lesson 06 — Slice Animation, Pivots & Quaternions →](./06-slice-animation-pivots-and-quaternions.md)
