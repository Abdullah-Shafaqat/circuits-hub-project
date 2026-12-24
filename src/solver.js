export const GRID_COLS = 31;
export const GRID_ROWS = 21;

export function pointKey(p) {
  return `${p.x},${p.y}`;
}

export function pointsEqual(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/**
 * Generates all integer grid points lying exactly on a straight segment at any angle (inclusive).
 */
export function getSegmentPoints(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) {
    return [{ x: from.x, y: from.y }];
  }
  const steps = gcd(dx, dy);
  const stepX = dx / steps;
  const stepY = dy / steps;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    pts.push({ x: from.x + i * stepX, y: from.y + i * stepY });
  }
  return pts;
}

/**
 * Default starter circuit: one DC voltage source (12 V) and two resistors in series (1 kΩ each, 6.00 mA).
 */
export function createStarterCircuit() {
  return [
    {
      id: 'V1',
      type: 'voltage_source',
      from: { x: 10, y: 12 }, // '-' terminal
      to: { x: 10, y: 8 },   // '+' terminal
      value: 12,
    },
    {
      id: 'W1',
      type: 'wire',
      from: { x: 10, y: 8 },
      to: { x: 12, y: 8 },
    },
    {
      id: 'R1',
      type: 'resistor',
      from: { x: 12, y: 8 },
      to: { x: 18, y: 8 },
      value: 1000,
    },
    {
      id: 'W2',
      type: 'wire',
      from: { x: 18, y: 8 },
      to: { x: 20, y: 8 },
    },
    {
      id: 'R2',
      type: 'resistor',
      from: { x: 20, y: 8 },
      to: { x: 20, y: 12 },
      value: 1000,
    },
    {
      id: 'W3',
      type: 'wire',
      from: { x: 20, y: 12 },
      to: { x: 10, y: 12 },
    },
    {
      id: 'G1',
      type: 'ground',
      at: { x: 14, y: 12 },
    },
  ];
}

class UnionFind {
  constructor(keys) {
    this.parent = new Map();
    for (const k of keys) {
      this.parent.set(k, k);
    }
  }

  find(k) {
    let curr = k;
    while (this.parent.get(curr) !== curr) {
      curr = this.parent.get(curr);
    }
    // Path compression
    let node = k;
    while (node !== curr) {
      const next = this.parent.get(node);
      this.parent.set(node, curr);
      node = next;
    }
    return curr;
  }

  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(rb, ra);
    }
  }
}

/**
 * Solves Ax = z via Gaussian elimination with partial pivoting.
 */
export function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  const A = matrix.map((row) => row.slice());
  const b = rhs.slice();

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const candidate = Math.abs(A[row][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-12) {
      return null;
    }

    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    const pivot = A[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / pivot;
      if (factor === 0) continue;
      for (let j = col; j < n; j++) {
        A[row][j] -= factor * A[col][j];
      }
      b[row] -= factor * b[col];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) {
      sum -= A[i][j] * x[j];
    }
    x[i] = sum / A[i][i];
  }
  return x;
}

export function formatVoltage(v) {
  const clean = Math.abs(v) < 1e-9 ? 0 : v;
  return `${clean.toFixed(3)} V`;
}

export function formatCurrent(amps) {
  const clean = Math.abs(amps) < 1e-9 ? 0 : amps;
  if (Math.abs(clean) > 0 && Math.abs(clean) < 1) {
    return `${(clean * 1000).toFixed(2)} mA`;
  }
  return `${clean.toFixed(4)} A`;
}

export function formatPower(watts) {
  const clean = Math.abs(watts) < 1e-9 ? 0 : watts;
  if (Math.abs(clean) > 0 && Math.abs(clean) < 1) {
    return `${(clean * 1000).toFixed(2)} mW`;
  }
  return `${clean.toFixed(3)} W`;
}

/**
 * Performs Modified Nodal Analysis (MNA) on a list of circuit components.
 */
