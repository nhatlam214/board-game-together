/* Xí ngầu nói dối bots. Read only view(): own dice, dice counts, this round's bids and past reveals.
   The chance a bid holds = own matching dice + a binomial-like count over the unknown dice.
   easy: naive counting with random thresholds. normal: probability with noise.
   hard: probability + opponents' bids as weak evidence about their dice, bluffs now and then.
   expert: stronger evidence, weighted by how honest each player has been at past reveals and by how telling the bid is;
   looks one move ahead (would the next player call this raise, given what they probably hold?);
   bluff rate set by personality, table size and dice left; exact calls when they pay; tighter with few dice.
   prof.tune may override TUNE (used by the headless tuning scripts only). */
(function (G) {
  const TT = G.TT;
  const L = () => TT.ld;
  // distribution of how many unknown dice match, each with its own probability
  function dist(ps) {
    let d = [1];
    for (const p of ps) { const n = new Array(d.length + 1).fill(0); for (let k = 0; k < d.length; k++) { n[k] += d[k] * (1 - p); n[k + 1] += d[k] * p; } d = n; }
    return d;
  }
  const atLeast = (d, k) => { if (k <= 0) return 1; let s = 0; for (let j = k; j < d.length; j++) s += d[j]; return s; };
  const exactly = (d, k) => (k < 0 || k >= d.length ? 0 : d[k]);

  // how honest each seat has been: at past reveals, did they hold the face they bid on?
  function honesty(v) {
    const h = v.players.map(() => [1, 2]);
    for (const e of v.pub || []) {
      if (e.t !== 'reveal' || !e.bids || !e.dice) continue;
      for (const [j, , f] of e.bids) { if (!h[j] || !e.dice[j]) continue; h[j][1]++; if (L().countFace(e.dice[j], f, e.wild) > 0) h[j][0]++; }
    }
    return h.map(([a, b]) => Math.max(0.2, Math.min(1, a / b)));
  }
  // per-seat face weights from the bids made this round (hard/expert)
  function model(v, me, diff, T) {
    const wild = v.rules.wild; const W = v.players.map(() => [0, 1, 1, 1, 1, 1, 1]);
    if (diff !== 'hard' && diff !== 'expert') return W;
    const hon = diff === 'expert' ? honesty(v) : v.players.map(() => 0.8);
    const added = v.players.map(() => 0);
    const cap = diff === 'expert' ? T.cap : T.hCap;
    let prevF = 0;
    for (const b of v.bids || []) {
      const j = b.p;
      if (j !== me && W[j]) {
        let a = diff === 'expert' ? T.alpha * hon[j] * (prevF && prevF !== b.f ? 1.35 : prevF ? 0.75 : 1) : T.hAlpha;
        // fewer dice behind a bid make it say more per die
        const left = v.players[j].left || 1; if (diff === 'expert') a *= Math.min(1.6, Math.max(0.7, 3 / left));
        a = Math.max(0, Math.min(a, cap - added[j])); added[j] += a;
        W[j][b.f] += a; if (wild && b.f !== 1) W[j][1] += a * 0.35;
      }
      prevF = b.f;
    }
    return W;
  }

  const TUNE = { alpha: 2, cap: 5.5, hAlpha: 0.75, hCap: 2.1, oppK: 0.7, thr: 0.5, slope: 0.08, cont: 0.1, tight: 0.15, bluff: 0.08, gain: 0.9, nBias: 0.04 };
  function decide(v, prof, R) {
    const T = Object.assign({}, TUNE, (prof && prof.tune) || {});
    const E = L(); const me = v.me != null && v.me >= 0 ? v.me : v.cur; const diff = (prof && prof.diff) || 'normal';
    const Wp = (TT.persById((prof && prof.pers) || 'miso') || {}).w || {};
    const aggro = Wp.aggro || 0; const caution = Wp.caution || 0; const chaos = Wp.chaos || 0;
    const R0 = v.rules; const wild = R0.wild; const bid = v.bid;
    const mine = v.players[me].dice.filter((d) => typeof d === 'number');
    const myLeft = mine.length;
    const total = v.players.reduce((a, P) => a + (P.out ? 0 : P.left), 0);
    const nLive = v.players.filter((P) => !P.out).length;
    const own = (f) => mine.reduce((a, d) => a + (E.matches(d, f, wild) ? 1 : 0), 0);
    const legal = (q, f) => E.isRaise(bid, q, f, wild, total);
    const BID = (q, f) => ({ type: 'bid', p: me, q, f });
    const CALL = { type: 'call', p: me };
    // the minimal legal quantity for each face (or 0 when none)
    const minQ = (f) => { for (let q = 1; q <= total; q++) if (legal(q, f)) return q; return 0; };
    const faces = [1, 2, 3, 4, 5, 6];
    const anyRaise = faces.some((f) => minQ(f));

    // ---- easy: count own dice, guess the rest at the average, random thresholds ----
    if (diff === 'easy') {
      const best = faces.filter((f) => !(wild && f === 1)).sort((a, b) => own(b) - own(a) || b - a)[0];
      const p0 = wild ? 1 / 3 : 1 / 6;
      if (!bid) return BID(Math.max(1, Math.min(total, own(best) + (R() < 0.5 ? 1 : 0))), best);
      const expect = own(bid.f) + (total - myLeft) * (wild && bid.f !== 1 ? 1 / 3 : 1 / 6);
      if (!anyRaise || bid.q > expect - 0.4 + R() * 2.6 - chaos) return CALL;
      if (minQ(best)) return BID(minQ(best), best);
      const f = faces.filter((x) => minQ(x)).sort((a, b) => minQ(a) - minQ(b) || own(b) - own(a))[0];
      return f && minQ(f) <= Math.ceil(expect + 1 + p0 * 3) ? BID(minQ(f), f) : CALL;
    }

    // ---- probability model ----
    const W = model(v, me, diff, T);
    const cache = {};
    const dOf = (f) => {
      if (cache[f]) return cache[f];
      const ps = [];
      v.players.forEach((P, j) => {
        if (j === me || P.out) return;
        const w = W[j]; const s = w[1] + w[2] + w[3] + w[4] + w[5] + w[6];
        const p = (w[f] + (wild && f !== 1 ? w[1] : 0)) / s;
        for (let k = 0; k < P.left; k++) ps.push(p);
      });
      return (cache[f] = dist(ps));
    };
    const pTrue = (q, f) => atLeast(dOf(f), q - own(f));
    const pExact = (q, f) => exactly(dOf(f), q - own(f));
    const noise = { normal: 0.13, hard: 0.05, expert: 0.02 }[diff] || 0.1;
    // expert: for each option, the chance I lose a die (-1) or someone else does (+opp), looking one move ahead:
    // would the next player call this raise, given what they probably hold?
    function expert() {
      const nx = E.nextLive(v, me); const ln = v.players[nx].left; const wn = W[nx]; const sn = wn[1] + wn[2] + wn[3] + wn[4] + wn[5] + wn[6];
      const opp = T.oppK / Math.max(1, nLive - 1); const seen = total - ln; // dice the next player cannot see
      const exCache = {};
      const dEx = (f) => {
        if (exCache[f]) return exCache[f];
        const ps = [];
        v.players.forEach((P, j) => { if (j === me || j === nx || P.out) return; const w = W[j]; const s = w[1] + w[2] + w[3] + w[4] + w[5] + w[6]; const p = (w[f] + (wild && f !== 1 ? w[1] : 0)) / s; for (let k = 0; k < P.left; k++) ps.push(p); });
        return (exCache[f] = dist(ps));
      };
      const p0 = (f) => (wild && f !== 1 ? 1 / 3 : 1 / 6);
      const td = {}; const theirTail = (q, f, c) => { const p = p0(f); const d = td[p] || (td[p] = dist(new Array(seen).fill(p))); return atLeast(d, q - c); };
      const binom = (n, k, p) => { let c = 1; for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1); return c * Math.pow(p, k) * Math.pow(1 - p, n - k); };
      const callProb = (t) => 1 / (1 + Math.exp((t - T.thr) / T.slope));
      const few = myLeft <= 2 ? T.tight : 0;
      const util = (q, f) => {
        const pn = (wn[f] + (wild && f !== 1 ? wn[1] : 0)) / sn; let u = 0;
        for (let c = 0; c <= ln; c++) {
          const w = binom(ln, c, pn); if (w < 1e-9) continue;
          const pc = callProb(theirTail(q, f, c)); const pF = 1 - atLeast(dEx(f), q - own(f) - c);
          u += w * (pc * ((1 - pF) * opp - pF * (1 + few)) + (1 - pc) * T.cont);
        }
        return u;
      };
      const opts = cands.filter((c) => bid || c.p > 0.03).map((c) => ({ c, u: util(c.q, c.f) + jit() }));
      opts.sort((a, b) => b.u - a.u || val(a.c) - val(b.c));
      let best = opts[0] || null;
      // bluff: a near-best raise on a face we hardly hold, more often for bold personalities and small tables
      let rate = T.bluff + aggro * 0.35 + chaos * 0.25 - caution * 0.3; rate *= nLive <= 3 ? 1.3 : 0.8; if (myLeft <= 2) rate *= 0.4;
      if (best && R() < Math.max(0, rate)) {
        const margin = 0.06 + aggro * 0.08 + chaos * 0.05;
        const bl = opts.filter((o) => o.u >= best.u - margin && o.c.f !== 1 && own(o.c.f) <= (wild ? own(1) : 0));
        if (bl.length) best = bl[0];
      }
      if (!bid) return best ? BID(best.c.q, best.c.f) : BID(1, wild ? 2 : 1);
      const pB = pTrue(bid.q, bid.f);
      const uCall = (1 - pB) * opp - pB * (1 + few) + jit() + caution * 0.05 - aggro * 0.05;
      let uEx = -Infinity;
      if (R0.exact) { const pe = pExact(bid.q, bid.f); uEx = pe * (myLeft < R0.dice ? T.gain : 0) - (1 - pe) * (1 + few); }
      const uR = best ? best.u : -Infinity;
      if (uEx > uCall && uEx > uR) return { type: 'exact', p: me };
      if (uCall >= uR) return CALL;
      return BID(best.c.q, best.c.f);
    }
    const jit = () => (R() - 0.5) * 2 * (noise + chaos * 0.12);

    // candidate raises: per face the minimal legal quantity and a step or two above
    const cands = [];
    for (const f of faces) {
      if (!bid) { if (wild && f === 1) continue; for (let q = 1; q <= total; q++) cands.push({ q, f, p: pTrue(q, f) }); continue; }
      const q0 = minQ(f); if (!q0) continue;
      for (let q = q0; q <= Math.min(total, q0 + 2); q++) cands.push({ q, f, p: pTrue(q, f) });
    }
    const val = (c) => E.bidValue(c.q, c.f, wild);

    let pick = null;
    if (cands.length && diff !== 'expert') {
      if (diff === 'normal') {
        // safest raise with some noise, tie to the lowest
        const sc = cands.map((c) => ({ c, s: c.p + jit() - val(c) * 0.0005 }));
        sc.sort((a, b) => b.s - a.s); pick = sc[0].c;
        if (!bid) { const ok = cands.filter((c) => c.p >= 0.7 + jit()).sort((a, b) => val(b) - val(a)); if (ok.length) pick = ok[0]; }
      } else {
        // put the next player under pressure: the highest bid that is still likely true
        let safe = (diff === 'expert' ? 0.6 : 0.64) + caution * 0.25 - aggro * 0.15;
        if (diff === 'expert' && myLeft <= 2) safe += 0.08;
        const ok = cands.filter((c) => c.p >= safe + jit()).sort((a, b) => val(b) - val(a) || b.p - a.p);
        pick = ok.length ? ok[0] : cands.slice().sort((a, b) => b.p - a.p || val(a) - val(b))[0];
        // bluff now and then: claim a face we hardly hold, if it is still plausible
        let rate = 0.12 + aggro * 0.3 + chaos * 0.2 - caution * 0.25;
        if (diff === 'expert') { rate = 0.1 + aggro * 0.35 + chaos * 0.25 - caution * 0.3; rate *= nLive <= 3 ? 1.3 : 0.8; if (myLeft <= 2) rate *= 0.4; }
        if (R() < Math.max(0, rate)) {
          const floor = diff === 'expert' ? 0.45 : 0.4;
          const bl = cands.filter((c) => c.p >= floor && own(c.f) <= (wild ? own(1) : 0) + (myLeft >= 4 ? 1 : 0) && c.f !== 1).sort((a, b) => b.p - a.p);
          if (bl.length) pick = bl[0];
        }
      }
    }
    if (!bid && diff !== 'expert') return pick ? BID(pick.q, pick.f) : BID(1, wild ? 2 : 1);

    if (diff === 'expert') return expert();
    // ---- call, exact or raise ----
    const pBid = pTrue(bid.q, bid.f);
    const callP = 1 - pBid;
    const raiseP = pick ? pick.p : 0;
    if (R0.exact && (diff === 'hard' || diff === 'expert')) {
      const pe = pExact(bid.q, bid.f);
      const need = diff === 'expert' ? (myLeft < R0.dice ? 0.3 : 0.5) : 0.5;
      if (pe >= need && pe > callP && pe > raiseP) return { type: 'exact', p: me };
    }
    if (!pick) return CALL;
    let bias = aggro * 0.12 - caution * 0.08 + (diff === 'normal' ? T.nBias : 0); // > 0: prefers to keep raising
    if (diff === 'expert' && myLeft <= 2) bias -= 0.04;
    if (callP + jit() > raiseP + bias) return CALL;
    return BID(pick.q, pick.f);
  }
  TT.ldBot = { decide, dist, honesty };
})(typeof window !== 'undefined' ? window : globalThis);
