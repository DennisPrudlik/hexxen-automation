/**
 * Animal companions (Fibel, Modul 16) and hunter helpers (Modul 5). hexxen-fibel keeps the animals of a hunter and
 * the mark "is a helper" in the hunter file, counts their upkeep and brings the skill Abrichten. This file lets the
 * animals work:
 *
 * - hunt: the downtime action "hunt" gets the rating in Abrichten per hunting animal (+5 at most);
 * - protection: buffer LP in the height of Abrichten when a fight starts;
 * - watch and scouting: boxes in the roll dialog for Aufmerksamkeit and Recherche;
 * - show: a downtime action that earns two, three or four times the usual, with the size of the place as a bonus;
 * - fight: a mob friend of half the rating (rounded up) that may be sent every round and only dies in a risky use;
 * - fetching, dog post and pest control as tests from the action panel;
 * - every animal beyond the first asks for a downtime action when three or more are handed out.
 *
 * A helper gets one downtime action for every two the hunters are handed, for crafting or earning money (which goes
 * to the hunter he helps).
 */
import {MODULE_ID} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {addAssets} from './money.mjs';

const FIBEL = 'hexxen-fibel';
const POWER = '§Tiergefährten';
const FIGHTER = 'Kampftier';
const SKILL = 'Abrichten';
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const api = () => game.modules.get(MODULE_ID).api;
const fibel = () => (game.modules.get(FIBEL)?.active ? game.modules.get(FIBEL).api ?? null : null);
const on = () => {
  try {
    return !!fibel() && game.settings.get(FIBEL, 'modTiere') !== false;
  } catch (e) {
    return false;
  }
};
const rating = (actor, name) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === name)?.system?.value);
const train = (actor) => rating(actor, SKILL);

/** The animals in the hunter file: `{name (own name or kind), kind, uses: [..], show (multiplier)}`. */
export function animals(actor) {
  if (!on() || !isHunter(actor)) return [];
  const kinds = fibel()?.regeln?.tiere ?? [];
  return (actor.flags?.[FIBEL]?.akte?.tiere ?? []).map((entry) => {
    const kind = kinds.find((k) => k.id === entry?.tierId);
    if (!kind) return null;
    const uses = (kind.einsatz ?? []).map((u) => String(u).replace(/\s*×\d$/, ''));
    const show = Math.max(0, ...(kind.einsatz ?? []).map((u) => num(String(u).match(/×(\d)$/)?.[1])));
    return {name: String(entry.name ?? '').trim() || displayName(kind.name), kind: kind.name, uses, show};
  }).filter(Boolean);
}
const withUse = (actor, use) => animals(actor).filter((a) => a.uses.includes(use));
const named = (list) => list.map((a) => a.name).join(', ');

/** Downtime actions the animals ask for at a handout of three or more: one for every animal beyond the first. */
export const careOwed = (actor) => Math.max(0, animals(actor).length - 1);

const PLACE = {1: 0, 2: 1, 5: 3, 10: 5};
/** Modifiers on downtime tests: the hunting animals, the size of the place for a show. */
export function downtimeMod(actor, c) {
  if (c?.kind === 'hunt') return Math.min(5, withUse(actor, 'Jagd').length * train(actor));
  if (c?.kind === 'show') return PLACE[num(c.rate)] ?? 0;
  return 0;
}

/** What a show earns: five Gulden a success, times what the best show animal draws. */
export async function showDone(actor, successes, notes) {
  const best = withUse(actor, 'Unterhaltung').sort((a, b) => b.show - a.show)[0];
  if (!best) return false;
  const gain = Math.max(0, num(successes)) * 5 * Math.max(2, best.show);
  if (gain) await addAssets(actor, gain);
  notes.push(L(`${actorLabel(actor)} shows ${best.name}: ${num(successes)} success(es) × 5 × ${Math.max(2, best.show)} – ${gain} Gulden.`, `${actorLabel(actor)} führt ${best.name} vor: ${num(successes)} Erfolg(e) × 5 × ${Math.max(2, best.show)} – ${gain} Gulden.`));
  return true;
}

