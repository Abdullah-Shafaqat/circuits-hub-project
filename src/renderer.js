import {
  formatCurrent,
  formatVoltage,
  getSegmentPoints,
  pointKey,
  pointsEqual,
} from './solver.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const PADDING = 36;
export const CELL = 32;
export const SVG_WIDTH = PADDING * 2 + 30 * CELL;
export const SVG_HEIGHT = PADDING * 2 + 20 * CELL;

export function toPx(pt) {
  return {
    x: PADDING + pt.x * CELL,
    y: PADDING + pt.y * CELL,
  };
}

function el(tag, attrs = {}, textContent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  if (textContent !== null) {
    node.textContent = textContent;
  }
  return node;
}

/**
 * Computes junction points where >= 3 segment terminals/wire vertices meet,
 * or where a wire connects to a component terminal.
 */
function computeJunctionPoints(components) {
  const degree = new Map();
  const bump = (pt) => {
    const key = pointKey(pt);
    degree.set(key, (degree.get(key) || 0) + 1);
  };

  for (const c of components) {
    if (c.type === 'dmm') continue;
    if (c.type === 'ground') {
      bump(c.at);
    } else if (c.type === 'wire') {
      const pts = getSegmentPoints(c.from, c.to);
      for (const p of pts) bump(p);
    } else {
      bump(c.from);
      bump(c.to);
    }
  }

  const junctions = [];
  for (const [key, count] of degree.entries()) {
    if (count >= 3) {
      const [x, y] = key.split(',').map(Number);
      junctions.push({ x, y });
    }
  }
  return junctions;
}

function renderWire(comp, isSelected) {
  const a = toPx(comp.from);
  const b = toPx(comp.to);
  const g = el('g', {
    class: `comp-group${isSelected ? ' is-selected' : ''}`,
    'data-comp-id': comp.id,
  });

  if (isSelected) {
    g.appendChild(
      el('line', {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: 'comp-select-halo',
      })
    );
  }

  const isAxisAligned = Math.abs(b.x - a.x) < 1 || Math.abs(b.y - a.y) < 1;
  if (isAxisAligned) {
    const isHoriz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    const rx = Math.min(a.x, b.x) - (isHoriz ? 0 : 12);
    const ry = Math.min(a.y, b.y) - (isHoriz ? 12 : 0);
    const rw = Math.max(24, Math.abs(b.x - a.x));
    const rh = Math.max(24, Math.abs(b.y - a.y));

    g.appendChild(
      el('rect', {
        x: rx,
        y: ry,
        width: rw,
        height: rh,
        fill: 'rgba(0, 0, 0, 0)',
        'pointer-events': 'all',
      })
    );
  }

  g.appendChild(
    el('line', {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      class: 'comp-hitbox',
    })
  );

  g.appendChild(
    el('line', {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      class: 'wire-stroke',
    })
  );

  return g;
}

