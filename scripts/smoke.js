// WebGL smoke + context-loss check for the 3D renderer, run in the page with playwright-cli:
//   playwright-cli eval "$(cat scripts/smoke.js)"
// Returns { framesBefore, framesAfter, calls, restored, errors }: frames must keep advancing after a
// forced context loss and restore (window.__r3 is set by src/app/main.ts).
async () => {
  const r = window.__r3.renderer
  const sleep = ms => new Promise(res => setTimeout(res, ms))
  const errors = []
  addEventListener('error', e => errors.push(String(e.message)))
  await sleep(500)
  const framesBefore = r.info.render.frame
  const ext = r.getContext().getExtension('WEBGL_lose_context')
  const once = name => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('missing ' + name)), 5000); r.domElement.addEventListener(name, () => { clearTimeout(t); res() }, { once: true }) })
  const lost = once('webglcontextlost'); ext.loseContext(); await lost
  const restored = once('webglcontextrestored'); setTimeout(() => ext.restoreContext(), 0); await restored
  const mark = r.info.render.frame
  await sleep(800)
  return { framesBefore, framesAfter: r.info.render.frame - mark, calls: r.info.render.calls, restored: true, errors }
}
