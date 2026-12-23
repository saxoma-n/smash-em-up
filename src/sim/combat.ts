import type { CharacterDef, HitboxDef, HitStats, MoveDef } from '../characters/types'
import { breakShield } from './defense'
import { FP, fmul } from './fixed'
import { dropItem, koItems } from './items'
import { freeLock } from './locks'
import { activeHitboxes, CHARGE_MAX, startMove, stickX, stickY } from './moves'
import { LAUNCH_MUL } from './physics'
import { dropHat, hatOf, projectileDef, projectileStats, spawnChild } from './projectiles'
import type { Stage } from './stage'
import { cosFP, sinFP } from './trig'
import { NEUTRAL, type FrameInput, type GameState, type PlayerState } from './types'

// Combat: hit detection, knockback, hitstun, stocks and match end.
//
// Geometry. p.x/p.y is the player's FEET (physics.ts sets p.y = platform top on landing), so the
// body centre is (x, y - height/2) and the hurtbox is a width x height rectangle around it.
// Hitbox x/y are the box centre offset from the attacker's body centre, facing right; x is
// mirrored by facing. Overlap is strict AABB on integers (boxes that only touch do not hit).
//
// Angles. Degrees, facing right, counter-clockwise: 0 = straight forward, 90 = straight up.
// y grows downward, so vy = -kb*sin(angle). Facing left mirrors the angle (vx negated).

// KO frame included, a KO'd player is parked for RESPAWN_FRAMES frames: checkKOs sets respawn to 60
// and tickTimers already counts the KO frame, so the player is skipped for the next 59 frames and
// acts again on the 60th frame after the KO.
export const RESPAWN_FRAMES = 60
export const RESPAWN_INVULN = 120 // invulnerable frames after reappearing
export const PULL_MAX = 1536 // fastest pull (MoveDef hitbox pull), fixed-point px/frame (6 px/frame)

// Hit freeze in frames for a hit of damageTenths: 4 + 0.65 per percent, 4..15 (rules.md: 3 to 15 frames).
export function hitlagFor(damageTenths: number): number {
  return Math.min(15, 4 + Math.floor((damageTenths * 65) / 1000))
}

// Shield stun of a hit: its explicit shieldstun, else about 0.8 frames per percent + 2.
// Shield advantage after a hit on doc frame h of a T-frame move is shieldstun - (T - h).
export function shieldstunFor(hb: HitStats): number {
  return hb.shieldstun ?? Math.floor((hb.damage * 8) / 100) + 2
}

// Launch speed (fixed-point px/frame) for a target at `percent` tenths (before this hit's damage).
// baseKb at 0%, plus kbGrowth per 100% at weight 100; weight divides only the growth term, so
// heavier fighters fly less at high percent and the result is never below baseKb.
export function knockback(percent: number, weight: number, hb: HitStats): number {
  return hb.baseKb + Math.floor((hb.kbGrowth * percent) / (weight * 10))
}

// Hitstun grows with launch strength: the hitbox's base frames plus 1 frame per 0.5 px/frame
// of knockback above baseKb, so strong late hits keep the target helpless for longer.
function hitstunFor(hb: HitStats, kb: number): number {
  return hb.hitstun + Math.floor((kb - hb.baseKb) / 128)
}

// A charged smash's hit: damage and base knockback x(1 + 0.4 * charge / CHARGE_MAX), in 1/256 steps.
function charged(hb: HitStats, charge: number): HitStats {
  if (charge <= 0) return hb
  const factor = FP + Math.floor((charge * 102) / CHARGE_MAX) // 358/256 ~ 1.4 at full charge
  return { ...hb, damage: Math.floor((hb.damage * factor) / FP), baseKb: fmul(hb.baseKb, factor) }
}

// Players that are not in play this frame: eliminated, or waiting to respawn.
function outOfPlay(p: PlayerState): boolean {
  return p.status === 'dead' || p.respawn > 0
}

// Strict overlap of two boxes given as centre and full size (doubled to stay integer).
function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return 2 * Math.abs(ax - bx) < aw + bw && 2 * Math.abs(ay - by) < ah + bh
}

