/**
 * Hunter powers of the core rules (Buch der Regeln, second edition), second batch: actions from the action panel,
 * buttons after one's own attack, reactions of hunters standing by, auras and other lasting effects.
 *
 * Powers are matched by the German name of the item. Lasting effects are virtual powers whose names start with "§"
 * (see effects.mjs). Only mechanics are encoded here; the rule texts stay in the books and in the compendium items.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const CROSSBOW = ['Armbrüste', 'Armbrust'];
const MUSKET = ['Musketen', 'Muskete'];
const PISTOL = ['Pistolen', 'Pistole'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const lep = (actor) => num(actor?.system?.health?.value);
const wounded = (actor) => lep(actor) < 0;
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const threshold = (ctx) => num(ctx?.extra?.threshold) || 5;
const isDefense = (mode) => mode === 'parry' || mode === 'dodge';

export function registerCorePowers2(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const mobLevel = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const alive = (actor) => !actor?.statuses?.has('dead');
  const meleeAttack = (ctx) => ctx?.kind === 'attack' && MELEE.includes(ctx.name);
  const option = (id, {when, cost = {}, hint = ''}) => (args) => (when(args) ? {id, label: id, cost, max: 1, hint} : null);
  const attackWith = (list, extra = () => true) => (args) => args.mode === 'attack' && list.includes(args.skillName) && extra(args);

  /**
   * Take mobs out of the fight for a budget of points (usually their level each). Returns what is left of the budget.
   */
  async function clearMobs(mobs, budget, {notes, source, actor, cost = (level) => level, filter = () => true, verb = null}) {
    let left = num(budget);
    const done = [];
    const saved = [];
    for (const mob of mobs.filter((m) => isMob(m) && alive(m) && filter(m))) {
      const price = cost(mobLevel(mob), mob);
      if (price > left) continue;
      left -= price;
      if (verb) done.push(label(mob));
      else if (await api.defeatMob(mob, {source, attackerActor: actor})) done.push(label(mob));
      else saved.push(label(mob));
    }
    if (done.length) notes.push(`${verb ?? L('Defeated', 'Besiegt')}: ${done.join(', ')}`);
    if (saved.length) notes.push(`${L('Not affected', 'Nicht betroffen')}: ${saved.join(', ')}`);
    if (left > 0) notes.push(`${left} ${L('of', 'von')} ${num(budget)} ${L('points unused.', 'Punkten nicht verbraucht.')}`);
    return left;
  }

  /* ------------------------------------------------------------------ */
  /*  Free actions and actions without a roll                             */
  /* ------------------------------------------------------------------ */

  P('Hürden überwinden', {
    actions: ({actor}) => (!api.isUsed(actor, 'Hürden überwinden') && Object.values(A.influenceLevels(actor)).some((v) => v > 0)
      ? {cost: {coups: 1}, hint: L('all your lasting influences −1, once per round', 'alle anhaltenden Einflüsse −1, einmal pro Runde')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Hürden überwinden', 'round');
      for (const [type, level] of Object.entries(A.influenceLevels(actor))) {
        if (level < 1) continue;
        await A.setInfluence(actor, type, level - 1);
        notes.push(`${game.i18n.localize(`HXA.influence.${type}`)} ${level} → ${level - 1}`);
      }
    }
  });

  P('Gerechter Zorn', {
    actions: ({actor}) => (res(actor, 'segnungen') > 0 && !api.isUsed(actor, 'Gerechter Zorn', 'combat')
      ? {cost: wounded(actor) ? {} : {ap: 2}, costPer: {segnungen: 1}, input: {min: 1, max: Math.min(5, res(actor, 'segnungen'))},
        hint: L('turn up to 5 Blessings into Rage, once per fight', 'bis zu 5 Segnungen in Rage umwandeln, einmal pro Kampf')} : null),
    async act({actor, value, notes}) {
      await api.once(actor, 'Gerechter Zorn', 'combat');
      await api.gainResource(actor, 'rage', value, {overMax: true});
      notes.push(`+${value} Rage`);
    }
  });

  P('Ikone', {
    actions: ({actor, combat}) => (combat && res(actor, 'segnungen') > 0 && !api.isUsed(actor, 'Ikone')
      ? {costPer: {segnungen: 1}, input: {min: 1, max: wounded(actor) ? Math.min(3, res(actor, 'segnungen')) : 1}, needs: 'hunter',
        hint: L('hand a Blessing to the targeted hunter, once per round', 'eine Segnung an den markierten Jäger abgeben, einmal pro Runde')} : null),
    async act({actor, value, targets, notes}) {
      const other = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      await api.once(actor, 'Ikone', 'round');
      await api.gainResource(other, 'segnungen', value, {overMax: true});
      notes.push(`${label(other)}: +${value} ${game.i18n.localize('HXA.resource.segnungen')}`);
    }
  });

  P('Kraftreserven', {
    actions: () => ({cost: {ideen: 1}, needs: 'hunter', hint: L('the targeted hunter with 0 Coups or 0 Ideas gains 3, once per hunter and fight', 'der markierte Jäger mit 0 Coups oder 0 Ideen erhält 3, einmal pro Jäger und Kampf')}),
    async act({actor, targets, notes}) {
      const other = targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      const keys = ['coups', 'ideen'].filter((k) => res(other, k) === 0);
      if (!keys.length || !(await api.once(actor, `Kraftreserven:${other.id}`, 'combat'))) {
        await api.gainResource(actor, 'ideen', 1, {overMax: true});
        notes.push(L('Not possible for this hunter. The Idea is returned.', 'Bei diesem Jäger nicht möglich. Die Idee wird erstattet.'));
        return;
      }
      for (const key of keys) await api.gainResource(other, key, 3, {overMax: true});
      notes.push(`${label(other)}: ${keys.map((k) => `+3 ${game.i18n.localize(`HXA.resource.${k}`)}`).join(', ')}`);
    }
  });

  P('Markierung', {
    actions: () => ({cost: {ideen: 1, ap: 2}, needs: 'npc', hint: L('"5 or more successes" effects of all hunters work from 3 successes against the targeted enemy', '„Ab 5 Erfolgen“-Effekte aller Jäger wirken beim markierten Gegner ab 3 Erfolgen')}),
    async act({targets, notes}) {
      const enemy = targets.find(isNpc);
      await E.addEffect(enemy, '§Markierung');
      notes.push(`${label(enemy)}: ${L('marked until the end of the fight.', 'bis zum Ende des Kampfes markiert.')}`);
    }
  });

  P('Fecht-Etikette', {
    actions: () => ({cost: {coups: 1}, needs: 'npc', hint: L('+2 on fencing attacks against the targeted enemy', '+2 auf Fechtwaffenangriffe gegen den markierten Gegner')}),
    async act({actor, targets, notes}) {
      const enemy = targets.find(isNpc);
      await E.addEffect(actor, '§Fecht-Etikette', {target: enemy.uuid});
      notes.push(`${L('Chosen opponent', 'Gewählter Gegner')}: ${label(enemy)}`);
    },
    rollBonus: ({actor, mode, skillName, target}) => (mode === 'attack' && skillName === 'Fechtwaffen' && target
      && E.effectsOf(actor).some((e) => e.name === '§Fecht-Etikette' && e.target === target.uuid) ? 2 : 0)
  });

  P('Astrologie', {
    actions: ({actor, combat}) => (combat && ap(actor) > 0
      ? {costPer: {ap: 1}, input: {min: 1, max: Math.min(2, ap(actor))}, hint: L('in Ini 0: the targeted hunter (or you) gains 1 Quintessence per AP', 'in Ini 0: der markierte Jäger (oder du) erhält 1 Quintessenz pro Ap')} : null),
    async act({actor, value, targets, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      await api.gainResource(who, 'quintessenz', value, {overMax: true});
      notes.push(`${label(who)}: +${value} ${game.i18n.localize('HXA.resource.quintessenz')}`);
    }
  });

  P('Guerillakampf', {
    actions: ({actor, combat}) => (combat && ap(actor) > 0
      ? {costPer: {ap: 1}, input: {min: 1, max: Math.min(3, ap(actor))}, hint: L('in Ini 0: next round every hunter gets that bonus on attacks against mobs', 'in Ini 0: nächste Runde erhalten alle Jäger diesen Bonus auf Angriffe gegen Bandengegner')} : null),
    async act({value, combat, notes}) {
      await E.addCombatEffect({name: '§Guerillakampf', value, round: num(combat?.round) + 1});
      notes.push(`${L('Next round', 'Nächste Runde')}: +${value} ${L('on attacks against mobs for all hunters.', 'auf Angriffe gegen Bandengegner für alle Jäger.')}`);
    }
  });
  P('§Guerillakampf', {
    rollBonus: ({mode, target, item}) => (mode === 'attack' && isMob(target) ? num(item.effect?.value) : 0)
  });

  P('Offensive!', {
    actions: ({actor, combat}) => (combat && ap(actor) > 0
      ? {costPer: {ap: 1}, input: {min: 1, max: Math.min(2, ap(actor))}, hint: L('in Ini 0: +3 Ini per AP for all hunters next round', 'in Ini 0: +3 Ini pro Ap für alle Jäger in der nächsten Runde')} : null),
    act({value, notes}) {
      notes.push(`${L('Next round all hunters have', 'In der nächsten Runde haben alle Jäger')} +${value * 3} Ini. ${L('Set it in the tracker.', 'Bitte im Tracker eintragen.')}`);
    }
  });

  P('Aufbegehren', {
    actions: ({actor}) => (res(actor, 'ambition') > 0
      ? {cost: {ap: 1}, costPer: {ambition: 1}, input: {min: 1, max: res(actor, 'ambition')}, needs: 'mob',
        hint: L('defeat targeted mobs bound to you, one mob level per Ambition', 'markierte, an dich gebundene Bandengegner besiegen, eine Bandenstufe pro Ambition')} : null),
    async act({actor, value, targets, notes}) {
      const left = await clearMobs(targets, value, {notes, source: 'Aufbegehren', actor});
      if (left > 0) await api.gainResource(actor, 'ambition', left, {overMax: true});
    }
  });

  P('Gift versprühen', {
    actions: () => ({cost: {ap: 3}, needs: 'mob', hint: L('uses up a poison vial; an elixir die of mob levels among the targets is defeated', 'verbraucht eine Giftphiole; Elixierwürfel Bandenstufen unter den Zielen werden besiegt')}),
    async act({actor, targets, notes}) {
      const rolled = await api.elixirDice(1);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}`);
      await clearMobs(targets, rolled, {notes, source: 'Gift versprühen', actor});
    }
  });

  P('Tödliche Substanzen', {
    actions: () => ({cost: {ap: 2}, needs: 'mob', hint: L('uses up an elixir or a projectile; the targeted mob is defeated', 'verbraucht ein Elixier oder Wurfgeschoss; der markierte Bandengegner wird besiegt')}),
    async act({actor, targets, notes}) {
      const mob = targets.find((m) => isMob(m) && alive(m));
      if (!mob) return;
      const ok = await api.defeatMob(mob, {source: 'Tödliche Substanzen', attackerActor: actor});
      notes.push(`${label(mob)}: ${ok ? L('defeated', 'besiegt') : L('not affected', 'nicht betroffen')}`);
    }
  });

  P('Stets vorbereitet', {
    combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Stets vorbereitet')}: ${L('create one resource of your choice and hand it to another hunter (also above the maximum).', 'erzeuge eine beliebige Ressource und gib sie an einen anderen Jäger weiter (auch über das Maximum hinaus).')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Holy auras                                                          */
  /* ------------------------------------------------------------------ */

  async function giveAura(beneficiary, effect, notes) {
    const auras = E.effectsOf(beneficiary).filter((e) => e.group === 'aura' && e.name !== effect);
    let limit = 1;
    if (api.hasPower(beneficiary, 'Habit des Heiligen')) limit += 1;
    if (wounded(beneficiary) && (effect === '§Aura der Seraphim' || auras.some((e) => e.name === '§Aura der Seraphim'))) limit += 1;
    while (auras.length >= limit) {
      const old = auras.shift();
      await E.removeEffect(beneficiary, old.name);
      notes.push(`${name(old.name.slice(1))} ${L('ends.', 'endet.')}`);
    }
    await E.addEffect(beneficiary, effect, {group: 'aura'});
  }
  // auras of other packs (Dianas Segen) follow the same limit
  api.giveAura = giveAura;
  const aura = (power, hint) => P(power, {
    actions: () => ({cost: {segnungen: 1, ap: 1}, hint: `${L('for the targeted hunter or yourself', 'für den markierten Jäger oder dich selbst')}: ${hint}`}),
    async act({actor, targets, notes}) {
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      await giveAura(who, `§${power}`, notes);
      notes.push(`${label(who)}: ${hint}`);
    }
  });
  aura('Aura der Himmlischen Hilfe', L('loses one lasting influence level in Ini 0 (two below 0 LP)', 'baut in Ini 0 eine anhaltende Einflussstufe ab (zwei bei Lep unter 0)'));
  aura('Aura der Seraphim', L('below 0 LP: +2 on attacks and defensive reactions, and room for one more aura', 'bei Lep unter 0: +2 auf Angriffe und defensive Reaktionen sowie Platz für eine weitere Aura'));
  aura('Aura des Heiligen Blutes', L('gains a blood die of buffer LP in Ini 0', 'erhält in Ini 0 Blutwürfel Puffer-Lep'));
  aura('Aura des Vollstreckers', L('may reroll the blessing die on all attacks for free', 'darf den Segnungswürfel bei allen Angriffen kostenfrei nachwürfeln'));
  aura('Aura des Gotteskriegers', L('gains 1 Coup or 1 Idea in Ini 0', 'erhält in Ini 0 1 Coup oder 1 Idee'));

  P('§Aura der Himmlischen Hilfe', {
    async ini0({actor, notes}) {
      const levels = A.influenceLevels(actor);
      const type = Object.keys(levels).filter((k) => levels[k] > 0).sort((a, b) => levels[b] - levels[a])[0];
      if (!type) return;
      const to = Math.max(0, levels[type] - (wounded(actor) ? 2 : 1));
      await A.setInfluence(actor, type, to);
      notes.push(`${label(actor)} – ${name('Aura der Himmlischen Hilfe')}: ${game.i18n.localize(`HXA.influence.${type}`)} ${levels[type]} → ${to}`);
    }
  });
  P('§Aura der Seraphim', {
    rollBonus: ({actor, mode}) => (wounded(actor) && (mode === 'attack' || isDefense(mode)) ? 2 : 0)
  });
  P('§Aura des Heiligen Blutes', {
    async ini0({actor, notes}) {
      const gained = await api.addBuffer(actor, await api.bloodDice(1));
      if (gained > 0) notes.push(`${label(actor)} – ${name('Aura des Heiligen Blutes')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('§Aura des Gotteskriegers', {
    async ini0({actor, notes}) {
      const key = res(actor, 'ideen') < res(actor, 'coups') ? 'ideen' : 'coups';
      const gained = await api.gainResource(actor, key, 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Aura des Gotteskriegers')}: +1 ${game.i18n.localize(`HXA.resource.${key}`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Actions with a roll                                                 */
  /* ------------------------------------------------------------------ */

  P('Strafe Gottes', {
    actions: () => ({cost: {ap: 3, segnungen: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('5 pain damage per esprit star and 1 per success to the targeted enemy', '5 Schmerzschaden pro Espritstern und 1 pro Erfolg beim markierten Gegner')}),
    async act({actor, targets, successes, esprit, notes}) {
      const enemy = targets.find(isNpc);
      const amount = esprit * 5 + successes;
      if (amount > 0) await api.damage(enemy, amount, {type: 'pain', source: actor});
      notes.push(`${esprit} ${L('esprit stars', 'Espritsterne')}, ${successes} ${L('successes', 'Erfolge')}: ${amount} ${L('pain damage to', 'Schmerzschaden bei')} ${label(enemy)}`);
    }
  });

  const rain = (id, skills) => ({id, label: skills[0], cost: {}, roll: skills, needs: 'mob',
    hint: L('attack action for 3 AP, no damage: every success defeats one free-standing mob level among the targets', 'Angriffsaktion für 3 Ap, kein Schaden: jeder Erfolg besiegt eine freistehende Bandenstufe unter den Zielen')});
  P('Feuerregen', {
    actions: () => [rain('musket', MUSKET), rain('pistol', PISTOL)],
    async act({actor, targets, successes, notes}) {
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      const boundOnes = (targets ?? []).filter((m) => isMob(m) && alive(m) && api.bonds && !api.bonds.isFree(m));
      if (boundOnes.length) notes.push(`${L('Bound, so out of reach', 'Gebunden und daher außer Reichweite')}: ${boundOnes.map(label).join(', ')}`);
      await clearMobs(targets, successes, {notes, source: 'Feuerregen', actor, filter: (m) => !boundOnes.some((b) => b.uuid === m.uuid)});
    }
  });

  P('Tod der Ungerechten', {
    actions: () => ({cost: {ap: 3, segnungen: 1}, roll: 'Mystisches Wissen', needs: 'mob', hint: L('every success defeats one unnatural mob level among the targets', 'jeder Erfolg besiegt eine widernatürliche Bandenstufe unter den Zielen')}),
    async act({actor, targets, successes, notes}) {
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      await clearMobs(targets, successes, {notes, source: 'Tod der Ungerechten', actor, filter: (m) => !!m.system?.isUnnatural});
    }
  });

  P('Worte des Herrn', {
    actions: ({actor}) => ({cost: {ap: 2}, roll: 'Redekunst', needs: api.hasPower(actor, 'Schmetternder Gesang') ? 'npc' : 'mob', hint: L('targeted mobs cannot act in their next Ini phase: one success per level, one more if not unnatural', 'markierte Bandengegner können in ihrer nächsten Ini-Phase nicht handeln: ein Erfolg pro Stufe, einer mehr, wenn nicht widernatürlich')}),
    async act({actor, targets, successes, notes}) {
      notes.push(`${successes} ${L('successes', 'Erfolge')}`);
      // Regionalia Rom: with Das Ewige Gebet the mobs fall outright, with Schmetternder Gesang a leader is hurt too
      const prayer = api.hasPower(actor, 'Das Ewige Gebet');
      const before = (targets ?? []).filter((m) => isMob(m) && alive(m));
      await clearMobs(targets, successes, {notes, source: 'Worte des Herrn', actor, cost: (level, mob) => level + (mob.system?.isUnnatural ? 0 : 1),
        verb: prayer ? null : L('Cannot act in their next Ini phase', 'Können in ihrer nächsten Ini-Phase nicht handeln')});
      if (prayer) await api.gear?.prayerPool?.(actor, before.filter((m) => !alive(m)).length, notes);
      await api.gear?.shatteringSong?.(actor, targets, successes, notes);
    }
  });

  P('Gelände sondieren', {
    actions: ({actor}) => (api.isUsed(actor, 'Gelände sondieren', 'combat') ? null
      : {cost: {ap: 1}, roll: 'Aufmerksamkeit', hint: L('once per fight: one Coup or Idea per success, shared out evenly among you and your allies', 'einmal pro Kampf: pro Erfolg ein Coup oder eine Idee, gleichmäßig auf dich und deine Verbündeten verteilt')}),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Gelände sondieren', 'combat');
      notes.push(`${successes} ${L('Coups or Ideas to share out as evenly as possible (also above the maximum).', 'Coups oder Ideen möglichst gleichmäßig verteilen (auch über das Maximum hinaus).')}`);
    }
  });

  P('Glanzvolles Vorbild', {
    actions: ({actor}) => (api.isUsed(actor, 'Glanzvolles Vorbild') ? null
      : {cost: {ap: 1}, roll: 'Redekunst', hint: L('once per round: one Coup or Idea per esprit star for your allies', 'einmal pro Runde: pro Espritstern ein Coup oder eine Idee für deine Verbündeten')}),
    async act({actor, esprit, notes}) {
      await api.once(actor, 'Glanzvolles Vorbild', 'round');
      notes.push(`${esprit} ${L('esprit stars, plus one for every enemy bound to you: that many Coups or Ideas for your allies, shared out evenly (also above the maximum).', 'Espritsterne, dazu einer pro an dich gebundenem Gegner: so viele Coups oder Ideen für deine Verbündeten, gleichmäßig verteilt (auch über das Maximum hinaus).')}`);
    }
  });

  P('Verstecke auskundschaften', {
    actions: ({actor}) => (api.isUsed(actor, 'Verstecke auskundschaften', 'combat') ? null
      : {cost: {ap: 3}, roll: 'Heimlichkeit', hint: L('once per fight: 1 Ambition per success', 'einmal pro Kampf: 1 Ambition pro Erfolg')}),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Verstecke auskundschaften', 'combat');
      if (successes > 0) await api.gainResource(actor, 'ambition', successes, {overMax: true});
      notes.push(`+${successes} ${game.i18n.localize('HXA.resource.ambition')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  After one's own attack                                              */
  /* ------------------------------------------------------------------ */

  P('Panzerschmetterer', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.name === 'Schlagwaffen'
      && summary.attack >= threshold(ctx) && targetActor?.type === 'npcLeader' && num(targetActor.system.armorValue) > 0
      && (wounded(actor) || !E.effectsOf(targetActor).some((e) => e.name === '§Panzerschmetterer' && (e.by ?? []).includes(actor.uuid)))
      ? {id: 'Panzerschmetterer', label: 'Panzerschmetterer', cost: {coups: 1}, hint: L('armour −1 for the rest of the fight', 'Panzerung −1 für den Rest des Kampfes')} : null),
    async react({actor, targetActor, notes}) {
      const old = E.effectsOf(targetActor).find((e) => e.name === '§Panzerschmetterer');
      const value = num(old?.value) + 1;
      const armor = num(targetActor.system.armorValue);
      await targetActor.update({'system.armorValue': Math.max(0, armor - 1)});
      await E.addEffect(targetActor, '§Panzerschmetterer', {value, by: [...(old?.by ?? []), actor.uuid], restore: {path: 'system.armorValue', delta: value}});
      notes.push(`${label(targetActor)}: ${L('armour', 'Panzerung')} ${armor} → ${Math.max(0, armor - 1)}`);
    }
  });

  P('Gotteskraft', {
    attackerReactions: ({actor, ctx}) => (A.isHunter(actor) && meleeAttack(ctx) && !api.isUsed(actor, 'Gotteskraft') && E.effectValue(actor, '§Gotteskraft') < 5
      ? {id: 'Gotteskraft', label: 'Gotteskraft', cost: {segnungen: 2}, hint: L('this weapon deals +1 damage until the end of the fight (up to +5)', 'diese Waffe verursacht bis zum Ende des Kampfes +1 Schaden (bis +5)')} : null),
    async react({actor, ctx, notes}) {
      await api.once(actor, 'Gotteskraft', 'round');
      const value = Math.min(5, E.effectValue(actor, '§Gotteskraft') + 1);
      await E.addEffect(actor, '§Gotteskraft', {value, skill: ctx?.name ?? null});
      notes.push(`${name(ctx?.name ?? '')}: +${value} ${L('damage', 'Schaden')}`);
    },
    preDamage({side, ctx, actor, opts, notes}) {
      const effect = E.effectsOf(actor).find((e) => e.name === '§Gotteskraft');
      if (side !== 'attacker' || !effect || ctx.kind !== 'attack' || (effect.skill && effect.skill !== ctx.name)) return;
      opts.bonusDamage += num(effect.value);
      notes.push(`${name('Gotteskraft')}: +${num(effect.value)} ${L('damage', 'Schaden')}`);
    }
  });

  P('Geisterschlag', {
    attackerReactions: ({actor, ctx, result}) => (A.isHunter(actor) && meleeAttack(ctx) && num(result.damage?.reduced) > 0
      ? {id: 'Geisterschlag', label: 'Geisterschlag', cost: {segnungen: 1}, hint: L('ignore the enemy\'s traits that reduce damage', 'Eigenschaften des Gegners ignorieren, die Schaden verringern')} : null),
    async react({reresolve}) {
      await reresolve({mods: {ignoreReduction: true}, spent: ['Geisterschlag'], note: `${name('Geisterschlag')}: ${L('damage reduction ignored', 'Schadensreduzierung ignoriert')}`});
    }
  });

  P('Verkrüppeln', {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && meleeAttack(ctx) && summary.attack >= threshold(ctx) && summary.lepLost >= 1
      ? [{id: 'Verkrüppeln:gain', label: `${name('Verkrüppeln')}: +1 ${game.i18n.localize('HXA.resource.ambition')}`, cost: {}},
        {id: 'Verkrüppeln:damage', label: `${name('Verkrüppeln')}: +3 ${L('damage', 'Schaden')}`, cost: {ambition: 1}}] : null),
    async react({id, actor, targetActor, summary, notes}) {
      if (id === 'Verkrüppeln:gain') {
        await api.gainResource(actor, 'ambition', 1, {overMax: true});
        notes.push(`+1 ${game.i18n.localize('HXA.resource.ambition')}`);
      } else {
        await api.damage(targetActor, 3, {type: summary.damageType ?? 'normal', ignoreArmor: true, source: actor});
        notes.push(`+3 ${L('damage to', 'Schaden bei')} ${label(targetActor)}`);
      }
    }
  });

  P('Schneller Tod', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && summary.defeated && isMob(targetActor)
      ? {id: 'Schneller Tod', label: 'Schneller Tod', cost: {}, hint: L('target another mob first: a blood die decides up to which level it is removed', 'erst einen weiteren Bandengegner markieren: ein Blutwürfel entscheidet, bis zu welcher Stufe er entfernt wird')} : null),
    async react({actor, targets, notes}) {
      const rolled = await api.bloodDice(1);
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m) && mobLevel(m) <= rolled);
      if (mob && await api.defeatMob(mob, {source: 'Schneller Tod', attackerActor: actor})) notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${label(mob)} ${L('is removed.', 'wird entfernt.')}`);
      else notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${rolled > 0 ? L(`remove any mob up to level ${rolled}.`, `entferne einen beliebigen Bandengegner bis Stufe ${rolled}.`) : L('no effect.', 'keine Wirkung.')}`);
    }
  });

  P('Überlegene Fechtkunst', {
    async postDamage({side, ctx, actor, attack, result, targetActor, notes}) {
      if (side !== 'attacker' || !A.isHunter(actor) || !meleeAttack(ctx) || !isMob(targetActor) || result.target?.defeated) return;
      const need = {1: 1, 2: 3}[mobLevel(targetActor)] ?? 5;
      if (num(attack.successes) < need) return;
      if (await api.defeatMob(targetActor, {source: 'Überlegene Fechtkunst', attackerActor: actor})) notes.push(`${name('Überlegene Fechtkunst')}: ${label(targetActor)} ${L('is defeated', 'ist besiegt')}`);
    }
  });

  P('Pulverdampf', {
    async preAttack({ctx, actor}) {
      if (ctx.kind !== 'attack' || !MUSKET.includes(ctx.name)) return;
      const gained = await api.addBuffer(actor, await api.bloodDice(1));
      if (gained > 0) ctx.notes.push(`${name('Pulverdampf')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  P('Glatter Durchschuss', {
    postDamage({side, ctx, result, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !CROSSBOW.includes(ctx.name) || !result.target?.defeated) return;
      notes.push(`${name('Glatter Durchschuss')}: ${L('you may shoot the crossbow again at once for 1 AP (not if this was already the extra shot).', 'du darfst sofort für 1 Ap erneut mit der Armbrust schießen (nicht, wenn dies schon der Zusatzschuss war).')}`);
    }
  });

  P('Bajonett', {
    postDamage({side, ctx, actor, result, notes}) {
      if (side !== 'attacker' || !meleeAttack(ctx) || !result.hit || !api.hasPower(actor, 'Kernschuss')) return;
      notes.push(`${name('Bajonett')}: ${L('you may follow up with a Kernschuss against the same enemy (3 AP, no Idea).', 'du darfst einen Kernschuss gegen denselben Gegner anschließen (3 Ap, keine Idee).')}`);
    }
  });

  P('Stangenwirbel', {
    attackerReactions: ({actor, ctx}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.name === 'Stangenwaffen'
      ? {id: 'Stangenwirbel', label: 'Stangenwirbel', cost: {coups: 1}} : null),
    react({actor, notes}) {
      notes.push(L('Second attack against another enemy bound to you: no AP, base damage 4.', 'Zweiter Angriff gegen einen anderen an dich gebundenen Gegner: keine Ap, Grundschaden 4.')
        + (wounded(actor) ? ` ${L('Below 0 LP: a third one with base damage 2.', 'Bei Lep unter 0: ein dritter mit Grundschaden 2.')}` : ''));
    }
  });

  P('Passgenauer Treffer', (() => {
    const offer = ({ctx, summary, attackerActor}) => (A.isHunter(attackerActor) && ctx.kind === 'attack' && Object.values(summary.influences ?? {}).some((v) => v > 0)
      ? {id: 'Passgenauer Treffer', label: 'Passgenauer Treffer', cost: {ideen: 1}, hint: L('one more level of that influence (two if you or the attacker are below 0 LP)', 'eine weitere Stufe dieses Einflusses (zwei, wenn du oder der Angreifer unter 0 Lep seid)')} : null);
    return {
      attackerReactions: (args) => (A.isHunter(args.actor) ? offer(args) : null),
      allyReactions: offer,
      async react({actor, attackerActor, targetActor, summary, notes}) {
        const type = Object.entries(summary.influences ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (!type || !targetActor) return;
        const to = await api.addInfluence(targetActor, type, wounded(actor) || wounded(attackerActor) ? 2 : 1);
        notes.push(`${label(targetActor)}: ${game.i18n.localize(`HXA.influence.${type}`)} ${to}`);
      }
    };
  })());

  /* ------------------------------------------------------------------ */
  /*  When a hunter is hit                                                */
  /* ------------------------------------------------------------------ */

  P('Stange verankern', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && !summary.opposed && summary.total > 0 && summary.damageType === 'normal' && !api.isUsed(actor, 'Stange verankern', 'combat')
      ? {id: 'Stange verankern', label: 'Stange verankern', cost: {}, hint: L('armour +1 against this attack, once per fight', 'Pw +1 gegen diesen Angriff, einmal pro Kampf')} : null),
    async react({actor, reresolve}) {
      await api.once(actor, 'Stange verankern', 'combat');
      await reresolve({mods: {targetArmor: 1}, spent: ['Stange verankern'], note: `${name('Stange verankern')}: ${L('armour +1', 'Pw +1')}`});
    }
  });

  P('Arret-Stoß', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.ranged === false && !summary.opposed && summary.lepLost + summary.bufferLost >= 5
      ? {id: 'Arret-Stoß', label: 'Arret-Stoß', cost: {coups: 1}} : null),
    react({attackerActor, notes}) {
      notes.push(`${L('Attack', 'Greife')} ${attackerActor ? label(attackerActor) : ''} ${L('now with a fencing weapon (1 AP as usual; does not count against the three attacks per round).', 'jetzt mit einer Fechtwaffe an (wie üblich 1 Ap; zählt nicht gegen die drei Angriffe pro Runde).')}`);
    }
  });

  P('Gegenschlag', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.attackerIsMob && !summary.defended && !summary.opposed
      ? {id: 'Gegenschlag', label: 'Gegenschlag', cost: {}, hint: L('blood die: at the mob\'s level or more it is defeated (only against a mob bound to you)', 'Blutwürfel: ab der Bandenstufe des Gegners ist er besiegt (nur gegen einen an dich gebundenen Bandengegner)')} : null),
    async react({actor, side, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(actor) || !isMob(attackerActor)) return;
      const rolled = await api.bloodDice(1);
      if (rolled >= mobLevel(attackerActor) && await api.defeatMob(attackerActor, {source: 'Gegenschlag', attackerActor: actor})) {
        notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${label(attackerActor)} ${L('is defeated', 'ist besiegt')}`);
      } else notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${L('no effect', 'keine Wirkung')}`);
    }
  });

  P('Volle Konzentration', {
    async postDamage({side, actor, target, result, notes}) {
      if (side !== 'target' || !target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, 'Volle Konzentration', 'combat'))) return;
      const rolled = await api.elixirDice(1);
      await api.gainResource(actor, 'rage', rolled, {overMax: true});
      notes.push(`${name('Volle Konzentration')}: +${rolled} Rage`);
    }
  });

  const dropRiders = (args) => (A.isNpc(args.attackerActor) && args.ctx.kind === 'attack' && (args.ctx.effects ?? []).length && args.result.hit
    ? {id: 'Nachteil überwinden', label: 'Nachteil überwinden', cost: {ideen: 1}, hint: L('the attack\'s riders are ignored', 'die Schadenszusätze des Angriffs werden ignoriert')} : null);
  P('Nachteil überwinden', {
    reactions: (args) => (A.isHunter(args.actor) ? dropRiders(args) : null),
    allyReactions: dropRiders,
    async react({reresolve}) {
      await reresolve({mods: {stripEffects: true}, spent: ['Nachteil überwinden'], note: `${name('Nachteil überwinden')}: ${L('riders ignored', 'Schadenszusätze ignoriert')}`});
    }
  });

  const thwart = (args) => (A.isNpc(args.attackerActor) && args.ctx.kind === 'opposed' && args.summary.net > 0
    ? {id: 'Zauberwerk durchkreuzen', label: 'Zauberwerk durchkreuzen', cost: {ap: 1, segnungen: 1}, hint: L('2 pain damage to the enemy per success of difference', '2 Schmerzschaden beim Gegner pro Differenzerfolg')} : null);
  P('Zauberwerk durchkreuzen', {
    reactions: (args) => (A.isHunter(args.actor) ? thwart(args) : null),
    allyReactions: thwart,
    async react({actor, attackerActor, summary, notes}) {
      if (!attackerActor) return;
      const amount = num(summary.net) * 2;
      await api.damage(attackerActor, amount, {type: 'pain', source: actor});
      notes.push(`${amount} ${L('pain damage to', 'Schmerzschaden bei')} ${label(attackerActor)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Hunters standing by                                                 */
  /* ------------------------------------------------------------------ */

  P('Lücke in der Panzerung', {
    allyReactions: ({ctx, result, attackerActor}) => (A.isHunter(attackerActor) && ctx.kind === 'attack' && result.hit && num(result.damage?.armorUsed) > 0
      ? {id: 'Lücke in der Panzerung', label: 'Lücke in der Panzerung', cost: {ideen: 1}, hint: L('this attack ignores armour', 'dieser Angriff ignoriert den Panzerwert')} : null),
    async react({reresolve}) {
      await reresolve({mods: {ignoreArmor: true}, spent: ['Lücke in der Panzerung'], note: `${name('Lücke in der Panzerung')}: ${L('armour ignored', 'Panzerwert ignoriert')}`});
    }
  });

  P('Märtyrer', {
    allyReactions: ({summary, attackerActor, targetActor}) => (A.isHunter(targetActor) && !A.isHunter(attackerActor) && summary.lepLost + summary.bufferLost > 0
      ? {id: 'Märtyrer', label: 'Märtyrer', cost: {ideen: 1}, hint: L('an elixir die less damage for them, a blood die of pain damage for you', 'Elixierwürfel weniger Schaden für den anderen, Blutwürfel Schmerzschaden für dich')} : null),
    async react({actor, targetActor, summary, notes}) {
      const spared = Math.min(await api.elixirDice(1), num(summary.lepLost) + num(summary.bufferLost));
      const healed = spared > 0 ? await api.heal(targetActor, Math.min(spared, num(summary.lepLost))) : 0;
      const buffer = spared - healed > 0 ? await api.addBuffer(targetActor, spared - healed) : 0;
      const own = await api.bloodDice(1);
      if (own > 0) await api.damage(actor, own, {type: 'pain'});
      notes.push(`${label(targetActor)}: ${L('damage reduced by', 'Schaden verringert um')} ${healed + buffer}. ${label(actor)}: ${own} ${L('pain damage', 'Schmerzschaden')}`);
    }
  });

  P('Einer für Alle', {
    async allyPostDamage({actor, target, result, targetActor, notes}) {
      if (!target.isHunter || num(target.lep) < 0 || !(num(result.target?.lep) < 0)) return;
      if (!(await api.once(actor, `Einer für Alle:${targetActor.id}`, 'combat'))) return;
      for (const hunter of api.combatants().hunters) await api.gainResource(hunter, 'rage', 1, {overMax: true});
      notes.push(`${name('Einer für Alle')}: ${L('every hunter gains 1 Rage', 'alle Jäger erhalten 1 Rage')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Roll dialog                                                         */
  /* ------------------------------------------------------------------ */

  P('Perfektion', {
    postRoll({esprit, actor}) {
      if (game.combat && esprit >= 3) api.gainResource(actor, 'ambition', 1, {overMax: true});
    }
  });

  P('Geschossmeister', {
    rollBonus: ({mode, skillName, focused}) => (mode === 'attack' && skillName === 'Wurfwaffen' && focused ? 2 : 0)
  });

  const shot = (power, skills, cost, hint, extra) => P(power, {options: option(power, {when: attackWith(skills, extra), cost, hint})});
  shot('Doppelschuss', PISTOL, {ideen: 1}, L('two pistol attacks for 3 AP in total', 'zwei Pistolenangriffe für insgesamt 3 Ap'));
  shot('Aus der Hüfte', PISTOL, {ideen: 1}, L('below 0 LP, once per round: this pistol attack costs 0 AP', 'bei Lep unter 0, einmal pro Runde: dieser Pistolenangriff kostet 0 Ap'), ({actor}) => wounded(actor));
  shot('Verzweiflungsschuss', MUSKET, {ideen: 1}, L('below 0 LP, once per fight: this musket attack costs 0 AP and ignores the free-standing rules', 'bei Lep unter 0, einmal pro Kampf: dieser Musketenangriff kostet 0 Ap und ignoriert die Freistehen-Regeln'), ({actor}) => wounded(actor));
  shot('Kernschuss', MUSKET, {ideen: 1}, L('musket attack against an enemy bound to you', 'Musketenangriff gegen einen an dich gebundenen Gegner'));
  shot('Gezielter Schuss', MUSKET, {ideen: 1}, L('the target does not have to stand free', 'das Ziel muss nicht freistehen'));
  shot('Rundumschlag', ['Schlagwaffen'], {coups: 1}, L('two attacks against two enemies bound to you for 3 AP in total', 'zwei Angriffe gegen zwei an dich gebundene Gegner für insgesamt 3 Ap'));
  shot('Vorteil der Reichweite', ['Stangenwaffen'], {coups: 1}, L('attack any enemy, bound or not', 'Angriff gegen einen beliebigen Gegner, gebunden oder nicht'));
}
