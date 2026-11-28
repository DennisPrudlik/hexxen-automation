/**
 * The attack workflow: recognise what a chat message is (attack, defence, comparative power, skill roll),
 * ask targets for their reaction, resolve, apply and report.
 *
 * Contexts are built on the client that creates the message (so that this user's targets are captured) and stored
 * in the message flags. Everything that changes actors runs on the active GM's client.
 */
import {MODULE_ID, DE, setting, t, warn, isActiveGM} from './const.mjs';
import {normalizeDamageType, mobSuccesses, resolveAttack, resolveOpposed, MAX_ATTACKS_PER_ROUND} from './rules.mjs';
import {parseAttack, parseOpposed, parseCost, plain} from './syntax.mjs';
import {isHunter, isNpc, isMob, readTarget, applyResult, applyAttackerEffects, revert, influenceLevels, npcProfile, actorLabel, markDefeated} from './actor-io.mjs';
import {bloodDice, elixirDice, janusPenalty, successesOf} from './dice.mjs';
import {callTrigger} from './scripting.mjs';
import {promptCard, resultCard, noteCard} from './chat.mjs';

const flag = (message) => message?.flags?.[MODULE_ID] ?? {};

/* -------------------------------------------- */
/*  Building contexts                           */
/* -------------------------------------------- */

function normalizeModelEffect(e) {
  const src = e?.enrichedEffect ?? e ?? {};
  const type = e?.type ?? src.type ?? 'custom';
  const out = {
    type,
    value: Number(src.value ?? 1) || 1,
    per: Number(src.valueDivider ?? 1) || 1,
    successBased: src.isSuccessBased !== false,
    onLepLoss: !!src.hpLoss,
    condition: src.additionalItem?.name ?? null,
    text: src.description || src.name || type
  };
  if (type === 'additionalDamage') {
    out.dice = /elixir/i.test(String(src.valueType ?? '')) ? 'elixir' : 'blood';
    out.successBased = false;
  }
  if (type === 'exploitWeakness') {
    const path = String(src.valueDefinition ?? src.valueReference ?? '');
    out.influence = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'].find((k) => path.includes(k)) ?? null;
    out.successBased = false;
  }
  if (['armorPenetration', 'ap0Boost', 'multiHits', 'cooldown', 'arcaneRefresh', 'hexCharge', 'mobAlly', 'mobEnemy', 'shove', 'custom'].includes(type)) {
    out.successBased = false;
  }
  if (type === 'mobAlly' || type === 'mobEnemy') {
    out.per = Number(src.valueDivider ?? src.value ?? 1) || 1;
    out.max = Number(src.valueMax ?? 5) || 5;
  }
  if (type === 'hexCharge') out.max = Number(src.valueMax ?? 5) || 5;
  if (type === 'arcaneRefresh') out.onLepLoss = true;
  return out;
}

function rangedFromSkill(name) {
  if (DE.ranged.includes(name)) return true;
  if (DE.melee.includes(name)) return false;
  return null;
}

function rangedFromCost(cost) {
  if (!cost) return null;
  const c = parseCost(cost);
  if (c.either) return null;
  if (c.ranged > 0 && c.melee === 0) return true;
  if (c.melee > 0 && c.ranged === 0) return false;
  return null;
}

function speakerActor(message) {
  try {
    return ChatMessage.getSpeakerActor(message.speaker) ?? null;
  } catch (e) {
    return null;
  }
}

function baseContext(actor, extra) {
  return {
    attackerUuid: actor?.uuid ?? null,
    attackerIsHunter: isHunter(actor),
    attackerIsMob: isMob(actor),
    ...extra
  };
}

/** Context from the text notation ("Angriff 9, Schaden 2 + …" / "10 gegen Aufmerksamkeit, …"). */
function contextFromText(actor, text, successes, hasRoll) {
  const attack = parseAttack(text);
  if (attack) {
    if (!attack.auto && !hasRoll) return null;
    const known = actor && isNpc(actor) ? npcProfile(actor).attacks.find((a) => a.name && a.name === attack.name) : null;
    return baseContext(actor, {
      kind: 'attack', name: attack.name ?? plain(text).slice(0, 40), auto: attack.auto,
      successes: attack.auto ? attack.successes : successes, baseDamage: attack.baseDamage,
      damageType: attack.damageType, ranged: rangedFromCost(known?.cost), effects: attack.effects
    });
  }
  if (!hasRoll) return null;
  const opposed = parseOpposed(text);
  if (opposed) {
    return baseContext(actor, {
      kind: 'opposed', name: opposed.name ?? opposed.skill, successes, skill: opposed.skill, effect: opposed.effect,
      opposedEffects: opposed.effects ?? [opposed.effect],
      hexCost: opposed.hexCost, perTarget: opposed.perTarget, scope: opposed.scope
    });
  }
  return null;
}

