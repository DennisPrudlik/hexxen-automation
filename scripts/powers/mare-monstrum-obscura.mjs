/**
 * Mare Monstrum Obscura: the enemy traits and powers of the book's appendix that the core rules and the other packs
 * do not already cover, and the hero powers of the Heroen from Mare Monstrum.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * First-edition books, converted by the publisher's rules for the second edition: fire and lightning damage are
 * pain damage, the "mighty / demanding / lasting" grades of conditions are dropped, old skill names are replaced.
 * Sea travel, ship battles and the powers that only act on ships (Meeresstrudel, Schiffswürger) are not automated.
 */
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const MISSILES = ['Armbrüste', 'Armbrust', 'Musketen', 'Muskete', 'Pistolen', 'Pistole', 'Wurfwaffen'];

export function registerMareMonstrumObscura(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const firstNumber = (text, fallback = 0) => Number(String(text ?? '').match(/(\d+)/)?.[1] ?? fallback);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunters first, then press the button again.', 'Erst die Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const hasTrait = (actor, traitName) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => tr.name.replace(/\s*\(.*$/, '') === traitName);
  const melee = (ctx) => ctx?.kind === 'attack' && ctx.ranged === false;
  const fight = (combat) => !!combat?.started;

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('Ätherschritt', {
    reactions: ({actor, ctx, summary}) => (ctx.kind === 'attack' && summary.lepLost > 0 && hexOf(actor) >= 2
      ? {id: 'Ätherschritt', label: 'Ätherschritt', cost: {hex: 2}, hint: L('bodiless for this attack: no material damage', 'für diesen Angriff körperlos: kein materieller Schaden')} : null),
    async react({reresolve}) {
      await reresolve({mods: {bonusDamage: -999}, spent: ['Ätherschritt'], note: `${name('Ätherschritt')}: ${L('the attack passes through', 'der Angriff geht hindurch')}`});
    }
  });

  P('Aura des Wahnsinns', {
    postDamage({side, ctx, actor, attackerActor, item, notes, first}) {
      if (side !== 'target' || !melee(ctx) || !A.isHunter(attackerActor) || !first('Aura des Wahnsinns')) return;
      notes.push(`${name('Aura des Wahnsinns')}: ${label(attackerActor)} ${L('rolls Geistesstärke against', 'würfelt Geistesstärke gegen')} ${firstNumber(textOf(item), '?')}${L(' – a penalty of −1 per success of difference for the whole fight.', ' – Malus von −1 pro Differenzerfolg für den gesamten Kampf.')}`);
    }
  });

  P('Blutwachstum', {
    async postDamage({side, actor, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || !(num(result.target?.lepLost) > 0) || !first('Blutwachstum')) return;
      const n = Math.min(5, E.effectValue(actor, '§Blutmarker') + 1);
      await E.addEffect(actor, '§Blutmarker', {value: n});
      notes.push(`${name('Blutwachstum')}: ${n} ${L('blood markers (+1 on its attacks each)', 'Blutmarker (je +1 auf seine Angriffe)')}`);
    }
  });
  P('§Blutmarker', {
    async ini0({actor, notes}) {
      const n = E.effectValue(actor, '§Blutmarker');
      if (n < 1 || actor.statuses?.has('dead')) return;
      notes.push(`${label(actor)} – ${name('Blutwachstum')}: +${await api.heal(actor, await api.bloodDice(n))} ${L('LP', 'Lep')} (${n} ${L('markers, +', 'Marker, +')}${n} ${L('on its attacks', 'auf seine Angriffe')})`);
    }
  });

  P('Geschossabwehr', {
    preDamage({side, ctx, target, item, notes}) {
      // missiles only: a hunter's ranged power (a bolt of lightning, a gun on deck) is not turned aside
      if (side !== 'target' || ctx.kind !== 'attack' || ctx.ranged !== true || (ctx.attackerIsHunter && !MISSILES.includes(ctx.name))) return;
      const less = firstNumber(textOf(item));
      if (less < 1) return;
      target.reduction = num(target.reduction) + less;
      notes.push(`${name('Geschossabwehr')}: −${less} ${L('damage', 'Schaden')}`);
    }
  });

  P('Sirenenaura', {
    async roundStart({actor, notes}) {
      const {npcs, hunters} = api.combatants();
      const singers = npcs.filter((a) => hasTrait(a, 'Sirenenaura'));
      // every creature has the trait: only the first one speaks for all of them
      if (singers[0]?.uuid !== actor.uuid) return;
      const amount = Math.floor(singers.filter(isMob).length / 3);
      if (amount < 1) return;
      for (const hunter of hunters) await api.damage(hunter, amount, {type: 'mind'});
      notes.push(`${name('Sirenenaura')}: ${amount} ${L('mind damage for every hunter', 'Geistschaden für jeden Jäger')} (${singers.filter(isMob).length} ${L('mobs', 'Bandengegner')})`);
    }
  });

  P('Versteckte Klinge', {
    async postDamage({side, ctx, attack, attackerActor, notes, first}) {
      if (side !== 'target' || !melee(ctx) || !A.isHunter(attackerActor) || num(attack.successes) < 5 || !first('Versteckte Klinge')) return;
      const rolled = await api.elixirDice(1);
      await api.damage(attackerActor, rolled, {type: 'pain'});
      notes.push(`${name('Versteckte Klinge')}: ${label(attackerActor)} – ${pain(rolled)} ${L('(with fewer than 5 successes it stays hidden)', '(mit weniger als 5 Erfolgen bleibt sie verborgen)')}`);
    }
  });

  P('Unzerstörbare Panzerung', {
    ini0({actor, notes}) {
      if (!actor.statuses?.has('dead')) notes.push(`${label(actor)} – ${name('Unzerstörbare Panzerung')}: ${L('its armour is whole again.', 'seine Panzerung ist wiederhergestellt.')}`);
    }
  });

  P('§Waffenmarker', {
    preDamage({side, ctx, actor, attack, notes}) {
      const n = E.effectValue(actor, '§Waffenmarker');
      if (side !== 'attacker' || ctx.kind !== 'attack' || n < 1) return;
      attack.successes = num(attack.successes) + n;
      notes.push(`${name('Waffenaufwertung')}: +${n} ${L('successes', 'Erfolge')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Action powers without a roll                                        */
  /* ------------------------------------------------------------------ */

  P('Waffenaufwertung', {
    uses: ({actor}) => (api.isUsed(actor, 'Waffenaufwertung') ? null : {id: 'arm', label: L('+1 weapon marker for its mobs', '+1 Waffenmarker für seine Bandengegner'), cost: {}, max: 1, hint: L('target one mob of the kind; once per round', 'einen Bandengegner des Typs markieren; einmal pro Runde')}),
    async react({actor, targets, notes}) {
      const sample = (targets ?? []).find(isMob) ?? api.combatants().mobs[0];
      if (!sample) {
        notes.push(L('No mobs in the fight.', 'Keine Bandengegner im Kampf.'));
        return;
      }
      await api.once(actor, 'Waffenaufwertung', 'round');
      const kind = api.combatants().mobs.filter((m) => m.name === sample.name);
      const n = Math.min(level(sample), E.effectValue(sample, '§Waffenmarker') + 1);
      for (const mob of kind) await E.addEffect(mob, '§Waffenmarker', {value: n});
      notes.push(`${kind.length} × ${label(sample)}: +${n} ${L('successes on their attacks', 'Erfolge bei ihren Angriffen')}`);
    }
  });

  P('Panzerverbesserung', {
    uses: () => ({id: 'plate', label: L('Armour +1', 'Pw +1'), cost: {}, max: 9, hint: L('for a beaten leader or hunter, once per round and fighter; at most the number of hunters', 'für einen besiegten Anführer oder Jäger, einmal pro Runde und Kampfteilnehmer; höchstens Jägerzahl')}),
    async react({actor, notes}) {
      const gained = E.effectValue(actor, '§Panzerverbesserung');
      if (gained >= A.hunterCount()) {
        notes.push(L('The maximum is reached.', 'Das Maximum ist erreicht.'));
        return;
      }
      await actor.update({'system.armorValue': num(actor.system.armorValue) + 1});
      await E.addEffect(actor, '§Panzerverbesserung', {value: gained + 1, restore: {path: 'system.armorValue', delta: -(gained + 1)}});
      notes.push(`${label(actor)}: ${L('armour', 'Pw')} ${num(actor.system.armorValue)}`);
    }
  });

  P('Droge der Assassinen', {
    uses: ({actor}) => (api.isUsed(actor, 'Droge der Assassinen', 'combat') ? null : {id: 'drug', label: L('Take the drug: one more melee action', 'Die Droge nehmen: eine weitere Nahkampfhandlung'), cost: {}, max: 1}),
    async react({actor, notes}) {
      await api.once(actor, 'Droge der Assassinen', 'combat');
      await E.addEffect(actor, '§Droge der Assassinen');
      notes.push(`${label(actor)}: ${L('one more melee action this round; at Ini 0 an elixir die of pain damage.', 'eine weitere Nahkampfhandlung in dieser Runde; in Ini 0 Elixierwürfel Schmerzschaden.')}`);
    }
  });
  P('§Droge der Assassinen', {
    async ini0({actor, notes}) {
      const rolled = await api.elixirDice(1);
      await api.damage(actor, rolled, {type: 'pain'});
      await E.removeEffect(actor, '§Droge der Assassinen');
      notes.push(`${label(actor)} – ${name('Droge der Assassinen')}: ${pain(rolled)}`);
    }
  });

  const glow = () => num(E.combatEffects().find((e) => e.name === '§Glutstufe')?.value);
  P('Glutofen', {
    uses: () => ({id: 'heat', label: L('Glow level +1', 'Glutstufe +1'), cost: {hex: 1}, max: 5}),
    async react({notes}) {
      const n = Math.min(5, glow() + 1);
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Glutstufe'), {name: '§Glutstufe', value: n}]);
      notes.push(`${L('Glow level', 'Glutstufe')} ${n}. ${L('A reminder comes at the start of every round.', 'Zu Beginn jeder Runde kommt eine Erinnerung.')}`);
    },
    roundStart({actor, notes}) {
      const n = glow();
      // the book's wording leaves open who burns; the GM applies it
      if (n > 0 && !actor.statuses?.has('dead')) notes.push(`${name('Glutofen')}: ${L('glow level', 'Glutstufe')} ${n} – ${L('that many outer damage levels on the turn; at Ini 0 1 pain damage in armour 2, 2 in armour 3.', 'so viele äußere Schadensstufen in der Ini-Phase; in Ini 0 1 Schmerzschaden bei Pw 2, 2 bei Pw 3.')}`);
    }
  });

  P('Wasserfontäne', {
    uses: () => ({id: 'spout', label: L('An elixir die of AP lost (1 Hex per target)', 'Elixierwürfel Ap Verlust (1 Hex pro Ziel)'), cost: {}, max: 9, hint: L('for every AP too many a blood die of pain damage', 'für jeden Ap zu viel ein Blutwürfel Schmerzschaden')}),
    async react({actor, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      for (const hunter of list) {
        if (!(await api.spendHex(actor, 1))) {
          notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
          break;
        }
        const rolled = await api.elixirDice(1);
        const have = Math.max(0, num(hunter.system.encounter?.ap?.remaining));
        const lost = Math.min(have, rolled);
        if (lost > 0) await hunter.update({'system.encounter.ap.remaining': have - lost});
        const hurt = rolled > lost ? await api.bloodDice(rolled - lost) : 0;
        if (hurt > 0) await api.damage(hunter, hurt, {type: 'pain'});
        notes.push(`${label(hunter)}: −${lost} AP${hurt > 0 ? `, ${pain(hurt)}` : ''}`);
      }
      return undefined;
    }
  });

  const STORM = [['outerDamage', L('2 outer damage levels', '2 äußere Schadensstufen')], ['impediment', L('2 impediment levels', '2 Lähmungsstufen')], ['pain', L('2 pain damage', '2 Schmerzschaden')]];
  P('Wüstenwind beschwören', {
    uses: ({actor}) => [
      ...[1, 2, 3].map((n) => ({id: `call${n}`, label: `${n} Hex: ${n * 2} ${L('storm markers', 'Sturmmarker')}`, cost: {hex: n}, max: 9})),
      ...(E.effectValue(actor, '§Sturmmarker') > 0 ? STORM.map(([id, text]) => ({id, label: `${L('Spend a marker', 'Einen Marker opfern')}: ${text}`, cost: {}, max: 9})) : [])
    ],
    async react({id, actor, notes}) {
      const have = E.effectValue(actor, '§Sturmmarker');
      if (id.startsWith('call')) {
        await E.addEffect(actor, '§Sturmmarker', {value: have + Number(id.slice(4)) * 2});
        notes.push(`${L('Storm markers', 'Sturmmarker')}: ${have + Number(id.slice(4)) * 2}. ${L('From the next round on it may spend one as an action (press the power again).', 'Ab der nächsten Runde darf er als Handlung einen opfern (die Kraft erneut anklicken).')}`);
        return;
      }
      if (have < 1) return;
      await E.addEffect(actor, '§Sturmmarker', {value: have - 1});
      const parts = [];
      for (const hunter of api.combatants().hunters) {
        if (id === 'pain') await api.damage(hunter, 2, {type: 'pain'});
        parts.push(id === 'pain' ? label(hunter) : `${label(hunter)} ${await api.addInfluence(hunter, id, 2)}`);
      }
      notes.push(`${id === 'pain' ? pain(2) : influence(id)}: ${parts.join(', ')}. ${L('Storm markers left', 'Verbleibende Sturmmarker')}: ${have - 1}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Heroen (Mare Monstrum)                                              */
  /* ------------------------------------------------------------------ */

  const tick = (power, {text, hint, fits, bonus}) => P(power, {
    options: (args) => (fits(args) ? {id: power, label: text ?? power, cost: {}, max: 1, hint} : null),
    rollBonus: (args) => (fits(args) && num(args.chosen?.[power]) ? bonus : 0)
  });
  // the Feenzauberer of the British Isles has a power of the same name: this box is for the Heroen only
  const fey = (actor) => ['Quintessenz-Entladung', 'Keim des Lebens', 'Naturkraft anrufen', 'Albenzauberei', 'Albenmagie', 'Albentiere'].some((p) => api.hasPower(actor, p));
  tick('Albenblut', {text: L('Against Alben and their creatures', 'Gegen Alben und ihre Kreaturen'), hint: '+2', fits: ({actor, mode}) => !fey(actor) && ['attack', 'parry', 'dodge'].includes(mode), bonus: 2});
  tick('Poseidons Atem', {text: L('Against a swimming or diving enemy not at home in water', 'Gegen einen schwimmenden oder tauchenden Gegner, der im Wasser nicht heimisch ist'), hint: '+3', fits: ({mode}) => mode === 'attack', bonus: 3});
  tick('Flügel des Hermes', {text: L('Climbing or balancing', 'Klettern oder Balancieren'), hint: '+5', fits: ({mode, skillName}) => mode === 'skill' && skillName === 'Akrobatik', bonus: 5});
  tick('Helm des Hades', {text: L('Sneaking or hiding', 'Schleichen oder Verstecken'), hint: '+5', fits: ({mode, skillName}) => mode === 'skill' && skillName === 'Heimlichkeit', bonus: 5});
  P('Donnerkeil', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'storm', label: L('lightning from the sky', 'Blitz vom Himmel'), cost: {ap: 3}, roll: 'Unempfindlichkeit', needs: 'npc', hint: L('ranged attack, base damage 5; add the weather bonus in the roll dialog (cloudy +1, rain +3, storm +5)', 'Fernkampfangriff, Grundschaden 5; den Wetterbonus im Würfeldialog ansetzen (bewölkt +1, Regen +3, Sturm +5)')},
      {id: 'sun', label: L('lightning from within (sunshine)', 'Blitz aus dir selbst (Sonnenschein)'), cost: {ap: 3}, roll: 'Unempfindlichkeit', needs: 'npc', hint: L('as above, and a blood die of mind damage to you', 'wie oben, dazu Blutwürfel Geistschaden für dich')}
    ] : null),
    async act({id, actor, targets, successes}) {
      if (id === 'sun') {
        const rolled = await api.bloodDice(1);
        if (rolled > 0) await api.damage(actor, rolled, {type: 'mind'});
      }
      const target = targets.find((a) => a.type === 'npcLeader') ?? targets.find(isNpc);
      await api.resolve(null, {kind: 'attack', name: 'Donnerkeil', successes, baseDamage: 5, damageType: 'pain', ranged: true, effects: [], attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []}, actor, target, {defense: 0});
    }
  });
  P('Flinkheit der Artemis', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Flinkheit der Artemis') ? {cost: {}, hint: L('free reaction, once per round: 1 AP for an elixir die of mind damage', 'freie Reaktion, einmal pro Runde: 1 Ap für Elixierwürfel Geistschaden')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Flinkheit der Artemis', 'round');
      const rolled = await api.elixirDice(1);
      await api.damage(actor, rolled, {type: 'mind'});
      await actor.update({'system.encounter.ap.remaining': num(actor.system.encounter?.ap?.remaining) + 1});
      notes.push(`+1 AP, ${rolled} ${L('mind damage', 'Geistschaden')}`);
    }
  });
}
