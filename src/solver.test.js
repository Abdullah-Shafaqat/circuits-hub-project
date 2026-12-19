import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_COLS,
  GRID_ROWS,
  createStarterCircuit,
  getSegmentPoints,
  inspectComponentElectrical,
  inspectNodeAtPoint,
  solveCircuit,
  translateComponent,
} from './solver.js';

test('solves default series circuit (12V source and two 1k ohm resistors)', () => {
  const circuit = createStarterCircuit();
  const result = solveCircuit(circuit);

  assert.equal(result.ok, true);
  assert.equal(result.nodes.length, 3);
  assert.equal(result.branches.length, 3);

  const gnd = result.nodes.find((n) => n.id === 'GND');
  const n1 = result.nodes.find((n) => n.id === 'N1');
  const n2 = result.nodes.find((n) => n.id === 'N2');

  assert.equal(gnd.voltage, 0);
  assert.ok(Math.abs(n1.voltage - 12) < 1e-9);
  assert.ok(Math.abs(n2.voltage - 6) < 1e-9);

  for (const b of result.branches) {
    assert.ok(Math.abs(b.current - 0.006) < 1e-9);
  }
  const r1Default = result.branches.find((b) => b.id === 'R1');
  const r2Default = result.branches.find((b) => b.id === 'R2');
  assert.ok(Math.abs(r1Default.voltage - 6) < 1e-9);
  assert.ok(Math.abs(r2Default.voltage - 6) < 1e-9);
  assert.match(result.summaryText, /Resistor Voltages:/);
  assert.match(result.summaryText, /R1\s+\(N1 -> N2\)\s+=\s+6\.000 V/);
});

test('solves unequal series voltage divider (12V, 1k ohm and 2k ohm)', () => {
  const circuit = createStarterCircuit().map((c) => {
    if (c.id === 'V1') return { ...c, value: 12 };
    if (c.id === 'R1') return { ...c, value: 1000 };
    if (c.id === 'R2') return { ...c, value: 2000 };
    return c;
  });

  const result = solveCircuit(circuit);
  assert.equal(result.ok, true);

  const n1 = result.nodes.find((n) => n.id === 'N1');
  const n2 = result.nodes.find((n) => n.id === 'N2');

  assert.ok(Math.abs(n1.voltage - 12) < 1e-9);
  assert.ok(Math.abs(n2.voltage - 8) < 1e-9);

  const r1 = result.branches.find((b) => b.id === 'R1');
  const r2 = result.branches.find((b) => b.id === 'R2');
  const v1 = result.branches.find((b) => b.id === 'V1');
  assert.ok(Math.abs(r1.current - 0.004) < 1e-9);
  assert.ok(Math.abs(r2.current - 0.004) < 1e-9);
  assert.ok(Math.abs(v1.current - 0.004) < 1e-9);
  assert.ok(Math.abs(r1.voltage - 4) < 1e-9);
  assert.ok(Math.abs(r2.voltage - 8) < 1e-9);
});

test('solves parallel branches (10V across 100 ohm and 200 ohm)', () => {
  const circuit = [
    { id: 'V1', type: 'voltage_source', from: { x: 1, y: 4 }, to: { x: 1, y: 2 }, value: 10 },
    { id: 'W1', type: 'wire', from: { x: 1, y: 2 }, to: { x: 5, y: 2 } },
    { id: 'R1', type: 'resistor', from: { x: 3, y: 2 }, to: { x: 3, y: 4 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 5, y: 2 }, to: { x: 5, y: 4 }, value: 200 },
    { id: 'W2', type: 'wire', from: { x: 5, y: 4 }, to: { x: 1, y: 4 } },
    { id: 'G1', type: 'ground', at: { x: 1, y: 4 } },
  ];

  const result = solveCircuit(circuit);
  assert.equal(result.ok, true);

  const r1 = result.branches.find((b) => b.id === 'R1');
  const r2 = result.branches.find((b) => b.id === 'R2');
  const v1 = result.branches.find((b) => b.id === 'V1');

  assert.ok(Math.abs(r1.current - 0.1) < 1e-9);
  assert.ok(Math.abs(r2.current - 0.05) < 1e-9);
  assert.ok(Math.abs(v1.current - 0.15) < 1e-9);
});

