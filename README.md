# smash-em-up

An original browser platform fighter for 2-4 players on one stage, stocks-based, with percent damage and knockback. Local play (keyboard and gamepad) works now; online play is planned. Built with TypeScript, Vite and Canvas 2D, with a deterministic simulation.

## Develop

```
npm install
npm run dev      # dev server
npm test         # vitest
npm run build    # type-check + production build into dist/
```

## Controls

The page opens in **training mode**: P1 plays Gecko on the keyboard against a Bruiser dummy that stands still. KOs cost no stocks, and the HUD shows the last hit's move and damage. The full controls and move list are printed under the game.

Training keys: `R` resets the dummy, `T` toggles the dummy's shield, `F3` shows hitboxes.

Add `?players=2|3|4` to the URL for local versus instead (all Bruiser, 3 stocks).

| Action  | P1    | P2    |
|---------|-------|-------|
| Move    | A / D | Left / Right |
| Up / Down | W / S | Up / Down arrows |
| Jump    | Space | Enter |
| Attack  | F     | , (comma) |
| Special | G     | . (period) |
| Shield  | H     | / (slash) |

Other keys: `F3` toggles the debug hitbox overlay; in versus, `R` restarts after a match ends.

Gamepads fill the slots after the keyboard players (P1 and P2 are always keyboard), so use `?players=3` or `?players=4` to play with pads. Standard mapping: stick or d-pad to move, A attack, B special, X or Y jump, bumpers or triggers shield.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml` (test, build, publish `dist/` to GitHub Pages). One-time setup: repo Settings -> Pages -> Source: GitHub Actions. The build uses a relative `base`, so it works under any repo subpath.

## Docs

- Design: `docs/superpowers/specs/2026-12-08-platform-fighter-design.md`
- Plan: `docs/superpowers/plans/2026-12-08-local-fighter-core.md`
