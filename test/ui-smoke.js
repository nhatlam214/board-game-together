// Run: npm run test:ui   (needs the dev dependency jsdom)
// Loads the real client in two jsdom windows against a real server, walks the lobby by clicking,
// plays whole games and reports any client-side errors.
'use strict';
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const { createServer } = require(path.join(ROOT, 'server/index.js'));
const TTs = require(path.join(ROOT, 'server/engine'));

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

// One step of play for a window: answer whatever the table asks of me, using only my own view.
function autoplay(w) {
  const M = w.TT.netmatch.M; if (!M || M.over || M.inflight || M.animLock) return;
  const st = M.state; if (!st || st.phase === 'over') return;
  // click any open modal's first enabled option button (exercises the dialog code)
  const modal = w.document.querySelector('.modal-wrap .modal-btns button:not([disabled])');
  const E = st.game === 'cc' ? TTs.cc : TTs.bc; const me = M.viewer;
  let L = E.legalActions(st, me);
  if (st.game === 'cc') L = L.filter((a) => a.type !== 'play' || st.players[me].hand.includes(a.card));
  if (!L.length) return;
  if (modal && Math.random() < 0.5) { modal.click(); return; }
  if (st.game === 'bc') catCheck(w, M, st, me);
  let a = L.find((x) => x.type === 'play') || L.find((x) => x.type === 'pass') || L[Math.floor(Math.random() * L.length)];
  if (st.game === 'bc' && st.phase === 'react') { if (Math.random() < 0.8) a = L.find((x) => x.type === 'pass') || a; }
  if (st.game === 'cc' && a.type === 'play' && Math.random() < 0.15) a = L.find((x) => x.type === 'draw') || a;
  // use the page's own sender so the UI's in-flight lock and acks are exercised
  a = Object.assign({}, a); delete a.p;
  const aid = w.TT.net.act(a, st.actionId);
  if (aid) { M.inflight = aid; setTimeout(() => { if (w.TT.netmatch.M && w.TT.netmatch.M.inflight === aid) w.TT.netmatch.M.inflight = null; }, 1500); }
}

// Cat cards: a lone cat cannot be selected; a ready pair gets its own "Đánh đôi" button.
const CAT = { lone: 0, pair: 0, btn: 0, bad: [] };
function catCheck(w, M, st, me) {
  if (st.phase !== 'turn' || st.cur !== me || M.selected.size || M.inflight) return;
  const hand = st.players[me].hand; const by = {};
  hand.forEach((id) => { const c = st.cards[id]; if (c.k === 'cat') (by[c.cat] = by[c.cat] || []).push(id); });
  const labels = [...w.document.querySelectorAll('#actions button')].map((b) => b.textContent);
  const five = st.rules.combos === 'full' && new Set(hand.map((x) => st.cards[x]).filter((q) => q.k !== 'defuse' && q.k !== 'bomb').map(TTs.bc.kindKey)).size >= 5;
  for (const k in by) {
    const nm = TTs.bc.CATS[k].replace(/^Mèo /, '');
    const has = labels.includes('Đánh đôi ' + nm);
    if (by[k].length >= 2) { CAT.pair++; if (has) CAT.btn++; else CAT.bad.push('no pair button for ' + nm + ' in [' + labels.join(', ') + ']'); }
    else if (!five) {
      CAT.lone++; w.TT.netmatch.callbacks.onCardTap(by[k][0]);
      if (M.selected.size) CAT.bad.push('lone cat got selected'); M.selected.clear(); w.TT.netmatch.renderHUD();
      if (has) CAT.bad.push('pair button for a lone cat');
    }
  }
}

async function playToEnd(ws, label, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    for (const w of ws) autoplay(w);
    const over = ws.every((w) => w.TT.netmatch.M && w.TT.netmatch.M.state.phase === 'over');
    if (over) return Date.now() - t0;
    await sleep(40);
  }
  throw new Error(label + ' did not finish');
}

