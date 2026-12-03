// Known-answer checks for index.html, run against real three.js r170. Cuts the page's own glass, piece and
// simulation code (from "the glass" section up to "scene") out of the file and runs it with a seeded random.
//  1. With no tipping, the glass leaves the table edge after 0.12 m / 0.55 m/s = 0.218 s, then falls the
//     0.76 m table height in sqrt(2 × 0.76 / 9.8) = 0.394 s before it breaks.
//  2. On a normal drop (several seeds), every piece and every speck of dust ends on the floor, not under it,
//     and everything has stopped moving by the end of the recording.
// --control changes gravity in the page code to 4.9, which must fail check 1.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const page = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? new URL('../index.html', import.meta.url);
const src = readFileSync(page, 'utf8');
const startAt = src.indexOf('/* ---------- the glass');
const endAt = src.indexOf('/* ---------- scene');
assert.ok(startAt > 0 && endAt > startAt, 'simulation section not found in the page');
let code = src.slice(startAt, endAt);
if (process.argv.includes('--control')) code = code.replace('const G = 9.8,', 'const G = 4.9,');
const lib = new Function('THREE', `${code}; return { makePieces, simulate, STEP, REC_EVERY };`)(THREE);

const seeded = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

// 1. Timing with no tip.
{
  const rand = seeded(7);
  const rec = lib.simulate(lib.makePieces(rand), rand, { tip: 0 });
  const slide = 0.12 / 0.55, fall = Math.sqrt((2 * 0.76) / 9.8);
  assert.ok(Math.abs(rec.slideEnd - slide) <= lib.STEP * 1.5, `slide ${rec.slideEnd.toFixed(4)} s, expected ${slide.toFixed(4)}`);
  assert.ok(Math.abs(rec.impact - rec.slideEnd - fall) <= lib.STEP * 2, `fall ${(rec.impact - rec.slideEnd).toFixed(4)} s, expected ${fall.toFixed(4)}`);
  console.log(`timing ok: slide ${rec.slideEnd.toFixed(4)} s (expected ${slide.toFixed(4)}), fall ${(rec.impact - rec.slideEnd).toFixed(4)} s (expected ${fall.toFixed(4)})`);
}

// 2. Everything ends on the floor and still.
for (const seed of [1, 2, 3, 4, 5]) {
  const rand = seeded(seed * 101);
  const pieces = lib.makePieces(rand);
  const rec = lib.simulate(pieces, rand, {});
  const n = rec.frames.length, last = rec.frames[n - 1], prev = rec.frames[n - 13];   // 0.1 s apart
  let lowest = Infinity, moved = 0;
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  pieces.forEach((p, i) => {
    const o = (i + 1) * 7;
    q.set(last[o + 3], last[o + 4], last[o + 5], last[o + 6]);
    for (const pt of p.local) lowest = Math.min(lowest, v.set(...pt).applyQuaternion(q).y + last[o + 1]);
    moved = Math.max(moved, Math.hypot(last[o] - prev[o], last[o + 1] - prev[o + 1], last[o + 2] - prev[o + 2]));
  });
  const dustAt = (pieces.length + 1) * 7;
  for (let k = dustAt; k < rec.stride; k += 3) {
    lowest = Math.min(lowest, last[k + 1]);
    moved = Math.max(moved, Math.hypot(last[k] - prev[k], last[k + 1] - prev[k + 1], last[k + 2] - prev[k + 2]));
  }
  assert.ok(lowest > -0.001, `seed ${seed}: something ended ${(-lowest * 1000).toFixed(1)} mm under the floor`);
  assert.ok(moved < 0.002, `seed ${seed}: still moving ${(moved * 1000).toFixed(1)} mm in the last 0.1 s`);
  console.log(`seed ${seed} ok: ${pieces.length} pieces, impact at ${rec.impact.toFixed(3)} s, lowest point ${(lowest * 1000).toFixed(2)} mm, last 0.1 s moved ≤ ${(moved * 1000).toFixed(2)} mm`);
}
