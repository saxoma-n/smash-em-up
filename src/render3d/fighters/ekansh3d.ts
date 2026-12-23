import * as THREE from 'three'
import { withRim } from '../rim'
import { binaryScreen, brushedMetal, scuffedLeather, wovenFabric } from '../textures'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { GameState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import { FACES, faceFor, type Face } from './face'
import { hitlagShake, JOINTS, poseFor, REST, type Joint, type Pose } from './pose'
import { createTrail } from './trail'

export { JOINTS }

// shortcut: plain PBR materials until Task 3's textures and withRim land (Task 6 swaps them in by name).
const std = (name: string, color: string, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ name, color, roughness, metalness, ...extra })

const YAW = 0.45 // the body turns this far toward the camera so the laptop screen reads
const HEAD_YAW = 0.6 // and the head turns further, so the face states read
const SCREEN_GLOW = 1.4
const SCREEN_HOT = 3.6 // specials and charging

export interface EkanshModel {
  root: THREE.Group
  joints: Record<Joint, THREE.Object3D>
  faces: Record<Face, THREE.Group>
  screen: THREE.MeshStandardMaterial
  light: THREE.PointLight
  tip: THREE.Object3D // the laptop's far end (trail anchor, vent origin)
}

// Ekansh built from primitives (spec 3.4): 56 units tall, feet at y = 0, facing +x. Joint rotations
// follow pose.ts. Head 1.3x, hands and feet 1.4x (heroic proportions).
export function buildEkanshModel(): EkanshModel {
  const m = {
    hoodie: std('hoodie', '#6a4fe0', 0.9), cuff: std('hoodieRib', '#4a36a8', 0.95),
    trousers: std('trousers', '#2a3148', 0.8), skin: std('skin', '#b97a52', 0.6), hair: std('hair', '#16110f', 0.75),
    leather: std('sneakerLeather', '#ece6da', 0.55), sole: std('sneakerSole', '#8a8178', 0.9), lace: std('sneakerAccent', '#ff7a2f', 0.6),
    metal: std('laptopMetal', '#c3c8d2', 0.32, 0.6), screen: std('binaryScreen', '#020806', 0.4, 0, { emissive: '#3dffa8', emissiveIntensity: SCREEN_GLOW }),
    face: std('faceDecal', '#1b1220', 0.5, 0, { emissive: '#1b1220', emissiveIntensity: 0.3 }), white: std('faceWhite', '#f4f1ea', 0.4, 0, { emissive: '#ffffff', emissiveIntensity: 0.25 }),
    frame: std('glassesFrame', '#121216', 0.35, 0.5),
    lens: new THREE.MeshPhysicalMaterial({ name: 'glassesLens', color: '#9fd8ff', roughness: 0.05, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.3 }),
  }
  // Task 3's procedural PBR surfaces (woven fabric, scuffed leather, brushed metal), a scrolling-code
  // screen, and the cool fresnel rim (rules.md §1) on everything that forms the silhouette.
  const fabric = wovenFabric(64), leather = scuffedLeather(64), metal = brushedMetal(64)
  for (const [mat, maps] of [[m.hoodie, fabric], [m.cuff, fabric], [m.trousers, fabric], [m.leather, leather], [m.metal, metal]] as const) Object.assign(mat, maps)
  m.screen.emissiveMap = binaryScreen(64, 0)
  for (const mat of [m.hoodie, m.cuff, m.trousers, m.skin, m.hair, m.leather, m.metal]) withRim(mat, '#9fc4ff')
  const root = new THREE.Group()
  root.name = 'ekansh'
  const joints = {} as Record<Joint, THREE.Object3D>
  const joint = (name: Joint, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const o = new THREE.Group()
    o.name = name
    o.position.set(x, y, z)
    parent.add(o)
    joints[name] = o
    return o
  }
  const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat)
    o.position.set(x, y, z)
    o.castShadow = true
    parent.add(o)
    return o
  }
  const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10)
  const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r)

  // Torso: trousers at the hips, a hoodie from the waist up with its hood bunched behind the neck.
  const pelvis = joint('pelvis', root, 0, 22, 0)
  mesh(pelvis, rbox(10, 7, 12, 2.5), m.trousers, 0, -0.5, 0)
  const spine = joint('spine', pelvis, 0, 3, 0)
  mesh(spine, rbox(11.5, 8, 13, 3), m.hoodie, 0, 2.5, 0)
  mesh(spine, rbox(12, 2, 13.5, 0.9), m.cuff, 0, -1.2, 0)
  const chest = joint('chest', spine, 0, 8, 0)
  mesh(chest, rbox(13, 12, 15, 4), m.hoodie, 0, 3.5, 0)
  mesh(chest, new THREE.SphereGeometry(5, 14, 10), m.hoodie, -3.2, 10, 0).scale.set(0.75, 0.7, 1.25)
  mesh(chest, rbox(0.8, 4.2, 6, 0.3), m.cuff, 6.4, 2, 0) // front pocket
  const neck = joint('neck', chest, 0, 9, 0)
  mesh(neck, new THREE.CylinderGeometry(2.2, 2.4, 3.5, 10), m.skin, 0, 0.8, 0)

  // Head (1.3x): face on +x, swept hair, glasses that catch the screen light, four face-state sets.
  const head = joint('head', neck, 0, 2, 0)
  head.scale.setScalar(1.3)
  mesh(head, new THREE.SphereGeometry(5.3, 24, 18), m.skin, 0, 3.8, 0)
  mesh(head, new THREE.SphereGeometry(5.65, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), m.hair, -1.1, 3.9, 0).scale.set(1, 0.95, 1)
  mesh(head, rbox(3, 2.2, 9.5, 1), m.hair, 2.3, 7.8, 0).rotation.z = -0.35 // fringe
  mesh(head, new THREE.SphereGeometry(0.85, 10, 8), m.skin, 5.25, 3.3, 0) // nose
  for (const s of [-1, 1]) mesh(head, new THREE.SphereGeometry(1.1, 10, 8), m.skin, -0.2, 3.8, 5.2 * s).scale.set(0.6, 1, 0.5)
  for (const s of [-1, 1]) {
    const ring = mesh(head, new THREE.TorusGeometry(1.55, 0.22, 6, 18), m.frame, 5.55, 4.6, 2.1 * s)
    ring.rotation.y = Math.PI / 2
    mesh(head, new THREE.CircleGeometry(1.5, 18), m.lens, 5.55, 4.6, 2.1 * s).rotation.y = Math.PI / 2
    mesh(head, rbox(0.3, 0.3, 4.2, 0.1), m.frame, 3.4, 5.0, 4.6 * s) // arm to the ear
  }
  mesh(head, rbox(0.3, 0.3, 1.2, 0.1), m.frame, 5.65, 4.8, 0) // bridge
  const faces = {} as Record<Face, THREE.Group>
  for (const f of FACES) {
    const g = new THREE.Group()
    g.name = `face-${f}`
    head.add(g)
    faces[f] = g
    buildFace(f, g, m.face, m.white)
  }

  // Arms: hoodie sleeves with ribbed cuffs, oversized hands (1.4x). The laptop rides in the right hand.
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const sh = joint(`shoulder${side}`, chest, 0, 8, 7 * zs)
    mesh(sh, capsule(2.5, 6), m.hoodie, 0, -4.5, 0)
    const el = joint(`elbow${side}`, sh, 0, -9, 0)
    mesh(el, capsule(2.2, 5), m.hoodie, 0, -3.6, 0)
    mesh(el, new THREE.CylinderGeometry(2.4, 2.4, 1.6, 10), m.cuff, 0, -7.2, 0)
    const hand = joint(`hand${side}`, el, 0, -8.5, 0)
    hand.scale.setScalar(1.4)
    mesh(hand, new THREE.SphereGeometry(1.75, 12, 10), m.skin, 0, -1.1, 0).scale.set(1, 1.15, 0.8)
  }

  // Laptop: brushed-metal base held by its front edge, lid hinged at the far end; the screen glows.
  const laptop = new THREE.Group()
  laptop.name = 'laptop'
  laptop.scale.setScalar(1 / 1.4)
  laptop.position.set(0.6, -1.2, 0)
  laptop.rotation.y = -0.5 // turn the screen toward the camera
  joints.handR.add(laptop)
  mesh(laptop, rbox(1.6, 16, 22, 0.6), m.metal, 0, -7.5, 0)
  const lid = joint('lid', laptop, 0.9, -15.5, 0)
  mesh(lid, rbox(1.1, 16, 22, 0.5), m.metal, 0.55, 8, 0)
  // The screen glows on both faces: the inner one lights his glasses, the outer one reads from the camera.
  for (const x of [-0.05, 1.15]) mesh(lid, new THREE.BoxGeometry(0.2, 13.5, 19), m.screen, x, 8, 0).castShadow = false
  const light = new THREE.PointLight('#5dffc8', 0, 70, 1)
  light.position.set(-3, 8, 0)
  lid.add(light)
  const tip = new THREE.Object3D()
  tip.name = 'laptopTip'
  tip.position.set(0, -16, 0)
  laptop.add(tip)

  // Legs: trousers, oversized scuffed-leather sneakers (1.4x) with soles and an accent stripe.
  for (const side of ['L', 'R'] as const) {
    const zs = side === 'R' ? 1 : -1
    const hip = joint(`hip${side}`, pelvis, 0, -1, 3.6 * zs)
    mesh(hip, capsule(3, 5), m.trousers, 0, -5, 0)
    const knee = joint(`knee${side}`, hip, 0, -10, 0)
    mesh(knee, capsule(2.6, 5), m.trousers, 0, -5, 0)
    const foot = joint(`foot${side}`, knee, 0, -10, 0)
    foot.scale.setScalar(1.4)
    mesh(foot, rbox(6.4, 0.9, 4.4, 0.3), m.sole, 1.2, -0.27, 0)
    mesh(foot, rbox(5.8, 2.3, 4.0, 0.9), m.leather, 1.1, 1.2, 0)
    mesh(foot, rbox(2.6, 0.5, 4.1, 0.2), m.lace, 1.3, 0.9, 0)
  }
  applyPose(joints, REST)
  return { root, joints, faces, screen: m.screen, light, tip }
}

