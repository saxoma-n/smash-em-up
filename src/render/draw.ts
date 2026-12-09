import { CHARACTERS } from '../characters'
import { toPx } from '../sim/fixed'
import { activeHitboxes } from '../sim/moves'
import type { Stage } from '../sim/stage'
import type { GameState, PlayerState } from '../sim/types'

// Rendering only reads sim state; nothing here writes to it.

export const PLAYER_COLORS = ['#ff5a5a', '#4aa3ff', '#ffd84a', '#5de08a']
const HITBOX_RED = '#ff3c3c'
const MARGIN = 0.92 // fraction of the canvas the blast-zone-bounded stage may fill

export interface Camera { scale: number; offX: number; offY: number }

// Scales the blast-zone rectangle to fit the canvas and centres it. World px -> canvas px:
// cx = x * scale + offX (world origin is the main platform's top centre).
export function computeCamera(stage: Stage, width: number, height: number): Camera {
  const b = stage.blast
  const w = toPx(b.right - b.left)
  const h = toPx(b.bottom - b.top)
  const scale = Math.min(width / w, height / h) * MARGIN
  const midX = toPx(b.left + b.right) / 2
  const midY = toPx(b.top + b.bottom) / 2
  return { scale, offX: width / 2 - midX * scale, offY: height / 2 - midY * scale }
}

export function drawGame(ctx: CanvasRenderingContext2D, s: GameState, stage: Stage, debug: boolean): void {
  const { width, height } = ctx.canvas
  const cam = computeCamera(stage, width, height)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#14161c'
  ctx.fillRect(0, 0, width, height)
  ctx.translate(cam.offX, cam.offY)
  ctx.scale(cam.scale, cam.scale)

  // Blast zone outline.
  const b = stage.blast
  ctx.strokeStyle = '#3a2a2a'
  ctx.lineWidth = 2 / cam.scale
  ctx.strokeRect(toPx(b.left), toPx(b.top), toPx(b.right - b.left), toPx(b.bottom - b.top))

  // Platforms: solid ground is a thick slab, soft platforms are thin pass-through lines.
  for (const p of stage.platforms) {
    const x = toPx(p.x1)
    const w = toPx(p.x2 - p.x1)
    const y = toPx(p.y)
    if (p.solid) {
      ctx.fillStyle = '#5b6070'
      ctx.fillRect(x, y, w, toPx(p.depth))
      ctx.fillStyle = '#8a91a8'
      ctx.fillRect(x, y, w, 5)
    } else {
      ctx.fillStyle = '#8a91a8'
      ctx.fillRect(x, y, w, 6)
    }
  }

  for (const p of s.players) if (p.status !== 'dead') drawPlayer(ctx, p, debug, cam.scale)
  if (debug) for (const p of s.players) if (p.status !== 'dead' && p.respawn === 0) drawBoxes(ctx, p, cam.scale)
  drawProjectiles(ctx, s, debug, cam.scale)
  ctx.restore()

  if (debug) {
    ctx.save()
    ctx.fillStyle = '#9aa'
    ctx.font = '14px monospace'
    ctx.fillText(`DEBUG frame ${s.frame}`, 12, height - 12)
    ctx.restore()
  }
}

// Labels are drawn in world space, so font sizes are divided by scale to stay readable on screen.
function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, debug: boolean, scale: number): void {
  const def = CHARACTERS[p.charId]
  const w = toPx(def.stats.width)
  const h = toPx(def.stats.height)
  const x = toPx(p.x)
  const y = toPx(p.y) // feet
  const waiting = p.respawn > 0
  // Respawn wait and invulnerability both read as translucent (invuln also blinks).
  ctx.save()
  ctx.globalAlpha = waiting ? 0.35 : p.invuln > 0 && p.invuln % 6 < 3 ? 0.5 : 1
  ctx.fillStyle = p.status === 'hitstun' ? '#ffffff' : def.color
  ctx.fillRect(x - w / 2, y - h, w, h)
  // Facing marker: a small dark "eye" on the facing side.
  ctx.fillStyle = '#111'
  ctx.fillRect(x + p.facing * w * 0.2 - 3, y - h * 0.8, 6, 6)
  // Player-colour outline, so identical characters stay distinguishable.
  ctx.strokeStyle = PLAYER_COLORS[p.id % PLAYER_COLORS.length]
  ctx.lineWidth = 3
  ctx.strokeRect(x - w / 2, y - h, w, h)
  // Charging a smash: a pulsing yellow glow.
  if (p.status === 'attack' && p.charge > 0 && p.moveId !== null && def.moves[p.moveId]?.chargeFrame === p.statusFrame) {
    ctx.strokeStyle = p.charge % 8 < 4 ? '#fff27a' : '#ffb347'
    ctx.lineWidth = 5
    ctx.strokeRect(x - w / 2 - 4, y - h - 4, w + 8, h + 8)
  }
  if (p.status === 'shield') {
    const frac = Math.max(0.15, p.shield / def.stats.shieldMax)
    const r = (Math.max(w, h) / 2) * (0.7 + 0.5 * frac)
    ctx.globalAlpha = 0.4
    ctx.fillStyle = '#7fd0ff'
    ctx.beginPath()
    ctx.arc(x, y - h / 2, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'center'
  ctx.font = `bold ${16 / scale}px sans-serif`
  ctx.fillStyle = PLAYER_COLORS[p.id % PLAYER_COLORS.length]
  ctx.fillText(`P${p.id + 1} ${def.name}`, x, y - h - 10)
  if (debug) {
    ctx.font = `${11 / scale}px monospace`
    ctx.fillStyle = '#ccc'
    ctx.fillText(p.moveId ? `${p.status}:${p.moveId}` : p.status, x, y + 14)
  }
  ctx.restore()
}

// Projectiles: a disc in the owner's character colour at the box centre; with debug, the hitbox
// outlined in the move-hitbox red.
function drawProjectiles(ctx: CanvasRenderingContext2D, s: GameState, debug: boolean, scale: number): void {
  ctx.save()
  ctx.lineWidth = 2 / scale
  ctx.strokeStyle = HITBOX_RED
  for (const pr of s.projectiles) {
    const def = CHARACTERS[s.players[pr.owner].charId]
    const { w, h } = def.projectiles![pr.kind]
    ctx.fillStyle = def.color
    ctx.beginPath()
    ctx.arc(toPx(pr.x), toPx(pr.y), toPx(w) / 2, 0, Math.PI * 2)
    ctx.fill()
    if (debug) ctx.strokeRect(toPx(pr.x - w / 2), toPx(pr.y - h / 2), toPx(w), toPx(h))
  }
  ctx.restore()
}

// Debug overlay. Geometry matches sim/combat.ts: p.x/p.y are the feet, the body centre is
// (x, y - height/2), and a hitbox centre is the body centre + (facing * hb.x, hb.y).
function drawBoxes(ctx: CanvasRenderingContext2D, p: PlayerState, scale: number): void {
  const def = CHARACTERS[p.charId]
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
