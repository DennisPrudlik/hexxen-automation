/**
 * Enemy traits and action powers of the core rules (Buch der Regeln 2, second edition).
 *
 * Traits and powers are matched by their German name, as the bestiaries write them in a creature's notes
 * ("Ätherischer Körper (-3)" also answers to "Ätherischer Körper"). Only mechanics are encoded here; the rule texts
 * stay in the books and in the compendium items.
 *
 * What is automated depends on what the module can know. It does not track which enemy is bound to which hunter,
 * so traits that hinge on bonds are offered to the GM as a button on the result card or come as a reminder.
 *
 * Handler overview (see scripting.mjs):
 *   preDamage / postDamage          per target, GM's client; `side` says whether the trait's owner attacks or is hit
 *   beforeDefeat / defeated         the owner is about to go down / went down
 *   reactions / attackerReactions   buttons on the result card for the GM (cost in Hex), answered by `react`
 *   uses                            buttons for an action power that needs no roll, answered by `react`
 *   ini0 / combatStart
 */
import {MODULE_ID, isActiveGM} from '../const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerNpcCorePowers(api) {
  const P = api.registerPower;
  const A = api.actor;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const firstNumber = (text, fallback = 0) => {
    const m = String(text ?? '').match(/(\d+)/);
    return m ? Number(m[1]) : fallback;
  };
  const diceCount = (text, fallback = 1) => {
    const m = String(text ?? '').match(/(\d+)\s*(?:Blutw|blood di)/i);
    return m ? Number(m[1]) : fallback;
  };
  const hexOf = (actor) => num(actor?.system?.hex);
  const lepOf = (actor) => A.npcMaxLep(actor) - num(actor?.system?.health?.wound);
  const janus = async () => (await api.janusBonus(1)) > 0;
  const meleeHit = (ctx) => ctx?.kind === 'attack' && ctx.ranged === false;
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);

  /* ------------------------------------------------------------------ */
  /*  Traits that change an attack                                       */
  /* ------------------------------------------------------------------ */

  // Ätherischer Körper is read with the creature's other numbers (actor-io.mjs): weapon damage −X, immune to influences.

  P('Schleicher der Finsternis', {
    async preDamage({side, ctx, attack, target, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !target.isHunter) return;
      const levels = num(target.influences?.penaltyLevel);
      if (levels < 1) return;
      // a bonus is rolled with Janus dice; mobs with fixed successes gain one for every two points
      const gain = ctx.auto ? Math.floor(levels / 2) : await api.janusBonus(levels);
      if (gain < 1) return;
      attack.successes += gain;
      notes.push(`${name('Schleicher der Finsternis')}: +${gain} ${L('successes for the target\'s penalty levels', 'Erfolge durch die Malusstufen des Ziels')}`);
    }
  });

  P('Bandendeckung', {
    preDamage({side, ctx, target, item, notes}) {
      if (side !== 'target' || ctx.ranged !== true) return;
      const text = textOf(item);
      const per = Math.max(1, firstNumber(text.match(/(?:für je|for every)\s+(\d+)/i)?.[1], 2));
      const types = (text.match(/Typs?\s+(.+)$/i)?.[1] ?? '').split(/\s+oder\s+|\s+or\s+|,/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      const mobs = api.combatants().mobs.filter((m) => !types.length || types.some((ty) => m.name.toLowerCase().includes(ty)));
      const cut = Math.floor(mobs.length / per);
      if (cut < 1) return;
      target.reduction = num(target.reduction) + cut;
      notes.push(`${name('Bandendeckung')}: −${cut} ${L('damage', 'Schaden')} (${mobs.length} ${L('mobs', 'Bandengegner')})`);
    }
  });

  const noInsidious = (trait) => P(trait, {
    preDamage({side, ctx, notes}) {
      if (side !== 'target' || !ctx.dialog?.insidious) return;
      notes.push(`${name(trait)}: ${L('insidious attacks are not possible against this enemy. The bonus should not have counted.', 'gegen diesen Gegner sind keine heimtückischen Angriffe möglich. Der Bonus hätte nicht zählen dürfen.')}`);
    }
  });
  noInsidious('Amorpher Körper');
  noInsidious('Riesig');

  /* ------------------------------------------------------------------ */
  /*  Traits that answer a hit                                           */
  /* ------------------------------------------------------------------ */

  P('Gegenschlag', {
    async postDamage({side, ctx, result, attackerActor, item, notes, first}) {
      if (side !== 'target' || !meleeHit(ctx) || !result.hit || !A.isHunter(attackerActor) || !first('Gegenschlag')) return;
      const rolled = await api.bloodDice(diceCount(textOf(item)));
      if (rolled > 0) await api.damage(attackerActor, rolled, {type: 'pain'});
      notes.push(`${name('Gegenschlag')}: ${pain(rolled)} ${L('to', 'bei')} ${label(attackerActor)}`);
    }
  });

  P('In die Enge getrieben', {
    async postDamage({side, ctx, actor, attackerActor, notes}) {
      if (side !== 'target' || !meleeHit(ctx) || !A.isHunter(attackerActor)) return;
      if (!(await api.once(actor, 'In die Enge getrieben', 'round'))) return;
      notes.push(`${name('In die Enge getrieben')}: ${label(actor)} ${L('may strike back at once with a melee attack (once per round, costs no action).', 'darf sofort mit einem Nahkampfangriff zurückschlagen (einmal pro Runde, kostet keine Handlung).')}`);
    }
  });

  P('Wildheit', {
    async postDamage({side, ctx, result, actor, notes}) {
      if (side !== 'attacker' || !A.isMob(actor) || ctx.kind !== 'attack' || ctx.ranged === true || !result.hit) return;
      if (!(await api.once(actor, 'Wildheit', 'round'))) return;
      notes.push(`${name('Wildheit')}: ${label(actor)} ${L('follows up with a second melee attack right now.', 'führt sofort einen zweiten Nahkampfangriff aus.')}`);
    }
  });

  P('Tarnung der Geister', {
    reactions: ({actor, summary}) => (summary.lepLost > 0 && hexOf(actor) >= 1
      ? {id: 'Tarnung der Geister', label: 'Tarnung der Geister', cost: {hex: 1}, hint: L('damage −5', 'Schaden −5')} : null),
    async react({actor, summary, notes}) {
      const back = await api.heal(actor, Math.min(5, num(summary.lepLost)));
      if (lepOf(actor) > 0) await A.markDefeated(actor, false);
      notes.push(`${L('Damage reduced by', 'Schaden verringert um')} ${back}`);
    }
  });

  P('Lebensverbindung', {
    reactions: ({summary}) => (summary.defeated
      ? {id: 'Lebensverbindung', label: 'Lebensverbindung', cost: {}, hint: L('the link still holds: stays at 1 LP', 'die Verbindung besteht noch: bleibt bei 1 Lep')} : null),
    async react({actor, notes}) {
      const max = A.npcMaxLep(actor);
      await actor.update({'system.health.wound': Math.max(0, max - 1), 'system.health.value': 1});
      await A.markDefeated(actor, false);
      notes.push(L('Stays at 1 LP while the link holds, with −3 on all its rolls.', 'Bleibt bei 1 Lep, solange die Verbindung besteht, mit −3 auf alle Proben.'));
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Traits the enemy pays for after its own roll                       */
  /* ------------------------------------------------------------------ */

  P('Schicksalserfolg', {
    attackerReactions: ({actor, result, ctx}) => (!result.hit && hexOf(actor) >= 1 && (ctx.kind === 'attack' || ctx.kind === 'opposed')
      ? {id: 'Schicksalserfolg', label: 'Schicksalserfolg', cost: {hex: 1}, hint: L('wins the roll with 1 success', 'gewinnt die Probe mit 1 Erfolg')} : null),
    async react({summary, reresolve}) {
      await reresolve({successes: num(summary.defense) + 1, spent: ['Schicksalserfolg'],
        note: `${name('Schicksalserfolg')}: ${L('wins the roll with 1 success', 'gewinnt die Probe mit 1 Erfolg')}`});
    }
  });

  P('Zauberverbrennung', {
    attackerReactions: ({actor, summary}) => (summary.hit && summary.total > 0 && hexOf(actor) >= 1
      ? {id: 'Zauberverbrennung', label: 'Zauberverbrennung', cost: {hex: 1}, max: 5, hint: L('+2 damage for each Hex', '+2 Schaden pro Hex')} : null),
    async react({targetActor, summary, notes}) {
      if (!targetActor) return;
      await api.damage(targetActor, 2, {type: summary.damageType ?? 'normal', ignoreArmor: true});
      notes.push(`+2 ${L('damage to', 'Schaden bei')} ${label(targetActor)}`);
    }
  });

  // bonds are not tracked: the GM says when the condition holds, the attack is then worked out again
  const bondBonus = (trait, {successes = 0, damage = 0, hint}) => P(trait, {
    attackerReactions: ({ctx, actor}) => (ctx.kind === 'attack' && ctx.ranged !== true && !A.isHunter(actor)
      ? {id: trait, label: trait, cost: {}, hint} : null),
    async react({reresolve}) {
      const parts = [];
      if (successes) parts.push(`+${successes} ${L('success', 'Erfolg')}`);
      if (damage) parts.push(`+${damage} ${L('base damage', 'Grundschaden')}`);
      await reresolve({successesDelta: successes, baseDamageDelta: damage, spent: [trait], note: `${name(trait)}: ${parts.join(', ')}`});
    }
  });
  bondBonus('Zusammenrotten', {successes: 1, hint: L('two or more of them are bound to this hunter: +1 success', 'mindestens zwei von ihnen sind an diesen Jäger gebunden: +1 Erfolg')});
  bondBonus('Einzelkämpfer', {successes: 1, damage: 1, hint: L('it is the only enemy bound to this hunter: +1 success, +1 base damage', 'als einziger Gegner an diesen Jäger gebunden: +1 Erfolg, +1 Grundschaden')});

  /* ------------------------------------------------------------------ */
  /*  Defeat                                                              */
  /* ------------------------------------------------------------------ */

  P('Schildwache', {
    async beforeDefeat({direct, prevent}) {
      if (direct) return; // it wards off attacks and powers, not what simply happens to it
      if (await janus()) prevent(`${name('Schildwache')}: ${L('Janus symbol. The attack fizzles without effect.', 'Janussymbol. Der Angriff verpufft wirkungslos.')}`);
    }
  });

  P('Bandenwiderstand', {
    async beforeDefeat({byDamage, prevent}) {
      if (byDamage) return;
      if (await janus()) prevent(`${name('Bandenwiderstand')}: ${L('Janus symbol. The power does not affect this mob.', 'Janussymbol. Die Jägerkraft wirkt nicht auf diesen Bandengegner.')}`);
    }
  });

  P('Explosiv', {
    async defeated({actor, item, byDamage, attackerActor, ctx, notes}) {
      if (!byDamage) return;
      const dice = diceCount(textOf(item));
      const rolled = await api.bloodDice(dice);
      if (meleeHit(ctx) && A.isHunter(attackerActor)) {
        if (rolled > 0) await api.damage(attackerActor, rolled, {type: 'pain'});
        notes.push(`${name('Explosiv')}: ${label(actor)} ${L('bursts', 'zerbirst')}, ${pain(rolled)} ${L('to', 'bei')} ${label(attackerActor)}. ${L('Every other hunter bound to it takes the same.', 'Jeder weitere gebundene Jäger erleidet dasselbe.')}`);
      } else {
        notes.push(`${name('Explosiv')}: ${label(actor)} ${L('bursts', 'zerbirst')}. ${L('Every hunter bound to it takes', 'Jeder gebundene Jäger erleidet')} ${pain(rolled)}.`);
      }
    }
  });

  P('Anrückende Horde', {
    async defeated({actor, notes}) {
      if (await janus()) notes.push(`${name('Anrückende Horde')}: ${L('Janus symbol. Place a new', 'Janussymbol. Stelle einen neuen')} ${actor.name}${L('; it acts from the next round on.', ' auf; er handelt ab der nächsten Runde.')}`);
    }
  });

  P('Todesreife', {
    defeated({item, notes}) {
      notes.push(`${name('Todesreife')}: ${textOf(item)}`);
    }
  });

  P('Reittier', {
    defeated({notes}) {
      notes.push(`${name('Reittier')}: ${L('the rider falls and takes pain damage: 1 blood die from a ground mount, 3 from a hoverer, 5 from a flyer.', 'der Reiter stürzt und erleidet Schmerzschaden: 1 Blutwürfel bei bodengebundenen Reittieren, 3 bei Schwebern, 5 bei Fliegern.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Frenzy thresholds                                                   */
  /* ------------------------------------------------------------------ */

  const rageSteps = (text) => {
    const out = [];
    const re = /<\s*(\d+)\s*%\s*:?\s*([^<]*)/g;
    let m;
    while ((m = re.exec(String(text)))) {
      let text = m[2].replace(/^[\s,;:]+/, '').replace(/[\s,;(]*(?:Lep)?\s*$/i, '').trim();
      // the bracket that closed the whole trait is not part of the last step
      if ((text.match(/\)/g) ?? []).length > (text.match(/\(/g) ?? []).length) text = text.replace(/\)\s*$/, '').trim();
      out.push({pct: Number(m[1]), text});
    }
    // "< 66 %, < 50 %, < 33 %: text" – one text for several thresholds
    for (let i = out.length - 2; i >= 0; i--) if (!out[i].text) out[i].text = out[i + 1].text;
    return out;
  };
  const rageBusy = new Set();
  async function checkRage(actor) {
    if (!isActiveGM() || !A.isNpc(actor)) return;
    const trait = A.npcProfile(actor).traits.find((tr) => /^raserei|^frenzy/i.test(tr.name));
    if (!trait) return;
    const max = A.npcMaxLep(actor);
    if (max < 1) return;
    const pct = (lepOf(actor) / max) * 100;
    if (pct <= 0) return;
    const fired = new Set(actor.getFlag(MODULE_ID, 'rage') ?? []);
    const lines = [];
    for (const step of rageSteps(trait.text)) {
      const key = `${actor.uuid}:${step.pct}`;
      if (pct >= step.pct || fired.has(step.pct) || rageBusy.has(key)) continue;
      rageBusy.add(key);
      fired.add(step.pct);
      const hex = step.text.match(/^\+?\s*(\d+)\s*Hex/i);
      if (hex && actor.type === 'npcLeader') await api.gainHex(actor, Number(hex[1]));
      lines.push(`<div class="hxa-line"><i class="fas fa-fire-flame-curved"></i> <strong>${foundry.utils.escapeHTML(label(actor))}</strong>: ${foundry.utils.escapeHTML(name('Raserei'))} (&lt; ${step.pct} %) – ${foundry.utils.escapeHTML(step.text)}${hex ? ` <span class="hxa-dim">(${L('Hex added', 'Hex gutgeschrieben')})</span>` : ''}</div>`);
    }
    if (!lines.length) return;
    await actor.setFlag(MODULE_ID, 'rage', [...fired]);
    await api.note(lines.join(''), {gmOnly: true});
  }
  P('Raserei', {
    async postDamage({side, actor}) {
      if (side === 'target') await checkRage(actor);
    },
    async combatStart({actor}) {
      if (actor.getFlag(MODULE_ID, 'rage')?.length) await actor.setFlag(MODULE_ID, 'rage', []); // unsetFlag leaves list flags on unlinked token actors
      for (const key of [...rageBusy]) if (key.startsWith(`${actor.uuid}:`)) rageBusy.delete(key);
    }
  });
  Hooks.on('updateActor', (actor, change) => {
    if (change?.system?.health?.wound === undefined) return;
    checkRage(actor).catch(() => {});
  });

  /* ------------------------------------------------------------------ */
  /*  Ini 0 and the start of a fight                                      */
  /* ------------------------------------------------------------------ */

  P('Teufelsterror', {
    async ini0({actor, notes}) {
      const levels = api.combatants().hunters.reduce((sum, h) => sum + num(A.influenceLevels(h).penaltyLevel), 0);
      if (levels < 1) return;
      const healed = await api.heal(actor, levels);
      if (healed > 0) notes.push(`${label(actor)} – ${name('Teufelsterror')}: +${healed} ${L('LP for the hunters\' penalty levels', 'Lep durch die Malusstufen der Jäger')}`);
    }
  });

  P('Chaotisches Verhalten', {
    async ini0({actor, notes}) {
      const roll = await new Roll('1d6').evaluate();
      if (roll.total < 5) return;
      // a new target by lot among the hunters still standing
      const prey = api.combatants().hunters.filter((h) => Number(h.system?.health?.value) > -11);
      const next = prey[Math.floor(Math.random() * prey.length)] ?? null;
      await api.bonds?.free(actor);
      if (next) await api.bonds?.bind(actor, next);
      notes.push(`${label(actor)} – ${name('Chaotisches Verhalten')}: ${L('HeXXen symbol. It breaks away and is bound to a new target by lot', 'HeXXensymbol. Löst sich und wird per Los an ein neues Ziel gebunden')}${next ? `: ${label(next)}` : ''}.`);
    }
  });

  let cowardStamp = null;
  P('Feigheit', {
    ini0({combat, notes}) {
      const stamp = `${combat?.id}:${combat?.round}`;
      if (stamp === cowardStamp) return;
      cowardStamp = stamp;
      const {hunters, mobs, leaders} = api.combatants();
      const cowards = mobs.filter((m) => api.hasPower(m, 'Feigheit'));
      if (!cowards.length || cowards.length > hunters.length) return;
      notes.push(`${name('Feigheit')}: ${L('the cowardly mobs no longer outnumber the hunters.', 'die feigen Bandengegner sind nicht mehr in der Überzahl.')} ${leaders.length
        ? L('Those standing free withdraw until they outnumber the hunters again.', 'Freistehende ziehen sich zurück, bis sie wieder in der Überzahl sind.')
        : L('No leader is present: the fight ends, bound ones surrender.', 'Kein Anführer anwesend: Der Kampf endet, gebundene ergeben sich.')}`);
    }
  });

  P('Aura der Verzückung', {
    combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Aura der Verzückung')}: ${L('every hunter who sees it for the first time rolls Geistesstärke (−5). On a failure: an elixir die of penalty levels whenever they meet it.', 'jeder Jäger, der es zum ersten Mal erblickt, würfelt Geistesstärke (−5). Bei Misserfolg: Elixierwürfel Malusstufen bei jeder Begegnung.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Action powers without a roll                                        */
  /* ------------------------------------------------------------------ */

  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunters first, then press the button again.', 'Erst die Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));

  P('Hex-Heilung', {
    uses: () => ({id: 'heal', label: L('Heal 4 LP', '4 Lep heilen'), cost: {hex: 1}, max: 5}),
    async react({actor, notes}) {
      notes.push(`+${await api.heal(actor, 4)} ${L('LP', 'Lep')}`);
    }
  });

  P('Blutmagie', {
    uses: () => ({id: 'blood', label: L('Trade life for Hex', 'Leben gegen Hex tauschen'), cost: {}, max: 3}),
    async react({actor, notes}) {
      const jz = A.hunterCount();
      await api.damage(actor, jz * 2, {type: 'pain'});
      const hex = await api.gainHex(actor, jz);
      notes.push(`−${jz * 2} ${L('LP', 'Lep')}, +${jz} Hex (${L('now', 'jetzt')} ${hex})`);
    }
  });

  P('Arkanes Wissen', {
    uses: ({text, name: full}) => (/tausch|trade/i.test(text) ? null : {id: 'hex', label: L('Gain Hex', 'Hex erhalten'), cost: {}, max: 3, hint: `${full}: ${text}`}),
    async react({actor, text, name: full, notes}) {
      const gain = /elixier|elixir/i.test(text) ? await api.elixirDice(1) : firstNumber(`${text} ${full}`, 1);
      const hex = await api.gainHex(actor, gain);
      notes.push(`+${gain} Hex (${L('now', 'jetzt')} ${hex})`);
    }
  });

  P('Giftwolke', {
    uses: () => ({id: 'cloud', label: L('+1 inner damage level for every hunter', '+1 innere Schadensstufe für alle Jäger'), cost: {hex: 1}, max: 5}),
    async react({notes}) {
      for (const hunter of api.combatants().hunters) {
        const to = await api.addInfluence(hunter, 'innerDamage', 1);
        notes.push(`${label(hunter)}: ${L('inner damage level', 'innere Schadensstufe')} ${to}`);
      }
    }
  });

  P('Schutzfeld', {
    uses: () => ({id: 'shield', label: L('Raise the field', 'Schutzfeld errichten'), cost: {hex: 3}, max: 1}),
    async react({actor, notes}) {
      await actor.setFlag(MODULE_ID, 'shield', 5);
      notes.push(L('All damage −5. The field loses 1 in every Ini 0.', 'Aller Schaden −5. Das Feld verliert in jeder Ini 0 einen Punkt.'));
    },
    preDamage({side, actor, target, notes}) {
      const shield = num(actor.getFlag(MODULE_ID, 'shield'));
      if (side !== 'target' || shield < 1) return;
      target.reduction = num(target.reduction) + shield;
      notes.push(`${name('Schutzfeld')}: −${shield} ${L('damage', 'Schaden')}`);
    },
    async ini0({actor, notes}) {
      const shield = num(actor.getFlag(MODULE_ID, 'shield'));
      if (shield < 1) return;
      if (shield > 1) await actor.setFlag(MODULE_ID, 'shield', shield - 1);
      else await actor.unsetFlag(MODULE_ID, 'shield');
      notes.push(`${label(actor)} – ${name('Schutzfeld')}: ${shield > 1 ? `${L('now', 'jetzt')} −${shield - 1} ${L('damage', 'Schaden')}` : L('gone', 'erloschen')}`);
    },
    async combatStart({actor}) {
      if (actor.getFlag(MODULE_ID, 'shield')) await actor.unsetFlag(MODULE_ID, 'shield');
    }
  });

  P('Seelenfressen', {
    uses: () => ({id: 'eat', label: L('Devour the target\'s levels', 'Stufen des Ziels verschlingen'), cost: {}, max: 5}),
    async react({actor, text, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      const type = /äu(?:ß|ss)er|outer/i.test(text) ? 'outerDamage' : (/inner/i.test(text) ? 'innerDamage' : (/lähm|paraly/i.test(text) ? 'impediment' : 'penaltyLevel'));
      for (const hunter of list) {
        const levels = num(A.influenceLevels(hunter)[type]);
        if (levels < 1) continue;
        await A.setInfluence(hunter, type, 0);
        const healed = await api.heal(actor, levels * 5);
        const hex = await api.gainHex(actor, levels);
        notes.push(`${label(hunter)}: −${levels}. ${label(actor)}: +${healed} ${L('LP', 'Lep')}, +${levels} Hex (${L('now', 'jetzt')} ${hex})`);
      }
    }
  });

  P('Leid ausnutzen', {
    uses: ({text}) => (/gegen|against|angriff/i.test(text) ? null
      : {id: 'max', label: L('Raise the target\'s worst influence to its maximum', 'Höchsten Einfluss des Ziels auf das Maximum setzen'), cost: {hex: 2}, max: 3}),
    async react({targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      const hunter = list[0];
      const levels = A.influenceLevels(hunter);
      const type = Object.keys(api.rules.INFLUENCES).filter((k) => num(levels[k]) > 0).sort((a, b) => num(levels[b]) - num(levels[a]))[0];
      if (!type) {
        notes.push(`${label(hunter)}: ${L('has no lasting influence.', 'hat keinen anhaltenden Einfluss.')}`);
        return;
      }
      const to = await api.addInfluence(hunter, type, 5);
      notes.push(`${label(hunter)}: ${game.i18n.localize(`HXA.influence.${type}`)} ${to}`);
    }
  });

  P('Tod im Schlaf', {
    uses: () => ({id: 'sleep', label: L('2 mind damage per paralysis level (1 Hex per target)', '2 Ge pro Lähmungsstufe (1 Hex pro Ziel)'), cost: {}, max: 9}),
    async react({actor, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      for (const hunter of list) {
        const levels = num(A.influenceLevels(hunter).impediment);
        if (levels < 1) continue;
        if (!(await api.spendHex(actor, 1))) {
          notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
          break;
        }
        await api.damage(hunter, levels * 2, {type: 'mind'});
        notes.push(`${label(hunter)}: ${levels * 2} ${L('mind damage', 'Geistschaden')}`);
      }
    }
  });

  P('Unholdfeuer', {
    uses: () => ({id: 'fire', label: L('1 blood die of pain damage (1 Hex per target)', '1 Blutwürfel Schmerzschaden (1 Hex pro Ziel)'), cost: {}, max: 9}),
    async react({actor, targets, notes}) {
      const list = hunterTargets(targets);
      if (!list.length) return needTargets(notes);
      for (const hunter of list) {
        if (!(await api.spendHex(actor, 1))) {
          notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
          break;
        }
        const rolled = await api.bloodDice(1);
        if (rolled > 0) await api.damage(hunter, rolled, {type: 'pain'});
        notes.push(`${label(hunter)}: ${pain(rolled)}. ${L('Add 1 outer damage level for every enemy of that kind bound to the hunter.', 'Dazu 1 äußere Schadensstufe pro gebundenem Gegner dieser Art.')}`);
      }
    }
  });

  P('Bandenstärke', {
    uses: () => ({id: 'strength', label: L('Restore all mobs', 'Alle Bandengegner erneuern'), cost: {hex: 3}, max: 3}),
    async react({notes}) {
      const {mobs} = api.combatants();
      for (const mob of mobs) {
        await mob.update({'system.health.wound': 0, 'system.health.value': A.npcMaxLep(mob)});
        for (const type of ['outerDamage', 'innerDamage', 'penaltyLevel']) {
          if (num(A.influenceLevels(mob)[type]) > 0) await A.setInfluence(mob, type, 0);
        }
      }
      notes.push(`${mobs.length} ${L('mobs are at full LP and free of influences. They get +1 hit success until the next Ini phase of the caster.', 'Bandengegner haben volle Lep und keine Einflüsse mehr. Bis zur nächsten Ini-Phase des Zaubernden erhalten sie +1 Treffererfolg.')}`);
    }
  });

  P('Heilendes Mondlicht', {
    uses: () => ({id: 'moon', label: L('Heal all enemies', 'Alle Gegner heilen'), cost: {hex: 3}, max: 3}),
    async react({notes}) {
      const amount = A.hunterCount() * 2;
      for (const npc of api.combatants().npcs) {
        const healed = await api.heal(npc, amount);
        if (healed > 0) notes.push(`${label(npc)}: +${healed} ${L('LP', 'Lep')}`);
      }
    }
  });

  P('Bandenexplosion', {
    uses: () => ({id: 'burst', label: L('Blow up the targeted mobs (1 Hex each)', 'Markierte Bandengegner sprengen (je 1 Hex)'), cost: {}, max: 5}),
    async react({actor, targets, notes}) {
      const mobs = (targets ?? []).filter((a) => A.isMob(a)).slice(0, 5);
      if (!mobs.length) {
        notes.push(L('Target up to five mobs first, then press the button again.', 'Erst bis zu fünf Bandengegner als Ziel markieren, dann den Knopf noch einmal drücken.'));
        return;
      }
      for (const mob of mobs) {
        if (!(await api.spendHex(actor, 1))) {
          notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
          break;
        }
        // who stands next to it, read before it is gone
        const near = (api.bonds?.of(mob) ?? []).filter((h) => A.isHunter(h));
        await A.markDefeated(mob, true);
        const rolled = await api.bloodDice(1);
        for (const h of near) if (rolled > 0) await api.damage(h, rolled, {type: 'pain'});
        notes.push(near.length ? `${label(mob)}: ${near.map(label).join(', ')} – ${pain(rolled)}` : `${label(mob)}: ${L('every hunter bound to it takes', 'jeder gebundene Jäger erleidet')} ${pain(rolled)}`);
      }
    }
  });

  // every creature the text lists gets its button; the tokens are placed by summons.mjs
  const summon = (power) => P(power, {
    uses: ({text}) => {
      const list = api.syntax.parseSummons(text);
      if (!list.length) return null;
      return list.map((s, i) => ({
        id: `summon:${i}`, label: `${s.count} × ${name(s.name)}`, cost: s.unit === 'hex' ? {hex: s.cost} : {}, max: 5,
        hint: s.unit === 'lep' ? `${s.cost} ${s.dice ? (s.dice === 'elixir' ? L('elixir die', 'Elixierwürfel') : L('blood die', 'Blutwürfel')) + ' ' : ''}${L('LP', 'Lep')}` : ''
      }));
    },
    async react({id, actor, text, notes}) {
      const s = api.syntax.parseSummons(text)[num(String(id).split(':')[1])];
      if (!s) return;
      if (s.unit === 'lep') {
        const paid = s.dice ? (s.dice === 'elixir' ? await api.elixirDice(s.cost) : await api.bloodDice(s.cost)) : s.cost;
        if (paid > 0) await api.damage(actor, paid, {type: 'pain'});
        notes.push(`${label(actor)}: −${paid} ${L('LP', 'Lep')}`);
      }
      const done = await api.summons?.place(actor, s.name, s.count);
      notes.push(api.summons ? api.summons.report(done, name(s.name), s.count) : `${L('Place', 'Stelle')} ${s.count} × ${name(s.name)}${L('. They act from the next round on.', ' auf. Sie handeln ab der nächsten Runde.')}`);
    }
  });
  summon('Beschwörung');
  summon('Blutbeschwörung');
  summon('Blut-Beschwörung');
}
