import { CHARACTERS, type CharacterDef } from '../characters'
import { createRng } from './rng'
import { MAIN_STAGE } from './stage'
import type { GameState, LastHit, PlayerState, Projectile, SimEvent } from './types'

export function createGame(charIds: string[], stocks: number, seed: number,
  opts: { training?: boolean; defs?: Record<string, CharacterDef> } = {}): GameState {
  const defs = opts.defs ?? CHARACTERS
  if (charIds.length < 2 || charIds.length > 4) throw new Error(`createGame needs 2 to 4 players, got ${charIds.length}`)
  const spawns = MAIN_STAGE.spawns
  const players: PlayerState[] = charIds.map((charId, i) => {
    const def = defs[charId]
    if (!def) throw new Error(`createGame: unknown character ${charId}`)
    const sp = spawns[i]
    return {
      id: i, charId, x: sp.x, y: sp.y, vx: 0, vy: 0,
      facing: sp.x < 0 ? 1 : -1, grounded: false, onPlatform: -1, jumpsLeft: 0,
      status: 'fall', statusFrame: 0, moveId: null,
      percent: 0, stocks, hitstun: 0, shield: def.stats.shieldMax, invuln: 0, respawn: 0, hitIds: [], ledgeCooldown: 0, upSpecialUsed: 0, armorDmg: 0, charge: 0, hitlag: 0, airStallUsed: 0, stallLeft: 0, storedCharge: 0, thrustAngle: 0, shieldstun: 0, lag: 0,
    }
  })
  return { frame: 0, rng: createRng(seed), players, winner: null, over: false, projectiles: [], training: opts.training ?? false, lastHit: null, events: [] }
}

// Training: puts every player but P1 back as createGame would make it (same characters and stocks),
// and clears projectiles and lastHit. Pure: P1, frame, rng and training carry over unchanged.
export function resetDummy(s: GameState, defs: Record<string, CharacterDef> = CHARACTERS): GameState {
  const r = cloneState(s)
  const fresh = createGame(s.players.map(p => p.charId), s.players[0].stocks, 0, { training: s.training, defs })
  r.players = r.players.map((p, i) => (i === 0 ? p : fresh.players[i]))
  r.projectiles = []
  r.lastHit = null
  return r
}

// State is plain data, so a JSON round trip is a correct deep copy.
export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}

type Mix = (n: number) => void
type MixStr = (v: string | null) => void

// One mixer per PlayerState field, in hash order. The mapped type makes this exhaustive:
// adding a field to PlayerState without a mixer here is a compile error.
const PLAYER_MIXERS: { [K in keyof PlayerState]-?: (v: PlayerState[K], mix: Mix, mixStr: MixStr) => void } = {
  id: (v, mix) => mix(v),
  charId: (v, _, mixStr) => mixStr(v),
  x: (v, mix) => mix(v),
  y: (v, mix) => mix(v),
  vx: (v, mix) => mix(v),
  vy: (v, mix) => mix(v),
  facing: (v, mix) => mix(v),
  grounded: (v, mix) => mix(v ? 1 : 0),
  onPlatform: (v, mix) => mix(v),
  jumpsLeft: (v, mix) => mix(v),
  status: (v, _, mixStr) => mixStr(v),
  statusFrame: (v, mix) => mix(v),
  moveId: (v, _, mixStr) => mixStr(v),
  percent: (v, mix) => mix(v),
  stocks: (v, mix) => mix(v),
  hitstun: (v, mix) => mix(v),
  shield: (v, mix) => mix(v),
  invuln: (v, mix) => mix(v),
  respawn: (v, mix) => mix(v),
  hitIds: (v, mix) => { mix(v.length); for (const id of v) mix(id) },
  ledgeCooldown: (v, mix) => mix(v),
  upSpecialUsed: (v, mix) => mix(v),
  armorDmg: (v, mix) => mix(v),
  charge: (v, mix) => mix(v),
  hitlag: (v, mix) => mix(v),
  shieldstun: (v, mix) => mix(v),
  lag: (v, mix) => mix(v),
  airStallUsed: (v, mix) => mix(v),
  stallLeft: (v, mix) => mix(v),
  storedCharge: (v, mix) => mix(v),
  thrustAngle: (v, mix) => mix(v),
}
const PLAYER_KEYS = Object.keys(PLAYER_MIXERS) as (keyof PlayerState)[]

