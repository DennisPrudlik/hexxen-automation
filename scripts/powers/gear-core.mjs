/**
 * Gear of the core rules (second edition): Mechanikum apparatus, elixirs, weapon poisons, projectiles and the
 * one-of-a-kind weapons and armour (Unikate).
 *
 * Gear is matched by the German name of the item a hunter carries. Consumables are used up by lowering the item's
 * quantity; the entry stays on the sheet at 0. Only mechanics are encoded here; the rule texts stay in the books and
 * in the compendium items.
 *
 * Simplifications:
 * - Apparatus that add a success "after the test" are ticked in the roll dialog before the roll.
 * - A poison or projectile is chosen on the result card once the attack has done what the item needs (life points
 *   lost for a poison, a hit for a projectile). Coating a weapon beforehand and its AP cost are left to the table.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const CROSSBOW = ['Armbrüste', 'Armbrust'];
const MUSKET = ['Musketen', 'Muskete'];
const PISTOL = ['Pistolen', 'Pistole'];
const GUNS = [...MUSKET, ...PISTOL, ...CROSSBOW];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const isDefense = (mode) => mode === 'parry' || mode === 'dodge';

export function registerCoreGear(api) {
  const P = api.registerPower;
  const A = api.actor;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const mobLevel = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  /** how many of it the hunter has left, over all entries of that name on the sheet */
  const left = (actor, item) => api.countItem(actor, item?.name ?? item);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  /** "Anfällig: Feuer, heiliger Schaden" */
  const vulnerable = (actor, re) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => /^(anfällig|vulnerable)/i.test(tr.name) && re.test(`${tr.name} ${tr.text}`));
  /** immune or resistant to an influence: poisons and the like do nothing */
  const shrugsOff = (actor, type) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => tr.type === 'ethereal'
    || ((tr.type === 'immunity' || tr.type === 'resistance') && (tr.influences ?? []).includes(type)));
  const FIRE = /feuer|fire/i;

  // Other packs may change a die that an alchemical item rolls (a weapon specialisation that improves poisons):
  // api.gear.dieHooks.push(async ({kind, die, rolled, actor, ctx}) => rolled), kind = 'elixir' | 'poison' | 'projectile'.
  const dieHooks = [];
  const alchemyDie = async (kind, die, {actor = null, ctx = null} = {}) => {
    let rolled = die === 'elixir' ? await api.elixirDice(1) : await api.bloodDice(1);
    for (const hook of dieHooks) rolled = num(await hook({kind, die, rolled, actor, ctx}));
    return rolled;
  };
  // The last elixir or projectile a hunter used, so that a power can add to its die afterwards (Gesegnete Alchemie):
  // `apply(extra, notes)` does once more what the item did, for `extra` more; `top` = the die showed its highest face.
  const lastAlchemy = new Map();
  const remember = async (actor, top, apply) => {
    lastAlchemy.set(actor.uuid, {apply});
    if (api.hasPower(actor, 'Gesegnete Alchemie')) await api.effects.addEffect(actor, '§Alchemie gewürfelt', {top: !!top});
  };

  /* ------------------------------------------------------------------ */
  /*  Mechanikum apparatus                                                */
  /* ------------------------------------------------------------------ */

  const boost = (apparatus, fits) => P(apparatus, {
    options: (args) => (res(args.actor, 'kp') > 0 && fits(args)
      ? {id: apparatus, label: apparatus, cost: {kp: 1}, max: 1, hint: L('+1 success on this test', '+1 Erfolg bei dieser Probe')} : null),
    postRoll({ctx, chosen}) {
      if (!chosen?.[apparatus]) return;
      ctx.successes = num(ctx.successes) + 1;
      ctx.notes.push(`${name(apparatus)}: +1 ${L('success', 'Erfolg')}`);
    }
  });
  const skills = (...list) => ({mode, skillName}) => (mode === 'skill' || mode === 'attack') && list.includes(skillName);
  boost('Abwehrautomatik', ({mode}) => isDefense(mode));
  boost('Kraftverstärker', skills('Muskelspiel', 'Unempfindlichkeit'));
  boost('Multifunktionswerkzeug', skills('Heimlichkeit', 'Praktisches Wissen'));
  boost('Präzises Feinwerkzeug', skills('Handwerken', 'Fingerfertigkeit'));
  boost('Sinnesverstärker', skills('Aufmerksamkeit', 'Recherche'));
  boost('Wundversorger', skills('Erste Hilfe'));
  boost('Wurfhakenschleuder', skills('Akrobatik', 'Wurfwaffen'));

  P('Waffenhalterung', {
    options: ({actor, mode, focused}) => (res(actor, 'kp') > 0 && mode === 'attack' && focused
      ? {id: 'Waffenhalterung', label: 'Waffenhalterung', cost: {kp: 1}, max: 1, hint: L('focusing gives +5 instead of +3', 'Fokussieren gibt +5 statt +3')} : null),
    rollBonus: ({mode, focused, chosen}) => (mode === 'attack' && focused && chosen?.Waffenhalterung ? 2 : 0)
  });

  const amplifier = (apparatus, weapons) => P(apparatus, {
    attackerReactions: ({actor, ctx, result}) => (A.isHunter(actor) && ctx.kind === 'attack' && weapons.includes(ctx.name) && result.hit && res(actor, 'kp') > 0
      ? {id: apparatus, label: apparatus, cost: {kp: 1}, hint: L('damage + the weapon\'s AP cost', 'Schaden + Ap-Wert der Waffe')} : null),
    async react({ctx, reresolve}) {
      const bonus = Math.max(1, num(ctx?.apCost));
      await reresolve({mods: {bonusDamage: bonus}, spent: [apparatus], note: `${name(apparatus)}: +${bonus} ${L('damage', 'Schaden')}`});
    }
  });
  amplifier('Vibrierende Klinge', MELEE);
  amplifier('Zielsystem', GUNS);

  P('Bewegungsunterstützer', {
    async combatStart({actor, notes}) {
      await api.gainResource(actor, 'coups', 2, {overMax: true});
      notes.push(`${label(actor)} – ${name('Bewegungsunterstützer')}: +2 ${game.i18n.localize('HXA.resource.coups')}`);
    }
  });
  P('Linsensystem', {
    async combatStart({actor, notes}) {
      await api.gainResource(actor, 'ideen', 2, {overMax: true});
      notes.push(`${label(actor)} – ${name('Linsensystem')}: +2 ${game.i18n.localize('HXA.resource.ideen')}`);
    }
  });
  P('Kraftquelle', {
    async combatStart({actor, notes}) {
      const gained = await api.gainResource(actor, 'ambition', 2);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Kraftquelle')}: +${gained} ${game.i18n.localize('HXA.resource.ambition')}`);
    }
  });
  P('Panzerplatten', {
    async combatStart({actor, notes}) {
      if (!api.hasPower(actor, 'Grundgerüst')) return;
      const gained = await api.addBuffer(actor, 2);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Panzerplatten')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Elixirs                                                             */
  /* ------------------------------------------------------------------ */

  // sheets also carry them written without the hyphen ("Panzer Elixier")
  const elixir = (base, hint, effect) => [...new Set([base, base.replace('-', ' ')])].forEach((item) => P(item, elixirHandlers(item, hint, effect)));
  const elixirHandlers = (item, hint, effect) => ({
    actions: ({actor, item: owned, combat}) => {
      if (left(actor, owned) < 1) return null;
      const fight = !!combat?.started;
      return [
        {id: 'self', label: L('drink', 'trinken'), cost: fight ? {ap: 1} : {}, hint: `${hint} (${left(actor, owned)}×)`},
        {id: 'give', label: L('give to the targeted hunter', 'dem markierten Jäger einflößen'), cost: fight ? {ap: api.hasPower(actor, 'Wundertäter') ? 1 : 2} : {}, needs: 'hunter'}
      ];
    },
    async act({id, actor, targets, notes, combat}) {
      const who = id === 'give' ? targets.find((a) => A.isHunter(a) && a.uuid !== actor.uuid) : actor;
      // an elixir is magical healing: it needs a free MH box of the one who drinks it (Sakrale Elixiere may yet save it)
      const hallowed = api.effects.hasEffect(actor, '§Sakrales Elixier');
      const why = who ? api.boxes?.magicBlocked?.(who, actor) ?? '' : '';
      if (why && !(hallowed && !api.boxes.out(who))) {
        const ap = combat?.started ? (id === 'give' ? (api.hasPower(actor, 'Wundertäter') ? 1 : 2) : 1) : 0;
        if (ap) await actor.update({'system.encounter.ap.remaining': num(actor.system.encounter?.ap?.remaining) + ap});
        notes.push(`${why} ${L('The elixir stays in its bottle.', 'Das Elixier bleibt in der Flasche.')}`);
        return false;
      }
      if (!who || !(await api.consume(actor, item))) {
        notes.push(L('None left.', 'Keines mehr vorhanden.'));
        return;
      }
      const die = await alchemyDie('elixir', 'elixir', {actor});
      const rolled = die + (api.hasPower(actor, 'Elixiermeister') ? 1 : 0);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}`);
      const blocked = api.boxes?.magicBlocked?.(who, actor) ?? '';
      if (blocked) {
        notes.push(`${blocked} ${L('The elixir is wasted.', 'Das Elixier ist vergeudet.')}`);
        return;
      }
      const box = (await api.boxes?.magic?.(who, actor)) ?? '';
      if (box) notes.push(`${label(who)}${box}`);
      await effect(who, rolled, notes);
      await remember(actor, die >= 5, (extra, more) => effect(who, extra, more));
    }
  });
  const lower = (type) => async (who, rolled, notes) => {
    const level = num(A.influenceLevels(who)[type]);
    const to = Math.max(0, level - rolled);
    if (to !== level) await A.setInfluence(who, type, to);
    notes.push(`${label(who)}: ${influence(type)} ${level} → ${to}`);
  };
  const grant = (key) => async (who, rolled, notes) => {
    const gained = await api.gainResource(who, key, rolled);
    notes.push(`${label(who)}: +${gained} ${game.i18n.localize(`HXA.resource.${key}`)}`);
  };
  elixir('Heil-Elixier', L('heals an elixir die of LP', 'heilt Elixierwürfel Lep'), async (who, rolled, notes) => {
    notes.push(`${label(who)}: +${await api.heal(who, rolled)} ${L('LP', 'Lep')}`);
  });
  elixir('Panzer-Elixier', L('an elixir die of buffer LP', 'Elixierwürfel Puffer-Lep'), async (who, rolled, notes) => {
    notes.push(`${label(who)}: +${await api.addBuffer(who, rolled)} ${L('buffer LP', 'Puffer-Lep')}`);
  });
  elixir('Coup-Elixier', L('an elixir die of Coups', 'Elixierwürfel Coups'), grant('coups'));
  elixir('Ideen-Elixier', L('an elixir die of Ideas', 'Elixierwürfel Ideen'), grant('ideen'));
  elixir('Mut-Elixier', L('removes an elixir die of penalty levels', 'baut Elixierwürfel Malusstufen ab'), lower('penaltyLevel'));
  elixir('Ausdauer-Elixier', L('removes an elixir die of outer damage levels', 'baut Elixierwürfel äußere Schadensstufen ab'), lower('outerDamage'));
  elixir('Gegengift', L('removes an elixir die of inner damage levels', 'baut Elixierwürfel innere Schadensstufen ab'), lower('innerDamage'));
  elixir('Talent-Elixier', L('before a test: turn that many HeXXen dice to the raven afterwards', 'vor einer Probe: danach so viele HeXXenwürfel auf das Rabensymbol drehen'), async (who, rolled, notes) => {
    notes.push(`${label(who)}: ${L('after the next test up to', 'nach der nächsten Probe bis zu')} ${rolled} ${L('HeXXen dice may be turned to the raven symbol.', 'HeXXenwürfel auf das Rabensymbol drehen.')}`);
  });

  /* ------------------------------------------------------------------ */
  /*  Weapon poisons                                                      */
  /* ------------------------------------------------------------------ */

  const takesPoison = (actor, ctx) => ctx.kind === 'attack' && (ctx.name === 'Dolche'
    || (ctx.name === 'Fechtwaffen' && api.hasPower(actor, 'Giftkanal-Fechtwaffe'))
    || (ctx.name === 'Schwerter' && api.hasPower(actor, 'Giftkanal-Schwert'))
    || (CROSSBOW.includes(ctx.name) && api.hasPower(actor, 'Vergiftete Bolzen'))
    // Schmutzige Kugeln (Reiseführer): the box in the roll dialog puts a poison on the ball
    || (['Musketen', 'Pistolen'].includes(ctx.name) && Number(ctx.dialog?.options?.['Schmutzige Kugeln']) > 0));
  const poison = (item, hint, effect) => P(item, {
    attackerReactions: ({actor, item: owned, ctx, summary}) => (A.isHunter(actor) && left(actor, owned) > 0 && takesPoison(actor, ctx) && summary.lepLost > 0
      ? {id: item, label: item, cost: {}, hint: `${hint} (${left(actor, owned)}×)`} : null),
    async react({actor, targetActor, summary, ctx, notes, reresolve}) {
      if (!targetActor || !(await api.consume(actor, item))) {
        notes.push(L('None left.', 'Keines mehr vorhanden.'));
        return;
      }
      await effect({actor, target: targetActor, summary, ctx, notes, reresolve});
    }
  });
  const levels = (type, {fire = false} = {}) => async ({actor, target, ctx, notes}) => {
    if (shrugsOff(target, type)) {
      notes.push(`${label(target)}: ${L('no effect (resistant or immune).', 'keine Wirkung (resistent oder immun).')}`);
      return;
    }
    let rolled = await alchemyDie('poison', 'blood', {actor, ctx});
    const doubled = fire && vulnerable(target, FIRE);
    if (doubled) rolled *= 2;
    const to = rolled > 0 ? await api.addInfluence(target, type, rolled) : num(A.influenceLevels(target)[type]);
    notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}${doubled ? ` (${L('doubled', 'verdoppelt')})` : ''}. ${label(target)}: ${influence(type)} ${to}`);
  };
  poison('Schwächegift', L('a blood die of penalty levels', 'Blutwürfel Malusstufen'), levels('penaltyLevel'));
  poison('Wundgift', L('a blood die of inner damage levels', 'Blutwürfel innere Schadensstufen'), levels('innerDamage'));
  poison('Feuergift', L('a blood die of outer damage levels', 'Blutwürfel äußere Schadensstufen'), levels('outerDamage', {fire: true}));
  poison('Einfaches Waffengift', L('3 more damage per blood drop', '3 Schaden mehr pro Blutstropfen'), async ({actor, target, ctx, notes}) => {
    if (shrugsOff(target, 'innerDamage')) {
      notes.push(`${label(target)}: ${L('no effect (resistant or immune).', 'keine Wirkung (resistent oder immun).')}`);
      return;
    }
    const amount = Math.min(9, (await alchemyDie('poison', 'blood', {actor, ctx})) * 3);
    if (amount > 0) await api.damage(target, amount, {type: 'normal', ignoreArmor: true, source: actor});
    notes.push(`+${amount} ${L('damage to', 'Schaden bei')} ${label(target)}`);
  });
  poison('Effektives Waffengift', L('+5 base damage before armour', '+5 Grundschaden vor Abzug des Pw'), async ({target, notes, reresolve}) => {
    if (shrugsOff(target, 'innerDamage')) {
      notes.push(`${label(target)}: ${L('no effect (resistant or immune).', 'keine Wirkung (resistent oder immun).')}`);
      return;
    }
    await reresolve({mods: {bonusDamage: 5}, spent: ['Effektives Waffengift'], note: `${name('Effektives Waffengift')}: +5 ${L('base damage', 'Grundschaden')}`});
  });
  poison('Lotusgift', L('1 pain damage per influence level the target carries', '1 Schmerzschaden pro Einflussstufe des Ziels'), async ({actor, target, notes}) => {
    if (!(await api.once(target, 'Lotusgift', 'round'))) {
      notes.push(`${label(target)}: ${L('already suffered from lotus poison this round.', 'hat in dieser Runde bereits durch Lotusgift gelitten.')}`);
      return;
    }
    const lv = A.influenceLevels(target);
    const amount = num(lv.outerDamage) + num(lv.innerDamage) + num(lv.penaltyLevel);
    if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
    notes.push(`${amount} ${L('pain damage to', 'Schmerzschaden bei')} ${label(target)}`);
  });
  poison('Gift des Erstarrens', L('the target cannot move into melee in its next Ini phase', 'das Ziel kann sich in seiner nächsten Ini-Phase nicht in den Nahkampf bewegen'), async ({target, notes}) => {
    notes.push(`${label(target)}: ${L('cannot move into melee in its next Ini phase; immune to this poison afterwards.', 'kann sich in seiner nächsten Ini-Phase nicht in den Nahkampf bewegen; danach immun gegen dieses Gift.')}`);
  });

  /* ------------------------------------------------------------------ */
  /*  Projectiles                                                         */
  /* ------------------------------------------------------------------ */

  const slings = ['Schleuder-Pistole', 'Schleuder-Muskete', 'Schleuder-Armbrust'];
  const thrown = (ctx) => ctx.kind === 'attack' && (ctx.name === 'Wurfwaffen' || slings.some((s) => num(ctx.dialog?.options?.[s]) > 0));
  const projectile = (item, hint, effect) => P(item, {
    attackerReactions: ({actor, item: owned, ctx, result}) => (A.isHunter(actor) && left(actor, owned) > 0 && thrown(ctx) && result.hit
      ? {id: item, label: item, cost: {}, hint: `${hint} (${left(actor, owned)}×)`} : null),
    async react({actor, targetActor, notes}) {
      if (!targetActor || !(await api.consume(actor, item))) {
        notes.push(L('None left.', 'Keines mehr vorhanden.'));
        return;
      }
      await effect({actor, target: targetActor, notes});
    }
  });
  const burst = (type, weakness) => async ({actor, target, notes}) => {
    const die = await alchemyDie('projectile', 'blood', {actor});
    let rolled = die;
    const doubled = vulnerable(target, weakness);
    if (doubled) rolled *= 2;
    const to = rolled > 0 ? await api.addInfluence(target, type, rolled) : num(A.influenceLevels(target)[type]);
    notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}${doubled ? ` (${L('doubled', 'verdoppelt')})` : ''}. ${label(target)}: ${influence(type)} ${to}`);
    await remember(actor, die >= 3, async (extra, more) => {
      more.push(`${label(target)}: ${influence(type)} ${await api.addInfluence(target, type, doubled ? extra * 2 : extra)}`);
    });
  };
  projectile('Blitzbombe', L('a blood die of penalty levels', 'Blutwürfel Malusstufen'), burst('penaltyLevel', /blitz|lightning/i));
  projectile('Brandgeschoss', L('a blood die of outer damage levels', 'Blutwürfel äußere Schadensstufen'), burst('outerDamage', FIRE));
  projectile('Frostbombe', L('a blood die of inner damage levels', 'Blutwürfel innere Schadensstufen'), burst('innerDamage', /kälte|cold|frost/i));
  projectile('Wurfgranate', L('2 pain damage per blood drop', '2 Schmerzschaden pro Blutstropfen'), async ({actor, target, notes}) => {
    const die = await alchemyDie('projectile', 'blood', {actor});
    const amount = die * 2;
    if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
    notes.push(`${amount} ${L('pain damage to', 'Schmerzschaden bei')} ${label(target)}`);
    await remember(actor, die >= 3, async (extra, more) => {
      if (extra > 0) await api.damage(target, extra * 2, {type: 'pain', source: actor});
      more.push(`${extra * 2} ${L('pain damage to', 'Schmerzschaden bei')} ${label(target)}`);
    });
  });
  projectile('Schmierbombe', L('1 penalty level, the target loses its bonds', '1 Malusstufe, das Ziel verliert seine Bindungen'), async ({target, notes}) => {
    const to = await api.addInfluence(target, 'penaltyLevel', 1);
    notes.push(`${label(target)}: ${influence('penaltyLevel')} ${to}. ${L('It is no longer bound to any hunter.', 'Es ist an keinen Jäger mehr gebunden.')}`);
  });
  projectile('Säurebombe', L('armour −1 per blood drop, for good', 'Panzerung dauerhaft −1 pro Blutstropfen'), async ({target, notes}) => {
    if (target.getFlag('hexxen-automation', 'acid')) {
      notes.push(`${label(target)}: ${L('already hit by an acid bomb, no effect.', 'bereits von einer Säurebombe getroffen, keine Wirkung.')}`);
      return;
    }
    const armor = num(target.system?.armorValue);
    const loss = Math.min(armor, await api.bloodDice(1));
    if (loss > 0) {
      await target.update({'system.armorValue': armor - loss});
      await target.setFlag('hexxen-automation', 'acid', loss);
    }
    notes.push(`${label(target)}: ${L('armour', 'Panzerung')} ${armor} → ${armor - loss}`);
  });

  P('Explosivgranate', {
    actions: ({actor, item, combat}) => (left(actor, item) > 0
      ? {cost: combat?.started ? {ap: 2} : {}, needs: 'mob', hint: `${L('no roll: twice a blood die of mob levels among the targets leave the fight', 'keine Probe: doppelter Blutwürfel Bandenstufen unter den Zielen scheiden aus')} (${left(actor, item)}×)`} : null),
    async act({actor, targets, notes}) {
      if (!(await api.consume(actor, 'Explosivgranate'))) return;
      const elixir = api.hasPower(actor, 'Erfahrener Grenadier');
      let budget = (elixir ? await api.elixirDice(1) : await api.bloodDice(1)) * 2;
      notes.push(`${elixir ? L('Elixir die doubled', 'Elixierwürfel verdoppelt') : L('Blood die doubled', 'Blutwürfel verdoppelt')}: ${budget}`);
      const done = [];
      for (const mob of targets.filter((m) => isMob(m) && !m.statuses?.has('dead'))) {
        if (mobLevel(mob) > budget) continue;
        budget -= mobLevel(mob);
        if (await api.defeatMob(mob, {source: 'Explosivgranate', attackerActor: actor})) done.push(label(mob));
      }
      if (done.length) notes.push(`${L('Defeated', 'Besiegt')}: ${done.join(', ')}`);
      if (budget > 0) notes.push(`${budget} ${L('levels unused.', 'Stufen nicht verbraucht.')}`);
    }
  });

  P('Nebelbombe', {
    actions: ({actor, item, combat}) => (left(actor, item) > 0
      ? {cost: combat?.started ? {ap: 1} : {}, hint: `${L('at your feet or at the targeted hunter\'s: breaks a blood die of bonds', 'vor die eigenen Füße oder die des markierten Jägers: löst Blutwürfel Bindungen')} (${left(actor, item)}×)`} : null),
    async act({actor, targets, notes}) {
      if (!(await api.consume(actor, 'Nebelbombe'))) return;
      const who = targets.find((a) => A.isHunter(a)) ?? actor;
      const rolled = await api.bloodDice(1);
      const mine = api.bonds?.of(who) ?? [];
      // the targeted enemies first, then whoever else is bound
      const order = [...mine.filter((f) => targets.some((t) => t.uuid === f.uuid)), ...mine.filter((f) => !targets.some((t) => t.uuid === f.uuid))].slice(0, rolled);
      if (order.length) await api.bonds.free(who, {only: order});
      notes.push(`${label(who)} ${L('breaks away from', 'löst sich von')} ${rolled} ${L('enemies bound to them', 'an ihn gebundenen Gegnern')}${order.length ? `: ${order.map(label).join(', ')}` : ''}.`);
    }
  });

  const powder = (item) => P(item, {
    options: ({actor, item: owned, mode, skillName}) => (left(actor, owned) > 0 && mode === 'attack' && [...MUSKET, ...PISTOL].includes(skillName)
      ? {id: item, label: item, cost: {}, max: 1, hint: `${L('uses up one unit: a blood die more damage', 'verbraucht eine Einheit: Blutwürfel mehr Schaden')} (${left(actor, owned)}×)`} : null),
    async preAttack({ctx, actor}) {
      if (!num(ctx.dialog?.options?.[item]) || !(await api.consume(actor, item))) return;
      ctx.extra.powder = await api.bloodDice(1);
      ctx.notes.push(`${name(item)}: +${ctx.extra.powder} ${L('damage', 'Schaden')}`);
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && num(ctx.dialog?.options?.[item]) && ctx.extra?.powder > 0) opts.bonusDamage += ctx.extra.powder;
    }
  });
  powder('Mächtiges Schiesspulver');
  powder('Mächtiges Schießpulver');

  /* ------------------------------------------------------------------ */
  /*  One-of-a-kind weapons and armour                                    */
  /* ------------------------------------------------------------------ */

  const piercing = (item, weapons) => P(item, {
    preDamage({side, ctx, attack}) {
      if (side === 'attacker' && ctx.kind === 'attack' && weapons.includes(ctx.name)) attack.effects.push({type: 'armorPenetration', value: 1, text: item});
    }
  });
  piercing('Donnerschuss-Muskete', MUSKET);
  piercing('Donnerschuss-Pistole', PISTOL);

  const silver = (item, weapon) => P(item, {
    preDamage({side, ctx, targetActor, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.name !== weapon || !targetActor?.system?.isUnnatural) return;
      opts.bonusDamage += 1;
      notes.push(`${name(item)}: +1 ${L('damage', 'Schaden')}`);
    }
  });
  silver('Silber-Dolch', 'Dolche');
  silver('Silber-Fechtwaffe', 'Fechtwaffen');
  silver('Silber-Schwert', 'Schwerter');

  const burning = (item, weapons) => P(item, {
    preDamage({side, ctx, attack, targetActor}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !weapons.includes(ctx.name)) return;
      attack.effects.push({type: 'outerDamage', value: vulnerable(targetActor, FIRE) ? 2 : 1, per: 1, successBased: false, text: item});
    }
  });
  burning('Entflammbares Schwert', ['Schwerter']);
  burning('Feuerbolzen-Armbrust', CROSSBOW);

  const second = (item, weapons) => P(item, {
    postDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !weapons.includes(ctx.name) || num(attack.successes) < (num(ctx.extra?.threshold) || 5)) return;
      notes.push(`${name(item)}: ${L('a second attack with it right now costs only 1 AP.', 'ein zweiter Angriff damit kostet jetzt nur 1 Ap.')}`);
    }
  });
  second('Repetier-Armbrust', CROSSBOW);
  second('Schnellschuss-Pistole', PISTOL);

  const whirl = (item, weapon) => P(item, {
    options: ({mode, skillName}) => (mode === 'attack' && skillName === weapon
      ? {id: item, label: item, cost: {}, max: 1, hint: L('two or more enemies are bound to you: +1', 'mindestens zwei Gegner sind an dich gebunden: +1')} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && skillName === weapon && chosen?.[item] ? 1 : 0)
  });
  whirl('Wirbel-Schlagwaffe', 'Schlagwaffen');
  whirl('Wirbel-Stangenwaffe', 'Stangenwaffen');

  const sling = (item, weapons) => P(item, {
    options: ({mode, skillName}) => (mode === 'attack' && weapons.includes(skillName)
      ? {id: item, label: item, cost: {}, max: 1, hint: L('sling a projectile: 2 less base damage, its effect follows the hit', 'ein Wurfgeschoss verschleudern: 2 Grundschaden weniger, sein Effekt folgt dem Treffer')} : null),
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && num(ctx.dialog?.options?.[item])) opts.bonusDamage -= 2;
    }
  });
  sling('Schleuder-Pistole', PISTOL);
  sling('Schleuder-Muskete', MUSKET);
  sling('Schleuder-Armbrust', CROSSBOW);

  const retaliating = (item, type, per, perVulnerable = per) => P(item, {
    async postDamage({side, ctx, actor, attack, result, attackerActor, notes, first}) {
      if (side !== 'target' || !A.isHunter(actor) || ctx.kind !== 'attack' || ctx.ranged !== false || !result.hit || !attackerActor) return;
      const step = vulnerable(attackerActor, FIRE) ? perVulnerable : per;
      const gained = Math.floor(num(attack.successes) / step);
      if (gained < 1 || !first(item)) return;
      const to = await api.addInfluence(attackerActor, type, gained);
      notes.push(`${name(item)}: ${label(attackerActor)} ${influence(type)} ${to}`);
    }
  });
  retaliating('Blendender Kürass', 'penaltyLevel', 5);
  retaliating('Feuerpanzer', 'outerDamage', 5, 3);

  // other packs add their own consumables with the same helpers
  api.gear = {elixir, poison, projectile, vulnerable, shrugsOff, takesPoison, dieHooks, lastAlchemy};
}
