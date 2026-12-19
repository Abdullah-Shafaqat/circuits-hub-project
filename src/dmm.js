import {
  getSegmentPoints,
  pointKey,
  pointsEqual,
  solveCircuit,
  solveLinearSystem,
} from './solver.js';

export const DMM_SETTLE_DURATION_MS = 1000;

export function formatSignedVoltage(v) {
  const clean = Math.abs(v) < 1e-9 ? 0 : v;
  const sign = clean > 0 ? '+' : clean < 0 ? '−' : '';
  return `${sign}${Math.abs(clean).toFixed(3)}`;
}

export function formatResistance(ohms) {
  const clean = Math.abs(ohms) < 1e-9 ? 0 : ohms;
  if (clean >= 1e6) {
    return { value: (clean / 1e6).toFixed(3), unit: 'MΩ' };
  }
  if (clean >= 1e3) {
    return { value: (clean / 1e3).toFixed(3), unit: 'kΩ' };
  }
  return { value: clean.toFixed(2), unit: 'Ω' };
}

export function formatSignedCurrent(amps) {
  const clean = Math.abs(amps) < 1e-9 ? 0 : amps;
  const sign = clean < 0 ? '−' : '';
  const abs = Math.abs(clean);
  if (abs > 0 && abs < 1) {
    return { value: `${sign}${(abs * 1000).toFixed(2)}`, unit: 'mA' };
  }
  return { value: `${sign}${abs.toFixed(4)}`, unit: 'A' };
}

/**
 * Computes equivalent resistance (Ohms) of the passive resistor/wire network
 * between posPoint and negPoint (DC voltage sources are treated as open).
 */