// hitIds entry for one target and hit group. Group 0 is the bare target id; 8 slots per group
// assume at most 8 players.
export function hitKey(target: number, group: number): number {
  return group * 8 + target
}

// A hitbox's hit group at statusFrame: its group, shifted by 64 per elapsed rehit window (HitboxDef.rehit).
export function groupOf(b: HitboxDef, statusFrame: number): number {
  return b.rehit ? b.group + 64 * Math.floor((statusFrame - b.activeFrom) / b.rehit) : b.group
}

// shielded is read before any hit applies, so a shield broken this frame still absorbs every
// hit of the frame (order-independent). facing is the launch direction (attacker's or projectile's).
interface Hit { attacker: number; move: string; projectile: boolean; smash?: boolean; facing: 1 | -1; target: PlayerState; hb: HitStats; kb: number; shielded: boolean; ex: number; ey: number; bx: number; by: number; bury?: number; counter?: NonNullable<MoveDef['counter']> }

// Centre of the overlap of two boxes (centre + full size), per axis.
function overlapCentre(a: number, aw: number, b: number, bw: number): number {
  return (Math.max(a - (aw >> 1), b - (bw >> 1)) + Math.min(a + (aw >> 1), b + (bw >> 1))) >> 1
}

export const DI_MAX = 15 // degrees a held stick can turn a launch (rules.md "Movement & Knockback")
const DI_DEADZONE = 24

// Directional influence: the target's stick turns the launch toward it by up to DI_MAX degrees, in
// proportion to the stick's component perpendicular to the launch (none along it). Returns hb with
// the turned facing-relative angle.
export function diAngle(hb: HitStats, facing: 1 | -1, input: FrameInput): HitStats {
  const sx = stickX(input), sy = -stickY(input) // world y up
  if (Math.abs(sx) < DI_DEADZONE && Math.abs(sy) < DI_DEADZONE) return hb
  const wa = worldAngle(hb.angle, facing)
  const cross = (cosFP(wa) * sy - sinFP(wa) * sx) >> 8
  const di = Math.max(-DI_MAX, Math.min(DI_MAX, Math.trunc((DI_MAX * cross) / 127)))
  return di === 0 ? hb : { ...hb, angle: worldAngle((wa + di + 360) % 360, facing) }
}

// Launch angle with facing applied, 0..359.
export function worldAngle(angle: number, facing: 1 | -1): number {
  return facing === 1 ? angle : (540 - angle) % 360
}