export function solveCircuit(components) {
  if (!components || components.length === 0) {
    return {
      ok: false,
      error: 'The grid is empty. Place a DC voltage source, resistors, wires, and a Ground.',
    };
  }

  const activeBranches = components.filter(
    (c) =>
      c.type === 'resistor' ||
      c.type === 'voltage_source' ||
      c.type === 'current_source'
  );
  if (activeBranches.length === 0) {
    return {
      ok: false,
      error: 'Add at least one DC source (voltage or current) and resistor to solve the circuit.',
    };
  }

  const grounds = components.filter((c) => c.type === 'ground');
  if (grounds.length === 0) {
    return {
      ok: false,
      error: 'Missing Ground reference. Place a Ground (GND) symbol on a circuit node.',
    };
  }

  // Validate numeric component values
  for (const c of activeBranches) {
    if (!Number.isFinite(c.value)) {
      return { ok: false, error: `${c.id} has an invalid numeric value.` };
    }
    if (c.type === 'resistor' && c.value <= 0) {
      return {
        ok: false,
        error: `Resistor ${c.id} must have resistance greater than 0 Ω.`,
      };
    }
  }

  // Collect all touched grid points
  const pointMap = new Map();
  const addPoint = (pt) => {
    const key = pointKey(pt);
    if (!pointMap.has(key)) {
      pointMap.set(key, { x: pt.x, y: pt.y });
    }
    return key;
  };

  for (const c of components) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      addPoint(c.at);
    } else if (c.type === 'wire') {
      const segPts = getSegmentPoints(c.from, c.to);
      if (segPts.length === 0) {
        addPoint(c.from);
        addPoint(c.to);
      } else {
        for (const p of segPts) addPoint(p);
      }
    } else {
      addPoint(c.from);
      addPoint(c.to);
    }
  }

  const switches = components.filter((c) => c.type === 'switch');

  const uf = new UnionFind(pointMap.keys());

  // Union all points along each wire and across closed switches
  for (const c of components) {
    if (c.type === 'wire') {
      const segPts = getSegmentPoints(c.from, c.to);
      if (segPts.length >= 2) {
        const firstKey = pointKey(segPts[0]);
        for (let i = 1; i < segPts.length; i++) {
          uf.union(firstKey, pointKey(segPts[i]));
        }
      }
    } else if (c.type === 'switch' && c.closed !== false) {
      uf.union(pointKey(c.from), pointKey(c.to));
    }
  }

  // Union all ground points together
  const groundAnchorKey = pointKey(grounds[0].at);
  for (let i = 1; i < grounds.length; i++) {
    uf.union(groundAnchorKey, pointKey(grounds[i].at));
  }
  const groundRoot = uf.find(groundAnchorKey);

  // Build electrical node groups
  const rootGroups = new Map();
  for (const [k, pt] of pointMap.entries()) {
    const root = uf.find(k);
    if (!rootGroups.has(root)) {
      rootGroups.set(root, []);
    }
    rootGroups.get(root).push(pt);
  }

  // Sort points within each group deterministically
  for (const pts of rootGroups.values()) {
    pts.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  }

  // Assign node IDs: GND -> 0, others -> 1..N sorted by top-left coordinate
  const nonGroundRoots = Array.from(rootGroups.keys())
    .filter((root) => root !== groundRoot)
    .sort((ra, rb) => {
      const pa = rootGroups.get(ra)[0];
      const pb = rootGroups.get(rb)[0];
      return pa.y !== pb.y ? pa.y - pb.y : pa.x - pb.x;
    });

  const rootToIndex = new Map();
  const rootToId = new Map();
  rootToIndex.set(groundRoot, 0);
  rootToId.set(groundRoot, 'GND');

  nonGroundRoots.forEach((root, idx) => {
    rootToIndex.set(root, idx + 1);
    rootToId.set(root, `N${idx + 1}`);
  });

  const nodeOfPoint = (pt) => {
    const root = uf.find(pointKey(pt));
    return {
      index: rootToIndex.get(root),
      id: rootToId.get(root),
    };
  };

  // Check graph connectivity from GND across active branches
  const adj = new Map();
  for (let i = 0; i <= nonGroundRoots.length; i++) {
    adj.set(i, new Set());
  }
  for (const c of activeBranches) {
    const na = nodeOfPoint(c.from).index;
    const nb = nodeOfPoint(c.to).index;
    adj.get(na).add(nb);
    adj.get(nb).add(na);
  }

  const visited = new Set([0]);
  const queue = [0];
  while (queue.length > 0) {
    const curr = queue.shift();
    for (const next of adj.get(curr)) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  // Detect any floating active branch or isolated non-ground node.
  // If a branch is isolated strictly because an open switch broke its path to GND,
  // anchor one node of each floating island via a tiny bleed conductance so the
  // open-circuited island solves cleanly to 0 A instead of throwing a wiring error.
  const openSwitches = switches.filter((c) => c.closed === false);
  const floatingIslandAnchors = [];

  const disconnectedBranches = activeBranches.filter((c) => {
    const na = nodeOfPoint(c.from).index;
    const nb = nodeOfPoint(c.to).index;
    return !visited.has(na) || !visited.has(nb);
  });

  if (disconnectedBranches.length > 0) {
    if (openSwitches.length > 0) {
      const ufAll = new UnionFind(pointMap.keys());
      for (const c of components) {
        if (c.type === 'wire') {
          const segPts = getSegmentPoints(c.from, c.to);
          if (segPts.length >= 2) {
            const firstKey = pointKey(segPts[0]);
            for (let i = 1; i < segPts.length; i++) {
              ufAll.union(firstKey, pointKey(segPts[i]));
            }
          }
        } else if (c.type === 'switch') {
          ufAll.union(pointKey(c.from), pointKey(c.to));
        }
      }
      for (let i = 1; i < grounds.length; i++) {
        ufAll.union(groundAnchorKey, pointKey(grounds[i].at));
      }
      const groundAllRoot = ufAll.find(groundAnchorKey);
      const allAdj = new Map();
      const ensureAllAdj = (r) => {
        if (!allAdj.has(r)) allAdj.set(r, new Set());
      };
      ensureAllAdj(groundAllRoot);
      for (const c of activeBranches) {
        const ra = ufAll.find(pointKey(c.from));
        const rb = ufAll.find(pointKey(c.to));
        ensureAllAdj(ra);
        ensureAllAdj(rb);
        allAdj.get(ra).add(rb);
        allAdj.get(rb).add(ra);
      }
      const visitedAll = new Set([groundAllRoot]);
      const qAll = [groundAllRoot];
      while (qAll.length > 0) {
        const curr = qAll.shift();
        for (const next of allAdj.get(curr) || []) {
          if (!visitedAll.has(next)) {
            visitedAll.add(next);
            qAll.push(next);
          }
        }
      }
      for (const c of activeBranches) {
        const ra = ufAll.find(pointKey(c.from));
        const rb = ufAll.find(pointKey(c.to));
        if (!visitedAll.has(ra) || !visitedAll.has(rb)) {
          return {
            ok: false,
            error: `Component ${c.id} is disconnected from Ground. Connect all branches into a complete loop with GND.`,
          };
        }
      }

      // Compute connected components among unvisited node indices
      const islandSeen = new Set(visited);
      for (let idx = 1; idx <= nonGroundRoots.length; idx++) {
        if (islandSeen.has(idx)) continue;
        floatingIslandAnchors.push(idx);
        islandSeen.add(idx);
        const iq = [idx];
        while (iq.length > 0) {
          const curr = iq.shift();
          for (const next of adj.get(curr) || []) {
            if (!islandSeen.has(next)) {
              islandSeen.add(next);
              iq.push(next);
            }
          }
        }
      }
    } else {
      const c = disconnectedBranches[0];
      return {
        ok: false,
        error: `Component ${c.id} is disconnected from Ground. Connect all branches into a complete loop with GND.`,
      };
    }
  }

  // Check for dangling degree-1 non-ground nodes (open circuit branch)
  //Note: A dangling node is actually solvable if connected via a resistor (V = neighbor V, I = 0),
  // so MNA handles it cleanly! Only check shorted voltage sources explicitly.
  const resistors = components.filter((c) => c.type === 'resistor');
  const sources = components.filter((c) => c.type === 'voltage_source');
  const currentSources = components.filter((c) => c.type === 'current_source');

  for (const s of sources) {
    const nn = nodeOfPoint(s.from).index;
    const np = nodeOfPoint(s.to).index;
    if (nn === np) {
      return {
        ok: false,
        error: `Short circuit detected across ${s.id}: both terminals lie on the same node (${rootToId.get(uf.find(pointKey(s.from)))}).`,
      };
    }
  }

  const N = nonGroundRoots.length;
  const M = sources.length;
  const dim = N + M;

  const A = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const z = new Array(dim).fill(0);

  // Anchor any islands isolated strictly by open switches via 1e-9 S bleed to GND (carries 0 A by KCL)
  for (const anchorIdx of floatingIslandAnchors) {
    if (anchorIdx > 0) {
      A[anchorIdx - 1][anchorIdx - 1] += 1e-9;
    }
  }

  // Stamp resistors
  for (const r of resistors) {
    const na = nodeOfPoint(r.from).index;
    const nb = nodeOfPoint(r.to).index;
    const g = 1 / r.value;
    if (na > 0) A[na - 1][na - 1] += g;
    if (nb > 0) A[nb - 1][nb - 1] += g;
    if (na > 0 && nb > 0) {
      A[na - 1][nb - 1] -= g;
      A[nb - 1][na - 1] -= g;
    }
  }

  // Stamp independent DC voltage sources:
  // s.from = '-' terminal (nn), s.to = '+' terminal (np)
  // Unknown I_k = current flowing from '+' (np) to '-' (nn) inside source
  sources.forEach((s, k) => {
    const nn = nodeOfPoint(s.from).index;
    const np = nodeOfPoint(s.to).index;
    const row = N + k;

    if (np > 0) {
      A[np - 1][row] += 1;
      A[row][np - 1] += 1;
    }
    if (nn > 0) {
      A[nn - 1][row] -= 1;
      A[row][nn - 1] -= 1;
    }
    z[row] = s.value;
  });

  // Stamp independent DC current sources:
  // s.from = arrow tail (current enters source), s.to = arrow head (current exits source into node)
  // KCL sum(leaving) = sum(injected) => +s.value at 'to', -s.value at 'from'
  for (const s of currentSources) {
    const nn = nodeOfPoint(s.from).index;
    const np = nodeOfPoint(s.to).index;
    if (np > 0) z[np - 1] += s.value;
    if (nn > 0) z[nn - 1] -= s.value;
  }

  const solution = solveLinearSystem(A, z);
  if (!solution) {
    return {
      ok: false,
      error:
        'Singular circuit matrix: check for conflicting parallel voltage sources, open-circuited or conflicting series current sources, or shorted loops.',
    };
  }

  const voltagesByIndex = new Map();
  voltagesByIndex.set(0, 0);
  for (let i = 0; i < N; i++) {
    const val = Math.abs(solution[i]) < 1e-12 ? 0 : solution[i];
    voltagesByIndex.set(i + 1, val);
  }

  // Choose clean label positions for each node
  const chooseLabelPoint = (pts, isGround) => {
    if (isGround) return grounds[0].at;
    // Prefer a point that is a terminal of a non-wire component
    for (const pt of pts) {
      const hasTerminal = activeBranches.some(
        (b) => pointsEqual(b.from, pt) || pointsEqual(b.to, pt)
      );
      if (hasTerminal) return pt;
    }
    return pts[0];
  };

  const nodes = [
    {
      id: 'GND',
      index: 0,
      voltage: 0,
      points: rootGroups.get(groundRoot),
      labelPoint: chooseLabelPoint(rootGroups.get(groundRoot), true),
    },
    ...nonGroundRoots.map((root, idx) => {
      const nodeIdx = idx + 1;
      const pts = rootGroups.get(root);
      return {
        id: `N${nodeIdx}`,
        index: nodeIdx,
        voltage: voltagesByIndex.get(nodeIdx),
        points: pts,
        labelPoint: chooseLabelPoint(pts, false),
      };
    }),
  ];

  // Build pointKey -> node info map for schematic overlays
  const nodeMap = {};
  for (const node of nodes) {
    for (const pt of node.points) {
      nodeMap[pointKey(pt)] = { id: node.id, voltage: node.voltage };
    }
  }

  // Compute branch currents
  const branches = [];

  sources.forEach((s, k) => {
    const fromNode = nodeOfPoint(s.from);
    const toNode = nodeOfPoint(s.to);
    // solution[N + k] is current from '+' (to) to '-' (from) inside source.
    // Delivered current from '-' (from) to '+' (to) is -solution[N + k].
    const rawDelivered = -solution[N + k];
    const delivered = Math.abs(rawDelivered) < 1e-12 ? 0 : rawDelivered;
    const isForward = delivered >= 0;
    const vDrop = Math.abs(s.value) < 1e-12 ? 0 : Math.abs(s.value);

    branches.push({
      id: s.id,
      type: s.type,
      value: s.value,
      unit: 'V',
      fromNode: fromNode.id,
      toNode: toNode.id,
      voltage: vDrop,
      signedCurrent: delivered,
      current: Math.abs(delivered),
      directionFromNode: isForward ? fromNode.id : toNode.id,
      directionToNode: isForward ? toNode.id : fromNode.id,
      directionFromPoint: isForward ? s.from : s.to,
      directionToPoint: isForward ? s.to : s.from,
      power: Math.abs(s.value * delivered),
    });
  });

  for (const s of currentSources) {
    const fromNode = nodeOfPoint(s.from);
    const toNode = nodeOfPoint(s.to);
    const va = voltagesByIndex.get(fromNode.index);
    const vb = voltagesByIndex.get(toNode.index);
    const delivered = Math.abs(s.value) < 1e-12 ? 0 : s.value;
    const isForward = delivered >= 0;
    const vDrop = Math.abs(vb - va) < 1e-12 ? 0 : Math.abs(vb - va);

    branches.push({
      id: s.id,
      type: s.type,
      value: s.value,
      unit: 'A',
      fromNode: fromNode.id,
      toNode: toNode.id,
      voltage: vDrop,
      signedCurrent: delivered,
      current: Math.abs(delivered),
      directionFromNode: isForward ? fromNode.id : toNode.id,
      directionToNode: isForward ? toNode.id : fromNode.id,
      directionFromPoint: isForward ? s.from : s.to,
      directionToPoint: isForward ? s.to : s.from,
      power: Math.abs((vb - va) * delivered),
    });
  }

  for (const r of resistors) {
    const fromNode = nodeOfPoint(r.from);
    const toNode = nodeOfPoint(r.to);
    const va = voltagesByIndex.get(fromNode.index);
    const vb = voltagesByIndex.get(toNode.index);
    const rawI = (va - vb) / r.value;
    const signedI = Math.abs(rawI) < 1e-12 ? 0 : rawI;
    const isForward = signedI >= 0;
    const vDrop = Math.abs(va - vb) < 1e-12 ? 0 : Math.abs(va - vb);

    branches.push({
      id: r.id,
      type: r.type,
      value: r.value,
      unit: 'Ω',
      fromNode: fromNode.id,
      toNode: toNode.id,
      voltage: vDrop,
      signedCurrent: signedI,
      current: Math.abs(signedI),
      directionFromNode: isForward ? fromNode.id : toNode.id,
      directionToNode: isForward ? toNode.id : fromNode.id,
      directionFromPoint: isForward ? r.from : r.to,
      directionToPoint: isForward ? r.to : r.from,
      power: Math.abs((va - vb) * signedI),
    });
  }

  // Compute KCL-exact current flow along every wire segment
  const wireFlows = computeWireFlows(components, nodes, branches, nodeMap);

  const resistorBranches = branches.filter((b) => b.type === 'resistor');

  // Format plain-text summary output
  const lines = [
    'NODAL ANALYSIS RESULTS',
    '----------------------',
    'Node Voltages:',
    ...nodes.map((n) => `  ${n.id.padEnd(5, ' ')} = ${formatVoltage(n.voltage)}`),
    ...(resistorBranches.length > 0
      ? [
          '',
          'Resistor Voltages:',
          ...resistorBranches.map(
            (b) =>
              `  ${b.id.padEnd(5, ' ')} (${b.directionFromNode} -> ${b.directionToNode}) = ${formatVoltage(b.voltage)}  [${b.value} ${b.unit}]`
          ),
        ]
      : []),
    '',
    'Branch Currents:',
    ...branches.map(
      (b) =>
        `  ${b.id.padEnd(5, ' ')} (${b.directionFromNode} -> ${b.directionToNode}) = ${formatCurrent(b.current)}  [${b.value} ${b.unit}]`
    ),
  ];

  return {
    ok: true,
    nodes,
    branches,
    wireFlows,
    nodeMap,
    summaryText: lines.join('\n'),
  };
}

