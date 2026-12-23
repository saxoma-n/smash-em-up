import type { Stage } from '../../sim/stage'
import type { GameState } from '../../sim/types'
import type { Renderer3D } from '../renderer'
import type { View3D } from '../view'
import { createKoPillar } from './ko'
import { createLaunch } from './launch'
import { createMarcoFx } from './marco'
import { FxLedger, type RenderState } from './ledger'
import { createMoveFx } from './moves'
import { createPremFx } from './prem'
import { createProjectiles } from './projectiles'
import { createShield } from './shield'
import { createSparks } from './sparks'

// Every effect, fed by one FxLedger: each new event (and each tick's, when batched) goes to the event views once.
export function createFx(r: Pick<Renderer3D, 'fx' | 'shake'>, stage: Stage): View3D {
  const ledger = new FxLedger()
  const evViews = [createSparks(r), createKoPillar(r, stage), createLaunch(r, stage, ledger), createPremFx(r, ledger), createMarcoFx(r, ledger)]
  const moveFx = createMoveFx(r, ledger), projectiles = createProjectiles(r, ledger), shield = createShield(r)
  const all = [...evViews, moveFx, projectiles, shield]
  return {
    update(s: RenderState, t: number) {
      const evs = ledger.take(s)
      for (const v of evViews) { v.events(evs, s); v.update(s, t) }
      moveFx.update(s, t); projectiles.update(s, t); shield.update(s, t)
    },
    dispose() { for (const v of all) v.dispose() },
  }
}