// Detects all hits from the pre-frame state, then applies them, so the result does not depend on
// player order (a player hit this frame still lands its own active hitbox; knockback uses each
// target's percent from before this frame). Each attacker hits a given target at most once per
// hit group per move use (hitIds holds hitKey(target, group); cleared by moves.ts when the move
// ends), and at most once per frame. If several attackers hit one target
// on the same frame, all damage is added and the highest attacker index sets the launch.
//
// Projectile hits are detected after player hits, from the same pre-frame state, in array order
// (so a projectile's launch overrides a player's on the same target and frame). A projectile skips
// its owner and out-of-play or invulnerable targets, hits every other target it overlaps this
// frame, launches along its own facing, and is removed after the hits apply if it hit anything
// (a shield included), so it can never reach a player behind a shield on a later frame.
export function resolveHits(state: GameState, defs: Record<string, CharacterDef>, inputs: readonly FrameInput[] = []): void {
  reflectProjectiles(state, defs)
  const hits: Hit[] = []
  for (const attacker of state.players) {
    if (outOfPlay(attacker)) continue
    const adef = defs[attacker.charId]
    const boxes = activeHitboxes(attacker, adef)
    if (boxes.length === 0) continue
    const acy = attacker.y - (adef.stats.height >> 1)
    for (const target of state.players) {
      if (target === attacker || outOfPlay(target) || target.invuln > 0) continue
      const ts = defs[target.charId].stats
      const tcy = target.y - (ts.height >> 1)
      // First listed hitbox whose group has not hit this target wins (lower index = higher priority).
      const box = boxes.find(b => !attacker.hitIds.includes(hitKey(target.id, groupOf(b, attacker.statusFrame))) && overlaps(attacker.x + attacker.facing * b.x, acy + b.y, b.w, b.h, target.x, tcy, ts.width, ts.height))
      if (!box) continue
      const bx = attacker.x + attacker.facing * box.x
      const ex = overlapCentre(bx, box.w, target.x, ts.width)
      const ey = overlapCentre(acy + box.y, box.h, tcy, ts.height)
      const hb = charged(box, attacker.charge)
      // Recorded before any hit applies, so an attacker interrupted by a same-frame hit ends with
      // empty hitIds whatever the player order.
      attacker.hitIds.push(hitKey(target.id, groupOf(box, attacker.statusFrame)))
      hits.push({ attacker: attacker.id, move: attacker.moveId!, projectile: false, smash: adef.moves[attacker.moveId!]?.chargeFrame !== undefined, facing: attacker.facing, target, hb, kb: knockback(target.percent, ts.weight, hb), shielded: target.status === 'shield', ex, ey, bx, by: acy + box.y, bury: box.bury })
    }
  }
  const spent = new Set<number>() // indexes of projectiles that end this frame (hit something, or a finalHit)
  state.projectiles.forEach((pr, i) => {
    const def = projectileDef(state, pr, defs)
    const final = def.finalHit !== undefined && pr.age === def.finalHit.at
    const pd = projectileStats(def, pr)
    const hb: HitStats = final ? { ...def.finalHit!, damage: pr.dmgScale !== FP ? fmul(def.finalHit!.damage, pr.dmgScale) : def.finalHit!.damage } : pd
    const keep = !final && (def.pierce === true || def.boomerang !== undefined)
    for (const target of state.players) {
      if (target.id === pr.owner || outOfPlay(target) || target.invuln > 0) continue
      const ts = defs[target.charId].stats
      const tcy = target.y - (ts.height >> 1)
      if (!overlaps(pr.x, pr.y, pd.w, pd.h, target.x, tcy, ts.width, ts.height)) continue
      if (keep) {
        // Pierce / boomerang memory: once per target, per rehit window of age, or per boomerang leg.
        const leg = def.boomerang ? (pr.age > def.boomerang.outFrames ? 1 : 0) : def.rehit ? Math.floor(pr.age / def.rehit) : 0
        const key = hitKey(target.id, leg)
        if (pr.hits.includes(key)) continue
        pr.hits.push(key)
      }
      hits.push({ attacker: pr.owner, move: def.move, projectile: true, facing: pr.facing, target, hb, kb: knockback(target.percent, ts.weight, hb), shielded: target.status === 'shield',
        ex: overlapCentre(pr.x, pd.w, target.x, ts.width), ey: overlapCentre(pr.y, pd.h, tcy, ts.height), bx: pr.x, by: pr.y })
      if (!keep) spent.add(i)
    }
    if (final) spent.add(i)
  })
  // Counters (MoveDef.counter): a melee hit on a countering player, from in front, inside the window,
  // turns into a hit by the counterer on the attacker.
  for (const h of hits) {
    const t = h.target
    const c = !h.projectile && !h.shielded && t.status === 'attack' && t.moveId !== null ? defs[t.charId].moves[t.moveId]?.counter : undefined
    if (!c || t.statusFrame < c.from || t.statusFrame > c.to) continue
    const a = state.players[h.attacker]
    if (Math.sign(a.x - t.x) !== t.facing) continue
    const hb: HitStats = { damage: Math.max(c.min, Math.floor((h.hb.damage * c.mul) / FP)), baseKb: c.baseKb, kbGrowth: c.kbGrowth, angle: c.angle, hitstun: c.hitstun }
    Object.assign(h, { attacker: t.id, move: t.moveId, facing: t.facing, target: a, hb, kb: knockback(a.percent, defs[a.charId].stats.weight, hb), bury: undefined, counter: c })
  }
  // lastHit reports one of this frame's unshielded hits, chosen independently of player order:
  // highest target id, then highest attacker id, then projectile hits (in array order) over melee.
  let lastRank = -1
  // Events are emitted in an order independent of player order: by target, then attacker, melee
  // before projectiles (in array order).
  const evs = hits.map(h => ({ rank: h.target.id * 32 + h.attacker * 2 + (h.projectile ? 1 : 0),
    e: { kind: h.counter ? 'counter' as const : h.shielded ? 'shield' as const : 'hit' as const, x: h.ex, y: h.ey, attacker: h.attacker, target: h.target.id, damage: h.hb.damage, angle: h.hb.pull ? 0 : worldAngle(h.hb.angle, h.facing) } }))
  evs.sort((a, b) => a.rank - b.rank)
  for (const { e } of evs) state.events.push(e)
  const broke = new Set<number>() // targets whose armor broke this frame (the dizzy survives later hits)
  const hatDrops: PlayerState[] = []
  for (const { attacker, move, projectile, smash, facing, target, hb, kb, shielded, bx, by, bury, counter } of hits) {
    // Hitlag: a melee hit (body or shield) freezes attacker and target; a projectile body hit freezes
    // only the target; a projectile shield hit freezes nobody (the doc's projectile shield advantage
    // assumes no freeze). Several hits on a frame keep the largest. A counter freezes both `freeze` frames;
    // a hitbox's own `hitlag` wins over the formula; smash-attack launchers (moves with chargeFrame, not
    // their pull ticks) freeze x1.25.
    const base = hb.hitlag ?? hitlagFor(hb.damage)
    const hl = counter ? counter.freeze : smash && !hb.pull && hb.hitlag === undefined ? Math.min(15, Math.floor((base * 5) / 4)) : base
    if (!projectile) {
      const a = state.players[attacker]
      a.hitlag = Math.max(a.hitlag, hl)
      target.hitlag = Math.max(target.hitlag, hl)
    } else if (!shielded) target.hitlag = Math.max(target.hitlag, hl)
    if (shielded) {
      // A shield takes no knockback and no percent; it loses one shield HP (256) per percent of
      // damage, and breaks (60-frame stun, see defense.ts) when it reaches 0.
      target.shieldstun = shieldstunFor(hb)
      target.shield -= Math.floor((hb.damage * FP) / 10)
      if (target.shield <= 0) breakShield(target)
      continue
    }
    // Any unshielded hit: armor regen waits, locks let go, a held item drops, a flying hat drops.
    target.armorWait = 0
    freeLock(state, target)
    dropItem(state, target)
    if (target.hatOff === 1) hatDrops.push(target)
    target.percent += hb.damage
    const rank = target.id * 32 + attacker * 2 + (projectile ? 1 : 0)
    if (rank >= lastRank) { lastRank = rank; state.lastHit = { attacker, move, target: target.id, damage: hb.damage } }
    if (counter?.move) startMove(state.players[attacker], counter.move, NEUTRAL, defs[state.players[attacker].charId])
    // Armor (MoveDef.armor windows on the CharStats.armor pool): inside a window the damage comes out
    // of the pool and the hit does not launch; the hit that empties the pool launches with breakStun.
    const pool = defs[target.charId].stats.armor
    const win = target.status === 'attack' && target.moveId !== null ? defs[target.charId].moves[target.moveId]?.armor : undefined
    let extra = 0
    if (pool && win && target.armorHp > 0 && win.from <= target.statusFrame && target.statusFrame <= win.to) {
      target.armorHp -= hb.damage
      if (target.armorHp > 0) continue
      target.armorHp = 0
      extra = pool.breakStun
      broke.add(target.id)
      state.events.push({ kind: 'armorBreak', x: target.x, y: target.y - (defs[target.charId].stats.height >> 1), attacker, target: target.id, damage: hb.damage, angle: 0 })
    }
    if (bury !== undefined && target.grounded && target.status !== 'buried') {
      // Bury: planted where it stands for `bury` frames (tickTimers frees it), no launch.
      interrupt(target)
      target.status = 'buried'
      target.buried = bury
      target.vx = 0
      target.vy = 0
      target.hitstun = 0
      continue
    }
    if (hb.pull) {
      // Pull: velocity toward the hitbox centre (a quarter of the gap per frame, capped) plus the
      // attacker's velocity, base hitstun.
      // A melee pull also carries the attacker's own velocity, so a moving (e.g. falling) multi-hit keeps its target.
      const clamp = (v: number) => Math.max(-PULL_MAX, Math.min(PULL_MAX, v)) + 0
      const carrier = projectile ? undefined : state.players[attacker]
      target.vx = clamp((bx - target.x) >> 2) + (carrier?.vx ?? 0) + 0
      target.vy = clamp((by - (target.y - (defs[target.charId].stats.height >> 1))) >> 2) + (carrier?.vy ?? 0) + 0
      if (target.vy < 0) { target.grounded = false; target.onPlatform = -1 }
      target.stallLeft = 0 // a hit ends an air stall
      target.hitstun = hb.hitstun
      interrupt(target)
      continue
    }
    const before = target.hitstun
    const stick = inputs[target.id]
    launch(target, stick ? diAngle(hb, facing, stick) : hb, kb, facing, extra)
    if (broke.has(target.id)) target.hitstun = Math.max(before, target.hitstun)
  }
  if (spent.size > 0) {
    // onContact: a spent projectile is replaced by its child where it was.
    const born = [...spent].map(i => state.projectiles[i]).flatMap(pr => {
      const oc = projectileDef(state, pr, defs).onContact
      return oc ? [spawnChild(pr, oc.spawn, defs)] : []
    })
    state.projectiles = state.projectiles.filter((_, i) => !spent.has(i)).concat(born)
  }
  for (const p of hatDrops) {
    const hat = hatOf(state, p, defs)
    if (hat) dropHat(state, hat)
  }
}

