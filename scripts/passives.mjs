/**
 * Passive bonuses of upgrade effects (life points +2, initiative +1, Ideas +1, Coups +1), written to the sheet's
 * own bonus fields.
 *
 * The fields are shared with whatever a player typed in by hand, so the module only ever adds or takes away its own
 * share and remembers that share in a flag. The first time it meets a hunter it assumes the sheet is already right
 * and changes nothing; where a field then holds less than the powers give, the GM is told once. From then on
 * learning or losing an effect moves the field by the difference.
 *
 * Bonuses with a choice (Unikatkunde) and the skill bonuses stay with the player; the action panel lists them.
 */
import {MODULE_ID, setting, isActiveGM, warn} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {actorPowers} from './scripting.mjs';
import {passiveBonuses} from './powers/passive.mjs';
import {noteCard} from './chat.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

const FIELDS = {
  lep: {path: 'system.temp.lep-bonus', label: () => L('life points', 'Lebenspunkte')},
  ini: {path: 'system.temp.ini-bonus', label: () => L('initiative', 'Initiative')},
  ideen: {path: 'system.resources.ideenMaxMod', label: () => L('Ideas', 'Ideen')},
  coups: {path: 'system.resources.coupsMaxMod', label: () => 'Coups'}
};

/** Version of the remembered share: 2 counts powers by their original names (canon.mjs). */
const SHARE = 2;

const wanted = (actor) => {
  const p = passiveBonuses(actorPowers(actor));
  return {lep: num(p.lep), ini: num(p.ini), ideen: num(p.ideen), coups: num(p.coups), v: SHARE};
};

/** The share the module remembers for a hunter; none when it was counted the old way. */
const remembered = (actor) => {
  const had = actor.getFlag(MODULE_ID, 'passives');
  return had?.v === SHARE ? had : null;
};

/** Bring one hunter's bonus fields in line. Returns lines for the GM when a first look found the sheet short. */
export async function syncPassives(actor) {
  if (!isHunter(actor)) return [];
  const want = wanted(actor);
  const had = remembered(actor);
  if (!had) {
    await actor.setFlag(MODULE_ID, 'passives', want);
    return Object.entries(FIELDS).filter(([key, f]) => num(foundry.utils.getProperty(actor, f.path)) < want[key])
      .map(([key, f]) => `${f.label()}: ${L('sheet', 'Bogen')} +${num(foundry.utils.getProperty(actor, f.path))}, ${L('powers', 'Kräfte')} +${want[key]}`);
  }
  const update = {};
  for (const [key, f] of Object.entries(FIELDS)) {
    const delta = want[key] - num(had[key]);
    if (delta) update[f.path] = num(foundry.utils.getProperty(actor, f.path)) + delta;
  }
  if (!Object.keys(update).length) return [];
  await actor.update({...update, [`flags.${MODULE_ID}.passives`]: want});
  return [];
}

const pending = new Map();
function queue(actor) {
  if (!actor || !isHunter(actor) || !isActiveGM() || !setting('enabled') || !setting('autoPassives')) return;
  clearTimeout(pending.get(actor.uuid));
  pending.set(actor.uuid, setTimeout(() => {
    pending.delete(actor.uuid);
    syncPassives(actor).catch((e) => warn('passive bonuses failed', e));
  }, 400));
}

export function registerPassiveSettings() {
  game.settings.register(MODULE_ID, 'autoPassives', {name: 'HXA.settings.autoPassives.name', hint: 'HXA.settings.autoPassives.hint', scope: 'world', config: true, type: Boolean, default: true});
}

export async function registerPassives(api) {
  api.passives = {sync: syncPassives, wanted};
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, (item) => queue(item?.parent));
  if (!isActiveGM() || !setting('enabled') || !setting('autoPassives')) return;
  // first look at every hunter: nothing is changed, the GM hears where a sheet holds less than the powers give
  const rows = [];
  for (const actor of game.actors) {
    if (!isHunter(actor) || remembered(actor)) continue;
    try {
      const short = await syncPassives(actor);
      if (short.length) rows.push(`<div class="hxa-line"><strong>${foundry.utils.escapeHTML(actorLabel(actor))}</strong>: ${short.map((s) => foundry.utils.escapeHTML(s)).join(' · ')}</div>`);
    } catch (e) {
      warn('passive bonuses failed', e);
    }
  }
  if (rows.length) {
    await noteCard(`<header><i class="fas fa-plus"></i> ${L('Passive bonuses', 'Passive Boni')}</header><div class="hxa-line hxa-note">${L('From now on the module adds and removes these bonuses when an effect is learned or lost. These sheets hold less than their powers give – nothing was changed, check them once:', 'Ab jetzt trägt das Modul diese Boni ein und aus, sobald ein Effekt gelernt oder verloren wird. Diese Bögen enthalten weniger, als ihre Kräfte geben – geändert wurde nichts, bitte einmal prüfen:')}</div>${rows.join('')}`, {gmOnly: true});
  }
}
