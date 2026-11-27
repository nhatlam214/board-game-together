// Game registry. To add a game: write an adapter with the same shape as cc.js
// (create/check/step/waitingOn/plan/mask/filterEvents/...), register it here,
// and teach the browser client to draw it (public/js/table.js + netmatch.js).
'use strict';
const GAMES = {
  cc: require('./cc'),
  bc: require('./bc'),
  pk: require('./pk'),
  xd: require('./xd'),
  ww: require('./ww'),
  tl: require('./plug').tl,
  nt: require('./plug').nt,
  ld: require('./plug').ld,
};
module.exports = GAMES;
