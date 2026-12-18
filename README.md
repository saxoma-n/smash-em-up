# smash-em-up

An original browser platform fighter for 2-4 players on one stage, stocks-based, with percent damage and knockback. Training mode (one keyboard player against a dummy) works now; online play is planned. Built with TypeScript, Vite and three.js (a 2.5D look: 3D models and stage on a 2D gameplay plane), with a deterministic simulation.

## Develop

```
npm install
npm run dev      # dev server
npm test         # vitest
npm run build    # type-check + production build into dist/
```

## Controls

The page opens in **training mode**: P1 plays Ekansh on the keyboard against a Marco dummy that stands still (pick either fighter in the corner). KOs cost no stocks, and the HUD shows the last hit's move and damage. The full controls and move list are in the footer under the game; the arrow tab on its top edge folds it away and brings it back.

Training keys: `R` resets the dummy, `T` toggles the dummy's shield, `F3` shows hitboxes.

| Action  | Key |
|---------|-----|
| Left stick (move, aim specials) | W A S D |
| Right stick (smash on ground, aerial in air) | I J K L |
| Jump    | Space |
| A button (jab, tilts, neutral air) | O |
| B button (specials) | U |
| Shield  | H |

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml` (test, build, publish `dist/` to GitHub Pages). One-time setup: repo Settings -> Pages -> Source: GitHub Actions. The build uses a relative `base`, so it works under any repo subpath.

## Docs

- Design: `docs/superpowers/specs/2026-12-08-platform-fighter-design.md`
- Plan: `docs/superpowers/plans/2026-12-08-local-fighter-core.md`

Renderer checks: `playwright-cli eval "$(cat scripts/smoke.js)"` against a running dev server forces a WebGL context loss and restore and reports whether frames keep rendering.
