// Builds public/index.html in style A (the artifact's "retro" look: pixel frames and background, readable bold text).
// Sources: client/page.html (the artifact page), client/server.css (lobby, wallet and table styles of this version),
// client/retro.css and client/css/*.css (the new games). Run: npm run build:page
'use strict';
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..'); const C = path.join(ROOT, 'client');
const read = (f) => fs.readFileSync(path.join(C, f), 'utf8');

let page = read('page.html');
// this version's own styles go in first so they get the same readable fonts
page = page.replace('</style>', () => '\n' + read('server.css') + '\n</style>');
page = retroize(page);
{ const extra = fs.readdirSync(path.join(C, 'css')).filter((f) => f.endsWith('.css')).sort().map((f) => '/* ' + f + ' */\n' + read('css/' + f)).join('\n');
  page = page.replace('</style>', () => '\n' + extra + '\n</style>'); }

const SCRIPTS = [
  '/shared/core.js', '/shared/cc.js', '/shared/ccbot.js', '/shared/bc.js', '/shared/bcbot.js', '/shared/econ.js', '/shared/std.js',
  '/shared/pk.js', '/shared/xd.js', '/shared/ww.js', '/shared/tl.js', '/shared/ntwords.js', '/shared/nt.js', '/shared/ld.js',
  '/js/art.js', '/js/art2.js', '/js/rart.js', '/js/audio.js', '/js/bg.js', '/js/store.js', '/js/text.js', '/js/table.js', '/js/match.js',
  '/js/play.js', '/js/tlui.js', '/js/ntui.js', '/js/ldui.js',
  '/js/net.js', '/js/netmatch.js', '/js/simple.js', '/js/srvplay.js', '/js/ui.js', '/js/wallet.js', '/js/lobby.js', '/js/boot.js',
];
const head = page.slice(0, page.indexOf('</style>') + 8);
let body = page.slice(page.indexOf('</style>') + 8);
body = body.replace('<button class="btn" id="btnLog">', '<button class="btn" id="btnChat" hidden aria-label="Nhắn cả bàn">CHAT</button>\n    <button class="btn" id="btnLog">');
body = body.replace(/<script>\s*\/\*__SCRIPTS__\*\/\s*<\/script>/, () => "<script>var TT_LOOK = 'retro';</script>\n" + SCRIPTS.map((s) => `<script src="${s}"></script>`).join('\n'));
const out = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#120e1c">
${head.replace(/<meta name="claude:[^>]*>\n?/, '')}
</head>
<body>
${body.trim()}
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'public', 'index.html'), out);
console.log('built public/index.html', out.length, 'bytes');

// same rules as the artifact's build.js (node build.js retro)
function retroize(p) {
  p = p.replace('Be+Vietnam+Pro:wght@400;600;800', 'Be+Vietnam+Pro:wght@400;500;600;700;800');
  const a = p.indexOf('<style>') + 7; const b = p.indexOf('</style>');
  let css = p.slice(a, b);
  css = css.replace("--f-pix:'VT323', ui-monospace, monospace;", "--f-pix:'Be Vietnam Pro', system-ui, sans-serif; --f-head:'VT323', ui-monospace, monospace;");
  const HEAD = /^\s*(\.screen h1|\.logo[^{]*|h1|\.guide-h|\.pbanner b|#hudTitle)\s*$/;
  css = css.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, d) => {
    if (!/^\s*\.logo\s*$/.test(sel)) d = d.replace(/var\(--f-logo\)/g, 'var(--f-head)');
    if (/^\s*(@|from|to|\d+%)/.test(sel) || !d.includes('var(--f-pix)')) return sel + '{' + d + '}';
    if (HEAD.test(sel) || /\.screen h1/.test(sel)) return sel + '{' + d.replace(/var\(--f-pix\)/g, 'var(--f-head)') + '}';
    d = d.replace(/font-size:(\d+(?:\.\d+)?)px/g, (mm, n) => `font-size:${Math.max(13, Math.round(+n * 0.74))}px`);
    if (/font-weight:\s*\d+/.test(d)) d = d.replace(/font-weight:\s*400/g, 'font-weight:700'); else d += ';font-weight:700';
    d = d.replace(/letter-spacing:[^;}]*/g, 'letter-spacing:0');
    return sel + '{' + d + '}';
  });
  css += '\n' + read('retro.css');
  return p.slice(0, a) + css + p.slice(b);
}
