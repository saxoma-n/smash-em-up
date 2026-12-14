# Smash Em Up: Design

## Intent
A browser platform fighter where the roster is the owner and their friends. Up to 4 players, online, free to host (GitHub Pages + Firebase). Built for a friend group to play for fun, not a public product.
 
## Goals
- Up to 4 players free-for-all, 1 stage, stocks-based, percent damage and knockback launching players off-stage.
- Tight, responsive feel: frame-based moves with startup / active / endlag, hitboxes and hurtboxes, shield, dodge, jump, double jump, ledge grab.
- Online play from a shared link with a room code. No game server.
- Each friend is a character with an original moveset in a familiar archetype, plus personal flair supplied by the owner later.
- Frame data and movesets can be found at ultimateframedata.com/smash - free and legal to copy and use directly, as a benchmark or as-is. These values can be tweaked later but use this as a baseline/default.

## Non-goals
- Public matchmaking, accounts, rankings, ads.
- Items, multiple stages, single player or AI (may come later).
- Mobile touch controls.

## Anti-goals
- Not a copy of Nintendo's names, art, music or stage. Movesets and numbers are fine and legal to copy.
- No game server or paid infrastructure.
- Must not desync silently: a desync should be detected and surfaced.

## Constraints
- GitHub Pages: static files only.
- Firebase (owner's): lobbies and WebRTC signaling only. Never in the per-frame path.
- 60 fps fixed-timestep simulation.

## Approaches considered
- **A. Rollback netcode** over WebRTC mesh. Best feel; needs a deterministic sim.
- **B. Delay-based lockstep.** Same deterministic sim, simpler, floatier at high ping.
- **C. Host-authoritative.** Easiest, but non-hosts feel full ping.

**Chosen (by owner): A**, delivered in two steps. Ship B first on the deterministic sim, then add rollback on top without rewriting the sim.

## Decisions
**Owner's decisions:** rollback netcode; up to 4 players; WebRTC with Firebase for signaling/lobby; one Battlefield-style stage (one main platform and three floating platforms); characters are friends.

**My calls (change any):**
- TypeScript, Vite, HTML Canvas 2D. Static build deployed to GitHub Pages.
- Trystero (Firebase strategy) for signaling and peer connections; Google STUN plus a free TURN fallback.
- Sim is fully deterministic: integer / fixed-point math, no Math.random (seeded PRNG), no wall-clock use, fixed iteration order. The sim is a pure function: (state, inputs) -> state, with serializable state so it can be snapshotted and rolled back.
- Rendering is separate from the sim and reads state only.
- Placeholder art: coloured shapes with a name label until real sprites exist.
- Keyboard and gamepad (Gamepad API) input. Input per frame is a small bitfield plus stick values.
- A periodic state checksum is exchanged between peers to detect desyncs.

## Architecture
1. **sim/** deterministic engine: physics, collision, hitbox/hurtbox, move state machines, stage.
2. **characters/** data-driven definitions: stats (speed, weight, jump) and per-move frame data (startup, active, endlag, hitbox shapes, damage, knockback growth and angle). Adding a friend = adding a data file.
3. **net/** Firebase lobby (room codes), WebRTC mesh, input exchange, lockstep then rollback, checksum.
4. **render/** canvas drawing, HUD (percent, stocks), debug hitbox overlay.
5. **app/** menus: create/join room, character select, ready, match, results.

## Build order (each phase playable)
1. Local sim: one stage, 2+ players on one keyboard, movement and one attack.
2. Full move kit for a base archetype, shield, dodge, ledge, stocks, knockback.
3. Online with delay-based lockstep, Firebase lobby, 4-player mesh.
4. Rollback layer and desync detection.
5. Friend characters (flair from owner), polish, deploy.

## Left to the builder
Exact physics numbers and frame data per archetype, stage dimensions, menu visuals, TURN provider choice, input-delay tuning, file layout inside the architecture above.

## Open items for the owner (not blocking phases 1 to 4)
- The friends' names, archetype and flair for each character.
- Control scheme preferences.
