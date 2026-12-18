import type { CharacterDef } from '../../characters'
import { toPx } from '../../sim/fixed'
import type { PlayerState } from '../../sim/types'

export type Joint = 'pelvis' | 'spine' | 'chest' | 'neck' | 'head' | 'shoulderL' | 'elbowL' | 'handL' | 'shoulderR' | 'elbowR' | 'handR' | 'hipL' | 'kneeL' | 'footL' | 'hipR' | 'kneeR' | 'footR' | 'lid'
export type Pose = Partial<Record<Joint, [number, number, number]>> // Euler radians

export const JOINTS: Joint[] = ['pelvis', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR', 'hipL', 'kneeL', 'footL', 'hipR', 'kneeR', 'footR', 'lid']

// Joint angles are z rotations in the side plane, model facing +x (ekansh3d.ts): a limb hanging down at 0
// swings forward with +z (pi/2 points forward, pi up, -pi/2 back); a knee bends back with -z, an elbow
// forward with +z; the spine leans forward with -z. The laptop sits in handR and points along the
// forearm, so shoulderR + elbowR + handR is the laptop's direction. lid is its hinge (-z opens it).
type Z = Partial<Record<Joint, number>>
const z = (o: Z): Pose => Object.fromEntries(Object.entries(o).map(([j, v]) => [j, [0, 0, v]])) as Pose

const LID_OPEN = -1.55
export const REST: Pose = withRestOf(z({}), z({
  shoulderR: 0.4, elbowR: 1.2, shoulderL: 0.55, elbowL: 1.0, hipL: 0.05, hipR: -0.05, kneeL: -0.05, kneeR: -0.05, lid: LID_OPEN,
}))

function withRestOf(base: Pose, p: Pose): Pose {
  const out: Pose = {}
  for (const j of JOINTS) out[j] = [...(p[j] ?? base[j] ?? [0, 0, 0])] as [number, number, number]
  return out
}

// A partial pose completed with the rest pose (every joint present).
export function withRest(p: Pose): Pose { return withRestOf(REST, p) }

const crouch: Z = { hipL: 0.9, hipR: 0.7, kneeL: -1.5, kneeR: -1.3, spine: -0.25 }
const lunge: Z = { hipR: 0.7, kneeR: -0.5, hipL: -0.5, kneeL: -0.3 }
const tuck: Z = { hipL: 1.1, hipR: 0.9, kneeL: -1.6, kneeR: -1.4 }
const both = (s: number, e: number, h = 0): Z => ({ shoulderR: s, elbowR: e, handR: h, shoulderL: s - 0.1, elbowL: e + 0.1 })

// Per move: anticipation (held through startup), strike (snapped to on the first active frame) and an
// optional sweep that the active window travels to linearly (moves whose hitboxes travel along an arc).
export interface MovePose { anticipation: Pose; strike: Pose; sweep?: Pose }
const mv = (a: Z, s: Z, w?: Z): MovePose => ({ anticipation: z(a), strike: z(s), ...(w ? { sweep: z(w) } : {}) })

export const MOVE_POSES: Record<string, MovePose> = {
  // Jabs: laptop edge forward, back across, then a two-handed strike.
  jab: mv({ shoulderR: 0.1, elbowR: 1.8, spine: 0.12 }, { shoulderR: 1.5, elbowR: 0.1, spine: -0.15, hipR: 0.2 }),
  jab2: mv({ shoulderR: 1.4, elbowR: 0.3, spine: -0.1 }, { shoulderR: 0.9, elbowR: 1.7, spine: 0.1, chest: 0.15 }),
  jab3: mv({ ...both(0.1, 2.0), spine: 0.25 }, { ...both(1.6, 0), spine: -0.25, ...lunge }),
  // Forward tilt: a straight two-handed thrust (binary pulse forward).
  ftilt: mv({ ...both(0, 1.9), spine: 0.15 }, { ...both(1.55, 0), spine: -0.2, ...lunge }),
  // Up tilt: from the chest, the laptop swings up in front and on over the head.
  utilt: mv({ ...both(0.3, 0.8), ...crouch, spine: 0 }, { ...both(2.2, 0.4), spine: 0.1 }, { ...both(3.3, 0.2), spine: 0.25, head: 0.2 }),
  // Down tilt: crouched, the laptop low and level, venting along the floor.
  dtilt: mv({ ...both(0.3, 0.7), ...crouch }, { ...both(1.25, 0.05, 0.15), ...crouch, spine: -0.5 }),
  dashattack: mv({ ...both(0.4, 1.2), spine: -0.3 }, { ...both(1.4, 0.1), spine: -0.5, hipR: 0.9, kneeR: -0.4, hipL: -0.7, kneeL: -0.6 }),
  // Forward smash: laptop wound back to the hip, then thrust out chest-high, vents forward.
  fsmash: mv({ ...both(-0.35, 1.7), spine: 0.3, chest: 0.15, hipL: 0.3, hipR: -0.3, kneeL: -0.4 },
    { ...both(1.55, 0), spine: -0.25, ...lunge, lid: -2.3 }),
  // Up smash: the laptop sweeps an even overhead arc from in front (15 deg) to behind (165 deg).
  usmash: mv({ ...both(0.3, 1.0), ...crouch }, { ...both(1.85, 0), spine: 0.05 }, { ...both(4.4, 0), spine: 0.3, head: 0.35 }),
  // Down smash: laptop raised, slammed low in front, then swept low behind.
  dsmash: mv({ ...both(2.8, 0.3), ...crouch, spine: 0.1 }, { ...both(1.1, 0), ...crouch, spine: -0.4 }, { ...both(-1.2, 0), ...crouch, spine: -0.1 }),
  // Neutral air: the laptop waved through a full circle (front, overhead, behind, under).
  nair: mv({ ...both(0.6, 1.2), ...tuck }, { ...both(1.6, 0), ...tuck }, { ...both(1.6 + 2 * Math.PI, 0), ...tuck }),
  fair: mv({ ...both(0.2, 1.8), spine: 0.2 }, { ...both(1.6, 0), spine: -0.2, hipR: 0.6, kneeR: -0.8 }),
  // Back air: twists and swings the laptop out behind at head height.
  bair: mv({ ...both(1.2, 1.4), head: -0.2 }, { shoulderR: -1.8, elbowR: 0, shoulderL: -1.4, elbowL: 0.4, chest: 0.2, spine: 0.15, hipL: -0.8, hipR: 0.3 }),
  // Up air: the laptop held straight overhead, venting up.
  uair: mv({ ...both(0.4, 1.4), ...tuck }, { ...both(Math.PI, 0), spine: 0.1, head: 0.25, hipL: 0.15, hipR: -0.1, kneeL: -0.3, kneeR: -0.5, lid: -2.4 }),
  // Down air: laptop raised, then thrust straight down between the legs.
  dair: mv({ ...both(2.6, 0.6), ...tuck }, { ...both(0.05, 0), hipL: 0.7, hipR: -0.6, kneeL: -0.5, kneeR: -0.5, head: -0.3 }),
  // Compile Blast: laptop held open in both hands while compiling, then pushed forward to fire.
  nspecial: mv({ ...both(0.9, 0.9), hipL: 0.35, hipR: 0.15, kneeL: -0.6, kneeR: -0.4, lid: -2.5, head: -0.15 }, { ...both(1.5, 0.1), spine: -0.15 }),
  nspecialFire: mv({ ...both(0.9, 0.9), lid: -2.5 }, { ...both(1.55, 0), spine: -0.2, ...lunge }),
  // Packet Missile: typing, then the laptop thrust forward; the smash input lunges harder.
  sspecial: mv({ ...both(0.4, 1.6), head: -0.25 }, { ...both(1.5, 0.1), spine: -0.1 }),
  sspecialSmash: mv({ ...both(-0.2, 1.7), spine: 0.2 }, { ...both(1.6, 0), spine: -0.35, ...lunge }),
  // Overclock Thruster: the laptop pointed down under him as a jet.
  uspecial: mv({ ...both(0.8, 1.2), ...crouch }, { ...both(0.05, 0), hipL: 0.1, hipR: -0.1, kneeL: -0.2, kneeR: -0.3, head: 0.15 }),
  // Firewall Reflector: the laptop opened flat and held out in front as a barrier.
  dspecial: mv({ ...both(0.5, 1.5) }, { ...both(1.5, 0.2, 0.3), spine: 0.05, lid: -3.0 }),
}

// Status poses (no move running).
const STATUS: Record<string, Z> = {
  jumpsquat: { ...crouch, spine: -0.3 },
  jump: { hipR: 1.0, kneeR: -1.3, hipL: -0.15, kneeL: -0.4, shoulderL: 0.9, elbowL: 1.0 },
  fall: { hipL: 0.3, kneeL: -0.6, hipR: -0.2, kneeR: -0.2, shoulderL: 1.4, elbowL: 0.6, head: -0.1 },
  freefall: { spine: 0.25, shoulderR: 2.6, elbowR: 0.5, shoulderL: 2.4, elbowL: 0.6, hipL: 0.2, kneeL: -0.5, hipR: -0.1, kneeR: -0.3, head: 0.4, lid: -0.4 },
  landing: { hipL: 0.6, hipR: 0.45, kneeL: -1.0, kneeR: -0.85, spine: -0.2 },
  shield: { ...both(1.5, 1.3), spine: -0.15, head: -0.2, hipL: 0.3, kneeL: -0.4 },
  dodge: { ...crouch, spine: -0.6, ...both(0.6, 1.6), head: -0.3 },
  ledge: { shoulderR: 3.0, elbowR: 0.1, shoulderL: 3.0, elbowL: 0.1, hipL: 0.1, hipR: -0.1, head: 0.2, lid: -0.5 },
  hitstun: { spine: -0.55, head: 0.15, ...both(1.3, 1.8), hipL: 1.0, hipR: 1.2, kneeL: -1.4, kneeR: -1.6 },
  tumble: { spine: 0.35, head: 0.5, shoulderR: 2.4, elbowR: 0.4, shoulderL: -2.2, elbowL: 0.5, hipL: 0.6, kneeL: -0.3, hipR: -0.5, kneeR: -0.8 },
}

const lerp = (a: Pose, b: Pose, k: number): Pose => {
  const out: Pose = {}
  for (const j of JOINTS) out[j] = a[j]!.map((v, i) => v + (b[j]![i] - v) * k) as [number, number, number]
  return out
}
const add = (p: Pose, d: Z): Pose => {
  const out = withRestOf(REST, p)
  for (const [j, v] of Object.entries(d) as [Joint, number][]) out[j]![2] += v
  return out
}
const CHARGE_SHAKE = 0.026 // 1.5 degrees per joint, alternating each charge frame
const TUMBLE_HITSTUN = 30

// The body pose for a player (pure: same state and t, same pose). t (seconds) only drives idle breathing
// and tumble spin; statusFrame does not advance outside moves. Every joint is present in the result.
export function poseFor(p: PlayerState, def: CharacterDef, t = 0): Pose {
  if (p.status === 'attack' && p.moveId) {
    const m = def.moves[p.moveId], mp = MOVE_POSES[p.moveId]
    if (!m || !mp) return withRest({})
    const ant = withRest(mp.anticipation), strike = withRest(mp.strike)
    const cs = m.chargeSpecial
    const charging = (m.chargeFrame === p.statusFrame && p.charge > 0) || (cs !== undefined && p.statusFrame >= cs.enter)
    if (charging) {
      const sign = (p.charge + p.storedCharge) % 2 === 0 ? 1 : -1
      return Object.fromEntries(JOINTS.map(j => [j, ant[j]!.map(v => v + sign * CHARGE_SHAKE)])) as Pose
    }
    if (p.statusFrame < m.startup) return ant
    const last = m.startup + m.active - 1
    const end = mp.sweep ? withRest(mp.sweep) : strike
    if (p.statusFrame <= last) {
      if (!mp.sweep || p.statusFrame === m.startup) {
        // Overclock Thruster: the body leans along the steered thrust (90 = straight up).
        return p.moveId === 'uspecial' ? add(strike, { pelvis: -((90 - p.thrustAngle) * Math.PI) / 180 }) : strike
      }
      return lerp(strike, end, (p.statusFrame - m.startup) / Math.max(1, last - m.startup))
    }
    const k = Math.min(1, (p.statusFrame - last) / Math.max(1, m.endlag))
    return lerp(end, REST, 1 - (1 - k) ** 3) // ease-out cubic back to rest over the endlag only
  }
  switch (p.status) {
    case 'run': {
      const ph = toPx(p.x) * 0.16 // stride follows ground travel
      const s = Math.sin(ph)
      return add(REST, { spine: -0.22, hipL: 0.75 * s, hipR: -0.75 * s, kneeL: -0.5 - 0.5 * Math.max(0, -s), kneeR: -0.5 - 0.5 * Math.max(0, s), shoulderL: 0.25 * s })
    }
    case 'hitstun':
      if (p.hitstun > TUMBLE_HITSTUN) return add(withRest(z(STATUS.tumble)), { pelvis: t * 9 })
      return withRest(z(STATUS.hitstun))
    case 'idle': {
      const b = Math.sin(t * 2.4)
      return add(REST, { spine: 0.02 * b, chest: 0.025 * b, neck: -0.02 * b, shoulderL: 0.03 * b, shoulderR: 0.03 * b })
    }
    default: {
      const st = STATUS[p.status]
      return st ? withRest(z(st)) : withRest({})
    }
  }
}

// Hitlag micro-shake (world units): 0 without hitlag, else +-(1 + hitlag * 0.25) alternating by frame parity.
export function hitlagShake(p: PlayerState, frame: number): { x: number; y: number } {
  if (p.hitlag === 0) return { x: 0, y: 0 }
  const a = (1 + p.hitlag * 0.25) * (frame % 2 === 0 ? 1 : -1)
  return { x: a, y: -a * 0.4 }
}
