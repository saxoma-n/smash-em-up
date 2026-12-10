import { CHARACTERS, type CharStats, type CharacterDef } from '../characters'
import type { Status } from '../sim/types'

// Fighter art. Every fighter is a die-cut vinyl sticker: a soft lift shadow, a white keyline
// around the whole silhouette, then flat inks with one dark outline. Art is keyed by charId;
// any id without art (or without a CharacterDef at all) gets the blank-sticker mannequin.
// Coordinates are local: origin at the feet, x toward the facing side, y down, sized from the
// hurtbox (w x h px) so the silhouette stays inside it.

type Ctx = CanvasRenderingContext2D
export interface Pt { x: number; y: number }

export const INK = '#151a3d'
export const KEYLINE = '#fbfaf3'
export const LIFT_SHADOW = 'rgba(5, 8, 36, 0.45)'
const KEY = 2.6 // keyline width each side of the silhouette, world px
const LINE = 1.2 // ink outline, world px
const TAU = Math.PI * 2

// What the art reads from the sim, already in local space.
export interface Pose {
  status: Status
  f: number // statusFrame
  t: number // sim frame: idle breathing, run cycle, blinking UI
  vx: number // px/frame, facing-relative (positive = moving forward)
  vy: number // px/frame
  grounded: boolean
  reach: Pt[] // attack limb tips, relative to the body centre (local space)
}

export const IDLE_POSE: Pose = { status: 'idle', f: 0, t: 0, vx: 0, vy: 0, grounded: true, reach: [] }

// A CharacterDef for ids the roster does not have (yet): the renderer only reads these fields.
// shortcut: stats beyond width/height/shieldMax are unset; fine while only render uses the fallback.
export function charDef(id: string): CharacterDef {
  return CHARACTERS[id] ?? { id, name: id.toUpperCase(), color: FALLBACK_COLOR[id] ?? '#9aa3c4', stats: { width: 8192, height: 12288, shieldMax: 12800 } as CharStats, moves: {} }
}
// Colours for the fighters that are still being built, so their art is right before their defs land.
const FALLBACK_COLOR: Record<string, string> = { prem: '#2fe08a', marco: '#d93a2b', ekansh: '#7b5cff' }

// Mixes two #rrggbb colours (t = 0 gives a). Anything else passes through unchanged.
export function mix(a: string, b: string, t: number): string {
  const p = (c: string) => /^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : null
  const A = p(a), B = p(b)
  if (!A || !B) return a
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

// One pass over a fighter: 'cut' paints the white die-cut keyline, 'art' the inks.
export class Pen {
  constructor(readonly c: Ctx, readonly pass: 'cut' | 'art', readonly key: string, readonly flash: boolean) {}
  shape(fill: string, path: (c: Ctx) => void): void {
    const c = this.c
    c.beginPath()
    path(c)
    if (this.pass === 'art') {
      c.fillStyle = this.flash ? '#ffffff' : fill
      c.fill()
      c.strokeStyle = INK
      c.lineWidth = LINE
      c.stroke()
    } else {
      c.fillStyle = c.strokeStyle = this.key
      c.lineWidth = KEY * 2
      c.fill()
      c.stroke()
    }
  }
  line(pts: Pt[], width: number, color: string): void {
    const c = this.c
    c.beginPath()
    c.moveTo(pts[0].x, pts[0].y)
    for (const q of pts.slice(1)) c.lineTo(q.x, q.y)
    if (this.pass === 'art') {
      c.strokeStyle = INK
      c.lineWidth = width + LINE * 2
      c.stroke()
      c.strokeStyle = this.flash ? '#ffffff' : color
      c.lineWidth = width
      c.stroke()
    } else {
      c.strokeStyle = this.key
      c.lineWidth = width + KEY * 2
      c.stroke()
    }
  }
  // Ink details (eyes, buttons, glyphs): art pass only, and hidden by the white hit flash.
  detail(fn: (c: Ctx) => void): void {
    if (this.pass === 'art' && !this.flash) fn(this.c)
  }
}

const ell = (x: number, y: number, rx: number, ry: number, rot = 0) => (c: Ctx) => c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU)
const poly = (pts: [number, number][]) => (c: Ctx) => { c.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) c.lineTo(x, y); c.closePath() }
// Fighters never use fillRect: the HUD draws portraits and counts fillRect as stock icons in tests.
const box = (c: Ctx, x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.beginPath(); c.rect(x, y, w, h); c.fill() }
const dot = (c: Ctx, x: number, y: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }

