import * as THREE from 'three'
import type { PlayerState } from '../../sim/types'
import { withRim } from '../rim'
import { brushedMetal, scuffedLeather, wovenFabric } from '../textures'
import type { View3D } from '../view'
import { capsule, createRigView, rbox, restPose, rigBuilder, std, type Rig } from './rig'

export interface MarcoModel extends Rig {
  hat: THREE.Object3D
  pastaMaker: THREE.Object3D
  pack: THREE.Object3D // the rigatoni propeller pack
  rotor: THREE.Object3D
}

// hatOff arrives with Task 1; until then the hat reads as on.
export const marcoHatOn = (p: PlayerState) => ((p as Partial<{ hatOff: number }>).hatOff ?? 0) === 0

// Marco built from primitives: a big round chef (feet at y = 0, facing +x), a doughy belly in a white
// double-breasted jacket with a red apron, short thick limbs, a moustache and a towering chef's hat.
// Head 1.35x, fists and boots 1.4x. Joint conventions follow pose.ts; `lid` is an unused stub here.
export function buildMarcoModel(): MarcoModel {
  const m = {
    jacket: std('chefJacket', '#f3efe6', 0.9), apron: std('apron', '#d9483b', 0.85), trim: std('apronTrim', '#8e2a22', 0.9),
    trousers: std('checkTrousers', '#3a3a44', 0.85), skin: std('skin', '#e0a07a', 0.6), hair: std('hair', '#3a2418', 0.7),
    hat: std('chefHat', '#fbfaf6', 0.95), button: std('buttons', '#2a2a30', 0.4, 0.5), scarf: std('neckerchief', '#d9483b', 0.8),
    leather: std('bootLeather', '#2b211c', 0.5), sole: std('bootSole', '#111', 0.9), metal: std('pastaMakerMetal', '#c9ced6', 0.3, 0.7),
    pasta: std('rigatoni', '#f0c24e', 0.7), pastaDark: std('rigatoniRidge', '#c8952e', 0.8),
    face: std('faceDecal', '#1b1220', 0.5, 0, { emissive: '#1b1220', emissiveIntensity: 0.3 }), white: std('faceWhite', '#f4f1ea', 0.4, 0, { emissive: '#ffffff', emissiveIntensity: 0.25 }),
  }
  const fabric = wovenFabric(64), leather = scuffedLeather(64), metal = brushedMetal(64)
  for (const t of Object.values(fabric)) t.repeat.set(3, 3) // big round surfaces: keep the weave fine
  for (const [mat, maps] of [[m.jacket, fabric], [m.apron, fabric], [m.trousers, fabric], [m.hat, fabric], [m.scarf, fabric], [m.leather, leather], [m.metal, metal]] as const) Object.assign(mat, maps)
  for (const mat of [m.jacket, m.apron, m.trousers, m.skin, m.hat, m.leather, m.metal, m.pasta]) withRim(mat, '#9fc4ff')
  const { root, joints, joint, mesh, group, faces: faceSet } = rigBuilder('marco')

  // Torso: a round belly (the silhouette) with the apron over its front, a broad chest above it.
  const pelvis = joint('pelvis', root, 0, 16, 0)
  mesh(pelvis, rbox(15, 7, 18, 3.4), m.trousers, 0, 0, 0)
  const spine = joint('spine', pelvis, 0, 3, 0)
  mesh(spine, new THREE.SphereGeometry(13, 28, 20), m.jacket, 0.8, 6.5, 0).scale.set(1, 0.95, 0.95)
  // Apron: a front cap of the belly sphere, lower half, slightly proud of the jacket.
  const apron = mesh(spine, new THREE.SphereGeometry(13.35, 24, 12, Math.PI - 1.0, 2.0, Math.PI * 0.42, Math.PI * 0.44), m.apron, 0.8, 6.5, 0)
  apron.scale.set(1, 0.95, 0.95)
  ;(apron.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  mesh(spine, new THREE.TorusGeometry(12.9, 0.45, 6, 32), m.trim, 0.8, 8.2, 0).rotation.x = Math.PI / 2 // apron string
  const chest = joint('chest', spine, 0, 10, 0)
  mesh(chest, new THREE.SphereGeometry(11.2, 24, 16), m.jacket, 0, 3.8, 0).scale.set(0.95, 0.85, 1)
  for (const [y, zz] of [[2, 3.2], [5, 3.6], [8, 3.4]] as const) for (const s of [-1, 1]) mesh(chest, new THREE.SphereGeometry(0.75, 8, 6), m.button, 10.1 - y * 0.25, y - 0.5, zz * s)
  const neck = joint('neck', chest, 0, 10, 0)
  mesh(neck, new THREE.TorusGeometry(3.4, 1.4, 8, 16), m.scarf, 0.4, 0, 0).rotation.x = Math.PI / 2
  mesh(neck, new THREE.ConeGeometry(2.2, 4, 3), m.scarf, 3.6, -1.6, 0).rotation.z = Math.PI // the knot's tail
  mesh(neck, new THREE.CylinderGeometry(3, 3.4, 2.5, 10), m.skin, 0, 0.6, 0)

  // Head (1.35x): round cheeks, a big curled moustache, sideburns under the hat, the four face states.
  const head = joint('head', neck, 0, 1.2, 0)
  head.scale.setScalar(1.35)
  mesh(head, new THREE.SphereGeometry(5.3, 24, 18), m.skin, 0, 3.8, 0).scale.set(1, 0.95, 1.05)
  mesh(head, new THREE.SphereGeometry(1.25, 10, 8), m.skin, 5.3, 3.3, 0) // nose
  for (const s of [-1, 1]) {
    const tache = mesh(head, new THREE.CapsuleGeometry(0.85, 2.6, 4, 8), m.hair, 5.1, 2.5, 1.7 * s)
    tache.rotation.set(0.95 * s, 0, 0)
    mesh(head, new THREE.SphereGeometry(0.75, 8, 6), m.hair, 4.6, 2.0, 3.3 * s) // curled ends
    mesh(head, rbox(1.4, 3.2, 1, 0.4), m.hair, 0.6, 4.6, 5.0 * s) // sideburns
    mesh(head, new THREE.SphereGeometry(1.1, 10, 8), m.skin, -0.2, 3.8, 5.4 * s).scale.set(0.6, 1, 0.5)
  }
  const faces = faceSet(head, m.face, m.white)
  // The oversized chef's hat: a pleated band and a big puffed crown.
  const hat = group('chefHat', head, -0.6, 7.6, 0)
  mesh(hat, new THREE.CylinderGeometry(5.4, 5.2, 4.2, 16, 1, true), m.hat, 0, 1.4, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    mesh(hat, new THREE.SphereGeometry(3.2, 12, 10), m.hat, 3.4 * Math.cos(a), 6.2, 3.4 * Math.sin(a))
  }
  mesh(hat, new THREE.SphereGeometry(5.4, 16, 12), m.hat, 0, 7.6, 0).scale.set(1, 0.8, 1)

  // Arms: short and thick, rolled sleeves, oversized fists (1.4x).
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const sh = joint(`shoulder${side}`, chest, 0, 6.5, 11 * zs)
    mesh(sh, capsule(3.6, 6), m.jacket, 0, -4.3, 0)
    const el = joint(`elbow${side}`, sh, 0, -9, 0)
    mesh(el, new THREE.CylinderGeometry(3.7, 3.7, 2, 12), m.jacket, 0, -0.6, 0) // rolled cuff
    mesh(el, capsule(3, 5.2), m.skin, 0, -4.3, 0)
    const hand = joint(`hand${side}`, el, 0, -9, 0)
    hand.scale.setScalar(1.4)
    mesh(hand, new THREE.SphereGeometry(2.3, 12, 10), m.skin, 0, -1.3, 0).scale.set(1.05, 1, 0.95)
  }
  const tip = group('fistTip', joints.handR, 0, -2, 0)

  // The handheld pasta maker (neutral special): a chrome body with a crank, its nozzle along the forearm.
  const pastaMaker = group('pastaMaker', joints.handR, 0, -1.5, 0)
  pastaMaker.scale.setScalar(1 / 1.4)
  mesh(pastaMaker, rbox(6, 8, 6, 1.2), m.metal, 0, -3, 0)
  mesh(pastaMaker, new THREE.CylinderGeometry(1.6, 2.4, 6, 12), m.metal, 0, -9.5, 0)
  mesh(pastaMaker, new THREE.TorusGeometry(1.5, 0.35, 6, 14), m.pastaDark, 0, -12.6, 0).rotation.x = Math.PI / 2
  mesh(pastaMaker, rbox(0.8, 0.8, 5, 0.3), m.button, -3, -2, 3.5)
  mesh(pastaMaker, new THREE.SphereGeometry(1, 8, 6), m.apron, -3, -2, 6.2) // crank knob

  // The rigatoni propeller pack (up special): a pack on his back, a mast, two crossed rigatoni rotors.
  const pack = group('propellerPack', chest, -9.5, 2, 0)
  mesh(pack, rbox(5, 10, 12, 1.6), m.metal, 0, 0, 0)
  mesh(pack, new THREE.CylinderGeometry(0.8, 0.8, 12, 8), m.metal, 0, 10, 0)
  const rotor = group('rotor', pack, 0, 16, 0)
  for (const a of [0, Math.PI / 2]) {
    const tube = mesh(rotor, new THREE.CylinderGeometry(1.8, 1.8, 26, 14, 1, true), m.pasta, 0, 0, 0)
    tube.rotation.set(Math.PI / 2, 0, 0)
    tube.rotation.order = 'YXZ'
    tube.rotation.y = a
    ;(tube.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    for (const d of [-9, -3, 3, 9]) {
      const ridge = mesh(rotor, new THREE.TorusGeometry(1.85, 0.25, 5, 14), m.pastaDark, Math.sin(a) * d, 0, Math.cos(a) * d)
      ridge.rotation.y = a
    }
  }
  joint('lid', chest, 0, 0, 0) // the Joint contract: Marco has no hinge

  // Legs: short, thick check trousers, oversized boots (1.4x).
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const hip = joint(`hip${side}`, pelvis, 0, -1, 5 * zs)
    mesh(hip, capsule(3.9, 2.5), m.trousers, 0, -3.5, 0)
    const knee = joint(`knee${side}`, hip, 0, -7, 0)
    mesh(knee, capsule(3.3, 2.5), m.trousers, 0, -3.5, 0)
    const foot = joint(`foot${side}`, knee, 0, -7, 0)
    foot.scale.setScalar(1.4)
    mesh(foot, rbox(6.6, 1, 4.8, 0.35), m.sole, 1.1, -0.3, 0)
    mesh(foot, rbox(6, 2.6, 4.4, 1.1), m.leather, 1.0, 1.3, 0)
  }
  restPose(joints)
  return { root, joints, faces, tip, hat, pastaMaker, pack, rotor }
}

export function createMarco3D(r: { world: THREE.Group; fx: THREE.Group }): View3D {
  return createRigView(r, 'marco', {
    build: buildMarcoModel, yaw: 0.5, headYaw: 0.55,
    frame(model, p, _def, t) {
      const move = p.status === 'attack' ? p.moveId ?? '' : ''
      model.hat.visible = marcoHatOn(p)
      model.pastaMaker.visible = move.startsWith('nspecial')
      model.pack.visible = move === 'uspecial'
      model.rotor.rotation.y = t * 40
      return '#ffd27a'
    },
  })
}