export function measureEquivalentResistance(components, posPoint, negPoint) {
  if (!posPoint && !negPoint) {
    return {
      ok: false,
      display: '—',
      unit: '',
      subtitle: 'Disconnected · Place Red or Black probe',
    };
  }
  if (!posPoint || !negPoint) {
    return {
      ok: false,
      display: '—',
      unit: '',
      subtitle: 'Place both Red (+) and Black (−) probes on circuit nodes',
    };
  }

  const resistors = components.filter((c) => c.type === 'resistor');
  for (const r of resistors) {
    if (!Number.isFinite(r.value) || r.value <= 0) {
      return {
        ok: false,
        display: 'ERR',
        unit: '',
        subtitle: `Invalid resistance on ${r.id}`,
      };
    }
  }

  // Collect all points touched by components
  const pointSet = new Set();
  const addPt = (pt) => pointSet.add(pointKey(pt));
  for (const c of components) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      addPt(c.at);
    } else if (c.type === 'wire') {
      const pts = getSegmentPoints(c.from, c.to);
      if (pts.length === 0) {
        addPt(c.from);
        addPt(c.to);
      } else {
        for (const p of pts) addPt(p);
      }
    } else {
      addPt(c.from);
      addPt(c.to);
    }
  }

  const posKey = pointKey(posPoint);
  const negKey = pointKey(negPoint);
  if (!pointSet.has(posKey) || !pointSet.has(negKey)) {
    return {
      ok: false,
      display: '—',
      unit: '',
      subtitle: 'Move both probes onto connected circuit nodes',
    };
  }

  // Union-Find across wires and shared ground references (voltage sources remain open)
  const parent = new Map();
  for (const k of pointSet) parent.set(k, k);
  const find = (k) => {
    let curr = k;
    while (parent.get(curr) !== curr) curr = parent.get(curr);
    let node = k;
    while (node !== curr) {
      const next = parent.get(node);
      parent.set(node, curr);
      node = next;
    }
    return curr;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const c of components) {
    if (c.type === 'wire') {
      const pts = getSegmentPoints(c.from, c.to);
      if (pts.length >= 2) {
        const first = pointKey(pts[0]);
        for (let i = 1; i < pts.length; i++) union(first, pointKey(pts[i]));
      }
    } else if (c.type === 'switch' && c.closed !== false) {
      union(pointKey(c.from), pointKey(c.to));
    }
  }

  const grounds = components.filter((c) => c.type === 'ground');
  if (grounds.length > 1) {
    const g0 = pointKey(grounds[0].at);
    for (let i = 1; i < grounds.length; i++) union(g0, pointKey(grounds[i].at));
  }

  const posRoot = find(posKey);
  const negRoot = find(negKey);

  if (posRoot === negRoot) {
    return {
      ok: true,
      ohms: 0,
      display: '0.00',
      unit: 'Ω',
      subtitle: `Short / same node (${posPoint.x},${posPoint.y}) ↔ (${negPoint.x},${negPoint.y})`,
    };
  }

  // Check resistor connectivity between posRoot and negRoot
  const adj = new Map();
  const ensureAdj = (r) => {
    if (!adj.has(r)) adj.set(r, new Set());
  };
  ensureAdj(posRoot);
  ensureAdj(negRoot);
  for (const r of resistors) {
    const ra = find(pointKey(r.from));
    const rb = find(pointKey(r.to));
    ensureAdj(ra);
    ensureAdj(rb);
    if (ra !== rb) {
      adj.get(ra).add(rb);
      adj.get(rb).add(ra);
    }
  }

  const reachable = new Set([negRoot]);
  const queue = [negRoot];
  while (queue.length > 0) {
    const curr = queue.shift();
    for (const next of adj.get(curr) || []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  if (!reachable.has(posRoot)) {
    return {
      ok: true,
      ohms: Infinity,
      display: 'OL',
      unit: '',
      subtitle: `Open circuit (${posPoint.x},${posPoint.y}) ↔ (${negPoint.x},${negPoint.y})`,
    };
  }

  // Build conductance matrix for reachable component with negRoot = 0 V reference
  const unknownRoots = Array.from(reachable).filter((r) => r !== negRoot);
  const rootToIdx = new Map();
  unknownRoots.forEach((r, idx) => rootToIdx.set(r, idx));

  const n = unknownRoots.length;
  const G = Array.from({ length: n }, () => new Array(n).fill(0));
  const z = new Array(n).fill(0);

  for (const r of resistors) {
    const ra = find(pointKey(r.from));
    const rb = find(pointKey(r.to));
    if (!reachable.has(ra) || !reachable.has(rb) || ra === rb) continue;
    const g = 1 / r.value;
    if (ra !== negRoot) G[rootToIdx.get(ra)][rootToIdx.get(ra)] += g;
    if (rb !== negRoot) G[rootToIdx.get(rb)][rootToIdx.get(rb)] += g;
    if (ra !== negRoot && rb !== negRoot) {
      const ia = rootToIdx.get(ra);
      const ib = rootToIdx.get(rb);
      G[ia][ib] -= g;
      G[ib][ia] -= g;
    }
  }

  // Inject 1 A test current into posRoot
  const posIdx = rootToIdx.get(posRoot);
  z[posIdx] = 1;

  const voltages = solveLinearSystem(G, z);
  if (!voltages) {
    return {
      ok: true,
      ohms: Infinity,
      display: 'OL',
      unit: '',
      subtitle: 'Open circuit between probes',
    };
  }

  const req = voltages[posIdx];
  const formatted = formatResistance(req);
  return {
    ok: true,
    ohms: req,
    display: formatted.value,
    unit: formatted.unit,
    subtitle: `Req (${posPoint.x},${posPoint.y}) ↔ (${negPoint.x},${negPoint.y})`,
  };
}

/**
 * Evaluates the Digital Multimeter measurement for the given circuit and DMM state.
 */
export function measureMultimeter(components, dmmState, options = {}) {
  const { mode, posPoint, negPoint, branchId } = dmmState;
  const { requireRunning = false, isRunning = true } = options;

  if (requireRunning && !isRunning) {
    const hasAnyTarget = Boolean(posPoint || negPoint || branchId);
    const restingUnits = { voltage: 'V', resistance: 'Ω', current: 'A' };
    if (!hasAnyTarget) {
      return {
        ok: false,
        idle: true,
        standby: true,
        display: '---',
        unit: restingUnits[mode] || '',
        subtitle: 'Drag probes to circuit & press Run',
      };
    }
    return {
      ok: false,
      standby: true,
      display: '---',
      unit: restingUnits[mode] || '',
      subtitle: 'Circuit stopped · Press Run to measure',
    };
  }

  if (mode === 'resistance') {
    return measureEquivalentResistance(components, posPoint, negPoint);
  }

  const solved = solveCircuit(components);
  if (!solved.ok) {
    return {
      ok: false,
      display: 'ERR',
      unit: '',
      subtitle: solved.error,
    };
  }

  if (mode === 'voltage') {
    if (!posPoint && !negPoint) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Disconnected · Place Red or Black probe',
      };
    }
    if (!posPoint || !negPoint) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Place both Red (+) and Black (−) probes on circuit nodes',
      };
    }

    const posNode = solved.nodeMap[pointKey(posPoint)];
    const negNode = solved.nodeMap[pointKey(negPoint)];
    if (!posNode || !negNode) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Move both probes onto connected circuit nodes',
      };
    }

    const diff = posNode.voltage - negNode.voltage;
    return {
      ok: true,
      volts: Math.abs(diff) < 1e-9 ? 0 : diff,
      display: formatSignedVoltage(diff),
      unit: 'V',
      subtitle: `${posNode.id} (${posPoint.x},${posPoint.y}) − ${negNode.id} (${negPoint.x},${negPoint.y})`,
      posNodeId: posNode.id,
      negNodeId: negNode.id,
    };
  }

  if (mode === 'current') {
    if (branchId) {
      if (solved.branches.length === 0) {
        return {
          ok: false,
          display: '—',
          unit: '',
          subtitle: 'No branches available to measure',
        };
      }

      const branch = solved.branches.find((b) => b.id === branchId);
      if (!branch) {
        return {
          ok: false,
          display: '—',
          unit: '',
          subtitle: 'Disconnected · Pick or select a branch',
        };
      }
      const formatted = formatSignedCurrent(branch.current);

      return {
        ok: true,
        amps: branch.current,
        signedAmps: branch.current,
        branchId: branch.id,
        display: formatted.value,
        unit: formatted.unit,
        subtitle: `${branch.id} · ${branch.directionFromNode} → ${branch.directionToNode}`,
      };
    }

    if (!posPoint && !negPoint) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Disconnected · Drag probes onto a branch or wire',
      };
    }

    if (!posPoint || !negPoint) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Attach both Red (+) and Black (−) probes across a component',
      };
    }

    const posNode = solved.nodeMap[pointKey(posPoint)];
    const negNode = solved.nodeMap[pointKey(negPoint)];
    if (!posNode || !negNode) {
      return {
        ok: false,
        display: '—',
        unit: '',
        subtitle: 'Move both probes onto connected circuit nodes',
      };
    }

    if (pointsEqual(posPoint, negPoint)) {
      return {
        ok: true,
        amps: 0,
        signedAmps: 0,
        display: '0.0000',
        unit: 'A',
        subtitle: `Same point (${posPoint.x},${posPoint.y}) · Attach across a component`,
      };
    }

    // 1. Exact terminal coordinate match to a resistor, voltage source, or current source
    const exactCompMatch = components.filter(
      (c) =>
        (c.type === 'resistor' ||
          c.type === 'voltage_source' ||
          c.type === 'current_source') &&
        ((pointsEqual(c.from, posPoint) && pointsEqual(c.to, negPoint)) ||
          (pointsEqual(c.from, negPoint) && pointsEqual(c.to, posPoint)))
    );

    const resolveBranchResult = (b) => {
      const forwardByNode =
        posNode.id === b.directionFromNode && negNode.id === b.directionToNode;
      const forwardByPoint =
        pointsEqual(posPoint, b.directionFromPoint) &&
        pointsEqual(negPoint, b.directionToPoint);
      const sign = forwardByNode || forwardByPoint ? 1 : -1;
      const signed = Math.abs(b.current) < 1e-9 ? 0 : sign * b.current;
      const formatted = formatSignedCurrent(signed);
      return {
        ok: true,
        amps: b.current,
        signedAmps: signed,
        branchId: b.id,
        display: formatted.value,
        unit: formatted.unit,
        subtitle: `${b.id} · ${b.directionFromNode} → ${b.directionToNode}`,
      };
    };

    if (exactCompMatch.length === 1) {
      const b = solved.branches.find((br) => br.id === exactCompMatch[0].id);
      if (b) return resolveBranchResult(b);
    }

    // 2. Wire segment match when both probes lie along the same electrical node
    if (posNode.id === negNode.id) {
      const sameNodeFlows = (solved.wireFlows || []).filter(
        (wf) => wf.nodeId === posNode.id
      );
      const isCollinearBetween = (a, b, p) => {
        const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        if (cross !== 0) return false;
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y, b.y);
        return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
      };
      const matchingFlow = sameNodeFlows.find(
        (wf) =>
          isCollinearBetween(wf.directionFromPoint, wf.directionToPoint, posPoint) &&
          isCollinearBetween(wf.directionFromPoint, wf.directionToPoint, negPoint)
      );
      if (matchingFlow) {
        const vx = matchingFlow.directionToPoint.x - matchingFlow.directionFromPoint.x;
        const vy = matchingFlow.directionToPoint.y - matchingFlow.directionFromPoint.y;
        const px = negPoint.x - posPoint.x;
        const py = negPoint.y - posPoint.y;
        const sign = vx * px + vy * py >= 0 ? 1 : -1;
        const signed = Math.abs(matchingFlow.current) < 1e-9 ? 0 : sign * matchingFlow.current;
        const formatted = formatSignedCurrent(signed);
        const targetLabel = matchingFlow.switchId || `Wire ${posNode.id}`;
        return {
          ok: true,
          amps: matchingFlow.current,
          signedAmps: signed,
          display: formatted.value,
          unit: formatted.unit,
          subtitle: `${targetLabel} (${posPoint.x},${posPoint.y}) → (${negPoint.x},${negPoint.y})`,
        };
      }
      return {
        ok: true,
        amps: 0,
        signedAmps: 0,
        display: '0.0000',
        unit: 'A',
        subtitle: `Same node ${posNode.id} · 0 A drop`,
      };
    }

    // 2b. Open switch between probes carries 0 A
    const openSwitchMatch = components.find(
      (c) =>
        c.type === 'switch' &&
        c.closed === false &&
        ((pointsEqual(c.from, posPoint) && pointsEqual(c.to, negPoint)) ||
          (pointsEqual(c.from, negPoint) && pointsEqual(c.to, posPoint)))
    );
    if (openSwitchMatch) {
      return {
        ok: true,
        amps: 0,
        signedAmps: 0,
        display: '0.0000',
        unit: 'A',
        subtitle: `${openSwitchMatch.id} · Open (OFF)`,
      };
    }

    // 3. Unique active branch connecting posNode and negNode
    const nodeBranchMatches = solved.branches.filter(
      (b) =>
        (b.fromNode === posNode.id && b.toNode === negNode.id) ||
        (b.fromNode === negNode.id && b.toNode === posNode.id)
    );
    if (nodeBranchMatches.length === 1) {
      return resolveBranchResult(nodeBranchMatches[0]);
    }
    if (nodeBranchMatches.length > 1) {
      return {
        ok: false,
        display: 'ERR',
        unit: '',
        subtitle: 'Parallel branches · Drop probe directly on one resistor',
      };
    }

    return {
      ok: false,
      display: 'ERR',
      unit: '',
      subtitle: 'Place Red & Black across a single component or wire',
    };
  }

  return {
    ok: false,
    display: '—',
    unit: '',
    subtitle: 'Unsupported mode',
  };
}

