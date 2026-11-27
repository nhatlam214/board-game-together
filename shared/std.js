/* Standard 52-card deck helpers and a 7-card poker hand evaluator. Pure, no DOM.
   A card is a two-letter string: rank (23456789TJQKA) + suit (s h d c). '??' is a card nobody here may see. */
(function (G) {
  const TT = G.TT;
  const RANKS = '23456789TJQKA';
  const SUITS = 'shdc';
  const SUIT_NAME = { s: 'bích', h: 'cơ', d: 'rô', c: 'chuồn' };
  const SUIT_SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const RANK_NAME = { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A' };
  function deck() { const d = []; for (const s of SUITS) for (const r of RANKS) d.push(r + s); return d; }
  const rv = (c) => RANKS.indexOf(c[0]) + 2; // 2..14
  const label = (c) => (!c || c === '??' ? 'lá úp' : (RANK_NAME[c[0]] || c[0]) + SUIT_SYM[c[1]]);
  const red = (c) => c && (c[1] === 'h' || c[1] === 'd');

  // ---- poker evaluator: score = cat * 15^5 + kickers (base 15), higher is better ----
  const CAT = ['Mậu thầu', 'Đôi', 'Thú', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'];
  const B = 15;
  const pack = (cat, ks) => { let s = cat; for (let i = 0; i < 5; i++) s = s * B + (ks[i] || 0); return s; };
  function straightHigh(vals) { // vals: Set of rank values
    for (let h = 14; h >= 5; h--) { let ok = true; for (let k = 0; k < 5; k++) { const v = h - k === 1 ? 14 : h - k; if (!vals.has(v)) { ok = false; break; } } if (ok) return h; }
    return 0;
  }
  // best 5 of up to 7 cards
  function evaluate(cards) {
    const cs = cards.filter((c) => c && c !== '??');
    const byS = { s: [], h: [], d: [], c: [] }; const cnt = new Array(15).fill(0);
    for (const c of cs) { byS[c[1]].push(c); cnt[rv(c)]++; }
    let flush = null; for (const s of SUITS) if (byS[s].length >= 5) flush = s;
    if (flush) {
      const fv = new Set(byS[flush].map(rv)); const h = straightHigh(fv);
      if (h) { const best = []; for (let k = 0; k < 5; k++) { const v = h - k === 1 ? 14 : h - k; best.push(byS[flush].find((c) => rv(c) === v)); } return { score: pack(8, [h]), cat: 8, name: h === 14 ? 'Thùng phá sảnh lớn' : CAT[8], best }; }
    }
    const groups = []; for (let v = 14; v >= 2; v--) if (cnt[v]) groups.push([cnt[v], v]);
    groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const take = (v, n) => cs.filter((c) => rv(c) === v).slice(0, n);
    const kick = (excl, n) => cs.filter((c) => !excl.includes(rv(c))).sort((a, b) => rv(b) - rv(a)).slice(0, n);
    if (groups[0][0] === 4) { const q = groups[0][1]; const k = kick([q], 1); return { score: pack(7, [q, k[0] ? rv(k[0]) : 0]), cat: 7, name: CAT[7], best: take(q, 4).concat(k) }; }
    if (groups[0][0] === 3 && groups.length > 1 && groups[1][0] >= 2) { const t = groups[0][1]; const p = groups[1][1]; return { score: pack(6, [t, p]), cat: 6, name: CAT[6], best: take(t, 3).concat(take(p, 2)) }; }
    if (flush) { const f = byS[flush].slice().sort((a, b) => rv(b) - rv(a)).slice(0, 5); return { score: pack(5, f.map(rv)), cat: 5, name: CAT[5], best: f }; }
    const h = straightHigh(new Set(cs.map(rv)));
    if (h) { const best = []; for (let k = 0; k < 5; k++) { const v = h - k === 1 ? 14 : h - k; best.push(cs.find((c) => rv(c) === v)); } return { score: pack(4, [h]), cat: 4, name: CAT[4], best }; }
    if (groups[0][0] === 3) { const t = groups[0][1]; const k = kick([t], 2); return { score: pack(3, [t].concat(k.map(rv))), cat: 3, name: CAT[3], best: take(t, 3).concat(k) }; }
    if (groups[0][0] === 2 && groups.length > 1 && groups[1][0] === 2) { const a = groups[0][1]; const b = groups[1][1]; const k = kick([a, b], 1); return { score: pack(2, [a, b].concat(k.map(rv))), cat: 2, name: CAT[2], best: take(a, 2).concat(take(b, 2), k) }; }
    if (groups[0][0] === 2) { const a = groups[0][1]; const k = kick([a], 3); return { score: pack(1, [a].concat(k.map(rv))), cat: 1, name: CAT[1], best: take(a, 2).concat(k) }; }
    const k = kick([], 5); return { score: pack(0, k.map(rv)), cat: 0, name: CAT[0], best: k };
  }
  TT.std = { RANKS, SUITS, SUIT_NAME, SUIT_SYM, deck, rv, label, red, evaluate, CAT };
})(typeof window !== 'undefined' ? window : globalThis);
