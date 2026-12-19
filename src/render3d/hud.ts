import type { GameState, PlayerState } from '../sim/types'
import { charDefOf } from './defs'

// DOM HUD (rules.md §5): bottom-anchored player cards, the training last-hit readout and the result
// banner. Styles live in index.html under "HUD cards"; tokens in docs/design/visual-world.md.

// Generic display names for move ids (training last-hit readout, controls footer).
export const MOVE_NAMES: Record<string, string> = {
  jab: 'jab', ftilt: 'forward tilt', utilt: 'up tilt', dtilt: 'down tilt', dashattack: 'dash attack',
  fsmash: 'forward smash', usmash: 'up smash', dsmash: 'down smash', smash: 'smash',
  nair: 'neutral air', fair: 'forward air', bair: 'back air', uair: 'up air', dair: 'down air',
  nspecial: 'neutral special', sspecial: 'side special', uspecial: 'up special', dspecial: 'down special',
  special: 'special', dspecialLand: 'ground pound shockwave',
  jab2: 'jab 2', jab3: 'jab 3', sspecialSmash: 'side special (smash)', nspecialFire: 'neutral special shot',
  // Prem
  jabRapid: 'rapid jab', jabRapidEnd: 'rapid jab finisher',
  fsmashPlastic: 'plastic forward smash', usmashPlastic: 'plastic up smash', dsmashPlastic: 'plastic down smash',
  nairE: 'energized neutral air', fairE: 'energized forward air', bairE: 'energized back air',
  uairE: 'energized up air', dairE: 'energized down air',
  nspecialToken: 'token', nspecialParagraph: 'paragraph', nspecialOrb: 'context orb', nspecialBeam: 'full output',
  dspecialDrain: 'context drain',
  // Marco
  nspecialVacuum: 'pasta vacuum', nspecialSpit: 'vacuum spit', sspecialCatch: 'hat catch', dspecialCounter: 'marinara counter',
}

export const PLAYER_COLORS = ['#ff5a5a', '#4aa3ff', '#ffd84a', '#5de08a']

export interface HudCard {
  id: number
  name: string
  emblem: 'code' | 'square'
  color: string // player colour
  percentWhole: string
  percentTenth: string
  heat: string
  stocks: number | null // null in training
  out: boolean
  meter: HudMeter | null // Prem's Token Budget / Marco's Carb Armor; null for characters without one
}

export interface HudMeter {
  kind: 'tokens' | 'armor'
  fill: number // 0..1: the bar (tokens, or refill progress in cooldown, or armor)
  label: string
  state: 'ok' | 'cooldown' | 'broken'
}

// shortcut: a broken armor pool (0) shows 'broken' until it regenerates; the sim has no separate dizzy flag to read.
export function meterOf(p: PlayerState): HudMeter | null {
  const st = charDefOf(p.charId).stats
  if (st.tokens) {
    if (p.tokenCooldown > 0) return { kind: 'tokens', fill: 1 - p.tokenCooldown / st.tokens.cooldown, label: 'Context Limit', state: 'cooldown' }
    return { kind: 'tokens', fill: p.tokens / st.tokens.max, label: `Tokens ${p.tokens}`, state: 'ok' }
  }
  if (st.armor) {
    const fill = p.armorHp / st.armor.max
    return { kind: 'armor', fill, label: p.armorHp > 0 ? `Armor ${Math.ceil(p.armorHp / 10)}` : 'Armor broken', state: p.armorHp > 0 ? 'ok' : 'broken' }
  }
  return null
}

// Damage heat stops (percent, colour): white, yellow, orange, deep red; linear between stops.
const HEAT: [number, number[]][] = [[0, [255, 255, 255]], [35, [255, 210, 63]], [80, [255, 122, 26]], [130, [179, 18, 27]]]
const hex = (c: number[]) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

export function heatColor(pct: number): string {
  for (let i = 1; i < HEAT.length; i++) {
    const [p1, c1] = HEAT[i]
    if (pct < p1) {
      const [p0, c0] = HEAT[i - 1]
      const t = Math.max(0, (pct - p0) / (p1 - p0))
      return hex(c0.map((v, k) => v + (c1[k] - v) * t))
    }
  }
  return hex(HEAT[HEAT.length - 1][1])
}

export function hudModel(s: GameState): HudCard[] {
  return s.players.map(p => {
    const def = charDefOf(p.charId)
    return {
      id: p.id,
      name: def.name,
      emblem: p.charId === 'ekansh' ? 'code' : 'square', // Prem and Marco are temporary boxes
      color: PLAYER_COLORS[p.id % PLAYER_COLORS.length],
      percentWhole: String(Math.floor(p.percent / 10)),
      percentTenth: `.${p.percent % 10}`,
      heat: heatColor(p.percent / 10),
      stocks: s.training ? null : p.stocks,
      out: !s.training && p.stocks <= 0,
      meter: meterOf(p),
    }
  })
}

const EMBLEMS = {
  code: '<path d="M8 6 2 12l6 6M16 6l6 6-6 6M14 3l-4 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="1.5" fill="currentColor"/>',
}

