/* TableTogether original pixel art: a tiny pixel toolkit, card faces, card backs, cats and avatars.
   Pixel layers are plain arrays (DOM free) so they can be checked headlessly; toCanvas() is browser only. */
(function (G) {
  const TT = G.TT;
  const INK = '#1a1423'; const CREAM = '#f4ead2'; const CREAM2 = '#d9c8a2'; const SHADOW = 'rgba(0,0,0,0.0)';
  const SUIT = {
    r: { base: '#e0464e', dark: '#a52a3a', light: '#ff7f73', name: 'Đỏ' },
    y: { base: '#f2b632', dark: '#c27c19', light: '#ffe07a', name: 'Vàng' },
    g: { base: '#36a96a', dark: '#1f7048', light: '#6fdc8f', name: 'Lục' },
    b: { base: '#3a78ee', dark: '#2447a8', light: '#7fb0ff', name: 'Lam' },
  };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const dither = (x, y, level) => level * 16 > BAYER[(y & 3) * 4 + (x & 3)];

  class PX {
    constructor(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); }
    set(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
    get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : null; }
    rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); return this; }
    ell(cx, cy, rx, ry, c) {
      for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const dx = (x + 0.5 - cx) / rx; const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, c);
      }
      return this;
    }
    ring(cx, cy, rx, ry, c, t) {
      t = t || 1;
      for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const dx = (x + 0.5 - cx) / rx; const dy = (y + 0.5 - cy) / ry; const d = dx * dx + dy * dy;
        const dxi = (x + 0.5 - cx) / (rx - t); const dyi = (y + 0.5 - cy) / (ry - t);
        if (d <= 1 && dxi * dxi + dyi * dyi > 1) this.set(x, y, c);
      }
      return this;
    }
    line(x0, y0, x1, y1, c) {
      x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
      const dx = Math.abs(x1 - x0); const dy = -Math.abs(y1 - y0); const sx = x0 < x1 ? 1 : -1; const sy = y0 < y1 ? 1 : -1; let e = dx + dy;
      for (let g = 0; g < 400; g++) { this.set(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
      return this;
    }
    poly(pts, c) {
      let minY = 1e9; let maxY = -1e9; let minX = 1e9; let maxX = -1e9;
      for (const [x, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
      for (let y = Math.floor(minY); y <= maxY; y++) for (let x = Math.floor(minX); x <= maxX; x++) {
        const px = x + 0.5; const py = y + 0.5; let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
          if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) this.set(x, y, c);
      }
      return this;
    }
    outline(c, diag) {
      const add = [];
      for (let y = -1; y <= this.h; y++) for (let x = -1; x <= this.w; x++) {
        if (this.get(x, y)) continue;
        const n = this.get(x + 1, y) || this.get(x - 1, y) || this.get(x, y + 1) || this.get(x, y - 1) ||
          (diag && (this.get(x + 1, y + 1) || this.get(x - 1, y - 1) || this.get(x + 1, y - 1) || this.get(x - 1, y + 1)));
        if (n) add.push([x, y]);
      }
      for (const [x, y] of add) this.set(x, y, c);
      return this;
    }
    blit(o, ox, oy, flipX) {
      for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const c = o.d[y * o.w + x]; if (c) this.set(ox + (flipX ? o.w - 1 - x : x), oy + y, c); }
      return this;
    }
    // recolor every pixel matching predicate
    map(fn) { for (let i = 0; i < this.d.length; i++) if (this.d[i]) this.d[i] = fn(this.d[i], i % this.w, (i / this.w) | 0); return this; }
    clone() { const p = new PX(this.w, this.h); p.d = this.d.slice(); return p; }
    toCanvas(k) {
      const cv = document.createElement('canvas'); cv.width = this.w * k; cv.height = this.h * k;
      const g = cv.getContext('2d');
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = this.d[y * this.w + x]; if (c) { g.fillStyle = c; g.fillRect(x * k, y * k, k, k); } }
      return cv;
    }
  }

  // 5x7 bitmap glyphs
  const FONT = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'], '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'], '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  };
  function glyph(px, ch, x, y, c, s) {
    s = s || 1; const g = FONT[ch]; if (!g) return 0;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (g[j][i] === '1') px.rect(x + i * s, y + j * s, s, s, c);
    return 6 * s;
  }
  function text(px, str, x, y, c, s) { let cx = x; for (const ch of String(str)) cx += glyph(px, ch, cx, y, c, s); return cx - x; }
  const textW = (str, s) => String(str).length * 6 * (s || 1) - (s || 1);

  // rounded card silhouette
  function cardBase(w, h, frame, inner) {
    const px = new PX(w, h);
    px.rect(1, 0, w - 2, h, INK); px.rect(0, 1, w, h - 2, INK);
    px.set(0, 0, null); px.set(w - 1, 0, null); px.set(0, h - 1, null); px.set(w - 1, h - 1, null);
    px.rect(1, 2, w - 2, h - 4, frame); px.rect(2, 1, w - 4, h - 2, frame);
    if (inner) { px.rect(2, 2, w - 4, h - 4, inner); }
    return px;
  }
  const W = 40; const H = 56; const HDR = 11; const PLATE = 33; // Boom Cats header rows, first row of the text plate

  // ---------- Color Clash ----------
  function suitShape(px, suit, cx, cy, r, fill) {
    if (suit === 'r') px.poly([[cx, cy - r - 2], [cx + r + 1, cy], [cx, cy + r + 2], [cx - r - 1, cy]], fill);
    else if (suit === 'y') px.ell(cx, cy, r + 0.6, r + 0.6, fill);
    else if (suit === 'g') px.poly([[cx, cy - r - 4], [cx + r + 3, cy + r + 1], [cx - r - 3, cy + r + 1]], fill);
    else if (suit === 'b') px.poly([[cx - r * 0.55, cy - r - 0.5], [cx + r * 0.55, cy - r - 0.5], [cx + r + 0.6, cy], [cx + r * 0.55, cy + r + 0.5], [cx - r * 0.55, cy + r + 0.5], [cx - r - 0.6, cy]], fill);
    else px.ell(cx, cy, r + 0.6, r + 0.6, fill);
  }
  function iconSkip(px, cx, cy, c, s) { // ring with a bar
    px.ring(cx, cy, 6 * s, 6 * s, c, 2 * s);
    for (let i = -4 * s; i <= 4 * s; i++) { px.rect(cx + i - s, cy - i - s, 2 * s, 2 * s, c); }
  }
  function iconRev(px, cx, cy, c, s) {
    // two hooked arrows
    for (let i = -4; i <= 3; i++) px.rect(cx + i * s, cy - 3 * s, s, 2 * s, c);
    px.poly([[cx + 3 * s, cy - 6 * s], [cx + 7 * s, cy - 2 * s], [cx + 3 * s, cy + 2 * s]], c);
    for (let i = -3; i <= 4; i++) px.rect(cx + i * s, cy + 2 * s, s, 2 * s, c);
    px.poly([[cx - 3 * s, cy - 0 * s], [cx - 7 * s, cy + 3 * s], [cx - 3 * s, cy + 7 * s]], c);
  }
  function miniCard(px, x, y, fill, ink) { px.rect(x, y, 6, 8, ink); px.rect(x + 1, y + 1, 4, 6, fill); }
  function pinwheel(px, cx, cy, r) {
    const cols = [SUIT.r.base, SUIT.y.base, SUIT.g.base, SUIT.b.base];
    for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
      if ((x + 0.5) * (x + 0.5) + (y + 0.5) * (y + 0.5) > r * r) continue;
      const q = (y < 0 ? 0 : 2) + ((x < 0) !== (y < 0) ? 1 : 0);
      const a = Math.atan2(y + 0.5, x + 0.5); const sw = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 4 + ((x * x + y * y) / (r * r)) * 0.9) % 4;
      px.set(cx + x, cy + y, cols[(sw + 4) % 4] || cols[q]);
    }
  }
  function ccFace(card) {
    const wild = card.c == null;
    const S = wild ? { base: '#2a2238', dark: '#191326', light: '#4a3d63' } : SUIT[card.c];
    const px = cardBase(W, H, CREAM);
    // coloured field with dithered shading
    for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
      const t = (y - 4) / (H - 8);
      let c = S.base;
      if (dither(x, y, Math.max(0, (t - 0.55) * 2.2))) c = S.dark;
      if (y < 7 && dither(x, y, 0.5 - (y - 4) * 0.18)) c = S.light;
      px.set(x, y, c);
    }
    px.rect(4, 4, 1, H - 8, S.dark); px.rect(W - 5, 4, 1, H - 8, S.dark);
    // inner frame line
    for (let x = 3; x < W - 3; x++) { px.set(x, 3, CREAM2); px.set(x, H - 4, CREAM2); }
    for (let y = 3; y < H - 3; y++) { px.set(3, y, CREAM2); px.set(W - 4, y, CREAM2); }
    const action = card.k !== 'n';
    const cx = 20; const cy = action ? 26 : 28;
    if (!wild) {
      // emblem: suit silhouette with ink outline and a drop shadow
      const em = new PX(W, H); suitShape(em, card.c, cx, cy, 10, CREAM); em.outline(INK);
      const sh = em.clone().map(() => S.dark);
      px.blit(sh, 1, 2); px.blit(em, 0, 0);
      const ink = S.dark;
      const gy = card.c === 'g' ? 3 : 0; // the triangle is widest near its base
      if (card.k === 'n') { const s = 2; const tw = textW(card.v, s); text(px, card.v, cx - Math.floor(tw / 2), cy - 7 + gy, ink, s); }
      else if (card.k === 'skip') iconSkip(px, cx, cy + gy, ink, 1);
      else if (card.k === 'rev') iconRev(px, cx, cy + gy, ink, 1);
      else if (card.k === 'd2') { const y0 = cy - 7 + gy; glyph(px, '+', cx - 8, y0 + 3, ink, 1); text(px, '2', cx - 2, y0, ink, 2); }
    } else {
      const em = new PX(W, H); em.ell(cx, cy, 11, 11, CREAM); em.outline(INK);
      px.blit(em.clone().map(() => S.dark), 1, 2); px.blit(em, 0, 0);
      pinwheel(px, cx, cy, 9);
      if (card.k === 'w4') { const tb = new PX(W, H); text(tb, '+4', cx - 5, cy - 3, CREAM, 1); tb.outline(INK, true); px.blit(tb, 0, 0); }
      if (card.k === 'swap') {
        const tb = new PX(W, H);
        tb.rect(cx - 6, cy - 3, 9, 2, CREAM); tb.poly([[cx + 3, cy - 6], [cx + 7, cy - 2], [cx + 3, cy + 2]], CREAM);
        tb.rect(cx - 3, cy + 2, 9, 2, CREAM); tb.poly([[cx - 3, cy - 1], [cx - 7, cy + 3], [cx - 3, cy + 7]], CREAM);
        tb.outline(INK); px.blit(tb, 0, 0);
      }
    }
    // corner indices (cream on field)
    const corner = (x, y, flip) => {
      const cp = new PX(9, 10);
      if (card.k === 'n') text(cp, card.v, 1, 1, CREAM, 1);
      else if (card.k === 'skip') { cp.ring(4, 4.5, 3.6, 3.6, CREAM, 1); cp.line(2, 7, 6, 2, CREAM); }
      else if (card.k === 'rev') { cp.rect(1, 2, 5, 1, CREAM); cp.set(5, 1, CREAM); cp.set(6, 2, CREAM); cp.set(5, 3, CREAM); cp.rect(2, 6, 5, 1, CREAM); cp.set(2, 5, CREAM); cp.set(1, 6, CREAM); cp.set(2, 7, CREAM); }
      else if (card.k === 'd2') { cp.rect(0, 3, 3, 1, CREAM); cp.rect(1, 2, 1, 3, CREAM); text(cp, '2', 3, 1, CREAM, 1); }
      else if (card.k === 'w4') { cp.rect(0, 3, 3, 1, CREAM); cp.rect(1, 2, 1, 3, CREAM); text(cp, '4', 3, 1, CREAM, 1); }
      else { cp.rect(1, 1, 3, 3, SUIT.r.base); cp.rect(4, 1, 3, 3, SUIT.y.base); cp.rect(1, 4, 3, 3, SUIT.b.base); cp.rect(4, 4, 3, 3, SUIT.g.base); }
      if (flip) { const f = new PX(9, 10); for (let j = 0; j < 10; j++) for (let i = 0; i < 9; i++) f.set(8 - i, 9 - j, cp.get(i, j)); px.blit(f, x, y); } else px.blit(cp, x, y);
    };
    corner(5, 5, false);
    if (action) { px.rect(4, 42, W - 8, 9, INK); px.rect(5, 43, W - 10, 7, S.dark); } // name strip, text drawn at device resolution
    else corner(W - 14, H - 15, true);
    return px;
  }

  // ---------- card backs ----------
  const BACKS = {
    classic: { name: 'Đêm Xanh', a: '#1f2a52', b: '#2c3c70', c: '#f2b632', unlock: null },
    crimson: { name: 'Nhung Đỏ', a: '#4a1626', b: '#6b2034', c: '#f4ead2', unlock: { stat: 'wins', n: 3, label: 'Thắng 3 ván bất kỳ' } },
    forest: { name: 'Rừng Rêu', a: '#16392b', b: '#1f5240', c: '#e9c46a', unlock: { stat: 'ccWins', n: 5, label: 'Thắng 5 ván Color Clash' } },
    void: { name: 'Hư Không', a: '#1b1230', b: '#2d1d4f', c: '#b48cff', unlock: { stat: 'bcWins', n: 5, label: 'Thắng 5 ván Boom Cats' } },
    gold: { name: 'Hoàng Kim', a: '#3d2a0f', b: '#5c3f16', c: '#ffe07a', unlock: { stat: 'hardWins', n: 3, label: 'Thắng 3 ván ở độ khó Khó trở lên' } },
  };
  function cardBack(key) {
    const B = BACKS[key] || BACKS.classic;
    const px = cardBase(W, H, B.c);
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
      const d = ((x + y) >> 2) & 1; const e = ((x - y + 64) >> 2) & 1;
      px.set(x, y, d ^ e ? B.a : B.b);
    }
    // centre medallion with a pixel "TT"
    const m = new PX(W, H); m.poly([[20, 14], [33, 28], [20, 42], [7, 28]], B.a); m.outline(B.c);
    px.blit(m, 0, 0);
    const t = new PX(W, H);
    t.rect(13, 23, 6, 2, B.c); t.rect(15, 23, 2, 9, B.c); t.rect(21, 23, 6, 2, B.c); t.rect(23, 23, 2, 9, B.c);
    t.outline(INK); px.blit(t, 0, 0);
    for (const [x, y] of [[6, 6], [33, 6], [6, 49], [33, 49]]) { px.rect(x, y, 1, 1, B.c); }
    return px;
  }

  // ---------- Cats ----------
  const FUR = {
    orange: { base: '#f0a04b', dark: '#c46e2b', light: '#ffd39a' },
    black: { base: '#3b3346', dark: '#231d2b', light: '#655a78' },
    white: { base: '#f3efe6', dark: '#c9c0b0', light: '#ffffff' },
    grey: { base: '#9aa3b5', dark: '#6c7488', light: '#c6cdd9' },
    cream: { base: '#e8cf9e', dark: '#b99a63', light: '#f8e6c0' },
    pink: { base: '#f4b6c8', dark: '#d1809c', light: '#ffd9e4' },
    mint: { base: '#9fdcc2', dark: '#5fa88b', light: '#d4f5e7' },
  };
  const PINK = '#f28fa8'; const EYE = '#1a1423'; const WHITE = '#ffffff';
  function catHead(px, cx, cy, fur, o) {
    o = o || {};
    const F = FUR[fur] || FUR.orange;
    const lay = new PX(px.w, px.h);
    // ears
    lay.poly([[cx - 8, cy - 1], [cx - 7, cy - 10], [cx - 1, cy - 5]], F.base);
    lay.poly([[cx + 8, cy - 1], [cx + 7, cy - 10], [cx + 1, cy - 5]], F.base);
    lay.ell(cx, cy, 8.5, 6.8, F.base);
    lay.outline(INK);
    // inner ears
    lay.poly([[cx - 6.5, cy - 3], [cx - 6.3, cy - 8], [cx - 3, cy - 5]], PINK);
    lay.poly([[cx + 6.5, cy - 3], [cx + 6.3, cy - 8], [cx + 3, cy - 5]], PINK);
    // stripes / patches
    if (o.stripes !== false && (fur === 'orange' || fur === 'grey' || fur === 'cream')) { lay.rect(cx - 1, cy - 6, 1, 2, F.dark); lay.rect(cx + 1, cy - 6, 1, 2, F.dark); lay.rect(cx - 3, cy - 5, 1, 2, F.dark); lay.rect(cx + 3, cy - 5, 1, 2, F.dark); }
    if (o.patch) { lay.ell(cx - 4, cy - 2, 3, 2.5, '#3b3346'); lay.ell(cx + 5, cy - 3, 2.5, 2, '#f0a04b'); }
    // cheeks highlight + muzzle
    lay.ell(cx, cy + 2.5, 3.8, 2.3, F.light);
    // eyes
    const ex = 3.5; const ey = cy - 0.5;
    const eyes = o.eyes || 'open';
    for (const sgn of [-1, 1]) {
      const x = Math.round(cx + sgn * ex) - (sgn < 0 ? 1 : 0); const y = Math.round(ey);
      if (eyes === 'open') { lay.rect(x - 1, y - 1, 2, 3, EYE); lay.set(x - 1, y - 1, WHITE); }
      else if (eyes === 'wide') { lay.rect(x - 1, y - 2, 3, 4, WHITE); lay.rect(x, y - 1, 1, 2, EYE); lay.outline && 0; }
      else if (eyes === 'happy') { lay.set(x - 1, y, EYE); lay.set(x, y - 1, EYE); lay.set(x + 1, y, EYE); }
      else if (eyes === 'sleep') { lay.rect(x - 1, y, 3, 1, EYE); }
      else if (eyes === 'dizzy') { lay.set(x - 1, y - 1, EYE); lay.set(x + 1, y - 1, EYE); lay.set(x, y, EYE); lay.set(x - 1, y + 1, EYE); lay.set(x + 1, y + 1, EYE); }
      else if (eyes === 'angry') { lay.rect(x - 1, y, 2, 2, EYE); lay.set(sgn < 0 ? x - 1 : x + 1, y - 1, EYE); lay.set(x, y - 1, EYE); lay.set(sgn < 0 ? x - 2 : x + 2, y - 2, EYE); }
      else if (eyes === 'sparkle') { lay.rect(x - 1, y - 1, 3, 3, EYE); lay.set(x - 1, y - 1, WHITE); lay.set(x + 1, y + 1, '#8fd3ff'); }
      else if (eyes === 'shades') { lay.rect(x - 2, y - 1, 4, 3, EYE); lay.set(x - 1, y - 1, '#5fd3e8'); }
    }
    if (eyes === 'shades') lay.rect(Math.round(cx) - 2, Math.round(ey) - 1, 4, 1, EYE);
    // nose & mouth
    lay.set(cx - 0.5, cy + 1.5, PINK); lay.set(cx + 0.5, cy + 1.5, PINK);
    const m = o.mouth || 'w';
    if (m === 'w') { lay.set(cx - 2, cy + 3, EYE); lay.set(cx - 1, cy + 4, EYE); lay.set(cx, cy + 3, EYE); lay.set(cx + 1, cy + 4, EYE); }
    else if (m === 'o') { lay.rect(cx - 1, cy + 3, 2, 2, EYE); }
    else if (m === 'grin') { lay.rect(cx - 2, cy + 3, 4, 1, EYE); lay.rect(cx - 1, cy + 4, 2, 1, PINK); }
    else if (m === 'hiss') { lay.rect(cx - 2, cy + 3, 4, 2, EYE); lay.set(cx - 2, cy + 3, WHITE); lay.set(cx + 1, cy + 3, WHITE); }
    else if (m === 'flat') { lay.rect(cx - 1, cy + 3, 3, 1, EYE); }
    if (o.blush) { lay.set(cx - 6, cy + 2, PINK); lay.set(cx - 5, cy + 2, PINK); lay.set(cx + 5, cy + 2, PINK); lay.set(cx + 6, cy + 2, PINK); }
    // whiskers
    if (o.whiskers !== false) {
      lay.line(cx - 9, cy + 1, cx - 13, cy, INK); lay.line(cx - 9, cy + 3, cx - 13, cy + 4, INK);
      lay.line(cx + 8, cy + 1, cx + 12, cy, INK); lay.line(cx + 8, cy + 3, cx + 12, cy + 4, INK);
    }
    px.blit(lay, 0, 0);
  }
  // accessories drawn above head (cx,cy = head centre)
  function accessory(px, cx, cy, acc) {
    const L = new PX(px.w, px.h);
    switch (acc) {
      case 'party': L.poly([[cx - 4, cy - 7], [cx + 2, cy - 7], [cx - 1, cy - 17]], '#5fd3e8'); L.rect(cx - 3, cy - 10, 4, 1, '#f2b632'); L.rect(cx - 2, cy - 13, 2, 1, '#e0464e'); L.ell(cx - 1, cy - 17, 1.6, 1.6, '#f2b632'); break;
      case 'wizard': L.poly([[cx - 9, cy - 6], [cx + 9, cy - 6], [cx + 3, cy - 20]], '#4a3d9c'); L.rect(cx - 10, cy - 7, 20, 2, '#4a3d9c'); L.set(cx, cy - 12, '#ffe07a'); L.set(cx - 3, cy - 9, '#ffe07a'); L.set(cx + 3, cy - 15, '#ffe07a'); break;
      case 'ninja': L.rect(cx - 9, cy - 4, 18, 3, '#2a2238'); L.rect(cx + 8, cy - 4, 4, 2, '#2a2238'); L.rect(cx + 10, cy - 2, 3, 2, '#2a2238'); L.rect(cx - 2, cy - 4, 3, 2, '#c0c7d6'); break;
      case 'helmet': L.ring(cx, cy, 11, 10, '#cfe7ff', 1); L.rect(cx - 6, cy + 8, 12, 2, '#9aa3b5'); L.set(cx - 7, cy - 6, WHITE); L.set(cx - 6, cy - 7, WHITE); break;
      case 'melon': L.ell(cx, cy - 6, 9.5, 5, '#36a96a'); L.ell(cx, cy - 5, 8.5, 3.5, '#e0464e'); L.rect(cx - 9, cy - 4, 19, 2, '#36a96a'); L.set(cx - 3, cy - 6, INK); L.set(cx + 2, cy - 7, INK); L.set(cx + 5, cy - 5, INK); break;
      case 'bun': L.ell(cx, cy - 8, 6, 3.5, '#fff6e6'); L.set(cx - 1, cy - 10, '#e8cf9e'); L.set(cx + 1, cy - 9, '#e8cf9e'); L.set(cx, cy - 11, '#e8cf9e'); break;
      case 'cloud': L.ell(cx - 5, cy - 8, 4, 3, WHITE); L.ell(cx + 1, cy - 10, 5, 3.5, WHITE); L.ell(cx + 6, cy - 7, 4, 3, WHITE); break;
      case 'scarf': L.rect(cx - 7, cy + 6, 14, 3, '#e0464e'); L.rect(cx + 3, cy + 8, 3, 5, '#e0464e'); L.set(cx - 5, cy + 7, '#ff7f73'); break;
      case 'bow': L.poly([[cx + 3, cy - 8], [cx + 8, cy - 11], [cx + 8, cy - 5]], '#e05aa0'); L.poly([[cx + 3, cy - 8], [cx - 2, cy - 11], [cx - 2, cy - 5]], '#e05aa0'); L.rect(cx + 2, cy - 9, 2, 2, '#ff9fcf'); break;
      case 'glasses': L.ring(cx - 3.5, cy - 0.5, 3, 3, '#5fd3e8', 1); L.ring(cx + 3.5, cy - 0.5, 3, 3, '#5fd3e8', 1); L.rect(cx - 1, cy - 1, 2, 1, '#5fd3e8'); break;
      case 'band': L.rect(cx - 8, cy - 5, 16, 2, '#f4ead2'); L.rect(cx - 2, cy - 5, 4, 2, '#e0464e'); L.rect(cx + 8, cy - 5, 3, 1, '#f4ead2'); L.rect(cx + 9, cy - 4, 3, 1, '#f4ead2'); break;
      case 'beanie': L.ell(cx, cy - 6, 8.5, 4.5, '#36a96a'); L.rect(cx - 9, cy - 5, 18, 2, '#1f7048'); L.ell(cx, cy - 11, 2, 2, '#f4ead2'); break;
      case 'crown': L.poly([[cx - 6, cy - 6], [cx - 6, cy - 12], [cx - 3, cy - 9], [cx, cy - 13], [cx + 3, cy - 9], [cx + 6, cy - 12], [cx + 6, cy - 6]], '#f2b632'); L.set(cx, cy - 9, '#e0464e'); break;
      case 'straw': L.ell(cx, cy - 7, 11, 2.5, '#e8cf9e'); L.ell(cx, cy - 9, 6, 3, '#e8cf9e'); L.rect(cx - 6, cy - 8, 12, 1, '#c46e2b'); break;
      case 'chef': L.ell(cx, cy - 11, 7, 4, WHITE); L.rect(cx - 6, cy - 9, 12, 4, WHITE); L.rect(cx - 6, cy - 6, 12, 1, '#c9c0b0'); break;
      default: break;
    }
    L.outline(INK);
    px.blit(L, 0, 0);
  }
  function catBody(px, cx, cy, fur, pose) {
    const F = FUR[fur] || FUR.orange; const L = new PX(px.w, px.h);
    if (pose === 'sit') {
      L.ell(cx, cy + 9, 7.5, 6, F.base);
      L.poly([[cx + 6, cy + 13], [cx + 13, cy + 9], [cx + 14, cy + 4], [cx + 12, cy + 3], [cx + 11, cy + 8], [cx + 6, cy + 10]], F.base);
      L.ell(cx - 3, cy + 14, 2.2, 1.6, F.light); L.ell(cx + 3, cy + 14, 2.2, 1.6, F.light);
    } else if (pose === 'pounce') {
      L.ell(cx + 9, cy + 5, 9, 5, F.base);
      L.ell(cx - 5, cy + 8, 2.6, 1.8, F.light); L.ell(cx - 1, cy + 9, 2.6, 1.8, F.light);
      L.poly([[cx + 16, cy + 3], [cx + 22, cy - 6], [cx + 20, cy - 7], [cx + 15, cy]], F.base);
    } else if (pose === 'curl') {
      L.ell(cx + 6, cy + 4, 11, 6, F.base);
      L.poly([[cx - 4, cy + 7], [cx + 4, cy + 10], [cx + 14, cy + 9], [cx + 12, cy + 11], [cx + 2, cy + 12], [cx - 6, cy + 9]], F.dark);
    } else if (pose === 'round') {
      L.ell(cx, cy + 6, 11, 9, F.base);
    } else if (pose === 'beg') {
      L.ell(cx, cy + 10, 6.5, 6, F.base);
      L.ell(cx - 2, cy + 6, 2, 2.4, F.light); L.ell(cx + 2, cy + 6, 2, 2.4, F.light);
      L.poly([[cx + 5, cy + 14], [cx + 11, cy + 14], [cx + 12, cy + 10], [cx + 10, cy + 10], [cx + 9, cy + 12], [cx + 5, cy + 12]], F.base);
    }
    L.outline(INK);
    px.blit(L, 0, 0);
  }
  function puffSpikes(px, cx, cy, fur) {
    const F = FUR[fur] || FUR.orange; const L = new PX(px.w, px.h);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2; const r1 = 10; const r2 = 14 + (i % 2) * 2;
      const x1 = cx + Math.cos(a - 0.2) * r1; const y1 = cy + 5 + Math.sin(a - 0.2) * r1 * 0.9;
      const x2 = cx + Math.cos(a) * r2; const y2 = cy + 5 + Math.sin(a) * r2 * 0.9;
      const x3 = cx + Math.cos(a + 0.2) * r1; const y3 = cy + 5 + Math.sin(a + 0.2) * r1 * 0.9;
      L.poly([[x1, y1], [x2, y2], [x3, y3]], F.base);
    }
    L.ell(cx, cy + 5, 11, 9, F.base);
    L.outline(INK);
    px.blit(L, 0, 0);
  }
  function sparkle(px, x, y, c) { px.set(x, y, c); px.set(x - 1, y, c); px.set(x + 1, y, c); px.set(x, y - 1, c); px.set(x, y + 1, c); }

  // ---------- Boom Cats card faces ----------
  // band = the function colour (frame + header), so a card is recognisable even when only its edge shows
  const BCK = {
    bomb: { bg: '#5a1a14', bg2: '#7a2a16', band: '#ff8a1f', icon: 'bomb' },
    defuse: { bg: '#1d4a34', bg2: '#25603f', band: '#7ccf8a', icon: 'yarn' },
    nope: { bg: '#3a1f4f', bg2: '#4b2a66', band: '#c98bff', icon: 'nope' },
    attack: { bg: '#5c1f22', bg2: '#73282b', band: '#ff4d5e', icon: 'paw' },
    skip: { bg: '#1c2f57', bg2: '#253d70', band: '#6f9bff', icon: 'moon' },
    favor: { bg: '#5a2443', bg2: '#702e55', band: '#ff9fcf', icon: 'heart' },
    shuffle: { bg: '#163f45', bg2: '#1c525a', band: '#4fe0e8', icon: 'swirl' },
    future: { bg: '#24204f', bg2: '#2f2a66', band: '#ffe07a', icon: 'eye' },
    cat0: { bg: '#4b3a22', bg2: '#5e4a2c', band: '#f8e6c0', icon: 'dot', dot: '#f8e6c0', frame: '#f4ead2' },
    cat1: { bg: '#2d4a24', bg2: '#3a5e2e', band: '#ff7f73', icon: 'dot', dot: '#e0464e', frame: '#f4ead2' },
    cat2: { bg: '#252a3a', bg2: '#30374c', band: '#c0c7d6', icon: 'dot', dot: '#9aa3b5', frame: '#f4ead2' },
    cat3: { bg: '#18284a', bg2: '#22355e', band: '#a9d4ff', icon: 'dot', dot: '#7fb0ff', frame: '#f4ead2' },
    cat4: { bg: '#3d2a4a', bg2: '#4d365c', band: '#ffc2d6', icon: 'dot', dot: '#f4b6c8', frame: '#f4ead2' },
  };
  // Bold 8x8 symbols, one per function: '1' ink, '2' spark, '3' cream detail. Drawn 2x in the middle of the card
  // and 1x in the corner, like a number on a playing card.
  const BC_SYM = {
    bomb: ['......2.', '.....1.2', '.1111.2.', '111111..', '131111..', '111111..', '111111..', '.1111...'],
    defuse: ['........', '......11', '.....111', '11..111.', '111111..', '.1111...', '..11....', '........'],
    nope: ['..1111..', '.1...11.', '1...11.1', '1..11..1', '1.11...1', '111....1', '.1....1.', '..1111..'],
    attack: ['....111.', '...111..', '..111...', '.111111.', '...111..', '..111...', '.11.....', '1.......'],
    skip: ['1.....11', '11....11', '111...11', '1111..11', '1111..11', '111...11', '11....11', '1.....11'],
    favor: ['.11..11.', '11111111', '11111111', '11111111', '.111111.', '..1111..', '...11...', '........'],
    shuffle: ['..1111.1', '.1....11', '1....111', '1.......', '1......1', '1......1', '.1....1.', '..1111..'],
    future: ['........', '..1111..', '.1....1.', '1..11..1', '1..11..1', '.1....1.', '..1111..', '........'],
  };
  const CAT_HEAD = ['1......1', '11....11', '11111111', '11.11.11', '11111111', '11111111', '.111111.', '..1111..'];
  // the five cat sets each carry their own mark, so pairs are matched by shape as well as colour
  const CAT_SYM = [
    ['..111..', '.11111.', '1111111', '1111111', '1111111', '.11111.', '..111..'],
    ['...1...', '..111..', '..111..', '.11111.', '.11111.', '1111111', '1111111'],
    ['11...11', '111.111', '.11111.', '..111..', '.11111.', '111.111', '11...11'],
    ['...1...', '...1...', '1111111', '.11111.', '..111..', '.11.11.', '11...11'],
    ['.......', '..11...', '.1111..', '.111111', '1111111', '1111111', '.11111.'],
  ];
  function drawBits(px, bits, x, y, s, cols) {
    for (let j = 0; j < bits.length; j++) for (let i = 0; i < bits[j].length; i++) { const c = cols[bits[j][i]]; if (c) px.rect(x + i * s, y + j * s, s, s, c); }
  }
  function bcSymbol(card) { return card.k === 'cat' ? CAT_SYM[card.cat] : BC_SYM[card.k]; }
  // small corner symbol (also used by older callers)
  function bcIcon(px, kind, x, y) {
    const K = BCK[kind]; const bits = kind.startsWith('cat') ? CAT_SYM[+kind.slice(3)] : BC_SYM[kind];
    drawBits(px, bits, x, y, 1, { 1: K.band, 2: '#fff3b0', 3: '#201613' });
  }
  function bcFace(card) {
    const key = card.k === 'cat' ? 'cat' + card.cat : card.k;
    const K = BCK[key];
    const px = cardBase(W, H, K.frame || K.band);
    // header (function word drawn at device resolution), flat colour field with one big symbol, text plate
    px.rect(3, 3, W - 6, HDR, K.band);
    px.rect(3, 3 + HDR, W - 6, 1, INK);
    px.rect(3, 4 + HDR, W - 6, PLATE - 4 - HDR, K.band);
    px.rect(3, PLATE - 1, W - 6, 1, INK);
    px.rect(3, PLATE, W - 6, H - 3 - PLATE, '#201613');
    // corner tab: the small symbol, readable in a fanned hand
    px.rect(3, 3, 11, HDR, '#201613');
    bcIcon(px, key, card.k === 'cat' ? 5 : 5, 5);
    const fy = 4 + HDR; const fh = PLATE - 1 - fy; // field rows
    const cols = { 1: INK, 2: '#fff3b0', 3: K.band };
    if (card.k === 'cat') {
      drawBits(px, CAT_HEAD, 4, fy + Math.floor((fh - 16) / 2), 2, { 1: INK });
      drawBits(px, CAT_SYM[card.cat], 22, fy + Math.floor((fh - 14) / 2), 2, { 1: INK });
    } else {
      drawBits(px, BC_SYM[card.k], 12, fy + Math.floor((fh - 16) / 2), 2, cols);
    }
    return px;
  }

  // ---------- avatars ----------
  const AVATARS = {
    miso: { fur: 'cream', acc: 'scarf', eyes: 'open', bg: '#e9c46a' },
    mochi: { fur: 'pink', acc: 'bow', eyes: 'happy', bg: '#f4a6c1' },
    pixel: { fur: 'grey', acc: 'glasses', eyes: 'open', bg: '#5fd3e8' },
    tofu: { fur: 'white', acc: 'band', eyes: 'angry', bg: '#e0464e' },
    nori: { fur: 'black', acc: 'beanie', eyes: 'sparkle', bg: '#7ccf8a' },
    boba: { fur: 'orange', acc: 'straw', eyes: 'happy', bg: '#c58b5a' },
    you: { fur: 'orange', acc: 'crown', eyes: 'open', bg: '#3a78ee', unlock: null, name: 'Mèo Vua' },
    chef: { fur: 'white', acc: 'chef', eyes: 'happy', bg: '#f2b632', name: 'Mèo Đầu Bếp', unlock: null },
    astro: { fur: 'grey', acc: 'helmet', eyes: 'wide', bg: '#24204f', name: 'Mèo Phi Hành', unlock: { stat: 'games', n: 5, label: 'Chơi 5 ván' } },
    wizard: { fur: 'black', acc: 'wizard', eyes: 'sparkle', bg: '#4a3d9c', name: 'Mèo Phù Thủy', unlock: { stat: 'bcWins', n: 3, label: 'Thắng 3 ván Boom Cats' } },
    party: { fur: 'mint', acc: 'party', eyes: 'happy', bg: '#36a96a', name: 'Mèo Tiệc Tùng', unlock: { stat: 'ccWins', n: 3, label: 'Thắng 3 ván Color Clash' } },
    shades: { fur: 'orange', acc: 'none', eyes: 'shades', bg: '#e0464e', name: 'Mèo Ngầu', unlock: { stat: 'streak', n: 3, label: 'Chuỗi 3 trận thắng' } },
  };
  function avatar(key) {
    const A = AVATARS[key] || AVATARS.miso;
    const px = new PX(28, 28);
    px.ell(14, 14, 13.5, 13.5, A.bg);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) if (px.get(x, y) && dither(x, y, y / 40)) px.set(x, y, shade(A.bg, -0.18));
    const head = new PX(28, 28);
    catHead(head, 14, 17, A.fur, { eyes: A.eyes, mouth: A.eyes === 'angry' ? 'grin' : 'w', blush: A.eyes === 'happy', patch: false });
    if (A.acc !== 'none') accessory(head, 14, 17, A.acc);
    // clip to circle-ish
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) { const c = head.get(x, y); if (c && (x - 13.5) ** 2 + (y - 13.5) ** 2 < 14.5 * 14.5) px.set(x, y, c); }
    px.ring(14, 14, 13.5, 13.5, INK, 1);
    return px;
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16); let r = n >> 16; let g = (n >> 8) & 255; let b = n & 255;
    const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
    return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
  }


  // =====================================================================
  // Illustrated vector card faces (Color Clash, Boom Cats, card backs).
  // Canvas2D paths in a 200x280 unit box, scaled to the exact device-pixel size the card is shown at.
  // Display font: Baloo 2 (titles), body: Be Vietnam Pro. Soft cel shading, rim light, linen texture.
  // =====================================================================
  const VW = 200; const VH = 280;
  const VF = '"Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif';
  const DF = '"Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
  const LINE = '#2a1d2e'; // soft ink for outlines
  function newCanvas(w, h) {
    if (TT.art && TT.art.canvasFactory) return TT.art.canvasFactory(w, h);
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = hexRgb(a); const B = hexRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  function rgba(h, a) { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function setFont(g, size, weight, fam) { g.font = `${weight || 800} ${size}px ${fam || VF}`; }
  function fitSize(g, str, maxW, size, weight, minSize, fam) {
    let s = size;
    for (;;) { setFont(g, s, weight, fam); if (g.measureText(str).width <= maxW || s <= (minSize || 8)) return s; s -= 0.5; }
  }
  function wrapText(g, str, maxW) {
    const words = String(str).split(' '); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur); return lines;
  }
  function inkText(g, str, x, y, fill, lw, stroke) {
    g.lineJoin = 'round'; g.miterLimit = 2;
    if (lw) { g.lineWidth = lw; g.strokeStyle = stroke || LINE; g.strokeText(str, x, y); }
    g.fillStyle = fill; g.fillText(str, x, y);
  }
  function inkFill(g, fill, lw, col) { g.fillStyle = fill; g.fill(); if (lw !== 0) { g.lineWidth = lw || 3.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = col || LINE; g.stroke(); } }
  function inkStroke(g, pathFn, col, lw, edge) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    pathFn(); g.lineWidth = lw + (edge == null ? 7 : edge); g.strokeStyle = LINE; g.stroke();
    pathFn(); g.lineWidth = lw; g.strokeStyle = col; g.stroke();
  }
  function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }
  function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); }
  function arrowHead(g, x, y, ang, s) {
    g.beginPath();
    g.moveTo(x + Math.cos(ang) * s, y + Math.sin(ang) * s);
    g.lineTo(x + Math.cos(ang + 2.3) * s, y + Math.sin(ang + 2.3) * s);
    g.lineTo(x + Math.cos(ang - 2.3) * s, y + Math.sin(ang - 2.3) * s);
    g.closePath();
  }
  function star(g, x, y, r1, r2, n, rot) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1; const a = (rot == null ? -Math.PI / 2 : rot) + (i * Math.PI) / n; const px = x + Math.cos(a) * r; const py = y + Math.sin(a) * r; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath();
  }
  function lin(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c]) => gr.addColorStop(t, c)); return gr; }
  function rad(g, x, y, r0, r1, stops, x1, y1) { const gr = g.createRadialGradient(x, y, r0, x1 == null ? x : x1, y1 == null ? y : y1, r1); stops.forEach(([t, c]) => gr.addColorStop(t, c)); return gr; }
  // cel shading: clip to the shape, fill the shadow colour, then the base colour shifted toward the light,
  // leaving a crescent of shadow on the far side; a thin rim light sits inside that crescent.
  function cel(g, pathFn, base, dark, light, o) {
    o = o || {};
    const sx = o.sx == null ? -7 : o.sx; const sy = o.sy == null ? -8 : o.sy;
    g.save(); pathFn(); g.clip();
    pathFn(); g.fillStyle = dark || base; g.fill();
    if (dark) { g.save(); g.translate(sx, sy); pathFn(); g.fillStyle = base; g.fill(); g.restore(); }
    if (light) {
      const r = o.rx == null ? 3 : o.rx;
      g.save(); g.translate(-r, -r); pathFn(); g.restore();
      g.lineWidth = o.rim || 3; g.strokeStyle = rgba(light, 0.85); g.stroke();
    }
    g.restore();
    pathFn(); g.lineWidth = o.lw || 3.5; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke();
  }
  // deterministic noise for paper texture
  function prng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function linen(g, x, y, w, h, a) {
    g.save(); g.globalAlpha = a;
    g.lineWidth = 0.6;
    g.globalAlpha = a * 0.6; g.strokeStyle = '#ffffff'; g.beginPath(); for (let yy = y; yy < y + h; yy += 3) { g.moveTo(x, yy); g.lineTo(x + w, yy); } g.stroke();
    g.globalAlpha = a * 0.7; g.strokeStyle = '#000000'; g.beginPath(); for (let xx = x + 1.5; xx < x + w; xx += 3) { g.moveTo(xx, y); g.lineTo(xx, y + h); } g.stroke();
    const r = prng(7); g.fillStyle = '#000000';
    for (let i = 0; i < 90; i++) { g.globalAlpha = a * (0.6 + r()); g.fillRect(x + r() * w, y + r() * h, 0.9, 0.9); }
    g.restore();
  }
  function innerShadow(g, x, y, w, h, r, blur, alpha) {
    g.save(); rrect(g, x, y, w, h, r); g.clip();
    g.shadowColor = `rgba(0,0,0,${alpha})`; g.shadowBlur = blur; g.shadowOffsetY = 2;
    rrect(g, x - 20, y - 20, w + 40, h + 40, r + 20); rrect(g, x, y, w, h, r);
    g.beginPath(); g.rect(x - 30, y - 30, w + 60, h + 60); g.moveTo(x + r, y); g.arcTo(x, y, x, y + h, r); g.arcTo(x, y + h, x + w, y + h, r); g.arcTo(x + w, y + h, x + w, y, r); g.arcTo(x + w, y, x, y, r); g.closePath();
    g.fillStyle = 'rgba(0,0,0,1)'; g.fill('evenodd');
    g.restore();
  }
  // the shared card shell: printed border, inner panel, filet line; draw content inside clipPanel()
  const PX0 = 11; const PY0 = 11; const PW = VW - 22; const PH = VH - 22; const PR = 11;
  function shellV(g, border, panel) {
    rrect(g, 2, 2, VW - 4, VH - 4, 18);
    g.fillStyle = lin(g, 0, 0, 0, VH, border); g.fill();
    g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    rrect(g, 5.5, 5.5, VW - 11, VH - 11, 15); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.65)'; g.stroke();
    rrect(g, PX0, PY0, PW, PH, PR); g.fillStyle = panel; g.fill();
  }
  function clipPanel(g) { g.save(); rrect(g, PX0, PY0, PW, PH, PR); g.clip(); }
  function finishPanel(g, gloss) {
    linen(g, PX0, PY0, PW, PH, 0.05);
    if (gloss !== false) { g.fillStyle = lin(g, 0, PY0, 0, PY0 + 64, [[0, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]); g.beginPath(); g.moveTo(PX0, PY0); g.lineTo(PX0 + PW, PY0); g.lineTo(PX0 + PW, PY0 + 60); g.quadraticCurveTo(100, PY0 + 110, PX0, PY0 + 70); g.closePath(); g.fill(); }
    g.restore();
    innerShadow(g, PX0, PY0, PW, PH, PR, 9, 0.5);
    rrect(g, PX0, PY0, PW, PH, PR); g.lineWidth = 2; g.strokeStyle = LINE; g.stroke();
  }
  const BORDER_CREAM = [[0, '#fffaf0'], [0.5, '#f6ead2'], [1, '#e2cfa8']];
  const BORDER_WHITE = [[0, '#ffffff'], [0.55, '#f4f1f8'], [1, '#d9d3e4']];

  // ---------------------------------------------------------------- cats
  // One character model: chubby head, big glossy eyes, blush, soft shading. o.s scales, (x,y) = head centre.
  const FURS = {
    ginger: { base: '#f4a259', dark: '#d97a37', light: '#ffd9a8', ear: '#f7a3b5', stripe: '#d0702e' },
    cream: { base: '#fff3df', dark: '#ead2ad', light: '#ffffff', ear: '#f9b3c3' },
    black: { base: '#4a4058', dark: '#2f2839', light: '#8a7aa3', ear: '#c27a98' },
    grey: { base: '#a7aec0', dark: '#7f879b', light: '#dfe4ee', ear: '#f2a7bb' },
    blue: { base: '#9cc8f5', dark: '#6f9fd6', light: '#e2f1ff', ear: '#f3a9c1' },
    pink: { base: '#ffc6da', dark: '#f095b6', light: '#fff0f6', ear: '#ff8fb2' },
    calico: { base: '#fff1dc', dark: '#e9cfa9', light: '#ffffff', ear: '#f7a3b5', patch: '#f19a4b', patch2: '#5a4a52' },
    tabby: { base: '#c9b79c', dark: '#a28f74', light: '#efe3cf', ear: '#f2a7bb', stripe: '#8b7559' },
  };
  function headPath(g, x, y, s) {
    g.beginPath();
    g.moveTo(x - 46 * s, y + 6 * s);
    g.bezierCurveTo(x - 49 * s, y - 27 * s, x - 25 * s, y - 39 * s, x, y - 39 * s);
    g.bezierCurveTo(x + 25 * s, y - 39 * s, x + 49 * s, y - 27 * s, x + 46 * s, y + 6 * s);
    g.bezierCurveTo(x + 44 * s, y + 31 * s, x + 23 * s, y + 37 * s, x, y + 37 * s);
    g.bezierCurveTo(x - 23 * s, y + 37 * s, x - 44 * s, y + 31 * s, x - 46 * s, y + 6 * s);
    g.closePath();
  }
  function earPath(g, x, y, s, side, tilt) {
    const t = tilt || 0;
    g.beginPath();
    g.moveTo(x + side * 44 * s, y - 10 * s);
    g.quadraticCurveTo(x + side * (48 + t) * s, y - 52 * s, x + side * (38 + t) * s, y - 60 * s);
    g.quadraticCurveTo(x + side * 30 * s, y - 56 * s, x + side * 10 * s, y - 34 * s);
    g.closePath();
  }
  function eyes(g, x, y, s, type, iris) {
    const ex = 18 * s; const ey = y + 2 * s;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const cx = x + side * ex;
      if (type === 'happy') { g.beginPath(); g.arc(cx, ey + 4 * s, 8 * s, 1.12 * Math.PI, 1.88 * Math.PI); g.lineWidth = 4 * s; g.strokeStyle = LINE; g.stroke(); continue; }
      if (type === 'closed') { g.beginPath(); g.arc(cx, ey - 3 * s, 8 * s, 0.15 * Math.PI, 0.85 * Math.PI); g.lineWidth = 3.6 * s; g.strokeStyle = LINE; g.stroke(); continue; }
      if (type === 'dizzy') {
        g.beginPath(); for (let a = 0; a < Math.PI * 5; a += 0.2) { const r = 1 + a * 1.4 * s; const px = cx + Math.cos(a * side) * r; const py = ey + Math.sin(a * side) * r; if (a) g.lineTo(px, py); else g.moveTo(px, py); }
        g.lineWidth = 2.6 * s; g.strokeStyle = LINE; g.stroke(); continue;
      }
      const rx = (type === 'wide' || type === 'sparkle' ? 10.5 : 9) * s; const ry = (type === 'wide' || type === 'sparkle' ? 12.5 : 11) * s;
      ell(g, cx, ey, rx, ry); g.fillStyle = rad(g, cx, ey + ry * 0.5, 1, ry * 1.2, [[0, iris || '#6b4aa0'], [0.55, '#2a1d2e'], [1, '#1b1320']]); g.fill();
      circle(g, cx + 3.2 * s, ey - 4.6 * s, (type === 'sparkle' ? 4.4 : 3.6) * s); g.fillStyle = '#ffffff'; g.fill();
      circle(g, cx - 3.2 * s, ey + 4.6 * s, 1.8 * s); g.fill();
      if (type === 'sparkle') { star(g, cx - 3 * s, ey - 1 * s, 3.2 * s, 1 * s, 4, 0); g.fill(); }
      if (type === 'angry') { g.beginPath(); g.moveTo(cx + side * 13 * s, ey - 15 * s); g.lineTo(cx - side * 7 * s, ey - 9 * s); g.lineWidth = 4 * s; g.strokeStyle = LINE; g.stroke(); }
    }
  }
  function mouth(g, x, y, s, type) {
    const ny = y + 14 * s;
    g.beginPath(); g.moveTo(x - 4.5 * s, ny - 1.5 * s); g.quadraticCurveTo(x, ny - 3 * s, x + 4.5 * s, ny - 1.5 * s); g.quadraticCurveTo(x + 1 * s, ny + 3 * s, x, ny + 3 * s); g.quadraticCurveTo(x - 1 * s, ny + 3 * s, x - 4.5 * s, ny - 1.5 * s); g.closePath();
    g.fillStyle = '#e8708f'; g.fill();
    g.lineWidth = 2.4 * s; g.strokeStyle = LINE; g.lineCap = 'round'; g.lineJoin = 'round';
    if (type === 'open' || type === 'hiss') {
      g.beginPath(); g.moveTo(x - 9 * s, ny + 6 * s); g.quadraticCurveTo(x, ny + (type === 'hiss' ? 20 : 17) * s, x + 9 * s, ny + 6 * s); g.quadraticCurveTo(x, ny + 9 * s, x - 9 * s, ny + 6 * s); g.closePath();
      g.fillStyle = '#7a2b3f'; g.fill(); g.stroke();
      g.save(); g.clip(); ell(g, x, ny + 16 * s, 6 * s, 4 * s); g.fillStyle = '#f07a95'; g.fill(); g.restore();
      if (type === 'hiss') { g.fillStyle = '#ffffff'; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(x + sd * 7 * s, ny + 6.5 * s); g.lineTo(x + sd * 4.5 * s, ny + 12 * s); g.lineTo(x + sd * 3 * s, ny + 7.5 * s); g.closePath(); g.fill(); } }
    } else if (type === 'grin') {
      g.beginPath(); g.moveTo(x - 10 * s, ny + 5 * s); g.quadraticCurveTo(x, ny + 15 * s, x + 10 * s, ny + 5 * s); g.closePath(); g.fillStyle = '#7a2b3f'; g.fill(); g.stroke();
    } else if (type === 'small') {
      g.beginPath(); g.arc(x, ny + 6 * s, 3 * s, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    } else {
      g.beginPath(); g.moveTo(x, ny + 3 * s); g.quadraticCurveTo(x - 0.5 * s, ny + 8 * s, x - 6 * s, ny + 7 * s); g.moveTo(x, ny + 3 * s); g.quadraticCurveTo(x + 0.5 * s, ny + 8 * s, x + 6 * s, ny + 7 * s); g.stroke();
    }
  }
  function whiskers(g, x, y, s) {
    g.lineWidth = 1.6 * s; g.strokeStyle = rgba(LINE, 0.75); g.lineCap = 'round';
    for (const side of [-1, 1]) for (const [dy, dd] of [[8, -4], [13, 0], [18, 4]]) { g.beginPath(); g.moveTo(x + side * 30 * s, y + dy * s); g.lineTo(x + side * 50 * s, y + (dy + dd) * s); g.stroke(); }
  }
  function pawPad(g, x, y, s, fur, beans) {
    ell(g, x, y, 11 * s, 9 * s); inkFill(g, fur.base, 3 * s);
    if (beans) { g.fillStyle = fur.ear; ell(g, x, y + 2 * s, 4.6 * s, 3.6 * s); g.fill(); for (const dx of [-5.5, 0, 5.5]) { circle(g, x + dx * s, y - 4.6 * s, 2 * s); g.fill(); } }
    else { g.lineWidth = 1.8 * s; g.strokeStyle = LINE; for (const dx of [-3.5, 3.5]) { g.beginPath(); g.moveTo(x + dx * s, y + 2 * s); g.lineTo(x + dx * s, y + 8 * s); g.stroke(); } }
  }
  function bodyPath(g, x, y, s) {
    g.beginPath();
    g.moveTo(x - 26 * s, y + 22 * s);
    g.bezierCurveTo(x - 44 * s, y + 42 * s, x - 48 * s, y + 80 * s, x - 36 * s, y + 96 * s);
    g.lineTo(x + 36 * s, y + 96 * s);
    g.bezierCurveTo(x + 48 * s, y + 80 * s, x + 44 * s, y + 42 * s, x + 26 * s, y + 22 * s);
    g.closePath();
  }
  // o: { s, fur, eyes, mouth, body: 'sit'|'none', paws: 'down'|'up'|'hold'|'none', tail: 1|-1|0, earTilt, stripes, patch, iris, blush }
  function drawCat(g, x, y, o) {
    const s = o.s || 1; const F = typeof o.fur === 'string' ? FURS[o.fur] : o.fur;
    const lw = 3.4 * s;
    // tail
    if (o.body !== 'none' && o.tail !== 0) {
      const sd = o.tail || 1;
      const tp = () => { g.beginPath(); g.moveTo(x + sd * 30 * s, y + 88 * s); g.bezierCurveTo(x + sd * 70 * s, y + 92 * s, x + sd * 72 * s, y + 52 * s, x + sd * 58 * s, y + 36 * s); };
      inkStroke(g, tp, F.base, 11 * s, lw * 2);
      if (F.stripe) { g.save(); tp(); g.lineWidth = 11 * s; g.setLineDash([4 * s, 9 * s]); g.strokeStyle = F.stripe; g.stroke(); g.setLineDash([]); g.restore(); }
    }
    // body
    if (o.body !== 'none') {
      cel(g, () => bodyPath(g, x, y, s), F.base, F.dark, F.light, { lw, sx: -9 * s, sy: -6 * s, rx: 2 * s, ry: 2 * s });
      g.save(); bodyPath(g, x, y, s); g.clip(); ell(g, x, y + 68 * s, 20 * s, 26 * s); g.fillStyle = rgba(F.light, 0.85); g.fill();
      if (F.stripe || o.stripes) { g.fillStyle = F.stripe || o.stripes; for (const dy of [44, 60]) { g.beginPath(); g.ellipse(x - 40 * s, y + dy * s, 12 * s, 3.5 * s, 0.2, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(x + 40 * s, y + dy * s, 12 * s, 3.5 * s, -0.2, 0, Math.PI * 2); g.fill(); } }
      g.restore();
      if (o.paws === 'down' || !o.paws) { pawPad(g, x - 15 * s, y + 92 * s, s, F); pawPad(g, x + 15 * s, y + 92 * s, s, F); }
    }
    // ears, head
    for (const side of [-1, 1]) {
      cel(g, () => earPath(g, x, y, s, side, o.earTilt), F.base, F.dark, null, { lw, sx: side * 5 * s, sy: -4 * s });
      g.beginPath(); g.moveTo(x + side * 38 * s, y - 20 * s); g.quadraticCurveTo(x + side * (41 + (o.earTilt || 0)) * s, y - 46 * s, x + side * (36 + (o.earTilt || 0)) * s, y - 50 * s); g.quadraticCurveTo(x + side * 28 * s, y - 44 * s, x + side * 18 * s, y - 32 * s); g.closePath();
      g.fillStyle = F.ear; g.fill();
    }
    cel(g, () => headPath(g, x, y, s), F.base, F.dark, F.light, { lw, sx: -10 * s, sy: -9 * s, rx: 2.4 * s, ry: 2.4 * s, rim: 3 * s });
    g.save(); headPath(g, x, y, s); g.clip();
    if (F.stripe || o.stripes) { g.fillStyle = F.stripe || o.stripes; for (const dx of [-12, 0, 12]) { ell(g, x + dx * s, y - 34 * s, 3.6 * s, 12 * s); g.fill(); } for (const side of [-1, 1]) for (const dy of [0, 9]) { g.beginPath(); g.ellipse(x + side * 46 * s, y + dy * s, 11 * s, 3 * s, 0, 0, Math.PI * 2); g.fill(); } }
    if (F.patch) { g.fillStyle = F.patch; ell(g, x + 26 * s, y - 22 * s, 24 * s, 20 * s, 0.4); g.fill(); g.fillStyle = F.patch2; ell(g, x - 32 * s, y - 26 * s, 16 * s, 14 * s, -0.3); g.fill(); }
    // muzzle
    ell(g, x, y + 16 * s, 17 * s, 11 * s); g.fillStyle = rgba(F.light, 0.9); g.fill();
    g.restore();
    headPath(g, x, y, s); g.lineWidth = lw; g.strokeStyle = LINE; g.stroke();
    // face
    if (o.blush !== false) { g.fillStyle = 'rgba(255,120,150,0.42)'; for (const side of [-1, 1]) { ell(g, x + side * 31 * s, y + 14 * s, 8 * s, 5 * s); g.fill(); } }
    eyes(g, x, y, s, o.eyes || 'open', o.iris);
    mouth(g, x, y, s, o.mouth || 'w');
    whiskers(g, x, y, s);
    if (o.paws === 'up') { pawPad(g, x - 46 * s, y + 30 * s, s * 1.1, F, true); pawPad(g, x + 46 * s, y + 30 * s, s * 1.1, F, true); }
  }

  // ---------------------------------------------------------------- shared props
  function sunburst(g, cx, cy, n, col, a0) {
    g.save(); g.fillStyle = col;
    for (let i = 0; i < n; i++) { const a = (a0 || 0) + (i * Math.PI * 2) / n; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 320, a, a + Math.PI / n); g.closePath(); g.fill(); }
    g.restore();
  }
  function sparkleStar(g, x, y, r, col) { star(g, x, y, r, r * 0.28, 4, 0); g.fillStyle = col || '#ffffff'; g.fill(); }
  function miniCard(g, x, y, w, h, rot, fill, mark) {
    g.save(); g.translate(x, y); g.rotate(rot);
    rrect(g, -w / 2, -h / 2, w, h, w * 0.16); inkFill(g, fill, 2.6);
    rrect(g, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, w * 0.1); g.lineWidth = 1.2; g.strokeStyle = rgba(LINE, 0.35); g.stroke();
    if (mark) { g.fillStyle = mark; circle(g, 0, 0, w * 0.18); g.fill(); }
    g.restore();
  }
  function heart(g, cx, cy, s, fill) {
    g.beginPath(); g.moveTo(cx, cy + 30 * s);
    g.bezierCurveTo(cx - 44 * s, cy + 2 * s, cx - 32 * s, cy - 36 * s, cx, cy - 15 * s);
    g.bezierCurveTo(cx + 32 * s, cy - 36 * s, cx + 44 * s, cy + 2 * s, cx, cy + 30 * s);
    g.closePath();
  }
  function heartShaded(g, cx, cy, s, base) {
    cel(g, () => heart(g, cx, cy, s), base, shade(base, -0.25), shade(base, 0.5), { lw: 3.2, sx: -6 * s, sy: -7 * s });
    ell(g, cx - 14 * s, cy - 12 * s, 6 * s, 4 * s, -0.6); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
  }
  function bolt(g, cx, cy, s) {
    g.beginPath();
    [[6, -46], [-24, 6], [-2, 6], [-10, 46], [26, -10], [4, -10], [16, -46]].forEach(([x, y], i) => (i ? g.lineTo(cx + x * s, cy + y * s) : g.moveTo(cx + x * s, cy + y * s)));
    g.closePath();
  }
  function setMark(g, i, cx, cy, r, col, lw) {
    g.beginPath();
    if (i === 0) g.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    else if (i === 1) { g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.98, cy + r * 0.72); g.lineTo(cx - r * 0.98, cy + r * 0.72); g.closePath(); }
    else if (i === 2) { const a = r * 0.34; const b = r * 0.92; g.moveTo(cx - b, cy - b + a); g.lineTo(cx - b + a, cy - b); g.lineTo(cx, cy - a); g.lineTo(cx + b - a, cy - b); g.lineTo(cx + b, cy - b + a); g.lineTo(cx + a, cy); g.lineTo(cx + b, cy + b - a); g.lineTo(cx + b - a, cy + b); g.lineTo(cx, cy + a); g.lineTo(cx - b + a, cy + b); g.lineTo(cx - b, cy + b - a); g.lineTo(cx - a, cy); g.closePath(); }
    else if (i === 3) { star(g, cx, cy + r * 0.08, r * 1.05, r * 0.45, 5); }
    else { g.arc(cx - r * 0.45, cy + r * 0.18, r * 0.46, Math.PI * 0.5, Math.PI * 1.5); g.arc(cx, cy - r * 0.18, r * 0.56, Math.PI * 1.05, Math.PI * 1.95); g.arc(cx + r * 0.45, cy + r * 0.18, r * 0.46, Math.PI * 1.5, Math.PI * 0.5); g.closePath(); }
    g.fillStyle = col; g.fill(); if (lw) { g.lineWidth = lw; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); }
  }

  // ---------------------------------------------------------------- Boom Cats
  // per function: main hue, deep hue for the title plate, a light hue for the art backdrop
  const BCV = {
    bomb: { hue: '#f2683a', deep: '#a8321c', light: '#ffc58f' },
    defuse: { hue: '#4fb07a', deep: '#226a46', light: '#c7f0cf' },
    nope: { hue: '#9b6ad6', deep: '#5a3597', light: '#e3d1ff' },
    attack: { hue: '#e8485c', deep: '#9c1f34', light: '#ffc2c4' },
    skip: { hue: '#5b84e0', deep: '#2c4c9c', light: '#cbdcff' },
    favor: { hue: '#ef6fa4', deep: '#a83467', light: '#ffd3e6' },
    shuffle: { hue: '#2fb9c4', deep: '#13727c', light: '#c2f1f2' },
    future: { hue: '#e9b43a', deep: '#9a6a12', light: '#fff0b8' },
    cat0: { hue: '#d9a86a', deep: '#8a5d2a', light: '#fff0d6' },
    cat1: { hue: '#e86a6a', deep: '#9a2f3a', light: '#ffd8d0' },
    cat2: { hue: '#7d879e', deep: '#424a5e', light: '#e2e6f0' },
    cat3: { hue: '#5aa3e6', deep: '#22609e', light: '#d6ecff' },
    cat4: { hue: '#e98ab8', deep: '#9c3f74', light: '#ffe0ef' },
  };
  function bcGlyph(g, card, cx, cy, col, sc) {
    g.save(); g.translate(cx, cy); g.scale(sc || 1, sc || 1);
    const k = card.k;
    if (k === 'cat') { setMark(g, card.cat, 0, 0, 11, col); g.restore(); return; }
    g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
    if (k === 'bomb') { circle(g, -1, 3, 10.5); g.fill(); g.lineWidth = 3; g.beginPath(); g.moveTo(6, -5); g.quadraticCurveTo(11, -12, 8, -15); g.stroke(); sparkleStar(g, 9, -15, 5, col); }
    else if (k === 'defuse') { g.lineWidth = 5; g.beginPath(); g.moveTo(-10, 1); g.lineTo(-3, 9); g.lineTo(11, -8); g.stroke(); }
    else if (k === 'nope') { g.lineWidth = 4; circle(g, 0, 0, 11); g.stroke(); g.beginPath(); g.moveTo(-8, 8); g.lineTo(8, -8); g.stroke(); }
    else if (k === 'attack') { bolt(g, 0, 0, 0.3); g.fill(); }
    else if (k === 'skip') { g.beginPath(); g.moveTo(-12, -9); g.lineTo(2, 0); g.lineTo(-12, 9); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-3, -9); g.lineTo(11, 0); g.lineTo(-3, 9); g.closePath(); g.fill(); }
    else if (k === 'favor') { heart(g, 0, 0, 0.36); g.fill(); }
    else if (k === 'shuffle') { g.lineWidth = 3.5; g.beginPath(); g.moveTo(-12, -7); g.bezierCurveTo(-3, -7, -1, 7, 7, 7); g.moveTo(-12, 7); g.bezierCurveTo(-3, 7, -1, -7, 7, -7); g.stroke(); arrowHead(g, 11, 7, 0, 6); g.fill(); arrowHead(g, 11, -7, 0, 6); g.fill(); }
    else if (k === 'future') { g.beginPath(); g.moveTo(-13, 0); g.quadraticCurveTo(0, -12, 13, 0); g.quadraticCurveTo(0, 12, -13, 0); g.closePath(); g.lineWidth = 3; g.stroke(); circle(g, 0, 0, 4.6); g.fill(); }
    g.restore();
  }
  function medallion(g, cx, cy, r, C, drawGlyph) {
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
    circle(g, cx, cy, r); g.fillStyle = lin(g, 0, cy - r, 0, cy + r, [[0, mix(C.hue, '#ffffff', 0.25)], [1, C.deep]]); g.fill(); g.restore();
    circle(g, cx, cy, r); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    circle(g, cx, cy, r - 3.5); g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke();
    g.save(); g.beginPath(); g.arc(cx, cy, r - 4, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke(); g.restore();
    drawGlyph();
  }

  // the art for each function, drawn into the window (centre ~ 100,118)
  function artBomb(g) {
    const cx = 100; const cy = 142;
    for (const side of [-1, 1]) cel(g, () => earPath(g, cx, cy + 4, 0.86, side, 0), '#3b3346', '#241e2c', null, { lw: 3.2 });
    cel(g, () => circle(g, cx, cy, 42), '#40384d', '#221c29', '#7d6d93', { sx: -12, sy: -12, rim: 3.5 });
    ell(g, cx - 18, cy - 20, 11, 6, -0.7); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill();
    // glowing eyes
    g.save(); g.shadowColor = '#ffb23f'; g.shadowBlur = 8;
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(cx + side * 25, cy - 2); g.quadraticCurveTo(cx + side * 16, cy - 12, cx + side * 6, cy - 4); g.quadraticCurveTo(cx + side * 15, cy + 10, cx + side * 25, cy - 2); g.closePath(); g.fillStyle = '#ffd25a'; g.fill(); }
    g.restore();
    for (const side of [-1, 1]) { ell(g, cx + side * 15, cy - 3, 2.6, 5); g.fillStyle = LINE; g.fill(); }
    g.beginPath(); g.moveTo(cx - 10, cy + 20); g.quadraticCurveTo(cx, cy + 12, cx + 10, cy + 20); g.lineWidth = 3; g.strokeStyle = '#ffd25a'; g.lineCap = 'round'; g.stroke();
    // cap, fuse, spark (between the ears)
    rrect(g, cx - 10, cy - 50, 20, 13, 3); g.fillStyle = lin(g, 0, cy - 50, 0, cy - 37, [[0, '#c9c2d4'], [1, '#7c7489']]); g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    inkStroke(g, () => { g.beginPath(); g.moveTo(cx, cy - 50); g.bezierCurveTo(cx - 4, cy - 60, cx + 14, cy - 62, cx + 10, cy - 72); }, '#e0a35e', 4, 5);
    g.save(); g.shadowColor = '#ffcf4d'; g.shadowBlur = 14; star(g, cx + 10, cy - 76, 14, 6, 8); g.fillStyle = '#ffe58a'; g.fill(); g.restore();
    star(g, cx + 10, cy - 76, 14, 6, 8); g.lineWidth = 2.4; g.strokeStyle = LINE; g.stroke();
    circle(g, cx + 10, cy - 76, 5); g.fillStyle = '#ff7a2f'; g.fill();
    sparkleStar(g, cx - 56, cy - 46, 7, '#fff3c4'); sparkleStar(g, cx + 58, cy - 30, 5, '#fff3c4');
  }
  function yarnBall(g, cx, cy, r, base) {
    cel(g, () => circle(g, cx, cy, r), base, shade(base, -0.22), shade(base, 0.45), { sx: -8, sy: -8 });
    g.save(); circle(g, cx, cy, r - 1.5); g.clip(); g.lineWidth = 2.6; g.strokeStyle = shade(base, -0.35);
    for (let i = -3; i <= 3; i++) { ell(g, cx + i * r * 0.3, cy, r * 0.26, r * 1.15, 0.55); g.stroke(); }
    g.strokeStyle = rgba('#ffffff', 0.45); g.lineWidth = 1.6; for (let i = -2; i <= 2; i++) { ell(g, cx + i * r * 0.36, cy + 2, r * 0.22, r * 1.1, -0.5); g.stroke(); }
    g.restore();
    circle(g, cx, cy, r); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke();
  }
  function artDefuse(g) {
    drawCat(g, 100, 100, { s: 0.78, fur: 'ginger', eyes: 'happy', mouth: 'open', paws: 'none', tail: -1 });
    inkStroke(g, () => { g.beginPath(); g.moveTo(130, 160); g.bezierCurveTo(150, 150, 160, 172, 178, 160); }, '#ff8fb2', 3, 4);
    yarnBall(g, 100, 152, 30, '#ff8fb2');
    const F = FURS.ginger; pawPad(g, 76, 142, 0.85, F); pawPad(g, 124, 142, 0.85, F);
    sparkleStar(g, 40, 82, 7, '#ffffff'); sparkleStar(g, 160, 92, 5, '#ffffff');
  }
  function puff(g, cx, cy, r, n, amp) {
    g.beginPath();
    for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2; const rr = i % 2 ? r - amp : r + amp * 0.4; const px = cx + Math.cos(a) * rr; const py = cy + Math.sin(a) * rr * 0.92; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath();
  }
  function artNope(g) {
    const F = FURS.black;
    cel(g, () => puff(g, 100, 112, 62, 13, 13), F.base, F.dark, F.light, { sx: -10, sy: -10 });
    drawCat(g, 100, 112, { s: 0.86, fur: 'black', eyes: 'angry', mouth: 'hiss', body: 'none', iris: '#d6a321', earTilt: 6 });
    // raised paw: stop!
    g.save(); g.translate(150, 150); g.rotate(-0.25);
    ell(g, 0, 10, 15, 22); inkFill(g, F.base, 3.2);
    pawPad(g, 0, -8, 1.45, F, true);
    g.restore();
    g.save(); g.font = `800 30px ${DF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; inkText(g, '!', 36, 86, '#ffe58a', 6); inkText(g, '!', 52, 74, '#ffe58a', 5); g.restore();
  }
  function artAttack(g) {
    g.save(); g.lineCap = 'round';
    for (const [y, l, a] of [[80, 60, 0.5], [100, 80, 0.35], [126, 50, 0.45], [150, 70, 0.3]]) { g.beginPath(); g.moveTo(20, y + 30); g.lineTo(20 + l, y + 30 - l * 0.5); g.lineWidth = 5; g.strokeStyle = `rgba(255,255,255,${a})`; g.stroke(); }
    g.restore();
    drawCat(g, 104, 108, { s: 0.84, fur: 'tabby', eyes: 'angry', mouth: 'grin', paws: 'none', tail: 1, earTilt: -4 });
    // claws out
    const F = FURS.tabby;
    for (const side of [-1, 1]) {
      const px = 104 + side * 44; const py = 152;
      g.fillStyle = '#ffffff'; for (const dx of [-7, 0, 7]) { g.beginPath(); g.moveTo(px + dx - 2.5, py - 10); g.lineTo(px + dx, py - 20); g.lineTo(px + dx + 2.5, py - 10); g.closePath(); g.fill(); g.lineWidth = 1.6; g.strokeStyle = LINE; g.stroke(); }
      pawPad(g, px, py, 1.25, F, true);
    }
    // x2 burst
    g.save(); g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 4; star(g, 160, 80, 25, 17, 12); g.fillStyle = '#ffe58a'; g.fill(); g.restore();
    star(g, 160, 80, 25, 17, 12); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.font = `800 24px ${DF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; inkText(g, '×2', 160, 83, '#e8485c', 0);
  }
  function artSkip(g) {
    // cushion
    cel(g, () => { ell(g, 100, 156, 72, 22); }, '#f2c14e', '#d39a2a', '#ffe7a6', { sx: -6, sy: -8 });
    g.save(); g.lineWidth = 1.8; g.strokeStyle = rgba(LINE, 0.4); g.beginPath(); g.moveTo(40, 156); g.quadraticCurveTo(100, 168, 160, 156); g.stroke(); g.restore();
    // curled body
    const F = FURS.grey;
    cel(g, () => ell(g, 112, 130, 52, 30), F.base, F.dark, F.light, { sx: -8, sy: -10 });
    inkStroke(g, () => { g.beginPath(); g.moveTo(158, 138); g.bezierCurveTo(172, 160, 120, 166, 80, 156); }, F.base, 10, 7);
    drawCat(g, 74, 122, { s: 0.62, fur: 'grey', eyes: 'closed', mouth: 'small', body: 'none' });
    pawPad(g, 92, 146, 0.75, F); pawPad(g, 64, 148, 0.75, F);
    // zzz bubble + moon
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 30px ${DF}`; inkText(g, 'Z', 128, 92, '#ffffff', 6); g.font = `800 22px ${DF}`; inkText(g, 'z', 150, 76, '#ffffff', 5); g.font = `800 16px ${DF}`; inkText(g, 'z', 166, 64, '#ffffff', 4);
    g.beginPath(); g.arc(44, 78, 15, 0, Math.PI * 2); g.arc(52, 72, 13, 0, Math.PI * 2, true); g.fillStyle = '#fff3c4'; g.fill('evenodd');
    sparkleStar(g, 80, 46, 5, '#ffffff'); sparkleStar(g, 30, 96, 4, '#ffffff');
  }
  function artFavor(g) {
    for (const [x, y, s] of [[40, 70, 0.3], [164, 84, 0.24], [150, 50, 0.18]]) heartShaded(g, x, y, s, '#ff8fb8');
    drawCat(g, 100, 104, { s: 0.8, fur: 'calico', eyes: 'sparkle', mouth: 'small', paws: 'none', tail: 1, iris: '#3f7fd6' });
    heartShaded(g, 100, 150, 0.62, '#ff5d8f');
    const F = FURS.calico; pawPad(g, 80, 152, 0.9, F); pawPad(g, 120, 152, 0.9, F);
  }
  function artShuffle(g) {
    g.save(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.setLineDash([2, 8]); g.lineCap = 'round';
    ell(g, 100, 112, 76, 44, -0.2); g.stroke(); g.setLineDash([]); g.restore();
    const cards = [[30, 92, -0.6, '#ffd166'], [170, 80, 0.5, '#ef6fa4'], [44, 160, 0.4, '#5b84e0'], [160, 152, -0.35, '#4fb07a']];
    cards.slice(0, 2).forEach(([x, y, r, c]) => miniCard(g, x, y, 28, 38, r, '#ffffff', c));
    drawCat(g, 100, 106, { s: 0.8, fur: 'cream', eyes: 'dizzy', mouth: 'open', paws: 'up', tail: -1 });
    cards.slice(2).forEach(([x, y, r, c]) => miniCard(g, x, y, 28, 38, r, '#ffffff', c));
    sparkleStar(g, 100, 52, 6, '#ffffff');
  }
  function artFuture(g) {
    // hood
    drawCat(g, 100, 96, { s: 0.72, fur: 'black', eyes: 'open', mouth: 'small', paws: 'none', tail: 0, iris: '#7ad7ff' });
    g.save(); g.beginPath(); g.moveTo(52, 92); g.bezierCurveTo(48, 40, 78, 30, 100, 30); g.bezierCurveTo(122, 30, 152, 40, 148, 92); g.bezierCurveTo(140, 64, 124, 56, 100, 56); g.bezierCurveTo(76, 56, 60, 64, 52, 92); g.closePath();
    g.fillStyle = lin(g, 0, 30, 0, 92, [[0, '#8a5fd6'], [1, '#4b2f8a']]); g.fill(); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke(); g.restore();
    star(g, 100, 46, 7, 3, 5); inkFill(g, '#ffe58a', 2);
    // crystal ball
    g.save(); g.shadowColor = '#7ad7ff'; g.shadowBlur = 18; circle(g, 100, 150, 30); g.fillStyle = rad(g, 92, 140, 2, 34, [[0, '#ffffff'], [0.35, '#bff0ff'], [1, '#3a8fd6']]); g.fill(); g.restore();
    circle(g, 100, 150, 30); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke();
    for (const [dx, r] of [[-11, -0.3], [0, 0], [11, 0.3]]) miniCard(g, 100 + dx, 152, 11, 15, r, 'rgba(255,255,255,0.9)');
    ell(g, 90, 136, 8, 4, -0.6); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
    rrect(g, 74, 174, 52, 10, 4); inkFill(g, '#b07a3a', 2.6);
    const F = FURS.black; pawPad(g, 72, 160, 0.8, F); pawPad(g, 128, 160, 0.8, F);
    sparkleStar(g, 44, 128, 6, '#fff3c4'); sparkleStar(g, 160, 120, 7, '#fff3c4'); sparkleStar(g, 150, 168, 4, '#ffffff');
  }
  // combo cats: five characters
  function artCat(g, i) {
    if (i === 0) { // Bánh Bao: round steamed-bun cat
      for (const dx of [-14, 0, 14]) { g.beginPath(); g.moveTo(100 + dx, 58); g.bezierCurveTo(94 + dx, 52, 106 + dx, 48, 100 + dx, 40); g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke(); }
      drawCat(g, 100, 100, { s: 0.82, fur: 'cream', eyes: 'happy', mouth: 'w', tail: 1 });
      g.save(); g.lineWidth = 2.2; g.strokeStyle = rgba('#c9a77a', 0.9); g.lineCap = 'round'; for (const a of [-0.5, -0.2, 0.1, 0.4]) { g.beginPath(); g.moveTo(100, 66); g.quadraticCurveTo(100 + Math.sin(a) * 30, 72, 100 + Math.sin(a) * 26, 84); g.stroke(); } g.restore();
    } else if (i === 1) { // Dưa Hấu: watermelon helmet + slice
      drawCat(g, 100, 104, { s: 0.8, fur: 'ginger', eyes: 'open', mouth: 'open', tail: -1, paws: 'none' });
      g.save(); g.beginPath(); g.arc(100, 80, 40, Math.PI * 1.02, Math.PI * 1.98); g.closePath();
      g.fillStyle = lin(g, 0, 40, 0, 80, [[0, '#5cc96b'], [1, '#2f8f45']]); g.fill(); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke();
      g.clip(); g.strokeStyle = '#1f6b33'; g.lineWidth = 5; for (const dx of [-24, -8, 8, 24]) { g.beginPath(); g.moveTo(100 + dx, 36); g.quadraticCurveTo(100 + dx * 1.3, 60, 100 + dx * 1.2, 82); g.stroke(); } g.restore();
      rrect(g, 58, 76, 84, 8, 4); inkFill(g, '#ff6b7a', 2.6);
      // slice in paws
      g.save(); g.translate(100, 152); g.beginPath(); g.moveTo(-30, -6); g.arc(0, -6, 30, 0, Math.PI, false); g.closePath(); g.restore();
      g.beginPath(); g.moveTo(70, 146); g.arc(100, 146, 30, 0, Math.PI, false); g.closePath(); inkFill(g, '#3fae5a', 3);
      g.beginPath(); g.moveTo(75, 146); g.arc(100, 146, 25, 0, Math.PI, false); g.closePath(); g.fillStyle = '#ff5b6b'; g.fill();
      g.fillStyle = LINE; for (const [dx, dy] of [[-12, 6], [0, 12], [12, 6], [-6, 4], [6, 4]]) { ell(g, 100 + dx, 146 + dy, 1.8, 2.8); g.fill(); }
      const F = FURS.ginger; pawPad(g, 70, 150, 0.85, F); pawPad(g, 130, 150, 0.85, F);
    } else if (i === 2) { // Ninja Lười: grey ninja, half asleep
      drawCat(g, 100, 102, { s: 0.8, fur: 'grey', eyes: 'closed', mouth: 'small', tail: 1 });
      g.save(); headPath(g, 100, 102, 0.8); g.clip(); rrect(g, 40, 86, 120, 18, 6); g.fillStyle = '#33293f'; g.fill(); g.restore();
      headPath(g, 100, 102, 0.8); g.lineWidth = 2.8; g.strokeStyle = LINE; g.stroke();
      g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.lineCap = 'round'; for (const side of [-1, 1]) { g.beginPath(); g.arc(100 + side * 14, 92, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
      inkStroke(g, () => { g.beginPath(); g.moveTo(138, 94); g.quadraticCurveTo(158, 86, 164, 104); }, '#33293f', 6, 5);
      inkStroke(g, () => { g.beginPath(); g.moveTo(138, 98); g.quadraticCurveTo(156, 102, 158, 118); }, '#33293f', 6, 5);
      g.save(); g.translate(46, 150); g.rotate(0.4); star(g, 0, 0, 13, 4, 4, 0); g.fillStyle = lin(g, 0, -13, 0, 13, [[0, '#e4e8f0'], [1, '#8f97aa']]); g.fill(); g.lineWidth = 2.4; g.strokeStyle = LINE; g.stroke(); circle(g, 0, 0, 2.5); g.fillStyle = LINE; g.fill(); g.restore();
      g.font = `800 20px ${DF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; inkText(g, 'z', 52, 74, '#ffffff', 5); g.font = `800 14px ${DF}`; inkText(g, 'z', 40, 62, '#ffffff', 4);
    } else if (i === 3) { // Phi Hành: astronaut
      const F = FURS.blue;
      cel(g, () => bodyPath(g, 100, 100, 0.8), '#f4f6fb', '#c9cfdd', '#ffffff', { sx: -8, sy: -6 });
      rrect(g, 86, 152, 28, 14, 4); inkFill(g, '#e8485c', 2.4);
      drawCat(g, 100, 100, { s: 0.8, fur: F, eyes: 'wide', mouth: 'open', body: 'none' });
      g.save(); circle(g, 100, 94, 50); g.fillStyle = 'rgba(200,235,255,0.18)'; g.fill(); g.lineWidth = 3.4; g.strokeStyle = LINE; g.stroke();
      g.beginPath(); g.arc(100, 94, 42, Math.PI * 1.1, Math.PI * 1.42); g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke(); g.restore();
      rrect(g, 62, 138, 76, 12, 6); inkFill(g, '#c9cfdd', 2.6);
      pawPad(g, 84, 174, 0.8, { base: '#f4f6fb', ear: '#fff' }); pawPad(g, 116, 174, 0.8, { base: '#f4f6fb', ear: '#fff' });
      for (const [x, y, r] of [[36, 54, 5], [166, 66, 6], [160, 140, 4], [34, 128, 4]]) sparkleStar(g, x, y, r, '#ffffff');
      circle(g, 166, 40, 9); inkFill(g, '#f2c14e', 2.4); g.beginPath(); g.ellipse(166, 40, 16, 4, -0.4, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = LINE; g.stroke();
    } else { // Bông Gòn: fluffy cloud cat
      const F = FURS.pink;
      for (const [x, y, r] of [[36, 62, 12], [168, 74, 9], [44, 146, 8]]) { g.beginPath(); g.arc(x - r * 0.6, y, r * 0.7, 0, Math.PI * 2); g.arc(x, y - r * 0.3, r, 0, Math.PI * 2); g.arc(x + r * 0.7, y, r * 0.7, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); }
      cel(g, () => { g.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.moveTo(100 + Math.cos(a) * 46 + 15, 104 + Math.sin(a) * 42); g.arc(100 + Math.cos(a) * 46, 104 + Math.sin(a) * 42, 15, 0, Math.PI * 2); } circle(g, 100, 104, 46); }, '#ffffff', '#f1dbe6', null, { sx: -8, sy: -8, lw: 0.01 });
      g.save(); g.lineWidth = 3.4; g.strokeStyle = LINE; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(100 + Math.cos(a) * 46, 104 + Math.sin(a) * 42, 15, a - 1.25, a + 1.25); g.stroke(); } g.restore();
      drawCat(g, 100, 104, { s: 0.74, fur: F, eyes: 'sparkle', mouth: 'w', body: 'none', iris: '#c0417a' });
      g.save(); circle(g, 100, 156, 26); g.restore();
      cel(g, () => bodyPath(g, 100, 112, 0.62), F.base, F.dark, F.light, { sx: -6, sy: -6 });
      pawPad(g, 90, 170, 0.7, F); pawPad(g, 110, 170, 0.7, F);
      drawCat(g, 100, 104, { s: 0.74, fur: F, eyes: 'sparkle', mouth: 'w', body: 'none', iris: '#c0417a' });
    }
  }
  function bcArt(g, card) {
    switch (card.k) {
      case 'bomb': return artBomb(g);
      case 'defuse': return artDefuse(g);
      case 'nope': return artNope(g);
      case 'attack': return artAttack(g);
      case 'skip': return artSkip(g);
      case 'favor': return artFavor(g);
      case 'shuffle': return artShuffle(g);
      case 'future': return artFuture(g);
      case 'cat': return artCat(g, card.cat);
    }
  }
  function bcFaceV(g, card) {
    const key = card.k === 'cat' ? 'cat' + card.cat : card.k;
    const C = BCV[key];
    const info = TT.text && TT.text.bcCard ? TT.text.bcCard(card) : { role: key, how: '' };
    const name = TT.bc && TT.bc.cardName ? TT.bc.cardName(card) : '';
    shellV(g, BORDER_CREAM, C.hue);
    clipPanel(g);
    // art window background: soft radial light + rays
    g.fillStyle = rad(g, 100, 110, 10, 150, [[0, mix(C.light, '#ffffff', 0.35)], [0.55, C.light], [1, C.hue]]); g.fillRect(PX0, PY0, PW, PH);
    sunburst(g, 100, 118, 14, 'rgba(255,255,255,0.16)', 0.1);
    const isCat = card.k === 'cat';
    if (isCat) { // a plain cat card: big portrait, no rule box
      g.save(); g.beginPath(); g.rect(PX0, 60, PW, VH); g.clip(); g.translate(100, 168); g.scale(1.22, 1.22); g.translate(-100, -120); bcArt(g, card); g.restore();
      g.fillStyle = lin(g, 0, 236, 0, VH, [[0, rgba(C.deep, 0)], [1, rgba(C.deep, 0.55)]]); g.fillRect(PX0, 236, PW, VH);
    } else {
    g.save(); g.beginPath(); g.rect(PX0, 60, PW, 132); g.clip(); g.translate(100, 130); g.scale(0.9, 0.9); g.translate(-100, -120); bcArt(g, card); g.restore();
    // lower panel: rule box on a deep band
    g.fillStyle = lin(g, 0, 190, 0, VH, [[0, C.deep], [1, shade(C.deep, -0.25)]]); g.fillRect(PX0, 190, PW, VH);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(PX0, 190, PW, 2);
    }
    finishPanel(g, true);
    // title plate across the top, with the medallion on its left end
    g.save(); g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 5; g.shadowOffsetY = 2;
    rrect(g, 20, 20, 166, 40, 13); g.fillStyle = lin(g, 0, 20, 0, 60, [[0, mix(C.deep, '#ffffff', 0.12)], [1, shade(C.deep, -0.2)]]); g.fill(); g.restore();
    rrect(g, 20, 20, 166, 40, 13); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    rrect(g, 23.5, 23.5, 159, 33, 10); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.4)'; g.stroke();
    medallion(g, 38, 40, 24, C, () => bcGlyph(g, card, 38, 40, '#ffffff', 1.05));
    g.textAlign = 'left'; g.textBaseline = 'middle';
    if (isCat) { const rest = name.replace(/^Mèo /, ''); g.font = `800 11px ${DF}`; inkText(g, 'MÈO', 68, 31, mix(C.light, '#ffffff', 0.5), 3); fitSize(g, rest, 110, 23, 800, 13, DF); inkText(g, rest, 68, 47, '#ffffff', 5); }
    else { fitSize(g, info.role, 108, 30, 800, 14, DF); inkText(g, info.role, 68, 43, '#ffffff', 5); }
    if (isCat) { // set marks in two corners, for matching pairs at a glance
      circle(g, 164, 82, 15); inkFill(g, '#ffffff', 3); setMark(g, card.cat, 164, 82, 9, C.hue, 2);
      g.save(); g.translate(VW, VH); g.rotate(Math.PI); circle(g, 164, 36, 15); inkFill(g, '#ffffff', 3); setMark(g, card.cat, 164, 36, 9, C.hue, 2); g.restore();
      return;
    }
    // rule text on a parchment card
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
    rrect(g, 22, 198, 156, 52, 9); g.fillStyle = lin(g, 0, 198, 0, 250, [[0, '#fffaf0'], [1, '#f1e2c2']]); g.fill(); g.restore();
    rrect(g, 22, 198, 156, 52, 9); g.lineWidth = 2.4; g.strokeStyle = LINE; g.stroke();
    const top = 203; const bottom = 245; const maxW = 144;
    let size = 15.5; let lines;
    for (;;) {
      setFont(g, size, 600); lines = wrapText(g, info.how, maxW);
      if ((lines.length * size * 1.2 <= bottom - top && lines.every((l) => g.measureText(l).width <= maxW)) || size <= 9) break;
      size -= 0.5;
    }
    const lh = size * 1.2; const y0 = (top + bottom) / 2 - ((lines.length - 1) * lh) / 2 + 0.5;
    g.textAlign = 'center'; g.fillStyle = '#3a2a22'; lines.forEach((l, i) => g.fillText(l, 100, y0 + i * lh));
    fitSize(g, name, 150, 15, 600, 9, DF); g.fillStyle = mix(C.light, '#ffffff', 0.4); g.fillText(name, 100, 260);
  }

  // ---------------------------------------------------------------- Color Clash
  function suitPath(g, s, cx, cy, r) {
    g.beginPath();
    if (s === 'r') { g.moveTo(cx, cy - r * 1.25); g.lineTo(cx + r * 0.95, cy); g.lineTo(cx, cy + r * 1.25); g.lineTo(cx - r * 0.95, cy); }
    else if (s === 'g') { g.moveTo(cx, cy - r * 1.15); g.lineTo(cx + r * 1.15, cy + r * 0.9); g.lineTo(cx - r * 1.15, cy + r * 0.9); }
    else if (s === 'b') { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; const px = cx + Math.cos(a) * r * 1.08; const py = cy + Math.sin(a) * r * 1.08; if (i) g.lineTo(px, py); else g.moveTo(px, py); } }
    else { g.arc(cx, cy, r, 0, Math.PI * 2); }
    g.closePath();
  }
  const CCV = {
    r: { hue: '#e5484d', deep: '#a72232', light: '#ff8b84' },
    y: { hue: '#f4b53a', deep: '#c07a12', light: '#ffe08a' },
    g: { hue: '#34ad6c', deep: '#1c6f45', light: '#7fe0a2' },
    b: { hue: '#3c79ea', deep: '#1f45a6', light: '#86b4ff' },
    w: { hue: '#3b2d66', deep: '#17112b', light: '#5d4a9a' },
  };
  function ccIcon(g, k, cx, cy, s, col, edge) {
    const e = edge == null ? 7 * s : edge;
    if (k === 'skip') {
      inkStroke(g, () => circle(g, cx, cy, 30 * s), col, 11 * s, e);
      inkStroke(g, () => { g.beginPath(); g.moveTo(cx - 20 * s, cy + 20 * s); g.lineTo(cx + 20 * s, cy - 20 * s); }, col, 11 * s, e);
      g.lineWidth = 11 * s; g.strokeStyle = col; circle(g, cx, cy, 30 * s); g.stroke();
      g.beginPath(); g.moveTo(cx - 20 * s, cy + 20 * s); g.lineTo(cx + 20 * s, cy - 20 * s); g.stroke();
    } else if (k === 'rev') {
      const R = 26 * s; const arcs = [[Math.PI * 1.08, Math.PI * 1.75], [Math.PI * 0.08, Math.PI * 0.75]];
      for (const [a0, a1] of arcs) inkStroke(g, () => { g.beginPath(); g.arc(cx, cy, R, a0, a1); }, col, 10 * s, e);
      for (const [, a1] of arcs) { const x = cx + Math.cos(a1) * R; const y = cy + Math.sin(a1) * R; const t = a1 + Math.PI / 2; arrowHead(g, x + Math.cos(t) * 6 * s, y + Math.sin(t) * 6 * s, t, 17 * s); g.lineWidth = e; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); g.fillStyle = col; g.fill(); }
      for (const [a0, a1] of arcs) { g.beginPath(); g.arc(cx, cy, R, a0, a1 - 0.05); g.lineWidth = 10 * s; g.strokeStyle = col; g.lineCap = 'round'; g.stroke(); }
    } else if (k === 'swap') {
      const rows = [[-13, 1], [13, -1]];
      for (const [dy, dir] of rows) inkStroke(g, () => { g.beginPath(); g.moveTo(cx - 26 * s * dir, cy + dy * s); g.lineTo(cx + 18 * s * dir, cy + dy * s); }, col, 9 * s, e);
      for (const [dy, dir] of rows) { arrowHead(g, cx + 30 * s * dir, cy + dy * s, dir > 0 ? 0 : Math.PI, 15 * s); g.lineWidth = e; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); g.fillStyle = col; g.fill(); }
      for (const [dy, dir] of rows) { g.beginPath(); g.moveTo(cx - 26 * s * dir, cy + dy * s); g.lineTo(cx + 18 * s * dir, cy + dy * s); g.lineWidth = 9 * s; g.strokeStyle = col; g.stroke(); }
    } else if (k === 'd2' || k === 'w4') {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${70 * s}px ${DF}`;
      inkText(g, k === 'd2' ? '+2' : '+4', cx, cy + 6 * s, col, 9 * s);
    }
  }
  function pie(g, cx, cy, r) {
    const cols = [CCV.r.hue, CCV.b.hue, CCV.g.hue, CCV.y.hue];
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, -Math.PI / 2 + (i * Math.PI) / 2, (i * Math.PI) / 2); g.closePath(); g.fillStyle = lin(g, 0, cy - r, 0, cy + r, [[0, mix(cols[i], '#ffffff', 0.25)], [1, shade(cols[i], -0.12)]]); g.fill(); }
    g.lineWidth = 3; g.strokeStyle = '#ffffff';
    g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
  }
  function ccFaceV(g, card) {
    const wild = card.c == null; const C = wild ? CCV.w : CCV[card.c];
    const action = card.k !== 'n';
    shellV(g, BORDER_WHITE, C.hue);
    clipPanel(g);
    g.fillStyle = lin(g, 0, PY0, 0, PY0 + PH, [[0, C.light], [0.45, C.hue], [1, C.deep]]); g.fillRect(PX0, PY0, PW, PH);
    // a fine diagonal weave and one soft sheen
    g.save(); g.globalAlpha = 0.08; g.strokeStyle = '#ffffff'; g.lineWidth = 6; for (let i = -300; i < 300; i += 18) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 280, 280); g.stroke(); } g.restore();
    if (wild) { for (const [k, px, py] of [['r', 30, 40], ['b', 170, 40], ['y', 30, 240], ['g', 170, 240]]) { g.fillStyle = rad(g, px, py, 2, 90, [[0, rgba(CCV[k].hue, 0.55)], [1, rgba(CCV[k].hue, 0)]]); g.fillRect(PX0, PY0, PW, PH); } }
    else { g.save(); g.globalAlpha = 0.1; g.fillStyle = '#ffffff'; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) { suitPath(g, card.c, 22 + c * 40 + (r % 2) * 20, 20 + r * 42, 8); g.fill(); } g.restore(); }
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(PX0, 170); g.lineTo(PX0 + PW, 70); g.lineTo(PX0 + PW, 110); g.lineTo(PX0, 210); g.fill();
    finishPanel(g, true);
    const cx = 100; const cy = action ? 120 : 140; const R = action ? 56 : 63;
    // emblem: a glossy white gem with a coloured core ring
    g.save(); g.shadowColor = 'rgba(0,0,0,0.38)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    circle(g, cx, cy, R); g.fillStyle = '#ffffff'; g.fill(); g.restore();
    circle(g, cx, cy, R); g.fillStyle = rad(g, cx - R * 0.3, cy - R * 0.4, 2, R * 1.3, [[0, '#ffffff'], [0.7, '#f5f1fa'], [1, '#dcd5e8']]); g.fill();
    g.lineWidth = 3.5; g.strokeStyle = LINE; g.stroke();
    circle(g, cx, cy, R - 6); g.lineWidth = 2; g.strokeStyle = rgba(C.hue, 0.55); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (wild) {
      pie(g, cx, cy, R - 10);
      circle(g, cx, cy, R - 10); g.lineWidth = 2.6; g.strokeStyle = LINE; g.stroke();
      if (card.k === 'w4') ccIcon(g, 'w4', cx, cy, 0.95, '#ffffff');
      if (card.k === 'swap') ccIcon(g, 'swap', cx, cy, 1, '#ffffff');
    } else if (card.k === 'n') {
      g.font = `800 112px ${DF}`;
      g.save(); g.fillStyle = rgba(C.deep, 0.35); g.fillText(String(card.v), cx + 3, cy + 15); g.restore();
      g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = LINE; g.strokeText(String(card.v), cx, cy + 11);
      g.fillStyle = lin(g, 0, cy - 40, 0, cy + 50, [[0, C.light], [0.5, C.hue], [1, C.deep]]); g.fillText(String(card.v), cx, cy + 11);
      if (card.v === 6 || card.v === 9) { rrect(g, cx - 20, cy + 47, 40, 7, 3.5); inkFill(g, C.hue, 2.6); }
    } else ccIcon(g, card.k, cx, cy, 1, C.hue);
    // gloss on the emblem
    g.save(); circle(g, cx, cy, R - 2); g.clip(); g.beginPath(); g.ellipse(cx - R * 0.2, cy - R * 0.62, R * 0.7, R * 0.28, -0.25, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill(); g.restore();
    // corners
    const cornerTL = (x, y) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (card.k === 'n') { g.font = `800 60px ${DF}`; inkText(g, String(card.v), x + 2, y + 8, '#ffffff', 8); }
      else if (wild) { rrect(g, x - 15, y - 15, 30, 30, 7); g.save(); g.clip(); pie(g, x, y, 22); g.restore(); rrect(g, x - 15, y - 15, 30, 30, 7); g.lineWidth = 2.6; g.strokeStyle = LINE; g.stroke(); }
      else ccIcon(g, card.k, x + 2, y + 2, 0.55, '#ffffff', 5);
      if (!wild) { suitPath(g, card.c, x + 2, y + 44, 10); g.lineWidth = 2.6; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); g.fillStyle = '#ffffff'; g.fill(); }
    };
    cornerTL(36, 40);
    if (!action) { g.save(); g.translate(VW, VH); g.rotate(Math.PI); cornerTL(36, 40); g.restore(); }
    else {
      const label = TT.text && TT.text.ccShort ? TT.text.ccShort(card) : card.k;
      g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
      rrect(g, 24, 210, 152, 44, 13); g.fillStyle = lin(g, 0, 210, 0, 254, [[0, '#3a2f4d'], [1, '#1e1730']]); g.fill(); g.restore();
      rrect(g, 24, 210, 152, 44, 13); g.lineWidth = 2.6; g.strokeStyle = LINE; g.stroke();
      rrect(g, 27, 213, 146, 38, 10); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.3)'; g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; fitSize(g, label, 134, 28, 800, 14, DF);
      g.fillStyle = '#ffffff'; g.fillText(label, 100, 235);
    }
  }

  // ---------------------------------------------------------------- card backs
  function pawPrint(g, x, y, s) { ell(g, x, y + 3 * s, 5 * s, 4 * s); g.fill(); for (const [dx, dy] of [[-5, -3], [-1.8, -6], [1.8, -6], [5, -3]]) { ell(g, x + dx * s, y + dy * s, 1.8 * s, 2.2 * s); g.fill(); } }
  function backV(g, key) {
    const B = BACKS[key] || BACKS.classic;
    shellV(g, [[0, mix(B.c, '#ffffff', 0.5)], [0.5, B.c], [1, shade(B.c, -0.3)]], B.a);
    clipPanel(g);
    g.fillStyle = rad(g, 100, 140, 10, 170, [[0, B.b], [1, shade(B.a, -0.3)]]); g.fillRect(PX0, PY0, PW, PH);
    g.fillStyle = rgba(B.c, 0.12);
    for (let row = 0; row < 12; row++) for (let col = 0; col < 7; col++) pawPrint(g, 24 + col * 26 + (row % 2) * 13, 26 + row * 24, 0.9);
    finishPanel(g, true);
    rrect(g, 20, 20, VW - 40, VH - 40, 8); g.lineWidth = 2; g.strokeStyle = rgba(B.c, 0.85); g.stroke();
    rrect(g, 25, 25, VW - 50, VH - 50, 5); g.lineWidth = 1; g.strokeStyle = rgba(B.c, 0.5); g.stroke();
    // medallion: a cat-eared badge with the monogram
    const cx = 100; const cy = 146;
    g.save(); rrect(g, 26, 26, VW - 52, VH - 52, 5); g.clip(); sunburst(g, cx, cy, 18, rgba(B.c, 0.08), 0); g.fillStyle = rad(g, cx, cy, 20, 110, [[0, rgba(B.c, 0.25)], [1, rgba(B.c, 0)]]); g.fillRect(0, 0, VW, VH); g.restore();
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(cx + side * 40, cy - 30); g.lineTo(cx + side * 44, cy - 72); g.lineTo(cx + side * 12, cy - 50); g.closePath(); g.fillStyle = lin(g, 0, cy - 72, 0, cy - 30, [[0, mix(B.c, '#ffffff', 0.4)], [1, shade(B.c, -0.25)]]); g.fill(); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); }
    g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 10; g.shadowOffsetY = 4; circle(g, cx, cy, 52); g.fillStyle = lin(g, 0, cy - 52, 0, cy + 52, [[0, mix(B.c, '#ffffff', 0.45)], [0.5, B.c], [1, shade(B.c, -0.35)]]); g.fill(); g.restore();
    circle(g, cx, cy, 52); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    circle(g, cx, cy, 43); g.fillStyle = rad(g, cx, cy - 10, 4, 48, [[0, B.b], [1, B.a]]); g.fill(); g.lineWidth = 2.5; g.strokeStyle = LINE; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 46px ${DF}`; inkText(g, 'TT', cx, cy + 6, B.c, 6);
    g.save(); circle(g, cx, cy, 50); g.clip(); g.beginPath(); g.ellipse(cx - 12, cy - 34, 34, 12, -0.3, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill(); g.restore();
    for (const [x, y] of [[36, 36], [164, 36], [36, 244], [164, 244]]) sparkleStar(g, x, y, 6, rgba(B.c, 0.9));
  }

  // public: draw into any 2D context, in a w x h box
  function drawCard(g, game, card, faceUp, backKey, w, h) {
    g.save(); g.scale(w / VW, h / VH);
    if (!faceUp || !card) backV(g, backKey);
    else if (game === 'cc') ccFaceV(g, card);
    else if (game === 'bc') bcFaceV(g, card);
    else if (TT.art.faces && TT.art.faces[game]) TT.art.faces[game](g, card, VW, VH);
    g.restore();
  }
  function cardTex(game, card, faceUp, backKey, pxW) {
    const w = Math.max(8, Math.round(pxW)); const h = Math.round(w * 1.4);
    const c = newCanvas(w, h); const g = c.getContext('2d');
    if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    drawCard(g, game, card, faceUp, backKey, w, h);
    return c;
  }
  const vec = { VW, VH, VF, DF, LINE, mix, rgba, rrect, setFont, fitSize, wrapText, inkText, inkFill, inkStroke, circle, ell, arrowHead, star, lin, rad, cel, linen, innerShadow, shellV, clipPanel, finishPanel, drawCat, FURS, pawPad, heart, heartShaded, miniCard, setMark, sparkleStar, sunburst, suitPath, medallion, BORDER_CREAM, BORDER_WHITE, PX0, PY0, PW, PH, PR, puff, yarnBall };

  TT.art = { PX, INK, CREAM, SUIT, FUR, BACKS, AVATARS, BCK, W, H, ccFace, bcFace, cardBack, avatar, catHead, catBody, accessory, text, textW, dither, shade, sparkle, bcIcon, drawCard, cardTex, vec, faces: {}, canvasFactory: null };
})(typeof window !== 'undefined' ? window : globalThis);
