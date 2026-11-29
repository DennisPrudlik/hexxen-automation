/** Round structure: Ini 0 processing, hex at the start of a fight and in Ini 0, timing triggers for scripts. */
import {MODULE_ID, DE, setting, t, esc, isActiveGM, warn} from './const.mjs';
import {ini0Damage, damageHunter, damageNpc, healNpc, reduceNpcInfluences, evalHunterFormula, INFLUENCES} from './rules.mjs';
import {isHunter, isNpc, isMob, influenceLevels, npcProfile, npcMaxLep, setInfluence, markDefeated, actorLabel} from './actor-io.mjs';
import {bloodDice, elixirDice} from './dice.mjs';
import {afterDefeat} from './defeat.mjs';
import {clearEffects, hasEffect, removeEffect, effectsOf} from './effects.mjs';
import {callTrigger} from './scripting.mjs';
import {noteCard} from './chat.mjs';

const num = (v) => Math.trunc(Number(v) || 0);

function fighters(combat) {
  const seen = new Set();
  const hunters = [];
  const npcs = [];
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (!actor || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    if (isHunter(actor)) hunters.push({actor, combatant: c});
    else if (isNpc(actor) && !c.defeated) npcs.push({actor, combatant: c});
  }
  return {hunters, npcs};
}

const isIni0 = (combatant) => !!combatant && !combatant.actor && combatant.name === DE.ini0;

