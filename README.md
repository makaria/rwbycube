# rwbycube

Color themes and custom face-setting utilities for a RWBY-inspired magic cube.

## Layout

- [`themes/rwby.theme.json`](themes/rwby.theme.json) — standalone JSON theme definition (ready for any engine or tool).
- [`src/themes/`](src/themes/) — framework-agnostic TypeScript theme model, built-in presets, and custom theme store supporting both **colors** (`hex` / `rgba`) and **images** (URL, asset path, or data URL — e.g. RWBY Chibi portraits).

## Default Cube Face Pairing

| Opposite Pair | Face | Character | Color | RGBA |
| :--- | :--- | :--- | :--- | :--- |
| Red vs White | `R` | Ruby Rose | `#CC0000` | `rgba(204, 0, 0, 1)` |
| | `L` | Weiss Schnee | `#FFFFFF` | `rgba(255, 255, 255, 1)` |
| Black vs Yellow | `F` | Blake Belladonna | `#111111` | `rgba(17, 17, 17, 1)` |
| | `B` | Yang Xiao Long | `#FFCC00` | `rgba(255, 204, 0, 1)` |
| Ember vs Emerald | `U` | Cinder Fall | `#FF7A00` | `rgba(255, 122, 0, 1)` |
| | `D` | Ozpin | `#1B4D3E` | `rgba(27, 77, 62, 1)` |

An alternate preset (`rwby-salem`) swaps Ozpin for **Salem** (`#4B2C5E` / `rgba(75, 44, 94, 1)`).

## Customizing Faces (Colors & Images)

```ts
import { ThemeStore } from "./src/themes/index.ts";

const store = new ThemeStore();

const chibiTheme = store.createCustomThemeFrom("rwby-default", {
  id: "rwby-chibi",
  name: "RWBY Chibi Pack",
  overrides: {
    R: { image: { src: "/assets/chibi/ruby.png", alt: "Chibi Ruby", fit: "cover" } },
    L: { image: { src: "/assets/chibi/weiss.png", alt: "Chibi Weiss", fit: "cover" } },
    F: { image: { src: "/assets/chibi/blake.png", alt: "Chibi Blake", fit: "cover" } },
    B: { image: { src: "/assets/chibi/yang.png", alt: "Chibi Yang", fit: "cover" } },
    U: { image: { src: "/assets/chibi/cinder.png", alt: "Chibi Cinder", fit: "cover" } },
    D: { image: { src: "/assets/chibi/ozpin.png", alt: "Chibi Ozpin", fit: "cover" } },
  },
});

store.setActiveTheme(chibiTheme.id);
```

Custom themes persist automatically via `localStorage` (or any custom `StorageLike` adapter) and can be exported/imported as JSON via `store.exportThemeJson()` / `store.importThemeJson()`.
