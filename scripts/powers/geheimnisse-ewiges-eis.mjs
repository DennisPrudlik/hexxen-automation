/**
 * Geheimnisse des Ewigen Eises (a second-edition GM book): the enemy powers, traits, riders and environment effects
 * of its appendix that the core rules and the other packs do not already cover.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * How the pack reads the stat blocks:
 * - Comparative powers in the usual form are read by the parser; this file adds what goes beyond that, by name.
 * - Powers without a roll come up as GM cards with buttons.
 * - Riders the engine does not know are registered as "+Name".
 * - A bonus or penalty on a leader's roll is rolled as that many HeXXen dice added or taken away; a mob gains or
 *   loses the successes outright.
 *
 * Simplifications:
 * - "In the creature's Ini phase" (keeping up Markierung der Schwäche) and "in the hunter's Ini phase" (Totem des
 *   Frostes, Eiswüste) are handled at the start of the round.
 * - Totem des Frostes deals 1 pain damage per totem.
 * - Fluch des Versagens picks the generic resource the hunter holds most of; the GM can change it on the card.
 * - Hornstoß asks whether the chosen mobs still act this round; they fall at the Ini 0 after their phase.
 * - Zukunft berechnen and Ausweichschritt are GM buttons on the result card.
 * - Pilzwolke: the GM targets the hunters who are bound to the creature; they take 3 levels, the others 1.
 * - Bewegungsbeschwörung, Versetzung and whom a thrown hunter lands on stay with the table.
 */
import {DE} from '../const.mjs';
import {environmentTools} from './environments.mjs';

