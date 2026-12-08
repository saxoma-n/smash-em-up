import { CHARACTERS } from '../characters'
import type { GameState } from '../sim/types'
import { PLAYER_COLORS } from './draw'

// Screen-space HUD: percent and stock icons per player along the bottom, and the result banner.
export function drawHud(ctx: CanvasRenderingContext2D, s: GameState): void {
  const { width, height } = ctx.canvas
  const n = s.players.length
  const slotW = width / n
  const u = Math.max(0.6, Math.min(width / 1280, height / 720)) // UI scale
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textAlign = 'center'
  for (const p of s.players) {
    const cx = slotW * (p.id + 0.5)
    const color = PLAYER_COLORS[p.id % PLAYER_COLORS.length]
    const top = height - 110 * u
    ctx.globalAlpha = p.stocks > 0 ? 1 : 0.4
    ctx.fillStyle = color
    ctx.font = `bold ${16 * u}px sans-serif`
    ctx.fillText(`P${p.id + 1} ${CHARACTERS[p.charId].name}`, cx, top)
    ctx.fillStyle = '#fff'
    ctx.font = `bold ${44 * u}px sans-serif`
    ctx.fillText(`${p.percent}%`, cx, top + 48 * u)
    const size = 14 * u
    const gap = 6 * u
    const rowW = p.stocks * size + (p.stocks - 1) * gap
    ctx.fillStyle = color
    for (let i = 0; i < p.stocks; i++) ctx.fillRect(cx - rowW / 2 + i * (size + gap), top + 62 * u, size, size)
  }
  ctx.globalAlpha = 1
  if (s.over) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.fillRect(0, height / 2 - 70 * u, width, 140 * u)
    ctx.fillStyle = '#fff'
    ctx.font = `bold ${48 * u}px sans-serif`
    ctx.fillText(s.winner === null || s.winner < 0 ? 'Draw!' : `Player ${s.winner + 1} wins!`, width / 2, height / 2 + 8 * u)
    ctx.font = `${20 * u}px sans-serif`
    ctx.fillStyle = '#ccc'
    ctx.fillText('Press R to restart', width / 2, height / 2 + 48 * u)
  }
  ctx.restore()
}
