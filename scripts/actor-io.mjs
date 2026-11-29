/**
 * Reading combat-relevant state from HeXXen actors and writing results back.
 * Everything that touches the system's data paths lives here.
 */
import {MODULE_ID, DE, CONDITION_PACKS, setting, warn} from './const.mjs';
import {INFLUENCES, healNpc} from './rules.mjs';
import {parseNpcNotes} from './syntax.mjs';
import {displayName} from './translate.mjs';
import {hasEffect, effectsOf} from './effects.mjs';

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

export const isHunter = (actor) => !!actor && (actor.isHunter ?? ['character', 'character2e'].includes(actor.type));
export const isNpc = (actor) => !!actor && ['npcLeader', 'npcMob'].includes(actor.type);
export const isMob = (actor) => actor?.type === 'npcMob';

/** Sorbonnic prostheses (Handbuch der Sorbonnik): items on the sheet, counted by their quantity. */
export const PROSTHESES = ['Armprothese', 'Beinprothese'];
export function prostheses(actor, name = null) {
  let total = 0;
  for (const item of actor?.items ?? []) {
    if (name ? item.name !== name : !PROSTHESES.includes(item.name)) continue;
    total += Math.max(0, num(item.system?.quantity ?? 1, 1));
  }
  return Math.min(name ? 2 : 4, total);
}

/** The system's influence descriptor, needed for actor.updateInfluence(). */
export function influenceConfig(type) {
  const base = INFLUENCES[type];
  if (!base) return null;
  const ids = CONFIG.ActiveEffect.documentClass?.ID ?? {};
  const effectId = ids[base.legacyKey.toUpperCase()] ?? `hexxen1733${base.legacyKey}00`;
  return {
    key: base.key, legacyKey: base.legacyKey, path: `system.influences.${base.key}`,
    legacyPath: `system.resources.${base.legacyKey}`, effectId
  };
}

export function influenceLevels(actor) {
  const out = {};
  for (const inf of Object.values(INFLUENCES)) {
    out[inf.key] = isHunter(actor) ? num(actor.system.resources?.[inf.legacyKey]) : num(actor.system.influences?.[inf.key]);
  }
  return out;
}

/** Number of hunters in the running fight ("Jz"). */
export function hunterCount() {
  const n = game.combat?.combatants.filter((c) => isHunter(c.actor)).length ?? 0;
  return n > 0 ? n : Math.max(1, game.users.filter((u) => !u.isGM && u.character).length);
}

export function npcMaxLep(actor) {
  if (actor.type === 'npcLeader') return num(actor.lepMaxTotal ?? actor.system.health?.max);
  return num(actor.npcLepMax ?? actor.system.health?.max);
}

const notesCache = new Map();

/** Attacks, powers and traits written in the NPC's notes (parsed once per text). */
export function npcProfile(actor) {
  const notes = actor?.system?.notes ?? '';
  const key = actor?.uuid;
  const cached = notesCache.get(key);
  if (cached && cached.notes === notes) return withLentTraits(actor, cached.profile);
  const profile = parseNpcNotes(notes);
  // Traits can also be stored by the module itself (flag), e.g. set by a content pack.
  const extra = actor?.getFlag?.(MODULE_ID, 'traits');
  if (Array.isArray(extra)) profile.traits.push(...extra);
  notesCache.set(key, {notes, profile});
  return withLentTraits(actor, profile);
}

/**
 * A hunter power can make a creature vulnerable for a while: the effects "§Anfällig" (one attack) and
 * "§Fluch der Anfälligkeit" (until Ini 0) read as traits, and so does any effect with `lent: true` and a `text`.
 */
function withLentTraits(actor, profile) {
  const lent = effectsOf(actor).filter((e) => (e.name === '§Anfällig' || e.name === '§Fluch der Anfälligkeit' || e.lent) && e.text);
  if (!lent.length) return profile;
  return {...profile, traits: [...profile.traits, ...lent.map((e) => ({name: `Anfällig: ${e.text}`, text: String(e.text), type: 'text'}))]};
}

/**
 * Snapshot of everything the rules need to know about a target.
 * @param {Actor} actor
 * @param {{ranged?: boolean|null}} options
 */
