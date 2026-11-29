/**
 * Von den Wundern der Welt 1 and 2 (first-edition travel books): the professions Forschungsreisender,
 * Handelsreisender and Rōnin, and the enemy powers of the Japan chapter.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Converted by the publisher's rules for the second edition: Erkennen → Recherche, Land und Leute → Praktisches
 * Wissen, Wissensgebiete → Akademisches Wissen, Säbel → Schwerter; lightning, poison and fire damage are pain
 * damage; the "mighty / demanding / lasting" grades of conditions are dropped (Über Sand und Eis keeps its first
 * half only). The first edition's "mounted" column for sabres is one more point of base damage.
 *
 * Simplifications:
 * - The weather powers (Donnerwolke, Toxischer Regen, Feuerlohen) strike at the start of the round instead of in
 *   everyone's own Ini phase; creatures with a matching immunity are spared.
 * - Geistertrommel lasts until the start of the next round.
 * - Branches of a Handelsreisender are numbered, not named; money stays with the table.
 * - What a found artefact does is whispered to the GM; its effect is not automated.
 */
import {DE} from '../const.mjs';
import {environmentTools} from './environments.mjs';

const SWORDS = ['Schwerter', 'Säbel'];
const SLIPPERY = [...SWORDS, 'Fechtwaffen', 'Dolche', 'Dolche & Messer'];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerWunderDerWelt(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, byUuid} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const textOf = (item) => `${item?.trait?.name ?? item?.power?.name ?? ''} ${item?.trait?.text ?? item?.power?.text ?? ''}`;
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const d = async (sides) => (await new Roll(`1d${sides}`).evaluate()).total;
  const whisperGm = (html) => ChatMessage.create({content: html, speaker: {alias: 'HeXXen Automation'}, whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
  const dice = async (ctx, key, count) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = count > 0 ? (await api.hexxenPool(count)).successes : 0;
    return num(ctx.extra[key]);
  };
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const combatantOf = (actor) => game.combat?.combatants.find((c) => c.actor?.uuid === actor?.uuid) ?? null;

  /* ------------------------------------------------------------------ */
  /*  Forschungsreisender and Handelsreisender                            */
  /* ------------------------------------------------------------------ */

  P('Studium der Kulturen', {
    options: ({mode}) => (mode === 'skill' ? {id: 'Studium der Kulturen', label: `${name('Studium der Kulturen')}: ${L('an exotic, ancient or vanished culture (the Alben too)', 'eine exotische, antike oder ausgestorbene Kultur (auch die der Alben)')}`, cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Studium der Kulturen']) ? 3 : 0),
    actions: () => ({id: 'discovery', label: `${name('Studium der Kulturen')}: ${L('a discovery that matters to the adventure', 'eine Entdeckung, die für das Abenteuer von Bedeutung ist')}`, cost: {}, hint: L('+1 Idea, when the GM agrees', '+1 Idee, wenn die HeXXenmeisterin zustimmt')}),
    async act({id, actor, notes}) {
      if (id === 'discovery') notes.push(`${label(actor)}: +${many(await api.gainResource(actor, 'ideen', 1), L('Idea', 'Idee'), L('Ideas', 'Ideen'))}`);
    }
  });

  P('Über Sand und Eis', {
    ini0Damage({dmg}) {
      // one point per level instead of two
      const to = Math.ceil(num(dmg.amount) / 2);
      if (to === num(dmg.amount)) return;
      dmg.notes.push(`${name('Über Sand und Eis')}: ${num(dmg.amount)} → ${to}`);
      dmg.amount = to;
    }
  });

  // --- Fluchtweg: flight markers for the whole group
  const markers = () => num(groupEffect('§Fluchtmarker')?.value);
  const setMarkers = (n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Fluchtmarker'), ...(n > 0 ? [{name: '§Fluchtmarker', value: n}] : [])]);
  P('Fluchtweg', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Fluchtweg', 'combat')
      ? {id: 'scout', label: `${name('Fluchtweg')}: ${L('look for ways out', 'nach Auswegen Ausschau halten')}`, cost: {ap: 1}, roll: ['Recherche', 'Erkennen'], hint: L('once per fight (costs nothing before the fight has begun – give the AP back then): one flight marker per success, for the whole group', 'einmal pro Kampf (kostet nichts, solange der Kampf noch nicht begonnen hat – gib den Ap dann zurück): ein Fluchtmarker pro Erfolg, für die ganze Gruppe')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'scout') return;
      await api.once(actor, 'Fluchtweg', 'combat');
      await setMarkers(markers() + Math.max(0, num(successes)));
      notes.push(`${name('Fluchtweg')}: ${many(markers(), L('flight marker', 'Fluchtmarker'), L('flight markers', 'Fluchtmarker'))}. ${L('Every hunter can use one as a free reaction (action panel; against a ranged attack: the button on its result card).', 'Jeder Jäger kann einen als freie Reaktion nutzen (Aktionsleiste; gegen einen Fernkampfangriff: der Knopf auf dessen Ergebniskarte).')}`);
    }
  });
  P('§Fluchtmarker', {
    actions: ({combat}) => (fight(combat) && markers() > 0 ? [
      {id: 'flee:free', label: `${L('Flight marker', 'Fluchtmarker')} (${markers()}): ${L('break away from every enemy bound to you', 'dich von allen gebundenen Gegnern trennen')}`, cost: {}},
      {id: 'flee:leave', label: `${L('Flight marker', 'Fluchtmarker')}: ${L('withdraw from the fight (only when unbound)', 'dich aus dem Kampf zurückziehen (nur ungebunden)')}`, cost: {}},
      {id: 'flee:limbs', label: `${L('Flight marker', 'Fluchtmarker')}: ${L(`shed all levels of ${influence('impediment')}`, 'alle Lähmungsstufen verlieren')}`, cost: {}}
    ] : null),
    async act({id, actor, notes}) {
      if (!String(id).startsWith('flee:') || markers() < 1) return;
      await setMarkers(markers() - 1);
      const rest = `(${markers()} ${L('left', 'übrig')})`;
      if (id === 'flee:limbs') {
        await A.setInfluence(actor, 'impediment', 0);
        notes.push(`${label(actor)}: ${influence('impediment')} 0 ${rest}`);
      } else if (id === 'flee:free') notes.push(`${label(actor)} ${L('breaks away from every enemy bound to them', 'trennt sich von allen gebundenen Gegnern')} ${rest}`);
      else notes.push(`${label(actor)} ${L('withdraws from the fight', 'zieht sich aus dem Kampf zurück')} ${rest}`);
    },
    reactions: ({summary, attackerActor}) => (isNpc(attackerActor) && summary.hit && summary.ranged === true && !summary.opposed && markers() > 0
      ? {id: 'flee:shot', label: L(`flight marker (${markers()}): this ranged attack at −5`, `Fluchtmarker (${markers()}): dieser Fernkampfangriff mit −5`), cost: {}} : null),
    async react({id, attackerActor, summary, reresolve}) {
      if (id !== 'flee:shot' || markers() < 1) return;
      await setMarkers(markers() - 1);
      const lost = Math.min(num(summary?.attack), isLeader(attackerActor) ? (await api.hexxenPool(5)).successes : 5);
      await reresolve({successesDelta: -lost, spent: ['flee:shot'], note: `${name('Fluchtweg')}: −${many(lost, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`});
    }
  });

  // --- Niederlassung gründen
  const branches = (actor) => [...(effectOf(actor, '§Niederlassungen')?.levels ?? [])];
  const setBranches = async (actor, list) => {
    const kept = list.filter((n) => n > 0);
    if (kept.length) await E.addEffect(actor, '§Niederlassungen', {levels: kept, keep: true});
    else await E.removeEffect(actor, '§Niederlassungen');
  };
  const listing = (actor) => (branches(actor).length ? branches(actor).map((lv, i) => `#${i + 1}: ${L('level', 'Stufe')} ${lv}`).join(', ') : L('no branches', 'keine Niederlassungen'));
  P('Niederlassung gründen', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'found', label: L('found a new branch (100 Gulden, 1 downtime action)', 'eine neue Niederlassung gründen (100 Gulden, 1 Freizeitaktion)'), cost: {}, hint: listing(actor)},
      ...(branches(actor).length ? [
        {id: 'raise', label: L('raise the branch with this number by one level (100 Gulden)', 'die Niederlassung mit dieser Nummer um eine Stufe ausbauen (100 Gulden)'), cost: {}, input: {min: 1, max: branches(actor).length}, hint: L('at most 5; the place limits it (outpost 1, village 2, small town 3, city 4, port or fair town 5)', 'höchstens 5; der Ort begrenzt sie (Außenposten 1, Dorf 2, Kleinstadt 3, Großstadt 4, Hafen- oder Messestadt 5)')},
        {id: 'profit', label: L('upkeep is due: collect the profit of all branches', 'Unterhalt ist fällig: den Profit aller Niederlassungen einstreichen'), cost: {}}
      ] : [])
    ]),
    async act({id, actor, value, notes}) {
      const list = branches(actor);
      if (id === 'found') {
        list.push(1);
        await setBranches(actor, list);
        notes.push(`${label(actor)}: ${L('a new branch', 'eine neue Niederlassung')} – ${listing(actor)}. ${L('Pay 100 Gulden.', 'Bezahle 100 Gulden.')}`);
      } else if (id === 'raise') {
        const i = num(value) - 1;
        if (list[i] === undefined || list[i] >= 5) return;
        list[i] += 1;
        await setBranches(actor, list);
        notes.push(`${label(actor)}: ${listing(actor)}. ${L('Pay 100 Gulden.', 'Bezahle 100 Gulden.')}`);
      } else if (id === 'profit') {
        let total = 0;
        const lines = [];
        for (let i = 0; i < list.length; i++) {
          const rolled = await api.bloodDice(1);
          if (rolled < 1) {
            list[i] -= 1;
            lines.push(`#${i + 1}: ${L('blank – no profit, the branch drops to level', 'leere Seite – kein Profit, die Niederlassung sinkt auf Stufe')} ${list[i]}`);
          } else {
            total += rolled * list[i] * 10;
            lines.push(`#${i + 1}: ${rolled} × ${list[i] * 10}`);
          }
        }
        await setBranches(actor, list);
        notes.push(`${label(actor)} – ${lines.join('; ')}. ${L('Profit', 'Profit')}: ${total} ${L('Gulden', 'Gulden')}.`);
      }
    }
  });

  // --- Kuriositätensammler
  const KIND = [
    ['a musical instrument', 'ein Musikinstrument'], ['a tool', 'ein Werkzeug'], ['a book or scroll', 'ein Buch oder eine Schriftrolle'], ['a feather or feather ornament', 'eine Feder oder Federschmuck'],
    ['a gem or gem jewellery', 'ein Edelstein oder Edelsteinschmuck'], ['a scent or incense', 'ein Duftmittel oder Räucherwerk'], ['metal jewellery', 'Metallschmuck'], ['a mask', 'eine Maske'],
    ['a vessel or urn', 'ein Gefäß oder eine Urne'], ['a human bone', 'ein menschlicher Knochen'], ['an animal bone', 'ein tierischer Knochen'], ['the bone of something unnatural', 'ein widernatürlicher Knochen'],
    ['a figure or sculpture', 'eine Figur oder Skulptur'], ['a ceremonial weapon', 'eine zeremonielle Waffe'], ['a piece of clothing', 'ein Kleidungsstück'], ['a piece of armour', 'ein Rüstungsstück'],
    ['a drink or drug', 'ein Getränk oder eine Droge'], ['a picture', 'ein Bild'], ['an animal mummy or shrunken head', 'eine Tiermumie oder ein Schrumpfkopf'], ['a toy', 'ein Spielzeug']
  ];
  const BOON = [
    ['Blessing: a Blessing after every night\'s rest', 'Segen: nach jeder Nachtruhe 1 Segnung'], ['Luck: once a day one whole test or one special die again', 'Glück: einmal pro Tag eine ganze Probe oder einen Sonderwürfel wiederholen'],
    ['Vitality: one more MH box while worn', 'Vitalität: getragen 1 MH-Kästchen zusätzlich'], ['Deftness: +2 Coups while worn', 'Geschick: getragen +2 Coups'],
    ['Inspiration: +2 Ideas while worn', 'Eingebung: getragen +2 Ideen'], ['Nobility: 2 Corruption less while worn (they return when it is taken off)', 'Edelmut: getragen 2 Verderbnis weniger (sie kehren beim Ablegen zurück)']
  ];
  const BANE = [
    ['Curse of the Changed Nature: after 3 downtime actions the motivation changes', 'Fluch der Wesensänderung: nach 3 Freizeitaktionen ändert sich die Motivation'],
    ['Curse of Corruption: falls to evil already at Corruption equal to WIL', 'Fluch der Verderbnis: verfällt dem Bösen schon bei Verderbnis in Höhe von Wil'],
    ['Curse of Greed: needs hunter level × 50 Gulden at hand or −1 on all tests', 'Fluch der Habgier: braucht Jägerstufe × 50 Gulden im Vorrat, sonst −1 auf alle Proben'],
    ['Curse of Deception: it is a plain curiosity after all – no boon', 'Fluch der Täuschung: es ist doch nur eine gewöhnliche Kuriosität – keine Zauberwirkung'],
    ['Curse of Haunting: a spirit in it haunts its owner', 'Fluch der Heimsuchung: ein Geist darin sucht den Besitzer heim'],
    ['Curse of Wasting: 1 LP lost for good with every sickness and every critical wound', 'Fluch des Siechtums: bei jeder Krankheit und jeder kritischen Verletzung dauerhaft 1 Lep weniger']
  ];
  P('Kuriositätensammler', {
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'search', label: L('look for a curiosity (1 downtime action)', 'eine Kuriosität suchen (1 Freizeitaktion)'), cost: {}, roll: ['Praktisches Wissen', 'Land und Leute'], mod: -5,
      hint: L('the −5 is built in; add the level of your branch here in the roll dialog', 'die −5 sind eingerechnet; die Stufe deiner Niederlassung an diesem Ort trägst du im Würfeldialog ein')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'search') return;
      const n = num(successes);
      if (n < 1) {
        notes.push(`${label(actor)} ${L('finds nothing worth the name.', 'findet nichts, was den Namen verdient.')}`);
        return;
      }
      const kind = KIND[(await d(20)) - 1];
      notes.push(`${label(actor)} ${L('finds', 'findet')}: ${L(kind[0], kind[1])}, ${L('worth', 'Wert')} ${n * 10} ${L('Gulden as loot', 'Gulden als Beutegut')}${n >= 5 ? L(' – and there is magic in it.', ' – und es wohnt Magie darin.') : '.'}`);
      if (n < 5) return;
      // the GM rolls its nature hidden
      const cursed = !(await api.janusBonus(1));
      const boon = BOON[(await d(6)) - 1];
      const bane = cursed ? BANE[(await d(6)) - 1] : null;
      await whisperGm(`<b>${name('Kuriositätensammler')}</b> – ${foundry.utils.escapeHTML(label(actor))}: <br>${L('Boon', 'Zauberwirkung')} – ${foundry.utils.escapeHTML(L(boon[0], boon[1]))}<br>${bane ? `${L('Curse', 'Fluch')} – ${foundry.utils.escapeHTML(L(bane[0], bane[1]).replace(/^(Curse of|Fluch de[rs]) /, ''))}` : L('No curse.', 'Kein Fluch.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Rōnin                                                               */
  /* ------------------------------------------------------------------ */

  P('Wandernder Schwertkämpfer', {
    rollBonus: ({mode, skillName, skill}) => (mode === 'parry' && SWORDS.includes(skillName) ? Math.max(0, -num(skill?.parryMod)) : 0),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !SWORDS.includes(ctx.name)) return;
      opts.bonusDamage = num(opts.bonusDamage) + 1;
      notes.push(`${name('Wandernder Schwertkämpfer')}: +1 ${L('base damage', 'Grundschaden')}`);
    }
  });

  P('Ein Schnitt', {
    async ini0({actor, notes}) {
      const combatant = combatantOf(actor);
      const now = Number(combatant?.initiative);
      if (!combatant || combatant.initiative === null || combatant.initiative === undefined || !Number.isFinite(now) || now >= 20) return;
      const to = Math.min(20, Math.round((now + 2) * 100) / 100);
      await game.combat.setInitiative(combatant.id, to);
      notes.push(`${label(actor)} – ${name('Ein Schnitt')}: Ini ${Math.trunc(to)}`);
    },
    async postDamage({side, ctx, actor, result, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !SWORDS.includes(ctx.name) || !isNpc(targetActor) || num(result.target?.lepLost) < 1 || result.target?.defeated) return;
      const mine = combatantOf(actor)?.initiative;
      const theirs = combatantOf(targetActor)?.initiative;
      if (mine === null || mine === undefined || theirs === null || theirs === undefined || Number(theirs) >= Number(mine) || !first('schnitt')) return;
      notes.push(`${name('Ein Schnitt')}: ${label(targetActor)} – ${influence('outerDamage')} ${await api.addInfluence(targetActor, 'outerDamage', 1)}`);
    }
  });

  P('Ehrlose Reputation', {
    options: ({mode, skillName}) => (mode === 'skill' && ['Redekunst', 'Muskelspiel'].includes(skillName)
      ? {id: 'Ehrlose Reputation', label: `${name('Ehrlose Reputation')}: ${L('intimidating someone', 'jemanden einschüchtern')}`, cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Ehrlose Reputation']) ? 3 : 0),
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'rumour', label: `${name('Ehrlose Reputation')}: ${L('a relevant piece of information from a mass questioning', 'eine relevante Information aus einer Massenbefragung')}`, cost: {}, hint: L('+1 Coup, up to 3 above your maximum', '+1 Coup, bis zu 3 über deinem Maximum')}),
    async act({id, actor, notes}) {
      if (id !== 'rumour') return;
      const max = num(actor.maxCoupsTotal) || 5;
      const now = num(actor.system?.resources?.coups);
      if (now >= max + 3) {
        notes.push(`${label(actor)}: ${L('already 3 Coups above the maximum.', 'bereits 3 Coups über dem Maximum.')}`);
        return;
      }
      notes.push(`${label(actor)}: +${many(await api.gainResource(actor, 'coups', 1, {overMax: true}), 'Coup', 'Coups')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy powers of the Japan chapter                                   */
  /* ------------------------------------------------------------------ */

  /** a weather the creature calls: it hurts everyone at the start of the round and changes at Ini 0 */
  const weather = (powers, effectName, immune, {en, german}) => {
    const state = () => groupEffect(effectName);
    const over = () => (groupEffect('§Wetter verzogen')?.list ?? []).includes(effectName);
    const spared = (npc) => A.npcProfile(npc).traits.some((tr) => /^(immunität|immunity)/i.test(tr.name) && immune.test(`${tr.name} ${tr.text}`));
    async function finish(gone) {
      await E.updateCombatEffects((list) => {
        const rest = list.filter((e) => e.name !== effectName && e.name !== '§Wetter verzogen');
        const done = [...new Set([...(list.find((e) => e.name === '§Wetter verzogen')?.list ?? []), ...(gone ? [effectName] : [])])];
        return [...rest, ...(done.length ? [{name: '§Wetter verzogen', list: done}] : [])];
      });
    }
    for (const powerName of powers) {
      P(powerName, {
        uses: () => (state() || over()
          ? {id: 'none', label: state() ? L(`already there (level ${num(state().value)})`, `ist bereits da (Stufe ${num(state().value)})`) : L('it has passed and cannot be called again', 'ist vergangen und lässt sich nicht erneut rufen'), cost: {}, max: 1}
          : {id: 'call', label: L(en, german), cost: {hex: 3}, max: 1}),
        async react({id, actor, notes}) {
          if (id !== 'call') return;
          if (state() || over()) {
            await api.gainHex(actor, 3);
            return;
          }
          await E.addCombatEffect({name: effectName, value: 1, by: actor.uuid});
          notes.push(`${name(powerName)}: ${L('level 1. At the start of every round each fighter takes 1 pain damage per level. At every Ini 0 a HeXXen die: esprit star – it passes for good; raven – one level more.', 'Stufe 1. Zu Beginn jeder Runde erleidet jeder Kampfteilnehmer 1 Schmerzschaden pro Stufe. In jeder Ini 0 ein HeXXenwürfel: Espritstern – es vergeht endgültig; Rabe – eine Stufe mehr.')}`);
        }
      });
    }
    P(effectName, {
      async roundStart({actor, notes}) {
        const lv = num(state()?.value);
        if (lv < 1) return;
        await api.damage(actor, lv, {type: 'pain'});
        notes.push(`${name(effectName)}: ${label(actor)} ${pain(lv)}`);
        if (!leadHunter(actor)) return;
        for (const npc of api.combatants().npcs.filter((n) => alive(n) && !spared(n))) {
          await api.damage(npc, lv, {type: 'pain'});
          notes.push(`${name(effectName)}: ${label(npc)} ${pain(lv)}`);
        }
      },
      async ini0({actor, notes}) {
        const weatherNow = state();
        if (!leadHunter(actor) || !weatherNow) return;
        const caller = await byUuid(weatherNow.by);
        if (!caller || !alive(caller)) {
          await finish(false);
          notes.push(`${name(effectName)}: ${L('ends with the one who called it.', 'endet mit dem, der es rief.')}`);
          return;
        }
        const face = await api.hexxenDie();
        if (face === 'esprit') {
          await finish(true);
          notes.push(`${name(effectName)}: ${L('esprit star – it passes and cannot be called again.', 'Espritstern – es vergeht und lässt sich nicht erneut rufen.')}`);
        } else if (face === 'raven') {
          await E.updateCombatEffects((list) => list.map((e) => (e.name === effectName ? {...e, value: num(e.value) + 1} : e)));
          notes.push(`${name(effectName)}: ${L('raven – level', 'Rabe – Stufe')} ${num(weatherNow.value) + 1}`);
        } else notes.push(`${name(effectName)}: ${L('blank – no change (level', 'leere Seite – keine Veränderung (Stufe')} ${num(weatherNow.value)})`);
      }
    });
  };
  weather(['Donnerwolke beschwören', 'Gewitterwolke beschwören'], '§Donnerwolke', /blitz|lightning/i, {en: 'call the thundercloud', german: 'die Donnerwolke rufen'});
  weather(['Toxischer Regen'], '§Toxischer Regen', /gift|poison|innerer\s+schaden|inner damage/i, {en: 'call the toxic rain', german: 'den toxischen Regen rufen'});
  weather(['Feuerlohen', 'Fuchsfeuer'], '§Feuerlohen', /feuer|fire|äu(ß|ss)erer\s+schaden|outer damage/i, {en: 'set the place ablaze', german: 'den Ort in Flammen setzen'});

  // --- Geistertrommel: three effects, one Hex each
  const drummed = () => groupEffect('§Geistertrommel');
  P('Geistertrommel', {
    uses: () => [
      {id: 'stand', label: L('1: mobs that drop to 0 LP stay at 1 (once each)', '1: Bandengegner, die auf 0 Lep fallen, bleiben bei 1 (je einmal)'), cost: {hex: 1}, max: 9},
      {id: 'mend', label: L('2: the drummer heals a blood die per mob', '2: der Trommler heilt einen Blutwürfel pro Bandengegner'), cost: {hex: 1}, max: 9},
      {id: 'din', label: L('3: every hunter at −1 on all tests', '3: jeder Jäger mit −1 auf alle Proben'), cost: {hex: 1}, max: 9}
    ],
    async react({id, actor, notes}) {
      const mobs = api.combatants().npcs.filter((n) => isMob(n) && alive(n));
      if (id === 'stand') {
        for (const mob of mobs) await E.addEffect(mob, '§Trommelschutz', {});
        notes.push(`${name('Geistertrommel')}: ${L('every mob in play stays at 1 LP the first time it would fall, until the next round begins. It does not help against powers that defeat mobs without damage.', 'jeder Bandengegner im Spiel bleibt beim ersten Mal, wenn er fallen würde, bei 1 Lep, bis die nächste Runde beginnt. Gegen Kräfte, die Bandengegner ohne Schaden besiegen, hilft es nicht.')}`);
      } else if (id === 'mend') {
        const rolled = Math.min(jz() * 3, await api.bloodDice(mobs.length));
        notes.push(`${name('Geistertrommel')}: ${label(actor)} +${await api.heal(actor, rolled)} ${L('LP', 'Lep')} (${many(mobs.length, L('blood die', 'Blutwürfel'), L('blood dice', 'Blutwürfel'))}, ${L('at most', 'höchstens')} ${jz() * 3})`);
      } else if (id === 'din') {
        await E.addCombatEffect({name: '§Geistertrommel'});
        notes.push(`${name('Geistertrommel')}: ${L('every hunter has −1 on all tests until the next round begins. It cannot be reduced.', 'jeder Jäger hat −1 auf alle Proben, bis die nächste Runde beginnt. Abbauen lässt sich das nicht.')}`);
      }
    }
  });
  P('§Geistertrommel', {
    rollBonus: () => (drummed() ? -1 : 0),
    async roundStart({actor}) {
      if (leadHunter(actor) && drummed()) await E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Geistertrommel'));
    }
  });
  P('§Trommelschutz', {
    async beforeDefeat({actor, byDamage, direct, prevent}) {
      if (!byDamage || direct || effectOf(actor, '§Trommelschutz')?.spent) return;
      await E.addEffect(actor, '§Trommelschutz', {spent: true});
      prevent(`${name('Geistertrommel')}: ${label(actor)} ${L('stays at 1 LP – the next time it falls.', 'bleibt bei 1 Lep – beim nächsten Mal fällt er.')}`, {leave: 1});
    },
    async roundStart({actor}) {
      await E.removeEffect(actor, '§Trommelschutz');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits of the Japan chapter                                   */
  /* ------------------------------------------------------------------ */

  P('Glitschige Haut', {
    preDamage({side, ctx, target, item, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !ctx.attackerIsHunter || !SLIPPERY.includes(ctx.name)) return;
      const n = Math.abs(num(textOf(item).match(/SR\s*[−–-]?\s*(\d+)/i)?.[1])) || 2;
      target.reduction = num(target.reduction) + n;
      notes.push(`${name('Glitschige Haut')}: −${n} ${L('damage (blades slide off)', 'Schaden (Klingen gleiten ab)')}`);
    }
  });

  P('Meister der Magie', {
    async postDamage({side, actor, result, notes, first}) {
      if (side !== 'attacker' || num(result.attackSuccesses) < 5 || !first('Meister der Magie')) return;
      notes.push(`${name('Meister der Magie')}: +1 Hex (${await api.gainHex(actor, 1)})`);
    }
  });

  P('Meisterschaft', {
    async preDamage({side, ctx, actor, attack, item, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack') return;
      const m = textOf(item).match(/\+\s*(\d+)\s+auf\s+(.+?)\)?\s*$/i);
      if (!m || base(ctx.name) !== base(m[2])) return;
      const more = isLeader(actor) ? await dice(ctx, 'meisterschaft', num(m[1])) : num(m[1]);
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Meisterschaft')}: +${num(m[1])}${isLeader(actor) ? ` ${L('dice', 'Würfel')}` : ''}, +${many(more, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`);
    }
  });
}
