/* WebSocket link to the TableTogether server: reconnects by itself and resumes with a saved token. */
(function (G) {
  const TT = G.TT;
  const KEY = 'tabletogether.online.token';
  const N = { ws: null, open: false, pid: null, token: null, off: 0, handlers: {}, queue: [], retry: 0, wanted: false, replaced: false, aid: 0 };
  try { N.token = G.localStorage.getItem(KEY); } catch (e) { N.token = null; }

  function url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  function emit(t, m) { (N.handlers[t] || []).forEach((fn) => { try { fn(m); } catch (e) { console.error(e); } }); }
  function on(t, fn) { (N.handlers[t] = N.handlers[t] || []).push(fn); }
  function profile() { const p = TT.store.d.profile; return { name: p.name, avatar: p.avatar }; }

  function connect() {
    N.wanted = true;
    if (N.ws && (N.ws.readyState === 0 || N.ws.readyState === 1)) return;
    let ws;
    try { ws = new WebSocket(url()); } catch (e) { return later(); }
    N.ws = ws;
    ws.onopen = () => {
      N.open = true; N.retry = 0;
      ws.send(JSON.stringify(Object.assign({ t: 'hello', token: N.token }, profile())));
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (typeof m.now === 'number') N.off = m.now - Date.now();
      if (m.t === 'welcome') {
        N.pid = m.pid; N.token = m.token;
        try { G.localStorage.setItem(KEY, m.token); } catch (e) { /* ignore */ }
        const q = N.queue.splice(0); q.forEach((x) => ws.send(JSON.stringify(x)));
        emit('up', m);
      }
      if (m.t === 'replaced') N.replaced = true;
      emit(m.t, m);
    };
    ws.onclose = () => {
      const was = N.open; N.open = false; N.ws = null;
      if (was) emit('down', {});
      if (N.replaced) { emit('replacedClose', {}); return; }
      later();
    };
    ws.onerror = () => {};
  }
  function later() {
    if (!N.wanted) return;
    N.retry = Math.min(N.retry + 1, 6);
    setTimeout(connect, [300, 700, 1500, 3000, 5000, 8000][N.retry - 1] || 8000);
  }
  function send(m) {
    if (N.ws && N.open && N.pid) { N.ws.send(JSON.stringify(m)); return true; }
    if (m.t !== 'act') N.queue.push(m); // game moves are never replayed late
    connect();
    return false;
  }
  function act(a, v) { const aid = ++N.aid; return send({ t: 'act', a, v, aid }) ? aid : null; }
  // server time -> performance.now() time
  function toPerf(t) { return performance.now() + (t - (Date.now() + N.off)); }
  function inviteUrl(code) { return location.origin + '/r/' + code; }

  // the server sends plain redacted states; play.js asks for this hook
  const unpack = (r) => r;
  TT.net = { connect, send, act, on, toPerf, inviteUrl, unpack, get pid() { return N.pid; }, get open() { return N.open && !!N.pid; }, retryNow() { N.replaced = false; N.retry = 0; connect(); } };
})(window);
