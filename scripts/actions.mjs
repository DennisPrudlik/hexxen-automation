/**
 * Actions of hunters that are not attacks: "sacrifice 1 Coup as a free action …", "as an action for 3 AP roll …".
 *
 * Powers describe them with two handlers:
 *   actions({actor})  → {id, label, cost: {ap, coups, …}, costPer: {…}, input: {min, max}, roll: 'Skill name', hint}
 *   act({id, actor, value, targets, notes, api, ctx, successes, esprit})   run on the GM's client
 * The owner of the hunter opens the panel from the sheet header and clicks; costs are taken by the GM's client.
 * An action with `roll` opens the normal roll dialog for that skill; cost and effect follow when the roll is in.
 */
import {MODULE_ID, t, esc, warn} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {collect, powerHandlers, actorPowers} from './scripting.mjs';
import {kpSurcharge, lockedResource, addEffect, removeEffect, effectsOf} from './effects.mjs';
import {passiveBonuses} from './powers/passive.mjs';
import {displayName} from './translate.mjs';

const num = (v) => Math.trunc(Number(v) || 0);
const pendingRolls = new Map();
const PENDING_MS = 180000;
/** the effect that carries the modifier of a test started from the action panel */
export const ACTION_TEST = '§Aktionsprobe';

/** Handlers of that effect: the modifier counts for the next roll on one of the named skills. */
export function registerActionTest(api) {
  api.registerPower(ACTION_TEST, {
    rollBonus({actor, skillName, mode}) {
      const test = api.effects.effectsOf(actor).find((e) => e.name === ACTION_TEST);
      if (!test || mode === 'parry' || mode === 'dodge' || Date.now() - num(test.time) > PENDING_MS) return 0;
      return (test.skills ?? []).includes(skillName) ? num(test.value) : 0;
    }
  });
}

export function listActions(actor) {
  const out = [];
  if (!actor || !isHunter(actor)) return out;
  for (const {power, value} of collect('actions', actor, {combat: game.combat ?? null})) {
    for (const a of Array.isArray(value) ? value : [value]) {
      if (!a) continue;
      out.push({power, id: a.id ?? power, label: a.label ?? power, cost: a.cost ?? {}, costPer: a.costPer ?? null, input: a.input ?? null,
        hint: a.hint ?? '', roll: a.roll ?? null, mod: num(a.mod), needs: a.needs ?? null, spell: a.spell ?? null, form: a.form ?? ''});
    }
  }
  return out;
}

function totalCost(entry, value) {
  const cost = {...entry.cost};
  for (const [key, n] of Object.entries(entry.costPer ?? {})) cost[key] = (cost[key] ?? 0) + n * value;
  if (cost.kp > 0) cost.kp += kpSurcharge();
  return cost;
}

export function costLabel(cost, per = null) {
  const name = (k) => (k === 'ap' ? 'AP' : (k === 'hex' ? 'Hex' : t(`resource.${k}`)));
  if (cost?.fza && !chargesDowntime()) cost = Object.fromEntries(Object.entries(cost).filter(([k]) => k !== 'fza'));
  const parts = Object.entries(cost ?? {}).filter(([, n]) => n).map(([k, n]) => `${name(k)} ${n}`);
  for (const [k, n] of Object.entries(per ?? {})) if (n) parts.push(`${name(k)} ${n}×`);
  return parts.join(', ');
}

/**
 * A downtime action as a price: the cost key `fza` is paid from the hunter's `§Freizeit` (downtime.mjs). With the
 * world setting `chargeDowntime` off it costs nothing.
 */
const FZA = '§Freizeit';
const chargesDowntime = () => {
  try {
    return game.settings.get(MODULE_ID, 'chargeDowntime') !== false;
  } catch (e) {
    return true;
  }
};
const downtime = (actor) => effectsOf(actor).find((e) => e.name === FZA) ?? null;
const setDowntime = async (actor, delta) => {
  const s = downtime(actor);
  if (!s && delta <= 0) return;
  const {name: ignored, ...rest} = s ?? {};
  await addEffect(actor, FZA, {...rest, value: Math.max(0, num(s?.value) + delta), spent: Math.max(0, num(s?.spent) - delta), keep: true});
};
const have = (actor, key) => (key === 'ap' ? num(actor.system.encounter?.ap?.remaining)
  : key === 'fza' ? (chargesDowntime() ? num(downtime(actor)?.value) : 99)
    : (lockedResource(actor, key) ? 0 : num(actor.system.resources?.[key])));