export function computeWireFlows(components, nodes, branches, nodeMap) {
  const wireFlows = [];
  if (!components || !nodes || !branches || !nodeMap) return wireFlows;

  // Net external current injected INTO the wire graph at each grid point
  const netInjection = new Map();
  const addInj = (pt, delta) => {
    const k = pointKey(pt);
    netInjection.set(k, (netInjection.get(k) || 0) + delta);
  };

  for (const b of branches) {
    if (b.current < 1e-12) continue;
    addInj(b.directionFromPoint, -b.current);
    addInj(b.directionToPoint, b.current);
  }

  for (const node of nodes) {
    const edgeMap = new Map();
    const adj = new Map();

    for (const c of components) {
      if (c.type === 'switch' && c.closed !== false) {
        const firstNode = nodeMap[pointKey(c.from)];
        if (!firstNode || firstNode.id !== node.id) continue;
        const ka = pointKey(c.from);
        const kb = pointKey(c.to);
        if (ka === kb) continue;
        const eKey = `sw:${c.id}`;
        edgeMap.set(eKey, { a: c.from, b: c.to, ka, kb, switchId: c.id });
        if (!adj.has(ka)) adj.set(ka, []);
        if (!adj.has(kb)) adj.set(kb, []);
        adj.get(ka).push({ to: kb, eKey });
        adj.get(kb).push({ to: ka, eKey });
        continue;
      }
      if (c.type !== 'wire') continue;
      const pts = getSegmentPoints(c.from, c.to);
      if (pts.length < 2) continue;
      const firstNode = nodeMap[pointKey(pts[0])];
      if (!firstNode || firstNode.id !== node.id) continue;

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const ka = pointKey(a);
        const kb = pointKey(b);
        const eKey = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        if (!edgeMap.has(eKey)) {
          edgeMap.set(eKey, { a, b, ka, kb });
          if (!adj.has(ka)) adj.set(ka, []);
          if (!adj.has(kb)) adj.set(kb, []);
          adj.get(ka).push({ to: kb, eKey });
          adj.get(kb).push({ to: ka, eKey });
        }
      }
    }

    if (edgeMap.size === 0) continue;

    // Solve per connected wire/switch component inside this electrical node
    const visited = new Set();
    const unitFlows = [];

    for (const startVert of adj.keys()) {
      if (visited.has(startVert)) continue;
      const compVerts = [];
      const compEdgeKeys = new Set();
      const queue = [startVert];
      visited.add(startVert);

      while (queue.length > 0) {
        const curr = queue.shift();
        compVerts.push(curr);
        for (const nb of adj.get(curr) || []) {
          compEdgeKeys.add(nb.eKey);
          if (!visited.has(nb.to)) {
            visited.add(nb.to);
            queue.push(nb.to);
          }
        }
      }

      if (compVerts.length < 2) continue;

      const anchor = compVerts[0];
      const unknown = compVerts.slice(1);
      const idxMap = new Map();
      unknown.forEach((k, idx) => idxMap.set(k, idx));

      const dim = unknown.length;
      const L = Array.from({ length: dim }, () => new Array(dim).fill(0));
      const rhs = unknown.map((k) => netInjection.get(k) || 0);

      for (const eKey of compEdgeKeys) {
        const { ka, kb } = edgeMap.get(eKey);
        if (ka !== anchor) L[idxMap.get(ka)][idxMap.get(ka)] += 1;
        if (kb !== anchor) L[idxMap.get(kb)][idxMap.get(kb)] += 1;
        if (ka !== anchor && kb !== anchor) {
          const ia = idxMap.get(ka);
          const ib = idxMap.get(kb);
          L[ia][ib] -= 1;
          L[ib][ia] -= 1;
        }
      }

      const phi = solveLinearSystem(L, rhs);
      if (!phi) continue;

      for (const eKey of compEdgeKeys) {
        const edge = edgeMap.get(eKey);
        const { a, b, ka, kb, switchId } = edge;
        const pa = ka === anchor ? 0 : phi[idxMap.get(ka)];
        const pb = kb === anchor ? 0 : phi[idxMap.get(kb)];
        const currAB = pa - pb;
        if (Math.abs(currAB) < 1e-9) continue;

        const from = currAB >= 0 ? a : b;
        const to = currAB >= 0 ? b : a;
        if (switchId) {
          wireFlows.push({
            nodeId: node.id,
            directionFromPoint: from,
            directionToPoint: to,
            current: Math.abs(currAB),
            switchId,
          });
        } else {
          unitFlows.push({
            from,
            to,
            dx: to.x - from.x,
            dy: to.y - from.y,
            current: Math.abs(currAB),
          });
        }
      }
    }

    // Coalesce contiguous collinear unit flows with matching current & direction
    const byKey = new Map();
    for (let i = 0; i < unitFlows.length; i++) {
      const f = unitFlows[i];
      const fromK = pointKey(f.from);
      if (!byKey.has(fromK)) byKey.set(fromK, []);
      byKey.get(fromK).push(i);
    }

    // Count total active wire degree at each vertex so we don't merge across T-junctions
    const vertexFlowCount = new Map();
    for (const f of unitFlows) {
      const fk = pointKey(f.from);
      const tk = pointKey(f.to);
      vertexFlowCount.set(fk, (vertexFlowCount.get(fk) || 0) + 1);
      vertexFlowCount.set(tk, (vertexFlowCount.get(tk) || 0) + 1);
    }

    const used = new Array(unitFlows.length).fill(false);
    // Start chains from vertices that don't have a collinear incoming predecessor
    for (let i = 0; i < unitFlows.length; i++) {
      if (used[i]) continue;
      const startFlow = unitFlows[i];

      // Check if an unused collinear predecessor feeds into startFlow.from at a non-junction
      const hasCollinearPred = unitFlows.some((other, j) => {
        if (used[j] || j === i) return false;
        return (
          pointsEqual(other.to, startFlow.from) &&
          other.dx === startFlow.dx &&
          other.dy === startFlow.dy &&
          Math.abs(other.current - startFlow.current) < 1e-7 &&
          (vertexFlowCount.get(pointKey(startFlow.from)) || 0) === 2 &&
          Math.abs(netInjection.get(pointKey(startFlow.from)) || 0) < 1e-9
        );
      });
      if (hasCollinearPred) continue;

      used[i] = true;
      const chainFrom = startFlow.from;
      let chainTo = startFlow.to;
      const curMag = startFlow.current;

      while (true) {
        const joinKey = pointKey(chainTo);
        if (
          (vertexFlowCount.get(joinKey) || 0) !== 2 ||
          Math.abs(netInjection.get(joinKey) || 0) >= 1e-9
        ) {
          break;
        }
        const candidates = byKey.get(joinKey) || [];
        const nextIdx = candidates.find((idx) => {
          if (used[idx]) return false;
          const nf = unitFlows[idx];
          return (
            nf.dx === startFlow.dx &&
            nf.dy === startFlow.dy &&
            Math.abs(nf.current - curMag) < 1e-7
          );
        });
        if (nextIdx === undefined) break;
        used[nextIdx] = true;
        chainTo = unitFlows[nextIdx].to;
      }

      wireFlows.push({
        nodeId: node.id,
        directionFromPoint: chainFrom,
        directionToPoint: chainTo,
        current: curMag,
      });
    }

    // Fallback for any closed pure-wire loop where every vertex had a predecessor
    for (let i = 0; i < unitFlows.length; i++) {
      if (used[i]) continue;
      const f = unitFlows[i];
      used[i] = true;
      wireFlows.push({
        nodeId: node.id,
        directionFromPoint: f.from,
        directionToPoint: f.to,
        current: f.current,
      });
    }
  }

  return wireFlows;
}