/** The Ini 0 phase: persistent damage first, then reductions, then everything else. Hunters before enemies. */
export async function processIni0(combat, round = combat.round) {
  if (!isActiveGM() || !setting('enabled') || !setting('autoIni0')) return;
  if (combat.getFlag(MODULE_ID, 'ini0Round') === round) return;
  await combat.setFlag(MODULE_ID, 'ini0Round', round);
  const {hunters, npcs} = fighters(combat);
  const jz = Math.max(1, hunters.length);
  const lines = [];
  const reduceRows = [];

  // 0) powers that set something up before anything is counted (a lock on the leaders' shedding, for example)
  const opening = [];
  await callTrigger('ini0Start', [...hunters, ...npcs].map(({actor}) => ({actor, side: 'self'})), {combat, notes: opening});
  for (const n of opening) lines.push(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${esc(n)}</div>`);

  // 1) damage from outer and inner damage levels (pain damage)
  for (const {actor} of hunters) {
    const lv = influenceLevels(actor);
    const dmg = {amount: ini0Damage(lv.outerDamage, lv.innerDamage), levels: lv, notes: []};
    if (dmg.amount > 0) await callTrigger('ini0Damage', [{actor, side: 'self'}], {combat, dmg, notes: dmg.notes});
    const amount = Math.max(0, Math.trunc(Number(dmg.amount) || 0));
    for (const n of dmg.notes) lines.push(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(n)}</div>`);
    if (amount > 0) {
      const lep = num(actor.system.health?.value);
      const buffer = num(actor.system.power?.value);
      const r = damageHunter({lep, buffer, amount, damageType: 'pain', deepBuffer: hasEffect(actor, '§Letztes Aufbäumen')});
      await actor.update({'system.health.value': r.lep, 'system.power.value': r.buffer});
      const parts = [];
      if (r.bufferLost) parts.push(`${t('card.buffer')} −${r.bufferLost}`);
      if (r.lepLost) parts.push(`${t('card.lep')} ${lep} → <strong>${r.lep}</strong>`);
      lines.push(`<div class="hxa-line"><i class="fas fa-fire"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.damage', {value: amount})} · ${parts.join(' · ')}${r.status === 'critical' ? ` · ${t('card.critical')}` : ''}</div>`);
    }
  }
  const alive = [];
  for (const entry of npcs) {
    const {actor} = entry;
    const lv = influenceLevels(actor);
    // a trait may still change what the levels do to the creature (Variable Immunität)
    const dmg = {amount: ini0Damage(lv.outerDamage, lv.innerDamage), levels: lv, notes: []};
    if (dmg.amount > 0) await callTrigger('ini0Damage', [{actor, side: 'self'}], {combat, dmg, notes: dmg.notes});
    const amount = Math.max(0, Math.trunc(Number(dmg.amount) || 0));
    for (const n of dmg.notes) lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-circle-info"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(n)}</div>`);
    let defeated = false;
    if (amount > 0) {
      const max = npcMaxLep(actor);
      const r = damageNpc({wound: num(actor.system.health?.wound), max, amount});
      await actor.update({'system.health.wound': r.wound, 'system.health.value': r.value});
      defeated = r.defeated;
      lines.push(`<div class="hxa-line"><i class="fas fa-fire"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.damage', {value: amount})}${defeated ? ` · <i class="fas fa-skull"></i> ${t('card.defeated')}` : ''}</div>`);
      if (defeated && setting('markDefeated')) await markDefeated(actor, true);
      if (defeated) {
        for (const n of await afterDefeat(actor, {byDamage: true, notes: []})) lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-circle-info"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(n)}</div>`);
      }
    }
    if (!defeated) alive.push(entry);
  }

  // 2) reductions – hunters get a free reduction roll (buttons below), enemies shed levels
  for (const {actor} of hunters) {
    const lv = influenceLevels(actor);
    const buttons = Object.values(INFLUENCES).filter((inf) => lv[inf.key] > 0).map((inf) =>
      `<button type="button" data-hxa="reduce" data-actor="${actor.uuid}" data-influence="${inf.legacyKey}">${t(`influence.${inf.key}`)} ${lv[inf.key]}</button>`);
    if (buttons.length) reduceRows.push(`<div class="hxa-line"><strong>${esc(actorLabel(actor))}</strong></div><div class="hxa-buttons">${buttons.join('')}</div>`);
  }
  for (const {actor} of alive) {
    let lv = influenceLevels(actor);
    const profile = npcProfile(actor);
    const cleared = [];
    // puffer-fish poison: its inner damage cannot be shed in any way; a heart set on fire burns twice as long
    // … and an effect may lock influences for this one Ini 0 (`lockInfluences`, a harpooner's esprit stars)
    const oneTime = effectsOf(actor).filter((e) => Array.isArray(e.lockInfluences));
    const locked = [...new Set([...(hasEffect(actor, '§Kugelfischgift') ? ['innerDamage'] : []), ...oneTime.flatMap((e) => e.lockInfluences)])];
    const cost = hasEffect(actor, '§Herzfeuer') ? {innerDamage: 2} : {};
    for (const trait of profile.traits) {
      if (trait.type !== 'resistance') continue;
      for (const key of trait.influences ?? []) {
        if (lv[key] > 0 && !locked.includes(key)) {
          await setInfluence(actor, key, 0);
          cleared.push(t(`influence.${key}`));
        }
      }
    }
    if (cleared.length) {
      lines.push(`<div class="hxa-line"><i class="fas fa-shield"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.resistance', {list: cleared.join(', ')})}</div>`);
      lv = influenceLevels(actor);
    }
    const total = ['outerDamage', 'innerDamage', 'penaltyLevel'].reduce((sum, key) => sum + (locked.includes(key) ? 0 : lv[key]), 0);
    if (total > 0 && setting('npcBloodDie')) {
      const rolled = await bloodDice(1);
      const {levels, removed} = reduceNpcInfluences(lv, rolled, {locked, cost});
      for (const key of Object.keys(removed)) await setInfluence(actor, key, levels[key]);
      if (cost.innerDamage && levels.innerDamage < 1) await removeEffect(actor, '§Herzfeuer');
      const list = Object.entries(removed).map(([k, v]) => `${t(`influence.${k}`)} −${v}`).join(', ');
      lines.push(`<div class="hxa-line"><i class="fas fa-droplet"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.bloodDie', {value: rolled})}${list ? ` · ${list}` : ''}</div>`);
    }
    for (const e of oneTime) await removeEffect(actor, e.name);
    if (isMob(actor) && setting('mobDefeatAtThree')) {
      const now = influenceLevels(actor);
      if (now.outerDamage + now.innerDamage + now.penaltyLevel >= 3) {
        await markDefeated(actor, true);
        lines.push(`<div class="hxa-line"><i class="fas fa-skull"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.mobOverwhelmed')}</div>`);
        for (const n of await afterDefeat(actor, {byDamage: false, notes: []})) lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-circle-info"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(n)}</div>`);
      }
    }
  }

  // 3) other traits: hex growth, regeneration
  for (const {actor} of alive) {
    const profile = npcProfile(actor);
    for (const trait of profile.traits) {
      if (trait.type === 'hexGrowth' && hasEffect(actor, '§Hex-Wachstum verloren')) continue;
      if (trait.type === 'hexGrowth' && trait.ini0 && actor.type === 'npcLeader' && setting('autoHex')) {
        // growth per hunter who carries a mark that a pack keeps as an effect of that name
        const marked = trait.perHunterMark ? hunters.filter((h) => hasEffect(h.actor, `§${trait.perHunterMark}`)).length : 0;
        if (marked > 0) {
          const gain = (evalHunterFormula(trait.formula, jz) ?? 1) * marked;
          await actor.update({'system.hex': num(actor.system.hex) + gain});
          lines.push(`<div class="hxa-line hxa-gm"><i class="fas fa-hat-wizard"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.hex', {value: gain, total: num(actor.system.hex)})}</div>`);
          continue;
        }
        if (trait.conditional) {
          lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-hat-wizard"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(trait.text)}</div>`);
          continue;
        }
        let gain = evalHunterFormula(trait.formula, jz);
        if (trait.perHunterWith) {
          const count = hunters.filter((h) => influenceLevels(h.actor)[trait.perHunterWith] > 0).length;
          gain = (gain ?? 1) * count;
        }
        if (gain > 0) {
          await actor.update({'system.hex': num(actor.system.hex) + gain});
          lines.push(`<div class="hxa-line hxa-gm"><i class="fas fa-hat-wizard"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.hex', {value: gain, total: num(actor.system.hex)})}</div>`);
        }
      } else if (trait.type === 'regeneration' && hasEffect(actor, '§Silberkugel')) {
        lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-heart-crack"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.noRegeneration')}</div>`);
      } else if (trait.type === 'regeneration' && trait.ini0 && trait.conditional) {
        lines.push(`<div class="hxa-line hxa-gm hxa-note"><i class="fas fa-heart-pulse"></i> <strong>${esc(actorLabel(actor))}</strong>: ${esc(trait.text)}</div>`);
      } else if (trait.type === 'regeneration' && trait.ini0) {
        const amount = trait.dice ? (trait.dice === 'elixir' ? await elixirDice(1) : await bloodDice(1)) : evalHunterFormula(trait.formula, jz);
        const wound = num(actor.system.health?.wound);
        if (amount > 0 && wound > 0) {
          const healed = healNpc({wound, amount});
          await actor.update({'system.health.wound': healed.wound, 'system.health.value': npcMaxLep(actor) - healed.wound});
          lines.push(`<div class="hxa-line hxa-gm"><i class="fas fa-heart-pulse"></i> <strong>${esc(actorLabel(actor))}</strong>: ${t('ini0.regeneration', {value: healed.healed})}</div>`);
        }
      }
    }
  }

  const notes = [];
  await callTrigger('ini0', [...hunters, ...alive].map(({actor}) => ({actor, side: 'self'})), {combat, notes});
  for (const n of notes) lines.push(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${esc(n)}</div>`);

  let html = `<header><i class="fas fa-hourglass-end"></i> ${t('ini0.title', {round})}</header>`;
  html += lines.length ? lines.join('') : `<div class="hxa-line hxa-dim">${t('ini0.nothing')}</div>`;
  if (reduceRows.length) html += `<div class="hxa-line"><em>${t('ini0.reduceHint')}</em></div>${reduceRows.join('')}`;
  await noteCard(html, {flags: {ini0: true}});
}

async function onCombatStart(combat) {
  if (!isActiveGM() || !setting('enabled')) return;
  const {hunters, npcs} = fighters(combat);
  const jz = Math.max(1, hunters.length);
  if (setting('autoHex')) {
    const lines = [];
    for (const {actor} of npcs) {
      if (actor.type !== 'npcLeader' || num(actor.system.hex) > 0) continue;
      const trait = npcProfile(actor).traits.find((tr) => tr.type === 'hexStart');
      const start = trait ? evalHunterFormula(trait.formula, jz) : null;
      if (start > 0) {
        await actor.update({'system.hex': start});
        lines.push(`<div class="hxa-line"><strong>${esc(actorLabel(actor))}</strong>: ${t('combat.hexStart', {value: start})}</div>`);
      }
    }
    if (lines.length) await noteCard(`<header><i class="fas fa-hat-wizard"></i> ${t('combat.hexTitle')}</header>${lines.join('')}`, {gmOnly: true});
  }
  const notes = [];
  await callTrigger('combatStart', [...hunters, ...npcs].map(({actor}) => ({actor, side: 'self'})), {combat, notes});
  if (notes.length) await noteCard(`<header><i class="fas fa-flag"></i> ${t('combat.startTitle')}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`);
}

async function onTurnChange(combat, prior, current) {
  if (!isActiveGM() || !setting('enabled')) return;
  try {
    const roundChanged = Number(current?.round) > Number(prior?.round) && Number(prior?.round) >= 1;
    if (roundChanged) {
      // Ini 0 of the round that just ended, in case the tracker never stopped on it
      await processIni0(combat, prior.round);
      const {hunters, npcs} = fighters(combat);
      const notes = [];
      await callTrigger('roundStart', [...hunters, ...npcs].map(({actor}) => ({actor, side: 'self'})), {combat, notes});
      if (notes.length) await noteCard(`<header><i class="fas fa-rotate"></i> ${t('combat.roundTitle', {round: current.round})}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`);
      return;
    }
    if (isIni0(combat.combatant)) await processIni0(combat, combat.round);
  } catch (e) {
    warn('turn handling failed', e);
  }
}

async function onDeleteCombat(combat) {
  if (!isActiveGM() || !setting('enabled')) return;
  const {hunters, npcs} = fighters(combat);
  const notes = [];
  await callTrigger('combatEnd', [...hunters, ...npcs].map(({actor}) => ({actor, side: 'self'})), {combat, notes});
  if (notes.length) await noteCard(`<header><i class="fas fa-flag-checkered"></i> ${t('combat.endTitle')}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`);
  for (const c of combat.combatants) {
    try {
      if (c.actor) await clearEffects(c.actor);
    } catch (e) {
      warn('could not clear effects', e);
    }
  }
}

export function registerCombatHooks() {
  Hooks.on('combatStart', onCombatStart);
  Hooks.on('combatTurnChange', onTurnChange);
  Hooks.on('deleteCombat', onDeleteCombat);
}