const airborne = (P: Pose) => !P.grounded && P.status !== 'ledge'
const breathe = (P: Pose) => (P.status === 'idle' || P.status === 'shield' ? Math.sin(P.t * 0.07) * 0.7 : 0)
const hurt = (P: Pose) => P.status === 'hitstun'

// Two legs from hips at (+-hx, hy): planted when idle, cycling when running, tucked when rising,
// dangling when falling or hanging. Back leg first so the front one overlaps it.
function legs(pen: Pen, P: Pose, hx: number, hy: number, len: number, thick: number, color: string, shoe: string, shoeR: number): void {
  for (const side of [-1, 1]) {
    const hip = { x: hx * side, y: hy }
    let foot: Pt
    if (P.status === 'run') {
      const ph = P.t * 0.42 + (side > 0 ? 0 : Math.PI)
      foot = { x: hip.x + Math.sin(ph) * len * 0.55, y: -Math.max(0, Math.cos(ph)) * len * 0.35 }
    } else if (P.status === 'ledge' || (airborne(P) && P.vy > 1.5) || hurt(P)) {
      foot = { x: hip.x + side * 1.5 + (hurt(P) ? Math.sin(P.t * 0.8 + side) * 3 : 0), y: hy + len * 0.95 }
    } else if (airborne(P)) {
      foot = { x: hip.x + 3 + side * 1.5, y: hy + len * 0.6 } // tucked
    } else {
      foot = { x: hip.x * 1.25, y: 0 }
    }
    const knee = { x: (hip.x + foot.x) / 2 + 2, y: (hip.y + foot.y) / 2 }
    pen.line([hip, knee, foot], thick, color)
    pen.shape(shoe, ell(foot.x + shoeR * 0.45, foot.y - shoeR * 0.75, shoeR * 1.3, shoeR * 0.75))
  }
}

// Where hand i goes: the attack limb tip when there is one, arms up on a ledge, flailing in hitstun.
function hand(P: Pose, h: number, i: number, rest: Pt): Pt {
  const r = P.reach[i]
  if (r) return { x: r.x, y: r.y - h / 2 }
  if (P.status === 'ledge') return { x: rest.x * 0.3, y: -h * 1.02 }
  if (hurt(P)) return { x: rest.x - 3, y: rest.y - 7 + Math.sin(P.t * 0.9 + i) * 3 }
  if (airborne(P) && P.vy < 0) return { x: rest.x + 1, y: rest.y - 5 }
  return { x: rest.x, y: rest.y + breathe(P) }
}

// Squeezed-shut eye for hitstun, an open one otherwise (blinks every few seconds).
function eye(c: Ctx, P: Pose, x: number, y: number, r: number, iris: string): void {
  if (hurt(P)) {
    c.strokeStyle = INK
    c.lineWidth = 1.3
    c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r * 0.6, y); c.lineTo(x - r, y + r); c.stroke()
    return
  }
  if (P.t % 190 < 6) { c.strokeStyle = INK; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.stroke(); return }
  dot(c, x, y, r, iris)
  dot(c, x + r * 0.35, y, r * 0.55, INK)
  dot(c, x + r * 0.55, y - r * 0.4, r * 0.22, '#ffffff')
}

type Art = (pen: Pen, w: number, h: number, P: Pose, color: string) => void

