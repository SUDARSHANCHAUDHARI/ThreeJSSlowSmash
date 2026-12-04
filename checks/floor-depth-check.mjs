// Measures how far the resting pieces stand off the floor IN THE DEPTH BUFFER, using the page's own
// simulation, its own camera path and its own near/far planes. Run against real three.js r170.
//
// WHY THIS EXISTS. AGENTS.md carried a suspicion: "resting pieces sit exactly at y=0 and may fight the
// floor." The first half is true -- stepBody resolves a floor contact with `b.pos.y -= minY + b.pos.y`,
// which puts the body's lowest point exactly in the plane the floor mesh occupies (the page never sets
// floor.position, so the floor is y = 0). The second half does not follow, and this check is the
// arithmetic that decides it:
//
//  * A body does not come to rest on a FACE. Measured over five seeds, 239 of 244 touching bodies have
//    exactly ONE vertex in the floor plane and 5 have two (an edge). Not one triangle of any piece ends
//    up coplanar with the floor. A vertex and an edge have no area, so there is nothing to fight over.
//  * What could still fight is the surface just around that contact, which lies nearly tangent to the
//    floor. It does not, because of the camera. Two surfaces fight when their window-depth values differ
//    by less than one quantum, and the comparison that matters is along ONE camera ray, not vertically: a
//    piece surface y above the floor hides floor that the ray reaches y / sin(elevation) further on. The
//    shot is a low one -- placeCamera leaves the camera 61.0 mm above the tiles -- so the elevation to a
//    resting piece runs from 26 deg (the nearest) down to 2.7 deg (the farthest), and dividing by that
//    sine turns a height of micrometres into a depth gap of tens of micrometres. With the page's
//    near 0.01 / far 30 and a 24-bit depth buffer the quantum is 0.11 um at the nearest resting surface
//    and 10.1 um at the farthest, and the measurement below finds NO sample of any resting piece inside
//    one quantum: the closest is 4.3 quanta clear, a 1.6 um chip edge a metre away.
//  * So the finding is withdrawn, not fixed: nothing in the page was moved, and nothing should be.
//    For the record, the two bounds a standoff would have had to sit between, at the farthest resting
//    piece (1.30 m, elevation 2.7 deg, quantum 10.1 um of view distance): it would need to be more than
//    10.1 um * sin(2.7 deg) = 0.47 um of height to clear the quantum, and less than one device pixel,
//    which is 1.30 m * (32 deg / 2160 rows) = 337 um there. The window spans a factor of 700, so this
//    was never a question of picking the number carefully -- there is simply nothing in it to fix.
//
// WHAT IS ASSERTED, so a future edit that genuinely flattens a piece onto the floor fails here:
//  1. No triangle of any resting piece is coplanar with the floor (all three vertices within 2 um of the
//     plane) with any area in plan view.
//  2. Less than one device pixel of resting piece surface sits within one 24-bit depth quantum of the
//     floor, measured with real projection matrices at two viewports.
//  3. The closest sample is several quanta clear, so this is not sitting on the limit.
//  4. The pieces really are touching the floor, so a change that left them floating cannot pass 1-3 by
//     having nothing near the floor at all.
// --control-flat lays each piece's biggest face flat in the floor plane -- the suspicion's premise, made
// true -- and must fail check 2.
//
// Measured conservatively: the glass material is DoubleSide, so the downward-facing surface around a
// contact really is drawn and really is included here.
//
// NOT MEASURED HERE, and worth saying plainly: whether any of this was ever visible on screen. That
// needs the browser, which these checks do not use. Two caveats this check reports instead of asserting:
// a 16-bit depth buffer would quantise at 2.6 mm of depth at the far pieces and would fight, and the
// 260 dust specks ARE clamped to exactly y = 0 -- a point sprite carries one depth for its whole quad,
// so a resting speck sits at zero separation. That is a separate finding in AGENTS.md, not this one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const args = process.argv.slice(2);
const flat = args.includes('--control-flat');
const dustFlat = args.includes('--control-dustflat');
const page = args.find((a) => !a.startsWith('--')) ?? new URL('../index.html', import.meta.url);
const src = readFileSync(page, 'utf8');

const startAt = src.indexOf('/* ---------- the glass');
const endAt = src.indexOf('/* ---------- scene');
assert.ok(startAt > 0 && endAt > startAt, 'simulation section not found in the page');
// --control-dustflat puts the dust back in the floor plane, which is where it was before DUST_LIFT.
let simSrc = src.slice(startAt, endAt);
if (dustFlat) {
  const before = simSrc;
  simSrc = simSrc.replace('const DUST_LIFT = 1e-5;', 'const DUST_LIFT = 0;');
  assert.notEqual(simSrc, before, '--control-dustflat could not find `const DUST_LIFT = 1e-5;` to flatten');
}
const lib = new Function('THREE', `${simSrc}; return { makePieces, simulate, R0 };`)(THREE);

