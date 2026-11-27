// Multiplayer tests: real WebSocket clients against a real server on a free port.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { startServer, Client, legalFor, sleep, TT } = require('./helpers');

const get = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej));

// Open a room with two people (+ bots) and start it.
async function table(S, game, bots = 1, rules) {
  const a = await new Client(S.url, 'An').connect();
  const b = await new Client(S.url, 'Bình').connect();
  a.send({ t: 'create', game });
  await a.wait((m) => m.t === 'room');
  b.send({ t: 'join', code: a.room.code });
  await b.wait((m) => m.t === 'room' && m.room.seats.length === 2);
  for (let i = 0; i < bots; i++) a.send({ t: 'addBot', diff: 'hard' });
  if (rules) a.send({ t: 'rules', rules });
  b.send({ t: 'ready', ready: true });
  await a.wait((m) => m.t === 'room' && m.room.seats.length === 2 + bots && m.room.seats[1].ready);
  a.send({ t: 'start' });
  await Promise.all([a.wait((m) => m.t === 'match'), b.wait((m) => m.t === 'match')]);
  return { a, b, code: a.room.code, room: () => S.hub.rooms.get(a.room.code) };
}

// What one player is allowed to know, checked on every state and event they receive.
function checkPrivacy(c, truth) {
  const st = c.state; const me = c.you;
  if (st.game === 'pk') {
    st.players.forEach((pl, p) => {
      if (p === me) assert.deepEqual(pl.hole, truth.players[p].hole, 'own hole cards match the server');
      else pl.hole.forEach((c) => assert.equal(c, '??', `seat ${p} hole cards leaked to seat ${me}`));
    });
    assert.equal(st.deck.length, 0, 'deck leaked'); assert.equal(st.rng, 0, 'random state leaked');
    return;
  }
  if (st.game === 'xd') {
    st.players.forEach((pl, p) => {
      if (p === me || truth.players[p].shown) assert.deepEqual(pl.hand, truth.players[p].hand, 'visible hand matches the server');
      else pl.hand.forEach((c) => assert.equal(c, '??', `seat ${p} xì dách hand leaked to seat ${me}`));
    });
    assert.equal(st.deck.length, 0, 'deck leaked'); assert.equal(st.rng, 0, 'random state leaked');
    return;
  }
  if (st.game === 'ww') {
    const meWolf = truth.players[me].role === 'soi';
    st.players.forEach((pl, p) => {
      const may = p === me || truth.players[p].revealed || (meWolf && truth.players[p].role === 'soi') || truth.phase === 'over';
      if (!may) assert.equal(pl.role, '?', `seat ${p}'s role leaked to seat ${me}`);
      else assert.equal(pl.role, truth.players[p].role);
    });
    if (st.phase !== 'over') {
      Object.keys(st.seen || {}).forEach((k) => assert.equal(+k, me, 'someone else\'s seer results leaked'));
      if (!meWolf) assert.deepEqual(st.nv.wolf, {}, 'wolf picks leaked to a non-wolf');
      if (truth.players[me].role !== 'phu') assert.equal(st.potions, null, 'witch potions leaked');
    }
    assert.equal(st.rng, 0);
    return;
  }
  st.players.forEach((pl, p) => {
    if (p === me) assert.deepEqual(pl.hand, truth.players[p].hand, 'own hand matches the server');
    else pl.hand.forEach((id) => assert.ok(id >= 20000, `opponent card id leaked to seat ${me}`));
  });
  st.deck.forEach((id) => assert.ok(id >= 10000, 'deck order leaked'));
  assert.equal(st.rng, 0, 'random state leaked');
  if (st.game === 'cc') {
    if (st.w4) assert.ok(!('illegal' in st.w4), 'whether a +4 was legal leaked');
    if (st.cur !== me && st.drawn !== null) assert.equal(st.drawn, -1, 'someone else\'s drawn card leaked');
  } else {
    if (st.react) st.react.passed.forEach((x, i) => { if (i !== me) assert.equal(x, false, 'who passed on a reaction leaked'); });
    st.know.forEach((k, i) => { if (i !== me) assert.equal(k.length, 0, 'someone else\'s peek leaked'); });
    if (st.pick && st.cur !== me) assert.equal(st.pick.options.length, 0, 'pick options leaked');
    assert.equal(st.removed.length, 0, 'removed cards leaked');
  }
}
function checkEvents(c, evs) {
  for (const e of evs) {
    if (e.t === 'draw' && e.p !== c.you) assert.ok(!('id' in e) && !('ids' in e) && !('card' in e) && !('cards' in e), 'another player\'s draw leaked: ' + JSON.stringify(e));
    if ((e.t === 'steal' || e.t === 'give') && e.from !== c.you && e.to !== c.you) assert.ok(!('id' in e) && !('card' in e), 'a swap between others leaked');
    if (e.t === 'hit' && e.p !== c.you) assert.ok(!('card' in e), 'another player\'s xì dách draw leaked');
    if ((e.t === 'wolfPick' || e.t === 'peek' || e.t === 'lovers' || e.t === 'witchTurn' || e.t === 'acted') && c.state && c.state.game === 'ww' && c.state.phase !== 'over') {
      const R = c.truth && c.truth(); if (R) { const role = R.players[c.you].role; if (e.t === 'wolfPick') assert.equal(role, 'soi', 'wolf pick sent to a non-wolf'); if (e.t === 'peek' || e.t === 'acted') assert.equal(e.p, c.you, 'a private night move leaked'); if (e.t === 'witchTurn') assert.equal(role, 'phu'); }
    }
    if (e.t === 'future' && e.p !== c.you) assert.ok(!('ids' in e) && !('cards' in e), 'another player\'s peek leaked');
  }
}