/** Rows for the section "Animals" of the downtime window. */
export function animalRows(actor, state) {
  const mine = animals(actor);
  if (!mine.length) return [];
  const rows = [];
  const places = [[1, L('hamlet', 'Weiler')], [2, L('small town', 'Kleinstadt')], [5, L('large town', 'Großstadt')], [10, L('metropolis', 'Metropole')]];
  if (num(state?.care) > 0) rows.push({kind: 'animalcare', extra: '', label: L(`Care for the animals (${num(state.care)} owed)`, `Tiere versorgen (${num(state.care)} fällig)`),
    hint: L(`One animal is looked after on the side; each further one takes a downtime action when three or more come at once. ${named(mine)}.`, `Um ein Tier kümmert man sich nebenbei; jedes weitere kostet eine Freizeitaktion, wenn drei oder mehr auf einmal kommen. ${named(mine)}.`)});
  const stars = withUse(actor, 'Unterhaltung').sort((a, b) => b.show - a.show);
  if (stars.length) rows.push({kind: 'show', label: L(`A show with ${stars[0].name}`, `Vorführung mit ${stars[0].name}`),
    extra: `<div class="hxa-downtime-fields"><select data-rate>${places.map(([v, name]) => `<option value="${v}"${v === 5 ? ' selected' : ''}>${name} (${PLACE[v] ? `+${PLACE[v]}` : '±0'})</option>`).join('')}</select></div>`,
    hint: L(`${displayName(SKILL)}: 5 Gulden per success × ${Math.max(2, stars[0].show)}; the size of the place is a bonus on the test.`, `${SKILL}: 5 Gulden je Erfolg × ${Math.max(2, stars[0].show)}; die Größe des Ortes ist ein Bonus auf die Probe.`),
    block: train(actor) < 1 ? L(`needs a rating in ${displayName(SKILL)}`, `braucht einen Wert in ${SKILL}`) : ''});
  const hunters = withUse(actor, 'Jagd');
  if (hunters.length) rows.push({note: L(`Hunting with ${named(hunters)}: +${downtimeMod(actor, {kind: 'hunt'})} on the hunt above.`, `Jagd mit ${named(hunters)}: +${downtimeMod(actor, {kind: 'hunt'})} auf das Jagen oben.`)});
  return rows;
}

/** Hunters marked as helpers of someone in the group (or of nobody in particular): `{helper, patron}`. */
export function helpersFor(group) {
  if (!fibel()) return [];
  const ids = new Set(group.map((h) => h.id));
  const out = [];
  for (const a of game.actors) {
    const mark = a.flags?.[FIBEL]?.akte?.gehilfe;
    if (!mark?.ist || !isHunter(a) || ids.has(a.id)) continue;
    const of = String(mark.von ?? '').trim().toLowerCase();
    const patron = of ? group.find((h) => h.name.toLowerCase().includes(of) || of.includes(h.name.toLowerCase())) : group[0];
    if (patron) out.push({helper: a, patron});
  }
  return out;
}