/** The system posts mob attacks with fixed successes as a card without a roll. Read it back from its markup. */
function contextFromAutoCard(message) {
  const content = String(message.content ?? '');
  if (!content.includes('hexxen-roll') || !content.includes('damage-total')) return null;
  const doc = new DOMParser().parseFromString(content, 'text/html');
  const successes = Number.parseInt(doc.querySelector('.success-value')?.textContent ?? '', 10);
  const baseText = doc.querySelector('.base-damage strong')?.textContent ?? '';
  const baseDamage = Number.parseInt(baseText.replace(/[^\d-]/g, ''), 10);
  if (!Number.isFinite(successes) || !Number.isFinite(baseDamage)) return null;
  const typeText = doc.querySelector('.base-damage')?.textContent ?? '';
  const name = doc.querySelector('.actor-name')?.textContent?.trim();
  let actor = speakerActor(message);
  if (!actor || (name && actor.name !== name)) {
    const controlled = canvas?.tokens?.controlled?.find((tk) => tk.actor?.name === name)?.actor;
    actor = controlled ?? canvas?.tokens?.placeables?.find((tk) => tk.actor?.name === name)?.actor ?? game.actors.getName(name) ?? actor;
  }
  const attack = actor?.system?.attacks?.find((a) => a.automaticSuccess && Number(a.attack) === successes && Number(a.baseDamage) === baseDamage);
  return baseContext(actor, {
    kind: 'attack', name: attack?.name ?? t('card.attack'), auto: true, successes, baseDamage,
    damageType: attack ? normalizeDamageType(attack.damageType) : (/\bSc\b/.test(typeText) ? 'pain' : (/\bGe\b/.test(typeText) ? 'mind' : 'normal')),
    ranged: attack ? attack.attackType === 'ranged' : null,
    effects: (attack?.extraDamageEffects ?? []).map(normalizeModelEffect),
    attackId: attack?.id ?? null
  });
}

/**
 * Work out what a message is. Returns null for everything the module does not handle.
 * Runs in preCreateChatMessage on the creating client.
 */
export function buildContext(message) {
  const roll = message.rolls?.[0];
  if (!roll) {
    const auto = contextFromAutoCard(message);
    if (auto) return auto;
    const actor = speakerActor(message);
    if (actor && isNpc(actor)) return contextFromText(actor, message.content, 0, false);
    return null;
  }
  const data = roll.data ?? {};
  const successes = successesOf(roll);
  let actor = null;
  try {
    actor = data.actorUuid ? fromUuidSync(data.actorUuid) : null;
  } catch (e) { /* compendium uuid */ }
  actor ??= speakerActor(message);
  if (!actor) return null;

  if (data.type === 'nscAttack' && data.attackId) {
    const attack = actor.system?.attacks?.find((a) => a.id === data.attackId);
    if (!attack) return null;
    return baseContext(actor, {
      kind: 'attack', name: attack.name, auto: false, successes, baseDamage: Number(attack.baseDamage) || 0,
      damageType: normalizeDamageType(attack.damageType), ranged: attack.attackType === 'ranged',
      effects: (attack.extraDamageEffects ?? []).map(normalizeModelEffect), attackId: attack.id
    });
  }
  if (data.type === 'enricher') {
    return contextFromText(actor, data.description ?? message.flavor ?? '', successes, true);
  }
  if (data.action) return null; // first aid, healing, rest, influence reduction: handled by the system
  if (data.type === 'combatSkill' && data.skillId) {
    const skill = actor.getSkillById?.(data.skillId) ?? actor.items?.get(data.skillId);
    if (!skill) return null;
    if (data.isDefense) {
      return baseContext(actor, {kind: 'defense', name: skill.name, successes, dodge: skill.name === DE.dodge});
    }
    return baseContext(actor, {
      kind: 'attack', name: skill.name, auto: false, successes, baseDamage: Number(skill.system?.schaden) || 0,
      damageType: 'normal', ranged: rangedFromSkill(skill.name), effects: [], skillId: skill.id
    });
  }
  if (data.type === 'skill' && data.skillId) {
    const skill = actor.getSkillById?.(data.skillId) ?? actor.items?.get(data.skillId);
    return baseContext(actor, {kind: 'skill', name: skill?.name ?? '', successes});
  }
  if (data.type === 'attribute') {
    return baseContext(actor, {kind: 'skill', name: data.attribute ?? '', successes, attribute: true});
  }
  return null;
}

