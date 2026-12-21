import * as THREE from 'three'
import type { PlayerState } from '../../sim/types'
import { PREM_SCALE } from '../../characters/prem'
import { withRim } from '../rim'
import { brushedMetal, scuffedLeather, wovenFabric } from '../textures'
import type { View3D } from '../view'
import { capsule, createRigView, rbox, restPose, rigBuilder, std, type Rig } from './rig'

export interface PremModel extends Rig {
  blade: THREE.Object3D // the energized cursor blade
  plastic: THREE.Object3D // the short plastic stylus (token cooldown, plastic moves)
  tablet: THREE.Object3D // the floating prompt tablet
  tabletGlow: THREE.MeshStandardMaterial
}

const BLADE = 30 // blade length past the grip (units); the plastic stylus is a stub
const PLASTIC_TIP = 12
// Moves that use the plastic stylus even with tokens to spend (prem.md: ground normals and plain aerials).
const PLASTIC_MOVES = new Set(['jab', 'jab2', 'jabRapid', 'jabRapidEnd', 'ftilt', 'utilt', 'dtilt', 'dashattack',
  'fsmashPlastic', 'usmashPlastic', 'dsmashPlastic', 'nair', 'fair', 'bair', 'uair', 'dair'])

// tokenCooldown arrives with Task 1; until then it reads as 0 (energized).
const cooldownOf = (p: PlayerState) => (p as Partial<{ tokenCooldown: number }>).tokenCooldown ?? 0
export const premEnergized = (p: PlayerState) =>
  cooldownOf(p) === 0 && !(p.status === 'attack' && p.moveId !== null && PLASTIC_MOVES.has(p.moveId))

