import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history.js';

test('undo and redo track component edits, delete-all, and clear redo stack on new branch', () => {
  const initial = {
    components: [{ id: 'R1', type: 'resistor', from: { x: 1, y: 1 }, to: { x: 3, y: 1 }, value: 100 }],
    dmm: { mode: 'voltage', posPoint: null, negPoint: null, branchId: null },
    selectedId: null,
  };

  let history = createHistory(initial);
  assert.equal(canUndo(history), false);
  assert.equal(canRedo(history), false);

  const added = {
    ...initial,
    components: [
      ...initial.components,
      { id: 'G1', type: 'ground', at: { x: 1, y: 1 } },
    ],
    selectedId: 'G1',
  };
  history = pushHistory(history, added);
  assert.equal(canUndo(history), true);
  assert.equal(canRedo(history), false);

  // Delete all
  const cleared = {
    components: [],
    dmm: { mode: 'voltage', posPoint: null, negPoint: null, branchId: null },
    selectedId: null,
  };
  history = pushHistory(history, cleared);
  assert.equal(history.present.components.length, 0);

  // Undo Delete All -> restores 2 components
  let res = undoHistory(history);
  assert.equal(res.changed, true);
  history = res.history;
  assert.equal(res.snapshot.components.length, 2);
  assert.equal(canRedo(history), true);

  // Undo Add G1 -> restores 1 component
  res = undoHistory(history);
  assert.equal(res.changed, true);
  history = res.history;
  assert.equal(res.snapshot.components.length, 1);
  assert.equal(canUndo(history), false);

  // Redo Add G1 -> restores 2 components
  res = redoHistory(history);
  assert.equal(res.changed, true);
  history = res.history;
  assert.equal(res.snapshot.components.length, 2);

  // New edit clears redo future
  const edited = {
    ...res.snapshot,
    components: [
      { id: 'R1', type: 'resistor', from: { x: 1, y: 1 }, to: { x: 3, y: 1 }, value: 250 },
      { id: 'G1', type: 'ground', at: { x: 1, y: 1 } },
    ],
  };
  history = pushHistory(history, edited);
  assert.equal(canRedo(history), false);
  assert.equal(history.present.components[0].value, 250);
});
