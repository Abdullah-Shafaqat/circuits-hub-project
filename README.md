# Circuits Hub
website address:https://abdullah-shafaqat.github.io./circuits-hub-project/

**Circuits Hub** is an interactive browser-based DC circuit workbench featuring an infinite pan-and-zoom schematic editor, a **Modified Nodal Analysis (MNA)** circuit solver, animated current-flow visualization, and a live **Digital Multimeter (DMM)** with a rotatable 3-mode dial and draggable test probes.

---

## Core Features

### 1. Infinite Schematic Grid & Viewport Navigation
- **Infinite Pan & Zoom Canvas:** Built on dynamic SVG `viewBox` projection (`src/viewport.js`) so you can build circuits across arbitrary positive and negative grid coordinates without running out of space.
- **Smooth Camera Controls:**
  - **Scroll wheel:** Zooms smoothly (`25%` – `300%`) anchored directly under your cursor.
  - **Pan:** Drag empty grid space, hold `Space` + drag, or middle-click drag (`Shift + Wheel` / trackpad horizontal scroll also pans).
  - **Quick Controls:** Toolbar buttons for **Zoom Out (`−`)**, **Reset (`100%`)**, **Zoom In (`+`)**, and **Center** (auto-frames the active circuit).
- **Clean Canvas Toggle:** A floating **Labels** toggle in the lower-right corner of the canvas hides or restores component IDs and value badges (`R1 1000 Ω`, `V1 12 V`, `I1 10.00 mA`, `S1 ON/OFF`) on demand.

### 2. Circuit Components & Smart Placement
- **Components Library:**
  - **DC Source (`V`):** Ideal independent DC voltage source with editable voltage (`V`) and a **Flip Polarity (+/−)** button.
  - **Current Source (`I`):** Ideal independent DC current source with directional arrow symbol, editable current (`A`, default `0.01 A` / `10.00 mA`), and a **Flip Direction (→)** button.
  - **Resistor (`R`):** Positive-resistance element (`Ω`) with editable value.
  - **Wire (`W`):** Zero-resistance conductor that can be drawn horizontally, vertically, or at any angle, automatically splitting across intermediate integer grid nodes with solder junction dots.
  - **Switch (`S`, SPST):** Clickable single-pole single-throw switch symbol (`ON` closed / `OFF` open). Click directly on the switch on the grid (or use **Turn Switch ON/OFF** in **Component Properties**) to energize or open-circuit a loop live—even while the simulation is running.
  - **Ground (`GND`):** `0 V` reference node (multiple Ground symbols share the same `0 V` reference net).
  - **DMM:** Opens the live Digital Multimeter panel or drops an inline DMM readout marker on the grid.
  - **Delete:** Single-click removal (or right-click any component on the grid at any time).
- **Smart Terminal Snapping:** Clicking near the side or lead of an existing resistor, voltage source, current source, switch, wire, or ground automatically snaps to its nearest electrical terminal so wiring starts cleanly without misclicks.
- **Drag-to-Move, Rotate 90° (`R`) & Undo/Redo:** Drag any placed component to reposition it across the infinite grid, or press **`R`** (or click **Rotate** in the toolbar / **Rotate 90° (R)** in **Component Properties**) to rotate a component 90° clockwise while keeping all electrical connections intact via automatic collision-free bridge wires (4 presses restore the exact original layout with zero drift). Includes a 60-step **Undo / Redo** stack (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, or `Ctrl/Cmd+Shift+Z`) and **Delete All**.

