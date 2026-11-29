/**
 * Archiv des Wächterbundes IV (first edition, converted to the second): the professions Konverser and
 * Konsekrator with the consecrated objects, the artefacts of the treasure-hunt article that have an effect in
 * play, and the enemy powers that are new in the volume.
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in
 * the books.
 *
 * Conversion: Wissensgebiete is rolled as Akademisches Wissen, Schleuder as Wurfwaffen, Säbel as Schwerter;
 * lightning and fire damage are pain damage; holy damage is ordinary damage that armour does not reduce.
 *
 * Simplifications:
 * - Consecrated objects are items named as in the book ("Weihwasser", "Geweihtes Kreuz" …), counted by quantity.
 * - EH and MH boxes are not tracked: the cards say when one is or is not used.
 * - Seelenraub and Blutbesudelt work once a round at Ini 0 instead of in the creature's own phase.
 * - Artefacts without an effect in a fight (Füllhorn, Trinkschale, Zauberteppich …) are known by name only.
 * - The helmet is an item named "Helm des Hades (Artefakt)": the plain name belongs to a hero power of Mare Monstrum.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const BOWS = ['Armbrüste', 'Armbrust', 'Bögen', 'Bogen'];
const LORE = ['Akademisches Wissen', 'Wissensgebiete'];

export function registerArchiv4(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, leadHunter, hasTrait, airborne, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const lep = (actor) => num(actor?.system?.health?.value);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const has = (actor, item) => api.countItem(actor, item) > 0;
  const gm = () => L('GM', 'HeXXenmeisterin');
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const kindText = (actor) => `${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`;
  const restless = (actor) => isNpc(actor) && (/untot|undead|wiedergänger|skelett|vampir|ghul|geist|ghost/i.test(kindText(actor)) || A.npcProfile(actor).traits.some((tr) => tr.type === 'ethereal'));
  const levels = (actor) => A.influenceLevels(actor);
  /** a penalty on an enemy's attack: dice for a leader, flat for a mob; rolled once per attack */
  const penalty = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes;
    return num(ctx.extra[key]);
  };
  /** one use of a consumable item from the action panel */
  const once = (item, {id, label: text, hint, cost = {}, needs, outside = false, perFight = false, run}) => P(item, {
    actions: ({actor, item: owned, combat}) => {
      if (api.countItem(actor, owned?.name ?? item) < 1 || (outside && fight(combat)) || (perFight && fight(combat) && api.isUsed(actor, item, 'combat'))) return null;
      return {id, label: text(), cost: fight(combat) ? cost : {}, ...(needs ? {needs} : {}), ...(hint ? {hint: hint()} : {})};
    },
    async act(args) {
      if (args.id !== id) return;
      const stop = await run({...args, check: true});
      if (stop === false || !(await api.consume(args.actor, args.item?.name ?? item))) return;
      if (perFight && game.combat?.started) await api.once(args.actor, item, 'combat');
      await run({...args, check: false});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Konverser                                                           */
  /* ------------------------------------------------------------------ */

  P('Hilfsbereitschaft', {
    options: ({mode}) => (mode === 'skill' ? {id: 'Hilfsbereitschaft', label: `${name('Hilfsbereitschaft')}: ${L('easing a friend\'s lasting influence', 'einen anhaltenden Einfluss bei einem Freund lindern')}`, cost: {}, max: 1, hint: L('+2; the action costs 1 AP instead of 2', '+2; die Aktion kostet 1 Ap statt 2')} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.Hilfsbereitschaft) ? 2 : 0)
  });

  const ground = () => num(groupEffect('§Gesegneter Boden')?.value);
  P('Boden segnen', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Boden segnen', 'combat')
      ? {id: 'ground', cost: {ap: 3}, roll: 'Muskelspiel', hint: L('the successes are ground points: at every Ini 0 each hunter heals that many LP, then one point goes; once a fight', 'die Erfolge sind Bodenpunkte: in jeder Ini 0 heilt jeder Jäger so viele Lep, dann verfällt ein Punkt; einmal pro Kampf')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'ground') return;
      await api.once(actor, 'Boden segnen', 'combat');
      if (num(successes) < 1) {
        notes.push(`${name('Boden segnen')}: ${L('the ground stays as it was.', 'der Boden bleibt, wie er war.')}`);
        return;
      }
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Gesegneter Boden'), {name: '§Gesegneter Boden', value: ground() + num(successes), declined: []}]);
      notes.push(`${name('Boden segnen')}: ${many(ground(), L('ground point', 'Bodenpunkt'), L('ground points', 'Bodenpunkte'))}`);
    }
  });
  P('§Gesegneter Boden', {
    actions: ({actor, combat}) => (fight(combat) && ground() > 0 && !(groupEffect('§Gesegneter Boden')?.declined ?? []).includes(actor.uuid)
      ? {id: 'decline', label: L('no healing from the ground this round', 'in dieser Runde keine Heilung durch den Boden'), cost: {}, hint: L('it counts as magical healing: declining saves the MH box', 'sie zählt als Magische Heilung: der Verzicht spart das MH-Kästchen')} : null),
    async act({id, actor, notes}) {
      if (id !== 'decline' || ground() < 1) return;
      await setGroupEffect('§Gesegneter Boden', (e) => ({...e, declined: [...(e.declined ?? []), actor.uuid]}));
      notes.push(`${label(actor)}: ${L('steps off the blessed ground for this round.', 'verzichtet in dieser Runde auf den gesegneten Boden.')}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || ground() < 1) return;
      const declined = groupEffect('§Gesegneter Boden')?.declined ?? [];
      const healed = [];
      for (const hunter of T.hunters().filter((h) => !declined.includes(h.uuid))) healed.push(`${label(hunter)} +${await api.heal(hunter, ground())}`);
      const left = ground() - 1;
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Gesegneter Boden'), ...(left > 0 ? [{name: '§Gesegneter Boden', value: left, declined: []}] : [])]);
      notes.push(`${name('Boden segnen')}: ${healed.join(', ') || L('nobody heals', 'niemand heilt')} ${L('LP (magical healing)', 'Lep (Magische Heilung)')} – ${many(left, L('ground point', 'Bodenpunkt'), L('ground points', 'Bodenpunkte'))} ${L('left', 'übrig')}`);
    }
  });

  P('Reinigende Natur', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Reinigende Natur', 'combat')
      ? {id: 'nature', cost: {ap: 3}, roll: LORE, hint: L('the successes are nature points: once a round they are dealt as damage among ground-bound unnatural enemies, then one point goes', 'die Erfolge sind Naturpunkte: einmal pro Runde werden sie als Schaden auf bodengebundene widernatürliche Gegner verteilt, dann verfällt ein Punkt')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'nature') return;
      await api.once(actor, 'Reinigende Natur', 'combat');
      if (num(successes) > 0) await E.addEffect(actor, '§Naturpunkte', {value: num(successes)});
      notes.push(`${label(actor)}: ${many(Math.max(0, num(successes)), L('nature point', 'Naturpunkt'), L('nature points', 'Naturpunkte'))}`);
    }
  });
  P('§Naturpunkte', {
    actions: ({actor, combat}) => (fight(combat) && E.effectValue(actor, '§Naturpunkte') > 0 && !api.isUsed(actor, 'Naturpunkte', 'round')
      ? {id: 'cleanse', label: L(`${E.effectValue(actor, '§Naturpunkte')} damage, shared out among the targeted enemies`, `${E.effectValue(actor, '§Naturpunkte')} Schaden, verteilt auf die markierten Gegner`), cost: {}, needs: 'npc', hint: L('only ground-bound unnatural enemies; immunities, armour and reduction do not count', 'nur bodengebundene widernatürliche Gegner; Immunitäten, Pw und Schadensreduzierung zählen nicht')} : null),
    async act({id, actor, targets, notes}) {
      const points = E.effectValue(actor, '§Naturpunkte');
      if (id !== 'cleanse' || points < 1 || api.isUsed(actor, 'Naturpunkte', 'round')) return;
      const foes = (targets ?? []).filter((a) => unnatural(a) && alive(a) && !airborne(a));
      if (!foes.length) {
        notes.push(`${name('Reinigende Natur')}: ${L('none of the targeted enemies is unnatural and on the ground.', 'keiner der markierten Gegner ist widernatürlich und am Boden.')}`);
        return;
      }
      await api.once(actor, 'Naturpunkte', 'round');
      const share = new Map();
      for (let i = 0; i < points; i++) share.set(foes[i % foes.length], num(share.get(foes[i % foes.length])) + 1);
      const dealt = [];
      for (const [foe, n] of share) {
        await api.damage(foe, n, {type: 'normal', ignoreArmor: true, source: actor});
        dealt.push(`${label(foe)} ${n}`);
      }
      if (points > 1) await E.addEffect(actor, '§Naturpunkte', {value: points - 1});
      else await E.removeEffect(actor, '§Naturpunkte');
      notes.push(`${name('Reinigende Natur')}: ${dealt.join(', ')} ${L('damage', 'Schaden')} – ${many(points - 1, L('nature point', 'Naturpunkt'), L('nature points', 'Naturpunkte'))} ${L('left', 'übrig')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Konsekrator                                                         */
  /* ------------------------------------------------------------------ */

  P('Sakrale Elixiere', {
    actions: ({combat}) => [
      {id: 'sacral:self', label: L('your next elixir or remedy', 'dein nächstes Elixier oder Kräutermittel'), cost: {}, hint: L('a Janus die when it is taken: its symbol saves the MH box, the blank side rolls the elixir die twice and keeps the better', 'ein Januswürfel bei der Einnahme: sein Symbol spart das MH-Kästchen, die leere Seite würfelt den Elixierwürfel doppelt und behält den besseren')},
      {id: 'sacral:other', label: L('the targeted hunter\'s next elixir or remedy', 'das nächste Elixier oder Kräutermittel des markierten Jägers'), cost: fight(combat) ? {ap: 1} : {}, needs: 'hunter'}
    ],
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('sacral:')) return;
      const who = id === 'sacral:other' ? hunterIn(targets, actor) : actor;
      if (!who) return;
      await E.addEffect(who, '§Sakrales Elixier', {keep: true});
      notes.push(`${label(who)}: ${L('the next elixir is hallowed.', 'das nächste Elixier ist geweiht.')}`);
    }
  });
  P('§Sakrales Elixier', {});
  G.dieHooks?.push(async ({kind, die, rolled, actor}) => {
    if (kind !== 'elixir' || die !== 'elixir' || !actor || !E.hasEffect(actor, '§Sakrales Elixier')) return rolled;
    await E.removeEffect(actor, '§Sakrales Elixier');
    const line = (text) => api.note(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(`${name('Sakrale Elixiere')}: ${text}`)}</div>`);
    if (await api.janusBonus(1)) {
      await line(L('the Janus symbol – no MH box is used.', 'das Janussymbol – es wird kein MH-Kästchen verbraucht.'));
      return rolled;
    }
    const second = await api.elixirDice(1);
    await line(L(`the blank side – an MH box is used, the elixir die is rolled twice (${rolled} and ${second}).`, `die leere Seite – ein MH-Kästchen wird verbraucht, der Elixierwürfel doppelt geworfen (${rolled} und ${second}).`));
    return Math.max(num(rolled), second);
  });

  P('Weihe', {
    actions: ({actor, combat}) => (fight(combat) ? null
      : {id: 'consecrate', label: L('consecrate objects', 'Objekte weihen'), cost: {}, roll: has(actor, 'Transportabler Weihaltar') ? [...LORE, 'Geistesstärke'] : LORE, hint: L('one consecrated object of a recipe you know per success', 'pro Erfolg ein geweihtes Objekt eines Rezepts, das du beherrschst')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'consecrate') return;
      notes.push(`${label(actor)}: ${many(Math.max(0, num(successes)), L('consecrated object', 'geweihtes Objekt'), L('consecrated objects', 'geweihte Objekte'))} – ${L('add them to your sheet.', 'trage sie auf deinem Bogen ein.')}`);
    }
  });
  P('Geweihte Seele', {
    rollBonus: ({skillName}) => (skillName === 'Geistesstärke' ? 1 : 0)
  });
  for (const plain of ['Geweihtes Wasser', 'Geweihte Flammen', 'Geweihtes Holz', 'Geweihte Speisen', 'Heilige Umgebung', 'Geweihte Geschosse', 'Weihekunde I', 'Weihekunde II', 'Transportabler Weihaltar', 'Compendium Benedictionale', 'Benediktionale']) P(plain, {});

  P('Abendmahl', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'supper', label: L('hold the supper with the targeted hunters', 'das Abendmahl mit den markierten Jägern feiern'), cost: {}, hint: L('uses 1 Geweihtes Brot, 1 Geweihter Wein and a Hostie for everyone; each rolls an elixir die of Blessings', 'verbraucht 1 Geweihtes Brot, 1 Geweihten Wein und eine Hostie für jeden; jeder würfelt Elixierwürfel Segnungen')}),
    async act({id, actor, targets, notes}) {
      if (id !== 'supper') return;
      const guests = [actor, ...(targets ?? []).filter((a) => A.isHunter(a) && a.uuid !== actor.uuid)];
      if (!has(actor, 'Geweihtes Brot') || !has(actor, 'Geweihter Wein') || api.countItem(actor, 'Hostie') < guests.length) {
        notes.push(`${name('Abendmahl')}: ${L(`needs 1 Geweihtes Brot, 1 Geweihter Wein and ${guests.length} Hostie.`, `braucht 1 Geweihtes Brot, 1 Geweihten Wein und ${guests.length} Hostie.`)}`);
        return;
      }
      await api.consume(actor, 'Geweihtes Brot');
      await api.consume(actor, 'Geweihter Wein');
      for (let i = 0; i < guests.length; i++) await api.consume(actor, 'Hostie');
      for (const guest of guests) notes.push(`${label(guest)}: +${await api.gainResource(guest, 'segnungen', await api.elixirDice(1))} ${game.i18n.localize('HXA.resource.segnungen')}`);
    }
  });

  const markers = () => num(groupEffect('§Weihe-Marker')?.value);
  const addMarkers = (n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Weihe-Marker'), {name: '§Weihe-Marker', value: Math.min(5, markers() + n)}]);
  P('Standort-Weihe', {
    actions: ({actor, combat}) => (fight(combat) && markers() < 5 ? [
      ...(res(actor, 'segnungen') > 0 ? [{id: 'site:bless', label: L('give up Blessings', 'Segnungen opfern'), cost: {ap: 3}, costPer: {segnungen: 1}, input: {min: 1, max: Math.min(5 - markers(), res(actor, 'segnungen'))}, hint: L('a marker each; never more than 5 lie out', 'je ein Marker; nie liegen mehr als 5 aus')}] : []),
      {id: 'site:object', label: L('give up consecrated objects', 'geweihte Objekte opfern'), cost: markers() > 0 ? {} : {ap: 3}, input: {min: 1, max: 5 - markers()}, hint: L('a marker each; strike them off your sheet. Free when it adds to Blessings you gave up in the same action', 'je ein Marker; streiche sie von deinem Bogen. Frei, wenn es Segnungen derselben Aktion ergänzt')}
    ] : null),
    async act({id, actor, value, notes}) {
      if (!String(id).startsWith('site:') || markers() >= 5) return;
      const n = Math.min(5 - markers(), Math.max(1, num(value)));
      await addMarkers(n);
      notes.push(`${label(actor)} – ${name('Standort-Weihe')}: ${many(markers(), L('consecration marker', 'Weihe-Marker'), L('consecration markers', 'Weihe-Marker'))}${id === 'site:object' ? ` – ${L(`strike ${n} consecrated objects off your sheet.`, `streiche ${n} geweihte Objekte von deinem Bogen.`)}` : ''}`);
    }
  });
  P('§Weihe-Marker', {
    actions: ({combat}) => (fight(combat) && markers() > 0 ? {id: 'hallow', label: `${L('take a marker: reroll the blessing die of the roll you just made', 'einen Marker nehmen: den Segnungswürfel der eben gewürfelten Probe neu würfeln')} (${markers()})`, cost: {}} : null),
    async act({id, actor, notes}) {
      if (id !== 'hallow' || markers() < 1) return;
      const left = markers() - 1;
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Weihe-Marker'), ...(left > 0 ? [{name: '§Weihe-Marker', value: left}] : [])]);
      notes.push(`${label(actor)}: ${L('rerolls the blessing die (by hand)', 'würfelt den Segnungswürfel neu (von Hand)')} – ${many(left, L('marker', 'Marker'), L('markers', 'Marker'))} ${L('left', 'übrig')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Consecrated objects                                                 */
  /* ------------------------------------------------------------------ */

  P('Geweihtes Bild', {
    actions: ({actor, item, combat}) => (api.countItem(actor, item?.name ?? 'Geweihtes Bild') > 0 && !(fight(combat) && api.isUsed(actor, 'Geweihtes Bild', 'combat'))
      ? LASTING.filter((type) => num(levels(actor)[type]) > 0).map((type) => ({id: `icon:${type}`, label: `${influence(type)} −2`, cost: fight(combat) ? {ap: 2} : {}})) : null),
    async act({id, actor, item, notes}) {
      const type = LASTING.find((t) => id === `icon:${t}`);
      if (!type || num(levels(actor)[type]) < 1 || !(await api.consume(actor, item?.name ?? 'Geweihtes Bild'))) return;
      if (game.combat?.started) await api.once(actor, 'Geweihtes Bild', 'combat');
      const to = Math.max(0, num(levels(actor)[type]) - 2);
      await A.setInfluence(actor, type, to);
      notes.push(`${label(actor)}: ${influence(type)} ${to}`);
    }
  });

  once('Geweihtes Brot', {id: 'bread', outside: true, label: () => L('eat during downtime', 'während einer Freizeitaktion essen'), hint: () => L('an elixir die of LP, no EH or MH box; one loaf per downtime action', 'Elixierwürfel Lep, kein EH- oder MH-Kästchen; ein Brot pro Freizeitaktion'),
    run: async ({actor, notes, check}) => {
      if (check) return true;
      notes.push(`${label(actor)}: +${await api.heal(actor, await api.elixirDice(1))} ${L('LP', 'Lep')}`);
      return true;
    }});

  // --- Geweihte Kerze: the restless dead grow weaker round by round
  P('Geweihte Kerze', {
    actions: ({actor, item, combat}) => (fight(combat) && api.countItem(actor, item?.name ?? 'Geweihte Kerze') > 0 && !groupEffect('§Geweihte Kerze') && !groupEffect('§Kerze zerstört')
      ? {id: 'candle', label: L('light it', 'entzünden'), cost: {ap: 2}, hint: L('at every round start each bodiless or undead leader gains a blood die of penalty levels', 'zu Beginn jeder Runde erhält jeder körperlose oder untote Anführer Blutwürfel Malusstufen')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'candle' || groupEffect('§Geweihte Kerze') || groupEffect('§Kerze zerstört') || !(await api.consume(actor, item?.name ?? 'Geweihte Kerze'))) return;
      await E.addCombatEffect({name: '§Geweihte Kerze'});
      notes.push(`${label(actor)}: ${L('the candle burns.', 'die Kerze brennt.')}`);
    }
  });
  P('§Geweihte Kerze', {
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Geweihte Kerze')) return;
      const lines = [];
      for (const foe of api.combatants().npcs.filter((n) => isLeader(n) && alive(n) && restless(n))) {
        const rolled = await api.bloodDice(1);
        if (rolled > 0) lines.push(`${label(foe)}: ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', rolled)}`);
      }
      if (lines.length) notes.push(`${name('Geweihte Kerze')}: ${lines.join(', ')}`);
    },
    actions: ({combat}) => (fight(combat) && groupEffect('§Geweihte Kerze') ? {id: 'snuff', label: `${gm()}: ${L('the targeted enemy destroys the candle', 'der markierte Gegner zerstört die Kerze')}`, cost: {}, needs: 'npc'} : null),
    async act({id, targets, notes}) {
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      if (id !== 'snuff' || !foe || !groupEffect('§Geweihte Kerze')) return;
      const dmg = await api.elixirDice(1);
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Geweihte Kerze'), {name: '§Kerze zerstört'}]);
      await api.damage(foe, dmg, {type: 'pain'});
      notes.push(`${name('Geweihte Kerze')}: ${label(foe)} ${L('puts it out and takes', 'löscht sie und erleidet')} ${pain(dmg)}. ${L('No further candle works in this fight.', 'In diesem Kampf wirkt keine weitere Kerze mehr.')}`);
    }
  });
  P('§Kerze zerstört', {});

  once('Geweihtes Kreuz', {id: 'cross', perFight: true, cost: {ap: 1}, label: () => L('hold it up', 'hochhalten'), hint: () => L('until the fight ends unnatural leaders attack you and use powers on you at −1', 'bis zum Ende des Kampfes greifen widernatürliche Anführer dich mit −1 an und wirken ihre Kräfte mit −1 auf dich'),
    run: async ({actor, notes, check}) => {
      if (check) return !!game.combat?.started;
      await E.addEffect(actor, '§Geweihtes Kreuz', {});
      notes.push(`${label(actor)}: ${L('the cross wards.', 'das Kreuz schützt.')}`);
      return true;
    }});
  P('§Geweihtes Kreuz', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !isLeader(attackerActor) || !unnatural(attackerActor)) return;
      const off = await penalty(ctx, 'cross', attackerActor, 1);
      attack.successes = Math.max(0, num(attack.successes) - off);
      notes.push(`${name('Geweihtes Kreuz')}: −1 ${L('die', 'Würfel')}, −${off} ${L('successes', 'Erfolge')}`);
    }
  });

  once('Geweihtes Lampenöl', {id: 'lamp', outside: true, label: () => L('burn it through a rest', 'während einer Rast entzünden'), hint: () => L('1 Blessing for you and every targeted hunter; one lamp per rest', '1 Segnung für dich und jeden markierten Jäger; eine Lampe pro Rast'),
    run: async ({actor, targets, notes, check}) => {
      if (check) return true;
      for (const who of [actor, ...(targets ?? []).filter((a) => A.isHunter(a) && a.uuid !== actor.uuid)]) notes.push(`${label(who)}: +${await api.gainResource(who, 'segnungen', 1)} ${game.i18n.localize('HXA.resource.segnungen')}`);
      return true;
    }});

  once('Geweihter Wein', {id: 'wine', perFight: true, cost: {ap: 1}, label: () => L('drink', 'trinken'), hint: () => L('an elixir die of buffer LP, no MH box; once a fight', 'Elixierwürfel Puffer-Lep, kein MH-Kästchen; einmal pro Kampf'),
    run: async ({actor, notes, check}) => {
      if (check) return true;
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, await api.elixirDice(1))} ${L('buffer LP', 'Puffer-Lep')}`);
      return true;
    }});

  once('Hostie', {id: 'host', perFight: true, cost: {ap: 1}, label: () => L('eat', 'essen'), hint: () => L('1 LP for every Blessing you hold (they stay); magical healing from 4 LP on; once a fight', '1 Lep für jede Segnung, die du hältst (sie bleiben); ab 4 Lep Magische Heilung; einmal pro Kampf'),
    run: async ({actor, notes, check}) => {
      if (check) return res(actor, 'segnungen') > 0;
      const healed = await api.heal(actor, res(actor, 'segnungen'));
      notes.push(`${label(actor)}: +${healed} ${L('LP', 'Lep')}${healed >= 4 ? ` – ${L('an MH box (at most 3 LP when none is left).', 'ein MH-Kästchen (höchstens 3 Lep, wenn keines mehr frei ist).')}` : ''}`);
      return true;
    }});

  once('Krankenöl', {id: 'oil', cost: {ap: 3, segnungen: 1}, needs: 'hunter', label: () => L('anoint the targeted hunter', 'den markierten Jäger salben'), hint: () => L('one EH or MH box of theirs comes back; once a day for each patient', 'eines seiner EH- oder MH-Kästchen kehrt zurück; einmal pro Tag für jeden Patienten'),
    run: async ({actor, targets, notes, check}) => {
      const who = hunterIn(targets, actor);
      if (check) return !!who;
      notes.push(`${label(who)}: ${L('one EH or MH box is whole again.', 'ein EH- oder MH-Kästchen ist wiederhergestellt.')}`);
      return true;
    }});

  P('Rosenkranz', {
    actions: ({actor, item}) => (api.countItem(actor, item?.name ?? 'Rosenkranz') > 0 ? [['coups', 'Coup'], ['ideen', L('Idea', 'Idee')]].map(([key, word]) => ({id: `bead:${key}`, label: `${L('use it up as', 'verbrauchen als')} 1 ${word}`, cost: {}})) : null),
    async act({id, actor, item, notes}) {
      const key = ['coups', 'ideen'].find((k) => id === `bead:${k}`);
      if (!key || !(await api.consume(actor, item?.name ?? 'Rosenkranz'))) return;
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 1, {overMax: true})} ${key === 'coups' ? 'Coup' : L('Idea', 'Idee')}`);
    }
  });

  once('Salbungsöl', {id: 'anoint', cost: {ap: 3}, label: () => L('anoint yourself or the targeted hunter', 'dich oder den markierten Jäger salben'), hint: () => L('+1 on all tests until the fight or scene ends; counts as first aid; one anointing at a time', '+1 auf alle Proben bis zum Ende des Kampfes oder der Szene; zählt als Erste Hilfe; nur eine Salbung zugleich'),
    run: async ({actor, targets, notes, check}) => {
      const who = hunterIn(targets, actor) ?? actor;
      if (check) return !E.hasEffect(who, '§Gesalbt');
      await E.addEffect(who, '§Gesalbt', {});
      notes.push(`${label(who)}: ${L('+1 on all tests.', '+1 auf alle Proben.')}`);
      return true;
    }});
  P('§Gesalbt', {rollBonus: () => 1});

  // --- Weihrauch: every Hex an unnatural creature holds burns
  P('Weihrauch', {
    actions: ({actor, item, combat}) => (fight(combat) && api.countItem(actor, item?.name ?? 'Weihrauch') > 0 && !groupEffect('§Weihrauch')
      ? {id: 'incense', label: L('light it', 'entzünden'), cost: {ap: 2}, hint: L('at every round start each unnatural creature takes 1 pain damage for every Hex it holds', 'zu Beginn jeder Runde erleidet jede widernatürliche Kreatur 1 Schmerzschaden pro Hex, den sie hält')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'incense' || groupEffect('§Weihrauch') || !(await api.consume(actor, item?.name ?? 'Weihrauch'))) return;
      await E.addCombatEffect({name: '§Weihrauch', immune: []});
      notes.push(`${label(actor)}: ${L('incense fills the air.', 'Weihrauch erfüllt die Luft.')}`);
    }
  });
  P('§Weihrauch', {
    async roundStart({actor, notes}) {
      const smoke = groupEffect('§Weihrauch');
      if (!leadHunter(actor) || !smoke) return;
      const lines = [];
      for (const foe of api.combatants().npcs.filter((n) => unnatural(n) && alive(n) && num(n.system?.hex) > 0 && !(smoke.immune ?? []).includes(n.uuid))) {
        const dmg = num(foe.system.hex);
        await api.damage(foe, dmg, {type: 'pain'});
        lines.push(`${label(foe)} ${dmg}`);
      }
      if (lines.length) notes.push(`${name('Weihrauch')}: ${lines.join(', ')} ${L('pain damage', 'Schmerzschaden')}`);
    },
    actions: ({combat}) => (fight(combat) && groupEffect('§Weihrauch') ? {id: 'clear', label: `${gm()}: ${L('the targeted creature clears the smoke around it', 'die markierte Kreatur vertreibt den Rauch um sich')}`, cost: {}, needs: 'npc'} : null),
    async act({id, targets, notes}) {
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      if (id !== 'clear' || !foe || !groupEffect('§Weihrauch')) return;
      const lost = Math.min(num(foe.system?.hex), await api.bloodDice(1));
      if (lost > 0) await foe.update({'system.hex': num(foe.system.hex) - lost});
      await setGroupEffect('§Weihrauch', (e) => ({...e, immune: [...(e.immune ?? []), foe.uuid]}));
      notes.push(`${name('Weihrauch')}: ${label(foe)} −${lost} Hex – ${L('the smoke no longer touches it in this fight.', 'der Rauch berührt sie in diesem Kampf nicht mehr.')}`);
    }
  });

  G.projectile?.('Weihwasser', L('only against the unnatural: 3 holy damage per blood drop', 'nur gegen Widernatürliches: 3 heiliger Schaden pro Blutstropfen'), async ({actor, target, notes}) => {
    if (!unnatural(target)) {
      notes.push(`${label(target)}: ${L('holy water does nothing to it.', 'Weihwasser bewirkt bei ihm nichts.')}`);
      return;
    }
    const drops = await api.bloodDice(1);
    const dmg = drops * 3 * (G.vulnerable?.(target, /heilig|holy/i) ? 2 : 1);
    if (dmg > 0) await api.damage(target, dmg, {type: 'normal', ignoreArmor: true, source: actor});
    notes.push(`${L('Blood die', 'Blutwürfel')}: ${drops}. ${label(target)}: ${dmg} ${L('holy damage', 'heiliger Schaden')}`);
  });

  /* ------------------------------------------------------------------ */
  /*  Artefacts                                                           */
  /* ------------------------------------------------------------------ */

  /** a button on the result card of a hit that adds a blood die of inner damage */
  const venom = (item, fits, needsLoss) => P(item, {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && fits(ctx) && summary.hit && (!needsLoss || num(summary.lepLost) > 0) && isNpc(targetActor)
      ? {id: item, label: `${name(item)}: ${L('a blood die of inner damage', 'Blutwürfel innere Schadensstufen')}`, cost: {}, hint: L('only when this hit was made with it', 'nur, wenn dieser Treffer damit erzielt wurde')} : null),
    async react({id, targetActor, notes}) {
      if (id !== item || !targetActor) return;
      const rolled = await api.bloodDice(1);
      notes.push(`${name(item)}: ${L('blood die', 'Blutwürfel')} ${rolled} – ${label(targetActor)}: ${influence('innerDamage')} ${rolled > 0 ? await api.addInfluence(targetActor, 'innerDamage', rolled) : num(levels(targetActor).innerDamage)}`);
    }
  });
  venom('Äskulaps Schlangenstab', (ctx) => ctx.name === 'Schlagwaffen', true);
  P('Äskulaps Schlangenstab', {
    actions: ({combat}) => (fight(combat) ? {id: 'staff', label: L('raise the targeted hunter who has dropped out', 'den markierten, ausgeschiedenen Jäger aufrichten'), cost: {ap: 3}, roll: 'Erste Hilfe', needs: 'hunter', hint: L('3 LP per success; once an adventure; works without a free MH box', '3 Lep pro Erfolg; einmal pro Abenteuer; wirkt auch ohne freies MH-Kästchen')} : null),
    async act({id, targets, successes, notes}) {
      const who = hunterIn(targets);
      if (id !== 'staff' || !who) return;
      notes.push(`${label(who)}: +${num(successes) > 0 ? await api.heal(who, num(successes) * 3) : 0} ${L('LP', 'Lep')}`);
    }
  });
  venom('Bogen der Heroen', (ctx) => BOWS.includes(ctx.name), false);

  P('Ambrosia', {
    actions: ({actor, item, combat}) => (api.countItem(actor, item?.name ?? 'Ambrosia') > 0 ? [
      {id: 'morsel:self', label: L('eat a morsel', 'einen Happen essen'), cost: fight(combat) ? {ap: 1} : {}, hint: L('10 LP at once; magical healing', 'sofort 10 Lep; Magische Heilung')},
      {id: 'morsel:give', label: L('give a morsel to the targeted hunter', 'dem markierten Jäger einen Happen geben'), cost: fight(combat) ? {ap: 2} : {}, needs: 'hunter'}
    ] : null),
    async act({id, actor, item, targets, notes}) {
      if (!String(id).startsWith('morsel:')) return;
      const who = id === 'morsel:give' ? hunterIn(targets, actor) : actor;
      if (!who || !(await api.consume(actor, item?.name ?? 'Ambrosia'))) return;
      notes.push(`${label(who)}: +${await api.heal(who, 10)} ${L('LP (an MH box)', 'Lep (ein MH-Kästchen)')}`);
    }
  });

  /** an artefact weapon whose esprit stars add damage without being used up; `box` asks whether it is the weapon in hand */
  const starred = (item, skills, perStar, box) => P(item, {
    options: ({mode, skillName}) => (box && mode === 'attack' && skills.includes(skillName) ? {id: item, label: L(`attacking with ${name(item)}`, `Angriff mit ${name(item)}`), cost: {}, max: 1} : null),
    postRoll({ctx, skillName, chosen}) {
      if (ctx.kind !== 'attack' || !skills.includes(skillName) || (box && !num(chosen?.[item])) || num(ctx.esprit) < 1) return;
      ctx.extra ??= {};
      ctx.extra[`stars:${item}`] = num(ctx.esprit) * perStar;
    },
    preDamage({side, ctx, opts, notes}) {
      const more = num(ctx.extra?.[`stars:${item}`]);
      if (side !== 'attacker' || ctx.kind !== 'attack' || more < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + more;
      notes.push(`${name(item)}: +${more} ${L('damage', 'Schaden')}`);
    }
  });
  starred('Cestus', ['Fausthieb'], 1, false);
  P('Cestus', {
    rollBonus: ({mode, skillName, skill}) => (mode === 'parry' && skillName === 'Fausthieb' ? Math.max(0, -num(skill?.parryMod ?? skill?.system?.parryMod)) : 0)
  });
  starred('Harpe', ['Schwerter', 'Säbel'], 2, true);

  P('Speer der Prokris', {
    options: ({mode, skillName}) => (mode === 'attack' && ['Stangenwaffen', 'Lanzen'].includes(skillName) ? {id: 'Speer der Prokris', label: L(`attacking with ${name('Speer der Prokris')}`, `Angriff mit ${name('Speer der Prokris')}`), cost: {}, max: 1, hint: L('+5; a roll without a single success turns the spear on a friend', '+5; ein Wurf ohne einen einzigen Erfolg wendet den Speer gegen einen Freund')} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.['Speer der Prokris']) ? 5 : 0)
  });

  P('Flügelschuhe', {
    actions: ({combat}) => (fight(combat) ? {id: 'wings', label: L('break away from every enemy', 'von allen Gegnern lösen'), cost: {ap: 1}, hint: L('counts as magical healing', 'zählt als Magische Heilung')} : null),
    act({id, actor, notes}) {
      if (id === 'wings') notes.push(`${label(actor)}: ${L('stands free – an MH box.', 'steht frei – ein MH-Kästchen.')}`);
    }
  });

  P('Goldenes Vlies', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Goldenes Vlies', 'round')
      ? LASTING.filter((type) => num(levels(actor)[type]) > 0).map((type) => ({id: `fleece:${type}`, label: `${L('at Ini 0', 'in Ini 0')}: ${influence(type)} − ${L('blood die', 'Blutwürfel')}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const type = LASTING.find((t) => id === `fleece:${t}`);
      if (!type || api.isUsed(actor, 'Goldenes Vlies', 'round')) return;
      await api.once(actor, 'Goldenes Vlies', 'round');
      const rolled = await api.bloodDice(1);
      const to = Math.max(0, num(levels(actor)[type]) - rolled);
      await A.setInfluence(actor, type, to);
      notes.push(`${label(actor)}: ${L('blood die', 'Blutwürfel')} ${rolled} – ${influence(type)} ${to}`);
    }
  });

  // the hero power of the same name (Mare Monstrum) is something else: the artefact goes by its own item name
  P('Helm des Hades (Artefakt)', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !isNpc(attackerActor)) return;
      const off = await penalty(ctx, 'hades', attackerActor, 3);
      attack.successes = Math.max(0, num(attack.successes) - off);
      notes.push(`${name('Helm des Hades')}: −${off} ${L('successes', 'Erfolge')}`);
    }
  });

  P('Knoten des Herakles', {
    rollBonus: ({focused, skill}) => (focused && String(skill?.system?.attribute ?? '').toUpperCase() === 'KKR' ? 2 : 0)
  });
  P('Nebris', {
    rollBonus: ({skillName}) => (skillName === 'Heimlichkeit' ? 3 : 0)
  });

  once('Nepenthes', {id: 'lethe', cost: {ap: 1}, label: () => L('take a dose', 'eine Dosis nehmen'), hint: () => L('until the fight ends all your penalty levels go at every Ini 0; magical healing', 'bis zum Ende des Kampfes verfallen in jeder Ini 0 alle deine Malusstufen; Magische Heilung'),
    run: async ({actor, notes, check}) => {
      if (check) return true;
      await E.addEffect(actor, '§Nepenthes', {});
      notes.push(`${label(actor)}: ${L('fear and grief lose their hold – an MH box.', 'Furcht und Kummer verlieren ihre Macht – ein MH-Kästchen.')}`);
      return true;
    }});
  P('§Nepenthes', {
    async ini0({actor, notes}) {
      if (num(levels(actor).penaltyLevel) < 1) return;
      await A.setInfluence(actor, 'penaltyLevel', 0);
      notes.push(`${label(actor)} – ${name('Nepenthes')}: ${influence('penaltyLevel')} 0`);
    }
  });

  P('Palladion', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && has(actor, 'Palladion') && summary.hit && num(summary.lepLost) > 0 && lep(actor) + num(summary.lepLost) < 0
      ? {id: 'Palladion', label: `${name('Palladion')}: ${L('it takes the damage in your place', 'es nimmt den Schaden an deiner Stelle')}`, cost: {}, hint: L('a HeXXen die: on an esprit star it breaks', 'ein HeXXenwürfel: bei einem Espritstern zerbricht es')} : null),
    async react({id, actor, reresolve}) {
      if (id !== 'Palladion') return;
      const broke = (await api.hexxenDie()) === 'esprit';
      if (broke) await api.consume(actor, 'Palladion');
      await reresolve({successes: 0, spent: ['Palladion'], note: `${name('Palladion')}: ${broke ? L('it takes the blow and breaks', 'es fängt den Schlag ab und zerbricht') : L('it takes the blow and holds', 'es fängt den Schlag ab und hält')}`});
    }
  });

  P('Ring des Salomon', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Ring des Salomon', 'combat')
      ? {id: 'seal', label: L('drive the targeted unnatural mobs away', 'die markierten widernatürlichen Bandengegner vertreiben'), cost: {ap: 3}, roll: 'Geistesstärke', needs: 'mob', hint: L('one mob per success; once a fight', 'ein Bandengegner pro Erfolg; einmal pro Kampf')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'seal') return;
      await api.once(actor, 'Ring des Salomon', 'combat');
      const gone = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m) && unnatural(m)).slice(0, Math.max(0, num(successes)))) {
        if (await api.defeatMob(mob, {source: 'Ring des Salomon', attackerActor: actor})) gone.push(label(mob));
      }
      notes.push(`${name('Ring des Salomon')}: ${many(Math.max(0, num(successes)), L('success', 'Erfolg'), L('successes', 'Erfolge'))} – ${gone.length ? `${L('driven away', 'vertrieben')}: ${gone.join(', ')}` : L('nobody yields.', 'niemand weicht.')}`);
    }
  });

  P('Hand der Fatima', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && has(actor, 'Hand der Fatima') && summary.opposed && summary.hit && num(summary.influences?.impediment) > 0
      ? {id: 'Hand der Fatima', label: `${name('Hand der Fatima')}: ${L('it wards the whole power off and shatters', 'sie wehrt die ganze Kraft ab und zerspringt')}`, cost: {}, hint: L('a blood die of damage to you', 'ein Blutwürfel Schaden für dich')} : null),
    async react({id, actor, reresolve, notes}) {
      if (id !== 'Hand der Fatima' || !(await api.consume(actor, 'Hand der Fatima'))) return;
      await reresolve({successes: 0, spent: ['Hand der Fatima'], note: `${name('Hand der Fatima')}: ${L('the power is warded off', 'die Kraft ist abgewehrt')}`});
      const dmg = await api.bloodDice(1);
      if (dmg > 0) await api.damage(actor, dmg, {type: 'normal', ignoreArmor: true});
      notes.push(`${label(actor)}: ${L('the amulet shatters', 'das Amulett zerspringt')} – ${dmg} ${L('damage', 'Schaden')}`);
    }
  });

  P('Spiegel des Archimedes', {
    actions: ({combat}) => (fight(combat) ? {id: 'burn', label: L('turn the beam on the targeted enemy', 'den Strahl auf den markierten Gegner richten'), cost: {ap: 2}, roll: 'Fingerfertigkeit', needs: 'npc', hint: L('only while you stand free: 4 + successes pain damage (three times against those vulnerable to light or fire) and an outer damage level per success', 'nur, solange du freistehst: 4 + Erfolge Schmerzschaden (dreifach gegen Licht- oder Feueranfällige) und pro Erfolg eine äußere Schadensstufe')} : null),
    async act({id, actor, targets, successes, notes}) {
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      if (id !== 'burn' || !foe) return;
      if (num(successes) < 1) {
        notes.push(`${name('Spiegel des Archimedes')}: ${L('the beam goes wide.', 'der Strahl geht fehl.')}`);
        return;
      }
      const dmg = (4 + num(successes)) * (G.vulnerable?.(foe, /licht|light|feuer|fire/i) ? 3 : 1);
      await api.damage(foe, dmg, {type: 'pain', source: actor});
      const burnt = alive(foe) && !isMob(foe) ? await api.addInfluence(foe, 'outerDamage', num(successes)) : null;
      notes.push(`${label(foe)}: ${pain(dmg)}${burnt === null ? '' : `, ${influence('outerDamage')} ${burnt}`}`);
    }
  });

  for (const plain of ['Aigis', 'Füllhorn', 'Gift der Hydra', 'Heroldsstab', 'Trinkschale', 'Wunderpflanze Moly', 'Zauberkreisel', 'Davids Schleuder', 'Haussegen', 'Seite aus dem Buch des Lebens',
    'Splitter des Kreuzes Christi', 'Templermillionen', 'Kompass des Sindbad', 'Zauberteppich']) P(plain, {});

  /* ------------------------------------------------------------------ */
  /*  Enemy traits and powers                                             */
  /* ------------------------------------------------------------------ */

  const groupTrait = (trait, effectName) => P(trait, {
    async combatStart() {
      if (!groupEffect(effectName)) await E.addCombatEffect({name: effectName});
    }
  });

  // --- Seelenraub: the more of them, the more they take
  groupTrait('Seelenraub', '§Seelenraub');
  P('§Seelenraub', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor)) return;
      const thieves = api.combatants().npcs.filter((n) => alive(n) && hasTrait(n, 'Seelenraub')).length;
      if (thieves < 1) return;
      const lines = [];
      for (const hunter of T.hunters()) {
        const before = lep(hunter);
        await api.damage(hunter, thieves, {type: 'mind'});
        if (before >= 0 && lep(hunter) < 0) {
          await hunter.update({'system.resources.coups': 0, 'system.resources.ideen': 0});
          lines.push(`${label(hunter)} ${L('fades: all Coups and Ideas are gone', 'verblasst: alle Coups und Ideen sind verloren')}`);
        }
      }
      notes.push(`${name('Seelenraub')}: ${mind(thieves)} ${L('for every hunter', 'für jeden Jäger')}${lines.length ? ` – ${lines.join(', ')}` : ''}`);
    }
  });

  // --- Blutbesudelt: every death feeds it
  groupTrait('Blutbesudelt', '§Blutbesudelt');
  const blood = (actor) => E.effectValue(actor, '§Blutbesudelt-Marker');
  P('§Blutbesudelt', {
    async enemyFallen({actor, notes}) {
      if (!leadHunter(actor)) return;
      for (const foe of api.combatants().npcs.filter((n) => alive(n) && hasTrait(n, 'Blutbesudelt'))) {
        await E.addEffect(foe, '§Blutbesudelt-Marker', {value: blood(foe) + 1});
        notes.push(`${label(foe)} – ${name('Blutbesudelt')}: ${many(blood(foe), L('blood marker', 'Blutmarker'), L('blood markers', 'Blutmarker'))}`);
      }
    }
  });
  P('§Blutbesudelt-Marker', {
    async preDamage({side, ctx, actor, attack, notes}) {
      const n = Math.min(5, blood(actor));
      if (side !== 'attacker' || !['attack', 'opposed'].includes(ctx.kind) || n < 1) return;
      ctx.extra ??= {};
      if (ctx.extra.blood === undefined) ctx.extra.blood = isMob(actor) ? n : (await api.hexxenPool(n)).successes;
      attack.successes = num(attack.successes) + num(ctx.extra.blood);
      notes.push(`${name('Blutbesudelt')}: +${n} ${L('dice', 'Würfel')}, +${num(ctx.extra.blood)} ${L('successes', 'Erfolge')}`);
    },
    async ini0({actor, notes}) {
      const n = blood(actor);
      if (n < 1 || !alive(actor)) return;
      const healed = await api.heal(actor, n * 2);
      const left = Math.max(0, n - await api.bloodDice(1));
      if (left > 0) await E.addEffect(actor, '§Blutbesudelt-Marker', {value: left});
      else await E.removeEffect(actor, '§Blutbesudelt-Marker');
      notes.push(`${label(actor)} – ${name('Blutbesudelt')}: +${healed} ${L('LP', 'Lep')}, ${many(left, L('blood marker', 'Blutmarker'), L('blood markers', 'Blutmarker'))} ${L('left', 'übrig')}`);
    }
  });

  // --- Der große Jäger: prey points that bleed at Ini 0
  P('Der große Jäger', {
    preDamage({side, ctx}) {
      if (side === 'attacker' && ctx.kind === 'opposed' && ctx.name === 'Der große Jäger') ctx.opposedEffects = [];
    },
    async postDamage({side, ctx, attackerActor, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Der große Jäger' || !result.hit || !A.isHunter(targetActor) || !first(`prey:${targetActor.uuid}`)) return;
      const prey = Math.max(1, num(result.net));
      await E.addEffect(targetActor, '§Beutepunkte', {value: prey, by: attackerActor?.uuid ?? null});
      notes.push(`${name('Der große Jäger')}: ${label(targetActor)} – ${many(prey, L('prey point', 'Beutepunkt'), L('prey points', 'Beutepunkte'))}. ${L('At every Ini 0 they deal that much pain damage, then one goes. No second hunt while any are left.', 'In jeder Ini 0 verursachen sie so viel Schmerzschaden, dann verfällt einer. Keine zweite Jagd, solange welche übrig sind.')}`);
    }
  });
  P('§Beutepunkte', {
    async ini0({actor, notes}) {
      const prey = E.effectValue(actor, '§Beutepunkte');
      if (prey < 1) return;
      await api.damage(actor, prey, {type: 'pain'});
      if (prey > 1) await E.addEffect(actor, '§Beutepunkte', {value: prey - 1, by: effectOf(actor, '§Beutepunkte')?.by ?? null});
      else await E.removeEffect(actor, '§Beutepunkte');
      notes.push(`${label(actor)} – ${name('Der große Jäger')}: ${pain(prey)}, ${many(prey - 1, L('prey point', 'Beutepunkt'), L('prey points', 'Beutepunkte'))} ${L('left', 'übrig')}`);
    },
    async enemyFallen({actor, targetActor, notes}) {
      if (effectOf(actor, '§Beutepunkte')?.by !== targetActor?.uuid) return;
      await E.removeEffect(actor, '§Beutepunkte');
      notes.push(`${label(actor)}: ${L('the hunt is over.', 'die Jagd ist vorbei.')}`);
    }
  });

  // --- Alle sind einer: its mobs cannot be swept away, only struck down
  const cloak = async (leader) => {
    if (!isLeader(leader) || !alive(leader)) return;
    for (const mob of api.combatants().npcs.filter((m) => isMob(m) && alive(m) && !E.hasEffect(m, '§Alle sind einer'))) await E.addEffect(mob, '§Alle sind einer', {});
  };
  P('Alle sind einer', {
    async combatStart({actor}) {
      await cloak(actor);
    },
    async roundStart({actor, notes}) {
      await cloak(actor);
      if (alive(actor)) notes.push(`${name('Alle sind einer')}: ${L(`once this round ${label(actor)} may swap places with one of its mobs unseen.`, `einmal in dieser Runde darf ${label(actor)} unbemerkt den Platz mit einem seiner Bandengegner tauschen.`)}`);
    }
  });
  P('§Alle sind einer', {
    beforeDefeat({byDamage, prevent}) {
      if (!byDamage) prevent(L('they all wear one face – immune to mob effects', 'sie tragen alle ein Gesicht – immun gegen Bandeneffekte'));
    }
  });

  // --- Ansteckendes Chaos: every afflicted hunter passes one level on
  groupTrait('Ansteckendes Chaos', '§Ansteckendes Chaos');
  P('§Ansteckendes Chaos', {
    async ini0({actor, notes}) {
      if (!api.combatants().npcs.some((n) => alive(n) && hasTrait(n, 'Ansteckendes Chaos')) || T.hunters().length < 2 || !LASTING.some((type) => num(levels(actor)[type]) > 0)) return;
      await E.addEffect(actor, '§Ansteckend', {});
      notes.push(`${label(actor)} – ${name('Ansteckendes Chaos')}: ${L('pass one level of a lasting influence on to another hunter – action panel.', 'gib eine Stufe eines anhaltenden Einflusses an einen anderen Jäger weiter – Aktionsleiste.')}`);
    }
  });
  P('§Ansteckend', {
    actions: ({actor}) => LASTING.filter((type) => num(levels(actor)[type]) > 0).map((type) => ({id: `infect:${type}`, label: `${influence(type)}: ${L('the targeted hunter gains a level', 'der markierte Jäger erhält eine Stufe')}`, cost: {}, needs: 'hunter'})),
    async act({id, actor, targets, notes}) {
      const type = LASTING.find((t) => id === `infect:${t}`);
      const who = hunterIn(targets, actor);
      if (!type || !who || !E.hasEffect(actor, '§Ansteckend')) return;
      await E.removeEffect(actor, '§Ansteckend');
      notes.push(`${label(who)}: ${influence(type)} ${await api.addInfluence(who, type, 1)} (${L('caught from', 'angesteckt von')} ${label(actor)})`);
    }
  });

  for (const plain of ['Akrobatische Bewegungen', 'Gewissen']) P(plain, {});

  env('Zerstörtes Dorf', {note: () => L('Zerstörtes Dorf: when the die after Demolieren shows the esprit star, the creature has to move on before it can use the power again – that costs it 2 actions.', 'Zerstörtes Dorf: zeigt der Würfel nach Demolieren den Espritstern, muss die Kreatur weiterziehen, bevor sie die Kraft erneut einsetzen kann – das kostet sie 2 Handlungen.')});
}