// A hit interrupts the target's own move (and ends a bury).
function interrupt(t: PlayerState): void {
  t.status = 'hitstun'
  t.statusFrame = 0
  t.moveId = null
  t.hitIds = []
  t.buried = 0
}

// Launches target at speed kb x LAUNCH_MUL along hb.angle (mirrored by facing) with hitstunFor(kb) + extraStun frames.
export function launch(target: PlayerState, hb: HitStats, kb: number, facing: 1 | -1, extraStun = 0): void {
  const speed = fmul(kb, LAUNCH_MUL)
  target.vx = facing * fmul(speed, cosFP(hb.angle)) + 0 // + 0 normalises -0 (JSON round trip)
  target.vy = -fmul(speed, sinFP(hb.angle)) + 0
  // Launching must leave the ground, or physics would glue the target back to the platform.
  target.grounded = false
  target.onPlatform = -1
  target.stallLeft = 0 // a hit ends an air stall, so it cannot cancel the launch
  target.hitstun = hitstunFor(hb, kb) + extraStun
  interrupt(target)
}

// Reflectors (MoveDef.reflect), before hit detection: each projectile (array order) meeting the
// active reflect box of a player other than its owner (first in index order) is turned around: it
// now belongs to that player and flies in their facing at |vx| * speedMul, with its damage multiplier
// times damageMul. Being the new owner, the reflector cannot be hit by it.
export function reflectProjectiles(state: GameState, defs: Record<string, CharacterDef>): void {
  for (const pr of state.projectiles) {
    const pd = projectileStats(projectileDef(state, pr, defs), pr)
    for (const p of state.players) {
      if (p.id === pr.owner || outOfPlay(p) || p.status !== 'attack' || p.moveId === null) continue
      const def = defs[p.charId]
      const r = def.moves[p.moveId]?.reflect
      if (!r || p.statusFrame < r.from || p.statusFrame > r.to) continue
      if (!overlaps(p.x + p.facing * r.x, p.y - (def.stats.height >> 1) + r.y, r.w, r.h, pr.x, pr.y, pd.w, pd.h)) continue
      // A reflected hat is knocked to the floor (it stays its owner's to pick up) instead of flying back
      // as someone else's boomerang.
      state.events.push({ kind: 'reflect', x: pr.x, y: pr.y, attacker: p.id, target: pr.owner, damage: 0, angle: 0 })
      if (projectileDef(state, pr, defs).boomerang) { dropHat(state, pr); break }
      pr.owner = p.id
      pr.facing = p.facing
      pr.vx = p.facing * fmul(Math.abs(pr.vx), r.speedMul) + 0
      pr.dmgScale = fmul(pr.dmgScale, r.damageMul)
      pr.reflected++
      break
    }
  }
}

