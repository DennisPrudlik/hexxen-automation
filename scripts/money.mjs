/**
 * Money, in the manner of the WFRP4e system's /pay, /credit and trade tools, built on the HeXXen system's own fields:
 * Vermögen (`system.temp.vermoegen`), Beutegut (`system.temp.loot`) and the upkeep the system works out
 * (`actor.useUpkeep()`, which other modules such as hexxen-fibel extend).
 *
 * Rules (Buch der Regeln 1, Ausbauregeln): everything on the price lists can be bought in a town; selling takes a
 * downtime action and brings the buying price; haggling is a Redekunst test, each success moves the price by 5 %, up
 * to 50 %, and the merchant's cunning is a penalty set by the GM or an elixir die. Loot of beaten enemies goes to the
 * hunters (a leader's loot is written "Jz x N": N per hunter). Upkeep is due after an adventure of some days or every
 * three travel stages; a hunter who cannot pay has to sell what raises it and then scrape by on downtime actions.
 *
 * Chat commands: /pay, /credit, /give, /upkeep, /loot, /market, /hxa (a list of them).
 */
import {MODULE_ID, SPELL_TYPE, t, esc, warn, isActiveGM, setting} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {noteCard, request} from './chat.mjs';
import {useAction} from './actions.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {capacity} from './pack.mjs';

const num = (v) => Math.trunc(Number(v) || 0);
const flagOf = (message) => message?.flags?.[MODULE_ID]?.money ?? null;
const DEAL = '§Handel';
const G = (n) => `${num(n)} ${t('money.gulden')}`;

export const assets = (actor) => num(actor?.system?.temp?.vermoegen);
export const loot = (actor) => num(actor?.system?.temp?.loot);
const skill = (actor, name) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === name)?.system?.value);

export async function addAssets(actor, n) {
  await actor.update({'system.temp.vermoegen': Math.max(0, assets(actor) + num(n))});
  return assets(actor);
}

export async function addLoot(actor, n) {
  await actor.update({'system.temp.loot': Math.max(0, loot(actor) + num(n))});
  return loot(actor);
}

/** What the system says a hunter's upkeep is (with everything other modules add to it). */
export function upkeepOf(actor) {
  try {
    const u = actor?.useUpkeep?.();
    if (u && Number.isFinite(Number(u.upkeepTotal))) return num(u.upkeepTotal);
  } catch (e) {
    warn('upkeep failed', e);
  }
  return 50 + num(actor?.system?.temp?.unterhalt) + num(actor?.system?.temp?.upkeepMod);
}

/**
 * The group: hunters the GM has selected; else player hunters with a token on the scene; else all player hunters.
 */
export function party() {
  const hunters = game.actors.filter((a) => isHunter(a) && a.hasPlayerOwner);
  const selected = [...new Set((canvas?.tokens?.controlled ?? []).map((tk) => tk.actor).filter((a) => a && isHunter(a)))];
  if (game.user?.isGM && selected.length) return selected;
  const here = hunters.filter((a) => canvas?.scene?.tokens?.some((tk) => tk.actorId === a.id));
  return here.length ? here : hunters;
}

/** The hunter a user acts for: the assigned character, else a selected hunter token they own. */
function ownHunter() {
  const selected = (canvas?.tokens?.controlled ?? []).map((tk) => tk.actor).find((a) => a && isHunter(a) && a.isOwner);
  if (game.user?.isGM) return selected ?? null;
  return game.user?.character && isHunter(game.user.character) ? game.user.character : selected ?? null;
}

/* -------------------------------------------- */
/*  Loot of beaten enemies                      */
/* -------------------------------------------- */

const plain = (html) => String(html ?? '').replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');