test('reports clear validation errors for missing ground, floating nodes, and short circuits', () => {
  const noGround = createStarterCircuit().filter((c) => c.type !== 'ground');
  const resNoGround = solveCircuit(noGround);
  assert.equal(resNoGround.ok, false);
  assert.match(resNoGround.error, /Ground/i);

  const floating = [
    ...createStarterCircuit(),
    { id: 'R3', type: 'resistor', from: { x: 8, y: 1 }, to: { x: 8, y: 3 }, value: 50 },
  ];
  const resFloating = solveCircuit(floating);
  assert.equal(resFloating.ok, false);
  assert.match(resFloating.error, /disconnected|R3/i);

  const shortedSource = [
    { id: 'V1', type: 'voltage_source', from: { x: 2, y: 4 }, to: { x: 2, y: 2 }, value: 5 },
    { id: 'W1', type: 'wire', from: { x: 2, y: 2 }, to: { x: 2, y: 4 } },
    { id: 'G1', type: 'ground', at: { x: 2, y: 4 } },
  ];
  const resShort = solveCircuit(shortedSource);
  assert.equal(resShort.ok, false);
  assert.match(resShort.error, /Short circuit/i);
});

test('inspectNodeAtPoint returns node voltage on circuit nodes and ignores placed DMM devices', () => {
  const circuit = [
    ...createStarterCircuit(),
    { id: 'DMM1', type: 'dmm', at: { x: 1, y: 1 } },
  ];

  const solved = solveCircuit(circuit);
  assert.equal(solved.ok, true);

  const n2Info = inspectNodeAtPoint(circuit, { x: 20, y: 8 });
  assert.equal(n2Info.connected, true);
  assert.equal(n2Info.solved, true);
  assert.equal(n2Info.nodeId, 'N2');
  assert.ok(Math.abs(n2Info.voltage - 6) < 1e-9);
  assert.equal(n2Info.formattedVoltage, '6.000 V');

  const gndInfo = inspectNodeAtPoint(circuit, { x: 14, y: 12 });
  assert.equal(gndInfo.connected, true);
  assert.equal(gndInfo.solved, true);
  assert.equal(gndInfo.nodeId, 'GND');
  assert.equal(gndInfo.formattedVoltage, '0.000 V');

  const emptyInfo = inspectNodeAtPoint(circuit, { x: 1, y: 1 });
  assert.equal(emptyInfo.connected, false);
  assert.equal(emptyInfo.solved, false);
});

test('inspectComponentElectrical returns voltage and current for resistor, source, wire, and ground', () => {
  const circuit = createStarterCircuit();

  const r1 = inspectComponentElectrical(circuit, 'R1');
  assert.equal(r1.found, true);
  assert.equal(r1.solved, true);
  assert.equal(r1.formattedVoltage, '6.000 V');
  assert.equal(r1.formattedCurrent, '6.00 mA');
  assert.equal(r1.direction, 'N1 → N2');

  const v1 = inspectComponentElectrical(circuit, 'V1');
  assert.equal(v1.found, true);
  assert.equal(v1.solved, true);
  assert.equal(v1.formattedVoltage, '12.000 V');
  assert.equal(v1.formattedCurrent, '6.00 mA');

  const w1 = inspectComponentElectrical(circuit, 'W1');
  assert.equal(w1.found, true);
  assert.equal(w1.solved, true);
  assert.equal(w1.nodeId, 'N1');
  assert.equal(w1.formattedVoltage, '12.000 V');
  assert.equal(w1.formattedCurrent, '6.00 mA');

  const g1 = inspectComponentElectrical(circuit, 'G1');
  assert.equal(g1.found, true);
  assert.equal(g1.solved, true);
  assert.equal(g1.formattedVoltage, '0.000 V');
  assert.equal(g1.formattedCurrent, '0.0000 A');

  const noGround = circuit.filter((c) => c.type !== 'ground');
  const r1Err = inspectComponentElectrical(noGround, 'R1');
  assert.equal(r1Err.found, true);
  assert.equal(r1Err.solved, false);
  assert.match(r1Err.error, /Ground/i);
});

