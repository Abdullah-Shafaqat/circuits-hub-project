import {
  createStarterCircuit,
  formatCurrent,
  formatPower,
  formatVoltage,
  getSegmentPoints,
  inspectComponentElectrical,
  inspectNodeAtPoint,
  isPointConnectedToCircuit,
  pointsEqual,
  rotateComponentKeepingConnections,
  solveCircuit,
  translateComponent,
} from './solver.js';
import {
  DMM_SETTLE_DURATION_MS,
  formatDmmSettlingMeasurement,
  measureMultimeter,
} from './dmm.js';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history.js';
import {
  CELL,
  PADDING,
  renderSchematic,
  toPx,
} from './renderer.js';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  clientToWorld,
  computeCircuitCenterWorld,
  computeViewBox,
  resolvePlacementPoint,
  worldToClientOffset,
  worldToGrid,
  zoomAtPoint,
} from './viewport.js';
import {
  deleteSavedCircuit,
  loadSavedCircuits,
  saveNewCircuit,
  updateSavedCircuit,
} from './storage.js';
import { exportCircuitReportPng } from './exportReport.js';

function createParallelPreset() {
  return [
    { id: 'V1', type: 'voltage_source', from: { x: 10, y: 12 }, to: { x: 10, y: 8 }, value: 12 },
    { id: 'W1', type: 'wire', from: { x: 10, y: 8 }, to: { x: 20, y: 8 } },
    { id: 'R1', type: 'resistor', from: { x: 16, y: 8 }, to: { x: 16, y: 12 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 20, y: 8 }, to: { x: 20, y: 12 }, value: 200 },
    { id: 'W2', type: 'wire', from: { x: 20, y: 12 }, to: { x: 10, y: 12 } },
    { id: 'G1', type: 'ground', at: { x: 10, y: 12 } },
  ];
}

const TOOL_HINTS = {
  select: 'Click any component on the grid to select, drag, or click a Switch to toggle ON/OFF.',
  voltage_source:
    'Click start (−) node, then any end (+) node to place a DC voltage source.',
  current_source:
    'Click start (tail) node, then any end (arrow) node to place a DC current source.',
  resistor:
    'Click start node, then any end node to place a resistor.',
  wire: 'Click start node, then any end node to attach a wire at any angle.',
  switch:
    'Click start node, then any end node to place an ON/OFF switch. Click the switch on grid to toggle.',
  ground: 'Click any grid node to place a Ground (0 V) reference.',
  dmm: 'Digital Multimeter open on right. Rotate dial (Ω / V / A) and drag Red (+) & Black (−) probes onto the circuit.',
  delete: 'Click any component on the grid to remove it.',
  probe_pos: 'Click any circuit node on the grid to place the Red (+) probe.',
  probe_neg: 'Click any circuit node on the grid to place the Black (−) probe.',
  probe_branch: 'Click any resistor or DC source on the grid to measure its current.',
};

const DIAL_ANGLES = {
  resistance: -52,
  voltage: 0,
  current: 52,
};

const DIAL_ORDER = ['resistance', 'voltage', 'current'];

const starterComponents = createStarterCircuit();
const initialDmm = {
  mode: 'voltage',
  posPoint: null,
  negPoint: null,
  branchId: null,
};

const THEME_STORAGE_KEY = 'circuits_hub_theme_v1';

function loadSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'light';
}

const state = {
  components: starterComponents,
  activeTool: 'select',
  selectedId: null,
  pendingStart: null,
  hoverNode: null,
  solveResult: null,
  stopped: false,
  dmm: initialDmm,
  dmmClosedByUser: false,
  dmmHold: false,
  dmmHeldMeasurement: null,
  history: createHistory({
    components: starterComponents,
    dmm: initialDmm,
    selectedId: null,
  }),
  savedCircuits: loadSavedCircuits(),
  activeSaveId: null,
  hasUnsavedChanges: false,
  saveError: '',
  saveNotice: '',
  zoom: 1,
  cameraCenter: computeCircuitCenterWorld(starterComponents, PADDING, CELL),
  showCurrentFlow: true,
  showLabels: true,
  theme: loadSavedTheme(),
};

// DOM references
const canvasFrame = document.querySelector('.canvas-frame');
const svg = document.getElementById('circuit-svg');
const nodeHoverTooltip = document.getElementById('node-hover-tooltip');
const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));
const dmmToolBtn = document.querySelector('.tool-btn[data-tool="dmm"]');
const toolHint = document.getElementById('tool-hint');
const gridSizeMeta = document.getElementById('grid-size-meta');
const componentCount = document.getElementById('component-count');

const themeLightBtn = document.getElementById('theme-light-btn');
const themeDarkBtn = document.getElementById('theme-dark-btn');
const themeSwitchBtn = document.getElementById('theme-switch-btn');
const labelsToggleBtn = document.getElementById('labels-toggle-btn');

const headerStatus = document.getElementById('header-status');
const headerStatusText = document.getElementById('header-status-text');
const footerNodes = document.getElementById('footer-nodes');
const footerBranches = document.getElementById('footer-branches');
const zoomOutBtn = document.getElementById('zoom-out-btn');
const zoomInBtn = document.getElementById('zoom-in-btn');
const zoomResetBtn = document.getElementById('zoom-reset-btn');
const centerViewBtn = document.getElementById('center-view-btn');
const flowToggleBtn = document.getElementById('flow-toggle-btn');
const undoBtn = document.getElementById('undo-btn');
const redoBtn = document.getElementById('redo-btn');
const rotateBtn = document.getElementById('rotate-btn');
const deleteAllBtn = document.getElementById('delete-all-btn');

const inspectorEmpty = document.getElementById('inspector-empty');
const inspectorForm = document.getElementById('inspector-form');
const inspId = document.getElementById('insp-id');
const inspType = document.getElementById('insp-type');
const inspCoords = document.getElementById('insp-coords');
const inspValueGroup = document.getElementById('insp-value-group');
const inspValueLabel = document.getElementById('insp-value-label');
const inspValueInput = document.getElementById('insp-value');
const inspUnit = document.getElementById('insp-unit');
const inspRotateBtn = document.getElementById('insp-rotate-btn');
const inspFlipBtn = document.getElementById('insp-flip-btn');
const inspSwitchBtn = document.getElementById('insp-switch-btn');
const inspDeleteBtn = document.getElementById('insp-delete-btn');

const saveNameInput = document.getElementById('save-name-input');
const saveNewBtn = document.getElementById('save-new-btn');
const updateSavedBtn = document.getElementById('update-saved-btn');
const saveErrorEl = document.getElementById('save-error');
const saveStatusEl = document.getElementById('save-status');
const savedEmptyEl = document.getElementById('saved-empty');
const savedListEl = document.getElementById('saved-list');

const stopBtn = document.getElementById('stop-btn');
const runBtn = document.getElementById('run-btn');
const presetSeriesBtn = document.getElementById('preset-series-btn');
const presetParallelBtn = document.getElementById('preset-parallel-btn');
const clearGridBtn = document.getElementById('clear-grid-btn');

const solveStatus = document.getElementById('solve-status');
const errorBanner = document.getElementById('error-banner');
const resultsEmpty = document.getElementById('results-empty');
const resultsContent = document.getElementById('results-content');
const nodesTbody = document.getElementById('nodes-tbody');
const resistorVoltagesCard = document.getElementById('resistor-voltages-card');
const resistorVoltagesTbody = document.getElementById('resistor-voltages-tbody');
const branchesTbody = document.getElementById('branches-tbody');
const printedOutput = document.getElementById('printed-output');
const copyOutputBtn = document.getElementById('copy-output-btn');
const exportReportBtn = document.getElementById('export-report-btn');
const exportReportText = document.getElementById('export-report-text');

const dmmPanel = document.getElementById('dmm-panel');
const dmmCloseBtn = document.getElementById('dmm-close-btn');
const dmmModeButtons = Array.from(document.querySelectorAll('.dmm-mode-btn'));
const dmmTickArcs = Array.from(document.querySelectorAll('.dmm-tick-arc'));
const dmmDialKnob = document.getElementById('dmm-dial-knob');
const dmmModeLabel = document.getElementById('dmm-mode-label');
const dmmLcdModeBadge = document.getElementById('dmm-lcd-mode-badge');
const dmmHoldBadge = document.getElementById('dmm-hold-badge');
const dmmHoldBtn = document.getElementById('dmm-hold-btn');
const dmmLcdScreen = document.querySelector('.dmm-lcd-screen');
const dmmReading = document.getElementById('dmm-reading');
const dmmUnit = document.getElementById('dmm-unit');
const dmmSubtitle = document.getElementById('dmm-subtitle');
const dmmRedSlot = document.getElementById('dmm-red-slot');
const dmmBlackSlot = document.getElementById('dmm-black-slot');
const dmmRedProbeHandle = document.getElementById('dmm-red-probe-handle');
const dmmBlackProbeHandle = document.getElementById('dmm-black-probe-handle');
const dmmDetachPosBtn = document.getElementById('dmm-detach-pos-btn');
const dmmDetachNegBtn = document.getElementById('dmm-detach-neg-btn');
const dmmPosCoords = document.getElementById('dmm-pos-coords');
const dmmNegCoords = document.getElementById('dmm-neg-coords');
const dmmSwapBtn = document.getElementById('dmm-swap-btn');
const dmmBranchBtn = document.getElementById('dmm-branch-btn');
const dmmBranchControls = document.getElementById('dmm-branch-controls');
const dmmBranchSelect = document.getElementById('dmm-branch-select');
const dmmDisconnectBtn = document.getElementById('dmm-disconnect-btn');
const dmmDragProbe = document.getElementById('dmm-drag-probe');

const dmmHoverPopover = document.getElementById('dmm-hover-popover');
const dmmPopTitle = document.getElementById('dmm-pop-title');
const dmmPopMode = document.getElementById('dmm-pop-mode');
const dmmPopReading = document.getElementById('dmm-pop-reading');
const dmmPopUnit = document.getElementById('dmm-pop-unit');
const dmmPopSubtitle = document.getElementById('dmm-pop-subtitle');
const dmmPopProbes = document.getElementById('dmm-pop-probes');
const dmmPopHint = document.getElementById('dmm-pop-hint');

const compHoverPopover = document.getElementById('comp-hover-popover');
const compPopTitle = document.getElementById('comp-pop-title');
const compPopValue = document.getElementById('comp-pop-value');
const compPopVoltage = document.getElementById('comp-pop-voltage');
const compPopCurrent = document.getElementById('comp-pop-current');
const compPopMeta = document.getElementById('comp-pop-meta');

function nextComponentId(prefix) {
  const used = new Set(state.components.map((c) => c.id));
  let idx = 1;
  while (used.has(`${prefix}${idx}`)) {
    idx++;
  }
  return `${prefix}${idx}`;
}

function setTool(tool) {
  if (
    tool === 'dmm' ||
    tool === 'probe_pos' ||
    tool === 'probe_neg' ||
    tool === 'probe_branch'
  ) {
    state.dmmClosedByUser = false;
  }
  state.activeTool = tool;
  state.pendingStart = null;
  updateUI();
}

function markModified() {
  state.saveNotice = '';
  if (state.activeSaveId) {
    state.hasUnsavedChanges = true;
  }
}

function invalidateResults() {
  state.solveResult = null;
  state.stopped = false;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  cancelDmmSettle();
  markModified();
}

let pendingValueSnapshot = null;

function getSnapshot() {
  return {
    components: state.components,
    dmm: state.dmm,
    selectedId: state.selectedId,
  };
}