export function readTarget(actor, {ranged = null, weapon = false} = {}) {
  const influences = influenceLevels(actor);
  if (isHunter(actor)) {
    const res = actor.system.resources ?? {};
    return {
      isHunter: true,
      armor: num(actor.protectionTotal ?? (num(actor.system.temp?.pw) + num(actor.system.temp?.protectionMod))),
      lep: num(actor.system.health?.value),
      buffer: num(actor.system.power?.value),
      // Letztes Aufbäumen: buffer life points keep working below 0
      deepBuffer: hasEffect(actor, '§Letztes Aufbäumen'),
      availableAp: num(actor.availableAp ?? actor.system.encounter?.ap?.remaining),
      maxAp: num(actor.maxAp, 5),
      influences,
      resources: {
        coups: num(res.coups), ideen: num(res.ideen), ambition: num(res.ambition), segnungen: num(res.segnungen),
        quintessenz: num(res.quintessenz), rage: num(res.rage)
      },
      reduction: 0,
      immunities: []
    };
  }
  const profile = npcProfile(actor);
  let reduction = 0;
  const immunities = [];
  for (const trait of profile.traits) {
    if (trait.type === 'defenseAdvantage') {
      const applies = trait.mode === 'all' || (trait.mode === 'ranged' && ranged === true) || (trait.mode === 'melee' && ranged === false);
      if (applies) reduction += num(trait.value);
    } else if (trait.type === 'immunity') {
      immunities.push(...(trait.influences ?? []));
    } else if (trait.type === 'ethereal' && !hasEffect(actor, '§Geisterbann') && !hasEffect(actor, '§Geisterfalle')) {
      // half in this world: weapons do less, lasting influences do nothing
      if (weapon) reduction += num(trait.value);
      immunities.push('outerDamage', 'innerDamage', 'penaltyLevel', 'impediment');
    }
  }
  return {
    isHunter: false,
    armor: actor.type === 'npcLeader' ? num(actor.system.armorValue) : 0,
    wound: num(actor.system.health?.wound),
    maxLep: npcMaxLep(actor),
    availableAp: 0,
    maxAp: 0,
    influences,
    resources: {},
    reduction: hasEffect(actor, '§Ausgetrieben') ? 0 : reduction,
    // constructs that shrug off pain damage altogether (Geheimnisse der Sorbonnik)
    painImmune: !hasEffect(actor, '§Ausgetrieben') && profile.traits.some((tr) => /^(schmerzimmunität|pain immunity)/i.test(tr.name)),
    // bewitched water lifts immunities for a while; a ward (Schutzzauber) or an anchored construct adds one
    immunities: hasEffect(actor, '§Verhextes Wasser') || hasEffect(actor, '§Ausgetrieben') ? [] : [...immunities, ...effectsOf(actor).filter((e) => ['§Schutzzauber', '§Verankert', '§Variable Immunität'].includes(e.name) && e.value).map((e) => String(e.value))]
  };
}

async function findCondition(name) {
  for (const id of CONDITION_PACKS) {
    const pack = game.packs.get(id);
    if (!pack) continue;
    const entry = pack.index.find((e) => e.name === name);
    if (entry) return (await pack.getDocument(entry._id))?.toObject() ?? null;
  }
  return game.items.find((i) => i.type === 'state' && i.name === name)?.toObject() ?? null;
}

/**
 * Write a resolved result (from rules.resolveAttack / resolveOpposed) to the target.
 * @returns {object} what is needed to undo it
 */
export async function applyResult(actor, result, {conditionData = {}} = {}) {
  const undo = {actorUuid: actor.uuid, update: {}, influences: {}, items: [], defeated: false};
  if (!result?.hit || !result.target) return undo;
  const update = {};
  if (isHunter(actor)) {
    const lep = num(actor.system.health?.value);
    const buffer = num(actor.system.power?.value);
    if (result.target.lep !== lep) {
      undo.update['system.health.value'] = lep;
      update['system.health.value'] = result.target.lep;
    }
    if (result.target.buffer !== buffer) {
      undo.update['system.power.value'] = buffer;
      update['system.power.value'] = result.target.buffer;
    }
    if (result.apLost > 0) {
      const ap = num(actor.system.encounter?.ap?.remaining);
      undo.update['system.encounter.ap.remaining'] = ap;
      update['system.encounter.ap.remaining'] = Math.max(0, ap - result.apLost);
    }
    for (const [key, change] of Object.entries(result.resources ?? {})) {
      if (change.to === change.from) continue;
      undo.update[`system.resources.${key}`] = change.from;
      update[`system.resources.${key}`] = change.to;
    }
  } else {
    const wound = num(actor.system.health?.wound);
    if (result.target.wound !== wound) {
      undo.update['system.health.wound'] = wound;
      undo.update['system.health.value'] = actor.system.health?.value ?? null;
      update['system.health.wound'] = result.target.wound;
      update['system.health.value'] = result.target.value;
    }
  }
  if (Object.keys(update).length) await actor.update(update);
  undo.applied = {...update};

  for (const [type, change] of Object.entries(result.influences ?? {})) {
    if (change.to === change.from) continue;
    undo.influences[type] = change.from;
    (undo.influencesApplied ??= {})[type] = change.to;
    await setInfluence(actor, type, change.to);
  }

  if (isHunter(actor) && setting('applyConditions')) {
    for (const cond of result.conditions ?? []) {
      if (!result.influences?.[cond.influence]?.gained) continue;
      if (actor.items.some((i) => i.type === 'state' && i.name === cond.name)) continue;
      const data = conditionData[cond.name] ?? await findCondition(cond.name);
      if (!data) continue;
      delete data._id;
      try {
        const created = await Item.create(data, {parent: actor});
        if (created?.id) undo.items.push(created.id);
      } catch (e) {
        warn('could not add condition', cond.name, e);
      }
    }
  }

  if (!isHunter(actor) && result.target.defeated && setting('markDefeated')) {
    undo.defeated = await markDefeated(actor, true);
  }
  return undo;
}

