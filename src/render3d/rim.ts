import * as THREE from 'three'

// Adds a fresnel rim (emissive, so it reads against any background) to a standard/physical
// material. Values are per-material uniforms, so every rim material shares one program.
export function withRim<T extends THREE.MeshStandardMaterial>(m: T, color: THREE.ColorRepresentation, power = 2.5, strength = 0.9): T {
  const uniforms = { rimColor: { value: new THREE.Color(color) }, rimPower: { value: power }, rimStrength: { value: strength } }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimPower;\nuniform float rimStrength;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rimColor * rimStrength * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), rimPower);')
  }
  m.customProgramCacheKey = () => 'rim'
  m.userData.rim = uniforms
  return m
}
