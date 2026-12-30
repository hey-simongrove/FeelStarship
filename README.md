<div align="center">

<br />

<h1>✦ &nbsp; F E E L S T A R S H I P &nbsp; ✦</h1>

<h3>STARBASE PAD 2 &nbsp;·&nbsp; REAL-TIME 3D STARSHIP LAUNCH &amp; MECHAZILLA CATCH SIMULATOR</h3>

<p>
  <a href="https://officialbench.com/game/feelstarship">
    <img src="https://img.shields.io/badge/LAUNCH%20LIVE%20SIM-STARBASE%20PAD%202-FF5A1F?style=for-the-badge&logo=spacex&logoColor=white" alt="Launch Live Simulator" />
  </a>
  <a href="https://github.com/hey-simongrove/FeelStarship/stargazers">
    <img src="https://img.shields.io/github/stars/hey-simongrove/FeelStarship?style=for-the-badge&logo=github&color=0F172A&labelColor=1E293B" alt="GitHub Stars" />
  </a>
  <img src="https://img.shields.io/badge/BUILD%20SIZE-400%2B%20KB%20GZIPPED-0EA5E9?style=for-the-badge" alt="400+ KB Gzipped" />
  <img src="https://img.shields.io/badge/STARSHIP-V3%20%C2%B7%20V4%20BETA-6366F1?style=for-the-badge" alt="Starship V3 · V4 Beta" />
  <img src="https://img.shields.io/badge/CRAFTED%20WITH-GPT--6.3--ASTRA%20ULTRA-111827?style=for-the-badge&logo=sparkles&logoColor=38BDF8" alt="Crafted with GPT-6.3-Astra Ultra" />
</p>

<p>
  <strong>English</strong> &nbsp;·&nbsp;
  <a href="docs/i18n/README.zh.md">中文</a> &nbsp;·&nbsp;
  <a href="docs/i18n/README.ja.md">日本語</a> &nbsp;·&nbsp;
  <a href="docs/i18n/README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="docs/i18n/README.es.md">Español</a>
</p>

<p>
  <strong>Walk Starbase Pad 2, ignite 33 Raptor engines, and catch both stages with Mechazilla — in one offline HTML file under 500 KB gzipped.</strong>
</p>

<a href="https://officialbench.com/game/feelstarship">
  <img src="docs/images/night-overview.jpg" alt="FeelStarship — Starbase Pad 2 Night Overview" width="100%" />
</a>

<sub><b>STARBASE PAD 2 · NIGHT STANDBY</b> — Real-time WebGL 2 · Embedded Earth maps, procedural vehicles and audio · <a href="https://officialbench.com/game/feelstarship"><b>Play Now →</b></a></sub>

<br /><br />

<table>
  <tr>
    <td align="center" width="25%">
      <h3><code>400+ KB</code></h3>
      <sub><b>Gzipped Single HTML</b><br />~490 KB total · Zero external assets</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>33 Raptors</code></h3>
      <sub><b>120 Hz Flight Physics</b><br />Real-time methalox plumes &amp; acoustics</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>Dual Catch</code></h3>
      <sub><b>Mechazilla Chopsticks</b><br />Booster catch + Ship flip &amp; restack</sub>
    </td>
    <td align="center" width="25%">
      <h3><code>V3 / V4</code></h3>
      <sub><b>Choose a vehicle</b><br />V3 by default · V4 Beta optional</sub>
    </td>
  </tr>
</table>

</div>

---

## ⚡ Why It's Technically Wild

Everything you see in the screenshots above — the 124.4-meter stainless-steel Starship V3 stack, 33 articulated Raptor engines with cooling channels and turbopumps, OLIT-03 launch tower with a working elevator and 35 switchback stairs, dual-monitor Launch Control Bunker, 3-deck walkable Starship cabin, volumetric searchlights, shock-diamond methalox plumes, real-time reflections, AgX filmic post-processing, and speed-of-sound Web Audio synthesis — compiles into **one standalone HTML file (~490 KB gzipped)**.

- **Zero external 3D models (`.glb` / `.obj`)** — every truss, clamp, weld seam, and heat-shield tile is synthesized in pure TypeScript.
- **Self-contained maps and sound** — NASA Earth Observatory and Natural Earth maps are embedded in the HTML. Vehicle finishes, sky scattering and engine audio are synthesized at runtime.
- **100% offline-ready** — open `dist/index.html` directly in any WebGL 2 desktop browser with no server or internet required.
- **Crafted with GPT-6.3-Astra Ultra** — architected and engineered end-to-end with **GPT-6.3-Astra Ultra**, pushing procedural WebGL 2, custom shaders, and real-time flight simulation to the limit.

---

## 🛸 Vehicle selection

