import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterCircuit } from './solver.js';
import {
  formatDmmSettlingMeasurement,
  measureMultimeter,
  pickDefaultDmmTargets,
} from './dmm.js';

test('DMM DC Volts measures node and differential branch voltages', () => {
  const circuit = createStarterCircuit();

  // Measure N2 (20,8) referenced to GND (14,12) -> +6.000 V
  const vN2 = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: { x: 20, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(vN2.ok, true);
  assert.ok(Math.abs(vN2.volts - 6) < 1e-9);
  assert.equal(vN2.display, '+6.000');
  assert.equal(vN2.unit, 'V');

  // Reverse probes: GND minus N1 -> -12.000 V
  const vRev = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: { x: 14, y: 12 },
    negPoint: { x: 10, y: 8 },
  });
  assert.equal(vRev.ok, true);
  assert.ok(Math.abs(vRev.volts + 12) < 1e-9);
  assert.equal(vRev.display, '−12.000');
});

test('DMM DC Amps measures branch current accurately', () => {
  const circuit = createStarterCircuit();
  const res = measureMultimeter(circuit, {
    mode: 'current',
    branchId: 'R1',
  });
  assert.equal(res.ok, true);
  assert.ok(Math.abs(res.amps - 0.006) < 1e-9);
  assert.equal(res.display, '6.00');
  assert.equal(res.unit, 'mA');

  // Probe pair across R1 terminals (N1 -> N2)
  const acrossR1 = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 12, y: 8 },
    negPoint: { x: 18, y: 8 },
  });
  assert.equal(acrossR1.ok, true);
  assert.equal(acrossR1.branchId, 'R1');
  assert.equal(acrossR1.display, '6.00');
  assert.equal(acrossR1.unit, 'mA');

  // Reversed probes across R1 -> negative current sign
  const reversedR1 = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 18, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(reversedR1.ok, true);
  assert.equal(reversedR1.display, '−6.00');
  assert.equal(reversedR1.unit, 'mA');

  // Probes along bottom wire W3 (current flows (20,12) -> (10,12))
  const alongWire = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 20, y: 12 },
    negPoint: { x: 10, y: 12 },
  });
  assert.equal(alongWire.ok, true);
  assert.equal(alongWire.display, '6.00');
  assert.equal(alongWire.unit, 'mA');
});

