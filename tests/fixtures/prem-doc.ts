// docs/design/prem.md transcribed: doc frame numbers (1 = first frame), damage in tenths of a
// percent. Pure transcription. Where the doc lists a pair on the same frames, each is its own hit.
// Plastic rows (fsmashPlastic, ...) reuse the energized windows with the doc's plastic damage.
// Ambiguities and omissions (grabs and throws excluded):
//  - jabRapid: doc gives startup 5, cadence 3, 1.0% per hit, but no total or hit count; total 5 and one hit are placeholders.
//  - jabRapidEnd: doc gives only "launching pulse on frame 6 after release", 4.0%; total 6 is a placeholder, no real total.
//  - jab: doc names no shield advantage for jabs; omitted. Jab 3 spends no tokens in this table's numbers.
//  - utilt: damage 6.0% given once for frames 7-13 (the arc moves); listed as one hit 7-13.
//  - fsmashPlastic: doc gives one plastic damage (9.5%) only; used for both energized windows (16-17 and 18).
//  - usmash: "frames 12-13 small scooping hitbox" has no damage; omitted. usmashPlastic 10.0% used for both windows.
//  - dsmash: shockwave front and back (18-23, 11.0%) not stated as separate hits; listed as two hits. dsmashPlastic has no shockwaves.
//  - aerials: plastic shield advantage is not given (only energized); omitted on plain rows. adv is the energized value.
//  - dair: doc gives no plastic damage; row `dair` has hits [] (windows known, no damage). dairE hits are doc values.
//  - nspecial*: doc says total 46 for Token, Paragraph and Context Orb although Paragraph is active 10-50 and Orb 10-79;
//    Paragraph window clamped to 10-46 (inside total). Orb tick windows not given: hits [] (6 x 1.5% + 6.0% final, 15.0% max).
//  - nspecialBeam: held version (5 hits, 20.8%) has no per-hit damage or windows; only the 18.0% hit 10-34 listed.
//  - nspecialToken/Paragraph/Orb/Beam: fire-move totals only; charge windows and the 20-frame entry are not part of the fire move. No adv given.
//  - sspecial: icon launches on frame 17, total 63, adv -21. Pillar (10 x 1.5% every 5 frames + 4.0% final, ~90 frames) has no
//    start frame (it starts on contact); hits [] .
//  - uspecial: pulse 1 meteor 8-10 and launcher 11-20 both 7.0% (doc gives one damage for the pulse; listed as two hits).
//    Pulse 2 "fires on frame 18" with no end frame: listed 18-18. adv not given.
//  - dspecial: active 15-18, total 59; the five drain ticks (2.8-4.2% each) have no frame numbers; hits [] . adv not given.
// Task 4 rulings (edits to the transcription above):
//  - nspecialToken/Paragraph/Orb/Beam: projectiles whose active frames (10-35, 10-50, 10-79, 10-34) run past the
//    fire move; hits [] here, the projectile windows (Token 5.5% x26 frames, Paragraph 10.5% x41, Orb 70, Beam 18.0% x25)
//    are checked by tests/prem-frames.test.ts.
//  - utilt: split into the arc's three positions (7-8 front, 9-11 overhead, 12-13 behind), one hit.
//  - dair: plastic damage 7.0% / 5.0% (the doc gives none; about the plastic/energized ratio of the other aerials).
//  - jabRapidEnd: total 30 (pulse on 6, 24 frames of endlag) instead of the placeholder 6.

import type { DocMove } from './ekansh-doc'