export function isPointConnectedToCircuit(components, point) {
  if (!point || !components) return false;
  for (const c of components) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      if (pointsEqual(c.at, point)) return true;
    } else if (c.type === 'wire') {
      const segPts = getSegmentPoints(c.from, c.to);
      if (segPts.length === 0) {
        if (pointsEqual(c.from, point) || pointsEqual(c.to, point)) return true;
      } else if (segPts.some((p) => pointsEqual(p, point))) {
        return true;
      }
    } else if (pointsEqual(c.from, point) || pointsEqual(c.to, point)) {
      return true;
    }
  }
  return false;
}

export function inspectNodeAtPoint(components, point, cachedSolveResult = null) {
  if (!point) return { connected: false, solved: false, point: null };
  const connected = isPointConnectedToCircuit(components, point);
  if (!connected) {
    return { connected: false, solved: false, point };
  }

  const res =
    cachedSolveResult && cachedSolveResult.ok
      ? cachedSolveResult
      : solveCircuit(components);

  if (!res || !res.ok) {
    return {
      connected: true,
      solved: false,
      error: res ? res.error : 'Unable to solve circuit',
      point,
    };
  }

  const info = res.nodeMap[pointKey(point)];
  if (!info) {
    return { connected: false, solved: false, point };
  }

  return {
    connected: true,
    solved: true,
    nodeId: info.id,
    voltage: info.voltage,
    formattedVoltage: formatVoltage(info.voltage),
    point,
  };
}

