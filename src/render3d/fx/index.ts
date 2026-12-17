import type { Stage } from '../../sim/stage'
import type { GameState } from '../../sim/types'
import type { Renderer3D } from '../renderer'
import type { View3D } from '../view'
import { createKoPillar } from './ko'
import { createLaunch } from './launch'
import { FxLedger } from './ledger'
import { createMoveFx } from './moves'
import { createProjectiles } from './projectiles'
import { createShield } from './shield'
import { createSparks } from './sparks'

// Every effect, fed by one FxLedger: new events go to the event views once; on a rollback every view
// fades what the rewound frames spawned.
export function createFx(r: Pick<Renderer3D, 'fx' | 'shake'>, stage: Stage): View3D {
  const ledger = new FxLedger()
  const evViews = [createSparks(r), createKoPillar(r, stage), createLaunch(r, stage, ledger)]
  const moveFx = createMoveFx(r, ledger), projectiles = createProjectiles(r, ledger), shield = createShield(r)
  const faders = [...evViews, moveFx, projectiles]
  return {
    update(s: GameState, t: number) {
      const evs = ledger.take(s)
      if (ledger.rewoundTo !== null) for (const v of faders) v.fadeAfter(ledger.rewoundTo)
      for (const v of evViews) { v.events(evs, s); v.update(s, t) }
      moveFx.update(s, t); projectiles.update(s, t); shield.update(s, t)
    },
    dispose() { for (const v of [...faders, shield]) v.dispose() },
  }
}
