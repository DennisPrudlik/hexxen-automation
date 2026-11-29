/**
 * Spells as items of their own, the way the WFRP4e system handles them: an item type "Spell" with its own sheet, a
 * Spells tab on the hunter sheet that lists the known spells with their casting time, cost and test, cast buttons on
 * every row, and a chat card for every cast.
 *
 * The type is declared in module.json (documentTypes → Item → spell), so its full name is "hexxen-automation.spell".
 * The HeXXen system ignores items it does not know, so a spell shows nowhere but in the Spells tab.
 *
 * A spell item counts as the power "Zauber: <key>" (see `powerItems` in scripting.mjs). The key is the German spell
 * name the automation knows (Wunden heilen, Zahlenreihe …); a spell without a known key is cast generically: costs,
 * test and the chat card come from the item's own fields. Packs describe the spells they automate with
 * `api.spells.define(key, {teachings, time, ap, cost, corruption, img, source, hint})`.
 *
 * Items named "Zauber: <name>" (the convention of 0.43.0) still work and are listed in the tab as well.
 */
import {MODULE_ID, SPELL_TYPE, SPELL_PREFIX, t, esc, warn} from './const.mjs';
import {isHunter} from './actor-io.mjs';
import {listActions, useAction, costLabel} from './actions.mjs';
import {actorPowers, powerHandlers} from './scripting.mjs';
import {displayName} from './translate.mjs';

const num = (v) => Math.trunc(Number(v) || 0);
const TAB = 'hxa-spells';
const DEFAULT_IMG = 'icons/magic/symbols/runes-star-blue.webp';
export const SPELL_TIMES = ['fight', 'reaction', 'any', 'story', 'downtime'];
const FIGHT_TIMES = ['fight', 'reaction', 'any'];
const SKILLS = ['Akademisches Wissen', 'Akrobatik', 'Armbrüste', 'Aufmerksamkeit', 'Ausweichen', 'Dolche', 'Erste Hilfe', 'Fausthieb',
  'Fechtwaffen', 'Fingerfertigkeit', 'Geistesstärke', 'Handwerken', 'Heimlichkeit', 'Muskelspiel', 'Musketen', 'Mystisches Wissen', 'Pistolen',
  'Praktisches Wissen', 'Recherche', 'Redekunst', 'Schlagwaffen', 'Schwerter', 'Seefahrt', 'Stangenwaffen', 'Unempfindlichkeit', 'Wurfwaffen'];
/** powers that make a hunter a caster: the Spells tab shows for them even before the first spell is on the sheet */
const CASTER_POWERS = ['Mystische Tradition', 'Grundlegendes Zauberwissen', 'Fortgeschrittenes Zauberwissen', 'Spirituelle Mystik', 'Das fünfte Element',
  'Beherrscher der Quintessenz', 'Zauberentladung'];
const TextEditor = () => foundry.applications.ux.TextEditor.implementation;

/* -------------------------------------------- */
/*  What the packs know about spells            */
/* -------------------------------------------- */

const catalogue = new Map();

/** Describe an automated spell (fields are merged): teachings, time, ap, cost, corruption, img, source, hint(). */
export function defineSpell(key, meta = {}) {
  if (key) catalogue.set(key, {...(catalogue.get(key) ?? {}), ...meta});
}

/** Has a pack registered handlers for this spell? */
export function automated(key) {
  return powerHandlers(`${SPELL_PREFIX}${key}`).some((h) => typeof h.actions === 'function' || typeof h.options === 'function');
}

export const isSpellItem = (item) => item?.type === SPELL_TYPE || String(item?.name ?? '').startsWith(SPELL_PREFIX);

/** The automation key of a spell item; old "Zauber: X" items give X. */
export function spellKey(item) {
  if (!item) return '';
  if (item.type === SPELL_TYPE) return String(item.system?.key ?? '').trim() || item.name;
  return String(item.name ?? '').startsWith(SPELL_PREFIX) ? item.name.slice(SPELL_PREFIX.length) : '';
}

export function spellItems(actor) {
  return [...(actor?.items ?? [])].filter(isSpellItem).sort((a, b) => spellTitle(a).localeCompare(spellTitle(b)));
}

/** The name shown for a spell: the item name, translated; old "Zauber: X" items without the prefix. */
export function spellTitle(item) {
  const key = item?.type === SPELL_TYPE ? item.name : spellKey(item) || item?.name;
  return displayName(key);
}