// Agile lizard: big wide-eyed head, slit pupil, curled tail, sticky toe pads, claws for hands.
const gecko: Art = (pen, w, h, P, color) => {
  const dark = mix(color, INK, 0.35), belly = '#eef4a8', b = breathe(P)
  const sway = Math.sin(P.t * 0.09) * 1.5
  pen.line([{ x: -w * 0.05, y: -h * 0.3 }, { x: -w * 0.38, y: -h * 0.22 + sway }, { x: -w * 0.47, y: -h * 0.08 }, { x: -w * 0.33, y: -h * 0.03 }], 4.5, color)
  legs(pen, P, w * 0.16, -h * 0.3, h * 0.3, 4, color, belly, 2.6)
  pen.shape(color, ell(0, -h * 0.47 + b, w * 0.33, h * 0.21))
  pen.shape(belly, ell(w * 0.1, -h * 0.43 + b, w * 0.17, h * 0.14))
  pen.detail(c => { for (const [x, y] of [[-0.16, -0.55], [-0.2, -0.42], [-0.05, -0.6]]) dot(c, w * x, h * y + b, w * 0.045, dark) })
  const hd = -h * 0.76 + b
  pen.shape(color, ell(w * 0.13, hd, w * 0.36, h * 0.15))
  pen.shape(color, ell(w * 0.12, hd - h * 0.1, w * 0.17, w * 0.17))
  pen.detail(c => {
    eye(c, P, w * 0.14, hd - h * 0.105, w * 0.12, '#ffb21f')
    dot(c, w * 0.42, hd - h * 0.02, 0.9, INK)
    c.strokeStyle = INK; c.lineWidth = 1.1
    c.beginPath(); c.moveTo(w * 0.46, hd + h * 0.05); c.quadraticCurveTo(w * 0.2, hd + h * 0.1, w * 0.0, hd + h * 0.04); c.stroke()
  })
  const sh = { x: w * 0.08, y: -h * 0.56 + b }
  const tip = hand(P, h, 0, { x: w * 0.32, y: -h * 0.42 })
  pen.line([sh, tip], 3.2, color)
  pen.shape(belly, ell(tip.x, tip.y, 2.6, 2.6))
  if (P.reach[1]) { const t2 = hand(P, h, 1, tip); pen.line([sh, t2], 3.2, color); pen.shape(belly, ell(t2.x, t2.y, 2.6, 2.6)) }
}

// Heavy brawler: wrestler's wedge of a torso, small square head, headband tails, big gloves up in guard.
const bruiser: Art = (pen, w, h, P, color) => {
  const skin = '#f1b48a', glove = '#c92f3a', trunks = '#262c5c', b = breathe(P)
  const back = hand(P, h, 1, { x: w * 0.06, y: -h * 0.56 })
  pen.line([{ x: -w * 0.28, y: -h * 0.66 + b }, back], 5.5, skin)
  pen.shape(glove, ell(back.x, back.y, 5.2, 5.2))
  legs(pen, P, w * 0.19, -h * 0.3, h * 0.29, 6.5, skin, '#2b2238', 3.6)
  pen.shape(trunks, poly([[-w * 0.36, -h * 0.4], [w * 0.36, -h * 0.4], [w * 0.38, -h * 0.25], [-w * 0.38, -h * 0.25]]))
  pen.shape(color, poly([[-w * 0.48, -h * 0.72 + b], [w * 0.46, -h * 0.72 + b], [w * 0.3, -h * 0.38], [-w * 0.3, -h * 0.38]]))
  pen.detail(c => { box(c, -w * 0.33, -h * 0.41, w * 0.66, h * 0.045, '#ffd23f') })
  const hd = -h * 0.85 + b
  pen.shape(skin, (c: Ctx) => c.roundRect(-w * 0.12, hd - h * 0.11, w * 0.46, h * 0.22, 4))
  const flap = Math.sin(P.t * 0.3) * 1.2 + Math.min(4, Math.abs(P.vx))
  pen.line([{ x: -w * 0.1, y: hd - h * 0.08 }, { x: -w * 0.3, y: hd - h * 0.03 - flap * 0.4 }, { x: -w * 0.4, y: hd + h * 0.04 - flap }], 2.2, color)
  pen.shape(color, (c: Ctx) => c.rect(-w * 0.13, hd - h * 0.105, w * 0.48, h * 0.05))
  pen.detail(c => {
    eye(c, P, w * 0.21, hd - h * 0.005, 1.7, '#ffffff')
    c.strokeStyle = INK; c.lineWidth = 1.8
    c.beginPath(); c.moveTo(w * 0.1, hd - h * 0.045); c.lineTo(w * 0.3, hd - h * 0.03); c.stroke()
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(w * 0.17, hd + h * 0.065); c.lineTo(w * 0.31, hd + h * 0.055); c.stroke()
  })
  const front = hand(P, h, 0, { x: w * 0.38, y: -h * 0.6 })
  pen.line([{ x: w * 0.3, y: -h * 0.66 + b }, front], 5.5, skin)
  pen.shape(glove, ell(front.x, front.y, 5.6, 5.6))
  pen.detail(c => dot(c, front.x + 1.5, front.y - 1.8, 1.4, '#ff8a8f'))
}