test('translateComponent moves components freely across negative and large coordinates on the infinite grid', () => {
  const r1 = { id: 'R1', type: 'resistor', from: { x: 6, y: 4 }, to: { x: 9, y: 4 }, value: 100 };
  const moved = translateComponent(r1, 50, -12);
  assert.deepEqual(moved.from, { x: 56, y: -8 });
  assert.deepEqual(moved.to, { x: 59, y: -8 });

  const g1 = { id: 'G1', type: 'ground', at: { x: 1, y: 1 } };
  const movedG = translateComponent(g1, -15, 40);
  assert.deepEqual(movedG.at, { x: -14, y: 41 });

  // Solves circuit placed across negative and large coordinates cleanly
  const shiftedStarter = createStarterCircuit().map((c) => translateComponent(c, -25, 30));
  const solved = solveCircuit(shiftedStarter);
  assert.equal(solved.ok, true);
  assert.ok(Math.abs(solved.nodes.find((n) => n.id === 'N1').voltage - 12) < 1e-9);
  assert.ok(Math.abs(solved.nodes.find((n) => n.id === 'N2').voltage - 6) < 1e-9);
});

test('solveCircuit computes wireFlows along series and parallel wire segments', () => {
  const seriesRes = solveCircuit(createStarterCircuit());
  assert.equal(seriesRes.ok, true);
  assert.equal(seriesRes.wireFlows.length, 3);
  for (const wf of seriesRes.wireFlows) {
    assert.ok(Math.abs(wf.current - 0.006) < 1e-9);
  }
  const bottomReturn = seriesRes.wireFlows.find((wf) => wf.directionFromPoint.y === 12);
  assert.deepEqual(bottomReturn.directionFromPoint, { x: 20, y: 12 });
  assert.deepEqual(bottomReturn.directionToPoint, { x: 10, y: 12 });

  const parallelCircuit = [
    { id: 'V1', type: 'voltage_source', from: { x: 5, y: 6 }, to: { x: 5, y: 4 }, value: 12 },
    { id: 'W1', type: 'wire', from: { x: 5, y: 4 }, to: { x: 10, y: 4 } },
    { id: 'R1', type: 'resistor', from: { x: 8, y: 4 }, to: { x: 8, y: 6 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 10, y: 4 }, to: { x: 10, y: 6 }, value: 200 },
    { id: 'W2', type: 'wire', from: { x: 10, y: 6 }, to: { x: 5, y: 6 } },
    { id: 'G1', type: 'ground', at: { x: 5, y: 6 } },
  ];
  const parRes = solveCircuit(parallelCircuit);
  assert.equal(parRes.ok, true);

  const topMain = parRes.wireFlows.find(
    (wf) => wf.directionFromPoint.x === 5 && wf.directionFromPoint.y === 4 && wf.directionToPoint.x === 8
  );
  const topRight = parRes.wireFlows.find(
    (wf) => wf.directionFromPoint.x === 8 && wf.directionFromPoint.y === 4 && wf.directionToPoint.x === 10
  );
  assert.ok(topMain);
  assert.ok(topRight);
  assert.ok(Math.abs(topMain.current - 0.18) < 1e-9);
  assert.ok(Math.abs(topRight.current - 0.06) < 1e-9);
});

test('getSegmentPoints and solveCircuit support wires at any angle', () => {
  // 45-degree diagonal passes through intermediate integer node (4,4)
  assert.deepEqual(getSegmentPoints({ x: 2, y: 2 }, { x: 6, y: 6 }), [
    { x: 2, y: 2 },
    { x: 3, y: 3 },
    { x: 4, y: 4 },
    { x: 5, y: 5 },
    { x: 6, y: 6 },
  ]);

  // Arbitrary coprime slope connects endpoints without touching off-line nodes
  assert.deepEqual(getSegmentPoints({ x: 2, y: 2 }, { x: 5, y: 3 }), [
    { x: 2, y: 2 },
    { x: 5, y: 3 },
  ]);

  // Triangular circuit closed with an angled wire from (5,2) to (2,6)
  const angledCircuit = [
    { id: 'V1', type: 'voltage_source', from: { x: 2, y: 6 }, to: { x: 2, y: 2 }, value: 12 },
    { id: 'R1', type: 'resistor', from: { x: 2, y: 2 }, to: { x: 5, y: 3 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 5, y: 3 }, to: { x: 8, y: 5 }, value: 200 },
    { id: 'W1', type: 'wire', from: { x: 8, y: 5 }, to: { x: 2, y: 6 } },
    { id: 'G1', type: 'ground', at: { x: 2, y: 6 } },
  ];

  const solved = solveCircuit(angledCircuit);
  assert.equal(solved.ok, true);
  assert.equal(solved.nodes.length, 3);
  const r1 = solved.branches.find((b) => b.id === 'R1');
  const r2 = solved.branches.find((b) => b.id === 'R2');
  assert.ok(Math.abs(r1.current - 0.04) < 1e-9);
  assert.ok(Math.abs(r2.current - 0.04) < 1e-9);
  assert.ok(Math.abs(r1.voltage - 4) < 1e-9);
  assert.ok(Math.abs(r2.voltage - 8) < 1e-9);
  assert.equal(solved.wireFlows.length, 1);
  assert.ok(Math.abs(solved.wireFlows[0].current - 0.04) < 1e-9);
});