| Vehicle | Status | Highlights |
| :--- | :---: | :--- |
| **Starship V3** | Default | Full Super Heavy + Ship V3 stack, 33-Raptor cluster, hot-stage ring, Pad 2 OLM, OLIT-03 chopsticks, 3-deck cabin, full launch & dual-stage catch/restack |
| **Starship V4** | Beta | 150 m stack (80 m booster + 70 m ship), 42 Raptor 4 engines (33 + 9), 99 MN peak booster thrust, 190 m tower, dual catch and restack |

> [!TIP]
> The start screen previews one vehicle at a time, with **V3** selected by default. In the game, **V3** and **V4 Beta** each have a complete launch site. Select **V3** or **V4** in the bottom bar to switch pads. Both missions keep running independently through countdown, flight and recovery. Reset affects only the selected pad.

Orbit follows the public [Flight 15](https://www.spacex.com/launches/starship-flight-15/) positions [archived by StarDash](https://stardash.live/archive). Select **View orbit** to start over Indonesia, then **Earth view** and **View orbital plane**. After one orbit (about 18 seconds at 300×), playback cuts to the recorded return. The left button skips to the named next phase. **All phases** on the right opens the full list. Use **Flight time** for solar lighting at Starbase and **T−30 s** for the extended countdown. Select **Next sat** during deployment to follow a satellite out of the bay. The 26 releases use the published window with modeled individual times. Scrub the UTC timeline to explore daylight and eclipse. V4 simulates the V3 track. The panel distinguishes WGS84 height from estimated surface clearance. Cloud cover, attitude, engine states and motion between samples are simulated. Choose **Quick catch** for manual booster recovery, solo return or restacking. [Flight data and methods (中文)](docs/orbital-flight.zh.md) · [Earth imagery credits](src/geo/README.md)

---

## 🎯 What You Can Do

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/launch-liftoff.jpg" alt="33-Raptor Night Liftoff" width="100%" />
      <h4>🔥 Launch Sequence &amp; 33-Raptor Liftoff</h4>
      <p>Press <code>2</code> to start a 5-second countdown on V3 or V4. The deluge starts at T−3.5 s. The 33 booster engines ignite one ring at a time from T−2.5 s.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/mechazilla-catch.jpg" alt="Mechazilla Chopstick Catch" width="100%" />
      <h4>🦾 Dual-Stage Mechazilla Catch &amp; Restack</h4>
      <p>In Quick catch mode, catch Super Heavy (<code>4</code>), lower and lock it onto the mount (<code>5</code>), then bring Starship S2 back (<code>B</code>) through plasma reentry, belly-flop flip, and mid-air chopstick catch to restack — or press <code>B</code> from standby for an instant solo Ship return.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/control-bunker.jpg" alt="Launch Control Bunker" width="100%" />
      <h4>🎛️ Command from the Launch Control Bunker</h4>
      <p>Use the two live camera feeds to watch the pad. V4 adds a telemetry display for all 42 engines. Aim at one of the six physical console buttons and press <code>E</code> to operate it.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/raptor-closeup.jpg" alt="Raptor Engine & Turbopump Close-Up" width="100%" />
      <h4>🔬 Inspect Every Raptor &amp; Airframe Detail</h4>
      <p>Open <b>Cameras</b> and choose <b>Upper stage engines</b> to see the V4 cluster of three sea-level Raptors surrounded by six vacuum engines. The 15 views also cover the heat shield tiles, grid fins, hot-stage ring, hold-down clamps and catch rails.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/ground-walk.jpg" alt="First-Person Ground Walk Beneath OLM" width="100%" />
      <h4>🚶 Walk Starbase Pad 2 at True 1:1 Scale</h4>
      <p>Walk under the launch mount, ride the tower elevator from L0 to L3 or climb the switchback stairs. V3 has 35 flights and V4 has 47.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/starship-cabin.jpg" alt="3-Deck Starship Cabin Interior" width="100%" />
      <h4>🧑‍🚀 Board the 3-Deck Starship Cabin</h4>
      <p>Cross the L2 crew bridge at 124 m on V3 or 150 m on V4. Press <code>E</code> to open the airlock, climb the central ladder between the three decks and look out over the launch site.</p>
    </td>
  </tr>
</table>

<div align="center">
  <img src="docs/images/day-overview.jpg" alt="Starbase Pad 2 Daytime Overview" width="100%" />
  <sub><b>SEAMLESS DAY / NIGHT LIGHTING</b> — Press <code>N</code> anytime to transition between Boca Chica daylight and night floodlights, or press <code>C</code> for clean cinema mode.</sub>
</div>

---

## 🎮 Quick Controls

| Key | Action | Key | Action |
| :---: | :--- | :---: | :--- |
| <kbd>1</kbd> | Water deluge system | <kbd>N</kbd> / <kbd>C</kbd> | Toggle Day/Night · Hide/Show HUD |
| <kbd>2</kbd> | Launch countdown (5 s) | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> + <kbd>Shift</kbd> | Walk &amp; sprint (first-person views) |
| <kbd>3</kbd> | Cycle surveillance feeds | <kbd>Space</kbd> / <kbd>Q</kbd> | Jump · Climb cabin ladder up / down |
| <kbd>4</kbd> | Recover Super Heavy booster | <kbd>E</kbd> | Press console buttons, airlock &amp; lift |
| <kbd>B</kbd> | Starship S2 reentry &amp; catch | <kbd>V</kbd> / <kbd>Esc</kbd> | Toggle mouse lock · Drag look |
| <kbd>5</kbd> | Lower to mount / restack | <kbd>F</kbd> / <kbd>M</kbd> / <kbd>R</kbd> / <kbd>H</kbd> | Headlamp · Audio · Reset · Help |

<details>
<summary><b>📊 Dual-Stage Recovery Telemetry &amp; Architecture Notes</b></summary>

<br />

| Recovery Target | Catch Rail Elevation | Contact Clearance | Static Hover Clearance |
| :--- | :---: | :---: | :---: |
| **V3 · Super Heavy booster** | 92 m | 11.8 m above the mount | 11.45 m |
| **V3 · Ship on an empty pad** | 85 m | 25.5 m above the mount | 25.15 m |
| **V3 · Ship above the booster** | 136 m | 4.2 m above the hot-stage ring | 3.85 m |
| **V4 · Super Heavy booster** | 100 m | 12.3 m above the mount | 11.95 m |
| **V4 · Ship on an empty pad** | 102 m | 25.5 m above the mount | 25.15 m |
| **V4 · Ship above the booster** | 162 m | 5.5 m above the hot-stage ring | 5.15 m |

- **Catch rail damping**: Peaks at 0.4 s after contact (0.8 m booster / 0.6 m ship), rebounding smoothly to 0.35 m static compression.
- **Rendering pipeline**: Dual precomputed day/night environment cubemaps, dynamic tower/apron reflections, depth-based ambient occlusion, bloom, AgX tone mapping, and temporal accumulation on stationary cameras.
- **Simulation core**: 120 Hz rigid-body flight & recovery physics (`src/flight.ts`, `src/recovery.ts`), custom methalox plume shaders (`src/plume.ts`, `src/upperPlume.ts`), and speed-of-sound acoustic delay (`src/audio.ts`).

</details>

---

## 🚀 Run Locally & Build

Requires Node.js and a desktop browser with WebGL 2 support.

```bash
git clone https://github.com/hey-simongrove/FeelStarship.git
cd FeelStarship
npm ci
npm run dev       # Start local dev server
```

Build the standalone single-file HTML artifact (`dist/index.html`) and run type-checks & tests:

```bash
npm run check     # TypeScript type-check
npm test          # Automated simulation & geometry tests
npm run build     # Outputs a single self-contained dist/index.html (~490 KB gzipped)
```

Only the [hosted game](https://officialbench.com/game/feelstarship) counts page views through OfficialBench's Umami Cloud proxy. The tracker omits query strings and URL fragments. Local builds and offline copies make no analytics requests.

The hosted page needs the CSP in [deploy/game.conf](deploy/game.conf) to load `/stats/script.js` and send page views to `/stats/api/send`. Publishing the HTML alone leaves the server's CSP unchanged.

---

## 🤝 Sponsor

<div align="center">

<table>
  <tr>
    <td align="center" width="760">
      <br />
      <a href="https://officialbench.com">
        <img src="https://img.shields.io/badge/SPONSORED%20BY-OFFICIALBENCH.COM-0F172A?style=for-the-badge&logo=sparkles&logoColor=FF5A1F" alt="Thanks to officialbench for sponsoring" />
      </a>
      <br /><br />
      <b>✨ Thanks to <a href="https://officialbench.com">officialbench</a> for sponsoring FeelStarship! ✨</b>
      <br />
      <sub>Supporting independent real-time web engineering and hosting the live <a href="https://officialbench.com/game/feelstarship">Starbase Pad 2</a> experience.</sub>
      <br /><br />
      <a href="https://officialbench.com"><b>Visit officialbench.com →</b></a>
      <br /><br />
    </td>
  </tr>
</table>

<br />

<a href="https://www.spacex.com/">
  <img src="https://img.shields.io/badge/THANKS%20TO-SPACEX-0B1220?style=flat-square&logo=spacex&logoColor=white" alt="Thanks to SpaceX" />
</a>
<br />
<sub>Thanks to <a href="https://www.spacex.com/">SpaceX</a> for pushing the boundaries of spaceflight and inspiring this project.</sub>

<br /><br />

<sub>If FeelStarship gave you goosebumps, drop a <b>⭐ Star</b> on <a href="https://github.com/hey-simongrove/FeelStarship">GitHub</a>.</sub>

</div>