// "Claude Warrior": hooded tactician's coat with an electric trim, a stylus that becomes a cursor
// blade when it strikes, and a floating prompt window blinking a cursor over his shoulder.
const prem: Art = (pen, w, h, P, color) => {
  const coat = '#232a3f', skin = '#e8b590', hair = '#2a1c18', b = breathe(P)
  const float = Math.sin(P.t * 0.1) * 1.2
  const px = -w * 0.5, py = -h * 1.0 + float, pw = w * 0.42, ph = h * 0.15
  pen.shape('#0c1a16', (c: Ctx) => c.roundRect(px, py, pw, ph, 2))
  pen.detail(c => {
    c.strokeStyle = color; c.lineWidth = 1.2
    c.beginPath(); c.moveTo(px + 2, py + ph * 0.3); c.lineTo(px + 4, py + ph * 0.5); c.lineTo(px + 2, py + ph * 0.7); c.stroke()
    if (P.t % 40 < 24) box(c, px + 6, py + ph * 0.28, 2.2, ph * 0.44, color)
  })
  legs(pen, P, w * 0.13, -h * 0.26, h * 0.27, 3.6, '#1a1e2c', color, 2.4)
  const tail = Math.min(5, Math.abs(P.vx) * 1.5) + Math.sin(P.t * 0.12)
  pen.shape(coat, poly([[-w * 0.26, -h * 0.68 + b], [w * 0.24, -h * 0.68 + b], [w * 0.3, -h * 0.22], [0, -h * 0.25], [-w * 0.4 - tail, -h * 0.16 + tail * 0.3]]))
  pen.detail(c => {
    c.strokeStyle = color; c.lineWidth = 1.4
    c.beginPath(); c.moveTo(w * 0.2, -h * 0.66 + b); c.lineTo(w * 0.27, -h * 0.25); c.stroke()
    c.beginPath(); c.moveTo(-w * 0.2, -h * 0.47); c.lineTo(w * 0.24, -h * 0.47); c.stroke()
  })
  const hd = -h * 0.8 + b
  pen.shape(skin, ell(w * 0.07, hd, w * 0.21, h * 0.11))
  pen.shape(hair, poly([[-w * 0.15, hd + h * 0.03], [-w * 0.2, hd - h * 0.09], [-w * 0.04, hd - h * 0.14], [w * 0.08, hd - h * 0.19], [w * 0.13, hd - h * 0.13], [w * 0.3, hd - h * 0.1], [w * 0.14, hd - h * 0.075], [-w * 0.04, hd - h * 0.06], [-w * 0.06, hd + h * 0.02]]))
  pen.shape(color, poly([[-w * 0.16, -h * 0.68 + b], [w * 0.2, -h * 0.68 + b], [w * 0.12, -h * 0.63 + b], [-w * 0.12, -h * 0.63 + b]]))
  pen.detail(c => eye(c, P, w * 0.17, hd + h * 0.005, 1.5, '#ffffff'))
  const sh = { x: w * 0.12, y: -h * 0.6 + b }
  const striking = P.reach.length > 0
  const tip = hand(P, h, 0, { x: w * 0.42, y: -h * 0.6 })
  const grip = striking ? { x: sh.x + (tip.x - sh.x) * 0.45, y: sh.y + (tip.y - sh.y) * 0.45 } : { x: w * 0.3, y: -h * 0.48 + b }
  pen.line([sh, grip], 3, coat)
  pen.line([grip, tip], striking ? 3.4 : 2, striking ? color : '#d8dde8')
  pen.detail(c => {
    c.strokeStyle = '#ffffff'; c.lineWidth = striking ? 1.2 : 0.8
    c.beginPath(); c.moveTo(grip.x, grip.y); c.lineTo(tip.x, tip.y); c.stroke()
  })
  pen.shape(skin, ell(grip.x, grip.y, 2.3, 2.3))
}