### 3. Modified Nodal Analysis (MNA) Solver & Simulation
- **Run & Stop Simulation:** Press **Run** to solve node voltages, resistor voltage drops, branch currents, and power dissipation using Modified Nodal Analysis with union-find net collapsing and Gaussian elimination with partial pivoting (`src/solver.js`). Press **Stop** to halt active simulation overlays while keeping your schematic intact.
- **Open-Switch Isolation Handling:** When an open SPST switch breaks a branch's path to `GND`, the solver automatically stabilizes the isolated island with a high-impedance bleed conductance so open-circuited loops solve cleanly to `0.0000 A` instead of throwing a false missing-ground error.
- **Wire & Switch Current Flow (KCL):** Solves a per-node conductor Laplacian using Kirchhoff's Current Law to determine exact current magnitude and direction along every wire segment and closed switch.
- **Animated Current Dots:** Displays smooth, glowing circular current dots and directional chevrons traveling in the exact direction of conventional current flow (toggleable via **Current Flow**). Dot speed scales monotonically with current magnitude at a constant world pixels-per-second rate so higher-current branches visibly outrun lower-current ones, and persistent SVG layering keeps dot animations uninterrupted while moving the cursor, panning, or zooming.
- **Clutter-Free Hover Inspection:**
  - Hovering over any connected grid node opens a floating popup showing its node ID, exact voltage, and coordinates (e.g., `N2 · 6.000 V (20, 8)`).
  - Hovering over any component opens a live electrical inspector card with its value, voltage drop, current, flow direction, and power (`mW` / `W`).
- **Validation & Diagnostics:** Detects and reports missing ground references, truly floating disconnected components, non-positive resistances, ideal voltage-source short circuits, and singular matrices (such as conflicting parallel voltage sources or open-circuited/conflicting series current sources). Ideal shorted current sources are supported and solve cleanly with `0 V` drop.
- **Built-In Examples & Formatted Report:** Includes one-click **Series Example** (`12 V` + two `1 kΩ` resistors for an instant `6.00 mA` / `6.000 V` split check) and **Parallel Example** presets, structured result tables (**Node Voltages**, **Resistor Voltages**, **Branch Currents**), and a copyable plain-text analysis report.

### 4. Interactive Yellow Digital Multimeter (DMM)
- **3-Position Rotary Dial:** Drag or click the dial (or use arrow keys) to switch between:
  - **`Ω` (Resistance):** Computes exact passive equivalent resistance between Red (`+`) and Black (`−`) probes with DC voltage and current sources treated as open circuits (`Ω`, `kΩ`, `MΩ`, `0.00 Ω` for shorts/closed switches, `OL` for open circuits/open switches).
  - **`V` (DC Voltage):** Measures signed differential voltage (`V_red − V_black`) between any two connected nodes.
  - **`A` (DC Current):** Measures signed branch or conductor current across a resistor, DC voltage source, DC current source, wire segment, or switch—or pick a branch directly via the **Branch** selector.
- **Live Drag-and-Drop Probes & Cables:** Pick up the **Red (`+`)** and **Black (`−`)** probes from the meter sockets and drop them directly onto any node, wire, or component on the schematic. Curved Red and Black probe cables stay dynamically connected from the probes back to the meter, and closing the DMM automatically disconnects all probes and clears leads.
- **Realistic Metering Behavior:**
  - Displays standby (`---`) when the simulation is stopped.
  - Simulates a `1 second` (`1000 ms`) settling fluctuation whenever probes connect or the circuit begins running before locking onto the exact reading.
  - Includes **HOLD** (freeze current reading), **Swap (`⇄`)** (reverse probe polarity), **BR** (cycle component branches), and **CLR** (disconnect probes).

### 5. Theme, Workspace Persistence & Branded PNG Report Export
- **Light & Dark Themes:** Top-right **Light / Dark** toggle switch persisted across browser sessions in `localStorage`.
- **Save & Update Circuits:** Save named circuits to browser `localStorage`, track unsaved edits with an indicator, update existing saved circuits in place, reload saved schematics with their probe positions, or delete old entries.
- **Save Circuit & Results as PNG (`Save PNG`):** One-click download of a crisp 2× Retina (`2240 px` wide) engineering report PNG (`src/exportReport.js`) containing **only the circuit schematic and all analysis results** (auto-solving first if needed). Includes the **Circuits Hub** logo in the top-left corner, subtle tiled & schematic watermarks, tightly framed schematic annotations (node voltage pills + current arrows), summary KPI cards, **Node Voltages**, **Resistor Voltages**, **Branch Currents**, and verbatim **Printed Output Summary** tables. Works completely offline and on `file://`.