/**
 * Picks sensible default probe locations for a circuit.
 */
export function pickDefaultDmmTargets(components) {
  const ground = components.find((c) => c.type === 'ground');
  const firstBranch =
    components.find((c) => c.type === 'resistor') ||
    components.find((c) => c.type === 'voltage_source') ||
    components.find((c) => c.type === 'current_source');
  const firstSource =
    components.find((c) => c.type === 'voltage_source') ||
    components.find((c) => c.type === 'current_source');

  let posPoint = null;
  let negPoint = ground ? { ...ground.at } : null;

  if (firstSource) {
    posPoint = { ...firstSource.to };
    if (!negPoint) negPoint = { ...firstSource.from };
  } else if (firstBranch) {
    posPoint = { ...firstBranch.from };
    if (!negPoint) negPoint = { ...firstBranch.to };
  }

  // If starter series circuit has R2 top at (6,2), probe N2 (5 V) if available
  const r2 = components.find((c) => c.id === 'R2');
  if (r2 && firstSource && !pointsEqual(r2.from, firstSource.to)) {
    posPoint = { ...r2.from };
  }

  return {
    posPoint,
    negPoint,
    branchId: firstBranch ? firstBranch.id : null,
  };
}

/**
 * Produces realistic decaying probe/meter settling fluctuation for 0 <= progress < 1,
 * locking to the exact measurement once progress >= 1.
 */
