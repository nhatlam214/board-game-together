// Helpers shared by the game adapters.
'use strict';

// Hidden cards are sent with placeholder ids, so a client can draw a card back
// without learning which card it is. Placeholders are positional (deck slot i,
// opponent hand slot j), so they carry no identity across states either.
const DECK_BASE = 10000;
const OPP_BASE = 20000;
const deckIds = (deck) => deck.map((_, i) => DECK_BASE + i);
const oppIds = (p, n) => Array.from({ length: n }, (_, j) => OPP_BASE + p * 1000 + j);
const isHiddenId = (id) => typeof id === 'number' && id >= DECK_BASE;

// Run a bot decision with a fallback to a safe legal action, as the original client did.
function botDecide(E, st, p, decide, fixColor) {
  let a = null;
  try { a = decide(E.view(st, p)); } catch (e) { a = null; }
  if (!a || !E.check(st, a).ok) {
    const L = E.legalActions(st, p);
    a = L.find((x) => x.type === 'draw' || x.type === 'pass' || x.type === 'accept') || L[0] || null;
    if (a && fixColor) fixColor(a);
  }
  return a;
}

module.exports = { DECK_BASE, OPP_BASE, deckIds, oppIds, isHiddenId, botDecide };
