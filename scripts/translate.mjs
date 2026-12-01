/**
 * Display-only translation.
 *
 * The HeXXen system has a single language file (German, also registered for English) and many labels are written
 * straight into its templates. It also finds skills and conditions by their German names, so renaming documents or
 * overriding its language keys would break rolls. This layer therefore leaves all data untouched and translates
 * what is shown: text nodes and tooltips that exactly match a dictionary entry are swapped when they are rendered.
 */
import {MODULE_ID, setting, warn} from './const.mjs';

const dict = new Map();
const patterns = [];
const items = new Map();
const byEnglish = new Map();
const bases = new Map();
let active = false;
let observer = null;

const SKIP = 'script,style,textarea,input,code,pre,[contenteditable],prose-mirror,.editor-content,.journal-page-content,.journal-entry-page,.hxa-notranslate';
const SYSTEM_CARD = '.hexxen-roll,.hxa-card,.hexxen,.request-roll,.hexxen-dialog';
const ATTRS = ['data-tooltip', 'title', 'placeholder', 'aria-label'];

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

export function isEnabled() {
  return active;
}

function computeActive() {
  const mode = setting('translate');
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return String(game.i18n.lang ?? 'en').toLowerCase().startsWith('en');
}

/** Add exact-match entries: {"Parade": "Parry", …}. Later registrations win. */
export function registerDictionary(entries) {
  for (const [de, en] of Object.entries(entries ?? {})) {
    if (typeof en === 'string' && en.length && de !== en) dict.set(norm(de), en);
  }
}

/** Add regular-expression entries: [["^(\\d+) Erfolge$", "$1 successes"], …]. */
export function registerPatterns(list) {
  for (const entry of list ?? []) {
    try {
      patterns.push([new RegExp(entry[0], entry[2] ?? ''), entry[1]]);
    } catch (e) {
      warn('bad translation pattern', entry, e);
    }
  }
}

/**
 * Add game content: {"Ausweichen": {"name": "Dodge", "summary": "…"}, …}. The name is used wherever the German name
 * is displayed; the summary is shown on item sheets and in chat cards.
 */
export function registerItems(entries) {
  for (const [de, value] of Object.entries(entries ?? {})) {
    const entry = typeof value === 'string' ? {name: value} : value;
    if (!entry) continue;
    // later files add to earlier ones (a world's private summaries to the public names)
    const merged = {...(items.get(norm(de)) ?? {}), ...entry};
    items.set(norm(de), merged);
    if (merged.name) byEnglish.set(norm(merged.name), merged);
    if (entry.name && entry.name !== de) dict.set(norm(de), entry.name);
    // "Ätherischer Körper (X)" also answers to "Ätherischer Körper" and to "Ätherischer Körper (-3)"
    const tail = /\s*\([^)]*\)\s*$/;
    if (entry.name && tail.test(de) && tail.test(entry.name)) {
      const key = norm(de.replace(tail, ''));
      if (!bases.has(key) && !dict.has(key)) bases.set(key, entry.name.replace(tail, ''));
    }
  }
}

export function itemEntry(name) {
  const find = (n) => items.get(norm(n)) ?? byEnglish.get(norm(n)) ?? null;
  const full = String(name ?? '');
  // "Ätherischer Körper (-3)", "Waffenspezialisierung Dolche (Giftverbesserung)", "+Sturmangriff": the entry is filed
  // under the bare name.
  return find(full) ?? find(full.replace(/\s*\([^()]*\)\s*$/, '')) ?? find(full.replace(/^\+\s*/, '').replace(/\s*\([^()]*\)\s*$/, ''));
}

/** "summary (source)" as shown on sheets and in tooltips. */
const summaryText = (entry) => `${entry.summary}${entry.source ? ` (${entry.source})` : ''}`;

/**
 * The system's tooltips of powers and items (`.hexxen-tooltip` with the name in its header) get the English summary
 * on top, when one is known.
 */
function addTooltipSummary(root) {
  const tip = root.matches?.('.hexxen-tooltip') ? root : root.querySelector?.('.hexxen-tooltip');
  if (!tip || tip.querySelector('.hxa-summary')) return;
  const entry = itemEntry(tip.querySelector('.tooltip-header h3')?.textContent);
  if (!entry?.summary) return;
  const box = document.createElement('p');
  box.className = 'hxa-summary hxa-notranslate';
  box.textContent = summaryText(entry);
  (tip.querySelector('.tooltip-body') ?? tip).prepend(box);
}

/** English display name of a German term; unchanged when translation is off or the term is unknown. */
export function displayName(name) {
  // lasting effects are named after the power that made them, with a leading "§"
  if (typeof name === 'string' && name.startsWith('§')) return displayName(name.slice(1));
  if (!active || !name) return name;
  const hit = dict.get(norm(name));
  if (hit !== undefined) return hit;
  const m = String(name).match(/^(.*?)(\s*\([^)]*\))?\s*$/);
  const base = bases.get(norm(m?.[1] ?? ''));
  return base ? `${base}${m[2] ?? ''}` : name;
}

/** Exact match or pattern match for one fragment; the fragment itself when nothing fits. */
function lookup(fragment) {
  const hit = dict.get(fragment);
  if (hit !== undefined) return hit;
  for (const [re, replacement] of patterns) {
    if (re.test(fragment)) return fragment.replace(re, (...m) => replacement.replace(/\$(\d)/g, (x, i) => displayName(m[Number(i)] ?? '')));
  }
  return fragment;
}