export function formatDmmSettlingMeasurement(measurement, progress, tick = 0) {
  if (!measurement || !measurement.ok) return measurement;
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 1));
  if (p >= 1) {
    return measurement;
  }

  const envelope = Math.pow(1 - p, 1.35);
  const wave = Math.sin(tick * 2.15 + p * 14.0) * 0.65 + Math.cos(tick * 3.7) * 0.35;

  if (typeof measurement.volts === 'number') {
    const amp = Math.max(0.018, Math.abs(measurement.volts) * 0.045);
    const sample = measurement.volts + amp * envelope * wave;
    return {
      ...measurement,
      settling: true,
      display: formatSignedVoltage(sample),
      unit: 'V',
      subtitle: `${measurement.subtitle} · Settling…`,
    };
  }

  if (typeof measurement.signedAmps === 'number' || typeof measurement.amps === 'number') {
    const base =
      typeof measurement.signedAmps === 'number'
        ? measurement.signedAmps
        : measurement.amps;
    const amp = Math.max(0.0004, Math.abs(base) * 0.055);
    const sample = base + amp * envelope * wave;
    const formatted = formatSignedCurrent(sample);
    return {
      ...measurement,
      settling: true,
      display: formatted.value,
      unit: formatted.unit,
      subtitle: `${measurement.subtitle} · Settling…`,
    };
  }

  if (typeof measurement.ohms === 'number') {
    if (!Number.isFinite(measurement.ohms)) {
      if (p < 0.4) {
        const transient = formatResistance(850000 + Math.abs(wave) * 420000);
        return {
          ...measurement,
          settling: true,
          display: transient.value,
          unit: transient.unit,
          subtitle: `${measurement.subtitle} · Settling…`,
        };
      }
      return {
        ...measurement,
        settling: true,
        subtitle: `${measurement.subtitle} · Settling…`,
      };
    }

    const baseOhms = measurement.ohms;
    const amp = baseOhms === 0 ? 0.04 : Math.max(0.05, baseOhms * 0.05);
    const sample = Math.max(0, baseOhms + amp * envelope * wave);
    const formatted = formatResistance(sample);
    return {
      ...measurement,
      settling: true,
      display: formatted.value,
      unit: formatted.unit,
      subtitle: `${measurement.subtitle} · Settling…`,
    };
  }

  return measurement;
}

