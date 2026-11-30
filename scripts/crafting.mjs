/**
 * Producing things in downtime (Buch der Regeln 1, "Dinge produzieren" and the four production powers).
 *
 * - Elixiere herstellen (Mystisches Wissen), Wurfgeschosse herstellen (Handwerken), Gifte herstellen
 *   (Fingerfertigkeit) and Schießpulver herstellen (Handwerken): one downtime action and a test; every success is one
 *   unit of the maker's choice among the recipes their effects have taught them.
 * - The downtime window has a section "Workshop": a row per production power, and after the test the units still to
 *   hand out – what, how many, for whom (oneself or a comrade). The GM's client puts them on the sheet: the count of
 *   an entry of that name goes up, or the item is copied from an item compendium.
 * - Other packs add their own crafts with `api.crafting.register(key, def)`.
 *
 * State: keep-effect `§Werkstücke {lots: {<craft>: n}}` on the maker.
 */
import {MODULE_ID, esc, warn, isActiveGM} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {noteCard} from './chat.mjs';
import {party} from './money.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const LOTS = '§Werkstücke';
const api = () => game.modules.get(MODULE_ID).api;

/**
 * The crafts: `power` the hunter needs, `skill` of the test, `lab` whether a laboratory is asked for, `type` of a
 * freshly made item, `recipes` = effect → what it teaches (a `null` key needs no effect), `name` for the window.
 */
const CRAFTS = {
  elixirs: {power: 'Elixiere herstellen', skill: 'Mystisches Wissen', lab: true, type: 'elixir', name: () => L('Make elixirs', 'Elixiere herstellen'), unit: () => L('elixir(s)', 'Elixier(e)'),
    recipes: [['Elixiere des Körpers', ['Coup-Elixier', 'Talent-Elixier']], ['Elixiere des Geistes', ['Mut-Elixier', 'Ideen-Elixier']], ['Elixiere der Heilung', ['Heil-Elixier', 'Gegengift']], ['Elixiere des Schutzes', ['Panzer-Elixier', 'Ausdauer-Elixier']]]},
  missiles: {power: 'Wurfgeschosse herstellen', skill: 'Handwerken', lab: true, type: 'missile', name: () => L('Make missiles', 'Wurfgeschosse herstellen'), unit: () => L('missile(s)', 'Geschoss(e)'),
    recipes: [['Geschosse des Feuers', ['Brandgeschoss', 'Wurfgranate']], ['Geschosse der Luft', ['Nebelbombe', 'Blitzbombe']], ['Geschosse der Erde', ['Frostbombe', 'Explosivgranate']], ['Geschosse des Wassers', ['Säurebombe', 'Schmierbombe']]]},
  poisons: {power: 'Gifte herstellen', skill: 'Fingerfertigkeit', lab: true, type: 'poison', name: () => L('Make poisons', 'Gifte herstellen'), unit: () => L('vial(s)', 'Phiole(n)'),
    recipes: [['Gifte des Schmerzes', ['Einfaches Waffengift', 'Effektives Waffengift']], ['Gifte der Schwäche', ['Schwächegift', 'Schlafgift']], ['Gifte des Leidens', ['Feuergift', 'Wundgift']], ['Tödliche Gifte', ['Lotusgift', 'Gift des Erstarrens']]]},
  powder: {power: 'Schießpulver herstellen', skill: 'Handwerken', lab: false, type: 'missile', name: () => L('Make mighty powder', 'Mächtiges Schießpulver herstellen'), unit: () => L('unit(s)', 'Einheit(en)'),
    recipes: [[null, ['Mächtiges Schiesspulver']]]}
};
/** Another pack's craft. */
export const registerCraft = (key, def) => {
  CRAFTS[key] = def;
};