/** {each, flat}: "Jz x N Gulden" gives N per hunter, "N Gulden" N in all, "keines" nothing; plus the system's fields. */
export function lootOf(npc) {
  const sys = npc?.system ?? {};
  const text = plain(sys.notes);
  let each = num(sys.loot?.base);
  let flat = num(sys.loot?.mod ?? sys.lootMod);
  const m = text.match(/Beutegut\s*:?\s*([^\n]{0,60})/i);
  if (m && !/^\s*kein/i.test(m[1])) {
    const perHunter = m[1].match(/Jz\s*[x×*]\s*(\d+)|(\d+)\s*[x×*]\s*Jz/i);
    const total = m[1].match(/(\d+)\s*Gulden/i);
    if (perHunter) each += num(perHunter[1] ?? perHunter[2]);
    else if (total) flat += num(total[1]);
  }
  return {each, flat};
}

const beaten = (combatant) => !!combatant?.defeated || !!combatant?.actor?.statuses?.has?.('dead');

/** The loot of a fight: shares per hunter in it. */
export function fightLoot(combat) {
  const hunters = [...new Set(combat.combatants.map((c) => c.actor).filter((a) => a && isHunter(a)))];
  let each = 0;
  let flat = 0;
  const from = [];
  for (const c of combat.combatants) {
    if (!c.actor || isHunter(c.actor) || !beaten(c)) continue;
    const l = lootOf(c.actor);
    if (!l.each && !l.flat) continue;
    each += l.each;
    flat += l.flat;
    from.push(c.token?.name ?? c.actor.name);
  }
  const n = Math.max(1, hunters.length);
  const shares = hunters.map((h, i) => ({uuid: h.uuid, name: h.name, amount: each + Math.floor(flat / n) + (i < flat % n ? 1 : 0)}));
  return {shares, total: each * n + flat, from};
}

/* -------------------------------------------- */
/*  Cards                                       */
/* -------------------------------------------- */

const TITLES = {credit: 'money.creditTitle', pay: 'money.payTitle', upkeep: 'money.upkeepTitle', loot: 'money.lootTitle'};
const ICONS = {credit: 'fa-coins', pay: 'fa-hand-holding-dollar', upkeep: 'fa-house-chimney', loot: 'fa-sack-dollar'};
const BUTTON = {credit: 'money.claim', pay: 'money.payButton', upkeep: 'money.collect', loot: 'money.handOut'};
const DONE = {credit: 'money.claimed', pay: 'money.paid', upkeep: 'money.collected', loot: 'money.handedOut'};
const gmOnly = (kind) => kind === 'upkeep' || kind === 'loot';

function cardHTML(m) {
  const sub = [
    m.reason ? esc(m.reason) : '',
    m.kind === 'credit' ? esc(m.asLoot ? t('money.asLoot') : t('money.asAssets')) : '',
    m.kind === 'upkeep' && num(m.factor) > 1 ? esc(t('money.factor', {n: num(m.factor)})) : '',
    m.kind === 'loot' && m.from?.length ? esc(t('money.lootFrom', {list: m.from.join(', ')})) : ''
  ].filter(Boolean).join(' · ');
  const rows = (m.rows ?? []).map((r, i) => {
    const state = r.done
      ? `<span class="hxa-money-done"><i class="fas fa-check"></i> ${esc(t(DONE[m.kind]))}</span>`
      : r.short ? `<span class="hxa-money-short">${esc(t('money.short', {n: r.short}))}</span>` : '';
    const button = r.done ? '' : `<button type="button" data-hxa-money="row" data-index="${i}">${esc(t(BUTTON[m.kind]))}</button>`;
    const info = m.kind === 'upkeep' ? `<span class="hxa-dim">${esc(t('money.has', {n: r.assets ?? 0}))}</span>` : '';
    const over = r.done && num(r.over) > 0 ? `<span class="hxa-money-short">${esc(t('money.over', {n: num(r.over)}))}</span>` : '';
    const second = [info, state, over].filter(Boolean).join(' ');
    return `<div class="hxa-money-row" data-index="${i}"><div class="hxa-money-line"><span class="hxa-money-name">${esc(r.name)}</span><strong>${esc(G(r.amount))}</strong></div>
      ${second || button ? `<div class="hxa-money-line hxa-money-sub"><span>${second}</span>${button}</div>` : ''}</div>`;
  }).join('');
  const all = (m.rows ?? []).some((r) => !r.done) && (m.rows ?? []).length > 1
    ? `<button type="button" class="hxa-gm-only" data-hxa-money="all">${esc(t(m.kind === 'upkeep' ? 'money.collectAll' : m.kind === 'loot' ? 'money.handOutAll' : m.kind === 'credit' ? 'money.giveAll' : 'money.payAll'))}</button>` : '';
  const rule = m.kind === 'upkeep' && (m.rows ?? []).some((r) => r.short) ? `<p class="hxa-dim">${esc(t('money.noMoneyRule'))}</p>` : '';
  return `<div class="hxa-card hxa-money hxa-notranslate"><header><i class="fas ${ICONS[m.kind]}"></i> ${esc(t(TITLES[m.kind], {n: num(m.total)}))}</header>
    ${sub ? `<div class="hxa-dim">${sub}</div>` : ''}<div class="hxa-money-rows">${rows}</div>${all}${rule}</div>`;
}