// "Pasta Powerhouse": a belly first, chef's whites over a marinara jacket, toque, big moustache, meaty fists.
const marco: Art = (pen, w, h, P, color) => {
  const skin = '#f2a98a', apron = '#fffaf0', b = breathe(P), puff = 1 + Math.sin(P.t * 0.07) * 0.02
  const back = hand(P, h, 1, { x: -w * 0.42, y: -h * 0.5 })
  pen.line([{ x: -w * 0.25, y: -h * 0.64 + b }, back], 6, color)
  pen.shape(skin, ell(back.x, back.y, w * 0.12, w * 0.12))
  legs(pen, P, w * 0.2, -h * 0.18, h * 0.17, 7, '#2b2f5a', '#2a1c16', 3.6)
  pen.shape(color, ell(w * 0.02, -h * 0.42, w * 0.48 * puff, h * 0.27))
  pen.shape(apron, ell(w * 0.1, -h * 0.36, w * 0.34 * puff, h * 0.19))
  pen.detail(c => {
    c.fillStyle = color
    for (const [x, y, r] of [[0.16, -0.36, 0.07], [0.23, -0.31, 0.04], [0.08, -0.31, 0.035], [0.2, -0.42, 0.03]]) { c.beginPath(); c.arc(w * x, h * y, w * r, 0, TAU); c.fill() }
    c.strokeStyle = mix(color, INK, 0.3); c.lineWidth = 1.1
    c.beginPath(); c.moveTo(w * 0.16, -h * 0.33); c.lineTo(w * 0.16, -h * 0.25); c.stroke()
    for (const y of [-0.6, -0.53]) { dot(c, w * 0.12, h * y + b, 1.1, apron); dot(c, w * 0.26, h * y + b, 1.1, apron) }
  })
  const hd = -h * 0.76 + b
  pen.shape(skin, ell(w * 0.1, hd, w * 0.19, h * 0.1))
  pen.shape('#fffdf7', (c: Ctx) => c.rect(-w * 0.06, hd - h * 0.13, w * 0.32, h * 0.05))
  pen.shape('#fffdf7', (c: Ctx) => { c.ellipse(-w * 0.02, hd - h * 0.17, w * 0.13, h * 0.05, 0, 0, TAU); c.ellipse(w * 0.12, hd - h * 0.19, w * 0.15, h * 0.06, 0, 0, TAU); c.ellipse(w * 0.24, hd - h * 0.165, w * 0.11, h * 0.045, 0, 0, TAU) })
  pen.shape(mix(skin, '#e05a4a', 0.35), ell(w * 0.28, hd + h * 0.01, w * 0.08, w * 0.07))
  pen.shape('#3a2216', (c: Ctx) => { c.ellipse(w * 0.18, hd + h * 0.055, w * 0.12, h * 0.025, -0.25, 0, TAU); c.ellipse(w * 0.36, hd + h * 0.05, w * 0.1, h * 0.024, 0.35, 0, TAU) })
  pen.detail(c => eye(c, P, w * 0.17, hd - h * 0.03, 1.5, '#ffffff'))
  const front = hand(P, h, 0, { x: w * 0.44, y: -h * 0.5 })
  pen.line([{ x: w * 0.25, y: -h * 0.62 + b }, front], 6, color)
  pen.shape(skin, ell(front.x, front.y, w * 0.13, w * 0.13))
}

// Open laptop held up at (x, y) (the hinge), screen toward the viewer: a dark keyboard deck below,
// the lid above, tilted by rot, its screen scrolling 1s and 0s; it flares white-cyan when it strikes.
function laptop(pen: Pen, x: number, y: number, sw: number, rot: number, hot: boolean, t: number): void {
  const c = pen.c
  c.save()
  c.translate(x, y)
  c.rotate(rot)
  const sh = sw * 0.68
  pen.shape('#2c3246', poly([[-sw * 0.5, 0], [sw * 0.5, 0], [sw * 0.62, sw * 0.16], [-sw * 0.62, sw * 0.16]]))
  pen.shape('#2c3246', (k: Ctx) => k.roundRect(-sw / 2, -sh, sw, sh, 1.5))
  pen.shape(hot ? '#c9fdff' : '#163a52', (k: Ctx) => k.rect(-sw * 0.4, -sh * 0.86, sw * 0.8, sh * 0.72))
  pen.detail(k => {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const one = ((t >> 3) + row * 3 + col * 5) % 3 === 0
        const bx = -sw * 0.32 + col * sw * 0.17, by = -sh * 0.76 + row * sh * 0.22
        box(k, bx, by, one ? 0.9 : 2, sh * 0.12, hot ? '#1f6b8a' : '#4df3ff')
      }
    }
  })
  c.restore()
}

