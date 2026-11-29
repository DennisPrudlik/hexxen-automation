/**
 * The environment effects of the core rules (Buch der Regeln 2, appendix C).
 *
 * An environment effect is a group effect on the fight ("§Zauberwald"). The GM switches it on from the card that a
 * creature's line "Typischer Umgebungseffekt" brings up at the start of a fight, or a power does (Umgebung
 * verändern). Only mechanics are encoded here; the rule texts stay in the book.
 *
 * `environmentTools(api)` is what other packs use to write their own effects in the same way.
 *
 * Simplifications:
 * - Tests that the rules ask for "when a hunter does X" are buttons in the hunter's action panel; the penalty is
 *   built into the roll. Only attacks are noticed by themselves (Alchemistisches Labor).
 * - New mobs, a changed order of initiative, movement and who is bound to whom stay with the table: the card says
 *   what to do.
 * - Menschenmasse counts for attacks on leaders.
 */
import {DE} from '../const.mjs';

const RANGED = [...new Set([...DE.ranged, 'Bögen', 'Bogen'])];
const GUNS = ['Musketen', 'Muskete', 'Pistolen', 'Pistole'];
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "1 level" / "3 levels", "1 Stufe" / "3 Stufen" */
const lv = (n) => L(`${n} level${n === 1 ? '' : 's'}`, `${n} Stufe${n === 1 ? '' : 'n'}`);

