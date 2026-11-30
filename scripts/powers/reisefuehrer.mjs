/**
 * Reiseführer der Deutschen Lande (second edition): the professions and profession variants of the guide –
 * Grenzjäger Markovias, Tunnelpionier, Wunderheiler, Diplomat, Nachtwächter, Bänkelsänger, Bannmaler, Hermetiker,
 * Infanterist, Studiosus, Wanderhändler, Postreiter, Mechanikus, Wildschütz, Synodalagent, Reichsritter, the three
 * brothers of the Teutonic Order, Gelehrter des Wächterbunds, Ränkeschmied and the revised Konverse.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds come from the bond tracker (bonds.mjs); what it cannot know (who moves where) is said in a note.
 * - Upkeep and downtime actions are not tracked: the panel does what follows from them.
 * - "Treated as if below 0 LP" is the effect "§Wie im Minusbereich"; the powers of this pack respect it, the older
 *   packs read the life points themselves.
 * - A reaction that would need a question in the middle of an enemy's turn is a button the hunter presses.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];
const WEAPONS = ['Armbrüste', 'Dolche', 'Fausthieb', 'Fechtwaffen', 'Musketen', 'Pistolen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Wurfwaffen'];
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];

export function registerReisefuehrer(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, leadHunter} = T;
  const G = api.gear;
  const F = G.friends;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const word = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const levels = (actor) => A.influenceLevels(actor);
  const level = (actor) => Math.max(0, num(actor?.system?.level?.value ?? actor?.system?.level ?? 0));
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const has = (actor, item) => api.countItem(actor, item) > 0;
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const rating = (actor, skillName) => num([...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skillName)?.system?.value);
  const hunters = () => api.combatants().hunters;
  const others = (actor) => hunters().filter((h) => h.uuid !== actor.uuid);
  const dropGroup = (effectName) => E.updateCombatEffects((list) => list.filter((e) => e.name !== effectName));
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const below0 = (actor) => num(actor?.system?.health?.value) < 0 || E.hasEffect(actor, '§Wie im Minusbereich');
  const ethereal = (actor) => isNpc(actor) && (T.hasTrait(actor, 'Ätherischer Körper') || A.npcProfile(actor).traits.some((tr) => tr.type === 'ethereal'));
  /** a price in buffer LP first, then in life points */
  const bleed = async (actor, n) => {
    const buffer = num(actor.system?.power?.value);
    const fromBuffer = Math.min(buffer, n);
    await actor.update({'system.power.value': buffer - fromBuffer, 'system.health.value': num(actor.system?.health?.value) - (n - fromBuffer)});
  };
  const baseOf = (actor, key) => (key === 'coups' ? num(actor.maxCoupsTotal) || 5 : key === 'ideen' ? num(actor.maxIdeasTotal) || 5 : 5);
  /** a resource that may rise above its base, but only by so much; returns what came */
  const above = async (actor, key, n, over = 3) => {
    const before = res(actor, key);
    const to = Math.max(before, Math.min(baseOf(actor, key) + over, before + n));
    if (to > before) await actor.update({[`system.resources.${key}`]: to});
    return to - before;
  };
  /** a free pick of resources, handed out one by one from the action panel (the effect belongs to the Archiv II–III pack) */
  const offer = async (actor, n, keys, source, over = 0) => {
    const open = effectOf(actor, '§Freie Wahl');
    await E.addEffect(actor, '§Freie Wahl', {value: num(open?.value) + n, keys: [...new Set([...(open?.keys ?? []), ...keys])], source, over, keep: true});
  };
  /** share a number of points out one by one, starting with the first of the list */
  const deal = async (list, n, give) => {
    const got = new Map();
    for (let i = 0, idle = 0; n > 0 && list.length && idle < list.length; i++) {
      const who = list[i % list.length];
      const gained = await give(who);
      if (gained > 0) {
        got.set(who, num(got.get(who)) + gained);
        n -= 1;
        idle = 0;
      } else idle += 1;
    }
    return [...got].map(([who, g]) => `${label(who)} +${g}`).join(', ');
  };
  /** an esprit power for certain skills: every star counts as a success, and five successes bring a resource */
  const stars = (power, skills, reward) => P(power, {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'skill' && skills.includes(skillName)) useEsprit(power);
    },
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'skill' || !skills.includes(ctx.name) || num(ctx.successes) < 5) return;
      notes.push(`${label(actor)} – ${name(power)}: +${await api.gainResource(actor, reward, 1)} ${word(reward)}`);
    }
  });
  /** a skill the hunter settles on with a box in the roll dialog; the first roll with the box fixes it */
  const chosenSkill = (power, effectName, {when, bonus, hint, keep = false}) => {
    P(power, {
      options: ({actor, mode, skillName}) => (mode === 'skill' && !WEAPONS.includes(skillName) && when(actor) && !effectOf(actor, effectName)
        ? {id: power, label: `${name(power)}: ${L('this is the skill', 'dies ist die Fertigkeit')}`, cost: {}, max: 1, hint: hint()} : null),
      rollBonus: ({actor, mode, chosen}) => (mode === 'skill' && num(chosen?.[power]) && !effectOf(actor, effectName) ? bonus(actor, null) : 0),
      async rolled({actor, ctx, notes}) {
        if (ctx.kind !== 'skill' || !picked(ctx, power) || effectOf(actor, effectName)) return;
        await E.addEffect(actor, effectName, {skill: ctx.name, since: round(), ...(keep ? {keep: true} : {})});
        notes.push(`${label(actor)} – ${name(power)}: ${name(ctx.name)}`);
      }
    });
    P(effectName, {rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && effectOf(actor, effectName)?.skill === skillName ? bonus(actor, effectOf(actor, effectName)) : 0)});
  };

  /* ------------------------------------------------------------------ */
  /*  Grenzjäger Markovias                                                */
  /* ------------------------------------------------------------------ */

  P('In der Haut des Feindes', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === 'Heimlichkeit' ? {id: 'In der Haut des Feindes', label: `${name('In der Haut des Feindes')}: ${L('hiding', 'sich verstecken')}`, cost: {}, max: 1, hint: L('+5; companions in such clothing have +3', '+5; Gefährten in solcher Kleidung haben +3')} : null),
    rollBonus: ({actor, mode, skillName, chosen, insidious}) => {
      if (mode === 'skill' && skillName === 'Heimlichkeit' && num(chosen?.['In der Haut des Feindes'])) return 5;
      // an insidious attack: the rating in Heimlichkeit instead of the usual +2
      return mode === 'attack' && insidious ? Math.max(0, rating(actor, 'Heimlichkeit') - 2) : 0;
    }
  });
  P('Widerstand des kalten Herzens', {
    rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && ['Unempfindlichkeit', 'Geistesstärke'].includes(skillName) ? corruption(actor) : 0),
    async combatStart({actor, notes}) {
      if (corruption(actor) > 0) notes.push(`${label(actor)} – ${name('Widerstand des kalten Herzens')}: +${await api.addBuffer(actor, corruption(actor))} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  const known = (actor, target) => {
    const lore = effectOf(actor, '§Markovianisches Wissen');
    return !!lore && !!target && (lore.uuid === target.uuid || (lore.mob && isMob(target) && target.name === lore.mob));
  };
  P('Markovianisches Wissen', {
    actions: ({actor, combat}) => (fight(combat) && !effectOf(actor, '§Markovianisches Wissen')
      ? {id: 'lore', label: L('you have met the targeted enemy before', 'du kennst den markierten Gegner bereits'), cost: {}, needs: 'npc', hint: L('a free reaction: 5 penalty levels for you; +2 on attacks against it (or all mobs of its kind) and its immunities do not count, until the fight ends', 'eine freie Reaktion: 5 Malusstufen für dich; +2 auf Angriffe gegen ihn (oder alle Bandengegner seiner Art), und seine Immunitäten zählen nicht, bis der Kampf endet')} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (id !== 'lore' || !foe) return;
      await E.addEffect(actor, '§Markovianisches Wissen', {uuid: foe.uuid, mob: isMob(foe) ? foe.name : null});
      notes.push(`${label(actor)}: ${label(foe)} – ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', 5)}`);
    }
  });
  P('§Markovianisches Wissen', {
    rollBonus: ({actor, mode, target}) => (mode === 'attack' && known(actor, target) ? 2 : 0),
    preDamage({side, actor, target, targetActor}) {
      if (side === 'attacker' && known(actor, targetActor)) target.immunities = [];
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Tunnelpionier                                                       */
  /* ------------------------------------------------------------------ */

  P('Tunnelkampf', {
    actions: ({actor, combat}) => {
      const hammer = [...(actor.items ?? [])].find((i) => i.type === 'skill' && i.name === 'Schlagwaffen');
      return fight(combat) && hammer ? {id: 'cavein', label: L('bring the ceiling down on the targeted enemies', 'die Decke auf die markierten Gegner stürzen lassen'), cost: {ap: Math.max(1, num(hammer.system?.ap) || 2)}, roll: 'Schlagwaffen', needs: 'npc',
        hint: L('every hunter takes the successes as pain damage; one leader and all mobs of one kind take the successes plus the weapon\'s base damage', 'jeder Jäger erleidet die Erfolge als Schmerzschaden; ein Anführer und alle Bandengegner einer Art erleiden die Erfolge plus den Grundschaden der Waffe')} : null;
    },
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'cavein' || num(successes) < 1) return;
      const base = num([...(actor.items ?? [])].find((i) => i.type === 'skill' && i.name === 'Schlagwaffen')?.system?.schaden);
      const aimed = (targets ?? []).filter((t) => isNpc(t) && alive(t));
      const leader = aimed.find(isLeader);
      const kind = aimed.find(isMob)?.name;
      const buried = [...(leader ? [leader] : []), ...api.combatants().npcs.filter((n) => isMob(n) && alive(n) && n.name === kind)];
      for (const h of hunters()) await api.damage(h, num(successes), {type: 'pain'});
      for (const foe of buried) await api.damage(foe, num(successes) + base, {type: 'pain', source: actor});
      notes.push(`${name('Tunnelkampf')}: ${L(`every hunter ${pain(num(successes))}; ${buried.map(label).join(', ') || 'nobody else'} ${pain(num(successes) + base)}.`, `jeder Jäger ${pain(num(successes))}; ${buried.map(label).join(', ') || 'sonst niemand'} ${pain(num(successes) + base)}.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Wunderheiler and Hermetiker: their elixirs                          */
  /* ------------------------------------------------------------------ */

  /** an elixir with a use of its own: drunk, or given to the targeted hunter */
  const draught = (item, hint, effect, {choices = null} = {}) => P(item, {
    actions: ({actor, combat, item: owned}) => (has(actor, owned?.name ?? item) ? (choices ?? [null]).flatMap((key) => [
      {id: `sip:${key ?? ''}`, label: `${L('drink', 'trinken')}${key ? `: ${word(key)}` : ''}`, cost: fight(combat) ? {ap: 1} : {}, hint: hint()},
      {id: `pour:${key ?? ''}`, label: `${L('give to the targeted hunter', 'dem markierten Jäger einflößen')}${key ? `: ${word(key)}` : ''}`, cost: fight(combat) ? {ap: api.hasPower(actor, 'Wundertäter') ? 1 : 2} : {}, needs: 'hunter'}
    ]) : null),
    async act({id, actor, item: owned, targets, notes}) {
      const m = String(id).match(/^(sip|pour):(.*)$/);
      if (!m) return;
      const who = m[1] === 'pour' ? (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid) : actor;
      if (!who || !(await api.consume(actor, owned?.name ?? item))) return;
      await effect({who, by: actor, key: m[2] || null, notes});
      // Aus der Praxis lernen: healing someone else teaches the healer
      if (who.uuid !== actor.uuid && api.hasPower(actor, 'Aus der Praxis lernen') && /Heil/.test(item)) notes.push(`${label(actor)} – ${name('Aus der Praxis lernen')}: +${await above(actor, 'ideen', 1)} ${word('ideen')}`);
    }
  });
  draught('Hochwertiges Heil-Elixier', () => L('heals two elixir dice of LP', 'heilt zwei Elixierwürfel Lep'), async ({who, by, notes}) => {
    const n = (await api.elixirDice(2)) + (api.hasPower(by, 'Elixiermeister') ? 2 : 0);
    notes.push(`${label(who)} – ${name('Hochwertiges Heil-Elixier')}: +${await api.heal(who, n)} ${L('LP', 'Lep')}`);
  });
  const dieOf = (item, cap = 5) => async ({who, key, notes}) => {
    const rolled = await api.elixirDice(1);
    const room = Math.max(0, cap - res(who, key));
    const gain = Math.min(rolled, room);
    if (gain > 0) await who.update({[`system.resources.${key}`]: res(who, key) + gain});
    notes.push(`${label(who)} – ${name(item)}: +${gain} ${word(key)}`);
    return res(who, key);
  };
  draught('Hochwertiges Elixier des Antriebs', () => L('an elixir die of Ambition or of Rage, up to 5', 'ein Elixierwürfel Ambition oder Rage, bis 5'), dieOf('Hochwertiges Elixier des Antriebs'), {choices: ['ambition', 'rage']});
  draught('Hochwertiges Elixier der Mystik', () => L('an elixir die of Quintessence or of Blessings, up to 5', 'ein Elixierwürfel Quintessenz oder Segnungen, bis 5'), dieOf('Hochwertiges Elixier der Mystik'), {choices: ['quintessenz', 'segnungen']});
  draught('Elixier der Quintessenz', () => L('an elixir die of Quintessence, up to 5; reaching 5 brings 1 Idea', 'ein Elixierwürfel Quintessenz, bis 5; bei 5 gibt es 1 Idee'), async (args) => {
    const now = await dieOf('Elixier der Quintessenz')({...args, key: 'quintessenz'});
    if (now >= 5) args.notes.push(`${label(args.who)}: +${await api.gainResource(args.who, 'ideen', 1)} ${word('ideen')}`);
  });
  draught('Elixier der Mystik', () => L('buffer LP: twice your Quintessence', 'Puffer-Lep: das Doppelte deiner Quintessenz'), async ({who, notes}) => {
    notes.push(`${label(who)} – ${name('Elixier der Mystik')}: +${await api.addBuffer(who, res(who, 'quintessenz') * 2)} ${L('buffer LP', 'Puffer-Lep')}`);
  });
  P('Elixier der Umwandlung', {
    actions: ({actor, item}) => (has(actor, item?.name ?? 'Elixier der Umwandlung') && res(actor, 'quintessenz') > 0 ? ['coups', 'ideen', 'segnungen', 'ambition', 'rage'].map((key) => ({
      id: `turn:${key}`, label: `${L('drink: turn Quintessence into', 'trinken: Quintessenz umwandeln in')} ${word(key)}`, cost: {}, input: {min: 1, max: res(actor, 'quintessenz')}, hint: L('as much as you enter, without mind damage', 'so viel, wie du einträgst, ohne Geistschaden')})) : null),
    async act({id, actor, item, value, notes}) {
      const key = String(id).match(/^turn:(\w+)$/)?.[1];
      const n = Math.min(res(actor, 'quintessenz'), Math.max(1, num(value)));
      if (!key || n < 1 || !(await api.consume(actor, item?.name ?? 'Elixier der Umwandlung'))) return;
      await actor.update({'system.resources.quintessenz': res(actor, 'quintessenz') - n});
      notes.push(`${label(actor)} – ${name('Elixier der Umwandlung')}: −${n} ${word('quintessenz')}, +${await api.gainResource(actor, key, n)} ${word(key)}`);
    }
  });
  P('Aus der Praxis lernen', {
    actions: ({actor}) => ({id: 'practice', label: L('you healed another hunter by at least 1 LP', 'du hast einen anderen Jäger um mindestens 1 Lep geheilt'), cost: {}, hint: L('1 Idea, up to 3 above your base (the module does this itself for the elixirs of this book)', '1 Idee, bis zu 3 über deinem Basiswert (bei den Elixieren dieses Buches erledigt das Modul es selbst)')}),
    async act({id, actor, notes}) {
      if (id === 'practice') notes.push(`${label(actor)} – ${name('Aus der Praxis lernen')}: +${await above(actor, 'ideen', 1)} ${word('ideen')}`);
    }
  });
  P('Studium der Heimtücke', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'attack' || !ctx.dialog?.insidious || num(ctx.successes) < 5) return;
      notes.push(`${label(actor)} – ${name('Studium der Heimtücke')}: +${await api.gainResource(actor, 'ambition', 1)} ${word('ambition')}`);
    }
  });
  P('Studium der arkanen Wege', {
    async hexSpent({actor, spender, amount, notes}) {
      if (!isLeader(spender) || num(amount) < 1 || res(actor, 'quintessenz') < num(amount)) return;
      await E.addEffect(actor, '§Arkane Wege', {uuid: spender.uuid, value: num(amount)});
      notes.push(`${label(actor)} – ${name('Studium der arkanen Wege')}: ${L(`${num(amount)} Quintessence set this power aside (action panel).`, `${num(amount)} Quintessenz legen diese Kraft beiseite (Aktionsleiste).`)}`);
    }
  });
  P('§Arkane Wege', {
    actions: ({actor}) => {
      const seen = effectOf(actor, '§Arkane Wege');
      return seen && res(actor, 'quintessenz') >= num(seen.value) ? {id: 'aside', label: L('set its power aside', 'seine Kraft beiseitelegen'), cost: {quintessenz: num(seen.value)}, hint: L('the power does not happen; the creature may use the action for something else and has its Hex back when its turn ends', 'die Kraft findet nicht statt; die Kreatur darf die Handlung anders nutzen und hat ihre Hex am Ende ihrer Ini-Phase zurück')} : null;
    },
    async act({id, actor, notes}) {
      const seen = effectOf(actor, '§Arkane Wege');
      if (id !== 'aside' || !seen) return;
      await E.removeEffect(actor, '§Arkane Wege');
      const foe = await T.byUuid(seen.uuid);
      if (foe) await api.gainHex(foe, num(seen.value));
      notes.push(`${foe ? label(foe) : ''}: ${L(`the power fizzles and its ${num(seen.value)} Hex are back. Undo what it did; the action is free for an attack or another power.`, `die Kraft verpufft, und ihre ${num(seen.value)} Hex sind zurück. Mache rückgängig, was sie bewirkt hat; die Handlung ist frei für einen Angriff oder eine andere Kraft.`)}`);
    },
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Arkane Wege');
    }
  });
  P('Das dritte Auge', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'skill' || !ctx.dialog?.focused || num(ctx.esprit) < 1) return;
      notes.push(`${label(actor)} – ${name('Das dritte Auge')}: +${await api.gainResource(actor, 'quintessenz', num(ctx.esprit))} ${word('quintessenz')} ${L('(if you focused with an Idea)', '(wenn du mit einer Idee fokussiert hast)')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Diplomat, Nachtwächter                                              */
  /* ------------------------------------------------------------------ */

  // what it costs to talk an enemy out of its bonds: 1 success for a mob, its level for a leader
  const tonguePrice = (foe) => (isLeader(foe) ? Math.max(1, level(foe)) : 1);
  P('Goldene Zunge', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Goldene Zunge', 'round')
      ? {id: 'tongue', label: L('talk the enemies apart', 'die Gegner auseinanderreden'), cost: {ap: 2}, roll: 'Redekunst', hint: L('once a round. The successes are spent from the action panel: 1 frees a mob from all bonds, 1 more binds it to a hunter of your choice; a leader costs its level each time', 'einmal pro Runde. Die Erfolge werden über die Aktionsleiste ausgegeben: 1 löst einen Bandengegner aus allen Bindungen, 1 weiterer bindet ihn an einen Jäger deiner Wahl; ein Anführer kostet jeweils seine Stufe')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'tongue') return;
      await api.once(actor, 'Goldene Zunge', 'round');
      if (num(successes) > 0) await E.addEffect(actor, '§Goldene Zunge', {value: num(successes)});
      notes.push(`${label(actor)} – ${name('Goldene Zunge')}: ${L(`${many(num(successes), 'success', 'successes')} to spend from the action panel.`, `${many(num(successes), 'Erfolg', 'Erfolge')} zum Ausgeben über die Aktionsleiste.`)}`);
    }
  });
  P('§Goldene Zunge', {
    actions: ({actor}) => {
      const left = num(E.effectValue(actor, '§Goldene Zunge'));
      return left < 1 ? null : [
        {id: 'tongue:free', label: `${L('the targeted enemies stand free', 'die markierten Gegner stehen frei')} (${left})`, cost: {}, needs: 'npc'},
        ...(left >= 2 ? [
          {id: 'tongue:mine:ideen', label: `${L('bind the targeted enemies to you', 'die markierten Gegner an dich binden')}: +1 ${word('ideen')} ${L('each', 'je Gegner')}`, cost: {}, needs: 'npc'},
          {id: 'tongue:mine:coups', label: `${L('bind the targeted enemies to you', 'die markierten Gegner an dich binden')}: +1 ${word('coups')} ${L('each', 'je Gegner')}`, cost: {}, needs: 'npc'},
          {id: 'tongue:give', label: L('bind the targeted enemies to the targeted hunter', 'die markierten Gegner an den markierten Jäger binden'), cost: {}, needs: 'npc'}
        ] : [])
      ];
    },
    async act({id, actor, targets, notes}) {
      const m = String(id).match(/^tongue:(free|mine|give)(?::(ideen|coups))?$/);
      let left = num(E.effectValue(actor, '§Goldene Zunge'));
      if (!m || left < 1) return;
      const to = m[1] === 'mine' ? actor : (m[1] === 'give' ? (targets ?? []).find((t) => A.isHunter(t)) ?? null : null);
      if (m[1] === 'give' && !to) {
        notes.push(L('Target the hunter as well.', 'Markiere auch den Jäger.'));
        return;
      }
      const done = [];
      for (const foe of (targets ?? []).filter((t) => isNpc(t) && alive(t))) {
        const price = tonguePrice(foe) * (to ? 2 : 1);
        if (price > left) continue;
        left -= price;
        await api.bonds?.free(foe);
        // a hunter in cover or out of reach of every bond takes nobody: the enemy is free, no more
        const taken = to ? await api.bonds?.bind(foe, to) : true;
        done.push(`${label(foe)}${to && taken === false ? ` (${L('stands free – it could not be bound', 'steht frei – er ließ sich nicht binden')})` : ''}`);
        if (m[1] === 'mine') await api.gainResource(actor, m[2], 1);
      }
      if (left > 0) await E.addEffect(actor, '§Goldene Zunge', {value: left});
      else await E.removeEffect(actor, '§Goldene Zunge');
      notes.push(`${name('Goldene Zunge')}: ${done.join(', ') || L('nobody', 'niemand')} ${to ? `${L('bound to', 'gebunden an')} ${label(to)}` : L('free', 'frei')}${m[1] === 'mine' && done.length ? `, +${done.length} ${word(m[2])}` : ''} (${left} ${L('left', 'übrig')})`);
    },
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Goldene Zunge');
    }
  });

  stars('Genau hinschauen', ['Aufmerksamkeit', 'Recherche'], 'ideen');
  const horn = () => groupEffect('§Alarmsignal');
  P('Alarmsignal', {
    actions: ({actor, combat}) => (fight(combat) && !horn()
      ? {id: 'horn', label: L('sound the horn', 'das Signalhorn blasen'), cost: {ap: 1 + num(E.effectValue(actor, '§Signalhorn geblasen'))}, hint: L('this round every hunter either breaks away from the enemies bound to them or has +2 on melee attacks (a box in the roll dialog). Each further signal in the fight costs 1 AP more', 'in dieser Runde löst sich jeder Jäger entweder von den an ihn gebundenen Gegnern oder hat +2 auf Nahkampfangriffe (ein Kästchen im Würfeldialog). Jedes weitere Signal im Kampf kostet 1 Ap mehr')} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'horn' || horn()) return;
      await E.addEffect(actor, '§Signalhorn geblasen', {value: num(E.effectValue(actor, '§Signalhorn geblasen')) + 1});
      await E.addCombatEffect({name: '§Alarmsignal', round: round(combat)});
      notes.push(`${name('Alarmsignal')}: ${L('this round every hunter breaks away from their enemies or attacks in melee at +2.', 'in dieser Runde löst sich jeder Jäger von seinen Gegnern oder greift im Nahkampf mit +2 an.')}`);
    }
  });
  P('§Signalhorn geblasen', {});
  P('§Alarmsignal', {
    actions: ({actor, combat}) => (fight(combat) && horn() && num(api.bonds?.count(actor)) > 0 ? {id: 'horn:away', label: L('break away from everyone bound to you', 'dich von allen an dich gebundenen Gegnern lösen'), cost: {}, hint: L('instead of the +2 on melee attacks', 'anstelle der +2 auf Nahkampfangriffe')} : null),
    async act({id, actor, notes}) {
      if (id === 'horn:away' && (await api.bonds?.free(actor))) notes.push(`${name('Alarmsignal')}: ${label(actor)} ${L('stands free.', 'steht frei.')}`);
    },
    options: ({mode, skillName}) => (mode === 'attack' && !RANGED.includes(skillName) && horn() ? {id: 'Alarmsignal', label: `${name('Alarmsignal')}: ${L('you did not break away', 'du hast dich nicht gelöst')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.Alarmsignal) && horn() ? 2 : 0)
  });
  // Festnahme: an enemy two hunters are bound to is held – for everyone, as long as a night watchman is in the fight
  const held = (foe) => isNpc(foe) && alive(foe) && num(api.bonds?.count(foe)) >= 2 && hunters().some((h) => api.hasPower(h, 'Festnahme'));
  P('Festnahme', {
    async combatStart() {
      if (!groupEffect('§Festnahme')) await E.addCombatEffect({name: '§Festnahme'});
    }
  });
  P('§Festnahme', {
    preDamage({side, target, targetActor, notes}) {
      if (side !== 'attacker' || !held(targetActor) || !(target.immunities ?? []).length) return;
      target.immunities = [];
      notes.push(`${name('Festnahme')}: ${label(targetActor)} ${L('is held – its immunities do not count.', 'wird festgehalten – seine Immunitäten zählen nicht.')}`);
    },
    async ini0Start({actor, notes}) {
      if (!leadHunter(actor)) return;
      for (const foe of api.combatants().npcs.filter(held)) {
        await E.addEffect(foe, '§Festgenommen', {lockInfluences: LASTING});
        notes.push(`${name('Festnahme')}: ${label(foe)} ${L('is held and sheds no influence level at this Ini 0.', 'wird festgehalten und baut in dieser Ini 0 keine Einflussstufe ab.')}`);
      }
    }
  });
  P('§Festgenommen', {});

  /* ------------------------------------------------------------------ */
  /*  Bänkelsänger, Bannmaler                                             */
  /* ------------------------------------------------------------------ */

  const tune = (actor) => !api.isUsed(actor, 'Musizieren', 'combat') || (num(actor.system?.health?.value) < 0 && !api.isUsed(actor, 'Musizieren:zwei', 'combat'));
  P('Musizieren', {
    actions: ({actor, combat}) => (fight(combat) ? [
      ...(tune(actor) ? [{id: 'play', label: L('play for the group', 'für die Gruppe aufspielen'), cost: {ap: 3}, roll: 'Fingerfertigkeit', hint: L('an Ambition per success, shared out evenly, you first. Once a fight – and once more when your LP have fallen below 0', 'eine Ambition pro Erfolg, gleichmäßig verteilt, du zuerst. Einmal pro Kampf – und ein weiteres Mal, wenn deine Lep unter 0 gefallen sind')}] : []),
      // Lernen durch Gesang: a use of its own, outside the limit of the power
      ...(api.hasPower(actor, 'Lernen durch Gesang') ? [{id: 'play:after', label: L('play right after an effect of your sermon', 'direkt nach einem Effekt deiner Predigt aufspielen'), cost: {ap: 1}, roll: 'Fingerfertigkeit', hint: L('instead of the Ambition of Lernen durch Gesang', 'anstelle der Ambition aus Lernen durch Gesang')}] : [])
    ] : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'play:after' && !(id === 'play' && tune(actor))) return;
      if (id === 'play') await api.once(actor, api.isUsed(actor, 'Musizieren', 'combat') ? 'Musizieren:zwei' : 'Musizieren', 'combat');
      const dealt = await deal([actor, ...others(actor)], num(successes), (who) => api.gainResource(who, 'ambition', 1));
      notes.push(`${name('Musizieren')}: ${word('ambition')} – ${dealt || L('nobody', 'niemand')}`);
    }
  });
  P('Lernen durch Gesang', {
    actions: ({actor, combat}) => (fight(combat) ? {id: 'learn', label: L('you used an effect of your sermon', 'du hast einen Effekt deiner Predigt angewendet'), cost: {}, hint: L('1 Ambition – or play your instrument for 1 AP instead (see Musizieren)', '1 Ambition – oder spiele stattdessen für 1 Ap dein Instrument (siehe Musizieren)')} : null),
    async act({id, actor, notes}) {
      if (id === 'learn') notes.push(`${label(actor)} – ${name('Lernen durch Gesang')}: +${await api.gainResource(actor, 'ambition', 1)} ${word('ambition')}`);
    }
  });
  P('Koordinierter Angriff', {
    actions: ({actor}) => (others(actor).length || !game.combat?.started ? ['coups', 'ideen'].map((key) => ({id: `advice:${key}`, label: `${L('the targeted hunter pays so that you may focus', 'der markierte Jäger zahlt, damit du fokussieren darfst')}: 2 ${word(key)}`, cost: {}, needs: 'hunter'})) : null),
    async act({id, actor, targets, notes}) {
      const key = String(id).match(/^advice:(coups|ideen)$/)?.[1];
      const friend = (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
      if (!key || !friend) return;
      if (res(friend, key) < 2) {
        notes.push(`${label(friend)}: ${L('not enough', 'nicht genug')} ${word(key)}.`);
        return;
      }
      await friend.update({[`system.resources.${key}`]: res(friend, key) - 2});
      notes.push(`${label(friend)} ${L('gives 2', 'gibt 2')} ${word(key)}: ${label(actor)} ${L('focuses this test at no cost of their own.', 'fokussiert diese Probe ohne eigene Kosten.')}`);
    }
  });

  const canvas = (actor) => num(effectOf(actor, '§Kreaturengemälde')?.value);
  const paint = (actor, n) => E.addEffect(actor, '§Kreaturengemälde', {value: Math.max(0, Math.min(3, n)), keep: true});
  P('Bannzeichnung', {
    actions: ({combat}) => (fight(combat) ? {id: 'sketch', label: L('sketch the targeted leader', 'den markierten Anführer skizzieren'), cost: {ap: 3}, roll: 'Fingerfertigkeit', needs: 'npc', hint: L('its level comes off the successes; the rest are ban points that hurt it at every Ini 0', 'seine Stufe wird von den Erfolgen abgezogen; der Rest sind Bannpunkte, die ihm in jeder Ini 0 schaden')} : null),
    async act({id, actor, targets, successes, notes}) {
      const foe = (targets ?? []).find((t) => isLeader(t) && alive(t));
      if (id !== 'sketch' || !foe) return;
      const points = num(successes) - level(foe);
      if (points < 1) {
        notes.push(`${label(actor)}: ${L('the sketch holds nothing of it.', 'die Skizze hält nichts von ihm fest.')}`);
        return;
      }
      await E.addEffect(foe, '§Bannzeichnung', {value: Math.max(points, num(E.effectValue(foe, '§Bannzeichnung')))});
      notes.push(`${label(foe)}: ${many(points, L('ban point', 'Bannpunkt'), L('ban points', 'Bannpunkte'))}. ${L('At Ini 0 it takes 1 pain damage for every influence level and every Hex it has fewer than that, and for every point of armour it has more.', 'In Ini 0 erleidet er 1 Schmerzschaden für jede Einflussstufe und jeden Hex, die ihm bis dahin fehlen, und für jeden Punkt Pw darüber.')}`);
    }
  });
  P('§Bannzeichnung', {
    async ini0({actor, notes}) {
      const points = num(E.effectValue(actor, '§Bannzeichnung'));
      if (points < 1 || !alive(actor)) return;
      const lv = levels(actor);
      const marks = LASTING.reduce((sum, type) => sum + num(lv[type]), 0);
      const dmg = Math.max(0, points - marks) + Math.max(0, points - num(actor.system?.hex)) + Math.max(0, num(actor.system?.armorValue) - points);
      if (dmg < 1) return;
      await api.damage(actor, dmg, {type: 'pain', ignoreArmor: true});
      notes.push(`${label(actor)} – ${name('Bannzeichnung')}: ${pain(dmg)}`);
    }
  });
  P('Kreaturengemälde', {
    actions: ({actor, combat}) => [
      ...(fight(combat) ? [] : [{id: 'canvas:add', label: `${L('paint the leaders you beat: enter the sum of their levels', 'die besiegten Anführer malen: trage die Summe ihrer Stufen ein')} (${canvas(actor)} / 3)`, cost: {}, input: {min: 1, max: 3}}]),
      ...(canvas(actor) > 0 ? [{id: 'canvas:focus', label: `${L('the painting focuses a test, yours or a companion\'s', 'das Gemälde fokussiert eine Probe, deine oder die eines Gefährten')} (${canvas(actor)})`, cost: {}, hint: L('at no cost; a Janus die: on the symbol the painting loses a point', 'ohne Kosten; ein Januswürfel: beim Symbol verliert das Gemälde einen Punkt')}] : [])
    ],
    async act({id, actor, value, notes}) {
      if (id === 'canvas:add') {
        await paint(actor, canvas(actor) + Math.max(1, num(value)));
        notes.push(`${name('Kreaturengemälde')}: ${canvas(actor)} / 3`);
      } else if (id === 'canvas:focus' && canvas(actor) > 0) {
        const fades = (await api.janusBonus(1)) > 0;
        if (fades) await paint(actor, canvas(actor) - 1);
        notes.push(`${name('Kreaturengemälde')}: ${L('the test is focused.', 'die Probe ist fokussiert.')} ${fades ? L('The painting fades a little', 'Das Gemälde verblasst ein wenig') : L('The painting holds', 'Das Gemälde hält')} (${canvas(actor)} / 3).`);
      }
    }
  });
  P('§Kreaturengemälde', {});
  P('Verbannung', {
    actions: ({combat}) => (fight(combat) ? {id: 'banish', label: L('ban the targeted mobs onto canvas', 'die markierten Bandengegner auf Leinwand bannen'), cost: {ap: 3}, roll: 'Fingerfertigkeit', needs: 'mob', hint: L('a mob costs its level + 1 in successes, one fewer for a ghostly body', 'ein Bandengegner kostet seine Stufe + 1 an Erfolgen, bei geisterhaftem Körper einen weniger')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'banish') return;
      let left = num(successes);
      let gone = 0;
      const done = [];
      for (const mob of (targets ?? []).filter((t) => isMob(t) && alive(t)).sort((a, b) => level(a) - level(b))) {
        const price = Math.max(1, level(mob)) + (ethereal(mob) ? 0 : 1);
        if (price > left) continue;
        if (!(await api.defeatMob(mob, {source: name('Verbannung'), attackerActor: actor}))) continue;
        left -= price;
        gone += Math.max(1, level(mob));
        done.push(label(mob));
      }
      notes.push(`${name('Verbannung')}: ${done.join(', ') || L('nobody', 'niemand')}`);
      if (gone >= 5 && api.hasPower(actor, 'Kreaturengemälde')) {
        await paint(actor, canvas(actor) + 1);
        notes.push(`${name('Kreaturengemälde')}: ${canvas(actor)} / 3`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Infanterist                                                         */
  /* ------------------------------------------------------------------ */

  const drill = (actor) => effectOf(actor, '§Grundausbildung')?.skill ?? 'Musketen';
  P('Grundausbildung', {
    rollBonus: ({actor, mode, skillName}) => ((mode === 'attack' || mode === 'parry') && skillName === drill(actor) ? 1 : 0),
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'drill', label: `${L('your basic training was with', 'deine Grundausbildung galt')} ${name(drill(actor) === 'Musketen' ? 'Schwerter' : 'Musketen')} (${L('now', 'jetzt')}: ${name(drill(actor))})`, cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'drill') return;
      await E.addEffect(actor, '§Grundausbildung', {skill: drill(actor) === 'Musketen' ? 'Schwerter' : 'Musketen', keep: true});
      notes.push(`${label(actor)} – ${name('Grundausbildung')}: +1 ${name(drill(actor))}`);
    }
  });
  P('§Grundausbildung', {});
  P('Feldbehandlung', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === 'Erste Hilfe' && game.combat?.started ? {id: 'Feldbehandlung', label: `${name('Feldbehandlung')}: ${L('the action costs 2 AP instead of 3', 'die Aktion kostet 2 statt 3 Ap')}`, cost: {ideen: 1}, max: 1, hint: L('1 AP comes back after the roll', '1 Ap kommt nach der Probe zurück')} : null),
    async rolled({actor, ctx, notes}) {
      if (!picked(ctx, 'Feldbehandlung') || !game.combat?.started) return;
      await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + 1});
      notes.push(`${label(actor)} – ${name('Feldbehandlung')}: +1 ${L('AP', 'Ap')}`);
    }
  });
  const cheer = ({actor, ctx, summary, attackerActor, targetActor}) => {
    const hero = A.isHunter(attackerActor) && attackerActor.uuid !== actor.uuid && ctx.kind === 'attack' && num(summary.attack) >= 5 ? attackerActor
      : (A.isHunter(targetActor) && targetActor.uuid !== actor.uuid && summary.defended && num(summary.defense) >= 5 ? targetActor : null);
    return hero && res(actor, 'ideen') > 0 ? [
      {id: 'cheer:ambition', label: `${name('Siegesruf')}: 2 ${word('ambition')}`, cost: {ideen: 1}, hint: label(hero)},
      {id: 'cheer:buffer', label: `${name('Siegesruf')}: 2 ${L('buffer LP', 'Puffer-Lep')}`, cost: {ideen: 1}, hint: label(hero)}
    ] : null;
  };
  P('Siegesruf', {
    allyReactions: cheer,
    async react({id, actor, ctx, summary, attackerActor, targetActor, notes}) {
      if (id !== 'cheer:ambition' && id !== 'cheer:buffer') return;
      const hero = A.isHunter(attackerActor) && attackerActor.uuid !== actor.uuid && ctx.kind === 'attack' && num(summary?.attack) >= 5 ? attackerActor : targetActor;
      if (!hero || !A.isHunter(hero)) return;
      notes.push(`${label(hero)}: +${id === 'cheer:ambition' ? `${await api.gainResource(hero, 'ambition', 2)} ${word('ambition')}` : `${await api.addBuffer(hero, 2)} ${L('buffer LP', 'Puffer-Lep')}`}`);
    }
  });
  P('Alle in Deckung!', {
    actions: ({actor, combat}) => (fight(combat) && !groupEffect('§Alle in Deckung') ? {id: 'cover', label: L('call everyone into cover', 'alle in Deckung rufen'), cost: {ap: 1, ideen: 1}, hint: L('this round every hunter has +2 on defensive reactions against ranged attacks (a box in the roll dialog)', 'in dieser Runde hat jeder Jäger +2 auf defensive Reaktionen gegen Fernkampfangriffe (ein Kästchen im Würfeldialog)')} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'cover' || groupEffect('§Alle in Deckung')) return;
      await E.addCombatEffect({name: '§Alle in Deckung', round: round(combat)});
      notes.push(`${label(actor)} – ${name('Alle in Deckung!')}: ${L('+2 on defending against ranged attacks this round.', '+2 auf die Abwehr von Fernkampfangriffen in dieser Runde.')}`);
    }
  });
  P('§Alle in Deckung', {
    options: ({mode}) => ((mode === 'parry' || mode === 'dodge') && groupEffect('§Alle in Deckung') ? {id: 'Deckung', label: `${name('Alle in Deckung!')}: ${L('against a ranged attack', 'gegen einen Fernkampfangriff')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => ((mode === 'parry' || mode === 'dodge') && num(chosen?.Deckung) && groupEffect('§Alle in Deckung') ? 2 : 0)
  });
  const missed = ({actor, ctx, summary, attackerActor}) => (A.isHunter(attackerActor) && ctx.kind === 'attack' && num(summary.attack) < 1 && res(actor, 'ideen') > 0
    ? {id: 'Waffendrill', label: name('Waffendrill'), cost: {ideen: 1}, hint: L('the failed attack hits with 1 success', 'der gescheiterte Angriff trifft mit 1 Erfolg')} : null);
  P('Waffendrill', {
    attackerReactions: missed,
    allyReactions: missed,
    async react({id, reresolve}) {
      if (id === 'Waffendrill') await reresolve({successes: 1, spent: ['Waffendrill'], note: `${name('Waffendrill')}: ${L('1 success after all.', 'doch noch 1 Erfolg.')}`});
    }
  });
  P('Verwundeter Kamerad', {rollBonus: ({mode}) => (['attack', 'parry', 'dodge'].includes(mode) ? Math.min(5, hunters().filter(below0).length) : 0)});
  P('Für Fürst und Heimat', {
    async rolled({actor, ctx, notes}) {
      if (!['attack', 'defense'].includes(ctx.kind) || num(ctx.esprit) < 3) return;
      await offer(actor, 1, ['ideen', 'coups'], 'Für Fürst und Heimat');
      notes.push(`${label(actor)} – ${name('Für Fürst und Heimat')}: ${L('three esprit stars – 1 Idea or 1 Coup (action panel); the stars are not used up.', 'drei Espritsterne – 1 Idee oder 1 Coup (Aktionsleiste); die Sterne sind nicht verbraucht.')}`);
    }
  });
  P('Letzte Anstrengung', {
    actions: ({combat}) => (fight(combat) ? {id: 'last', label: L('you, or the targeted hunter, fight as if below 0 LP', 'du oder der markierte Jäger kämpft, als lägen die Lep unter 0'), cost: {ap: 1}, hint: L('until Ini 0; it only matters for powers that wake below 0', 'bis Ini 0; es zählt nur für Kräfte, die unter 0 erwachen')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'last') return;
      const who = (targets ?? []).find((t) => A.isHunter(t) && !E.hasEffect(t, '§Wie im Minusbereich')) ?? actor;
      await E.addEffect(who, '§Wie im Minusbereich', {});
      notes.push(`${label(who)} ${L('counts as below 0 LP until Ini 0.', 'gilt bis Ini 0 als im Minusbereich.')}`);
    }
  });
  P('§Wie im Minusbereich', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Wie im Minusbereich');
    }
  });
  for (const soldier of ['Soldatenhandwerk', 'Feldmanöver', 'Deckungsfeuer']) P(soldier, {});

  /* ------------------------------------------------------------------ */
  /*  Studiosus                                                           */
  /* ------------------------------------------------------------------ */

  P('Akademisches Studium', {
    actions: ({actor, combat}) => {
      const need = num(E.effectValue(actor, '§Studiert')) + 1;
      return fight(combat) && !api.isUsed(actor, 'Akademisches Studium', 'round') && num(actor.system?.encounter?.ap?.remaining) >= need
        ? {id: 'study', label: `Ini 0: ${L('study what you saw', 'studieren, was du gesehen hast')}`, cost: {}, roll: 'Akademisches Wissen', hint: L(`needs ${need} AP left over (they are not spent); an Idea per success, shared out evenly, you first`, `braucht ${need} übrige Ap (sie werden nicht ausgegeben); eine Idee pro Erfolg, gleichmäßig verteilt, du zuerst`)} : null;
    },
    async act({id, actor, successes, notes}) {
      if (id !== 'study') return;
      await api.once(actor, 'Akademisches Studium', 'round');
      await E.addEffect(actor, '§Studiert', {value: num(E.effectValue(actor, '§Studiert')) + 1});
      const dealt = await deal([actor, ...others(actor)], num(successes), (who) => api.gainResource(who, 'ideen', 1));
      notes.push(`${name('Akademisches Studium')}: ${word('ideen')} – ${dealt || L('nobody', 'niemand')}`);
    }
  });
  P('§Studiert', {});
  P('Herzstich', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.name === 'Fechtwaffen' && num(summary.attack) >= 5 && isLeader(targetActor) && res(actor, 'coups') > 0 && !E.hasEffect(targetActor, '§Herzstich')
      ? {id: 'Herzstich', label: name('Herzstich'), cost: {coups: 1}, hint: L('a penalty level it cannot shed in this fight; once for each enemy', 'eine Malusstufe, die er in diesem Kampf nicht abbauen kann; einmal je Gegner')} : null),
    async react({id, targetActor, notes}) {
      if (id !== 'Herzstich' || !targetActor || E.hasEffect(targetActor, '§Herzstich')) return;
      const before = num(levels(targetActor).penaltyLevel);
      const after = num(await api.addInfluence(targetActor, 'penaltyLevel', 1));
      if (after <= before) {
        notes.push(`${label(targetActor)}: ${L('immune.', 'immun.')}`);
        return;
      }
      await E.addEffect(targetActor, '§Herzstich', {});
      notes.push(`${label(targetActor)} – ${name('Herzstich')}: ${influence('penaltyLevel')} ${after}, ${L('and one of them stays.', 'und eine davon bleibt.')}`);
    }
  });
  const pierced = async ({actor}) => {
    if (alive(actor) && num(levels(actor).penaltyLevel) < 1 && !A.readTarget(actor).immunities.includes('penaltyLevel')) await A.setInfluence(actor, 'penaltyLevel', 1);
  };
  P('§Herzstich', {ini0: pierced, roundStart: pierced});
  chosenSkill('Horizont erweitern', '§Horizont erweitert', {
    when: () => !!game.combat?.started,
    bonus: (actor, e) => (e ? Math.min(5, 1 + Math.max(0, round() - num(e.since))) : 1),
    hint: () => L('a free reaction, once a fight: +1 on this skill, growing by 1 every round up to +5', 'eine freie Reaktion, einmal pro Kampf: +1 auf diese Fertigkeit, jede Runde um 1 wachsend bis +5')
  });

  /* ------------------------------------------------------------------ */
  /*  Wanderhändler, Postreiter                                           */
  /* ------------------------------------------------------------------ */

  P('Geleitschutz', {
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'escort', label: `${L('hire an escort: enter the downtime actions of the journey', 'Geleitschutz anheuern: trage die Freizeitaktionen der Reise ein')} (${F.count(actor, 'Geleitschutz')} / ${rating(actor, 'Redekunst')})`, cost: {}, input: {min: 1, max: 5}, hint: L('a level-1 mob friend for each, up to your rating in Redekunst; they stay, and each raises your upkeep by 5', 'ein Bandenfreund der Stufe 1 für jede, bis zu deinem Fw in Redekunst; sie bleiben, und jeder erhöht deinen Unterhalt um 5')}),
    async act({id, actor, value, notes}) {
      if (id !== 'escort') return;
      const come = await F.add(actor, {source: 'Geleitschutz', name: 'Söldner', level: 1, count: Math.max(1, num(value)), max: rating(actor, 'Redekunst')});
      notes.push(`${label(actor)} – ${name('Geleitschutz')}: +${num(come)} (${F.count(actor, 'Geleitschutz')} / ${rating(actor, 'Redekunst')})`);
    }
  });
  const route = () => groupEffect('§Ortskenntnisse');
  const combatantOf = (actor) => game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid) ?? null;
  P('Ortskenntnisse', {
    actions: ({actor, combat}) => (fight(combat) && round(combat) > 1 && !api.isUsed(actor, 'Ortskenntnisse', 'combat') && !route()
      ? {id: 'route', label: L('you know the ground: everyone acts first', 'du kennst das Gelände: alle handeln zuerst'), cost: {}, hint: L('a free reaction, once a fight, not in round 1: this round every hunter has +10 initiative and +1 on attacks – or gives that up for 2 Coups or 2 Ideas', 'eine freie Reaktion, einmal pro Kampf, nicht in Runde 1: in dieser Runde hat jeder Jäger +10 Ini und +1 auf Angriffe – oder verzichtet darauf für 2 Coups oder 2 Ideen')} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'route' || route() || !(await api.once(actor, 'Ortskenntnisse', 'combat'))) return;
      const base = {};
      for (const h of hunters()) {
        const c = combatantOf(h);
        if (!c || !Number.isFinite(Number(c.initiative))) continue;
        base[h.id] = Number(c.initiative);
        await game.combat.setInitiative(c.id, Number(c.initiative) + 10);
      }
      await E.addCombatEffect({name: '§Ortskenntnisse', at: round(combat), base, declined: []});
      notes.push(`${name('Ortskenntnisse')}: ${L('this round every hunter has +10 initiative and +1 on attacks.', 'in dieser Runde hat jeder Jäger +10 Ini und +1 auf Angriffe.')}`);
    }
  });
  P('§Ortskenntnisse', {
    rollBonus: ({actor, mode}) => (mode === 'attack' && route() && !(route().declined ?? []).includes(actor.id) ? 1 : 0),
    actions: ({actor, combat}) => (fight(combat) && route() && !(route().declined ?? []).includes(actor.id)
      ? ['coups', 'ideen'].map((key) => ({id: `stay:${key}`, label: `${L('give up the head start', 'auf den Vorsprung verzichten')}: +2 ${word(key)}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const key = String(id).match(/^stay:(coups|ideen)$/)?.[1];
      if (!key || !route() || (route().declined ?? []).includes(actor.id)) return;
      const c = combatantOf(actor);
      if (c && route().base?.[actor.id] !== undefined) await game.combat.setInitiative(c.id, Number(route().base[actor.id]));
      await setGroupEffect('§Ortskenntnisse', (e) => ({...e, declined: [...(e.declined ?? []), actor.id]}));
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 2)} ${word(key)}`);
    },
    async roundStart({actor, combat}) {
      if (!leadHunter(actor) || !route() || num(route().at) === round(combat)) return;
      for (const h of hunters()) {
        const c = combatantOf(h);
        if (c && route().base?.[h.id] !== undefined && !(route().declined ?? []).includes(h.id)) await game.combat.setInitiative(c.id, Number(route().base[h.id]));
      }
      await dropGroup('§Ortskenntnisse');
    }
  });
  P('Bestechungsgeld', {
    actions: ({combat}) => (fight(combat) ? [false, true].map((human) => ({id: `bribe:${human ? 'human' : 'other'}`, label: human ? L('bribe the targeted mobs – they are human', 'die markierten Bandengegner bestechen – es sind Menschen') : L('bribe the targeted mobs', 'die markierten Bandengegner bestechen'), cost: {ap: 3}, roll: 'Redekunst', needs: 'mob',
      hint: human ? L('a mob costs its level in successes', 'ein Bandengegner kostet seine Stufe an Erfolgen') : L('a mob costs its level + 1 in successes', 'ein Bandengegner kostet seine Stufe + 1 an Erfolgen')})) : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'bribe:human' && id !== 'bribe:other') return;
      let left = num(successes);
      const done = [];
      for (const mob of (targets ?? []).filter((t) => isMob(t) && alive(t)).sort((a, b) => level(a) - level(b))) {
        const price = Math.max(1, level(mob)) + (id === 'bribe:human' ? 0 : 1);
        if (price > left || !(await api.defeatMob(mob, {source: name('Bestechungsgeld'), attackerActor: actor}))) continue;
        left -= price;
        done.push(label(mob));
      }
      notes.push(`${name('Bestechungsgeld')}: ${done.join(', ') || L('nobody takes the money', 'niemand nimmt das Geld')}`);
    }
  });

  const rider = (actor) => api.hasPower(actor, 'Augen zu und durch') || api.hasPower(actor, 'Aufstöbern');
  P('Unaufhaltsam', {
    actions: ({actor, combat}) => (fight(combat) && rider(actor) && num(levels(actor).impediment) > 0
      ? {id: 'push', label: `Ini 0: ${L('pay LP to shake off paralysis (enter how many levels)', 'Lep zahlen, um Lähmung abzuschütteln (Anzahl Stufen eintragen)')}`, cost: {}, input: {min: 1, max: num(levels(actor).impediment)}, hint: L('1 LP or buffer LP for each level; this is no reduction roll', '1 Lep oder Puffer-Lep je Stufe; das ist keine Reduzierungsprobe')} : null),
    async act({id, actor, value, notes}) {
      const n = Math.min(num(levels(actor).impediment), Math.max(1, num(value)));
      if (id !== 'push' || n < 1) return;
      await bleed(actor, n);
      await A.setInfluence(actor, 'impediment', num(levels(actor).impediment) - n);
      notes.push(`${label(actor)} – ${name('Unaufhaltsam')}: −${n} ${L('LP', 'Lep')}, ${influence('impediment')} ${num(levels(actor).impediment)}`);
    }
  });
  P('Augen zu und durch', {
    actions: ({combat}) => (fight(combat) ? {id: 'through', label: `Ini 0: ${L('2 LP to break away from one enemy bound to you', '2 Lep, um dich von einem an dich gebundenen Gegner zu lösen')}`, cost: {}, hint: L('as often as you can pay; the targeted one, or else the first', 'so oft du zahlen kannst; den markierten, sonst den ersten')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'through') return;
      const mine = api.bonds?.of(actor) ?? [];
      const foe = mine.find((f) => (targets ?? []).some((t) => t.uuid === f.uuid)) ?? mine[0] ?? null;
      await bleed(actor, 2);
      if (foe) await api.bonds.unbind(foe, actor);
      notes.push(`${label(actor)} – ${name('Augen zu und durch')}: −2 ${L('LP – free of', 'Lep – gelöst von')} ${foe ? label(foe) : L('one enemy', 'einem Gegner')}.`);
    }
  });
  P('Aufstöbern', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'trace', label: L('you spent a downtime action asking around', 'du hast eine Freizeitaktion für eine Massenbefragung aufgewendet'), cost: {}, hint: L('3 Ideas and 3 Coups, up to 3 above your base', '3 Ideen und 3 Coups, bis zu 3 über deinem Basiswert')}),
    async act({id, actor, notes}) {
      if (id !== 'trace') return;
      const got = [];
      for (const key of ['ideen', 'coups']) {
        const to = Math.min(baseOf(actor, key) + 3, res(actor, key) + 3);
        got.push(`+${Math.max(0, to - res(actor, key))} ${word(key)}`);
        if (to > res(actor, key)) await actor.update({[`system.resources.${key}`]: to});
      }
      notes.push(`${label(actor)} – ${name('Aufstöbern')}: ${got.join(', ')}`);
    },
    async combatStart({actor, notes}) {
      const more = Math.max(0, res(actor, 'ideen') - baseOf(actor, 'ideen')) + Math.max(0, res(actor, 'coups') - baseOf(actor, 'coups'));
      const c = combatantOf(actor);
      if (more < 1 || !c) return;
      if (!Number.isFinite(Number(c.initiative))) {
        notes.push(`${label(actor)} – ${name('Aufstöbern')}: ${L(`raise your initiative by ${more} for this fight.`, `erhöhe deine Ini für diesen Kampf um ${more}.`)}`);
        return;
      }
      await game.combat.setInitiative(c.id, Number(c.initiative) + more);
      notes.push(`${label(actor)} – ${name('Aufstöbern')}: Ini +${more}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Mechanikus, Wildschütz                                              */
  /* ------------------------------------------------------------------ */

  const KP_USERS = ['Mechanikum', 'Unikate produzieren', 'Praktische Helfer', 'Schredderwaffen', 'Effizientes Arbeiten', 'Äthergeräte', 'Kombinationswaffen produzieren'];
  const usesKp = (actor) => KP_USERS.some((p) => api.hasPower(actor, p));
  const kp = async (actor, n, notes, source) => (typeof G.gainKp === 'function' ? G.gainKp(actor, n, notes, source) : api.gainResource(actor, 'kp', n));
  P('Verwertbare Teile', {
    async combatStart({actor}) {
      if (!groupEffect('§Verwertbare Teile')) await E.addCombatEffect({name: '§Verwertbare Teile', by: actor.id});
    }
  });
  P('§Verwertbare Teile', {
    actions: ({actor, combat}) => (fight(combat) && groupEffect('§Verwertbare Teile') && !api.isUsed(actor, 'Verwertbare Teile', 'combat')
      ? {id: 'scrap', label: L('look for parts worth taking', 'nach verwertbaren Teilen suchen'), cost: {ap: 3}, roll: ['Recherche', 'Akademisches Wissen'], hint: L('once a fight: 1 CP per success – yours if you can use CP, otherwise the engineer\'s', 'einmal pro Kampf: 1 Kp pro Erfolg – für dich, wenn du Kp nutzen kannst, sonst für den Mechanikus')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'scrap') return;
      await api.once(actor, 'Verwertbare Teile', 'combat');
      const owner = hunters().find((h) => h.id === groupEffect('§Verwertbare Teile')?.by) ?? actor;
      const who = usesKp(actor) ? actor : owner;
      if (num(successes) < 1) {
        notes.push(`${label(actor)}: ${L('nothing of use.', 'nichts Brauchbares.')}`);
        return;
      }
      await kp(who, num(successes), notes, name('Verwertbare Teile'));
      if (typeof G.gainKp !== 'function' || who.uuid !== actor.uuid) notes.push(`${label(actor)} – ${name('Verwertbare Teile')}: ${L('the parts go to', 'die Teile gehen an')} ${label(who)}`);
    }
  });
  P('Diagnose-Einheit', {
    actions: ({combat}) => (fight(combat) ? {id: 'diagnose', label: L('help someone shed an influence', 'jemandem beim Abbau eines Einflusses helfen'), cost: {ap: 1, kp: 1}, hint: L('instead of the usual 2 AP; make the roll as usual', 'statt der üblichen 2 Ap; würfle die Probe wie üblich')} : null),
    act({id, actor, notes}) {
      if (id === 'diagnose') notes.push(`${label(actor)}: ${L('the help action is paid – roll it now.', 'die Hilfeleistung ist bezahlt – würfle sie jetzt.')}`);
    }
  });
  P('Magnetbola', {
    actions: ({combat}) => (fight(combat) ? {id: 'bola', label: L('pull the targeted enemy to you', 'den markierten Gegner an dich ziehen'), cost: {ap: 1}, needs: 'npc', hint: L('1 CP for a mob, its level in CP for a leader; it cannot leave you while the bola is on, whatever it is', '1 Kp für einen Bandengegner, seine Stufe in Kp für einen Anführer; solange die Bola aktiv ist, kann er sich nicht lösen, was immer er ist')} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (id !== 'bola' || !foe) return;
      const price = isLeader(foe) ? Math.max(1, level(foe)) : 1;
      if (res(actor, 'kp') < price) {
        notes.push(`${label(actor)}: ${L(`needs ${price} CP.`, `braucht ${price} Kp.`)}`);
        return;
      }
      await actor.update({'system.resources.kp': res(actor, 'kp') - price});
      await api.bonds?.bind(foe, actor, {force: true});
      notes.push(`${label(foe)} ${L('is bound to', 'ist gebunden an')} ${label(actor)} (${price} ${word('kp')}).`);
    }
  });
  P('Blutgespeister Schild', {
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged || ![2, 3].includes(num(ctx.apCost)) || num(result?.target?.lepLost) < 1 || !first('bloodshield')) return;
      notes.push(`${name('Blutgespeister Schild')}: +${await api.addBuffer(actor, 2)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Mechanischer Verteidiger', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && !summary.opposed && summary.damageType === 'normal' && num(summary.total) > 0
      ? {id: 'Mechanischer Verteidiger', label: `${name('Mechanischer Verteidiger')}: −3 ${L('damage', 'Schaden')}`, cost: {}, hint: L('one of your apparatus takes the blow and is out of use until your next downtime action', 'einer deiner Apparate fängt den Schlag ab und fällt bis zu deiner nächsten Freizeitaktion aus')} : null),
    async react({id, actor, reresolve}) {
      if (id === 'Mechanischer Verteidiger') await reresolve({mods: {bonusDamage: -3}, spent: ['Mechanischer Verteidiger'], note: `${name('Mechanischer Verteidiger')}: −3 ${L('damage', 'Schaden')} – ${label(actor)} ${L('names the apparatus that is broken now.', 'nennt den Apparat, der nun beschädigt ist.')}`});
    }
  });
  P('Praktische Werkzeuge', {});

  P('Schmutzige Kugeln', {
    options: ({mode, skillName}) => (mode === 'attack' && ['Musketen', 'Pistolen'].includes(skillName) ? {id: 'Schmutzige Kugeln', label: `${name('Schmutzige Kugeln')}: ${L('a poisoned ball', 'eine vergiftete Kugel')}`, cost: {ap: 1}, max: 1, hint: L('−2 base damage; after a hit that costs LP, the buttons of your poisons are offered. The dose is used up even when the shot does nothing', '−2 Grundschaden; nach einem Treffer mit Lep-Verlust werden die Knöpfe deiner Gifte angeboten. Die Dosis ist verbraucht, auch wenn der Schuss nichts bewirkt')} : null),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Schmutzige Kugeln')) return;
      opts.bonusDamage = num(opts.bonusDamage) - 2;
      notes.push(`${name('Schmutzige Kugeln')}: −2 ${L('base damage', 'Grundschaden')}`);
    }
  });
  P('Jagdtrieb', {
    async enemyDefeated({actor, targetActor, notes}) {
      if (!isMob(targetActor)) return;
      const drops = await api.bloodDice(1);
      if (drops < Math.max(1, level(targetActor))) return;
      await offer(actor, 1, ['coups', 'ideen'], 'Jagdtrieb', 3);
      notes.push(`${label(actor)} – ${name('Jagdtrieb')}: ${L('1 Coup or 1 Idea (action panel).', '1 Coup oder 1 Idee (Aktionsleiste).')}`);
    }
  });
  P('Auf der Pirsch', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Auf der Pirsch', 'combat') && !E.hasEffect(actor, '§Auf der Pirsch') && (api.bonds?.isFree(actor) ?? true)
      ? {id: 'stalk', label: L('start of the round: go stalking', 'Rundenbeginn: auf die Pirsch gehen'), cost: {}, hint: L('standing free, once a fight: nobody can attack you this round, and you have one ranged attack – every extra AP you put into it adds 2 base damage (a box in the roll dialog)', 'freistehend, einmal pro Kampf: in dieser Runde kann dich niemand angreifen, und du hast einen Fernkampfangriff – jeder zusätzliche Ap darin gibt +2 Grundschaden (ein Kästchen im Würfeldialog)')} : null),
    async act({id, actor, notes}) {
      if (id !== 'stalk' || !(await api.once(actor, 'Auf der Pirsch', 'combat'))) return;
      await E.addEffect(actor, '§Auf der Pirsch', {});
      notes.push(`${label(actor)} ${L('is out of sight until the end of the round.', 'ist bis zum Ende der Runde außer Sicht.')}`);
    }
  });
  P('§Auf der Pirsch', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName) ? {id: 'Pirsch', label: `${name('Auf der Pirsch')}: ${L('take your time', 'dir Zeit lassen')}`, cost: {ap: 1}, max: Math.max(1, num(actor.system?.encounter?.ap?.remaining)), hint: L('+2 base damage for each AP', '+2 Grundschaden je Ap')} : null),
    preDamage({side, actor, ctx, attack, opts, notes}) {
      if (side === 'target' && ctx.kind === 'attack') {
        attack.successes = 0;
        attack.effects = [];
        notes.push(`${name('Auf der Pirsch')}: ${label(actor)} ${L('cannot be attacked this round.', 'kann in dieser Runde nicht angegriffen werden.')}`);
      } else if (side === 'attacker' && num(ctx?.dialog?.options?.Pirsch) > 0) {
        opts.bonusDamage = num(opts.bonusDamage) + 2 * num(ctx.dialog.options.Pirsch);
        notes.push(`${name('Auf der Pirsch')}: +${2 * num(ctx.dialog.options.Pirsch)} ${L('base damage', 'Grundschaden')}`);
      }
    },
    async ini0({actor, notes}) {
      await E.removeEffect(actor, '§Auf der Pirsch');
      notes.push(`${label(actor)} ${L('is back in the fight.', 'ist zurück im Kampf.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Synodalagent, Reichsritter, the Teutonic Order                      */
  /* ------------------------------------------------------------------ */

  const marked = () => api.combatants().npcs.filter((n) => alive(n) && E.hasEffect(n, '§Vergeltung Gottes'));
  P('Vergeltung Gottes', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'segnungen') > 0 ? {id: 'retribution', label: L('mark the targeted enemy for God\'s retribution', 'den markierten Gegner der Vergeltung Gottes preisgeben'), cost: {ap: 2}, needs: 'npc', hint: L('costs its level in Blessings (at least 1). From then on it takes a blood die of pain damage whenever a hunter spends a Blessing', 'kostet seine Stufe in Segnungen (mindestens 1). Fortan erleidet er einen Blutwürfel Schmerzschaden, wann immer ein Jäger eine Segnung ausgibt')} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t) && !E.hasEffect(t, '§Vergeltung Gottes'));
      if (id !== 'retribution' || !foe) return;
      const price = isLeader(foe) ? Math.max(1, level(foe)) : 1;
      if (res(actor, 'segnungen') < price) {
        notes.push(`${label(actor)}: ${L(`needs ${price} Blessings.`, `braucht ${price} Segnungen.`)}`);
        return;
      }
      // the mark goes on first, so that the price itself does not set it off
      G.retributionPause = true;
      await actor.update({'system.resources.segnungen': res(actor, 'segnungen') - price});
      G.retributionPause = false;
      await E.addEffect(foe, '§Vergeltung Gottes', {});
      notes.push(`${label(foe)} ${L('is marked', 'ist gezeichnet')} (${price} ${word('segnungen')}).`);
    }
  });
  P('§Vergeltung Gottes', {});
  /** called by the watcher of the Süditalien pack whenever a hunter's Blessings go down in a fight */
  G.blessingSpent = async (hunter, n) => {
    if (G.retributionPause || !game.combat?.started) return;
    const lines = [];
    for (const foe of marked()) {
      for (let i = 0; i < n && alive(foe); i++) {
        const mark = effectOf(foe, '§Vergeltung Gottes') ?? {};
        const drops = await api.bloodDice(1);
        if (drops >= 3 && !mark.armour && num(foe.system?.armorValue) > 0) {
          await foe.update({'system.armorValue': num(foe.system.armorValue) - 1});
          await E.addEffect(foe, '§Vergeltung Gottes', {...mark, armour: true, restore: {path: 'system.armorValue', delta: num(mark.restore?.delta) + 1}});
          lines.push(`${label(foe)}: ${L('a 3 – instead of the damage its armour drops by 1 for good.', 'eine 3 – statt des Schadens sinkt sein Pw dauerhaft um 1.')}`);
        } else if (drops < 1 && !mark.holy) {
          await E.addEffect(foe, '§Vergeltung Gottes', {...mark, holy: true, lent: true, text: 'heiliger Schaden'});
          lines.push(`${label(foe)}: ${L('the blank face – it is vulnerable to holy damage now.', 'die leere Seite – er ist nun anfällig gegen heiligen Schaden.')}`);
        } else if (drops > 0) {
          await api.damage(foe, drops, {type: 'pain', ignoreArmor: true});
          lines.push(`${label(foe)}: ${pain(drops)}`);
        }
      }
    }
    if (lines.length) await api.note(lines.map((l) => `<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(`${name('Vergeltung Gottes')} – ${l}`)}</div>`).join(''));
  };

  P('Rittergut', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'estate:gold', label: L('send for money from your estate', 'Geld von deinem Rittergut anfordern'), cost: {}, hint: L('1 downtime action', '1 Freizeitaktion')},
      {id: 'estate:men', label: `${L('send for retainers', 'Begleiter anfordern')} (${F.count(actor, 'Rittergut')} / ${rating(actor, 'Redekunst') + 2})`, cost: {}, hint: L('1 downtime action: a level-1 mob friend for each point of Redekunst', '1 Freizeitaktion: ein Bandenfreund der Stufe 1 je Punkt Redekunst')},
      {id: 'estate:news', label: L('send for news', 'Nachrichten anfordern'), cost: {}, hint: L('1 downtime action; the GM says what you learn', '1 Freizeitaktion; die HeXXenmeisterin sagt, was du erfährst')}
    ]),
    async act({id, actor, notes}) {
      if (id === 'estate:gold') notes.push(`${label(actor)} – ${name('Rittergut')}: ${Math.max(50, 50 * rating(actor, 'Akademisches Wissen'))} ${L('Gulden – add them to the sheet.', 'Gulden – trage sie auf dem Bogen ein.')}`);
      else if (id === 'estate:men') {
        const come = await F.add(actor, {source: 'Rittergut', name: 'Gefolge', level: 1, count: rating(actor, 'Redekunst'), max: rating(actor, 'Redekunst') + 2});
        notes.push(`${label(actor)} – ${name('Rittergut')}: +${num(come)} (${F.count(actor, 'Rittergut')} / ${rating(actor, 'Redekunst') + 2})`);
      } else if (id === 'estate:news') notes.push(`${label(actor)} – ${name('Rittergut')}: ${L('news from home – the GM tells them.', 'Nachrichten aus der Heimat – die HeXXenmeisterin erzählt sie.')}`);
    }
  });
  P('Anführer an der Spitze', {
    actions: ({actor, combat}) => (fight(combat) && num(actor.system?.power?.value) >= 2 ? ['ideen', 'coups'].map((key) => ({
      id: `front:${key}`, label: `${L('give buffer LP for the targeted hunter', 'Puffer-Lep für den markierten Jäger geben')}: ${word(key)}`, cost: {ap: 1}, input: {min: 1, max: Math.floor(num(actor.system?.power?.value) / 2)}, needs: 'hunter', hint: L('2 buffer LP for each point', '2 Puffer-Lep je Punkt')})) : null),
    async act({id, actor, value, targets, notes}) {
      const key = String(id).match(/^front:(ideen|coups)$/)?.[1];
      const friend = (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
      if (!key || !friend) return;
      const n = Math.min(Math.floor(num(actor.system?.power?.value) / 2), Math.max(1, num(value)), Math.max(0, baseOf(friend, key) - res(friend, key)));
      if (n < 1) {
        notes.push(`${label(friend)}: ${word(key)} ${L('cannot rise any further.', 'kann nicht weiter steigen.')}`);
        return;
      }
      await actor.update({'system.power.value': num(actor.system.power.value) - 2 * n});
      notes.push(`${label(actor)}: −${2 * n} ${L('buffer LP', 'Puffer-Lep')}; ${label(friend)} +${await api.gainResource(friend, key, n)} ${word(key)}`);
    }
  });
  P('Schutz durch Gefolge', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && !summary.opposed && num(summary.lepLost) + num(summary.bufferLost) > 0 && F.active(actor) > 0
      ? {id: 'Schutz durch Gefolge', label: name('Schutz durch Gefolge'), cost: {}, hint: L('a HeXXen die for every LP this hit costs you; each esprit star lets one mob friend die for you: 3 less damage', 'ein HeXXenwürfel für jeden Lep, den dich dieser Treffer kostet; jeder Espritstern lässt einen Bandenfreund für dich sterben: 3 Schaden weniger')} : null),
    async react({id, actor, summary, reresolve, notes}) {
      if (id !== 'Schutz durch Gefolge') return;
      const suffered = num(summary?.lepLost) + num(summary?.bufferLost);
      let starsRolled = 0;
      for (let i = 0; i < suffered; i++) if ((await api.hexxenDie()) === 'esprit') starsRolled += 1;
      let need = Math.min(starsRolled, Math.ceil(suffered / 3), F.active(actor));
      let died = 0;
      for (const g of F.groups(actor)) {
        if (need < 1) break;
        const n = await F.lose(actor, g.id, Math.min(need, F.ready(g)));
        died += num(n);
        need -= num(n);
      }
      if (died < 1) {
        notes.push(`${name('Schutz durch Gefolge')}: ${L(`${many(starsRolled, 'esprit star', 'esprit stars')} – nobody steps in.`, `${many(starsRolled, 'Espritstern', 'Espritsterne')} – niemand springt ein.`)}`);
        return;
      }
      await reresolve({mods: {bonusDamage: -3 * died}, spent: ['Schutz durch Gefolge'], note: `${name('Schutz durch Gefolge')}: ${L(`${many(died, 'retainer dies', 'retainers die')} for ${label(actor)} – ${3 * died} less damage.`, `${many(died, 'Gefolgsmann stirbt', 'Gefolgsleute sterben')} für ${label(actor)} – ${3 * died} Schaden weniger.`)}`});
    }
  });

  P('Ordenskameradschaft', {
    allyReactions: ({actor, summary, targetActor}) => (A.isHunter(targetActor) && targetActor.uuid !== actor.uuid && summary.hit && num(summary.lepLost) + num(summary.bufferLost) > 0 && res(actor, 'segnungen') > 0 && !E.hasEffect(targetActor, '§Wie im Minusbereich')
      ? {id: 'Ordenskameradschaft', label: name('Ordenskameradschaft'), cost: {segnungen: 1}, hint: L('until Ini 0 the wounded hunter may act as if below 0 LP', 'bis Ini 0 darf der verwundete Jäger handeln, als lägen seine Lep unter 0')} : null),
    async react({id, targetActor, notes}) {
      if (id !== 'Ordenskameradschaft' || !targetActor) return;
      await E.addEffect(targetActor, '§Wie im Minusbereich', {});
      notes.push(`${label(targetActor)} ${L('counts as below 0 LP until Ini 0.', 'gilt bis Ini 0 als im Minusbereich.')}`);
    }
  });
  P('Ordensgebete', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Ordensgebete', 'round') ? {id: 'prayers', label: L('2 buffer LP for every hunter', '2 Puffer-Lep für jeden Jäger'), cost: {ap: 2, segnungen: 1}, hint: L('once a round', 'einmal pro Runde')} : null),
    async act({id, actor, notes}) {
      if (id !== 'prayers') return;
      await api.once(actor, 'Ordensgebete', 'round');
      const got = [];
      for (const h of hunters()) got.push(`${label(h)} +${await api.addBuffer(h, 2)}`);
      notes.push(`${name('Ordensgebete')}: ${L('buffer LP', 'Puffer-Lep')} – ${got.join(', ')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gelehrter des Wächterbunds, Ränkeschmied                            */
  /* ------------------------------------------------------------------ */

  chosenSkill('Belesen', '§Belesen', {
    when: () => true,
    bonus: (actor) => Math.min(3, rating(actor, 'Akademisches Wissen')),
    hint: () => L('you read up on it with your last downtime action: your rating in Akademisches Wissen as a bonus, +3 at most, until your next one', 'du hast dich mit deiner letzten Freizeitaktion eingelesen: dein Fw in Akademisches Wissen als Bonus, höchstens +3, bis zur nächsten'),
    keep: true
  });
  P('§Belesen', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'reread', label: L('a new downtime action: choose another skill', 'eine neue Freizeitaktion: eine andere Fertigkeit wählen'), cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'reread') return;
      await E.removeEffect(actor, '§Belesen');
      notes.push(`${label(actor)} – ${name('Belesen')}: ${L('tick the box on the first roll of the skill you read up on.', 'setze das Kästchen bei der ersten Probe auf die Fertigkeit, in die du dich eingelesen hast.')}`);
    }
  });

  stars('Lügen', ['Redekunst'], 'ambition');
  const pool = (actor, skill) => {
    const own = [...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skill?.name);
    const attribute = String(own?.system?.attribute ?? skill?.system?.attribute ?? '').toUpperCase();
    return num(actor?.system?.attributes?.[attribute]?.value) + num(own?.system?.value);
  };
  P('Adaption', {
    options: ({actor, skill}) => {
      const best = Math.max(0, ...others(actor).concat(game.combat?.started ? [] : game.actors.filter((a) => A.isHunter(a) && a.hasPlayerOwner && a.uuid !== actor.uuid)).map((h) => pool(h, skill)));
      return skill && best > pool(actor, skill) ? {id: 'Adaption', label: `${name('Adaption')}: ${L('roll with the best pool in the group', 'mit dem besten Würfelvorrat der Gruppe würfeln')}`, cost: {ideen: 1}, max: 1, hint: `+${Math.min(5, best - pool(actor, skill))}`} : null;
    },
    rollBonus: ({actor, skill, chosen}) => {
      if (!num(chosen?.Adaption) || !skill) return 0;
      const best = Math.max(0, ...others(actor).concat(game.combat?.started ? [] : game.actors.filter((a) => A.isHunter(a) && a.hasPlayerOwner && a.uuid !== actor.uuid)).map((h) => pool(h, skill)));
      return Math.max(0, best - pool(actor, skill));
    }
  });
  P('Kontakte und Gefallen', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'contact:men', label: `${L('a contact finds you helpers', 'ein Kontakt besorgt dir Helfer')} (${F.count(actor, 'Kontakte und Gefallen')})`, cost: {}, roll: 'Redekunst', hint: L('1 downtime action: a level-1 mob friend per success. The GM may set +3 in a big city, −3 in the wilds', '1 Freizeitaktion: ein Bandenfreund der Stufe 1 pro Erfolg. Die HeXXenmeisterin kann +3 in einer Großstadt, −3 in der Wildnis ansetzen')},
      {id: 'contact:gold', label: L('a contact pays what he owes', 'ein Kontakt zahlt, was er schuldet'), cost: {}, roll: 'Redekunst', hint: L('1 downtime action: 25 Gulden per success', '1 Freizeitaktion: 25 Gulden pro Erfolg')},
      {id: 'contact:word', label: L('a contact asks around for you', 'ein Kontakt hört sich für dich um'), cost: {}, roll: 'Redekunst', hint: L('1 downtime action: each success is a success on a fitting table for asking around', '1 Freizeitaktion: jeder Erfolg ist ein Erfolg auf einer passenden Massenbefragungstabelle')}
    ]),
    async act({id, actor, successes, notes}) {
      const n = Math.max(0, num(successes));
      if (id === 'contact:men') {
        const tier = 1 + Math.min(2, Math.floor((Math.max(1, num(actor.system?.level?.value ?? actor.system?.level ?? 1)) - 1) / 4));
        const come = n > 0 ? await F.add(actor, {source: 'Kontakte und Gefallen', name: 'Handlanger', level: 1, count: n, max: rating(actor, 'Redekunst') + tier}) : 0;
        notes.push(`${label(actor)} – ${name('Kontakte und Gefallen')}: +${num(come)} (${F.count(actor, 'Kontakte und Gefallen')} / ${rating(actor, 'Redekunst') + tier})`);
      } else if (id === 'contact:gold') notes.push(`${label(actor)} – ${name('Kontakte und Gefallen')}: ${25 * n} ${L('Gulden – add them to the sheet.', 'Gulden – trage sie auf dem Bogen ein.')}`);
      else if (id === 'contact:word') notes.push(`${label(actor)} – ${name('Kontakte und Gefallen')}: ${many(n, L('success on the table', 'Erfolg auf der Tabelle'), L('successes on the table', 'Erfolge auf der Tabelle'))}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Konverse (the revised profession; it replaces the first-edition one */
  /*  of Archiv des Wächterbundes IV)                                     */
  /* ------------------------------------------------------------------ */

  const stack = (effectName) => num(groupEffect(effectName)?.value);
  const lay = (power, effectName, key, cap, text) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && res(actor, key) > 0 && stack(effectName) < cap
      ? {id: `lay:${key}`, label: text(), cost: {ap: 3}, input: {min: 1, max: Math.min(res(actor, key), cap - stack(effectName))}} : null),
    async act({id, actor, value, notes}) {
      if (id !== `lay:${key}`) return;
      const n = Math.min(res(actor, key), cap - stack(effectName), Math.max(1, num(value)));
      if (n < 1) return;
      await actor.update({[`system.resources.${key}`]: res(actor, key) - n});
      if (groupEffect(effectName)) await setGroupEffect(effectName, (e) => ({...e, value: num(e.value) + n}));
      else await E.addCombatEffect({name: effectName, value: n, used: {}});
      notes.push(`${name(power)}: ${stack(effectName)} ${word(key)} ${L('laid out', 'ausgelegt')}`);
    }
  });
  const take = async (effectName) => {
    if (stack(effectName) <= 1) await dropGroup(effectName);
    else await setGroupEffect(effectName, (e) => ({...e, value: num(e.value) - 1}));
  };
  lay('Boden segnen', '§Gesegneter Boden', 'segnungen', 5, () => L('bless the ground: lay out Blessings (enter how many)', 'den Boden segnen: Segnungen auslegen (Anzahl eintragen)'));
  P('§Gesegneter Boden', {
    actions: ({combat}) => (fight(combat) && stack('§Gesegneter Boden') > 0 ? [
      {id: 'ground:heal', label: `${L('take a Blessing from the ground: heal an elixir die of LP', 'eine Segnung vom Boden nehmen: einen Elixierwürfel Lep heilen')} (${stack('§Gesegneter Boden')})`, cost: {}, hint: L('a free reaction; a 3 or more counts as magical healing', 'eine freie Reaktion; eine 3 oder mehr zählt als magische Heilung')},
      {id: 'ground:low', label: L('take one, but heal 2 at most', 'eine nehmen, aber höchstens 2 heilen'), cost: {}, hint: L('no magical healing, so no MH box', 'keine magische Heilung, also kein Mh-Kästchen')}
    ] : null),
    async act({id, actor, notes}) {
      if ((id !== 'ground:heal' && id !== 'ground:low') || stack('§Gesegneter Boden') < 1) return;
      await take('§Gesegneter Boden');
      const rolled = await api.elixirDice(1);
      // 3 or more is magical healing: without a free MH box it stays at 2
      const magic = api.boxes.has(actor, 'mh');
      const n = id === 'ground:low' || !magic ? Math.min(2, rolled) : rolled;
      notes.push(`${label(actor)} – ${name('Boden segnen')}: +${await api.heal(actor, n)} ${L('LP', 'Lep')}${n >= 3 ? ` ${await api.boxes.note(actor)}` : rolled >= 3 && !magic && id !== 'ground:low' ? L(' (2 at most: no MH box was left)', ' (höchstens 2: kein Mh-Kästchen war mehr frei)') : ''} – ${stack('§Gesegneter Boden')} ${L('left', 'übrig')}`);
    }
  });
  lay('Reinigende Natur', '§Gereinigte Natur', 'coups', 99, () => L('cleanse the place: lay out Coups (enter how many)', 'den Ort reinigen: Coups auslegen (Anzahl eintragen)'));
  P('§Gereinigte Natur', {
    actions: ({actor, combat}) => (fight(combat) && stack('§Gereinigte Natur') > 0 && !api.isUsed(actor, 'Gereinigte Natur', 'round')
      ? {id: 'nature:strike', label: `${L('take a Coup from the stack: an elixir die of pain damage for the targeted enemy', 'einen Coup vom Stapel nehmen: ein Elixierwürfel Schmerzschaden für den markierten Gegner')} (${stack('§Gereinigte Natur')})`, cost: {}, needs: 'npc', hint: L('one a round for each hunter; 5 damage against what is vulnerable to holy damage', 'einer pro Runde je Jäger; 5 Schaden gegen alles, was gegen heiligen Schaden anfällig ist')} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (id !== 'nature:strike' || !foe || stack('§Gereinigte Natur') < 1 || !(await api.once(actor, 'Gereinigte Natur', 'round'))) return;
      await take('§Gereinigte Natur');
      const n = typeof G.vulnerable === 'function' && G.vulnerable(foe, /heilig|holy/i) ? 5 : await api.elixirDice(1);
      await api.damage(foe, n, {type: 'pain', source: actor});
      notes.push(`${label(actor)} – ${name('Reinigende Natur')}: ${label(foe)} ${pain(n)} – ${stack('§Gereinigte Natur')} ${L('left', 'übrig')}`);
    }
  });
  P('Hilfsbereitschaft', {
    actions: ({combat}) => (fight(combat) ? {id: 'helpful', label: L('help someone shed a lasting influence, or yourself', 'jemandem beim Abbau eines anhaltenden Einflusses helfen, oder dir selbst'), cost: {ap: 1}, hint: L('1 AP instead of 2; make the roll as usual', '1 Ap statt 2; würfle die Probe wie üblich')} : null),
    act({id, actor, notes}) {
      if (id === 'helpful') notes.push(`${label(actor)}: ${L('the help action is paid – roll it now.', 'die Hilfeleistung ist bezahlt – würfle sie jetzt.')}`);
    }
  });
}
