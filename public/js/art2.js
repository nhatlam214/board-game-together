/* Card faces for the newer games, drawn with the same vector kit as Color Clash / Boom Cats:
   a standard 52-card deck (Poker, Xì dách) with cat court cards, and the Ma sói role cards. */
(function (G) {
  const TT = G.TT; const V = TT.art.vec;
  const { VW, VH, DF, VF, LINE, mix, rgba, rrect, setFont, fitSize, wrapText, inkText, inkFill, inkStroke, circle, ell, star, lin, rad, cel, shellV, clipPanel, finishPanel, drawCat, heart, sparkleStar, sunburst, BORDER_CREAM, BORDER_WHITE, PX0, PY0, PW, PH } = V;
  const shade = TT.art.shade;
  const RED = '#d8343f'; const INKC = '#2b2140';
  const suitCol = (s) => (s === 'h' || s === 'd' ? RED : INKC);

  // ---------- suit pips ----------
  function pipPath(g, s, cx, cy, r) {
    g.beginPath();
    if (s === 'h') {
      g.moveTo(cx, cy + r * 0.95);
      g.bezierCurveTo(cx - r * 1.25, cy + r * 0.05, cx - r * 1.05, cy - r * 1.05, cx, cy - r * 0.45);
      g.bezierCurveTo(cx + r * 1.05, cy - r * 1.05, cx + r * 1.25, cy + r * 0.05, cx, cy + r * 0.95);
    } else if (s === 'd') {
      g.moveTo(cx, cy - r * 1.15); g.quadraticCurveTo(cx + r * 0.35, cy - r * 0.35, cx + r * 0.85, cy); g.quadraticCurveTo(cx + r * 0.35, cy + r * 0.35, cx, cy + r * 1.15);
      g.quadraticCurveTo(cx - r * 0.35, cy + r * 0.35, cx - r * 0.85, cy); g.quadraticCurveTo(cx - r * 0.35, cy - r * 0.35, cx, cy - r * 1.15);
    } else if (s === 's') {
      g.moveTo(cx, cy - r * 1.05);
      g.bezierCurveTo(cx + r * 0.4, cy - r * 0.5, cx + r * 1.2, cy - r * 0.1, cx + r * 0.95, cy + r * 0.45);
      g.bezierCurveTo(cx + r * 0.75, cy + r * 0.85, cx + r * 0.25, cy + r * 0.75, cx + r * 0.08, cy + r * 0.45);
      g.quadraticCurveTo(cx + r * 0.2, cy + r * 0.9, cx + r * 0.45, cy + r * 1.1); g.lineTo(cx - r * 0.45, cy + r * 1.1);
      g.quadraticCurveTo(cx - r * 0.2, cy + r * 0.9, cx - r * 0.08, cy + r * 0.45);
      g.bezierCurveTo(cx - r * 0.25, cy + r * 0.75, cx - r * 0.75, cy + r * 0.85, cx - r * 0.95, cy + r * 0.45);
      g.bezierCurveTo(cx - r * 1.2, cy - r * 0.1, cx - r * 0.4, cy - r * 0.5, cx, cy - r * 1.05);
    } else { // club: three balls and a stem
      const b = r * 0.48;
      g.arc(cx, cy - r * 0.48, b, 0, Math.PI * 2); g.moveTo(cx - r * 0.42 + b, cy + r * 0.2); g.arc(cx - r * 0.5, cy + r * 0.2, b, 0, Math.PI * 2);
      g.moveTo(cx + r * 0.5 + b, cy + r * 0.2); g.arc(cx + r * 0.5, cy + r * 0.2, b, 0, Math.PI * 2);
      g.moveTo(cx - r * 0.15, cy + r * 0.2); g.quadraticCurveTo(cx - r * 0.1, cy + r * 0.85, cx - r * 0.45, cy + r * 1.1); g.lineTo(cx + r * 0.45, cy + r * 1.1); g.quadraticCurveTo(cx + r * 0.1, cy + r * 0.85, cx + r * 0.15, cy + r * 0.2); g.closePath();
    }
    g.closePath();
  }
  function pip(g, s, cx, cy, r, flip, edge) {
    g.save(); if (flip) { g.translate(cx, cy); g.rotate(Math.PI); g.translate(-cx, -cy); }
    const c = suitCol(s);
    pipPath(g, s, cx, cy, r); g.fillStyle = lin(g, 0, cy - r, 0, cy + r, [[0, mix(c, '#ffffff', 0.28)], [0.6, c], [1, shade(c, -0.2)]]); g.fill('nonzero');
    if (edge !== false) { g.lineWidth = Math.max(1.4, r * 0.12); g.lineJoin = 'round'; g.strokeStyle = LINE; g.stroke(); }
    // a small gloss
    g.save(); pipPath(g, s, cx, cy, r); g.clip(); g.fillStyle = 'rgba(255,255,255,0.28)'; ell(g, cx - r * 0.3, cy - r * 0.45, r * 0.45, r * 0.2, -0.5); g.fill(); g.restore();
    g.restore();
  }
  // classic pip layouts inside x 52..148, y 62..218
  const COLS = { L: 64, C: 100, R: 136 };
  const LAY = {
    2: [['C', 0], ['C', 1]], 3: [['C', 0], ['C', 0.5], ['C', 1]], 4: [['L', 0], ['R', 0], ['L', 1], ['R', 1]],
    5: [['L', 0], ['R', 0], ['C', 0.5], ['L', 1], ['R', 1]], 6: [['L', 0], ['R', 0], ['L', 0.5], ['R', 0.5], ['L', 1], ['R', 1]],
    7: [['L', 0], ['R', 0], ['C', 0.25], ['L', 0.5], ['R', 0.5], ['L', 1], ['R', 1]],
    8: [['L', 0], ['R', 0], ['C', 0.25], ['L', 0.5], ['R', 0.5], ['C', 0.75], ['L', 1], ['R', 1]],
    9: [['L', 0], ['R', 0], ['L', 1 / 3], ['R', 1 / 3], ['C', 0.5], ['L', 2 / 3], ['R', 2 / 3], ['L', 1], ['R', 1]],
    10: [['L', 0], ['R', 0], ['C', 1 / 6], ['L', 1 / 3], ['R', 1 / 3], ['L', 2 / 3], ['R', 2 / 3], ['C', 5 / 6], ['L', 1], ['R', 1]],
  };
  const RANK_TXT = (r) => (r === 'T' ? '10' : r);
  const COURT = {
    J: { fur: 'ginger', hat: 'cap', robe: '#3c79ea', title: 'Bồi' },
    Q: { fur: 'cream', hat: 'tiara', robe: '#c0457a', title: 'Đầm' },
    K: { fur: 'grey', hat: 'crown', robe: '#7a3fb0', title: 'Già' },
  };
  function hat(g, kind, x, y, s, col) {
    if (kind === 'crown') {
      const p = () => { g.beginPath(); g.moveTo(x - 34 * s, y - 40 * s); g.lineTo(x - 38 * s, y - 72 * s); g.lineTo(x - 18 * s, y - 56 * s); g.lineTo(x, y - 80 * s); g.lineTo(x + 18 * s, y - 56 * s); g.lineTo(x + 38 * s, y - 72 * s); g.lineTo(x + 34 * s, y - 40 * s); g.closePath(); };
      cel(g, p, '#f6c445', '#c98d17', '#fff2a8', { lw: 3 * s, sx: -5 * s, sy: -4 * s });
      for (const [dx, c] of [[-20, '#e5484d'], [0, '#3c79ea'], [20, '#34ad6c']]) { circle(g, x + dx * s, y - 50 * s, 4.5 * s); inkFill(g, c, 2 * s); }
    } else if (kind === 'tiara') {
      const p = () => { g.beginPath(); g.moveTo(x - 30 * s, y - 40 * s); g.quadraticCurveTo(x, y - 74 * s, x + 30 * s, y - 40 * s); g.quadraticCurveTo(x, y - 52 * s, x - 30 * s, y - 40 * s); g.closePath(); };
      cel(g, p, '#f3d77b', '#c9a23a', '#fff6c8', { lw: 3 * s, sx: -4 * s, sy: -3 * s });
      for (const dx of [-22, 22]) { star(g, x + dx * s, y - 50 * s, 9 * s, 4 * s, 5); inkFill(g, '#ffd1e0', 2 * s); }
      circle(g, x, y - 62 * s, 6 * s); inkFill(g, '#e5484d', 2 * s);
    } else {
      const p = () => { g.beginPath(); g.moveTo(x - 40 * s, y - 34 * s); g.quadraticCurveTo(x - 30 * s, y - 70 * s, x + 8 * s, y - 66 * s); g.quadraticCurveTo(x + 40 * s, y - 60 * s, x + 44 * s, y - 34 * s); g.quadraticCurveTo(x, y - 44 * s, x - 40 * s, y - 34 * s); g.closePath(); };
      cel(g, p, col, shade(col, -0.25), mix(col, '#ffffff', 0.5), { lw: 3 * s, sx: -5 * s, sy: -4 * s });
      inkStroke(g, () => { g.beginPath(); g.moveTo(x + 18 * s, y - 64 * s); g.bezierCurveTo(x + 40 * s, y - 92 * s, x + 64 * s, y - 84 * s, x + 66 * s, y - 70 * s); }, '#f4b53a', 6 * s, 5 * s);
    }
  }
  function courtArt(g, card) {
    const C = COURT[card[0]]; const s = card[1]; const sc = suitCol(s);
    // framed portrait
    g.save(); rrect(g, 40, 58, 120, 164, 12); g.clip();
    g.fillStyle = rad(g, 100, 120, 10, 130, [[0, mix(C.robe, '#ffffff', 0.75)], [1, mix(C.robe, '#ffffff', 0.35)]]); g.fillRect(40, 58, 120, 164);
    sunburst(g, 100, 120, 12, 'rgba(255,255,255,0.18)', 0.2);
    // robe
    g.beginPath(); g.moveTo(40, 222); g.quadraticCurveTo(52, 176, 100, 172); g.quadraticCurveTo(148, 176, 160, 222); g.closePath(); g.fillStyle = lin(g, 0, 172, 0, 222, [[0, C.robe], [1, shade(C.robe, -0.3)]]); g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.beginPath(); g.moveTo(84, 174); g.lineTo(100, 200); g.lineTo(116, 174); g.fillStyle = '#fff6e3'; g.fill(); g.stroke();
    pip(g, s, 100, 204, 9);
    drawCat(g, 100, 130, { s: 0.62, fur: C.fur, body: 'none', eyes: card[0] === 'K' ? 'smug' : 'open', mouth: card[0] === 'Q' ? 'smile' : 'w' });
    hat(g, C.hat, 100, 130, 0.62 * 1.18, C.robe);
    g.restore();
    rrect(g, 40, 58, 120, 164, 12); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    rrect(g, 44, 62, 112, 156, 9); g.lineWidth = 1.4; g.strokeStyle = rgba(sc, 0.5); g.stroke();
  }
  function stdFace(g, card) {
    if (!card || card === '??') { TT.art.drawCard(g, 'cc', null, false, (TT.store && TT.store.d && TT.store.d.profile.back) || 'classic', VW, VH); return; }
    const r = card[0]; const s = card[1]; const c = suitCol(s);
    shellV(g, BORDER_WHITE, '#fffaf0');
    clipPanel(g);
    g.fillStyle = lin(g, 0, PY0, 0, PY0 + PH, [[0, '#fffdf7'], [1, '#f3e9d6']]); g.fillRect(PX0, PY0, PW, PH);
    g.save(); g.globalAlpha = 0.05; g.fillStyle = c; for (let y = 24; y < 270; y += 26) for (let x = 20 + ((y / 26) % 2) * 13; x < 190; x += 26) { pipPath(g, s, x, y, 4); g.fill(); } g.restore();
    finishPanel(g, true);
    const n = r === 'A' ? 1 : 'TJQK'.includes(r) ? (r === 'T' ? 10 : 0) : +r;
    if (r === 'A') {
      g.save(); g.shadowColor = rgba(c, 0.35); g.shadowBlur = 18; circle(g, 100, 140, 52); g.fillStyle = rgba(c, 0.08); g.fill(); g.restore();
      circle(g, 100, 140, 56); g.lineWidth = 2; g.strokeStyle = rgba(c, 0.35); g.stroke(); circle(g, 100, 140, 48); g.setLineDash([3, 5]); g.strokeStyle = rgba(c, 0.5); g.stroke(); g.setLineDash([]);
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; sparkleStar(g, 100 + Math.cos(a) * 64, 140 + Math.sin(a) * 64, 4, rgba(c, 0.6)); }
      pip(g, s, 100, 140, 40);
    } else if (n) {
      for (const [col, t] of LAY[n]) { const y = 70 + t * 140; pip(g, s, COLS[col], y, n >= 9 ? 15 : 17, t > 0.5); }
    } else courtArt(g, card);
    // corners
    const corner = () => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const txt = RANK_TXT(r); g.font = `800 ${txt.length > 1 ? 34 : 40}px ${DF}`;
      g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#fffaf0'; g.strokeText(txt, 30, 38); g.fillStyle = c; g.fillText(txt, 30, 38);
      pip(g, s, 30, 66, 10, false, true);
    };
    corner(); g.save(); g.translate(VW, VH); g.rotate(Math.PI); corner(); g.restore();
  }

  // ---------- Ma sói role cards ----------
  const ROLEV = {
    soi: { hue: '#3a3f6b', deep: '#1d2142', light: '#7f86c9' },
    dan: { hue: '#5c9a4f', deep: '#2f5d29', light: '#a7d89a' },
    tien: { hue: '#6a4bb3', deep: '#36226e', light: '#b49cf0' },
    bv: { hue: '#2f7fb8', deep: '#18496f', light: '#8fc8f0' },
    phu: { hue: '#2f9b80', deep: '#165946', light: '#86e0c5' },
    tho: { hue: '#a8642e', deep: '#5e3313', light: '#efb47d' },
    cupid: { hue: '#d65a8a', deep: '#8a2a52', light: '#ffb0cd' },
    gia: { hue: '#8a7a5a', deep: '#4c4128', light: '#d9c9a2' },
    ngoc: { hue: '#d28a1f', deep: '#7c4a07', light: '#ffd27a' },
  };
  function moon(g, x, y, r) { g.save(); g.shadowColor = 'rgba(255,240,190,0.8)'; g.shadowBlur = 22; circle(g, x, y, r); g.fillStyle = '#fff4cf'; g.fill(); g.restore(); g.fillStyle = 'rgba(214,196,140,0.45)'; for (const [dx, dy, rr] of [[-0.3, -0.2, 0.18], [0.25, 0.25, 0.14], [0.1, -0.4, 0.1]]) { circle(g, x + dx * r, y + dy * r, rr * r); g.fill(); } }
  function wolfHead(g, x, y, s) {
    const fur = '#8d93b8'; const dark = '#5a6088'; const light = '#c9cdea';
    for (const side of [-1, 1]) cel(g, () => { g.beginPath(); g.moveTo(x + side * 18 * s, y - 30 * s); g.lineTo(x + side * 44 * s, y - 78 * s); g.lineTo(x + side * 52 * s, y - 22 * s); g.closePath(); }, fur, dark, null, { lw: 3.2 * s, sx: side * 5 * s });
    const head = () => { g.beginPath(); g.moveTo(x, y - 40 * s); g.bezierCurveTo(x + 46 * s, y - 40 * s, x + 62 * s, y - 6 * s, x + 50 * s, y + 18 * s); g.lineTo(x + 26 * s, y + 30 * s); g.bezierCurveTo(x + 18 * s, y + 58 * s, x - 18 * s, y + 58 * s, x - 26 * s, y + 30 * s); g.lineTo(x - 50 * s, y + 18 * s); g.bezierCurveTo(x - 62 * s, y - 6 * s, x - 46 * s, y - 40 * s, x, y - 40 * s); g.closePath(); };
    cel(g, head, fur, dark, light, { lw: 3.4 * s, sx: -8 * s, sy: -6 * s });
    g.save(); head(); g.clip(); g.fillStyle = light; ell(g, x, y + 30 * s, 24 * s, 26 * s); g.fill(); g.restore(); head(); g.lineWidth = 3.4 * s; g.strokeStyle = LINE; g.stroke();
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(x + side * 34 * s, y - 2 * s); g.quadraticCurveTo(x + side * 22 * s, y - 14 * s, x + side * 10 * s, y - 4 * s); g.quadraticCurveTo(x + side * 22 * s, y + 4 * s, x + side * 34 * s, y - 2 * s); g.closePath(); inkFill(g, '#ffd84a', 2.4 * s); circle(g, x + side * 22 * s, y - 3 * s, 3 * s); g.fillStyle = LINE; g.fill(); }
    ell(g, x, y + 30 * s, 9 * s, 6 * s); inkFill(g, '#2a1d2e', 2 * s);
    g.beginPath(); g.moveTo(x - 12 * s, y + 44 * s); g.quadraticCurveTo(x, y + 50 * s, x + 12 * s, y + 44 * s); g.lineWidth = 2.6 * s; g.strokeStyle = LINE; g.stroke();
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(x + side * 8 * s, y + 46 * s); g.lineTo(x + side * 5 * s, y + 55 * s); g.lineTo(x + side * 2 * s, y + 47 * s); g.closePath(); inkFill(g, '#ffffff', 1.6 * s); }
  }
  function bottle(g, x, y, s, col) {
    const p = () => { g.beginPath(); g.moveTo(x - 8 * s, y - 40 * s); g.lineTo(x - 8 * s, y - 22 * s); g.bezierCurveTo(x - 34 * s, y - 14 * s, x - 34 * s, y + 30 * s, x, y + 30 * s); g.bezierCurveTo(x + 34 * s, y + 30 * s, x + 34 * s, y - 14 * s, x + 8 * s, y - 22 * s); g.lineTo(x + 8 * s, y - 40 * s); g.closePath(); };
    cel(g, p, '#e8f6ff', '#b9d4e6', '#ffffff', { lw: 3.2 * s });
    g.save(); p(); g.clip(); g.fillStyle = lin(g, 0, y - 4 * s, 0, y + 30 * s, [[0, mix(col, '#ffffff', 0.3)], [1, shade(col, -0.25)]]); g.fillRect(x - 40 * s, y - 2 * s, 80 * s, 40 * s); g.fillStyle = 'rgba(255,255,255,0.5)'; ell(g, x - 10 * s, y - 6 * s, 5 * s, 10 * s, 0.3); g.fill(); g.restore(); p(); g.lineWidth = 3.2 * s; g.strokeStyle = LINE; g.stroke();
    rrect(g, x - 11 * s, y - 50 * s, 22 * s, 12 * s, 3 * s); inkFill(g, '#c58b5a', 2.6 * s);
  }
  function roleArt(g, role) {
    const C = ROLEV[role];
    if (role === 'soi') { moon(g, 140, 86, 26); wolfHead(g, 96, 130, 1); return; }
    const cat = (fur, o) => drawCat(g, 100, 104, Object.assign({ s: 0.7, fur, eyes: 'open', mouth: 'w', paws: 'none', tail: 0 }, o || {}));
    if (role === 'tien') { // a seer cat in a starry hood, paws on a crystal ball
      cat('cream', { iris: '#b49cf0', mouth: 'small' });
      g.beginPath(); g.moveTo(54, 102); g.bezierCurveTo(48, 44, 80, 34, 100, 34); g.bezierCurveTo(120, 34, 152, 44, 146, 102); g.bezierCurveTo(138, 72, 124, 62, 100, 62); g.bezierCurveTo(76, 62, 62, 72, 54, 102); g.closePath();
      g.fillStyle = lin(g, 0, 34, 0, 100, [[0, C.light], [1, C.deep]]); g.fill(); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke();
      star(g, 100, 48, 7, 3, 5); inkFill(g, '#ffe58a', 2); for (const [x, y] of [[72, 60], [128, 58]]) { circle(g, x, y, 2.5); g.fillStyle = '#fff6c8'; g.fill(); }
      g.save(); g.shadowColor = rgba(C.light, 0.9); g.shadowBlur = 18; circle(g, 100, 156, 28); g.fillStyle = rad(g, 92, 146, 2, 32, [[0, '#ffffff'], [0.45, '#d8c9ff'], [1, '#8b6fd6']]); g.fill(); g.restore();
      circle(g, 100, 156, 28); g.lineWidth = 3.2; g.strokeStyle = LINE; g.stroke();
      g.beginPath(); g.moveTo(84, 156); g.quadraticCurveTo(100, 144, 116, 156); g.quadraticCurveTo(100, 168, 84, 156); g.closePath(); inkFill(g, '#ffffff', 2); circle(g, 100, 156, 5); g.fillStyle = C.deep; g.fill();
      g.beginPath(); g.moveTo(74, 194); g.lineTo(82, 180); g.lineTo(118, 180); g.lineTo(126, 194); g.closePath(); inkFill(g, '#c58b5a', 3);
      for (const x of [74, 126]) { ell(g, x, 160, 10, 8); inkFill(g, '#fff3df', 2.6); }
      for (const [x, y] of [[40, 80], [160, 70], [160, 150]]) sparkleStar(g, x, y, 7, '#fff6c8');
      return;
    }
    if (role === 'bv') { // a guard cat in a helmet behind a big shield
      cat('grey', { eyes: 'open', mouth: 'w' });
      g.beginPath(); g.moveTo(60, 82); g.quadraticCurveTo(60, 44, 100, 42); g.quadraticCurveTo(140, 44, 140, 82); g.lineTo(130, 84); g.quadraticCurveTo(100, 70, 70, 84); g.closePath(); inkFill(g, '#cfd6e6', 3);
      g.beginPath(); g.moveTo(100, 42); g.lineTo(100, 26); g.lineWidth = 4; g.strokeStyle = LINE; g.stroke(); ell(g, 100, 24, 10, 6); inkFill(g, '#e5484d', 2.4);
      const p = () => { g.beginPath(); g.moveTo(100, 112); g.quadraticCurveTo(124, 122, 142, 118); g.quadraticCurveTo(144, 172, 100, 198); g.quadraticCurveTo(56, 172, 58, 118); g.quadraticCurveTo(76, 122, 100, 112); g.closePath(); };
      cel(g, p, C.light, C.hue, '#ffffff', { lw: 3.4 }); g.save(); p(); g.clip(); g.fillStyle = rgba(C.deep, 0.25); g.fillRect(100, 108, 50, 100); g.restore(); p(); g.lineWidth = 3.4; g.strokeStyle = LINE; g.stroke();
      V.pawPad(g, 100, 152, 1.05, { base: '#ffffff', dark: '#dfe9f2', light: '#ffffff', ear: '#f7a3b5' }, true);
      for (const x of [62, 138]) { ell(g, x, 124, 9, 8); inkFill(g, '#a7aec0', 2.6); }
      return;
    }
    if (role === 'phu') { // a witch cat in a pointed hat with two potions
      cat('black', { iris: '#86e0c5', mouth: 'small' });
      g.beginPath(); g.moveTo(52, 72); g.quadraticCurveTo(100, 60, 148, 72); g.quadraticCurveTo(100, 84, 52, 72); g.closePath(); inkFill(g, '#2a2238', 3);
      g.beginPath(); g.moveTo(72, 70); g.lineTo(108, 14); g.quadraticCurveTo(116, 30, 128, 32); g.lineTo(128, 70); g.closePath(); inkFill(g, '#3b2d66', 3);
      g.fillStyle = C.hue; g.fillRect(74, 60, 54, 7); star(g, 102, 46, 6, 2.6, 5); inkFill(g, '#ffe58a', 1.8);
      bottle(g, 62, 160, 0.62, '#3fc26b'); bottle(g, 138, 156, 0.7, '#8e3fd0');
      for (const [x, y] of [[100, 150], [86, 170], [114, 172]]) { circle(g, x, y, 4); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fill(); }
      return;
    }
    if (role === 'tho') { // a hunter cat with a feathered cap and a bow on its back
      inkStroke(g, () => { g.beginPath(); g.arc(150, 120, 52, Math.PI * 0.62, Math.PI * 1.38); }, '#a8642e', 6, 5);
      g.beginPath(); g.moveTo(150 + Math.cos(Math.PI * 0.62) * 52, 120 + Math.sin(Math.PI * 0.62) * 52); g.lineTo(150 + Math.cos(Math.PI * 1.38) * 52, 120 + Math.sin(Math.PI * 1.38) * 52); g.lineWidth = 1.6; g.strokeStyle = '#f4ead2'; g.stroke();
      cat('ginger', { eyes: 'open', mouth: 'w' });
      g.beginPath(); g.moveTo(58, 74); g.quadraticCurveTo(100, 34, 142, 74); g.quadraticCurveTo(100, 64, 58, 74); g.closePath(); inkFill(g, '#3f8a4a', 3);
      g.beginPath(); g.moveTo(120, 56); g.quadraticCurveTo(150, 20, 160, 30); g.quadraticCurveTo(146, 44, 124, 62); g.closePath(); inkFill(g, '#e5484d', 2.4);
      inkStroke(g, () => { g.beginPath(); g.moveTo(40, 176); g.lineTo(128, 150); }, '#e9d6a8', 4, 5);
      V.arrowHead && V.arrowHead(g, 132, 149, -0.29, 12); g.fillStyle = '#cfd6e6'; g.fill(); g.lineWidth = 2.2; g.strokeStyle = LINE; g.stroke();
      for (const dy of [-7, 0, 7]) { g.beginPath(); g.moveTo(42, 176); g.lineTo(34, 176 + dy); g.lineWidth = 3; g.strokeStyle = '#e5484d'; g.stroke(); }
      return;
    }
    if (role === 'cupid') { // a winged cat hugging a heart
      for (const side of [-1, 1]) { g.save(); g.translate(100 + side * 36, 112); g.scale(side, 1); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(30, -40, 60, -30, 58, -6); g.bezierCurveTo(52, 8, 30, 10, 0, 14); g.closePath(); inkFill(g, '#ffffff', 3); g.restore(); }
      cat('pink', { eyes: 'happy', mouth: 'w', blush: true });
      ell(g, 100, 50, 24, 6); g.lineWidth = 4; g.strokeStyle = '#ffe07a'; g.stroke();
      V.heartShaded ? V.heartShaded(g, 100, 156, 0.85, '#e5484d') : (heart(g, 100, 156, 0.85), inkFill(g, '#e5484d', 3));
      for (const x of [76, 124]) { ell(g, x, 156, 9, 8); inkFill(g, '#ffc6da', 2.6); }
      for (const [x, y] of [[42, 70], [158, 66]]) { heart(g, x, y, 0.3); inkFill(g, '#ff8fb2', 1.6); }
      return;
    }
    const opts = { dan: { fur: 'tabby' }, gia: { fur: 'grey', eyes: 'sleepy' }, ngoc: { fur: 'calico', mouth: 'open' } }[role] || { fur: 'ginger' };
    drawCat(g, 100, 112, { s: 0.85, fur: opts.fur, eyes: opts.eyes || 'open', mouth: opts.mouth || 'w', paws: 'down' });
    if (role === 'dan') { // straw hat
      const p = () => { g.beginPath(); g.ellipse(100, 76, 54, 12, 0, 0, Math.PI * 2); }; cel(g, p, '#f1cf73', '#c99a3a', null, { lw: 3 });
      const c = () => { g.beginPath(); g.moveTo(74, 76); g.quadraticCurveTo(76, 44, 100, 44); g.quadraticCurveTo(124, 44, 126, 76); g.closePath(); }; cel(g, c, '#f1cf73', '#c99a3a', '#fff2b8', { lw: 3 });
      g.fillStyle = '#e5484d'; g.fillRect(75, 66, 50, 6);
    }
    if (role === 'gia') { // beard and stick
      g.beginPath(); g.moveTo(80, 128); g.quadraticCurveTo(100, 176, 120, 128); g.quadraticCurveTo(100, 140, 80, 128); g.closePath(); inkFill(g, '#ffffff', 2.6);
      inkStroke(g, () => { g.beginPath(); g.moveTo(152, 92); g.lineTo(146, 200); }, '#a8642e', 6, 5);
    }
    if (role === 'ngoc') { // jester hat
      const pts = [[-40, -56, -62, -20], [0, -66, 0, -86], [40, -56, 62, -20]];
      for (const [bx, by, tx, ty] of pts) { g.beginPath(); g.moveTo(100 - 30, 112 + by * 0.7); g.quadraticCurveTo(100 + bx, 112 + by, 100 + tx, 112 + ty); g.lineTo(100 + 30, 112 + by * 0.7); g.closePath(); inkFill(g, bx < 0 ? '#e5484d' : bx > 0 ? '#3c79ea' : '#f4b53a', 3); circle(g, 100 + tx, 112 + ty, 6); inkFill(g, '#ffe07a', 2); }
    }
  }
  function roleFace(g, card) {
    const role = card && card.role; if (!role || role === '?' || !ROLEV[role]) { TT.art.drawCard(g, 'cc', null, false, (TT.store && TT.store.d && TT.store.d.profile.back) || 'classic', VW, VH); return; }
    const C = ROLEV[role]; const R = TT.ww.ROLES[role]; const how = R.how || '';
    shellV(g, BORDER_CREAM, C.hue);
    clipPanel(g);
    g.fillStyle = rad(g, 100, 120, 10, 160, [[0, mix(C.light, '#ffffff', 0.25)], [0.6, C.hue], [1, C.deep]]); g.fillRect(PX0, PY0, PW, PH);
    if (role === 'soi') { g.fillStyle = lin(g, 0, PY0, 0, 200, [[0, '#141733'], [1, '#2e3466']]); g.fillRect(PX0, PY0, PW, 190); for (let i = 0; i < 18; i++) { const x = 20 + ((i * 53) % 160); const y = 66 + ((i * 37) % 110); circle(g, x, y, 1.2); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fill(); } }
    else sunburst(g, 100, 120, 14, 'rgba(255,255,255,0.13)', 0.1);
    g.save(); g.beginPath(); g.rect(PX0, 60, PW, 132); g.clip(); roleArt(g, role); g.restore();
    g.fillStyle = lin(g, 0, 190, 0, VH, [[0, C.deep], [1, shade(C.deep, -0.25)]]); g.fillRect(PX0, 190, PW, VH);
    finishPanel(g, true);
    // title plate
    g.save(); g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 5; g.shadowOffsetY = 2; rrect(g, 20, 20, 160, 40, 13); g.fillStyle = lin(g, 0, 20, 0, 60, [[0, mix(C.deep, '#ffffff', 0.12)], [1, shade(C.deep, -0.2)]]); g.fill(); g.restore();
    rrect(g, 20, 20, 160, 40, 13); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; fitSize(g, R.name, 146, 28, 800, 14, DF); inkText(g, R.name, 100, 43, '#ffffff', 5);
    // team tag
    const wolf = R.team === 'wolf'; rrect(g, 64, 176, 72, 22, 11); inkFill(g, wolf ? '#e0464e' : '#7ccf8a', 2.4); g.font = `800 13px ${VF}`; g.fillStyle = wolf ? '#ffffff' : '#10240f'; g.fillText(wolf ? 'PHE SÓI' : 'PHE LÀNG', 100, 187.5);
    // rule text
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 4; g.shadowOffsetY = 2; rrect(g, 22, 204, 156, 52, 9); g.fillStyle = lin(g, 0, 204, 0, 256, [[0, '#fffaf0'], [1, '#f1e2c2']]); g.fill(); g.restore();
    rrect(g, 22, 204, 156, 52, 9); g.lineWidth = 2.4; g.strokeStyle = LINE; g.stroke();
    const top = 209; const bottom = 251; const maxW = 146; let size = 14; let lines;
    for (;;) { setFont(g, size, 600); lines = wrapText(g, how, maxW); if ((lines.length * size * 1.18 <= bottom - top && lines.every((l) => g.measureText(l).width <= maxW)) || size <= 8.5) break; size -= 0.5; }
    const lh = size * 1.18; const y0 = (top + bottom) / 2 - ((lines.length - 1) * lh) / 2 + 0.5; g.fillStyle = '#3a2a22'; lines.forEach((l, i) => g.fillText(l, 100, y0 + i * lh));
  }
  TT.art.faces.pk = stdFace; TT.art.faces.xd = stdFace; TT.art.faces.ww = roleFace;
  TT.art.pip = pip; TT.art.ROLEV = ROLEV;
})(typeof window !== 'undefined' ? window : globalThis);
