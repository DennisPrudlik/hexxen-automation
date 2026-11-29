/**
 * Rerolls: dice of a test that are rolled again.
 *
 * The rule everyone has: after any test a hunter may spend 1 Ambition to roll one or two of its HeXXen dice again,
 * once per test. Powers widen that (four dice on attacks, Rage instead of Ambition), and a few let a whole test be
 * repeated – an enemy's too.
 *
 * Attacks and defensive reactions end in a result card; there the reroll is a button, and the card is worked out
 * again with the new dice. A plain skill test has no card: its last roll is remembered on the hunter, and the
 * action panel offers the reroll and says the new total.
 *
 * The module picks the dice: blank faces first, then a single esprit star that makes no pair. A success is never
 * rolled again.
 */
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const SYMBOL = {raven: '✦', esprit: '★', blank: '·'};

export function registerRerolls(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const word = (key) => game.i18n.localize(`HXA.resource.${key}`);

  /** what the HeXXen dice of a roll are worth: every raven, and the esprit stars in pairs unless a power counts them all */
  const worth = (faces, espritCounts) => num(faces?.raven) + (espritCounts ? num(faces?.esprit) : Math.floor(num(faces?.esprit) / 2));
  /** how many dice are worth rolling again */
  const candidates = (faces, espritCounts = false) => (faces ? num(faces.blank) + (espritCounts ? 0 : num(faces.esprit) % 2) : 0);
  /** Roll up to `n` dice again. Returns the new faces, the change in successes and what was rolled. */
  async function roll(faces, n, {espritCounts = false} = {}) {
    const next = {raven: num(faces?.raven), esprit: num(faces?.esprit), blank: num(faces?.blank)};
    const before = worth(next, espritCounts);
    let left = Math.min(Math.max(0, num(n)), candidates(next, espritCounts));
    const again = left;
    const blanks = Math.min(left, next.blank);
    next.blank -= blanks;
    left -= blanks;
    if (left > 0 && !espritCounts && next.esprit % 2) next.esprit -= 1;
    const rolled = [];
    for (let i = 0; i < again; i++) {
      const face = await api.hexxenDie();
      rolled.push(face);
      next[face] += 1;
    }
    return {faces: next, delta: worth(next, espritCounts) - before, rolled, count: again};
  }
  /** a whole test once more, with as many dice as it had */
  async function whole(faces, {espritCounts = false} = {}) {
    const total = num(faces?.raven) + num(faces?.esprit) + num(faces?.blank);
    const next = {raven: 0, esprit: 0, blank: 0};
    for (let i = 0; i < total; i++) next[await api.hexxenDie()] += 1;
    return {faces: next, delta: worth(next, espritCounts) - worth(faces, espritCounts), count: total};
  }
  const shown = (rolled) => rolled.map((f) => SYMBOL[f]).join(' ');
  api.rerolls = {worth, candidates, roll, whole, shown};

  // every hunter has the Ambition rule
  api.registerVirtualPowers((actor) => (A.isHunter(actor) ? ['§Ambition'] : []));

  /** how many dice this hunter may roll again on this test */
  const dice = (actor, ctx) => {
    if (ctx?.kind !== 'attack') return 2;
    if (api.hasPower(actor, 'Waffenambition') || api.hasPower(actor, 'Dämonenbann')) return 4;
    return ctx.dialog?.insidious && api.hasPower(actor, 'Verstecke auskundschaften') ? 4 : 2;
  };
  const button = (id, n, key) => ({id, label: `${word(key)}: ${L(`roll ${n === 1 ? 'a die' : `${n} dice`} again`, `${n === 1 ? 'einen Würfel' : `${n} Würfel`} neu würfeln`)}`, cost: {[key]: 1},
    hint: L('blank faces first; once per test', 'leere Seiten zuerst; einmal pro Probe')});

  P('§Ambition', {
    // the attacker's own roll
    attackerReactions: ({actor, ctx}) => {
      if (!A.isHunter(actor) || !['attack', 'opposed'].includes(ctx.kind) || ctx.extra?.rerolledAttack) return null;
      const open = candidates(ctx.faces, !!ctx.espritUsed);
      if (open < 1) return null;
      const out = [];
      if (res(actor, 'ambition') > 0) out.push(button('reroll:attack', Math.min(open, dice(actor, ctx)), 'ambition'));
      // Vielseitiger Zorn: Rage does the same on attack rolls, and for one die more
      if (ctx.kind === 'attack' && api.hasPower(actor, 'Vielseitiger Zorn') && res(actor, 'rage') > 0) out.push(button('reroll:attack:rage', Math.min(open, Math.max(3, dice(actor, ctx))), 'rage'));
      return out;
    },
    // the defender's roll
    reactions: ({actor, ctx, summary, defenseCtx}) => (A.isHunter(actor) && summary.defended && !ctx.extra?.rerolledDefense && res(actor, 'ambition') > 0 && candidates(defenseCtx?.faces, !!defenseCtx?.espritUsed) > 0
      ? button('reroll:defense', Math.min(2, candidates(defenseCtx.faces, !!defenseCtx.espritUsed)), 'ambition') : null),
    async react({id, actor, ctx, defenseCtx, reresolve, notes}) {
      if (id === 'reroll:attack' || id === 'reroll:attack:rage') {
        const n = id === 'reroll:attack' ? dice(actor, ctx) : Math.max(3, dice(actor, ctx));
        const r = await roll(ctx.faces, n, {espritCounts: !!ctx.espritUsed});
        const note = `${label(actor)}: ${L(`${r.count} dice again`, `${r.count} Würfel neu`)} → ${shown(r.rolled)} (${r.delta >= 0 ? '+' : ''}${r.delta} ${L('successes', 'Erfolge')})`;
        if (r.delta) await reresolve({successesDelta: r.delta, faces: r.faces, extra: {rerolledAttack: true}, spent: ['reroll:attack', 'reroll:attack:rage'], note});
        else notes.push(note);
      } else if (id === 'reroll:defense' && defenseCtx?.faces) {
        const r = await roll(defenseCtx.faces, 2, {espritCounts: !!defenseCtx.espritUsed});
        const note = `${label(actor)}: ${L(`${r.count} dice of the defence again`, `${r.count} Würfel der Abwehr neu`)} → ${shown(r.rolled)} (${r.delta >= 0 ? '+' : ''}${r.delta} ${L('successes', 'Erfolge')})`;
        if (r.delta) await reresolve({defenseDelta: r.delta, defenseFaces: r.faces, extra: {rerolledDefense: true}, spent: ['reroll:defense'], note});
        else notes.push(note);
      }
    },
    // a plain skill test: remember it for the action panel
    async rolled({actor, ctx}) {
      if (ctx.kind !== 'skill' || !ctx.faces) return;
      if (candidates(ctx.faces, !!ctx.espritUsed) < 1) {
        if (E.hasEffect(actor, '§Letzte Probe')) await E.removeEffect(actor, '§Letzte Probe');
        return;
      }
      await E.addEffect(actor, '§Letzte Probe', {skill: ctx.name, faces: ctx.faces, successes: num(ctx.successes), espritCounts: !!ctx.espritUsed, at: Date.now()});
    }
  });

  P('§Letzte Probe', {
    actions: ({actor}) => {
      const last = E.effectsOf(actor).find((e) => e.name === '§Letzte Probe');
      // only right after the test: ten minutes at most
      if (!last || Date.now() - num(last.at) > 600000 || res(actor, 'ambition') < 1) return null;
      const n = Math.min(2, candidates(last.faces, last.espritCounts));
      return n > 0 ? {id: 'reroll:skill', label: `${word('ambition')}: ${L(`roll ${n === 1 ? 'a die' : `${n} dice`} of your ${name(last.skill)} test again`, `${n === 1 ? 'einen Würfel' : `${n} Würfel`} deiner Probe auf ${name(last.skill)} neu würfeln`)} (${num(last.successes)})`, cost: {ambition: 1},
        hint: L('once per test; the card says the new total – what the old result already did is adjusted by hand', 'einmal pro Probe; die Karte nennt das neue Ergebnis – was das alte schon bewirkt hat, wird von Hand angepasst')} : null;
    },
    async act({id, actor, notes}) {
      const last = E.effectsOf(actor).find((e) => e.name === '§Letzte Probe');
      if (id !== 'reroll:skill' || !last) return;
      await E.removeEffect(actor, '§Letzte Probe');
      const r = await roll(last.faces, 2, {espritCounts: last.espritCounts});
      notes.push(`${label(actor)} – ${name(last.skill)}: ${shown(r.rolled)} → ${L(`${num(last.successes) + r.delta} successes now (${num(last.successes)} before).`, `nun ${num(last.successes) + r.delta} Erfolge (vorher ${num(last.successes)}).`)}`);
    }
  });

  // --- Verwirren: an enemy's whole test once more; the second result stands
  const confuse = ({actor, ctx, attackerActor}) => (A.isHunter(actor) && A.isNpc(attackerActor) && ['attack', 'opposed'].includes(ctx.kind) && num(ctx.pool) > 0 && !ctx.auto && !ctx.extra?.confused && res(actor, 'ideen') > 0
    ? {id: 'Verwirren', label: `${name('Verwirren')}: ${L('the enemy rolls this test again', 'der Gegner würfelt diese Probe neu')}`, cost: {ideen: 1}, hint: L(`${num(ctx.pool)} dice; the second result counts`, `${num(ctx.pool)} Würfel; das zweite Ergebnis zählt`)} : null);
  P('Verwirren', {
    reactions: confuse,
    allyReactions: confuse,
    async react({id, ctx, attackerActor, reresolve}) {
      if (id !== 'Verwirren') return;
      const again = (await api.hexxenPool(num(ctx.pool))).successes;
      await reresolve({successes: again, extra: {confused: true}, spent: ['Verwirren'], note: `${name('Verwirren')}: ${L(`${attackerActor ? label(attackerActor) : ''} rolls again – ${again} successes instead of ${num(ctx.successes)}.`, `${attackerActor ? label(attackerActor) : ''} würfelt neu – ${again} Erfolge statt ${num(ctx.successes)}.`)}`});
    }
  });
  for (const known of ['Waffenambition', 'Dämonenbann', 'Vielseitiger Zorn']) P(known, {});
}