(async () => {
  const s = createServer({ hub: { timeScale: 0.15, graceMs: 400, lobbyGraceMs: 3000, hostGraceMs: 400 } });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  const out = [];
  try {
    // Host on 127.0.0.1, guest on localhost (separate storage, separate players)
    const A = await openPage(`http://127.0.0.1:${port}/`, 'A');
    out.push('A loaded, menu shown: ' + !!A.document.querySelector('#mOnline'));
    click(A, '#mOnline');
    // no name yet: the name prompt comes first and refuses a one-letter name
    await waitFor(() => A.document.querySelector('#nickIn'), 2000, 'name prompt');
    type(A, '#nickIn', 'A'); click(A, '#nickOk');
    out.push('one-letter name refused: ' + !A.document.querySelector('#nickErr').hidden);
    type(A, '#nickIn', 'An'); click(A, '#nickOk');
    await waitFor(() => A.document.querySelector('#oNewCC'), 2000, 'online screen');
    click(A, '#oNewCC');
    const code = await waitFor(() => A.TT.lobby.room && A.TT.lobby.room.code, 3000, 'room created');
    await waitFor(() => A.TT.ui.screen === 'room' && A.document.querySelector('#rStart'), 2000, 'room screen');
    out.push('room ' + code + ', url ' + A.location.pathname);

    const B = await openPage(`http://localhost:${port}/r/${code}`, 'B');
    // an invite link asks for the name, then joins straight away
    await waitFor(() => B.document.querySelector('#nickIn'), 2000, 'invite asks the name');
    type(B, '#nickIn', 'Binh'); click(B, '#nickOk');
    await waitFor(() => B.TT.lobby.room && B.TT.ui.screen === 'room', 3000, 'B in room');
    await waitFor(() => A.TT.lobby.room.seats.length === 2, 2000, 'A sees B');
    out.push('B joined by invite link; seats ' + A.TT.lobby.room.seats.map((x) => x.name).join(', '));

    // chat, add a bot, change a rule, guest readies, host starts
    type(B, '#chatIn', 'xin chao'); click(B, '#chatGo');
    await waitFor(() => A.document.querySelector('#chatList').textContent.includes('xin chao'), 2000, 'chat');
    click(A, '#addBot');
    await waitFor(() => A.TT.lobby.room.seats.length === 3, 2000, 'bot added');
    const sel = A.document.querySelector('[data-rsel="timeLimit"]'); sel.value = '15'; sel.dispatchEvent(new A.Event('change'));
    await waitFor(() => B.TT.lobby.room.rules.timeLimit === 15, 2000, 'rule synced');
    const bsel = B.document.querySelector('[data-rsel="timeLimit"]'); out.push('guest rule select disabled: ' + bsel.disabled);
    // coins: host picks the bronze table, guest checks in, buys an avatar in the shop and comes back
    await waitFor(() => A.TT.wallet.coins === 1000 && B.TT.wallet.coins === 1000, 2000, 'wallets');
    click(A, '[data-tier="bronze"]');
    await waitFor(() => B.TT.lobby.room.tier === 'bronze' && B.document.querySelector('.tier-row .seg button.on').dataset.tier === 'bronze', 2000, 'tier synced');
    out.push('tier synced; guest tier buttons disabled: ' + B.document.querySelector('[data-tier="gold"]').disabled + '; seat coin tags: ' + B.document.querySelectorAll('.seat .tag .coin').length);
    click(B, '[data-w="checkin"]');
    await waitFor(() => B.TT.wallet.coins === 1100, 2000, 'checkin');
    out.push('check-in +100, bar now: ' + B.document.querySelector('.wallet-bar').textContent.replace(/\s+/g, ' ').trim());
    click(B, '[data-w="shop"]');
    await waitFor(() => B.TT.ui.screen === 'shop' && B.document.querySelectorAll('.shop-item').length === 10, 2000, 'shop');
    const buyBtn = [...B.document.querySelectorAll('[data-kind="avatar"] .shop-item')].find((t) => t.textContent.includes('Phi Hành')).querySelector('button');
    buyBtn.click(); click(B, '.modal .btn.danger');
    await waitFor(() => B.TT.wallet.coins === 800 && B.TT.art.AVATARS.astro.unlock === null, 2000, 'bought');
    out.push('shop: bought astro, coins 800, avatar unlocked, tile says: ' + [...B.document.querySelectorAll('[data-kind="avatar"] .shop-item')].find((t) => t.textContent.includes('Phi Hành')).querySelector('button').textContent);
    click(B, '#shBack');
    await waitFor(() => B.TT.ui.screen === 'room' && B.document.querySelector('#rReady'), 2000, 'back to room');
    click(B, '#rReady');
    await waitFor(() => A.TT.lobby.room.seats.find((x) => x.name === 'Binh').ready, 2000, 'ready');
    click(A, '#rStart');
    await waitFor(() => A.TT.netmatch.M && B.TT.netmatch.M, 3000, 'match started in both');
    out.push('CC started; A hand ' + A.TT.netmatch.M.state.players[A.TT.netmatch.M.viewer].hand.length + ', B sees A hand ids ' + JSON.stringify(B.TT.netmatch.M.state.players[A.TT.netmatch.M.viewer].hand.slice(0, 3)));
    const t1 = await playToEnd([A, B], 'CC', 60000);
    await waitFor(() => A.document.querySelector('.modal.end') && B.document.querySelector('.modal.end'), 4000, 'end dialogs');
    out.push('payout line: ' + (A.document.querySelector('.modal.end .payout') || { textContent: 'none' }).textContent + ' | ' + (B.document.querySelector('.modal.end .payout') || { textContent: 'none' }).textContent + ' | coins now ' + A.TT.wallet.coins + '+' + B.TT.wallet.coins);
    out.push('CC finished in ' + t1 + 'ms; result dialog shown to both: yes; guest buttons: ' + [...B.document.querySelectorAll('.modal.end button')].map((b) => b.textContent).join('/'));

    // rematch from the end dialog, then back to lobby and switch to Boom Cats
    const rm = [...A.document.querySelectorAll('.modal-wrap button')].find((b) => /Đấu lại/.test(b.textContent));
    out.push('rematch button: ' + !!rm);
    const seed1 = A.TT.netmatch.M.seed;
    if (rm) rm.click();
    await waitFor(() => A.TT.netmatch.M && A.TT.netmatch.M.state.phase !== 'over' && B.TT.netmatch.M && B.TT.netmatch.M.state.phase !== 'over', 3000, 'rematch');
    out.push('rematch started (new deal: ' + (A.TT.netmatch.M.seed !== seed1) + ')');

    // guest drops mid-game, a bot covers, guest reloads and takes the seat back
    const bSeat = A.TT.netmatch.M.seats.findIndex((x) => x.name === 'Binh');
    const bTok = B.localStorage.getItem('tabletogether.online.token');
    B.close();
    await waitFor(() => A.TT.netmatch.M.seats.some((x) => x.name === 'Binh' && x.auto), 3000, 'bot covers B');
    out.push('B left: A shows seat as auto-played');
    const B2 = await openPage(`http://localhost:${port}/`, 'B2', bTok);
    out.push('B2 reused token: ' + (B2.localStorage.getItem('tabletogether.online.token') === bTok));
    await waitFor(() => B2.TT.netmatch.M, 3000, 'B2 back in match');
    await waitFor(() => !A.TT.netmatch.M.seats[bSeat].auto, 3000, 'B2 took seat back');
    out.push('B reconnected straight into the game, seat back in human hands');
    const t2 = await playToEnd([A, B2], 'CC rematch', 60000);
    out.push('rematch finished in ' + t2 + 'ms');
    await waitFor(() => A.document.querySelector('.modal.end'), 4000, 'end dialog 2');
    out.push('series line: ' + ((A.document.querySelector('.modal.end .series') || {}).textContent || 'none'));

    const lb = [...A.document.querySelectorAll('.modal-wrap button')].find((b) => /Về phòng chờ/.test(b.textContent));
    lb.click();
    await waitFor(() => A.TT.ui.screen === 'room' && !A.TT.netmatch.M && B2.TT.ui.screen === 'room', 3000, 'back to lobby');
    click(A, '[data-game="bc"]');
    await waitFor(() => B2.TT.lobby.room.game === 'bc', 2000, 'switched to bc');
    await sleep(100);
    if (!B2.TT.lobby.room.seats.find((x) => x.pid === B2.TT.net.pid).ready) click(B2, '#rReady');
    await waitFor(() => A.TT.lobby.room.seats.find((x) => x.pid === B2.TT.net.pid).ready, 2000, 'ready bc');
    click(A, '#rStart');
    await waitFor(() => A.TT.netmatch.M && B2.TT.netmatch.M && A.TT.netmatch.M.game === 'bc', 3000, 'bc started');
    const t3 = await playToEnd([A, B2], 'BC', 90000);
    out.push('Boom Cats finished in ' + t3 + 'ms');
    out.push('cat cards: lone taps refused ' + CAT.lone + ', pairs seen ' + CAT.pair + ', pair buttons shown ' + CAT.btn + (CAT.bad.length ? ', PROBLEMS: ' + CAT.bad.slice(0, 3).join(' | ') : ''));
    if (CAT.bad.length) throw new Error('cat card check failed');
    await sleep(500);
    out.push('table canvas drew frames: ' + (A.TT.table.state ? 'yes' : 'unknown'));
  } catch (e) {
    out.push('FAILED: ' + (process.env.DBG ? e.stack : e.message));
  }
  console.log(out.join('\n'));
  console.log('client errors: ' + errors.length);
  for (const e of [...new Set(errors)].slice(0, 15)) console.log(' - ' + e);
  for (const c of s.wss.clients) c.terminate(); s.wss.close(); s.server.close();
  process.exit(0);
})();
