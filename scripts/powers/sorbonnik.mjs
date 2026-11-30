/**
 * Handbuch der Sorbonnik (second edition): the construction points (Kp) of the Konstrukteur, the six sorbonnic
 * professions with their implants, ether devices and one-of-a-kind items, and the machinae that act in a fight.
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * Items the pack looks for on a hunter's sheet (any item type, quantity counts where it says so):
 * - prostheses: "Armprothese", "Beinprothese" (quantity 1–2 each)
 * - implants, ether devices, one-of-a-kind items and machinae under the names the book gives them
 * - extensions of the Sorbonnisches Ross and the Wundersame Truhe: "Ross-Feueratem", "Ross-Klinge",
 *   "Eingelassener Sitz", "Selbstschusspistole", "Schutzfunktion", "Seelenkraftspeicher"
 *
 * Simplifications:
 * - Kp above the maximum go into a Sorbonnische Verarbeitungsanlage or a Seelenkraftspeicher when the hunter
 *   carries one; they are taken out again from the action panel outside of a fight.
 * - Initiative, bonds and MH boxes are not tracked by the module: the cards say what to move or cross off.
 * - Taureau and Andromechanikum fight as extra combatants led by a player or the GM; they are not automated.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const FIREARMS = ['Armbrüste', 'Armbrust', 'Musketen', 'Muskete', 'Pistolen', 'Pistole'];
const WEAPONS = [...MELEE, ...FIREARMS, 'Wurfwaffen'];
/** powers that let a hunter collect construction points */
const KP_POWERS = ['Mechanikum', 'Unikate produzieren', 'Praktische Helfer', 'Schredderwaffen', 'Effizientes Arbeiten', 'Äthergeräte', 'Kombinationswaffen produzieren'];
const APPARATUS = ['Abwehrautomatik', 'Kraftverstärker', 'Multifunktionswerkzeug', 'Präzises Feinwerkzeug', 'Sinnesverstärker', 'Wundversorger',
  'Wurfhakenschleuder', 'Waffenhalterung', 'Vibrierende Klinge', 'Zielsystem', 'Bewegungsunterstützer', 'Linsensystem', 'Kraftquelle', 'Panzerplatten',
  'Sprungfeder', 'Seelenlichtkanone', 'Adrenalindrüse', 'Schnelligkeitsschub', 'Waffenimplantat', 'Elixiereinspritzer', 'Giftneutralisator'];
/** where Kp above the maximum go, and how many fit */
const STORES = [['Sorbonnische Verarbeitungsanlage', 15], ['Seelenkraftspeicher', 5]];
const ELEMENTS = {
  feuer: {re: /feuer|fire/i, en: 'fire', de: 'Feuer'},
  kälte: {re: /kälte|frost|eis\b|cold/i, en: 'cold', de: 'Kälte'},
  blitz: {re: /blitz|lightning/i, en: 'lightning', de: 'Blitz'},
  licht: {re: /licht|\blight\b/i, en: 'light', de: 'Licht'}
};

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);

