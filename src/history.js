function cloneSnapshot(snapshot) {
  return {
    components: JSON.parse(JSON.stringify(snapshot.components || [])),
    dmm: JSON.parse(JSON.stringify(snapshot.dmm || {})),
    selectedId: snapshot.selectedId ?? null,
  };
}

export function snapshotsEqual(a, b) {
  if (!a || !b) return false;
  return (
    JSON.stringify(a.components || []) === JSON.stringify(b.components || []) &&
    JSON.stringify(a.dmm || {}) === JSON.stringify(b.dmm || {})
  );
}

export function createHistory(initialSnapshot, maxEntries = 60) {
  return {
    past: [],
    present: cloneSnapshot(initialSnapshot),
    future: [],
    maxEntries,
  };
}

export function canUndo(history) {
  return Boolean(history && history.past.length > 0);
}

export function canRedo(history) {
  return Boolean(history && history.future.length > 0);
}

export function pushHistory(history, nextSnapshot, previousSnapshotOverride = null) {
  const next = cloneSnapshot(nextSnapshot);
  const base = previousSnapshotOverride
    ? cloneSnapshot(previousSnapshotOverride)
    : history.present;

  if (snapshotsEqual(base, next)) {
    return {
      ...history,
      present: next,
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
    future: [],
  };
}

export function undoHistory(history) {
  if (!canUndo(history)) {
    return { changed: false, history, snapshot: history.present };
  }
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const nextHistory = {
    ...history,
    past: nextPast,
    present: cloneSnapshot(previous),
    future: [cloneSnapshot(history.present), ...history.future],
  };
  return {
    changed: true,
    history: nextHistory,
    snapshot: cloneSnapshot(previous),
  };
}

export function redoHistory(history) {
  if (!canRedo(history)) {
    return { changed: false, history, snapshot: history.present };
  }
  const [next, ...restFuture] = history.future;
  const nextHistory = {
    ...history,
    past: [...history.past, cloneSnapshot(history.present)],
    present: cloneSnapshot(next),
    future: restFuture,
  };
  return {
    changed: true,
    history: nextHistory,
    snapshot: cloneSnapshot(next),
  };
}
