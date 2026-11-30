/**
 * Jäger der Britischen Inseln (second edition): the role Feenzauberer and the professions Druide, Hexenkommissar,
 * Artusritter, Albanitschürfer, Highwayman, Geisterspürer and Feenkrieger.
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * How the pack keeps things:
 * - Naturkraft-Marker lie on the table for the whole group: combat effect "§Naturkraft" (value, at most 10).
 * - Albentiere are counted in the effect "§Albentiere" on the caster. Sending them out takes out the targeted mobs
 *   up to the animals' levels (the safe way: half of them), as the core rule for mob friends says.
 * - Unikate of the book are items on the sheet under the book's names.
 *
 * Simplifications:
 * - Bonds are not tracked: powers that free or bind someone say so on the card.
 * - EH and MH boxes that a power costs are crossed off by the module (api.boxes).
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const RANGED = ['Armbrüste', 'Armbrust', 'Musketen', 'Muskete', 'Pistolen', 'Pistole', 'Wurfwaffen'];
const FEY_POWERS = ['Quintessenz-Entladung', 'Keim des Lebens', 'Naturkraft anrufen', 'Albenzauberei', 'Albenmagie', 'Albentiere'];
const ELEMENTS = {
  feuer: {text: 'Feuer', en: 'fire'}, kälte: {text: 'Kälte', en: 'cold'}, licht: {text: 'Licht', en: 'light'},
  blitz: {text: 'Blitz', en: 'lightning'}, heilig: {text: 'heiliger Schaden', en: 'holy damage'}
};
const INFLUENCES = ['penaltyLevel', 'innerDamage', 'outerDamage'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const lep = (actor) => num(actor?.system?.health?.value);
const buffer = (actor) => num(actor?.system?.power?.value);
const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);
/** quintessence each hunter had when it was last seen, to notice when some is spent */
const lastQuintessence = new Map();

