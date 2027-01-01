# Lesson 04 — Geometry, Scene Graph & UV Slicing

- **Prerequisites**: [Lesson 03](./03-webgl-viewport-camera-and-render-loop.md).
- **Files Covered**:
  - [src/scene/cube/cubeGeometry.ts](../../src/scene/cube/cubeGeometry.ts)
  - [src/scene/cube/cubeGeometry.test.ts](../../src/scene/cube/cubeGeometry.test.ts)
- **Key Concepts Learned**: Scene graph hierarchy, shared `BufferGeometry` instances, `RoundedBoxGeometry`, spherical inner core clearance, Z-fighting prevention, `THREE.Shape` + `ShapeGeometry`, UV `[0, 1]` normalization, **3×3 image UV slicing**, and live geometry disposal/swapping.

---

## 1. Mental Model: The Scene Graph Tree

In Three.js, objects form a **tree** (a *scene graph*). Every child's `position` and `rotation` are **relative to its parent**. Moving a parent moves all of its children together automatically.

Here is the exact hierarchy built by `createCubeMeshRig()`:

```text
cubeGroup (THREE.Group)
├── coreMesh (SphereGeometry r = 1.38 — fills dark gaps inside)
└── 26 × cubieGroup (THREE.Group, named e.g. "1,1,1", positioned at {-1, 0, 1})
    ├── body (RoundedBoxGeometry — shared by all 26 cubies!)
    └── 1..3 × sticker (ShapeGeometry — offset +0.003 proud of face)
```

Think about why **shared geometries** are such a big win:
- All **26 cubie bodies** point to **1 single** `RoundedBoxGeometry` in GPU memory.
- All **54 stickers** share **1** `ShapeGeometry` (for solid colors or tiled images)—or **9** pre-sliced `ShapeGeometry` objects (for 3×3 full-face character portraits).
- Even though there are `1 + 26 + 54 = 81` meshes, the GPU stores only a tiny handful of vertex buffers!

---

## 2. One-by-One Code Walkthrough: [src/scene/cube/cubeGeometry.ts](../../src/scene/cube/cubeGeometry.ts)

### A. Proportions, Seams & Z-Fighting Constants

Look at the exact dimensions at standard gap (`gap = 1`):

```ts
export const CUBIE_SIZE = 0.95;          // center-to-center spacing is 1.0 -> 0.05 seam
export const CUBIE_BEVEL_RADIUS = 0.085; // rounded corner chamfer
export const STICKER_SIZE = CUBIE_SIZE - 2 * CUBIE_BEVEL_RADIUS; // = 0.78
export const STICKER_Z_OFFSET = 0.003;   // 0.475 -> 0.478
export const CORE_RADIUS = 1.38;         // < 1 + 0.95/2 - 0.085 = 1.39
```

Let's visualize one cubie slice from the side:

```text
    sticker (+0.478)  -->  |=======|       (STICKER_Z_OFFSET = +0.003 prevents Z-fighting)
    body face (+0.475) -> /---------\      (rounded bevel = 0.085)
                          |  body   |      (width = 0.95, leaving 0.05 gap to neighbor)
                          \---------/
```

Two subtle 3D bugs prevented right here:
1. **Z-fighting**: If a sticker sat at `0.475`—the *exact* same depth as the cubie body face—floating-point rounding would cause the GPU to flicker between black body and colored sticker pixels. Pushing the sticker outward by `0.003` fixes it cleanly.
2. **Core clipping**: Why is the inner core a **sphere** (`SphereGeometry(1.38, 32, 24)`) instead of a box? Because when a slice rotates `45°`, the inner *corners* of a box core poke straight out through the seams! A sphere of radius `1.38` is rotationally symmetric and sits strictly inside `1.39` (`1 + 0.95/2 - 0.085`) from every angle.

### B. Dynamic Cell Gap: `computeCubeGapMetrics(gap)`

The Theme Editor has a **Cell Gap** slider (`0%` Seamless ↔ `100%` Standard):

| `gap` | `cubieSize` | `bevelRadius` | `stickerSize` | Visual Style |
| :-: | :-: | :-: | :-: | :--- |
| `0.0` (0%) | `0.996` | `0.002` | `0.992` | Nearly seamless poster cube (great for Chibi portraits!) |
| `0.2` (20%) | `0.987` | `0.019` | `0.950` | Default for `RWBY Chibi` preset |
| `1.0` (100%) | `0.950` | `0.085` | `0.780` | Classic speedcube with bold charcoal borders |

### C. Drawing a Rounded Sticker: `createRoundedStickerGeometry()`

Three.js doesn't ship a built-in rounded-square 2D plane, so `cubeGeometry.ts` draws one with `THREE.Shape` (just like SVG paths or HTML Canvas 2D!):

```ts
shape.moveTo(-half + r, -half);
shape.lineTo(half - r, -half);
shape.quadraticCurveTo(half, -half, half, -half + r);
// ... three more edges and rounded corners ...
const geometry = new THREE.ShapeGeometry(shape, curveSegments);
geometry.center();
```

`geometry.center()` shifts vertices so the sticker's local origin `(0, 0, 0)` sits dead center.

### D. The UV Normalization & 3×3 Image Slicing Trick!

> [!IMPORTANT]
> **What are UVs?** Every vertex of a 2D/3D mesh carries a `(u, v)` texture coordinate telling the GPU *which pixel* of an image to sample: `(0, 0)` is the **bottom-left** of the image, and `(1, 1)` is the **top-right**.

`THREE.ShapeGeometry` has a classic Three.js gotcha: by default, its UVs equal raw shape coordinates (`[-0.39, +0.39]`) instead of `[0, 1]`! So if you put a texture on it without fixing UVs, you only see a zoomed-in corner of the image.

