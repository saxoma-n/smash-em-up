import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MAIN_STAGE, type Stage } from '../sim/stage'
import type { RenderState } from './fx/ledger'
import { cameraTarget, easeCamera, placeCamera, type CameraTarget } from './camera'
import { MAX_PIXEL_RATIO, type View3D } from './view'

export const FOV = 28

export interface Renderer3D {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  world: THREE.Group // fighters and stage
  fx: THREE.Group // effects
  stage: Stage
  composer: { render(): void; resize(w: number, h: number): void } | null // post-processing (Task 3); null = plain render
  add(v: View3D): void
  render(s: RenderState, t: number): void
  resize(w: number, h: number, dpr: number): void
  shake(amount: number): void // decaying camera shake, e.g. on a KO
}

export function createRenderer(canvas: HTMLCanvasElement, stage: Stage = MAIN_STAGE): Renderer3D {
  // preserveDrawingBuffer only in dev, so playwright captures can read the canvas.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: import.meta.env.DEV })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#2a2f55')
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 10, 8000)
  const world = new THREE.Group(), fx = new THREE.Group()
  scene.add(world, fx)
  // Warm key (the one shadow map, over the stage), cool hemisphere fill, cool back light for rim edges.
  const key = new THREE.DirectionalLight('#ffd7a8', 2.6)
  key.position.set(-300, 500, 400)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -450, right: 450, top: 380, bottom: -380, near: 100, far: 1500 })
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.6
  const rim = new THREE.DirectionalLight('#9fc4ff', 1.4)
  rim.position.set(250, 300, -500)
  scene.add(key, key.target, rim, new THREE.HemisphereLight('#7aa2ff', '#1a1030', 0.6))
  // Image-based reflections for metals; a PMREM target is lost with the context, so rebuild on restore.
  const buildEnv = () => {
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment()
    scene.environment?.dispose()
    scene.environment = pmrem.fromScene(room, 0.04).texture
    room.dispose(); pmrem.dispose()
  }
  buildEnv()
  scene.environmentIntensity = 0.35
  canvas.addEventListener('webglcontextrestored', buildEnv)
  const views: View3D[] = []
  let cam: CameraTarget | null = null
  let lastT = -1
  let shakeAmt = 0
  const r: Renderer3D = {
    scene, camera, renderer, world, fx, stage, composer: null,
    add(v) { views.push(v) },
    render(s, t) {
      const target = cameraTarget(stage, s, FOV, camera.aspect)
      cam = cam ? easeCamera(cam, target, Math.min(0.1, Math.max(0, t - lastT))) : target
      lastT = t
      shakeAmt *= 0.85
      const off = shakeAmt > 0.05 ? { x: Math.sin(t * 91) * shakeAmt, y: Math.cos(t * 77) * shakeAmt } : { x: 0, y: 0 }
      placeCamera(camera, cam, off)
      camera.updateMatrixWorld() // views (the backdrop pre-render) see this frame's camera
      for (const v of views) v.update(s, t)
      if (r.composer) r.composer.render()
      else renderer.render(scene, camera)
    },
    resize(w, h, dpr) {
      renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, dpr))
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      r.composer?.resize(w, h)
    },
    shake(amount) { shakeAmt = Math.max(shakeAmt, amount) },
  }
  return r
}
