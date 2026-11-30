/**
 * Spells of the Fibel (the optional sorcery of the hunters): the Ausbaukraft Mystische Tradition and the spells a
 * mystic can learn.
 *
 * A spell is an item of the module's own type "Spell" (`hexxen-automation.spell`, see scripts/spells.mjs) whose
 * automation key is the German spell name; it counts as the power "Zauber: <key>". The prefix keeps the spells apart
 * from powers and environment effects that share their names (Verbannung, Exorzismus, Gleißendes Licht …). Items
 * named "Zauber: <name>" (0.43.0) still work. The item's AP, cost, test and modifier replace the defaults below, so
 * a house rule is entered on the spell. Spells without automation are cast generically (§Zauberbuch).
 *
 * Casting costs 1 Quintessence, or one of the free casts of the day (Grundlegendes and Fortgeschrittenes
 * Zauberwissen). What was cast today, and the spell given up for Kraft aus Zauberei, is kept in the effect
 * "§Zaubertag" until the hunter starts a new day from the action panel.
 *
 * Only mechanics are encoded here; the rule texts stay in the book.
 *
 * Simplifications:
 * - MH boxes (magical healing) are tracked for Wunden heilen and Blut reinigen (each healing crosses one off; with
 *   none left the spell is not cast and its costs come back) and Kraft aus Zauberei (one comes back).
 * - Focus objects, ingredients and the conditions of a place (open sky, natural ground) are the table's business.
 * - Extra dice a spell grants (Glückszauber, Schutz vor Bösem) are counted here and added in the roll dialog by hand.
 */
import {environmentTools} from './environments.mjs';
import {SPELL_TYPE} from '../const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const PREFIX = 'Zauber: ';
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const MW = 'Mystisches Wissen';
const SOURCE = 'Fibel – Modul 8: Mystiker';

/** The spells of the Fibel: teachings, casting time, AP, corruption when learned, icon. Every one costs 1 Quintessence. */
const CATALOGUE = {
  'Ableitung': ['Erdmagie, Hermetik', 'fight', 3, false, 'icons/magic/earth/barrier-stone-brown-green.webp'],
  'Aura der Spirituellen Führung': ['Angelologie', 'fight', 3, false, 'icons/magic/holy/angel-winged-humanoid-blue.webp'],
  'Ausspähen': ['Hellsicht', 'story', 0, false, 'icons/magic/perception/orb-crystal-ball-scrying-blue.webp'],
  'Blut reinigen': ['Angelologie, Erdmagie, Hermetik', 'fight', 3, false, 'icons/magic/life/heart-cross-blue.webp'],
  'Dämonenpakt': ['Dämonologie', 'downtime', 0, true, 'icons/magic/death/skull-horned-goat-pentagram-red.webp'],
  'Dämonische Aura': ['Dämonologie, Nekromantie', 'fight', 3, true, 'icons/magic/unholy/beam-ringed-impact-purple.webp'],
  'Exorzismus': ['Angelologie, Dämonologie', 'downtime', 0, false, 'icons/magic/holy/prayer-hands-glowing-yellow.webp'],
  'Fesseln lösen': ['Paganismus, Dämonologie, Hermetik', 'fight', 3, false, 'icons/magic/control/debuff-chains-ropes-blue.webp'],
  'Fest der Götter': ['Paganismus', 'fight', 3, false, 'icons/magic/holy/chalice-glowing-gold.webp'],
  'Gleißendes Licht': ['Angelologie, Hermetik, Paganismus', 'fight', 3, false, 'icons/magic/light/beam-rays-yellow.webp'],
  'Glückszauber': ['Paganismus, Hellsicht, Zahlenmystik', 'story', 0, false, 'icons/magic/symbols/clover-luck-white-green.webp'],
  'Göttermahl': ['Paganismus, Erdmagie', 'story', 0, false, 'icons/magic/holy/chalice-glowing-gold-water.webp'],
  'Lebensraub': ['Nekromantie', 'fight', 0, true, 'icons/magic/unholy/hand-claw-fog-green.webp'],
  'Mit Toten sprechen': ['Nekromantie', 'downtime', 0, true, 'icons/magic/death/grave-tombstone-glow-teal.webp'],
  'Naturverbindung': ['Erdmagie', 'downtime', 0, false, 'icons/magic/nature/leaf-glow-teal.webp'],
  'Person ergründen': ['Zahlenmystik, Hellsicht', 'downtime', 0, false, 'icons/magic/perception/hand-eye-black.webp'],
  'Rauschkampf': ['Paganismus', 'downtime', 0, false, 'icons/magic/control/hypnosis-mesmerism-swirl.webp'],
  'Rettung vor dem sicheren Tod': ['Nekromantie, Dämonologie', 'fight', 3, false, 'icons/magic/life/ankh-gold-blue.webp'],
  'Ritual der Hast': ['Erdmagie, Paganismus', 'story', 0, false, 'icons/magic/movement/trail-streak-zigzag-teal.webp'],
  'Schicksal formen': ['Zahlenmystik', 'downtime', 0, true, 'icons/magic/time/hourglass-tilted-glowing-gold.webp'],
  'Schutz vor Bösem': ['Angelologie, Hellsicht, Zahlenmystik', 'story', 0, false, 'icons/magic/holy/barrier-shield-winged-cross.webp'],
  'Segensraub': ['Paganismus, Dämonologie', 'any', 3, true, 'icons/magic/unholy/hand-grasping-green.webp'],
  'Todesstarre': ['Nekromantie, Erdmagie', 'reaction', 1, false, 'icons/magic/death/hand-withered-gray.webp'],
  'Verbannung': ['Angelologie, Dämonologie, Nekromantie', 'fight', 3, false, 'icons/magic/symbols/runes-star-pentagon-blue.webp'],
  'Vertreibung der Untoten': ['Nekromantie', 'fight', 3, true, 'icons/magic/life/cross-beam-green.webp'],
  'Wiedererweckung': ['Nekromantie', 'fight', 3, true, 'icons/magic/death/hand-dirt-undead-zombie.webp'],
  'Wunden heilen': ['Angelologie, Erdmagie, Hermetik', 'fight', 3, false, 'icons/magic/life/heart-cross-green.webp'],
  'Zahlenreihe': ['Zahlenmystik', 'fight', 1, false, 'icons/magic/symbols/runes-carved-stone-yellow.webp'],
  'Zauber des Reichtums': ['Hellsicht, Zahlenmystik, Hermetik', 'story', 0, false, 'icons/magic/symbols/circled-gem-pink.webp'],
  'Zukunft vorhersagen': ['Hellsicht', 'story', 0, false, 'icons/magic/perception/third-eye-blue-red.webp']
};