const rating = (actor, skill) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === skill)?.system?.value);
const has = (actor, power) => api().hasPower(actor, power);
const hasLab = (actor) => [...(actor?.items ?? [])].some((i) => /laborator|\blabor\b/i.test(i.name));
/** What this hunter can make with a craft. */
export const recipesOf = (actor, key) => (CRAFTS[key]?.recipes ?? []).filter(([effect]) => !effect || has(actor, effect)).flatMap(([, items]) => items);
export const craftsOf = (actor) => Object.keys(CRAFTS).filter((key) => has(actor, CRAFTS[key].power));
export const craftSkill = (key) => CRAFTS[key]?.skill ?? '';
export const craftNeedsLab = (key) => !!CRAFTS[key]?.lab;
export const craftLabel = (key) => CRAFTS[key]?.name() ?? key;
const lotsOf = (actor) => ({...(effectsOf(actor).find((e) => e.name === LOTS)?.lots ?? {})});
const saveLots = async (actor, lots) => {
  const left = Object.fromEntries(Object.entries(lots).filter(([, n]) => num(n) > 0));
  if (Object.keys(left).length) await addEffect(actor, LOTS, {lots: left, keep: true});
  else await removeEffect(actor, LOTS);
};

/** The rows of the downtime window: `{key, label, hint, why}`. */
export function craftRows(actor) {
  return craftsOf(actor).map((key) => {
    const c = CRAFTS[key];
    const list = recipesOf(actor, key);
    const why = rating(actor, c.skill) < 1 ? L(`needs a rating in ${displayName(c.skill)}`, `braucht einen Wert in ${displayName(c.skill)}`) : !list.length ? L('no recipe learnt yet', 'noch kein Rezept gelernt') : '';
    const lab = c.lab ? ` ${hasLab(actor) ? L('Laboratory: on the sheet.', 'Laboratorium: auf dem Bogen.') : L('Needs a laboratory – none on the sheet, so only where there is one to use.', 'Braucht ein Laboratorium – auf dem Bogen ist keines, also nur, wo eines zur Verfügung steht.')}` : '';
    return {key, label: `${c.name()} (${displayName(c.skill)})`, why,
      hint: `${L('Each success is one of', 'Jeder Erfolg ist eines von')}: ${list.map((n) => displayName(n)).join(', ') || '–'}.${lab}`};
  });
}

/**
 * A lot that was not made but handed out with the starting gear: `starter|elixirs,missiles` – free choice among the
 * hunter's recipes of the crafts named (of every craft when none is named).
 */
const STARTER = /^starter\|/;
const starterCrafts = (actor, key) => {
  const named = key.replace(STARTER, '').split(',').filter((k) => CRAFTS[k]);
  return named.length ? named : craftsOf(actor);
};
const lotRecipes = (actor, key) => (STARTER.test(key) ? [...new Set(starterCrafts(actor, key).flatMap((k) => recipesOf(actor, k)))] : recipesOf(actor, key));
const lotType = (actor, key, itemName) => (STARTER.test(key) ? CRAFTS[starterCrafts(actor, key).find((k) => recipesOf(actor, k).includes(itemName))]?.type ?? 'item' : CRAFTS[key]?.type);
const lotKnown = (key) => STARTER.test(key) || !!CRAFTS[key];

/** The units still to hand out, for the window: `{key, label, left, recipes}`. */
export function craftLots(actor) {
  return Object.entries(lotsOf(actor)).filter(([key, n]) => lotKnown(key) && num(n) > 0).map(([key, n]) => (STARTER.test(key)
    ? {key, label: L('Starting gear', 'Startausrüstung'), unit: L('consumable(s) of the starting gear', 'Verbrauchsmittel der Startausrüstung'), left: num(n), recipes: lotRecipes(actor, key)}
    : {key, label: CRAFTS[key].name(), unit: CRAFTS[key].unit(), left: num(n), recipes: recipesOf(actor, key)}));
}

