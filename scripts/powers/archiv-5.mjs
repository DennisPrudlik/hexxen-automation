/**
 * Archiv des Wächterbundes V (first edition, converted to the second): the professions Bukanier, Smutje and
 * Shantyman, the two post variants (Postreiter, Postwächter), the enemy traits that are new in the volume, and
 * the environment effects of its adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Conversion: Wissensgebiete is rolled as Akademisches Wissen, Land und Leute as Praktisches Wissen, Erkennen
 * as Recherche, Reflexe as Ausweichen.
 *
 * Simplifications:
 * - A meal is cooked for the hunters targeted when the cook rolls; the successes are a store on the cook, who
 *   serves them from the action panel. A course that brings a box back frees it on the sheet.
 * - A shanty moves the singers' initiative for the round and puts it back when the next round starts.
 * - The skill of Shanty der Fertigkeit is agreed at the table: singers tick a box in the roll dialog.
 * - Bonds are not tracked: Ablenkung is a counter in the roll dialog, Wegreißen is known by name only.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const GUNS = ['Musketen', 'Pistolen'];
const COOKING = ['Akademisches Wissen', 'Praktisches Wissen', 'Wissensgebiete', 'Land und Leute'];
const RESCUE = ['Akrobatik', 'Aufmerksamkeit', 'Erste Hilfe', 'Geistesstärke', 'Heimlichkeit', 'Muskelspiel', 'Praktisches Wissen', 'Redekunst', 'Ausweichen'];

export function registerArchiv5(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, groupEffect, setGroupEffect, jz, leadHunter, running, hasTrait, byUuid, end, env} = T;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const lep = (actor) => num(actor?.system?.health?.value);
  const apLeft = (actor) => num(actor?.system?.encounter?.ap?.remaining);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const gm = () => L('GM', 'HeXXenmeisterin');
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const kindText = (actor) => `${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`;
  const halfDead = (actor) => isNpc(actor) && /halbtot|half-?dead|zombi/i.test(kindText(actor));
  const traitText = (actor, trait) => String(A.npcProfile(actor).traits.find((tr) => String(tr.name).startsWith(trait))?.text ?? '');
  const giveAp = (actor, n) => actor.update({'system.encounter.ap.remaining': apLeft(actor) + n});
  /** move a hunter in the order of this round; the old place comes back when the next round starts */
  const setIni = async (actor, value) => {
    const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
    if (!combatant || combatant.initiative === null || combatant.initiative === undefined) return;
    if (!E.hasEffect(actor, '§Ini verändert')) await E.addEffect(actor, '§Ini verändert', {base: Number(combatant.initiative)});
    await game.combat.setInitiative(combatant.id, value);
  };
  P('§Ini verändert', {
    async roundStart({actor}) {
      const moved = effectOf(actor, '§Ini verändert');
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      await E.removeEffect(actor, '§Ini verändert');
      if (moved && combatant && Number.isFinite(Number(moved.base))) await game.combat.setInitiative(combatant.id, Number(moved.base));
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Bukanier                                                            */
  /* ------------------------------------------------------------------ */

  P('Tod von oben', {
    actions: ({actor, combat}) => (E.hasEffect(actor, '§Erhöhte Position')
      ? {id: 'perch', label: L('come down', 'die erhöhte Position verlassen'), cost: {}}
      : {id: 'perch', label: L('climb to a raised position', 'eine erhöhte Position einnehmen'), cost: fight(combat) ? {ap: 2} : {}, hint: L('+2 on attacks with muskets and pistols; swaying ground and wind no longer count; not on open ground', '+2 auf Angriffe mit Musketen und Pistolen; schwankender Boden und Wind zählen nicht mehr; nicht auf freier Fläche')}),
    async act({id, actor, notes}) {
      if (id !== 'perch') return;
      if (E.hasEffect(actor, '§Erhöhte Position')) await E.removeEffect(actor, '§Erhöhte Position');
      else await E.addEffect(actor, '§Erhöhte Position', {});
      notes.push(`${label(actor)}: ${E.hasEffect(actor, '§Erhöhte Position') ? L('is up high. An enemy that cannot fly gives up an action to reach you.', 'ist oben. Ein Gegner, der nicht fliegen kann, opfert eine Handlung, um dich zu erreichen.') : L('is back on the ground.', 'ist wieder am Boden.')}`);
    }
  });
  P('§Erhöhte Position', {
    rollBonus: ({mode, skillName}) => (mode === 'attack' && GUNS.includes(skillName) ? 2 : 0)
  });

  P('Kugeln der Macht', {
    actions: ({actor, combat}) => (fight(combat) && !E.hasEffect(actor, '§Kugeln der Macht')
      ? {id: 'bullets', cost: {ap: 2}, hint: L('for the rest of the fight +2 on attacks with muskets and pistols against unnatural and half-dead creatures', 'für den Rest des Kampfes +2 auf Angriffe mit Musketen und Pistolen gegen widernatürliche und halbtote Wesen')} : null),
    async act({id, actor, notes}) {
      if (id !== 'bullets') return;
      await E.addEffect(actor, '§Kugeln der Macht', {});
      notes.push(`${label(actor)}: ${L('the bullets carry power.', 'die Kugeln tragen Macht in sich.')}`);
    }
  });
  P('§Kugeln der Macht', {
    rollBonus: ({mode, skillName, target}) => (mode === 'attack' && GUNS.includes(skillName) && target && (unnatural(target) || halfDead(target)) ? 2 : 0)
  });
  P('Überleben in der Wildnis', {});

  /* ------------------------------------------------------------------ */
  /*  Smutje                                                              */
  /* ------------------------------------------------------------------ */

  const stock = (cook) => E.effectValue(cook, '§Kocherfolge');
  const pool = (cook) => Math.max(0, ...COOKING.map((skillName) => {
    const skill = [...(cook.items ?? [])].find((i) => i.name === skillName);
    return skill ? num(skill.system?.value) + num(cook.system?.attributes?.[String(skill.system?.attribute ?? '').toUpperCase()]?.value) : 0;
  }));
  const dish = async (cook, successes, targets, notes) => {
    const diners = (targets ?? []).filter((a) => A.isHunter(a) && a.uuid !== cook.uuid).length;
    const cooked = Math.max(num(successes), diners);
    if (cooked < 1) {
      notes.push(`${label(cook)}: ${L('the pot stays empty.', 'der Topf bleibt leer.')}`);
      return;
    }
    await E.addEffect(cook, '§Kocherfolge', {value: cooked, served: {}, keep: true});
    notes.push(`${label(cook)}: ${many(cooked, L('cooking success', 'Kocherfolg'), L('cooking successes', 'Kocherfolge'))}${cooked > num(successes) ? L(' (the least a cook brings to the table for this many)', ' (das Mindeste, was ein Koch für so viele auf den Tisch bringt)') : ''} – ${L('serve them from the action panel.', 'teile sie über die Aktionsleiste aus.')}`);
  };
  P('Kochkunst', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'cook', label: L('cook a meal for the targeted hunters', 'eine Mahlzeit für die markierten Jäger kochen'), cost: {}, roll: COOKING, hint: L('a downtime action (with Schnelle Küche once a day for 1 Idea instead); never fewer successes than hunters at the table besides you', 'eine Freizeitaktion (mit Schnelle Küche einmal am Tag stattdessen 1 Idee); nie weniger Erfolge als Jäger außer dir am Tisch')},
      ...(api.hasPower(actor, 'Frische Zutaten') ? [{id: 'cook:fresh', label: L('cook with fresh ingredients', 'mit frischen Zutaten kochen'), cost: {ideen: 1}, roll: COOKING, mod: 5, hint: L('+5; counts as focusing', '+5; zählt als Fokussierung')}] : []),
      ...(api.hasPower(actor, 'Gesegnete Mahlzeit') ? [{id: 'cook:blessed', label: `${name('Gesegnete Mahlzeit')} (${pool(actor)})`, cost: {ideen: 2}, hint: L('once a day, no roll: every die of your pool is a success; not together with Konservieren', 'einmal am Tag, kein Wurf: jeder Würfel deines Vorrats ist ein Erfolg; nicht zusammen mit Konservieren')}] : []),
      ...(api.hasPower(actor, 'Meisterkoch') ? [{id: 'cook:master', label: `${name('Meisterkoch')} (${pool(actor)})`, cost: {ideen: 2}, hint: L('only in a kitchen or galley, no roll: as many successes as your pool has dice', 'nur in einer Küche oder Kombüse, kein Wurf: so viele Erfolge, wie dein Vorrat Würfel hat')}] : [])
    ]),
    async act({id, actor, targets, successes, notes}) {
      if (id === 'cook' || id === 'cook:fresh') await dish(actor, successes, targets, notes);
      else if (id === 'cook:blessed' || id === 'cook:master') await dish(actor, pool(actor), targets, notes);
    }
  });
  const COURSES = [
    ['coups', (cook) => 1, (cook) => `${api.hasPower(cook, 'Gehobene Verpflegung') ? 2 : 1} Coup${api.hasPower(cook, 'Gehobene Verpflegung') ? 's' : ''}`],
    ['ideen', (cook) => 1, (cook) => (api.hasPower(cook, 'Gehobene Verpflegung') ? L('2 Ideas', '2 Ideen') : L('1 Idea', '1 Idee'))],
    ['eh', (cook) => (api.hasPower(cook, 'Schiffssanitäter') ? 1 : 3), () => L('an EH box again', 'ein EH-Kästchen wieder')],
    ['mh', (cook) => (api.hasPower(cook, 'Schiffssanitäter') ? 2 : 0), () => L('an MH box again', 'ein MH-Kästchen wieder')],
    ['elixir', (cook) => (api.hasPower(cook, 'Konservieren') ? 1 : 0), () => L('preserved as an elixir', 'als Elixier konserviert')]
  ];
  P('§Kocherfolge', {
    actions: ({actor, combat}) => (fight(combat) || stock(actor) < 1 ? null : [
      ...COURSES.filter(([, price]) => price(actor) > 0 && price(actor) <= stock(actor)).map(([key, price, text]) => ({id: `serve:${key}`, label: `${text(actor)} (${price(actor)} ${L('of', 'von')} ${stock(actor)})`, cost: {}, hint: key === 'elixir' ? L('an elixir you or another hunter can make', 'ein Elixier, das du oder ein anderer Jäger herstellen kann') : L('for the targeted hunter, else for you; each course once per hunter and meal', 'für den markierten Jäger, sonst für dich; jeder Gang einmal pro Jäger und Mahlzeit')})),
      {id: 'serve:done', label: L('clear the table', 'den Tisch abräumen'), cost: {}}
    ]),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('serve:') || stock(actor) < 1) return;
      if (id === 'serve:done') {
        await E.removeEffect(actor, '§Kocherfolge');
        notes.push(`${label(actor)}: ${L('the meal is over.', 'die Mahlzeit ist vorbei.')}`);
        return;
      }
      const course = COURSES.find(([key]) => id === `serve:${key}`);
      const price = course ? course[1](actor) : 0;
      if (!course || price < 1 || price > stock(actor)) return;
      const who = course[0] === 'elixir' ? actor : (hunterIn(targets, actor) ?? actor);
      const served = {...(effectOf(actor, '§Kocherfolge')?.served ?? {})};
      const had = served[who.id] ?? [];
      if (course[0] !== 'elixir' && had.includes(course[0])) {
        notes.push(`${label(who)}: ${L('has had that course from this meal already.', 'hatte diesen Gang bei dieser Mahlzeit bereits.')}`);
        return;
      }
      if (course[0] !== 'elixir') served[who.id] = [...had, course[0]];
      const left = stock(actor) - price;
      if (left > 0) await E.addEffect(actor, '§Kocherfolge', {value: left, served, keep: true});
      else await E.removeEffect(actor, '§Kocherfolge');
      const double = api.hasPower(actor, 'Gehobene Verpflegung') ? 2 : 1;
      let line;
      if (course[0] === 'coups') line = `+${await api.gainResource(who, 'coups', double, {overMax: true})} Coups`;
      else if (course[0] === 'ideen') line = `+${await api.gainResource(who, 'ideen', double, {overMax: true})} ${L('Ideas', 'Ideen')}`;
      else if (course[0] === 'elixir') line = L('one elixir of your choice – add it to a sheet.', 'ein Elixier nach Wahl – trage es auf einem Bogen ein.');
      else line = await api.boxes.back(who, course[0], 1);
      notes.push(`${label(who)}: ${line} (${many(left, L('cooking success', 'Kocherfolg'), L('cooking successes', 'Kocherfolge'))} ${L('left', 'übrig')})`);
    }
  });
  for (const plain of ['Mahlzeit', 'Frische Zutaten', 'Schnelle Küche', 'Schiffssanitäter', 'Konservieren', 'Gesegnete Mahlzeit', 'Kochkunde I', 'Kochkunde II', 'Meisterkoch', 'Gehobene Verpflegung']) P(plain, {});

  P('Kräfte aufsparen', {
    async combatStart({actor}) {
      await E.addEffect(actor, '§Kräfte aufsparen', {list: api.combatants().hunters.filter((h) => lep(h) >= 0).map((h) => h.uuid), keep: true});
    },
    async combatEnd({actor, notes}) {
      const list = effectOf(actor, '§Kräfte aufsparen')?.list ?? [];
      await E.removeEffect(actor, '§Kräfte aufsparen');
      for (const uuid of list) {
        const hunter = await byUuid(uuid);
        if (!hunter || lep(hunter) >= -1) continue;
        const to = Math.ceil(lep(hunter) / 2);
        await hunter.update({'system.health.value': to});
        notes.push(`${label(hunter)} – ${name('Kräfte aufsparen')}: ${L('LP', 'Lep')} ${to}`);
      }
    }
  });
  P('§Kräfte aufsparen', {});

  P('Kampfunterstützung', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Kampfunterstützung', 'round')
      ? {id: 'pan', label: L('the targeted hunter gains 1 AP', 'der markierte Jäger erhält 1 Ap'), cost: {ap: 2}, needs: 'hunter', hint: L('to be used at once; once a round', 'sofort zu verwenden; einmal pro Runde')} : null),
    async act({id, actor, targets, notes}) {
      const who = hunterIn(targets, actor);
      if (id !== 'pan' || !who) return;
      await api.once(actor, 'Kampfunterstützung', 'round');
      await giveAp(who, 1);
      notes.push(`${label(who)}: +1 ${L('AP – use it now.', 'Ap – sofort einsetzen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Shantyman                                                           */
  /* ------------------------------------------------------------------ */

  const SHANTIES = ['Shanty des Gleichklangs', 'Shanty der Fertigkeit', 'Shanty der Moral', 'Shanty der Unterstützung', 'Shanty des Schutzes', 'Finales Shanty'];
  const HINT = {
    'Shanty des Gleichklangs': () => L('singers act at Ini 10 instead of 1, without delaying', 'Sänger handeln in Ini 10 statt 1, ohne zu verzögern'),
    'Shanty der Fertigkeit': () => L('name a skill: singers have +3 on it this round (a box in the roll dialog)', 'nenne eine Fertigkeit: Sänger haben in dieser Runde +3 darauf (Kästchen im Würfeldialog)'),
    'Shanty der Moral': () => L('singers may cross off an MH box and roll to shed this influence', 'Sänger dürfen ein MH-Kästchen streichen und für diesen Einfluss eine Reduzierungsprobe würfeln'),
    'Shanty der Unterstützung': () => L('each singer may pass 1 AP to another singer; nobody receives more than 1', 'jeder Sänger darf 1 Ap an einen anderen Sänger abgeben; niemand erhält mehr als 1'),
    'Shanty des Schutzes': () => L('3 buffer LP for every singer', '3 Puffer-Lep für jeden Sänger'),
    'Finales Shanty': () => L('every singer heals an elixir die of LP without a box; then the song is sung out for this fight', 'jeder Sänger heilt Elixierwürfel Lep ohne Kästchen; danach ist das Lied für diesen Kampf ausgesungen')
  };
  const shanty = () => groupEffect('§Shanty');
  const sungNow = (combat) => num(shanty()?.sung) === round(combat) && !!shanty();
  const known = (actor) => {
    const own = SHANTIES.filter((s) => api.hasPower(actor, s) || (s === 'Shanty der Moral' && api.hasPower(actor, 'Shanty des Austauschs')));
    return own.length ? own : (effectOf(actor, '§Shantyman')?.shanties ?? []);
  };
  /** what a singer gets for joining in */
  const chorus = async (song, hunter, notes) => {
    await setIni(hunter, song.kind === 'Shanty des Gleichklangs' ? 10.1 : 1.1);
    if (song.kind === 'Shanty der Fertigkeit') await E.addEffect(hunter, '§Shanty der Fertigkeit', {value: num(song.sung)});
    else if (song.kind === 'Shanty der Moral') notes.push(`${label(hunter)}: ${L(`may cross off an MH box and roll to shed ${influence(song.influence)} now.`, `darf jetzt ein MH-Kästchen streichen und eine Reduzierungsprobe für ${influence(song.influence)} würfeln.`)}`);
    else if (song.kind === 'Shanty des Schutzes') notes.push(`${label(hunter)}: +${await api.addBuffer(hunter, 3)} ${L('buffer LP', 'Puffer-Lep')}`);
    else if (song.kind === 'Finales Shanty') notes.push(`${label(hunter)}: +${await api.heal(hunter, await api.elixirDice(1))} ${L('LP', 'Lep')}`);
  };
  const shantyActions = ({actor, combat}) => {
    if (!fight(combat) || sungNow(combat) || groupEffect('§Lied ausgesungen')) return null;
    return known(actor).flatMap((song) => (song === 'Shanty der Moral'
      ? LASTING.map((type) => ({id: `shanty:${song}:${type}`, label: `${name(song)}: ${influence(type)}`, cost: {ideen: 1}, hint: HINT[song]()}))
      : [{id: `shanty:${song}`, label: name(song), cost: {ideen: 1}, hint: HINT[song]()}]));
  };
  const intone = async ({id, actor, combat, notes}) => {
    if (!String(id).startsWith('shanty:') || sungNow(combat) || groupEffect('§Lied ausgesungen')) return;
    const [, kind, type] = String(id).split(':');
    if (!known(actor).includes(kind)) return;
    const song = {name: '§Shanty', kind, sung: round(combat), by: actor.uuid, singers: [actor.uuid], gifted: [], influence: type ?? null};
    await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Shanty'), song]);
    // after the last song nobody intones another one in this fight, whoever led it
    if (kind === 'Finales Shanty') await E.addCombatEffect({name: '§Lied ausgesungen'});
    notes.push(`${label(actor)} – ${name(kind)}: ${HINT[kind]()}. ${L('Whoever joins in acts at the end of the round with the singer – action panel.', 'Wer einstimmt, handelt am Ende der Runde mit dem Sänger – Aktionsleiste.')}`);
    await chorus(song, actor, notes);
  };
  P('Shantymeister', {
    actions: (args) => [
      ...(shantyActions(args) ?? []),
      ...(fight(args.combat) && api.hasPower(args.actor, 'Neuer Shantyman') ? [{id: 'deputy', label: L('the targeted hunter leads the shanties', 'der markierte Jäger stimmt die Shantys an'), cost: {ideen: 1}, needs: 'hunter'}] : [])
    ],
    async act(args) {
      if (args.id === 'deputy') {
        const who = hunterIn(args.targets, args.actor);
        if (!who) return;
        await E.addEffect(who, '§Shantyman', {shanties: known(args.actor)});
        args.notes.push(`${label(who)}: ${L('can intone the shanties from now on.', 'kann fortan die Shantys anstimmen.')}`);
        return;
      }
      await intone(args);
    }
  });
  P('§Shantyman', {actions: shantyActions, act: intone});
  P('§Shanty', {
    actions: ({actor, combat}) => {
      const song = shanty();
      if (!fight(combat) || !song || !sungNow(combat)) return null;
      const singing = (song.singers ?? []).includes(actor.uuid);
      return [
        ...(singing ? [] : [{id: 'sing', label: `${L('join in', 'einstimmen')}: ${name(song.kind)}`, cost: {}, hint: HINT[song.kind]()}]),
        ...(singing && song.kind === 'Shanty der Unterstützung' && !api.isUsed(actor, 'Shanty-Ap', 'round') ? [{id: 'pass', label: L('pass 1 AP to the targeted singer', '1 Ap an den markierten Sänger abgeben'), cost: {ap: 1}, needs: 'hunter'}] : [])
      ];
    },
    async act({id, actor, targets, combat, notes}) {
      const song = shanty();
      if (!song || !sungNow(combat)) return;
      if (id === 'sing' && !(song.singers ?? []).includes(actor.uuid)) {
        await setGroupEffect('§Shanty', (e) => ({...e, singers: [...(e.singers ?? []), actor.uuid]}));
        notes.push(`${label(actor)}: ${L('joins in.', 'stimmt ein.')}`);
        await chorus(song, actor, notes);
      } else if (id === 'pass') {
        const who = hunterIn(targets, actor);
        const refund = async (why) => {
          await giveAp(actor, 1);
          notes.push(`${why} ${L('The AP is kept.', 'Der Ap bleibt erhalten.')}`);
        };
        if (!who || !(song.singers ?? []).includes(who.uuid)) return refund(L('Target a hunter who sings along.', 'Markiere einen Jäger, der mitsingt.'));
        if ((song.gifted ?? []).includes(who.uuid)) return refund(`${label(who)}: ${L('has been given an AP already.', 'hat bereits einen Ap erhalten.')}`);
        await api.once(actor, 'Shanty-Ap', 'round');
        await setGroupEffect('§Shanty', (e) => ({...e, gifted: [...(e.gifted ?? []), who.uuid]}));
        await giveAp(who, 1);
        notes.push(`${label(who)}: +1 ${L('AP', 'Ap')}`);
      }
      return undefined;
    },
    async roundStart({actor}) {
      if (leadHunter(actor) && shanty()) await E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Shanty'));
    }
  });
  P('§Lied ausgesungen', {});
  P('§Shanty der Fertigkeit', {
    options: ({actor}) => (E.effectValue(actor, '§Shanty der Fertigkeit') === round() ? {id: 'Shanty der Fertigkeit', label: `${name('Shanty der Fertigkeit')}: ${L('this is the skill of the shanty', 'dies ist die Fertigkeit des Shantys')}`, cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({actor, chosen}) => (E.effectValue(actor, '§Shanty der Fertigkeit') === round() && num(chosen?.['Shanty der Fertigkeit']) ? 3 : 0)
  });
  P('Gegen den Sturm', {
    rollBonus: ({skillName}) => (skillName === 'Redekunst' ? 1 : 0)
  });
  for (const plain of [...SHANTIES, 'Shanty des Austauschs', 'Shantyman', 'Shantykunde I', 'Shantykunde II', 'Neuer Shantyman']) P(plain, {});

  P('Alle an einem Strang', {
    actions: ({combat}) => (fight(combat) ? {id: 'haul', label: L('a hunter spent 2 Coups or Ideas this turn: the targeted hunter acts now', 'ein Jäger gab in seinem Zug 2 Coups oder Ideen aus: der markierte Jäger handelt jetzt'), cost: {}, needs: 'hunter', hint: L('only a hunter whose turn is still to come; their initiative rises to the current one for this round', 'nur ein Jäger, der noch nicht an der Reihe war; seine Ini steigt für diese Runde auf die aktuelle')} : null),
    async act({id, targets, combat, notes}) {
      const who = hunterIn(targets);
      const now = Number(combat?.combatant?.initiative ?? game.combat?.combatant?.initiative);
      const theirs = Number(game.combat?.combatants.find((c) => c.actor?.uuid === who?.uuid)?.initiative);
      if (id !== 'haul' || !who || !Number.isFinite(now) || !Number.isFinite(theirs)) return;
      if (theirs >= now) {
        notes.push(`${label(who)}: ${L('is not behind in the order.', 'liegt in der Reihenfolge nicht zurück.')}`);
        return;
      }
      await setIni(who, now);
      notes.push(`${label(who)}: ${L('acts right away.', 'handelt sofort.')}`);
    }
  });

  P('Lieder erfinden', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'compose', label: L('a downtime action: write new songs', 'eine Freizeitaktion: neue Lieder schreiben'), cost: {fza: 1}, hint: L('an elixir die of Ideas, above the maximum; only while you hold no more Ideas than your base', 'Elixierwürfel Ideen, auch über das Maximum; nur, solange du nicht mehr Ideen als deinen Grundwert hältst')},
      ...(res(actor, 'ideen') > 0 ? [{id: 'verse', label: L('give 1 Idea to the targeted hunter', '1 Idee an den markierten Jäger abgeben'), cost: {ideen: 1}, needs: 'hunter'}] : [])
    ]),
    async act({id, actor, targets, notes}) {
      if (id === 'compose') {
        const base = 5 + num(actor.system?.resources?.ideenMaxMod);
        if (res(actor, 'ideen') > base) {
          notes.push(`${label(actor)}: ${L('still has more Ideas than the base – nothing new comes.', 'hat noch mehr Ideen als den Grundwert – es kommt nichts Neues.')}`);
          return;
        }
        notes.push(`${label(actor)}: +${await api.gainResource(actor, 'ideen', await api.elixirDice(1), {overMax: true})} ${L('Ideas', 'Ideen')}`);
      } else if (id === 'verse') {
        const who = hunterIn(targets, actor);
        if (!who) {
          await actor.update({'system.resources.ideen': res(actor, 'ideen') + 1});
          return;
        }
        notes.push(`${label(who)}: +${await api.gainResource(who, 'ideen', 1, {overMax: true})} ${L('Idea', 'Idee')}`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Postreiter and Postwächter                                          */
  /* ------------------------------------------------------------------ */

  P('Briefwissen', {
    rollBonus: ({skillName}) => (['Praktisches Wissen', 'Land und Leute'].includes(skillName) ? 2 : 0)
  });
  P('Sicherer Stand', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Akrobatik', 'Muskelspiel', 'Ausweichen', 'Reflexe'].includes(skillName)
      ? {id: 'Sicherer Stand', label: `${name('Sicherer Stand')}: ${L('shedding paralysis at Ini 0', 'Lähmung in Ini 0 abbauen')}`, cost: {}, max: 1, hint: L('+3; reeling gives you no paralysis at all', '+3; durch Taumeln erhältst du gar keine Lähmung')} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Sicherer Stand']) ? 3 : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits                                                        */
  /* ------------------------------------------------------------------ */

  P('Gliedervermehrung', {
    defeated({actor, notes}) {
      if (!isLeader(actor)) return;
      const start = Math.max(1, num(A.npcMaxLep(actor)));
      notes.push(`${name('Gliedervermehrung')}: ${L(`${label(actor)} falls apart into mobs of the kind its trait names – ${Math.round(start / 3)} of level 1, ${Math.round(start / 6)} of level 2 or ${Math.round(start / 9)} of level 3. They act from the next round on and do not count as summoned.`, `${label(actor)} zerfällt in Bandengegner der Art, die seine Eigenschaft nennt – ${Math.round(start / 3)} der Stufe 1, ${Math.round(start / 6)} der Stufe 2 oder ${Math.round(start / 9)} der Stufe 3. Sie handeln ab der nächsten Runde und gelten nicht als beschworen.`)}`);
    }
  });
  P('Brut erwecken', {
    combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Brut erwecken')}: ${L(`place its brood now – ${jz() * 3} mobs of level 1, ${jz() * 2} of level 2 or ${jz()} of level 3, whichever its trait names. No action, no Hex; they act in this round.`, `stelle jetzt seine Brut auf – ${jz() * 3} Bandengegner der Stufe 1, ${jz() * 2} der Stufe 2 oder ${jz()} der Stufe 3, je nachdem, was seine Eigenschaft nennt. Keine Handlung, kein Hex; sie handeln noch in dieser Runde.`)}`);
    }
  });

  // --- Seelenextraktion: after a hit the creature reaches for the soul
  const pull = (actor) => num(traitText(actor, 'Seelenextraktion').match(/(\d+)\s*gegen/i)?.[1]);
  P('Seelenextraktion', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (isNpc(actor) && ctx.kind === 'attack' && num(summary.attack) > 0 && summary.hit && A.isHunter(targetActor) && num(actor.system?.hex) > 0
      ? {id: 'Seelenextraktion', label: name('Seelenextraktion'), cost: {hex: 1}, hint: L('a comparative roll against Geistesstärke: per success left 1 Hex for the creature and 1 mind damage for the hunter', 'eine vergleichende Probe gegen Geistesstärke: pro verbleibendem Erfolg 1 Hex für die Kreatur und 1 Geistschaden für den Jäger')} : null),
    async react({id, actor, targetActor, message, notes}) {
      if (id !== 'Seelenextraktion' || !targetActor) return;
      const dice = pull(actor) || (num(actor.system?.attributes?.willpower?.value) + num(actor.system?.level));
      const successes = pull(actor) || (await api.hexxenPool(dice)).successes;
      const effect = {type: 'mind', value: 1, per: 1, text: L('1 mind damage per success left', '1 Geistschaden pro verbleibendem Erfolg')};
      await api.engage(message, {kind: 'opposed', name: 'Seelenextraktion', skill: 'Geistesstärke', successes, effect, opposedEffects: [effect], effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: false, hexCost: 0, extra: {}, notes: []}, actor, [targetActor.uuid]);
      notes.push(`${name('Seelenextraktion')}: ${many(successes, L('success', 'Erfolg'), L('successes', 'Erfolge'))} ${L('against Geistesstärke.', 'gegen Geistesstärke.')}`);
    },
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Seelenextraktion' || !result.hit || num(result.net) < 1 || !first('Seelenextraktion')) return;
      await api.gainHex(actor, num(result.net));
      notes.push(`${label(actor)}: +${num(result.net)} Hex`);
    }
  });

  // a reaction can be used once per attack, so the amounts of Hex are separate buttons
  const WISP = ['Irrlichtmantel:1', 'Irrlichtmantel:2', 'Irrlichtmantel:all'];
  P('Irrlichtmantel', {
    reactions: ({actor, ctx, summary, attackerActor}) => {
      const hits = num(summary.attack);
      const hex = num(actor.system?.hex);
      if (!isNpc(actor) || !A.isHunter(attackerActor) || ctx.kind !== 'attack' || hits < 1 || hex < 1) return null;
      const all = Math.ceil(hits / 2);
      return [
        ...(all > 1 ? [{id: WISP[0], label: `${name('Irrlichtmantel')}: −2 ${L('successes', 'Erfolge')}`, cost: {hex: 1}}] : []),
        ...(all > 2 && hex >= 2 ? [{id: WISP[1], label: `${name('Irrlichtmantel')}: −4 ${L('successes', 'Erfolge')}`, cost: {hex: 2}}] : []),
        ...(hex >= all ? [{id: WISP[2], label: `${name('Irrlichtmantel')}: ${L('the attack is turned aside', 'der Angriff wird abgelenkt')}`, cost: {hex: all}}] : [])
      ];
    },
    async react({id, reresolve}) {
      if (!WISP.includes(id)) return;
      await reresolve(id === WISP[2]
        ? {successes: 0, spent: WISP, note: `${name('Irrlichtmantel')}: ${L('the attack is turned aside', 'der Angriff wird abgelenkt')}`}
        : {successesDelta: id === WISP[1] ? -4 : -2, spent: WISP, note: `${name('Irrlichtmantel')}: −${id === WISP[1] ? 4 : 2} ${L('successes', 'Erfolge')}`});
    }
  });

  P('Ablenkung', {
    async combatStart() {
      if (!groupEffect('§Ablenkung')) await E.addCombatEffect({name: '§Ablenkung'});
    }
  });
  P('§Ablenkung', {
    options: () => (api.combatants().npcs.some((n) => alive(n) && hasTrait(n, 'Ablenkung'))
      ? {id: 'Ablenkung', label: `${name('Ablenkung')}: ${L('such creatures bound to you', 'solche Kreaturen an dich gebunden')}`, cost: {}, max: 5, hint: L('−1 each', 'je −1')} : null),
    rollBonus: ({chosen}) => -Math.min(5, Math.max(0, num(chosen?.Ablenkung)))
  });
  P('Wegreißen', {});

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Dem Geist schaden: the house bleeds for its ghost
  const house = () => num(groupEffect('§Dem Geist schaden')?.value);
  env('Dem Geist schaden', {
    value: () => jz() * 10,
    note: (value) => L(`Dem Geist schaden: ghost and house share ${value} LP and take 10 off every hit. The house can simply be attacked; to strike the ghost itself a hunter first needs a success on Recherche at −3 (once a round). Enter the damage of every hit in the action panel. At 0 the ghost withdraws and the way out is free.`, `Dem Geist schaden: Geist und Haus teilen sich ${value} Lep und ziehen von jedem Treffer 10 ab. Das Haus kann einfach angegriffen werden; um den Geist selbst zu treffen, braucht ein Jäger zuerst einen Erfolg auf Recherche mit −3 (einmal pro Runde). Trage den Schaden jedes Treffers in der Aktionsleiste ein. Bei 0 zieht sich der Geist zurück, und der Weg nach draußen ist frei.`)
  });
  P('§Dem Geist schaden', {
    actions: ({actor, combat}) => (fight(combat) && groupEffect('§Dem Geist schaden') ? [
      ...(api.isUsed(actor, 'Geist finden', 'round') ? [] : [{id: 'spot', label: L('make out the ghost itself', 'den Geist selbst ausmachen'), cost: {}, roll: ['Recherche', 'Erkennen'], mod: -3, hint: L('with a success you may attack it directly this round', 'mit einem Erfolg darfst du ihn in dieser Runde direkt angreifen')}]),
      {id: 'wreck', label: `${L('your hit on house or ghost: enter the damage', 'dein Treffer auf Haus oder Geist: trage den Schaden ein')} (${house()} ${L('LP', 'Lep')})`, cost: {}, input: {min: 1, max: 99}, hint: L('10 are taken off; means against ethereal bodies get past that when you strike the ghost itself', '10 werden abgezogen; Mittel gegen ätherische Körper umgehen das, wenn du den Geist selbst triffst')}
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (!groupEffect('§Dem Geist schaden')) return;
      if (id === 'spot') {
        await api.once(actor, 'Geist finden', 'round');
        notes.push(`${label(actor)}: ${num(successes) > 0 ? L('sees the ghost – it can be attacked directly this round.', 'sieht den Geist – er kann in dieser Runde direkt angegriffen werden.') : L('finds only shadows.', 'findet nur Schatten.')}`);
      } else if (id === 'wreck') {
        const dmg = Math.max(0, num(value) - 10);
        const left = Math.max(0, house() - dmg);
        if (left < 1) {
          await end('Dem Geist schaden');
          notes.push(`${name('Dem Geist schaden')}: ${L('the ghost withdraws to gather strength – the hunters can leave the house.', 'der Geist zieht sich zurück, um Kraft zu schöpfen – die Jäger können das Haus verlassen.')}`);
          return;
        }
        await setGroupEffect('§Dem Geist schaden', (e) => ({...e, value: left}));
        notes.push(`${name('Dem Geist schaden')}: −${dmg} – ${left} ${L('LP left', 'Lep übrig')}`);
      }
    }
  });

  env('Mama Hata erscheint', {note: () => L('Mama Hata erscheint: this fight does not run to the end. As soon as one side is clearly losing, the mambo appears and the fight is over – unless she is dead already.', 'Mama Hata erscheint: dieser Kampf wird nicht zu Ende geführt. Sobald sich ein klarer Sieger abzeichnet, erscheint die Mambo, und der Kampf ist vorbei – es sei denn, sie ist bereits tot.')});

  // --- Verlies der Schatten: fear from nowhere, every round
  const dread = async (notes) => {
    const lines = [];
    for (const hunter of T.hunters()) lines.push(`${label(hunter)} ${await api.addInfluence(hunter, 'penaltyLevel', 1)}`);
    if (lines.length) notes.push(`${name('Verlies der Schatten')}: ${influence('penaltyLevel')} – ${lines.join(', ')}`);
  };
  env('Verlies der Schatten', {
    note: () => L('Verlies der Schatten: at the start of every round each hunter gains 1 penalty level (fear), which is shed at Ini 0 as usual.', 'Verlies der Schatten: zu Beginn jeder Runde erhält jeder Jäger 1 Malusstufe (Furcht), die wie üblich in Ini 0 abgebaut wird.'),
    start: (value, notes) => dread(notes)
  });
  P('§Verlies der Schatten', {
    async roundStart({actor, notes}) {
      if (leadHunter(actor) && groupEffect('§Verlies der Schatten')) await dread(notes);
    }
  });

  // --- Hilfe der Königin: one favour for each hunter, one a round
  const queen = () => groupEffect('§Hilfe der Königin');
  env('Hilfe der Königin', {note: () => L('Hilfe der Königin: once a round (Ini 0 included) one hunter may ask the queen for help – +5 on one test, or mobs with levels worth an elixir die leave the fight. Every hunter may ask once.', 'Hilfe der Königin: einmal pro Runde (auch in Ini 0) darf ein Jäger die Königin um Hilfe bitten – +5 auf eine Probe, oder Bandengegner mit Stufen im Wert eines Elixierwürfels verlassen den Kampf. Jeder Jäger darf einmal bitten.')});
  P('§Hilfe der Königin', {
    actions: ({actor, combat}) => (fight(combat) && queen() && num(queen().asked) !== round(combat) && !(queen().used ?? []).includes(actor.uuid) ? [
      {id: 'queen:test', label: L('+5 on your next test', '+5 auf deine nächste Probe'), cost: {}},
      {id: 'queen:mobs', label: L('the targeted mobs leave (an elixir die of levels)', 'die markierten Bandengegner gehen (Elixierwürfel Stufen)'), cost: {}, needs: 'mob'}
    ] : null),
    async act({id, actor, targets, combat, notes}) {
      if (!String(id).startsWith('queen:') || !queen() || num(queen().asked) === round(combat) || (queen().used ?? []).includes(actor.uuid)) return;
      await setGroupEffect('§Hilfe der Königin', (e) => ({...e, asked: round(combat), used: [...(e.used ?? []), actor.uuid]}));
      if (id === 'queen:test') {
        await E.addEffect(actor, '§Gunst der Königin', {});
        notes.push(`${label(actor)}: ${L('+5 on the next test (a box in the roll dialog).', '+5 auf die nächste Probe (Kästchen im Würfeldialog).')}`);
        return;
      }
      let levels = await api.elixirDice(1);
      const rolled = levels;
      const gone = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        const level = Math.max(1, num(mob.system?.level));
        if (level > levels) continue;
        if (await api.defeatMob(mob, {source: 'Hilfe der Königin', attackerActor: actor})) {
          levels -= level;
          gone.push(label(mob));
        }
      }
      notes.push(`${name('Hilfe der Königin')}: ${L('elixir die', 'Elixierwürfel')} ${rolled} – ${gone.length ? gone.join(', ') : L('nobody leaves', 'niemand geht')}`);
    }
  });
  P('§Gunst der Königin', {
    options: () => ({id: 'Gunst der Königin', label: name('Hilfe der Königin'), cost: {}, max: 1, hint: '+5'}),
    rollBonus: ({chosen}) => (num(chosen?.['Gunst der Königin']) ? 5 : 0),
    async rolled({actor, ctx}) {
      if (num(ctx?.dialog?.options?.['Gunst der Königin']) > 0) await E.removeEffect(actor, '§Gunst der Königin');
    }
  });

  // --- Verstärkung rückt an: every 5 LP the leader loses bring another guard
  const reinforce = async (notes) => {
    const effect = groupEffect('§Verstärkung rückt an');
    const owner = effect ? await byUuid(effect.by) : null;
    if (!owner) return;
    const due = Math.floor(num(owner.system?.health?.wound) / 5) - num(effect.value);
    if (due < 1) return;
    await setGroupEffect('§Verstärkung rückt an', (e) => ({...e, value: num(e.value) + due}));
    notes.push(`${name('Verstärkung rückt an')}: ${L(`place ${many(due, 'shadow alb', 'shadow albs')} – they act at their own initiative and pull hunters away from their leader.`, `stelle ${many(due, 'Schattenalb', 'Schattenalben')} auf – sie handeln gemäß ihrer Ini und reißen Jäger von ihrem Anführer weg.`)}`);
  };
  env('Verstärkung rückt an', {note: () => L('Verstärkung rückt an: for every 5 LP the creature this effect belongs to loses, a shadow alb joins the fight (the module says when). At half its LP a stronger servant may appear once, if the hunters still stand well.', 'Verstärkung rückt an: für je 5 Lep, die die Kreatur verliert, zu der dieser Effekt gehört, stößt ein Schattenalb zum Kampf (das Modul sagt, wann). Bei der Hälfte ihrer Lep kann einmalig ein stärkerer Diener erscheinen, wenn die Jäger noch gut dastehen.')});
  P('§Verstärkung rückt an', {
    async postDamage({side, actor, targetActor, notes}) {
      if (side === 'attacker' && A.isHunter(actor) && targetActor?.uuid === groupEffect('§Verstärkung rückt an')?.by) await reinforce(notes);
    },
    async ini0({actor, notes}) {
      if (leadHunter(actor)) await reinforce(notes);
    }
  });

  // --- Menschen retten: a round away from the fight for the people on the market
  env('Menschen retten', {note: () => L('Menschen retten: a hunter who stands free at the start of their turn may leave the fight for the round to save people – one test on a skill the GM names, back at Ini 0. With 10 successes between them the hunters are heroes of the town.', 'Menschen retten: ein Jäger, der zu Beginn seines Zuges freisteht, kann den Kampf für die Runde verlassen, um Menschen zu retten – eine Probe auf eine Fertigkeit, die die HeXXenmeisterin nennt, Rückkehr in Ini 0. Mit zusammen 10 Erfolgen sind die Jäger Helden der Stadt.')});
  P('§Menschen retten', {
    actions: ({actor, combat}) => (fight(combat) && groupEffect('§Menschen retten') && !api.isUsed(actor, 'Menschen retten', 'round')
      ? {id: 'rescue', label: `${L('save people instead of fighting this round', 'in dieser Runde Menschen retten statt zu kämpfen')} (${num(groupEffect('§Menschen retten').progress)})`, cost: {}, roll: RESCUE, hint: L('only while you stand free; you are out of the fight until Ini 0', 'nur, solange du freistehst; du bist bis Ini 0 aus dem Kampf')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'rescue' || !groupEffect('§Menschen retten')) return;
      await api.once(actor, 'Menschen retten', 'round');
      const before = num(groupEffect('§Menschen retten').progress);
      const total = before + Math.max(0, num(successes));
      await setGroupEffect('§Menschen retten', (e) => ({...e, progress: total}));
      notes.push(`${label(actor)}: ${many(total, L('success', 'Erfolg'), L('successes', 'Erfolge'))} ${L('in all', 'insgesamt')}${before < 10 && total >= 10 ? L(' – the town will remember this.', ' – die Stadt wird das nicht vergessen.') : ''}`);
    }
  });

  env('Blutdurst', {note: () => L('Blutdurst: whenever a hellhound would take a new bond through its Chaotisches Verhalten, it leaves the fight instead to hunt the defenceless. Set those tokens aside: once every other enemy is beaten, a second fight against them follows at once, with no time to heal or recover.', 'Blutdurst: immer wenn ein Höllenhund durch sein Chaotisches Verhalten eine neue Bindung erhielte, verlässt er stattdessen den Kampf, um Wehrlose zu jagen. Lege diese Marker beiseite: sind alle übrigen Gegner besiegt, folgt sofort ein zweiter Kampf gegen sie, ohne Zeit zum Heilen oder Erholen.')});

  env('Luzifers Drachendiener', {note: () => L('Luzifers Drachendiener (optional): if the hunters win too easily, the possessed man does not die at 0 LP but turns into the dragon servant – swap in its stat block.', 'Luzifers Drachendiener (optional): gewinnen die Jäger zu leicht, stirbt der Besessene bei 0 Lep nicht, sondern verwandelt sich in den Drachendiener – tausche seine Werte ein.')});
}