/** Tokens the current user has targeted. */
export function currentTargets() {
  return [...(game.user?.targets ?? [])].map((tk) => tk.document?.uuid).filter(Boolean);
}

/* -------------------------------------------- */
/*  GM side                                     */
/* -------------------------------------------- */

async function resolveActor(uuid) {
  if (!uuid) return null;
  try {
    const doc = await fromUuid(uuid);
    return doc?.actor ?? doc ?? null;
  } catch (e) {
    return null;
  }
}

function whisperFor(actors) {
  if (setting('resultVisibility') !== 'gm') return undefined;
  const ids = new Set(game.users.filter((u) => u.isGM).map((u) => u.id));
  for (const actor of actors) {
    if (!actor) continue;
    for (const user of game.users) if (!user.isGM && actor.testUserPermission(user, 'OWNER')) ids.add(user.id);
  }
  return [...ids];
}

/** Penalty levels of an NPC attacker: mobs lose fixed successes, leaders roll Janus dice against themselves. */
async function adjustForPenalty(ctx, attacker) {
  if (ctx.adjusted || !attacker || isHunter(attacker)) return ctx;
  const levels = influenceLevels(attacker).penaltyLevel;
  ctx.adjusted = true;
  if (levels < 1) return ctx;
  if (ctx.auto) {
    const before = ctx.successes;
    ctx.successes = mobSuccesses(before, levels);
    ctx.penalty = {levels, lost: before - ctx.successes, fixed: true};
  } else {
    const lost = Math.min(ctx.successes, await janusPenalty(levels));
    ctx.successes -= lost;
    ctx.penalty = {levels, lost, fixed: false};
  }
  return ctx;
}

async function countAttack(attacker) {
  if (!setting('trackAttacks') || !game.combat?.started) return;
  const combatant = game.combat.combatants.find((c) => c.actor?.uuid === attacker.uuid);
  if (!combatant) return;
  const state = combatant.getFlag(MODULE_ID, 'attacks') ?? {};
  const count = state.round === game.combat.round ? (state.count ?? 0) + 1 : 1;
  await combatant.setFlag(MODULE_ID, 'attacks', {round: game.combat.round, count});
  if (count > MAX_ATTACKS_PER_ROUND) {
    await noteCard(t('note.tooManyAttacks', {name: actorLabel(attacker), count, max: MAX_ATTACKS_PER_ROUND}), {gmOnly: true});
  }
}

/** Entry point for every new message on the active GM's client. */
export async function handleCreated(message) {
  if (!setting('enabled') || !isActiveGM()) return;
  const f = flag(message);
  const ctx = f.ctx;
  if (!ctx) return;
  const attacker = await resolveActor(ctx.attackerUuid);

  if (ctx.kind === 'defense' || ctx.kind === 'skill') {
    await answerPrompt(message, ctx, attacker);
    return;
  }
  if (ctx.kind !== 'attack' && ctx.kind !== 'opposed') return;

  await adjustForPenalty(ctx, attacker);
  await callTrigger('preAttack', [{actor: attacker, side: 'attacker'}], {ctx, attackerActor: attacker, notes: []});
  await message.update({[`flags.${MODULE_ID}.ctx`]: ctx});
  if (ctx.kind === 'attack' && attacker && isHunter(attacker)) await countAttack(attacker);

  const targets = f.targets ?? [];
  if (!targets.length) return;
  if (isHunter(attacker) && !setting('autoApplyHunterAttacks')) return;
  await engage(message, ctx, attacker, targets);
}

