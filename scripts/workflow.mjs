/**
 * The attack workflow: recognise what a chat message is (attack, defence, comparative power, skill roll),
 * ask targets for their reaction, resolve, apply and report.
 *
 * Contexts are built on the client that creates the message (so that this user's targets are captured) and stored
 * in the message flags. Everything that changes actors runs on the active GM's client.
 */
import {MODULE_ID, DE, setting, t, esc, warn, isActiveGM, skillNames} from './const.mjs';
import {displayName} from './translate.mjs';
import {normalizeDamageType, mobSuccesses, resolveAttack, resolveOpposed, MAX_ATTACKS_PER_ROUND} from './rules.mjs';
import {parseAttack, parseOpposed, parseCost, plain} from './syntax.mjs';
import {isHunter, isNpc, isMob, readTarget, applyResult, applyAttackerEffects, revert, influenceLevels, npcProfile, actorLabel, markDefeated} from './actor-io.mjs';
import {bloodDice, elixirDice, janusPenalty, successesOf, espritOf, facesOf} from './dice.mjs';
import {callTrigger, collect, powerHandlers, baseName} from './scripting.mjs';
import {beforeDefeat, afterDefeat} from './defeat.mjs';
import {consumeRoll, handleAct} from './actions.mjs';
import {hasEffect, kpSurcharge, effectsOf, addEffect, removeEffect, lockedResource} from './effects.mjs';
import {takePending} from './dialog.mjs';
import {promptCard, resultCard, powerCard, noteCard} from './chat.mjs';
import {takeSaddleDodge} from './riding.mjs';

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

/**
 * The system posts what is clicked in a sheet's text ("[[/hc …]]", "[[/hex …]]") with the default speaker, which is
 * the selected token or the user's own character, not the creature whose sheet was clicked. Remember the sheet.
 */
let lastClick = null;
let trackingClicks = false;
export function registerEnricherTracking() {
  if (trackingClicks) return;
  trackingClicks = true;
  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a.hex-chat, a.hex-roll');
    if (!link) return;
    lastClick = null;
    const el = link.closest('.application, .app');
    if (!el) return;
    const app = foundry.applications.instances.get(el.id) ?? Object.values(ui.windows ?? {}).find((w) => (w.element?.[0] ?? w.element) === el);
    const doc = app?.document ?? app?.actor ?? app?.object ?? null;
    const actor = doc?.documentName === 'Actor' ? doc : (doc?.actor ?? null);
    if (actor?.documentName === 'Actor') lastClick = {actor, time: Date.now(), chat: link.classList.contains('hex-chat'), message: link.dataset.message ?? ''};
  }, true);
}

/** The actor whose sheet text produced this message, if a link in a sheet was clicked just now. */
export function clickedActor(message) {
  if (!lastClick || Date.now() - lastClick.time > 60000) return null;
  if (lastClick.chat) return String(message?.content ?? '') === lastClick.message ? lastClick.actor : null;
  return message?.rolls?.[0]?.data?.type === 'enricher' ? lastClick.actor : null;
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
      opposedEffects: opposed.effects ?? [opposed.effect], rider: opposed.rider ?? null,
      hexCost: opposed.hexCost, perTarget: opposed.perTarget, scope: opposed.scope
    });
  }
  return null;
}

/** An action power without a roll ("Blutmagie: Lep − (Jz x 2), erhalte Jz Hex"), posted from an NPC's notes. */
function contextFromPower(actor, content) {
  const text = plain(content);
  const m = text.match(/^([^:]{2,60}):\s*(.+)$/s);
  if (!m) return null;
  const name = m[1].trim();
  const profile = npcProfile(actor);
  const known = profile.powers.some((p) => p.name === name) || powerHandlers(name).length || powerHandlers(baseName(name)).length;
  if (!known) return null;
  return baseContext(actor, {kind: 'power', name, text: m[2].trim()});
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
  const ctx = contextOf(message);
  const roll = message.rolls?.[0];
  // what the HeXXen dice showed, for powers that roll some of them again
  if (ctx && roll) {
    ctx.faces = facesOf(roll);
    ctx.pool = ctx.faces.raven + ctx.faces.esprit + ctx.faces.blank;
  }
  return ctx;
}

