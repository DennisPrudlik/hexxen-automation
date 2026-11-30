/**
 * Ordensmacht & Römerfluch – Regionalia Koblenz (second edition): the Altertumsforscher with his curse tablets,
 * the Füsilier, the gear of the region, the enemy powers of the bestiary and the environment effects of the
 * adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Curse tablets are counted in the effect "§Fluchtafeln" on the hunter (at most 15, kept between fights). They
 * are made with a test from the action panel, or entered by hand when the story hands some out.
 *
 * Simplifications:
 * - Hex-Reaktion for fallen mobs is credited at Ini 0, not at the moment a mob falls.
 * - Krähenzorn gives its marker on every melee hit of a creature with that trait.
 * - Ablenkend: bonds are not tracked, so the player enters how many such enemies are bound to the hunter.
 * - Halluzinationsstufen, the masks' prices and the days a potion lasts stay with the table.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const FIREARMS = ['Pistolen', 'Musketen', 'Armbrüste'];
const TAB = '§Fluchtafeln';
const TABLET_POWERS = ['Mystik der Tafeln', 'Geister anrufen', 'Antikes Wissen', 'Unsichtbares erkennen', 'Mauer ins Jenseits', 'Schadensfluch', 'Bannfluch', 'Stärkung', 'Gegenfluch', 'Licht und Schatten',
  'Fluch der Anfälligkeit', 'Geister des Wissens', 'Geister der Rache', 'Belebte Objekte', 'Gelenkter Geist', 'Wandelnde Leiche', 'Geister der Intuition', 'Geisterhafter Lenker'];

export function registerRegionaliaKoblenz(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, env} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const tabletWord = (n) => many(n, L('curse tablet', 'Fluchtafel'), L('curse tablets', 'Fluchtafeln'));
  const textOf = (item) => `${item?.trait?.name ?? item?.power?.name ?? ''} ${item?.trait?.text ?? item?.power?.text ?? ''}`;
  const traits = (actor) => (isNpc(actor) ? A.npcProfile(actor).traits : []);
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const leaderIn = (targets) => (targets ?? []).find((a) => isLeader(a) && alive(a));
  const whisperGm = (html) => ChatMessage.create({content: html, speaker: {alias: 'HeXXen Automation'}, whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
  const iniOf = (actor) => {
    const c = game.combat?.combatants.find((x) => x.actor?.uuid === actor?.uuid);
    return c?.initiative === null || c?.initiative === undefined ? null : Math.floor(Number(c.initiative));
  };

  /* ------------------------------------------------------------------ */
  /*  Curse tablets                                                       */
  /* ------------------------------------------------------------------ */

  const tablets = (actor) => E.effectValue(actor, TAB);
  const setTablets = async (actor, n) => {
    if (n > 0) await E.addEffect(actor, TAB, {value: Math.min(15, n), keep: true});
    else await E.removeEffect(actor, TAB);
  };
  const spend = async (actor, n) => {
    if (n < 1 || tablets(actor) < n) return false;
    await setTablets(actor, tablets(actor) - n);
    return true;
  };
  /** the spirits in the tablets strike back at everyone */
  async function backlash(actor, n, notes) {
    const rolled = await api.elixirDice(1);
    if (rolled > n) return;
    const hunters = game.combat?.started ? api.combatants().hunters : [actor];
    for (const hunter of hunters) await api.damage(hunter, 1, {type: 'mind'});
    notes.push(`${L('Elixir die', 'Elixierwürfel')} ${rolled}: ${L('the spirits lash out – every hunter takes 1 mind damage.', 'die Geister schlagen um sich – jeder Jäger erleidet 1 Geistschaden.')}`);
  }
  P(TAB, {});
  for (const power of TABLET_POWERS) {
    P(power, {
      actions: ({actor, combat, power: asked}) => (fight(combat) || asked !== TABLET_POWERS.find((n) => api.hasPower(actor, n)) ? null : [
        {id: 'tablets:make', label: `${name('Fluchtafeln')} (${tablets(actor)} / 15): ${L('look for some (1 downtime action)', 'welche beschaffen (1 Freizeitaktion)')}`, cost: {fza: 1}, roll: 'Akademisches Wissen', hint: L('one per success', 'eine pro Erfolg')},
        {id: 'tablets:found', label: `${name('Fluchtafeln')}: ${L('found or handed over (enter how many)', 'gefunden oder überreicht (Anzahl eintragen)')}`, cost: {}, input: {min: 1, max: 15}}
      ]),
      async act({id, actor, value, successes, notes}) {
        if (id !== 'tablets:make' && id !== 'tablets:found') return;
        await setTablets(actor, tablets(actor) + Math.max(0, num(id === 'tablets:make' ? successes : value)));
        notes.push(`${label(actor)}: ${tabletWord(tablets(actor))}`);
      }
    });
  }

  /** an effect paid with tablets: one handler object per use of a power */
  const tablet = (power, id, {text, ap = 1, input = false, needs = null, roll = null, when = () => true, hint = null, spirits = false, anytime = false, run}) => P(power, {
    actions: ({actor, combat}) => (tablets(actor) > 0 && (anytime || fight(combat)) && when(actor, combat)
      ? {id, label: `${name(power)}${text ? `: ${text()}` : ''} (${tabletWord(tablets(actor))})`, cost: fight(combat) && ap ? {ap} : {}, ...(input ? {input: {min: 1, max: Math.min(5, tablets(actor))}} : {}),
        ...(needs ? {needs} : {}), ...(roll ? {roll} : {}), hint: hint ? hint() : ''} : null),
    async act(args) {
      if (args.id !== id) return;
      const n = input ? Math.max(1, Math.min(5, num(args.value))) : 1;
      if (!(await spend(args.actor, n))) {
        args.notes.push(L('Not enough curse tablets.', 'Nicht genug Fluchtafeln.'));
        return;
      }
      if (spirits) await backlash(args.actor, n, args.notes);
      await run({...args, n});
    }
  });

  // --- Mystik der Tafeln
  P('Antikes Wissen', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Akademisches Wissen' ? 2 : 0)});
  for (const passive of ['Mystik der Tafeln', 'Geister anrufen', 'Schnelligkeit des Altertumsforschers', 'Resistenz des Altertumsforschers', 'Schnelligkeit des Geisterbeschwörers', 'Resistenz des Geisterbeschwörers']) P(passive, {});

  tablet('Mauer ins Jenseits', 'wall', {
    hint: () => L('a reaction when an enemy summons mobs: a blood die fewer levels arrive (not cumulative)', 'eine Reaktion, wenn ein Gegner Bandengegner beschwört: ein Blutwürfel Stufen weniger erscheinen (nicht kumulativ)'),
    async run({notes}) {
      notes.push(`${name('Mauer ins Jenseits')}: ${L('the summoning brings', 'die Beschwörung bringt')} ${many(await api.bloodDice(1), L('level', 'Stufe'), L('levels', 'Stufen'))} ${L('of mobs fewer.', 'an Bandengegnern weniger.')}`);
    }
  });

  const cursed = (foe, actor) => (E.effectsOf(foe).find((e) => e.name === '§Schadensfluch')?.by ?? []).includes(actor.uuid);
  const markCursed = (foe, actor) => E.addEffect(foe, '§Schadensfluch', {by: [...(E.effectsOf(foe).find((e) => e.name === '§Schadensfluch')?.by ?? []), actor.uuid]});
  P('§Schadensfluch', {});
  tablet('Schadensfluch', 'curse:mob', {
    text: () => L('a mob falls', 'ein Bandengegner fällt'), needs: 'mob', hint: () => L('counts as an attack', 'zählt als Angriff'),
    async run({actor, targets, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
      if (!mob || !(await api.defeatMob(mob, {source: 'Schadensfluch', attackerActor: actor}))) {
        await setTablets(actor, tablets(actor) + 1);
        return;
      }
      notes.push(`${name('Schadensfluch')}: ${label(mob)} ${L('falls.', 'fällt.')}`);
    }
  });
  tablet('Schadensfluch', 'curse:leader', {
    text: () => L('pain for a leader', 'Schmerzen für einen Anführer'), needs: 'npc', roll: 'Akademisches Wissen', hint: () => L('counts as an attack; once per enemy: pain damage of twice your successes', 'zählt als Angriff; einmal pro Gegner: Schmerzschaden in Höhe deiner doppelten Erfolge'),
    async run({actor, targets, successes, notes}) {
      const foe = leaderIn(targets);
      if (!foe || cursed(foe, actor)) {
        await setTablets(actor, tablets(actor) + 1);
        notes.push(foe ? `${label(foe)}: ${L('already cursed by you – the tablet is kept.', 'von dir bereits verflucht – die Tafel bleibt erhalten.')}` : L('Target a leader first – the tablet is kept.', 'Markiere zuerst einen Anführer – die Tafel bleibt erhalten.'));
        return;
      }
      await markCursed(foe, actor);
      const dmg = Math.max(0, num(successes)) * 2;
      if (dmg > 0) await api.damage(foe, dmg, {type: 'pain', source: actor});
      notes.push(`${name('Schadensfluch')}: ${label(foe)} ${pain(dmg)}`);
    }
  });

  tablet('Bannfluch', 'ban', {
    needs: 'npc', hint: () => L('the targeted enemy cannot move for the rest of the round; hunters bound to it count as standing free', 'der markierte Gegner kann sich für den Rest der Runde nicht bewegen; an ihn gebundene Jäger gelten als freistehend'),
    async run({targets, notes}) {
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      notes.push(`${name('Bannfluch')}: ${foe ? label(foe) : '–'} ${L('is rooted to the spot until the round ends; hunters bound to it count as standing free.', 'ist bis zum Ende der Runde festgebannt; an ihn gebundene Jäger gelten als freistehend.')}`);
    }
  });

  for (const [key, word] of [['coups', 'Coups'], ['ideen', L('Ideas', 'Ideen')]]) {
    tablet('Stärkung', `boost:${key}`, {
      text: () => `${L('a blood die of', 'ein Blutwürfel')} ${word}`, hint: () => L('for you, or for a targeted hunter; on a blank the tablet is kept', 'für dich oder einen markierten Jäger; bei der leeren Seite bleibt die Tafel erhalten'),
      async run({actor, targets, notes}) {
        const who = hunterIn(targets, actor) ?? actor;
        const rolled = await api.bloodDice(1);
        if (rolled < 1) {
          await setTablets(actor, tablets(actor) + 1);
          notes.push(`${name('Stärkung')}: ${L('blank – nothing happens, the tablet is kept.', 'leere Seite – nichts geschieht, die Tafel bleibt erhalten.')}`);
          return;
        }
        notes.push(`${label(who)}: +${await api.gainResource(who, key, rolled)} ${word} (${L('blood die', 'Blutwürfel')} ${rolled})`);
      }
    });
  }

  const counter = ({actor, ctx, summary, attackerActor}) => (A.isHunter(actor) && isNpc(attackerActor) && ctx.kind === 'opposed' && tablets(actor) > 0 && num(summary?.attack) > 0
    ? {id: 'Gegenfluch', label: `${name('Gegenfluch')} (${tabletWord(tablets(actor))})`, cost: {ap: 1}, hint: L('the power is worked at −3; once per power', 'die Kraft wird mit −3 gewirkt; einmal pro Kraft')} : null);
  P('Gegenfluch', {
    reactions: counter,
    allyReactions: counter,
    async react({id, actor, reresolve, notes}) {
      if (id !== 'Gegenfluch') return;
      if (!(await spend(actor, 1))) {
        notes.push(L('Not enough curse tablets.', 'Nicht genug Fluchtafeln.'));
        return;
      }
      const lost = (await api.hexxenPool(3)).successes;
      await reresolve({successesDelta: -lost, spent: ['Gegenfluch'], note: `${name('Gegenfluch')}: −3 ${L('dice', 'Würfel')}, −${many(lost, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`});
    }
  });

  tablet('Licht und Schatten', 'light', {
    text: () => L('light', 'Licht'), anytime: true, hint: () => L('hidden things show; ethereal and invisible enemies lose that until the round ends', 'Verborgenes zeigt sich; ätherische und unsichtbare Gegner verlieren das bis zum Ende der Runde'),
    async run({notes}) {
      const shown = [];
      for (const npc of (game.combat?.started ? api.combatants().npcs : []).filter(alive)) {
        const ethereal = traits(npc).some((tr) => tr.type === 'ethereal');
        const unseen = E.hasEffect(npc, '§Unsichtbar');
        if (ethereal) await E.addEffect(npc, '§Geisterbann', {});
        if (unseen) await E.removeEffect(npc, '§Unsichtbar');
        if (ethereal || unseen) shown.push(label(npc));
      }
      notes.push(`${name('Licht und Schatten')}: ${L('bright light – everything hidden is revealed.', 'helles Licht – alles Verborgene wird offenbar.')} ${shown.length ? `${shown.join(', ')}: ${L('solid and visible until the round ends.', 'bis zum Ende der Runde stofflich und sichtbar.')}` : ''}`);
    }
  });
  tablet('Licht und Schatten', 'shadow', {
    text: () => L('shadow', 'Schatten'), hint: () => L('every hunter and enemy loses all bonds at once', 'alle Jäger und Gegner verlieren sofort ihre Bindungen'),
    async run({notes}) {
      notes.push(`${name('Licht und Schatten')}: ${L('deep darkness – nobody is bound to anybody any more; the fight goes on from there.', 'tiefe Dunkelheit – niemand ist mehr an jemanden gebunden; der Kampf geht von dort aus weiter.')}`);
    }
  });

  const WEAK = [['Feuer', 'fire'], ['heiliger Schaden', 'holy damage'], ['Silber', 'silver'], ['Blitz', 'lightning'], ['Kälte', 'cold'], ['Gift', 'poison']];
  tablet('Fluch der Anfälligkeit', 'weak', {
    input: false,
    hint: () => L('every enemy that has a vulnerability gains one more until Ini 0', 'jeder Gegner, der eine Anfälligkeit hat, erhält bis Ini 0 eine weitere'),
    async run({actor, notes}) {
      // which one: a second card with a button per kind would be a detour; the panel offers them right after
      await E.addEffect(actor, '§Fluch der Anfälligkeit', {pending: true});
      notes.push(`${name('Fluch der Anfälligkeit')}: ${L('choose the new vulnerability in the action panel.', 'wähle die neue Anfälligkeit in der Aktionsleiste.')}`);
    }
  });
  P('§Fluch der Anfälligkeit', {
    actions: ({actor}) => (E.effectsOf(actor).find((e) => e.name === '§Fluch der Anfälligkeit')?.pending
      ? WEAK.map(([german, en]) => ({id: `weak:${german}`, label: `${name('Fluch der Anfälligkeit')}: ${L(en, german)}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const kind = String(id).startsWith('weak:') ? String(id).slice(5) : null;
      if (!kind || !WEAK.some(([german]) => german === kind)) return;
      await E.removeEffect(actor, '§Fluch der Anfälligkeit');
      const hit = [];
      for (const npc of api.combatants().npcs.filter(alive)) {
        if (!traits(npc).some((tr) => /^(anfällig|vulnerable)/i.test(tr.name))) continue;
        await E.addEffect(npc, '§Fluch der Anfälligkeit', {text: kind});
        hit.push(label(npc));
      }
      notes.push(`${name('Fluch der Anfälligkeit')} (${L(WEAK.find(([german]) => german === kind)[1], kind)}): ${hit.join(', ') || L('no enemy here has a vulnerability', 'kein Gegner hier hat eine Anfälligkeit')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Fluch der Anfälligkeit');
    }
  });

  // --- Geister anrufen
  P('Unsichtbares erkennen', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Recherche' ? 2 : 0)});

  tablet('Geister des Wissens', 'ask', {
    input: true, ap: 0, spirits: true, anytime: true, when: (actor, combat) => !fight(combat),
    hint: () => L('one spirit per tablet: each tells one thing about the past of the place, or counts as a success in a mass questioning', 'ein Geist pro Tafel: jeder erzählt etwas über die Vergangenheit des Ortes oder zählt als Erfolg einer Massenbefragung'),
    async run({actor, n, notes}) {
      await E.addEffect(actor, '§Geister des Wissens', {value: n});
      notes.push(`${label(actor)}: ${many(n, L('spirit answers', 'Geist antwortet'), L('spirits answer', 'Geister antworten'))}. ${L('A spirit the GM has nothing left for becomes an Idea (action panel).', 'Ein Geist, für den die HeXXenmeisterin nichts mehr hat, wird zu einer Idee (Aktionsleiste).')}`);
    }
  });
  P('§Geister des Wissens', {
    actions: ({actor}) => (E.effectValue(actor, '§Geister des Wissens') > 0 ? {id: 'idle', label: `${name('Geister des Wissens')}: ${L('a spirit with nothing to tell', 'ein Geist, der nichts zu erzählen hat')} (${E.effectValue(actor, '§Geister des Wissens')})`, cost: {}, hint: L('+1 Idea, up to 3 above the maximum', '+1 Idee, bis zu 3 über dem Maximum')} : null),
    async act({id, actor, notes}) {
      const left = E.effectValue(actor, '§Geister des Wissens');
      if (id !== 'idle' || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Geister des Wissens', {value: left - 1});
      else await E.removeEffect(actor, '§Geister des Wissens');
      notes.push(`${label(actor)}: ${await ideaOver(actor, 1)}`);
    }
  });
  /** Ideas up to 3 above the hunter's maximum */
  async function ideaOver(actor, n) {
    const cap = 5 + num(actor.system?.resources?.ideenMaxMod) + 3;
    const room = Math.max(0, cap - res(actor, 'ideen'));
    const got = room > 0 ? await api.gainResource(actor, 'ideen', Math.min(n, room), {overMax: true}) : 0;
    return `+${many(got, L('Idea', 'Idee'), L('Ideas', 'Ideen'))}${got < n ? ` (${L('no more than 3 above the maximum', 'nicht mehr als 3 über dem Maximum')})` : ''}`;
  }

  tablet('Geister der Rache', 'wrath', {
    input: true, ap: 2, needs: 'npc', spirits: true, hint: () => L('3 pain damage per tablet for the targeted enemy; counts as an attack', '3 Schmerzschaden pro Tafel für den markierten Gegner; zählt als Angriff'),
    async run({actor, targets, n, notes}) {
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      if (!foe) return;
      await api.damage(foe, n * 3, {type: 'pain', source: actor});
      notes.push(`${name('Geister der Rache')}: ${label(foe)} ${pain(n * 3)}`);
    }
  });

  tablet('Belebte Objekte', 'animate', {
    input: true, ap: 2, spirits: true, anytime: true, when: (actor, combat) => !fight(combat) || !api.isUsed(actor, 'Belebte Objekte', 'combat'),
    hint: () => L('one object per tablet comes alive (nothing heavier than a grown person carries with ease); in a fight once only', 'pro Tafel wird ein Objekt belebt (nichts Schwereres, als ein Erwachsener mühelos trägt); im Kampf nur einmal'),
    async run({actor, n, combat, notes}) {
      if (fight(combat)) await api.once(actor, 'Belebte Objekte', 'combat');
      await E.addEffect(actor, '§Belebte Objekte', {value: E.effectValue(actor, '§Belebte Objekte') + n});
      notes.push(`${label(actor)}: ${many(E.effectValue(actor, '§Belebte Objekte'), L('animated object', 'belebtes Objekt'), L('animated objects', 'belebte Objekte'))}. ${L('They do small things on their own; in a fight you can send one at a leader (action panel).', 'Sie erledigen Kleinigkeiten von selbst; im Kampf kannst du eines auf einen Anführer hetzen (Aktionsleiste).')}`);
    }
  });
  P('§Belebte Objekte', {
    actions: ({actor, combat}) => (fight(combat) && E.effectValue(actor, '§Belebte Objekte') > 0 ? [
      {id: 'ram', label: `${name('Belebte Objekte')}: ${L('an object distracts or rams the targeted leader', 'ein Objekt lenkt den markierten Anführer ab oder rammt ihn')}`, cost: {ap: 2}, needs: 'npc', hint: L('an elixir die of penalty levels', 'ein Elixierwürfel Malusstufen')},
      {id: 'smashed', label: `${name('Belebte Objekte')}: ${L('an enemy spent an action to destroy one', 'ein Gegner hat mit einer Handlung eines zerstört')} (${E.effectValue(actor, '§Belebte Objekte')})`, cost: {}}
    ] : null),
    async act({id, actor, targets, notes}) {
      const left = E.effectValue(actor, '§Belebte Objekte');
      if (id === 'smashed' && left > 0) {
        if (left > 1) await E.addEffect(actor, '§Belebte Objekte', {value: left - 1});
        else await E.removeEffect(actor, '§Belebte Objekte');
        notes.push(`${label(actor)}: ${many(left - 1, L('animated object left', 'belebtes Objekt übrig'), L('animated objects left', 'belebte Objekte übrig'))}`);
        return;
      }
      if (id !== 'ram') return;
      const foe = leaderIn(targets);
      if (!foe) {
        notes.push(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));
        return;
      }
      const rolled = await api.elixirDice(1);
      notes.push(`${label(foe)}: ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', rolled)} (${L('elixir die', 'Elixierwürfel')} ${rolled})`);
    }
  });

  tablet('Gelenkter Geist', 'guide', {
    input: true, ap: 0, spirits: true, anytime: true, when: (actor, combat) => !fight(combat) && !E.hasEffect(actor, '§Gelenkter Geist'),
    hint: () => L('guided spirits for about an hour, unseen scouts within a kilometre; new ones only after a night\'s rest', 'gelenkte Geister für etwa eine Stunde, unsichtbare Kundschafter im Umkreis von einem Kilometer; neue erst nach einer Nachtruhe'),
    async run({actor, n, notes}) {
      await E.addEffect(actor, '§Gelenkter Geist', {value: n, strain: 0, keep: true});
      notes.push(`${label(actor)}: ${many(n, L('guided spirit', 'gelenkter Geist'), L('guided spirits', 'gelenkte Geister'))}. ${L('Every order that moves one costs a blood die of pain damage; at 7 points the link to that spirit breaks.', 'Jeder Befehl, der einen bewegt, kostet einen Blutwürfel Schmerzschaden; bei 7 Punkten reißt die Verbindung zu diesem Geist.')}`);
    }
  });
  P('§Gelenkter Geist', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'order', label: `${name('Gelenkter Geist')}: ${L('an order that moves the spirit', 'ein Befehl, der den Geist bewegt')} (${E.effectValue(actor, '§Gelenkter Geist')})`, cost: {}},
      {id: 'gone', label: `${name('Gelenkter Geist')}: ${L('the hour is over / you have rested', 'die Stunde ist um / du hast geruht')}`, cost: {}}
    ]),
    async act({id, actor, notes}) {
      const state = E.effectsOf(actor).find((e) => e.name === '§Gelenkter Geist');
      if (!state) return;
      if (id === 'gone') {
        await E.removeEffect(actor, '§Gelenkter Geist');
        return;
      }
      if (id !== 'order' || num(state.value) < 1) return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) await api.damage(actor, rolled, {type: 'pain'});
      const strain = num(state.strain) + rolled;
      const broken = strain >= 7;
      await E.addEffect(actor, '§Gelenkter Geist', {value: num(state.value) - (broken ? 1 : 0), strain: broken ? 0 : strain, keep: true});
      notes.push(`${label(actor)}: ${pain(rolled)} (${strain} / 7)${broken ? ` – ${L('the link to this spirit breaks.', 'die Verbindung zu diesem Geist reißt.')} ${many(num(state.value) - 1, L('spirit left', 'Geist übrig'), L('spirits left', 'Geister übrig'))}` : ''}`);
    }
  });

  tablet('Wandelnde Leiche', 'raise', {
    input: true, ap: 2, spirits: true, anytime: true,
    hint: () => L('per tablet one defeated mob rises as a level-1 mob friend, until the next night\'s rest at the latest', 'pro Tafel erhebt sich ein besiegter Bandengegner als Bandenfreund der Stufe 1, längstens bis zur nächsten Nachtruhe'),
    async run({actor, n, notes}) {
      await api.gear.friends?.add(actor, {source: 'Wandelnde Leiche', name: 'Wandelnde Leiche', level: 1, count: n});
      notes.push(`${label(actor)}: ${api.gear.friends?.line(actor) ?? n}`);
    }
  });

  tablet('Geister der Intuition', 'insight', {
    input: true, ap: 2, spirits: true, anytime: true, hint: () => L('1 Idea per tablet, up to 3 above the maximum', '1 Idee pro Tafel, bis zu 3 über dem Maximum'),
    async run({actor, n, notes}) {
      notes.push(`${label(actor)}: ${await ideaOver(actor, n)}`);
    }
  });

  tablet('Geisterhafter Lenker', 'steer', {
    input: true, ap: 2, needs: 'hunter', spirits: true,
    hint: () => L('a targeted hunter below 0 LP or out of the fight, if the player agrees: +3 LP per tablet, fights on without speech or powers, and drops to −10 LP when the fight ends; once per fight and hunter', 'ein markierter Jäger unter 0 Lep oder ausgeschieden, wenn der Spieler zustimmt: +3 Lep pro Tafel, kämpft ohne Sprache und Jägerkräfte weiter und fällt am Ende des Kampfes auf −10 Lep; einmal pro Kampf und Jäger'),
    async run({actor, targets, n, notes}) {
      const who = hunterIn(targets, actor);
      if (!who || num(who.system?.health?.value) >= 0 || E.hasEffect(who, '§Geisterhafter Lenker')) {
        await setTablets(actor, tablets(actor) + n);
        notes.push(L('That needs a hunter below 0 LP who has not been steered in this fight – the tablets are kept.', 'Dafür braucht es einen Jäger unter 0 Lep, der in diesem Kampf noch nicht gelenkt wurde – die Tafeln bleiben erhalten.'));
        return;
      }
      await E.addEffect(who, '§Geisterhafter Lenker', {});
      await who.update({'system.health.value': num(who.system.health.value) + n * 3});
      notes.push(`${label(who)}: +${n * 3} ${L('LP', 'Lep')} (${num(who.system.health.value)}). ${L('The spirits move the body: no speech, no hunter powers.', 'Die Geister lenken den Körper: keine Sprache, keine Jägerkräfte.')}`);
    }
  });
  P('§Geisterhafter Lenker', {
    async combatEnd({actor, notes}) {
      await actor.update({'system.health.value': -10});
      notes.push(`${label(actor)} – ${name('Geisterhafter Lenker')}: ${L('the spirits let go; −10 LP.', 'die Geister lassen los; −10 Lep.')}`);
    }
  });

  // --- Universaltalent: every esprit star is a success on Akademisches Wissen
  P('Universaltalent', {
    postRoll({ctx, skillName}) {
      if ((skillName ?? ctx.name) !== 'Akademisches Wissen' || ctx.espritUsed || num(ctx.esprit) < 1) return;
      ctx.successes = num(ctx.successes) + num(ctx.esprit);
      ctx.espritUsed = true;
      ctx.notes.push(`${name('Universaltalent')}: +${num(ctx.esprit)}${num(ctx.successes) >= 5 ? L(' – 5 or more: 1 Idea or 1 Quintessence (action panel)', ' – 5 oder mehr: 1 Idee oder 1 Quintessenz (Aktionsleiste)') : ''}`);
    },
    actions: () => [['ideen', L('Idea', 'Idee')], ['quintessenz', L('Quintessence', 'Quintessenz')]].map(([key, word]) => ({id: `talent:${key}`, label: `${name('Universaltalent')}: ${L('5 or more successes on Akademisches Wissen', '5 oder mehr Erfolge auf Akademisches Wissen')} – 1 ${word}`, cost: {}})),
    async act({id, actor, notes}) {
      if (!String(id).startsWith('talent:')) return;
      const key = String(id).slice(7);
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 1)} ${key === 'ideen' ? L('Idea', 'Idee') : L('Quintessence', 'Quintessenz')}`);
    }
  });

  // --- Füsilier
  P('In die Irre führen', {
    rollBonus({actor, mode, skillName, target}) {
      if (mode !== 'attack' || !FIREARMS.includes(skillName) || !target) return 0;
      const mine = iniOf(actor);
      const theirs = iniOf(target);
      return mine !== null && theirs !== null && theirs < mine ? mine - theirs : 0;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gear                                                                */
  /* ------------------------------------------------------------------ */

  P('Karnevalsmaske', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Redekunst', 'Praktisches Wissen'].includes(skillName)
      ? {id: 'Karnevalsmaske', label: `${name('Karnevalsmaske')}: ${L('in a town that keeps carnival – 1 per full 20 Gulden the mask cost', 'in einer Stadt, die Karneval feiert – 1 pro volle 20 Gulden Kaufpreis')}`, cost: {}, max: 5, hint: '+1'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' ? num(chosen?.Karnevalsmaske) : 0)
  });

  P('Trank des starken Geistes', {
    actions: ({actor, item}) => (api.countItem(actor, item?.name ?? 'Trank des starken Geistes') > 0
      ? {id: 'mind', label: L('drink', 'trinken'), cost: {}, hint: L('+5 on Geistesstärke against powers that work on you, for a number of days only the GM knows (at most 5); a second dose while it lasts makes you sick', '+5 auf Geistesstärke gegen Kräfte, die auf dich wirken, für eine Zahl von Tagen, die nur die HeXXenmeisterin kennt (höchstens 5); eine zweite Dosis während der Wirkung macht dich krank')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'mind' || !(await api.consume(actor, item?.name ?? 'Trank des starken Geistes'))) return;
      if (E.hasEffect(actor, '§Starker Geist')) {
        const lost = await api.bloodDice(1);
        await E.removeEffect(actor, '§Starker Geist');
        if (lost > 0) await api.damage(actor, lost, {ignoreArmor: true});
        notes.push(`${label(actor)}: ${L(`sick – ${lost} LP lost, and both doses are wasted.`, `Übelkeit – ${lost} Lep verloren, und beide Dosen sind dahin.`)}`);
        return;
      }
      await E.addEffect(actor, '§Starker Geist', {keep: true});
      notes.push(`${label(actor)}: ${L('the potion works.', 'der Trank wirkt.')}`);
      await whisperGm(`<b>${name('Trank des starken Geistes')}</b> – ${foundry.utils.escapeHTML(label(actor))}: ${many(await api.elixirDice(1), L('day', 'Tag'), L('days', 'Tage'))}`);
    }
  });
  P('§Starker Geist', {
    options: ({skillName}) => (skillName === 'Geistesstärke' ? {id: 'Starker Geist', label: `${name('Trank des starken Geistes')}: ${L('a comparative test against you', 'eine vergleichende Probe gegen dich')}`, cost: {}, max: 1, hint: '+5'} : null),
    rollBonus: ({skillName, chosen}) => (skillName === 'Geistesstärke' && num(chosen?.['Starker Geist']) ? 5 : 0),
    actions: ({combat}) => (fight(combat) ? null : {id: 'off', label: `${name('Trank des starken Geistes')}: ${L('it has worn off', 'die Wirkung ist vorbei')}`, cost: {}}),
    async act({id, actor}) {
      if (id === 'off') await E.removeEffect(actor, '§Starker Geist');
    }
  });

  P('Emser Heilwasser', {
    actions: ({actor, item, combat}) => (api.countItem(actor, item?.name ?? 'Emser Heilwasser') > 0
      ? {id: 'spa', label: L('drink', 'trinken'), cost: fight(combat) ? {ap: 1} : {}, hint: L('all penalty levels go, an elixir die of buffer LP; cross off an MH box', 'alle Malusstufen verschwinden, ein Elixierwürfel Puffer-Lep; streiche ein MH-Kästchen')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'spa') return;
      const why = api.boxes.magicBlocked(actor);
      if (why) {
        notes.push(why);
        return 'refund';
      }
      if (!(await api.consume(actor, item?.name ?? 'Emser Heilwasser'))) return;
      await A.setInfluence(actor, 'penaltyLevel', 0);
      notes.push(`${label(actor)}: ${influence('penaltyLevel')} 0, +${await api.addBuffer(actor, await api.elixirDice(1))} ${L('buffer LP', 'Puffer-Lep')} ${await api.boxes.note(actor)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits                                                        */
  /* ------------------------------------------------------------------ */

  const distracting = () => api.combatants().npcs.filter((n) => alive(n) && traits(n).some((tr) => /^(ablenkend|distracting)/i.test(tr.name))).length;
  P('Ablenkend', {
    async combatStart() {
      if (!groupEffect('§Ablenkend')) await E.addCombatEffect({name: '§Ablenkend'});
    }
  });
  P('§Ablenkend', {
    options: () => {
      const n = distracting();
      return n > 0 ? {id: 'Ablenkend', label: `${name('Ablenkend')}: ${L('how many such enemies are bound to you', 'wie viele solche Gegner an dich gebunden sind')}`, cost: {}, max: n, hint: '−1'} : null;
    },
    rollBonus: ({chosen}) => -num(chosen?.Ablenkend)
  });

  const remind = (trait, text) => P(trait, {
    combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name(trait)}: ${text()}`);
    }
  });
  remind('Informationsbeschaffung', () => L('while it stands free it shoots at the hunter with the least armour (then the fewest LP).', 'solange er freisteht, schießt er auf den Jäger mit dem geringsten Panzerwert (dann den wenigsten Lep).'));
  remind('Wache', () => L('while it stands free it intercepts hunters who move towards a leader.', 'solange er freisteht, fängt er Jäger ab, die sich auf einen Anführer zubewegen.'));
  P('Höhere Beschwörung', {});

  P('Hex-Reaktion', {
    // "sobald ein Jäger KP verbraucht" (Geisterhafter Rhein): a group effect watches the hunters' rolls
    async combatStart({item}) {
      if (/\bKP\b/i.test(textOf(item)) && !groupEffect('§Kp-Reaktion')) await E.addCombatEffect({name: '§Kp-Reaktion'});
    },
    async postDamage({side, actor, item, result, notes, first}) {
      if (side !== 'attacker' || !/5\+?\s*Erfolge/i.test(textOf(item)) || num(result.attackSuccesses) < 5 || !first('Hex-Reaktion')) return;
      notes.push(`${name('Hex-Reaktion')}: +1 Hex (${await api.gainHex(actor, 1)})`);
    },
    // "sobald ein Jäger an die Reihe kommt, der … innere Schadensstufe" (Terra Italica): counted once a round
    async roundStart({actor, item, notes}) {
      if (!/an die Reihe kommt/i.test(textOf(item)) || !/inner/i.test(textOf(item)) || !alive(actor)) return;
      const poisoned = api.combatants().hunters.filter((h) => num(A.influenceLevels(h).innerDamage) > 0).length;
      if (poisoned > 0) notes.push(`${label(actor)} – ${name('Hex-Reaktion')}: +${poisoned} Hex (${await api.gainHex(actor, poisoned)})`);
    },
    async ini0({actor, item, notes}) {
      const text = textOf(item);
      // "sobald ein Jäger äußere Schadensstufen abbaut": compared with what the creature saw at the last Ini 0
      if (/äußere Schadensstufen abbau/i.test(text) && alive(actor)) {
        const seen = E.effectsOf(actor).find((e) => e.name === '§Hex-Reaktion')?.outer ?? {};
        const now = Object.fromEntries(api.combatants().hunters.map((h) => [h.id, num(A.influenceLevels(h).outerDamage)]));
        const shed = Object.keys(now).filter((id) => seen[id] !== undefined && now[id] < seen[id]).length;
        await E.addEffect(actor, '§Hex-Reaktion', {outer: now});
        if (shed > 0) notes.push(`${label(actor)} – ${name('Hex-Reaktion')}: +${shed} Hex (${await api.gainHex(actor, shed)})`);
        return;
      }
      // "sobald in einer Runde 2 oder mehr andere … sterben": the fallen of this round
      if (/2 oder mehr/i.test(text) && alive(actor)) {
        const fallen = (game.combat?.combatants ?? []).filter((c) => c.actor && c.actor.uuid !== actor.uuid && ['npcMob', 'npcLeader'].includes(c.actor.type) && (c.defeated || c.actor.statuses?.has('dead'))).length;
        const seen = E.effectValue(actor, '§Hex-Reaktion');
        await E.addEffect(actor, '§Hex-Reaktion', {value: fallen});
        if (fallen - seen >= 2) notes.push(`${label(actor)} – ${name('Hex-Reaktion')}: +1 Hex (${await api.gainHex(actor, 1)})`);
        return;
      }
      if (!/Bandengegner/i.test(text) || !alive(actor)) return;
      const fallen = (game.combat?.combatants ?? []).filter((c) => c.actor?.type === 'npcMob' && (c.defeated || c.actor.statuses?.has('dead'))).length;
      const seen = E.effectValue(actor, '§Hex-Reaktion');
      if (fallen <= seen) return;
      await E.addEffect(actor, '§Hex-Reaktion', {value: fallen});
      notes.push(`${label(actor)} – ${name('Hex-Reaktion')}: +${fallen - seen} Hex (${await api.gainHex(actor, fallen - seen)})`);
    }
  });
  P('§Hex-Reaktion', {});

  // --- Krähenzorn: infection markers, and the test when the fight is over
  P('Krähenzorn', {
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged === true || !result.hit || !A.isHunter(targetActor) || !first('Krähenzorn')) return;
      const to = E.effectValue(targetActor, '§Infektionsmarker') + 1;
      await E.addEffect(targetActor, '§Infektionsmarker', {value: to, keep: true});
      notes.push(`${name('Krähenzorn')}: ${label(targetActor)} – ${many(to, L('infection marker', 'Infektionsmarker'), L('infection markers', 'Infektionsmarker'))}`);
    }
  });
  P('§Infektionsmarker', {
    combatEnd({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Krähenzorn')}: ${L(`roll Unempfindlichkeit at −${E.effectValue(actor, '§Infektionsmarker')} now (action panel).`, `würfle jetzt Unempfindlichkeit mit −${E.effectValue(actor, '§Infektionsmarker')} (Aktionsleiste).`)}`);
    },
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'resist', label: `${name('Krähenzorn')}: ${L('did you catch it?', 'hast du dich angesteckt?')}`, cost: {}, roll: 'Unempfindlichkeit', mod: -E.effectValue(actor, '§Infektionsmarker')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'resist') return;
      await E.removeEffect(actor, '§Infektionsmarker');
      notes.push(num(successes) > 0 ? `${label(actor)}: ${L('not infected.', 'nicht infiziert.')}` : `${label(actor)}: ${L('infected with Krähenzorn – the GM has the course of the sickness.', 'mit Krähenzorn infiziert – den Verlauf der Krankheit kennt die HeXXenmeisterin.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy powers on a GM card                                           */
  /* ------------------------------------------------------------------ */

  P('Krähenschwarm', {
    uses: () => ({id: 'crows', label: L('the crows dive at every hunter on the ground', 'die Krähen stürzen sich auf jeden Jäger am Boden'), cost: {hex: 3}, max: 9}),
    async react({id, notes}) {
      if (id !== 'crows') return;
      const lines = [];
      for (const hunter of api.combatants().hunters) {
        const rolled = await api.elixirDice(1);
        await E.addEffect(hunter, '§Krähenschwarm', {value: E.effectValue(hunter, '§Krähenschwarm') + rolled});
        lines.push(`${label(hunter)} ${rolled}`);
      }
      notes.push(`${name('Krähenschwarm')}: ${lines.join(', ')} ${L('pain damage. Each hunter ducks (1 AP, Ausweichen: 1 less per success) or takes it – action panel; what is still open at Ini 0 is taken.', 'Schmerzschaden. Jeder Jäger duckt sich (1 Ap, Ausweichen: 1 weniger pro Erfolg) oder nimmt ihn hin – Aktionsleiste; was in Ini 0 noch offen ist, wird hingenommen.')}`);
    }
  });
  const peck = async (actor, less, notes) => {
    const dmg = Math.max(0, E.effectValue(actor, '§Krähenschwarm') - Math.max(0, num(less)));
    await E.removeEffect(actor, '§Krähenschwarm');
    if (dmg > 0) await api.damage(actor, dmg, {type: 'pain'});
    notes.push(`${name('Krähenschwarm')}: ${label(actor)} ${pain(dmg)}`);
  };
  P('§Krähenschwarm', {
    actions: ({actor}) => (E.effectValue(actor, '§Krähenschwarm') > 0 ? [
      {id: 'duck', label: `${name('Krähenschwarm')} (${E.effectValue(actor, '§Krähenschwarm')}): ${L('duck away', 'wegducken')}`, cost: {ap: 1}, roll: 'Ausweichen'},
      {id: 'bear', label: `${name('Krähenschwarm')} (${E.effectValue(actor, '§Krähenschwarm')}): ${L('take it', 'hinnehmen')}`, cost: {}}
    ] : null),
    async act({id, actor, successes, notes}) {
      if (id === 'duck') await peck(actor, successes, notes);
      else if (id === 'bear') await peck(actor, 0, notes);
    },
    async ini0({actor, notes}) {
      if (E.effectValue(actor, '§Krähenschwarm') > 0) await peck(actor, 0, notes);
    }
  });

  // Kochendes Blut: after a loss of LP the hunter gives up a blood die of Coups or Ideas
  P('Kochendes Blut', {
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !A.isHunter(targetActor) || num(result.target?.lepLost) < 1 || !first(`blut:${targetActor.uuid}`)) return;
      await E.addEffect(targetActor, '§Kochendes Blut', {});
      notes.push(`${name('Kochendes Blut')}: ${label(targetActor)} ${L('loses a blood die of Coups or Ideas – the choice is in the action panel.', 'verliert einen Blutwürfel Coups oder Ideen – die Wahl steht in der Aktionsleiste.')}`);
    }
  });
  P('§Kochendes Blut', {
    actions: () => [['coups', 'Coups'], ['ideen', L('Ideas', 'Ideen')]].map(([key, word]) => ({id: `boil:${key}`, label: `${name('Kochendes Blut')}: ${L('lose a blood die of', 'verliere einen Blutwürfel')} ${word}`, cost: {}})),
    async act({id, actor, notes}) {
      if (!String(id).startsWith('boil:')) return;
      const key = String(id).slice(5);
      await E.removeEffect(actor, '§Kochendes Blut');
      const lost = Math.min(res(actor, key), await api.bloodDice(1));
      if (lost > 0) await actor.update({[`system.resources.${key}`]: res(actor, key) - lost});
      notes.push(`${label(actor)}: −${lost} ${key === 'coups' ? 'Coups' : L('Ideas', 'Ideen')}`);
    }
  });

  P('Faulendes Fleisch', {
    uses: () => [
      {id: 'mend', label: L('up to two targeted mobs are whole again', 'bis zu zwei markierte Bandengegner sind wieder unversehrt'), cost: {hex: 1}, max: 9},
      {id: 'feed', label: L('up to two targeted mobs die; it heals their levels × 3', 'bis zu zwei markierte Bandengegner sterben; er heilt ihre Stufen × 3'), cost: {hex: 1}, max: 9}
    ],
    async react({id, actor, targets, notes}) {
      if (id !== 'mend' && id !== 'feed') return;
      const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m)).slice(0, 2);
      if (!mobs.length) {
        await api.gainHex(actor, 1);
        notes.push(L('Target one or two mobs first.', 'Markiere zuerst einen oder zwei Bandengegner.'));
        return;
      }
      if (id === 'mend') {
        for (const mob of mobs) await api.heal(mob, num(mob.system?.health?.wound));
        notes.push(`${name('Faulendes Fleisch')}: ${mobs.map(label).join(', ')} – ${L('whole again.', 'wieder unversehrt.')}`);
        return;
      }
      let levels = 0;
      for (const mob of mobs) if (await api.defeatMob(mob, {source: 'Faulendes Fleisch'})) levels += level(mob);
      notes.push(`${name('Faulendes Fleisch')}: ${label(actor)} +${await api.heal(actor, levels * 3)} ${L('LP', 'Lep')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects of the adventures                               */
  /* ------------------------------------------------------------------ */

  env('Hilfe der Mariannen', {note: () => L('Hilfe der Mariannen: one of the sisters takes on one enemy (take it out of play); the other gives first aid once a round with 7 dice. If they did not come along with the hunters, they arrive in round 2.', 'Hilfe der Mariannen: eine der Schwestern nimmt es mit einem Gegner auf (aus dem Spiel nehmen); die andere leistet einmal pro Runde Erste Hilfe mit 7 Würfeln. Kamen sie nicht mit den Jägern, treffen sie in Runde 2 ein.')});
  env('Flucht', {note: () => L('Flucht: below half its LP the creature flees in its next phase. Recherche at −3 tells a hunter which way it went.', 'Flucht: unter der Hälfte seiner Lep flieht das Wesen in seiner nächsten Phase. Recherche mit −3 verrät einem Jäger die Richtung.')});

  env('Leichenschmaus', {
    value: () => 4,
    note: (value) => `${name('Leichenschmaus')}: ${L(`${num(value)} corpses lie here. With an action the creature feeds on one and heals ${jz() * 5} LP (its power card). A hunter with a torch or the like destroys one as a reaction for 3 AP (action panel).`, `hier liegen ${num(value)} Leichen. Mit einer Handlung labt sich das Wesen an einer und heilt ${jz() * 5} Lep (seine Kraftkarte). Ein Jäger mit Fackel oder Ähnlichem zerstört eine als Reaktion für 3 Ap (Aktionsleiste).`)}`
  });
  const corpses = () => num(groupEffect('§Leichenschmaus')?.value);
  const oneCorpseLess = async () => {
    if (corpses() > 1) await T.setGroupEffect('§Leichenschmaus', (e) => ({...e, value: num(e.value) - 1}));
    else await T.end('Leichenschmaus', false);
  };
  P('§Leichenschmaus', {
    actions: ({combat}) => (fight(combat) && corpses() > 0 ? {id: 'burn', label: `${name('Leichenschmaus')}: ${L('destroy a corpse', 'eine Leiche zerstören')} (${corpses()})`, cost: {ap: 3}} : null),
    async act({id, actor, notes}) {
      if (id !== 'burn' || corpses() < 1) return;
      await oneCorpseLess();
      notes.push(`${label(actor)}: ${many(corpses(), L('corpse left', 'Leiche übrig'), L('corpses left', 'Leichen übrig'))}`);
    }
  });
  P('Leichenschmaus', {
    uses: () => (corpses() > 0 ? {id: 'feast', label: L(`feed on a corpse (${corpses()} left)`, `sich an einer Leiche laben (${corpses()} übrig)`), cost: {}, max: 9} : {id: 'none', label: L('no corpse is left', 'keine Leiche mehr da'), cost: {}, max: 1}),
    async react({id, actor, notes}) {
      if (id !== 'feast' || corpses() < 1) return;
      await oneCorpseLess();
      notes.push(`${label(actor)}: +${await api.heal(actor, jz() * 5)} ${L('LP', 'Lep')}`);
    }
  });

  env('Seelenfalle', {note: () => L(`Seelenfalle: at every round start creatures arrive, by turns ${jz() + 1} of the one kind and ${Math.max(1, jz() - 1)} of the other. Hunters standing free shut the trap down with a group test (2 AP, Handwerken or Akademisches Wissen, ${jz() * 4} successes).`, `Seelenfalle: zu Beginn jeder Runde treffen Wesen ein, abwechselnd ${jz() + 1} der einen und ${Math.max(1, jz() - 1)} der anderen Art. Freistehende Jäger schalten die Falle mit einer Sammelprobe ab (2 Ap, Handwerken oder Akademisches Wissen, ${jz() * 4} Erfolge).`)});
  P('§Seelenfalle', {
    async roundStart({actor, notes}) {
      const state = groupEffect('§Seelenfalle');
      if (!state || !leadHunter(actor)) return;
      const odd = !state.flip;
      await T.setGroupEffect('§Seelenfalle', (e) => ({...e, flip: odd}));
      notes.push(`${name('Seelenfalle')}: ${L(`${odd ? jz() + 1 : Math.max(1, jz() - 1)} mobs of the ${odd ? 'first' : 'second'} kind arrive – place them.`, `${odd ? jz() + 1 : Math.max(1, jz() - 1)} Bandengegner der ${odd ? 'ersten' : 'zweiten'} Art treffen ein – stelle sie auf.`)}`);
    },
    actions: ({combat}) => (fight(combat) && groupEffect('§Seelenfalle')
      ? {id: 'disarm', label: `${name('Seelenfalle')}: ${L('shut the trap down', 'die Falle abschalten')} (${num(groupEffect('§Seelenfalle').progress)} / ${jz() * 4})`, cost: {ap: 2}, roll: ['Handwerken', 'Akademisches Wissen'], hint: L('group test, standing free', 'Sammelprobe, freistehend')} : null),
    async act({id, successes, notes}) {
      const state = groupEffect('§Seelenfalle');
      if (id !== 'disarm' || !state) return;
      const progress = num(state.progress) + Math.max(0, num(successes));
      if (progress < jz() * 4) {
        await T.setGroupEffect('§Seelenfalle', (e) => ({...e, progress}));
        notes.push(`${name('Seelenfalle')}: ${progress} / ${jz() * 4}`);
        return;
      }
      await T.end('Seelenfalle');
      notes.push(`${name('Seelenfalle')}: ${L('the trap is dead.', 'die Falle ist abgeschaltet.')}`);
      await env.start('Hilfe der Verteidiger', notes, {});
    }
  });
  env('Hilfe der Verteidiger', {note: () => L(`Hilfe der Verteidiger: at every Ini 0 the defenders either take ${jz()} levels of mobs out of the fight or deal two elixir dice of damage to the master, past his armour (GM's choice; the dice are rolled for you). At every round start a Janus die: on the symbol he loses an action this round.`, `Hilfe der Verteidiger: in jeder Ini 0 nehmen die Verteidiger entweder ${jz()} Stufen Bandengegner aus dem Kampf oder fügen dem Meister zwei Elixierwürfel Schaden zu, am Panzer vorbei (Wahl der HeXXenmeisterin; die Würfel werden für dich geworfen). Zu Beginn jeder Runde ein Januswürfel: beim Symbol verliert er in dieser Runde eine Handlung.`)});
  P('§Hilfe der Verteidiger', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor)) return;
      const dmg = (await api.elixirDice(1)) * 2;
      notes.push(`${name('Hilfe der Verteidiger')}: ${L(`${jz()} levels of mobs leave the fight, or the master takes ${dmg} damage past his armour.`, `${jz()} Stufen Bandengegner verlassen den Kampf, oder der Meister erleidet ${dmg} Schaden am Panzer vorbei.`)}`);
    },
    async roundStart({actor, notes}) {
      if (leadHunter(actor) && await api.janusBonus(1)) notes.push(`${name('Hilfe der Verteidiger')}: ${L('Janus symbol – the master loses an action this round.', 'Janussymbol – der Meister verliert in dieser Runde eine Handlung.')}`);
    }
  });
}
