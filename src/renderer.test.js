import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSolvedOverlayKey } from './renderer.js';

const baseSolve = {
  ok: true,
  branches: [
    {
      id: 'V1',
      type: 'voltage_source',
      current: 0.006,
      directionFromPoint: { x: 8, y: 12 },
      directionToPoint: { x: 8, y: 8 },
    },
    {
      id: 'R1',
      type: 'resistor',
      current: 0.006,
      directionFromPoint: { x: 8, y: 8 },
      directionToPoint: { x: 14, y: 8 },
    },
  ],
  wireFlows: [
    {
      current: 0.006,
      directionFromPoint: { x: 14, y: 8 },
      directionToPoint: { x: 14, y: 12 },
    },
  ],
};

const baseComponents = [
  { id: 'G1', type: 'ground', at: { x: 8, y: 12 } },
  { id: 'R1', type: 'resistor', from: { x: 8, y: 8 }, to: { x: 14, y: 8 }, value: 1000 },
];

test('buildSolvedOverlayKey stays stable for unrelated UI changes and invalidates on circuit/flow changes', () => {
  const k1 = buildSolvedOverlayKey(baseSolve, baseComponents, true);
  // Cloned equivalent data produces the exact same key (keeps animated dots mounted)
  const k2 = buildSolvedOverlayKey(
    structuredClone(baseSolve),
    structuredClone(baseComponents),
    true
  );
  assert.equal(k1, k2);

  // Toggling Current Flow invalidates
  assert.notEqual(k1, buildSolvedOverlayKey(baseSolve, baseComponents, false));

  // Stopping / clearing / failed solve returns 'none'
  assert.equal(buildSolvedOverlayKey(null, baseComponents, true), 'none');
  assert.equal(buildSolvedOverlayKey({ ok: false }, baseComponents, true), 'none');

  // Changing branch current invalidates
  const higherCurrent = structuredClone(baseSolve);
  higherCurrent.branches[0].current = 0.012;
  assert.notEqual(k1, buildSolvedOverlayKey(higherCurrent, baseComponents, true));

  // Flipping current direction invalidates
  const flipped = structuredClone(baseSolve);
  flipped.branches[1].directionFromPoint = { x: 14, y: 8 };
  flipped.branches[1].directionToPoint = { x: 8, y: 8 };
  assert.notEqual(k1, buildSolvedOverlayKey(flipped, baseComponents, true));

  // Moving a ground marker invalidates
  const movedGround = [{ id: 'G1', type: 'ground', at: { x: 10, y: 12 } }];
  assert.notEqual(k1, buildSolvedOverlayKey(baseSolve, movedGround, true));
});
