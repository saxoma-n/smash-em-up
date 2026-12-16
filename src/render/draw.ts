import type { CharacterDef } from '../characters'
import { toPx } from '../sim/fixed'
import { activeHitboxes } from '../sim/moves'
import { projectileStats } from '../sim/projectiles'
import type { Stage } from '../sim/stage'
import type { GameState, PlayerState, Projectile } from '../sim/types'
import { charDef, INK, KEYLINE, LIFT_SHADOW, mix, paintFighter, type Pose } from './fighters'

// Rendering only reads sim state; nothing here writes to it.

export const PLAYER_COLORS = ['#ff5a5a', '#4aa3ff', '#ffd84a', '#5de08a']
const HITBOX_RED = '#ff3c3c'

export interface Camera { scale: number; offX: number; offY: number }
// A world-space rectangle the camera should show (px): centre and size.
export interface View { cx: number; cy: number; w: number; h: number }

const VIEW_PAD = 70 // world px kept around the stage and every fighter

// What the follow camera should frame: every platform plus every fighter in play, padded, and
// never more than the blast zone.
export function focusView(stage: Stage, s: GameState): View {
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity
  const add = (ax: number, ay: number, bx: number, by: number) => {
    x1 = Math.min(x1, ax); y1 = Math.min(y1, ay); x2 = Math.max(x2, bx); y2 = Math.max(y2, by)
  }
  for (const pl of stage.platforms) add(toPx(pl.x1), toPx(pl.y), toPx(pl.x2), toPx(pl.y + pl.depth))
  for (const p of s.players) {
    if (p.status === 'dead' || p.respawn > 0) continue
    const st = charDef(p.charId).stats
    add(toPx(p.x - st.width / 2), toPx(p.y - st.height), toPx(p.x + st.width / 2), toPx(p.y))
  }
  const b = stage.blast
  x1 = Math.max(x1 - VIEW_PAD, toPx(b.left)); x2 = Math.min(x2 + VIEW_PAD, toPx(b.right))
  y1 = Math.max(y1 - VIEW_PAD, toPx(b.top)); y2 = Math.min(y2 + VIEW_PAD, toPx(b.bottom))
  return { cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1 }
}

// Moves a view fraction t of the way to a target (the app eases the camera with this each frame).
export function lerpView(a: View, b: View, t: number): View {
  const l = (u: number, v: number) => u + (v - u) * t
  return { cx: l(a.cx, b.cx), cy: l(a.cy, b.cy), w: l(a.w, b.w), h: l(a.h, b.h) }
}

// Fits a view inside the canvas (whole view visible, centred).
export function viewCamera(v: View, width: number, height: number): Camera {
  const scale = Math.min(width / v.w, height / v.h)
  return { scale, offX: width / 2 - v.cx * scale, offY: height / 2 - v.cy * scale }
}


// The laptop lid everything is stuck on, and the stage's own stickers.
export const LID = '#2a3bb0'
const LID_EDGE = '#16206e'
export const SUN = '#ffd23f' // the walkable edge, the charge flare, the hit spark core
const TAPE = '#efe2bd'

// The camera drawGame uses: the bottom band belongs to the HUD cards (hud.ts: 86u card + 26u
// margin), so the view is fitted into the canvas above it.
export function gameCamera(v: View, width: number, height: number): Camera {
  const hudBand = 118 * Math.max(0.6, Math.min(width / 1280, height / 720))
  return viewCamera(v, width, Math.max(height / 2, height - hudBand))
}