---

## Project Architecture

```text
├── index.html            # Three-column workbench layout, toolbar, DMM faceplate & inspector markup
├── app.js                # Standalone browser IIFE bundle (auto-built from src/main.js for file:// & GitHub Pages)
├── PROMPTS.md            # Chronological prompt history documenting how the app was built
├── src/
│   ├── main.js           # Application state, pointer/drag/pan/zoom interactions, DMM & UI wiring
│   ├── solver.js         # Modified Nodal Analysis (MNA) solver, KCL wire/switch flows & inspection
│   ├── dmm.js            # DMM measurements (V / A / Ω), equivalent resistance matrix & 1s settling
│   ├── renderer.js       # Persistent-layer SVG infinite grid, symbols, animated current dots & probes
│   ├── exportReport.js   # 2× Retina Canvas 2D PNG report exporter (logo, watermarks, circuit & results)
│   ├── viewport.js       # Camera viewBox math, world/grid transforms & smart terminal snapping
│   ├── history.js        # Immutable 60-step Undo / Redo state snapshot stack
│   ├── storage.js        # localStorage persistence with try/catch in-memory fallback for restricted file://
│   ├── styles.css        # Light & Dark theme styling, DMM instrument visuals & responsive layout
│   └── *.test.js         # 35 unit tests covering solver, rotation, dots, DMM, exporter, viewport, history & storage
├── vite.config.ts        # Vite config with relative base ('./') and automatic standalone app.js bundling
├── package.json          # Vite dev/build scripts & dependencies
└── tsconfig.json         # TypeScript / type-check configuration (`tsc --noEmit`)
```

---

## Controls & Keyboard Shortcuts

| Action | Control |
| --- | --- |
| Place two-terminal component (`DC Source`, `Current Source`, `Resistor`, `Wire`, `Switch`) | Select tool, then click start node and end node (or drag from start to end) |
| Toggle SPST Switch (`ON` / `OFF`) | Click the switch on the grid, or click **Turn Switch ON / OFF** in Properties |
| Move component | Drag component in Select mode |
| Rotate selected component (90° CW, keeping connections) | Press **`R`**, click toolbar **Rotate**, or click **Rotate 90° (R)** in Properties |
| Save circuit & all results as PNG report | Click **Save PNG** in the top header bar |
| Delete component | Right-click component on grid, select & press `Delete`/`Backspace`, or use **Delete** tool |
| Pan infinite grid | Drag empty canvas, hold `Space` + drag, or middle-mouse drag |
| Zoom grid | Mouse wheel (cursor-centered) or toolbar `−` / `100%` / `+` buttons |
| Center circuit | `Home` key or toolbar **Center** button |
| Undo / Redo | `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` (or `Ctrl/Cmd + Shift + Z`) |
| Cancel placement / Deselect | `Esc` |

---

## Getting Started

### Prerequisites
- Node.js (v18+ recommended)

### Install & Run Locally

```bash
# Install dependencies
npm install
#if doesn't work use:
npm install --legacy-peer-deps

# Start the development server on http://localhost:3000
npm run dev
```

### Build, Lint & Unit Tests

```bash
# Run all 35 unit tests (solver, DMM, renderer, exporter, viewport, history, storage)
node --test src/*.test.js

# Type-check / lint
npm run lint

# Build production bundle (also regenerates ./app.js and ./dist/app.js with relative paths)
npm run build
```

