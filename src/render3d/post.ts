import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Renderer3D } from './renderer'

// Scene -> bloom (UnrealBloomPass already works from half resolution down) -> tone map + sRGB.
// The scene target keeps 4x MSAA, which the composer would otherwise lose.
export function createPost(r: Pick<Renderer3D, 'renderer' | 'scene' | 'camera'>): { render(): void; resize(w: number, h: number): void } {
  const composer = new EffectComposer(r.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(r.scene, r.camera))
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.4, 0.82))
  composer.addPass(new OutputPass())
  let lw = 0, lh = 0, lr = 0
  return {
    render() { composer.render() },
    resize(w, h) {
      const pr = r.renderer.getPixelRatio()
      if (w === lw && h === lh && pr === lr) return // main.ts calls this every frame
      lw = w; lh = h; lr = pr
      composer.setPixelRatio(pr)
      composer.setSize(w, h)
    },
  }
}