// Play until the end: each person answers whatever the table asks of them, from their own view only.
async function playOut(t, ms = 60000, pick) {
  const { a, b } = t; const stats = { acts: 0, stale: 0, refused: [] };
  for (const c of [a, b]) {
    c.ws.on('message', (d) => {
      const m = JSON.parse(d);
      if (m.t !== 'update' && m.t !== 'match') return;
      const R = t.room(); if (!R || !R.match) return;
      // the server applies before it sends, so truth is at least as new as this message
      if (R.match.state.actionId === m.state.actionId) checkPrivacy(c, R.match.state);
      if (m.t === 'update') checkEvents(c, m.events);
    });
  }
  const t0 = Date.now();
  while (!(a.over && b.over) && Date.now() - t0 < ms) {
    await Promise.all([a, b].map(async (c) => {
      const st = c.state; if (!st || st.phase === 'over') return;
      const E = TT[st.game];
      if (!E.waitingOn(st).includes(c.you)) return;
      const L = legalFor(c); if (!L.length) return;
      const x = (pick && pick(st, L)) || L[Math.floor(Math.random() * L.length)];
      const r = await c.act(x); stats.acts++;
      if (!r.ok) { if (r.err === 'stale') stats.stale++; else stats.refused.push(r.err + ' ' + JSON.stringify(x)); }
    }));
    await sleep(3);
  }
  return stats;
}

test('the web page, invite links and health check are served', async () => {
  const S = await startServer();
  try {
    const home = await get(S.http + '/');
    assert.equal(home.status, 200); assert.match(home.body, /<!doctype html>/i); assert.match(home.body, /\/js\/netmatch\.js/);
    assert.equal((await get(S.http + '/r/ABCDE')).status, 200);
    assert.equal((await get(S.http + '/shared/cc.js')).status, 200);
    assert.equal((await get(S.http + '/health')).body, 'ok');
    assert.equal((await get(S.http + '/../server/rooms.js')).status, 404);
    assert.equal((await get(S.http + '/%2e%2e/server/rooms.js')).status, 404);
  } finally { await S.close(); }
});

