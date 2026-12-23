import { KEY_LAYOUT, UI_KEYS } from '../input/keyboard'
import { MOVE_NAMES } from '../render3d/hud'

const NAMED: Record<string, string> = {
  Comma: ',', Period: '.', Slash: '/', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
}

// KeyboardEvent.code -> the label printed on the key.
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  return code
}

type Keys = Record<'L' | 'R' | 'U' | 'D' | 'S' | 'SH', string>
type Row = (what: string, how: string) => string
const SPECIALS: Record<string, (row: Row, n: Record<string, string>, k: Keys) => string[]> = {
  ekansh: (row, n, { L, R, U, D, S, SH }) => [
    row(n.nspecial, `${S} to charge (the ball grows), ${S} again to fire, ${SH} to keep the charge`),
    row(n.sspecial, `hold ${L} or ${R}, then ${S}: slow homing packet; press them together: fast payload`),
    row(n.uspecial, `${U} + ${S}: thruster (once per airtime), steer with the stick; helpless until you land`),
    row(n.dspecial, `${D} + ${S}: reflector pulse, held up while ${S} is held`),
  ],
  prem: (row, n, { L, R, U, D, S, SH }) => [
    row('Token Budget', `smashes, flicked aerials and specials spend tokens; at 0 the Context Limit locks specials and smashes turn plastic`),
    row(n.nspecial, `${S} to charge four stages (token, paragraph, context orb, full output), ${S} again to fire; ${SH} or jump keeps the charge`),
    row(n.sspecial, `hold ${L} or ${R}, then ${S}: error icon that bursts into a tall pillar`),
    row(n.uspecial, `${U} + ${S}: two downward pulses lift you; helpless after`),
    row(n.dspecial, `${D} + ${S}: grab an opponent in front and drain their health into yours`),
  ],
  marco: (row, n, { L, R, U, D, S }) => [
    row('Carb Armor', `big moves absorb hits until the armor pool runs out; it regenerates when you are not hit`),
    row(n.nspecial, `${S}: slow meatball; hold ${S} after firing for the pasta vacuum (stick up or back to aim the spit)`),
    row(n.sspecial, `hold ${L} or ${R}, then ${S}: boomerang hat; catch it on the way back, or walk over it if you were hit`),
    row(n.uspecial, `${U} + ${S}: rigatoni propeller climbs while spinning, steer with the stick`),
    row(n.dspecial, `${D} + ${S}: belly counter for melee, reflects projectiles`),
  ],
}

// Footer HTML for training mode, generated from the P1 layout and UI keys so it cannot drift.
export function controlsHtml(charId = 'ekansh'): string {
  const k = KEY_LAYOUT
  const key = (code: string) => `<kbd>${keyLabel(code)}</kbd>`
  const [L, R, U, D, J, A, S, SH] = [k.left, k.right, k.up, k.down, k.jump, k.attack, k.special, k.shield].map(key)
  const [CL, CR, CU, CD] = [k.cLeft, k.cRight, k.cUp, k.cDown].map(key)
  const n = MOVE_NAMES
  const row = (what: string, how: string) => `<tr><td>${what}</td><td>${how}</td></tr>`
  const basics = [
    row('Move (left stick)', `${L} ${R} ${U} ${D}`),
    row('A button / B button', `${A} / ${S}`),
    row('Right stick (smash / aerial)', `${CU} ${CL} ${CD} ${CR}`),
    row('Jump / double jump', J),
    row('Fall through a thin platform', `${D}`),
    row('Shield (hold)', SH),
    row('Spot dodge', `${SH} + any direction`),
    row('Ledge: climb / drop', `${U} or ${J} / ${D}`),
  ]
  const ground = [
    row(n.jab, `${A}`),
    row(n.ftilt, `hold ${L} or ${R}, then ${A}`),
    row(n.utilt, `hold ${U}, then ${A}`),
    row(n.dtilt, `hold ${D}, then ${A}`),
    row(n.fsmash, `${CL} or ${CR} (tap to fire, hold to charge)`),
    row(n.usmash, `${CU} (tap or hold)`),
    row(n.dsmash, `${CD} (tap or hold; hits both sides)`),
    row(n.dashattack, `${A} while running at full speed`),
  ]
  const air = [
    row(n.nair, `${A}`),
    row(`${n.fair} / ${n.bair}`, `${CL} or ${CR}, toward / away from where you face`),
    row(`${n.uair} / ${n.dair}`, `${CU} / ${CD}`),
  ]
  const specials = (SPECIALS[charId] ?? SPECIALS.ekansh)(row, n, { L, R, U, D, S, SH })
  const training = [
    row('Reset the dummy', key(UI_KEYS.reset)),
    row("Toggle the dummy's shield", key(UI_KEYS.dummyShield)),
    row('Show hitboxes', key(UI_KEYS.debug)),
  ]
  const table = (title: string, rows: string[]) => `<section><h3>${title}</h3><table>${rows.join('')}</table></section>`
  return table('Basics', basics) + table('Ground attacks', ground) + table('Air attacks', air) + table('Specials', specials) + table('Training', training)
}