/** The fields of a spell; old items borrow them from the catalogue. */
export function spellData(item) {
  const key = spellKey(item);
  const meta = catalogue.get(key) ?? {};
  const base = {key, teachings: (meta.teachings ?? ''), time: meta.time ?? 'fight', ap: meta.ap ?? 3, cost: meta.cost ?? 1,
    skill: meta.skill ?? 'Mystisches Wissen', modifier: 0, corruption: !!meta.corruption, source: meta.source ?? '', description: ''};
  if (item?.type === SPELL_TYPE) {
    const own = typeof item.system?.toObject === 'function' ? item.system.toObject() : {...item.system};
    return {...base, ...own, key, automated: automated(key)};
  }
  return {...base, description: String(item?.system?.description ?? ''), automated: automated(key)};
}

export function timeLabel(d) {
  const ap = num(d.ap);
  switch (d.time) {
    case 'reaction': return ap ? `${t('spell.times.reaction')}, ${ap} AP` : t('spell.times.reaction');
    case 'any': return ap ? t('spell.times.anyAp', {ap}) : t('spell.times.any');
    case 'story': return t('spell.times.story');
    case 'downtime': return t('spell.times.downtime');
    default: return ap ? `${t('spell.times.fight')}, ${ap} AP` : t('spell.times.fight');
  }
}

export function testLabel(d) {
  if (!d.skill) return t('spell.noTest');
  const mod = num(d.modifier);
  return `${displayName(d.skill)}${mod ? ` ${mod > 0 ? '+' : '−'}${Math.abs(mod)}` : ''}`;
}

const costText = (d) => (num(d.cost) > 0 ? `${num(d.cost)} ${t('resource.quintessenz')}` : '–');

/* -------------------------------------------- */
/*  The item type                               */
/* -------------------------------------------- */

let SpellData = null;
function dataClass() {
  if (SpellData) return SpellData;
  const f = foundry.data.fields;
  SpellData = class SpellData extends foundry.abstract.TypeDataModel {
    static defineSchema() {
      return {
        key: new f.StringField({required: true, blank: true, initial: ''}),
        teachings: new f.StringField({required: true, blank: true, initial: ''}),
        time: new f.StringField({required: true, blank: false, initial: 'fight', choices: SPELL_TIMES}),
        ap: new f.NumberField({required: true, nullable: false, integer: true, min: 0, initial: 3}),
        cost: new f.NumberField({required: true, nullable: false, integer: true, min: 0, initial: 1}),
        skill: new f.StringField({required: true, blank: true, initial: 'Mystisches Wissen'}),
        modifier: new f.NumberField({required: true, nullable: false, integer: true, min: -5, max: 5, initial: 0}),
        corruption: new f.BooleanField({initial: false}),
        source: new f.StringField({required: true, blank: true, initial: ''}),
        description: new f.HTMLField({required: true, blank: true, initial: ''})
      };
    }

    async _preCreate(data, options, user) {
      if ((await super._preCreate(data, options, user)) === false) return false;
      const item = this.parent;
      const changes = {};
      // a new spell named like an automated one is linked to it at once
      if (!String(data.system?.key ?? '').trim() && catalogue.has(item.name)) changes['system.key'] = item.name;
      const key = String(changes['system.key'] ?? data.system?.key ?? '').trim() || item.name;
      if (!data.img || /item-bag|mystery-man/.test(data.img)) changes.img = catalogue.get(key)?.img ?? DEFAULT_IMG;
      if (Object.keys(changes).length) item.updateSource(changes);
    }
  };
  return SpellData;
}

/* -------------------------------------------- */
/*  The spell sheet                             */
/* -------------------------------------------- */

