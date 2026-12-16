import type { GameState } from '../sim/types'
import { PLAYER_COLORS, SUN } from './draw'
import { charDef, IDLE_POSE, INK, KEYLINE, LIFT_SHADOW, mix, paintFighter } from './fighters'

// Generic display names for move ids (training last-hit readout, controls footer).
export const MOVE_NAMES: Record<string, string> = {
  jab: 'jab', ftilt: 'forward tilt', utilt: 'up tilt', dtilt: 'down tilt', dashattack: 'dash attack',
  fsmash: 'forward smash', usmash: 'up smash', dsmash: 'down smash', smash: 'smash',
  nair: 'neutral air', fair: 'forward air', bair: 'back air', uair: 'up air', dair: 'down air',
  nspecial: 'neutral special', sspecial: 'side special', uspecial: 'up special', dspecial: 'down special',
  special: 'special', dspecialLand: 'ground pound shockwave',
  jab2: 'jab 2', jab3: 'jab 3', sspecialSmash: 'side special (smash)', nspecialFire: 'neutral special shot',
}

const DISPLAY = '"Lilita One", sans-serif'

// Damage heat: white at 0%, sun yellow by 60%, marinara red from 120%.
export function percentColor(pct: number): string {
  return pct <= 60 ? mix('#ffffff', SUN, pct / 60) : mix(SUN, '#ff4a3d', Math.min(1, (pct - 60) / 60))
}

// A keylined sticker label: lift shadow, white die-cut border, then the face.
function label(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, face: string, u: number): void {
  ctx.save()
  ctx.shadowColor = LIFT_SHADOW
  ctx.shadowBlur = 14 * u
  ctx.shadowOffsetX = 3 * u
  ctx.shadowOffsetY = 6 * u
  ctx.fillStyle = KEYLINE
  ctx.beginPath()
  ctx.roundRect(x - 5 * u, y - 5 * u, w + 10 * u, h + 10 * u, r + 5 * u)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = face
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

// Screen-space HUD: one sticker card per player along the bottom (the fighter's portrait, name,
// damage percent heating up, stock icons in versus), the training last-hit label, the result banner.
// The percent is right-aligned on a fixed edge, so the % sign never moves as digits are added.
export function drawHud(ctx: CanvasRenderingContext2D, s: GameState): void {
  const { width, height } = ctx.canvas
  const n = s.players.length
  const slotW = width / n
  const u = Math.max(0.6, Math.min(width / 1280, height / 720)) // UI scale
  const cw = Math.min(250 * u, slotW - 24 * u), ch = 86 * u
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textBaseline = 'alphabetic'
  for (const p of s.players) {
    const def = charDef(p.charId)
    const color = PLAYER_COLORS[p.id % PLAYER_COLORS.length]
    ctx.save()
    ctx.translate(slotW * (p.id + 0.5), height - ch / 2 - 26 * u)
    ctx.rotate(p.id % 2 ? 0.022 : -0.022)
    ctx.globalAlpha = p.stocks > 0 ? 1 : 0.4
    label(ctx, -cw / 2, -ch / 2, cw, ch, 14 * u, INK, u)
    // Portrait: the fighter's own sticker standing on a disc in the player colour.
    const px = -cw / 2 + 42 * u
    ctx.fillStyle = mix(color, INK, 0.55)
    ctx.beginPath()
    ctx.arc(px, 0, 30 * u, 0, Math.PI * 2)
    ctx.fill()
    const fw = def.stats.width / 256, fh = def.stats.height / 256, k = (46 * u) / fh
    ctx.save()
    ctx.translate(px, 24 * u)
    ctx.scale(k, k)
    paintFighter(ctx, p.charId, fw, fh, { ...IDLE_POSE, t: s.frame }, def.color)
    ctx.restore()
    ctx.textAlign = 'left'
    ctx.fillStyle = color
    ctx.font = `${16 * u}px ${DISPLAY}`
    ctx.fillText(`P${p.id + 1} ${def.name.toUpperCase()}`, px + 42 * u, -ch / 2 + 26 * u)
    ctx.textAlign = 'right'
    ctx.fillStyle = percentColor(p.percent / 10)
    ctx.font = `${46 * u}px ${DISPLAY}`
    ctx.fillText(`${(p.percent / 10).toFixed(1)}%`, cw / 2 - 16 * u, ch / 2 - 14 * u)
    const size = 12 * u, gap = 6 * u
    ctx.fillStyle = color
    if (!s.training) for (let i = 0; i < p.stocks; i++) ctx.fillRect(px + 42 * u + i * (size + gap), ch / 2 - 26 * u, size, size)
    ctx.restore()
  }
  ctx.textAlign = 'center'
  if (s.training) {
    const hit = s.lastHit
    const text = hit ? `Last hit: ${MOVE_NAMES[hit.move] ?? hit.move} ${(hit.damage / 10).toFixed(1)}%` : 'Last hit: -'
    const lw = (text.length * 11 + 44) * u, lh = 40 * u // no measureText: Lilita averages ~0.5em a glyph
    label(ctx, width / 2 - lw / 2, 18 * u, lw, lh, lh / 2, INK, u)
    ctx.fillStyle = '#ffffff'
    ctx.font = `${22 * u}px ${DISPLAY}`
    ctx.fillText(text, width / 2, 18 * u + 28 * u)
  }
  if (s.over) {
    ctx.fillStyle = 'rgba(10, 14, 50, 0.55)'
    ctx.fillRect(0, 0, width, height)
    const text = s.winner === null || s.winner < 0 ? 'Draw!' : `Player ${s.winner + 1} wins!`
    const bw = (text.length * 26 + 80) * u, bh = 96 * u
    ctx.save()
    ctx.translate(width / 2, height / 2)
    ctx.rotate(-0.035)
    label(ctx, -bw / 2, -bh / 2, bw, bh, 22 * u, SUN, u)
    ctx.fillStyle = INK
    ctx.font = `${52 * u}px ${DISPLAY}`
    ctx.fillText(text, 0, 18 * u)
    ctx.restore()
    ctx.font = `${20 * u}px ${DISPLAY}`
    ctx.fillStyle = '#ffffff'
    ctx.fillText('Press R to restart', width / 2, height / 2 + 88 * u)
  }
  ctx.restore()
}