export const PREM_DOC: Record<string, DocMove> = {
  jab: { total: 24, hits: [{ from: 4, to: 6, damage: 20 }] },
  jab2: { total: 26, hits: [{ from: 4, to: 6, damage: 25 }] },
  jab3: { total: 37, hits: [{ from: 6, to: 8, damage: 60 }] },
  jabRapid: { total: 5, hits: [{ from: 5, to: 5, damage: 10 }] },
  jabRapidEnd: { total: 30, hits: [{ from: 6, to: 6, damage: 40 }] }, // ruling: total 30 (placeholder 6 left no endlag)
  ftilt: { total: 34, adv: -15, hits: [{ from: 9, to: 11, damage: 75 }] },
  utilt: { total: 34, adv: -18, hits: [{ from: 7, to: 8, damage: 60 }, { from: 9, to: 11, damage: 60 }, { from: 12, to: 13, damage: 60 }] }, // ruling: the arc's three positions
  dtilt: { total: 24, adv: -12, hits: [{ from: 7, to: 8, damage: 60 }] },
  dashattack: { total: 41, adv: -20, hits: [{ from: 8, to: 10, damage: 100 }, { from: 11, to: 13, damage: 65 }] },
  // Smashes
  fsmash: { total: 53, adv: -18, hits: [{ from: 16, to: 17, damage: 160 }, { from: 18, to: 18, damage: 100 }] },
  fsmashPlastic: { total: 53, adv: -18, hits: [{ from: 16, to: 17, damage: 95 }, { from: 18, to: 18, damage: 95 }] },
  usmash: { total: 54, adv: -24, hits: [{ from: 12, to: 14, damage: 150 }, { from: 15, to: 17, damage: 100 }] },
  usmashPlastic: { total: 54, adv: -24, hits: [{ from: 12, to: 14, damage: 100 }, { from: 15, to: 17, damage: 100 }] },
  dsmash: { total: 56, adv: -21, hits: [
    { from: 16, to: 18, damage: 150 }, { from: 18, to: 23, damage: 110 }, { from: 18, to: 23, damage: 110 },
  ] },
  dsmashPlastic: { total: 56, adv: -21, hits: [{ from: 16, to: 18, damage: 95 }] },
  // Aerials: plain = plastic, E = energized (adv is the energized value)
  nair: { total: 45, landingLag: 10, hits: [{ from: 7, to: 9, damage: 55 }, { from: 13, to: 15, damage: 45 }] },
  nairE: { total: 45, landingLag: 10, adv: -5, hits: [{ from: 7, to: 9, damage: 95 }, { from: 13, to: 15, damage: 80 }] },
  fair: { total: 41, landingLag: 12, hits: [{ from: 12, to: 14, damage: 75 }] },
  fairE: { total: 41, landingLag: 12, adv: -6, hits: [{ from: 12, to: 14, damage: 125 }] },
  bair: { total: 41, landingLag: 12, hits: [{ from: 9, to: 11, damage: 90 }] },
  bairE: { total: 41, landingLag: 12, adv: -6, hits: [{ from: 9, to: 11, damage: 150 }] },
  uair: { total: 41, landingLag: 11, hits: [{ from: 10, to: 14, damage: 80 }] },
  uairE: { total: 41, landingLag: 11, adv: -6, hits: [{ from: 10, to: 14, damage: 130 }] },
  dair: { total: 52, landingLag: 16, hits: [{ from: 13, to: 14, damage: 70 }, { from: 15, to: 17, damage: 50 }] }, // ruling: plastic 7.0 / 5.0
  dairE: { total: 52, landingLag: 16, adv: -8, hits: [{ from: 13, to: 14, damage: 120 }, { from: 15, to: 17, damage: 80 }] },
  // Specials
  nspecialToken: { total: 46, hits: [] }, // projectiles: tests/prem-frames.test.ts checks their windows
  nspecialParagraph: { total: 46, hits: [] },
  nspecialOrb: { total: 46, hits: [] },
  nspecialBeam: { total: 54, hits: [] },
  sspecial: { total: 63, adv: -21, hits: [] },
  uspecial: { total: 42, landingLag: 16, hits: [
    { from: 8, to: 10, damage: 70 }, { from: 11, to: 20, damage: 70 }, { from: 18, to: 18, damage: 50 },
  ] },
  dspecial: { total: 59, hits: [] },
}