export function registerCompanions(apiRef) {
  const friends = () => apiRef.gear?.friends;
  apiRef.registerVirtualPowers((actor) => (isHunter(actor) && animals(actor).length ? [POWER] : []));

  // the fighting animal: a mob friend whose level follows the rating
  try {
    friends()?.standing(FIGHTER, {name: FIGHTER, powers: [], has: (actor) => train(actor) > 0 && withUse(actor, 'Kampf').length > 0,
      level: (actor) => Math.max(1, Math.min(3, Math.ceil(train(actor) / 2))), size: (actor) => withUse(actor, 'Kampf').length});
  } catch (e) { /* mob friends not loaded */ }

  apiRef.registerPower(POWER, {
    combatStart: async ({actor, notes}) => {
      const guard = withUse(actor, 'Schutz')[0];
      const n = train(actor);
      if (!guard || n < 1) return;
      // (rolled into a variable first: both languages of a text are built, a call inside would run twice)
      const got = await apiRef.addBuffer(actor, n);
      notes.push(L(`${guard.name} guards ${actorLabel(actor)}: +${got} buffer LP.`, `${guard.name} schützt ${actorLabel(actor)}: +${got} Puffer-Lep.`));
    },
    // sent the safe way, the animal is back with the next round
    roundStart: async ({actor}) => {
      const g = friends()?.groups(actor).find((x) => x.source === FIGHTER && !x.virtual);
      if (g && num(g.spent) > 0) await friends().update(actor, g.id, (x) => {
        x.spent = 0;
        return x;
      });
    },
    options: ({actor, mode, skillName}) => {
      if (mode !== 'skill' || train(actor) < 1) return null;
      const n = Math.min(5, train(actor));
      if (skillName === 'Aufmerksamkeit' && withUse(actor, 'Wacht').length) return {id: 'Wacht', label: L(`${withUse(actor, 'Wacht')[0].name} keeps watch`, `${withUse(actor, 'Wacht')[0].name} hält Wache`), cost: {}, max: 1, hint: `+${n}`};
      if (skillName === 'Recherche' && withUse(actor, 'Aufklärung').length) return {id: 'Aufklärung', label: L(`${withUse(actor, 'Aufklärung')[0].name} tracks or searches`, `${withUse(actor, 'Aufklärung')[0].name} spürt auf oder sucht ab`), cost: {}, max: 1, hint: `+${n}`};
      return null;
    },
    rollBonus: ({actor, chosen}) => (num(chosen?.Wacht) || num(chosen?.['Aufklärung']) ? Math.min(5, train(actor)) : 0),
    actions: ({actor, combat}) => {
      if (combat?.started || train(actor) < 1) return null;
      const out = [];
      const fetchers = withUse(actor, 'Apport');
      if (fetchers.length) out.push({id: 'fetch', label: L(`${fetchers[0].name} fetches`, `${fetchers[0].name} apportiert`), cost: {}, roll: SKILL,
        hint: L('One thing you see but cannot reach per success – not always the right one when alike things lie about.', 'Je Erfolg ein Ding, das du siehst, aber nicht erreichst – nicht immer das richtige, wenn Ähnliches daliegt.')});
      const posts = withUse(actor, 'Nachrichtenübermittlung').filter((a) => !/taube/i.test(a.kind));
      if (posts.length) out.push({id: 'post', label: L(`${posts[0].name} carries a message`, `${posts[0].name} überbringt eine Nachricht`), cost: {}, roll: SKILL,
        hint: L('To someone whose trail it can take up. Set the malus in the roll dialog: 1 per 500 paces.', 'Zu jemandem, dessen Fährte es aufnehmen kann. Malus im Würfeldialog einstellen: 1 je 500 Schritt.')});
      const mousers = withUse(actor, 'Schädlingsbekämpfung');
      if (mousers.length) out.push({id: 'pests', label: L(`${mousers[0].name} keeps the quarter free of vermin`, `${mousers[0].name} hält das Quartier frei von Schädlingen`), cost: {}, roll: SKILL,
        hint: L('When the upkeep of a quarter falls due: 5 Gulden less per success, 25 at most.', 'Wenn Quartier-Unterhalt fällig wird: je Erfolg 5 Gulden weniger, höchstens 25.')});
      return out;
    },
    async act({id, actor, successes, notes}) {
      const who = actorLabel(actor);
      const n = Math.max(0, num(successes));
      if (id === 'fetch') notes.push(n ? L(`${who}: the animal brings ${n} thing(s).`, `${who}: Das Tier bringt ${n} Ding(e) herbei.`) : L(`${who}: the animal does not fetch.`, `${who}: Das Tier apportiert nicht.`));
      else if (id === 'post') notes.push(n ? L(`${who}: the message arrives.`, `${who}: Die Nachricht kommt an.`) : L(`${who}: the animal loses the trail.`, `${who}: Das Tier verliert die Fährte.`));
      else if (id === 'pests') {
        const saved = Math.min(25, n * 5);
        if (saved) await addAssets(actor, saved);
        notes.push(L(`${who}: ${saved} Gulden of the quarter's upkeep saved.`, `${who}: ${saved} Gulden Quartier-Unterhalt gespart.`));
      } else return false;
      return true;
    }
  });

  apiRef.companions = {animals, careOwed, helpersFor};
}
