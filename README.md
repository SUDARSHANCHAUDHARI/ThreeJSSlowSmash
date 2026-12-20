# ThreeJSSlowSmash

**Live demo:** https://slowsmash.three.sudarshantechlabs.com

![License: MIT](https://img.shields.io/badge/license-MIT-green) ![three.js r170](https://img.shields.io/badge/three.js-r170-black) ![WebGL](https://img.shields.io/badge/platform-WebGL-blue)

> A drinking glass slides off a wooden table and breaks on a tiled kitchen floor in slow motion, and the mouse scrubs the moment back and forth, rendered live with three.js.

ThreeJSSlowSmash is a single-page WebGL piece shot like a high-speed camera clip. A tumbler slides to the edge of a table, tips over and falls; just before it hits the floor the clip drops into slow motion, and the glass bursts into jagged pieces, small chips and glass dust. Moving the mouse left and right scrubs through the moment. It is for anyone who likes slow-motion breakage videos.

## Overview

The whole drop is simulated once, at 240 steps a second, and recorded at 120 frames a second. Playback and scrubbing only read the recording, so going backwards and forwards always shows exactly the same break. Each new drop cuts the glass differently. There is no model file, no npm install and no build step.

## Screenshots

![ThreeJSSlowSmash screenshot 1](screenshots/screenshot-1.jpg)

![ThreeJSSlowSmash screenshot 2](screenshots/screenshot-2.jpg)

![ThreeJSSlowSmash screenshot 3](screenshots/screenshot-3.jpg)

![ThreeJSSlowSmash screenshot 4](screenshots/screenshot-4.jpg)

![ThreeJSSlowSmash screenshot 5](screenshots/screenshot-5.jpg)

## Features

- A real-sized tumbler (10.5 cm tall, 2.2 mm walls, 7 mm base) on a wooden table above a black-and-white tiled kitchen floor, against a white stucco wall.
- Lit by a real photographed kitchen at sunset, the low sun coming through window blinds: the glass reflects and refracts its window, cupboards and counter, and the shadows fall long across the tiles.
- Real speed while the glass slides and falls, then slow motion from just before the impact.
- On impact the thick base snaps off whole, the wall breaks into jagged pieces (some long splinters), and chips and glass dust fly out.
- Pieces bounce, tip over and slide to rest on the tiles.
- A camera-monitor readout: the current speed and the time from impact.
- Move the mouse left and right (or drag on touch) to scrub; playback resumes 2.5 s after you stop. A timeline bar, the arrow keys (Shift for bigger steps) and Space (play or pause) do the same.
- **New drop** breaks a fresh glass.
- A hamburger button opens the settings: **Slow motion** (0.04×, 0.10× or 0.25×), and sliders for **Force** and **Bounce** (applied to the next drop).
- Reduced-motion support: with `prefers-reduced-motion`, it plays at real speed.
- A plain message instead of a blank screen when WebGL is not available.

## Usage

Open the page through any static file server, not from the file system: it fetches its HDR light and the textures from the `textures/` folder:

```sh
git clone https://github.com/SUDARSHANCHAUDHARI/ThreeJSSlowSmash.git
cd ThreeJSSlowSmash
python3 -m http.server 8080
# open http://localhost:8080
```

Requirements: a current browser with WebGL 2 and an internet connection. three.js and the fonts load from a CDN.

## How It Works

- **Pieces.** `makePieces` cuts the tumbler into a solid base, wall sectors with jagged sides, each split at zero to two jagged heights, and 36 small chips. `wallPiece` builds each wall piece as a curved shell patch with outer, inner and cut faces.
- **Simulation.** `simulate` slides the glass to the table edge, sets it tipping, and lets it fall under gravity. On first contact with the floor it breaks: each piece starts where it sat in the glass, with the glass's own motion plus a burst outward from its axis and up from the floor.
- **Contacts.** Each body is pushed at the middle of every corner touching the floor, with restitution (Bounce), Coulomb friction and a thin-plate moment of inertia, so a piece that lands on a corner tips over and a flat one bounces straight up.
- **Light.** `textures/blinds_1k.hdr.b64.txt` is Poly Haven's Blinds HDRI (1k Radiance HDR) stored as base64 text. The page fetches it, turns it back into bytes, and hands it to `RGBELoader` through a blob URL; it becomes `scene.environment` and, softly blurred, the background where the wall does not hide it. Both are turned 170° about the vertical (`PHOTO_TURN`) so the photo's sun sits on the left, behind the camera, where the shadow light comes from. The shadow light takes its colour from the photo's brightest pixels and keeps a 35° height so it still reaches the tiles.
- **Wall.** Poly Haven's White Stucco colour, normal and roughness maps, one repeat per metre, tinted a warm off-white.
- **Playback.** Positions are interpolated and rotations slerped between recorded frames, so even 0.04× is smooth. The camera's aim is taken from the recording and smoothed both ways, so scrubbing backwards shows the same shot.

## Tech Stack

- [three.js](https://threejs.org/) r170, loaded as ES modules from jsDelivr through an import map
- `MeshPhysicalMaterial` with transmission and clearcoat, `LatheGeometry`, custom `BufferGeometry`, `Points`, `RGBELoader` for the HDR light, soft shadow maps
- WebGL 2 and GLSL
- HTML and CSS, no framework and no build step
- Fonts: Fraunces and Azeret Mono from Google Fonts
- Textures from the [three.js examples](https://github.com/mrdoob/three.js/tree/r170/examples/textures) (MIT): `floors/FloorsCheckerboard_S_Diffuse.jpg` and `_Normal.jpg` for the tiles, and `hardwood2` colour, bump and roughness maps for the table
- From [Poly Haven](https://polyhaven.com/) (CC0): the [Blinds](https://polyhaven.com/a/blinds) HDRI (1k) for the light, and [White Stucco](https://polyhaven.com/a/white_stucco) colour (2k), normal and roughness (1k) maps for the wall

## Deployment

Served by the shared **threejs-sites** Cloudflare Worker at
**https://slowsmash.three.sudarshantechlabs.com**. A push to `main` does not deploy: after a change, redeploy from the `stl-edge` repo.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Build command | (empty, there is no build) |
| Build output directory | `/` |

`_headers` adds the security headers. There is no `_redirects`: it is one page with no routes.

**Visit counter.** `functions/api/visits.js` is a Cloudflare Pages Function at `/api/visits` (GET reads, POST adds one). The page counts one visit per browser per day and shows the total in the top-right corner. The count is stored in the shared D1 database `sudarshantechlabs-visits`, bound to the Pages project as `DB`, in the row `slowsmash`; the table creates itself. Without the binding, or on a local server, the counter simply stays hidden.

## License

MIT © 2026 Sudarshan Kishor Chaudhari (SudarshanTechLabs) — see [LICENSE](LICENSE). The floor and table textures in `textures/` come from the three.js repository and keep its MIT license. The HDR photo and the wall textures come from Poly Haven and are CC0 (public domain).

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