export async function setInfluence(actor, type, level) {
  const cfg = influenceConfig(type);
  if (!cfg) return;
  if (type === 'impediment' && !isHunter(actor)) return;
  if (typeof actor.updateInfluence === 'function') return actor.updateInfluence(cfg, level);
  return actor.update({[isHunter(actor) ? cfg.legacyPath : cfg.path]: level});
}

export async function markDefeated(actor, active) {
  let changed = false;
  try {
    const token = actor.token ?? actor.getActiveTokens(true, true)[0];
    const combatant = game.combat?.combatants.find((c) => (token && c.tokenId === token.id) || (!token && c.actorId === actor.id));
    if (combatant && combatant.defeated !== active) {
      await combatant.update({defeated: active});
      changed = true;
    }
    if (typeof actor.toggleStatusEffect === 'function' && actor.statuses?.has('dead') !== active) {
      await actor.toggleStatusEffect('dead', {active, overlay: true});
      changed = true;
    }
  } catch (e) {
    warn('could not mark as defeated', e);
  }
  return changed;
}

/** What an attack does to the attacker itself: blood healing and arcane surge. */
export async function applyAttackerEffects(attacker, effects) {
  const undo = {actorUuid: attacker?.uuid, update: {}, influences: {}, items: []};
  if (!attacker || !effects) return undo;
  const update = {};
  if (effects.heal > 0) {
    if (isHunter(attacker)) {
      const lep = num(attacker.system.health?.value);
      const max = num(attacker.system.health?.max, lep);
      const to = Math.min(Math.max(max, lep), lep + effects.heal);
      if (to !== lep) {
        undo.update['system.health.value'] = lep;
        update['system.health.value'] = to;
      }
    } else {
      const wound = num(attacker.system.health?.wound);
      const healed = healNpc({wound, amount: effects.heal});
      if (healed.wound !== wound) {
        undo.update['system.health.wound'] = wound;
        undo.update['system.health.value'] = attacker.system.health?.value ?? null;
        update['system.health.wound'] = healed.wound;
        update['system.health.value'] = npcMaxLep(attacker) - healed.wound;
      }
    }
  }
  if (effects.hex > 0 && attacker.type === 'npcLeader') {
    const hex = num(attacker.system.hex);
    undo.update['system.hex'] = hex;
    update['system.hex'] = hex + effects.hex;
  }
  if (Object.keys(update).length) await attacker.update(update);
  undo.applied = {...update};
  return undo;
}

/** Revert what applyResult / applyAttackerEffects did. */
export async function revert(undo) {
  if (!undo?.actorUuid) return;
  const actor = await fromUuid(undo.actorUuid);
  if (!actor) return;
  // numbers go back by what was changed, not to what they were: damage dealt in between stays
  // (message flags store dotted keys as nested objects, so both forms are flattened first)
  const before = foundry.utils.flattenObject(undo.update ?? {});
  const applied = foundry.utils.flattenObject(undo.applied ?? {});
  const back = {};
  for (const [path, old] of Object.entries(before)) {
    const current = foundry.utils.getProperty(actor, path);
    back[path] = [old, applied[path], current].every((v) => typeof v === 'number' && Number.isFinite(v)) ? current - (applied[path] - old) : old;
  }
  if (Object.keys(back).length) await actor.update(back);
  for (const [type, level] of Object.entries(undo.influences ?? {})) {
    const to = undo.influencesApplied?.[type];
    const current = influenceLevels(actor)[type];
    await setInfluence(actor, type, typeof to === 'number' ? Math.max(0, current - (to - level)) : level);
  }
  const ids = (undo.items ?? []).filter((id) => actor.items.has(id));
  if (ids.length) await actor.deleteEmbeddedDocuments('Item', ids);
  if (undo.defeated) await markDefeated(actor, false);
}

/** Label for an actor in chat cards: token name first, translated where a translation exists. */
export function actorLabel(actor) {
  const name = actor?.token?.name ?? actor?.getActiveTokens?.(true, true)?.[0]?.name ?? actor?.name ?? '?';
  return displayName(name);
}

/** Weapon skills a hunter can parry with, and the dodge skill. */
export function defenseOptions(actor) {
  const skills = actor.items.filter((i) => i.type === 'skill' && i.system?.type === 'weapon');
  const dodge = skills.find((s) => s.name === DE.dodge) ?? null;
  const parry = skills.filter((s) => DE.melee.includes(s.name) && (s.system.equipped || num(s.system.value) > 0));
  return {dodge, parry};
}
