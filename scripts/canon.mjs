/**
 * The original names of powers.
 *
 * Everything the module automates is found by the German name of a power. A sheet can hold other names: a player who
 * lets the browser translate the page ends up with "Powerful Blow" stored where the role says "Mächtiger Hieb",
 * because learning a power writes back what the page showed. The embedded id of a power stays the same from the
 * compendium to the sheet, so the roles and professions of the item compendia tell what a power is really called.
 *
 * The table is read once when the world is ready; until then, and for powers no compendium knows, the stored name is
 * used. Nothing on a sheet is changed.
 */
import {warn} from './const.mjs';

const byId = new Map();

/** The name a power has in its compendium, or the stored one. */
export function canonicalName(item) {
  const id = item?._id ?? item?.id;
  return (id && byId.get(id)) || item?.name;
}

/** A power under its original name; the item itself when the name is already right. */
export function canonical(item) {
  const name = canonicalName(item);
  if (!item || name === item.name) return item;
  return Object.create(item, {name: {value: name, enumerable: true}, storedName: {value: item.name, enumerable: true}});
}

export async function loadCanon() {
  for (const pack of game.packs.filter((p) => p.documentName === 'Item')) {
    try {
      const index = pack.index?.size ? pack.index : await pack.getIndex();
      if (!index.some((e) => e.type === 'role' || e.type === 'profession')) continue;
      for (const doc of await pack.getDocuments({type__in: ['role', 'profession']})) {
        for (const ability of doc.system?.abilities ?? []) {
          const id = ability._id ?? ability.id;
          if (id && !byId.has(id)) byId.set(id, ability.name);
          for (const effect of ability.system?.abilityEffects ?? []) {
            const eid = effect._id ?? effect.id;
            if (eid && !byId.has(eid)) byId.set(eid, effect.name);
          }
        }
      }
    } catch (e) {
      warn(`could not read the powers of ${pack.collection}`, e);
    }
  }
  return byId.size;
}

/** Learned powers of an actor whose stored name is not the original one: [[stored, original], …]. */
export function renamedPowers(actor) {
  const out = [];
  for (const item of actor?.items ?? []) {
    if (item.type !== 'role' && item.type !== 'profession') continue;
    for (const ability of item.system?.abilities ?? []) {
      for (const one of [ability, ...(ability.system?.abilityEffects ?? [])]) {
        if (one.system?.isEnabled === false) continue;
        const name = canonicalName(one);
        if (name !== one.name) out.push([one.name, name]);
      }
    }
  }
  return out;
}
