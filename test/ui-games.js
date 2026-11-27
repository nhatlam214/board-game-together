// Run: npm run test:ui   (second part: Poker, Xì dách and Ma sói tables, played by clicking their buttons)
'use strict';
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const { createServer } = require(path.join(ROOT, 'server/index.js'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

function fakeCtx(canvas) {
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub() });
  const store = { canvas };
  const fns = {
    measureText: (s) => ({ width: String(s).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, (w.width || w) * (h || w.height) * 4)), width: w.width || w, height: h || w.height }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({ setTransform() {} }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, invertSelf() { return this; } }),
    isPointInPath: () => false, getLineDash: () => [],
  };
  return new Proxy(store, {
    get: (t, k) => (k in t ? t[k] : k in fns ? fns[k] : typeof k === 'string' ? () => undefined : undefined),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}

async function openPage(url, label, token) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const m = String(e && (e.stack || e.message || e)); if (!/Not implemented: (HTMLCanvasElement|window.scrollTo|HTMLMediaElement)/.test(m)) errors.push(label + ' jsdomError: ' + m.slice(0, 600)); });
  vc.on('error', (...a) => errors.push(label + ' console.error: ' + a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 600)));
  const dom = await JSDOM.fromURL(url, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      if (token) w.localStorage.setItem('tabletogether.online.token', token); // a reload keeps localStorage; a new jsdom does not
      w.HTMLCanvasElement.prototype.getContext = function (kind) { return kind === '2d' ? (this.__c || (this.__c = fakeCtx(this))) : null; };
      w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.HTMLElement.prototype.setPointerCapture = function () {};
      w.addEventListener('error', (e) => errors.push(label + ' window.error: ' + (e.error && e.error.stack || e.message)));
    },
  });
  const w = dom.window;
  await waitFor(() => w.TT && w.TT.ui && w.TT.net && w.TT.net.open, 8000, label + ' boot');
  return w;
}

async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const v = fn(); if (v) return v; } catch (e) { /* retry */ } await sleep(25); }
  throw new Error('timeout: ' + what);
}
const click = (w, sel) => { const b = w.document.querySelector(sel); if (!b) throw new Error('missing ' + sel); b.click(); };
const type = (w, sel, v) => { const i = w.document.querySelector(sel); i.value = v; };


// press whatever the simple table offers me, preferring the "main" button
function stepSimple(w) {
  const S = w.TT.simple.M; if (!S || S.over) return false;
  const root = w.document.getElementById('simple');
  const pickable = [...root.querySelectorAll('.sseat.pickable')];
  const btns = [...root.querySelectorAll('.s-actions button')];
  if (!btns.length && !pickable.length) return false;
  // Ma sói: choose a seat first when the table asks for one
  if (S.game === 'ww' && pickable.length && !S.sel.length && !btns.some((b) => /Sẵn sàng|Bỏ phiếu trống|Không bắn|Xong/.test(b.textContent))) { pickable[Math.floor(Math.random() * pickable.length)].click(); return true; }
  if (S.game === 'ww' && pickable.length && S.sel.length < 2 && btns.length === 0) { pickable[Math.floor(Math.random() * pickable.length)].click(); return true; }
  const main = btns.find((b) => b.classList.contains('primary') || b.classList.contains('danger') || b.classList.contains('ok')) || btns[0];
  if (S.game === 'pk' && Math.random() < 0.2) { const f = btns.find((b) => /Tố|Tất tay/.test(b.textContent)); if (f) { f.click(); return true; } }
  main.click(); return true;
}

