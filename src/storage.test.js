import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteSavedCircuit,
  loadSavedCircuits,
  saveNewCircuit,
  updateSavedCircuit,
} from './storage.js';
import { createStarterCircuit } from './solver.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('saves, loads, updates, and deletes circuits cleanly', () => {
  const storage = createMemoryStorage();
  const starter = createStarterCircuit();

  // Reject empty name
  const emptyRes = saveNewCircuit({ name: '   ', components: starter }, storage);
  assert.equal(emptyRes.ok, false);

  // Save new circuit
  const saved = saveNewCircuit(
    { name: 'Series Lab 1', components: starter, dmm: { mode: 'voltage' } },
    storage
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.records.length, 1);
  assert.equal(saved.record.name, 'Series Lab 1');

  // Verify deep clone independence
  starter[0].value = 99;
  const loaded = loadSavedCircuits(storage);
  assert.equal(loaded[0].components[0].value, 12);

  // Update existing circuit
  const updatedCircuit = createStarterCircuit().map((c) =>
    c.id === 'R2' ? { ...c, value: 470 } : c
  );
  const upd = updateSavedCircuit(
    saved.record.id,
    { name: 'Series Lab 1 Updated', components: updatedCircuit },
    storage
  );
  assert.equal(upd.ok, true);
  assert.equal(upd.record.name, 'Series Lab 1 Updated');
  assert.equal(
    upd.record.components.find((c) => c.id === 'R2').value,
    470
  );

  // Verify list still has 1 entry (updated in place)
  const afterUpd = loadSavedCircuits(storage);
  assert.equal(afterUpd.length, 1);
  assert.equal(afterUpd[0].name, 'Series Lab 1 Updated');

  // Delete entry
  const afterDel = deleteSavedCircuit(saved.record.id, storage);
  assert.equal(afterDel.length, 0);
});

test('handles restricted storage that throws SecurityError without crashing', () => {
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError: Access denied');
    },
    setItem() {
      throw new Error('SecurityError: Access denied');
    },
  };

  assert.deepEqual(loadSavedCircuits(brokenStorage), []);
  const res = saveNewCircuit(
    { name: 'Offline Test', components: createStarterCircuit() },
    brokenStorage
  );
  assert.equal(res.ok, true);
  assert.equal(res.record.name, 'Offline Test');
});

