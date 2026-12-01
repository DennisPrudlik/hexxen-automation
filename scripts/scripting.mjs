/**
 * Scripted powers.
 *
 * A power (Jägerkraft, upgrade effect, weapon, condition, NPC trait …) is matched by the name of the item it sits on.
 * Handlers can be registered from code (content packs use this) or written by the GM in the script editor; the
 * latter are kept in a world setting only a GM can change, so players cannot plant code that runs on the GM's client.
 *
 * Triggers
 *   preAttack    after an attack or power roll, before targets are handled           args: {ctx, actor, item}
 *   preDamage    before damage is worked out; attack / target / opts may be changed   args: {ctx, attack, target, opts, …}
 *   postDamage   after a result has been applied                                      args: {ctx, result, …}
 *   beforeDefeat an enemy is about to go down; args.prevent(reason) stops it          args: {byDamage, attackerActor, …}
 *   defeated     an enemy went down                                                   args: {byDamage, attackerActor, …}
 *   ini0         in the Ini 0 phase, once per actor                                   args: {combat, actor, item}
 *   roundStart   at the start of each round, once per actor
 *   combatStart / combatEnd
 *   manual       run from the item's "Use" button
 * Every handler also receives {actor, item, side, attackerActor, targetActor, notes, api}. `side` tells whether the
 * power belongs to the 'attacker', the 'target' or (for timing triggers) 'self'. Strings pushed to `notes` appear on
 * the result card.
 */
import {canonical} from './canon.mjs';
import {MODULE_ID, setting, warn, log, SPELL_TYPE, spellPowerName} from './const.mjs';
import {isHunter, npcProfile} from './actor-io.mjs';
import {effectsOf, combatEffects} from './effects.mjs';

export const TRIGGERS = ['preAttack', 'preDamage', 'postDamage', 'beforeDefeat', 'defeated', 'enemyDefeated', 'enemyFallen', 'hexSpent', 'hexPaid', 'ini0Start', 'ini0Damage', 'ini0', 'roundStart', 'combatStart', 'combatEnd', 'rolled', 'consumed',
  'manual'];
/**
 * Code-only, synchronous: rollBonus, options, postRoll, reactions (the side that was hit), attackerReactions (the
 * side that attacked), allyReactions (hunters who are neither), uses (an NPC action power without a roll). Their
 * buttons call the asynchronous `react` handler on the GM's client. `actions` + `act` describe what a hunter can do
 * from the action panel (see actions.mjs). `allyPostDamage` is postDamage for the hunters standing by.
 */

const registry = new Map();
const compiled = new Map();
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

/** Register handlers for the power with this (German, as stored) name. */
export function registerPower(name, handlers) {
  if (!name || !handlers) return;
  const list = registry.get(name) ?? [];
  list.push(handlers);
  registry.set(name, list);
}

export function registerPowers(map) {
  for (const [name, handlers] of Object.entries(map ?? {})) registerPower(name, handlers);
}

function worldScripts() {
  try {
    return setting('scripts') ?? {};
  } catch (e) {
    return {};
  }
}

function compile(name, trigger, code) {
  const key = `${name}\u0000${trigger}\u0000${code}`;
  if (compiled.has(key)) return compiled.get(key);
  let fn = null;
  try {
    fn = new AsyncFunction('args', `const {actor, item, ctx, attack, target, opts, result, notes, api, side, combat, attackerActor, targetActor, byDamage, prevent} = args;\n${code}`);
  } catch (e) {
    warn(`script for "${name}" (${trigger}) does not compile`, e);
    ui.notifications?.error(`HeXXen Automation: script for "${name}" (${trigger}) does not compile – ${e.message}`);
  }
  compiled.set(key, fn);
  return fn;
}

/** Items that count as "this actor has the power": own items plus the powers embedded in roles and professions. */
const virtualSources = [];

/**
 * Powers that come from somewhere else than an item, an effect or a creature's notes: `fn(actor)` returns their
 * names (mob friends a hunter always has, for instance). The function must not ask for the actor's powers itself.
 */
const resolvingVirtual = new Set();
export function registerVirtualPowers(fn) {
  if (typeof fn === 'function') virtualSources.push(fn);
}

function powerItems(actor) {
  const list = [];
  const push = (item) => {
    if (!item?.name) return;
    if (item.system?.isEnabled === false) return;
    list.push(item);
  };
  for (const item of actor.items ?? []) {
    // a spell item counts as the power "Zauber: <key>", so its handlers are found whatever the item is called
    if (item.type === SPELL_TYPE) {
      list.push({name: spellPowerName(item), spell: item, id: item.id, img: item.img, system: item.system});
      continue;
    }
    push(item);
    // Jägerkräfte and their upgrade effects are stored inside roles and professions
    if (item.type !== 'role' && item.type !== 'profession') continue;
    try {
      for (const ability of item.system?.abilities ?? []) {
        if (ability.system?.isEnabled === false) continue;
        // by the name the compendium gives them: a translated page may have stored another (canon.mjs)
        push(canonical(ability));
        for (const effect of ability.system?.abilityEffects ?? []) push(canonical(effect));
      }
    } catch (e) { /* older data without embedded abilities */ }
  }
  for (const effect of effectsOf(actor)) list.push({name: effect.name, effect, virtual: true});
  if (isHunter(actor)) for (const effect of combatEffects()) list.push({name: effect.name, effect, virtual: true});
  if (!isHunter(actor)) {
    const profile = npcProfile(actor);
    const add = (name, extra) => {
      list.push({name, ...extra, virtual: true});
      const base = baseName(name);
      if (base !== name) list.push({name: base, ...extra, virtual: true});
    };
    // Austreibung: until Ini 0 the creature has no traits except its vulnerabilities
    const driven = effectsOf(actor).some((e) => e.name === '§Ausgetrieben');
    for (const trait of profile.traits) if (!driven || /^(anfällig|vulnerable)/i.test(trait.name)) add(trait.name, {trait});
    for (const power of profile.powers) add(power.name, {power});
    for (const power of profile.opposed) if (power.name) add(power.name, {power});
  }
  // A source that asks for the actor's powers itself would come back here without end: while the sources of an actor
  // are being asked, a nested question gets the list without them.
  const key = actor?.uuid ?? actor;
  if (resolvingVirtual.has(key)) return list;
  resolvingVirtual.add(key);
  try {
    for (const fn of virtualSources) {
      try {
        for (const name of fn(actor, list) ?? []) if (!list.some((i) => i.name === name)) list.push({name, virtual: true});
      } catch (e) {
        warn('virtual powers failed', e);
      }
    }
  } finally {
    resolvingVirtual.delete(key);
  }
  return list;
}

