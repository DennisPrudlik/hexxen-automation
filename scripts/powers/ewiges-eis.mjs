/**
 * Jäger des Ewigen Eises (second edition): the role Albenblütiger, the professions Runenmeister, Berserker, Skalde,
 * Einherjar, Schildmaid, Völva and Eisforscher, the Frederiksgardist, and the book's gear (runes, Eispickel, Met,
 * Fellharnisch, Schärpe der Frederiksgarde).
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * What the pack expects on the sheet:
 * - Runes are items named like the rune: "Arkane Rune", "Berserker-Rune", "Skalden-Rune", "Blitzrune", "Dolch-Rune",
 *   "Hammer-Rune", "Fenris-Rune", "Odins Rune", "Thors Rune", "Ymirs Rune", "Rabenrune". Whoever carries the item has
 *   the rune.
 * - "Met", "Eispickel", "Fellharnisch" and "Schärpe der Frederiksgarde" are items; Met has a quantity.
 * - Heroic deeds of the Skalde are the effect "§Heldentaten" (it stays between fights).
 *
 * Simplifications:
 * - EH and MH boxes are crossed off by hand; the cards say when.
 * - Rituelle Narben lowers the life points to the reduced maximum; the maximum itself is kept in mind by the table.
 * - Kraft aus Leid counts every loss of LP and buffer LP that reaches the sheet during a round.
 * - Initiative changes (Freyas Segen) are named on the card and set in the tracker.
 * - Glutlohe has one button for mobs bound to you and one for the others.
 * - The Sleipnir-Rune, Weissagung and Herzrunen are kept by the table.
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const RESOURCES = ['coups', 'ideen', 'segnungen', 'ambition', 'rage'];
const INFLUENCES = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const VOLVA = ['Heiliges Blut', 'Weissagung', 'Halbblut'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const lep = (actor) => num(actor?.system?.health?.value);
const buffer = (actor) => num(actor?.system?.power?.value);
const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);

/** hunters with the Völva's gifts get her Geisterbann instead of the Geisterspürer's */
export const isVolva = (api, actor) => VOLVA.some((p) => api.hasPower(actor, p));

