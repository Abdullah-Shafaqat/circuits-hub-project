# Circuits Hub

**Circuits Hub** is an interactive browser-based DC circuit workbench featuring an infinite pan-and-zoom schematic editor, a **Modified Nodal Analysis (MNA)** circuit solver, animated current-flow visualization, and a live **Digital Multimeter (DMM)** with a rotatable 3-mode dial and draggable test probes.

---

## Core Features

### 1. Infinite Schematic Grid & Viewport Navigation
- **Infinite Pan & Zoom Canvas:** Built on dynamic SVG `viewBox` projection (`src/viewport.js`) so you can build circuits across arbitrary positive and negative grid coordinates without running out of space.
- **Smooth Camera Controls:**
  - **Scroll wheel:** Zooms smoothly (`25%` – `300%`) anchored directly under your cursor.
  - **Pan:** Drag empty grid space, hold `Space` + drag, or middle-click drag (`Shift + Wheel` / trackpad horizontal scroll also pans).
  - **Quick Controls:** Toolbar buttons for **Zoom Out (`−`)**, **Reset (`100%`)**, **Zoom In (`+`)**, and **Center** (auto-frames the active circuit).
- **Clean Canvas Toggle:** A floating **Labels** toggle in the lower-right corner of the canvas hides or restores component IDs and value badges (`R1 100 Ω`, `V1 10 V`, `S1 ON/OFF`) on demand.

### 2. Circuit Components & Smart Placement
- **Components Library:**
  - **DC Source (`V`):** Ideal independent DC voltage source with editable voltage and a **Flip Polarity** button.
  - **Resistor (`R`):** Positive-resistance element (`Ω`) with editable value.
  - **Wire (`W`):** Zero-resistance conductor that can be drawn horizontally, vertically, or at any angle, automatically splitting across intermediate integer grid nodes with solder junction dots.
  - **Switch (`S`, SPST):** Clickable single-pole single-throw switch symbol (`ON` closed / `OFF` open). Click directly on the switch on the grid (or use **Turn Switch ON/OFF** in **Component Properties**) to energize or open-circuit a loop live—even while the simulation is running.
  - **Ground (`GND`):** `0 V` reference node (multiple Ground symbols share the same `0 V` reference net).
  - **DMM:** Opens the live Digital Multimeter panel or drops an inline DMM readout marker on the grid.
  - **Delete:** Single-click removal (or right-click any component on the grid at any time).
- **Smart Terminal Snapping:** Clicking near the side or lead of an existing resistor, voltage source, switch, wire, or ground automatically snaps to its nearest electrical terminal so wiring starts cleanly without misclicks.
- **Drag-to-Move & Undo/Redo:** Drag any placed component to reposition it across the infinite grid, with a 60-step **Undo / Redo** stack (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, or `Ctrl/Cmd+Shift+Z`) and **Delete All**.

### 3. Modified Nodal Analysis (MNA) Solver & Simulation
- **Run & Stop Simulation:** Press **Run** to solve node voltages, resistor voltage drops, branch currents, and power dissipation using Modified Nodal Analysis with union-find net collapsing and Gaussian elimination with partial pivoting (`src/solver.js`). Press **Stop** to halt active simulation overlays while keeping your schematic intact.
- **Open-Switch Isolation Handling:** When an open SPST switch breaks a branch's path to `GND`, the solver automatically stabilizes the isolated island with a high-impedance bleed conductance so open-circuited loops solve cleanly to `0.0000 A` instead of throwing a false missing-ground error.
- **Wire & Switch Current Flow (KCL):** Solves a per-node conductor Laplacian using Kirchhoff's Current Law to determine exact current magnitude and direction along every wire segment and closed switch.
- **Animated Current Streams:** Displays animated flow pulses and directional current chevrons along energized wires and branches (toggleable via **Current Flow**).
- **Clutter-Free Hover Inspection:**
  - Hovering over any connected grid node opens a floating popup showing its node ID, exact voltage, and coordinates (e.g., `N2 · 5.000 V (20, 8)`).
  - Hovering over any component opens a live electrical inspector card with its value, voltage drop, current, flow direction, and power (`mW` / `W`).