// Prem built from primitives: a lean figure about 53 units tall (feet at y = 0, facing +x) in a long
// terracotta coat, holding a long cursor stylus in the right hand, a prompt tablet floating beside him.
// Head 1.25x, hands and feet 1.4x. Joint conventions follow pose.ts; `lid` is an unused stub here.
export function buildPremModel(): PremModel {
  const m = {
    coat: std('coat', '#c96a3f', 0.85), coatDark: std('coatTrim', '#8a3f22', 0.9), shirt: std('shirt', '#ede4d3', 0.9),
    trousers: std('trousers', '#25262e', 0.8), skin: std('skin', '#a8714c', 0.6), hair: std('hair', '#120d0b', 0.7),
    leather: std('bootLeather', '#3b2a22', 0.55), sole: std('bootSole', '#16130f', 0.9),
    metal: std('stylusGrip', '#4a4f5c', 0.3, 0.7), plastic: std('plasticStylus', '#9aa0a8', 0.55),
    blade: std('cursorBlade', '#bfe9ff', 0.2, 0, { emissive: '#2fb4ff', emissiveIntensity: 3.2 }),
    face: std('faceDecal', '#1b1220', 0.5, 0, { emissive: '#1b1220', emissiveIntensity: 0.3 }), white: std('faceWhite', '#f4f1ea', 0.4, 0, { emissive: '#ffffff', emissiveIntensity: 0.25 }),
    headset: std('headset', '#1d1f26', 0.4, 0.4), led: std('headsetLed', '#ff9a5a', 0.4, 0, { emissive: '#ff8a40', emissiveIntensity: 2.4 }),
    glass: new THREE.MeshPhysicalMaterial({ name: 'tabletGlass', color: '#bfe6ff', roughness: 0.08, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
    text: std('tabletText', '#ffffff', 0.5, 0, { emissive: '#ffb27a', emissiveIntensity: 2.2 }),
  }
  const fabric = wovenFabric(64), leather = scuffedLeather(64), metal = brushedMetal(64)
  for (const [mat, maps] of [[m.coat, fabric], [m.coatDark, fabric], [m.shirt, fabric], [m.trousers, fabric], [m.leather, leather], [m.metal, metal]] as const) Object.assign(mat, maps)
  for (const mat of [m.coat, m.coatDark, m.shirt, m.trousers, m.skin, m.hair, m.leather, m.metal, m.plastic]) withRim(mat, '#9fc4ff')
  const { root, joints, joint, mesh, group, faces: faceSet } = rigBuilder('prem')

  // Torso: narrow hips, a slim chest in an open coat over a light shirt, coat tails to the knees.
  // Everything hangs off a body scaled to his tall build (PREM_SCALE, as his sim geometry).
  const body = group('body', root)
  body.scale.setScalar(PREM_SCALE)
  const pelvis = joint('pelvis', body, 0, 22, 0)
  mesh(pelvis, rbox(8, 6, 9.5, 2.2), m.trousers, 0, -0.5, 0)
  // Coat skirt to the knees, open at the front: the long lean line of the silhouette.
  const skirt = mesh(pelvis, new THREE.CylinderGeometry(5.4, 7, 11, 16, 1, true, Math.PI * 0.2, Math.PI * 1.6), m.coat, -0.4, -5, 0)
  skirt.rotation.y = -Math.PI / 2 // the opening faces +x
  ;(skirt.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  const spine = joint('spine', pelvis, 0, 3, 0)
  mesh(spine, rbox(8.5, 7.5, 10, 2.6), m.coat, 0, 2.3, 0)
  mesh(spine, rbox(9, 1.6, 10.5, 0.7), m.coatDark, 0, -0.8, 0) // belt line
  const chest = joint('chest', spine, 0, 7, 0)
  mesh(chest, rbox(10, 11, 11.5, 3.4), m.coat, 0, 3.6, 0)
  mesh(chest, rbox(1, 9, 4.2, 0.4), m.shirt, 4.9, 3.8, 0) // shirt in the open front
  for (const s of [-1, 1]) mesh(chest, rbox(0.9, 9.5, 1.4, 0.4), m.coatDark, 5.1, 4, 2.6 * s).rotation.x = 0.18 * s // lapels
  mesh(chest, rbox(7, 3.2, 10, 1.4), m.coatDark, -0.6, 9.6, 0) // high collar
  const neck = joint('neck', chest, 0, 8, 0)
  mesh(neck, new THREE.CylinderGeometry(1.9, 2.1, 3.5, 10), m.skin, 0, 0.6, 0)

  // Head (1.25x): swept-up spiky hair, a headset with a warm LED mic, the four face states.
  const head = joint('head', neck, 0, 1.5, 0)
  head.scale.setScalar(1.25)
  mesh(head, new THREE.SphereGeometry(5.3, 24, 18), m.skin, 0, 3.8, 0)
  mesh(head, new THREE.SphereGeometry(5.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), m.hair, -1.2, 4.1, 0)
  for (const [x, y, rz] of [[2.4, 8.6, -0.9], [0.4, 9.6, -0.5], [-1.8, 9.4, 0], [-3.8, 8.2, 0.5]]) {
    const spike = mesh(head, new THREE.ConeGeometry(1.9, 4.6, 8), m.hair, x, y, 0)
    spike.rotation.z = rz
  }
  mesh(head, new THREE.SphereGeometry(0.8, 10, 8), m.skin, 5.2, 3.3, 0) // nose
  for (const s of [-1, 1]) mesh(head, new THREE.SphereGeometry(1.1, 10, 8), m.skin, -0.2, 3.8, 5.2 * s).scale.set(0.6, 1, 0.5)
  mesh(head, new THREE.TorusGeometry(5.9, 0.35, 6, 20, Math.PI), m.headset, -0.3, 4, 0).rotation.y = Math.PI / 2
  mesh(head, new THREE.CylinderGeometry(1.4, 1.4, 0.9, 12), m.headset, -0.3, 3.8, 5.6).rotation.x = Math.PI / 2
  const mic = mesh(head, rbox(5.2, 0.45, 0.45, 0.2), m.headset, 2.0, 1.8, 5.5)
  mic.rotation.z = -0.35
  mesh(head, new THREE.SphereGeometry(0.55, 8, 6), m.led, 4.5, 0.9, 5.4)
  const faces = faceSet(head, m.face, m.white)

  // Arms: coat sleeves, oversized hands (1.4x).
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const sh = joint(`shoulder${side}`, chest, 0, 7.5, 6 * zs)
    mesh(sh, capsule(2, 6), m.coat, 0, -4.5, 0)
    const el = joint(`elbow${side}`, sh, 0, -9, 0)
    mesh(el, capsule(1.8, 5.2), m.coat, 0, -3.6, 0)
    mesh(el, new THREE.CylinderGeometry(2.05, 2.05, 1.4, 10), m.coatDark, 0, -7.2, 0)
    const hand = joint(`hand${side}`, el, 0, -8.5, 0)
    hand.scale.setScalar(1.4)
    mesh(hand, new THREE.SphereGeometry(1.6, 12, 10), m.skin, 0, -1.1, 0).scale.set(1, 1.15, 0.8)
  }

  // The cursor stylus, gripped in the right hand and pointing along the forearm (-y): a grip, then either
  // the energized I-beam blade (an emissive core in an additive glow, capped like a text cursor) or a stub.
  const stylus = group('stylus', joints.handR, 0, -1.2, 0)
  stylus.scale.setScalar(1 / 1.4)
  mesh(stylus, new THREE.CylinderGeometry(0.9, 1.1, 7, 10), m.metal, 0, -1.5, 0)
  mesh(stylus, rbox(1.4, 1.2, 5, 0.4), m.metal, 0, -5.2, 0) // guard
  const blade = group('stylusBlade', stylus, 0, -5.8, 0)
  mesh(blade, rbox(1.1, BLADE, 1.6, 0.5), m.blade, 0, -BLADE / 2, 0).castShadow = false
  mesh(blade, rbox(1.1, 1, 4.4, 0.4), m.blade, 0, -BLADE, 0).castShadow = false // the cursor's end cap
  const glow = new THREE.Mesh(rbox(3.2, BLADE + 3, 3.8, 1.4), new THREE.MeshBasicMaterial({ name: 'bladeGlow', color: '#2c8cff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }))
  glow.position.y = -BLADE / 2
  blade.add(glow)
  const plastic = group('stylusPlastic', stylus, 0, -5.8, 0)
  mesh(plastic, new THREE.CylinderGeometry(0.75, 0.75, PLASTIC_TIP - 3, 10), m.plastic, 0, -(PLASTIC_TIP - 3) / 2, 0)
  mesh(plastic, new THREE.ConeGeometry(0.75, 3, 10), m.plastic, 0, -(PLASTIC_TIP - 1.5), 0).rotation.z = Math.PI
  const tip = group('stylusTip', stylus, 0, -5.8 - BLADE, 0)
  joint('lid', stylus, 0, 0, 0) // the Joint contract: Prem has no hinge

  // The prompt tablet: a translucent pane with lines of glowing prompt text and a cursor, floating at
  // chest height beside him (animated in the view).
  const tablet = group('promptTablet', body, -12, 46, 6)
  mesh(tablet, rbox(13, 9.5, 0.6, 0.6), m.glass).castShadow = false
  for (const [i, w] of [9, 6.5, 8, 4].entries()) mesh(tablet, new THREE.BoxGeometry(w, 0.7, 0.2), m.text, -5.2 + w / 2 + 0.6, 2.8 - i * 1.8, 0.45).castShadow = false
  mesh(tablet, new THREE.BoxGeometry(0.5, 1.4, 0.2), m.text, -0.2, 2.8 - 3 * 1.8, 0.45).name = 'tabletCursor'

  // Legs: slim trousers, oversized boots (1.4x).
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const hip = joint(`hip${side}`, pelvis, 0, -1, 2.8 * zs)
    mesh(hip, capsule(2.4, 5.5), m.trousers, 0, -5, 0)
    const knee = joint(`knee${side}`, hip, 0, -10, 0)
    mesh(knee, capsule(2.1, 5.5), m.trousers, 0, -5, 0)
    const foot = joint(`foot${side}`, knee, 0, -10, 0)
    foot.scale.setScalar(1.4)
    mesh(foot, rbox(6, 0.9, 3.8, 0.3), m.sole, 1.1, -0.27, 0)
    mesh(foot, rbox(5.4, 2.4, 3.5, 0.9), m.leather, 1.0, 1.2, 0)
  }
  restPose(joints)
  return { root, joints, faces, tip, blade, plastic, tablet, tabletGlow: m.text }
}

export function createPrem3D(r: { world: THREE.Group; fx: THREE.Group }): View3D {
  return createRigView(r, 'prem', {
    build: buildPremModel, yaw: 0.45, headYaw: 0.6,
    frame(model, p, _def, t) {
      const on = premEnergized(p)
      model.blade.visible = on
      model.plastic.visible = !on
      model.tip.position.y = -5.8 - (on ? BLADE : PLASTIC_TIP)
      // The tablet is discarded in cooldown; otherwise it bobs and drifts beside him, and burns hot while
      // the neutral special streams text through it.
      model.tablet.visible = cooldownOf(p) === 0
      model.tablet.position.set(-12 + 2.5 * Math.sin(t * 1.1), 46 + 1.5 * Math.sin(t * 2.2), 6 + 3 * Math.cos(t * 1.1)) // up behind his shoulder
      model.tablet.rotation.set(0.1 * Math.sin(t * 1.7), 0.25 * Math.sin(t * 1.1), 0)
      const casting = p.status === 'attack' && !!p.moveId?.startsWith('nspecial')
      model.tabletGlow.emissiveIntensity = (casting ? 4.5 : 2.2) * (0.9 + 0.1 * Math.sin(t * 19))
      model.tablet.getObjectByName('tabletCursor')!.visible = Math.floor(t * 2.5) % 2 === 0
      return on ? '#3cb8ff' : '#c4c8d0'
    },
  })
}
