/**
 * HeXXen 1733 – Automation
 * Add-on for the official "hexxen-1733" system: targeted attacks, reactions, armour, damage, riders, persistent
 * influences, the Ini 0 phase, scripted powers and an English display layer.
 *
 * Licensed under the GNU General Public License v3.0 or later. HeXXen 1733 is a trademark of Ulisses Spiele.
 * This module contains no rule texts; it works with the content of the system and the modules you own.
 */
import {MODULE_ID, SYSTEM_ID, setting, t, log, warn} from './const.mjs';
import * as rules from './rules.mjs';
import * as syntax from './syntax.mjs';
import * as actorIO from './actor-io.mjs';
import * as dice from './dice.mjs';
import {buildContext, currentTargets, handleCreated, resolve, reresolve, engage, payDialogCosts, registerEnricherTracking, clickedActor, hexSpent} from './workflow.mjs';
import {beforeDefeat, afterDefeat, defeatMob} from './defeat.mjs';
import {registerDialogHooks} from './dialog.mjs';
import {registerCorePowers} from './powers/core.mjs';
import {registerNpcCorePowers} from './powers/npc-core.mjs';
import {registerCorePowers2} from './powers/core2.mjs';
import {registerCoreGear} from './powers/gear-core.mjs';
import {registerFibel} from './powers/fibel.mjs';
import {registerHexenjagd} from './powers/hexenjagd.mjs';
import {registerHexenzorn} from './powers/hexenzorn.mjs';
import {registerTeufelspakt} from './powers/teufelspakt.mjs';
import {registerTeufelsbann} from './powers/teufelsbann.mjs';
import {registerMareMonstrum} from './powers/mare-monstrum.mjs';
import {registerMareMonstrumObscura} from './powers/mare-monstrum-obscura.mjs';
import {registerSorbonnik} from './powers/sorbonnik.mjs';
import {registerGeheimnisseSorbonnik} from './powers/geheimnisse-sorbonnik.mjs';
import {registerBritischeInseln} from './powers/britische-inseln.mjs';
import {registerGeheimnisseBritischeInseln} from './powers/geheimnisse-britische-inseln.mjs';
import {registerKaribik} from './powers/karibik.mjs';
import {registerGeheimnisseKaribik} from './powers/geheimnisse-karibik.mjs';
import {registerEwigesEis} from './powers/ewiges-eis.mjs';
import {registerEnvironments} from './powers/environments.mjs';
import {registerGeheimnisseEwigesEis} from './powers/geheimnisse-ewiges-eis.mjs';
import {registerAberglaubeAlchemie} from './powers/aberglaube-alchemie.mjs';
import {registerWunderDerWelt} from './powers/wunder-der-welt.mjs';
import {registerMobFriends} from './powers/mob-friends.mjs';
import {registerBannreiterei} from './powers/bannreiterei.mjs';
import {registerRegionaliaMarschen} from './powers/regionalia-marschen.mjs';
import {registerRegionaliaKoblenz} from './powers/regionalia-koblenz.mjs';
import {registerRegionaliaWien} from './powers/regionalia-wien.mjs';
import {registerRegionaliaVenedig} from './powers/regionalia-venedig.mjs';
import {registerRegionaliaRom} from './powers/regionalia-rom.mjs';
import {registerRegionaliaSueditalien} from './powers/regionalia-sueditalien.mjs';
import {registerRegionaliaAlpen} from './powers/regionalia-alpen.mjs';
import {registerArchiv4} from './powers/archiv-4.mjs';
import {registerArchiv5} from './powers/archiv-5.mjs';
import {registerArchiv6} from './powers/archiv-6.mjs';
import {registerArchiv23} from './powers/archiv-2-3.mjs';
import {registerCondemnatioStaetten} from './powers/condemnatio-staetten.mjs';
import {registerFinstereHerzen} from './powers/finstere-herzen.mjs';
import {registerUnterWoelfen} from './powers/unter-woelfen.mjs';
import {registerGeheimnisDerInseln} from './powers/geheimnis-der-inseln.mjs';
import {registerHavelland} from './powers/havelland.mjs';
import {registerReisefuehrer} from './powers/reisefuehrer.mjs';
import {registerBonds} from './bonds.mjs';
import {registerRerolls} from './rerolls.mjs';
import {registerRiding} from './riding.mjs';
import {registerSea, registerSeaSettings, openSea} from './sea.mjs';
import {registerHealing} from './healing.mjs';
import {registerCrafting} from './crafting.mjs';
import {registerCreation, openCreation} from './creation.mjs';
import {registerFactions, registerFactionSettings} from './factions.mjs';
import {registerQuarters, registerQuarterSettings} from './quarters.mjs';
import {registerCompanions} from './companions.mjs';
import {registerJournalLinks, registerJournalLinkSettings} from './journal-links.mjs';
import {registerTerraItalica} from './powers/terra-italica.mjs';
import {registerZauber} from './powers/zauber.mjs';
import {registerSummons, registerSummonSettings} from './summons.mjs';
import {registerStates, registerStateSettings, registerStateStatuses} from './states.mjs';
import {registerPassives, registerPassiveSettings} from './passives.mjs';
import {registerSummaryJournals} from './summary-journals.mjs';
import {canonicalName, loadCanon, renamedPowers} from './canon.mjs';
import {openActionPanel, listActions, registerActionHooks, registerActionTest} from './actions.mjs';
import {registerSpellType, registerSpellHooks} from './spells.mjs';
import {registerMoney, registerMoneySettings, openMarket} from './money.mjs';
import {registerDowntime, registerDowntimeSettings, openDowntime} from './downtime.mjs';
import {registerToll} from './afflictions.mjs';
import {registerPack, openPack, reachable, isConsumable, atHandOf, stowedOf} from './pack.mjs';
import * as effects from './effects.mjs';
import {onRenderChatMessage, registerSocket, noteCard, request} from './chat.mjs';
import {registerCombatHooks, processIni0} from './combat.mjs';
import {registerPower, registerPowers, callTrigger, openScriptEditor, hasScripts, registerVirtualPowers, hasPower, actorPowers, TRIGGERS} from './scripting.mjs';
import {initTranslation, registerDictionary, registerPatterns, registerItems, displayName, translateElement, itemEntry} from './translate.mjs';

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `HXA.settings.${key}.name`, hint: `HXA.settings.${key}.hint`, scope: 'world', config: true, ...data
  });
  reg('enabled', {type: Boolean, default: true});
  reg('autoApplyHunterAttacks', {type: Boolean, default: true});
  reg('promptDefense', {type: Boolean, default: true});
  reg('autoIni0', {type: Boolean, default: true});
  reg('npcBloodDie', {type: Boolean, default: true});
  reg('autoHex', {type: Boolean, default: true});
  reg('applyConditions', {type: Boolean, default: false});
  reg('markDefeated', {type: Boolean, default: true});
  reg('mobDefeatAtThree', {type: Boolean, default: false});
  reg('trackAttacks', {type: Boolean, default: true});
  reg('resultVisibility', {
    type: String, default: 'public',
    choices: {public: 'HXA.settings.resultVisibility.public', gm: 'HXA.settings.resultVisibility.gm'}
  });
  reg('translate', {
    scope: 'client', type: String, default: 'auto', requiresReload: true,
    choices: {auto: 'HXA.settings.translate.auto', on: 'HXA.settings.translate.on', off: 'HXA.settings.translate.off'}
  });
  game.settings.register(MODULE_ID, 'scripts', {scope: 'world', config: false, type: Object, default: {}});
  registerMoneySettings();
  registerDowntimeSettings();
  registerSeaSettings();
  registerFactionSettings();
  registerQuarterSettings();
  registerJournalLinkSettings();
  registerSummonSettings();
  registerStateSettings();
  registerPassiveSettings();
}

