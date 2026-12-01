/**
 * Lasting effects one hunter's power puts on someone for the rest of a fight: an aura, a mark on an enemy, a bonus
 * for the whole group next round. They are kept in flags and show up as powers of their bearer, so they can carry
 * handlers like any other power. By convention their names start with "§".
 */
import {MODULE_ID} from './const.mjs';

export const effectsOf = (actor) => actor?.getFlag?.(MODULE_ID, 'effects') ?? [];
export const hasEffect = (actor, name) => effectsOf(actor).some((e) => e.name === name);
export const effectValue = (actor, name) => Number(effectsOf(actor).find((e) => e.name === name)?.value) || 0;

/** A resource the hunter cannot spend right now: an effect carries `locks: 'rage'` (Fluch des Versagens). */
export const lockedResource = (actor, key) => effectsOf(actor).some((e) => e.locks && e.locks === key);
/** A resource the hunter cannot gain right now: an effect carries `bars: 'ideen'` (Störung des Äthers). */
export const barredResource = (actor, key) => effectsOf(actor).some((e) => e.bars && e.bars === key);

/** States that show on the token: the effect's name and the status (registered in states.mjs) that stands for it. */
export const STATE_STATUS = {'§Unsichtbar': 'hxaUnseen', '§Gestalt': 'hxaShape'};

async function syncStatuses(actor) {
  if (typeof actor?.toggleStatusEffect !== 'function') return;
  for (const [effect, status] of Object.entries(STATE_STATUS)) {
    if (!CONFIG.statusEffects?.some((s) => s.id === status)) continue;
    const active = hasEffect(actor, effect);
    if (!!actor.statuses?.has(status) === active) continue;
    try {
      await actor.toggleStatusEffect(status, {active});
    } catch (e) { /* a token without a scene, a player's client: the icon is only decoration */ }
  }
}

export async function addEffect(actor, name, data = {}) {
  if (!actor) return;
  const list = effectsOf(actor).filter((e) => e.name !== name);
  list.push({name, ...data});
  await actor.setFlag(MODULE_ID, 'effects', list);
  if (name in STATE_STATUS) await syncStatuses(actor);
}

export async function removeEffect(actor, name) {
  if (!actor || !hasEffect(actor, name)) return;
  const entry = effectsOf(actor).find((e) => e.name === name);
  if (entry?.restore) await restore(actor, entry.restore);
  const list = effectsOf(actor).filter((e) => e.name !== name);
  if (list.length) await actor.setFlag(MODULE_ID, 'effects', list);
  else await actor.setFlag(MODULE_ID, 'effects', []); // unsetFlag leaves list flags on unlinked token actors
  if (name in STATE_STATUS) await syncStatuses(actor);
}

async function restore(actor, entry) {
  // a transformation changes several numbers at once
  if (Array.isArray(entry)) {
    for (const one of entry) await restore(actor, one);
    return;
  }
  const {path, delta, value} = entry;
  if (value !== undefined) {
    await actor.update({[path]: value});
    return;
  }
  const current = Number(foundry.utils.getProperty(actor, path)) || 0;
  await actor.update({[path]: current + (Number(delta) || 0)});
}

/** End of the fight: everything goes (unless marked `keep`), numbers an effect changed are put back. */
export async function clearEffects(actor) {
  const list = effectsOf(actor);
  if (!list.length) return;
  for (const entry of list) if (entry.restore && !entry.keep) await restore(actor, entry.restore);
  const kept = list.filter((e) => e.keep);
  if (kept.length === list.length) return;
  if (kept.length) await actor.setFlag(MODULE_ID, 'effects', kept);
  else await actor.setFlag(MODULE_ID, 'effects', []); // unsetFlag leaves list flags on unlinked token actors
  if (list.some((e) => e.name in STATE_STATUS)) await syncStatuses(actor);
}

/** Effects on everyone on the hunters' side, kept on the fight itself. `round` limits them to one round. */
export function combatEffects() {
  const combat = game.combat;
  if (!combat) return [];
  return (combat.getFlag(MODULE_ID, 'effects') ?? []).filter((e) => e.round === undefined || e.round === null || e.round === combat.round);
}

/** The environment effect Seelenlichtfänger is running: every use of construction points costs one more. */
export const kpSurcharge = () => (combatEffects().some((e) => e.name === '§Seelenlichtfänger') ? 1 : 0);

/** Rewrite the whole list of group effects: `change(list)` returns the new one. */
export async function updateCombatEffects(change) {
  const combat = game.combat;
  if (!combat) return;
  await combat.setFlag(MODULE_ID, 'effects', change([...(combat.getFlag(MODULE_ID, 'effects') ?? [])]));
}

export async function addCombatEffect(data) {
  const combat = game.combat;
  if (!combat) return;
  const list = (combat.getFlag(MODULE_ID, 'effects') ?? []).filter((e) => !(e.name === data.name && e.round === data.round));
  list.push(data);
  await combat.setFlag(MODULE_ID, 'effects', list);
}