function updateHistoryButtons() {
  if (undoBtn) undoBtn.disabled = !canUndo(state.history);
  if (redoBtn) redoBtn.disabled = !canRedo(state.history);
  if (deleteAllBtn) deleteAllBtn.disabled = state.components.length === 0;
}

function commitHistory(previousSnapshotOverride = null) {
  state.history = pushHistory(state.history, getSnapshot(), previousSnapshotOverride);
  updateHistoryButtons();
}

function flushPendingValueCommit() {
  if (pendingValueSnapshot) {
    const base = pendingValueSnapshot;
    pendingValueSnapshot = null;
    commitHistory(base);
  }
}

function applyHistorySnapshot(snapshot) {
  pendingValueSnapshot = null;
  cancelDmmSettle();
  state.components = JSON.parse(JSON.stringify(snapshot.components || []));
  state.dmm = JSON.parse(
    JSON.stringify(
      snapshot.dmm || {
        mode: 'voltage',
        posPoint: null,
        negPoint: null,
        branchId: null,
      }
    )
  );
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  state.dmmClosedByUser = false;
  state.selectedId = snapshot.selectedId ?? null;
  state.pendingStart = null;
  state.solveResult = null;
  state.stopped = false;
  markModified();
  updateUI();
}

function undoAction() {
  flushPendingValueCommit();
  const res = undoHistory(state.history);
  if (!res.changed) return;
  state.history = res.history;
  applyHistorySnapshot(res.snapshot);
}

function redoAction() {
  flushPendingValueCommit();
  const res = redoHistory(state.history);
  if (!res.changed) return;
  state.history = res.history;
  applyHistorySnapshot(res.snapshot);
}

function deleteAllComponents() {
  flushPendingValueCommit();
  if (
    state.components.length === 0 &&
    !state.dmm.posPoint &&
    !state.dmm.negPoint &&
    !state.dmm.branchId
  ) {
    return;
  }
  state.components = [];
  state.selectedId = null;
  state.pendingStart = null;
  state.activeSaveId = null;
  state.hasUnsavedChanges = false;
  state.saveError = '';
  state.saveNotice = '';
  saveNameInput.value = '';
  state.dmm = {
    mode: state.dmm.mode,
    posPoint: null,
    negPoint: null,
    branchId: null,
  };
  invalidateResults();
  commitHistory();
  updateUI();
}

let probeDrag = null;
let dialDrag = null;

function isDmmSelected() {
  const selectedComp = state.components.find((c) => c.id === state.selectedId);
  return Boolean(
    probeDrag ||
      state.activeTool === 'dmm' ||
      state.activeTool === 'probe_pos' ||
      state.activeTool === 'probe_neg' ||
      state.activeTool === 'probe_branch' ||
      (selectedComp && selectedComp.type === 'dmm')
  );
}

function getEffectiveDmmState() {
  if (!probeDrag || !probeDrag.isOverSvg) {
    return state.dmm;
  }
  if (state.dmm.mode === 'current' && probeDrag.snappedBranchId) {
    const branchComp = state.components.find(
      (c) => c.id === probeDrag.snappedBranchId
    );
    const solved = solveCircuit(state.components);
    const solvedBranch = solved.ok
      ? solved.branches.find((b) => b.id === probeDrag.snappedBranchId)
      : null;
    return {
      ...state.dmm,
      branchId: probeDrag.snappedBranchId,
      posPoint: solvedBranch
        ? { ...solvedBranch.directionFromPoint }
        : branchComp
          ? { ...branchComp.from }
          : state.dmm.posPoint,
      negPoint: solvedBranch
        ? { ...solvedBranch.directionToPoint }
        : branchComp
          ? { ...branchComp.to }
          : state.dmm.negPoint,
    };
  }
  if (!probeDrag.snappedPoint) {
    return state.dmm;
  }
  const next = {
    ...state.dmm,
    branchId: null,
  };
  if (probeDrag.kind === 'pos') {
    next.posPoint = { ...probeDrag.snappedPoint };
  } else {
    next.negPoint = { ...probeDrag.snappedPoint };
  }
  return next;
}

let dmmSettleStartMs = null;
let dmmSettleTick = 0;
let dmmSettleTimer = null;

function isCircuitRunning() {
  return Boolean(state.solveResult && state.solveResult.ok && !state.stopped);
}

function cancelDmmSettle() {
  if (dmmSettleTimer) {
    clearInterval(dmmSettleTimer);
    dmmSettleTimer = null;
  }
  dmmSettleStartMs = null;
  dmmSettleTick = 0;
}

function triggerDmmSettle() {
  cancelDmmSettle();
  if (!isCircuitRunning() || state.dmmHold || !hasAttachedProbes(getEffectiveDmmState())) {
    return;
  }
  dmmSettleStartMs = performance.now();
  dmmSettleTick = 1;
  dmmSettleTimer = setInterval(() => {
    if (!isCircuitRunning() || state.dmmHold) {
      cancelDmmSettle();
      updateDmmPanel();
      renderSchematic(svg, getRenderState());
      return;
    }
    const elapsed = performance.now() - (dmmSettleStartMs ?? 0);
    if (elapsed >= DMM_SETTLE_DURATION_MS) {
      cancelDmmSettle();
      updateDmmPanel();
      renderSchematic(svg, getRenderState());
      return;
    }
    dmmSettleTick += 1;
    updateDmmPanel();
    renderSchematic(svg, getRenderState());
  }, 65);
}

function getDmmReadout(effectiveDmm = getEffectiveDmmState()) {
  const running = isCircuitRunning();
  if (!running) {
    return measureMultimeter(state.components, effectiveDmm, {
      requireRunning: true,
      isRunning: false,
    });
  }
  if (state.dmmHold && state.dmmHeldMeasurement) {
    return state.dmmHeldMeasurement;
  }
  const hasAnyTarget = Boolean(
    effectiveDmm.posPoint || effectiveDmm.negPoint || effectiveDmm.branchId
  );
  if (!hasAnyTarget) {
    const restingUnits = { voltage: 'V', resistance: 'Ω', current: 'A' };
    return {
      ok: false,
      idle: true,
      display: '0.000',
      unit: restingUnits[effectiveDmm.mode] || 'V',
      subtitle: 'Drag Red (+) & Black (−) probes to circuit',
    };
  }
  const exact = measureMultimeter(state.components, effectiveDmm, {
    requireRunning: true,
    isRunning: true,
  });
  if (dmmSettleStartMs !== null && !probeDrag && exact.ok) {
    const elapsed = performance.now() - dmmSettleStartMs;
    const progress = elapsed / DMM_SETTLE_DURATION_MS;
    if (progress < 1) {
      return formatDmmSettlingMeasurement(exact, progress, dmmSettleTick);
    }
  }
  return exact;
}

function hasAttachedProbes(dmm = state.dmm) {
  return Boolean(dmm && (dmm.posPoint || dmm.negPoint || dmm.branchId));
}

function isDmmPanelVisible() {
  return Boolean(
    isDmmSelected() ||
      (!state.dmmClosedByUser && hasAttachedProbes(getEffectiveDmmState()))
  );
}

function isDmmOverlayVisible() {
  return Boolean(
    isDmmSelected() || hasAttachedProbes(getEffectiveDmmState())
  );
}

let panState = null;

function getViewBox() {
  const rect = svg.getBoundingClientRect();
  return computeViewBox({
    centerX: state.cameraCenter.x,
    centerY: state.cameraCenter.y,
    zoom: state.zoom,
    widthPx: rect.width || 900,
    heightPx: rect.height || 580,
  });
}

function getRenderState() {
  const effectiveDmm = getEffectiveDmmState();
  const measurement = getDmmReadout(effectiveDmm);
  const probeDragPreview =
    probeDrag && probeDrag.isOverSvg
      ? {
          kind: probeDrag.kind,
          snappedPoint: probeDrag.snappedPoint,
          snappedBranchId: probeDrag.snappedBranchId,
        }
      : null;
  return {
    ...state,
    viewBox: getViewBox(),
    isPanning: Boolean(panState && panState.moved),
    dmm: effectiveDmm,
    dmmVisible: isDmmOverlayVisible(),
    dmmMeasurement: measurement,
    probeDragPreview,
  };
}

function selectComponent(id) {
  state.selectedId = id;
  const selectedComp = state.components.find((c) => c.id === id);
  if (selectedComp && selectedComp.type === 'dmm') {
    state.dmmClosedByUser = false;
  }
  updateInspector();
  updateDmmPanel();
  renderSchematic(svg, getRenderState());
}

function removeComponent(id) {
  state.components = state.components.filter(
    (c) => c.id !== id && c.autoRotateFor !== id
  );
  if (state.selectedId === id) {
    state.selectedId = null;
  }
  if (state.dmm.branchId === id) {
    const nextBranch = state.components.find(
      (c) =>
        c.type === 'resistor' ||
        c.type === 'voltage_source' ||
        c.type === 'current_source'
    );
    state.dmm.branchId = nextBranch ? nextBranch.id : null;
  }
  invalidateResults();
  commitHistory();
  updateUI();
}

function rotateSelectedComponent() {
  if (!state.selectedId) return;
  const target = state.components.find((c) => c.id === state.selectedId);
  if (!target || target.type === 'dmm') return;

  flushPendingValueCommit();
  hideCompPopover();
  const beforeSnapshot = getSnapshot();
  const wasRunning = isCircuitRunning();
  const res = rotateComponentKeepingConnections(state.components, state.selectedId);
  if (!res.ok) {
    errorBanner.hidden = false;
    errorBanner.textContent = res.error;
    return;
  }

  state.components = res.components;
  markModified();
  commitHistory(beforeSnapshot);

  if (wasRunning) {
    state.solveResult = solveCircuit(state.components);
    state.stopped = false;
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    if (isCircuitRunning() && hasAttachedProbes(getEffectiveDmmState())) {
      triggerDmmSettle();
    } else {
      cancelDmmSettle();
    }
  } else {
    invalidateResults();
  }
  updateUI();
}

function placeTwoTerminal(type, from, to) {
  if (pointsEqual(from, to)) return;

  // Prevent exact duplicate segment for same component type
  const exists = state.components.some(
    (c) =>
      c.type === type &&
      ((pointsEqual(c.from, from) && pointsEqual(c.to, to)) ||
        (pointsEqual(c.from, to) && pointsEqual(c.to, from)))
  );
  if (exists) return;

  let comp;
  if (type === 'voltage_source') {
    comp = {
      id: nextComponentId('V'),
      type,
      from: { ...from },
      to: { ...to },
      value: 10,
    };
  } else if (type === 'current_source') {
    comp = {
      id: nextComponentId('I'),
      type,
      from: { ...from },
      to: { ...to },
      value: 0.01,
    };
  } else if (type === 'resistor') {
    comp = {
      id: nextComponentId('R'),
      type,
      from: { ...from },
      to: { ...to },
      value: 100,
    };
  } else if (type === 'switch') {
    comp = {
      id: nextComponentId('S'),
      type: 'switch',
      from: { ...from },
      to: { ...to },
      closed: true,
    };
  } else {
    comp = {
      id: nextComponentId('W'),
      type: 'wire',
      from: { ...from },
      to: { ...to },
    };
  }

  state.components.push(comp);
  state.selectedId = comp.id;
  invalidateResults();
  commitHistory();
  updateUI();
}

function toggleSwitchComponent(compId) {
  const target = state.components.find(
    (c) => c.id === compId && c.type === 'switch'
  );
  if (!target) return;

  flushPendingValueCommit();
  const beforeSnapshot = getSnapshot();
  const nextClosed = target.closed === false;
  state.components = state.components.map((c) =>
    c.id === compId ? { ...c, closed: nextClosed } : c
  );
  const wasRunning = isCircuitRunning();
  markModified();
  commitHistory(beforeSnapshot);

  if (wasRunning) {
    state.solveResult = solveCircuit(state.components);
    state.stopped = false;
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    if (isCircuitRunning() && hasAttachedProbes(getEffectiveDmmState())) {
      triggerDmmSettle();
    } else {
      cancelDmmSettle();
    }
  } else {
    invalidateResults();
  }
  updateUI();
}