function canPay(actor, cost) {
  return Object.entries(cost).every(([key, n]) => have(actor, key) >= n);
}

async function pay(actor, cost) {
  const update = {};
  for (const [key, n] of Object.entries(cost)) {
    if (!n) continue;
    if (key === 'ap') update['system.encounter.ap.remaining'] = Math.max(0, have(actor, 'ap') - n);
    else if (key === 'fza') {
      if (chargesDowntime()) await setDowntime(actor, -n);
    } else update[`system.resources.${key}`] = Math.max(0, have(actor, key) - n);
  }
  if (Object.keys(update).length) await actor.update(update);
}

async function unpay(actor, cost) {
  const update = {};
  for (const [key, n] of Object.entries(cost ?? {})) {
    if (!n) continue;
    if (key === 'ap') update['system.encounter.ap.remaining'] = num(actor.system.encounter?.ap?.remaining) + n;
    else if (key === 'fza') {
      if (chargesDowntime()) await setDowntime(actor, n);
    } else update[`system.resources.${key}`] = num(actor.system.resources?.[key]) + n;
  }
  if (Object.keys(update).length) await actor.update(update);
}

async function actorsOf(uuids) {
  const out = [];
  for (const uuid of uuids ?? []) {
    try {
      const doc = await fromUuid(uuid);
      const actor = doc?.actor ?? doc;
      if (actor) out.push(actor);
    } catch (e) { /* gone */ }
  }
  return out;
}

async function run(entry, actor, {value, targets, cost, ctx = null}) {
  const {noteCard} = await import('./chat.mjs');
  if (!canPay(actor, cost)) {
    await noteCard(t('note.cannotPay', {name: actorLabel(actor), power: displayName(entry.power)}));
    return;
  }
  await pay(actor, cost);
  const notes = [];
  // a handler returns false when the action could not take hold and gave back what it cost
  let refused = false;
  // … and 'silent' when it has posted its own card and has nothing to add
  let silent = false;
  for (const h of powerHandlers(entry.power)) {
    if (typeof h.act !== 'function') continue;
    try {
      const r = await h.act({id: entry.id, actor, value, targets, notes, api: game.modules.get(MODULE_ID).api, ctx,
        successes: num(ctx?.successes), esprit: num(ctx?.esprit), combat: game.combat ?? null});
      if (r === false) refused = true;
      if (r === 'silent') silent = true;
      // 'refund': it could not take hold, and the panel hands back what was paid
      if (r === 'refund') {
        refused = true;
        await unpay(actor, cost);
      }
    } catch (e) {
      warn(`action "${entry.power}" failed`, e);
    }
  }
  const paid = refused ? '' : costLabel(cost);
  if (entry.spell && !refused) {
    // a spell posts its own card in the caster's name
    const {postSpellCard} = await import('./spells.mjs');
    if (await postSpellCard(entry, actor, {paid, notes, ctx})) return;
  }
  if (silent && !notes.length && !paid) return;
  const label = entry.label === entry.power ? displayName(entry.power) : `${displayName(entry.power)} – ${displayName(entry.label)}`;
  await noteCard(`<header><i class="fas fa-bolt"></i> ${esc(actorLabel(actor))}: ${esc(label)}${paid ? ` <span class="hxa-dim">(${esc(paid)})</span>` : ''}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}`);
}

