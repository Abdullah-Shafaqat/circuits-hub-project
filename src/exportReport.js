import {
  formatCurrent,
  formatPower,
  formatVoltage,
  getSegmentPoints,
  pointKey,
} from './solver.js';

export const REPORT_SCALE = 2;
export const REPORT_WIDTH = 1120;
export const REPORT_SHEET_MARGIN = 28;
export const REPORT_CARD_PAD = 28;

/**
 * Formats a Date into a clean report timestamp ("YYYY-MM-DD HH:mm").
 */
export function formatReportTimestamp(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Generates a safe, descriptive PNG filename for the exported circuit report.
 */
export function buildReportFilename(circuitName = '', date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const slug = String(circuitName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug
    ? `circuits-hub-${slug}-${datePart}.png`
    : `circuits-hub-report-${datePart}.png`;
}

/**
 * Computes tight world-grid bounds around the electrical circuit only
 * (excluding DMM overlay tools so the exported schematic stays clean).
 */
export function computeExportBounds(components, marginCells = 1.65) {
  const electrical = (components || []).filter((c) => c && c.type !== 'dmm');
  if (electrical.length === 0) {
    return {
      minX: -marginCells,
      minY: -marginCells,
      maxX: 10 + marginCells,
      maxY: 6 + marginCells,
      widthCells: 10 + marginCells * 2,
      heightCells: 6 + marginCells * 2,
      empty: true,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (pt, extra = 0) => {
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
    minX = Math.min(minX, pt.x - extra);
    minY = Math.min(minY, pt.y - extra);
    maxX = Math.max(maxX, pt.x + extra);
    maxY = Math.max(maxY, pt.y + extra);
  };

  for (const c of electrical) {
    if (c.type === 'ground') {
      expand(c.at, 0.9);
    } else {
      expand(c.from, 0.65);
      expand(c.to, 0.65);
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: -marginCells,
      minY: -marginCells,
      maxX: 10 + marginCells,
      maxY: 6 + marginCells,
      widthCells: 10 + marginCells * 2,
      heightCells: 6 + marginCells * 2,
      empty: true,
    };
  }

  minX -= marginCells;
  minY -= marginCells;
  maxX += marginCells;
  maxY += marginCells;

  // Ensure minimum balanced aspect padding for very small/flat circuits
  const minSpanX = 6;
  const minSpanY = 4;
  if (maxX - minX < minSpanX) {
    const cx = (minX + maxX) / 2;
    minX = cx - minSpanX / 2;
    maxX = cx + minSpanX / 2;
  }
  if (maxY - minY < minSpanY) {
    const cy = (minY + maxY) / 2;
    minY = cy - minSpanY / 2;
    maxY = cy + minSpanY / 2;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    widthCells: maxX - minX,
    heightCells: maxY - minY,
    empty: false,
  };
}

/**
 * Computes exact pixel layout for every section of the exported PNG report
 * so dynamic table heights never clip or overlap.
 */
export function computeReportLayout(solveResult, components) {
  const cardX = REPORT_SHEET_MARGIN;
  const cardY = REPORT_SHEET_MARGIN;
  const cardW = REPORT_WIDTH - REPORT_SHEET_MARGIN * 2;
  const contentX = cardX + REPORT_CARD_PAD;
  const contentW = cardW - REPORT_CARD_PAD * 2;

  const headerH = 92;
  let y = cardY + headerH + 22;

  // Schematic section
  const bounds = computeExportBounds(components);
  const idealSchemH = Math.round(
    Math.min(430, Math.max(290, (bounds.heightCells / bounds.widthCells) * contentW))
  );
  const schematicSection = {
    x: contentX,
    y,
    w: contentW,
    headerH: 30,
    boxY: y + 30,
    boxH: idealSchemH,
  };
  y = schematicSection.boxY + schematicSection.boxH + 20;

  const isSolved = Boolean(solveResult && solveResult.ok);
  const nodes = isSolved ? solveResult.nodes || [] : [];
  const branches = isSolved ? solveResult.branches || [] : [];
  const resistors = branches.filter((b) => b.type === 'resistor');
  const summaryLines =
    isSolved && solveResult.summaryText
      ? String(solveResult.summaryText).replace(/\r/g, '').split('\n')
      : [];

  // KPI summary row
  const kpiRect = { x: contentX, y, w: contentW, h: 68 };
  y += kpiRect.h + 20;

  // Side-by-side Node Voltages & Resistor Voltages
  const colGap = 18;
  const leftColW = Math.round(contentW * 0.36);
  const rightColW = contentW - leftColW - colGap;
  const rowH = 32;
  const tableHeaderH = 34;
  const tableTitleH = 38;

  const nodeRows = Math.max(1, nodes.length);
  const resRows = Math.max(1, resistors.length);
  const pairH =
    tableTitleH + tableHeaderH + Math.max(nodeRows, resRows) * rowH + 10;

  const nodesTable = {
    x: contentX,
    y,
    w: leftColW,
    h: pairH,
    titleH: tableTitleH,
    headerH: tableHeaderH,
    rowH,
  };
  const resistorsTable = {
    x: contentX + leftColW + colGap,
    y,
    w: rightColW,
    h: pairH,
    titleH: tableTitleH,
    headerH: tableHeaderH,
    rowH,
  };
  y += pairH + 18;

  // Full-width Branch Currents table
  const branchRows = Math.max(1, branches.length);
  const branchTable = {
    x: contentX,
    y,
    w: contentW,
    h: tableTitleH + tableHeaderH + branchRows * rowH + 10,
    titleH: tableTitleH,
    headerH: tableHeaderH,
    rowH,
  };
  y += branchTable.h + 18;

  // Printed summary monospace box
  const summaryLineH = 18;
  const summaryBox =
    summaryLines.length > 0
      ? {
          x: contentX,
          y,
          w: contentW,
          titleH: 36,
          h: 36 + 22 + summaryLines.length * summaryLineH + 12,
          lineH: summaryLineH,
        }
      : null;
  if (summaryBox) {
    y += summaryBox.h + 20;
  }

  const footerH = 48;
  const cardH = y - cardY + footerH;
  const totalH = cardH + REPORT_SHEET_MARGIN * 2;

  return {
    width: REPORT_WIDTH,
    height: totalH,
    card: { x: cardX, y: cardY, w: cardW, h: cardH },
    header: { x: cardX, y: cardY, w: cardW, h: headerH },
    schematic: schematicSection,
    bounds,
    kpi: kpiRect,
    nodesTable,
    resistorsTable,
    branchTable,
    summaryBox,
    summaryLines,
    footer: { x: cardX, y: cardY + cardH - footerH, w: cardW, h: footerH },
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawBrandLogo(ctx, x, y, size) {
  ctx.save();
  // Gradient badge matching .brand-mark
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#3b82f6');
  grad.addColorStop(0.5, '#2563eb');
  grad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, size, size, size * 0.25);
  ctx.fill();

  // Subtle top sheen border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(1, size * 0.03);
  ctx.stroke();

  // Exact vector glyph from index.html logo (24x24 viewBox)
  const s = size / 24;
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.arc(5, 12, 2.2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(19, 12, 2.2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(7.2, 12);
  ctx.lineTo(9, 12);
  ctx.lineTo(10.5, 8);
  ctx.lineTo(13.5, 16);
  ctx.lineTo(15, 12);
  ctx.lineTo(16.8, 12);
  ctx.stroke();
  ctx.restore();
}

function drawTiledWatermark(ctx, card, startY, endY) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(card.x + 1, startY, card.w - 2, Math.max(0, endY - startY));
  ctx.clip();

  ctx.translate(card.x + card.w / 2, (startY + endY) / 2);
  ctx.rotate((-24 * Math.PI) / 180);

  ctx.font = '700 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = 'rgba(37, 99, 235, 0.036)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const spanX = card.w * 1.6;
  const spanY = (endY - startY) * 1.9 + card.w * 0.6;
  const stepX = 300;
  const stepY = 152;
  for (let wy = -spanY / 2; wy <= spanY / 2; wy += stepY) {
    const offset = Math.round(wy / stepY) % 2 === 0 ? 0 : stepX / 2;
    for (let wx = -spanX / 2; wx <= spanX / 2; wx += stepX) {
      ctx.fillText('CIRCUITS HUB', wx + offset, wy);
    }
  }
  ctx.restore();
}

function drawSchematicWatermark(ctx, box) {
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 10);
  ctx.clip();

  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.globalAlpha = 0.085;
  drawBrandLogo(ctx, cx - 152, cy - 28, 56);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 38px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CIRCUITS HUB', cx - 82, cy);
  ctx.restore();
}

function computeJunctions(components) {
  const degree = new Map();
  const bump = (pt) => {
    const k = pointKey(pt);
    degree.set(k, { pt, count: (degree.get(k)?.count || 0) + 1 });
  };

  for (const c of components) {
    if (!c || c.type === 'dmm') continue;
    if (c.type === 'ground') {
      bump(c.at);
    } else if (c.type === 'wire') {
      const seg = getSegmentPoints(c.from, c.to);
      bump(c.from);
      bump(c.to);
      for (let i = 1; i < seg.length - 1; i++) {
        bump(seg[i]);
      }
    } else {
      bump(c.from);
      bump(c.to);
    }
  }

  return [...degree.values()].filter((v) => v.count >= 3).map((v) => v.pt);
}

function drawPillLabel(ctx, text, cx, cy, opts = {}) {
  const {
    bg = '#ffffff',
    border = '#cbd5e1',
    color = '#0f172a',
    font = '600 11px "IBM Plex Mono", ui-monospace, monospace',
    padX = 6,
    h = 18,
    radius = 5,
  } = opts;
  ctx.save();
  ctx.font = font;
  const w = ctx.measureText(text).width + padX * 2;
  ctx.fillStyle = bg;
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, radius);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawArrowHead(ctx, cx, cy, ux, uy, size, fill) {
  const nx = -uy;
  const ny = ux;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx + ux * size, cy + uy * size);
  ctx.lineTo(cx - ux * (size * 0.72) + nx * (size * 0.68), cy - uy * (size * 0.72) + ny * (size * 0.68));
  ctx.lineTo(cx - ux * (size * 0.72) - nx * (size * 0.68), cy - uy * (size * 0.72) - ny * (size * 0.68));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawExportSchematic(ctx, box, components, solveResult, bounds) {
  // Drafting box background
  ctx.save();
  ctx.fillStyle = '#fbfdff';
  roundRect(ctx, box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Compute uniform scale to fit bounds tightly inside box with margin
  const padPx = 24;
  const availW = box.w - padPx * 2;
  const availH = box.h - padPx * 2;
  const scale = Math.min(availW / bounds.widthCells, availH / bounds.heightCells);
  const drawnW = bounds.widthCells * scale;
  const drawnH = bounds.heightCells * scale;
  const originX = box.x + (box.w - drawnW) / 2 - bounds.minX * scale;
  const originY = box.y + (box.h - drawnH) / 2 - bounds.minY * scale;

  const toPt = (p) => ({
    x: originX + p.x * scale,
    y: originY + p.y * scale,
  });

  // Subtle blueprint dots clipped inside box
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 10);
  ctx.clip();
  const dotStep = Math.max(18, Math.min(48, scale));
  const startX = originX + Math.floor((box.x - originX) / dotStep) * dotStep;
  const startY = originY + Math.floor((box.y - originY) / dotStep) * dotStep;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
  for (let gx = startX; gx <= box.x + box.w; gx += dotStep) {
    for (let gy = startY; gy <= box.y + box.h; gy += dotStep) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Gentle centered brand watermark inside schematic panel
  drawSchematicWatermark(ctx, box);

  const electrical = (components || []).filter((c) => c && c.type !== 'dmm');

  // Energized soft flow highlight behind live wires
  if (solveResult?.ok && Array.isArray(solveResult.wireFlows)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.24)';
    ctx.lineWidth = Math.max(5, scale * 0.19);
    ctx.lineCap = 'round';
    for (const wf of solveResult.wireFlows) {
      if (wf.current < 1e-9) continue;
      const a = toPt(wf.directionFromPoint);
      const b = toPt(wf.directionToPoint);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Wires
  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const w of electrical.filter((c) => c.type === 'wire')) {
    const a = toPt(w.from);
    const b = toPt(w.to);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // Active components
  const strokeW = 2.6;
  for (const c of electrical) {
    if (c.type === 'wire' || c.type === 'ground') continue;
    const a = toPt(c.from);
    const b = toPt(c.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    if (c.type === 'resistor') {
      const bodyLen = Math.min(len * 0.56, Math.max(44, scale * 2.1));
      const amp = Math.min(11, Math.max(7, scale * 0.28));
      const leadStart = { x: midX - ux * (bodyLen / 2), y: midY - uy * (bodyLen / 2) };
      const leadEnd = { x: midX + ux * (bodyLen / 2), y: midY + uy * (bodyLen / 2) };

      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(leadStart.x, leadStart.y);
      const zigCount = 6;
      for (let i = 1; i <= zigCount; i++) {
        const t = (i - 0.5) / zigCount;
        const side = i % 2 === 1 ? 1 : -1;
        ctx.lineTo(
          leadStart.x + ux * (bodyLen * t) + nx * (amp * side),
          leadStart.y + uy * (bodyLen * t) + ny * (amp * side)
        );
      }
      ctx.lineTo(leadEnd.x, leadEnd.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();

      const isHoriz = Math.abs(ux) >= Math.abs(uy);
      const lx = midX + (isHoriz ? 0 : 62);
      const ly = midY + (isHoriz ? -32 : 0);
      drawPillLabel(ctx, `${c.id} · ${c.value} Ω`, lx, ly, {
        bg: 'rgba(255,255,255,0.96)',
        border: '#cbd5e1',
        color: '#0f172a',
        font: '600 10.5px "IBM Plex Mono", ui-monospace, monospace',
        h: 20,
      });
    } else if (c.type === 'voltage_source' || c.type === 'current_source') {
      const r = Math.min(22, Math.max(16, len * 0.24));
      const rimA = { x: midX - ux * r, y: midY - uy * r };
      const rimB = { x: midX + ux * r, y: midY + uy * r };

      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(rimA.x, rimA.y);
      ctx.moveTo(rimB.x, rimB.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(midX, midY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (c.type === 'voltage_source') {
        const plusPt = { x: midX + ux * (r * 0.45), y: midY + uy * (r * 0.45) };
        const minusPt = { x: midX - ux * (r * 0.45), y: midY - uy * (r * 0.45) };
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(plusPt.x - 4.5, plusPt.y);
        ctx.lineTo(plusPt.x + 4.5, plusPt.y);
        ctx.moveTo(plusPt.x, plusPt.y - 4.5);
        ctx.lineTo(plusPt.x, plusPt.y + 4.5);
        ctx.stroke();

        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(minusPt.x - 4.5, minusPt.y);
        ctx.lineTo(minusPt.x + 4.5, minusPt.y);
        ctx.stroke();
      } else {
        // Current source directional arrow inside circle
        const tail = { x: midX - ux * (r * 0.56), y: midY - uy * (r * 0.56) };
        const tip = { x: midX + ux * (r * 0.58), y: midY + uy * (r * 0.58) };
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
        drawArrowHead(ctx, tip.x - ux * 3, tip.y - uy * 3, ux, uy, 6, '#0284c7');
      }
      ctx.restore();

      const isHoriz = Math.abs(ux) >= Math.abs(uy);
      const lx = midX + (isHoriz ? 0 : -(r + 54));
      const ly = midY + (isHoriz ? -(r + 20) : 0);
      const valText =
        c.type === 'current_source' ? formatCurrent(c.value) : `${c.value} V`;
      drawPillLabel(ctx, `${c.id} · ${valText}`, lx, ly, {
        bg: 'rgba(255,255,255,0.96)',
        border: '#cbd5e1',
        color: '#0f172a',
        font: '600 10.5px "IBM Plex Mono", ui-monospace, monospace',
        h: 20,
      });
    } else if (c.type === 'switch') {
      const closed = c.closed !== false;
      const gap = Math.min(len * 0.45, Math.max(28, scale * 1.4));
      const p1 = { x: midX - ux * (gap / 2), y: midY - uy * (gap / 2) };
      const p2 = { x: midX + ux * (gap / 2), y: midY + uy * (gap / 2) };

      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Blade
      ctx.strokeStyle = closed ? '#059669' : '#d97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      if (closed) {
        ctx.lineTo(p2.x, p2.y);
      } else {
        ctx.lineTo(p2.x + nx * (gap * 0.46), p2.y + ny * (gap * 0.46));
      }
      ctx.stroke();

      for (const ep of [p1, p2]) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      const isHoriz = Math.abs(ux) >= Math.abs(uy);
      drawPillLabel(
        ctx,
        `${c.id} · ${closed ? 'ON' : 'OFF'}`,
        midX + (isHoriz ? 0 : 34),
        midY + (isHoriz ? -26 : 0),
        {
          bg: closed ? '#ecfdf5' : '#fef3c7',
          border: closed ? '#10b981' : '#f59e0b',
          color: closed ? '#065f46' : '#92400e',
          h: 19,
        }
      );
    }
  }

  // Ground symbols
  for (const g of electrical.filter((c) => c.type === 'ground')) {
    const p = toPt(g.at);
    const rotRad = ((g.rotation || 0) * Math.PI) / 180;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rotRad);
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 14);
    ctx.moveTo(-13, 14);
    ctx.lineTo(13, 14);
    ctx.moveTo(-8.5, 20);
    ctx.lineTo(8.5, 20);
    ctx.moveTo(-4, 26);
    ctx.lineTo(4, 26);
    ctx.stroke();
    ctx.restore();
  }

  // Junction solder dots
  for (const j of computeJunctions(electrical)) {
    const p = toPt(j);
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Solved directional current arrows + branch currents + node voltage badges
  if (solveResult?.ok) {
    if (Array.isArray(solveResult.wireFlows)) {
      for (const wf of solveResult.wireFlows) {
        if (wf.current < 1e-9) continue;
        const a = toPt(wf.directionFromPoint);
        const b = toPt(wf.directionToPoint);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 42) continue;
        drawArrowHead(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2, dx / len, dy / len, 5.5, '#0284c7');
      }
    }

    for (const br of solveResult.branches || []) {
      if (br.current < 1e-9) continue;
      const a = toPt(br.directionFromPoint);
      const b = toPt(br.directionToPoint);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const ax = a.x + ux * Math.min(26, len * 0.22);
      const ay = a.y + uy * Math.min(26, len * 0.22);
      drawArrowHead(ctx, ax, ay, ux, uy, 6, '#2563eb');
      const isHoriz = Math.abs(ux) >= Math.abs(uy);
      drawPillLabel(
        ctx,
        formatCurrent(br.current),
        ax + (isHoriz ? 0 : 34),
        ay + (isHoriz ? 18 : 0),
        {
          bg: 'rgba(239, 246, 255, 0.96)',
          border: '#93c5fd',
          color: '#1d4ed8',
          font: '600 9.5px "IBM Plex Mono", ui-monospace, monospace',
          padX: 5,
          h: 16,
          radius: 4,
        }
      );
    }

    // Node voltage badges at node labelPoints
    const groundComps = electrical.filter((c) => c.type === 'ground');
    for (const node of solveResult.nodes || []) {
      if (!node.labelPoint) continue;
      const p = toPt(node.labelPoint);
      const isGnd = node.id === 'GND';
      const matchingGnd = isGnd
        ? groundComps.find(
            (g) => g.at.x === node.labelPoint.x && g.at.y === node.labelPoint.y
          )
        : null;
      const rot = ((matchingGnd?.rotation || 0) % 360 + 360) % 360;
      let offsetX = 0;
      let offsetY = -17;
      if (matchingGnd) {
        if (rot === 90) {
          offsetX = -56;
          offsetY = 0;
        } else if (rot === 180) {
          offsetX = 0;
          offsetY = -36;
        } else if (rot === 270) {
          offsetX = 56;
          offsetY = 0;
        } else {
          offsetX = 0;
          offsetY = 39;
        }
      }
      drawPillLabel(
        ctx,
        `${node.id} · ${formatVoltage(node.voltage)}`,
        p.x + offsetX,
        p.y + offsetY,
        {
          bg: isGnd ? '#ecfdf5' : '#eff6ff',
          border: isGnd ? '#10b981' : '#3b82f6',
          color: isGnd ? '#065f46' : '#1e3a8a',
          font: '700 9.5px "IBM Plex Mono", ui-monospace, monospace',
          padX: 5,
          h: 16,
          radius: 8,
        }
      );
    }
  }

  // Mini schematic legend bottom-right
  ctx.save();
  ctx.font = '500 10px Inter, -apple-system, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Blue arrows: conventional current flow   ·   Badges: node voltage', box.x + box.w - 14, box.y + box.h - 10);
  ctx.restore();
}

function drawTableCard(ctx, rect, title, columns, rows, emptyText) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header band
  ctx.fillStyle = '#f8fafc';
  roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.titleH, 9);
  ctx.fill();
  ctx.fillRect(rect.x + 1, rect.y + rect.titleH - 6, rect.w - 2, 7);

  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(rect.x, rect.y + rect.titleH);
  ctx.lineTo(rect.x + rect.w, rect.y + rect.titleH);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 12px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), rect.x + 14, rect.y + rect.titleH / 2 + 0.5);

  // Column headers
  const colY = rect.y + rect.titleH;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(rect.x + 1, colY + 1, rect.w - 2, rect.headerH - 1);
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(rect.x, colY + rect.headerH);
  ctx.lineTo(rect.x + rect.w, colY + rect.headerH);
  ctx.stroke();

  let cx = rect.x + 14;
  const colBounds = columns.map((col) => {
    const start = cx;
    const width = col.width;
    cx += width;
    return { ...col, start, width };
  });

  ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
  ctx.fillStyle = '#475569';
  for (const col of colBounds) {
    ctx.textAlign = col.align === 'right' ? 'right' : 'left';
    const tx = col.align === 'right' ? col.start + col.width - 10 : col.start;
    ctx.fillText(col.label.toUpperCase(), tx, colY + rect.headerH / 2 + 0.5);
  }

  // Rows
  let ry = colY + rect.headerH;
  if (rows.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '400 11.5px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(emptyText, rect.x + 14, ry + rect.rowH / 2);
    ctx.restore();
    return;
  }

  rows.forEach((row, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.fillRect(rect.x + 1, ry, rect.w - 2, rect.rowH);
    }
    if (idx > 0) {
      ctx.strokeStyle = '#eef2f6';
      ctx.beginPath();
      ctx.moveTo(rect.x + 12, ry);
      ctx.lineTo(rect.x + rect.w - 12, ry);
      ctx.stroke();
    }

    colBounds.forEach((col, cIdx) => {
      const cell = row[cIdx];
      const cy = ry + rect.rowH / 2 + 0.5;
      if (cell && typeof cell === 'object' && cell.badge) {
        const isGnd = cell.badge === 'GND';
        const badgeFont = '700 10.5px "IBM Plex Mono", ui-monospace, monospace';
        ctx.save();
        ctx.font = badgeFont;
        const badgeW = ctx.measureText(cell.badge).width + 14;
        ctx.restore();
        drawPillLabel(ctx, cell.badge, col.start + badgeW / 2, cy, {
          bg: isGnd ? '#ecfdf5' : '#eff6ff',
          border: isGnd ? '#86efac' : '#bfdbfe',
          color: isGnd ? '#047857' : '#1d4ed8',
          font: badgeFont,
          padX: 7,
          h: 19,
          radius: 9,
        });
      } else {
        ctx.textAlign = col.align === 'right' ? 'right' : 'left';
        const tx = col.align === 'right' ? col.start + col.width - 10 : col.start;
        ctx.font = col.mono
          ? '500 11.5px "IBM Plex Mono", ui-monospace, monospace'
          : '500 11.5px Inter, -apple-system, sans-serif';
        ctx.fillStyle = col.color || '#0f172a';
        ctx.fillText(String(cell ?? ''), tx, cy);
      }
    });

    ry += rect.rowH;
  });

  ctx.restore();
}

/**
 * Renders a complete publication-grade PNG report containing ONLY the circuit
 * schematic, all nodal analysis results, the Circuits Hub logo in the top-left
 * corner, and subtle watermarks onto a 2x Retina HTML5 Canvas.
 */
export function renderCircuitReportToCanvas({
  components,
  solveResult,
  circuitName = '',
  generatedAt = new Date(),
}) {
  const layout = computeReportLayout(solveResult, components);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width * REPORT_SCALE;
  canvas.height = layout.height * REPORT_SCALE;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize Canvas 2D context for export.');
  }
  ctx.scale(REPORT_SCALE, REPORT_SCALE);

  // Outer sheet background
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, layout.width, layout.height);

  // Soft elevation shadow under main report sheet
  const { card } = layout;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, card.x, card.y, card.w, card.h, 14);
  ctx.fill();
  ctx.restore();

  // Subtle sheet border
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  roundRect(ctx, card.x, card.y, card.w, card.h, 14);
  ctx.stroke();
  ctx.restore();

  // Top Header Band (Navy with royal-blue accent strip)
  const { header } = layout;
  ctx.save();
  roundRect(ctx, header.x, header.y, header.w, header.h, 14);
  ctx.clip();
  const hGrad = ctx.createLinearGradient(header.x, header.y, header.x + header.w, header.y + header.h);
  hGrad.addColorStop(0, '#0f172a');
  hGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = hGrad;
  ctx.fillRect(header.x, header.y, header.w, header.h + 14);

  const barGrad = ctx.createLinearGradient(header.x, header.y, header.x + header.w, header.y);
  barGrad.addColorStop(0, '#3b82f6');
  barGrad.addColorStop(0.5, '#2563eb');
  barGrad.addColorStop(1, '#0ea5e9');
  ctx.fillStyle = barGrad;
  ctx.fillRect(header.x, header.y, header.w, 4.5);
  ctx.restore();

  // Left Top Corner: Official Circuits Hub Logo + Title
  drawBrandLogo(ctx, header.x + 28, header.y + 25, 44);
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Circuits Hub', header.x + 86, header.y + 24);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 12px Inter, -apple-system, sans-serif';
  ctx.fillText('DC Circuit Schematic & Nodal Analysis Report', header.x + 86, header.y + 52);
  ctx.restore();

  // Right Header: Circuit Name, Status Pill & Timestamp
  const timestamp = formatReportTimestamp(generatedAt);
  const titleLabel = String(circuitName || '').trim() || 'DC Circuit Analysis';
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 14px Inter, -apple-system, sans-serif';
  ctx.fillText(titleLabel, header.x + header.w - 28, header.y + 26);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(timestamp, header.x + header.w - 28, header.y + 51);
  ctx.restore();

  if (solveResult?.ok) {
    ctx.save();
    ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
    const tsWidth = ctx.measureText(timestamp).width;
    ctx.restore();
    drawPillLabel(ctx, '● SOLVED', header.x + header.w - 28 - tsWidth - 14 - 38, header.y + 57, {
      bg: 'rgba(16, 185, 129, 0.18)',
      border: 'rgba(52, 211, 153, 0.55)',
      color: '#6ee7b7',
      font: '700 9.5px "IBM Plex Mono", ui-monospace, monospace',
      padX: 8,
      h: 18,
      radius: 9,
    });
  }

  // Schematic section heading
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 12px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CIRCUIT SCHEMATIC', layout.schematic.x, layout.schematic.y + 12);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 11px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  const itemCount = (components || []).filter((c) => c && c.type !== 'dmm').length;
  ctx.fillText(
    `${itemCount} circuit component${itemCount === 1 ? '' : 's'}`,
    layout.schematic.x + layout.schematic.w,
    layout.schematic.y + 12
  );
  ctx.restore();

  drawExportSchematic(
    ctx,
    {
      x: layout.schematic.x,
      y: layout.schematic.boxY,
      w: layout.schematic.w,
      h: layout.schematic.boxH,
    },
    components,
    solveResult,
    layout.bounds
  );

  // KPI summary row
  const nodes = solveResult?.ok ? solveResult.nodes || [] : [];
  const branches = solveResult?.ok ? solveResult.branches || [] : [];
  const resistors = branches.filter((b) => b.type === 'resistor');
  const maxCurrent = branches.reduce((m, b) => Math.max(m, b.current || 0), 0);
  const totalPower =
    resistors.length > 0
      ? resistors.reduce((s, b) => s + (b.power || 0), 0)
      : branches
          .filter((b) => b.type === 'voltage_source' || b.type === 'current_source')
          .reduce((s, b) => s + (b.power || 0), 0);

  const kpis = [
    { label: 'NODES', value: String(nodes.length), accent: '#2563eb' },
    { label: 'BRANCHES', value: String(branches.length), accent: '#0284c7' },
    { label: 'MAX CURRENT', value: formatCurrent(maxCurrent), accent: '#059669' },
    { label: 'TOTAL POWER', value: formatPower(totalPower), accent: '#7c3aed' },
  ];
  const kGap = 14;
  const kW = (layout.kpi.w - kGap * 3) / 4;
  kpis.forEach((k, i) => {
    const kx = layout.kpi.x + i * (kW + kGap);
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, kx, layout.kpi.y, kW, layout.kpi.h, 10);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = k.accent;
    roundRect(ctx, kx, layout.kpi.y + 14, 3.5, layout.kpi.h - 28, 2);
    ctx.fill();

    ctx.fillStyle = '#64748b';
    ctx.font = '600 10px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(k.label, kx + 16, layout.kpi.y + 14);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 18px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(k.value, kx + 16, layout.kpi.y + 33);
    ctx.restore();
  });

  // Node Voltages Table
  const nInnerW = layout.nodesTable.w - 28;
  drawTableCard(
    ctx,
    layout.nodesTable,
    'Node Voltages',
    [
      { label: 'Node', width: Math.round(nInnerW * 0.45) },
      { label: 'Voltage', width: nInnerW - Math.round(nInnerW * 0.45), align: 'right', mono: true },
    ],
    nodes.map((n) => [{ badge: n.id }, formatVoltage(n.voltage)]),
    'No solved nodes.'
  );

  // Resistor Voltages Table
  const rInnerW = layout.resistorsTable.w - 28;
  const rCol1 = Math.round(rInnerW * 0.17);
  const rCol2 = Math.round(rInnerW * 0.25);
  const rCol3 = Math.round(rInnerW * 0.2);
  const rCol4 = Math.round(rInnerW * 0.2);
  const rCol5 = rInnerW - rCol1 - rCol2 - rCol3 - rCol4;
  drawTableCard(
    ctx,
    layout.resistorsTable,
    'Resistor Voltages',
    [
      { label: 'Resistor', width: rCol1, mono: true },
      { label: 'Across', width: rCol2, mono: true, color: '#334155' },
      { label: 'Value', width: rCol3, align: 'right', mono: true, color: '#475569' },
      { label: 'Voltage', width: rCol4, align: 'right', mono: true },
      { label: 'Power', width: rCol5, align: 'right', mono: true, color: '#475569' },
    ],
    resistors.map((b) => [
      b.id,
      `${b.directionFromNode} → ${b.directionToNode}`,
      `${b.value} Ω`,
      formatVoltage(b.voltage),
      formatPower(b.power),
    ]),
    'No resistors in circuit.'
  );

  // Branch Currents Table
  const typeName = {
    voltage_source: 'DC Voltage Source',
    current_source: 'DC Current Source',
    resistor: 'Resistor',
  };
  const bInnerW = layout.branchTable.w - 28;
  const b1 = Math.round(bInnerW * 0.11);
  const b2 = Math.round(bInnerW * 0.22);
  const b3 = Math.round(bInnerW * 0.19);
  const b4 = Math.round(bInnerW * 0.16);
  const b5 = Math.round(bInnerW * 0.16);
  const b6 = bInnerW - b1 - b2 - b3 - b4 - b5;
  drawTableCard(
    ctx,
    layout.branchTable,
    'Branch Currents',
    [
      { label: 'Branch', width: b1, mono: true },
      { label: 'Component Type', width: b2, color: '#475569' },
      { label: 'Direction', width: b3, mono: true, color: '#334155' },
      { label: 'Voltage', width: b4, align: 'right', mono: true },
      { label: 'Current', width: b5, align: 'right', mono: true, color: '#1d4ed8' },
      { label: 'Power', width: b6, align: 'right', mono: true, color: '#475569' },
    ],
    branches.map((b) => [
      b.id,
      typeName[b.type] || b.type,
      `${b.directionFromNode} → ${b.directionToNode}`,
      formatVoltage(b.voltage),
      formatCurrent(b.current),
      formatPower(b.power),
    ]),
    'No solved branches.'
  );

  // Printed Analysis Summary Box
  if (layout.summaryBox) {
    const sb = layout.summaryBox;
    ctx.save();
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, sb.x, sb.y, sb.w, sb.h, 10);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, sb.x, sb.y, sb.w, sb.titleH, 10);
    ctx.fill();
    ctx.fillRect(sb.x, sb.y + sb.titleH - 6, sb.w, 6);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 11px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('PRINTED OUTPUT SUMMARY', sb.x + 16, sb.y + sb.titleH / 2 + 0.5);

    ctx.fillStyle = '#86efac';
    ctx.font = '400 11.5px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    let sy = sb.y + sb.titleH + 14;
    for (const line of layout.summaryLines) {
      ctx.fillText(line, sb.x + 16, sy);
      sy += sb.lineH;
    }
    ctx.restore();
  }

  // Footer Band
  const f = layout.footer;
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(f.x + 28, f.y);
  ctx.lineTo(f.x + f.w - 28, f.y);
  ctx.stroke();

  drawBrandLogo(ctx, f.x + 28, f.y + 14, 20);
  ctx.fillStyle = '#475569';
  ctx.font = '600 11px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Circuits Hub · Modified Nodal Analysis Report', f.x + 56, f.y + 24);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 10.5px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`Generated ${timestamp} · Verified Results`, f.x + f.w - 28, f.y + 24);
  ctx.restore();

  // Subtle diagonal brand watermark across the white report body (preserves readability)
  const wmEndY = layout.summaryBox ? layout.summaryBox.y - 4 : f.y;
  drawTiledWatermark(ctx, card, header.y + header.h + 2, wmEndY);

  return { canvas, layout };
}

/**
 * Generates and downloads a high-resolution PNG report containing only the
 * circuit schematic and all analysis results directly to the user's PC.
 */
export function exportCircuitReportPng({
  components,
  solveResult,
  circuitName = '',
  generatedAt = new Date(),
}) {
  const filename = buildReportFilename(circuitName, generatedAt);
  const { canvas, layout } = renderCircuitReportToCanvas({
    components,
    solveResult,
    circuitName,
    generatedAt,
  });

  const triggerDownload = (href) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob((blob) => {
      if (!blob) {
        triggerDownload(canvas.toDataURL('image/png'));
        return;
      }
      const url = URL.createObjectURL(blob);
      triggerDownload(url);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  } else {
    triggerDownload(canvas.toDataURL('image/png'));
  }

  return { filename, width: canvas.width, height: canvas.height, layout };
}