async function postCard(money) {
  const whisper = gmOnly(money.kind) ? game.users.filter((u) => u.isGM).map((u) => u.id) : undefined;
  return ChatMessage.create({content: cardHTML(money), speaker: {alias: t('card.title')}, whisper, flags: {[MODULE_ID]: {money}}});
}

/** Buttons of a money card: shown to whoever may press them. */
export function decorateMoneyCard(message, root) {
  const m = flagOf(message);
  if (!m) return;
  const may = (row) => {
    if (game.user.isGM) return true;
    if (gmOnly(m.kind)) return false;
    try {
      return !!fromUuidSync(row.uuid)?.isOwner;
    } catch (e) {
      return false;
    }
  };
  root.querySelectorAll('[data-hxa-money="row"]').forEach((b) => {
    const row = m.rows?.[Number(b.dataset.index)];
    if (!row || !may(row)) return b.remove();
    b.addEventListener('click', (event) => {
      event.preventDefault();
      b.disabled = true;
      request('money', {op: 'row', messageId: message.id, index: Number(b.dataset.index)});
    });
  });
  root.querySelectorAll('[data-hxa-money="all"]').forEach((b) => {
    if (!game.user.isGM) return b.remove();
    b.addEventListener('click', (event) => {
      event.preventDefault();
      b.disabled = true;
      request('money', {op: 'all', messageId: message.id});
    });
  });
}

/** Carry out one row of a card; returns the changed row. */
async function settle(m, row) {
  const doc = await fromUuid(row.uuid);
  const actor = doc?.actor ?? doc;
  if (!actor || row.done) return row;
  switch (m.kind) {
    case 'credit':
      if (m.asLoot) await addLoot(actor, row.amount);
      else await addAssets(actor, row.amount);
      return {...row, done: true, over: capacity(actor).over};
    case 'loot':
      await addLoot(actor, row.amount);
      return {...row, done: true, over: capacity(actor).over};
    case 'pay':
    case 'upkeep': {
      const have = assets(actor);
      if (have < row.amount) return {...row, short: row.amount - have, assets: have};
      await addAssets(actor, -row.amount);
      return {...row, done: true, short: 0, assets: assets(actor)};
    }
  }
  return row;
}

/** GM side of a money button. */
export async function handleMoney(data, user) {
  if (data.op === 'give') return give(data, user);
  const message = game.messages.get(data.messageId);
  const m = flagOf(message);
  if (!m) return;
  const rows = foundry.utils.deepClone(m.rows ?? []);
  const indices = data.op === 'all' ? rows.map((r, i) => i) : [num(data.index)];
  if (data.op === 'all' && !user?.isGM) return;
  for (const i of indices) {
    const row = rows[i];
    if (!row || row.done) continue;
    if (!user?.isGM) {
      if (gmOnly(m.kind)) continue;
      const doc = await fromUuid(row.uuid);
      if (!(doc?.actor ?? doc)?.testUserPermission?.(user, 'OWNER')) continue;
    }
    rows[i] = await settle(m, row);
  }
  const money = {...m, rows};
  await message.update({content: cardHTML(money), [`flags.${MODULE_ID}.money`]: money});
}

