/**
 * What a hunter can carry (Buch der Regeln 1, Ausbauregeln), in place of WFRP4e's encumbrance.
 *
 * HeXXen has no weights. Two things are limited:
 * - Consumables (elixirs, poisons, missiles such as grenades, special bullets and mighty powder): 15 units at hand.
 *   More can travel on animals or in vehicles, but are out of reach in a fight and are reloaded between fights.
 * - Wealth (Gulden and loot): twice the upkeep, at least 100 and at most 300 Gulden on the body. A pack animal takes
 *   400, a riding horse or war horse 200, a coach 1000 (one axle, one riding horse) or 1500 (two axles, two horses),
 *   a wagon 2000 (one axle, one pack animal) or 10000 (two axles, two pack animals), a chest keeps 1000 safe. An
 *   animal that pulls a vehicle carries nothing itself.
 *
 * Stowed units are a number on the item (`flags.hexxen-automation.stowed`); `api.countItem` and `api.consume` leave
 * them out while the hunter is in a fight. Animals, vehicles and chests are the items of those names on the sheet.
 */
import {MODULE_ID, t, esc, warn} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {party, assets, loot, upkeepOf} from './money.mjs';

const num = (v) => Math.trunc(Number(v) || 0);
export const HAND_LIMIT = 15;
const CONSUMABLE_TYPES = ['elixir', 'poison', 'missile'];

/* -------------------------------------------- */
/*  Consumables                                 */
/* -------------------------------------------- */

/** Elixirs, poisons and missiles count, and any other item marked as a consumable in the baggage window. */
export function isConsumable(item) {
  if (!item) return false;
  const flag = item.flags?.[MODULE_ID]?.consumable;
  if (flag === true || flag === false) return flag;
  return CONSUMABLE_TYPES.includes(item.type);
}
const qty = (item) => Math.max(0, num(item?.system?.quantity ?? 1));
export const stowedOf = (item) => Math.min(qty(item), Math.max(0, num(item?.flags?.[MODULE_ID]?.stowed)));
export const atHandOf = (item) => qty(item) - stowedOf(item);
export const consumables = (actor) => [...(actor?.items ?? [])].filter((i) => isConsumable(i) && qty(i) > 0);
export const handTotal = (actor) => consumables(actor).reduce((s, i) => s + atHandOf(i), 0);
export const stowedTotal = (actor) => consumables(actor).reduce((s, i) => s + stowedOf(i), 0);

/** Is the hunter in a running fight (stowed things are out of reach then)? */
export const inFight = (actor) => !!actor && game.combats.some((c) => c.started && c.combatants.some((cb) => cb.actorId === actor.id || cb.actor?.uuid === actor.uuid));

/** What the hunter can reach of an item right now. */
export const reachable = (item, actor = item?.parent) => (isConsumable(item) && inFight(actor) ? atHandOf(item) : qty(item));

async function setStowed(item, n) {
  const value = Math.min(qty(item), Math.max(0, num(n)));
  if (value === stowedOf(item) && num(item.flags?.[MODULE_ID]?.stowed) === value) return;
  await item.update({[`flags.${MODULE_ID}.stowed`]: value});
}

/* -------------------------------------------- */
/*  Animals, vehicles, chests                   */
/* -------------------------------------------- */

/** kind: pack | riding | vehicle | chest | ship; `needs` = draft animals a vehicle wants. */
const TRANSPORT = [
  {key: 'pack', test: /^Lasttier/i, kind: 'pack', capacity: 400},
  {key: 'riding', test: /^Reitpferd/i, kind: 'riding', capacity: 200},
  {key: 'war', test: /^Schlachtross/i, kind: 'riding', capacity: 200},
  {key: 'coach1', test: /^Kutsche, ?(1-Achser|einachsig)/i, kind: 'vehicle', capacity: 1000, needs: {riding: 1}},
  {key: 'coach2', test: /^Kutsche, ?(2-Achser|zweiachsig)/i, kind: 'vehicle', capacity: 1500, needs: {riding: 2}},
  {key: 'wagon1', test: /^Wagen, ?(1-Achser|einachsig)/i, kind: 'vehicle', capacity: 2000, needs: {pack: 1}},
  {key: 'wagon2', test: /^Wagen, ?(2-Achser|zweiachsig)/i, kind: 'vehicle', capacity: 10000, needs: {pack: 2}},
  {key: 'ship', test: /^Flussschiff/i, kind: 'ship', capacity: 0},
  {key: 'chest', test: /^Truhe/i, kind: 'chest', capacity: 1000}
];
const transportOf = (item) => TRANSPORT.find((x) => x.test.test(String(item?.name ?? ''))) ?? null;