// Face decals (small dark emissive meshes on the front of the head, +x): brows, eyes, mouth.
export function buildFace(f: Face, g: THREE.Group, dark: THREE.Material, white: THREE.Material): void {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(geo, mat)
    o.position.set(x, y, z)
    o.rotation.set(rx, Math.PI / 2, 0, 'YXZ')
    o.scale.set(sx, sy, sz)
    g.add(o)
  }
  const eye = new THREE.SphereGeometry(0.9, 12, 10), brow = new THREE.BoxGeometry(2.4, 0.5, 0.5)
  for (const s of [-1, 1]) {
    const z = 2.1 * s
    if (f === 'idle') {
      add(eye, dark, 4.85, 4.6, z, 0, 0.75, 1.2, 0.5)
      add(brow, dark, 4.45, 6.4, z)
    } else if (f === 'attack') {
      add(eye, dark, 4.85, 4.5, z, 0, 0.85, 0.7, 0.5)
      add(brow, dark, 4.5, 6.0, z, 0.45 * s) // angled down toward the nose
    } else if (f === 'hurt') {
      add(new THREE.BoxGeometry(1.8, 0.4, 0.4), dark, 4.9, 4.8, z, 0.45 * s) // squeezed shut
      add(new THREE.BoxGeometry(1.8, 0.4, 0.4), dark, 4.9, 4.3, z, -0.45 * s)
      add(brow, dark, 4.4, 6.6, z, -0.4 * s) // raised at the middle
    } else {
      add(new THREE.SphereGeometry(1.35, 14, 10), white, 4.7, 4.7, z, 0, 1, 1, 0.45) // wide open
      add(eye, dark, 5.2, 4.7, z, 0, 0.5, 0.5, 0.4)
      add(brow, dark, 4.2, 7.0, z, -0.25 * s)
    }
  }
  if (f === 'idle') add(new THREE.TorusGeometry(1.3, 0.28, 6, 14, Math.PI), dark, 4.8, 2.3, 0, Math.PI) // smile
  else if (f === 'attack') {
    add(new THREE.BoxGeometry(3.2, 1.2, 0.4), dark, 4.85, 1.8, 0) // gritted
    add(new THREE.BoxGeometry(2.8, 0.35, 0.3), white, 5.0, 1.8, 0)
  } else if (f === 'hurt') add(new THREE.SphereGeometry(0.9, 10, 8), dark, 4.85, 1.7, 0, 0, 1.4, 0.8, 0.4)
  else add(new THREE.TorusGeometry(1.1, 0.4, 8, 16), dark, 4.85, 1.6, 0, 0, 1, 1.3, 1) // shocked O
}

