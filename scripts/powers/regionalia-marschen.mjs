/**
 * Dinge aus dem Sumpf – Regionalia Unthote Marschen (first edition): the profession variants Utrechter
 * Schildknaape and Klever Totengräber, the Berger and the Tovénaar with his fogs, the gear of the region, the
 * enemy powers and traits of the bestiary, and the environment effects of the marshes and of the adventure.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Converted for the second edition: Erkennen → Recherche, Wissensgebiete → Akademisches Wissen; acid and poison
 * are pain damage; the grades of conditions are dropped; a comparative test against a leader's attribute takes
 * the leader's level off the hunter's successes.
 *
 * Simplifications:
 * - A Tovénaar's fog is one group effect "§Zaubernebel" (kind, strength, rounds left); a new fog replaces the old.
 *   It lasts as many rounds as the best roll for it had successes.
 * - Unaufhaltsam: the module never takes AP away for paralysis gained in mid-round, so only the +3 on shedding
 *   paralysis is left, and that is added by hand.
 * - Creatures that appear (Anlockungsschrei, Grachtenruf, Anlockungsgefahr) are announced, not placed.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const GUNS = ['Pistolen', 'Musketen'];
const RANGED = [...GUNS, 'Armbrüste', 'Wurfwaffen', 'Schleuder'];

export function registerRegionaliaMarschen(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, byUuid, env} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const successWord = (n) => many(n, L('success', 'Erfolg'), L('successes', 'Erfolge'));
  const textOf = (item) => `${item?.trait?.name ?? item?.power?.name ?? ''} ${item?.trait?.text ?? item?.power?.text ?? ''}`;
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const traits = (actor) => (isNpc(actor) ? A.npcProfile(actor).traits : []);
  const undead = (actor) => isNpc(actor) && (traits(actor).some((tr) => /^(untot|undead)/i.test(tr.name))
    || /untot|undead|leiche|kadaver|ghoul|ghul|skelett|zombi|wiedergänger|vampir/i.test(`${actor.name} ${actor.system?.strategy ?? ''}`));
  const unnatural = (actor) => isNpc(actor) && (actor.system?.isUnnatural || undead(actor));
  const dice = async (ctx, key, count) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = count > 0 ? (await api.hexxenPool(count)).successes : 0;
    return num(ctx.extra[key]);
  };
  const leaderOf = (targets) => (targets ?? []).find((a) => isLeader(a) && alive(a));
  const needLeader = (notes) => notes.push(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));
  const setGroup = (effectName, data) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== effectName), ...(data ? [{name: effectName, ...data}] : [])]);

  /* ------------------------------------------------------------------ */
  /*  Profession variants                                                 */
  /* ------------------------------------------------------------------ */

  P('Blockade', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && isMob(attackerActor) && !summary.opposed && summary.hit && res(actor, 'coups') > 0
      ? {id: 'Blockade', label: name('Blockade'), cost: {coups: 1}, hint: L('the mob\'s attack fails', 'der Angriff des Bandengegners misslingt')} : null),
    async react({id, reresolve}) {
      if (id !== 'Blockade') return;
      await reresolve({successes: 0, spent: ['Blockade'], note: `${name('Blockade')}: ${L('the attack fails', 'der Angriff misslingt')}`});
    }
  });

  P('Hordendezimierung', {
    actions: ({combat}) => (fight(combat)
      ? {id: 'reap', label: name('Hordendezimierung'), cost: {ap: 1}, needs: 'mob',
        hint: L('a melee attack: the first targeted mob bound to you dies whatever its level, and you take a blood die of pain damage; on a blank or a 3 the next targeted mob dies too, and so on', 'ein Nahkampfangriff: der erste markierte, an dich gebundene Bandengegner stirbt unabhängig von seiner Stufe, und du erleidest einen Blutwürfel Schmerzschaden; bei der leeren Seite oder einer 3 stirbt auch der nächste markierte, und so weiter')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'reap') return;
      const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m));
      const down = [];
      let hurt = 0;
      for (const mob of mobs) {
        if (!(await api.defeatMob(mob, {source: 'Hordendezimierung', attackerActor: actor}))) break;
        const rolled = await api.bloodDice(1);
        down.push(`${label(mob)} (${L('blood die', 'Blutwürfel')} ${rolled})`);
        hurt += rolled;
        if (rolled !== 0 && rolled !== 3) break;
      }
      if (hurt > 0) await api.damage(actor, hurt, {type: 'pain'});
      notes.push(`${L('Slain', 'Getötet')}: ${down.join(', ') || '–'}. ${label(actor)}: ${pain(hurt)}. ${L('This is one of your three attacks this round.', 'Das ist einer deiner drei Angriffe in dieser Runde.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Berger                                                              */
  /* ------------------------------------------------------------------ */

  // Unaufhaltsam has no automation here; the name is registered by the Postreiter of the Reiseführer (reisefuehrer.mjs)
  P('Marschreisen', {});
  P('Nebelkunde I', {});
  P('Nebelkunde II', {});

  P('Findiger Berger', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Recherche', 'Erkennen', 'Aufmerksamkeit'].includes(skillName)
      ? {id: 'Findiger Berger', label: `${name('Findiger Berger')}: ${L('looking for hidden things (not for enemies)', 'Suche nach Verborgenem (nicht nach Gegnern)')}`, cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Findiger Berger']) ? 3 : 0)
  });

  P('Kampfkenntnisse: Untote', {
    options: ({mode, target}) => (mode === 'attack' && !undead(target)
      ? {id: 'Kampfkenntnisse: Untote', label: `${name('Kampfkenntnisse: Untote')}: ${L('the target is plainly undead', 'das Ziel ist offensichtlich untot')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, target, chosen}) => (mode === 'attack' && (undead(target) || num(chosen?.['Kampfkenntnisse: Untote'])) ? 2 : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Tovénaar: Nebelmeister                                              */
  /* ------------------------------------------------------------------ */

  const FOG = '§Zaubernebel';
  const fog = () => groupEffect(FOG);
  const fogStrength = (kind = null) => (fog() && (!kind || fog().kind === kind) ? num(fog().value) : 0);
  const shielded = (actor) => E.hasEffect(actor, '§Nebelschutz');
  const KINDS = {
    'Verbergender Nebel': {en: 'hunters sneaking in it add its strength to Heimlichkeit', german: 'schleichende Jäger addieren seine Stärke auf Heimlichkeit'},
    'Wirbelnder Nebel': {en: 'ranged attacks of hunters and leaders at minus its strength (not at bound enemies); mobs hit 1 less per 2 strength at range', german: 'Fernkampfangriffe von Jägern und Anführern mit Malus in Höhe der Stärke (nicht gegen gebundene Gegner); Bandengegner treffen im Fernkampf um 1 pro 2 Stärke schlechter'},
    'Ätzender Nebel': {en: 'now and at every round start each enemy takes its strength as pain damage, each hunter a blood die', german: 'jetzt und zu Beginn jeder Runde erleidet jeder Gegner die Stärke als Schmerzschaden, jeder Jäger einen Blutwürfel'}
  };
  async function corrode(notes) {
    const strength = fogStrength('Ätzender Nebel');
    if (strength < 1) return;
    const {hunters, npcs} = api.combatants();
    for (const npc of npcs.filter(alive)) await api.damage(npc, strength, {type: 'pain'});
    const hurt = [];
    for (const hunter of hunters) {
      if (shielded(hunter)) continue;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(hunter, rolled, {type: 'pain'});
      hurt.push(`${label(hunter)} ${rolled}`);
    }
    notes.push(`${name('Ätzender Nebel')}: ${L('every enemy', 'jeder Gegner')} ${pain(strength)}; ${hurt.join(', ') || '–'}`);
  }
  for (const [kind, text] of Object.entries(KINDS)) {
    P(kind, {
      actions: ({actor, combat}) => (res(actor, 'ideen') > 0
        ? {id: 'fog', label: `${name(kind)}${fogStrength(kind) ? ` (${L('strength', 'Stärke')} ${fogStrength(kind)})` : ''}`, cost: {ap: fight(combat) ? 3 : 0, ideen: 1}, roll: 'Geistesstärke',
          hint: `${L('strength = successes, at most 5; casting again adds up. ', 'Stärke = Erfolge, höchstens 5; erneutes Wirken addiert sich. ')}${L(text.en, text.german)}`} : null),
      async act({id, actor, successes, combat, notes}) {
        if (id !== 'fog') return;
        const n = Math.max(0, num(successes));
        if (!fight(combat)) {
          notes.push(`${name(kind)}: ${L('strength', 'Stärke')} ${Math.min(5, n)}. ${L(text.en, text.german)}`);
          return;
        }
        const strength = Math.min(5, fogStrength(kind) + n);
        if (strength < 1) {
          notes.push(`${name(kind)}: ${L('no fog rises.', 'kein Nebel steigt auf.')}`);
          return;
        }
        await setGroup(FOG, {kind, value: strength, by: actor.uuid, rounds: Math.max(n, fog()?.kind === kind ? num(fog().rounds) : 0)});
        notes.push(`${name(kind)}: ${L('strength', 'Stärke')} ${strength}, ${many(num(fog().rounds), L('round', 'Runde'), L('rounds', 'Runden'))}. ${L(text.en, text.german)}`);
        if (kind === 'Ätzender Nebel') await corrode(notes);
      }
    });
  }
  P(FOG, {
    rollBonus({actor, mode, skillName, chosen}) {
      const f = fog();
      if (!f) return 0;
      if (f.kind === 'Verbergender Nebel') return mode === 'skill' && skillName === 'Heimlichkeit' ? num(f.value) : 0;
      if (f.kind === 'Wirbelnder Nebel') return mode === 'attack' && RANGED.includes(skillName) && !shielded(actor) && !num(chosen?.['fog:bound']) ? -num(f.value) : 0;
      return 0;
    },
    options: ({actor, mode, skillName}) => (fog()?.kind === 'Wirbelnder Nebel' && mode === 'attack' && RANGED.includes(skillName) && !shielded(actor)
      ? {id: 'fog:bound', label: `${name('Wirbelnder Nebel')}: ${L('the target is bound to you', 'das Ziel ist an dich gebunden')}`, cost: {}, max: 1, hint: L('no penalty', 'kein Malus')} : null),
    async roundStart({actor, notes}) {
      const f = fog();
      if (!f || !leadHunter(actor)) return;
      const caster = await byUuid(f.by);
      const left = num(f.rounds) - 1;
      if (left < 1 || (caster && num(caster.system?.health?.value) <= -11)) {
        await setGroup(FOG, null);
        notes.push(`${name(f.kind)}: ${L('the fog thins out and is gone.', 'der Nebel lichtet sich und vergeht.')}`);
        return;
      }
      const {name: ignored, ...kept} = f;
      await setGroup(FOG, {...kept, rounds: left});
      if (f.kind === 'Ätzender Nebel') await corrode(notes);
      if (f.kind === 'Nebel des Grauens') notes.push(`${name('Nebel des Grauens')}: ${L('its caster rolls the blood die once this round (action panel).', 'sein Erzeuger würfelt in dieser Runde einmal den Blutwürfel (Aktionsleiste).')}`);
    },
    // enemies shooting through the whirling fog
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      const strength = fogStrength('Wirbelnder Nebel');
      if (side !== 'target' || strength < 1 || ctx.kind !== 'attack' || ctx.ranged !== true || ctx.attackerIsHunter) return;
      const lost = Math.min(num(attack.successes), isMob(attackerActor) ? Math.floor(strength / 2) : await dice(ctx, 'wirbelnebel', strength));
      if (lost < 1) return;
      attack.successes = num(attack.successes) - lost;
      notes.push(`${name('Wirbelnder Nebel')}: −${successWord(lost)}`);
    }
  });

  P('Nebel des Grauens', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      const mine = fog()?.kind === 'Nebel des Grauens' && fog().by === actor.uuid;
      if (!mine) return res(actor, 'ideen') > 0 ? {id: 'dread', label: name('Nebel des Grauens'), cost: {ap: 3, ideen: 1}, hint: L('until the fight ends: once a round a blood die of mobs is taken, the lowest level first; on a blank you take an elixir die of pain damage', 'bis zum Ende des Kampfes: einmal pro Runde holt sich etwas Blutwürfel Bandengegner, die niedrigste Stufe zuerst; bei der leeren Seite erleidest du einen Elixierwürfel Schmerzschaden')} : null;
      return api.isUsed(actor, 'Nebel des Grauens', 'round') ? null : {id: 'take', label: `${name('Nebel des Grauens')}: ${L('the blood die for this round', 'der Blutwürfel dieser Runde')}`, cost: {}, hint: L('targeted mobs go first among those of the lowest level', 'markierte Bandengegner gehen unter denen der niedrigsten Stufe zuerst')};
    },
    async act({id, actor, targets, notes}) {
      if (id === 'dread') {
        await setGroup(FOG, {kind: 'Nebel des Grauens', value: 0, by: actor.uuid, rounds: 99});
        notes.push(`${name('Nebel des Grauens')}: ${L('something moves in the fog. Roll its blood die once every round (action panel).', 'etwas regt sich im Nebel. Würfle seinen Blutwürfel einmal pro Runde (Aktionsleiste).')}`);
        return;
      }
      if (id !== 'take' || fog()?.kind !== 'Nebel des Grauens') return;
      await api.once(actor, 'Nebel des Grauens', 'round');
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        const hurt = shielded(actor) ? 0 : await api.elixirDice(1);
        if (hurt > 0) await api.damage(actor, hurt, {type: 'pain'});
        notes.push(`${L('Blood die', 'Blutwürfel')} 0: ${label(actor)} ${hurt > 0 ? pain(hurt) : L('is spared by the mist ward.', 'bleibt dank Nebelschutz verschont.')}`);
        return;
      }
      const chosen = new Set((targets ?? []).map((a) => a.uuid));
      const mobs = api.combatants().npcs.filter((m) => isMob(m) && alive(m)).sort((a, b) => level(a) - level(b) || (chosen.has(b.uuid) - chosen.has(a.uuid)));
      const down = [];
      for (const mob of mobs.slice(0, rolled)) if (await api.defeatMob(mob, {source: 'Nebel des Grauens', attackerActor: actor})) down.push(label(mob));
      notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${L('taken by the fog', 'vom Nebel geholt')} – ${down.join(', ') || '–'}`);
    }
  });

  P('Nebel zerstreuen', {
    actions: ({actor, combat}) => (res(actor, 'ideen') > 0 ? [
      {id: 'clear', label: `${name('Nebel zerstreuen')}: ${L('your own or natural fog', 'eigener oder natürlicher Nebel')}`, cost: {ap: fight(combat) ? 3 : 0, ideen: 1}},
      ...(fight(combat) ? [{id: 'dispel', label: `${name('Nebel zerstreuen')}: ${L('fog made by the targeted leader', 'Nebel des markierten Anführers')}`, cost: {ap: 3, ideen: 1}, roll: 'Geistesstärke', needs: 'npc',
        hint: L('its level comes off your successes; one left is enough', 'seine As wird von deinen Erfolgen abgezogen; ein übriger genügt')}] : [])
    ] : null),
    async act({id, targets, successes, notes}) {
      if (id !== 'clear' && id !== 'dispel') return;
      if (id === 'dispel') {
        const foe = leaderOf(targets);
        if (!foe) return needLeader(notes);
        if (num(successes) - level(foe) < 1) {
          notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} – ${L('the fog stays.', 'der Nebel bleibt.')}`);
          return undefined;
        }
      }
      const gone = [];
      if (fog()) {
        gone.push(name(fog().kind));
        await setGroup(FOG, null);
      }
      for (const envName of ['Dichter Nebel', 'Nebelbank', 'Der Nebel']) {
        if (!T.running(envName)) continue;
        await T.end(envName);
        gone.push(name(envName));
      }
      notes.push(`${name('Nebel zerstreuen')}: ${gone.join(', ') || L('the fog lifts', 'der Nebel lichtet sich')}. ${id === 'dispel' ? L('Banned until the fight ends, unless the enemy casts it anew.', 'Bis zum Ende des Kampfes gebannt, sofern der Gegner ihn nicht neu wirkt.') : ''}`);
      return undefined;
    }
  });

  P('Nebelwolke', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ideen') > 0
      ? {id: 'cloud', label: name('Nebelwolke'), cost: {ap: 3, ideen: 1}, roll: 'Geistesstärke', needs: 'npc',
        hint: L('the targeted leader: its level comes off your successes, a penalty level for each one left', 'der markierte Anführer: seine As wird von deinen Erfolgen abgezogen, pro übrigem Erfolg eine Malusstufe')} : null),
    async act({id, targets, successes, notes}) {
      if (id !== 'cloud') return;
      const foe = leaderOf(targets);
      if (!foe) return needLeader(notes);
      const left = num(successes) - level(foe);
      if (left < 1) {
        notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} – ${L('the cloud does not hold.', 'die Wolke hält nicht.')}`);
        return undefined;
      }
      notes.push(`${label(foe)}: ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', left)}. ${L('While it has a penalty level from the cloud and moves to attack in melee, its target is picked at random.', 'Solange er eine Malusstufe aus der Wolke hat und sich für einen Nahkampfangriff bewegt, wird sein Ziel zufällig bestimmt.')}`);
      return undefined;
    }
  });

  P('Nebelschutz', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ideen') > 0 ? [
      {id: 'ward:self', label: `${name('Nebelschutz')}: ${L('yourself', 'du selbst')}`, cost: {ap: 3, ideen: 1}},
      {id: 'ward:other', label: `${name('Nebelschutz')}: ${L('the targeted hunter', 'der markierte Jäger')}`, cost: {ap: 3, ideen: 1}, needs: 'hunter'}
    ] : null),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('ward:')) return;
      const who = id === 'ward:other' ? (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid) : actor;
      if (!who) return;
      // an aura: it takes the place of another one
      for (const old of E.effectsOf(who).filter((e) => e.group === 'aura')) await E.removeEffect(who, old.name);
      await E.addEffect(who, '§Nebelschutz', {group: 'aura'});
      const strength = fog() ? Math.max(1, num(fog().value)) : 3;
      notes.push(`${label(who)}: +${await api.addBuffer(who, strength)} ${L('buffer LP; immune to the harm of whirling, corroding and dreadful fog until the fight ends.', 'Puffer-Lep; bis zum Ende des Kampfes immun gegen die Nachteile von wirbelndem, ätzendem und grauenvollem Nebel.')}`);
    }
  });
  P('§Nebelschutz', {});

  P('Marschgespür', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Aufmerksamkeit' ? 1 : 0)});

  P('Teil der Marschen', {
    actions: ({actor, combat}) => {
      const used = E.effectValue(actor, '§Marschen genutzt');
      const max = num(actor.system?.vitiation?.value);
      return fight(combat) && used < max && !E.hasEffect(actor, '§Teil der Marschen')
        ? {id: 'blend', label: `${name('Teil der Marschen')} (${used} / ${max})`, cost: {ap: 1}, hint: L('for the rest of the round unnatural mobs do not attack you and let go of you; your own attack ends it', 'für den Rest der Runde greifen dich widernatürliche Bandengegner nicht an und lösen sich von dir; ein eigener Angriff beendet es')} : null;
    },
    async act({id, actor, notes}) {
      if (id !== 'blend') return;
      await E.addEffect(actor, '§Marschen genutzt', {value: E.effectValue(actor, '§Marschen genutzt') + 1});
      await E.addEffect(actor, '§Teil der Marschen', {});
      notes.push(`${label(actor)}: ${L('unnatural mobs let go and look for other prey this round.', 'widernatürliche Bandengegner lassen ab und suchen sich in dieser Runde andere Beute.')}`);
    }
  });
  P('§Teil der Marschen', {
    preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !isMob(attackerActor) || !unnatural(attackerActor)) return;
      attack.successes = 0;
      notes.push(`${name('Teil der Marschen')}: ${L('this mob does not attack the hunter this round.', 'dieser Bandengegner greift den Jäger in dieser Runde nicht an.')}`);
    },
    async preAttack({actor}) {
      await E.removeEffect(actor, '§Teil der Marschen');
    },
    async postDamage({side, actor}) {
      if (side === 'attacker') await E.removeEffect(actor, '§Teil der Marschen');
    },
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Teil der Marschen');
    }
  });
  P('§Marschen genutzt', {});

  /* ------------------------------------------------------------------ */
  /*  Gear                                                                */
  /* ------------------------------------------------------------------ */

  for (const cross of ['Klever Schwurkreuz', 'Klever Schwurkreuze']) {
    P(cross, {
      rollBonus: ({actor, item, skillName}) => (skillName === 'Geistesstärke' && api.countItem(actor, item?.name ?? cross) > 0 ? 2 : 0),
      actions: ({actor, item}) => (api.countItem(actor, item?.name ?? cross) > 0
        ? {id: 'splinter', label: `${name(cross)}: ${L('you held your own in a comparative Geistesstärke test', 'du hast eine vergleichende Geistesstärke-Probe bestanden')}`, cost: {}, hint: L('the cross splinters: a blood die of pain damage', 'das Kreuz zersplittert: ein Blutwürfel Schmerzschaden')} : null),
      async act({id, actor, item, notes}) {
        if (id !== 'splinter' || !(await api.consume(actor, item?.name ?? cross))) return;
        const rolled = await api.bloodDice(1);
        if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
        notes.push(`${label(actor)}: ${pain(rolled)}`);
      }
    });
  }
  P('Utrechter Schlickschuhe', {});
  P('Lütticher Beutesack', {});

  /* ------------------------------------------------------------------ */
  /*  Enemy traits                                                        */
  /* ------------------------------------------------------------------ */

  const sr = (item, fallback) => Math.abs(num(textOf(item).match(/SR\s*[−–-]?\s*(\d+)/i)?.[1])) || fallback;
  P('Löchriger Körper', {
    preDamage({side, ctx, target, item, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !ctx.attackerIsHunter || !['Dolche', 'Dolche & Messer', 'Fechtwaffen', 'Schwerter', 'Säbel', 'Pistolen', 'Armbrüste'].includes(ctx.name)) return;
      const n = sr(item, 3);
      target.reduction = num(target.reduction) + n;
      notes.push(`${name('Löchriger Körper')}: −${n} ${L('damage', 'Schaden')}`);
    }
  });
  P('Deckungshaltung', {
    preDamage({side, ctx, target, item, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || ctx.ranged !== true) return;
      const n = sr(item, 2);
      target.reduction = num(target.reduction) + n;
      notes.push(`${name('Deckungshaltung')}: −${n} ${L('damage – only while it stands free; undo and add it back otherwise', 'Schaden – nur solange er freisteht; sonst rückgängig machen und ergänzen')}`);
    }
  });
  P('Marschregeneration', {
    async ini0({actor, notes}) {
      const max = A.npcMaxLep(actor);
      const wound = num(actor.system?.health?.wound);
      if (!alive(actor) || wound < 1 || max < 1) return;
      await api.heal(actor, wound);
      notes.push(`${label(actor)} – ${name('Marschregeneration')}: ${L('whole again (only inside the marshes).', 'wieder unversehrt (nur innerhalb der Marschen).')}`);
    }
  });
  const remind = (trait, when, text) => P(trait, {
    [when]({actor, item, notes}) {
      notes.push(`${label(actor)} – ${name(trait)}: ${text(item)}`);
    }
  });
  remind('Hinterhalt', 'combatStart', (item) => `${textOf(item).match(/\(([^)]*)\)/)?.[1] ?? ''} ${L('– its edge on the surprise test in such terrain.', '– sein Vorteil bei der Überraschungsprobe in solchem Gelände.')}`);
  P('Derwisch', {
    async postDamage({side, actor, item, result, notes}) {
      if (side !== 'target' || num(result.target?.lepLost) < 1 || result.target?.defeated) return;
      const at = num(textOf(item).match(/(\d+)\s*Lep/i)?.[1]) || 5;
      const left = A.npcMaxLep(actor) - num(actor.system?.health?.wound);
      if (left > at || E.hasEffect(actor, '§Derwisch')) return;
      await E.addEffect(actor, '§Derwisch', {});
      notes.push(`${label(actor)} – ${name('Derwisch')}: ${L('one more action per round from now on.', 'ab jetzt eine Handlung mehr pro Runde.')}`);
    }
  });
  P('§Derwisch', {});
  // Abtauchen (the hunters' power, and the trait of that name) is registered by the bond tracker (bonds.mjs)
  for (const plain of ['Untot', 'Langsam', 'Sicherheitssprung']) P(plain, {});

  /* ------------------------------------------------------------------ */
  /*  Enemy powers on a GM card                                           */
  /* ------------------------------------------------------------------ */

  P('Anlockungsschrei', {
    uses: () => (groupEffect('§Anlockungsschrei') ? {id: 'none', label: L('only once per fight', 'nur einmal pro Kampf'), cost: {}, max: 1} : {id: 'cry', label: L('the luring cry', 'der Lockschrei'), cost: {}, max: 1}),
    async react({id, actor, notes}) {
      if (id !== 'cry' || groupEffect('§Anlockungsschrei')) return;
      await E.addCombatEffect({name: '§Anlockungsschrei', by: actor.uuid, pending: true});
      notes.push(`${name('Anlockungsschrei')}: ${L(`unless ${label(actor)} dies first, mobs worth ${jz() * 4} levels appear when the next round begins.`, `stirbt ${label(actor)} nicht vorher, erscheinen zu Beginn der nächsten Runde Bandengegner mit insgesamt ${jz() * 4} Stufen.`)}`);
    }
  });
  P('§Anlockungsschrei', {
    async roundStart({actor, notes}) {
      const cry = groupEffect('§Anlockungsschrei');
      if (!cry?.pending || !leadHunter(actor)) return;
      const caller = await byUuid(cry.by);
      await setGroup('§Anlockungsschrei', {by: cry.by, pending: false});
      notes.push(`${name('Anlockungsschrei')}: ${caller && alive(caller) ? L(`mobs worth ${jz() * 4} levels arrive – place them.`, `Bandengegner mit insgesamt ${jz() * 4} Stufen treffen ein – stelle sie auf.`) : L('the cry was cut short.', 'der Schrei wurde unterbrochen.')}`);
    }
  });

  P('Geballte Macht', {
    uses: ({actor}) => (E.hasEffect(actor, '§Geballte Macht')
      ? {id: 'release', label: L('Ini 1: the gathered power strikes the targeted hunter', 'Ini 1: die gesammelte Macht trifft den markierten Jäger'), cost: {}, max: 9}
      : {id: 'gather', label: L('gather the power of its mobs', 'die Macht seiner Bandengegner sammeln'), cost: {hex: 3}, max: 9}),
    async react({id, actor, targets, notes}) {
      if (id === 'gather') {
        await E.addEffect(actor, '§Geballte Macht', {});
        notes.push(`${name('Geballte Macht')}: ${L('at Ini 1 one hunter takes 1 mind damage for every mob still standing. Use this card again then.', 'in Ini 1 erleidet ein Jäger 1 Geistschaden für jeden Bandengegner, der dann noch steht. Nutze diese Karte dann erneut.')}`);
        return;
      }
      if (id !== 'release') return;
      const who = (targets ?? []).find((a) => A.isHunter(a));
      if (!who) {
        notes.push(L('Target a hunter first.', 'Markiere zuerst einen Jäger.'));
        return;
      }
      await E.removeEffect(actor, '§Geballte Macht');
      const n = api.combatants().npcs.filter((m) => isMob(m) && alive(m)).length;
      if (n > 0) await api.damage(who, n, {type: 'mind', source: actor});
      notes.push(`${label(who)}: ${L(`${n} mind damage`, `${n} Geistschaden`)}`);
    }
  });
  P('§Geballte Macht', {});

  P('Grachtenruf', {
    uses: () => ({id: 'call', label: L('roll who comes out of the fog with them', 'würfeln, wer mit ihnen aus dem Nebel kommt'), cost: {}, max: 9}),
    async react({id, notes}) {
      if (id !== 'call') return;
      notes.push(`${name('Grachtenruf')}: ${many(await api.bloodDice(1), L('marsh corpse follows', 'Marschleiche folgt'), L('marsh corpses follow', 'Marschleichen folgen'))} ${L('the canal folk it summons (pay those as a summoning).', 'den Grachtenleuten, die er herbeiruft (diese wie eine Beschwörung bezahlen).')}`);
    }
  });

  P('Kämpft weiter!', {
    uses: () => ({id: 'rise', label: L('the targeted fallen mobs fight on with 1 LP', 'die markierten gefallenen Bandengegner kämpfen mit 1 Lep weiter'), cost: {hex: 1}, max: 9, hint: L('only those that fell this round or the last', 'nur solche, die in dieser oder der letzten Runde fielen')}),
    async react({id, targets, notes}) {
      if (id !== 'rise') return;
      const up = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && !alive(m))) {
        const max = A.npcMaxLep(mob);
        await A.markDefeated(mob, false);
        await mob.update({'system.health.wound': Math.max(0, max - 1), 'system.health.value': 1});
        up.push(label(mob));
      }
      notes.push(`${name('Kämpft weiter!')}: ${up.join(', ') || L('target the fallen mobs first', 'markiere zuerst die gefallenen Bandengegner')}${up.length ? L(' – back with 1 LP, acting in their usual phase.', ' – mit 1 Lep zurück, sie handeln in ihrer üblichen Phase.') : ''}`);
    }
  });

  P('Morastiger Boden', {
    uses: () => (T.running('Kampf im Schlamm') ? {id: 'none', label: L('the ground is mud already', 'der Boden ist bereits Morast'), cost: {}, max: 1} : {id: 'mud', label: L('turn the ground to mud', 'den Boden in Morast verwandeln'), cost: {hex: 3}, max: 1}),
    async react({id, actor, notes}) {
      if (id === 'mud') await env.start('Kampf im Schlamm', notes, {by: actor});
    }
  });

  P('Ansporn', {
    uses: () => ({id: 'spur', label: L('spur on the targeted mobs: +1 hit success this round', 'die markierten Bandengegner anspornen: +1 Treffererfolg in dieser Runde'), cost: {}, max: 9}),
    async react({id, targets, combat, notes}) {
      if (id !== 'spur') return;
      const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m));
      for (const mob of mobs) await E.addEffect(mob, '§Ansporn', {round: num(combat?.round ?? game.combat?.round)});
      notes.push(`${name('Ansporn')}: ${mobs.map(label).join(', ') || L('target its own kind first', 'markiere zuerst seinesgleichen')}`);
    }
  });
  P('§Ansporn', {
    preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || num(effectOf(actor, '§Ansporn')?.round) !== num(game.combat?.round)) return;
      attack.successes = num(attack.successes) + 1;
      notes.push(`${name('Ansporn')}: +1`);
    },
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Ansporn');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  const mud = () => L('every move costs a hunter 1 AP, mounted or not; ground-bound enemies that are not at home here are slow (a move costs an action).', 'jede Bewegung kostet einen Jäger 1 Ap, auch zu Pferd; bodengebundene Gegner, die hier nicht heimisch sind, sind langsam (eine Bewegung kostet eine Handlung).');
  env('Kampf im Schlamm', {note: () => `${name('Kampf im Schlamm')}: ${mud()}`});
  env('Knietiefer Schlick', {note: () => `${name('Knietiefer Schlick')}: ${mud()}`});
  env('Die Flut', {note: () => `${name('Die Flut')}: ${mud()} ${L('A hunter standing free can leave until Ini 0 to open an exit; with two exits open, or the painting destroyed, the flood ends.', 'Ein freistehender Jäger kann bis Ini 0 ausscheiden, um einen Ausgang zu öffnen; sind zwei Ausgänge offen oder ist das Bild zerstört, endet die Flut.')}`});
  env('Dichter Nebel', {note: () => L('Dichter Nebel: nobody, hunter or enemy, can attack at range except an enemy bound to them.', 'Dichter Nebel: niemand, weder Jäger noch Gegner, kann im Fernkampf angreifen, außer einen an ihn gebundenen Gegner.')});
  P('§Dichter Nebel', {
    postDamage({side, ctx, notes, first}) {
      if (side === 'attacker' && ctx.kind === 'attack' && ctx.ranged === true && first('Dichter Nebel')) notes.push(`${name('Dichter Nebel')}: ${L('a shot is only possible at an enemy bound to the shooter – undo if this one was not.', 'ein Schuss ist nur auf einen an den Schützen gebundenen Gegner möglich – rückgängig machen, falls dieser es nicht war.')}`);
    }
  });

  env('Anlockungsgefahr', {note: () => L('Anlockungsgefahr: the first shot from a firearm draws undead – a hidden blood die says for how many rounds, and each of those rounds mobs worth two elixir dice of levels arrive.', 'Anlockungsgefahr: der erste Schuss aus einer Feuerwaffe lockt Untote an – ein verdeckter Blutwürfel bestimmt, für wie viele Runden, und in jeder davon treffen Bandengegner mit zwei Elixierwürfeln an Stufen ein.')});
  P('§Anlockungsgefahr', {
    async postDamage({side, ctx, notes, first}) {
      const state = groupEffect('§Anlockungsgefahr');
      if (side !== 'attacker' || !ctx.attackerIsHunter || ctx.kind !== 'attack' || !GUNS.includes(ctx.name) || !state || state.fired || !first('Anlockungsgefahr')) return;
      const rounds = await api.bloodDice(1);
      await T.setGroupEffect('§Anlockungsgefahr', (e) => ({...e, fired: true, rounds}));
      notes.push(`${name('Anlockungsgefahr')}: ${L('the shot rings out across the marsh.', 'der Schuss hallt weit über die Marsch.')}`);
      await ChatMessage.create({content: `<b>${name('Anlockungsgefahr')}</b>: ${L('blood die', 'Blutwürfel')} ${rounds} – ${many(rounds, L('round', 'Runde'), L('rounds', 'Runden'))}`, speaker: {alias: 'HeXXen Automation'}, whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
    },
    async roundStart({actor, notes}) {
      const state = groupEffect('§Anlockungsgefahr');
      if (!state?.fired || !leadHunter(actor)) return;
      if (num(state.rounds) < 1) {
        await T.end('Anlockungsgefahr', false);
        return;
      }
      const levels = await api.elixirDice(2);
      await T.setGroupEffect('§Anlockungsgefahr', (e) => ({...e, rounds: num(e.rounds) - 1}));
      notes.push(`${name('Anlockungsgefahr')}: ${L(`undead mobs worth ${levels} levels arrive – place them.`, `untote Bandengegner mit insgesamt ${levels} Stufen treffen ein – stelle sie auf.`)}`);
      if (num(state.rounds) - 1 < 1) await T.end('Anlockungsgefahr', false);
    }
  });

  env('Über Bord', {
    value: (text) => Math.abs(num(String(text ?? '').match(/Über Bord\s*\(\s*[−–-]?\s*(\d)/)?.[1])),
    note: (value) => `${name('Über Bord')}: ${L(`swimmers have −${num(value)} on all tests (a box in the roll dialog; 0 calm, 1 light swell, 3 heavy swell, 5 storm) and can only fight in melee. Diving: −2 instead, safe from shots, inner damage from the second round on.`, `Schwimmende haben −${num(value)} auf alle Proben (ein Kästchen im Würfeldialog; 0 ruhig, 1 leichter, 3 starker Wellengang, 5 Sturm) und können nur im Nahkampf kämpfen. Tauchen: stattdessen −2, sicher vor Schüssen, ab der zweiten Runde innerer Schaden.`)}`
  });
  P('§Über Bord', {
    options: () => {
      const value = num(groupEffect('§Über Bord')?.value);
      return [
        ...(value > 0 ? [{id: 'bord:swim', label: `${name('Über Bord')}: ${L('you are swimming', 'du schwimmst')}`, cost: {}, max: 1, hint: `−${value}`}] : []),
        {id: 'bord:dive', label: `${name('Über Bord')}: ${L('you are under water', 'du bist untergetaucht')}`, cost: {}, max: 1, hint: '−2'}
      ];
    },
    rollBonus: ({chosen}) => (num(chosen?.['bord:dive']) ? -2 : (num(chosen?.['bord:swim']) ? -num(groupEffect('§Über Bord')?.value) : 0))
  });

  env('Trümmerfeld', {note: () => L('Trümmerfeld: once a round, before moving or attacking in melee, a hunter rolls Akrobatik at −1 (action panel); a failure costs 1 AP.', 'Trümmerfeld: einmal pro Runde würfelt ein Jäger vor einer Bewegung oder einem Nahkampfangriff Akrobatik mit −1 (Aktionsleiste); ein Misslingen kostet 1 Ap.')});
  P('§Trümmerfeld', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Trümmerfeld', 'round')
      ? {id: 'rubble', label: `${name('Trümmerfeld')}: ${L('keep your footing', 'das Gleichgewicht halten')}`, cost: {}, roll: 'Akrobatik', mod: -1} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'rubble') return;
      await api.once(actor, 'Trümmerfeld', 'round');
      notes.push(num(successes) > 0 ? `${label(actor)}: ${L('sure-footed this round.', 'in dieser Runde trittsicher.')}` : `${label(actor)}: ${L('slips', 'rutscht aus')} – −${await T.loseAp(actor, 1)} AP`);
    }
  });

  env('Immer mehr Schlick', {note: () => L('Immer mehr Schlick: at every Ini 0 each hunter rolls Muskelspiel (action panel) – +5 in round 1, one worse every round down to −5; a failure means 1 level of paralysis. It stops getting worse once the painting is destroyed.', 'Immer mehr Schlick: in jeder Ini 0 würfelt jeder Jäger Muskelspiel (Aktionsleiste) – +5 in Runde 1, jede Runde um 1 schlechter bis −5; ein Misslingen bedeutet 1 Lähmungsstufe. Ist das Bild zerstört, wird es nicht mehr schwerer.')});
  P('§Immer mehr Schlick', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Immer mehr Schlick', 'round')
      ? {id: 'silt', label: `${name('Immer mehr Schlick')}: ${L('pull free', 'sich freikämpfen')}`, cost: {}, roll: 'Muskelspiel', mod: Math.max(-5, 6 - Math.max(1, num(combat.round)))} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'silt') return;
      await api.once(actor, 'Immer mehr Schlick', 'round');
      notes.push(num(successes) > 0 ? `${label(actor)}: ${L('stays free.', 'bleibt frei.')}` : `${label(actor)}: ${influence('impediment')} ${await api.addInfluence(actor, 'impediment', 1)}`);
    }
  });

  // --- the painter's house: one effect per painting
  const painting = (envName, en, german) => env(envName, {note: () => `${name(envName)}: ${L(en, german)}`});
  painting('Der Spiegel', 'damage to the painter is cut to a blood die, and whoever dealt it takes the same as pain damage (GM: undo and apply by hand).', 'Schaden am Maler wird auf einen Blutwürfel reduziert, und der Verursacher erleidet dasselbe als Schmerzschaden (HeXXenmeisterin: rückgängig machen und von Hand anwenden).');
  painting('Der Heiler', 'in his phase the painter heals LP equal to the number of hunters × 3 (announced at every round start).', 'in seiner Phase heilt der Maler Lep in Höhe der Jägerzahl × 3 (wird zu Beginn jeder Runde gemeldet).');
  painting('Die Schützen', 'at Ini 1 a shot with 8 dice and base damage 5 at a random hunter, or at whoever attacked the painting last; it can be dodged or blocked.', 'in Ini 1 ein Schuss mit 8 Würfeln und Grundschaden 5 auf einen zufälligen Jäger oder auf den, der das Bild zuletzt angriff; Ausweichen und Schildblock sind möglich.');
  painting('Die Leichen aus der See', 'from round 2 on, as many marsh cadavers as there are hunters climb out at every round start and act in the same round.', 'ab Runde 2 klettern zu Beginn jeder Runde so viele Marschkadaver heraus, wie es Jäger gibt, und handeln noch in derselben Runde.');
  painting('Das Ding in der Tiefe', 'at Ini 1 a tentacle strikes a random hunter (or the last attacker of the painting): melee with 8 dice, base damage 2, +1 paralysis per hit level as its rider.', 'in Ini 1 schlägt ein Tentakel nach einem zufälligen Jäger (oder dem letzten Angreifer des Bildes): Nahkampf mit 8 Würfeln, Grundschaden 2, Schadenszusatz +Lähmung (je 1).');
  env('Der Nebel', {note: () => L('Der Nebel: from round 2 on a fog point is added at every round start (at most 5); every hunter has that much as a penalty on tests that matter in the fight. Blowing at the painting (Muskelspiel or Unempfindlichkeit at −3, 3 AP, action panel) takes one point off per success.', 'Der Nebel: ab Runde 2 kommt zu Beginn jeder Runde ein Nebelpunkt hinzu (höchstens 5); jeder Jäger hat so viel Malus auf kampfrelevante Proben. Kräftiges Pusten auf das Bild (Muskelspiel oder Unempfindlichkeit mit −3, 3 Ap, Aktionsleiste) nimmt pro Erfolg einen Punkt weg.')});
  P('§Der Nebel', {
    rollBonus: ({actor}) => (shielded(actor) ? 0 : -num(groupEffect('§Der Nebel')?.value)),
    async roundStart({actor, notes}) {
      const state = groupEffect('§Der Nebel');
      if (!state || !leadHunter(actor) || num(state.value) >= 5) return;
      await T.setGroupEffect('§Der Nebel', (e) => ({...e, value: num(e.value) + 1}));
      notes.push(`${name('Der Nebel')}: ${num(state.value) + 1}`);
    },
    actions: ({combat}) => (fight(combat) && num(groupEffect('§Der Nebel')?.value) > 0
      ? {id: 'blow', label: `${name('Der Nebel')}: ${L('blow the fog back into the painting', 'den Nebel ins Bild zurückpusten')}`, cost: {ap: 3}, roll: ['Muskelspiel', 'Unempfindlichkeit'], mod: -3} : null),
    async act({id, successes, notes}) {
      if (id !== 'blow') return;
      const to = Math.max(0, num(groupEffect('§Der Nebel')?.value) - Math.max(0, num(successes)));
      await T.setGroupEffect('§Der Nebel', (e) => ({...e, value: to}));
      notes.push(`${name('Der Nebel')}: ${to}`);
    }
  });
  P('§Der Heiler', {
    roundStart({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Der Heiler')}: ${L(`the painter heals ${jz() * 3} LP in his phase.`, `der Maler heilt in seiner Phase ${jz() * 3} Lep.`)}`);
    }
  });
  P('§Die Leichen aus der See', {
    roundStart({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Die Leichen aus der See')}: ${L(`${jz()} marsh cadavers climb out of the painting – place them.`, `${jz()} Marschkadaver klettern aus dem Bild – stelle sie auf.`)}`);
    }
  });
  env('Eberdings Bilder zerstören', {note: () => L(`Eberdings Bilder zerstören: a painting has ${jz() * 5} LP; shots do nothing, and only Schlagwaffen, Schwerter and Dolche escape its damage reduction of 5. On every melee attack a HeXXen die: on the raven the weapon is drawn into the picture until it is destroyed (a tethered weapon stays, at −2 on attacks).`, `Eberdings Bilder zerstören: ein Bild hat ${jz() * 5} Lep; Schüsse richten nichts aus, und nur Schlagwaffen, Schwerter und Dolche entgehen seiner Schadensreduzierung von 5. Bei jedem Nahkampfangriff ein HeXXenwürfel: beim Raben wird die Waffe ins Bild gesogen, bis es zerstört ist (eine angebundene Waffe bleibt, mit −2 auf Angriffe).`)});
  P('§Eberdings Bilder zerstören', {
    actions: ({combat}) => (fight(combat) ? {id: 'pull', label: `${name('Eberdings Bilder zerstören')}: ${L('you struck a painting in melee – does it take the weapon?', 'du hast ein Bild im Nahkampf getroffen – nimmt es die Waffe?')}`, cost: {}} : null),
    async act({id, actor, notes}) {
      if (id !== 'pull') return;
      notes.push((await api.hexxenDie()) === 'raven' ? `${label(actor)}: ${L('the weapon is drawn into the painting.', 'die Waffe wird ins Bild gesogen.')}` : `${label(actor)}: ${L('keeps hold of the weapon.', 'behält die Waffe in der Hand.')}`);
    }
  });
}