/** The hunter's animals, vehicles and chests: one entry per unit, vehicles hitched to the animals they need. */
export function transports(actor) {
  const units = [];
  for (const item of actor?.items ?? []) {
    const def = transportOf(item);
    if (!def) continue;
    // the item's own text names its upkeep ("Unterhalt: +10 Gulden")
    const upkeep = num(String(item.system?.description ?? '').replace(/<[^>]+>/g, ' ').match(/Unterhalt:\s*\+?\s*(\d+)/i)?.[1]);
    for (let i = 0; i < Math.max(1, qty(item)); i++) units.push({...def, name: item.name, item, capacity: def.capacity, note: '', upkeep});
  }
  // vehicles take their draft animals first (the biggest vehicle first); an animal in harness carries nothing
  const free = (kind) => units.filter((u) => u.kind === kind && !u.pulling);
  for (const v of units.filter((u) => u.kind === 'vehicle').sort((a, b) => b.capacity - a.capacity)) {
    const [kind, n] = Object.entries(v.needs)[0];
    const team = free(kind).slice(0, n);
    if (team.length < n) {
      v.capacity = 0;
      v.note = t(`pack.needs.${kind}`, {n});
      continue;
    }
    for (const a of team) {
      a.pulling = true;
      a.capacity = 0;
      a.note = t('pack.pulling', {name: displayName(v.name)});
    }
  }
  for (const u of units) if (u.kind === 'ship') u.note = t('pack.ship');
  return units;
}

/** Can anything be stowed: an animal or vehicle of the hunter or of a companion? */
export const hasStowage = (actor) => [actor, ...party().filter((p) => p.id !== actor?.id)].some((h) => transports(h).some((u) => u.kind !== 'chest'));

/** What the hunter has to ride or load: 'riding' (a horse of their own), 'pack' (a pack animal) or ''. */
export function mountOf(actor) {
  const units = transports(actor);
  if (units.some((u) => u.kind === 'riding')) return 'riding';
  if (units.some((u) => u.kind === 'pack')) return 'pack';
  return '';
}

/** How the group travels: 'riding' when all have a horse, 'pack' when all have a horse or pack animal, else ''. */
export function travelMode(group = party()) {
  if (!group.length) return '';
  const modes = group.map(mountOf);
  if (modes.every((m) => m === 'riding')) return 'riding';
  if (modes.every((m) => m)) return 'pack';
  return '';
}

/* -------------------------------------------- */
/*  Wealth                                      */
/* -------------------------------------------- */

export const wealth = (actor) => assets(actor) + loot(actor);
/** On the body: twice the upkeep, between 100 and 300 Gulden. */
export const bodyLimit = (actor) => Math.min(300, Math.max(100, 2 * upkeepOf(actor)));

/** {body, carried (animals and vehicles), chests, total, wealth, over} */
export function capacity(actor) {
  const units = transports(actor);
  const body = bodyLimit(actor);
  const carried = units.filter((u) => u.kind !== 'chest').reduce((s, u) => s + u.capacity, 0);
  const chests = units.filter((u) => u.kind === 'chest').reduce((s, u) => s + u.capacity, 0);
  const total = body + carried + chests;
  const w = wealth(actor);
  return {body, carried, chests, total, wealth: w, over: Math.max(0, w - total)};
}

/** The same for a group: wealth can be spread over several shoulders. */
export function groupCapacity(group = party()) {
  const sum = {total: 0, wealth: 0};
  for (const h of group) {
    const c = capacity(h);
    sum.total += c.total;
    sum.wealth += c.wealth;
  }
  return {...sum, over: Math.max(0, sum.wealth - sum.total)};
}

/* -------------------------------------------- */
/*  The baggage window                          */
/* -------------------------------------------- */