export function registerBritischeInseln(api) {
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
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const fight = (combat) => !!combat?.started;
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const kind = (actor, re) => isNpc(actor) && re.test(`${actor.system?.strategy ?? ''} ${actor.name ?? ''}`);
  const lost = (summary) => num(summary?.lepLost) + num(summary?.bufferLost);
  const enemy = (targets) => (targets ?? []).find(alive);
  const otherHunter = (actor, targets) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
  const ethereal = (actor) => (isNpc(actor) ? A.npcProfile(actor).traits.find((tr) => tr.type === 'ethereal') : null);
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const skillRating = (actor, skill) => num([...(actor.items ?? [])].find((i) => i.type === 'skill' && i.name === skill)?.system?.value);
  const needEnemy = (notes) => notes.push(L('Target an enemy first.', 'Erst einen Gegner als Ziel markieren.'));
  const untilIni0 = (effectName) => P(effectName, {
    async ini0({actor}) {
      await E.removeEffect(actor, effectName);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Feenzauberer                                                        */
  /* ------------------------------------------------------------------ */

  const fey = (actor) => FEY_POWERS.some((p) => api.hasPower(actor, p));

  P('Albenblut', {
    actions: ({actor, combat}) => (fey(actor) ? {id: 'blood', label: L('2 pain damage for 1 Quintessence', '2 Schmerzschaden für 1 Quintessenz'),
      cost: fight(combat) && api.isUsed(actor, 'Albenblut') ? {ap: 1} : {}, hint: L('free once per round, every further use costs 1 AP', 'einmal pro Runde frei, jede weitere Anwendung kostet 1 Ap')} : null),
    async act({id, actor, notes}) {
      if (id !== 'blood') return;
      await api.once(actor, 'Albenblut', 'round');
      await api.damage(actor, 2, {type: 'pain'});
      notes.push(`${label(actor)}: ${pain(2)}, +${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}`);
    }
  });

  P('Quintessenz-Entladung', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0
      ? {cost: {ap: 2, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('you have to stand free: base damage 3 as pain damage (5 against enemies vulnerable to lightning or light); a kill gives 1 Quintessence back', 'du musst frei stehen: Grundschaden 3 als Schmerzschaden (5 gegen Gegner, die gegen Blitz oder Licht anfällig sind); ein getöteter Gegner bringt 1 Quintessenz zurück')} : null),
    async act({actor, targets, successes}) {
      const foe = enemy(targets);
      if (!foe) return;
      await api.resolve(null, {kind: 'attack', name: 'Quintessenz-Entladung', successes, baseDamage: G.vulnerable(foe, /blitz|lightning|licht|\blight\b/i) ? 5 : 3, damageType: 'pain',
        ranged: true, effects: [], attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []}, actor, foe, {defense: 0});
    },
    async enemyDefeated({actor, ctx, notes}) {
      if (ctx?.name !== 'Quintessenz-Entladung') return;
      notes.push(`${label(actor)} – ${name('Quintessenz-Entladung')}: +${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}`);
    }
  });

  // --- Keim des Lebens: Naturkraft-Marker for the whole group
  const nkm = () => num(groupEffect('§Naturkraft')?.value);
  async function setNkm(value) {
    const to = Math.max(0, Math.min(10, num(value)));
    if (groupEffect('§Naturkraft')) await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Naturkraft' ? {...e, value: to} : e)));
    else await E.addCombatEffect({name: '§Naturkraft', value: to});
    return to;
  }
  async function addNkm(n, notes, source) {
    if (!game.combat?.started) return;
    const to = await setNkm(nkm() + n);
    if (notes) notes.push(`${name(source)}: ${to} ${L('nature markers', 'Naturkraft-Marker')}`);
  }
  const marks = () => `${nkm()} ${L('nature markers', 'Naturkraft-Marker')}`;
  const anyHunterHas = (power) => api.combatants().hunters.some((h) => api.hasPower(h, power));

  P('Naturkraft anrufen', {
    async combatStart({actor, notes}) {
      await addNkm(1, notes, 'Naturkraft anrufen');
      lastQuintessence.set(actor.uuid, res(actor, 'quintessenz'));
    },
    actions: ({actor, combat}) => (fight(combat) && nkm() >= 2 && !api.isUsed(actor, 'Naturkraft anrufen')
      ? {cost: {ap: 1}, hint: L(`remove 2 nature markers: 1 Quintessence; once per round (${marks()})`, `2 Naturkraft-Marker entfernen: 1 Quintessenz; einmal pro Runde (${marks()})`)} : null),
    async act({actor, notes}) {
      if (nkm() < 2) return;
      await api.once(actor, 'Naturkraft anrufen', 'round');
      await setNkm(nkm() - 2);
      notes.push(`+${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}, ${marks()}`);
    }
  });
  P('Keim des Opfers', {
    async enemyFallen({actor, targetActor, notes}) {
      if (!isMob(targetActor) || !game.combat?.started || !(await api.once(actor, 'Keim des Opfers', 'round'))) return;
      await addNkm(1, notes, 'Keim des Opfers');
    }
  });
  P('Keim der Entschlossenheit', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Keim der Entschlossenheit')
      ? {cost: {}, hint: L('at Ini 0, when you make no reduction roll: 1 nature marker', 'in Ini 0, wenn du keine Reduzierungsprobe ausführst: 1 Naturkraft-Marker')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Keim der Entschlossenheit', 'round');
      await addNkm(1, notes, 'Keim der Entschlossenheit');
    }
  });
  // a leader loses ten life points or more to one attack: seen by the attacker and by a hunter standing by
  const wrath = async ({actor, targetActor, result, notes}) => {
    if (!A.isHunter(actor) || !isLeader(targetActor) || num(result?.target?.lepLost) < 10 || !game.combat?.started) return;
    if (!(await api.once(actor, 'Keim der Wut', 'round'))) return;
    await addNkm(1, notes, 'Keim der Wut');
  };
  P('Keim der Wut', {postDamage: (args) => (args.side === 'attacker' ? wrath(args) : null), allyPostDamage: wrath});
  // a hunter's life points drop below zero for the first time in the fight
  const grief = async ({actor, targetActor, result, notes}) => {
    if (!A.isHunter(targetActor) || !game.combat?.started) return;
    const now = num(result?.target?.lep);
    if (!(now < 0 && now + num(result?.target?.lepLost) >= 0)) return;
    const fallen = groupEffect('§Naturkraft')?.fallen ?? [];
    if (fallen.includes(targetActor.uuid)) return;
    await addNkm(1, notes, 'Keim der Trauer');
    await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Naturkraft' ? {...e, fallen: [...fallen, targetActor.uuid]} : e)));
  };
  P('Keim der Trauer', {postDamage: (args) => (args.side === 'target' ? grief(args) : null), allyPostDamage: grief});
  P('Keim der Magie', {
    combatStart({actor}) {
      lastQuintessence.set(actor.uuid, res(actor, 'quintessenz'));
    }
  });
  // Keim der Magie: the first Quintessence spent in a round
  Hooks.on('updateActor', async function watchQuintessence(actor, change) {
    if (!game.users.activeGM?.isSelf || change?.system?.resources?.quintessenz === undefined || !A.isHunter(actor)) return;
    const now = res(actor, 'quintessenz');
    const before = lastQuintessence.get(actor.uuid) ?? now;
    lastQuintessence.set(actor.uuid, now);
    if (now >= before || !game.combat?.started || !api.hasPower(actor, 'Keim der Magie')) return;
    if (!(await api.once(actor, 'Keim der Magie', 'round'))) return;
    const notes = [];
    await addNkm(1, notes, 'Keim der Magie');
    if (notes.length) await api.note(`<div class="hxa-line">${label(actor)} – ${notes[0]}</div>`);
  });
  P('Ernte der Vernichtung', {
    actions: ({combat}) => (fight(combat) && nkm() >= 8 ? [
      {id: 'mobs', label: L('8 mob levels', '8 Bandenstufen'), cost: {ap: 2}, needs: 'mob', hint: L('give up 8 nature markers: the targeted mobs fall, up to 8 levels', '8 Naturkraft-Marker opfern: die markierten Bandengegner fallen, bis zu 8 Stufen')},
      {id: 'leader', label: L('a leader', 'ein Anführer'), cost: {ap: 2}, needs: 'npc', hint: L('give up 8 nature markers: 8 pain damage and 5 levels of outer damage', '8 Naturkraft-Marker opfern: 8 Schmerzschaden und 5 äußere Schadensstufen')}
    ] : null),
    async act({id, actor, targets, notes}) {
      if (nkm() < 8) return;
      await setNkm(nkm() - 8);
      if (id === 'leader') {
        const foe = (targets ?? []).find((a) => isLeader(a) && alive(a)) ?? enemy(targets);
        if (!foe) return;
        await api.damage(foe, 8, {type: 'pain', source: actor});
        notes.push(`${label(foe)}: ${pain(8)}, ${influence('outerDamage')} ${await api.addInfluence(foe, 'outerDamage', 5)}`);
        return;
      }
      let budget = 8;
      const down = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        if (level(mob) > budget) continue;
        budget -= level(mob);
        if (await api.defeatMob(mob, {source: 'Ernte der Vernichtung', attackerActor: actor})) down.push(label(mob));
      }
      notes.push(`${L('Defeated', 'Besiegt')}: ${down.join(', ') || '–'}${budget > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${budget})` : ''}`);
    }
  });
  P('Ernte der Wiederbelebung', {
    actions: ({combat}) => (fight(combat) && nkm() >= 10
      ? {cost: {ap: 2}, needs: 'hunter', hint: L('give up 10 nature markers: a hunter who dropped out at −11 LP returns with 0', '10 Naturkraft-Marker opfern: ein mit −11 Lep ausgeschiedener Jäger kehrt mit 0 Lep zurück')} : null),
    async act({actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who || nkm() < 10) return;
      await setNkm(nkm() - 10);
      await who.update({'system.health.value': 0});
      notes.push(`${label(who)} ${L('is back in the fight with 0 LP.', 'ist mit 0 Lep zurück im Kampf.')}`);
    }
  });
  // what every hunter may do while enough markers lie out
  P('§Naturkraft', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      const out = [];
      if (nkm() >= 4 && anyHunterHas('Ernte des Schutzes') && !api.isUsed(actor, 'Ernte des Schutzes')) {
        out.push({id: 'schutz', label: name('Ernte des Schutzes'), cost: {ap: 1}, hint: L('a blood die of buffer LP; once per round, the markers stay', 'Blutwürfel Puffer-Lep; einmal pro Runde, die Marker bleiben liegen')});
      }
      if (nkm() >= 6 && anyHunterHas('Frucht der Sporen') && !api.isUsed(actor, 'Frucht der Sporen')) {
        out.push({id: 'sporen', label: name('Frucht der Sporen'), cost: {ap: 1}, needs: 'mob', hint: L('a mob bound to you: a blood die, drops at least equal to its level defeat it; once per round', 'ein an dich gebundener Bandengegner: Blutwürfel, mindestens so viele Tropfen wie seine Stufe besiegen ihn; einmal pro Runde')});
      }
      return out.length ? out : null;
    },
    async act({id, actor, targets, notes}) {
      if (id === 'schutz') {
        await api.once(actor, 'Ernte des Schutzes', 'round');
        notes.push(`${label(actor)}: +${await api.addBuffer(actor, await api.bloodDice(1))} ${L('buffer LP', 'Puffer-Lep')}`);
      } else if (id === 'sporen') {
        const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
        if (!mob) return;
        await api.once(actor, 'Frucht der Sporen', 'round');
        const rolled = await api.bloodDice(1);
        const down = rolled >= level(mob) && await api.defeatMob(mob, {source: 'Frucht der Sporen', attackerActor: actor});
        notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled} – ${label(mob)} (${L('level', 'Stufe')} ${level(mob)}) ${down ? L('is defeated.', 'ist besiegt.') : L('stands.', 'bleibt stehen.')}`);
      }
    }
  });

  // --- Albenzauberei
  const startQuintessence = (power) => P(power, {
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, 'quintessenz', 1);
      if (gained > 0) notes.push(`${label(actor)} – ${name(power)}: +${gained} ${resource('quintessenz')}`);
    }
  });
  startQuintessence('Albenmagie');
  startQuintessence('Albenmacht I');
  startQuintessence('Albenmacht II');

  P('Illusionsgeräusche', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0
      ? {cost: {ap: 2, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('1 penalty level per success (a leader\'s level is taken off first); at 5 levels it sees through the trick for good', '1 Malusstufe pro Erfolg (bei Anführern vorher die As abziehen); bei 5 Stufen durchschaut er den Trick endgültig')} : null),
    async act({targets, successes, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      if (E.hasEffect(foe, '§Illusion durchschaut')) {
        notes.push(`${label(foe)} ${L('has seen through the illusion: no effect.', 'hat die Illusion durchschaut: keine Wirkung.')}`);
        return;
      }
      const n = Math.max(0, num(successes) - (isLeader(foe) ? level(foe) : 0));
      const to = n > 0 ? await api.addInfluence(foe, 'penaltyLevel', n) : num(A.influenceLevels(foe).penaltyLevel);
      if (to >= 5) await E.addEffect(foe, '§Illusion durchschaut', {});
      notes.push(`${label(foe)}: ${influence('penaltyLevel')} ${to}${to >= 5 ? L(' – from now on immune to Illusionsgeräusche', ' – ab jetzt immun gegen Illusionsgeräusche') : ''}`);
    }
  });

  P('Bedrohliche Illusion', {
    reactions: ({actor, ctx, attackerActor}) => (A.isHunter(actor) && isMob(attackerActor) && ctx.kind === 'attack' && res(actor, 'quintessenz') > 0
      ? {id: 'Bedrohliche Illusion', label: 'Bedrohliche Illusion', cost: {quintessenz: 1}, hint: L('the mob loses its action for this round (it stays bound to you); below 0 LP it is defeated instead', 'der Bandengegner verliert seine Handlung für diese Runde (er bleibt an dich gebunden); bei Lep unter 0 ist er stattdessen besiegt')} : null),
    async react({actor, attackerActor, reresolve}) {
      const wounded = lep(actor) < 0;
      await reresolve({mods: {bonusDamage: -999, stripEffects: true}, spent: ['Bedrohliche Illusion'], note: `${name('Bedrohliche Illusion')}: ${L('the attack does not happen', 'der Angriff findet nicht statt')}`});
      if (wounded && attackerActor) await api.defeatMob(attackerActor, {source: 'Bedrohliche Illusion', attackerActor: actor});
    }
  });

  P('An deine Seite rufen', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0
      ? {cost: {ap: 1, quintessenz: 1}, needs: 'hunter', hint: L('standing free yourself: a bound hunter stands free and cannot be bound by enemies for the rest of the round', 'du selbst stehst frei: ein gebundener Jäger steht frei und kann für den Rest der Runde nicht von Gegnern gebunden werden')} : null),
    async act({actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      await api.bonds?.free(who);
      await E.addEffect(who, '§Nicht zu binden', {});
      notes.push(`${label(who)} ${L('stands free and cannot be bound by enemies for the rest of this round.', 'steht frei und kann für den Rest dieser Runde nicht von Gegnern gebunden werden.')}`);
    }
  });

  P('Feenglanz', {
    actions: ({actor}) => (res(actor, 'quintessenz') > 0
      ? {cost: {quintessenz: 1}, hint: L('before a Heimlichkeit or Redekunst test: roll Mystisches Wissen instead', 'vor einer Probe auf Heimlichkeit oder Redekunst: stattdessen auf Mystisches Wissen würfeln')} : null),
    act({notes}) {
      notes.push(L('Roll Mystisches Wissen instead of Heimlichkeit or Redekunst.', 'Würfle Mystisches Wissen statt Heimlichkeit oder Redekunst.'));
    }
  });

  P('Elementarmeister', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0 ? Object.entries(ELEMENTS).map(([key, el]) => ({
      id: key, label: L(`vulnerable to ${el.en}`, `anfällig gegen ${el.text}`), cost: {quintessenz: 1}, needs: 'npc',
      hint: L('before your own or another hunter\'s attack: the target counts as vulnerable for that attack', 'vor deinem Angriff oder dem eines anderen Jägers: das Ziel gilt für diesen Angriff als anfällig')
    })) : null),
    async act({id, targets, notes}) {
      const foe = enemy(targets);
      if (!foe || !ELEMENTS[id]) return;
      await E.addEffect(foe, '§Anfällig', {text: ELEMENTS[id].text});
      notes.push(`${label(foe)}: ${L(`vulnerable to ${ELEMENTS[id].en} for the next attack against it`, `anfällig gegen ${ELEMENTS[id].text} für den nächsten Angriff gegen ihn`)}`);
    }
  });
  P('§Anfällig', {
    // one attack only (the engine drops it when the next attack comes in); it also ends with the round
    async ini0({actor}) {
      await E.removeEffect(actor, '§Anfällig');
    }
  });

  P('Waffenbann', {
    reactions: ({actor, ctx, summary, attackerActor}) => (A.isHunter(actor) && isLeader(attackerActor) && ctx.kind === 'attack' && lost(summary) >= 5
      && (ctx.effects ?? []).length > 0 && res(actor, 'quintessenz') > 0
      ? {id: 'Waffenbann', label: 'Waffenbann', cost: {quintessenz: 1}, hint: L('this attack loses its riders until the fight ends (not for the hit you just took)', 'dieser Angriff verliert seine Schadenszusätze bis zum Ende des Kampfes (nicht für den eben erlittenen Treffer)')} : null),
    async react({attackerActor, ctx, notes}) {
      if (!attackerActor || !ctx?.name) return;
      const banned = E.effectsOf(attackerActor).find((e) => e.name === '§Waffenbann')?.attacks ?? [];
      // the hit that was just taken keeps its riders, also when its result is worked out again
      await E.addEffect(attackerActor, '§Waffenbann', {attacks: [...banned.filter((b) => b.name !== ctx.name), {name: ctx.name, except: ctx.extra?.id ?? null}]});
      notes.push(`${label(attackerActor)} – ${ctx.name}: ${L('no riders for the rest of the fight.', 'keine Schadenszusätze mehr für den Rest des Kampfes.')}`);
    }
  });
  P('§Waffenbann', {
    preDamage({side, ctx, actor, attack, notes}) {
      const banned = E.effectsOf(actor).find((e) => e.name === '§Waffenbann')?.attacks ?? [];
      const ban = banned.find((b) => b.name === ctx.name);
      if (side !== 'attacker' || ctx.kind !== 'attack' || !ban || ban.except === ctx.extra?.id || !(attack.effects ?? []).length) return;
      attack.effects = [];
      notes.push(`${name('Waffenbann')}: ${L('riders annulled', 'Schadenszusätze annulliert')}`);
    }
  });

  // --- Albentiere: mob friends of level 1, counted on the caster
  const animalData = (actor) => E.effectsOf(actor).find((e) => e.name === '§Albentiere') ?? {};
  const animals = (actor) => num(animalData(actor).value);
  const faithful = (actor) => (api.hasPower(actor, 'Treuer Freund') && !animalData(actor).faithfulUsed ? 1 : 0);
  const pack = (actor) => animals(actor) + faithful(actor);
  const packLevels = (actor) => animals(actor) + faithful(actor) * 2;
  const setAnimals = (actor, data) => {
    const {name: ignored, ...kept} = animalData(actor);
    return E.addEffect(actor, '§Albentiere', {...kept, ...data});
  };
  const packLine = (actor) => `${pack(actor)} ${L('animals', 'Albentiere')} (${packLevels(actor)} ${L('levels', 'Stufen')})`;
  /** the animals have been sent: they are spent, and what the Druide may add hangs on this round's marker */
  async function sent(actor, {risky = false, rider = true} = {}) {
    const n = pack(actor);
    await setAnimals(actor, {value: 0, faithfulUsed: true, blocked: animalData(actor).blocked || risky});
    await E.addEffect(actor, '§Tiere aktiviert', {value: n, rider});
    return n;
  }
  untilIni0('§Tiere aktiviert');

  P('Albentiere', {
    actions: ({actor, combat}) => {
      const out = [];
      const data = animalData(actor);
      const summonAp = api.hasPower(actor, 'Freund der Tiere') ? 2 : 3;
      if (!data.blocked && res(actor, 'quintessenz') > 0) {
        out.push({id: 'summon', label: L('summon', 'beschwören'), cost: {ap: fight(combat) ? summonAp : 0, quintessenz: 1}, roll: 'Mystisches Wissen',
          hint: L('one level-1 mob friend per success; they replace the animals you have and leave when the fight ends', 'ein Bandenfreund der Stufe 1 pro Erfolg; sie ersetzen deine bisherigen Tiere und gehen am Ende des Kampfes')});
        if (api.hasPower(actor, 'Menagerie') && res(actor, 'quintessenz') > 1) {
          out.push({id: 'summon+', label: `${L('summon', 'beschwören')} + ${name('Menagerie')}`, cost: {ap: fight(combat) ? summonAp : 0, quintessenz: 2}, roll: 'Mystisches Wissen', hint: L('two more animals', 'zwei Tiere mehr')});
        }
      }
      if (fight(combat) && pack(actor) > 0) {
        const have = packLine(actor);
        if (packLevels(actor) >= 2) {
          out.push({id: 'safe', label: L('send all, the safe way', 'alle einsetzen, sichere Variante'), cost: {}, needs: 'mob',
            hint: `${have}; ${L(`their levels count half (${Math.floor(packLevels(actor) / 2)}): the targeted mobs fall up to that many levels`, `ihre Stufen zählen halb (${Math.floor(packLevels(actor) / 2)}): die markierten Bandengegner fallen bis zu so vielen Stufen`)}`});
        }
        out.push({id: 'risky', label: L('send all, the risky way', 'alle einsetzen, riskante Variante'), cost: {}, needs: 'mob',
          hint: `${have}; ${L('the targeted mobs fall up to that many levels, and you cannot summon again in this fight', 'die markierten Bandengegner fallen bis zu so vielen Stufen, und du kannst in diesem Kampf nicht erneut beschwören')}`});
        if (api.hasPower(actor, 'Mächtige Tiere') && res(actor, 'quintessenz') > 0) {
          out.push({id: 'risky+', label: `${L('risky', 'riskant')} + ${name('Mächtige Tiere')}`, cost: {quintessenz: 1}, needs: 'mob', hint: L('you may summon again afterwards', 'du darfst danach erneut beschwören')});
        }
        if (api.hasPower(actor, 'Zorn des Bären')) {
          out.push({id: 'bear', label: name('Zorn des Bären'), cost: {}, needs: 'npc', hint: L('instead of taking out mobs: 2 pain damage per animal to a leader, at most 10; counts as the safe way', 'statt Bandengegner auszuschalten: 2 Schmerzschaden pro Tier bei einem Anführer, höchstens 10; gilt als sichere Variante')});
        }
      }
      return out.length ? out : null;
    },
    async act({id, actor, targets, successes, notes}) {
      if (id === 'summon' || id === 'summon+') {
        const n = Math.max(0, num(successes)) + (id === 'summon+' ? 2 : 0);
        await setAnimals(actor, {value: n});
        notes.push(`${label(actor)}: ${packLine(actor)}`);
        return;
      }
      if (pack(actor) < 1) return;
      if (id === 'bear') {
        const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
        if (!foe) return needEnemy(notes);
        const amount = Math.min(10, pack(actor) * 2);
        await sent(actor, {rider: false});
        await api.damage(foe, amount, {type: 'pain', source: actor});
        notes.push(`${label(foe)}: ${pain(amount)}`);
        return undefined;
      }
      let budget = id === 'safe' ? Math.floor(packLevels(actor) / 2) : packLevels(actor);
      if (id === 'safe') await sent(actor);
      else await sent(actor, {risky: id === 'risky'});
      const down = [];
      let removed = 0;
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m)).sort((a, b) => level(b) - level(a))) {
        if (level(mob) > budget) continue;
        if (!(await api.defeatMob(mob, {source: 'Albentiere', attackerActor: actor}))) continue;
        budget -= level(mob);
        removed += level(mob);
        down.push(label(mob));
      }
      notes.push(`${L('Defeated', 'Besiegt')}: ${down.join(', ') || '–'}${budget > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${budget})` : ''}. ${id === 'risky'
        ? L('No further summoning in this fight.', 'Keine weitere Beschwörung in diesem Kampf.') : (id === 'safe' ? L('The animals are spent for this fight.', 'Die Tiere sind für diesen Kampf verbraucht.') : '')}`);
      await api.gear.friends?.sent(actor, removed, notes);
      return undefined;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Druide                                                              */
  /* ------------------------------------------------------------------ */

  const WILD = ['Recherche', 'Aufmerksamkeit', 'Heimlichkeit', 'Unempfindlichkeit'];
  P('Eins mit der Natur', {
    options: ({mode, skillName}) => (mode === 'skill' && WILD.includes(skillName)
      ? {id: 'Eins mit der Natur', label: L('In the wilds or a village', 'In der Wildnis oder einem Dorf'), cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({chosen}) => (chosen?.['Eins mit der Natur'] ? 2 : 0),
    actions: ({actor, combat}) => (fight(combat) && num(combat.round) <= 1 && !api.isUsed(actor, 'Eins mit der Natur', 'combat') ? [
      {id: 'wild', label: L('wilds or village: 4 buffer LP', 'Wildnis oder Dorf: 4 Puffer-Lep'), cost: {}},
      {id: 'town', label: L('town: 1 Rage', 'Stadt: 1 Rage'), cost: {}}
    ] : null),
    async act({id, actor, notes}) {
      await api.once(actor, 'Eins mit der Natur', 'combat');
      if (id === 'wild') notes.push(`${label(actor)}: +${await api.addBuffer(actor, 4)} ${L('buffer LP', 'Puffer-Lep')}`);
      else notes.push(`${label(actor)}: +${await api.gainResource(actor, 'rage', 1)} ${resource('rage')}`);
    }
  });

  // one journeyman effect per sending of the animals: levels on a leader for every two animals
  const beast = (power, type) => P(power, {
    actions: ({actor, combat}) => {
      const mark = E.effectsOf(actor).find((e) => e.name === '§Tiere aktiviert');
      return fight(combat) && mark?.rider && num(mark.value) >= 2
        ? {cost: {}, needs: 'npc', hint: L(`your animals were just sent: ${Math.floor(num(mark.value) / 2)} × ${influence(type)} for a leader; one such effect per sending`, `deine Tiere wurden eben eingesetzt: ${Math.floor(num(mark.value) / 2)} × ${influence(type)} für einen Anführer; ein solcher Effekt pro Einsatz`)} : null;
    },
    async act({actor, targets, notes}) {
      const mark = E.effectsOf(actor).find((e) => e.name === '§Tiere aktiviert');
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!mark?.rider || !foe) return;
      await E.addEffect(actor, '§Tiere aktiviert', {value: mark.value, rider: false, shield: mark.shield});
      notes.push(`${label(foe)}: ${influence(type)} ${await api.addInfluence(foe, type, Math.floor(num(mark.value) / 2))}`);
    }
  });
  beast('Balgender Hund und Katz', 'penaltyLevel');
  beast('Rasender Stier', 'outerDamage');
  beast('Biss der Natter', 'innerDamage');

  P('Schutz der Tiere', {
    actions: ({actor, combat}) => {
      const mark = E.effectsOf(actor).find((e) => e.name === '§Tiere aktiviert');
      return fight(combat) && mark && !mark.shield
        ? {cost: {}, hint: L('your animals were just sent: you or the targeted hunter lose one level of the highest lasting influence', 'deine Tiere wurden eben eingesetzt: du oder der markierte Jäger baut eine Stufe des höchsten anhaltenden Einflusses ab')} : null;
    },
    async act({actor, targets, notes}) {
      const mark = E.effectsOf(actor).find((e) => e.name === '§Tiere aktiviert');
      if (!mark || mark.shield) return;
      const who = otherHunter(actor, targets) ?? actor;
      const levels = A.influenceLevels(who);
      const type = [...INFLUENCES, 'impediment'].sort((a, b) => num(levels[b]) - num(levels[a]))[0];
      await E.addEffect(actor, '§Tiere aktiviert', {value: mark.value, rider: mark.rider, shield: true});
      if (num(levels[type]) < 1) {
        notes.push(`${label(who)}: ${L('no lasting influence to remove.', 'kein anhaltender Einfluss abzubauen.')}`);
        return;
      }
      notes.push(`${label(who)}: ${influence(type)} ${await api.addInfluence(who, type, -1)}`);
    }
  });

  P('Heilige Druidenwut', {
    reactions: ({actor, ctx, summary, attackerActor}) => (A.isHunter(actor) && isLeader(attackerActor) && ctx.kind === 'attack' && lost(summary) >= 3 ? [
      {id: 'Druidenwut: Rage', label: L('Druid\'s wrath: 1 Rage', 'Druidenwut: 1 Rage'), cost: {}, hint: L('one of the two', 'eines von beiden')},
      {id: 'Druidenwut: Segnung', label: L('Druid\'s wrath: 1 Blessing', 'Druidenwut: 1 Segnung'), cost: {}}
    ] : null),
    async react({id, actor, notes}) {
      const key = id === 'Druidenwut: Rage' ? 'rage' : 'segnungen';
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 1)} ${resource(key)}`);
    },
    actions: ({combat}) => (fight(combat)
      ? {id: 'smite', label: L('2 pain damage per point spent', '2 Schmerzschaden pro geopfertem Punkt'), cost: {}, input: {min: 1, max: 5}, needs: 'npc',
        hint: L('after you spent Rage or Blessings on anything: enter how many points', 'nachdem du Rage oder Segnungen für irgendetwas geopfert hast: Zahl der Punkte eintragen')} : null),
    async act({id, actor, value, targets, notes}) {
      const foe = enemy(targets);
      if (id !== 'smite' || !foe) return;
      await api.damage(foe, num(value) * 2, {type: 'pain', source: actor});
      notes.push(`${label(foe)}: ${pain(num(value) * 2)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Hexenkommissar                                                      */
  /* ------------------------------------------------------------------ */

  P('Schmerzhaftes Austreiben', {
    attackerReactions: ({actor, ctx}) => (A.isHunter(actor) && ctx.kind === 'attack' && num(ctx.extra?.blessings) > 0 && res(actor, 'segnungen') > 0
      ? INFLUENCES.map((type) => ({id: `Austreiben: ${type}`, label: `${L('Painful exorcism', 'Schmerzhaftes Austreiben')}: ${influence(type)}`, cost: {segnungen: 1}, max: num(ctx.extra.blessings),
        hint: L('only the Blessings this attack just gave you; immunities hold', 'nur die Segnungen, die dieser Angriff eben gebracht hat; Immunitäten gelten')})) : null),
    async react({id, targetActor, notes}) {
      const type = String(id).split(': ')[1];
      if (!targetActor || !INFLUENCES.includes(type)) return;
      notes.push(`${label(targetActor)}: ${influence(type)} ${await api.addInfluence(targetActor, type, 1)}`);
    }
  });

  P('Autorität des Kommissars', {
    actions: ({actor, combat}) => (!fight(combat) ? {cost: {}, hint: L('with a leisure action spent on earning money or questioning a crowd; once a day', 'zu einer Freizeitaktion Geld verdienen oder Massenbefragung; einmal pro Tag')} : null),
    async act({actor, notes}) {
      await api.gear.friends?.add(actor, {source: 'Autorität des Kommissars', name: 'Autorität des Kommissars', level: 1, count: skillRating(actor, 'Redekunst'), max: skillRating(actor, 'Redekunst')});
      notes.push(`${label(actor)}: ${skillRating(actor, 'Redekunst')} ${L('mob friends of level 1 until the end of the day.', 'Bandenfreunde der Stufe 1 bis zum Ende des Tages.')}`);
    }
  });

  P('Eifer der Republik', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'segnungen') > 0 && !api.isUsed(actor, 'Eifer der Republik')
      ? {cost: {segnungen: 1}, hint: L('at Ini 0: next round every companion has +1 on all attack rolls', 'in Ini 0: in der nächsten Runde haben alle Mitstreiter +1 auf alle Angriffsproben')} : null),
    async act({actor, combat, notes}) {
      await api.once(actor, 'Eifer der Republik', 'round');
      await E.addCombatEffect({name: '§Eifer der Republik', value: 1, round: num(combat?.round) + 1, owner: actor.uuid});
      notes.push(L('Next round: +1 on all attack rolls for every companion.', 'Nächste Runde: +1 auf alle Angriffsproben für alle Mitstreiter.'));
    }
  });
  P('§Eifer der Republik', {
    rollBonus: ({actor, mode, item}) => (mode === 'attack' && item.effect?.owner !== actor.uuid ? 1 : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Artusritter                                                         */
  /* ------------------------------------------------------------------ */

  P('Ritterliche Tugend', {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && ctx.kind === 'attack' && ctx.name === 'Schwerter' && num(summary.attack) >= 5 ? [
      {id: 'Tugend: coups', label: `${L('Knightly virtue', 'Ritterliche Tugend')}: 1 ${resource('coups')}`, cost: {}, hint: L('target another hunter; one of the three', 'einen anderen Jäger markieren; eines der drei')},
      {id: 'Tugend: ideen', label: `${L('Knightly virtue', 'Ritterliche Tugend')}: 1 ${resource('ideen')}`, cost: {}},
      {id: 'Tugend: buffer', label: `${L('Knightly virtue: 2 buffer LP', 'Ritterliche Tugend: 2 Puffer-Lep')}`, cost: {}}
    ] : null),
    async react({id, actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) {
        notes.push(L('Target another hunter first, then press the button again.', 'Erst einen anderen Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
        return;
      }
      const key = String(id).split(': ')[1];
      if (key === 'buffer') notes.push(`${label(who)}: +${await api.addBuffer(who, 2)} ${L('buffer LP', 'Puffer-Lep')}`);
      else notes.push(`${label(who)}: +${await api.gainResource(who, key, 1)} ${resource(key)}`);
    }
  });

  // at most four levels of penalty, inner and outer damage
  const capLevels = async (actor, notes) => {
    const levels = A.influenceLevels(actor);
    for (const type of INFLUENCES) {
      if (num(levels[type]) <= 4) continue;
      await A.setInfluence(actor, type, 4);
      if (notes) notes.push(`${label(actor)} – ${name('Verteidiger des Reiches')}: ${influence(type)} 4`);
    }
  };
  P('Verteidiger des Reiches', {
    postDamage: ({side, actor, notes}) => (side === 'target' && A.isHunter(actor) ? capLevels(actor, notes) : null),
    ini0: ({actor, notes}) => capLevels(actor, notes),
    options: ({mode, skillName}) => (mode === 'skill' && ['Erste Hilfe', 'Unempfindlichkeit', 'Geistesstärke'].includes(skillName)
      ? {id: 'Verteidiger des Reiches', label: L('Reducing a lasting influence', 'Abbau eines anhaltenden Einflusses'), cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({chosen}) => (chosen?.['Verteidiger des Reiches'] ? 2 : 0)
  });

  P('Ritterlicher Schildschlag', {
    actions: ({actor, combat}) => (fight(combat) && buffer(actor) >= 5
      ? {cost: {ap: 1}, roll: 'Muskelspiel', needs: 'npc', hint: L('an enemy bound to you: with a success all your buffer LP go, and it takes that many plus the successes as damage (armour counts)', 'ein an dich gebundener Gegner: bei einem Erfolg gehen alle deine Puffer-Lep, und er erleidet so viel plus die Erfolge als Schaden (Pw zählt)')} : null),
    async act({actor, targets, successes, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      if (num(successes) < 1) {
        notes.push(L('No success: nothing happens, the buffer LP stay.', 'Kein Erfolg: nichts geschieht, die Puffer-Lep bleiben.'));
        return;
      }
      const amount = buffer(actor) + num(successes);
      await actor.update({'system.power.value': 0});
      const before = num(foe.system?.health?.value);
      await api.damage(foe, amount, {type: 'normal', source: actor});
      notes.push(`${label(foe)}: ${amount} ${L('damage before armour', 'Schaden vor Abzug des Pw')}, ${L('LP', 'Lep')} ${before} → ${num(foe.system?.health?.value)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Albanitschürfer                                                     */
  /* ------------------------------------------------------------------ */

  if (G.kpPower) {
    G.kpPower('Alchemie des Feenbluts');
    G.kpPower('Albanitwaffen');
  }

  const albanite = ({actor, ctx, summary, attackerActor, targetActor}) => (A.isHunter(attackerActor) && isNpc(targetActor) && ctx.kind === 'attack' && ctx.ranged === false
    && num(ctx.apCost) >= 2 && num(summary.attack) >= 5 && res(actor, 'kp') > 0
    ? {id: 'Albanitwaffen', label: 'Albanitwaffen', cost: {kp: 1}, hint: L('one more level of inner damage', 'eine innere Schadensstufe zusätzlich')} : null);
  P('Albanitwaffen', {
    attackerReactions: (args) => (A.isHunter(args.actor) ? albanite(args) : null),
    allyReactions: albanite,
    async react({targetActor, notes}) {
      if (targetActor) notes.push(`${label(targetActor)}: ${influence('innerDamage')} ${await api.addInfluence(targetActor, 'innerDamage', 1)}`);
    }
  });

  P('Albanit-Sirene', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') >= 2
      ? {cost: {ap: 3, kp: 2}, roll: 'Fingerfertigkeit', hint: L('every Alb and Alben creature in the fight takes 1 pain damage per success', 'jeder Alb und jede Albenkreatur im Kampf erleidet 1 Schmerzschaden pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      const n = Math.max(0, num(successes));
      const hit = api.combatants().npcs.filter((a) => kind(a, /\balb|alben|fee\b|feen/i));
      if (!hit.length || n < 1) {
        notes.push(n < 1 ? L('No success.', 'Kein Erfolg.') : L('No Alb or Alben creature in the fight (the creature type or name has to say so).', 'Kein Alb und keine Albenkreatur im Kampf (Kreaturentyp oder Name müssen es sagen).'));
        return;
      }
      for (const foe of hit) await api.damage(foe, n, {type: 'pain', source: actor});
      notes.push(`${pain(n)}: ${hit.map(label).join(', ')}`);
    }
  });

  P('Albanit-Waffe', {
    options: ({mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName)
      ? {id: 'Albanit-Waffe', label: 'Albanit-Waffe', cost: {}, max: 1, hint: L('the converted weapon (2 or 3 AP): base damage +1, an ethereal body does not reduce the damage', 'die umgebaute Waffe (2 oder 3 Ap): Grundschaden +1, Ätherischer Körper verringert den Schaden nicht')} : null),
    preDamage({side, ctx, target, targetActor, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Albanit-Waffe')) return;
      opts.bonusDamage += 1;
      const ghost = ethereal(targetActor);
      if (ghost) target.reduction = Math.max(0, num(target.reduction) - num(ghost.value));
      notes.push(`${name('Albanit-Waffe')}: +1 ${L('base damage', 'Grundschaden')}${ghost ? L(', ethereal body ignored', ', Ätherischer Körper ignoriert') : ''}`);
    }
  });

  P('Albanit-Zügel', {
    actions: ({combat}) => (fight(combat)
      ? {costPer: {ap: 1}, input: {min: 1, max: 3}, needs: 'mob', hint: L('a mob bound to you, 1 AP per level (enter its level): it is defeated and you gain a mob friend of that level until the fight ends', 'ein an dich gebundener Bandengegner, 1 Ap pro Stufe (seine Stufe eintragen): er ist besiegt, und du erhältst bis zum Ende des Kampfes einen Bandenfreund dieser Stufe')} : null),
    async act({actor, value, targets, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
      if (!mob) return;
      if (num(value) !== level(mob)) {
        await actor.update({'system.encounter.ap.remaining': ap(actor) + num(value)});
        notes.push(`${label(mob)} ${L(`is level ${level(mob)}: enter that number. The AP are back.`, `hat Stufe ${level(mob)}: diese Zahl eintragen. Die Ap sind zurück.`)}`);
        return;
      }
      const ok = await api.defeatMob(mob, {source: 'Albanit-Zügel', attackerActor: actor});
      if (ok) await api.gear.friends?.add(actor, {source: 'Albanit-Zügel', name: 'Albanit-Zügel', level: 1, count: level(mob), until: 'fight'});
      notes.push(`${label(mob)}: ${ok ? L(`defeated – now your mob friend of level ${level(mob)} until the fight ends.`, `besiegt – jetzt dein Bandenfreund der Stufe ${level(mob)} bis zum Ende des Kampfes.`) : L('it resists.', 'er widersteht.')}`);
    }
  });

  P('Albanit-Kürass', {
    preDamage({side, ctx, actor, attack, opts, notes}) {
      if (side !== 'target' || !A.isHunter(actor) || ctx.kind !== 'attack') return;
      if (attack.damageType === 'pain') {
        opts.bonusDamage -= 3;
        notes.push(`${name('Albanit-Kürass')}: −3 ${L('pain damage', 'Schmerzschaden')}`);
      }
      if ((attack.effects ?? []).some((e) => e.type === 'armorPenetration')) {
        attack.effects = attack.effects.filter((e) => e.type !== 'armorPenetration');
        notes.push(`${name('Albanit-Kürass')}: ${L('armour piercing has no effect', 'Panzerbrecher wirkt nicht')}`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Highwayman                                                          */
  /* ------------------------------------------------------------------ */

  P('Zuschlagen und verschwinden', {
    rollBonus: ({mode, insidious}) => (mode === 'attack' && insidious ? 1 : 0)
  });

  P('Stich und Schuss', {
    options: ({actor, mode, skillName, focused}) => (mode === 'attack' && !focused && !E.hasEffect(actor, '§Blutkrieger') && [...MELEE, ...RANGED].includes(skillName)
      ? {id: 'Stich und Schuss', label: 'Stich und Schuss', cost: {}, max: 1, hint: L('your first melee attack in your initiative phase, and a ranged attack on the same enemy right after it: focused (+3) at no cost', 'dein erster Nahkampfangriff in deiner Ini-Phase und ein Fernkampfangriff auf denselben Gegner direkt danach: fokussiert (+3) ohne Kosten')} : null),
    rollBonus: ({actor, focused, chosen}) => (!focused && !E.hasEffect(actor, '§Blutkrieger') && chosen?.['Stich und Schuss'] ? 3 : 0)
  });

  P('Rächer der Armen', {
    combatStart({actor, notes}) {
      const n = skillRating(actor, 'Redekunst');
      if (n > 0) notes.push(`${label(actor)} – ${name('Rächer der Armen')}: ${L(`in a busy place ${n} mob friends of level 1 stand by you until the fight ends.`, `in belebter Gegend stehen dir ${n} Bandenfreunde der Stufe 1 bis zum Ende des Kampfes bei.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Geisterspürer                                                       */
  /* ------------------------------------------------------------------ */

  P('Geisterbrille', {
    rollBonus: ({mode, target}) => (mode === 'attack' && target && E.hasEffect(target, '§Unsichtbar') ? 5 : 0),
    preDamage({side, ctx, actor, target, targetActor, notes}) {
      const ghost = ethereal(targetActor);
      if (side !== 'attacker' || !A.isHunter(actor) || ctx.kind !== 'attack' || !ghost || num(ghost.value) < 1) return;
      target.reduction = Math.max(0, num(target.reduction) - num(ghost.value));
      notes.push(`${name('Geisterbrille')}: ${L('the ethereal body does not reduce the damage', 'Ätherischer Körper verringert den Schaden nicht')}`);
    }
  });

  P('Elektrumnetz', {
    preDamage({side, ctx, actor, attack, target, opts, notes}) {
      if (side !== 'target' || !A.isHunter(actor)) return;
      if (ctx.kind === 'opposed') {
        // taken off the first pain effect of the power
        if ((ctx.opposedEffects ?? [ctx.effect]).some((e) => e?.type === 'pain')) target.painArmor = num(target.painArmor) + 2;
        return;
      }
      if (attack.damageType !== 'pain') return;
      opts.bonusDamage -= 2;
      notes.push(`${name('Elektrumnetz')}: −2 ${L('pain damage', 'Schmerzschaden')}`);
    }
  });

  P('Geisterverzögerer', {
    actions: ({combat}) => (fight(combat) && !groupEffect('§Geisterverzögerer')
      ? {cost: {ap: 2}, hint: L('set it up: for every mob an enemy summons a HeXXen die is rolled – on a raven it only joins at Ini 0', 'aufstellen: für jeden beschworenen Bandengegner wird ein HeXXenwürfel geworfen – bei einem Raben kommt er erst in Ini 0 ins Spiel')} : null),
    async act({notes}) {
      await E.addCombatEffect({name: '§Geisterverzögerer'});
      notes.push(L('From now on: one HeXXen die per summoned mob, a raven delays it until Ini 0.', 'Ab jetzt: ein HeXXenwürfel pro beschworenem Bandengegner, ein Rabe verzögert ihn bis Ini 0.'));
    }
  });

  P('Geisterfänger', {
    actions: ({actor, combat}) => (fight(combat) && !E.hasEffect(actor, '§Geisterfänger')
      ? {cost: {ap: 2}, hint: L('set it up: every unnatural enemy that dies gives you CP (1 per mob, a leader its level)', 'aufstellen: jeder widernatürliche Gegner, der stirbt, bringt dir Kp (1 pro Bandengegner, bei Anführern die As)')} : null),
    async act({actor, notes}) {
      await E.addEffect(actor, '§Geisterfänger', {});
      notes.push(L('The Geisterfänger is running.', 'Der Geisterfänger läuft.'));
    }
  });
  P('§Geisterfänger', {
    async enemyFallen({actor, targetActor, notes}) {
      if (!targetActor?.system?.isUnnatural || !G.gainKp) return;
      await G.gainKp(actor, isLeader(targetActor) ? level(targetActor) : 1, notes, 'Geisterfänger');
    }
  });

  const SPIRITS = /geist|untot|halbtot|dämonenbrut|sphärenkreatur|ghost|undead/i;
  P('Geistervertreibung', {
    actions: ({combat}) => (fight(combat)
      ? {cost: {ap: 3}, roll: 'Akademisches Wissen', needs: 'mob', hint: L('the targeted mobs fall, one success per level; other kinds than spirits, undead, demon spawn and sphere creatures count one level higher (at most 3); three or more: 1 CP', 'die markierten Bandengegner fallen, ein Erfolg pro Stufe; andere Arten als Geistwesen, Untote, Dämonenbrut und Sphärenkreaturen zählen eine Stufe höher (höchstens 3); ab drei: 1 Kp')} : null),
    async act({actor, targets, successes, notes}) {
      let budget = Math.max(0, num(successes));
      const down = [];
      const price = (mob) => (kind(mob, SPIRITS) ? level(mob) : Math.min(3, level(mob) + 1));
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m)).sort((a, b) => price(a) - price(b))) {
        if (price(mob) > budget) continue;
        budget -= price(mob);
        if (await api.defeatMob(mob, {source: 'Geistervertreibung', attackerActor: actor})) down.push(label(mob));
      }
      notes.push(`${L('Driven off', 'Vertrieben')}: ${down.join(', ') || '–'}`);
      if (down.length >= 3 && G.gainKp) await G.gainKp(actor, 1, notes);
    }
  });

  // the Völva of the Ewiges Eis book has a power of the same name; her pack handles hunters with her gifts
  const volva = (actor) => ['Heiliges Blut', 'Weissagung', 'Halbblut'].some((p) => api.hasPower(actor, p));
  P('Geisterbann', {
    actions: ({actor, combat}) => (fight(combat) && !volva(actor)
      ? {cost: {ap: 1}, roll: 'Akademisches Wissen', needs: 'npc', hint: L('a leader, once per round and enemy: its level is taken off the successes; every 2 left lock an ethereal body or invisibility until the round ends, otherwise armour −1', 'ein Anführer, einmal pro Runde und Gegner: die As wird von den Erfolgen abgezogen; je 2 übrige sperren Ätherischer Körper oder Unsichtbarkeit bis zum Ende der Runde, sonst Pw −1')} : null),
    async act({id, targets, successes, notes}) {
      if (id === 'volva') return undefined;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!foe) return needEnemy(notes);
      if (E.hasEffect(foe, '§Geisterbann') || E.hasEffect(foe, '§Gebannt')) {
        notes.push(`${label(foe)}: ${L('already banned this round.', 'in dieser Runde bereits gebannt.')}`);
        return undefined;
      }
      let steps = Math.floor(Math.max(0, num(successes) - level(foe)) / 2);
      const parts = [];
      const hadTraits = !!ethereal(foe) || E.hasEffect(foe, '§Unsichtbar');
      if (steps > 0 && ethereal(foe)) {
        steps -= 1;
        await E.addEffect(foe, '§Geisterbann', {});
        parts.push(L('ethereal body locked', 'Ätherischer Körper gesperrt'));
      }
      if (steps > 0 && E.hasEffect(foe, '§Unsichtbar')) {
        steps -= 1;
        await E.removeEffect(foe, '§Unsichtbar');
        parts.push(L('visible (it turns invisible again at Ini 0, free of charge)', 'sichtbar (in Ini 0 wird er kostenlos wieder unsichtbar)'));
      }
      if (!hadTraits && steps > 0) {
        const cut = Math.min(steps, num(foe.system?.armorValue));
        if (cut > 0) {
          await foe.update({'system.armorValue': num(foe.system.armorValue) - cut});
          await E.addEffect(foe, '§Gebannt', {value: cut, restore: {path: 'system.armorValue', delta: cut}});
          parts.push(`${L('armour', 'Pw')} −${cut}`);
        }
      }
      if (!E.hasEffect(foe, '§Geisterbann') && !E.hasEffect(foe, '§Gebannt')) await E.addEffect(foe, '§Gebannt', {value: 0});
      notes.push(`${label(foe)}: ${parts.join(', ') || L('not enough successes', 'nicht genug Erfolge')} ${parts.length ? L('until the round ends.', 'bis zum Ende der Runde.') : ''}`);
      return undefined;
    }
  });
  untilIni0('§Geisterbann');
  untilIni0('§Gebannt');

  /* ------------------------------------------------------------------ */
  /*  Feenkrieger                                                         */
  /* ------------------------------------------------------------------ */

  P('Blutkrieger', {
    actions: ({actor, combat}) => (api.boxes.has(actor, 'either') ? {cost: fight(combat) ? {ap: 1} : {}, hint: L('cross off an EH or MH box: 1 Quintessence, all your attacks this round are focused; below 0 LP you also heal 2', 'ein EH- oder MH-Kästchen durchstreichen: 1 Quintessenz, alle deine Angriffe in dieser Runde sind fokussiert; bei Lep unter 0 heilst du zusätzlich 2')} : null),
    async act({actor, combat, notes}) {
      if (!api.boxes.has(actor, 'either')) return 'refund';
      const parts = [`+${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}`];
      if (lep(actor) < 0) parts.push(`+${await api.heal(actor, 2)} ${L('LP', 'Lep')}`);
      if (fight(combat)) await E.addEffect(actor, '§Blutkrieger', {});
      notes.push(`${label(actor)}: ${parts.join(', ')}. ${L('Your attacks this round are focused.', 'Deine Angriffe in dieser Runde sind fokussiert.')} ${await api.boxes.pay(actor, 'either')}`);
    }
  });
  P('§Blutkrieger', {
    rollBonus: ({mode, focused}) => (mode === 'attack' && !focused ? 3 : 0),
    async ini0({actor}) {
      await E.removeEffect(actor, '§Blutkrieger');
    }
  });

  const ward = ({actor, ctx, summary, attackerActor, targetActor}) => (A.isHunter(targetActor) && isNpc(attackerActor) && ctx.kind === 'attack' && num(summary.net) >= 5 && res(actor, 'quintessenz') > 0 ? [
    {id: 'Magischer Schutz: 3', label: L('Magical ward: 3 successes less', 'Magischer Schutz: 3 Erfolge weniger'), cost: {quintessenz: 1}, hint: L('one of the two', 'eines von beiden')},
    {id: 'Magischer Schutz: Würfel', label: L('Magical ward: an elixir die less', 'Magischer Schutz: Elixierwürfel weniger'), cost: {quintessenz: 1}}
  ] : null);
  P('Magischer Schutz', {
    reactions: (args) => (A.isHunter(args.actor) ? ward(args) : null),
    allyReactions: ward,
    async react({id, reresolve}) {
      const less = id === 'Magischer Schutz: 3' ? 3 : await api.elixirDice(1);
      await reresolve({successesDelta: -less, spent: ['Magischer Schutz: 3', 'Magischer Schutz: Würfel'], note: `${name('Magischer Schutz')}: −${less} ${L('successes', 'Erfolge')}`});
    }
  });

  P('Magische Waffe', {
    actions: ({actor, combat}) => (fight(combat) ? (E.hasEffect(actor, '§Magische Waffe')
      ? {id: 'swap', label: L('change the weapon', 'Waffe wechseln'), cost: {ap: 1}}
      : (res(actor, 'quintessenz') > 0 ? {id: 'charm', label: L('enchant a weapon', 'eine Waffe verzaubern'), cost: {ap: 1, quintessenz: 1}, hint: L('attacks with it gain a bonus equal to the Quintessence you hold; tick the box in the roll dialog', 'Angriffe damit erhalten einen Bonus in Höhe deiner Quintessenz im Vorrat; im Würfeldialog das Kästchen ankreuzen')} : null)) : null),
    async act({id, actor, notes}) {
      if (id === 'charm') await E.addEffect(actor, '§Magische Waffe', {});
      notes.push(id === 'charm' ? L('One of your weapons (or your fists) is enchanted until the fight ends or you hand it on.', 'Eine deiner Waffen (oder deine Fäuste) ist verzaubert, bis der Kampf endet oder du sie weitergibst.') : L('Another weapon carries the magic now.', 'Jetzt trägt eine andere Waffe die Magie.'));
    }
  });
  P('§Magische Waffe', {
    options: ({actor, mode}) => (mode === 'attack' && res(actor, 'quintessenz') > 0
      ? {id: 'Magische Waffe', label: L('The enchanted weapon', 'Die verzauberte Waffe'), cost: {}, max: 1, hint: `+${res(actor, 'quintessenz')}`} : null),
    rollBonus: ({actor, chosen}) => (chosen?.['Magische Waffe'] ? res(actor, 'quintessenz') : 0)
  });
}