export function inspectComponentElectrical(
  components,
  compId,
  cachedSolveResult = null
) {
  if (!components || !compId) {
    return { found: false, solved: false };
  }
  const comp = components.find((c) => c.id === compId);
  if (!comp) {
    return { found: false, solved: false };
  }

  const typeLabels = {
    resistor: 'Resistor',
    voltage_source: 'DC Voltage Source',
    current_source: 'DC Current Source',
    wire: 'Wire Conductor',
    switch: 'Switch',
    ground: 'Ground Reference',
    dmm: 'Digital Multimeter',
  };

  if (comp.type === 'dmm') {
    return {
      found: true,
      solved: true,
      id: comp.id,
      type: comp.type,
      label: typeLabels.dmm,
    };
  }

  const res =
    cachedSolveResult && cachedSolveResult.ok
      ? cachedSolveResult
      : solveCircuit(components);

  if (!res || !res.ok) {
    return {
      found: true,
      solved: false,
      id: comp.id,
      type: comp.type,
      label: typeLabels[comp.type] || comp.type,
      error: res ? res.error : 'Unable to solve circuit',
    };
  }

  if (comp.type === 'ground') {
    return {
      found: true,
      solved: true,
      id: comp.id,
      type: 'ground',
      label: typeLabels.ground,
      nodeId: 'GND',
      voltage: 0,
      formattedVoltage: formatVoltage(0),
      current: 0,
      formattedCurrent: formatCurrent(0),
      direction: '0 V Reference',
      valueText: '0.000 V',
    };
  }

  if (
    comp.type === 'resistor' ||
    comp.type === 'voltage_source' ||
    comp.type === 'current_source'
  ) {
    const branch = res.branches.find((b) => b.id === comp.id);
    const fromInfo = res.nodeMap[pointKey(comp.from)];
    const toInfo = res.nodeMap[pointKey(comp.to)];
    const va = fromInfo ? fromInfo.voltage : 0;
    const vb = toInfo ? toInfo.voltage : 0;
    const drop = Math.abs(va - vb) < 1e-9 ? 0 : Math.abs(va - vb);
    const current = branch ? branch.current : 0;
    const power = branch ? branch.power : 0;
    const fromNode = branch ? branch.fromNode : fromInfo?.id || '—';
    const toNode = branch ? branch.toNode : toInfo?.id || '—';
    const direction =
      current < 1e-9
        ? `${fromNode} ↔ ${toNode}`
        : `${branch.directionFromNode} → ${branch.directionToNode}`;
    const valueText =
      comp.type === 'current_source'
        ? formatCurrent(comp.value)
        : `${comp.value} ${comp.type === 'voltage_source' ? 'V' : 'Ω'}`;

    return {
      found: true,
      solved: true,
      id: comp.id,
      type: comp.type,
      label: typeLabels[comp.type],
      valueText,
      fromNode,
      toNode,
      voltage: drop,
      formattedVoltage: formatVoltage(drop),
      current,
      formattedCurrent: formatCurrent(current),
      power,
      formattedPower: formatPower(power),
      direction,
    };
  }

  if (comp.type === 'switch') {
    const isClosed = comp.closed !== false;
    const fromInfo = res.nodeMap[pointKey(comp.from)];
    const toInfo = res.nodeMap[pointKey(comp.to)];
    const va = fromInfo ? fromInfo.voltage : 0;
    const vb = toInfo ? toInfo.voltage : 0;
    const drop = Math.abs(va - vb) < 1e-9 ? 0 : Math.abs(va - vb);
    const wf = (res.wireFlows || []).find((w) => w.switchId === comp.id);
    const current = isClosed && wf ? wf.current : 0;
    return {
      found: true,
      solved: true,
      id: comp.id,
      type: 'switch',
      label: typeLabels.switch,
      closed: isClosed,
      valueText: isClosed ? 'ON (Closed)' : 'OFF (Open)',
      voltage: drop,
      formattedVoltage: formatVoltage(drop),
      current,
      formattedCurrent: formatCurrent(current),
      direction: isClosed
        ? `${fromInfo?.id || '—'} · Closed (ON)`
        : `${fromInfo?.id || '—'} ↔ ${toInfo?.id || '—'} · Open (OFF)`,
    };
  }

  // Wire conductor
  const nodeInfo =
    res.nodeMap[pointKey(comp.from)] || res.nodeMap[pointKey(comp.to)];
  const nodeVoltage = nodeInfo ? nodeInfo.voltage : 0;
  const nodeId = nodeInfo ? nodeInfo.id : '—';

  // Determine unambiguous series current when wire has no midpoint taps and at least one end
  // terminates solely into a single active branch.
  const segPts = getSegmentPoints(comp.from, comp.to);
  const nonGroundComps = components.filter(
    (c) => c.type !== 'ground' && c.type !== 'dmm' && c.id !== comp.id
  );
  const hasMidpointTap =
    segPts.length > 2 &&
    segPts.slice(1, -1).some((pt) =>
      nonGroundComps.some((other) => {
        if (other.type === 'wire') {
          return getSegmentPoints(other.from, other.to).some((p) =>
            pointsEqual(p, pt)
          );
        }
        return pointsEqual(other.from, pt) || pointsEqual(other.to, pt);
      })
    );

  let wireCurrent = null;
  let wireDirection = `${nodeId} (0 Ω)`;

  if (!hasMidpointTap) {
    for (const endPt of [comp.from, comp.to]) {
      const touchingOthers = nonGroundComps.filter((other) => {
        if (other.type === 'wire') {
          const pts = getSegmentPoints(other.from, other.to);
          return pts.some((p) => pointsEqual(p, endPt));
        }
        return pointsEqual(other.from, endPt) || pointsEqual(other.to, endPt);
      });
      if (touchingOthers.length === 1) {
        const onlyComp = touchingOthers[0];
        if (
          onlyComp.type === 'resistor' ||
          onlyComp.type === 'voltage_source' ||
          onlyComp.type === 'current_source'
        ) {
          const b = res.branches.find((br) => br.id === onlyComp.id);
          if (b) {
            wireCurrent = b.current;
            wireDirection = `${b.directionFromNode} → ${b.directionToNode}`;
            break;
          }
        }
      }
    }
  }

  return {
    found: true,
    solved: true,
    id: comp.id,
    type: 'wire',
    label: typeLabels.wire,
    nodeId,
    voltage: nodeVoltage,
    formattedVoltage: formatVoltage(nodeVoltage),
    current: wireCurrent,
    formattedCurrent:
      wireCurrent !== null ? formatCurrent(wireCurrent) : 'Multi-branch bus',
    direction: wireDirection,
    valueText: '0 Ω',
  };
}

