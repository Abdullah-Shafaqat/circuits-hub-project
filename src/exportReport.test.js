import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPORT_WIDTH,
  buildReportFilename,
  computeExportBounds,
  computeReportLayout,
  formatReportTimestamp,
} from './exportReport.js';
import { createStarterCircuit, solveCircuit } from './solver.js';

test('buildReportFilename and formatReportTimestamp generate clean PC-safe names', () => {
  const date = new Date(2026, 11, 23, 21, 5);
  assert.equal(formatReportTimestamp(date), '2026-12-23 21:05');
  assert.equal(
    buildReportFilename('Voltage Divider #1!', date),
    'circuits-hub-voltage-divider-1-2026-12-23.png'
  );
  assert.equal(
    buildReportFilename('', date),
    'circuits-hub-report-2026-12-23.png'
  );
});

test('computeExportBounds tightly frames circuit components and excludes DMM overlays', () => {
  const comps = [
    ...createStarterCircuit(),
    { id: 'DMM1', type: 'dmm', at: { x: 100, y: 100 } },
  ];
  const bounds = computeExportBounds(comps);
  assert.equal(bounds.empty, false);
  // Far-away DMM tool must not stretch the schematic frame
  assert.ok(bounds.maxX < 40, `expected maxX < 40, got ${bounds.maxX}`);
  assert.ok(bounds.maxY < 30, `expected maxY < 30, got ${bounds.maxY}`);
  assert.ok(bounds.widthCells > 6 && bounds.heightCells > 4);

  const emptyBounds = computeExportBounds([]);
  assert.equal(emptyBounds.empty, true);
});

test('computeReportLayout scales height dynamically for larger circuits without clipping', () => {
  const series = createStarterCircuit();
  const seriesSolved = solveCircuit(series);
  const seriesLayout = computeReportLayout(seriesSolved, series);

  assert.equal(seriesLayout.width, REPORT_WIDTH);
  assert.ok(seriesLayout.height > seriesLayout.card.h);
  assert.ok(seriesLayout.summaryBox !== null);
  assert.ok(seriesLayout.footer.y + seriesLayout.footer.h === seriesLayout.card.y + seriesLayout.card.h);
  assert.ok(seriesLayout.nodesTable.y > seriesLayout.kpi.y + seriesLayout.kpi.h);
  assert.ok(seriesLayout.branchTable.y > seriesLayout.nodesTable.y + seriesLayout.nodesTable.h);

  // Build a taller 6-resistor series ladder and verify layout grows cleanly
  const many = [
    { id: 'V1', type: 'voltage_source', from: { x: 2, y: 8 }, to: { x: 2, y: 2 }, value: 12 },
    { id: 'G1', type: 'ground', at: { x: 2, y: 8 } },
    { id: 'W_top', type: 'wire', from: { x: 2, y: 2 }, to: { x: 14, y: 2 } },
    { id: 'W_bot', type: 'wire', from: { x: 14, y: 8 }, to: { x: 2, y: 8 } },
  ];
  for (let i = 0; i < 6; i++) {
    const x = 4 + i * 2;
    many.push({ id: `R${i + 1}`, type: 'resistor', from: { x, y: 2 }, to: { x, y: 8 }, value: 100 * (i + 1) });
  }
  const manySolved = solveCircuit(many);
  assert.equal(manySolved.ok, true);
  const manyLayout = computeReportLayout(manySolved, many);
  assert.ok(manyLayout.height > seriesLayout.height);
});