const PROJECTILE_MIXERS: { [K in keyof Projectile]-?: (v: Projectile[K], mix: Mix, mixStr: MixStr) => void } = {
  owner: (v, mix) => mix(v),
  charId: (v, mix, mixStr) => mixStr(v),
  kind: (v, mix) => mix(v),
  x: (v, mix) => mix(v),
  y: (v, mix) => mix(v),
  vx: (v, mix) => mix(v),
  vy: (v, mix) => mix(v),
  facing: (v, mix) => mix(v),
  life: (v, mix) => mix(v),
  dmgScale: (v, mix) => mix(v),
  reflected: (v, mix) => mix(v),
  power: (v, mix) => mix(v),
  age: (v, mix) => mix(v),
}
const PROJECTILE_KEYS = Object.keys(PROJECTILE_MIXERS) as (keyof Projectile)[]

const LAST_HIT_MIXERS: { [K in keyof LastHit]-?: (v: LastHit[K], mix: Mix, mixStr: MixStr) => void } = {
  attacker: (v, mix) => mix(v),
  target: (v, mix) => mix(v),
  move: (v, _, mixStr) => mixStr(v),
  damage: (v, mix) => mix(v),
}
const LAST_HIT_KEYS = Object.keys(LAST_HIT_MIXERS) as (keyof LastHit)[]

const EVENT_MIXERS: { [K in keyof SimEvent]-?: (v: SimEvent[K], mix: Mix, mixStr: MixStr) => void } = {
  kind: (v, _, mixStr) => mixStr(v),
  x: (v, mix) => mix(v),
  y: (v, mix) => mix(v),
  attacker: (v, mix) => mix(v),
  target: (v, mix) => mix(v),
  damage: (v, mix) => mix(v),
  angle: (v, mix) => mix(v),
}
const EVENT_KEYS = Object.keys(EVENT_MIXERS) as (keyof SimEvent)[]

// Same guard for GameState: a new top-level field without a mixer is a compile error.
const GAME_MIXERS: { [K in keyof GameState]-?: (v: GameState[K], mix: Mix, mixStr: MixStr) => void } = {
  frame: (v, mix) => mix(v),
  rng: (v, mix) => mix(v.s),
  winner: (v, mix) => mix(v === null ? -2 : v),
  over: (v, mix) => mix(v ? 1 : 0),
  players: (v, mix, mixStr) => {
    mix(v.length)
    for (const p of v) for (const k of PLAYER_KEYS) (PLAYER_MIXERS[k] as (v: unknown, mix: Mix, mixStr: MixStr) => void)(p[k], mix, mixStr)
  },
  projectiles: (v, mix, mixStr) => {
    mix(v.length)
    for (const pr of v) for (const k of PROJECTILE_KEYS) PROJECTILE_MIXERS[k](pr[k] as never, mix, mixStr)
  },
  training: (v, mix) => mix(v ? 1 : 0),
  lastHit: (v, mix, mixStr) => {
    if (v === null) { mix(-1); return }
    for (const k of LAST_HIT_KEYS) LAST_HIT_MIXERS[k](v[k] as never, mix, mixStr)
  },
  events: (v, mix, mixStr) => {
    mix(v.length)
    for (const e of v) for (const k of EVENT_KEYS) EVENT_MIXERS[k](e[k] as never, mix, mixStr)
  },
}
const GAME_KEYS = Object.keys(GAME_MIXERS) as (keyof GameState)[]

// FNV-1a style 32-bit hash over every sim field in a fixed order.
export function checksum(s: GameState): number {
  let h = 0x811c9dc5
  const mix: Mix = (n) => {
    h = Math.imul(h ^ (n | 0), 0x01000193)
    h = Math.imul(h ^ (Math.floor(n / 4294967296) | 0), 0x01000193)
  }
  const mixStr: MixStr = (v) => {
    if (v === null) { mix(-1); return }
    mix(v.length)
    for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i))
  }
  for (const k of GAME_KEYS) (GAME_MIXERS[k] as (v: unknown, mix: Mix, mixStr: MixStr) => void)(s[k], mix, mixStr)
  return h >>> 0
}
