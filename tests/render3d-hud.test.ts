// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { heatColor, hudModel, initControlsFold, mountHud } from '../src/render3d/hud'
import { createGame } from '../src/sim/state'

const game = (training = true) => createGame(['ekansh', 'marco'], 3, 1, { training })

describe('hudModel', () => {
  it('hudModel splits 123 tenths into "12" and ".3"', () => {
    const s = game()
    s.players[0].percent = 123
    const c = hudModel(s)[0]
    expect([c.percentWhole, c.percentTenth]).toEqual(['12', '.3'])
    expect(c.name).toBe('Ekansh')
    expect(c.emblem).toBe('code')
    expect(hudModel(s)[1].emblem).toBe('square')
  })

  it('heat is white at 0, yellow by 35%, orange by 80%, deep red by 130% and beyond', () => {
    expect(heatColor(0)).toBe('#ffffff')
    expect(heatColor(35)).toBe('#ffd23f')
    expect(heatColor(80)).toBe('#ff7a1a')
    expect(heatColor(130)).toBe('#b3121b')
    expect(heatColor(999)).toBe('#b3121b')
    expect(heatColor(57.5)).not.toBe(heatColor(35)) // interpolated between stops
    const s = game()
    s.players[0].percent = 1300
    expect(hudModel(s)[0].heat).toBe('#b3121b')
  })

  it('stocks are null in training', () => {
    expect(hudModel(game(true))[0].stocks).toBeNull()
    expect(hudModel(game(false))[0].stocks).toBe(3)
  })

  it("a dead player's card is out", () => {
    const s = game(false)
    s.players[1].stocks = 0
    expect(hudModel(s).map(c => c.out)).toEqual([false, true])
  })
})

describe('mountHud', () => {
  it('mountHud renders one card per player and updates the percent text without rebuilding the card', () => {
    const root = document.createElement('div')
    const hud = mountHud(root)
    const s = game()
    hud.update(s)
    const cards = root.querySelectorAll('.hud-card')
    expect(cards.length).toBe(2)
    const whole = cards[0].querySelector('.hud-whole')!
    s.players[0].percent = 456
    hud.update(s)
    expect(root.querySelectorAll('.hud-card')[0]).toBe(cards[0])
    expect(cards[0].querySelector('.hud-whole')).toBe(whole)
    expect(whole.textContent).toBe('45')
    expect(cards[0].querySelector('.hud-tenth')!.textContent).toBe('.6')
  })

  it('shows the training last hit and the result banner', () => {
    const root = document.createElement('div')
    const hud = mountHud(root)
    const s = game(false)
    s.lastHit = { attacker: 0, target: 1, move: 'fsmash', damage: 140 }
    s.training = true
    hud.update(s)
    expect(root.querySelector('.hud-lasthit')!.textContent).toContain('forward smash 14.0%')
    s.training = false
    s.over = true
    s.winner = 0
    hud.update(s)
    expect((root.querySelector('.hud-lasthit') as HTMLElement).hidden).toBe(true)
    const banner = root.querySelector('.hud-banner') as HTMLElement
    expect(banner.hidden).toBe(false)
    expect(banner.textContent).toContain('Player 1 wins!')
  })
})

describe('controls footer fold', () => {
  beforeEach(() => localStorage.clear())
  const dom = () => {
    document.body.innerHTML = '<button id="t" aria-controls="controls"></button><footer id="controls"></footer>'
    return [document.getElementById('t') as HTMLButtonElement, document.getElementById('controls')!] as const
  }

  it('the footer fold button toggles aria-expanded, hides the footer, and the choice survives a reload (localStorage)', () => {
    let [btn, footer] = dom()
    initControlsFold(btn, footer)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(footer.hidden).toBe(false)
    btn.click()
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(footer.hidden).toBe(true)
    expect(localStorage.getItem('smash.controls.open')).toBe('0')
    ;[btn, footer] = dom() // reload
    initControlsFold(btn, footer)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(footer.hidden).toBe(true)
    btn.click()
    expect(footer.hidden).toBe(false)
    expect(localStorage.getItem('smash.controls.open')).toBe('1')
  })
})

describe('MOVE_NAMES (moved from the Canvas HUD)', () => {
  it('has a readable, unique name for every MOVE_ID', async () => {
    const { MOVE_NAMES } = await import('../src/render3d/hud')
    const { MOVE_IDS } = await import('../src/characters/types')
    for (const id of [...MOVE_IDS, 'smash', 'special']) expect(MOVE_NAMES[id], id).toMatch(/^[a-z][a-z ]+$/)
    expect(MOVE_NAMES.fsmash).toBe('forward smash')
    expect(new Set(Object.values(MOVE_NAMES)).size).toBe(Object.keys(MOVE_NAMES).length)
  })
})