// "Coder Supreme": hoodie, glasses lit by the screen, and the glowing laptop that does the fighting.
const ekansh: Art = (pen, w, h, P, color) => {
  const skin = '#c98d62', hair = '#1d1a24', b = breathe(P)
  legs(pen, P, w * 0.14, -h * 0.28, h * 0.28, 4.6, '#2a3557', '#f2f2f2', 2.7)
  pen.shape(mix(color, INK, 0.25), ell(-w * 0.12, -h * 0.72 + b, w * 0.22, h * 0.1))
  pen.shape(color, (c: Ctx) => c.roundRect(-w * 0.3, -h * 0.7 + b, w * 0.58, h * 0.44, 5))
  pen.detail(c => {
    c.strokeStyle = mix(color, INK, 0.4); c.lineWidth = 1
    c.beginPath(); c.moveTo(-w * 0.18, -h * 0.36); c.lineTo(w * 0.2, -h * 0.36); c.stroke()
    dot(c, w * 0.14, -h * 0.62 + b, 0.9, '#ffffff'); dot(c, w * 0.2, -h * 0.61 + b, 0.9, '#ffffff')
  })
  const hd = -h * 0.82 + b
  pen.shape(skin, ell(w * 0.07, hd, w * 0.2, h * 0.105))
  pen.shape(hair, poly([[-w * 0.15, hd + h * 0.02], [-w * 0.13, hd - h * 0.09], [w * 0.08, hd - h * 0.12], [w * 0.27, hd - h * 0.06], [w * 0.2, hd - h * 0.04], [w * 0.0, hd - h * 0.05]]))
  pen.detail(c => {
    eye(c, P, w * 0.17, hd + h * 0.01, 1.3, '#ffffff')
    c.strokeStyle = INK; c.lineWidth = 1
    c.strokeRect(w * 0.1, hd - h * 0.02, w * 0.16, h * 0.055)
    c.strokeStyle = '#4df3ff'; c.beginPath(); c.moveTo(w * 0.12, hd + h * 0.025); c.lineTo(w * 0.24, hd - h * 0.01); c.stroke()
  })
  const sh = { x: w * 0.1, y: -h * 0.6 + b }
  const striking = P.reach.length > 0
  const tip = hand(P, h, 0, { x: w * 0.3, y: -h * 0.4 })
  pen.line([sh, tip], 3.4, color)
  // Held up at the chest; striking, it is swung out to the hitbox, tilted along the swing.
  const rot = striking ? Math.atan2(P.reach[0].y, P.reach[0].x) * 0.5 : 0.08
  laptop(pen, tip.x, tip.y, w * 0.55, rot, striking, P.t)
  pen.shape(skin, ell(tip.x - w * 0.22, tip.y + 0.5, 2.2, 2.2))
}

// Any fighter without art: a blank sticker capsule in the character colour with a visor that faces forward.
const mannequin: Art = (pen, w, h, P, color) => {
  const b = breathe(P), dark = mix(color, INK, 0.45)
  legs(pen, P, w * 0.15, -h * 0.25, h * 0.25, 4.5, dark, dark, 2.6)
  pen.shape(color, (c: Ctx) => c.roundRect(-w * 0.36, -h * 0.94 + b, w * 0.72, h * 0.7, w * 0.3))
  pen.shape(INK, (c: Ctx) => c.roundRect(-w * 0.02, -h * 0.83 + b, w * 0.36, h * 0.11, h * 0.05))
  pen.detail(c => { dot(c, w * 0.1, -h * 0.775 + b, 1.4, '#9ff7ff'); dot(c, w * 0.24, -h * 0.775 + b, 1.4, '#9ff7ff') })
  const tip = hand(P, h, 0, { x: w * 0.38, y: -h * 0.5 })
  pen.line([{ x: w * 0.12, y: -h * 0.62 + b }, tip], 4, color)
  pen.shape(dark, ell(tip.x, tip.y, 3.4, 3.4))
  if (P.reach[1]) { const t2 = hand(P, h, 1, tip); pen.line([{ x: -w * 0.1, y: -h * 0.62 }, t2], 4, color); pen.shape(dark, ell(t2.x, t2.y, 3.4, 3.4)) }
}

const ART: Record<string, Art> = { gecko, bruiser, prem, marco, ekansh }

export const hasArt = (id: string): boolean => id in ART

// Paints a fighter at the local origin (the caller translates to the feet and mirrors for facing):
// the lift shadow, the white keyline, then the inks. key recolours the keyline (a charging smash
// flares it gold); flash paints the inks white (the first frames of a hit).
export function paintFighter(c: Ctx, id: string, w: number, h: number, P: Pose, color: string, key = KEYLINE, flash = false): void {
  const art = ART[id] ?? mannequin
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.shadowColor = LIFT_SHADOW
  c.shadowBlur = 7
  c.shadowOffsetX = 2
  c.shadowOffsetY = 4
  art(new Pen(c, 'cut', key, false), w, h, P, color)
  c.shadowColor = 'rgba(0, 0, 0, 0)'
  c.shadowBlur = 0
  // Second cut pass with no shadow covers the shadow each part cast on its neighbours.
  art(new Pen(c, 'cut', key, false), w, h, P, color)
  art(new Pen(c, 'art', key, flash), w, h, P, color)
  c.restore()
}
