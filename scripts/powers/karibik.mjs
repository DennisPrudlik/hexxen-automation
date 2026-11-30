/**
 * Jäger der Karibik (a first-edition book, converted to the second edition): the role Voodoo-Mystiker with its Loa
 * and spells, the professions Kopfjäger, Gouverneur, Hexendoktor, Voodoo-Priester, Karibischer Pirat and Libertador,
 * the Inquisitor der Neuen Welt, and the book's gear (voodoo medicine, Omiero-Kräutersäckchen, Sparks-Rum, Mastzier).
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * Conversion to the second edition (official rules): Mystik → Mystisches Wissen, Schiffsnavigation → Seefahrt,
 * Erkennen → Recherche, Land und Leute → Praktisches Wissen, Wissensgebiete → Akademisches Wissen, Schleuder →
 * Wurfwaffen; fire damage becomes pain damage. A roll with the old skill name still counts. Comparative tests
 * against an enemy's attribute (Voodoo-Puppe) take the leader's level off the successes, as second-edition powers do.
 *
 * How the pack keeps things:
 * - A possession is the effect "§Loa" on the hunter (which Loa, how much Quintessence it has brought). It stays
 *   between fights. After it ends, "§Loa-Ruhe" blocks a new call until the next fight begins or the hunter rests.
 * - While possessed, nothing that costs Quintessence is offered.
 * - Kopf-Punkte are the effect "§Kopf-Punkte"; shrunken heads, medicines and Zombiegift are items with a quantity.
 * - Which enemies are half-dead or undead is read from their type line, name and trait names.
 *
 * Simplifications:
 * - "Relevant" tests: every successful test of the Loa's skill brings Quintessence; the table keeps an eye on it.
 * - A hunter's reduction tests and tests to make consumables are ticked in the roll dialog (Jean Petro, Ogoun).
 * - Tod zu Leben heals the other hunter with the fewest life points.
 * - Mob friends, money, initiative changes and bonds are named on the card and kept by the table.
 * - The sea appendix repeats Mare Monstrum; Enterspezialist is the power of that pack.
 */
const MODULE = 'hexxen-automation';
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Säbel', 'Lanzen'];
const MYSTIK = ['Mystisches Wissen', 'Mystik'];
const HELM = ['Seefahrt', 'Schiffsnavigation'];
const LORE = ['Praktisches Wissen', 'Land und Leute'];
const BACK = ['coups', 'ideen', 'segnungen', 'ambition', 'rage'];
const QUINT_POWERS = ['Gefäß für die Loa', 'Gefäss für die Loa', 'Rada-Nachon', 'Ghede-Nachon', 'Petro-Nachon', 'Christianisiertes Voodoo', '§Quintessenz'];
const MEDICINES = ['Regenerationstrank', 'Tiefschlafsaft', 'Trancebeutel', 'Loa-Blut', 'Pulver des Erwachens', 'Friedhofsgift', 'Kugelfischgift',
  'Muschelpulver', 'Pulver der Trägheit', 'Gift der Todesstarre'];
const DOLL = {
  head: {en: 'head', de: 'Kopf'}, heart: {en: 'heart', de: 'Herz'}, hand1: {en: 'first hand', de: 'erste Hand'},
  hand2: {en: 'second hand', de: 'zweite Hand'}, belly: {en: 'abdomen', de: 'Unterleib'}
};
/** the Loa of the table, with the faces of the d20 that call them */
const LOA = [
  {key: 'agwe', name: 'Agwe', faces: [1], en: '+2 on Seefahrt; 1 Quintessence per successful test', de: '+2 auf Seefahrt; 1 Quintessenz pro gelungener Probe'},
  {key: 'ayida', name: 'Ayida', faces: [2], en: '+2 on Redekunst; 1 Quintessence per successful test', de: '+2 auf Redekunst; 1 Quintessenz pro gelungener Probe'},
  {key: 'ayizan', name: 'Ayizan', faces: [3], en: '+2 on dodging and parrying; 1 Quintessence per successful defence', de: '+2 auf Ausweichen und Parieren; 1 Quintessenz pro gelungener Abwehr'},
  {key: 'azacca', name: 'Azacca', faces: [4, 5], en: '+2 on Muskelspiel; 1 Quintessence per successful test', de: '+2 auf Muskelspiel; 1 Quintessenz pro gelungener Probe'},
  {key: 'samedi', name: 'Baron Samedi', faces: [6, 7], en: '+2 on attacks against the undead and half-dead; 1 Quintessence per attack that harms one', de: '+2 auf Angriffe gegen Untote und Halbtote; 1 Quintessenz pro Angriff, der einem schadet'},
  {key: 'bosou', name: 'Bosou Koblamin', faces: [8], en: '+4 buffer LP now or when the next fight starts; 1 Quintessence when an attack costs you buffer LP', de: '+4 Puffer-Lep sofort oder zu Beginn des nächsten Kampfes; 1 Quintessenz, wenn dich ein Angriff Puffer-Lep kostet'},
  {key: 'damballah', name: 'Damballah', faces: [9, 10], en: 'once a day repeat a test; 1 Quintessence whenever you focus a test', de: 'einmal pro Tag eine Probe wiederholen; 1 Quintessenz, wenn du eine Probe fokussierst'},
  {key: 'filomez', name: 'Filomez', faces: [11], en: '+2 on Geistesstärke; 1 Quintessence per successful test', de: '+2 auf Geistesstärke; 1 Quintessenz pro gelungener Probe'},
  {key: 'petro', name: 'Jean Petro', faces: [12, 13], en: '+2 on reduction tests (tick it in the roll dialog); 1 Quintessence per successful one', de: '+2 auf Reduzierungsproben (im Würfeldialog ankreuzen); 1 Quintessenz pro gelungener'},
  {key: 'loco', name: 'Loco', faces: [14], en: '+2 on Erste Hilfe; 1 Quintessence per successful test', de: '+2 auf Erste Hilfe; 1 Quintessenz pro gelungener Probe'},
  {key: 'brigitte', name: 'Maman Brigitte', faces: [15], en: '+1 on attacks against unnatural beings; 1 Quintessence per attack that harms one', de: '+1 auf Angriffe gegen Widernatürliche; 1 Quintessenz pro Angriff, der einem schadet'},
  {key: 'marasa', name: 'Marasa', faces: [16], en: '+1 more on insidious attacks; 1 Quintessence per successful insidious attack roll', de: 'zusätzlich +1 bei heimtückischen Attacken; 1 Quintessenz pro gelungener heimtückischer Angriffsprobe'},
  {key: 'marinette', name: 'Marinette', faces: [17], en: '+1 on all attack rolls; an elixir die of Quintessence when a fight ends', de: '+1 auf alle Angriffsproben; Elixierwürfel Quintessenz am Ende eines Kampfes'},
  {key: 'ogoun', name: 'Ogoun', faces: [18], en: '+2 on tests to make consumables (tick it in the roll dialog); 1 Quintessence whenever you use a consumable', de: '+2 auf Proben zur Herstellung von Verbrauchsgütern (im Würfeldialog ankreuzen); 1 Quintessenz, wenn du ein Verbrauchsgut verwendest'},
  {key: 'legba', name: 'Papa Legba', faces: [19, 20], en: 'once a day a sense of where to go; 5 Quintessence when you find a hiding place or secret spot that matters', de: 'einmal pro Tag ein Gefühl, wohin du dich begeben solltest; 5 Quintessenz, wenn du ein bedeutsames Versteck oder einen geheimen Ort findest'}
];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const res = (actor, key) => num(actor?.system?.resources?.[key]);
const ap = (actor) => num(actor?.system?.encounter?.ap?.remaining);
const lep = (actor) => num(actor?.system?.health?.value);
const buffer = (actor) => num(actor?.system?.power?.value);
const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);