### Opening Directly (No Server) or Hosting on GitHub Pages
- **Double-Click `index.html`:** Keep `app.js` and the `src/` folder (specifically `src/styles.css`) in the same folder as `index.html`. Opening `index.html` directly loads the classic bundled `./app.js` script without ES module CORS errors, and falls back to in-memory storage if the browser restricts `localStorage` on `file://`.
- **GitHub Pages:** Deploy either the repository root (`index.html`, `app.js`, `src/styles.css`) or the built `dist/` folder (`dist/index.html`, `dist/app.js`, `dist/assets/`). All local links use relative `./` paths so the app works from a repository subpath.

---

## Prompt History, Issues & Results (Start to Present)

Every prompt given from the start of the project is listed below (edited for clarity), along with whether it worked, any issue encountered, and the current verified result.

| # | Refined Prompt Summary | Status | Issues Encountered | Result |
| --- | --- | --- | --- | --- |
| 1 | Build initial single-page DC circuit grid editor and MNA nodal analysis solver (`10 V` source + two `100 Ω` series resistors) | **Worked** | None | Built core layout, SVG grid, MNA solver, and starter circuit. Verified by unit tests and browser checks. |
| 2 | Add a Digital Multimeter (DMM) for `DC V`, `DC A`, and `Ω` measurements | **Worked** | None | Added `src/dmm.js`, LCD readout, node/branch probing, and passive resistance calculation. |
| 3 | Add a way to disconnect the DMM | **Worked** | None | Added **Disconnect** button and cleared probe/branch state cleanly (`—`). |
| 4 | Add a **Stop** button next to **Run** | **Worked** | None | Halts active simulation overlays and clears tables without deleting components. |
| 5 | Expand the grid size and add Save / Update circuit persistence | **Worked** | Initially needed badge collision tweaks on the larger grid | Expanded grid workspace and added `localStorage`-backed Save New / Update / Load / Delete. |
| 6 | Rename the header brand to **Circuits Hub** | **Worked** | None | Updated header brand title and document `<title>` to **Circuits Hub**. |
| 7 | Add live left/right yellow bench DMM with rotatable 3-mode dial (`Ω` / `V` / `A`) and draggable live probes with connected wires | **Worked** | Initial request placed DMM on the left; refined in follow-up prompts to the right panel | Built yellow DMM faceplate in the right panel with 3-switch rotary dial and drag-and-drop Red/Black probes with live cables. |
| 8 | Keep probes and probe cables connected to the circuit while active | **Worked** | None | Curved Red and Black probe cables stay dynamically anchored between grid pins and meter. |
| 9 | Remove old `#right-dmm-card` section and replace with yellow screen DMM & probes on the right | **Worked** | None | Removed legacy DMM card and consolidated into the yellow bench DMM panel on the right side. |
| 10 | Disconnect probes automatically when the DMM is closed | **Worked** | None | Closing the DMM clears `posPoint`, `negPoint`, `branchId`, and removes probe cables from the canvas. |
| 11 | Keep the schematic grid aligned cleanly at the top | **Worked** | None | Anchored `.stage-column` and `.canvas-frame` at the top of the workspace. |
| 12 | Make the schematic grid infinite with pan and zoom | **Worked** | Triggered `ResizeObserver loop completed with undelivered notifications` warning in browser | Implemented dynamic `viewBox` infinite SVG grid with cursor-anchored zoom, drag-to-pan, and **Center** control. |
| 13 | Fix the `ResizeObserver` runtime error | **Fixed** | `ResizeObserver` fired synchronously inside resize layout pass | Debounced resize handling with `requestAnimationFrame` and dimension-delta guards; warning resolved. |
| 14 | Fix wiring connection issue when clicking a component's side | **Fixed** | Clicking near a component's side/body failed to pick its terminal and start wiring | Added distance-to-segment terminal snapping (`resolvePlacementPoint`) so side clicks snap cleanly to the nearest terminal. |
| 15 | Add Light/Dark theme switch (top right), gate DMM readings on running circuit with ~1 s fluctuation, remove top pointer coords, and add lower-right **Labels** toggle | **Worked** | None | Added persisted Light/Dark switch, `1000 ms` DMM settling animation when running (`---` when stopped), removed top coords, and added **Labels** toggle bar. |
| 16 | Add an interactive ON/OFF Switch symbol (`SPST`) and remove `1 2 3 4 5 6` badges from Components Library | **Worked** | Open switches isolating `GND` initially risked singular-matrix / missing-ground errors; stationary clicks vs drags needed separation | Removed `.tool-key` badges, added clickable `ON`/`OFF` SPST switch with `1e-9 S` bleed stabilization for open loops (`0 A`), and verified DMM `0.00 Ω` (ON) vs `OL` (OFF) & `0.0000 A` (OFF). |
| 17 | Remove always-on node voltage badges from the simulation grid; keep hover popup only | **Worked** | None | Removed persistent `.node-tag-bg`/`.node-tag-text` badges while keeping `#node-hover-tooltip` on cursor hover and the right-hand node table. |
| 18 | Create a `PROMPTS.md` file describing all build prompts from start | **Worked** | Earlier `PROMPTS_AND_RESULTS.md` was deleted externally | Created `PROMPTS.md` documenting prompts 1–13 cleanly. |
| 19 | Create a complete GitHub `README.md` showing all features and functions | **Worked** | None | Created `README.md` with features, architecture, controls, and setup instructions. |
| 20 | Change `/src/main.js` and `/src/styles.css` to `./src/main.js` and `./src/styles.css` in `index.html` for GitHub Pages | **Worked (Needed Follow-Up for `file://`)** | Relative paths alone work on GitHub Pages, **but do not fix double-clicking `index.html`** because browsers block `<script type="module">` over `file://` due to CORS | Updated paths in `index.html`; followed up with standalone bundling in Prompt 21. |
| 21 | Make double-clicking `index.html` load the full website identically without a server | **Fixed in Follow-Up** | Initial standalone bundle still crashed before drawing the canvas in browsers where `localStorage` throws `SecurityError` on `file://`. Also automated browser tests block direct `file://` URLs. | Bundled `src/main.js` into classic IIFE `./app.js` via `esbuild`, set Vite `base: './'`, stripped `crossorigin` on built CSS, and changed brand logo link to `./index.html`. |
| 22 | Fix: canvas is not loading when opening `index.html` | **Fixed (With One Practical Note)** | `src/storage.js` accessed `window.localStorage` without `try/catch`, throwing `SecurityError` before `updateUI()` ran (leaving `#circuit-svg` completely empty with 0 children). Also, opening `index.html` *alone* without `app.js` and `src/` next to it will still leave the canvas blank. | Wrapped `localStorage` reads/writes with `try/catch` and an in-memory fallback (`src/storage.js`), ensured `.canvas-viewport` keeps `min-height: 380px`, switched to `<script src="./app.js"></script>`, and rebuilt `app.js` & `dist/`. **Verification:** 25/25 unit tests pass, `tsc --noEmit` & `vite build` pass, and plain static HTTP server testing with `window.localStorage` forced to throw `SecurityError` renders all 7 components and solves `50.00 mA` with 0 console errors. |
| 23 | Update Series Example to `12 V` with two `1 kΩ` resistors for a one-click `6 mA` check | **Worked** | None | Updated `createStarterCircuit()` (`V1 = 12 V`, `R1 = 1000 Ω`, `R2 = 1000 Ω`), popover defaults, and tests. Verified `N1 = 12.000 V`, `N2 = 6.000 V`, `6.00 mA` with 0 console errors. |
| 24 | Add a DC **Current Source** option | **Worked** | None | Added `current_source` (`I1`, default `0.01 A` / `10.00 mA`) tool, circle-and-arrow SVG symbol (Light/Dark themes), MNA RHS stamping, **Current (A)** & **Flip Direction (→)** inspector controls, hover inspection, terminal snapping, and DMM support (`Ω` treats it as open). **Verification:** 28/28 unit tests, build, lint, and Light/Dark browser checks pass with 0 console errors. |
| 25 | Update `PROMPTS.md` and `README.md` | **Worked** | None | Synced both documentation files with the Current Source, `12 V` / `1 kΩ` Series Example, and latest prompt log. |
| 26 | Add Rotate 90° command (`R`) keeping all electrical connections intact | **Worked** | Rotating long components 180° initially hit original anchors; test assumed fixed `N1` ordering; hover popover stayed open after pressing `R` | Added `rotateComponentKeepingConnections()` in `src/solver.js` with L/U bridge wire routing, inward shrink/perpendicular shift candidates, zero-drift `rotAnchors`/`rotStep`, toolbar **Rotate** & inspector buttons, shortcut `R`, and `hideCompPopover()`. Verified across `90°`/`180°`/`270°`/`360°`. |
| 27 | Add animated current dots moving in flow direction and faster for higher current | **Worked** | Older dashed overlay normalized speed to `maxCurrent`, hiding single-loop speed changes and lacking crisp circular dots | Added monotonic speed/duration helpers (`computeCurrentDotSpeed` / `computeCurrentDotDuration`) and dual-layer glowing circular dots in `src/renderer.js` & `src/styles.css` (constant px/s world speed, stopping at source rims, Light/Dark themes, `0` dots below `1e-9 A`). |
| 28 | Fix stuck/stuttering current-flow animation when moving the cursor anywhere on the canvas | **Fixed** | `renderSchematic()` cleared `svg.innerHTML = ''` on every hover update, destroying/recreating dot nodes and restarting CSS animations | Kept all 7 top-level SVG layer `<g>` nodes permanently mounted and added `buildSolvedOverlayKey()` so `.solved-overlay` stays untouched during hover, pan, and zoom. Verified bit-for-bit identical animation `startTime` in Playwright and added `src/renderer.test.js`. |
| 29 | Add **Save PNG** to download only the circuit and all results as a professional image with top-left app logo and watermark | **Worked** | First click handler hit a stale `updateRunStopControls()` call (fixed to reuse `runAnalysis()`); initial Parallel PNG review spotted slight label crowding (`R2`, `GND` vs `180.00 mA`) and watermarks hidden behind white cards | Added `src/exportReport.js`, `src/exportReport.test.js`, and header **Save PNG** button. Renders a crisp 2× Retina (`2240 px` wide) Canvas 2D PNG with top-left **Circuits Hub** logo, tiled & centered watermarks, clean annotated schematic (`GND` placed below ground bars), KPI strip, full tables, and printed summary. **Verification:** 35/35 unit tests, build, lint, and full-page Playwright PNG inspection pass with 0 console errors. |
| 30 | Update `PROMPTS.md` and `README.md` with all prompts, issues, and results from start to present | **Worked** | None | Updated both docs with entries through Rotate 90°, animated current dots, hover animation fix, and branded PNG report export. |

### Known Limitations & What to Keep in Mind
- **Opening `index.html` locally (`file://`):** `index.html` cannot load alone as a single orphaned file—keep **`app.js`** and the **`src/`** folder right next to it in the same directory (or serve the **`dist/`** folder, which includes `dist/index.html`, `dist/app.js`, and `dist/assets/`).
- **Direct `file://` automated test limitation:** The headless Chromium test runner in this workspace blocks navigating directly to `file://` URLs, so local offline behavior was verified using a plain Python static HTTP server (`no Vite`), verifying zero `import`/`export` statements inside `app.js`, zero local `crossorigin` or `type="module"` tags in `index.html`/`dist/index.html`, and injecting a `SecurityError` on `window.localStorage` to confirm the canvas still renders and simulates cleanly.
- **Persistent saves on strict `file://`:** If your browser blocks `localStorage` for local `file://` files, saving/updating circuits still works during the active session via in-memory fallback, but will not persist after closing the tab unless hosted on HTTP/HTTPS (such as GitHub Pages or `npm run dev`).