async function give({fromUuid: from, toUuid: to, amount}, user) {
  const a = await fromUuid(from);
  const b = await fromUuid(to);
  const giver = a?.actor ?? a;
  const taker = b?.actor ?? b;
  const n = num(amount);
  if (!giver || !taker || n < 1) return;
  if (!(user?.isGM || giver.testUserPermission(user, 'OWNER'))) return;
  if (assets(giver) < n) {
    await noteCard(`<div class="hxa-line">${esc(t('money.cannotGive', {name: actorLabel(giver), n}))}</div>`);
    return;
  }
  await addAssets(giver, -n);
  await addAssets(taker, n);
  await noteCard(`<header><i class="fas fa-coins"></i> ${esc(t('money.gaveTitle'))}</header><div class="hxa-line">${esc(t('money.gave', {from: actorLabel(giver), to: actorLabel(taker), n}))}</div>`);
}

/* -------------------------------------------- */
/*  Commands                                    */
/* -------------------------------------------- */

/** "/credit 100 each loot for the bounty" → {amount, words, reason} */
function parseArgs(text) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  let amount = 0;
  const flags = new Set();
  const rest = [];
  for (const w of words) {
    if (!amount && /^\d+$/.test(w)) amount = num(w);
    else if (/^(each|je|jeder)$/i.test(w)) flags.add('each');
    else if (/^(loot|beute|beutegut)$/i.test(w)) flags.add('loot');
    else if (/^[x×]\d+$/i.test(w)) flags.add(`x${num(w.slice(1))}`);
    else if (/^(for|für)$/i.test(w) && !rest.length) continue;
    else rest.push(w);
  }
  return {amount, flags, reason: rest.join(' ').replace(/^for=|^für=/i, '')};
}

const byName = (text) => {
  const q = String(text ?? '').trim().toLowerCase();
  if (!q) return null;
  const hunters = game.actors.filter((a) => isHunter(a));
  return hunters.find((a) => a.name.toLowerCase() === q) ?? hunters.find((a) => a.name.toLowerCase().includes(q)) ?? null;
};

const warnUser = (key, data) => ui.notifications.warn(t(key, data));

