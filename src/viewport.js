export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 3.0;
export const BASE_VIEW_HEIGHT = 600;

export function clampZoom(zoom) {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom * 1000) / 1000));
}

/**
 * Computes an SVG viewBox centered at (centerX, centerY) in world pixels,
 * matching the container's aspect ratio so 1 world unit in X equals 1 world unit in Y.
 */
export function computeViewBox({
  centerX,
  centerY,
  zoom = 1,
  widthPx = 900,
  heightPx = 600,
}) {
  const safeZoom = clampZoom(zoom);
  const safeW = widthPx > 10 ? widthPx : 900;
  const safeH = heightPx > 10 ? heightPx : 600;
  const aspect = safeW / safeH;

  const height = BASE_VIEW_HEIGHT / safeZoom;
  const width = height * aspect;

  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
  };
}

export function clientToWorld(clientX, clientY, rect, viewBox) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: viewBox.x + viewBox.width / 2, y: viewBox.y + viewBox.height / 2 };
  }
  return {
    x: viewBox.x + ((clientX - rect.left) / rect.width) * viewBox.width,
    y: viewBox.y + ((clientY - rect.top) / rect.height) * viewBox.height,
  };
}

export function worldToClientOffset(worldX, worldY, rect, viewBox) {
  if (!rect || rect.width <= 0 || rect.height <= 0 || viewBox.width <= 0 || viewBox.height <= 0) {
    return { left: 0, top: 0 };
  }
  return {
    left: ((worldX - viewBox.x) / viewBox.width) * rect.width,
    top: ((worldY - viewBox.y) / viewBox.height) * rect.height,
  };
}

export function worldToGrid(worldX, worldY, padding, cell) {
  return {
    x: Math.round((worldX - padding) / cell),
    y: Math.round((worldY - padding) / cell),
  };
}

/**
 * Computes new center & zoom so the world point under the cursor remains stationary while zooming.
 */
export function zoomAtPoint({
  centerX,
  centerY,
  zoom,
  nextZoom,
  anchorWorldX,
  anchorWorldY,
}) {
  const oldZoom = clampZoom(zoom);
  const clampedNext = clampZoom(nextZoom);
  const ratio = oldZoom / clampedNext;

  return {
    zoom: clampedNext,
    centerX: anchorWorldX + (centerX - anchorWorldX) * ratio,
    centerY: anchorWorldY + (centerY - anchorWorldY) * ratio,
  };
}

/**
 * Computes the world-pixel bounding center of all placed components.
 */
export function computeCircuitCenterWorld(components, padding, cell, fallbackGrid = { x: 15, y: 10 }) {
  if (!Array.isArray(components) || components.length === 0) {
    return {
      x: padding + fallbackGrid.x * cell,
      y: padding + fallbackGrid.y * cell,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const include = (pt) => {
    if (!pt) return;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  };

  for (const c of components) {
    if (c.type === 'ground' || c.type === 'dmm') {
      include(c.at);
    } else {
      include(c.from);
      include(c.to);
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      x: padding + fallbackGrid.x * cell,
      y: padding + fallbackGrid.y * cell,
    };
  }

  return {
    x: padding + ((minX + maxX) / 2) * cell,
    y: padding + ((minY + maxY) / 2) * cell,
  };
}