// Resource timers (step calls this every frame for every player not dead, even while respawning or
// frozen): the token budget's rolling refresh (and the cooldown that ends with it) and armor regen.
export function tickResources(p: PlayerState, def: CharacterDef): void {
  const tk = def.stats.tokens
  if (tk) {
    if (p.tokenCooldown > 0) p.tokenCooldown--
    if (--p.tokenRefresh <= 0) { p.tokens = tk.max; p.tokenCooldown = 0; p.tokenRefresh = tk.refresh } // rolling refresh
  }
  const ar = def.stats.armor
  if (ar) {
    if (p.armorWait < ar.regenDelay) p.armorWait++
    if (p.armorWait >= ar.regenDelay) p.armorHp = Math.min(ar.max, p.armorHp + ar.regenRate)
  }
}

// Per-frame countdowns (step calls this once per player per frame).
// shieldHit: the player's shield was hit this frame, so its fresh shield stun is not counted yet
// (shield stun s then blocks exactly the next s unfrozen frames).
export function tickTimers(p: PlayerState, shieldHit = false): void {
  if (p.shieldstun > 0 && !shieldHit) p.shieldstun--
  if (p.hitstun > 0) {
    p.hitstun--
    if (p.hitstun === 0 && p.status === 'hitstun') {
      p.status = p.grounded ? 'idle' : 'fall'
      p.statusFrame = 0
    }
  }
  if (p.buried > 0) {
    p.buried--
    if (p.buried === 0 && p.status === 'buried') { p.status = 'idle'; p.statusFrame = 0 }
  }
  if (p.invuln > 0) p.invuln--
  if (p.ledgeCooldown > 0) p.ledgeCooldown--
  if (p.respawn > 0) {
    p.respawn--
    if (p.respawn === 0) p.invuln = RESPAWN_INVULN
  }
}

