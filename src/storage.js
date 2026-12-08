export const STORAGE_KEY = 'nodal_circuit_lab_saves_v1';

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function getDefaultStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function loadSavedCircuits(storage = getDefaultStorage()) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    return [];
  }
}

function persistCircuits(storage, records) {
  if (!storage) return;
  storage.setItem(STORAGE_KEY, JSON.stringify(records));
}

export function saveNewCircuit(
  { name, components, dmm },
  storage = getDefaultStorage()
) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a circuit name to save.' };
  }

  const now = new Date().toISOString();
  const record = {
    id: `cir_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    components: cloneData(components || []),
    dmm: dmm ? cloneData(dmm) : null,
    updatedAt: now,
  };

  const existing = loadSavedCircuits(storage);
  const next = [record, ...existing];
  persistCircuits(storage, next);
  return { ok: true, record, records: next };
}

export function updateSavedCircuit(
  id,
  { name, components, dmm },
  storage = getDefaultStorage()
) {
  const existing = loadSavedCircuits(storage);
  const target = existing.find((item) => item.id === id);
  if (!target) {
    return { ok: false, error: 'Saved circuit was not found.' };
  }

  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a circuit name before updating.' };
  }

  const updated = {
    ...target,
    name: trimmed,
    components: cloneData(components || []),
    dmm: dmm ? cloneData(dmm) : null,
    updatedAt: new Date().toISOString(),
  };

  const next = [updated, ...existing.filter((item) => item.id !== id)];
  persistCircuits(storage, next);
  return { ok: true, record: updated, records: next };
}

export function deleteSavedCircuit(id, storage = getDefaultStorage()) {
  const existing = loadSavedCircuits(storage);
  const next = existing.filter((item) => item.id !== id);
  persistCircuits(storage, next);
  return next;
}
