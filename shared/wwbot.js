/* Ma sói bots. They read only what view() shows them plus the public record: who said what, who voted for whom,
   and the roles of the dead. Each keeps a suspicion score per living player; wolves know their pack and hunt
   whoever looks dangerous. Day talk comes out as 'say' moves so people (and other bots) can weigh it. */
(function (G) {
  const TT = G.TT;
  // a stable per-bot opinion so it does not flip every tick
  function hash(a, b, c) { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  function knowledge(v, me) {
    const P = v.players; const wolfMe = P[me].role === 'soi';
    const pack = new Set(); if (wolfMe) P.forEach((q, i) => { if (q.role === 'soi') pack.add(i); });
    const seen = (v.seen && v.seen[me]) || {};
    const deadRole = {}; P.forEach((q, i) => { if (!q.alive && q.role !== '?') deadRole[i] = q.role; });
    return { wolfMe, pack, seen, deadRole };
  }
  function suspicion(v, me, diff) {
    const K = knowledge(v, me); const P = v.players; const S = {};
    const noise = diff === 'easy' ? 0.5 : diff === 'normal' ? 0.3 : 0.18;
    P.forEach((q, i) => { if (q.alive && i !== me) S[i] = 0.25 + hash(me + 1, i + 1, v.day) * noise; });
    const claims = {}; // seer claims: who -> [{target, wolf}]
    for (const e of v.pub || []) {
      if (e.t === 'say' && e.kind === 'claim' && e.target >= 0) (claims[e.p] = claims[e.p] || []).push(e);
      if (e.t === 'say' && e.kind === 'accuse' && S[e.target] != null) S[e.target] += 0.06;
      // voting against someone who turned out to be a villager looks bad
      if ((e.t === 'lynch') && e.votes && K.deadRole[e.p] && K.deadRole[e.p] !== 'soi') for (const vtr in e.votes) if (e.votes[vtr] === e.p && S[vtr] != null) S[vtr] += 0.12;
      if ((e.t === 'lynch') && e.votes && K.deadRole[e.p] === 'soi') for (const vtr in e.votes) if (e.votes[vtr] === e.p && S[vtr] != null) S[vtr] -= 0.08;
    }
    // more than one living seer claim: they cannot all be honest
    const claimers = Object.keys(claims).map(Number).filter((i) => P[i].alive || K.deadRole[i]);
    for (const c of claimers) {
      const fake = (K.deadRole[c] && K.deadRole[c] !== 'tien') || (P[me].role === 'tien' && c !== me);
      for (const e of claims[c]) {
        if (S[e.target] == null) continue;
        const trust = fake ? -0.3 : claimers.length > 1 ? 0.25 : 0.55;
        S[e.target] += e.wolf ? trust : -trust * 0.6;
      }
      if (S[c] != null) S[c] += fake ? 0.6 : claimers.length > 1 ? 0.15 : -0.25;
    }
    for (const t in K.seen) if (S[t] != null) S[t] = K.seen[t] ? 2 : -1;
    if (P[me].lover >= 0 && S[P[me].lover] != null) S[P[me].lover] = -2;
    if (K.wolfMe) for (const i of K.pack) if (S[i] != null) S[i] = -3;
    return { S, K, claims };
  }
  const top = (S, filter) => { let b = -1; let bv = -Infinity; for (const k in S) { const i = +k; if (filter && !filter(i)) continue; if (S[k] > bv) { bv = S[k]; b = i; } } return b; };
  // how much the village seems to suspect each player, from its talk (wolves use this to bandwagon)
  function crowd(v) { const c = {}; for (const e of v.pub || []) if (e.day === v.day && e.t === 'say' && (e.kind === 'accuse' || (e.kind === 'claim' && e.wolf))) c[e.target] = (c[e.target] || 0) + 1; return c; }
  function decide(v, prof, R) {
    const me = v.me; const P = v.players; const Me = P[me]; const diff = prof.diff || 'normal';
    const { S, K } = suspicion(v, me, diff);
    const aliveOthers = P.map((q, i) => (q.alive && i !== me ? i : -1)).filter((i) => i >= 0);
    const any = () => aliveOthers[Math.floor(R() * aliveOthers.length)];
    if (v.phase === 'hunter') { const t = top(S); return { type: 'shoot', p: me, target: S[t] > 0.45 ? t : -1 }; }
    if (v.phase === 'night') {
      const r = Me.role;
      if (v.step === 2) {
        const victim = v.nv ? v.nv.victim : -1; const pot = v.potions || {};
        const heal = pot.heal && victim >= 0 && (victim === me ? v.rules.witchSelf : (S[victim] == null || S[victim] < 0.5)) && (R() < 0.75 || v.night === 1);
        const t = top(S); const poison = pot.poison && t >= 0 && S[t] >= (diff === 'easy' ? 0.9 : 0.75) ? t : -1;
        return { type: 'witch', p: me, heal: !!heal, poison };
      }
      if (r === 'soi') {
        // follow a packmate's pick so the pack agrees
        const picks = Object.values((v.nv && v.nv.wolf) || {}).filter((t) => t >= 0 && P[t].alive && !K.pack.has(t));
        if (picks.length) return { type: 'kill', p: me, target: picks[0] };
        const danger = {}; for (const i of aliveOthers) if (!K.pack.has(i)) danger[i] = hash(me + 7, i, v.night) * 0.3;
        for (const e of v.pub || []) { if (e.t === 'say' && e.kind === 'claim' && danger[e.p] != null) danger[e.p] += 1.2; if (e.t === 'say' && e.kind === 'accuse' && K.pack.has(e.target) && danger[e.p] != null) danger[e.p] += 0.5; }
        return { type: 'kill', p: me, target: top(danger) };
      }
      if (r === 'bv') {
        const ok = (i) => v.rules.guardRepeat || i !== v.lastGuard;
        const claimer = (v.pub || []).filter((e) => e.t === 'say' && e.kind === 'claim' && P[e.p].alive && ok(e.p) && e.p !== me).map((e) => e.p).pop();
        const t = claimer != null ? claimer : ok(me) && R() < 0.4 ? me : (() => { const c = P.map((q, i) => (q.alive && ok(i) && (S[i] == null || S[i] < 0.6) ? i : -1)).filter((i) => i >= 0); return c.length ? c[Math.floor(R() * c.length)] : me; })();
        return { type: 'guard', p: me, target: ok(t) ? t : P.findIndex((q, i) => q.alive && ok(i)) };
      }
      if (r === 'tien') { const unknown = {}; for (const k in S) if (!(k in K.seen)) unknown[k] = S[k]; const t = top(unknown); return { type: 'peek', p: me, target: t >= 0 ? t : any() }; }
      if (r === 'cupid') { const o = any(); return R() < 0.5 ? { type: 'link', p: me, a: me, b: o } : { type: 'link', p: me, a: o, b: aliveOthers.find((i) => i !== o) ?? me }; }
    }
    if (v.phase === 'day') {
      const said = (v.pub || []).filter((e) => e.day === v.day && e.t === 'say' && e.p === me).length;
      if (said === 0) {
        // the seer comes out once it has found a wolf (or on day 2+ with anything useful)
        if (Me.role === 'tien') { const found = Object.keys(K.seen).map(Number).filter((t) => P[t].alive && K.seen[t]); if (found.length) return { type: 'say', p: me, kind: 'claim', target: found[0], wolf: true }; if (v.day >= 2 && Object.keys(K.seen).length && R() < 0.5) { const t = +Object.keys(K.seen)[0]; if (P[t].alive) return { type: 'say', p: me, kind: 'claim', target: t, wolf: false }; } }
        // a bold wolf may fake a seer claim on a villager (expert only)
        if (K.wolfMe && diff === 'expert' && R() < 0.2) { const t = top(S, (i) => !K.pack.has(i)); if (t >= 0) return { type: 'say', p: me, kind: 'claim', target: t, wolf: true }; }
        const c = crowd(v);
        if (K.wolfMe) { const t = top(Object.assign({}, ...aliveOthers.filter((i) => !K.pack.has(i)).map((i) => ({ [i]: (c[i] || 0) + hash(me, i, v.day) })))); if (t >= 0 && R() < 0.7) return { type: 'say', p: me, kind: 'accuse', target: t }; }
        else { const t = top(S); if (t >= 0 && S[t] > 0.5 && R() < 0.8) return { type: 'say', p: me, kind: 'accuse', target: t }; if (R() < 0.3) return { type: 'say', p: me, kind: 'claim', target: null }; }
      }
      return { type: 'ready', p: me };
    }
    if (v.phase === 'vote') {
      if (K.wolfMe) { // vote with the crowd against a non-wolf
        const c = crowd(v); const votes = v.votes || {}; for (const k in votes) if (votes[k] >= 0) c[votes[k]] = (c[votes[k]] || 0) + 1;
        const cand = {}; for (const i of aliveOthers) if (!K.pack.has(i)) cand[i] = (c[i] || 0) + S[i] * 0.2;
        const t = top(cand); return { type: 'vote', p: me, target: t };
      }
      // join a leading vote if it matches our suspicion; otherwise vote our top suspect
      const t = top(S); if (t < 0) return { type: 'vote', p: me, target: -1 };
      const tally = {}; for (const k in v.votes || {}) if (v.votes[k] >= 0) tally[v.votes[k]] = (tally[v.votes[k]] || 0) + 1;
      const lead = top(tally); if (lead >= 0 && lead !== me && S[lead] != null && S[lead] > S[t] - 0.15 && diff !== 'easy') return { type: 'vote', p: me, target: lead };
      return { type: 'vote', p: me, target: S[t] > 0.3 || diff === 'easy' ? t : -1 };
    }
    return null;
  }
  TT.wwBot = { decide, suspicion };
})(typeof window !== 'undefined' ? window : globalThis);