test('SPST switch controls current flow ON/OFF and solves cleanly when open isolates Ground', () => {
  // Replace W1 (10,8)->(12,8) with switch S1 (closed = true)
  const baseWithSwitch = createStarterCircuit().map((c) =>
    c.id === 'W1'
      ? { id: 'S1', type: 'switch', from: { x: 10, y: 8 }, to: { x: 12, y: 8 }, closed: true }
      : c
  );

  const solvedClosed = solveCircuit(baseWithSwitch);
  assert.equal(solvedClosed.ok, true);
  const r1On = solvedClosed.branches.find((b) => b.id === 'R1');
  const r2On = solvedClosed.branches.find((b) => b.id === 'R2');
  assert.ok(Math.abs(r1On.current - 0.006) < 1e-9);
  assert.ok(Math.abs(r2On.current - 0.006) < 1e-9);

  const swFlow = solvedClosed.wireFlows.find((wf) => wf.switchId === 'S1');
  assert.ok(swFlow);
  assert.ok(Math.abs(swFlow.current - 0.006) < 1e-9);

  const swInspectOn = inspectComponentElectrical(baseWithSwitch, 'S1', solvedClosed);
  assert.equal(swInspectOn.found, true);
  assert.equal(swInspectOn.closed, true);
  assert.equal(swInspectOn.valueText, 'ON (Closed)');
  assert.equal(swInspectOn.formattedCurrent, '6.00 mA');

  // Open switch S1: current stops (0 A) and circuit still solves without Ground error
  const openCircuit = baseWithSwitch.map((c) =>
    c.id === 'S1' ? { ...c, closed: false } : c
  );
  const solvedOpen = solveCircuit(openCircuit);
  assert.equal(solvedOpen.ok, true);

  const r1Off = solvedOpen.branches.find((b) => b.id === 'R1');
  const r2Off = solvedOpen.branches.find((b) => b.id === 'R2');
  assert.ok(Math.abs(r1Off.current) < 1e-9);
  assert.ok(Math.abs(r2Off.current) < 1e-9);

  const swInspectOff = inspectComponentElectrical(openCircuit, 'S1', solvedOpen);
  assert.equal(swInspectOff.found, true);
  assert.equal(swInspectOff.closed, false);
  assert.equal(swInspectOff.valueText, 'OFF (Open)');
  assert.equal(swInspectOff.formattedCurrent, '0.0000 A');
});

test('solves single DC current source with resistor and inspects electrical details', () => {
  // 10 mA pushing upward from GND (2,6) to N1 (2,2), across 1 kΩ resistor R1 -> N1 = 10 V
  const circuit = [
    { id: 'I1', type: 'current_source', from: { x: 2, y: 6 }, to: { x: 2, y: 2 }, value: 0.01 },
    { id: 'W1', type: 'wire', from: { x: 2, y: 2 }, to: { x: 6, y: 2 } },
    { id: 'R1', type: 'resistor', from: { x: 6, y: 2 }, to: { x: 6, y: 6 }, value: 1000 },
    { id: 'W2', type: 'wire', from: { x: 6, y: 6 }, to: { x: 2, y: 6 } },
    { id: 'G1', type: 'ground', at: { x: 2, y: 6 } },
  ];

  const solved = solveCircuit(circuit);
  assert.equal(solved.ok, true);
  const n1 = solved.nodes.find((n) => n.id === 'N1');
  assert.ok(Math.abs(n1.voltage - 10) < 1e-9);

  const i1 = solved.branches.find((b) => b.id === 'I1');
  const r1 = solved.branches.find((b) => b.id === 'R1');
  assert.equal(i1.unit, 'A');
  assert.ok(Math.abs(i1.current - 0.01) < 1e-9);
  assert.ok(Math.abs(i1.voltage - 10) < 1e-9);
  assert.ok(Math.abs(i1.power - 0.1) < 1e-9);
  assert.equal(i1.directionFromNode, 'GND');
  assert.equal(i1.directionToNode, 'N1');
  assert.ok(Math.abs(r1.current - 0.01) < 1e-9);
  assert.ok(Math.abs(r1.voltage - 10) < 1e-9);

  const info = inspectComponentElectrical(circuit, 'I1', solved);
  assert.equal(info.found, true);
  assert.equal(info.solved, true);
  assert.equal(info.label, 'DC Current Source');
  assert.equal(info.valueText, '10.00 mA');
  assert.equal(info.formattedVoltage, '10.000 V');
  assert.equal(info.formattedCurrent, '10.00 mA');
  assert.equal(info.formattedPower, '100.00 mW');
});

