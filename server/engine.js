// Loads the shared game engines and bots (the same files the browser uses) into Node.
// The engine files attach themselves to globalThis.TT.
'use strict';
const path = require('path');

const FILES = ['core', 'econ', 'cc', 'ccbot', 'bc', 'bcbot', 'std', 'pk', 'pkbot', 'xd', 'xdbot', 'ww', 'wwbot', 'tl', 'tlbot', 'ntwords', 'nt', 'ntbot', 'ld', 'ldbot'];
for (const f of FILES) require(path.join(__dirname, '..', 'shared', f + '.js'));

module.exports = globalThis.TT;
