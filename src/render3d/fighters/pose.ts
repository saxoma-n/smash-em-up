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

// Prem: the cursor stylus rides in handR along the forearm (as the laptop does), so shoulderR + elbowR +
// handR is the blade's direction. The left hand is the one he casts from (neutral special, drain).
const fwd = (s: number, e = 0): Z => ({ shoulderR: s, elbowR: e })
const castL: Z = { shoulderL: 1.55, elbowL: 0.05 }
const premNspecialFire = (lean: number): MovePose => mv({ ...castL, shoulderL: 1.2, elbowL: 0.9, ...fwd(-0.3, 1.4), head: -0.1 },
  { ...castL, ...fwd(-0.5, 0.8), spine: -lean, ...(lean > 0.2 ? lunge : {}) })
export const PREM_POSES: Record<string, MovePose> = {
  // Jabs: a poke, a backhand slash, then a point-blank burst from both hands.
  jab: mv({ ...fwd(0.3, 1.7), spine: 0.1 }, { ...fwd(1.5, 0.05), spine: -0.12, hipR: 0.2 }),
  jab2: mv({ ...fwd(1.5, 0.1) }, { ...fwd(0.7, 1.9), chest: 0.2, spine: 0.1 }),
  jab3: mv({ ...fwd(0.1, 2.0), shoulderL: 0.2, elbowL: 1.8, spine: 0.2 }, { ...fwd(1.55, 0), ...castL, spine: -0.25, ...lunge }),
  // Rapid jab: a stream of stabs (the sweep jitters the blade up and down the target), then a lunging pulse.
  jabRapid: mv({ ...fwd(0.5, 1.4) }, { ...fwd(1.3, 0.1), spine: -0.1 }, { ...fwd(1.8, 0.1), spine: -0.15 }),
  jabRapidEnd: mv({ ...fwd(0.2, 1.8), spine: 0.15 }, { ...fwd(1.6, 0), spine: -0.25, ...lunge }),
  // Forward tilt: a crisp horizontal slash at chest height.
  ftilt: mv({ ...fwd(-0.4, 1.3), spine: 0.15, chest: 0.15 }, { ...fwd(1.55, 0), spine: -0.2, ...lunge }),
  // Up tilt: a tight overhead crescent, front to back.
  utilt: mv({ ...fwd(0.6, 1.0), ...crouch, spine: 0 }, { ...fwd(2.0, 0.1), spine: 0.1 }, { ...fwd(4.2, 0.1), spine: 0.25, head: 0.25 }),
  dtilt: mv({ ...fwd(0.4, 1.2), ...crouch }, { ...fwd(1.35, 0), ...crouch, spine: -0.55 }),
  dashattack: mv({ ...fwd(0.2, 1.6), spine: -0.2 }, { ...fwd(1.55, 0), spine: -0.5, hipR: 0.9, kneeR: -0.4, hipL: -0.7, kneeL: -0.6, shoulderL: -0.8 }),
  // Forward smash: blade wound behind the hip, then a full-length lunge.
  fsmash: mv({ ...fwd(-1.1, 0.8), spine: 0.3, chest: 0.2, shoulderL: 0.9, elbowL: 0.6, hipL: 0.3, hipR: -0.3, kneeL: -0.4 },
    { ...fwd(1.6, 0), spine: -0.3, ...lunge, shoulderL: -0.9 }),
  // Up smash: a scoop beside the chest that carries straight up overhead.
  usmash: mv({ ...fwd(0.2, 1.4), ...crouch }, { ...fwd(1.2, 0.3), spine: 0 }, { ...fwd(3.1, 0), spine: 0.15, head: 0.35, shoulderL: -0.6 }),
  // Down smash: blade raised, slammed into the floor in front.
  dsmash: mv({ ...fwd(2.9, 0.3), ...crouch, spine: 0.15 }, { ...fwd(0.95, 0), ...crouch, spine: -0.55 }),
  // Neutral air: front hit, then over the top to the back hit.
  nair: mv({ ...fwd(0.6, 1.2), ...tuck }, { ...fwd(1.6, 0), ...tuck }, { ...fwd(4.7, 0), ...tuck, chest: 0.2 }),
  // Forward air: a vertical arc from below to above in front.
  fair: mv({ ...fwd(-0.2, 1.4), ...tuck }, { ...fwd(0.4, 0), spine: -0.25, hipR: 0.6, kneeR: -0.8 }, { ...fwd(2.6, 0), spine: 0.1, hipR: 0.4, kneeR: -0.6 }),
  // Back air: the blade thrust straight back at torso height.
  bair: mv({ ...fwd(1.2, 1.5), head: -0.2 }, { ...fwd(-1.6, 0), chest: 0.25, spine: 0.2, hipL: -0.8, hipR: 0.3, shoulderL: 1.0 }),
  // Up air: a wide crescent overhead from front to back.
  uair: mv({ ...fwd(0.5, 1.3), ...tuck }, { ...fwd(1.9, 0), head: 0.2 }, { ...fwd(4.4, 0), head: 0.35, spine: 0.15, kneeL: -0.5, kneeR: -0.7 }),
  // Down air: blade raised, then thrust straight down beneath him.
  dair: mv({ ...fwd(2.7, 0.5), ...tuck }, { ...fwd(0.02, 0), hipL: 0.8, hipR: -0.5, kneeL: -0.6, kneeR: -0.4, head: -0.3 }),
  // Neutral special: typing at the tablet while it charges, then the stage fired from the outstretched left hand.
  nspecial: mv({ shoulderL: 1.2, elbowL: 0.9, ...fwd(0.9, 1.0), head: -0.2, hipL: 0.3, kneeL: -0.5 }, { ...castL, ...fwd(-0.4, 0.8) }),
  nspecialToken: premNspecialFire(0.1),
  nspecialParagraph: premNspecialFire(0.15),
  nspecialOrb: premNspecialFire(0.25),
  nspecialBeam: mv({ ...castL, shoulderL: 1.0, elbowL: 1.0, ...fwd(1.0, 1.0), spine: 0.2 }, { ...castL, ...fwd(1.5, 0.1), spine: -0.3, ...lunge }),
  // Side special: the error icon flung diagonally down in front.
  sspecial: mv({ ...fwd(2.6, 0.8), spine: 0.15 }, { ...fwd(1.0, 0), spine: -0.35, ...lunge }),
  // Up special: the stylus pointed straight down, pulsing code under his feet.
  uspecial: mv({ ...fwd(0.8, 1.2), ...crouch }, { ...fwd(0.02, 0), shoulderL: 0.9, elbowL: 0.4, hipL: 0.15, hipR: -0.1, kneeL: -0.4, kneeR: -0.5, head: 0.2 }),
  // Down special: the left hand snatches in front at chest height, then drains the held victim.
  dspecial: mv({ shoulderL: 0.3, elbowL: 1.6, ...fwd(0.4, 1.3) }, { ...castL, ...fwd(0.2, 1.2), spine: -0.2, ...lunge }),
  dspecialDrain: mv({ ...castL, shoulderL: 1.4, elbowL: 0.4, ...fwd(1.0, 0.9) }, { ...castL, shoulderL: 1.4, elbowL: 0.4, ...fwd(1.3, 0.4), spine: 0.15, head: -0.1 }),
}

