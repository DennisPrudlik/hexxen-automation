/**
 * Archiv des Wächterbundes II and III (first edition, converted to the second): the professions Henker and
 * Sappeur, the objects a Henker makes, skin glyphs, the enemy traits and conditions that are new in the two
 * volumes, and the environment effects of their adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Conversion: Wissensgebiete is rolled as Akademisches Wissen, Land und Leute as Praktisches Wissen, Erkennen
 * as Recherche, Säbel as Schwerter. The damage of the Unheil counts as pain damage.
 *
 * Simplifications:
 * - Ingredients are a store on the Henker; what is made is named on the card and added to the sheet by hand.
 * - Hals durchtrennen is a button on the result card, because the module cannot tell whether an enemy has a neck.
 * - A camp is built from the action panel and "moved into" when a fight starts in it; who an enemy runs at for
 *   the first time is not tracked, so stakes and trip wires are buttons for the targeted enemies.
 * - Bonds are not tracked: Absetzen, Beritten and the pull of the chain scythe are named on the card.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Säbel', 'Lanzen'];
const HEADSMAN = ['Schlagwaffen', 'Schwerter', 'Säbel'];
const HENKER = ['Hals durchtrennen', 'Im Leben und im Tod', 'Körper verwerten'];
const RECHERCHE = ['Recherche', 'Erkennen'];
const AKADEMISCH = ['Akademisches Wissen', 'Wissensgebiete'];
const PRAKTISCH = ['Praktisches Wissen', 'Land und Leute'];
const KINDS = {ti: ['animal', 'tierische'], mi: ['human', 'menschliche'], wi: ['unnatural', 'widernatürliche']};
/** what a Henker makes: [object, kind of ingredient, how many, the effect that teaches it] */
const OBJECTS = [
  ['Tierpräparat', 'ti', 10, 'Kunstobjekte'], ['Mumie', 'mi', 20, 'Kunstobjekte'], ['Monstertrophäe', 'wi', 30, 'Kunstobjekte'],
  ['Hasenpfote', 'ti', 1, 'Glücksbringer'], ['Zahnkette', 'ti', 5, 'Glücksbringer'], ['Knochenwürfelset', 'ti', 10, 'Glücksbringer'],
  ['Schädelpulver', 'mi', 3, 'Medizin'], ['Schmerzsalbe', 'mi', 4, 'Medizin'],
  ['Knochenflöte', 'ti', 4, 'Talismane'], ['Totenhand', 'mi', 5, 'Talismane'], ['Teufelsamulett', 'wi', 5, 'Talismane']
];
/** what a camp can have: [effect of Gesichertes Lager, key] */
const CAMP = [['Wälle und Palisaden', 'walls'], ['Stolperdrähte', 'wires'], ['Spieße', 'stakes'], ['Werklager', 'workshop'], ['Ausfall', 'sally'], ['Individualisiertes Lager', 'fitted'], ['Alles griffbereit', 'ready']];