test('solves Norton current divider, negative current source, shorted source, and open-source error', () => {
  // 15 mA across 1 kΩ || 2 kΩ => Req = 666.6667 Ω => V = 10 V, I(R1)=10 mA, I(R2)=5 mA
  const divider = [
    { id: 'I1', type: 'current_source', from: { x: 1, y: 4 }, to: { x: 1, y: 2 }, value: 0.015 },
    { id: 'W1', type: 'wire', from: { x: 1, y: 2 }, to: { x: 5, y: 2 } },
    { id: 'R1', type: 'resistor', from: { x: 3, y: 2 }, to: { x: 3, y: 4 }, value: 1000 },
    { id: 'R2', type: 'resistor', from: { x: 5, y: 2 }, to: { x: 5, y: 4 }, value: 2000 },
    { id: 'W2', type: 'wire', from: { x: 5, y: 4 }, to: { x: 1, y: 4 } },
    { id: 'G1', type: 'ground', at: { x: 1, y: 4 } },
  ];
  const solvedDiv = solveCircuit(divider);
  assert.equal(solvedDiv.ok, true);
  const n1 = solvedDiv.nodes.find((n) => n.id === 'N1');
  assert.ok(Math.abs(n1.voltage - 10) < 1e-9);
  assert.ok(Math.abs(solvedDiv.branches.find((b) => b.id === 'R1').current - 0.01) < 1e-9);
  assert.ok(Math.abs(solvedDiv.branches.find((b) => b.id === 'R2').current - 0.005) < 1e-9);

  // Negative current flips node voltage sign and direction
  const negDiv = divider.map((c) => (c.id === 'I1' ? { ...c, value: -0.015 } : c));
  const solvedNeg = solveCircuit(negDiv);
  assert.equal(solvedNeg.ok, true);
  assert.ok(Math.abs(solvedNeg.nodes.find((n) => n.id === 'N1').voltage + 10) < 1e-9);
  assert.equal(solvedNeg.branches.find((b) => b.id === 'I1').directionFromNode, 'N1');
  assert.equal(solvedNeg.branches.find((b) => b.id === 'I1').directionToNode, 'GND');

  // Shorted ideal current source is valid (0 V across it, full current in wire)
  const shortedI = [
    { id: 'I1', type: 'current_source', from: { x: 2, y: 4 }, to: { x: 2, y: 2 }, value: 0.02 },
    { id: 'W1', type: 'wire', from: { x: 2, y: 2 }, to: { x: 2, y: 4 } },
    { id: 'G1', type: 'ground', at: { x: 2, y: 4 } },
  ];
  const solvedShort = solveCircuit(shortedI);
  assert.equal(solvedShort.ok, true);
  const iShort = solvedShort.branches.find((b) => b.id === 'I1');
  assert.ok(Math.abs(iShort.voltage) < 1e-9);
  assert.ok(Math.abs(iShort.current - 0.02) < 1e-9);

  // Open-circuited current source yields singular matrix error
  const openI = [
    { id: 'I1', type: 'current_source', from: { x: 2, y: 4 }, to: { x: 2, y: 2 }, value: 0.01 },
    { id: 'G1', type: 'ground', at: { x: 2, y: 4 } },
  ];
  const solvedOpen = solveCircuit(openI);
  assert.equal(solvedOpen.ok, false);
  assert.match(solvedOpen.error, /current source|Singular/i);
});

