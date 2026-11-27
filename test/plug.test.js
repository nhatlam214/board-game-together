// Tiến lên, Nối từ and Xí ngầu nói dối on the server: two people and bots play to the end,
// nobody sees another seat's cards or dice, and a paid table pays out by place.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, Client, legalFor, sleep, TT } = require('./helpers');

function hidden(st, me) {
  if (st.rng) return 'rng sent';
  for (let i = 0; i < st.players.length; i++) {
    if (i === me) continue; const P = st.players[i];
    if (st.phase !== 'over' && P.hand && P.hand.some((c) => c !== '??')) return 'saw hand of ' + i;
    if (st.phase === 'bid' && P.dice && P.dice.some((d) => d !== '??')) return 'saw dice of ' + i;
  }
  return null;
}

async function playGame(game, bots, tier) {
  const S = await startServer();
  const a = await new Client(S.url, 'An').connect(); const b = await new Client(S.url, 'Bình').connect();
  try {
    a.send({ t: 'create', game, tier: tier || 'free' }); await a.wait((m) => m.t === 'room');
    b.send({ t: 'join', code: a.room.code }); await a.wait((m) => m.t === 'room' && m.room.seats.length === 2);
    a.send({ t: 'speed', speed: 'fast' });
    for (let i = 0; i < bots; i++) a.send({ t: 'addBot' });
    await a.wait((m) => m.t === 'room' && m.room.seats.length === 2 + bots);
    b.send({ t: 'ready', ready: true }); await a.wait((m) => m.t === 'room' && m.room.seats[1].ready);
    a.send({ t: 'start' });
    await Promise.all([a.wait((m) => m.t === 'match'), b.wait((m) => m.t === 'match')]);
    const leaks = []; const refused = [];
    for (const c of [a, b]) c.ws.on('message', (d) => { const m = JSON.parse(d); if ((m.t === 'match' || m.t === 'update') && m.state) { const e = hidden(m.state, c.you); if (e) leaks.push(e); } });
    const t0 = Date.now(); let acts = 0;
    while (!(a.over && b.over) && Date.now() - t0 < 60000) {
      // two people who always know a word never end Nối từ: after a while the host closes the game
      if (game === 'nt' && acts === 30) { a.send({ t: 'endGame' }); acts++; }
      for (const c of [a, b]) {
        const st = c.state; if (!st || st.phase === 'over' || !TT[game].waitingOn(st).includes(c.you)) continue;
        const L = legalFor(c); if (!L.length) continue;
        const x = L.find((y) => y.type !== 'pass' && y.type !== 'call') || L[0];
        const r = await c.act(x).catch(() => null); acts++;
        if (r && !r.ok && r.err !== 'stale' && !/Không có ván/.test(r.err)) refused.push(r.err + ' ' + JSON.stringify(x));
      }
      await sleep(25);
    }
    const up = a.msgs.find((m) => m.t === 'update' && m.over);
    return { a, b, up, leaks, refused, S };
  } catch (e) { a.close(); b.close(); await S.close(); throw e; }
}

for (const [game, bots] of [['tl', 2], ['nt', 1], ['ld', 2]]) {
  test(TT[game] ? game + ': people and bots finish a game, private info stays private' : game, async () => {
    const { a, b, up, leaks, refused, S } = await playGame(game, bots);
    try {
      assert.ok(up, 'the game ended');
      assert.equal(up.state.phase, 'over');
      assert.ok(up.state.result && up.state.result.order.length === 2 + bots, 'a full ranking');
      assert.deepEqual(leaks, []);
      assert.deepEqual(refused, []);
    } finally { a.close(); b.close(); await S.close(); }
  });
}

test('tl at a paid table pays out by place', async () => {
  const { a, b, up, S } = await playGame('tl', 1, 'bronze');
  try {
    assert.ok(up && up.payout);
    const order = up.state.result.order; const got = order.map((i) => up.payout[i]);
    // 3 seats: 1st 50 x 1.55, 2nd the fee back, 3rd 30% of it (bots pay nothing)
    const want = [77, 50, 15];
    order.forEach((seat, k) => { if (up.payout[seat].fee) assert.equal(got[k].got, want[k], 'place ' + (k + 1)); });
  } finally { a.close(); b.close(); await S.close(); }
});