function contextOf(message) {
  const roll = message.rolls?.[0];
  if (!roll) {
    const auto = contextFromAutoCard(message);
    if (auto) return auto;
    const actor = clickedActor(message) ?? speakerActor(message);
    if (actor && isNpc(actor)) return contextFromText(actor, message.content, 0, false) ?? contextFromPower(actor, message.content);
    return null;
  }
  const data = roll.data ?? {};
  const successes = successesOf(roll);
  let actor = clickedActor(message);
  try {
    actor ??= data.actorUuid ? fromUuidSync(data.actorUuid) : null;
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
    const ctx = data.isDefense
      ? baseContext(actor, {kind: 'defense', name: skill.name, successes, dodge: skill.name === DE.dodge})
      : baseContext(actor, {
        kind: 'attack', name: skill.name, auto: false, successes, baseDamage: Number(skill.system?.schaden) || 0,
        damageType: 'normal', ranged: rangedFromSkill(skill.name), effects: [], skillId: skill.id
      });
    return enrichHunterRoll(ctx, actor, roll, skill);
  }
  if (data.type === 'skill' && data.skillId) {
    const skill = actor.getSkillById?.(data.skillId) ?? actor.items?.get(data.skillId);
    // a rider's dodge is an Akrobatik test asked for by the defence card
    if (skill?.name === 'Akrobatik' && takeSaddleDodge(actor)) {
      return enrichHunterRoll(baseContext(actor, {kind: 'defense', name: skill.name, successes, dodge: true}), actor, roll, skill);
    }
    return enrichHunterRoll(baseContext(actor, {kind: 'skill', name: skill?.name ?? '', successes}), actor, roll, skill);
  }
  if (data.type === 'attribute') {
    return baseContext(actor, {kind: 'skill', name: data.attribute ?? '', successes, attribute: true});
  }
  return null;
}

/**
 * Add what only the rolling client knows: the choices made in the roll dialog and the esprit stars. Then let the
 * hunter's powers look at the roll (postRoll) – they may raise the successes or attach riders and notes.
 */
function enrichHunterRoll(ctx, actor, roll, skill) {
  if (!isHunter(actor)) return ctx;
  ctx.esprit = espritOf(roll);
  ctx.apCost = Number(skill?.system?.ap) || 0;
  ctx.notes = [];
  ctx.extra = {};
  if (ctx.kind === 'attack' && [...(game.user?.targets ?? [])].some((tk) => hasEffect(tk.actor, '§Markierung'))) ctx.extra.threshold = 3;
  const dialog = takePending(actor.uuid, skill?.id);
  if (dialog) {
    ctx.dialog = {mode: dialog.mode, focused: dialog.focused, insidious: dialog.insidious, options: dialog.options, costs: dialog.costs};
    if (dialog.mode === 'parry') ctx.apCost = 1;
  } else {
    ctx.dialog = {mode: ctx.kind === 'defense' ? (ctx.dodge ? 'dodge' : 'parry') : ctx.kind, focused: false, insidious: false, options: {}, costs: {}};
  }
  const full = successesOf(roll, 1);
  collect('rollSetup', actor, {ctx, roll, skill, skillName: skill?.name ?? '', dialog: ctx.dialog});
  collect('postRoll', actor, {
    ctx, roll, skill, skillName: skill?.name ?? '', esprit: ctx.esprit, dialog: ctx.dialog, chosen: ctx.dialog.options,
    /** every esprit star counts as a success (esprit powers) */
    useEsprit: (label) => {
      // stars a power added on top of the rolled ones (doubling) count one success each
      const total = full + Math.max(0, Math.trunc(Number(ctx.extra?.espritBonus) || 0));
      if (ctx.espritUsed || ctx.esprit < 1 || total <= ctx.successes) return false;
      ctx.notes.push(`${displayName(label)}: ${ctx.esprit} esprit, +${total - ctx.successes}`);
      ctx.successes = total;
      ctx.espritUsed = true;
      return true;
    }
  });
  return ctx;
}

