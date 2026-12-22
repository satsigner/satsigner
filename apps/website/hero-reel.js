(function initHeroReel() {
  var DURATION = 21.0;

  var root = document.documentElement;
  var hero = document.querySelector('.hero');
  var reelEl = document.querySelector('.hero-reel');
  var canvas = reelEl && reelEl.querySelector('.hero-reel-canvas');
  var btn = document.querySelector('.hero-reel-btn');
  var mark = document.querySelector('.hero-mark');
  if (!hero || !reelEl || !canvas || !btn) return;

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var btnLabel = btn.querySelector('.hero-reel-label');
  var btnClock = btn.querySelector('.hero-reel-clock');
  var wordEl = reelEl.querySelector('.hero-reel-word span');
  var progressBar = reelEl.querySelector('.hero-reel-progress i');

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutExpo(t) {
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function easeOutBack(t) {
    var c1 = 1.25;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function fmtTimecode(sec) {
    var s = Math.max(0, Math.min(DURATION, sec));
    var whole = Math.floor(s);
    return '00:' + String(whole).padStart(2, '0');
  }

  function roundedRectPath(x, y, w, h, r) {
    var rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  // 13 fast-paced scenes, 18 Studio screens, 13 unique background animations (no repeats)
  var SCENES = [
    {
      visual: 'arcs',
      start: 0.0,
      end: 1.5,
      word: 'SATSIGNER',
      screen: 'signer'
    },
    {
      visual: 'bubbles',
      start: 1.5,
      end: 3.3,
      word: 'EVERY COIN',
      screen: 'coins',
      secondScreenAt: 2.4,
      secondScreen: 'send'
    },
    {
      visual: 'history',
      start: 3.3,
      end: 4.9,
      word: 'HISTORY',
      screen: 'chart'
    },
    {
      visual: 'decoded',
      start: 4.9,
      end: 6.5,
      word: 'RAW TX',
      screen: 'tx',
      scroll: '.tx-decode-tools'
    },
    {
      visual: 'sankey',
      start: 6.5,
      end: 8.1,
      word: 'PAYJOIN',
      screen: 'payjoin-tx'
    },
    {
      visual: 'multisig',
      start: 8.1,
      end: 9.7,
      word: 'MULTISIG',
      screen: 'multisig-sign'
    },
    {
      visual: 'qr',
      start: 9.7,
      end: 11.3,
      word: 'AIR-GAPPED',
      screen: 'psbt-qr'
    },
    {
      visual: 'spiral',
      start: 11.3,
      end: 13.0,
      word: 'EXPLORER',
      screen: 'difficulty'
    },
    {
      visual: 'vtxoTree',
      start: 13.0,
      end: 14.6,
      word: 'ARK VTXOS',
      screen: 'ark-account'
    },
    {
      visual: 'channels',
      start: 14.6,
      end: 16.2,
      word: 'LIGHTNING',
      screen: 'lightning',
      secondScreenAt: 15.4,
      secondScreen: 'ecash'
    },
    {
      visual: 'relays',
      start: 16.2,
      end: 17.8,
      word: 'NOSTR SYNC',
      screen: 'nostr-chat-peer',
      secondScreenAt: 17.0,
      secondScreen: 'nostr-calendar'
    },
    {
      visual: 'bento',
      start: 17.8,
      end: 19.4,
      word: 'DASHBOARDS',
      screen: 'converter-time',
      secondScreenAt: 18.6,
      secondScreen: 'settings-design-dashboards'
    },
    {
      visual: 'finale',
      start: 19.4,
      end: 21.0,
      word: '21M YOURS',
      screen: 'duress',
      secondScreenAt: 20.2,
      secondScreen: 'signer'
    }
  ];

  // Real scannable Version 1 (21x21) QR code for "satsigner.com"
  var QR_ROWS = [
    '111111101011101111111',
    '100000100011001000001',
    '101110101101001011101',
    '101110101100101011101',
    '101110101001001011101',
    '100000100111101000001',
    '111111101010101111111',
    '000000000001100000000',
    '111100101111110011101',
    '000001011000110110101',
    '010111110011011100011',
    '001100011001000001001',
    '101000110011011011000',
    '000000001111101010010',
    '111111100101011110000',
    '100000100101000011110',
    '101110100110100100110',
    '101110101000101000010',
    '101110101011101001000',
    '100000101100111100001',
    '111111101100011000100'
  ];

  var QR_CELLS = [];
  (function buildQrCells() {
    var n = QR_ROWS.length;
    var maxDiag = (n - 1) * 2;
    for (var r = 0; r < n; r += 1) {
      for (var c = 0; c < n; c += 1) {
        if (QR_ROWS[r][c] !== '1') continue;
        var diag = (r + c) / maxDiag;
        var jitter = ((r * 17 + c * 31) % 13) / 13 * 0.14;
        QR_CELLS.push({ r: r, c: c, delay: diag * 0.52 + jitter });
      }
    }
  })();

  // Exact tangent circle-packing algorithm from Studio's packCoins()
  var COIN_ITEMS = [
    { value: 71600000, sel: true },
    { value: 41800000, sel: false },
    { value: 37200000, sel: true },
    { value: 24500000, sel: false },
    { value: 18400000, sel: false },
    { value: 14200000, sel: true },
    { value: 9800000, sel: false },
    { value: 7600000, sel: false },
    { value: 6180000, sel: true },
    { value: 4900000, sel: false },
    { value: 3800000, sel: false },
    { value: 3290000, sel: false },
    { value: 2400000, sel: true },
    { value: 1880000, sel: false },
    { value: 1450000, sel: false },
    { value: 1120000, sel: false },
    { value: 807000, sel: false },
    { value: 620000, sel: false },
    { value: 484000, sel: false },
    { value: 340000, sel: false },
    { value: 210000, sel: false },
    { value: 120000, sel: false }
  ];

  function tangentPoints(a, b, radius) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var distance = Math.hypot(dx, dy);
    var reachA = a.r + radius;
    var reachB = b.r + radius;
    if (!distance || distance > reachA + reachB || distance < Math.abs(reachA - reachB)) return [];
    var along = (reachA * reachA + distance * distance - reachB * reachB) / (2 * reachA * distance);
    var clamped = Math.max(-1, Math.min(1, along));
    var across = Math.sqrt(Math.max(0, 1 - clamped * clamped));
    var ux = dx / distance;
    var uy = dy / distance;
    var px = a.x + ux * reachA * clamped;
    var py = a.y + uy * reachA * clamped;
    var ox = -uy * reachA * across;
    var oy = ux * reachA * across;
    return [
      { x: px + ox, y: py + oy },
      { x: px - ox, y: py - oy }
    ];
  }

  function buildPackedBubbles(items) {
    var gap = 220;
    var nodes = items
      .map(function (item) {
        return { item: item, r: Math.sqrt(Math.max(item.value, 1)) + gap };
      })
      .sort(function (a, b) {
        return b.r - a.r;
      });
    if (!nodes.length) return [];
    nodes[0].x = 0;
    nodes[0].y = 0;
    if (nodes[1]) {
      nodes[1].x = nodes[0].r + nodes[1].r;
      nodes[1].y = 0;
    }
    var placed = nodes.slice(0, Math.min(2, nodes.length));

    function overlaps(x, y, radius) {
      for (var i = 0; i < placed.length; i += 1) {
        var peer = placed[i];
        var dx = peer.x - x;
        var dy = peer.y - y;
        var min = peer.r + radius;
        if (dx * dx + dy * dy < min * min - 0.5) return true;
      }
      return false;
    }

    for (var index = 2; index < nodes.length; index += 1) {
      var node = nodes[index];
      var best = null;
      var bestScore = Infinity;
      for (var left = 0; left < placed.length; left += 1) {
        for (var right = left + 1; right < placed.length; right += 1) {
          var pts = tangentPoints(placed[left], placed[right], node.r);
          for (var p = 0; p < pts.length; p += 1) {
            var point = pts[p];
            if (overlaps(point.x, point.y, node.r)) continue;
            var score = point.x * point.x + point.y * point.y;
            if (score < bestScore) {
              bestScore = score;
              best = point;
            }
          }
        }
      }
      node.x = best ? best.x : nodes[0].r + node.r;
      node.y = best ? best.y : index * node.r;
      placed.push(node);
    }

    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    nodes.forEach(function (n) {
      var r = n.r - gap;
      if (n.x - r < minX) minX = n.x - r;
      if (n.y - r < minY) minY = n.y - r;
      if (n.x + r > maxX) maxX = n.x + r;
      if (n.y + r > maxY) maxY = n.y + r;
    });
    var midX = (minX + maxX) * 0.5;
    var midY = (minY + maxY) * 0.5;
    var span = Math.max(maxX - minX, maxY - minY, 1);

    return nodes.map(function (n, idx) {
      return {
        nx: (n.x - midX) / span,
        ny: (n.y - midY) / span,
        nr: (n.r - gap) / span,
        sel: n.item.sel,
        delay: idx * 0.024
      };
    });
  }

  var PACKED_BUBBLES = buildPackedBubbles(COIN_ITEMS);

  // Precomputed Archimedean difficulty spiral matching Studio's difficultySpiral()
  function buildDifficultySpiral(count) {
    var growth = 0.97;
    var step = 0.055;
    var phi = 1 / growth;
    var arc = growth * (Math.asinh(phi) + phi * Math.sqrt(phi * phi + 1));
    var pts = [];
    var maxR = 1;
    for (var i = 0; i < count; i += 1) {
      var gap = i === 0 ? 0 : 280 + ((i * 397 + (i % 7) * 191) % 940);
      if (i > 0) arc += gap * step;
      phi = Math.sqrt(Math.max(arc * growth, 0));
      var radius = growth * phi;
      if (radius > maxR) maxR = radius;
      pts.push({
        x: radius * Math.cos(phi),
        y: radius * Math.sin(phi),
        rot: phi
      });
    }
    return pts.map(function (pt) {
      return {
        nx: pt.x / maxR,
        ny: pt.y / maxR,
        rot: pt.rot
      };
    });
  }

  var SPIRAL_PTS = buildDifficultySpiral(340);

  var HISTORY_PTS = [
    { x: 0.00, btc: 0.10 },
    { x: 0.09, btc: 0.10 },
    { x: 0.16, btc: 0.30 },
    { x: 0.26, btc: 0.30 },
    { x: 0.34, btc: 0.46 },
    { x: 0.45, btc: 0.46 },
    { x: 0.52, btc: 0.62 },
    { x: 0.64, btc: 0.62 },
    { x: 0.70, btc: 0.84 },
    { x: 0.82, btc: 0.84 },
    { x: 0.88, btc: 0.78 },
    { x: 0.94, btc: 0.90 },
    { x: 1.00, btc: 0.94 }
  ];

  var playing = false;
  var startTime = 0;
  var rafId = 0;
  var clearTimer = 0;
  var settleTimer = 0;
  var settlingToTop = false;
  var lastScrollY = 0;
  var touchStartY = null;
  var lastSceneIdx = -1;
  var firedSecondScreen = false;
  var dpr = 1;
  var W = 1;
  var H = 1;
  var cx = 0;
  var cy = 0;

  function palette() {
    var light = root.getAttribute('data-theme') === 'light';
    return light
      ? {
          bg: '#e6e6e6',
          fillSoft: '#dcdcdc',
          fillMid: '#cfcfcf',
          strokeDim: '#c2c2c2',
          strokeMid: '#969696',
          bubbleGrey: '#9a9a9a',
          bubbleWhite: '#161616',
          sankeyFar: '#d8d8d8',
          sankeyMid: '#828282',
          sankeyStrip: '#aaaaaa',
          solid: '#161616'
        }
      : {
          bg: '#0a0a0a',
          fillSoft: '#141414',
          fillMid: '#1d1d1d',
          strokeDim: '#262626',
          strokeMid: '#484848',
          bubbleGrey: '#7a7a7a',
          bubbleWhite: '#ffffff',
          sankeyFar: '#111111',
          sankeyMid: '#828282',
          sankeyStrip: '#515151',
          solid: '#ffffff'
        };
  }

  function getScrollY() {
    return window.scrollY || window.pageYOffset || 0;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = reelEl.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    var pw = Math.floor(W * dpr);
    var ph = Math.floor(H * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    if (mark) {
      var m = mark.getBoundingClientRect();
      cx = m.left + m.width / 2 - rect.left;
      cy = m.top + m.height / 2 - rect.top;
    } else {
      cx = W * 0.5;
      cy = H * 0.5;
    }
  }

  window.addEventListener('resize', function () {
    resize();
    if (playing) fitWord();
  });

  let screenRequest = 0;

  function switchPhoneScreen(screen, scroll) {
    const request = ++screenRequest;
    var heroApi = window.satSignerHero;
    if (!heroApi || !heroApi.whenDemo) return;
    heroApi.whenDemo(function (demo) {
      if (!playing || request !== screenRequest) return;
      try {
        if (demo && demo.open) demo.open(screen, scroll);
      } catch (err) {
        // Keep reel running even if a Studio screen throws
      }
    });
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let phoneBeat;

  function pulsePhone() {
    if (!mark || reducedMotion.matches) return;
    phoneBeat?.cancel();
    phoneBeat = mark.animate(
      [{ scale: '0.978' }, { scale: '1.006', offset: 0.62 }, { scale: '1' }],
      { duration: 460, easing: 'cubic-bezier(.2,.7,.25,1)' }
    );
  }

  var WORD_GAP = 18;
  var WORD_LINE = 0.86;

  // Size the title to the room above the phone so the device never covers it.
  function fitWord() {
    if (!wordEl || !mark) return;
    var typeEl = wordEl.closest('.hero-reel-type');
    if (!typeEl) return;
    typeEl.style.fontSize = '';
    var maxSize = parseFloat(getComputedStyle(typeEl).fontSize) || 120;
    var top = typeEl.getBoundingClientRect().top + (parseFloat(getComputedStyle(typeEl).paddingTop) || 0);
    var room = mark.getBoundingClientRect().top - WORD_GAP - top;
    var heightFit = room / WORD_LINE;
    var widthFit = maxSize * (window.innerWidth * 0.94) / Math.max(1, wordEl.scrollWidth);
    var size = Math.max(28, Math.min(maxSize, heightFit, widthFit));
    typeEl.style.fontSize = size.toFixed(1) + 'px';
  }

  function setWord(text) {
    if (!wordEl) return;
    wordEl.replaceChildren(...Array.from(text, (letter, index) => {
      const glyph = document.createElement('span');
      glyph.textContent = letter === ' ' ? '\u00a0' : letter;
      glyph.style.animationDelay = `${index * 17}ms`;
      return glyph;
    }));
    fitWord();
  }

  function drawOrbit(p, radius, angle, opacity) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.globalAlpha *= opacity;
    ctx.strokeStyle = p.solid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const ticks = 120;
    for (let i = 0; i < ticks; i++) {
      ctx.moveTo(radius, 0);
      ctx.lineTo(radius + (i % 5 === 0 ? 14 : 4), 0);
      ctx.rotate(2 * Math.PI / ticks);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 1. Counter-rotating dials
  function drawArcsScene(p, localT) {
    var span = Math.max(W, H);
    ctx.save();
    for (var i = 0; i < 3; i += 1) {
      var rp = easeOutExpo(clamp01((localT - i * 0.08) / 0.6));
      if (rp <= 0) continue;
      var radius = span * (0.24 + i * 0.19) * rp;
      var startAng = -Math.PI * 0.65 + i * 1.05 + localT * (i % 2 ? -0.07 : 0.09);
      var sweep = Math.PI * (1.2 + i * 0.15) * rp;
      ctx.strokeStyle = i === 0 ? p.strokeMid : p.strokeDim;
      ctx.lineWidth = i === 0 ? 3 : 2;
      ctx.beginPath();
      const tip = startAng + sweep;
      ctx.arc(cx, cy, radius, startAng, tip);
      ctx.stroke();
      drawOrbit(p, radius + 8, -startAng, rp * 0.42);
      ctx.fillStyle = p.solid;
      ctx.beginPath();
      ctx.arc(cx + radius * Math.cos(tip), cy + radius * Math.sin(tip), 5 * rp, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Real-app tangent circle-pack treemap UTXO bubbles — stagger pop & hold
  function drawBubblesScene(p, localT) {
    var packSize = Math.min(W * 0.96, H * 1.06);
    var centerY = cy + H * 0.04;
    ctx.save();
    for (var i = 0; i < PACKED_BUBBLES.length; i += 1) {
      var b = PACKED_BUBBLES[i];
      var appear = clamp01((localT - b.delay) / 0.24);
      if (appear <= 0) continue;
      var pop = easeOutBack(appear);
      var bx = cx + b.nx * packSize;
      var by = centerY + b.ny * packSize;
      var br = Math.max(4, (b.nr * packSize - 3) * pop);

      ctx.fillStyle = b.sel ? p.bubbleWhite : p.bubbleGrey;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Full-bleed solid balance history curve — draw once & hold
  function drawHistoryScene(p, localT) {
    var drawP = clamp01(localT / 1.42);
    var topY = H * 0.24;
    var botY = H * 0.95;
    var chartH = botY - topY;

    ctx.save();
    var totalSegs = HISTORY_PTS.length - 1;
    var exactIdx = drawP * totalSegs;
    var lastIdx = Math.floor(exactIdx);
    var frac = exactIdx - lastIdx;

    function ptXY(pt) {
      return {
        x: pt.x * W,
        y: botY - pt.btc * chartH
      };
    }

    var head = ptXY(HISTORY_PTS[0]);
    ctx.beginPath();
    ctx.moveTo(head.x, botY);
    ctx.lineTo(head.x, head.y);
    for (var j = 1; j <= lastIdx; j += 1) {
      var prev = ptXY(HISTORY_PTS[j - 1]);
      var cur = ptXY(HISTORY_PTS[j]);
      ctx.lineTo(cur.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      head = cur;
    }
    if (lastIdx < totalSegs) {
      var a = ptXY(HISTORY_PTS[lastIdx]);
      var b = ptXY(HISTORY_PTS[lastIdx + 1]);
      var hx = a.x + (b.x - a.x) * frac;
      var hy = frac > 0.85 ? a.y + (b.y - a.y) * ((frac - 0.85) / 0.15) : a.y;
      ctx.lineTo(hx, a.y);
      ctx.lineTo(hx, hy);
      head = { x: hx, y: hy };
    }

    ctx.lineTo(head.x, botY);
    ctx.closePath();
    ctx.fillStyle = p.fillSoft;
    ctx.fill();

    ctx.beginPath();
    var p0 = ptXY(HISTORY_PTS[0]);
    ctx.moveTo(p0.x, p0.y);
    for (var k = 1; k <= lastIdx; k += 1) {
      var pkPrev = ptXY(HISTORY_PTS[k - 1]);
      var pk = ptXY(HISTORY_PTS[k]);
      ctx.lineTo(pk.x, pkPrev.y);
      ctx.lineTo(pk.x, pk.y);
    }
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = p.solid;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = p.strokeDim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(head.x, 0);
    ctx.lineTo(head.x, H);
    ctx.stroke();

    ctx.fillStyle = p.solid;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Decoded raw-tx byte segments — stagger reveal row by row & hold calmly
  function drawDecodedScene(p, localT) {
    var rows = [
      { y: 0.30, segs: [0.08, 0.05, 0.36, 0.18, 0.24, 0.09], lit: 0 },
      { y: 0.44, segs: [0.22, 0.30, 0.14, 0.20, 0.14], lit: 1 },
      { y: 0.58, segs: [0.12, 0.18, 0.42, 0.16, 0.12], lit: -1 },
      { y: 0.72, segs: [0.28, 0.12, 0.24, 0.22, 0.14], lit: 3 },
      { y: 0.86, segs: [0.16, 0.34, 0.18, 0.24, 0.08], lit: -1 }
    ];
    var barH = Math.max(26, H * 0.075);
    var gap = 10;

    ctx.save();
    rows.forEach(function (row, rIdx) {
      var x = 0;
      var y = row.y * H - barH * 0.5;
      row.segs.forEach(function (wFrac, sIdx) {
        var delay = rIdx * 0.07 + sIdx * 0.035;
        var appear = easeOutExpo(clamp01((localT - delay) / 0.34));
        var segW = Math.max(8, wFrac * W - gap);
        if (appear > 0) {
          ctx.fillStyle = sIdx === row.lit ? p.solid : sIdx % 2 === 0 ? p.fillMid : p.fillSoft;
          ctx.fillRect(x, y, segW * appear, barH);
        }
        x += segW + gap;
      });
    });
    ctx.restore();
  }

  // 5. Real-app Sankey diagram — sweep reveal & hold
  function drawTxRibbon(x0, y0, h0, x1, y1, h1, fill) {
    var mx = (x0 + x1) * 0.5;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
    ctx.lineTo(x1, y1 + h1);
    ctx.bezierCurveTo(mx, y1 + h1, mx, y0 + h0, x0, y0 + h0);
    ctx.closePath();
    ctx.fill();
  }

  function drawSankeyScene(p, localT) {
    var revealP = easeOutExpo(clamp01(localT / 0.72));
    var bandH = Math.min(H * 0.44, 340);
    var blockW = Math.max(84, Math.min(W * 0.12, 160));
    var blockX = cx - blockW * 0.5;
    var blockY = cy - bandH * 0.5 + H * 0.03;
    var leftX = 0;
    var rightX = W;

    var inWeights = [0.12, 0.34, 0.14, 0.26, 0.14];
    var outWeights = [0.28, 0.54, 0.12, 0.06];

    function stackSlots(weights, totalH, startY) {
      var y = startY;
      return weights.map(function (w) {
        var h = w * totalH;
        var slot = { y: y, h: h };
        y += h;
        return slot;
      });
    }

    function fanMids(count, spreadH, centerY) {
      var mids = [];
      var top = centerY - spreadH * 0.5;
      for (var i = 0; i < count; i += 1) {
        var u = count > 1 ? i / (count - 1) : 0.5;
        mids.push(top + u * spreadH);
      }
      return mids;
    }

    var inSlots = stackSlots(inWeights, bandH, blockY);
    var outSlots = stackSlots(outWeights, bandH, blockY);
    var spreadH = H * 0.64;
    var centerY = cy + H * 0.04;
    var inMids = fanMids(inSlots.length, spreadH, centerY);
    var outMids = fanMids(outSlots.length, spreadH, centerY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W * revealP, H);
    ctx.clip();

    var inGrad = ctx.createLinearGradient(leftX, 0, blockX, 0);
    inGrad.addColorStop(0, p.sankeyFar);
    inGrad.addColorStop(1, p.sankeyMid);
    for (var i = 0; i < inSlots.length; i += 1) {
      var islot = inSlots[i];
      drawTxRibbon(leftX, inMids[i] - islot.h * 0.5, islot.h, blockX, islot.y, islot.h, inGrad);
    }

    var outFadeGrad = ctx.createLinearGradient(blockX + blockW, 0, rightX, 0);
    outFadeGrad.addColorStop(0, p.solid);
    outFadeGrad.addColorStop(0.32, p.solid);
    outFadeGrad.addColorStop(1, p.sankeyFar);
    for (var j = 0; j < outSlots.length; j += 1) {
      var oslot = outSlots[j];
      var fill = j === 1 ? p.solid : outFadeGrad;
      drawTxRibbon(blockX + blockW, oslot.y, oslot.h, rightX, outMids[j] - oslot.h * 0.5, oslot.h, fill);
    }

    var blockGrad = ctx.createLinearGradient(blockX, 0, blockX + blockW, 0);
    blockGrad.addColorStop(0, p.sankeyMid);
    blockGrad.addColorStop(1, p.solid);
    ctx.fillStyle = blockGrad;
    ctx.fillRect(blockX, blockY, blockW, bandH);

    ctx.fillStyle = p.sankeyStrip;
    ctx.fillRect(blockX + blockW / 6, blockY, blockW / 1.5, bandH * 0.62);
    ctx.restore();
  }

  // 6. Multisig 2-of-3 quorum — stagger reveal & hold
  function drawMultisigScene(p, localT) {
    var ringP = easeOutExpo(clamp01(localT / 0.45));
    var r = Math.max(W, H) * 0.36 * (0.9 + 0.1 * ringP);
    var rot = -Math.PI / 2;
    ctx.save();

    ctx.strokeStyle = p.strokeDim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringP);
    ctx.stroke();

    var nodes = [];
    for (var i = 0; i < 3; i += 1) {
      var ang = rot + (i * Math.PI * 2) / 3;
      nodes.push({
        x: cx + Math.cos(ang) * r,
        y: cy + Math.sin(ang) * r,
        signed: i < 2 && localT > 0.24 + i * 0.22
      });
    }

    if (localT > 0.1) {
      ctx.strokeStyle = p.strokeMid;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nodes[0].x, nodes[0].y);
      ctx.lineTo(nodes[1].x, nodes[1].y);
      ctx.lineTo(nodes[2].x, nodes[2].y);
      ctx.closePath();
      ctx.stroke();
    }

    nodes.forEach(function (n, idx) {
      var nodePop = easeOutBack(clamp01((localT - idx * 0.08) / 0.28));
      if (nodePop <= 0) return;

      if (n.signed) {
        var bp = easeOutExpo(clamp01((localT - (0.24 + idx * 0.22)) / 0.32));
        ctx.strokeStyle = p.solid;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(n.x, n.y);
        ctx.lineTo(n.x + (cx - n.x) * bp, n.y + (cy - n.y) * bp);
        ctx.stroke();
      }

      ctx.fillStyle = p.bg;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 34 * nodePop, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = n.signed ? p.solid : p.strokeMid;
      ctx.lineWidth = n.signed ? 3 : 2;
      ctx.stroke();

      if (n.signed) {
        ctx.fillStyle = p.solid;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }

  // 7. Air-gapped real 21x21 QR code — minimal, no scan line, stagger each square in & hold steady
  function drawQrScene(p, localT) {
    var n = QR_ROWS.length;
    var size = Math.min(W * 0.86, H * 0.82);
    var cell = size / n;
    var ox = cx - size * 0.5;
    var oy = cy - size * 0.5 + H * 0.06;

    ctx.save();
    ctx.fillStyle = p.bubbleGrey;
    for (var i = 0; i < QR_CELLS.length; i += 1) {
      var m = QR_CELLS[i];
      var appear = clamp01((localT - m.delay) / 0.18);
      if (appear <= 0) continue;
      var s = easeOutExpo(appear);
      var drawSize = Math.ceil(cell * s) + 0.5;
      var x = ox + m.c * cell + (cell - drawSize) * 0.5;
      var y = oy + m.r * cell + (cell - drawSize) * 0.5;
      ctx.fillRect(x, y, drawSize, drawSize);
    }
    ctx.restore();
  }

  // 8. Refined Explorer Archimedean difficulty spiral — wind out & hold calmly
  function drawSpiralScene(p, localT) {
    var count = Math.floor(easeOutExpo(clamp01(localT / 0.95)) * SPIRAL_PTS.length);
    var scaleR = Math.min(W, H) * 0.47;
    var centerY = cy + H * 0.04;
    var sq = Math.max(4.5, Math.min(9, scaleR * 0.017));

    ctx.save();
    ctx.strokeStyle = p.strokeDim;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(cx, centerY, scaleR * 0.94, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(cx, centerY);
    for (var i = 0; i < count; i += 1) {
      var pt = SPIRAL_PTS[i];
      var x = pt.nx * scaleR;
      var y = pt.ny * scaleR;
      var isTip = i >= count - 3;
      ctx.fillStyle = isTip ? p.solid : i > SPIRAL_PTS.length * 0.65 ? p.bubbleGrey : p.strokeMid;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(pt.rot);
      ctx.fillRect(-sq * 0.5, -sq * 0.5, sq, sq);
      ctx.restore();
    }
    ctx.restore();
  }

  // 9. Ark VTXO branching binary covenant tree — stagger level by level & hold
  function drawVtxoTreeScene(p, localT) {
    var levels = 4;
    var topY = H * 0.25;
    var botY = H * 0.92;
    var levelH = (botY - topY) / levels;
    var grow = easeOutExpo(clamp01(localT / 0.85));

    ctx.save();
    for (var lv = 0; lv < levels; lv += 1) {
      var nodesInLevel = Math.pow(2, lv);
      var lvProg = clamp01(grow * levels - lv);
      if (lvProg <= 0) continue;
      var y0 = topY + lv * levelH;
      var y1 = y0 + levelH * lvProg;
      for (var i = 0; i < nodesInLevel; i += 1) {
        var x0 = ((i + 0.5) / nodesInLevel) * W;
        var leftX = ((i * 2 + 0.5) / (nodesInLevel * 2)) * W;
        var rightX = ((i * 2 + 1.5) / (nodesInLevel * 2)) * W;
        var curLX = x0 + (leftX - x0) * lvProg;
        var curRX = x0 + (rightX - x0) * lvProg;

        ctx.strokeStyle = lv === levels - 1 ? p.strokeMid : p.strokeDim;
        ctx.lineWidth = Math.max(1.5, 4 - lv * 0.6);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(curLX, y1);
        ctx.moveTo(x0, y0);
        ctx.lineTo(curRX, y1);
        ctx.stroke();

        ctx.fillStyle = lv === 0 ? p.solid : p.strokeMid;
        ctx.beginPath();
        ctx.arc(x0, y0, Math.max(4, 10 - lv * 1.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (grow > 0.82) {
      var leaves = Math.pow(2, levels);
      for (var k = 0; k < leaves; k += 1) {
        var lx = ((k + 0.5) / leaves) * W;
        ctx.fillStyle = k % 3 === 0 ? p.solid : p.bubbleGrey;
        ctx.beginPath();
        ctx.arc(lx, botY, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 10. Lightning / eCash payment channels — stagger mesh & trace route once & hold
  function drawChannelsScene(p, localT) {
    var nodes = [
      { x: 0.08, y: 0.36 },
      { x: 0.24, y: 0.70 },
      { x: 0.36, y: 0.32 },
      { x: 0.50, y: 0.54 },
      { x: 0.64, y: 0.76 },
      { x: 0.76, y: 0.34 },
      { x: 0.92, y: 0.62 }
    ];
    var edges = [
      [0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6], [1, 4], [2, 5]
    ];
    var activeRoute = [0, 2, 3, 5, 6];
    var routeP = clamp01((localT - 0.12) / 1.28);

    ctx.save();
    ctx.strokeStyle = p.strokeDim;
    ctx.lineWidth = 2;
    edges.forEach(function (e, idx) {
      var ep = easeOutExpo(clamp01((localT - idx * 0.025) / 0.25));
      if (ep <= 0) return;
      var a = nodes[e[0]];
      var b = nodes[e[1]];
      var ax = a.x * W;
      var ay = a.y * H;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + (b.x * W - ax) * ep, ay + (b.y * H - ay) * ep);
      ctx.stroke();
    });

    var totalHops = activeRoute.length - 1;
    var hopPos = routeP * totalHops;
    ctx.strokeStyle = p.solid;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (var i = 0; i < totalHops; i += 1) {
      var a = nodes[activeRoute[i]];
      var b = nodes[activeRoute[i + 1]];
      var segP = clamp01(hopPos - i);
      if (segP <= 0) break;
      var ax = a.x * W;
      var ay = a.y * H;
      ctx.moveTo(ax, ay);
      const x = ax + (b.x * W - ax) * segP;
      const y = ay + (b.y * H - ay) * segP;
      ctx.lineTo(x, y);
      if (segP < 1) {
        ctx.save();
        ctx.fillStyle = p.solid;
        ctx.shadowColor = p.solid;
        ctx.shadowBlur = 18;
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.restore();
      }
    }
    ctx.stroke();

    nodes.forEach(function (n, idx) {
      var np = easeOutBack(clamp01((localT - idx * 0.03) / 0.22));
      if (np <= 0) return;
      var onRoute = activeRoute.indexOf(idx) !== -1;
      ctx.fillStyle = onRoute ? p.solid : p.strokeMid;
      ctx.beginPath();
      ctx.arc(n.x * W, n.y * H, (onRoute ? 10 : 6) * np, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  // 11. Nostr relay broadcast rings
  function drawRelaysScene(p, localT) {
    var relays = [
      { x: 0.14, y: 0.38 },
      { x: 0.86, y: 0.38 },
      { x: 0.18, y: 0.78 },
      { x: 0.82, y: 0.78 }
    ];
    var maxR = Math.max(W, H) * 0.28;

    ctx.save();
    relays.forEach(function (r, idx) {
      var rx = r.x * W;
      var ry = r.y * H;
      var baseDelay = idx * 0.09;
      var dotP = easeOutBack(clamp01((localT - baseDelay) / 0.22));
      if (dotP <= 0) return;

      for (var w = 0; w < 5; w += 1) {
        var wp = clamp01((localT - baseDelay - w * 0.26) / 1.25);
        if (wp <= 0 || wp >= 1) continue;
        var rad = 10 + wp * maxR;
        ctx.save();
        ctx.globalAlpha *= 0.6 * (1 - wp) ** 2;
        ctx.strokeStyle = p.solid;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = p.solid;
      ctx.beginPath();
      ctx.arc(rx, ry, 8 * dotP, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  // 12. Modular dashboard meters
  function drawBentoScene(p, localT) {
    var pad = Math.min(W, H) * 0.03;
    var topY = H * 0.24;
    var areaW = W - pad * 2;
    var areaH = H - topY - pad;
    var gap = 14;
    var tiles = [
      { x: 0.00, y: 0.00, w: 0.28, h: 0.46, lit: true },
      { x: 0.00, y: 0.46, w: 0.28, h: 0.54, lit: false },
      { x: 0.28, y: 0.00, w: 0.44, h: 1.00, lit: false },
      { x: 0.72, y: 0.00, w: 0.28, h: 0.60, lit: false },
      { x: 0.72, y: 0.60, w: 0.28, h: 0.40, lit: true }
    ];

    ctx.save();
    tiles.forEach(function (tile, idx) {
      const appear = easeInOutCubic(clamp01((localT - idx * 0.035) / 0.55));
      if (appear <= 0) return;
      var tx = pad + tile.x * areaW + gap * 0.5;
      var ty = topY + tile.y * areaH + gap * 0.5;
      var tw = tile.w * areaW - gap;
      var th = tile.h * areaH - gap;
      ctx.save();
      ctx.globalAlpha *= appear;
      roundedRectPath(tx, ty, tw, th, 20);
      ctx.fillStyle = tile.lit ? p.fillMid : p.fillSoft;
      ctx.fill();
      ctx.strokeStyle = tile.lit ? p.strokeMid : p.strokeDim;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (tile.lit) {
        const step = tw * 0.8 / HISTORY_PTS.length;
        ctx.fillStyle = p.strokeMid;
        HISTORY_PTS.forEach((point, column) => {
          const height = th * (0.14 + 0.46 * point.btc);
          ctx.fillRect(tx + tw * 0.1 + column * step, ty + th * 0.86, step * 0.65, -height);
        });
      }
      ctx.restore();
    });
    ctx.restore();
  }

  // 13. Finale convergence — stagger rings & wave settle cleanly
  function drawFinaleScene(p, localT) {
    var prog = easeOutExpo(clamp01(localT / 0.9));
    var span = Math.max(W, H);
    ctx.save();

    const envelope = prog * (1 - easeInOutCubic(clamp01((localT - 0.9) / 0.7)));
    const strands = 21;
    for (let line = 0; line < strands; line++) {
      const offset = (line - 10) / 10;
      ctx.beginPath();
      for (let x = 0; x <= W + 6; x += 6) {
        const phase = (x - cx) / W * 9 - localT * 4;
        const wave = Math.sin(phase + offset) + offset * Math.cos(phase * 1.6);
        ctx.lineTo(x, cy + wave * H * 0.14 * envelope);
      }
      ctx.strokeStyle = line === 10 ? p.solid : p.strokeMid;
      ctx.lineWidth = line === 10 ? 2 : 1;
      ctx.stroke();
    }
    drawOrbit(p, span * (0.43 - prog * 0.09), 0, envelope * 0.65);

    for (var i = 0; i < 3; i += 1) {
      var rp = easeOutExpo(clamp01((localT - i * 0.09) / 0.65));
      if (rp <= 0) continue;
      var r = span * (0.52 - i * 0.12) * (1.18 - 0.18 * rp);
      ctx.strokeStyle = i === 0 ? p.solid : p.strokeDim;
      ctx.lineWidth = i === 0 ? 2.5 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(80, r), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const visuals = {
    arcs: drawArcsScene, bubbles: drawBubblesScene, history: drawHistoryScene,
    decoded: drawDecodedScene, sankey: drawSankeyScene, multisig: drawMultisigScene,
    qr: drawQrScene, spiral: drawSpiralScene, vtxoTree: drawVtxoTreeScene,
    channels: drawChannelsScene, relays: drawRelaysScene, bento: drawBentoScene,
    finale: drawFinaleScene
  };

  function drawLayer(scene, p, elapsed, opacity) {
    const time = elapsed - scene.start;
    const progress = clamp01(time / (scene.end - scene.start));
    const push = scene.visual === 'bento' ? 1 : 1 + 0.04 * progress + 0.06 * (1 - opacity) ** 2;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(cx, cy);
    ctx.scale(push, push);
    if (scene.visual === 'spiral') ctx.rotate(time * 0.06);
    ctx.translate(-cx, -cy);
    visuals[scene.visual](p, time);
    ctx.restore();
  }

  function renderFrame(now) {
    if (!playing) return;
    var elapsed = Math.max(0, (now - startTime) / 1000);
    if (elapsed >= DURATION) {
      stopReel();
      return;
    }

    try {
      if (settlingToTop) resize();
      var p = palette();

      var sceneIdx = SCENES.length - 1;
      for (var i = 0; i < SCENES.length; i += 1) {
        if (elapsed >= SCENES[i].start && elapsed < SCENES[i].end) {
          sceneIdx = i;
          break;
        }
      }
      var scene = SCENES[sceneIdx];
      var localT = elapsed - scene.start;

      if (sceneIdx !== lastSceneIdx) {
        lastSceneIdx = sceneIdx;
        firedSecondScreen = false;
        setWord(scene.word);
        switchPhoneScreen(scene.screen, scene.scroll);
        pulsePhone();
      }

      if (scene.secondScreen && !firedSecondScreen && elapsed >= scene.secondScreenAt) {
        firedSecondScreen = true;
        switchPhoneScreen(scene.secondScreen, scene.secondScroll);
        pulsePhone();
      }

      var pct = clamp01(elapsed / DURATION);
      if (progressBar) progressBar.style.transform = 'scaleX(' + pct.toFixed(4) + ')';
      if (btnClock) btnClock.textContent = fmtTimecode(DURATION - elapsed);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);
      if (reducedMotion.matches) {
        const stillTime = scene.visual === 'finale' ? 0.9 : scene.end - scene.start;
        visuals[scene.visual](p, stillTime);
      } else {
        const blend = easeInOutCubic(clamp01(localT / 0.32));
        if (sceneIdx > 0 && blend < 1) {
          drawLayer(SCENES[sceneIdx - 1], p, elapsed, 1 - blend);
        }
        drawLayer(scene, p, elapsed, blend);
      }

      ctx.restore();
    } finally {
      if (playing) rafId = requestAnimationFrame(renderFrame);
    }
  }

  function startReel() {
    if (playing) return;
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = 0;
    }
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
    }

    hero.classList.remove('is-intro');
    window.dispatchEvent(new CustomEvent('satsigner:reel-start'));
    if (window.satSignerHero && window.satSignerHero.revealApp) {
      window.satSignerHero.revealApp();
    }

    playing = true;
    startTime = performance.now();
    lastSceneIdx = -1;
    firedSecondScreen = false;

    var currentY = getScrollY();
    if (currentY > 0) {
      settlingToTop = true;
      lastScrollY = currentY;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      settleTimer = setTimeout(function () {
        settleTimer = 0;
        if (!playing) return;
        if (getScrollY() > 2) window.scrollTo(0, 0);
        settlingToTop = false;
        lastScrollY = 0;
      }, 700);
    } else {
      settlingToTop = false;
      lastScrollY = 0;
    }

    resize();
    root.classList.add('is-reel-playing');
    hero.classList.add('is-reel');
    btn.classList.add('is-playing');
    btn.setAttribute('aria-pressed', 'true');
    btn.setAttribute('aria-label', 'Stop dynamic app demo');
    if (btnLabel) btnLabel.textContent = 'Stop';
    if (progressBar) progressBar.style.transform = 'scaleX(0)';

    rafId = requestAnimationFrame(renderFrame);
  }

  function stopReel() {
    if (!playing) return;
    playing = false;
    screenRequest += 1;
    settlingToTop = false;
    touchStartY = null;
    cancelAnimationFrame(rafId);
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
    }

    root.classList.remove('is-reel-playing');
    hero.classList.remove('is-reel');
    btn.classList.remove('is-playing');
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', 'Play 21-second dynamic app demo');
    if (btnLabel) btnLabel.textContent = 'Play';
    if (btnClock) btnClock.textContent = '00:21';
    phoneBeat?.cancel();

    clearTimer = setTimeout(function () {
      clearTimer = 0;
      if (!playing) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }, 620);
  }

  btn.addEventListener('click', function () {
    if (playing) stopReel();
    else startReel();
  });

  // Fade out and disable animation if user starts scrolling down
  window.addEventListener('wheel', function (event) {
    if (!playing) return;
    if (event.deltaY > 4) stopReel();
  }, { passive: true });

  window.addEventListener('touchstart', function (event) {
    if (!playing || !event.touches || !event.touches.length) return;
    touchStartY = event.touches[0].clientY;
  }, { passive: true });

  window.addEventListener('touchmove', function (event) {
    if (!playing || touchStartY === null || !event.touches || !event.touches.length) return;
    if (touchStartY - event.touches[0].clientY > 12) stopReel();
  }, { passive: true });

  window.addEventListener('scroll', function () {
    if (!playing) return;
    var y = getScrollY();
    if (settlingToTop) {
      if (y <= 2) {
        settlingToTop = false;
        lastScrollY = 0;
      } else if (y > lastScrollY + 4) {
        stopReel();
      } else {
        lastScrollY = y;
      }
      return;
    }
    if (y > 8) stopReel();
  }, { passive: true });

  hero.addEventListener('click', function (event) {
    if (!playing) return;
    if (mark && mark.contains(event.target)) return;
    if (btn.contains(event.target)) return;
    stopReel();
  });

  window.addEventListener('satsigner:demo-start', stopReel);
  document.addEventListener('keydown', function (event) {
    if (!playing) return;
    if (
      event.key === 'Escape' ||
      event.key === 'ArrowDown' ||
      event.key === 'PageDown' ||
      (event.key === ' ' && !btn.contains(event.target))
    ) {
      stopReel();
    }
  });

  window.satSignerReel = {
    play: startReel,
    stop: stopReel,
    isPlaying: function () { return playing; }
  };
})();
