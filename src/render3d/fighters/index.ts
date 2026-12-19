import type * as THREE from 'three'
import type { CharacterDef } from '../../characters'
import type { View3D } from '../view'
import { createBoxFighters } from './box'
import { createEkansh3D } from './ekansh3d'
import { createMarco3D } from './marco3d'
import { createPrem3D } from './prem3d'

const MODELS = new Set(['ekansh', 'prem', 'marco']) // characters with their own 3D model; the rest stay temporary boxes

export function fighterViews(r: { world: THREE.Group; fx: THREE.Group }, defs: Record<string, CharacterDef>): View3D {
  const views = [createBoxFighters(r, defs, id => MODELS.has(id)), createEkansh3D(r), createPrem3D(r), createMarco3D(r)]
  return {
    update(s, t) { for (const v of views) v.update(s, t) },
    dispose() { for (const v of views) v.dispose() },
  }
}