export function translateText(text) {
  if (!active || !text) return text;
  const key = norm(text);
  if (!key || key.length > 400) return text;
  const hit = dict.get(key);
  if (hit !== undefined) return hit;
  // "Label:" → translate the label and keep the colon
  if (key.endsWith(':')) {
    const inner = dict.get(key.slice(0, -1).trim());
    if (inner !== undefined) return `${inner}:`;
  }
  // "Rolle: Alchemist", "Waffe: Degen" – translate both sides of a label
  const colon = key.indexOf(': ');
  if (colon > 0 && colon < 40 && key.length <= 120) {
    const left = key.slice(0, colon);
    const right = key.slice(colon + 2);
    const l = lookup(left);
    const r = lookup(right);
    if (l !== left || r !== right) return `${l}: ${r}`;
  }
  if (key.length <= 160) {
    for (const [re, replacement] of patterns) {
      if (re.test(key)) return key.replace(re, (...m) => replacement.replace(/\$(\d)/g, (x, i) => displayName(m[Number(i)] ?? '')));
    }
  }
  return text;
}

function skip(node) {
  const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  if (!el) return true;
  if (el.closest(SKIP)) return true;
  const content = el.closest('.message-content');
  if (content && !el.closest(SYSTEM_CARD)) return true;
  return false;
}

function translateTextNode(node) {
  const value = node.nodeValue;
  if (!value || !/[A-Za-zÄÖÜäöü]/.test(value)) return;
  const out = translateText(value);
  if (out === value) return;
  const lead = value.match(/^\s*/)[0];
  const trail = value.match(/\s*$/)[0];
  node.nodeValue = lead + out + trail;
}

function translateAttributes(el) {
  for (const attr of ATTRS) {
    const value = el.getAttribute?.(attr);
    if (!value) continue;
    const out = translateText(value);
    if (out !== value) el.setAttribute(attr, out);
  }
}

/** Translate everything below (and including) an element. */
export function translateElement(root) {
  if (!active || !root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    if (!skip(root)) translateTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  if (root.closest?.(SKIP)) return;
  addTooltipSummary(root);
  translateAttributes(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!skip(node)) translateTextNode(node);
    } else {
      translateAttributes(node);
    }
    node = walker.nextNode();
  }
}

function startObserver() {
  if (observer) return;
  let queue = new Set();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const nodes = queue;
    queue = new Set();
    for (const node of nodes) {
      if (node.isConnected) translateElement(node);
    }
  };
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') queue.add(m.target);
      else if (m.type === 'attributes') queue.add(m.target);
      else for (const node of m.addedNodes) queue.add(node);
    }
    if (!scheduled && queue.size) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  });
  observer.observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS});
}

async function loadJson(path) {
  try {
    const response = await fetch(path, {cache: 'no-cache'});
    if (!response.ok) return null;
    return await response.json();
  } catch (e) {
    return null;
  }
}

/** Creatures whose sheets get a summary too (hunters are named by their players). */
const isCreature = (doc) => doc?.documentName === 'Actor' && /^npc/.test(doc.type ?? '');

/** The names a creature may be filed under: its own, and for a token the name of the actor it was made from. */
function creatureEntry(doc) {
  const names = [doc.name, doc.token?.baseActor?.name, game.actors?.get(doc.id)?.name, doc.prototypeToken?.name];
  for (const name of names) {
    const entry = name ? itemEntry(name) : null;
    if (entry?.summary) return entry;
  }
  return null;
}

/** Show the English summary of an item or a creature on its sheet, above the German text. */
function onRenderItemSheet(app, element) {
  if (!active) return;
  const doc = app.document ?? app.object;
  const creature = isCreature(doc);
  if (doc?.documentName !== 'Item' && !creature) return;
  const entry = creature ? creatureEntry(doc) : itemEntry(doc.name);
  if (!entry?.summary) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  // An NPC sheet's content is a grid; the summary goes into its main column, above the notes.
  const notes = creature ? root?.querySelector('.actor-main .npc-notes') : null;
  const host = notes?.parentElement ?? (creature ? root?.querySelector('.actor-main') : null) ?? root?.querySelector('.window-content');
  if (!host || root.querySelector('.hxa-summary')) return;
  const box = document.createElement('div');
  box.className = 'hxa-summary hxa-notranslate';
  const title = document.createElement('strong');
  title.textContent = entry.name ?? doc.name;
  const body = document.createElement('p');
  body.textContent = summaryText(entry);
  box.append(title, body);
  if (notes) notes.before(box);
  else host.prepend(box);
}

export async function initTranslation() {
  active = computeActive();
  const base = `modules/${MODULE_ID}/data`;
  const ui = await loadJson(`${base}/ui-en.json`);
  if (ui) {
    registerDictionary(ui.dictionary);
    registerPatterns(ui.patterns);
  }
  // Optional, not part of the public repository: translated game content.
  const content = await loadJson(`${base}/content-en.json`);
  if (content) registerItems(content.items ?? content);
  // A world's own file, kept beside the world and never in the repository: own-words English summaries of the
  // rule texts, `{"<German name>": {"summary": "…", "source": "book, page"}}`.
  const own = await loadJson(`worlds/${game.world.id}/${MODULE_ID}/content-en.json`);
  if (own) registerItems(own.items ?? own);
  Hooks.callAll(`${MODULE_ID}.registerTranslations`, {registerDictionary, registerPatterns, registerItems});
  if (!active) return;
  translateElement(document.body);
  startObserver();
  Hooks.on('renderApplicationV2', onRenderItemSheet);
  Hooks.on('renderItemSheet', onRenderItemSheet);
}