test('lobby: create, join by code, ready, host-only controls, chat, host hand-over', async () => {
  const S = await startServer();
  const a = await new Client(S.url, 'An').connect();
  const b = await new Client(S.url, 'Bình').connect();
  try {
    a.send({ t: 'create', game: 'cc' });
    await a.wait((m) => m.t === 'room');
    assert.match(a.room.code, /^[A-Z0-9]{5}$/);
    b.send({ t: 'join', code: 'ZZZZZ' });
    const e = await b.wait((m) => m.t === 'error');
    assert.equal(e.code, 'noroom');
    b.send({ t: 'join', code: a.room.code.toLowerCase() });
    await a.wait((m) => m.t === 'room' && m.room.seats.length === 2);
    await b.got((m) => m.t === 'room');
    assert.equal(b.room.host, a.pid);

    // a guest cannot run the room
    for (const m of [{ t: 'addBot' }, { t: 'start' }, { t: 'game', game: 'bc' }, { t: 'kick', pid: a.pid }]) {
      const n = b.errors.length; b.send(m);
      await b.wait((x) => x.t === 'error');
      assert.equal(b.errors.length, n + 1);
    }
    assert.equal(a.room.seats.length, 2); assert.equal(a.room.game, 'cc');

    // rules are cleaned on the server
    a.send({ t: 'rules', rules: { timeLimit: 999, handSize: 7, lastPenalty: 2, evil: 'x' } });
    await b.wait((m) => m.t === 'room' && m.room.rules.lastPenalty === 2);
    assert.notEqual(b.room.rules.timeLimit, 999); assert.ok(!('evil' in b.room.rules));

    // start waits for everyone to be ready
    a.send({ t: 'addBot', diff: 'easy' });
    await a.wait((m) => m.t === 'room' && m.room.seats.length === 3);
    a.send({ t: 'start' });
    await a.wait((m) => m.t === 'error');
    assert.equal(a.room.status, 'lobby');

    b.send({ t: 'chat', text: '<b>chào</b>' });
    const ch = await a.wait((m) => m.t === 'chat');
    assert.equal(ch.line.text, '<b>chào</b>', 'chat is passed as text; the page escapes it');

    a.send({ t: 'host', pid: b.pid });
    await b.wait((m) => m.t === 'room' && m.room.host === b.pid);
    // the old host leaving the lobby does not break the room
    a.send({ t: 'leave' });
    await b.wait((m) => m.t === 'room' && m.room.seats.filter((s) => s.kind === 'human').length === 1);
    assert.equal(b.room.host, b.pid);
  } finally { a.close(); b.close(); await S.close(); }
});

for (const game of ['cc', 'bc']) {
  test(`${game}: a full game with 2 people and 2 bots finishes, and nobody sees hidden cards`, async () => {
    const S = await startServer();
    const t = await table(S, game, 2);
    try {
      assert.equal(t.a.state.players.length, 4);
      assert.notEqual(t.a.you, t.b.you);
      const pick = (st, L) => (st.game === 'bc' && st.phase === 'react' ? L.find((x) => x.type === 'pass') : null);
      const s = await playOut(t, 60000, pick);
      assert.ok(t.a.over && t.b.over, 'game finished for both');
      assert.deepEqual(s.refused, [], 'no legal move from a player\'s own view was refused');
      assert.equal(t.a.state.winner, t.b.state.winner);
      assert.equal(t.a.state.winner, t.room().match.state.winner);
      assert.deepEqual(t.a.errors, []); assert.deepEqual(t.b.errors, []);
      // rematch keeps the same seats and counts the series
      t.a.send({ t: 'rematch' });
      const m = await t.b.wait((x) => x.t === 'match' && x.fresh);
      assert.equal(m.series.n, 2); assert.equal(m.series.wins.reduce((x, y) => x + y, 0), 1);
    } finally { t.a.close(); t.b.close(); await S.close(); }
  });
}