function outsideBlast(p: PlayerState, stage: Stage): boolean {
  const b = stage.blast
  return p.x < b.left || p.x > b.right || p.y < b.top || p.y > b.bottom
}

// KOs players whose feet are outside the blast zone, then decides the match.
// A KO'd player with stocks left is parked at its own spawn point
// (stage.spawns[id % stage.spawns.length]) with zero velocity, facing the centre, for RESPAWN_FRAMES
// frames counting the KO frame (see RESPAWN_FRAMES; step must not move a player while respawn > 0),
// then is invulnerable on its first RESPAWN_INVULN frames back. With no stocks left
// the status becomes 'dead'. Players waiting to respawn still count as alive. Every projectile
// owned by a player KO'd this frame is removed, so it can never hit after its owner's KO.
export function checkKOs(state: GameState, stage: Stage): void {
  for (const p of state.players) {
    if (outOfPlay(p) || !outsideBlast(p, stage)) continue
    state.events.push({ kind: 'ko', x: p.x, y: p.y, attacker: -1, target: p.id, damage: 0, angle: 0 })
    state.projectiles = state.projectiles.filter(pr => pr.owner !== p.id)
    freeLock(state, p)
    koItems(state, p) // held item gone, hat back
    p.buried = 0
    if (!state.training) p.stocks-- // training: KOs are free
    p.percent = 0
    p.vx = 0
    p.vy = 0
    p.hitstun = 0
    p.hitlag = 0
    p.shieldstun = 0
    p.lag = 0
    p.invuln = 0
    p.moveId = null
    p.hitIds = []
    p.upSpecialUsed = 0
    p.airStallUsed = 0
    p.stallLeft = 0
    p.storedCharge = 0
    p.bufIn = null; p.bufPrev = null; p.bufAge = 0
    p.statusFrame = 0
    p.grounded = false
    p.onPlatform = -1
    if (p.stocks > 0) {
      const sp = stage.spawns[p.id % stage.spawns.length]
      p.x = sp.x
      p.y = sp.y
      p.facing = sp.x < 0 ? 1 : -1 // face the stage centre, as createGame does
      p.jumpsLeft = 0
      p.status = 'fall'
      p.respawn = RESPAWN_FRAMES
    } else {
      p.status = 'dead'
    }
  }
  if (state.over || state.training) return // training never ends
  const alive = state.players.filter(p => p.status !== 'dead')
  if (alive.length <= 1) {
    state.over = true
    state.winner = alive.length === 1 ? alive[0].id : -1
  }
}
