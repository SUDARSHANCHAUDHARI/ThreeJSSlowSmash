// Decodes the page's base64 HDR text (default ../textures/blinds_1k.hdr.b64.txt) with three.js's own
// RGBELoader (r170), checks it matches the original Poly Haven .hdr byte for byte when one is given,
// finds the sun, and checks the page's shadow light actually points where the turned photo puts it.
//
// WHY THIS IS NOT A CENTROID. The first version of this check averaged the brightest 0.05% of pixels
// into one direction and reported -30.1 deg elevation -- below the horizon, for a sun. AGENTS.md
// recorded that as a tooling fault and it was: those pixels are not one blob. At that threshold they
// form SIXTEEN disjoint clusters, and a mean direction over disjoint clusters is not a direction of
// anything. Blinds is an interior at sunset, so the sun comes through the window as one tiny patch and
// then lies around the room as large sunlit patches on the floor and counter. The old average was the
// sun dragged down by those patches.
//
// What separates the source from the patches is peak brightness, not area: the sun's cluster peaks at
// 9078 against 441 for the brightest patch, a factor of 20. So this clusters the bright pixels, takes
// the one holding the brightest pixel, and ASSERTS that it out-peaks every other cluster by a wide
// margin -- if a future HDR ever broke that, "brightest patch is the source" would be an assumption
// rather than a measurement, and this check says so instead of printing a number.
//
// Then the real test: turn the sun's azimuth by the page's own PHOTO_TURN and it must land on the
// azimuth of the page's own DirectionalLight. Both are read from index.html. Elevation is deliberately
// NOT matched: the photo's sun sits on the horizon and the page keeps the approved 35 deg so the light
// still reaches the tiles, which AGENTS.md states, so this reports the difference instead of failing.
//
// Usage, from checks/: node hdr-check.mjs [text] [original.hdr] [--control] [--control-centroid]
// --control drops the first 16 bytes (the #?RADIANCE header), which must fail.
// --control-centroid uses the old mean-of-the-brightest-pixels, which must fail the azimuth test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';
import { RGBELoader } from './vendor/RGBELoader.js';

const args = process.argv.slice(2);
const [txtPath = new URL('../textures/blinds_1k.hdr.b64.txt', import.meta.url), hdrPath] = args.filter((a) => !a.startsWith('--'));
const centroid = args.includes('--control-centroid');
let bytes = Buffer.from(readFileSync(txtPath, 'utf8'), 'base64');
if (hdrPath) assert.ok(bytes.equals(readFileSync(hdrPath)), 'base64 text does not decode to the original .hdr');
if (args.includes('--control')) bytes = bytes.subarray(16);
const tex = new RGBELoader().setDataType(THREE.FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const { width: W, height: H, data } = tex;
assert.ok(W === 2 * H && data.length === W * H * 4, `unexpected HDR size ${W}x${H}`);

const lum = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) lum[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];

// RGBELoader rows run top to bottom; three's equirect: u = atan2(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5.
const dirOf = (x, y) => {
  const u = (x + 0.5) / W, v = 1 - (y + 0.5) / H;
  const phi = (u - 0.5) * 2 * Math.PI, lat = (v - 0.5) * Math.PI;
  return new THREE.Vector3(Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi));
};
// A pixel's solid angle shrinks with cos(latitude), so weighting by luminance alone over-counts the poles.
const solidAngle = (y) => Math.cos((1 - (y + 0.5) / H - 0.5) * Math.PI) * (Math.PI / H) * ((2 * Math.PI) / W);
const degAz = (d) => THREE.MathUtils.radToDeg(Math.atan2(d.z, d.x));
// Normalize first: sun.position is a world position of length 3.8, so a bare asin(y) is NaN.
const degEl = (d) => THREE.MathUtils.radToDeg(Math.asin(d.y / d.length()));

const sorted = Float32Array.from(lum).sort();
const cut = sorted[Math.floor(sorted.length * 0.9995)];   // the brightest 0.05%

/* Flood-fill the above-cut pixels into clusters, wrapping in x because the image is a full 360 deg. */
const seen = new Uint8Array(W * H);
const clusters = [];
for (let y0 = 0; y0 < H; y0++) for (let x0 = 0; x0 < W; x0++) {
  const i0 = y0 * W + x0;
  if (seen[i0] || lum[i0] < cut) continue;
  const stack = [i0];
  seen[i0] = 1;
  const sum = new THREE.Vector3();
  let n = 0, flux = 0, peak = 0;
  while (stack.length) {
    const i = stack.pop();
    const y = (i / W) | 0, x = i % W;
    const w = lum[i] * solidAngle(y);
    sum.addScaledVector(dirOf(x, y), w);
    flux += w; peak = Math.max(peak, lum[i]); n++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      const j = ny * W + (x + dx + W) % W;
      if (!seen[j] && lum[j] >= cut) { seen[j] = 1; stack.push(j); }
    }
  }
  clusters.push({ n, flux, peak, dir: sum.normalize() });
}
assert.ok(clusters.length > 0, 'no pixels above the brightest-0.05% cut, so the image is flat');
clusters.sort((a, b) => b.peak - a.peak);