/** Start the resolution of an attack or power against a list of token UUIDs. */
export async function engage(message, ctx, attacker, targetUuids) {
  const done = new Set(flag(message).engaged ?? []);
  const fresh = targetUuids.filter((u) => !done.has(u));
  if (!fresh.length) return;
  await message.update({[`flags.${MODULE_ID}.engaged`]: [...done, ...fresh]});

  if (ctx.kind === 'opposed' && ctx.hexCost > 0 && attacker?.type === 'npcLeader' && setting('autoHex')) {
    const cost = ctx.hexCost * (ctx.perTarget ? fresh.length : (done.size ? 0 : 1));
    const hex = Number(attacker.system.hex) || 0;
    if (cost > 0) {
      if (hex < cost) await noteCard(t('note.notEnoughHex', {name: actorLabel(attacker), cost, hex}), {gmOnly: true});
      await attacker.update({'system.hex': Math.max(0, hex - cost)});
    }
  }

  for (const uuid of fresh) {
    const targetActor = await resolveActor(uuid);
    if (!targetActor) continue;
    const reacts = isHunter(targetActor) && setting('promptDefense');
    if (ctx.kind === 'opposed') {
      if (isHunter(targetActor)) await createPrompt(message, ctx, attacker, targetActor, uuid, 'opposed');
      else await resolve(message, ctx, attacker, targetActor, {defense: 0});
    } else if (reacts && readTarget(targetActor).availableAp > 0) {
      await createPrompt(message, ctx, attacker, targetActor, uuid, 'defense');
    } else {
      await resolve(message, ctx, attacker, targetActor, {defense: 0, noAp: reacts});
    }
  }
}

async function createPrompt(message, ctx, attacker, targetActor, tokenUuid, kind) {
  const prompt = {
    kind, state: 'pending', sourceMessageId: message.id, ctx, targetActorUuid: targetActor.uuid, tokenUuid,
    created: Date.now(), armed: 0
  };
  await ChatMessage.create({
    content: promptCard({prompt, attacker, targetActor}),
    speaker: {alias: t('card.title')},
    whisper: whisperFor([targetActor, attacker]),
    flags: {[MODULE_ID]: {prompt}}
  });
}

function pendingPrompts(actorUuid, kind) {
  return game.messages.contents.filter((m) => {
    const p = flag(m).prompt;
    return p && p.state === 'pending' && p.targetActorUuid === actorUuid && (!kind || p.kind === kind);
  });
}

/** A defence or skill roll arrived: match it to the reaction it answers. */
async function answerPrompt(message, ctx, actor) {
  if (!actor) return;
  const kind = ctx.kind === 'defense' ? 'defense' : 'opposed';
  let candidates = pendingPrompts(actor.uuid, kind);
  if (kind === 'opposed') {
    const bySkill = candidates.filter((m) => flag(m).prompt.ctx.skill === ctx.name);
    candidates = bySkill.length ? bySkill : candidates.filter((m) => flag(m).prompt.armed > 0);
  }
  if (!candidates.length) return;
  const armed = candidates.filter((m) => flag(m).prompt.armed > 0).sort((a, b) => flag(b).prompt.armed - flag(a).prompt.armed);
  const promptMessage = armed[0] ?? candidates.sort((a, b) => flag(a).prompt.created - flag(b).prompt.created)[0];
  const prompt = flag(promptMessage).prompt;
  if (kind === 'defense' && prompt.ctx.ranged === true && !ctx.dodge) {
    await noteCard(t('note.noParryRanged', {name: actorLabel(actor)}), {gmOnly: false});
    return;
  }
  await closePrompt(promptMessage, {defense: ctx.successes, defenseName: ctx.name});
}

async function closePrompt(promptMessage, {defense = 0, defenseName = null} = {}) {
  const prompt = flag(promptMessage).prompt;
  if (!prompt || prompt.state !== 'pending') return;
  await promptMessage.update({[`flags.${MODULE_ID}.prompt.state`]: 'resolved', [`flags.${MODULE_ID}.prompt.defense`]: defense});
  const source = game.messages.get(prompt.sourceMessageId) ?? null;
  const attacker = await resolveActor(prompt.ctx.attackerUuid);
  const targetActor = await resolveActor(prompt.targetActorUuid);
  if (!targetActor) return;
  await resolve(source, prompt.ctx, attacker, targetActor, {defense, defenseName});
}