export async function runCommand(cmd, text) {
  const {amount, flags, reason} = parseArgs(text);
  switch (cmd) {
    case 'credit': {
      if (!game.user.isGM) return warnUser('money.gmOnly');
      if (amount < 1) return warnUser('money.usage.credit');
      const group = party();
      if (!group.length) return warnUser('money.noParty');
      const each = flags.has('each');
      const share = each ? amount : Math.floor(amount / group.length);
      const rest = each ? 0 : amount % group.length;
      const rows = group.map((h, i) => ({uuid: h.uuid, name: h.name, amount: share + (i < rest ? 1 : 0)}));
      return postCard({kind: 'credit', total: each ? amount * group.length : amount, reason, asLoot: flags.has('loot'), rows});
    }
    case 'pay': {
      if (amount < 1) return warnUser('money.usage.pay');
      if (game.user.isGM) {
        const group = party();
        if (!group.length) return warnUser('money.noParty');
        return postCard({kind: 'pay', total: amount, reason, rows: group.map((h) => ({uuid: h.uuid, name: h.name, amount}))});
      }
      const me = ownHunter();
      if (!me) return warnUser('money.noCharacter');
      if (assets(me) < amount) return warnUser('money.tooPoor', {n: amount, have: assets(me)});
      await addAssets(me, -amount);
      return ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}), content: `<div class="hxa-card hxa-money"><div class="hxa-line"><i class="fas fa-coins"></i> ${esc(t('money.paidNote', {name: me.name, n: amount}))}${reason ? ` – ${esc(reason)}` : ''}</div></div>`});
    }
    case 'give': {
      if (amount < 1) return warnUser('money.usage.give');
      const me = ownHunter();
      const target = byName(reason);
      if (!me) return warnUser('money.noCharacter');
      if (!target || target === me) return warnUser('money.usage.give');
      return request('money', {op: 'give', fromUuid: me.uuid, toUuid: target.uuid, amount});
    }
    case 'upkeep': {
      if (!game.user.isGM) return warnUser('money.gmOnly');
      const group = party();
      if (!group.length) return warnUser('money.noParty');
      const factor = Math.max(1, ...[...flags].filter((f) => /^x\d+$/.test(f)).map((f) => num(f.slice(1))));
      return upkeepCard(group, factor, reason);
    }
    case 'loot': {
      if (!game.user.isGM) return warnUser('money.gmOnly');
      const combat = game.combat;
      if (!combat) return warnUser('money.noFight');
      return lootCard(combat, {force: true});
    }
    case 'market': {
      const me = ownHunter();
      if (!me) return warnUser('money.noCharacter');
      return openMarket(me);
    }
    case 'hxa':
    default:
      return ChatMessage.create({whisper: [game.user.id], speaker: {alias: t('card.title')},
        content: `<div class="hxa-card hxa-info"><header><i class="fas fa-terminal"></i> ${esc(t('money.helpTitle'))}</header>${['credit', 'pay', 'give', 'upkeep', 'loot', 'market', 'downtime', 'travel', 'night', 'scar', 'corruption', 'madness', 'pack', 'panic', 'ship', 'sail', 'passage', 'creation', 'factions']
          .map((c) => `<div class="hxa-line"><code>/${c}</code> – ${esc(t(`money.help.${c}`))}</div>`).join('')}</div>`});
  }
}

function onChatMessage(log, text) {
  const m = String(text ?? '').trim().match(/^\/(pay|credit|give|upkeep|loot|market|hxa)(?:\s+(.*))?$/i);
  if (!m) return true;
  runCommand(m[1].toLowerCase(), m[2] ?? '').catch((e) => warn(`/${m[1]} failed`, e));
  return false;
}

/** An upkeep card for these hunters (GM only); `factor` for a long phase or several travel stretches. */
export async function upkeepCard(group, factor = 1, reason = '') {
  const rows = group.map((h) => ({uuid: h.uuid, name: h.name, amount: upkeepOf(h) * Math.max(1, num(factor)), assets: assets(h)}));
  return postCard({kind: 'upkeep', total: rows.reduce((s, r) => s + r.amount, 0), reason, factor: Math.max(1, num(factor)), rows});
}

/** The loot card of a fight (GM only). */
export async function lootCard(combat, {force = false} = {}) {
  const {shares, total, from} = fightLoot(combat);
  if (!shares.length || (!total && !force)) return null;
  if (!total) return warnUser('money.noLoot');
  return postCard({kind: 'loot', total, from, rows: shares});
}

async function onFightLoot(combat) {
  if (!isActiveGM() || !setting('enabled')) return;
  try {
    if (game.settings.get(MODULE_ID, 'lootCard') && num(combat.round) > 0) await lootCard(combat);
  } catch (e) {
    warn('loot card failed', e);
  }
}

/* -------------------------------------------- */
/*  The market                                  */
/* -------------------------------------------- */

const dealOf = (actor) => effectsOf(actor).find((e) => e.name === DEAL) ?? null;
const pctFor = (successes) => Math.min(50, 5 * Math.max(0, num(successes)));
const priceFor = (deal, successes) => {
  const base = num(deal.unit) * Math.max(1, num(deal.qty));
  const pct = pctFor(successes);
  return deal.kind === 'buy' ? Math.ceil(base * (100 - pct) / 100) : Math.floor(base * (100 + pct) / 100);
};