(async () => {
  const s = createServer({ hub: { timeScale: 0.12, graceMs: 400, lobbyGraceMs: 3000, hostGraceMs: 400 } });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  const out = [];
  try {
    const A = await openPage(`http://127.0.0.1:${port}/`, 'A');
    click(A, '#mOnline');
    await waitFor(() => A.document.querySelector('#nickIn'), 2000, 'name prompt');
    type(A, '#nickIn', 'An'); click(A, '#nickOk');
    await waitFor(() => A.document.querySelector('[data-new="pk"]'), 2000, 'online screen');
    for (const [game, bots, rules, ms] of [['pk', 2, { hands: 10, stack: 100, bb: 20 }, 90000], ['xd', 2, { rounds: 6 }, 90000], ['ww', 6, { talk: 30, timeLimit: 30 }, 120000]]) {
      if (A.TT.lobby.room) { A.TT.net.send({ t: 'leave' }); await sleep(200); A.TT.ui.showScreen('online'); await waitFor(() => A.document.querySelector('[data-new="pk"]'), 2000, 'online again'); }
      click(A, `[data-new="${game}"]`);
      await waitFor(() => A.TT.lobby.room && A.TT.lobby.room.game === game && A.TT.ui.screen === 'room', 3000, game + ' room');
      out.push(game + ': room ' + A.TT.lobby.room.code + ', rule controls: ' + A.document.querySelectorAll('[data-rsel],[data-rule],[data-role]').length);
      for (let i = 0; i < bots; i++) { click(A, '#addBot'); await waitFor(() => A.TT.lobby.room.seats.length === i + 2, 2000, 'bot'); }
      A.TT.net.send({ t: 'rules', rules: Object.assign({}, A.TT.lobby.room.rules, rules) });
      await sleep(150);
      if (game === 'ww') {
        // change a role from the page: add the hunter
        const tho = A.document.querySelector('[data-role="tho"]'); tho.checked = true; tho.dispatchEvent(new A.Event('change'));
        await waitFor(() => A.TT.lobby.room.rules.roles && A.TT.lobby.room.rules.roles.tho === 1, 2000, 'role picked');
        out.push('ww: host picked roles: ' + JSON.stringify(A.TT.lobby.room.rules.roles));
      }
      click(A, '#rStart');
      await waitFor(() => A.TT.simple.M && A.TT.simple.M.game === game, 3000, game + ' table');
      const root = A.document.getElementById('simple');
      out.push(game + ': table shown ' + !root.hidden + ', seats ' + root.querySelectorAll('.sseat').length + ', my cards ' + root.querySelectorAll('.s-me canvas.scard').length);
      if (game === 'ww') {
        const st = A.TT.simple.M.state; const me = A.TT.simple.M.viewer;
        const seenRoles = st.players.map((p, i) => (i === me ? 'me' : p.role)).filter((r) => r !== 'me' && r !== '?');
        out.push('ww: my role ' + st.players[me].role + '; other roles I can see: ' + (seenRoles.join(',') || 'none'));
      }
      const t0 = Date.now(); let clicks = 0;
      while (!(A.TT.simple.M && A.TT.simple.M.over) && Date.now() - t0 < ms) { if (stepSimple(A)) clicks++; await sleep(40); }
      await waitFor(() => A.document.querySelector('.modal.end'), 5000, game + ' end dialog');
      out.push(game + ': finished in ' + (Date.now() - t0) + 'ms after ' + clicks + ' clicks; result: ' + A.document.querySelector('.modal.end .end-head').textContent + '; log lines ' + root.querySelectorAll('.s-log li').length);
      A.TT.ui.closeAll();
    }
    // the new games: the artifact's board runner draws them, the server plays the bots
    for (const [game, bots, rules] of [['tl', 3, { timer: 20 }], ['ld', 2, { dice: 3 }], ['nt', 1, { timer: 15 }]]) {
      if (A.TT.lobby.room) { A.TT.net.send({ t: 'leave' }); await sleep(200); A.TT.ui.showScreen('online'); await waitFor(() => A.document.querySelector(`[data-new="${game}"]`), 2000, 'online again'); }
      click(A, `[data-new="${game}"]`);
      await waitFor(() => A.TT.lobby.room && A.TT.lobby.room.game === game && A.TT.ui.screen === 'room', 3000, game + ' room');
      const ctl = A.document.querySelectorAll('[data-rsel],[data-rule]').length;
      for (let i = 0; i < bots; i++) { click(A, '#addBot'); await waitFor(() => A.TT.lobby.room.seats.length === i + 2, 2000, 'bot'); }
      A.TT.net.send({ t: 'rules', rules: Object.assign({}, A.TT.lobby.room.rules, rules) }); await sleep(150);
      click(A, '#rStart');
      await waitFor(() => A.TT.srvplay.M && A.TT.srvplay.M.game === game, 3000, game + ' table');
      const P = () => A.TT.play.P;
      out.push(game + ': rule controls ' + ctl + ', board shown ' + !A.document.getElementById('board').hidden + ', board nodes ' + A.document.querySelectorAll('#board *').length);
      const t0 = Date.now(); let moves = 0; let ended = false;
      while (P() && P().state.phase !== 'over' && Date.now() - t0 < 120000) {
        const p = P(); const E = A.TT[game];
        if (game === 'nt' && moves >= 12 && !ended) { A.TT.net.send({ t: 'endGame' }); ended = true; }
        if (!p.sending && !p.inputLocked && E.waitingOn(p.state).includes(p.viewer)) {
          const L = E.legalActions(p.state, p.viewer);
          const a = L.find((x) => x.type !== 'pass' && x.type !== 'call') || L[0];
          if (a && A.TT.match.act(a, true)) moves++;
        }
        await sleep(60);
      }
      await waitFor(() => A.document.querySelector('.modal.end'), 8000, game + ' end dialog');
      const end = A.document.querySelector('.modal.end');
      out.push(game + ': finished in ' + (Date.now() - t0) + 'ms after ' + moves + ' moves; result: ' + end.querySelector('.end-head').textContent + '; buttons ' + [...end.querySelectorAll('.modal-btns .btn')].map((b) => b.textContent).join('/'));
      A.TT.ui.closeAll();
    }
  } catch (e) { out.push('FAILED: ' + (process.env.DBG ? e.stack : e.message)); process.exitCode = 1; }
  out.forEach((l) => console.log(l));
  console.log('client errors: ' + errors.length); [...new Set(errors)].slice(0, 12).forEach((e) => console.log(' - ' + e));
  if (errors.length) process.exitCode = 1;
  s.server.close(); s.hub.close(); setTimeout(() => process.exit(), 100);
})();
