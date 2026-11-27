/* Canvas table renderer: card sprites with spring physics, layout, input, particles and banners.
   It only reads match state; every rule decision goes through the controller (app.js). */
(function (G) {
  const TT = G.TT; const ART = TT.art;
  const T = {
    cv: null, g: null, W: 0, H: 0, dpr: 1, M: null, sp: new Map(), tex: new Map(), parts: [], floats: [], banners: [], rings: [],
    shake: 0, ptr: { x: -1, y: -1, down: false, id: null, sx: 0, sy: 0, moved: false, type: 'mouse', t0: 0 }, hover: null, drag: null,
    scroll: 0, scrollMax: 0, L: {}, cb: {}, avTex: new Map(), time: 0, last: 0, opts: { motion: 'full', hints: true, back: 'classic', fast: false },
    bubbles: {}, statusFx: {}, spawn: new Map(), spawnDefault: false, deckPulse: 0, matTex: null, matKey: '', fontReady: false, longPress: null,
  };
  const HIDDEN = { k: 'hidden', c: null, v: -1, cat: -1, hidden: true }; // a card this seat may not see
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const MOD = !!TT.modern;
  // canvas label font: VT323 in the pixel look, rounded Baloo 2 in the modern look (sized down: VT323 runs small)
  const RET = !!TT.retro;
  const PF = (size, w) => MOD ? `${w || 700} ${Math.round(size * 0.76)}px "Baloo 2", "Be Vietnam Pro", sans-serif` : RET ? `${w || 800} ${Math.round(size * 0.72)}px "Be Vietnam Pro", sans-serif` : `${size}px VT323, monospace`;
  function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  const hash = (n) => { let x = Math.imul(n + 0x9e37, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

  function init(cv, cb) {
    T.cv = cv; T.g = cv.getContext('2d'); T.cb = cb || {};
    resize();
    G.addEventListener('resize', resize);
    cv.addEventListener('pointerdown', onDown); G.addEventListener('pointermove', onMove); G.addEventListener('pointerup', onUp); G.addEventListener('pointercancel', onCancel);
    cv.addEventListener('wheel', (e) => { if (T.scrollMax > 0) { T.scroll = clamp(T.scroll + (e.deltaY || e.deltaX), 0, T.scrollMax); e.preventDefault(); } }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { T.fontReady = true; T.tex.clear(); });
    requestAnimationFrame(frame);
  }
  function resize() {
    T.dpr = Math.min(3, G.devicePixelRatio || 1);
    T.W = G.innerWidth; T.H = G.innerHeight;
    T.cv.width = Math.round(T.W * T.dpr); T.cv.height = Math.round(T.H * T.dpr);
    T.cv.style.width = T.W + 'px'; T.cv.style.height = T.H + 'px';
    layout();
  }
  // ---------- layout ----------
  function layout() {
    const W = T.W; const H = T.H; const L = T.L;
    const small = Math.min(W, H);
    // phones held upright have spare height, so cards get bigger there and their text stays readable
    const desired = H > W * 1.1 ? clamp(Math.min(W / 4.9, H / 7.2), 50, 112) : clamp(Math.min(W / 7.4, H / 5.6), 50, 112);
    // integer device-pixel scale per art pixel keeps cards crisp
    const k = Math.max(1, Math.round((desired * T.dpr) / ART.W));
    L.k = k; L.cw = (ART.W * k) / T.dpr; L.ch = (ART.H * k) / T.dpr;
    L.top = 58; L.safeB = 8;
    L.handY = H - L.ch * 0.5 - L.safeB - 6 - (H > W * 1.1 ? L.ch * 0.07 : 0);
    L.handTop = L.handY - L.ch * 0.62;
    L.cx = W / 2;
    L.av = clamp(small * 0.11, 40, 64);
    L.portrait = H > W * 1.1;
    L.wide = W >= 600;
    // the viewer's own portrait sits in the bottom-left corner on wide screens; the hand uses the rest
    L.handL = L.wide ? 16 + L.av * 1.3 : 8; L.handR = W - 8;
    if (L.portrait) {
      L.seatTop = L.top + L.av * 0.55 + 10;
      L.seatsBottom = L.seatTop + L.av * 1.0 + 44;
      L.cy = L.seatsBottom + Math.max(L.ch * 0.8, (L.handTop - L.seatsBottom - 170) / 2);
    } else L.cy = L.top + (L.handTop - L.top) * 0.56;
    L.rx = Math.min(W * 0.4, W / 2 - L.av * 1.1);
    L.ry = Math.max(70, (L.cy - L.top - L.av * 0.9));
    L.deckX = L.cx - L.cw * 0.85; L.discX = L.cx + L.cw * 0.85; L.pileY = L.cy;
    T.matKey = '';
  }
  function seatPos(seatIdx) {
    const M = T.M; const L = T.L; const n = M.seats.length; const v = M.viewer;
    const rel = (seatIdx - v + n) % n;
    if (rel === 0) return { x: 16 + L.av * 0.6, y: T.H - L.av * 0.6 - 30, me: true, hidden: !L.wide };
    const k = n - 1; const i = rel - 1;
    if (L.portrait) {
      // an arch across the top: the next player in turn order on the left
      const margin = L.av * 0.62 + 6; const t = k === 1 ? 0.5 : i / (k - 1);
      const x = k === 1 ? L.cx : margin + t * (T.W - margin * 2);
      let y = L.seatTop + (1 - Math.sin(Math.PI * t)) * L.av * 0.8;
      if (k > 5 && i % 2 === 1) y += L.av * 0.95; // zigzag so crowded tables still fit
      return { x, y, me: false };
    }
    let a;
    if (k === 1) a = -Math.PI / 2;
    else { const span = Math.PI * 1.08; const start = -Math.PI / 2 - span / 2; a = start + (i / (k - 1)) * span; }
    // clockwise around the table (left -> top -> right) matches play direction 1
    const x = L.cx + Math.cos(a) * L.rx; let y = L.cy + Math.sin(a) * L.ry;
    y = Math.max(L.top + L.av * 0.6, y);
    return { x, y, a, me: false };
  }
  // ---------- textures ----------
  function faceKey(card) { return T.M.game === 'cc' ? 'c' + card.c + card.k + card.v : 'b' + TT.bc.kindKey(card); }
  function texFor(card, faceUp) {
    const k = T.L.k;
    const key = (faceUp ? faceKey(card) : 'back:' + T.opts.back) + '@' + k + (T.fontReady ? 'f' : '');
    let t = T.tex.get(key); if (t) return t;
    t = ART.cardTex(T.M.game, card, faceUp, T.opts.back, ART.W * k);
    T.tex.set(key, t); return t;
  }
  // Boom Cats face text: the function word in the header, the how-to on the plate, the card's own name at the foot
  function fitFont(g, fam, str, maxW, maxS, minS) { let s = maxS; g.font = fam === 'pix' ? PF(s) : `600 ${s}px "Be Vietnam Pro", sans-serif`; while (g.measureText(str).width > maxW && s > minS) { s -= 0.5; g.font = fam === 'pix' ? PF(s) : `600 ${s}px "Be Vietnam Pro", sans-serif`; } return s; }
  function wrapLines(g, str, maxW) {
    const words = str.split(' '); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur); return lines;
  }
  function avTex(key) { let t = T.avTex.get(key); if (!t) { t = MOD && ART.avatarV ? ART.avatarV(key, 160) : ART.avatar(key).toCanvas(4); T.avTex.set(key, t); } return t; }

  // ---------- targets ----------
  function computeTargets() {
    const M = T.M; const st = M.state; const L = T.L; const tg = new Map(); const v = M.viewer;
    const cw = L.cw; const ch = L.ch;
    // deck
    const deck = st.deck; const dn = deck.length;
    for (let i = 0; i < dn; i++) {
      const depth = dn - 1 - i; const vis = depth < 6;
      tg.set(deck[i], { x: L.deckX - Math.min(depth, 5) * 0.8, y: L.pileY - Math.min(depth, 5) * 1.4, r: 0, s: 1, face: 0, a: vis ? 1 : 0, z: 100 - depth, zone: 'deck' });
    }
    // discard
    const disc = st.discard; const dl = disc.length;
    for (let i = 0; i < dl; i++) {
      const depth = dl - 1 - i; const id = disc[i];
      const jx = (hash(id * 7) - 0.5) * cw * 0.22; const jy = (hash(id * 13) - 0.5) * ch * 0.16; const jr = (hash(id * 3) - 0.5) * 0.5;
      tg.set(id, { x: L.discX + jx, y: L.pileY + jy, r: jr, s: 1, face: 1, a: depth < 12 ? 1 : 0, z: 200 + i, zone: 'discard' });
    }
    if (st.removed) for (const id of st.removed) tg.set(id, { x: L.deckX, y: L.pileY, r: 0, s: 1, face: 0, a: 0, z: 0, zone: 'gone' });
    // reaction window: show the played cards big in the middle
    if (M.game === 'bc' && st.react) {
      const cs = st.react.cards; const n = cs.length;
      cs.forEach((id, i) => tg.set(id, { x: L.cx + (i - (n - 1) / 2) * cw * 0.55, y: L.pileY - ch * 0.05, r: (i - (n - 1) / 2) * 0.08, s: 1.18, face: 1, a: 1, z: 900 + i, zone: 'react' }));
    }
    if (M.game === 'bc' && st.defuse) tg.set(st.defuse.bomb, { x: L.cx, y: L.pileY - ch * 0.1, r: Math.sin(T.time * 9) * 0.06, s: 1.25, face: 1, a: 1, z: 950, zone: 'held' });
    // hands
    st.players.forEach((pl, p) => {
      if (p === v) return;
      const sp = seatPos(p); const n = pl.hand.length;
      if (L.portrait) { // narrow screens: hands tuck behind the portrait, the badge shows the count
        pl.hand.forEach((id, i) => tg.set(id, { x: sp.x + (i - (n - 1) / 2) * 1.5, y: sp.y + 4, r: 0, s: 0.3, face: 0, a: 1, z: 300 + i, zone: 'opp', owner: p }));
        return;
      }
      const sc = 0.42;
      const spread = Math.min(cw * sc * 0.5, (cw * 2.4) / Math.max(1, n));
      const dirx = L.cx - sp.x; const diry = L.cy - sp.y; const dl2 = Math.hypot(dirx, diry) || 1;
      const ox = sp.x + (dirx / dl2) * (L.av * 0.95); const oy = sp.y + (diry / dl2) * (L.av * 0.95);
      pl.hand.forEach((id, i) => {
        const t = i - (n - 1) / 2;
        tg.set(id, { x: ox + t * spread, y: oy + Math.abs(t) * 0.6, r: t * 0.05, s: sc, face: 0, a: 1, z: 300 + i, zone: 'opp', owner: p });
      });
    });
    // viewer hand
    const hand = orderedHand();
    const n = hand.length; const L2 = T.L;
    const maxW = L.handR - L.handL;
    let spacing = n > 1 ? Math.min(cw * 0.78, (maxW - cw) / (n - 1)) : 0;
    const minSp = cw * 0.4;
    let total = cw + spacing * (n - 1);
    T.scrollMax = 0;
    if (spacing < minSp) { spacing = minSp; total = cw + spacing * (n - 1); T.scrollMax = Math.max(0, total - maxW); }
    T.scroll = clamp(T.scroll, 0, T.scrollMax);
    const startX = (L.handL + L.handR) / 2 - Math.min(total, maxW) / 2 + cw / 2 - T.scroll;
    const covered = M.covered;
    const playable = T.cb.playableSet ? T.cb.playableSet() : null;
    const sel = M.selected || new Set();
    hand.forEach((id, i) => {
      const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      const fan = T.scrollMax > 0 ? 0 : 1;
      let x = startX + i * spacing; let y = L2.handY + t * t * ch * 0.09 * fan; let r = t * 0.12 * fan; let s = 1; let z = 1000 + i;
      const isHover = T.hover === id && !T.drag; const isSel = sel.has(id);
      if (playable && !covered && T.opts.hints && playable.has(id)) y -= ch * 0.06;
      if (isSel) { y -= ch * 0.3; s = 1.1; r *= 0.3; z = 2000 + i; } // a chosen card comes to the front so its how-to text can be read
      if (isHover) { y -= ch * 0.26; s = 1.12; r *= 0.3; z = 3000; }
      tg.set(id, { x, y, r, s, face: covered ? 0 : 1, a: 1, z, zone: 'hand', idx: i });
    });
    if (T.drag && tg.has(T.drag.id)) { const t = tg.get(T.drag.id); t.x = T.ptr.x - T.drag.ox; t.y = T.ptr.y - T.drag.oy; t.s = 1.15; t.z = 5000; t.r = clamp(T.drag.vx * 0.004, -0.35, 0.35); }
    return tg;
  }
  function orderedHand() {
    const M = T.M; const hand = M.state.players[M.viewer].hand;
    let ord = M.handOrder[M.viewer] || [];
    const hs = new Set(hand);
    ord = ord.filter((id) => hs.has(id));
    const os = new Set(ord);
    for (const id of hand) if (!os.has(id)) ord.push(id);
    M.handOrder[M.viewer] = ord;
    return ord;
  }

  // ---------- sprites / physics ----------
  function syncSprites(dt) {
    const tg = computeTargets(); T.targets = tg;
    const stiff = T.opts.motion === 'reduced' ? 900 : T.opts.fast ? 420 : 240; const damp = T.opts.motion === 'reduced' ? 60 : T.opts.fast ? 34 : 24;
    for (const [id, t] of tg) {
      let s = T.sp.get(id);
      if (!s) {
        // online: cards that appear from hidden places fly in from where they came from
        let h = T.spawn.get(id); T.spawn.delete(id);
        if (!h && T.spawnDefault && (t.zone === 'hand' || t.zone === 'opp')) h = { x: T.L.deckX, y: T.L.pileY, face: 0, s: 1 };
        s = { id, x: h ? h.x : t.x, y: h ? h.y : t.y, r: t.r, s: h && h.s != null ? h.s : t.s, face: h && h.face != null ? h.face : t.face, a: t.a, vx: 0, vy: 0, vr: 0, vs: 0, z: t.z, delay: 0 };
        T.sp.set(id, s);
      }
      s.z = t.z; s.zone = t.zone; s.owner = t.owner; s.idx = t.idx;
      if (s.delay > 0) { s.delay -= dt; continue; }
      const ax = (t.x - s.x) * stiff - s.vx * damp; const ay = (t.y - s.y) * stiff - s.vy * damp;
      s.vx += ax * dt; s.vy += ay * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      const sway = clamp(s.vx * 0.0009, -0.3, 0.3);
      const ar = (t.r + sway - s.r) * stiff - s.vr * damp; s.vr += ar * dt; s.r += s.vr * dt;
      const as = (t.s - s.s) * stiff * 1.2 - s.vs * damp; s.vs += as * dt; s.s += s.vs * dt;
      s.face += (t.face - s.face) * Math.min(1, dt * 9);
      s.a += (t.a - s.a) * Math.min(1, dt * 8);
      if (T.opts.motion === 'reduced') { s.x = lerp(s.x, t.x, 0.5); s.y = lerp(s.y, t.y, 0.5); }
    }
    for (const id of T.sp.keys()) if (!tg.has(id)) T.sp.delete(id);
  }
  function drawCard(g, s) {
    if (s.a < 0.03) return;
    const L = T.L; const M = T.M; const card = M.state.cards[s.id] || HIDDEN;
    const flip = Math.cos(s.face * Math.PI); // 1 back .. -1 face
    const showFace = flip < 0 && card !== HIDDEN;
    const sx = Math.abs(flip) * s.s; const sy = s.s;
    if (sx < 0.02) return;
    g.save();
    g.globalAlpha = s.a;
    g.translate(s.x, s.y); g.rotate(s.r); g.scale(sx, sy);
    const w = L.cw; const h = L.ch;
    // shadow
    const lifted = s.zone === 'hand' && (T.hover === s.id || (M.selected && M.selected.has(s.id)));
    g.fillStyle = 'rgba(5,4,12,0.35)';
    const off = lifted || s.z >= 5000 ? 10 : 3;
    g.fillRect(-w / 2 + off * 0.6, -h / 2 + off, w, h);
    g.imageSmoothingEnabled = true;
    g.drawImage(texFor(card, showFace), -w / 2, -h / 2, w, h);
    // states on the viewer's hand
    if (s.zone === 'hand' && showFace) {
      const playable = T.cb.playableSet ? T.cb.playableSet() : null;
      if (playable && T.opts.hints && !M.covered) {
        if (playable.has(s.id)) { g.strokeStyle = 'rgba(255,224,122,' + (0.55 + 0.35 * Math.sin(T.time * 5)) + ')'; g.lineWidth = 3; g.strokeRect(-w / 2 - 1.5, -h / 2 - 1.5, w + 3, h + 3); }
        else if (T.cb.isMyTurn && T.cb.isMyTurn()) { g.fillStyle = 'rgba(10,8,20,0.38)'; g.fillRect(-w / 2, -h / 2, w, h); }
      }
      if (M.selected && M.selected.has(s.id)) { g.strokeStyle = '#5fd3e8'; g.lineWidth = 3; g.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4); }
    }
    g.restore();
  }

  // ---------- mat & table furniture ----------
  function drawMat(g) {
    const L = T.L;
    if (MOD) { // a soft felt oval with a lighter centre and a thin gold rim
      const x = L.cx; const y = L.cy; const rx = L.rx * 1.02; const ry = L.ry * 0.72;
      const tint = T.M.game === 'cc' ? ['rgba(70,110,210,0.30)', 'rgba(20,34,84,0.35)'] : ['rgba(200,90,50,0.26)', 'rgba(70,20,12,0.35)'];
      g.save(); g.translate(x, y); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, -rx * 0.15, rx * 0.1, 0, 0, rx); gr.addColorStop(0, tint[0]); gr.addColorStop(1, tint[1]);
      g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fillStyle = gr; g.fill();
      g.lineWidth = 2 * rx / ry; g.strokeStyle = 'rgba(255,214,130,0.18)'; g.stroke();
      g.restore(); return;
    } const key = T.W + 'x' + T.H + T.M.game + (T.M.theme || '');
    if (T.matKey !== key) {
      const px = 4; const w = Math.ceil(L.rx * 2.1 / px); const h = Math.ceil(L.ry * 1.5 / px);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const cg = c.getContext('2d');
      const img = cg.createImageData(w, h);
      const tint = T.M.game === 'cc' ? [12, 14, 38] : [32, 12, 10];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x - w / 2) / (w / 2); const dy = (y - h / 2) / (h / 2); const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const edge = d > 0.86 ? 1 : 0; const dith = ART.dither(x, y, clamp((d - 0.55) * 2.2, 0, 1));
        const o = (y * w + x) * 4; const base = edge ? 0.0 : dith ? 0.55 : 0.75;
        img.data[o] = tint[0]; img.data[o + 1] = tint[1]; img.data[o + 2] = tint[2]; img.data[o + 3] = Math.round(255 * base * 0.85);
        if (edge && ART.dither(x, y, 0.5)) img.data[o + 3] = 90;
      }
      cg.putImageData(img, 0, 0);
      T.matTex = c; T.matKey = key;
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(T.matTex, L.cx - L.rx * 1.05, L.cy - L.ry * 0.75, L.rx * 2.1, L.ry * 1.5);
  }
  function pixText(g, str, x, y, size, color, align, outline) {
    g.font = PF(size); g.textAlign = align || 'center'; g.textBaseline = 'middle';
    if (MOD) {
      if (outline !== false) { g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.2); g.strokeStyle = 'rgba(8,10,18,0.78)'; g.strokeText(str, x, y); }
      g.fillStyle = color; g.fillText(str, x, y); return;
    }
    if (outline !== false) { g.fillStyle = 'rgba(10,8,18,0.92)'; for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2]]) g.fillText(str, x + ox, y + oy); }
    g.fillStyle = color; g.fillText(str, x, y);
  }
  function drawDirection(g) {
    const M = T.M; const L = T.L; const st = M.state;
    if (M.game !== 'cc') return;
    const dir = st.dir; const n = 10; const rx = L.cw * 1.9; const ry = L.ch * 0.95;
    const col = ART.SUIT[st.color] ? ART.SUIT[st.color].base : '#f4ead2';
    T.dirAngle = (T.dirAngle || 0) + dir * 0.006 * (T.opts.motion === 'reduced' ? 0 : 1);
    g.save(); g.fillStyle = col; g.globalAlpha = 0.75;
    for (let i = 0; i < n; i++) {
      const a = T.dirAngle + (i / n) * Math.PI * 2; const x = L.cx + Math.cos(a) * rx; const y = L.pileY + Math.sin(a) * ry;
      const ta = a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(ta);
      if (MOD) { g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, -5); g.lineTo(-1, 0); g.lineTo(-3, 5); g.closePath(); g.fill(); }
      else { g.fillRect(-3, -1, 4, 3); g.fillRect(1, -3, 2, 7); g.fillRect(3, -1, 2, 3); }
      g.restore();
    }
    g.restore();
    // active colour gem under the discard
    g.fillStyle = col; const gx = L.discX; const gy = L.pileY + L.ch * 0.62;
    if (MOD) { rr(g, gx - 26, gy - 5, 52, 10, 5); g.fill(); }
    else { g.fillRect(gx - 26, gy - 5, 52, 10); g.fillStyle = 'rgba(10,8,18,0.9)'; g.fillRect(gx - 26, gy + 5, 52, 3); }
    pixText(g, 'MÀU: ' + (ART.SUIT[st.color] ? ART.SUIT[st.color].name.toUpperCase() : '?'), gx, gy + 18, 18, '#f4ead2');
    if (st.pending > 0) pixText(g, 'CỘNG DỒN +' + st.pending, L.cx, L.pileY - L.ch * 0.78, 26, '#ffe07a');
  }
  function drawPilesInfo(g) {
    const M = T.M; const L = T.L; const st = M.state;
    pixText(g, String(st.deck.length), L.deckX, L.pileY + L.ch * 0.62, 20, '#f4ead2');
    if (M.game === 'bc') {
      const bombs = TT.bc.alive(st).length - 1;
      const danger = st.deck.length ? bombs / st.deck.length : 0;
      pixText(g, 'MÈO BÙM: ' + bombs, L.deckX, L.pileY - L.ch * 0.68, 18, danger > 0.25 ? '#ff7a2f' : '#f4ead2');
      if (st.turns > 1 && st.phase !== 'over') pixText(g, 'PHẢI CHƠI ' + st.turns + ' LƯỢT', L.cx, L.pileY + L.ch * 0.95, 22, '#ff9b7a');
    }
    // draw affordance on my turn
    if (T.cb.canDraw && T.cb.canDraw()) {
      const p = 0.5 + 0.5 * Math.sin(T.time * 4);
      g.strokeStyle = `rgba(255,224,122,${0.4 + p * 0.5})`; g.lineWidth = 3;
      if (MOD) { rr(g, L.deckX - L.cw / 2 - 6, L.pileY - L.ch / 2 - 8, L.cw + 10, L.ch + 12, 10); g.stroke(); }
      else g.strokeRect(L.deckX - L.cw / 2 - 6, L.pileY - L.ch / 2 - 8, L.cw + 10, L.ch + 12);
      pixText(g, 'RÚT', L.deckX, M.game === 'bc' ? L.pileY - L.ch * 0.68 - 22 : L.pileY - L.ch * 0.62, 20, '#ffe07a');
    }
  }
  function drawSeats(g) {
    const M = T.M; const L = T.L; const st = M.state;
    M.seats.forEach((seat, p) => {
      const sp = seatPos(p); const pl = st.players[p];
      if (sp.hidden) return;
      const out = pl.out; const cur = T.cb.activeSeats ? T.cb.activeSeats().includes(p) : st.cur === p;
      const size = sp.me ? L.av * 0.95 : L.av; const x = sp.x; const y = sp.y;
      g.save();
      if (out) g.globalAlpha = 0.45;
      if (cur && !out) {
        const pulse = 0.5 + 0.5 * Math.sin(T.time * 6);
        g.fillStyle = `rgba(255,224,122,${0.25 + 0.3 * pulse})`;
        g.beginPath(); g.arc(x, y, size * 0.62 + 4 + pulse * 3, 0, Math.PI * 2); g.fill();
      }
      const bounce = cur ? Math.abs(Math.sin(T.time * 5)) * 3 : 0;
      g.imageSmoothingEnabled = MOD;
      g.drawImage(avTex(seat.avatar), x - size / 2, y - size / 2 - bounce, size, size);
      if (out) { g.globalAlpha = 0.9; pixText(g, 'BỊ LOẠI', x, y, 18, '#ff7a2f'); }
      g.restore();
      // name plate
      const nm = seat.name + (sp.me && M.seats.filter((s) => s.kind === 'human').length < 2 ? '' : '');
      const ny = y + size * 0.62 + 6;
      g.font = PF(18); const tw = g.measureText(nm).width + (MOD ? 18 : 14);
      const nx = clamp(x, tw / 2 + 2, T.W - tw / 2 - 2);
      g.fillStyle = cur ? '#ffe07a' : 'rgba(16,12,26,0.85)';
      if (MOD) { g.fillStyle = cur ? '#ffd166' : 'rgba(12,16,28,0.82)'; rr(g, nx - tw / 2, ny - 10, tw, 20, 10); g.fill(); } else g.fillRect(nx - tw / 2, ny - 9, tw, 18);
      pixText(g, nm, nx, ny, 18, cur ? '#1a1423' : '#f4ead2', 'center', false);
      // tag + count
      const tag = seat.kind === 'bot' ? TT.DIFF_LABEL[seat.prof.diff] : seat.kind === 'remote' ? (seat.auto ? (seat.left ? 'ĐÃ RỜI · MÁY CHƠI' : 'MÁY CHƠI THAY') : seat.online === false ? 'MẤT KẾT NỐI' : 'ONLINE') : sp.me ? '' : 'NGƯỜI';
      if (tag) pixText(g, tag, clamp(x, 34, T.W - 34), ny + 15, 15, seat.kind === 'remote' && (seat.online === false || seat.auto) ? '#ff7a2f' : '#9fb2c8');
      if (!sp.me) {
        const bx = x + size * 0.42; const by = y - size * 0.42;
        if (MOD) { g.fillStyle = M.game === 'cc' && pl.hand.length === 1 ? '#ef5b5b' : '#f5f1e8'; g.beginPath(); g.arc(bx, by, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(10,12,22,0.85)'; g.stroke(); }
        else { g.fillStyle = '#1a1423'; g.fillRect(bx - 12, by - 10, 24, 20); g.fillStyle = M.game === 'cc' && pl.hand.length === 1 ? '#e0464e' : '#f4ead2'; g.fillRect(bx - 10, by - 8, 20, 16); }
        pixText(g, String(pl.hand.length), bx, by, 18, '#1a1423', 'center', false);
      }
      // status effects
      const fx = T.statusFx[p];
      if (fx && fx.until > T.time) {
        const k = clamp((fx.until - T.time) / fx.dur, 0, 1); const sc = 1 + (1 - k) * 0.2;
        g.save(); g.globalAlpha = Math.min(1, k * 2); g.translate(x, y - bounce); g.scale(sc, sc);
        if (fx.kind === 'skip') { g.strokeStyle = '#e0464e'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, size * 0.46, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(-size * 0.32, size * 0.32); g.lineTo(size * 0.32, -size * 0.32); g.stroke(); }
        else if (fx.kind === 'last') pixText(g, 'MỘT LÁ!', 0, -size * 0.75, 24, '#ffe07a');
        else if (fx.kind === 'dizzy') { for (let i = 0; i < 5; i++) { const a = T.time * 4 + (i / 5) * Math.PI * 2; ART && g.fillRect(Math.cos(a) * size * 0.45 - 3, -size * 0.55 + Math.sin(a) * 6 - 3, 6, 6); } }
        else if (fx.kind === 'text') pixText(g, fx.text, 0, -size * 0.8, 22, fx.color || '#ffe07a');
        g.restore();
      }
      if (M.game === 'cc' && st.unsafe === p && !out) pixText(g, 'CHƯA BÁO!', x, y + size * 0.05, 18, '#ff7a2f');
      // speech bubble
      const b = T.bubbles[p];
      if (b && b.until > T.time) {
        g.font = PF(18); const bw = Math.min(220, g.measureText(b.text).width + 16); const bx = clamp(x - bw / 2, 6, T.W - bw - 6); let by = y - size * 0.62 - 36; if (by < L.top + 2) by = y + size * 0.62 + 30;
        if (MOD) { g.fillStyle = '#f5f1e8'; rr(g, bx, by, bw, 24, 12); g.fill(); const tx = clamp(x, bx + 10, bx + bw - 10); g.beginPath(); g.moveTo(tx - 6, by + 23); g.lineTo(tx + 6, by + 23); g.lineTo(tx, by + 31); g.closePath(); g.fill(); }
        else { g.fillStyle = '#f4ead2'; g.fillRect(bx, by, bw, 24); g.fillRect(clamp(x - 4, bx + 4, bx + bw - 12), by + 24, 8, 6);
        g.fillStyle = '#1a1423'; g.fillRect(bx, by + 24, bw, 2); }
        pixText(g, b.text, bx + bw / 2, by + 12, 18, '#1a1423', 'center', false);
      }
    });
  }

  // ---------- effects ----------
  function burst(x, y, colors, n, opts) {
    opts = opts || {}; if (T.opts.motion === 'reduced') n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2; const sp = (opts.speed || 260) * (0.3 + Math.random());
      T.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opts.up || 80), life: (opts.life || 0.8) * (0.6 + Math.random() * 0.6), t: 0, c: colors[i % colors.length], s: (opts.size || 5) * (0.6 + Math.random()), g: opts.gravity == null ? 420 : opts.gravity, kind: opts.kind || 'sq' });
    }
  }
  function smoke(x, y, n) { for (let i = 0; i < n; i++) T.parts.push({ x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 40, vx: (Math.random() - 0.5) * 80, vy: -40 - Math.random() * 60, life: 1.2 + Math.random(), t: 0, c: ['#5d536b', '#8c8299', '#c9c0b0'][i % 3], s: 14 + Math.random() * 18, g: -20, kind: 'puff' }); }
  function stars(x, y, n) { burst(x, y, ['#ffe07a', '#ffffff', '#ff9fcf', '#5fd3e8'], n, { kind: 'star', size: 8, speed: 320, up: 120 }); }
  function banner(text, color, opts) {
    opts = opts || {};
    // one banner at a time: a newer event replaces the older text instead of stacking on it
    T.banners = [{ text, color: color || '#ffe07a', t: 0, dur: opts.dur || 1.1, size: opts.size || 64, sub: opts.sub || '' }];
  }
  function status(p, kind, dur, extra) { T.statusFx[p] = Object.assign({ kind, until: T.time + dur, dur }, extra || {}); }
  function say(p, text, dur) { T.bubbles[p] = { text, until: T.time + (dur || 2.4) }; }
  function ringPulse(x, y, color) { T.rings.push({ x, y, t: 0, c: color }); }
  function shakeIt(a) { if (T.opts.motion !== 'reduced') T.shake = Math.max(T.shake, a); }
  function seatXY(p) { const s = seatPos(p); return { x: s.x, y: s.y }; }
  function pileXY() { return { x: T.L.discX, y: T.L.pileY }; }

  function drawFx(g, dt) {
    for (const p of T.parts) {
      p.t += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.985;
      const k = 1 - p.t / p.life; if (k <= 0) continue;
      g.globalAlpha = Math.min(1, k * 1.5); g.fillStyle = p.c;
      const s = p.kind === 'puff' ? p.s * (1.4 - k * 0.6) : p.s;
      const x = Math.round(p.x); const y = Math.round(p.y);
      if (p.kind === 'star') { g.fillRect(x - s / 2, y - 1, s, 3); g.fillRect(x - 1, y - s / 2, 3, s); }
      else if (p.kind === 'puff') { const q = Math.round(s / 4) * 4; g.fillRect(x - q / 2, y - q / 2, q, q); g.fillRect(x - q / 2 - 4, y - q / 2 + 4, q + 8, q - 8); }
      else if (MOD) { g.beginPath(); g.arc(p.x, p.y, s / 2, 0, Math.PI * 2); g.fill(); }
      else g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    g.globalAlpha = 1;
    T.parts = T.parts.filter((p) => p.t < p.life);
    for (const r of T.rings) { r.t += dt; const k = r.t / 0.6; if (k > 1) continue; g.strokeStyle = r.c; g.globalAlpha = 1 - k; g.lineWidth = 4; g.beginPath(); g.arc(r.x, r.y, 20 + k * 90, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1; T.rings = T.rings.filter((r) => r.t < 0.6);
    let yOff = 0;
    for (const b of T.banners) {
      b.t += dt; const k = b.t / b.dur; if (k > 1) continue;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : k < 0.25 ? 1.1 - ((k - 0.15) / 0.1) * 0.1 : 1;
      const alpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      g.save(); g.globalAlpha = alpha; g.translate(T.L.cx, T.L.cy - T.L.ch * 1.05 + yOff); g.scale(pop, pop);
      const sz = Math.min(b.size, T.W / (b.text.length * 0.62));
      g.font = MOD || RET ? PF(sz, 800) : `${sz}px VT323, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (MOD) { g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 14; g.shadowOffsetY = 4; g.lineJoin = 'round'; g.lineWidth = Math.max(4, sz * 0.12); g.strokeStyle = 'rgba(10,12,22,0.9)'; g.strokeText(b.text, 0, 0); g.shadowColor = 'transparent'; }
      else { g.fillStyle = '#1a1423'; for (let i = 1; i <= 4; i++) g.fillText(b.text, i, i); }
      g.fillStyle = b.color; g.fillText(b.text, 0, 0);
      if (b.sub) pixText(g, b.sub, 0, sz * 0.62, 24, '#f4ead2');
      g.restore(); yOff += b.size * 0.4;
    }
    T.banners = T.banners.filter((b) => b.t < b.dur);
  }

  // ---------- frame ----------
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (T.last || now)) / 1000); T.last = now; T.time += dt;
    const g = T.g; g.setTransform(T.dpr, 0, 0, T.dpr, 0, 0); g.clearRect(0, 0, T.W, T.H);
    if (!T.M || !T.M.state) return;
    let sx = 0; let sy = 0;
    if (T.shake > 0) { sx = (Math.random() - 0.5) * T.shake; sy = (Math.random() - 0.5) * T.shake; T.shake = Math.max(0, T.shake - dt * 40); }
    g.translate(sx, sy);
    drawMat(g);
    drawDirection(g);
    syncSprites(dt);
    drawPilesInfo(g);
    const list = [...T.sp.values()].sort((a, b) => a.z - b.z);
    // opponents' small fans sit under their portraits; everything else (piles, flying cards, the hand) above
    for (const s of list) if (s.zone === 'opp') drawCard(g, s);
    drawSeats(g);
    for (const s of list) if (s.zone !== 'opp') drawCard(g, s);
    drawFx(g, dt);
    if (T.drag && T.drag.overDrop) { g.strokeStyle = 'rgba(95,211,232,0.8)'; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect(T.L.discX - T.L.cw * 0.75, T.L.pileY - T.L.ch * 0.75, T.L.cw * 1.5, T.L.ch * 1.5); g.setLineDash([]); }
    if (T.cb.onFrame) T.cb.onFrame();
  }

  // ---------- input ----------
  function handHit(x, y) {
    const M = T.M; if (!M || M.covered) return null;
    const list = [...T.sp.values()].filter((s) => s.zone === 'hand').sort((a, b) => b.z - a.z);
    for (const s of list) {
      const w = T.L.cw * s.s; const h = T.L.ch * s.s;
      const dx = x - s.x; const dy = y - s.y; const c = Math.cos(-s.r); const sn = Math.sin(-s.r);
      const lx = dx * c - dy * sn; const ly = dx * sn + dy * c;
      if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return s.id;
    }
    return null;
  }
  function deckHit(x, y) { const L = T.L; return Math.abs(x - L.deckX) < L.cw * 0.6 && Math.abs(y - L.pileY) < L.ch * 0.6; }
  function seatHit(x, y) { const M = T.M; if (!M) return null; for (let p = 0; p < M.seats.length; p++) { if (p === M.viewer) continue; const s = seatPos(p); if (Math.hypot(x - s.x, y - s.y) < T.L.av * 0.7) return p; } return null; }
  function overDrop(x, y) { const L = T.L; return y < L.handTop - L.ch * 0.15 || (Math.abs(x - L.discX) < L.cw * 0.9 && Math.abs(y - L.pileY) < L.ch * 0.9); }
  function onDown(e) {
    if (!T.M || T.M.inputLocked) return;
    T.cv.setPointerCapture && T.cv.setPointerCapture(e.pointerId);
    const x = e.clientX; const y = e.clientY;
    Object.assign(T.ptr, { x, y, down: true, sx: x, sy: y, moved: false, type: e.pointerType, t0: performance.now(), lastX: x });
    T.ptr.id = handHit(x, y);
    T.ptr.scroll0 = T.scroll; T.ptr.mode = null;
    if (T.ptr.id != null && e.pointerType !== 'mouse') {
      T.hover = T.ptr.id;
      clearTimeout(T.longPress); const id = T.ptr.id;
      T.longPress = setTimeout(() => { if (T.ptr.down && !T.ptr.moved && T.cb.onInspect) T.cb.onInspect(id); }, 520);
    }
    if (TT.audio) TT.audio.resume();
  }
  function onMove(e) {
    const x = e.clientX; const y = e.clientY;
    const vx = (x - (T.ptr.lastX == null ? x : T.ptr.lastX)) * 60; T.ptr.lastX = x;
    T.ptr.x = x; T.ptr.y = y;
    if (!T.M) return;
    if (T.ptr.down) {
      const dx = x - T.ptr.sx; const dy = y - T.ptr.sy;
      if (!T.ptr.moved && Math.hypot(dx, dy) > 7) {
        T.ptr.moved = true; clearTimeout(T.longPress);
        if (T.scrollMax > 0 && Math.abs(dx) > Math.abs(dy) * 1.2) T.ptr.mode = 'scroll';
        else if (T.ptr.id != null && T.cb.canDrag && T.cb.canDrag(T.ptr.id)) {
          const s = T.sp.get(T.ptr.id);
          T.ptr.mode = 'drag'; T.drag = { id: T.ptr.id, ox: T.ptr.sx - s.x, oy: T.ptr.sy - s.y, vx: 0 };
          if (T.cb.onDragStart) T.cb.onDragStart(T.ptr.id);
        } else if (T.scrollMax > 0) T.ptr.mode = 'scroll';
      }
      if (T.ptr.mode === 'scroll') T.scroll = clamp(T.ptr.scroll0 - dx, 0, T.scrollMax);
      if (T.drag) { T.drag.vx = vx; T.drag.overDrop = overDrop(x, y); }
    } else if (e.pointerType === 'mouse') {
      const h = handHit(x, y);
      if (h !== T.hover) { T.hover = h; if (h != null && TT.audio) TT.audio.play('hover'); clearTimeout(T.longPress); if (h != null) T.longPress = setTimeout(() => { if (T.hover === h && T.cb.onInspect) T.cb.onInspect(h, true); }, 900); else if (T.cb.onInspectEnd) T.cb.onInspectEnd(); }
      T.cv.style.cursor = h != null || deckHit(x, y) || seatHit(x, y) != null ? 'pointer' : 'default';
    }
  }
  function onUp(e) {
    if (!T.ptr.down) return;
    T.ptr.down = false; clearTimeout(T.longPress);
    const x = e.clientX; const y = e.clientY;
    if (T.ptr.type !== 'mouse') T.hover = null;
    if (T.drag) {
      const id = T.drag.id; const over = overDrop(x, y); T.drag = null;
      if (over) T.cb.onDrop && T.cb.onDrop(id);
      else reorder(id, x);
      return;
    }
    if (T.ptr.moved) return;
    if (T.ptr.id != null) { T.cb.onCardTap && T.cb.onCardTap(T.ptr.id); return; }
    if (deckHit(x, y)) { T.cb.onDeckTap && T.cb.onDeckTap(); return; }
    const s = seatHit(x, y); if (s != null) { T.cb.onSeatTap && T.cb.onSeatTap(s); return; }
    T.cb.onEmptyTap && T.cb.onEmptyTap();
  }
  function onCancel() { T.ptr.down = false; T.drag = null; clearTimeout(T.longPress); }
  function reorder(id, x) {
    const M = T.M; const ord = M.handOrder[M.viewer]; if (!ord) return;
    const hand = [...T.sp.values()].filter((s) => s.zone === 'hand' && s.id !== id).sort((a, b) => a.x - b.x);
    let idx = hand.findIndex((s) => s.x > x); if (idx < 0) idx = hand.length;
    const rest = hand.map((s) => s.id); rest.splice(idx, 0, id);
    M.handOrder[M.viewer] = rest;
  }

  function setMatch(M) { T.M = M; T.sp.clear(); T.spawn.clear(); T.parts = []; T.banners = []; T.bubbles = {}; T.statusFx = {}; T.scroll = 0; T.drag = null; T.hover = null; layout(); }
  // deal animation: start all hand cards at the deck with staggered delay
  function dealIn() {
    if (!T.M) return; computeTargets();
    const st = T.M.state; let i = 0;
    const order = [];
    const n = st.players.length; const mx = Math.max(...st.players.map((p) => p.hand.length));
    for (let r = 0; r < mx; r++) for (let p = 0; p < n; p++) if (st.players[p].hand[r] != null) order.push(st.players[p].hand[r]);
    const gap = T.opts.motion === 'reduced' ? 0.005 : T.opts.fast ? 0.025 : 0.05;
    syncSprites(0);
    for (const id of order) { const s = T.sp.get(id); if (!s) continue; s.x = T.L.deckX; s.y = T.L.pileY; s.face = 0; s.r = 0; s.s = 1; s.delay = i * gap; i++; }
    for (const id of st.discard) { const s = T.sp.get(id); if (s) { s.x = T.L.deckX; s.y = T.L.pileY; s.face = 0; s.delay = i * gap + 0.1; } }
    return i * gap;
  }
  // render a card face to a standalone canvas (for menus, modals and detail views)
  // k = CSS pixels per art unit (a card is 40k x 56k CSS px); drawn at the device pixel ratio so it stays sharp
  function cardCanvas(game, card, k, faceUp, backKey) {
    const dpr = Math.min(3, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
    const out = ART.cardTex(game, card, faceUp !== false, backKey || T.opts.back, ART.W * (k || 3) * dpr);
    out.className = 'cardcv'; out.style.width = ART.W * (k || 3) + 'px'; out.style.height = ART.H * (k || 3) + 'px';
    return out;
  }

  TT.table = { init, setMatch, burst, smoke, stars, banner, status, say, ringPulse, shakeIt, seatXY, pileXY, dealIn, cardCanvas, avTex, layout, state: T, opts: T.opts, texClear: () => T.tex.clear() };
})(window);