let SpellSheet = null;
function sheetClass() {
  if (SpellSheet) return SpellSheet;
  const {DocumentSheetV2} = foundry.applications.api;
  SpellSheet = class SpellSheet extends DocumentSheetV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hexxen-document-sheet', 'hexxen-item-sheet', 'hxa-spell-sheet'],
      position: {width: 600, height: 660},
      window: {resizable: true, icon: 'fa-solid fa-wand-sparkles'},
      form: {submitOnChange: true, closeOnSubmit: false}
    };

    pane = 'description';

    get title() {
      return spellTitle(this.document);
    }

    async _renderHTML() {
      const item = this.document;
      const d = spellData(item);
      const editable = this.isEditable;
      const dis = editable ? '' : ' disabled';
      const enriched = await TextEditor().enrichHTML(d.description ?? '', {relativeTo: item, secrets: item.isOwner});
      const keys = [...catalogue.keys()].filter(automated).sort((a, b) => displayName(a).localeCompare(displayName(b)));
      const keyNow = String(item.system?.key ?? '');
      const hint = catalogue.get(d.key)?.hint;
      const option = (value, label, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
      const tile = (label, icon, value) => `<div class="item-tile item-mini-tile"><item-tile-column-main text="${esc(label)}" label="" icon="${icon}"></item-tile-column-main>
        <item-tile-column class="mini-tile-value"><strong>${esc(value)}</strong></item-tile-column></div>`;
      const group = (label, field, hintText = '') => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${field}</div>${hintText ? `<p class="hint">${esc(hintText)}</p>` : ''}</div>`;
      const root = document.createElement('div');
      root.className = 'hxa-spell-sheet-body hxa-notranslate';
      root.innerHTML = `
        <div class="document-header">
          <img class="hxa-spell-img" src="${esc(item.img)}" alt=""${editable ? ' data-action="editImage" data-edit="img"' : ''}>
          <div class="hxa-spell-headline">
            <div class="document-title">${esc(spellTitle(item))}</div>
            <div class="header-badges">
              <div class="badge header-badge dark-badge">${esc(t('spell.type'))}</div>
              ${d.teachings ? `<div class="badge header-badge dark-badge">${esc(d.teachings)}</div>` : ''}
              <div class="flex-spacer"></div>
              ${d.corruption ? `<div class="badge header-badge dark-badge" data-tooltip="${esc(t('spell.corruptionHint'))}"><i class="fas fa-skull"></i> ${esc(t('spell.corruption'))}</div>` : ''}
              <div class="badge header-badge dark-badge" data-tooltip="${esc(d.automated ? t('spell.automated') : t('spell.generic'))}"><i class="fas ${d.automated ? 'fa-bolt' : 'fa-hand-sparkles'}"></i></div>
            </div>
          </div>
        </div>
        <div class="document-main hexxen-form standard-form">
          <nav class="hxa-spell-nav">
            <a class="badge header-badge dark-badge" data-hxa-tab="description">${esc(t('spell.description'))}</a>
            <a class="badge header-badge dark-badge" data-hxa-tab="details">${esc(t('spell.details'))}</a>
          </nav>
          <section class="hxa-spell-pane" data-hxa-pane="description">
            <div class="item-basics hxa-spell-tiles">
              ${tile(t('spell.time'), 'fas fa-hourglass-half', timeLabel(d))}
              ${tile(t('spell.cost'), 'fas fa-flask', costText(d))}
              ${tile(t('spell.test'), 'fas fa-dice-d6', testLabel(d))}
              ${tile(t('spell.source'), 'fas fa-book', d.source || '–')}
            </div>
            <div class="item-note pergament-sheet-container">
              <h2>${esc(t('spell.description'))}</h2>
              <div class="hxa-spell-editor" data-hxa-editor></div>
              ${hint ? `<div class="hxa-spell-auto"><strong><i class="fas fa-bolt"></i> ${esc(t('spell.whatModule'))}</strong><p>${esc(hint())}</p></div>` : ''}
            </div>
          </section>
          <section class="hxa-spell-pane" data-hxa-pane="details">
            ${group(t('spell.name'), `<input type="text" name="name" value="${esc(item.name)}"${dis}>`)}
            ${item.type === SPELL_TYPE ? `
            ${group(t('spell.teachings'), `<input type="text" name="system.teachings" value="${esc(d.teachings)}"${dis}>`, t('spell.teachingsHint'))}
            ${group(t('spell.time'), `<select name="system.time"${dis}>${SPELL_TIMES.map((x) => option(x, t(`spell.times.${x}`), d.time)).join('')}</select>`)}
            ${group(t('spell.ap'), `<input type="number" name="system.ap" value="${num(d.ap)}" min="0" step="1"${dis}>`, t('spell.apHint'))}
            ${group(`${t('spell.cost')} (${t('resource.quintessenz')})`, `<input type="number" name="system.cost" value="${num(d.cost)}" min="0" step="1"${dis}>`)}
            ${group(t('spell.test'), `<select name="system.skill"${dis}>${option('', t('spell.noTest'), d.skill)}${SKILLS.map((s) => option(s, displayName(s), d.skill)).join('')}</select>`)}
            ${group(t('spell.modifier'), `<input type="number" name="system.modifier" value="${num(d.modifier)}" min="-5" max="5" step="1"${dis}>`)}
            ${group(t('spell.corruption'), `<input type="checkbox" name="system.corruption"${d.corruption ? ' checked' : ''}${dis}>`, t('spell.corruptionHint'))}
            ${group(t('spell.source'), `<input type="text" name="system.source" value="${esc(d.source)}"${dis}>`)}
            ${group(t('spell.key'), `<select name="system.key"${dis}>${option('', t('spell.keyNone'), keyNow)}${keys.map((k) => option(k, displayName(k), keyNow)).join('')}${keyNow && !keys.includes(keyNow) ? option(keyNow, keyNow, keyNow) : ''}</select>`, t('spell.keyHint'))}
            ` : `<p class="hint">${esc(t('spell.oldItem'))}</p>`}
          </section>
        </div>`;
      const host = root.querySelector('[data-hxa-editor]');
      if (host && editable && item.type === SPELL_TYPE) {
        const PM = foundry.applications.elements.HTMLProseMirrorElement;
        host.replaceChildren(PM.create({name: 'system.description', value: d.description ?? '', enriched, toggled: true}));
      } else if (host) {
        host.innerHTML = enriched || `<p class="hxa-dim">${esc(t('spell.noDescription'))}</p>`;
      }
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      const show = (pane) => {
        this.pane = pane;
        result.querySelectorAll('[data-hxa-pane]').forEach((p) => { p.hidden = p.dataset.hxaPane !== pane; });
        result.querySelectorAll('[data-hxa-tab]').forEach((a) => a.classList.toggle('active', a.dataset.hxaTab === pane));
      };
      result.querySelectorAll('[data-hxa-tab]').forEach((a) => a.addEventListener('click', (event) => {
        event.preventDefault();
        show(a.dataset.hxaTab);
      }));
      show(this.pane);
    }
  };
  return SpellSheet;
}

/* -------------------------------------------- */
/*  Casting                                     */
/* -------------------------------------------- */

/** Why a spell has no entry right now. */
function whyNot(actor, item, free) {
  const day = game.modules.get(MODULE_ID)?.api?.spells?.dayOf?.(actor) ?? {};
  const d = spellData(item);
  if (day.locked && day.locked === d.key) return t('spell.noCast.locked');
  const handlers = powerHandlers(`${SPELL_PREFIX}${d.key}`);
  if (handlers.length && !handlers.some((h) => typeof h.actions === 'function')) return t('spell.noCast.attack');
  if (free && num(day.freeLeft) < 1) return t('spell.noCast.free');
  if (!free && num(actor.system?.resources?.quintessenz) < num(d.cost)) return t('spell.noCast.quint');
  return t('spell.noCast.now');
}

/** The entries of the action list that cast this spell (paid or free). */
export function castEntries(actor, item, free = false) {
  return listActions(actor).filter((e) => e.spell === item.uuid && String(e.id).startsWith(free ? 'free:' : 'cast:'));
}

/** Choose among several ways to cast a spell; a number field when one of them asks for a value. */
async function pickForm(item, entries) {
  const {DialogV2} = foundry.applications.api;
  const input = entries.find((e) => e.input)?.input;
  const content = `<p>${esc(t('spell.choose'))}</p>${input ? `<div class="form-group"><label>${esc(t('spell.amount'))}</label>
    <input type="number" name="value" min="${num(input.min ?? 1)}" max="${num(input.max ?? 1)}" value="${num(input.min ?? 1)}"></div>` : ''}`;
  const buttons = entries.map((e, i) => {
    const cost = costLabel(e.cost);
    const text = e.form || displayName(e.label);
    return {action: `form${i}`, label: `${text}${cost ? ` (${cost})` : ''}`,
      callback: (event, button) => ({entry: e, value: num(button.form?.elements?.value?.value) || num(e.input?.min ?? 1)})};
  });
  try {
    return await DialogV2.wait({window: {title: spellTitle(item), icon: 'fa-solid fa-wand-sparkles'}, content, buttons, rejectClose: false, classes: ['hxa-spell-dialog']});
  } catch (e) {
    return null;
  }
}

/** Cast a spell of this hunter: the paid way, or as a free cast of the day. */
export async function castSpell(actor, item, {free = false} = {}) {
  if (!actor || !item) return;
  if (!actor.isOwner) return;
  const entries = castEntries(actor, item, free);
  if (!entries.length) {
    ui.notifications.warn(`${spellTitle(item)}: ${whyNot(actor, item, free)}`);
    return;
  }
  let pick = {entry: entries[0], value: num(entries[0].input?.min ?? 1)};
  if (entries.length > 1 || entries[0].input) pick = await pickForm(item, entries);
  if (!pick?.entry) return;
  const needs = pick.entry.needs;
  if (needs && !(game.user?.targets?.size)) {
    ui.notifications.warn(`${spellTitle(item)}: ${t(`actions.needs.${needs}`)}`);
    return;
  }
  await useAction(actor, pick.entry, pick.value);
}

/** The chat card of a cast, in the caster's name (called by the action layer on the GM's client). */
export async function postSpellCard(entry, actor, {paid = '', notes = [], ctx = null} = {}) {
  let item = null;
  try {
    item = entry.spell ? await fromUuid(entry.spell) : null;
  } catch (e) {
    item = null;
  }
  if (!item) return false;
  const d = spellData(item);
  const desc = String(d.description ?? '').trim() ? await TextEditor().enrichHTML(d.description, {relativeTo: item}) : '';
  const sub = [d.teachings, timeLabel(d), d.skill ? testLabel(d) : ''].filter(Boolean).join(' · ');
  const form = [entry.form, paid].filter(Boolean);
  const hits = num(ctx?.successes);
  const tested = ctx ? `<div class="hxa-line hxa-spell-result"><i class="fas fa-dice-d6"></i> ${esc(hits === 1 ? t('spell.success') : t('spell.successes', {n: hits}))}</div>` : '';
  const content = `<div class="hxa-card hxa-spell-card">
    <header class="hxa-spell-card-head"><img src="${esc(item.img)}" alt="">
      <div><div class="hxa-spell-card-title">${esc(spellTitle(item))}</div><div class="hxa-dim">${esc(sub)}</div></div></header>
    ${form.length ? `<div class="hxa-dim">${esc(form.join(' · '))}</div>` : ''}
    ${tested}
    ${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}
    ${desc ? `<details class="hxa-spell-card-text"><summary>${esc(t('spell.description'))}</summary>${desc}</details>` : ''}
  </div>`;
  try {
    await ChatMessage.create({content, speaker: ChatMessage.getSpeaker({actor}), flags: {[MODULE_ID]: {spell: item.uuid}}});
  } catch (e) {
    warn('spell card failed', e);
    return false;
  }
  return true;
}

/* -------------------------------------------- */
/*  The Spells tab of the hunter sheet          */
/* -------------------------------------------- */

/** Spells the hunter file of hexxen-fibel lists (`akte.zauber`) that the hunter has no spell item for yet. */
export function akteSpells(actor) {
  if (!game.modules.get('hexxen-fibel')?.active) return [];
  const list = actor?.flags?.['hexxen-fibel']?.akte?.zauber ?? [];
  const have = new Set(spellItems(actor).map((i) => spellKey(i)));
  return [...new Set((Array.isArray(list) ? list : Object.values(list)).map((z) => String(z?.name ?? z ?? '').trim()).filter(Boolean))].filter((n) => !have.has(n));
}

/** Adds an item for each of those spells: the one of the world compendium if it has it, else a fresh one. */
export async function addAkteSpells(actor) {
  const missing = akteSpells(actor);
  if (!missing.length || !actor.isOwner) return [];
  const pack = game.packs.get('world.hxa-zauber');
  const index = pack ? await pack.getIndex({fields: ['system.key']}) : [];
  const docs = [];
  for (const key of missing) {
    const hit = index.find((e) => (e.system?.key || e.name) === key);
    const doc = hit ? await pack.getDocument(hit._id) : null;
    if (doc) {
      docs.push(foundry.utils.mergeObject(doc.toObject(), {'_stats.compendiumSource': doc.uuid}));
      continue;
    }
    const meta = catalogue.get(key) ?? {};
    docs.push({name: key, type: SPELL_TYPE, img: meta.img ?? DEFAULT_IMG, system: {key, teachings: meta.teachings ?? '', time: meta.time ?? 'fight', ap: num(meta.ap ?? 3),
      cost: num(meta.cost ?? 1), skill: meta.skill ?? 'Mystisches Wissen', modifier: 0, corruption: !!meta.corruption, source: meta.source ?? '', description: ''}});
  }
  for (const d of docs) delete d._id;
  return actor.createEmbeddedDocuments('Item', docs, {addV2: true});
}

function showsSpells(actor) {
  if (spellItems(actor).length || akteSpells(actor).length) return true;
  const powers = actorPowers(actor);
  return CASTER_POWERS.some((p) => powers.has(p));
}

const inFightNow = (actor) => !!game.combat?.started && game.combat.combatants.some((c) => c.actor?.uuid === actor.uuid || c.actorId === actor.id);

function rowHTML(actor, item, entries, day) {
  const d = spellData(item);
  const owner = actor.isOwner;
  const paid = entries.some((e) => e.spell === item.uuid && String(e.id).startsWith('cast:'));
  const free = entries.some((e) => e.spell === item.uuid && String(e.id).startsWith('free:'));
  const label = [d.teachings, d.corruption ? t('spell.corruption') : ''].filter(Boolean).join(' · ');
  const castToday = (day.cast ?? []).includes(d.key);
  const lockedToday = day.locked && day.locked === d.key;
  const btn = (action, icon, tip, on) => `<a class="hxa-spell-btn${on ? '' : ' disabled'}" data-hxa-spell="${action}" data-tooltip="${esc(tip)}"><i class="${icon}"></i></a>`;
  const controls = [
    lockedToday ? `<i class="fas fa-lock hxa-spell-mark" data-tooltip="${esc(t('spell.lockedToday'))}"></i>` : '',
    castToday ? `<i class="fas fa-check hxa-spell-mark" data-tooltip="${esc(t('spell.castToday'))}"></i>` : '',
    owner ? btn('cast', 'fas fa-dice-d6', t('spell.cast'), paid) : '',
    owner && num(day.freeCasts) > 0 ? btn('free', 'fas fa-star', t('spell.castFree'), free) : '',
    `<a class="hxa-spell-btn" data-hxa-spell="edit" data-tooltip="${esc(t('spell.edit'))}"><i class="fas fa-pen-to-square"></i></a>`,
    owner ? `<a class="hxa-spell-btn" data-hxa-spell="delete" data-tooltip="${esc(t('spell.delete'))}"><i class="fas fa-trash"></i></a>` : ''
  ].join('');
  return `<div class="item-tile hxa-spell-row" data-item-id="${item.id}" draggable="true">
      <div class="hxa-spell-name"><img src="${esc(item.img)}" alt="">
        <div><a class="hxa-spell-title" data-hxa-spell="toggle">${esc(spellTitle(item))}</a>${label ? `<div class="hxa-spell-label">${esc(label)}</div>` : ''}</div></div>
      <div class="hxa-spell-info"><div>${esc(timeLabel(d))} · ${esc(costText(d))}</div><div>${esc(testLabel(d))}</div></div>
      <div class="hxa-spell-controls">${controls}</div>
    </div>
    <div class="hxa-spell-desc" data-item-id="${item.id}" hidden></div>`;
}

function fillTab(actor, pane) {
  const api = game.modules.get(MODULE_ID)?.api;
  const day = api?.spells?.dayOf?.(actor) ?? {};
  const items = spellItems(actor);
  const open = new Set([...pane.querySelectorAll('.hxa-spell-desc:not([hidden])')].map((e) => e.dataset.itemId));
  const entries = actor.isOwner ? listActions(actor) : [];
  const fightItems = items.filter((i) => FIGHT_TIMES.includes(spellData(i).time));
  const calmItems = items.filter((i) => !FIGHT_TIMES.includes(spellData(i).time));
  const group = (title, list) => (list.length ? `<div class="hxa-spell-group">
      <div class="item-tile-header hxa-spell-row"><div class="header-main-col">${esc(title)}</div>
        <div class="hxa-spell-info">${esc(t('spell.time'))} · ${esc(t('spell.cost'))}<br>${esc(t('spell.test'))}</div><div></div></div>
      ${list.map((i) => rowHTML(actor, i, entries, day)).join('')}</div>` : '');
  const chips = [
    `<span class="hxa-spell-chip"><i class="fas fa-flask"></i> ${esc(t('resource.quintessenz'))}: <strong>${num(actor.system?.resources?.quintessenz)}</strong></span>`,
    num(day.freeCasts) > 0 ? `<span class="hxa-spell-chip"><i class="fas fa-star"></i> ${esc(t('spell.freeCasts'))}: <strong>${num(day.freeLeft)} / ${num(day.freeCasts)}</strong></span>` : '',
    day.locked ? `<span class="hxa-spell-chip"><i class="fas fa-lock"></i> ${esc(t('spell.lockedNote', {name: displayName(day.locked)}))}</span>` : '',
    day.started && actor.isOwner && !inFightNow(actor) ? `<button type="button" class="hxa-spell-rest" data-hxa-spell="rest"><i class="fas fa-bed"></i> ${esc(t('spell.rest'))}</button>` : ''
  ].join('');
  const fromAkte = actor.isOwner ? akteSpells(actor) : [];
  const akteButton = fromAkte.length
    ? `<button type="button" class="hxa-spell-pack" data-hxa-spell="akte" data-tooltip="${esc(fromAkte.map(displayName).join(', '))}"><i class="fas fa-file-signature"></i> ${esc(t('spell.fromAkte', {n: fromAkte.length}))}</button>` : '';
  const packButton = game.user?.isGM && !game.packs.get('world.hxa-zauber')
    ? `<button type="button" class="hxa-spell-pack" data-hxa-spell="pack"><i class="fas fa-book-open"></i> ${esc(t('spell.createPack'))}</button>` : '';
  pane.innerHTML = `<div class="hxa-spellbook hxa-notranslate">
      <div class="hxa-spell-status">${chips}</div>
      ${group(t('spell.fightGroup'), fightItems)}
      ${group(t('spell.calmGroup'), calmItems)}
      ${items.length ? '' : `<p class="hxa-spell-empty">${esc(t('spell.empty'))}</p>`}
      <p class="hxa-dim hxa-spell-hint">${esc(t('spell.dropHint'))}</p>
      ${akteButton}${packButton}
    </div>`;
  for (const id of open) toggleDescription(actor, pane, id, true);
}

async function toggleDescription(actor, pane, itemId, force = null) {
  const box = pane.querySelector(`.hxa-spell-desc[data-item-id="${itemId}"]`);
  const item = actor.items.get(itemId);
  if (!box || !item) return;
  const show = force ?? box.hidden;
  box.hidden = !show;
  if (!show) return;
  const d = spellData(item);
  const hint = catalogue.get(d.key)?.hint;
  const text = String(d.description ?? '').trim() ? await TextEditor().enrichHTML(d.description, {relativeTo: item, secrets: item.isOwner}) : '';
  box.innerHTML = `${text || (hint ? '' : `<p class="hxa-dim">${esc(t('spell.noDescription'))}</p>`)}${hint ? `<p class="hxa-dim"><i class="fas fa-bolt"></i> ${esc(hint())}</p>` : ''}`;
}

async function onTabClick(event, app) {
  const el = event.target.closest('[data-hxa-spell]');
  if (!el) return;
  event.preventDefault();
  event.stopPropagation();
  const actor = app.document;
  const pane = el.closest('.hxa-spells-tab');
  const itemId = el.closest('[data-item-id]')?.dataset.itemId;
  const item = itemId ? actor.items.get(itemId) : null;
  switch (el.dataset.hxaSpell) {
    case 'toggle': return toggleDescription(actor, pane, itemId);
    case 'cast': return castSpell(actor, item, {free: false});
    case 'free': return castSpell(actor, item, {free: true});
    case 'edit': return item?.sheet?.render(true);
    case 'delete': {
      if (!item || !actor.isOwner) return;
      const ok = await foundry.applications.api.DialogV2.confirm({window: {title: spellTitle(item)}, content: `<p>${esc(t('spell.deleteConfirm', {name: spellTitle(item)}))}</p>`, rejectClose: false});
      if (ok) await item.delete();
      return;
    }
    case 'rest': return useAction(actor, {power: '§Zaubertag', id: 'newday'});
    case 'akte': {
      const made = await addAkteSpells(actor);
      if (made?.length) ui.notifications.info(t('spell.addedFromAkte', {n: made.length}));
      return;
    }
    case 'pack': {
      const pack = await createSpellCompendium();
      pack?.render(true);
      app.render();
      return;
    }
  }
}

function onDragStart(event, actor) {
  const row = event.target.closest?.('.hxa-spell-row[data-item-id]');
  const item = row ? actor.items.get(row.dataset.itemId) : null;
  if (!item) return;
  event.dataTransfer?.setData('text/plain', JSON.stringify(item.toDragData()));
}

/** Adds the Spells tab (nav entry + pane) to hunter sheets; runs after every render of the sheet or of one of its parts. */
function onRenderHunterSheet(app, element) {
  const actor = app.document;
  if (actor?.documentName !== 'Actor' || !isHunter(actor)) return;
  const root = element instanceof HTMLElement ? element : app.element;
  const nav = root?.querySelector?.('nav.document-navigation');
  const main = root?.querySelector?.('[data-application-part="main"]');
  if (!nav || !main) return;
  let navItem = nav.querySelector(`:scope > [data-tab="${TAB}"]`);
  let pane = main.querySelector(`:scope > .tab[data-tab="${TAB}"]`);
  if (!showsSpells(actor)) {
    navItem?.remove();
    pane?.remove();
    if (app.tabGroups?.sheet === TAB) app.changeTab('favorites', 'sheet', {force: true});
    return;
  }
  const active = app.tabGroups?.sheet === TAB;
  if (!navItem) {
    navItem = document.createElement('div');
    navItem.className = 'nav-item hxa-spells-nav';
    Object.assign(navItem.dataset, {action: 'tab', group: 'sheet', tab: TAB, tooltip: t('spell.tab')});
    navItem.innerHTML = '<i class="fa-solid fa-wand-sparkles"></i>';
    const after = nav.querySelector(':scope > [data-tab="hunter"]');
    if (after) after.after(navItem);
    else nav.append(navItem);
  }
  navItem.classList.toggle('active', active);
  if (!pane) {
    pane = document.createElement('div');
    pane.className = 'tab hxa-spells-tab';
    Object.assign(pane.dataset, {tab: TAB, group: 'sheet'});
    main.append(pane);
    pane.addEventListener('click', (event) => onTabClick(event, app));
    pane.addEventListener('dragstart', (event) => onDragStart(event, actor));
  }
  pane.classList.toggle('active', active);
  try {
    fillTab(actor, pane);
  } catch (e) {
    warn('spell tab failed', e);
  }
}

/* -------------------------------------------- */
/*  A compendium of the automated spells        */
/* -------------------------------------------- */

/**
 * GM only: a world compendium "hxa-zauber" with one item per spell the packs describe (fields filled in, the
 * description is the module's own short note on what it automates). Spells already in it are left alone.
 */
export async function createSpellCompendium({name = 'hxa-zauber', label = null} = {}) {
  if (!game.user?.isGM) return null;
  let pack = game.packs.get(`world.${name}`);
  if (!pack) {
    const CC = foundry.documents.collections.CompendiumCollection;
    pack = await CC.createCompendium({type: 'Item', label: label ?? t('spell.pack'), name, package: 'world'});
  }
  const index = await pack.getIndex({fields: ['system.key']});
  const have = new Set(index.map((e) => e.system?.key || e.name));
  const docs = [];
  for (const [key, meta] of [...catalogue].sort(([a], [b]) => a.localeCompare(b))) {
    if (have.has(key) || meta.teachings === undefined) continue;
    const note = typeof meta.hint === 'function' ? meta.hint() : '';
    docs.push({name: key, type: SPELL_TYPE, img: meta.img ?? DEFAULT_IMG, system: {
      key, teachings: meta.teachings ?? '', time: meta.time ?? 'fight', ap: num(meta.ap), cost: num(meta.cost ?? 1), skill: meta.skill ?? 'Mystisches Wissen',
      modifier: 0, corruption: !!meta.corruption, source: meta.source ?? '', description: note ? `<p>${esc(note)}</p>` : ''}});
  }
  if (docs.length) await CONFIG.Item.documentClass.createDocuments(docs, {pack: pack.collection});
  return pack;
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/** At init: the data model, the label, the sheet; `api.spells`. */
export function registerSpellType(api) {
  CONFIG.Item.dataModels[SPELL_TYPE] = dataClass();
  CONFIG.Item.typeLabels ??= {};
  CONFIG.Item.typeLabels[SPELL_TYPE] = 'HXA.spell.type';
  if (CONFIG.Item.typeIcons) CONFIG.Item.typeIcons[SPELL_TYPE] = 'fa-solid fa-wand-sparkles';
  try {
    foundry.applications.apps.DocumentSheetConfig.registerSheet(CONFIG.Item.documentClass, MODULE_ID, sheetClass(),
      {types: [SPELL_TYPE], makeDefault: true, label: 'HXA.spell.sheet'});
  } catch (e) {
    warn('could not register the spell sheet', e);
  }
  if (api) api.spells = {type: SPELL_TYPE, define: defineSpell, catalogue, automated, spellKey, spellItems, spellData, isSpellItem, akteSpells, addAkteSpells,
    cast: castSpell, castEntries, createCompendium: createSpellCompendium, dayOf: null};
}

/** At ready: the Spells tab. */
export function registerSpellHooks() {
  Hooks.on('renderApplicationV2', onRenderHunterSheet);
}
