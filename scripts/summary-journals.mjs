/**
 * The world's rule summaries as journals.
 *
 * A world can keep its own English summaries in worlds/<world id>/hexxen-automation/content-en.json (see
 * translate.mjs). This builds one journal per book from that file – the book is the part of an entry's source before
 * the first comma, the rest names the page – in a folder of its own, for the GM only. A heading becomes a link where a
 * compendium has an item or creature of that name, so it can be opened or dragged onto a sheet. Books that have not
 * changed since the last run are left alone.
 *
 * Started with the button in the footer of the journal sidebar or with /summaries.
 */
import {MODULE_ID, warn} from './const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
const packRank = (p) => (p.collection.startsWith('world.') ? 0 : (/2e/i.test(p.collection) ? 1 : (/1e$|hexxen-1733-bdr\.(npc|npc-ability|archetypes|motivation|regulation)$/.test(p.collection) ? 9 : 3)));

async function load() {
  try {
    const r = await fetch(`worlds/${game.world.id}/${MODULE_ID}/content-en.json?t=${Date.now()}`, {cache: 'no-cache'});
    return r.ok ? await r.json() : null;
  } catch (e) {
    return null;
  }
}

export async function buildSummaryJournals() {
  if (!game.user.isGM) return null;
  const file = await load();
  const items = file?.items ?? file;
  if (!items || typeof items !== 'object') {
    ui.notifications.warn(L('This world has no summary file.', 'Diese Welt hat keine Datei mit Zusammenfassungen.'));
    return null;
  }
  const link = new Map();
  for (const p of game.packs.filter((x) => ['Item', 'Actor'].includes(x.documentName)).sort((a, b) => packRank(a) - packRank(b))) {
    if (packRank(p) === 9) continue;
    for (const d of (p.index?.size ? p.index : await p.getIndex())) if (!link.has(d.name)) link.set(d.name, d.uuid);
  }
  const books = new Map();
  for (const [name, e] of Object.entries(items)) {
    if (!e || typeof e.summary !== 'string') continue;
    const source = String(e.source ?? '');
    const i = source.indexOf(',');
    const book = (i < 0 ? source : source.slice(0, i)).trim() || L('Other', 'Sonstiges');
    const first = /first edition/.test(source);
    const section = (i < 0 ? '' : source.slice(i + 1)).replace(/\s*\(first edition[^)]*\)/, '').replace(/;\s*first edition[^)]*/, '').trim() || L('General', 'Allgemein');
    if (!books.has(book)) books.set(book, new Map());
    const sections = books.get(book);
    if (!sections.has(section)) sections.set(section, {first, rows: []});
    sections.get(section).rows.push([name, e.summary]);
  }
  let folder = game.folders.find((f) => f.type === 'JournalEntry' && f.getFlag(MODULE_ID, 'summaryFolder'));
  folder ??= await Folder.create({name: 'English rule summaries (by book)', type: 'JournalEntry', sorting: 'm', flags: {[MODULE_ID]: {summaryFolder: true}}});
  let written = 0;
  let n = 0;
  for (const [book, sections] of books) {
    n++;
    const all = [...sections.values()];
    const stamp = `${all.reduce((a, s) => a + s.rows.length, 0)}:${all.length}:${all.reduce((a, s) => a + s.rows.reduce((x, r) => x + r[0].length + r[1].length, 0), 0)}`;
    const entry = game.journal.find((j) => j.getFlag(MODULE_ID, 'summaryBook') === book);
    if (entry?.getFlag(MODULE_ID, 'stamp') === stamp) continue;
    const pages = [...sections.entries()].map(([section, s], k) => ({
      name: (section[0].toUpperCase() + section.slice(1)).slice(0, 90), type: 'text', sort: (k + 1) * 1000, title: {show: true, level: 1},
      text: {format: 1, content: `<p><em>${s.rows.length} own-words summaries from this world's summary file. Source: ${esc(book)}, ${esc(section)}${s.first ? ' (first edition; skills are given in their second-edition names)' : ''}. The rule text in the book is what counts.</em></p>`
        + s.rows.map(([name, summary]) => `<h3>${link.has(name) ? `@UUID[${link.get(name)}]{${esc(name)}}` : esc(name)}</h3><p>${esc(summary)}</p>`).join('')}
    }));
    try {
      if (entry) {
        await entry.deleteEmbeddedDocuments('JournalEntryPage', entry.pages.map((p) => p.id));
        await entry.createEmbeddedDocuments('JournalEntryPage', pages);
        await entry.setFlag(MODULE_ID, 'stamp', stamp);
      } else {
        await JournalEntry.create({name: `${book} – English summaries`, folder: folder.id, sort: n * 1000, ownership: {default: 0}, pages, flags: {[MODULE_ID]: {summaryBook: book, stamp}}});
      }
      written++;
    } catch (e) {
      warn(`could not write the journal for "${book}"`, e);
    }
  }
  const result = {books: books.size, written, entries: Object.keys(items).length};
  ui.notifications.info(L(`Rule summaries: ${result.books} books, ${written} journals rewritten.`, `Regelzusammenfassungen: ${result.books} Bücher, ${written} Journale neu geschrieben.`));
  return result;
}

export function registerSummaryJournals(api) {
  api.buildSummaryJournals = buildSummaryJournals;
  Hooks.on('chatMessage', (log, text) => {
    if (!/^\/summaries\b/i.test(String(text ?? '').trim())) return true;
    if (game.user.isGM) buildSummaryJournals().catch((e) => warn('summaries failed', e));
    return false;
  });
  // a button under the journal list, once the world has such a file
  if (!game.user.isGM) return;
  load().then((file) => {
    if (!file) return;
    const add = (app, html) => {
      const root = html instanceof HTMLElement ? html : html?.[0];
      const footer = root?.querySelector('.directory-footer, footer');
      if (!footer || footer.querySelector('[data-hxa="summaries"]')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.hxa = 'summaries';
      button.innerHTML = `<i class="fas fa-book-open"></i> ${L('Refresh rule summaries', 'Regelzusammenfassungen erneuern')}`;
      button.addEventListener('click', () => buildSummaryJournals().catch((e) => warn('summaries failed', e)));
      footer.append(button);
    };
    Hooks.on('renderJournalDirectory', add);
    if (ui.journal?.element) add(ui.journal, ui.journal.element);
  });
}
