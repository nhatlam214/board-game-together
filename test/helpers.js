// Test helpers: start a server on a free port and drive it with real WebSocket clients.
'use strict';
const WebSocket = require('ws');
const { createServer } = require('../server/index.js');
const TT = require('../server/engine');

async function startServer(hubOpts) {
  const s = createServer({ hub: Object.assign({ timeScale: 0.05, graceMs: 300, lobbyGraceMs: 2000, hostGraceMs: 300 }, hubOpts || {}) });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  return {
    ...s, port, url: `ws://127.0.0.1:${port}/ws`, http: `http://127.0.0.1:${port}`,
    close: () => new Promise((r) => { for (const c of s.wss.clients) c.terminate(); s.wss.close(); s.server.close(() => r()); }),
  };
}

class Client {
  constructor(url, name) {
    this.url = url; this.name = name; this.msgs = []; this.waiters = [];
    this.room = null; this.match = null; this.state = null; this.you = null; this.token = null; this.pid = null;
    this.events = []; this.acks = new Map(); this.aid = 0; this.errors = []; this.updates = 0;
  }
  connect(token) {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.on('open', () => { this.send({ t: 'hello', token: token || this.token, name: this.name, avatar: 'you' }); });
      this.ws.on('message', (d) => this.onMsg(JSON.parse(d)));
      this.ws.on('error', reject);
      this.ws.on('close', () => { this.closed = true; });
      this.wait((m) => m.t === 'welcome', 3000).then((m) => { this.token = m.token; this.pid = m.pid; resolve(this); }, reject);
      this.closed = false;
    });
  }
  onMsg(m) {
    this.msgs.push(m);
    if (m.t === 'room') this.room = m.room;
    if (m.t === 'match') { this.match = m; this.state = m.state; this.you = m.you; this.seats = m.seats; }
    if (m.t === 'update') { this.state = m.state; this.events.push(...m.events); this.updates++; if (m.over) this.over = true; }
    if (m.t === 'seats') this.seats = m.seats;
    if (m.t === 'ack') this.acks.set(m.aid, m);
    if (m.t === 'error') this.errors.push(m.msg);
    for (const w of this.waiters.slice()) if (w.pred(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); clearTimeout(w.t); w.resolve(m); }
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  wait(pred, ms = 5000) {
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.t = setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); reject(new Error(this.name + ': timed out waiting')); }, ms);
      this.waiters.push(w);
    });
  }
  // like wait(), but also counts a message that already arrived
  got(pred, ms = 5000) { const m = this.msgs.find(pred); return m ? Promise.resolve(m) : this.wait(pred, ms); }
  async act(a, v) {
    const aid = ++this.aid;
    this.send({ t: 'act', a, v: v == null ? this.state.actionId : v, aid });
    return this.wait((m) => m.t === 'ack' && m.aid === aid, 3000);
  }
  close() { try { this.ws.terminate(); } catch (e) { /* ignore */ } }
}

// A simple player that answers whatever the table asks of it, using only its own masked view.
function legalFor(c) {
  const st = c.state; if (!st || st.phase === 'over') return [];
  const E = TT[st.game];
  const me = c.you;
  let L = E.legalActions(st, me);
  if (st.game === 'cc') L = L.filter((a) => a.type !== 'play' || st.players[me].hand.includes(a.card));
  return L;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { startServer, Client, legalFor, sleep, TT };