/** Carries out a deal on the GM's client: pays, hands over and posts what happened. */
async function closeDeal(actor, deal, successes, notes) {
  const price = priceFor(deal, successes);
  const pct = pctFor(successes);
  const haggled = successes !== null ? ` (${t(num(successes) === 1 ? 'money.haggledOne' : 'money.haggled', {n: num(successes), pct})})` : '';
  if (deal.kind === 'buy') {
    if (assets(actor) < price) {
      notes.push(t('money.cannotAfford', {name: actorLabel(actor), item: displayName(deal.item), n: price, have: assets(actor)}));
      return;
    }
    let source = null;
    try {
      source = await fromUuid(deal.uuid);
    } catch (e) {
      source = null;
    }
    if (!source) {
      notes.push(t('money.goneItem', {item: displayName(deal.item)}));
      return;
    }
    await addAssets(actor, -price);
    const same = actor.items.find((i) => i.name === source.name && i.type === source.type && i.system?.quantity !== undefined);
    if (same) await same.update({'system.quantity': num(same.system.quantity) + num(deal.qty)});
    else {
      const data = source.toObject();
      delete data._id;
      if (data.system && 'quantity' in data.system) data.system.quantity = num(deal.qty);
      await CONFIG.Item.documentClass.create(data, {parent: actor});
    }
    notes.push(t('money.bought', {name: actorLabel(actor), qty: num(deal.qty), item: displayName(deal.item), n: price}) + haggled);
    return;
  }
  const item = actor.items.get(deal.itemId);
  if (!item) {
    notes.push(t('money.goneItem', {item: displayName(deal.item)}));
    return;
  }
  const have = Math.max(1, num(item.system?.quantity ?? 1));
  const qty = Math.min(have, Math.max(1, num(deal.qty)));
  if (qty >= have) await item.delete();
  else await item.update({'system.quantity': have - qty});
  await addAssets(actor, price);
  notes.push(t('money.sold', {name: actorLabel(actor), qty, item: displayName(deal.item), n: price}) + haggled);
  // a market day bought with a downtime action covers every sale of that day
  notes.push(effectsOf(actor).find((e) => e.name === '§Freizeit')?.market ? t('money.marketDay') : t('money.sellTime'));
}

/** The pending deal is a power of the hunter: one action at the list price, one that haggles with Redekunst. */
function registerDealPower(api) {
  api.registerPower(DEAL, {
    actions: ({actor}) => {
      const deal = dealOf(actor);
      if (!deal) return null;
      const what = `${num(deal.qty)} × ${displayName(deal.item)}`;
      const out = [{id: 'deal', label: t(deal.kind === 'buy' ? 'money.buyAtList' : 'money.sellAtList', {what, n: priceFor(deal, 0)}), cost: {}}];
      if (skill(actor, 'Redekunst') > 0) out.push({id: 'haggle', label: t('money.haggleWhat', {what}), cost: {}, roll: 'Redekunst', ...(num(deal.malus) ? {mod: -Math.min(5, num(deal.malus))} : {})});
      out.push({id: 'cancel', label: t('money.cancel'), cost: {}});
      return out;
    },
    async act({id, actor, successes, notes}) {
      const deal = dealOf(actor);
      if (!deal) return;
      await removeEffect(actor, DEAL);
      if (id === 'cancel') return;
      await closeDeal(actor, deal, id === 'haggle' ? num(successes) : null, notes);
    }
  });
}

