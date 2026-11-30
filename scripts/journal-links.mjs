/**
 * Journal links: names of things that exist as items in a compendium (gear, elixirs, weapons, clothing, roles,
 * professions, motivations, spells) become content links when a journal page is shown, so they can be opened with a
 * click and dragged onto a sheet like any link a journal's author set by hand. Nothing is written to the journal;
 * the links exist only in the page as it is displayed.
 */
import {MODULE_ID} from './const.mjs';
import {itemEntry} from './translate.mjs';

const SETTING = 'journalLinks';
/** Item types worth linking: what a sheet takes when it is dropped. Powers belong to their role and are left out. */
const TYPES = new Set(['equipment', 'weapon', 'armor', 'apparatus', 'elixir', 'poison', 'clothing', 'missile', 'role', 'profession', 'motivation', `${MODULE_ID}.spell`]);
/** Weapon categories are ordinary words in running text; they are linked in lists and tables only. */
const LIST_ONLY = new Set(['weapon']);
const SKIP = 'a, h1, h2, h3, h4, h5, h6, button, code, pre, input, textarea, select, [contenteditable="true"], .editor, .hxa-notranslate';
const BLOCK = 'p, li, td, th, dd, dt, blockquote, figcaption, div';
const LISTED = 'li, td, th, dd, dt';

let index = null;
let pattern = null;
const watched = new WeakMap();

const enabled = () => {
  try {
    return game.settings.get(MODULE_ID, SETTING) !== false;
  } catch (e) {
    return false;
  }
};
const fold = (name) => String(name ?? '').trim().toLowerCase();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Second edition before first, the world's own packs before the system's reprints of the first edition. */
function rank(pack) {
  const id = pack.collection;
  if (/-1e$|\.item-1e$/.test(id)) return 3;
  if (id.startsWith('world.')) return 1;
  if (/-2e$|items-2e/.test(id)) return 0;
  return 2;
}

/**
 * Name → {uuid, type, name}. Built once from the compendium indexes (they are loaded at start). Items in the
 * world's sidebar are left out: they are working copies, and the compendium is where a sheet's items come from.
 * "Lederkoller (mittlere Panzerung)" also answers to "Lederkoller".
 */
function buildIndex() {
  const found = new Map();
  const listOnly = new Set();
  const add = (name, entry) => {
    const key = fold(name);
    if (key.length < 4 || found.has(key)) return;
    found.set(key, entry);
  };
  const packs = [...game.packs].filter((p) => p.documentName === 'Item').sort((a, b) => rank(a) - rank(b));
  for (const pack of packs) {
    for (const e of pack.index) {
      if (!TYPES.has(e.type)) continue;
      const entry = {uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, type: e.type, name: e.name.trim(), pack: pack.collection, id: e._id};
      add(e.name, entry);
      const short = e.name.replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (short !== e.name.trim()) add(short, {...entry, name: short});
      if (LIST_ONLY.has(e.type)) listOnly.add(fold(e.name));
    }
  }
  // a weapon category stays a plain word in running text, whichever pack the link would lead to
  for (const [key, entry] of found) if (listOnly.has(key)) entry.listOnly = true;
  index = found;
  const names = [...found.values()].map((e) => e.name).sort((a, b) => b.length - a.length).map(escape);
  pattern = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...new Set(names)].join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;
}

/** Forget the index, for instance after a compendium changed. */
export function resetJournalLinks() {
  index = null;
  pattern = null;
}

/** The full name of the item a short name stands for ("Lederkoller" → "Lederkoller (mittlere Panzerung)"). */
function fromIndexName(entry) {
  return entry.pack ? game.packs.get(entry.pack)?.index.get(entry.id)?.name : entry.name;
}

function linkFor(entry, text) {
  const a = document.createElement('a');
  a.className = 'content-link hxa-jlink';
  a.draggable = true;
  a.dataset.link = '';
  a.dataset.uuid = entry.uuid;
  a.dataset.type = 'Item';
  if (entry.id) a.dataset.id = entry.id;
  if (entry.pack) a.dataset.pack = entry.pack;
  // a world's own English summary, where there is one, is the tooltip
  const known = itemEntry(entry.name) ?? itemEntry(fromIndexName(entry));
  const hint = game.i18n.localize('HXA.journalLinks.tooltip');
  a.dataset.tooltip = known?.summary ? `${known.name ?? entry.name}: ${known.summary} – ${hint}` : hint;
  a.textContent = text;
  return a;
}

/** Link the names inside one page's content. Each name once per paragraph, list item or table cell. */
function linkContent(root) {
  if (!root || root.dataset.hxaLinked === '1') return 0;
  if (!root.textContent.trim()) return 0; // not filled in yet: come back when it is
  root.dataset.hxaLinked = '1';
  if (!index) buildIndex();
  if (!pattern) return 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.nodeValue.trim().length < 4 || node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  const seen = new WeakMap();
  let made = 0;
  for (const node of nodes) {
    const text = node.nodeValue;
    const block = node.parentElement?.closest(BLOCK) ?? root;
    const listed = !!node.parentElement?.closest(LISTED);
    let used = seen.get(block);
    if (!used) seen.set(block, (used = new Set()));
    const parts = [];
    let last = 0;
    pattern.lastIndex = 0;
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      const entry = index.get(fold(m[0]));
      if (!entry || used.has(entry.uuid) || (entry.listOnly && !listed)) continue;
      used.add(entry.uuid);
      if (m.index > last) parts.push(document.createTextNode(text.slice(last, m.index)));
      parts.push(linkFor(entry, m[0]));
      last = m.index + m[0].length;
      made += 1;
    }
    if (!parts.length) continue;
    if (last < text.length) parts.push(document.createTextNode(text.slice(last)));
    node.replaceWith(...parts);
  }
  return made;
}

function linkAll(root) {
  if (!enabled() || !root?.querySelectorAll) return;
  const pages = root.matches?.('.journal-page-content') ? [root] : [...root.querySelectorAll('.journal-page-content')];
  for (const page of pages) {
    try {
      linkContent(page);
    } catch (e) {
      console.warn(`${MODULE_ID} | journal links`, e);
    }
  }
}

function onRenderJournal(app, element) {
  const kind = (app.document ?? app.object)?.documentName;
  if (kind !== 'JournalEntry' && kind !== 'JournalEntryPage') return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!root || !enabled()) return;
  linkAll(root);
  // pages are filled in after the sheet itself; watch for them
  if (watched.has(root)) return;
  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => linkAll(root), 60);
  });
  observer.observe(root, {childList: true, subtree: true});
  watched.set(root, observer);
}

export function registerJournalLinkSettings() {
  game.settings.register(MODULE_ID, SETTING, {name: 'HXA.settings.journalLinks.name', hint: 'HXA.settings.journalLinks.hint', scope: 'client', config: true, type: Boolean, default: true});
}

export function registerJournalLinks() {
  Hooks.on('renderApplicationV2', onRenderJournal);
  Hooks.on('renderJournalSheet', onRenderJournal);
  Hooks.on('renderJournalPageSheet', onRenderJournal);
  Hooks.on('updateCompendium', resetJournalLinks);
}
