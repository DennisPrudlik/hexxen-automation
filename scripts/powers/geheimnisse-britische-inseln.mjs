/**
 * Geheimnisse der Britischen Inseln (second edition, GM book): the new enemy powers, traits and riders of the
 * appendix, the environment effects Inferno, Tunnelkampf and Zusammenschluss, and the Tyrant Slayer.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 * The comparative powers of the book (Blasphemische Litanei, Lughs Speer, the curses, Transmutation) are read from
 * the creature's notes like any other; what their free-text results mean is added here by name.
 *
 * Riders the engine does not know are registered as "+Name" ("+Sturmangriff"): their handlers run for the attack
 * that carries the rider.
 *
 * Simplifications:
 * - A bonus or penalty on an enemy's attack roll is rolled as that many HeXXen dice added or taken away.
 * - Transmutation and Fluch des Vergessens tell the GM what to change; armour, weapons and skills on the hunter's
 *   sheet are not touched.
 * - Verschmelzen mit dem Stein follows the stat blocks (initiative −1; the description says −2).
 */
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);
const POOLS = ['coups', 'ideen', 'segnungen', 'ambition', 'quintessenz', 'rage'];

export function registerGeheimnisseBritischeInseln(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const isNpc = (actor) => isMob(actor) || isLeader(actor);
  const alive = (actor) => isNpc(actor) && !actor.statuses?.has('dead');
  const fight = (combat) => !!combat?.started;
  const hexOf = (actor) => num(actor?.system?.hex);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const hasTrait = (actor, traitName) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => base(tr.name) === traitName);
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunter first, then press the button again.', 'Erst den Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const jz = () => Math.max(1, api.combatants().hunters.length);
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const setGroupEffect = (effectName, change) => E.updateCombatEffects((list) => list.flatMap((e) => {
    if (e.name !== effectName) return [e];
    const next = change(e);
    return next ? [next] : [];
  }));
  const speaker = (actor) => api.combatants().hunters[0]?.uuid === actor?.uuid;
  /** the free-text rider of this attack whose name starts like this */
  const rider = (ctx, start) => (ctx.effects ?? []).map((e) => String(e.text ?? e.name ?? '').replace(/^\+\s*/, '')).find((t) => t.toLowerCase().startsWith(start.toLowerCase())) ?? null;
  /** extra or missing dice on an enemy's roll, rolled once per attack and kept for a re-resolution */
  const dice = async (ctx, key, count) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = count > 0 ? (await api.hexxenPool(count)).successes : 0;
    return num(ctx.extra[key]);
  };

  /* ------------------------------------------------------------------ */
  /*  Comparative powers: what their free-text results do                 */
  /* ------------------------------------------------------------------ */

  P('Fluch der Untätigkeit', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first(`untätig:${targetActor.uuid}`)) return;
      await E.addEffect(targetActor, '§Untätigkeit', {});
      notes.push(`${label(targetActor)}: ${L('no reduction roll at this Ini 0 (others may still help).', 'keine Reduzierungsprobe in dieser Ini-0-Phase (Hilfeleistung bleibt möglich).')}`);
    }
  });
  P('§Untätigkeit', {
    async ini0({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Fluch der Untätigkeit')}: ${L('no reduction roll this time.', 'diesmal keine Reduzierungsprobe.')}`);
      await E.removeEffect(actor, '§Untätigkeit');
    }
  });

  P('Fluch des Vergessens', {
    postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first(`vergessen:${targetActor.uuid}`)) return;
      notes.push(`${label(targetActor)}: ${L('name one skill it may not use until the creature dies or the fight ends (at most one weapon skill and one other).', 'nenne eine Fertigkeit, die er bis zum Tod der Kreatur oder zum Ende des Kampfes nicht anwenden darf (höchstens eine Waffenfertigkeit und eine andere).')}`);
    }
  });

  P('Transmutation', {
    postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first(`transmutation:${targetActor.uuid}`)) return;
      const net = num(result.net);
      notes.push(`${label(targetActor)}: ${L(`either a piece of armour loses ${Math.floor(net / 2)} armour (the hunter gains AP equal to 6 − its armour) or a weapon loses ${net} base damage. Change it on the sheet; it can be repaired later.`, `entweder verliert ein Panzerteil ${Math.floor(net / 2)} Pw (der Jäger erhält Ap in Höhe von 6 − Pw) oder eine Waffe ${net} Grundschaden. Bitte auf dem Bogen ändern; es lässt sich später reparieren.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Action powers without a comparative roll                            */
  /* ------------------------------------------------------------------ */

  P('Aura der Schatten', {
    uses: ({actor}) => (api.isUsed(actor, 'Aura der Schatten', 'combat') || groupEffect('§Schattenmarker') ? null
      : {id: 'aura', label: L('5 shadow markers', '5 Schattenmarker'), cost: {hex: 3}, max: 1, hint: L('every hunter rolls at −1 per marker; one marker goes at each Ini 0; once per fight', 'jeder Jäger würfelt mit −1 pro Marker; in jeder Ini 0 verschwindet ein Marker; einmal pro Kampf')}),
    async react({actor, notes}) {
      await api.once(actor, 'Aura der Schatten', 'combat');
      await E.addCombatEffect({name: '§Schattenmarker', value: 5});
      notes.push(L('5 shadow markers: every hunter has −5 on all tests, one less after each Ini 0. This penalty cannot be reduced.', '5 Schattenmarker: jeder Jäger hat −5 auf alle Proben, nach jeder Ini 0 einen weniger. Dieser Malus lässt sich nicht abbauen.'));
    }
  });
  P('§Schattenmarker', {
    rollBonus: ({item}) => -num(item.effect?.value),
    async ini0({actor, notes}) {
      const effect = groupEffect('§Schattenmarker');
      if (!speaker(actor) || !effect) return;
      const left = num(effect.value) - 1;
      await setGroupEffect('§Schattenmarker', (e) => (left > 0 ? {...e, value: left} : null));
      notes.push(`${name('Aura der Schatten')}: ${left > 0 ? `${left} ${L('shadow markers left', 'Schattenmarker übrig')}` : L('the shadows are gone.', 'die Schatten sind verschwunden.')}`);
    }
  });

  P('Choral der Sidhe', {
    uses: () => Array.from({length: 5}, (_, i) => ({id: `choir:${i + 1}`, label: `${i + 1} ${L(i ? 'singers' : 'singer', i ? 'Sänger' : 'Sänger')}`, cost: {}, max: 1,
      hint: L('each of them gives up its action: a blood die of mind damage and 1 penalty level per singer for the targeted hunter', 'jeder gibt seine Handlung auf: Blutwürfel Geistschaden und 1 Malusstufe pro Sänger für den markierten Jäger')})),
    async react({id, targets, notes}) {
      const hunter = hunterTargets(targets)[0];
      if (!hunter) return needTargets(notes);
      const n = Math.max(1, Math.min(5, num(String(id).split(':')[1])));
      const rolled = await api.bloodDice(n);
      if (rolled > 0) await api.damage(hunter, rolled, {type: 'mind'});
      const to = await api.addInfluence(hunter, 'penaltyLevel', n);
      notes.push(`${label(hunter)}: ${rolled} ${L('mind damage', 'Geistschaden')}, ${influence('penaltyLevel')} ${to}`);
      return undefined;
    }
  });

  P('Horn der Túatha', {
    uses: ({actor, text}) => (hexOf(actor) >= 3 || !isLeader(actor)
      ? {id: 'horn', label: L('sound the horn', 'das Horn blasen'), cost: isLeader(actor) ? {hex: 3} : {}, max: 1, hint: L(`rolls ${num(String(text).match(/auf\s+(\d+)/i)?.[1]) || '?'} dice: one mob per success attacks once more in its next phase and is then defeated`, `würfelt ${num(String(text).match(/auf\s+(\d+)/i)?.[1]) || '?'} Würfel: pro Erfolg greift ein Bandengegner in seiner nächsten Phase einmal zusätzlich an und ist danach besiegt`)} : null),
    async react({text, notes}) {
      const pool = num(String(text).match(/auf\s+(\d+)/i)?.[1]);
      const n = pool > 0 ? (await api.hexxenPool(pool)).successes : 0;
      notes.push(pool > 0
        ? L(`${pool} dice, ${n} successes: pick ${n} friendly mobs. Each attacks once more in its next phase and is taken out as defeated after it.`, `${pool} Würfel, ${n} Erfolge: wähle ${n} verbündete Bandengegner. Jeder greift in seiner nächsten Phase einmal zusätzlich an und wird danach als besiegt entfernt.`)
        : L('Roll the test named in the power: one mob per success attacks once more in its next phase and is then defeated.', 'Würfle die in der Kraft genannte Probe: pro Erfolg greift ein Bandengegner in seiner nächsten Phase einmal zusätzlich an und ist danach besiegt.'));
    }
  });

  P('Konzentrierte Regeneration', {
    uses: () => [1, 2, 3].map((n) => ({id: `rest:${n}`, label: `${n} ${L(n > 1 ? 'actions' : 'action', n > 1 ? 'Handlungen' : 'Handlung')}: ${n * 10} %`, cost: {}, max: 1,
      hint: L('heals a tenth of its starting LP per action and raises its armour until Ini 0', 'heilt pro Handlung ein Zehntel der Start-Lep und erhöht bis Ini 0 den Pw')})),
    async react({id, actor, text, notes}) {
      const n = Math.max(1, Math.min(3, num(String(id).split(':')[1])));
      const healed = await api.heal(actor, Math.ceil(A.npcMaxLep(actor) / 10) * n);
      const per = num(String(text).match(/\+\s*(\d+)\s*Pw/i)?.[1]);
      let armour = '';
      if (per > 0 && isLeader(actor)) {
        const up = per * n;
        const total = E.effectValue(actor, '§Regenerationspanzer') + up;
        await actor.update({'system.armorValue': num(actor.system.armorValue) + up});
        await E.addEffect(actor, '§Regenerationspanzer', {value: total, restore: {path: 'system.armorValue', delta: -total}});
        armour = `, ${L('armour', 'Pw')} +${up} ${L('until Ini 0', 'bis Ini 0')}`;
      }
      notes.push(`${label(actor)}: +${healed} ${L('LP', 'Lep')}${armour}`);
    }
  });
  P('§Regenerationspanzer', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Regenerationspanzer');
    }
  });

  P('Technisches Versagen', {
    uses: ({actor}) => (hexOf(actor) >= 2 ? {id: 'fail', label: L('a device fails', 'ein Gerät versagt'), cost: {hex: 2}, max: 3,
      hint: L('a complex device of the targeted hunter (musket, pistol, Mechanikum, sorbonnic gear) stops working until this creature dies or the fight ends', 'ein komplexes Gerät des markierten Jägers (Muskete, Pistole, Mechanikum, sorbonnisches Gerät) versagt, bis diese Kreatur stirbt oder der Kampf endet')} : null),
    react({actor, targets, notes}) {
      const hunter = hunterTargets(targets)[0];
      notes.push(`${hunter ? label(hunter) : L('The hunter', 'Der Jäger')}: ${L('one complex device of your choice is dead until', 'ein komplexes Gerät deiner Wahl ist außer Funktion, bis')} ${label(actor)} ${L('dies or the fight ends. In doubt a Janus die decides whether a device counts as complex.', 'stirbt oder der Kampf endet. Im Zweifel entscheidet ein Januswürfel, ob ein Gerät als komplex gilt.')}`);
    }
  });

  P('Verschmelzen mit dem Stein', {
    uses: ({actor}) => (hexOf(actor) >= 1 && E.effectValue(actor, '§Versteinert') < 5
      ? {id: 'stone', label: L('armour +1, attacks −1, initiative −1', 'Pw +1, Angriffe −1, Ini −1'), cost: {hex: 1}, max: 1, hint: L('until the fight ends; not if the initiative would drop below 1', 'bis zum Ende des Kampfes; nicht, wenn die Ini unter 1 fiele')} : null),
    async react({actor, notes}) {
      const n = E.effectValue(actor, '§Versteinert') + 1;
      if (isLeader(actor)) await actor.update({'system.armorValue': num(actor.system.armorValue) + 1});
      await E.addEffect(actor, '§Versteinert', {value: n, restore: isLeader(actor) ? {path: 'system.armorValue', delta: -n} : undefined});
      notes.push(`${label(actor)}: ${L('armour', 'Pw')} +${n}, ${L('attacks', 'Angriffe')} −${n}. ${L('Lower its initiative by 1 in the tracker.', 'Seine Ini im Tracker um 1 senken.')}`);
    }
  });
  P('§Versteinert', {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack') return;
      const lost = Math.min(num(attack.successes), await dice(ctx, 'stein', E.effectValue(actor, '§Versteinert')));
      if (lost < 1) return;
      attack.successes = num(attack.successes) - lost;
      notes.push(`${name('Verschmelzen mit dem Stein')}: −${lost} ${L('successes', 'Erfolge')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('Bandenvermehrung', {
    uses: ({actor}) => ({id: 'breed', label: L('double the mobs of this kind', 'die Bandengegner dieser Art verdoppeln'), cost: {}, max: 1, hint: `${label(actor)}: ${L('all of them give up their action; at most twice the number of hunters in all', 'alle geben ihre Handlung auf; insgesamt höchstens doppelt so viele wie Jäger')}`}),
    react({actor, notes}) {
      const have = api.combatants().mobs.filter((m) => m.name === actor.name).length;
      const more = Math.max(0, Math.min(have, jz() * 2 - have));
      notes.push(more > 0
        ? L(`${have} × ${label(actor)}: place ${more} more, standing free. They act in this round but cannot multiply again in it.`, `${have} × ${label(actor)}: stelle ${more} weitere frei stehend auf. Sie handeln noch in dieser Runde, dürfen sich in ihr aber nicht erneut vermehren.`)
        : L(`${have} × ${label(actor)}: the limit of ${jz() * 2} is reached.`, `${have} × ${label(actor)}: die Grenze von ${jz() * 2} ist erreicht.`));
    }
  });

  P('Verlockung', {
    // a hunter who turns on this creature must first resist the lure, once per round
    preDamage({side, ctx, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(attackerActor)) return;
      ctx.extra ??= {};
      if (!ctx.extra.lure && api.isUsed(attackerActor, 'Verlockung')) return;
      ctx.extra.lure = true;
      notes.push(`${name('Verlockung')}: ${label(attackerActor)} ${L('had to pass Geistesstärke at −3 before this. Failed: press the button.', 'musste vorher Geistesstärke mit −3 bestehen. Misslungen: den Knopf drücken.')}`);
    },
    async postDamage({side, ctx, attackerActor, first}) {
      if (side === 'target' && ctx.extra?.lure && first('lure')) await api.once(attackerActor, 'Verlockung', 'round');
    },
    reactions: ({actor, ctx, attackerActor}) => (isNpc(actor) && A.isHunter(attackerActor) && ctx.extra?.lure
      ? {id: 'Verlockung', label: L('Lure: the test failed', 'Verlockung: Probe misslungen'), cost: {}, hint: L('the hunter loses a blood die of AP; either way the lure is done for this round', 'der Jäger verliert Blutwürfel Ap; so oder so ist die Verlockung für diese Runde erledigt')} : null),
    async react({attackerActor, notes}) {
      if (!attackerActor) return;
      const have = num(attackerActor.system?.encounter?.ap?.remaining);
      const lost = Math.min(have, await api.bloodDice(1));
      if (lost > 0) await attackerActor.update({'system.encounter.ap.remaining': have - lost});
      notes.push(`${label(attackerActor)}: −${lost} AP`);
    }
  });

  P('Todesverschmelzung', {
    async defeated({actor, notes}) {
      const heir = api.combatants().npcs.find((n) => n.name === actor.name && n.uuid !== actor.uuid && alive(n));
      if (!heir) return;
      const healed = await api.heal(heir, A.npcMaxLep(heir));
      const n = Math.min(5, E.effectValue(heir, '§Verschmolzen') + 1);
      await E.addEffect(heir, '§Verschmolzen', {value: n});
      notes.push(`${name('Todesverschmelzung')}: ${label(heir)} +${healed} ${L('LP', 'Lep')}, +${n} ${L('on all its rolls', 'auf alle seine Proben')}`);
    }
  });
  P('§Verschmolzen', {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker') return;
      const more = await dice(ctx, 'verschmolzen', E.effectValue(actor, '§Verschmolzen'));
      if (more < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Todesverschmelzung')}: +${more} ${L('successes', 'Erfolge')}`);
    }
  });

  const sacrificed = (actor) => E.effectsOf(actor).find((e) => e.name === '§Waffenopfer')?.attacks ?? [];
  P('Waffenopfer', {
    attackerReactions: ({actor, ctx}) => (isNpc(actor) && ctx.kind === 'attack' && ctx.name && !sacrificed(actor).includes(ctx.name)
      ? {id: 'Waffenopfer', label: 'Waffenopfer', cost: {}, hint: L('+5 on this attack and it deals mind damage; the creature cannot use this attack again in this fight', '+5 auf diesen Angriff, und er richtet Geistschaden an; die Kreatur kann diesen Angriff in diesem Kampf nicht mehr einsetzen')} : null),
    async react({actor, ctx, reresolve}) {
      const more = (await api.hexxenPool(5)).successes;
      await E.addEffect(actor, '§Waffenopfer', {attacks: [...sacrificed(actor), ctx.name]});
      await reresolve({successesDelta: more, mods: {damageType: 'mind'}, spent: ['Waffenopfer'], note: `${name('Waffenopfer')}: +5 ${L('dice', 'Würfel')}, +${more} ${L('successes', 'Erfolge')}, ${L('mind damage', 'Geistschaden')}`});
    },
    preDamage({side, ctx, actor, notes}) {
      // a later use of an attack that was given up
      if (side === 'attacker' && ctx.kind === 'attack' && sacrificed(actor).includes(ctx.name) && !ctx.extra?.mods?.damageType) {
        notes.push(`${name('Waffenopfer')}: ${L('this attack was given up earlier in the fight – it should not be used again.', 'dieser Angriff wurde früher im Kampf geopfert – er darf nicht mehr eingesetzt werden.')}`);
      }
    }
  });

  P('Variable Immunität', {
    // Ini 0, before its levels hurt it: immune to the worse of the two for the rest of the fight, once
    async ini0Damage({actor, dmg, notes}) {
      if (!isNpc(actor) || E.hasEffect(actor, '§Variable Immunität')) return;
      const levels = A.influenceLevels(actor);
      const type = num(levels.innerDamage) > num(levels.outerDamage) ? 'innerDamage' : 'outerDamage';
      if (num(levels[type]) < 1) return;
      await E.addEffect(actor, '§Variable Immunität', {value: type});
      await A.setInfluence(actor, type, 0);
      const other = type === 'innerDamage' ? 'outerDamage' : 'innerDamage';
      dmg.amount = api.rules.ini0Damage(type === 'outerDamage' ? 0 : num(levels.outerDamage), type === 'innerDamage' ? 0 : num(levels.innerDamage));
      notes.push(`${name('Variable Immunität')}: ${L('immune to', 'immun gegen')} ${influence(type)} ${L('for the rest of the fight', 'für den Rest des Kampfes')}${num(levels[other]) > 0 ? '' : L(' – no damage this time', ' – diesmal kein Schaden')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Riders ("+Name")                                                    */
  /* ------------------------------------------------------------------ */

  P('+Sturmangriff', {
    // with the bond tracker: the creature charges when it is not bound as the blow starts
    async preDamage({side, actor, ctx, attack, notes}) {
      if (side !== 'attacker' || !isNpc(actor) || ctx.kind !== 'attack' || !rider(ctx, 'Sturmangriff') || !api.bonds) return;
      ctx.extra ??= {};
      // a bound creature keeps the GM's button: it may have stood free when its phase began
      if (ctx.extra.charged === undefined && api.bonds.isFree(actor)) {
        const text = rider(ctx, 'Sturmangriff') ?? '';
        const x = num(text.match(/\+\s*(\d+)/)?.[1]) || 1;
        ctx.extra.charged = /bonus/i.test(text) || isLeader(actor) ? (await api.hexxenPool(x)).successes : x;
      }
      if (num(ctx.extra.charged) < 1 || num(attack.successes) < 1) return;
      attack.successes = num(attack.successes) + num(ctx.extra.charged);
      notes.push(`${name('Sturmangriff')}: +${ctx.extra.charged} ${L('successes – it stood free', 'Erfolge – er stand frei')}`);
    },
    attackerReactions: ({actor, ctx}) => (isNpc(actor) && ctx.kind === 'attack' && rider(ctx, 'Sturmangriff') && ctx.extra?.charged === undefined
      ? {id: 'Sturmangriff', label: L('Charge: it stood free at the start of its phase', 'Sturmangriff: er stand zu Beginn seiner Phase frei'), cost: {}, hint: rider(ctx, 'Sturmangriff')} : null),
    async react({actor, ctx, reresolve}) {
      const text = rider(ctx, 'Sturmangriff') ?? '';
      const x = num(text.match(/\+\s*(\d+)/)?.[1]) || 1;
      // mobs gain successes outright, leaders a bonus on the roll
      const more = /bonus/i.test(text) || isLeader(actor) ? (await api.hexxenPool(x)).successes : x;
      await reresolve({successesDelta: more, spent: ['Sturmangriff'], note: `${name('Sturmangriff')}: +${more} ${L('successes', 'Erfolge')}`});
    }
  });

  P('+Zucht', {
    postDamage({side, ctx, result, notes, first}) {
      if (side !== 'attacker' || !result.hit || !first('Zucht')) return;
      notes.push(`${name('Zucht')}: ${L('place now', 'stelle jetzt auf')} – ${rider(ctx, 'Zucht') ?? ''}. ${L('They act in this round but cannot breed themselves in it.', 'Sie handeln noch in dieser Runde, können in ihr aber nicht selbst züchten.')}`);
    }
  });

  P('+Bandenheilung', {
    attackerReactions: ({actor, ctx, result}) => (isNpc(actor) && ctx.kind === 'attack' && result.hit
      ? {id: 'Bandenheilung', label: L('Mob healing: the targeted mob is whole again', 'Bandenheilung: der markierte Bandengegner ist wieder heil'), cost: {}, hint: L('or it loses its bond instead – then do not press', 'oder er verliert stattdessen seine Bindung – dann nicht drücken')} : null),
    async react({targets, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
      if (!mob) {
        notes.push(L('Target the mob first, then press the button again.', 'Erst den Bandengegner als Ziel markieren, dann den Knopf noch einmal drücken.'));
        return;
      }
      notes.push(`${label(mob)}: +${await api.heal(mob, A.npcMaxLep(mob))} ${L('LP', 'Lep')}`);
    }
  });

  P('+Höchster Einflussverlust', {
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result.hit || !A.isHunter(targetActor) || !first(`verlust:${targetActor.uuid}`)) return;
      const per = /je\s*2|every\s*2|per\s*2/i.test(rider(ctx, 'Höchster Einflussverlust') ?? '') ? 2 : 1;
      const n = Math.floor(num(result.net) / per);
      const key = [...POOLS].sort((a, b) => res(targetActor, b) - res(targetActor, a))[0];
      if (n < 1 || res(targetActor, key) < 1) return;
      const lost = Math.min(n, res(targetActor, key));
      await api.changeResource(targetActor, key, -lost);
      notes.push(`${name('Höchster Einflussverlust')}: ${label(targetActor)} −${lost} ${resource(key)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  const burn = async ({actor, notes}) => {
    const level = num(groupEffect('§Inferno')?.value);
    if (level < 1 || !A.isHunter(actor)) return;
    notes.push(`${name('Inferno')} (${level}): ${label(actor)} ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', level)}`);
  };
  if (G.environment) {
    G.environment('Inferno', {value: 5,
      note: (value) => L(`Inferno, level ${value}: now and at the start of every round each hunter takes that many levels of outer damage; the level drops by 1 at each Ini 0. It cannot be put out. (For a smaller fire roll an elixir die and tell the players the level.)`, `Inferno, Stufe ${value}: jetzt und zu Beginn jeder Runde erleidet jeder Jäger so viele äußere Schadensstufen; die Stufe sinkt in jeder Ini 0 um 1. Es lässt sich nicht löschen. (Bei einem kleineren Brand einen Elixierwürfel werfen und den Spielern die Stufe nennen.)`),
      start: async (value, notes) => {
        for (const hunter of api.combatants().hunters) await burn({actor: hunter, notes});
      }});
    G.environment('Tunnelkampf', {note: () => L('Tunnelkampf: at most two creatures can be bound to one another; no insidious attacks unless a hunter power triggers one.', 'Tunnelkampf: höchstens zwei Wesen können aneinander gebunden sein; keine heimtückischen Attacken, außer eine Jägerkraft löst sie aus.')});
    G.environment('Zusammenschluss', {note: () => L('Zusammenschluss: at each Ini 0, as often as there are hunters, three ravens become one Mighty Raven; from round 2 three Mighty Ravens a Raven Knight; from round 3 three Raven Knights a Raven Knight Prince.', 'Zusammenschluss: in jeder Ini 0, so oft wie Jäger anwesend sind, werden drei Raben zu einem Mächtigen Raben; ab Runde 2 drei Mächtige Raben zu einem Rabenritter; ab Runde 3 drei Rabenritter zu einem Rabenritter-Fürsten.')});
  }

  P('§Inferno', {
    roundStart: burn,
    async ini0({actor, notes}) {
      const effect = groupEffect('§Inferno');
      if (!speaker(actor) || !effect) return;
      const left = num(effect.value) - 1;
      await setGroupEffect('§Inferno', (e) => (left > 0 ? {...e, value: left} : null));
      notes.push(`${name('Inferno')}: ${left > 0 ? `${L('level', 'Stufe')} ${left}` : L('burnt out.', 'ausgebrannt.')}`);
    }
  });
  P('§Tunnelkampf', {
    roundStart({actor, notes}) {
      if (speaker(actor)) notes.push(`${name('Tunnelkampf')}: ${L('at most two bound to one another, no insidious attacks.', 'höchstens zwei aneinander gebunden, keine heimtückischen Attacken.')}`);
    }
  });
  P('§Zusammenschluss', {
    ini0({actor, combat, notes}) {
      if (!speaker(actor)) return;
      const round = num(combat?.round);
      notes.push(`${name('Zusammenschluss')}: ${L(`up to ${jz()} times: 3 ravens → 1 Mighty Raven`, `bis zu ${jz()}-mal: 3 Raben → 1 Mächtiger Rabe`)}${round >= 2 ? L('; 3 Mighty Ravens → 1 Raven Knight', '; 3 Mächtige Raben → 1 Rabenritter') : ''}${round >= 3 ? L('; 3 Raven Knights → 1 Raven Knight Prince', '; 3 Rabenritter → 1 Rabenritter-Fürst') : ''}.`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  The Tyrant Slayer                                                   */
  /* ------------------------------------------------------------------ */

  const wear = (actor) => E.effectValue(actor, '§Tyrant Slayer');
  const setWear = (actor, n) => (n > 0 ? E.addEffect(actor, '§Tyrant Slayer', {value: n, keep: true}) : E.removeEffect(actor, '§Tyrant Slayer'));
  P('Tyrant Slayer', {
    options: ({mode, skillName}) => (mode === 'attack' && ['Musketen', 'Muskete'].includes(skillName)
      ? {id: 'Tyrant Slayer', label: 'Tyrant Slayer', cost: {}, max: 1, hint: L('base damage 10 and 1 penalty level per 2 successes; after the shot roll the HeXXen die for wear as the book says', 'Grundschaden 10 und 1 Malusstufe pro 2 Erfolge; nach dem Schuss den HeXXenwürfel für den Verschleiß werfen, wie das Buch es sagt')} : null),
    rollBonus: ({actor, chosen}) => (chosen?.['Tyrant Slayer'] ? -wear(actor) : 0),
    preDamage({side, ctx, attack, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Tyrant Slayer')) return;
      opts.bonusDamage += 10 - num(ctx.baseDamage);
      attack.effects.push({type: 'penaltyLevel', value: 1, per: 2, successBased: true, text: 'Tyrant Slayer'});
      notes.push(`Tyrant Slayer: ${L('base damage 10', 'Grundschaden 10')}`);
    },
    actions: ({actor, combat}) => [
      {id: 'wear', label: L('it wore out: −1 on every further shot', 'verschlissen: −1 auf jeden weiteren Schuss'), cost: {}, hint: L(`now −${wear(actor)}; it stays after the fight`, `derzeit −${wear(actor)}; bleibt nach dem Kampf bestehen`)},
      ...(!fight(combat) && wear(actor) > 0 ? [{id: 'repair', label: L('repair', 'reparieren'), cost: {fza: 1}, roll: 'Handwerken', hint: L('one leisure action: one point less per success', 'eine Freizeitaktion: pro Erfolg ein Punkt weniger')}] : [])
    ],
    async act({id, actor, successes, notes}) {
      await setWear(actor, id === 'repair' ? Math.max(0, wear(actor) - num(successes)) : wear(actor) + 1);
      notes.push(`Tyrant Slayer: −${wear(actor)}`);
    }
  });
}