// view defaults to the follow camera's target; the app passes an eased one.
export function drawGame(ctx: CanvasRenderingContext2D, s: GameState, stage: Stage, debug: boolean, view: View = focusView(stage, s)): void {
  const { width, height } = ctx.canvas
  const cam = gameCamera(view, width, height)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  const lid = ctx.createRadialGradient?.(width / 2, height * 0.4, 0, width / 2, height * 0.4, Math.max(width, height) * 0.75)
  if (lid) { lid.addColorStop(0, '#3348c8'); lid.addColorStop(1, LID_EDGE) }
  ctx.fillStyle = lid ?? LID
  ctx.fillRect(0, 0, width, height)
  ctx.translate(cam.offX, cam.offY)
  ctx.scale(cam.scale, cam.scale)

  drawResidue(ctx)
  // Blast zone: the dashed kiss-cut line of the sheet.
  const b = stage.blast
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = 2 / cam.scale
  ctx.setLineDash([12 / cam.scale, 9 / cam.scale])
  ctx.strokeRect(toPx(b.left), toPx(b.top), toPx(b.right - b.left), toPx(b.bottom - b.top))
  ctx.restore()

  for (const p of stage.platforms) drawPlatform(ctx, toPx(p.x1), toPx(p.y), toPx(p.x2 - p.x1), p.solid ? toPx(p.depth) : 0)

  const live = s.players.filter(p => p.status !== 'dead')
  for (const p of live) drawPlayer(ctx, p, debug, cam.scale, s.frame)
  for (const p of live) if (p.respawn === 0) drawHitSpark(ctx, p)
  if (debug) for (const p of live) if (p.respawn === 0) drawBoxes(ctx, p, cam.scale)
  drawProjectiles(ctx, s, debug, cam.scale)
  ctx.restore()

  if (debug) {
    ctx.save()
    ctx.fillStyle = '#c9d2ff'
    ctx.font = '14px monospace'
    ctx.fillText(`DEBUG frame ${s.frame}`, 12, height - 12)
    ctx.restore()
  }
}

// Ghosts of peeled-off stickers on the lid, far behind the stage: texture, never content.
function drawResidue(ctx: CanvasRenderingContext2D): void {
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)'
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)'
  ctx.lineWidth = 4
  ctx.scale(0.72, 0.72) // pulls the layout in so a few ghosts sit inside the usual camera framing
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const shapes: ((c: CanvasRenderingContext2D) => void)[] = [
    c => c.arc(-470, -300, 74, 0, Math.PI * 2),
    c => c.roundRect(360, -400, 170, 96, 26),
    c => star(c, 560, -60, 66, 28, 5, -Math.PI / 2),
    c => { c.moveTo(-240, -560); c.lineTo(-290, -470); c.lineTo(-255, -470); c.lineTo(-285, -390); c.lineTo(-205, -500); c.lineTo(-245, -500); c.lineTo(-215, -560); c.closePath() },
    c => { c.moveTo(250, -560); c.bezierCurveTo(250, -600, 200, -605, 200, -565); c.bezierCurveTo(200, -540, 235, -520, 250, -500); c.bezierCurveTo(265, -520, 300, -540, 300, -565); c.bezierCurveTo(300, -605, 250, -600, 250, -560) },
    c => c.roundRect(-640, -120, 120, 120, 60),
  ]
  for (const shape of shapes) { ctx.beginPath(); shape(ctx); ctx.fill(); ctx.stroke() }
  // A code-brace sticker outline: two curly halves.
  ctx.beginPath()
  ctx.moveTo(-575, -90); ctx.quadraticCurveTo(-600, -90, -600, -65); ctx.quadraticCurveTo(-600, -45, -615, -45); ctx.quadraticCurveTo(-600, -45, -600, -25); ctx.quadraticCurveTo(-600, 0, -575, 0)
  ctx.moveTo(-565, -90); ctx.quadraticCurveTo(-540, -90, -540, -65); ctx.quadraticCurveTo(-540, -45, -525, -45); ctx.quadraticCurveTo(-540, -45, -540, -25); ctx.quadraticCurveTo(-540, 0, -565, 0)
  ctx.stroke()
  ctx.restore()
}

// A star path of n points (outer radius r1, inner r2) centred on (x, y), first point at angle a.
function star(c: CanvasRenderingContext2D, x: number, y: number, r1: number, r2: number, n: number, a: number): void {
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1
    const ang = a + (i * Math.PI) / n
    if (i === 0) c.moveTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r)
    else c.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r)
  }
  c.closePath()
}

