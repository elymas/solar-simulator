# Solar System 3D Simulator

A Korean-language solar system explorer for children. Choose the Moon, compare its width with Earth, then follow a question or explore freely. Picture mode keeps activities available if WebGL fails at startup or stops responding during exploration.

[2027년 1월 업데이트와 검증 기록](docs/updates-2027-01.md) · [업데이트 전 검토서](docs/solar-review-2027-01-01/qa.md)

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-blue?style=flat-square)](https://elymas.github.io/solar-simulator/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)
[![Three.js](https://img.shields.io/badge/Three.js-r175-black?style=flat-square)](https://threejs.org/)

---

## Features

- **Explore the sky.** Select the Sun, eight planets, five dwarf planets, 21 moons, Halley’s comet, two belts and four stars. A separate map adds three nearby stars and lets you revisit the other four.
- **Choose a story.** Each body opens with one Korean fact. Replay it, advance to another, or expand the data and moon panels. The Sun card opens with a safety reminder. Eclipse examples keep it visible too.
- **Find and compare.** Five missions come from a 25-question catalogue each local day. Listen, take picture hints, or try again without a penalty. Place smaller worlds along a diameter to compare the Moon, Mars and the Sun.
- **Experiment.** Explore day and night, Moon phases, Mercury and Venus, volcanoes and ice, Nereid’s orbit, a comet’s ion and dust tails, and light travel. Discoveries are saved separately from the daily mission stickers. Reopen a card to repeat its experiment, or select a sticker to listen and visit again.
- **Earth and spaceflight.** Explore a rotating globe, clouds, solar and lunar eclipses, auroras, meteors and a model ISS. Rocket diagrams combine a travel-time example with an explanation of how distances change.
- **Model scale.** The solar scene uses simplified Keplerian motion, chosen starting phases and compressed distances. Orbital periods drive the clock. Body sizes, ring spacing and Halley’s displayed ellipse are adjusted for visibility. Use comparisons for relative diameters. The model date is independent of the mission calendar.
- **Offline play.** Once the service worker has finished installing, the production app has local fonts, diagrams, textures and recorded Korean narration. The optional aircraft layer fetches a timestamped OpenSky snapshot on demand. Aircraft data are excluded from offline caches.

---

## Tech Stack

| Technology | Purpose | Version |
|---|---|---|
| [Three.js](https://threejs.org/) | 3D rendering engine | r175 |
| [Vite](https://vitejs.dev/) | Build tool and dev server | 6.x |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | PWA manifest and service worker generation | 1.x |
| [@fontsource-variable](https://fontsource.org/) | Self-hosted variable fonts (Inter, JetBrains Mono) | 5.x |
| Vanilla JavaScript | Application logic | ES modules |
| GitHub Actions | CI/CD pipeline | - |
| GitHub Pages | Static hosting | - |

The site is static. Progress and mute preferences stay in this browser under `solar.play` and `solar.muted`. With storage blocked, progress lasts for the session. Enabling aircraft is the only in-app feature that requests a third-party data feed.

---

## Getting Started

### Prerequisites

- Node.js 24 (also used by the deployment checks)
- npm

### Install and Run

```bash
# Clone the repository
git clone https://github.com/elymas/solar-simulator.git
cd solar-simulator

# Install dependencies
npm ci

# Start development server
npm run dev
```

Open `http://localhost:5173/solar-simulator/` in your browser.

### Build for Production

```bash
npm run build
```

Output is written to `dist/`. The `base` path is set to `/solar-simulator/` in `vite.config.js` for GitHub Pages compatibility.

### Verify a production build

```bash
npm run tts:verify
npm test
npm run test:build
npx playwright install --only-shell chromium
npm run test:browser
```

The browser suite serves the existing `dist/` on a temporary loopback port. It checks touches, audio starts, keyboard navigation, accessibility, date rollover, offline reload and WebGL failure. It also completes all 25 missions and reopens all 10 observation cards offline. To also check WebKit, run `npx playwright install webkit` followed by `npm run test:browser -- --webkit`. Use `npm run preview` for manual offline testing.

### Maintain artwork and narration

`npm run models` uses local images, Three.js and Playwright Chromium to rebuild 25 illustrative textures, 35 WebP icons and the paired polar views for the day and night experiment. The source maps and outputs ship with the project.

`npm run tts:check` lists missing recordings. `npm run tts:verify` fails on missing files, a stale index or extra MP3s. Both checks work without an API key. `node scripts/build-tts.mjs --manifest-only` refreshes the index from local files. Review `--dry-run --prune` before removing obsolete files.

**Generating new recordings spends Kie.ai credits.** Use `npm run tts` only for an approved batch. Count all requests including retries. `--limit=N` limits one invocation. The browser, builds and deployment checks never submit paid requests.

### Deploy

A push to `main` runs the checks in GitHub Actions. GitHub Pages receives the tested `dist/` only after they all pass.

```
git push origin main
```

The workflow is defined in `.github/workflows/deploy.yml`.

---

## Project Structure

```
solar-simulator/
├── public/
│   ├── textures/          # Solar System Scope maps and illustrated models
│   ├── tts/               # Indexed Korean MP3 recordings
│   └── icons/             # PWA icons, orbs and rover
├── src/
│   ├── main.js            # Start 3D or fall back to pictures
│   ├── views/             # Shared play layer, SolarSystemView and PictureView
│   ├── core/ViewManager.js    # Animation loop and Earth navigation
│   ├── scene/
│   │   └── SceneManager.js    # Renderer, camera, lights, post-processing
│   ├── planets/
│   │   ├── PlanetFactory.js   # Mesh creation, texture loading, orbit lines
│   │   ├── OrbitalMechanics.js # Keplerian position calculation
│   │   └── planetData.js      # Astronomical constants for all bodies
│   ├── controls/
│   │   └── InteractionManager.js  # Raycasting, hover, click, touch
│   ├── play/
│   │   ├── missions.js        # Mission catalog, daily rotation, completion engine (pure)
│   │   ├── stickers.js        # Sticker inventory persisted to localStorage
│   │   ├── StickerBook.js     # Today, experiments and saved discoveries
│   │   ├── Guide.js           # Picture choices and hints
│   │   ├── Lab.js             # Interactive experiments
│   │   ├── StarMap.js         # Stellar neighbourhood and light travel
│   │   ├── WidthGame.js       # Place smaller worlds along a diameter
│   │   ├── SizeCompare.js     # "크기 비교" count lineup and its ratio math
│   │   ├── RocketTrip.js      # "로켓 발사" overlay: distance, spoken fact, replay
│   │   ├── RocketTripScene.js # Its 3D diagram (own renderer, disposed on close)
│   │   ├── travelFacts.js     # Korean travel-time facts per destination
│   │   └── playEvents.js      # Event seam the mission engine subscribes to
│   ├── data/
│   │   └── FlightDataService.js  # Aircraft snapshot polling, state machine, dead reckoning
│   ├── earth/
│   │   ├── EarthView.js       # Globe view: aircraft, ISS, eclipses, aurora, meteors
│   │   └── EarthHUD.js        # Its Korean control panel and status lines
│   ├── audio/
│   │   ├── tts.js             # Korean speech narration wrapper
│   │   └── sfx.js             # Synthesized chime / twinkle / fanfare (shares the mute toggle)
│   ├── ui/
│   │   ├── InfoPanel.js       # Slide-in sidebar with planet data
│   │   ├── PlanetStrip.js     # Mobile bottom icon strip (≤768px primary selector)
│   │   ├── TimeControls.js    # Play/pause, speed slider, date display
│   │   └── LoadingScreen.js   # Full-screen loading overlay
│   └── utils/
│       ├── constants.js       # Camera defaults, bloom settings, texture paths
│       └── quality.js         # Boot-time render quality tier from device signals
├── .github/workflows/
│   ├── deploy.yml         # Test, build and publish Pages
│   └── flights.yml        # Scheduled worldwide aircraft snapshot -> flight-data branch
├── scripts/
│   ├── test-browser.mjs   # Local Playwright regression suite
│   ├── render-models.mjs  # Reproducible surface and icon rendering
│   └── build-tts.mjs      # Bakes the Korean narration to public/tts (npm run tts)
├── index.html
├── vite.config.js
└── package.json
```

---

## Controls

### Mouse

| Action | Result |
|---|---|
| Left drag | Rotate camera |
| Scroll wheel | Zoom in / out |
| Right drag | Pan camera |
| Click on planet | Open info panel |
| Click on empty space | Close info panel |

### Keyboard

| Key | Action |
|---|---|
| `Space` | Toggle play / pause |
| `R` | Reset camera to default position |
| `Escape` | Close the top dialog, leave Earth or return to the overview |
| `Home` | Reset the model date outside interactive controls |

### Touch (up to 768px wide or 500px tall)

| Action | Result |
|---|---|
| Tap on a planet (finger moves ≤8px) | Select and open info panel |
| Drag (any distance beyond 8px) | Orbit the camera without selecting a body |
| Tap the bottom icon strip | Select the corresponding body in the 3D scene |
| Tap on empty space | Close info panel |

### Time Controls (bottom bar)

- **Play / Pause button** — Toggle simulation
- **Speed slider** — About 0.01 to 501 model days per second on the solar screen
- **Date display** — Shows the simulated calendar date

---

## Texture Sources

Textures are sourced from [Solar System Scope](https://www.solarsystemscope.com/textures/) and used under the **Creative Commons Attribution 4.0 International (CC BY 4.0)** license.

| Texture | File |
|---|---|
| Sun | `2k_sun.jpg` |
| Mercury | `2k_mercury.jpg` |
| Venus | `2k_venus_surface.jpg` |
| Earth (day) | `2k_earth_daymap.jpg` |
| Earth (clouds) | `2k_earth_clouds.jpg` |
| Moon | `2k_moon.jpg` |
| Mars | `2k_mars.jpg` |
| Jupiter | `2k_jupiter.jpg` |
| Saturn | `2k_saturn.jpg` |
| Saturn rings | `2k_saturn_ring_alpha.png` |
| Uranus | `2k_uranus.jpg` |
| Neptune | `2k_neptune.jpg` |
| Stars (Milky Way) | `2k_stars_milky_way.jpg` |

The Earth night map is `2k_earth_nightmap.jpg`. The ten main body icons are relit and cropped renders of the maps above. The Saturn icon has schematic rings and the Neptune icon uses an adjusted colour balance. The 25 other body maps and icons are original teaching illustrations made with `scripts/render-models.mjs`.

Orbital element data sourced from [NASA JPL Approximate Planetary Positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html).

---

## License

This project is released under the [MIT License](LICENSE).

Texture assets are licensed separately under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) by Solar System Scope.