// The plastic smashes and the energized (flicked) aerials move like their counterparts.
for (const k of ['fsmash', 'usmash', 'dsmash']) PREM_POSES[`${k}Plastic`] = PREM_POSES[k]
for (const k of ['nair', 'fair', 'bair', 'uair', 'dair']) PREM_POSES[`${k}E`] = PREM_POSES[k]

// Marco: bare fists (handR holds the pasta maker for the neutral special). Arms are short on a big body,
// so swings read through the shoulders and the torso.
const fists = (s: number, e: number): Z => ({ shoulderR: s, elbowR: e, shoulderL: s, elbowL: e })
const flop: Z = { pelvis: -1.25, ...fists(2.7, 0.2), hipL: -0.3, hipR: -0.2, kneeL: -0.3, kneeR: -0.4, head: 0.6 }
const mJab3 = mv({ shoulderR: 0.1, elbowR: 2.0, spine: 0.2, chest: 0.2 }, { shoulderR: 1.55, elbowR: 0, spine: -0.25, ...lunge })
export const MARCO_POSES: Record<string, MovePose> = {
  // Jabs: a backhand, the other hand, then a heavy straight punch.
  jab: mv({ shoulderR: 0.5, elbowR: 1.9 }, { shoulderR: 1.45, elbowR: 0.3, spine: -0.1 }),
  jab2: mv({ shoulderL: 0.5, elbowL: 1.9, shoulderR: 1.0, elbowR: 1.0 }, { shoulderL: 1.45, elbowL: 0.3, spine: -0.1 }),
  jab3: mJab3,
  // Forward tilt: a heavy backhand slap.
  ftilt: mv({ shoulderR: -0.7, elbowR: 0.6, chest: 0.3, spine: 0.1 }, { shoulderR: 1.6, elbowR: 0.1, chest: -0.2, spine: -0.2, ...lunge }),
  // Up tilt: a huge overhead clap.
  utilt: mv({ ...fists(0.9, 0.3), ...crouch, spine: 0 }, { ...fists(2.3, 0.1) }, { ...fists(3.1, 0.1), head: 0.2 }),
  // Down tilt: drops low and slams the floor in front with both fists.
  dtilt: mv({ ...fists(2.4, 0.5), ...crouch }, { ...fists(1.0, 0), ...crouch, spine: -0.6 }),
  // Dash attack: a full-body flying belly flop.
  dashattack: mv({ ...fists(-0.5, 0.6), ...crouch }, flop),
  // Forward smash: wound back, then a two-fisted haymaker.
  fsmash: mv({ ...fists(-0.6, 1.5), spine: 0.35, chest: 0.2, hipL: 0.3, hipR: -0.3, kneeL: -0.4 }, { ...fists(1.55, 0), spine: -0.35, ...lunge }),
  // Up smash: a headbutt straight up, then the belly flop down on the floor around him.
  usmash: mv({ ...crouch, ...fists(-0.4, 0.8), head: -0.3 }, { spine: 0.2, neck: 0.3, head: 0.6, ...fists(-0.5, 0.3), hipL: 0, hipR: 0 },
    { pelvis: -0.5, ...fists(1.9, 0.2), ...crouch, head: 0.3 }),
  usmashLand: mv({ pelvis: -0.5, ...fists(1.9, 0.2), ...crouch }, { pelvis: -0.4, ...fists(1.6, 0.2), ...crouch }),
  // Down smash: a hop with arms raised, then a ground-shaking belly flop.
  dsmash: mv({ ...tuck, ...fists(2.8, 0.4), spine: 0.2 }, { ...crouch, pelvis: -0.35, ...fists(1.8, 0), spine: -0.4 }),
  dsmashLand: mv({ ...crouch, pelvis: -0.35, ...fists(1.8, 0) }, { ...crouch, pelvis: -0.3, ...fists(1.5, 0.2) }),
  // Neutral air: the whole doughy torso puffed out, arms and legs flung wide.
  nair: mv({ ...tuck, ...fists(1.2, 1.4), spine: -0.2 }, { ...fists(-0.6, 0.1), hipL: 0.7, hipR: -0.6, kneeL: -0.2, kneeR: -0.2, spine: 0.25, head: 0.2 }),
  // Forward air: a two-footed dropkick.
  fair: mv({ ...tuck, ...fists(1.0, 1.0) }, { hipL: 1.5, hipR: 1.45, kneeL: -0.05, kneeR: -0.05, spine: 0.45, ...fists(-0.6, 0.4), head: -0.2 }),
  // Back air: a haymaker swung back over the shoulder.
  bair: mv({ shoulderR: 1.4, elbowR: 1.6, chest: -0.2 }, { shoulderR: -2.2, elbowR: 0.2, chest: 0.3, spine: 0.15, hipL: -0.6, hipR: 0.4 }),
  // Up air: a mid-air headbutt straight up.
  uair: mv({ ...tuck, head: -0.3, ...fists(0.4, 1.2) }, { ...tuck, spine: 0.3, neck: 0.3, head: 0.6, ...fists(-0.5, 0.3) }),
  // Down air: both boots stomped straight down, arms flung up.
  dair: mv({ ...tuck, ...fists(1.2, 1.0) }, { hipL: 0.15, hipR: -0.1, kneeL: 0, kneeR: 0, ...fists(2.6, 0.3), head: -0.35, spine: -0.1 }),
  // Neutral special: the pasta maker braced in both hands; fire, vacuum, then spit.
  nspecial: mv({ ...fists(0.9, 1.0), spine: 0.1 }, { ...fists(1.5, 0.15), spine: 0.15, hipL: 0.3, kneeL: -0.4 }),
  nspecialVacuum: mv({ ...fists(1.3, 0.4), spine: 0.15 }, { ...fists(1.45, 0.2), spine: 0.25, hipL: 0.5, kneeL: -0.7, head: -0.1 }),
  nspecialSpit: mv({ ...fists(1.1, 0.6), spine: 0.2 }, { ...fists(1.6, 0), spine: -0.3, ...lunge }),
  // Side special: the hat whipped off the head and thrown flat like a boomerang; the catch reaches up for it.
  sspecial: mv({ shoulderR: 2.9, elbowR: 1.2, spine: 0.15, chest: 0.2 }, { shoulderR: 1.6, elbowR: 0, spine: -0.25, chest: -0.2, ...lunge }),
  sspecialCatch: mv({ shoulderR: 2.4, elbowR: 0.6 }, { shoulderR: 2.9, elbowR: 1.5, head: 0.2 }),
  // Up special: arms out for balance while the rotor pack lifts him.
  uspecial: mv({ ...crouch, ...fists(0.5, 0.8) }, { ...fists(1.8, 0.5), hipL: 0.3, hipR: -0.1, kneeL: -0.5, kneeR: -0.3, head: 0.25 }),
  // Down special: belly puffed out (leaning back, arms wide), and the counter's belly-bump.
  dspecial: mv({ ...fists(0.4, 1.2) }, { ...fists(-0.6, 0.6), spine: 0.3, head: -0.15, hipL: 0.2, kneeL: -0.3 }),
  dspecialCounter: mv({ ...fists(-0.6, 0.6), spine: 0.3 }, { ...fists(-0.9, 0.3), spine: -0.35, pelvis: -0.15, ...lunge }),
}

// Pose tables per character (Ekansh's keeps its old name).
export const POSES: Record<string, Record<string, MovePose>> = { ekansh: MOVE_POSES, prem: PREM_POSES, marco: MARCO_POSES }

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
    const m = def.moves[p.moveId], mp = (POSES[def.id] ?? MOVE_POSES)[p.moveId]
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
        // Steered up specials (Overclock Thruster): the body leans along the thrust (90 = straight up).
        return p.moveId === 'uspecial' && m.thrust ? add(strike, { pelvis: -((90 - p.thrustAngle) * Math.PI) / 180 }) : strike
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