/** Pay what the chosen dialog options cost (runs on the rolling client, which owns the actor). */
export function payDialogCosts(ctx) {
  const costs = ctx?.dialog?.costs;
  if (!costs || !Object.keys(costs).length) return;
  let actor = null;
  try {
    actor = fromUuidSync(ctx.attackerUuid);
  } catch (e) { /* ignore */ }
  if (!actor?.isOwner) return;
  const update = {};
  for (const [key, n] of Object.entries(costs)) {
    if (!n) continue;
    if (key === 'ap') {
      const ap = Number(actor.system.encounter?.ap?.remaining) || 0;
      update['system.encounter.ap.remaining'] = Math.max(0, ap - n);
    } else {
      const have = Number(actor.system.resources?.[key]) || 0;
      update[`system.resources.${key}`] = Math.max(0, have - n);
    }
  }
  if (Object.keys(update).length) actor.update(update);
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
    const strict = setting('strictRules');
    await noteCard(t(strict ? 'note.attackRefused' : 'note.tooManyAttacks', {name: actorLabel(attacker), count, max: MAX_ATTACKS_PER_ROUND}), {gmOnly: !strict});
    return strict;
  }
  return false;
}

/** Entry point for every new message on the active GM's client. */
export async function handleCreated(message) {
  if (!setting('enabled') || !isActiveGM()) return;
  const f = flag(message);
  const ctx = f.ctx;
  if (!ctx) return;
  const attacker = await resolveActor(ctx.attackerUuid);

  // every roll of a hunter: powers that watch tests (a Loa's Quintessence, a bonus that is used up by one test)
  if (attacker && isHunter(attacker) && ['skill', 'attack', 'defense'].includes(ctx.kind)) {
    const seen = [];
    await callTrigger('rolled', [{actor: attacker, side: 'self'}], {ctx, notes: seen});
    if (seen.length) await noteCard(seen.map((n) => `<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${esc(n)}</div>`).join(''));
  }

  // a roll that belongs to an action started from the action panel
  if (attacker && isHunter(attacker) && (ctx.kind === 'skill' || ctx.kind === 'attack') && await consumeRoll(attacker, ctx)) return;

  if (ctx.kind === 'defense' || ctx.kind === 'skill') {
    await answerPrompt(message, ctx, attacker);
    return;
  }
  if (ctx.kind === 'power') {
    await offerPower(message, ctx, attacker);
    return;
  }
  if (ctx.kind !== 'attack' && ctx.kind !== 'opposed') return;

  await adjustForPenalty(ctx, attacker);
  ctx.notes ??= [];
  ctx.extra ??= {};
  await callTrigger('preAttack', [{actor: attacker, side: 'attacker'}], {ctx, attackerActor: attacker, notes: []});
  await message.update({[`flags.${MODULE_ID}.ctx`]: ctx});
  // with the strict rules on, an attack past the limit is not applied (the roll card's button still applies it)
  if (ctx.kind === 'attack' && attacker && isHunter(attacker) && await countAttack(attacker)) return;

  const targets = f.targets ?? [];
  if (!targets.length) return;
  if (isHunter(attacker) && !setting('autoApplyHunterAttacks')) return;
  await engage(message, ctx, attacker, targets);
}

