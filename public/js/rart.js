/* Style A (retro) card skin: pixel card backs drawn on a 40x56 grid, and a pixel frame around every
   illustrated face. The illustrations and words come from the normal faces, kept sharp so they stay readable.
   Loaded only in the retro build (TT.retro). Original art. */
(function (G) {
  const TT = G.TT; if (!TT || !TT.retro || !TT.art || !TT.art.vec) return;
  const A = TT.art; const V = A.vec; const baseDraw = A.drawCard;
  const { VW, VH, PX0, PY0, PW, PH } = V;
  const INK = '#0a0620';
  const R = A.retro = A.retro || {};

  function mk(w, h) {
    if (A.canvasFactory) return A.canvasFactory(w, h);
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = hex(a); const y = hex(b); return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };

  // a rectangle with stepped (pixel) corners, s = one step
  function notch(g, x, y, w, h, s) {
    g.beginPath();
    g.moveTo(x + 2 * s, y); g.lineTo(x + w - 2 * s, y); g.lineTo(x + w - 2 * s, y + s); g.lineTo(x + w - s, y + s); g.lineTo(x + w - s, y + 2 * s); g.lineTo(x + w, y + 2 * s);
    g.lineTo(x + w, y + h - 2 * s); g.lineTo(x + w - s, y + h - 2 * s); g.lineTo(x + w - s, y + h - s); g.lineTo(x + w - 2 * s, y + h - s); g.lineTo(x + w - 2 * s, y + h);
    g.lineTo(x + 2 * s, y + h); g.lineTo(x + 2 * s, y + h - s); g.lineTo(x + s, y + h - s); g.lineTo(x + s, y + h - 2 * s); g.lineTo(x, y + h - 2 * s);
    g.lineTo(x, y + 2 * s); g.lineTo(x + s, y + 2 * s); g.lineTo(x + s, y + s); g.lineTo(x + 2 * s, y + s); g.closePath();
  }

  // ---------- pixel grid helper: draw on a small canvas, then scale up without smoothing ----------
  function grid(w, h) {
    const c = mk(w, h); const g = c.getContext('2d');
    return { c, g, w, h, px(x, y, col) { if (!col) return; g.fillStyle = col; g.fillRect(x | 0, y | 0, 1, 1); }, rect(x, y, ww, hh, col) { g.fillStyle = col; g.fillRect(x | 0, y | 0, ww | 0, hh | 0); } };
  }
  function blitUp(g, src, x, y, w, h) {
    const s = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false; g.drawImage(src, x, y, w, h); g.imageSmoothingEnabled = s;
  }
  // draw a sprite given as rows of characters, each mapped to a colour (space = clear)
  function sprite(P, rows, x0, y0, pal) {
    rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const col = pal[row[x]]; if (col) P.px(x0 + x, y0 + y, col); } });
  }
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  // ---------- backs: 40 x 56 pixel art ----------
  const CAT = [
    '..o..............o..',
    '.oco............oco.',
    '.occo..........occo.',
    '.occco........occco.',
    'oacccoooooooooocccao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    'oaaaaaaaaaaaaaaaaaao',
    '.oaaaaaaaaaaaaaaaao.',
    '..oaaaaaaaaaaaaaao..',
    '...oooooooooooooo...',
  ];
  const TT5 = ['ccccc.ccccc', '..c.....c..', '..c.....c..', '..c.....c..', '..c.....c..'];
  const PAW = ['.c.c.', 'c...c', '.ccc.', '.ccc.'];
  function backPixels(key) {
    const B = A.BACKS[key] || A.BACKS.classic;
    const P = grid(40, 56); const a = B.a; const b = B.b; const c = B.c;
    const deep = mix(a, '#000000', 0.35); const line = mix(b, c, 0.28); const glint = mix(c, '#ffffff', 0.45);
    // field: dithered fade from b (top) to a (bottom), with a diamond lattice
    for (let y = 0; y < 56; y++) for (let x = 0; x < 40; x++) {
      const t = y / 55; const th = BAYER[y & 3][x & 3] / 16;
      let col = t > th + 0.15 ? a : b;
      const d1 = (x + y) % 8; const d2 = (x - y + 80) % 8;
      if (d1 === 0 || d2 === 0) col = line;
      P.px(x, y, col);
    }
    // little paw prints in some lattice cells
    for (const [x, y] of [[6, 7], [29, 7], [6, 44], [29, 44], [17, 3], [17, 48]]) sprite(P, PAW, x, y, { c: mix(b, c, 0.55) });
    // frame: ink, then a band in c with a highlight and a shadow edge
    P.rect(0, 0, 40, 1, INK); P.rect(0, 55, 40, 1, INK); P.rect(0, 0, 1, 56, INK); P.rect(39, 0, 1, 56, INK);
    P.rect(1, 1, 38, 2, c); P.rect(1, 53, 38, 2, mix(c, '#000000', 0.3)); P.rect(1, 1, 2, 54, c); P.rect(37, 1, 2, 54, mix(c, '#000000', 0.3));
    P.rect(1, 1, 38, 1, glint); P.rect(1, 1, 1, 54, glint);
    P.rect(3, 3, 34, 1, deep); P.rect(3, 3, 1, 50, deep); P.rect(3, 52, 34, 1, deep); P.rect(36, 3, 1, 50, deep);
    // stepped corners (clear)
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [39, 0], [38, 0], [39, 1], [0, 55], [1, 55], [0, 54], [39, 55], [38, 55], [39, 54]]) P.g.clearRect(x, y, 1, 1);
    // centre: a cat-eared badge with TT
    const bx = 10; const by = 18;
    for (let y = 0; y < CAT.length; y++) for (let x = 0; x < 20; x++) { const ch = CAT[y][x]; if (ch === 'a') P.px(bx + x, by + y, BAYER[y & 3][x & 3] > 9 ? deep : mix(a, '#000000', 0.2)); }
    sprite(P, CAT, bx, by, { o: INK, c: c });
    sprite(P, TT5, bx + 5, by + 6, { c: c });
    P.rect(bx + 2, by + 5, 3, 1, glint); P.px(bx + 2, by + 6, glint);
    // eyes dots under TT
    P.px(bx + 7, by + 12, c); P.px(bx + 12, by + 12, c);
    // twinkles
    for (const [x, y] of [[6, 30], [33, 26], [32, 38], [7, 16]]) { P.px(x, y, glint); P.px(x - 1, y, c); P.px(x + 1, y, c); P.px(x, y - 1, c); P.px(x, y + 1, c); }
    return P.c;
  }
  const backCache = {};
  function drawBack(g, key, w, h) {
    const k = A.BACKS[key] ? key : 'classic';
    const src = backCache[k] || (backCache[k] = backPixels(k));
    blitUp(g, src, 0, 0, w, h);
  }

  // ---------- faces: the normal illustrated face inside a pixel frame ----------
  const BCF = { bomb: '#3d3650', defuse: '#2fb36b', nope: '#7a4fe0', attack: '#e0414f', skip: '#3a6fe0', favor: '#ff5c9a', shuffle: '#22b3a6', future: '#d4a12a', cat: '#e88a3a' };
  const CCF = { r: '#e0414f', y: '#f2b632', g: '#2fb36b', b: '#3a6fe0' };
  function frameCol(game, card) {
    if (game === 'cc') return card && card.c ? CCF[card.c] : '#7a4fe0';
    if (game === 'bc') return (card && BCF[card.k]) || '#ff5c9a';
    if (game === 'ww') { const r = card && TT.ww && TT.ww.ROLES && TT.ww.ROLES[card.role]; return r && r.team === 'wolf' ? '#e0414f' : '#2ee6c5'; }
    if (card && typeof card === 'string') return /[hd]$/.test(card) ? '#e0414f' : '#4a37a8';
    return '#4a37a8';
  }
  const faceCanvas = { c: null };
  function drawFace(g, game, card, w, h) {
    const u = w / 40;
    // the normal face, drawn at this size
    const cw = Math.max(8, Math.round(w)); const ch = Math.max(8, Math.round(h));
    let off = faceCanvas.c; if (!off || off.width !== cw || off.height !== ch) { off = faceCanvas.c = mk(cw, ch); }
    const og = off.getContext('2d'); og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, cw, ch);
    if ('imageSmoothingQuality' in og) og.imageSmoothingQuality = 'high';
    baseDraw(og, game, card, true, null, cw, ch);
    const col = frameCol(game, card);
    // outer ink and the bevel band
    notch(g, 0, 0, w, h, u); g.fillStyle = INK; g.fill();
    notch(g, u, u, w - 2 * u, h - 2 * u, u * 0.7); g.fillStyle = col; g.fill();
    g.save(); notch(g, u, u, w - 2 * u, h - 2 * u, u * 0.7); g.clip();
    g.fillStyle = mix(col, '#ffffff', 0.45); g.fillRect(u, u, w - 2 * u, u * 0.6); g.fillRect(u, u, u * 0.6, h - 2 * u);
    g.fillStyle = mix(col, '#000000', 0.4); g.fillRect(u, h - 1.6 * u, w - 2 * u, u * 0.6); g.fillRect(w - 1.6 * u, u, u * 0.6, h - 2 * u);
    g.restore();
    // the illustrated panel, cropped of its own soft border
    const cut = 4; const sx = ((PX0 + cut) / VW) * cw; const sy = ((PY0 + cut) / VH) * ch;
    const sw = ((PW - 2 * cut) / VW) * cw; const sh = ((PH - 2 * cut) / VH) * ch;
    const ix = 2 * u; const iy = 2 * u; const iw = w - 4 * u; const ih = h - 4 * u;
    notch(g, ix - u * 0.4, iy - u * 0.4, iw + u * 0.8, ih + u * 0.8, u * 0.5); g.fillStyle = INK; g.fill();
    g.save(); notch(g, ix, iy, iw, ih, u * 0.5); g.clip();
    g.drawImage(off, sx, sy, sw, sh, ix, iy, iw, ih);
    if (game === 'cc' && card && card.k) {
      const M = ccMotifs(card); const k = 40 / VW; g.globalAlpha = 0.85; const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
      g.drawImage(M, (PX0 + cut) * k, (PY0 + cut) * k, (PW - 2 * cut) * k, (PH - 2 * cut) * k, ix, iy, iw, ih); g.imageSmoothingEnabled = sm; g.globalAlpha = 1;
    }
    if (typeof card === 'string' && /^[2-9TJQKA][shdc]$/.test(card)) { // standard deck: a printed pixel ribbon along the edges
      const red = /[hd]$/.test(card); g.fillStyle = red ? 'rgba(216,52,63,0.4)' : 'rgba(43,33,64,0.32)'; const d = u * 0.5; const gap = u;
      for (let x = ix + iw * 0.3; x < ix + iw * 0.7; x += gap) { g.fillRect(Math.round(x), Math.round(iy + u * 0.5), d, d); g.fillRect(Math.round(x), Math.round(iy + ih - u), d, d); }
      for (let y = iy + ih * 0.28; y < iy + ih * 0.72; y += gap) { g.fillRect(Math.round(ix + u * 0.5), Math.round(y), d, d); g.fillRect(Math.round(ix + iw - u), Math.round(y), d, d); }
    }
    // faint scanlines for the arcade feel (kept light so text stays clear)
    g.fillStyle = 'rgba(10,6,32,0.06)'; const step = Math.max(2, Math.round(u * 0.66)); for (let y = iy; y < iy + ih; y += step * 2) g.fillRect(ix, y, iw, step);
    g.restore();
  }


  // ---------- Color Clash: pixel motifs per colour, scattered where the face has no text or emblem ----------
  const MOTIF = {
    r: ['..a..', '.aa..', '.aba.', 'abbba', '.aba.'],          // flame
    y: ['a.a.a', '.bbb.', 'abbba', '.bbb.', 'a.a.a'],          // sun
    g: ['...aa', '..aba', '.aba.', 'aba..', 'a....'],          // leaf
    b: ['..a..', '.aba.', 'abbba', 'abbba', '.aaa.'],          // drop
    w: ['..a..', '.aba.', 'abbba', '.aba.', '..a..'],          // gem
  };
  const CCH = { r: '#e0414f', y: '#f2b632', g: '#2fb36b', b: '#3a6fe0', w: '#5d4a9a' };
  const WILDC = ['#ff6b6b', '#ffd23f', '#4fe08a', '#5c9dff'];
  const motifCache = {};
  function ccMotifs(card) {
    const wild = card.c == null; const key = (card.c || 'w') + (card.k === 'n' ? 'n' : 'a');
    if (motifCache[key]) return motifCache[key];
    const P = grid(40, 56); const hue = CCH[card.c || 'w'];
    const action = card.k !== 'n'; const cy = action ? 24 : 28; // emblem centre in grid px
    const free = (x, y) => {
      const dx = x + 2.5 - 20; const dy = y + 2.5 - cy; if (dx * dx + dy * dy < 18.5 * 18.5) return false;
      if (x < 14 && y < 21) return false;                    // top-left index
      if (!action && x > 24 && y > 33) return false;         // bottom-right index
      if (action && y > 38) return false;                    // label
      return x >= 2 && y >= 2 && x <= 33 && y <= 49;
    };
    let i = 0;
    for (let y = 2; y < 52; y += 6) for (let x = ((y / 6) % 2) * 3 + 2; x < 36; x += 6) {
      if (!free(x, y)) continue;
      const a = wild ? WILDC[i++ % 4] : mix(hue, '#ffffff', 0.55); const b = wild ? '#ffffff' : mix(hue, '#000000', 0.25);
      sprite(P, MOTIF[card.c || 'w'], x, y, { a, b });
    }
    // a ring of pixel rays around the emblem
    const ray = wild ? '#ffffff' : mix(hue, '#ffffff', 0.7); const R0 = action ? 13.5 : 14.5;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2; const len = k % 2 ? 2 : 3;
      for (let r = 0; r < len; r++) { const x = Math.round(20 + Math.cos(a) * (R0 + r) - 0.5); const y = Math.round(cy + Math.sin(a) * (R0 + r) - 0.5); if (action && y > 38) continue; P.px(x, y, wild ? WILDC[k % 4] : ray); }
    }
    return (motifCache[key] = P.c);
  }

  function drawCard(g, game, card, faceUp, backKey, w, h) {
    if (!faceUp || !card || card === '??' || (game === 'ww' && (!card.role || card.role === '?'))) return drawBack(g, backKey, w, h);
    return drawFace(g, game, card, w, h);
  }
  function cardTex(game, card, faceUp, backKey, pxW) {
    const w = Math.max(8, Math.round(pxW)); const h = Math.round(w * 1.4);
    const c = mk(w, h); const g = c.getContext('2d');
    if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    drawCard(g, game, card, faceUp, backKey, w, h);
    return c;
  }
  Object.assign(R, { notch, grid, blitUp, sprite, mix, drawBack, drawFace, INK, BAYER, base: baseDraw });
  A.drawCard = drawCard; A.cardTex = cardTex;
})(typeof window !== 'undefined' ? window : globalThis);