/** Work out and apply one attack or power against one target, then report it. */
export async function resolve(message, ctx, attacker, targetActor, {defense = 0, defenseName = null, noAp = false} = {}) {
  const target = readTarget(targetActor, {ranged: ctx.ranged});
  const notes = [];
  const attack = {
    successes: ctx.successes, baseDamage: ctx.baseDamage ?? 0, damageType: ctx.damageType ?? 'normal', ranged: ctx.ranged,
    effects: foundry.utils.deepClone(ctx.effects ?? []),
    attackerHex: Number(attacker?.system?.hex) || 0,
    mobCount: game.combat?.combatants.filter((c) => isMob(c.actor) && !c.defeated).length ?? 0
  };
  const opts = {defense, bonusDamage: 0, extraDice: {}};
  const parties = [{actor: attacker, side: 'attacker'}, {actor: targetActor, side: 'target'}];
  const shared = {ctx, attack, target, opts, notes, attackerActor: attacker, targetActor};
  await callTrigger('preDamage', parties, shared);

  let result;
  if (ctx.kind === 'opposed') {
    result = resolveOpposed({successes: attack.successes, effects: ctx.opposedEffects ?? [ctx.effect]}, target, opts.defense);
  } else {
    if (Math.max(0, attack.successes - opts.defense) > 0) {
      for (const [i, e] of attack.effects.entries()) {
        if (e.type !== 'additionalDamage') continue;
        opts.extraDice[i] = e.dice === 'elixir' ? await elixirDice(e.value) : await bloodDice(e.value);
      }
    }
    result = resolveAttack(attack, target, opts);
  }

  // condition items that came with a structured attack
  const conditionData = {};
  if (ctx.attackId && attacker?.system?.attacks) {
    const source = attacker.system.attacks.find((a) => a.id === ctx.attackId);
    for (const e of source?.extraDamageEffects ?? []) {
      const item = e.additionalItem;
      if (item?.name) conditionData[item.name] = foundry.utils.deepClone(item.toObject?.() ?? item);
    }
  }

  const undo = [];
  undo.push(await applyResult(targetActor, result, {conditionData}));
  undo.push(await applyAttackerEffects(attacker, result.attacker));
  if (isMob(targetActor) && setting('mobDefeatAtThree') && !result.target?.defeated) {
    const lv = influenceLevels(targetActor);
    if (lv.outerDamage + lv.innerDamage + lv.penaltyLevel >= 3) {
      if (await markDefeated(targetActor, true)) undo[0].defeated = true;
      notes.push(t('ini0.mobOverwhelmed'));
    }
  }
  shared.result = result;
  await callTrigger('postDamage', parties, shared);

  await ChatMessage.create({
    content: resultCard({ctx, attacker, targetActor, target, result, defenseName, noAp, notes, isOpposed: ctx.kind === 'opposed'}),
    speaker: {alias: t('card.title')},
    whisper: whisperFor([targetActor, attacker]),
    flags: {[MODULE_ID]: {result: {undo, undone: false, sourceMessageId: message?.id ?? null}}}
  });
  return result;
}

/* -------------------------------------------- */
/*  Requests from chat buttons (GM executes)    */
/* -------------------------------------------- */

export async function handleAction(action, data, userId) {
  if (!isActiveGM()) return;
  const user = game.users.get(userId);
  const allowed = (actor) => user?.isGM || (actor && actor.testUserPermission(user, 'OWNER'));
  switch (action) {
    case 'applyToTargets': {
      const message = game.messages.get(data.messageId);
      const ctx = flag(message).ctx;
      if (!message || !ctx) return;
      if (!(user?.isGM || message.author?.id === userId)) return;
      const attacker = await resolveActor(ctx.attackerUuid);
      await adjustForPenalty(ctx, attacker);
      await engage(message, ctx, attacker, data.targets ?? []);
      break;
    }
    case 'arm': {
      const message = game.messages.get(data.messageId);
      const prompt = flag(message).prompt;
      if (!prompt || prompt.state !== 'pending') return;
      if (!allowed(await resolveActor(prompt.targetActorUuid))) return;
      await message.update({[`flags.${MODULE_ID}.prompt.armed`]: Date.now()});
      break;
    }
    case 'noReaction': {
      const message = game.messages.get(data.messageId);
      const prompt = flag(message).prompt;
      if (!prompt || prompt.state !== 'pending') return;
      if (!allowed(await resolveActor(prompt.targetActorUuid))) return;
      await closePrompt(message, {defense: 0});
      break;
    }
    case 'undo': {
      if (!user?.isGM) return;
      const message = game.messages.get(data.messageId);
      const result = flag(message).result;
      if (!result || result.undone) return;
      for (const u of [...(result.undo ?? [])].reverse()) await revert(u);
      await message.update({[`flags.${MODULE_ID}.result.undone`]: true});
      break;
    }
    default:
      warn('unknown action', action);
  }
}
