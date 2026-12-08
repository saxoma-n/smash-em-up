// Character definitions are plain data. All stats are fixed-point (256 = 1 px), per frame,
// except maxJumps (a count) and weight (unitless, 100 = mid-weight).
export interface CharStats {
  runSpeed: number // max ground speed
  airSpeed: number // max air drift speed
  airAccel: number // air drift accel per frame (also the air deceleration with a neutral stick)
  groundAccel: number // run accel per frame
  friction: number // ground deceleration per frame with a neutral stick
  gravity: number // added to vy each airborne frame
  fallSpeed: number // max downward vy
  jumpVel: number // ground jump speed (applied upward)
  doubleJumpVel: number // air jump speed (applied upward)
  maxJumps: number // ground jump + air jumps
  weight: number
  width: number
  height: number
}

// Placeholder; the real move data shape arrives with the attack system.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MoveDef {}

export interface CharacterDef {
  id: string
  name: string
  color: string
  stats: CharStats
  moves: Record<string, MoveDef>
}