function applyPose(joints: Record<Joint, THREE.Object3D>, pose: Pose): void {
  for (const j of JOINTS) { const r = pose[j]; if (r) joints[j].rotation.set(r[0], r[1], r[2]) }
}

const HEAT_MOVES = new Set(['dtilt', 'dair']) // orange trails; the rest are cyan code
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3()

// Every Ekansh in the match as a posed model (one per player slot), with a laptop trail in fx.
export function createEkansh3D(r: { world: THREE.Group; fx: THREE.Group }): View3D {
  const slots: ({ model: EkanshModel; trail: ReturnType<typeof createTrail> } | null)[] = []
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
        if (p.charId !== 'ekansh') { drop(i); return }
        if (!slots[i]) {
          const model = buildEkanshModel(), trail = createTrail(8)
          slots[i] = { model, trail }
          r.world.add(model.root)
          r.fx.add(trail.mesh)
        }
        const { model, trail } = slots[i]!
        const def = charDefOf(p.charId)
        const visible = p.status !== 'dead' && p.respawn === 0
        // Hide the meshes, not the root: the screen light must stay in the scene (at intensity 0), or the
        // light count changes and every lit material recompiles its shader on the KO frame.
        if (model.root.userData.shown !== visible) {
          model.root.userData.shown = visible
          model.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.visible = visible })
        }
        if (!visible) { model.light.intensity = 0; trail.push(0, 0, 0, false); return }
        applyPose(model.joints, poseFor(p, def, t))
        model.joints.neck.rotation.y = -HEAD_YAW
        const face = faceFor(p)
        for (const f of FACES) model.faces[f].visible = f === face
        const w = toWorld(p.x, p.y)
        const shake = p.status === 'hitstun' ? hitlagShake(p, s.frame) : { x: 0, y: 0 }
        model.root.position.set(w.x + shake.x, w.y + shake.y, 0)
        model.root.scale.x = p.facing
        model.root.rotation.y = -YAW * p.facing
        model.root.updateMatrixWorld(true)
        if (p.grounded) {
          // Crouches bend the legs; keep the lower foot planted on the floor instead of lifting it.
          const lo = Math.min(model.joints.footL.getWorldPosition(tmp).y, model.joints.footR.getWorldPosition(tmp2).y)
          model.root.position.y += w.y + shake.y + 1 - lo
          model.root.updateMatrixWorld(true)
        }
        const m = p.status === 'attack' && p.moveId ? def.moves[p.moveId] : undefined
        const hot = !!m && (p.moveId!.includes('special') || (p.charge > 0 && p.statusFrame === m.chargeFrame))
        const glow = (hot ? SCREEN_HOT : SCREEN_GLOW) * (0.9 + 0.1 * Math.sin(t * 23))
        model.screen.emissiveIntensity = glow
        model.light.intensity = glow * 2.5
        const active = !!m && m.hitboxes.length > 0 && p.statusFrame >= m.startup && p.statusFrame < m.startup + m.active
        ;(trail.mesh.material as THREE.MeshBasicMaterial).color.set(HEAT_MOVES.has(p.moveId ?? '') ? '#ff8a2a' : '#3cf0ff')
        model.tip.getWorldPosition(tmp)
        trail.push(tmp.x, tmp.y, tmp.z, active)
      })
      for (let i = s.players.length; i < slots.length; i++) drop(i)
    },
    dispose() { for (let i = 0; i < slots.length; i++) drop(i) },
  }
}
