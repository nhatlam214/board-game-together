/* Nối từ (Vietnamese word chain). Pure engine, no DOM.
   Players take turns saying a two-syllable word that starts with the last syllable of the previous word
   ("con mèo" → "mèo mướp" → "mướp đắng"). A word may be used once per game. Strict mode: only words in the
   embedded dictionary (TT.ntWords); loose mode: any two syllables of Vietnamese letters.
   An invalid word is refused (the player may retry). Running out of time or saying "Chịu" costs a life and starts
   a new chain for the next player; no lives left = eliminated. In strict mode, when nothing in the dictionary can
   follow the last word, a new chain starts and nobody loses a life. Last player standing wins.
   Matching: NFC, lowercase, spaces trimmed and collapsed, tone mark placement unified (hòa = hoà, thủy = thuỷ).
   No hidden information. */
(function (G) {
  const TT = G.TT; const core = TT.core;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_RULES = { timer: 15, lives: 1, dict: 'strict', freeStart: false };
  const LIMITS = [2, 8];
  const TIMERS = [10, 15, 20, 30];
  const MAX_TURNS = 2500; // a game this long ends and ranks the table (never reached in normal play)
  function normRules(r) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    R.timer = TIMERS.includes(+R.timer) ? +R.timer : DEFAULT_RULES.timer;
    R.lives = Math.max(1, Math.min(3, (+R.lives) | 0 || 1));
    R.dict = R.dict === 'loose' ? 'loose' : 'strict';
    R.freeStart = R.freeStart === true || R.freeStart === 'true' || R.freeStart === 1;
    return R;
  }

  // ---------- text ----------
  const TONES = '̣̀́̉̃';
  const RE_OA = new RegExp('o([' + TONES + '])([ae])$'); const RE_UY = new RegExp('u([' + TONES + '])y$');
  // one syllable: lowercase NFC with the tone mark on the second vowel of open oa/oe/uy (hòa → hoà, khỏe → khoẻ, thủy → thuỷ)
  function syl(s) { return String(s).normalize('NFD').toLowerCase().replace(RE_OA, 'o$2$1').replace(RE_UY, 'uy$1').normalize('NFC'); }
  function norm(s) { return String(s == null ? '' : s).normalize('NFC').replace(/[.,!?;:"'“”‘’…()\-–_/]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(syl).join(' '); }
  const LET = 'abcdeghiklmnopqrstuvxyàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ';
  const RE_SYL = new RegExp('^[' + LET + ']{1,7}$'); const RE_VOW = /[aăâeêioôơuưyàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;
  function okSyl(s) {
    if (!RE_SYL.test(s) || !RE_VOW.test(s)) return false;
    const t = s.normalize('NFD').replace(new RegExp('[^' + TONES + ']', 'g'), '');
    return t.length <= 1;
  }

  // ---------- dictionary index (built once) ----------
  let IDX = null;
  function index() {
    if (IDX) return IDX;
    const SET = new Set(); const BY = new Map(); const ALL = [];
    for (const w0 of TT.ntWords || []) {
      const w = norm(w0); if (w.split(' ').length !== 2 || SET.has(w)) continue;
      SET.add(w); ALL.push(w); const a = w.split(' ')[0];
      if (!BY.has(a)) BY.set(a, []); BY.get(a).push(w);
    }
    const last = (w) => w.slice(w.indexOf(' ') + 1);
    const nCont = (w) => (BY.get(last(w)) || []).length;
    // good openers: their last syllable has many continuations
    const STARTS = ALL.filter((w) => nCont(w) >= 8 && last(w) !== w.split(' ')[0]);
    IDX = { SET, BY, ALL, STARTS, last, nCont };
    return IDX;
  }
  const first = (w) => w.slice(0, w.indexOf(' '));
  const last = (w) => w.slice(w.indexOf(' ') + 1);
  // unused dictionary words that start with syllable s
  function freeAfter(s, used) { const L = index().BY.get(s) || []; return used ? L.filter((w) => !used.has(w)) : L.slice(); }

  // ---------- game ----------
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 200) st.pub.splice(0, st.pub.length - 200); }
  const alive = (st) => st.players.map((P, i) => (P.out ? -1 : i)).filter((i) => i >= 0);
  function nextAlive(st, from) { const n = st.players.length; for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (!st.players[i].out) return i; } return -1; }
  function create(cfg) {
    const R = normRules(cfg.rules, cfg.players.length);
    const st = {
      game: 'nt', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'play', cur: -1, winner: -1, result: null, pub: [],
      players: cfg.players.map((p) => ({ name: p.name, lives: R.lives, out: false, words: 0, fails: 0 })),
      chain: [], chainLen: 0, chainNo: 0, need: '', used: [], elim: [], best: 0, salt: 0,
    };
    st.salt = core.rint(st, 1000000000);
    const ev = [];
    st.cur = core.rint(st, st.players.length);
    newChain(st, ev, 'start');
    return st;
  }
  // start a fresh chain for st.cur: a random opener (or a free choice when rules.freeStart)
  function newChain(st, ev, why) {
    st.chainNo++; st.chain = []; st.chainLen = 0; st.need = '';
    if (st.rules.freeStart) { ev.push({ t: 'chain', why, n: st.chainNo, w: '', p: st.cur }); pub(st, { t: 'chain', why, n: st.chainNo, w: '', p: st.cur }); return true; }
    const I = index(); const used = new Set(st.used); let w = null;
    for (let k = 0; k < 60 && !w; k++) { const c = I.STARTS[core.rint(st, I.STARTS.length)]; if (!used.has(c) && freeAfter(last(c), used).length >= 3) w = c; }
    if (!w) { const pool = I.ALL.filter((c) => !used.has(c) && freeAfter(last(c), used).length >= 1); if (pool.length) w = pool[core.rint(st, pool.length)]; }
    if (!w) { ev.push({ t: 'exhausted' }); endGame(st, ev); return false; }
    st.used.push(w); st.chain.push({ w, p: -1 }); st.chainLen = 1; st.need = last(w);
    ev.push({ t: 'chain', why, n: st.chainNo, w, p: st.cur }); pub(st, { t: 'chain', why, n: st.chainNo, w, p: st.cur });
    return true;
  }
  function rank(st) {
    const live = alive(st).sort((a, b) => st.players[b].lives - st.players[a].lives || st.players[b].words - st.players[a].words || a - b);
    return live.concat(st.elim.slice().reverse());
  }
  function endGame(st, ev) {
    st.phase = 'over'; st.cur = -1;
    const order = rank(st);
    st.winner = order[0]; st.result = { order, words: st.players.map((P) => P.words), lives: st.players.map((P) => (P.out ? 0 : P.lives)), longest: st.best, chains: st.chainNo, used: st.used.length };
    ev.push({ t: 'over', winner: st.winner }); pub(st, { t: 'over', winner: st.winner });
  }
  function fail(st, ev, p, why) {
    const P = st.players[p]; P.lives--; P.fails++;
    ev.push({ t: 'fail', p, why, lives: P.lives, need: st.need }); pub(st, { t: 'fail', p, why, lives: P.lives });
    if (P.lives <= 0) {
      P.out = true; P.lives = 0; st.elim.push(p);
      const place = alive(st).length + 1;
      ev.push({ t: 'elim', p, place }); pub(st, { t: 'elim', p, place });
    }
    if (alive(st).length <= 1) return endGame(st, ev);
    st.cur = nextAlive(st, p);
    newChain(st, ev, 'fail');
  }

  // ---------- checking ----------
  function err(m) { return { ok: false, err: m }; }
  // validate a typed word for the current turn: { ok, w } or { ok:false, err }
  function judge(st, raw) {
    const w = norm(raw);
    if (!w) return err('Hãy gõ một từ');
    const parts = w.split(' ');
    if (parts.length !== 2) return err(parts.length === 1 ? 'Từ phải có hai tiếng, ví dụ “con mèo”' : 'Từ phải có đúng hai tiếng');
    if (!parts.every(okSyl)) return err('Chỉ dùng chữ cái tiếng Việt');
    if (st.need && parts[0] !== st.need) return err('Phải bắt đầu bằng “' + st.need + '”');
    if (st.used.includes(w)) return err('Từ này đã dùng rồi');
    if (st.rules.dict !== 'loose' && !index().SET.has(w)) return err('Không có trong từ điển');
    return { ok: true, w };
  }
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (a.type === 'end') return a.p === -1 && st.phase !== 'over' ? { ok: true } : err('Không kết thúc được');
    if (st.phase !== 'play') return err('Ván đã kết thúc');
    if (a.type === 'timeout') return a.p === -1 ? { ok: true } : err('Nước đi không hợp lệ');
    if (!st.players[a.p]) return err('Không có ghế này');
    if (a.p !== st.cur) return err('Chưa tới lượt bạn');
    if (a.type === 'pass') return { ok: true };
    if (a.type === 'word') { const j = judge(st, a.w); return j.ok ? { ok: true } : j; }
    return err('Nước đi không hợp lệ');
  }
  function step(st0, a) {
    const c = check(st0, a); if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    if (a.type === 'end') { endGame(st, ev); return { ok: true, state: st, events: ev }; }
    if (a.type === 'timeout') { fail(st, ev, st.cur, 'timeout'); }
    else if (a.type === 'pass') { fail(st, ev, a.p, 'pass'); }
    else {
      const w = judge(st, a.w).w; const p = a.p;
      st.used.push(w); st.chain.push({ w, p }); if (st.chain.length > 8) st.chain.shift(); st.chainLen++; st.best = Math.max(st.best, st.chainLen);
      st.need = last(w); st.players[p].words++;
      ev.push({ t: 'word', p, w, n: st.chainLen }); pub(st, { t: 'word', p, w });
      st.cur = nextAlive(st, p);
      if (st.rules.dict !== 'loose' && !freeAfter(st.need, new Set(st.used)).length) { ev.push({ t: 'dead', need: st.need }); newChain(st, ev, 'dead'); }
    }
    if (st.phase !== 'over' && st.turn >= MAX_TURNS) endGame(st, ev);
    return { ok: true, state: st, events: ev };
  }
  function legalActions(st, p) {
    if (st.phase !== 'play' || p !== st.cur) return [];
    const used = new Set(st.used);
    const pool = st.need ? freeAfter(st.need, used) : index().STARTS.filter((w) => !used.has(w)).slice(0, 50);
    const out = pool.length ? [{ type: 'word', p, w: pool[0] }] : [];
    out.push({ type: 'pass', p });
    return out;
  }
  function waitingOn(st) { return st.phase === 'play' && st.cur >= 0 ? [st.cur] : []; }
  function view(st, p) { const v = clone(st); v.me = p; v.rng = 0; return v; }
  function redact(st, p, evs) { const v = view(st, p); v.redacted = true; v.pub = st.pub.slice(-60); return { state: v, events: clone(evs || []) }; }
  TT.nt = { create, step, check, legalActions, waitingOn, view, redact, normRules, DEFAULT_RULES, LIMITS, TIMERS, norm, syl, okSyl, judge, index, freeAfter, first, last, rank };
})(typeof window !== 'undefined' ? window : globalThis);