test('DMM Ohms computes series, parallel, short, and open-loop resistance', () => {
  // Passive two 100 ohm resistors in series: (0,0)-(2,0)-(4,0)
  const passiveSeries = [
    { id: 'R1', type: 'resistor', from: { x: 0, y: 0 }, to: { x: 2, y: 0 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 2, y: 0 }, to: { x: 4, y: 0 }, value: 100 },
  ];
  const reqSeries = measureMultimeter(passiveSeries, {
    mode: 'resistance',
    posPoint: { x: 0, y: 0 },
    negPoint: { x: 4, y: 0 },
  });
  assert.equal(reqSeries.ok, true);
  assert.ok(Math.abs(reqSeries.ohms - 200) < 1e-9);
  assert.equal(reqSeries.display, '200.00');
  assert.equal(reqSeries.unit, 'Ω');

  // Same node -> 0.00 Ω
  const shortRes = measureMultimeter(passiveSeries, {
    mode: 'resistance',
    posPoint: { x: 0, y: 0 },
    negPoint: { x: 0, y: 0 },
  });
  assert.equal(shortRes.ok, true);
  assert.equal(shortRes.display, '0.00');

  // Disconnected branch -> OL
  const withIsolated = [
    ...passiveSeries,
    { id: 'R3', type: 'resistor', from: { x: 6, y: 0 }, to: { x: 8, y: 0 }, value: 50 },
  ];
  const openLoop = measureMultimeter(withIsolated, {
    mode: 'resistance',
    posPoint: { x: 0, y: 0 },
    negPoint: { x: 8, y: 0 },
  });
  assert.equal(openLoop.ok, true);
  assert.equal(openLoop.display, 'OL');

  // Starter series circuit with V1 present: probing across R2 gives 1.000 kΩ (not 500 Ω Thevenin)
  const starter = createStarterCircuit();
  const r2Only = measureMultimeter(starter, {
    mode: 'resistance',
    posPoint: { x: 20, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(r2Only.ok, true);
  assert.ok(Math.abs(r2Only.ohms - 1000) < 1e-9);
  assert.equal(r2Only.display, '1.000');
  assert.equal(r2Only.unit, 'kΩ');

  // Probing across R1 + R2 gives 2.000 kΩ
  const rSeries = measureMultimeter(starter, {
    mode: 'resistance',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(rSeries.ok, true);
  assert.ok(Math.abs(rSeries.ohms - 2000) < 1e-9);
  assert.equal(rSeries.display, '2.000');
  assert.equal(rSeries.unit, 'kΩ');

  // Parallel 100 Ω and 200 Ω resistors with V1 present -> 66.67 Ω
  const parallel = [
    { id: 'V1', type: 'voltage_source', from: { x: 5, y: 6 }, to: { x: 5, y: 4 }, value: 12 },
    { id: 'W1', type: 'wire', from: { x: 5, y: 4 }, to: { x: 10, y: 4 } },
    { id: 'R1', type: 'resistor', from: { x: 8, y: 4 }, to: { x: 8, y: 6 }, value: 100 },
    { id: 'R2', type: 'resistor', from: { x: 10, y: 4 }, to: { x: 10, y: 6 }, value: 200 },
    { id: 'W2', type: 'wire', from: { x: 10, y: 6 }, to: { x: 5, y: 6 } },
    { id: 'G1', type: 'ground', at: { x: 5, y: 6 } },
  ];
  const rParallel = measureMultimeter(parallel, {
    mode: 'resistance',
    posPoint: { x: 10, y: 4 },
    negPoint: { x: 5, y: 6 },
  });
  assert.equal(rParallel.ok, true);
  assert.ok(Math.abs(rParallel.ohms - 200 / 3) < 1e-6);
  assert.equal(rParallel.display, '66.67');
});

test('pickDefaultDmmTargets selects valid starter probes', () => {
  const circuit = createStarterCircuit();
  const defaults = pickDefaultDmmTargets(circuit);
  const res = measureMultimeter(circuit, { mode: 'voltage', ...defaults });
  assert.equal(res.ok, true);
  assert.equal(res.display, '+6.000');
});

test('DMM reports disconnected state when probes or branch are cleared', () => {
  const circuit = createStarterCircuit();

  const vDisc = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: null,
    negPoint: null,
  });
  assert.equal(vDisc.ok, false);
  assert.equal(vDisc.display, '—');
  assert.match(vDisc.subtitle, /Disconnected/i);

  const aDisc = measureMultimeter(circuit, {
    mode: 'current',
    branchId: null,
  });
  assert.equal(aDisc.ok, false);
  assert.equal(aDisc.display, '—');
  assert.match(aDisc.subtitle, /Disconnected/i);

  const rDisc = measureMultimeter(circuit, {
    mode: 'resistance',
    posPoint: null,
    negPoint: null,
  });
  assert.equal(rDisc.ok, false);
  assert.equal(rDisc.display, '—');
  assert.match(rDisc.subtitle, /Disconnected/i);
});

test('DMM requires running circuit when requireRunning is true and settles to accurate reading over 1s', () => {
  const circuit = createStarterCircuit();

  // Circuit stopped -> returns standby '---' for voltage, current, and resistance
  const stoppedV = measureMultimeter(
    circuit,
    { mode: 'voltage', posPoint: { x: 20, y: 8 }, negPoint: { x: 14, y: 12 } },
    { requireRunning: true, isRunning: false }
  );
  assert.equal(stoppedV.ok, false);
  assert.equal(stoppedV.standby, true);
  assert.equal(stoppedV.display, '---');

  const stoppedR = measureMultimeter(
    circuit,
    { mode: 'resistance', posPoint: { x: 20, y: 8 }, negPoint: { x: 14, y: 12 } },
    { requireRunning: true, isRunning: false }
  );
  assert.equal(stoppedR.ok, false);
  assert.equal(stoppedR.standby, true);
  assert.equal(stoppedR.display, '---');

  // Circuit running -> settles smoothly then matches exact reading at progress = 1
  const exactV = measureMultimeter(
    circuit,
    { mode: 'voltage', posPoint: { x: 20, y: 8 }, negPoint: { x: 14, y: 12 } },
    { requireRunning: true, isRunning: true }
  );
  assert.equal(exactV.ok, true);
  assert.equal(exactV.display, '+6.000');

  const early = formatDmmSettlingMeasurement(exactV, 0.2, 2);
  assert.equal(early.ok, true);
  assert.equal(early.settling, true);
  assert.notEqual(early.display, exactV.display);
  assert.match(early.subtitle, /Settling/i);

  const settled = formatDmmSettlingMeasurement(exactV, 1, 14);
  assert.equal(settled.display, '+6.000');
  assert.equal(settled.settling, undefined);

  const exactA = measureMultimeter(circuit, { mode: 'current', branchId: 'R1' });
  const settledA = formatDmmSettlingMeasurement(exactA, 1, 14);
  assert.equal(settledA.display, '6.00');
  assert.equal(settledA.unit, 'mA');
});

test('DMM measures resistance and current accurately across closed and open switches', () => {
  const withClosedSwitch = createStarterCircuit().map((c) =>
    c.id === 'W1'
      ? { id: 'S1', type: 'switch', from: { x: 10, y: 8 }, to: { x: 12, y: 8 }, closed: true }
      : c
  );
  const withOpenSwitch = withClosedSwitch.map((c) =>
    c.id === 'S1' ? { ...c, closed: false } : c
  );

  const ohmClosed = measureMultimeter(withClosedSwitch, {
    mode: 'resistance',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(ohmClosed.ok, true);
  assert.equal(ohmClosed.display, '0.00');
  assert.equal(ohmClosed.unit, 'Ω');

  const ohmOpen = measureMultimeter(withOpenSwitch, {
    mode: 'resistance',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(ohmOpen.ok, true);
  assert.equal(ohmOpen.display, 'OL');

  const ampClosed = measureMultimeter(withClosedSwitch, {
    mode: 'current',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(ampClosed.ok, true);
  assert.equal(ampClosed.display, '6.00');
  assert.equal(ampClosed.unit, 'mA');

  const ampOpen = measureMultimeter(withOpenSwitch, {
    mode: 'current',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(ampOpen.ok, true);
  assert.equal(ampOpen.display, '0.0000');
  assert.equal(ampOpen.unit, 'A');
});

test('DMM measures voltage, current, and resistance cleanly with a DC current source', () => {
  const circuit = [
    { id: 'I1', type: 'current_source', from: { x: 2, y: 6 }, to: { x: 2, y: 2 }, value: 0.01 },
    { id: 'W1', type: 'wire', from: { x: 2, y: 2 }, to: { x: 6, y: 2 } },
    { id: 'R1', type: 'resistor', from: { x: 6, y: 2 }, to: { x: 6, y: 6 }, value: 1000 },
    { id: 'W2', type: 'wire', from: { x: 6, y: 6 }, to: { x: 2, y: 6 } },
    { id: 'G1', type: 'ground', at: { x: 2, y: 6 } },
  ];

  // Voltage across I1/R1 = +10.000 V
  const vRes = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: { x: 2, y: 2 },
    negPoint: { x: 2, y: 6 },
  });
  assert.equal(vRes.ok, true);
  assert.equal(vRes.display, '+10.000');
  assert.equal(vRes.unit, 'V');

  // Current via branchId on I1 = 10.00 mA
  const aBranch = measureMultimeter(circuit, {
    mode: 'current',
    branchId: 'I1',
  });
  assert.equal(aBranch.ok, true);
  assert.equal(aBranch.display, '10.00');
  assert.equal(aBranch.unit, 'mA');

  // Current via probe pair across I1 terminals
  const aProbes = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 2, y: 6 },
    negPoint: { x: 2, y: 2 },
  });
  assert.equal(aProbes.ok, true);
  assert.equal(aProbes.branchId, 'I1');
  assert.equal(aProbes.display, '10.00');
  assert.equal(aProbes.unit, 'mA');

  // Ohms mode treats ideal current source as open => sees R1 = 1.000 kΩ
  const ohmRes = measureMultimeter(circuit, {
    mode: 'resistance',
    posPoint: { x: 2, y: 2 },
    negPoint: { x: 2, y: 6 },
  });
  assert.equal(ohmRes.ok, true);
  assert.equal(ohmRes.display, '1.000');
  assert.equal(ohmRes.unit, 'kΩ');
});