function renderResistor(comp, isSelected) {
  const a = toPx(comp.from);
  const b = toPx(comp.to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Normal vector for label offset (prefer top/right)
  let nx = -uy;
  let ny = ux;
  if (Math.abs(ux) >= Math.abs(uy)) {
    // Horizontal-ish: place label above (negative y)
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
  } else {
    // Vertical-ish: place label to the right (positive x)
    if (nx < 0) {
      nx = -nx;
      ny = -ny;
    }
  }

  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const halfSpan = Math.min(24, len * 0.34);

  const pStart = { x: cx - ux * halfSpan, y: cy - uy * halfSpan };
  const pEnd = { x: cx + ux * halfSpan, y: cy + uy * halfSpan };

  // Build 6-peak zigzag path
  const peaks = 6;
  const amp = 9;
  let d = `M ${a.x} ${a.y} L ${pStart.x} ${pStart.y}`;
  for (let i = 0; i < peaks; i++) {
    const t = (i + 0.5) / peaks;
    const bx = pStart.x + (pEnd.x - pStart.x) * t;
    const by = pStart.y + (pEnd.y - pStart.y) * t;
    const sign = i % 2 === 0 ? 1 : -1;
    d += ` L ${bx + nx * amp * sign} ${by + ny * amp * sign}`;
  }
  d += ` L ${pEnd.x} ${pEnd.y} L ${b.x} ${b.y}`;

  const g = el('g', {
    class: `comp-group${isSelected ? ' is-selected' : ''}`,
    'data-comp-id': comp.id,
  });

  if (isSelected) {
    g.appendChild(
      el('line', {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: 'comp-select-halo',
      })
    );
  }

  g.appendChild(
    el('line', {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      class: 'comp-hitbox',
    })
  );

  const isHorizontal = Math.abs(ux) >= Math.abs(uy);
  g.appendChild(
    el('rect', {
      x: isHorizontal ? cx - 32 : cx - 18,
      y: isHorizontal ? cy - 36 : cy - 28,
      width: isHorizontal ? 64 : 76,
      height: isHorizontal ? 52 : 56,
      fill: 'rgba(0, 0, 0, 0)',
      'pointer-events': 'all',
    })
  );

  g.appendChild(el('path', { d, class: 'comp-stroke' }));

  const labelDist = isHorizontal ? 24 : 24;
  const lx = cx + nx * labelDist;
  const ly = cy + ny * labelDist;
  const anchor = isHorizontal ? 'middle' : 'start';
  const valText = `${comp.value} Ω`;
  const boxW = Math.max(50, Math.max(comp.id.length, valText.length) * 7.5 + 14);
  const boxH = 28;
  const boxX = isHorizontal ? lx - boxW / 2 : lx - 6;
  const boxY = isHorizontal ? ly - 17 : ly - 15;

  g.appendChild(
    el('rect', {
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      rx: 5,
      class: 'comp-label-bg',
    })
  );

  g.appendChild(
    el(
      'text',
      {
        x: lx,
        y: isHorizontal ? ly - 6 : ly - 3,
        'text-anchor': anchor,
        class: 'comp-label',
      },
      comp.id
    )
  );
  g.appendChild(
    el(
      'text',
      {
        x: lx,
        y: isHorizontal ? ly + 7 : ly + 11,
        'text-anchor': anchor,
        class: 'comp-value',
      },
      valText
    )
  );

  return g;
}

function renderVoltageSource(comp, isSelected) {
  // comp.from is '-' terminal, comp.to is '+' terminal
  const a = toPx(comp.from);
  const b = toPx(comp.to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const radius = Math.min(20, len * 0.28);

  const rimNeg = { x: cx - ux * radius, y: cy - uy * radius };
  const rimPos = { x: cx + ux * radius, y: cy + uy * radius };

  const g = el('g', {
    class: `comp-group${isSelected ? ' is-selected' : ''}`,
    'data-comp-id': comp.id,
  });

  if (isSelected) {
    g.appendChild(
      el('circle', {
        cx,
        cy,
        r: radius + 4,
        class: 'comp-select-halo',
      })
    );
  }

  g.appendChild(
    el('line', {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      class: 'comp-hitbox',
    })
  );

  const isHoriz = Math.abs(ux) >= Math.abs(uy);
  g.appendChild(
    el('rect', {
      x: isHoriz ? cx - 28 : cx - 64,
      y: isHoriz ? cy - 46 : cy - 24,
      width: isHoriz ? 56 : 88,
      height: isHoriz ? 70 : 48,
      fill: 'rgba(0, 0, 0, 0)',
      'pointer-events': 'all',
    })
  );

  // Leads
  g.appendChild(
    el('line', {
      x1: a.x,
      y1: a.y,
      x2: rimNeg.x,
      y2: rimNeg.y,
      class: 'comp-stroke',
    })
  );
  g.appendChild(
    el('line', {
      x1: rimPos.x,
      y1: rimPos.y,
      x2: b.x,
      y2: b.y,
      class: 'comp-stroke',
    })
  );

  // Source body circle
  g.appendChild(
    el('circle', {
      cx,
      cy,
      r: radius,
      class: 'comp-source-circle',
    })
  );

  // '+' and '-' marks inside the circle
  const plusCenter = { x: cx + ux * (radius * 0.45), y: cy + uy * (radius * 0.45) };
  const minusCenter = { x: cx - ux * (radius * 0.45), y: cy - uy * (radius * 0.45) };

  g.appendChild(
    el(
      'text',
      {
        x: plusCenter.x,
        y: plusCenter.y + 4,
        'text-anchor': 'middle',
        class: 'polarity-plus',
      },
      '+'
    )
  );
  g.appendChild(
    el(
      'text',
      {
        x: minusCenter.x,
        y: minusCenter.y + 4,
        'text-anchor': 'middle',
        class: 'polarity-minus',
      },
      '−'
    )
  );

  // Component label on left for vertical, above for horizontal
  const isHorizontal = Math.abs(ux) >= Math.abs(uy);
  let lx = cx;
  let ly = cy;
  let anchor = 'middle';
  if (isHorizontal) {
    ly = cy - radius - 16;
  } else {
    lx = cx - radius - 10;
    ly = cy;
    anchor = 'end';
  }

  const valText = `${comp.value} V`;
  const boxW = Math.max(50, Math.max(comp.id.length, valText.length) * 7.5 + 14);
  const boxH = 28;
  const boxX = isHorizontal ? lx - boxW / 2 : lx - boxW + 6;
  const boxY = isHorizontal ? ly - 13 : ly - 15;

  g.appendChild(
    el('rect', {
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      rx: 5,
      class: 'comp-label-bg',
    })
  );

  g.appendChild(
    el(
      'text',
      {
        x: lx,
        y: isHorizontal ? ly - 2 : ly - 3,
        'text-anchor': anchor,
        class: 'comp-label',
      },
      comp.id
    )
  );
  g.appendChild(
    el(
      'text',
      {
        x: lx,
        y: isHorizontal ? ly + 11 : ly + 11,
        'text-anchor': anchor,
        class: 'comp-value',
      },
      valText
    )
  );

  return g;
}

function renderGround(comp, isSelected) {
  const p = toPx(comp.at);
  const g = el('g', {
    class: `comp-group${isSelected ? ' is-selected' : ''}`,
    'data-comp-id': comp.id,
  });

  if (isSelected) {
    g.appendChild(
      el('circle', {
        cx: p.x,
        cy: p.y + 16,
        r: 16,
        class: 'comp-select-halo',
      })
    );
  }

  g.appendChild(
    el('circle', {
      cx: p.x,
      cy: p.y + 14,
      r: 20,
      fill: 'rgba(0, 0, 0, 0)',
      'pointer-events': 'all',
    })
  );

  // Vertical stem + 3 horizontal earth bars
  g.appendChild(
    el('line', {
      x1: p.x,
      y1: p.y,
      x2: p.x,
      y2: p.y + 14,
      class: 'comp-ground-stroke',
    })
  );
  g.appendChild(
    el('line', {
      x1: p.x - 13,
      y1: p.y + 14,
      x2: p.x + 13,
      y2: p.y + 14,
      class: 'comp-ground-stroke',
    })
  );
  g.appendChild(
    el('line', {
      x1: p.x - 8,
      y1: p.y + 20,
      x2: p.x + 8,
      y2: p.y + 20,
      class: 'comp-ground-stroke',
    })
  );
  g.appendChild(
    el('line', {
      x1: p.x - 3,
      y1: p.y + 26,
      x2: p.x + 3,
      y2: p.y + 26,
      class: 'comp-ground-stroke',
    })
  );

  return g;
}

function renderDmmDevice(comp, isSelected, measurement, vb) {
  const p = toPx(comp.at);
  const placeAbove = vb ? p.y + 52 > vb.y + vb.height : false;
  const boxW = 58;
  const boxH = 36;
  const boxX = p.x - boxW / 2;
  const boxY = placeAbove ? p.y - 10 - boxH : p.y + 10;

  const g = el('g', {
    class: `comp-group${isSelected ? ' is-selected' : ''}`,
    'data-comp-id': comp.id,
    'data-comp-type': 'dmm',
  });

  if (isSelected) {
    g.appendChild(
      el('rect', {
        x: boxX - 3,
        y: boxY - 3,
        width: boxW + 6,
        height: boxH + 6,
        rx: 7,
        class: 'comp-select-halo',
      })
    );
  }

  g.appendChild(
    el('rect', {
      x: boxX - 4,
      y: Math.min(p.y - 4, boxY - 4),
      width: boxW + 8,
      height: boxH + 18,
      fill: 'rgba(0, 0, 0, 0)',
      'pointer-events': 'all',
    })
  );

  g.appendChild(
    el('line', {
      x1: p.x,
      y1: p.y,
      x2: p.x,
      y2: placeAbove ? boxY + boxH : boxY,
      class: 'comp-dmm-stem',
    })
  );

  g.appendChild(
    el('rect', {
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      rx: 5,
      class: 'comp-dmm-body',
    })
  );

  g.appendChild(
    el(
      'text',
      {
        x: p.x,
        y: boxY + 11,
        'text-anchor': 'middle',
        class: 'comp-dmm-title',
      },
      comp.id
    )
  );

  g.appendChild(
    el('rect', {
      x: boxX + 4,
      y: boxY + 15,
      width: boxW - 8,
      height: 17,
      rx: 3,
      class: 'comp-dmm-screen',
    })
  );

  const readoutText = measurement
    ? `${measurement.display}${measurement.unit ? ` ${measurement.unit}` : ''}`
    : 'DMM';

  g.appendChild(
    el(
      'text',
      {
        x: p.x,
        y: boxY + 27,
        'text-anchor': 'middle',
        class: 'comp-dmm-readout',
      },
      readoutText
    )
  );

  return g;
}

function renderSolvedOverlays(solveResult, components, dmm, showCurrentFlow = true, vb = null) {
  const viewBox = vb || { x: 0, y: 0, width: SVG_WIDTH, height: SVG_HEIGHT };
  const overlay = el('g', { class: 'solved-overlay' });

  const maxCurrent = solveResult.branches.reduce(
    (max, b) => (b.current > max ? b.current : max),
    0
  );
  const flowDur = (amps) => {
    const ratio = maxCurrent > 0 ? Math.min(1, Math.max(0.18, amps / maxCurrent)) : 1;
    return `${(1.35 - 0.8 * Math.sqrt(ratio)).toFixed(2)}s`;
  };

  // 0. Animated current flow streams & wire directional chevrons along closed loops
  if (showCurrentFlow && Array.isArray(solveResult.wireFlows)) {
    const groundPts = components
      .filter((c) => c.type === 'ground')
      .map((c) => toPx(c.at));

    for (const wf of solveResult.wireFlows) {
      if (wf.current < 1e-9) continue;
      const fromPx = toPx(wf.directionFromPoint);
      const toPxPt = toPx(wf.directionToPoint);
      const dx = toPxPt.x - fromPx.x;
      const dy = toPxPt.y - fromPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;

      overlay.appendChild(
        el('line', {
          x1: fromPx.x,
          y1: fromPx.y,
          x2: toPxPt.x,
          y2: toPxPt.y,
          class: 'current-flow-stream',
          style: `--flow-dur: ${flowDur(wf.current)}`,
        })
      );

      // Add directional chevrons along wire segments >= 1.5 cells, avoiding ground stems
      if (len >= 48) {
        const count = len >= 220 ? 2 : 1;
        for (let k = 1; k <= count; k++) {
          let t = k / (count + 1);
          let cx = fromPx.x + dx * t;
          let cy = fromPx.y + dy * t;
          const nearGround = groundPts.some(
            (gp) => Math.hypot(cx - gp.x, cy - gp.y) < 24
          );
          if (nearGround) {
            t = Math.min(0.84, t + 0.16);
            cx = fromPx.x + dx * t;
            cy = fromPx.y + dy * t;
          }
          const tip = `${cx + ux * 5.5},${cy + uy * 5.5}`;
          const left = `${cx - ux * 4.5 + nx * 4.5},${cy - uy * 4.5 + ny * 4.5}`;
          const right = `${cx - ux * 4.5 - nx * 4.5},${cy - uy * 4.5 - ny * 4.5}`;
          overlay.appendChild(
            el('polygon', {
              points: `${tip} ${left} ${right}`,
              class: 'current-arrow current-arrow-wire',
            })
          );
        }
      }
    }
  }

  // 1. Branch current streams, arrows & magnitudes
  for (const b of solveResult.branches) {
    if (b.current < 1e-9) continue;
    const fromPx = toPx(b.directionFromPoint);
    const toPxPt = toPx(b.directionToPoint);
    const dx = toPxPt.x - fromPx.x;
    const dy = toPxPt.y - fromPx.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    if (showCurrentFlow) {
      if (b.type === 'voltage_source') {
        const radius = Math.min(20, len * 0.28);
        const midX = (fromPx.x + toPxPt.x) / 2;
        const midY = (fromPx.y + toPxPt.y) / 2;
        const rimA = { x: midX - ux * radius, y: midY - uy * radius };
        const rimB = { x: midX + ux * radius, y: midY + uy * radius };
        overlay.appendChild(
          el('line', {
            x1: fromPx.x,
            y1: fromPx.y,
            x2: rimA.x,
            y2: rimA.y,
            class: 'current-flow-stream',
            style: `--flow-dur: ${flowDur(b.current)}`,
          })
        );
        overlay.appendChild(
          el('line', {
            x1: rimB.x,
            y1: rimB.y,
            x2: toPxPt.x,
            y2: toPxPt.y,
            class: 'current-flow-stream',
            style: `--flow-dur: ${flowDur(b.current)}`,
          })
        );
      } else {
        overlay.appendChild(
          el('line', {
            x1: fromPx.x,
            y1: fromPx.y,
            x2: toPxPt.x,
            y2: toPxPt.y,
            class: 'current-flow-stream is-resistor',
            style: `--flow-dur: ${flowDur(b.current)}`,
          })
        );
      }
    }

    // Place arrow near 22% from start terminal on lead wire
    const ax = fromPx.x + ux * Math.min(26, len * 0.22);
    const ay = fromPx.y + uy * Math.min(26, len * 0.22);

    const tip = `${ax + ux * 6},${ay + uy * 6}`;
    const left = `${ax - ux * 4 + nx * 4.5},${ay - uy * 4 + ny * 4.5}`;
    const right = `${ax - ux * 4 - nx * 4.5},${ay - uy * 4 - ny * 4.5}`;
    overlay.appendChild(
      el('polygon', {
        points: `${tip} ${left} ${right}`,
        class: 'current-arrow',
      })
    );

    const isHorizontal = Math.abs(ux) >= Math.abs(uy);
    const labelOffset = isHorizontal ? { ox: 0, oy: 16 } : { ox: 12, oy: 4 };
    overlay.appendChild(
      el(
        'text',
        {
          x: ax + labelOffset.ox,
          y: ay + labelOffset.oy,
          'text-anchor': isHorizontal ? 'middle' : 'start',
          class: 'current-label',
        },
        formatCurrent(b.current)
      )
    );
  }

  // 2. Node voltage badges
  for (const node of solveResult.nodes) {
    const pt = toPx(node.labelPoint);
    const isGround = node.id === 'GND';
    const text = isGround
      ? 'GND · 0.000 V'
      : `${node.id} · ${formatVoltage(node.voltage)}`;

    const width = Math.max(76, text.length * 6.8 + 14);
    const height = 20;
    const hasRightComponent = components.some(
      (c) =>
        (c.type === 'resistor' || c.type === 'voltage_source') &&
        ((pointsEqual(c.from, node.labelPoint) && c.to.x > c.from.x && c.to.y === c.from.y) ||
          (pointsEqual(c.to, node.labelPoint) && c.from.x > c.to.x && c.from.y === c.to.y))
    );

    let bx = hasRightComponent && pt.x - width - 10 >= 8 ? pt.x - width - 10 : pt.x + 10;
    let by = isGround ? pt.y + 32 : pt.y - 30;

    if (bx + width > viewBox.x + viewBox.width - 10) bx = pt.x - width - 10;
    if (bx < viewBox.x + 8) bx = pt.x + 10;
    if (by < viewBox.y + 6) by = pt.y + 10;
    if (by + height > viewBox.y + viewBox.height - 8) by = pt.y - height - 10;

    if (dmm && dmm.mode !== 'current') {
      const probeCenters = [];
      if (dmm.posPoint) {
        const pp = toPx(dmm.posPoint);
        probeCenters.push({ x: pp.x + 16, y: pp.y - 16 });
      }
      if (dmm.negPoint) {
        const np = toPx(dmm.negPoint);
        const sameSpot = dmm.posPoint && pointsEqual(dmm.posPoint, dmm.negPoint);
        probeCenters.push({ x: np.x + (sameSpot ? -16 : -15), y: np.y + (sameSpot ? 16 : -16) });
      }
      const overlapsProbe = probeCenters.some(
        (pc) =>
          pc.x + 11 >= bx &&
          pc.x - 11 <= bx + width &&
          pc.y + 11 >= by &&
          pc.y - 11 <= by + height
      );
      if (overlapsProbe && !isGround) {
        by = pt.y - height - 28;
        if (by < viewBox.y + 6) {
          by = pt.y + 12;
        }
      }
    }

    overlay.appendChild(
      el('rect', {
        x: bx,
        y: by,
        width,
        height,
        rx: 4,
        class: `node-tag-bg${isGround ? ' is-ground' : ''}`,
      })
    );
    overlay.appendChild(
      el(
        'text',
        {
          x: bx + width / 2,
          y: by + 13.5,
          'text-anchor': 'middle',
          class: `node-tag-text${isGround ? ' is-ground' : ''}`,
        },
        text
      )
    );
  }

  return overlay;
}

function renderDmmOverlay(dmm, components, probeDragPreview = null, vb = null) {
  const viewBox = vb || { x: 0, y: 0, width: SVG_WIDTH, height: SVG_HEIGHT };
  const overlay = el('g', { class: 'dmm-overlay' });
  if (!dmm) return overlay;

  const activeBranchId =
    probeDragPreview?.snappedBranchId ||
    (dmm.mode === 'current' ? dmm.branchId : null);

  if (dmm.mode === 'current' && activeBranchId) {
    const branch = components.find(
      (c) =>
        c.id === activeBranchId &&
        (c.type === 'resistor' || c.type === 'voltage_source')
    );
    if (branch) {
      const a = toPx(branch.from);
      const b = toPx(branch.to);
      overlay.appendChild(
        el('line', {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          class: 'dmm-clamp-halo',
        })
      );
    }
  }

  const placedDmm = components.find((c) => c.type === 'dmm');

  const drawPin = (pt, kind, offsetX, offsetY) => {
    const p = toPx(pt);
    const tipX = p.x;
    const tipY = p.y;
    const badgeX = Math.max(
      viewBox.x + 18,
      Math.min(viewBox.x + viewBox.width - 18, p.x + offsetX)
    );
    const badgeY = Math.max(
      viewBox.y + 18,
      Math.min(viewBox.y + viewBox.height - 18, p.y + offsetY)
    );
    const tailX = Math.max(
      viewBox.x + 14,
      Math.min(
        viewBox.x + viewBox.width - 14,
        badgeX + (offsetX >= 0 ? 12 : -12)
      )
    );
    const tailY = Math.max(
      viewBox.y + 12,
      Math.min(
        viewBox.y + viewBox.height - 12,
        badgeY + (offsetY >= 0 ? 12 : -12)
      )
    );
    const stroke = kind === 'pos' ? '#dc2626' : '#1e293b';

    // Flexible probe lead wire connecting from probe handle tail to DMM on right edge of viewport
    let targetX = viewBox.x + viewBox.width - 2;
    let targetY =
      kind === 'pos'
        ? viewBox.y + viewBox.height * 0.25
        : viewBox.y + viewBox.height * 0.29;
    if (placedDmm) {
      const dp = toPx(placedDmm.at);
      const dmmPlaceAbove = dp.y + 52 > viewBox.y + viewBox.height;
      targetX = dp.x + (kind === 'pos' ? 14 : -14);
      targetY = dmmPlaceAbove ? dp.y - 10 : dp.y + 42;
    }

    const ctrl1X = placedDmm
      ? (tailX + targetX) / 2
      : Math.min(targetX - 24, tailX + Math.max(64, viewBox.width * 0.12));
    const ctrl1Y = tailY + (kind === 'pos' ? -24 : 32);
    const ctrl2X = placedDmm
      ? (tailX + targetX) / 2
      : targetX - Math.max(80, viewBox.width * 0.14);
    const ctrl2Y = targetY + (kind === 'pos' ? -12 : 22);
    const wirePathD = `M ${tailX} ${tailY} C ${ctrl1X} ${ctrl1Y}, ${ctrl2X} ${ctrl2Y}, ${targetX} ${targetY}`;

    overlay.appendChild(
      el('path', {
        d: wirePathD,
        class: 'dmm-probe-wire-halo',
      })
    );
    overlay.appendChild(
      el('path', {
        d: wirePathD,
        class: `dmm-probe-wire ${kind === 'pos' ? 'is-pos' : 'is-neg'}`,
      })
    );

    const pinGroup = el('g', {
      class: `dmm-probe-pin dmm-probe-pin-${kind}`,
      'data-drag-probe': kind,
    });

    pinGroup.appendChild(
      el('circle', {
        cx: badgeX,
        cy: badgeY,
        r: 17,
        class: 'dmm-probe-pin-hit',
      })
    );
    pinGroup.appendChild(
      el('circle', {
        cx: tipX,
        cy: tipY,
        r: 12,
        class: 'dmm-probe-pin-hit',
      })
    );

    // Tapered probe handle barrel
    pinGroup.appendChild(
      el('line', {
        x1: badgeX,
        y1: badgeY,
        x2: tailX,
        y2: tailY,
        stroke,
        'stroke-width': 5.5,
        'stroke-linecap': 'round',
      })
    );

    // Metallic needle tip
    pinGroup.appendChild(
      el('line', {
        x1: tipX,
        y1: tipY,
        x2: badgeX,
        y2: badgeY,
        stroke,
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
      })
    );
    pinGroup.appendChild(
      el('circle', {
        cx: tipX,
        cy: tipY,
        r: 4.5,
        fill: stroke,
        stroke: '#ffffff',
        'stroke-width': 1.5,
      })
    );
    pinGroup.appendChild(
      el('circle', {
        cx: badgeX,
        cy: badgeY,
        r: 10,
        class: kind === 'pos' ? 'dmm-pin-pos' : 'dmm-pin-neg',
      })
    );
    pinGroup.appendChild(
      el(
        'text',
        {
          x: badgeX,
          y: badgeY + 3.5,
          'text-anchor': 'middle',
          class: 'dmm-pin-text',
        },
        kind === 'pos' ? '+' : '−'
      )
    );
    overlay.appendChild(pinGroup);
  };

  if (dmm.posPoint) {
    drawPin(dmm.posPoint, 'pos', 16, -16);
  }
  if (dmm.negPoint) {
    const sameSpot = dmm.posPoint && pointsEqual(dmm.posPoint, dmm.negPoint);
    drawPin(
      dmm.negPoint,
      'neg',
      sameSpot ? -16 : -15,
      sameSpot ? 16 : -16
    );
  }

  if (probeDragPreview && probeDragPreview.snappedPoint) {
    const sp = toPx(probeDragPreview.snappedPoint);
    const kind = probeDragPreview.kind;
    overlay.appendChild(
      el('circle', {
        cx: sp.x,
        cy: sp.y,
        r: 12,
        class: `dmm-snap-reticle ${kind === 'pos' ? 'is-pos' : 'is-neg'}`,
      })
    );
  }

  return overlay;
}

export function renderSchematic(svg, state) {
  const vb = state.viewBox || { x: 0, y: 0, width: SVG_WIDTH, height: SVG_HEIGHT };
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
  svg.innerHTML = '';
  const {
    components,
    selectedId,
    pendingStart,
    hoverNode,
    activeTool,
    solveResult,
    showCurrentFlow,
    dmm,
    dmmVisible,
    dmmMeasurement,
    probeDragPreview,
    isPanning,
  } = state;

  // Update SVG mode class
  svg.classList.remove('mode-select', 'mode-delete', 'mode-probe-branch', 'is-panning');
  if (activeTool === 'select') svg.classList.add('mode-select');
  if (activeTool === 'delete') svg.classList.add('mode-delete');
  if (activeTool === 'probe_branch') svg.classList.add('mode-probe-branch');
  if (isPanning) svg.classList.add('is-panning');

  // 1. Infinite seamless dot & alignment grid via userSpaceOnUse <pattern>
  const defs = el('defs');
  const halfCell = CELL / 2;
  const pattern = el('pattern', {
    id: 'infinite-grid-pattern',
    width: CELL,
    height: CELL,
    x: PADDING - halfCell,
    y: PADDING - halfCell,
    patternUnits: 'userSpaceOnUse',
  });
  pattern.appendChild(
    el('line', {
      x1: halfCell,
      y1: 0,
      x2: halfCell,
      y2: CELL,
      stroke: '#f1f5f9',
      'stroke-opacity': 0.72,
      'stroke-width': 1,
    })
  );
  pattern.appendChild(
    el('line', {
      x1: 0,
      y1: halfCell,
      x2: CELL,
      y2: halfCell,
      stroke: '#f1f5f9',
      'stroke-opacity': 0.72,
      'stroke-width': 1,
    })
  );
  pattern.appendChild(
    el('circle', {
      cx: halfCell,
      cy: halfCell,
      r: 2.05,
      class: 'grid-dot',
    })
  );
  defs.appendChild(pattern);
  svg.appendChild(defs);

  const gridGroup = el('g', { class: 'grid-layer' });
  gridGroup.appendChild(
    el('rect', {
      x: vb.x - CELL,
      y: vb.y - CELL,
      width: vb.width + CELL * 2,
      height: vb.height + CELL * 2,
      fill: 'url(#infinite-grid-pattern)',
    })
  );

  // Subtle origin (0,0) spatial anchor
  const originPx = toPx({ x: 0, y: 0 });
  if (
    originPx.x >= vb.x - 40 &&
    originPx.x <= vb.x + vb.width + 40 &&
    originPx.y >= vb.y - 40 &&
    originPx.y <= vb.y + vb.height + 40
  ) {
    gridGroup.appendChild(
      el('line', {
        x1: originPx.x - 10,
        y1: originPx.y,
        x2: originPx.x + 10,
        y2: originPx.y,
        class: 'origin-crosshair',
      })
    );
    gridGroup.appendChild(
      el('line', {
        x1: originPx.x,
        y1: originPx.y - 10,
        x2: originPx.x,
        y2: originPx.y + 10,
        class: 'origin-crosshair',
      })
    );
    gridGroup.appendChild(
      el(
        'text',
        {
          x: originPx.x + 6,
          y: originPx.y - 5,
          class: 'origin-label',
        },
        '0,0'
      )
    );
  }
  svg.appendChild(gridGroup);

  // 2. Components layer (wires first, then sources/resistors, then grounds)
  const compLayer = el('g', { class: 'components-layer' });
  const wires = components.filter((c) => c.type === 'wire');
  const active = components.filter(
    (c) => c.type === 'resistor' || c.type === 'voltage_source'
  );
  const grounds = components.filter((c) => c.type === 'ground');
  const dmmDevices = components.filter((c) => c.type === 'dmm');

  for (const w of wires) compLayer.appendChild(renderWire(w, w.id === selectedId));
  for (const c of active) {
    if (c.type === 'resistor') {
      compLayer.appendChild(renderResistor(c, c.id === selectedId));
    } else {
      compLayer.appendChild(renderVoltageSource(c, c.id === selectedId));
    }
  }
  for (const gComp of grounds) {
    compLayer.appendChild(renderGround(gComp, gComp.id === selectedId));
  }
  for (const dmmComp of dmmDevices) {
    compLayer.appendChild(
      renderDmmDevice(dmmComp, dmmComp.id === selectedId, dmmMeasurement, vb)
    );
  }

  // Junction solder dots
  const junctions = computeJunctionPoints(components);
  for (const j of junctions) {
    const p = toPx(j);
    compLayer.appendChild(
      el('circle', {
        cx: p.x,
        cy: p.y,
        r: 4.5,
        class: 'junction-dot',
      })
    );
  }
  svg.appendChild(compLayer);

  // 3. Placement preview ghost line (supports any angle)
  if (pendingStart && hoverNode && !pointsEqual(pendingStart, hoverNode)) {
    const p1 = toPx(pendingStart);
    const p2 = toPx(hoverNode);
    svg.appendChild(
      el('line', {
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        class: 'ghost-line',
      })
    );
  }

  // 4. Solved voltage & current overlays
  if (solveResult && solveResult.ok) {
    svg.appendChild(
      renderSolvedOverlays(
        solveResult,
        components,
        dmmVisible || dmmDevices.length > 0 ? dmm : null,
        showCurrentFlow !== false,
        vb
      )
    );
  }

  // 4b. Digital Multimeter probe markers
  if (dmmVisible || dmmDevices.length > 0 || probeDragPreview) {
    svg.appendChild(renderDmmOverlay(dmm, components, probeDragPreview, vb));
  }

  // 5. Active pending / hovered node marker (O(1) on infinite grid)
  const nodesLayer = el('g', { class: 'nodes-layer', 'pointer-events': 'none' });
  if (pendingStart) {
    const px = toPx(pendingStart);
    nodesLayer.appendChild(
      el('circle', {
        cx: px.x,
        cy: px.y,
        r: 5.2,
        class: 'grid-dot active',
        'data-node-x': pendingStart.x,
        'data-node-y': pendingStart.y,
      })
    );
  }
  if (hoverNode && (!pendingStart || !pointsEqual(hoverNode, pendingStart))) {
    const px = toPx(hoverNode);
    nodesLayer.appendChild(
      el('circle', {
        cx: px.x,
        cy: px.y,
        r: 4.3,
        class: 'grid-dot active',
        'data-node-x': hoverNode.x,
        'data-node-y': hoverNode.y,
      })
    );
  }
  svg.appendChild(nodesLayer);
}