/** Helpers for writing environment effects. */
export function environmentTools(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const isNpc = (actor) => isMob(actor) || isLeader(actor);
  const alive = (actor) => isNpc(actor) && !actor.statuses?.has('dead');
  const fight = (combat) => !!combat?.started;
  const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const levels = (actor) => A.influenceLevels(actor);
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const setGroupEffect = (effectName, change) => E.updateCombatEffects((list) => list.flatMap((e) => {
    if (e.name !== effectName) return [e];
    const next = change(e);
    return next ? [next] : [];
  }));
  const jz = () => Math.max(1, api.combatants().hunters.length);
  const hunters = () => api.combatants().hunters.filter((h) => num(h.system?.health?.value) > -11);
  const leaders = () => api.combatants().npcs.filter((n) => isLeader(n) && alive(n));
  /** group effects are powers of every hunter: what happens once per round hangs on the first of them */
  const leadHunter = (actor) => api.combatants().hunters[0]?.uuid === actor.uuid;
  const running = (envName) => groupEffect(`§${envName}`);
  /** the X of "Horde (X)" in the line that named the effect */
  const param = (envName) => String(running(envName)?.text ?? '').replace(/BdR\s?\d?/g, ' ')
    .match(new RegExp(`${escapeRe(envName)}\\s*\\(([^)]*)\\)`))?.[1]?.trim() ?? '';
  /** "Jz x 2 Wölfe" with four hunters: "8 Wölfe" */
  const counted = (text) => String(text ?? '').replace(/\bJz\s*([x×*+−–-])\s*(\d+)/g, (m, op, n) => {
    const v = api.rules.evalHunterFormula(`Jz ${op} ${n}`, jz());
    return v === null ? m : String(v);
  }).replace(/\bJz\b/g, String(jz()));
  const hasTrait = (actor, trait) => isNpc(actor) && A.npcProfile(actor).traits.some((tr) => String(tr.name ?? '').replace(/\s*\(.*$/, '').trim() === trait);
  const airborne = (actor) => isNpc(actor) && (hasTrait(actor, 'Flieger') || hasTrait(actor, 'Schweber') || A.npcProfile(actor).traits.some((tr) => tr.type === 'ethereal'));
  const byUuid = async (uuid) => {
    if (!uuid) return null;
    try {
      const doc = await fromUuid(uuid);
      return doc?.actor ?? doc ?? null;
    } catch (e) {
      return null;
    }
  };
  /** take AP from a hunter's current supply; returns what was taken */
  const loseAp = async (actor, n = 1) => {
    const now = ap(actor);
    const lost = Math.min(now, Math.max(0, num(n)));
    if (lost > 0) await actor.update({'system.encounter.ap.remaining': now - lost});
    return lost;
  };
  /** a blood die of pain damage, twice or more with `dice` */
  const bloodPain = async (actor, dice = 1) => {
    const rolled = await api.bloodDice(dice);
    if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
    return rolled;
  };
  const end = (envName, byHunters = true) => api.gear.environment.stop(envName, {byHunters});

  /**
   * The hunters end an effect together: every roll for 2 AP adds its successes until `need()` is reached.
   * `what` names the deed ("block the escape route"), `done` what the last roll achieves.
   */
  const quest = (envName, {skill, need, what, done, hint = null, cost = {ap: 2}}) => P(`§${envName}`, {
    actions: ({combat}) => (fight(combat) && running(envName)
      ? {id: `quest:${envName}`, label: `${what()} (${num(running(envName).progress)} / ${need()})`, cost, roll: skill, hint: hint ? hint() : L('group test: every roll adds its successes', 'Sammelprobe: jede Probe zählt ihre Erfolge dazu')} : null),
    async act({id, successes, notes}) {
      const effect = running(envName);
      if (id !== `quest:${envName}` || !effect) return;
      const progress = num(effect.progress) + Math.max(0, num(successes));
      if (progress >= need()) {
        await end(envName);
        notes.push(`${name(envName)}: ${done()} ${L('The environment effect ends.', 'Der Umgebungseffekt endet.')}`);
      } else {
        await setGroupEffect(`§${envName}`, (e) => ({...e, progress}));
        notes.push(`${name(envName)}: ${progress} / ${need()} ${L('successes', 'Erfolge')}`);
      }
    }
  });

  return {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, ap, influence, levels, pain, groupEffect, setGroupEffect, jz, hunters, leaders,
    leadHunter, running, param, counted, hasTrait, airborne, byUuid, loseAp, bloodPain, end, quest, env: api.gear.environment};
}

export function registerEnvironments(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, levels, pain, setGroupEffect, jz, hunters, leaders, leadHunter, running,
    param, counted, byUuid, loseAp, bloodPain, end, quest, env} = T;

  /* ------------------------------------------------------------------ */
  /*  Alchemistisches Labor                                               */
  /* ------------------------------------------------------------------ */

  async function mishap(actor, notes) {
    if (!(await api.janusBonus(1))) {
      notes.push(`${name('Alchemistisches Labor')}: ${label(actor)} – ${L('nothing falls over.', 'nichts fällt um.')}`);
      return;
    }
    const rolled = await api.elixirDice(1);
    const type = {1: 'innerDamage', 2: 'outerDamage', 4: 'penaltyLevel', 5: 'impediment'}[rolled];
    if (!type) {
      notes.push(`${name('Alchemistisches Labor')}: ${label(actor)} – ${L('Janus symbol, elixir die 3: a harmless, stinking cloud.', 'Janussymbol, Elixierwürfel 3: eine harmlose, stinkende Wolke.')}`);
      return;
    }
    const lines = [];
    for (const hunter of hunters()) lines.push(`${label(hunter)} ${await api.addInfluence(hunter, type, 1)}`);
    notes.push(`${name('Alchemistisches Labor')}: ${label(actor)} – ${L('Janus symbol, a mishap. Every hunter', 'Janussymbol, ein Missgeschick. Jeder Jäger')}: ${influence(type)} +1 (${lines.join(', ')})`);
  }
  P('§Alchemistisches Labor', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind === 'attack' && num(ctx.apCost) >= 2) await mishap(actor, notes);
    },
    actions: ({combat}) => (fight(combat) ? {id: 'lab', label: L('Laboratory: another action of 2 AP or more', 'Labor: eine andere Aktion ab 2 Ap'), cost: {},
      hint: L('a Janus die; attacks are checked by themselves', 'ein Januswürfel; Angriffe werden von selbst geprüft')} : null),
    async act({id, actor, notes}) {
      if (id === 'lab') await mishap(actor, notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Attentäter, Begleiter, Horde, Zirkel                                */
  /* ------------------------------------------------------------------ */

  P('§Attentäter', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'defense' || num(game.combat?.round) !== 1) return;
      const lost = await loseAp(actor, 1);
      notes.push(`${name('Attentäter')}: ${label(actor)} – ${L(`a defence costs 2 AP in the first round (${lost} more AP taken).`, `eine Abwehr kostet in der ersten Runde 2 Ap (${lost} weiterer Ap abgezogen).`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Fluchtweg                                                           */
  /* ------------------------------------------------------------------ */

  P('§Fluchtweg', {
    async roundStart({actor, notes}) {
      const effect = running('Fluchtweg');
      if (!leadHunter(actor) || !effect || effect.warned) return;
      const half = leaders().filter((npc) => {
        const state = A.readTarget(npc);
        return num(state.wound) * 2 >= num(state.maxLep) && num(state.maxLep) > 0;
      });
      if (!half.length) return;
      await setGroupEffect('§Fluchtweg', (e) => ({...e, warned: true}));
      notes.push(`${name('Fluchtweg')}: ${half.map(label).join(', ')} ${L('has lost half its LP. Standing free, it may flee with two actions; it can only be attacked in the round it sets off, and being bound does not stop it.', 'hat die Hälfte seiner Lep verloren. Freistehend kann er mit zwei Handlungen fliehen; angreifbar ist er nur noch in der Runde, in der er losläuft, und eine Bindung hält ihn nicht auf.')}`);
    }
  });
  quest('Fluchtweg', {skill: 'Recherche', need: () => jz() * 3, what: () => L('find the escape route', 'den Fluchtweg finden'),
    done: () => L('The escape route is found and blocked.', 'Der Fluchtweg ist gefunden und versperrt.')});

  /* ------------------------------------------------------------------ */
  /*  Glutofen                                                            */
  /* ------------------------------------------------------------------ */

  P('§Glutofen', {
    async ini0({actor, notes}) {
      notes.push(`${name('Glutofen')}: ${label(actor)} ${pain(await bloodPain(actor))}`);
      if (!leadHunter(actor)) return;
      const rolled = await api.bloodDice(1);
      notes.push(`${name('Glutofen')}: ${rolled > 0 ? L(`the heat spawns fire mobs worth ${lv(rolled)} – place them.`, `die Hitze bringt Feuer-Bandengegner mit insgesamt ${lv(rolled)} hervor – stelle sie auf.`) : L('no new mobs this time.', 'diesmal keine neuen Bandengegner.')}`);
    }
  });
  quest('Glutofen', {skill: 'Unempfindlichkeit', need: () => jz() * 3, what: () => L('put the fire out', 'das Feuer löschen'),
    done: () => L('The source of the heat is destroyed.', 'Die Hitzequelle ist zerstört.'),
    hint: () => L('group test; +3 with buckets of water or the like (add it in the roll dialog)', 'Sammelprobe; +3 mit Wassereimern oder Ähnlichem (im Würfeldialog eintragen)')});

  /* ------------------------------------------------------------------ */
  /*  Heilende Umgebung (X)                                               */
  /* ------------------------------------------------------------------ */

  const healing = () => api.rules.evalHunterFormula(param('Heilende Umgebung'), jz()) ?? jz() * 3;
  P('§Heilende Umgebung', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor)) return;
      const owner = await byUuid(running('Heilende Umgebung')?.by);
      const list = owner && alive(owner) ? [owner] : leaders();
      for (const npc of list) notes.push(`${name('Heilende Umgebung')}: ${label(npc)} +${await api.heal(npc, healing())} ${L('LP', 'Lep')}`);
    }
  });
  quest('Heilende Umgebung', {skill: 'Recherche', need: () => jz() * 3, what: () => L('find the source of the healing', 'die Quelle der Heilkraft finden'),
    done: () => L('The source is found and destroyed.', 'Die Quelle ist gefunden und zerstört.')});

  /* ------------------------------------------------------------------ */
  /*  Heulende Hallen                                                     */
  /* ------------------------------------------------------------------ */

  P('§Heulende Hallen', {
    preDamage({side, ctx, target, targetActor, notes}) {
      if (side !== 'attacker' || !isMob(targetActor) || E.hasEffect(targetActor, '§Geisterbann') || E.hasEffect(targetActor, '§Geisterfalle')) return;
      // creatures that are ethereal anyway keep their own value
      if (A.npcProfile(targetActor).traits.some((tr) => tr.type === 'ethereal')) return;
      if (ctx.kind === 'attack') target.reduction = num(target.reduction) + 3;
      target.immunities = [...new Set([...(target.immunities ?? []), ...LASTING])];
      notes.push(`${name('Heulende Hallen')}: ${L('the mob counts as ethereal (−3 damage from weapons, no lasting influences).', 'der Bandengegner zählt als ätherisch (−3 Schaden durch Waffen, keine anhaltenden Einflüsse).')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && running('Heulende Hallen') && !api.isUsed(actor, 'Heulende Hallen')
      ? {id: 'hallow', label: `${L('hallow the halls', 'die Hallen weihen')} (${num(running('Heulende Hallen').progress)} / ${jz()})`, cost: {segnungen: 1},
        hint: L('free action, once per round', 'freie Aktion, einmal pro Runde')} : null),
    async act({id, actor, notes}) {
      const effect = running('Heulende Hallen');
      if (id !== 'hallow' || !effect) return;
      await api.once(actor, 'Heulende Hallen', 'round');
      const progress = num(effect.progress) + 1;
      if (progress >= jz()) {
        await end('Heulende Hallen');
        notes.push(`${name('Heulende Hallen')}: ${L('the halls are hallowed, the dead fall silent. The environment effect ends.', 'die Hallen sind geweiht, die Toten verstummen. Der Umgebungseffekt endet.')}`);
      } else {
        await setGroupEffect('§Heulende Hallen', (e) => ({...e, progress}));
        notes.push(`${name('Heulende Hallen')}: ${progress} / ${jz()} ${L('Blessings', 'Segnungen')}`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Höllenportal (X), Schattennukleus                                   */
  /* ------------------------------------------------------------------ */

  async function portal(notes) {
    const rolled = await api.elixirDice(1);
    notes.push(`${name('Höllenportal')}: ${L(`mobs worth ${lv(rolled)} come through – place them`, `Bandengegner mit insgesamt ${lv(rolled)} strömen hindurch – stelle sie auf`)}${param('Höllenportal') ? ` (${counted(param('Höllenportal'))})` : ''}.`);
  }
  P('§Höllenportal', {
    async roundStart({actor, notes}) {
      if (leadHunter(actor)) await portal(notes);
    }
  });
  quest('Höllenportal', {skill: 'Mystisches Wissen', need: () => jz() * 3, what: () => L('close the portal', 'das Portal verschließen'),
    done: () => L('The portal is closed.', 'Das Portal ist geschlossen.')});

  P('§Schattennukleus', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor)) return;
      const rolled = await api.bloodDice(1);
      notes.push(`${name('Schattennukleus')}: ${rolled > 0 ? L(`the nucleus spits out mobs worth ${lv(rolled)} – place them (the kind the leader can summon).`, `der Nukleus speit Bandengegner mit insgesamt ${lv(rolled)} aus – stelle sie auf (die Art, die der Anführer beschwören kann).`) : L('no new mobs this time.', 'diesmal keine neuen Bandengegner.')}`);
    }
  });
  quest('Schattennukleus', {skill: 'Aufmerksamkeit', need: () => jz() * 5, what: () => L('find the shadow nucleus', 'den Schattennukleus finden'),
    done: () => L('The nucleus is found and destroyed.', 'Der Nukleus ist gefunden und zerstört.')});

  /* ------------------------------------------------------------------ */
  /*  Leichenberg                                                         */
  /* ------------------------------------------------------------------ */

  P('§Leichenberg', {
    hexSpent({actor, spender, amount, notes}) {
      if (!leadHunter(actor) || !isNpc(spender) || num(amount) < 1) return;
      notes.push(`${name('Leichenberg')}: ${label(spender)} ${L(`spent ${num(amount)} Hex – place that many Wandelnde Leichen (or save the points for stronger undead: 2 for a level-2 mob).`, `hat ${num(amount)} Hex ausgegeben – stelle so viele Wandelnde Leichen auf (oder spare die Punkte für stärkere Untote: 2 für einen Bandengegner der Stufe 2).`)}`);
    }
  });
  quest('Leichenberg', {skill: 'Praktisches Wissen', need: () => jz() * 3, what: () => L('destroy the pile of corpses', 'den Leichenberg zerstören'),
    done: () => L('The pile of corpses is destroyed.', 'Der Leichenberg ist zerstört.')});

  /* ------------------------------------------------------------------ */
  /*  Menschenmasse                                                       */
  /* ------------------------------------------------------------------ */

  P('§Menschenmasse', {
    async preDamage({side, ctx, attack, targetActor, notes, first}) {
      const effect = running('Menschenmasse');
      if (side !== 'attacker' || ctx.kind !== 'attack' || !effect || !isLeader(targetActor)) return;
      ctx.extra ??= {};
      ctx.extra.crowd ??= (await api.janusBonus(1)) ? 'hit' : 'miss';
      if (ctx.extra.crowd === 'hit') {
        notes.push(`${name('Menschenmasse')}: ${L('Janus symbol – the blow finds its mark.', 'Janussymbol – der Angriff findet sein Ziel.')}`);
        return;
      }
      attack.successes = 0;
      attack.effects = [];
      let markers = num(effect.value);
      if (first('crowd')) {
        markers += 1;
        await setGroupEffect('§Menschenmasse', (e) => ({...e, value: markers >= jz() * 2 ? 0 : markers}));
      }
      notes.push(`${name('Menschenmasse')}: ${L('blank – the damage is lost and a bystander is hurt. Collateral damage', 'leere Seite – der Schaden verpufft und ein Passant wird verletzt. Kollateralschaden')} ${markers} / ${jz() * 2}`);
      if (markers >= jz() * 2) {
        const list = hunters();
        const unlucky = list[Math.floor(Math.random() * list.length)];
        notes.push(`${name('Menschenmasse')}: ${L('too many bystanders hurt. The creature goes under in the crowd and flees (even when bound) – or', 'zu viele Unbeteiligte verletzt. Die Kreatur taucht in der Menge unter und flieht (selbst gebunden) – oder')} ${unlucky ? label(unlucky) : L('a random hunter', 'ein zufälliger Jäger')} ${L('gains 1 Corruption. Your choice.', 'erhält 1 Verderbnis. Deine Entscheidung.')}`);
      }
    }
  });
  quest('Menschenmasse', {skill: 'Redekunst', need: () => jz() * 3, what: () => L('break up the crowd', 'die Menge auflösen'),
    done: () => L('The crowd scatters.', 'Die Menge zerstreut sich.')});

  /* ------------------------------------------------------------------ */
  /*  Miasma                                                              */
  /* ------------------------------------------------------------------ */

  P('§Miasma', {
    async ini0({actor, notes}) {
      const effect = running('Miasma');
      if (!leadHunter(actor) || !effect) return;
      const markers = Math.min(5, num(effect.value) + 1);
      await setGroupEffect('§Miasma', (e) => ({...e, value: markers}));
      notes.push(`${name('Miasma')}: ${L(markers === 1 ? '1 marker' : `${markers} markers`, `${markers} Marker`)}${L('. From the next round on every hunter without a cloth over mouth and nose takes that much pain damage at the start of the round.', '. Ab der nächsten Runde erleidet jeder Jäger ohne Tuch vor Mund und Nase zu Rundenbeginn so viel Schmerzschaden.')}`);
    },
    async roundStart({actor, notes}) {
      const markers = num(running('Miasma')?.value);
      if (E.hasEffect(actor, '§Miasma-Tuch')) {
        const lost = await loseAp(actor, 1);
        notes.push(`${name('Miasma')}: ${label(actor)} – ${L(`holds a cloth to the face (−${lost} AP).`, `hält sich ein Tuch vors Gesicht (−${lost} Ap).`)}`);
      } else if (markers > 0) {
        await api.damage(actor, markers, {type: 'pain'});
        notes.push(`${name('Miasma')}: ${label(actor)} ${pain(markers)}`);
      }
    },
    actions: ({actor, combat}) => (fight(combat) ? (E.hasEffect(actor, '§Miasma-Tuch')
      ? {id: 'cloth-off', label: L('Miasma: take the cloth down', 'Miasma: das Tuch abnehmen'), cost: {}, hint: L('from the next round: pain damage equal to the markers instead of 1 AP', 'ab der nächsten Runde: Schmerzschaden in Höhe der Marker statt 1 Ap')}
      : {id: 'cloth-on', label: L('Miasma: cloth over mouth and nose', 'Miasma: Tuch vor Mund und Nase'), cost: {}, hint: L('costs 1 AP at the start of every round, no damage from the fumes', 'kostet zu Beginn jeder Runde 1 Ap, kein Schaden durch die Dünste')}) : null),
    async act({id, actor, notes}) {
      if (id === 'cloth-on') {
        await E.addEffect(actor, '§Miasma-Tuch', {});
        notes.push(`${label(actor)} ${L('ties a cloth over mouth and nose.', 'bindet sich ein Tuch vor Mund und Nase.')}`);
      } else if (id === 'cloth-off') {
        await E.removeEffect(actor, '§Miasma-Tuch');
        notes.push(`${label(actor)} ${L('takes the cloth down.', 'nimmt das Tuch ab.')}`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Morast, Zauberwald                                                  */
  /* ------------------------------------------------------------------ */

  const bog = (notes) => notes.push(`${name('Morast')}: ${L('every hunter rolls Muskelspiel at −3 (action panel); a failure costs 1 AP.', 'jeder Jäger würfelt Muskelspiel mit −3 (Aktionsleiste); ein Misslingen kostet 1 Ap.')}`);
  P('§Morast', {
    roundStart({actor, notes}) {
      if (leadHunter(actor)) bog(notes);
    },
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Morast')
      ? {id: 'bog', label: L('Morass: keep your footing', 'Morast: festen Stand behalten'), cost: {}, roll: 'Muskelspiel', mod: -3, hint: L('before the fight and at the start of every round; the −3 is built in', 'vor dem Kampf und zu Beginn jeder Runde; die −3 sind eingerechnet')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'bog') return;
      await api.once(actor, 'Morast', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Morast')}: ${label(actor)} ${L('keeps a firm footing.', 'behält festen Stand.')}`);
        return;
      }
      notes.push(`${name('Morast')}: ${label(actor)} ${L('sinks in', 'sinkt ein')} – −${await loseAp(actor, 1)} ${L('AP', 'Ap')}`);
    }
  });

  P('§Zauberwald', {
    roundStart({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name('Zauberwald')}: ${L('whoever spends 3 or more AP on actions in their Ini phase rolls Akrobatik at −3 at once (action panel) or takes 1 level of outer damage. Defences do not count.', 'wer in seiner Ini-Phase 3 oder mehr Ap für Aktionen ausgibt, würfelt sofort Akrobatik mit −3 (Aktionsleiste) oder erleidet 1 äußere Schadensstufe. Abwehrreaktionen zählen nicht.')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Zauberwald')
      ? {id: 'roots', label: L('Enchanted forest: 3 or more AP spent on actions', 'Zauberwald: 3 oder mehr Ap für Aktionen ausgegeben'), cost: {}, roll: 'Akrobatik', mod: -3, hint: L('the −3 is built in; a failure means 1 level of outer damage', 'die −3 sind eingerechnet; ein Misslingen bedeutet 1 äußere Schadensstufe')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'roots') return;
      await api.once(actor, 'Zauberwald', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Zauberwald')}: ${label(actor)} ${L('slips past roots and branches.', 'weicht Wurzeln und Ästen aus.')}`);
        return;
      }
      notes.push(`${name('Zauberwald')}: ${label(actor)} – ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', 1)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Nachtkampf, Nebelbank, Sturmwind                                    */
  /* ------------------------------------------------------------------ */

  P('§Nachtkampf', {
    options: ({mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName)
      ? {id: '§Nachtkampf', label: L('The target is bound to me (no night penalty)', 'Das Ziel ist an mich gebunden (kein Nacht-Malus)'), cost: {}, max: 1} : null),
    // a Grubenlampe (Regionalia Alpen) leaves −2
    rollBonus: ({actor, mode, skillName, chosen}) => (mode === 'attack' && RANGED.includes(skillName) && !num(chosen?.['§Nachtkampf']) ? (api.countItem(actor, 'Grubenlampe') > 0 ? -2 : -3) : 0)
  });

  P('§Nebelbank', {
    preDamage({side, ctx, notes}) {
      if (side === 'attacker' && ctx.kind === 'attack' && ctx.ranged === true) {
        notes.push(`${name('Nebelbank')}: ${L('in the fog a shot is only possible at an enemy bound to the shooter. Undo if this one was not.', 'im Nebel ist ein Schuss nur auf einen Gegner möglich, der an den Schützen gebunden ist. Rückgängig machen, falls dieser es nicht war.')}`);
      }
    }
  });

  P('§Sturmwind', {
    rollBonus: ({mode, skillName}) => (mode === 'attack' && GUNS.includes(skillName) ? -3 : 0),
    preDamage({side, ctx, notes}) {
      if (side === 'attacker' && ctx.kind === 'attack' && GUNS.includes(ctx.name) && ctx.dialog?.focused) {
        notes.push(`${name('Sturmwind')}: ${L('shots cannot be focused in this wind – take the focus back.', 'Schüsse lassen sich in diesem Wind nicht fokussieren – nimm den Fokus zurück.')}`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Verdorbenes Land                                                    */
  /* ------------------------------------------------------------------ */

  P('§Verdorbenes Land', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Verdorbenes Land')
      ? {id: 'foul', label: L('Tainted land: give up 1 AP', 'Verdorbenes Land: 1 Ap opfern'), cost: {ap: 1}, hint: L('in your Ini phase; otherwise a blood die of pain damage at Ini 0', 'in deiner Ini-Phase; sonst ein Blutwürfel Schmerzschaden in Ini 0')} : null),
    async act({id, actor, notes}) {
      if (id !== 'foul') return;
      await api.once(actor, 'Verdorbenes Land', 'round');
      notes.push(`${name('Verdorbenes Land')}: ${label(actor)} ${L('fights for breath and is spared this round.', 'ringt nach Luft und bleibt in dieser Runde verschont.')}`);
    },
    async ini0({actor, notes}) {
      if (api.isUsed(actor, 'Verdorbenes Land')) return;
      notes.push(`${name('Verdorbenes Land')}: ${label(actor)} ${pain(await bloodPain(actor))}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Wasserkampf                                                         */
  /* ------------------------------------------------------------------ */

  P('§Wasserkampf', {
    actions: ({actor, combat}) => (fight(combat) ? (E.hasEffect(actor, '§Getaucht')
      ? {id: 'surface', label: L('come up to the surface', 'an die Wasseroberfläche auftauchen'), cost: {ap: 2}, hint: L('not while bound; the inner damage from diving goes', 'nicht, solange du gebunden bist; der innere Schaden vom Tauchen vergeht')}
      : {id: 'dive', label: L('dive under water', 'unter Wasser abtauchen'), cost: {ap: 2}, hint: L('not while bound; all outer damage goes and none can be gained; 1 level of inner damage in every following round', 'nicht, solange du gebunden bist; aller äußere Schaden vergeht und keiner kommt hinzu; in jeder folgenden Runde 1 innere Schadensstufe')}) : null),
    async act({id, actor, notes}) {
      if (id === 'dive') {
        await A.setInfluence(actor, 'outerDamage', 0);
        await E.addEffect(actor, '§Getaucht', {value: 0});
        notes.push(`${name('Wasserkampf')}: ${label(actor)} ${L('dives. All outer damage is gone.', 'taucht ab. Aller äußere Schaden ist fort.')}`);
      } else if (id === 'surface') {
        const from = num(levels(actor).innerDamage);
        const to = Math.max(0, from - E.effectValue(actor, '§Getaucht'));
        await A.setInfluence(actor, 'innerDamage', to);
        await E.removeEffect(actor, '§Getaucht');
        notes.push(`${name('Wasserkampf')}: ${label(actor)} ${L('comes up', 'taucht auf')} – ${influence('innerDamage')} ${from} → ${to}`);
      }
    }
  });
  P('§Getaucht', {
    preDamage({side, ctx, attack}) {
      if (side !== 'target') return;
      attack.effects = (attack.effects ?? []).filter((e) => e.type !== 'outerDamage');
      if (ctx.kind === 'opposed') ctx.opposedEffects = (ctx.opposedEffects ?? [ctx.effect]).filter((e) => e && e.type !== 'outerDamage');
    },
    async roundStart({actor, notes}) {
      const from = num(levels(actor).innerDamage);
      const to = num(await api.addInfluence(actor, 'innerDamage', 1));
      if (to > from) await E.addEffect(actor, '§Getaucht', {value: E.effectValue(actor, '§Getaucht') + (to - from)});
      notes.push(`${name('Wasserkampf')}: ${label(actor)} ${L('is running out of air', 'geht die Luft aus')} – ${influence('innerDamage')} ${to}`);
    },
    ini0({actor, notes}) {
      if (E.effectValue(actor, '§Getaucht') > 0) notes.push(`${name('Wasserkampf')}: ${label(actor)} ${L('cannot reduce the inner damage from diving before coming up.', 'kann den inneren Schaden vom Tauchen erst nach dem Auftauchen abbauen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Zauberball                                                          */
  /* ------------------------------------------------------------------ */

  P('§Zauberball', {
    options: ({mode}) => (['attack', 'skill'].includes(mode)
      ? {id: '§Zauberball', label: L('Not an action (reaction, reduction roll): no penalty from the enchantment', 'Keine Aktion (Reaktion, Reduzierungsprobe): kein Malus durch den Zauber'), cost: {}, max: 1} : null),
    rollBonus: ({actor, mode, chosen}) => (['attack', 'skill'].includes(mode) && !api.isUsed(actor, 'Zauberball') && !num(chosen?.['§Zauberball']) ? -3 : 0),
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Zauberball')
      ? {id: 'ward', label: L('Enchanted ball: shut the spell out for this round', 'Zauberball: sich für diese Runde gegen den Zauber wappnen'), cost: {quintessenz: 1}} : null),
    async act({id, actor, notes}) {
      if (id !== 'ward') return;
      await api.once(actor, 'Zauberball', 'round');
      notes.push(`${name('Zauberball')}: ${label(actor)} ${L('is immune to the enchantment until the round ends.', 'ist bis zum Ende der Runde gegen den Zauber gefeit.')}`);
    }
  });
  quest('Zauberball', {skill: 'Mystisches Wissen', need: () => jz() * 2, what: () => L('find the source of the enchantment', 'die Quelle des Zaubers finden'),
    done: () => L('The source is found and silenced.', 'Die Quelle ist gefunden und ausgeschaltet.'),
    hint: () => L('group test; it is an action, so the −3 applies unless you are warded', 'Sammelprobe; sie ist eine Aktion, die −3 gelten also, solange du nicht gewappnet bist')});

  /* ------------------------------------------------------------------ */
  /*  What the GM reads when an effect begins                             */
  /* ------------------------------------------------------------------ */

  const ends = (skill, n) => L(` The hunters end it with a group test on ${skill} (2 AP each, ${n} successes in all).`, ` Die Jäger beenden ihn mit einer Sammelprobe auf ${skill} (je 2 Ap, insgesamt ${n} Erfolge).`);
  env('Alchemistisches Labor', {note: () => L('Alchemistisches Labor: every action of 2 AP or more calls for a Janus die; on the symbol every hunter gains 1 level of a lasting influence chosen by an elixir die. Attacks are checked by themselves, other actions from the action panel.', 'Alchemistisches Labor: jede Aktion ab 2 Ap verlangt einen Januswürfel; beim Symbol erhält jeder Jäger 1 Stufe eines anhaltenden Einflusses, den ein Elixierwürfel bestimmt. Angriffe werden von selbst geprüft, andere Aktionen über die Aktionsleiste.')});
  env('Attentäter', {note: () => L('Attentäter: the hunters act after this creature whatever their initiative (set the order by hand); in the first round every defence costs 2 AP – the second one is taken automatically.', 'Attentäter: die Jäger handeln unabhängig von ihrer Initiative erst nach dieser Kreatur (Reihenfolge von Hand setzen); in der ersten Runde kostet jede Abwehr 2 Ap – der zweite wird automatisch abgezogen.')});
  env('Begleiter', {note: (value, text) => `${name('Begleiter')}: ${counted(param('Begleiter')) || L('see the stat block', 'siehe Wertekasten')} ${L('– place the companion.', '– stelle den Begleiter auf.')}`});
  env('Fluchtweg', {note: () => L('Fluchtweg: standing free with half its LP gone, the creature may flee with two actions.', 'Fluchtweg: freistehend und mit der Hälfte seiner Lep verloren kann die Kreatur mit zwei Handlungen fliehen.') + ends('Recherche', jz() * 3)});
  env('Glutofen', {note: () => L('Glutofen: at every Ini 0 each hunter takes a blood die of pain damage and a blood die says how many levels of fire mobs appear.', 'Glutofen: in jeder Ini 0 erleidet jeder Jäger einen Blutwürfel Schmerzschaden, und ein Blutwürfel bestimmt, wie viele Stufen an Feuer-Bandengegnern erscheinen.') + ends('Unempfindlichkeit', jz() * 3)});
  env('Heilende Umgebung', {note: () => L(`Heilende Umgebung: the creature heals ${healing()} LP at every Ini 0.`, `Heilende Umgebung: die Kreatur heilt in jeder Ini 0 ${healing()} Lep.`) + ends('Recherche', jz() * 3)});
  env('Heulende Hallen', {note: () => L(`Heulende Hallen: every mob counts as ethereal (−3). Each hunter may give 1 Blessing per round as a free action; ${jz()} Blessings end it.`, `Heulende Hallen: jeder Bandengegner zählt als ätherisch (−3). Jeder Jäger kann pro Runde als freie Aktion 1 Segnung opfern; ${jz()} Segnungen beenden den Effekt.`)});
  env('Höllenportal', {note: () => L('Höllenportal: at the start of every round an elixir die says how many levels of mobs come through.', 'Höllenportal: zu Beginn jeder Runde bestimmt ein Elixierwürfel, wie viele Stufen an Bandengegnern hindurchkommen.') + ends('Mystisches Wissen', jz() * 3),
    start: async (value, notes) => portal(notes)});
  env('Horde', {note: () => `${name('Horde')}: ${L('place', 'stelle auf')} – ${counted(param('Horde')) || L('the mobs named in the stat block', 'die im Wertekasten genannten Bandengegner')}.`});
  env('Leichenberg', {note: () => L('Leichenberg: for every Hex a creature spends you place a Wandelnde Leiche; the card reminds you.', 'Leichenberg: für jeden Hex, den eine Kreatur ausgibt, stellst du eine Wandelnde Leiche auf; die Karte erinnert dich daran.') + ends('Praktisches Wissen', jz() * 3)});
  env('Menschenmasse', {note: () => L(`Menschenmasse: every attack on the leader rolls a Janus die – on a blank the damage is lost and a bystander is hurt. At ${jz() * 2} markers the creature escapes or a hunter gains 1 Corruption.`, `Menschenmasse: bei jedem Angriff auf den Anführer rollt ein Januswürfel – bei der leeren Seite verpufft der Schaden und ein Passant wird verletzt. Bei ${jz() * 2} Markern entkommt die Kreatur oder ein Jäger erhält 1 Verderbnis.`) + ends('Redekunst', jz() * 3)});
  env('Miasma', {note: () => L('Miasma: one marker more at every Ini 0 (up to 5). At the start of each round a hunter takes 1 pain damage per marker – or holds a cloth to the face (action panel) and loses 1 AP instead.', 'Miasma: in jeder Ini 0 ein Marker mehr (bis 5). Zu Beginn jeder Runde erleidet ein Jäger 1 Schmerzschaden pro Marker – oder hält sich ein Tuch vors Gesicht (Aktionsleiste) und verliert stattdessen 1 Ap.')});
  env('Morast', {note: () => L('Morast: before the fight and at the start of every round each hunter rolls Muskelspiel at −3 (action panel) or loses 1 AP.', 'Morast: vor dem Kampf und zu Beginn jeder Runde würfelt jeder Jäger Muskelspiel mit −3 (Aktionsleiste) oder verliert 1 Ap.'),
    start: async (value, notes) => bog(notes)});
  env('Nachtkampf', {note: () => L('Nachtkampf: ranged attacks at −3 unless the target is bound to the shooter (a box in the roll dialog). Halve the hunters\' initiative, rounding up – by hand.', 'Nachtkampf: Fernkampfangriffe mit −3, außer das Ziel ist an den Schützen gebunden (ein Kästchen im Würfeldialog). Halbiere die Initiative der Jäger (aufrunden) – von Hand.')});
  env('Nebelbank', {note: () => L('Nebelbank: hunters cannot make ranged attacks except at enemies bound to them. It ends when the fight moves indoors.', 'Nebelbank: Jäger können keine Fernkampfangriffe ausführen, außer auf Gegner, an die sie gebunden sind. Der Effekt endet, wenn sich der Kampf in einen geschützten Raum verlagert.')});
  env('Schattennukleus', {note: () => L('Schattennukleus: at every Ini 0 a blood die says how many levels of mobs the nucleus spits out.', 'Schattennukleus: in jeder Ini 0 bestimmt ein Blutwürfel, wie viele Stufen an Bandengegnern der Nukleus ausspeit.') + ends('Aufmerksamkeit', jz() * 5)});
  env('Sturmwind', {note: () => L('Sturmwind: attacks with firearms (pistols too, even at a bound enemy) at −3, and they cannot be focused.', 'Sturmwind: Angriffe mit Schusswaffen (auch Pistolen, selbst auf gebundene Gegner) mit −3, und sie lassen sich nicht fokussieren.')});
  env('Verdorbenes Land', {note: () => L('Verdorbenes Land: every round each hunter gives up 1 AP in their Ini phase (action panel) or takes a blood die of pain damage at Ini 0.', 'Verdorbenes Land: jede Runde opfert jeder Jäger in seiner Ini-Phase 1 Ap (Aktionsleiste) oder erleidet in Ini 0 einen Blutwürfel Schmerzschaden.')});
  env('Wasserkampf', {note: () => L('Wasserkampf: every move of a creature not at home in the water costs 1 AP. Hunters dive and surface from the action panel (2 AP, not while bound): under water outer damage is gone, but every following round brings 1 level of inner damage until they come up.', 'Wasserkampf: jede Bewegung eines nicht ans Wasser angepassten Wesens kostet 1 Ap. Jäger tauchen über die Aktionsleiste ab und auf (2 Ap, nicht gebunden): unter Wasser ist äußerer Schaden fort, aber jede folgende Runde bringt 1 innere Schadensstufe, bis sie auftauchen.')});
  env('Zauberball', {note: () => L('Zauberball: every action of a hunter at −3 (not defences). 1 Quintessence wards a hunter for a round (action panel).', 'Zauberball: jede Aktion eines Jägers mit −3 (keine Abwehrreaktionen). 1 Quintessenz wappnet einen Jäger für eine Runde (Aktionsleiste).') + ends('Mystisches Wissen', jz() * 2)});
  env('Zauberwald', {note: () => L('Zauberwald: a hunter who spends 3 or more AP on actions in their Ini phase rolls Akrobatik at −3 (action panel) or takes 1 level of outer damage.', 'Zauberwald: ein Jäger, der in seiner Ini-Phase 3 oder mehr Ap für Aktionen ausgibt, würfelt Akrobatik mit −3 (Aktionsleiste) oder erleidet 1 äußere Schadensstufe.')});
  env('Zirkel', {note: () => L('Zirkel: the creature is not alone – place one or two more of its kind (usually leaders of level 0 or 1).', 'Zirkel: die Kreatur ist nicht allein – stelle ein oder zwei weitere ihrer Art auf (meist Anführer der Stufe 0 oder 1).')});
}