test('old or repeated moves: stale version refused, duplicate id answered once, a move out of turn refused', async () => {
  const S = await startServer({ timeScale: 1 }); // real bot speed, so the table waits for us
  const t = await table(S, 'cc', 0);
  try {
    await sleep(50);
    const { a, b } = t;
    const cur = a.state.cur === a.you ? a : b; const other = cur === a ? b : a;
    const v = cur.state.actionId;

    // out of turn
    const L = legalFor(cur); const x = L.find((q) => q.type === 'draw') || L[0];
    const r0 = await other.act(x, v);
    assert.equal(r0.ok, false); assert.notEqual(r0.err, 'stale');

    // the same click sent twice with the same id: applied once
    const aid = ++cur.aid;
    cur.send({ t: 'act', a: x, v, aid }); cur.send({ t: 'act', a: x, v, aid });
    await cur.got((m) => m.t === 'ack' && m.aid === aid); await sleep(50);
    const acks = cur.msgs.filter((m) => m.t === 'ack' && m.aid === aid);
    assert.equal(acks.length, 2);
    assert.ok(acks.every((k) => k.ok)); assert.ok(acks.some((k) => k.dup));
    await sleep(30);
    assert.equal(t.room().match.state.actionId, v + 1, 'applied exactly once');

    // a move made against an old table is refused and the player is resynced
    const before = cur.msgs.filter((m) => m.t === 'match').length;
    const r1 = await cur.act({ type: 'pass' }, v);
    assert.equal(r1.ok, false); assert.equal(r1.err, 'stale');
    await cur.got((m) => m.t === 'match' && cur.msgs.filter((q) => q.t === 'match').length > before);
    assert.equal(cur.state.actionId, t.room().match.state.actionId);

    // the client cannot act as someone else
    const r2 = await other.act(Object.assign({}, legalFor(cur)[0], { p: cur.you }), t.room().match.state.actionId);
    assert.equal(r2.ok, false);
  } finally { t.a.close(); t.b.close(); await S.close(); }
});

test('two players hit the same Boom Cats reaction window at once: both answers counted, state stays consistent', async () => {
  const S = await startServer({ timeScale: 1 });
  const t = await table(S, 'bc', 0, { combos: 'full', handSize: 7 });
  try {
    const { a, b } = t;
    // play until someone plays an action card and the other may react; then both send at the same moment
    let hits = 0; const t0 = Date.now();
    while (hits < 3 && !a.over && Date.now() - t0 < 30000) {
      const st = a.state;
      if (st.phase === 'react') {
        const v = st.actionId;
        const moves = [a, b].map((c) => { const L = legalFor(c); return L.find((q) => q.type === 'pass') || L[0]; });
        const res = await Promise.all([a, b].map((c, i) => (moves[i] ? c.act(moves[i], v) : null)));
        hits++;
        const ok = res.filter((r) => r && r.ok).length; const stale = res.filter((r) => r && !r.ok && (r.err === 'stale' || r.err === 'Đã bỏ qua')).length; // a second look at a window we already answered
        assert.equal(ok + stale, res.filter(Boolean).length, 'only ok or stale, never a broken state: ' + JSON.stringify(res));
        await sleep(30);
        continue;
      }
      const c = TT.bc.waitingOn(st).includes(a.you) ? a : TT.bc.waitingOn(b.state).includes(b.you) ? b : null;
      if (c) {
        const L = legalFor(c);
        const x = L.find((q) => q.type === 'play' && c.state.cards[q.cards[0]] && ['skip', 'attack', 'shuffle', 'future'].includes(c.state.cards[q.cards[0]].k)) || L.find((q) => q.type === 'draw') || L[0];
        if (x) await c.act(x);
      }
      await sleep(5);
    }
    assert.ok(hits > 0, 'reached a reaction window');
    const R = t.room().match.state;
    const all = [...R.deck, ...R.discard, ...R.removed, ...R.players.flatMap((p) => p.hand)];
    if (R.defuse) all.push(R.defuse.bomb);
    assert.equal(new Set(all).size, R.cards.length, 'no card lost or duplicated');
  } finally { t.a.close(); t.b.close(); await S.close(); }
});