function placeGround(at) {
  const exists = state.components.some(
    (c) => c.type === 'ground' && pointsEqual(c.at, at)
  );
  if (exists) return;

  const comp = {
    id: nextComponentId('G'),
    type: 'ground',
    at: { ...at },
  };
  state.components.push(comp);
  state.selectedId = comp.id;
  invalidateResults();
  commitHistory();
  updateUI();
}

function placeDmmDevice(at) {
  const existing = state.components.find(
    (c) => c.type === 'dmm' && pointsEqual(c.at, at)
  );
  if (existing) {
    state.selectedId = existing.id;
    state.activeTool = 'select';
    updateUI();
    return;
  }

  const comp = {
    id: nextComponentId('DMM'),
    type: 'dmm',
    at: { ...at },
  };
  state.components.push(comp);
  state.selectedId = comp.id;
  state.activeTool = 'select';

  if (
    isPointConnectedToCircuit(state.components, at) &&
    (!state.dmm.negPoint || !pointsEqual(state.dmm.negPoint, at))
  ) {
    state.dmm.posPoint = { ...at };
  }

  invalidateResults();
  commitHistory();
  updateUI();
}

function updateToolbar() {
  for (const btn of toolButtons) {
    const active = btn.dataset.tool === state.activeTool;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  toolHint.textContent = TOOL_HINTS[state.activeTool] || '';
}

function updateInspector() {
  const comp = state.components.find((c) => c.id === state.selectedId);
  const canRotate = Boolean(comp && comp.type !== 'dmm');
  if (rotateBtn) {
    rotateBtn.disabled = !canRotate;
  }
  if (!comp) {
    inspectorEmpty.hidden = false;
    inspectorForm.hidden = true;
    return;
  }

  inspectorEmpty.hidden = true;
  inspectorForm.hidden = false;
  if (inspRotateBtn) {
    inspRotateBtn.hidden = !canRotate;
  }
  inspId.textContent = comp.id;

  const typeNames = {
    voltage_source: 'DC Voltage Source',
    current_source: 'DC Current Source',
    resistor: 'Resistor',
    wire: 'Wire',
    switch: 'Switch (SPST)',
    ground: 'Ground Reference',
    dmm: 'Digital Multimeter',
  };
  inspType.textContent = typeNames[comp.type] || comp.type;

  if (comp.type === 'ground') {
    inspCoords.textContent = `Node (${comp.at.x}, ${comp.at.y}) · 0 V reference`;
  } else if (comp.type === 'dmm') {
    inspCoords.textContent = `Placed at (${comp.at.x}, ${comp.at.y}) · Instrument`;
  } else if (comp.type === 'voltage_source') {
    inspCoords.textContent = `−(${comp.from.x}, ${comp.from.y}) → +(${comp.to.x}, ${comp.to.y})`;
  } else if (comp.type === 'current_source') {
    inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) → (${comp.to.x}, ${comp.to.y}) · Arrow`;
  } else if (comp.type === 'switch') {
    const stateTxt = comp.closed !== false ? 'ON (Closed)' : 'OFF (Open)';
    inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) → (${comp.to.x}, ${comp.to.y}) · ${stateTxt}`;
  } else {
    inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) → (${comp.to.x}, ${comp.to.y})`;
  }

  if (
    comp.type === 'voltage_source' ||
    comp.type === 'current_source' ||
    comp.type === 'resistor'
  ) {
    inspValueGroup.hidden = false;
    const isVoltage = comp.type === 'voltage_source';
    const isCurrent = comp.type === 'current_source';
    inspValueLabel.textContent = isVoltage
      ? 'Voltage (V)'
      : isCurrent
        ? 'Current (A)'
        : 'Resistance (Ω)';
    inspUnit.textContent = isVoltage ? 'V' : isCurrent ? 'A' : 'Ω';
    inspValueInput.min = isVoltage || isCurrent ? '' : '0.001';
    if (document.activeElement !== inspValueInput) {
      inspValueInput.value = String(comp.value);
    }
    inspFlipBtn.hidden = !(isVoltage || isCurrent);
    if (isCurrent) {
      inspFlipBtn.textContent = 'Flip Direction (→)';
    } else if (isVoltage) {
      inspFlipBtn.textContent = 'Flip Polarity (+/−)';
    }
  } else {
    inspValueGroup.hidden = true;
    inspFlipBtn.hidden = true;
  }

  if (inspSwitchBtn) {
    if (comp.type === 'switch') {
      inspSwitchBtn.hidden = false;
      inspSwitchBtn.textContent =
        comp.closed !== false ? 'Turn Switch OFF' : 'Turn Switch ON';
    } else {
      inspSwitchBtn.hidden = true;
    }
  }
}

function createNodeBadge(nodeId) {
  const span = document.createElement('span');
  let badgeClass = 'node-badge-other';
  if (nodeId === 'GND') badgeClass = 'node-badge-gnd';
  else if (nodeId === 'N1') badgeClass = 'node-badge-n1';
  else if (nodeId === 'N2') badgeClass = 'node-badge-n2';
  span.className = `node-badge ${badgeClass}`;
  span.textContent = nodeId;
  return span;
}

function updateResultsPanel() {
  const res = state.solveResult;
  const activeBranchCount = state.components.filter(
    (c) =>
      c.type === 'resistor' ||
      c.type === 'voltage_source' ||
      c.type === 'current_source'
  ).length;
  stopBtn.disabled = !res;

  if (!res) {
    headerStatus.className = `header-status ${state.stopped ? 'is-stopped' : 'is-idle'}`;
    headerStatusText.textContent = state.stopped ? 'Stopped' : 'Ready';
    footerNodes.textContent = '0';
    footerBranches.textContent = String(activeBranchCount);

    solveStatus.className = 'solve-status status-idle';
    solveStatus.textContent = state.stopped
      ? '■ Stopped · Press Run to solve'
      : 'Ready · Press Run to solve';
    errorBanner.hidden = true;
    resultsEmpty.hidden = false;
    resultsContent.hidden = true;
    return;
  }

  if (!res.ok) {
    headerStatus.className = 'header-status is-error';
    headerStatusText.textContent = 'Error';
    footerNodes.textContent = '0';
    footerBranches.textContent = String(activeBranchCount);

    solveStatus.className = 'solve-status status-error';
    solveStatus.textContent = '✖ Solver Error';
    errorBanner.hidden = false;
    errorBanner.textContent = res.error;
    resultsEmpty.hidden = true;
    resultsContent.hidden = true;
    return;
  }

  headerStatus.className = 'header-status is-solved';
  headerStatusText.textContent = 'Solved';
  footerNodes.textContent = String(res.nodes.length);
  footerBranches.textContent = String(res.branches.length);

  solveStatus.className = 'solve-status status-solved';
  solveStatus.textContent = `● Solved · ${res.nodes.length} nodes · ${res.branches.length} branches`;
  errorBanner.hidden = true;
  resultsEmpty.hidden = true;
  resultsContent.hidden = false;

  nodesTbody.innerHTML = '';
  for (const n of res.nodes) {
    const tr = document.createElement('tr');
    const tdId = document.createElement('td');
    tdId.appendChild(createNodeBadge(n.id));
    const tdVal = document.createElement('td');
    tdVal.className = 'num-col';
    tdVal.textContent = formatVoltage(n.voltage);
    tr.append(tdId, tdVal);
    nodesTbody.appendChild(tr);
  }

  const resistorBranches = res.branches.filter((b) => b.type === 'resistor');
  resistorVoltagesTbody.innerHTML = '';
  resistorVoltagesCard.hidden = resistorBranches.length === 0;
  for (const b of resistorBranches) {
    const tr = document.createElement('tr');
    const tdId = document.createElement('td');
    tdId.textContent = b.id;
    const tdAcross = document.createElement('td');
    tdAcross.append(
      createNodeBadge(b.directionFromNode),
      document.createTextNode(' → '),
      createNodeBadge(b.directionToNode)
    );
    const tdVolt = document.createElement('td');
    tdVolt.className = 'num-col';
    tdVolt.title = `${b.value} Ω`;
    tdVolt.textContent = formatVoltage(b.voltage);
    tr.append(tdId, tdAcross, tdVolt);
    resistorVoltagesTbody.appendChild(tr);
  }

  branchesTbody.innerHTML = '';
  for (const b of res.branches) {
    const tr = document.createElement('tr');
    const tdId = document.createElement('td');
    tdId.textContent = b.id;
    const tdDir = document.createElement('td');
    const arrow = document.createTextNode(' → ');
    tdDir.append(
      createNodeBadge(b.directionFromNode),
      arrow,
      createNodeBadge(b.directionToNode)
    );
    const tdCur = document.createElement('td');
    tdCur.className = 'num-col';
    tdCur.title = `Power: ${formatPower(b.power)}`;
    tdCur.textContent = formatCurrent(b.current);
    tr.append(tdId, tdDir, tdCur);
    branchesTbody.appendChild(tr);
  }

  printedOutput.textContent = res.summaryText;
}

function updateNodeHoverTooltip() {
  if (!state.hoverNode) {
    nodeHoverTooltip.hidden = true;
    return;
  }

  const info = inspectNodeAtPoint(state.components, state.hoverNode, state.solveResult);
  if (!info.connected) {
    nodeHoverTooltip.hidden = true;
    return;
  }

  const frameRect = canvasFrame.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();
  if (svgRect.width <= 0 || svgRect.height <= 0) {
    nodeHoverTooltip.hidden = true;
    return;
  }

  const px = toPx(state.hoverNode);
  const offset = worldToClientOffset(px.x, px.y, svgRect, getViewBox());
  if (
    offset.left < 0 ||
    offset.left > svgRect.width ||
    offset.top < 0 ||
    offset.top > svgRect.height
  ) {
    nodeHoverTooltip.hidden = true;
    return;
  }

  const leftPx = svgRect.left - frameRect.left + offset.left;
  const topPx = svgRect.top - frameRect.top + offset.top;

  nodeHoverTooltip.style.left = `${leftPx}px`;
  nodeHoverTooltip.style.top = `${topPx}px`;
  nodeHoverTooltip.hidden = false;

  if (info.solved) {
    nodeHoverTooltip.className = `node-hover-tooltip${info.nodeId === 'GND' ? ' is-ground' : ''}`;
    nodeHoverTooltip.innerHTML = '';

    const idSpan = document.createElement('span');
    idSpan.className = 'node-tip-id';
    idSpan.textContent = info.nodeId;

    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';

    const valSpan = document.createElement('span');
    valSpan.className = 'node-tip-val';
    valSpan.textContent = info.formattedVoltage;

    const coordsSpan = document.createElement('span');
    coordsSpan.className = 'node-tip-coords';
    coordsSpan.textContent = `(${state.hoverNode.x}, ${state.hoverNode.y})`;

    nodeHoverTooltip.append(idSpan, sep, valSpan, coordsSpan);
  } else {
    nodeHoverTooltip.className = 'node-hover-tooltip is-error';
    nodeHoverTooltip.textContent = `(${state.hoverNode.x}, ${state.hoverNode.y}) · Add Ground to solve`;
  }
}

function updateMeta() {
  gridSizeMeta.textContent = 'Infinite grid';
  const n = state.components.length;
  componentCount.textContent = `${n} ${n === 1 ? 'item' : 'items'}`;
  updateNodeHoverTooltip();
}

function formatSavedTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function updateSavedPanel() {
  const activeSave = state.savedCircuits.find((c) => c.id === state.activeSaveId) || null;
  if (!activeSave && state.activeSaveId) {
    state.activeSaveId = null;
    state.hasUnsavedChanges = false;
  }

  updateSavedBtn.disabled = !activeSave;

  if (state.saveError) {
    saveErrorEl.hidden = false;
    saveErrorEl.textContent = state.saveError;
  } else {
    saveErrorEl.hidden = true;
    saveErrorEl.textContent = '';
  }

  if (state.saveNotice) {
    saveStatusEl.className = 'save-status is-saved';
    saveStatusEl.textContent = state.saveNotice;
  } else if (activeSave) {
    if (state.hasUnsavedChanges) {
      saveStatusEl.className = 'save-status is-dirty';
      saveStatusEl.textContent = `Editing: ${activeSave.name} · Unsaved changes`;
    } else {
      saveStatusEl.className = 'save-status is-saved';
      saveStatusEl.textContent = `Loaded: ${activeSave.name}`;
    }
  } else {
    saveStatusEl.className = 'save-status';
    saveStatusEl.textContent = 'Unsaved workspace';
  }

  if (state.savedCircuits.length === 0) {
    savedEmptyEl.hidden = false;
    savedListEl.hidden = true;
    savedListEl.innerHTML = '';
    return;
  }

  savedEmptyEl.hidden = true;
  savedListEl.hidden = false;
  savedListEl.innerHTML = '';

  for (const item of state.savedCircuits) {
    const li = document.createElement('li');
    li.className = `saved-item${item.id === state.activeSaveId ? ' is-active' : ''}`;
    li.dataset.saveId = item.id;

    const main = document.createElement('div');
    main.className = 'saved-item-main';

    const nameEl = document.createElement('div');
    nameEl.className = 'saved-item-name';
    nameEl.textContent = item.name;
    nameEl.title = item.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'saved-item-meta';
    const count = Array.isArray(item.components) ? item.components.length : 0;
    const countText = `${count} ${count === 1 ? 'item' : 'items'}`;
    const timeText = formatSavedTimestamp(item.updatedAt);
    metaEl.textContent = timeText ? `${countText} · ${timeText}` : countText;

    main.append(nameEl, metaEl);

    const actions = document.createElement('div');
    actions.className = 'saved-item-actions';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'text-action-btn';
    loadBtn.dataset.action = 'load';
    loadBtn.dataset.saveId = item.id;
    loadBtn.textContent = 'Load';
    loadBtn.setAttribute('aria-label', `Load ${item.name}`);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'text-action-btn danger-text';
    delBtn.dataset.action = 'delete';
    delBtn.dataset.saveId = item.id;
    delBtn.textContent = 'Delete';
    delBtn.setAttribute('aria-label', `Delete ${item.name}`);

    actions.append(loadBtn, delBtn);
    li.append(main, actions);
    savedListEl.appendChild(li);
  }
}

function updateDmmPanel() {
  const visible = isDmmPanelVisible();
  dmmPanel.hidden = !visible;

  const effectiveDmm = getEffectiveDmmState();
  const modeLabels = {
    voltage: 'DC Volts',
    current: 'DC Amps',
    resistance: 'Resistance',
  };
  const lcdBadges = {
    voltage: 'DC V',
    current: 'DC A',
    resistance: 'OHMS Ω',
  };
  dmmModeLabel.textContent = modeLabels[effectiveDmm.mode] || '';
  dmmLcdModeBadge.textContent = lcdBadges[effectiveDmm.mode] || '';

  for (const btn of dmmModeButtons) {
    btn.setAttribute(
      'aria-pressed',
      btn.dataset.dmmMode === effectiveDmm.mode ? 'true' : 'false'
    );
  }

  for (const arc of dmmTickArcs) {
    arc.classList.toggle('is-active', arc.dataset.tickMode === effectiveDmm.mode);
  }

  const dialIdx = Math.max(0, DIAL_ORDER.indexOf(effectiveDmm.mode));
  if (!dialDrag) {
    dmmDialKnob.style.setProperty(
      '--dial-angle',
      `${DIAL_ANGLES[effectiveDmm.mode] ?? 0}deg`
    );
  }
  dmmDialKnob.setAttribute('aria-valuenow', String(dialIdx));
  dmmDialKnob.setAttribute('aria-valuetext', modeLabels[effectiveDmm.mode] || 'DC Volts');

  dmmHoldBtn.setAttribute('aria-pressed', state.dmmHold ? 'true' : 'false');
  dmmHoldBadge.hidden = !state.dmmHold;

  dmmRedProbeHandle.setAttribute(
    'aria-pressed',
    state.activeTool === 'probe_pos' ? 'true' : 'false'
  );
  dmmBlackProbeHandle.setAttribute(
    'aria-pressed',
    state.activeTool === 'probe_neg' ? 'true' : 'false'
  );

  const hasPos = Boolean(effectiveDmm.posPoint);
  const hasNeg = Boolean(effectiveDmm.negPoint);
  dmmRedSlot.classList.toggle('is-attached', hasPos);
  dmmBlackSlot.classList.toggle('is-attached', hasNeg);
  dmmDetachPosBtn.hidden = !state.dmm.posPoint;
  dmmDetachNegBtn.hidden = !state.dmm.negPoint;

  dmmPosCoords.textContent = effectiveDmm.posPoint
    ? `(${effectiveDmm.posPoint.x},${effectiveDmm.posPoint.y})`
    : 'Dock';
  dmmNegCoords.textContent = effectiveDmm.negPoint
    ? `(${effectiveDmm.negPoint.x},${effectiveDmm.negPoint.y})`
    : 'Dock';

  const isBranchMode = effectiveDmm.mode === 'current';
  dmmBranchControls.hidden = !isBranchMode;

  const branches = state.components.filter(
    (c) =>
      c.type === 'resistor' ||
      c.type === 'voltage_source' ||
      c.type === 'current_source'
  );
  dmmBranchBtn.disabled = branches.length === 0;
  dmmBranchSelect.innerHTML = '';
  if (branches.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No branches';
    dmmBranchSelect.appendChild(opt);
    dmmBranchSelect.disabled = true;
  } else {
    dmmBranchSelect.disabled = false;
    const probePairOpt = document.createElement('option');
    probePairOpt.value = '';
    probePairOpt.textContent = '— Use Probes / Pick Branch —';
    if (!effectiveDmm.branchId) probePairOpt.selected = true;
    dmmBranchSelect.appendChild(probePairOpt);

    if (state.dmm.branchId && !branches.some((b) => b.id === state.dmm.branchId)) {
      state.dmm.branchId = null;
    }
    for (const b of branches) {
      const opt = document.createElement('option');
      opt.value = b.id;
      const valText =
        b.type === 'current_source'
          ? formatCurrent(b.value)
          : `${b.value} ${b.type === 'voltage_source' ? 'V' : 'Ω'}`;
      opt.textContent = `${b.id} (${valText})`;
      if (b.id === effectiveDmm.branchId) opt.selected = true;
      dmmBranchSelect.appendChild(opt);
    }
  }

  const hasConnection = Boolean(
    state.dmm.posPoint || state.dmm.negPoint || state.dmm.branchId
  );
  dmmDisconnectBtn.disabled = !hasConnection;
  dmmSwapBtn.disabled = !state.dmm.posPoint && !state.dmm.negPoint;

  const measurement = getDmmReadout(effectiveDmm);
  dmmReading.textContent = measurement.display;
  dmmUnit.textContent = measurement.unit;
  dmmSubtitle.textContent = measurement.subtitle;
  if (dmmLcdScreen) {
    dmmLcdScreen.classList.toggle('is-settling', Boolean(measurement.settling));
  }
}

function showDmmPopover(anchorEl, titleText, hintText) {
  if (!anchorEl) return;
  const measurement = getDmmReadout();
  const modeLabels = {
    voltage: 'DC Volts',
    current: 'DC Amps',
    resistance: 'Resistance',
  };

  dmmPopTitle.textContent = titleText || 'Digital Multimeter';
  dmmPopMode.textContent = modeLabels[state.dmm.mode] || '';
  dmmPopReading.textContent = measurement.display;
  dmmPopUnit.textContent = measurement.unit;
  dmmPopSubtitle.textContent = measurement.subtitle;

  if (state.dmm.mode === 'current' && state.dmm.branchId) {
    dmmPopProbes.textContent = `Branch: ${state.dmm.branchId}`;
  } else {
    const posTxt = state.dmm.posPoint
      ? `(${state.dmm.posPoint.x}, ${state.dmm.posPoint.y})`
      : 'Dock';
    const negTxt = state.dmm.negPoint
      ? `(${state.dmm.negPoint.x}, ${state.dmm.negPoint.y})`
      : 'Dock';
    dmmPopProbes.textContent = `Red ${posTxt} · Black ${negTxt}`;
  }

  dmmPopHint.textContent = hintText || 'Click to open Digital Multimeter on right';
  dmmHoverPopover.hidden = false;

  const rect = anchorEl.getBoundingClientRect();
  const popW = 252;
  const popH = dmmHoverPopover.offsetHeight || 168;
  let left = rect.right + 10;
  if (left + popW > window.innerWidth - 12) {
    left = Math.max(12, rect.left - popW - 10);
  }
  let top = rect.top;
  if (top + popH > window.innerHeight - 12) {
    top = Math.max(12, window.innerHeight - popH - 12);
  }

  dmmHoverPopover.style.left = `${left}px`;
  dmmHoverPopover.style.top = `${top}px`;
}

function hideDmmPopover() {
  dmmHoverPopover.hidden = true;
}

function positionPopoverNearAnchor(popoverEl, anchorEl, popW, defaultH) {
  const rect = anchorEl.getBoundingClientRect();
  const popH = popoverEl.offsetHeight || defaultH;
  let left = rect.right + 10;
  if (left + popW > window.innerWidth - 12) {
    left = Math.max(12, rect.left - popW - 10);
  }
  let top = rect.top;
  if (top + popH > window.innerHeight - 12) {
    top = Math.max(12, window.innerHeight - popH - 12);
  }
  popoverEl.style.left = `${left}px`;
  popoverEl.style.top = `${top}px`;
}

function showCompPopover(anchorEl, compId) {
  if (!anchorEl || !compId) return;
  const info = inspectComponentElectrical(
    state.components,
    compId,
    state.solveResult
  );
  if (!info.found || info.type === 'dmm') {
    hideCompPopover();
    return;
  }

  compPopTitle.textContent = `${info.id} · ${info.label}`;
  compPopValue.textContent = info.valueText || info.nodeId || '';

  if (info.solved) {
    compPopVoltage.textContent = info.formattedVoltage;
    compPopCurrent.textContent = info.formattedCurrent;
    if (info.type === 'wire') {
      compPopMeta.textContent = `Node ${info.nodeId} · ${info.direction}`;
    } else if (info.type === 'switch') {
      compPopMeta.textContent = info.direction;
    } else if (info.type === 'ground') {
      compPopMeta.textContent = '0 V Reference Node';
    } else {
      compPopMeta.textContent = `Flow: ${info.direction}${
        info.formattedPower ? ` · ${info.formattedPower}` : ''
      }`;
    }
  } else {
    compPopVoltage.textContent = 'Unsolved';
    compPopCurrent.textContent = '—';
    compPopMeta.textContent = info.error || 'Complete circuit with Ground';
  }

  compHoverPopover.hidden = false;
  positionPopoverNearAnchor(compHoverPopover, anchorEl, 244, 132);
}

function hideCompPopover() {
  compHoverPopover.hidden = true;
}

function updateZoomUI() {
  const pct = Math.round(state.zoom * 100);
  zoomResetBtn.textContent = `${pct}%`;
  zoomOutBtn.disabled = state.zoom <= MIN_ZOOM + 0.01;
  zoomInBtn.disabled = state.zoom >= MAX_ZOOM - 0.01;
}

function setZoom(nextZoom, anchorClient = null) {
  if (anchorClient) {
    const rect = svg.getBoundingClientRect();
    const anchorWorld = clientToWorld(
      anchorClient.x,
      anchorClient.y,
      rect,
      getViewBox()
    );
    const next = zoomAtPoint({
      centerX: state.cameraCenter.x,
      centerY: state.cameraCenter.y,
      zoom: state.zoom,
      nextZoom,
      anchorWorldX: anchorWorld.x,
      anchorWorldY: anchorWorld.y,
    });
    state.zoom = next.zoom;
    state.cameraCenter = { x: next.centerX, y: next.centerY };
  } else {
    state.zoom = clampZoom(nextZoom);
  }
  updateZoomUI();
  updateNodeHoverTooltip();
  renderSchematic(svg, getRenderState());
}

function centerViewOnCircuit(resetZoom = false) {
  state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
  if (resetZoom) {
    state.zoom = 1;
  }
  updateZoomUI();
  updateNodeHoverTooltip();
  renderSchematic(svg, getRenderState());
}

function applyThemeUI() {
  const isDark = state.theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  if (themeSwitchBtn) {
    themeSwitchBtn.setAttribute('aria-checked', isDark ? 'true' : 'false');
  }
  if (themeLightBtn) {
    themeLightBtn.classList.toggle('is-active', !isDark);
    themeLightBtn.setAttribute('aria-pressed', !isDark ? 'true' : 'false');
  }
  if (themeDarkBtn) {
    themeDarkBtn.classList.toggle('is-active', isDark);
    themeDarkBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }
}

function setTheme(nextTheme) {
  state.theme = nextTheme === 'dark' ? 'dark' : 'light';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, state.theme);
  } catch {
    // Ignore storage restriction
  }
  applyThemeUI();
}

function updateLabelsToggleUI() {
  if (!labelsToggleBtn) return;
  labelsToggleBtn.setAttribute(
    'aria-pressed',
    state.showLabels ? 'true' : 'false'
  );
}

function updateFlowToggleUI() {
  if (!flowToggleBtn) return;
  flowToggleBtn.setAttribute(
    'aria-pressed',
    state.showCurrentFlow ? 'true' : 'false'
  );
  const isSolved = Boolean(state.solveResult && state.solveResult.ok);
  flowToggleBtn.classList.toggle('is-flowing', isSolved && state.showCurrentFlow);
}

function updateUI() {
  applyThemeUI();
  updateToolbar();
  updateHistoryButtons();
  updateInspector();
  updateDmmPanel();
  updateResultsPanel();
  updateSavedPanel();
  updateZoomUI();
  updateFlowToggleUI();
  updateLabelsToggleUI();
  updateMeta();
  renderSchematic(svg, getRenderState());
}

function runAnalysis() {
  flushPendingValueCommit();
  state.pendingStart = null;
  state.stopped = false;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  state.solveResult = solveCircuit(state.components);
  if (isCircuitRunning() && hasAttachedProbes(getEffectiveDmmState())) {
    triggerDmmSettle();
  } else {
    cancelDmmSettle();
  }
  updateUI();
}

function stopAnalysis() {
  state.pendingStart = null;
  state.solveResult = null;
  state.stopped = true;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  cancelDmmSettle();
  updateUI();
}

// Event Wiring
for (const btn of toolButtons) {
  btn.addEventListener('click', () => {
    const clicked = btn.dataset.tool;
    if (clicked === 'dmm') {
      if (isDmmSelected()) {
        closeDmmAndDisconnectProbes();
      } else {
        state.dmmClosedByUser = false;
        setTool('dmm');
      }
      return;
    }
    setTool(state.activeTool === clicked ? 'select' : clicked);
  });
}

undoBtn.addEventListener('click', undoAction);
redoBtn.addEventListener('click', redoAction);
deleteAllBtn.addEventListener('click', deleteAllComponents);

stopBtn.addEventListener('click', stopAnalysis);
runBtn.addEventListener('click', runAnalysis);

presetSeriesBtn.addEventListener('click', () => {
  flushPendingValueCommit();
  state.components = createStarterCircuit();
  state.selectedId = null;
  state.pendingStart = null;
  state.activeSaveId = null;
  state.hasUnsavedChanges = false;
  state.saveError = '';
  state.saveNotice = '';
  saveNameInput.value = '';
  state.dmm = {
    mode: state.dmm.mode,
    posPoint: null,
    negPoint: null,
    branchId: null,
  };
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  state.zoom = 1;
  state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
  invalidateResults();
  commitHistory();
  updateUI();
});

presetParallelBtn.addEventListener('click', () => {
  flushPendingValueCommit();
  state.components = createParallelPreset();
  state.selectedId = null;
  state.pendingStart = null;
  state.activeSaveId = null;
  state.hasUnsavedChanges = false;
  state.saveError = '';
  state.saveNotice = '';
  saveNameInput.value = '';
  state.dmm = {
    mode: state.dmm.mode,
    posPoint: null,
    negPoint: null,
    branchId: null,
  };
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  state.zoom = 1;
  state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
  invalidateResults();
  commitHistory();
  updateUI();
});

clearGridBtn.addEventListener('click', deleteAllComponents);

inspValueInput.addEventListener('focus', () => {
  pendingValueSnapshot = getSnapshot();
});

inspValueInput.addEventListener('input', () => {
  const comp = state.components.find((c) => c.id === state.selectedId);
  if (!comp) return;
  if (!pendingValueSnapshot) {
    pendingValueSnapshot = getSnapshot();
  }
  const parsed = Number.parseFloat(inspValueInput.value);
  if (!Number.isNaN(parsed)) {
    comp.value = parsed;
    invalidateResults();
    updateDmmPanel();
    updateResultsPanel();
    updateSavedPanel();
    renderSchematic(svg, getRenderState());
  }
});

inspValueInput.addEventListener('change', flushPendingValueCommit);
inspValueInput.addEventListener('blur', flushPendingValueCommit);

inspectorForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runAnalysis();
});

inspFlipBtn.addEventListener('click', () => {
  const comp = state.components.find((c) => c.id === state.selectedId);
  if (
    !comp ||
    (comp.type !== 'voltage_source' && comp.type !== 'current_source')
  ) {
    return;
  }
  const oldFrom = comp.from;
  comp.from = comp.to;
  comp.to = oldFrom;
  if (comp.rotAnchors) {
    const oldAnchorFrom = comp.rotAnchors.from;
    comp.rotAnchors.from = comp.rotAnchors.to;
    comp.rotAnchors.to = oldAnchorFrom;
    state.components = state.components.map((c) => {
      if (c.autoRotateFor !== comp.id) return c;
      if (c.autoRotateRole === 'F') return { ...c, autoRotateRole: 'T' };
      if (c.autoRotateRole === 'T') return { ...c, autoRotateRole: 'F' };
      return c;
    });
  }
  invalidateResults();
  commitHistory();
  updateUI();
});

if (inspRotateBtn) {
  inspRotateBtn.addEventListener('click', rotateSelectedComponent);
}
if (rotateBtn) {
  rotateBtn.addEventListener('click', rotateSelectedComponent);
}

if (inspSwitchBtn) {
  inspSwitchBtn.addEventListener('click', () => {
    if (state.selectedId) {
      toggleSwitchComponent(state.selectedId);
    }
  });
}

inspDeleteBtn.addEventListener('click', () => {
  if (state.selectedId) {
    removeComponent(state.selectedId);
  }
});

copyOutputBtn.addEventListener('click', async () => {
  if (!printedOutput.textContent) return;
  try {
    await navigator.clipboard.writeText(printedOutput.textContent);
    copyOutputBtn.textContent = 'Copied';
    setTimeout(() => {
      copyOutputBtn.textContent = 'Copy';
    }, 1500);
  } catch {
    // Fallback selection if clipboard API is restricted
    const range = document.createRange();
    range.selectNodeContents(printedOutput);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
});

let exportResetTimer = null;
if (exportReportBtn) {
  exportReportBtn.addEventListener('click', () => {
    const electricalCount = state.components.filter((c) => c && c.type !== 'dmm').length;
    if (electricalCount === 0) {
      errorBanner.hidden = false;
      errorBanner.textContent = 'Add circuit components before saving a PNG report.';
      return;
    }

    let solved = state.solveResult;
    if (!solved || !solved.ok) {
      runAnalysis();
      solved = state.solveResult;
    }

    if (!solved || !solved.ok) {
      errorBanner.hidden = false;
      errorBanner.textContent =
        solved?.error || 'Fix circuit errors before saving a PNG report.';
      return;
    }

    const activeSave = state.savedCircuits.find((c) => c.id === state.activeSaveId);
    const circuitName =
      activeSave?.name || saveNameInput?.value.trim() || 'DC Circuit Report';

    try {
      exportCircuitReportPng({
        components: state.components,
        solveResult: solved,
        circuitName,
      });
      exportReportBtn.classList.add('is-saved');
      if (exportReportText) exportReportText.textContent = 'Saved';
      clearTimeout(exportResetTimer);
      exportResetTimer = setTimeout(() => {
        exportReportBtn.classList.remove('is-saved');
        if (exportReportText) exportReportText.textContent = 'Save PNG';
      }, 1700);
    } catch (err) {
      errorBanner.hidden = false;
      errorBanner.textContent =
        err?.message || 'Unable to generate PNG report image.';
    }
  });
}

// Digital Multimeter Controls: Rotary Dial, Faceplate Buttons & Live Drag Probes
function setDmmMode(mode) {
  if (!DIAL_ORDER.includes(mode)) return;
  const changed = state.dmm.mode !== mode;
  if (changed) {
    state.dmm.mode = mode;
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    markModified();
  }
  if (
    state.activeTool === 'probe_pos' ||
    state.activeTool === 'probe_neg' ||
    state.activeTool === 'probe_branch'
  ) {
    state.activeTool = 'dmm';
  }
  if (changed && isCircuitRunning() && hasAttachedProbes()) {
    triggerDmmSettle();
  }
  updateUI();
}

for (const btn of dmmModeButtons) {
  btn.addEventListener('click', () => {
    setDmmMode(btn.dataset.dmmMode);
  });
}

function closeDmmAndDisconnectProbes() {
  const hadConnection = hasAttachedProbes(state.dmm);
  cancelDmmSettle();
  state.dmmClosedByUser = true;
  state.dmm.posPoint = null;
  state.dmm.negPoint = null;
  state.dmm.branchId = null;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  const selectedComp = state.components.find((c) => c.id === state.selectedId);
  if (selectedComp && selectedComp.type === 'dmm') {
    state.selectedId = null;
  }
  hideDmmPopover();
  if (hadConnection) {
    markModified();
    commitHistory();
  }
  setTool('select');
}

dmmCloseBtn.addEventListener('click', closeDmmAndDisconnectProbes);

dmmHoldBtn.addEventListener('click', () => {
  if (!isCircuitRunning()) {
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    cancelDmmSettle();
    updateDmmPanel();
    renderSchematic(svg, getRenderState());
    return;
  }
  state.dmmHold = !state.dmmHold;
  if (state.dmmHold) {
    cancelDmmSettle();
    state.dmmHeldMeasurement = measureMultimeter(state.components, state.dmm, {
      requireRunning: true,
      isRunning: true,
    });
  } else {
    state.dmmHeldMeasurement = null;
    if (hasAttachedProbes()) {
      triggerDmmSettle();
    }
  }
  updateDmmPanel();
  renderSchematic(svg, getRenderState());
});

dmmSwapBtn.addEventListener('click', () => {
  const prevPos = state.dmm.posPoint;
  state.dmm.posPoint = state.dmm.negPoint;
  state.dmm.negPoint = prevPos;
  state.dmm.branchId = null;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  markModified();
  commitHistory();
  if (isCircuitRunning() && hasAttachedProbes()) {
    triggerDmmSettle();
  }
  updateUI();
});

dmmBranchBtn.addEventListener('click', () => {
  const branches = state.components.filter(
    (c) =>
      c.type === 'resistor' ||
      c.type === 'voltage_source' ||
      c.type === 'current_source'
  );
  if (branches.length === 0) return;
  if (state.dmm.mode !== 'current') {
    state.dmm.mode = 'current';
  }
  const idx = branches.findIndex((b) => b.id === state.dmm.branchId);
  const next = branches[(idx + 1) % branches.length];
  const solved = solveCircuit(state.components);
  const solvedBranch = solved.ok
    ? solved.branches.find((b) => b.id === next.id)
    : null;
  state.dmm.branchId = next.id;
  state.dmm.posPoint = solvedBranch
    ? { ...solvedBranch.directionFromPoint }
    : { ...next.from };
  state.dmm.negPoint = solvedBranch
    ? { ...solvedBranch.directionToPoint }
    : { ...next.to };
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  markModified();
  commitHistory();
  if (isCircuitRunning()) {
    triggerDmmSettle();
  }
  updateUI();
});

dmmBranchSelect.addEventListener('change', () => {
  const branchId = dmmBranchSelect.value || null;
  state.dmm.branchId = branchId;
  if (branchId) {
    const branchComp = state.components.find((c) => c.id === branchId);
    const solved = solveCircuit(state.components);
    const solvedBranch = solved.ok
      ? solved.branches.find((b) => b.id === branchId)
      : null;
    if (solvedBranch) {
      state.dmm.posPoint = { ...solvedBranch.directionFromPoint };
      state.dmm.negPoint = { ...solvedBranch.directionToPoint };
    } else if (branchComp) {
      state.dmm.posPoint = { ...branchComp.from };
      state.dmm.negPoint = { ...branchComp.to };
    }
  }
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  markModified();
  commitHistory();
  if (isCircuitRunning() && hasAttachedProbes()) {
    triggerDmmSettle();
  } else {
    cancelDmmSettle();
  }
  updateUI();
});

dmmDisconnectBtn.addEventListener('click', () => {
  cancelDmmSettle();
  state.dmm.posPoint = null;
  state.dmm.negPoint = null;
  state.dmm.branchId = null;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  if (
    state.activeTool === 'probe_pos' ||
    state.activeTool === 'probe_neg' ||
    state.activeTool === 'probe_branch'
  ) {
    state.activeTool = 'dmm';
  }
  markModified();
  commitHistory();
  updateUI();
});

dmmDetachPosBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  cancelDmmSettle();
  state.dmm.posPoint = null;
  state.dmm.branchId = null;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  markModified();
  commitHistory();
  updateUI();
});

dmmDetachNegBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  cancelDmmSettle();
  state.dmm.negPoint = null;
  state.dmm.branchId = null;
  state.dmmHold = false;
  state.dmmHeldMeasurement = null;
  markModified();
  commitHistory();
  updateUI();
});

// Rotary 3-Switch Dial Drag & Keyboard Controls
dmmDialKnob.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  dialDrag = {
    startClientX: e.clientX,
    startClientY: e.clientY,
    moved: false,
  };
  dmmDialKnob.classList.add('is-dragging');
});

dmmDialKnob.addEventListener('keydown', (e) => {
  const idx = DIAL_ORDER.indexOf(state.dmm.mode);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
    e.preventDefault();
    setDmmMode(DIAL_ORDER[Math.max(0, idx - 1)]);
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
    e.preventDefault();
    setDmmMode(DIAL_ORDER[Math.min(DIAL_ORDER.length - 1, idx + 1)]);
  }
});

// Floating Live Probe Graphic & Drag Engine
function renderDragProbeGraphic(kind) {
  const isRed = kind === 'pos';
  const body = isRed ? '#dc2626' : '#27272a';
  const flange = isRed ? '#b91c1c' : '#18181b';
  const tipCap = isRed ? '#991b1b' : '#18181b';
  const mark = isRed
    ? '<line x1="17" y1="53" x2="17" y2="63" stroke="#fff" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="58" x2="22" y2="58" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'
    : '<line x1="12" y1="58" x2="22" y2="58" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>';
  return `<svg width="34" height="132" viewBox="0 0 34 132" aria-hidden="true">
    <polygon points="17,2 20,23 14,23" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
    <path d="M12.5,23 L21.5,23 L23,37 L11,37 Z" fill="${body}"/>
    <rect x="8" y="37" width="18" height="5" rx="2" fill="${flange}"/>
    <rect x="11.5" y="42" width="11" height="72" rx="3" fill="${body}"/>
    ${mark}
    <path d="M12,114 L22,114 L20,130 L14,130 Z" fill="${tipCap}"/>
  </svg>`;
}

function getAllConnectedPoints() {
  const pts = [];
  const seen = new Set();
  const add = (pt) => {
    const key = `${pt.x},${pt.y}`;
    if (!seen.has(key)) {
      seen.add(key);
      pts.push(pt);
    }
  };
  for (const c of state.components) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      add(c.at);
    } else if (c.type === 'wire') {
      for (const p of getSegmentPoints(c.from, c.to)) add(p);
    } else {
      add(c.from);
      add(c.to);
    }
  }
  return pts;
}

function resolveProbeTargetAtClient(clientX, clientY) {
  const panelRect = dmmPanel.getBoundingClientRect();
  const isOverDock =
    !dmmPanel.hidden &&
    clientX >= panelRect.left &&
    clientX <= panelRect.right &&
    clientY >= panelRect.top &&
    clientY <= panelRect.bottom;

  const rect = svg.getBoundingClientRect();
  const isOverSvg =
    rect.width > 0 &&
    rect.height > 0 &&
    clientX >= rect.left - 12 &&
    clientX <= rect.right + 12 &&
    clientY >= rect.top - 12 &&
    clientY <= rect.bottom + 12;

  if (!isOverSvg) {
    return {
      isOverDock,
      isOverSvg: false,
      snappedPoint: null,
      snappedBranchId: null,
    };
  }

  const worldPt = clientToWorld(clientX, clientY, rect, getViewBox());
  const svgX = worldPt.x;
  const svgY = worldPt.y;
  const zoomFactor = Math.min(1.5, Math.max(0.45, state.zoom));

  // Check if directly hovering a component SVG group
  const hits = document.elementsFromPoint(clientX, clientY);
  let hoveredComp = null;
  for (const elHit of hits) {
    const compEl = elHit.closest && elHit.closest('[data-comp-id]');
    if (compEl) {
      const found = state.components.find((c) => c.id === compEl.dataset.compId);
      if (found && found.type !== 'dmm') {
        hoveredComp = found;
        break;
      }
    }
  }

  // Prefer nearest connected circuit node within forgiving radius
  let bestConnected = null;
  let bestConnectedDist = 24 / zoomFactor;
  for (const pt of getAllConnectedPoints()) {
    const px = toPx(pt);
    const d = Math.hypot(svgX - px.x, svgY - px.y);
    if (d < bestConnectedDist) {
      bestConnectedDist = d;
      bestConnected = pt;
    }
  }

  if (
    state.dmm.mode === 'current' &&
    hoveredComp &&
    (hoveredComp.type === 'resistor' ||
      hoveredComp.type === 'voltage_source' ||
      hoveredComp.type === 'current_source') &&
    bestConnectedDist > 12 / zoomFactor
  ) {
    return {
      isOverDock: false,
      isOverSvg: true,
      snappedPoint: hoveredComp.from,
      snappedBranchId: hoveredComp.id,
    };
  }

  if (bestConnected) {
    return {
      isOverDock: false,
      isOverSvg: true,
      snappedPoint: bestConnected,
      snappedBranchId: null,
    };
  }

  if (hoveredComp) {
    if (hoveredComp.type === 'ground') {
      return {
        isOverDock: false,
        isOverSvg: true,
        snappedPoint: hoveredComp.at,
        snappedBranchId: null,
      };
    }
    if (hoveredComp.type === 'wire') {
      const segPts = getSegmentPoints(hoveredComp.from, hoveredComp.to);
      let closestPt = hoveredComp.from;
      let minD = Infinity;
      for (const p of segPts) {
        const px = toPx(p);
        const d = Math.hypot(svgX - px.x, svgY - px.y);
        if (d < minD) {
          minD = d;
          closestPt = p;
        }
      }
      return {
        isOverDock: false,
        isOverSvg: true,
        snappedPoint: closestPt,
        snappedBranchId: null,
      };
    }
    const pFrom = toPx(hoveredComp.from);
    const pTo = toPx(hoveredComp.to);
    const dFrom = Math.hypot(svgX - pFrom.x, svgY - pFrom.y);
    const dTo = Math.hypot(svgX - pTo.x, svgY - pTo.y);
    return {
      isOverDock: false,
      isOverSvg: true,
      snappedPoint: dFrom <= dTo ? hoveredComp.from : hoveredComp.to,
      snappedBranchId: null,
    };
  }

  const snapped = worldToGrid(svgX, svgY, PADDING, CELL);
  const px = toPx(snapped);
  if (Math.hypot(svgX - px.x, svgY - px.y) <= 22 / zoomFactor) {
    return {
      isOverDock: false,
      isOverSvg: true,
      snappedPoint: snapped,
      snappedBranchId: null,
    };
  }

  return {
    isOverDock: false,
    isOverSvg: true,
    snappedPoint: null,
    snappedBranchId: null,
  };
}

function startProbeDrag(kind, e, fromDock = false) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  hideCompPopover();
  hideDmmPopover();
  probeDrag = {
    kind,
    fromDock,
    startClientX: e.clientX,
    startClientY: e.clientY,
    moved: false,
    isOverDock: false,
    isOverSvg: false,
    snappedPoint: null,
    snappedBranchId: null,
  };
  dmmDragProbe.innerHTML = renderDragProbeGraphic(kind);
  dmmDragProbe.style.left = `${e.clientX}px`;
  dmmDragProbe.style.top = `${e.clientY}px`;
  dmmDragProbe.hidden = false;
  updateDmmPanel();
}

dmmRedProbeHandle.addEventListener('pointerdown', (e) => {
  startProbeDrag('pos', e, true);
});

dmmBlackProbeHandle.addEventListener('pointerdown', (e) => {
  startProbeDrag('neg', e, true);
});

window.addEventListener('pointermove', (e) => {
  if (dialDrag) {
    const dist = Math.hypot(
      e.clientX - dialDrag.startClientX,
      e.clientY - dialDrag.startClientY
    );
    if (dist >= 4) {
      dialDrag.moved = true;
    }
    const r = dmmDialKnob.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let deg = Math.atan2(e.clientX - cx, -(e.clientY - cy)) * (180 / Math.PI);
    deg = Math.max(-68, Math.min(68, deg));
    dmmDialKnob.style.setProperty('--dial-angle', `${deg.toFixed(1)}deg`);
    const nextMode = deg < -24 ? 'resistance' : deg > 24 ? 'current' : 'voltage';
    if (nextMode !== state.dmm.mode) {
      state.dmm.mode = nextMode;
      state.dmmHold = false;
      state.dmmHeldMeasurement = null;
      markModified();
      if (isCircuitRunning() && hasAttachedProbes()) {
        triggerDmmSettle();
      }
      updateDmmPanel();
      renderSchematic(svg, getRenderState());
    }
    return;
  }

  if (probeDrag) {
    const dist = Math.hypot(
      e.clientX - probeDrag.startClientX,
      e.clientY - probeDrag.startClientY
    );
    if (dist >= 5) {
      probeDrag.moved = true;
    }
    dmmDragProbe.style.left = `${e.clientX}px`;
    dmmDragProbe.style.top = `${e.clientY}px`;

    const resolved = resolveProbeTargetAtClient(e.clientX, e.clientY);
    probeDrag.isOverDock = resolved.isOverDock;
    probeDrag.isOverSvg = resolved.isOverSvg;
    probeDrag.snappedPoint = resolved.snappedPoint;
    probeDrag.snappedBranchId = resolved.snappedBranchId;

    updateDmmPanel();
    renderSchematic(svg, getRenderState());
  }
});

function finishDialDrag() {
  if (!dialDrag) return;
  const finished = dialDrag;
  dialDrag = null;
  dmmDialKnob.classList.remove('is-dragging');
  if (!finished.moved) {
    const idx = DIAL_ORDER.indexOf(state.dmm.mode);
    setDmmMode(DIAL_ORDER[(idx + 1) % DIAL_ORDER.length]);
    return;
  }
  updateUI();
}

function finishProbeDrag() {
  if (!probeDrag) return;
  const finished = probeDrag;
  probeDrag = null;
  dmmDragProbe.hidden = true;
  dmmDragProbe.innerHTML = '';

  if (!finished.moved) {
    if (finished.fromDock) {
      const tool = finished.kind === 'pos' ? 'probe_pos' : 'probe_neg';
      setTool(state.activeTool === tool ? 'dmm' : tool);
    } else {
      updateDmmPanel();
      renderSchematic(svg, getRenderState());
    }
    return;
  }

  if (finished.isOverDock) {
    cancelDmmSettle();
    if (finished.kind === 'pos') {
      state.dmm.posPoint = null;
    } else {
      state.dmm.negPoint = null;
    }
    state.dmm.branchId = null;
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    markModified();
    commitHistory();
    updateUI();
    return;
  }

  if (finished.isOverSvg && state.dmm.mode === 'current' && finished.snappedBranchId) {
    const branchComp = state.components.find((c) => c.id === finished.snappedBranchId);
    const solved = solveCircuit(state.components);
    const solvedBranch = solved.ok
      ? solved.branches.find((b) => b.id === finished.snappedBranchId)
      : null;
    state.dmm.branchId = finished.snappedBranchId;
    if (solvedBranch) {
      state.dmm.posPoint = { ...solvedBranch.directionFromPoint };
      state.dmm.negPoint = { ...solvedBranch.directionToPoint };
    } else if (branchComp) {
      state.dmm.posPoint = { ...branchComp.from };
      state.dmm.negPoint = { ...branchComp.to };
    }
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    markModified();
    commitHistory();
    if (isCircuitRunning()) {
      triggerDmmSettle();
    }
    updateUI();
    return;
  }

  if (finished.isOverSvg && finished.snappedPoint) {
    state.dmm.branchId = null;
    if (finished.kind === 'pos') {
      state.dmm.posPoint = { ...finished.snappedPoint };
    } else {
      state.dmm.negPoint = { ...finished.snappedPoint };
    }
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    if (
      state.activeTool === 'probe_pos' ||
      state.activeTool === 'probe_neg' ||
      state.activeTool === 'probe_branch'
    ) {
      state.activeTool = 'dmm';
    }
    markModified();
    commitHistory();
    if (isCircuitRunning() && hasAttachedProbes()) {
      triggerDmmSettle();
    }
    updateUI();
    return;
  }

  updateDmmPanel();
  renderSchematic(svg, getRenderState());
}

// Saved Circuits Controls
saveNameInput.addEventListener('input', () => {
  if (state.saveError) {
    state.saveError = '';
    updateSavedPanel();
  }
  if (state.activeSaveId) {
    state.hasUnsavedChanges = true;
    state.saveNotice = '';
    updateSavedPanel();
  }
});

saveNewBtn.addEventListener('click', () => {
  const res = saveNewCircuit({
    name: saveNameInput.value,
    components: state.components,
    dmm: state.dmm,
  });
  if (!res.ok) {
    state.saveError = res.error;
    state.saveNotice = '';
    updateSavedPanel();
    saveNameInput.focus();
    return;
  }
  state.savedCircuits = res.records;
  state.activeSaveId = res.record.id;
  state.hasUnsavedChanges = false;
  state.saveError = '';
  state.saveNotice = `Saved "${res.record.name}"`;
  saveNameInput.value = res.record.name;
  updateSavedPanel();
});

updateSavedBtn.addEventListener('click', () => {
  if (!state.activeSaveId) return;
  const active = state.savedCircuits.find((c) => c.id === state.activeSaveId);
  const nextName = saveNameInput.value.trim() || (active ? active.name : '');
  const res = updateSavedCircuit(state.activeSaveId, {
    name: nextName,
    components: state.components,
    dmm: state.dmm,
  });
  if (!res.ok) {
    state.saveError = res.error;
    state.saveNotice = '';
    updateSavedPanel();
    saveNameInput.focus();
    return;
  }
  state.savedCircuits = res.records;
  state.hasUnsavedChanges = false;
  state.saveError = '';
  state.saveNotice = `Updated "${res.record.name}"`;
  saveNameInput.value = res.record.name;
  updateSavedPanel();
});

savedListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action][data-save-id]');
  if (!btn) return;
  const { action, saveId } = btn.dataset;
  if (action === 'load') {
    const record = state.savedCircuits.find((c) => c.id === saveId);
    if (!record) return;
    state.components = JSON.parse(JSON.stringify(record.components || []));
    state.selectedId = null;
    state.pendingStart = null;
    state.activeTool = 'select';
    state.solveResult = null;
    state.stopped = false;
    cancelDmmSettle();
    state.activeSaveId = record.id;
    state.hasUnsavedChanges = false;
    state.saveError = '';
    state.saveNotice = '';
    saveNameInput.value = record.name;
    state.dmm = record.dmm
      ? JSON.parse(JSON.stringify(record.dmm))
      : { mode: 'voltage', posPoint: null, negPoint: null, branchId: null };
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    state.zoom = 1;
    state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
    commitHistory();
    updateUI();
  } else if (action === 'delete') {
    state.savedCircuits = deleteSavedCircuit(saveId);
    if (state.activeSaveId === saveId) {
      state.activeSaveId = null;
      state.hasUnsavedChanges = false;
      state.saveNotice = '';
    }
    updateSavedPanel();
  }
});

if (dmmToolBtn) {
  dmmToolBtn.addEventListener('pointerenter', () => {
    showDmmPopover(
      dmmToolBtn,
      'DMM · Digital Multimeter',
      'Click to open live Digital Multimeter on right'
    );
  });
  dmmToolBtn.addEventListener('pointerleave', () => {
    hideDmmPopover();
  });
}

// Theme switch & light/dark option buttons
if (themeLightBtn) {
  themeLightBtn.addEventListener('click', () => setTheme('light'));
}
if (themeDarkBtn) {
  themeDarkBtn.addEventListener('click', () => setTheme('dark'));
}
if (themeSwitchBtn) {
  themeSwitchBtn.addEventListener('click', () => {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  });
}

// Lower-right schematic labels toggle
if (labelsToggleBtn) {
  labelsToggleBtn.addEventListener('click', () => {
    state.showLabels = !state.showLabels;
    updateLabelsToggleUI();
    renderSchematic(svg, getRenderState());
  });
}

// Zoom, center view & flow toolbar actions
zoomOutBtn.addEventListener('click', () => setZoom(state.zoom * 0.85));
zoomInBtn.addEventListener('click', () => setZoom(state.zoom * 1.18));
zoomResetBtn.addEventListener('click', () => setZoom(1));
centerViewBtn.addEventListener('click', () => centerViewOnCircuit(false));
flowToggleBtn.addEventListener('click', () => {
  state.showCurrentFlow = !state.showCurrentFlow;
  updateFlowToggleUI();
  renderSchematic(svg, getRenderState());
});

// SVG Infinite Grid Interaction: pan, wheel-zoom, click-click/drag placement, drag-to-move, right-click delete
let pointerDownNode = null;
let dragState = null;
let spacePressed = false;

const PLACEMENT_TOOLS = new Set([
  'voltage_source',
  'current_source',
  'resistor',
  'wire',
  'switch',
  'ground',
  'dmm',
]);

function readRawGridPointFromPointer(e) {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const worldPt = clientToWorld(e.clientX, e.clientY, rect, getViewBox());
  return worldToGrid(worldPt.x, worldPt.y, PADDING, CELL);
}

function readNearestNodeFromPointer(e, threshold = 15) {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const worldPt = clientToWorld(e.clientX, e.clientY, rect, getViewBox());
  const gridPt = worldToGrid(worldPt.x, worldPt.y, PADDING, CELL);
  const px = toPx(gridPt);
  const scaledThreshold = threshold / Math.min(1.5, Math.max(0.45, state.zoom));
  const dist = Math.hypot(worldPt.x - px.x, worldPt.y - px.y);
  return dist <= scaledThreshold ? gridPt : null;
}

function resolvePlacementNodeFromEvent(e) {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const worldPt = clientToWorld(e.clientX, e.clientY, rect, getViewBox());
  return resolvePlacementPoint({
    worldX: worldPt.x,
    worldY: worldPt.y,
    components: state.components,
    padding: PADDING,
    cell: CELL,
    zoom: state.zoom,
  });
}

function findCompGroupFromEvent(e) {
  const direct = e.target.closest('[data-comp-id]');
  if (direct) return direct;
  if (typeof e.clientX !== 'number' || typeof e.clientY !== 'number') return null;
  const hits = document.elementsFromPoint(e.clientX, e.clientY);
  for (const elHit of hits) {
    const compEl = elHit.closest && elHit.closest('[data-comp-id]');
    if (compEl) return compEl;
  }
  return null;
}

function startPan(e) {
  hideDmmPopover();
  hideCompPopover();
  panState = {
    startClientX: e.clientX,
    startClientY: e.clientY,
    startCenterX: state.cameraCenter.x,
    startCenterY: state.cameraCenter.y,
    moved: false,
  };
}

function updatePanFromPointer(e) {
  if (!panState) return false;
  const dxPx = e.clientX - panState.startClientX;
  const dyPx = e.clientY - panState.startClientY;
  if (Math.hypot(dxPx, dyPx) >= 3) {
    panState.moved = true;
  }
  const rect = svg.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const vb = getViewBox();
    state.cameraCenter = {
      x: panState.startCenterX - (dxPx / rect.width) * vb.width,
      y: panState.startCenterY - (dyPx / rect.height) * vb.height,
    };
    updateNodeHoverTooltip();
    renderSchematic(svg, getRenderState());
  }
  return true;
}

function finishPan() {
  if (!panState) return;
  const finished = panState;
  panState = null;
  if (!finished.moved && state.activeTool === 'select') {
    selectComponent(null);
  } else {
    renderSchematic(svg, getRenderState());
  }
}

window.addEventListener('pointermove', (e) => {
  if (panState) {
    updatePanFromPointer(e);
  }
});

svg.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const vb = getViewBox();
        const panDx = e.shiftKey && Math.abs(e.deltaX) < 1 ? e.deltaY : e.deltaX;
        const panDy = e.shiftKey && Math.abs(e.deltaX) < 1 ? 0 : e.deltaY;
        state.cameraCenter = {
          x: state.cameraCenter.x + (panDx / rect.width) * vb.width,
          y: state.cameraCenter.y + (panDy / rect.height) * vb.height,
        };
        updateNodeHoverTooltip();
        renderSchematic(svg, getRenderState());
      }
      return;
    }

    const clampedDelta = Math.max(-240, Math.min(240, e.deltaY));
    const factor = Math.exp(-clampedDelta * 0.0014);
    setZoom(state.zoom * factor, { x: e.clientX, y: e.clientY });
  },
  { passive: false }
);

svg.addEventListener('pointermove', (e) => {
  if (probeDrag || dialDrag || panState) return;
  if (dragState) {
    hideDmmPopover();
    hideCompPopover();
    const currPt = readRawGridPointFromPointer(e);
    if (currPt) {
      const dx = currPt.x - dragState.startPt.x;
      const dy = currPt.y - dragState.startPt.y;
      const moved = translateComponent(dragState.origComp, dx, dy);
      const current = state.components.find((c) => c.id === dragState.compId);
      if (moved && current) {
        const hasMoved =
          moved.type === 'ground' || moved.type === 'dmm'
            ? !pointsEqual(moved.at, current.at)
            : !pointsEqual(moved.from, current.from) ||
              !pointsEqual(moved.to, current.to);
        if (hasMoved) {
          dragState.moved = true;
          const detached = { ...moved };
          delete detached.rotAnchors;
          delete detached.rotStep;
          state.components = state.components
            .filter((c) => c.autoRotateFor !== dragState.compId)
            .map((c) => (c.id === dragState.compId ? detached : c));
          state.hoverNode = null;
          invalidateResults();
          updateInspector();
          updateDmmPanel();
          updateResultsPanel();
          updateSavedPanel();
          updateMeta();
          renderSchematic(svg, getRenderState());
        }
      }
    }
    return;
  }

  if (
    PLACEMENT_TOOLS.has(state.activeTool) ||
    state.activeTool === 'probe_pos' ||
    state.activeTool === 'probe_neg'
  ) {
    hideCompPopover();
    if (!dmmToolBtn?.matches(':hover')) {
      hideDmmPopover();
    }
    const node = PLACEMENT_TOOLS.has(state.activeTool)
      ? resolvePlacementNodeFromEvent(e)
      : readNearestNodeFromPointer(e, 16);
    const changed =
      (node && !state.hoverNode) ||
      (!node && state.hoverNode) ||
      (node && state.hoverNode && !pointsEqual(node, state.hoverNode));

    if (changed) {
      state.hoverNode = node;
      updateMeta();
      renderSchematic(svg, getRenderState());
    }
    return;
  }

  const hoveredComp = findCompGroupFromEvent(e);
  const hoveredDmm =
    hoveredComp && hoveredComp.dataset.compType === 'dmm' ? hoveredComp : null;

  if (hoveredDmm) {
    hideCompPopover();
    showDmmPopover(
      hoveredDmm,
      `${hoveredDmm.dataset.compId} · Digital Multimeter`,
      'Click DMM on grid to open live meter on the right'
    );
    if (state.hoverNode) {
      state.hoverNode = null;
      updateMeta();
    }
    return;
  }

  if (!dmmToolBtn?.matches(':hover')) {
    hideDmmPopover();
  }

  const nearNode = readNearestNodeFromPointer(e, 11);
  const nearConnectedNode =
    nearNode && isPointConnectedToCircuit(state.components, nearNode)
      ? nearNode
      : null;

  if (hoveredComp && !nearConnectedNode) {
    showCompPopover(hoveredComp, hoveredComp.dataset.compId);
    if (state.hoverNode) {
      state.hoverNode = null;
      updateNodeHoverTooltip();
      renderSchematic(svg, getRenderState());
    }
    return;
  }

  hideCompPopover();

  const node = readNearestNodeFromPointer(e, 14);
  const changed =
    (node && !state.hoverNode) ||
    (!node && state.hoverNode) ||
    (node && state.hoverNode && !pointsEqual(node, state.hoverNode));

  if (changed) {
    state.hoverNode = node;
    updateMeta();
    renderSchematic(svg, getRenderState());
  }
});

svg.addEventListener('pointerleave', () => {
  hideDmmPopover();
  hideCompPopover();
  if (state.hoverNode) {
    state.hoverNode = null;
    updateMeta();
    renderSchematic(svg, getRenderState());
  }
});

svg.addEventListener('contextmenu', (e) => {
  const compGroup = findCompGroupFromEvent(e);
  if (compGroup) {
    e.preventDefault();
    hideCompPopover();
    hideDmmPopover();
    removeComponent(compGroup.dataset.compId);
    return;
  }
  if (state.pendingStart) {
    e.preventDefault();
    state.pendingStart = null;
    renderSchematic(svg, getRenderState());
  }
});

function finishComponentDrag() {
  if (!dragState) return;
  const finished = dragState;
  dragState = null;
  if (finished.moved) {
    commitHistory(finished.beforeSnapshot);
  } else {
    const clickedComp = state.components.find((c) => c.id === finished.compId);
    if (clickedComp && clickedComp.type === 'switch') {
      toggleSwitchComponent(clickedComp.id);
    }
  }
}

svg.addEventListener('pointerdown', (e) => {
  if (e.button === 1 || (e.button === 0 && spacePressed)) {
    e.preventDefault();
    startPan(e);
    return;
  }
  if (e.button !== 0) return;

  const probePin = e.target.closest('[data-drag-probe]');
  if (probePin) {
    startProbeDrag(probePin.dataset.dragProbe, e, false);
    return;
  }

  const isPlacementTool = PLACEMENT_TOOLS.has(state.activeTool);
  const node = isPlacementTool
    ? resolvePlacementNodeFromEvent(e)
    : readNearestNodeFromPointer(e, 16);
  const directCompGroup = e.target.closest('[data-comp-id]');
  const underlyingCompGroup = findCompGroupFromEvent(e);
  const compGroup = directCompGroup || underlyingCompGroup;

  if (state.activeTool === 'select') {
    if (compGroup) {
      const compId = compGroup.dataset.compId;
      const beforeSnapshot = getSnapshot();
      selectComponent(compId);
      const comp = state.components.find((c) => c.id === compId);
      const startPt = readRawGridPointFromPointer(e);
      if (comp && startPt) {
        dragState = {
          compId,
          startPt,
          origComp: JSON.parse(JSON.stringify(comp)),
          beforeSnapshot,
          moved: false,
        };
      }
    } else {
      startPan(e);
    }
    return;
  }

  if (state.activeTool === 'delete') {
    if (compGroup) {
      hideCompPopover();
      removeComponent(compGroup.dataset.compId);
    }
    return;
  }

  if (state.activeTool === 'probe_branch') {
    if (compGroup) {
      const comp = state.components.find((c) => c.id === compGroup.dataset.compId);
      if (
        comp &&
        (comp.type === 'resistor' ||
          comp.type === 'voltage_source' ||
          comp.type === 'current_source')
      ) {
        state.dmm.branchId = comp.id;
        state.activeTool = 'dmm';
        markModified();
        commitHistory();
        if (isCircuitRunning()) {
          triggerDmmSettle();
        }
        updateUI();
      }
    }
    return;
  }

  if (!node) return;

  if (state.activeTool === 'probe_pos') {
    state.dmm.posPoint = { ...node };
    state.dmm.branchId = null;
    state.activeTool = 'dmm';
    markModified();
    commitHistory();
    if (isCircuitRunning()) {
      triggerDmmSettle();
    }
    updateUI();
    return;
  }

  if (state.activeTool === 'probe_neg') {
    state.dmm.negPoint = { ...node };
    state.dmm.branchId = null;
    state.activeTool = 'dmm';
    markModified();
    commitHistory();
    if (isCircuitRunning()) {
      triggerDmmSettle();
    }
    updateUI();
    return;
  }

  if (state.activeTool === 'ground') {
    placeGround(node);
    return;
  }

  if (state.activeTool === 'dmm') {
    const clickedSwitch =
      compGroup &&
      state.components.find(
        (c) => c.id === compGroup.dataset.compId && c.type === 'switch'
      );
    if (clickedSwitch) {
      toggleSwitchComponent(clickedSwitch.id);
      return;
    }
    placeDmmDevice(node);
    return;
  }

  // Two-terminal placement (voltage_source, current_source, resistor, switch, wire) at any angle anywhere on the infinite grid
  pointerDownNode = node;
  if (!state.pendingStart) {
    state.pendingStart = node;
    state.hoverNode = node;
    updateMeta();
    renderSchematic(svg, getRenderState());
  } else if (pointsEqual(state.pendingStart, node)) {
    state.pendingStart = null;
    pointerDownNode = null;
    renderSchematic(svg, getRenderState());
  } else {
    const start = state.pendingStart;
    state.pendingStart = null;
    pointerDownNode = null;
    placeTwoTerminal(state.activeTool, start, node);
  }
});

window.addEventListener('pointerup', () => {
  finishDialDrag();
  finishProbeDrag();
  finishComponentDrag();
  finishPan();
});

svg.addEventListener('pointerup', (e) => {
  if (probeDrag || dialDrag || panState) return;
  finishComponentDrag();
  if (!pointerDownNode || !state.pendingStart) {
    pointerDownNode = null;
    return;
  }
  const releaseNode = PLACEMENT_TOOLS.has(state.activeTool)
    ? resolvePlacementNodeFromEvent(e)
    : readNearestNodeFromPointer(e, 16);
  if (releaseNode && !pointsEqual(releaseNode, state.pendingStart)) {
    const start = state.pendingStart;
    state.pendingStart = null;
    pointerDownNode = null;
    placeTwoTerminal(state.activeTool, start, releaseNode);
  } else {
    pointerDownNode = null;
  }
});

// Keep infinite SVG viewBox aspect ratio accurate on container resize
if (typeof ResizeObserver !== 'undefined') {
  let resizeRafId = 0;
  let lastWidth = 0;
  let lastHeight = 0;
  const observedEl = svg.parentElement || svg;
  const resizeObserver = new ResizeObserver(() => {
    const rect = svg.getBoundingClientRect();
    if (
      Math.abs(rect.width - lastWidth) < 0.5 &&
      Math.abs(rect.height - lastHeight) < 0.5
    ) {
      return;
    }
    lastWidth = rect.width;
    lastHeight = rect.height;
    if (resizeRafId) cancelAnimationFrame(resizeRafId);
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = 0;
      updateNodeHoverTooltip();
      renderSchematic(svg, getRenderState());
    });
  });
  resizeObserver.observe(observedEl);
}

// Keyboard shortcuts
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    spacePressed = false;
  }
});

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    spacePressed = true;
    return;
  }

  if (e.key === 'Home') {
    e.preventDefault();
    centerViewOnCircuit(false);
    return;
  }

  if (e.ctrlKey || e.metaKey) {
    const lower = e.key.toLowerCase();
    if (lower === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        redoAction();
      } else {
        undoAction();
      }
      return;
    }
    if (lower === 'y') {
      e.preventDefault();
      redoAction();
      return;
    }
  }

  if (e.key === 'Escape') {
    if (state.pendingStart) {
      state.pendingStart = null;
      renderSchematic(svg, getRenderState());
    } else if (state.activeTool !== 'select') {
      setTool('select');
    } else if (state.selectedId) {
      selectComponent(null);
    }
    return;
  }

  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'r') {
    if (state.selectedId) {
      e.preventDefault();
      rotateSelectedComponent();
    }
    return;
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId) {
    e.preventDefault();
    removeComponent(state.selectedId);
  }
});

// Initial render
updateUI();