/** Puts `n` of an item on a hunter's sheet: the count of an entry of that name goes up, else it is copied from a compendium. */
async function giveItem(actor, itemName, n, type) {
  const same = actor.items.find((i) => i.name === itemName && i.system?.quantity !== undefined);
  if (same) {
    await same.update({'system.quantity': num(same.system.quantity) + n});
    return;
  }
  let data = null;
  // the system's second-edition list first, then any other item compendium
  const packs = [...game.packs].filter((p) => p.documentName === 'Item').sort((a, b) => Number(b.collection === 'hexxen-1733.items-2e') - Number(a.collection === 'hexxen-1733.items-2e'));
  for (const pack of packs) {
    const entry = (await pack.getIndex()).find((e) => e.name === itemName);
    if (!entry) continue;
    data = (await pack.getDocument(entry._id)).toObject();
    break;
  }
  if (!data) data = {name: itemName, type, system: {}};
  delete data._id;
  data.system = {...(data.system ?? {}), quantity: n};
  await CONFIG.Item.documentClass.create(data, {parent: actor});
}

/** Downtime, on the GM's client: the test of a craft. With a single recipe the units go straight to the sheet. */
export async function crafted(actor, key, successes, notes) {
  const c = CRAFTS[key];
  if (!c) return;
  const n = Math.max(0, num(successes));
  const list = recipesOf(actor, key);
  const who = actorLabel(actor);
  if (n < 1 || !list.length) {
    notes.push(L(`${who} – ${c.name()}: nothing comes of it.`, `${who} – ${c.name()}: daraus wird nichts.`));
    return;
  }
  if (list.length === 1) {
    await giveItem(actor, list[0], n, c.type);
    notes.push(L(`${who} – ${c.name()}: ${n} × ${displayName(list[0])} on the sheet.`, `${who} – ${c.name()}: ${n} × ${displayName(list[0])} auf dem Bogen.`));
    return;
  }
  const lots = lotsOf(actor);
  lots[key] = num(lots[key]) + n;
  await saveLots(actor, lots);
  notes.push(L(`${who} – ${c.name()}: ${n} ${c.unit()} to choose in the downtime window (${list.map((x) => displayName(x)).join(', ')}).`, `${who} – ${c.name()}: ${n} ${c.unit()} im Freizeitfenster auszuwählen (${list.map((x) => displayName(x)).join(', ')}).`));
}

/** GM side of the window's "take" button. */
export async function handleCraft(data, user) {
  if (!isActiveGM()) return;
  try {
    const doc = await fromUuid(data.actorUuid);
    const actor = doc?.actor ?? doc;
    if (!actor || !isHunter(actor) || !(user?.isGM || actor.testUserPermission(user, 'OWNER'))) return;
    const lots = lotsOf(actor);
    const left = num(lots[data.craft]);
    if (!lotKnown(String(data.craft ?? '')) || left < 1) return;
    if (data.drop) {
      lots[data.craft] = 0;
      await saveLots(actor, lots);
      return;
    }
    const itemName = String(data.item ?? '');
    if (!lotRecipes(actor, data.craft).includes(itemName)) return;
    const n = Math.max(1, Math.min(left, num(data.n) || 1));
    let to = actor;
    if (data.toUuid && data.toUuid !== actor.uuid) {
      const other = await fromUuid(data.toUuid);
      if (other && isHunter(other.actor ?? other)) to = other.actor ?? other;
    }
    await giveItem(to, itemName, n, lotType(actor, data.craft, itemName));
    lots[data.craft] = left - n;
    await saveLots(actor, lots);
    await noteCard(`<div class="hxa-line"><i class="fas fa-flask"></i> ${esc(L(`${actorLabel(actor)}: ${n} × ${displayName(itemName)}${to.uuid !== actor.uuid ? ` for ${actorLabel(to)}` : ''} (${left - n} left to choose).`,
      `${actorLabel(actor)}: ${n} × ${displayName(itemName)}${to.uuid !== actor.uuid ? ` für ${actorLabel(to)}` : ''} (noch ${left - n} auszuwählen).`))}</div>`);
  } catch (e) {
    warn('craft failed', e);
  }
}

/** Who can be handed a freshly made thing. */
export const craftRecipients = (actor) => [actor, ...party().filter((h) => h.uuid !== actor.uuid)];

export function registerCrafting(apiRef) {
  apiRef.registerPower(LOTS, {});
  apiRef.crafting = {register: registerCraft, crafts: CRAFTS, recipesOf, craftsOf, lots: craftLots, give: giveItem};
}