/** GM side of a click in the action panel. */
export async function handleAct(data, user) {
  let actor = null;
  try {
    const doc = await fromUuid(data.actorUuid);
    actor = doc?.actor ?? doc;
  } catch (e) { /* ignore */ }
  if (!actor || !(user?.isGM || actor.testUserPermission(user, 'OWNER'))) return;
  const entry = listActions(actor).find((a) => a.power === data.power && a.id === data.id);
  if (!entry) return;
  const value = entry.input ? Math.max(num(entry.input.min ?? 1), Math.min(num(entry.input.max ?? 1), num(data.value) || num(entry.input.min ?? 1))) : 1;
  const cost = totalCost(entry, value);
  const targets = await actorsOf(data.targets);
  const fits = {
    hunter: (a) => isHunter(a) && a.uuid !== actor.uuid,
    npc: (a) => !isHunter(a),
    mob: (a) => a.type === 'npcMob'
  }[entry.needs];
  if (fits && !targets.some(fits)) {
    const {noteCard} = await import('./chat.mjs');
    await noteCard(`<div class="hxa-line"><strong>${esc(actorLabel(actor))}</strong> – ${esc(displayName(entry.power))}: ${t(`actions.needs.${entry.needs}`)}</div>`);
    return;
  }
  // no downtime action left: said before any dice are rolled
  if (num(cost.fza) > have(actor, 'fza')) return;
  if (entry.roll) {
    pendingRolls.set(actor.uuid, {entry, value, targets, cost, time: Date.now()});
    // a test with a bonus or penalty of its own ("Akrobatik at −3"): the roll dialog reads it from this effect
    if (entry.mod) await addEffect(actor, ACTION_TEST, {skills: [].concat(entry.roll), value: entry.mod, time: Date.now()});
    else await removeEffect(actor, ACTION_TEST);
    return;
  }
  await run(entry, actor, {value, targets, cost});
}

/** A roll came in: does it belong to an action that was started from the panel? Runs the action if so. */
export async function consumeRoll(actor, ctx) {
  const pending = actor ? pendingRolls.get(actor.uuid) : null;
  if (!pending) return false;
  if (Date.now() - pending.time > PENDING_MS) {
    pendingRolls.delete(actor.uuid);
    await removeEffect(actor, ACTION_TEST);
    return false;
  }
  if (![].concat(pending.entry.roll).includes(ctx.name)) return false;
  pendingRolls.delete(actor.uuid);
  await removeEffect(actor, ACTION_TEST);
  await run(pending.entry, actor, {...pending, ctx});
  return true;
}

/* -------------------------------------------- */
/*  The panel                                   */
/* -------------------------------------------- */

let Panel = null;
function panelClass() {
  if (Panel) return Panel;
  const {ApplicationV2} = foundry.applications.api;
  Panel = class ActionPanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hxa-actions'], tag: 'section',
      window: {icon: 'fa-solid fa-bolt', resizable: true},
      position: {width: 460, height: 'auto'}
    };

    constructor(actor, options = {}) {
      super({...options, id: `hxa-actions-${actor.id}${actor.token ? `-${actor.token.id}` : ''}`});
      this.actor = actor;
    }

    get title() {
      return `${t('actions.title')}: ${this.actor.name}`;
    }

    async _renderHTML() {
      this.entries = listActions(this.actor);
      const root = document.createElement('div');
      root.className = 'hxa-actions-body hxa-notranslate';
      const res = this.actor.system.resources ?? {};
      const stock = `AP ${num(this.actor.system.encounter?.ap?.remaining)} · ${t('resource.coups')} ${num(res.coups)} · ${t('resource.ideen')} ${num(res.ideen)} · ${t('resource.segnungen')} ${num(res.segnungen)} · ${t('resource.ambition')} ${num(res.ambition)} · ${t('resource.rage')} ${num(res.rage)}`;
      let html = `<p class="hxa-dim">${esc(stock)}</p><p class="hxa-dim">${t('actions.hint')}</p>`;
      if (!this.entries.length) html += `<p>${t('actions.none')}</p>`;
      this.entries.forEach((entry, i) => {
        const cost = costLabel(entry.cost, entry.costPer);
        const label = entry.label === entry.power ? displayName(entry.power) : `${displayName(entry.power)} – ${displayName(entry.label)}`;
        const input = entry.input ? `<input type="number" min="${num(entry.input.min ?? 1)}" max="${num(entry.input.max ?? 1)}" value="${num(entry.input.min ?? 1)}" data-hxa-value="${i}">` : '';
        html += `<div class="hxa-action"><button type="button" data-hxa-act="${i}">${entry.roll ? '<i class="fas fa-dice-d6"></i> ' : ''}${esc(label)}${cost ? ` <span class="hxa-dim">(${esc(cost)})</span>` : ''}</button>${input}
          ${entry.hint ? `<div class="hxa-dim">${esc(entry.hint)}</div>` : ''}</div>`;
      });
      // what the passive upgrade effects add up to, next to what the sheet has entered
      const p = passiveBonuses(actorPowers(this.actor));
      const parts = [];
      if (p.lep) parts.push(`${t('card.lep')} +${p.lep}`);
      if (p.ini) parts.push(`Ini +${p.ini}`);
      if (p.coups) parts.push(`${t('resource.coups')} +${p.coups} <span class="hxa-dim">(${t('actions.sheet')}: +${num(res.coupsMaxMod)})</span>`);
      if (p.ideen) parts.push(`${t('resource.ideen')} +${p.ideen} <span class="hxa-dim">(${t('actions.sheet')}: +${num(res.ideenMaxMod)})</span>`);
      if (p.either) parts.push(`${t('resource.coups')} / ${t('resource.ideen')} +${p.either}`);
      for (const skill of p.skills) parts.push(`${esc(displayName(skill))} +2`);
      if (parts.length) html += `<hr><p class="hxa-dim"><strong>${t('actions.passive')}</strong><br>${parts.join(' · ')}</p>`;
      root.innerHTML = html;
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      result.querySelectorAll('button[data-hxa-act]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.preventDefault();
          this.#use(Number(button.dataset.hxaAct), result);
        });
      });
    }

    async #use(index, root) {
      const entry = this.entries?.[index];
      if (!entry) return;
      await useAction(this.actor, entry, num(root.querySelector(`input[data-hxa-value="${index}"]`)?.value) || 1);
      setTimeout(() => this.rendered && this.render(), 1200);
    }
  };
  return Panel;
}