export function translateComponent(comp, dx, dy) {
  if (!comp) return null;
  const stepX = Math.trunc(dx);
  const stepY = Math.trunc(dy);

  if (comp.type === 'ground' || comp.type === 'dmm') {
    return {
      ...comp,
      at: { x: comp.at.x + stepX, y: comp.at.y + stepY },
    };
  }

  return {
    ...comp,
    from: { x: comp.from.x + stepX, y: comp.from.y + stepY },
    to: { x: comp.to.x + stepX, y: comp.to.y + stepY },
  };
}

function buildPolylinePoints(waypoints) {
  const deduped = [];
  for (const wp of waypoints) {
    if (deduped.length === 0 || !pointsEqual(deduped[deduped.length - 1], wp)) {
      deduped.push({ x: wp.x, y: wp.y });
    }
  }
  const allPts = [];
  for (let i = 0; i < deduped.length - 1; i++) {
    const seg = getSegmentPoints(deduped[i], deduped[i + 1]);
    for (let j = 0; j < seg.length; j++) {
      if (i > 0 && j === 0) continue;
      allPts.push(seg[j]);
    }
  }
  return { waypoints: deduped, points: allPts };
}

function buildOtherNetUnionFind(others) {
  const ptKeys = new Set();
  const addPt = (pt) => {
    ptKeys.add(pointKey(pt));
  };
  for (const c of others) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      addPt(c.at);
    } else if (c.type === 'wire') {
      for (const p of getSegmentPoints(c.from, c.to)) addPt(p);
    } else {
      addPt(c.from);
      addPt(c.to);
    }
  }
  const uf = new UnionFind(ptKeys);
  const grounds = others.filter((c) => c.type === 'ground');
  for (const c of others) {
    if (c.type === 'wire') {
      const seg = getSegmentPoints(c.from, c.to);
      for (let i = 1; i < seg.length; i++) {
        uf.union(pointKey(seg[0]), pointKey(seg[i]));
      }
    } else if (c.type === 'switch' && c.closed !== false) {
      uf.union(pointKey(c.from), pointKey(c.to));
    }
  }
  if (grounds.length > 1) {
    const g0 = pointKey(grounds[0].at);
    for (let i = 1; i < grounds.length; i++) {
      uf.union(g0, pointKey(grounds[i].at));
    }
  }
  return { ptKeys, uf };
}

