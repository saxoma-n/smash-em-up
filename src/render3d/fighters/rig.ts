import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { CharacterDef } from '../../characters'
import type { GameState, PlayerState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import { buildFace } from './ekansh3d'
import { FACES, faceFor, type Face } from './face'
import { hitlagShake, JOINTS, poseFor, REST, type Joint, type Pose } from './pose'
import { createTrail } from './trail'

// Shared pieces for the primitive-built fighters after Ekansh (Prem, Marco): a builder for the joint
// rig and the per-slot view (pose, face, facing, foot plant, weapon trail), as ekansh3d.ts does them.

export interface Rig { root: THREE.Group; joints: Record<Joint, THREE.Object3D>; faces: Record<Face, THREE.Group>; tip: THREE.Object3D }

export const std = (name: string, color: string, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ name, color, roughness, metalness, ...extra })
export const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10)
export const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r)

export function rigBuilder(name: string) {
  const root = new THREE.Group()
  root.name = name
  const joints = {} as Record<Joint, THREE.Object3D>
  const joint = (j: Joint, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const o = new THREE.Group()
    o.name = j
    o.position.set(x, y, z)
    parent.add(o)
    joints[j] = o
    return o
  }
  const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat)
    o.position.set(x, y, z)
    o.castShadow = true
    parent.add(o)
    return o
  }
  const group = (n: string, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group()
    g.name = n
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  // The four face states on a head whose skull is a radius-5.3 sphere at y 3.8 (Ekansh's head space).
  const faces = (head: THREE.Object3D, dark: THREE.Material, white: THREE.Material) => {
    const out = {} as Record<Face, THREE.Group>
    for (const f of FACES) { out[f] = group(`face-${f}`, head); buildFace(f, out[f], dark, white) }
    return out
  }
  return { root, joints, joint, mesh, group, faces }
}

export function applyPose(joints: Record<Joint, THREE.Object3D>, pose: Pose): void {
  for (const j of JOINTS) { const r = pose[j]; if (r) joints[j].rotation.set(r[0], r[1], r[2]) }
}
export const restPose = (joints: Record<Joint, THREE.Object3D>) => applyPose(joints, REST)

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3()

// Every player of one character as a posed model. frame() sets the character's own parts (props shown
// per move or state) and returns the trail colour for this frame. Render only: never writes state.
export function createRigView<M extends Rig>(r: { world: THREE.Group; fx: THREE.Group }, charId: string, opts: {
  build: () => M
  frame: (m: M, p: PlayerState, def: CharacterDef, t: number) => string
  yaw: number // body turn toward the camera
  headYaw: number
}): View3D {
  const slots: ({ model: M; trail: ReturnType<typeof createTrail> } | null)[] = []
  const drop = (i: number) => {
    const sl = slots[i]
    if (!sl) return
    r.world.remove(sl.model.root)
    r.fx.remove(sl.trail.mesh)
    sl.model.root.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
    sl.trail.mesh.geometry.dispose()
    ;(sl.trail.mesh.material as THREE.Material).dispose()
    slots[i] = null
  }
  return {
    update(s: GameState, t: number) {
      s.players.forEach((p, i) => {
        if (p.charId !== charId) { drop(i); return }
        if (!slots[i]) {
          slots[i] = { model: opts.build(), trail: createTrail(8) }
          r.world.add(slots[i]!.model.root)
          r.fx.add(slots[i]!.trail.mesh)
        }
        const { model, trail } = slots[i]!
        const def = charDefOf(p.charId)
        model.root.visible = p.status !== 'dead' && p.respawn === 0 // no lights in these models, so the root can hide
        if (!model.root.visible) { trail.push(0, 0, 0, false); return }
        applyPose(model.joints, poseFor(p, def, t))
        model.joints.neck.rotation.y = -opts.headYaw
        const face = faceFor(p)
        for (const f of FACES) model.faces[f].visible = f === face
        const color = opts.frame(model, p, def, t)
        const w = toWorld(p.x, p.y)
        const shake = p.status === 'hitstun' ? hitlagShake(p, s.frame) : { x: 0, y: 0 }
        model.root.position.set(w.x + shake.x, w.y + shake.y, 0)
        model.root.scale.x = p.facing
        model.root.rotation.y = -opts.yaw * p.facing
        model.root.updateMatrixWorld(true)
        if (p.grounded) { // crouches bend the legs: keep the lower foot planted
          const lo = Math.min(model.joints.footL.getWorldPosition(tmp).y, model.joints.footR.getWorldPosition(tmp2).y)
          model.root.position.y += w.y + shake.y + 1 - lo
          model.root.updateMatrixWorld(true)
        }
        const m = p.status === 'attack' && p.moveId ? def.moves[p.moveId] : undefined
        const active = !!m && m.hitboxes.length > 0 && p.statusFrame >= m.startup && p.statusFrame < m.startup + m.active
        ;(trail.mesh.material as THREE.MeshBasicMaterial).color.set(color)
        model.tip.getWorldPosition(tmp)
        trail.push(tmp.x, tmp.y, tmp.z, active)
      })
      for (let i = s.players.length; i < slots.length; i++) drop(i)
    },
    dispose() { for (let i = 0; i < slots.length; i++) drop(i) },
  }
}