- **Validation & Diagnostics:** Detects and reports missing ground references, truly floating disconnected components, non-positive resistances, and ideal voltage-source short circuits.
- **Built-In Examples & Formatted Report:** Includes one-click **Series Example** and **Parallel Example** presets, structured result tables (**Node Voltages**, **Resistor Voltages**, **Branch Currents**), and a copyable plain-text analysis report.

### 4. Interactive Yellow Digital Multimeter (DMM)
- **3-Position Rotary Dial:** Drag or click the dial (or use arrow keys) to switch between:
  - **`Ω` (Resistance):** Computes exact passive equivalent resistance between Red (`+`) and Black (`−`) probes with DC sources treated as open circuits (`Ω`, `kΩ`, `MΩ`, `0.00 Ω` for shorts/closed switches, `OL` for open circuits/open switches).
  - **`V` (DC Voltage):** Measures signed differential voltage (`V_red − V_black`) between any two connected nodes.
  - **`A` (DC Current):** Measures signed branch or conductor current across a resistor, DC voltage source, wire segment, or switch—or pick a branch directly via the **Branch** selector.
- **Live Drag-and-Drop Probes & Cables:** Pick up the **Red (`+`)** and **Black (`−`)** probes from the meter sockets and drop them directly onto any node, wire, or component on the schematic. Curved Red and Black probe cables stay dynamically connected from the probes back to the meter, and closing the DMM automatically disconnects all probes and clears leads.
- **Realistic Metering Behavior:**
  - Displays standby (`---`) when the simulation is stopped.
  - Simulates a `1 second` (`1000 ms`) settling fluctuation whenever probes connect or the circuit begins running before locking onto the exact reading.
  - Includes **HOLD** (freeze current reading), **Swap (`⇄`)** (reverse probe polarity), **BR** (cycle component branches), and **CLR** (disconnect probes).

### 5. Theme & Workspace Persistence
- **Light & Dark Themes:** Top-right **Light / Dark** toggle switch persisted across browser sessions in `localStorage`.
- **Save & Update Circuits:** Save named circuits to browser `localStorage`, track unsaved edits with an indicator, update existing saved circuits in place, reload saved schematics with their probe positions, or delete old entries.

---

## Project Architecture

```text
├── index.html            # Three-column workbench layout, toolbar, DMM faceplate & inspector markup
├── PROMPTS.md            # Chronological prompt history documenting how the app was built
├── src/
│   ├── main.js           # Application state, pointer/drag/pan/zoom interactions, DMM & UI wiring
│   ├── solver.js         # Modified Nodal Analysis (MNA) solver, KCL wire/switch flows & inspection
│   ├── dmm.js            # DMM measurements (V / A / Ω), equivalent resistance matrix & 1s settling
│   ├── renderer.js       # SVG infinite grid pattern, schematic symbols, current animations & probes
│   ├── viewport.js       # Camera viewBox math, world/grid transforms & smart terminal snapping
│   ├── history.js        # Immutable 60-step Undo / Redo state snapshot stack
│   ├── storage.js        # localStorage circuit save/update/load/delete persistence
│   ├── styles.css        # Light & Dark theme styling, DMM instrument visuals & responsive layout
│   └── *.test.js         # Unit tests covering solver, DMM, viewport, history & storage
├── package.json          # Vite dev/build scripts & dependencies
└── tsconfig.json         # TypeScript / type-check configuration (`tsc --noEmit`)
```

---

## Controls & Keyboard Shortcuts

| Action | Control |
| --- | --- |
| Place two-terminal component (`DC Source`, `Resistor`, `Wire`, `Switch`) | Select tool, then click start node and end node (or drag from start to end) |
| Toggle SPST Switch (`ON` / `OFF`) | Click the switch on the grid, or click **Turn Switch ON / OFF** in Properties |
| Move component | Drag component in Select mode |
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
# Run all unit tests (solver, DMM, viewport, history, storage)
npx tsx --test src/solver.test.js src/dmm.test.js src/viewport.test.js src/history.test.js src/storage.test.js

# Type-check / lint
npm run lint

# Build production bundle
npm run build
```
