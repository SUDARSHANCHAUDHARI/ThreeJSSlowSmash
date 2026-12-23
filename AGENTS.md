# ThreeJSSlowSmash Repository Instructions

## Scope

ThreeJSSlowSmash is a single static page, `index.html`, plus nine files in `textures/` (eight textures and one HDR light), with no build step. Its runtime is three.js r170 (ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, physics library, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- The drop is simulated once and recorded; playback and scrubbing only read the recording. Never make playback step the physics, or scrubbing backwards breaks.
- With no tipping, the glass leaves the table edge after 0.12 m / 0.55 m/s and hits the floor sqrt(2 × 0.76 / 9.8) s later.
- Every piece and every speck of dust ends on the floor, not under it, and still, by the end of the recording.
- Dust rests `DUST_LIFT` (10 µm) **above** the floor, never in its plane. A `PointsMaterial` sprite carries one depth across its whole quad, so a speck in the plane is coplanar with the floor over its full area and speckles as the camera moves — unlike the pieces, which touch at a vertex. `polygonOffset` cannot substitute: it applies to polygons, not points. The lift is bounded below by one depth quantum × sin(elevation) at the farthest speck and above by one device pixel; `floor-depth-check.mjs` asserts the lower bound.
- No body turns more than half a turn between two recorded frames. Playback slerps between them, which takes the shortest arc, so a bigger turn is drawn going the other way. `MAX_SPIN` caps the simulated spin at 0.6 of half a turn per recorded frame; do not raise it above 1.0, and do not try to fix this at playback — the recording holds only orientations, so the direction of a turn past 180° is not in it.
- Floor contact applies its impulse at the middle of all points touching the floor.
- Playback runs at real speed until just before the impact, then at the chosen slow-motion speed.
- The textures load from `textures/` by relative path; keep them next to `index.html`. Floor and table: three.js example textures (MIT). Wall: Poly Haven White Stucco (CC0), `white_stucco_diff_2k.jpg`, `_nor_gl_1k.jpg`, `_rough_1k.jpg`.
- The light is Poly Haven's Blinds HDRI (CC0), stored as base64 text in `textures/blinds_1k.hdr.b64.txt`. The page fetches it, decodes it to bytes and loads it with `RGBELoader` from a blob URL; it is `scene.environment` and the blurred background. No `RoomEnvironment`. `PHOTO_TURN` turns both so the photo's sun sits on the left, where the shadow light comes from; change them together — `checks/hdr-check.mjs` asserts the turned sun lands within 5° of `sun.position`'s azimuth, so changing one alone fails.
- The sun carries both shadow offsets: `bias` (a flat depth offset) and `normalBias` (along the surface normal, in world units). `normalBias` is **2.56 texels**, where one texel is the shadow camera's width over its `mapSize` — 3 / 2048 here, so 0.00375. That ratio is calibrated on `ThreeJSIceBreak` (0.02 at 16 / 2048) and shared with `ThreeJSFerrofluid` and `ThreeJSIceStack`; if the shadow camera or map size changes, rescale it, and if the ratio itself changes, change it on every page at once. `checks/shadow-check.mjs` re-derives it from the page.
- Shadow softness comes from `PCFSoftShadowMap`'s own fixed one-texel kernel. Do not set `shadow.radius` on the sun: r170 ignores it under that filter. Widening the shadows means changing `shadowMap.type`, which changes the approved look.
- The hamburger button opens and closes the settings with correct `aria-expanded`.
- `prefers-reduced-motion` plays at real speed.
- When WebGL is unavailable, the page shows the `#nogl` message instead of a blank screen.
- The owner approved the current look on 2026-11-11. Change it only when asked, one part at a time.

## Deployment and visit counter

The site is served by the shared `threejs-sites` Cloudflare Worker, deployed from the `stl-edge` repository. The Worker answers `/api/visits` and holds the D1 binding `DB` (database `sudarshantechlabs-visits`); this page counts in the row `slowsmash`. `functions/api/visits.js` is the older Cloudflare Pages version of the endpoint, kept but not deployed: changing it does not change the live site.

## Verification

Syntax-check the module script before committing:

```sh
awk '/<script type="module">/{f=1;next}/<\/script>/{f=0}f' index.html > /tmp/slowsmash-check.mjs && node --check /tmp/slowsmash-check.mjs
```

The Node checks in `checks/` need three.js r170 in `checks/vendor/` (ignored by Git). From `checks/`, fetch it once:

```sh
mkdir -p vendor
curl -sSfL https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js -o vendor/three.module.js
curl -sSfL https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/RGBELoader.js | sed "s#from 'three'#from './three.module.js'#" > vendor/RGBELoader.js
```

Then run each check and its control from `checks/`. Each check reads `../index.html` or `../textures/`:

```sh
node sim-check.mjs              # exit 0: slide and fall times with no tipping; every piece ends on the floor and still, five seeds
node sim-check.mjs --control         # exit 1: gravity halved in the page code must fail
node sim-check.mjs --control-spin    # exit 1: the MAX_SPIN cap removed, so recorded turns pass 180° and slerp draws them backwards
node hdr-check.mjs              # exit 0: the HDR text decodes to a 2:1 image; clusters its brightest pixels, finds the sun, and checks the shadow light points where PHOTO_TURN puts it (0.15° apart)
node hdr-check.mjs --control    # exit 1: the same bytes without the Radiance header must fail
node hdr-check.mjs --control-centroid   # exit 1: the old mean-of-all-bright-pixels, which answers -30.1° and misses the light by 75.9°
node floor-depth-check.mjs      # exit 0: no resting piece face lies in the floor plane, and no resting surface comes within one 24-bit depth quantum of the floor (closest 4.3 quanta, two viewports, five seeds)
node floor-depth-check.mjs --control-flat   # exit 1: each piece's biggest face laid flat in the floor plane — the withdrawn finding's premise — gives 421 coplanar faces and 1.33 M device pixels inside one quantum
node floor-depth-check.mjs --control-dustflat   # exit 1: DUST_LIFT set back to 0, putting all 260 specks in the floor plane again: 49 407 device px of sprite a drop at 0.00 quanta
node shadow-check.mjs           # exit 0: normalBias is still 2.56 texels of the sun's own shadow map (3 / 2048 → 0.00375) and clears the sqrt(2) floor, with bias kept alongside
node shadow-check.mjs --control # exit 1: the normalBias line removed, leaving bias to cover every surface angle on its own
```

`sim-check.mjs` cuts the page's own code from "the glass" section up to "scene" and runs it with a seeded random, so keep those two section comments. `floor-depth-check.mjs` cuts the same section and additionally reads the camera's `fov`/`near`/`far`, `placeCamera`'s offsets, `buildCameraPath`'s aim height, the dust sprite size and the floor mesh's own lines straight out of the page; it asserts it found each one, so renaming or reshaping those lines fails the check rather than silently measuring a stale camera. `hdr-check.mjs` also takes the text path and the original Poly Haven `.hdr` to confirm they match byte for byte.

A shader or WebGL error does not show up in these checks. It only appears in the browser console, so serve the folder (`python3 -m http.server -b 127.0.0.1`) and ask the owner to confirm the render. The bind address is not optional: `http.server` listens on every interface by default and serves dot-directories, so without it anyone on the same network can read the whole repository folder, generated local state and caches included. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12. All items are struck through: each was fixed on 2026-12-04 except the resting-pieces one, which was measured and withdrawn. The fixes were confirmed still present in the code on 2026-12-23. None has been confirmed on screen by the owner. Fix only what he confirms on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- ~~Flicker, medium: tiny chips reach 494-733 rad/s after hitting the floor and turn more than half a turn between the 1/120 s recorded frames, so the slerp spins them backwards in slow motion. The physics is plausible for tiny chips; fix the playback (record more often or cap displayed spin).~~ **Fixed 2026-12-04.** Reproduced, and smaller than recorded: counting only the frames each body is drawn in, 80 of 80035 frame pairs (0.10%) turned past 180°, worst 323.9°, across 14 bodies. Capping at playback is impossible — the recording holds only orientations, so once a turn over 180° is in it the direction is gone — so `MAX_SPIN` caps the simulated spin at 0.6 of half a turn per recorded frame (226 rad/s, still 36 turns a second). Covered by check 3 in `checks/sim-check.mjs`, with `--control-spin`.
- ~~Flicker (suspicion): resting pieces sit exactly at y=0 and may fight the floor.~~ **Measured and withdrawn 2026-12-04. Nothing in the page was changed.** The first half is true and the second does not follow. True: `stepBody` resolves a floor contact with `b.pos.y -= minY + b.pos.y`, so a resting body's lowest point sits exactly in the plane the floor occupies — the floor mesh is only `rotation.x = -PI/2` with no `position`, so that plane is y = 0. But a body does not come to rest on a **face**: over five seeds, 244 of 257 resting bodies touch the plane, 239 of them by exactly one vertex and 5 by an edge, and **not one triangle of any piece is coplanar with the floor**, so there is no overlapping area to fight over. The surface around a contact does lie nearly tangent, and that is what the arithmetic had to settle. Depth fighting is decided along a single camera ray, not vertically: a surface h above the floor hides floor the ray reaches h / sin(elevation) further on. This is a 61.0 mm high camera, so the elevation to a resting piece is 26° at the nearest and 2.7° at the farthest, and dividing by that sine turns micrometres of height into tens of micrometres of depth. With the page's `near` 0.01, `far` 30 and a 24-bit depth buffer the quantum is 0.11 µm of view distance at the nearest resting surface and 10.1 µm at the farthest, and measured with real projection matrices at two viewports, **no sample of any resting piece surface is within one quantum — the closest is 4.3 quanta clear** (a chip edge 1.6 µm up, 1.07 m away). For the record, a deliberate standoff at the farthest piece would have had to be over 0.47 µm (one quantum) and under 337 µm (one device pixel), a window of 711×, so this was never a number that needed picking. `checks/floor-depth-check.mjs` holds the measurement; its `--control-flat` lays each piece's biggest face in the plane — exactly what this finding assumed — and finds 421 coplanar faces and 1.33 M device pixels inside one quantum, so the measurement has teeth. Two things it does not settle: whether any of this was ever visible on screen (that needs the browser, which these checks do not use), and a **16-bit** depth buffer, which would quantise at 2.59 mm of view distance at the far pieces and would fight; WebGL2 gives 24-bit in practice, and the page does not ask for anything else.
- ~~Flicker (suspicion, 2026-12-04): what **is** exactly in the floor plane, with area, is the dust.~~ **Fixed 2026-12-04, with one correction to how it was first written.** `if (d.pos.y < 0) { d.pos.y = 0; ... }` clamped every resting speck to exactly y = 0, and all 260 ended there. A `PointsMaterial` sprite carries the single depth of its centre across its whole quad, so unlike the pieces — which touch at a vertex or an edge and have no area in plan view — a resting speck was coplanar with the floor over its **whole area**: about 49 000 device pixels of sprite a drop at 3840×2160, 11 000 at 390×844 dpr 2.
  **The correction:** the first write-up said `gl.LESS` discarded the far half of each speck. r170 defaults `depthFunc` to `LessEqualDepth` and this page never overrides it, so an exact tie *passes*. What actually happened is less tidy and worse: the floor's depth comes from interpolating a triangle and the sprite's from its own vertex, so at nominally equal depth the comparison fell to rounding, per pixel and per camera angle — a shifting speckle rather than a clean half.
  Fixed by resting the dust `DUST_LIFT = 1e-5` (10 µm) above the floor instead of in it. `polygonOffset` cannot do this job: `POLYGON_OFFSET_FILL` applies to polygons, not points. The value is bounded rather than chosen — a height h above the floor hides floor the same ray reaches h / sin(elevation) further on, so the lower bound is one depth quantum scaled by sin(elevation), **0.56 µm** at the farthest speck (1.562 m, 2.2°), and the upper bound is one device pixel, **531 µm** there. 10 µm is 17.9× above the floor, 53× under a pixel and 250× smaller than the sprite itself, and buys **18.7 to 22.7 depth quanta** of measured separation. The contract that every speck ends on the floor and not under it still holds: 10 µm is above the floor. Now **asserted** by `floor-depth-check.mjs` rather than merely reported, with `--control-dustflat` reproducing the old 49 407 px at 0.00 quanta. **Still not seen in a browser.**
- ~~Low: New drop while paused leaves the timeline slider stale; dust buffer recreated per drop without dispose.~~ **Fixed 2026-12-04.** `newDrop` calls `setTime(0)` instead of setting `play.t`, so the slider moves with it, and the dust position buffer is allocated once and zeroed per drop.
- ~~Tooling: `checks/hdr-check.mjs` finds a sunlit patch at -30 degrees on Blinds, not the sun; the page light is still correct.~~ **Fixed 2026-12-04, and the page light is confirmed correct to 0.15°.** The check averaged the brightest 0.05% of pixels into one direction, but at that threshold they are **sixteen disjoint clusters**, and a mean over disjoint clusters is not a direction of anything. Blinds is an interior at sunset: the sun arrives as one 17-pixel patch peaking at 9078, then lies around the room as large sunlit patches peaking at 67–441. The old −30.1° was the sun dragged below the horizon by those patches. What separates the source from its patches is **peak brightness, not area** (9078 against 441, a factor of 20), so the check now flood-fills the bright pixels, takes the cluster holding the brightest pixel, and asserts it out-peaks the runner-up 5×, so "brightest patch is the source" is measured rather than assumed. It then turns that azimuth by the page's own `PHOTO_TURN` and asserts it lands on the page's own `sun.position` azimuth: **−46.0° − 169.90° = 144.09° against the light's 144.25°, 0.15° apart.** Elevation is deliberately unmatched and reported rather than asserted, for the reason the light contract already gives. `--control-centroid` reproduces the original arithmetic exactly, reaching the same −30.1°, and fails by 75.9°.
- ~~Low (verified): `shadow.radius` does nothing with `PCFSoftShadowMap` in r170; the soft branch never reads `shadowRadius`.~~ **Fixed 2026-12-04.** Confirmed in the r170 shader: `getShadow`'s `SHADOWMAP_TYPE_PCF_SOFT` branch uses a bare `texelSize` and never reads `shadowRadius`, which appears only in the `SHADOWMAP_TYPE_PCF` branch. The dead line was deleted and a comment left in its place.
- ~~Low: `RGBELoader().load` has no onError, so a failed HDR shows no message and the blob URL is never revoked.~~ **Fixed 2026-12-04.** `load` has an onError that revokes the blob URL and logs; the surrounding `fetch().catch` cannot see a loader failure.
