/**
 * Mare Monstrum: the role Seefahrer and the professions Schatzjäger, Assassine, Seeräuber and Johanneus-Bruder.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * The book was written for the first edition. Skills follow the publisher's conversion rules for the second
 * edition (Erkennen → Recherche, Wissensgebiete → Akademisches Wissen, Land und Leute → Praktisches Wissen,
 * Schiffsnavigation → Seefahrt, Schleuder → Wurfwaffen, Säbel → Schwerter, Lanzen → Stangenwaffen); a roll with the
 * old name is accepted as well, for sheets that still carry it. The effect keywords (Gestik, Sicht …) are ignored,
 * as those rules say.
 *
 * Whether a fight takes place on a ship or in the water is ticked in the roll dialog. Göttliche Essenz,
 * Waffenöl and Assassinendroge are items with a quantity on the sheet.
 */
const MELEE = ['Dolche', 'Messer und Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const SEARCH = ['Recherche', 'Erkennen'];
const HELM = ['Seefahrt', 'Schiffsnavigation'];
const LORE = ['Akademisches Wissen', 'Wissensgebiete'];
const PHYSICAL = ['KKR', 'ATH', 'GES'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const corruption = (actor) => Math.max(0, num(actor?.system?.vitiation?.value));

export function registerMareMonstrum(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const alive = (actor) => !actor?.statuses?.has('dead');
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const fight = (combat) => !!combat?.started;
  const inFight = (combat, cost) => (fight(combat) ? cost : Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'ap')));
  const enemy = (targets) => targets.find((a) => a.type === 'npcLeader') ?? targets.find(isNpc);
  const left = (actor, item) => api.countItem(actor, item);
  const hasTrait = (actor, re) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => re.test(tr.name));

  /** a box to tick in the roll dialog that adds a bonus */
  const tick = (power, {id = power, text, hint, fits, bonus, cost = {}}) => P(power, {
    options: (args) => (fits(args) && Object.entries(cost).every(([k, v]) => res(args.actor, k) >= v) ? {id, label: text ?? power, cost, max: 1, hint} : null),
    rollBonus: (args) => (fits(args) && num(args.chosen?.[id]) ? bonus(args) : 0)
  });
  const anySkill = ({mode}) => mode === 'skill';
  const fighting = ({mode}) => mode === 'attack' || mode === 'parry' || mode === 'dodge';
  /** pay, and the card says what happens */
  const paid = (power, cost, text, {when = () => true, oncePer = null, roll = null} = {}) => P(power, {
    actions: ({actor, combat}) => (when(actor, combat) && Object.entries(cost).every(([k, v]) => k === 'ap' || res(actor, k) >= v) && !(oncePer && api.isUsed(actor, power, oncePer))
      ? {cost: inFight(combat, cost), hint: text, ...(roll ? {roll} : {})} : null),
    async act({actor, successes, notes}) {
      if (oncePer) await api.once(actor, power, oncePer);
      notes.push(roll ? `${successes} ${L('successes', 'Erfolge')}. ${text}` : text);
    }
  });
  async function clearMobs(mobs, budget, {notes, source, actor, cost = (lvl) => lvl}) {
    let rest = num(budget);
    const done = [];
    for (const mob of mobs.filter((m) => isMob(m) && alive(m))) {
      if (cost(level(mob)) > rest) continue;
      rest -= cost(level(mob));
      if (await api.defeatMob(mob, {source, attackerActor: actor})) done.push(label(mob));
    }
    notes.push(`${L('Removed', 'Entfernt')}: ${done.join(', ') || '–'}${rest > 0 ? ` (${rest} ${L('unused', 'ungenutzt')})` : ''}`);
  }

  /* ------------------------------------------------------------------ */
  /*  Seefahrer                                                           */
  /* ------------------------------------------------------------------ */

  P('Meine Heimat ist das Meer', {
    options: ({skill}) => (PHYSICAL.includes(skill?.system?.attribute)
      ? {id: 'Meine Heimat ist das Meer', label: L('On a ship or in the water', 'Auf einem Schiff oder im Wasser'), cost: {}, max: 1, hint: L('every esprit star counts as a success', 'jeder Espritstern zählt als Erfolg')} : null),
    postRoll({chosen, useEsprit}) {
      if (num(chosen?.['Meine Heimat ist das Meer'])) useEsprit('Meine Heimat ist das Meer');
    }
  });
  tick('Nautik', {hint: L('+3 on a mental test about ships, crew, weather or sea battles', '+3 auf eine geistige Probe zu Schiffen, Mannschaft, Wetter oder Seeschlachten'), fits: anySkill, bonus: () => 3});
  P('Fischfang', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {fza: 1}, roll: ['Praktisches Wissen', 'Seefahrt', 'Land und Leute'], hint: L('one downtime action: seafood worth 10 guilders per success', 'eine Fza: Meeresfrüchte im Wert von 10 Gulden pro Erfolg')}),
    act({successes, notes}) {
      notes.push(`${successes * 10} ${L('guilders of catch (loot).', 'Gulden Fang (Beutegut).')}`);
    }
  });

  tick('Seile und Knoten', {hint: L('+1 when handling ropes and knots', '+1 beim Umgang mit Seilen und Knoten'), fits: anySkill, bonus: () => 1});
  P('Seile durchschlagen', {
    actions: () => ({cost: {}, roll: MELEE.filter((s) => s !== 'Fausthieb'), needs: 'mob', hint: L('your ship is boarded, before the fight begins: one enemy mob level less per success', 'euer Schiff wird geentert, vor Beginn des Bordgefechts: pro Erfolg eine Bandenstufe des Feindes weniger')}),
    async act({actor, targets, successes, notes}) {
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      await clearMobs(targets, successes, {notes, source: 'Seile durchschlagen', actor});
    }
  });
  tick('Seilschwinger', {hint: L('a rope within reach and the melee attack is focused: +5 instead of +3', 'ein Seil in Reichweite und der Nahkampfangriff ist fokussiert: +5 statt +3'),
    fits: ({mode, skillName}) => mode === 'attack' && MELEE.includes(skillName), bonus: ({focused}) => (focused ? 2 : 0)});
  paid('In die Takelage!', {coups: 1}, L('With at least as many successes as enemies bound to you, you break away from all of them. For the rest of the round you can only make ranged attacks.', 'Mit mindestens so vielen Erfolgen wie an dich gebundenen Gegnern löst du dich von allen. Für den Rest der Runde sind nur noch Fernkampfangriffe möglich.'), {when: (a, c) => fight(c), roll: 'Akrobatik'});
  P('Seilschutz', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'coups') > 0 && !api.isUsed(actor, 'Seilschutz', 'combat') ? {cost: {coups: 1}, roll: SEARCH, hint: L('once per fight: buffer LP equal to your successes', 'einmal pro Kampf: Puffer-Lep in Höhe deiner Erfolge')} : null),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Seilschutz', 'combat');
      notes.push(`+${await api.addBuffer(actor, successes)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Netzangriff', {
    // a net is thrown like a sling: the AP cost is that of the sheet's Wurfwaffen skill (second-edition weapon table)
    actions: ({actor, combat}) => (fight(combat) ? {cost: {ap: num([...actor.items].find((i) => i.type === 'skill' && i.name === 'Wurfwaffen')?.system?.ap) || 2}, roll: ['Wurfwaffen', 'Schleudern'], needs: 'npc', hint: L('throw a net: no damage, 1 penalty level per success; not against tiny or huge enemies', 'ein Netz werfen: kein Schaden, 1 Malusstufe pro Erfolg; nicht gegen winzige oder riesige Gegner')} : null),
    async act({targets, successes, notes}) {
      const target = enemy(targets);
      if (hasTrait(target, /^(winzig|riesig)/i)) {
        notes.push(`${label(target)}: ${L('too small or too large for a net.', 'zu klein oder zu groß für ein Netz.')}`);
        return;
      }
      const to = successes > 0 ? await api.addInfluence(target, 'penaltyLevel', successes) : num(A.influenceLevels(target).penaltyLevel);
      notes.push(`${successes} ${L('successes (take the enemy\'s defence off by hand)', 'Erfolge (die Verteidigung des Gegners von Hand abziehen)')}. ${label(target)}: ${influence('penaltyLevel')} ${to}`);
    }
  });
  P('Löse die Taue', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'coups') >= 2 && !api.isUsed(actor, 'Löse die Taue', 'combat') ? {cost: {ap: 3, coups: 2}, roll: ['Akrobatik', 'Fingerfertigkeit'], needs: 'mob', hint: L('once per fight: two mobs of any level go overboard per success', 'einmal pro Kampf: pro Erfolg gehen zwei Bandengegner beliebiger Stufe über Bord')} : null),
    async act({actor, targets, successes, notes}) {
      await api.once(actor, 'Löse die Taue', 'combat');
      await clearMobs(targets, successes * 2, {notes, source: 'Löse die Taue', actor, cost: () => 1});
    }
  });
  paid('Lehrmeister der Seile', {coups: 1}, L('Another hunter may use one of your journeyman or expert rope effects for one action or test. Only on board a ship.', 'Ein anderer Jäger darf einen deiner Gesellen- oder Experteneffekte der Seile für eine Aktion oder Probe nutzen. Nur an Bord eines Schiffs.'));

  paid('Kampf im Wasser', {coups: 1}, L('This round you ignore every penalty from waves, storm or diving.', 'In dieser Runde ignorierst du alle Abzüge durch Wellengang, Sturm oder Tauchmanöver.'), {when: (a, c) => fight(c)});
  tick('Seemannswaffen', {hint: L('+1 with a cutlass, boarding axe, marlinspike, spontoon or harpoon', '+1 mit Entermesser, Bordaxt, Marlspieker, Esponton oder Harpune'), fits: ({mode}) => mode === 'attack' || mode === 'parry', bonus: () => 1});
  P('Kanonier', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 3}, roll: 'Handwerken', needs: 'npc', hint: L('fire a ship\'s gun at an enemy outside the ship: base damage 10', 'ein Bordgeschütz auf einen Gegner außerhalb des Schiffs abfeuern: Grundschaden 10')} : null),
    async act({actor, targets, successes}) {
      await api.resolve(null, {kind: 'attack', name: 'Kanonier', successes, baseDamage: 10, damageType: 'normal', ranged: true, effects: [], attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []}, actor, enemy(targets), {defense: 0});
    }
  });
  P('Harpunier', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && ['Stangenwaffen', 'Schlagwaffen', 'Lanzen'].includes(skillName) && res(actor, 'coups') > 0
      ? {id: 'Harpunier', label: 'Harpunier', cost: {coups: 1}, max: 1, hint: L('+5 base damage against a huge creature, +2 against others', '+5 Grundschaden gegen eine riesige Kreatur, +2 gegen andere')} : null),
    preDamage({side, ctx, targetActor, opts, notes}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.Harpunier)) return;
      const bonus = hasTrait(targetActor, /^riesig/i) ? 5 : 2;
      opts.bonusDamage += bonus;
      notes.push(`${name('Harpunier')}: +${bonus} ${L('base damage', 'Grundschaden')}`);
    }
  });
  paid('Schiffskommando', {ideen: 1}, L('additional mob levels of sailors as mob friends for this fight or shore party.', 'zusätzliche Bandenstufen an Seeleuten als Bandenfreunde für diesen Kampf oder Landgang.'), {roll: 'Redekunst'});

  // the helm: navigation markers belong to the whole group
  const markers = () => num(E.combatEffects().find((e) => e.name === '§Navigationsmarker')?.value);
  const setMarkers = (n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Navigationsmarker'), ...(n > 0 ? [{name: '§Navigationsmarker', value: n}] : [])]);
  P('Steuermann', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Steuermann', 'combat') ? {cost: {ap: 2}, roll: HELM, hint: L('once per fight, free-standing at the helm: navigation markers equal to your successes, for the whole group', 'einmal pro Kampf, freistehend am Steuerrad: Navigationsmarker in Höhe deiner Erfolge, für die ganze Gruppe')} : null),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Steuermann', 'combat');
      await setMarkers(markers() + successes);
      notes.push(`${L('Navigation markers', 'Navigationsmarker')}: ${markers()}. ${L('Every hunter can spend them from the action panel.', 'Jeder Jäger kann sie im Aktionsfenster einsetzen.')}`);
    }
  });
  P('§Navigationsmarker', {
    actions: ({combat}) => (fight(combat) && markers() > 0 ? [
      {id: 'coup', label: `${L('as a Coup', 'als Coup')} (${markers()})`, cost: {}},
      {id: 'mob', label: L('wash a mob overboard', 'einen Bandengegner über Bord spülen'), cost: {}, needs: 'mob', hint: L('one marker per mob level', 'ein Marker pro Bandenstufe')},
      {id: 'other', label: L('risk a mob friend safely / ignore an environment effect', 'einen Bandenfreund gefahrlos riskieren / einen Umgebungseffekt ignorieren'), cost: {}}
    ] : null),
    async act({id, actor, targets, notes}) {
      let cost = 1;
      if (id === 'coup') notes.push(`+${await api.gainResource(actor, 'coups', 1, {overMax: true})} ${resource('coups')}`);
      else if (id === 'mob') {
        const mob = targets.find((m) => isMob(m) && alive(m));
        cost = level(mob);
        if (cost > markers() || !(await api.defeatMob(mob, {source: 'Steuermann', attackerActor: actor}))) {
          notes.push(`${label(mob)}: ${L('not enough markers, or it holds on.', 'nicht genug Marker, oder er hält sich fest.')}`);
          return;
        }
        notes.push(`${label(mob)} ${L('goes overboard.', 'geht über Bord.')}`);
      } else notes.push(L('One marker spent.', 'Ein Marker eingesetzt.'));
      await setMarkers(markers() - cost);
      notes.push(`${L('Navigation markers', 'Navigationsmarker')}: ${markers()}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Schatzjäger                                                         */
  /* ------------------------------------------------------------------ */

  P('Instinkt des Schatzjägers', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Aufmerksamkeit' ? 2 : 0),
    actions: () => ({cost: {}, hint: L('a discovery nearby: 1 Coup and 1 Idea, for the first two finds per site', 'eine Entdeckung in der Nähe: 1 Coup und 1 Idee, für die ersten zwei Funde pro Ort')}),
    async act({actor, notes}) {
      notes.push(`+${await api.gainResource(actor, 'coups', 1)} ${resource('coups')}, +${await api.gainResource(actor, 'ideen', 1)} ${resource('ideen')}`);
    }
  });
  P('Auge des Schatzsuchers', {
    actions: ({combat}) => (fight(combat) ? null : {cost: {}, roll: LORE, hint: L('after a fight, with the highest leader level as a bonus: collect the successes for finds and information', 'nach einem Kampf, mit der höchsten Anführerstufe als Bonus: Erfolge für Funde und Informationen sammeln')}),
    act({successes, notes}) {
      notes.push(`${successes} ${L('successes to bank: 10 guilders or one simple piece of information each; ten of them buy an important piece of information and reactivate one EH or MH box.', 'Erfolge zum Sammeln: je 10 Gulden oder eine einfache Information; zehn davon bringen eine wichtige Information und reaktivieren ein EH- oder MH-Kästchen.')}`);
    }
  });
  P('Glitzernde Ablenkung', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Glitzernde Ablenkung') ? {cost: {ap: 2}, roll: 'Heimlichkeit', needs: 'npc', hint: L('5 guilders per success: one targeted enemy each; a leader gains 2 penalty levels, a mob loses a success on its next attack; once per round', '5 Gulden pro Erfolg: je ein markierter Gegner; ein Anführer erhält 2 Malusstufen, ein Bandengegner verliert beim nächsten Angriff einen Erfolg; einmal pro Runde')} : null),
    async act({actor, targets, successes, notes}) {
      await api.once(actor, 'Glitzernde Ablenkung', 'round');
      const hit = targets.filter(isNpc).slice(0, successes);
      const parts = [];
      for (const target of hit) parts.push(isMob(target) ? `${label(target)}: −1 ${L('success on its next attack', 'Erfolg beim nächsten Angriff')}` : `${label(target)}: ${influence('penaltyLevel')} ${await api.addInfluence(target, 'penaltyLevel', 2)}`);
      notes.push(`${successes} ${L('successes', 'Erfolge')}. ${parts.join(', ')}. ${L('Pay', 'Zahle')} ${hit.length * 5} ${L('guilders.', 'Gulden.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Assassine                                                           */
  /* ------------------------------------------------------------------ */

  P('Todeshieb', {
    options: ({mode, skillName}) => (mode === 'attack' && skillName === 'Fausthieb'
      ? {id: 'Todeshieb', label: 'Todeshieb', cost: {}, max: 1, hint: L('a mob dies if your successes reach its level; against a leader every 2 successes ignore 1 armour', 'ein Bandengegner stirbt, wenn deine Erfolge seine Stufe erreichen; gegen einen Anführer ignorieren je 2 Erfolge 1 Pw')} : null),
    preDamage({side, ctx, attack, target, targetActor, notes}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.Todeshieb) || isMob(targetActor)) return;
      const less = Math.min(num(target.armor), Math.floor(num(attack.successes) / 2));
      if (less < 1) return;
      target.armor = num(target.armor) - less;
      notes.push(`${name('Todeshieb')}: ${L('armour', 'Pw')} −${less}`);
    },
    async postDamage({side, ctx, actor, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.Todeshieb) || !isMob(targetActor) || !alive(targetActor)) return;
      if (num(result.net) < level(targetActor) || !first('Todeshieb')) return;
      if (await api.defeatMob(targetActor, {source: 'Todeshieb', attackerActor: actor})) notes.push(`${name('Todeshieb')}: ${label(targetActor)} ${L('is destroyed', 'ist vernichtet')}`);
    }
  });
  P('Skrupellosigkeit', {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.ranged === false && summary.hit && corruption(actor) > 0 && !api.isUsed(actor, 'Skrupellosigkeit', 'combat')
      ? {id: 'Skrupellosigkeit', label: 'Skrupellosigkeit', cost: {}, hint: L(`once per fight: +${corruption(actor)} damage (your corruption)`, `einmal pro Kampf: +${corruption(actor)} Schaden (deine Verderbnis)`)} : null),
    async react({actor, reresolve}) {
      await api.once(actor, 'Skrupellosigkeit', 'combat');
      await reresolve({mods: {bonusDamage: corruption(actor)}, spent: ['Skrupellosigkeit'], note: `${name('Skrupellosigkeit')}: +${corruption(actor)} ${L('damage', 'Schaden')}`});
    }
  });
  P('Assassinendroge', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Assassinendroge') > 0 && !api.isUsed(actor, 'Assassinendroge') ? [
      {id: 'assassin', label: L('take it (assassin)', 'einnehmen (Assassine)'), cost: {}, hint: `${L('a free 1-AP attack beyond the limit of three; a blood die of mind damage', 'ein kostenloser 1-Ap-Angriff über das Limit von drei hinaus; Blutwürfel Geistschaden')} (${left(actor, 'Assassinendroge')}×)`},
      {id: 'other', label: L('take it (not an assassin)', 'einnehmen (kein Assassine)'), cost: {}, hint: L('two blood dice of mind damage', 'zwei Blutwürfel Geistschaden')}
    ] : null),
    async act({id, actor, notes}) {
      if (!(await api.consume(actor, 'Assassinendroge'))) return;
      await api.once(actor, 'Assassinendroge', 'round');
      const rolled = await api.bloodDice(id === 'assassin' ? 1 : 2);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'mind'});
      notes.push(`${label(actor)}: ${rolled} ${L('mind damage. Make one attack that costs 1 AP for free; it does not count against the three attacks per round.', 'Geistschaden. Führe einen Angriff, der 1 Ap kostet, kostenlos aus; er zählt nicht gegen die drei Angriffe pro Runde.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Seeräuber                                                           */
  /* ------------------------------------------------------------------ */

  P('Verstohlenheit des Seeräubers', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'skill' && skillName === 'Heimlichkeit') useEsprit('Verstohlenheit des Seeräubers');
    }
  });
  tick('Enterspezialist', {text: L('Fighting on a ship', 'Kampf auf einem Schiff'), hint: L('+2 on attacks and defensive reactions', '+2 auf Angriffe und defensive Reaktionen'), fits: fighting, bonus: () => 2});

  /* ------------------------------------------------------------------ */
  /*  Johanneus-Bruder                                                    */
  /* ------------------------------------------------------------------ */

  P('Göttliche Essenz', {
    actions: ({actor}) => (left(actor, 'Göttliche Essenz') > 0 ? {cost: {}, hint: `${L('before a consumable\'s blood or elixir die is rolled: turn one die to any face', 'bevor der Blut- oder Elixierwürfel eines Verbrauchsguts fällt: einen Würfel auf eine beliebige Seite drehen')} (${left(actor, 'Göttliche Essenz')}×)`} : null),
    async act({actor, notes}) {
      if (!(await api.consume(actor, 'Göttliche Essenz'))) return;
      notes.push(L('One special die of the consumable shows the face you choose. Correct the result by hand.', 'Ein Spezialwürfel des Verbrauchsguts zeigt die Seite deiner Wahl. Korrigiere das Ergebnis von Hand.'));
    }
  });
  P('Mystik des Teufels', {
    actions: ({actor, combat}) => (fight(combat) && corruption(actor) > 0 && !api.isUsed(actor, 'Mystik des Teufels', 'combat') ? {cost: {ap: 2}, hint: L('once per fight, per corruption: 1 Blessing, 2 buffer LP, 1 Coup and 1 Idea; your corruption counts as 0 until the fight ends', 'einmal pro Kampf, pro Verderbnis: 1 Segnung, 2 Puffer-Lep, 1 Coup und 1 Idee; deine Verderbnis zählt bis zum Ende des Kampfes als 0')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Mystik des Teufels', 'combat');
      const n = corruption(actor);
      await actor.update({'system.vitiation.value': 0});
      await E.addEffect(actor, '§Mystik des Teufels', {restore: {path: 'system.vitiation.value', value: n}});
      const parts = [`+${await api.gainResource(actor, 'segnungen', n)} ${resource('segnungen')}`, `+${await api.addBuffer(actor, n * 2)} ${L('buffer LP', 'Puffer-Lep')}`,
        `+${await api.gainResource(actor, 'coups', n)} ${resource('coups')}`, `+${await api.gainResource(actor, 'ideen', n)} ${resource('ideen')}`];
      notes.push(`${parts.join(', ')}. ${L('Until the fight ends every esprit star a leader rolls against you counts as two successes.', 'Bis zum Ende des Kampfes zählt jeder Espritstern, den ein Anführer gegen dich würfelt, als zwei Erfolge.')}`);
    }
  });
  P('§Mystik des Teufels', {
    preDamage({side, attackerActor, notes}) {
      if (side === 'target' && attackerActor?.type === 'npcLeader') notes.push(`${name('Mystik des Teufels')}: ${L('its esprit stars count double against this hunter.', 'seine Espritsterne zählen gegen diesen Jäger doppelt.')}`);
    }
  });
  P('Waffenöl', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Waffenöl') > 0 ? [
      {id: 'weapon', label: L('on a melee weapon', 'auf eine Nahkampfwaffe'), cost: {ap: 1}, hint: `${L('its next damage is an elixir die higher', 'ihr nächster Schaden ist um einen Elixierwürfel höher')} (${left(actor, 'Waffenöl')}×)`},
      {id: 'armour', label: L('on armour', 'auf eine Panzerung'), cost: {ap: 1}, hint: L('an elixir die of buffer LP, for you or the targeted hunter, only with no buffer LP left', 'Elixierwürfel Puffer-Lep, für dich oder den markierten Jäger, nur ohne verbliebene Puffer-Lep')}
    ] : null),
    async act({id, actor, targets, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      if (id === 'armour' && num(who.system.power?.value) > 0) {
        notes.push(`${label(who)}: ${L('still has buffer LP. Nothing is used.', 'hat noch Puffer-Lep. Nichts wird verbraucht.')}`);
        return;
      }
      if (!(await api.consume(actor, 'Waffenöl'))) return;
      if (id === 'armour') notes.push(`${label(who)}: +${await api.addBuffer(who, await api.elixirDice(1))} ${L('buffer LP', 'Puffer-Lep')}`);
      else {
        await E.addEffect(who, '§Waffenöl');
        notes.push(`${label(who)}: ${L('the next melee hit does an elixir die more damage.', 'der nächste Nahkampftreffer richtet einen Elixierwürfel mehr Schaden an.')}`);
      }
    }
  });
  P('§Waffenöl', {
    async preDamage({side, ctx, actor, attack, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged !== false || num(attack.successes) < 1 || !first('§Waffenöl')) return;
      // rolled once and stored with the attack, so that working the result out again keeps the same bonus
      const rolled = await api.elixirDice(1);
      const text = `${name('Waffenöl')}: +${rolled} ${L('damage', 'Schaden')}`;
      ctx.extra.mods = {...(ctx.extra.mods ?? {}), bonusDamage: num(ctx.extra.mods?.bonusDamage) + rolled};
      ctx.notes = [...(ctx.notes ?? []), text];
      notes.push(text);
      await E.removeEffect(actor, '§Waffenöl');
    }
  });
}
