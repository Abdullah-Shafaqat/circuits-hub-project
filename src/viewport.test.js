import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_VIEW_HEIGHT,
  clampZoom,
  clientToWorld,
  computeCircuitCenterWorld,
  computeViewBox,
  resolvePlacementPoint,
  worldToClientOffset,
  worldToGrid,
  zoomAtPoint,
} from './viewport.js';

test('computeViewBox preserves aspect ratio and scales inversely with zoom', () => {
  const vb = computeViewBox({
    centerX: 500,
    centerY: 300,
    zoom: 1,
    widthPx: 900,
    heightPx: 600,
  });
  assert.equal(vb.height, BASE_VIEW_HEIGHT);
  assert.equal(vb.width, 900);
  assert.equal(vb.x, 50);
  assert.equal(vb.y, 0);

  const zoomed = computeViewBox({
    centerX: 500,
    centerY: 300,
    zoom: 2,
    widthPx: 900,
    heightPx: 600,
  });
  assert.equal(zoomed.height, 300);
  assert.equal(zoomed.width, 450);
  assert.equal(zoomed.x, 275);
  assert.equal(zoomed.y, 150);
});

test('clientToWorld and worldToClientOffset round-trip accurately across pan and zoom', () => {
  const rect = { left: 100, top: 50, width: 800, height: 500 };
  const vb = computeViewBox({
    centerX: -120,
    centerY: 840,
    zoom: 1.5,
    widthPx: rect.width,
    heightPx: rect.height,
  });

  const world = clientToWorld(500, 300, rect, vb);
  assert.ok(Math.abs(world.x - -120) < 1e-9);
  assert.ok(Math.abs(world.y - 840) < 1e-9);

  const offset = worldToClientOffset(world.x, world.y, rect, vb);
  assert.ok(Math.abs(offset.left - 400) < 1e-9);
  assert.ok(Math.abs(offset.top - 250) < 1e-9);

  const g = worldToGrid(36 + -7 * 32 + 4, 36 + 14 * 32 - 5, 36, 32);
  assert.deepEqual(g, { x: -7, y: 14 });
});

test('zoomAtPoint anchors the world coordinate under the pointer', () => {
  const rect = { left: 0, top: 0, width: 900, height: 600 };
  const centerX = 516;
  const centerY = 356;
  const oldVb = computeViewBox({ centerX, centerY, zoom: 1, widthPx: 900, heightPx: 600 });
  const pointerWorld = clientToWorld(675, 180, rect, oldVb);

  const next = zoomAtPoint({
    centerX,
    centerY,
    zoom: 1,
    nextZoom: 1.6,
    anchorWorldX: pointerWorld.x,
    anchorWorldY: pointerWorld.y,
  });

  const newVb = computeViewBox({
    centerX: next.centerX,
    centerY: next.centerY,
    zoom: next.zoom,
    widthPx: 900,
    heightPx: 600,
  });
  const afterWorld = clientToWorld(675, 180, rect, newVb);
  assert.ok(Math.abs(afterWorld.x - pointerWorld.x) < 1e-9);
  assert.ok(Math.abs(afterWorld.y - pointerWorld.y) < 1e-9);
  assert.equal(clampZoom(10), 3.0);
  assert.equal(clampZoom(0.05), 0.25);
});

test('computeCircuitCenterWorld calculates bounding center across negative and positive coordinates', () => {
  const comps = [
    { id: 'V1', type: 'voltage_source', from: { x: -10, y: 20 }, to: { x: -10, y: 10 }, value: 12 },
    { id: 'R1', type: 'resistor', from: { x: 10, y: 10 }, to: { x: 10, y: 20 }, value: 100 },
  ];
  const center = computeCircuitCenterWorld(comps, 36, 32);
  assert.deepEqual(center, { x: 36 + 0 * 32, y: 36 + 15 * 32 });
});

test('resolvePlacementPoint snaps component side clicks to the nearest electrical terminal', () => {
  const comps = [
    { id: 'R1', type: 'resistor', from: { x: -6, y: 4 }, to: { x: 0, y: 4 }, value: 100 },
    { id: 'V1', type: 'voltage_source', from: { x: -6, y: 8 }, to: { x: -6, y: 4 }, value: 10 },
    { id: 'G1', type: 'ground', at: { x: -6, y: 8 } },
  ];

  // Click along left lead of R1 -> snaps to from (-6, 4)
  assert.deepEqual(
    resolvePlacementPoint({
      worldX: 36 + -4.8 * 32,
      worldY: 36 + 4.1 * 32,
      components: comps,
      padding: 36,
      cell: 32,
      zoom: 1,
    }),
    { x: -6, y: 4 }
  );

  // Click along right lead of R1 -> snaps to to (0, 4)
  assert.deepEqual(
    resolvePlacementPoint({
      worldX: 36 + -1.2 * 32,
      worldY: 36 + 3.9 * 32,
      components: comps,
      padding: 36,
      cell: 32,
      zoom: 1,
    }),
    { x: 0, y: 4 }
  );

  // Click 1 full grid cell above R1 -> resolves to open grid cell (-3, 3)
  assert.deepEqual(
    resolvePlacementPoint({
      worldX: 36 + -3 * 32,
      worldY: 36 + 3 * 32,
      components: comps,
      padding: 36,
      cell: 32,
      zoom: 1,
    }),
    { x: -3, y: 3 }
  );

  // Click on ground earth bars below (-6, 8) -> snaps to (-6, 8)
  assert.deepEqual(
    resolvePlacementPoint({
      worldX: 36 + -6 * 32,
      worldY: 36 + 8 * 32 + 16,
      components: comps,
      padding: 36,
      cell: 32,
      zoom: 1,
    }),
    { x: -6, y: 8 }
  );
});