export function registerKaribik(api) {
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
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const successesText = (n) => `${num(n)} ${L('successes', 'Erfolge')}`;
  const enemy = (targets) => (targets ?? []).find(alive);
  const otherHunter = (actor, targets) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
  const traits = (actor) => (isNpc(actor) ? A.npcProfile(actor).traits : []);
  const ethereal = (actor) => traits(actor).some((tr) => tr.type === 'ethereal');
  const kindText = (actor) => `${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${traits(actor).map((tr) => tr.name).join(' ')}`;
  const halfDead = (actor) => isNpc(actor) && /halbtot|half-?dead|zombi/i.test(kindText(actor));
  const undead = (actor) => isNpc(actor) && /untot|undead|wiedergänger|skelett|vampir|ghul/i.test(kindText(actor));
  const lifeless = (actor) => halfDead(actor) || undead(actor) || ethereal(actor) || /konstrukt|construct|mechani|automat/i.test(kindText(actor));
  const ghostly = (actor) => ethereal(actor) || halfDead(actor);
  const groupEffect = (effectName) => E.combatEffects().find((e) => e.name === effectName) ?? null;
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const setEffect = (actor, effectName, data) => {
    const {name: _dropped, ...rest} = data;
    return E.addEffect(actor, effectName, rest);
  };
  const rating = (actor, ...skills) => {
    for (const skill of skills) {
      const item = [...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skill);
      if (item) return num(item.system?.value);
    }
    return 0;
  };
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
  /** pain damage that nothing shrugs off */
  async function sureDamage(foe, amount, source) {
    if (amount < 1) return;
    if (A.readTarget(foe).painImmune) await api.damage(foe, amount, {type: 'normal', ignoreArmor: true, source});
    else await api.damage(foe, amount, {type: 'pain', source});
  }
  /** defeat targeted mobs while the levels last; returns their labels */
  async function clearMobs(mobs, budget, source, actor) {
    const down = [];
    for (const mob of mobs) {
      if (level(mob) > budget) continue;
      budget -= level(mob);
      if (await api.defeatMob(mob, {source, attackerActor: actor})) down.push(`${label(mob)} (${level(mob)})`);
    }
    return {down, unused: budget};
  }

  /* ------------------------------------------------------------------ */
  /*  Possession by a Loa                                                 */
  /* ------------------------------------------------------------------ */

  const loaEffect = (actor) => effectOf(actor, '§Loa');
  const loaOf = (actor) => LOA.find((l) => l.key === loaEffect(actor)?.value) ?? null;
  const possessed = (actor) => !!loaEffect(actor);
  /** Quintessence the hunter may spend: none while a Loa rides them */
  const q = (actor) => (possessed(actor) ? 0 : res(actor, 'quintessenz'));
  const benefit = (loa) => L(loa.en, loa.de);
  /** the Loa a hunter serves: "Diener eines Loa (Ogoun)" */
  const served = (actor) => {
    const names = [...(actor?.items ?? [])].filter((i) => /^Diener eines Loa/i.test(i.name ?? '')).map((i) => i.name.toLowerCase());
    return LOA.filter((l) => names.some((n) => l.name.toLowerCase().split(' ').some((word) => n.replace(/^diener eines loa/, '').includes(word))));
  };

  async function possess(actor, loa, notes, {ritual = false} = {}) {
    await E.removeEffect(actor, '§Loa-Wahl');
    await E.removeEffect(actor, '§Orakel bereit');
    const data = {value: loa.key, keep: true, gained: 0, ritual};
    if (loa.key === 'bosou') {
      if (game.combat?.started) {
        const got = await api.addBuffer(actor, 4);
        notes.push(`${label(actor)}: +${got} ${L('buffer LP', 'Puffer-Lep')}`);
      } else data.pending = true;
    }
    await E.addEffect(actor, '§Loa', data);
    notes.push(`${label(actor)} ${L('is ridden by', 'wird bestiegen von')} ${loa.name}: ${benefit(loa)}.`);
    if (left(actor, 'Trancebeutel') > 0) notes.push(L('A Trancebeutel may be lit now (action panel).', 'Jetzt darf ein Trancebeutel entzündet werden (Aktionsleiste).'));
  }

  async function endPossession(actor, notes) {
    const loa = loaOf(actor);
    if (!loa) return;
    const gained = num(loaEffect(actor)?.gained);
    await E.removeEffect(actor, '§Loa');
    await E.addEffect(actor, '§Loa-Ruhe', {keep: true});
    notes.push(`${label(actor)}: ${loa.name} ${L('leaves', 'zieht sich zurück')} (${resource('quintessenz')} +${gained}). ${L('No new Loa until the next fight begins or you rest.', 'Kein neuer Loa, bis der nächste Kampf beginnt oder du ruhst.')}`);
    if (api.hasPower(actor, 'Loa-Orakel')) {
      await E.addEffect(actor, '§Orakel bereit', {keep: true});
      notes.push(L('Loa-Orakel may be lit now for 1 Quintessence.', 'Das Loa-Orakel kann jetzt für 1 Quintessenz aktiviert werden.'));
    }
  }

  /** Quintessence the Loa brings; a possession from a Voodoo-Ritual ends at three */
  async function loaGain(actor, n, notes) {
    const state = loaEffect(actor);
    const loa = loaOf(actor);
    if (!state || !loa || n < 1) return;
    const gained = await api.gainResource(actor, 'quintessenz', n);
    const total = num(state.gained) + gained;
    await setEffect(actor, '§Loa', {...state, gained: total});
    if (gained > 0) notes.push(`${label(actor)} – ${loa.name}: +${gained} ${resource('quintessenz')}`);
    if (state.ritual && total >= 3) await endPossession(actor, notes);
  }

  const randomLoa = async () => {
    const face = (await new Roll('1d20').evaluate()).total;
    return {face, loa: LOA.find((l) => l.faces.includes(face)) ?? LOA[0]};
  };

  const vessel = {
    actions: ({actor, combat}) => {
      if (possessed(actor)) return null;
      const cost = inFight(combat, {ap: 3});
      if (E.hasEffect(actor, '§Loa-Wahl')) return LOA.map((l) => ({id: `loa-${l.key}`, label: l.name, cost: {}, hint: benefit(l)}));
      if (E.hasEffect(actor, '§Loa-Ruhe')) {
        return fight(combat) ? null : {id: 'rested', label: L('rested: a Loa may be called again', 'geruht: ein Loa darf wieder gerufen werden'), cost: {}};
      }
      return [
        {id: 'call', label: L('call a Loa', 'einen Loa anlocken'), cost, hint: L('a Janus die: on the symbol you choose the Loa, on a blank face a d20 decides', 'Januswürfel: beim Symbol wählst du den Loa, bei einer leeren Seite entscheidet der W20')},
        ...served(actor).map((l) => ({id: `loa-${l.key}`, label: `${l.name} (${name('Diener eines Loa')})`, cost, hint: benefit(l)}))
      ];
    },
    async act({id, actor, notes}) {
      if (possessed(actor)) return;
      if (id === 'rested') {
        await E.removeEffect(actor, '§Loa-Ruhe');
        notes.push(L('A Loa may be called again.', 'Ein Loa darf wieder gerufen werden.'));
      } else if (id === 'call') {
        if (E.hasEffect(actor, '§Loa-Ruhe')) return;
        if (await api.janusBonus(1)) {
          await E.addEffect(actor, '§Loa-Wahl', {keep: true});
          notes.push(L('Janus symbol: choose your Loa in the action panel.', 'Janussymbol: Wähle deinen Loa in der Aktionsleiste.'));
        } else {
          const {face, loa} = await randomLoa();
          notes.push(`${L('Blank face – d20', 'Leere Seite – W20')}: ${face}`);
          await possess(actor, loa, notes);
        }
      } else if (String(id).startsWith('loa-')) {
        const loa = LOA.find((l) => `loa-${l.key}` === id);
        const chosen = E.hasEffect(actor, '§Loa-Wahl');
        if (!loa || (!chosen && (E.hasEffect(actor, '§Loa-Ruhe') || !served(actor).includes(loa)))) return;
        await possess(actor, loa, notes);
      }
    }
  };
  P('Gefäß für die Loa', vessel);
  P('Gefäss für die Loa', vessel);

  // a new fight has begun: the Loa may be called again
  P('§Loa-Ruhe', {
    async combatStart({actor}) {
      await E.removeEffect(actor, '§Loa-Ruhe');
    }
  });

  const harmed = (result) => !!result?.hit && num(result.total) > 0;
  P('§Loa', {
    rollBonus({actor, mode, skillName, target, insidious, chosen}) {
      const attack = mode === 'attack';
      switch (loaOf(actor)?.key) {
        case 'agwe': return mode === 'skill' && HELM.includes(skillName) ? 2 : 0;
        case 'ayida': return mode === 'skill' && skillName === 'Redekunst' ? 2 : 0;
        case 'ayizan': return mode === 'parry' || mode === 'dodge' ? 2 : 0;
        case 'azacca': return mode === 'skill' && skillName === 'Muskelspiel' ? 2 : 0;
        case 'samedi': return attack && target && (undead(target) || halfDead(target)) ? 2 : 0;
        case 'filomez': return mode === 'skill' && skillName === 'Geistesstärke' ? 2 : 0;
        case 'petro': return mode === 'skill' && num(chosen?.['§Loa']) ? 2 : 0;
        case 'loco': return mode === 'skill' && skillName === 'Erste Hilfe' ? 2 : 0;
        case 'brigitte': return attack && target?.system?.isUnnatural ? 1 : 0;
        case 'marasa': return attack && insidious ? 1 : 0;
        case 'marinette': return attack ? 1 : 0;
        case 'ogoun': return mode === 'skill' && num(chosen?.['§Loa']) ? 2 : 0;
        default: return 0;
      }
    },
    options({actor, mode}) {
      if (mode !== 'skill') return null;
      const key = loaOf(actor)?.key;
      if (key === 'petro') return {id: '§Loa', label: L('Reduction test (Jean Petro)', 'Reduzierungsprobe (Jean Petro)'), cost: {}, max: 1, hint: '+2'};
      if (key === 'ogoun') return {id: '§Loa', label: L('Making consumables (Ogoun)', 'Herstellung von Verbrauchsgütern (Ogoun)'), cost: {}, max: 1, hint: '+2'};
      return null;
    },
    async rolled({actor, ctx, notes}) {
      const ok = num(ctx.successes) > 0;
      const skill = (...names) => ctx.kind === 'skill' && names.includes(ctx.name) && ok;
      let gain = false;
      switch (loaOf(actor)?.key) {
        case 'agwe': gain = skill(...HELM); break;
        case 'ayida': gain = skill('Redekunst'); break;
        case 'azacca': gain = skill('Muskelspiel'); break;
        case 'filomez': gain = skill('Geistesstärke'); break;
        case 'loco': gain = skill('Erste Hilfe'); break;
        case 'damballah': gain = !!ctx.dialog?.focused; break;
        case 'petro': gain = ctx.kind === 'skill' && picked(ctx, '§Loa') > 0 && ok; break;
        case 'marasa': gain = ctx.kind === 'attack' && !!ctx.dialog?.insidious && ok; break;
        default: break;
      }
      if (gain) await loaGain(actor, 1, notes);
    },
    async postDamage({side, actor, ctx, result, opts, targetActor, notes, first}) {
      const key = loaOf(actor)?.key;
      let gain = false;
      if (side === 'attacker' && ctx.kind === 'attack' && harmed(result)) {
        gain = (key === 'samedi' && (undead(targetActor) || halfDead(targetActor))) || (key === 'brigitte' && !!targetActor?.system?.isUnnatural);
      } else if (side === 'target' && ctx.kind === 'attack') {
        gain = (key === 'ayizan' && !!opts?.defenseName && !result?.hit) || (key === 'bosou' && num(result?.target?.bufferLost) > 0);
      }
      if (gain && first(`loa-${actor.uuid}`)) await loaGain(actor, 1, notes);
    },
    async combatStart({actor, notes}) {
      const state = loaEffect(actor);
      if (!state?.pending) return;
      const got = await api.addBuffer(actor, 4);
      await setEffect(actor, '§Loa', {...state, pending: false});
      notes.push(`${label(actor)} – Bosou Koblamin: +${got} ${L('buffer LP', 'Puffer-Lep')}`);
    },
    async combatEnd({actor, notes}) {
      if (loaOf(actor)?.key === 'marinette') await loaGain(actor, await api.elixirDice(1), notes);
    },
    async consumed({actor, notes}) {
      if (loaOf(actor)?.key === 'ogoun') await loaGain(actor, 1, notes);
    },
    actions: ({actor, combat}) => {
      const loa = loaOf(actor);
      const state = loaEffect(actor);
      if (!loa) return null;
      const out = [{id: 'end', label: `${L('end the possession', 'Besessenheit beenden')} (${loa.name})`, cost: inFight(combat, {ap: 3}), hint: benefit(loa)}];
      if (loa.key === 'damballah' && !state.dayUsed) out.push({id: 'day', label: L('repeat a test (once a day)', 'eine Probe wiederholen (einmal pro Tag)'), cost: {}});
      if (loa.key === 'legba' && !state.dayUsed) out.push({id: 'day', label: L('a sense of where to go (once a day)', 'ein Gefühl, wohin du dich begeben solltest (einmal pro Tag)'), cost: {}});
      if (loa.key === 'legba') out.push({id: 'found', label: L('found a hiding place or secret spot: 5 Quintessence', 'ein Versteck oder einen geheimen Ort gefunden: 5 Quintessenz'), cost: {}});
      if (left(actor, 'Trancebeutel') > 0 && !state.trance) out.push({id: 'trance', label: name('Trancebeutel'), cost: {}, hint: L('a blood die of Quintessence, once when the Loa mounts you', 'Blutwürfel Quintessenz, einmal wenn der Loa dich besteigt')});
      return out;
    },
    async act({id, actor, notes}) {
      const loa = loaOf(actor);
      const state = loaEffect(actor);
      if (!loa) return;
      if (id === 'end') await endPossession(actor, notes);
      else if (id === 'day') {
        await setEffect(actor, '§Loa', {...state, dayUsed: true});
        notes.push(loa.key === 'damballah' ? L('Repeat the whole test.', 'Wiederhole die Probe vollständig.') : L('The GM tells you where the spirits would have you go.', 'Der HeXXenmeister sagt dir, wohin dich die Geister ziehen.'));
      } else if (id === 'found') await loaGain(actor, 5, notes);
      else if (id === 'trance') {
        if (state.trance || !(await api.consume(actor, 'Trancebeutel'))) return;
        await setEffect(actor, '§Loa', {...loaEffect(actor), trance: true});
        await loaGain(actor, await api.bloodDice(1), notes);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Quintessence                                                        */
  /* ------------------------------------------------------------------ */

  // anyone who holds Quintessence may stake it on a resource point just spent
  for (const power of QUINT_POWERS) {
    P(power, {
      actions: ({actor}) => {
        if (QUINT_POWERS.find((p) => api.hasPower(actor, p)) !== power || q(actor) < 1) return null;
        const out = BACK.map((key) => ({id: `back-${key}`, label: `${resource('quintessenz')} → ${resource(key)}`, costPer: {quintessenz: 1}, input: {min: 1, max: Math.min(5, q(actor))},
          hint: L('for each point of it you just spent: a HeXXen die – the raven brings the point back, the esprit star costs 1 mind damage', 'für jeden eben ausgegebenen Punkt: ein HeXXenwürfel – der Rabe bringt den Punkt zurück, der Espritstern kostet 1 Geistschaden')}));
        if (api.hasPower(actor, 'Christianisiertes Voodoo') && res(actor, 'segnungen') < 1) {
          out.push({id: 'bless', label: `${name('Christianisiertes Voodoo')}: ${L('1 Quintessence as 1 Blessing', '1 Quintessenz als 1 Segnung')}`, cost: {quintessenz: 1}});
        }
        return out;
      },
      async act({id, actor, value, notes}) {
        if (id === 'bless') {
          notes.push(`${label(actor)}: +${await api.gainResource(actor, 'segnungen', 1)} ${resource('segnungen')}`);
          return;
        }
        if (!String(id).startsWith('back-')) return;
        const key = String(id).slice(5);
        let back = 0;
        let stars = 0;
        for (let i = 0; i < num(value); i++) {
          const face = await api.hexxenDie();
          if (face === 'raven') back++;
          else if (face === 'esprit') stars++;
        }
        if (back > 0) await api.gainResource(actor, key, back, {overMax: true});
        if (stars > 0) await api.damage(actor, stars, {type: 'mind'});
        notes.push(`${num(value)} ${L('HeXXen dice', 'HeXXenwürfel')}: ${resource(key)} +${back}${stars ? `, ${stars} ${L('mind damage', 'Geistschaden')}` : ''}`);
      }
    });
  }

  P('Voodoo-Kleidung', {rollBonus: ({mode, skillName}) => (mode === 'skill' && MYSTIK.includes(skillName) ? 2 : 0)});

  P('Loa-Orakel', {
    actions: ({actor}) => {
      if (E.hasEffect(actor, '§Loa-Orakel')) return {id: 'use', label: L('roll any dice of the test again', 'beliebige Würfel der Probe neu würfeln'), cost: {}, hint: L('once, right after any test', 'einmalig, direkt nach einer beliebigen Probe')};
      return E.hasEffect(actor, '§Orakel bereit') && q(actor) > 0 ? {id: 'light', label: L('light the oracle', 'Orakel aktivieren'), cost: {quintessenz: 1}} : null;
    },
    async act({id, actor, notes}) {
      if (id === 'light') {
        await E.removeEffect(actor, '§Orakel bereit');
        await E.addEffect(actor, '§Loa-Orakel', {keep: true});
        notes.push(L('The oracle waits: once, after any test, you may roll any of its dice again.', 'Das Orakel wartet: Einmalig darfst du nach einer beliebigen Probe beliebig viele Würfel neu würfeln.'));
      } else if (id === 'use') {
        await E.removeEffect(actor, '§Loa-Orakel');
        notes.push(L('Roll any dice of the test again (HeXXen, Janus and special dice). The oracle has spoken.', 'Würfle beliebig viele Würfel der Probe neu (HeXXen-, Janus- und Spezialwürfel). Das Orakel hat gesprochen.'));
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Voodoo spells                                                       */
  /* ------------------------------------------------------------------ */

  const spellCost = (combat) => inFight(combat, {ap: 3, quintessenz: 1});

  P('Angriff der Geister', {
    actions: ({actor, combat}) => (fight(combat) && q(actor) > 0
      ? {cost: {ap: 3, quintessenz: 1}, roll: MYSTIK, needs: 'npc', hint: L('2 pain damage per success and 3 per esprit star; every star costs you a blood die of mind damage', '2 Schmerzschaden pro Erfolg und 3 pro Espritstern; jeder Stern kostet dich einen Blutwürfel Geistschaden')} : null),
    async act({actor, targets, successes, esprit, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      const amount = 2 * num(successes) + 3 * num(esprit);
      if (amount > 0) await api.damage(foe, amount, {type: 'pain', source: actor});
      notes.push(`${successesText(successes)}, ${num(esprit)} ${L('esprit stars', 'Espritsterne')}: ${label(foe)} – ${pain(amount)}`);
      if (num(esprit) > 0) {
        const mind = await api.bloodDice(num(esprit));
        if (mind > 0) await api.damage(actor, mind, {type: 'mind'});
        notes.push(`${label(actor)}: ${mind} ${L('mind damage', 'Geistschaden')}`);
      }
    }
  });

  P('Ätherwaffe', {
    options: ({actor, mode}) => (mode === 'attack' && q(actor) > 0 && ap(actor) > 0
      ? {id: 'Ätherwaffe', label: 'Ätherwaffe', cost: {quintessenz: 1, ap: 1}, max: 1, hint: L('the attack ignores range, surroundings, cover and powers like Ätherischer Körper; no consumables, other powers or weapon specials with it', 'der Angriff ignoriert Reichweite, Umgebung, Deckung und Kräfte wie Ätherischer Körper; nicht mit Verbrauchsgütern, anderen Kräften oder Waffenbesonderheiten kombinierbar')} : null),
    preDamage({side, ctx, target, notes}) {
      if (side !== 'attacker' || !picked(ctx, 'Ätherwaffe')) return;
      target.reduction = 0;
      notes.push(`${name('Ätherwaffe')}: ${L('the target\'s protection against weapons does not count', 'der Schutz des Ziels gegen Waffen zählt nicht')}`);
    }
  });

  P('Beschwörung der Ahnen', {
    actions: ({actor, combat}) => (fight(combat) && q(actor) > 0 && !api.isUsed(actor, 'Beschwörung der Ahnen', 'combat')
      ? {cost: {ap: 3, quintessenz: 1}, roll: MYSTIK, hint: L('once per fight; the GM sets the modifier (battlefield +5, graveyard +3, village −3, town −5): one level-1 mob friend per success', 'einmal pro Kampf; der HeXXenmeister legt den Modifikator fest (Schlachtfeld +5, Friedhof +3, Dorf −3, Stadt −5): ein Bandenfreund der Stufe 1 pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      await api.once(actor, 'Beschwörung der Ahnen', 'combat');
      await api.gear.friends?.add(actor, {source: 'Beschwörung der Ahnen', name: 'Beschwörung der Ahnen', level: 1, count: num(successes), until: 'fight'});
      notes.push(`${label(actor)}: ${num(successes)} ${L('ancestor spirits fight for you as mob friends of level 1. Before the next summoning they are owed offerings worth an elixir die × 5 Gulden.', 'Ahnengeister kämpfen als Bandenfreunde der Stufe 1 für dich. Vor der nächsten Beschwörung stehen ihnen Opfergaben im Wert von Elixierwürfel × 5 Gulden zu.')}`);
    }
  });

  P('Geistersicht', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && ['Recherche', 'Erkennen', 'Aufmerksamkeit'].includes(skillName) ? 2 : 0),
    actions: ({actor, combat}) => (!fight(combat) && q(actor) > 0
      ? {cost: {quintessenz: 1}, roll: MYSTIK, hint: L('attune to a place: one detail from the spirit world per success', 'auf einen Ort einstimmen: ein Detail aus der Geisterwelt pro Erfolg')} : null),
    act({successes, notes}) {
      notes.push(`${num(successes)} ${L('details from the world of the spirits about this place.', 'ortsbezogene Details aus der Welt der Geister.')}`);
    }
  });

  P('Grabesruhe', {
    actions: ({actor, combat}) => (!fight(combat) && q(actor) > 0
      ? {cost: {quintessenz: 1, fza: 1}, roll: MYSTIK, needs: 'hunter', hint: L('you, the patient and a helper spend a leisure action each: per success 3 LP or one lasting state level less; successes beyond that give 2 resources each', 'du, der Patient und ein Helfer wenden je eine Fza auf: pro Erfolg 3 Lep oder eine dauerhafte Zustandsstufe weniger; überzählige Erfolge geben je 2 Ressourcen')} : null),
    async act({actor, targets, successes, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      const healed = await api.heal(who, 3 * num(successes));
      const spare = Math.max(0, num(successes) - Math.ceil(healed / 3));
      await api.boxes.all(who);
      notes.push(`${label(who)}: +${healed} ${L('LP; the time in the grave counts as a regeneration phase: every EH and MH box is free again.', 'Lep; die Zeit im Grab zählt als Regenerationsphase: alle Eh- und Mh-Kästchen sind wieder frei.')}`);
      if (spare > 0) notes.push(`${spare} ${L('successes are left: each removes one lasting state level, or gives 2 resources of the patient\'s choice (not Quintessence).', 'Erfolge sind übrig: jeder baut eine dauerhafte Zustandsstufe ab oder gibt 2 Ressourcen nach Wahl des Patienten (keine Quintessenz).')}`);
    }
  });

  P('Heilende Narben', {
    actions: ({actor, combat}) => (q(actor) > 0 ? [
      {id: 'other', label: L('the targeted hunter', 'der markierte Jäger'), cost: spellCost(combat), roll: MYSTIK, needs: 'hunter', hint: L('only below 0 LP: 2 LP per success; uses an MH box', 'nur bei Lep unter 0: 2 Lep pro Erfolg; verbraucht ein Mh-Kästchen')},
      ...(lep(actor) < 0 ? [{id: 'self', label: L('yourself', 'du selbst'), cost: spellCost(combat), roll: MYSTIK, hint: L('2 LP per success; uses an MH box', '2 Lep pro Erfolg; verbraucht ein Mh-Kästchen')}] : [])
    ] : null),
    async act({id, actor, targets, successes, notes}) {
      const who = id === 'self' ? actor : otherHunter(actor, targets);
      if (!who) return;
      if (lep(who) >= 0) {
        notes.push(`${label(who)}: ${L('not below 0 LP – no effect.', 'nicht unter 0 Lep – keine Wirkung.')}`);
        return 'refund';
      }
      const why = api.boxes.magicBlocked(who);
      if (why) {
        notes.push(why);
        return 'refund';
      }
      notes.push(`${label(who)}: +${await api.heal(who, 2 * num(successes))} ${L('LP', 'Lep')} ${await api.boxes.note(who)}`);
    }
  });

  P('Herzfeuer entzünden', {
    actions: ({actor, combat}) => (fight(combat) && q(actor) > 0
      ? {cost: {ap: 3, quintessenz: 1}, roll: MYSTIK, needs: 'npc', hint: L('a living enemy with a heart, once per fight each: pain damage equal to the successes and an elixir die of inner damage that is twice as hard to shed', 'ein lebender Gegner mit Herz, jeder nur einmal pro Kampf: Schmerzschaden in Höhe der Erfolge und Elixierwürfel innere Schadensstufen, die doppelt so schwer abzubauen sind')} : null),
    async act({actor, targets, successes, notes}) {
      const foe = enemy(targets);
      if (!foe) return;
      const refuse = lifeless(foe) ? L('has no living heart', 'hat kein lebendes Herz') : (E.hasEffect(foe, '§Herzfeuer-Opfer') ? L('has already burned in this fight', 'hat in diesem Kampf bereits gebrannt') : null);
      if (refuse) {
        await api.changeResource(actor, 'quintessenz', 1);
        await actor.update({'system.encounter.ap.remaining': ap(actor) + 3});
        notes.push(`${label(foe)} ${refuse}: ${L('no effect, Quintessence and AP are back.', 'keine Wirkung, Quintessenz und Ap sind zurück.')}`);
        return;
      }
      if (num(successes) < 1) {
        notes.push(L('No success.', 'Kein Erfolg.'));
        return;
      }
      await E.addEffect(foe, '§Herzfeuer-Opfer', {});
      await api.damage(foe, num(successes), {type: 'pain', source: actor});
      const rolled = await api.elixirDice(1);
      const to = await api.addInfluence(foe, 'innerDamage', rolled);
      if (to > 0) await E.addEffect(foe, '§Herzfeuer', {});
      notes.push(`${label(foe)}: ${pain(num(successes))}, ${L('elixir die', 'Elixierwürfel')} ${rolled} – ${influence('innerDamage')} ${to}${to > 0 ? L(' (two symbols per level to shed it)', ' (zwei Symbole pro Stufe zum Abbauen)') : ''}`);
    }
  });

  P('Kreislauf des Lebens', {
    actions: ({actor, combat}) => (q(actor) > 0 ? [
      {id: 'give', label: L('you suffer, the targeted hunter heals', 'du leidest, der markierte Jäger heilt'), cost: spellCost(combat), roll: MYSTIK, needs: 'hunter', input: {min: 1, max: 3},
        hint: L('enter the factor (1–3): mind damage of successes × factor, the other heals what was suffered; uses an MH box', 'Faktor eingeben (1–3): Geistschaden in Höhe Erfolge × Faktor, der andere heilt den erlittenen Schaden; verbraucht ein Mh-Kästchen')},
      {id: 'take', label: L('the targeted hunter suffers, you heal', 'der markierte Jäger leidet, du heilst'), cost: spellCost(combat), roll: MYSTIK, needs: 'hunter', input: {min: 1, max: 3},
        hint: L('only with a willing hunter; enter the factor (1–3)', 'nur mit einem willigen Jäger; Faktor eingeben (1–3)')}
    ] : null),
    async act({id, actor, value, targets, successes, notes}) {
      const other = otherHunter(actor, targets);
      if (!other) return;
      const donor = id === 'take' ? other : actor;
      const patient = id === 'take' ? actor : other;
      if (!api.boxes.has(patient, 'mh')) {
        notes.push(`${label(patient)}: ${L('no MH box left – magical healing finds no hold.', 'kein Mh-Kästchen mehr frei – magische Heilung greift nicht.')}`);
        return 'refund';
      }
      const before = lep(donor) + buffer(donor);
      const amount = num(successes) * Math.max(1, Math.min(3, num(value)));
      if (amount > 0) await api.damage(donor, amount, {type: 'mind'});
      const suffered = Math.max(0, before - (lep(donor) + buffer(donor)));
      if (lep(patient) <= -11 && (suffered < 10 || !(await api.once(actor, 'Kreislauf des Lebens', 'combat')))) {
        notes.push(`${label(donor)}: ${suffered} ${L('mind damage', 'Geistschaden')}. ${label(patient)} ${L('has dropped out: that takes 10 LP at once, and works only once per fight.', 'ist ausgeschieden: Dafür braucht es 10 Lep auf einmal, und es gelingt nur einmal pro Kampf.')}`);
        return;
      }
      const healed = await api.heal(patient, suffered);
      notes.push(`${label(donor)}: ${suffered} ${L('mind damage', 'Geistschaden')} → ${label(patient)}: +${healed} ${L('LP', 'Lep')}. ${healed > 0 ? await api.boxes.pay(patient, 'mh') : ''}`);
    }
  });

  P('Rache der Halbtoten', {
    actions: ({actor, combat}) => (fight(combat) && q(actor) > 0
      ? {cost: {ap: 3, quintessenz: 1}, roll: MYSTIK, needs: 'mob', hint: L('half-dead mobs change sides, one level per success, until the fight ends; undead mobs fall instead, levels for half the successes (rounded up)', 'halbtote Bandengegner wechseln die Seite, eine Stufe pro Erfolg, bis zum Ende des Kampfes; untote Bandengegner fallen stattdessen, Stufen in Höhe der halben Erfolge (aufgerundet)')} : null),
    async act({actor, targets, successes, notes}) {
      const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m));
      const half = mobs.filter(halfDead);
      const dead = mobs.filter((m) => undead(m) && !halfDead(m));
      if (half.length) {
        const {down, unused} = await clearMobs(half, num(successes), 'Rache der Halbtoten', actor);
        await api.gear.friends?.add(actor, {source: 'Rache der Halbtoten', name: 'Rache der Halbtoten', level: 1, count: num(successes) - unused, until: 'fight'});
        notes.push(`${L('They remember who they were and fight for you as mob friends of their level until the fight ends', 'Sie erinnern sich, wer sie waren, und kämpfen bis zum Ende des Kampfes als Bandenfreunde ihrer Stufe für dich')}: ${down.join(', ') || '–'}${unused > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${unused})` : ''}`);
      } else if (dead.length) {
        const {down, unused} = await clearMobs(dead, Math.ceil(num(successes) / 2), 'Rache der Halbtoten', actor);
        notes.push(`${L('Laid to rest', 'Zur Ruhe gebettet')}: ${down.join(', ') || '–'}${unused > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${unused})` : ''}`);
      } else notes.push(L('None of the targeted mobs is half-dead or undead.', 'Keiner der markierten Bandengegner ist halbtot oder untot.'));
    }
  });

  P('Reinigung der Seele', {
    actions: ({actor, combat}) => (!fight(combat) && q(actor) > 0
      ? {cost: {quintessenz: 1, fza: 1}, roll: MYSTIK, needs: 'hunter', hint: L('a leisure action for both of you; penalty of 1 per point of Corruption, the patient\'s and your own (at most −5): one success takes 1 Corruption from the patient for good – and 2 of their maximum LP', 'je eine Fza für euch beide; Malus von 1 pro Verderbnis des Patienten und deiner eigenen (höchstens −5): ein Erfolg nimmt dem Patienten dauerhaft 1 Verderbnis – und 2 seiner maximalen Lep')} : null),
    async act({actor, targets, successes, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      const has = num(who.system?.vitiation?.value);
      if (num(successes) < 1 || has < 1) {
        notes.push(num(successes) < 1 ? L('The spirits hold on: no effect.', 'Die Geister halten fest: keine Wirkung.') : `${label(who)} ${L('carries no Corruption.', 'trägt keine Verderbnis.')}`);
        return;
      }
      await who.update({'system.vitiation.value': has - 1});
      notes.push(`${label(who)}: ${L('Corruption', 'Verderbnis')} ${has} → ${has - 1}. ${L('Lower their maximum LP by 2 on the sheet – for good.', 'Senke seine maximalen Lep auf dem Bogen um 2 – dauerhaft.')}`);
    }
  });

  P('Schutz vor den dunklen Mächten', {
    options: ({actor, mode}) => (mode === 'skill' && q(actor) > 0 && rating(actor, ...MYSTIK) > 0
      ? {id: 'Schutz vor den dunklen Mächten', label: 'Schutz vor den dunklen Mächten', cost: {quintessenz: 1}, max: 1, hint: L(`comparative test against the power of an unnatural enemy: +${rating(actor, ...MYSTIK)}`, `vergleichende Probe gegen die Kraft eines widernatürlichen Gegners: +${rating(actor, ...MYSTIK)}`)} : null),
    rollBonus: ({actor, mode, chosen}) => (mode === 'skill' && num(chosen?.['Schutz vor den dunklen Mächten']) ? rating(actor, ...MYSTIK) : 0)
  });

  P('Seelengespräch', {
    actions: ({actor, combat}) => (!fight(combat) && q(actor) > 0
      ? {cost: {quintessenz: 1}, roll: MYSTIK, hint: L('a trapped or buried soul answers one question per success; if the GM has nothing to tell, the Quintessence comes back', 'eine gefangene oder verschüttete Seele beantwortet eine Frage pro Erfolg; weiß der HeXXenmeister nichts zu sagen, gibt es die Quintessenz zurück')} : null),
    act({successes, notes}) {
      notes.push(`${num(successes)} ${L('questions to the soul.', 'Fragen an die Seele.')}`);
    }
  });

  P('Tod zu Leben', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      if (E.hasEffect(actor, '§Tod zu Leben')) return {id: 'end', label: L('end the spell', 'Zauber beenden'), cost: {}};
      return q(actor) > 0 ? {cost: {ap: 3, quintessenz: 1}, hint: L('until the fight ends: whenever a mob falls, the other hunter with the fewest LP regains 1', 'bis zum Ende des Kampfes: Immer wenn ein Bandengegner fällt, erhält der andere Jäger mit den wenigsten Lep 1 zurück')} : null;
    },
    async act({id, actor, notes}) {
      if (id === 'end') {
        await E.removeEffect(actor, '§Tod zu Leben');
        notes.push(L('The spell has ended.', 'Der Zauber ist beendet.'));
        return;
      }
      await E.addEffect(actor, '§Tod zu Leben', {healed: {}});
      notes.push(L('Every mob that falls now heals a companion.', 'Jeder Bandengegner, der jetzt fällt, heilt einen Gefährten.'));
    }
  });
  P('§Tod zu Leben', {
    async enemyFallen({actor, targetActor, notes}) {
      if (!isMob(targetActor) || !game.combat?.started) return;
      const others = api.combatants().hunters.filter((h) => h.uuid !== actor.uuid && lep(h) > -11);
      const who = others.sort((a, b) => lep(a) - lep(b))[0];
      if (!who) return;
      const got = await api.heal(who, 1);
      if (got < 1) return;
      const state = effectOf(actor, '§Tod zu Leben') ?? {};
      const mine = state.healed?.[who.uuid]?.round === game.combat.round ? num(state.healed[who.uuid].n) + 1 : 1;
      await setEffect(actor, '§Tod zu Leben', {...state, healed: {...(state.healed ?? {}), [who.uuid]: {round: game.combat.round, n: mine}}});
      notes.push(`${name('Tod zu Leben')}: ${label(who)} +1 ${L('LP', 'Lep')}${mine === 3 ? ` – ${L('more than 2 this round', 'mehr als 2 in dieser Runde')}: ${await api.boxes.pay(who, 'mh')}` : ''}`);
    }
  });

  const unseen = {
    actions: ({actor, combat}) => (q(actor) > 0 && !E.hasEffect(actor, '§Unsichtbar für die Toten') && !(fight(combat) && api.isUsed(actor, 'Unsichtbar für die Toten', 'combat'))
      ? {cost: spellCost(combat), roll: MYSTIK, hint: L('one round per success (ten minutes outside a fight): spirits and the half-dead cannot attack you and let go of you; it ends when you act against one; once per fight', 'eine Runde pro Erfolg (außerhalb des Kampfes zehn Minuten): Geistwesen und Halbtote können dich nicht angreifen und lösen sich von dir; endet, sobald du gegen einen vorgehst; einmal pro Kampf')} : null),
    async act({actor, successes, notes, combat}) {
      if (!fight(combat)) {
        notes.push(`${label(actor)}: ${num(successes) * 10} ${L('minutes unseen by spirits and the half-dead.', 'Minuten unsichtbar für Geistwesen und Halbtote.')}`);
        return;
      }
      await api.once(actor, 'Unsichtbar für die Toten', 'combat');
      if (num(successes) < 1) {
        notes.push(L('No success.', 'Kein Erfolg.'));
        return;
      }
      await E.addEffect(actor, '§Unsichtbar für die Toten', {value: num(successes)});
      notes.push(`${label(actor)}: ${num(successes)} ${L('rounds unseen by spirits and the half-dead; any of them bound to you let go.', 'Runden unsichtbar für Geistwesen und Halbtote; an dich gebundene lösen sich.')}`);
    }
  };
  P('Unsichtbar für die Toten', unseen);
  P('Unsichtbar für Geister', unseen);
  P('§Unsichtbar für die Toten', {
    preDamage({side, attack, attackerActor, notes}) {
      if (side !== 'target' || !ghostly(attackerActor)) return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Unsichtbar für die Toten')}: ${L('it cannot see the hunter – the attack fails', 'es sieht den Jäger nicht – der Angriff geht ins Leere')}`);
    },
    async postDamage({side, actor, targetActor, notes, first}) {
      if (side !== 'attacker' || !ghostly(targetActor) || !first('unseen-ends')) return;
      await E.removeEffect(actor, '§Unsichtbar für die Toten');
      notes.push(`${name('Unsichtbar für die Toten')}: ${L('ends with this attack', 'endet mit diesem Angriff')}`);
    },
    async roundStart({actor}) {
      const state = effectOf(actor, '§Unsichtbar für die Toten');
      if (!state) return;
      if (num(state.value) <= 1) await E.removeEffect(actor, '§Unsichtbar für die Toten');
      else await setEffect(actor, '§Unsichtbar für die Toten', {...state, value: num(state.value) - 1});
    }
  });

  P('Veve des Schutzbanns', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      if (!E.hasEffect(actor, '§Veve')) return {id: 'draw', label: L('draw the veve', 'Veve zeichnen'), cost: {ap: 3}};
      return q(actor) > 0 ? {id: 'ban', label: L('ban arriving mobs', 'eintreffende Bandengegner verbannen'), cost: {quintessenz: 1}, roll: MYSTIK, needs: 'mob',
        hint: L('unnatural or half-dead mobs that enter or are summoned: mob levels equal to your successes are set aside; at Ini 0 a Janus die decides for each', 'widernatürliche oder halbtote Bandengegner, die eintreffen oder beschworen werden: Bandenstufen in Höhe deiner Erfolge werden beiseitegestellt; in Ini 0 entscheidet für jeden ein Januswürfel')} : null;
    },
    async act({id, actor, targets, successes, notes}) {
      if (id === 'draw') {
        await E.addEffect(actor, '§Veve', {});
        notes.push(L('The veve is drawn and holds until the fight ends.', 'Das Veve ist gezeichnet und hält bis zum Ende des Kampfes.'));
        return;
      }
      let budget = num(successes);
      const banned = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m) && (m.system?.isUnnatural || halfDead(m)) && !E.hasEffect(m, '§Verbannt'))) {
        if (level(mob) > budget) continue;
        budget -= level(mob);
        await E.addEffect(mob, '§Verbannt', {});
        banned.push(label(mob));
      }
      notes.push(`${L('Banned and set aside', 'Verbannt und beiseitegestellt')}: ${banned.join(', ') || '–'}`);
    }
  });
  P('§Verbannt', {
    preDamage({side, attack, notes}) {
      if (side !== 'attacker') return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(L('Banned by the veve: it is not on the battlefield.', 'Vom Veve verbannt: Er ist nicht auf dem Kampfplatz.'));
    },
    async ini0({actor, notes}) {
      if (await api.janusBonus(1)) {
        await E.removeEffect(actor, '§Verbannt');
        notes.push(`${label(actor)} ${L('breaks through the veve and enters the fight.', 'überwindet das Veve und betritt den Kampfplatz.')}`);
      } else {
        await api.defeatMob(actor, {source: 'Veve des Schutzbanns'});
        notes.push(`${label(actor)} ${L('is turned away by the veve for good.', 'wird vom Veve endgültig abgewiesen.')}`);
      }
    }
  });

  // --- Voodoo-Puppe: five needles, all for the enemy the first one named
  const doll = (actor) => effectOf(actor, '§Voodoo-Puppe');
  P('Voodoo-Puppe', {
    actions: ({actor, combat}) => {
      const state = doll(actor);
      if (!state) return fight(combat) ? null : {id: 'make', label: L('make a doll', 'eine Puppe herstellen'), cost: {fza: 1}, hint: L('one leisure action', 'eine Fza')};
      if (q(actor) < 1) return null;
      return Object.entries(DOLL).filter(([part]) => !(state.used ?? []).includes(part)).map(([part, text]) => ({
        id: part, label: `${L('needle', 'Nadel')}: ${L(text.en, text.de)}`, cost: inFight(combat, {ap: 1, quintessenz: 1}), roll: MYSTIK, ...(state.target ? {} : {needs: 'npc'}),
        hint: part === 'head' ? L('penalty levels equal to your successes', 'Malusstufen in Höhe deiner Erfolge')
          : (part === 'belly' ? L('with a success the target cannot move in its next turn', 'bei einem Erfolg kann sich das Ziel in seinem nächsten Zug nicht bewegen') : L('3 pain damage per success', '3 Schmerzschaden pro Erfolg'))
      }));
    },
    async act({id, actor, targets, successes, notes}) {
      if (id === 'make') {
        if (!doll(actor)) await E.addEffect(actor, '§Voodoo-Puppe', {keep: true, used: [], target: null});
        notes.push(L('A new doll is ready. Its first needle names the victim.', 'Eine neue Puppe ist bereit. Ihre erste Nadel legt das Opfer fest.'));
        return;
      }
      const state = doll(actor);
      if (!state || !DOLL[id] || (state.used ?? []).includes(id)) return;
      let foe = null;
      if (state.target) {
        const doc = await fromUuid(state.target);
        foe = doc?.actor ?? doc ?? null;
      } else foe = enemy(targets);
      if (!foe || !alive(foe)) {
        await api.changeResource(actor, 'quintessenz', 1);
        if (state.target) await E.removeEffect(actor, '§Voodoo-Puppe');
        notes.push(state.target ? L('The victim is gone: the doll crumbles to dust, the Quintessence is back.', 'Das Opfer ist fort: Die Puppe zerfällt zu Staub, die Quintessenz ist zurück.') : L('Target an enemy first; the Quintessence is back.', 'Erst einen Gegner als Ziel markieren; die Quintessenz ist zurück.'));
        return;
      }
      const net = Math.max(0, num(successes) - (isLeader(foe) ? level(foe) : 0));
      const part = L(DOLL[id].en, DOLL[id].de);
      if (id === 'head') {
        const to = net > 0 ? await api.addInfluence(foe, 'penaltyLevel', net) : num(A.influenceLevels(foe).penaltyLevel);
        notes.push(`${part} – ${label(foe)}: ${influence('penaltyLevel')} ${to}`);
      } else if (id === 'belly') {
        notes.push(`${part} – ${label(foe)} ${net > 0 ? L('cannot move in its next turn (it may still attack hunters bound to it, and shoot).', 'kann sich in seinem nächsten Zug nicht bewegen (gebundene Jäger angreifen und schießen kann es weiterhin).') : L('shakes it off.', 'schüttelt es ab.')}`);
      } else {
        if (net > 0) await api.damage(foe, 3 * net, {type: 'pain', source: actor});
        notes.push(`${part} – ${label(foe)}: ${pain(3 * net)}`);
      }
      const used = [...(state.used ?? []), id];
      if (used.length >= Object.keys(DOLL).length || !alive(foe)) {
        await E.removeEffect(actor, '§Voodoo-Puppe');
        notes.push(L('The doll crumbles to dust.', 'Die Puppe zerfällt zu Staub.'));
      } else await setEffect(actor, '§Voodoo-Puppe', {...state, used, target: foe.uuid});
    }
  });

  P('Voodoo-Ritual', {
    actions: ({combat}) => (!fight(combat)
      ? {cost: {fza: 1}, hint: L('a leisure action for everyone who joins (target them): each is ridden by a random Loa until it has brought 3 Quintessence; the first time costs 1 Corruption', 'eine Fza für alle Teilnehmer (als Ziel markieren): Jeder wird von einem zufälligen Loa bestiegen, bis dieser 3 Quintessenz gebracht hat; das erste Mal kostet 1 Verderbnis')} : null),
    async act({actor, targets, notes}) {
      const dancers = [actor, ...(targets ?? []).filter((a) => A.isHunter(a) && a.uuid !== actor.uuid)];
      for (const who of dancers) {
        if (possessed(who)) {
          notes.push(`${label(who)} ${L('is already ridden by a Loa.', 'wird bereits von einem Loa geritten.')}`);
          continue;
        }
        const {loa} = await randomLoa();
        await E.removeEffect(who, '§Loa-Ruhe');
        await possess(who, loa, notes, {ritual: true});
        // a guest without voodoo powers may still stake the Quintessence the Loa leaves behind
        if (!QUINT_POWERS.some((p) => api.hasPower(who, p))) await E.addEffect(who, '§Quintessenz', {keep: true});
        if (!api.hasPower(who, 'Gefäß für die Loa') && !api.hasPower(who, 'Gefäss für die Loa') && !who.getFlag(MODULE, 'ridden')) {
          const has = num(who.system?.vitiation?.value);
          await who.update({'system.vitiation.value': has + 1});
          await who.setFlag(MODULE, 'ridden', true);
          notes.push(`${label(who)}: ${L('first possession – Corruption', 'erste Besessenheit – Verderbnis')} ${has} → ${has + 1}`);
        }
      }
    }
  });

  P('Zombifizierung', {
    actions: ({actor, combat}) => (!fight(combat) && q(actor) > 0
      ? {cost: {quintessenz: 1, fza: 1}, roll: MYSTIK, hint: L('a leisure action at a hearth or laboratory: one dose of Zombiegift per success', 'eine Fza an einer Kochstelle oder im Labor: eine Dosis Zombiegift pro Erfolg')} : null),
    async act({actor, successes, notes}) {
      await addItems(actor, 'Zombiegift', num(successes));
      notes.push(`${label(actor)}: +${num(successes)} × ${name('Zombiegift')}. ${L(`Three doses turn a helpless non-combatant into a corpse zombie, a mob friend of level 2; you can hold ${rating(actor, ...MYSTIK)} half-dead at a time.`, `Drei Dosen machen aus einem wehrlosen Nichtkombattanten einen Leichenzombie, einen Bandenfreund der Stufe 2; du kannst ${rating(actor, ...MYSTIK)} Halbtote gleichzeitig halten.`)}`);
    }
  });
  if (G?.poison) {
    G.poison('Zombiegift', L('used like Schwächegift: a blood die of penalty levels', 'wie Schwächegift verwendet: Blutwürfel Malusstufen'), async ({target, notes}) => {
      if (G.shrugsOff(target, 'penaltyLevel')) {
        notes.push(`${label(target)}: ${L('no effect (resistant or immune).', 'keine Wirkung (resistent oder immun).')}`);
        return;
      }
      const rolled = await api.bloodDice(1);
      const to = rolled > 0 ? await api.addInfluence(target, 'penaltyLevel', rolled) : num(A.influenceLevels(target).penaltyLevel);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(target)}: ${influence('penaltyLevel')} ${to}`);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Kopfjäger                                                           */
  /* ------------------------------------------------------------------ */

  P('Wie ein Blitz', {
    rollBonus: ({actor, mode, skillName, target}) => {
      if (mode !== 'attack' || !MELEE.includes(skillName) || !target) return 0;
      const mine = iniOf(actor);
      const theirs = iniOf(target);
      return mine !== null && theirs !== null && mine - theirs >= 3 ? 2 : 0;
    }
  });

  const headPoints = (actor) => E.effectValue(actor, '§Kopf-Punkte');
  const setHeadPoints = (actor, n) => (n > 0 ? E.addEffect(actor, '§Kopf-Punkte', {value: n, keep: true}) : E.removeEffect(actor, '§Kopf-Punkte'));
  const heads = (actor) => left(actor, 'Schrumpfkopf');
  const headsText = (actor) => `${heads(actor)}× ${name('Schrumpfkopf')}`;
  P('Präparator', {
    async enemyFallen({actor, targetActor}) {
      if (!isNpc(targetActor) || !game.combat?.started) return;
      const tally = effectOf(actor, '§Kopfjagd') ?? {leaders: 0, mobs: 0};
      await setEffect(actor, '§Kopfjagd', {...tally, leaders: num(tally.leaders) + (isLeader(targetActor) ? 1 : 0), mobs: num(tally.mobs) + (isMob(targetActor) ? 1 : 0)});
    },
    async combatEnd({actor, notes}) {
      const tally = effectOf(actor, '§Kopfjagd');
      if (!tally) return;
      const per = api.hasPower(actor, 'Kopfverwerter') ? 2 : 3;
      const points = num(tally.leaders) + Math.floor(num(tally.mobs) / per);
      if (points < 1) return;
      await setHeadPoints(actor, headPoints(actor) + points);
      notes.push(`${label(actor)}: +${points} ${L('head points', 'Kopf-Punkte')} (${headPoints(actor)}) – ${L(`${num(tally.leaders)} leaders, ${num(tally.mobs)} mobs; only human-like enemies with an intact scalp count, and only if you have a few minutes`, `${num(tally.leaders)} Anführer, ${num(tally.mobs)} Bandengegner; es zählen nur menschenähnliche Gegner mit intakter Kopfhaut, und nur wenn du einige Minuten Zeit hast`)}`);
    },
    actions: ({actor, combat}) => (!fight(combat) && headPoints(actor) > 0 ? [
      {id: 'prepare', label: L('prepare shrunken heads', 'Schrumpfköpfe präparieren'), cost: {fza: 1}, roll: 'Fingerfertigkeit', hint: L(`a leisure action: one head point becomes a shrunken head per success (${headPoints(actor)} head points)`, `eine Fza: pro Erfolg wird aus einem Kopf-Punkt ein Schrumpfkopf (${headPoints(actor)} Kopf-Punkte)`)},
      {id: 'drop', label: L('discard head points', 'Kopf-Punkte streichen'), cost: {}, input: {min: 1, max: headPoints(actor)}, hint: L('for enemies that did not count', 'für Gegner, die nicht zählten')}
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (id === 'drop') {
        await setHeadPoints(actor, headPoints(actor) - num(value));
        notes.push(`${L('Head points', 'Kopf-Punkte')}: ${headPoints(actor)}`);
        return;
      }
      const n = Math.min(headPoints(actor), num(successes));
      await setHeadPoints(actor, headPoints(actor) - n);
      await addItems(actor, 'Schrumpfkopf', n);
      notes.push(`${label(actor)}: +${n} × ${name('Schrumpfkopf')} (${L('head points left', 'Kopf-Punkte übrig')}: ${headPoints(actor)})`);
    }
  });

  /** an effect of the craft that uses up one shrunken head */
  const head = (effect, build, run, fits = () => true) => P(effect, {
    actions: (args) => (heads(args.actor) > 0 ? build(args) : null),
    async act(args) {
      if (!fits(args)) return;
      if (!(await api.consume(args.actor, 'Schrumpfkopf'))) {
        args.notes.push(L('No shrunken head left.', 'Kein Schrumpfkopf mehr vorhanden.'));
        return;
      }
      await run(args);
    }
  });
  const fleeting = (effect, key) => head(effect,
    ({actor}) => ({cost: {}, hint: `${L(`a free reaction: 1 ${resource(key)} that must be used in this Ini phase`, `freie Reaktion: 1 ${resource(key)}, die noch in dieser Ini-Phase aufgebraucht werden muss`)} (${headsText(actor)})`}),
    async ({actor, notes}) => {
      await api.gainResource(actor, key, 1, {overMax: true});
      notes.push(`${label(actor)}: +1 ${resource(key)} – ${L('use it in this Ini phase.', 'in dieser Ini-Phase aufbrauchen.')}`);
    });
  fleeting('Schrumpfkopf der Führung', 'ideen');
  fleeting('Schrumpfkopf der Stärkung', 'coups');
  head('Schrumpfkopf der Wunder',
    ({actor, combat}) => [
      {id: 'change', label: L('a small change nearby', 'eine kleine Veränderung in der Nähe'), cost: {}, hint: `${L('a lock opens, a stone falls, a torch lights', 'ein Schloss öffnet sich, ein Stein poltert herab, eine Fackel entzündet sich')} (${headsText(actor)})`},
      ...(fight(combat) ? [{id: 'leader', label: L('a blood die of penalty levels for a leader', 'Blutwürfel Malusstufen für einen Anführer'), cost: {ap: 2}, needs: 'npc'}] : [])
    ],
    async ({id, targets, notes}) => {
      if (id !== 'leader') {
        notes.push(L('Something nearby changes of its own accord.', 'Etwas in der Nähe verändert sich wie von selbst.'));
        return;
      }
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      const rolled = await api.bloodDice(1);
      const to = rolled > 0 ? await api.addInfluence(foe, 'penaltyLevel', rolled) : num(A.influenceLevels(foe).penaltyLevel);
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(foe)}: ${influence('penaltyLevel')} ${to}`);
    },
    ({id, targets, notes}) => {
      if (id !== 'leader' || (targets ?? []).some((a) => isLeader(a) && alive(a))) return true;
      notes.push(L('That takes a leader as the target.', 'Dafür braucht es einen Anführer als Ziel.'));
      return false;
    });
  for (const effect of ['Schrumpfkopf der arkanen Kraft', 'Schrumpfkopf d. arkanen Kraft']) {
    head(effect,
      ({actor, combat}) => ({cost: inFight(combat, {ap: 1}), hint: `${L('2 Quintessence', '2 Quintessenz')} (${headsText(actor)})`}),
      async ({actor, notes}) => {
        notes.push(`${label(actor)}: +${await api.gainResource(actor, 'quintessenz', 2)} ${resource('quintessenz')}`);
      });
  }
  head('Schrumpfkopf der Stimme',
    ({actor, combat}) => (fight(combat) ? {cost: {ap: 1}, roll: 'Redekunst', needs: 'hunter', hint: `${L('a companion sheds one penalty level per success', 'ein Gefährte baut pro Erfolg eine Malusstufe ab')} (${headsText(actor)})`} : null),
    async ({actor, targets, successes, notes}) => {
      const who = otherHunter(actor, targets);
      const from = num(A.influenceLevels(who).penaltyLevel);
      const to = Math.max(0, from - num(successes));
      if (to !== from) await A.setInfluence(who, 'penaltyLevel', to);
      notes.push(`${label(who)}: ${influence('penaltyLevel')} ${from} → ${to}`);
    },
    ({actor, targets}) => !!otherHunter(actor, targets));
  head('Schrumpfkopfbeißer',
    ({actor, combat}) => (fight(combat) ? {cost: {ap: 1}, hint: `${L('a mob friend of level 2 until the fight ends', 'ein Bandenfreund der Stufe 2 bis zum Ende des Kampfes')} (${headsText(actor)})`} : null),
    async ({actor, notes}) => {
      await api.gear.friends?.add(actor, {source: 'Schrumpfkopfbeißer', name: 'Schrumpfkopfbeißer', level: 2, count: 1, until: 'fight'});
      notes.push(`${label(actor)}: ${L('the head rolls at the enemy, teeth bared – a mob friend of level 2 until the fight ends.', 'Der Kopf rollt mit gebleckten Zähnen auf die Gegner zu – ein Bandenfreund der Stufe 2 bis zum Ende des Kampfes.')}`);
    });
  head('Schrumpfkopffalle',
    ({actor, combat}) => (fight(combat) ? {cost: {ap: 1}, hint: `${L('every enemy loses its ethereal body until the fight ends', 'alle Gegner verlieren ihren Ätherischen Körper bis zum Ende des Kampfes')} (${headsText(actor)})`} : null),
    async ({notes}) => {
      const caught = [];
      for (const foe of api.combatants().npcs.filter((n) => alive(n) && ethereal(n))) {
        await E.addEffect(foe, '§Geisterfalle', {});
        caught.push(label(foe));
      }
      notes.push(`${L('Ethereal body lost until the fight ends', 'Ätherischer Körper bis zum Ende des Kampfes verloren')}: ${caught.join(', ') || '–'}`);
    });
  for (const effect of ['Schrumpfkopf des Widerstands', 'Schrumpfkopf d. Widerstands']) {
    head(effect,
      ({actor}) => ({cost: {}, hint: `${L('a free reaction: you or the targeted hunter roll the comparative test against an enemy\'s power with +3', 'freie Reaktion: du oder der markierte Jäger legt die vergleichende Probe gegen die Kraft eines Gegners mit +3 ab')} (${headsText(actor)})`}),
      async ({actor, targets, notes}) => {
        const who = otherHunter(actor, targets) ?? actor;
        await E.addEffect(who, '§Schrumpfkopf des Widerstands', {});
        notes.push(`${label(who)}: +3 ${L('on the next test this round.', 'auf die nächste Probe in dieser Runde.')}`);
      });
  }
  P('§Schrumpfkopf des Widerstands', {
    rollBonus: ({mode}) => (mode === 'skill' ? 3 : 0),
    async rolled({actor, ctx}) {
      if (ctx.kind === 'skill') await E.removeEffect(actor, '§Schrumpfkopf des Widerstands');
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Schrumpfkopf des Widerstands');
    }
  });

  P('Übertölpeln', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || api.isUsed(actor, 'Übertölpeln')) return null;
      const malus = Math.min(5, Math.floor(api.combatants().npcs.filter(alive).length / 2));
      return {cost: {}, roll: 'Heimlichkeit', hint: L(`at the start of a round, unless you were surprised: roll with a penalty of ${malus} (half the enemies)`, `zu Beginn einer Runde, sofern du nicht überrascht wurdest: Probe mit Malus ${malus} (die Hälfte der Gegner)`)};
    },
    async act({actor, successes, notes}) {
      await api.once(actor, 'Übertölpeln', 'round');
      if (num(successes) < 1) {
        notes.push(L('No success.', 'Kein Erfolg.'));
        return;
      }
      const fastest = Math.max(0, ...api.combatants().npcs.filter(alive).map((n) => iniOf(n) ?? 0));
      notes.push(`${label(actor)}: ${L(`you may act at initiative ${fastest + 2} (the fastest enemy +2); every other hunter acts at +2 this round – set it in the tracker.`, `du darfst mit Ini ${fastest + 2} handeln (schnellster Gegner +2); alle anderen Jäger handeln in dieser Runde mit Ini +2 – im Tracker eintragen.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gouverneur                                                          */
  /* ------------------------------------------------------------------ */

  P('Inseldomäne', {
    options: ({mode, skillName}) => (mode === 'skill' && [...LORE, 'Akademisches Wissen', 'Wissensgebiete'].includes(skillName)
      ? {id: 'Inseldomäne', label: L('About your island domain', 'Betrifft deine Inseldomäne'), cost: {}, max: 1, hint: '+3'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.['Inseldomäne']) ? 3 : 0),
    actions: ({combat}) => (!fight(combat) ? {cost: {fza: 1}, roll: LORE, hint: L('the leisure action you owe your domain whenever you have three or more at once: 50 Gulden per success, and your retinue is filled up', 'die Fza, die du deiner Domäne schuldest, sobald dir drei oder mehr auf einmal zustehen: 50 Gulden pro Erfolg, und dein Gefolge wird aufgefüllt')} : null),
    act({actor, successes, notes}) {
      notes.push(`${label(actor)}: ${num(successes) * 50} ${L('Gulden in taxes and dues. Your retinue is back at', 'Gulden an Steuern und Abgaben. Dein Gefolge steht wieder bei')} ${rating(actor, 'Redekunst') * 2} ${L('mob friends of level 1 – loyal, without upkeep, and they stay.', 'Bandenfreunden der Stufe 1 – loyal, ohne Unterhalt, und sie bleiben.')}`);
    }
  });

  P('Opportunistisches Gefolge', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Opportunistisches Gefolge') ? [
      {id: 'mobs', label: L('takes out mobs', 'schaltet Bandengegner aus'), cost: {ap: 1}, input: {min: 1, max: 5}, needs: 'mob',
        hint: L('enter the level of a human mob friend and pay 5 Gulden per level: one targeted mob falls per level, whatever its own; the friend is gone afterwards', 'Stufe eines menschlichen Bandenfreunds eingeben und 5 Gulden pro Stufe zahlen: pro Stufe fällt ein markierter Bandengegner, gleich welcher Stufe; der Freund ist danach fort')},
      {id: 'leader', label: L('hurts a leader', 'verletzt einen Anführer'), cost: {ap: 1}, input: {min: 1, max: 5}, needs: 'npc',
        hint: L('an elixir die of pain damage per level, whatever the leader is immune to', 'Elixierwürfel Schmerzschaden pro Stufe, gleich wogegen der Anführer immun ist')}
    ] : null),
    async act({id, actor, value, targets, notes}) {
      await api.once(actor, 'Opportunistisches Gefolge', 'round');
      const lvl = Math.max(1, num(value));
      const price = `${lvl * 5} Gulden`;
      if (id === 'leader') {
        const foe = (targets ?? []).find((a) => isLeader(a) && alive(a)) ?? enemy(targets);
        if (!foe) return;
        const amount = await api.elixirDice(lvl);
        await sureDamage(foe, amount, actor);
        notes.push(`${label(foe)}: ${pain(amount)} (${price}). ${L('The mob friend makes off.', 'Der Bandenfreund macht sich aus dem Staub.')}`);
        return;
      }
      const down = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m)).slice(0, lvl)) {
        if (await api.defeatMob(mob, {source: 'Opportunistisches Gefolge', attackerActor: actor})) down.push(label(mob));
      }
      notes.push(`${L('Defeated', 'Besiegt')}: ${down.join(', ') || '–'} (${price}). ${L('The mob friend makes off.', 'Der Bandenfreund macht sich aus dem Staub.')}`);
    }
  });

  P('Steckbrief ausstellen', {
    actions: ({combat}) => (fight(combat)
      ? {cost: {ap: 3}, roll: 'Redekunst', needs: 'npc', hint: L('in a busy place: a leader takes 3 damage per success, each costing 5 Gulden (let successes lapse if you cannot pay); as often per leader as its level', 'in belebter Umgebung: ein Anführer erleidet 3 Schaden pro Erfolg, jeder kostet 5 Gulden (Erfolge verfallen lassen, wenn das Geld fehlt); pro Anführer so oft wie seine Stufe')} : null),
    async act({actor, targets, successes, notes}) {
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!foe) {
        notes.push(L('That takes a leader as the target.', 'Dafür braucht es einen Anführer als Ziel.'));
        return;
      }
      const used = E.effectValue(foe, '§Steckbrief');
      if (used >= level(foe)) {
        notes.push(`${label(foe)}: ${L('no further bounty on this one.', 'auf diesen ist kein weiteres Kopfgeld mehr auszusetzen.')}`);
        return;
      }
      await E.addEffect(foe, '§Steckbrief', {value: used + 1});
      const amount = 3 * num(successes);
      await sureDamage(foe, amount, actor);
      notes.push(`${label(foe)}: ${amount} ${L('damage', 'Schaden')} – ${num(successes) * 5} Gulden (${L('bounty', 'Kopfgeld')} ${used + 1}/${level(foe)})`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Hexendoktor                                                         */
  /* ------------------------------------------------------------------ */

  P('Heilkraft des Voodoo', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Erste Hilfe' ? 1 : 0),
    actions: ({actor, combat}) => {
      if (fight(combat)) return null;
      const out = [{id: 'brew', label: L('make voodoo medicine', 'Voodoo-Medizin herstellen'), cost: {fza: 1}, roll: MYSTIK, hint: L('a leisure action at a hearth or laboratory: one medicine you know the recipe of per success', 'eine Fza an einer Kochstelle oder im Labor: pro Erfolg eine Medizin, deren Rezept du kennst')}];
      if (api.hasPower(actor, 'Kraft der Geisterwelt') && q(actor) > 0) {
        out.push({id: 'brewq', label: `${L('make voodoo medicine', 'Voodoo-Medizin herstellen')} (${name('Kraft der Geisterwelt')})`, cost: {}, costPer: {quintessenz: 1}, input: {min: 1, max: Math.min(3, q(actor))}, roll: MYSTIK,
          hint: L('one more success per Quintessence, up to three', 'ein Erfolg mehr pro Quintessenz, höchstens drei')});
      }
      return out;
    },
    act({id, actor, value, successes, notes}) {
      const n = num(successes) + (id === 'brewq' ? num(value) : 0);
      notes.push(`${label(actor)}: ${n} ${L('voodoo medicines of recipes you know – add them to the sheet under their names.', 'Voodoo-Medizin nach Rezepten, die du kennst – unter ihrem Namen auf dem Bogen eintragen.')}`);
    }
  });

  P('Medizinische Zauberkraft', {
    actions: ({actor, combat}) => {
      const out = MEDICINES.filter((m) => left(actor, m) > 0).map((m) => ({id: m, label: `${name(m)} → 1 ${resource('quintessenz')}`, cost: inFight(combat, {ap: 1}), hint: `${left(actor, m)}×`}));
      return out.length ? out : null;
    },
    async act({id, actor, notes}) {
      if (!MEDICINES.includes(id) || !(await api.consume(actor, id))) return;
      notes.push(`${label(actor)}: +${await api.gainResource(actor, 'quintessenz', 1)} ${resource('quintessenz')}`);
    }
  });

  P('Wunderheiler', {
    actions: ({actor, combat}) => (fight(combat) && ap(actor) > 0 ? ['innerDamage', 'penaltyLevel'].map((type) => ({
      id: type, label: influence(type), cost: {}, costPer: {ap: 1}, input: {min: 1, max: ap(actor)},
      hint: L('the targeted hunter or yourself: one level less per AP, without using EH or MH boxes', 'der markierte Jäger oder du selbst: eine Stufe weniger pro Ap, ohne Eh- oder Mh-Kästchen zu verbrauchen')
    })) : null),
    async act({id, actor, value, targets, notes}) {
      const who = otherHunter(actor, targets) ?? actor;
      const from = num(A.influenceLevels(who)[id]);
      const to = Math.max(0, from - num(value));
      if (to !== from) await A.setInfluence(who, id, to);
      notes.push(`${label(who)}: ${influence(id)} ${from} → ${to}`);
    }
  });

  P('Fernheilung', {
    postRoll({ctx, skillName}) {
      if (ctx.kind === 'skill' && skillName === 'Erste Hilfe' && num(ctx.successes) < 3) {
        ctx.notes.push(`${name('Fernheilung')}: ${L('fewer than 3 successes – the patient may cross off an MH box instead of an EH box', 'weniger als 3 Erfolge – der Geheilte darf statt des Eh-Kästchens ein Mh-Kästchen durchstreichen')}`);
      }
    }
  });

  // --- voodoo medicine
  if (G?.poison) {
    G.poison('Friedhofsgift', L('half-dead and undead only: 2 blood dice of pain damage, 1 level of inner damage per blank face', 'nur Halbtote und Untote: 2 Blutwürfel Schmerzschaden, 1 innere Schadensstufe pro leerer Seite'), async ({actor, target, notes}) => {
      if (!halfDead(target) && !undead(target)) {
        notes.push(`${label(target)}: ${L('neither half-dead nor undead – no effect.', 'weder halbtot noch untot – keine Wirkung.')}`);
        return;
      }
      const dice = [await api.bloodDice(1), await api.bloodDice(1)];
      const amount = dice[0] + dice[1];
      const blanks = dice.filter((d) => d === 0).length;
      if (amount > 0) await api.damage(target, amount, {type: 'pain', source: actor});
      const to = blanks > 0 ? await api.addInfluence(target, 'innerDamage', blanks) : num(A.influenceLevels(target).innerDamage);
      notes.push(`${L('Blood dice', 'Blutwürfel')}: ${dice.join(' + ')}. ${label(target)}: ${pain(amount)}, ${influence('innerDamage')} ${to}`);
    });
    G.poison('Kugelfischgift', L('a blood die of inner damage that can never be shed, but hurts only 1 per level', 'Blutwürfel innere Schadensstufen, die sich nie abbauen lassen, aber nur 1 pro Stufe schaden'), async ({target, notes}) => {
      const rolled = await api.bloodDice(1);
      const to = num(A.influenceLevels(target).innerDamage) + rolled;
      if (rolled > 0) {
        // neither immunity nor resistance helps against it
        await A.setInfluence(target, 'innerDamage', to);
        await E.addEffect(target, '§Kugelfischgift', {});
      }
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(target)}: ${influence('innerDamage')} ${to}${rolled > 0 ? L(' – it stays until the fight ends', ' – sie bleibt bis zum Ende des Kampfes') : ''}`);
    });
  }
  P('§Kugelfischgift', {
    ini0Damage({dmg}) {
      // every level of inner damage hurts 1 instead of 2
      const inner = num(dmg.levels?.innerDamage);
      if (inner < 1) return;
      dmg.amount = Math.max(0, num(dmg.amount) - inner);
      dmg.notes.push(`${name('Kugelfischgift')}: ${L('inner damage hurts only 1 per level and cannot be shed', 'innerer Schaden richtet nur 1 pro Stufe an und lässt sich nicht abbauen')}`);
    }
  });

  P('Gift der Todesstarre', {
    attackerReactions: ({actor, ctx, result, targetActor}) => (A.isHunter(actor) && left(actor, 'Gift der Todesstarre') > 0 && isMob(targetActor) && result.hit && (!G?.takesPoison || G.takesPoison(actor, ctx))
      ? {id: 'Gift der Todesstarre', label: 'Gift der Todesstarre', cost: {}, hint: `${L('a blood die more damage; unless it shows the blank face the mob rises as your half-dead mob friend until the fight ends', 'Blutwürfel mehr Schaden; zeigt er nicht die leere Seite, erhebt sich der Bandengegner bis zum Ende des Kampfes als dein halbtoter Bandenfreund')} (${left(actor, 'Gift der Todesstarre')}×)`} : null),
    async react({actor, targetActor, notes}) {
      if (!targetActor || !(await api.consume(actor, 'Gift der Todesstarre'))) return;
      const immune = ethereal(targetActor) || traits(targetActor).some((tr) => /immunität/i.test(tr.name) && /gift/i.test(`${tr.name} ${tr.text ?? ''}`));
      if (immune) {
        notes.push(`${label(targetActor)}: ${L('no effect (not bodily present, or immune to poison).', 'keine Wirkung (nicht körperlich anwesend oder immun gegen Gift).')}`);
        return;
      }
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        notes.push(`${L('Blood die', 'Blutwürfel')}: 0 – ${L('the poison does not take.', 'das Gift schlägt nicht an.')}`);
        return;
      }
      if (alive(targetActor)) await api.defeatMob(targetActor, {source: 'Gift der Todesstarre', attackerActor: actor});
      await api.gear.friends?.add(actor, {source: 'Gift der Todesstarre', name: 'Gift der Todesstarre', level: 1, count: level(targetActor), until: 'fight'});
      notes.push(`${L('Blood die', 'Blutwürfel')}: ${rolled}. ${label(targetActor)} ${L(`stiffens, dies and rises under your command: a mob friend of level ${level(targetActor)} until the fight ends.`, `erstarrt, stirbt und erhebt sich unter deinem Kommando: ein Bandenfreund der Stufe ${level(targetActor)} bis zum Ende des Kampfes.`)}`);
    }
  });

  /** a medicine taken by the hunter or handed to the targeted one */
  const dose = (item, {when = () => true, cost = {ap: 1}, hint, run}) => P(item, {
    actions: ({actor, combat}) => (left(actor, item) > 0 && when(combat)
      ? {cost: inFight(combat, cost), hint: `${hint} – ${L('for the targeted hunter or yourself', 'für den markierten Jäger oder dich selbst')} (${left(actor, item)}×)`} : null),
    async act({actor, targets, notes}) {
      const who = otherHunter(actor, targets) ?? actor;
      const go = await run({actor, who, notes, check: true});
      if (go === false) return 'refund';
      if (!(await api.consume(actor, item))) return;
      await run({actor, who, notes, check: false});
    }
  });
  dose('Loa-Blut', {
    hint: L('+2 on Geistesstärke until the next fight is over', '+2 auf Geistesstärke, bis der nächste Kampf vorüber ist'),
    async run({who, notes, check}) {
      if (check) return true;
      await E.addEffect(who, '§Loa-Blut', {});
      notes.push(`${label(who)}: +2 ${L('on Geistesstärke until the next fight is over or you regenerate.', 'auf Geistesstärke, bis der nächste Kampf vorüber ist oder du regenerierst.')}`);
      return true;
    }
  });
  P('§Loa-Blut', {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Geistesstärke' ? 2 : 0)});
  dose('Muschelpulver', {
    when: (combat) => !fight(combat), cost: {},
    hint: L('fifteen minutes under water without breathing, down to 40 metres', 'fünfzehn Minuten unter Wasser ohne Luft zu holen, bis in 40 Meter Tiefe'),
    run({who, notes, check}) {
      if (!check) notes.push(`${label(who)} ${L('can dive for fifteen minutes without breathing. Pressure and cold stay what they are.', 'kann fünfzehn Minuten tauchen, ohne Luft zu holen. Druck und Kälte bleiben, was sie sind.')}`);
      return true;
    }
  });
  dose('Regenerationstrank', {
    when: fight,
    hint: L('uses an MH box once: a blood die of LP at every Ini 0; a blank face ends it, three drops give 6 LP and end it', 'verbraucht einmalig ein Mh-Kästchen: in jeder Ini 0 Blutwürfel Lep; eine leere Seite beendet die Wirkung, drei Tropfen geben 6 Lep und beenden sie'),
    async run({actor, who, notes, check}) {
      if (check) {
        const why = E.hasEffect(who, '§Regenerierend') ? `${label(who)} ${L('is regenerating already – another potion does nothing.', 'regeneriert bereits – ein weiterer Trank bewirkt nichts.')}` : api.boxes.magicBlocked(who, actor);
        if (!why) return true;
        notes.push(why);
        return false;
      }
      await E.addEffect(who, '§Regenerierend', {});
      notes.push(`${label(who)} ${L('is regenerating', 'regeneriert')} ${await api.boxes.note(who, actor)}.`);
      return true;
    }
  });
  P('§Regenerierend', {
    async ini0({actor, notes}) {
      const rolled = await api.bloodDice(1);
      if (rolled === 0 || rolled === 3) await E.removeEffect(actor, '§Regenerierend');
      const got = rolled > 0 ? await api.heal(actor, rolled === 3 ? 6 : rolled) : 0;
      notes.push(`${label(actor)} – ${name('Regenerationstrank')}: ${L('blood die', 'Blutwürfel')} ${rolled}, +${got} ${L('LP', 'Lep')}${rolled === 0 || rolled === 3 ? L(' – the potion has run its course', ' – der Trank hat ausgewirkt') : ''}`);
    }
  });
  dose('Tiefschlafsaft', {
    when: (combat) => !fight(combat), cost: {},
    hint: L('with the leisure action Regeneration: an elixir die more LP and one extra EH box that goes first', 'bei der Fza Regeneration: Elixierwürfel mehr Lep und ein zusätzliches Eh-Kästchen, das zuerst verbraucht wird'),
    async run({who, notes, check}) {
      if (check) return true;
      notes.push(`${label(who)}: +${await api.heal(who, await api.elixirDice(1))} ${L('LP on top of the regeneration, and one extra EH box that is used first and then gone. Not cumulative.', 'Lep zusätzlich zur Regeneration und ein zusätzliches Eh-Kästchen, das zuerst verbraucht wird und dann verfällt. Nicht kumulativ.')}`);
      return true;
    }
  });

  P('Pulver der Trägheit', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Pulver der Trägheit') > 0
      ? {cost: {ap: 1}, hint: `${L('2 elixir dice of buffer LP; no Coups for the rest of the fight, and one AP less every round for each dose', '2 Elixierwürfel Puffer-Lep; keine Coups mehr für den Rest des Kampfes und pro Dosis jede Runde ein Ap weniger')} (${left(actor, 'Pulver der Trägheit')}×)`} : null),
    async act({actor, notes}) {
      if (!(await api.consume(actor, 'Pulver der Trägheit'))) return;
      const doses = E.effectValue(actor, '§Trägheit') + 1;
      await E.addEffect(actor, '§Trägheit', {value: doses});
      const got = await api.addBuffer(actor, await api.elixirDice(2));
      notes.push(`${label(actor)}: +${got} ${L('buffer LP. No Coups may be used or gained for the rest of the fight;', 'Puffer-Lep. Für den Rest des Kampfes können keine Coups eingesetzt oder erhalten werden;')} ${doses} ${L('AP less every round (never below 1).', 'Ap weniger in jeder Runde (nie unter 1).')}`);
    }
  });
  P('§Trägheit', {
    async roundStart({actor, notes}) {
      const doses = E.effectValue(actor, '§Trägheit');
      const now = ap(actor);
      const to = Math.max(1, now - doses);
      if (to < now) {
        await actor.update({'system.encounter.ap.remaining': to});
        notes.push(`${label(actor)} – ${name('Pulver der Trägheit')}: ${L('AP', 'Ap')} ${now} → ${to}`);
      }
    }
  });

  P('Pulver des Erwachens', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Pulver des Erwachens') > 0
      ? {cost: {ap: 2}, roll: ['Wurfwaffen', 'Schleuder', 'Muskelspiel'], needs: 'npc', hint: `${L('thrown at the half-dead (bound, only at an enemy bound to you, with Muskelspiel): a leader takes 1 penalty level per success, up to 5; among mobs one level falls per success', 'auf Halbtote geworfen (gebunden nur auf einen an dich gebundenen Gegner, mit Muskelspiel): ein Anführer erleidet 1 Malusstufe pro Erfolg, höchstens 5; bei Bandengegnern fällt eine Stufe pro Erfolg')} (${left(actor, 'Pulver des Erwachens')}×)`} : null),
    async act({actor, targets, successes, notes}) {
      const half = (targets ?? []).filter((a) => alive(a) && halfDead(a));
      if (!half.length) {
        notes.push(L('None of the targets is half-dead; the powder stays in the pouch.', 'Keines der Ziele ist halbtot; das Pulver bleibt im Beutel.'));
        return;
      }
      if (!(await api.consume(actor, 'Pulver des Erwachens'))) return;
      const leader = half.find(isLeader);
      if (leader) {
        const from = num(A.influenceLevels(leader).penaltyLevel);
        const add = Math.max(0, Math.min(num(successes), 5 - from));
        const to = add > 0 ? await api.addInfluence(leader, 'penaltyLevel', add) : from;
        notes.push(`${label(leader)}: ${influence('penaltyLevel')} ${to}`);
        return;
      }
      const {down, unused} = await clearMobs(half.filter(isMob), num(successes), 'Pulver des Erwachens', actor);
      notes.push(`${L('Woken and out of the fight', 'Erwacht und aus dem Kampf')}: ${down.join(', ') || '–'}${unused > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${unused})` : ''}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Voodoo-Priester                                                     */
  /* ------------------------------------------------------------------ */

  P('Voodoo-Weihe', {
    actions: ({actor, combat}) => {
      if (E.hasEffect(actor, '§Voodoo-Weihe')) return fight(combat) ? null : {id: 'rested', label: L('rested: the blessing may be given again', 'geruht: die Weihe darf wieder gespendet werden'), cost: {}};
      return q(actor) > 0 ? {id: 'give', cost: inFight(combat, {ap: 3}), costPer: {quintessenz: 1}, input: {min: 1, max: q(actor)}, needs: 'hunter',
        hint: L('your Quintessence is shared out among the targeted hunters as evenly as it goes; give all of it and each of them gets 1 more; once until your next rest', 'deine Quintessenz wird so gleichmäßig wie möglich auf die markierten Jäger verteilt; gibst du alles, erhält jeder von ihnen 1 zusätzlich; einmal bis zu deiner nächsten Ruhe')} : null;
    },
    async act({id, actor, value, targets, notes}) {
      if (id === 'rested') {
        await E.removeEffect(actor, '§Voodoo-Weihe');
        return;
      }
      const flock = (targets ?? []).filter((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      if (!flock.length) return;
      const share = flock.map(() => 0);
      for (let i = 0; i < num(value); i++) share[i % flock.length]++;
      const bonus = res(actor, 'quintessenz') === 0 ? 1 : 0;
      const lines = [];
      for (const [i, who] of flock.entries()) {
        if (share[i] < 1) continue;
        lines.push(`${label(who)} +${await api.gainResource(who, 'quintessenz', share[i] + bonus)}`);
      }
      await E.addEffect(actor, '§Voodoo-Weihe', {keep: true});
      notes.push(`${resource('quintessenz')}: ${lines.join(', ')}${bonus ? L(' (you gave everything: 1 more each)', ' (du hast alles gegeben: je 1 zusätzlich)') : ''}`);
    }
  });

  P('Rassel und Trommel', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Rassel und Trommel')
      ? {cost: {ap: 1}, hint: L('every other hunter gets +2 on one test of their choice this round (ticked in the roll dialog)', 'alle anderen Jäger erhalten in dieser Runde +2 auf eine Probe ihrer Wahl (im Würfeldialog ankreuzen)')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Rassel und Trommel', 'round');
      await E.addCombatEffect({name: '§Rassel und Trommel', round: game.combat.round, by: actor.uuid, used: []});
      notes.push(L('The rhythm carries the group: every other hunter has +2 for one test this round.', 'Der Rhythmus trägt die Gruppe: Jeder andere Jäger hat in dieser Runde +2 für eine Probe.'));
    }
  });
  P('§Rassel und Trommel', {
    options: ({actor, item}) => (item?.effect?.by !== actor.uuid && !(item?.effect?.used ?? []).includes(actor.uuid)
      ? {id: '§Rassel und Trommel', label: name('Rassel und Trommel'), cost: {}, max: 1, hint: L('+2, once this round', '+2, einmal in dieser Runde')} : null),
    rollBonus: ({chosen}) => (num(chosen?.['§Rassel und Trommel']) ? 2 : 0),
    async rolled({actor, ctx}) {
      if (!picked(ctx, '§Rassel und Trommel')) return;
      await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Rassel und Trommel' && e.round === game.combat?.round ? {...e, used: [...(e.used ?? []), actor.uuid]} : e)));
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Karibischer Pirat                                                   */
  /* ------------------------------------------------------------------ */

  P('Schätze vergraben', {
    actions: ({combat}) => (!fight(combat) ? [
      {id: 'bury', label: L('bury a treasure', 'einen Schatz vergraben'), cost: {}, input: {min: 1, max: 5}, hint: L('enter how many times 50 Gulden of loot go into the chest: 1 Blessing each', 'eingeben, wie oft 50 Gulden Beutegut in die Truhe wandern: je 1 Segnung')},
      {id: 'dig', label: L('dig a treasure up again', 'einen Schatz wieder heben'), cost: {}, hint: L('after a week at the earliest: a Janus die', 'frühestens nach einer Woche: ein Januswürfel')}
    ] : null),
    async act({id, actor, value, notes}) {
      if (id === 'bury') {
        notes.push(`${label(actor)}: ${num(value) * 50} Gulden ${L('buried in one chest', 'in einer Truhe vergraben')}, +${await api.gainResource(actor, 'segnungen', num(value))} ${resource('segnungen')}. ${L('Note where it lies.', 'Notiere, wo sie liegt.')}`);
      } else if (id === 'dig') {
        notes.push(await api.janusBonus(1) ? L('The chest is still there: the loot is yours again.', 'Die Truhe ist noch da: Das Beutegut gehört wieder dir.') : L('Someone was quicker: the treasure is plundered and lost.', 'Jemand war schneller: Der Schatz ist geplündert und verloren.'));
      }
    }
  });

  P('Aberglaube des Piraten', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return {id: 'rest', label: L('after a night\'s rest or regeneration: 1 Blessing', 'nach Nachtruhe oder Regenerationsphase: 1 Segnung'), cost: {}};
      if (res(actor, 'segnungen') < 1) return null;
      const lv = A.influenceLevels(actor);
      const out = ['outerDamage', 'innerDamage', 'penaltyLevel'].filter((type) => num(lv[type]) > 0).map((type) => ({
        id: type, label: `+1 ${L('AP', 'Ap')}, ${influence(type)} −1`, cost: {segnungen: 1}, hint: L('the Blessing that buys you an AP also takes one level off', 'die Segnung, die dir ein Ap kauft, baut zugleich eine Stufe ab')
      }));
      return out.length ? out : null;
    },
    async act({id, actor, notes}) {
      if (id === 'rest') {
        notes.push(`${label(actor)}: +${await api.gainResource(actor, 'segnungen', 1)} ${resource('segnungen')}`);
        return;
      }
      const from = num(A.influenceLevels(actor)[id]);
      if (from > 0) await A.setInfluence(actor, id, from - 1);
      await actor.update({'system.encounter.ap.remaining': ap(actor) + 1});
      notes.push(`${label(actor)}: +1 ${L('AP', 'Ap')}, ${influence(id)} ${from} → ${Math.max(0, from - 1)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Libertador                                                          */
  /* ------------------------------------------------------------------ */

  P('Zorn des Hidalgo', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && MELEE.includes(skillName) && buffer(actor) > 0
      ? {id: 'Zorn des Hidalgo', label: 'Zorn des Hidalgo', cost: {}, max: 1, hint: L('an elixir die: that many of your buffer LP at most become +1 damage each; costs you a blood die of mind damage', 'Elixierwürfel: höchstens so viele deiner Puffer-Lep werden zu je +1 Schaden; kostet dich einen Blutwürfel Geistschaden')} : null),
    async preAttack({ctx, actor}) {
      if (!picked(ctx, 'Zorn des Hidalgo')) return;
      const rolled = await api.elixirDice(1);
      const spent = Math.min(buffer(actor), rolled);
      if (spent > 0) await actor.update({'system.power.value': buffer(actor) - spent});
      ctx.extra = {...(ctx.extra ?? {}), zorn: spent};
      const mind = await api.bloodDice(1);
      if (mind > 0) await api.damage(actor, mind, {type: 'mind'});
      ctx.notes.push(`${name('Zorn des Hidalgo')}: ${L('elixir die', 'Elixierwürfel')} ${rolled}, +${spent} ${L('damage', 'Schaden')}; ${mind} ${L('mind damage', 'Geistschaden')}`);
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && picked(ctx, 'Zorn des Hidalgo') && num(ctx.extra?.zorn) > 0) opts.bonusDamage += num(ctx.extra.zorn);
    }
  });

  P('Vertrauen in den Herrn', {
    actions: ({actor}) => (res(actor, 'segnungen') > 0 && !api.isUsed(actor, 'Vertrauen in den Herrn')
      ? {cost: {segnungen: 1}, hint: L('once per round, a free reaction: 2 buffer LP', 'einmal pro Runde, freie Reaktion: 2 Puffer-Lep')} : null),
    async act({actor, notes}) {
      await api.once(actor, 'Vertrauen in den Herrn', 'round');
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, 2)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  P('Gefährten Gottes', {
    actions: ({combat}) => ({cost: inFight(combat, {ap: 1}), needs: 'hunter', hint: L('an elixir die: you lose that many buffer LP (life points for what is missing), the targeted hunter gains them', 'Elixierwürfel: du verlierst so viele Puffer-Lep (fehlende zahlst du mit Lep), der markierte Jäger erhält sie')}),
    async act({actor, targets, notes}) {
      const who = otherHunter(actor, targets);
      if (!who) return;
      const rolled = await api.elixirDice(1);
      const fromBuffer = Math.min(buffer(actor), rolled);
      const fromLife = rolled - fromBuffer;
      await actor.update({'system.power.value': buffer(actor) - fromBuffer, 'system.health.value': lep(actor) - fromLife});
      const got = await api.addBuffer(who, rolled);
      notes.push(`${L('Elixir die', 'Elixierwürfel')}: ${rolled}. ${label(actor)}: ${L('buffer LP', 'Puffer-Lep')} −${fromBuffer}${fromLife ? `, ${L('LP', 'Lep')} −${fromLife}` : ''} → ${label(who)}: +${got} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Inquisitor der Neuen Welt                                           */
  /* ------------------------------------------------------------------ */

  P('Gewaltsame Bekehrung', {
    async enemyDefeated({actor, targetActor, ctx}) {
      if (!isMob(targetActor) || !game.combat?.started) return;
      // mobs that fell to the same attack or power add up
      const key = ctx?.extra?.id ?? `t${Math.floor(Date.now() / 4000)}`;
      const state = effectOf(actor, '§Bekehrung');
      await E.addEffect(actor, '§Bekehrung', {value: (state?.key === key ? num(state.value) : 0) + level(targetActor), key});
    },
    actions: ({actor, combat}) => (fight(combat) && E.effectValue(actor, '§Bekehrung') > 0
      ? {cost: {ap: 1}, hint: L(`right after the mobs fell: ${E.effectValue(actor, '§Bekehrung')} buffer LP (their levels)`, `direkt nachdem die Bandengegner fielen: ${E.effectValue(actor, '§Bekehrung')} Puffer-Lep (ihre Stufen)`)} : null),
    async act({actor, notes}) {
      const n = E.effectValue(actor, '§Bekehrung');
      await E.removeEffect(actor, '§Bekehrung');
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, n)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('§Bekehrung', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Bekehrung');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gear of the Caribbean                                               */
  /* ------------------------------------------------------------------ */

  // --- Omiero-Kräutersäckchen: smoulders on the battlefield, one effect at every Ini 0
  for (const item of ['Omiero-Kräutersäckchen', 'Omiero']) {
    P(item, {
      actions: ({actor, combat}) => (fight(combat) && left(actor, item) > 0 && !groupEffect('§Omiero')
        ? {cost: {ap: 2}, hint: `${L('light it and set it down: at every Ini 0 an elixir die decides what the smoke does next round', 'anzünden und platzieren: in jeder Ini 0 entscheidet ein Elixierwürfel, was der Rauch in der nächsten Runde bewirkt')} (${left(actor, item)}×)`} : null),
      async act({actor, notes}) {
        if (groupEffect('§Omiero') || !(await api.consume(actor, item))) return;
        await E.addCombatEffect({name: '§Omiero', owner: actor.uuid});
        notes.push(L('The herbs smoulder. A free-standing leader can destroy the pouch with an action; a free-standing hunter can put it out for 2 AP.', 'Die Kräuter glimmen. Ein freistehender Anführer kann das Säckchen mit einer Handlung zerstören; ein freistehender Jäger kann es für 2 Ap löschen.'));
      }
    });
  }
  const omieroOut = () => E.updateCombatEffects((list) => list.filter((e) => e.name !== '§Omiero'));
  P('§Omiero', {
    actions: ({combat}) => (fight(combat) ? {id: 'out', label: L('put out or remove the Omiero pouch', 'Omiero-Säckchen löschen oder entfernen'), cost: {ap: 2}, hint: L('also when an enemy leader destroys it (then give the AP back by hand)', 'auch wenn ein Anführergegner es zerstört (dann die Ap von Hand zurückgeben)')} : null),
    async act({id, notes}) {
      if (id !== 'out') return;
      await omieroOut();
      notes.push(L('The Omiero pouch is out and used up.', 'Das Omiero-Säckchen ist erloschen und verbraucht.'));
    },
    async ini0({actor, notes}) {
      // a group effect: every hunter carries it, the first one rolls
      if (api.combatants().hunters[0]?.uuid !== actor.uuid) return;
      const state = groupEffect('§Omiero');
      if (!state) return;
      const head = name('Omiero-Kräutersäckchen');
      if (state.smoke) {
        await omieroOut();
        notes.push(`${head}: ${L('a last great puff of smoke – in the coming round every unnatural leader and mob has 3 less initiative (at least 1). The pouch is used up.', 'ein letzter großer Rauchausstoß – in der kommenden Runde haben alle widernatürlichen Anführer- und Bandengegner 3 Ini weniger (mindestens 1). Das Säckchen ist verbraucht.')}`);
        return;
      }
      const rolled = await api.elixirDice(1);
      const say = (text) => notes.push(`${head} – ${L('elixir die', 'Elixierwürfel')} ${rolled}: ${text}`);
      if (rolled === 1) {
        await omieroOut();
        say(L('it goes out and is used up; its owner names a hunter who gains 1 resource of their choice.', 'es erlischt und ist verbraucht; sein Besitzer bestimmt einen Jäger, der 1 Ressource seiner Wahl erhält.'));
      } else if (rolled === 2) {
        say(`${await api.bloodDice(1)} ${L('unnatural mobs of the GM\'s choice cannot act next round.', 'widernatürliche Bandengegner nach Wahl des HeXXenmeisters können in der nächsten Runde nicht handeln.')}`);
      } else if (rolled === 4) {
        const foe = api.combatants().npcs.find((n) => isLeader(n) && alive(n) && n.system?.isUnnatural);
        if (!foe) say(L('no unnatural leader is here – no effect.', 'kein widernatürlicher Anführer ist anwesend – keine Wirkung.'));
        else if (num(foe.system?.hex) > 0) {
          const loss = Math.min(num(foe.system.hex), await api.bloodDice(1));
          await foe.update({'system.hex': num(foe.system.hex) - loss});
          say(`${label(foe)} ${L('loses', 'verliert')} ${loss} Hex.`);
        } else {
          const amount = await api.bloodDice(2);
          if (amount > 0) await api.damage(foe, amount, {type: 'pain'});
          say(`${label(foe)}: ${pain(amount)}`);
        }
      } else if (rolled === 5) {
        await E.updateCombatEffects((list) => list.map((e) => (e.name === '§Omiero' ? {...e, smoke: true} : e)));
        say(L('next round no leader can work Beschwörung or powers of its kind; the round after brings the last puff of smoke.', 'in der nächsten Runde kann kein Anführer Beschwörung oder verwandte Kräfte wirken; die Runde darauf bringt den letzten Rauchausstoß.'));
      } else say(L('no effect.', 'kein Effekt.'));
    }
  });

  // --- Sparks-Rum
  const mental = (actor, skill, skillName) => {
    const item = skill ?? [...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skillName);
    return ['SIN', 'WIL', 'WIS'].includes(String(item?.system?.attribute ?? '').toUpperCase());
  };
  P('Sparks-Rum', {
    actions: ({actor, combat}) => (left(actor, 'Sparks-Rum') > 0
      ? {cost: inFight(combat, {ap: 1}), roll: 'Unempfindlichkeit', hint: `${L('buffer LP equal to the successes (first bottle only), −1 on every mental skill for the rest of the fight per bottle; uses an MH box', 'Puffer-Lep in Höhe der Erfolge (nur das erste Fläschchen), pro Fläschchen −1 auf alle geistigen Fertigkeiten für den Rest des Kampfes; verbraucht ein Mh-Kästchen')} (${left(actor, 'Sparks-Rum')}×)`} : null),
    async act({actor, successes, notes}) {
      if (!api.boxes.has(actor, 'mh')) {
        notes.push(`${label(actor)}: ${L('no MH box left – the rum stays corked.', 'kein Mh-Kästchen mehr frei – der Rum bleibt verkorkt.')}`);
        return 'refund';
      }
      if (!(await api.consume(actor, 'Sparks-Rum'))) return;
      const bottles = E.effectValue(actor, '§Sparks-Rum');
      const got = bottles < 1 ? await api.addBuffer(actor, num(successes)) : 0;
      await E.addEffect(actor, '§Sparks-Rum', {value: bottles + 1});
      notes.push(`${label(actor)}: +${got} ${L('buffer LP', 'Puffer-Lep')}, −${bottles + 1} ${L('on skills of Sin, Wil and Wis until the fight ends.', 'auf Fertigkeiten mit Sin, Wil und Wis bis zum Ende des Kampfes.')} ${await api.boxes.pay(actor, 'mh')}`);
    }
  });
  P('§Sparks-Rum', {rollBonus: ({actor, skill, skillName}) => (mental(actor, skill, skillName) ? -E.effectValue(actor, '§Sparks-Rum') : 0)});

  // --- Mastzier (optional rule)
  P('Mastzier', {
    actions: ({actor, combat}) => {
      if (E.hasEffect(actor, '§Mastzier verstummt')) return fight(combat) ? null : {id: 'attune', label: L('attune to the mast charm again', 'erneut auf die Mastzier einstimmen'), cost: {}, hint: L('one leisure action', 'eine Fza')};
      return {id: 'focus', label: L('after a focused test on board', 'nach einer fokussierten Probe an Bord'), cost: {}, hint: L('a blessing die: the raven returns what the focus cost; the esprit star leaves 1 lasting penalty level; a blank face silences the charm', 'Segnungswürfel: der Rabe bringt zurück, was das Fokussieren gekostet hat; der Espritstern hinterlässt 1 dauerhafte Malusstufe; die leere Seite lässt die Mastzier verstummen')};
    },
    async act({id, actor, notes}) {
      if (id === 'attune') {
        await E.removeEffect(actor, '§Mastzier verstummt');
        notes.push(L('The mast charm speaks to you again.', 'Die Mastzier spricht wieder zu dir.'));
        return;
      }
      const face = await api.hexxenDie();
      if (face === 'raven') notes.push(L('Raven: take back the resource you spent on focusing.', 'Rabe: Nimm die Ressource zurück, die dich das Fokussieren gekostet hat.'));
      else if (face === 'esprit') {
        const to = await api.addInfluence(actor, 'penaltyLevel', 1);
        notes.push(`${L('Esprit star: the memories overwhelm you', 'Espritstern: Die Erinnerungen übermannen dich')} – ${influence('penaltyLevel')} ${to} (${L('lasting', 'dauerhaft')}).`);
      } else {
        await E.addEffect(actor, '§Mastzier verstummt', {keep: true});
        notes.push(L('Blank face: the charm stays silent until you attune to it again or a new one is put up.', 'Leere Seite: Die Mastzier schweigt, bis du dich erneut einstimmst oder eine neue angebracht wird.'));
      }
    }
  });
}