/**
 * Carry out an entry of `listActions` for the owner of the actor: the GM's client takes the costs and runs it; an
 * entry with a roll opens the roll dialog of its skill. Used by the panel and by the spell tab.
 */
export async function useAction(actor, entry, value = 1) {
  if (!actor || !entry) return;
  const {request} = await import('./chat.mjs');
  const targets = [...(game.user?.targets ?? [])].map((tk) => tk.document?.uuid).filter(Boolean);
  // a downtime action as the price: without one nothing starts
  const listed = listActions(actor).find((a) => a.power === entry.power && a.id === entry.id);
  if (listed && num(totalCost(listed, value).fza) > have(actor, 'fza')) return ui.notifications.warn(t('actions.noDowntime', {name: actor.name}));
  request('act', {actorUuid: actor.uuid, power: entry.power, id: entry.id, value, targets});
  if (entry.roll) {
    // the test's modifier is set here as well, so the roll dialog has it from the start (the GM's copy may come later)
    const full = listActions(actor).find((a) => a.power === entry.power && a.id === entry.id) ?? entry;
    if (num(full.mod) && actor.isOwner) await addEffect(actor, ACTION_TEST, {skills: [].concat(full.roll ?? entry.roll), value: num(full.mod), time: Date.now()});
    const skill = [].concat(entry.roll).map((n) => actor.getSkillByName?.(n) ?? actor.items.find((i) => i.name === n)).find(Boolean);
    if (skill) actor.rollSkill(skill.id, {});
    else ui.notifications.warn(t('warn.noSkill', {skill: displayName([].concat(entry.roll)[0])}));
  }
}

/** A lightning-bolt button in the header of hunter sheets, next to the sheet's own menu. */
function onRenderHunterSheet(app, element) {
  const actor = app.document;
  if (actor?.documentName !== 'Actor' || !isHunter(actor) || !actor.isOwner) return;
  const root = element instanceof HTMLElement ? element : app.element;
  const header = root?.querySelector?.('.window-header');
  if (!header || header.querySelector('.hxa-actions-button')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'header-control icon fa-solid fa-bolt hxa-actions-button';
  button.dataset.tooltip = t('actions.title');
  button.setAttribute('aria-label', t('actions.title'));
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openActionPanel(actor);
  });
  const anchor = header.querySelector('[data-action="toggleControls"]');
  if (anchor) anchor.before(button);
  else header.append(button);
}

export function registerActionHooks() {
  Hooks.on('renderApplicationV2', onRenderHunterSheet);
}

export function openActionPanel(actor) {
  if (!actor || !isHunter(actor)) return null;
  const Cls = panelClass();
  const app = new Cls(actor);
  app.render(true);
  return app;
}