const RANGED = [...new Set([...DE.ranged, 'Bögen', 'Bogen'])];
const GENERIC = ['segnungen', 'ambition', 'rage', 'quintessenz'];
const RESOURCES = ['coups', 'ideen', ...GENERIC];
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const PHYSICAL = ['KKR', 'ATH', 'GES'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerGeheimnisseEwigesEis(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, levels, pain, groupEffect, setGroupEffect, jz, hunters, leadHunter,
    running, counted, airborne, byUuid, loseAp, bloodPain, env} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const resName = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const power = (ctx) => base(ctx?.name);
  const traitText = (actor, trait) => String(A.npcProfile(actor).traits.find((tr) => base(tr.name) === trait)?.text ?? '');
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunter first, then press the button again.', 'Erst den Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const gone = async (uuid) => {
    const who = await byUuid(uuid);
    return !who || !alive(who);
  };
  /** the free-text rider of an attack by its name: "Wille der Götter (5 Mindesterfolge)" */
  const rider = (ctx, riderName) => (ctx?.effects ?? []).map((e) => String(e?.text ?? e?.name ?? '')).find((t) => base(t.replace(/^\+\s*/, '')) === riderName) ?? null;
  /** dice rolled once per attack and kept when its result is worked out again */
  const dice = async (ctx, key, count) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = count > 0 ? (await api.hexxenPool(count)).successes : 0;
    return num(ctx.extra[key]);
  };
  /** a bonus on an enemy's roll: dice for a leader, successes for a mob */
  const bonus = async (actor, ctx, key, n) => (isLeader(actor) ? dice(ctx, key, n) : n);

  /* ------------------------------------------------------------------ */
  /*  Comparative powers: what goes beyond the parser                     */
  /* ------------------------------------------------------------------ */

  /** handlers of a comparative power, by its name */
  const opposed = (powerName, {before = null, after = null}) => P(powerName, {
    async preDamage(args) {
      if (args.side === 'attacker' && args.ctx.kind === 'opposed' && power(args.ctx) === powerName && before) await before(args);
    },
    async postDamage(args) {
      if (args.side !== 'attacker' || args.ctx.kind !== 'opposed' || power(args.ctx) !== powerName || !after) return;
      if (!args.result.hit || !A.isHunter(args.targetActor) || !args.first(`opposed:${powerName}`)) return;
      await after(args);
    }
  });

  // --- Fluch des Versagens: one generic resource cannot be spent
  const richest = (hunter) => [...GENERIC].sort((a, b) => res(hunter, b) - res(hunter, a))[0];
  opposed('Fluch des Versagens', {
    before({ctx}) {
      ctx.opposedEffects = [];
    },
    async after({actor, targetActor, notes}) {
      // one resource for everyone this casting strikes
      const chosen = effectOf(actor, '§Fluchwahl')?.value ?? richest(targetActor);
      await E.addEffect(actor, '§Fluchwahl', {value: chosen});
      await E.addEffect(targetActor, '§Fluch des Versagens', {by: actor.uuid, locks: chosen});
      notes.push(`${name('Fluch des Versagens')}: ${label(targetActor)} ${L('cannot spend', 'kann')} ${resName(chosen)} ${L('until the fight ends or the caster dies (points may still be gained). The card lets you name another resource.', 'nicht ausgeben, bis der Kampf endet oder der Fluchwirker stirbt (sammeln bleibt möglich). Auf der Karte kannst du eine andere Ressource bestimmen.')}`);
    }
  });
  P('Fluch des Versagens', {
    attackerReactions: ({ctx, result, targetActor}) => (ctx.kind === 'opposed' && power(ctx) === 'Fluch des Versagens' && result.hit && E.hasEffect(targetActor, '§Fluch des Versagens')
      ? GENERIC.filter((key) => key !== effectOf(targetActor, '§Fluch des Versagens')?.locks).map((key) => ({id: `lock:${key}`, label: `${L('the curse takes instead', 'der Fluch trifft stattdessen')}: ${resName(key)}`, cost: {}})) : null),
    async react({id, actor, targetActor, notes}) {
      const key = String(id).replace('lock:', '');
      if (!String(id).startsWith('lock:') || !GENERIC.includes(key) || !targetActor) return;
      await E.addEffect(actor, '§Fluchwahl', {value: key});
      // everyone this creature has cursed shares the resource
      for (const hunter of api.combatants().hunters) {
        if (effectOf(hunter, '§Fluch des Versagens')?.by === actor.uuid) await E.addEffect(hunter, '§Fluch des Versagens', {by: actor.uuid, locks: key});
      }
      notes.push(`${name('Fluch des Versagens')}: ${resName(key)}`);
    }
  });
  P('§Fluch des Versagens', {
    async roundStart({actor, notes}) {
      const curse = effectOf(actor, '§Fluch des Versagens');
      if (await gone(curse?.by)) {
        await E.removeEffect(actor, '§Fluch des Versagens');
        notes.push(`${name('Fluch des Versagens')}: ${label(actor)} ${L('is free of the curse.', 'ist vom Fluch befreit.')}`);
        return;
      }
      notes.push(`${name('Fluch des Versagens')}: ${label(actor)} ${L('cannot spend', 'kann')} ${resName(curse.locks)}${L('.', ' nicht ausgeben.')}`);
    }
  });
  // a new casting may name a new resource
  P('§Fluchwahl', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Fluchwahl');
    }
  });

  // --- Fluch der Rache: attacking the caster hurts
  opposed('Fluch der Rache', {
    before({ctx}) {
      ctx.opposedEffects = [];
    },
    async after({actor, targetActor, notes}) {
      await E.addEffect(targetActor, '§Fluch der Rache', {by: actor.uuid});
      notes.push(`${name('Fluch der Rache')}: ${label(targetActor)} ${L('takes a blood die of mind damage with every attack on the caster, until the fight ends or the caster dies.', 'erleidet bei jedem Angriff auf den Fluchwirker einen Blutwürfel Geistschaden, bis der Kampf endet oder der Fluchwirker stirbt.')}`);
    }
  });
  P('§Fluch der Rache', {
    async postDamage({side, ctx, actor, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || effectOf(actor, '§Fluch der Rache')?.by !== targetActor?.uuid || !first('rache')) return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'mind'});
      notes.push(`${name('Fluch der Rache')}: ${label(actor)} ${mind(rolled)}`);
    },
    async roundStart({actor}) {
      if (await gone(effectOf(actor, '§Fluch der Rache')?.by)) await E.removeEffect(actor, '§Fluch der Rache');
    }
  });

  // --- Schadensspitze: the outer damage strikes at once, on top of Ini 0
  opposed('Schadensspitze', {
    before({ctx, attack, targetActor, notes}) {
      ctx.opposedEffects = [];
      if (A.isHunter(targetActor) && api.isUsed(targetActor, 'Schadensspitze') && !ctx.extra?.fired?.includes('opposed:Schadensspitze')) {
        attack.successes = 0;
        notes.push(`${name('Schadensspitze')}: ${label(targetActor)} ${L('was already struck by it this round.', 'war in dieser Runde bereits davon betroffen.')}`);
      }
    },
    async after({targetActor, notes}) {
      await api.once(targetActor, 'Schadensspitze', 'round');
      const amount = api.rules.ini0Damage(num(levels(targetActor).outerDamage), 0);
      if (amount > 0) await api.damage(targetActor, amount, {type: 'pain', ignoreArmor: true});
      notes.push(`${name('Schadensspitze')}: ${label(targetActor)} – ${influence('outerDamage')} ${num(levels(targetActor).outerDamage)}: ${amount} ${L('damage at once (and again at Ini 0).', 'Schaden sofort (und noch einmal in Ini 0).')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Powers without a roll: GM cards                                     */
  /* ------------------------------------------------------------------ */

  P('Einigeln', {
    uses: ({actor}) => (E.effectValue(actor, '§Einigeln') >= 3
      ? {id: 'none', label: L('three times this fight already', 'bereits dreimal in diesem Kampf'), cost: {}, max: 1}
      : {id: 'dig', label: `${L('dig in: armour +1', 'einigeln: Pw +1')} (${E.effectValue(actor, '§Einigeln')} / 3)`, cost: {}, max: 3}),
    async react({id, actor, notes}) {
      const n = E.effectValue(actor, '§Einigeln');
      if (id !== 'dig' || n >= 3) return;
      await actor.update({'system.armorValue': num(actor.system?.armorValue) + 1});
      // the sheet gets its old armour back when the fight is over
      await E.addEffect(actor, '§Einigeln', {value: n + 1, restore: {path: 'system.armorValue', delta: -(n + 1)}});
      notes.push(`${label(actor)}: ${L('armour', 'Pw')} ${num(actor.system?.armorValue)} ${L('until the fight ends', 'bis zum Ende des Kampfes')} (${n + 1} / 3)${isMob(actor) ? L(' – mobs have no armour in the engine; take it off their damage by hand.', ' – Bandengegner haben in der Automatik keine Panzerung; zieh sie von Hand vom Schaden ab.') : ''}`);
    }
  });

  P('Gift verschlingen', {
    uses: () => ({id: 'devour', label: L('devour the poison', 'das Gift verschlingen'), cost: {}, max: 5}),
    async react({actor, notes}) {
      let total = 0;
      for (const hunter of api.combatants().hunters) {
        const n = num(levels(hunter).innerDamage);
        if (n < 1) continue;
        await A.setInfluence(hunter, 'innerDamage', 0);
        total += n;
        notes.push(`${label(hunter)}: ${influence('innerDamage')} ${n} → 0`);
      }
      if (total < 1) {
        notes.push(L('No hunter has inner damage levels.', 'Kein Jäger hat innere Schadensstufen.'));
        return;
      }
      const healed = await api.heal(actor, total * 5);
      await api.gainHex(actor, total);
      notes.push(`${label(actor)}: +${healed} ${L('LP', 'Lep')}, +${total} Hex`);
    }
  });

  // --- Hornstoß: the chosen mobs strike once more and fall after their phase
  const hornDice = (actor, text) => num(String(text ?? '').match(/Probe\s+auf\s+(\d+)/i)?.[1]) || (num(actor.system?.attributes?.willpower?.value) + level(actor));
  for (const horn of ['Hornstoß', 'Hornstoss']) {
    P(horn, {
      uses: ({actor, text}) => [
        {id: 'now', label: L(`sound the horn (${hornDice(actor, text)} dice): the targeted mobs still act this round`, `ins Horn stoßen (${hornDice(actor, text)} Würfel): die markierten Bandengegner handeln noch in dieser Runde`), cost: {hex: 3}, max: 9,
          hint: L('one mob per success: one more attack in its next phase, then it falls', 'ein Bandengegner pro Erfolg: eine weitere Attacke in seiner nächsten Phase, danach fällt er')},
        {id: 'next', label: L('… they have acted already: next round', '… sie haben schon gehandelt: nächste Runde'), cost: {hex: 3}, max: 9}
      ],
      async react({id, actor, targets, text, notes}) {
        if (id !== 'now' && id !== 'next') return;
        const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m));
        if (!mobs.length) {
          await api.gainHex(actor, 3);
          notes.push(L('Target the mobs first, then press the button again.', 'Erst die Bandengegner als Ziel markieren, dann den Knopf noch einmal drücken.'));
          return;
        }
        const successes = (await api.hexxenPool(hornDice(actor, text))).successes;
        const called = mobs.slice(0, successes);
        const until = num(game.combat?.round) + (id === 'next' ? 1 : 0);
        for (const mob of called) await E.addEffect(mob, '§Hornstoß', {until});
        notes.push(`${name('Hornstoß')}: ${successes} ${L('successes', 'Erfolge')} – ${called.length ? `${called.map(label).join(', ')}: ${L('one more attack in their phase, then they are defeated.', 'eine weitere Attacke in ihrer Phase, danach sind sie besiegt.')}` : L('nobody answers the call.', 'niemand folgt dem Ruf.')}`);
      }
    });
  }
  P('§Hornstoß', {
    async ini0({actor, notes}) {
      const call = effectOf(actor, '§Hornstoß');
      if (!call || !isMob(actor) || !alive(actor)) return;
      // in play Ini 0 belongs to the round of the phase; a round that was advanced by hand is one further
      if (num(game.combat?.round) < num(call.until)) return;
      await E.removeEffect(actor, '§Hornstoß');
      await api.defeatMob(actor, {source: 'Hornstoß'});
      notes.push(`${name('Hornstoß')}: ${label(actor)} ${L('falls, spent by the call.', 'fällt, vom Ruf verzehrt.')}`);
    }
  });

  // --- Markierung der Schwäche: one hunter is laid bare to the creature and its allies
  async function unmark(actor) {
    for (const hunter of api.combatants().hunters) {
      if (effectOf(hunter, '§Markierung der Schwäche')?.by === actor.uuid) await E.removeEffect(hunter, '§Markierung der Schwäche');
    }
    await E.removeEffect(actor, '§Zeichner der Schwäche');
  }
  P('Markierung der Schwäche', {
    uses: ({actor}) => [
      {id: 'mark', label: L('mark the targeted hunter', 'den markierten Jäger zeichnen'), cost: {hex: 1}, max: 9, hint: L('1 Hex at the start of every round keeps it up; only one hunter at a time', '1 Hex zu Beginn jeder Runde hält sie aufrecht; immer nur ein Jäger')},
      ...(E.hasEffect(actor, '§Zeichner der Schwäche') ? [{id: 'drop', label: L('let the mark go', 'die Markierung fallen lassen'), cost: {}, max: 9}] : [])
    ],
    async react({id, actor, targets, notes}) {
      if (id === 'drop') {
        await unmark(actor);
        notes.push(`${name('Markierung der Schwäche')}: ${L('the mark fades.', 'die Markierung erlischt.')}`);
        return;
      }
      if (id !== 'mark') return;
      const hunter = hunterTargets(targets)[0];
      if (!hunter) {
        await api.gainHex(actor, 1);
        needTargets(notes);
        return;
      }
      await unmark(actor);
      await E.addEffect(hunter, '§Markierung der Schwäche', {by: actor.uuid});
      await E.addEffect(actor, '§Zeichner der Schwäche', {target: hunter.uuid});
      notes.push(`${name('Markierung der Schwäche')}: ${label(hunter)} – ${L('attacks of the creature and its allies ignore armour and buffer LP and count as mind damage.', 'Angriffe der Kreatur und ihrer Verbündeten ignorieren Pw und Puffer-Lep und gelten als Geistschaden.')}`);
    }
  });
  P('§Zeichner der Schwäche', {
    async roundStart({actor, notes}) {
      if (!alive(actor) || !(await api.spendHex(actor, 1))) {
        await unmark(actor);
        notes.push(`${name('Markierung der Schwäche')}: ${L('not kept up – the mark fades.', 'nicht aufrechterhalten – die Markierung erlischt.')}`);
        return;
      }
      notes.push(`${label(actor)} – ${name('Markierung der Schwäche')}: ${L('1 Hex keeps the mark up.', '1 Hex hält die Markierung aufrecht.')} (Hex ${hexOf(actor)})`);
    },
    async defeated({actor}) {
      await unmark(actor);
    }
  });
  P('§Markierung der Schwäche', {
    preDamage({side, ctx, attack, target, attackerActor, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !isNpc(attackerActor)) return;
      target.armor = 0;
      attack.damageType = 'mind';
      notes.push(`${name('Markierung der Schwäche')}: ${L('armour and buffer LP do not help – mind damage.', 'Pw und Puffer-Lep helfen nicht – Geistschaden.')}`);
    },
    async roundStart({actor}) {
      if (await gone(effectOf(actor, '§Markierung der Schwäche')?.by)) await E.removeEffect(actor, '§Markierung der Schwäche');
    }
  });

  // --- Pilzwolke
  P('Pilzwolke', {
    uses: ({actor}) => (api.isUsed(actor, 'Pilzwolke') ? {id: 'none', label: L('only once per round', 'nur einmal pro Runde'), cost: {}, max: 1} : [
      {id: 'hex', label: L('spore cloud for 1 Hex', 'Pilzwolke für 1 Hex'), cost: {hex: 1}, max: 1, hint: L('target the hunters bound to it first: they take 3 levels of inner damage, everyone else 1', 'markiere zuvor die an sie gebundenen Jäger: sie erleiden 3 innere Schadensstufen, alle anderen 1')},
      {id: 'life', label: L('spore cloud for 5 LP', 'Pilzwolke für 5 Lep'), cost: {}, max: 1}
    ]),
    async react({id, actor, targets, notes}) {
      if (id !== 'hex' && id !== 'life') return;
      if (api.isUsed(actor, 'Pilzwolke')) {
        if (id === 'hex') await api.gainHex(actor, 1);
        notes.push(L('Only once per round.', 'Nur einmal pro Runde.'));
        return;
      }
      await api.once(actor, 'Pilzwolke', 'round');
      if (id === 'life') await api.damage(actor, 5, {type: 'normal', ignoreArmor: true});
      const bound = new Set(hunterTargets(targets).map((h) => h.uuid));
      const lines = [];
      for (const hunter of hunters()) lines.push(`${label(hunter)} ${await api.addInfluence(hunter, 'innerDamage', bound.has(hunter.uuid) ? 3 : 1)}`);
      for (const npc of api.combatants().npcs.filter((n) => n.uuid !== actor.uuid && alive(n))) {
        if ((A.readTarget(npc).immunities ?? []).includes('innerDamage')) continue;
        lines.push(`${label(npc)} ${await api.addInfluence(npc, 'innerDamage', 1)}`);
      }
      notes.push(`${name('Pilzwolke')} – ${influence('innerDamage')}: ${lines.join(', ')}`);
    }
  });

  // --- Störung des Äthers: one resource is gone and stays gone
  P('Störung des Äthers', {
    uses: ({actor}) => (api.isUsed(actor, 'Störung des Äthers', 'combat') ? {id: 'none', label: L('only once per fight', 'nur einmal pro Kampf'), cost: {}, max: 1}
      : RESOURCES.map((key) => ({id: `drain:${key}`, label: `${L('the targeted hunter loses all', 'der markierte Jäger verliert alle')} ${resName(key)}`, cost: {hex: 3}, max: 1}))),
    async react({id, actor, targets, notes}) {
      const key = String(id).replace('drain:', '');
      if (!String(id).startsWith('drain:') || !RESOURCES.includes(key)) return;
      const hunter = hunterTargets(targets)[0];
      if (!hunter || api.isUsed(actor, 'Störung des Äthers', 'combat')) {
        await api.gainHex(actor, 3);
        if (!hunter) needTargets(notes);
        else notes.push(L('Only once per fight.', 'Nur einmal pro Kampf.'));
        return;
      }
      await api.once(actor, 'Störung des Äthers', 'combat');
      const had = res(hunter, key);
      await hunter.update({[`system.resources.${key}`]: 0});
      await E.addEffect(hunter, '§Störung des Äthers', {bars: key});
      notes.push(`${name('Störung des Äthers')}: ${label(hunter)} – ${resName(key)} ${had} → 0. ${L('None of it can be gained until the fight ends.', 'Bis zum Ende des Kampfes lässt sich nichts davon gewinnen.')}`);
    }
  });
  const drained = async ({actor, notes}) => {
    const key = effectOf(actor, '§Störung des Äthers')?.bars;
    if (!key || res(actor, key) < 1) return;
    // what the sheet or the system handed out by itself
    await actor.update({[`system.resources.${key}`]: 0});
    notes.push(`${name('Störung des Äthers')}: ${label(actor)} – ${resName(key)} ${L('stays at 0.', 'bleibt bei 0.')}`);
  };
  P('§Störung des Äthers', {roundStart: drained, ini0: drained});

  // --- the two totems
  const totems = (effectName) => num(groupEffect(effectName)?.value);
  const setTotems = (effectName, n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== effectName), ...(n > 0 ? [{name: effectName, value: n}] : [])]);
  const totem = (powerName, effectName, what) => P(powerName, {
    uses: () => [
      {id: 'raise', label: L('raise a totem', 'ein Totem errichten'), cost: {hex: 1}, max: 9},
      {id: 'fall', label: L('a totem is destroyed', 'ein Totem ist zerstört'), cost: {}, max: 9}
    ],
    async react({id, notes}) {
      if (id !== 'raise' && id !== 'fall') return;
      const n = Math.max(0, totems(effectName) + (id === 'raise' ? 1 : -1));
      await setTotems(effectName, n);
      notes.push(id === 'raise'
        ? `${name(powerName)}: ${L('a totem with', 'ein Totem mit')} ${jz() * 5} ${L('LP and armour 0.', 'Lep und Pw 0.')} ${what(n)}`
        : `${name(powerName)}: ${L('totems left', 'verbleibende Totems')} ${n}`);
    }
  });
  totem('Totem der Schwäche', '§Totem der Schwäche', (n) => L(`Every hunter now has −${n} on all tests.`, `Jeder Jäger hat jetzt −${n} auf alle Proben.`));
  P('§Totem der Schwäche', {rollBonus: () => -totems('§Totem der Schwäche')});
  totem('Totem des Frostes', '§Totem des Frostes', (n) => L(`At the start of every round each hunter with armour below 3 takes ${n} pain damage.`, `Zu Beginn jeder Runde erleidet jeder Jäger mit Pw unter 3 ${n} Schmerzschaden.`));
  P('§Totem des Frostes', {
    async roundStart({actor, notes}) {
      const n = totems('§Totem des Frostes');
      if (n < 1 || num(A.readTarget(actor).armor) >= 3) return;
      await api.damage(actor, n, {type: 'pain'});
      notes.push(`${name('Totem des Frostes')}: ${label(actor)} ${pain(n)}`);
    }
  });

  // --- Umgebung verändern: a new environment effect from the next round on
  const offer = (text) => env.namedIn(text).filter((id) => !running(id) && !env.ended().includes(id));
  P('Umgebung verändern', {
    uses: ({text}) => {
      const list = offer(text);
      return list.length ? list.map((id) => ({id: `env:${id}`, label: `${L('create', 'erschaffen')}: ${name(id)}`, cost: {hex: 4}, max: 1, hint: L('in force from the start of the next round; it replaces the one this creature made before', 'gilt ab Beginn der nächsten Runde; ersetzt den, den diese Kreatur zuvor erschaffen hat')}))
        : {id: 'none', label: L('nothing it could create here (running already, ended by the hunters, or unknown to the module)', 'nichts, was sie hier erschaffen könnte (läuft bereits, von den Jägern beendet oder dem Modul unbekannt)'), cost: {}, max: 1};
    },
    async react({id, actor, notes}) {
      const envName = String(id).replace('env:', '');
      if (!String(id).startsWith('env:')) return;
      if (running(envName) || env.ended().includes(envName) || !env.names().includes(envName)) {
        await api.gainHex(actor, 4);
        notes.push(`${name(envName)}: ${L('cannot be created (running already or ended by the hunters).', 'lässt sich nicht erschaffen (läuft bereits oder wurde von den Jägern beendet).')}`);
        return;
      }
      // the one it made before gives way
      const old = effectOf(actor, '§Umgebung verändert')?.value;
      if (old && running(old)) {
        await env.stop(old);
        notes.push(`${name(old)}: ${L('fades.', 'vergeht.')}`);
      }
      await E.addEffect(actor, '§Umgebung verändert', {value: envName});
      await E.updateCombatEffects((list) => [...list.filter((e) => !(e.name === '§Umgebung im Wandel' && e.by === actor.uuid)), {name: '§Umgebung im Wandel', value: envName, by: actor.uuid}]);
      notes.push(`${name('Umgebung verändern')}: ${L('the place changes before your eyes', 'der Ort verändert sich vor euren Augen')} – ${name(envName)} ${L('is in force from the start of the next round.', 'gilt ab Beginn der nächsten Runde.')}`);
    }
  });
  P('§Umgebung im Wandel', {
    async roundStart({actor, notes}) {
      if (!leadHunter(actor)) return;
      const pending = E.combatEffects().filter((e) => e.name === '§Umgebung im Wandel');
      if (!pending.length) return;
      await E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Umgebung im Wandel'));
      for (const p of pending) await env.start(p.value, notes, {by: await byUuid(p.by)});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('Aura der Unheiligkeit', {
    preDamage({side, ctx, actor, item, target, opts, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(attackerActor) || !['attack', 'opposed'].includes(ctx.kind)) return;
      const x = num(textOf(item).match(/Schaden\s*[−–-]\s*(\d+)/i)?.[1]) || level(actor);
      const blessings = res(attackerActor, 'segnungen');
      target.reduction = num(target.reduction) + x;
      opts.bonusDamage = num(opts.bonusDamage) + blessings;
      notes.push(`${name('Aura der Unheiligkeit')}: −${x} ${L('damage', 'Schaden')}, +${blessings} (${resName('segnungen')})`);
    }
  });

  // --- Ausweichschritt: 5 damage less, then off balance in its next phase
  P('Ausweichschritt', {
    reactions: ({actor, summary}) => (isNpc(actor) && num(summary.total) > 0 && !summary.opposed && !api.isUsed(actor, 'Ausweichschritt')
      ? {id: 'Ausweichschritt', label: L('side-step: 5 damage less', 'Ausweichschritt: 5 Schaden weniger'), cost: {}, hint: L('once per round; −3 on all its rolls in its next Ini phase', 'einmal pro Runde; −3 auf alle seine Proben in seiner nächsten Ini-Phase')} : null),
    async react({id, actor, reresolve}) {
      if (id !== 'Ausweichschritt') return;
      await api.once(actor, 'Ausweichschritt', 'round');
      await E.addEffect(actor, '§Aus dem Tritt', {used: false});
      await reresolve({mods: {bonusDamage: -5}, spent: ['Ausweichschritt'], note: `${name('Ausweichschritt')}: −5 ${L('damage', 'Schaden')}`});
    }
  });
  P('§Aus dem Tritt', {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || !['attack', 'opposed'].includes(ctx.kind) || num(attack.successes) < 1) return;
      const lost = Math.min(num(attack.successes), isLeader(actor) ? await dice(ctx, 'tritt', 3) : 3);
      attack.successes = num(attack.successes) - lost;
      ctx.extra ??= {};
      if (!ctx.extra.trittMarked) {
        ctx.extra.trittMarked = true;
        await E.addEffect(actor, '§Aus dem Tritt', {used: true});
      }
      notes.push(`${name('Ausweichschritt')}: −${lost} ${L('successes (off balance)', 'Erfolge (aus dem Tritt)')}`);
    },
    // the penalty lasts for the phase in which it first struck
    async ini0({actor}) {
      if (effectOf(actor, '§Aus dem Tritt')?.used) await E.removeEffect(actor, '§Aus dem Tritt');
    }
  });

  const moving = ({actor, item, notes}) => {
    const what = textOf(item).replace(/^\(|\)$/g, '').replace(/^Bei Bewegung über das Kampfgebiet,?\s*/i, '');
    notes.push(`${label(actor)} – ${name('Bewegungsbeschwörung')}: ${L('whenever it moves (not for attacks or powers)', 'immer wenn sie sich bewegt (nicht bei Angriffen oder Kräften)')}: ${counted(what)}.`);
  };
  P('Bewegungsbeschwörung', {combatStart: moving});

  // --- Deckung fallenlassen: armour for damage, until Ini 0
  const coverDeal = (actor) => {
    const text = traitText(actor, 'Deckung fallenlassen');
    const armor = Math.abs(num(text.match(/[−–-]\s*(\d+)\s*Pw/i)?.[1])) || 1;
    return {armor, damage: Math.abs(num(text.match(/\+\s*(\d+)\s*Schaden/i)?.[1])) || armor};
  };
  P('Deckung fallenlassen', {
    attackerReactions: ({actor, ctx, result}) => (isLeader(actor) && ctx.kind === 'attack' && result.hit && num(result.total) > 0 && num(actor.system?.armorValue) > 0 && !api.isUsed(actor, 'Deckung fallenlassen')
      ? {id: 'Deckung fallenlassen', label: L(`drop its guard: armour −${Math.min(coverDeal(actor).armor, num(actor.system?.armorValue))}, damage +${coverDeal(actor).damage}`, `Deckung fallenlassen: Pw −${Math.min(coverDeal(actor).armor, num(actor.system?.armorValue))}, Schaden +${coverDeal(actor).damage}`), cost: {}, hint: L('once per round; the armour is back at Ini 0', 'einmal pro Runde; die Panzerung kehrt in Ini 0 zurück')} : null),
    async react({id, actor, reresolve}) {
      if (id !== 'Deckung fallenlassen') return;
      await api.once(actor, 'Deckung fallenlassen', 'round');
      const deal = coverDeal(actor);
      const dropped = Math.min(deal.armor, num(actor.system?.armorValue));
      await actor.update({'system.armorValue': num(actor.system?.armorValue) - dropped});
      await E.addEffect(actor, '§Deckung gefallen', {restore: {path: 'system.armorValue', delta: dropped}});
      await reresolve({mods: {bonusDamage: deal.damage}, spent: ['Deckung fallenlassen'], note: `${name('Deckung fallenlassen')}: ${L('armour', 'Pw')} −${dropped}, +${deal.damage} ${L('damage', 'Schaden')}`});
    }
  });
  P('§Deckung gefallen', {
    async ini0({actor, notes}) {
      await E.removeEffect(actor, '§Deckung gefallen');
      notes.push(`${label(actor)} – ${name('Deckung fallenlassen')}: ${L('armour', 'Pw')} ${num(actor.system?.armorValue)}`);
    }
  });

  P('Kettenexplosion', {
    async defeated({actor, item, byDamage, attackerActor, ctx, notes}) {
      if (!byDamage) return;
      const count = num(textOf(item).match(/(\d+)\s*(?:Blutw|blood di)/i)?.[1]) || 1;
      const rolled = await api.bloodDice(count);
      const others = api.combatants().npcs.filter((n) => n.uuid !== actor.uuid && isMob(n) && alive(n) && T.hasTrait(n, 'Kettenexplosion')).length;
      const chain = others ? ` ${L(`Every other mob of this kind bound to the same hunter explodes too (${others} still stand) – defeat them, each rolls its own damage.`, `Jeder weitere Bandengegner dieser Art, der an denselben Jäger gebunden ist, explodiert ebenfalls (${others} stehen noch) – besiege sie, jeder würfelt seinen eigenen Schaden.`)}` : '';
      if (ctx?.kind === 'attack' && ctx.ranged === false && A.isHunter(attackerActor)) {
        if (rolled > 0) await api.damage(attackerActor, rolled, {type: 'pain'});
        notes.push(`${name('Kettenexplosion')}: ${label(actor)} ${L('explodes', 'explodiert')}, ${pain(rolled)} ${L('to', 'bei')} ${label(attackerActor)}. ${L('Every other hunter bound to it takes the same.', 'Jeder weitere gebundene Jäger erleidet dasselbe.')}${chain}`);
      } else {
        notes.push(`${name('Kettenexplosion')}: ${label(actor)} ${L('explodes. Every hunter bound to it takes', 'explodiert. Jeder gebundene Jäger erleidet')} ${pain(rolled)}.${chain}`);
      }
    }
  });

  // Königreich der Sonne spells the same trait "Macht aus Schmerzen"
  for (const pain of ['Macht aus Schmerz', 'Macht aus Schmerzen']) P(pain, {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || !['attack', 'opposed'].includes(ctx.kind)) return;
      const worst = Math.max(0, ...LASTING.map((type) => num(levels(actor)[type])));
      if (worst < 1) return;
      const more = await bonus(actor, ctx, 'schmerzmacht', worst);
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Macht aus Schmerz')}: +${worst}${isLeader(actor) ? ` ${L('dice', 'Würfel')}` : ''}, +${more} ${L('successes', 'Erfolge')}`);
    }
  });

  P('Panzerrisse', {
    reactions: ({actor, summary}) => (isLeader(actor) && num(summary.total) > 0 && num(actor.system?.armorValue) > 0
      ? {id: 'Panzerrisse', label: L('the trigger struck: armour −1 for good', 'der Auslöser ist eingetreten: Pw −1 dauerhaft'), cost: {}, hint: traitText(actor, 'Panzerrisse').replace(/^\(|\)$/g, '')} : null),
    async react({id, actor, notes}) {
      if (id !== 'Panzerrisse' || num(actor.system?.armorValue) < 1) return;
      const n = E.effectValue(actor, '§Panzerrisse') + 1;
      await actor.update({'system.armorValue': num(actor.system?.armorValue) - 1});
      // the sheet gets its armour back when the fight is over
      await E.addEffect(actor, '§Panzerrisse', {value: n, restore: {path: 'system.armorValue', delta: n}});
      notes.push(`${name('Panzerrisse')}: ${label(actor)} – ${L('armour', 'Pw')} ${num(actor.system?.armorValue)}`);
    }
  });

  P('Verderbnisgespür', {
    async preDamage({side, ctx, actor, attack, targetActor, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !A.isHunter(targetActor)) return;
      const taint = corruption(targetActor);
      if (taint < 1) return;
      const more = await bonus(actor, ctx, `gespuer:${targetActor.uuid}`, taint);
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Verderbnisgespür')}: +${taint}${isLeader(actor) ? ` ${L('dice', 'Würfel')}` : ''}, +${more} ${L('successes', 'Erfolge')} (${L('Corruption of', 'Verderbnis von')} ${label(targetActor)})`);
    }
  });

  P('Zukunft berechnen', {
    reactions: ({actor, summary, attackerActor}) => (isNpc(actor) && A.isHunter(attackerActor) && summary.hit && !summary.opposed
      ? {id: 'Zukunft berechnen', label: L('it saw this coming: the attack fizzles for 1 LP', 'vorausberechnet: der Angriff verpufft für 1 Lep'), cost: {}, hint: L('not when the hunter spent the first 2 AP of this round on something other than attacking it', 'nicht, wenn der Jäger die ersten 2 Ap dieser Runde für etwas anderes ausgegeben hat, als sie anzugreifen')} : null),
    async react({id, actor, reresolve}) {
      if (id !== 'Zukunft berechnen') return;
      await reresolve({successes: 0, mods: {stripEffects: true}, spent: ['Zukunft berechnen'], note: `${name('Zukunft berechnen')}: ${L('the attack fizzles.', 'der Angriff verpufft.')}`});
      await api.damage(actor, 1, {type: 'normal', ignoreArmor: true});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Riders                                                              */
  /* ------------------------------------------------------------------ */

  P('+Bewegungsentzug', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first('Bewegungsentzug')) return;
      const lost = await loseAp(targetActor, num(result.net));
      notes.push(`${name('Bewegungsentzug')}: ${label(targetActor)} −${lost} ${L('AP (back at Ini 0, no impediment levels)', 'Ap (in Ini 0 wieder da, keine Lähmungsstufen)')}`);
    }
  });

  P('+Jägerwurf', {
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor)) return;
      ctx.extra ??= {};
      ctx.extra.gross = num(result.damage?.gross);
      if (!first('Jägerwurf')) return;
      await api.bonds?.free(targetActor);
      notes.push(`${name('Jägerwurf')}: ${label(targetActor)} ${L('is thrown, loses all bonds and stands free. Target the hunter they land on and press the button.', 'wird geworfen, verliert alle Bindungen und steht frei. Markiere den Jäger, auf dem er landet, und drücke den Knopf.')}`);
    },
    attackerReactions: ({actor, ctx, result}) => (isNpc(actor) && ctx.kind === 'attack' && rider(ctx, 'Jägerwurf') && result.hit
      ? {id: 'Jägerwurf', label: L('the targeted hunter is hit by the thrown one', 'der markierte Jäger wird vom Geworfenen getroffen'), cost: {}, hint: L('the same damage before armour; their own armour counts', 'derselbe Schaden vor Abzug des Pw; die eigene Panzerung zählt')} : null),
    async react({id, actor, ctx, summary, targets, notes}) {
      if (id !== 'Jägerwurf') return;
      const other = hunterTargets(targets).find((h) => h.uuid !== summary?.targetUuid);
      if (!other) {
        notes.push(L('Target another hunter first, then press the button again.', 'Erst einen anderen Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
        return;
      }
      const gross = num(ctx?.extra?.gross);
      const type = ['pain', 'mind'].includes(summary?.damageType) ? summary.damageType : 'normal';
      const before = num(other.system?.health?.value) + num(other.system?.power?.value);
      if (gross > 0) await api.damage(other, gross, {type, source: actor});
      notes.push(`${name('Jägerwurf')}: ${label(other)} – ${gross} ${L('damage before armour', 'Schaden vor Abzug des Pw')}, ${before - num(other.system?.health?.value) - num(other.system?.power?.value)} ${L('taken.', 'erlitten.')}`);
    }
  });

  P('+Maximalstufe', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !targetActor || !first('Maximalstufe')) return;
      for (const type of LASTING) {
        if (num(result.influences?.[type]?.gained) < 1) continue;
        notes.push(`${name('Maximalstufe')}: ${label(targetActor)} – ${influence(type)} ${await api.addInfluence(targetActor, type, 5)}`);
      }
    }
  });

  P('+Überwältigen', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first('Überwältigen')) return;
      const now = num(targetActor.system?.health?.value);
      if (now + num(result.target?.lepLost) >= 0 || now <= -11) return;
      await targetActor.update({'system.health.value': -11});
      notes.push(`${name('Überwältigen')}: ${label(targetActor)} ${L('was below 0 LP already – LP −11, critically wounded and out of the fight.', 'war bereits unter 0 Lep – Lep −11, kritisch verletzt und aus dem Kampf.')}`);
    }
  });

  P('+Verderbnisbonus', {
    preDamage({side, ctx, opts, targetActor, notes}) {
      if (side !== 'attacker' || !A.isHunter(targetActor)) return;
      const x = Math.abs(num(String(rider(ctx, 'Verderbnisbonus') ?? '').match(/(\d+)/)?.[1])) || 1;
      const more = x * corruption(targetActor);
      if (more < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + more;
      notes.push(`${name('Verderbnisbonus')}: +${more} ${L('damage', 'Schaden')} (${L('Corruption', 'Verderbnis')} ${corruption(targetActor)})`);
    }
  });

  P('+Versetzung', {
    postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || num(result.total) < 1 || !A.isHunter(targetActor) || !first('Versetzung')) return;
      notes.push(`${name('Versetzung')}: ${label(targetActor)} ${L('is gone from the fight – no actions, no reactions – until the creature has finished all its actions, then reappears standing free.', 'ist aus dem Kampf verschwunden – keine Aktionen, keine Reaktionen –, bis die Kreatur all ihre Handlungen ausgeführt hat, und erscheint dann freistehend wieder.')}`);
    }
  });

  P('+Wille der Götter', {
    preDamage({side, ctx, attack, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack') return;
      const x = Math.abs(num(String(rider(ctx, 'Wille der Götter') ?? '').match(/(\d+)/)?.[1]));
      const need = x + Math.max(0, num(opts.defense));
      if (x < 1 || num(attack.successes) >= need) return;
      attack.successes = need;
      notes.push(`${name('Wille der Götter')}: ${L(`it hits with at least ${x} successes, whatever the defence.`, `er trifft mit mindestens ${x} Erfolgen, gleich wie die Abwehr ausfällt.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Eisfläche
  P('§Eisfläche', {
    rolled({actor, ctx, notes}) {
      if (ctx.kind === 'attack' && num(ctx.apCost) >= 2) notes.push(`${name('Eisfläche')}: ${label(actor)} ${L('rolls Akrobatik at −2 now (action panel).', 'würfelt jetzt Akrobatik mit −2 (Aktionsleiste).')}`);
    },
    actions: ({combat}) => (fight(combat) ? {id: 'ice', label: L('Ice: after an action of 2 AP or more', 'Eisfläche: nach einer Aktion ab 2 Ap'), cost: {}, roll: 'Akrobatik', mod: -2,
      hint: L('the −2 is built in; a failure costs 1 more AP – with none left you fall: a blood die of pain damage', 'die −2 sind eingerechnet; ein Misslingen kostet 1 weiteren Ap – ohne Ap stürzt du: ein Blutwürfel Schmerzschaden')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'ice') return;
      if (num(successes) >= 1) {
        notes.push(`${name('Eisfläche')}: ${label(actor)} ${L('keeps their balance.', 'hält die Balance.')}`);
        return;
      }
      if ((await loseAp(actor, 1)) > 0) notes.push(`${name('Eisfläche')}: ${label(actor)} ${L('slithers', 'schlittert')} – −1 ${L('AP', 'Ap')}`);
      else notes.push(`${name('Eisfläche')}: ${label(actor)} ${L('falls', 'stürzt')} – ${pain(await bloodPain(actor))}`);
    }
  });

  // --- Erdbeben
  async function quake(notes) {
    const strength = await api.elixirDice(1);
    await setGroupEffect('§Erdbeben', (e) => ({...e, value: strength}));
    notes.push(`${name('Erdbeben')}: ${L(`strength ${strength} this round. Before their first action every hunter rolls Akrobatik at −${strength} (action panel); a failure costs 1 AP.`, `Stärke ${strength} in dieser Runde. Vor seiner ersten Aktion würfelt jeder Jäger Akrobatik mit −${strength} (Aktionsleiste); ein Misslingen kostet 1 Ap.`)}`);
  }
  P('§Erdbeben', {
    async roundStart({actor, notes}) {
      if (leadHunter(actor)) await quake(notes);
    },
    actions: ({actor, combat}) => (fight(combat) && running('Erdbeben') && !api.isUsed(actor, 'Erdbeben')
      ? {id: 'quake', label: L(`Earthquake: stay on your feet (−${num(running('Erdbeben').value)})`, `Erdbeben: auf den Beinen bleiben (−${num(running('Erdbeben').value)})`), cost: {}, roll: 'Akrobatik', mod: -num(running('Erdbeben').value),
        hint: L('once per round, before your first action; the penalty is built in', 'einmal pro Runde, vor deiner ersten Aktion; der Malus ist eingerechnet')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'quake') return;
      await api.once(actor, 'Erdbeben', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Erdbeben')}: ${label(actor)} ${L('stays on their feet.', 'bleibt auf den Beinen.')}`);
        return;
      }
      notes.push(`${name('Erdbeben')}: ${label(actor)} ${L('stumbles', 'strauchelt')} – −${await loseAp(actor, 1)} ${L('AP. If that makes the planned action impossible, it is void and the rest of the AP stay.', 'Ap. Reicht es dadurch nicht mehr für die geplante Aktion, verfällt sie und die übrigen Ap bleiben erhalten.')}`);
    }
  });

  // --- Eiswüste
  async function frost(hunter, notes) {
    if (E.hasEffect(hunter, '§Dicke Kleidung')) return;
    const twice = num(levels(hunter).outerDamage) >= 1;
    notes.push(`${name('Eiswüste')}: ${label(hunter)} ${pain(await bloodPain(hunter, twice ? 2 : 1))}${twice ? L(' (two dice: outer damage)', ' (zwei Würfel: äußerer Schaden)') : ''}`);
  }
  P('§Eiswüste', {
    async roundStart({actor, notes}) {
      await frost(actor, notes);
    },
    rollBonus: ({actor, mode, skill}) => (E.hasEffect(actor, '§Dicke Kleidung') && (['attack', 'parry', 'dodge'].includes(mode) || PHYSICAL.includes(String(skill?.system?.attribute ?? '').toUpperCase())) ? -3 : 0),
    actions: ({actor, combat}) => (fight(combat) ? (E.hasEffect(actor, '§Dicke Kleidung')
      ? {id: 'furs-off', label: L('Ice waste: take the thick clothing off', 'Eiswüste: die dicke Kleidung ablegen'), cost: {}}
      : {id: 'furs-on', label: L('Ice waste: I am wearing extremely thick clothing', 'Eiswüste: ich trage extrem dicke Kleidung'), cost: {}, hint: L('no damage from the cold, but −3 on all physical tests; it has to be said before the fight', 'kein Kälteschaden, aber −3 auf alle körperlichen Proben; muss vorher angesagt sein')}) : null),
    async act({id, actor, notes}) {
      if (id === 'furs-on') {
        await E.addEffect(actor, '§Dicke Kleidung', {});
        notes.push(`${name('Eiswüste')}: ${label(actor)} ${L('is wrapped up thickly: no damage from the cold, −3 on physical tests.', 'ist dick eingepackt: kein Kälteschaden, −3 auf körperliche Proben.')}`);
      } else if (id === 'furs-off') {
        await E.removeEffect(actor, '§Dicke Kleidung');
        notes.push(`${name('Eiswüste')}: ${label(actor)} ${L('sheds the thick clothing.', 'legt die dicke Kleidung ab.')}`);
      }
    }
  });

  // --- Lawine
  const buried = (actor) => !airborne(actor);
  async function avalanche(notes) {
    const effect = running('Lawine');
    const markers = num(effect?.value);
    if (!effect || markers < 1 || effect.over) return;
    for (const npc of api.combatants().npcs.filter((n) => alive(n) && buried(n))) {
      const rolled = await api.bloodDice(markers);
      if (rolled > 0) await api.damage(npc, rolled, {type: 'pain'});
      notes.push(`${name('Lawine')}: ${label(npc)} ${pain(rolled)}`);
    }
    for (const hunter of hunters()) {
      const rolled = await api.bloodDice(markers);
      if (rolled < 1) {
        notes.push(`${name('Lawine')}: ${label(hunter)} ${pain(0)}`);
        continue;
      }
      await E.addEffect(hunter, '§Lawine trifft', {value: rolled});
      notes.push(`${name('Lawine')}: ${label(hunter)} – ${rolled} ${L('pain damage on its way. A dodge (1 AP) takes 1 off per success; otherwise it lands at Ini 0 or from the action panel.', 'Schmerzschaden im Anmarsch. Ein Ausweichen (1 Ap) nimmt pro Erfolg 1 davon; sonst trifft er in Ini 0 oder über die Aktionsleiste.')}`);
    }
  }
  async function landslide(hunter, off, notes) {
    const coming = E.effectValue(hunter, '§Lawine trifft');
    await E.removeEffect(hunter, '§Lawine trifft');
    const amount = Math.max(0, coming - Math.max(0, num(off)));
    if (amount > 0) await api.damage(hunter, amount, {type: 'pain'});
    notes.push(`${name('Lawine')}: ${label(hunter)} ${pain(amount)}${off > 0 ? ` (${coming} − ${num(off)})` : ''}`);
  }
  P('§Lawine trifft', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'defense' || !ctx.dodge || !E.hasEffect(actor, '§Lawine trifft')) return;
      await loseAp(actor, 1);
      await landslide(actor, num(ctx.successes), notes);
    },
    actions: ({actor}) => (E.hasEffect(actor, '§Lawine trifft') ? {id: 'buried', label: L(`Avalanche: take the ${E.effectValue(actor, '§Lawine trifft')} pain damage`, `Lawine: die ${E.effectValue(actor, '§Lawine trifft')} Schmerzschaden hinnehmen`), cost: {}, hint: L('or roll a dodge from your sheet first (1 AP): 1 less per success', 'oder vorher vom Bogen ausweichen (1 Ap): 1 weniger pro Erfolg')} : null),
    async act({id, actor, notes}) {
      if (id === 'buried' && E.hasEffect(actor, '§Lawine trifft')) await landslide(actor, 0, notes);
    },
    async ini0({actor, notes}) {
      if (E.hasEffect(actor, '§Lawine trifft')) await landslide(actor, 0, notes);
    }
  });
  P('§Lawine', {
    async roundStart({actor, notes}) {
      if (leadHunter(actor)) await avalanche(notes);
    },
    async ini0({actor, notes}) {
      const effect = running('Lawine');
      if (!leadHunter(actor) || !effect || effect.over) return;
      const markers = num(effect.value) + 1;
      if (markers < 6) {
        await setGroupEffect('§Lawine', (e) => ({...e, value: markers}));
        notes.push(`${name('Lawine')}: ${L(markers === 1 ? '1 marker – next round everyone on the ground takes a blood die of pain damage.' : `${markers} markers – next round everyone on the ground takes ${markers} blood dice of pain damage.`, `${markers} Marker – in der nächsten Runde erleidet jeder am Boden ${markers} Blutwürfel Schmerzschaden.`)}`);
        return;
      }
      await setGroupEffect('§Lawine', (e) => ({...e, value: 6, over: true}));
      notes.push(`${name('Lawine')}: ${L('the avalanche buries everyone.', 'die Lawine begräbt alle unter sich.')}`);
      for (const who of [...hunters(), ...api.combatants().npcs.filter((n) => alive(n) && isLeader(n))]) {
        const rolled = await api.bloodDice(6);
        if (rolled > 0) await api.damage(who, rolled, {type: 'pain'});
        notes.push(`${label(who)} ${pain(rolled)}`);
      }
      for (const mob of api.combatants().npcs.filter((n) => alive(n) && isMob(n) && buried(n))) {
        await api.defeatMob(mob, {source: 'Lawine'});
        notes.push(`${label(mob)} ${L('is swept away.', 'wird fortgerissen.')}`);
      }
      notes.push(L('The fight is over. Hunters and leaders dig themselves out after a few minutes.', 'Der Kampf ist beendet. Jäger und Anführer befreien sich nach einigen Minuten selbst.'));
    }
  });

  // --- Schneesturm
  P('§Schneesturm', {
    rollBonus: ({mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName) ? -3 : 0),
    roundStart({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Schneesturm')}: ${L('in their Ini phase every hunter rolls Unempfindlichkeit (action panel) or takes a blood die of pain damage. Enemies cannot make ranged attacks or use action powers.', 'in seiner Ini-Phase würfelt jeder Jäger Unempfindlichkeit (Aktionsleiste) oder erleidet einen Blutwürfel Schmerzschaden. Gegner können weder Fernkampfangriffe noch Handlungskräfte einsetzen.')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Schneesturm')
      ? {id: 'storm', label: L('Snowstorm: brave the cold', 'Schneesturm: der Kälte trotzen'), cost: {}, roll: 'Unempfindlichkeit', hint: L('once per round, in your Ini phase; a failure means a blood die of pain damage', 'einmal pro Runde, in deiner Ini-Phase; ein Misslingen bedeutet einen Blutwürfel Schmerzschaden')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'storm') return;
      await api.once(actor, 'Schneesturm', 'round');
      if (num(successes) >= 1) notes.push(`${name('Schneesturm')}: ${label(actor)} ${L('braves the cold.', 'trotzt der Kälte.')}`);
      else notes.push(`${name('Schneesturm')}: ${label(actor)} ${pain(await bloodPain(actor))}`);
    },
    // whoever did not roll takes the damage
    async ini0({actor, notes}) {
      if (api.isUsed(actor, 'Schneesturm')) return;
      notes.push(`${name('Schneesturm')}: ${label(actor)} ${L('did not roll', 'hat nicht gewürfelt')} – ${pain(await bloodPain(actor))}`);
    }
  });

  env('Eisfläche', {note: () => L('Eisfläche: after every action of 2 AP or more a hunter rolls Akrobatik at −2 (action panel) or loses 1 more AP; with none left they fall and take a blood die of pain damage. Fliers and creatures at home here are not affected.', 'Eisfläche: nach jeder Aktion ab 2 Ap würfelt ein Jäger Akrobatik mit −2 (Aktionsleiste) oder verliert 1 weiteren Ap; ohne Ap stürzt er und erleidet einen Blutwürfel Schmerzschaden. Flieger und Einheimische sind nicht betroffen.')});
  env('Erdbeben', {note: () => L('Erdbeben: an elixir die sets its strength every round.', 'Erdbeben: ein Elixierwürfel bestimmt jede Runde seine Stärke.'),
    start: async (value, notes) => quake(notes)});
  env('Eiswüste', {note: () => L('Eiswüste: every round each hunter takes a blood die of pain damage, two with outer damage. Extremely thick clothing (action panel) spares them at −3 on all physical tests.', 'Eiswüste: jede Runde erleidet jeder Jäger einen Blutwürfel Schmerzschaden, zwei bei äußerem Schaden. Extrem dicke Kleidung (Aktionsleiste) verschont ihn bei −3 auf alle körperlichen Proben.'),
    start: async (value, notes) => {
      for (const hunter of hunters()) await frost(hunter, notes);
    }});
  env('Lawine', {note: () => L('Lawine: a first marker at the next Ini 0. From then on everyone on the ground takes as many blood dice of pain damage as there are markers at the start of each round (a dodge takes 1 off per success), and one marker more at every Ini 0. At 6 it buries the fight.', 'Lawine: ein erster Marker in der nächsten Ini 0. Von da an erleidet jeder am Boden zu Beginn jeder Runde so viele Blutwürfel Schmerzschaden, wie Marker ausliegen (Ausweichen nimmt pro Erfolg 1 davon), und in jeder Ini 0 kommt ein Marker hinzu. Bei 6 begräbt sie den Kampf.')});
  env('Schneesturm', {note: () => L('Schneesturm: ranged attacks of the hunters at −3; every round each hunter rolls Unempfindlichkeit (action panel) or takes a blood die of pain damage. Enemies cannot make ranged attacks or use action powers.', 'Schneesturm: Fernkampfangriffe der Jäger mit −3; jede Runde würfelt jeder Jäger Unempfindlichkeit (Aktionsleiste) oder erleidet einen Blutwürfel Schmerzschaden. Gegner können weder Fernkampfangriffe noch Handlungskräfte einsetzen.')});
}
