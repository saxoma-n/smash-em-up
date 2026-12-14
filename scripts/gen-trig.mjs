// One-off generator: prints the 360-entry sine table (fixed-point, 256 = 1.0).
// Run `node scripts/gen-trig.mjs` and paste the output into src/sim/trig.ts.
const out = []
for (let d = 0; d < 360; d++) out.push(Math.round(Math.sin((d * Math.PI) / 180) * 256))
console.log(out.join(', '))