// Solid ground is a die-cut slab (navy, keylined, yellow walkable top, the title printed on its face);
// a soft platform is a strip of masking tape with torn ends. Both stay inside the sim's x1..x2.
function drawPlatform(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, depth: number): void {
  ctx.save()
  ctx.shadowColor = LIFT_SHADOW
  ctx.shadowBlur = 12
  ctx.shadowOffsetX = 3
  ctx.shadowOffsetY = 6
  if (depth > 0) {
    ctx.fillStyle = KEYLINE
    ctx.beginPath()
    ctx.roundRect(x - 4, y - 4, w + 8, depth + 8, 10)
    ctx.fill()
    ctx.shadowColor = 'rgba(0, 0, 0, 0)'
    ctx.fillStyle = '#1b2153'
    ctx.fillRect(x, y, w, depth)
    ctx.fillStyle = SUN
    ctx.fillRect(x, y, w, 6)
    ctx.fillStyle = '#262e6e'
    ctx.font = `${Math.round(depth * 0.62)}px "Lilita One", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('SMASH EM UP', x + w / 2, y + depth * 0.58)
  } else {
    const t = 7, z = 2.5
    ctx.fillStyle = TAPE
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w, y)
    for (let i = 1; i <= 4; i++) ctx.lineTo(x + w - (i % 2 ? z : 0), y + (t * i) / 4)
    ctx.lineTo(x, y + t)
    for (let i = 3; i >= 0; i--) ctx.lineTo(x + (i % 2 ? z : 0), y + (t * i) / 4)
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'rgba(0, 0, 0, 0)'
    ctx.fillStyle = 'rgba(150, 120, 60, 0.18)'
    ctx.fillRect(x + z, y + t - 2, w - 2 * z, 2)
  }
  ctx.restore()
}

const isCharging = (p: PlayerState, def: CharacterDef) =>
  p.status === 'attack' && p.charge > 0 && p.moveId !== null && def.moves[p.moveId]?.chargeFrame === p.statusFrame

// Attack animation: limb end points (world px, relative to the body centre, facing applied), read
// from the move data. Wind-up pulls back away from the first hitbox (held there while charging),
// active frames reach into every live hitbox (or the projectile spawn point), end lag eases back.
export function limbPoints(p: PlayerState, def: CharacterDef): { x: number; y: number }[] {
  if (p.status !== 'attack' || p.moveId === null) return []
  const m = def.moves[p.moveId]
  if (!m) return []
  const toward = (x: number, y: number) => ({ x: p.facing * toPx(x) + 0, y: toPx(y) + 0 })
  const live = activeHitboxes(p, def)
  if (live.length > 0) return live.map(h => toward(h.x, h.y))
  const aim = m.hitboxes[0] ?? m.spawn
  if (!aim) return []
  const f = p.statusFrame
  const tgt = toward(aim.x, aim.y)
  if (f >= m.startup && f < m.startup + m.active) return [tgt]
  const charging = p.charge > 0 && f === m.chargeFrame
  const k = charging ? -0.5 : f < m.startup ? (-0.5 * (f + 1)) / m.startup : 1 - (f - m.startup - m.active + 1) / (m.endlag + 1)
  const shake = charging ? (p.charge % 4 < 2 ? 1 : -1) : 0
  return [{ x: tgt.x * k + shake, y: tgt.y * k }]
}

// The ball a stored-charge special (MoveDef.chargeSpecial) holds out while charging and on the fire
// move's frames before the shot leaves: world px centre at the shot's spawn point, radius = the shot's
// half width at the current charge (so it matches the projectile it becomes). Null otherwise.
// A stored charge (not charging, free to move) shows as a dimmer, smaller ball (stored: true).
export function chargeBall(p: PlayerState, def: CharacterDef): { x: number; y: number; r: number; power: number; stored: boolean } | null {
  const cs = def.moves.nspecial?.chargeSpecial
  const fire = cs && def.moves[cs.fireMove]
  if (!cs || !fire?.spawn) return null
  const holding = p.status === 'attack' && ((p.moveId === 'nspecial' && p.statusFrame >= cs.enter) || (p.moveId === cs.fireMove && p.statusFrame < fire.spawn.frame))
  const stored = !holding && p.storedCharge > 0 && ['idle', 'run', 'jump', 'fall'].includes(p.status)
  if (!holding && !stored) return null
  const power = Math.floor((p.storedCharge * 256) / cs.max)
  const pd = def.projectiles![fire.spawn.kind]
  const { w } = projectileStats(pd, { power, age: 0, dmgScale: 256 } as Projectile)
  return {
    x: toPx(p.x + p.facing * fire.spawn.x), y: toPx(p.y - (def.stats.height >> 1) + fire.spawn.y), r: toPx(w) / 2 * (stored ? 0.6 : 1), power, stored,
  }
}

// Move effects drawn instead of the swoosh (render only), relative to the body centre with facing
// applied, px. Long thin hitboxes (4:1 or more, i.e. beams such as Ekansh's forward smash and up air)
// draw as a beam; moves in BUBBLES draw every burst fired so far as a bubble, older ones fading.
export interface MoveFx { kind: 'beam' | 'bubble'; x: number; y: number; w: number; h: number; alpha: number }
const BUBBLES = new Set(['ekansh:usmash'])
export function moveFx(p: PlayerState, def: CharacterDef): MoveFx[] {
  if (p.status !== 'attack' || p.moveId === null) return []
  const m = def.moves[p.moveId]
  if (!m) return []
  const at = (h: { x: number; y: number; w: number; h: number }, alpha: number, kind: MoveFx['kind']): MoveFx =>
    ({ kind, x: p.facing * toPx(h.x) + 0, y: toPx(h.y), w: toPx(h.w), h: toPx(h.h), alpha })
  const f = p.statusFrame
  if (BUBBLES.has(`${def.id}:${p.moveId}`)) {
    return [...m.hitboxes].filter(h => h.activeFrom <= f && f <= h.activeTo + 10).sort((a, b) => a.activeFrom - b.activeFrom)
      .map(h => at(h, f <= h.activeTo ? 1 : Math.max(0.15, 0.8 - (f - h.activeTo) * 0.08), 'bubble'))
  }
  // A beam stays up across its whole active span (its ticks are single frames), brightest on hit frames.
  const beams = m.hitboxes.filter(h => Math.max(h.w, h.h) >= 4 * Math.min(h.w, h.h))
  if (beams.length === 0 || f < Math.min(...beams.map(h => h.activeFrom)) || f > Math.max(...beams.map(h => h.activeTo))) return []
  const live = beams.filter(h => h.activeFrom <= f && f <= h.activeTo)
  if (live.length > 0) return live.map(h => at(h, 1, 'beam'))
  const last = beams.filter(h => h.activeFrom <= f).sort((a, b) => b.activeFrom - a.activeFrom)[0]
  return [at(last, 0.55, 'beam')]
}

function drawMoveFx(ctx: CanvasRenderingContext2D, fx: MoveFx[], x: number, cy: number, t: number): void {
  ctx.save()
  for (const e of fx) {
    const cx = x + e.x, cyy = cy + e.y
    ctx.globalAlpha = e.alpha
    if (e.kind === 'bubble') {
      const r = Math.min(e.w, e.h) / 2 * 0.85
      ctx.fillStyle = 'rgba(255, 70, 70, 0.35)'
      ctx.strokeStyle = '#ff4646'
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(cx, cyy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      continue
    }
    // Beam: an orange glow around a red-hot core, flickering.
    const flick = 0.85 + 0.15 * Math.sin(t * 1.7)
    ctx.fillStyle = '#ff9a3c'
    ctx.globalAlpha = e.alpha * 0.7 * flick
    ctx.beginPath(); ctx.roundRect(cx - e.w / 2, cyy - e.h / 2, e.w, e.h, Math.min(e.w, e.h) / 2); ctx.fill()
    const cw = e.w > e.h ? e.w * 0.92 : e.w * 0.4, ch = e.w > e.h ? e.h * 0.4 : e.h * 0.92
    ctx.fillStyle = '#ff2d2d'
    ctx.globalAlpha = e.alpha
    ctx.beginPath(); ctx.roundRect(cx - cw / 2, cyy - ch / 2, cw, ch, Math.min(cw, ch) / 2); ctx.fill()
  }
  ctx.restore()
}

// Compile Blast: a dark core with green code spiralling in, brighter and busier with power (0..256).
function drawBlast(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, power: number, t: number): void {
  const k = power / 256
  ctx.save()
  ctx.globalAlpha = 0.25 + 0.2 * k + 0.1 * Math.sin(t * 0.3)
  ctx.fillStyle = '#3dff7a'
  ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = '#0d2615'
  ctx.strokeStyle = '#3dff7a'
  ctx.lineWidth = Math.max(1, r * 0.12)
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  const turns = 1 + 2 * k
  ctx.lineWidth = Math.max(0.8, r * 0.08)
  ctx.beginPath()
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, a = t * 0.25 + u * turns * Math.PI * 2, rr = r * 0.85 * (1 - u)
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.stroke()
  ctx.restore()
}

// Labels are drawn in world space, so font sizes are divided by scale to stay readable on screen.
function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, debug: boolean, scale: number, t: number): void {
  const def = charDef(p.charId)
  const w = toPx(def.stats.width)
  const h = toPx(def.stats.height)
  const x = toPx(p.x)
  const y = toPx(p.y) // feet
  const cy = y - h / 2
  const waiting = p.respawn > 0
  const hurtF = p.status === 'hitstun' ? p.statusFrame : -1
  const vx = toPx(p.vx), vy = toPx(p.vy)
  // Respawn wait and dodges read as translucent; invulnerability blinks.
  const alpha = waiting ? 0.35 : p.status === 'dodge' ? 0.5 : p.invuln > 0 && p.invuln % 6 < 3 ? 0.55 : 1
  ctx.save()
  ctx.globalAlpha = alpha

  // Launch streaks trail a fighter flying in hitstun.
  const speed = Math.hypot(vx, vy)
  if (hurtF >= 0 && speed > 4) {
    const ux = -vx / speed, uy = -vy / speed
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineCap = 'round'
    for (const off of [-6, 0, 6]) {
      ctx.lineWidth = off === 0 ? 3 : 2
      ctx.beginPath()
      ctx.moveTo(x + ux * 10 - uy * off, cy + uy * 10 + ux * off)
      ctx.lineTo(x + ux * (10 + speed * 3.2) - uy * off, cy + uy * (10 + speed * 3.2) + ux * off)
      ctx.stroke()
    }
  }

  const charging = isCharging(p, def)
  const pose: Pose = {
    status: p.status, f: p.statusFrame, t, vx: vx * p.facing, vy, grounded: p.grounded,
    reach: limbPoints(p, def).map(q => ({ x: q.x * p.facing, y: q.y })),
  }
  ctx.save()
  ctx.translate(x + (hurtF >= 0 && hurtF < 5 ? (t % 2 ? 1.5 : -1.5) : 0), y)
  if (hurtF >= 0) {
    // Hard hits tumble, light ones rock back.
    const strong = p.hitstun + p.statusFrame > 24
    const ang = strong ? Math.sign(vx || p.facing) * hurtF * 0.22 : -p.facing * 0.22
    ctx.translate(0, -h / 2); ctx.rotate(ang); ctx.translate(0, h / 2)
  } else if (p.status === 'run') ctx.rotate(p.facing * 0.07)
  ctx.scale(p.facing, 1)
  const key = charging ? (p.charge % 8 < 4 ? SUN : '#fff4b0') : KEYLINE
  paintFighter(ctx, p.charId, w, h, pose, def.color, key, hurtF >= 0 && hurtF < 3)
  ctx.restore()

  const fx = waiting ? [] : moveFx(p, def)
  if (fx.length > 0) drawMoveFx(ctx, fx, x, cy, t)
  else if (!waiting) drawSwooshes(ctx, p, def, x, cy)
  const ball = waiting ? null : chargeBall(p, def)
  if (ball) {
    if (ball.stored) ctx.globalAlpha = alpha * 0.75
    drawBlast(ctx, ball.x, ball.y, ball.r, ball.power, t)
    ctx.globalAlpha = alpha
  }
  if (charging) {
    // Charge sparks orbit tighter and grow as the smash charges.
    const k = Math.min(1, p.charge / 60)
    ctx.fillStyle = SUN
    for (let i = 0; i < 5; i++) {
      const a = p.charge * 0.25 + (i * Math.PI * 2) / 5
      const r = h * (0.85 - 0.25 * k)
      ctx.beginPath()
      star(ctx, x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 2.5 + 3 * k, 1 + k, 4, a)
      ctx.fill()
    }
  }
  if (p.status === 'shield') {
    // A clear vinyl bubble: shrinks with shield HP, white rim and a highlight.
    const frac = Math.max(0.15, p.shield / def.stats.shieldMax)
    const r = (Math.max(w, h) / 2) * (0.7 + 0.5 * frac)
    ctx.fillStyle = 'rgba(150, 225, 255, 0.3)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x, cy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(x, cy, r * 0.72, Math.PI * 1.1, Math.PI * 1.4)
    ctx.stroke()
  }

  // Player tag: a small keylined chip above the head, in the player's colour.
  ctx.globalAlpha = alpha
  const pc = PLAYER_COLORS[p.id % PLAYER_COLORS.length]
  const tw = 30 / scale, th = 19 / scale, ty = y - h - 16 / scale
  ctx.fillStyle = KEYLINE
  ctx.beginPath()
  ctx.roundRect(x - tw / 2 - 2.5 / scale, ty - th / 2 - 2.5 / scale, tw + 5 / scale, th + 5 / scale, 7 / scale)
  ctx.fill()
  ctx.fillStyle = pc
  ctx.beginPath()
  ctx.roundRect(x - tw / 2, ty - th / 2, tw, th, 5 / scale)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x - 4 / scale, ty + th / 2)
  ctx.lineTo(x, ty + th / 2 + 5 / scale)
  ctx.lineTo(x + 4 / scale, ty + th / 2)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${14 / scale}px "Lilita One", sans-serif`
  ctx.fillText(`P${p.id + 1}`, x, ty + 1 / scale)
  if (debug) {
    ctx.textBaseline = 'alphabetic'
    ctx.font = `${11 / scale}px monospace`
    ctx.fillStyle = '#e4e9ff'
    ctx.fillText(p.moveId ? `${p.status}:${p.moveId}` : p.status, x, y + 14)
  }
  ctx.restore()
}

// Swoosh: a tapered crescent swung through each live hitbox, from the move's own wind-up side
// (a clockwise swing in the fighter's facing space). A hitbox on the body centre is a burst ring.
// A charged smash swings white-hot with a gold edge and a thicker blade.
function drawSwooshes(ctx: CanvasRenderingContext2D, p: PlayerState, def: CharacterDef, x: number, cy: number): void {
  const live = activeHitboxes(p, def)
  if (live.length === 0) return
  const m = def.moves[p.moveId!]
  const charged = p.charge > 0
  const accent = charged ? SUN : mix(def.color, '#ffffff', 0.35)
  ctx.save()
  ctx.lineJoin = 'round'
  for (const hb of live) {
    const dx = p.facing * toPx(hb.x), dy = toPx(hb.y)
    const r = Math.hypot(dx, dy)
    const size = Math.min(toPx(hb.w), toPx(hb.h))
    // 0 on the hitbox's first active frame, 1 on its last.
    const k = hb.activeTo > hb.activeFrom ? (p.statusFrame - hb.activeFrom) / (hb.activeTo - hb.activeFrom) : 1
    ctx.globalAlpha = 0.95 - 0.45 * k
    if (r < size * 0.35) {
      const rr = Math.max(toPx(hb.w), toPx(hb.h)) / 2 * (0.75 + 0.25 * k)
      ctx.strokeStyle = accent
      ctx.lineWidth = charged ? 6 : 4
      ctx.setLineDash([rr * 0.5, rr * 0.3])
      ctx.lineDashOffset = -p.statusFrame * 4
      ctx.beginPath()
      ctx.arc(x, cy, rr, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      continue
    }
    const end = Math.atan2(dy, dx)
    const sweep = 1.15 * (m && m.active > 1 ? 0.6 + 0.4 * Math.min(1, k + 0.3) : 1)
    const thick = Math.max(5, size * 0.55) * (charged ? 1.4 : 1)
    const N = 12
    const outer: [number, number][] = [], inner: [number, number][] = []
    for (let i = 0; i <= N; i++) {
      const u = i / N
      const a = end - p.facing * sweep * (1 - u)
      const half = (thick / 2) * Math.pow(u, 1.3)
      outer.push([x + Math.cos(a) * (r + half), cy + Math.sin(a) * (r + half)])
      inner.push([x + Math.cos(a) * (r - half), cy + Math.sin(a) * (r - half)])
    }
    ctx.beginPath()
    ctx.moveTo(outer[0][0], outer[0][1])
    for (const [px, py] of outer.slice(1)) ctx.lineTo(px, py)
    for (const [px, py] of inner.reverse()) ctx.lineTo(px, py)
    ctx.closePath()
    ctx.fillStyle = charged ? '#ffffff' : 'rgba(255, 255, 255, 0.92)'
    ctx.fill()
    ctx.strokeStyle = accent
    ctx.lineWidth = charged ? 2.5 : 1.8
    ctx.stroke()
    if (charged) {
      // Speed lines off the tip of a charged swing.
      ctx.strokeStyle = SUN
      ctx.lineWidth = 2
      ctx.beginPath()
      for (const off of [-0.25, 0, 0.25]) {
        const a = end + off
        ctx.moveTo(x + Math.cos(a) * (r + thick * 0.6), cy + Math.sin(a) * (r + thick * 0.6))
        ctx.lineTo(x + Math.cos(a) * (r + thick * 1.4), cy + Math.sin(a) * (r + thick * 1.4))
      }
      ctx.stroke()
    }
  }
  ctx.restore()
}

// Hit spark: a comic burst on the first frames of hitstun, sized by the hit's force (its total
// hitstun), set on the side the hit came from (against the launch direction).
function drawHitSpark(ctx: CanvasRenderingContext2D, p: PlayerState): void {
  if (p.status !== 'hitstun' || p.statusFrame >= 10) return
  const def = charDef(p.charId)
  const h = toPx(def.stats.height), w = toPx(def.stats.width)
  const vx = toPx(p.vx), vy = toPx(p.vy)
  const sp = Math.hypot(vx, vy) || 1
  const force = Math.min(1.6, Math.max(0.5, (p.hitstun + p.statusFrame) / 20))
  const f = p.statusFrame / 10
  const grow = 1 - Math.pow(1 - Math.min(1, f * 2.5), 3)
  const R = (7 + 11 * force) * grow * (1 - 0.35 * f)
  const sx = toPx(p.x) - (vx / sp) * w * 0.35
  const sy = toPx(p.y) - h / 2 - (vy / sp) * h * 0.2
  ctx.save()
  ctx.globalAlpha = 1 - f * f
  ctx.lineJoin = 'round'
  ctx.fillStyle = KEYLINE
  ctx.strokeStyle = '#ff7a1f'
  ctx.lineWidth = 2
  ctx.beginPath()
  star(ctx, sx, sy, R, R * 0.45, 8, p.statusFrame * 0.15)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = SUN
  ctx.beginPath()
  star(ctx, sx, sy, R * 0.55, R * 0.25, 8, p.statusFrame * 0.15 + 0.2)
  ctx.fill()
  ctx.restore()
}

// Projectiles, keyed by the owner's charId and the projectile kind. Every look starts from the
// same disc at the box centre (radius = half the box width), keylined like the fighters, with a
// fading trail behind it along its velocity.
type ProjArt = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, pr: Projectile, color: string) => void
const PROJ_ART: Record<string, ProjArt> = {
  // Spit glob: wet green with a highlight.
  gecko: (ctx, x, y, r) => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill()
  },
  // Meatball: browned bumps and a sauce cap.
  marco: (ctx, x, y, r) => {
    ctx.fillStyle = '#d93a2b'
    ctx.beginPath(); ctx.arc(x, y - r * 0.25, r * 0.7, Math.PI * 1.05, Math.PI * 1.95); ctx.fill()
    ctx.fillStyle = '#4a2214'
    for (const [a, d] of [[0.5, 0.5], [2.3, 0.55], [4, 0.4]]) { ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * d, y + Math.sin(a) * r * d, r * 0.15, 0, Math.PI * 2); ctx.fill() }
  },
  // Text spark: a dark prompt chip with lines of green "code" on it.
  prem: (ctx, x, y, r, _pr, color) => {
    ctx.fillStyle = '#0c1a16'
    ctx.beginPath(); ctx.arc(x, y, r * 0.75, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = color
    for (const [dy, len] of [[-0.3, 0.8], [0, 0.5], [0.3, 0.65]]) { ctx.beginPath(); ctx.rect(x - r * 0.45, y + r * dy - r * 0.07, r * len, r * 0.14); ctx.fill() }
  },
  // Binary orb: a screen-cyan core with a 1 and a 0 on it.
  ekansh: (ctx, x, y, r) => {
    ctx.fillStyle = '#4df3ff'
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = INK
    ctx.beginPath(); ctx.rect(x - r * 0.35, y - r * 0.3, r * 0.14, r * 0.6); ctx.fill()
    ctx.strokeStyle = INK; ctx.lineWidth = r * 0.13
    ctx.beginPath(); ctx.ellipse(x + r * 0.2, y, r * 0.17, r * 0.28, 0, 0, Math.PI * 2); ctx.stroke()
  },
}
const PROJ_COLOR: Record<string, string> = { gecko: '#8fe05a', marco: '#8a4426' }

