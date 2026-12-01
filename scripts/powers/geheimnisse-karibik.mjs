/**
 * Geheimnisse der Karibik (a first-edition GM book): the enemy traits, powers, riders and conditions of its appendix
 * that the core rules and the other packs do not already cover.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * Converted by the publisher's rules for the second edition: old skill names find their successors (Mystik →
 * Mystisches Wissen), the "mighty / demanding" grades of conditions are dropped, special damage types count as
 * ordinary weapon damage.
 *
 * How the pack reads the stat blocks:
 * - Comparative powers in the usual form ("x gegen Skill, … pro Differenzerfolg, 1 Hex pro Ziel") are read by the
 *   parser. This file adds what goes beyond that, by the power's name.
 * - Touch attacks ("Berührungsangriff x") and powers without a roll come up as GM cards. A touch attack rolls x
 *   HeXXen dice (Athletik + level when the text gives no number) and may be dodged or parried like any attack.
 * - A bonus on an enemy's attack is rolled as that many extra HeXXen dice.
 *
 * Simplifications:
 * - Geisterhafte Führung is a GM button on the result card; the rules place it before the defence.
 * - "In the hunter's own Ini phase" (Herzfeuer, Wellen) is handled at the start of the round.
 * - Fest der Loa is kept up at the start of each round as long as the leader has Hex.
 * - The transformations only say what changes; ship powers, bonds and movement stay with the table.
 */
const GUNS = ['Musketen', 'Muskete', 'Pistolen', 'Pistole'];
const SHAPES = ['Verwandlung Hybridgestalt', 'Verwandlung Möwengestalt', 'Verwandlung Nagualgestalt', 'Verwandlung Spinnengestalt'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);

