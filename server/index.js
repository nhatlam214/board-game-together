// TableTogether server: one Node process serves the web client and the WebSocket game server.
// Run: npm start   (PORT=3000 by default)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { Hub } = require('./rooms');

const ROOT = path.join(__dirname, '..');
const STATIC = [
  { prefix: '/shared/', dir: path.join(ROOT, 'shared') },
  { prefix: '/', dir: path.join(ROOT, 'public') },
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function serveStatic(req, res) {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  let p = decodeURIComponent(url.pathname);
  if (p === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (p === '/' || /^\/r\/[A-Za-z0-9]{3,8}\/?$/.test(p)) p = '/index.html'; // invite links: /r/CODE
  for (const s of STATIC) {
    if (!p.startsWith(s.prefix)) continue;
    const file = path.normalize(path.join(s.dir, p.slice(s.prefix.length)));
    if (!file.startsWith(s.dir + path.sep)) break; // no escaping the folder
    return fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy'); }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
        'cache-control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=300',
        'x-content-type-options': 'nosniff',
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  }
  res.writeHead(404); res.end();
}

function createServer(opts = {}) {
  const hub = new Hub(opts.hub || {});
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res);
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('connection', (ws, req) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    hub.attach(ws, fwd || (req.socket && req.socket.remoteAddress) || '');
  });
  // drop dead connections so seats show as offline quickly
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false; try { ws.ping(); } catch (e) { /* ignore */ }
    }
  }, 15000);
  beat.unref();
  server.on('close', () => { clearInterval(beat); hub.close(); });
  return { server, wss, hub };
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

if (require.main === module) {
  const PORT = +process.env.PORT || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
  const { server, hub } = createServer({ hub: { graceMs: +process.env.GRACE_MS || 30000, dataDir: DATA_DIR, log: (...a) => console.log(new Date().toISOString(), ...a) } });
  server.listen(PORT, HOST, () => {
    console.log(`TableTogether đang chạy ở cổng ${PORT}`);
    console.log(`  Trên máy này:      http://localhost:${PORT}`);
    for (const ip of lanAddresses()) console.log(`  Cùng mạng Wi-Fi:   http://${ip}:${PORT}`);
    console.log(`  Xu của người chơi lưu ở: ${path.join(DATA_DIR, 'players.json')}`);
  });
  const stop = () => { hub.wallets.flush(); server.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

module.exports = { createServer };
