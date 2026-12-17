import * as THREE from 'three'
import { MAIN_STAGE, type Stage } from '../sim/stage'
import type { GameState } from '../sim/types'
import { cameraTarget, easeCamera, placeCamera, type CameraTarget } from './camera'
import { MAX_PIXEL_RATIO, type View3D } from './view'

export const FOV = 28
const CAMERA_EASE = 0.12

export interface Renderer3D {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  world: THREE.Group // fighters and stage
  fx: THREE.Group // effects
  stage: Stage
  composer: { render(): void; resize(w: number, h: number): void } | null // post-processing (Task 3); null = plain render
  add(v: View3D): void
  render(s: GameState, t: number): void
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
  const views: View3D[] = []
  let cam: CameraTarget | null = null
  let shakeAmt = 0
  const r: Renderer3D = {
    scene, camera, renderer, world, fx, stage, composer: null,
    add(v) { views.push(v) },
    render(s, t) {
      for (const v of views) v.update(s, t)
      const target = cameraTarget(stage, s, FOV, camera.aspect)
      cam = cam ? easeCamera(cam, target, CAMERA_EASE) : target
      shakeAmt *= 0.85
      const off = shakeAmt > 0.05 ? { x: Math.sin(t * 91) * shakeAmt, y: Math.cos(t * 77) * shakeAmt } : { x: 0, y: 0 }
      placeCamera(camera, cam, off)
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