let Window = null;
function windowClass() {
  if (Window) return Window;
  const {ApplicationV2} = foundry.applications.api;
  Window = class PackWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hxa-pack'], tag: 'section',
      window: {icon: 'fa-solid fa-suitcase', resizable: true},
      position: {width: 520, height: 620}
    };

    constructor(actor, options = {}) {
      super({...options, id: `hxa-pack-${actor.id}`});
      this.actor = actor;
    }

    get title() {
      return `${t('pack.title')}: ${this.actor.name}`;
    }

    async _renderHTML() {
      const actor = this.actor;
      const fight = inFight(actor);
      const stowage = hasStowage(actor);
      const hand = handTotal(actor);
      const cap = capacity(actor);
      const grp = groupCapacity();
      const units = transports(actor);
      const root = document.createElement('div');
      root.className = 'hxa-pack-body hxa-notranslate';
      const html = [];
      html.push(`<div class="hxa-pack-head">
        <span class="${hand > HAND_LIMIT ? 'hxa-pack-over' : ''}"><i class="fas fa-flask"></i> ${esc(t('pack.atHand', {n: hand, max: HAND_LIMIT}))}</span>
        <span><i class="fas fa-horse"></i> ${esc(t('pack.stowed', {n: stowedTotal(actor)}))}</span>
        <span class="${cap.over ? 'hxa-pack-over' : ''}"><i class="fas fa-coins"></i> ${esc(t('pack.wealth', {n: cap.wealth, max: cap.total}))}</span></div>`);
      if (hand > HAND_LIMIT) html.push(`<p class="hxa-pack-warn">${esc(t(stowage ? 'pack.tooMany' : 'pack.tooManyNoStowage', {n: hand - HAND_LIMIT}))}</p>`);
      if (cap.over) html.push(`<p class="hxa-pack-warn">${esc(t(grp.over ? 'pack.tooRich' : 'pack.tooRichShared', {n: cap.over}))}</p>`);
      if (fight) html.push(`<p class="hxa-dim">${esc(t('pack.inFight'))}</p>`);

      html.push(`<h3>${esc(t('pack.consumables'))}</h3>`);
      const list = consumables(actor).sort((a, b) => displayName(a.name).localeCompare(displayName(b.name)));
      if (!list.length) html.push(`<p class="hxa-dim">${esc(t('pack.none'))}</p>`);
      for (const item of list) {
        const h = atHandOf(item);
        const s = stowedOf(item);
        const can = !fight && actor.isOwner;
        html.push(`<div class="hxa-pack-row" data-item="${item.id}"><img src="${esc(item.img)}" alt="">
          <div class="hxa-pack-name"><strong>${esc(displayName(item.name))}</strong><div class="hxa-dim">${esc(t('pack.split', {hand: h, stowed: s}))}</div></div>
          <button type="button" data-pack="stowAll" data-tooltip="${esc(t('pack.stowAll'))}"${can && stowage && h > 0 ? '' : ' disabled'}><i class="fas fa-angles-right"></i></button>
          <button type="button" data-pack="stow" data-tooltip="${esc(t('pack.stowOne'))}"${can && stowage && h > 0 ? '' : ' disabled'}><i class="fas fa-angle-right"></i></button>
          <span class="hxa-pack-count">${s}</span>
          <button type="button" data-pack="take" data-tooltip="${esc(t('pack.takeOne'))}"${can && s > 0 ? '' : ' disabled'}><i class="fas fa-angle-left"></i></button>
          <button type="button" data-pack="takeAll" data-tooltip="${esc(t('pack.takeAll'))}"${can && s > 0 ? '' : ' disabled'}><i class="fas fa-angles-left"></i></button></div>`);
      }
      if (!stowage && list.length) html.push(`<p class="hxa-dim">${esc(t('pack.noStowage'))}</p>`);

      html.push(`<h3>${esc(t('pack.wealthTitle'))}</h3>`);
      html.push(`<div class="hxa-pack-line"><span>${esc(t('pack.onBody'))}</span><strong>${cap.body}</strong></div>`);
      for (const u of units) {
        html.push(`<div class="hxa-pack-line"><span>${esc(displayName(u.name))}${u.note ? ` <span class="hxa-dim">(${esc(u.note)})</span>` : ''}</span><strong>${u.kind === 'ship' ? '–' : u.capacity}</strong></div>`);
      }
      html.push(`<div class="hxa-pack-line hxa-pack-sum"><span>${esc(t('pack.canCarry'))}</span><strong>${cap.total}</strong></div>`);
      html.push(`<div class="hxa-pack-line"><span>${esc(t('pack.has', {assets: assets(actor), loot: loot(actor)}))}</span><strong class="${cap.over ? 'hxa-pack-over' : ''}">${cap.wealth}</strong></div>`);
      if (party().length > 1) html.push(`<div class="hxa-pack-line"><span>${esc(t('pack.group'))}</span><strong class="${grp.over ? 'hxa-pack-over' : ''}">${grp.wealth} / ${grp.total}</strong></div>`);
      const keep = units.reduce((s, u) => s + num(u.upkeep), 0);
      if (keep > 0) html.push(`<div class="hxa-pack-line"><span>${esc(t('pack.upkeep'))}</span><strong>+${keep}</strong></div>`);
      html.push(`<p class="hxa-dim">${esc(t('pack.rule'))}</p>`);

      // other things with a count can be marked as consumables (herbs, vials, special ammunition kept as equipment)
      const others = [...actor.items].filter((i) => !CONSUMABLE_TYPES.includes(i.type) && ['equipment', 'apparatus'].includes(i.type) && !transportOf(i)
        && (i.flags?.[MODULE_ID]?.consumable === true || qty(i) > 1));
      if (others.length && actor.isOwner) {
        html.push(`<details class="hxa-pack-others"><summary>${esc(t('pack.others'))}</summary>${others.sort((a, b) => displayName(a.name).localeCompare(displayName(b.name)))
          .map((i) => `<label class="hxa-pack-other"><input type="checkbox" data-mark="${i.id}"${i.flags?.[MODULE_ID]?.consumable === true ? ' checked' : ''}${fight ? ' disabled' : ''}> ${esc(displayName(i.name))} <span class="hxa-dim">× ${qty(i)}</span></label>`).join('')}</details>`);
      }
      root.innerHTML = html.join('');
      return root;
    }

    _replaceHTML(result, content) {
      const open = content.querySelector('details.hxa-pack-others')?.open;
      content.replaceChildren(result);
      if (open) result.querySelector('details.hxa-pack-others')?.setAttribute('open', '');
      result.querySelectorAll('button[data-pack]').forEach((b) => b.addEventListener('click', (event) => {
        event.preventDefault();
        const item = this.actor.items.get(b.closest('[data-item]')?.dataset.item);
        if (!item || inFight(this.actor)) return;
        const s = stowedOf(item);
        const next = {stow: s + 1, stowAll: qty(item), take: s - 1, takeAll: 0}[b.dataset.pack];
        setStowed(item, next).catch((e) => warn('stowing failed', e));
      }));
      result.querySelectorAll('input[data-mark]').forEach((box) => box.addEventListener('change', () => {
        const item = this.actor.items.get(box.dataset.mark);
        if (!item) return;
        item.update({[`flags.${MODULE_ID}.consumable`]: box.checked ? true : null, ...(box.checked ? {} : {[`flags.${MODULE_ID}.stowed`]: 0})}).catch((e) => warn('marking failed', e));
      }));
    }
  };
  return Window;
}