/* -------------------------------------------- */
/*  Helpers offered to scripts and macros       */
/* -------------------------------------------- */

const num = (v) => Math.trunc(Number(v) || 0);

/** Deal damage outside of an attack (traps, powers, scripts). type: 'normal' | 'pain' | 'mind'. */
async function damage(actor, amount, {type = 'pain', ignoreArmor = false, source = null} = {}) {
  const target = actorIO.readTarget(actor);
  const kind = rules.normalizeDamageType(type);
  let points = Math.max(0, num(amount));
  if (kind === 'normal' && !ignoreArmor) points = Math.max(0, points - target.armor);
  if (kind === 'pain' && target.painImmune) points = 0;
  if (target.isHunter) {
    const r = rules.damageHunter({lep: target.lep, buffer: target.buffer, amount: points, damageType: kind, deepBuffer: !!target.deepBuffer});
    await actor.update({'system.health.value': r.lep, 'system.power.value': r.buffer});
    return r;
  }
  const r = rules.damageNpc({wound: target.wound, max: target.maxLep, amount: points});
  // damage that is not an attack can be survived too, by what cannot be destroyed (`direct` tells the handlers)
  if (r.defeated && target.wound < target.maxLep) {
    const info = {byDamage: true, direct: true, attackerActor: source};
    const saved = await beforeDefeat(actor, info);
    if (saved) {
      const leave = Math.min(target.maxLep, info.leave !== undefined ? info.leave : Math.max(1, target.maxLep - target.wound));
      await actor.update({'system.health.wound': target.maxLep - leave, 'system.health.value': leave});
      if (typeof saved === 'string') await noteCard(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(saved)}</div>`);
      return {...r, wound: target.maxLep - leave, value: leave, defeated: false, prevented: true};
    }
  }
  await actor.update({'system.health.wound': r.wound, 'system.health.value': r.value});
  if (r.defeated) {
    if (setting('markDefeated')) await actorIO.markDefeated(actor, true);
    if (target.wound < target.maxLep) await afterDefeat(actor, {byDamage: true, attackerActor: source});
  }
  return r;
}

async function heal(actor, amount) {
  const points = Math.max(0, num(amount));
  if (actorIO.isHunter(actor)) {
    const lep = num(actor.system.health?.value);
    const max = num(actor.system.health?.max) || lep + points;
    const to = Math.min(max, lep + points);
    await actor.update({'system.health.value': to});
    return to - lep;
  }
  const wound = num(actor.system.health?.wound);
  const r = rules.healNpc({wound, amount: points});
  await actor.update({'system.health.wound': r.wound, 'system.health.value': actorIO.npcMaxLep(actor) - r.wound});
  return r.healed;
}

async function addInfluence(actor, type, delta) {
  const current = actorIO.influenceLevels(actor)[type] ?? 0;
  if (delta > 0 && actorIO.isNpc(actor) && actorIO.readTarget(actor).immunities.includes(type)) return current;
  const hunter = actorIO.isHunter(actor);
  // the getter only exists for hunters; on enemies it throws
  const to = rules.influenceLevel({type, current, delta, maxAp: hunter ? num(actor.maxAp) || 5 : 0, isHunter: hunter});
  if (to !== current) await actorIO.setInfluence(actor, type, to);
  return to;
}

async function addBuffer(actor, amount) {
  if (!actorIO.isHunter(actor) || (num(actor.system.health?.value) < 0 && !effects.hasEffect(actor, '§Letztes Aufbäumen'))) return 0;
  const current = num(actor.system.power?.value);
  const max = num(actor.bufferHpMaxTotal) || rules.BUFFER_MAX;
  const to = Math.max(0, Math.min(max, current + num(amount)));
  await actor.update({'system.power.value': to});
  return to - current;
}

/** Take Hex from an enemy. Returns false (and takes nothing) when it does not have enough. */
async function spendHex(actor, amount) {
  const have = num(actor?.system?.hex);
  const cost = Math.max(0, num(amount));
  if (!actor || have < cost) return false;
  if (cost > 0) {
    await actor.update({'system.hex': have - cost});
    await hexSpent(actor, cost);
  }
  return true;
}

async function gainHex(actor, amount) {
  if (!actor || num(amount) === 0) return num(actor?.system?.hex);
  const to = Math.max(0, num(actor.system.hex) + num(amount));
  await actor.update({'system.hex': to});
  return to;
}

/** The hunters and the enemies still standing in the running fight. */
function combatants() {
  const hunters = [];
  const npcs = [];
  if (game.combat) {
    for (const c of game.combat.combatants) {
      if (!c.actor) continue;
      if (actorIO.isHunter(c.actor)) hunters.push(c.actor);
      else if (actorIO.isNpc(c.actor) && !c.defeated) npcs.push(c.actor);
    }
  } else {
    // no fight running: everyone on the scene the GM is looking at
    for (const tk of canvas?.scene?.tokens ?? []) {
      if (!tk.actor) continue;
      if (actorIO.isHunter(tk.actor)) {
        if (!hunters.includes(tk.actor)) hunters.push(tk.actor);
      } else if (actorIO.isNpc(tk.actor) && !tk.actor.statuses?.has('dead')) npcs.push(tk.actor);
    }
  }
  return {hunters, npcs, mobs: npcs.filter((a) => actorIO.isMob(a)), leaders: npcs.filter((a) => !actorIO.isMob(a))};
}

async function changeResource(actor, key, delta) {
  if (!actorIO.isHunter(actor)) return 0;
  const current = num(actor.system.resources?.[key]);
  const to = Math.max(0, current + num(delta));
  await actor.update({[`system.resources.${key}`]: to});
  return to - current;
}

/**
 * "Once per round" / "once per fight" bookkeeping. Returns true the first time and false afterwards.
 * Outside of a fight it always returns true.
 */
async function once(actor, key, scope = 'round') {
  const combat = game.combat;
  const combatant = combat?.combatants.find((c) => c.actor?.uuid === actor?.uuid);
  if (!combatant) return true;
  const used = combatant.getFlag(MODULE_ID, 'used') ?? {};
  const stamp = scope === 'combat' ? 'combat' : combat.round;
  if (used[key] === stamp) return false;
  await combatant.setFlag(MODULE_ID, 'used', {...used, [key]: stamp});
  return true;
}

/** How many of a carried item (elixir, poison vial, projectile …) a hunter has left. */
function countItem(actor, name) {
  let total = 0;
  // what is stowed on animals or in vehicles is out of reach in a fight (pack.mjs)
  for (const item of actor?.items ?? []) if (item.name === name) total += reachable(item, actor);
  return total;
}

/** Use up one of a carried item. The entry stays on the sheet with quantity 0. Returns false when there is none. */
async function consume(actor, name) {
  const mine = [...(actor?.items ?? [])].filter((i) => i.name === name && reachable(i, actor) > 0);
  // what is at hand goes first; outside a fight the stowed ones can be fetched
  const item = mine.find((i) => !isConsumable(i) || atHandOf(i) > 0) ?? mine[0];
  if (!item) return false;
  const left = num(item.system?.quantity ?? 1) - 1;
  await item.update({'system.quantity': left, ...(isConsumable(item) && stowedOf(item) > left ? {[`flags.${MODULE_ID}.stowed`]: left} : {})});
  // powers that react to a consumable being used (the Loa Ogoun)
  const notes = [];
  await callTrigger('consumed', [{actor, side: 'self'}], {itemName: name, notes});
  if (notes.length) await noteCard(notes.map((n) => `<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(n)}</div>`).join(''));
  return true;
}

/** Has this "once per round / fight" key been used already? (the question `once` asks, without marking it) */
function isUsed(actor, key, scope = 'round') {
  const combat = game.combat;
  const combatant = combat?.combatants.find((c) => c.actor?.uuid === actor?.uuid);
  if (!combatant) return false;
  const used = combatant.getFlag(MODULE_ID, 'used') ?? {};
  return used[key] === (scope === 'combat' ? 'combat' : combat.round);
}

/** Give a hunter a resource, respecting its maximum unless `overMax` is set. Returns what was actually gained. */
async function gainResource(actor, key, amount, {overMax = false} = {}) {
  if (!actorIO.isHunter(actor)) return 0;
  // the ether is disturbed for this resource (Störung des Äthers): nothing comes in
  if (num(amount) > 0 && effects.barredResource(actor, key)) return 0;
  const current = num(actor.system.resources?.[key]);
  let max = 5;
  if (key === 'coups') max = num(actor.maxCoupsTotal) || 5;
  else if (key === 'ideen') max = num(actor.maxIdeasTotal) || 5;
  else if (key === 'kp') {
    // construction points: 15, 20 with Effizientes Arbeiten, one less for every sorbonnic prosthesis
    max = Math.max(0, 15 + (hasPower(actor, 'Effizientes Arbeiten') ? 5 : 0) + num(actor.system.resources?.kpMaxMod) - actorIO.prostheses(actor));
  } else {
    // the sheet's own adjustment of a maximum (lowered by Sündige Gedanken, for example)
    max = Math.max(0, 5 + num(actor.system.resources?.[`${key}MaxMod`]));
    if (key === 'quintessenz' && hasPower(actor, 'Robe des Zauberers')) max += 2;
    if (key === 'quintessenz' && hasPower(actor, 'Voodoo-Macht')) max += 1;
  }
  const to = overMax ? current + num(amount) : Math.max(current, Math.min(max, current + num(amount)));
  if (to !== current) await actor.update({[`system.resources.${key}`]: to});
  return to - current;
}

/**
 * Turn the attacks written in an NPC's notes into the system's structured attacks, so that its sheet offers them
 * as buttons and counts the actions. Existing structured attacks with the same name are kept.
 */
async function importAttacks(actor) {
  if (!actorIO.isNpc(actor)) return [];
  const profile = actorIO.npcProfile(actor);
  const existing = new Set((actor.system.attacks ?? []).map((a) => a.name));
  const current = (actor.system.toObject?.().attacks ?? foundry.utils.deepClone(actor._source.system.attacks ?? []));
  const added = [];
  for (const a of profile.attacks) {
    if (!a.name || existing.has(a.name)) continue;
    const cost = syntax.parseCost(a.cost);
    const ranged = cost.ranged > 0 && cost.melee === 0;
    const effects = a.effects.filter((e) => e.type !== 'custom' && e.type !== 'adaptation' && e.type !== 'hexCharge').map((e) => ({
      id: foundry.utils.randomID(), type: e.type, value: e.value ?? 1, valueDivider: e.per ?? 1,
      isSuccessBased: e.successBased !== false, hpLoss: !!e.onLepLoss, target: ['bloodHealing', 'arcaneRefresh'].includes(e.type) ? 'self' : 'opponent',
      ...(e.type === 'additionalDamage' ? {valueType: e.dice === 'elixir' ? 'elixirDice' : 'bloodDice'} : {})
    }));
    current.push({
      id: foundry.utils.randomID(), name: a.name, attackType: ranged ? 'ranged' : 'melee', automaticSuccess: !!a.auto,
      attack: a.auto ? a.successes : (a.dice ?? 0), baseDamage: a.baseDamage,
      damageType: a.damageType === 'pain' ? 'painDamage' : (a.damageType === 'mind' ? 'mindDamage' : 'normal'),
      cost: Math.max(1, ranged ? cost.ranged : cost.melee), extraDamageEffects: effects, target: {type: 'opponent'}, type: 'action'
    });
    added.push(a.name);
  }
  if (added.length) await actor.update({'system.attacks': current});
  return added;
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function onInit() {
  if (game.system.id !== SYSTEM_ID) return;
  registerSettings();
  const api = {
    rules, syntax, dice, actor: actorIO,
    registerPower, registerPowers, registerVirtualPowers, callTrigger, openScriptEditor, TRIGGERS, hasPower, actorPowers, gainResource, once,
    registerDictionary, registerPatterns, registerItems, displayName, translateElement, itemEntry,
    resolve, reresolve, engage, processIni0, request, note: noteCard,
    damage, heal, addInfluence, addBuffer, changeResource, importAttacks, spendHex, gainHex, combatants,
    beforeDefeat, afterDefeat, defeatMob, isUsed, effects, openActionPanel, listActions, countItem, consume,
    bloodDice: dice.bloodDice, elixirDice: dice.elixirDice, janusBonus: dice.janusBonus, hexxenDie: dice.hexxenDie, hexxenPool: dice.hexxenPool,
    canonicalName, renamedPowers
  };
  registerSpellType(api);
  registerStateStatuses();
  game.modules.get(MODULE_ID).api = api;
  globalThis.hexxenAutomation = api;
}
Hooks.once('init', onInit);

export async function onReady() {
  if (game.system.id !== SYSTEM_ID) {
    warn('this module needs the hexxen-1733 system');
    return;
  }
  // the system may set its list of statuses after this module's init
  registerStateStatuses();
  registerSocket();
  registerCombatHooks();
  registerDialogHooks();
  registerEnricherTracking();
  registerActionHooks();
  registerSpellHooks();
  registerActionTest(game.modules.get(MODULE_ID).api);
  registerMoney(game.modules.get(MODULE_ID).api);
  registerDowntime(game.modules.get(MODULE_ID).api);
  registerToll(game.modules.get(MODULE_ID).api);
  registerPack(game.modules.get(MODULE_ID).api);
  registerSea(game.modules.get(MODULE_ID).api);
  registerHealing(game.modules.get(MODULE_ID).api);
  registerCrafting(game.modules.get(MODULE_ID).api);
  registerCreation(game.modules.get(MODULE_ID).api);
  registerFactions(game.modules.get(MODULE_ID).api);
  registerQuarters(game.modules.get(MODULE_ID).api);
  registerBonds(game.modules.get(MODULE_ID).api);
  registerRerolls(game.modules.get(MODULE_ID).api);
  registerRiding(game.modules.get(MODULE_ID).api);
  // summoned tokens and enemy states: before the packs, whose powers call them
  registerSummons(game.modules.get(MODULE_ID).api);
  registerStates(game.modules.get(MODULE_ID).api);
  registerCorePowers(game.modules.get(MODULE_ID).api);
  registerNpcCorePowers(game.modules.get(MODULE_ID).api);
  registerCorePowers2(game.modules.get(MODULE_ID).api);
  registerCoreGear(game.modules.get(MODULE_ID).api);
  registerFibel(game.modules.get(MODULE_ID).api);
  registerHexenjagd(game.modules.get(MODULE_ID).api);
  registerHexenzorn(game.modules.get(MODULE_ID).api);
  registerTeufelspakt(game.modules.get(MODULE_ID).api);
  registerTeufelsbann(game.modules.get(MODULE_ID).api);
  registerMareMonstrum(game.modules.get(MODULE_ID).api);
  registerMareMonstrumObscura(game.modules.get(MODULE_ID).api);
  registerSorbonnik(game.modules.get(MODULE_ID).api);
  registerGeheimnisseSorbonnik(game.modules.get(MODULE_ID).api);
  registerBritischeInseln(game.modules.get(MODULE_ID).api);
  registerGeheimnisseBritischeInseln(game.modules.get(MODULE_ID).api);
  registerKaribik(game.modules.get(MODULE_ID).api);
  registerGeheimnisseKaribik(game.modules.get(MODULE_ID).api);
  registerEwigesEis(game.modules.get(MODULE_ID).api);
  registerEnvironments(game.modules.get(MODULE_ID).api);
  registerGeheimnisseEwigesEis(game.modules.get(MODULE_ID).api);
  registerAberglaubeAlchemie(game.modules.get(MODULE_ID).api);
  registerWunderDerWelt(game.modules.get(MODULE_ID).api);
  registerMobFriends(game.modules.get(MODULE_ID).api);
  // animal companions and helpers (hexxen-fibel): the fighting animal is a mob friend, so after the pack above
  registerCompanions(game.modules.get(MODULE_ID).api);
  registerJournalLinks();
  registerBannreiterei(game.modules.get(MODULE_ID).api);
  registerRegionaliaMarschen(game.modules.get(MODULE_ID).api);
  registerRegionaliaKoblenz(game.modules.get(MODULE_ID).api);
  registerRegionaliaWien(game.modules.get(MODULE_ID).api);
  registerRegionaliaVenedig(game.modules.get(MODULE_ID).api);
  registerRegionaliaRom(game.modules.get(MODULE_ID).api);
  registerRegionaliaSueditalien(game.modules.get(MODULE_ID).api);
  registerRegionaliaAlpen(game.modules.get(MODULE_ID).api);
  registerArchiv4(game.modules.get(MODULE_ID).api);
  registerArchiv5(game.modules.get(MODULE_ID).api);
  registerArchiv6(game.modules.get(MODULE_ID).api);
  registerArchiv23(game.modules.get(MODULE_ID).api);
  registerCondemnatioStaetten(game.modules.get(MODULE_ID).api);
  registerFinstereHerzen(game.modules.get(MODULE_ID).api);
  registerUnterWoelfen(game.modules.get(MODULE_ID).api);
  registerGeheimnisDerInseln(game.modules.get(MODULE_ID).api);
  registerHavelland(game.modules.get(MODULE_ID).api);
  registerReisefuehrer(game.modules.get(MODULE_ID).api);
  registerTerraItalica(game.modules.get(MODULE_ID).api);
  registerZauber(game.modules.get(MODULE_ID).api);
  await initTranslation();
  registerSummaryJournals(game.modules.get(MODULE_ID).api);
  // the original names of powers first: the passive bonuses are counted by them
  await loadCanon();
  registerPassives(game.modules.get(MODULE_ID).api).catch((e) => warn('passive bonuses failed', e));
  Hooks.callAll(`${MODULE_ID}.ready`, game.modules.get(MODULE_ID).api);
  log(`ready (system ${game.system.version}, Foundry ${game.version})`);
}
Hooks.once('ready', onReady);

Hooks.on('preCreateChatMessage', (message) => {
  if (game.system.id !== SYSTEM_ID) return;
  try {
    if (!setting('enabled')) return;
    if (message.flags?.[MODULE_ID]) return;
    const ctx = buildContext(message);
    if (!ctx) return;
    const data = {ctx};
    if (ctx.kind === 'attack' || ctx.kind === 'opposed') data.targets = currentTargets();
    message.updateSource({[`flags.${MODULE_ID}`]: data});
    // a link clicked in a creature's sheet: let the creature speak, not the GM's selected token or character
    const clicked = clickedActor(message);
    if (clicked && clicked.uuid === ctx.attackerUuid && ChatMessage.getSpeakerActor(message.speaker) !== clicked) {
      message.updateSource({speaker: ChatMessage.getSpeaker({actor: clicked, token: clicked.token ?? undefined})});
    }
    payDialogCosts(ctx);
  } catch (e) {
    warn('could not read message', e);
  }
});

Hooks.on('createChatMessage', (message) => {
  if (game.system.id !== SYSTEM_ID) return;
  handleCreated(message).catch((e) => warn('workflow failed', e));
});

Hooks.on('renderChatMessageHTML', (message, html) => {
  if (game.system.id !== SYSTEM_ID) return;
  try {
    onRenderChatMessage(message, html);
  } catch (e) {
    warn('render failed', e);
  }
});

/** GM tools in sheet headers: script editor on items, attack import on NPCs. */
Hooks.on('getHeaderControlsApplicationV2', (app, controls) => {
  if (game.system.id !== SYSTEM_ID) return;
  const doc = app.document;
  if (!doc) return;
  if (doc.documentName === 'Actor' && actorIO.isHunter(doc) && doc.isOwner) {
    controls.push({action: 'hxaActions', icon: 'fa-solid fa-bolt', label: 'HXA.actions.title', onClick: () => openActionPanel(doc)});
    controls.push({action: 'hxaMarket', icon: 'fa-solid fa-scale-balanced', label: 'HXA.money.marketTitle', onClick: () => openMarket(doc)});
    controls.push({action: 'hxaDowntime', icon: 'fa-solid fa-mug-hot', label: 'HXA.downtime.title', onClick: () => openDowntime(doc)});
    controls.push({action: 'hxaPack', icon: 'fa-solid fa-suitcase', label: 'HXA.pack.title', onClick: () => openPack(doc)});
    controls.push({action: 'hxaSea', icon: 'fa-solid fa-ship', label: 'HXA.sea.title', onClick: () => openSea()});
    // the creation checklist: on new hunters, and for the GM on any
    if (game.user.isGM || Math.trunc(Number(doc.system?.level?.value) || 0) <= 1) controls.push({action: 'hxaCreation', icon: 'fa-solid fa-user-plus', label: 'HXA.creation.title', onClick: () => openCreation(doc)});
  }
  if (!game.user.isGM) return;
  if (doc.documentName === 'Item') {
    controls.push({
      action: 'hxaScripts', icon: hasScripts(doc.name) ? 'fa-solid fa-scroll' : 'fa-regular fa-scroll',
      label: 'HXA.script.title', onClick: () => openScriptEditor(doc.name)
    });
  } else if (doc.documentName === 'Actor' && actorIO.isNpc(doc)) {
    controls.push({
      action: 'hxaImportAttacks', icon: 'fa-solid fa-file-import', label: 'HXA.tools.importAttacks',
      onClick: async () => {
        const added = await importAttacks(doc);
        ui.notifications.info(added.length ? t('tools.imported', {list: added.map((n) => displayName(n)).join(', ')}) : t('tools.nothingToImport'));
      }
    });
  }
});
