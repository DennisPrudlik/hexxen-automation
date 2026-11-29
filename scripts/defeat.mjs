/**
 * What happens around the defeat of an enemy.
 *
 *   beforeDefeat   a power may prevent the defeat (shield guard, mob resistance): call args.prevent(reason);
 *                  args.prevent(reason, {leave: 1}) also says how many life points the creature is left with
 *   defeated       the enemy is down: explosions, hordes moving up, creatures that rise from the body …
 *   enemyDefeated  the same moment, for the powers of whoever brought the enemy down
 *   enemyFallen    the same moment, for the powers of every hunter in the fight
 *
 * Both run on the active GM's client. `byDamage` tells whether life points ran out (true) or a hunter power took
 * the enemy out of the fight without dealing damage (false).
 */
import {esc} from './const.mjs';
import {callTrigger} from './scripting.mjs';
import {noteCard} from './chat.mjs';
import {actorLabel, markDefeated, isHunter} from './actor-io.mjs';

/** Returns the reason the defeat does not happen, or null. */
export async function beforeDefeat(actor, info = {}) {
  const state = {reason: null};
  await callTrigger('beforeDefeat', [{actor, side: 'self'}], {
    byDamage: true, ...info, targetActor: actor, notes: info.notes ?? [],
    prevent: (reason, {leave = null} = {}) => {
      state.reason ??= reason || true;
      if (leave !== null) state.leave = Math.max(0, Math.trunc(Number(leave) || 0));
    }
  });
  // the caller reads this from the object it passed in
  if (state.reason && state.leave !== undefined) info.leave = state.leave;
  return state.reason;
}

/** Run the powers that react to a defeat. Notes are posted to the GM unless the caller collects them itself. */
export async function afterDefeat(actor, info = {}) {
  const own = !info.notes;
  const notes = info.notes ?? [];
  await callTrigger('defeated', [{actor, side: 'self'}], {byDamage: true, ...info, targetActor: actor, notes});
  // powers of the one who brought the enemy down
  if (info.attackerActor) await callTrigger('enemyDefeated', [{actor: info.attackerActor, side: 'attacker'}], {byDamage: true, ...info, targetActor: actor, notes});
  // powers that feed on any enemy's fall, whoever struck the blow
  if (!isHunter(actor)) {
    const hunters = [...(game.combat?.combatants ?? [])].map((c) => c.actor).filter((a) => isHunter(a));
    if (hunters.length) await callTrigger('enemyFallen', hunters.map((h) => ({actor: h, side: 'ally'})), {byDamage: true, ...info, targetActor: actor, notes});
  }
  if (own && notes.length) {
    await noteCard(`<header><i class="fas fa-skull"></i> ${esc(actorLabel(actor))}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`, {gmOnly: true});
  }
  return notes;
}

/**
 * A hunter power takes a mob out of the fight without dealing damage. Returns true when the mob is defeated and
 * false when one of its traits saved it.
 */
export async function defeatMob(actor, {source = '', attackerActor = null} = {}) {
  if (!actor) return false;
  const reason = await beforeDefeat(actor, {byDamage: false, attackerActor, source});
  if (reason) {
    await noteCard(`<div class="hxa-line"><i class="fas fa-shield"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(reason === true ? '' : reason)}</div>`);
    return false;
  }
  await markDefeated(actor, true);
  await afterDefeat(actor, {byDamage: false, attackerActor, source});
  return true;
}