const sunCluster = clusters[0];
const runnerUp = clusters[1];
if (runnerUp) {
  assert.ok(
    sunCluster.peak >= runnerUp.peak * 5,
    `the brightest cluster peaks at ${sunCluster.peak.toFixed(0)} against ${runnerUp.peak.toFixed(0)} for the next one:`
    + ' too close to call one the light source and the others its sunlit patches. Identify the source by hand'
    + ' rather than trusting this check.',
  );
}
/* The original method, reproduced exactly as a control: an unweighted mean of every pixel above the cut,
   clusters be damned. On Blinds it answers -30.1 deg elevation, which is the figure AGENTS.md recorded
   as a tooling fault. Keeping the real old arithmetic here, rather than something merely similar, is the
   point: the control has to fail for the reason the check exists. */
const meanAll = new THREE.Vector3();
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lum[y * W + x] >= cut) meanAll.add(dirOf(x, y));
meanAll.normalize();
const sunDir = centroid ? meanAll : sunCluster.dir;

const totalFlux = clusters.reduce((s, c) => s + c.flux, 0);
console.log(`decode ok: ${W}x${H}${hdrPath ? ', byte-identical' : ''}; brightest 0.05% is ${clusters.length} cluster(s),`
  + ` peak ${sorted[sorted.length - 1].toFixed(0)}, median ${sorted[sorted.length >> 1].toFixed(3)}`);
for (const c of clusters.slice(0, 4)) {
  console.log(`  ${String(c.n).padStart(4)} px  peak ${c.peak.toFixed(0).padStart(5)}  ${(c.flux / totalFlux * 100).toFixed(1).padStart(5)}% of this flux`
    + `  elev ${degEl(c.dir).toFixed(1).padStart(6)}°  az ${degAz(c.dir).toFixed(1).padStart(7)}°`);
}
console.log(`sun: ${sunDir.x.toFixed(4)}, ${sunDir.y.toFixed(4)}, ${sunDir.z.toFixed(4)}`
  + `  elevation ${degEl(sunDir).toFixed(1)}°, azimuth ${degAz(sunDir).toFixed(1)}°${centroid ? '  [--control-centroid: the original unweighted mean of every bright pixel]' : ''}`);

/* ---------- the page's light must point where the turned photo puts the sun ---------- */
const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const turnM = src.match(/const PHOTO_TURN = ([\d.]+);/);
assert.ok(turnM, 'PHOTO_TURN is not in the page where this check reads it');
const posM = src.match(/sun\.position\.set\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/);
assert.ok(posM, 'sun.position.set(x, y, z) is not in the page where this check reads it');
const PHOTO_TURN = Number(turnM[1]);
const lightPos = new THREE.Vector3(Number(posM[1]), Number(posM[2]), Number(posM[3]));

/* scene.environmentRotation.y = PHOTO_TURN turns the photo about +y, so a feature at photo azimuth phi
   shows up in the world at phi - PHOTO_TURN. Checked against the page's own recorded figure: its comment
   says the sun lands at azimuth 144 deg, and -46.0 - 169.90 = 144.10 deg. */
const wrap180 = (deg) => ((deg % 360) + 540) % 360 - 180;
const sunWorldAz = wrap180(degAz(sunDir) - THREE.MathUtils.radToDeg(PHOTO_TURN));
const lightAz = degAz(lightPos);
const gap = Math.abs(wrap180(sunWorldAz - lightAz));
console.log(`\nphoto turned ${THREE.MathUtils.radToDeg(PHOTO_TURN).toFixed(2)}°: the sun lands at azimuth ${sunWorldAz.toFixed(2)}°,`
  + ` the shadow light is at ${lightAz.toFixed(2)}° -- ${gap.toFixed(2)}° apart`);
// 5 deg: a shadow direction is read by eye to far less than this, and the sun's own cluster spans about 2 deg.
assert.ok(gap < 5, `the shadow light is ${gap.toFixed(1)}° off the photo's sun; PHOTO_TURN and sun.position must change together`);
// Elevation is deliberately different, and AGENTS.md says why. Report it; do not fail on it.
console.log(`elevation differs on purpose: the photo's sun is at ${degEl(sunDir).toFixed(1)}° (on the horizon),`
  + ` the light at ${degEl(lightPos).toFixed(1)}° so it still reaches the tiles`);
console.log('slowsmash hdr-check: all passed');