// Projectiles: the look above per owner; with debug, the hitbox outlined in the move-hitbox red.
function drawProjectiles(ctx: CanvasRenderingContext2D, s: GameState, debug: boolean, scale: number): void {
  ctx.save()
  for (const pr of s.projectiles) {
    const id = pr.charId
    const def = charDef(id)
    const pd = def.projectiles?.[pr.kind]
    const { w, h } = pd ? projectileStats(pd, pr) : { w: 2560, h: 2560 } // charged shots draw at their real size
    const x = toPx(pr.x), y = toPx(pr.y), r = toPx(w) / 2
    if (pd?.full && def.moves.nspecial?.chargeSpecial) {
      drawBlast(ctx, x, y, r, pr.power, s.frame)
      if (debug) { ctx.lineWidth = 2 / scale; ctx.strokeStyle = HITBOX_RED; ctx.strokeRect(toPx(pr.x - w / 2), toPx(pr.y - h / 2), toPx(w), toPx(h)) }
      continue
    }
    const color = PROJ_COLOR[id] ?? def.color
    const vx = toPx(pr.vx), vy = toPx(pr.vy)
    ctx.fillStyle = color
    for (let i = 3; i >= 1; i--) {
      ctx.globalAlpha = 0.18 * (4 - i)
      ctx.beginPath()
      ctx.arc(x - vx * i * 2.2, y - vy * i * 2.2, r * (1 - i * 0.2), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.shadowColor = LIFT_SHADOW
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 3
    ctx.strokeStyle = KEYLINE
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowColor = 'rgba(0, 0, 0, 0)'
    ctx.stroke()
    PROJ_ART[id]?.(ctx, x, y, r, pr, def.color)
    if (debug) {
      ctx.lineWidth = 2 / scale
      ctx.strokeStyle = HITBOX_RED
      ctx.strokeRect(toPx(pr.x - w / 2), toPx(pr.y - h / 2), toPx(w), toPx(h))
    }
  }
  ctx.restore()
}

// Debug overlay. Geometry matches sim/combat.ts: p.x/p.y are the feet, the body centre is
// (x, y - height/2), and a hitbox centre is the body centre + (facing * hb.x, hb.y).
function drawBoxes(ctx: CanvasRenderingContext2D, p: PlayerState, scale: number): void {
  const def = charDef(p.charId)
  const cy = p.y - (def.stats.height >> 1)
  ctx.save()
  ctx.lineWidth = 2 / scale
  ctx.strokeStyle = '#3cff7a'
  const w = toPx(def.stats.width)
  const h = toPx(def.stats.height)
  ctx.strokeRect(toPx(p.x) - w / 2, toPx(cy) - h / 2, w, h)
  ctx.strokeStyle = HITBOX_RED
  ctx.fillStyle = 'rgba(255, 60, 60, 0.3)'
  for (const hb of activeHitboxes(p, def)) {
    const bx = toPx(p.x + p.facing * hb.x)
    const by = toPx(cy + hb.y)
    const bw = toPx(hb.w)
    const bh = toPx(hb.h)
    ctx.fillRect(bx - bw / 2, by - bh / 2, bw, bh)
    ctx.strokeRect(bx - bw / 2, by - bh / 2, bw, bh)
  }
  ctx.restore()
}