export function openPack(actor) {
  if (!actor || !isHunter(actor)) return null;
  const Cls = windowClass();
  const app = foundry.applications.instances.get(`hxa-pack-${actor.id}`) ?? new Cls(actor);
  app.render(true);
  return app;
}

/** Open baggage windows follow the sheet (items, money, a fight starting or ending). */
function refresh(actor) {
  if (!actor?.id) return;
  for (const app of foundry.applications.instances.values()) {
    if (app.rendered && String(app.id).startsWith('hxa-pack-') && (app.id === `hxa-pack-${actor.id}` || party().some((p) => p.id === actor.id))) app.render();
  }
}
function onPackItem(item) {
  if (item?.parent?.documentName === 'Actor') refresh(item.parent);
}
function onPackActor(actor) {
  refresh(actor);
}
function onPackCombat() {
  for (const app of foundry.applications.instances.values()) if (app.rendered && String(app.id).startsWith('hxa-pack-')) app.render();
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

function onPackChat(log, text) {
  if (!/^\/(pack|baggage|gepäck|gepaeck)\s*$/i.test(String(text ?? '').trim())) return true;
  const mine = game.user.character && isHunter(game.user.character) ? game.user.character
    : (canvas?.tokens?.controlled ?? []).map((tk) => tk.actor).find((a) => a && isHunter(a) && a.isOwner);
  if (!mine) ui.notifications.warn(t('money.noCharacter'));
  else openPack(mine);
  return false;
}

export function registerPack(api) {
  // the reminder at the start of a fight for hunters with too much at hand
  api.registerVirtualPowers((actor) => (isHunter(actor) && handTotal(actor) > HAND_LIMIT ? ['§Gepäck'] : []));
  api.registerPower('§Gepäck', {
    async combatStart({actor, notes}) {
      const hand = handTotal(actor);
      if (hand > HAND_LIMIT) notes.push(t('pack.startTooMany', {name: actorLabel(actor), n: hand, max: HAND_LIMIT}));
    }
  });
  Hooks.on('updateItem', onPackItem);
  Hooks.on('createItem', onPackItem);
  Hooks.on('deleteItem', onPackItem);
  Hooks.on('updateActor', onPackActor);
  Hooks.on('combatStart', onPackCombat);
  Hooks.on('deleteCombat', onPackCombat);
  Hooks.on('chatMessage', onPackChat);
  api.pack = {limit: HAND_LIMIT, isConsumable, atHand: atHandOf, stowed: stowedOf, reachable, handTotal, stowedTotal, consumables, transports, mountOf, travelMode,
    bodyLimit, capacity, groupCapacity, wealth, open: openPack};
}