export function registerArchiv23(api) {
  if (!api.gear?.environment || !api.gear?.friends) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, hasTrait, airborne, byUuid, loseAp, bloodPain, end, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const levels = (actor) => A.influenceLevels(actor);
  const gm = () => L('GM', 'HeXXenmeisterin');
  const resWord = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const traitText = (actor, trait) => String(A.npcProfile(actor).traits.find((tr) => String(tr.name).startsWith(trait))?.text ?? '');
  const hunterList = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const d6 = async () => num((await new Roll('1d6').evaluate()).total);
  const corrupt = (actor, n = 1) => actor.update({'system.vitiation.value': num(actor.system?.vitiation?.value) + n});
  /** dice on an enemy's attack: rolled for a leader, flat for a mob; once per attack */
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  const ownerOf = async (envName) => await byUuid(running(envName)?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;

  // --- resources a hunter may choose freely: offered in the action panel until they are taken
  const offer = async (actor, n, keys, source, notes) => {
    if (n < 1) return;
    const old = effectOf(actor, '§Freie Wahl');
    await E.addEffect(actor, '§Freie Wahl', {value: n + num(old?.value), keys: [...new Set([...(old?.keys ?? []), ...keys])], source, keep: true});
    notes.push(`${label(actor)}: ${L(`${n} to choose from ${keys.map(resWord).join(' / ')} – take them in the action panel.`, `${n} zur Wahl aus ${keys.map(resWord).join(' / ')} – nimm sie in der Aktionsleiste.`)}`);
  };
  P('§Freie Wahl', {
    actions: ({actor}) => {
      const open = effectOf(actor, '§Freie Wahl');
      return open ? (open.keys ?? []).map((key) => ({id: `pick:${key}`, label: `${name(open.source)}: +1 ${resWord(key)} (${num(open.value)})`, cost: {}})) : null;
    },
    async act({id, actor, notes}) {
      const open = effectOf(actor, '§Freie Wahl');
      if (!open || !String(id).startsWith('pick:')) return;
      const key = id.slice(5);
      // `over`: how far above its base the resource may rise (set by the pack that hands out the pick); none = no limit
      const capOf = (k) => (open.over === undefined ? Infinity : (k === 'coups' ? num(actor.maxCoupsTotal) || 5 : k === 'ideen' ? num(actor.maxIdeasTotal) || 5 : 5) + num(open.over));
      if (num(actor.system?.resources?.[key]) >= capOf(key)) {
        // nothing of the choice can rise any more: the pick is lost
        if ((open.keys ?? []).every((k) => num(actor.system?.resources?.[k]) >= capOf(k))) await E.removeEffect(actor, '§Freie Wahl');
        notes.push(`${label(actor)}: ${resWord(key)} ${L('cannot rise any further.', 'kann nicht weiter steigen.')}`);
        return;
      }
      await api.gainResource(actor, key, 1, {overMax: true});
      if (num(open.value) > 1) await E.addEffect(actor, '§Freie Wahl', {...open, value: num(open.value) - 1});
      else await E.removeEffect(actor, '§Freie Wahl');
      notes.push(`${label(actor)}: +1 ${resWord(key)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Henker (Archiv II)                                                  */
  /* ------------------------------------------------------------------ */

  P('Hals durchtrennen', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && HEADSMAN.includes(ctx.name) && summary.hit && num(summary.lepLost) >= 5 && isNpc(targetActor)
      ? {id: 'Hals durchtrennen', label: `${name('Hals durchtrennen')}: +${Math.floor(num(summary.lepLost) / 5)} ${influence('outerDamage')}`, cost: {}, hint: L('only against an enemy with a neck: one level for every full 5 LP of this hit', 'nur gegen einen Gegner mit Hals: eine Stufe je volle 5 Lep dieses Treffers')} : null),
    async react({id, summary, targetActor, notes}) {
      const n = Math.floor(num(summary?.lepLost) / 5);
      if (id !== 'Hals durchtrennen' || !targetActor || n < 1) return;
      notes.push(`${name('Hals durchtrennen')}: ${label(targetActor)} – ${influence('outerDamage')} ${await api.addInfluence(targetActor, 'outerDamage', n)}`);
    }
  });

  P('Im Leben und im Tod', {
    options: ({mode, skillName}) => (mode === 'skill' && [...AKADEMISCH, ...RECHERCHE].includes(skillName)
      ? {id: 'Leichenschau', label: `${name('Im Leben und im Tod')}: ${L('examining a body', 'eine Leiche untersuchen')}`, cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && (skillName === 'Erste Hilfe' || num(chosen?.Leichenschau)) ? 3 : 0)
  });

  const stock = (actor) => ({ti: 0, mi: 0, wi: 0, ...(effectOf(actor, '§Ingredienzen') ?? {})});
  const setStock = async (actor, change) => {
    const next = {...stock(actor), ...change};
    for (const kind of Object.keys(KINDS)) next[kind] = Math.max(0, num(next[kind]));
    if (next.ti + next.mi + next.wi > 0) await E.addEffect(actor, '§Ingredienzen', {ti: next.ti, mi: next.mi, wi: next.wi, keep: true});
    else await E.removeEffect(actor, '§Ingredienzen');
    return next;
  };
  const kindWord = (kind) => L(`${KINDS[kind][0]} ingredients`, `${KINDS[kind][1]} Ingredienzen`);
  const stockLine = (actor) => Object.keys(KINDS).map((kind) => `${kind[0].toUpperCase()}${kind[1]} ${stock(actor)[kind]}`).join(' · ');
  P('Körper verwerten', {
    actions: ({actor, combat}) => {
      if (fight(combat)) return null;
      const have = stock(actor);
      const limit = api.hasPower(actor, 'Schnelle Produktion') ? L('8 a downtime action, 12 for 1 Idea', '8 pro Freizeitaktion, 12 für 1 Idee') : L('8 a downtime action', '8 pro Freizeitaktion');
      return [
        {id: 'gather', label: `${L('look over the fallen for usable parts', 'die Gefallenen nach Verwertbarem absuchen')} (${stockLine(actor)})`, cost: {}, roll: RECHERCHE, hint: L('after a fight you won: one ingredient per success, of the kind the enemies were; book them below', 'nach einem gewonnenen Kampf: eine Ingredienz pro Erfolg, von der Art der Gegner; verbuche sie unten')},
        ...Object.keys(KINDS).map((kind) => ({id: `ing:add:${kind}`, label: `+ ${kindWord(kind)}`, cost: {}, input: {min: 1, max: 30}})),
        ...Object.keys(KINDS).filter((kind) => have[kind] > 0).map((kind) => ({id: `ing:use:${kind}`, label: `− ${kindWord(kind)} (${have[kind]})`, cost: {}, input: {min: 1, max: have[kind]}, hint: L('sold, given away or turned to other use', 'verkauft, abgegeben oder anders verwertet')})),
        ...OBJECTS.filter(([, kind, cost, power]) => api.hasPower(actor, power) && have[kind] >= cost).map(([object, kind, cost]) => ({id: `craft:${object}`, label: `${L('make', 'herstellen')}: ${name(object)} (${cost} ${kind[0].toUpperCase()}${kind[1]})`, cost: {}, hint: L(`needs a laboratory; ${limit}`, `braucht ein Labor; ${limit}`)})),
        ...(api.hasPower(actor, 'Schwarzmarkt') ? [{id: 'market', label: name('Schwarzmarkt'), cost: {}, roll: PRAKTISCH, hint: L('on entering a town, then once a week: small town −3, trade or harbour town +3 (set it in the roll dialog); per success buy or sell one animal or human ingredient for 5 Gulden', 'beim Betreten einer Stadt, dann einmal pro Woche: Kleinstadt −3, Messe- oder Hafenstadt +3 (im Würfeldialog ansetzen); pro Erfolg eine tierische oder menschliche Ingredienz für 5 Gulden kaufen oder verkaufen')}] : []),
        ...(api.hasPower(actor, 'Zweitverwertung') ? [{id: 'second', label: name('Zweitverwertung'), cost: {ideen: 1, fza: 1}, roll: AKADEMISCH, hint: L('1 downtime action: per success give up one ingredient for one success towards a poison (animal), an elixir (human) or a projectile (unnatural)', '1 Freizeitaktion: pro Erfolg eine Ingredienz opfern für einen Erfolg zur Herstellung eines Gifts (tierisch), eines Elixiers (menschlich) oder eines Wurfgeschosses (widernatürlich)')}] : [])
      ];
    },
    async act({id, actor, value, successes, notes}) {
      const n = Math.max(0, num(successes));
      if (id === 'gather') {
        notes.push(`${label(actor)}: ${many(n, L('ingredient', 'Ingredienz'), L('ingredients', 'Ingredienzen'))} – ${L('book them by kind in the action panel.', 'verbuche sie nach Art in der Aktionsleiste.')}`);
      } else if (String(id).startsWith('ing:')) {
        const [, how, kind] = id.split(':');
        if (!KINDS[kind]) return;
        await setStock(actor, {[kind]: stock(actor)[kind] + (how === 'add' ? 1 : -1) * Math.max(1, num(value))});
        notes.push(`${label(actor)}: ${stockLine(actor)}`);
      } else if (String(id).startsWith('craft:')) {
        const made = OBJECTS.find(([object]) => object === id.slice(6));
        if (!made || stock(actor)[made[1]] < made[2]) return;
        await setStock(actor, {[made[1]]: stock(actor)[made[1]] - made[2]});
        notes.push(`${label(actor)}: ${name(made[0])} ${L('is made – add it to the sheet.', 'ist hergestellt – trage es auf dem Bogen ein.')} ${stockLine(actor)}`);
      } else if (id === 'market') {
        notes.push(`${label(actor)} – ${name('Schwarzmarkt')}: ${L(`up to ${n} bought and up to ${n} sold, 5 Gulden apiece.`, `bis zu ${n} gekauft und bis zu ${n} verkauft, je 5 Gulden.`)}`);
      } else if (id === 'second') {
        notes.push(`${label(actor)} – ${name('Zweitverwertung')}: ${L(`up to ${n} ingredients become successes for whoever brews or builds next – take them off above.`, `bis zu ${n} Ingredienzen werden zu Erfolgen für den, der als Nächstes braut oder baut – ziehe sie oben ab.`)}`);
      }
    }
  });
  P('§Ingredienzen', {});

  const henker = (actor) => HENKER.some((power) => api.hasPower(actor, power));
  P('Henkersmaske', {
    options: ({actor, mode, skillName}) => {
      if (mode !== 'skill' || !henker(actor)) return null;
      if (skillName === 'Geistesstärke') return {id: 'Henkersmaske', label: `${name('Henkersmaske')}: ${L('warding off an enemy spell', 'einen feindlichen Zauber abwehren')}`, cost: {}, max: 1, hint: '+2'};
      return skillName === 'Muskelspiel' ? {id: 'Henkersmaske', label: `${name('Henkersmaske')}: ${L('intimidating someone', 'jemanden einschüchtern')}`, cost: {}, max: 1, hint: '+2'} : null;
    },
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && ['Geistesstärke', 'Muskelspiel'].includes(skillName) && num(chosen?.Henkersmaske) ? 2 : 0)
  });

  P('Knochenflöte', {
    actions: ({actor, combat, item}) => (fight(combat) && api.countItem(actor, item?.name ?? 'Knochenflöte') > 0 && !api.isUsed(actor, 'Knochenflöte', 'combat')
      ? {id: 'flute', label: L('drive off the targeted animals', 'die markierten Tiere verscheuchen'), cost: {ap: 3}, roll: 'Fingerfertigkeit', needs: 'mob', hint: L('once a fight, natural animals only: one mob level per success; afterwards a blood die decides whether the flute is spent', 'einmal pro Kampf, nur natürliche Tiere: eine Bandenstufe pro Erfolg; danach entscheidet ein Blutwürfel, ob die Flöte erschöpft ist')} : null),
    async act({id, actor, item, targets, successes, notes}) {
      if (id !== 'flute') return;
      await api.once(actor, 'Knochenflöte', 'combat');
      let left = Math.max(0, num(successes));
      const gone = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m) && !unnatural(m))) {
        if (level(mob) > left) continue;
        if (await api.defeatMob(mob, {source: 'Knochenflöte', attackerActor: actor})) {
          left -= level(mob);
          gone.push(label(mob));
        }
      }
      const die = await api.bloodDice(1);
      if (die < 1) await api.consume(actor, item?.name ?? 'Knochenflöte');
      notes.push(`${label(actor)} – ${name('Knochenflöte')}: ${gone.length ? gone.join(', ') : L('nobody flees', 'niemand flieht')}. ${die < 1 ? L('The blood die is blank – the flute has lost its power.', 'Der Blutwürfel bleibt leer – die Flöte hat ihre Kraft verloren.') : L('The flute holds.', 'Die Flöte hält.')}`);
    }
  });

  const bones = (actor) => (E.hasEffect(actor, '§Knochenwürfel') ? num(E.effectValue(actor, '§Knochenwürfel')) : 10);
  P('Knochenwürfelset', {
    actions: ({actor, combat, item}) => (!fight(combat) && api.countItem(actor, item?.name ?? 'Knochenwürfelset') > 0
      ? {id: 'bones', label: `${L('roll the bone dice', 'die Knochenwürfel rollen lassen')} (${bones(actor)})`, cost: {}, hint: L('once a day: a blank die is gone for good, a success is a Coup or an Idea, an esprit star a Blessing; shed what is left of the last roll first', 'einmal am Tag: ein leerer Würfel ist für immer verloren, ein Erfolg ist ein Coup oder eine Idee, ein Espritstern eine Segnung; baue vorher ab, was vom letzten Wurf übrig ist')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'bones') return;
      let kept = 0;
      let wins = 0;
      let stars = 0;
      for (let i = 0; i < bones(actor); i++) {
        const face = await api.hexxenDie();
        if (face === 'blank') continue;
        kept++;
        if (face === 'raven') wins++;
        else stars++;
      }
      if (kept > 0) await E.addEffect(actor, '§Knochenwürfel', {value: kept, keep: true});
      else {
        await E.removeEffect(actor, '§Knochenwürfel');
        await api.consume(actor, item?.name ?? 'Knochenwürfelset');
      }
      const blessed = stars > 0 ? await api.gainResource(actor, 'segnungen', stars) : 0;
      notes.push(`${label(actor)} – ${name('Knochenwürfelset')}: ${L(`${many(wins, 'success', 'successes')}, ${many(stars, 'star', 'stars')}`, `${many(wins, 'Erfolg', 'Erfolge')}, ${many(stars, 'Stern', 'Sterne')}`)}${blessed ? ` (+${blessed} ${resWord('segnungen')})` : ''} – ${kept > 0 ? L(`${kept} dice stay in the set.`, `${kept} Würfel bleiben im Set.`) : L('the set is used up.', 'das Set ist aufgebraucht.')}`);
      await offer(actor, wins, ['coups', 'ideen'], 'Knochenwürfelset', notes);
    }
  });
  P('§Knochenwürfel', {});

  P('Schädelpulver', {
    actions: ({actor, combat, item}) => (!fight(combat) && api.countItem(actor, item?.name ?? 'Schädelpulver') > 0 && api.boxes.has(actor, 'mh')
      ? {id: 'powder', label: L('the morning after taking it', 'der Morgen nach der Einnahme'), cost: {}, hint: L('an elixir die of resources of your choice, and one MH box crossed off', 'ein Elixierwürfel Ressourcen deiner Wahl, und ein Mh-Kästchen wird abgestrichen')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'powder' || !(await api.consume(actor, item?.name ?? 'Schädelpulver'))) return;
      const rolled = await api.elixirDice(1);
      notes.push(`${label(actor)} – ${name('Schädelpulver')}: ${await api.boxes.pay(actor, 'mh')}`);
      await offer(actor, rolled, ['coups', 'ideen', 'segnungen', 'ambition', 'rage'], 'Schädelpulver', notes);
    }
  });

  if (G.elixir) {
    G.elixir('Schmerzsalbe', L('an elixir die of buffer LP', 'Elixierwürfel Puffer-Lep'), async (who, rolled, notes) => {
      notes.push(`${label(who)}: +${await api.addBuffer(who, rolled)} ${L('buffer LP', 'Puffer-Lep')}`);
    });
  }

  P('Teufelsamulett', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.opposed && summary.hit && api.countItem(actor, 'Teufelsamulett') > 0
      ? {id: 'Teufelsamulett', label: name('Teufelsamulett'), cost: {}, hint: L('against the power of an unnatural enemy: two blood dice, 5 or more drops annul it – and the amulet is spent for good', 'gegen die Kraft eines widernatürlichen Gegners: zwei Blutwürfel, ab 5 Blutstropfen ist sie annulliert – und das Amulett ist für immer verbraucht')} : null),
    async react({id, actor, attackerActor, notes, reresolve}) {
      if (id !== 'Teufelsamulett') return;
      if (attackerActor && !unnatural(attackerActor)) {
        notes.push(`${name('Teufelsamulett')}: ${L('it only answers to unnatural enemies.', 'es wirkt nur gegen widernatürliche Gegner.')}`);
        return;
      }
      const rolled = await api.bloodDice(2);
      if (rolled < 5) {
        notes.push(`${name('Teufelsamulett')}: ${rolled} ${L('blood drops: not enough.', 'Blutstropfen: nicht genug.')}`);
        return;
      }
      await api.consume(actor, 'Teufelsamulett');
      await reresolve({successes: 0, spent: ['Teufelsamulett'], note: `${name('Teufelsamulett')}: ${rolled} ${L('blood drops, the power is annulled. The amulet crumbles.', 'Blutstropfen, die Kraft ist annulliert. Das Amulett zerfällt.')}`});
    }
  });

  const teeth = (actor) => (E.hasEffect(actor, '§Zahnkette') ? num(E.effectValue(actor, '§Zahnkette')) : 5);
  P('Zahnkette', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && !summary.opposed && num(summary.attack) > 0 && api.countItem(actor, 'Zahnkette') > 0 && !api.isUsed(actor, 'Zahnkette', 'combat')
      ? {id: 'Zahnkette', label: `${name('Zahnkette')}: ${L('give up a tooth', 'einen Zahn opfern')} (${teeth(actor)})`, cost: {}, hint: L('once a fight, against a natural animal: its attack counts one success less', 'einmal pro Kampf, gegen ein natürliches Tier: sein Angriff zählt einen Erfolg weniger')} : null),
    async react({id, actor, attackerActor, notes, reresolve}) {
      if (id !== 'Zahnkette') return;
      if (attackerActor && unnatural(attackerActor)) {
        notes.push(`${name('Zahnkette')}: ${L('this is no natural animal.', 'das ist kein natürliches Tier.')}`);
        return;
      }
      await api.once(actor, 'Zahnkette', 'combat');
      const rest = teeth(actor) - 1;
      if (rest > 0) await E.addEffect(actor, '§Zahnkette', {value: rest, keep: true});
      else {
        await E.removeEffect(actor, '§Zahnkette');
        await api.consume(actor, 'Zahnkette');
      }
      await reresolve({successesDelta: -1, spent: ['Zahnkette'], note: `${name('Zahnkette')}: −1 ${L('attack success', 'Angriffserfolg')} (${rest > 0 ? L(`${rest} teeth left`, `noch ${rest} Zähne`) : L('the chain is used up', 'die Kette ist aufgebraucht')})`});
    }
  });
  P('§Zahnkette', {});
  P('Hasenpfote', {});

  /* ------------------------------------------------------------------ */
  /*  Skin glyphs (Archiv II)                                             */
  /* ------------------------------------------------------------------ */

  const glyphs = (actor, glyph) => Math.max(1, Math.min(3, api.countItem(actor, glyph) || num(traitText(actor, glyph).match(/(\d+)\s*Hex/)?.[1]) || 1));
  P('Glyphe der Arkanen Macht', {
    async combatStart({actor, notes}) {
      const n = glyphs(actor, 'Glyphe der Arkanen Macht');
      if (A.isHunter(actor)) await offer(actor, n, ['rage', 'ambition'], 'Glyphe der Arkanen Macht', notes);
      else if (isLeader(actor)) notes.push(`${label(actor)} – ${name('Glyphe der Arkanen Macht')}: +${n} Hex (${await api.gainHex(actor, n)})`);
    },
    async ini0({actor, notes}) {
      if (!isLeader(actor) || !alive(actor)) return;
      const n = glyphs(actor, 'Glyphe der Arkanen Macht');
      notes.push(`${label(actor)} – ${name('Glyphe der Arkanen Macht')}: +${n} Hex (${await api.gainHex(actor, n)})`);
    }
  });
  P('Rüstungsglyphe', {
    async combatStart({actor, notes}) {
      if (!A.isHunter(actor)) return;
      const n = glyphs(actor, 'Rüstungsglyphe') * 3;
      notes.push(`${label(actor)} – ${name('Rüstungsglyphe')}: +${await api.addBuffer(actor, n)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Glyphe der Raserei', {
    actions: ({actor, combat}) => (A.isHunter(actor) && fight(combat) && num(levels(actor).innerDamage) < 1
      ? {id: 'glyph:frenzy', label: L('wake the glyph (enter 1 to 5 levels of inner damage)', 'die Glyphe wecken (1 bis 5 innere Schadensstufen eintragen)'), cost: {}, input: {min: 1, max: 5}, hint: L('a free reaction; the blood frenzy comes with rabies, and the glyph can be woken again once the levels are back at 0', 'eine freie Reaktion; der Blutrausch bringt Tollwut mit sich, und die Glyphe lässt sich erneut wecken, sobald die Stufen wieder bei 0 sind')} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'glyph:frenzy' || num(levels(actor).innerDamage) > 0) return;
      notes.push(`${label(actor)} – ${name('Glyphe der Raserei')}: ${influence('innerDamage')} ${await api.addInfluence(actor, 'innerDamage', Math.max(1, Math.min(5, num(value))))}`);
    },
    uses: ({actor}) => (num(levels(actor).innerDamage) < 1 ? {id: 'glyph:rage', label: L('wake the glyph: 5 levels of inner damage', 'die Glyphe wecken: 5 innere Schadensstufen'), cost: {}, max: 9, hint: L('a free action; its melee attacks gain a die per level, its ranged attacks lose one', 'eine freie Handlung; seine Nahkampfangriffe gewinnen pro Stufe einen Würfel, seine Fernkampfangriffe verlieren einen')} : null),
    async react({id, actor, notes}) {
      if (id !== 'glyph:rage') return;
      notes.push(`${label(actor)} – ${name('Glyphe der Raserei')}: ${influence('innerDamage')} ${await api.addInfluence(actor, 'innerDamage', 5)}`);
    },
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      const n = num(levels(actor).innerDamage);
      if (side !== 'attacker' || !isNpc(actor) || ctx.kind !== 'attack' || n < 1) return;
      const swing = await dice(ctx, 'glyphFrenzy', attackerActor, n);
      if (swing < 1) return;
      attack.successes = Math.max(0, num(attack.successes) + (attack.ranged ? -swing : swing));
      notes.push(`${name('Glyphe der Raserei')}: ${attack.ranged ? '−' : '+'}${swing} ${L('successes', 'Erfolge')}`);
    }
  });
  P('Glyphe des Schattenwandelns', {
    options: ({actor, mode, skillName}) => (A.isHunter(actor) && mode === 'skill' && skillName === 'Akrobatik'
      ? {id: 'Schattenwandeln', label: `${name('Glyphe des Schattenwandelns')}: ${L('moving unseen', 'ungesehen bewegen')}`, cost: {}, max: 1, hint: '+5'} : null),
    rollBonus: ({actor, mode, skillName, chosen}) => (A.isHunter(actor) && mode === 'skill' && (skillName === 'Heimlichkeit' || (skillName === 'Akrobatik' && num(chosen?.Schattenwandeln))) ? 5 : 0)
  });
  for (const glyph of ['Glyphe der Vitalität', 'Glyphe der Befähigung', 'Glyphe der Ziege', 'Zauberglyphe']) P(glyph, {});

  /* ------------------------------------------------------------------ */
  /*  Enemies of Archiv II                                                */
  /* ------------------------------------------------------------------ */

  // --- the headless rider: cannot be destroyed, only driven into ghost form
  P('Kopflose Unsterblichkeit', {
    async beforeDefeat({actor, prevent}) {
      const ghost = E.hasEffect(actor, '§Geistergestalt');
      if (!ghost) await E.addEffect(actor, '§Geistergestalt', {});
      prevent(`${name('Kopflose Unsterblichkeit')}: ${label(actor)} ${ghost ? L('is a ghost – strike its mount instead.', 'ist ein Geist – greife stattdessen sein Ross an.') : L('turns into a ghostly shape. It takes no more damage and deals none; every further attack goes against its mount.', 'wird zu einer geisterhaften Erscheinung. Er nimmt keinen Schaden mehr und richtet keinen an; jeder weitere Angriff gilt seinem Ross.')}`, {leave: 1});
    }
  });
  P('§Geistergestalt', {
    preDamage({side, attack, opts, notes}) {
      if (side === 'target') {
        opts.bonusDamage = -9999;
        attack.effects = [];
        notes.push(L('A ghost: the blow passes through – it counts against the mount.', 'Ein Geist: der Hieb geht hindurch – er gilt dem Ross.'));
      } else if (side === 'attacker') {
        attack.successes = 0;
        attack.effects = [];
        notes.push(L('A ghost deals no damage.', 'Ein Geist richtet keinen Schaden an.'));
      }
    }
  });

  // --- the death mark: once on a hunter it only grows with the days
  P('+Todesmal', {
    async postDamage({side, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !result?.hit || !A.isHunter(targetActor) || !first('Todesmal')) return;
      const lost = await loseAp(targetActor, 1);
      if (!E.hasEffect(targetActor, '§Todesmal')) await E.addEffect(targetActor, '§Todesmal', {value: 1, keep: true});
      notes.push(`${name('Todesmal')}: ${label(targetActor)}${lost ? ' −1 AP' : ''} – ${many(num(E.effectValue(targetActor, '§Todesmal')), L('marker', 'Marker'), L('markers', 'Marker'))}`);
    }
  });
  P('§Todesmal', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'mark:day', label: `${gm()}: ${L('daybreak – the mark grows', 'Tagesanbruch – das Mal wird kräftiger')} (${num(E.effectValue(actor, '§Todesmal'))})`, cost: {}, hint: L('with as many markers as MH boxes (usually 4) the hunter dies', 'bei so vielen Markern wie Mh-Kästchen (üblicherweise 4) stirbt der Jäger')},
      {id: 'mark:lift', label: `${gm()}: ${L('the mark is lifted', 'das Mal wird aufgehoben')}`, cost: {}}
    ]),
    async act({id, actor, notes}) {
      if (id === 'mark:lift') {
        await E.removeEffect(actor, '§Todesmal');
        notes.push(`${label(actor)}: ${L('the ring around the neck fades.', 'der Ring um den Hals verblasst.')}`);
      } else if (id === 'mark:day') {
        const now = num(E.effectValue(actor, '§Todesmal')) + 1;
        await E.addEffect(actor, '§Todesmal', {value: now, keep: true});
        notes.push(`${label(actor)} – ${name('Todesmal')}: ${many(now, L('marker', 'Marker'), L('markers', 'Marker'))}${now >= 4 ? L(' – with as many as MH boxes the hunter dies.', ' – bei so vielen wie Mh-Kästchen stirbt der Jäger.') : ''}`);
      }
    }
  });
  P('Todesmal', {});
  P('+Würgegriff', {
    postDamage({side, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !result?.hit || !A.isHunter(targetActor) || !first('Würgegriff')) return;
      notes.push(`${label(targetActor)}: ${L('dragged into close combat – the chokehold follows at once as a free action (roll it).', 'in den Nahkampf gezogen – der Würgegriff folgt sofort als freie Handlung (würfle ihn).')}`);
    }
  });
  P('Beritten', {});
  P('Absetzen', {});

  // --- Aufbäumen: whoever was bound to the mount is thrown about
  P('Aufbäumen', {
    uses: () => ({id: 'rear', label: L('it rears: the targeted hunters were bound to it', 'es bäumt sich auf: die markierten Jäger waren an es gebunden'), cost: {}, max: 99, hint: L('it and its rider are free of all bonds; each hunter rolls Akrobatik at −3 from the action panel or takes a blood die of pain damage', 'es und sein Reiter sind von allen Bindungen frei; jeder Jäger würfelt Akrobatik mit −3 über die Aktionsleiste oder erleidet einen Blutwürfel Schmerzschaden')}),
    async react({id, actor, targets, notes}) {
      if (id !== 'rear') return;
      const thrown = hunterList(targets);
      for (const hunter of thrown) await E.addEffect(hunter, '§Aufgebäumt', {});
      notes.push(`${label(actor)} – ${name('Aufbäumen')}: ${thrown.length ? thrown.map(label).join(', ') : L('nobody was bound to it', 'niemand war an es gebunden')}`);
    }
  });
  P('§Aufgebäumt', {
    actions: () => ({id: 'thrown', label: L('keep your feet as it rears', 'beim Aufbäumen auf den Beinen bleiben'), cost: {}, roll: 'Akrobatik', mod: -3, hint: L('the −3 is built in', 'die −3 sind eingerechnet')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'thrown') return;
      await E.removeEffect(actor, '§Aufgebäumt');
      notes.push(`${label(actor)}: ${num(successes) >= 1 ? L('stays on their feet.', 'bleibt auf den Beinen.') : pain(await bloodPain(actor))}`);
    }
  });
  P('Reittier aus der Hölle', {
    defeated({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Reittier aus der Hölle')}: ${L('it rears and flees the fight. It is whole again within the hour and only dies with its rider.', 'es bäumt sich auf und flieht aus dem Kampf. Binnen einer Stunde ist es wieder heil, und es stirbt erst mit seinem Reiter.')}`);
    }
  });

  // --- Blutabnahme: a drop of blood heals the thief
  P('+Blutabnahme', {
    async postDamage({side, actor, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result?.target?.lepLost) < 1 || E.hasEffect(actor, '§Blutbeute') || !first('Blutabnahme')) return;
      await E.addEffect(actor, '§Blutbeute', {});
      notes.push(`${label(actor)} – ${name('Blutabnahme')}: ${L('carries a blood marker. At the start of its next phase it may spend it to heal all its LP.', 'trägt einen Blutmarker. Zu Beginn seiner nächsten Phase kann er ihn einsetzen, um alle Lep zu heilen.')}`);
    }
  });
  P('Blutabnahme', {
    uses: () => ({id: 'blood', label: L('the targeted creatures spend their blood marker', 'die markierten Kreaturen setzen ihren Blutmarker ein'), cost: {}, max: 99, hint: L('each heals all its LP', 'jede heilt alle ihre Lep')}),
    async react({id, targets, notes}) {
      if (id !== 'blood') return;
      const healed = [];
      for (const mob of (targets ?? []).filter((m) => isNpc(m) && alive(m) && E.hasEffect(m, '§Blutbeute'))) {
        await E.removeEffect(mob, '§Blutbeute');
        await api.heal(mob, 999);
        healed.push(label(mob));
      }
      notes.push(`${name('Blutabnahme')}: ${healed.length ? healed.join(', ') : L('none of the targeted creatures carries a blood marker.', 'keine der markierten Kreaturen trägt einen Blutmarker.')}`);
    }
  });
  P('§Blutbeute', {});

  // --- Schadensverteilung: wounds wander to a sister
  P('Schadensverteilung', {
    uses: () => [5, 10, 99].map((n) => ({id: `share:${n}`, label: n === 99 ? L('heal everything and pass it on to the targeted creature', 'alles heilen und an die markierte Kreatur weitergeben') : L(`heal ${n} LP and pass them on to the targeted creature`, `${n} Lep heilen und an die markierte Kreatur weitergeben`), cost: {hex: 1}, max: 99})),
    async react({id, actor, targets, notes}) {
      if (!String(id).startsWith('share:')) return;
      const other = (targets ?? []).find((a) => isNpc(a) && alive(a) && a.uuid !== actor.uuid && hasTrait(a, 'Schadensverteilung'));
      if (!other) {
        notes.push(`${name('Schadensverteilung')}: ${L('target another creature with this power.', 'markiere eine andere Kreatur mit dieser Kraft.')}`);
        return;
      }
      const n = Math.min(num(id.slice(6)), num(actor.system?.health?.wound));
      if (n < 1) return;
      await api.heal(actor, n);
      await api.damage(other, n, {type: 'normal', ignoreArmor: true});
      notes.push(`${name('Schadensverteilung')}: ${label(actor)} +${n} ${L('LP', 'Lep')}, ${label(other)} −${n}`);
    }
  });

  // --- Verfallender Körper: at 0 LP it sheds a part and goes on with half
  P('Verfallender Körper', {
    async beforeDefeat({actor, prevent}) {
      if (E.hasEffect(actor, '§Körper verfallen')) return;
      await E.addEffect(actor, '§Körper verfallen', {});
      const half = Math.max(1, Math.floor(A.npcMaxLep(actor) / 2));
      prevent(`${name('Verfallender Körper')}: ${label(actor)} ${L(`sheds part of its body and fights on with ${half} LP – one action fewer from now on.`, `stößt einen Teil seines Körpers ab und kämpft mit ${half} Lep weiter – ab jetzt eine Handlung weniger.`)}`, {leave: half});
    }
  });
  P('§Körper verfallen', {});

  // --- Leichenstarre: the muscles harden with every move
  P('+Leichenstarre', {
    async postDamage({side, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result?.influences?.outerDamage?.gained) < 1 || E.hasEffect(targetActor, '§Leichenstarre') || !first('Leichenstarre')) return;
      await E.addEffect(targetActor, '§Leichenstarre', {});
      notes.push(`${label(targetActor)} – ${name('Leichenstarre')}: ${L('after every action or reaction a roll on Unempfindlichkeit (action panel); without a success the remaining AP of the round are gone.', 'nach jeder Aktion oder Reaktion eine Probe auf Unempfindlichkeit (Aktionsleiste); ohne Erfolg sind die restlichen Ap der Runde verloren.')}`);
    }
  });
  P('§Leichenstarre', {
    actions: ({actor, combat}) => (fight(combat) && num(levels(actor).outerDamage) > 0
      ? {id: 'rigor', label: L('you have acted or reacted', 'du hast eine Aktion oder Reaktion ausgeführt'), cost: {}, roll: 'Unempfindlichkeit', hint: L('another hunter can stop the stiffening with Erste Hilfe (2 AP): one level of outer damage less per success', 'ein anderer Jäger kann die Starre mit Erste Hilfe (2 Ap) aufhalten: pro Erfolg eine äußere Schadensstufe weniger')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'rigor') return;
      if (num(successes) >= 1) {
        notes.push(`${label(actor)}: ${L('the muscles obey.', 'die Muskeln gehorchen.')}`);
        return;
      }
      const lost = await loseAp(actor, 99);
      notes.push(`${label(actor)} – ${name('Leichenstarre')}: ${L(`the muscles harden – ${lost} AP gone for this round.`, `die Muskeln verhärten sich – ${lost} Ap für diese Runde verloren.`)}`);
    },
    async ini0({actor}) {
      if (num(levels(actor).outerDamage) < 1) await E.removeEffect(actor, '§Leichenstarre');
    }
  });
  P('Leichenstarre', {});

  P('Tödlicher Sog', {
    postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !A.isHunter(targetActor) || !first('Tödlicher Sog')) return;
      notes.push(`${label(targetActor)}: ${L('is under water. Coming up takes 2 AP and Akrobatik at −1 per level of inner damage; only then can the breath be caught (1 AP a level).', 'ist unter Wasser. Das Auftauchen kostet 2 Ap und Akrobatik mit −1 pro innerer Schadensstufe; erst dann lässt sich Luft holen (1 Ap pro Stufe).')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Sappeur (Archiv III)                                                */
  /* ------------------------------------------------------------------ */

  const camp = (actor) => effectOf(actor, '§Lager');
  const campWord = (key) => name(CAMP.find(([, k]) => k === key)?.[0] ?? key);
  const refund = async (actor, notes) => {
    if (api.countItem(actor, 'Schanzzeug') < 1 || (await api.hexxenDie()) !== 'raven') return;
    await api.gainResource(actor, 'coups', 1);
    notes.push(`${name('Schanzzeug')}: ${L('the Coup comes back.', 'der Coup kommt zurück.')}`);
  };
  P('Gesichertes Lager', {
    actions: ({actor, combat}) => {
      const built = camp(actor);
      if (fight(combat)) {
        return built && !running('Gesichertes Lager') ? {id: 'camp:fight', label: L('this fight is fought in your camp', 'dieser Kampf findet in deinem Lager statt'), cost: {}} : null;
      }
      if (!built) return {id: 'camp:build', label: L('build a secured camp', 'ein gesichertes Lager errichten'), cost: {coups: 1}, hint: L('needs a tool chest or entrenching tools; a downtime action too unless it is the first camp of the day. Nobody is surprised in it, and nobody fights mounted', 'braucht eine Werkzeugkiste oder Schanzzeug; dazu eine Freizeitaktion, wenn es nicht das erste Lager des Tages ist. Im Lager wird niemand überrascht, und niemand kämpft beritten')};
      return [
        ...CAMP.filter(([power, key]) => api.hasPower(actor, power) && !(built.parts ?? []).includes(key)).map(([power, key]) => ({id: `camp:add:${key}`, label: `+ ${name(power)}`, cost: {coups: 1}, ...(key === 'walls' ? {roll: 'Handwerken', hint: L('the successes are buffer LP for every hunter when a fight starts in the camp', 'die Erfolge sind Puffer-Lep für jeden Jäger, wenn ein Kampf im Lager beginnt')} : {})})),
        {id: 'camp:strike', label: `${L('strike the camp', 'das Lager abbrechen')} (${(built.parts ?? []).map(campWord).join(', ') || L('plain', 'schlicht')})`, cost: {}}
      ];
    },
    async act({id, actor, successes, notes}) {
      const built = camp(actor);
      if (id === 'camp:build' && !built) {
        await E.addEffect(actor, '§Lager', {parts: [], walls: 0, keep: true});
        notes.push(`${label(actor)}: ${L('the camp stands.', 'das Lager steht.')}`);
        await refund(actor, notes);
      } else if (id === 'camp:strike' && built) {
        await E.removeEffect(actor, '§Lager');
        notes.push(`${label(actor)}: ${L('the camp is struck.', 'das Lager ist abgebrochen.')}`);
      } else if (String(id).startsWith('camp:add:') && built) {
        const key = id.slice(9);
        if (!CAMP.some(([, k]) => k === key) || (built.parts ?? []).includes(key)) return;
        await E.addEffect(actor, '§Lager', {...built, parts: [...(built.parts ?? []), key], walls: key === 'walls' ? Math.max(0, num(successes)) : num(built.walls), keep: true});
        notes.push(`${label(actor)}: ${campWord(key)}${key === 'walls' ? ` (${Math.max(0, num(successes))})` : ''}`);
        await refund(actor, notes);
      } else if (id === 'camp:fight' && built && !running('Gesichertes Lager')) {
        await env.start('Gesichertes Lager', notes, {text: JSON.stringify({parts: built.parts ?? [], walls: num(built.walls)})});
      }
    }
  });
  P('§Lager', {
    options: ({actor, mode, skillName}) => (!game.combat?.started && mode === 'skill' && skillName === 'Handwerken' && (camp(actor)?.parts ?? []).includes('workshop')
      ? {id: 'Werklager', label: `${name('Werklager')}: ${L('making or mending gear in the camp', 'Ausrüstung im Lager fertigen oder reparieren')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.Werklager) ? 2 : 0)
  });

  const campState = () => {
    try {
      return JSON.parse(running('Gesichertes Lager')?.text || '{}');
    } catch (e) {
      return {};
    }
  };
  const inCamp = (key) => !!running('Gesichertes Lager') && (campState().parts ?? []).includes(key);
  env('Gesichertes Lager', {
    note: () => L('Gesichertes Lager: the fight is fought in the Sappeur\'s camp. What the camp has is listed below; enemies that run at a hunter in it for the first time meet its stakes and trip wires (buttons in the action panel, for the targeted enemies).', 'Gesichertes Lager: der Kampf findet im Lager des Sappeurs statt. Was das Lager hat, steht unten; Gegner, die sich zum ersten Mal auf einen Jäger im Lager zubewegen, treffen auf seine Spieße und Stolperdrähte (Schaltflächen in der Aktionsleiste, für die markierten Gegner).'),
    start: async (value, notes) => {
      const state = campState();
      const parts = state.parts ?? [];
      if (parts.length) notes.push(`${name('Gesichertes Lager')}: ${parts.map(campWord).join(', ')}`);
      for (const hunter of T.hunters()) {
        if (parts.includes('walls') && num(state.walls) > 0) notes.push(`${label(hunter)}: +${await api.addBuffer(hunter, num(state.walls))} ${L('buffer LP', 'Puffer-Lep')}`);
        if (parts.includes('ready')) {
          const points = await api.bloodDice(1);
          if (points > 0) await E.addEffect(hunter, '§Lagerpunkte', {value: points});
          notes.push(`${label(hunter)}: ${many(points, L('camp point', 'Lagerpunkt'), L('camp points', 'Lagerpunkte'))}`);
        }
      }
      if (parts.includes('sally')) notes.push(`${name('Ausfall')}: ${L('a hunter who can act and stands free may leave the fight at Ini 0; a bound hunter breaks loose for 1 Coup per enemy.', 'ein handlungsfähiger, freistehender Jäger kann sich in Ini 0 aus dem Kampf zurückziehen; ein gebundener löst sich für 1 Coup pro Gegner.')}`);
    }
  });
  P('§Gesichertes Lager', {
    actions: ({actor, combat}) => (fight(combat) && running('Gesichertes Lager') && leadHunter(actor) ? [
      ...(inCamp('stakes') ? [{id: 'camp:stakes', label: `${name('Spieße')}: ${L('the targeted enemies run at a hunter for the first time', 'die markierten Gegner bewegen sich zum ersten Mal auf einen Jäger zu')}`, cost: {}, needs: 'npc', hint: L('pain damage of an elixir die per level, once for each enemy', 'Schmerzschaden von einem Elixierwürfel pro Stufe, einmal für jeden Gegner')}] : []),
      ...(inCamp('wires') ? [{id: 'camp:wires', label: `${name('Stolperdrähte')}: ${L('the targeted enemies run at a hunter for the first time', 'die markierten Gegner bewegen sich zum ersten Mal auf einen Jäger zu')}`, cost: {}, needs: 'npc', hint: L('each loses one action; not the flying, the hovering or the huge', 'jeder verliert eine Handlung; nicht die Fliegenden, Schwebenden oder Riesigen')}] : [])
    ] : null),
    async act({id, targets, notes}) {
      if (!running('Gesichertes Lager') || !['camp:stakes', 'camp:wires'].includes(id)) return;
      const key = id === 'camp:stakes' ? 'staked' : 'tripped';
      const done = running('Gesichertes Lager')[key] ?? [];
      const fresh = (targets ?? []).filter((n) => isNpc(n) && alive(n) && !done.includes(n.uuid));
      if (!fresh.length) return;
      await setGroupEffect('§Gesichertes Lager', (e) => ({...e, [key]: [...done, ...fresh.map((n) => n.uuid)]}));
      for (const foe of fresh) {
        if (id === 'camp:wires') {
          notes.push(`${name('Stolperdrähte')}: ${label(foe)} ${airborne(foe) || hasTrait(foe, 'Riesig') ? L('is not troubled by them.', 'stört sich nicht daran.') : L('loses one action.', 'verliert eine Handlung.')}`);
          continue;
        }
        const dmg = await api.elixirDice(level(foe));
        if (dmg > 0) await api.damage(foe, dmg, {type: 'pain'});
        notes.push(`${name('Spieße')}: ${label(foe)} – ${pain(dmg)}`);
      }
    },
    rollBonus: ({focused}) => (focused && inCamp('fitted') ? 2 : 0)
  });
  P('§Lagerpunkte', {
    actions: ({actor, combat}) => (fight(combat) && num(E.effectValue(actor, '§Lagerpunkte')) > 0 && !api.isUsed(actor, 'Lagerpunkte', 'round')
      ? {id: 'camp:point', label: `${L('everything to hand: 1 camp point for 1 AP', 'alles griffbereit: 1 Lagerpunkt für 1 Ap')} (${num(E.effectValue(actor, '§Lagerpunkte'))})`, cost: {}, hint: L('once a round', 'einmal pro Runde')} : null),
    async act({id, actor, notes}) {
      const points = num(E.effectValue(actor, '§Lagerpunkte'));
      if (id !== 'camp:point' || points < 1 || api.isUsed(actor, 'Lagerpunkte', 'round')) return;
      await api.once(actor, 'Lagerpunkte', 'round');
      if (points > 1) await E.addEffect(actor, '§Lagerpunkte', {value: points - 1});
      else await E.removeEffect(actor, '§Lagerpunkte');
      await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + 1});
      notes.push(`${label(actor)}: +1 AP (${many(points - 1, L('camp point', 'Lagerpunkt'), L('camp points', 'Lagerpunkte'))} ${L('left', 'übrig')})`);
    }
  });

  P('Blockade brechen', {
    postRoll({ctx, skillName}) {
      if (ctx.kind !== 'attack' || skillName !== 'Schlagwaffen' || num(ctx.esprit) < 1) return;
      ctx.extra ??= {};
      ctx.extra.breach = num(ctx.esprit);
    },
    preDamage({side, ctx, attack, target, notes}) {
      const stars = num(ctx.extra?.breach);
      if (side !== 'attacker' || ctx.kind !== 'attack' || stars < 1) return;
      attack.successes = num(attack.successes) + stars;
      const over = stars - num(target?.armor);
      if (over > 0) attack.effects = [...(attack.effects ?? []), {type: 'outerDamage', text: 'Blockade brechen', value: over, per: 1, successBased: false, onLepLoss: false, condition: null}];
      notes.push(`${name('Blockade brechen')}: +${many(stars, L('success', 'Erfolg'), L('successes', 'Erfolge'))}${over > 0 ? `, +${over} ${influence('outerDamage')}` : ''}`);
    }
  });

  const box = (item, skills, bonus, text) => P(item, {
    options: ({actor, mode, skillName, item: owned}) => (mode === 'skill' && skills.includes(skillName) && api.countItem(actor, owned?.name ?? item) > 0
      ? {id: item, label: `${name(item)}: ${text()}`, cost: {}, max: 1, hint: `+${bonus}`} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && skills.includes(skillName) && num(chosen?.[item]) ? bonus : 0)
  });
  box('Zimmermannsaxt', ['Handwerken', 'Muskelspiel'], 2, () => L('building or wrecking something made of wood', 'etwas aus Holz bauen oder zerstören'));
  box('Ballkleidung', ['Redekunst', 'Heimlichkeit'], 5, () => L('getting into the ball, hiding in the crowd or not standing out', 'sich Zugang zum Ball verschaffen, in der Menge verstecken oder nicht auffallen'));
  box('Pestmaske', ['Unempfindlichkeit'], 2, () => L('resisting an infection', 'einer Ansteckung widerstehen'));
  P('Schanzzeug', {});
  P('Bannfarbe', {});

  /* ------------------------------------------------------------------ */
  /*  Enemies of Archiv III                                               */
  /* ------------------------------------------------------------------ */

  // --- Vergeltung des Unheils: whoever kills it pays
  P('Vergeltung des Unheils', {
    async defeated({actor, attackerActor, notes}) {
      if (!attackerActor || !A.isHunter(attackerActor)) {
        notes.push(`${label(actor)} – ${name('Vergeltung des Unheils')}: ${L('the hunter who killed it loses 1 Coup, 1 Idea or 1 LP.', 'der Jäger, der es getötet hat, verliert 1 Coup, 1 Idee oder 1 Lep.')}`);
        return;
      }
      await E.addEffect(attackerActor, '§Unheilsschuld', {value: num(E.effectValue(attackerActor, '§Unheilsschuld')) + 1});
      notes.push(`${label(attackerActor)} – ${name('Vergeltung des Unheils')}: ${L('pay in the action panel – 1 Coup, 1 Idea or 1 LP.', 'zahle in der Aktionsleiste – 1 Coup, 1 Idee oder 1 Lep.')}`);
    }
  });
  P('§Unheilsschuld', {
    actions: ({actor}) => {
      const owed = num(E.effectValue(actor, '§Unheilsschuld'));
      return owed < 1 ? null : [
        ...(res(actor, 'coups') > 0 ? [{id: 'doom:coups', label: `−1 ${resWord('coups')} (${owed})`, cost: {coups: 1}}] : []),
        ...(res(actor, 'ideen') > 0 ? [{id: 'doom:ideen', label: `−1 ${resWord('ideen')} (${owed})`, cost: {ideen: 1}}] : []),
        {id: 'doom:lep', label: `−1 ${L('LP', 'Lep')} (${owed})`, cost: {}}
      ];
    },
    async act({id, actor, notes}) {
      const owed = num(E.effectValue(actor, '§Unheilsschuld'));
      if (!String(id).startsWith('doom:') || owed < 1) return;
      if (id === 'doom:lep') await api.damage(actor, 1, {type: 'pain', ignoreArmor: true});
      if (owed > 1) await E.addEffect(actor, '§Unheilsschuld', {value: owed - 1});
      else await E.removeEffect(actor, '§Unheilsschuld');
      notes.push(`${label(actor)}: ${L('the Unheil is paid.', 'das Unheil ist bezahlt.')}`);
    }
  });

  // --- Fluch des Unheils: the cursed are easier to hit, and no test breaks it
  P('Fluch des Unheils', {
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !A.isHunter(targetActor) || E.hasEffect(targetActor, '§Unheilfluch') || !first('Fluch des Unheils')) return;
      await E.addEffect(targetActor, '§Unheilfluch', {});
      notes.push(`${label(targetActor)} – ${name('Unheilfluch')}: ${L('enemies gain a die per penalty level on direct attacks against you. No test sheds these levels; one goes whenever you kill a creature of the Unheil (action panel).', 'Gegner gewinnen pro Malusstufe einen Würfel auf direkte Angriffe gegen dich. Keine Probe baut diese Stufen ab; eine vergeht, sooft du ein Wesen des Unheils tötest (Aktionsleiste).')}`);
    }
  });
  P('§Unheilfluch', {
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      const n = num(levels(actor).penaltyLevel);
      if (side !== 'target' || ctx.kind !== 'attack' || !isNpc(attackerActor) || n < 1) return;
      const more = await dice(ctx, 'unheil', attackerActor, n);
      if (more < 1 || num(attack.successes) < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Unheilfluch')}: +${more} ${L('attack successes', 'Angriffserfolge')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && num(levels(actor).penaltyLevel) > 0
      ? {id: 'doom:kill', label: L('you killed a creature of the Unheil: 1 penalty level less', 'du hast ein Wesen des Unheils getötet: 1 Malusstufe weniger'), cost: {}} : null),
    async act({id, actor, notes}) {
      const n = num(levels(actor).penaltyLevel);
      if (id !== 'doom:kill' || n < 1) return;
      await A.setInfluence(actor, 'penaltyLevel', n - 1);
      if (n - 1 < 1) await E.removeEffect(actor, '§Unheilfluch');
      notes.push(`${label(actor)}: ${influence('penaltyLevel')} ${n} → ${n - 1}`);
    },
    ini0({actor, notes}) {
      if (num(levels(actor).penaltyLevel) > 0) notes.push(`${label(actor)} – ${name('Unheilfluch')}: ${L('these penalty levels are not reduced at Ini 0.', 'diese Malusstufen werden in Ini 0 nicht abgebaut.')}`);
    }
  });
  P('Unheilfluch', {});

  // --- Pestaura: the stench spoils melee attacks against it
  P('Pestaura', {
    async combatStart() {
      if (!groupEffect('§Pestaura')) await E.addCombatEffect({name: '§Pestaura'});
    }
  });
  P('§Pestaura', {
    rollBonus: ({mode, skillName, target}) => (mode === 'attack' && MELEE.includes(skillName) && target && isNpc(target) && hasTrait(target, 'Pestaura') ? -2 : 0)
  });

  // --- Tanzbefehl and the dancing frenzy
  P('Tanzbefehl', {
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !A.isHunter(targetActor) || E.hasEffect(targetActor, '§Tanzwut') || !first('Tanzbefehl')) return;
      await E.addEffect(targetActor, '§Tanzwut', {});
      notes.push(`${label(targetActor)} – ${name('Tanzwut')}: ${L('dances and can do nothing but dodge. Breaking free (action panel) costs a blood die of LP and takes a roll on Muskelspiel.', 'tanzt und kann nichts tun außer auszuweichen. Sich zu befreien (Aktionsleiste) kostet einen Blutwürfel Lep und verlangt eine Probe auf Muskelspiel.')}`);
    }
  });
  P('§Tanzwut', {
    actions: ({actor, combat}) => (fight(combat) && num(levels(actor).impediment) > 0
      ? {id: 'dance', label: L('tear yourself out of the dance', 'dich aus dem Tanz reißen'), cost: {}, roll: 'Muskelspiel', hint: L('at Ini 0 instead of the usual reduction roll, or before that as a reaction for 1 AP: a blood die of LP is lost either way, each success sheds a paralysis level', 'in Ini 0 anstelle der üblichen Reduzierungsprobe, oder vorher als Reaktion für 1 Ap: ein Blutwürfel Lep geht in jedem Fall verloren, jeder Erfolg baut eine Lähmungsstufe ab')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'dance') return;
      const cost = await api.bloodDice(1);
      if (cost > 0) await api.damage(actor, cost, {type: 'pain', ignoreArmor: true});
      const from = num(levels(actor).impediment);
      const to = Math.max(0, from - Math.max(0, num(successes)));
      await A.setInfluence(actor, 'impediment', to);
      if (to < 1) await E.removeEffect(actor, '§Tanzwut');
      notes.push(`${label(actor)} – ${name('Tanzwut')}: −${cost} ${L('LP', 'Lep')}, ${influence('impediment')} ${from} → ${to}${to < 1 ? L(' – the dance is over.', ' – der Tanz ist vorbei.') : ''}`);
    }
  });
  P('Tanzwut', {});

  // --- Pilzinfektion: what is not shed by Ini 0 is spat out as larvae
  P('+Pilzinfektion', {
    async postDamage({side, attack, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result?.target?.lepLost) + num(result?.target?.bufferLost) < 1 || !first('Pilzinfektion')) return;
      const n = Math.max(1, num(result?.net ?? attack?.successes));
      if (!E.hasEffect(targetActor, '§Pilzinfektion')) await E.addEffect(targetActor, '§Pilzinfektion', {});
      notes.push(`${label(targetActor)} – ${name('Pilzinfektion')}: ${influence('innerDamage')} ${await api.addInfluence(targetActor, 'innerDamage', n)}`);
    }
  });
  P('§Pilzinfektion', {
    async ini0({actor, notes}) {
      const n = num(levels(actor).innerDamage);
      await E.removeEffect(actor, '§Pilzinfektion');
      if (n < 1) return;
      await A.setInfluence(actor, 'innerDamage', 0);
      notes.push(`${label(actor)} – ${name('Pilzinfektion')}: ${L(`spits out ${many(n, 'fungus larva', 'fungus larvae')} – place them.`, `speit ${many(n, 'Funguslarve', 'Funguslarven')} aus – stelle sie auf.`)}`);
    }
  });
  P('Pilzinfektion', {});
  P('Fungusregeneration', {
    defeated({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Fungusregeneration')}: ${L(`it grows back after the fight, one level weaker (now ${level(actor)}); only at level 0 is it gone for good.`, `es wächst nach dem Kampf nach, eine Stufe schwächer (jetzt ${level(actor)}); erst auf Stufe 0 ist es endgültig vernichtet.`)}`);
    }
  });

  // --- Verzweiflung des Beschützers: stronger for every ten of its kin that die
  const slain = () => num(running('Gesang der Wigbolde')?.slain);
  P('Verzweiflung des Beschützers', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      const n = Math.floor(slain() / 10);
      if (side !== 'attacker' || n < 1 || num(attack.successes) < 1) return;
      const more = await dice(ctx, 'despair', attackerActor, n);
      if (more < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Verzweiflung des Beschützers')}: +${many(more, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`);
    },
    async ini0({actor, notes}) {
      const n = Math.floor(slain() / 10);
      if (n > 0 && isLeader(actor) && alive(actor)) notes.push(`${label(actor)} – ${name('Verzweiflung des Beschützers')}: +${n} Hex (${await api.gainHex(actor, n)})`);
    }
  });
  for (const known of ['Furchterfülltes Herz', 'Vampirzähne', 'Staub zu Staub', 'Sinnlichkeit', 'Schleicher']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  Environment effects of Archiv II                                    */
  /* ------------------------------------------------------------------ */

  // --- Lyra greift ein: a beacon of white light, once
  const beacon = async (notes, extra = '') => {
    const lines = [];
    for (const foe of api.combatants().npcs.filter((n) => isLeader(n) && alive(n))) {
      lines.push(`${label(foe)} ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', 5)}`);
      if (num(foe.system?.hex) > 0) await foe.update({'system.hex': Math.max(0, num(foe.system.hex) - 5)});
    }
    for (const hunter of T.hunters()) lines.push(`${label(hunter)} +${await api.heal(hunter, 5)} ${L('LP', 'Lep')}`);
    notes.push(`${name('Lyra greift ein')}: ${lines.join(', ')}. ${L('The leaders lose 5 Hex; Lyra falls senseless.', 'Die Anführer verlieren 5 Hex; Lyra bricht bewusstlos zusammen.')}${extra}`);
  };
  env('Lyra greift ein', {note: () => L('Lyra greift ein: Lyra is no fighter and is not attacked while a hunter stands. Once, she lights a beacon (the GM\'s button in the action panel): when rider or mount drop to 0 LP, or when half the hunters are below 0 LP. Every leader gains 5 penalty levels and loses 5 Hex, every hunter heals 5 LP.', 'Lyra greift ein: Lyra kämpft nicht und wird nicht angegriffen, solange ein Jäger steht. Einmal zündet sie ein Leuchtfeuer (Schaltfläche der HeXXenmeisterin in der Aktionsleiste): wenn Reiter oder Ross auf 0 Lep fallen oder wenn die Hälfte der Jäger unter 0 Lep liegt. Jeder Anführer erhält 5 Malusstufen und verliert 5 Hex, jeder Jäger heilt 5 Lep.')});
  P('§Lyra greift ein', {
    actions: ({actor, combat}) => (fight(combat) && running('Lyra greift ein') && leadHunter(actor) && !running('Lyra greift ein').lit
      ? {id: 'lyra', label: `${gm()}: ${L('Lyra lights the beacon', 'Lyra zündet das Leuchtfeuer')}`, cost: {}} : null),
    async act({id, notes}) {
      if (id !== 'lyra' || !running('Lyra greift ein') || running('Lyra greift ein').lit) return;
      await setGroupEffect('§Lyra greift ein', (e) => ({...e, lit: true}));
      await beacon(notes);
    }
  });

  // --- Verbarrikadieren: a house, its entrances and the dead outside
  const house = () => running('Verbarrikadieren');
  const doors = () => ({open: num(house()?.open), shut: num(house()?.shut)});
  const doorLine = () => L(`${doors().open} open, ${doors().shut} barricaded`, `${doors().open} offen, ${doors().shut} verbarrikadiert`);
  const setDoors = (open, shut) => setGroupEffect('§Verbarrikadieren', (e) => ({...e, open: Math.max(0, open), shut: Math.max(0, shut)}));
  env('Verbarrikadieren', {
    note: () => L(`Verbarrikadieren: the house has ${jz() + 1} entrances (fewer or more for a tower or a hall – the GM's buttons). A hunter barricades or opens one for 2 AP with a success on Muskelspiel or Handwerken. In the phase of the dead a blood die of barricades is forced open, then as many dead get in as entrances stand open. Ranged attacks from inside need one open entrance; melee only reaches those on the same side of the wall.`, `Verbarrikadieren: das Haus hat ${jz() + 1} Zugänge (weniger oder mehr für einen Turm oder eine Halle – Schaltflächen der HeXXenmeisterin). Ein Jäger verbarrikadiert oder öffnet einen für 2 Ap mit einem Erfolg auf Muskelspiel oder Handwerken. In der Phase der Toten wird ein Blutwürfel Barrikaden aufgestoßen, dann dringen so viele Tote ein, wie Zugänge offen stehen. Fernkampf von innen braucht einen offenen Zugang; Nahkampf erreicht nur, wer auf derselben Seite der Mauer steht.`),
    start: () => setDoors(jz() + 1, 0)
  });
  P('§Verbarrikadieren', {
    actions: ({actor, combat}) => (fight(combat) && house() ? [
      ...(doors().open > 0 ? [{id: 'door:shut', label: `${L('barricade an entrance', 'einen Zugang verbarrikadieren')} (${doorLine()})`, cost: {ap: 2}, roll: ['Muskelspiel', 'Handwerken'], mod: house().tools ? -2 : 0, hint: house().tools ? L('the tools are failing: −2 built in (meant for Handwerken)', 'das Werkzeug versagt: −2 eingerechnet (gedacht für Handwerken)') : ''}] : []),
      ...(doors().shut > 0 ? [{id: 'door:open', label: L('open a barricaded entrance', 'einen verbarrikadierten Zugang öffnen'), cost: {ap: 2}, roll: ['Muskelspiel', 'Handwerken']}] : []),
      ...(house().fire ? [{id: 'door:air', label: L('catch your breath at an open entrance', 'an einem offenen Zugang Luft holen'), cost: {ap: 2}, hint: L('only standing free: every level of inner damage goes', 'nur freistehend: alle inneren Schadensstufen vergehen')}] : []),
      ...(leadHunter(actor) ? [
        {id: 'door:dead', label: `${gm()}: ${L('the phase of the dead', 'die Phase der Toten')}`, cost: {}},
        {id: 'door:prepared', label: `${gm()}: ${L('the hunters dug in beforehand (all but one barricaded)', 'die Jäger hatten sich vorab verschanzt (alle bis auf einen verbarrikadiert)')}`, cost: {}},
        {id: 'door:more', label: `${gm()}: ${L('one more entrance (open)', 'ein Zugang mehr (offen)')}`, cost: {}},
        {id: 'door:less', label: `${gm()}: ${L('one entrance less', 'ein Zugang weniger')}`, cost: {}}
      ] : [])
    ] : null),
    async act({id, actor, successes, notes}) {
      if (!house() || !String(id).startsWith('door:')) return;
      const {open, shut} = doors();
      if (id === 'door:shut' || id === 'door:open') {
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the entrance stays as it is.', 'der Zugang bleibt, wie er ist.')}`);
          return;
        }
        if (id === 'door:shut' && open > 0) await setDoors(open - 1, shut + 1);
        if (id === 'door:open' && shut > 0) await setDoors(open + 1, shut - 1);
        notes.push(`${name('Verbarrikadieren')}: ${doorLine()}`);
      } else if (id === 'door:air') {
        await A.setInfluence(actor, 'innerDamage', 0);
        notes.push(`${label(actor)}: ${L('breathes again.', 'bekommt wieder Luft.')}`);
      } else if (id === 'door:dead') {
        const forced = Math.min(shut, await api.bloodDice(1));
        await setDoors(open + forced, shut - forced);
        notes.push(`${name('Verbarrikadieren')}: ${L(`${forced} forced open – ${many(doors().open, 'of the dead gets', 'of the dead get')} in.`, `${forced} aufgestoßen – ${many(doors().open, 'Toter dringt', 'Tote dringen')} ein.`)} (${doorLine()})`);
      } else if (id === 'door:prepared') {
        await setDoors(1, Math.max(0, open + shut - 1));
        notes.push(`${name('Verbarrikadieren')}: ${doorLine()}`);
      } else if (id === 'door:more') {
        await setDoors(open + 1, shut);
        notes.push(`${name('Verbarrikadieren')}: ${doorLine()}`);
      } else if (id === 'door:less') {
        await setDoors(shut > 0 ? open : open - 1, shut > 0 ? shut - 1 : shut);
        notes.push(`${name('Verbarrikadieren')}: ${doorLine()}`);
      }
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !house()?.fire) return;
      const lines = [];
      for (const hunter of T.hunters()) lines.push(`${label(hunter)} ${await api.addInfluence(hunter, 'innerDamage', 1)}`);
      notes.push(`${L('Fire in the house', 'Feuer im Haus')}: ${influence('innerDamage')} – ${lines.join(', ')}`);
    }
  });

  // --- Unerwartete Ereignisse: a die at every Ini 0 while the house is besieged
  const eventLine = async (notes) => {
    let face = await d6();
    let grave = false;
    for (let guard = 0; face === 6 && guard < 6; guard++) {
      if (round() >= 5) {
        grave = true;
        break;
      }
      face = await d6();
    }
    const title = name('Unerwartete Ereignisse');
    const {open, shut} = doors();
    if (grave) {
      const big = await d6();
      if (big <= 2) notes.push(`${title}: ${L(`the headless rider appears at the far end of the field and destroys ${jz() * 2} of the dead.`, `der kopflose Reiter erscheint am anderen Ende des Kampfgebiets und vernichtet ${jz() * 2} Tote.`)}`);
      else if (big <= 4) notes.push(`${title}: ${L('the ghoul shows himself – place him.', 'der Ghul zeigt sich – stelle ihn auf.')}`);
      else if (big === 5) {
        if (house()) await setGroupEffect('§Verbarrikadieren', (e) => ({...e, fire: true}));
        notes.push(`${title}: ${L('fire breaks out in the house. At every Ini 0 each hunter gains 1 level of inner damage that only fresh air at an open entrance takes away (2 AP, standing free).', 'im Haus bricht Feuer aus. In jeder Ini 0 erhält jeder Jäger 1 innere Schadensstufe, die nur frische Luft an einem offenen Zugang wieder nimmt (2 Ap, freistehend).')}`);
      } else await beacon(notes, L(' Five of the dead are destroyed as well.', ' Außerdem werden fünf Tote vernichtet.'));
      return;
    }
    if (face === 1) {
      if (house()) await setGroupEffect('§Verbarrikadieren', (e) => ({...e, tools: true}));
      notes.push(`${title}: ${L('the tools give out – barricading with Handwerken is at −2 from now on.', 'das Werkzeug versagt – Verbarrikadieren mit Handwerken ist ab jetzt um −2 erschwert.')}`);
    } else if (face === 2) {
      if (house()) await setDoors(open + 1, shut);
      notes.push(`${title}: ${L('they break through somewhere else – one more open entrance.', 'sie brechen an anderer Stelle durch – ein offener Zugang mehr.')}`);
    } else if (face === 3) {
      const lines = [];
      for (const hunter of T.hunters()) lines.push(`${label(hunter)} ${pain(await bloodPain(hunter))}`);
      if (house()) await setDoors(open + 1, shut);
      notes.push(`${title}: ${L('part of the house comes down', 'ein Teil des Hauses stürzt ein')} – ${lines.join(', ')}. ${L('The dead inside take a blood die as well; one more open entrance.', 'Auch die Toten im Haus nehmen einen Blutwürfel; ein offener Zugang mehr.')}`);
    } else if (face === 4) {
      notes.push(`${title}: ${L(`one of the dead falls apart – swap it for ${jz()} body parts.`, `einer der Toten zerfällt – ersetze ihn durch ${jz()} Leichenteile.`)}`);
    } else {
      if (house()) await setDoors(shut > 0 ? open : open - 1, shut > 0 ? shut - 1 : shut);
      notes.push(`${title}: ${L('an entrance is torn away for good. A hunter who stood in it takes two blood dice of pain damage and falls back inside.', 'ein Zugang wird endgültig zerstört. Ein Jäger, der darin stand, erleidet zwei Blutwürfel Schmerzschaden und weicht ins Innere zurück.')}`);
    }
  };
  env('Unerwartete Ereignisse', {note: () => L('Unerwartete Ereignisse (optional): at every Ini 0 a die names something that happens to the house and its defenders; from round 5 it can turn grave.', 'Unerwartete Ereignisse (optional): in jeder Ini 0 bestimmt ein Würfel, was dem Haus und seinen Verteidigern zustößt; ab Runde 5 kann es folgenschwer werden.')});
  P('§Unerwartete Ereignisse', {
    async ini0({actor, notes}) {
      if (leadHunter(actor) && running('Unerwartete Ereignisse')) await eventLine(notes);
    }
  });
  env('Kilian erscheint', {note: () => L('Kilian erscheint: the ghoul hides among the dead. He steps out when an event calls him or when about a quarter of the horde is left – swap one of the dead for him.', 'Kilian erscheint: der Ghul verbirgt sich unter den Toten. Er tritt hervor, wenn ein Ereignis ihn ruft oder nur noch etwa ein Viertel der Horde übrig ist – tausche einen der Toten gegen ihn.')});

  // --- Die Vettelnemesis verbannen: ten calls of a name
  const banLine = (n) => `${name('Die Vettelnemesis verbannen')}: ${n} / 10 ${L('ban markers', 'Bannmarker')}`;
  const call = async (n, notes) => {
    const progress = num(running('Die Vettelnemesis verbannen')?.progress) + n;
    if (progress >= 10) {
      await end('Die Vettelnemesis verbannen');
      notes.push(`${name('Die Vettelnemesis verbannen')}: ${L('the tenth call – the nemesis is banished, and the undead witches fall where they stand.', 'der zehnte Ruf – die Nemesis ist verbannt, und die untoten Hexen brechen zusammen, wo sie stehen.')}`);
      return;
    }
    await setGroupEffect('§Die Vettelnemesis verbannen', (e) => ({...e, progress}));
    notes.push(banLine(progress));
  };
  env('Die Vettelnemesis verbannen', {note: () => L('Die Vettelnemesis verbannen: from round 3 on Lyra\'s calls lay out one ban marker a round. Each hunter may call the name too, once a round as a free action (action panel) – but the third call of a hunter brings 1 Corruption. At 10 markers the nemesis is banished.', 'Die Vettelnemesis verbannen: ab Runde 3 legen Lyras Rufe jede Runde einen Bannmarker aus. Auch jeder Jäger darf den Namen rufen, einmal pro Runde als freie Aktion (Aktionsleiste) – der dritte Ruf eines Jägers bringt jedoch 1 Verderbnis. Bei 10 Markern ist die Nemesis verbannt.')});
  P('§Die Vettelnemesis verbannen', {
    async roundStart({actor, combat, notes}) {
      if (leadHunter(actor) && running('Die Vettelnemesis verbannen') && round(combat) >= 3) await call(1, notes);
    },
    actions: ({actor, combat}) => (fight(combat) && running('Die Vettelnemesis verbannen') && !api.isUsed(actor, 'Hekate', 'round')
      ? {id: 'hekate', label: `${L('call the name', 'den Namen rufen')} (${num(running('Die Vettelnemesis verbannen').progress)} / 10)`, cost: {}, hint: L('your third call brings 1 Corruption', 'dein dritter Ruf bringt 1 Verderbnis')} : null),
    async act({id, actor, notes}) {
      if (id !== 'hekate' || !running('Die Vettelnemesis verbannen')) return;
      await api.once(actor, 'Hekate', 'round');
      const calls = num(running('Die Vettelnemesis verbannen').calls?.[actor.id]) + 1;
      await setGroupEffect('§Die Vettelnemesis verbannen', (e) => ({...e, calls: {...(e.calls ?? {}), [actor.id]: calls}}));
      if (calls === 3) {
        await corrupt(actor);
        notes.push(`${label(actor)}: ${L('the third call – 1 Corruption.', 'der dritte Ruf – 1 Verderbnis.')}`);
      }
      await call(1, notes);
    }
  });

  // --- Blutiges Schicksal: five embroidered pictures, each comes true once
  const FATES = ['stumble', 'drop', 'bleed', 'blind', 'pack'];
  env('Blutiges Schicksal', {note: () => L('Blutiges Schicksal: a blood imp that has taken blood and breaks away next round reaches one of five fate frames. The GM targets the hunter it bled and presses the button in the action panel; each picture comes true once.', 'Blutiges Schicksal: ein Blutwichtel, der Blut erbeutet hat und sich in der nächsten Runde absetzt, erreicht einen von fünf Schicksalsrahmen. Die HeXXenmeisterin markiert den Jäger, von dem das Blut stammt, und drückt die Schaltfläche in der Aktionsleiste; jedes Bild erfüllt sich einmal.')});
  P('§Blutiges Schicksal', {
    actions: ({actor, combat}) => (fight(combat) && running('Blutiges Schicksal') && leadHunter(actor) && (running('Blutiges Schicksal').done ?? []).length < FATES.length
      ? {id: 'fate', label: `${gm()}: ${L('an imp reaches a fate frame (target the hunter)', 'ein Wichtel erreicht einen Schicksalsrahmen (Jäger markieren)')} (${FATES.length - (running('Blutiges Schicksal').done ?? []).length})`, cost: {}, needs: 'hunter'} : null),
    async act({id, targets, notes}) {
      const victim = hunterList(targets)[0];
      const done = running('Blutiges Schicksal')?.done ?? [];
      const open = FATES.filter((f) => !done.includes(f));
      if (id !== 'fate' || !victim || !open.length) return;
      const fate = open[Math.floor(Math.random() * open.length)];
      await setGroupEffect('§Blutiges Schicksal', (e) => ({...e, done: [...done, fate]}));
      const title = name('Blutiges Schicksal');
      if (fate === 'stumble') {
        await A.setInfluence(victim, 'impediment', 5);
        notes.push(`${title}: ${label(victim)} ${L('trips over their own feet – paralysis at its highest (staggering).', 'stolpert über die eigenen Beine – Lähmung auf Höchststand (Taumeln).')}`);
      } else if (fate === 'drop') {
        notes.push(`${title}: ${label(victim)} ${L('drops weapons, armour and gear. Picking up a weapon takes 2 AP, armour 3 AP, a Mechanikum 5 AP.', 'lässt Waffen, Rüstung und Ausrüstung fallen. Eine Waffe aufzuheben kostet 2 Ap, eine Rüstung 3 Ap, ein Mechanikum 5 Ap.')}`);
      } else if (fate === 'bleed') {
        const n = await api.elixirDice(1);
        notes.push(`${title}: ${label(victim)} – ${influence('outerDamage')} ${n > 0 ? await api.addInfluence(victim, 'outerDamage', n) : 0} (${L('bleeding', 'Blutung')})`);
      } else if (fate === 'blind') {
        const n = await api.elixirDice(1);
        notes.push(`${title}: ${label(victim)} – ${influence('penaltyLevel')} ${n > 0 ? await api.addInfluence(victim, 'penaltyLevel', n) : 0} (${L('blindness', 'Blindheit')})`);
      } else {
        notes.push(`${title}: ${L(`a pack of small shapes falls on ${label(victim)} – place ${jz()} more blood imps; they do not act this round.`, `eine Meute kleiner Gestalten stürzt sich auf ${label(victim)} – stelle ${jz()} weitere Blutwichtel auf; sie handeln in dieser Runde nicht mehr.`)}`);
      }
    }
  });

  // --- Heiliger Boden: prayer weakens the undead one
  env('Heiliger Boden', {note: () => L('Heiliger Boden (optional): a hunter may call on the power of this place for 3 AP with a roll on Akademisches Wissen (action panel); every success is a penalty level for the undead creature. Whoever holds the crucifix rolls at +2.', 'Heiliger Boden (optional): ein Jäger kann für 3 Ap mit einer Probe auf Akademisches Wissen die Macht dieses Ortes anrufen (Aktionsleiste); jeder Erfolg ist eine Malusstufe für die untote Kreatur. Wer das Kruzifix hält, würfelt mit +2.')});
  P('§Heiliger Boden', {
    actions: ({combat}) => (fight(combat) && running('Heiliger Boden') ? [
      {id: 'holy', label: L('call on the holy ground', 'den heiligen Boden anrufen'), cost: {ap: 3}, roll: AKADEMISCH},
      {id: 'holy:cross', label: L('call on the holy ground, crucifix in hand', 'den heiligen Boden anrufen, das Kruzifix in der Hand'), cost: {ap: 3}, roll: AKADEMISCH, mod: 2, hint: L('the +2 is built in', 'die +2 sind eingerechnet')}
    ] : null),
    async act({id, actor, targets, successes, notes}) {
      if (!['holy', 'holy:cross'].includes(id) || !running('Heiliger Boden')) return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a)) ?? await ownerOf('Heiliger Boden');
      if (!foe || num(successes) < 1) {
        notes.push(`${label(actor)}: ${L('the prayer goes unanswered.', 'das Gebet bleibt unerhört.')}`);
        return;
      }
      notes.push(`${name('Heiliger Boden')}: ${label(foe)} – ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', num(successes))}`);
    }
  });
  env('Den Täter schützen', {note: () => L('Den Täter schützen: the guilty man stands in the fight and can neither act nor flee. The revenant wants to reach him, and its ravens fall on him too; one melee attack of the revenant kills him. It cannot move freely while a hunter keeps it in close combat.', 'Den Täter schützen: der Schuldige steht im Kampf und kann weder handeln noch fliehen. Der Wiedergänger will ihn erreichen, und auch seine Raben stürzen sich auf ihn; ein Nahkampfangriff des Wiedergängers tötet ihn. Solange ein Jäger ihn im Nahkampf hält, kann der Wiedergänger sich nicht frei bewegen.')});

  /* ------------------------------------------------------------------ */
  /*  Environment effects of Archiv III                                   */
  /* ------------------------------------------------------------------ */

  // --- Kampf anpassen: the sun wears the cannibals down
  env('Kampf anpassen', {note: () => L('Kampf anpassen (optional, for hunters who are hard pressed): the sun weakens the enemies – at every Ini 0 their attacks lose one more die, and nothing takes that away. With three hunters only three enemies fight at first.', 'Kampf anpassen (optional, für Jäger in Bedrängnis): die Sonne schwächt die Gegner – in jeder Ini 0 verlieren ihre Angriffe einen Würfel mehr, und nichts nimmt das wieder. Bei drei Jägern kämpfen zunächst nur drei Gegner.')});
  P('§Kampf anpassen', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !running('Kampf anpassen')) return;
      const value = num(running('Kampf anpassen').sun) + 1;
      await setGroupEffect('§Kampf anpassen', (e) => ({...e, sun: value}));
      notes.push(`${name('Kampf anpassen')}: ${L(`the enemies attack with ${value} ${value === 1 ? 'die' : 'dice'} less.`, `die Gegner greifen mit ${value} ${value === 1 ? 'Würfel' : 'Würfeln'} weniger an.`)}`);
    },
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      const sun = num(running('Kampf anpassen')?.sun);
      if (side !== 'target' || !A.isHunter(actor) || !isNpc(attackerActor) || ctx.kind !== 'attack' || sun < 1 || num(attack.successes) < 1) return;
      const less = await dice(ctx, 'sun', attackerActor, sun);
      if (less < 1) return;
      attack.successes = Math.max(0, num(attack.successes) - less);
      notes.push(`${name('Kampf anpassen')}: −${less} ${L('attack successes', 'Angriffserfolge')}`);
    }
  });
  env('Letzte Worte', {note: () => L('Letzte Worte: the last of them does not die at once at 0 LP – he has a warning left for the hunters.', 'Letzte Worte: der letzte von ihnen stirbt bei 0 Lep nicht sofort – er hat noch eine Warnung für die Jäger.')});
  env('Geteilter Kampf', {note: () => L(`Geteilter Kampf: three zones far apart, ${jz() * 3} scarecrows in each for the hunters there. Hunters in different zones cannot help one another; a shout costs 1 AP as a reaction. Changing zones is announced at Ini 0 and takes two rounds on foot, one on horseback, under attack from the crows. A hunter who drops out dies unless a friend arrives within two rounds and spends 2 AP.`, `Geteilter Kampf: drei weit auseinanderliegende Zonen, in jeder ${jz() * 3} Vogelscheuchen für die Jäger dort. Jäger in verschiedenen Zonen können einander nicht helfen; ein Ruf kostet 1 Ap als Reaktion. Ein Zonenwechsel wird in Ini 0 angekündigt und dauert zu Fuß zwei Runden, zu Pferd eine, unter den Angriffen der Krähen. Ein ausgeschiedener Jäger stirbt, wenn nicht binnen zwei Runden ein Gefährte eintrifft und 2 Ap aufwendet.`)});
  env('Nachschub', {note: () => L('Nachschub: when a zone is empty of scarecrows, a blood die of new ones arrives there (the GM\'s button in the action panel), until all of them (18 at most) have been placed or destroyed.', 'Nachschub: ist eine Zone frei von Vogelscheuchen, trifft dort ein Blutwürfel neuer ein (Schaltfläche der HeXXenmeisterin in der Aktionsleiste), bis alle (höchstens 18) aufgestellt oder vernichtet sind.')});
  P('§Nachschub', {
    actions: ({actor, combat}) => (fight(combat) && running('Nachschub') && leadHunter(actor)
      ? {id: 'supply', label: `${gm()}: ${L('a zone is empty', 'eine Zone ist leer')}`, cost: {}} : null),
    async act({id, notes}) {
      if (id !== 'supply' || !running('Nachschub')) return;
      const n = await api.bloodDice(1);
      notes.push(`${name('Nachschub')}: ${n > 0 ? L(`place ${n} more.`, `stelle ${n} weitere auf.`) : L('nobody comes this round.', 'in dieser Runde kommt niemand.')}`);
    }
  });

  // --- Der Brunnen in die Hölle: lure him to the shaft, then push
  const well = () => running('Der Brunnen in die Hölle');
  const fallen = async (notes, how) => {
    const herald = await ownerOf('Der Brunnen in die Hölle');
    await end('Der Brunnen in die Hölle');
    if (herald && alive(herald)) await A.markDefeated(herald, true);
    notes.push(`${name('Der Brunnen in die Hölle')}: ${how}`);
  };
  env('Der Brunnen in die Hölle', {note: () => L(`Der Brunnen in die Hölle: the herald has to go down the shaft. He is lured there by handing him from hunter to hunter – ${jz()} reliefs bring him to the edge. Then he is pushed (2 AP, Muskelspiel against his strength): every success is a well marker, and with ${jz()} of them he falls. A hunter may also seize him and jump (3 AP, the same roll) – that hunter is lost.`, `Der Brunnen in die Hölle: der Herold muss in den Schacht. Dorthin wird er gelockt, indem er von Jäger zu Jäger weitergereicht wird – ${jz()} Ablösungen bringen ihn an den Rand. Dann wird er gestoßen (2 Ap, Muskelspiel gegen seine Körperkraft): jeder Erfolg ist ein Brunnenmarker, und mit ${jz()} davon stürzt er. Ein Jäger kann ihn auch packen und springen (3 Ap, dieselbe Probe) – dieser Jäger ist verloren.`)});
  P('§Der Brunnen in die Hölle', {
    actions: ({combat}) => {
      if (!fight(combat) || !well()) return null;
      if (num(well().relief) < jz()) return {id: 'well:relief', label: `${L('relieve a friend: the herald is bound to you now', 'einen Gefährten ablösen: der Herold ist jetzt an dich gebunden')} (${num(well().relief)} / ${jz()})`, cost: {}};
      return [
        {id: 'well:push', label: `${L('push him', 'ihn stoßen')} (${num(well().progress)} / ${jz()})`, cost: {ap: 2}, roll: 'Muskelspiel', hint: L('his level comes off your successes', 'seine Stufe wird von deinen Erfolgen abgezogen')},
        {id: 'well:jump', label: L('seize him and jump', 'ihn packen und springen'), cost: {ap: 3}, roll: 'Muskelspiel', hint: L('with a success both go down – you are lost', 'mit einem Erfolg stürzen beide – du bist verloren')}
      ];
    },
    async act({id, actor, successes, notes}) {
      if (!well() || !String(id).startsWith('well:')) return;
      if (id === 'well:relief') {
        const relief = num(well().relief) + 1;
        await setGroupEffect('§Der Brunnen in die Hölle', (e) => ({...e, relief}));
        notes.push(`${name('Der Brunnen in die Hölle')}: ${relief >= jz() ? L('he stands at the edge of the shaft.', 'er steht am Rand des Schachts.') : `${relief} / ${jz()}`}`);
        return;
      }
      const herald = await ownerOf('Der Brunnen in die Hölle');
      const net = Math.max(0, num(successes) - (herald ? level(herald) : 0));
      if (id === 'well:jump') {
        if (net < 1) notes.push(`${label(actor)}: ${L('cannot get a grip on him.', 'bekommt ihn nicht zu fassen.')}`);
        else await fallen(notes, L(`${label(actor)} takes him down into the dark – and does not come back.`, `${label(actor)} reißt ihn mit in die Tiefe – und kehrt nicht zurück.`));
        return;
      }
      const progress = num(well().progress) + net;
      if (progress >= jz()) return fallen(notes, L('he falls into the shaft.', 'er stürzt in den Schacht.'));
      await setGroupEffect('§Der Brunnen in die Hölle', (e) => ({...e, progress}));
      notes.push(`${name('Der Brunnen in die Hölle')}: ${progress} / ${jz()} ${L('well markers', 'Brunnenmarker')}`);
    }
  });
  env('Die Vogelscheuche greift ein', {note: () => L('Die Vogelscheuche greift ein: if things go badly, the scarecrow man joins in. At Ini 10 of every round he does one thing (the GM\'s buttons in the action panel): he shoves the herald towards the well, lays a well marker, or – as a last resort – drags him down with himself.', 'Die Vogelscheuche greift ein: steht es schlecht, greift der Vogelscheuchenmann ein. In Ini 10 jeder Runde tut er eines (Schaltflächen der HeXXenmeisterin in der Aktionsleiste): er schubst den Herold zum Brunnen, legt einen Brunnenmarker oder reißt ihn – als letzten Ausweg – mit sich hinab.')});
  P('§Die Vogelscheuche greift ein', {
    actions: ({actor, combat}) => (fight(combat) && running('Die Vogelscheuche greift ein') && well() && leadHunter(actor) && !api.isUsed(actor, 'Vogelscheuchenmann', 'round') ? [
      ...(num(well().relief) < jz() ? [{id: 'crow:shove', label: `${gm()}: ${L('he shoves the herald to the well', 'er schubst den Herold zum Brunnen')}`, cost: {}}] : [{id: 'crow:mark', label: `${gm()}: ${L('he lays a well marker', 'er legt einen Brunnenmarker')}`, cost: {}}]),
      {id: 'crow:fall', label: `${gm()}: ${L('he drags the herald down with him', 'er reißt den Herold mit sich hinab')}`, cost: {}}
    ] : null),
    async act({id, actor, notes}) {
      if (!well() || !String(id).startsWith('crow:')) return;
      await api.once(actor, 'Vogelscheuchenmann', 'round');
      if (id === 'crow:shove') {
        await setGroupEffect('§Der Brunnen in die Hölle', (e) => ({...e, relief: jz()}));
        notes.push(`${name('Die Vogelscheuche greift ein')}: ${L('the herald stands at the edge of the shaft.', 'der Herold steht am Rand des Schachts.')}`);
      } else if (id === 'crow:mark') {
        const progress = num(well().progress) + 1;
        if (progress >= jz()) return fallen(notes, L('the scarecrow man\'s last push sends him down the shaft.', 'der letzte Stoß des Vogelscheuchenmanns schickt ihn in den Schacht.'));
        await setGroupEffect('§Der Brunnen in die Hölle', (e) => ({...e, progress}));
        notes.push(`${name('Der Brunnen in die Hölle')}: ${progress} / ${jz()} ${L('well markers', 'Brunnenmarker')}`);
      } else if (id === 'crow:fall') {
        await fallen(notes, L('the scarecrow man clasps him and both vanish into the shaft.', 'der Vogelscheuchenmann umklammert ihn, und beide verschwinden im Schacht.'));
      }
    }
  });

  // --- Gesang der Wigbolde: the peaceful ones sing their kin back to health
  const choir = () => num(running('Gesang der Wigbolde')?.choir);
  env('Gesang der Wigbolde', {
    note: () => L(`Gesang der Wigbolde: ${jz() * 15} peaceful Wigbolde sing. At every Ini 0 each wild one and each beast heals as many LP as peaceful ones are still there. The GM enters how many of them the hunters killed (action panel); the beasts grow stronger with every ten.`, `Gesang der Wigbolde: ${jz() * 15} friedliche Wigbolde singen. In jeder Ini 0 heilt jeder wilde Wigbold und jede Bestie so viele Lep, wie noch friedliche anwesend sind. Die HeXXenmeisterin trägt ein, wie viele davon die Jäger getötet haben (Aktionsleiste); mit je zehn werden die Bestien stärker.`),
    start: () => setGroupEffect('§Gesang der Wigbolde', (e) => ({...e, choir: jz() * 15, slain: 0}))
  });
  P('§Gesang der Wigbolde', {
    actions: ({actor, combat}) => (fight(combat) && running('Gesang der Wigbolde') && leadHunter(actor) && choir() > 0
      ? {id: 'choir', label: `${gm()}: ${L('peaceful Wigbolde killed (enter how many)', 'friedliche Wigbolde getötet (Anzahl eintragen)')} (${choir()})`, cost: {}, input: {min: 1, max: choir()}} : null),
    async act({id, value, notes}) {
      if (id !== 'choir' || !running('Gesang der Wigbolde')) return;
      const n = Math.min(choir(), Math.max(1, num(value)));
      await setGroupEffect('§Gesang der Wigbolde', (e) => ({...e, choir: choir() - n, slain: slain() + n}));
      notes.push(`${name('Gesang der Wigbolde')}: ${L(`${choir()} still sing, ${slain()} are dead.`, `${choir()} singen noch, ${slain()} sind tot.`)}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !running('Gesang der Wigbolde') || choir() < 1) return;
      const healed = [];
      for (const foe of api.combatants().npcs.filter((n) => alive(n) && !/friedlich|peaceful/i.test(String(n.name ?? '')) && num(n.system?.health?.wound) > 0)) {
        await api.heal(foe, choir());
        healed.push(label(foe));
      }
      if (healed.length) notes.push(`${name('Gesang der Wigbolde')}: +${choir()} ${L('LP', 'Lep')} – ${healed.join(', ')}`);
    }
  });
  env('Kräuterqualm', {note: () => L('Kräuterqualm: the smoke splits the fight into three smaller ones – a third of the wild Wigbolde and at most one beast in each. Ranged attacks on peaceful Wigbolde are at −3 (set it in the roll dialog); to strike one in melee a hunter first needs a success on Recherche at −3 (action panel).', 'Kräuterqualm: der Qualm teilt den Kampf in drei kleinere – ein Drittel der wilden Wigbolde und höchstens eine Bestie in jedem. Fernkampfangriffe auf friedliche Wigbolde sind um −3 erschwert (im Würfeldialog ansetzen); um einen im Nahkampf zu treffen, braucht ein Jäger zuerst einen Erfolg auf Recherche mit −3 (Aktionsleiste).')});
  P('§Kräuterqualm', {
    actions: ({combat}) => (fight(combat) && running('Kräuterqualm')
      ? {id: 'smoke', label: L('find a peaceful Wigbold in the smoke', 'einen friedlichen Wigbold im Qualm finden'), cost: {}, roll: RECHERCHE, mod: -3, hint: L('the −3 is built in', 'die −3 sind eingerechnet')} : null),
    act({id, actor, successes, notes}) {
      if (id === 'smoke') notes.push(`${label(actor)}: ${num(successes) >= 1 ? L('has one before them and may strike as usual.', 'hat einen vor sich und darf wie gewohnt zuschlagen.') : L('gropes through the smoke in vain.', 'tastet vergeblich durch den Qualm.')}`);
    }
  });

  // --- Das Götzenbild: smash it and the Wigbolde flee
  const idol = () => num(running('Das Götzenbild')?.value);
  env('Das Götzenbild', {
    value: () => jz() * 10,
    note: (value) => L(`Das Götzenbild: the idol has ${value} LP. Blunt weapons, pole weapons and swords (tools from the building site count as blunt weapons) hurt it in full, everything else loses 5 damage. Enter the damage of every hit in the action panel; when it breaks, the Wigbolde flee.`, `Das Götzenbild: das Götzenbild hat ${value} Lep. Schlagwaffen, Stangenwaffen und Schwerter (Werkzeuge von der Baustelle zählen als Schlagwaffen) treffen es voll, alles andere verliert 5 Schaden. Trage den Schaden jedes Treffers in der Aktionsleiste ein; zerbricht es, fliehen die Wigbolde.`)
  });
  P('§Das Götzenbild', {
    actions: ({combat}) => (fight(combat) && running('Das Götzenbild') ? [
      {id: 'idol:full', label: `${L('your hit with a blunt weapon, pole weapon or sword: enter the damage', 'dein Treffer mit Schlagwaffe, Stangenwaffe oder Schwert: trage den Schaden ein')} (${idol()} ${L('LP', 'Lep')})`, cost: {}, input: {min: 1, max: 99}},
      {id: 'idol:less', label: L('your hit with anything else: enter the damage (5 are taken off)', 'dein Treffer mit etwas anderem: trage den Schaden ein (5 werden abgezogen)'), cost: {}, input: {min: 1, max: 99}}
    ] : null),
    async act({id, value, notes}) {
      if (!running('Das Götzenbild') || !String(id).startsWith('idol:')) return;
      const dmg = Math.max(0, num(value) - (id === 'idol:less' ? 5 : 0));
      const left = Math.max(0, idol() - dmg);
      if (left < 1) {
        await end('Das Götzenbild');
        notes.push(`${name('Das Götzenbild')}: ${L('the idol breaks – the Wigbolde give up the attack and flee into the woods.', 'das Götzenbild zerbricht – die Wigbolde brechen den Angriff ab und fliehen in die Wälder.')}`);
        return;
      }
      await setGroupEffect('§Das Götzenbild', (e) => ({...e, value: left}));
      notes.push(`${name('Das Götzenbild')}: −${dmg} – ${left} ${L('LP left', 'Lep übrig')}`);
    }
  });
}
