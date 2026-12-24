(function initHeroReel() {
  const hero = document.querySelector('.hero');
  const reel = hero?.querySelector('.hero-reel');
  const canvas = reel?.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  const button = hero?.querySelector('.hero-reel-btn');
  const phone = hero?.querySelector('.hero-mark');
  if (!ctx || !button || !phone) return;

  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const title = reel.querySelector('.hero-reel-type');
  const word = title.querySelector('.hero-reel-word span');
  const progress = hero.querySelector('.hero-reel-progress');
  const label = button.querySelector('.hero-reel-label');
  const duration = Number(progress.max);
  let scrubbing = false;
  let seeking = false;
  const scenes = [
    { start: 0, word: 'SATSIGNER', screen: 'signer', prepare: contours },
    { start: 1.5, word: 'EVERY COIN', screen: 'coin-bubbles', prepare: coins },
    { start: 3.3, word: 'HISTORY', screen: 'chart', prepare: history },
    { start: 4.9, word: 'RAW TX', screen: 'tx', scroll: '.tx-decode-tools', prepare: bytes },
    { start: 6.5, word: 'TX FLOW', screen: 'send', prepare: flow },
    { start: 8.1, word: 'MULTISIG', screen: 'multisig-sign', scroll: '.lx-sigs', prepare: signatures },
    { start: 9.7, word: 'AIR-GAPPED', screen: 'psbt-qr', prepare: qr },
    { start: 11.3, word: 'EXPLORER', screen: 'difficulty', scroll: '.lt-spiral', prepare: spiral },
    { start: 13, word: 'ARK VTXOS', screen: 'ark-account', scroll: '.lh-tabs', prepare: vtxos },
    { start: 14.6, word: 'LIGHTNING', screen: 'lightning-node', prepare: liquidity },
    { start: 16.2, word: 'NOSTR RELAYS', screen: 'nostr-relays', prepare: relays },
    { start: 17.8, word: 'DASHBOARDS', screen: 'settings-design-dashboards', prepare: dashboard },
    { start: 19.4, word: '21M YOURS', screen: 'explorer-halving', prepare: halving }
  ];

  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => 1 - (1 - clamp(value)) ** 3;
  const smooth = value => clamp(value) ** 2 * (3 - 2 * clamp(value));
  const all = (view, selector) => Array.from(view.querySelectorAll(selector));
  const path = element => new Path2D(element.getAttribute('d'));
  const dark = { ink: '#fff', mid: '#777', dim: '#414141', faint: '#1e1e1e' };
  const light = { ink: '#161616', mid: '#909090', dim: '#bababa', faint: '#dadada' };
  let width, height, cx, cy, phoneWidth, ratio;
  let playing = false;
  let startTime, frame, clearTimer, phoneBeat, touchY;
  let current, previous;

  function resize() {
    const rect = reel.getBoundingClientRect();
    const device = phone.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    cx = device.left + device.width / 2 - rect.left;
    cy = device.top + device.height / 2 - rect.top;
    phoneWidth = device.width;
    ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    fitTitle();
  }

  function fitTitle() {
    title.style.fontSize = '';
    const style = getComputedStyle(title);
    const max = parseFloat(style.fontSize);
    const room = phone.getBoundingClientRect().top - parseFloat(style.paddingTop) - 18;
    title.style.fontSize = `${Math.max(28, Math.min(max, room / 0.86, max * width * 0.94 / Math.max(1, word.scrollWidth)))}px`;
  }

  function circle(x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function box(x, y, w, h, color, radius = 4) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function fit(bounds, w, h) {
    ctx.translate(cx - w / 2, cy - h / 2);
    ctx.scale(w / bounds.width, h / bounds.height);
    ctx.translate(-bounds.x, -bounds.y);
  }

  function reveal(t) {
    ctx.beginPath();
    ctx.rect(0, 0, width * smooth(t / 1.28), height);
    ctx.clip();
  }

  // Each scene reads the visible Studio geometry once, not a second set of fixtures.
  function contours() {
    return (p, t) => {
      const spread = ease(t / 1.4);
      for (let i = 0; i < 10; i++) {
        const depth = i / 9;
        const w = phoneWidth + (width * 1.1 - phoneWidth) * depth ** 1.5 * spread;
        const h = height * (0.72 + 0.34 * depth * spread);
        const pulse = Math.exp(-90 * (depth - t * 0.75) ** 2);
        ctx.save();
        ctx.globalAlpha *= 0.1 + 0.48 * pulse;
        ctx.strokeStyle = p.ink;
        ctx.lineWidth = 1 + pulse;
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, cy - h / 2, w, h, w * 0.16);
        ctx.stroke();
        ctx.restore();
      }
    };
  }

  function dashboard(view) {
    const grid = view.querySelector('.ss-dash-grid');
    if (!grid) return;
    const cards = all(grid, '.ss-dash-card');
    const origin = cards[0];
    if (!origin) return;
    const layout = cards.map(card => ({
      x: (card.getBoundingClientRect().left - origin.getBoundingClientRect().left) / grid.getBoundingClientRect().width,
      y: (card.parentElement.offsetTop - origin.parentElement.offsetTop) / grid.offsetHeight,
      w: card.offsetWidth / grid.offsetWidth,
      h: card.offsetHeight / grid.offsetHeight
    }));
    return (p, t) => {
      const w = width * 0.94;
      const h = height * 0.72;
      layout.forEach((card, i) => {
        ctx.save();
        ctx.globalAlpha *= smooth((t - i * 0.045) / 0.5);
        const x = cx - w / 2 + w * card.x;
        const y = height * 0.2 + h * card.y;
        const cw = w * card.w;
        const ch = h * card.h;
        box(x, y, cw, ch, p.faint, 10);
        ctx.strokeStyle = p.dim;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, cw, ch, 10);
        ctx.stroke();
        ctx.restore();
      });
    };
  }

  function coins(view) {
    const bubbles = all(view, '.coin-map-stage .bubble').map(el => {
      const r = parseFloat(el.style.width) / 2;
      return { x: parseFloat(el.style.left) + r, y: parseFloat(el.style.top) + r, r, selected: el.classList.contains('is-selected') };
    });
    if (!bubbles.length) return;
    const left = Math.min(...bubbles.map(b => b.x - b.r));
    const right = Math.max(...bubbles.map(b => b.x + b.r));
    const top = Math.min(...bubbles.map(b => b.y - b.r));
    const bottom = Math.max(...bubbles.map(b => b.y + b.r));
    return (p, t) => {
      const scale = Math.min(width * 1.1 / (right - left), height * 0.85 / (bottom - top));
      bubbles.forEach((b, i) => {
        const x = cx + (b.x - (left + right) / 2) * scale;
        const y = cy + (b.y - (top + bottom) / 2) * scale;
        circle(x, y, (b.r + 1) * scale * ease((t - i * 0.055) / 0.45), b.selected ? p.ink : p.mid);
      });
    };
  }

  function parseSvgPoints(d) {
    const tokens = (d || '').match(/[MLHVZ]|-?\d*\.?\d+/gi) || [];
    const pts = [];
    let cmd = 'M', x = 0, y = 0, i = 0;
    while (i < tokens.length) {
      if (/^[MLHVZ]$/i.test(tokens[i])) {
        cmd = tokens[i++].toUpperCase();
        if (cmd === 'Z') continue;
      }
      if (cmd === 'M' || cmd === 'L') {
        x = parseFloat(tokens[i++]);
        y = parseFloat(tokens[i++]);
        pts.push([x, y]);
      } else if (cmd === 'H') {
        x = parseFloat(tokens[i++]);
        pts.push([x, y]);
      } else if (cmd === 'V') {
        y = parseFloat(tokens[i++]);
        pts.push([x, y]);
      } else {
        i++;
      }
    }
    return pts;
  }

  function history(view) {
    const chart = view.querySelector('.history-chart');
    if (!chart) return;
    const [area, balance, fiat] = all(chart, 'path');
    if (!balance) return;
    const bounds = area.getBBox();
    if (!bounds.width || !bounds.height) return;
    const balPts = parseSvgPoints(balance.getAttribute('d'));
    if (balPts.length < 2) return;
    const fiatPts = fiat ? parseSvgPoints(fiat.getAttribute('d')) : [];
    const fiatStroke = fiat?.getAttribute('stroke') || '#6f9a74';
    const xMin = bounds.x;
    const xSpan = Math.max(1, bounds.width);
    const yMin = Math.min(...balPts.map(pt => pt[1]), ...fiatPts.map(pt => pt[1]));
    const yMax = Math.max(bounds.y + bounds.height, ...balPts.map(pt => pt[1]));
    const ySpan = Math.max(1, yMax - yMin);
    const steps = [];
    for (let i = 1; i < balPts.length; i++) {
      if (Math.abs(balPts[i][1] - balPts[i - 1][1]) > 0.5) steps.push(balPts[i]);
    }
    return (p, t) => {
      const topY = height * 0.18;
      const botY = height * 0.94;
      const chartH = botY - topY;
      const mx = vx => ((vx - xMin) / xSpan) * width;
      const my = vy => topY + ((vy - yMin) / ySpan) * chartH;
      const revealX = width * smooth(t / 1.28);

      // Clipped reveal of chart curves, area fill, and step markers
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, revealX, height);
      ctx.clip();

      // Full-bleed area fill down to bottom of viewport
      const areaGrad = ctx.createLinearGradient(0, topY, 0, height);
      areaGrad.addColorStop(0, p.dim);
      areaGrad.addColorStop(1, 'transparent');
      ctx.beginPath();
      ctx.moveTo(mx(balPts[0][0]), height);
      for (const [vx, vy] of balPts) ctx.lineTo(mx(vx), my(vy));
      ctx.lineTo(mx(balPts[balPts.length - 1][0]), height);
      ctx.closePath();
      ctx.save();
      ctx.globalAlpha *= 0.42;
      ctx.fillStyle = areaGrad;
      ctx.fill();
      ctx.restore();

      // Fiat price curve
      if (fiatPts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(mx(fiatPts[0][0]), my(fiatPts[0][1]));
        for (let i = 1; i < fiatPts.length; i++) ctx.lineTo(mx(fiatPts[i][0]), my(fiatPts[i][1]));
        ctx.strokeStyle = fiatStroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Balance step line
      ctx.beginPath();
      ctx.moveTo(mx(balPts[0][0]), my(balPts[0][1]));
      for (let i = 1; i < balPts.length; i++) ctx.lineTo(mx(balPts[i][0]), my(balPts[i][1]));
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 2.25;
      ctx.stroke();

      // Step markers
      for (const [vx, vy] of steps) {
        circle(mx(vx), my(vy), 3.5, p.ink);
      }
      ctx.restore();

      // Active point on leading edge
      if (revealX > 2 && revealX < width) {
        let headY = my(balPts[0][1]);
        for (let i = 1; i < balPts.length; i++) {
          const x0 = mx(balPts[i - 1][0]);
          const x1 = mx(balPts[i][0]);
          if (revealX >= x0 && revealX <= x1) {
            const u = x1 > x0 ? (revealX - x0) / (x1 - x0) : 0;
            headY = my(balPts[i - 1][1] + (balPts[i][1] - balPts[i - 1][1]) * u);
            break;
          }
          if (revealX > x1) headY = my(balPts[i][1]);
        }
        circle(revealX, headY, 5, p.ink);
      }
    };
  }

  function bytes(view) {
    const cells = all(view, '.decode-bytes i');
    if (!cells.length) return;
    const legendMap = new Map();
    for (const el of all(view, '.decode-legend span')) {
      legendMap.set(el.style.color, el.textContent.trim().toUpperCase());
    }
    const items = cells.map((cell, i) => ({
      hex: cell.textContent.trim().toUpperCase(),
      color: cell.style.color,
      label: legendMap.get(cell.style.color) || '',
      startsRun: i === 0 || cells[i - 1].style.color !== cell.style.color
    }));
    return (p, t) => {
      const total = items.length;
      const cols = Math.max(10, Math.min(20, Math.round(Math.sqrt(total * (width / Math.max(1, height))))));
      const rows = Math.ceil(total / cols);
      const cellW = width / cols;
      const cellH = height / rows;
      const pad = Math.max(3, Math.min(6, cellW * 0.06));
      const cursor = clamp(t / 1.15) * total;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const hexSize = Math.max(11, Math.min(22, cellW * 0.28, cellH * 0.34));
      const tagSize = Math.max(8, Math.min(10, cellW * 0.12));

      items.forEach((item, i) => {
        const appear = ease((t - (i / total) * 0.92) / 0.22);
        if (appear <= 0) return;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = col * cellW + pad;
        const y = row * cellH + pad;
        const w = cellW - pad * 2;
        const h = cellH - pad * 2;
        const isHead = Math.abs(i - cursor) < 2.2 && cursor < total - 0.5;

        ctx.save();
        ctx.globalAlpha *= appear;

        // Subtle structured byte tile
        box(x, y, w, h, isHead ? p.dim : p.faint, 4);

        // Semantic color top bar for decoded field identification
        ctx.save();
        ctx.globalAlpha *= isHead ? 0.95 : 0.65;
        box(x, y, w, Math.max(2, h * 0.045), item.color || p.mid, 2);
        ctx.restore();

        // Field tag at start of each decoded segment
        if (item.startsRun && item.label && w > 48) {
          ctx.save();
          ctx.font = `500 ${tagSize}px "Geist Mono", ui-monospace, monospace`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = item.color || p.mid;
          ctx.globalAlpha *= 0.85;
          ctx.fillText(item.label, x + 6, y + Math.max(6, h * 0.08), w * 2.2);
          ctx.restore();
        }

        // Actual hex byte value
        ctx.font = `500 ${hexSize}px "Geist Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isHead ? p.ink : (item.color || p.mid);
        ctx.globalAlpha *= isHead ? 1 : 0.78;
        ctx.fillText(item.hex, x + w / 2, y + h * 0.56);
        ctx.restore();
      });
    };
  }

  function flow(view) {
    const ribbons = all(view, '.tx-sankey path[fill^="url"]');
    if (!ribbons.length) return;
    const blockEl = view.querySelector('.tx-sankey rect');
    const block = blockEl ? blockEl.getBBox() : null;
    const items = ribbons.map(el => ({ path: path(el), box: el.getBBox() }));
    const blockX = block ? block.x : Math.min(...items.map(r => r.box.x + r.box.width));
    const blockW = block ? block.width : 50;
    const blockMidY = block ? block.y + block.height / 2 : (Math.min(...items.map(r => r.box.y)) + Math.max(...items.map(r => r.box.y + r.box.height))) / 2;
    const inputs = items.filter(r => r.box.x + r.box.width <= blockX + 2);
    const outputs = items.filter(r => r.box.x >= blockX + blockW - 2);
    const inMinX = inputs.length ? Math.min(...inputs.map(r => r.box.x)) : blockX - 40;
    const outMaxX = outputs.length ? Math.max(...outputs.map(r => r.box.x + r.box.width)) : blockX + blockW + 40;
    const yMin = Math.min(...items.map(r => r.box.y), block ? block.y : Infinity);
    const yMax = Math.max(...items.map(r => r.box.y + r.box.height), block ? block.y + block.height : -Infinity);
    const halfY = Math.max(blockMidY - yMin, yMax - blockMidY, 1);

    return (p, t) => {
      reveal(t);
      const drawBlockW = Math.min(phoneWidth * 0.45, width * 0.12);
      const leftEdge = cx - drawBlockW / 2;
      const rightEdge = cx + drawBlockW / 2;
      const sy = (height * 0.86) / (halfY * 2);

      // Left input ribbons: full bleed from 0 to center block left edge
      const inSpan = Math.max(1, blockX - inMinX);
      const inGrad = ctx.createLinearGradient(0, 0, leftEdge, 0);
      inGrad.addColorStop(0, p.faint);
      inGrad.addColorStop(1, p.mid);
      ctx.save();
      ctx.translate(0, cy);
      ctx.scale(leftEdge / inSpan, sy);
      ctx.translate(-inMinX, -blockMidY);
      inputs.forEach((ribbon, i) => {
        ctx.fillStyle = i % 2 ? p.dim : inGrad;
        ctx.fill(ribbon.path);
      });
      ctx.restore();

      // Right output ribbons: full bleed from center block right edge to width
      const outSpan = Math.max(1, outMaxX - (blockX + blockW));
      const outGrad = ctx.createLinearGradient(rightEdge, 0, width, 0);
      outGrad.addColorStop(0, p.ink);
      outGrad.addColorStop(0.35, p.mid);
      outGrad.addColorStop(1, p.faint);
      ctx.save();
      ctx.translate(rightEdge, cy);
      ctx.scale((width - rightEdge) / outSpan, sy);
      ctx.translate(-(blockX + blockW), -blockMidY);
      outputs.forEach((ribbon, i) => {
        ctx.fillStyle = i % 2 ? outGrad : p.mid;
        ctx.fill(ribbon.path);
      });
      ctx.restore();

      // Center transaction block dead-center behind the phone
      if (block) {
        const bh = block.height * sy;
        const blockGrad = ctx.createLinearGradient(leftEdge, 0, rightEdge, 0);
        blockGrad.addColorStop(0, p.mid);
        blockGrad.addColorStop(1, p.ink);
        ctx.fillStyle = blockGrad;
        ctx.fillRect(leftEdge, cy - bh / 2, drawBlockW, bh);
      }
    };
  }

  function signatures(view) {
    const dots = all(view, '.lx-sigs g:last-child circle').map(el => ({
      collected: el.getAttribute('fill') !== 'transparent', required: el.getAttribute('stroke') === 'white'
    }));
    if (!dots.length) return;
    return (p, t) => {
      const count = dots.length;
      const span = Math.min(width * 0.84, Math.max(phoneWidth * 1.45, width * 0.72));
      const step = count > 1 ? span / (count - 1) : 0;
      const radius = Math.min(height * 0.12, count > 1 ? step * 0.34 : width * 0.12);
      const startX = cx - span / 2;
      dots.forEach((dot, i) => {
        const x = count > 1 ? startX + i * step : cx;
        const r = radius * ease((t - i * 0.13) / 0.48);
        circle(x, cy, r, dot.collected ? '#a7ffaf' : p.faint);
        ctx.lineWidth = 3;
        ctx.strokeStyle = dot.required ? p.ink : p.mid;
        ctx.stroke();
      });
    };
  }

  function qr(view) {
    const host = view.querySelector('.ss-qr')?.parentElement;
    if (!host) return;
    let last, modules, vb;
    return (p, t) => {
      // Studio replaces the SVG each time the animated PSBT advances a chunk.
      const svg = host.querySelector('svg');
      if (!svg) return;
      if (svg !== last) {
        last = svg;
        vb = svg.viewBox.baseVal;
        modules = all(svg, 'rect').map(el => [
          el.x.baseVal.value,
          el.y.baseVal.value,
          el.width.baseVal.value || 1,
          el.height.baseVal.value || 1
        ]);
      }
      const size = Math.min(width * 1.18, height * 0.9);
      const scale = size / Math.max(1, vb.width);
      const ox = cx - size / 2 - vb.x * scale;
      const oy = cy + height * 0.04 - size / 2 - vb.y * scale;
      ctx.fillStyle = p.mid;
      for (const [x, y, mw, mh] of modules) {
        const s = ease((t - (x + y) * 0.01) / 0.32);
        if (s <= 0) continue;
        const x0 = ox + x * scale;
        const y0 = oy + y * scale;
        const w = mw * scale;
        const h = mh * scale;
        if (s >= 0.995) {
          const rx = Math.floor(x0);
          const ry = Math.floor(y0);
          ctx.fillRect(rx, ry, Math.ceil(x0 + w) - rx, Math.ceil(y0 + h) - ry);
        } else {
          const dw = w * s;
          const dh = h * s;
          ctx.fillRect(x0 + (w - dw) / 2, y0 + (h - dh) / 2, dw, dh);
        }
      }
    };
  }

  function spiral(view) {
    const svg = view.querySelector('.lt-spiral svg');
    if (!svg) return;
    const points = all(svg, 'rect').map(el => {
      const m = el.getCTM ? el.getCTM() : null;
      const list = el.transform.baseVal;
      const t = list.numberOfItems > 0 ? list.getItem(0).matrix : m;
      const rotItem = list.numberOfItems > 1 ? list.getItem(1) : null;
      const angle = rotItem ? (rotItem.angle * Math.PI) / 180 : Math.atan2(t.b, t.a);
      const rectSize = parseFloat(el.getAttribute('width') || '3');
      return { x: t.e, y: t.f, angle, size: rectSize };
    });
    return (p, t) => {
      const size = Math.min(width * 1.25, height * 1.05);
      fit(svg.viewBox.baseVal, size, size);
      ctx.fillStyle = p.mid;
      const count = Math.floor(points.length * ease(t / 1.35));
      for (let i = 0; i < count; i++) {
        const pt = points[i];
        const s = pt.size * 1.55;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.angle);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
    };
  }

  function vtxos() {
    const levels = 4;
    return (p, t) => {
      const topY = height * 0.2;
      const botY = height * 0.92;
      const levelH = (botY - topY) / levels;
      const grow = ease(t / 0.95);

      for (let lv = 0; lv < levels; lv++) {
        const nodesInLevel = 1 << lv;
        const lvProg = clamp(grow * levels - lv);
        if (lvProg <= 0) continue;
        const y0 = topY + lv * levelH;
        const y1 = y0 + levelH * lvProg;
        for (let i = 0; i < nodesInLevel; i++) {
          const x0 = ((i + 0.5) / nodesInLevel) * width;
          const leftX = ((i * 2 + 0.5) / (nodesInLevel * 2)) * width;
          const rightX = ((i * 2 + 1.5) / (nodesInLevel * 2)) * width;
          const curLX = x0 + (leftX - x0) * lvProg;
          const curRX = x0 + (rightX - x0) * lvProg;

          ctx.strokeStyle = lv === levels - 1 ? p.mid : p.dim;
          ctx.lineWidth = Math.max(1.5, 4 - lv * 0.6);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(curLX, y1);
          ctx.moveTo(x0, y0);
          ctx.lineTo(curRX, y1);
          ctx.stroke();

          circle(x0, y0, Math.max(4, 10 - lv * 1.5), lv === 0 ? p.ink : p.mid);
        }
      }

      if (grow > 0.82) {
        const leaves = 1 << levels;
        const leafPop = ease((grow - 0.82) / 0.18);
        for (let k = 0; k < leaves; k++) {
          const lx = ((k + 0.5) / leaves) * width;
          circle(lx, botY, 7 * leafPop, k % 3 === 0 ? p.ink : p.mid);
        }
      }
    };
  }

  // Each half starts at the direct peer and fans out to illustrative routing nodes.
  const peers = [[0.28, 0], [0.12, -0.23], [0.53, -0.16], [0.74, 0.04],
    [0.43, 0.24], [0.12, 0.32], [0.46, -0.32], [0.85, -0.26],
    [0.95, -0.07], [0.84, 0.3], [0.61, 0.39], [0.98, 0.16]];
  const links = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 2], [1, 6], [2, 6],
    [2, 3], [2, 7], [3, 4], [3, 8], [3, 9], [4, 5], [4, 10], [5, 10], [6, 7],
    [7, 8], [8, 11], [9, 10], [9, 11], [3, 11]];

  function network(p, side, aliases, t, fraction) {
    const gutter = (width - phoneWidth) / 2;
    const compact = gutter < 170;
    const points = peers.map(([x, y]) => [cx + side * (phoneWidth / 2 + gutter * x), cy + side * height * y]);
    const direct = [0, 1, 4, 5];
    if (compact) {
      const rows = [0, -0.22, 0.16, 0.31];
      direct.forEach((index, i) => {
        points[index] = [cx + side * (phoneWidth + gutter) / 2, cy + side * height * rows[i]];
      });
    }
    ctx.save();
    ctx.globalAlpha *= ease(t / 0.55);
    ctx.beginPath();
    for (const [a, b] of links) {
      ctx.moveTo(...points[a]);
      ctx.lineTo(...points[b]);
    }
    ctx.strokeStyle = p.dim;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    for (const index of direct) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(...points[index]);
    }
    ctx.strokeStyle = p.mid;
    ctx.lineWidth = 2;
    ctx.stroke();
    const radius = Math.min(28, gutter * 0.17, height * 0.04);
    points.forEach(([px, py], i) => {
      const size = i === 0 ? radius : radius * (i % 3 === 0 ? 0.46 : 0.26);
      circle(px, py, size * ease((t - i * 0.018) / 0.42), i === 0 ? p.ink : p.mid);
    });
    ctx.textAlign = 'center';
    ctx.font = `500 ${compact ? 11 : 16}px Geist, sans-serif`;
    ctx.fillStyle = p.ink;
    direct.forEach((index, i) => {
      const [x, y] = points[index];
      if (i) circle(x, y, radius * 0.58, p.ink);
      ctx.fillText(aliases[i], x, y + radius * (i ? 0.58 : 1) + 17, gutter * 0.85);
    });
    const edge = [cx + side * phoneWidth / 2, cy];
    const route = [edge, points[0], points[2], points[7], points[8]];
    const travel = side < 0 ? clamp(fraction * 2) : clamp((1 - fraction) * 2);
    const hop = travel * (route.length - 1);
    if (hop > 0 && hop < route.length - 1) {
      const index = Math.floor(hop);
      const [ax, ay] = route[index];
      const [bx, by] = route[index + 1];
      const u = hop - index;
      circle(ax + (bx - ax) * u, ay + (by - ay) * u, 4, p.ink);
    }
    ctx.restore();
  }

  function liquidity(view, demo) {
    const chart = view.querySelector('[data-channel-chart]');
    if (!chart) return;
    const [iris, north, bob, atlas, nova, relay, alice, orbit] = demo.reelChannels();
    let last;
    return (p, t) => {
      const fraction = smooth((t - 0.32) / 1.05);
      if (last !== fraction && chart.isConnected) demo.paintChannels(chart, fraction);
      last = fraction;
      network(p, -1, [alice, relay, orbit, iris], t, fraction);
      network(p, 1, [bob, north, atlas, nova], t, fraction);
    };
  }

  function relays(view) {
    const rows = all(view, '.lh-relay-row [aria-checked]').map(el => el.getAttribute('aria-checked') === 'true');
    return (p, t) => {
      const count = Math.ceil(rows.length / 2);
      const step = height * 0.68 / count;
      rows.forEach((selected, i) => {
        const x = cx + (i % 2 ? 1 : -1) * (width + phoneWidth) / 4;
        const y = cy + (Math.floor(i / 2) - (count - 1) / 2) * step;
        const r = Math.min(step * 0.14, 11) * ease((t - i * 0.035) / 0.35);
        circle(x, y, r, selected ? p.ink : p.dim);
        if (!selected) return;
        for (let j = 0; j < 3; j++) {
          const wave = clamp((t - j * 0.3) / 1.2);
          ctx.save();
          ctx.globalAlpha *= 1 - wave;
          ctx.strokeStyle = p.mid;
          ctx.beginPath();
          ctx.arc(x, y, r + wave * step * 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      });
    };
  }

  function halving(view) {
    const ring = view.querySelector('.ec-halving-svg circle');
    const arc = view.querySelector('.ec-halving-svg path');
    if (!ring) return;
    const segment = arc && path(arc);
    return (p, t) => {
      const scale = Math.min(width, height) * (0.4 + 0.06 * smooth(t / 1.5)) / ring.r.baseVal.value;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-ring.cx.baseVal.value, -ring.cy.baseVal.value);
      ctx.lineWidth = 1.5 / scale;
      ctx.strokeStyle = p.dim;
      ctx.beginPath();
      ctx.arc(ring.cx.baseVal.value, ring.cy.baseVal.value, ring.r.baseVal.value, 0, Math.PI * 2);
      ctx.stroke();
      if (segment) {
        ctx.strokeStyle = p.mid;
        ctx.stroke(segment);
      }
    };
  }

  function enter(scene) {
    previous = seeking || scrubbing ? null : current;
    const layer = { scene };
    current = layer;
    word.replaceChildren(...Array.from(scene.word, (letter, index) => {
      const glyph = document.createElement('span');
      glyph.textContent = letter === ' ' ? '\u00a0' : letter;
      glyph.style.animationDelay = `${index * 17}ms`;
      return glyph;
    }));
    fitTitle();
    if (!reduced.matches && !scrubbing && !seeking) {
      phoneBeat?.cancel();
      phoneBeat = phone.animate([{ scale: '0.978' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
    }
    window.satSignerHero?.whenDemo(demo => {
      if (!playing || current !== layer) return;
      if (!demo.openReelScreen) return demo.open(scene.screen, scene.scroll);
      const view = demo.openReelScreen(scene.screen, scene.scroll);
      if (!view) return;
      layer.restore = () => {
        if (view.dataset.screen === scene.screen && !view.hidden) demo.open(scene.screen);
      };
      // History is painted on the next frame and repainted when bundled prices load.
      const prepare = () => {
        if (playing && current === layer) layer.draw = scene.prepare(view, demo);
      };
      if (scene.screen === 'chart') {
        const host = view.querySelector('.lb-chart-host');
        if (host) {
          layer.observer = new MutationObserver(prepare);
          layer.observer.observe(host, { childList: true });
        }
      }
      requestAnimationFrame(prepare);
    });
  }

  function draw(layer, elapsed, opacity) {
    if (!layer?.draw || !opacity) return;
    ctx.save();
    ctx.globalAlpha = opacity;
    layer.draw(root.dataset.theme === 'light' ? light : dark, reduced.matches ? 1.5 : elapsed - layer.scene.start);
    ctx.restore();
  }

  function renderFrame(now) {
    if (!playing) return;
    const elapsed = scrubbing ? progress.valueAsNumber : Math.max(0, (now - startTime) / 1000);
    if (!scrubbing && elapsed >= duration) return stop();
    const scene = scenes.findLast(item => item.start <= elapsed);
    if (scene !== current?.scene) {
      current?.observer?.disconnect();
      enter(scene);
    }
    if (!scrubbing) progress.valueAsNumber = elapsed;
    progress.style.setProperty('--played', `${100 * elapsed / duration}%`);
    const description = `${scene.word}, ${Math.floor(elapsed)} of ${duration} seconds`;
    if (progress.getAttribute('aria-valuetext') !== description) progress.setAttribute('aria-valuetext', description);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const mix = reduced.matches || seeking || scrubbing ? 1 : smooth((elapsed - scene.start) / 0.28);
    seeking = false;
    draw(previous, elapsed, 1 - mix);
    draw(current, elapsed, mix);
    if (mix === 1) previous = null;
    frame = requestAnimationFrame(renderFrame);
  }

  function play() {
    if (playing) return;
    clearTimeout(clearTimer);
    hero.classList.remove('is-intro');
    window.dispatchEvent(new CustomEvent('satsigner:reel-start'));
    window.satSignerHero?.revealApp();
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
    playing = true;
    root.classList.add('is-reel-playing');
    hero.classList.add('is-reel');
    button.classList.add('is-playing');
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-label', 'Stop dynamic app demo');
    label.textContent = 'Stop';
    progress.valueAsNumber = 0;
    progress.style.setProperty('--played', '0%');
    resize();
    startTime = performance.now();
    frame = requestAnimationFrame(renderFrame);
  }

  function stop() {
    if (!playing) return;
    playing = false;
    scrubbing = seeking = false;
    if (document.activeElement === progress) button.focus({ preventScroll: true });
    cancelAnimationFrame(frame);
    current?.observer?.disconnect();
    current?.restore?.();
    current = previous = null;
    touchY = null;
    phoneBeat?.cancel();
    root.classList.remove('is-reel-playing');
    hero.classList.remove('is-reel');
    button.classList.remove('is-playing');
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Play 21-second dynamic app demo');
    label.textContent = 'Play';
    clearTimer = setTimeout(() => ctx.clearRect(0, 0, width, height), 620);
  }

  function seek() {
    if (!playing) return;
    seeking = true;
    previous = null;
    startTime = performance.now() - progress.valueAsNumber * 1000;
  }

  progress.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    scrubbing = true;
    progress.setPointerCapture(event.pointerId);
  });
  progress.addEventListener('input', seek);
  progress.addEventListener('lostpointercapture', () => {
    if (!scrubbing) return;
    scrubbing = false;
    seek();
  });
  button.addEventListener('click', () => playing ? stop() : play());
  window.addEventListener('resize', () => { if (playing) resize(); });
  window.addEventListener('wheel', event => { if (event.deltaY > 4) stop(); }, { passive: true });
  window.addEventListener('scroll', () => { if (window.scrollY > 8) stop(); }, { passive: true });
  window.addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY; }, { passive: true });
  window.addEventListener('touchmove', event => {
    if (event.target !== progress && touchY != null && touchY - event.touches[0]?.clientY > 12) stop();
  }, { passive: true });
  hero.addEventListener('click', event => {
    if (event.target !== progress && !phone.contains(event.target) && !button.contains(event.target)) stop();
  });
  window.addEventListener('satsigner:demo-start', stop);
  document.addEventListener('keydown', event => {
    if (event.target === progress && event.key !== 'Escape') return;
    if (['Escape', 'ArrowDown', 'PageDown'].includes(event.key) || (event.key === ' ' && !button.contains(event.target))) stop();
  });
  window.satSignerReel = { play, stop, isPlaying: () => playing };
})();