// shortcut: a flat silhouette stands in for the 96² WebGLRenderTarget portrait; swap in once Task 4's model lands.
const silhouette = (fill: string) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="16" r="8" fill="${fill}"/>` +
  `<path d="M10 48c0-11 6-20 14-20s14 9 14 20z" fill="${fill}"/></svg>`

interface CardEls { fill: HTMLElement | null; mlabel: HTMLElement | null; meter: HTMLElement | null; el: HTMLElement; whole: HTMLElement; tenth: HTMLElement; pct: HTMLElement; stocks: HTMLElement[] }

function buildCard(c: HudCard, charColor: string): CardEls {
  const el = document.createElement('div')
  el.className = 'hud-card'
  el.style.setProperty('--pc', c.color)
  const stockCount = c.stocks ?? 0
  el.innerHTML =
    `<div class="hud-portrait">${silhouette(charColor)}</div>` +
    `<div class="hud-tag"><svg class="hud-emblem" viewBox="0 0 24 24" aria-hidden="true">${EMBLEMS[c.emblem]}</svg>` +
    `<span class="hud-name">P${c.id + 1} ${c.name}</span></div>` +
    `<div class="hud-pct"><span class="hud-whole"></span><span class="hud-tenth"></span><span class="hud-sign">%</span></div>` +
    `<div class="hud-stocks">${'<i></i>'.repeat(stockCount)}</div>` +
    (c.meter ? `<div class="hud-meter ${c.meter.kind}"><span class="hud-meter-label"></span><span class="hud-meter-bar"><i></i></span></div>` : '')
  const q = (sel: string) => el.querySelector(sel) as HTMLElement
  return { meter: el.querySelector('.hud-meter'), fill: el.querySelector('.hud-meter-bar i'), mlabel: el.querySelector('.hud-meter-label'), el, whole: q('.hud-whole'), tenth: q('.hud-tenth'), pct: q('.hud-pct'), stocks: [...el.querySelectorAll('.hud-stocks i')] as HTMLElement[] }
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text
}

export function mountHud(root: HTMLElement): { update(s: GameState): void } {
  const row = document.createElement('div')
  row.className = 'hud-cards'
  const lastHit = document.createElement('div')
  lastHit.className = 'hud-lasthit'
  lastHit.setAttribute('aria-live', 'polite')
  const banner = document.createElement('div')
  banner.className = 'hud-banner'
  banner.hidden = true
  banner.innerHTML = '<span></span>'
  root.append(row, lastHit, banner)
  let roster = ''
  let cards: CardEls[] = []
  return {
    update(s) {
      const model = hudModel(s)
      const key = s.players.map(p => p.charId).join() + (s.training ? ':t' : ':v')
      if (key !== roster) { // new match or new picks: the only time cards are (re)built
        roster = key
        cards = model.map((c, i) => buildCard(c, charDefOf(s.players[i].charId).color))
        row.replaceChildren(...cards.map(c => c.el))
        row.style.setProperty('--n', String(cards.length))
      }
      model.forEach((c, i) => {
        const k = cards[i]
        setText(k.whole, c.percentWhole)
        setText(k.tenth, c.percentTenth)
        if (k.pct.style.getPropertyValue('--heat') !== c.heat) k.pct.style.setProperty('--heat', c.heat)
        k.el.classList.toggle('out', c.out)
        if (c.meter && k.meter && k.fill && k.mlabel) {
          k.fill.style.transform = `scaleX(${c.meter.fill.toFixed(3)})` // transform only: no layout per frame
          setText(k.mlabel, c.meter.label)
          if (k.meter.dataset.state !== c.meter.state) k.meter.dataset.state = c.meter.state
        }
        k.stocks.forEach((st, j) => st.classList.toggle('lost', j >= (c.stocks ?? 0)))
      })
      lastHit.hidden = !s.training
      if (s.training) {
        const h = s.lastHit
        setText(lastHit, h ? `Last hit  ${MOVE_NAMES[h.move] ?? h.move} ${(h.damage / 10).toFixed(1)}%` : 'Last hit  -')
      }
      banner.hidden = !s.over
      if (s.over) setText(banner.firstElementChild as HTMLElement, s.winner === null || s.winner < 0 ? 'Draw!' : `Player ${s.winner + 1} wins!`)
    },
  }
}

const OPEN_KEY = 'smash.controls.open'

// The controls footer folds down behind an arrow button; the choice persists across reloads.
export function initControlsFold(button: HTMLButtonElement, panel: HTMLElement): void {
  const set = (open: boolean) => {
    panel.hidden = !open
    button.setAttribute('aria-expanded', String(open))
    button.setAttribute('aria-label', open ? 'Hide controls' : 'Show controls')
  }
  let open = true
  try { open = localStorage.getItem(OPEN_KEY) !== '0' } catch { /* storage blocked: default open */ }
  set(open)
  button.addEventListener('click', () => {
    open = !open
    set(open)
    try { localStorage.setItem(OPEN_KEY, open ? '1' : '0') } catch { /* storage blocked: fold still works this session */ }
  })
}
