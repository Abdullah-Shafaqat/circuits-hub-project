(() => {
  // src/solver.js
  function pointKey(p) {
    return `${p.x},${p.y}`;
  }
  function pointsEqual(a, b) {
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
  function getSegmentPoints(from, to) {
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
  function createStarterCircuit() {
    return [
      {
        id: "V1",
        type: "voltage_source",
        from: { x: 10, y: 12 },
        // '-' terminal
        to: { x: 10, y: 8 },
        // '+' terminal
        value: 12
      },
      {
        id: "W1",
        type: "wire",
        from: { x: 10, y: 8 },
        to: { x: 12, y: 8 }
      },
      {
        id: "R1",
        type: "resistor",
        from: { x: 12, y: 8 },
        to: { x: 18, y: 8 },
        value: 1e3
      },
      {
        id: "W2",
        type: "wire",
        from: { x: 18, y: 8 },
        to: { x: 20, y: 8 }
      },
      {
        id: "R2",
        type: "resistor",
        from: { x: 20, y: 8 },
        to: { x: 20, y: 12 },
        value: 1e3
      },
      {
        id: "W3",
        type: "wire",
        from: { x: 20, y: 12 },
        to: { x: 10, y: 12 }
      },
      {
        id: "G1",
        type: "ground",
        at: { x: 14, y: 12 }
      }
    ];
  }
  var UnionFind = class {
    constructor(keys) {
      this.parent = /* @__PURE__ */ new Map();
      for (const k of keys) {
        this.parent.set(k, k);
      }
    }
    find(k) {
      let curr = k;
      while (this.parent.get(curr) !== curr) {
        curr = this.parent.get(curr);
      }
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
  };
  function solveLinearSystem(matrix, rhs) {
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
  function formatVoltage(v) {
    const clean = Math.abs(v) < 1e-9 ? 0 : v;
    return `${clean.toFixed(3)} V`;
  }
  function formatCurrent(amps) {
    const clean = Math.abs(amps) < 1e-9 ? 0 : amps;
    if (Math.abs(clean) > 0 && Math.abs(clean) < 1) {
      return `${(clean * 1e3).toFixed(2)} mA`;
    }
    return `${clean.toFixed(4)} A`;
  }
  function formatPower(watts) {
    const clean = Math.abs(watts) < 1e-9 ? 0 : watts;
    if (Math.abs(clean) > 0 && Math.abs(clean) < 1) {
      return `${(clean * 1e3).toFixed(2)} mW`;
    }
    return `${clean.toFixed(3)} W`;
  }
  function solveCircuit(components) {
    if (!components || components.length === 0) {
      return {
        ok: false,
        error: "The grid is empty. Place a DC voltage source, resistors, wires, and a Ground."
      };
    }
    const activeBranches = components.filter(
      (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source"
    );
    if (activeBranches.length === 0) {
      return {
        ok: false,
        error: "Add at least one DC source (voltage or current) and resistor to solve the circuit."
      };
    }
    const grounds = components.filter((c) => c.type === "ground");
    if (grounds.length === 0) {
      return {
        ok: false,
        error: "Missing Ground reference. Place a Ground (GND) symbol on a circuit node."
      };
    }
    for (const c of activeBranches) {
      if (!Number.isFinite(c.value)) {
        return { ok: false, error: `${c.id} has an invalid numeric value.` };
      }
      if (c.type === "resistor" && c.value <= 0) {
        return {
          ok: false,
          error: `Resistor ${c.id} must have resistance greater than 0 \u03A9.`
        };
      }
    }
    const pointMap = /* @__PURE__ */ new Map();
    const addPoint = (pt) => {
      const key = pointKey(pt);
      if (!pointMap.has(key)) {
        pointMap.set(key, { x: pt.x, y: pt.y });
      }
      return key;
    };
    for (const c of components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        addPoint(c.at);
      } else if (c.type === "wire") {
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
    const switches = components.filter((c) => c.type === "switch");
    const uf = new UnionFind(pointMap.keys());
    for (const c of components) {
      if (c.type === "wire") {
        const segPts = getSegmentPoints(c.from, c.to);
        if (segPts.length >= 2) {
          const firstKey = pointKey(segPts[0]);
          for (let i = 1; i < segPts.length; i++) {
            uf.union(firstKey, pointKey(segPts[i]));
          }
        }
      } else if (c.type === "switch" && c.closed !== false) {
        uf.union(pointKey(c.from), pointKey(c.to));
      }
    }
    const groundAnchorKey = pointKey(grounds[0].at);
    for (let i = 1; i < grounds.length; i++) {
      uf.union(groundAnchorKey, pointKey(grounds[i].at));
    }
    const groundRoot = uf.find(groundAnchorKey);
    const rootGroups = /* @__PURE__ */ new Map();
    for (const [k, pt] of pointMap.entries()) {
      const root = uf.find(k);
      if (!rootGroups.has(root)) {
        rootGroups.set(root, []);
      }
      rootGroups.get(root).push(pt);
    }
    for (const pts of rootGroups.values()) {
      pts.sort((a, b) => a.y !== b.y ? a.y - b.y : a.x - b.x);
    }
    const nonGroundRoots = Array.from(rootGroups.keys()).filter((root) => root !== groundRoot).sort((ra, rb) => {
      const pa = rootGroups.get(ra)[0];
      const pb = rootGroups.get(rb)[0];
      return pa.y !== pb.y ? pa.y - pb.y : pa.x - pb.x;
    });
    const rootToIndex = /* @__PURE__ */ new Map();
    const rootToId = /* @__PURE__ */ new Map();
    rootToIndex.set(groundRoot, 0);
    rootToId.set(groundRoot, "GND");
    nonGroundRoots.forEach((root, idx) => {
      rootToIndex.set(root, idx + 1);
      rootToId.set(root, `N${idx + 1}`);
    });
    const nodeOfPoint = (pt) => {
      const root = uf.find(pointKey(pt));
      return {
        index: rootToIndex.get(root),
        id: rootToId.get(root)
      };
    };
    const adj = /* @__PURE__ */ new Map();
    for (let i = 0; i <= nonGroundRoots.length; i++) {
      adj.set(i, /* @__PURE__ */ new Set());
    }
    for (const c of activeBranches) {
      const na = nodeOfPoint(c.from).index;
      const nb = nodeOfPoint(c.to).index;
      adj.get(na).add(nb);
      adj.get(nb).add(na);
    }
    const visited = /* @__PURE__ */ new Set([0]);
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
          if (c.type === "wire") {
            const segPts = getSegmentPoints(c.from, c.to);
            if (segPts.length >= 2) {
              const firstKey = pointKey(segPts[0]);
              for (let i = 1; i < segPts.length; i++) {
                ufAll.union(firstKey, pointKey(segPts[i]));
              }
            }
          } else if (c.type === "switch") {
            ufAll.union(pointKey(c.from), pointKey(c.to));
          }
        }
        for (let i = 1; i < grounds.length; i++) {
          ufAll.union(groundAnchorKey, pointKey(grounds[i].at));
        }
        const groundAllRoot = ufAll.find(groundAnchorKey);
        const allAdj = /* @__PURE__ */ new Map();
        const ensureAllAdj = (r) => {
          if (!allAdj.has(r)) allAdj.set(r, /* @__PURE__ */ new Set());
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
        const visitedAll = /* @__PURE__ */ new Set([groundAllRoot]);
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
              error: `Component ${c.id} is disconnected from Ground. Connect all branches into a complete loop with GND.`
            };
          }
        }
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
          error: `Component ${c.id} is disconnected from Ground. Connect all branches into a complete loop with GND.`
        };
      }
    }
    const resistors = components.filter((c) => c.type === "resistor");
    const sources = components.filter((c) => c.type === "voltage_source");
    const currentSources = components.filter((c) => c.type === "current_source");
    for (const s of sources) {
      const nn = nodeOfPoint(s.from).index;
      const np = nodeOfPoint(s.to).index;
      if (nn === np) {
        return {
          ok: false,
          error: `Short circuit detected across ${s.id}: both terminals lie on the same node (${rootToId.get(uf.find(pointKey(s.from)))}).`
        };
      }
    }
    const N = nonGroundRoots.length;
    const M = sources.length;
    const dim = N + M;
    const A = Array.from({ length: dim }, () => new Array(dim).fill(0));
    const z = new Array(dim).fill(0);
    for (const anchorIdx of floatingIslandAnchors) {
      if (anchorIdx > 0) {
        A[anchorIdx - 1][anchorIdx - 1] += 1e-9;
      }
    }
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
        error: "Singular circuit matrix: check for conflicting parallel voltage sources, open-circuited or conflicting series current sources, or shorted loops."
      };
    }
    const voltagesByIndex = /* @__PURE__ */ new Map();
    voltagesByIndex.set(0, 0);
    for (let i = 0; i < N; i++) {
      const val = Math.abs(solution[i]) < 1e-12 ? 0 : solution[i];
      voltagesByIndex.set(i + 1, val);
    }
    const chooseLabelPoint = (pts, isGround) => {
      if (isGround) return grounds[0].at;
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
        id: "GND",
        index: 0,
        voltage: 0,
        points: rootGroups.get(groundRoot),
        labelPoint: chooseLabelPoint(rootGroups.get(groundRoot), true)
      },
      ...nonGroundRoots.map((root, idx) => {
        const nodeIdx = idx + 1;
        const pts = rootGroups.get(root);
        return {
          id: `N${nodeIdx}`,
          index: nodeIdx,
          voltage: voltagesByIndex.get(nodeIdx),
          points: pts,
          labelPoint: chooseLabelPoint(pts, false)
        };
      })
    ];
    const nodeMap = {};
    for (const node of nodes) {
      for (const pt of node.points) {
        nodeMap[pointKey(pt)] = { id: node.id, voltage: node.voltage };
      }
    }
    const branches = [];
    sources.forEach((s, k) => {
      const fromNode = nodeOfPoint(s.from);
      const toNode = nodeOfPoint(s.to);
      const rawDelivered = -solution[N + k];
      const delivered = Math.abs(rawDelivered) < 1e-12 ? 0 : rawDelivered;
      const isForward = delivered >= 0;
      const vDrop = Math.abs(s.value) < 1e-12 ? 0 : Math.abs(s.value);
      branches.push({
        id: s.id,
        type: s.type,
        value: s.value,
        unit: "V",
        fromNode: fromNode.id,
        toNode: toNode.id,
        voltage: vDrop,
        signedCurrent: delivered,
        current: Math.abs(delivered),
        directionFromNode: isForward ? fromNode.id : toNode.id,
        directionToNode: isForward ? toNode.id : fromNode.id,
        directionFromPoint: isForward ? s.from : s.to,
        directionToPoint: isForward ? s.to : s.from,
        power: Math.abs(s.value * delivered)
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
        unit: "A",
        fromNode: fromNode.id,
        toNode: toNode.id,
        voltage: vDrop,
        signedCurrent: delivered,
        current: Math.abs(delivered),
        directionFromNode: isForward ? fromNode.id : toNode.id,
        directionToNode: isForward ? toNode.id : fromNode.id,
        directionFromPoint: isForward ? s.from : s.to,
        directionToPoint: isForward ? s.to : s.from,
        power: Math.abs((vb - va) * delivered)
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
        unit: "\u03A9",
        fromNode: fromNode.id,
        toNode: toNode.id,
        voltage: vDrop,
        signedCurrent: signedI,
        current: Math.abs(signedI),
        directionFromNode: isForward ? fromNode.id : toNode.id,
        directionToNode: isForward ? toNode.id : fromNode.id,
        directionFromPoint: isForward ? r.from : r.to,
        directionToPoint: isForward ? r.to : r.from,
        power: Math.abs((va - vb) * signedI)
      });
    }
    const wireFlows = computeWireFlows(components, nodes, branches, nodeMap);
    const resistorBranches = branches.filter((b) => b.type === "resistor");
    const lines = [
      "NODAL ANALYSIS RESULTS",
      "----------------------",
      "Node Voltages:",
      ...nodes.map((n) => `  ${n.id.padEnd(5, " ")} = ${formatVoltage(n.voltage)}`),
      ...resistorBranches.length > 0 ? [
        "",
        "Resistor Voltages:",
        ...resistorBranches.map(
          (b) => `  ${b.id.padEnd(5, " ")} (${b.directionFromNode} -> ${b.directionToNode}) = ${formatVoltage(b.voltage)}  [${b.value} ${b.unit}]`
        )
      ] : [],
      "",
      "Branch Currents:",
      ...branches.map(
        (b) => `  ${b.id.padEnd(5, " ")} (${b.directionFromNode} -> ${b.directionToNode}) = ${formatCurrent(b.current)}  [${b.value} ${b.unit}]`
      )
    ];
    return {
      ok: true,
      nodes,
      branches,
      wireFlows,
      nodeMap,
      summaryText: lines.join("\n")
    };
  }
  function computeWireFlows(components, nodes, branches, nodeMap) {
    const wireFlows = [];
    if (!components || !nodes || !branches || !nodeMap) return wireFlows;
    const netInjection = /* @__PURE__ */ new Map();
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
      const edgeMap = /* @__PURE__ */ new Map();
      const adj = /* @__PURE__ */ new Map();
      for (const c of components) {
        if (c.type === "switch" && c.closed !== false) {
          const firstNode2 = nodeMap[pointKey(c.from)];
          if (!firstNode2 || firstNode2.id !== node.id) continue;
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
        if (c.type !== "wire") continue;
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
      const visited = /* @__PURE__ */ new Set();
      const unitFlows = [];
      for (const startVert of adj.keys()) {
        if (visited.has(startVert)) continue;
        const compVerts = [];
        const compEdgeKeys = /* @__PURE__ */ new Set();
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
        const idxMap = /* @__PURE__ */ new Map();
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
              switchId
            });
          } else {
            unitFlows.push({
              from,
              to,
              dx: to.x - from.x,
              dy: to.y - from.y,
              current: Math.abs(currAB)
            });
          }
        }
      }
      const byKey = /* @__PURE__ */ new Map();
      for (let i = 0; i < unitFlows.length; i++) {
        const f = unitFlows[i];
        const fromK = pointKey(f.from);
        if (!byKey.has(fromK)) byKey.set(fromK, []);
        byKey.get(fromK).push(i);
      }
      const vertexFlowCount = /* @__PURE__ */ new Map();
      for (const f of unitFlows) {
        const fk = pointKey(f.from);
        const tk = pointKey(f.to);
        vertexFlowCount.set(fk, (vertexFlowCount.get(fk) || 0) + 1);
        vertexFlowCount.set(tk, (vertexFlowCount.get(tk) || 0) + 1);
      }
      const used = new Array(unitFlows.length).fill(false);
      for (let i = 0; i < unitFlows.length; i++) {
        if (used[i]) continue;
        const startFlow = unitFlows[i];
        const hasCollinearPred = unitFlows.some((other, j) => {
          if (used[j] || j === i) return false;
          return pointsEqual(other.to, startFlow.from) && other.dx === startFlow.dx && other.dy === startFlow.dy && Math.abs(other.current - startFlow.current) < 1e-7 && (vertexFlowCount.get(pointKey(startFlow.from)) || 0) === 2 && Math.abs(netInjection.get(pointKey(startFlow.from)) || 0) < 1e-9;
        });
        if (hasCollinearPred) continue;
        used[i] = true;
        const chainFrom = startFlow.from;
        let chainTo = startFlow.to;
        const curMag = startFlow.current;
        while (true) {
          const joinKey = pointKey(chainTo);
          if ((vertexFlowCount.get(joinKey) || 0) !== 2 || Math.abs(netInjection.get(joinKey) || 0) >= 1e-9) {
            break;
          }
          const candidates = byKey.get(joinKey) || [];
          const nextIdx = candidates.find((idx) => {
            if (used[idx]) return false;
            const nf = unitFlows[idx];
            return nf.dx === startFlow.dx && nf.dy === startFlow.dy && Math.abs(nf.current - curMag) < 1e-7;
          });
          if (nextIdx === void 0) break;
          used[nextIdx] = true;
          chainTo = unitFlows[nextIdx].to;
        }
        wireFlows.push({
          nodeId: node.id,
          directionFromPoint: chainFrom,
          directionToPoint: chainTo,
          current: curMag
        });
      }
      for (let i = 0; i < unitFlows.length; i++) {
        if (used[i]) continue;
        const f = unitFlows[i];
        used[i] = true;
        wireFlows.push({
          nodeId: node.id,
          directionFromPoint: f.from,
          directionToPoint: f.to,
          current: f.current
        });
      }
    }
    return wireFlows;
  }
  function isPointConnectedToCircuit(components, point) {
    if (!point || !components) return false;
    for (const c of components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        if (pointsEqual(c.at, point)) return true;
      } else if (c.type === "wire") {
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
  function inspectNodeAtPoint(components, point, cachedSolveResult = null) {
    if (!point) return { connected: false, solved: false, point: null };
    const connected = isPointConnectedToCircuit(components, point);
    if (!connected) {
      return { connected: false, solved: false, point };
    }
    const res = cachedSolveResult && cachedSolveResult.ok ? cachedSolveResult : solveCircuit(components);
    if (!res || !res.ok) {
      return {
        connected: true,
        solved: false,
        error: res ? res.error : "Unable to solve circuit",
        point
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
      point
    };
  }
  function inspectComponentElectrical(components, compId, cachedSolveResult = null) {
    if (!components || !compId) {
      return { found: false, solved: false };
    }
    const comp = components.find((c) => c.id === compId);
    if (!comp) {
      return { found: false, solved: false };
    }
    const typeLabels = {
      resistor: "Resistor",
      voltage_source: "DC Voltage Source",
      current_source: "DC Current Source",
      wire: "Wire Conductor",
      switch: "Switch",
      ground: "Ground Reference",
      dmm: "Digital Multimeter"
    };
    if (comp.type === "dmm") {
      return {
        found: true,
        solved: true,
        id: comp.id,
        type: comp.type,
        label: typeLabels.dmm
      };
    }
    const res = cachedSolveResult && cachedSolveResult.ok ? cachedSolveResult : solveCircuit(components);
    if (!res || !res.ok) {
      return {
        found: true,
        solved: false,
        id: comp.id,
        type: comp.type,
        label: typeLabels[comp.type] || comp.type,
        error: res ? res.error : "Unable to solve circuit"
      };
    }
    if (comp.type === "ground") {
      return {
        found: true,
        solved: true,
        id: comp.id,
        type: "ground",
        label: typeLabels.ground,
        nodeId: "GND",
        voltage: 0,
        formattedVoltage: formatVoltage(0),
        current: 0,
        formattedCurrent: formatCurrent(0),
        direction: "0 V Reference",
        valueText: "0.000 V"
      };
    }
    if (comp.type === "resistor" || comp.type === "voltage_source" || comp.type === "current_source") {
      const branch = res.branches.find((b) => b.id === comp.id);
      const fromInfo = res.nodeMap[pointKey(comp.from)];
      const toInfo = res.nodeMap[pointKey(comp.to)];
      const va = fromInfo ? fromInfo.voltage : 0;
      const vb = toInfo ? toInfo.voltage : 0;
      const drop = Math.abs(va - vb) < 1e-9 ? 0 : Math.abs(va - vb);
      const current = branch ? branch.current : 0;
      const power = branch ? branch.power : 0;
      const fromNode = branch ? branch.fromNode : fromInfo?.id || "\u2014";
      const toNode = branch ? branch.toNode : toInfo?.id || "\u2014";
      const direction = current < 1e-9 ? `${fromNode} \u2194 ${toNode}` : `${branch.directionFromNode} \u2192 ${branch.directionToNode}`;
      const valueText = comp.type === "current_source" ? formatCurrent(comp.value) : `${comp.value} ${comp.type === "voltage_source" ? "V" : "\u03A9"}`;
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
        direction
      };
    }
    if (comp.type === "switch") {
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
        type: "switch",
        label: typeLabels.switch,
        closed: isClosed,
        valueText: isClosed ? "ON (Closed)" : "OFF (Open)",
        voltage: drop,
        formattedVoltage: formatVoltage(drop),
        current,
        formattedCurrent: formatCurrent(current),
        direction: isClosed ? `${fromInfo?.id || "\u2014"} \xB7 Closed (ON)` : `${fromInfo?.id || "\u2014"} \u2194 ${toInfo?.id || "\u2014"} \xB7 Open (OFF)`
      };
    }
    const nodeInfo = res.nodeMap[pointKey(comp.from)] || res.nodeMap[pointKey(comp.to)];
    const nodeVoltage = nodeInfo ? nodeInfo.voltage : 0;
    const nodeId = nodeInfo ? nodeInfo.id : "\u2014";
    const segPts = getSegmentPoints(comp.from, comp.to);
    const nonGroundComps = components.filter(
      (c) => c.type !== "ground" && c.type !== "dmm" && c.id !== comp.id
    );
    const hasMidpointTap = segPts.length > 2 && segPts.slice(1, -1).some(
      (pt) => nonGroundComps.some((other) => {
        if (other.type === "wire") {
          return getSegmentPoints(other.from, other.to).some(
            (p) => pointsEqual(p, pt)
          );
        }
        return pointsEqual(other.from, pt) || pointsEqual(other.to, pt);
      })
    );
    let wireCurrent = null;
    let wireDirection = `${nodeId} (0 \u03A9)`;
    if (!hasMidpointTap) {
      for (const endPt of [comp.from, comp.to]) {
        const touchingOthers = nonGroundComps.filter((other) => {
          if (other.type === "wire") {
            const pts = getSegmentPoints(other.from, other.to);
            return pts.some((p) => pointsEqual(p, endPt));
          }
          return pointsEqual(other.from, endPt) || pointsEqual(other.to, endPt);
        });
        if (touchingOthers.length === 1) {
          const onlyComp = touchingOthers[0];
          if (onlyComp.type === "resistor" || onlyComp.type === "voltage_source" || onlyComp.type === "current_source") {
            const b = res.branches.find((br) => br.id === onlyComp.id);
            if (b) {
              wireCurrent = b.current;
              wireDirection = `${b.directionFromNode} \u2192 ${b.directionToNode}`;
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
      type: "wire",
      label: typeLabels.wire,
      nodeId,
      voltage: nodeVoltage,
      formattedVoltage: formatVoltage(nodeVoltage),
      current: wireCurrent,
      formattedCurrent: wireCurrent !== null ? formatCurrent(wireCurrent) : "Multi-branch bus",
      direction: wireDirection,
      valueText: "0 \u03A9"
    };
  }
  function translateComponent(comp, dx, dy) {
    if (!comp) return null;
    const stepX = Math.trunc(dx);
    const stepY = Math.trunc(dy);
    if (comp.type === "ground" || comp.type === "dmm") {
      return {
        ...comp,
        at: { x: comp.at.x + stepX, y: comp.at.y + stepY }
      };
    }
    return {
      ...comp,
      from: { x: comp.from.x + stepX, y: comp.from.y + stepY },
      to: { x: comp.to.x + stepX, y: comp.to.y + stepY }
    };
  }

  // src/dmm.js
  var DMM_SETTLE_DURATION_MS = 1e3;
  function formatSignedVoltage(v) {
    const clean = Math.abs(v) < 1e-9 ? 0 : v;
    const sign = clean > 0 ? "+" : clean < 0 ? "\u2212" : "";
    return `${sign}${Math.abs(clean).toFixed(3)}`;
  }
  function formatResistance(ohms) {
    const clean = Math.abs(ohms) < 1e-9 ? 0 : ohms;
    if (clean >= 1e6) {
      return { value: (clean / 1e6).toFixed(3), unit: "M\u03A9" };
    }
    if (clean >= 1e3) {
      return { value: (clean / 1e3).toFixed(3), unit: "k\u03A9" };
    }
    return { value: clean.toFixed(2), unit: "\u03A9" };
  }
  function formatSignedCurrent(amps) {
    const clean = Math.abs(amps) < 1e-9 ? 0 : amps;
    const sign = clean < 0 ? "\u2212" : "";
    const abs = Math.abs(clean);
    if (abs > 0 && abs < 1) {
      return { value: `${sign}${(abs * 1e3).toFixed(2)}`, unit: "mA" };
    }
    return { value: `${sign}${abs.toFixed(4)}`, unit: "A" };
  }
  function measureEquivalentResistance(components, posPoint, negPoint) {
    if (!posPoint && !negPoint) {
      return {
        ok: false,
        display: "\u2014",
        unit: "",
        subtitle: "Disconnected \xB7 Place Red or Black probe"
      };
    }
    if (!posPoint || !negPoint) {
      return {
        ok: false,
        display: "\u2014",
        unit: "",
        subtitle: "Place both Red (+) and Black (\u2212) probes on circuit nodes"
      };
    }
    const resistors = components.filter((c) => c.type === "resistor");
    for (const r of resistors) {
      if (!Number.isFinite(r.value) || r.value <= 0) {
        return {
          ok: false,
          display: "ERR",
          unit: "",
          subtitle: `Invalid resistance on ${r.id}`
        };
      }
    }
    const pointSet = /* @__PURE__ */ new Set();
    const addPt = (pt) => pointSet.add(pointKey(pt));
    for (const c of components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        addPt(c.at);
      } else if (c.type === "wire") {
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
        display: "\u2014",
        unit: "",
        subtitle: "Move both probes onto connected circuit nodes"
      };
    }
    const parent = /* @__PURE__ */ new Map();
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
      if (c.type === "wire") {
        const pts = getSegmentPoints(c.from, c.to);
        if (pts.length >= 2) {
          const first = pointKey(pts[0]);
          for (let i = 1; i < pts.length; i++) union(first, pointKey(pts[i]));
        }
      } else if (c.type === "switch" && c.closed !== false) {
        union(pointKey(c.from), pointKey(c.to));
      }
    }
    const grounds = components.filter((c) => c.type === "ground");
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
        display: "0.00",
        unit: "\u03A9",
        subtitle: `Short / same node (${posPoint.x},${posPoint.y}) \u2194 (${negPoint.x},${negPoint.y})`
      };
    }
    const adj = /* @__PURE__ */ new Map();
    const ensureAdj = (r) => {
      if (!adj.has(r)) adj.set(r, /* @__PURE__ */ new Set());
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
    const reachable = /* @__PURE__ */ new Set([negRoot]);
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
        display: "OL",
        unit: "",
        subtitle: `Open circuit (${posPoint.x},${posPoint.y}) \u2194 (${negPoint.x},${negPoint.y})`
      };
    }
    const unknownRoots = Array.from(reachable).filter((r) => r !== negRoot);
    const rootToIdx = /* @__PURE__ */ new Map();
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
    const posIdx = rootToIdx.get(posRoot);
    z[posIdx] = 1;
    const voltages = solveLinearSystem(G, z);
    if (!voltages) {
      return {
        ok: true,
        ohms: Infinity,
        display: "OL",
        unit: "",
        subtitle: "Open circuit between probes"
      };
    }
    const req = voltages[posIdx];
    const formatted = formatResistance(req);
    return {
      ok: true,
      ohms: req,
      display: formatted.value,
      unit: formatted.unit,
      subtitle: `Req (${posPoint.x},${posPoint.y}) \u2194 (${negPoint.x},${negPoint.y})`
    };
  }
  function measureMultimeter(components, dmmState, options = {}) {
    const { mode, posPoint, negPoint, branchId } = dmmState;
    const { requireRunning = false, isRunning = true } = options;
    if (requireRunning && !isRunning) {
      const hasAnyTarget = Boolean(posPoint || negPoint || branchId);
      const restingUnits = { voltage: "V", resistance: "\u03A9", current: "A" };
      if (!hasAnyTarget) {
        return {
          ok: false,
          idle: true,
          standby: true,
          display: "---",
          unit: restingUnits[mode] || "",
          subtitle: "Drag probes to circuit & press Run"
        };
      }
      return {
        ok: false,
        standby: true,
        display: "---",
        unit: restingUnits[mode] || "",
        subtitle: "Circuit stopped \xB7 Press Run to measure"
      };
    }
    if (mode === "resistance") {
      return measureEquivalentResistance(components, posPoint, negPoint);
    }
    const solved = solveCircuit(components);
    if (!solved.ok) {
      return {
        ok: false,
        display: "ERR",
        unit: "",
        subtitle: solved.error
      };
    }
    if (mode === "voltage") {
      if (!posPoint && !negPoint) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Disconnected \xB7 Place Red or Black probe"
        };
      }
      if (!posPoint || !negPoint) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Place both Red (+) and Black (\u2212) probes on circuit nodes"
        };
      }
      const posNode = solved.nodeMap[pointKey(posPoint)];
      const negNode = solved.nodeMap[pointKey(negPoint)];
      if (!posNode || !negNode) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Move both probes onto connected circuit nodes"
        };
      }
      const diff = posNode.voltage - negNode.voltage;
      return {
        ok: true,
        volts: Math.abs(diff) < 1e-9 ? 0 : diff,
        display: formatSignedVoltage(diff),
        unit: "V",
        subtitle: `${posNode.id} (${posPoint.x},${posPoint.y}) \u2212 ${negNode.id} (${negPoint.x},${negPoint.y})`,
        posNodeId: posNode.id,
        negNodeId: negNode.id
      };
    }
    if (mode === "current") {
      if (branchId) {
        if (solved.branches.length === 0) {
          return {
            ok: false,
            display: "\u2014",
            unit: "",
            subtitle: "No branches available to measure"
          };
        }
        const branch = solved.branches.find((b) => b.id === branchId);
        if (!branch) {
          return {
            ok: false,
            display: "\u2014",
            unit: "",
            subtitle: "Disconnected \xB7 Pick or select a branch"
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
          subtitle: `${branch.id} \xB7 ${branch.directionFromNode} \u2192 ${branch.directionToNode}`
        };
      }
      if (!posPoint && !negPoint) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Disconnected \xB7 Drag probes onto a branch or wire"
        };
      }
      if (!posPoint || !negPoint) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Attach both Red (+) and Black (\u2212) probes across a component"
        };
      }
      const posNode = solved.nodeMap[pointKey(posPoint)];
      const negNode = solved.nodeMap[pointKey(negPoint)];
      if (!posNode || !negNode) {
        return {
          ok: false,
          display: "\u2014",
          unit: "",
          subtitle: "Move both probes onto connected circuit nodes"
        };
      }
      if (pointsEqual(posPoint, negPoint)) {
        return {
          ok: true,
          amps: 0,
          signedAmps: 0,
          display: "0.0000",
          unit: "A",
          subtitle: `Same point (${posPoint.x},${posPoint.y}) \xB7 Attach across a component`
        };
      }
      const exactCompMatch = components.filter(
        (c) => (c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source") && (pointsEqual(c.from, posPoint) && pointsEqual(c.to, negPoint) || pointsEqual(c.from, negPoint) && pointsEqual(c.to, posPoint))
      );
      const resolveBranchResult = (b) => {
        const forwardByNode = posNode.id === b.directionFromNode && negNode.id === b.directionToNode;
        const forwardByPoint = pointsEqual(posPoint, b.directionFromPoint) && pointsEqual(negPoint, b.directionToPoint);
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
          subtitle: `${b.id} \xB7 ${b.directionFromNode} \u2192 ${b.directionToNode}`
        };
      };
      if (exactCompMatch.length === 1) {
        const b = solved.branches.find((br) => br.id === exactCompMatch[0].id);
        if (b) return resolveBranchResult(b);
      }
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
          (wf) => isCollinearBetween(wf.directionFromPoint, wf.directionToPoint, posPoint) && isCollinearBetween(wf.directionFromPoint, wf.directionToPoint, negPoint)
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
            subtitle: `${targetLabel} (${posPoint.x},${posPoint.y}) \u2192 (${negPoint.x},${negPoint.y})`
          };
        }
        return {
          ok: true,
          amps: 0,
          signedAmps: 0,
          display: "0.0000",
          unit: "A",
          subtitle: `Same node ${posNode.id} \xB7 0 A drop`
        };
      }
      const openSwitchMatch = components.find(
        (c) => c.type === "switch" && c.closed === false && (pointsEqual(c.from, posPoint) && pointsEqual(c.to, negPoint) || pointsEqual(c.from, negPoint) && pointsEqual(c.to, posPoint))
      );
      if (openSwitchMatch) {
        return {
          ok: true,
          amps: 0,
          signedAmps: 0,
          display: "0.0000",
          unit: "A",
          subtitle: `${openSwitchMatch.id} \xB7 Open (OFF)`
        };
      }
      const nodeBranchMatches = solved.branches.filter(
        (b) => b.fromNode === posNode.id && b.toNode === negNode.id || b.fromNode === negNode.id && b.toNode === posNode.id
      );
      if (nodeBranchMatches.length === 1) {
        return resolveBranchResult(nodeBranchMatches[0]);
      }
      if (nodeBranchMatches.length > 1) {
        return {
          ok: false,
          display: "ERR",
          unit: "",
          subtitle: "Parallel branches \xB7 Drop probe directly on one resistor"
        };
      }
      return {
        ok: false,
        display: "ERR",
        unit: "",
        subtitle: "Place Red & Black across a single component or wire"
      };
    }
    return {
      ok: false,
      display: "\u2014",
      unit: "",
      subtitle: "Unsupported mode"
    };
  }
  function formatDmmSettlingMeasurement(measurement, progress, tick = 0) {
    if (!measurement || !measurement.ok) return measurement;
    const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 1));
    if (p >= 1) {
      return measurement;
    }
    const envelope = Math.pow(1 - p, 1.35);
    const wave = Math.sin(tick * 2.15 + p * 14) * 0.65 + Math.cos(tick * 3.7) * 0.35;
    if (typeof measurement.volts === "number") {
      const amp = Math.max(0.018, Math.abs(measurement.volts) * 0.045);
      const sample = measurement.volts + amp * envelope * wave;
      return {
        ...measurement,
        settling: true,
        display: formatSignedVoltage(sample),
        unit: "V",
        subtitle: `${measurement.subtitle} \xB7 Settling\u2026`
      };
    }
    if (typeof measurement.signedAmps === "number" || typeof measurement.amps === "number") {
      const base = typeof measurement.signedAmps === "number" ? measurement.signedAmps : measurement.amps;
      const amp = Math.max(4e-4, Math.abs(base) * 0.055);
      const sample = base + amp * envelope * wave;
      const formatted = formatSignedCurrent(sample);
      return {
        ...measurement,
        settling: true,
        display: formatted.value,
        unit: formatted.unit,
        subtitle: `${measurement.subtitle} \xB7 Settling\u2026`
      };
    }
    if (typeof measurement.ohms === "number") {
      if (!Number.isFinite(measurement.ohms)) {
        if (p < 0.4) {
          const transient = formatResistance(85e4 + Math.abs(wave) * 42e4);
          return {
            ...measurement,
            settling: true,
            display: transient.value,
            unit: transient.unit,
            subtitle: `${measurement.subtitle} \xB7 Settling\u2026`
          };
        }
        return {
          ...measurement,
          settling: true,
          subtitle: `${measurement.subtitle} \xB7 Settling\u2026`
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
        subtitle: `${measurement.subtitle} \xB7 Settling\u2026`
      };
    }
    return measurement;
  }

  // src/history.js
  function cloneSnapshot(snapshot) {
    return {
      components: JSON.parse(JSON.stringify(snapshot.components || [])),
      dmm: JSON.parse(JSON.stringify(snapshot.dmm || {})),
      selectedId: snapshot.selectedId ?? null
    };
  }
  function snapshotsEqual(a, b) {
    if (!a || !b) return false;
    return JSON.stringify(a.components || []) === JSON.stringify(b.components || []) && JSON.stringify(a.dmm || {}) === JSON.stringify(b.dmm || {});
  }
  function createHistory(initialSnapshot, maxEntries = 60) {
    return {
      past: [],
      present: cloneSnapshot(initialSnapshot),
      future: [],
      maxEntries
    };
  }
  function canUndo(history) {
    return Boolean(history && history.past.length > 0);
  }
  function canRedo(history) {
    return Boolean(history && history.future.length > 0);
  }
  function pushHistory(history, nextSnapshot, previousSnapshotOverride = null) {
    const next = cloneSnapshot(nextSnapshot);
    const base = previousSnapshotOverride ? cloneSnapshot(previousSnapshotOverride) : history.present;
    if (snapshotsEqual(base, next)) {
      return {
        ...history,
        present: next
      };
    }
    const nextPast = [...history.past, base];
    if (nextPast.length > history.maxEntries) {
      nextPast.shift();
    }
    return {
      ...history,
      past: nextPast,
      present: next,
      future: []
    };
  }
  function undoHistory(history) {
    if (!canUndo(history)) {
      return { changed: false, history, snapshot: history.present };
    }
    const previous = history.past[history.past.length - 1];
    const nextPast = history.past.slice(0, -1);
    const nextHistory = {
      ...history,
      past: nextPast,
      present: cloneSnapshot(previous),
      future: [cloneSnapshot(history.present), ...history.future]
    };
    return {
      changed: true,
      history: nextHistory,
      snapshot: cloneSnapshot(previous)
    };
  }
  function redoHistory(history) {
    if (!canRedo(history)) {
      return { changed: false, history, snapshot: history.present };
    }
    const [next, ...restFuture] = history.future;
    const nextHistory = {
      ...history,
      past: [...history.past, cloneSnapshot(history.present)],
      present: cloneSnapshot(next),
      future: restFuture
    };
    return {
      changed: true,
      history: nextHistory,
      snapshot: cloneSnapshot(next)
    };
  }

  // src/renderer.js
  var SVG_NS = "http://www.w3.org/2000/svg";
  var PADDING = 36;
  var CELL = 32;
  var SVG_WIDTH = PADDING * 2 + 30 * CELL;
  var SVG_HEIGHT = PADDING * 2 + 20 * CELL;
  function toPx(pt) {
    return {
      x: PADDING + pt.x * CELL,
      y: PADDING + pt.y * CELL
    };
  }
  function el(tag, attrs = {}, textContent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== void 0 && v !== null) {
        node.setAttribute(k, String(v));
      }
    }
    if (textContent !== null) {
      node.textContent = textContent;
    }
    return node;
  }
  function computeJunctionPoints(components) {
    const degree = /* @__PURE__ */ new Map();
    const bump = (pt) => {
      const key = pointKey(pt);
      degree.set(key, (degree.get(key) || 0) + 1);
    };
    for (const c of components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        bump(c.at);
      } else if (c.type === "wire") {
        const pts = getSegmentPoints(c.from, c.to);
        for (const p of pts) bump(p);
      } else {
        bump(c.from);
        bump(c.to);
      }
    }
    const junctions = [];
    for (const [key, count] of degree.entries()) {
      if (count >= 3) {
        const [x, y] = key.split(",").map(Number);
        junctions.push({ x, y });
      }
    }
    return junctions;
  }
  function renderWire(comp, isSelected) {
    const a = toPx(comp.from);
    const b = toPx(comp.to);
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id
    });
    if (isSelected) {
      g.appendChild(
        el("line", {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          class: "comp-select-halo"
        })
      );
    }
    const isAxisAligned = Math.abs(b.x - a.x) < 1 || Math.abs(b.y - a.y) < 1;
    if (isAxisAligned) {
      const isHoriz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      const rx = Math.min(a.x, b.x) - (isHoriz ? 0 : 12);
      const ry = Math.min(a.y, b.y) - (isHoriz ? 12 : 0);
      const rw = Math.max(24, Math.abs(b.x - a.x));
      const rh = Math.max(24, Math.abs(b.y - a.y));
      g.appendChild(
        el("rect", {
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          fill: "rgba(0, 0, 0, 0)",
          "pointer-events": "all"
        })
      );
    }
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "comp-hitbox"
      })
    );
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "wire-stroke"
      })
    );
    return g;
  }
  function renderResistor(comp, isSelected, showLabels = true) {
    const a = toPx(comp.from);
    const b = toPx(comp.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    let nx = -uy;
    let ny = ux;
    if (Math.abs(ux) >= Math.abs(uy)) {
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
    } else {
      if (nx < 0) {
        nx = -nx;
        ny = -ny;
      }
    }
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const halfSpan = Math.min(24, len * 0.34);
    const pStart = { x: cx - ux * halfSpan, y: cy - uy * halfSpan };
    const pEnd = { x: cx + ux * halfSpan, y: cy + uy * halfSpan };
    const peaks = 6;
    const amp = 9;
    let d = `M ${a.x} ${a.y} L ${pStart.x} ${pStart.y}`;
    for (let i = 0; i < peaks; i++) {
      const t = (i + 0.5) / peaks;
      const bx = pStart.x + (pEnd.x - pStart.x) * t;
      const by = pStart.y + (pEnd.y - pStart.y) * t;
      const sign = i % 2 === 0 ? 1 : -1;
      d += ` L ${bx + nx * amp * sign} ${by + ny * amp * sign}`;
    }
    d += ` L ${pEnd.x} ${pEnd.y} L ${b.x} ${b.y}`;
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id
    });
    if (isSelected) {
      g.appendChild(
        el("line", {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "comp-hitbox"
      })
    );
    const isHorizontal = Math.abs(ux) >= Math.abs(uy);
    g.appendChild(
      el("rect", {
        x: isHorizontal ? cx - 32 : cx - 18,
        y: isHorizontal ? cy - 36 : cy - 28,
        width: isHorizontal ? 64 : 76,
        height: isHorizontal ? 52 : 56,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(el("path", { d, class: "comp-stroke" }));
    g.appendChild(el("circle", { cx: a.x, cy: a.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(el("circle", { cx: b.x, cy: b.y, r: 3.1, class: "comp-terminal-dot" }));
    if (showLabels) {
      const labelDist = isHorizontal ? 24 : 24;
      const lx = cx + nx * labelDist;
      const ly = cy + ny * labelDist;
      const anchor = isHorizontal ? "middle" : "start";
      const valText = `${comp.value} \u03A9`;
      const boxW = Math.max(50, Math.max(comp.id.length, valText.length) * 7.5 + 14);
      const boxH = 28;
      const boxX = isHorizontal ? lx - boxW / 2 : lx - 6;
      const boxY = isHorizontal ? ly - 17 : ly - 15;
      g.appendChild(
        el("rect", {
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          rx: 5,
          class: "comp-label-bg"
        })
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly - 6 : ly - 3,
            "text-anchor": anchor,
            class: "comp-label"
          },
          comp.id
        )
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly + 7 : ly + 11,
            "text-anchor": anchor,
            class: "comp-value"
          },
          valText
        )
      );
    }
    return g;
  }
  function renderVoltageSource(comp, isSelected, showLabels = true) {
    const a = toPx(comp.from);
    const b = toPx(comp.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const radius = Math.min(20, len * 0.28);
    const rimNeg = { x: cx - ux * radius, y: cy - uy * radius };
    const rimPos = { x: cx + ux * radius, y: cy + uy * radius };
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id
    });
    if (isSelected) {
      g.appendChild(
        el("circle", {
          cx,
          cy,
          r: radius + 4,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "comp-hitbox"
      })
    );
    const isHoriz = Math.abs(ux) >= Math.abs(uy);
    g.appendChild(
      el("rect", {
        x: isHoriz ? cx - 28 : cx - 64,
        y: isHoriz ? cy - 46 : cy - 24,
        width: isHoriz ? 56 : 88,
        height: isHoriz ? 70 : 48,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: rimNeg.x,
        y2: rimNeg.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: rimPos.x,
        y1: rimPos.y,
        x2: b.x,
        y2: b.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(el("circle", { cx: a.x, cy: a.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(el("circle", { cx: b.x, cy: b.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(
      el("circle", {
        cx,
        cy,
        r: radius,
        class: "comp-source-circle"
      })
    );
    const plusCenter = { x: cx + ux * (radius * 0.45), y: cy + uy * (radius * 0.45) };
    const minusCenter = { x: cx - ux * (radius * 0.45), y: cy - uy * (radius * 0.45) };
    g.appendChild(
      el(
        "text",
        {
          x: plusCenter.x,
          y: plusCenter.y + 4,
          "text-anchor": "middle",
          class: "polarity-plus"
        },
        "+"
      )
    );
    g.appendChild(
      el(
        "text",
        {
          x: minusCenter.x,
          y: minusCenter.y + 4,
          "text-anchor": "middle",
          class: "polarity-minus"
        },
        "\u2212"
      )
    );
    if (showLabels) {
      const isHorizontal = Math.abs(ux) >= Math.abs(uy);
      let lx = cx;
      let ly = cy;
      let anchor = "middle";
      if (isHorizontal) {
        ly = cy - radius - 16;
      } else {
        lx = cx - radius - 10;
        ly = cy;
        anchor = "end";
      }
      const valText = `${comp.value} V`;
      const boxW = Math.max(50, Math.max(comp.id.length, valText.length) * 7.5 + 14);
      const boxH = 28;
      const boxX = isHorizontal ? lx - boxW / 2 : lx - boxW + 6;
      const boxY = isHorizontal ? ly - 13 : ly - 15;
      g.appendChild(
        el("rect", {
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          rx: 5,
          class: "comp-label-bg"
        })
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly - 2 : ly - 3,
            "text-anchor": anchor,
            class: "comp-label"
          },
          comp.id
        )
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly + 11 : ly + 11,
            "text-anchor": anchor,
            class: "comp-value"
          },
          valText
        )
      );
    }
    return g;
  }
  function renderCurrentSource(comp, isSelected, showLabels = true) {
    const a = toPx(comp.from);
    const b = toPx(comp.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const radius = Math.min(20, len * 0.28);
    const rimTail = { x: cx - ux * radius, y: cy - uy * radius };
    const rimHead = { x: cx + ux * radius, y: cy + uy * radius };
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id
    });
    if (isSelected) {
      g.appendChild(
        el("circle", {
          cx,
          cy,
          r: radius + 4,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "comp-hitbox"
      })
    );
    const isHoriz = Math.abs(ux) >= Math.abs(uy);
    g.appendChild(
      el("rect", {
        x: isHoriz ? cx - 28 : cx - 64,
        y: isHoriz ? cy - 46 : cy - 24,
        width: isHoriz ? 56 : 88,
        height: isHoriz ? 70 : 48,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: rimTail.x,
        y2: rimTail.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: rimHead.x,
        y1: rimHead.y,
        x2: b.x,
        y2: b.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(el("circle", { cx: a.x, cy: a.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(el("circle", { cx: b.x, cy: b.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(
      el("circle", {
        cx,
        cy,
        r: radius,
        class: "comp-source-circle"
      })
    );
    const shaftStart = { x: cx - ux * (radius * 0.58), y: cy - uy * (radius * 0.58) };
    const shaftEnd = { x: cx + ux * (radius * 0.3), y: cy + uy * (radius * 0.3) };
    const arrowTip = { x: cx + ux * (radius * 0.62), y: cy + uy * (radius * 0.62) };
    const arrowLeft = {
      x: cx + ux * (radius * 0.14) + px * (radius * 0.28),
      y: cy + uy * (radius * 0.14) + py * (radius * 0.28)
    };
    const arrowRight = {
      x: cx + ux * (radius * 0.14) - px * (radius * 0.28),
      y: cy + uy * (radius * 0.14) - py * (radius * 0.28)
    };
    g.appendChild(
      el("line", {
        x1: shaftStart.x,
        y1: shaftStart.y,
        x2: shaftEnd.x,
        y2: shaftEnd.y,
        class: "comp-current-arrow-shaft"
      })
    );
    g.appendChild(
      el("polygon", {
        points: `${arrowTip.x},${arrowTip.y} ${arrowLeft.x},${arrowLeft.y} ${arrowRight.x},${arrowRight.y}`,
        class: "comp-current-arrow-head"
      })
    );
    if (showLabels) {
      const isHorizontal = Math.abs(ux) >= Math.abs(uy);
      let lx = cx;
      let ly = cy;
      let anchor = "middle";
      if (isHorizontal) {
        ly = cy - radius - 16;
      } else {
        lx = cx - radius - 10;
        ly = cy;
        anchor = "end";
      }
      const valText = formatCurrent(comp.value);
      const boxW = Math.max(54, Math.max(comp.id.length, valText.length) * 7.5 + 14);
      const boxH = 28;
      const boxX = isHorizontal ? lx - boxW / 2 : lx - boxW + 6;
      const boxY = isHorizontal ? ly - 13 : ly - 15;
      g.appendChild(
        el("rect", {
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          rx: 5,
          class: "comp-label-bg"
        })
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly - 2 : ly - 3,
            "text-anchor": anchor,
            class: "comp-label"
          },
          comp.id
        )
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly + 11 : ly + 11,
            "text-anchor": anchor,
            class: "comp-value"
          },
          valText
        )
      );
    }
    return g;
  }
  function renderSwitch(comp, isSelected, showLabels = true) {
    const isClosed = comp.closed !== false;
    const a = toPx(comp.from);
    const b = toPx(comp.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    let nx = -uy;
    let ny = ux;
    if (Math.abs(ux) >= Math.abs(uy)) {
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
    } else if (nx < 0) {
      nx = -nx;
      ny = -ny;
    }
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const halfSpan = Math.min(18, len * 0.28);
    const pHinge = { x: cx - ux * halfSpan, y: cy - uy * halfSpan };
    const pLatch = { x: cx + ux * halfSpan, y: cy + uy * halfSpan };
    const bladeLen = halfSpan * 2;
    const pTip = isClosed ? pLatch : {
      x: pHinge.x + ux * (bladeLen * 0.84) + nx * (bladeLen * 0.54),
      y: pHinge.y + uy * (bladeLen * 0.84) + ny * (bladeLen * 0.54)
    };
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}${isClosed ? " is-switch-on" : " is-switch-off"}`,
      "data-comp-id": comp.id,
      "data-comp-type": "switch"
    });
    if (isSelected) {
      g.appendChild(
        el("line", {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: "comp-hitbox"
      })
    );
    const isHorizontal = Math.abs(ux) >= Math.abs(uy);
    g.appendChild(
      el("rect", {
        x: isHorizontal ? cx - 30 : cx - 22,
        y: isHorizontal ? cy - 32 : cy - 26,
        width: isHorizontal ? 60 : 66,
        height: isHorizontal ? 62 : 52,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(
      el("line", {
        x1: a.x,
        y1: a.y,
        x2: pHinge.x,
        y2: pHinge.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: pLatch.x,
        y1: pLatch.y,
        x2: b.x,
        y2: b.y,
        class: "comp-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: pHinge.x,
        y1: pHinge.y,
        x2: pTip.x,
        y2: pTip.y,
        class: `comp-switch-blade ${isClosed ? "is-closed" : "is-open"}`
      })
    );
    g.appendChild(
      el("circle", {
        cx: (pHinge.x + pTip.x) / 2,
        cy: (pHinge.y + pTip.y) / 2,
        r: 2.6,
        class: `comp-switch-knob ${isClosed ? "is-closed" : "is-open"}`
      })
    );
    g.appendChild(
      el("circle", {
        cx: pHinge.x,
        cy: pHinge.y,
        r: 3.6,
        class: "comp-switch-contact"
      })
    );
    g.appendChild(
      el("circle", {
        cx: pLatch.x,
        cy: pLatch.y,
        r: 3.6,
        class: "comp-switch-contact"
      })
    );
    g.appendChild(el("circle", { cx: a.x, cy: a.y, r: 3.1, class: "comp-terminal-dot" }));
    g.appendChild(el("circle", { cx: b.x, cy: b.y, r: 3.1, class: "comp-terminal-dot" }));
    if (showLabels) {
      const labelDist = isHorizontal ? 24 : 24;
      const lx = cx - nx * labelDist;
      const ly = cy - ny * labelDist;
      const anchor = isHorizontal ? "middle" : "end";
      const stateText = isClosed ? "ON" : "OFF";
      const boxW = Math.max(46, Math.max(comp.id.length, stateText.length) * 7.5 + 14);
      const boxH = 28;
      const boxX = isHorizontal ? lx - boxW / 2 : lx - boxW + 6;
      const boxY = isHorizontal ? ly - 15 : ly - 15;
      g.appendChild(
        el("rect", {
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          rx: 5,
          class: "comp-label-bg"
        })
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly - 3 : ly - 3,
            "text-anchor": anchor,
            class: "comp-label"
          },
          comp.id
        )
      );
      g.appendChild(
        el(
          "text",
          {
            x: lx,
            y: isHorizontal ? ly + 10 : ly + 11,
            "text-anchor": anchor,
            class: `comp-value comp-switch-state ${isClosed ? "is-on" : "is-off"}`
          },
          stateText
        )
      );
    }
    return g;
  }
  function renderGround(comp, isSelected) {
    const p = toPx(comp.at);
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id
    });
    if (isSelected) {
      g.appendChild(
        el("circle", {
          cx: p.x,
          cy: p.y + 16,
          r: 16,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("circle", {
        cx: p.x,
        cy: p.y + 14,
        r: 20,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(
      el("line", {
        x1: p.x,
        y1: p.y,
        x2: p.x,
        y2: p.y + 14,
        class: "comp-ground-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: p.x - 13,
        y1: p.y + 14,
        x2: p.x + 13,
        y2: p.y + 14,
        class: "comp-ground-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: p.x - 8,
        y1: p.y + 20,
        x2: p.x + 8,
        y2: p.y + 20,
        class: "comp-ground-stroke"
      })
    );
    g.appendChild(
      el("line", {
        x1: p.x - 3,
        y1: p.y + 26,
        x2: p.x + 3,
        y2: p.y + 26,
        class: "comp-ground-stroke"
      })
    );
    g.appendChild(el("circle", { cx: p.x, cy: p.y, r: 3.1, class: "comp-terminal-dot comp-terminal-ground" }));
    return g;
  }
  function renderDmmDevice(comp, isSelected, measurement, vb) {
    const p = toPx(comp.at);
    const placeAbove = vb ? p.y + 52 > vb.y + vb.height : false;
    const boxW = 58;
    const boxH = 36;
    const boxX = p.x - boxW / 2;
    const boxY = placeAbove ? p.y - 10 - boxH : p.y + 10;
    const g = el("g", {
      class: `comp-group${isSelected ? " is-selected" : ""}`,
      "data-comp-id": comp.id,
      "data-comp-type": "dmm"
    });
    if (isSelected) {
      g.appendChild(
        el("rect", {
          x: boxX - 3,
          y: boxY - 3,
          width: boxW + 6,
          height: boxH + 6,
          rx: 7,
          class: "comp-select-halo"
        })
      );
    }
    g.appendChild(
      el("rect", {
        x: boxX - 4,
        y: Math.min(p.y - 4, boxY - 4),
        width: boxW + 8,
        height: boxH + 18,
        fill: "rgba(0, 0, 0, 0)",
        "pointer-events": "all"
      })
    );
    g.appendChild(
      el("line", {
        x1: p.x,
        y1: p.y,
        x2: p.x,
        y2: placeAbove ? boxY + boxH : boxY,
        class: "comp-dmm-stem"
      })
    );
    g.appendChild(
      el("rect", {
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        rx: 5,
        class: "comp-dmm-body"
      })
    );
    g.appendChild(
      el(
        "text",
        {
          x: p.x,
          y: boxY + 11,
          "text-anchor": "middle",
          class: "comp-dmm-title"
        },
        comp.id
      )
    );
    g.appendChild(
      el("rect", {
        x: boxX + 4,
        y: boxY + 15,
        width: boxW - 8,
        height: 17,
        rx: 3,
        class: "comp-dmm-screen"
      })
    );
    const readoutText = measurement ? `${measurement.display}${measurement.unit ? ` ${measurement.unit}` : ""}` : "DMM";
    g.appendChild(
      el(
        "text",
        {
          x: p.x,
          y: boxY + 27,
          "text-anchor": "middle",
          class: "comp-dmm-readout"
        },
        readoutText
      )
    );
    return g;
  }
  function renderSolvedOverlays(solveResult, components, showCurrentFlow = true) {
    const overlay = el("g", { class: "solved-overlay" });
    const maxCurrent = solveResult.branches.reduce(
      (max, b) => b.current > max ? b.current : max,
      0
    );
    const flowDur = (amps) => {
      const ratio = maxCurrent > 0 ? Math.min(1, Math.max(0.18, amps / maxCurrent)) : 1;
      return `${(1.35 - 0.8 * Math.sqrt(ratio)).toFixed(2)}s`;
    };
    if (showCurrentFlow && Array.isArray(solveResult.wireFlows)) {
      const groundPts = components.filter((c) => c.type === "ground").map((c) => toPx(c.at));
      for (const wf of solveResult.wireFlows) {
        if (wf.current < 1e-9) continue;
        const fromPx = toPx(wf.directionFromPoint);
        const toPxPt = toPx(wf.directionToPoint);
        const dx = toPxPt.x - fromPx.x;
        const dy = toPxPt.y - fromPx.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        overlay.appendChild(
          el("line", {
            x1: fromPx.x,
            y1: fromPx.y,
            x2: toPxPt.x,
            y2: toPxPt.y,
            class: "current-flow-stream",
            style: `--flow-dur: ${flowDur(wf.current)}`
          })
        );
        if (len >= 48) {
          const count = len >= 220 ? 2 : 1;
          for (let k = 1; k <= count; k++) {
            let t = k / (count + 1);
            let cx = fromPx.x + dx * t;
            let cy = fromPx.y + dy * t;
            const nearGround = groundPts.some(
              (gp) => Math.hypot(cx - gp.x, cy - gp.y) < 24
            );
            if (nearGround) {
              t = Math.min(0.84, t + 0.16);
              cx = fromPx.x + dx * t;
              cy = fromPx.y + dy * t;
            }
            const tip = `${cx + ux * 5.5},${cy + uy * 5.5}`;
            const left = `${cx - ux * 4.5 + nx * 4.5},${cy - uy * 4.5 + ny * 4.5}`;
            const right = `${cx - ux * 4.5 - nx * 4.5},${cy - uy * 4.5 - ny * 4.5}`;
            overlay.appendChild(
              el("polygon", {
                points: `${tip} ${left} ${right}`,
                class: "current-arrow current-arrow-wire"
              })
            );
          }
        }
      }
    }
    for (const b of solveResult.branches) {
      if (b.current < 1e-9) continue;
      const fromPx = toPx(b.directionFromPoint);
      const toPxPt = toPx(b.directionToPoint);
      const dx = toPxPt.x - fromPx.x;
      const dy = toPxPt.y - fromPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      if (showCurrentFlow) {
        if (b.type === "voltage_source" || b.type === "current_source") {
          const radius = Math.min(20, len * 0.28);
          const midX = (fromPx.x + toPxPt.x) / 2;
          const midY = (fromPx.y + toPxPt.y) / 2;
          const rimA = { x: midX - ux * radius, y: midY - uy * radius };
          const rimB = { x: midX + ux * radius, y: midY + uy * radius };
          overlay.appendChild(
            el("line", {
              x1: fromPx.x,
              y1: fromPx.y,
              x2: rimA.x,
              y2: rimA.y,
              class: "current-flow-stream",
              style: `--flow-dur: ${flowDur(b.current)}`
            })
          );
          overlay.appendChild(
            el("line", {
              x1: rimB.x,
              y1: rimB.y,
              x2: toPxPt.x,
              y2: toPxPt.y,
              class: "current-flow-stream",
              style: `--flow-dur: ${flowDur(b.current)}`
            })
          );
        } else {
          overlay.appendChild(
            el("line", {
              x1: fromPx.x,
              y1: fromPx.y,
              x2: toPxPt.x,
              y2: toPxPt.y,
              class: "current-flow-stream is-resistor",
              style: `--flow-dur: ${flowDur(b.current)}`
            })
          );
        }
      }
      const ax = fromPx.x + ux * Math.min(26, len * 0.22);
      const ay = fromPx.y + uy * Math.min(26, len * 0.22);
      const tip = `${ax + ux * 6},${ay + uy * 6}`;
      const left = `${ax - ux * 4 + nx * 4.5},${ay - uy * 4 + ny * 4.5}`;
      const right = `${ax - ux * 4 - nx * 4.5},${ay - uy * 4 - ny * 4.5}`;
      overlay.appendChild(
        el("polygon", {
          points: `${tip} ${left} ${right}`,
          class: "current-arrow"
        })
      );
      const isHorizontal = Math.abs(ux) >= Math.abs(uy);
      const labelOffset = isHorizontal ? { ox: 0, oy: 16 } : { ox: 12, oy: 4 };
      overlay.appendChild(
        el(
          "text",
          {
            x: ax + labelOffset.ox,
            y: ay + labelOffset.oy,
            "text-anchor": isHorizontal ? "middle" : "start",
            class: "current-label"
          },
          formatCurrent(b.current)
        )
      );
    }
    return overlay;
  }
  function renderDmmOverlay(dmm, components, probeDragPreview = null, vb = null) {
    const viewBox = vb || { x: 0, y: 0, width: SVG_WIDTH, height: SVG_HEIGHT };
    const overlay = el("g", { class: "dmm-overlay" });
    if (!dmm) return overlay;
    const activeBranchId = probeDragPreview?.snappedBranchId || (dmm.mode === "current" ? dmm.branchId : null);
    if (dmm.mode === "current" && activeBranchId) {
      const branch = components.find(
        (c) => c.id === activeBranchId && (c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source")
      );
      if (branch) {
        const a = toPx(branch.from);
        const b = toPx(branch.to);
        overlay.appendChild(
          el("line", {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            class: "dmm-clamp-halo"
          })
        );
      }
    }
    const placedDmm = components.find((c) => c.type === "dmm");
    const drawPin = (pt, kind, offsetX, offsetY) => {
      const p = toPx(pt);
      const tipX = p.x;
      const tipY = p.y;
      const badgeX = Math.max(
        viewBox.x + 18,
        Math.min(viewBox.x + viewBox.width - 18, p.x + offsetX)
      );
      const badgeY = Math.max(
        viewBox.y + 18,
        Math.min(viewBox.y + viewBox.height - 18, p.y + offsetY)
      );
      const tailX = Math.max(
        viewBox.x + 14,
        Math.min(
          viewBox.x + viewBox.width - 14,
          badgeX + (offsetX >= 0 ? 12 : -12)
        )
      );
      const tailY = Math.max(
        viewBox.y + 12,
        Math.min(
          viewBox.y + viewBox.height - 12,
          badgeY + (offsetY >= 0 ? 12 : -12)
        )
      );
      let targetX = viewBox.x + viewBox.width - 2;
      let targetY = kind === "pos" ? viewBox.y + viewBox.height * 0.25 : viewBox.y + viewBox.height * 0.29;
      if (placedDmm) {
        const dp = toPx(placedDmm.at);
        const dmmPlaceAbove = dp.y + 52 > viewBox.y + viewBox.height;
        targetX = dp.x + (kind === "pos" ? 14 : -14);
        targetY = dmmPlaceAbove ? dp.y - 10 : dp.y + 42;
      }
      const ctrl1X = placedDmm ? (tailX + targetX) / 2 : Math.min(targetX - 24, tailX + Math.max(64, viewBox.width * 0.12));
      const ctrl1Y = tailY + (kind === "pos" ? -24 : 32);
      const ctrl2X = placedDmm ? (tailX + targetX) / 2 : targetX - Math.max(80, viewBox.width * 0.14);
      const ctrl2Y = targetY + (kind === "pos" ? -12 : 22);
      const wirePathD = `M ${tailX} ${tailY} C ${ctrl1X} ${ctrl1Y}, ${ctrl2X} ${ctrl2Y}, ${targetX} ${targetY}`;
      overlay.appendChild(
        el("path", {
          d: wirePathD,
          class: "dmm-probe-wire-halo"
        })
      );
      overlay.appendChild(
        el("path", {
          d: wirePathD,
          class: `dmm-probe-wire ${kind === "pos" ? "is-pos" : "is-neg"}`
        })
      );
      const pinGroup = el("g", {
        class: `dmm-probe-pin dmm-probe-pin-${kind}`,
        "data-drag-probe": kind
      });
      pinGroup.appendChild(
        el("circle", {
          cx: badgeX,
          cy: badgeY,
          r: 17,
          class: "dmm-probe-pin-hit"
        })
      );
      pinGroup.appendChild(
        el("circle", {
          cx: tipX,
          cy: tipY,
          r: 12,
          class: "dmm-probe-pin-hit"
        })
      );
      pinGroup.appendChild(
        el("line", {
          x1: badgeX,
          y1: badgeY,
          x2: tailX,
          y2: tailY,
          class: `dmm-probe-shaft ${kind === "pos" ? "is-pos" : "is-neg"}`
        })
      );
      pinGroup.appendChild(
        el("line", {
          x1: tipX,
          y1: tipY,
          x2: badgeX,
          y2: badgeY,
          class: `dmm-probe-needle ${kind === "pos" ? "is-pos" : "is-neg"}`
        })
      );
      pinGroup.appendChild(
        el("circle", {
          cx: tipX,
          cy: tipY,
          r: 4.5,
          class: `dmm-probe-tip ${kind === "pos" ? "is-pos" : "is-neg"}`
        })
      );
      pinGroup.appendChild(
        el("circle", {
          cx: badgeX,
          cy: badgeY,
          r: 10,
          class: kind === "pos" ? "dmm-pin-pos" : "dmm-pin-neg"
        })
      );
      pinGroup.appendChild(
        el(
          "text",
          {
            x: badgeX,
            y: badgeY + 3.5,
            "text-anchor": "middle",
            class: "dmm-pin-text"
          },
          kind === "pos" ? "+" : "\u2212"
        )
      );
      overlay.appendChild(pinGroup);
    };
    if (dmm.posPoint) {
      drawPin(dmm.posPoint, "pos", 16, -16);
    }
    if (dmm.negPoint) {
      const sameSpot = dmm.posPoint && pointsEqual(dmm.posPoint, dmm.negPoint);
      drawPin(
        dmm.negPoint,
        "neg",
        sameSpot ? -16 : -15,
        sameSpot ? 16 : -16
      );
    }
    if (probeDragPreview && probeDragPreview.snappedPoint) {
      const sp = toPx(probeDragPreview.snappedPoint);
      const kind = probeDragPreview.kind;
      overlay.appendChild(
        el("circle", {
          cx: sp.x,
          cy: sp.y,
          r: 12,
          class: `dmm-snap-reticle ${kind === "pos" ? "is-pos" : "is-neg"}`
        })
      );
    }
    return overlay;
  }
  function renderSchematic(svg2, state2) {
    const vb = state2.viewBox || { x: 0, y: 0, width: SVG_WIDTH, height: SVG_HEIGHT };
    svg2.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
    svg2.innerHTML = "";
    const {
      components,
      selectedId,
      pendingStart,
      hoverNode,
      activeTool,
      solveResult,
      showCurrentFlow,
      showLabels = true,
      dmm,
      dmmVisible,
      dmmMeasurement,
      probeDragPreview,
      isPanning
    } = state2;
    svg2.classList.remove("mode-select", "mode-delete", "mode-probe-branch", "is-panning");
    if (activeTool === "select") svg2.classList.add("mode-select");
    if (activeTool === "delete") svg2.classList.add("mode-delete");
    if (activeTool === "probe_branch") svg2.classList.add("mode-probe-branch");
    if (isPanning) svg2.classList.add("is-panning");
    const defs = el("defs");
    const halfCell = CELL / 2;
    const pattern = el("pattern", {
      id: "infinite-grid-pattern",
      width: CELL,
      height: CELL,
      x: PADDING - halfCell,
      y: PADDING - halfCell,
      patternUnits: "userSpaceOnUse"
    });
    pattern.appendChild(
      el("line", {
        x1: halfCell,
        y1: 0,
        x2: halfCell,
        y2: CELL,
        class: "grid-guide-line"
      })
    );
    pattern.appendChild(
      el("line", {
        x1: 0,
        y1: halfCell,
        x2: CELL,
        y2: halfCell,
        class: "grid-guide-line"
      })
    );
    pattern.appendChild(
      el("circle", {
        cx: halfCell,
        cy: halfCell,
        r: 2.05,
        class: "grid-dot"
      })
    );
    defs.appendChild(pattern);
    svg2.appendChild(defs);
    const gridGroup = el("g", { class: "grid-layer" });
    gridGroup.appendChild(
      el("rect", {
        x: vb.x - CELL,
        y: vb.y - CELL,
        width: vb.width + CELL * 2,
        height: vb.height + CELL * 2,
        fill: "url(#infinite-grid-pattern)"
      })
    );
    const originPx = toPx({ x: 0, y: 0 });
    if (originPx.x >= vb.x - 40 && originPx.x <= vb.x + vb.width + 40 && originPx.y >= vb.y - 40 && originPx.y <= vb.y + vb.height + 40) {
      gridGroup.appendChild(
        el("line", {
          x1: originPx.x - 10,
          y1: originPx.y,
          x2: originPx.x + 10,
          y2: originPx.y,
          class: "origin-crosshair"
        })
      );
      gridGroup.appendChild(
        el("line", {
          x1: originPx.x,
          y1: originPx.y - 10,
          x2: originPx.x,
          y2: originPx.y + 10,
          class: "origin-crosshair"
        })
      );
      gridGroup.appendChild(
        el(
          "text",
          {
            x: originPx.x + 6,
            y: originPx.y - 5,
            class: "origin-label"
          },
          "0,0"
        )
      );
    }
    svg2.appendChild(gridGroup);
    const compLayer = el("g", { class: "components-layer" });
    const wires = components.filter((c) => c.type === "wire");
    const active = components.filter(
      (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source" || c.type === "switch"
    );
    const grounds = components.filter((c) => c.type === "ground");
    const dmmDevices = components.filter((c) => c.type === "dmm");
    for (const w of wires) compLayer.appendChild(renderWire(w, w.id === selectedId));
    for (const c of active) {
      if (c.type === "resistor") {
        compLayer.appendChild(renderResistor(c, c.id === selectedId, showLabels !== false));
      } else if (c.type === "switch") {
        compLayer.appendChild(renderSwitch(c, c.id === selectedId, showLabels !== false));
      } else if (c.type === "current_source") {
        compLayer.appendChild(renderCurrentSource(c, c.id === selectedId, showLabels !== false));
      } else {
        compLayer.appendChild(renderVoltageSource(c, c.id === selectedId, showLabels !== false));
      }
    }
    for (const gComp of grounds) {
      compLayer.appendChild(renderGround(gComp, gComp.id === selectedId));
    }
    for (const dmmComp of dmmDevices) {
      compLayer.appendChild(
        renderDmmDevice(dmmComp, dmmComp.id === selectedId, dmmMeasurement, vb)
      );
    }
    const junctions = computeJunctionPoints(components);
    for (const j of junctions) {
      const p = toPx(j);
      compLayer.appendChild(
        el("circle", {
          cx: p.x,
          cy: p.y,
          r: 4.5,
          class: "junction-dot"
        })
      );
    }
    svg2.appendChild(compLayer);
    if (pendingStart && hoverNode && !pointsEqual(pendingStart, hoverNode)) {
      const p1 = toPx(pendingStart);
      const p2 = toPx(hoverNode);
      svg2.appendChild(
        el("line", {
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          class: "ghost-line"
        })
      );
    }
    if (solveResult && solveResult.ok) {
      svg2.appendChild(
        renderSolvedOverlays(
          solveResult,
          components,
          showCurrentFlow !== false
        )
      );
    }
    if (dmmVisible || dmmDevices.length > 0 || probeDragPreview) {
      svg2.appendChild(renderDmmOverlay(dmm, components, probeDragPreview, vb));
    }
    const nodesLayer = el("g", { class: "nodes-layer", "pointer-events": "none" });
    if (pendingStart) {
      const px = toPx(pendingStart);
      nodesLayer.appendChild(
        el("circle", {
          cx: px.x,
          cy: px.y,
          r: 5.2,
          class: "grid-dot active",
          "data-node-x": pendingStart.x,
          "data-node-y": pendingStart.y
        })
      );
    }
    if (hoverNode && (!pendingStart || !pointsEqual(hoverNode, pendingStart))) {
      const px = toPx(hoverNode);
      nodesLayer.appendChild(
        el("circle", {
          cx: px.x,
          cy: px.y,
          r: 4.3,
          class: "grid-dot active",
          "data-node-x": hoverNode.x,
          "data-node-y": hoverNode.y
        })
      );
    }
    svg2.appendChild(nodesLayer);
  }

  // src/viewport.js
  var MIN_ZOOM = 0.25;
  var MAX_ZOOM = 3;
  var BASE_VIEW_HEIGHT = 600;
  function clampZoom(zoom) {
    if (!Number.isFinite(zoom)) return 1;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom * 1e3) / 1e3));
  }
  function computeViewBox({
    centerX,
    centerY,
    zoom = 1,
    widthPx = 900,
    heightPx = 600
  }) {
    const safeZoom = clampZoom(zoom);
    const safeW = widthPx > 10 ? widthPx : 900;
    const safeH = heightPx > 10 ? heightPx : 600;
    const aspect = safeW / safeH;
    const height = BASE_VIEW_HEIGHT / safeZoom;
    const width = height * aspect;
    return {
      x: centerX - width / 2,
      y: centerY - height / 2,
      width,
      height
    };
  }
  function clientToWorld(clientX, clientY, rect, viewBox) {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: viewBox.x + viewBox.width / 2, y: viewBox.y + viewBox.height / 2 };
    }
    return {
      x: viewBox.x + (clientX - rect.left) / rect.width * viewBox.width,
      y: viewBox.y + (clientY - rect.top) / rect.height * viewBox.height
    };
  }
  function worldToClientOffset(worldX, worldY, rect, viewBox) {
    if (!rect || rect.width <= 0 || rect.height <= 0 || viewBox.width <= 0 || viewBox.height <= 0) {
      return { left: 0, top: 0 };
    }
    return {
      left: (worldX - viewBox.x) / viewBox.width * rect.width,
      top: (worldY - viewBox.y) / viewBox.height * rect.height
    };
  }
  function worldToGrid(worldX, worldY, padding, cell) {
    return {
      x: Math.round((worldX - padding) / cell),
      y: Math.round((worldY - padding) / cell)
    };
  }
  function zoomAtPoint({
    centerX,
    centerY,
    zoom,
    nextZoom,
    anchorWorldX,
    anchorWorldY
  }) {
    const oldZoom = clampZoom(zoom);
    const clampedNext = clampZoom(nextZoom);
    const ratio = oldZoom / clampedNext;
    return {
      zoom: clampedNext,
      centerX: anchorWorldX + (centerX - anchorWorldX) * ratio,
      centerY: anchorWorldY + (centerY - anchorWorldY) * ratio
    };
  }
  function computeCircuitCenterWorld(components, padding, cell, fallbackGrid = { x: 15, y: 10 }) {
    if (!Array.isArray(components) || components.length === 0) {
      return {
        x: padding + fallbackGrid.x * cell,
        y: padding + fallbackGrid.y * cell
      };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const include = (pt) => {
      if (!pt) return;
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    };
    for (const c of components) {
      if (c.type === "ground" || c.type === "dmm") {
        include(c.at);
      } else {
        include(c.from);
        include(c.to);
      }
    }
    if (!Number.isFinite(minX)) {
      return {
        x: padding + fallbackGrid.x * cell,
        y: padding + fallbackGrid.y * cell
      };
    }
    return {
      x: padding + (minX + maxX) / 2 * cell,
      y: padding + (minY + maxY) / 2 * cell
    };
  }
  function distanceToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function resolvePlacementPoint({
    worldX,
    worldY,
    components = [],
    padding = 36,
    cell = 32,
    zoom = 1
  }) {
    const zoomFactor = Math.min(1.5, Math.max(0.45, zoom));
    const gridPt = worldToGrid(worldX, worldY, padding, cell);
    const gridPx = {
      x: padding + gridPt.x * cell,
      y: padding + gridPt.y * cell
    };
    const distToGrid = Math.hypot(worldX - gridPx.x, worldY - gridPx.y);
    if (distToGrid <= 18 / zoomFactor && isPointConnectedToCircuit(components, gridPt)) {
      return gridPt;
    }
    let bestTerminal = null;
    let bestSegDist = 20 / zoomFactor;
    for (const c of components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        const gx = padding + c.at.x * cell;
        const gy = padding + c.at.y * cell;
        const d = Math.hypot(worldX - gx, worldY - (gy + 10));
        if (d <= 22 / zoomFactor && d < bestSegDist + 2) {
          bestSegDist = d;
          bestTerminal = { x: c.at.x, y: c.at.y };
        }
        continue;
      }
      if (c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source" || c.type === "switch" || c.type === "wire") {
        const ax = padding + c.from.x * cell;
        const ay = padding + c.from.y * cell;
        const bx = padding + c.to.x * cell;
        const by = padding + c.to.y * cell;
        const segDist = distanceToSegment(worldX, worldY, ax, ay, bx, by);
        if (segDist <= bestSegDist) {
          if (c.type === "wire" && isPointConnectedToCircuit(components, gridPt)) {
            bestSegDist = segDist;
            bestTerminal = gridPt;
          } else {
            const distA = Math.hypot(worldX - ax, worldY - ay);
            const distB = Math.hypot(worldX - bx, worldY - by);
            bestSegDist = segDist;
            bestTerminal = distA <= distB ? { x: c.from.x, y: c.from.y } : { x: c.to.x, y: c.to.y };
          }
        }
      }
    }
    if (bestTerminal) {
      return bestTerminal;
    }
    return gridPt;
  }

  // src/storage.js
  var STORAGE_KEY = "nodal_circuit_lab_saves_v1";
  function cloneData(value) {
    return JSON.parse(JSON.stringify(value));
  }
  var memoryStore = /* @__PURE__ */ new Map();
  var fallbackStorage = {
    getItem: (key) => memoryStore.has(key) ? memoryStore.get(key) : null,
    setItem: (key, value) => memoryStore.set(key, String(value))
  };
  function getDefaultStorage() {
    if (typeof window === "undefined") return fallbackStorage;
    try {
      const ls = window.localStorage;
      if (ls && typeof ls.getItem === "function" && typeof ls.setItem === "function") {
        return ls;
      }
    } catch {
    }
    return fallbackStorage;
  }
  function loadSavedCircuits(storage = getDefaultStorage()) {
    if (!storage) return [];
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item) => item && typeof item.id === "string" && typeof item.name === "string").sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    } catch {
      return [];
    }
  }
  function persistCircuits(storage, records) {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      try {
        fallbackStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      } catch {
      }
    }
  }
  function saveNewCircuit({ name, components, dmm }, storage = getDefaultStorage()) {
    const trimmed = (name || "").trim();
    if (!trimmed) {
      return { ok: false, error: "Enter a circuit name to save." };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: `cir_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      components: cloneData(components || []),
      dmm: dmm ? cloneData(dmm) : null,
      updatedAt: now
    };
    const existing = loadSavedCircuits(storage);
    const next = [record, ...existing];
    persistCircuits(storage, next);
    return { ok: true, record, records: next };
  }
  function updateSavedCircuit(id, { name, components, dmm }, storage = getDefaultStorage()) {
    const existing = loadSavedCircuits(storage);
    const target = existing.find((item) => item.id === id);
    if (!target) {
      return { ok: false, error: "Saved circuit was not found." };
    }
    const trimmed = (name || "").trim();
    if (!trimmed) {
      return { ok: false, error: "Enter a circuit name before updating." };
    }
    const updated = {
      ...target,
      name: trimmed,
      components: cloneData(components || []),
      dmm: dmm ? cloneData(dmm) : null,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const next = [updated, ...existing.filter((item) => item.id !== id)];
    persistCircuits(storage, next);
    return { ok: true, record: updated, records: next };
  }
  function deleteSavedCircuit(id, storage = getDefaultStorage()) {
    const existing = loadSavedCircuits(storage);
    const next = existing.filter((item) => item.id !== id);
    persistCircuits(storage, next);
    return next;
  }

  // src/main.js
  function createParallelPreset() {
    return [
      { id: "V1", type: "voltage_source", from: { x: 10, y: 12 }, to: { x: 10, y: 8 }, value: 12 },
      { id: "W1", type: "wire", from: { x: 10, y: 8 }, to: { x: 20, y: 8 } },
      { id: "R1", type: "resistor", from: { x: 16, y: 8 }, to: { x: 16, y: 12 }, value: 100 },
      { id: "R2", type: "resistor", from: { x: 20, y: 8 }, to: { x: 20, y: 12 }, value: 200 },
      { id: "W2", type: "wire", from: { x: 20, y: 12 }, to: { x: 10, y: 12 } },
      { id: "G1", type: "ground", at: { x: 10, y: 12 } }
    ];
  }
  var TOOL_HINTS = {
    select: "Click any component on the grid to select, drag, or click a Switch to toggle ON/OFF.",
    voltage_source: "Click start (\u2212) node, then any end (+) node to place a DC voltage source.",
    current_source: "Click start (tail) node, then any end (arrow) node to place a DC current source.",
    resistor: "Click start node, then any end node to place a resistor.",
    wire: "Click start node, then any end node to attach a wire at any angle.",
    switch: "Click start node, then any end node to place an ON/OFF switch. Click the switch on grid to toggle.",
    ground: "Click any grid node to place a Ground (0 V) reference.",
    dmm: "Digital Multimeter open on right. Rotate dial (\u03A9 / V / A) and drag Red (+) & Black (\u2212) probes onto the circuit.",
    delete: "Click any component on the grid to remove it.",
    probe_pos: "Click any circuit node on the grid to place the Red (+) probe.",
    probe_neg: "Click any circuit node on the grid to place the Black (\u2212) probe.",
    probe_branch: "Click any resistor or DC source on the grid to measure its current."
  };
  var DIAL_ANGLES = {
    resistance: -52,
    voltage: 0,
    current: 52
  };
  var DIAL_ORDER = ["resistance", "voltage", "current"];
  var starterComponents = createStarterCircuit();
  var initialDmm = {
    mode: "voltage",
    posPoint: null,
    negPoint: null,
    branchId: null
  };
  var THEME_STORAGE_KEY = "circuits_hub_theme_v1";
  function loadSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {
    }
    return "light";
  }
  var state = {
    components: starterComponents,
    activeTool: "select",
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
      selectedId: null
    }),
    savedCircuits: loadSavedCircuits(),
    activeSaveId: null,
    hasUnsavedChanges: false,
    saveError: "",
    saveNotice: "",
    zoom: 1,
    cameraCenter: computeCircuitCenterWorld(starterComponents, PADDING, CELL),
    showCurrentFlow: true,
    showLabels: true,
    theme: loadSavedTheme()
  };
  var canvasFrame = document.querySelector(".canvas-frame");
  var svg = document.getElementById("circuit-svg");
  var nodeHoverTooltip = document.getElementById("node-hover-tooltip");
  var toolButtons = Array.from(document.querySelectorAll(".tool-btn"));
  var dmmToolBtn = document.querySelector('.tool-btn[data-tool="dmm"]');
  var toolHint = document.getElementById("tool-hint");
  var gridSizeMeta = document.getElementById("grid-size-meta");
  var componentCount = document.getElementById("component-count");
  var themeLightBtn = document.getElementById("theme-light-btn");
  var themeDarkBtn = document.getElementById("theme-dark-btn");
  var themeSwitchBtn = document.getElementById("theme-switch-btn");
  var labelsToggleBtn = document.getElementById("labels-toggle-btn");
  var headerStatus = document.getElementById("header-status");
  var headerStatusText = document.getElementById("header-status-text");
  var footerNodes = document.getElementById("footer-nodes");
  var footerBranches = document.getElementById("footer-branches");
  var zoomOutBtn = document.getElementById("zoom-out-btn");
  var zoomInBtn = document.getElementById("zoom-in-btn");
  var zoomResetBtn = document.getElementById("zoom-reset-btn");
  var centerViewBtn = document.getElementById("center-view-btn");
  var flowToggleBtn = document.getElementById("flow-toggle-btn");
  var undoBtn = document.getElementById("undo-btn");
  var redoBtn = document.getElementById("redo-btn");
  var deleteAllBtn = document.getElementById("delete-all-btn");
  var inspectorEmpty = document.getElementById("inspector-empty");
  var inspectorForm = document.getElementById("inspector-form");
  var inspId = document.getElementById("insp-id");
  var inspType = document.getElementById("insp-type");
  var inspCoords = document.getElementById("insp-coords");
  var inspValueGroup = document.getElementById("insp-value-group");
  var inspValueLabel = document.getElementById("insp-value-label");
  var inspValueInput = document.getElementById("insp-value");
  var inspUnit = document.getElementById("insp-unit");
  var inspFlipBtn = document.getElementById("insp-flip-btn");
  var inspSwitchBtn = document.getElementById("insp-switch-btn");
  var inspDeleteBtn = document.getElementById("insp-delete-btn");
  var saveNameInput = document.getElementById("save-name-input");
  var saveNewBtn = document.getElementById("save-new-btn");
  var updateSavedBtn = document.getElementById("update-saved-btn");
  var saveErrorEl = document.getElementById("save-error");
  var saveStatusEl = document.getElementById("save-status");
  var savedEmptyEl = document.getElementById("saved-empty");
  var savedListEl = document.getElementById("saved-list");
  var stopBtn = document.getElementById("stop-btn");
  var runBtn = document.getElementById("run-btn");
  var presetSeriesBtn = document.getElementById("preset-series-btn");
  var presetParallelBtn = document.getElementById("preset-parallel-btn");
  var clearGridBtn = document.getElementById("clear-grid-btn");
  var solveStatus = document.getElementById("solve-status");
  var errorBanner = document.getElementById("error-banner");
  var resultsEmpty = document.getElementById("results-empty");
  var resultsContent = document.getElementById("results-content");
  var nodesTbody = document.getElementById("nodes-tbody");
  var resistorVoltagesCard = document.getElementById("resistor-voltages-card");
  var resistorVoltagesTbody = document.getElementById("resistor-voltages-tbody");
  var branchesTbody = document.getElementById("branches-tbody");
  var printedOutput = document.getElementById("printed-output");
  var copyOutputBtn = document.getElementById("copy-output-btn");
  var dmmPanel = document.getElementById("dmm-panel");
  var dmmCloseBtn = document.getElementById("dmm-close-btn");
  var dmmModeButtons = Array.from(document.querySelectorAll(".dmm-mode-btn"));
  var dmmTickArcs = Array.from(document.querySelectorAll(".dmm-tick-arc"));
  var dmmDialKnob = document.getElementById("dmm-dial-knob");
  var dmmModeLabel = document.getElementById("dmm-mode-label");
  var dmmLcdModeBadge = document.getElementById("dmm-lcd-mode-badge");
  var dmmHoldBadge = document.getElementById("dmm-hold-badge");
  var dmmHoldBtn = document.getElementById("dmm-hold-btn");
  var dmmLcdScreen = document.querySelector(".dmm-lcd-screen");
  var dmmReading = document.getElementById("dmm-reading");
  var dmmUnit = document.getElementById("dmm-unit");
  var dmmSubtitle = document.getElementById("dmm-subtitle");
  var dmmRedSlot = document.getElementById("dmm-red-slot");
  var dmmBlackSlot = document.getElementById("dmm-black-slot");
  var dmmRedProbeHandle = document.getElementById("dmm-red-probe-handle");
  var dmmBlackProbeHandle = document.getElementById("dmm-black-probe-handle");
  var dmmDetachPosBtn = document.getElementById("dmm-detach-pos-btn");
  var dmmDetachNegBtn = document.getElementById("dmm-detach-neg-btn");
  var dmmPosCoords = document.getElementById("dmm-pos-coords");
  var dmmNegCoords = document.getElementById("dmm-neg-coords");
  var dmmSwapBtn = document.getElementById("dmm-swap-btn");
  var dmmBranchBtn = document.getElementById("dmm-branch-btn");
  var dmmBranchControls = document.getElementById("dmm-branch-controls");
  var dmmBranchSelect = document.getElementById("dmm-branch-select");
  var dmmDisconnectBtn = document.getElementById("dmm-disconnect-btn");
  var dmmDragProbe = document.getElementById("dmm-drag-probe");
  var dmmHoverPopover = document.getElementById("dmm-hover-popover");
  var dmmPopTitle = document.getElementById("dmm-pop-title");
  var dmmPopMode = document.getElementById("dmm-pop-mode");
  var dmmPopReading = document.getElementById("dmm-pop-reading");
  var dmmPopUnit = document.getElementById("dmm-pop-unit");
  var dmmPopSubtitle = document.getElementById("dmm-pop-subtitle");
  var dmmPopProbes = document.getElementById("dmm-pop-probes");
  var dmmPopHint = document.getElementById("dmm-pop-hint");
  var compHoverPopover = document.getElementById("comp-hover-popover");
  var compPopTitle = document.getElementById("comp-pop-title");
  var compPopValue = document.getElementById("comp-pop-value");
  var compPopVoltage = document.getElementById("comp-pop-voltage");
  var compPopCurrent = document.getElementById("comp-pop-current");
  var compPopMeta = document.getElementById("comp-pop-meta");
  function nextComponentId(prefix) {
    const used = new Set(state.components.map((c) => c.id));
    let idx = 1;
    while (used.has(`${prefix}${idx}`)) {
      idx++;
    }
    return `${prefix}${idx}`;
  }
  function setTool(tool) {
    if (tool === "dmm" || tool === "probe_pos" || tool === "probe_neg" || tool === "probe_branch") {
      state.dmmClosedByUser = false;
    }
    state.activeTool = tool;
    state.pendingStart = null;
    updateUI();
  }
  function markModified() {
    state.saveNotice = "";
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
  var pendingValueSnapshot = null;
  function getSnapshot() {
    return {
      components: state.components,
      dmm: state.dmm,
      selectedId: state.selectedId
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
          mode: "voltage",
          posPoint: null,
          negPoint: null,
          branchId: null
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
    if (state.components.length === 0 && !state.dmm.posPoint && !state.dmm.negPoint && !state.dmm.branchId) {
      return;
    }
    state.components = [];
    state.selectedId = null;
    state.pendingStart = null;
    state.activeSaveId = null;
    state.hasUnsavedChanges = false;
    state.saveError = "";
    state.saveNotice = "";
    saveNameInput.value = "";
    state.dmm = {
      mode: state.dmm.mode,
      posPoint: null,
      negPoint: null,
      branchId: null
    };
    invalidateResults();
    commitHistory();
    updateUI();
  }
  var probeDrag = null;
  var dialDrag = null;
  function isDmmSelected() {
    const selectedComp = state.components.find((c) => c.id === state.selectedId);
    return Boolean(
      probeDrag || state.activeTool === "dmm" || state.activeTool === "probe_pos" || state.activeTool === "probe_neg" || state.activeTool === "probe_branch" || selectedComp && selectedComp.type === "dmm"
    );
  }
  function getEffectiveDmmState() {
    if (!probeDrag || !probeDrag.isOverSvg) {
      return state.dmm;
    }
    if (state.dmm.mode === "current" && probeDrag.snappedBranchId) {
      const branchComp = state.components.find(
        (c) => c.id === probeDrag.snappedBranchId
      );
      const solved = solveCircuit(state.components);
      const solvedBranch = solved.ok ? solved.branches.find((b) => b.id === probeDrag.snappedBranchId) : null;
      return {
        ...state.dmm,
        branchId: probeDrag.snappedBranchId,
        posPoint: solvedBranch ? { ...solvedBranch.directionFromPoint } : branchComp ? { ...branchComp.from } : state.dmm.posPoint,
        negPoint: solvedBranch ? { ...solvedBranch.directionToPoint } : branchComp ? { ...branchComp.to } : state.dmm.negPoint
      };
    }
    if (!probeDrag.snappedPoint) {
      return state.dmm;
    }
    const next = {
      ...state.dmm,
      branchId: null
    };
    if (probeDrag.kind === "pos") {
      next.posPoint = { ...probeDrag.snappedPoint };
    } else {
      next.negPoint = { ...probeDrag.snappedPoint };
    }
    return next;
  }
  var dmmSettleStartMs = null;
  var dmmSettleTick = 0;
  var dmmSettleTimer = null;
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
        isRunning: false
      });
    }
    if (state.dmmHold && state.dmmHeldMeasurement) {
      return state.dmmHeldMeasurement;
    }
    const hasAnyTarget = Boolean(
      effectiveDmm.posPoint || effectiveDmm.negPoint || effectiveDmm.branchId
    );
    if (!hasAnyTarget) {
      const restingUnits = { voltage: "V", resistance: "\u03A9", current: "A" };
      return {
        ok: false,
        idle: true,
        display: "0.000",
        unit: restingUnits[effectiveDmm.mode] || "V",
        subtitle: "Drag Red (+) & Black (\u2212) probes to circuit"
      };
    }
    const exact = measureMultimeter(state.components, effectiveDmm, {
      requireRunning: true,
      isRunning: true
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
      isDmmSelected() || !state.dmmClosedByUser && hasAttachedProbes(getEffectiveDmmState())
    );
  }
  function isDmmOverlayVisible() {
    return Boolean(
      isDmmSelected() || hasAttachedProbes(getEffectiveDmmState())
    );
  }
  var panState = null;
  function getViewBox() {
    const rect = svg.getBoundingClientRect();
    return computeViewBox({
      centerX: state.cameraCenter.x,
      centerY: state.cameraCenter.y,
      zoom: state.zoom,
      widthPx: rect.width || 900,
      heightPx: rect.height || 580
    });
  }
  function getRenderState() {
    const effectiveDmm = getEffectiveDmmState();
    const measurement = getDmmReadout(effectiveDmm);
    const probeDragPreview = probeDrag && probeDrag.isOverSvg ? {
      kind: probeDrag.kind,
      snappedPoint: probeDrag.snappedPoint,
      snappedBranchId: probeDrag.snappedBranchId
    } : null;
    return {
      ...state,
      viewBox: getViewBox(),
      isPanning: Boolean(panState && panState.moved),
      dmm: effectiveDmm,
      dmmVisible: isDmmOverlayVisible(),
      dmmMeasurement: measurement,
      probeDragPreview
    };
  }
  function selectComponent(id) {
    state.selectedId = id;
    const selectedComp = state.components.find((c) => c.id === id);
    if (selectedComp && selectedComp.type === "dmm") {
      state.dmmClosedByUser = false;
    }
    updateInspector();
    updateDmmPanel();
    renderSchematic(svg, getRenderState());
  }
  function removeComponent(id) {
    state.components = state.components.filter((c) => c.id !== id);
    if (state.selectedId === id) {
      state.selectedId = null;
    }
    if (state.dmm.branchId === id) {
      const nextBranch = state.components.find(
        (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source"
      );
      state.dmm.branchId = nextBranch ? nextBranch.id : null;
    }
    invalidateResults();
    commitHistory();
    updateUI();
  }
  function placeTwoTerminal(type, from, to) {
    if (pointsEqual(from, to)) return;
    const exists = state.components.some(
      (c) => c.type === type && (pointsEqual(c.from, from) && pointsEqual(c.to, to) || pointsEqual(c.from, to) && pointsEqual(c.to, from))
    );
    if (exists) return;
    let comp;
    if (type === "voltage_source") {
      comp = {
        id: nextComponentId("V"),
        type,
        from: { ...from },
        to: { ...to },
        value: 10
      };
    } else if (type === "current_source") {
      comp = {
        id: nextComponentId("I"),
        type,
        from: { ...from },
        to: { ...to },
        value: 0.01
      };
    } else if (type === "resistor") {
      comp = {
        id: nextComponentId("R"),
        type,
        from: { ...from },
        to: { ...to },
        value: 100
      };
    } else if (type === "switch") {
      comp = {
        id: nextComponentId("S"),
        type: "switch",
        from: { ...from },
        to: { ...to },
        closed: true
      };
    } else {
      comp = {
        id: nextComponentId("W"),
        type: "wire",
        from: { ...from },
        to: { ...to }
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
      (c) => c.id === compId && c.type === "switch"
    );
    if (!target) return;
    flushPendingValueCommit();
    const beforeSnapshot = getSnapshot();
    const nextClosed = target.closed === false;
    state.components = state.components.map(
      (c) => c.id === compId ? { ...c, closed: nextClosed } : c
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
      (c) => c.type === "ground" && pointsEqual(c.at, at)
    );
    if (exists) return;
    const comp = {
      id: nextComponentId("G"),
      type: "ground",
      at: { ...at }
    };
    state.components.push(comp);
    state.selectedId = comp.id;
    invalidateResults();
    commitHistory();
    updateUI();
  }
  function placeDmmDevice(at) {
    const existing = state.components.find(
      (c) => c.type === "dmm" && pointsEqual(c.at, at)
    );
    if (existing) {
      state.selectedId = existing.id;
      state.activeTool = "select";
      updateUI();
      return;
    }
    const comp = {
      id: nextComponentId("DMM"),
      type: "dmm",
      at: { ...at }
    };
    state.components.push(comp);
    state.selectedId = comp.id;
    state.activeTool = "select";
    if (isPointConnectedToCircuit(state.components, at) && (!state.dmm.negPoint || !pointsEqual(state.dmm.negPoint, at))) {
      state.dmm.posPoint = { ...at };
    }
    invalidateResults();
    commitHistory();
    updateUI();
  }
  function updateToolbar() {
    for (const btn of toolButtons) {
      const active = btn.dataset.tool === state.activeTool;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    toolHint.textContent = TOOL_HINTS[state.activeTool] || "";
  }
  function updateInspector() {
    const comp = state.components.find((c) => c.id === state.selectedId);
    if (!comp) {
      inspectorEmpty.hidden = false;
      inspectorForm.hidden = true;
      return;
    }
    inspectorEmpty.hidden = true;
    inspectorForm.hidden = false;
    inspId.textContent = comp.id;
    const typeNames = {
      voltage_source: "DC Voltage Source",
      current_source: "DC Current Source",
      resistor: "Resistor",
      wire: "Wire",
      switch: "Switch (SPST)",
      ground: "Ground Reference",
      dmm: "Digital Multimeter"
    };
    inspType.textContent = typeNames[comp.type] || comp.type;
    if (comp.type === "ground") {
      inspCoords.textContent = `Node (${comp.at.x}, ${comp.at.y}) \xB7 0 V reference`;
    } else if (comp.type === "dmm") {
      inspCoords.textContent = `Placed at (${comp.at.x}, ${comp.at.y}) \xB7 Instrument`;
    } else if (comp.type === "voltage_source") {
      inspCoords.textContent = `\u2212(${comp.from.x}, ${comp.from.y}) \u2192 +(${comp.to.x}, ${comp.to.y})`;
    } else if (comp.type === "current_source") {
      inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) \u2192 (${comp.to.x}, ${comp.to.y}) \xB7 Arrow`;
    } else if (comp.type === "switch") {
      const stateTxt = comp.closed !== false ? "ON (Closed)" : "OFF (Open)";
      inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) \u2192 (${comp.to.x}, ${comp.to.y}) \xB7 ${stateTxt}`;
    } else {
      inspCoords.textContent = `(${comp.from.x}, ${comp.from.y}) \u2192 (${comp.to.x}, ${comp.to.y})`;
    }
    if (comp.type === "voltage_source" || comp.type === "current_source" || comp.type === "resistor") {
      inspValueGroup.hidden = false;
      const isVoltage = comp.type === "voltage_source";
      const isCurrent = comp.type === "current_source";
      inspValueLabel.textContent = isVoltage ? "Voltage (V)" : isCurrent ? "Current (A)" : "Resistance (\u03A9)";
      inspUnit.textContent = isVoltage ? "V" : isCurrent ? "A" : "\u03A9";
      inspValueInput.min = isVoltage || isCurrent ? "" : "0.001";
      if (document.activeElement !== inspValueInput) {
        inspValueInput.value = String(comp.value);
      }
      inspFlipBtn.hidden = !(isVoltage || isCurrent);
      if (isCurrent) {
        inspFlipBtn.textContent = "Flip Direction (\u2192)";
      } else if (isVoltage) {
        inspFlipBtn.textContent = "Flip Polarity (+/\u2212)";
      }
    } else {
      inspValueGroup.hidden = true;
      inspFlipBtn.hidden = true;
    }
    if (inspSwitchBtn) {
      if (comp.type === "switch") {
        inspSwitchBtn.hidden = false;
        inspSwitchBtn.textContent = comp.closed !== false ? "Turn Switch OFF" : "Turn Switch ON";
      } else {
        inspSwitchBtn.hidden = true;
      }
    }
  }
  function createNodeBadge(nodeId) {
    const span = document.createElement("span");
    let badgeClass = "node-badge-other";
    if (nodeId === "GND") badgeClass = "node-badge-gnd";
    else if (nodeId === "N1") badgeClass = "node-badge-n1";
    else if (nodeId === "N2") badgeClass = "node-badge-n2";
    span.className = `node-badge ${badgeClass}`;
    span.textContent = nodeId;
    return span;
  }
  function updateResultsPanel() {
    const res = state.solveResult;
    const activeBranchCount = state.components.filter(
      (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source"
    ).length;
    stopBtn.disabled = !res;
    if (!res) {
      headerStatus.className = `header-status ${state.stopped ? "is-stopped" : "is-idle"}`;
      headerStatusText.textContent = state.stopped ? "Stopped" : "Ready";
      footerNodes.textContent = "0";
      footerBranches.textContent = String(activeBranchCount);
      solveStatus.className = "solve-status status-idle";
      solveStatus.textContent = state.stopped ? "\u25A0 Stopped \xB7 Press Run to solve" : "Ready \xB7 Press Run to solve";
      errorBanner.hidden = true;
      resultsEmpty.hidden = false;
      resultsContent.hidden = true;
      return;
    }
    if (!res.ok) {
      headerStatus.className = "header-status is-error";
      headerStatusText.textContent = "Error";
      footerNodes.textContent = "0";
      footerBranches.textContent = String(activeBranchCount);
      solveStatus.className = "solve-status status-error";
      solveStatus.textContent = "\u2716 Solver Error";
      errorBanner.hidden = false;
      errorBanner.textContent = res.error;
      resultsEmpty.hidden = true;
      resultsContent.hidden = true;
      return;
    }
    headerStatus.className = "header-status is-solved";
    headerStatusText.textContent = "Solved";
    footerNodes.textContent = String(res.nodes.length);
    footerBranches.textContent = String(res.branches.length);
    solveStatus.className = "solve-status status-solved";
    solveStatus.textContent = `\u25CF Solved \xB7 ${res.nodes.length} nodes \xB7 ${res.branches.length} branches`;
    errorBanner.hidden = true;
    resultsEmpty.hidden = true;
    resultsContent.hidden = false;
    nodesTbody.innerHTML = "";
    for (const n of res.nodes) {
      const tr = document.createElement("tr");
      const tdId = document.createElement("td");
      tdId.appendChild(createNodeBadge(n.id));
      const tdVal = document.createElement("td");
      tdVal.className = "num-col";
      tdVal.textContent = formatVoltage(n.voltage);
      tr.append(tdId, tdVal);
      nodesTbody.appendChild(tr);
    }
    const resistorBranches = res.branches.filter((b) => b.type === "resistor");
    resistorVoltagesTbody.innerHTML = "";
    resistorVoltagesCard.hidden = resistorBranches.length === 0;
    for (const b of resistorBranches) {
      const tr = document.createElement("tr");
      const tdId = document.createElement("td");
      tdId.textContent = b.id;
      const tdAcross = document.createElement("td");
      tdAcross.append(
        createNodeBadge(b.directionFromNode),
        document.createTextNode(" \u2192 "),
        createNodeBadge(b.directionToNode)
      );
      const tdVolt = document.createElement("td");
      tdVolt.className = "num-col";
      tdVolt.title = `${b.value} \u03A9`;
      tdVolt.textContent = formatVoltage(b.voltage);
      tr.append(tdId, tdAcross, tdVolt);
      resistorVoltagesTbody.appendChild(tr);
    }
    branchesTbody.innerHTML = "";
    for (const b of res.branches) {
      const tr = document.createElement("tr");
      const tdId = document.createElement("td");
      tdId.textContent = b.id;
      const tdDir = document.createElement("td");
      const arrow = document.createTextNode(" \u2192 ");
      tdDir.append(
        createNodeBadge(b.directionFromNode),
        arrow,
        createNodeBadge(b.directionToNode)
      );
      const tdCur = document.createElement("td");
      tdCur.className = "num-col";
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
    if (offset.left < 0 || offset.left > svgRect.width || offset.top < 0 || offset.top > svgRect.height) {
      nodeHoverTooltip.hidden = true;
      return;
    }
    const leftPx = svgRect.left - frameRect.left + offset.left;
    const topPx = svgRect.top - frameRect.top + offset.top;
    nodeHoverTooltip.style.left = `${leftPx}px`;
    nodeHoverTooltip.style.top = `${topPx}px`;
    nodeHoverTooltip.hidden = false;
    if (info.solved) {
      nodeHoverTooltip.className = `node-hover-tooltip${info.nodeId === "GND" ? " is-ground" : ""}`;
      nodeHoverTooltip.innerHTML = "";
      const idSpan = document.createElement("span");
      idSpan.className = "node-tip-id";
      idSpan.textContent = info.nodeId;
      const sep = document.createElement("span");
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "\xB7";
      const valSpan = document.createElement("span");
      valSpan.className = "node-tip-val";
      valSpan.textContent = info.formattedVoltage;
      const coordsSpan = document.createElement("span");
      coordsSpan.className = "node-tip-coords";
      coordsSpan.textContent = `(${state.hoverNode.x}, ${state.hoverNode.y})`;
      nodeHoverTooltip.append(idSpan, sep, valSpan, coordsSpan);
    } else {
      nodeHoverTooltip.className = "node-hover-tooltip is-error";
      nodeHoverTooltip.textContent = `(${state.hoverNode.x}, ${state.hoverNode.y}) \xB7 Add Ground to solve`;
    }
  }
  function updateMeta() {
    gridSizeMeta.textContent = "Infinite grid";
    const n = state.components.length;
    componentCount.textContent = `${n} ${n === 1 ? "item" : "items"}`;
    updateNodeHoverTooltip();
  }
  function formatSavedTimestamp(isoString) {
    if (!isoString) return "";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(void 0, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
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
      saveErrorEl.textContent = "";
    }
    if (state.saveNotice) {
      saveStatusEl.className = "save-status is-saved";
      saveStatusEl.textContent = state.saveNotice;
    } else if (activeSave) {
      if (state.hasUnsavedChanges) {
        saveStatusEl.className = "save-status is-dirty";
        saveStatusEl.textContent = `Editing: ${activeSave.name} \xB7 Unsaved changes`;
      } else {
        saveStatusEl.className = "save-status is-saved";
        saveStatusEl.textContent = `Loaded: ${activeSave.name}`;
      }
    } else {
      saveStatusEl.className = "save-status";
      saveStatusEl.textContent = "Unsaved workspace";
    }
    if (state.savedCircuits.length === 0) {
      savedEmptyEl.hidden = false;
      savedListEl.hidden = true;
      savedListEl.innerHTML = "";
      return;
    }
    savedEmptyEl.hidden = true;
    savedListEl.hidden = false;
    savedListEl.innerHTML = "";
    for (const item of state.savedCircuits) {
      const li = document.createElement("li");
      li.className = `saved-item${item.id === state.activeSaveId ? " is-active" : ""}`;
      li.dataset.saveId = item.id;
      const main = document.createElement("div");
      main.className = "saved-item-main";
      const nameEl = document.createElement("div");
      nameEl.className = "saved-item-name";
      nameEl.textContent = item.name;
      nameEl.title = item.name;
      const metaEl = document.createElement("div");
      metaEl.className = "saved-item-meta";
      const count = Array.isArray(item.components) ? item.components.length : 0;
      const countText = `${count} ${count === 1 ? "item" : "items"}`;
      const timeText = formatSavedTimestamp(item.updatedAt);
      metaEl.textContent = timeText ? `${countText} \xB7 ${timeText}` : countText;
      main.append(nameEl, metaEl);
      const actions = document.createElement("div");
      actions.className = "saved-item-actions";
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "text-action-btn";
      loadBtn.dataset.action = "load";
      loadBtn.dataset.saveId = item.id;
      loadBtn.textContent = "Load";
      loadBtn.setAttribute("aria-label", `Load ${item.name}`);
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "text-action-btn danger-text";
      delBtn.dataset.action = "delete";
      delBtn.dataset.saveId = item.id;
      delBtn.textContent = "Delete";
      delBtn.setAttribute("aria-label", `Delete ${item.name}`);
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
      voltage: "DC Volts",
      current: "DC Amps",
      resistance: "Resistance"
    };
    const lcdBadges = {
      voltage: "DC V",
      current: "DC A",
      resistance: "OHMS \u03A9"
    };
    dmmModeLabel.textContent = modeLabels[effectiveDmm.mode] || "";
    dmmLcdModeBadge.textContent = lcdBadges[effectiveDmm.mode] || "";
    for (const btn of dmmModeButtons) {
      btn.setAttribute(
        "aria-pressed",
        btn.dataset.dmmMode === effectiveDmm.mode ? "true" : "false"
      );
    }
    for (const arc of dmmTickArcs) {
      arc.classList.toggle("is-active", arc.dataset.tickMode === effectiveDmm.mode);
    }
    const dialIdx = Math.max(0, DIAL_ORDER.indexOf(effectiveDmm.mode));
    if (!dialDrag) {
      dmmDialKnob.style.setProperty(
        "--dial-angle",
        `${DIAL_ANGLES[effectiveDmm.mode] ?? 0}deg`
      );
    }
    dmmDialKnob.setAttribute("aria-valuenow", String(dialIdx));
    dmmDialKnob.setAttribute("aria-valuetext", modeLabels[effectiveDmm.mode] || "DC Volts");
    dmmHoldBtn.setAttribute("aria-pressed", state.dmmHold ? "true" : "false");
    dmmHoldBadge.hidden = !state.dmmHold;
    dmmRedProbeHandle.setAttribute(
      "aria-pressed",
      state.activeTool === "probe_pos" ? "true" : "false"
    );
    dmmBlackProbeHandle.setAttribute(
      "aria-pressed",
      state.activeTool === "probe_neg" ? "true" : "false"
    );
    const hasPos = Boolean(effectiveDmm.posPoint);
    const hasNeg = Boolean(effectiveDmm.negPoint);
    dmmRedSlot.classList.toggle("is-attached", hasPos);
    dmmBlackSlot.classList.toggle("is-attached", hasNeg);
    dmmDetachPosBtn.hidden = !state.dmm.posPoint;
    dmmDetachNegBtn.hidden = !state.dmm.negPoint;
    dmmPosCoords.textContent = effectiveDmm.posPoint ? `(${effectiveDmm.posPoint.x},${effectiveDmm.posPoint.y})` : "Dock";
    dmmNegCoords.textContent = effectiveDmm.negPoint ? `(${effectiveDmm.negPoint.x},${effectiveDmm.negPoint.y})` : "Dock";
    const isBranchMode = effectiveDmm.mode === "current";
    dmmBranchControls.hidden = !isBranchMode;
    const branches = state.components.filter(
      (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source"
    );
    dmmBranchBtn.disabled = branches.length === 0;
    dmmBranchSelect.innerHTML = "";
    if (branches.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No branches";
      dmmBranchSelect.appendChild(opt);
      dmmBranchSelect.disabled = true;
    } else {
      dmmBranchSelect.disabled = false;
      const probePairOpt = document.createElement("option");
      probePairOpt.value = "";
      probePairOpt.textContent = "\u2014 Use Probes / Pick Branch \u2014";
      if (!effectiveDmm.branchId) probePairOpt.selected = true;
      dmmBranchSelect.appendChild(probePairOpt);
      if (state.dmm.branchId && !branches.some((b) => b.id === state.dmm.branchId)) {
        state.dmm.branchId = null;
      }
      for (const b of branches) {
        const opt = document.createElement("option");
        opt.value = b.id;
        const valText = b.type === "current_source" ? formatCurrent(b.value) : `${b.value} ${b.type === "voltage_source" ? "V" : "\u03A9"}`;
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
      dmmLcdScreen.classList.toggle("is-settling", Boolean(measurement.settling));
    }
  }
  function showDmmPopover(anchorEl, titleText, hintText) {
    if (!anchorEl) return;
    const measurement = getDmmReadout();
    const modeLabels = {
      voltage: "DC Volts",
      current: "DC Amps",
      resistance: "Resistance"
    };
    dmmPopTitle.textContent = titleText || "Digital Multimeter";
    dmmPopMode.textContent = modeLabels[state.dmm.mode] || "";
    dmmPopReading.textContent = measurement.display;
    dmmPopUnit.textContent = measurement.unit;
    dmmPopSubtitle.textContent = measurement.subtitle;
    if (state.dmm.mode === "current" && state.dmm.branchId) {
      dmmPopProbes.textContent = `Branch: ${state.dmm.branchId}`;
    } else {
      const posTxt = state.dmm.posPoint ? `(${state.dmm.posPoint.x}, ${state.dmm.posPoint.y})` : "Dock";
      const negTxt = state.dmm.negPoint ? `(${state.dmm.negPoint.x}, ${state.dmm.negPoint.y})` : "Dock";
      dmmPopProbes.textContent = `Red ${posTxt} \xB7 Black ${negTxt}`;
    }
    dmmPopHint.textContent = hintText || "Click to open Digital Multimeter on right";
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
    if (!info.found || info.type === "dmm") {
      hideCompPopover();
      return;
    }
    compPopTitle.textContent = `${info.id} \xB7 ${info.label}`;
    compPopValue.textContent = info.valueText || info.nodeId || "";
    if (info.solved) {
      compPopVoltage.textContent = info.formattedVoltage;
      compPopCurrent.textContent = info.formattedCurrent;
      if (info.type === "wire") {
        compPopMeta.textContent = `Node ${info.nodeId} \xB7 ${info.direction}`;
      } else if (info.type === "switch") {
        compPopMeta.textContent = info.direction;
      } else if (info.type === "ground") {
        compPopMeta.textContent = "0 V Reference Node";
      } else {
        compPopMeta.textContent = `Flow: ${info.direction}${info.formattedPower ? ` \xB7 ${info.formattedPower}` : ""}`;
      }
    } else {
      compPopVoltage.textContent = "Unsolved";
      compPopCurrent.textContent = "\u2014";
      compPopMeta.textContent = info.error || "Complete circuit with Ground";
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
        anchorWorldY: anchorWorld.y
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
    const isDark = state.theme === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    if (themeSwitchBtn) {
      themeSwitchBtn.setAttribute("aria-checked", isDark ? "true" : "false");
    }
    if (themeLightBtn) {
      themeLightBtn.classList.toggle("is-active", !isDark);
      themeLightBtn.setAttribute("aria-pressed", !isDark ? "true" : "false");
    }
    if (themeDarkBtn) {
      themeDarkBtn.classList.toggle("is-active", isDark);
      themeDarkBtn.setAttribute("aria-pressed", isDark ? "true" : "false");
    }
  }
  function setTheme(nextTheme) {
    state.theme = nextTheme === "dark" ? "dark" : "light";
    try {
      localStorage.setItem(THEME_STORAGE_KEY, state.theme);
    } catch {
    }
    applyThemeUI();
  }
  function updateLabelsToggleUI() {
    if (!labelsToggleBtn) return;
    labelsToggleBtn.setAttribute(
      "aria-pressed",
      state.showLabels ? "true" : "false"
    );
  }
  function updateFlowToggleUI() {
    if (!flowToggleBtn) return;
    flowToggleBtn.setAttribute(
      "aria-pressed",
      state.showCurrentFlow ? "true" : "false"
    );
    const isSolved = Boolean(state.solveResult && state.solveResult.ok);
    flowToggleBtn.classList.toggle("is-flowing", isSolved && state.showCurrentFlow);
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
  for (const btn of toolButtons) {
    btn.addEventListener("click", () => {
      const clicked = btn.dataset.tool;
      if (clicked === "dmm") {
        if (isDmmSelected()) {
          closeDmmAndDisconnectProbes();
        } else {
          state.dmmClosedByUser = false;
          setTool("dmm");
        }
        return;
      }
      setTool(state.activeTool === clicked ? "select" : clicked);
    });
  }
  undoBtn.addEventListener("click", undoAction);
  redoBtn.addEventListener("click", redoAction);
  deleteAllBtn.addEventListener("click", deleteAllComponents);
  stopBtn.addEventListener("click", stopAnalysis);
  runBtn.addEventListener("click", runAnalysis);
  presetSeriesBtn.addEventListener("click", () => {
    flushPendingValueCommit();
    state.components = createStarterCircuit();
    state.selectedId = null;
    state.pendingStart = null;
    state.activeSaveId = null;
    state.hasUnsavedChanges = false;
    state.saveError = "";
    state.saveNotice = "";
    saveNameInput.value = "";
    state.dmm = {
      mode: state.dmm.mode,
      posPoint: null,
      negPoint: null,
      branchId: null
    };
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    state.zoom = 1;
    state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
    invalidateResults();
    commitHistory();
    updateUI();
  });
  presetParallelBtn.addEventListener("click", () => {
    flushPendingValueCommit();
    state.components = createParallelPreset();
    state.selectedId = null;
    state.pendingStart = null;
    state.activeSaveId = null;
    state.hasUnsavedChanges = false;
    state.saveError = "";
    state.saveNotice = "";
    saveNameInput.value = "";
    state.dmm = {
      mode: state.dmm.mode,
      posPoint: null,
      negPoint: null,
      branchId: null
    };
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    state.zoom = 1;
    state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
    invalidateResults();
    commitHistory();
    updateUI();
  });
  clearGridBtn.addEventListener("click", deleteAllComponents);
  inspValueInput.addEventListener("focus", () => {
    pendingValueSnapshot = getSnapshot();
  });
  inspValueInput.addEventListener("input", () => {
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
  inspValueInput.addEventListener("change", flushPendingValueCommit);
  inspValueInput.addEventListener("blur", flushPendingValueCommit);
  inspectorForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runAnalysis();
  });
  inspFlipBtn.addEventListener("click", () => {
    const comp = state.components.find((c) => c.id === state.selectedId);
    if (!comp || comp.type !== "voltage_source" && comp.type !== "current_source") {
      return;
    }
    const oldFrom = comp.from;
    comp.from = comp.to;
    comp.to = oldFrom;
    invalidateResults();
    commitHistory();
    updateUI();
  });
  if (inspSwitchBtn) {
    inspSwitchBtn.addEventListener("click", () => {
      if (state.selectedId) {
        toggleSwitchComponent(state.selectedId);
      }
    });
  }
  inspDeleteBtn.addEventListener("click", () => {
    if (state.selectedId) {
      removeComponent(state.selectedId);
    }
  });
  copyOutputBtn.addEventListener("click", async () => {
    if (!printedOutput.textContent) return;
    try {
      await navigator.clipboard.writeText(printedOutput.textContent);
      copyOutputBtn.textContent = "Copied";
      setTimeout(() => {
        copyOutputBtn.textContent = "Copy";
      }, 1500);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(printedOutput);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  });
  function setDmmMode(mode) {
    if (!DIAL_ORDER.includes(mode)) return;
    const changed = state.dmm.mode !== mode;
    if (changed) {
      state.dmm.mode = mode;
      state.dmmHold = false;
      state.dmmHeldMeasurement = null;
      markModified();
    }
    if (state.activeTool === "probe_pos" || state.activeTool === "probe_neg" || state.activeTool === "probe_branch") {
      state.activeTool = "dmm";
    }
    if (changed && isCircuitRunning() && hasAttachedProbes()) {
      triggerDmmSettle();
    }
    updateUI();
  }
  for (const btn of dmmModeButtons) {
    btn.addEventListener("click", () => {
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
    if (selectedComp && selectedComp.type === "dmm") {
      state.selectedId = null;
    }
    hideDmmPopover();
    if (hadConnection) {
      markModified();
      commitHistory();
    }
    setTool("select");
  }
  dmmCloseBtn.addEventListener("click", closeDmmAndDisconnectProbes);
  dmmHoldBtn.addEventListener("click", () => {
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
        isRunning: true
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
  dmmSwapBtn.addEventListener("click", () => {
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
  dmmBranchBtn.addEventListener("click", () => {
    const branches = state.components.filter(
      (c) => c.type === "resistor" || c.type === "voltage_source" || c.type === "current_source"
    );
    if (branches.length === 0) return;
    if (state.dmm.mode !== "current") {
      state.dmm.mode = "current";
    }
    const idx = branches.findIndex((b) => b.id === state.dmm.branchId);
    const next = branches[(idx + 1) % branches.length];
    const solved = solveCircuit(state.components);
    const solvedBranch = solved.ok ? solved.branches.find((b) => b.id === next.id) : null;
    state.dmm.branchId = next.id;
    state.dmm.posPoint = solvedBranch ? { ...solvedBranch.directionFromPoint } : { ...next.from };
    state.dmm.negPoint = solvedBranch ? { ...solvedBranch.directionToPoint } : { ...next.to };
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    markModified();
    commitHistory();
    if (isCircuitRunning()) {
      triggerDmmSettle();
    }
    updateUI();
  });
  dmmBranchSelect.addEventListener("change", () => {
    const branchId = dmmBranchSelect.value || null;
    state.dmm.branchId = branchId;
    if (branchId) {
      const branchComp = state.components.find((c) => c.id === branchId);
      const solved = solveCircuit(state.components);
      const solvedBranch = solved.ok ? solved.branches.find((b) => b.id === branchId) : null;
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
  dmmDisconnectBtn.addEventListener("click", () => {
    cancelDmmSettle();
    state.dmm.posPoint = null;
    state.dmm.negPoint = null;
    state.dmm.branchId = null;
    state.dmmHold = false;
    state.dmmHeldMeasurement = null;
    if (state.activeTool === "probe_pos" || state.activeTool === "probe_neg" || state.activeTool === "probe_branch") {
      state.activeTool = "dmm";
    }
    markModified();
    commitHistory();
    updateUI();
  });
  dmmDetachPosBtn.addEventListener("click", (e) => {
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
  dmmDetachNegBtn.addEventListener("click", (e) => {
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
  dmmDialKnob.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dialDrag = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false
    };
    dmmDialKnob.classList.add("is-dragging");
  });
  dmmDialKnob.addEventListener("keydown", (e) => {
    const idx = DIAL_ORDER.indexOf(state.dmm.mode);
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setDmmMode(DIAL_ORDER[Math.max(0, idx - 1)]);
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setDmmMode(DIAL_ORDER[Math.min(DIAL_ORDER.length - 1, idx + 1)]);
    }
  });
  function renderDragProbeGraphic(kind) {
    const isRed = kind === "pos";
    const body = isRed ? "#dc2626" : "#27272a";
    const flange = isRed ? "#b91c1c" : "#18181b";
    const tipCap = isRed ? "#991b1b" : "#18181b";
    const mark = isRed ? '<line x1="17" y1="53" x2="17" y2="63" stroke="#fff" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="58" x2="22" y2="58" stroke="#fff" stroke-width="2" stroke-linecap="round"/>' : '<line x1="12" y1="58" x2="22" y2="58" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>';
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
    const seen = /* @__PURE__ */ new Set();
    const add = (pt) => {
      const key = `${pt.x},${pt.y}`;
      if (!seen.has(key)) {
        seen.add(key);
        pts.push(pt);
      }
    };
    for (const c of state.components) {
      if (c.type === "dmm") continue;
      if (c.type === "ground") {
        add(c.at);
      } else if (c.type === "wire") {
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
    const isOverDock = !dmmPanel.hidden && clientX >= panelRect.left && clientX <= panelRect.right && clientY >= panelRect.top && clientY <= panelRect.bottom;
    const rect = svg.getBoundingClientRect();
    const isOverSvg = rect.width > 0 && rect.height > 0 && clientX >= rect.left - 12 && clientX <= rect.right + 12 && clientY >= rect.top - 12 && clientY <= rect.bottom + 12;
    if (!isOverSvg) {
      return {
        isOverDock,
        isOverSvg: false,
        snappedPoint: null,
        snappedBranchId: null
      };
    }
    const worldPt = clientToWorld(clientX, clientY, rect, getViewBox());
    const svgX = worldPt.x;
    const svgY = worldPt.y;
    const zoomFactor = Math.min(1.5, Math.max(0.45, state.zoom));
    const hits = document.elementsFromPoint(clientX, clientY);
    let hoveredComp = null;
    for (const elHit of hits) {
      const compEl = elHit.closest && elHit.closest("[data-comp-id]");
      if (compEl) {
        const found = state.components.find((c) => c.id === compEl.dataset.compId);
        if (found && found.type !== "dmm") {
          hoveredComp = found;
          break;
        }
      }
    }
    let bestConnected = null;
    let bestConnectedDist = 24 / zoomFactor;
    for (const pt of getAllConnectedPoints()) {
      const px2 = toPx(pt);
      const d = Math.hypot(svgX - px2.x, svgY - px2.y);
      if (d < bestConnectedDist) {
        bestConnectedDist = d;
        bestConnected = pt;
      }
    }
    if (state.dmm.mode === "current" && hoveredComp && (hoveredComp.type === "resistor" || hoveredComp.type === "voltage_source" || hoveredComp.type === "current_source") && bestConnectedDist > 12 / zoomFactor) {
      return {
        isOverDock: false,
        isOverSvg: true,
        snappedPoint: hoveredComp.from,
        snappedBranchId: hoveredComp.id
      };
    }
    if (bestConnected) {
      return {
        isOverDock: false,
        isOverSvg: true,
        snappedPoint: bestConnected,
        snappedBranchId: null
      };
    }
    if (hoveredComp) {
      if (hoveredComp.type === "ground") {
        return {
          isOverDock: false,
          isOverSvg: true,
          snappedPoint: hoveredComp.at,
          snappedBranchId: null
        };
      }
      if (hoveredComp.type === "wire") {
        const segPts = getSegmentPoints(hoveredComp.from, hoveredComp.to);
        let closestPt = hoveredComp.from;
        let minD = Infinity;
        for (const p of segPts) {
          const px2 = toPx(p);
          const d = Math.hypot(svgX - px2.x, svgY - px2.y);
          if (d < minD) {
            minD = d;
            closestPt = p;
          }
        }
        return {
          isOverDock: false,
          isOverSvg: true,
          snappedPoint: closestPt,
          snappedBranchId: null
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
        snappedBranchId: null
      };
    }
    const snapped = worldToGrid(svgX, svgY, PADDING, CELL);
    const px = toPx(snapped);
    if (Math.hypot(svgX - px.x, svgY - px.y) <= 22 / zoomFactor) {
      return {
        isOverDock: false,
        isOverSvg: true,
        snappedPoint: snapped,
        snappedBranchId: null
      };
    }
    return {
      isOverDock: false,
      isOverSvg: true,
      snappedPoint: null,
      snappedBranchId: null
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
      snappedBranchId: null
    };
    dmmDragProbe.innerHTML = renderDragProbeGraphic(kind);
    dmmDragProbe.style.left = `${e.clientX}px`;
    dmmDragProbe.style.top = `${e.clientY}px`;
    dmmDragProbe.hidden = false;
    updateDmmPanel();
  }
  dmmRedProbeHandle.addEventListener("pointerdown", (e) => {
    startProbeDrag("pos", e, true);
  });
  dmmBlackProbeHandle.addEventListener("pointerdown", (e) => {
    startProbeDrag("neg", e, true);
  });
  window.addEventListener("pointermove", (e) => {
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
      dmmDialKnob.style.setProperty("--dial-angle", `${deg.toFixed(1)}deg`);
      const nextMode = deg < -24 ? "resistance" : deg > 24 ? "current" : "voltage";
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
    dmmDialKnob.classList.remove("is-dragging");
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
    dmmDragProbe.innerHTML = "";
    if (!finished.moved) {
      if (finished.fromDock) {
        const tool = finished.kind === "pos" ? "probe_pos" : "probe_neg";
        setTool(state.activeTool === tool ? "dmm" : tool);
      } else {
        updateDmmPanel();
        renderSchematic(svg, getRenderState());
      }
      return;
    }
    if (finished.isOverDock) {
      cancelDmmSettle();
      if (finished.kind === "pos") {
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
    if (finished.isOverSvg && state.dmm.mode === "current" && finished.snappedBranchId) {
      const branchComp = state.components.find((c) => c.id === finished.snappedBranchId);
      const solved = solveCircuit(state.components);
      const solvedBranch = solved.ok ? solved.branches.find((b) => b.id === finished.snappedBranchId) : null;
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
      if (finished.kind === "pos") {
        state.dmm.posPoint = { ...finished.snappedPoint };
      } else {
        state.dmm.negPoint = { ...finished.snappedPoint };
      }
      state.dmmHold = false;
      state.dmmHeldMeasurement = null;
      if (state.activeTool === "probe_pos" || state.activeTool === "probe_neg" || state.activeTool === "probe_branch") {
        state.activeTool = "dmm";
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
  saveNameInput.addEventListener("input", () => {
    if (state.saveError) {
      state.saveError = "";
      updateSavedPanel();
    }
    if (state.activeSaveId) {
      state.hasUnsavedChanges = true;
      state.saveNotice = "";
      updateSavedPanel();
    }
  });
  saveNewBtn.addEventListener("click", () => {
    const res = saveNewCircuit({
      name: saveNameInput.value,
      components: state.components,
      dmm: state.dmm
    });
    if (!res.ok) {
      state.saveError = res.error;
      state.saveNotice = "";
      updateSavedPanel();
      saveNameInput.focus();
      return;
    }
    state.savedCircuits = res.records;
    state.activeSaveId = res.record.id;
    state.hasUnsavedChanges = false;
    state.saveError = "";
    state.saveNotice = `Saved "${res.record.name}"`;
    saveNameInput.value = res.record.name;
    updateSavedPanel();
  });
  updateSavedBtn.addEventListener("click", () => {
    if (!state.activeSaveId) return;
    const active = state.savedCircuits.find((c) => c.id === state.activeSaveId);
    const nextName = saveNameInput.value.trim() || (active ? active.name : "");
    const res = updateSavedCircuit(state.activeSaveId, {
      name: nextName,
      components: state.components,
      dmm: state.dmm
    });
    if (!res.ok) {
      state.saveError = res.error;
      state.saveNotice = "";
      updateSavedPanel();
      saveNameInput.focus();
      return;
    }
    state.savedCircuits = res.records;
    state.hasUnsavedChanges = false;
    state.saveError = "";
    state.saveNotice = `Updated "${res.record.name}"`;
    saveNameInput.value = res.record.name;
    updateSavedPanel();
  });
  savedListEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action][data-save-id]");
    if (!btn) return;
    const { action, saveId } = btn.dataset;
    if (action === "load") {
      const record = state.savedCircuits.find((c) => c.id === saveId);
      if (!record) return;
      state.components = JSON.parse(JSON.stringify(record.components || []));
      state.selectedId = null;
      state.pendingStart = null;
      state.activeTool = "select";
      state.solveResult = null;
      state.stopped = false;
      cancelDmmSettle();
      state.activeSaveId = record.id;
      state.hasUnsavedChanges = false;
      state.saveError = "";
      state.saveNotice = "";
      saveNameInput.value = record.name;
      state.dmm = record.dmm ? JSON.parse(JSON.stringify(record.dmm)) : { mode: "voltage", posPoint: null, negPoint: null, branchId: null };
      state.dmmHold = false;
      state.dmmHeldMeasurement = null;
      state.zoom = 1;
      state.cameraCenter = computeCircuitCenterWorld(state.components, PADDING, CELL);
      commitHistory();
      updateUI();
    } else if (action === "delete") {
      state.savedCircuits = deleteSavedCircuit(saveId);
      if (state.activeSaveId === saveId) {
        state.activeSaveId = null;
        state.hasUnsavedChanges = false;
        state.saveNotice = "";
      }
      updateSavedPanel();
    }
  });
  if (dmmToolBtn) {
    dmmToolBtn.addEventListener("pointerenter", () => {
      showDmmPopover(
        dmmToolBtn,
        "DMM \xB7 Digital Multimeter",
        "Click to open live Digital Multimeter on right"
      );
    });
    dmmToolBtn.addEventListener("pointerleave", () => {
      hideDmmPopover();
    });
  }
  if (themeLightBtn) {
    themeLightBtn.addEventListener("click", () => setTheme("light"));
  }
  if (themeDarkBtn) {
    themeDarkBtn.addEventListener("click", () => setTheme("dark"));
  }
  if (themeSwitchBtn) {
    themeSwitchBtn.addEventListener("click", () => {
      setTheme(state.theme === "dark" ? "light" : "dark");
    });
  }
  if (labelsToggleBtn) {
    labelsToggleBtn.addEventListener("click", () => {
      state.showLabels = !state.showLabels;
      updateLabelsToggleUI();
      renderSchematic(svg, getRenderState());
    });
  }
  zoomOutBtn.addEventListener("click", () => setZoom(state.zoom * 0.85));
  zoomInBtn.addEventListener("click", () => setZoom(state.zoom * 1.18));
  zoomResetBtn.addEventListener("click", () => setZoom(1));
  centerViewBtn.addEventListener("click", () => centerViewOnCircuit(false));
  flowToggleBtn.addEventListener("click", () => {
    state.showCurrentFlow = !state.showCurrentFlow;
    updateFlowToggleUI();
    renderSchematic(svg, getRenderState());
  });
  var pointerDownNode = null;
  var dragState = null;
  var spacePressed = false;
  var PLACEMENT_TOOLS = /* @__PURE__ */ new Set([
    "voltage_source",
    "current_source",
    "resistor",
    "wire",
    "switch",
    "ground",
    "dmm"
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
      zoom: state.zoom
    });
  }
  function findCompGroupFromEvent(e) {
    const direct = e.target.closest("[data-comp-id]");
    if (direct) return direct;
    if (typeof e.clientX !== "number" || typeof e.clientY !== "number") return null;
    const hits = document.elementsFromPoint(e.clientX, e.clientY);
    for (const elHit of hits) {
      const compEl = elHit.closest && elHit.closest("[data-comp-id]");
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
      moved: false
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
        x: panState.startCenterX - dxPx / rect.width * vb.width,
        y: panState.startCenterY - dyPx / rect.height * vb.height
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
    if (!finished.moved && state.activeTool === "select") {
      selectComponent(null);
    } else {
      renderSchematic(svg, getRenderState());
    }
  }
  window.addEventListener("pointermove", (e) => {
    if (panState) {
      updatePanFromPointer(e);
    }
  });
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const rect = svg.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const vb = getViewBox();
          const panDx = e.shiftKey && Math.abs(e.deltaX) < 1 ? e.deltaY : e.deltaX;
          const panDy = e.shiftKey && Math.abs(e.deltaX) < 1 ? 0 : e.deltaY;
          state.cameraCenter = {
            x: state.cameraCenter.x + panDx / rect.width * vb.width,
            y: state.cameraCenter.y + panDy / rect.height * vb.height
          };
          updateNodeHoverTooltip();
          renderSchematic(svg, getRenderState());
        }
        return;
      }
      const clampedDelta = Math.max(-240, Math.min(240, e.deltaY));
      const factor = Math.exp(-clampedDelta * 14e-4);
      setZoom(state.zoom * factor, { x: e.clientX, y: e.clientY });
    },
    { passive: false }
  );
  svg.addEventListener("pointermove", (e) => {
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
          const hasMoved = moved.type === "ground" || moved.type === "dmm" ? !pointsEqual(moved.at, current.at) : !pointsEqual(moved.from, current.from) || !pointsEqual(moved.to, current.to);
          if (hasMoved) {
            dragState.moved = true;
            state.components = state.components.map(
              (c) => c.id === dragState.compId ? moved : c
            );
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
    if (PLACEMENT_TOOLS.has(state.activeTool) || state.activeTool === "probe_pos" || state.activeTool === "probe_neg") {
      hideCompPopover();
      if (!dmmToolBtn?.matches(":hover")) {
        hideDmmPopover();
      }
      const node2 = PLACEMENT_TOOLS.has(state.activeTool) ? resolvePlacementNodeFromEvent(e) : readNearestNodeFromPointer(e, 16);
      const changed2 = node2 && !state.hoverNode || !node2 && state.hoverNode || node2 && state.hoverNode && !pointsEqual(node2, state.hoverNode);
      if (changed2) {
        state.hoverNode = node2;
        updateMeta();
        renderSchematic(svg, getRenderState());
      }
      return;
    }
    const hoveredComp = findCompGroupFromEvent(e);
    const hoveredDmm = hoveredComp && hoveredComp.dataset.compType === "dmm" ? hoveredComp : null;
    if (hoveredDmm) {
      hideCompPopover();
      showDmmPopover(
        hoveredDmm,
        `${hoveredDmm.dataset.compId} \xB7 Digital Multimeter`,
        "Click DMM on grid to open live meter on the right"
      );
      if (state.hoverNode) {
        state.hoverNode = null;
        updateMeta();
      }
      return;
    }
    if (!dmmToolBtn?.matches(":hover")) {
      hideDmmPopover();
    }
    const nearNode = readNearestNodeFromPointer(e, 11);
    const nearConnectedNode = nearNode && isPointConnectedToCircuit(state.components, nearNode) ? nearNode : null;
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
    const changed = node && !state.hoverNode || !node && state.hoverNode || node && state.hoverNode && !pointsEqual(node, state.hoverNode);
    if (changed) {
      state.hoverNode = node;
      updateMeta();
      renderSchematic(svg, getRenderState());
    }
  });
  svg.addEventListener("pointerleave", () => {
    hideDmmPopover();
    hideCompPopover();
    if (state.hoverNode) {
      state.hoverNode = null;
      updateMeta();
      renderSchematic(svg, getRenderState());
    }
  });
  svg.addEventListener("contextmenu", (e) => {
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
      if (clickedComp && clickedComp.type === "switch") {
        toggleSwitchComponent(clickedComp.id);
      }
    }
  }
  svg.addEventListener("pointerdown", (e) => {
    if (e.button === 1 || e.button === 0 && spacePressed) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
    const probePin = e.target.closest("[data-drag-probe]");
    if (probePin) {
      startProbeDrag(probePin.dataset.dragProbe, e, false);
      return;
    }
    const isPlacementTool = PLACEMENT_TOOLS.has(state.activeTool);
    const node = isPlacementTool ? resolvePlacementNodeFromEvent(e) : readNearestNodeFromPointer(e, 16);
    const directCompGroup = e.target.closest("[data-comp-id]");
    const underlyingCompGroup = findCompGroupFromEvent(e);
    const compGroup = directCompGroup || underlyingCompGroup;
    if (state.activeTool === "select") {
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
            moved: false
          };
        }
      } else {
        startPan(e);
      }
      return;
    }
    if (state.activeTool === "delete") {
      if (compGroup) {
        hideCompPopover();
        removeComponent(compGroup.dataset.compId);
      }
      return;
    }
    if (state.activeTool === "probe_branch") {
      if (compGroup) {
        const comp = state.components.find((c) => c.id === compGroup.dataset.compId);
        if (comp && (comp.type === "resistor" || comp.type === "voltage_source" || comp.type === "current_source")) {
          state.dmm.branchId = comp.id;
          state.activeTool = "dmm";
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
    if (state.activeTool === "probe_pos") {
      state.dmm.posPoint = { ...node };
      state.dmm.branchId = null;
      state.activeTool = "dmm";
      markModified();
      commitHistory();
      if (isCircuitRunning()) {
        triggerDmmSettle();
      }
      updateUI();
      return;
    }
    if (state.activeTool === "probe_neg") {
      state.dmm.negPoint = { ...node };
      state.dmm.branchId = null;
      state.activeTool = "dmm";
      markModified();
      commitHistory();
      if (isCircuitRunning()) {
        triggerDmmSettle();
      }
      updateUI();
      return;
    }
    if (state.activeTool === "ground") {
      placeGround(node);
      return;
    }
    if (state.activeTool === "dmm") {
      const clickedSwitch = compGroup && state.components.find(
        (c) => c.id === compGroup.dataset.compId && c.type === "switch"
      );
      if (clickedSwitch) {
        toggleSwitchComponent(clickedSwitch.id);
        return;
      }
      placeDmmDevice(node);
      return;
    }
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
  window.addEventListener("pointerup", () => {
    finishDialDrag();
    finishProbeDrag();
    finishComponentDrag();
    finishPan();
  });
  svg.addEventListener("pointerup", (e) => {
    if (probeDrag || dialDrag || panState) return;
    finishComponentDrag();
    if (!pointerDownNode || !state.pendingStart) {
      pointerDownNode = null;
      return;
    }
    const releaseNode = PLACEMENT_TOOLS.has(state.activeTool) ? resolvePlacementNodeFromEvent(e) : readNearestNodeFromPointer(e, 16);
    if (releaseNode && !pointsEqual(releaseNode, state.pendingStart)) {
      const start = state.pendingStart;
      state.pendingStart = null;
      pointerDownNode = null;
      placeTwoTerminal(state.activeTool, start, releaseNode);
    } else {
      pointerDownNode = null;
    }
  });
  if (typeof ResizeObserver !== "undefined") {
    let resizeRafId = 0;
    let lastWidth = 0;
    let lastHeight = 0;
    const observedEl = svg.parentElement || svg;
    const resizeObserver = new ResizeObserver(() => {
      const rect = svg.getBoundingClientRect();
      if (Math.abs(rect.width - lastWidth) < 0.5 && Math.abs(rect.height - lastHeight) < 0.5) {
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
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      spacePressed = false;
    }
  });
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if (e.key === "Escape") document.activeElement.blur();
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      spacePressed = true;
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      centerViewOnCircuit(false);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const lower = e.key.toLowerCase();
      if (lower === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          redoAction();
        } else {
          undoAction();
        }
        return;
      }
      if (lower === "y") {
        e.preventDefault();
        redoAction();
        return;
      }
    }
    if (e.key === "Escape") {
      if (state.pendingStart) {
        state.pendingStart = null;
        renderSchematic(svg, getRenderState());
      } else if (state.activeTool !== "select") {
        setTool("select");
      } else if (state.selectedId) {
        selectComponent(null);
      }
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && state.selectedId) {
      e.preventDefault();
      removeComponent(state.selectedId);
    }
  });
  updateUI();
})();
