// docs/design/marco.md transcribed: doc frame numbers (1 = first frame), damage in tenths of a
// percent. Pure transcription. Where the doc lists a pair on the same frames, each is its own hit.
// Ambiguities and omissions (grabs and throws excluded; angled fsmash/ftilt not implemented):
//  - ftilt: outer fist 13.0% and near arm 11.5% share frames 12-15; two hits.
//  - dtilt: 11.5% over 13-15; outer impact (13-14, bury) and inner hitbox share the damage; one hit 13-15.
//  - usmash: doc says "head active 6-9" but "Frame 6: 18.0%"; listed as one hit 6-9 at 18.0%. Belly flop 10-13 14.0%.
//  - dsmash: shockwave front and behind (12.0%, 23-26) not stated as separate hits; listed as two hits.
//  - fair: boot tips 15.5% vs legs 13.0% on frames 11-12 as two hits.
//  - bair: fist 14.5% vs upper arm 12.0% on frames 18-19 as two hits.
//  - dair: lower boot 14.0% and upper leg 11.0% on frames 14-15 as two hits.
//  - nspecial: meatball is a projectile (startup 30, total 61, ~95 active frames > total, 13.0%, shield -24); hits [].
//  - nspecialVacuum: startup 45, "up to 120 frames", 16.0%; single launch window not given; listed 45-120 as one hit.
//    total 120 is the doc's "up to" maximum. No shield advantage given.
//  - sspecial: hat is a projectile (spawn 26, total 64, shield -17; outbound 11.0%, inbound 9.0%); hits [].
//  - uspecial: no total given; active 8-167 is used as total 167. Rotor 2.0% per tick (rehit every 7 frames) listed as one hit 8-167;
//    4.0% launcher at the apex has no frame and is omitted. Landing lag 18. No shield advantage given.
//  - dspecial: total 59 (whiff). Counter window 5-26; counter damage is derived (1.5x, min 12.0%), not fixed; hits [].
//  - Carb Armor frames (ftilt 5-15, dsmash 6-23, dashattack 7-18, nair 7-25) are not hit data; not in this table.

import type { DocMove } from './ekansh-doc'

export const MARCO_DOC: Record<string, DocMove> = {
  jab: { total: 21, hits: [{ from: 4, to: 5, damage: 30 }] },
  jab2: { total: 25, hits: [{ from: 4, to: 5, damage: 25 }] },
  jab3: { total: 39, hits: [{ from: 5, to: 7, damage: 70 }] },
  ftilt: { total: 39, adv: -20, hits: [{ from: 12, to: 15, damage: 130 }, { from: 12, to: 15, damage: 115 }] },
  utilt: { total: 36, adv: -22, hits: [{ from: 6, to: 7, damage: 125 }, { from: 8, to: 12, damage: 85 }] },
  dtilt: { total: 37, adv: -19, hits: [{ from: 13, to: 15, damage: 115 }] },
  dashattack: { total: 59, adv: -24, hits: [{ from: 7, to: 13, damage: 150 }, { from: 14, to: 21, damage: 110 }] },
  // Smashes
  fsmash: { total: 61, adv: -22, hits: [{ from: 19, to: 21, damage: 190 }, { from: 19, to: 21, damage: 165 }] },
  usmash: { total: 66, adv: -33, hits: [{ from: 6, to: 9, damage: 180 }, { from: 10, to: 13, damage: 140 }] },
  dsmash: { total: 63, adv: -25, hits: [
    { from: 22, to: 23, damage: 180 }, { from: 23, to: 26, damage: 120 }, { from: 23, to: 26, damage: 120 },
  ] },
  // Aerials
  nair: { total: 43, landingLag: 9, adv: -5, hits: [{ from: 7, to: 12, damage: 120 }, { from: 13, to: 30, damage: 80 }] },
  fair: { total: 45, landingLag: 13, adv: -8, hits: [
    { from: 11, to: 12, damage: 155 }, { from: 11, to: 12, damage: 130 }, { from: 13, to: 16, damage: 90 },
  ] },
  bair: { total: 55, landingLag: 14, adv: -9, hits: [
    { from: 18, to: 19, damage: 145 }, { from: 18, to: 19, damage: 120 }, { from: 20, to: 21, damage: 100 },
  ] },
  uair: { total: 75, landingLag: 22, adv: -12, hits: [{ from: 7, to: 10, damage: 140 }, { from: 11, to: 16, damage: 95 }] },
  dair: { total: 51, landingLag: 14, adv: -9, hits: [
    { from: 14, to: 15, damage: 140 }, { from: 14, to: 15, damage: 110 }, { from: 16, to: 16, damage: 90 },
  ] },
  // Specials
  nspecial: { total: 61, adv: -24, hits: [] },
  nspecialVacuum: { total: 120, hits: [{ from: 45, to: 120, damage: 160 }] },
  sspecial: { total: 64, adv: -17, hits: [] },
  uspecial: { total: 167, landingLag: 18, hits: [{ from: 8, to: 167, damage: 20 }] },
  dspecial: { total: 59, hits: [] },
}
