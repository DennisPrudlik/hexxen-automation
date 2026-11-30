/**
 * Condemnatio (the box: gifts of the devil and four adventures) and Schaurige Stätten, both second edition:
 * the cult objects and tools a hunter can use, the enemy powers that are new in the two products, and the
 * environment effects of their adventures and places.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Clothing counts as worn when it is on the sheet.
 * - Schutzbrief der Baphomet acts by itself in the book; here it is a button on the result card, so that the
 *   result is worked out again in the usual way.
 * - Fruit, coins, faces and puddles are counters of the fight; the GM adds what the fight brings.
 * - Upkeep and the hell realms' travel gear are not tracked.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const PHYSICAL = ['KKR', 'ATH', 'GES'];
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];

export function registerCondemnatioStaetten(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, byUuid, loseAp, bloodPain, end, quest, env} = T;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const levels = (actor) => A.influenceLevels(actor);
  const gm = () => L('GM', 'HeXXenmeisterin');
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const has = (actor, item) => api.countItem(actor, item) > 0;
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const corrupt = (actor, n = 1) => actor.update({'system.vitiation.value': corruption(actor) + n});
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const kindText = (actor) => `${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`;
  const demon = (actor) => isNpc(actor) && /dämon|daemon|demon|teufel|devil/i.test(kindText(actor));
  const restless = (actor) => isNpc(actor) && /untot|undead|halbtot|half-?dead|wiedergänger|skelett|gerippe|zombi|leiche|vampir|ghul|geist|ghost/i.test(kindText(actor));
  const physical = ({mode, skill}) => ['attack', 'parry', 'dodge'].includes(mode) || PHYSICAL.includes(String(skill?.system?.attribute ?? '').toUpperCase());
  const nimble = ({skill}) => String(skill?.system?.attribute ?? '').toUpperCase() === 'GES';
  /** dice on an enemy's attack: rolled for a leader, flat for a mob; once per attack */
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  const ownerOf = async (envName) => await byUuid(running(envName)?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;
  /** an unholy relic taints its user: for certain the first time, afterwards on the star of a HeXXen die */
  const taint = async (actor, relic, notes) => {
    const key = `§Berührt: ${relic}`;
    if (!E.hasEffect(actor, key)) {
      await E.addEffect(actor, key, {keep: true});
      await corrupt(actor);
      notes.push(`${label(actor)} – ${name(relic)}: ${L('the first use – 1 Corruption.', 'die erste Anwendung – 1 Verderbnis.')}`);
    } else if ((await api.hexxenDie()) === 'esprit') {
      await corrupt(actor);
      notes.push(`${label(actor)} – ${name(relic)}: ${L('an esprit star – 1 Corruption.', 'ein Espritstern – 1 Verderbnis.')}`);
    }
  };
  /** a box in the roll dialog for an item */
  const box = (item, fits, bonus, text, hint = null) => P(item, {
    options: (args) => (fits(args) && has(args.actor, args.item?.name ?? item) ? {id: item, label: `${name(item)}: ${text()}`, cost: {}, max: 1, hint: hint ? hint() : `${bonus > 0 ? '+' : ''}${bonus}`} : null),
    rollBonus: (args) => (fits(args) && num(args.chosen?.[item]) ? bonus : 0)
  });
  const skillRoll = (...skills) => ({mode, skillName}) => mode === 'skill' && skills.includes(skillName);
  const attackWith = (...skills) => ({mode, skillName}) => mode === 'attack' && skills.includes(skillName);

  /* ------------------------------------------------------------------ */
  /*  Condemnatio: gifts of the devil                                     */
  /* ------------------------------------------------------------------ */

  P('Pestdoktorengewand', {rollBonus: ({mode, skillName}) => (mode !== 'skill' ? 0 : (skillName === 'Unempfindlichkeit' ? 2 : (skillName === 'Redekunst' ? -1 : 0)))});
  P('Lazaruskleid', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Redekunst' ? -3 : 0)});
  box('Lazaruskleid', skillRoll('Unempfindlichkeit'), 2, () => L('shedding outer damage you took while wearing it', 'äußeren Schaden abbauen, den du im Kleid erlitten hast'));
  P('Siegelring der Schatten', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Redekunst' ? 1 : 0)});
  box('Sorbonnische Atemmaske', skillRoll('Unempfindlichkeit'), 5, () => L('resisting an infection', 'einer Ansteckung widerstehen'));
  box('Peststab', attackWith('Fechtwaffen'), -2, () => L('the blade is poisoned', 'die Klinge ist vergiftet'));

  box('Lazarusklapper', attackWith('Schlagwaffen'), -3, () => L('striking with the clapper', 'mit der Klapper zuschlagen'));
  P('Lazarusklapper', {
    async postDamage({side, ctx, attack, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !picked(ctx, 'Lazarusklapper') || !result?.hit || num(attack?.successes) < 5 || !isNpc(targetActor) || !first('Lazarusklapper')) return;
      const n = await api.bloodDice(1);
      notes.push(`${name('Lazarusklapper')}: ${label(targetActor)} – ${influence('penaltyLevel')} ${n > 0 ? await api.addInfluence(targetActor, 'penaltyLevel', n) : 0}`);
    }
  });
  box('Schlepphaken', (args) => attackWith('Schlagwaffen')(args) && !api.isUsed(args.actor, 'Schlepphaken', 'combat'), 0, () => L('the tow hook (once a fight)', 'der Schlepphaken (einmal pro Kampf)'), () => L('with 5 successes: 5 penalty levels', 'bei 5 Erfolgen: 5 Malusstufen'));
  P('Schlepphaken', {
    async postDamage({side, actor, ctx, attack, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !picked(ctx, 'Schlepphaken') || !first('Schlepphaken')) return;
      await api.once(actor, 'Schlepphaken', 'combat');
      if (!result?.hit || num(attack?.successes) < 5 || !isNpc(targetActor)) return;
      notes.push(`${name('Schlepphaken')}: ${label(targetActor)} – ${influence('penaltyLevel')} ${await api.addInfluence(targetActor, 'penaltyLevel', 5)}`);
    }
  });

  P('Luziferdolch', {
    options: ({actor, mode, skillName, item}) => (mode === 'attack' && skillName === 'Dolche' && has(actor, item?.name ?? 'Luziferdolch')
      ? {id: 'Luziferdolch', label: L(`attacking with ${name('Luziferdolch')}`, `Angriff mit ${name('Luziferdolch')}`), cost: {}, max: 1, hint: L(`+${corruption(actor)} damage (your Corruption)`, `+${corruption(actor)} Schaden (deine Verderbnis)`)} : null),
    preDamage({side, actor, ctx, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Luziferdolch') || corruption(actor) < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + corruption(actor);
      notes.push(`${name('Luziferdolch')}: +${corruption(actor)} ${L('damage', 'Schaden')}`);
    },
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'attacker' || !picked(ctx, 'Luziferdolch') || num(result?.total) < 7 || E.hasEffect(actor, '§Berührt: Luziferdolch') || !first('Luziferdolch')) return;
      await E.addEffect(actor, '§Berührt: Luziferdolch', {keep: true});
      await corrupt(actor);
      notes.push(`${label(actor)} – ${name('Luziferdolch')}: ${L('7 or more damage for the first time – 1 Corruption.', 'erstmals 7 oder mehr Schaden – 1 Verderbnis.')}`);
    }
  });

  for (const lance of ['Lanze des Longinus', 'Unheilige Lanze']) {
    box(lance, attackWith('Stangenwaffen'), 0, () => L('attacking with the lance', 'Angriff mit der Lanze'), () => L('a blood die of pain damage that heals you; a blank die wounds you', 'ein Blutwürfel Schmerzschaden, der dich heilt; ein leerer Würfel verwundet dich'));
    P(lance, {
      async postDamage({side, actor, ctx, targetActor, result, notes, first}) {
        if (side !== 'attacker' || !picked(ctx, lance) || !result?.hit || !isNpc(targetActor) || !first(lance)) return;
        const n = await api.bloodDice(1);
        if (n > 0) {
          await api.damage(targetActor, n, {type: 'pain', source: actor});
          notes.push(`${name(lance)}: ${label(targetActor)} ${pain(n)}, ${label(actor)} +${await api.heal(actor, n)} ${L('LP', 'Lep')}`);
        } else {
          notes.push(`${name(lance)}: ${L('a wound opens in your side', 'in deiner Seite öffnet sich eine Wunde')} – ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', 1)}`);
        }
        if (await api.once(actor, 'Unheilige Lanze', 'combat')) await taint(actor, lance, notes);
      }
    });
  }
  P('Grabtuch Christi', {
    async combatStart({actor, notes}) {
      if (!A.isHunter(actor)) return;
      notes.push(`${label(actor)} – ${name('Grabtuch Christi')}: +${await api.addBuffer(actor, 99)} ${L('buffer LP', 'Puffer-Lep')}`);
      await taint(actor, 'Grabtuch Christi', notes);
    }
  });

  P('Schutzbrief der Baphomet', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && num(summary.total) > 0 && has(actor, 'Schutzbrief der Baphomet')
      ? {id: 'Schutzbrief der Baphomet', label: `${name('Schutzbrief der Baphomet')}: ${Math.ceil(num(summary.total) / 3)} ${L('Coups or Ideas', 'Coups oder Ideen')}`, cost: {}, hint: L('it acts by itself – press it: a Coup or an Idea for every 3 damage. If they do not cover it all, they are gone and the damage stays', 'er wirkt von selbst – drücke ihn: ein Coup oder eine Idee je 3 Schaden. Reichen sie nicht für alles, sind sie verloren, und der Schaden bleibt')} : null),
    async react({id, actor, summary, reresolve}) {
      if (id !== 'Schutzbrief der Baphomet') return;
      const need = Math.ceil(num(summary?.total) / 3);
      const coups = Math.min(res(actor, 'coups'), need);
      const ideen = Math.min(res(actor, 'ideen'), need - coups);
      await actor.update({'system.resources.coups': res(actor, 'coups') - coups, 'system.resources.ideen': res(actor, 'ideen') - ideen});
      const paid = `${coups} ${game.i18n.localize('HXA.resource.coups')}, ${ideen} ${game.i18n.localize('HXA.resource.ideen')}`;
      if (coups + ideen >= need) await reresolve({mods: {bonusDamage: -9999}, spent: ['Schutzbrief der Baphomet'], note: `${name('Schutzbrief der Baphomet')}: ${paid} – ${L('the damage is annulled.', 'der Schaden ist annulliert.')}`});
      else await reresolve({spent: ['Schutzbrief der Baphomet'], note: `${name('Schutzbrief der Baphomet')}: ${paid} – ${L('not enough: they are gone and the damage stays.', 'nicht genug: sie sind verloren, und der Schaden bleibt.')}`});
    }
  });

  P('Exorzismus-Rüstzeug', {
    actions: ({actor, combat, item}) => (fight(combat) && has(actor, item?.name ?? 'Exorzismus-Rüstzeug') && res(actor, 'segnungen') > 0 && !api.isUsed(actor, 'Exorzismus-Rüstzeug', 'round')
      ? {id: 'harness', label: L('2 buffer LP', '2 Puffer-Lep'), cost: {segnungen: 1}, hint: L('a free reaction, once a round', 'eine freie Reaktion, einmal pro Runde')} : null),
    async act({id, actor, notes}) {
      if (id !== 'harness') return;
      await api.once(actor, 'Exorzismus-Rüstzeug', 'round');
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, 2)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Austreibungsöl', {
    actions: ({actor, item}) => (has(actor, item?.name ?? 'Austreibungsöl') && res(actor, 'segnungen') > 0
      ? {id: 'oil', label: L('use up the oil (enter how many Blessings)', 'das Öl aufbrauchen (Anzahl Segnungen eintragen)'), cost: {ap: 3}, costPer: {segnungen: 1}, input: {min: 1, max: res(actor, 'segnungen')}, hint: L('once per exorcism: a Janus die per Blessing, each symbol is an exorcism point', 'einmal pro Exorzismus: ein Januswürfel pro Segnung, jedes Symbol ist ein Exorzismus-Punkt')} : null),
    async act({id, actor, item, value, notes}) {
      if (id !== 'oil' || !(await api.consume(actor, item?.name ?? 'Austreibungsöl'))) return;
      notes.push(`${label(actor)} – ${name('Austreibungsöl')}: ${many(num(await api.janusBonus(Math.max(1, num(value)))), L('exorcism point', 'Exorzismus-Punkt'), L('exorcism points', 'Exorzismus-Punkte'))}`);
    }
  });

  P('Erntehelfer', {
    options: ({actor, mode, skillName, item}) => (mode === 'attack' && skillName === 'Dolche' && has(actor, item?.name ?? 'Erntehelfer')
      ? {id: 'Erntehelfer', label: L(`attacking with ${name('Erntehelfer')}`, `Angriff mit ${name('Erntehelfer')}`), cost: {}, max: 1, hint: L('for a Höllenkoch: +1 against the unnatural, +2 against demons and their brood', 'für einen Höllenkoch: +1 gegen Widernatürliches, +2 gegen Dämonen und Dämonenbrut')} : null),
    rollBonus: ({mode, chosen, target}) => (mode === 'attack' && num(chosen?.Erntehelfer) && target ? (demon(target) ? 2 : (unnatural(target) ? 1 : 0)) : 0)
  });
  P('Fleischerjacke', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && !summary.opposed && !summary.ranged && has(actor, 'Fleischerjacke') && !api.isUsed(actor, 'Fleischerjacke', 'combat')
      ? {id: 'Fleischerjacke', label: name('Fleischerjacke'), cost: {}, hint: L('once a fight: a mob\'s melee attack fails, a leader\'s loses 5 dice', 'einmal pro Kampf: der Nahkampfangriff eines Bandengegners misslingt, der eines Anführers verliert 5 Würfel')} : null),
    async react({id, actor, attackerActor, reresolve}) {
      if (id !== 'Fleischerjacke') return;
      await api.once(actor, 'Fleischerjacke', 'combat');
      if (!attackerActor || isMob(attackerActor)) await reresolve({successes: 0, spent: ['Fleischerjacke'], note: `${name('Fleischerjacke')}: ${L('the attack fails.', 'der Angriff misslingt.')}`});
      else {
        const less = (await api.hexxenPool(5)).successes;
        await reresolve({successesDelta: -less, spent: ['Fleischerjacke'], note: `${name('Fleischerjacke')}: −${less} ${L('attack successes', 'Angriffserfolge')}`});
      }
    }
  });

  P('Schierlingsbecher', {
    actions: ({actor, combat, item}) => (fight(combat) || !has(actor, item?.name ?? 'Schierlingsbecher') ? null : (E.hasEffect(actor, '§Becher erlischt')
      ? [{id: 'cup:keep', label: L('accept 1 Corruption: the cup keeps its power', '1 Verderbnis annehmen: der Becher behält seine Kraft'), cost: {}}, {id: 'cup:lose', label: L('let the cup become an ordinary cup', 'den Becher zu einem gewöhnlichen Becher werden lassen'), cost: {}}]
      : {id: 'cup:day', label: L('a new day: the cup has made poison', 'ein neuer Tag: der Becher hat Gift erzeugt'), cost: {}, hint: L('one dose of Einfaches Waffengift – add it to the sheet; a HeXXen die decides whether the cup holds', 'eine Dosis Einfaches Waffengift – trage sie auf dem Bogen ein; ein HeXXenwürfel entscheidet, ob der Becher hält')})),
    async act({id, actor, item, notes}) {
      if (id === 'cup:day') {
        const star = (await api.hexxenDie()) === 'esprit';
        if (star) await E.addEffect(actor, '§Becher erlischt', {keep: true});
        notes.push(`${label(actor)} – ${name('Schierlingsbecher')}: ${L('one dose of', 'eine Dosis')} ${name('Einfaches Waffengift')}. ${star ? L('An esprit star: the cup loses its power unless you accept 1 Corruption (action panel).', 'Ein Espritstern: der Becher verliert seine Kraft, es sei denn, du nimmst 1 Verderbnis an (Aktionsleiste).') : ''}`);
      } else if (id === 'cup:keep' || id === 'cup:lose') {
        await E.removeEffect(actor, '§Becher erlischt');
        if (id === 'cup:keep') await corrupt(actor);
        else await api.consume(actor, item?.name ?? 'Schierlingsbecher');
        notes.push(`${label(actor)} – ${name('Schierlingsbecher')}: ${id === 'cup:keep' ? L('1 Corruption – the cup holds.', '1 Verderbnis – der Becher hält.') : L('an ordinary cup from now on.', 'von nun an ein gewöhnlicher Becher.')}`);
      }
    }
  });
  P('§Becher erlischt', {});

  const lore = (actor) => effectOf(actor, '§Delomelanicon');
  P('Delomelanicon', {
    actions: ({actor, combat, item}) => (!fight(combat) && has(actor, item?.name ?? 'Delomelanicon') && !lore(actor)?.closed
      ? {id: 'study', label: `${L('study the book', 'das Buch studieren')} (${num(lore(actor)?.progress)} / 10)`, cost: {fza: 1}, roll: 'Akademisches Wissen', hint: L('1 downtime action per roll. Every 10 successes: 1 Corruption, +1 on Mystisches Wissen for good, and a HeXXen die that may close the book', '1 Freizeitaktion pro Probe. Je 10 Erfolge: 1 Verderbnis, dauerhaft +1 auf Mystisches Wissen und ein HeXXenwürfel, der das Buch schließen kann')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'study') return;
      const old = lore(actor) ?? {value: 0, progress: 0};
      let progress = num(old.progress) + Math.max(0, num(successes));
      let value = num(old.value);
      let closed = false;
      while (progress >= 10 && !closed) {
        progress -= 10;
        value += 1;
        await corrupt(actor);
        closed = (await api.hexxenDie()) === 'raven';
        notes.push(`${label(actor)} – ${name('Delomelanicon')}: ${L(`1 Corruption, Mystisches Wissen +${value} for good.`, `1 Verderbnis, Mystisches Wissen dauerhaft +${value}.`)}${closed ? L(' The book has no more secrets.', ' Das Buch birgt keine Geheimnisse mehr.') : ''}`);
      }
      await E.addEffect(actor, '§Delomelanicon', {value, progress: closed ? 0 : progress, closed, keep: true});
      if (!closed) notes.push(`${label(actor)} – ${name('Delomelanicon')}: ${progress} / 10 ${L('successes', 'Erfolge')}`);
    }
  });
  P('§Delomelanicon', {rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && skillName === 'Mystisches Wissen' ? num(lore(actor)?.value) : 0)});
  // --- one of the thirty pieces of silver: the next test is rolled with a pool of its own
  P('Judaslohn', {
    actions: ({actor, item}) => (has(actor, item?.name ?? 'Judaslohn') && api.boxes.has(actor, 'eh')
      ? {id: 'judas', label: L('call on the coin', 'die Münze anrufen'), cost: {}, hint: L('a free reaction, needs an unused EH box: your next test is 10 HeXXen dice and 5 Janus dice, nothing else counts', 'eine freie Reaktion, braucht ein unverbrauchtes Eh-Kästchen: deine nächste Probe sind 10 HeXXenwürfel und 5 Januswürfel, nichts sonst zählt')} : null),
    async act({id, actor, notes}) {
      if (id !== 'judas') return;
      const n = (await api.hexxenPool(10)).successes + num(await api.janusBonus(5));
      notes.push(`${label(actor)} – ${name('Judaslohn')}: ${L(`${many(n, 'success', 'successes')} – this is the result of your next test, whatever the sheet says.`, `${many(n, 'Erfolg', 'Erfolge')} – das ist das Ergebnis deiner nächsten Probe, gleich was auf dem Bogen steht.`)}`);
      await taint(actor, 'Judaslohn', notes);
    }
  });
  for (const veil of ['Schweißtuch der Berenike', 'Schweisstuch der Berenike']) box(veil, skillRoll('Heimlichkeit'), 5, () => L('worn over the face', 'vor dem Gesicht getragen'));
  P('Kampfhabit', {
    actions: ({actor, combat, item}) => (fight(combat) && has(actor, item?.name ?? 'Kampfhabit') && !api.isUsed(actor, 'Kampfhabit', 'combat')
      ? {id: 'habit', label: L('your favoured clothing: initiative +2', 'deine favorisierte Kleidung: Ini +2'), cost: {}, hint: L('with the optional rule for clothing sets, once a fight', 'mit der optionalen Regel für Kleidungssets, einmal pro Kampf')} : null),
    async act({id, actor, notes}) {
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      if (id !== 'habit' || !combatant || !Number.isFinite(Number(combatant.initiative)) || !(await api.once(actor, 'Kampfhabit', 'combat'))) return;
      await game.combat.setInitiative(combatant.id, Number(combatant.initiative) + 2);
      notes.push(`${label(actor)} – ${name('Kampfhabit')}: Ini ${Number(combatant.initiative)}`);
    }
  });
  P('Schutzkleidung gegen Säure', {
    actions: ({actor, item}) => (has(actor, item?.name ?? 'Schutzkleidung gegen Säure')
      ? {id: 'acid', label: E.hasEffect(actor, '§Säureschutz') ? L('take it off', 'ablegen') : L('put it on', 'anlegen'), cost: {}, hint: L('−2 on everything that rests on GES; lower your initiative by 2 while you wear it', '−2 auf alles, was auf Ges beruht; senke deine Ini um 2, solange du sie trägst')} : null),
    async act({id, actor, notes}) {
      if (id !== 'acid') return;
      const on = E.hasEffect(actor, '§Säureschutz');
      if (on) await E.removeEffect(actor, '§Säureschutz');
      else await E.addEffect(actor, '§Säureschutz', {keep: true});
      notes.push(`${label(actor)} – ${name('Schutzkleidung gegen Säure')}: ${on ? L('taken off.', 'abgelegt.') : L('put on.', 'angelegt.')}`);
    }
  });
  P('§Säureschutz', {rollBonus: (args) => (nimble(args) ? -2 : 0)});
  for (const known of ['Pantomimus-Maske', 'Baalsmünze', 'Nexusfinder', 'Elektrumplatte', 'Seelenkäfig', 'Dämonengalgen', 'Bergungshilfen', 'Oktaeder des Rausches', 'Beruhigungsmittel', 'Myrmidonenbann', 'Goldene Äpfel', 'Getönte Brille', 'Alchemistische Lampe', 'Sorbonnische Lampe']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  Schaurige Stätten: finds                                            */
  /* ------------------------------------------------------------------ */

  P('Kokkinopilzkugel', {
    actions: ({actor, combat, item}) => (has(actor, item?.name ?? 'Kokkinopilzkugel') && api.boxes.has(actor, 'mh')
      ? {id: 'shroom', label: L('swallow it', 'hinunterwürgen'), cost: fight(combat) ? {ap: 1} : {}, hint: L('1 Quintessence and one MH box crossed off; a blank blood die empties your Quintessence', '1 Quintessenz und ein abgestrichenes Mh-Kästchen; ein leerer Blutwürfel leert deine Quintessenz')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'shroom' || !(await api.consume(actor, item?.name ?? 'Kokkinopilzkugel'))) return;
      await api.gainResource(actor, 'quintessenz', 1);
      const blank = (await api.bloodDice(1)) < 1;
      if (blank) await actor.update({'system.resources.quintessenz': 0});
      notes.push(`${label(actor)} – ${name('Kokkinopilzkugel')}: ${blank ? L('the blood die is blank – all your Quintessence is gone.', 'der Blutwürfel bleibt leer – deine gesamte Quintessenz ist dahin.') : `+1 ${game.i18n.localize('HXA.resource.quintessenz')}`} ${await api.boxes.pay(actor, 'mh')}`);
    }
  });
  P('Schädel des Märtyrers', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && !summary.opposed && has(actor, 'Schädel des Märtyrers') && !api.isUsed(actor, 'Schädel des Märtyrers', 'combat')
      ? {id: 'Schädel des Märtyrers', label: name('Schädel des Märtyrers'), cost: {}, hint: L('once a fight: the enemy rolls this attack again; if you then take no damage at all, 1 Blessing', 'einmal pro Kampf: der Gegner würfelt diesen Angriff neu; nimmst du dann gar keinen Schaden, 1 Segnung')} : null),
    async react({id, actor, attackerActor, summary, ctx, reresolve, notes}) {
      if (id !== 'Schädel des Märtyrers') return;
      await api.once(actor, 'Schädel des Märtyrers', 'combat');
      // a leader rolls its attack value again; where the sheet does not give it, twice the successes it had
      const known = (attackerActor?.system?.attacks ?? []).find((a) => (ctx?.attackId && a.id === ctx.attackId) || (a.name && a.name === ctx?.name));
      const written = isNpc(attackerActor) ? A.npcProfile(attackerActor).attacks.find((a) => a.name && a.name === ctx?.name) : null;
      const pool = num(known?.attack) || num(written?.dice) || num(summary?.attack) * 2;
      const again = attackerActor && isMob(attackerActor) ? num(summary?.attack) : (await api.hexxenPool(Math.max(1, pool))).successes;
      await reresolve({successes: again, spent: ['Schädel des Märtyrers'], note: `${name('Schädel des Märtyrers')}: ${L(`rolled again – ${again} successes.`, `neu gewürfelt – ${again} Erfolge.`)}`});
      if (again <= num(summary?.defense)) notes.push(`${label(actor)}: +${await api.gainResource(actor, 'segnungen', 1)} ${game.i18n.localize('HXA.resource.segnungen')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemies                                                             */
  /* ------------------------------------------------------------------ */

  P('Goldruf', {
    async postDamage({side, actor, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !A.isHunter(targetActor) || !first(`Goldruf:${targetActor.uuid}`)) return;
      const net = Math.max(1, num(result.net));
      await api.heal(actor, net);
      notes.push(`${name('Goldruf')}: ${label(actor)} +${net} ${L('LP', 'Lep')}; ${label(targetActor)} ${L('loses 10 Gulden or a piece of loot.', 'verliert 10 Gulden oder ein Beutegut.')}`);
    }
  });
  P('Aushärten', {
    uses: ({actor}) => {
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      return combatant && Number(combatant.initiative) > 3 ? {id: 'harden', label: L('harden: armour +1, initiative −3', 'aushärten: Pw +1, Ini −3'), cost: {}, max: 9, hint: L('once a round, for good', 'einmal pro Runde, dauerhaft')} : null;
    },
    async react({id, actor, notes}) {
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      if (id !== 'harden' || !combatant || Number(combatant.initiative) <= 3 || api.isUsed(actor, 'Aushärten', 'round')) return;
      await api.once(actor, 'Aushärten', 'round');
      const old = effectOf(actor, '§Ausgehärtet');
      await actor.update({'system.armorValue': num(actor.system?.armorValue) + 1});
      await E.addEffect(actor, '§Ausgehärtet', {value: num(old?.value) + 1, restore: {path: 'system.armorValue', delta: -(num(old?.value) + 1)}});
      await game.combat.setInitiative(combatant.id, Number(combatant.initiative) - 3);
      notes.push(`${label(actor)} – ${name('Aushärten')}: ${L('armour', 'Pw')} ${num(actor.system?.armorValue)}, Ini ${Number(combatant.initiative)}`);
    }
  });
  P('§Ausgehärtet', {});

  // --- Glyphe des Unheils: every glyph strikes a random hunter with fear when a round begins
  P('Glyphe des Unheils', {
    uses: ({actor}) => (api.isUsed(actor, 'Glyphe des Unheils') ? null : {id: 'doomglyph', label: L('place a glyph', 'eine Glyphe anbringen'), cost: {hex: 2}, max: 1, hint: L('once a round', 'einmal pro Runde')}),
    async react({id, actor, notes}) {
      if (id !== 'doomglyph' || !(await api.once(actor, 'Glyphe des Unheils', 'round'))) return;
      const n = num(E.effectValue(actor, '§Glyphe des Unheils')) + 1;
      await E.addEffect(actor, '§Glyphe des Unheils', {value: n});
      notes.push(`${many(n, L('glyph', 'Glyphe'), L('glyphs', 'Glyphen'))}. ${L('When a round begins, each puts a blood die of penalty levels on a random hunter.', 'Zu Beginn jeder Runde belegt jede einen zufälligen Jäger mit einem Blutwürfel Malusstufen.')}`);
    }
  });
  P('§Glyphe des Unheils', {
    async roundStart({actor, notes}) {
      const victims = T.hunters();
      if (!victims.length || !alive(actor)) return;
      for (let i = 0; i < num(E.effectValue(actor, '§Glyphe des Unheils')); i++) {
        const hunter = victims[Math.floor(Math.random() * victims.length)];
        const rolled = await api.bloodDice(1);
        notes.push(`${name('Glyphe des Unheils')}: ${label(hunter)} – ${influence('penaltyLevel')} ${rolled > 0 ? await api.addInfluence(hunter, 'penaltyLevel', rolled) : num(levels(hunter).penaltyLevel)}`);
      }
    }
  });

  // --- Zwischen den Sphären: a blood die with every attack on it; a blank one and it is gone until Ini 0
  P('Zwischen den Sphären', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(attackerActor)) return;
      ctx.extra ??= {};
      if (ctx.extra.spheres === undefined) ctx.extra.spheres = (await api.bloodDice(1)) < 1;
      if (!ctx.extra.spheres) return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Zwischen den Sphären')}: ${L('the blood die is blank – it slips between the spheres, the attack comes to nothing and its AP are spent. It is back at Ini 0.', 'der Blutwürfel bleibt leer – es gleitet zwischen die Sphären, der Angriff verpufft, und seine Ap sind verbraucht. In Ini 0 ist es zurück.')}`);
    }
  });
  P('Lockruf', {
    postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !A.isHunter(targetActor) || !first('Lockruf')) return;
      notes.push(`${label(targetActor)}: ${L('loses every bond and is bound to the caller; no way out of that bond this round.', 'verliert alle Bindungen und ist an den Rufenden gebunden; in dieser Runde führt kein Weg aus dieser Bindung.')}`);
    }
  });

  // --- Blutpfütze: what falls leaves a puddle that may stand up again
  const puddles = () => num(groupEffect('§Blutpfützen')?.value);
  const setPuddles = async (n) => {
    if (n < 1) return E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Blutpfützen'));
    if (groupEffect('§Blutpfützen')) return setGroupEffect('§Blutpfützen', (e) => ({...e, value: n}));
    return E.addCombatEffect({name: '§Blutpfützen', value: n});
  };
  P('Blutpfütze', {
    async defeated({actor, notes}) {
      await setPuddles(puddles() + 1);
      notes.push(`${label(actor)} – ${name('Blutpfütze')}: ${L(`a puddle of blood stays behind (${puddles()}). A hunter wipes one out for 2 AP with a success on Praktisches Wissen.`, `eine Blutpfütze bleibt zurück (${puddles()}). Ein Jäger vernichtet eine für 2 Ap mit einem Erfolg auf Praktisches Wissen.`)}`);
    }
  });
  P('§Blutpfützen', {
    actions: ({combat}) => (fight(combat) && puddles() > 0
      ? {id: 'puddle', label: `${L('destroy a puddle of blood', 'eine Blutpfütze vernichten')} (${puddles()})`, cost: {ap: 2}, roll: 'Praktisches Wissen'} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'puddle' || puddles() < 1) return;
      if (num(successes) < 1) {
        notes.push(`${label(actor)}: ${L('the puddle stays.', 'die Pfütze bleibt.')}`);
        return;
      }
      await setPuddles(puddles() - 1);
      notes.push(`${name('Blutpfütze')}: ${many(puddles(), L('puddle', 'Pfütze'), L('puddles', 'Pfützen'))} ${L('left', 'übrig')}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || puddles() < 1) return;
      let risen = 0;
      for (let i = 0; i < puddles(); i++) if ((await api.hexxenDie()) === 'raven') risen++;
      if (risen < 1) return;
      await setPuddles(puddles() - risen);
      notes.push(`${name('Blutpfütze')}: ${L(`${risen} rise${risen === 1 ? 's' : ''} again, whole – place ${risen === 1 ? 'it' : 'them'}.`, `${risen} ${risen === 1 ? 'erhebt' : 'erheben'} sich erneut, völlig geheilt – stelle ${risen === 1 ? 'es' : 'sie'} auf.`)} (${puddles()})`);
    }
  });
  for (const known of ['Glassplitter', 'Glassplitterregen', 'Mundsperre']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  Environment effects of Condemnatio                                  */
  /* ------------------------------------------------------------------ */

  // --- the fruit of sin: gathered to close the portal, at the price of lust
  const orchard = () => running('Früchte der Sünde');
  const carried = (actor) => num(E.effectValue(actor, '§Früchte getragen'));
  env('Früchte der Sünde', {note: () => L(`Früchte der Sünde: every mob that came through the portal leaves a golden fruit when it dies (the GM adds them in the action panel). Picking one up costs 1 AP and a roll on Geistesstärke, −1 for every fruit already carried; without a success all remaining AP are gone and the fruit falls. Up to 5 are thrown at the portal for 2 AP with Wurfwaffen, −1 per fruit; a miss loses them all. ${jz() * 4} fruit close the portal.`, `Früchte der Sünde: jeder Bandengegner, der durch das Portal kam, hinterlässt beim Tod eine goldene Frucht (die HeXXenmeisterin trägt sie in der Aktionsleiste ein). Eine aufzuheben kostet 1 Ap und eine Probe auf Geistesstärke, −1 für jede bereits getragene; ohne Erfolg sind alle restlichen Ap verloren, und die Früchte fallen. Bis zu 5 werden für 2 Ap mit Wurfwaffen ins Portal geworfen, −1 pro Frucht; ein Fehlwurf verliert sie alle. ${jz() * 4} Früchte schließen das Portal.`)});
  P('§Früchte der Sünde', {
    actions: ({actor, combat}) => (fight(combat) && orchard() ? [
      ...(num(orchard().value) > 0 && carried(actor) < 5 ? [{id: 'fruit:take', label: `${L('pick up a fruit', 'eine Frucht aufheben')} (${num(orchard().value)} ${L('on the ground', 'am Boden')}, ${carried(actor)} ${L('carried', 'getragen')})`, cost: {ap: 1}, roll: 'Geistesstärke', mod: -carried(actor)}] : []),
      ...(carried(actor) > 0 ? [{id: 'fruit:throw', label: `${L('throw your fruit into the portal', 'deine Früchte ins Portal werfen')} (${carried(actor)}; ${num(orchard().progress)} / ${jz() * 4})`, cost: {ap: 2}, roll: 'Wurfwaffen', mod: -carried(actor)}] : []),
      ...(leadHunter(actor) ? [{id: 'fruit:drop', label: `${gm()}: ${L('portal mobs died (enter how many fruit)', 'Portalgegner starben (Anzahl Früchte eintragen)')}`, cost: {}, input: {min: 1, max: 20}}] : [])
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (!orchard() || !String(id).startsWith('fruit:')) return;
      const ground = num(orchard().value);
      if (id === 'fruit:drop') {
        await setGroupEffect('§Früchte der Sünde', (e) => ({...e, value: ground + Math.max(1, num(value))}));
        notes.push(`${name('Früchte der Sünde')}: ${num(orchard().value)} ${L('on the ground', 'am Boden')}`);
      } else if (id === 'fruit:take') {
        if (num(successes) >= 1) {
          await setGroupEffect('§Früchte der Sünde', (e) => ({...e, value: Math.max(0, ground - 1)}));
          await E.addEffect(actor, '§Früchte getragen', {value: carried(actor) + 1});
          notes.push(`${label(actor)}: ${many(carried(actor), L('fruit carried', 'Frucht getragen'), L('fruit carried', 'Früchte getragen'))}`);
          return;
        }
        const dropped = carried(actor);
        await E.removeEffect(actor, '§Früchte getragen');
        await setGroupEffect('§Früchte der Sünde', (e) => ({...e, value: ground + dropped}));
        const lost = await loseAp(actor, 99);
        notes.push(`${label(actor)} – ${name('Aura der Lust')}: ${L(`overcome – ${lost} AP gone, the fruit falls.`, `überwältigt – ${lost} Ap verloren, die Früchte fallen.`)}`);
      } else if (id === 'fruit:throw') {
        const n = carried(actor);
        if (n < 1) return;
        await E.removeEffect(actor, '§Früchte getragen');
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the throw goes wide – the fruit is lost.', 'der Wurf geht fehl – die Früchte sind verloren.')}`);
          return;
        }
        const progress = num(orchard().progress) + n;
        if (progress >= jz() * 4) {
          await end('Früchte der Sünde');
          notes.push(`${name('Früchte der Sünde')}: ${L('the portal shudders and closes.', 'das Portal erzittert und schließt sich.')}`);
          return;
        }
        await setGroupEffect('§Früchte der Sünde', (e) => ({...e, progress}));
        notes.push(`${name('Früchte der Sünde')}: ${progress} / ${jz() * 4}`);
      }
    }
  });
  P('§Früchte getragen', {});
  env('Aura der Lust', {note: () => L('Aura der Lust: part of Früchte der Sünde – whoever picks up a fruit tests Geistesstärke (the action there does it).', 'Aura der Lust: Teil von Früchte der Sünde – wer eine Frucht aufhebt, würfelt Geistesstärke (die Aktion dort erledigt das).')});
  env('Das Portal schließen', {note: () => L('Das Portal schließen: with fruit thrown into it (see Früchte der Sünde), with an electrum plate in knowing hands, or by the death of the girl who holds it open – which should cost Corruption.', 'Das Portal schließen: mit hineingeworfenen Früchten (siehe Früchte der Sünde), mit einer Elektrumplatte in kundigen Händen oder durch den Tod des Mädchens, das es offen hält – was Verderbnis kosten sollte.')});
  env('Verstärkung durch das Portal', {note: () => L(`Verstärkung durch das Portal: at every Ini 0, ${jz()} mob levels of enemies come through, until the portal is closed – even after their mistress has fallen.`, `Verstärkung durch das Portal: in jeder Ini 0 kommen ${jz()} Bandenstufen an Gegnern hindurch, bis das Portal geschlossen ist – auch nach dem Tod ihrer Herrin.`)});
  P('§Verstärkung durch das Portal', {
    ini0({actor, notes}) {
      if (leadHunter(actor) && running('Verstärkung durch das Portal')) notes.push(`${name('Verstärkung durch das Portal')}: ${L(`place ${jz()} mob levels of enemies.`, `stelle ${jz()} Bandenstufen an Gegnern auf.`)}`);
    }
  });

  // --- Gulden der ewigen Gier: coins on the floor that nobody can leave alone
  const coins = () => num(running('Gulden der ewigen Gier')?.value);
  env('Gulden der ewigen Gier', {
    value: () => jz() * 6,
    note: (value) => L(`Gulden der ewigen Gier: ${value} coins lie on the floor. Before spending AP on an action or reaction a hunter rolls Geistesstärke against them (action panel): if the coins win, all AP but one are gone. For 1 AP and a roll on Fingerfertigkeit a hunter picks up one coin per success.`, `Gulden der ewigen Gier: ${value} Münzen liegen am Boden. Bevor ein Jäger Ap für eine Aktion oder Reaktion ausgibt, würfelt er Geistesstärke gegen sie (Aktionsleiste): gewinnen die Münzen, sind alle Ap bis auf einen verloren. Für 1 Ap und eine Probe auf Fingerfertigkeit hebt ein Jäger pro Erfolg eine Münze auf.`)
  });
  P('§Gulden der ewigen Gier', {
    actions: ({combat}) => (fight(combat) && coins() > 0 ? [
      {id: 'greed', label: `${L('resist the greed', 'der Gier widerstehen')} (${coins()})`, cost: {}, roll: 'Geistesstärke', hint: L('before you spend AP: the coins roll one die each against you', 'bevor du Ap ausgibst: die Münzen würfeln je einen Würfel gegen dich')},
      {id: 'greed:collect', label: L('gather coins', 'Münzen sammeln'), cost: {ap: 1}, roll: 'Fingerfertigkeit'}
    ] : null),
    async act({id, actor, successes, notes}) {
      if (coins() < 1) return;
      if (id === 'greed') {
        const pull = (await api.hexxenPool(coins())).successes;
        if (pull <= num(successes)) {
          notes.push(`${label(actor)}: ${num(successes)} ${L('against', 'gegen')} ${pull} – ${L('keeps a clear head.', 'behält einen klaren Kopf.')}`);
          return;
        }
        const now = num(actor.system?.encounter?.ap?.remaining);
        if (now > 1) await actor.update({'system.encounter.ap.remaining': 1});
        notes.push(`${label(actor)}: ${num(successes)} ${L('against', 'gegen')} ${pull} – ${L(`greed takes hold, ${Math.max(0, now - 1)} AP gone.`, `die Gier packt zu, ${Math.max(0, now - 1)} Ap verloren.`)}`);
      } else if (id === 'greed:collect') {
        const left = Math.max(0, coins() - Math.max(0, num(successes)));
        if (left < 1) {
          await end('Gulden der ewigen Gier');
          notes.push(`${name('Gulden der ewigen Gier')}: ${L('the last coin is off the floor.', 'die letzte Münze ist vom Boden.')}`);
          return;
        }
        await setGroupEffect('§Gulden der ewigen Gier', (e) => ({...e, value: left}));
        notes.push(`${name('Gulden der ewigen Gier')}: ${many(left, L('coin', 'Münze'), L('coins', 'Münzen'))} ${L('left', 'übrig')}`);
      }
    }
  });

  // --- Blendender Glanz: the glare of a portal, as strong as the ritual went
  const glare = () => num(running('Blendender Glanz')?.value);
  env('Blendender Glanz', {
    value: (text) => Math.max(1, Math.min(4, num(String(text ?? '').match(/\d+/)?.[0]) || 1)),
    note: (value) => L(`Blendender Glanz: the portal's glare puts −${value} on every roll of the hunters (its strength is the ritual level; the GM sets it in the action panel). A hunter who sacrifices 100 Gulden of their own for 3 AP lowers it by 1 and gains 1 Corruption; banishing works too. At 0 the portal collapses.`, `Blendender Glanz: der Glanz des Portals gibt −${value} auf jede Probe der Jäger (seine Stärke ist die Ritualstufe; die HeXXenmeisterin stellt sie in der Aktionsleiste ein). Ein Jäger, der für 3 Ap 100 Gulden aus eigenem Besitz opfert, senkt sie um 1 und erhält 1 Verderbnis; auch eine Austreibung wirkt. Bei 0 kollabiert das Portal.`)
  });
  const dim = async (notes, by) => {
    if (glare() <= 1) {
      await end('Blendender Glanz');
      notes.push(`${name('Blendender Glanz')}: ${L('the portal collapses, the glare is gone.', 'das Portal kollabiert, der Glanz erlischt.')}`);
      return;
    }
    await setGroupEffect('§Blendender Glanz', (e) => ({...e, value: glare() - 1}));
    notes.push(`${name('Blendender Glanz')}: ${by} – ${L('now', 'jetzt')} −${glare()}`);
  };
  P('§Blendender Glanz', {
    rollBonus: ({actor}) => (A.isHunter(actor) && glare() > 0 ? -glare() : 0),
    actions: ({actor, combat}) => (fight(combat) && running('Blendender Glanz') ? [
      {id: 'glare:gold', label: L('sacrifice 100 Gulden of your own to the portal', '100 Gulden aus eigenem Besitz dem Portal opfern'), cost: {ap: 3}, hint: L('its strength −1; 1 Corruption for you', 'seine Stärke −1; 1 Verderbnis für dich')},
      ...(leadHunter(actor) ? [{id: 'glare:ban', label: `${gm()}: ${L('a banishing succeeded (strength −1)', 'eine Austreibung gelang (Stärke −1)')}`, cost: {}}, {id: 'glare:set', label: `${gm()}: ${L('set the ritual level (1 to 4)', 'die Ritualstufe einstellen (1 bis 4)')}`, cost: {}, input: {min: 1, max: 4}}] : [])
    ] : null),
    async act({id, actor, value, notes}) {
      if (!running('Blendender Glanz')) return;
      if (id === 'glare:gold') {
        await corrupt(actor);
        await dim(notes, `${label(actor)} ${L('pays Baal, 1 Corruption', 'bezahlt Baal, 1 Verderbnis')}`);
      } else if (id === 'glare:ban') await dim(notes, L('banished', 'ausgetrieben'));
      else if (id === 'glare:set') {
        await setGroupEffect('§Blendender Glanz', (e) => ({...e, value: Math.max(1, Math.min(4, num(value)))}));
        notes.push(`${name('Blendender Glanz')}: −${glare()}`);
      }
    }
  });

  // --- Fratzen des Baal: each gold-spitting face is a point of armour for the priest
  const faces = () => running('Fratzen des Baal');
  const armour = async () => {
    const priest = await ownerOf('Fratzen des Baal');
    if (priest && alive(priest)) await priest.update({'system.armorValue': num(faces().value)});
    return priest;
  };
  env('Fratzen des Baal', {
    value: () => 6,
    note: (value) => L(`Fratzen des Baal: ${value} faces feed the priest (ritual level + 5; the GM sets the number) – one point of armour each, and as much Hex to begin with. A face has ${jz() * 3} LP and takes 5 less from everything but blunt weapons (enter your damage in the action panel), or it is broken with tools: 2 AP, Handwerken, successes + 3 damage.`, `Fratzen des Baal: ${value} Fratzen nähren den Prediger (Ritualstufe + 5; die HeXXenmeisterin stellt die Zahl ein) – je ein Punkt Pw und zu Beginn ebenso viel Hex. Eine Fratze hat ${jz() * 3} Lep und nimmt von allem außer Schlagwaffen 5 weniger (trage deinen Schaden in der Aktionsleiste ein), oder sie wird mit Werkzeug zerstört: 2 Ap, Handwerken, Erfolge + 3 Schaden.`),
    start: async () => {
      await setGroupEffect('§Fratzen des Baal', (e) => ({...e, lep: jz() * 3}));
      const priest = await armour();
      if (priest) await priest.update({'system.hex': num(faces().value)});
    }
  });
  const chip = async (dmg, notes) => {
    let lep = num(faces().lep) - Math.max(0, dmg);
    let count = num(faces().value);
    while (lep <= 0 && count > 0) {
      count -= 1;
      lep += jz() * 3;
    }
    if (count < 1) {
      const priest = await ownerOf('Fratzen des Baal');
      await end('Fratzen des Baal');
      if (priest && alive(priest)) await priest.update({'system.armorValue': 0});
      notes.push(`${name('Fratzen des Baal')}: ${L('the last face is rubble.', 'die letzte Fratze ist Schutt.')}`);
      return;
    }
    await setGroupEffect('§Fratzen des Baal', (e) => ({...e, value: count, lep}));
    await armour();
    notes.push(`${name('Fratzen des Baal')}: ${many(count, L('face', 'Fratze'), L('faces', 'Fratzen'))}, ${L('the next has', 'die nächste hat')} ${lep} ${L('LP', 'Lep')}`);
  };
  P('§Fratzen des Baal', {
    actions: ({actor, combat}) => (fight(combat) && faces() ? [
      {id: 'face:blunt', label: `${L('your hit on a face with a blunt weapon: enter the damage', 'dein Treffer auf eine Fratze mit einer Schlagwaffe: trage den Schaden ein')} (${num(faces().value)})`, cost: {}, input: {min: 1, max: 99}},
      {id: 'face:other', label: L('your hit with anything else: enter the damage (5 are taken off)', 'dein Treffer mit etwas anderem: trage den Schaden ein (5 werden abgezogen)'), cost: {}, input: {min: 1, max: 99}},
      {id: 'face:tools', label: L('break a face with tools', 'eine Fratze mit Werkzeug zerstören'), cost: {ap: 2}, roll: 'Handwerken', hint: L('needs a tool chest: successes + 3 damage', 'braucht eine Werkzeugkiste: Erfolge + 3 Schaden')},
      ...(leadHunter(actor) ? [{id: 'face:set', label: `${gm()}: ${L('set the number of faces', 'die Zahl der Fratzen einstellen')}`, cost: {}, input: {min: 1, max: 9}}] : [])
    ] : null),
    async act({id, value, successes, notes}) {
      if (!faces() || !String(id).startsWith('face:')) return;
      if (id === 'face:set') {
        await setGroupEffect('§Fratzen des Baal', (e) => ({...e, value: Math.max(1, Math.min(9, num(value)))}));
        await armour();
        notes.push(`${name('Fratzen des Baal')}: ${num(faces().value)}`);
      } else if (id === 'face:tools') await chip(num(successes) > 0 ? num(successes) + 3 : 0, notes);
      else await chip(num(value) - (id === 'face:other' ? 5 : 0), notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects of Schaurige Stätten                            */
  /* ------------------------------------------------------------------ */

  /** an effect whose whole rule is one test from the action panel that hurts when it fails */
  const hazard = (envName, {note, skill, mod, fail}) => {
    env(envName, {note});
    P(`§${envName}`, {
      actions: ({actor, combat}) => (running(envName) && fight(combat) && !api.isUsed(actor, envName, 'round')
        ? {id: `hazard:${envName}`, label: L('make the test', 'die Probe ablegen'), cost: {}, roll: skill, mod: mod()} : null),
      async act({id, actor, successes, notes}) {
        if (id !== `hazard:${envName}` || !running(envName)) return;
        await api.once(actor, envName, 'round');
        if (num(successes) >= 1) notes.push(`${name(envName)}: ${label(actor)} ${L('comes through.', 'kommt durch.')}`);
        else notes.push(`${name(envName)}: ${label(actor)} – ${await fail(actor)}`);
      }
    });
  };
  hazard('In der Brandung', {
    note: () => L('In der Brandung: slippery stones and breaking waves. Every roll on a skill of the body is at −3, and at the start of every Ini phase each hunter rolls Akrobatik at −3 (action panel) or takes a blood die of pain damage.', 'In der Brandung: glitschige Steine und brechende Wellen. Jede Probe auf eine körperliche Fertigkeit ist um −3 erschwert, und zu Beginn jeder Ini-Phase würfelt jeder Jäger Akrobatik mit −3 (Aktionsleiste) oder erleidet einen Blutwürfel Schmerzschaden.'),
    skill: 'Akrobatik', mod: () => 0, fail: async (actor) => pain(await bloodPain(actor))
  });
  P('§In der Brandung', {rollBonus: (args) => (A.isHunter(args.actor) && physical(args) ? -3 : 0)});
  env('Einsturzgefährdet', {note: () => L('Einsturzgefährdet: in every new room, vault, yard, stairwell or large passage of the ruin each hunter rolls Akrobatik at a penalty an elixir die sets, or takes a blood die of pain damage. The GM rolls the die for the room in the action panel; the hunters then make their test there.', 'Einsturzgefährdet: in jedem neuen Raum, Gewölbe, Hof, Treppenhaus oder größeren Gang der Ruine würfelt jeder Jäger Akrobatik mit einem Malus, den ein Elixierwürfel bestimmt, oder erleidet einen Blutwürfel Schmerzschaden. Die HeXXenmeisterin würfelt den Würfel für den Raum in der Aktionsleiste; die Jäger legen ihre Probe dann dort ab.')});
  P('§Einsturzgefährdet', {
    actions: ({actor}) => (running('Einsturzgefährdet') ? [
      ...(num(running('Einsturzgefährdet').value) > 0 && !(running('Einsturzgefährdet').done ?? []).includes(actor.id) ? [{id: 'ruin:test', label: L('cross the room', 'den Raum durchqueren'), cost: {}, roll: 'Akrobatik', mod: -num(running('Einsturzgefährdet').value)}] : []),
      ...(leadHunter(actor) ? [{id: 'ruin:room', label: `${gm()}: ${L('a new room', 'ein neuer Raum')}`, cost: {}}] : [])
    ] : null),
    async act({id, actor, successes, notes}) {
      if (!running('Einsturzgefährdet')) return;
      if (id === 'ruin:room') {
        const malus = await api.elixirDice(1);
        await setGroupEffect('§Einsturzgefährdet', (e) => ({...e, value: malus, done: []}));
        notes.push(`${name('Einsturzgefährdet')}: ${L(`Akrobatik at −${malus} for everyone who enters.`, `Akrobatik mit −${malus} für alle, die eintreten.`)}`);
      } else if (id === 'ruin:test') {
        await setGroupEffect('§Einsturzgefährdet', (e) => ({...e, done: [...(e.done ?? []), actor.id]}));
        if (num(successes) >= 1) notes.push(`${name('Einsturzgefährdet')}: ${label(actor)} ${L('comes through.', 'kommt durch.')}`);
        else notes.push(`${name('Einsturzgefährdet')}: ${label(actor)} – ${pain(await bloodPain(actor))}`);
      }
    }
  });

  // --- two hauntings that grow worse every time: the GM counts the scenes, the hunters make their test
  const haunting = (envName, {skill, note, fail}) => {
    env(envName, {note});
    P(`§${envName}`, {
      actions: ({actor}) => (running(envName) ? [
        ...(num(running(envName).value) > 0 && !(running(envName).done ?? []).includes(actor.id) ? [{id: `haunt:${envName}`, label: L('make the test', 'die Probe ablegen'), cost: {}, roll: skill, mod: -(num(running(envName).value) - 1)}] : []),
        ...(leadHunter(actor) ? [{id: `haunt:next:${envName}`, label: `${gm()}: ${L('it happens again', 'es geschieht erneut')} (${num(running(envName).value)})`, cost: {}}] : [])
      ] : null),
      async act({id, actor, successes, notes}) {
        if (!running(envName)) return;
        if (id === `haunt:next:${envName}`) {
          await setGroupEffect(`§${envName}`, (e) => ({...e, value: num(e.value) + 1, done: []}));
          const malus = num(running(envName).value) - 1;
          notes.push(`${name(envName)}: ${L(`every hunter rolls ${skill}${malus ? ` at −${malus}` : ''} (action panel).`, `jeder Jäger würfelt ${skill}${malus ? ` mit −${malus}` : ''} (Aktionsleiste).`)}`);
        } else if (id === `haunt:${envName}`) {
          await setGroupEffect(`§${envName}`, (e) => ({...e, done: [...(e.done ?? []), actor.id]}));
          if (num(successes) >= 1) notes.push(`${name(envName)}: ${label(actor)} ${L('withstands it.', 'hält stand.')}`);
          else notes.push(`${name(envName)}: ${label(actor)} – ${await fail(actor)}`);
        }
      }
    });
  };
  const mind = async (actor, n) => {
    if (n > 0) await api.damage(actor, n, {type: 'mind'});
    return L(`${n} mind damage`, `${n} Geistschaden`);
  };
  haunting('Szenen der Vergangenheit', {
    skill: 'Geistesstärke',
    note: () => L('Szenen der Vergangenheit: whenever the hunters witness a death scene of the house\'s past (the GM counts them in the action panel), each rolls Geistesstärke, one harder for every such scene before. Without a success: an elixir die of mind damage.', 'Szenen der Vergangenheit: immer wenn die Jäger eine Todesszene aus der Vergangenheit des Hauses miterleben (der HeXXenmeister zählt sie in der Aktionsleiste), würfelt jeder Geistesstärke, um eins schwerer für jede solche Szene zuvor. Ohne Erfolg: ein Elixierwürfel Geistschaden.'),
    fail: async (actor) => mind(actor, await api.elixirDice(1))
  });
  haunting('Fliegende Gegenstände', {
    skill: 'Ausweichen',
    note: () => L('Fliegende Gegenstände: whenever things fly at the hunters (the GM counts the encounters in the action panel), each rolls Ausweichen, one harder for every encounter before. Without a success: a blood die of mind damage, at least 1.', 'Fliegende Gegenstände: immer wenn Dinge auf die Jäger zufliegen (der HeXXenmeister zählt die Begegnungen in der Aktionsleiste), würfelt jeder Ausweichen, um eins schwerer für jede Begegnung zuvor. Ohne Erfolg: ein Blutwürfel Geistschaden, mindestens 1.'),
    fail: async (actor) => mind(actor, Math.max(1, await api.bloodDice(1)))
  });

  env('Chaos allenthalben', {note: () => L('Chaos allenthalben: the building is close to coming down. At every Ini 0 each hunter rolls Akrobatik (action panel), by the AP spent this round: up to 3 AP no penalty, 4 AP −2, 5 or more −4. Without a success: a blood die of pain damage and a blood die of paralysis levels.', 'Chaos allenthalben: das Gebäude steht kurz vor dem Einsturz. In jeder Ini 0 würfelt jeder Jäger Akrobatik (Aktionsleiste), je nach den in dieser Runde ausgegebenen Ap: bis 3 Ap kein Malus, 4 Ap −2, 5 oder mehr −4. Ohne Erfolg: ein Blutwürfel Schmerzschaden und ein Blutwürfel Lähmungsstufen.')});
  P('§Chaos allenthalben', {
    actions: ({actor, combat}) => (fight(combat) && running('Chaos allenthalben') && !api.isUsed(actor, 'Chaos allenthalben', 'round')
      ? [[0, L('up to 3 AP spent', 'bis zu 3 Ap ausgegeben')], [-2, L('4 AP spent', '4 Ap ausgegeben')], [-4, L('5 or more AP spent', '5 oder mehr Ap ausgegeben')]].map(([mod, text]) => ({id: `chaos:${mod}`, label: `Ini 0: ${text}`, cost: {}, roll: 'Akrobatik', mod})) : null),
    async act({id, actor, successes, notes}) {
      if (!String(id).startsWith('chaos:') || !running('Chaos allenthalben')) return;
      await api.once(actor, 'Chaos allenthalben', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Chaos allenthalben')}: ${label(actor)} ${L('stays clear of the rubble.', 'bleibt von den Trümmern verschont.')}`);
        return;
      }
      const hurt = await bloodPain(actor);
      const stiff = await api.bloodDice(1);
      notes.push(`${name('Chaos allenthalben')}: ${label(actor)} – ${pain(hurt)}, ${influence('impediment')} ${stiff > 0 ? await api.addInfluence(actor, 'impediment', stiff) : num(levels(actor).impediment)}`);
    }
  });

  env('Beengter Raum', {note: () => L(`Beengter Raum: everyone but mobs is at −1 on rolls of the body and −2 on ranged attacks (the hunters' rolls are adjusted; take a die or two off the leaders' attacks). No more than ${jz() * 2} mobs fit into the room at once – read the book for the exact number.`, `Beengter Raum: alle außer Bandengegnern haben −1 auf körperliche Proben und −2 auf Fernkampfangriffe (die Proben der Jäger werden angepasst; nimm den Angriffen der Anführer ein oder zwei Würfel). Es passen nicht mehr als ${jz() * 2} Bandengegner gleichzeitig in den Raum – die genaue Zahl steht im Buch.`)});
  P('§Beengter Raum', {
    rollBonus: (args) => (!A.isHunter(args.actor) ? 0 : (args.mode === 'attack' && RANGED.includes(args.skillName) ? -2 : (physical(args) ? -1 : 0))),
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(actor) || !isLeader(attackerActor) || ctx.kind !== 'attack' || num(attack.successes) < 1) return;
      const less = await dice(ctx, 'cramped', attackerActor, attack.ranged ? 2 : 1);
      if (less < 1) return;
      attack.successes = Math.max(0, num(attack.successes) - less);
      notes.push(`${name('Beengter Raum')}: −${less} ${L(less === 1 ? 'attack success' : 'attack successes', less === 1 ? 'Angriffserfolg' : 'Angriffserfolge')}`);
    }
  });

  env('Blutrausch', {note: () => L('Blutrausch: once blood has touched the ground, everyone present rolls Geistesstärke (action panel) – fighters at −3, onlookers without a penalty – and again at every Ini 0, one harder each round (down to −5 more). Whoever fails must fight on until they are the last one standing; the book says how that ends.', 'Blutrausch: sobald Blut den Boden benetzt hat, würfelt jeder Anwesende Geistesstärke (Aktionsleiste) – Kämpfende mit −3, Umstehende ohne Malus – und erneut in jeder Ini 0, jede Runde um eins schwerer (bis zu −5 zusätzlich). Wer scheitert, muss weiterkämpfen, bis er als Letzter steht; wie das endet, steht im Buch.')});
  P('§Blutrausch', {
    actions: ({actor, combat}) => (fight(combat) && running('Blutrausch') && !E.hasEffect(actor, '§Im Blutrausch') && !api.isUsed(actor, 'Blutrausch', 'round') ? [
      {id: 'frenzy:fighter', label: L('resist the frenzy (you fight)', 'dem Rausch widerstehen (du kämpfst)'), cost: {}, roll: 'Geistesstärke', mod: -3 - Math.min(5, Math.max(0, round(combat) - 1))},
      {id: 'frenzy:watcher', label: L('resist the frenzy (you watch)', 'dem Rausch widerstehen (du siehst zu)'), cost: {}, roll: 'Geistesstärke', mod: -Math.min(5, Math.max(0, round(combat) - 1))}
    ] : null),
    async act({id, actor, successes, notes}) {
      if (!String(id).startsWith('frenzy:') || !running('Blutrausch')) return;
      await api.once(actor, 'Blutrausch', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Blutrausch')}: ${label(actor)} ${L('keeps their head this round.', 'behält in dieser Runde den Kopf.')}`);
        return;
      }
      await E.addEffect(actor, '§Im Blutrausch', {});
      notes.push(`${name('Blutrausch')}: ${label(actor)} ${L('must fight on and cannot stop.', 'muss weiterkämpfen und kann nicht aufhören.')}`);
    }
  });
  P('§Im Blutrausch', {});

  env('Schleichender Wahn', {note: () => L('Schleichender Wahn: once a day and once a night every hunter in this place rolls Geistesstärke (action panel, while this effect runs), at night at −5. Whoever fails is at −1 on every roll here until a great success breaks the spell – the hunter ends it from the action panel.', 'Schleichender Wahn: einmal am Tag und einmal in der Nacht würfelt jeder Jäger an diesem Ort Geistesstärke (Aktionsleiste, solange dieser Effekt läuft), nachts mit −5. Wer scheitert, hat hier −1 auf alle Proben, bis ein großer Erfolg den Bann bricht – der Jäger beendet ihn über die Aktionsleiste.')});
  P('§Schleichender Wahn', {
    actions: ({actor}) => (running('Schleichender Wahn') && !E.hasEffect(actor, '§Vom Wahn befallen')
      ? [{id: 'madness:day', label: L('a day in this place', 'ein Tag an diesem Ort'), cost: {}, roll: 'Geistesstärke'}, {id: 'madness:night', label: L('a night in this place', 'eine Nacht an diesem Ort'), cost: {}, roll: 'Geistesstärke', mod: -5}] : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'madness:day' && id !== 'madness:night') return;
      if (num(successes) >= 1) {
        notes.push(`${label(actor)}: ${L('shakes it off.', 'schüttelt es ab.')}`);
        return;
      }
      await E.addEffect(actor, '§Vom Wahn befallen', {keep: true});
      notes.push(`${label(actor)} – ${name('Schleichender Wahn')}: ${L('−1 on every roll in this place.', '−1 auf alle Proben an diesem Ort.')}`);
    }
  });
  P('§Vom Wahn befallen', {
    rollBonus: () => -1,
    actions: () => ({id: 'madness:end', label: L('a great success in this place, or you have left it: the madness ends', 'ein großer Erfolg an diesem Ort, oder du hast ihn verlassen: der Wahn endet'), cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'madness:end') return;
      await E.removeEffect(actor, '§Vom Wahn befallen');
      notes.push(`${label(actor)}: ${L('the house lets go.', 'das Haus lässt los.')}`);
    }
  });

  // --- Blutende Heide and Es werde Licht: what strengthens and what weakens the restless dead
  env('Blutende Heide', {note: () => L('Blutende Heide: undead and half-dead leaders roll one die more on their attacks, such mobs count one success more. Undead mob friends of a hunter count one level higher. A hunter whose skin touches the blood tests Geistesstärke once against the ghostly warlock.', 'Blutende Heide: untote und halbtote Anführer würfeln bei ihren Angriffen einen Würfel mehr, solche Bandengegner zählen einen Erfolg mehr. Untote Bandenfreunde eines Jägers zählen eine Stufe höher. Ein Jäger, dessen Haut das Blut berührt, würfelt einmal Geistesstärke gegen den geisterhaften Hexer.')});
  env('Es werde Licht', {note: () => L('Es werde Licht: for 1 AP a hunter holds a torch or lamp so that the enemies stand in its light (action panel) for the round. Undead leaders in the light lose a die on their attacks; undead mobs in it have only half their LP – halve them when they are placed in the light.', 'Es werde Licht: für 1 Ap hält ein Jäger eine Fackel oder Lampe so, dass die Gegner im Licht stehen (Aktionsleiste), für diese Runde. Untote Anführer im Licht verlieren einen Würfel auf ihre Angriffe; untote Bandengegner darin haben nur ihre halben Lep – halbiere sie, wenn sie im Licht aufgestellt werden.')});
  P('§Es werde Licht', {
    actions: ({combat}) => (fight(combat) && running('Es werde Licht') && num(running('Es werde Licht').lit) !== round(combat)
      ? {id: 'light', label: L('hold the light on them', 'das Licht auf sie richten'), cost: {ap: 1}} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'light' || !running('Es werde Licht')) return;
      await setGroupEffect('§Es werde Licht', (e) => ({...e, lit: round(combat)}));
      notes.push(`${label(actor)}: ${L('the dead stand in the light this round.', 'die Toten stehen in dieser Runde im Licht.')}`);
    }
  });
  const restlessSwing = async ({side, actor, ctx, attack, attackerActor, notes}) => {
    if (side !== 'target' || !A.isHunter(actor) || ctx.kind !== 'attack' || !restless(attackerActor) || num(attack.successes) < 1) return;
    let swing = 0;
    if (running('Blutende Heide')) swing += await dice(ctx, 'heath', attackerActor, 1);
    if (running('Es werde Licht') && num(running('Es werde Licht').lit) === round() && isLeader(attackerActor)) swing -= await dice(ctx, 'light', attackerActor, 1);
    if (!swing) return;
    attack.successes = Math.max(0, num(attack.successes) + swing);
    notes.push(`${swing > 0 ? name('Blutende Heide') : name('Es werde Licht')}: ${swing > 0 ? '+' : '−'}${Math.abs(swing)} ${L(Math.abs(swing) === 1 ? 'attack success' : 'attack successes', Math.abs(swing) === 1 ? 'Angriffserfolg' : 'Angriffserfolge')}`);
  };
  P('§Blutende Heide', {preDamage: restlessSwing});
  P('§Es werde Licht', {
    preDamage: (args) => (running('Blutende Heide') ? undefined : restlessSwing(args))
  });

  // --- Wiederbelebung: every mob that falls here stands up again as one of the walking dead
  env('Wiederbelebung', {note: () => L('Wiederbelebung: for every mob killed here (or beaten by a mob power), one of the walking dead is placed at Ini 0 – the module counts them. Not for huge or tiny mobs, and not for those that flee or are used up.', 'Wiederbelebung: für jeden hier getöteten (oder durch eine Bandenkraft besiegten) Bandengegner wird in Ini 0 eine Wandelnde Leiche aufgestellt – das Modul zählt mit. Nicht für riesige oder winzige Bandengegner und nicht für solche, die fliehen oder verbraucht werden.')});
  P('§Wiederbelebung', {
    async enemyFallen({actor, targetActor}) {
      if (!leadHunter(actor) || !running('Wiederbelebung') || !isMob(targetActor) || /wandelnde leiche|walking dead/i.test(String(targetActor?.name ?? ''))) return;
      await setGroupEffect('§Wiederbelebung', (e) => ({...e, value: num(e.value) + 1}));
    },
    async ini0({actor, notes}) {
      const n = num(running('Wiederbelebung')?.value);
      if (!leadHunter(actor) || n < 1) return;
      await setGroupEffect('§Wiederbelebung', (e) => ({...e, value: 0}));
      notes.push(`${name('Wiederbelebung')}: ${L(`place ${many(n, 'of the walking dead', 'of the walking dead')}.`, `stelle ${many(n, 'Wandelnde Leiche', 'Wandelnde Leichen')} auf.`)}`);
    }
  });

  // --- Belebte Umgebung: whenever its master spends Hex, something flies at a hunter
  env('Belebte Umgebung', {note: () => L(`Belebte Umgebung: whenever the creature this effect belongs to spends Hex on a power, an object flies at one of the hunters (a ranged attack with 8 dice, base damage 2). Locking the things away ends it: 2 AP and Fingerfertigkeit, ${jz() * 3} successes in all.`, `Belebte Umgebung: immer wenn die Kreatur, zu der dieser Effekt gehört, Hex für eine Kraft ausgibt, fliegt ein Gegenstand auf einen der Jäger zu (ein Fernkampfangriff mit 8 Würfeln, Grundschaden 2). Die Dinge wegzusperren beendet es: 2 Ap und Fingerfertigkeit, insgesamt ${jz() * 3} Erfolge.`)});
  quest('Belebte Umgebung', {skill: 'Fingerfertigkeit', need: () => jz() * 3, what: () => L('lock the things away', 'die Gegenstände wegsperren'), done: () => L('Everything dangerous is behind doors and lids.', 'Alles Gefährliche ist hinter Türen und Deckeln.')});
  P('§Belebte Umgebung', {
    async hexSpent({actor, spender, amount}) {
      const effect = running('Belebte Umgebung');
      if (!leadHunter(actor) || !effect || num(amount) < 1 || !isNpc(spender) || (effect.by && effect.by !== spender.uuid)) return;
      const victims = T.hunters();
      const victim = victims[Math.floor(Math.random() * victims.length)];
      if (!victim) return;
      const message = await api.note(`<div class="hxa-line"><strong>${foundry.utils.escapeHTML(name('Belebte Umgebung'))}</strong>: ${foundry.utils.escapeHTML(L(`something flies at ${label(victim)}.`, `etwas fliegt auf ${label(victim)} zu.`))}</div>`);
      await api.engage(message, {kind: 'attack', name: 'Belebte Umgebung', successes: (await api.hexxenPool(8)).successes, baseDamage: 2, damageType: 'normal', ranged: true, effects: [],
        attackerUuid: spender.uuid, attackerIsHunter: false, extra: {}, notes: []}, spender, [victim.uuid]);
    }
  });

  env('Widerspiegelung', {note: () => L('Widerspiegelung: whenever a hunter beats one of the mirror images, every other one nearby heals all its LP and gains one more die on its rolls from then on.', 'Widerspiegelung: immer wenn ein Jäger eines der beseelten Spiegelbilder bezwingt, heilen alle anderen in der Nähe sämtliche Lep und erhalten fortan einen Würfel mehr auf ihre Proben.')});
  env('Forzas Bann', {note: () => L('Forzas Bann: Coups and Ideas spent here do not come back at the end of a fight – only after a fight that ends outside this place. Those made by elixirs or powers are not affected.', 'Forzas Bann: hier ausgegebene Coups und Ideen kehren am Ende eines Kampfes nicht zurück – erst nach einem Kampf, der außerhalb dieses Ortes endet. Durch Elixiere oder Kräfte erzeugte sind nicht betroffen.')});
  env('Fluch der Frosthexe', {note: () => L('Fluch der Frosthexe: fire gives no warmth here. About twice a day each hunter\'s base LP drop by 1, a night\'s rest restores nothing, and whoever is soaked loses more. Healing works as usual within the lowered maximum.', 'Fluch der Frosthexe: Feuer spendet hier keine Wärme. Etwa zweimal am Tag sinkt der Lep-Basiswert jedes Jägers um 1, Nachtruhe stellt nichts wieder her, und wer durchnässt ist, verliert mehr. Heilung wirkt wie üblich innerhalb des gesenkten Maximums.')});
}