`createRoundedStickerGeometry()` remaps every vertex's UV cleanly:

```ts
const uNorm = (pos.getX(i) + half) / size; // [-half, +half] -> [0, 1]
const vNorm = (pos.getY(i) + half) / size; // [-half, +half] -> [0, 1]
uv.setXY(i, uvRegion.u0 + uNorm * uvRegion.uSpan, uvRegion.v0 + vNorm * uvRegion.vSpan);
```

And look at the genius payoff for **RWBY Chibi 3×3 Picture Mode**:

Instead of slicing every portrait into 9 separate PNG files (or 9 separate GPU textures!), `getSlicedStickerGeos()` keeps **1 single texture per face** and creates 9 lightweight shared `ShapeGeometry` objects whose UV windows tile the image:

```text
  row = 2 (top):    [ u0=0,   v0=2/3 ]  [ u0=1/3, v0=2/3 ]  [ u0=2/3, v0=2/3 ]
  row = 1 (middle): [ u0=0,   v0=1/3 ]  [ u0=1/3, v0=1/3 ]  [ u0=2/3, v0=1/3 ]
  row = 0 (bottom): [ u0=0,   v0=0   ]  [ u0=1/3, v0=0   ]  [ u0=2/3, v0=0   ]
  Each tile has uSpan = 1/3, vSpan = 1/3.
```

And `getTileIndex(face, home)` maps each cubie's home grid coordinate `(hx, hy, hz)` into the **upright** `(col, row)` looking directly at that face—so Ruby, Weiss, Blake, Yang, Cinder, and Ozpin are all right-side up!

### E. Orienting Stickers Outward: `getStickerEuler(face)`

A `ShapeGeometry` lies flat in the `XY` plane with its front normal pointing along **`+Z`**. To glue stickers onto the 6 sides of a cubie, `getStickerEuler()` rotates each sticker so its local `+Z` points outward along `FACE_NORMALS[face]`:
- `F` (`+Z`): `(0, 0, 0)` (no rotation needed)
- `B` (`-Z`): `(0, π, 0)` (flip around Y)
- `R` (`+X`): `(0, +π/2, 0)`
- `L` (`-X`): `(0, -π/2, 0)`
- `U` (`+Y`): `(-π/2, 0, 0)` (tilt upward)
- `D` (`-Y`): `(+π/2, 0, 0)` (tilt downward)

### F. Live Geometry Swapping Without Leaks: `setStickerGap(gap)`

When the user drags the **Cell Gap** slider:
1. If the gap barely changed (`< 1e-4`), return early.
2. Build new `cubieGeo` and `fullStickerGeo` (and `slicedStickerGeos` lazily only if a face uses `"full-face"`).
3. Point all 26 bodies and 54 stickers at the new geometries and update each sticker's `position` to `nx * stickerFaceDistance`.
4. **Immediately `.dispose()` the previous geometries** so dragging the slider doesn't leak GPU vertex buffers!

Also note `body.userData.cubieId = cubie.id` and `sticker.userData.cubieId = cubie.id`: every mesh is added to `pickableMeshes` so Lesson 08's `Raycaster` immediately knows *which* cubie you clicked.

---

## 3. Hands-On Lab

### Lab 1: Run the Geometry & Clearance Tests
```bash
pnpm test src/scene/cube/cubeGeometry.test.ts
```

Inspect [src/scene/cube/cubeGeometry.test.ts](../../src/scene/cube/cubeGeometry.test.ts) to see how `CORE_RADIUS < 1 + CUBIE_SIZE / 2 - CUBIE_BEVEL_RADIUS` and the `computeCubeGapMetrics()` interpolation are guaranteed by unit tests.

### Lab 2: Play with Cell Gap Live
Run `pnpm dev`, open **Themes → RWBY Chibi**, click **Edit / Customize**, and drag the **Cell Gap** slider between `0%` and `100%`. Watch both the cubie bevel radius and sticker size morph smoothly while the 3×3 UV slices stay aligned on every portrait!

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>createCubeMeshRig()</code> use a <code>SphereGeometry</code> for the inner core instead of a <code>BoxGeometry</code>?</strong></summary>

When a slice turns `45°`, the corners of an inner box poke outside the seams between cubies. A sphere of radius `1.38` is identical from every angle and stays tucked strictly inside the inner corner clearance (`1.39`).
</details>

<details>
<summary><strong>2. Why did we have to manually remap <code>uv.setXY(...)</code> after creating a <code>THREE.ShapeGeometry</code>?</strong></summary>

Because `ShapeGeometry` sets UVs to raw shape coordinates (e.g. `[-0.39, +0.39]`) instead of normalized texture space `[0, 1]`. Remapping lets both full images (`[0, 1]`) and 3×3 portrait tiles (`[col/3, (col+1)/3] × [row/3, (row+1)/3]`) align accurately.
</details>

<details>
<summary><strong>3. What happens if <code>setStickerGap()</code> forgets to call <code>.dispose()</code> on <code>prevGeometries</code>?</strong></summary>

Every tick of the slider would orphan vertex/index buffers on the GPU, leaking VRAM because JavaScript garbage collection cannot reclaim WebGL buffers automatically.
</details>

<details>
<summary><strong>4. Notice the order in <code>getSlicedStickerGeos()</code>: <code>row = 0</code> is bottom and <code>row = 2</code> is top. Why?</strong></summary>

Because WebGL UV coordinates place `v = 0` at the **bottom** of the texture and `v = 1` at the **top**—the opposite of HTML/CSS where `y = 0` is at the top!
</details>

---

[← Lesson 03](./03-webgl-viewport-camera-and-render-loop.md) · [Course Index](./README.md) · [Next: Lesson 05 — Lighting, PBR Materials & Textures →](./05-lighting-pbr-materials-and-textures.md)