let Market = null;
function marketClass() {
  if (Market) return Market;
  const {ApplicationV2} = foundry.applications.api;
  Market = class MarketWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hxa-market'], tag: 'section',
      window: {icon: 'fa-solid fa-scale-balanced', resizable: true},
      position: {width: 560, height: 640}
    };

    constructor(actor, options = {}) {
      super({...options, id: `hxa-market-${actor.id}`});
      this.actor = actor;
      this.pane = 'buy';
      this.query = '';
      this.goods = null;
    }

    get title() {
      return `${t('money.marketTitle')}: ${this.actor.name}`;
    }

    /** Items with a price (system.cost) from all item compendia and the world. */
    async loadGoods() {
      if (this.goods) return this.goods;
      const seen = new Map();
      const add = (name, uuid, cost, type, img, source) => {
        // spells carry their Quintessence in the same field: they are no goods
        if (num(cost) < 1 || ['skill', 'role', 'profession', 'ability', 'abilityEffect', 'motivation', 'state', SPELL_TYPE].includes(type)) return;
        if (!seen.has(name)) seen.set(name, {name, uuid, cost: num(cost), type, img, source});
      };
      for (const item of game.items) add(item.name, item.uuid, item.system?.cost, item.type, item.img, t('money.worldItems'));
      for (const pack of game.packs.filter((p) => p.documentName === 'Item')) {
        try {
          const index = await pack.getIndex({fields: ['system.cost', 'type', 'img']});
          for (const e of index) add(e.name, e.uuid, e.system?.cost, e.type, e.img, pack.title);
        } catch (e) { /* a pack that cannot be read */ }
      }
      this.goods = [...seen.values()].sort((a, b) => displayName(a.name).localeCompare(displayName(b.name)));
      return this.goods;
    }

    async _renderHTML() {
      const actor = this.actor;
      const goods = this.pane === 'buy' ? await this.loadGoods() : [];
      const q = this.query.toLowerCase();
      const own = actor.items.filter((i) => i.type !== SPELL_TYPE && num(i.system?.cost) > 0).sort((a, b) => displayName(a.name).localeCompare(displayName(b.name)));
      const malus = game.settings.get(MODULE_ID, 'marketMalus');
      const canHaggle = skill(actor, 'Redekunst') > 0;
      const root = document.createElement('div');
      root.className = 'hxa-market-body hxa-notranslate';
      const row = (key, img, label, sub, price, max) => `<div class="hxa-market-row" data-key="${esc(key)}">
          <img src="${esc(img || 'icons/svg/item-bag.svg')}" alt=""><div class="hxa-market-name">${esc(label)}${sub ? `<div class="hxa-dim">${esc(sub)}</div>` : ''}</div>
          <strong>${esc(G(price))}</strong><input type="number" min="1" max="${max}" value="1" data-qty>
          <button type="button" data-market="deal">${esc(t(this.pane === 'buy' ? 'money.buy' : 'money.sell'))}</button>
          <button type="button" data-market="haggle"${canHaggle ? '' : ' disabled'} data-tooltip="${esc(canHaggle ? t('money.haggleHint') : t('money.noRedekunst'))}"><i class="fas fa-dice-d6"></i></button></div>`;
      const list = this.pane === 'buy'
        ? goods.filter((g) => !q || displayName(g.name).toLowerCase().includes(q) || g.name.toLowerCase().includes(q)).slice(0, 200)
          .map((g) => row(g.uuid, g.img, displayName(g.name), g.source, g.cost, 99)).join('')
        : own.map((i) => row(i.id, i.img, displayName(i.name), `${t('money.owned')}: ${Math.max(1, num(i.system?.quantity ?? 1))}`, num(i.system.cost), Math.max(1, num(i.system?.quantity ?? 1)))).join('');
      root.innerHTML = `
        <div class="hxa-market-head">
          <span><i class="fas fa-coins"></i> ${esc(t('money.assets'))}: <strong>${esc(G(assets(actor)))}</strong></span>
          <span><i class="fas fa-sack-dollar"></i> ${esc(t('money.loot'))}: <strong>${esc(G(loot(actor)))}</strong></span>
          <span>${esc(displayName('Redekunst'))}: <strong>${skill(actor, 'Redekunst')}</strong></span>
          ${game.user.isGM ? `<label class="hxa-market-malus">${esc(t('money.merchant'))} <select data-market="malus">${[-1, 0, 1, 2, 3, 4, 5].map((v) => `<option value="${v}"${v === num(malus) ? ' selected' : ''}>${v < 0 ? esc(t('money.elixirDie')) : `−${v}`}</option>`).join('')}</select></label>` : ''}
        </div>
        <nav class="hxa-market-nav"><a data-pane="buy" class="${this.pane === 'buy' ? 'active' : ''}">${esc(t('money.buyTab'))}</a><a data-pane="sell" class="${this.pane === 'sell' ? 'active' : ''}">${esc(t('money.sellTab'))}</a></nav>
        ${this.pane === 'buy' ? `<input type="search" class="hxa-market-search" placeholder="${esc(t('money.search'))}" value="${esc(this.query)}">` : `<p class="hxa-dim">${esc(t(effectsOf(actor).find((e) => e.name === '§Freizeit')?.market ? 'money.marketDay' : 'money.sellRule'))}</p>`}
        <div class="hxa-market-list">${list || `<p class="hxa-dim">${esc(t(this.pane === 'buy' ? 'money.noGoods' : 'money.nothingToSell'))}</p>`}</div>
        <p class="hxa-dim">${esc(t('money.haggleRule'))}</p>`;
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      result.querySelectorAll('[data-pane]').forEach((a) => a.addEventListener('click', (event) => {
        event.preventDefault();
        this.pane = a.dataset.pane;
        this.render();
      }));
      const search = result.querySelector('.hxa-market-search');
      search?.addEventListener('change', () => {
        this.query = search.value;
        this.render();
      });
      result.querySelector('[data-market="malus"]')?.addEventListener('change', async (event) => {
        await game.settings.set(MODULE_ID, 'marketMalus', num(event.target.value));
      });
      result.querySelectorAll('.hxa-market-row button[data-market]').forEach((b) => b.addEventListener('click', (event) => {
        event.preventDefault();
        const rowEl = b.closest('.hxa-market-row');
        this.#trade(rowEl.dataset.key, num(rowEl.querySelector('[data-qty]')?.value) || 1, b.dataset.market === 'haggle');
      }));
    }

    async #trade(key, qty, haggle) {
      const actor = this.actor;
      let deal;
      if (this.pane === 'buy') {
        const good = (this.goods ?? []).find((g) => g.uuid === key);
        if (!good) return;
        deal = {kind: 'buy', uuid: good.uuid, item: good.name, unit: good.cost, qty};
      } else {
        const item = actor.items.get(key);
        if (!item) return;
        deal = {kind: 'sell', itemId: item.id, item: item.name, unit: num(item.system.cost), qty: Math.min(qty, Math.max(1, num(item.system?.quantity ?? 1)))};
      }
      if (deal.kind === 'buy' && !haggle && assets(actor) < deal.unit * deal.qty) return warnUser('money.tooPoor', {n: deal.unit * deal.qty, have: assets(actor)});
      const malus = num(game.settings.get(MODULE_ID, 'marketMalus'));
      deal.malus = malus >= 0 ? malus : Math.ceil(Math.random() * 6);
      await addEffect(actor, DEAL, deal);
      await new Promise((r) => setTimeout(r, 250));
      await useAction(actor, haggle ? {power: DEAL, id: 'haggle', roll: 'Redekunst'} : {power: DEAL, id: 'deal'});
      setTimeout(() => this.rendered && this.render(), 1500);
    }
  };
  return Market;
}

export function openMarket(actor) {
  if (!actor || !isHunter(actor)) return null;
  const Cls = marketClass();
  const app = foundry.applications.instances.get(`hxa-market-${actor.id}`) ?? new Cls(actor);
  app.render(true);
  return app;
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerMoneySettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {name: `HXA.settings.${key}.name`, hint: `HXA.settings.${key}.hint`, scope: 'world', ...data});
  reg('lootCard', {config: true, type: Boolean, default: true});
  reg('marketMalus', {config: false, type: Number, default: -1});
}

export function registerMoney(api) {
  registerDealPower(api);
  Hooks.on('chatMessage', onChatMessage);
  Hooks.on('deleteCombat', onFightLoot);
  api.money = {assets, loot, addAssets, addLoot, upkeepOf, party, lootOf, fightLoot, lootCard, run: runCommand, openMarket};
}
