import type { Rng } from './rng'

// Input buttons packed into a bitfield.
// C_* are the right stick (smash on the ground, aerial in the air), read as four digital directions.
export const BTN = {
  LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, JUMP: 16, ATTACK: 32, SPECIAL: 64, SHIELD: 128,
  C_LEFT: 256, C_RIGHT: 512, C_UP: 1024, C_DOWN: 2048,
} as const

// Stick values are -127..127, 0 = neutral.
export interface FrameInput { buttons: number; sx: number; sy: number }
export const NEUTRAL: FrameInput = Object.freeze({ buttons: 0, sx: 0, sy: 0 })

export type Status = 'idle' | 'run' | 'jump' | 'fall' | 'attack' | 'hitstun' | 'shield' | 'dodge' | 'ledge' | 'dead' | 'jumpsquat' | 'landing' | 'freefall'

// All positions and velocities are fixed-point (256 units = 1 px). Plain data only.
export interface PlayerState {
  id: number
  charId: string
  x: number
  y: number
  vx: number
  vy: number
  facing: 1 | -1
  grounded: boolean
  onPlatform: number // platform id, -1 when airborne
  jumpsLeft: number
  status: Status
  statusFrame: number
  moveId: string | null
  percent: number // tenths of a percent (123 = 12.3%)
  stocks: number
  hitstun: number
  shield: number
  invuln: number
  respawn: number
  hitIds: number[] // hitKey(target, group) of hits already landed by the current move use
  ledgeCooldown: number // frames left before this player may grab a ledge again
  upSpecialUsed: number // 1 after starting uspecial, until landing, ledge grab or respawn (once per airtime)
  armorDmg: number // damage absorbed by armor during the current move use (reset by startMove)
  charge: number // frames the current move was charged (smashes; 0 otherwise, reset by startMove)
  hitlag: number // frames left frozen by a hit (step skips the player and its timers while > 0)
  shieldstun: number // frames left stuck in shield after a shield hit (no drop, dodge, jump or attack)
  lag: number // 'landing': lag frames left; 'freefall': the landing lag it will land into
  airStallUsed: number // 1 once a move's air stall was used this airtime (reset on landing, ledge, KO)
  stallLeft: number // air-stall frames left (vy held at 0, no gravity)
  thrustAngle: number // current thrust angle (MoveDef.thrust), degrees, facing-relative
  storedCharge: number // stored-charge special frames (MoveDef.chargeSpecial); kept until fired or KO'd
}

// A projectile in flight. x/y is the box centre (fixed-point); kind indexes CharacterDef.projectiles
// of charId (the shooter), which holds its size, gravity and hit stats.
export interface Projectile {
  owner: number // player id (changes when reflected)
  charId: string // the character whose projectiles[kind] defines it (set at spawn, never changes)
  kind: number
  x: number
  y: number
  vx: number
  vy: number
  facing: 1 | -1 // launch direction of its hits
  life: number // frames left; removed at 0
  dmgScale: number // FP damage multiplier (256 at spawn; reflectors multiply it)
  reflected: number // times reflected
  power: number // FP 0..256: charge, lerps ProjectileDef base -> full (sim/projectiles.ts projectileStats)
  age: number // frames flown (incremented each frame it moves, before hits are checked)
}

// What happened this frame, for the renderer (sparks, smoke, pillars, shakes) and later audio.
// x/y are fixed-point world coordinates (y down); angle is the launch angle in degrees 0..359 with
// facing applied; attacker -1 and damage 0 where the kind has none.
export type SimEventKind = 'hit' | 'shield' | 'reflect' | 'ko' | 'chargeFull'
export interface SimEvent { kind: SimEventKind; x: number; y: number; attacker: number; target: number; damage: number; angle: number }

export interface GameState {
  frame: number
  rng: Rng
  players: PlayerState[]
  winner: number | null // -1 = draw
  over: boolean
  projectiles: Projectile[] // in spawn order
  training: boolean // training mode: KOs cost no stock and the match never ends
  lastHit: LastHit | null // the latest unshielded hit applied (training HUD readout)
  events: SimEvent[] // this frame's events in emission order; step clears them at the start of a frame
}

// One applied hit. move is the attacker's moveId, or ProjectileDef.move for a projectile hit.
export interface LastHit { attacker: number; target: number; move: string; damage: number } // damage in tenths