function collectForbiddenPoints(others, uf, allowedRoot, compBodyKeys, extraBlockedKeys = null) {
  const forbidden = new Set();
  for (const k of compBodyKeys) forbidden.add(k);
  if (extraBlockedKeys) {
    for (const k of extraBlockedKeys) forbidden.add(k);
  }
  for (const c of others) {
    if (c.type === 'dmm') continue;
    const pts =
      c.type === 'ground'
        ? [c.at]
        : c.type === 'wire'
          ? getSegmentPoints(c.from, c.to)
          : [c.from, c.to];
    for (const p of pts) {
      const k = pointKey(p);
      if (allowedRoot && uf.parent.has(k) && uf.find(k) === allowedRoot) {
        continue;
      }
      forbidden.add(k);
    }
  }
  return forbidden;
}

function findBridgeWaypoints(start, end, forbiddenSet) {
  if (pointsEqual(start, end)) return [];
  const startKey = pointKey(start);
  const endKey = pointKey(end);
  const isRouteClear = (wps) => {
    const poly = buildPolylinePoints(wps);
    for (const p of poly.points) {
      const k = pointKey(p);
      if (k !== startKey && k !== endKey && forbiddenSet.has(k)) {
        return false;
      }
    }
    return poly;
  };

  const candidates = [
    // Clean right-angle L-routes first
    [start, { x: start.x, y: end.y }, end],
    [start, { x: end.x, y: start.y }, end],
    // Direct straight line fallback
    [start, end],
  ];

  // U-shaped bypass offsets (prefer ±2..±3 first to clear component bodies and circles cleanly)
  const offsets = [2, -2, 3, -3, 1, -1, 4, -4, 5, -5, 6, -6];
  const isHoriz = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
  for (const off of offsets) {
    if (isHoriz) {
      candidates.push([start, { x: start.x, y: start.y + off }, { x: end.x, y: start.y + off }, end]);
      candidates.push([start, { x: start.x, y: end.y + off }, { x: end.x, y: end.y + off }, end]);
    } else {
      candidates.push([start, { x: start.x + off, y: start.y }, { x: start.x + off, y: end.y }, end]);
      candidates.push([start, { x: end.x + off, y: start.y }, { x: end.x + off, y: end.y }, end]);
    }
  }

  for (const wps of candidates) {
    const clear = isRouteClear(wps);
    if (clear) return clear;
  }
  return null;
}

/**
 * Rotates a component 90° clockwise around its midpoint while preserving
 * all existing electrical connections via collision-free bridge wires.
 */
