/**
 * Hexenjagd (second edition): the roles Hexenmystiker and Hexenfeind, the professions for witch hunters (Purgator,
 * Okuluth, Investigator, Feuerprediger, Mariannen-Streiterin and -Seelsorgerin, Freischaffender Hexenjäger,
 * Hexenrichter, Kräuterkundler, Vigilant), herbal remedies, a few items and the witch powers of white witches.
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * "Witches": several powers ask whether a witch, a witch creature or a sorcerous creature is present. The module
 * reads that from the creature's name and notes (Hexe, Hexen…, Zauber…); the GM has the last word.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const HERBS = ['Bannpulver', 'Glitzerpulver', 'Heilungssalbe', 'Hexengift', 'Notfallabsud', 'Irrwischkraut', 'Zauberkraut', 'Verhextes Wasser', 'Warzengift', 'Wundtrank'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const wounded = (actor) => num(actor?.system?.health?.value) < 0;

export function registerHexenjagd(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const mobLevel = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const alive = (actor) => !actor?.statuses?.has('dead');
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const left = (actor, item) => api.countItem(actor, item);
  const fight = (combat) => !!combat?.started;
  const inFight = (combat, cost) => (fight(combat) ? cost : Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'ap')));
  const isWitch = (actor) => isNpc(actor) && /hexe|hexen|zauber|witch|sorcer/i.test(`${actor.name} ${String(actor.system?.notes ?? '').replace(/<[^>]+>/g, ' ').slice(0, 4000)}`);
  const witchesPresent = () => api.combatants().npcs.some(isWitch);
  // EH and MH boxes: a box as a price (`pay`), magical healing and remedies (`mh`, which a hallowed remedy may spare)
  const hasBox = (actor, kind) => api.boxes.has(actor, kind);
  const pay = (actor, kind) => api.boxes.pay(actor, kind);
  const mh = (who, giver = who) => api.boxes.note(who, giver);
  const noMagic = (who, giver = who) => api.boxes.magicBlocked(who, giver);

  async function clearMobs(mobs, budget, {notes, source, actor, cost = (level) => level, done = L('Defeated', 'Besiegt')}) {
    let rest = num(budget);
    const names = [];
    for (const mob of mobs.filter((m) => isMob(m) && alive(m))) {
      if (cost(mobLevel(mob)) > rest) continue;
      rest -= cost(mobLevel(mob));
      if (await api.defeatMob(mob, {source, attackerActor: actor})) names.push(label(mob));
    }
    if (names.length) notes.push(`${done}: ${names.join(', ')}`);
    if (rest > 0) notes.push(`${rest} ${L('of', 'von')} ${num(budget)} ${L('points unused.', 'Punkten nicht verbraucht.')}`);
  }
  const startGain = (power, key, amountOf = () => 1) => P(power, {
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, key, amountOf(actor));
      if (gained > 0) notes.push(`${label(actor)} – ${name(power)}: +${gained} ${resource(key)}`);
    }
  });
  /** a hunter's life points drop below 0: once per hunter and fight */
  const onFall = (power, key) => {
    const gain = async ({actor, target, result, targetActor, notes}) => {
      if (!target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, `${power}:${targetActor.id}`, 'combat'))) return;
      await api.gainResource(actor, key, 1);
      notes.push(`${label(actor)} – ${name(power)}: +1 ${resource(key)}`);
    };
    P(power, {
      postDamage: (args) => (args.side === 'target' ? gain(args) : undefined),
      allyPostDamage: gain
    });
  };

  /* ------------------------------------------------------------------ */
  /*  Hexenmystiker                                                       */
  /* ------------------------------------------------------------------ */

  const layHands = (power, skill) => P(power, {
    actions: ({combat}) => ({cost: inFight(combat, {ap: 3}), roll: skill, needs: 'hunter', input: {min: 1, max: 4},
      hint: L('number of MH boxes the patient crosses off: heals successes × boxes', 'Zahl der MH-Kästchen, die der Patient streicht: heilt Erfolge × Kästchen')}),
    async act({actor, value, targets, successes, notes}) {
      const patient = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      if (!patient) return 'refund';
      const why = noMagic(patient);
      if (why) {
        notes.push(why);
        return 'refund';
      }
      const boxes = Math.max(1, Math.min(num(value), api.boxes?.free?.(patient, 'mh') ?? num(value)));
      if (successes < 1) {
        await api.boxes?.cross?.(patient, 'mh', 1);
        notes.push(`${label(patient)}: ${L('no success. One MH box is crossed off without effect; the test may be repeated.', 'kein Erfolg. Ein MH-Kästchen wird ohne Wirkung gestrichen; die Probe darf wiederholt werden.')}`);
        return;
      }
      const healed = await api.heal(patient, successes * boxes);
      await api.boxes?.cross?.(patient, 'mh', boxes);
      notes.push(`${label(patient)}: +${healed} ${L('LP', 'Lep')}. ${L('MH boxes crossed off', 'MH-Kästchen gestrichen')}: ${boxes}${boxes < num(value) ? L(' (no more were free)', ' (mehr waren nicht frei)') : ''}`);
    }
  });
  layHands('Hand auflegen', 'Mystisches Wissen');
  layHands('Heilung durch Marias Wort', 'Akademisches Wissen');

  const once3 = (id, key) => ({id, label: resource(key), costPer: {ap: 1}, input: {min: 1, max: 3}});
  P('Mystizismus', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Mystizismus', 'combat') ? [once3('quintessenz', 'quintessenz'), once3('segnungen', 'segnungen')] : null),
    async act({id, actor, value, notes}) {
      if (!(await api.once(actor, 'Mystizismus', 'combat'))) return;
      const gained = await api.gainResource(actor, id, value);
      notes.push(`+${gained} ${resource(id)}`);
    }
  });

  P('Ritualdolch', {
    rollBonus: ({actor, mode, skillName}) => (mode === 'attack' && skillName === 'Dolche' ? (wounded(actor) && api.hasPower(actor, 'Aus Schmerz gespeist') ? 2 : 1) : 0)
  });
  P('Aus Schmerz gespeist', {
    rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && skillName === 'Mystisches Wissen' && wounded(actor) ? 2 : 0)
  });
  P('Blutritual', {
    actions: ({actor, combat}) => (hasBox(actor, 'either') ? {cost: inFight(combat, {ap: 2}), hint: L('cross off one EH or MH box: 2 Quintessence', 'ein EH- oder MH-Kästchen streichen: 2 Quintessenz')} : null),
    async act({actor, notes}) {
      if (!hasBox(actor, 'either')) return 'refund';
      notes.push(`+${await api.gainResource(actor, 'quintessenz', 2)} ${resource('quintessenz')}. ${await pay(actor, 'either')}`);
    }
  });
  P('Ritual der Macht', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0 && hasBox(actor, 'mh') ? {cost: {ap: 2, quintessenz: 1}, roll: 'Mystisches Wissen', hint: L('one Coup or Idea per success, for you or to hand on; costs an MH box', 'pro Erfolg ein Coup oder eine Idee, für dich oder zum Weitergeben; kostet ein MH-Kästchen')} : null),
    async act({actor, successes, notes}) {
      notes.push(`${successes} ${L('Coups or Ideas of your choice; hand on as many as you like.', 'Coups oder Ideen nach Wahl; beliebig viele davon darfst du weitergeben.')} ${await pay(actor, 'mh')}`);
    }
  });
  P('Ritual der Abhärtung', {
    actions: ({actor, combat}) => (res(actor, 'quintessenz') > 0 ? {cost: inFight(combat, {ap: 2, quintessenz: 1}), roll: 'Mystisches Wissen', hint: L('1 buffer LP per success', '1 Puffer-Lep pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      notes.push(`+${await api.addBuffer(actor, successes)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Ritual der Blutheilung', {
    actions: ({actor, combat}) => (res(actor, 'quintessenz') > 0 && hasBox(actor, 'eh') ? {cost: inFight(combat, {ap: 2}), costPer: {quintessenz: 1}, input: {min: 1, max: res(actor, 'quintessenz')}, hint: L('3 LP per Quintessence; costs one EH box', '3 Lep pro Quintessenz; kostet ein EH-Kästchen')} : null),
    async act({actor, value, notes}) {
      if (!hasBox(actor, 'eh')) return 'refund';
      notes.push(`+${await api.heal(actor, value * 3)} ${L('LP', 'Lep')}. ${await pay(actor, 'eh')}`);
    }
  });

  // --- folk curses
  const cursed = (actor) => E.hasEffect(actor, '§Verflucht');
  const curseCost = (actor) => (wounded(actor) && api.hasPower(actor, 'Flüche des Leidens') ? {} : {quintessenz: 1});
  const canCurse = (actor) => wounded(actor) && api.hasPower(actor, 'Flüche des Leidens') ? true : res(actor, 'quintessenz') > 0;
  P('Mystik der Flüche', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'leader', label: L('curse a leader', 'einen Anführer verfluchen'), cost: {ap: 2}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('take the leader\'s level as a penalty on the roll', 'die Anführerstufe als Malus auf die Probe ansetzen')},
      {id: 'mobs', label: L('curse the targeted mobs', 'die markierten Bandengegner verfluchen'), cost: {ap: 2}, needs: 'mob', hint: L('mobs of one kind, no roll', 'Bandengegner eines Typs, ohne Probe')}
    ] : null),
    async act({id, targets, successes, notes}) {
      if (id === 'leader') {
        const leader = targets.find((a) => a.type === 'npcLeader') ?? targets.find(isNpc);
        if (successes < 1) {
          notes.push(`${label(leader)}: ${L('the curse does not take.', 'der Fluch greift nicht.')}`);
          return;
        }
        await E.addEffect(leader, '§Verflucht');
        notes.push(`${label(leader)}: ${L('cursed until the fight ends.', 'bis zum Ende des Kampfes verflucht.')}`);
      } else {
        const mobs = targets.filter((m) => isMob(m) && alive(m));
        for (const mob of mobs) await E.addEffect(mob, '§Verflucht');
        notes.push(`${L('Cursed', 'Verflucht')}: ${mobs.map(label).join(', ')}`);
      }
    },
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, 'quintessenz', 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Mystik der Flüche')}: +1 ${resource('quintessenz')}`);
    }
  });
  startGain('Fluchkunde', 'quintessenz');
  startGain('Fluchkunde I', 'quintessenz');

  const curseLevel = (power, type) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && canCurse(actor) ? {cost: curseCost(actor), needs: 'npc', hint: L('when a cursed leader acts: one level, once per action', 'wenn ein verfluchter Anführer handelt: eine Stufe, einmal pro Handlung')} : null),
    async act({actor, targets, notes}) {
      const leader = targets.find((a) => isNpc(a) && cursed(a));
      if (!leader) {
        await api.gainResource(actor, 'quintessenz', num(curseCost(actor).quintessenz), {overMax: true});
        notes.push(L('The target is not cursed. Nothing is spent.', 'Das Ziel ist nicht verflucht. Nichts wird verbraucht.'));
        return;
      }
      const to = await api.addInfluence(leader, type, 1);
      notes.push(`${label(leader)}: ${influence(type)} ${to}`);
    }
  });
  curseLevel('Fluch des Unglücks', 'penaltyLevel');
  curseLevel('Fluch der Schmerzen', 'innerDamage');

  P('Fluch der Zwietracht', {
    actions: ({actor, combat}) => (fight(combat) && canCurse(actor) ? {cost: curseCost(actor), needs: 'mob', hint: L('when cursed mobs are up: a blood die of them is removed, whatever their level', 'wenn verfluchte Bandengegner an der Reihe sind: Blutwürfel von ihnen werden entfernt, gleich welcher Stufe')} : null),
    async act({actor, targets, notes}) {
      const rolled = await api.bloodDice(1);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}`);
      await clearMobs(targets.filter(cursed), rolled, {notes, source: 'Fluch der Zwietracht', actor, cost: () => 1});
    }
  });
  P('Fluch des Chaos', {
    actions: ({actor, combat}) => (fight(combat) && canCurse(actor) ? {cost: curseCost(actor), hint: L('you choose the targets of a cursed leader\'s attack or power', 'du bestimmst die Ziele des Angriffs oder der Kraft eines verfluchten Anführers')} : null),
    act({notes}) {
      notes.push(L('The hunter chooses the targets of this attack or power. The usual conditions still apply.', 'Der Jäger bestimmt die Ziele dieses Angriffs bzw. dieser Kraft. Die üblichen Voraussetzungen gelten weiter.'));
    }
  });
  P('Fluch des Scheiterns', {
    async hexSpent({actor, spender, notes}) {
      if (!cursed(spender) || spender.type !== 'npcLeader') return;
      const gained = await api.gainResource(actor, 'quintessenz', 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Fluch des Scheiterns')}: +1 ${resource('quintessenz')}`);
    }
  });

  // --- herbal remedies
  // `box`: the remedy is magical healing – true for whoever receives it, 'self' when it only ever works on the user
  const herb = (item, {cost = {ap: 1}, hint, needs = null, when = () => true, box = null, effect}) => P(item, {
    actions: ({actor, combat}) => (left(actor, item) > 0 && when({actor, combat}) ? {cost: inFight(combat, cost), hint: `${hint} (${left(actor, item)}×)`, ...(needs ? {needs} : {})} : null),
    async act({actor, targets, notes, combat}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      const why = box ? noMagic(box === 'self' ? actor : who, actor) : '';
      if (why) {
        notes.push(why);
        return 'refund';
      }
      if (!(await api.consume(actor, item))) return;
      await effect({actor, targets, notes, combat, who});
    }
  });
  herb('Bannpulver', {
    hint: L('unnatural mobs bound to you let go and cannot attack you for the rest of the round', 'an dich gebundene widernatürliche Bandengegner lösen sich und können dich in dieser Runde nicht mehr angreifen'),
    effect({actor, notes}) {
      notes.push(`${label(actor)}: ${L('all unnatural mobs bound to them let go and cannot attack them for the rest of the round.', 'alle gebundenen widernatürlichen Bandengegner lösen sich und können in dieser Runde nicht mehr angreifen.')}`);
    }
  });
  herb('Glitzerpulver', {
    hint: L('for you or the targeted hunter: a Janus die against every ranged attack or power until it works once', 'für dich oder den markierten Jäger: Januswürfel gegen jeden Fernkampfangriff oder jede Kraft, bis er einmal wirkt'),
    box: true,
    async effect({actor, who, notes}) {
      await E.addEffect(who, '§Glitzerpulver');
      notes.push(`${label(who)}: ${L('protected until the Janus head falls once.', 'geschützt, bis der Januskopf einmal fällt.')} ${await mh(who, actor)}`);
    }
  });
  P('§Glitzerpulver', {
    reactions: ({summary}) => (summary.hit && (summary.ranged === true || summary.opposed)
      ? {id: '§Glitzerpulver', label: 'Glitzerpulver', cost: {}, hint: L('Janus die: on the head the attack fizzles and the powder is spent', 'Januswürfel: beim Januskopf verpufft der Angriff und das Pulver ist verbraucht')} : null),
    async react({actor, notes, reresolve}) {
      if ((await api.janusBonus(1)) < 1) {
        notes.push(L('Blank face: the attack goes through.', 'Leere Seite: Der Angriff läuft normal.'));
        return;
      }
      await E.removeEffect(actor, '§Glitzerpulver');
      await reresolve({successes: 0, spent: ['§Glitzerpulver'], note: `${name('Glitzerpulver')}: ${L('Janus head, the attack fizzles', 'Januskopf, der Angriff verpufft')}`});
    }
  });
  herb('Heilungssalbe', {
    cost: {}, when: ({combat}) => !fight(combat),
    hint: L('outside of fights, for you or the targeted hunter: the better of two elixir dice in LP', 'außerhalb von Kämpfen, für dich oder den markierten Jäger: das bessere von zwei Elixierwürfeln an Lep'),
    box: true,
    async effect({actor, who, notes}) {
      const rolled = Math.max(await api.elixirDice(1), await api.elixirDice(1));
      notes.push(`${label(who)}: +${await api.heal(who, rolled)} ${L('LP', 'Lep')}. ${await mh(who, actor)}`);
    }
  });
  herb('Notfallabsud', {
    box: 'self',
    when: ({actor}) => !api.isUsed(actor, 'Notfallabsud', 'combat'),
    hint: L('all your lasting influences go; your esprit stars are blank for the rest of the fight; once per fight', 'alle anhaltenden Einflüsse verschwinden; deine Espritsterne sind bis Kampfende leere Seiten; einmal pro Kampf'),
    async effect({actor, notes}) {
      await api.once(actor, 'Notfallabsud', 'combat');
      for (const [type, level] of Object.entries(A.influenceLevels(actor))) if (level > 0) await A.setInfluence(actor, type, 0);
      notes.push(`${L('All lasting influences removed. Esprit stars count as blank faces until the fight ends.', 'Alle anhaltenden Einflüsse entfernt. Espritsterne zählen bis Kampfende als leere Seite.')} ${await mh(actor)}`);
    }
  });
  herb('Irrwischkraut', {
    box: 'self',
    hint: L('from next round: Ini + an elixir die until the fight ends', 'ab der nächsten Runde: Ini + Elixierwürfel bis zum Kampfende'),
    async effect({actor, notes}) {
      notes.push(`${label(actor)}: Ini +${await api.elixirDice(1)} ${L('from the next round until the fight ends (only the last roll counts).', 'ab der nächsten Runde bis Kampfende (nur der letzte Wurf zählt).')} ${await mh(actor)}`);
    }
  });
  G.elixir('Zauberkraut', L('an elixir die of Quintessence', 'Elixierwürfel Quintessenz'), async (who, rolled, notes) => {
    notes.push(`${label(who)}: +${await api.gainResource(who, 'quintessenz', rolled)} ${resource('quintessenz')}`);
  });
  P('Wundtrank', {
    actions: ({actor, combat}) => (left(actor, 'Wundtrank') > 0 ? ['outerDamage', 'penaltyLevel'].map((type) => ({id: type, label: influence(type), cost: inFight(combat, {ap: 1}),
      hint: `${L('takes off an elixir die of levels (a 5 counts as 3)', 'baut Elixierwürfel Stufen ab (eine 5 zählt als 3)')} (${left(actor, 'Wundtrank')}×)`})) : null),
    async act({id, actor, notes}) {
      const why = noMagic(actor);
      if (why) {
        notes.push(why);
        return 'refund';
      }
      if (!(await api.consume(actor, 'Wundtrank'))) return;
      const rolled = Math.min(await api.elixirDice(1), 3);
      const level = num(A.influenceLevels(actor)[id]);
      const to = Math.max(0, level - rolled);
      if (to !== level) await A.setInfluence(actor, id, to);
      notes.push(`${influence(id)} ${level} → ${to}. ${await mh(actor)}`);
    }
  });
  G.poison('Hexengift', L('1 more damage per blood drop; on a blank the target loses a blood die of Hex instead', '1 Schaden mehr pro Blutstropfen; bei der leeren Seite verliert das Ziel stattdessen Blutwürfel Hex'), async ({actor, target, notes}) => {
    const rolled = await api.bloodDice(1);
    if (rolled > 0) {
      await api.damage(target, rolled, {type: 'normal', ignoreArmor: true, source: actor});
      notes.push(`+${rolled} ${L('damage to', 'Schaden bei')} ${label(target)}`);
    } else if (target.type === 'npcLeader') {
      const lost = Math.min(num(target.system.hex), await api.bloodDice(1));
      if (lost > 0) await api.gainHex(target, -lost);
      notes.push(`${label(target)}: −${lost} Hex`);
    } else notes.push(L('Blank face: no effect.', 'Leere Seite: keine Wirkung.'));
  });
  G.poison('Warzengift', L('blood drops become outer damage and penalty levels in turn', 'Blutstropfen werden abwechselnd äußere Schadensstufen und Malusstufen'), async ({target, notes}) => {
    const rolled = await api.bloodDice(1);
    const outer = Math.ceil(rolled / 2);
    const penalty = Math.floor(rolled / 2);
    const parts = [];
    if (outer > 0 && !G.shrugsOff(target, 'outerDamage')) parts.push(`${influence('outerDamage')} ${await api.addInfluence(target, 'outerDamage', outer)}`);
    if (penalty > 0 && !G.shrugsOff(target, 'penaltyLevel')) parts.push(`${influence('penaltyLevel')} ${await api.addInfluence(target, 'penaltyLevel', penalty)}`);
    notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(target)}: ${parts.join(', ') || L('no effect', 'keine Wirkung')}`);
  });
  G.projectile('Verhextes Wasser', L('blood die at the enemy\'s level or more: its immunities and resistances are lifted until the next round', 'Blutwürfel ab der Stufe des Gegners: seine Immunitäten und Resistenzen sind bis zur nächsten Runde aufgehoben'), async ({target, notes}) => {
    const rolled = await api.bloodDice(1);
    if (rolled >= mobLevel(target)) {
      await E.addEffect(target, '§Verhextes Wasser');
      notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${label(target)} ${L('loses all immunities and resistances until the next round begins.', 'verliert bis zum Beginn der nächsten Runde alle Immunitäten und Resistenzen.')}`);
    } else notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${L('no effect', 'keine Wirkung')}`);
  });
  P('§Verhextes Wasser', {
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Verhextes Wasser');
    }
  });
  P('Kräuteressenzen', {
    actions: ({actor, combat}) => (HERBS.some((h) => left(actor, h) > 0) ? HERBS.filter((h) => left(actor, h) > 0).map((h) => ({id: h, label: h, cost: inFight(combat, {ap: 1}), hint: L('burn it for 1 Idea', 'verbrennen für 1 Idee')})) : null),
    async act({id, actor, notes}) {
      if (!HERBS.includes(id) || !(await api.consume(actor, id))) return;
      notes.push(`+${await api.gainResource(actor, 'ideen', 1)} ${resource('ideen')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Hexenfeind                                                          */
  /* ------------------------------------------------------------------ */

  startGain('Erzfeind Hexen', 'ambition', () => (witchesPresent() ? 3 : 1));
  for (const power of ['Feindeskunde I', 'Feindeskunde II', 'Ambition des Bannbrechers', 'Bannbrecher I', 'Bannbrecher II', 'Brannbrecher I']) startGain(power, 'ambition');
  for (const power of ['Mariannenkunde I', 'Mariannenkunde II']) startGain(power, 'segnungen');

  P('Hexenjäger', {
    preDamage({side, ctx, actor, targetActor, opts, notes}) {
      if (side !== 'attacker' || !A.isHunter(actor) || ctx.kind !== 'attack' || !isWitch(targetActor)) return;
      // the AP cost of the weapon used: attacks that are powers have none
      const bonus = num(ctx.apCost);
      if (bonus < 1) return;
      opts.bonusDamage += bonus;
      notes.push(`${name('Hexenjäger')}: +${bonus} ${L('damage', 'Schaden')}`);
    }
  });

  P('Vielseitige Ambition', {
    actions: ({actor, combat}) => {
      const list = [{id: 'both', label: `${resource('coups')} + ${resource('ideen')}`, cost: inFight(combat, {ap: 1, coups: 1, ideen: 1})}];
      if (wounded(actor)) list.push({id: 'coup', label: resource('coups'), cost: inFight(combat, {ap: 1, coups: 1})}, {id: 'idea', label: resource('ideen'), cost: inFight(combat, {ap: 1, ideen: 1})});
      return list;
    },
    async act({actor, notes}) {
      notes.push(`+${await api.gainResource(actor, 'ambition', 1)} ${resource('ambition')}`);
    }
  });

  const espritWin = (power, skill, extra = () => {}) => P(power, {
    postRoll(args) {
      if (args.ctx.kind !== 'skill' || args.skillName !== skill) return;
      args.useEsprit(power);
      if (num(args.ctx.successes) < 5) return;
      args.ctx.extra.winOpposed = true;
      extra(args);
    }
  });
  espritWin('Geistiger Schutz', 'Geistesstärke');
  espritWin('Verhör', 'Redekunst', ({actor}) => api.gainResource(actor, 'ideen', 1));

  P('Infiltration', {
    postRoll({ctx, skillName, useEsprit}) {
      if ((ctx.kind === 'skill' && ['Heimlichkeit', 'Fingerfertigkeit'].includes(skillName)) || (ctx.kind === 'attack' && ctx.dialog?.insidious)) useEsprit('Infiltration');
    }
  });

  P('Das Gezücht herausfordern', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && attackerActor?.type === 'npcLeader' && summary.lepLost + summary.bufferLost > 0
      ? {id: 'Das Gezücht herausfordern', label: 'Das Gezücht herausfordern', cost: {}, hint: L('a blood die less damage', 'Blutwürfel weniger Schaden')} : null),
    async react({notes, reresolve}) {
      const rolled = await api.bloodDice(1);
      if (rolled < 1) notes.push(L('Blank face: no effect.', 'Leere Seite: keine Wirkung.'));
      else await reresolve({mods: {bonusDamage: -rolled}, spent: ['Das Gezücht herausfordern'], note: `${name('Das Gezücht herausfordern')}: −${rolled} ${L('damage', 'Schaden')}`});
    }
  });

  P('Hexenwerk durchkreuzen', {
    async hexSpent({actor, spender, notes}) {
      if (!(await api.once(actor, `Hexenwerk durchkreuzen:${spender?.id}`, 'round'))) return;
      const gained = await api.gainResource(actor, 'ambition', 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Hexenwerk durchkreuzen')}: +1 ${resource('ambition')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Professions                                                         */
  /* ------------------------------------------------------------------ */

  // Purgator
  P('Schriftgelehrter', {
    actions: ({combat}) => (fight(combat) ? ['segnungen', 'quintessenz', 'rage', 'ambition'].map((key) => ({id: key, label: resource(key), cost: {ap: 3}, roll: 'Akademisches Wissen',
      hint: L('one point per success, shared out evenly among all hunters', 'ein Punkt pro Erfolg, gleichmäßig auf alle Jäger verteilt')})) : null),
    async act({id, successes, notes}) {
      const hunters = api.combatants().hunters;
      const got = new Map();
      for (let i = 0; i < successes && hunters.length; i++) {
        const hunter = hunters[i % hunters.length];
        got.set(hunter, (got.get(hunter) ?? 0) + await api.gainResource(hunter, id, 1));
      }
      notes.push(`${successes} ${L('successes', 'Erfolge')}. ${[...got].map(([h, n]) => `${label(h)} +${n}`).join(', ')} ${resource(id)}`);
    }
  });

  // Okuluth
  P('Diener des Bösen kontrollieren', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 3}, roll: 'Mystisches Wissen', needs: 'mob', hint: L('one mob level of one kind per success changes sides; once per kind and fight', 'pro Erfolg wechselt eine Bandenstufe eines Typs die Seite; einmal pro Typ und Kampf')} : null),
    async act({actor, targets, successes, notes}) {
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      await clearMobs(targets, successes, {notes, source: 'Diener des Bösen kontrollieren', actor, done: L('Now mob friends at their level, until the conflict ends', 'Jetzt Bandenfreunde ihrer Stufe, bis der Konflikt endet')});
    }
  });
  P('Kraft aus Verderbnis', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Kraft aus Verderbnis', 'combat') ? ['rage', 'coups'].map((key) => ({id: key, label: resource(key), cost: {}, input: {min: 1, max: 5},
      hint: L('enter the number of your corruptions; once per fight', 'Zahl deiner Verderbnisse eingeben; einmal pro Kampf')})) : null),
    async act({id, actor, value, notes}) {
      if (!(await api.once(actor, 'Kraft aus Verderbnis', 'combat'))) return;
      await api.gainResource(actor, id, value, {overMax: true});
      notes.push(`+${value} ${resource(id)}`);
    }
  });

  // Investigator
  P('Verborgenes entdecken', {
    options: ({actor, mode, skillName}) => (mode === 'skill' && ['Aufmerksamkeit', 'Recherche'].includes(skillName) && res(actor, 'ideen') > 0
      ? {id: 'Verborgenes entdecken', label: 'Verborgenes entdecken', cost: {ideen: 1}, max: 1, hint: L('+5, counts as focusing', '+5, zählt als Fokussieren')} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && ['Aufmerksamkeit', 'Recherche'].includes(skillName) && chosen?.['Verborgenes entdecken'] ? 5 : 0)
  });
  P('Schwächen offenlegen', {
    actions: ({combat}) => ({cost: inFight(combat, {ap: 1, ideen: 1}), needs: 'npc', hint: L('the GM names the target\'s resistances, immunities and vulnerabilities', 'die HeXXenmeisterin nennt Resistenzen, Immunitäten und Anfälligkeiten des Ziels')}),
    act({targets, notes}) {
      const enemy = targets.find(isNpc);
      const traits = A.npcProfile(enemy).traits.filter((tr) => ['immunity', 'resistance', 'ethereal'].includes(tr.type) || /^(anfällig|vulnerable)/i.test(tr.name));
      notes.push(`${label(enemy)}: ${traits.length ? traits.map((tr) => `${name(tr.name)} (${tr.text})`).join('; ') : L('no resistances, immunities or vulnerabilities.', 'keine Resistenzen, Immunitäten oder Anfälligkeiten.')}`);
    }
  });
  P('Absichten durchschauen', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && summary.attack > 5 && !api.isUsed(actor, 'Absichten durchschauen')
      ? {id: 'Absichten durchschauen', label: 'Absichten durchschauen', cost: {ideen: 1}, hint: L('the successes drop to 5, once per round', 'die Erfolge sinken auf 5, einmal pro Runde')} : null),
    async react({actor, reresolve}) {
      await api.once(actor, 'Absichten durchschauen', 'round');
      await reresolve({successes: 5, spent: ['Absichten durchschauen'], note: `${name('Absichten durchschauen')}: ${L('successes reduced to 5', 'Erfolge auf 5 gesenkt')}`});
    }
  });

  // Feuerprediger
  P('Flammenexplosion', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 3}, needs: 'npc', hint: L('you are always hit as well, and one more hunter for every three enemies chosen', 'du selbst bist immer mitbetroffen, dazu ein weiterer Jäger je drei gewählte Gegner')} : null),
    async act({actor, targets, notes}) {
      const rolled = await api.elixirDice(1);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}`);
      await clearMobs(targets, rolled, {notes, source: 'Flammenexplosion', actor});
      for (const who of [...targets.filter((a) => alive(a)), actor]) {
        const amount = rolled + (G.vulnerable(who, /feuer|fire/i) ? 3 : 0);
        await api.damage(who, amount, {type: 'pain', source: actor});
        notes.push(`${label(who)}: ${amount} ${L('pain damage', 'Schmerzschaden')}`);
      }
    }
  });
  P('Reinigende Flammen', {
    actions: ({actor, combat}) => (Object.values(A.influenceLevels(actor)).some((v) => v > 0) && hasBox(actor, 'eh') ? {cost: inFight(combat, {ap: 1}), hint: L('cross off one EH box: your worst influence drops by a blood die', 'ein EH-Kästchen streichen: dein schlimmster Einfluss sinkt um einen Blutwürfel')} : null),
    async act({actor, notes}) {
      const rolled = await api.bloodDice(1);
      const levels = A.influenceLevels(actor);
      const type = Object.keys(levels).sort((a, b) => levels[b] - levels[a])[0];
      const to = Math.max(0, levels[type] - rolled);
      if (to !== levels[type]) await A.setInfluence(actor, type, to);
      notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${influence(type)} ${levels[type]} → ${to}. ${await pay(actor, 'eh')}`);
    }
  });
  P('Schutz vor den Elementen', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 1, ideen: 1}, hint: L('for you or the targeted hunter: pain damage from attacks and powers drops by a blood die until a blank falls', 'für dich oder den markierten Jäger: Schmerzschaden aus Angriffen und Kräften sinkt um einen Blutwürfel, bis die leere Seite fällt')} : null),
    async act({actor, targets, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      await E.addEffect(who, '§Schutz vor den Elementen');
      notes.push(`${label(who)}: ${L('protected against pain damage.', 'gegen Schmerzschaden geschützt.')}`);
    }
  });
  P('§Schutz vor den Elementen', {
    reactions: ({summary}) => (summary.damageType === 'pain' && summary.lepLost + summary.bufferLost > 0
      ? {id: '§Schutz vor den Elementen', label: 'Schutz vor den Elementen', cost: {}, hint: L('a blood die less pain damage; a blank ends the protection', 'Blutwürfel weniger Schmerzschaden; die leere Seite beendet den Schutz')} : null),
    async react({actor, notes, reresolve}) {
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        await E.removeEffect(actor, '§Schutz vor den Elementen');
        notes.push(L('Blank face: the protection ends.', 'Leere Seite: Der Schutz endet.'));
      } else await reresolve({mods: {bonusDamage: -rolled}, spent: ['§Schutz vor den Elementen'], note: `${name('Schutz vor den Elementen')}: −${rolled} ${L('pain damage', 'Schmerzschaden')}`});
    }
  });

  // Mariannen
  onFall('Zorn des Siegers', 'rage');
  onFall('Göttlicher Einfluss', 'segnungen');
  P('Feuer im Herzen', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Feuer im Herzen') && hasBox(actor, 'either') ? {cost: {}, hint: L('cross off one EH or MH box: 1 Rage, once per round', 'ein EH- oder MH-Kästchen streichen: 1 Rage, einmal pro Runde')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Feuer im Herzen', 'round');
      await api.gainResource(actor, 'rage', 1);
      notes.push(`+1 Rage. ${await pay(actor, 'either')}`);
    }
  });
  P('Wütender Ansturm', {
    options: ({mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName)
      ? {id: 'Wütender Ansturm', label: 'Wütender Ansturm', cost: {}, max: 1, hint: L('first melee attack this round against an enemy you have just bound: +3 and 1 Rage', 'erster Nahkampfangriff dieser Runde gegen einen neu gebundenen Gegner: +3 und 1 Rage')} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && MELEE.includes(skillName) && chosen?.['Wütender Ansturm'] ? 3 : 0),
    async preAttack({ctx, actor}) {
      if (num(ctx.dialog?.options?.['Wütender Ansturm'])) await api.gainResource(actor, 'rage', 1);
    }
  });
  P('Rasender Hieb', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'rage') > 0 ? {cost: {ap: 1, rage: 1}, needs: 'mob', hint: L('a mob bound to you is defeated; level 3 costs 2 Rage', 'ein an dich gebundener Bandengegner ist besiegt; Stufe 3 kostet 2 Rage')} : null),
    async act({actor, targets, notes}) {
      const mob = targets.find((m) => isMob(m) && alive(m));
      if (!mob) return;
      if (mobLevel(mob) >= 3) {
        if (res(actor, 'rage') < 1) {
          await api.gainResource(actor, 'rage', 1, {overMax: true});
          notes.push(L('A level 3 mob costs 2 Rage. Nothing is spent.', 'Ein Bandengegner der Stufe 3 kostet 2 Rage. Nichts wird verbraucht.'));
          return;
        }
        await api.changeResource(actor, 'rage', -1);
      }
      const ok = await api.defeatMob(mob, {source: 'Rasender Hieb', attackerActor: actor});
      notes.push(`${label(mob)}: ${ok ? L('defeated', 'besiegt') : L('not affected', 'nicht betroffen')}`);
    }
  });
  const smite = (power, {cost, base, baseAgainst, against, type = 'normal', after = async () => {}}) => ({
    cost, roll: 'Geistesstärke', needs: 'npc', power,
    async strike({actor, targets, successes}) {
      const enemy = targets.find(isNpc);
      await api.resolve(null, {
        kind: 'attack', name: power, successes, baseDamage: against(enemy) ? baseAgainst : base, damageType: type, ranged: null,
        effects: [], attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []
      }, actor, enemy, {defense: 0});
      await after({actor});
    }
  });
  const holy = smite('Heiliger Zorn', {cost: {ap: 2, rage: 1}, base: 5, baseAgainst: 8, against: (enemy) => G.vulnerable(enemy, /heilig|holy/i)});
  const holier = smite('Heiliger Zorn', {cost: {ap: 2, rage: 2}, base: 8, baseAgainst: 8, against: () => true});
  P('Heiliger Zorn', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'rage') > 0 ? [
      {id: 'strike', label: L('strike', 'zuschlagen'), cost: holy.cost, roll: holy.roll, needs: 'npc', hint: L('attack with Geistesstärke: base damage 5, or 8 against enemies vulnerable to holy damage', 'Angriff mit Geistesstärke: Grundschaden 5, gegen Anfällige für heiligen Schaden 8')},
      ...(res(actor, 'rage') > 1 ? [{id: 'vulnerable', label: L('strike as if it were vulnerable', 'zuschlagen, als wäre das Ziel anfällig'), cost: holier.cost, roll: holier.roll, needs: 'npc', hint: L('one more Rage: base damage 8 against any enemy', 'eine weitere Rage: Grundschaden 8 gegen jeden Gegner')}] : [])
    ] : null),
    act: (args) => (args.id === 'vulnerable' ? holier.strike(args) : holy.strike(args))
  });
  P('Verderben der Mariannen', {
    actions: ({actor, combat}) => (fight(combat) && wounded(actor) && !api.isUsed(actor, 'Verderben der Mariannen', 'combat') ? ['rage', 'segnungen'].map((key) => ({id: key, label: `5 ${resource(key)}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      if (!(await api.once(actor, 'Verderben der Mariannen', 'combat'))) return;
      await api.gainResource(actor, id, 5);
      notes.push(`+5 ${resource(id)}`);
    }
  });
  const neverEmpty = (power, key) => {
    const top = async ({actor, notes}) => {
      if (res(actor, key) > 0) return;
      await api.gainResource(actor, key, 1);
      notes.push(`${label(actor)} – ${name(power)}: +1 ${resource(key)}`);
    };
    P(power, {combatStart: top, combatEnd: top});
  };
  neverEmpty('Kirchenlehre', 'segnungen');
  neverEmpty('Adelige Ambitionen', 'ambition');
  neverEmpty('Adelige Ambition', 'ambition');

  // Freischaffender Hexenjäger
  P('Eigener Wille', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Eigener Wille') ? {cost: {ap: 1}, needs: 'mob', hint: L('a human mob of any level leaves the fight; 1 Ambition; once per round', 'ein menschlicher Bandengegner beliebiger Stufe verlässt den Kampf; 1 Ambition; einmal pro Runde')} : null),
    async act({actor, targets, notes}) {
      const mob = targets.find((m) => isMob(m) && alive(m));
      if (!mob) return;
      await api.once(actor, 'Eigener Wille', 'round');
      if (await api.defeatMob(mob, {source: 'Eigener Wille', attackerActor: actor})) {
        await api.gainResource(actor, 'ambition', 1);
        notes.push(`${label(mob)} ${L('leaves the fight.', 'verlässt den Kampf.')} +1 ${resource('ambition')}`);
      } else notes.push(`${label(mob)}: ${L('not affected', 'nicht betroffen')}`);
    }
  });
  P('Geistesschutz gegen Hexen', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && num(summary.influences?.penaltyLevel) > 0 && !api.isUsed(actor, 'Geistesschutz gegen Hexen')
      ? {id: 'Geistesschutz gegen Hexen', label: 'Geistesschutz gegen Hexen', cost: {ambition: 1}, hint: L('2 penalty levels less, once per round', '2 Malusstufen weniger, einmal pro Runde')} : null),
    async react({actor, summary, notes}) {
      await api.once(actor, 'Geistesschutz gegen Hexen', 'round');
      const level = num(A.influenceLevels(actor).penaltyLevel);
      const to = Math.max(0, level - Math.min(2, num(summary.influences.penaltyLevel)));
      await A.setInfluence(actor, 'penaltyLevel', to);
      notes.push(`${influence('penaltyLevel')} ${level} → ${to}`);
    }
  });
  const sworn = (power, effect, {cost, hint, bonus}) => P(power, {
    actions: ({combat}) => (fight(combat) ? {cost, needs: 'npc', hint} : null),
    async act({actor, targets, notes}) {
      const enemy = targets.find((a) => a.type === 'npcLeader') ?? targets.find(isNpc);
      await E.addEffect(actor, effect, {target: enemy.uuid});
      notes.push(`${label(enemy)}: ${hint}`);
    },
    rollBonus: (args) => {
      const mark = E.effectsOf(args.actor).find((e) => e.name === effect);
      return bonus({...args, marked: !!mark && args.target?.uuid === mark.target});
    }
  });
  sworn('Groll gegen Hexen', '§Groll gegen Hexen', {
    cost: {ap: 3}, hint: L('+2 on attacks against this enemy until the fight ends (against true witches you have it anyway)', '+2 auf Angriffe gegen diesen Gegner bis Kampfende (gegen wahre Hexen gilt es ohnehin)'),
    bonus: ({mode, target, marked}) => (mode === 'attack' && target && (marked || isWitch(target)) ? 2 : 0)
  });
  sworn('Urteil vollstrecken', '§Urteil vollstrecken', {
    cost: {ap: 2}, hint: L('+2 on melee attacks against this enemy until the fight ends', '+2 auf Nahkampfangriffe gegen diesen Gegner bis Kampfende'),
    bonus: ({mode, skillName, marked}) => (mode === 'attack' && MELEE.includes(skillName) && marked ? 2 : 0)
  });

  // Hexenrichter
  const verdict = smite('Schuldig!', {cost: {ap: 3}, base: 10, baseAgainst: 13, against: isWitch, type: 'pain', after: ({actor}) => E.removeEffect(actor, '§Schuld')});
  P('Schuldig!', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      const points = E.effectValue(actor, '§Schuld');
      if (points >= 8) return {id: 'judge', label: L('pass judgement', 'richten'), cost: verdict.cost, roll: verdict.roll, needs: 'npc', hint: L('attack with Geistesstärke: 10 pain damage as base, 13 against witches', 'Angriff mit Geistesstärke: 10 Schmerzschaden Grundschaden, 13 gegen Hexen')};
      return {id: 'note', label: `${L('note a guilt point', 'Schuldpunkt notieren')} (${points}/8)`, cost: {}, hint: L('whenever a leader attacks or uses a power', 'immer wenn ein Anführer angreift oder eine Kraft einsetzt')};
    },
    async act(args) {
      if (args.id === 'judge') return verdict.strike(args);
      const points = Math.min(8, E.effectValue(args.actor, '§Schuld') + 1);
      await E.addEffect(args.actor, '§Schuld', {value: points});
      args.notes.push(`${L('Guilt', 'Schuld')}: ${points}/8`);
      return undefined;
    }
  });

  // Vigilant
  const ambitionMove = (power, text) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? {cost: {ambition: 1}, hint: text} : null),
    act({notes}) {
      notes.push(text);
    }
  });
  ambitionMove('Kenne deinen Feind', L('All your melee attacks this round count as insidious.', 'Alle deine Nahkampfangriffe dieser Runde gelten als heimtückisch.'));
  ambitionMove('Auf Wiederschauen', L('You break away from one leader or from all mobs.', 'Du löst dich von einem Anführer oder von allen Bandengegnern.'));
  P('Politisches Geschick', {
    postRoll({ctx, actor, skillName}) {
      if (ctx.kind === 'skill' && skillName === 'Redekunst' && num(ctx.successes) > 0) api.gainResource(actor, 'ambition', 1);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Smaller effects of the roles and professions                        */
  /* ------------------------------------------------------------------ */

  /** pay, and the card says what happens: for effects whose result is a ruling at the table */
  const paid = (power, cost, text, {when = fight, needs = null, oncePer = null} = {}) => P(power, {
    actions: ({actor, combat}) => (when(combat) && Object.entries(cost).every(([k, v]) => k === 'ap' || res(actor, k) >= v) && !(oncePer && api.isUsed(actor, power, oncePer))
      ? {cost: inFight(combat, cost), hint: text, ...(needs ? {needs} : {})} : null),
    async act({actor, targets, notes}) {
      if (oncePer) await api.once(actor, power, oncePer);
      const who = needs ? targets.find((a) => (needs === 'hunter' ? A.isHunter(a) && a.uuid !== actor.uuid : isNpc(a))) : null;
      notes.push(`${who ? `${label(who)}: ` : ''}${text}`);
    }
  });
  paid('Macht des Glaubens', {segnungen: 1}, L('You ignore every penalty modifier this round, whatever its source.', 'Du ignorierst in dieser Kampfrunde alle Malus-Modifikatoren, gleich aus welcher Quelle.'));
  paid('Wider die Dunkelheit', {segnungen: 1}, L('ignores every penalty modifier this round.', 'ignoriert in dieser Kampfrunde alle Malus-Modifikatoren.'), {needs: 'hunter'});
  paid('Grimmiger Ruf', {rage: 1}, L('A free or moving enemy is bound to you; if you are full, let go of one enemy first.', 'Ein freistehender oder sich bewegender Gegner wird an dich gebunden; bist du voll, löse dich zuerst von einem Gegner.'));
  paid('Hexen-Nemesis', {ambition: 1}, L('Every esprit star rolled against you in this attack or power counts as a blank face (against witches; against any enemy while your LP are below 0).', 'Alle bei diesem Angriff oder dieser Kraft gegen dich gewürfelten Espritsterne zählen als leere Seite (gegen Hexen; bei Lep im Minus gegen alle Gegner).'));
  paid('Vermächtnis', {}, L('You leave the fight of your own will and take no corruption. Each comrade fills up one resource of their choice (Coups and Ideas to the base value, generated resources to 5).', 'Du scheidest freiwillig aus dem Kampf aus und erhältst keine Verderbnis. Jeder Gefährte füllt eine Ressource seiner Wahl auf (Coups und Ideen auf den Basiswert, generierte Ressourcen auf 5).'),
    {when: (combat) => fight(combat), oncePer: 'combat'});
  P('Arkanes Band lösen', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? {cost: {ap: 1, ambition: 1}, roll: 'Geistesstärke', hint: L('when a leader summons unnatural creatures: one mob level fewer per success', 'wenn ein Anführer widernatürliche Kreaturen beschwört: pro Erfolg eine Bandenstufe weniger')} : null),
    act({successes, notes}) {
      notes.push(`${successes} ${L('mob levels fewer are summoned.', 'Bandenstufen weniger werden herbeigerufen.')}`);
    }
  });
  for (const power of ['Blutmagie I', 'Blutmagie II']) {
    P(power, {
      async combatStart({actor, notes}) {
        notes.push(`${label(actor)} – ${name(power)}: ${(await api.boxes?.back?.(actor, 'mh', 1)) ?? L('reactivate one MH box.', 'reaktiviere ein MH-Kästchen.')}`);
      }
    });
  }
  P('Gesegnete Rage', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'segnungen') > 0 ? {costPer: {segnungen: 1}, input: {min: 1, max: res(actor, 'segnungen')}, hint: L('blessings you have just gained become Rage instead', 'gerade erhaltene Segnungen werden stattdessen zu Rage')} : null),
    async act({actor, value, notes}) {
      notes.push(`+${await api.gainResource(actor, 'rage', value)} Rage`);
    }
  });
  P('Resistenz gegen Hexenwerk', {
    async postDamage({side, actor, target, result, notes}) {
      if (side !== 'target' || !target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, 'Resistenz gegen Hexenwerk', 'combat'))) return;
      notes.push(`${label(actor)} – ${name('Resistenz gegen Hexenwerk')}: ${L('name one lasting influence. Until the fight ends it cannot rise above 2; lower it to 2 now if it is higher.', 'benenne einen anhaltenden Einfluss. Bis zum Kampfende steigt er nicht über 2; liegt er höher, senke ihn jetzt auf 2.')}`);
    }
  });
  P('Eingebung', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {}, needs: 'hunter', hint: L('once a day, in a quiet hour: 1 Idea for you and 1 for the targeted hunter', 'einmal am Tag, in einer ruhigen Stunde: 1 Idee für dich und 1 für den markierten Jäger')}),
    async act({actor, targets, notes}) {
      const other = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      notes.push(`${label(actor)} +${await api.gainResource(actor, 'ideen', 1)}, ${label(other)} +${await api.gainResource(other, 'ideen', 1)} ${resource('ideen')}`);
    }
  });
  P('Drahtzieher', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {}, hint: L('75 guilders: 1 Ambition for you or the targeted hunter, up to five times a day', '75 Gulden: 1 Ambition für dich oder den markierten Jäger, bis zu fünfmal am Tag')}),
    async act({actor, targets, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      notes.push(`${label(who)}: +${await api.gainResource(who, 'ambition', 1)} ${resource('ambition')}. ${L('Pay 75 guilders.', 'Zahle 75 Gulden.')}`);
    }
  });
  P('Habsburger Vermögen', {
    actions: ({actor, combat}) => (!fight(combat) && res(actor, 'ambition') > 0 ? {cost: {ambition: 1}, hint: L('whenever you get a downtime action: an elixir die × 10 guilders', 'immer wenn du eine Fza bekommst: Elixierwürfel × 10 Gulden')} : null),
    async act({notes}) {
      notes.push(`+${(await api.elixirDice(1)) * 10} ${L('guilders. The downtime action is not used up.', 'Gulden. Die Fza wird nicht verbraucht.')}`);
    }
  });
  P('Höheres Blutritual', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {fza: 1}, hint: L('one downtime action at a prepared place: all your LP and all EH and MH boxes come back', 'eine Fza an einem präparierten Ort: alle Lep sowie alle EH- und MH-Kästchen kehren zurück')}),
    async act({actor, notes}) {
      const healed = await api.heal(actor, 999);
      await api.boxes?.all?.(actor);
      notes.push(`+${healed} ${L('LP, and every EH and MH box is free again. Other hunters may join for a downtime action of their own and 1 Quintessence of yours each.', 'Lep, und alle EH- und MH-Kästchen sind wieder frei. Andere Jäger können sich für je eine eigene Fza und je 1 Quintessenz von dir anschließen.')}`);
    }
  });
  P('Erleuchtung', {
    actions: ({actor, combat}) => (fight(combat) ? null : (E.hasEffect(actor, '§Erleuchtung')
      ? {id: 'end', label: L('end (night\'s rest)', 'beenden (Nachtruhe)'), cost: {}}
      : {id: 'start', label: L('seek enlightenment', 'Erleuchtung suchen'), cost: {fza: 1}, hint: L('one downtime action: +1 on every test until your next night\'s rest', 'eine Fza: +1 auf alle Proben bis zu deiner nächsten Nachtruhe')})),
    async act({id, actor, notes}) {
      if (id === 'end') await E.removeEffect(actor, '§Erleuchtung');
      else await E.addEffect(actor, '§Erleuchtung', {keep: true});
      notes.push(id === 'end' ? L('The enlightenment has faded.', 'Die Erleuchtung ist verflogen.') : L('+1 on every test until your next night\'s rest.', '+1 auf alle Proben bis zu deiner nächsten Nachtruhe.'));
    }
  });
  P('§Erleuchtung', {rollBonus: () => 1});

  /* ------------------------------------------------------------------ */
  /*  White witches                                                       */
  /* ------------------------------------------------------------------ */

  // a state item with this name on the sheet turns on the people's special rule for esprit
  P('Weiße Hexe', {
    postRoll({ctx}) {
      const extra = Math.floor(num(ctx.esprit) / 2);
      if (ctx.espritUsed || extra < 1) return;
      ctx.successes = num(ctx.successes) + extra;
      ctx.espritUsed = true;
      ctx.notes.push(`${name('Weiße Hexe')}: ${ctx.esprit} esprit, +${extra}`);
    }
  });
  P('Hexengesicht', {
    actions: () => ({cost: {}, hint: L('put on the hag\'s face: a blood die of Rage; on three drops also 1 corruption', 'das Vettelgesicht anlegen: Blutwürfel Rage; bei drei Blutstropfen zusätzlich 1 Verderbnis')}),
    async act({actor, notes}) {
      const rolled = await api.bloodDice(1);
      const gained = await api.gainResource(actor, 'rage', rolled);
      notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: +${gained} Rage.${rolled >= 3 ? ` ${L('Note 1 corruption.', 'Notiere 1 Verderbnis.')}` : ''}`);
    }
  });
  const witchRoll = L('After using a witch power roll two blessing dice: two double successes and you are hunted.', 'Nach jeder Hexenkraft zwei Segnungswürfel werfen: Zeigen beide den Doppelerfolg, bist du gejagt.');
  P('Arkanes Leuchtfeuer', {
    actions: ({combat}) => (fight(combat) ? {cost: {}, roll: 'Mystisches Wissen', hint: L('when a hunter drops below 0 LP: sweeps mobs, weakens leaders, heals your allies, and you fall to −11 LP', 'wenn ein Jäger unter 0 Lep fällt: räumt Bandengegner ab, schwächt Anführer, heilt deine Gefährten, und du fällst auf −11 Lep')} : null),
    async act({actor, targets, successes, notes}) {
      const {hunters, mobs, leaders} = api.combatants();
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      if (successes > 0) {
        const chosen = targets.filter((m) => isMob(m) && alive(m));
        const order = [...chosen, ...mobs.filter((m) => !chosen.includes(m))];
        if (order.length) await clearMobs(order, successes, {notes, source: 'Arkanes Leuchtfeuer', actor, cost: () => 1});
        for (const leader of leaders) {
          const to = await api.addInfluence(leader, 'penaltyLevel', successes);
          const lost = Math.min(num(leader.system.hex), successes);
          if (lost > 0) await api.gainHex(leader, -lost);
          notes.push(`${label(leader)}: ${influence('penaltyLevel')} ${to}, −${lost} Hex`);
        }
        const healed = [];
        for (const hunter of hunters.filter((h) => h.uuid !== actor.uuid)) healed.push(`${label(hunter)} +${await api.heal(hunter, successes)}`);
        if (healed.length) notes.push(`${L('LP', 'Lep')}: ${healed.join(', ')}`);
      }
      await actor.update({'system.health.value': -11, 'system.power.value': 0});
      notes.push(`${label(actor)}: −11 ${L('LP, out of the fight. Your status changes to hunted.', 'Lep, aus dem Kampf ausgeschieden. Dein Status wechselt zu „Gejagt“.')}`);
    }
  });
  P('Den Tod besiegen', {
    actions: ({actor, combat}) => (res(actor, 'rage') > 0 ? {cost: inFight(combat, {ap: 2}), needs: 'hunter', hint: L('all your Rage: a hunter at −11 LP heals 2 LP per Rage; once per hunter and fight', 'deine gesamte Rage: ein Jäger auf −11 Lep heilt 2 Lep pro Rage; einmal pro Jäger und Kampf')} : null),
    async act({actor, targets, notes}) {
      const patient = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      const rage = res(actor, 'rage');
      if (!patient || rage < 1 || !(await api.once(actor, `Den Tod besiegen:${patient.id}`, 'combat'))) {
        notes.push(L('Not possible (again) for this hunter.', 'Bei diesem Jäger nicht (noch einmal) möglich.'));
        return;
      }
      await api.changeResource(actor, 'rage', -rage);
      notes.push(`${label(patient)}: +${await api.heal(patient, rage * 2)} ${L('LP, back in the fight.', 'Lep, wieder handlungsfähig.')} −${rage} Rage. ${witchRoll}`);
    }
  });
  P('Geweihte Natur', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'rage') > 0 && !api.isUsed(actor, 'Geweihte Natur', 'combat') ? {cost: {rage: 1}, hint: L('at Ini 0: one environment effect does the hunters no harm next round; once per fight', 'in Ini 0: ein Umgebungseffekt schadet den Jägern in der nächsten Runde nicht; einmal pro Kampf')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Geweihte Natur', 'combat');
      notes.push(`${L('One environment effect of your choice has no drawbacks for the hunters in the next round.', 'Ein Umgebungseffekt deiner Wahl hat in der nächsten Runde keine Nachteile für die Jäger.')} ${witchRoll}`);
    }
  });
  P('Kraft der Erde', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {fza: 1}, input: {min: 0, max: 5}, hint: L('one downtime action in natural surroundings: Rage to 5; enter your corruption for the buffer LP of the next fight', 'eine Fza in natürlicher Umgebung: Rage auf 5; gib deine Verderbnis für die Puffer-Lep des nächsten Kampfes ein')}),
    async act({actor, value, notes}) {
      await api.gainResource(actor, 'rage', 5);
      const buffer = Math.min(10, num(value) * 2);
      notes.push(`Rage ${res(actor, 'rage')}. ${L('Start the next fight with', 'Beginne den nächsten Kampf mit')} ${buffer} ${L('buffer LP.', 'Puffer-Lep.')} ${witchRoll}`);
    }
  });
  P('Mächtige Heilung', {
    actions: ({actor, combat}) => {
      const boxes = api.boxes?.free?.(actor, 'eh') ?? 0;
      return {cost: inFight(combat, {ap: 2}), roll: 'Mystisches Wissen', ...(boxes ? {mod: boxes} : {}), hint: L(`all your remaining EH boxes are crossed off (${boxes}), +1 on the test for each: you lose the successes in LP, every comrade heals as much`, `alle verbliebenen EH-Kästchen werden gestrichen (${boxes}), +1 auf die Probe für jedes: du verlierst die Erfolge an Lep, jeder Gefährte heilt ebenso viel`)};
    },
    async act({actor, successes, notes}) {
      const boxes = api.boxes?.free?.(actor, 'eh') ?? 0;
      if (boxes) await api.boxes.cross(actor, 'eh', boxes);
      if (successes > 0) await actor.update({'system.health.value': num(actor.system.health?.value) - successes});
      const healed = [];
      for (const hunter of api.combatants().hunters.filter((h) => h.uuid !== actor.uuid)) healed.push(`${label(hunter)} +${await api.heal(hunter, successes)}`);
      notes.push(`${label(actor)}: −${successes} ${L('LP', 'Lep')}. ${healed.join(', ')} ${witchRoll}`);
    }
  });
  P('Wurzelranken', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'rage') > 0 && !api.isUsed(actor, 'Wurzelranken')
      ? [['penaltyLevel', L('hold', 'festhalten')], ['outerDamage', L('strangle', 'würgen')], ['mixed', L('both in turn', 'beides abwechselnd')]].map(([id, text]) => ({
        id, label: text, cost: {ap: 2, rage: 1}, roll: 'Mystisches Wissen', needs: 'npc',
        hint: L('leader: successes minus its leader level become levels; mob: loses successes + 4 LP; once per round', 'Anführer: Erfolge minus As werden Stufen; Bandengegner: verliert Erfolge + 4 Lep; einmal pro Runde')
      })) : null),
    async act({id, actor, targets, successes, notes}) {
      await api.once(actor, 'Wurzelranken', 'round');
      const enemy = targets.find(isNpc);
      if (isMob(enemy)) {
        await api.damage(enemy, successes + 4, {type: 'pain', source: actor});
        notes.push(`${label(enemy)}: −${successes + 4} ${L('LP', 'Lep')}. ${witchRoll}`);
        return;
      }
      // As is the leader level, not the armour
      const levels = Math.max(0, successes - mobLevel(enemy));
      const penalty = id === 'penaltyLevel' ? levels : (id === 'mixed' ? Math.ceil(levels / 2) : 0);
      const outer = levels - penalty;
      const parts = [];
      if (penalty > 0) parts.push(`${influence('penaltyLevel')} ${await api.addInfluence(enemy, 'penaltyLevel', penalty)}`);
      if (outer > 0) parts.push(`${influence('outerDamage')} ${await api.addInfluence(enemy, 'outerDamage', outer)}`);
      notes.push(`${label(enemy)}: ${parts.join(', ') || L('no effect', 'keine Wirkung')}. ${witchRoll}`);
    }
  });
  P('Tiere beschwören', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'rage') > 0 && !api.isUsed(actor, 'Tiere beschwören', 'combat')
      ? {cost: {ap: 2, rage: 1}, roll: 'Mystisches Wissen', hint: L('one level of mob friends per success; once per conflict', 'pro Erfolg eine Stufe Bandenfreunde; einmal pro Konflikt')} : null),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Tiere beschwören', 'combat');
      await api.gear.friends?.add(actor, {source: 'Tiere beschwören', name: 'Tiere beschwören', level: 1, count: successes, until: 'fight'});
      notes.push(`${successes} ${L('levels of mob friends (animals of your choice) until the fight ends.', 'Stufen Bandenfreunde (Tiere deiner Wahl) bis zum Ende des Kampfes.')} ${witchRoll}`);
    },
    async postDamage({side, actor, target, result, notes}) {
      if (side !== 'target' || !target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (api.isUsed(actor, 'Tiere beschwören', 'combat') || !(await api.once(actor, 'Tiere beschwören', 'combat'))) return;
      notes.push(`${label(actor)} – ${name('Tiere beschwören')}: ${L('the power goes off by itself, without Rage. Roll Mystisches Wissen: one level of mob friends per success.', 'die Kraft löst von selbst aus, ohne Rage. Würfle Mystisches Wissen: pro Erfolg eine Stufe Bandenfreunde.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Items                                                               */
  /* ------------------------------------------------------------------ */

  const amulet = {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.opposed && summary.hit && !api.isUsed(actor, 'Schutzamulett', 'combat')
      ? {id: 'Schutzamulett', label: 'Schutzamulett', cost: {}, hint: L('against a true witch\'s power: two blood dice, 5 or more drops annul it', 'gegen die Kraft einer wahren Hexe: zwei Blutwürfel, ab 5 Blutstropfen ist sie annulliert')} : null),
    async react({actor, notes, reresolve}) {
      const rolled = await api.bloodDice(2);
      const need = api.hasPower(actor, 'Le Génie et Le Trésor du Vieillard des Pyramides') ? 4 : 5;
      if (rolled < need) {
        notes.push(`${rolled} ${L('blood drops: not enough.', 'Blutstropfen: nicht genug.')}`);
        return;
      }
      await api.once(actor, 'Schutzamulett', 'combat');
      await reresolve({successes: 0, spent: ['Schutzamulett'], note: `${name('Schutzamulett')}: ${rolled} ${L('blood drops, the power is annulled. The amulet is spent until your next downtime.', 'Blutstropfen, die Kraft ist annulliert. Das Amulett ist bis zu deiner nächsten Fza kraftlos.')}`});
    }
  };
  P('Schutzamulett', amulet);
  P('Schutzamulett (Hexen)', amulet);
  P('De Occulta Philosophia', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Mystisches Wissen' ? 1 : 0)});
  for (const book of ['Malleus Maleficarum', 'Malleus Maleficarum („Hexenhammer“)', 'Hexenhammer']) {
    P(book, {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Redekunst' ? 2 : 0)});
  }
}
