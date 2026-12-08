import { CHARACTERS } from '../characters'
import { createRng } from './rng'
import { MAIN_STAGE } from './stage'
import type { GameState, PlayerState } from './types'

export function createGame(charIds: string[], stocks: number, seed: number): GameState {
  if (charIds.length < 2 || charIds.length > 4) throw new Error(`createGame needs 2 to 4 players, got ${charIds.length}`)
  const spawns = MAIN_STAGE.spawns
  const players: PlayerState[] = charIds.map((charId, i) => {
    const def = CHARACTERS[charId]
    if (!def) throw new Error(`createGame: unknown character ${charId}`)
    const sp = spawns[i]
    return {
      id: i, charId, x: sp.x, y: sp.y, vx: 0, vy: 0,
      facing: sp.x < 0 ? 1 : -1, grounded: false, onPlatform: -1, jumpsLeft: 0,
      status: 'fall', statusFrame: 0, moveId: null,
      percent: 0, stocks, hitstun: 0, shield: def.stats.shieldMax, invuln: 0, respawn: 0, hitIds: [], ledgeCooldown: 0,
    }
  })
  return { frame: 0, rng: createRng(seed), players, winner: null, over: false }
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
}
const PLAYER_KEYS = Object.keys(PLAYER_MIXERS) as (keyof PlayerState)[]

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
  mix(s.frame)
  mix(s.rng.s)
  mix(s.winner === null ? -2 : s.winner)
  mix(s.over ? 1 : 0)
  mix(s.players.length)
  for (const p of s.players) {
    for (const k of PLAYER_KEYS) (PLAYER_MIXERS[k] as (v: unknown, mix: Mix, mixStr: MixStr) => void)(p[k], mix, mixStr)
  }
  return h >>> 0
}