export function rotateComponentKeepingConnections(components, compId) {
  if (!Array.isArray(components) || !compId) {
    return { ok: false, error: 'Select a component to rotate.', components };
  }
  const target = components.find((c) => c.id === compId);
  if (!target) {
    return { ok: false, error: 'Selected component was not found.', components };
  }
  if (target.type === 'dmm') {
    return { ok: false, error: 'Digital Multimeter stays upright.', components };
  }

  // Ground rotates visually around its anchored terminal node
  if (target.type === 'ground') {
    const nextRotation = ((target.rotation || 0) + 90) % 360;
    const rotated = { ...target, rotation: nextRotation };
    return {
      ok: true,
      rotated,
      components: components.map((c) => (c.id === compId ? rotated : c)),
    };
  }

  // Separate previous auto-generated bridge wires for this component
  const others = components.filter(
    (c) => c.id !== compId && c.autoRotateFor !== compId
  );

  // Use stored original anchors & rotation step so 4 presses return with zero rounding drift
  const anchorFrom = target.rotAnchors?.from
    ? { ...target.rotAnchors.from }
    : { ...target.from };
  const anchorTo = target.rotAnchors?.to
    ? { ...target.rotAnchors.to }
    : { ...target.to };
  const nextStep = ((target.rotStep || 0) + 1) % 4;

  const cx = (anchorFrom.x + anchorTo.x) / 2;
  const cy = (anchorFrom.y + anchorTo.y) / 2;
  const origDx = anchorTo.x - anchorFrom.x;
  const origDy = anchorTo.y - anchorFrom.y;

  let rdx = origDx;
  let rdy = origDy;
  if (nextStep === 1) {
    rdx = -origDy;
    rdy = origDx;
  } else if (nextStep === 2) {
    rdx = -origDx;
    rdy = -origDy;
  } else if (nextStep === 3) {
    rdx = origDy;
    rdy = -origDx;
  }

  const newFrom =
    nextStep === 0
      ? { ...anchorFrom }
      : {
          x: Math.round(cx - rdx / 2),
          y: Math.round(cy - rdy / 2),
        };
  const newTo =
    nextStep === 0
      ? { ...anchorTo }
      : { x: newFrom.x + rdx, y: newFrom.y + rdy };

  const rotatedBase = { ...target, from: newFrom, to: newTo };
  if (nextStep === 0) {
    delete rotatedBase.rotAnchors;
    delete rotatedBase.rotStep;
  } else {
    rotatedBase.rotAnchors = { from: anchorFrom, to: anchorTo };
    rotatedBase.rotStep = nextStep;
  }

  // If back at original orientation (0°), no bridge wires are needed
  if (nextStep === 0) {
    return {
      ok: true,
      rotated: rotatedBase,
      components: [...others, rotatedBase],
    };
  }

  const { ptKeys, uf } = buildOtherNetUnionFind(others);
  const fromAnchorKey = pointKey(anchorFrom);
  const toAnchorKey = pointKey(anchorTo);
  const connectFrom = isPointConnectedToCircuit(others, anchorFrom);
  const connectTo = isPointConnectedToCircuit(others, anchorTo);

  const fromRoot = connectFrom && ptKeys.has(fromAnchorKey) ? uf.find(fromAnchorKey) : null;
  const toRoot = connectTo && ptKeys.has(toAnchorKey) ? uf.find(toAnchorKey) : null;
  const sameNet = Boolean(fromRoot && toRoot && fromRoot === toRoot);

  // Build candidate placements for (newFrom, newTo):
  // 1. Exact midpoint rotation
  // 2. For 180° flip on long components (len >= 6), inward shrink keeps it on the original axis
  // 3. Perpendicular shifts preserve full component length (ideal for sources/switches & tight layouts)
  const placementCandidates = [{ from: newFrom, to: newTo }];
  const segLen = Math.hypot(rdx, rdy);
  const isAxisHoriz = Math.abs(rdx) >= Math.abs(rdy);

  if (nextStep === 2 && segLen >= 6 && (Math.abs(rdx) >= 6 || Math.abs(rdy) >= 6)) {
    const sx = Math.sign(rdx);
    const sy = Math.sign(rdy);
    placementCandidates.push({
      from: { x: newFrom.x + sx, y: newFrom.y + sy },
      to: { x: newTo.x - sx, y: newTo.y - sy },
    });
  }

  const shiftOffsets = [2, -2, 3, -3, 1, -1, 4, -4, 5, -5, 6, -6];
  for (const off of shiftOffsets) {
    const ox = isAxisHoriz ? 0 : off;
    const oy = isAxisHoriz ? off : 0;
    placementCandidates.push({
      from: { x: newFrom.x + ox, y: newFrom.y + oy },
      to: { x: newTo.x + ox, y: newTo.y + oy },
    });
  }

  const makeWiresFromPoly = (poly, role) => {
    const list = [];
    if (!poly || !poly.waypoints || poly.waypoints.length < 2) return list;
    for (let i = 0; i < poly.waypoints.length - 1; i++) {
      list.push({
        id: `W_${compId}_${role}${i + 1}`,
        type: 'wire',
        from: { ...poly.waypoints[i] },
        to: { ...poly.waypoints[i + 1] },
        autoRotateFor: compId,
        autoRotateRole: role,
      });
    }
    return list;
  };

  for (const cand of placementCandidates) {
    const cFrom = cand.from;
    const cTo = cand.to;
    if (pointsEqual(cFrom, cTo)) continue;

    const cFromKey = pointKey(cFrom);
    const cToKey = pointKey(cTo);

    // Ensure neither rotated terminal lands directly on a foreign electrical net
    if (connectFrom && !sameNet && ptKeys.has(cFromKey) && uf.find(cFromKey) !== fromRoot) {
      continue;
    }
    if (connectTo && !sameNet && ptKeys.has(cToKey) && uf.find(cToKey) !== toRoot) {
      continue;
    }

    // Protect the rotated component's body & endpoints against accidental shorts
    const bodyKeys = new Set(getSegmentPoints(cFrom, cTo).map((p) => pointKey(p)));
    const forbiddenFromBody = new Set(bodyKeys);
    forbiddenFromBody.delete(cFromKey);
    const forbiddenToBody = new Set(bodyKeys);
    forbiddenToBody.delete(cToKey);

    let fromPoly = null;
    if (connectFrom && !pointsEqual(anchorFrom, cFrom)) {
      const forbidden = collectForbiddenPoints(others, uf, fromRoot, forbiddenFromBody);
      if (!sameNet) forbidden.add(toAnchorKey);
      fromPoly = findBridgeWaypoints(anchorFrom, cFrom, forbidden);
      if (!fromPoly) continue;
    }

    let toPoly = null;
    if (connectTo && !pointsEqual(anchorTo, cTo)) {
      const fromUsed =
        !sameNet && fromPoly
          ? new Set(fromPoly.points.map((p) => pointKey(p)))
          : null;
      const forbidden = collectForbiddenPoints(
        others,
        uf,
        toRoot,
        forbiddenToBody,
        fromUsed
      );
      if (!sameNet) forbidden.add(fromAnchorKey);
      toPoly = findBridgeWaypoints(anchorTo, cTo, forbidden);
      if (!toPoly) continue;
    }

    const rotatedFinal = { ...rotatedBase, from: cFrom, to: cTo };
    const newBridges = [
      ...makeWiresFromPoly(fromPoly, 'F'),
      ...makeWiresFromPoly(toPoly, 'T'),
    ];
    return {
      ok: true,
      rotated: rotatedFinal,
      components: [...others, rotatedFinal, ...newBridges],
    };
  }

  return {
    ok: false,
    error: `Cannot rotate ${target.id} here without shorting another wire or component.`,
    components,
  };
}

export const CURRENT_DOT_SPACING = 32;

/**
 * Computes world-space dot speed (px/s) for animated current dots.
 * Scales monotonically with current magnitude so higher currents move
 * clearly faster (both across branches and in single-loop circuits),
 * while zero / sub-nanoamp currents stop completely.
 */
export function computeCurrentDotSpeed(amps) {
  if (!Number.isFinite(amps) || Math.abs(amps) < 1e-9) return 0;
  const mA = Math.abs(amps) * 1000;
  const speed = 4 + 8 * Math.pow(mA, 0.48);
  return Math.min(192, Math.max(10, speed));
}

/**
 * Computes animation duration (seconds) for one dot-spacing cycle so
 * dots travel at the exact same world speed (px/s) regardless of wire length.
 */
export function computeCurrentDotDuration(amps, spacing = CURRENT_DOT_SPACING) {
  const speed = computeCurrentDotSpeed(amps);
  if (speed <= 0 || !Number.isFinite(spacing) || spacing <= 0) return 0;
  return spacing / speed;
}

