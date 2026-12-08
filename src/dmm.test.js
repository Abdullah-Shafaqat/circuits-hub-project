import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterCircuit } from './solver.js';
import { measureMultimeter, pickDefaultDmmTargets } from './dmm.js';

test('DMM DC Volts measures node and differential branch voltages', () => {
  const circuit = createStarterCircuit();

  // Measure N2 (20,8) referenced to GND (14,12) -> +5.000 V
  const vN2 = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: { x: 20, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(vN2.ok, true);
  assert.ok(Math.abs(vN2.volts - 5) < 1e-9);
  assert.equal(vN2.display, '+5.000');
  assert.equal(vN2.unit, 'V');

  // Reverse probes: GND minus N1 -> -10.000 V
  const vRev = measureMultimeter(circuit, {
    mode: 'voltage',
    posPoint: { x: 14, y: 12 },
    negPoint: { x: 10, y: 8 },
  });
  assert.equal(vRev.ok, true);
  assert.ok(Math.abs(vRev.volts + 10) < 1e-9);
  assert.equal(vRev.display, '−10.000');
});

test('DMM DC Amps measures branch current accurately', () => {
  const circuit = createStarterCircuit();
  const res = measureMultimeter(circuit, {
    mode: 'current',
    branchId: 'R1',
  });
  assert.equal(res.ok, true);
  assert.ok(Math.abs(res.amps - 0.05) < 1e-9);
  assert.equal(res.display, '50.00');
  assert.equal(res.unit, 'mA');

  // Probe pair across R1 terminals (N1 -> N2)
  const acrossR1 = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 12, y: 8 },
    negPoint: { x: 18, y: 8 },
  });
  assert.equal(acrossR1.ok, true);
  assert.equal(acrossR1.branchId, 'R1');
  assert.equal(acrossR1.display, '50.00');
  assert.equal(acrossR1.unit, 'mA');

  // Reversed probes across R1 -> negative current sign
  const reversedR1 = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 18, y: 8 },
    negPoint: { x: 12, y: 8 },
  });
  assert.equal(reversedR1.ok, true);
  assert.equal(reversedR1.display, '−50.00');
  assert.equal(reversedR1.unit, 'mA');

  // Probes along bottom wire W3 (current flows (20,12) -> (10,12))
  const alongWire = measureMultimeter(circuit, {
    mode: 'current',
    posPoint: { x: 20, y: 12 },
    negPoint: { x: 10, y: 12 },
  });
  assert.equal(alongWire.ok, true);
  assert.equal(alongWire.display, '50.00');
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

  // Starter series circuit with V1 present: probing across R2 gives 100.00 Ω (not 50 Ω Thevenin)
  const starter = createStarterCircuit();
  const r2Only = measureMultimeter(starter, {
    mode: 'resistance',
    posPoint: { x: 20, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(r2Only.ok, true);
  assert.ok(Math.abs(r2Only.ohms - 100) < 1e-9);
  assert.equal(r2Only.display, '100.00');

  // Probing across R1 + R2 gives 200.00 Ω
  const rSeries = measureMultimeter(starter, {
    mode: 'resistance',
    posPoint: { x: 10, y: 8 },
    negPoint: { x: 14, y: 12 },
  });
  assert.equal(rSeries.ok, true);
  assert.ok(Math.abs(rSeries.ohms - 200) < 1e-9);
  assert.equal(rSeries.display, '200.00');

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
  assert.equal(res.display, '+5.000');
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

