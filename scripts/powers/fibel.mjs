/**
 * Fibel des Jägerhandwerks: the roles Mystiker and Reiter, the master professions (Garde-Offizier, Kürassier, Husar,
 * Elitegrenadier, Hand Gottes, Komtur, Monsterjäger, Waffenerfinder), beast ammunition and combination weapons.
 *
 * Powers and gear are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book and in the compendium items.
 *
 * Riding: the module does not know whether a hunter sits on a horse. Riders get a "mount / dismount" entry in the
 * action panel; powers that need the saddle look at that state.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const CROSSBOW = ['Armbrüste', 'Armbrust', 'Bögen', 'Bogen'];
const MUSKET = ['Musketen', 'Muskete'];
const PISTOL = ['Pistolen', 'Pistole'];
const RANGED = [...CROSSBOW, ...MUSKET, ...PISTOL, 'Wurfwaffen'];
const RIDER_POWERS = ['Fest im Sattel', 'Umkreisen', 'Pferdepfleger', 'Berittener Späher', 'Pferdeharnisch', 'Sattelsprung', 'Niederreiten'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const isDefense = (mode) => mode === 'parry' || mode === 'dodge';

export function registerFibel(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const mobLevel = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const alive = (actor) => !actor?.statuses?.has('dead');
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const left = (actor, item) => api.countItem(actor, item?.name ?? item);
  const mounted = (actor) => E.effectsOf(actor).find((e) => e.name === '§Beritten') ?? null;
  const shrugsOff = (actor, type) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => tr.type === 'ethereal'
    || ((tr.type === 'immunity' || tr.type === 'resistance') && (tr.influences ?? []).includes(type)));

  async function clearMobs(mobs, budget, {notes, source, actor, filter = () => true}) {
    let rest = num(budget);
    const done = [];
    for (const mob of mobs.filter((m) => isMob(m) && alive(m) && filter(m))) {
      if (mobLevel(mob) > rest) continue;
      rest -= mobLevel(mob);
      if (await api.defeatMob(mob, {source, attackerActor: actor})) done.push(label(mob));
    }
    if (done.length) notes.push(`${L('Defeated', 'Besiegt')}: ${done.join(', ')}`);
    if (rest > 0) notes.push(`${rest} ${L('of', 'von')} ${num(budget)} ${L('points unused.', 'Punkten nicht verbraucht.')}`);
    return num(budget) - rest;
  }

  /* ------------------------------------------------------------------ */
  /*  In the saddle                                                       */
  /* ------------------------------------------------------------------ */

  const saddle = {
    actions: ({actor}) => {
      if (mounted(actor)) return {id: 'dismount', label: L('dismount', 'absitzen'), cost: {}};
      return [
        {id: 'mount:war', label: L('mount (warhorse)', 'aufsitzen (Schlachtross)'), cost: {}},
        {id: 'mount:riding', label: L('mount (riding horse)', 'aufsitzen (Reitpferd)'), cost: {}}
      ];
    },
    async act({id, actor, notes}) {
      if (id === 'dismount') {
        await E.removeEffect(actor, '§Beritten');
        notes.push(L('On foot again.', 'Wieder zu Fuß.'));
      } else if (id.startsWith('mount:')) {
        await E.addEffect(actor, '§Beritten', {value: id.slice(6)});
        notes.push(L('In the saddle. Getting on or off costs AP as usual.', 'Im Sattel. Auf- und Absitzen kostet wie üblich Ap.'));
      }
    }
  };
  // offered once, by the first rider power the hunter has
  for (const power of RIDER_POWERS) {
    P(power, {
      actions: (args) => (args.power === RIDER_POWERS.find((p) => api.hasPower(args.actor, p)) ? saddle.actions(args) : null),
      act: (args) => (['dismount', 'mount:war', 'mount:riding'].includes(args.id) ? saddle.act(args) : undefined)
    });
  }

  // shooting from a moving horse is hard
  P('§Beritten', {
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && RANGED.includes(skillName) && !chosen?.['Ruhiger Gang'] ? -3 : 0)
  });

  P('Fest im Sattel', {
    postRoll({ctx, actor, skillName, useEsprit}) {
      if (!mounted(actor)) return;
      if (ctx.kind === 'attack' || (ctx.kind === 'skill' && skillName === 'Akrobatik')) useEsprit('Fest im Sattel');
    }
  });

  P('Pferdeharnisch', {
    rollBonus: ({actor, mode}) => (isDefense(mode) && mounted(actor) ? (mounted(actor).value === 'war' ? 2 : 1) : 0)
  });

  P('Ruhiger Gang', {
    options: ({actor, mode, skillName}) => (mounted(actor) && mode === 'attack' && RANGED.includes(skillName)
      ? {id: 'Ruhiger Gang', label: 'Ruhiger Gang', cost: {coups: 1}, max: 1, hint: L('shoot from the saddle at +2 instead of −3', 'vom Pferd mit +2 statt −3 schießen')} : null),
    rollBonus: ({actor, mode, skillName, chosen}) => (mounted(actor) && mode === 'attack' && RANGED.includes(skillName) && chosen?.['Ruhiger Gang'] ? 2 : 0)
  });

  P('Berittener Späher', {
    rollBonus: ({actor, mode, skillName}) => (mounted(actor) && mode === 'skill' && ['Recherche', 'Aufmerksamkeit'].includes(skillName) ? 3 : 0),
    async ini0({actor, combat, notes}) {
      if (!mounted(actor) || num(combat?.round) < 1 || !(await api.once(actor, 'Berittener Späher', 'combat'))) return;
      const rolled = await api.elixirDice(1);
      notes.push(`${label(actor)} – ${name('Berittener Späher')}: ${rolled} ${L('Ideas to share out evenly among all hunters (also above the maximum).', 'Ideen gleichmäßig auf alle Jäger verteilen (auch über das Maximum hinaus).')}`);
    }
  });

  P('Umkreisen', {
    actions: ({actor}) => (mounted(actor) ? {id: 'Umkreisen', label: 'Umkreisen', cost: {}, needs: 'npc', hint: L('main target: +2 on attacks and defence against it, −2 against all others', 'Hauptziel: +2 auf Angriffe und Verteidigung gegen es, −2 gegen alle anderen')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'Umkreisen') return;
      const enemy = targets.find(isNpc);
      await E.addEffect(actor, '§Umkreisen', {target: enemy.uuid});
      notes.push(`${L('Main target', 'Hauptziel')}: ${label(enemy)}`);
    },
    rollBonus: ({actor, mode, target}) => {
      const main = E.effectsOf(actor).find((e) => e.name === '§Umkreisen');
      if (!main || !mounted(actor) || mode !== 'attack' || !target) return 0;
      return target.uuid === main.target ? 2 : -2;
    }
  });

  P('Sattelmeister', {
    actions: ({actor, combat}) => (combat && mounted(actor) && !api.isUsed(actor, 'Sattelmeister')
      ? {id: 'Sattelmeister', label: 'Sattelmeister', cost: {coups: mounted(actor).value === 'war' ? 2 : 1}, hint: L('+1 AP, once per round; then a riding test', '+1 Ap, einmal pro Runde; danach eine Reitprobe')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Sattelmeister', 'round');
      await actor.update({'system.encounter.ap.remaining': ap(actor) + 1});
      notes.push(L('+1 AP. Roll a riding test (Akrobatik) now: on a failure this is over for the fight.', '+1 Ap. Jetzt eine Reitprobe (Akrobatik): Misslingt sie, geht der Effekt in diesem Kampf nicht mehr.'));
    }
  });

  P('Niederreiten', {
    actions: ({actor}) => (mounted(actor) ? {id: 'Niederreiten', label: 'Niederreiten', cost: {ap: 3}, roll: 'Akrobatik', needs: 'mob', hint: L('one mob level among the targets per success; add your horse\'s discipline as a bonus', 'eine Bandenstufe unter den Zielen pro Erfolg; Disziplin des Pferdes als Bonus')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'Niederreiten') return;
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      if (successes < 1) {
        notes.push(L('The test fails: the horse bolts and throws you.', 'Die Probe misslingt: Das Pferd geht durch und wirft dich ab.'));
        return;
      }
      const used = await clearMobs(targets, successes, {notes, source: 'Niederreiten', actor});
      if (used > 0) notes.push(`${L('Your horse takes', 'Dein Pferd erleidet')} ${used * 2} ${L('normal damage.', 'normalen Schaden.')}`);
    }
  });

  P('Überspringen', {
    actions: ({actor}) => (mounted(actor) ? {cost: {ap: 1, coups: mounted(actor).value === 'war' ? 2 : 1}, roll: 'Akrobatik', needs: 'npc', hint: L('one penalty level per success for the enemy you jump over', 'eine Malusstufe pro Erfolg für den übersprungenen Gegner')} : null),
    async act({targets, successes, notes}) {
      const enemy = targets.find(isNpc);
      const to = successes > 0 ? await api.addInfluence(enemy, 'penaltyLevel', successes) : num(A.influenceLevels(enemy).penaltyLevel);
      notes.push(`${successes} ${L('successes', 'Erfolge')}. ${label(enemy)}: ${influence('penaltyLevel')} ${to}`);
    }
  });

  P('Ablenken', {
    actions: ({actor}) => (mounted(actor) ? {cost: {ap: 3}, roll: 'Akrobatik', hint: L('one free-standing mob per success skips its next turn (warhorse: −2 on the roll)', 'pro Erfolg setzt ein freistehender Bandengegner seinen nächsten Zug aus (Schlachtross: −2 auf die Probe)')} : null),
    act({successes, notes}) {
      notes.push(`${successes} ${L('free-standing mobs skip their next turn.', 'freistehende Bandengegner setzen ihren nächsten Zug aus.')}`);
    }
  });

  P('Pferdetöter', {
    options: ({mode}) => (mode === 'attack'
      ? {id: 'Pferdetöter', label: 'Pferdetöter', cost: {}, max: 5, hint: L('four-legged target: 1 cat-sized, 3 wolf-sized, 5 horse-sized or a mounted enemy', 'Vierbeiner: 1 katzengroß, 3 wolfsgroß, 5 pferdegroß oder berittener Gegner')} : null),
    preDamage({side, ctx, opts, notes}) {
      const bonus = num(ctx.dialog?.options?.Pferdetöter);
      if (side !== 'attacker' || bonus < 1) return;
      opts.bonusDamage += bonus;
      notes.push(`${name('Pferdetöter')}: +${bonus} ${L('damage', 'Schaden')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Garde-Offizier                                                      */
  /* ------------------------------------------------------------------ */

  const tactic = (power, hint, bonus) => {
    P(power, {
      actions: ({combat}) => (combat ? {cost: {ideen: 1}, hint: `${L('battle tactic at the start of the fight or in Ini 0', 'Gefechtstaktik zu Kampfbeginn oder in Ini 0')}: ${hint}`} : null),
      async act({actor, notes}) {
        const limit = api.hasPower(actor, 'Komplexe Planung') ? 2 : 1;
        await E.updateCombatEffects((list) => {
          const others = list.filter((e) => e.group !== 'tactic');
          const tactics = list.filter((e) => e.group === 'tactic' && e.name !== `§${power}`);
          while (tactics.length >= limit) tactics.shift();
          return [...others, ...tactics, {name: `§${power}`, group: 'tactic'}];
        });
        notes.push(`${L('All hunters', 'Alle Jäger')}: ${hint}`);
      }
    });
    if (bonus) P(`§${power}`, {rollBonus: bonus});
  };
  tactic('Offensivgefecht', L('+2 on melee attacks', '+2 auf Nahkampfangriffe'), ({mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName) ? 2 : 0));
  tactic('Feuergefecht', L('+2 on ranged attacks', '+2 auf Fernkampfangriffe'), ({mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName) ? 2 : 0));
  tactic('Defensivgefecht', L('+2 on defensive reactions', '+2 auf defensive Reaktionen'), ({mode}) => (isDefense(mode) ? 2 : 0));
  tactic('Flankengefecht', L('+5 instead of +2 on insidious attacks', '+5 statt +2 bei heimtückischen Attacken'), ({mode, insidious}) => (mode === 'attack' && insidious ? 3 : 0));
  tactic('Deckungsgefecht', L('+3 on actions that lower lasting influences', '+3 auf Aktionen, die anhaltende Einflüsse senken'));
  tactic('Ablösungsgefecht', L('swap places with a willing ally as an action for 3 AP; all bonds go along', 'als Aktion für 3 Ap den Platz mit einem einverstandenen Gefährten tauschen; alle Bindungen gehen über'));

  P('Kampfschauplatz studieren', {
    actions: ({actor, combat}) => (combat && num(combat.round) <= 1 && ap(actor) > 0 && !api.isUsed(actor, 'Kampfschauplatz studieren', 'combat')
      ? {costPer: {ap: 1}, input: {min: 1, max: Math.min(3, ap(actor))}, hint: L('first round only: 1 Idea per AP', 'nur in der ersten Runde: 1 Idee pro Ap')} : null),
    async act({actor, value, notes}) {
      await api.once(actor, 'Kampfschauplatz studieren', 'combat');
      const gained = await api.gainResource(actor, 'ideen', value, {overMax: true});
      notes.push(`+${gained} ${resource('ideen')}`);
    }
  });

  P('Kombinationskampf', {
    actions: ({combat}) => (combat ? {cost: {ap: 1}, hint: L('hunters who have not acted yet may swap their initiative for this round', 'Jäger, die noch nicht gehandelt haben, dürfen für diese Runde ihre Initiative tauschen')} : null),
    act({notes}) {
      notes.push(L('Hunters who have not acted yet may swap their initiative with one another for this round, each once.', 'Jäger, die noch nicht gehandelt haben, dürfen für diese Runde untereinander die Initiative tauschen, jeder einmal.'));
    }
  });

  P('Terrain ausnutzen', {
    actions: ({actor, combat}) => (combat && ap(actor) > 0 ? {costPer: {ap: 1}, input: {min: 1, max: Math.min(3, ap(actor))}, hint: L('mobs that have not acted yet lose 3 initiative per AP this round', 'Bandengegner, die noch nicht gehandelt haben, verlieren diese Runde 3 Initiative pro Ap')} : null),
    act({value, notes}) {
      notes.push(`${L('All mobs that have not acted yet', 'Alle Bandengegner, die noch nicht gehandelt haben')}: ${L('initiative', 'Initiative')} −${value * 3} ${L('for this round.', 'für diese Runde.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Mystiker                                                            */
  /* ------------------------------------------------------------------ */

  P('Das fünfte Element', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'skill' && skillName === 'Mystisches Wissen') useEsprit('Das fünfte Element');
    }
  });

  P('Spirituelle Mystik', {
    options: ({actor, mode, skillName}) => (mode === 'skill' && skillName === 'Mystisches Wissen' && res(actor, 'segnungen') > 0
      ? {id: 'Spirituelle Mystik', label: 'Spirituelle Mystik', cost: {}, max: 1, hint: L('the test is about sorcery: bonus equal to your Blessings', 'die Probe dreht sich um Zauberei: Bonus in Höhe deiner Segnungen')} : null),
    rollBonus: ({actor, mode, skillName, chosen}) => (mode === 'skill' && skillName === 'Mystisches Wissen' && chosen?.['Spirituelle Mystik'] ? res(actor, 'segnungen') : 0)
  });

  P('Zauberentladung', {
    actions: ({actor, combat}) => (combat && res(actor, 'quintessenz') > 0
      ? {cost: {ap: 3}, costPer: {quintessenz: 1}, input: {min: 1, max: res(actor, 'quintessenz')}, needs: 'npc', hint: L('a blood die per Quintessence: pain damage to one enemy, or that many mob levels among the targets', 'ein Blutwürfel pro Quintessenz: Schmerzschaden gegen einen Gegner oder so viele Bandenstufen unter den Zielen')} : null),
    async act({actor, value, targets, notes}) {
      const rolled = await api.bloodDice(value);
      notes.push(`${value} ${L('blood dice', 'Blutwürfel')}: ${rolled}`);
      const leader = targets.find((a) => isNpc(a) && !isMob(a));
      if (leader || targets.filter(isMob).length === 1) {
        const enemy = leader ?? targets.find(isMob);
        if (rolled > 0) await api.damage(enemy, rolled, {type: 'pain', source: actor});
        notes.push(`${rolled} ${L('pain damage to', 'Schmerzschaden bei')} ${label(enemy)}`);
      } else {
        await clearMobs(targets, rolled, {notes, source: 'Zauberentladung', actor});
      }
    }
  });

  const convert = (power, key, hint) => P(power, {
    actions: ({actor}) => (res(actor, key) >= 2 ? {cost: {[key]: 2}, hint} : null),
    async act({actor, notes}) {
      const gained = await api.gainResource(actor, 'quintessenz', 1);
      notes.push(`+${gained} ${resource('quintessenz')}`);
    }
  });
  convert('Zaubergesten', 'coups', L('2 Coups become 1 Quintessence', 'aus 2 Coups wird 1 Quintessenz'));
  convert('Zauberformeln', 'ideen', L('2 Ideas become 1 Quintessence', 'aus 2 Ideen wird 1 Quintessenz'));

  const channel = (power, hint, effect, extra = {}) => P(power, {
    actions: ({actor, combat}) => (res(actor, 'quintessenz') > 0
      ? {cost: combat?.started ? {ap: 2} : {}, costPer: {quintessenz: 1}, input: {min: 1, max: res(actor, 'quintessenz')}, hint, ...extra} : null),
    act: effect
  });
  channel('Selbstheilung', L('heal 2 LP per Quintessence; the whole healing uses one MH box', '2 Lep pro Quintessenz heilen; die ganze Heilung verbraucht ein MH-Kästchen'), async ({actor, value, notes}) => {
    notes.push(`+${await api.heal(actor, value * 2)} ${L('LP. Cross off one MH box.', 'Lep. Streiche ein MH-Kästchen.')}`);
  });
  channel('Zauberschild', L('2 buffer LP per Quintessence', '2 Puffer-Lep pro Quintessenz'), async ({actor, value, notes}) => {
    notes.push(`+${await api.addBuffer(actor, value * 2)} ${L('buffer LP', 'Puffer-Lep')}`);
  });
  channel('Kraftübertragung', L('hand Quintessence to the targeted hunter', 'Quintessenz an den markierten Jäger geben'), async ({actor, value, targets, notes}) => {
    const other = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
    await api.gainResource(other, 'quintessenz', value, {overMax: true});
    notes.push(`${label(other)}: +${value} ${resource('quintessenz')}`);
  }, {needs: 'hunter'});
  channel('Druckwelle', L('break away from one bound enemy per Quintessence', 'pro Quintessenz von einem gebundenen Gegner lösen'), ({value, notes}) => {
    notes.push(`${L('You break away from', 'Du löst dich von')} ${value} ${L('enemies bound to you.', 'an dich gebundenen Gegnern.')}`);
  });

  P('Kraft des Blutes', {
    actions: () => ({cost: {}, hint: L('cross off one EH or MH box: 2 Quintessence', 'ein EH- oder MH-Kästchen streichen: 2 Quintessenz')}),
    async act({actor, notes}) {
      const gained = await api.gainResource(actor, 'quintessenz', 2);
      notes.push(`+${gained} ${resource('quintessenz')}. ${L('Cross off one EH or MH box.', 'Streiche ein EH- oder MH-Kästchen.')}`);
    }
  });

  P('Essenzbeutel', {
    actions: ({actor}) => (left(actor, 'Essenzbeutel') > 0
      ? {id: 'use', label: L('use up', 'verbrauchen'), cost: {}, hint: `+1 ${resource('quintessenz')} (${left(actor, 'Essenzbeutel')}×)`} : null),
    async act({id, actor, notes}) {
      if (id !== 'use' || !(await api.consume(actor, 'Essenzbeutel'))) return;
      const gained = await api.gainResource(actor, 'quintessenz', 1);
      notes.push(`+${gained} ${resource('quintessenz')}`);
    }
  });

  P('Magischer Funken', {
    actions: ({actor}) => (res(actor, 'quintessenz') > 0
      ? {cost: {quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('attack with Mystisches Wissen: counts as a pistol attack, pain damage', 'Angriff mit Mystischem Wissen: gilt als Pistolenangriff, Schmerzschaden')} : null),
    async act({actor, targets, successes}) {
      const enemy = targets.find(isNpc);
      const pistol = actor.items.find((i) => i.type === 'skill' && PISTOL.includes(i.name));
      await api.resolve(null, {
        kind: 'attack', name: 'Magischer Funken', successes, baseDamage: num(pistol?.system?.schaden) || 0, damageType: 'pain', ranged: true,
        effects: [], attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []
      }, actor, enemy, {defense: 0});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Elitegrenadier, Hand Gottes, Komtur, Monsterjäger, Waffenerfinder   */
  /* ------------------------------------------------------------------ */

  P('Schussvorbereitung', {
    actions: ({actor, combat}) => (combat && !E.hasEffect(actor, '§Schussvorbereitung')
      ? {cost: {ap: 2}, hint: L('all your ranged attacks deal +2 damage for the rest of the fight', 'alle deine Fernkampfangriffe machen für den Rest des Kampfes +2 Schaden')} : null),
    async act({actor, notes}) {
      await E.addEffect(actor, '§Schussvorbereitung');
      notes.push(L('Ranged attacks: +2 damage until the fight ends.', 'Fernkampfangriffe: +2 Schaden bis zum Ende des Kampfes.'));
    }
  });
  P('§Schussvorbereitung', {
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged !== true) return;
      opts.bonusDamage += 2;
      notes.push(`${name('Schussvorbereitung')}: +2 ${L('damage', 'Schaden')}`);
    }
  });

  P('Alchemistischer Täuschkörper', {
    reactions: ({actor, ctx, summary}) => (A.isHunter(actor) && summary.hit && (summary.ranged === true || summary.opposed)
      ? {id: 'Alchemistischer Täuschkörper', label: 'Alchemistischer Täuschkörper', cost: {ap: 1}, hint: L('set off a projectile: on the Janus symbol the attack fizzles', 'ein Wurfgeschoss zünden: beim Janussymbol verpufft der Angriff')} : null),
    async react({notes, reresolve}) {
      if ((await api.janusBonus(1)) > 0) {
        await reresolve({successes: 0, spent: ['Alchemistischer Täuschkörper'], note: `${name('Alchemistischer Täuschkörper')}: ${L('Janus symbol, the attack fizzles', 'Janussymbol, der Angriff verpufft')}`});
      } else notes.push(L('Blank face: the attack goes through. One projectile is used up either way.', 'Leere Seite: Der Angriff läuft normal. Ein Wurfgeschoss ist in jedem Fall verbraucht.'));
    }
  });

  P('Ermordung der Frevler', {
    options: ({actor, mode, insidious}) => (mode === 'attack' && insidious && res(actor, 'segnungen') > 0
      ? {id: 'Ermordung der Frevler', label: 'Ermordung der Frevler', cost: {segnungen: 1}, max: res(actor, 'segnungen'), hint: L('+1 damage per Blessing, +2 against unnatural enemies', '+1 Schaden pro Segnung, +2 gegen widernatürliche Gegner')} : null),
    preDamage({side, ctx, targetActor, opts, notes}) {
      const spent = num(ctx.dialog?.options?.['Ermordung der Frevler']);
      if (side !== 'attacker' || spent < 1) return;
      const bonus = spent * (targetActor?.system?.isUnnatural ? 2 : 1);
      opts.bonusDamage += bonus;
      notes.push(`${name('Ermordung der Frevler')}: +${bonus} ${L('damage', 'Schaden')}`);
    }
  });

  P('Göttliche Schwächung', {
    actions: ({actor}) => (res(actor, 'segnungen') >= 2
      ? {cost: {ap: 2}, costPer: {segnungen: 2}, input: {min: 1, max: Math.floor(res(actor, 'segnungen') / 2)}, needs: 'npc', hint: L('the targeted leader loses 1 Hex per 2 Blessings, once per leader', 'der markierte Anführer verliert 1 Hex pro 2 Segnungen, einmal pro Anführer')} : null),
    async act({actor, value, targets, notes}) {
      const leader = targets.find((a) => a.type === 'npcLeader');
      if (!leader || E.hasEffect(leader, '§Göttliche Schwächung')) {
        await api.gainResource(actor, 'segnungen', value * 2, {overMax: true});
        notes.push(L('No leader targeted, or it is immune by now. The Blessings are returned.', 'Kein Anführer markiert oder er ist inzwischen immun. Die Segnungen werden erstattet.'));
        return;
      }
      const hex = num(leader.system.hex);
      await api.gainHex(leader, -Math.min(hex, value));
      await E.addEffect(leader, '§Göttliche Schwächung');
      notes.push(`${label(leader)}: Hex ${hex} → ${Math.max(0, hex - value)}`);
    }
  });

  P('Läuterung der Seele', {
    async enemyDefeated({actor, targetActor, source, notes}) {
      if (!isMob(targetActor) || ['Tod der Ungerechten', 'Strafe Gottes'].includes(source)) return;
      const gained = await api.gainResource(actor, 'segnungen', 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Läuterung der Seele')}: +1 ${resource('segnungen')}`);
    }
  });

  P('Fels in der Brandung', {
    options: ({mode}) => (mode !== 'attribute'
      ? {id: 'Fels in der Brandung', label: 'Fels in der Brandung', cost: {}, max: 1, hint: L('take 1 mind damage per esprit star to double them', 'pro Espritstern 1 Geistschaden nehmen, um ihre Zahl zu verdoppeln')} : null),
    rollSetup({ctx, actor}) {
      const stars = num(ctx.esprit);
      if (!num(ctx.dialog?.options?.['Fels in der Brandung']) || stars < 1) return;
      ctx.esprit = stars * 2;
      ctx.extra.espritBonus = stars;
      api.damage(actor, stars, {type: 'mind'});
      ctx.notes.push(`${name('Fels in der Brandung')}: ${stars} ${L('mind damage, esprit stars doubled to', 'Geistschaden, Espritsterne verdoppelt auf')} ${stars * 2}`);
    }
  });

  P('Gezieltes Nachfragen', {
    actions: ({actor, combat}) => (combat && !E.hasEffect(actor, '§Vorbereitet')
      ? {cost: {}, hint: L('give up being prepared: +2 on defensive reactions until the conflict ends (and on tests against enemy powers)', 'den Status „vorbereitet“ aufgeben: bis Konfliktende +2 auf defensive Reaktionen (und auf Proben gegen Nsc-Kräfte)')} : null),
    async act({actor, notes}) {
      await E.addEffect(actor, '§Vorbereitet');
      notes.push(L('+2 on defensive reactions until the conflict ends; add +2 by hand on tests against enemy powers.', '+2 auf defensive Reaktionen bis Konfliktende; bei Proben gegen Nsc-Kräfte +2 von Hand ansetzen.'));
    }
  });
  P('§Vorbereitet', {rollBonus: ({mode}) => (isDefense(mode) ? 2 : 0)});

  P('Erfinderischer Geist', {
    options: ({mode}) => (mode === 'attack' || mode === 'parry'
      ? {id: 'Erfinderischer Geist', label: 'Erfinderischer Geist', cost: {}, max: 1, hint: L('this is the weapon you chose for the conflict: esprit stars count as successes', 'dies ist die für den Konflikt gewählte Waffe: Espritsterne zählen als Erfolge')} : null),
    postRoll({ctx, useEsprit}) {
      if (num(ctx.dialog?.options?.['Erfinderischer Geist'])) useEsprit('Erfinderischer Geist');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Beast ammunition                                                    */
  /* ------------------------------------------------------------------ */

  const SHOOT = [...PISTOL, ...CROSSBOW];
  const ammo = (item, weapons, hint, handlers = {}) => P(item, {
    options: ({actor, item: owned, mode, skillName}) => (left(actor, owned) > 0 && mode === 'attack'
      && (weapons.includes(skillName) || (SHOOT.includes(skillName) && api.hasPower(actor, 'Improvisiertes Geschoss')))
      ? {id: item, label: item, cost: weapons.includes(skillName) ? {} : {ideen: 1}, max: 1, hint: `${hint} (${left(actor, owned)}×)`} : null),
    rollBonus: ({actor, focused, chosen}) => (chosen?.[item] && focused && api.hasPower(actor, 'Zielsicheres Auge') ? 2 : 0),
    async preAttack({ctx, actor}) {
      if (!num(ctx.dialog?.options?.[item]) || ctx.extra.ammo) return;
      if (await api.consume(actor, item)) ctx.extra.ammo = item;
    },
    async preDamage(args) {
      if (args.side !== 'attacker' || args.ctx.extra?.ammo !== item) return;
      if (api.hasPower(args.actor, 'Munitionsexperte')) args.opts.bonusDamage += 1;
      await handlers.preDamage?.(args);
    },
    async postDamage(args) {
      if (args.side !== 'attacker' || args.ctx.extra?.ammo !== item) return;
      await handlers.postDamage?.(args);
    }
  });
  const noDamage = ({opts}) => {
    opts.bonusDamage -= 1000;
  };

  ammo('Silberkugel', PISTOL, L('LP lost: the target\'s regeneration stops until the fight ends', 'bei Lep-Verlust: die Regeneration des Ziels ist bis Kampfende aufgehoben'), {
    async postDamage({result, targetActor, notes}) {
      if (!(num(result.target?.lepLost) > 0) || !A.npcProfile(targetActor).traits.some((tr) => tr.type === 'regeneration')) return;
      await E.addEffect(targetActor, '§Silberkugel');
      notes.push(`${name('Silberkugel')}: ${label(targetActor)} ${L('no longer regenerates in this fight.', 'regeneriert in diesem Kampf nicht mehr.')}`);
    }
  });
  ammo('Geweihte Kugel', PISTOL, L('an elixir die more damage against unnatural targets', 'Elixierwürfel mehr Schaden gegen widernatürliche Ziele'), {
    async preDamage({targetActor, opts, notes}) {
      if (!targetActor?.system?.isUnnatural) return;
      const rolled = await api.elixirDice(1);
      opts.bonusDamage += rolled;
      notes.push(`${name('Geweihte Kugel')}: +${rolled} ${L('damage', 'Schaden')}`);
    }
  });
  ammo('Teufelsbolzen', CROSSBOW, L('no damage; the target counts as unnatural until the fight ends', 'kein Schaden; das Ziel gilt bis Kampfende als widernatürlich'), {
    preDamage: noDamage,
    async postDamage({result, targetActor, notes}) {
      if (!result.hit || !isNpc(targetActor) || targetActor.system.isUnnatural) return;
      await targetActor.update({'system.isUnnatural': true});
      await E.addEffect(targetActor, '§Teufelsbolzen', {restore: {path: 'system.isUnnatural', value: false}});
      notes.push(`${name('Teufelsbolzen')}: ${label(targetActor)} ${L('counts as unnatural until the fight ends.', 'gilt bis Kampfende als widernatürlich.')}`);
    }
  });
  ammo('Feenbolzen', CROSSBOW, L('ignores powers that protect the target from attacks', 'ignoriert Kräfte, die das Ziel vor Angriffen schützen'), {
    preDamage({target, notes}) {
      if (num(target.reduction) > 0) notes.push(`${name('Feenbolzen')}: ${L('damage reduction ignored', 'Schadensreduzierung ignoriert')}`);
      target.reduction = 0;
    }
  });
  ammo('Erlöserbolzen', CROSSBOW, L('an undead mob dies on a hit; undead leaders take half again as much', 'ein untoter Bandengegner stirbt bei einem Treffer; untote Anführer erleiden das 1,5-Fache'), {
    async postDamage({actor, result, targetActor, notes}) {
      if (!result.hit || result.target?.defeated) return;
      const undead = /untot|undead|zombie|wiedergänger|skelett|ghoul|vampir/i.test(`${targetActor?.name} ${targetActor?.system?.notes ?? ''}`);
      if (isMob(targetActor) && undead) {
        if (await api.defeatMob(targetActor, {source: 'Erlöserbolzen', attackerActor: actor})) notes.push(`${name('Erlöserbolzen')}: ${label(targetActor)} ${L('is destroyed', 'ist vernichtet')}`);
      } else if (undead && num(result.total) > 0) {
        const extra = Math.floor(num(result.total) / 2);
        await api.damage(targetActor, extra, {type: 'normal', ignoreArmor: true, source: actor});
        notes.push(`${name('Erlöserbolzen')}: +${extra} ${L('damage (double instead if it is vulnerable to holy damage)', 'Schaden (bei Anfälligkeit gegen heiligen Schaden stattdessen das Doppelte)')}`);
      } else notes.push(`${name('Erlöserbolzen')}: ${L('only works on the undead.', 'wirkt nur gegen Untote.')}`);
    }
  });
  ammo('Schmerzbolzen', CROSSBOW, L('no damage; 2 pain damage per action until the bolt is pulled', 'kein Schaden; 2 Schmerzschaden pro Handlung, bis der Bolzen gezogen wird'), {
    preDamage: noDamage,
    postDamage({result, targetActor, notes}) {
      if (result.hit) notes.push(`${name('Schmerzbolzen')}: ${label(targetActor)} ${L('takes 2 pain damage with every action until it gives up an action to pull the bolt.', 'erleidet bei jeder Handlung 2 Schmerzschaden, bis es eine Handlung opfert, um den Bolzen zu ziehen.')}`);
    }
  });
  ammo('Fluchkugel', PISTOL, L('LP lost: every Hex spent costs the target 2 pain damage until after its next turn', 'bei Lep-Verlust: jeder ausgegebene Hex kostet das Ziel bis nach seinem nächsten Zug 2 Schmerzschaden'), {
    postDamage({result, targetActor, notes}) {
      if (num(result.target?.lepLost) > 0) notes.push(`${name('Fluchkugel')}: ${label(targetActor)} ${L('takes 2 pain damage for every Hex it spends until after its next turn.', 'erleidet bis nach seinem nächsten Zug 2 Schmerzschaden für jeden ausgegebenen Hex.')}`);
    }
  });
  ammo('Explosionskugel', PISTOL, L('explodes in Ini 0: 3 LP per armour point', 'explodiert in Ini 0: 3 Lep pro Pw-Punkt'), {
    async postDamage({result, targetActor, notes}) {
      if (!result.hit || !isNpc(targetActor) || E.hasEffect(targetActor, '§Explosionskugel')) return;
      await E.addEffect(targetActor, '§Explosionskugel');
      notes.push(`${name('Explosionskugel')}: ${L('stuck in the armour, goes off in Ini 0.', 'steckt in der Panzerung und explodiert in Ini 0.')}`);
    }
  });
  P('§Explosionskugel', {
    async ini0({actor, notes}) {
      await E.removeEffect(actor, '§Explosionskugel');
      const amount = num(actor.system?.armorValue) * 3;
      if (amount > 0) await api.damage(actor, amount, {type: 'pain'});
      notes.push(`${label(actor)} – ${name('Explosionskugel')}: ${amount} ${L('LP lost', 'Lep verloren')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Combination weapons                                                 */
  /* ------------------------------------------------------------------ */

  /** a one-off extra after an attack that cost the enemy life points */
  const followUp = (item, weapon, {hint, cost = {}, scope = 'combat', needLoss = true, effect}) => P(item, {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.name === weapon
      && (needLoss ? summary.lepLost > 0 : summary.hit) && (!scope || !api.isUsed(actor, item, scope))
      ? {id: item, label: item, cost, hint} : null),
    async react(args) {
      if (scope) await api.once(args.actor, item, scope);
      await effect(args);
    }
  });
  followUp('Rapier mit Miniaturpistole', 'Fechtwaffen', {
    hint: L('an elixir die of pain damage, once per fight', 'Elixierwürfel Schmerzschaden, einmal pro Kampf'),
    async effect({actor, targetActor, notes}) {
      const rolled = await api.elixirDice(1);
      await api.damage(targetActor, rolled, {type: 'pain', source: actor});
      notes.push(`${rolled} ${L('pain damage to', 'Schmerzschaden bei')} ${label(targetActor)}`);
    }
  });
  followUp('Reiterhammer mit versenkbarer Klinge', 'Schlagwaffen', {
    hint: L('a blood die of pain damage, once per fight', 'Blutwürfel Schmerzschaden, einmal pro Kampf'),
    async effect({actor, targetActor, notes}) {
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(targetActor, rolled, {type: 'pain', source: actor});
      notes.push(`${rolled} ${L('pain damage to', 'Schmerzschaden bei')} ${label(targetActor)}`);
    }
  });
  followUp('Streitkolben mit Pfeffergefäß', 'Schlagwaffen', {
    needLoss: false, hint: L('a blood die of penalty levels; the weapon is useless for the rest of the fight', 'Blutwürfel Malusstufen; die Waffe ist danach in diesem Kampf unbrauchbar'),
    async effect({targetActor, notes}) {
      if (shrugsOff(targetActor, 'penaltyLevel')) {
        notes.push(`${label(targetActor)}: ${L('no effect (resistant or immune).', 'keine Wirkung (resistent oder immun).')}`);
        return;
      }
      const rolled = await api.bloodDice(1);
      const to = rolled > 0 ? await api.addInfluence(targetActor, 'penaltyLevel', rolled) : num(A.influenceLevels(targetActor).penaltyLevel);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(targetActor)}: ${influence('penaltyLevel')} ${to}`);
    }
  });
  followUp('Menschenfänger', 'Stangenwaffen', {
    cost: {coups: 1}, scope: null, hint: L('1 inner damage level per LP lost; the weapon is stuck afterwards', '1 innere Schadensstufe pro verlorenem Lep; die Waffe steckt danach fest'),
    async effect({targetActor, summary, notes}) {
      const to = await api.addInfluence(targetActor, 'innerDamage', num(summary.lepLost));
      notes.push(`${label(targetActor)}: ${influence('innerDamage')} ${to}`);
    }
  });
  followUp('Waidmesser mit Pistole', 'Dolche', {
    cost: {ap: 1}, scope: null, hint: L('pull the trigger as well: a blood die more damage', 'zugleich abdrücken: Blutwürfel mehr Schaden'),
    async effect({actor, targetActor, summary, notes}) {
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(targetActor, rolled, {type: summary.damageType ?? 'normal', ignoreArmor: true, source: actor});
      notes.push(`+${rolled} ${L('damage to', 'Schaden bei')} ${label(targetActor)}`);
    }
  });

  P('Rapier mit Pariervorrichtung', {
    rollBonus: ({mode, skillName}) => (mode === 'parry' && skillName === 'Fechtwaffen' ? 1 : 0)
  });

  const sameEnemy = (item, weapons, bonus, hint, damage = 0) => P(item, {
    options: ({mode, skillName}) => (mode === 'attack' && weapons.includes(skillName) ? {id: item, label: item, cost: {}, max: 1, hint} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && weapons.includes(skillName) && chosen?.[item] ? bonus : 0),
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && damage && num(ctx.dialog?.options?.[item])) opts.bonusDamage += damage;
    }
  });
  sameEnemy('Axtpistole', ['Schlagwaffen', ...PISTOL], 2, L('you attacked this enemy with the other half of the weapon this round: +2', 'du hast diesen Gegner in dieser Runde schon mit der anderen Hälfte der Waffe angegriffen: +2'));
  sameEnemy('Säbel mit Pistole', ['Schwerter'], 0, L('you hit this enemy with the pistol this round: +1 damage', 'du hast diesen Gegner in dieser Runde mit der Pistole getroffen: +1 Schaden'), 1);

  P('Mehrzweck-Streithammer', {
    options: ({mode, skillName}) => (mode === 'attack' && skillName === 'Schlagwaffen'
      ? {id: 'Mehrzweck-Streithammer', label: 'Mehrzweck-Streithammer', cost: {}, max: 1, hint: L('attack −1, a blood die more damage; a blank face costs you 2 pain damage', 'Angriff −1, Blutwürfel mehr Schaden; die leere Seite kostet dich 2 Schmerzschaden')} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && skillName === 'Schlagwaffen' && chosen?.['Mehrzweck-Streithammer'] ? -1 : 0),
    async preAttack({ctx, actor}) {
      if (!num(ctx.dialog?.options?.['Mehrzweck-Streithammer'])) return;
      ctx.extra.hammer = await api.bloodDice(1);
      if (ctx.extra.hammer === 0) await api.damage(actor, 2, {type: 'pain'});
      ctx.notes.push(`${name('Mehrzweck-Streithammer')}: ${ctx.extra.hammer > 0 ? `+${ctx.extra.hammer} ${L('damage', 'Schaden')}` : L('blank face, 2 pain damage to yourself', 'leere Seite, 2 Schmerzschaden bei dir')}`);
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && ctx.extra?.hammer > 0) opts.bonusDamage += ctx.extra.hammer;
    }
  });

  // parried down to nothing
  const parried = (summary, weapon) => summary.ranged === false && !summary.opposed && !summary.hit && summary.defenseName === weapon;
  P('Degenbrecher', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && parried(summary, 'Dolche') && attackerActor && !E.hasEffect(attackerActor, '§Degenbrecher')
      ? {id: 'Degenbrecher', label: 'Degenbrecher', cost: {}, hint: L('break the attacker\'s blade: a blood die of penalty levels, once per enemy', 'die Klinge des Angreifers brechen: Blutwürfel Malusstufen, einmal pro Gegner')} : null),
    async react({attackerActor, notes}) {
      await E.addEffect(attackerActor, '§Degenbrecher');
      const rolled = await api.bloodDice(1);
      const to = rolled > 0 ? await api.addInfluence(attackerActor, 'penaltyLevel', rolled) : num(A.influenceLevels(attackerActor).penaltyLevel);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(attackerActor)}: ${influence('penaltyLevel')} ${to}`);
    }
  });
  P('Klingenschild', {
    async postDamage({side, actor, opts, result, attackerActor, ctx, notes, first}) {
      if (side !== 'target' || !A.isHunter(actor) || ctx.kind !== 'attack' || ctx.ranged !== false || !/^schild/i.test(String(opts.defenseName ?? ''))) return;
      const levels = Math.floor((num(result.defenseSuccesses) - num(result.attackSuccesses)) / 3);
      if (levels < 1 || !attackerActor || !first('Klingenschild')) return;
      const to = await api.addInfluence(attackerActor, 'outerDamage', levels);
      notes.push(`${name('Klingenschild')}: ${label(attackerActor)} ${influence('outerDamage')} ${to}`);
    }
  });
}