test('disconnect: a bot plays the seat after the grace period; reconnecting with the token takes it back', async () => {
  const S = await startServer({ graceMs: 200 });
  const t = await table(S, 'cc', 1);
  try {
    const { a, b } = t; const seat = b.you; const token = b.token;
    b.close();
    await a.wait((m) => m.t === 'seats' && m.seats[seat].online === false);
    await a.wait((m) => m.t === 'seats' && m.seats[seat].auto === true, 3000);
    // the game keeps moving while they are away
    const v0 = t.room().match.state.actionId;
    const t1 = Date.now();
    while (Date.now() - t1 < 500 && !a.over) {
      if (TT.cc.waitingOn(a.state).includes(a.you)) { const L = legalFor(a); if (L.length) await a.act(L[0]); }
      await sleep(5);
    }
    const R = t.room().match;
    if (R.state.phase !== 'over') assert.ok(R.state.actionId > v0, 'bot covered the empty seat');

    const b2 = new Client(S.url, 'Bình');
    await b2.connect(token);
    assert.equal(b2.pid, b.pid, 'same player');
    const m = await b2.got((x) => x.t === 'match');
    assert.equal(m.you, seat, 'same seat');
    await a.wait((x) => x.t === 'seats' && x.seats[seat].auto === false && x.seats[seat].online === true);
    assert.deepEqual(b2.state.players[seat].hand, t.room().match.state.players[seat].hand);

    // a second tab with the same token replaces the first
    const b3 = new Client(S.url, 'Bình');
    await b3.connect(token);
    await b2.got((x) => x.t === 'replaced');
    b2.close(); b3.close();
  } finally { t.a.close(); await S.close(); }
});

test('joining a running game puts you on the waiting list; you get a seat at the rematch', async () => {
  const S = await startServer({ timeScale: 1 });
  const t = await table(S, 'cc', 0);
  const c = await new Client(S.url, 'Chi').connect();
  try {
    c.send({ t: 'join', code: t.code });
    await c.wait((m) => m.t === 'room' && m.room.waiting.some((w) => w.pid === c.pid));
    assert.ok(!c.match, 'no cards for a late joiner');
    t.a.send({ t: 'rematch' }); // not over yet: refused
    await t.a.wait((m) => m.t === 'error');
    t.a.send({ t: 'lobby' });
    await c.wait((m) => m.t === 'room' && m.room.status === 'lobby');
    assert.ok(c.room.seats.some((s) => s.pid === c.pid), 'waiting player got a seat');
  } finally { t.a.close(); t.b.close(); c.close(); await S.close(); }
});

test('pk: a poker session with 2 people and 2 bots finishes, chips are conserved, hole cards stay private', async () => {
  const S = await startServer();
  const t = await table(S, 'pk', 2, { stack: 100, bb: 10, hands: 10, blindUp: 4 });
  try {
    const R0 = t.room().match.state;
    const total = (st) => st.players.reduce((a, p) => a + p.stack + p.total, 0);
    const T0 = total(R0);
    // humans play sensibly-ish: mostly call/check, sometimes raise or fold
    const pick = (st, L) => { const r = Math.random(); return r < 0.15 ? L.find((x) => x.type === 'fold') : r < 0.3 ? L.find((x) => x.type === 'raise') : L.find((x) => x.type === 'check' || x.type === 'call'); };
    const s = await playOut(t, 60000, pick);
    assert.ok(t.a.over && t.b.over, 'session finished for both');
    assert.deepEqual(s.refused, []);
    const R = t.room().match.state;
    assert.equal(total(R), T0, 'chips conserved');
    assert.equal(t.a.state.winner, R.winner);
    // a showdown reveals only the hands that were still in
    const wins = t.a.events.filter((e) => e.t === 'win' && e.show);
    for (const w of wins) for (const k of Object.keys(w.shown)) assert.equal(w.shown[k].length, 2);
  } finally { t.a.close(); t.b.close(); await S.close(); }
});

