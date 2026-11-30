/**
 * Teufelsbann: the roles Verbanner and Anrufer, the professions Sphärenprotektor, Geläuterter, Gezeichnete, Freie
 * Mägde Gottes, Exorzist der Karmesinkammer, Höllenkoch, Freier Dämonenjäger and the master profession
 * Höllenprominenz.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * Corruption is read from the sheet (`system.vitiation.value`). Demonic ingredients are an item called
 * "Dämonische Zutat" with a quantity. "Unnatural" is the creature's own flag; a demon, demon spawn, sphere creature
 * or spirit is recognised by name and notes (Dämon, Geist, Sphäre …), the GM has the last word.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const DZ = 'Dämonische Zutat';
const MUTATION_SKILLS = {'Geschlitzte Augen': 'Recherche', Fledermausohren: 'Aufmerksamkeit', Ziegenbeine: 'Akrobatik', Spinnenfinger: 'Fingerfertigkeit', 'Lederartige Haut': 'Unempfindlichkeit'};

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const lep = (actor) => num(actor?.system?.health?.value);
const wounded = (actor) => lep(actor) < 0;
const corruption = (actor) => Math.max(0, num(actor?.system?.vitiation?.value));

export function registerTeufelsbann(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const alive = (actor) => !actor?.statuses?.has('dead');
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const demonic = (actor) => isNpc(actor) && /dämon|daemon|demon|geist|ghost|spirit|sphär|sphere|teufel|devil/i.test(`${actor.name} ${String(actor.system?.strategy ?? '')} ${String(actor.system?.notes ?? '').replace(/<[^>]+>/g, ' ').slice(0, 3000)}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const fight = (combat) => !!combat?.started;
  const inFight = (combat, cost) => (fight(combat) ? cost : Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'ap')));
  const enemy = (targets) => targets.find((a) => a.type === 'npcLeader') ?? targets.find(isNpc);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  // EH and MH boxes as a price ('eh', 'mh' or 'either'): only offered while one is free, crossed off by the module
  const hasBox = (actor, kind) => api.boxes.has(actor, kind);
  const pay = (actor, kind) => api.boxes.pay(actor, kind);
  const iniOf = (actor) => game.combat?.combatants.find((c) => c.actor?.uuid === actor?.uuid)?.initiative ?? null;
  const dz = (actor) => api.countItem(actor, DZ);

  const startGain = (power, key, amount = 1) => P(power, {
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, key, amount);
      if (gained > 0) notes.push(`${label(actor)} – ${name(power)}: +${gained} ${resource(key)}`);
    }
  });
  /** an action that deals pain damage per success to the targeted enemy */
  const blast = (power, {cost, skill, per, hint, when = () => true, after = () => ''}) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && when(actor) && Object.entries(cost).every(([k, v]) => k === 'ap' || res(actor, k) >= v) ? {cost, roll: skill, needs: 'npc', hint} : null),
    async act({actor, targets, successes, esprit, notes}) {
      const target = enemy(targets);
      const amount = successes * per(target, actor);
      if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
      notes.push(`${successes} ${L('successes', 'Erfolge')}: ${label(target)} – ${pain(amount)}. ${await after({actor, target, successes, esprit}) ?? ''}`);
    }
  });
  /** pay, and the card says what happens */
  const paid = (power, cost, text, {when = () => true, oncePer = null, roll = null, friends: friendLevel = 0, box: boxKind = null} = {}) => P(power, {
    actions: ({actor, combat}) => (when(actor, combat) && Object.entries(cost).every(([k, v]) => k === 'ap' || res(actor, k) >= v) && !(oncePer && api.isUsed(actor, power, oncePer)) && (!boxKind || hasBox(actor, boxKind))
      ? {cost: inFight(combat, cost), hint: text, ...(roll ? {roll} : {})} : null),
    async act({actor, successes, notes}) {
      if (oncePer) await api.once(actor, power, oncePer);
      if (friendLevel) await api.gear.friends?.add(actor, {source: power, name: power, level: friendLevel, count: num(successes), until: 'fight'});
      notes.push(`${roll ? `${successes} ${L('successes', 'Erfolge')}. ${text}` : text}${boxKind ? ` ${await pay(actor, boxKind)}` : ''}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Verbanner                                                           */
  /* ------------------------------------------------------------------ */

  startGain('Ambitionierter Verbanner', 'ambition', 2);
  P('Dämonenjäger', {
    preDamage({side, ctx, actor, targetActor, opts, notes}) {
      if (side !== 'attacker' || !A.isHunter(actor) || ctx.kind !== 'attack' || !ctx.dialog?.focused || !unnatural(targetActor)) return;
      opts.bonusDamage += 2;
      notes.push(`${name('Dämonenjäger')}: +2 ${L('base damage', 'Grundschaden')}`);
    }
  });
  P('Höllentrutz', {
    options: ({actor, mode}) => (wounded(actor) && (mode === 'parry' || mode === 'dodge')
      ? {id: 'Höllentrutz', label: 'Höllentrutz', cost: {}, max: 5, hint: L('against a leader: +1 for every Hex it holds', 'gegen einen Anführer: +1 pro Hex in seinem Vorrat')} : null),
    rollBonus: ({mode, chosen}) => ((mode === 'parry' || mode === 'dodge') ? Math.min(5, num(chosen?.['Höllentrutz'])) : 0)
  });
  P('Reaktivbannung', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && summary.defended && num(summary.defense) >= 5
      ? {id: 'Reaktivbannung', label: 'Reaktivbannung', cost: {}, hint: isMob(attackerActor) ? L('the attacking mob is defeated', 'der angreifende Bandengegner ist besiegt') : L('target a mob bound to you: it is defeated', 'markiere einen an dich gebundenen Bandengegner: er ist besiegt')} : null),
    async react({actor, attackerActor, targets, notes}) {
      const mob = isMob(attackerActor) && alive(attackerActor) ? attackerActor : (targets ?? []).find((m) => isMob(m) && alive(m));
      if (!mob) {
        notes.push(L('Target the mob first.', 'Erst den Bandengegner als Ziel markieren.'));
        return;
      }
      const ok = await api.defeatMob(mob, {source: 'Reaktivbannung', attackerActor: actor});
      notes.push(`${label(mob)}: ${ok ? L('defeated', 'besiegt') : L('not affected', 'nicht betroffen')}`);
    }
  });
  P('Dämonen-Nemesis', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? {cost: {ap: 3}, costPer: {ambition: 1}, input: {min: 1, max: res(actor, 'ambition')}, needs: 'npc',
      hint: L('5 pain damage per Ambition against demons, their spawn, sphere creatures and spirits, 3 against others', '5 Schmerzschaden pro Ambition gegen Dämonen, Dämonenbrut, Sphärenkreaturen und Geistwesen, 3 gegen andere')} : null),
    async act({actor, value, targets, notes}) {
      const target = enemy(targets);
      const amount = value * (demonic(target) ? 5 : 3);
      await api.damage(target, amount, {type: 'pain', source: actor});
      notes.push(`${label(target)}: ${pain(amount)}`);
    }
  });

  P('Austreibung', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? [
      {id: 'try', label: L('roll against its will', 'gegen seinen Wil würfeln'), cost: {ap: 3, ambition: 1}, roll: 'Redekunst', needs: 'npc', hint: L('comparative test against the Wil of an unnatural enemy', 'vergleichende Probe gegen den Wil-Wert eines widernatürlichen Gegners')},
      {id: 'won', label: L('the test was won', 'die Probe ist gelungen'), cost: {}, needs: 'npc', hint: L('until Ini 0 it loses every trait except vulnerabilities', 'bis Ini 0 verliert er alle Eigenschaften außer Anfälligkeiten')}
    ] : null),
    async act({id, targets, successes, notes}) {
      const target = enemy(targets);
      if (id === 'try') {
        notes.push(`${successes} ${L('successes against the Wil of', 'Erfolge gegen den Wil-Wert von')} ${label(target)} (${num(target.system?.attributes?.willpower?.value)} ${L('dice', 'Würfel')}). ${L('If the hunter wins, press "the test was won".', 'Gewinnt der Jäger, drücke „die Probe ist gelungen“.')}`);
        return;
      }
      await E.addEffect(target, '§Ausgetrieben');
      notes.push(`${label(target)}: ${L('loses all traits except vulnerabilities until Ini 0; from the next round it is immune to Austreibung.', 'verliert bis Ini 0 alle Eigenschaften außer Anfälligkeiten; ab der nächsten Runde ist er gegen Austreibung immun.')}`);
    }
  });
  P('§Ausgetrieben', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Ausgetrieben');
    }
  });

  P('Der Stählerne Kampf', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? [
      {id: 'mark', label: L('mark a leader', 'einen Anführer zeichnen'), cost: {ap: 3, ambition: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('comparative test against its Wil: won, it stays marked for the fight; lost, for this round', 'vergleichende Probe gegen seinen Wil: gelungen bleibt er den Kampf über gezeichnet, misslungen diese Runde')},
      {id: 'lift', label: L('the mark ends', 'das Zeichen endet'), cost: {}, needs: 'npc'}
    ] : null),
    async act({id, targets, successes, notes}) {
      const target = enemy(targets);
      if (id === 'lift') {
        await E.removeEffect(target, '§Gezeichnet');
        notes.push(`${label(target)}: ${L('no longer marked.', 'nicht mehr gezeichnet.')}`);
        return;
      }
      await E.addEffect(target, '§Gezeichnet');
      await E.addCombatEffect({name: '§Stählerner Kampf'});
      notes.push(`${successes} ${L('successes against the Wil of', 'Erfolge gegen den Wil-Wert von')} ${label(target)} (${num(target.system?.attributes?.willpower?.value)} ${L('dice', 'Würfel')}). ${L('It is marked: every hunter may spend Ambition from the action panel to hurt it. If the test was lost, end the mark at the end of the round.', 'Er ist gezeichnet: Jeder Jäger kann im Aktionsfenster Ambition opfern, um ihm zu schaden. Ist die Probe misslungen, endet das Zeichen am Ende der Runde.')}`);
    }
  });
  P('§Stählerner Kampf', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? {id: 'strike', label: L('strike the marked enemy', 'den gezeichneten Gegner treffen'), cost: {ap: 1}, costPer: {ambition: 1}, input: {min: 1, max: res(actor, 'ambition')}, needs: 'npc',
      hint: L('3 pain damage per Ambition, past immunities, resistances and reductions', '3 Schmerzschaden pro Ambition, vorbei an Immunitäten, Resistenzen und Schadensreduzierungen')} : null),
    async act({actor, value, targets, notes}) {
      const target = targets.find((a) => isNpc(a) && E.hasEffect(a, '§Gezeichnet'));
      if (!target) {
        await api.gainResource(actor, 'ambition', value, {overMax: true});
        notes.push(L('The target is not marked. The Ambition is back.', 'Das Ziel ist nicht gezeichnet. Die Ambition ist zurück.'));
        return;
      }
      await api.damage(target, value * 3, {type: 'pain', source: actor});
      notes.push(`${label(target)}: ${pain(value * 3)}`);
    }
  });

  P('Kombinatorik des wahren Namens', {
    options: ({mode}) => (mode === 'attack' || mode === 'skill'
      ? {id: 'Wahrer Name', label: L('True name', 'Wahrer Name'), cost: {}, max: 1, hint: L('against an enemy with a true name (always demons and their spawn): every esprit star counts as 2 successes', 'gegen einen Gegner mit wahrem Namen (immer Dämonen und Dämonenbrut): jeder Espritstern zählt wie 2 Erfolge')} : null),
    postRoll({ctx, chosen, useEsprit}) {
      if (!num(chosen?.['Wahrer Name']) || num(ctx.esprit) < 1) return;
      ctx.extra.espritBonus = num(ctx.extra.espritBonus) + num(ctx.esprit);
      useEsprit('Kombinatorik des wahren Namens');
    }
  });
  P('Der Geistige Kampf', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Geistesstärke' ? 3 : 0),
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, 'ambition', 3);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Der Geistige Kampf')}: +${gained} ${resource('ambition')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Anrufer                                                             */
  /* ------------------------------------------------------------------ */

  startGain('Dämonenwissen', 'quintessenz');
  startGain('Glyphenwissen', 'quintessenz');
  startGain('Glyphenkunde', 'quintessenz');
  P('Homunkulus', {
    actions: ({combat}) => ({cost: inFight(combat, {ap: 1}), hint: L('give up one homunculus: 1 Quintessence', 'einen Homunkulus opfern: 1 Quintessenz')}),
    async act({actor, notes}) {
      notes.push(`+${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}. ${L('Take one homunculus off your count.', 'Streiche einen Homunkulus.')}`);
    }
  });
  const friends = (lvl) => L(`mob friends of level ${lvl}, one per success. For every third the GM places one enemy of that kind. They leave when the fight ends.`, `Bandenfreunde der Stufe ${lvl}, einer pro Erfolg. Für jeden dritten stellt die HeXXenmeisterin einen Gegner dieser Art auf. Sie verschwinden am Ende des Kampfes.`);
  paid('Flatterwürmer beschwören', {ap: 3, quintessenz: 1}, friends(1), {when: (a, c) => fight(c), roll: 'Mystisches Wissen', friends: 1});
  paid('Flatterschrecken beschwören', {ap: 3, quintessenz: 2}, friends(2), {when: (a, c) => fight(c), roll: 'Mystisches Wissen', friends: 2});
  paid('Verzweifelter Pakt', {}, friends(2), {when: (a, c) => fight(c) && wounded(a), oncePer: 'combat', roll: 'Mystisches Wissen', friends: 2});
  paid('Macht des Windes', {quintessenz: 1}, L('wind points. Any hunter may take up to 3 a round, each raising their initiative next round by 2.', 'Windpunkte. Jeder Jäger darf bis zu 3 pro Runde nehmen; jeder erhöht seine Initiative in der nächsten Runde um 2.'), {when: (a, c) => fight(c), roll: 'Mystisches Wissen'});
  blast('Macht der Sturmgeister', {cost: {ap: 3, quintessenz: 1}, skill: 'Mystisches Wissen', per: (target) => (unnatural(target) ? 1 : 3),
    hint: L('1 pain damage per success against unnatural enemies, 3 against others', '1 Schmerzschaden pro Erfolg gegen widernatürliche Gegner, 3 gegen andere')});
  P('Macht des Zorns', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0 ? ['rage', 'ambition'].map((key) => ({id: key, label: resource(key), cost: {ap: 3, quintessenz: 1}, roll: 'Mystisches Wissen', hint: L('one per success; costs an MH box', 'einer pro Erfolg; kostet ein MH-Kästchen')})).filter(() => hasBox(actor, 'mh')) : null),
    async act({id, actor, successes, notes}) {
      notes.push(`+${await api.gainResource(actor, id, successes)} ${resource(id)}. ${await pay(actor, 'mh')}`);
    }
  });
  P('Flammenzungen', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0 ? {cost: {ap: 3, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('per success 5 pain damage to the enemy (7 if vulnerable to fire) and 2 to the targeted hunter or yourself', 'pro Erfolg 5 Schmerzschaden beim Gegner (7 bei Anfälligkeit gegen Feuer) und 2 beim markierten Jäger oder dir selbst')} : null),
    async act({actor, targets, successes, notes}) {
      const target = enemy(targets);
      const other = targets.find((a) => A.isHunter(a)) ?? actor;
      const amount = successes * (G.vulnerable(target, /feuer|fire/i) ? 7 : 5);
      if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
      if (successes > 0) await api.damage(other, successes * 2, {type: 'pain'});
      notes.push(`${label(target)}: ${pain(amount)}. ${label(other)}: ${pain(successes * 2)}`);
    }
  });
  P('Teufelsdiener', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Teufelsdiener', 'combat') ? {cost: {}, hint: L('once per fight: 2 buffer LP and 1 Quintessence for every corruption', 'einmal pro Kampf: 2 Puffer-Lep und 1 Quintessenz pro Verderbnis')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Teufelsdiener', 'combat');
      const n = corruption(actor);
      notes.push(`${L('Corruption', 'Verderbnis')} ${n}: +${await api.addBuffer(actor, n * 2)} ${L('buffer LP', 'Puffer-Lep')}, +${await api.gainResource(actor, 'quintessenz', n)} ${resource('quintessenz')}`);
    }
  });
  P('Teufelswut', {
    async preAttack({ctx, actor}) {
      if (ctx.kind !== 'attack' || num(ctx.successes) < 5 || !(await api.once(actor, 'Teufelswut', 'round'))) return;
      if ((await api.gainResource(actor, 'rage', 1)) > 0) (ctx.notes ??= []).push(`${name('Teufelswut')}: +1 Rage`);
    }
  });
  P('Infernale Raserei', {
    async postDamage({side, actor, target, result, notes}) {
      if (side !== 'target' || !target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, 'Infernale Raserei', 'combat'))) return;
      notes.push(`${label(actor)} – ${name('Infernale Raserei')}: +${await api.gainResource(actor, 'rage', 5)} Rage, +${await api.gainResource(actor, 'quintessenz', 5)} ${resource('quintessenz')}`);
    }
  });

  // --- demonic glyphs: placed once (2 AP), woken each round for 1 Quintessence
  const glyphs = (actor) => E.effectsOf(actor).find((e) => e.name === '§Glyphen')?.value ?? {};
  const setGlyphs = (actor, value) => E.addEffect(actor, '§Glyphen', {value});
  const doom = (actor) => num(glyphs(actor)['§Unheil']);
  const glyph = (power, {text, wake = async () => {}, turns = true, oncePer = null}) => P(power, {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      const state = glyphs(actor)[power];
      if (!state) return {id: 'place', label: L('place', 'anbringen'), cost: {ap: 2}, hint: text};
      if (state === combat.round || res(actor, 'quintessenz') < 1 || (oncePer && api.isUsed(actor, power, oncePer))) return null;
      return {id: 'wake', label: L('wake', 'aktivieren'), cost: {quintessenz: 1}, hint: text};
    },
    async act({id, actor, notes, combat}) {
      const all = {...glyphs(actor)};
      if (id === 'place') {
        all[power] = -1;
        await setGlyphs(actor, all);
        notes.push(L('The glyph is in place. Waking it costs 1 Quintessence each round.', 'Die Glyphe ist angebracht. Sie zu aktivieren kostet jede Runde 1 Quintessenz.'));
        return;
      }
      if (oncePer) await api.once(actor, power, oncePer);
      all[power] = combat.round;
      if (turns) all['§wach'] = [...(all['§wach'] ?? []).filter((e) => e.round === combat.round && e.name !== power), {name: power, round: combat.round}];
      await setGlyphs(actor, all);
      await wake({actor, notes, combat});
      notes.push(text);
    }
  });
  glyph('Glyphe des Feuermantels', {
    text: L('Until the round ends pain and mind damage from attacks and powers is 3 lower for every hunter.', 'Bis zum Ende der Runde ist Schmerz- und Geistschaden aus Angriffen und Kräften für jeden Jäger um 3 geringer.'),
    wake: ({combat}) => E.addCombatEffect({name: '§Feuermantel', round: combat.round})
  });
  P('§Feuermantel', {
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'target' || !['pain', 'mind'].includes(ctx.damageType)) return;
      opts.bonusDamage -= 3;
      notes.push(`${name('Glyphe des Feuermantels')}: −3`);
    }
  });
  glyph('Glyphe des Zorns', {text: L('This round every hunter may focus attack rolls for free, taking 1 mind damage per attack roll.', 'In dieser Runde darf jeder Jäger Angriffsproben kostenlos fokussieren und erleidet dafür pro Angriffsprobe 1 Geistschaden.')});
  glyph('Glyphe der Schnelligkeit', {text: L('Every hunter\'s initiative is 3 higher this round.', 'Die Initiative aller Jäger ist in dieser Runde um 3 höher.')});
  glyph('Glyphe der Geister', {text: L('Mobs that die or are defeated this round turn into level 1 mob friends, one for every two levels.', 'In dieser Runde gestorbene oder besiegte Bandengegner werden im Verhältnis 2:1 zu Bandenfreunden der Stufe 1.')});
  glyph('Glyphe des Furors', {
    text: L('Every hunter gains a blood die of Rage and takes 1 pain damage.', 'Jeder Jäger erhält Blutwürfel Rage und erleidet 1 Schmerzschaden.'),
    async wake({notes}) {
      for (const hunter of api.combatants().hunters) {
        const gained = await api.gainResource(hunter, 'rage', await api.bloodDice(1));
        await api.damage(hunter, 1, {type: 'pain'});
        notes.push(`${label(hunter)}: +${gained} Rage`);
      }
    }
  });
  glyph('Bannglyphe', {
    turns: false, text: L('One glyph of doom is removed.', 'Eine Glyphe des Unheils wird entfernt.'),
    async wake({actor}) {
      const all = {...glyphs(actor)};
      all['§Unheil'] = Math.max(0, num(all['§Unheil']) - 1);
      await setGlyphs(actor, all);
    }
  });
  glyph('Unheilsmacht', {
    turns: false, oncePer: 'combat', text: L('1 Quintessence for every glyph in place, glyphs of doom included.', '1 Quintessenz für jede angebrachte Glyphe, Unheilsglyphen eingeschlossen.'),
    async wake({actor, notes}) {
      const all = glyphs(actor);
      const count = Object.keys(all).filter((k) => !k.startsWith('§')).length + num(all['§Unheil']);
      notes.push(`+${await api.gainResource(actor, 'quintessenz', count, {overMax: true})} ${resource('quintessenz')}`);
    }
  });
  P('§Glyphen', {
    actions: ({combat}) => (fight(combat) ? {id: 'doom', label: L('a glyph turns into a glyph of doom', 'eine Glyphe wird zur Glyphe des Unheils'), cost: {}, hint: L('at Ini 0 roll a HeXXen die for each glyph you woke: on the esprit star press this', 'in Ini 0 für jede aktivierte Glyphe einen HeXXenwürfel werfen: beim Espritstern hier drücken')} : null),
    async act({actor, notes}) {
      const all = {...glyphs(actor)};
      all['§Unheil'] = num(all['§Unheil']) + 1;
      await setGlyphs(actor, all);
      notes.push(`${L('Glyphs of doom', 'Glyphen des Unheils')}: ${all['§Unheil']}`);
    },
    ini0({actor, combat, notes}) {
      const woke = (glyphs(actor)['§wach'] ?? []).filter((e) => e.round === combat?.round).map((e) => name(e.name));
      if (woke.length) notes.push(`${label(actor)}: ${L('roll a HeXXen die for', 'wirf einen HeXXenwürfel für')} ${woke.join(', ')}${L('; on the esprit star a glyph of doom appears (button in the action panel).', '; beim Espritstern entsteht eine Glyphe des Unheils (Knopf im Aktionsfenster).')}`);
    },
    async roundStart({actor, notes}) {
      const {hunters} = api.combatants();
      for (let i = 0; i < doom(actor) && hunters.length; i++) {
        const hunter = hunters[Math.floor(Math.random() * hunters.length)];
        const rolled = await api.bloodDice(1);
        if (rolled > 0) await api.damage(hunter, rolled, {type: 'mind'});
        await api.gainResource(hunter, 'rage', 1);
        notes.push(`${L('Glyph of doom', 'Glyphe des Unheils')}: ${label(hunter)} – ${rolled} ${L('mind damage', 'Geistschaden')}, +1 Rage`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Sphärenprotektor, Geläuterter                                       */
  /* ------------------------------------------------------------------ */

  P('Ätherspürsinn', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {}, roll: 'Aufmerksamkeit', hint: L('once a day, with the bonus the GM sets for the strength of the ether: 1 Quintessence per success', 'einmal am Tag, mit dem Bonus der HeXXenmeisterin für die Stärke des Äthers: 1 Quintessenz pro Erfolg')}),
    async act({actor, successes, notes}) {
      notes.push(`+${await api.gainResource(actor, 'quintessenz', successes)} ${resource('quintessenz')}`);
    }
  });
  paid('Äthermauer versiegeln', {ap: 1}, L('mobs from another sphere, of any level, only appear at Ini 0 and cannot act this round.', 'Bandengegner aus einer anderen Sphäre, gleich welcher Stufe, erscheinen erst in Ini 0 und handeln in dieser Runde nicht.'), {when: (a, c) => fight(c), roll: 'Geistesstärke'});
  P('Nexuskrieger', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Nexuskrieger') ? [0, 1, 2, 3].filter((q) => res(actor, 'quintessenz') >= q).map((q) => ({
      id: `q${q}`, label: `${3 + q} ${L('per success', 'pro Erfolg')}`, cost: {ap: 2, ...(q ? {quintessenz: q} : {})}, roll: 'Geistesstärke', needs: 'npc', hint: L('mental attack on an unnatural enemy, once per round', 'geistiger Angriff auf einen widernatürlichen Gegner, einmal pro Runde')
    })) : null),
    async act({id, actor, targets, successes, notes}) {
      await api.once(actor, 'Nexuskrieger', 'round');
      const target = enemy(targets);
      const amount = successes * (3 + Number(id.slice(1)));
      if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
      notes.push(`${successes} ${L('successes', 'Erfolge')}: ${label(target)} – ${pain(amount)}`);
    }
  });

  P('Geheime Rituale', {
    async hexSpent({actor, spender, notes}) {
      if (!(await api.once(actor, `Geheime Rituale:${spender?.id}`, 'round'))) return;
      const key = res(actor, 'quintessenz') < 5 ? 'quintessenz' : 'ambition';
      const gained = await api.gainResource(actor, key, 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Geheime Rituale')}: +1 ${resource(key)}`);
    }
  });
  const penitent = {
    actions: ({actor, combat}) => (fight(combat) && wounded(actor) ? [
      {id: 'mobs', label: `${-lep(actor)} ${L('mob levels', 'Bandenstufen')}`, cost: {ap: 3}, needs: 'mob'},
      {id: 'leader', label: `${-lep(actor) * 2} ${L('pain damage to a leader', 'Schmerzschaden bei einem Anführer')}`, cost: {ap: 3}, needs: 'npc'}
    ] : null),
    async act({id, actor, targets, notes}) {
      const points = -lep(actor);
      if (id === 'leader') {
        const target = enemy(targets);
        await api.damage(target, points * 2, {type: 'pain', source: actor});
        notes.push(`${label(target)}: ${pain(points * 2)}`);
        return;
      }
      let rest = points;
      const done = [];
      for (const mob of targets.filter((m) => isMob(m) && alive(m))) {
        if (level(mob) > rest) continue;
        rest -= level(mob);
        if (await api.defeatMob(mob, {source: 'Zorn des Büßers', attackerActor: actor})) done.push(label(mob));
      }
      notes.push(`${L('Removed', 'Entfernt')}: ${done.join(', ') || '–'}`);
    }
  };
  P('Zorn des Büssers', penitent);
  P('Zorn des Büßers', penitent);

  /* ------------------------------------------------------------------ */
  /*  Gezeichnete: mutations                                              */
  /* ------------------------------------------------------------------ */

  P('Geschuppte Haut', {
    async combatStart({actor, notes}) {
      const gained = await api.addBuffer(actor, 2);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Geschuppte Haut')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  startGain('Teufelstemperament', 'rage');
  startGain('Infernale Brandzeichen', 'quintessenz');
  for (const [mutation, skill] of Object.entries(MUTATION_SKILLS)) P(mutation, {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === skill ? 2 : 0)});
  P('Pulsierendes Geflecht', {
    async ini0({actor, notes}) {
      if (!A.isHunter(actor) || api.isUsed(actor, 'Pulsierendes Geflecht', 'combat')) return;
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        await api.once(actor, 'Pulsierendes Geflecht', 'combat');
        notes.push(`${label(actor)} – ${name('Pulsierendes Geflecht')}: ${L('blank face, it rests until the fight ends.', 'leere Seite, es ruht bis zum Ende des Kampfes.')}`);
      } else notes.push(`${label(actor)} – ${name('Pulsierendes Geflecht')}: +${await api.heal(actor, rolled)} ${L('LP', 'Lep')}`);
    }
  });
  P('Hörner', {
    options: ({mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName)
      ? {id: 'Hörner', label: 'Hörner', cost: {}, max: 1, hint: L('first melee attack on an enemy you bound this round: +2 base damage, once per round', 'erster Nahkampfangriff gegen einen in dieser Runde neu gebundenen Gegner: +2 Grundschaden, einmal pro Runde')} : null),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.['Hörner'])) return;
      opts.bonusDamage += 2;
      notes.push(`${name('Hörner')}: +2 ${L('base damage', 'Grundschaden')}`);
    }
  });
  const lash = (power, type) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, power) ? {cost: {ap: 2}, roll: 'Akrobatik', needs: 'npc', hint: L('melee attack without damage: on a hit a blood die of levels; once per round, counts as an attack', 'Nahkampfangriff ohne Schaden: bei einem Treffer Blutwürfel Stufen; einmal pro Runde, zählt als Angriff')} : null),
    async act({actor, targets, successes, notes}) {
      await api.once(actor, power, 'round');
      const target = enemy(targets);
      if (successes < 1) {
        notes.push(L('No hit.', 'Kein Treffer.'));
        return;
      }
      const rolled = await api.bloodDice(1);
      const to = rolled > 0 ? await api.addInfluence(target, type, rolled) : num(A.influenceLevels(target)[type]);
      notes.push(`${successes} ${L('successes (the enemy may still defend)', 'Erfolge (der Gegner darf noch verteidigen)')}. ${label(target)}: ${influence(type)} ${to}`);
    }
  });
  lash('Tentakelhaare', 'penaltyLevel');
  lash('Reißzähne', 'innerDamage');
  P('Pulsierender Buckel', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Pulsierender Buckel', 'combat') ? {cost: {ap: 2}, hint: L('once per fight: give up an elixir die of LP, as many level 1 mob friends crawl out', 'einmal pro Kampf: Elixierwürfel Lep opfern, ebenso viele Bandenfreunde der Stufe 1 kriechen heraus')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Pulsierender Buckel', 'combat');
      const rolled = await api.elixirDice(1);
      await actor.update({'system.health.value': lep(actor) - rolled});
      await api.gear.friends?.add(actor, {source: 'Pulsierender Buckel', name: 'Pulsierender Buckel', level: 1, count: rolled, until: 'fight'});
      notes.push(`−${rolled} ${L('LP', 'Lep')}: ${rolled} ${L('demon creatures (mob friends, level 1) until the fight ends.', 'Dämonenkreaturen (Bandenfreunde der Stufe 1) bis zum Ende des Kampfes.')}`);
    }
  });
  paid('Mutationskontrolle', {ap: 1}, L('Choose one mutation from the table; you have it until the fight ends (an MH box).', 'Wähle eine Mutation aus der Tabelle; du hast sie bis zum Ende des Kampfes (ein MH-Kästchen).'), {when: (a, c) => fight(c), box: 'mh'});
  P('Anpassung an die Hölle', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.opposed && Object.values(summary.influences ?? {}).some((v) => v > 0)
      ? {id: 'Anpassung an die Hölle', label: 'Anpassung an die Hölle', cost: {}, hint: L('ignore the lasting influence of this power', 'den anhaltenden Einfluss dieser Kraft ignorieren')} : null),
    async react({actor, summary, notes}) {
      const parts = [];
      for (const [type, gained] of Object.entries(summary.influences ?? {})) {
        if (!(gained > 0)) continue;
        const to = Math.max(0, num(A.influenceLevels(actor)[type]) - gained);
        await A.setInfluence(actor, type, to);
        parts.push(`${influence(type)} ${to}`);
      }
      notes.push(parts.join(', '));
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Freie Mägde Gottes                                                  */
  /* ------------------------------------------------------------------ */

  startGain('Zeichen des Opferlamms', 'rage');
  const slower = (actor, other) => {
    const mine = iniOf(actor);
    const theirs = iniOf(other);
    return mine !== null && theirs !== null && theirs <= mine;
  };
  P('Brigits Kampfkunst', {rollBonus: ({actor, mode, target}) => (mode === 'attack' && target && slower(actor, target) ? 2 : 0)});
  P('Erwarteter Angriff', {
    options: ({mode}) => (mode === 'parry' || mode === 'dodge' ? {id: 'Erwarteter Angriff', label: 'Erwarteter Angriff', cost: {}, max: 1, hint: L('the attacker\'s initiative is not higher than yours: +2', 'die Initiative des Angreifers ist nicht höher als deine: +2')} : null),
    rollBonus: ({mode, chosen}) => ((mode === 'parry' || mode === 'dodge') && num(chosen?.['Erwarteter Angriff']) ? 2 : 0)
  });
  P('Liliths Durchatmen', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Liliths Durchatmen', 'combat') ? {cost: {}, hint: L('drop to half your base initiative (rounded up): a blood die of Rage; on a 3 it is spent for this fight', 'auf die Hälfte deiner Grund-Ini sinken (aufgerundet): Blutwürfel Rage; bei einer 3 für diesen Kampf verbraucht')} : null),
    async act({actor, notes}) {
      const rolled = await api.bloodDice(1);
      if (rolled >= 3) await api.once(actor, 'Liliths Durchatmen', 'combat');
      notes.push(`+${await api.gainResource(actor, 'rage', rolled)} Rage. ${L('Move your turn to half your base initiative.', 'Verschiebe deine Ini-Phase auf die Hälfte deiner Grund-Ini.')}${rolled >= 3 ? ` ${L('Spent for this fight.', 'Für diesen Kampf verbraucht.')}` : ''}`);
    }
  });
  P('Raphaelische Waffe', {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && ctx.kind === 'attack' && summary.lepLost > 0 && res(actor, 'rage') > 0
      ? [['innerDamage'], ['outerDamage'], ['penaltyLevel']].map(([type]) => ({id: `Raphaelische Waffe ${type}`, label: `Raphaelische Waffe: ${influence(type)}`, cost: {rage: 1}, hint: L('declared before the attack: 1 level', 'vor dem Angriff angesagt: 1 Stufe')})) : null),
    async react({id, targetActor, notes}) {
      const type = id.split(' ').pop();
      notes.push(`${label(targetActor)}: ${influence(type)} ${await api.addInfluence(targetActor, type, 1)}`);
    }
  });
  P('Stigmata des Opfers', {
    actions: ({actor}) => (api.isUsed(actor, 'Stigmata des Opfers') || !hasBox(actor, 'mh') ? null : {cost: {}, hint: L('free reaction, once per round: one MH box for 2 Rage', 'freie Reaktion, einmal pro Runde: ein MH-Kästchen für 2 Rage')}),
    async act({actor, notes}) {
      await api.once(actor, 'Stigmata des Opfers', 'round');
      notes.push(`+${await api.gainResource(actor, 'rage', 2)} Rage. ${await pay(actor, 'mh')}`);
    }
  });
  P('Marias Güte', {
    actions: ({actor, combat}) => (res(actor, 'rage') > 0 ? {cost: inFight(combat, {ap: 2}), costPer: {rage: 1}, input: {min: 1, max: res(actor, 'rage')}, needs: 'hunter', hint: L('per Rage: 2 LP and one influence level of the patient\'s choice', 'pro Rage: 2 Lep und eine anhaltende Einflussstufe nach Wahl des Patienten')} : null),
    async act({actor, value, targets, notes}) {
      const patient = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      const why = patient ? api.boxes.magicBlocked(patient) : '';
      if (!patient || why) {
        if (why) notes.push(why);
        return 'refund';
      }
      notes.push(`${label(patient)}: +${await api.heal(patient, value * 2)} ${L('LP', 'Lep')} ${await api.boxes.note(patient)}. ${L('Take off', 'Baue')} ${value} ${L('influence levels of your choice.', 'anhaltende Einflussstufen nach Wahl ab.')}`);
    }
  });
  P('Teufelsschlag', {
    actions: ({actor, combat}) => (fight(combat) && num(iniOf(actor)) > 1 ? {cost: {ap: 2}, needs: 'npc', hint: L('your initiative is 1 next round: 2 pain damage for every point given up; counts as an attack', 'deine Ini ist in der nächsten Runde 1: 2 Schmerzschaden pro aufgegebenem Punkt; zählt als Angriff')} : null),
    async act({actor, targets, notes}) {
      const target = enemy(targets);
      const amount = (num(iniOf(actor)) - 1) * 2;
      await api.damage(target, amount, {type: 'pain', source: actor});
      notes.push(`${label(target)}: ${pain(amount)}. ${L('Your initiative next round is 1.', 'Deine Ini in der nächsten Runde ist 1.')}`);
    }
  });
  P('Vielseitige Waffennutzung', {
    rollBonus: ({actor, mode, skill}) => {
      if (mode !== 'attack' || !skill) return 0;
      const dice = num(skill.system?.value) + num(actor.system?.attributes?.[skill.system?.attribute]?.value);
      return Math.max(0, 6 - dice);
    }
  });
  const holdOut = 'Verbissenheit der freien Mägde';
  P(holdOut, {
    async postDamage({side, actor, target, result, notes}) {
      if (side !== 'target' || !target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, holdOut, 'combat'))) return;
      await actor.update({'system.health.value': 0});
      await E.addEffect(actor, '§Verbissenheit', {value: game.combat?.round ?? 0});
      notes.push(`${label(actor)} – ${name(holdOut)}: ${L('LP stay at 0, no more damage this round.', 'Lep bleiben bei 0, kein weiterer Schaden in dieser Runde.')}`);
    }
  });
  P('§Verbissenheit', {
    preDamage({side, actor, opts, notes}) {
      if (side !== 'target' || E.effectValue(actor, '§Verbissenheit') !== (game.combat?.round ?? 0)) return;
      opts.bonusDamage -= 999;
      notes.push(`${name(holdOut)}: ${L('no damage', 'kein Schaden')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Exorzist der Karmesinkammer                                         */
  /* ------------------------------------------------------------------ */

  P('Kleiner Exorzismus', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && num(summary.lepLost) + num(summary.bufferLost) > 3 && hasBox(actor, 'either')
      ? {id: 'Kleiner Exorzismus', label: 'Kleiner Exorzismus', cost: {}, hint: L('one EH or MH box: the loss is capped at 3', 'ein EH- oder MH-Kästchen: der Verlust ist auf 3 gedeckelt')} : null),
    async react({actor, summary, reresolve}) {
      const less = num(summary.lepLost) + num(summary.bufferLost) - 3;
      await reresolve({mods: {bonusDamage: -less}, spent: ['Kleiner Exorzismus'], note: `${name('Kleiner Exorzismus')}: ${L('loss capped at 3', 'Verlust auf 3 gedeckelt')}. ${await pay(actor, 'either')}`});
    }
  });
  const exorcism = (power) => P(power, {
    actions: ({combat}) => (fight(combat) ? ['penaltyLevel', 'impediment'].map((type) => ({id: type, label: influence(type), cost: {ap: 2}, roll: 'Geistesstärke', hint: L('the targeted hunter, or you, loses a level per success', 'der markierte Jäger oder du selbst verliert pro Erfolg eine Stufe')})) : null),
    async act({id, actor, targets, successes, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      const from = num(A.influenceLevels(who)[id]);
      const to = Math.max(0, from - successes);
      if (to !== from) await A.setInfluence(who, id, to);
      notes.push(`${label(who)}: ${influence(id)} ${from} → ${to}`);
    }
  });
  exorcism('Grosser Exorzismus');
  exorcism('Großer Exorzismus');
  blast('Heiliger Choral', {cost: {ap: 3}, skill: 'Redekunst', per: (target) => (G.vulnerable(target, /heilig|holy/i) ? 5 : 3),
    hint: L('3 pain damage per success, 5 against enemies vulnerable to holy damage', '3 Schmerzschaden pro Erfolg, 5 gegen Anfällige für heiligen Schaden'),
    after: ({target, esprit}) => (esprit > 0 ? `${esprit} ${L('esprit stars: for each one either the enemy gains', 'Espritsterne: für jeden erhält entweder der Gegner')} ${G.vulnerable(target, /heilig|holy/i) ? 2 : 1} ${L('penalty level(s) or you gain as many Blessings.', 'Malusstufe(n) oder du ebenso viele Segnungen.')}` : '')});

  /* ------------------------------------------------------------------ */
  /*  Höllenkoch                                                          */
  /* ------------------------------------------------------------------ */

  const course = (power, {cost = {ap: 1}, hint, when = () => true, needs = null, effect}) => P(power, {
    actions: ({actor, combat}) => (dz(actor) > 0 && when({actor, combat}) ? {cost: inFight(combat, cost), hint: `${hint} (${dz(actor)} Dz)`, ...(needs ? {needs} : {})} : null),
    async act({actor, targets, notes, combat}) {
      if (!(await api.consume(actor, DZ))) return;
      await effect({actor, targets, notes, combat});
    }
  });
  course('Teufelsspeise', {
    hint: L('10 buffer LP; then a blood die of pain damage at every Ini 0 until your LP are below 0', '10 Puffer-Lep; danach in jeder Ini 0 Blutwürfel Schmerzschaden, bis deine Lep unter 0 sinken'),
    when: ({actor, combat}) => fight(combat) && hasBox(actor, 'mh'),
    async effect({actor, notes}) {
      await E.addEffect(actor, '§Teufelsspeise');
      notes.push(`+${await api.addBuffer(actor, 10)} ${L('buffer LP. No buffer LP from other sources for the rest of the fight.', 'Puffer-Lep. Für den Rest des Kampfes keine Puffer-Lep aus anderen Quellen.')} ${await pay(actor, 'mh')}`);
    }
  });
  P('§Teufelsspeise', {
    async ini0({actor, notes}) {
      if (wounded(actor)) return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
      notes.push(`${label(actor)} – ${name('Teufelsspeise')}: ${pain(rolled)}`);
    }
  });
  course('Hass des Teufels', {
    hint: L('your corruption becomes an elixir die until the fight ends', 'deine Verderbnis wird bis zum Ende des Kampfes zum Ergebnis eines Elixierwürfels'),
    async effect({actor, notes}) {
      const before = E.effectsOf(actor).find((e) => e.name === '§Hass des Teufels')?.restore?.value ?? corruption(actor);
      const rolled = await api.elixirDice(1);
      await actor.update({'system.vitiation.value': rolled});
      await E.addEffect(actor, '§Hass des Teufels', {restore: {path: 'system.vitiation.value', value: before}});
      notes.push(`${L('Corruption', 'Verderbnis')} ${rolled} ${L('until the fight ends (then back to', 'bis zum Ende des Kampfes (danach wieder')} ${before}).`);
    }
  });
  const perCorruption = (power, text, cost = {ap: 1}) => course(power, {cost, hint: text, effect: ({actor, notes}) => notes.push(`+${corruption(actor)}: ${text}`)});
  perCorruption('Kraft des Dämons', L('+1 per corruption on one skill of a physical attribute, until the fight ends', '+1 pro Verderbnis auf eine Fertigkeit eines körperlichen Attributs, bis zum Ende des Kampfes'));
  perCorruption('Sinne des Dämons', L('+1 per corruption on one skill of a mental attribute, until the fight ends', '+1 pro Verderbnis auf eine Fertigkeit eines geistigen Attributs, bis zum Ende des Kampfes'), {});
  perCorruption('Heimtücke des Dämons', L('+1 per corruption on Heimlichkeit and insidious attacks until tomorrow\'s first downtime', '+1 pro Verderbnis auf Heimlichkeit und heimtückische Angriffe bis zur nächsten Fza am kommenden Tag'), {});
  course('Panzerung des Dämons', {cost: {}, hint: L('until the round ends a mob does at most 1 damage to you', 'bis zum Ende der Runde richtet ein Bandengegner bei dir höchstens 1 Schaden an'),
    when: ({combat}) => fight(combat),
    async effect({actor, notes}) {
      await E.addEffect(actor, '§Panzerung des Dämons', {value: game.combat?.round ?? 0});
      notes.push(L('Mobs do at most 1 damage to you this round. Riders still apply.', 'Bandengegner richten in dieser Runde höchstens 1 Schaden bei dir an. Zusatzeffekte wirken weiter.'));
    }});
  P('§Panzerung des Dämons', {
    reactions: ({actor, summary}) => (summary.attackerIsMob && num(summary.lepLost) + num(summary.bufferLost) > 1 && E.effectValue(actor, '§Panzerung des Dämons') === (game.combat?.round ?? 0)
      ? {id: '§Panzerung des Dämons', label: 'Panzerung des Dämons', cost: {}, hint: L('cap the damage at 1', 'den Schaden auf 1 deckeln')} : null),
    async react({summary, reresolve}) {
      await reresolve({mods: {bonusDamage: -(num(summary.lepLost) + num(summary.bufferLost) - 1)}, spent: ['§Panzerung des Dämons'], note: `${name('Panzerung des Dämons')}: ${L('damage capped at 1', 'Schaden auf 1 gedeckelt')}`});
    }
  });
  course('Haut des Dämons', {cost: {}, hint: L('at Ini 0: inner and outer damage levels do only 1 damage each this time', 'in Ini 0: innere und äußere Schadensstufen richten diesmal nur je 1 Schaden an'),
    effect: ({notes}) => notes.push(L('Inner and outer damage levels do 1 damage per level in this Ini 0. Give back the difference by hand.', 'Innere und äußere Schadensstufen richten in dieser Ini 0 nur 1 Schaden pro Stufe an. Gleiche die Differenz von Hand aus.'))});
  course('Macht des Erzdämons', {hint: L('an unnatural mob of any level becomes your mob friend; a different kind each time', 'ein widernatürlicher Bandengegner beliebiger Stufe wird dein Bandenfreund; jedes Mal ein anderer Typ'), needs: 'mob',
    when: ({combat}) => fight(combat),
    async effect({actor, targets, notes}) {
      const mob = targets.find((m) => isMob(m) && alive(m));
      const ok = mob && await api.defeatMob(mob, {source: 'Macht des Erzdämons', attackerActor: actor});
      if (ok) await api.gear.friends?.add(actor, {source: 'Macht des Erzdämons', name: 'Macht des Erzdämons', level: 1, count: level(mob), until: 'fight'});
      notes.push(`${label(mob)}: ${ok ? L(`now a mob friend of level ${level(mob)} until the fight ends.`, `jetzt ein Bandenfreund der Stufe ${level(mob)} bis zum Ende des Kampfes.`) : L('not affected', 'nicht betroffen')}`);
    }});
  course('Waffe des Dämons', {hint: L('until the fight ends your punches ignore armour up to your corruption', 'bis zum Ende des Kampfes ignorieren deine Fausthiebe Pw bis zur Höhe deiner Verderbnis'),
    when: ({combat}) => fight(combat),
    async effect({actor, notes}) {
      await E.addEffect(actor, '§Waffe des Dämons');
      notes.push(L('Your fist is a weapon until the fight ends.', 'Deine Faust ist bis zum Ende des Kampfes eine Waffe.'));
    }});
  P('§Waffe des Dämons', {
    preDamage({side, ctx, actor, target, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.name !== 'Fausthieb' || corruption(actor) < 1 || num(target.armor) < 1) return;
      const less = Math.min(num(target.armor), corruption(actor));
      target.armor = num(target.armor) - less;
      notes.push(`${name('Waffe des Dämons')}: ${L('armour', 'Pw')} −${less}`);
    }
  });
  P('Filetstück des Dämons', {
    async preAttack({ctx, actor}) {
      if (ctx.kind !== 'attack' || num(ctx.successes) < 5 || num(ctx.apCost) !== 1 || !MELEE.includes(ctx.name)) return;
      const item = [...actor.items].find((i) => i.name === DZ);
      if (!item || !(await api.once(actor, 'Filetstück des Dämons', 'round'))) return;
      await item.update({'system.quantity': num(item.system?.quantity) + 1});
      (ctx.notes ??= []).push(`${name('Filetstück des Dämons')}: +1 Dz ${L('(only against an unnatural leader)', '(nur gegen einen widernatürlichen Anführer)')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Freier Dämonenjäger                                                 */
  /* ------------------------------------------------------------------ */

  const holy = ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && summary.hit && res(actor, 'ambition') > 0 && G.vulnerable(targetActor, /heilig|holy/i)
    ? {id: 'Heilige Kraft', label: 'Heilige Kraft', cost: {ambition: 1}, hint: L('holy damage: the total is multiplied by 1.5', 'heiliger Schaden: der Gesamtschaden wird mit 1,5 multipliziert')} : null);
  P('Heilige Kraft', {
    attackerReactions: holy,
    allyReactions: holy,
    async react({summary, ctx, reresolve}) {
      const more = Math.ceil((num(summary.net) + num(ctx?.baseDamage)) / 2);
      await reresolve({mods: {bonusDamage: more}, spent: ['Heilige Kraft'], note: `${name('Heilige Kraft')}: +${more} ${L('damage', 'Schaden')}`});
    }
  });
  P('Einschwören', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Einschwören') ? {cost: {ap: 1}, hint: L('at Ini 0 with an AP left: every hunter gains 1 Ambition; once per round', 'in Ini 0 mit einem übrigen Ap: jeder Jäger erhält 1 Ambition; einmal pro Runde')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Einschwören', 'round');
      const parts = [];
      for (const hunter of api.combatants().hunters) parts.push(`${label(hunter)} +${await api.gainResource(hunter, 'ambition', 1)}`);
      notes.push(`${resource('ambition')}: ${parts.join(', ')}`);
    }
  });
  P('Gabe des Sterbenden', {
    actions: ({actor, combat}) => (fight(combat) && wounded(actor) && lep(actor) > -11 ? {cost: {}, hint: L('drop to −11 LP and leave the fight without corruption; your comrades gain from the difference', 'auf −11 Lep sinken und ohne Verderbnis ausscheiden; deine Gefährten profitieren von der Differenz')} : null),
    async act({actor, notes}) {
      const gift = 11 + lep(actor);
      await actor.update({'system.health.value': -11, 'system.power.value': 0});
      notes.push(`${label(actor)}: −11 ${L('LP, out of the fight, no corruption. Every other hunter may set their LP to', 'Lep, ausgeschieden, keine Verderbnis. Jeder andere Jäger darf seine Lep auf')} ${gift} ${L('or raise them by', 'setzen oder um')} ${gift} ${L('or reactivate two EH/MH boxes.', 'erhöhen oder zwei EH-/MH-Kästchen reaktivieren.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Höllenprominenz                                                     */
  /* ------------------------------------------------------------------ */

  P('Infernale Insignien', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 1}, needs: 'npc', hint: L('show it to a leader: your corruption rises by its leader level, and it is hampered against you by your corruption', 'einem Anführer zeigen: deine Verderbnis steigt um seine As, und er ist gegen dich um deine Verderbnis behindert')} : null),
    async act({actor, targets, notes}) {
      const leader = enemy(targets);
      const base = E.effectsOf(actor).find((e) => e.name === '§Infernale Insignien')?.restore?.value ?? corruption(actor);
      const to = corruption(actor) + level(leader);
      await actor.update({'system.vitiation.value': to});
      await E.addEffect(actor, '§Infernale Insignien', {target: leader.uuid, keep: true, restore: {path: 'system.vitiation.value', value: base}});
      notes.push(`${L('Corruption', 'Verderbnis')} ${to}${to > 5 ? ` – ${L('above 5: the hunter falls to evil!', 'über 5: der Jäger verfällt dem Bösen!')}` : ''}. ${label(leader)} ${L('has that as a penalty on attacks and comparative tests against you until the fight ends. Afterwards corruption drops by 1 per downtime action, back to', 'hat das bis zum Ende des Kampfes als Malus auf Angriffe und vergleichende Proben gegen dich. Danach sinkt die Verderbnis um 1 pro Fza, zurück auf')} ${base} ${L('(use "wears off" in the panel).', '(im Aktionsfenster „klingt ab“).')}`);
    }
  });
  P('§Infernale Insignien', {
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'fade', label: L('wears off: corruption −1', 'klingt ab: Verderbnis −1'), cost: {}}),
    async act({actor, notes}) {
      const base = num(E.effectsOf(actor).find((e) => e.name === '§Infernale Insignien')?.restore?.value);
      const to = Math.max(base, corruption(actor) - 1);
      await actor.update({'system.vitiation.value': to});
      if (to <= base) await E.removeEffect(actor, '§Infernale Insignien');
      notes.push(`${L('Corruption', 'Verderbnis')} ${to}`);
    },
    preDamage({side, actor, attackerActor, notes}) {
      const mark = E.effectsOf(actor).find((e) => e.name === '§Infernale Insignien');
      if (side !== 'target' || !mark || mark.target !== attackerActor?.uuid || !game.combat?.started) return;
      notes.push(`${name('Infernale Insignien')}: ${L('this roll should have been made with', 'diese Probe hätte mit')} −${corruption(actor)} ${L('dice.', 'Würfeln erfolgen müssen.')}`);
    }
  });
  P('Infernale Reputation', {
    reactions: ({actor, ctx, summary}) => (A.isHunter(actor) && summary.attackerIsMob && ctx.kind === 'attack' && summary.hit && !summary.defended
      ? {id: 'Infernale Reputation', label: 'Infernale Reputation', cost: {ap: 1}, hint: L('parry or dodge without rolling: the mob misses', 'parieren oder ausweichen ohne zu würfeln: der Bandengegner trifft nicht')} : null),
    async react({reresolve}) {
      await reresolve({successes: 0, spent: ['Infernale Reputation'], note: `${name('Infernale Reputation')}: ${L('the mob does not dare to strike true', 'der Bandengegner wagt keinen sauberen Treffer')}`});
    },
    rollBonus: ({actor, mode}) => ((mode === 'parry' || mode === 'dodge') && wounded(actor) ? 3 : 0)
  });

  // --- the game for your soul: soul markers are the value of an effect
  const souls = (actor) => E.effectValue(actor, '§Seelenmarker');
  const soulMax = (actor) => 5 + num(actor.system?.attributes?.WIL?.value);
  const setSouls = async (actor, n, notes) => {
    const to = Math.max(0, Math.min(soulMax(actor), n));
    await E.addEffect(actor, '§Seelenmarker', {value: to});
    notes.push(`${L('Soul markers', 'Seelenmarker')}: ${to}`);
  };
  const move = (power, {hint, needs = null, ids = null, when = () => true, oncePer = null, play}) => P(power, {
    actions: ({actor, combat}) => (fight(combat) && souls(actor) > 0 && when(actor) && !(oncePer && api.isUsed(actor, power, oncePer))
      ? (ids ?? [[power, name(power)]]).map(([id, text]) => ({id, label: text, cost: {ap: 1}, hint, ...(needs ? {needs} : {})})) : null),
    async act(args) {
      if (oncePer) await api.once(args.actor, power, oncePer);
      const next = await play({...args, n: souls(args.actor)});
      await setSouls(args.actor, next ?? souls(args.actor) + 1, args.notes);
    }
  });
  P('Das Spiel beginnt', {
    actions: ({actor, combat}) => (fight(combat) && souls(actor) < 1 ? {cost: {ap: 1}, hint: L('lay out the first soul marker: 1 pain damage per marker at every Ini 0, 1 LP back per marker when the fight ends', 'den ersten Seelenmarker auslegen: in jeder Ini 0 1 Schmerzschaden pro Marker, am Kampfende 1 Lep pro Marker zurück')} : null),
    act: ({actor, notes}) => setSouls(actor, 1, notes)
  });
  P('§Seelenmarker', {
    async ini0({actor, notes}) {
      const n = souls(actor);
      if (n < 1) return;
      await api.damage(actor, n, {type: 'pain'});
      notes.push(`${label(actor)} – ${L('soul markers', 'Seelenmarker')}: ${pain(n)}`);
    },
    async combatEnd({actor}) {
      if (souls(actor) > 0) await api.heal(actor, souls(actor));
    }
  });
  move('Spiel mit Baal', {hint: L('Quintessence equal to your soul markers, then +1 marker', 'Quintessenz in Höhe der Seelenmarker, danach +1 Marker'),
    async play({actor, n, notes}) {
      notes.push(`+${await api.gainResource(actor, 'quintessenz', n)} ${resource('quintessenz')}`);
    }});
  move('Spiel mit Baphomet', {hint: L('a leader gains, as the GM chooses, 1 Hex or 5 LP per marker; the markers drop to 1', 'ein Anführer erhält nach Wahl der HeXXenmeisterin 1 Hex oder 5 Lep pro Marker; die Marker sinken auf 1'), needs: 'npc',
    ids: [['hex', 'Baphomet: Hex'], ['lep', L('Baphomet: LP', 'Baphomet: Lep')]],
    async play({id, targets, n, notes}) {
      const leader = enemy(targets);
      if (id === 'hex') await api.gainHex(leader, n);
      notes.push(`${label(leader)}: ${id === 'hex' ? `+${n} Hex` : `+${await api.heal(leader, n * 5)} ${L('LP', 'Lep')}`}`);
      return 1;
    }});
  move('Spiel mit Luzifer', {hint: L('a leader gains 1 level per marker (at most 5), then +1 marker', 'ein Anführer erleidet 1 Stufe pro Marker (höchstens 5), danach +1 Marker'), needs: 'npc',
    ids: [['outerDamage', L('Luzifer: outer damage', 'Luzifer: äußerer Schaden')], ['innerDamage', L('Luzifer: inner damage', 'Luzifer: innerer Schaden')]],
    async play({id, targets, n, notes}) {
      const leader = enemy(targets);
      notes.push(`${label(leader)}: ${influence(id)} ${await api.addInfluence(leader, id, Math.min(5, n))}`);
    }});
  move('Spiel mit Astaroth', {hint: L('an enemy gains 1 penalty level, then +1 marker', 'ein Gegner erleidet 1 Malusstufe, danach +1 Marker'), needs: 'npc',
    async play({targets, notes}) {
      const target = enemy(targets);
      notes.push(`${label(target)}: ${influence('penaltyLevel')} ${await api.addInfluence(target, 'penaltyLevel', 1)}`);
    }});
  move('Spiel mit Beelzebub', {hint: L('a blood die more markers; on a blank they drop to 1', 'Blutwürfel Marker mehr; bei der leeren Seite sinken sie auf 1'),
    async play({n, notes}) {
      const rolled = await api.bloodDice(1);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}`);
      return rolled > 0 ? n + rolled : 1;
    }});
  move('Spiel mit dem Tier', {hint: L('Rage equal to your soul markers, once per fight, then +1 marker', 'Rage in Höhe der Seelenmarker, einmal pro Kampf, danach +1 Marker'), oncePer: 'combat',
    async play({actor, n, notes}) {
      notes.push(`+${await api.gainResource(actor, 'rage', n)} Rage`);
    }});
  move('Infernaler Bluff', {hint: L('a Janus die per marker: blanks are levels for a leader, heads are levels for you; then +1 marker', 'ein Januswürfel pro Marker: leere Seiten sind Stufen für einen Anführer, Janusköpfe Stufen für dich; danach +1 Marker'), needs: 'npc',
    ids: [['penaltyLevel', 'Bluff: Malus'], ['innerDamage', L('Bluff: inner damage', 'Bluff: innerer Schaden')], ['outerDamage', L('Bluff: outer damage', 'Bluff: äußerer Schaden')]],
    async play({id, actor, targets, n, notes}) {
      const leader = enemy(targets);
      const heads = await api.janusBonus(n);
      const blanks = n - heads;
      const parts = [];
      if (blanks > 0) parts.push(`${label(leader)}: ${influence(id)} ${await api.addInfluence(leader, id, blanks)}`);
      if (heads > 0) parts.push(`${label(actor)}: ${influence(id)} ${await api.addInfluence(actor, id, heads)}`);
      notes.push(`${heads} ${L('heads', 'Janusköpfe')}, ${blanks} ${L('blanks', 'leere Seiten')}. ${parts.join(', ')}`);
    }});
  move('Der letzte Einsatz', {hint: L('1 mind damage to you per marker, an enemy loses 2 LP per marker; then +1 marker', '1 Geistschaden für dich pro Marker, ein Gegner verliert 2 Lep pro Marker; danach +1 Marker'), needs: 'npc',
    async play({actor, targets, n, notes}) {
      const target = enemy(targets);
      await api.damage(actor, n, {type: 'mind'});
      await api.damage(target, n * 2, {type: 'pain', source: actor});
      notes.push(`${label(actor)}: ${n} ${L('mind damage', 'Geistschaden')}. ${label(target)}: −${n * 2} ${L('LP', 'Lep')}`);
    }});
  move('Risiko!', {hint: L('only below 0 LP: Janus head, the markers go to the maximum; blank, pain damage equal to the markers', 'nur unter 0 Lep: Januskopf, die Marker steigen aufs Maximum; leere Seite, Schmerzschaden in Höhe der Marker'), when: wounded,
    async play({actor, n, notes}) {
      if ((await api.janusBonus(1)) > 0) {
        notes.push(L('Janus head!', 'Januskopf!'));
        return soulMax(actor);
      }
      await api.damage(actor, n, {type: 'pain'});
      notes.push(`${L('Blank face', 'Leere Seite')}: ${pain(n)}`);
      return n;
    }});
}
