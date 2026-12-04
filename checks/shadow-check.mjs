// The sun's two shadow offsets, and that normalBias stays tied to the shadow map's texel size.
//
// bias is a flat offset in depth, so how much is needed depends on how steeply a surface recedes from
// the light: enough for a face square to the sun is far too little for one at a grazing angle. That is
// what leaves acne on tilted and curved surfaces, and no single value of bias fixes it. normalBias
// instead moves the shadow lookup along the surface normal in WORLD units, so the right amount scales
// with the only quantity that sets the error -- how big one shadow texel is where it lands.
//
// So the value is not independent of the shadow camera: it is TEXEL_RATIO texels, where one texel is
// (camera width) / mapSize. This check re-derives it from the page's own camera and map size, so
// widening the shadow camera or changing the map size without rescaling the bias FAILS here instead of
// quietly leaving the surfaces under-offset again.
//
// Where TEXEL_RATIO comes from: ThreeJSIceBreak already ships a working sun.shadow.normalBias = 0.02
// with a 16-unit shadow camera at 2048, i.e. 0.0078125 per texel, i.e. exactly 2.56 texels.
// ThreeJSFerrofluid and ThreeJSIceStack were scaled to the same ratio. It is a ratio calibrated once on
// a page that works, carried across by the quantity that differs -- not a constant chosen per page.
//
// It is also asserted to clear sqrt(2) * texel, what a bare 45-degree slope needs, because this page
// uses PCFSoftShadowMap: r170's soft branch samples a one-texel neighbourhood, so the footprint the
// lookup must clear is wider than a single texel and the sqrt(2) floor is a floor, not a target.
//
// Numeric only. It proves the committed value still follows its derivation. It does NOT prove the
// shadows are free of acne, and it cannot rule out the offset being too large (shadows peeling away
// from their casters). That needs the page served and looked at.
//
// Usage, from checks/: node shadow-check.mjs [--control]
// --control removes the normalBias line from the source this reads, which must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const TEXEL_RATIO = 2.56;   // the sibling pages' proven ratio; the only constant in this file
const raw = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// Strip block comments before matching: the derivation comment next to the fix quotes both the sibling's
// 0.02 and this page's own arithmetic, and a scan over the raw text would read its own explanation.
const src = raw.replace(/\/\*[\s\S]*?\*\//g, '');
const code = process.argv.includes('--control')
  ? src.replace(/sun\.shadow\.normalBias = [\d.]+;/, '')
  : src;

const need = (re, what) => {
  const m = code.match(re);
  assert.ok(m, `${what} is not in the page where this check reads it`);
  return m;
};
const [, mapW, mapH] = need(/sun\.shadow\.mapSize\.set\((\d+), (\d+)\)/, "the sun's shadow.mapSize.set line").map(Number);
const [, lb] = need(/sun\.shadow\.camera\.left = sun\.shadow\.camera\.bottom = (-?[\d.]+)/, "the shadow camera's left/bottom").map(Number);
const [, rt] = need(/sun\.shadow\.camera\.right = sun\.shadow\.camera\.top = (-?[\d.]+)/, "the shadow camera's right/top").map(Number);
const [, bias] = need(/sun\.shadow\.bias = (-?[\d.]+);/, "the sun's shadow.bias line").map(Number);
const [, normalBias] = need(
  /sun\.shadow\.normalBias = ([\d.]+);/,
  "the sun's shadow.normalBias line. Without it, bias alone has to cover every surface angle, which it"
  + ' cannot: a flat depth offset sized for a face square to the sun leaves a grazing one with acne',
).map(Number);

assert.equal(mapW, mapH, `the shadow map is ${mapW}x${mapH}, so a texel is not square and one ratio cannot describe it`);
const width = rt - lb;
assert.ok(width > 0, `the shadow camera's width comes out ${width}; left/bottom and right/top may have been swapped`);
const texel = width / mapW;
const want = texel * TEXEL_RATIO;

assert.ok(
  Math.abs(normalBias - want) < want * 0.02,
  `normalBias is ${normalBias} but one texel here is ${texel.toFixed(9)} units (${width} / ${mapW}), so the`
  + ` sibling pages' ${TEXEL_RATIO}-texel ratio wants ${want.toFixed(8)}. If the shadow camera or the map size`
  + ' changed, rescale the bias with it; if the ratio itself is being changed, change it on every page at once.',
);
assert.ok(bias < 0, `shadow.bias is ${bias}; it should still be a small negative depth offset alongside normalBias`);
assert.ok(
  normalBias > texel * Math.SQRT2,
  `normalBias ${normalBias} is below sqrt(2) x texel = ${(texel * Math.SQRT2).toFixed(8)}, the least a bare`
  + ' 45-degree slope needs -- and this page filters with PCFSoftShadowMap, whose one-texel kernel makes the'
  + ' footprint to clear wider still',
);
assert.ok(
  /renderer\.shadowMap\.type = THREE\.PCFSoftShadowMap;/.test(code),
  'the shadow filter is no longer PCFSoftShadowMap, so the reason this ratio exceeds the sqrt(2) floor no'
  + ' longer applies; re-derive it rather than keeping the number',
);

console.log(`shadow camera ${width} units wide at ${mapW}x${mapH}: one texel is ${texel.toFixed(9)} world units`);
console.log(`normalBias ${normalBias} = ${(normalBias / texel).toFixed(4)} texels (the sibling pages' ratio is ${TEXEL_RATIO})`);
console.log(`clears the sqrt(2) x texel floor of ${(texel * Math.SQRT2).toFixed(8)}; shadow.bias ${bias} kept alongside it`);
console.log('not rasterised: this proves the number still follows its derivation, not that the shadows are clean.');
console.log('slowsmash shadow-check: all passed');