export function registerGeheimnisseKaribik(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const isNpc = (actor) => isMob(actor) || isLeader(actor);
  const alive = (actor) => isNpc(actor) && !actor.statuses?.has('dead');
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const fight = (combat) => !!combat?.started;
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const levels = (actor) => A.influenceLevels(actor);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const power = (ctx) => base(ctx?.name);
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunters first, then press the button again.', 'Erst die Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const noHex = (notes) => notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const hasTrait = (actor, trait) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => base(tr.name) === trait);
  const halfDead = (actor) => isNpc(actor) && /halbtot|half-?dead|zombi/i.test(`${actor.system?.strategy ?? ''} ${actor.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`);
  const byUuid = async (uuid) => {
    if (!uuid) return null;
    try {
      const doc = await fromUuid(uuid);
      return doc?.actor ?? doc ?? null;
    } catch (e) {
      return null;
    }
  };
  const gone = async (uuid) => {
    const who = await byUuid(uuid);
    return !who || !alive(who);
  };
  const gmCard = (actor, title, text) => ChatMessage.create({content: `<b>${title}:</b> ${text}`, speaker: ChatMessage.getSpeaker({actor}), whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
  /** that many extra HeXXen dice on an attack */
  const bonusDice = async (n) => ({dice: n, successes: (await api.hexxenPool(n)).successes});
  /** the free-text rider of an attack by its name: "Sezieren (+3)" */
  const rider = (ctx, riderName) => (ctx?.effects ?? []).map((e) => String(e?.text ?? e?.name ?? '')).find((t) => base(t.replace(/^\+\s*/, '')) === riderName) ?? null;
  const noDamage = (opts) => {
    opts.bonusDamage = num(opts.bonusDamage) - 999;
  };

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('Blick der Wahrheit', {
    preDamage({side, ctx, notes}) {
      if (side !== 'target' || !ctx.dialog?.insidious) return;
      notes.push(`${name('Blick der Wahrheit')}: ${L('insidious attacks are not possible against this enemy; the hunter is only bound to it. Nobody can break away from it either.', 'gegen diesen Gegner sind keine heimtückischen Angriffe möglich; der Jäger wird nur an ihn gebunden. Lösen kann sich von ihm auch niemand.')}`);
    }
  });

  P('Geisterhafte Führung', {
    attackerReactions: ({actor, ctx}) => (isNpc(actor) && ctx.kind === 'attack' && hexOf(actor) > 0
      ? [1, 2, 3].filter((n) => n <= hexOf(actor)).map((n) => ({id: `fuehrung${n}`, label: `${name('Geisterhafte Führung')}: +${2 * n} ${L('successes', 'Erfolge')}`, cost: {hex: n}, hint: L('once per attack', 'einmal pro Angriff')})) : null),
    async react({id, reresolve}) {
      const n = num(String(id).replace('fuehrung', ''));
      if (n < 1) return;
      await reresolve({successesDelta: 2 * n, spent: ['fuehrung1', 'fuehrung2', 'fuehrung3'], note: `${name('Geisterhafte Führung')}: +${2 * n} ${L('successes', 'Erfolge')}`});
    }
  });

  // "Hex-Raserei (0 Hex: + N-Handlung)": reminds the GM while the creature holds exactly that much Hex
  const hexRage = ({actor, item, notes}) => {
    const m = textOf(item).match(/(\d+)\s*Hex\s*:\s*(.+?)\)?\s*$/i);
    if (!m || hexOf(actor) !== Number(m[1])) return;
    notes.push(`${label(actor)} – ${name('Hex-Raserei')} (${m[1]} Hex): ${m[2].trim()}`);
  };
  P('Hex-Raserei', {combatStart: hexRage, roundStart: hexRage});

  const tough = (trait, {except = [], hint = null}) => P(trait, {
    preDamage({side, ctx, target, item, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !ctx.attackerIsHunter || except.includes(ctx.name)) return;
      const n = Math.abs(num(textOf(item).match(/SR\s*[−–-]?\s*(\d+)/i)?.[1] ?? 3));
      target.reduction = num(target.reduction) + n;
      notes.push(`${name(trait)}: −${n} ${L('damage', 'Schaden')}${hint ? ` (${hint()})` : ''}`);
    }
  });
  tough('Holzkörper', {except: ['Schwerter', 'Säbel', 'Schlagwaffen']});
  tough('Schleimkörper', {hint: () => L('not against fire, cold, acid or poison – undo and add it back by hand then', 'nicht gegen Feuer, Kälte, Säure oder Gift – dann rückgängig machen und von Hand ergänzen')});

  P('Horde', {
    async defeated({actor, notes}) {
      if (await api.janusBonus(1)) notes.push(`${name('Horde')}: ${L('Janus symbol. Place a new', 'Janussymbol. Stelle einen neuen')} ${actor.name}${L('; it acts from the next round on.', ' auf; er handelt ab der nächsten Runde.')}`);
    }
  });

  P('Rückverwandlung', {
    defeated({actor, item, notes}) {
      const others = api.combatants().npcs.filter((n) => n.uuid !== actor.uuid && isMob(n) && alive(n) && hasTrait(n, 'Rückverwandlung'));
      if (others.length) return;
      notes.push(`${name('Rückverwandlung')}: ${L('the last of them has fallen', 'der letzte von ihnen ist gefallen')} – ${textOf(item).replace(/^\(|\)$/g, '') || L('the leader they came from stands there again', 'der Anführer, aus dem sie entstanden, steht wieder da')}. ${L('It cannot act any more this round.', 'In dieser Runde kann er nicht mehr handeln.')}`);
    }
  });

  P('Unter Wasser', {
    preDamage({side, ctx, notes}) {
      if (side === 'target' && ctx.kind === 'attack' && ctx.attackerIsHunter && GUNS.includes(ctx.name)) {
        notes.push(`${name('Unter Wasser')}: ${L('it cannot be attacked with firearms or ship\'s guns – only by hunters who are in the water themselves. Undo if this shot was not possible.', 'mit Schusswaffen und Bordkanonen nicht angreifbar – nur von Jägern, die selbst im Wasser sind. Rückgängig machen, falls dieser Schuss nicht möglich war.')}`);
      }
    }
  });

  P('Panzerungs-Derwisch', {
    attackerReactions: ({actor, ctx}) => (isLeader(actor) && ctx.kind === 'attack' && num(actor.system?.armorValue) > 0
      ? {id: 'derwisch', label: `${name('Panzerungs-Derwisch')}: ${L('give up armour for one more action', 'Panzerung für eine weitere Handlung opfern')}`, cost: {}, hint: L('as the stat block says', 'wie im Wertekasten angegeben')} : null),
    async react({actor, notes}) {
      const text = String(A.npcProfile(actor).traits.find((tr) => base(tr.name) === 'Panzerungs-Derwisch')?.text ?? '');
      const armor = num(actor.system?.armorValue);
      const fixed = text.match(/Pw\s*(?:auf|=)\s*(\d+)/i);
      const to = fixed ? Number(fixed[1]) : Math.max(0, armor - Math.abs(num(text.match(/Pw[^\d]*(\d+)/i)?.[1] ?? 1)));
      await actor.update({'system.armorValue': to});
      notes.push(`${label(actor)}: ${L('armour', 'Pw')} ${armor} → ${to}, ${L('one more action this round.', 'eine weitere Handlung in dieser Runde.')}`);
    }
  });

  // --- Wellen: a reminder every round and a button for the hunters who are in the water
  const waveMakers = () => api.combatants().npcs.filter((n) => alive(n) && hasTrait(n, 'Wellen')).length;
  const waveText = (n) => `${name('Wellen')}: ${L(`hunters in the water roll Akrobatik at −${n} this round (no penalty when diving); a failure costs a blood die of pain damage.`, `Jäger im Wasser legen in dieser Runde eine Akrobatik-Probe mit −${n} ab (tauchend ohne Malus); ein Misslingen kostet einen Blutwürfel Schmerzschaden.`)}`;
  P('Wellen', {
    async combatStart({notes}) {
      if (groupEffect('§Wellen')) return;
      await E.addCombatEffect({name: '§Wellen'});
      notes.push(waveText(waveMakers()));
    }
  });
  const waveNote = ({actor, notes}) => {
    if (api.combatants().hunters[0]?.uuid !== actor.uuid) return;
    const n = waveMakers();
    if (n > 0) notes.push(waveText(n));
  };
  P('§Wellen', {
    roundStart: waveNote,
    actions: ({combat}) => (fight(combat) && waveMakers() > 0 ? {id: 'wave', label: L('failed the wave test', 'Wellen-Probe misslungen'), cost: {}, hint: L(`Akrobatik at −${waveMakers()}, only in the water: a blood die of pain damage`, `Akrobatik mit −${waveMakers()}, nur im Wasser: Blutwürfel Schmerzschaden`)} : null),
    async act({id, actor, notes}) {
      if (id !== 'wave') return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
      notes.push(`${label(actor)}: ${pain(rolled)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Riders                                                              */
  /* ------------------------------------------------------------------ */

  P('+Feuersucher', {
    preDamage({side, opts, targetActor, notes}) {
      if (side !== 'attacker') return;
      const outer = num(levels(targetActor).outerDamage);
      if (outer < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + outer;
      notes.push(`${name('Feuersucher')}: +${outer} ${L('damage (outer damage levels of the target)', 'Schaden (äußere Schadensstufen des Ziels)')}`);
    }
  });

  P('+Sezieren', {
    async postDamage({side, actor, ctx, result, targetActor, first}) {
      if (side !== 'attacker' || !result.hit || num(result.total) < 1 || !targetActor || !first('sezieren')) return;
      const x = Math.abs(num(String(rider(ctx, 'Sezieren') ?? '').match(/(\d+)/)?.[1] ?? 1));
      await E.addEffect(actor, '§Sezieren', {target: targetActor.uuid, value: x, by: ctx.extra?.id ?? null});
    }
  });
  P('§Sezieren', {
    async preDamage({side, ctx, actor, attack, targetActor, notes}) {
      const state = effectOf(actor, '§Sezieren');
      if (side !== 'attacker' || ctx.kind !== 'attack' || !state || state.target !== targetActor?.uuid || (state.by && state.by === ctx.extra?.id)) return;
      ctx.extra ??= {};
      ctx.extra.sezieren ??= await bonusDice(num(state.value));
      attack.successes = num(attack.successes) + num(ctx.extra.sezieren.successes);
      notes.push(`${name('Sezieren')}: +${num(ctx.extra.sezieren.dice)} ${L('dice', 'Würfel')}, +${num(ctx.extra.sezieren.successes)} ${L('successes', 'Erfolge')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Sezieren');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Powers without a roll: GM cards                                     */
  /* ------------------------------------------------------------------ */

  P('Demolieren', {
    uses: ({actor}) => (groupEffect('§Demoliert')
      ? {id: 'none', label: L('nothing left to tear down here', 'hier ist nichts mehr zu demolieren'), cost: {}, max: 1}
      : {id: 'rage', label: L(`rubble on everyone (${num(actor.system?.attributes?.strength?.value) + level(actor)} dice)`, `Trümmer auf alle (${num(actor.system?.attributes?.strength?.value) + level(actor)} Würfel)`), cost: {}, max: 1,
        hint: L('ordinary damage equal to the successes for every fighter, itself included; hunters may dodge, not parry', 'normaler Schaden in Höhe der Erfolge für jeden Kampfteilnehmer, auch ihn selbst; Jäger dürfen ausweichen, nicht parieren')}),
    async react({id, actor, message, notes}) {
      if (id !== 'rage') return;
      const dice = num(actor.system?.attributes?.strength?.value) + level(actor);
      const successes = (await api.hexxenPool(dice)).successes;
      notes.push(`${dice} ${L('dice', 'Würfel')}: ${successes} ${L('successes', 'Erfolge')}`);
      if (successes > 0) {
        for (const npc of api.combatants().npcs.filter(alive)) await api.damage(npc, successes, {type: 'normal', source: actor});
        const hunters = api.combatants().hunters;
        if (hunters.length) {
          await api.engage(message, {kind: 'attack', name: 'Demolieren', successes, baseDamage: 0, damageType: 'normal', ranged: false,
            effects: [{type: 'custom', text: 'Flächentreffer'}], attackerUuid: actor.uuid, attackerIsHunter: false, extra: {}, notes: []}, actor, hunters.map((h) => h.uuid));
        }
        notes.push(L('Every enemy takes that much ordinary damage; the hunters are asked for their dodge.', 'Jeder Gegner erleidet so viel normalen Schaden; die Jäger werden nach ihrem Ausweichen gefragt.'));
      }
      if ((await api.hexxenDie()) === 'esprit') {
        await E.addCombatEffect({name: '§Demoliert'});
        notes.push(L('Esprit star: the place is wrecked, Demolieren cannot be used here again.', 'Espritstern: Der Ort ist verwüstet, Demolieren kann hier nicht mehr angewendet werden.'));
      }
    }
  });

  // --- Fest der Loa: the leader's mobs fight in a trance while it pays
  const revellers = () => api.combatants().npcs.filter((n) => isMob(n) && alive(n) && (n.system?.isUnnatural || halfDead(n)));
  async function tagRevellers(on) {
    for (const mob of api.combatants().npcs.filter(isMob)) {
      const fits = on && alive(mob) && (mob.system?.isUnnatural || halfDead(mob));
      if (fits && !E.hasEffect(mob, '§Rausch der Loa')) await E.addEffect(mob, '§Rausch der Loa', {});
      else if (!fits && E.hasEffect(mob, '§Rausch der Loa')) await E.removeEffect(mob, '§Rausch der Loa');
    }
  }
  const feastRuns = () => api.combatants().npcs.some((n) => alive(n) && E.hasEffect(n, '§Fest der Loa'));
  async function endFeast(actor, notes) {
    await E.removeEffect(actor, '§Fest der Loa');
    if (!feastRuns()) await tagRevellers(false);
    notes.push(`${name('Fest der Loa')}: ${L('the trance breaks.', 'der Rausch bricht ab.')}`);
  }
  P('Fest der Loa', {
    uses: ({actor}) => (E.hasEffect(actor, '§Fest der Loa')
      ? {id: 'end', label: L('let the feast end', 'das Fest enden lassen'), cost: {}, max: 1}
      : {id: 'start', label: L('start the feast', 'das Fest beginnen'), cost: {hex: 1}, max: 1, hint: L('unnatural and half-dead mobs: +1 hit success and +1 damage; 1 Hex at the start of every round keeps it up', 'widernatürliche und halbtote Bandengegner: +1 Treffererfolg und +1 Schaden; 1 Hex zu Beginn jeder Runde hält es aufrecht')}),
    async react({id, actor, notes}) {
      if (id === 'end') return endFeast(actor, notes);
      await E.addEffect(actor, '§Fest der Loa', {});
      await tagRevellers(true);
      notes.push(`${name('Fest der Loa')}: ${revellers().length} ${L('mobs fight in a trance: +1 hit success, +1 damage.', 'Bandengegner kämpfen im Rausch: +1 Treffererfolg, +1 Schaden.')}`);
      return undefined;
    }
  });
  P('§Fest der Loa', {
    async roundStart({actor, notes}) {
      if (!(await api.spendHex(actor, 1))) return endFeast(actor, notes);
      await tagRevellers(true);
      notes.push(`${label(actor)} – ${name('Fest der Loa')}: ${L('1 Hex keeps the feast going.', '1 Hex hält das Fest aufrecht.')} (Hex ${hexOf(actor)})`);
      return undefined;
    },
    async defeated({actor, notes}) {
      await endFeast(actor, notes);
    }
  });
  P('§Rausch der Loa', {
    preDamage({side, ctx, attack, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || num(attack.successes) < 1) return;
      attack.successes = num(attack.successes) + 1;
      opts.bonusDamage = num(opts.bonusDamage) + 1;
      notes.push(`${name('Fest der Loa')}: +1 ${L('success', 'Erfolg')}, +1 ${L('damage', 'Schaden')}`);
    }
  });

  P('Gefühlsnetz abwerfen', {
    uses: () => [
      {id: 'elixir', label: L('test failed: three elixir dice', 'Probe misslungen: drei Elixierwürfel'), cost: {}, max: 1, hint: L('the targeted hunter first rolls Geistesstärke at −3', 'der markierte Jäger würfelt zuvor Geistesstärke mit −3')},
      {id: 'blood', label: L('test passed: three blood dice', 'Probe gelungen: drei Blutwürfel'), cost: {}, max: 1}
    ],
    async react({id, actor, targets, notes}) {
      const hunter = hunterTargets(targets)[0];
      if (!hunter) return needTargets(notes);
      const roll = () => (id === 'blood' ? api.bloodDice(1) : api.elixirDice(1));
      const parts = [];
      for (const type of ['penaltyLevel', 'innerDamage', 'impediment']) {
        const rolled = await roll();
        const to = rolled > 0 ? await api.addInfluence(hunter, type, rolled) : num(levels(hunter)[type]);
        parts.push(`${influence(type)} +${rolled} (${to})`);
      }
      await E.addEffect(actor, '§Hex-Wachstum verloren', {});
      notes.push(`${label(hunter)}: ${parts.join(', ')}. ${label(actor)} ${L('loses its Hex growth.', 'verliert sein Hex-Wachstum.')}`);
      return undefined;
    }
  });

  P('Richtspruch', {
    uses: () => ({id: 'doom', label: L('pass sentence on the targets', 'Urteil über die Ziele sprechen'), cost: {}, max: 9, hint: L('an NPC dies on the spot, a hunter takes 3 elixir dice of mind damage', 'ein Nsc stirbt auf der Stelle, ein Jäger erleidet 3 Elixierwürfel Geistschaden')}),
    async react({actor, targets, notes}) {
      const list = (targets ?? []).filter((a) => a.uuid !== actor.uuid);
      if (!list.length) return needTargets(notes);
      for (const who of list) {
        if (A.isHunter(who)) {
          const amount = await api.elixirDice(3);
          await api.damage(who, amount, {type: 'mind'});
          notes.push(`${label(who)}: ${mind(amount)}`);
        } else if (isMob(who)) {
          await api.defeatMob(who, {source: 'Richtspruch'});
          notes.push(`${label(who)} ${L('dies on the spot.', 'stirbt auf der Stelle.')}`);
        } else if (isLeader(who)) {
          await api.damage(who, 9999, {type: 'normal', ignoreArmor: true});
          notes.push(`${label(who)} ${L('dies on the spot.', 'stirbt auf der Stelle.')}`);
        }
      }
      return undefined;
    }
  });

  // --- Spirituelle Sammlung: a pool of Hex the Zemis gather for their masters and the place
  const pool = () => num(groupEffect('§Zemi-Vorrat')?.value);
  const setPool = async (n) => {
    const to = Math.max(0, num(n));
    if (groupEffect('§Zemi-Vorrat')) await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Zemi-Vorrat' ? {...e, value: to} : e)));
    else await E.addCombatEffect({name: '§Zemi-Vorrat', value: to});
    return to;
  };
  const poolLine = () => `${L('Pool', 'Vorrat')}: ${pool()} Hex`;
  P('Spirituelle Sammlung', {
    uses: () => [
      {id: 'gather', label: L(`give up its action: +1 Hex to the pool (${pool()})`, `auf die Handlung verzichten: +1 Hex in den Vorrat (${pool()})`), cost: {}, max: 99},
      {id: 'give', label: L('1 Hex from the pool to the targeted leader', '1 Hex aus dem Vorrat an den markierten Anführer'), cost: {}, max: 99},
      {id: 'call1', label: L('at Ini 0: 3 Zemis or 3 shrunken heads (1 Hex)', 'in Ini 0: 3 Zemis oder 3 Schrumpfköpfe (1 Hex)'), cost: {}, max: 99},
      {id: 'call3', label: L('at Ini 0: 1 Zemi-Rachegeist (3 Hex)', 'in Ini 0: 1 Zemi-Rachegeist (3 Hex)'), cost: {}, max: 99},
      {id: 'call5', label: L('at Ini 0: 1 Zemi-Vollstrecker (5 Hex)', 'in Ini 0: 1 Zemi-Vollstrecker (5 Hex)'), cost: {}, max: 99}
    ],
    async react({id, targets, notes}) {
      if (id === 'gather') {
        await setPool(pool() + 1);
        notes.push(poolLine());
        return;
      }
      const price = id === 'give' ? 1 : num(String(id).replace('call', ''));
      if (pool() < price) {
        notes.push(`${L('The pool does not hold that much.', 'So viel enthält der Vorrat nicht.')} ${poolLine()}`);
        return;
      }
      if (id === 'give') {
        const leader = (targets ?? []).find((a) => isLeader(a) && alive(a));
        if (!leader) {
          notes.push(L('Target the leader first.', 'Erst den Anführer als Ziel markieren.'));
          return;
        }
        await setPool(pool() - 1);
        notes.push(`${label(leader)}: Hex ${await api.gainHex(leader, 1)}. ${poolLine()}`);
        return;
      }
      await setPool(pool() - price);
      const what = {1: L('3 Zemis or 3 biting shrunken heads', '3 Zemis oder 3 bissige Schrumpfköpfe'), 3: L('1 Zemi-Rachegeist', '1 Zemi-Rachegeist'), 5: L('1 Zemi-Vollstrecker', '1 Zemi-Vollstrecker')}[price];
      notes.push(`${L('Summoned at Ini 0 (one kind per Ini 0)', 'In Ini 0 beschworen (eine Art pro Ini 0)')}: ${what}. ${poolLine()}`);
    }
  });

  // --- Tezcatlipocas Spiegel
  P('Tezcatlipocas Spiegel', {
    uses: ({actor, text}) => {
      const last = effectOf(actor, '§Spiegel benutzt');
      if (last && game.combat && num(game.combat.round) - num(last.round) < 2) return {id: 'none', label: L('only every second round', 'nur jede zweite Runde'), cost: {}, max: 1};
      const free = /ohne\s+Hex|without\s+Hex/i.test(String(text ?? '')) || !/\d\s*Hex/i.test(String(text ?? ''));
      return {id: 'mirror', label: L('vanish into the mirror', 'im Spiegel verschwinden'), cost: free ? {} : {hex: 1}, max: 1, hint: L('not while bound; back next round with +3 on attacks against a random hunter', 'nicht, solange er gebunden ist; kehrt in der nächsten Runde zurück mit +3 auf Angriffe gegen einen zufälligen Jäger')};
    },
    async react({id, actor, notes}) {
      if (id !== 'mirror') return;
      const round = num(game.combat?.round);
      await E.addEffect(actor, '§Spiegel benutzt', {round});
      await E.addEffect(actor, '§Im Spiegel', {round});
      notes.push(`${label(actor)} ${L('vanishes into the reflecting surface and is out of play until its Ini phase next round.', 'verschwindet in der spiegelnden Fläche und ist bis zu seiner Ini-Phase in der nächsten Runde aus dem Spiel.')}`);
    }
  });
  P('§Im Spiegel', {
    preDamage({side, attack, notes}) {
      if (side !== 'target') return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Tezcatlipocas Spiegel')}: ${L('it is not on the battlefield.', 'er ist nicht auf dem Kampfschauplatz.')}`);
    },
    async roundStart({actor, notes}) {
      const state = effectOf(actor, '§Im Spiegel');
      if (!state || num(game.combat?.round) <= num(state.round)) return;
      await E.removeEffect(actor, '§Im Spiegel');
      const hunters = api.combatants().hunters.filter((h) => num(h.system?.health?.value) > -11);
      const prey = hunters[Math.floor(Math.random() * hunters.length)];
      if (prey) await E.addEffect(actor, '§Aus dem Spiegel', {target: prey.uuid});
      notes.push(`${label(actor)} ${L('steps out of the mirror in its Ini phase, standing free', 'tritt in seiner Ini-Phase freistehend aus dem Spiegel')}${prey ? `: +3 ${L('on its attacks against', 'auf seine Angriffe gegen')} ${label(prey)}` : ''}. ${L('Powers that drag it to another hunter do not work in that phase.', 'Kräfte, die ihn zu einem anderen Jäger ziehen, wirken in dieser Phase nicht.')}`);
    }
  });
  P('§Aus dem Spiegel', {
    async preDamage({side, ctx, actor, attack, targetActor, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || effectOf(actor, '§Aus dem Spiegel')?.target !== targetActor?.uuid) return;
      ctx.extra ??= {};
      ctx.extra.spiegel ??= await bonusDice(3);
      attack.successes = num(attack.successes) + num(ctx.extra.spiegel.successes);
      notes.push(`${name('Tezcatlipocas Spiegel')}: +3 ${L('dice', 'Würfel')}, +${num(ctx.extra.spiegel.successes)} ${L('successes', 'Erfolge')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Aus dem Spiegel');
    }
  });

  // --- the four transformations: the card says what changes; numbers the text gives go to the sheet (states.mjs)
  for (const shape of SHAPES) {
    P(shape, {
      uses: () => ({id: 'shape', label: L('transform', 'verwandeln'), cost: {}, max: 9}),
      async react({actor, text, notes}) {
        if (api.states) {
          await api.states.shift(actor, name(shape), text, notes);
          if (shape === 'Verwandlung Möwengestalt') notes.push(L(`That is ${api.combatants().hunters.length * 2} storm gulls; once per fight.`, `Das sind ${api.combatants().hunters.length * 2} Sturmmöwen; einmal pro Kampf.`));
          return;
        }
        const what = String(text ?? '').replace(/^[^:]*:\s*/, '').trim();
        const gulls = shape === 'Verwandlung Möwengestalt' ? ` ${L(`That is ${api.combatants().hunters.length * 2} storm gulls; once per fight.`, `Das sind ${api.combatants().hunters.length * 2} Sturmmöwen; einmal pro Kampf.`)}` : '';
        notes.push(`${label(actor)} – ${name(shape)}: ${what || L('see the stat block', 'siehe Wertekasten')}.${gulls} ${L('Change the values on the sheet.', 'Werte auf dem Bogen anpassen.')}`);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Touch attacks                                                       */
  /* ------------------------------------------------------------------ */

  const touchDice = (actor, text) => num(String(text ?? '').match(/Berührungsangriff\s*(\d+)/i)?.[1]) || (num(actor.system?.attributes?.athletics?.value) + level(actor));
  /** a touch attack from a GM card: it may be dodged or parried, does no damage of its own, and `land` says what a hit does */
  const touch = (powerName, hint, land) => P(powerName, {
    uses: ({actor, text}) => ({id: 'touch', label: L(`touch attack on the targeted hunter (${touchDice(actor, text)} dice)`, `Berührungsangriff auf den markierten Jäger (${touchDice(actor, text)} Würfel)`), cost: {hex: 1}, max: 9, hint}),
    async react({id, actor, targets, text, message, notes}) {
      if (id !== 'touch') return undefined;
      const hunter = hunterTargets(targets)[0];
      if (!hunter) {
        await api.gainHex(actor, 1);
        return needTargets(notes);
      }
      const successes = (await api.hexxenPool(touchDice(actor, text))).successes;
      notes.push(`${label(hunter)}: ${successes} ${L('successes', 'Erfolge')}`);
      // one card can be used on several hunters, but only once on each
      await api.engage(message, {kind: 'attack', name: powerName, successes, baseDamage: 0, damageType: 'normal', ranged: false, effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: false, extra: {}, notes: []}, actor, [hunter.uuid]);
      return undefined;
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && ctx.kind === 'attack' && power(ctx) === powerName) noDamage(opts);
    },
    async postDamage(args) {
      const {side, ctx, result, targetActor, first} = args;
      if (side !== 'attacker' || ctx.kind !== 'attack' || power(ctx) !== powerName || !result.hit || !A.isHunter(targetActor) || !first(`touch:${powerName}`)) return;
      await land(args);
    }
  });

  touch('Herzfeuer entfachen', L('a hit sets the heart on fire', 'ein Treffer setzt das Herz in Brand'), async ({targetActor, notes}) => {
    if (E.hasEffect(targetActor, '§Herzfeuer-Zustand')) {
      notes.push(`${label(targetActor)}: ${L('the heart is burning already.', 'das Herz brennt bereits.')}`);
      return;
    }
    const to = Math.max(1, num(levels(targetActor).innerDamage));
    await A.setInfluence(targetActor, 'innerDamage', to);
    await E.addEffect(targetActor, '§Herzfeuer-Zustand', {});
    notes.push(`${name('Herzfeuer')}: ${label(targetActor)} – ${influence('innerDamage')} ${to}. ${L('It rises by 1 every round and cannot be reduced; at 5 it deals 10 damage and goes out.', 'Sie steigt jede Runde um 1 und lässt sich nicht abbauen; bei 5 richtet sie 10 Schaden an und erlischt.')}`);
  });
  P('§Herzfeuer-Zustand', {
    preDamage({side, ctx, attack}) {
      // immune to anything else that would add inner damage
      if (side !== 'target') return;
      attack.effects = (attack.effects ?? []).filter((e) => e.type !== 'innerDamage');
      if (ctx.kind === 'opposed') ctx.opposedEffects = (ctx.opposedEffects ?? [ctx.effect]).filter((e) => e && e.type !== 'innerDamage');
    },
    async roundStart({actor, notes}) {
      const to = num(levels(actor).innerDamage) + 1;
      if (to < 5) {
        await A.setInfluence(actor, 'innerDamage', to);
        notes.push(`${name('Herzfeuer')}: ${label(actor)} – ${influence('innerDamage')} ${to}`);
        return;
      }
      await A.setInfluence(actor, 'innerDamage', 0);
      await E.removeEffect(actor, '§Herzfeuer-Zustand');
      await api.damage(actor, 10, {type: 'pain'});
      notes.push(`${name('Herzfeuer')}: ${label(actor)} – ${L('the fire reaches its peak: 10 damage, then it goes out with all inner damage.', 'das Feuer erreicht seinen Höhepunkt: 10 Schaden, dann erlischt es mitsamt allem inneren Schaden.')}`);
    },
    ini0({actor, notes}) {
      notes.push(`${name('Herzfeuer')}: ${label(actor)} ${L('cannot reduce inner damage.', 'kann keinen inneren Schaden abbauen.')}`);
    }
  });

  touch('Opfer für die Geister', L('per net success: 1 mind damage for the hunter, 1 Hex for the creature', 'pro Differenzerfolg: 1 Geistschaden für den Jäger, 1 Hex für die Kreatur'), async ({actor, result, targetActor, notes}) => {
    const net = num(result.net);
    if (net < 1) return;
    await api.damage(targetActor, net, {type: 'mind'});
    notes.push(`${name('Opfer für die Geister')}: ${label(targetActor)} ${mind(net)}, ${label(actor)} Hex ${await api.gainHex(actor, net)}`);
  });

  /* ------------------------------------------------------------------ */
  /*  Comparative powers: what goes beyond the parser                     */
  /* ------------------------------------------------------------------ */

  /** handlers of a comparative power, by its name */
  const opposed = (powerName, {before = null, after = null}) => P(powerName, {
    preDamage(args) {
      if (args.side === 'attacker' && args.ctx.kind === 'opposed' && power(args.ctx) === powerName && before) before(args);
    },
    async postDamage(args) {
      if (args.side !== 'attacker' || args.ctx.kind !== 'opposed' || power(args.ctx) !== powerName || !after) return;
      if (!args.result.hit || !A.isHunter(args.targetActor) || !args.first(`opposed:${powerName}`)) return;
      await after(args);
    }
  });

  opposed('Einschnürende Seile', {
    after({targetActor, notes}) {
      notes.push(`${name('Einschnürende Seile')}: ${label(targetActor)} – ${L('these inner damage levels cannot be reduced on their own; one goes with every impediment level shed.', 'diese inneren Schadensstufen lassen sich nicht einzeln abbauen; mit jeder abgebauten Lähmungsstufe geht eine von ihnen.')}`);
    }
  });

  opposed('Körperfresser', {
    before({attack, targetActor, notes}) {
      const lamed = num(levels(targetActor).impediment);
      if (lamed < 1) return;
      attack.successes = num(attack.successes) + lamed;
      notes.push(`${name('Körperfresser')}: +${lamed} ${L('successes (impediment levels of the target)', 'Erfolge (Lähmungsstufen des Ziels)')}`);
    }
  });

  // --- Gedanken beherrschen: one hunter at a time; every roll of theirs gives the GM the chance to void it
  opposed('Gedanken beherrschen', {
    before({ctx}) {
      ctx.opposedEffects = [];
    },
    async after({actor, targetActor, notes}) {
      for (const h of api.combatants().hunters) {
        if (h.uuid !== targetActor.uuid && effectOf(h, '§Beherrscht')?.by === actor.uuid) await E.removeEffect(h, '§Beherrscht');
      }
      await E.addEffect(targetActor, '§Beherrscht', {by: actor.uuid});
      notes.push(`${name('Gedanken beherrschen')}: ${label(targetActor)} ${L('is under its control. For 1 Hex it can void any action or reaction of the hunter (the GM gets a card with every roll).', 'steht unter seiner Kontrolle. Für 1 Hex kann er jede Aktion oder Reaktion des Jägers annullieren (der HeXXenmeister erhält bei jeder Probe eine Karte).')}`);
    }
  });
  P('§Beherrscht', {
    async rolled({actor, ctx}) {
      const master = await byUuid(effectOf(actor, '§Beherrscht')?.by);
      if (!master || !alive(master)) {
        await E.removeEffect(actor, '§Beherrscht');
        return;
      }
      if (hexOf(master) > 0) await gmCard(master, 'Gedanken annullieren', `${label(actor)} – ${name(ctx.name)}`);
    },
    async roundStart({actor}) {
      if (await gone(effectOf(actor, '§Beherrscht')?.by)) await E.removeEffect(actor, '§Beherrscht');
    }
  });
  P('Gedanken annullieren', {
    uses: () => ({id: 'annul', label: L('void this action or reaction', 'diese Aktion oder Reaktion annullieren'), cost: {hex: 1}, max: 1, hint: L('the hunter gets resources like Coups and Ideas back, not the AP', 'der Jäger erhält Ressourcen wie Coups und Ideen zurück, nicht die Ap')}),
    react({text, notes}) {
      notes.push(`${name('Gedanken beherrschen')}: ${String(text ?? '').trim()} – ${L('void. Take the result back; resources spent on it return, the AP do not.', 'annulliert. Ergebnis zurücknehmen; dafür ausgegebene Ressourcen kehren zurück, die Ap nicht.')}`);
    }
  });

  // --- Geistersturm
  opposed('Geistersturm entfesseln', {
    before({ctx}) {
      ctx.opposedEffects = [{type: 'innerDamage', value: 1, per: 1}, {type: 'penaltyLevel', value: 1, per: 1}];
    },
    async after({targetActor, notes}) {
      await E.addEffect(targetActor, '§Geistersturm', {});
      notes.push(`${name('Geistersturm')}: ${label(targetActor)} – ${L('reduced only with Aufmerksamkeit (action panel), each success takes one level off both.', 'wird nur mit Aufmerksamkeit abgebaut (Aktionsleiste), jeder Erfolg nimmt beiden eine Stufe.')}`);
    }
  });
  const stormLevels = (actor) => Math.max(num(levels(actor).innerDamage), num(levels(actor).penaltyLevel));
  P('§Geistersturm', {
    preDamage({side, attack, target, actor, notes}) {
      // the spirits shield against mind damage as much as they hurt
      if (side !== 'target' || attack.damageType !== 'mind' || stormLevels(actor) < 1) return;
      target.reduction = num(target.reduction) + stormLevels(actor);
      notes.push(`${name('Geistersturm')}: −${stormLevels(actor)} ${L('mind damage', 'Geistschaden')}`);
    },
    actions: ({combat}) => (fight(combat) ? {id: 'calm', label: L('shake off the spirit storm', 'den Geistersturm abschütteln'), cost: {}, roll: 'Aufmerksamkeit', hint: L('your reduction roll at Ini 0: each success takes one level off inner damage and penalty', 'deine Reduzierungsprobe in Ini 0: jeder Erfolg nimmt innerem Schaden und Malus je eine Stufe')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'calm') return;
      const before = levels(actor);
      const inner = Math.max(0, num(before.innerDamage) - num(successes));
      const penalty = Math.max(0, num(before.penaltyLevel) - num(successes));
      await A.setInfluence(actor, 'innerDamage', inner);
      await A.setInfluence(actor, 'penaltyLevel', penalty);
      if (inner + penalty < 1) await E.removeEffect(actor, '§Geistersturm');
      notes.push(`${label(actor)}: ${influence('innerDamage')} ${num(before.innerDamage)} → ${inner}, ${influence('penaltyLevel')} ${num(before.penaltyLevel)} → ${penalty}`);
    },
    async ini0({actor, notes}) {
      if (stormLevels(actor) < 1) await E.removeEffect(actor, '§Geistersturm');
      else notes.push(`${name('Geistersturm')}: ${label(actor)} ${L('reduces both influences with one roll on Aufmerksamkeit (action panel), not with the usual buttons.', 'baut beide Einflüsse mit einer Probe auf Aufmerksamkeit ab (Aktionsleiste), nicht über die üblichen Knöpfe.')}`);
    }
  });

  // --- Kraftlose Gliedmaße
  opposed('Kraftlose Gliedmaße', {
    before({ctx}) {
      ctx.opposedEffects = [];
    },
    async after({actor, targetActor, notes}) {
      if (E.hasEffect(targetActor, '§Kraftlose Gliedmaße')) {
        notes.push(`${name('Kraftlose Gliedmaße')}: ${label(targetActor)} ${L('has been struck by it before – no effect.', 'wurde bereits davon getroffen – keine Wirkung.')}`);
        return;
      }
      await E.addEffect(targetActor, '§Kraftlose Gliedmaße', {by: actor.uuid});
      const now = ap(targetActor);
      if (now > 0) await targetActor.update({'system.encounter.ap.remaining': now - 1});
      notes.push(`${name('Kraftlose Gliedmaße')}: ${label(targetActor)} ${L('has 1 AP less until the fight ends or the caster dies. It cannot be reduced.', 'hat 1 Ap weniger, bis der Kampf endet oder der Verursacher stirbt. Abbauen lässt sich das nicht.')}`);
    }
  });
  P('§Kraftlose Gliedmaße', {
    async roundStart({actor, notes}) {
      if (await gone(effectOf(actor, '§Kraftlose Gliedmaße')?.by)) {
        // once struck, never again: the mark stays, the loss ends
        await E.addEffect(actor, '§Kraftlose Gliedmaße', {by: null, over: true});
        return;
      }
      if (effectOf(actor, '§Kraftlose Gliedmaße')?.over) return;
      const now = ap(actor);
      if (now > 1) {
        await actor.update({'system.encounter.ap.remaining': now - 1});
        notes.push(`${label(actor)} – ${name('Kraftlose Gliedmaße')}: ${L('AP', 'Ap')} ${now} → ${now - 1}`);
      }
    }
  });

  // --- Schmerzhafte Gefühle
  opposed('Schmerzhafte Gefühle', {
    before({ctx, attack, targetActor, notes}) {
      const penalty = num(levels(targetActor).penaltyLevel);
      if (penalty < 1) {
        attack.successes = 0;
        notes.push(`${name('Schmerzhafte Gefühle')}: ${L('only works against hunters with penalty levels.', 'wirkt nur gegen Jäger mit Malusstufen.')}`);
        return;
      }
      ctx.extra ??= {};
      ctx.extra.gefuehle ??= penalty;
      ctx.opposedEffects = [{type: 'pain', value: 1, per: 1}, {type: 'pain', value: num(ctx.extra.gefuehle), per: 1, successBased: false}];
    },
    async after({targetActor, notes}) {
      await A.setInfluence(targetActor, 'penaltyLevel', 0);
      notes.push(`${name('Schmerzhafte Gefühle')}: ${label(targetActor)} ${L('loses all penalty levels – they have turned into pain.', 'verliert alle Malusstufen – sie sind zu Schmerz geworden.')}`);
    }
  });

  // --- Strafende Verwünschung
  opposed('Strafende Verwünschung', {
    async after({actor, targetActor, notes}) {
      await E.addEffect(targetActor, '§Verwünschung', {by: actor.uuid});
      notes.push(`${name('Verwünschung')}: ${label(targetActor)} ${L('cannot reduce penalty levels until the one who cursed them is dead, driven off or about 500 metres away.', 'kann Malusstufen nicht abbauen, bis der Verursacher tot, vertrieben oder etwa 500 Meter entfernt ist.')}`);
    }
  });
  P('§Verwünschung', {
    async roundStart({actor, notes}) {
      if (!(await gone(effectOf(actor, '§Verwünschung')?.by))) return;
      await E.removeEffect(actor, '§Verwünschung');
      notes.push(`${name('Verwünschung')}: ${label(actor)} ${L('is free of the curse.', 'ist von der Verwünschung befreit.')}`);
    },
    ini0({actor, notes}) {
      if (num(levels(actor).penaltyLevel) > 0) notes.push(`${name('Verwünschung')}: ${label(actor)} ${L('cannot reduce penalty levels.', 'kann keine Malusstufen abbauen.')}`);
    }
  });

  // --- Voodoo-Fluch
  opposed('Voodoo-Fluch', {
    before({ctx}) {
      ctx.opposedEffects = [];
    },
    async after({targetActor, notes}) {
      const rolled = await api.bloodDice(1);
      const type = ['impediment', 'penaltyLevel', 'innerDamage', 'outerDamage'][rolled];
      const to = await api.addInfluence(targetActor, type, 5);
      notes.push(`${name('Voodoo-Fluch')}: ${L('blood die', 'Blutwürfel')} ${rolled} – ${label(targetActor)}: ${influence(type)} ${to}`);
    }
  });

  // --- Wasser in den Lungen: the victims need an airway, from any hunter
  const drowning = () => groupEffect('§Atemnot')?.victims ?? [];
  const setDrowning = async (victims) => {
    if (!victims.length) await E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Atemnot'));
    else if (groupEffect('§Atemnot')) await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Atemnot' ? {...e, victims} : e)));
    else await E.addCombatEffect({name: '§Atemnot', victims});
  };
  // Atem des Grau (Finstere Herzen) chokes in the same way
  for (const choking of ['Wasser in den Lungen', 'Atem des Grau']) opposed(choking, {
    async after({targetActor, result, notes}) {
      // nothing got into the lungs (immune, or the heart is already burning)
      if (!game.combat?.started || num(result.influences?.innerDamage?.gained) < 1) return;
      await setDrowning([...new Set([...drowning(), targetActor.uuid])]);
      notes.push(`${name('Atemnot')}: ${label(targetActor)} ${L('needs an airway to the lungs – a stab or a precise cut (every hunter\'s action panel). The usual reduction does not help.', 'braucht einen Luftkanal in die Lungen – einen Stich oder einen präzisen Schnitt (Aktionsleiste jedes Jägers). Die übliche Reduzierung hilft nicht.')}`);
    }
  });
  const patient = (actor, targets) => {
    const marked = hunterTargets(targets).find((h) => drowning().includes(h.uuid));
    return marked ?? (drowning().includes(actor.uuid) ? actor : null);
  };
  P('§Atemnot', {
    actions: ({combat}) => (fight(combat) && drowning().length ? [
      {id: 'stab', label: L('airway: a stab into the chest', 'Luftkanal: ein Stich in die Brust'), cost: {ap: 2}, hint: L('with a dagger, knife or fencing weapon, on the targeted hunter or yourself: a blood die of pain damage and a blood die of inner damage less', 'mit Dolch, Messer oder Fechtwaffe, am markierten Jäger oder an dir selbst: Blutwürfel Schmerzschaden und Blutwürfel innere Schadensstufen weniger')},
      {id: 'cut', label: L('airway: a precise cut', 'Luftkanal: ein präziser Schnitt'), cost: {ap: 4}, roll: 'Erste Hilfe', hint: L('roll at −3: no damage, one level of inner damage less per success', 'Probe mit −3: kein Schaden, pro Erfolg eine innere Schadensstufe weniger')}
    ] : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'stab' && id !== 'cut') return;
      const who = patient(actor, targets);
      if (!who) {
        notes.push(L('Target the hunter who cannot breathe.', 'Markiere den Jäger, der keine Luft bekommt.'));
        return;
      }
      const from = num(levels(who).innerDamage);
      let off = num(successes);
      if (id === 'stab') {
        const hurt = await api.bloodDice(1);
        if (hurt > 0) await api.damage(who, hurt, {type: 'pain'});
        off = await api.bloodDice(1);
        notes.push(`${label(who)}: ${pain(hurt)}`);
      }
      const to = Math.max(0, from - off);
      await A.setInfluence(who, 'innerDamage', to);
      if (to < 1) await setDrowning(drowning().filter((u) => u !== who.uuid));
      notes.push(`${label(who)}: ${influence('innerDamage')} ${from} → ${to}${to < 1 ? L(' – breathing freely again', ' – atmet wieder frei') : ''}`);
    },
    ini0({actor, notes}) {
      if (drowning().includes(actor.uuid)) notes.push(`${name('Atemnot')}: ${label(actor)} ${L('cannot reduce this inner damage the usual way.', 'kann diesen inneren Schaden nicht auf die übliche Weise abbauen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects of the cursed places                            */
  /* ------------------------------------------------------------------ */

  // switched on from the GM card that a creature's trait "Typischer Umgebungseffekt" brings up
  const leadHunter = (actor) => api.combatants().hunters[0]?.uuid === actor.uuid;
  const hunters = () => api.combatants().hunters.filter((h) => num(h.system?.health?.value) > -11);

  async function jungle(notes) {
    const lines = [];
    for (const hunter of hunters()) {
      const rolled = await api.elixirDice(1);
      const type = {1: 'outerDamage', 2: 'innerDamage', 4: 'impediment', 5: 'penaltyLevel'}[rolled];
      lines.push(`${label(hunter)} ${rolled}: ${type ? `${influence(type)} ${await api.addInfluence(hunter, type, 1)}` : L('spared', 'verschont')}`);
    }
    notes.push(`${name('Monströser Urwald')} – ${lines.join('; ')}`);
  }
  async function mill(notes) {
    for (const hunter of hunters()) {
      const lamed = num(levels(hunter).impediment);
      if (lamed < 2) continue;
      await api.damage(hunter, lamed * 2, {type: 'pain'});
      notes.push(`${name('Dämonisches Walzwerk')}: ${label(hunter)} ${pain(lamed * 2)}`);
    }
  }
  async function wrecks(notes) {
    const what = {
      1: L('ropes around the ankles: Fingerfertigkeit at −3 or 1 impediment level', 'Taue um die Knöchel: Fingerfertigkeit mit −3 oder 1 Lähmungsstufe'),
      2: L('wreckage comes down: Ausweichen at −3 or 2 blood dice of pain damage', 'Wrackteile brechen ein: Ausweichen mit −3 oder 2 Blutwürfel Schmerzschaden'),
      3: L('nothing happens', 'nichts passiert'),
      4: L('slipping: Akrobatik at −3 or into the sea, all bonds lost; climbing out takes 2 AP and Akrobatik at −3', 'abgerutscht: Akrobatik mit −3 oder ins Meer, alle Bindungen verloren; herausklettern kostet 2 Ap und Akrobatik mit −3'),
      5: L('a powder keg goes off: Ausweichen at −3 or a blood die of pain damage (not under water)', 'ein Pulverfass explodiert: Ausweichen mit −3 oder Blutwürfel Schmerzschaden (nicht unter Wasser)')
    };
    const lines = [];
    for (const hunter of hunters()) lines.push(`${label(hunter)} – ${what[await api.elixirDice(1)]}`);
    notes.push(`${name('Friedhof der versunkenen Seelen')}: ${lines.join('; ')}`);
  }
  const everyRound = (envName, run) => P(`§${envName}`, {
    async roundStart({actor, notes}) {
      if (leadHunter(actor)) await run(notes);
    }
  });
  everyRound('Monströser Urwald', jungle);
  everyRound('Dämonisches Walzwerk', mill);
  everyRound('Friedhof der versunkenen Seelen', wrecks);

  // Geister der Toten: mind damage equal to the round at every Ini 0, a free Geistesstärke roll takes it down
  P('§Geister der Toten', {
    ini0({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Geister der Toten')}: ${L(`every hunter takes ${num(game.combat?.round)} mind damage, less 1 per success of a free Geistesstärke roll (action panel).`, `jeder Jäger erleidet ${num(game.combat?.round)} Geistschaden, abzüglich 1 pro Erfolg einer freien Geistesstärke-Probe (Aktionsleiste).`)}`);
    },
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Geister der Toten') ? {id: 'ghosts', label: L('face the spirits of the dead', 'den Geistern der Toten standhalten'), cost: {}, roll: 'Geistesstärke',
      hint: L('at Ini 0: mind damage equal to the round, less 1 per success', 'in Ini 0: Geistschaden in Höhe der Runde, abzüglich 1 pro Erfolg')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'ghosts') return;
      await api.once(actor, 'Geister der Toten', 'round');
      const amount = Math.max(0, num(game.combat?.round) - num(successes));
      const before = num(actor.system?.health?.value);
      if (amount > 0) await api.damage(actor, amount, {type: 'mind'});
      const lost = before - num(actor.system?.health?.value);
      notes.push(`${label(actor)}: ${mind(amount)}${lost > 0 ? L(' – LP lost: one of the dead crosses over as a Verfluchtes Gespinst.', ' – Lep verloren: Ein Totengeist wechselt als Verfluchtes Gespinst in die Realität.') : ''}`);
    }
  });

  // Stürmische See: −5 on deck, −3 below, and a test at every Ini 0
  P('§Stürmische See', {
    options: ({mode}) => (['attack', 'parry', 'dodge'].includes(mode) ? {id: '§Stürmische See', label: L('Below deck (−3 instead of −5)', 'Unter Deck (−3 statt −5)'), cost: {}, max: 1} : null),
    rollBonus: ({actor, mode, chosen}) => (['attack', 'parry', 'dodge'].includes(mode) && !api.hasPower(actor, 'Wegfinder') ? (num(chosen?.['§Stürmische See']) ? -3 : -5) : 0),
    ini0({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Stürmische See')}: ${L('everyone rolls Akrobatik. A failure below deck costs a blood die of pain damage; on deck a hunter gives up 1 Coup (an NPC an action) or goes over the rail – roped up, a blood die of pain damage instead.', 'alle würfeln Akrobatik. Ein Misserfolg unter Deck kostet einen Blutwürfel Schmerzschaden; an Deck opfert ein Jäger 1 Coup (ein Nsc eine Handlung) oder geht über die Reling – angeseilt stattdessen einen Blutwürfel Schmerzschaden.')}`);
    },
    actions: ({combat}) => (fight(combat) ? {id: 'thrown', label: L('storm test failed: a blood die of pain damage', 'Sturm-Probe misslungen: Blutwürfel Schmerzschaden'), cost: {}} : null),
    async act({id, actor, notes}) {
      if (id !== 'thrown') return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
      notes.push(`${label(actor)}: ${pain(rolled)}`);
    }
  });

  P('§Schieflage', {
    ini0({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Schieflage')}: ${L('hunters and leaders roll Akrobatik at −1 per 2 hits the ship has taken (or hold on: −2 on everything, no roll). A failure breaks all bonds; on deck it also costs 1 Coup or the fighter goes into the water.', 'Jäger und Anführer würfeln Akrobatik mit −1 je 2 Treffern des Schiffs (oder halten sich fest: −2 auf alles, keine Probe). Ein Misserfolg löst alle Bindungen; an Deck kostet er zudem 1 Coup, sonst fällt der Kämpfer ins Wasser.')}`);
    },
    actions: ({combat}) => (fight(combat) ? {id: 'slip', label: L('slipped on the tilting deck', 'auf dem schrägen Deck abgerutscht'), cost: {}, hint: L('a Janus die: on the symbol a blood die of pain damage', 'Januswürfel: beim Symbol Blutwürfel Schmerzschaden')} : null),
    async act({id, actor, notes}) {
      if (id !== 'slip') return;
      if (!(await api.janusBonus(1))) {
        notes.push(`${label(actor)} ${L('catches the fall. All bonds are gone.', 'fängt sich ab. Alle Bindungen sind gelöst.')}`);
        return;
      }
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
      notes.push(`${label(actor)}: ${pain(rolled)}. ${L('All bonds are gone.', 'Alle Bindungen sind gelöst.')}`);
    }
  });

  if (api.gear?.environment) {
    const env = api.gear.environment;
    env('Monströser Urwald', {note: () => L('Monströser Urwald: at the start of every round an elixir die for each hunter – a level of outer damage, inner damage, impediment or penalty, or nothing on a 3.', 'Monströser Urwald: zu Beginn jeder Runde ein Elixierwürfel für jeden Jäger – eine Stufe äußerer Schaden, innerer Schaden, Lähmung oder Malus, bei einer 3 nichts.'), start: (value, notes) => jungle(notes)});
    env('Dämonisches Walzwerk', {note: () => L('Dämonisches Walzwerk: at the start of every round each hunter with 2 or more impediment levels takes 2 pain damage per level.', 'Dämonisches Walzwerk: zu Beginn jeder Runde erleidet jeder Jäger mit 2 oder mehr Lähmungsstufen 2 Schmerzschaden pro Stufe.')});
    env('Friedhof der versunkenen Seelen', {note: () => L('Friedhof der versunkenen Seelen: at the start of every round an elixir die for each hunter says what the wrecks do to them.', 'Friedhof der versunkenen Seelen: zu Beginn jeder Runde sagt ein Elixierwürfel für jeden Jäger, was die Wracks ihm antun.'), start: (value, notes) => wrecks(notes)});
    env('Geister der Toten', {note: () => L('Geister der Toten: at every Ini 0 each hunter takes mind damage equal to the round; a free Geistesstärke roll from the action panel takes it down.', 'Geister der Toten: in jeder Ini 0 erleidet jeder Jäger Geistschaden in Höhe der Runde; eine freie Geistesstärke-Probe aus der Aktionsleiste senkt ihn.')});
    env('Stürmische See', {note: () => L('Stürmische See: attacks and defences at −5 (a box in the roll dialog makes it −3 below deck); an Akrobatik test for everyone at every Ini 0.', 'Stürmische See: Angriffe und Abwehr mit −5 (ein Kästchen im Würfeldialog macht daraus −3 unter Deck); in jeder Ini 0 eine Akrobatik-Probe für alle.')});
    env('Schieflage', {note: () => L('Schieflage: at every Ini 0 hunters and leaders roll Akrobatik or slide; the hunters have a button for the fall.', 'Schieflage: in jeder Ini 0 würfeln Jäger und Anführer Akrobatik oder rutschen ab; die Jäger haben einen Knopf für den Sturz.')});
  }

  /* ------------------------------------------------------------------ */
  /*  Treasures and artefacts                                             */
  /* ------------------------------------------------------------------ */

  // --- Wahrer Jolly Roger: whoever fights under it accepts its aura for the fight
  P('Wahrer Jolly Roger', {
    actions: ({combat}) => (fight(combat) && !groupEffect('§Jolly Roger') ? {id: 'hoist', label: L('fight under the true Jolly Roger', 'unter dem wahren Jolly Roger kämpfen'), cost: {}, hint: L('a relevant fight on board: every hunter may accept its aura', 'ein relevanter Kampf an Bord: jeder Jäger darf seine Aura annehmen')} : null),
    async act({id, notes}) {
      if (id !== 'hoist' || groupEffect('§Jolly Roger')) return;
      await E.addCombatEffect({name: '§Jolly Roger'});
      notes.push(L('The flag flies. Every hunter can accept its aura from the action panel: 1 Corruption, +3 on attacks and immunity against one lasting influence for this fight.', 'Die Flagge weht. Jeder Jäger kann ihre Aura in der Aktionsleiste annehmen: 1 Verderbnis, +3 auf Angriffe und Immunität gegen einen anhaltenden Einfluss für diesen Kampf.'));
    }
  });
  P('§Jolly Roger', {
    actions: ({actor, combat}) => (fight(combat) && !E.hasEffect(actor, '§Aura des Jolly Roger') ? ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'].map((type) => ({
      id: type, label: `${L('accept the aura – immune to', 'Aura annehmen – immun gegen')} ${influence(type)}`, cost: {}, hint: L('costs 1 Corruption; +3 on all attack rolls until the fight ends', 'kostet 1 Verderbnis; +3 auf alle Angriffsproben bis zum Ende des Kampfes')
    })) : null),
    async act({id, actor, notes}) {
      if (!['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'].includes(id) || E.hasEffect(actor, '§Aura des Jolly Roger')) return;
      const has = num(actor.system?.vitiation?.value);
      await actor.update({'system.vitiation.value': has + 1});
      await E.addEffect(actor, '§Aura des Jolly Roger', {value: id});
      notes.push(`${label(actor)}: ${L('Corruption', 'Verderbnis')} ${has} → ${has + 1}; +3 ${L('on attacks, immune to', 'auf Angriffe, immun gegen')} ${influence(id)}.`);
    }
  });
  P('§Aura des Jolly Roger', {
    rollBonus: ({mode}) => (mode === 'attack' ? 3 : 0),
    preDamage({side, ctx, actor, attack}) {
      if (side !== 'target') return;
      const type = effectOf(actor, '§Aura des Jolly Roger')?.value;
      attack.effects = (attack.effects ?? []).filter((e) => e.type !== type);
      if (ctx.kind === 'opposed') ctx.opposedEffects = (ctx.opposedEffects ?? [ctx.effect]).filter((e) => e && e.type !== type);
    }
  });

  // --- Kairouane-Machete: grows with every wound it deals, and feeds on its wielder
  const machete = (actor) => effectOf(actor, '§Kairouane-Machete');
  P('Kairouane-Machete', {
    options: ({mode, skillName}) => (mode === 'attack' && ['Schwerter', 'Säbel'].includes(skillName)
      ? {id: 'Kairouane-Machete', label: 'Kairouane-Machete', cost: {}, max: 1, hint: L('+1 base damage for every wound it has dealt this fight (up to +5); a hit costs you that much mind damage', '+1 Grundschaden für jede Wunde, die sie in diesem Kampf geschlagen hat (bis +5); ein Treffer kostet dich ebenso viel Geistschaden')} : null),
    preDamage({side, ctx, actor, opts, notes}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.['Kairouane-Machete'])) return;
      ctx.extra ??= {};
      ctx.extra.machete ??= num(machete(actor)?.value);
      if (ctx.extra.machete > 0) {
        opts.bonusDamage = num(opts.bonusDamage) + ctx.extra.machete;
        notes.push(`${name('Kairouane-Machete')}: +${ctx.extra.machete} ${L('damage', 'Schaden')}`);
      }
    },
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'attacker' || !num(ctx.dialog?.options?.['Kairouane-Machete']) || !result.hit || !first('machete')) return;
      const bonus = num(ctx.extra?.machete);
      const state = actor.getFlag('hexxen-automation', 'machete') ?? {fights: 0, tainted: false};
      let taint = false;
      if (!machete(actor) && game.combat?.started) {
        state.fights = num(state.fights) + 1;
        if (state.fights >= 2 && !state.tainted) taint = true;
      }
      if (bonus > 0) {
        await api.damage(actor, bonus, {type: 'mind'});
        notes.push(`${name('Kairouane-Machete')}: ${label(actor)} ${mind(bonus)}`);
      }
      const to = num(result.total) > 0 ? Math.min(5, bonus + 1) : bonus;
      if (game.combat?.started) await E.addEffect(actor, '§Kairouane-Machete', {value: to});
      if (to >= 3 && !state.tainted) taint = true;
      if (taint) {
        state.tainted = true;
        const has = num(actor.system?.vitiation?.value);
        await actor.update({'system.vitiation.value': has + 1});
        notes.push(`${name('Kairouane-Machete')}: ${L('the spirit in the blade has you now – Corruption', 'der Geist in der Klinge hat dich jetzt – Verderbnis')} ${has} → ${has + 1}`);
      }
      await actor.setFlag('hexxen-automation', 'machete', state);
    }
  });

  P('Ahnen-Hamáka', {
    actions: ({actor, combat}) => (!fight(combat) && num(actor.system?.resources?.segnungen) > 0
      ? {cost: {segnungen: 1}, hint: L('before sleeping: the ancestors grant 2 LP more, wherever you rest (the night itself heals like one in an inn)', 'vor dem Schlafen: die Ahnen schenken 2 Lep mehr, gleich wo du ruhst (die Nacht selbst heilt wie in einer Herberge)')} : null),
    async act({actor, notes}) {
      notes.push(`${label(actor)}: +${await api.heal(actor, 2)} ${L('LP', 'Lep')}`);
    }
  });
}