export function registerZauber(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const word = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const levels = (actor) => A.influenceLevels(actor);
  const level = (actor) => Math.max(0, num(actor?.system?.level?.value ?? actor?.system?.level ?? 0));
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const hunters = () => api.combatants().hunters;
  const patient = (actor, targets) => (targets ?? []).find((t) => A.isHunter(t)) ?? actor;
  const company = (actor, targets) => [actor, ...(targets ?? []).filter((t) => A.isHunter(t) && t.uuid !== actor.uuid)];
  const foeOf = (targets) => (targets ?? []).find((t) => isNpc(t) && alive(t)) ?? null;
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const kindText = (actor) => `${actor?.name ?? ''} ${actor?.token?.name ?? ''} ${actor?.system?.strategy ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`;
  const undead = (actor) => isNpc(actor) && /untot|undead|wiedergänger|skelett|gerippe|zombi|leiche|vampir|ghul/i.test(kindText(actor));
  const leadersUp = () => api.combatants().npcs.filter((n) => isLeader(n) && alive(n));
  const topLevel = () => Math.max(0, ...leadersUp().map(level));
  /** share points out one by one, the first of the list first */
  const dealOut = (list, n) => {
    const got = new Map(list.map((who) => [who, 0]));
    for (let i = 0; i < n && list.length; i++) got.set(list[i % list.length], got.get(list[i % list.length]) + 1);
    return got;
  };

  /* ------------------------------------------------------------------ */
  /*  The mystic's day                                                    */
  /* ------------------------------------------------------------------ */

  const day = (actor) => effectOf(actor, '§Zaubertag') ?? {};
  const freeCasts = (actor) => (api.hasPower(actor, 'Grundlegendes Zauberwissen') ? 1 : 0) + (api.hasPower(actor, 'Fortgeschrittenes Zauberwissen') ? 1 : 0);
  const freeLeft = (actor) => Math.max(0, freeCasts(actor) - num(day(actor).free));
  const castToday = (actor, spell) => (day(actor).cast ?? []).includes(spell);
  const givenUp = (actor, spell) => day(actor).locked === spell;
  const remember = (actor, spell, free) => E.addEffect(actor, '§Zaubertag', {
    ...day(actor), name: '§Zaubertag', free: num(day(actor).free) + (free ? 1 : 0), cast: [...new Set([...(day(actor).cast ?? []), spell])], keep: true});
  /** the automation key of a spell item (typed items: system.key or the name; old items: the name after the prefix) */
  const keyOf = (item) => (item?.type === SPELL_TYPE ? String(item.system?.key ?? '').trim() || item.name : (String(item?.name ?? '').startsWith(PREFIX) ? item.name.slice(PREFIX.length) : ''));
  const spellsOf = (actor) => [...new Set([...(actor?.items ?? [])].map(keyOf).filter(Boolean))];
  /** the hunter's item for this spell: a typed spell item first, else an old "Zauber: X" item */
  const spellItem = (actor, key) => {
    const items = [...(actor?.items ?? [])];
    return items.find((i) => i.type === SPELL_TYPE && keyOf(i) === key) ?? items.find((i) => i.name === `${PREFIX}${key}`) ?? null;
  };
  /** the fields of a typed spell item that replace the defaults of the automation */
  const own = (item) => (item?.type === SPELL_TYPE ? item.system : null);

  /**
   * A spell. `forms(actor, combat)` lists the ways it can be cast right now, each `{key, label, roll, mod, needs,
   * input, quint, ap}`; `run` gets the form's key. Every form is offered for Quintessence and, while one is left,
   * as a free cast of the day.
   */
  const freeWord = () => L('free cast of the day', 'freier Zauber des Tages');
  const spell = (spellName, {when = 'fight', ap = 3, roll = true, hint = null, forms = null, check = null, run}) => {
    // spells the automation casts without a test show no test on their item
    api.spells?.define?.(spellName, {hint: hint ?? (() => ''), skill: roll ? MW : ''});
    return P(`${PREFIX}${spellName}`, {
    actions: ({actor, combat}) => {
      const inFight = fight(combat);
      if (givenUp(actor, spellName) || (when === 'fight' && !inFight) || (when === 'calm' && inFight)) return null;
      const item = spellItem(actor, spellName);
      const mine = own(item);
      const list = forms ? forms(actor, combat) : [{key: ''}];
      const out = [];
      for (const f of list ?? []) {
        // what the item says wins over the defaults (a house rule is entered on the spell)
        const quint = f.quint ?? (mine ? num(mine.cost) : 1);
        const apNow = f.ap ?? (mine && f.ap === undefined && ap > 0 ? num(mine.ap) : ap);
        const skill = f.roll ?? (roll ? (mine?.skill || MW) : null);
        const mod = num(f.mod) + (f.roll ? 0 : num(mine?.modifier));
        const base = {label: f.label ?? L('cast', 'wirken'), form: f.label ?? '', spell: item?.uuid ?? null, ...(skill ? {roll: skill} : {}),
          ...(mod ? {mod: Math.max(-5, Math.min(5, mod))} : {}), ...(f.needs ? {needs: f.needs} : {}), ...(f.input ? {input: f.input} : {}), hint: hint ? hint() : ''};
        const time = inFight && apNow > 0 ? {ap: apNow} : {};
        if (quint < 1 || res(actor, 'quintessenz') >= quint) out.push({id: `cast:${f.key}`, ...base, cost: {...time, ...(quint > 0 ? {quintessenz: quint} : {})}});
        if (quint > 0 && freeLeft(actor) > 0) out.push({id: `free:${f.key}`, ...base, label: `${base.label} – ${freeWord()}`, form: [f.label, freeWord()].filter(Boolean).join(' – '), cost: time});
      }
      return out;
    },
    async act({id, actor, targets, value, successes, combat, notes}) {
      const m = String(id).match(/^(cast|free):(.*)$/);
      if (!m || givenUp(actor, spellName)) return;
      if (m[1] === 'free' && freeLeft(actor) < 1) return;
      // a spell that cannot take hold (no MH box left): nothing is cast, and what was paid comes back
      const why = check ? check({actor, targets: targets ?? [], combat}) : '';
      if (why) {
        const mine = own(spellItem(actor, spellName));
        const quint = mine ? num(mine.cost) : 1;
        const apNow = mine && ap > 0 ? num(mine.ap) : ap;
        if (m[1] === 'cast' && quint > 0) await api.gainResource(actor, 'quintessenz', quint, {overMax: true});
        if (fight(combat) && apNow > 0) await actor.update({'system.encounter.ap.remaining': num(actor.system.encounter?.ap?.remaining) + apNow});
        notes.push(why);
        return false;
      }
      await remember(actor, spellName, m[1] === 'free');
      await run({actor, key: m[2], targets: targets ?? [], value, successes: Math.max(0, num(successes)), combat, notes});
    }
    });
  };

  P('§Zaubertag', {
    actions: ({actor, combat}) => (!fight(combat) ? {id: 'newday', label: L('a night\'s rest: your spells are fresh', 'eine Nachtruhe: deine Zauber sind wieder frisch'), cost: {},
      hint: L(`cast today: ${(day(actor).cast ?? []).join(', ') || '–'}; free casts used: ${num(day(actor).free)} of ${freeCasts(actor)}`, `heute gewirkt: ${(day(actor).cast ?? []).join(', ') || '–'}; freie Zauber verbraucht: ${num(day(actor).free)} von ${freeCasts(actor)}`)} : null),
    async act({id, actor, notes}) {
      if (id !== 'newday') return;
      await E.removeEffect(actor, '§Zaubertag');
      // lucky dice end with the night, whoever holds them
      for (const who of game.actors.filter((a) => A.isHunter(a) && E.hasEffect(a, '§Glückswürfel'))) await E.removeEffect(who, '§Glückswürfel');
      notes.push(`${label(actor)}: ${L('a new day – every learned spell can be cast again, and the free casts are back.', 'ein neuer Tag – jeder gelernte Zauber ist wieder wirkbar, und die freien Zauber sind zurück.')}`);
    }
  });
  if (typeof api.spells?.define === 'function') {
    api.spells.dayOf = (actor) => ({started: !!effectOf(actor, '§Zaubertag'), freeCasts: freeCasts(actor), freeLeft: freeLeft(actor),
      cast: day(actor).cast ?? [], locked: day(actor).locked ?? null});
    for (const [key, [teachings, time, ap, corruption, img]] of Object.entries(CATALOGUE)) {
      api.spells.define(key, {teachings, time, ap, cost: 1, corruption, img, source: SOURCE});
    }
  }

  // Spells nobody wrote automation for (home-made ones, or spells of other books): costs, test and the chat card come
  // from the item; the day is kept like for every other spell.
  const loose = (actor) => [...(actor?.items ?? [])].filter((i) => i.type === SPELL_TYPE && !api.spells?.automated?.(keyOf(i)));
  api.registerVirtualPowers((actor) => (A.isHunter(actor) && loose(actor).length ? ['§Zauberbuch'] : []));
  P('§Zauberbuch', {
    actions: ({actor, combat}) => {
      const inFight = fight(combat);
      return loose(actor).flatMap((item) => {
        const s = item.system;
        const key = keyOf(item);
        if (givenUp(actor, key)) return [];
        if (['fight', 'reaction'].includes(s.time) && !inFight) return [];
        if (['story', 'downtime'].includes(s.time) && inFight) return [];
        const time = inFight && num(s.ap) > 0 ? {ap: num(s.ap)} : {};
        const quint = num(s.cost);
        const base = {label: name(item.name), form: '', spell: item.uuid, ...(s.skill ? {roll: s.skill} : {}),
          ...(num(s.modifier) ? {mod: Math.max(-5, Math.min(5, num(s.modifier)))} : {}), hint: L('a spell without automation: the card shows the test', 'ein Zauber ohne Automatisierung: die Karte zeigt die Probe')};
        const out = [];
        if (quint < 1 || res(actor, 'quintessenz') >= quint) out.push({id: `cast:${item.id}`, ...base, cost: {...time, ...(quint > 0 ? {quintessenz: quint} : {})}});
        if (quint > 0 && freeLeft(actor) > 0) out.push({id: `free:${item.id}`, ...base, label: `${base.label} – ${freeWord()}`, form: freeWord(), cost: time});
        return out;
      });
    },
    async act({id, actor}) {
      const m = String(id).match(/^(cast|free):(.+)$/);
      const item = m ? actor.items.get(m[2]) : null;
      if (!item) return;
      const key = keyOf(item);
      if (givenUp(actor, key) || (m[1] === 'free' && freeLeft(actor) < 1)) return;
      await remember(actor, key, m[1] === 'free');
    }
  });

  for (const known of ['Mystische Tradition', 'Grundlegendes Zauberwissen', 'Fortgeschrittenes Zauberwissen', 'Initiation', 'Adept der Mystik', 'Magister der Mystik', 'Mystisches Studium', 'Variabler Zauberkundiger']) P(known, {});

  P('Mystischer Experte', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === MW ? {id: 'Mystischer Experte', label: `${name('Mystischer Experte')}: ${L('this is about your chosen teaching', 'es geht um deine gewählte Lehre')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && skillName === MW && num(chosen?.['Mystischer Experte']) ? 2 : 0)
  });
  P('Mystische Untersuchung', {
    actions: ({combat}) => [
      {id: 'probe', label: L('examine a magical thing, place or aura', 'ein magisches Objekt, einen Ort oder eine Aura untersuchen'), cost: fight(combat) ? {ap: 2} : {}, roll: MW},
      {id: 'probe:strange', label: L('… of a teaching that is not yours', '… einer fremden Lehre'), cost: fight(combat) ? {ap: 2} : {}, roll: MW, mod: -2},
      {id: 'probe:unseen', label: L('… that cannot be seen (an aura)', '… das unsichtbar ist (eine Aura)'), cost: fight(combat) ? {ap: 2} : {}, roll: MW, mod: -3}
    ],
    act({id, actor, successes, notes}) {
      if (!String(id).startsWith('probe')) return;
      notes.push(`${label(actor)} – ${name('Mystische Untersuchung')}: ${num(successes) > 0 ? L('the teaching behind it, or its purpose, becomes clear.', 'die Lehre dahinter oder der Zweck wird klar.') : L('nothing can be made out.', 'nichts lässt sich erkennen.')}`);
    }
  });
  P('Kraft aus Zauberei', {
    actions: ({actor}) => (day(actor).locked ? null : spellsOf(actor).filter((s) => !castToday(actor, s)).map((s) => ({id: `giveup:${s}`, label: `${L('give up for today', 'für heute aufgeben')}: ${name(`${PREFIX}${s}`)}`, cost: {},
      hint: L('a free reaction: the spell is gone until after the next night\'s rest, and one MH box comes back', 'eine freie Reaktion: der Zauber ist bis nach der nächsten Nachtruhe weg, und ein Mh-Kästchen kommt zurück')}))),
    async act({id, actor, notes}) {
      const s = String(id).match(/^giveup:(.+)$/)?.[1];
      if (!s || day(actor).locked || castToday(actor, s)) return;
      await E.addEffect(actor, '§Zaubertag', {...day(actor), name: '§Zaubertag', locked: s, keep: true});
      const back = api.boxes ? api.boxes.used(actor, 'mh') > 0 : false;
      if (back) await api.boxes.restore(actor, 'mh', 1);
      notes.push(`${label(actor)} – ${name('Kraft aus Zauberei')}: ${name(`${PREFIX}${s}`)} ${L('rests until after the next night', 'ruht bis nach der nächsten Nachtruhe')} – ${back
        ? L(`one MH box comes back (${api.boxes.free(actor, 'mh')} of 4 free).`, `ein Mh-Kästchen ist wieder frei (${api.boxes.free(actor, 'mh')} von 4).`)
        : L('no MH box was crossed off.', 'es war kein Mh-Kästchen gestrichen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Spells for a fight                                                  */
  /* ------------------------------------------------------------------ */

  // --- Ableitung: one of your lasting influences flows into someone else
  spell('Ableitung', {
    roll: false,
    hint: () => L('the recipient must touch the ground; a hunter must agree', 'der Empfänger braucht Bodenkontakt; ein Jäger muss zustimmen'),
    forms: (actor) => LASTING.filter((type) => num(levels(actor)[type]) > 0).flatMap((type) => [
      {key: `h:${type}`, label: `${influence(type)} (${num(levels(actor)[type])}) → ${L('the targeted hunter', 'der markierte Jäger')}`, needs: 'hunter'},
      {key: `f:${type}`, label: `${influence(type)} (${num(levels(actor)[type])}) → ${L('the targeted enemy, by a touch', 'der markierte Gegner, durch Berührung')}`, needs: 'npc', roll: 'Fausthieb'}
    ]),
    async run({actor, key, targets, successes, notes}) {
      const [, to, type] = key.match(/^(h|f):(\w+)$/) ?? [];
      const mine = num(levels(actor)[type]);
      if (!type || mine < 1) return;
      if (to === 'h') {
        const friend = targets.find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
        if (!friend) return;
        const moved = Math.min(mine, Math.max(0, 5 - num(levels(friend)[type])));
        await A.setInfluence(friend, type, num(levels(friend)[type]) + moved);
        await A.setInfluence(actor, type, mine - moved);
        notes.push(`${name(`${PREFIX}Ableitung`)}: ${influence(type)} – ${label(actor)} ${mine - moved}, ${label(friend)} ${num(levels(friend)[type])}`);
        return;
      }
      const foe = foeOf(targets);
      if (!foe || successes < 1) {
        notes.push(`${name(`${PREFIX}Ableitung`)}: ${L('the touch misses.', 'die Berührung geht fehl.')}`);
        return;
      }
      // an enemy has no paralysis: it becomes penalty levels
      const theirs = type === 'impediment' ? 'penaltyLevel' : type;
      const before = num(levels(foe)[theirs]);
      const moved = Math.max(0, num(await api.addInfluence(foe, theirs, mine)) - before);
      await A.setInfluence(actor, type, mine - moved);
      notes.push(`${name(`${PREFIX}Ableitung`)}: ${label(actor)} ${influence(type)} ${mine - moved}; ${label(foe)} ${influence(theirs)} ${before + moved}${moved < 1 ? L(' – it takes none.', ' – er nimmt nichts an.') : ''}`);
    }
  });

  // --- Aura der Spirituellen Führung: Blessings beyond every limit, at a price
  spell('Aura der Spirituellen Führung', {
    hint: () => L('on yourself only; −1 for each point of Corruption. A Blessing per success past every limit; every Blessing you then spend or pass on costs 2 mind damage, and all are gone when the fight ends', 'nur auf dich selbst; −1 je Verderbnis. Eine Segnung pro Erfolg über jede Grenze; jede Segnung, die du danach ausgibst oder verteilst, kostet 2 Geistschaden, und am Kampfende sind alle weg'),
    forms: (actor) => [{key: '', mod: -corruption(actor)}],
    async run({actor, successes, notes}) {
      if (successes < 1) {
        notes.push(`${name(`${PREFIX}Aura der Spirituellen Führung`)}: ${L('nothing answers.', 'nichts antwortet.')}`);
        return;
      }
      G.retributionPause = true;
      await actor.update({'system.resources.segnungen': res(actor, 'segnungen') + successes});
      G.retributionPause = false;
      if (typeof api.giveAura === 'function') await api.giveAura(actor, '§Aura der Spirituellen Führung', notes);
      else await E.addEffect(actor, '§Aura der Spirituellen Führung', {group: 'aura'});
      notes.push(`${label(actor)} – ${name(`${PREFIX}Aura der Spirituellen Führung`)}: +${successes} ${word('segnungen')} (${res(actor, 'segnungen')})`);
    }
  });
  P('§Aura der Spirituellen Führung', {
    async combatEnd({actor, notes}) {
      G.retributionPause = true;
      if (res(actor, 'segnungen') > 0) await actor.update({'system.resources.segnungen': 0});
      G.retributionPause = false;
      notes.push(`${label(actor)} – ${name('Aura der Spirituellen Führung')}: ${L('the aura fades and every Blessing with it.', 'die Aura erlischt und mit ihr jede Segnung.')}`);
    }
  });
  // the aura's price hangs on the same watcher as Vergeltung Gottes
  const earlier = G.blessingSpent;
  G.blessingSpent = async (hunter, n) => {
    // asked before anything is awaited: the one who paused it switches it back on right after its update
    const paused = !!G.retributionPause;
    await earlier?.(hunter, n);
    if (paused || !E.hasEffect(hunter, '§Aura der Spirituellen Führung')) return;
    await api.damage(hunter, 2 * n, {type: 'mind'});
    await api.note(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(`${label(hunter)} – ${name('Aura der Spirituellen Führung')}: ${mind(2 * n)}`)}</div>`);
  };

  // --- Blut reinigen, Fesseln lösen, Wunden heilen: a touch that takes something away
  // magical healing needs a free MH box of the patient and crosses it off
  const noBox = (who, spellName) => (A.isHunter(who) && api.boxes && api.boxes.free(who, 'mh') < 1
    ? `${label(who)} – ${name(`${PREFIX}${spellName}`)}: ${L('no MH box left – magical healing finds no hold; nothing was cast or paid.', 'kein Mh-Kästchen mehr frei – magische Heilung greift nicht; nichts wurde gewirkt oder bezahlt.')}` : '');
  const crossMh = async (who) => {
    if (!A.isHunter(who) || !api.boxes) return L(' (cross off an MH box)', ' (streiche ein Mh-Kästchen)');
    await api.boxes.cross(who, 'mh', 1);
    return L(` (MH box crossed off: ${api.boxes.free(who, 'mh')} of 4 free)`, ` (Mh-Kästchen gestrichen: ${api.boxes.free(who, 'mh')} von 4 frei)`);
  };
  spell('Blut reinigen', {
    hint: () => L('you, or the targeted hunter: a level of inner damage less per success; magical healing (an MH box)', 'du oder der markierte Jäger: je Erfolg eine innere Schadensstufe weniger; magische Heilung (ein Mh-Kästchen)'),
    check: ({actor, targets}) => noBox(patient(actor, targets), 'Blut reinigen'),
    async run({actor, targets, successes, notes}) {
      const who = patient(actor, targets);
      const n = Math.min(num(levels(who).innerDamage), successes);
      if (n > 0) await A.setInfluence(who, 'innerDamage', num(levels(who).innerDamage) - n);
      notes.push(`${label(who)} – ${name(`${PREFIX}Blut reinigen`)}: ${influence('innerDamage')} −${n}${n > 0 ? await crossMh(who) : ''}`);
    }
  });
  spell('Fesseln lösen', {
    when: 'any',
    hint: () => L('a knot comes undone with one success – or you, or the targeted hunter, shed a level of paralysis per success', 'ein Knoten löst sich mit einem Erfolg – oder du oder der markierte Jäger baut je Erfolg eine Lähmungsstufe ab'),
    async run({actor, targets, successes, notes}) {
      const who = patient(actor, targets);
      const n = Math.min(num(levels(who).impediment), successes);
      if (n > 0) await A.setInfluence(who, 'impediment', num(levels(who).impediment) - n);
      notes.push(`${label(who)} – ${name(`${PREFIX}Fesseln lösen`)}: ${many(successes, L('success', 'Erfolg'), L('successes', 'Erfolge'))}; ${influence('impediment')} −${n}`);
    }
  });
  spell('Wunden heilen', {
    when: 'any',
    hint: () => L('you, or the targeted hunter: 1 LP per success; magical healing (an MH box)', 'du oder der markierte Jäger: 1 Lep pro Erfolg; magische Heilung (ein Mh-Kästchen)'),
    check: ({actor, targets}) => noBox(patient(actor, targets), 'Wunden heilen'),
    async run({actor, targets, successes, notes}) {
      const who = patient(actor, targets);
      const healed = successes > 0 ? await api.heal(who, successes) : 0;
      notes.push(`${label(who)} – ${name(`${PREFIX}Wunden heilen`)}: +${healed} ${L('LP', 'Lep')}${healed > 0 ? await crossMh(who) : ''}`);
    }
  });

  // --- Dämonische Aura: your own suffering turned on an enemy
  spell('Dämonische Aura', {
    hint: () => L('your penalty levels do not weigh on this roll. Pain damage: 1 per success and 2 for each level of lasting influence you carry (you keep them)', 'deine Malusstufen belasten diese Probe nicht. Schmerzschaden: 1 pro Erfolg und 2 je Stufe anhaltender Einflüsse, die du trägst (du behältst sie)'),
    forms: (actor) => [{key: '', needs: 'npc', mod: num(levels(actor).penaltyLevel)}],
    async run({actor, targets, successes, notes}) {
      const foe = foeOf(targets);
      if (!foe) return;
      const dmg = successes + 2 * LASTING.reduce((sum, type) => sum + num(levels(actor)[type]), 0);
      if (dmg > 0) await api.damage(foe, dmg, {type: 'pain', source: actor});
      notes.push(`${label(foe)} – ${name(`${PREFIX}Dämonische Aura`)}: ${pain(dmg)}`);
    }
  });

  // --- Fest der Götter: the boxes come back, the mind pays
  spell('Fest der Götter', {
    hint: () => L('once a fight and a day, under the open sky, when every hunter in the fight has used all EH boxes: per success every hunter takes 1 mind damage and may restore one EH or MH box', 'einmal pro Kampf und Tag, unter freiem Himmel, wenn alle kämpfenden Jäger sämtliche Eh-Kästchen verbraucht haben: je Erfolg erleidet jeder Jäger 1 Geistschaden und darf ein Eh- oder Mh-Kästchen reaktivieren'),
    forms: (actor) => (castToday(actor, 'Fest der Götter') || hunters().some((h) => api.boxes.free(h, 'eh') > 0) ? [] : [{key: ''}]),
    async run({successes, notes}) {
      if (successes < 1) {
        notes.push(`${name(`${PREFIX}Fest der Götter`)}: ${L('the gods stay away.', 'die Götter bleiben fern.')}`);
        return;
      }
      notes.push(`${name(`${PREFIX}Fest der Götter`)}: ${L(`every hunter takes ${mind(successes)} and gets ${many(successes, 'EH or MH box', 'EH or MH boxes')} back (swap them on the sheet as you like).`, `jeder Jäger erleidet ${mind(successes)} und erhält ${many(successes, 'Eh- oder Mh-Kästchen', 'Eh- oder Mh-Kästchen')} zurück (auf dem Bogen nach Belieben tauschen).`)}`);
      for (const h of hunters()) {
        await api.damage(h, successes, {type: 'mind'});
        notes.push(`${label(h)}: ${await api.boxes.back(h, 'either', successes)}`);
      }
    }
  });

  // --- Gleißendes Licht: a beam through a crystal
  spell('Gleißendes Licht', {
    hint: () => L('damage equal to the successes and an elixir die of penalty levels; half as much again, and the better of two dice, against what is vulnerable to light', 'Schaden in Höhe der Erfolge und ein Elixierwürfel Malusstufen; das Anderthalbfache und der bessere von zwei Würfeln gegen alles, was gegen Licht anfällig ist'),
    forms: () => [{key: '', needs: 'npc'}],
    async run({actor, targets, successes, notes}) {
      const foe = foeOf(targets);
      if (!foe || successes < 1) {
        notes.push(`${name(`${PREFIX}Gleißendes Licht`)}: ${L('the light finds nothing.', 'das Licht trifft nichts.')}`);
        return;
      }
      const shy = typeof G.vulnerable === 'function' && G.vulnerable(foe, /licht|\blight\b/i);
      const dmg = shy ? Math.ceil(successes * 1.5) : successes;
      const dazzle = shy ? Math.max(await api.elixirDice(1), await api.elixirDice(1)) : await api.elixirDice(1);
      await api.damage(foe, dmg, {type: 'pain', source: actor});
      notes.push(`${label(foe)} – ${name(`${PREFIX}Gleißendes Licht`)}: ${pain(dmg)}, ${influence('penaltyLevel')} ${await api.addInfluence(foe, 'penaltyLevel', dazzle)} (+${dazzle})`);
    }
  });

  // --- Lebensraub: a touch that drinks
  api.spells?.define?.('Lebensraub', {skill: 'Fausthieb', hint: () => L('cast with a Fausthieb attack: tick its box in the roll dialog. 2 buffer LP for every LP the touch takes', 'mit einem Fausthieb-Angriff gewirkt: setze das Kästchen im Würfeldialog. 2 Puffer-Lep für jeden Lep, den die Berührung raubt')});
  P(`${PREFIX}Lebensraub`, {
    options: ({actor, mode, skillName}) => {
      if (mode !== 'attack' || skillName !== 'Fausthieb' || givenUp(actor, 'Lebensraub')) return null;
      const hint = L('2 buffer LP for every LP this touch takes', '2 Puffer-Lep für jeden Lep, den diese Berührung raubt');
      const quint = own(spellItem(actor, 'Lebensraub')) ? num(own(spellItem(actor, 'Lebensraub')).cost) : 1;
      return [{id: 'Lebensraub', label: name(`${PREFIX}Lebensraub`), cost: quint > 0 ? {quintessenz: quint} : {}, max: 1, hint},
        ...(freeLeft(actor) > 0 ? [{id: 'Lebensraub frei', label: `${name(`${PREFIX}Lebensraub`)} – ${L('free cast of the day', 'freier Zauber des Tages')}`, cost: {}, max: 1, hint}] : [])];
    },
    async postDamage({side, actor, ctx, result, notes, first}) {
      const taken = num(result?.target?.lepLost);
      const free = num(ctx?.dialog?.options?.['Lebensraub frei']) > 0;
      if (side !== 'attacker' || (!free && num(ctx?.dialog?.options?.Lebensraub) < 1)) return;
      if (first('Lebensraub')) await remember(actor, 'Lebensraub', free);
      if (taken > 0 && first('Lebensraub:buffer')) notes.push(`${name(`${PREFIX}Lebensraub`)}: +${await api.addBuffer(actor, 2 * taken)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  // --- Rettung vor dem sicheren Tod: left for dead, and not dead
  spell('Rettung vor dem sicheren Tod', {
    when: 'any',
    hint: () => L('once a fight, against the knowledge of the strongest leader present (the leader\'s level comes off the successes; only mobs: it works). Whoever then falls at −11 LP and is left behind lives, and wakes at −10 once the enemies are gone – at the price of 1 Corruption', 'einmal pro Kampf, gegen das Wissen des stärksten anwesenden Anführers (seine Stufe wird von den Erfolgen abgezogen; nur Banden: es gelingt). Wer danach mit −11 Lep fällt und zurückbleibt, überlebt und kommt mit −10 zu sich, sobald die Gegner fort sind – um den Preis von 1 Verderbnis'),
    forms: (actor, combat) => (fight(combat) && api.isUsed(actor, 'Rettung vor dem sicheren Tod', 'combat') ? [] : [
      {key: 'self', label: L('for yourself', 'für dich selbst')},
      {key: 'other', label: L('for the targeted hunter', 'für den markierten Jäger'), needs: 'hunter', quint: 2}
    ]),
    async run({actor, key, targets, successes, combat, notes}) {
      const who = key === 'other' ? targets.find((t) => A.isHunter(t) && t.uuid !== actor.uuid) : actor;
      if (!who) return;
      if (fight(combat) && !(await api.once(actor, 'Rettung vor dem sicheren Tod', 'combat'))) return;
      const works = !fight(combat) || !leadersUp().length || successes - topLevel() >= 1;
      if (works) await E.addEffect(who, '§Dem Tod entronnen', {});
      notes.push(`${label(who)} – ${name(`${PREFIX}Rettung vor dem sicheren Tod`)}: ${works ? L('protected until the fight (or the danger) is over.', 'geschützt, bis der Kampf (oder die Gefahr) vorbei ist.') : L('the spell does not take.', 'der Zauber greift nicht.')}`);
    }
  });
  P('§Dem Tod entronnen', {
    async combatEnd({actor, notes}) {
      if (num(actor.system?.health?.value) > -11) return;
      api.toll?.hintCorruption(actor, 'vorsatz', `${name(`${PREFIX}Rettung vor dem sicheren Tod`)}`);
      await actor.update({'system.health.value': -10, 'system.vitiation.value': corruption(actor) + 1});
      notes.push(`${label(actor)} – ${name('Dem Tod entronnen')}: ${L('wakes at −10 LP once the enemies are gone. Corruption +1.', 'kommt mit −10 Lep zu sich, sobald die Gegner fort sind. Verderbnis +1.')}`);
    }
  });

  // --- Segensraub: a companion's Blessings, used at once
  spell('Segensraub', {
    when: 'any', roll: false,
    hint: () => L('up to half the targeted hunter\'s Blessings (rounded down). Each one focuses a test of yours this round or heals 1 LP without a box (action panel)', 'bis zur Hälfte der Segnungen des markierten Jägers (abgerundet). Jede fokussiert in dieser Runde eine deiner Proben oder heilt 1 Lep ohne Kästchen (Aktionsleiste)'),
    forms: () => [{key: '', needs: 'hunter', input: {min: 1, max: 5}}],
    async run({actor, targets, value, notes}) {
      const victim = targets.find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
      if (!victim) return;
      const n = Math.min(Math.floor(res(victim, 'segnungen') / 2), Math.max(1, num(value)));
      if (n < 1) {
        notes.push(`${name(`${PREFIX}Segensraub`)}: ${L('there is nothing to take.', 'da ist nichts zu holen.')}`);
        return;
      }
      G.retributionPause = true;
      await victim.update({'system.resources.segnungen': res(victim, 'segnungen') - n});
      G.retributionPause = false;
      await E.addEffect(actor, '§Geraubter Segen', {value: num(E.effectValue(actor, '§Geraubter Segen')) + n});
      notes.push(`${label(actor)} – ${name(`${PREFIX}Segensraub`)}: ${n} × ${word('segnungen')} ${L('from', 'von')} ${label(victim)}`);
    }
  });
  P('§Geraubter Segen', {
    actions: ({actor}) => (num(E.effectValue(actor, '§Geraubter Segen')) > 0 ? [
      {id: 'stolen:heal', label: `${L('heal 1 LP', '1 Lep heilen')} (${num(E.effectValue(actor, '§Geraubter Segen'))})`, cost: {}},
      {id: 'stolen:focus', label: L('focus a test', 'eine Probe fokussieren'), cost: {}, hint: L('tick the focus box in the roll dialog; it costs you nothing', 'setze das Fokus-Kästchen im Würfeldialog; es kostet dich nichts')}
    ] : null),
    async act({id, actor, notes}) {
      const left = num(E.effectValue(actor, '§Geraubter Segen'));
      if (!['stolen:heal', 'stolen:focus'].includes(id) || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Geraubter Segen', {value: left - 1});
      else await E.removeEffect(actor, '§Geraubter Segen');
      notes.push(id === 'stolen:heal' ? `${label(actor)}: +${await api.heal(actor, 1)} ${L('LP', 'Lep')}` : `${label(actor)}: ${L('this test is focused.', 'diese Probe ist fokussiert.')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Geraubter Segen');
    }
  });

  // --- Todesstarre: stiff as the dead, and healing
  spell('Todesstarre', {
    ap: 1,
    hint: () => L('a reaction: paralysis levels equal to the successes (5 at most). While you do nothing the enemies ignore you; at Ini 0 you heal 1 LP per level and lose a level', 'eine Reaktion: Lähmungsstufen in Höhe der Erfolge (höchstens 5). Solange du nichts tust, ignorieren dich die Gegner; in Ini 0 heilst du 1 Lep je Stufe und verlierst eine Stufe'),
    async run({actor, successes, notes}) {
      const n = Math.min(5, successes);
      if (n < 1) {
        notes.push(`${name(`${PREFIX}Todesstarre`)}: ${L('you stay limber.', 'du bleibst beweglich.')}`);
        return;
      }
      await A.setInfluence(actor, 'impediment', Math.min(5, num(levels(actor).impediment) + n));
      await E.addEffect(actor, '§Todesstarre', {});
      notes.push(`${label(actor)} – ${name(`${PREFIX}Todesstarre`)}: ${influence('impediment')} ${num(levels(actor).impediment)}`);
    }
  });
  P('§Todesstarre', {
    async ini0({actor, notes}) {
      const stiff = num(levels(actor).impediment);
      if (stiff < 1) {
        await E.removeEffect(actor, '§Todesstarre');
        return;
      }
      const healed = await api.heal(actor, stiff);
      await A.setInfluence(actor, 'impediment', stiff - 1);
      if (stiff - 1 < 1) await E.removeEffect(actor, '§Todesstarre');
      notes.push(`${label(actor)} – ${name('Todesstarre')}: +${healed} ${L('LP', 'Lep')}, ${influence('impediment')} ${stiff - 1}`);
    }
  });

  // --- Verbannung: summoned things are sent back
  spell('Verbannung', {
    hint: () => L('a mob level of unnatural creatures per success among the targets; the level of the leader who called them weighs on the roll while it stands', 'eine Bandenstufe widernatürlicher Kreaturen pro Erfolg unter den Zielen; die Stufe des Anführers, der sie rief, belastet die Probe, solange er steht'),
    forms: () => [{key: '', needs: 'mob', mod: -topLevel()}],
    async run({actor, targets, successes, notes}) {
      let left = successes;
      const done = [];
      for (const mob of targets.filter((t) => isMob(t) && alive(t) && t.system?.isUnnatural).sort((a, b) => level(a) - level(b))) {
        const price = Math.max(1, level(mob));
        if (price > left || !(await api.defeatMob(mob, {source: name(`${PREFIX}Verbannung`), attackerActor: actor}))) continue;
        left -= price;
        done.push(label(mob));
      }
      notes.push(`${name(`${PREFIX}Verbannung`)} (${successes}): ${done.join(', ') || L('nobody goes', 'niemand weicht')}`);
    }
  });

  // --- Vertreibung der Untoten: points that turn the dead away
  spell('Vertreibung der Untoten', {
    hint: () => L('you, or the targeted hunter (someone else each time): a point per success until the fight ends. When an undead attacks them in melee the points are spent from the result card', 'du oder der markierte Jäger (jedes Mal ein anderer): ein Punkt pro Erfolg bis Kampfende. Greift ihn ein Untoter im Nahkampf an, werden die Punkte über die Ergebniskarte ausgegeben'),
    async run({actor, targets, successes, notes}) {
      const who = patient(actor, targets);
      if (successes > 0) await E.addEffect(who, '§Abschreckung', {value: num(E.effectValue(who, '§Abschreckung')) + successes});
      notes.push(`${label(who)} – ${name(`${PREFIX}Vertreibung der Untoten`)}: ${many(num(E.effectValue(who, '§Abschreckung')), L('point', 'Punkt'), L('points', 'Punkte'))}`);
    }
  });
  P('§Abschreckung', {
    reactions: ({actor, ctx, attackerActor}) => {
      const points = num(E.effectValue(actor, '§Abschreckung'));
      const price = Math.max(1, level(attackerActor));
      if (!A.isHunter(actor) || ctx.kind !== 'attack' || ctx.ranged !== false || !undead(attackerActor) || points < price) return null;
      return isMob(attackerActor)
        ? {id: 'repel:dust', label: L(`the attacker falls to dust (${price} of ${points} points)`, `der Angreifer zerfällt zu Staub (${price} von ${points} Punkten)`), cost: {}}
        : {id: 'repel:weaken', label: L(`a penalty level for the attacker (${price} of ${points} points)`, `eine Malusstufe für den Angreifer (${price} von ${points} Punkten)`), cost: {}};
    },
    async react({id, actor, attackerActor, reresolve, notes}) {
      const points = num(E.effectValue(actor, '§Abschreckung'));
      const price = Math.max(1, level(attackerActor));
      if (!['repel:dust', 'repel:weaken'].includes(id) || !attackerActor || points < price) return;
      if (points - price > 0) await E.addEffect(actor, '§Abschreckung', {value: points - price});
      else await E.removeEffect(actor, '§Abschreckung');
      if (id === 'repel:weaken') {
        notes.push(`${label(attackerActor)}: ${influence('penaltyLevel')} ${await api.addInfluence(attackerActor, 'penaltyLevel', 1)}`);
        return;
      }
      await reresolve({successes: 0, spent: ['repel:dust'], note: `${name('Abschreckung')}: ${L('the attacker falls to dust before the blow lands.', 'der Angreifer zerfällt zu Staub, bevor der Schlag trifft.')}`});
      await api.defeatMob(attackerActor, {source: name('Abschreckung'), attackerActor: actor});
    }
  });

  // --- Wiedererweckung: the dead of the place stand up for you
  spell('Wiedererweckung', {
    when: 'any',
    hint: () => L('with bodies at hand: an undead mob friend of level 1 per success until the fight ends – or, outside a fight, hours of simple service from one body', 'mit Leichen in der Nähe: ein untoter Bandenfreund der Stufe 1 pro Erfolg bis Kampfende – oder, außerhalb eines Kampfes, Stunden einfacher Dienste einer einzelnen Leiche'),
    async run({actor, successes, combat, notes}) {
      if (!fight(combat) || !G.friends) {
        notes.push(`${label(actor)} – ${name(`${PREFIX}Wiedererweckung`)}: ${L(`one body serves for ${many(successes, 'hour', 'hours')}.`, `eine Leiche dient ${many(successes, 'Stunde', 'Stunden')} lang.`)}`);
        return;
      }
      const come = successes > 0 ? await G.friends.add(actor, {source: 'Wiedererweckung', name: 'Untote', level: 1, count: successes, until: 'fight'}) : 0;
      notes.push(`${label(actor)} – ${name(`${PREFIX}Wiedererweckung`)}: +${num(come)} ${L('undead mob friends until the fight ends', 'untote Bandenfreunde bis Kampfende')}`);
    }
  });

  // --- Zahlenreihe: one, two, three …
  const count = (actor) => num(E.effectValue(actor, '§Zahlenreihe'));
  const nextNumber = (actor) => (count(actor) % 5) + 1;
  spell('Zahlenreihe', {
    ap: 1, roll: false,
    hint: () => L('once a round, the next number of the row (one to five, then anew): that many mob levels, or twice that much pain damage. The Quintessence is paid with the "one"', 'einmal pro Runde die nächste Zahl der Reihe (eins bis fünf, dann von vorn): so viele Bandenstufen oder doppelt so viel Schmerzschaden. Die Quintessenz wird mit der „Eins“ bezahlt'),
    forms: (actor) => (api.isUsed(actor, 'Zahlenreihe', 'round') ? [] : [
      {key: 'mobs', label: `${nextNumber(actor)}: ${L('destroy mob levels among the targets', 'Bandenstufen unter den Zielen vernichten')}`, needs: 'mob', quint: nextNumber(actor) === 1 ? 1 : 0},
      {key: 'pain', label: `${nextNumber(actor)}: ${pain(2 * nextNumber(actor))} ${L('for the targeted enemy', 'für den markierten Gegner')}`, needs: 'npc', quint: nextNumber(actor) === 1 ? 1 : 0}
    ]),
    async run({actor, key, targets, notes}) {
      if (!(await api.once(actor, 'Zahlenreihe', 'round'))) return;
      const n = nextNumber(actor);
      await E.addEffect(actor, '§Zahlenreihe', {value: n});
      if (key === 'pain') {
        const foe = foeOf(targets);
        if (foe) await api.damage(foe, 2 * n, {type: 'pain', source: actor});
        notes.push(`${name(`${PREFIX}Zahlenreihe`)} – ${n}: ${foe ? `${label(foe)} ${pain(2 * n)}` : ''}`);
        return;
      }
      let left = n;
      const done = [];
      for (const mob of targets.filter((t) => isMob(t) && alive(t)).sort((a, b) => level(a) - level(b))) {
        const price = Math.max(1, level(mob));
        if (price > left || !(await api.defeatMob(mob, {source: name(`${PREFIX}Zahlenreihe`), attackerActor: actor}))) continue;
        left -= price;
        done.push(label(mob));
      }
      notes.push(`${name(`${PREFIX}Zahlenreihe`)} – ${n}: ${done.join(', ') || L('nobody', 'niemand')}`);
    }
  });
  P('§Zahlenreihe', {});

  /* ------------------------------------------------------------------ */
  /*  Spells for quiet hours                                              */
  /* ------------------------------------------------------------------ */

  /** a spell whose outcome is a sentence for the GM */
  const told = (spellName, hint, say) => spell(spellName, {when: 'calm', hint, run: ({actor, successes, notes}) => notes.push(`${label(actor)} – ${name(`${PREFIX}${spellName}`)}: ${say(successes)}`)});
  told('Ausspähen', () => L('a place you have seen with your own eyes; the GM sets −0 (next room) to −5 (10 km)', 'ein Ort, den du mit eigenen Augen gesehen hast; die HeXXenmeisterin setzt −0 (Nebenraum) bis −5 (10 km) an'),
    (n) => L(`${many(n, 'detail is', 'details are')} clear, the rest lies in fog. An hour more for 1 Quintessence each (5 at most).`, `${many(n, 'Detail ist', 'Details sind')} klar zu erkennen, der Rest liegt im Nebel. Je 1 Quintessenz eine Stunde länger (höchstens 5).`));
  told('Mit Toten sprechen', () => L('with a focus; the GM sets the modifier for how long dead and how close', 'mit einem Fokus; die HeXXenmeisterin setzt den Modifikator für Todeszeit und Vertrautheit an'),
    (n) => L(`${many(n, 'yes-or-no question', 'yes-or-no questions')} – none about the dead one's own death.`, `${many(n, 'Ja-Nein-Frage', 'Ja-Nein-Fragen')} – keine über den eigenen Tod des Toten.`));
  told('Person ergründen', () => L('with something that matters to the person; once per person', 'mit etwas, das der Person etwas bedeutet; einmal pro Person'),
    (n) => L(`${many(n, 'general yes-or-no question', 'general yes-or-no questions')} about the person's past, none about intentions.`, `${many(n, 'allgemeine Ja-Nein-Frage', 'allgemeine Ja-Nein-Fragen')} zur Vergangenheit der Person, keine zu Absichten.`));
  told('Schicksal formen', () => L('as for Person ergründen; again only when every success is used up', 'wie bei Person ergründen; erneut erst, wenn alle Erfolge verbraucht sind'),
    (n) => L(`note ${many(n, 'success', 'successes')}: each cancels one success of a later test of that person.`, `notiere ${many(n, 'Erfolg', 'Erfolge')}: jeder annulliert einen Erfolg einer späteren Probe dieser Person.`));
  told('Zauber des Reichtums', () => L('with a valuable focus; again only after the find', 'mit einem wertvollen Fokus; erneut erst nach dem Fund'),
    (n) => (n > 0 ? L(`after as many downtime actions as a hidden elixir die shows, the target finds ${5 * n} Gulden' worth.`, `nach so vielen Freizeitaktionen, wie ein verdeckter Elixierwürfel zeigt, findet das Ziel Werte von ${5 * n} Gulden.`) : L('nothing comes of it.', 'es wird nichts daraus.')));
  told('Zukunft vorhersagen', () => L('say the vision first; the GM sets −5 (vague) to +5 (exact)', 'sprich die Vision zuerst aus; die HeXXenmeisterin setzt −5 (vage) bis +5 (konkret) an'),
    (n) => L(`if it comes true as told: ${50 * n} Gulden or another reward.`, `tritt sie so ein: ${50 * n} Gulden oder eine andere Belohnung.`));

  spell('Rauschkampf', {
    when: 'calm', roll: false,
    hint: () => L('a feast with intoxicants: 5 Gulden and a downtime action for each who takes part', 'ein Fest mit Rauschmitteln: 5 Gulden und eine Freizeitaktion je Teilnehmer'),
    run: ({actor, notes}) => notes.push(`${label(actor)} – ${name(`${PREFIX}Rauschkampf`)}: ${L('fight the vision of a mighty leader, told or played. If you win, everyone gains an elixir die of Quintessence and loses one EH and one MH box.', 'kämpft gegen die Vision eines mächtigen Anführers, erzählt oder ausgespielt. Siegt ihr, erhält jeder einen Elixierwürfel Quintessenz und verliert ein Eh- und ein Mh-Kästchen.')}`)
  });

  // --- Exorzismus: a spirit kept quiet for some days
  spell('Exorzismus', {
    when: 'calm',
    hint: () => L('enter the spirit\'s Willenskraft (0 if unknown: an elixir die + 5). Each success beyond its own keeps it quiet for a day', 'trage die Willenskraft des Geistes ein (0, wenn unbekannt: ein Elixierwürfel + 5). Jeder Erfolg über seine eigenen hält es einen Tag ruhig'),
    forms: () => [{key: '', input: {min: 0, max: 20}}],
    async run({actor, value, successes, notes}) {
      const will = num(value) > 0 ? num(value) : (await api.elixirDice(1)) + 5;
      const theirs = (await api.hexxenPool(will)).successes;
      const days = Math.max(0, successes - theirs);
      notes.push(`${label(actor)} – ${name(`${PREFIX}Exorzismus`)}: ${successes} ${L('against', 'gegen')} ${theirs} (${will}) – ${days > 0 ? L(`it rests for ${many(days, 'day', 'days')}.`, `es ruht ${many(days, 'Tag', 'Tage')} lang.`) : L('it does not yield.', 'es weicht nicht.')}`);
    }
  });

  // --- Dämonenpakt: points that buy the best bonus there is
  spell('Dämonenpakt', {
    when: 'calm',
    hint: () => L('only with Quintessence from blood magic. A pact point per success; none can be given back', 'nur mit Quintessenz aus Blutmagie. Ein Paktpunkt pro Erfolg; keiner lässt sich zurückgeben'),
    async run({actor, successes, notes}) {
      if (successes > 0) await E.addEffect(actor, '§Paktpunkte', {value: num(E.effectValue(actor, '§Paktpunkte')) + successes, keep: true});
      notes.push(`${label(actor)} – ${name(`${PREFIX}Dämonenpakt`)}: ${many(num(E.effectValue(actor, '§Paktpunkte')), L('pact point', 'Paktpunkt'), L('pact points', 'Paktpunkte'))}`);
    }
  });
  P('§Paktpunkte', {
    options: ({actor, mode}) => (num(E.effectValue(actor, '§Paktpunkte')) > 0 && ['skill', 'attack', 'parry', 'dodge'].includes(mode)
      ? {id: 'Paktpunkt', label: `${name('Paktpunkte')}: ${L('spend one', 'einen ausgeben')} (${num(E.effectValue(actor, '§Paktpunkte'))})`, cost: {}, max: 1, hint: L('+5; afterwards a HeXXen die: an esprit star costs 3 mind damage for every point you still hold', '+5; danach ein HeXXenwürfel: ein Espritstern kostet 3 Geistschaden für jeden Punkt, den du noch hältst')} : null),
    rollBonus: ({chosen}) => (num(chosen?.Paktpunkt) ? 5 : 0),
    async rolled({actor, ctx, notes}) {
      if (num(ctx?.dialog?.options?.Paktpunkt) < 1) return;
      const left = Math.max(0, num(E.effectValue(actor, '§Paktpunkte')) - 1);
      if (left > 0) await E.addEffect(actor, '§Paktpunkte', {value: left, keep: true});
      else await E.removeEffect(actor, '§Paktpunkte');
      if (left > 0 && (await api.hexxenDie()) === 'esprit') {
        await api.damage(actor, 3 * left, {type: 'mind'});
        notes.push(`${label(actor)} – ${name('Paktpunkte')}: ${L('the pact bites', 'der Pakt beißt zu')} – ${mind(3 * left)}`);
      }
    }
  });

  // --- Glückszauber: spare dice for later
  spell('Glückszauber', {
    when: 'calm',
    hint: () => L('the successes are shared out among you and the targeted hunters: each is a HeXXen die to add to a later test (two at most per test). Ends with the night\'s rest', 'die Erfolge werden auf dich und die markierten Jäger verteilt: jeder ist ein HeXXenwürfel für eine spätere Probe (höchstens zwei pro Probe). Endet mit der Nachtruhe'),
    forms: (actor) => (castToday(actor, 'Glückszauber') ? [] : [{key: ''}]),
    async run({actor, targets, successes, notes}) {
      const got = [];
      for (const [who, n] of dealOut(company(actor, targets), successes)) {
        if (n < 1) continue;
        await E.addEffect(who, '§Glückswürfel', {value: num(E.effectValue(who, '§Glückswürfel')) + n, keep: true});
        got.push(`${label(who)} ${num(E.effectValue(who, '§Glückswürfel'))}`);
      }
      notes.push(`${name(`${PREFIX}Glückszauber`)}: ${got.join(', ') || L('no luck', 'kein Glück')}`);
    }
  });
  P('§Glückswürfel', {
    actions: ({actor}) => ({id: 'luckdie', label: `${L('use lucky dice on your next test (enter 1 or 2)', 'Glückswürfel bei deiner nächsten Probe einsetzen (1 oder 2 eintragen)')} (${num(E.effectValue(actor, '§Glückswürfel'))})`, cost: {}, input: {min: 1, max: Math.min(2, Math.max(1, num(E.effectValue(actor, '§Glückswürfel'))))},
      hint: L('add that many bonus dice in the roll dialog', 'trage so viele Bonuswürfel im Würfeldialog ein')}),
    async act({id, actor, value, notes}) {
      const have = num(E.effectValue(actor, '§Glückswürfel'));
      const n = Math.min(have, 2, Math.max(1, num(value)));
      if (id !== 'luckdie' || n < 1) return;
      if (have - n > 0) await E.addEffect(actor, '§Glückswürfel', {value: have - n, keep: true});
      else await E.removeEffect(actor, '§Glückswürfel');
      notes.push(`${label(actor)}: ${L(`+${n} dice on this test (${have - n} left).`, `+${n} Würfel bei dieser Probe (${have - n} übrig).`)}`);
    }
  });

  // --- Göttermahl: a meal that turns into what each one needs
  spell('Göttermahl', {
    when: 'calm',
    hint: () => L('once a day, with a kitchen or a fire: the successes are shared out evenly among you and the targeted hunters; each turns into a Coup, an Idea or 3 buffer LP (action panel)', 'einmal am Tag, mit Küche oder Kochstelle: die Erfolge werden gleichmäßig auf dich und die markierten Jäger verteilt; jeder wird zu einem Coup, einer Idee oder 3 Puffer-Lep (Aktionsleiste)'),
    forms: (actor) => (castToday(actor, 'Göttermahl') ? [] : [{key: ''}]),
    async run({actor, targets, successes, notes}) {
      const got = [];
      for (const [who, n] of dealOut(company(actor, targets), successes)) {
        if (n < 1) continue;
        await E.addEffect(who, '§Göttermahl', {value: num(E.effectValue(who, '§Göttermahl')) + n, keep: true});
        got.push(`${label(who)} ${n}`);
      }
      notes.push(`${name(`${PREFIX}Göttermahl`)}: ${got.join(', ') || L('the meal is just a meal', 'das Mahl bleibt ein Mahl')}`);
    }
  });
  P('§Göttermahl', {
    actions: ({actor}) => [['coups', `1 ${word('coups')}`], ['ideen', `1 ${word('ideen')}`], ['buffer', `3 ${L('buffer LP', 'Puffer-Lep')}`]].map(([key, text]) => ({id: `meal:${key}`, label: `${text} (${num(E.effectValue(actor, '§Göttermahl'))})`, cost: {}})),
    async act({id, actor, notes}) {
      const key = String(id).match(/^meal:(coups|ideen|buffer)$/)?.[1];
      const left = num(E.effectValue(actor, '§Göttermahl'));
      if (!key || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Göttermahl', {value: left - 1, keep: true});
      else await E.removeEffect(actor, '§Göttermahl');
      notes.push(`${label(actor)}: +${key === 'buffer' ? `${await api.addBuffer(actor, 3)} ${L('buffer LP', 'Puffer-Lep')}` : `${await api.gainResource(actor, key, 1)} ${word(key)}`}`);
    }
  });

  // --- Naturverbindung: the land gives and takes with every test
  spell('Naturverbindung', {
    when: 'calm',
    hint: () => L('while you stay in the area and touch natural ground: a test with 5 successes or more heals 1 LP, a failed one costs 1 LP', 'solange du in der Gegend bleibst und natürlichen Boden berührst: eine Probe mit 5 oder mehr Erfolgen heilt 1 Lep, eine misslungene kostet 1 Lep'),
    async run({actor, successes, notes}) {
      if (successes > 0) await E.addEffect(actor, '§Naturverbindung', {keep: true});
      notes.push(`${label(actor)} – ${name(`${PREFIX}Naturverbindung`)}: ${successes > 0 ? L('the bond holds.', 'die Verbindung steht.') : L('the land stays silent.', 'das Land schweigt.')}`);
    }
  });
  P('§Naturverbindung', {
    actions: () => ({id: 'leave', label: L('you leave the area (or the ground)', 'du verlässt die Gegend (oder den Boden)'), cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'leave') return;
      await E.removeEffect(actor, '§Naturverbindung');
      notes.push(`${label(actor)}: ${L('the bond with the land ends.', 'die Verbindung zum Land endet.')}`);
    },
    async rolled({actor, ctx, notes}) {
      if (!['skill', 'attack', 'defense'].includes(ctx.kind)) return;
      if (num(ctx.successes) >= 5) notes.push(`${label(actor)} – ${name('Naturverbindung')}: +${await api.heal(actor, 1)} ${L('LP', 'Lep')}`);
      else if (num(ctx.successes) < 1) {
        await actor.update({'system.health.value': num(actor.system?.health?.value) - 1});
        notes.push(`${label(actor)} – ${name('Naturverbindung')}: −1 ${L('LP', 'Lep')}`);
      }
    }
  });

  // --- Ritual der Hast: pain now, speed in the next fight
  spell('Ritual der Hast', {
    when: 'calm',
    hint: () => L('you and the targeted hunters each take a blood die of pain damage; in the next fight that matters everyone\'s initiative rises by the successes', 'du und die markierten Jäger erleiden je einen Blutwürfel Schmerzschaden; im nächsten relevanten Kampf steigt die Ini aller um die Erfolge'),
    async run({actor, targets, successes, notes}) {
      const got = [];
      for (const who of company(actor, targets)) {
        const drops = await api.bloodDice(1);
        if (drops > 0) await api.damage(who, drops, {type: 'pain'});
        if (successes > 0) await E.addEffect(who, '§Ritual der Hast', {value: successes, keep: true});
        got.push(`${label(who)} ${pain(drops)}`);
      }
      notes.push(`${name(`${PREFIX}Ritual der Hast`)}: ${got.join(', ')} – Ini +${successes} ${L('in the next fight', 'im nächsten Kampf')}`);
    }
  });
  P('§Ritual der Hast', {
    async combatStart({actor, notes}) {
      const more = num(E.effectValue(actor, '§Ritual der Hast'));
      await E.removeEffect(actor, '§Ritual der Hast');
      const c = game.combat?.combatants.find((x) => x.actor?.uuid === actor.uuid);
      if (more < 1 || !c) return;
      if (Number.isFinite(Number(c.initiative))) await game.combat.setInitiative(c.id, Number(c.initiative) + more);
      notes.push(`${label(actor)} – ${name('Ritual der Hast')}: Ini +${more}`);
    }
  });

  // --- Schutz vor Bösem: Janus dice kept for the moment of need
  spell('Schutz vor Bösem', {
    when: 'calm',
    hint: () => L('you, or the targeted hunter: a Janus die per success, called before a defence roll or a test against an enemy power; until the end of the next fight', 'du oder der markierte Jäger: ein Januswürfel pro Erfolg, angesagt vor einer Abwehrprobe oder einer Probe gegen eine Nsc-Kraft; bis zum Ende des nächsten Kampfes'),
    async run({actor, targets, successes, notes}) {
      const who = patient(actor, targets);
      if (successes > 0) await E.addEffect(who, '§Schutz vor Bösem', {value: Math.max(successes, num(E.effectValue(who, '§Schutz vor Bösem'))), keep: true});
      notes.push(`${label(who)} – ${name(`${PREFIX}Schutz vor Bösem`)}: ${many(num(E.effectValue(who, '§Schutz vor Bösem')), L('Janus die', 'Januswürfel'), L('Janus dice', 'Januswürfel'))}`);
    }
  });
  P('§Schutz vor Bösem', {
    actions: ({actor}) => ({id: 'ward', label: `${L('call Janus dice for your next defence or test against a power (enter how many)', 'Januswürfel für deine nächste Abwehr oder Probe gegen eine Kraft ansagen (Anzahl eintragen)')} (${num(E.effectValue(actor, '§Schutz vor Bösem'))})`, cost: {},
      input: {min: 1, max: Math.min(5, Math.max(1, num(E.effectValue(actor, '§Schutz vor Bösem'))))}, hint: L('add them as Janus dice in the roll dialog', 'trage sie im Würfeldialog als Januswürfel ein')}),
    async act({id, actor, value, notes}) {
      const have = num(E.effectValue(actor, '§Schutz vor Bösem'));
      const n = Math.min(have, 5, Math.max(1, num(value)));
      if (id !== 'ward' || n < 1) return;
      if (have - n > 0) await E.addEffect(actor, '§Schutz vor Bösem', {value: have - n, keep: true});
      else await E.removeEffect(actor, '§Schutz vor Bösem');
      notes.push(`${label(actor)}: ${L(`+${n} Janus dice on this roll (${have - n} left).`, `+${n} Januswürfel bei dieser Probe (${have - n} übrig).`)}`);
    },
    async combatEnd({actor}) {
      await E.removeEffect(actor, '§Schutz vor Bösem');
    }
  });
}
