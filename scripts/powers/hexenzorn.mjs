/**
 * Hexenzorn (second edition): the new enemy traits and action powers of the book's appendix, the resistance of
 * witches' dancing grounds, and the witches' magic items as far as hunters can use them.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * Comparative powers of this book that follow the usual pattern ("x gegen Skill, 1 Malusstufe pro Differenzerfolg,
 * 1 Hex pro Ziel") need nothing here, the parser reads them from the creature's notes. This file only corrects the
 * two that do not follow it (Herz aus Eis, Sündige Gedanken).
 *
 * The optional conditions of the book (Entrückung, Schlechtes Gewissen, Spinnenfluch, Tollwut, Verschmutzung) and
 * the environment effects are not automated.
 */
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerHexenzorn(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const left = (actor, item) => api.countItem(actor, item);
  const fight = (combat) => !!combat?.started;
  const inFight = (combat, cost) => (fight(combat) ? cost : Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'ap')));
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunters first, then press the button again.', 'Erst die Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const noHex = (notes) => notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const power = (ctx) => String(ctx?.name ?? '').replace(/\s*\(.*$/, '').trim();

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('In die Schatten', {
    reactions: ({actor, summary}) => (isMob(actor) && summary.hit && summary.ranged === true
      ? {id: 'In die Schatten', label: 'In die Schatten', cost: {}, hint: L('free-standing and has not acted this round: the attack finds nothing', 'freistehend und in dieser Runde noch ohne Handlung: der Angriff geht ins Leere')} : null),
    async react({actor, reresolve}) {
      await reresolve({successes: 0, spent: ['In die Schatten'], note: `${name('In die Schatten')}: ${label(actor)} ${L('leaves the field, returns at Ini 0 and loses its action this round.', 'verlässt den Kampfschauplatz, kehrt in Ini 0 zurück und verliert seine Handlung in dieser Runde.')}`});
    }
  });

  P('Tanzplatzresistenz', {
    preDamage({side, ctx, attack, target, item, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !ctx.attackerIsHunter || num(attack.baseDamage) >= 3) return;
      const m = String(item?.trait?.text ?? item?.power?.text ?? '').match(/(\d+)\s*Schaden/i);
      if (!m) {
        notes.push(`${name('Tanzplatzresistenz')}: ${L('light weapon, lower the damage by the number of blood markers.', 'leichte Waffe, senke den Schaden um die Zahl der Blutmarker.')}`);
        return;
      }
      target.reduction = num(target.reduction) + Number(m[1]);
      notes.push(`${name('Tanzplatzresistenz')}: −${m[1]} ${L('damage (weapons under 3 base damage)', 'Schaden (Waffen unter 3 Grundschaden)')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Comparative powers that need a correction                           */
  /* ------------------------------------------------------------------ */

  P('Herz aus Eis', {
    preDamage({side, ctx}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || power(ctx) !== 'Herz aus Eis') return;
      // not per success: one success of difference is enough for the full five levels
      ctx.opposedEffects = [{type: 'innerDamage', value: 5, per: 1, successBased: false, condition: 'Vergiftung'}];
    }
  });

  P('Sündige Gedanken', {
    preDamage({side, ctx}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || power(ctx) !== 'Sündige Gedanken') return;
      ctx.opposedEffects = [];
    },
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || power(ctx) !== 'Sündige Gedanken' || !result.hit || !A.isHunter(targetActor) || !first('Sündige Gedanken')) return;
      const lost = Math.max(0, num(result.net));
      const res = targetActor.system.resources ?? {};
      const mod = num(res.segnungenMaxMod) - lost;
      const max = Math.max(0, 5 + mod);
      await targetActor.update({'system.resources.segnungenMaxMod': mod, 'system.resources.segnungen': Math.min(num(res.segnungen), max)});
      notes.push(`${name('Sündige Gedanken')}: ${label(targetActor)} – ${L('maximum Blessings', 'Maximum Segnungen')} −${lost} (${L('now', 'jetzt')} ${max}). ${L('It comes back at a place of the hunter\'s faith or for one downtime action; undo does not restore it.', 'Kehrt an einem Ort des Glaubens oder für eine Fza zurück; Rückgängig stellt es nicht wieder her.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Action powers without a roll                                        */
  /* ------------------------------------------------------------------ */

  const totems = () => num(E.combatEffects().find((e) => e.name === '§Götzentotem')?.value);
  const setTotems = (n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Götzentotem'), ...(n > 0 ? [{name: '§Götzentotem', value: n}] : [])]);
  P('Den Götzen beschwören', {
    uses: () => [
      {id: 'raise', label: L('Raise a totem', 'Totem errichten'), cost: {hex: 1}, max: 9},
      {id: 'fall', label: L('A totem is destroyed', 'Ein Totem ist zerstört'), cost: {}, max: 9}
    ],
    async react({id, notes}) {
      const n = Math.max(0, totems() + (id === 'raise' ? 1 : -1));
      await setTotems(n);
      notes.push(id === 'raise'
        ? `${L('Totem with', 'Totem mit')} ${A.hunterCount() * 5} ${L('LP and armour 0. Every hunter now has', 'Lep und Pw 0. Jeder Jäger hat jetzt')} −${n} ${L('on all tests.', 'auf alle Proben.')}`
        : `${L('Totems left', 'Verbleibende Totems')}: ${n}`);
    }
  });
  P('§Götzentotem', {rollBonus: () => -totems()});

  P('Opfer für den Meister', {
    uses: () => [
      {id: 'life', label: L('Sacrifice: a blood die of LP for the master', 'Opfer: Blutwürfel Lep für den Meister'), cost: {}, max: 1},
      {id: 'hex', label: L('Third sacrifice in this Ini phase: 1 Hex instead', 'Drittes Opfer in dieser Ini-Phase: stattdessen 1 Hex'), cost: {}, max: 1}
    ],
    async react({id, actor, targets, notes}) {
      const master = (targets ?? []).find((a) => a.type === 'npcLeader') ?? api.combatants().leaders[0];
      if (!master) {
        notes.push(L('No leader is present.', 'Kein Anführer anwesend.'));
        return;
      }
      await api.defeatMob(actor, {source: 'Opfer für den Meister'});
      if (id === 'hex') {
        await api.gainHex(master, 1);
        notes.push(`${label(master)}: +1 Hex (${L('for three sacrifices; the first two give no LP then', 'für drei Opfer; die ersten beiden geben dann keine Lep')})`);
      } else notes.push(`${label(master)}: +${await api.heal(master, await api.bloodDice(1))} ${L('LP', 'Lep')}`);
    }
  });

  P('Feuer verschlingen', {
    uses: () => ({id: 'devour', label: L('Devour the flames', 'Flammen verschlingen'), cost: {}, max: 5}),
    async react({actor, notes}) {
      let total = 0;
      for (const hunter of api.combatants().hunters) {
        const levels = num(A.influenceLevels(hunter).outerDamage);
        if (levels < 1) continue;
        await A.setInfluence(hunter, 'outerDamage', 0);
        total += levels;
        notes.push(`${label(hunter)}: ${influence('outerDamage')} ${levels} → 0`);
      }
      if (total < 1) {
        notes.push(L('No hunter has outer damage levels.', 'Kein Jäger hat äußere Schadensstufen.'));
        return;
      }
      const healed = await api.heal(actor, total * 5);
      await api.gainHex(actor, total);
      notes.push(`${label(actor)}: +${healed} ${L('LP', 'Lep')}, +${total} Hex`);
    }
  });

  P('Fleisches Untertan', {
    uses: () => ({id: 'bend', label: L('The target\'s LP drop to −1', 'Lep des Ziels sinken auf −1'), cost: {hex: 5}, max: 1, hint: L('three actions in one turn', 'drei Handlungen in einem Zug')}),
    async react({actor, targets, notes}) {
      const victim = (targets ?? []).find((a) => a.uuid !== actor.uuid);
      if (!victim) {
        await api.gainHex(actor, 5);
        notes.push(L('Target the victim first, then press the button again. The Hex is back.', 'Erst das Opfer als Ziel markieren, dann den Knopf noch einmal drücken. Die Hex sind zurück.'));
        return;
      }
      if (A.isHunter(victim)) {
        if (num(victim.system.health?.value) > -1) await victim.update({'system.health.value': -1, 'system.power.value': 0});
      } else await api.defeatMob(victim, {source: 'Fleisches Untertan', attackerActor: actor});
      notes.push(`${label(victim)}: ${A.isHunter(victim) ? L('LP at −1.', 'Lep auf −1.') : L('dies.', 'stirbt.')}`);
    }
  });

  P('Freiwillige Explosion', {
    uses: ({actor}) => ({id: 'burst', label: L(`${level(actor)} blood dice of pain damage, the creature dies`, `${level(actor)} Blutwürfel Schmerzschaden, die Kreatur stirbt`), cost: {}, max: 1}),
    async react({actor, targets, notes}) {
      const hunter = hunterTargets(targets)[0];
      if (!hunter) return needTargets(notes);
      const rolled = await api.bloodDice(level(actor));
      if (rolled > 0) await api.damage(hunter, rolled, {type: 'pain'});
      await api.defeatMob(actor, {source: 'Freiwillige Explosion'});
      notes.push(`${label(hunter)}: ${pain(rolled)}. ${label(actor)} ${L('is gone.', 'ist vernichtet.')}`);
      return undefined;
    }
  });

  /** powers that last "until the enemy's next Ini phase": the GM ends them with a second button */
  const ending = (id, text) => ({id, label: text, cost: {}, max: 9});

  P('Körper aus Eis', {
    uses: () => [
      {id: 'ice', label: L('Armour + number of hunters', 'Pw + Jägerzahl'), cost: {hex: 3}, max: 9},
      ending('melt', L('Its next Ini phase: the ice is gone', 'Seine nächste Ini-Phase: das Eis vergeht'))
    ],
    async react({id, actor, notes}) {
      await E.removeEffect(actor, '§Körper aus Eis');
      if (id === 'melt') {
        notes.push(`${label(actor)}: ${L('armour', 'Pw')} ${num(actor.system.armorValue)}`);
        return;
      }
      const plus = A.hunterCount();
      await actor.update({'system.armorValue': num(actor.system.armorValue) + plus});
      await E.addEffect(actor, '§Körper aus Eis', {restore: {path: 'system.armorValue', delta: -plus}});
      notes.push(`${label(actor)}: ${L('armour', 'Pw')} ${num(actor.system.armorValue)} ${L('until its next Ini phase.', 'bis zu seiner nächsten Ini-Phase.')}`);
    }
  });

  P('Macht der Kelten', {
    uses: ({actor}) => (api.isUsed(actor, 'Macht der Kelten') ? null : {id: 'kelten', label: L('Call on the power of the Celts', 'Die Macht der Kelten rufen'), cost: {hex: 1}, max: 1, hint: L('free action, once per round', 'freie Handlung, einmal pro Runde')}),
    async react({actor, notes}) {
      await api.once(actor, 'Macht der Kelten', 'round');
      const n = Math.min(5, E.effectValue(actor, '§Macht der Kelten') + 1);
      await E.addEffect(actor, '§Macht der Kelten', {value: n});
      notes.push(`${label(actor)}: +${n} ${L('on all its rolls and', 'auf alle seine Proben und')} +${n * 2} ${L('LP at Ini 0, until the fight ends.', 'Lep in Ini 0, bis der Kampf endet.')}`);
    }
  });
  // the lasting part hangs on the effect, so it also works for a creature whose notes do not list the power
  P('§Macht der Kelten', {
    async ini0({actor, notes}) {
      const n = E.effectValue(actor, '§Macht der Kelten');
      if (n < 1 || actor.statuses?.has('dead')) return;
      const healed = await api.heal(actor, n * 2);
      notes.push(`${label(actor)} – ${name('Macht der Kelten')}: +${healed} ${L('LP', 'Lep')} (+${n} ${L('on its rolls', 'auf seine Proben')})`);
    }
  });

  P('Magischer Pfeil', {
    uses: ({actor}) => ({id: 'arrow', label: L(`A blood die + ${level(actor)} pain damage (1 Hex per target)`, `Blutwürfel + ${level(actor)} Schmerzschaden (1 Hex pro Ziel)`), cost: {}, max: 9, hint: L('each hunter once per round', 'jeder Jäger einmal pro Runde')}),
    async react({actor, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      for (const hunter of list) {
        if (!(await api.spendHex(actor, 1))) {
          noHex(notes);
          break;
        }
        const amount = (await api.bloodDice(1)) + level(actor);
        await api.damage(hunter, amount, {type: 'pain'});
        notes.push(`${label(hunter)}: ${pain(amount)}`);
      }
      return undefined;
    }
  });

  P('Schrei der Sirene', {
    uses: () => ({id: 'scream', label: L('Mind damage for every targeted hunter (1 Hex each)', 'Geistschaden für jeden markierten Jäger (je 1 Hex)'), cost: {}, max: 9, hint: L('damage = number of Hex spent', 'Schaden = Zahl der geopferten Hex')}),
    async react({actor, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      if (!(await api.spendHex(actor, list.length))) return noHex(notes);
      for (const hunter of list) {
        await api.damage(hunter, list.length, {type: 'mind'});
        notes.push(`${label(hunter)}: ${list.length} ${L('mind damage', 'Geistschaden')}`);
      }
      return undefined;
    }
  });

  const WARDS = [['penaltyLevel', L('penalty levels', 'Malusstufen')], ['innerDamage', L('inner damage', 'inneren Schaden')], ['outerDamage', L('outer damage', 'äußeren Schaden')]];
  P('Schutzzauber', {
    uses: () => WARDS.map(([type, text]) => ({id: type, label: `${L('Immune to', 'Immun gegen')} ${text}`, cost: {hex: 3}, max: 9})),
    async react({id, actor, notes}) {
      // read by actor-io when the creature's immunities are worked out; a new ward replaces the old one
      await E.addEffect(actor, '§Schutzzauber', {value: id});
      notes.push(`${label(actor)}: ${L('immune to', 'immun gegen')} ${influence(id)} ${L('until the fight ends.', 'bis zum Ende des Kampfes.')}`);
    }
  });

  P('Sphäre des Blutes', {
    uses: ({actor}) => (E.hasEffect(actor, '§Sphäre des Blutes') ? null : {id: 'sphere', label: L('Turn the place into a sea of blood', 'Die Umgebung in ein Meer aus Blut verwandeln'), cost: {hex: 3}, max: 1}),
    async react({actor, notes}) {
      await E.addEffect(actor, '§Sphäre des Blutes');
      notes.push(L('From the next round on every hunter gains 1 impediment level at the start of the round, as long as the enemy pays 1 Hex each round.', 'Ab der nächsten Runde erhält jeder Jäger zu Rundenbeginn 1 Lähmungsstufe, solange der Gegner jede Runde 1 Hex zahlt.'));
    }
  });
  P('§Sphäre des Blutes', {
    async roundStart({actor, notes}) {
      if (!E.hasEffect(actor, '§Sphäre des Blutes')) return;
      if (actor.statuses?.has('dead') || !(await api.spendHex(actor, 1))) {
        await E.removeEffect(actor, '§Sphäre des Blutes');
        notes.push(`${label(actor)} – ${name('Sphäre des Blutes')}: ${L('ends.', 'endet.')}`);
        return;
      }
      const parts = [];
      for (const hunter of api.combatants().hunters) parts.push(`${label(hunter)} ${await api.addInfluence(hunter, 'impediment', 1)}`);
      notes.push(`${label(actor)} – ${name('Sphäre des Blutes')} (1 Hex): ${influence('impediment')} ${parts.join(', ')}`);
    }
  });

  P('Tausend Taranteln', {
    uses: ({actor}) => (api.isUsed(actor, 'Tausend Taranteln', 'combat') ? null : [1, 2, 3].map((n) => ({id: `t${n}`, label: `${n * 5} ${L('tarantulas', 'Taranteln')}`, cost: {hex: n}, max: 1}))),
    async react({id, actor, notes}) {
      if (!(await api.once(actor, 'Tausend Taranteln', 'combat'))) {
        await api.gainHex(actor, Number(id.slice(1)));
        notes.push(L('Only once per fight. The Hex is back.', 'Nur einmal pro Kampf. Die Hex sind zurück.'));
        return;
      }
      notes.push(`${L('Set', 'Lege')} ${label(actor)} ${L('aside and place', 'beiseite und stelle')} ${Number(id.slice(1)) * 5} ${L('tarantulas (mob level 1). When all are beaten it returns at Ini 0 with the values it had.', 'Taranteln (Bande 1) auf. Sind alle besiegt, kehrt die Kreatur in Ini 0 mit ihren alten Werten zurück.')}`);
    }
  });

  P('Unbezwingbare Diener', {
    uses: () => [
      {id: 'shield', label: L('Its mobs cannot be killed', 'Seine Bandengegner können nicht getötet werden'), cost: {hex: 3}, max: 9},
      ending('lift', L('Its next Ini phase: the protection ends', 'Seine nächste Ini-Phase: der Schutz endet'))
    ],
    async react({id, notes}) {
      const {mobs} = api.combatants();
      for (const mob of mobs) {
        if (id === 'shield') await E.addEffect(mob, '§Unbezwingbar');
        else await E.removeEffect(mob, '§Unbezwingbar');
      }
      notes.push(id === 'shield'
        ? `${mobs.length} ${L('mobs take no damage until the enemy\'s next Ini phase. Mob powers still defeat them.', 'Bandengegner nehmen bis zur nächsten Ini-Phase des Gegners keinen Schaden. Bandenkräfte besiegen sie weiterhin.')}`
        : L('The mobs can be hurt again.', 'Die Bandengegner sind wieder verwundbar.'));
    }
  });
  P('§Unbezwingbar', {
    preDamage({side, target, notes}) {
      if (side !== 'target') return;
      target.reduction = num(target.reduction) + 999;
      notes.push(`${name('Unbezwingbare Diener')}: ${L('no damage', 'kein Schaden')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Witches' magic items in the hands of hunters (and of the witch)     */
  /* ------------------------------------------------------------------ */

  const potion = (item, {cost = {}, hint, effect, uses = null, when = () => true}) => P(item, {
    actions: ({actor, combat}) => (A.isHunter(actor) && left(actor, item) > 0 && when(actor) ? {cost: inFight(combat, cost), hint: `${hint} (${left(actor, item)}×)`} : null),
    async act({actor, notes, combat}) {
      if (!(await api.consume(actor, item))) return;
      await effect({actor, notes, combat});
    },
    ...(uses ?? {})
  });

  potion('Alraunenelixier', {
    hint: L('made for witches: a blood die of mind damage', 'für Hexen gemacht: Blutwürfel Geistschaden'),
    async effect({actor, notes}) {
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'mind'});
      notes.push(`${label(actor)}: ${rolled} ${L('mind damage', 'Geistschaden')}`);
    },
    uses: {
      uses: ({actor}) => (isNpc(actor) ? {id: 'drink', label: L('Drink (free action)', 'Trinken (freie Handlung)'), cost: {}, max: 1} : null),
      async react({actor, notes}) {
        const share = Math.round(A.npcMaxLep(actor) / Math.max(1, A.hunterCount()));
        notes.push(`${label(actor)}: +${await api.heal(actor, share)} ${L('LP', 'Lep')}`);
      }
    }
  });
  potion('Libellentrank', {
    hint: L('free reaction: 3 AP, 1 corruption, one MH box', 'freie Reaktion: 3 Ap, 1 Verderbnis, ein MH-Kästchen'),
    when: (actor) => api.boxes.has(actor, 'mh'),
    async effect({actor, notes, combat}) {
      if (fight(combat)) await actor.update({'system.encounter.ap.remaining': num(actor.system.encounter?.ap?.remaining) + 3});
      await actor.update({'system.vitiation.value': num(actor.system?.vitiation?.value) + 1});
      notes.push(`${label(actor)}: +3 AP, +1 ${L('Corruption', 'Verderbnis')}. ${await api.boxes.pay(actor, 'mh')}`);
    }
  });
  P('Trank der Hekate', {
    actions: ({actor, combat}) => (A.isHunter(actor) && left(actor, 'Trank der Hekate') > 0 ? ['coups', 'ideen', 'rage', 'quintessenz', 'ambition'].map((key) => ({
      id: key, label: resource(key), cost: inFight(combat, {ap: 1}), hint: `${L('an elixir die of it, and as many penalty levels', 'Elixierwürfel davon und ebenso viele Malusstufen')} (${left(actor, 'Trank der Hekate')}×)`
    })) : null),
    async act({id, actor, notes}) {
      if (!(await api.consume(actor, 'Trank der Hekate'))) return;
      const rolled = await api.elixirDice(1);
      const gained = await api.gainResource(actor, id, rolled, {overMax: true});
      notes.push(`${label(actor)}: +${gained} ${resource(id)}, ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', rolled)}`);
    },
    uses: ({actor}) => (isNpc(actor) ? {id: 'drink', label: L('Drink: an elixir die of Hex and of penalty levels', 'Trinken: Elixierwürfel Hex und Malusstufen'), cost: {}, max: 1} : null),
    async react({actor, notes}) {
      const rolled = await api.elixirDice(1);
      await api.gainHex(actor, rolled);
      notes.push(`${label(actor)}: +${rolled} Hex, ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', rolled)}`);
    }
  });
  potion('Topf der Finsternis', {
    cost: {ap: 1},
    hint: L('smash it: every hunter gains 5 penalty levels and loses a round', 'zerschmettern: jeder Jäger erhält 5 Malusstufen und verliert eine Runde'),
    async effect({notes}) {
      const parts = [];
      for (const hunter of api.combatants().hunters) parts.push(`${label(hunter)} ${await api.addInfluence(hunter, 'penaltyLevel', 5)}`);
      notes.push(`${influence('penaltyLevel')}: ${parts.join(', ')}. ${L('For one round the hunters and all human, natural enemies take no actions, reactions or moves and lose all bonds.', 'Eine Runde lang führen die Jäger und alle menschlichen, nicht widernatürlichen Gegner keine Aktionen, Reaktionen oder Bewegungen aus und verlieren alle Bindungen.')}`);
    }
  });
  potion('Miniaturhelfer', {
    cost: {ap: 1},
    hint: L('Janus die: on the head they fight for you, on a blank against you', 'Januswürfel: beim Januskopf kämpfen sie für euch, bei der leeren Seite gegen euch'),
    async effect({notes}) {
      const levels = await api.elixirDice(Math.max(1, A.hunterCount() - 1));
      const friendly = (await api.janusBonus(1)) > 0;
      notes.push(`${levels} ${L('mob levels come to life (creatures typical for the region), acting from Ini 1 this round.', 'Bandenstufen erwachen zum Leben (für die Region typische Kreaturen) und handeln in dieser Runde ab Ini 1.')} ${friendly ? L('Janus head: they are mob friends.', 'Januskopf: Sie sind Bandenfreunde.') : L('Blank face: they attack the hunters.', 'Leere Seite: Sie greifen die Jäger an.')}`);
    }
  });
  potion('Flugsalbe', {
    hint: L('for one conflict: break away from bound enemies at no cost; 1 corruption on first use', 'für einen Konflikt: kostenlos von gebundenen Gegnern lösen; 1 Verderbnis bei der ersten Anwendung'),
    effect({actor, notes}) {
      notes.push(`${label(actor)}: ${L('may break away from bound enemies at any time without AP or resources until the conflict ends, and floats over obstacles up to 5 metres. First use: note 1 corruption.', 'darf sich bis zum Ende des Konflikts jederzeit ohne Ap oder Ressourcen von gebundenen Gegnern lösen und schwebt über Hindernisse bis 5 Meter. Erste Anwendung: 1 Verderbnis notieren.')}`);
    }
  });
  G.poison('Nachtmahrgift', L('1 penalty level per LP lost', '1 Malusstufe pro verlorenem Lep'), async ({target, summary, notes}) => {
    if (G.shrugsOff(target, 'penaltyLevel')) {
      notes.push(`${label(target)}: ${L('no effect', 'keine Wirkung')}`);
      return;
    }
    notes.push(`${label(target)}: ${influence('penaltyLevel')} ${await api.addInfluence(target, 'penaltyLevel', num(summary.lepLost))}`);
  });
  P('Trank der schönen Maid', {
    actions: ({actor, combat}) => {
      if (!A.isHunter(actor) || fight(combat)) return null;
      if (E.hasEffect(actor, '§Trank der schönen Maid')) return {id: 'end', label: L('wears off (end of the next downtime)', 'lässt nach (Ende der nächsten Fza)'), cost: {}};
      return left(actor, 'Trank der schönen Maid') > 0 ? {id: 'drink', label: L('drink', 'trinken'), cost: {}, hint: L('+1 on Redekunst, and on Praktisches Wissen when gathering information', '+1 auf Redekunst und auf Praktisches Wissen beim Beschaffen von Informationen')} : null;
    },
    async act({id, actor, notes}) {
      if (id === 'end') {
        await E.removeEffect(actor, '§Trank der schönen Maid');
        notes.push(L('The effect has worn off.', 'Die Wirkung ist verflogen.'));
        return;
      }
      if (!(await api.consume(actor, 'Trank der schönen Maid'))) return;
      await E.addEffect(actor, '§Trank der schönen Maid', {keep: true});
      notes.push(L('+1 on Redekunst until the end of the next downtime.', '+1 auf Redekunst bis zum Ende der nächsten Fza.'));
    }
  });
  P('§Trank der schönen Maid', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Redekunst' ? 1 : 0)});
  P('Hexenpuppe', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === 'Mystisches Wissen'
      ? {id: 'Hexenpuppe', label: 'Hexenpuppe', cost: {}, max: 1, hint: L('+2 when working a curse; then roll a HeXXen die: on the blessing symbol the doll is spent', '+2 beim Wirken eines Fluchs; danach HeXXenwürfel werfen: beim Segnungssymbol ist die Puppe verbraucht')} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && skillName === 'Mystisches Wissen' && chosen?.Hexenpuppe ? 2 : 0)
  });
}
