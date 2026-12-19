// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { MOVE_NAMES, heatColor, hudModel, initControlsFold, mountHud } from '../src/render3d/hud'
import { CHARACTERS } from '../src/characters'
import { createGame } from '../src/sim/state'

const game = (training = true) => createGame(['ekansh', 'marco'], 3, 1, { training })
// Prem's data is rewritten in parallel (Task 4): give him the Token Budget stats the HUD reads if his data lacks them.
CHARACTERS.prem.stats.tokens ??= { max: 100, cooldown: 660 }
const premGame = () => createGame(['prem', 'marco'], 3, 1, { training: true })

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

describe('meters', () => {
  it('Ekansh has none; Prem shows tokens, Marco shows armor', () => {
    const s = premGame()
    expect(hudModel(game())[0].meter).toBeNull()
    expect(hudModel(s)[0].meter).toMatchObject({ kind: 'tokens', fill: 1, state: 'ok', label: 'Tokens 100' })
    expect(hudModel(s)[1].meter).toMatchObject({ kind: 'armor', fill: 1, state: 'ok' })
  })

  it('Prem in cooldown shows Context Limit with refill progress; Marco at 0 armor is broken', () => {
    const s = premGame()
    s.players[0].tokens = 0
    s.players[0].tokenCooldown = 495 // 660 frames total
    s.players[1].armorHp = 0
    const [a, b] = hudModel(s).map(c => c.meter!)
    expect(a).toMatchObject({ state: 'cooldown', label: 'Context Limit' })
    expect(a.fill).toBeCloseTo(0.25)
    expect(b).toMatchObject({ state: 'broken', fill: 0 })
  })

  it('updates the bar by transform and text only, never rebuilding the card', () => {
    const root = document.createElement('div')
    const hud = mountHud(root)
    const s = premGame()
    hud.update(s)
    const card = root.querySelector('.hud-card')!
    const bar = card.querySelector('.hud-meter-bar i') as HTMLElement
    expect(bar.style.transform).toBe('scaleX(1)')
    s.players[0].tokens = 40
    hud.update(s)
    expect(bar.style.transform).toBe('scaleX(0.4)')
    expect(card.querySelector('.hud-meter-label')!.textContent).toBe('Tokens 40')
    s.players[0].tokenCooldown = 330
    hud.update(s)
    expect((card.querySelector('.hud-meter') as HTMLElement).dataset.state).toBe('cooldown')
    expect(root.querySelector('.hud-card')).toBe(card)
    expect(root.querySelectorAll('.hud-meter').length).toBe(2)
  })

  it('names the new Prem and Marco moves', () => {
    for (const id of ['jabRapid', 'fsmashPlastic', 'nairE', 'nspecialOrb', 'dspecialDrain', 'nspecialSpit', 'sspecialCatch', 'dspecialCounter']) expect(MOVE_NAMES[id], id).toBeTruthy()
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