/** A card with what the GM can do with an action power that needs no roll: pay its Hex, apply its effect. */
async function offerPower(message, ctx, actor) {
  if (!actor) return;
  const reactions = [];
  const names = [...new Set([ctx.name, baseName(ctx.name)])];
  // a transformation without a handler of its own goes to the general one (states.mjs)
  if (/^(Verwandlung|Transformation)\b/i.test(String(ctx.name ?? ''))) names.push('§Verwandlung');
  for (const power of names) {
    for (const h of powerHandlers(power)) {
      if (typeof h.uses !== 'function') continue;
      let value = null;
      try {
        value = h.uses({actor, name: ctx.name, text: ctx.text, ctx, api: game.modules.get(MODULE_ID).api});
      } catch (e) {
        warn(`power "${power}" (uses) failed`, e);
      }
      for (const r of (Array.isArray(value) ? value : [value]).filter(Boolean)) {
        reactions.push({power, id: r.id ?? power, label: r.label ?? power, cost: r.cost ?? {}, max: r.max ?? 1, used: 0, side: 'attacker', hint: r.hint ?? '', keep: true});
      }
    }
    if (reactions.length) break;
  }
  if (!reactions.length) {
    // nothing scripted: at least take the Hex the text asks for
    const hex = String(ctx.text).match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*Hex(?:\s+(pro Ziel|per target|pro Schadensstufe|pro Runde))?/i);
    if (!hex || actor.type !== 'npcLeader') return;
    reactions.push({power: '*', id: 'pay', label: t('button.payHex', {value: Number(hex[1])}), cost: {hex: Number(hex[1])},
      max: hex[2] ? Math.max(1, Math.floor(Number(hex[2]) / Number(hex[1]))) : (hex[3] ? 6 : 1), used: 0, side: 'attacker', hint: '', keep: true});
  }
  await ChatMessage.create({
    content: powerCard({ctx, actor, reactions}),
    speaker: {alias: t('card.title')},
    whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
    flags: {[MODULE_ID]: {result: {undo: [], undone: false, sourceMessageId: message?.id ?? null, isPower: true,
      summary: {attackerUuid: actor.uuid, targetUuid: null, power: ctx.name, text: ctx.text}, reactions}}}
  });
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
      if (hex > 0) await hexSpent(attacker, Math.min(hex, cost));
    }
  }

  for (const uuid of fresh) {
    const targetActor = await resolveActor(uuid);
    if (!targetActor) continue;
    const reacts = isHunter(targetActor) && setting('promptDefense');
    if (ctx.kind === 'opposed') {
      if (isHunter(targetActor)) await createPrompt(message, ctx, attacker, targetActor, uuid, 'opposed');
      else await resolve(message, ctx, attacker, targetActor, {defense: 0});
    } else if (reacts && !ctx.extra?.noDefense && readTarget(targetActor).availableAp > 0) {
      await createPrompt(message, ctx, attacker, targetActor, uuid, 'defense');
    } else {
      // `ctx.extra.noDefense` (set in a `preAttack` handler): an attack nobody can parry or dodge
      await resolve(message, ctx, attacker, targetActor, {defense: 0, noAp: reacts && !ctx.extra?.noDefense});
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
    const bySkill = candidates.filter((m) => skillNames(flag(m).prompt.ctx.skill).includes(ctx.name));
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
  // some powers win a comparative test by one success whatever the enemy rolled
  const defense = kind === 'opposed' && ctx.extra?.winOpposed ? Math.max(Number(ctx.successes) || 0, (Number(prompt.ctx.successes) || 0) + 1) : ctx.successes;
  await closePrompt(promptMessage, {defense, defenseName: ctx.name, defenseCtx: ctx});
}

async function closePrompt(promptMessage, {defense = 0, defenseName = null, defenseCtx = null} = {}) {
  const prompt = flag(promptMessage).prompt;
  if (!prompt || prompt.state !== 'pending') return;
  await promptMessage.update({[`flags.${MODULE_ID}.prompt.state`]: 'resolved', [`flags.${MODULE_ID}.prompt.defense`]: defense});
  const source = game.messages.get(prompt.sourceMessageId) ?? null;
  const attacker = await resolveActor(prompt.ctx.attackerUuid);
  const targetActor = await resolveActor(prompt.targetActorUuid);
  if (!targetActor) return;
  await resolve(source, prompt.ctx, attacker, targetActor, {defense, defenseName, defenseCtx});
}

/** Work out and apply one attack or power against one target, then report it. */
/** Names of the free-text riders of an attack, as "+Name": packs register handlers for them under that name. */
function riderNames(ctx) {
  const names = (ctx.effects ?? []).filter((e) => e?.type === 'custom')
    .map((e) => String(e.text ?? e.name ?? '').replace(/^\+\s*/, '').replace(/\s*\([\s\S]*$/, '').trim()).filter(Boolean);
  // a condition that comes with a rider ("äußerer Schaden (je 2, Leichenstarre)") answers by its name too
  // … and so does the condition of a comparative power ("1 Malusstufe (Schläfrigkeit) pro Differenzerfolg")
  const conditions = [...(ctx.effects ?? []), ...(ctx.kind === 'opposed' ? (ctx.opposedEffects ?? [ctx.effect]) : [])]
    .map((e) => String(e?.condition ?? '').trim()).filter(Boolean);
  return [...new Set([...names, ...conditions].map((n) => `+${n}`))];
}

export async function resolve(message, ctx, attacker, targetActor, {defense = 0, defenseName = null, defenseCtx = null, noAp = false} = {}) {
  // every attack or power gets an id that stays the same when its result is worked out again
  ctx.extra ??= {};
  ctx.extra.id ??= foundry.utils.randomID();
  // a vulnerability lent for one attack (effect "§Anfällig"): it belongs to the first attack that meets it and is
  // still there when that attack is worked out again, but gone for the next one
  const lent = ctx.kind === 'attack' ? effectsOf(targetActor).find((e) => e.name === '§Anfällig') : null;
  if (lent) {
    ctx.extra ??= {};
    if (!lent.lentId) {
      ctx.extra.lentId = foundry.utils.randomID();
      await addEffect(targetActor, '§Anfällig', {text: lent.text, lentId: ctx.extra.lentId});
    } else if (ctx.extra.lentId !== lent.lentId) {
      await removeEffect(targetActor, '§Anfällig');
    }
  }
  const target = readTarget(targetActor, {ranged: ctx.ranged, weapon: ctx.kind === 'attack'});
  const notes = [...(ctx.notes ?? [])];
  const attack = {
    successes: ctx.successes, baseDamage: ctx.baseDamage ?? 0, damageType: ctx.damageType ?? 'normal', ranged: ctx.ranged,
    effects: foundry.utils.deepClone(ctx.effects ?? []),
    attackerHex: Number(attacker?.system?.hex) || 0,
    mobCount: game.combat?.combatants.filter((c) => isMob(c.actor) && !c.defeated).length ?? 0
  };
  const opts = {defense, defenseName, defenseCtx, bonusDamage: 0, extraDice: {}};
  for (const n of defenseCtx?.notes ?? []) notes.push(n);
  // an enemy's power answers by its name even when the creature's notes do not list it
  const named = attacker && !isHunter(attacker) && ctx.name ? [...new Set([ctx.name, baseName(ctx.name)])] : [];
  // so do the riders of its attack that the engine does not know: handlers registered as "+Name"
  const riders = attacker && !isHunter(attacker) ? riderNames(ctx) : [];
  const parties = [{actor: attacker, side: 'attacker', also: [...named, ...riders]}, {actor: targetActor, side: 'target'}];
  // `first(key)`: true once per attack, also when the result is worked out again after a reaction. For side effects
  // on someone other than the target, which taking the result back does not undo.
  const fired = new Set(ctx.extra?.fired ?? []);
  const first = (key) => {
    if (fired.has(key)) return false;
    fired.add(key);
    ctx.extra = {...(ctx.extra ?? {}), fired: [...fired]};
    return true;
  };
  const shared = {ctx, attack, target, opts, notes, attackerActor: attacker, targetActor, first};
  await callTrigger('preDamage', parties, shared);
  if (ctx.extra?.failed) attack.successes = 0;
  // changes asked for when a result is worked out again
  const mods = ctx.extra?.mods ?? {};
  if (mods.ignoreArmor) target.armor = 0;
  if (mods.targetArmor) target.armor = Math.max(0, (Number(target.armor) || 0) + Number(mods.targetArmor));
  if (mods.ignoreReduction) target.reduction = 0;
  if (mods.stripEffects) attack.effects = [];
  if (mods.bonusDamage) opts.bonusDamage += Number(mods.bonusDamage);
  // Schmerzimmunität: pain damage does nothing at all, and neither do its side effects
  const painful = ctx.kind === 'opposed' ? (ctx.opposedEffects ?? [ctx.effect]).some((e) => e?.type === 'pain') : attack.damageType === 'pain';
  const painImmune = !!target.painImmune && painful && !mods.painToNormal;
  if (painImmune) {
    attack.effects = [];
    attack.baseDamage = 0;
    opts.bonusDamage = -9999;
    notes.push(t('card.painImmune'));
  }
  if (mods.damageType && ctx.kind === 'attack') attack.damageType = mods.damageType;
  // pain damage turned into ordinary damage: the target's armour counts after all
  if (mods.painToNormal) {
    if (attack.damageType === 'pain') attack.damageType = 'normal';
    target.painArmor = (Number(target.painArmor) || 0) + (Number(target.armor) || 0);
  }
  const allies = standingBy(attacker, targetActor);

  let result;
  if (ctx.kind === 'opposed') {
    // damage dice of a power ("1 blood die of pain damage for every 2 successes") are rolled here
    const net = Math.max(0, attack.successes - opts.defense);
    const effects = [];
    for (const e of (painImmune ? [] : (ctx.opposedEffects ?? [ctx.effect]))) {
      if (!e?.dice) {
        effects.push(e);
        continue;
      }
      const count = Math.floor(net / Math.max(1, Number(e.per) || 1)) * Math.max(1, Number(e.value) || 1);
      if (count < 1) continue;
      const rolled = e.dice === 'elixir' ? await elixirDice(count) : await bloodDice(count);
      effects.push({...e, dice: null, value: rolled, per: 1, successBased: false});
    }
    result = resolveOpposed({successes: attack.successes, effects}, target, opts.defense);
    if (result.hit && ctx.rider) notes.push(ctx.rider);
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
  await callTrigger('allyPostDamage', allies.map((actor) => ({actor, side: 'ally'})), shared);

  // the enemy is down: a trait may still save it; otherwise the powers that answer a defeat run
  let fizzled = null;
  const defeated = !isHunter(targetActor) && (!!result.target?.defeated || !!undo[0]?.defeated);
  if (defeated) {
    const info = {ctx, byDamage: !!result.target?.defeated, attackerActor: attacker, result};
    fizzled = await beforeDefeat(targetActor, info);
    if (fizzled) {
      for (const u of [...undo].reverse()) await revert(u);
      // saved, but only just: the power that saved it says how much life is left
      if (info.leave !== undefined) {
        const max = readTarget(targetActor).maxLep;
        if (max > info.leave) await targetActor.update({'system.health.wound': max - info.leave, 'system.health.value': info.leave});
      }
      if (typeof fizzled === 'string') notes.push(fizzled);
    } else {
      await afterDefeat(targetActor, {...info, notes});
    }
  }

  // reactions both sides may still use (buttons on the result card)
  const summary = {
    total: result.total ?? 0, lepLost: result.target?.lepLost ?? 0, bufferLost: result.target?.bufferLost ?? 0,
    influences: Object.fromEntries(Object.entries(result.influences ?? {}).map(([k, v]) => [k, v.gained])),
    hit: result.hit, net: result.net, attack: result.attackSuccesses, defense: result.defenseSuccesses,
    ranged: ctx.ranged ?? null, opposed: ctx.kind === 'opposed', defended: !!defenseName, defenseName: defenseName ?? null,
    damageType: ctx.kind === 'opposed' ? (result.damageType ?? 'pain') : (attack.damageType ?? ctx.damageType ?? 'normal'),
    defeated: defeated && !fizzled,
    attackerUuid: attacker?.uuid ?? null, targetUuid: targetActor.uuid, attackerIsMob: isMob(attacker)
  };
  const reactions = [];
  const spent = new Set(ctx.extra?.spent ?? []);
  const gather = (actor, side, trigger) => {
    if (!actor || fizzled) return;
    for (const {power, value} of collect(trigger, actor, {side, ctx, result, summary, attackerActor: attacker, targetActor, defenseCtx})) {
      for (const r of Array.isArray(value) ? value : [value]) {
        if (!r || spent.has(r.id ?? power)) continue;
        reactions.push({power, id: r.id ?? power, label: r.label ?? power, cost: r.cost ?? {}, max: r.max ?? 1, used: 0, side, hint: r.hint ?? '', gm: !isHunter(actor),
          actorUuid: actor.uuid, who: side === 'ally' ? actorLabel(actor) : null});
      }
    }
  };
  gather(targetActor, 'target', 'reactions');
  gather(attacker, 'attacker', 'attackerReactions');
  // buttons of free-text riders ("+Sturmangriff")
  if (attacker && !fizzled) {
    for (const power of riders) {
      for (const h of powerHandlers(power)) {
        if (typeof h.attackerReactions !== 'function') continue;
        let value = null;
        try {
          value = h.attackerReactions({actor: attacker, side: 'attacker', ctx, result, summary, attackerActor: attacker, targetActor, power, api: game.modules.get(MODULE_ID).api});
        } catch (e) {
          warn(`rider "${power}" (attackerReactions) failed`, e);
        }
        for (const r of (Array.isArray(value) ? value : [value]).filter(Boolean)) {
          if (spent.has(r.id ?? power)) continue;
          reactions.push({power, id: r.id ?? power, label: r.label ?? power, cost: r.cost ?? {}, max: r.max ?? 1, used: 0, side: 'attacker', hint: r.hint ?? '', gm: true, actorUuid: attacker.uuid, who: null});
        }
      }
    }
  }
  for (const ally of allies) gather(ally, 'ally', 'allyReactions');
  await ChatMessage.create({
    content: resultCard({ctx, attacker, targetActor, target, result, defenseName, noAp, notes, isOpposed: ctx.kind === 'opposed', reactions}),
    speaker: {alias: t('card.title')},
    whisper: whisperFor([targetActor, attacker, ...allies.filter((a) => reactions.some((r) => r.actorUuid === a.uuid))]),
    flags: {[MODULE_ID]: {result: {undo: fizzled ? [] : undo, undone: !!fizzled, sourceMessageId: message?.id ?? null, summary, reactions,
      ctx, defense: opts.defense, defenseName, defenseCtx, noAp}}}
  });
  return result;
}

/** An enemy paid Hex: powers of the hunters may answer (trigger `hexSpent`, the spender is `args.spender`). */
export async function hexSpent(spender, amount = 0) {
  const notes = [];
  // the spender's own bookkeeping (charges that were paid as Hex)
  await callTrigger('hexPaid', [{actor: spender, side: 'self'}], {amount: Number(amount) || 0, notes});
  await callTrigger('hexSpent', standingBy(null, null).map((actor) => ({actor, side: 'ally'})), {spender, amount: Number(amount) || 0, notes});
  if (notes.length) await noteCard(notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join(''));
}

/** Hunters in the fight (or on the scene) who neither attack nor are attacked. */
function standingBy(attacker, targetActor) {
  const out = [];
  const add = (actor) => {
    if (actor && isHunter(actor) && actor.uuid !== attacker?.uuid && actor.uuid !== targetActor?.uuid && !out.some((a) => a.uuid === actor.uuid)) out.push(actor);
  };
  if (game.combat) for (const c of game.combat.combatants) add(c.actor);
  else for (const tk of canvas?.scene?.tokens ?? []) add(tk.actor);
  return out;
}

/**
 * Take a result back and resolve the same attack again with changed numbers (a trait that adds a success after the
 * fact, an enemy that buys a success with Hex). The defence that was rolled is kept.
 */
export async function reresolve(message, mods = {}) {
  const stored = flag(message).result;
  if (!stored?.ctx) return null;
  if (!stored.undone) {
    for (const u of [...(stored.undo ?? [])].reverse()) await revert(u);
    await message.update({[`flags.${MODULE_ID}.result.undone`]: true});
  }
  const ctx = foundry.utils.deepClone(stored.ctx);
  ctx.extra ??= {};
  // what was already used on the old card is not offered a second time
  ctx.extra.spent = [...new Set([...(ctx.extra.spent ?? []), ...(mods.spent ?? []), ...(stored.reactions ?? []).filter((r) => r.used > 0).map((r) => r.id)])];
  if (mods.successes !== undefined && mods.successes !== null) {
    ctx.successes = Number(mods.successes) || 0;
    // an attack that a reaction made fail stays failed: bonuses added on the way do not bring it back
    if (ctx.successes <= 0) ctx.extra.failed = true;
    else delete ctx.extra.failed;
  }
  if (mods.successesDelta) ctx.successes = (Number(ctx.successes) || 0) + Number(mods.successesDelta);
  // rerolled dice: the new faces replace the old ones, on the attacker's side or the defender's
  if (mods.faces) ctx.faces = mods.faces;
  if (mods.extra) Object.assign(ctx.extra, mods.extra);
  const defenseCtx = stored.defenseCtx ? foundry.utils.deepClone(stored.defenseCtx) : null;
  if (defenseCtx && mods.defenseFaces) defenseCtx.faces = mods.defenseFaces;
  const defense = Math.max(0, (Number(stored.defense) || 0) + (Number(mods.defenseDelta) || 0));
  if (mods.baseDamageDelta) ctx.baseDamage = (Number(ctx.baseDamage) || 0) + Number(mods.baseDamageDelta);
  if (mods.note) ctx.notes = [...(ctx.notes ?? []), mods.note];
  if (mods.mods) {
    const before = ctx.extra.mods ?? {};
    ctx.extra.mods = {...before, ...mods.mods};
    // numbers from several reactions add up instead of replacing each other
    for (const key of ['bonusDamage', 'targetArmor']) {
      if (mods.mods[key] !== undefined && before[key] !== undefined) ctx.extra.mods[key] = Number(before[key]) + Number(mods.mods[key]);
    }
  }
  const attacker = await resolveActor(stored.summary?.attackerUuid);
  const targetActor = await resolveActor(stored.summary?.targetUuid);
  if (!targetActor) return null;
  return resolve(game.messages.get(stored.sourceMessageId) ?? null, ctx, attacker, targetActor,
    {defense, defenseName: stored.defenseName ?? null, defenseCtx, noAp: !!stored.noAp});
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
    case 'react': {
      const message = game.messages.get(data.messageId);
      const result = flag(message).result;
      const reaction = result?.reactions?.[data.index];
      if (!reaction || (result.undone && !reaction.keep)) return;
      const side = reaction.side ?? 'target';
      const targetActor = await resolveActor(result.summary?.targetUuid);
      const attackerActor = await resolveActor(result.summary?.attackerUuid);
      const actor = reaction.actorUuid ? await resolveActor(reaction.actorUuid) : (side === 'attacker' ? attackerActor : targetActor);
      if (!actor || !allowed(actor)) return;
      if (reaction.used >= (reaction.max ?? 1)) return;
      const res = actor.system.resources ?? {};
      const have = (key) => (key === 'hex' ? Number(actor.system.hex) || 0 : (key === 'ap' ? Number(actor.availableAp) || 0 : (lockedResource(actor, key) ? 0 : Number(res[key]) || 0)));
      const cost = {...(reaction.cost ?? {})};
      if (cost.kp > 0 && isHunter(actor)) cost.kp += kpSurcharge();
      for (const [key, n] of Object.entries(cost)) {
        if (have(key) < n) {
          await noteCard(t('note.cannotPay', {name: actorLabel(actor), power: displayName(reaction.power === '*' ? reaction.label : reaction.power)}), {gmOnly: !isHunter(actor)});
          return;
        }
      }
      const update = {};
      for (const [key, n] of Object.entries(cost)) {
        if (key === 'hex') update['system.hex'] = have('hex') - n;
        else if (key === 'ap') update['system.encounter.ap.remaining'] = Math.max(0, (Number(actor.system.encounter?.ap?.remaining) || 0) - n);
        else update[`system.resources.${key}`] = (Number(res[key]) || 0) - n;
      }
      if (Object.keys(update).length) await actor.update(update);
      if (Number(cost.hex) > 0) await hexSpent(actor, Number(cost.hex));
      const reactions = foundry.utils.deepClone(result.reactions);
      reactions[data.index].used = (reactions[data.index].used ?? 0) + 1;
      await message.update({[`flags.${MODULE_ID}.result.reactions`]: reactions});
      const notes = [];
      const targets = [];
      for (const uuid of data.targets ?? []) {
        const a = await resolveActor(uuid);
        if (a) targets.push(a);
      }
      for (const h of powerHandlers(reaction.power)) {
        if (typeof h.react !== 'function') continue;
        try {
          await h.react({
            id: reaction.id, actor, side, targetActor, attackerActor, targets, summary: result.summary, ctx: result.ctx ?? null, defenseCtx: result.defenseCtx ?? null,
            text: result.summary?.text ?? '', name: result.summary?.power ?? reaction.power, notes,
            api: game.modules.get(MODULE_ID).api, used: reactions[data.index].used, message, reresolve: (mods) => reresolve(message, mods)
          });
        } catch (e) {
          warn(`reaction "${reaction.power}" failed`, e);
        }
      }
      const title = reaction.power === '*' ? `${displayName(result.summary?.power ?? '')}: ${reaction.label}` : displayName(reaction.label);
      if (!notes.length && !isHunter(actor) && reaction.power !== '*') break;
      await noteCard(`<header><i class="fas fa-bolt"></i> ${esc(actorLabel(actor))}: ${esc(title)}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`,
        {gmOnly: !isHunter(actor) && !notes.length});
      break;
    }
    case 'act':
      await handleAct(data, user);
      break;
    case 'money': {
      const {handleMoney} = await import('./money.mjs');
      await handleMoney(data, user);
      break;
    }
    case 'sea': {
      const {handleSea} = await import('./sea.mjs');
      await handleSea(data, user);
      break;
    }
    case 'craft': {
      const {handleCraft} = await import('./crafting.mjs');
      await handleCraft(data, user);
      break;
    }
    case 'toll': {
      const {handleToll} = await import('./afflictions.mjs');
      await handleToll(data, user);
      break;
    }
    default:
      warn('unknown action', action);
  }
}