/** "Ätherischer Körper (5)" → "Ätherischer Körper", "Abwehrvorteil: Nahkampf" stays (it is registered in full). */
export function baseName(name) {
  return String(name ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function handlersFor(name, trigger) {
  const out = [];
  for (const h of registry.get(name) ?? []) if (typeof h[trigger] === 'function') out.push(h[trigger]);
  const code = worldScripts()[name]?.[trigger];
  if (code && String(code).trim()) {
    const fn = compile(name, trigger, String(code));
    if (fn) out.push(fn);
  }
  return out;
}

/** Names of everything that counts as a power of this actor. */
export function actorPowers(actor) {
  const names = new Set();
  if (!actor) return names;
  for (const item of powerItems(actor)) names.add(item.name);
  return names;
}

export function hasPower(actor, name) {
  return actorPowers(actor).has(name);
}

/**
 * Synchronous collectors (rollBonus, options, postRoll, reactions): call the code-registered handler of every
 * power the actor has and gather what they return. GM-editor scripts are asynchronous and not used here.
 */
export function collect(trigger, actor, args = {}) {
  const out = [];
  if (!actor) return out;
  const seen = new Set();
  for (const item of powerItems(actor)) {
    if (seen.has(item.name)) continue;
    const handlers = (registry.get(item.name) ?? []).filter((h) => typeof h[trigger] === 'function');
    if (!handlers.length) continue;
    seen.add(item.name);
    for (const h of handlers) {
      try {
        const value = h[trigger]({...args, actor, item, power: item.name, api: game.modules.get(MODULE_ID)?.api});
        if (value !== undefined && value !== null && value !== false) out.push({power: item.name, item, value});
      } catch (e) {
        warn(`power "${item.name}" (${trigger}) failed`, e);
      }
    }
  }
  return out;
}

/** The handler object(s) registered for a power name. */
export function powerHandlers(name) {
  return registry.get(name) ?? [];
}

export function hasScripts(name) {
  return registry.has(name) || !!worldScripts()[name];
}

/**
 * Run a trigger for every power of the given actors.
 * @param {string} trigger
 * @param {Array<{actor: Actor, side: string}>} parties
 * @param {object} args shared, mutable argument object
 */
export async function callTrigger(trigger, parties, args = {}) {
  for (const {actor, side, also} of parties) {
    if (!actor) continue;
    const seen = new Set();
    // `also`: powers in play by name although the actor's notes do not list them (a power typed by the GM)
    for (const item of [...powerItems(actor), ...(also ?? []).filter(Boolean).map((name) => ({name, virtual: true}))]) {
      if (seen.has(item.name)) continue;
      const handlers = handlersFor(item.name, trigger);
      if (!handlers.length) continue;
      seen.add(item.name);
      for (const fn of handlers) {
        try {
          await fn({...args, actor, item, side, trigger, api: game.modules.get(MODULE_ID)?.api, notes: args.notes ?? []});
        } catch (e) {
          warn(`script "${item.name}" (${trigger}) failed`, e);
          ui.notifications?.warn(`HeXXen Automation: script "${item.name}" (${trigger}) failed – ${e.message}`);
        }
      }
    }
  }
  return args;
}

/** GM editor for the scripts of one power. */
export async function openScriptEditor(name) {
  if (!game.user.isGM) return;
  const all = foundry.utils.deepClone(worldScripts());
  const current = all[name] ?? {};
  const fields = TRIGGERS.map((trigger) => `
    <div class="form-group stacked">
      <label>${trigger}</label>
      <textarea name="${trigger}" rows="4" spellcheck="false" style="font-family:monospace;font-size:12px">${foundry.utils.escapeHTML(current[trigger] ?? '')}</textarea>
    </div>`).join('');
  const result = await foundry.applications.api.DialogV2.prompt({
    window: {title: `${game.i18n.localize('HXA.script.title')}: ${name}`},
    position: {width: 640},
    content: `<p class="hint">${game.i18n.localize('HXA.script.hint')}</p>${fields}`,
    ok: {
      label: game.i18n.localize('HXA.script.save'),
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (!result) return;
  const cleaned = {};
  for (const trigger of TRIGGERS) if (String(result[trigger] ?? '').trim()) cleaned[trigger] = String(result[trigger]);
  if (Object.keys(cleaned).length) all[name] = cleaned;
  else delete all[name];
  await game.settings.set(MODULE_ID, 'scripts', all);
  log('scripts saved for', name);
}
