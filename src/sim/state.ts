import { createRng } from './rng'
import { BATTLEFIELD } from './stage'
import type { GameState, PlayerState } from './types'

export function createGame(charIds: string[], stocks: number, seed: number): GameState {
  if (charIds.length < 2 || charIds.length > 4) throw new Error(`createGame needs 2 to 4 players, got ${charIds.length}`)
  const spawns = BATTLEFIELD.spawns
  const players: PlayerState[] = charIds.map((charId, i) => {
    const sp = spawns[i]
    return {
      id: i, charId, x: sp.x, y: sp.y, vx: 0, vy: 0,
      facing: sp.x < 0 ? 1 : -1, grounded: false, onPlatform: -1, jumpsLeft: 0,
      status: 'fall', statusFrame: 0, moveId: null,
      percent: 0, stocks, hitstun: 0, shield: 0, invuln: 0, respawn: 0, hitIds: [],
    }
  })
  return { frame: 0, rng: createRng(seed), players, winner: null, over: false }
}

// State is plain data, so a JSON round trip is a correct deep copy.
export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}

// FNV-1a style 32-bit hash over every sim field in a fixed order.
export function checksum(s: GameState): number {
  let h = 0x811c9dc5
  const mix = (n: number) => {
    h = Math.imul(h ^ (n | 0), 0x01000193)
    h = Math.imul(h ^ (Math.floor(n / 4294967296) | 0), 0x01000193)
  }
  const mixStr = (v: string | null) => {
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
    mix(p.id); mixStr(p.charId)
    mix(p.x); mix(p.y); mix(p.vx); mix(p.vy)
    mix(p.facing); mix(p.grounded ? 1 : 0); mix(p.onPlatform); mix(p.jumpsLeft)
    mixStr(p.status); mix(p.statusFrame); mixStr(p.moveId)
    mix(p.percent); mix(p.stocks); mix(p.hitstun); mix(p.shield); mix(p.invuln); mix(p.respawn)
    mix(p.hitIds.length)
    for (const id of p.hitIds) mix(id)
  }
  return h >>> 0
}
