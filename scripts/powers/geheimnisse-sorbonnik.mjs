/**
 * Geheimnisse der Sorbonnik (second edition, GM book): the charges (Ladungs-Punkte) of constructs with every trait
 * and power that feeds on them, the other new enemy traits and powers of the appendix, the three environment
 * effects with their group tests, and the two drugs of the Faust-Gesellschaft.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 *
 * Charges are kept in the effect "§Ladung" on the creature: {value: charges, used: charges already used this round}.
 * A charge can serve one effect per round and is not used up. With Ladungszauberei the unused charges of the round
 * sit in the creature's Hex ("§Ladungshex" remembers how many), so every Hex-priced button works with them; what
 * is left of them is taken out again at Ini 0. Hex changed by hand on the sheet is not seen by this bookkeeping.
 *
 * Simplifications:
 * - A bonus on an enemy's attack (Vorteilhafte Position, Ziel markieren) is rolled as that many extra HeXXen dice.
 * - Ladungsexplosion hits the hunter whose melee attack brought the creature down; other bound hunters by hand.
 * - Überladung follows the stat blocks (5 pain damage per charge above the fifth; the description says 3).
 */
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const CHARGE_TRAITS = ['Aufladung', 'Start-Ladung', 'StartLadung', 'Überladung', 'Ladungszauberei', 'Ladungsexplosion', 'Selbstreparatur', 'Ladungsbogen'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerGeheimnisseSorbonnik(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const G = api.gear;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const isNpc = (actor) => isMob(actor) || isLeader(actor);
  const fight = (combat) => !!combat?.started;
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const resource = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const firstNumber = (text, fallback = 0) => Number(String(text ?? '').match(/(\d+)/)?.[1] ?? fallback);
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const traitOf = (actor, traitName) => (isNpc(actor) ? A.npcProfile(actor).traits.find((tr) => base(tr.name) === traitName) : null);
  const hasTrait = (actor, traitName) => !!traitOf(actor, traitName);
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const needTargets = (notes) => notes.push(L('Target the hunter first, then press the button again.', 'Erst den Jäger als Ziel markieren, dann den Knopf noch einmal drücken.'));
  const jz = () => Math.max(1, api.combatants().hunters.length);
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const setGroupEffect = (effectName, change) => E.updateCombatEffects((list) => list.flatMap((e) => {
    if (e.name !== effectName) return [e];
    const next = change(e);
    return next ? [next] : [];
  }));
  /** group effects speak once per trigger: through the first hunter of the fight */
  const speaker = (actor) => api.combatants().hunters[0]?.uuid === actor?.uuid;

  /* ------------------------------------------------------------------ */
  /*  Charges                                                             */
  /* ------------------------------------------------------------------ */

  const chargeData = (actor) => E.effectsOf(actor).find((e) => e.name === '§Ladung') ?? null;
  const charges = (actor) => num(chargeData(actor)?.value);
  const usedNow = (actor) => num(chargeData(actor)?.used);
  const free = (actor) => Math.max(0, charges(actor) - usedNow(actor));
  const tempHex = (actor) => E.effectValue(actor, '§Ladungshex');
  const unlimited = (actor) => hasTrait(actor, 'Überladung') || !!groupEffect('§Sorbonnik-Werkstatt');
  const setCharge = (actor, value, used) => E.addEffect(actor, '§Ladung', {value: Math.max(0, num(value)), used: Math.max(0, Math.min(num(value), num(used)))});

  /** Ladungszauberei: the charges not yet used this round are part of the creature's Hex. */
  async function syncHex(actor) {
    const want = isLeader(actor) && hasTrait(actor, 'Ladungszauberei') && !actor.statuses?.has('dead') ? free(actor) : 0;
    const have = tempHex(actor);
    if (want === have) return;
    await actor.update({'system.hex': Math.max(0, num(actor.system?.hex) + want - have)});
    if (want > 0) await E.addEffect(actor, '§Ladungshex', {value: want});
    else await E.removeEffect(actor, '§Ladungshex');
  }
  async function addCharge(actor, n) {
    const before = charges(actor);
    const to = n < 0 ? Math.max(0, before + n) : Math.max(before, Math.min(unlimited(actor) ? 99 : 5, before + n));
    await setCharge(actor, to, usedNow(actor));
    await syncHex(actor);
    return to - before;
  }
  /** Use charges for an effect of this round. Returns how many were free to use. */
  async function useCharges(actor, n) {
    const used = Math.max(0, Math.min(num(n), free(actor)));
    if (used > 0) {
      await setCharge(actor, charges(actor), usedNow(actor) + used);
      await syncHex(actor);
    }
    return used;
  }
  const ensure = async (actor) => {
    if (!chargeData(actor)) await setCharge(actor, 0, 0);
  };
  const chargeLine = (actor) => `${label(actor)}: ${charges(actor)} ${L('charges', 'Ladungen')}${usedNow(actor) ? ` (${free(actor)} ${L('free this round', 'in dieser Runde frei')})` : ''}`;

  // every creature that works with charges carries the effect from the start of the fight
  for (const trait of CHARGE_TRAITS) {
    P(trait, {
      async combatStart({actor, item, notes}) {
        if (!isNpc(actor)) return;
        await ensure(actor);
        if (trait === 'Start-Ladung' || trait === 'StartLadung') {
          await addCharge(actor, firstNumber(textOf(item), 1));
          notes.push(chargeLine(actor));
        }
        await syncHex(actor);
      }
    });
  }

  P('§Ladung', {
    // Ini 0: charges paid as Hex and not spent go, Aufladung charges up, Überladung burns, the new round is free
    async ini0({actor, notes}) {
      if (!isNpc(actor) || actor.statuses?.has('dead')) return;
      const left = Math.min(tempHex(actor), num(actor.system?.hex));
      if (tempHex(actor) > 0) {
        if (left > 0) await actor.update({'system.hex': num(actor.system.hex) - left});
        await E.removeEffect(actor, '§Ladungshex');
      }
      await setCharge(actor, charges(actor), 0);
      const up = traitOf(actor, 'Aufladung');
      // "Ini 0: +1 Ladung, bis max. 5": the number after the plus sign
      const gain = (up ? Number(String(up.text).match(/\+\s*(\d+)/)?.[1] ?? 1) : 0) + (groupEffect('§Sorbonnik-Werkstatt') ? 1 : 0);
      if (gain > 0) await addCharge(actor, gain);
      const over = unlimited(actor) ? charges(actor) - 5 : 0;
      if (over > 0) {
        await api.damage(actor, over * 5, {type: 'pain'});
        notes.push(`${label(actor)} – ${name('Überladung')}: ${pain(over * 5)}`);
      }
      await syncHex(actor);
      if (charges(actor) > 0 || gain > 0) notes.push(chargeLine(actor));
    },
    // "+ Ladungsmacht": every free charge adds 1 damage to this attack
    async preDamage({side, ctx, actor, attack, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack') return;
      if (!(attack.effects ?? []).some((e) => /^\+?\s*ladungsmacht/i.test(String(e.text ?? e.name ?? '')))) return;
      // used once per attack; the number is kept when the result is worked out again
      ctx.extra ??= {};
      if (ctx.extra.ladungsmacht === undefined) ctx.extra.ladungsmacht = await useCharges(actor, free(actor));
      const bonus = num(ctx.extra.ladungsmacht);
      if (bonus < 1) return;
      opts.bonusDamage += bonus;
      notes.push(`${name('Ladungsmacht')}: +${bonus} ${L('damage', 'Schaden')}`);
    },
    async defeated({actor, ctx, attackerActor, notes}) {
      await syncHex(actor);
      if (!hasTrait(actor, 'Ladungsexplosion') || charges(actor) < 1) return;
      const n = charges(actor);
      let text = `${label(actor)} – ${name('Ladungsexplosion')}: ${L(`${n} blood dice of pain damage for every hunter bound to it`, `${n} Blutwürfel Schmerzschaden für jeden an ihn gebundenen Jäger`)}`;
      if (A.isHunter(attackerActor) && ctx?.kind === 'attack' && ctx.ranged === false) {
        const rolled = await api.bloodDice(n);
        if (rolled > 0) await api.damage(attackerActor, rolled, {type: 'pain'});
        text += `. ${label(attackerActor)}: ${pain(rolled)}${L(' – the others by hand', ' – die anderen von Hand')}`;
      }
      notes.push(text);
    }
  });

  P('§Ladungshex', {
    // Hex was paid through a button: charges go first, and a charge paid as Hex is used for this round
    async hexPaid({actor, amount}) {
      const fromCharges = Math.min(num(amount), tempHex(actor), free(actor));
      if (fromCharges < 1) return;
      await setCharge(actor, charges(actor), usedNow(actor) + fromCharges);
      const left = tempHex(actor) - fromCharges;
      if (left > 0) await E.addEffect(actor, '§Ladungshex', {value: left});
      else await E.removeEffect(actor, '§Ladungshex');
    }
  });

  const perCharge = (actor, id, text) => Array.from({length: Math.min(5, free(actor))}, (_, i) => ({
    id: `${id}:${i + 1}`, label: `${i + 1} ${L(i ? 'charges' : 'charge', i ? 'Ladungen' : 'Ladung')}: ${text(i + 1)}`, cost: {}, max: 1
  }));
  const noCharge = (actor) => ({id: 'none', label: L(`no free charge (${charges(actor)} in store)`, `keine freie Ladung (${charges(actor)} im Vorrat)`), cost: {}, max: 1});

  P('Selbstreparatur', {
    uses: ({actor}) => (free(actor) > 0 ? perCharge(actor, 'repair', (n) => `+${n * 5} ${L('LP', 'Lep')}`) : noCharge(actor)),
    async react({id, actor, notes}) {
      const used = await useCharges(actor, num(String(id).split(':')[1]));
      if (used < 1) return;
      notes.push(`${label(actor)}: +${await api.heal(actor, used * 5)} ${L('LP', 'Lep')}. ${chargeLine(actor)}`);
    }
  });

  P('Ladungsbogen', {
    uses: ({actor}) => (free(actor) > 0 ? perCharge(actor, 'arc', (n) => `${pain(n * 3)}${L(', may be dodged', ', ausweichbar')}`) : noCharge(actor)),
    async react({id, actor, targets, message, notes}) {
      const hunter = hunterTargets(targets)[0];
      if (!hunter) return needTargets(notes);
      const used = await useCharges(actor, num(String(id).split(':')[1]));
      if (used < 1) return undefined;
      // dodging takes one point off per success: a comparative roll against three "successes" per charge
      const effect = {type: 'pain', value: 1, per: 1, text: L('1 pain damage per point left', '1 Schmerzschaden pro verbleibendem Punkt')};
      await api.engage(message, {kind: 'opposed', name: 'Ladungsbogen', skill: 'Ausweichen', successes: used * 3, effect, opposedEffects: [effect], effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: false, hexCost: 0, extra: {}, notes: []}, actor, [hunter.uuid]);
      notes.push(`${label(hunter)}: ${L(`up to ${used * 3} pain damage, each success on Ausweichen takes one off.`, `bis zu ${used * 3} Schmerzschaden, jeder Erfolg auf Ausweichen zieht einen ab.`)} ${chargeLine(actor)}`);
      return undefined;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Other traits and powers                                             */
  /* ------------------------------------------------------------------ */

  const massAura = async ({actor, item, notes}) => {
      const {mobs, hunters} = api.combatants();
      const crowd = mobs.filter((m) => m.name === actor.name && hasTrait(m, 'Massenaura'));
      // every creature of the kind has the trait: the first one speaks for all of them
      if (crowd[0]?.uuid !== actor.uuid) return;
      const levels = Math.floor(crowd.length / Math.max(1, hunters.length));
      if (levels < 1) return;
      const text = textOf(item);
      const type = /äu(?:ß|ss)er|outer/i.test(text) ? 'outerDamage' : (/inner/i.test(text) ? 'innerDamage' : (/lähm|paraly/i.test(text) ? 'impediment' : 'penaltyLevel'));
      for (const hunter of hunters) await api.addInfluence(hunter, type, levels);
      notes.push(`${label(actor)} – ${name('Massenaura')}: ${levels} × ${influence(type)} ${L('for every hunter', 'für jeden Jäger')} (${crowd.length} ${L('mobs', 'Bandengegner')})`);
  };
  // once a round, in the mobs' phase: applied when the round begins
  P('Massenaura', {combatStart: massAura, roundStart: massAura});

  P('Verankern', {
    uses: ({actor}) => (E.hasEffect(actor, '§Verankert')
      ? {id: 'release', label: L('release the anchor', 'Verankerung lösen'), cost: {}, max: 1}
      : {id: 'anchor', label: L('anchor: armour +2, immune to penalty levels', 'verankern: Pw +2, immun gegen Malusstufen'), cost: {}, max: 1}),
    async react({id, actor, notes}) {
      if (id === 'release') {
        await E.removeEffect(actor, '§Verankert');
        notes.push(`${label(actor)}: ${L('the anchor is released.', 'die Verankerung ist gelöst.')}`);
        return;
      }
      if (E.hasEffect(actor, '§Verankert')) return;
      if (isLeader(actor)) await actor.update({'system.armorValue': num(actor.system.armorValue) + 2});
      await E.addEffect(actor, '§Verankert', {value: 'penaltyLevel', restore: isLeader(actor) ? {path: 'system.armorValue', delta: -2} : undefined});
      notes.push(`${label(actor)}: ${L('anchored – armour +2, immune to penalty levels, it can neither move nor be moved.', 'verankert – Pw +2, immun gegen Malusstufen, er kann sich nicht bewegen und nicht bewegt werden.')}`);
    }
  });

  /** bonus dice on an enemy's roll: rolled once per attack and kept in the context when the result is worked out again */
  const bonusDice = async (dice) => ({dice, successes: (await api.hexxenPool(dice)).successes});

  P('Vorteilhafte Position', {
    uses: ({actor}) => (E.effectValue(actor, '§Vorteilhafte Position') > 0
      ? {id: 'none', label: L(`still +${E.effectValue(actor, '§Vorteilhafte Position')}: not yet`, `noch +${E.effectValue(actor, '§Vorteilhafte Position')}: noch nicht`), cost: {}, max: 1}
      : {id: 'take', label: L('+5 on the next attack', '+5 auf den nächsten Angriff'), cost: {}, max: 1, hint: L('one less with every further attack', 'mit jedem weiteren Angriff einer weniger')}),
    async react({id, actor, notes}) {
      if (id !== 'take') return;
      await E.addEffect(actor, '§Vorteilhafte Position', {value: 5});
      notes.push(`${label(actor)}: ${L('+5 on its next attack, then +4, +3 …', '+5 auf seinen nächsten Angriff, danach +4, +3 …')}`);
    }
  });
  P('§Vorteilhafte Position', {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack') return;
      ctx.extra ??= {};
      if (!ctx.extra.vorteil) {
        const bonus = E.effectValue(actor, '§Vorteilhafte Position');
        if (bonus < 1) return;
        ctx.extra.vorteil = await bonusDice(bonus);
        if (bonus > 1) await E.addEffect(actor, '§Vorteilhafte Position', {value: bonus - 1});
        else await E.removeEffect(actor, '§Vorteilhafte Position');
      }
      attack.successes = num(attack.successes) + num(ctx.extra.vorteil.successes);
      notes.push(`${name('Vorteilhafte Position')}: +${num(ctx.extra.vorteil.dice)} ${L('dice', 'Würfel')}, +${num(ctx.extra.vorteil.successes)} ${L('successes', 'Erfolge')}`);
    }
  });

  const markOf = (actor) => E.effectsOf(actor).find((e) => e.name === '§Zielmarkierung') ?? null;
  P('Ziel markieren', {
    uses: () => ({id: 'mark', label: L('mark the targeted hunter', 'den markierten Jäger zum Ziel erklären'), cost: {}, max: 3, hint: L('attacks and powers against that hunter alone: +1, then +2 … up to +5', 'Angriffe und Kräfte allein gegen diesen Jäger: +1, dann +2 … bis +5')}),
    async react({actor, targets, notes}) {
      const hunter = hunterTargets(targets)[0];
      if (!hunter) return needTargets(notes);
      await E.addEffect(actor, '§Zielmarkierung', {target: hunter.uuid, value: 0});
      notes.push(`${label(actor)} ${L('has marked', 'hat')} ${label(hunter)}${L('.', ' markiert.')}`);
      return undefined;
    }
  });
  P('§Zielmarkierung', {
    async preDamage({side, ctx, actor, targetActor, attack, notes}) {
      const mark = markOf(actor);
      if (side !== 'attacker' || !mark || mark.target !== targetActor?.uuid) return;
      ctx.extra ??= {};
      if (!ctx.extra.zielmarke) {
        const bonus = Math.min(5, num(mark.value) + 1);
        ctx.extra.zielmarke = await bonusDice(bonus);
        await E.addEffect(actor, '§Zielmarkierung', {target: mark.target, value: bonus});
      }
      attack.successes = num(attack.successes) + num(ctx.extra.zielmarke.successes);
      notes.push(`${name('Ziel markieren')}: +${num(ctx.extra.zielmarke.dice)} ${L('dice', 'Würfel')}, +${num(ctx.extra.zielmarke.successes)} ${L('successes', 'Erfolge')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Sabotierbar: melee attacks with Handwerken, from every hunter's panel */
  /* ------------------------------------------------------------------ */

  P('Sabotierbar', {
    async combatStart({actor}) {
      if (isNpc(actor) && !groupEffect('§Sabotage')) await E.addCombatEffect({name: '§Sabotage'});
    }
  });
  // the roll is Handwerken, so the weapon skill's own rating does not matter: every melee weapon is offered
  const meleeSkills = (actor) => [...(actor.items ?? [])].filter((i) => i.type === 'skill' && MELEE.includes(i.name));
  P('§Sabotage', {
    actions: ({actor, combat}) => (fight(combat) && api.combatants().npcs.some((n) => hasTrait(n, 'Sabotierbar')) ? meleeSkills(actor).map((skill) => ({
      id: skill.name, label: `${L('sabotage with', 'Sabotage mit')} ${name(skill.name)}`, cost: {ap: num(skill.system?.ap)}, roll: 'Handwerken', needs: 'npc',
      hint: L('a melee attack on a construct that can be sabotaged, rolled with Handwerken (someone needs tools): the weapon\'s damage, and every esprit star takes 1 off its armour instead of counting towards a success', 'ein Nahkampfangriff auf ein sabotierbares Konstrukt, gewürfelt mit Handwerken (jemand braucht Werkzeug): der Schaden der Waffe, und jeder Espritstern senkt seinen Pw um 1, statt zu einem Erfolg beizutragen')
    })) : null),
    async act({id, actor, targets, successes, esprit, ctx, notes}) {
      const foe = (targets ?? []).find((a) => hasTrait(a, 'Sabotierbar') && !a.statuses?.has('dead'));
      const skill = meleeSkills(actor).find((s) => s.name === id);
      if (!foe || !skill) {
        notes.push(L('Target a construct with Sabotierbar.', 'Ein Konstrukt mit Sabotierbar als Ziel markieren.'));
        return;
      }
      const stars = Math.max(0, num(esprit));
      const hits = Math.max(0, num(successes) - (ctx?.espritUsed ? 0 : Math.floor(stars / 2)));
      const cut = isLeader(foe) ? Math.min(stars, num(foe.system.armorValue)) : 0;
      if (cut > 0) {
        const total = E.effectValue(foe, '§Sabotiert') + cut;
        await foe.update({'system.armorValue': num(foe.system.armorValue) - cut});
        await E.addEffect(foe, '§Sabotiert', {value: total, restore: {path: 'system.armorValue', delta: total}});
      }
      await api.resolve(null, {kind: 'attack', name: skill.name, successes: hits, baseDamage: num(skill.system?.schaden), damageType: 'normal', ranged: false, effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: true, apCost: num(skill.system?.ap), extra: {},
        notes: [`${name('Sabotierbar')}: ${stars} ${L('esprit stars', 'Espritsterne')}, ${L('armour', 'Pw')} −${cut}`]}, actor, foe, {defense: 0});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // the GM switches them on from a card; the card comes up at the start of a fight when a creature names one.
  // Other packs add theirs with api.gear.environment(name, {value, note, start}).
  const ENV = {};
  const environment = (envName, {value = 0, note, start = null}) => {
    ENV[envName] = {value, note, start};
  };
  /** every environment effect the packs know */
  environment.names = () => Object.keys(ENV);
  /** the ones the hunters have ended in this fight: they do not come back */
  environment.ended = () => groupEffect('§Umgebung beendet')?.list ?? [];
  /**
   * Switch one on: from the GM card, or by a power that changes the place. `text` is the line that named it
   * ("Horde (Jz x 2 Wölfe)"), `by` the creature it belongs to. Returns false when it is unknown or already running.
   */
  environment.start = async (id, notes, {text = '', by = null} = {}) => {
    if (!ENV[id] || groupEffect(`§${id}`)) return false;
    const value = typeof ENV[id].value === 'function' ? await ENV[id].value(text) : ENV[id].value;
    await E.addCombatEffect({name: `§${id}`, value, progress: 0, text: String(text ?? ''), by: by?.uuid ?? null});
    notes.push(ENV[id].note(value, String(text ?? '')));
    // what the effect does the moment it begins
    if (ENV[id].start) await ENV[id].start(value, notes, String(text ?? ''));
    return true;
  };
  /** Switch one off. `byHunters` remembers that the hunters ended it. */
  environment.stop = async (id, {byHunters = false} = {}) => {
    const list = [...new Set([...environment.ended(), ...(byHunters ? [id] : [])])];
    await E.updateCombatEffects((effects) => [
      ...effects.filter((e) => e.name !== `§${id}` && e.name !== '§Umgebung beendet'),
      ...(list.length ? [{name: '§Umgebung beendet', list}] : [])
    ]);
  };
  G.environment = environment;
  environment('Seelenlichtfänger', {note: () => L('Seelenlichtfänger: every use of CP costs 1 more (taken automatically) and a hunter can use at most 10 CP. The hunters can destroy it from their action panel.', 'Seelenlichtfänger: jede Kp-Anwendung kostet 1 mehr (wird automatisch abgezogen), und ein Jäger kann höchstens 10 Kp nutzen. Die Jäger können ihn über ihr Aktionsfenster zerstören.')});
  environment('Seelenfallenbetrieb', {value: 6, note: () => L('Seelenfallenbetrieb: at every Ini 0 you place 6 levels of mobs. The hunters can throttle it from their action panel.', 'Seelenfallenbetrieb: in jeder Ini-0-Phase stellst du 6 Stufen Bandengegner auf. Die Jäger können ihn über ihr Aktionsfenster eindämmen.')});
  environment('Sorbonnik-Werkstatt', {note: () => L('Sorbonnik-Werkstatt: at Ini 0 every hunter who uses CP gains 1 and every construct with charges gains 1 more; all constructs count as having Überladung. The hunters can look for the source from their action panel.', 'Sorbonnik-Werkstatt: in Ini 0 erhält jeder Jäger mit Kp 1 Kp und jedes Konstrukt mit Ladungen 1 Ladung zusätzlich; alle Konstrukte gelten als überladen. Die Jäger können über ihr Aktionsfenster die Quelle suchen.')});
  const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = (text) => Object.keys(ENV).filter((env) => new RegExp(`(^|[^A-Za-zÄÖÜäöüß-])${escapeRe(env)}(?![A-Za-zÄÖÜäöüß])`).test(String(text).replace(/BdR\s?\d?/g, ' ')));
  environment.namedIn = names;
  const offered = (text) => names(text).filter((env) => !groupEffect(`§${env}`));
  for (const trait of ['Typische Umgebungseffekte', 'Typischer Umgebungseffekt']) {
    P(trait, {
      // one button per effect: it switches the effect on, and off again when the story ends it
      uses: ({text}) => names(text).map((env) => ({id: env, label: `${L('switch on / off', 'ein- / ausschalten')}: ${name(env)}`, cost: {}, max: 9})),
      async react({id, actor, text, notes}) {
        if (!ENV[id]) return;
        if (groupEffect(`§${id}`)) {
          await environment.stop(id);
          notes.push(`${name(id)}: ${L('switched off.', 'ausgeschaltet.')}`);
          return;
        }
        await environment.start(id, notes, {text, by: actor});
      },
      async combatStart({actor, item, combat}) {
        const text = textOf(item);
        if (!isNpc(actor) || !offered(text).length || combat?.getFlag('hexxen-automation', 'envOffered')) return;
        await combat?.setFlag('hexxen-automation', 'envOffered', true);
        await ChatMessage.create({content: `<b>${trait}:</b> ${text}`, speaker: ChatMessage.getSpeaker({actor}), whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
      }
    });
  }

  /** a group test: every hunter adds the successes of a 2-AP roll */
  const groupTest = (roll, hint) => ({combat}) => (fight(combat) ? {id: 'test', label: L('group test', 'Sammelprobe'), cost: {ap: 2}, roll, hint} : null);

  P('§Seelenlichtfänger', {
    actions: groupTest('Handwerken', L('destroy the Seelenlichtfänger: the group needs three successes per hunter', 'den Seelenlichtfänger zerstören: die Gruppe braucht drei Erfolge pro Jäger')),
    async act({id, successes, notes}) {
      const effect = groupEffect('§Seelenlichtfänger');
      if (id !== 'test' || !effect) return;
      const progress = num(effect.progress) + Math.max(0, num(successes));
      if (progress >= jz() * 3) {
        await setGroupEffect('§Seelenlichtfänger', () => null);
        notes.push(L('The Seelenlichtfänger is destroyed: the environment effect ends.', 'Der Seelenlichtfänger ist zerstört: der Umgebungseffekt endet.'));
      } else {
        await setGroupEffect('§Seelenlichtfänger', (e) => ({...e, progress}));
        notes.push(`${progress} / ${jz() * 3} ${L('successes', 'Erfolge')}`);
      }
    },
    roundStart({actor, notes}) {
      if (speaker(actor)) notes.push(`${name('Seelenlichtfänger')}: ${L('CP costs +1, at most 10 CP per hunter.', 'Kp-Kosten +1, höchstens 10 Kp pro Jäger.')}`);
    },
    // a hunter switched his own machine off: it stops at the next Ini 0
    async ini0({actor}) {
      if (speaker(actor) && groupEffect('§Seelenlichtfänger')?.ending) await setGroupEffect('§Seelenlichtfänger', () => null);
    }
  });

  P('§Seelenfallenbetrieb', {
    actions: groupTest(['Handwerken', 'Akademisches Wissen'], L('throttle the soul trap: every full set of successes equal to the number of hunters means one mob level less per round', 'die Seelenfalle eindämmen: je Jz Gesamterfolge wird pro Runde eine Bandenstufe weniger aufgestellt')),
    async act({id, successes, notes}) {
      const effect = groupEffect('§Seelenfallenbetrieb');
      if (id !== 'test' || !effect) return;
      const total = num(effect.progress) + Math.max(0, num(successes));
      const levels = Math.max(0, num(effect.value) - Math.floor(total / jz()));
      if (levels < 1) {
        await setGroupEffect('§Seelenfallenbetrieb', () => null);
        notes.push(L('The soul trap is shut down: the environment effect ends.', 'Die Seelenfalle ist stillgelegt: der Umgebungseffekt endet.'));
      } else {
        await setGroupEffect('§Seelenfallenbetrieb', (e) => ({...e, value: levels, progress: total % jz()}));
        notes.push(`${levels} ${L('mob levels per round are left', 'Bandenstufen pro Runde bleiben')} (${total % jz()} / ${jz()} ${L('towards the next', 'bis zur nächsten')})`);
      }
    },
    ini0({actor, notes}) {
      const effect = groupEffect('§Seelenfallenbetrieb');
      if (speaker(actor) && effect) notes.push(`${name('Seelenfallenbetrieb')}: ${L(`place ${num(effect.value)} levels of mobs.`, `stelle ${num(effect.value)} Stufen Bandengegner auf.`)}`);
    }
  });

  P('§Sorbonnik-Werkstatt', {
    actions: groupTest('Handwerken', L('find and switch off the source: the group needs three successes per hunter', 'die Quelle finden und ausschalten: die Gruppe braucht drei Erfolge pro Jäger')),
    async act({id, successes, notes}) {
      const effect = groupEffect('§Sorbonnik-Werkstatt');
      if (id !== 'test' || !effect) return;
      const progress = num(effect.progress) + Math.max(0, num(successes));
      if (progress < jz() * 3) {
        await setGroupEffect('§Sorbonnik-Werkstatt', (e) => ({...e, progress}));
        notes.push(`${progress} / ${jz() * 3} ${L('successes', 'Erfolge')}`);
        return;
      }
      await setGroupEffect('§Sorbonnik-Werkstatt', () => null);
      for (const npc of api.combatants().npcs) if (charges(npc) > 0) await addCharge(npc, -charges(npc));
      notes.push(L('The source is off: every construct loses its charges.', 'Die Quelle ist ausgeschaltet: alle Konstrukte verlieren ihre Ladungen.'));
    },
    // the constructs' extra charge is added with their own charging at Ini 0
    async ini0({actor, notes}) {
      if (groupEffect('§Sorbonnik-Werkstatt') && G.gainKp) await G.gainKp(actor, 1, notes, 'Sorbonnik-Werkstatt');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Drugs of the Faust-Gesellschaft                                     */
  /* ------------------------------------------------------------------ */

  const drug = (item, hint, effect) => P(item, {
    actions: ({actor, combat}) => (api.countItem(actor, item) > 0 ? [
      {id: 'self', label: L('take', 'einnehmen'), cost: fight(combat) ? {ap: 1} : {}, hint: `${hint} (${api.countItem(actor, item)}×)`},
      {id: 'give', label: L('give to the targeted hunter', 'dem markierten Jäger geben'), cost: fight(combat) ? {ap: 2} : {}, needs: 'hunter'}
    ] : null),
    async act({id, actor, targets, notes}) {
      const who = id === 'give' ? (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid) : actor;
      if (!who || !(await api.consume(actor, item))) {
        notes.push(L('None left.', 'Keines mehr vorhanden.'));
        return;
      }
      await effect(who, notes);
      const doses = E.effectValue(who, `§Dosen ${item}`);
      await E.addEffect(who, `§Dosen ${item}`, {value: doses + 1, keep: true});
      const malus = doses > 0 ? L(` at −${doses} (doses taken before)`, ` mit −${doses} (bisher eingenommene Dosen)`) : '';
      notes.push(`${label(who)}: ${L(`roll Geistesstärke${malus}. On a failure: addicted (Sucht).`, `Probe auf Geistesstärke${malus}. Bei Misserfolg: Sucht.`)}`);
    }
  });
  drug('Faust-Laudanum', L('all levels of inner and outer damage go, 1 buffer LP for each; risk of addiction', 'alle inneren und äußeren Schadensstufen verschwinden, je 1 Puffer-Lep dafür; Suchtgefahr'), async (who, notes) => {
    const levels = A.influenceLevels(who);
    const gone = num(levels.innerDamage) + num(levels.outerDamage);
    if (num(levels.innerDamage) > 0) await A.setInfluence(who, 'innerDamage', 0);
    if (num(levels.outerDamage) > 0) await A.setInfluence(who, 'outerDamage', 0);
    const buffer = gone > 0 ? await api.addBuffer(who, gone) : 0;
    notes.push(`${label(who)}: ${gone} ${L('damage levels gone', 'Schadensstufen abgebaut')}, +${buffer} ${L('buffer LP', 'Puffer-Lep')}`);
  });
  drug('Muscarit', L('Rage to the maximum; risk of addiction', 'Rage auf das Maximum; Suchtgefahr'), async (who, notes) => {
    notes.push(`${label(who)}: +${await api.gainResource(who, 'rage', 99)} ${resource('rage')}`);
  });
}
