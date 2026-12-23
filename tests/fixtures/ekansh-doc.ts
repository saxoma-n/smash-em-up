// docs/design/ekansh.md transcribed: doc frame numbers (1 = first frame), damage in tenths of a
// percent. Pure transcription; tests/ekansh-frames.test.ts checks src/characters/ekansh.ts against it.
// Where the doc lists a sweetspot pair, each box is its own hit with the same window.
export interface DocHit { from: number; to: number; damage: number }
export interface DocMove { total: number; hits: DocHit[]; adv?: number; landingLag?: number }

export const EKANSH_DOC: Record<string, DocMove> = {
  // Jab: Syntax Sequence
  jab: { total: 25, hits: [{ from: 5, to: 6, damage: 17 }] },
  jab2: { total: 25, hits: [{ from: 4, to: 6, damage: 18 }] },
  jab3: { total: 37, hits: [{ from: 6, to: 8, damage: 10 }, { from: 12, to: 13, damage: 45 }] },
  // Forward tilt: decays over its 6-frame window
  ftilt: { total: 33, adv: -14, hits: [{ from: 7, to: 8, damage: 130 }, { from: 9, to: 10, damage: 105 }, { from: 11, to: 12, damage: 80 }] },
  // Up tilt: far / close sweetspots
  utilt: { total: 37, adv: -22, hits: [
    { from: 5, to: 7, damage: 100 }, { from: 5, to: 7, damage: 90 },
    { from: 8, to: 9, damage: 80 }, { from: 8, to: 9, damage: 90 },
  ] },
  dtilt: { total: 40, adv: -19, hits: [{ from: 8, to: 10, damage: 140 }] },
  dashattack: { total: 45, adv: -20, hits: [{ from: 10, to: 11, damage: 110 }, { from: 12, to: 14, damage: 110 }] },
  // Forward Smash, Firewall Stream: six 1.8% ticks every 4 frames, then a 12.0% surge (22.8% total)
  fsmash: { total: 77, adv: -31, hits: [
    { from: 17, to: 17, damage: 18 }, { from: 21, to: 21, damage: 18 }, { from: 25, to: 25, damage: 18 },
    { from: 29, to: 29, damage: 18 }, { from: 33, to: 33, damage: 18 }, { from: 37, to: 37, damage: 18 },
    { from: 40, to: 40, damage: 120 },
  ] },
  // Up Smash, Data Column: five bursts 4 frames apart (17.5% total), ends on frame 47
  usmash: { total: 47, adv: -22, hits: [
    { from: 11, to: 12, damage: 30 }, { from: 15, to: 16, damage: 25 }, { from: 19, to: 20, damage: 25 },
    { from: 23, to: 24, damage: 25 }, { from: 27, to: 28, damage: 70 },
  ] },
  // Down Smash, Dual-Boot Surge: front hit -35 on shield (measured here), back hit -19 (separate test)
  dsmash: { total: 52, adv: -35, hits: [{ from: 9, to: 9, damage: 115 }, { from: 23, to: 25, damage: 140 }] },
  // Aerials: shield advantage = shieldstun - landingLag (hit the shield, then land)
  nair: { total: 41, adv: -7, landingLag: 11, hits: [
    { from: 8, to: 10, damage: 100 }, { from: 11, to: 12, damage: 100 }, { from: 13, to: 16, damage: 100 }, { from: 17, to: 21, damage: 100 },
  ] },
  fair: { total: 43, adv: -1, landingLag: 12, hits: [] }, // a projectile: 8.0% on frames 12-16, 6.0% on 17-20
  bair: { total: 47, adv: -6, landingLag: 11, hits: [{ from: 9, to: 10, damage: 130 }, { from: 11, to: 11, damage: 110 }] },
  uair: { total: 59, adv: -11, landingLag: 13, hits: [
    { from: 17, to: 17, damage: 18 }, { from: 20, to: 20, damage: 18 }, { from: 23, to: 23, damage: 18 },
    { from: 26, to: 26, damage: 18 }, { from: 29, to: 29, damage: 18 }, { from: 34, to: 34, damage: 40 },
  ] },
  dair: { total: 54, adv: -12, landingLag: 17, hits: [
    { from: 20, to: 21, damage: 150 }, { from: 20, to: 21, damage: 100 }, { from: 22, to: 25, damage: 120 }, { from: 22, to: 25, damage: 80 },
  ] },
  // Specials. Compile Blast fires 15 frames after a fresh press (12 to enter the charge + 3); the
  // fire move lasts 39. Packet Missile: tilt = homing packet, smash = overclocked payload.
  nspecialFire: { total: 39, hits: [] },
  sspecial: { total: 46, adv: -10, hits: [] },
  sspecialSmash: { total: 49, adv: -12, hits: [] },
  dspecial: { total: 38, adv: -32, hits: [{ from: 3, to: 3, damage: 20 }] },
}