export function registerSorbonnik(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const isNpc = (actor) => isMob(actor) || isLeader(actor);
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const fight = (combat) => !!combat?.started;
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  /** the creature type stands in the strategy line of an enemy ("N|F - Konstrukt") */
  const kind = (actor, re) => isNpc(actor) && re.test(`${actor.system?.strategy ?? ''} ${actor.name ?? ''}`);
  const construct = (actor) => kind(actor, /konstrukt|construct|machina|automat/i);
  const owns = (actor, item) => api.countItem(actor, item) > 0;
  const lost = (summary) => num(summary?.lepLost) + num(summary?.bufferLost);
  const armorOf = (actor) => num(actor?.protectionTotal ?? (num(actor?.system?.temp?.pw) + num(actor?.system?.temp?.protectionMod)));
  const enemy = (targets) => (targets ?? []).find((a) => isNpc(a) && !a.statuses?.has('dead'));

  /* ------------------------------------------------------------------ */
  /*  Construction points                                                 */
  /* ------------------------------------------------------------------ */

  const canKp = (actor) => A.isHunter(actor) && KP_POWERS.some((p) => api.hasPower(actor, p));
  const storeCap = (actor) => STORES.reduce((sum, [item, cap]) => sum + (api.hasPower(actor, item) ? cap : 0), 0);
  const stored = (actor) => E.effectValue(actor, '§Kp-Speicher');
  const setStored = (actor, n) => (n > 0 ? E.addEffect(actor, '§Kp-Speicher', {value: n, keep: true}) : E.removeEffect(actor, '§Kp-Speicher'));

  /** Give Kp to a hunter who can collect them. What does not fit goes into a store, the rest is lost. */
  async function gainKp(actor, amount, notes = null, source = '') {
    amount = Math.max(0, num(amount));
    if (!amount || !canKp(actor)) return 0;
    const got = await api.gainResource(actor, 'kp', amount);
    const put = Math.max(0, Math.min(amount - got, storeCap(actor) - stored(actor)));
    if (put > 0) await setStored(actor, stored(actor) + put);
    if (notes) {
      const parts = [`+${got} ${resource('kp')}`];
      if (put > 0) parts.push(L(`${put} into the store`, `${put} in den Zwischenspeicher`));
      if (amount - got - put > 0) parts.push(L(`${amount - got - put} lost (maximum reached)`, `${amount - got - put} verfallen (Maximum erreicht)`));
      notes.push(`${label(actor)}${source ? ` – ${name(source)}` : ''}: ${parts.join(', ')}`);
    }
    return got + put;
  }
  G.gainKp = gainKp;

  // making Kp in a leisure action: offered once, under the first Kp power on the sheet
  const kpPower = (power) => {
    if (!KP_POWERS.includes(power)) KP_POWERS.push(power);
    P(power, {
      actions: ({actor, combat}) => (!fight(combat) && KP_POWERS.find((p) => api.hasPower(actor, p)) === power
        ? {id: 'kp', label: L('make CP', 'Kp erzeugen'), cost: {fza: 1}, roll: 'Handwerken',
          hint: L('one leisure action and a tool chest or workshop: 1 CP per success', 'eine Freizeitaktion und Werkzeugkiste oder Werkstatt: 1 Kp pro Erfolg')} : null),
      async act({id, actor, successes, esprit, ctx, notes}) {
        if (id !== 'kp') return;
        let made = Math.max(0, num(successes));
        if (api.hasPower(actor, 'Kunstfertiges Handwerk')) {
          // Regionalia Venedig: the rating in Fingerfertigkeit counts as further successes
          const deft = num([...actor.items].find((i) => i.type === 'skill' && i.name === 'Fingerfertigkeit')?.system?.value);
          made += deft;
          if (deft) notes.push(`${name('Kunstfertiges Handwerk')}: +${deft}`);
        }
        const efficient = api.hasPower(actor, 'Effizientes Arbeiten') || api.combatants().hunters.some((h) => api.hasPower(h, 'Effizientes Arbeiten'));
        if (efficient) {
          // every esprit star counts; the roll already took two stars for one success
          const stars = ctx?.espritUsed ? 0 : Math.max(0, num(esprit) - Math.floor(num(esprit) / 2));
          made += stars + (made + stars >= 5 ? 1 : 0);
          notes.push(`${name('Effizientes Arbeiten')}: ${L('esprit stars count, one more success from five on', 'Espritsterne zählen, ab fünf Erfolgen einer mehr')}${stars ? ` (+${stars})` : ''}`);
        }
        if (owns(actor, 'Wundersame Werkbank')) {
          const rolled = await api.elixirDice(1);
          made += rolled;
          notes.push(`${name('Wundersame Werkbank')}: +${rolled}`);
        }
        await gainKp(actor, made, notes);
        if (api.hasPower(actor, 'Alchemie des Feenbluts')) {
          notes.push(`${name('Alchemie des Feenbluts')}: ${L('this also counts as earning money with the same successes', 'das gilt zugleich als Geld verdienen mit denselben Erfolgen')}${made >= 5 ? L('; five successes or more: 1 Idea or 1 Coup (up to 3 above the maximum) or heal 3 LP without an EH or MH box', '; ab fünf Erfolgen: 1 Idee oder 1 Coup (bis 3 über dem Maximum) oder 3 Lep heilen ohne EH- oder MH-Kästchen') : ''}.`);
        }
      }
    });
  };
  for (const power of [...KP_POWERS]) kpPower(power);
  // other packs add their own powers that collect Kp
  G.kpPower = kpPower;

  P('§Kp-Speicher', {
    actions: ({actor, combat}) => (!fight(combat) && stored(actor) > 0
      ? {id: 'take', label: L('take CP out', 'Kp entnehmen'), cost: {}, input: {min: 1, max: stored(actor)},
        hint: L(`${stored(actor)} CP in the store; not during a fight`, `${stored(actor)} Kp im Zwischenspeicher; nicht während eines Kampfes`)} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'take') return;
      const got = await api.gainResource(actor, 'kp', Math.min(num(value), stored(actor)));
      await setStored(actor, stored(actor) - got);
      notes.push(`+${got} ${resource('kp')} (${L('left in the store', 'noch im Zwischenspeicher')}: ${stored(actor)})`);
    }
  });

  P('Wundersame Truhe', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Handwerken' ? 1 : 0)});

  const shred = ({actor, ctx, summary, attackerActor}) => (A.isHunter(attackerActor) && ctx.kind === 'attack' && FIREARMS.includes(ctx.name)
    && num(summary.attack) >= 5 && res(actor, 'kp') > 0
    ? {id: 'Schredderwaffen', label: 'Schredderwaffen', cost: {kp: 1}, hint: L('target a mob: it is removed, this does not count as an attack', 'einen Bandengegner markieren: er wird entfernt, das zählt nicht als Angriff')} : null);
  P('Schredderwaffen', {
    attackerReactions: (args) => (A.isHunter(args.actor) ? shred(args) : null),
    allyReactions: shred,
    async react({actor, targets, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && !m.statuses?.has('dead'));
      if (!mob) {
        notes.push(L('No mob targeted: remove one by hand.', 'Kein Bandengegner markiert: einen von Hand entfernen.'));
        return;
      }
      if (await api.defeatMob(mob, {source: 'Schredderwaffen', attackerActor: actor})) notes.push(`${label(mob)} ${L('is removed.', 'wird entfernt.')}`);
    }
  });

  P('Praktische Helfer', {
    options: ({actor, mode, skillName}) => (mode === 'skill' && !WEAPONS.includes(skillName) && skillName !== 'Ausweichen' && res(actor, 'kp') > 0
      ? {id: 'Praktischer Helfer', label: L('Practical helper', 'Praktischer Helfer'), cost: {kp: 1}, max: 1, hint: L('you built a helper for this skill: +2', 'du hast einen Helfer für diese Fertigkeit gebaut: +2')} : null),
    rollBonus: ({chosen}) => (chosen?.['Praktischer Helfer'] ? 2 : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Sorbonniker                                                         */
  /* ------------------------------------------------------------------ */

  P('Plündern und lernen', {
    async combatEnd({actor, combat, notes}) {
      if (!A.isHunter(actor)) return;
      let kp = 0;
      for (const c of combat?.combatants ?? []) if (isLeader(c.actor)) kp += level(c.actor) * (construct(c.actor) ? 3 : 1);
      if (kp > 0) await gainKp(actor, kp, notes, 'Plündern und lernen');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gliedmaßenkünstler                                                  */
  /* ------------------------------------------------------------------ */

  P('Organisches Mechanikum', {
    async combatStart({actor, notes}) {
      const built = APPARATUS.reduce((sum, item) => sum + Math.min(2, api.countItem(actor, item)), 0);
      const gained = built > 0 ? await api.addBuffer(actor, built) : 0;
      if (gained > 0) notes.push(`${label(actor)} – ${name('Organisches Mechanikum')}: +${gained} ${L('buffer LP', 'Puffer-Lep')} (${built} ${L('apparatus', 'Apparate')})`);
    }
  });

  P('Adrenalindrüse', {
    async combatStart({actor, notes}) {
      const rolled = await api.bloodDice(1);
      const gained = await api.gainResource(actor, 'rage', rolled || 3);
      let text = `${label(actor)} – ${name('Adrenalindrüse')}: +${gained} ${resource('rage')}`;
      if (!rolled) {
        const taken = Math.min(2, ap(actor));
        if (taken > 0) await actor.update({'system.encounter.ap.remaining': ap(actor) - taken});
        text += L(` (blank face: 2 AP less in the first round${taken < 2 ? ' – take them off by hand' : ''})`, ` (leere Seite: 2 Ap weniger in der ersten Runde${taken < 2 ? ' – von Hand abziehen' : ''})`);
      }
      notes.push(text);
    }
  });

  P('Schnelligkeitsschub', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Schnelligkeitsschub')
      ? {costPer: {kp: 1}, input: {min: 1, max: Math.min(3, res(actor, 'kp'))}, hint: L('at the start of a round: initiative +2 per CP until the round ends', 'zu Beginn einer Runde: Ini +2 pro Kp bis zum Ende der Runde')} : null),
    async act({actor, value, notes}) {
      await api.once(actor, 'Schnelligkeitsschub', 'round');
      notes.push(`${label(actor)}: ${L('initiative', 'Ini')} +${num(value) * 2} ${L('for this round – set it in the tracker.', 'für diese Runde – im Tracker eintragen.')}`);
    }
  });

  P('Waffenimplantat', {
    options: ({actor, mode}) => (mode === 'attack' && res(actor, 'kp') > 0 ? [
      {id: 'Waffenimplantat: Schaden', label: L('Weapon implant: damage', 'Waffenimplantat: Schaden'), cost: {kp: 1}, max: 1,
        hint: L('the implanted weapon only: base damage + its AP cost', 'nur mit der implantierten Waffe: Grundschaden + ihr Ap-Wert')},
      {id: 'Waffenimplantat: Malus', label: L('Weapon implant: no penalty', 'Waffenimplantat: kein Malus'), cost: {kp: 1}, max: 1,
        hint: L('the implanted weapon only: your penalty levels do not count – take the penalty dice out of this roll', 'nur mit der implantierten Waffe: deine Malusstufen zählen nicht – nimm die Maluswürfel aus diesem Wurf')}
    ] : null),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Waffenimplantat: Schaden')) return;
      const bonus = Math.max(1, num(ctx.apCost));
      opts.bonusDamage += bonus;
      notes.push(`${name('Waffenimplantat')}: +${bonus} ${L('base damage', 'Grundschaden')}`);
    }
  });

  P('Elixiereinspritzer', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Elixiereinspritzer', 'combat')
      ? {cost: {kp: 1}, hint: L('with an elixir you drink yourself: no MH box is crossed off; once per fight', 'zu einem Elixier, das du selbst trinkst: kein MH-Kästchen wird durchgestrichen; einmal pro Kampf')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Elixiereinspritzer', 'combat');
      await api.boxes?.spare?.(actor);
      notes.push(L('Your next elixir costs no MH box.', 'Dein nächstes Elixier kostet kein MH-Kästchen.'));
    }
  });

  P('Giftneutralisator', {
    actions: ({actor}) => {
      const inner = num(A.influenceLevels(actor).innerDamage);
      return inner > 0 && res(actor, 'kp') > 0
        ? {costPer: {kp: 1}, input: {min: 1, max: Math.min(3, inner, res(actor, 'kp'))}, hint: L('one level of inner damage less per CP; no free reduction test at this Ini 0', 'eine innere Schadensstufe weniger pro Kp; keine freie Reduzierungsprobe in dieser Ini-0-Phase')} : null;
    },
    async act({actor, value, notes}) {
      const to = await api.addInfluence(actor, 'innerDamage', -num(value));
      notes.push(`${label(actor)}: ${influence('innerDamage')} ${to}. ${L('No free reduction test at this Ini 0.', 'Keine freie Reduzierungsprobe in dieser Ini-0-Phase.')}`);
    }
  });

  // prostheses: items "Armprothese" and "Beinprothese"; the Kp maximum follows them
  const limb = (item, bonus) => P(item, {
    rollBonus: ({actor, mode, skillName}) => {
      const n = A.prostheses(actor, item);
      return n > 0 && bonus({mode, skillName}) ? n : 0;
    },
    // the sheet does not go below -11 life points, so the deeper floor of a prosthesis is kept by hand
    postDamage({side, actor, result, notes, first}) {
      if (side !== 'target' || !A.isHunter(actor) || result.target?.status !== 'critical' || !first('Prothesen')) return;
      const floor = 11 + 2 * A.prostheses(actor);
      notes.push(`${label(actor)}: ${L(`with ${A.prostheses(actor)} prostheses out of the fight only at −${floor} LP – the sheet stops at −11, count the rest by hand.`, `mit ${A.prostheses(actor)} Prothesen erst bei −${floor} Lep kampfunfähig – der Bogen endet bei −11, den Rest von Hand zählen.`)}`);
    }
  });
  limb('Armprothese', ({mode, skillName}) => mode === 'parry' || (mode === 'skill' && ['Muskelspiel', 'Unempfindlichkeit'].includes(skillName)));
  limb('Beinprothese', ({mode, skillName}) => mode === 'dodge' || (mode === 'skill' && ['Akrobatik', 'Ausweichen', 'Unempfindlichkeit'].includes(skillName)));

  /* ------------------------------------------------------------------ */
  /*  Äthermystiker                                                       */
  /* ------------------------------------------------------------------ */

  P('Äthertunnelgenerator', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Äthertunnelgenerator')
      ? {cost: {ap: 1, kp: 1}, hint: L('you or the targeted hunter are free of all bonds; once per round', 'du oder der markierte Jäger seid aus allen Bindungen gelöst; einmal pro Runde')} : null),
    async act({actor, targets, notes}) {
      await api.once(actor, 'Äthertunnelgenerator', 'round');
      const who = (targets ?? []).find((a) => A.isHunter(a)) ?? actor;
      notes.push(`${label(who)} ${L('is free of all bonds.', 'ist aus allen Bindungen gelöst.')}`);
    }
  });

  P('Ätherstoßgenerator', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0
      ? {cost: {ap: 1, kp: 1}, needs: 'mob', hint: L('a mob loses all bonds and drops to half its starting LP', 'ein Bandengegner verliert alle Bindungen und fällt auf die Hälfte seiner Start-Lep')} : null),
    async act({actor, targets, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && !m.statuses?.has('dead'));
      if (!mob) return;
      const half = Math.ceil(A.npcMaxLep(mob) / 2);
      const now = A.npcMaxLep(mob) - num(mob.system?.health?.wound);
      if (now > half) await api.damage(mob, now - half, {type: 'pain', source: actor});
      notes.push(`${label(mob)}: ${L('free of all bonds', 'aus allen Bindungen gelöst')}, ${L('LP', 'Lep')} ${now} → ${Math.min(now, half)}`);
    }
  });

  const etherDamage = ({actor, ctx, result, attackerActor, targetActor}) => (A.isHunter(attackerActor) && isNpc(targetActor) && ctx.kind === 'attack'
    && result.hit && num(result.damage?.armorUsed) > 0 && res(actor, 'kp') > 0 && ap(actor) > 0
    ? {id: 'Ätherschadengenerator', label: 'Ätherschadengenerator', cost: {ap: 1, kp: 1}, hint: L('the damage becomes pain damage: armour does not count', 'der Schaden wird zu Schmerzschaden: der Pw zählt nicht')} : null);
  P('Ätherschadengenerator', {
    attackerReactions: (args) => (A.isHunter(args.actor) ? etherDamage(args) : null),
    allyReactions: etherDamage,
    async react({reresolve}) {
      await reresolve({mods: {ignoreArmor: true}, spent: ['Ätherschadengenerator'], note: `${name('Ätherschadengenerator')}: ${L('pain damage, armour ignored', 'Schmerzschaden, Pw ignoriert')}`});
    }
  });

  P('Ätherstörer', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') >= 3
      ? {cost: {ap: 1, kp: 3}, needs: 'npc', hint: L('an enemy summons mobs for 2 Hex or more: it gets them as if it had paid 1 Hex less, and keeps that Hex', 'ein Gegner beschwört Bandengegner für mindestens 2 Hex: er erhält sie, als hätte er 1 Hex weniger bezahlt, und behält diesen Hex')} : null),
    async act({targets, notes}) {
      const leader = (targets ?? []).find(isLeader);
      if (leader) await api.gainHex(leader, 1);
      notes.push(`${leader ? `${label(leader)}: +1 Hex. ` : ''}${L('Place the mobs of the next cheaper step of the summoning.', 'Stelle die Bandengegner der nächstkleineren Stufe der Beschwörung auf.')}`);
    }
  });

  P('Ätherfeldgenerator', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && isNpc(attackerActor) && lost(summary) > 0 && res(actor, 'kp') > 0 && ap(actor) > 0
      && !api.isUsed(actor, 'Ätherfeldgenerator')
      ? {id: 'Ätherfeldgenerator', label: 'Ätherfeldgenerator', cost: {ap: 1, kp: 1}, hint: L('the attacker loses twice what you lost, whatever its armour; once per round', 'der Angreifer verliert das Doppelte deines Verlusts, unabhängig vom Pw; einmal pro Runde')} : null),
    async react({actor, attackerActor, summary, notes}) {
      if (!attackerActor) return;
      await api.once(actor, 'Ätherfeldgenerator', 'round');
      const amount = lost(summary) * 2;
      await api.damage(attackerActor, amount, {type: 'pain', source: actor});
      notes.push(`${label(attackerActor)}: −${amount} ${L('LP', 'Lep')}`);
    }
  });

  P('Seelenkraftentzieher', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Seelenkraftentzieher')
      ? {cost: {ap: 1, kp: 1}, roll: 'Geistesstärke', needs: 'npc', hint: L('per success the enemy loses 1 LP and you gain 1 (a leader\'s level is taken off first); counts as magical healing and as an attack; once per round', 'pro Erfolg verliert der Gegner 1 Lep und du gewinnst 1 (bei Anführern vorher die As abziehen); zählt als magische Heilung und als Angriff; einmal pro Runde')} : null),
    async act({actor, targets, successes, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      await api.once(actor, 'Seelenkraftentzieher', 'round');
      const n = Math.max(0, num(successes) - (isLeader(foe) ? level(foe) : 0));
      if (n < 1) {
        notes.push(L('Not enough successes.', 'Nicht genug Erfolge.'));
        return;
      }
      await api.damage(foe, n, {type: 'pain', source: actor});
      // the stolen life is magical healing: without a free MH box it finds no hold
      const why = api.boxes.magicBlocked(actor);
      const healed = why ? 0 : await api.heal(actor, n);
      notes.push(`${label(foe)}: −${n} ${L('LP', 'Lep')}. ${why || `${label(actor)}: +${healed} ${L('LP', 'Lep')}${healed > 0 ? ` ${await api.boxes.note(actor)}` : ''}`}`);
    }
  });

  P('Seelenfressen', {
    async enemyFallen({actor, targetActor, notes}) {
      if (!A.isHunter(actor) || !isLeader(targetActor)) return;
      const as = level(targetActor);
      const kp = await gainKp(actor, as);
      const healed = await api.heal(actor, as * 2);
      notes.push(`${label(actor)} – ${name('Seelenfressen')}: +${kp} ${resource('kp')}, +${healed} ${L('LP (no EH or MH box)', 'Lep (kein EH- oder MH-Kästchen)')}`);
    }
  });

  P('Ätherverbindung', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') >= 2
      ? {cost: {ap: 2, kp: 2}, needs: 'hunter', hint: L('until the fight ends you and the targeted hunter use each other\'s Quintessence, Coups and Ideas', 'bis zum Ende des Kampfes nutzt ihr beide Quintessenz, Coups und Ideen des jeweils anderen')} : null),
    async act({actor, targets, notes}) {
      const other = (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      if (!other) return;
      for (const h of api.combatants().hunters) if (E.hasEffect(h, '§Ätherverbindung')) await E.removeEffect(h, '§Ätherverbindung');
      await E.addEffect(actor, '§Ätherverbindung', {with: other.uuid});
      await E.addEffect(other, '§Ätherverbindung', {with: actor.uuid});
      notes.push(`${label(actor)} ⇄ ${label(other)}: ${L('each may pay with the other\'s Quintessence, Coups and Ideas – change the numbers on the other sheet by hand. It ends at will or with a new link.', 'jeder darf mit Quintessenz, Coups und Ideen des anderen bezahlen – die Zahlen auf dem anderen Bogen von Hand ändern. Sie endet nach Belieben oder mit einer neuen Verbindung.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Apparitor                                                           */
  /* ------------------------------------------------------------------ */

  const maceAttack = ({mode, skillName}) => mode === 'attack' && skillName === 'Schlagwaffen';

  P('Seelenlicht-Schlagwaffe', {
    options: (args) => (maceAttack(args) && ap(args.actor) > 0
      ? {id: 'Seelenlicht-Schlagwaffe', label: 'Seelenlicht-Schlagwaffe', cost: {ap: 1}, max: 1, hint: L('3 AP instead of 2: +2 on the attack, 2 CP afterwards', '3 statt 2 Ap: +2 auf den Angriff, danach 2 Kp')} : null),
    rollBonus: ({chosen}) => (chosen?.['Seelenlicht-Schlagwaffe'] ? 2 : 0),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, 'Seelenlicht-Schlagwaffe')) return;
      const got = await gainKp(actor, 2);
      ctx.notes.push(`${name('Seelenlicht-Schlagwaffe')}: +${got} ${resource('kp')}`);
    }
  });

  P('Unterdrücker-Schlagwaffe', {
    options: (args) => (maceAttack(args) && res(args.actor, 'kp') > 0 && (!args.target || num(A.influenceLevels(args.target).penaltyLevel) > 0)
      ? {id: 'Unterdrücker-Schlagwaffe', label: 'Unterdrücker-Schlagwaffe', cost: {kp: 1}, max: 1, hint: L('the enemy has at least one penalty level: +2', 'der Gegner hat mindestens eine Malusstufe: +2')} : null),
    rollBonus: ({chosen}) => (chosen?.['Unterdrücker-Schlagwaffe'] ? 2 : 0)
  });

  const elemental = (key) => `Elementar-Schlagwaffe: ${ELEMENTS[key].de}`;
  P('Elementar-Schlagwaffe', {
    options: (args) => (maceAttack(args) && res(args.actor, 'kp') > 0 ? ['feuer', 'kälte', 'blitz'].map((key) => ({
      id: elemental(key), label: L(`Elemental mace: ${ELEMENTS[key].en}`, elemental(key)), cost: {kp: 1}, max: 1,
      hint: L('+3 base damage against an enemy vulnerable to it; pick one', '+3 Grundschaden gegen einen dafür anfälligen Gegner; nur eines wählen')
    })) : null),
    preDamage({side, ctx, targetActor, opts, notes}) {
      if (side !== 'attacker') return;
      const key = ['feuer', 'kälte', 'blitz'].find((k) => picked(ctx, elemental(k)));
      if (!key) return;
      const hits = G.vulnerable(targetActor, ELEMENTS[key].re);
      if (hits) opts.bonusDamage += 3;
      notes.push(`${name('Elementar-Schlagwaffe')} (${L(ELEMENTS[key].en, ELEMENTS[key].de)}): ${hits ? `+3 ${L('base damage', 'Grundschaden')}` : L('no vulnerability, no effect', 'keine Anfälligkeit, keine Wirkung')}`);
    }
  });

  P('Kraftspeicher-Koller', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.damageType === 'pain' && lost(summary) > 0 && res(actor, 'kp') > 0 && armorOf(actor) > 0
      ? {id: 'Kraftspeicher-Koller', label: 'Kraftspeicher-Koller', cost: {kp: 1}, hint: L('the pain damage becomes ordinary damage: your armour counts', 'der Schmerzschaden wird zu gewöhnlichem Schaden: dein Pw zählt')} : null),
    async react({reresolve}) {
      await reresolve({mods: {painToNormal: true}, spent: ['Kraftspeicher-Koller'], note: `${name('Kraftspeicher-Koller')}: ${L('ordinary damage, armour counts', 'gewöhnlicher Schaden, Pw zählt')}`});
    }
  });

  P('Seelenlichtparade', {
    options: ({actor, mode}) => (mode === 'parry' && res(actor, 'kp') > 0
      ? {id: 'Seelenlichtparade', label: 'Seelenlichtparade', cost: {kp: 1}, max: 1, hint: L('this parry also works against a ranged attack; with 5 successes the CP comes back', 'diese Parade gelingt auch gegen einen Fernkampfangriff; bei 5 Erfolgen kommt der Kp zurück')} : null),
    postRoll({ctx, actor, chosen}) {
      if (!chosen?.Seelenlichtparade || num(ctx.successes) < 5) return;
      api.gainResource(actor, 'kp', 1);
      ctx.notes.push(`${name('Seelenlichtparade')}: +1 ${resource('kp')}`);
    }
  });

  P('Seelenlichtwerfer', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && skillName === 'Wurfwaffen' && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Seelenlichtwerfer')
      ? {id: 'Seelenlichtwerfer', label: 'Seelenlichtwerfer', cost: {kp: 1}, max: 1, hint: L('pain damage, you need not stand free, a blood die of outer damage levels (at least 1) on a hit; once per round, not with alchemical projectiles', 'Schmerzschaden, du musst nicht frei stehen, Blutwürfel äußere Schadensstufen (mindestens 1) bei einem Treffer; einmal pro Runde, nicht mit alchemistischen Wurfgeschossen')} : null),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, 'Seelenlichtwerfer')) return;
      await api.once(actor, 'Seelenlichtwerfer', 'round');
      ctx.extra.soulThrow = Math.max(1, await api.bloodDice(1));
    },
    preDamage({side, ctx, attack}) {
      if (side !== 'attacker' || !num(ctx.extra?.soulThrow)) return;
      attack.damageType = 'pain';
      attack.effects.push({type: 'outerDamage', value: num(ctx.extra.soulThrow), per: 1, successBased: false, text: 'Seelenlichtwerfer'});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Seelenritter                                                        */
  /* ------------------------------------------------------------------ */

  const poleAttack = ({mode, skillName}) => mode === 'attack' && skillName === 'Stangenwaffen';

  P('Absorptionsnetz', {
    async postDamage({side, actor, attackerActor, result, notes, first}) {
      if (side !== 'target' || !A.isHunter(actor) || !isNpc(attackerActor) || !canKp(actor)) return;
      if (num(result.target?.lepLost) + num(result.target?.bufferLost) < 3 || !first('Absorptionsnetz')) return;
      await gainKp(actor, 1, notes, 'Absorptionsnetz');
    }
  });

  P('Aufgeladene Stangenwaffe', {
    options: (args) => (poleAttack(args) && res(args.actor, 'kp') >= 5 && !api.isUsed(args.actor, 'Aufgeladene Stangenwaffe')
      ? {id: 'Aufgeladene Stangenwaffe', label: 'Aufgeladene Stangenwaffe', cost: {kp: 5}, max: 1, hint: L('this attack costs 2 AP instead of 3; once per round', 'dieser Angriff kostet 2 statt 3 Ap; einmal pro Runde')} : null),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, 'Aufgeladene Stangenwaffe')) return;
      await api.once(actor, 'Aufgeladene Stangenwaffe', 'round');
      await actor.update({'system.encounter.ap.remaining': ap(actor) + 1});
      ctx.notes.push(`${name('Aufgeladene Stangenwaffe')}: +1 AP`);
    }
  });

  P('Seelenlicht-Stangenwaffe', {
    options: (args) => (poleAttack(args) && res(args.actor, 'kp') > 0
      ? {id: 'Seelenlicht-Stangenwaffe', label: 'Seelenlicht-Stangenwaffe', cost: {kp: 1}, max: 1, hint: L('this attack ignores an ethereal body', 'dieser Angriff ignoriert Ätherischer Körper')} : null),
    preDamage({side, ctx, target, targetActor, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.name !== 'Stangenwaffen') return;
      const ghost = isNpc(targetActor) ? A.npcProfile(targetActor).traits.find((tr) => tr.type === 'ethereal') : null;
      if (ghost && picked(ctx, 'Seelenlicht-Stangenwaffe')) {
        target.reduction = Math.max(0, num(target.reduction) - num(ghost.value));
        const solid = A.npcProfile(targetActor).traits.filter((tr) => tr.type === 'immunity').flatMap((tr) => tr.influences ?? []);
        target.immunities = (target.immunities ?? []).filter((type) => solid.includes(type));
        notes.push(`${name('Seelenlicht-Stangenwaffe')}: ${L('ethereal body ignored', 'Ätherischer Körper ignoriert')}`);
      }
      if (kind(targetActor, /geist|zauberwesen|konstrukt|ghost|spirit|construct/i)) {
        attack.effects.push({type: 'outerDamage', value: 1, per: 1, successBased: false, text: 'Seelenlicht-Stangenwaffe'});
      }
    }
  });

  P('Seelenritter-Koller', {
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(actor) || ctx.kind !== 'attack' || ctx.name !== 'Stangenwaffen' || !result.hit || !first('Seelenritter-Koller')) return;
      const gained = await api.addBuffer(actor, 2);
      if (gained > 0) notes.push(`${name('Seelenritter-Koller')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  P('Schutz und Wissen', {
    actions: ({actor}) => (num(actor.system?.power?.value) >= 5 ? [
      {id: 'kp', label: L('5 buffer LP for 2 CP', '5 Puffer-Lep für 2 Kp'), cost: {}},
      ...['blitz', 'licht', 'kälte'].map((key) => ({id: key, label: L(`5 buffer LP: ${ELEMENTS[key].en} damage`, `5 Puffer-Lep: ${ELEMENTS[key].de}schaden`), cost: {},
        hint: L('for you or the targeted hunter until Ini 0: weapon attacks do +3 base damage against enemies vulnerable to it', 'für dich oder den markierten Jäger bis Ini 0: Waffenangriffe richten +3 Grundschaden gegen dafür anfällige Gegner an')}))
    ] : null),
    async act({id, actor, targets, notes}) {
      const buffer = num(actor.system?.power?.value);
      if (buffer < 5) return;
      await actor.update({'system.power.value': buffer - 5});
      if (id === 'kp') {
        await gainKp(actor, 2, notes);
        return;
      }
      const who = (targets ?? []).find((a) => A.isHunter(a)) ?? actor;
      await E.addEffect(who, '§Elementarwaffe', {element: id});
      notes.push(`${label(who)}: ${L(`${ELEMENTS[id].en} damage until Ini 0`, `${ELEMENTS[id].de}schaden bis Ini 0`)}`);
    }
  });
  P('§Elementarwaffe', {
    preDamage({side, ctx, actor, targetActor, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !WEAPONS.includes(ctx.name)) return;
      const key = E.effectsOf(actor).find((e) => e.name === '§Elementarwaffe')?.element;
      if (!ELEMENTS[key] || !G.vulnerable(targetActor, ELEMENTS[key].re)) return;
      opts.bonusDamage += 3;
      notes.push(`${name('Schutz und Wissen')} (${L(ELEMENTS[key].en, ELEMENTS[key].de)}): +3 ${L('base damage', 'Grundschaden')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Elementarwaffe');
    }
  });

  P('Feindmagnet', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0
      ? {cost: {kp: 1}, hint: L('bind an enemy that cannot normally be bound (floating, flying, huge, mounted) until Ini 0; also with Leibgarde', 'einen Gegner binden, der sich sonst nicht binden lässt (schwebend, fliegend, riesig, beritten), bis Ini 0; auch mit Leibgarde')} : null),
    async act({actor, targets, notes}) {
      const foe = enemy(targets);
      if (foe) await api.bonds?.bind(foe, actor, {force: true});
      notes.push(`${foe ? label(foe) : L('The enemy', 'Der Gegner')} ${L('is bound to', 'ist an')} ${label(actor)}${L(' until Ini 0 and loses the trait that protects it from being bound for that time.', ' gebunden (bis Ini 0) und verliert so lange die Kraft, die ihn vor Bindung schützt.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Abgrundmechaniker                                                   */
  /* ------------------------------------------------------------------ */

  const abyss = (item, weapon, hint, {raven, star}) => P(item, {
    options: ({mode, skillName}) => (mode === 'attack' && skillName === weapon ? {id: item, label: item, cost: {}, max: 1, hint} : null),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, item)) return;
      const face = await api.hexxenDie();
      ctx.extra.abyss = {...(ctx.extra.abyss ?? {}), [item]: face};
      const shown = {raven: L('raven', 'Rabe'), blank: L('blank face', 'leere Seite'), esprit: L('esprit star', 'Espritstern')}[face];
      let text = `${name(item)} – ${L('HeXXen die', 'HeXXenwürfel')}: ${shown}`;
      if (face === 'esprit') text += `. ${await star.self(actor)}`;
      ctx.notes.push(text);
    },
    preDamage(args) {
      const face = args.ctx.extra?.abyss?.[item];
      if (args.side !== 'attacker' || !face || face === 'blank') return;
      (face === 'raven' ? raven : star.hit)(args);
    }
  });
  abyss('Abgrund-Schwert', 'Schwerter', L('roll a HeXXen die: raven +2 damage; esprit star +2 damage and 2 mind damage for you', 'einen HeXXenwürfel werfen: Rabe +2 Schaden; Espritstern +2 Schaden und 2 Geistschaden für dich'), {
    raven: ({opts}) => {
      opts.bonusDamage += 2;
    },
    star: {
      hit: ({opts}) => {
        opts.bonusDamage += 2;
      },
      self: async (actor) => {
        await api.damage(actor, 2, {type: 'mind'});
        return `${label(actor)}: 2 ${L('mind damage', 'Geistschaden')}`;
      }
    }
  });
  const whip = (levels) => ({attack}) => {
    attack.effects.push({type: 'outerDamage', value: levels, per: 1, successBased: false, text: 'Abgrund-Schlagwaffe'});
  };
  abyss('Abgrund-Schlagwaffe', 'Schlagwaffen', L('roll a HeXXen die: raven 1 level of outer damage; esprit star 2 levels for the enemy and for you', 'einen HeXXenwürfel werfen: Rabe 1 äußere Schadensstufe; Espritstern 2 Stufen für den Gegner und für dich'), {
    raven: whip(1),
    star: {
      hit: whip(2),
      self: async (actor) => `${label(actor)}: ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', 2)}`
    }
  });

  P('Abgrund-Kürass', {
    reactions: ({actor, ctx, summary, attackerActor}) => (A.isHunter(actor) && isNpc(attackerActor) && ctx.kind === 'attack' && ctx.ranged === false && lost(summary) > 0 ? [
      {id: 'Abgrund-Kürass: Puffer', label: L('Abgrund-Kürass: +1 buffer LP', 'Abgrund-Kürass: +1 Puffer-Lep'), cost: {}, hint: L('one of the two', 'eines von beiden')},
      ...(num(actor.system?.power?.value) > 0 ? [{id: 'Abgrund-Kürass: Entladung', label: L('Abgrund-Kürass: discharge', 'Abgrund-Kürass: Entladung'), cost: {},
        hint: L('give up all buffer LP: the attacker takes as much pain damage', 'alle Puffer-Lep opfern: der Angreifer erleidet ebenso viel Schmerzschaden')}] : [])
    ] : null),
    async react({id, actor, attackerActor, notes}) {
      if (id === 'Abgrund-Kürass: Puffer') {
        notes.push(`${label(actor)}: +${await api.addBuffer(actor, 1)} ${L('buffer LP', 'Puffer-Lep')}`);
        return;
      }
      const buffer = num(actor.system?.power?.value);
      if (buffer < 1 || !attackerActor) return;
      await actor.update({'system.power.value': 0});
      await api.damage(attackerActor, buffer, {type: 'pain', source: actor});
      notes.push(`${label(attackerActor)}: ${pain(buffer)}`);
    }
  });

  P('Abgrundwissen', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Abgrundwissen', 'combat') && num(actor.system?.vitiation?.value) > 0 && api.boxes.has(actor, 'mh')
      ? {cost: {ap: 1}, hint: L('cross off an MH box: CP equal to twice your corruption; once per fight', 'ein MH-Kästchen durchstreichen: Kp in Höhe deiner doppelten Verderbnis; einmal pro Kampf')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Abgrundwissen', 'combat');
      await gainKp(actor, num(actor.system?.vitiation?.value) * 2, notes);
      notes.push(await api.boxes.pay(actor, 'mh'));
    }
  });

  P('Explodierende Unikate', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'kp') > 0 && !api.isUsed(actor, 'Explodierende Unikate')
      ? {cost: {ap: 1, kp: 1}, hint: L('target the hunter who carries one of your Unikate (none: yourself) and the enemies bound to them: an elixir die of pain damage for the hunter, two for each mob, three for each leader; once per round', 'den Jäger markieren, der eines deiner Unikate trägt (keiner: du selbst), und die an ihn gebundenen Gegner: Elixierwürfel Schmerzschaden für den Jäger, zwei für jeden Bandengegner, drei für jeden Anführer; einmal pro Runde')} : null),
    async act({actor, targets, notes}) {
      await api.once(actor, 'Explodierende Unikate', 'round');
      const bearer = (targets ?? []).find((a) => A.isHunter(a)) ?? actor;
      const own = await api.elixirDice(1);
      await api.damage(bearer, own, {type: 'pain'});
      notes.push(`${label(bearer)}: ${pain(own)}`);
      for (const foe of (targets ?? []).filter((a) => isNpc(a) && !a.statuses?.has('dead'))) {
        const rolled = await api.elixirDice(isLeader(foe) ? 3 : 2);
        await api.damage(foe, rolled, {type: 'pain', source: actor});
        notes.push(`${label(foe)}: ${pain(rolled)}`);
      }
      notes.push(L('The Unikat is out of action until the fight ends and counts as used (1 CP of upkeep afterwards).', 'Das Unikat wirkt bis zum Ende des Kampfes nicht mehr und gilt als eingesetzt (danach 1 Kp Wartung).'));
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Äthermeister                                                        */
  /* ------------------------------------------------------------------ */

  const reserve = (actor) => E.effectValue(actor, '§Wissensvorrat');
  const setReserve = (actor, n) => (n > 0 ? E.addEffect(actor, '§Wissensvorrat', {value: n, keep: true}) : E.removeEffect(actor, '§Wissensvorrat'));
  P('Wissensvorrat', {
    actions: ({actor, combat}) => {
      const kept = reserve(actor);
      if (fight(combat)) {
        return kept > 0 ? {id: 'back', label: L('take from the reserve', 'aus dem Zusatzvorrat holen'), cost: {ap: 1}, input: {min: 1, max: Math.min(3, kept)},
          hint: L(`${kept} CP in the reserve`, `${kept} Kp im Zusatzvorrat`)} : null;
      }
      const room = Math.min(10 - kept, res(actor, 'kp'));
      return room > 0 ? {id: 'store', label: L('put into the reserve', 'in den Zusatzvorrat legen'), costPer: {kp: 1}, input: {min: 1, max: room},
        hint: L(`${kept} of 10 CP in the reserve; they only come back in a fight`, `${kept} von 10 Kp im Zusatzvorrat; zurück kommen sie nur im Kampf`)} : null;
    },
    async act({id, actor, value, notes}) {
      const kept = reserve(actor);
      if (id === 'store') {
        await setReserve(actor, Math.min(10, kept + num(value)));
      } else {
        const got = await api.gainResource(actor, 'kp', Math.min(num(value), kept, 3));
        await setReserve(actor, kept - got);
        notes.push(`+${got} ${resource('kp')}`);
      }
      notes.push(`${L('Reserve', 'Zusatzvorrat')}: ${reserve(actor)} ${resource('kp')}`);
    }
  });

  P('Technische Erleuchtung', {
    actions: ({actor, combat}) => (!fight(combat) && res(actor, 'kp') > 0 ? ['coups', 'ideen'].map((key) => ({
      id: key, label: `${resource('kp')} → ${resource(key)}`, costPer: {kp: 1}, input: {min: 1, max: Math.min(3, res(actor, 'kp'))},
      hint: L('with a leisure action: up to 3 CP in all, also above the maximum (never more than 3 above it)', 'zu einer Freizeitaktion: insgesamt bis zu 3 Kp, auch über das Maximum hinaus (nie mehr als 3 darüber)')
    })) : null),
    async act({id, actor, value, notes}) {
      if (!['coups', 'ideen'].includes(id)) return;
      const max = (id === 'coups' ? num(actor.maxCoupsTotal) : num(actor.maxIdeasTotal)) || 5;
      const gain = Math.max(0, Math.min(num(value), max + 3 - res(actor, id)));
      if (gain > 0) await api.gainResource(actor, id, gain, {overMax: true});
      if (gain < num(value)) await api.changeResource(actor, 'kp', num(value) - gain);
      notes.push(`+${gain} ${resource(id)}${gain < num(value) ? L(' (limit reached, the other CP are back)', ' (Grenze erreicht, die übrigen Kp sind zurück)') : ''}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Machinae                                                            */
  /* ------------------------------------------------------------------ */

  P('Blitzfänger', {
    actions: ({combat}) => (fight(combat) ? {cost: {ap: 2}, hint: L('standing free: call down a bolt – an elixir die decides where it strikes', 'frei stehend: einen Blitz erzeugen – ein Elixierwürfel bestimmt, wo er einschlägt')} : null),
    async act({actor, notes}) {
      const {hunters, leaders, mobs} = api.combatants();
      const rolled = await api.elixirDice(1);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}`);
      const byLevel = [...leaders].sort((a, b) => level(a) - level(b));
      if (rolled === 1 || rolled === 2) {
        const foe = rolled === 1 ? byLevel[0] : byLevel[byLevel.length - 1];
        if (!foe) {
          notes.push(L('No leader in the fight: the bolt strikes the ground.', 'Kein Anführer im Kampf: der Blitz schlägt in den Boden ein.'));
          return;
        }
        const amount = (await api.elixirDice(1)) * 5;
        await api.damage(foe, amount, {type: 'pain', source: actor});
        notes.push(`${label(foe)}: ${pain(amount)}`);
      } else if (rolled === 3) {
        notes.push(L('The bolt strikes nearby and does nothing.', 'Der Blitz schlägt in der Umgebung ein und bewirkt nichts.'));
      } else if (rolled === 4) {
        const top = [...mobs].sort((a, b) => level(b) - level(a))[0];
        if (!top) {
          notes.push(L('No mobs in the fight: the bolt strikes the ground.', 'Keine Bandengegner im Kampf: der Blitz schlägt in den Boden ein.'));
          return;
        }
        const down = [];
        for (const mob of mobs.filter((m) => m.name === top.name)) if (await api.defeatMob(mob, {source: 'Blitzfänger', attackerActor: actor})) down.push(label(mob));
        notes.push(`${L('Defeated', 'Besiegt')}: ${down.join(', ') || '–'}`);
      } else {
        const victim = hunters[Math.floor(Math.random() * hunters.length)];
        if (!victim) return;
        const amount = (await api.bloodDice(1)) * 5;
        if (amount > 0) await api.damage(victim, amount, {type: 'pain'});
        notes.push(`${label(victim)}: ${pain(amount)}`);
      }
    }
  });

  G.elixir('Seelenschnaps', L('an elixir die of Quintessence, but −1 on every test per point of Quintessence until it is used up', 'Elixierwürfel Quintessenz, aber −1 auf alle Proben pro Punkt Quintessenz, bis sie verbraucht ist'), async (who, rolled, notes) => {
    const gained = await api.gainResource(who, 'quintessenz', rolled);
    await E.addEffect(who, '§Seelenrausch', {keep: true});
    notes.push(`${label(who)}: +${gained} ${resource('quintessenz')} – ${L('−1 on every test per point of Quintessence until it is at 0', '−1 auf alle Proben pro Punkt Quintessenz, bis sie auf 0 steht')}`);
  });
  const sober = async ({actor}) => {
    if (res(actor, 'quintessenz') < 1) await E.removeEffect(actor, '§Seelenrausch');
  };
  P('§Seelenrausch', {
    rollBonus: ({actor}) => -res(actor, 'quintessenz'),
    ini0: sober, roundStart: sober, combatStart: sober, combatEnd: sober
  });
  P('Geisterdestille', {
    actions: ({combat}) => (!fight(combat) ? {cost: {fza: 1}, roll: 'Praktisches Wissen', hint: L('one leisure action: one Seelenschnaps per success', 'eine Freizeitaktion: ein Seelenschnaps pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      const n = Math.max(0, num(successes));
      if (n > 0) {
        const have = [...(actor.items ?? [])].find((i) => i.name === 'Seelenschnaps');
        if (have) await have.update({'system.quantity': num(have.system?.quantity) + n});
        else await Item.create({name: 'Seelenschnaps', type: 'elixir', system: {quantity: n}}, {parent: actor});
      }
      notes.push(`${label(actor)}: +${n} × ${name('Seelenschnaps')}`);
    }
  });

  P('Seelenlichtlampe', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Recherche', 'Aufmerksamkeit'].includes(skillName)
      ? {id: 'Seelenlichtlampe', label: 'Seelenlichtlampe', cost: {}, max: 1, hint: L('the lamp is lit: +2 (also for every other hunter in its light)', 'die Lampe brennt: +2 (auch für jeden anderen Jäger in ihrem Licht)')} : null),
    rollBonus: ({chosen}) => (chosen?.Seelenlichtlampe ? 2 : 0)
  });

  P('Seelenlichtfänger', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'on', label: L('switch on', 'einschalten'), cost: {ap: 1}, hint: L('every device that costs CP costs 1 CP more; sorbonnic weapons and constructs act at −1, one more each round', 'jedes Gerät, das Kp kostet, kostet 1 Kp mehr; sorbonnische Waffen und Konstrukte handeln mit −1, jede Runde um 1 mehr')},
      {id: 'off', label: L('switch off', 'ausschalten'), cost: {ap: 1}, hint: L('the limits end at the next Ini 0', 'die Einschränkungen enden in der nächsten Ini-0-Phase')}
    ] : null),
    async act({id, notes}) {
      // the same environment effect as in Geheimnisse der Sorbonnik: CP costs are raised automatically
      if (id === 'on') await E.addCombatEffect({name: '§Seelenlichtfänger', value: 0, progress: 0});
      else await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Seelenlichtfänger' ? {...e, ending: true} : e)));
      notes.push(id === 'on'
        ? L('Environment effect Seelenlichtfänger: CP costs +1; sorbonnic weapons and constructs −1, growing by 1 from each Ini 0 on.', 'Umgebungseffekt Seelenlichtfänger: Kp-Kosten +1; sorbonnische Waffen und Konstrukte −1, ab jeder Ini 0 um 1 mehr.')
        : L('The Seelenlichtfänger is off: its limits end at the next Ini 0.', 'Der Seelenlichtfänger ist aus: seine Einschränkungen enden in der nächsten Ini-0-Phase.'));
    }
  });

  P('Seelentrichter', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'malus', label: L('penalty level first', 'zuerst Malusstufe'), cost: {ap: 2}, roll: 'Redekunst', needs: 'npc', hint: L('per success in turn a penalty level and a level of inner damage; no direct damage', 'pro Erfolg abwechselnd eine Malusstufe und eine innere Schadensstufe; kein direkter Schaden')},
      {id: 'inner', label: L('inner damage first', 'zuerst innere Schadensstufe'), cost: {ap: 2}, roll: 'Redekunst', needs: 'npc'}
    ] : null),
    async act({id, targets, successes, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      const n = Math.max(0, num(successes));
      const order = id === 'inner' ? ['innerDamage', 'penaltyLevel'] : ['penaltyLevel', 'innerDamage'];
      const parts = [];
      for (const [i, type] of order.entries()) {
        const levels = i === 0 ? Math.ceil(n / 2) : Math.floor(n / 2);
        if (levels > 0) parts.push(`${influence(type)} ${await api.addInfluence(foe, type, levels)}`);
      }
      notes.push(`${label(foe)}: ${parts.join(', ') || L('no effect', 'keine Wirkung')}`);
    }
  });

  P('Abwehrvorrichtung', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Abwehrvorrichtung')
      ? {cost: {}, needs: 'npc', hint: L('acts by itself at Ini 1: an elixir die – that many of the targeted enemies take that much pain damage', 'handelt von selbst in Ini 1: ein Elixierwürfel – so viele der markierten Gegner erleiden so viel Schmerzschaden')} : null),
    async act({actor, targets, notes}) {
      await api.once(actor, 'Abwehrvorrichtung', 'round');
      const rolled = await api.elixirDice(1);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}`);
      for (const foe of (targets ?? []).filter((a) => isNpc(a) && !a.statuses?.has('dead')).slice(0, rolled)) {
        await api.damage(foe, rolled, {type: 'pain', source: actor});
        notes.push(`${label(foe)}: ${pain(rolled)}`);
      }
    }
  });

  P('Adaptive Barrikaden', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Adaptive Barrikaden', 'combat')
      ? {cost: {ap: 3}, hint: L('everyone loses their bonds, every hunter gains an elixir die of buffer LP; once per fight', 'alle verlieren ihre Bindungen, jeder Jäger erhält Elixierwürfel Puffer-Lep; einmal pro Kampf')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Adaptive Barrikaden', 'combat');
      notes.push(L('All bonds are broken.', 'Alle Bindungen sind gelöst.'));
      for (const hunter of api.combatants().hunters) notes.push(`${label(hunter)}: +${await api.addBuffer(hunter, await api.elixirDice(1))} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  /** a built-in weapon fired from the action panel: the roll is the attack */
  const shot = (item, {cost, roll, base, ranged, hint, outer = null, oncePerRound = false}) => P(item, {
    actions: ({actor, combat}) => (fight(combat) && !(oncePerRound && api.isUsed(actor, item)) ? {cost, roll, needs: 'npc', hint} : null),
    async act({actor, targets, successes}) {
      const foe = enemy(targets);
      if (!foe) return;
      if (oncePerRound) await api.once(actor, item, 'round');
      const effects = [];
      if (outer) effects.push({type: 'outerDamage', value: await outer(foe), per: 1, successBased: false, text: item});
      await api.resolve(null, {kind: 'attack', name: item, successes, baseDamage: base, damageType: 'normal', ranged, effects: effects.filter((e) => e.value > 0),
        attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: []}, actor, foe, {defense: 0});
    }
  });
  const flame = (foe) => (G.vulnerable(foe, ELEMENTS.feuer.re) ? api.elixirDice(1) : api.bloodDice(1));
  shot('Seelenlicht-Geschütz „Inferno“', {cost: {ap: 3}, roll: 'Handwerken', base: 10, ranged: true, outer: () => api.elixirDice(1),
    hint: L('against an enemy standing free: base damage 10 and an elixir die of outer damage levels', 'gegen einen frei stehenden Gegner: Grundschaden 10 und Elixierwürfel äußere Schadensstufen')});
  shot('Ross-Feueratem', {cost: {ap: 2}, roll: 'Handwerken', base: 5, ranged: false, outer: flame,
    hint: L('base damage 5, a blood die of outer damage levels (an elixir die if vulnerable to fire); counts against the three attacks per round', 'Grundschaden 5, Blutwürfel äußere Schadensstufen (Elixierwürfel bei Anfälligkeit gegen Feuer); zählt gegen die drei Angriffe pro Runde')});
  shot('Ross-Klinge', {cost: {ap: 1}, roll: [...MELEE, 'Handwerken'], base: 3, ranged: false, oncePerRound: true,
    hint: L('once in your initiative phase: base damage 3', 'einmal in deiner Ini-Phase: Grundschaden 3')});

  P('Eingelassener Sitz', {
    async combatStart({actor, notes}) {
      const gained = await api.addBuffer(actor, 5);
      if (gained > 0) notes.push(`${label(actor)} – ${name('Eingelassener Sitz')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  P('Selbstschusspistole', {
    actions: ({actor, combat}) => (fight(combat) ? (E.hasEffect(actor, '§Selbstschusspistole leer')
      ? {id: 'load', label: L('reload', 'nachladen'), cost: {ap: 3}}
      : {id: 'fire', label: L('fire', 'abfeuern'), cost: {}, needs: 'npc', hint: L('8 dice, base damage 3; then it has to be reloaded (3 AP, or after the fight)', '8 Würfel, Grundschaden 3; danach muss sie nachgeladen werden (3 Ap oder nach dem Kampf)')}) : null),
    async act({id, actor, targets}) {
      if (id === 'load') {
        await E.removeEffect(actor, '§Selbstschusspistole leer');
        return;
      }
      const foe = enemy(targets);
      if (!foe) return;
      await E.addEffect(actor, '§Selbstschusspistole leer', {});
      const {successes} = await api.hexxenPool(8);
      await api.resolve(null, {kind: 'attack', name: 'Selbstschusspistole', successes, baseDamage: 3, damageType: 'normal', ranged: true, effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: true, extra: {}, notes: [`${L('8 dice', '8 Würfel')}: ${successes} ${L('successes', 'Erfolge')}`]}, actor, foe, {defense: 0});
    }
  });

  P('Schutzfunktion', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Schutzfunktion', 'combat')
      ? {cost: {ap: 1}, hint: L('the chest shields you: 5 buffer LP; once per fight', 'die Truhe schirmt dich ab: 5 Puffer-Lep; einmal pro Kampf')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Schutzfunktion', 'combat');
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, 5)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
}
