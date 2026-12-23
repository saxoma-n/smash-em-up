# Visual world: page and HUD

The 2.5D look (rules.md §5) for everything drawn in the DOM: the HUD cards, the training readout, the result banner and the controls footer. The craft floor (impeccable `reference/craft-floor.md`) was read first. Its checks apply here: contrast, focus states, no layout shift and themed browser surfaces. The metallic percent fill is gradient text, which the floor lists as a default to avoid. rules.md §5 asks for it by name, so it stays.

Tokens live in `index.html` `:root`. Cards are built by `src/render3d/hud.ts`.

## Palette

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0d0f15` | page, deepest card shade |
| `--panel` | `#151924` | footer, card body, fold tab |
| `--panel-hi` | `#1e2433` | card highlight, tab hover |
| `--line` | `rgba(220,228,255,.14)` | hairlines and borders |
| `--text` | `#e9edf5` | body text, keycaps |
| `--muted` | `#a3acc0` | secondary text, about 8:1 on `--panel` |
| `--accent` | `#ffb627` | footer headings, focus ring, tab hover |
| `--stroke` | `#07080c` | text stroke on display type, keycap text |
| player colours | `#ff5a5a` `#4aa3ff` `#ffd84a` `#5de08a` | card border, name, stocks, portrait disc (P1–P4) |

The damage heat (`heatColor`) interpolates linearly between these stops: white `#ffffff` at 0%, yellow `#ffd23f` at 35%, orange `#ff7a1a` at 80% and deep red `#b3121b` from 130%.

## Type

- **Display:** Barlow Condensed 900 italic (`@fontsource/barlow-condensed`, OFL). It sets the percents, the banner, the card names, the readout, the footer headings and the fold tab, all uppercase except the numerals.
- **Percent:** a metallic fill, white over the top fifth and then into the heat colour, darkening to 62% at the foot. It uses `background-clip: text`, a 2 px `--stroke` outline with `paint-order: stroke fill`, and tabular numerals. It is right-aligned on a fixed edge, so the `%` never moves.
- **Body:** system-ui at 13 px, used for the footer rows and keycaps.
- **HUD scale:** `#hud` sets `font-size: clamp(11px, .95vw + .4vh, 22px)`. Every card measurement is in em.

## Card anatomy

Each card is a slab 16.5em × 5.2em, skewed −8°.

- **Border:** 2 px in the player colour.
- **Body:** a gradient from `--panel-hi` through `--panel` to `--bg`.
- **Shadow:** an offset soft shadow.

The card holds these parts:

1. **Portrait:** a 4.2em disc at the left, tinted with the player colour, holding the fighter. For now it is a flat silhouette in the character's colour; it becomes a 96² render-target portrait later.
2. **Tag:** the emblem (inline SVG: `</>` for Ekansh, a square for the temporary boxes) and `P# NAME`, in the player colour.
3. **Percent:** the whole number at 3.4em, then `.N` and `%` at half that size, anchored bottom-right.
4. **Stocks:** 0.7em dots in the player colour. A lost stock dims to 18%. Training has none.
5. **Meter** (only for fighters that have one): a 4.7em bar with a small label above it, between the tag and the stocks. Prem shows `Tokens N` as a teal bar (100 → 0). In "Context Limit Reached" the label reads `Context Limit` and the bar turns red and refills over the 660 cooldown frames. Marco shows `Armor N` as an orange bar; at 0 it reads `Armor broken` in red. Only the fill's `scaleX` and the label text change per frame.
6. **Out:** a card whose player has no stocks left drops to 40% opacity in grayscale.

Cards sit in an equal-column grid 2.6em above the bottom edge. They are built once per roster, and each frame only text, `--heat` and classes change. Nothing re-lays out.

## Other surfaces

- **Last-hit readout** (training only): a skewed dark pill at the top centre. It is `aria-live="polite"`.
- **Result banner:** dims the view to 55% black. The winner line is display type at 6em, filled in steel, with a 3 px stroke.
- **Controls footer:** a `--panel` sheet with accent headings and light keycaps.
  - **Fold tab:** sits on its top-right edge. It is a real `<button>` with `aria-controls` and `aria-expanded`, and its accessible name is "Hide controls" or "Show controls".
  - **Chevron:** an SVG that points down while the footer is open and turns to point up while it is folded.
  - **Folded:** the footer is `hidden`, the canvas takes the height, and the choice persists in `localStorage["smash.controls.open"]`.
  - **States:** hover and focus-visible use the accent.
- **Fighter picker:** left as is, the sticker pills in the top-right, which sit above the 3D view. It will be removed.