export function registerEwigesEis(api) {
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
  const inFight = (combat, cost) => (fight(combat) ? cost : Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'ap')));
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const levels = (actor) => A.influenceLevels(actor);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const lp = () => L('LP', 'Lep');
  const bufferLp = () => L('buffer LP', 'Puffer-Lep');
  const otherHunter = (actor, targets) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
  const traits = (actor) => (isNpc(actor) ? A.npcProfile(actor).traits : []);
  const ethereal = (actor) => traits(actor).some((tr) => tr.type === 'ethereal');
  const vulnerable = (actor, re) => traits(actor).some((tr) => /^(anfällig|vulnerable)/i.test(tr.name) && re.test(`${tr.name} ${tr.text ?? ''}`));
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const skillOf = (actor, skillName) => [...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skillName) ?? null;
  const apOf = (ctx, actor) => num(ctx?.apCost) || num(skillOf(actor, ctx?.name)?.system?.ap);
  const physical = (actor, skill, skillName) => ['KKR', 'ATH', 'GES'].includes(String((skill ?? skillOf(actor, skillName))?.system?.attribute ?? '').toUpperCase());
  const iniOf = (actor) => {
    const ini = game.combat?.combatants.find((c) => c.actor?.uuid === actor?.uuid)?.initiative;
    return ini === null || ini === undefined ? null : Number(ini);
  };
  const left = (actor, item) => api.countItem(actor, item);
  async function addItems(actor, item, n) {
    if (n < 1) return;
    const have = [...(actor.items ?? [])].find((i) => i.name === item);
    if (have) await have.update({'system.quantity': num(have.system?.quantity) + n});
    else await Item.create({name: item, type: 'elixir', system: {quantity: n}}, {parent: actor});
  }
  /** pay with buffer LP first, then with life points; returns what was taken from each */
  async function payLife(actor, n) {
    const fromBuffer = Math.min(buffer(actor), n);
    const fromLife = n - fromBuffer;
    await actor.update({'system.power.value': buffer(actor) - fromBuffer, 'system.health.value': lep(actor) - fromLife});
    return `${fromBuffer ? `${bufferLp()} −${fromBuffer}` : ''}${fromBuffer && fromLife ? ', ' : ''}${fromLife ? `${lp()} −${fromLife}` : ''}`;
  }
  const meleeHit = ({actor, ctx, result}) => A.isHunter(actor) && ctx.kind === 'attack' && MELEE.includes(ctx.name) && !!result?.hit;

  /* ------------------------------------------------------------------ */
  /*  Frederiksgardist and gear of the north                              */
  /* ------------------------------------------------------------------ */

  // Leidensgeschichte: Gegenschlag never fails against mobs, and strikes back at leaders
  P('Leidensgeschichte', {
    reactions: ({actor, summary, attackerActor}) => {
      if (!A.isHunter(actor) || summary.opposed || !alive(attackerActor)) return null;
      if (isMob(attackerActor)) {
        return !summary.defended && res(actor, 'ideen') > 0
          ? {id: 'sure', label: `${name('Leidensgeschichte')}: ${L('Gegenschlag succeeds', 'Gegenschlag gelingt')}`, cost: {ideen: 1}, hint: L('instead of the blood die, or after it failed: the mob is defeated', 'statt des Blutwürfels oder nachdem er nicht reichte: der Bandengegner ist besiegt')} : null;
      }
      const hurt = num(summary.lepLost) + num(summary.bufferLost) > 0;
      if (!hurt || summary.ranged === true || (summary.defended && num(summary.defense) > 0)) return null;
      const half = Math.floor(buffer(actor) / 2);
      return [
        {id: 'elixir', label: `${name('Gegenschlag')}: ${L('an elixir die of pain damage', 'Elixierwürfel Schmerzschaden')}`, cost: {}, hint: L('one of the two', 'eines von beiden')},
        ...(half > 0 ? [{id: 'buffer', label: `${name('Gegenschlag')}: ${pain(half)}`, cost: {}, hint: L('half your buffer LP as they are now; one of the two', 'die Hälfte deiner aktuellen Puffer-Lep; eines von beiden')}] : [])
      ];
    },
    async react({id, actor, attackerActor, notes}) {
      if (!attackerActor || !alive(attackerActor)) return;
      if (id === 'sure') {
        if (await api.defeatMob(attackerActor, {source: 'Gegenschlag', attackerActor: actor})) notes.push(`${label(attackerActor)} ${L('is defeated.', 'ist besiegt.')}`);
        return;
      }
      const amount = id === 'buffer' ? Math.floor(buffer(actor) / 2) : await api.elixirDice(1);
      if (amount > 0) await api.damage(attackerActor, amount, {type: 'pain', source: actor});
      notes.push(`${label(attackerActor)}: ${pain(amount)}`);
    }
  });

  P('Schärpe der Frederiksgarde', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Redekunst', 'Praktisches Wissen'].includes(skillName)
      ? {id: 'Schärpe der Frederiksgarde', label: L('Among the people of Copenhagen', 'Unter Kopenhagenern'), cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Schärpe der Frederiksgarde']) ? 2 : 0)
  });

  P('Eispickel', {
    options: ({mode, skillName}) => ((mode === 'attack' && skillName === 'Schlagwaffen') || mode === 'parry'
      ? {id: 'Eispickel', label: name('Eispickel'), cost: {}, max: 1, hint: mode === 'parry' ? L('−3 on the parry', '−3 auf die Parade') : L('a blood die more damage against creatures of the north that resist or shrug off outer damage', 'Blutwürfel mehr Schaden gegen Wesen des Nordens, die gegen äußeren Schaden resistent oder immun sind')} : null),
    rollBonus: ({mode, chosen}) => (mode === 'parry' && num(chosen?.Eispickel) ? -3 : 0),
    async preDamage({side, ctx, opts, targetActor, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !picked(ctx, 'Eispickel') || !G?.shrugsOff?.(targetActor, 'outerDamage')) return;
      ctx.extra ??= {};
      ctx.extra.eispickel ??= await api.bloodDice(1);
      opts.bonusDamage = num(opts.bonusDamage) + num(ctx.extra.eispickel);
      notes.push(`${name('Eispickel')}: +${num(ctx.extra.eispickel)} ${L('damage (only if the creature is at home in the icy north)', 'Schaden (nur wenn das Wesen im eisigen Norden heimisch ist)')}`);
    }
  });

  P('Fellharnisch', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Unempfindlichkeit' ? 1 : 0),
    async combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Fellharnisch')}: +${await api.addBuffer(actor, 1)} ${bufferLp()}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Albenblütiger                                                       */
  /* ------------------------------------------------------------------ */

  // Halbblut: life or buffer for Quintessence; Arkanes Blut makes it any resource
  const bloodGifts = (actor) => ['quintessenz', ...(api.hasPower(actor, 'Arkanes Blut') ? RESOURCES : [])];
  P('Halbblut', {
    actions: ({actor, combat}) => {
      if (fight(combat) && api.isUsed(actor, 'Halbblut')) return null;
      const out = [];
      for (const key of bloodGifts(actor)) {
        out.push({id: `life-${key}`, label: `3 ${lp()} → 1 ${resource(key)}`, cost: {}, hint: L('a free reaction, once per round', 'freie Reaktion, einmal pro Runde')});
        if (buffer(actor) >= 4) out.push({id: `buffer-${key}`, label: `4 ${bufferLp()} → 2 ${resource(key)}`, cost: {}, hint: L('a free reaction, once per round', 'freie Reaktion, einmal pro Runde')});
      }
      return out;
    },
    async act({id, actor, notes}) {
      const [way, key] = String(id).split('-');
      if (!['life', 'buffer'].includes(way) || !bloodGifts(actor).includes(key)) return;
      if (way === 'buffer' && buffer(actor) < 4) return;
      if (!(await api.once(actor, 'Halbblut', 'round'))) return;
      if (way === 'buffer') await actor.update({'system.power.value': buffer(actor) - 4});
      else await actor.update({'system.health.value': lep(actor) - 3});
      const got = await api.gainResource(actor, key, way === 'buffer' ? 2 : 1);
      notes.push(`${label(actor)}: ${way === 'buffer' ? `${bufferLp()} −4` : `${lp()} −3`}, +${got} ${resource(key)}`);
    }
  });

  P('Hart wie der Norden', {
    async postDamage({side, actor, result, attackerActor, notes, first}) {
      if (side !== 'target' || !isNpc(attackerActor) || num(result?.target?.lepLost) < 4 || !first(`hart-${actor.uuid}`)) return;
      notes.push(`${name('Hart wie der Norden')}: +${await api.addBuffer(actor, 1)} ${bufferLp()}`);
    }
  });

  // --- Feuer und Eis
  P('Elementarkraft', {
    async combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Elementarkraft')}: +${await api.addBuffer(actor, Math.max(1, res(actor, 'quintessenz')))} ${bufferLp()}`);
    }
  });

  P('Kraft des Feuers', {
    attackerReactions: ({actor, ctx, result}) => (A.isHunter(actor) && ctx.kind === 'attack' && result.hit && num(result.total) > 0 && buffer(actor) > 0
      ? [1, 2, 3].filter((n) => n <= buffer(actor)).map((n) => ({id: `feuer${n}`, label: `${name('Kraft des Feuers')}: ${n} ${bufferLp()} → +${2 * n} ${L('damage', 'Schaden')}`, cost: {}, hint: L('once per attack', 'einmal pro Angriff')})) : null),
    async react({id, actor, reresolve}) {
      const n = Math.min(buffer(actor), num(String(id).replace('feuer', '')));
      if (n < 1) return;
      await actor.update({'system.power.value': buffer(actor) - n});
      await reresolve({mods: {bonusDamage: 2 * n}, spent: ['feuer1', 'feuer2', 'feuer3'], note: `${name('Kraft des Feuers')}: +${2 * n} ${L('damage', 'Schaden')}`});
    }
  });

  P('Schutz des Eises', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || buffer(actor) < 1 || api.isUsed(actor, 'Schutz des Eises')) return null;
      const lv = levels(actor);
      const out = INFLUENCES.filter((type) => num(lv[type]) > 0).map((type) => ({
        id: type, label: influence(type), cost: {}, input: {min: 1, max: Math.min(3, buffer(actor), num(lv[type]))},
        hint: L('at Ini 0, instead of your reduction roll: that many buffer LP take off as many levels', 'in Ini 0 anstelle deiner Reduzierungsprobe: so viele Puffer-Lep bauen ebenso viele Stufen ab')
      }));
      return out.length ? out : null;
    },
    async act({id, actor, value, notes}) {
      if (!INFLUENCES.includes(id) || !(await api.once(actor, 'Schutz des Eises', 'round'))) return;
      const from = num(levels(actor)[id]);
      const n = Math.min(num(value), buffer(actor), from, 3);
      if (n < 1) return;
      await actor.update({'system.power.value': buffer(actor) - n});
      await A.setInfluence(actor, id, from - n);
      notes.push(`${label(actor)}: ${bufferLp()} −${n}, ${influence(id)} ${from} → ${from - n}. ${L('No reduction roll this round.', 'Keine Reduzierungsprobe in dieser Runde.')}`);
    }
  });

  P('Vorteil des Sturms', {
    rollBonus: ({actor, mode, target}) => {
      if (mode !== 'attack' || !target) return 0;
      const mine = iniOf(actor);
      const theirs = iniOf(target);
      return mine !== null && theirs !== null && mine - theirs >= 2 ? 1 : 0;
    }
  });

  P('Kraft aus den Elementen', {
    async ini0Damage({actor, dmg}) {
      const n = (num(dmg.levels?.outerDamage) > 0 ? 1 : 0) + (num(dmg.levels?.innerDamage) > 0 ? 1 : 0);
      if (n < 1 || num(dmg.amount) < 1) return;
      dmg.notes.push(`${name('Kraft aus den Elementen')}: +${await api.gainResource(actor, 'quintessenz', n)} ${resource('quintessenz')}`);
    }
  });

  P('Eisblock', {
    attackerReactions: (args) => (meleeHit(args) && alive(args.targetActor) && res(args.actor, 'quintessenz') > 0
      ? [1, 2, 3].filter((n) => n <= res(args.actor, 'quintessenz')).map((n) => ({id: `eis${n}`, label: `${name('Eisblock')}: ${n} ${influence('penaltyLevel')}`, cost: {quintessenz: n}, hint: L('once per attack', 'einmal pro Angriff')})) : null),
    async react({id, targetActor, notes}) {
      const n = num(String(id).replace('eis', ''));
      if (n < 1 || !targetActor) return;
      notes.push(`${label(targetActor)}: ${influence('penaltyLevel')} ${await api.addInfluence(targetActor, 'penaltyLevel', n)}`);
    }
  });

  P('Glutlohe', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0 ? [
      {id: 'bound', label: L('mobs bound to you', 'an dich gebundene Bandengegner'), cost: {ap: 3, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'mob', hint: L('one success each, whatever their level', 'je ein Erfolg, gleich welcher Stufe')},
      {id: 'free', label: L('other mobs', 'andere Bandengegner'), cost: {ap: 3, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'mob', hint: L('level + 1 successes each', 'je Stufe + 1 Erfolge')}
    ] : null),
    async act({id, actor, targets, successes, notes}) {
      let budget = num(successes);
      const down = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        const price = id === 'bound' ? 1 : level(mob) + 1;
        if (price > budget) continue;
        if (await api.defeatMob(mob, {source: 'Glutlohe', attackerActor: actor})) {
          budget -= price;
          down.push(label(mob));
        }
      }
      notes.push(`${num(successes)} ${L('successes – burned', 'Erfolge – verbrannt')}: ${down.join(', ') || '–'}${budget > 0 ? ` (${L('successes left', 'Erfolge übrig')}: ${budget})` : ''}`);
    }
  });

  // --- Kraft aus Leid: what a hunter lost in LP and buffer LP during the round
  const lastLife = new Map();
  const lostThisRound = new Map();
  const noteLife = (actor) => lastLife.set(actor.uuid, lep(actor) + buffer(actor));
  Hooks.on('updateActor', async function watchLosses(actor, change) {
    if (!game.users.activeGM?.isSelf || !A.isHunter(actor)) return;
    if (change?.system?.health?.value === undefined && change?.system?.power?.value === undefined) return;
    const now = lep(actor) + buffer(actor);
    const before = lastLife.get(actor.uuid) ?? now;
    lastLife.set(actor.uuid, now);
    if (!game.combat?.started) return;
    if (now < before) {
      // counted until the hunter's Ini 0, which reads the sum and starts over
      if (api.hasPower(actor, 'Kraft aus Leid')) lostThisRound.set(actor.uuid, num(lostThisRound.get(actor.uuid)) + (before - now));
    } else if (now > before && change?.system?.health?.value !== undefined && E.hasEffect(actor, '§Dem Tode nahe')) {
      await api.note(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${label(actor)} – ${name('Dem Tode nahe')}: ${L('no life points can be regained for the rest of this fight. Take them back.', 'für den Rest dieses Kampfes können keine Lep mehr dazugewonnen werden. Bitte zurücknehmen.')}</div>`);
    }
  });
  P('Kraft aus Leid', {
    combatStart({actor}) {
      noteLife(actor);
      lostThisRound.delete(actor.uuid);
    },
    async ini0({actor, notes}) {
      const lost = num(lostThisRound.get(actor.uuid));
      lostThisRound.delete(actor.uuid);
      if (lost < 5) return;
      notes.push(`${label(actor)} – ${name('Kraft aus Leid')}: ${lost} ${L('lost this round', 'in dieser Runde verloren')}, +${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}`);
    }
  });

  // --- Macht des Nordens: esprit stars count on Unempfindlichkeit and Geistesstärke; five successes bring a gift
  P('Macht des Nordens', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'skill' && ['Unempfindlichkeit', 'Geistesstärke'].includes(skillName)) useEsprit('Macht des Nordens');
    },
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'skill' || !['Unempfindlichkeit', 'Geistesstärke'].includes(ctx.name) || num(ctx.successes) < 5) return;
      await E.addEffect(actor, '§Macht des Nordens', {keep: !game.combat?.started});
      notes.push(`${label(actor)} – ${name('Macht des Nordens')}: ${L('five successes – take 1 Coup or 2 buffer LP from the action panel.', 'fünf Erfolge – nimm dir in der Aktionsleiste 1 Coup oder 2 Puffer-Lep.')}`);
    }
  });
  P('§Macht des Nordens', {
    actions: () => [
      {id: 'coup', label: `1 ${resource('coups')}`, cost: {}},
      {id: 'buffer', label: `2 ${bufferLp()}`, cost: {}, hint: L('after any damage of that test has been dealt with', 'nachdem eventueller Schaden aus der Probe verrechnet ist')}
    ],
    async act({id, actor, notes}) {
      if (!E.hasEffect(actor, '§Macht des Nordens') || !['coup', 'buffer'].includes(id)) return;
      await E.removeEffect(actor, '§Macht des Nordens');
      if (id === 'coup') notes.push(`${label(actor)}: +${await api.gainResource(actor, 'coups', 1)} ${resource('coups')}`);
      else notes.push(`${label(actor)}: +${await api.addBuffer(actor, 2)} ${bufferLp()}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Macht des Nordens');
    }
  });

  P('Rituelle Narben', {
    actions: ({actor, combat}) => (!fight(combat) && !E.hasEffect(actor, '§Rituelle Narben')
      ? {cost: {}, input: {min: 1, max: 5}, hint: L('before a fight: enter the Quintessence you want (1–5); your maximum LP drop by 2 for each until that fight is over', 'vor einem Kampf: gewünschte Quintessenz eingeben (1–5); dein Lep-Maximum sinkt für jede um 2, bis dieser Kampf vorüber ist')} : null),
    async act({actor, value, notes}) {
      const n = Math.max(1, Math.min(5, num(value)));
      const cap = num(actor.system?.health?.max) - 2 * n;
      if (num(actor.system?.health?.max) > 0 && lep(actor) > cap) await actor.update({'system.health.value': cap});
      await E.addEffect(actor, '§Rituelle Narben', {value: 2 * n, keep: true});
      notes.push(`${label(actor)}: +${await api.gainResource(actor, 'quintessenz', n)} ${resource('quintessenz')}; ${L(`maximum LP −${2 * n} until the next fight is over (now at most ${cap}).`, `Lep-Maximum −${2 * n}, bis der nächste Kampf vorüber ist (jetzt höchstens ${cap}).`)}`);
    }
  });
  P('§Rituelle Narben', {
    async combatEnd({actor, notes}) {
      await E.removeEffect(actor, '§Rituelle Narben');
      notes.push(`${label(actor)} – ${name('Rituelle Narben')}: ${L('the maximum LP are back; the lost points do not return by themselves.', 'das Lep-Maximum ist wiederhergestellt; die fehlenden Punkte kehren nicht von selbst zurück.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Runenmeister                                                        */
  /* ------------------------------------------------------------------ */

  P('Runenschmied', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Handwerken' ? 2 : 0)});

  const startRune = (rune, key) => P(rune, {
    async combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name(rune)}: +${await api.gainResource(actor, key, 1)} ${resource(key)}`);
    }
  });
  startRune('Arkane Rune', 'quintessenz');
  for (const rune of ['Berserker-Rune', 'Berserkerrune']) startRune(rune, 'rage');
  for (const rune of ['Skalden-Rune', 'Skaldenrune']) startRune(rune, 'ambition');

  P('Blitzrune', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') > 0
      ? {cost: {ap: 2, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'npc', hint: L('a bolt of lightning, in melee or at pistol range: 4 pain damage plus your successes (6 against creatures vulnerable to fire or lightning)', 'ein Blitz, im Nahkampf oder auf Pistolenreichweite: 4 Schmerzschaden plus deine Erfolge (6 gegen Wesen, die gegen Feuer oder Blitz anfällig sind)')} : null),
    async act({actor, targets, successes, notes}) {
      const foe = (targets ?? []).find(alive);
      if (!foe) return;
      const weak = vulnerable(foe, /feuer|blitz|fire|lightning/i);
      const amount = (weak ? 6 : 4) + num(successes);
      await api.damage(foe, amount, {type: 'pain', source: actor});
      notes.push(`${label(foe)}: ${pain(amount)}${weak ? L(' (vulnerable)', ' (anfällig)') : ''}`);
    }
  });

  /** Dolch-Rune and Hammer-Rune: blood for twice as much damage */
  const bloodRune = (rune, {fits, roll, die}) => P(rune, {
    options: ({actor, mode, skill, skillName}) => (mode === 'attack' && MELEE.includes(skillName) && fits(num((skill ?? skillOf(actor, skillName))?.system?.ap))
      ? {id: rune, label: name(rune), cost: {}, max: 1, hint: L(`${die} of mind damage for you, twice that as extra damage`, `${die} Geistschaden für dich, das Doppelte als zusätzlicher Schaden`)} : null),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, rune)) return;
      const rolled = await roll();
      if (rolled > 0) await api.damage(actor, rolled, {type: 'mind'});
      ctx.extra = {...(ctx.extra ?? {}), [rune]: rolled};
      ctx.notes.push(`${name(rune)}: ${rolled} ${L('mind damage', 'Geistschaden')}, +${2 * rolled} ${L('damage', 'Schaden')}`);
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && picked(ctx, rune)) opts.bonusDamage = num(opts.bonusDamage) + 2 * num(ctx.extra?.[rune]);
    }
  });
  for (const rune of ['Dolch-Rune', 'Dolchrune']) bloodRune(rune, {fits: (cost) => cost === 1, roll: () => api.bloodDice(1), die: L('a blood die', 'Blutwürfel')});
  for (const rune of ['Hammer-Rune', 'Hammerrune']) bloodRune(rune, {fits: (cost) => cost >= 2, roll: () => api.elixirDice(1), die: L('an elixir die', 'Elixierwürfel')});

  for (const rune of ['Fenris-Rune', 'Fenrisrune']) P(rune, {rollBonus: ({mode, skillName}) => (mode === 'skill' && ['Muskelspiel', 'Unempfindlichkeit'].includes(skillName) ? 1 : 0)});

  /** the runes of the gods: a Coup before a melee attack, 5 more damage against the right weakness */
  const godRune = (rune, re, what) => P(rune, {
    options: ({actor, mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName) && res(actor, 'coups') > 0
      ? {id: rune, label: name(rune), cost: {coups: 1}, max: 1, hint: L(`+5 damage against enemies vulnerable to ${what.en}`, `+5 Schaden gegen Gegner, die gegen ${what.de} anfällig sind`)} : null),
    preDamage({side, ctx, opts, targetActor, notes}) {
      if (side !== 'attacker' || !picked(ctx, rune)) return;
      if (!vulnerable(targetActor, re)) {
        notes.push(`${name(rune)}: ${L('this enemy has no such weakness.', 'dieser Gegner hat keine solche Schwäche.')}`);
        return;
      }
      opts.bonusDamage = num(opts.bonusDamage) + 5;
      notes.push(`${name(rune)}: +5 ${L('damage', 'Schaden')}`);
    }
  });
  godRune('Odins Rune', /heilig|holy/i, {en: 'holy damage', de: 'heiligen Schaden'});
  godRune('Thors Rune', /feuer|blitz|fire|lightning/i, {en: 'fire or lightning', de: 'Feuer oder Blitz'});
  godRune('Ymirs Rune', /kälte|licht|eis|cold|light|ice/i, {en: 'cold or light', de: 'Kälte oder Licht'});

  P('Rabenrune', {
    preDamage({side, ctx, target, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || num(target.reduction) < 1) return;
      target.reduction = 0;
      notes.push(`${name('Rabenrune')}: ${L('damage reductions from the enemy\'s traits are ignored', 'Schadensreduzierungen durch Eigenschaften des Gegners werden ignoriert')}`);
    }
  });

  P('Explodierende Runen', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && summary.defended && !summary.opposed && alive(attackerActor) && res(actor, 'ideen') > 0
      ? {id: 'Explodierende Runen', label: name('Explodierende Runen'), cost: {ideen: 1}, hint: L('one of your runes bursts: 2 × an elixir die of pain damage for the attacker', 'eine deiner Runen zerbirst: 2 × Elixierwürfel Schmerzschaden für den Angreifer')} : null),
    async react({actor, attackerActor, notes}) {
      if (!attackerActor) return;
      const amount = 2 * (await api.elixirDice(1));
      await api.damage(attackerActor, amount, {type: 'pain', source: actor});
      notes.push(`${label(attackerActor)}: ${pain(amount)}. ${L('Name the rune that burst: it is spent until the fight ends.', 'Benenne die Rune, die zerborsten ist: Sie ist bis zum Ende des Kampfes verbraucht.')}`);
    }
  });

  P('Waffe aus Aseneis', {
    options: ({mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName)
      ? {id: 'Waffe aus Aseneis', label: name('Waffe aus Aseneis'), cost: {}, max: 1, hint: L('+1 base damage; five or more successes bring 1 Rage, once per round', '+1 Grundschaden; fünf oder mehr Erfolge bringen 1 Rage, einmal pro Runde')} : null),
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && picked(ctx, 'Waffe aus Aseneis')) opts.bonusDamage = num(opts.bonusDamage) + 1;
    },
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'attack' || !picked(ctx, 'Waffe aus Aseneis') || num(ctx.successes) < 5 || !(await api.once(actor, 'Waffe aus Aseneis', 'round'))) return;
      notes.push(`${label(actor)} – ${name('Waffe aus Aseneis')}: +${await api.gainResource(actor, 'rage', 1)} ${resource('rage')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Berserker                                                           */
  /* ------------------------------------------------------------------ */

  P('Wildes Gemetzel', {
    attackerReactions: (args) => {
      if (!meleeHit(args) || !isMob(args.targetActor) || !alive(args.targetActor)) return null;
      const price = apOf(args.ctx, args.actor) >= 2 ? 1 : 3;
      return {id: 'Wildes Gemetzel', label: name('Wildes Gemetzel'), cost: {}, hint: L(`${price} LP or buffer LP: the mob is defeated`, `${price} Lep oder Puffer-Lep: der Bandengegner ist besiegt`)};
    },
    async react({actor, ctx, targetActor, notes}) {
      if (!targetActor || !alive(targetActor)) return;
      const paid = await payLife(actor, apOf(ctx, actor) >= 2 ? 1 : 3);
      if (!(await api.defeatMob(targetActor, {source: 'Wildes Gemetzel', attackerActor: actor}))) return;
      let coups = '';
      if (await api.once(actor, 'Wildes Gemetzel', 'combat')) coups = `, +${await api.gainResource(actor, 'coups', level(targetActor))} ${resource('coups')}`;
      notes.push(`${label(actor)}: ${paid} – ${label(targetActor)} ${L('is defeated', 'ist besiegt')}${coups}`);
    }
  });

  P('Kampfrausch', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Kampfrausch', 'combat')
      ? {cost: {ap: 2}, hint: L('once per fight: your Rage is filled up and every point filled gives 1 buffer LP; no more Rage for the rest of the fight', 'einmal pro Kampf: deine Rage wird aufgefüllt und jeder aufgefüllte Punkt gibt 1 Puffer-Lep; für den Rest des Kampfes keine Rage mehr')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Kampfrausch', 'combat');
      const filled = await api.gainResource(actor, 'rage', 99);
      const got = filled > 0 ? await api.addBuffer(actor, filled) : 0;
      await E.addEffect(actor, '§Kampfrausch', {});
      notes.push(`${label(actor)}: +${filled} ${resource('rage')}, +${got} ${bufferLp()}. ${L('No more Rage for the rest of the fight, except from mead and the like.', 'Für den Rest des Kampfes keine Rage mehr, außer durch Met und Ähnliches.')}`);
    }
  });

  P('Rücksichtsloser Angriff', {
    attackerReactions: (args) => (meleeHit(args) && apOf(args.ctx, args.actor) >= 2 ? [
      {id: 'box', label: `${name('Rücksichtsloser Angriff')}: ${L('an EH or MH box', 'ein Eh- oder Mh-Kästchen')}`, cost: {}, hint: L('the enemy\'s armour is ignored; one of the two', 'die Rüstung des Gegners wird ignoriert; eines von beiden')},
      {id: 'life', label: `${name('Rücksichtsloser Angriff')}: 3 ${lp()}/${bufferLp()}`, cost: {}, hint: L('the enemy\'s armour is ignored; one of the two', 'die Rüstung des Gegners wird ignoriert; eines von beiden')}
    ] : null),
    async react({id, actor, reresolve}) {
      const paid = id === 'life' ? await payLife(actor, 3) : L('cross off an EH or MH box', 'ein Eh- oder Mh-Kästchen durchstreichen');
      await reresolve({mods: {ignoreArmor: true}, spent: ['box', 'life'], note: `${name('Rücksichtsloser Angriff')}: ${L('armour ignored', 'Rüstung ignoriert')} (${paid}). ${L('Afterwards you stand free or stay bound, as you like.', 'Danach stehst du nach Wahl frei oder bleibst gebunden.')}`});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Skalde                                                              */
  /* ------------------------------------------------------------------ */

  P('Heldenhafte Kriegstaktik', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ideen') > 0
      ? {cost: {ideen: 1}, needs: 'hunter', hint: L('a free reaction: until the round ends the targeted hunter acts as if below 0 LP, loses all buffer LP and builds none', 'freie Reaktion: bis zum Ende der Runde handelt der markierte Jäger, als wären seine Lep im Minus, verliert alle Puffer-Lep und baut keine auf')} : null),
    async act({actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      if (buffer(who) > 0) await who.update({'system.power.value': 0});
      await E.addEffect(who, '§Wie im Minus', {});
      notes.push(`${label(who)} ${L('fights as if below 0 LP until the round ends; the buffer LP are gone and none can be built up.', 'kämpft bis zum Ende der Runde, als wären seine Lep im Minus; die Puffer-Lep sind fort und es können keine aufgebaut werden.')}`);
    }
  });
  P('§Wie im Minus', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Wie im Minus');
    }
  });

  // --- Mythen und Geschichten
  const deeds = (actor) => E.effectValue(actor, '§Heldentaten');
  const setDeeds = (actor, n) => (n > 0 ? E.addEffect(actor, '§Heldentaten', {value: n, keep: true}) : E.removeEffect(actor, '§Heldentaten'));
  P('Mythen und Geschichten', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return deeds(actor) < 3 ? {id: 'write', label: L('write down a heroic deed', 'eine Heldentat niederschreiben'), cost: {}, hint: L(`one leisure action (${deeds(actor)} of 3 noted)`, `eine Fza (${deeds(actor)} von 3 notiert)`)} : null;
      return deeds(actor) > 0 ? {id: 'tell', label: L('tell of a heroic deed', 'von einer Heldentat erzählen'), cost: {ap: 2}, hint: L(`every companion takes 3 points of a resource of their choice (${deeds(actor)} deeds left)`, `jeder Mitstreiter nimmt sich 3 Punkte einer Ressource seiner Wahl (${deeds(actor)} Heldentaten übrig)`)} : null;
    },
    async act({id, actor, notes}) {
      if (id === 'write') {
        await setDeeds(actor, Math.min(3, deeds(actor) + 1));
        notes.push(`${label(actor)}: ${deeds(actor)} ${L('heroic deeds noted.', 'Heldentaten notiert.')}`);
      } else if (id === 'tell' && deeds(actor) > 0 && game.combat?.started) {
        await setDeeds(actor, deeds(actor) - 1);
        await E.addCombatEffect({name: '§Heldentat', by: actor.uuid, taken: []});
        notes.push(L('The tale stirs the group: every companion takes 3 points of a resource from the action panel.', 'Die Geschichte reißt die Gruppe mit: Jeder Mitstreiter nimmt sich in der Aktionsleiste 3 Punkte einer Ressource.'));
      }
    }
  });
  P('§Heldentat', {
    actions: ({actor, combat}) => {
      const tale = groupEffect('§Heldentat');
      if (!fight(combat) || !tale || tale.by === actor.uuid || (tale.taken ?? []).includes(actor.uuid)) return null;
      return [...RESOURCES, 'quintessenz'].map((key) => ({id: key, label: `+3 ${resource(key)}`, cost: {}, hint: L('at most 3 above your base value', 'höchstens 3 über deinem Grundwert')}));
    },
    async act({id, actor, notes}) {
      const tale = groupEffect('§Heldentat');
      if (!tale || ![...RESOURCES, 'quintessenz'].includes(id) || tale.by === actor.uuid || (tale.taken ?? []).includes(actor.uuid)) return;
      await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Heldentat' ? {...e, taken: [...(e.taken ?? []), actor.uuid]} : e)));
      notes.push(`${label(actor)}: +${await api.gainResource(actor, id, 3, {overMax: true})} ${resource(id)}`);
    }
  });

  P('Met brauen', {
    actions: ({combat}) => (!fight(combat) ? {cost: {}, roll: 'Handwerken', hint: L('a leisure action: one bottle of mead per success', 'eine Fza: eine Flasche Met pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      await addItems(actor, 'Met', num(successes));
      notes.push(`${label(actor)}: +${num(successes)} × ${name('Met')}`);
    }
  });
  P('Met', {
    actions: ({actor, combat}) => (left(actor, 'Met') > 0 ? [
      {id: 'drink', label: L('drink (cross off an EH box)', 'trinken (ein Eh-Kästchen durchstreichen)'), cost: inFight(combat, {ap: 1}), hint: `${L('you or the targeted hunter: +2 on every test of a bodily attribute for the rest of the round', 'du oder der markierte Jäger: +2 auf alle Proben mit einem körperlichen Attribut für den Rest der Runde')} (${left(actor, 'Met')}×)`},
      {id: 'dry', label: L('drink with no EH box left', 'trinken ohne freies Eh-Kästchen'), cost: inFight(combat, {ap: 1}), hint: L('2 mind damage instead, the bonus all the same', 'stattdessen 2 Geistschaden, der Bonus bleibt')}
    ] : null),
    async act({id, actor, targets, notes}) {
      if (!['drink', 'dry'].includes(id) || !(await api.consume(actor, 'Met'))) return;
      const who = otherHunter(actor, targets) ?? actor;
      if (id === 'dry') await api.damage(who, 2, {type: 'mind'});
      await E.addEffect(who, '§Met', {});
      notes.push(`${label(who)}: +2 ${L('on tests of Kkr, Ath and Ges for the rest of this round', 'auf Proben mit Kkr, Ath und Ges für den Rest dieser Runde')}${id === 'dry' ? `, 2 ${L('mind damage', 'Geistschaden')}` : L(' (cross off an EH box)', ' (ein Eh-Kästchen durchstreichen)')}.`);
    }
  });
  P('§Met', {
    rollBonus: ({actor, skill, skillName}) => (physical(actor, skill, skillName) ? 2 : 0),
    async ini0({actor}) {
      await E.removeEffect(actor, '§Met');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Einherjar                                                           */
  /* ------------------------------------------------------------------ */

  const nearDeath = (actor) => E.hasEffect(actor, '§Dem Tode nahe') || E.hasEffect(actor, '§Wie im Minus') || lep(actor) < 0;
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  async function markNearDeath(actor, notes) {
    if (lep(actor) >= 0 || E.hasEffect(actor, '§Dem Tode nahe') || !game.combat?.started) return;
    await E.addEffect(actor, '§Dem Tode nahe', {});
    notes.push(`${label(actor)} – ${name('Dem Tode nahe')}: ${L(`+${corruption(actor)} on melee attacks and defences until the fight ends; outer and inner damage levels no longer hurt; no life points can be regained.`, `+${corruption(actor)} auf Nahkampfangriffe und Abwehr bis zum Ende des Kampfes; äußere und innere Schadensstufen schaden nicht mehr; es können keine Lep mehr dazugewonnen werden.`)}`);
  }
  P('Dem Tode nahe', {
    rollBonus: ({actor, mode, skillName}) => (nearDeath(actor) && ((mode === 'attack' && MELEE.includes(skillName)) || mode === 'parry' || mode === 'dodge') ? corruption(actor) : 0),
    async postDamage({side, actor, notes}) {
      if (side === 'target') await markNearDeath(actor, notes);
    },
    async ini0Damage({actor, dmg}) {
      if (lep(actor) >= 0 && !E.hasEffect(actor, '§Dem Tode nahe')) return;
      dmg.amount = 0;
      dmg.notes.push(`${name('Dem Tode nahe')}: ${L('outer and inner damage levels do no damage', 'äußere und innere Schadensstufen verursachen keinen Schaden')}`);
    },
    async ini0({actor, notes}) {
      await markNearDeath(actor, notes);
    }
  });

  P('Geleitet durch die Ahnen', {
    rollBonus: ({actor, mode, skill, skillName, focused}) => (mode === 'attack' && focused && MELEE.includes(skillName) && num((skill ?? skillOf(actor, skillName))?.system?.ap) === 3 ? 1 : 0),
    actions: () => [
      {id: 'mh', label: L('an MH box: 3 Coups', 'ein Mh-Kästchen: 3 Coups'), cost: {}, hint: L('a free reaction', 'freie Reaktion')},
      {id: 'eh', label: L('an EH box: 2 Coups', 'ein Eh-Kästchen: 2 Coups'), cost: {}, hint: L('a free reaction', 'freie Reaktion')}
    ],
    async act({id, actor, notes}) {
      if (!['mh', 'eh'].includes(id)) return;
      const got = await api.gainResource(actor, 'coups', id === 'mh' ? 3 : 2, {overMax: true});
      notes.push(`${label(actor)}: +${got} ${resource('coups')}. ${id === 'mh' ? L('Cross off an MH box.', 'Ein Mh-Kästchen durchstreichen.') : L('Cross off an EH box.', 'Ein Eh-Kästchen durchstreichen.')}`);
    }
  });

  P('Riesenbändiger', {
    preDamage({side, ctx, actor, target, targetActor, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !MELEE.includes(ctx.name) || !isLeader(targetActor) || apOf(ctx, actor) < 2 || num(target.armor) < 1) return;
      target.armor = 0;
      notes.push(`${name('Riesenbändiger')}: ${L('the leader\'s armour is ignored', 'der Pw des Anführers wird ignoriert')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Schildmaid                                                          */
  /* ------------------------------------------------------------------ */

  P('Freyas Segen', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ideen') > 0 ? [
      ...(E.hasEffect(actor, '§Freyas Segen') ? [] : [{id: 'self', label: L('for yourself', 'für dich selbst'), cost: {ap: 1}, costPer: {ideen: 1}, input: {min: 1, max: Math.min(5, res(actor, 'ideen'))},
        hint: L('from the next round on your initiative rises by the Ideas given; three or more bring back an EH or MH box', 'ab der nächsten Runde steigt deine Ini um die geopferten Ideen; drei oder mehr reaktivieren ein Eh- oder Mh-Kästchen')}]),
      {id: 'other', label: L('for the targeted hunter', 'für den markierten Jäger'), cost: {ap: 2}, costPer: {ideen: 1}, input: {min: 1, max: Math.min(5, res(actor, 'ideen'))}, needs: 'hunter',
        hint: L('each hunter only once per fight', 'jeder Jäger nur einmal pro Kampf')}
    ] : null),
    async act({id, actor, value, targets, notes}) {
      const who = id === 'other' ? otherHunter(actor, targets) : actor;
      if (!who) return;
      if (E.hasEffect(who, '§Freyas Segen')) {
        await api.gainResource(actor, 'ideen', num(value), {overMax: true});
        notes.push(`${label(who)} ${L('has been blessed in this fight already; the Ideas are back.', 'wurde in diesem Kampf bereits gesegnet; die Ideen sind zurück.')}`);
        return;
      }
      await E.addEffect(who, '§Freyas Segen', {value: num(value)});
      notes.push(`${label(who)}: ${L(`initiative +${num(value)} from the next round until the fight ends – set it in the tracker.`, `Ini +${num(value)} ab der nächsten Runde bis zum Ende des Kampfes – im Tracker eintragen.`)}${num(value) >= 3 ? ` ${L('One EH or MH box comes back.', 'Ein Eh- oder Mh-Kästchen kehrt zurück.')}` : ''}`);
    }
  });

  P('Schildwall', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      if (!E.hasEffect(actor, '§Schildwall')) return {id: 'raise', label: L('ready your shield', 'Schild bereithalten'), cost: {ap: 1}, hint: L('+2 on defences, −2 on attacks', '+2 auf Abwehr, −2 auf Angriffe')};
      return [
        {id: 'bash', label: L('shield bash', 'Schildschlag'), cost: {ap: 2}, roll: 'Muskelspiel', needs: 'npc', hint: L('damage 2 plus your successes; five or more also leave 1 penalty level', 'Schaden 2 plus deine Erfolge; ab fünf zusätzlich 1 Malusstufe')},
        {id: 'lower', label: L('lower the shield', 'Schild senken'), cost: {}}
      ];
    },
    async act({id, actor, targets, successes, notes}) {
      if (id === 'raise') {
        await E.addEffect(actor, '§Schildwall', {});
        notes.push(`${label(actor)}: ${L('shield up – +2 on defences, −2 on attacks.', 'Schild bereit – +2 auf Abwehr, −2 auf Angriffe.')}`);
      } else if (id === 'lower') {
        await E.removeEffect(actor, '§Schildwall');
        notes.push(`${label(actor)}: ${L('shield lowered.', 'Schild gesenkt.')}`);
      } else if (id === 'bash') {
        const foe = (targets ?? []).find(alive);
        if (!foe) return;
        await api.resolve(null, {kind: 'attack', name: 'Schildschlag', successes: num(successes), baseDamage: 2, damageType: 'normal', ranged: false, effects: [],
          attackerUuid: actor.uuid, attackerIsHunter: true, apCost: 2, extra: {}, notes: []}, actor, foe, {defense: 0});
        if (num(successes) >= 5 && alive(foe)) notes.push(`${label(foe)}: ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', 1)}`);
      }
    }
  });
  P('§Schildwall', {rollBonus: ({mode}) => (mode === 'parry' || mode === 'dodge' ? 2 : (mode === 'attack' ? -2 : 0))});

  P('Speerwurf', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && skillName === 'Wurfwaffen' && (api.bonds?.isFree(actor) ?? true)
      ? {id: 'Speerwurf', label: name('Speerwurf'), cost: {}, max: 1, hint: L('base damage 5; only while you stand free, and never with thrown missiles or poison', 'Grundschaden 5; nur freistehend und nie mit Wurfgeschossen oder Gift')} : null),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Speerwurf')) return;
      const more = 5 - num(ctx.baseDamage);
      if (more > 0) opts.bonusDamage = num(opts.bonusDamage) + more;
      notes.push(`${name('Speerwurf')}: ${L('base damage 5', 'Grundschaden 5')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Völva                                                               */
  /* ------------------------------------------------------------------ */

  // the Geisterspürer of the British Isles has a power of the same name; hunters with the Völva's gifts get this one
  P('Geisterbann', {
    actions: ({actor, combat}) => (isVolva(api, actor) && fight(combat) && res(actor, 'quintessenz') > 0 && !api.isUsed(actor, 'Geisterbann')
      ? {id: 'volva', label: L('banish mobs', 'Bandengegner bannen'), cost: {ap: 2, quintessenz: 1}, roll: 'Mystisches Wissen', needs: 'mob',
        hint: L('once per round: an ethereal mob costs 1 success, another unnatural one its level, any other its level + 1', 'einmal pro Runde: ein ätherischer Bandengegner kostet 1 Erfolg, ein anderer widernatürlicher seine Stufe, jeder andere seine Stufe + 1')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'volva') return;
      await api.once(actor, 'Geisterbann', 'round');
      let budget = num(successes);
      const down = [];
      const price = (mob) => (ethereal(mob) ? 1 : (mob.system?.isUnnatural ? level(mob) : level(mob) + 1));
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m)).sort((a, b) => price(a) - price(b))) {
        if (price(mob) > budget) continue;
        if (await api.defeatMob(mob, {source: 'Geisterbann', attackerActor: actor})) {
          budget -= price(mob);
          down.push(label(mob));
        }
      }
      notes.push(`${num(successes)} ${L('successes – banished', 'Erfolge – gebannt')}: ${down.join(', ') || '–'}${budget > 0 ? ` (${L('successes left', 'Erfolge übrig')}: ${budget})` : ''}`);
    }
  });

  P('Heiliges Blut', {
    actions: ({actor}) => {
      const out = [];
      if (res(actor, 'segnungen') > 0) out.push({id: 'toQ', label: `1 ${resource('segnungen')} → 1 ${resource('quintessenz')}`, cost: {segnungen: 1}});
      if (res(actor, 'quintessenz') > 0) out.push({id: 'toS', label: `1 ${resource('quintessenz')} → 1 ${resource('segnungen')}`, cost: {quintessenz: 1}, hint: L('without the usual 2 mind damage', 'ohne die sonst üblichen 2 Geistschaden')});
      return out.length ? out : null;
    },
    async act({id, actor, notes}) {
      if (id === 'toQ') notes.push(`${label(actor)}: +${await api.gainResource(actor, 'quintessenz', 1, {overMax: true})} ${resource('quintessenz')}`);
      else if (id === 'toS') notes.push(`${label(actor)}: +${await api.gainResource(actor, 'segnungen', 1, {overMax: true})} ${resource('segnungen')}`);
    }
  });

  P('Weissagung', {
    actions: ({combat}) => ({cost: inFight(combat, {ap: 1}), needs: 'hunter', hint: L('name a skill: until the fight (or scene) ends you roll it for the targeted hunter, with your own Coups and Ideas; 1 Quintessence repeats such a roll once', 'benenne eine Fertigkeit: bis zum Ende des Kampfes (oder der Szene) würfelst du sie für den markierten Jäger, mit eigenen Coups und Ideen; 1 Quintessenz wiederholt eine solche Probe einmal')}),
    act({actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      notes.push(`${label(actor)} ${L('reads the signs for', 'liest die Zeichen für')} ${label(who)}: ${L('name the skill. Whenever it is used you roll for them with all their dice; you may focus with your own Coups or Ideas and repeat the whole roll once for 1 Quintessence.', 'benenne die Fertigkeit. Immer wenn sie angewendet wird, würfelst du für ihn mit all seinen Würfeln; du darfst mit eigenen Coups oder Ideen fokussieren und die ganze Probe einmal für 1 Quintessenz wiederholen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Eisforscher                                                         */
  /* ------------------------------------------------------------------ */

  /** learned effects of the upgrade power Wildnisleben, its base effect included (at most 5) */
  const wilderness = (actor) => {
    let n = 0;
    for (const item of actor.items ?? []) {
      if (item.type !== 'role' && item.type !== 'profession') continue;
      for (const ability of item.system?.abilities ?? []) {
        if (ability.name !== 'Wildnisleben' || ability.system?.isEnabled === false) continue;
        n = Math.max(n, (ability.system?.abilityEffects ?? []).filter((e) => e?.system?.isEnabled !== false).length || 1);
      }
    }
    return Math.min(5, n || (api.hasPower(actor, 'Wildnisleben') ? 1 : 0));
  };
  P('Gespür für die Umgebung', {
    async combatStart({actor, notes}) {
      const n = wilderness(actor);
      if (n < 1) return;
      const got = await api.addBuffer(actor, n);
      await E.addEffect(actor, '§Gespür', {value: got});
      notes.push(`${label(actor)} – ${name('Gespür für die Umgebung')}: +${got} ${bufferLp()} ${L('(may be passed on whole to another hunter right now)', '(dürfen jetzt geschlossen an einen anderen Jäger gehen)')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && num(combat.round) <= 1 && E.effectValue(actor, '§Gespür') > 0 && buffer(actor) >= E.effectValue(actor, '§Gespür')
      ? {id: 'pass', label: L('pass these buffer LP to the targeted hunter', 'diese Puffer-Lep an den markierten Jäger geben'), cost: {}, needs: 'hunter', hint: `${E.effectValue(actor, '§Gespür')} ${bufferLp()}`} : null),
    async act({id, actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      const n = E.effectValue(actor, '§Gespür');
      if (id !== 'pass' || !who || n < 1) return;
      await E.removeEffect(actor, '§Gespür');
      await actor.update({'system.power.value': Math.max(0, buffer(actor) - n)});
      notes.push(`${label(actor)} → ${label(who)}: +${await api.addBuffer(who, n)} ${bufferLp()}`);
    }
  });

  P('Wetterresistenz', {
    ini0Damage({dmg}) {
      // one point per level instead of two
      const to = num(dmg.levels?.outerDamage) + num(dmg.levels?.innerDamage);
      if (num(dmg.amount) <= to) return;
      dmg.amount = to;
      dmg.notes.push(`${name('Wetterresistenz')}: ${L('1 damage per level', '1 Schaden pro Stufe')}`);
    }
  });

  const capPenalty = async ({actor, notes}) => {
    if (num(levels(actor).penaltyLevel) <= 3) return;
    await A.setInfluence(actor, 'penaltyLevel', 3);
    notes.push(`${label(actor)} – ${name('Wegfinder')}: ${L('never more than 3 penalty levels', 'nie mehr als 3 Malusstufen')}`);
  };
  P('Wegfinder', {
    async postDamage(args) {
      if (args.side === 'target') await capPenalty(args);
    },
    ini0: capPenalty
  });
}