/* ---------- everything else this check needs is read from the page, never assumed ---------- */
const need = (re, what) => {
  const m = src.match(re);
  assert.ok(m, `${what} is not in the page where this check reads it; the check cannot measure depth without it`);
  return m;
};
const camM = need(/new THREE\.PerspectiveCamera\(([\d.]+), 1, ([\d.]+), ([\d.]+)\)/, 'the PerspectiveCamera(fov, 1, near, far) line');
const [FOV, NEAR, FAR] = camM.slice(1, 4).map(Number);
const pathM = need(
  /camera\.position\.set\(aim\.x \+ ([\d.]+) \* close, Math\.max\(([\d.]+), aim\.y \* ([\d.]+) \+ ([\d.]+)\), aim\.z \+ ([\d.]+) \* close\)/,
  "placeCamera's camera.position.set line",
);
const [DX, FLOOR_MIN_Y, AIM_K, AIM_ADD, DZ] = pathM.slice(1, 6).map(Number);
const AIM_LIFT = Number(need(/rec\.impactPoint\.y \+ ([\d.]+)/, "buildCameraPath's aim height over the impact point")[1]);
const closeM = need(/const close = window\.innerWidth \/ window\.innerHeight < 1 \? ([\d.]+) : ([\d.]+);/, "placeCamera's portrait pull-back");
const [CLOSE_PORTRAIT, CLOSE_LANDSCAPE] = closeM.slice(1, 3).map(Number);
const DUST_SIZE = Number(need(/new THREE\.PointsMaterial\(\{ color: 0x[0-9a-f]+, size: ([\d.]+)/, "the dust PointsMaterial's size")[1]);
// The floor mesh: the whole check rests on the floor plane being y = 0, so read that rather than trust it.
const floorBlock = src.slice(src.indexOf('const floor = new THREE.Mesh('), src.indexOf('scene.add(floor);'));
assert.ok(floorBlock.length > 100, 'the floor mesh is not in the page where this check reads it');
assert.ok(floorBlock.includes('floor.rotation.x = -Math.PI / 2;'), 'the floor is no longer laid flat by rotation.x = -PI/2');
assert.ok(!/floor\.position/.test(floorBlock), 'the floor now has a position; this check assumes the floor plane is y = 0');

const BITS = 24, QUANTA = 2 ** BITS - 1;
// The quantum in metres of view distance at distance w, for a perspective depth buffer: d(w) is
// (f / (f - n)) * (1 - n / w), so dd/dw = (f / (f - n)) * (n / w^2) and one step of 1 / (2^bits - 1) is
const quantumAt = (w, bits = BITS) => (w * w * (FAR - NEAR)) / (FAR * NEAR * (2 ** bits - 1));
// Viewports: the page caps pixelRatio at 2, so these are the device-pixel buffers it actually renders.
// More rows means smaller pixels and a stricter pixel budget, so a desktop 1080p at ratio 2 is the hard
// case; the portrait one also pulls the camera further back, which coarsens the quantum.
const VIEWPORTS = [
  { label: 'landscape 1920x1080 CSS at pixelRatio 2', cols: 3840, rows: 2160, close: CLOSE_LANDSCAPE },
  { label: 'portrait 390x844 CSS at pixelRatio 2', cols: 780, rows: 1688, close: CLOSE_PORTRAIT },
];
const SEEDS = [1, 2, 3, 4, 5];
const seeded = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const GRID = 10;        // barycentric samples along each triangle edge
const COPLANAR = 2e-6;  // "in the floor plane" for the face test: 2 micrometres

// The page draws the base piece as a LatheGeometry over [[0,0],[R0,0],[ro(BASE),BASE],[0,BASE]] with 48
// segments, so its underside is a flat disc of radius R0 that makePieces only keeps an outline of.
// Rebuild those triangles, or the one piece with a real flat face would go unmeasured.
function localTris(p) {
  const tris = [];
  if (p.kind === 'base') {
    const N = 48;
    for (let s = 0; s < N; s++) {
      const t0 = (s / N) * Math.PI * 2, t1 = ((s + 1) / N) * Math.PI * 2;
      tris.push([[0, 0, 0], [lib.R0 * Math.cos(t0), 0, lib.R0 * Math.sin(t0)], [lib.R0 * Math.cos(t1), 0, lib.R0 * Math.sin(t1)]]);
    }
  } else {
    for (let k = 0; k < p.idx.length; k += 3) {
      tris.push([0, 1, 2].map((j) => {
        const vi = p.idx[k + j];
        return [p.pos[vi * 3], p.pos[vi * 3 + 1], p.pos[vi * 3 + 2]];
      }));
    }
  }
  // newDrop translates each geometry onto its own centroid, exactly as makePieces does for the physics.
  return tris.map((t) => t.map((c) => [c[0] - p.centroid[0], c[1] - p.centroid[1], c[2] - p.centroid[2]]));
}

// --control-flat: re-orient a body so its biggest triangle lies face-down in the floor plane, keeping
// where it came to rest. This is what the suspicion assumed was already happening.
function layFlat(tris, quat, pos) {
  let best = null, bestArea = 0;
  for (const t of tris) {
    const a = new THREE.Vector3(...t[0]), b = new THREE.Vector3(...t[1]), c = new THREE.Vector3(...t[2]);
    const n = new THREE.Vector3().crossVectors(b.sub(a), c.sub(a));
    if (n.length() / 2 > bestArea) { bestArea = n.length() / 2; best = n.normalize(); }
  }
  if (!best) return;
  quat.setFromUnitVectors(best, new THREE.Vector3(0, -1, 0));
  let lowest = Infinity;
  const v = new THREE.Vector3();
  for (const t of tris) for (const c of t) lowest = Math.min(lowest, v.set(...c).applyQuaternion(quat).y);
  pos.y = -lowest;
}

function measure(view) {
  const out = {
    coplanarTris: 0, coplanarArea: 0, fightPx: 0, tenPx: 0, touching: 0, bodies: 0, camH: 0,
    closest: Infinity, closestAt: null, near: Infinity, far: 0, dustInPlane: 0, dustPx: 0,
    dustWorst: Infinity, dustH: Infinity,
  };
  for (const seed of SEEDS) {
    const rand = seeded(seed * 101);
    const pieces = lib.makePieces(rand);
    const rec = lib.simulate(pieces, rand, {});
    const last = rec.frames[rec.frames.length - 1];

    /* The camera as the last frame leaves it. buildCameraPath smooths the aim both ways, and from
       breakFrame on the raw aim is the constant impact point, so the tail of that smoothing is that
       same constant -- which is what placeCamera then reads. */
    const aim = new THREE.Vector3(rec.impactPoint.x, rec.impactPoint.y + AIM_LIFT, rec.impactPoint.z);
    const camera = new THREE.PerspectiveCamera(FOV, view.cols / view.rows, NEAR, FAR);
    camera.position.set(aim.x + DX * view.close, Math.max(FLOOR_MIN_Y, aim.y * AIM_K + AIM_ADD), aim.z + DZ * view.close);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const camPos = camera.position.clone();
    out.camH = Math.max(out.camH, camPos.y);
    const v4 = new THREE.Vector4();
    const win = (p) => {
      v4.set(p.x, p.y, p.z, 1).applyMatrix4(vp);
      if (v4.w <= 0) return null;
      return { x: ((v4.x / v4.w) * 0.5 + 0.5) * view.cols, y: ((v4.y / v4.w) * 0.5 + 0.5) * view.rows, d: (v4.z / v4.w) * 0.5 + 0.5 };
    };
    /* Where the ray camera -> p meets y = 0. Window depth across a triangle of a plane interpolates
       exactly, so the floor's depth under a pixel is the depth of this point -- no need to rasterise it. */
    const floorUnder = (p) => {
      const dir = p.clone().sub(camPos);
      if (dir.y >= 0) return null;
      return camPos.clone().addScaledVector(dir, -camPos.y / dir.y);
    };

    pieces.forEach((p, i) => {
      const o = (i + 1) * 7;
      const quat = new THREE.Quaternion(last[o + 3], last[o + 4], last[o + 5], last[o + 6]);
      const pos = new THREE.Vector3(last[o], last[o + 1], last[o + 2]);
      const tris = localTris(p);
      if (flat) layFlat(tris, quat, pos);
      out.bodies++;
      const v = new THREE.Vector3();
      let bodyLow = Infinity;
      for (const t of tris) for (const c of t) bodyLow = Math.min(bodyLow, v.set(...c).applyQuaternion(quat).y + pos.y);
      if (bodyLow < 1e-6) out.touching++;

      for (const t of tris) {
        const w3 = t.map((c) => new THREE.Vector3(...c).applyQuaternion(quat).add(pos));
        if (w3.some((c) => c.y > 0.004)) continue;   // only what is within 4 mm of the floor can be in question
        const planArea = Math.abs((w3[1].x - w3[0].x) * (w3[2].z - w3[0].z) - (w3[2].x - w3[0].x) * (w3[1].z - w3[0].z)) / 2;
        // 1. a face lying in the floor plane, with area seen from above: the thing the finding described
        if (planArea > 1e-9 && w3.every((c) => Math.abs(c.y) < COPLANAR)) { out.coplanarTris++; out.coplanarArea += planArea; }

        const s = w3.map(win);
        if (s.some((x) => x === null)) continue;
        const px = Math.abs((s[1].x - s[0].x) * (s[2].y - s[0].y) - (s[2].x - s[0].x) * (s[1].y - s[0].y)) / 2;
        if (!(px > 0)) continue;
        let n = 0, inOne = 0, inTen = 0;
        for (let a = 0; a < GRID; a++) for (let b = 0; a + b < GRID; b++) {
          const u = (a + 1 / 3) / GRID, w2 = (b + 1 / 3) / GRID, r = 1 - u - w2;
          const pt = new THREE.Vector3(
            w3[0].x * r + w3[1].x * u + w3[2].x * w2,
            w3[0].y * r + w3[1].y * u + w3[2].y * w2,
            w3[0].z * r + w3[1].z * u + w3[2].z * w2,
          );
          const f = floorUnder(pt);
          if (!f) continue;
          const dp = win(pt), df = win(f);
          if (!dp || !df) continue;
          n++;
          // Positive: the piece is in front of the floor. Taken as an absolute value so a sample a hair
          // UNDER the floor counts as fighting too, which is what it would do.
          const sep = Math.abs(df.d - dp.d) * QUANTA;
          if (sep < 1) inOne++;
          if (sep < 10) inTen++;
          const dist = camPos.distanceTo(pt);
          out.near = Math.min(out.near, dist);
          out.far = Math.max(out.far, dist);
          if (sep < out.closest) { out.closest = sep; out.closestAt = { seed, kind: p.kind, y: pt.y, dist }; }
        }
        if (n === 0) continue;
        out.fightPx += (px * inOne) / n;
        out.tenPx += (px * inTen) / n;
      }
    });

    /* The dust. A PointsMaterial sprite carries the depth of its CENTRE across its whole quad, so a
       speck resting in the floor plane is coplanar with the floor over the sprite's entire area -- not
       at a point, the way the pieces touch. That is why this is asserted and the pieces' contact is not.
       Measured per speck: the height it rests at, turned into separation along the camera ray by
       h / sin(elevation), against the depth quantum at that distance. */
    const dustAt = (pieces.length + 1) * 7;
    for (let k = dustAt; k < rec.stride; k += 3) {
      const h = last[k + 1];
      const p = new THREE.Vector3(last[k], h, last[k + 2]);
      const d = camPos.distanceTo(p);
      // three.js sizeAttenuation: gl_PointSize = size * (rows / 2) / (distance * tan(fov / 2))
      const side = (DUST_SIZE * (view.rows / 2)) / (d * Math.tan(THREE.MathUtils.degToRad(FOV) / 2));
      const area = (side * side) / 2;   // about half of each sprite is at or behind the floor's depth
      const q = (d * d * (FAR - NEAR)) / (FAR * NEAR * (2 ** 24 - 1));
      // Elevation of the camera ray to this speck, which sets how much depth a given height buys.
      const sinElev = Math.max(1e-9, (camPos.y - h) / Math.max(d, 1e-9));
      const quanta = (h / sinElev) / q;
      if (quanta < 1) { out.dustPx += area; out.dustInPlane++; }
      out.dustWorst = Math.min(out.dustWorst, quanta);
      out.dustH = Math.min(out.dustH, h);
    }
  }
  return out;
}

const deg = (r) => (THREE.MathUtils.radToDeg(r)).toFixed(1);
let worstClosest = Infinity;
for (const view of VIEWPORTS) {
  const m = measure(view);
  const camH = m.camH;   // the resting camera's own height, taken from the page's camera path
  console.log(`\n${view.label}${flat ? '  [--control-flat: every piece laid face-down in the floor plane]' : ''}`);
  console.log(`  the resting camera sits ${(camH * 1000).toFixed(1)} mm above the tiles`);
  console.log(`  resting pieces run ${m.near.toFixed(3)} m to ${m.far.toFixed(3)} m from the camera;`
    + ` 24-bit quantum ${(quantumAt(m.near) * 1e6).toFixed(3)} um to ${(quantumAt(m.far) * 1e6).toFixed(2)} um of view distance`);
  console.log(`  a height h above the floor hides floor h / sin(elevation) further along the ray:`
    + ` elevation ${deg(Math.asin(Math.min(1, camH / m.far)))}deg at the far pieces to ${deg(Math.asin(Math.min(1, camH / m.near)))}deg at the near ones`);
  // The two bounds any deliberate standoff would have had to sit between, at the hardest distance.
  const sinFar = Math.min(1, camH / m.far);
  const lower = quantumAt(m.far) * sinFar;                                  // enough height to clear one quantum
  const upper = (m.far * THREE.MathUtils.degToRad(FOV)) / view.rows;        // one device pixel, so the look is unchanged
  console.log(`  a standoff at the far pieces would have to be over ${(lower * 1e6).toFixed(2)} um of height (one quantum)`
    + ` and under ${(upper * 1e6).toFixed(0)} um (one device pixel): a window of ${(upper / lower).toFixed(0)}x, nothing to tune`);
  console.log(`  ${m.bodies} resting bodies over ${SEEDS.length} seeds, ${m.touching} of them with a vertex in the floor plane;`
    + ` ${m.coplanarTris} coplanar faces (${(m.coplanarArea * 1e6).toFixed(3)} mm2)`);
  console.log(`  surface within one depth quantum of the floor: ${m.fightPx.toFixed(3)} device px; within ten: ${m.tenPx.toFixed(2)} px`);
  console.log(`  closest sample: ${m.closest.toFixed(2)} quanta`
    + (m.closestAt ? ` (${m.closestAt.kind}, ${(m.closestAt.y * 1e6).toFixed(2)} um above the floor, ${m.closestAt.dist.toFixed(3)} m away, seed ${m.closestAt.seed})` : ''));
  console.log(`  16-bit caveat: the same far pieces would quantise at ${(quantumAt(m.far, 16) * 1e3).toFixed(2)} mm of view distance and would fight`);
  console.log(`  dust: resting specks sit ${(m.dustH * 1e6).toFixed(1)} um up, worst ${m.dustWorst.toFixed(1)} depth quanta clear;`
    + ` ${(m.dustInPlane / SEEDS.length).toFixed(0)} specks a drop inside one quantum,`
    + ` ${(m.dustPx / SEEDS.length).toFixed(0)} device px of sprite a drop`);
  /* Asserted, unlike the pieces' contact, because a sprite is coplanar over its whole AREA rather than
     touching at a vertex. Before DUST_LIFT this was about 11 000 to 49 000 device px a drop at zero
     separation, which --control-dustflat reproduces. */
  assert.ok(
    m.dustWorst >= 1,
    `${view.label}: resting dust comes within ${m.dustWorst.toFixed(2)} depth quanta of the floor`
    + ` (${(m.dustPx / SEEDS.length).toFixed(0)} device px of sprite a drop). A point sprite carries one depth`
    + ' across its whole quad, so this is a coplanar area, not a contact point, and it speckles as the camera'
    + ' moves. DUST_LIFT must stay above one quantum x sin(elevation) at the farthest speck.',
  );

  assert.ok(
    m.touching > m.bodies / 2,
    `only ${m.touching} of ${m.bodies} resting bodies have a vertex in the floor plane: the pieces are not resting on the floor,`
    + ' so the separation measured below means nothing. Fix that before trusting this check.',
  );
  assert.equal(
    m.coplanarTris, 0,
    `${m.coplanarTris} piece faces (${(m.coplanarArea * 1e6).toFixed(2)} mm2 in plan view) now lie in the floor plane to within`
    + ` ${(COPLANAR * 1e6).toFixed(0)} um. A face with area in the plane of the floor is a real z-fight, and no camera angle`
    + ' saves it: resolve the contact so the body rests on a vertex or an edge, or push the floor back with polygonOffset.',
  );
  assert.ok(
    m.fightPx < 1,
    `${m.fightPx.toFixed(1)} device pixels of resting piece surface sit within one ${BITS}-bit depth quantum of the floor`
    + ` at ${view.cols}x${view.rows}. That is the flicker AGENTS.md suspected, and it is now real: the pieces no longer`
    + ' stand off the floor far enough in depth for the buffer to tell them apart.',
  );
  assert.ok(
    m.closest > 2,
    `the closest resting surface is only ${m.closest.toFixed(2)} depth quanta clear of the floor. Nothing is fighting yet,`
    + ' but there is no margin left: a change to the camera path, to near/far, or to how a contact comes to rest would push'
    + ' it over. Widen near, or stand the pieces off the floor deliberately.',
  );
  worstClosest = Math.min(worstClosest, m.closest);
}
console.log(`\nslowsmash floor-depth-check: all passed; worst margin ${worstClosest.toFixed(2)} depth quanta`);