test('xd: a xì dách session with 2 people and 3 bots runs to the end, chips conserved, hands private until settled', async () => {
  const S = await startServer();
  const t = await table(S, 'xd', 3, { stack: 100, minBet: 10, rounds: 6 });
  try {
    const R0 = t.room().match.state; const T0 = R0.players.reduce((a, p) => a + p.stack, 0);
    assert.equal(R0.rules.minBet, 10); assert.equal(R0.rules.maxBet, 50);
    const s = await playOut(t, 60000, (st, L) => (st.phase === 'bet' ? L[Math.floor(Math.random() * L.length)] : L.find((x) => x.type === (TT.xd.points(st.players[st.me].hand) < 17 ? 'hit' : 'stand')) || L[0]));
    assert.ok(t.a.over && t.b.over, 'session finished');
    assert.deepEqual(s.refused, []);
    const R = t.room().match.state;
    assert.equal(R.players.reduce((a, p) => a + p.stack, 0), T0, 'chips conserved');
    assert.ok(R.round >= 1);
    assert.deepEqual(t.a.state.result.order, R.result.order);
  } finally { t.a.close(); t.b.close(); await S.close(); }
});

test('ww: a ma sói game with 2 people and 5 bots runs to a result; roles and night moves stay private', async () => {
  const S = await startServer();
  const t = await table(S, 'ww', 5, { roles: { soi: 2, tien: 1, bv: 1, phu: 1 }, talk: 30, timeLimit: 30 });
  t.a.truth = t.b.truth = () => { const r = t.room(); return r && r.match && r.match.state; };
  try {
    const R0 = t.room().match.state;
    assert.deepEqual(R0.players.map((p) => p.role).sort(), ['bv', 'dan', 'dan', 'phu', 'soi', 'soi', 'tien']);
    const s = await playOut(t, 90000);
    assert.ok(t.a.over && t.b.over, 'game reached a result');
    assert.deepEqual(s.refused, []);
    const R = t.room().match.state;
    assert.ok(['village', 'wolf', 'lovers'].includes(R.win));
    // at the end every role is public
    assert.deepEqual(t.a.state.players.map((p) => p.role), R.players.map((p) => p.role));
  } finally { t.a.close(); t.b.close(); await S.close(); }
});

test('ww: the host cannot start a deck that does not fit the table; ending early refunds the fee', async () => {
  const S = await startServer();
  const a = await new Client(S.url, 'An').connect();
  try {
    a.send({ t: 'create', game: 'ww', tier: 'bronze' }); await a.wait((m) => m.t === 'room');
    for (let i = 0; i < 4; i++) a.send({ t: 'addBot' });
    await a.wait((m) => m.t === 'room' && m.room.seats.length === 5);
    a.send({ t: 'rules', rules: { roles: { soi: 3, tien: 1 } } }); await a.wait((m) => m.t === 'room' && m.room.rules.roles && m.room.rules.roles.soi === 3);
    a.send({ t: 'start' }); const e = await a.wait((m) => m.t === 'error'); assert.match(e.msg, /Sói phải ít hơn/);
    a.send({ t: 'rules', rules: { roles: null } }); await a.wait((m) => m.t === 'room' && !m.room.rules.roles);
    a.send({ t: 'start' }); await a.wait((m) => m.t === 'match');
    await a.got((m) => m.t === 'wallet' && m.coins === 950);
    a.send({ t: 'endGame' });
    await a.got((m) => m.t === 'update' && m.over);
    const w = await a.got((m) => m.t === 'wallet' && m.refund === 50); assert.equal(w.coins, 1000);
  } finally { a.close(); await S.close(); }
});
