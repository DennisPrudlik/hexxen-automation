/**
 * Factions (Fibel, Modul 3). hexxen-fibel keeps the list, the memberships in the hunter file, the fee in the upkeep,
 * the paths a faction opens and a counter for faction points. This file adds what it leaves to the table:
 *
 * - the duty action of every faction carried out (money, goods, faction points, a bonus until the next rest phase);
 * - faction points spent from the action panel, and gone when the next rest phase begins;
 * - +1 on Redekunst towards a faction's circles and −2 for the disgraced as boxes in the roll dialog;
 * - the dice of outlaws and deserters around every downtime action, a missed duty owed twice;
 * - **more factions** than the Fibel's fourteen: a list the GM keeps (`/factions`), merged into hexxen-fibel's list on
 *   every client, so that its hunter file, fee and paths treat them like its own. Seven come as suggestions (house rules, not
 *   from a book): Knights Hospitaller, Teutonic Order, Imperial Knighthood, Bannreiterei, Frederiksgarde,
 *   Rosicrucians and the Brethren of the Coast.
 */
import {MODULE_ID, esc, warn} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {assets, addAssets, addLoot} from './money.mjs';

const FIBEL = 'hexxen-fibel';
const POWER = '§Fraktionen';
const SERVICE = '§Fraktionsdienst';
const SOUL = '§Seelenlicht-Forschung';
const SALVAGE = '§Expedition';
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const api = () => game.modules.get(MODULE_ID).api;
const fibel = () => (game.modules.get(FIBEL)?.active ? game.modules.get(FIBEL).api ?? null : null);
const rules = () => fibel()?.regeln ?? null;
const WEAPONS = ['Armbrüste', 'Dolche', 'Fausthieb', 'Fechtwaffen', 'Musketen', 'Pistolen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Wurfwaffen'];
const SKILLS = ['Akademisches Wissen', 'Akrobatik', 'Aufmerksamkeit', 'Ausweichen', 'Erste Hilfe', 'Fingerfertigkeit', 'Geistesstärke', 'Handwerken', 'Heimlichkeit', 'Muskelspiel',
  'Mystisches Wissen', 'Praktisches Wissen', 'Recherche', 'Redekunst', 'Seefahrt', 'Unempfindlichkeit', ...WEAPONS];
const STATUS = {member: 'mitglied', disgraced: 'verpoent', outlawed: 'geaechtet', deserter: 'fahnenfluechtig'};
const EXCLUSIONS = ['Verpönt', 'Geächtet', 'Fahnenflüchtig'];

/* -------------------------------------------- */
/*  What a duty does                            */
/* -------------------------------------------- */

/**
 * Duties of the Fibel's factions. An option is one way to serve: `skills` of its test (none = no test), `kind`
 * gulden (`per` success; `lose` / `loseDie` × an elixir die without a success; `master` successes for a masterpiece),
 * buy (`item` at `price` per success), points, bonus (+1 on one of `pick` until the next rest phase), soul, salvage,
 * none. `use` says what a faction point is good for.
 */
const DUTIES = {
  kriminelle: {options: [{kind: 'buy', skills: ['Praktisches Wissen'], item: 'Einfaches Waffengift', type: 'poison', price: 5}, {kind: 'gulden', skills: ['Heimlichkeit'], per: 10, loseDie: 50}]},
  landvolk: {options: [{kind: 'bonus', pick: ['Muskelspiel']}]},
  zunft: {options: [{kind: 'gulden', skills: ['Handwerken', 'Fingerfertigkeit'], per: 10}]},
  militaer: {options: [{kind: 'bonus', pick: [...WEAPONS, 'Ausweichen']}]},
  kunstschaffend: {options: [{kind: 'gulden', skills: ['Handwerken', 'Fingerfertigkeit', 'Redekunst'], per: 10, master: 5}]},
  maezen: {options: [{kind: 'none'}, {kind: 'gulden', skills: ['Redekunst'], per: 10}]},
  akademisch: {options: [{kind: 'points', skills: ['Akademisches Wissen']}], use: {kind: 'success', what: () => L('a test on Wissen', 'eine Probe auf Wissen')}},
  kirche: {options: [{kind: 'points', skills: ['Redekunst', 'Akademisches Wissen'], mod: 'corruption'}], use: {kind: 'rescue'}},
  buergertum: {options: [{kind: 'gulden', skills: ['Praktisches Wissen'], per: 20, lose: 100}]},
  adel: {options: [{kind: 'points', skills: ['Redekunst']}], use: {kind: 'swap', keys: ['coups', 'ideen']}},
  waechterbund: {options: [{kind: 'points', skills: ['Akademisches Wissen']}], use: {kind: 'swap', keys: ['ideen']}},
  faust: {options: [{kind: 'soul', skills: ['Akademisches Wissen', 'Unempfindlichkeit']}]},
  union: {options: [{kind: 'salvage', skills: ['Recherche']}]},
  inquisition: {options: [{kind: 'points', skills: ['Recherche', 'Redekunst']}], use: {kind: 'success', skills: ['Recherche', 'Aufmerksamkeit', 'Praktisches Wissen']}}
};

/** The Fibel's duties in a line of English (the German line is hexxen-fibel's own). */
const HINTS = {
  kriminelle: 'Praktisches Wissen: buy one simple weapon poison per success at 5 Gulden. Or Heimlichkeit: 10 Gulden per success; without one you are caught and lose an elixir die × 50 Gulden.',
  landvolk: '+1 on Muskelspiel until the next rest phase.',
  zunft: 'Handwerken or Fingerfertigkeit: 10 Gulden per success.',
  militaer: '+1 on a weapon skill or on Ausweichen until the next rest phase.',
  kunstschaffend: 'A fitting skill: 10 Gulden per success; five successes make a masterpiece (the next upkeep or duty may be skipped).',
  maezen: 'Show yourself among your artists (no test), or sell art with Redekunst: 10 Gulden per success.',
  akademisch: 'Akademisches Wissen: a research point per success – one more success on a test on Wissen.',
  kirche: 'Redekunst or Akademisches Wissen, −1 per point of Corruption: a faith point per success – outside a fight a failed test succeeds with one success.',
  buergertum: 'Praktisches Wissen: 20 Gulden per success; without one 100 Gulden are lost.',
  adel: 'Redekunst: a court point per success – trade one for a Coup or an Idea at any time.',
  waechterbund: 'Akademisches Wissen: an insight point per success – trade one for an Idea at any time.',
  faust: 'Akademisches Wissen or Unempfindlichkeit: per success you may give up 1 LP of your maximum until the next rest phase for 25 Gulden or 3 CP.',
  union: 'Recherche: every success may become salvage worth a blood die × 25 Gulden; a blank side costs an MH or EH box.',
  inquisition: 'Recherche or Redekunst: a point per success – one more success after a test on Recherche, Aufmerksamkeit or Praktisches Wissen.'
};

/* -------------------------------------------- */
/*  More factions                               */
/* -------------------------------------------- */

/** Suggestions (house rules). Texts in both languages; an entry of the GM's list may overwrite any of them. */
const PRESETS = {
  hospitaliter: {
    unterhalt: 15, ausschluss: 'Geächtet', pfadId: 'krieger',
    name: ['Knights Hospitaller', 'Hospitaliterorden'],
    kreise: ['knights and sergeants of the order, hospital staff and healers, the order\'s sailors, clergy', 'Ritter und Sergeanten des Ordens, Spitalpersonal und Heilkundige, Seeleute des Ordens, Kirchenleute'],
    pflicht: ['Service to the order', 'Ordensdienst'], punkte: ['Hospital points', 'Spitalpunkte'],
    effekt: ['In the hospital – Erste Hilfe or Akademisches Wissen: 1 hospital point per success, spent after a test on Erste Hilfe for 1 more success. Or on a caravan, a cruise or a watch for the order: +1 on a weapon skill or on Seefahrt until the next rest phase.',
      'Im Spital – Erste Hilfe oder Akademisches Wissen: je Erfolg 1 Spitalpunkt, nach einer Probe auf Erste Hilfe für 1 zusätzlichen Erfolg einzulösen. Oder auf Karawane, einer Kreuzfahrt oder Wache für den Orden: +1 auf eine Waffenfertigkeit oder auf Seefahrt bis zur nächsten Ruhephase.'],
    duty: {kind: 'mixed', skills: ['Erste Hilfe', 'Akademisches Wissen'], pick: [...WEAPONS, 'Seefahrt']}, use: {kind: 'success', skills: ['Erste Hilfe']}
  },
  deutscher_orden: {
    unterhalt: 15, ausschluss: 'Geächtet', pfadId: 'krieger',
    name: ['Teutonic Order', 'Deutscher Orden'],
    kreise: ['knights of the order, commanders, priest brothers, nobles of the Empire', 'Ordensritter, Komture, Priesterbrüder, Reichsadel'],
    pflicht: ['Service to the order', 'Ordensdienst'], punkte: ['', ''],
    effekt: ['Drill and prayer in a commandery: +1 on a weapon skill or on Geistesstärke until the next rest phase.', 'Waffenübung und Gebet in einer Kommende: +1 auf eine Waffenfertigkeit oder auf Geistesstärke bis zur nächsten Ruhephase.']
    , duty: {kind: 'bonus', pick: [...WEAPONS, 'Geistesstärke']}
  },
  reichsritterschaft: {
    unterhalt: 30, ausschluss: 'Geächtet', pfadId: 'fuehrung',
    name: ['Imperial Knighthood', 'Reichsritterschaft'],
    kreise: ['imperial knights and their households, officers of the Empire, the lesser nobility', 'Reichsritter und ihr Gefolge, Amtsträger des Reiches, niederer Adel'],
    pflicht: ['Service to the Emperor', 'Dienst für den Kaiser'], punkte: ['Favour', 'Gunstpunkte'],
    effekt: ['An errand, a court day or a muster – Redekunst or Praktisches Wissen: 1 point of favour per success, traded for a Coup at any time.',
      'Ein Botengang, ein Rittertag oder eine Musterung – Redekunst oder Praktisches Wissen: je Erfolg 1 Gunstpunkt, jederzeit gegen 1 Coup zu tauschen.'],
    duty: {kind: 'points', skills: ['Redekunst', 'Praktisches Wissen']}, use: {kind: 'swap', keys: ['coups']}
  },
  bannreiterei: {
    unterhalt: 15, ausschluss: 'Fahnenflüchtig', pfadId: 'krieger',
    name: ['Bannreiterei', 'Bannreiterei'],
    kreise: ['Bannreiter and their grooms, dog handlers, town watches along their routes', 'Bannreiter und ihre Knechte, Hundeführer, Stadtwachen entlang ihrer Routen'],
    pflicht: ['Patrol ride', 'Streifritt'], punkte: ['', ''],
    effekt: ['Days in the saddle on the trail of witchcraft: +1 on Akrobatik, Recherche or a weapon skill until the next rest phase.', 'Tage im Sattel auf der Spur der Hexerei: +1 auf Akrobatik, Recherche oder eine Waffenfertigkeit bis zur nächsten Ruhephase.'],
    duty: {kind: 'bonus', pick: ['Akrobatik', 'Recherche', ...WEAPONS]}
  },
  frederiksgarde: {
    unterhalt: 15, ausschluss: 'Fahnenflüchtig', pfadId: 'krieger',
    name: ['Frederiksgarde', 'Frederiksgarde'],
    kreise: ['guardsmen of the blue sash, the watch and the court of Copenhagen', 'Gardisten der blauen Schärpe, Wache und Hof von Kopenhagen'],
    pflicht: ['Night watch', 'Nachtwache'], punkte: ['', ''],
    effekt: ['Rounds through the night against what walks in it: +1 on Aufmerksamkeit or a weapon skill until the next rest phase.', 'Runden durch die Nacht gegen das, was in ihr umgeht: +1 auf Aufmerksamkeit oder eine Waffenfertigkeit bis zur nächsten Ruhephase.'],
    duty: {kind: 'bonus', pick: ['Aufmerksamkeit', ...WEAPONS]}
  },
  rosenkreuzer: {
    unterhalt: 25, ausschluss: 'Geächtet', pfadId: 'gelehrter',
    name: ['Rosicrucians', 'Rosenkreuzer'],
    kreise: ['brothers of the Rosy Cross, alchemists, physicians and scholars of hidden things', 'Brüder vom Rosenkreuz, Alchemisten, Ärzte und Gelehrte des Verborgenen'],
    pflicht: ['Secret studies', 'Geheime Studien'], punkte: ['Secrets', 'Geheimnisse'],
    effekt: ['Mystisches Wissen or Akademisches Wissen: 1 secret per success – one more success after a test on Mystisches Wissen.', 'Mystisches Wissen oder Akademisches Wissen: je Erfolg 1 Geheimnis – 1 zusätzlicher Erfolg nach einer Probe auf Mystisches Wissen.'],
    duty: {kind: 'points', skills: ['Mystisches Wissen', 'Akademisches Wissen']}, use: {kind: 'success', skills: ['Mystisches Wissen']}
  },
  kuestenbrueder: {
    unterhalt: 10, ausschluss: 'Geächtet', pfadId: 'reisender',
    name: ['Brethren of the Coast', 'Bruderschaft der Küste'],
    kreise: ['buccaneers, privateers and smugglers, tavern keepers and fences of the ports', 'Bukaniere, Freibeuter und Schmuggler, Wirte und Hehler der Häfen'],
    pflicht: ['A share of the prize', 'Anteil an der Prise'], punkte: ['', ''],
    effekt: ['A raid, a cargo run past the customs – Seefahrt or Heimlichkeit: 15 Gulden per success.', 'Ein Beutezug, eine Fahrt am Zoll vorbei – Seefahrt oder Heimlichkeit: je Erfolg 15 Gulden.'],
    duty: {kind: 'gulden', skills: ['Seefahrt', 'Heimlichkeit'], per: 15}
  },
  // Sweden (Jäger des Ewigen Eises): the two parties of the Riksdag, the state church, the garrison of the Kohlenburg
  hattarna: {
    unterhalt: 40, ausschluss: 'Verpönt', pfadId: 'kaufmann',
    name: ['The Hats (Sweden)', 'Die Hüte (Schweden)'],
    kreise: ['officers, merchants and nobles of the Hat party, shipowners and manufacturers', 'Offiziere, Kaufleute und Adlige der Hüte-Partei, Reeder und Manufakturherren'],
    pflicht: ['Party business', 'Parteigeschäfte'], punkte: ['', ''],
    effekt: ['Ventures, subsidies and favours among those who want Sweden great again – Redekunst or Praktisches Wissen: 15 Gulden per success.', 'Unternehmungen, Subsidien und Gefälligkeiten unter denen, die Schweden wieder groß sehen wollen – Redekunst oder Praktisches Wissen: je Erfolg 15 Gulden.'],
    duty: {kind: 'gulden', skills: ['Redekunst', 'Praktisches Wissen'], per: 15}
  },
  moessorna: {
    unterhalt: 30, ausschluss: 'Verpönt', pfadId: 'wirtschafter',
    name: ['The Caps (Sweden)', 'Die Mützen (Schweden)'],
    kreise: ['councillors, clergy and landowners of the Cap party, cautious officials', 'Räte, Geistliche und Gutsherren der Mützen-Partei, vorsichtige Beamte'],
    pflicht: ['Counsel and correspondence', 'Rat und Korrespondenz'], punkte: ['Backing', 'Rückhalt'],
    effekt: ['Patient work for peace and thrift – Redekunst or Akademisches Wissen: 1 point of backing per success, one more success after a test on Redekunst.', 'Geduldige Arbeit für Frieden und Sparsamkeit – Redekunst oder Akademisches Wissen: je Erfolg 1 Punkt Rückhalt, 1 zusätzlicher Erfolg nach einer Probe auf Redekunst.'],
    duty: {kind: 'points', skills: ['Redekunst', 'Akademisches Wissen']}, use: {kind: 'success', skills: ['Redekunst']}
  },
  schwedische_kirche: {
    unterhalt: 10, ausschluss: 'Geächtet', pfadId: 'kleriker',
    name: ['Church of Sweden', 'Schwedische Kirche'],
    kreise: ['Lutheran clergy and parish folk, the chapter of Uppsala, its envoys to the north', 'lutherische Geistliche und Gemeindeleute, das Domkapitel von Uppsala, seine Gesandten im Norden'],
    pflicht: ['Service and catechism', 'Gottesdienst und Katechese'], punkte: ['Faith points', 'Glaubenspunkte'],
    effekt: ['Redekunst or Akademisches Wissen: 1 faith point per success – outside a fight a failed test succeeds with one success.', 'Redekunst oder Akademisches Wissen: je Erfolg 1 Glaubenspunkt – in Erzählzeit gelingt eine misslungene Probe mit 1 Erfolg.'],
    duty: {kind: 'points', skills: ['Redekunst', 'Akademisches Wissen']}, use: {kind: 'rescue'}
  },
  aschenritter: {
    unterhalt: 15, ausschluss: 'Fahnenflüchtig', pfadId: 'krieger',
    name: ['Ash Knights', 'Aschenritter'],
    kreise: ['the garrison of the Kohlenburg, soul-light workers, the watch and the scholars of Uppsala', 'Besatzung der Kohlenburg, Seelenlicht-Arbeiter, Wache und Gelehrte von Uppsala'],
    pflicht: ['Watch on the Kohlenburg', 'Wache auf der Kohlenburg'], punkte: ['', ''],
    effekt: ['Nights on the walls against what comes out of the dead ash: +1 on Aufmerksamkeit, Unempfindlichkeit or a weapon skill until the next rest phase.', 'Nächte auf den Mauern gegen das, was aus der toten Esche kommt: +1 auf Aufmerksamkeit, Unempfindlichkeit oder eine Waffenfertigkeit bis zur nächsten Ruhephase.'],
    duty: {kind: 'bonus', pick: ['Aufmerksamkeit', 'Unempfindlichkeit', ...WEAPONS]}
  }
};
const TEXTS = ['name', 'kreise', 'pflicht', 'effekt', 'punkte'];

const stored = () => {
  try {
    return (game.settings.get(MODULE_ID, 'factions') ?? []).filter((e) => e && e.id);
  } catch (e) {
    return [];
  }
};
/** An entry of the GM's list with its preset filled in: the texts in this client's language unless the GM typed one. */
function resolve(entry) {
  const p = PRESETS[entry.preset] ?? {};
  const out = {unterhalt: 0, ausschluss: 'Verpönt', pfadId: '', duty: {kind: 'none'}, use: null, ...p, ...entry};
  for (const key of TEXTS) out[key] = String(entry[key] ?? '').trim() || (Array.isArray(p[key]) ? p[key][de() ? 1 : 0] : '') || '';
  out.duty = entry.duty ?? p.duty ?? {kind: 'none'};
  out.use = entry.use ?? p.use ?? (['points', 'mixed'].includes(out.duty.kind) ? {kind: 'success'} : null);
  return out;
}
const extras = () => stored().map(resolve);
const pathName = (id) => {
  const list = rules()?.pfade;
  return (Array.isArray(list) ? list : Object.values(list ?? {})).find((p) => p.id === id)?.name ?? '';
};
const paths = () => {
  const list = rules()?.pfade;
  return (Array.isArray(list) ? list : Object.values(list ?? {})).map((p) => ({id: p.id, name: p.name}));
};

/** Puts the GM's factions into hexxen-fibel's list (this client's copy of its rules; nothing of its settings changes). */
export function syncFactions() {
  const R = rules();
  if (!Array.isArray(R?.fraktionen)) return;
  for (let i = R.fraktionen.length - 1; i >= 0; i--) if (R.fraktionen[i].hxa) R.fraktionen.splice(i, 1);
  for (const f of extras()) {
    if (R.fraktionen.some((x) => x.id === f.id)) continue;
    R.fraktionen.push({id: f.id, name: f.name || f.id, unterhalt: num(f.unterhalt), kreise: f.kreise, ausschluss: f.ausschluss, pfad: pathName(f.pfadId) || '–', pfadId: f.pfadId || undefined,
      pflicht: f.pflicht || L('Duty', 'Pflicht'), effekt: f.effekt, ...(['points', 'mixed'].includes(f.duty?.kind) ? {punkte: f.punkte || L('Points', 'Punkte')} : {}), hxa: true});
  }
  for (const app of foundry.applications.instances.values()) {
    if (String(app.id ?? '').startsWith('fibel-akte-') || app.id === 'hxa-factions' || String(app.id ?? '').startsWith('hxa-downtime-')) app.render?.();
  }
}

/* -------------------------------------------- */
/*  Reading the hunter file                     */
/* -------------------------------------------- */

const faction = (id) => (rules()?.fraktionen ?? []).find((f) => f.id === id) ?? null;
const factionName = (id) => displayName(faction(id)?.name ?? id);
const entries = (actor) => Object.entries(actor?.flags?.[FIBEL]?.akte?.fraktionen ?? {}).filter(([id]) => faction(id));
const withStatus = (actor, status) => entries(actor).filter(([, v]) => v?.status === status).map(([id]) => id);
export const factionsOf = (actor) => (fibel() ? withStatus(actor, STATUS.member) : []);
const pointsOf = (actor, id) => num(actor?.flags?.[FIBEL]?.akte?.fraktionen?.[id]?.punkte);
const setPoints = (actor, id, n) => actor.update({[`flags.${FIBEL}.akte.fraktionen.${id}.punkte`]: Math.max(0, num(n))});
const rating = (actor, name) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === name)?.system?.value);
const own = (actor) => actor?.flags?.[MODULE_ID]?.factions ?? {};

/** The duty of a faction: the Fibel's table, or what the GM set for one of the extra factions. */
function dutyOf(id) {
  if (DUTIES[id]) return DUTIES[id];
  const f = extras().find((x) => x.id === id);
  if (!f) return null;
  const d = f.duty ?? {kind: 'none'};
  // "mixed": the member chooses between the test for points and the +1
  const options = d.kind === 'mixed' ? [{kind: 'points', skills: d.skills ?? []}, {kind: 'bonus', pick: d.pick ?? []}]
    : d.kind === 'bonus' ? [{kind: 'bonus', pick: d.pick ?? []}] : [{...d, skills: d.skills ?? []}];
  return {options, use: f.use};
}

/* -------------------------------------------- */
/*  The duty in the downtime window             */
/* -------------------------------------------- */

/** The fields of a duty row: `{extra, hint}`, or null for a faction without a known duty (then any test goes). */
export function dutyRow(actor, id) {
  const d = dutyOf(id);
  const f = faction(id);
  if (!d || !f) return null;
  const bonus = d.options.find((o) => o.kind === 'bonus' && o.pick?.length);
  const tests = [...new Set(d.options.flatMap((o) => o.skills ?? []))];
  const fields = [];
  const picker = bonus && bonus.pick.length > 1 ? `<select data-note>${bonus.pick.map((s) => `<option value="${esc(`${id}|${s}`)}">+1 ${esc(displayName(s))}</option>`).join('')}</select>`
    : `<input type="hidden" data-note value="${esc(bonus ? `${id}|${bonus.pick[0] ?? ''}` : id)}">`;
  if (!tests.length) fields.push(picker);
  if (tests.length) {
    const rated = tests.filter((s) => rating(actor, s) > 0);
    const plain = d.options.some((o) => !(o.skills ?? []).length);
    fields.push(`<select data-skill>${rated.map((s) => `<option value="${esc(s)}">${esc(displayName(s))} (${rating(actor, s)})</option>`).join('')}
      <option value="">${esc(bonus ? L('No test: the +1 instead', 'Ohne Probe: stattdessen das +1') : plain ? L('Without a test', 'Ohne Probe') : L('Without a test (the duty is done, nothing gained)', 'Ohne Probe (Pflicht erfüllt, kein Ertrag)'))}</option></select>`);
  }
  if (tests.length) fields.push(picker);
  const mod = dutyMod(actor, {note: id, skill: tests[0] ?? ''});
  return {extra: `<div class="hxa-downtime-fields">${fields.join(' ')}</div>`, hint: `${(!de() && HINTS[id]) || f.effekt || ''}${mod ? ` (${mod})` : ''}${owed(actor, id) > 1 ? ` ${L('Missed last time: owed twice.', 'Zuletzt versäumt: doppelt fällig.')}` : ''}`};
}

/** A modifier on the duty's test (Gottesdienst: −1 per point of Corruption). */
export function dutyMod(actor, c) {
  const [id] = String(c?.note ?? '').split('|');
  const opt = dutyOf(id)?.options.find((o) => (o.skills ?? []).includes(c?.skill));
  return opt?.mod === 'corruption' ? -num(actor?.system?.vitiation?.value) : 0;
}

/** Carries the duty out (GM's client). False when the faction has no duty this file knows. */
export async function dutyDone(actor, c, successes, notes) {
  const [id, pick] = String(c.note ?? '').split('|');
  const d = dutyOf(id);
  const f = faction(id);
  if (!d || !f) return false;
  const who = actorLabel(actor);
  const head = `${who} – ${displayName(f.pflicht)} (${factionName(id)})`;
  const opt = c.skill ? d.options.find((o) => (o.skills ?? []).includes(c.skill)) : d.options.find((o) => !(o.skills ?? []).length);
  const n = Math.max(0, num(successes));
  if (!opt || opt.kind === 'none') {
    notes.push(L(`${head}: served.`, `${head}: Dienst getan.`));
    return true;
  }
  switch (opt.kind) {
    case 'gulden': {
      if (n > 0) {
        await addAssets(actor, n * num(opt.per));
        notes.push(L(`${head}: ${n} success(es), ${n * num(opt.per)} Gulden.`, `${head}: ${n} Erfolg(e), ${n * num(opt.per)} Gulden.`));
        if (opt.master && n >= opt.master) notes.push(L('A masterpiece: the next upkeep payment or the next duty action may be skipped.', 'Ein Meisterwerk: Die nächste Unterhaltszahlung oder Pflicht-Fza darf entfallen.'));
      } else if (opt.lose || opt.loseDie) {
        const loss = Math.min(assets(actor), opt.lose ? num(opt.lose) : (await api().elixirDice(1)) * num(opt.loseDie));
        await addAssets(actor, -loss);
        notes.push(L(`${head}: no success – ${loss} Gulden lost.`, `${head}: kein Erfolg – ${loss} Gulden verloren.`));
      } else notes.push(L(`${head}: no success.`, `${head}: kein Erfolg.`));
      break;
    }
    case 'buy': {
      const units = Math.min(n, Math.floor(assets(actor) / Math.max(1, num(opt.price))));
      if (units > 0) {
        await addAssets(actor, -units * num(opt.price));
        await api().crafting.give(actor, opt.item, units, opt.type ?? 'equipment');
      }
      notes.push(L(`${head}: ${n} success(es) – ${units} × ${displayName(opt.item)} for ${units * num(opt.price)} Gulden.`, `${head}: ${n} Erfolg(e) – ${units} × ${displayName(opt.item)} für ${units * num(opt.price)} Gulden.`));
      break;
    }
    case 'points': {
      if (n > 0) await setPoints(actor, id, pointsOf(actor, id) + n);
      notes.push(L(`${head}: ${n} success(es) – ${displayName(f.punkte ?? 'points')}: ${pointsOf(actor, id)}.`, `${head}: ${n} Erfolg(e) – ${f.punkte ?? 'Punkte'}: ${pointsOf(actor, id)}.`));
      break;
    }
    case 'bonus': {
      const skill = opt.pick.includes(pick) ? pick : opt.pick[0];
      if (!skill) break;
      const e = effectsOf(actor).find((x) => x.name === SERVICE) ?? {};
      await addEffect(actor, SERVICE, {skills: {...(e.skills ?? {}), [skill]: 1}, lep: num(e.lep), keep: true});
      notes.push(L(`${head}: +1 on ${displayName(skill)} until the next rest phase.`, `${head}: +1 auf ${displayName(skill)} bis zur nächsten Ruhephase.`));
      break;
    }
    case 'soul':
      if (n > 0) await addEffect(actor, SOUL, {value: n, keep: true});
      notes.push(n > 0 ? L(`${head}: ${n} success(es) – each may be traded in the action panel: 1 LP of the maximum until the next rest phase for 25 Gulden or 3 CP.`,
        `${head}: ${n} Erfolg(e) – jeder lässt sich im Aktionsfenster eintauschen: 1 Lep des Maximums bis zur nächsten Ruhephase gegen 25 Gulden oder 3 Kp.`) : L(`${head}: no success.`, `${head}: kein Erfolg.`));
      break;
    case 'salvage':
      if (n > 0) await addEffect(actor, SALVAGE, {value: n, keep: true});
      notes.push(n > 0 ? L(`${head}: ${n} success(es) – each may be turned into salvage in the action panel (a blood die × 25 Gulden of loot; a blank costs a box).`,
        `${head}: ${n} Erfolg(e) – jeder lässt sich im Aktionsfenster in Beutegut tauschen (Blutwürfel × 25 Gulden; eine leere Seite kostet ein Kästchen).`) : L(`${head}: no success.`, `${head}: kein Erfolg.`));
      break;
    default:
      notes.push(L(`${head}: served.`, `${head}: Dienst getan.`));
  }
  return true;
}

/* -------------------------------------------- */
/*  Handing out, missing, rest phases           */
/* -------------------------------------------- */

const owed = (actor, id) => (num(own(actor).missed?.[id]) > 0 ? 2 : 1);

/** The duties a handout of three or more actions brings: one per faction, two where the last one was missed. */
export function dutiesFor(actor) {
  return factionsOf(actor).flatMap((id) => Array.from({length: owed(actor, id)}, () => id));
}

/** Before a new handout replaces the old one: what was owed and not done. Returns lines for the card. */
export async function settleDuties(actor, before, {rest = false} = {}) {
  const lines = [];
  if (!fibel()) return lines;
  const left = [...new Set(before?.duty ?? [])].filter((id) => faction(id));
  // `owed` is what the last handout asked for (only handouts of three or more ask)
  const had = [...new Set(before?.owed ?? [])].filter((id) => faction(id));
  const missed = {...(own(actor).missed ?? {})};
  let changed = false;
  for (const id of had) {
    if (left.includes(id)) {
      missed[id] = num(missed[id]) + 1;
      changed = true;
      lines.push(missed[id] > 1
        ? L(`${actor.name} has missed the duty to ${factionName(id)} a second time: exclusion (${displayName(faction(id).ausschluss)}) – set the status in the hunter file.`,
          `${actor.name} hat die Pflicht gegenüber ${faction(id).name} zum zweiten Mal versäumt: Ausschluss (${faction(id).ausschluss}) – Status in der Jägerakte setzen.`)
        : L(`${actor.name} has missed the duty to ${factionName(id)}: owed twice in the next rest phase.`, `${actor.name} hat die Pflicht gegenüber ${faction(id).name} versäumt: in der nächsten Ruhephase doppelt fällig.`));
    } else if (missed[id]) {
      missed[id] = 0;
      changed = true;
    }
  }
  if (changed) await actor.update({[`flags.${MODULE_ID}.factions.missed`]: missed});
  if (rest) {
    // a rest phase begins: faction points and what a duty lent are gone
    const gone = entries(actor).filter(([id]) => pointsOf(actor, id) > 0).map(([id]) => id);
    for (const id of gone) await setPoints(actor, id, 0);
    if (gone.length) lines.push(L(`${actor.name}: faction points lapse (${gone.map(factionName).join(', ')}).`, `${actor.name}: Fraktionspunkte verfallen (${gone.map((id) => faction(id).name).join(', ')}).`));
    const e = effectsOf(actor).find((x) => x.name === SERVICE);
    if (e) {
      if (num(e.lep) > 0) await actor.update({'system.temp.lep-bonus': num(actor.system?.temp?.['lep-bonus']) + num(e.lep)});
      await removeEffect(actor, SERVICE);
    }
    for (const name of [SOUL, SALVAGE]) if (effectsOf(actor).some((x) => x.name === name)) await removeEffect(actor, name);
  }
  return lines;
}

/** A deserter hides: a HeXXen die before every downtime action, lost on the esprit star. */
export async function actionLost(actor, notes) {
  if (!fibel() || !withStatus(actor, STATUS.deserter).length) return false;
  const face = await api().hexxenDie();
  if (face !== 'esprit') return false;
  notes.push(L(`${actorLabel(actor)} is a deserter and has to lie low: the downtime action is lost.`, `${actorLabel(actor)} ist fahnenflüchtig und muss sich verstecken: Die Freizeitaktion verfällt.`));
  return true;
}

/** An outlaw is hunted: a HeXXen die after every downtime action; the esprit star costs the fee, which then rises by 20. */
export async function afterAction(actor, notes) {
  if (!fibel() || !withStatus(actor, STATUS.outlawed).length) return;
  const face = await api().hexxenDie();
  if (face !== 'esprit') return;
  const fee = Math.max(20, num(own(actor).fee) + 20);
  const paid = Math.min(assets(actor), fee);
  await addAssets(actor, -paid);
  await actor.update({[`flags.${MODULE_ID}.factions.fee`]: fee});
  notes.push(L(`${actorLabel(actor)} is outlawed and has to buy free: ${fee} Gulden${paid < fee ? ` (only ${paid} at hand)` : ''}. Next time ${fee + 20}.`,
    `${actorLabel(actor)} ist geächtet und muss sich freikaufen: ${fee} Gulden${paid < fee ? ` (nur ${paid} vorhanden)` : ''}. Beim nächsten Mal ${fee + 20}.`));
}

/* -------------------------------------------- */
/*  The power every member has                  */
/* -------------------------------------------- */

const ONE = {coups: () => L('a Coup', '1 Coup'), ideen: () => L('an Idea', '1 Idee')};

function registerFactionPowers(apiRef) {
  apiRef.registerVirtualPowers((actor) => (isHunter(actor) && fibel() && entries(actor).some(([, v]) => v?.status) ? [POWER] : []));
  apiRef.registerPower(POWER, {
    actions: ({actor}) => {
      const out = [];
      for (const id of factionsOf(actor)) {
        const n = pointsOf(actor, id);
        const use = dutyOf(id)?.use;
        if (n < 1 || !use) continue;
        const label = `${displayName(faction(id).punkte ?? 'Punkte')} (${n})`;
        if (use.kind === 'swap') for (const key of use.keys ?? []) out.push({id: `pt:${id}:${key}`, label: `${label}: ${L('1 for', '1 gegen')} ${ONE[key]()}`, cost: {}, hint: factionName(id)});
        else if (use.kind === 'rescue') out.push({id: `pt:${id}:rescue`, label: `${label}: ${L('a failed test succeeds', 'eine misslungene Probe gelingt')}`, cost: {}, hint: L('Outside a fight: the test counts one success.', 'In Erzählzeit: Die Probe gelingt mit 1 Erfolg.')});
        else out.push({id: `pt:${id}:success`, label: `${label}: ${L('+1 success', '+1 Erfolg')}`, cost: {},
          hint: L(`After ${use.what?.() ?? `a test on ${(use.skills ?? []).map((s) => displayName(s)).join(', ') || 'a fitting skill'}`}.`, `Nach ${use.what?.() ?? `einer Probe auf ${(use.skills ?? []).join(', ') || 'eine passende Fertigkeit'}`}.`)});
      }
      return out;
    },
    async act({id, actor, notes}) {
      const [tag, fid, what] = String(id).split(':');
      if (tag !== 'pt' || pointsOf(actor, fid) < 1) return false;
      const who = actorLabel(actor);
      const label = displayName(faction(fid)?.punkte ?? 'Punkte');
      if (what === 'coups' || what === 'ideen') {
        const got = await apiRef.gainResource(actor, what, 1);
        if (!got) {
          notes.push(L(`${who} cannot take any more of that.`, `${who} kann davon nichts mehr aufnehmen.`));
          return false;
        }
        notes.push(L(`${who} trades 1 of the ${label} for ${ONE[what]()}.`, `${who} tauscht 1 der ${label} gegen ${ONE[what]()}.`));
      } else if (what === 'rescue') notes.push(L(`${who} spends 1 of the ${label}: the failed test succeeds with one success.`, `${who} löst 1 der ${label} ein: Die misslungene Probe gelingt mit 1 Erfolg.`));
      else notes.push(L(`${who} spends 1 of the ${label}: one more success on the test just made.`, `${who} löst 1 der ${label} ein: 1 zusätzlicher Erfolg auf die eben abgelegte Probe.`));
      await setPoints(actor, fid, pointsOf(actor, fid) - 1);
      return true;
    },
    options: ({actor, mode, skillName}) => {
      if (mode !== 'skill') return null;
      const out = [];
      const members = factionsOf(actor);
      if (skillName === 'Redekunst' && members.length) out.push({id: 'Personenkreise', label: L('Among the circles of my faction', 'Unter den Personenkreisen meiner Fraktion'), cost: {}, max: 1,
        hint: `+1 – ${members.map((id) => `${factionName(id)}: ${faction(id).kreise}`).join(' · ')}`});
      const shunned = withStatus(actor, STATUS.disgraced);
      if (['Redekunst', 'Praktisches Wissen'].includes(skillName) && shunned.length) out.push({id: 'Verpönt', label: L('Disgraced among them', 'Bei ihnen verpönt'), cost: {}, max: 1,
        hint: `−2 – ${shunned.map((id) => `${factionName(id)}: ${faction(id).kreise}`).join(' · ')}`});
      return out.length ? out : null;
    },
    rollBonus: ({chosen}) => (num(chosen?.Personenkreise) ? 1 : 0) - (num(chosen?.['Verpönt']) ? 2 : 0)
  });

  // what a duty lent until the next rest phase
  apiRef.registerPower(SERVICE, {
    rollBonus: ({actor, skillName}) => num(effectsOf(actor).find((e) => e.name === SERVICE)?.skills?.[skillName])
  });

  // Seelenlicht-Forschung: a success for 1 LP of the maximum
  apiRef.registerPower(SOUL, {
    actions: ({actor, combat}) => {
      const n = num(effectsOf(actor).find((e) => e.name === SOUL)?.value);
      if (n < 1 || combat?.started) return null;
      return [{id: 'soul:gulden', label: L(`1 LP of the maximum for 25 Gulden (${n} left)`, `1 Lep des Maximums gegen 25 Gulden (noch ${n})`), cost: {}},
        {id: 'soul:kp', label: L(`1 LP of the maximum for 3 CP (${n} left)`, `1 Lep des Maximums gegen 3 Kp (noch ${n})`), cost: {}}];
    },
    async act({id, actor, notes}) {
      const n = num(effectsOf(actor).find((e) => e.name === SOUL)?.value);
      if (n < 1 || !String(id).startsWith('soul:')) return false;
      await actor.update({'system.temp.lep-bonus': num(actor.system?.temp?.['lep-bonus']) - 1});
      const e = effectsOf(actor).find((x) => x.name === SERVICE) ?? {};
      await addEffect(actor, SERVICE, {skills: e.skills ?? {}, lep: num(e.lep) + 1, keep: true});
      if (id === 'soul:gulden') await addAssets(actor, 25);
      else await apiRef.gear.gainKp(actor, 3, notes, displayName('Seelenlicht-Forschung'));
      if (n > 1) await addEffect(actor, SOUL, {value: n - 1, keep: true});
      else await removeEffect(actor, SOUL);
      notes.push(L(`${actorLabel(actor)}: LP maximum −1 until the next rest phase, ${id === 'soul:gulden' ? '25 Gulden' : '3 CP'}.`, `${actorLabel(actor)}: Lep-Maximum −1 bis zur nächsten Ruhephase, ${id === 'soul:gulden' ? '25 Gulden' : '3 Kp'}.`));
      return true;
    }
  });

  // Expeditionen: a success for salvage
  apiRef.registerPower(SALVAGE, {
    actions: ({actor, combat}) => {
      const n = num(effectsOf(actor).find((e) => e.name === SALVAGE)?.value);
      if (n < 1 || combat?.started) return null;
      return {id: 'salvage', label: L(`Turn a success into salvage (${n} left)`, `Einen Erfolg in Beutegut tauschen (noch ${n})`), cost: {}, hint: L('A blood die × 25 Gulden of loot; a blank side costs an MH or EH box.', 'Blutwürfel × 25 Gulden Beutegut; eine leere Seite kostet ein Mh- oder Eh-Kästchen.')};
    },
    async act({id, actor, notes}) {
      const n = num(effectsOf(actor).find((e) => e.name === SALVAGE)?.value);
      if (id !== 'salvage' || n < 1) return false;
      const drops = await apiRef.bloodDice(1);
      if (drops > 0) {
        await addLoot(actor, drops * 25);
        notes.push(L(`${actorLabel(actor)} salvages loot worth ${drops * 25} Gulden.`, `${actorLabel(actor)} birgt Beutegut im Wert von ${drops * 25} Gulden.`));
      } else {
        const box = apiRef.boxes.has(actor, 'either') ? await apiRef.boxes.pay(actor, 'either') : L('no box left to cross off', 'kein Kästchen mehr frei');
        notes.push(L(`${actorLabel(actor)} comes back empty-handed and hurt: ${box} It only returns with a night's rest or a recovery (one per rest).`,
          `${actorLabel(actor)} kommt mit leeren Händen und angeschlagen zurück: ${box} Es kehrt nur durch Nachtruhe oder Regeneration zurück (eines je Ruhe).`));
      }
      if (n > 1) await addEffect(actor, SALVAGE, {value: n - 1, keep: true});
      else await removeEffect(actor, SALVAGE);
      return true;
    }
  });
}

/* -------------------------------------------- */
/*  The GM's list                               */
/* -------------------------------------------- */

const DUTY_KINDS = () => [['none', L('told at the table', 'wird erzählt')], ['gulden', L('Gulden per success', 'Gulden je Erfolg')], ['points', L('faction points per success', 'Fraktionspunkte je Erfolg')],
  ['bonus', L('+1 on a skill until the next rest phase', '+1 auf eine Fertigkeit bis zur nächsten Ruhephase')], ['mixed', L('points per success, or the +1 instead', 'Punkte je Erfolg oder stattdessen das +1')]];
const USE_KINDS = () => [['success', L('+1 success after a test', '+1 Erfolg nach einer Probe')], ['coups', L('1 Coup', '1 Coup')], ['ideen', L('1 Idea', '1 Idee')], ['both', L('1 Coup or 1 Idea', '1 Coup oder 1 Idee')],
  ['rescue', L('a failed test succeeds', 'eine misslungene Probe gelingt')]];
const useKey = (use) => (use?.kind === 'swap' ? ((use.keys ?? []).length > 1 ? 'both' : use.keys?.[0] ?? 'ideen') : use?.kind ?? 'success');
const useFrom = (key, skills) => (key === 'both' ? {kind: 'swap', keys: ['coups', 'ideen']} : ['coups', 'ideen'].includes(key) ? {kind: 'swap', keys: [key]} : key === 'rescue' ? {kind: 'rescue'} : {kind: 'success', skills});

let Window = null;
function windowClass() {
  if (Window) return Window;
  const {ApplicationV2} = foundry.applications.api;
  Window = class FactionWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: 'hxa-factions', classes: ['hxa-factions'], tag: 'section',
      window: {icon: 'fa-solid fa-people-group', resizable: true},
      position: {width: 640, height: 720}
    };

    get title() {
      return L('Factions', 'Fraktionen');
    }

    async _renderHTML() {
      const root = document.createElement('div');
      root.className = 'hxa-factions-body hxa-notranslate';
      const html = [];
      if (!fibel()) {
        root.innerHTML = `<p>${esc(L('Factions are kept in the hunter file of the module hexxen-fibel, which is not active.', 'Fraktionen stehen in der Jägerakte des Moduls hexxen-fibel, das nicht aktiv ist.'))}</p>`;
        return root;
      }
      const list = stored();
      html.push(`<p class="hxa-dim">${esc(L('Factions beside the Fibel\'s fourteen. They appear in every hunter file; fee and path are handled there, the duty in the downtime window. House rules – set them as your table wants them.',
        'Fraktionen neben den vierzehn der Fibel. Sie erscheinen in jeder Jägerakte; Unterhalt und Pfad laufen dort, die Pflicht im Freizeitfenster. Hausregeln – stellt sie so ein, wie eure Runde sie haben will.'))}</p>`);
      const open = Object.keys(PRESETS).filter((key) => !list.some((e) => e.id === key));
      if (open.length) {
        html.push(`<h3>${esc(L('Suggestions', 'Vorschläge'))}</h3>`);
        for (const key of open) {
          const f = resolve({id: key, preset: key});
          html.push(`<div class="hxa-factions-preset"><div><strong>${esc(f.name)}</strong> <span class="hxa-dim">+${f.unterhalt} · ${esc(displayName(f.ausschluss))} · ${esc(displayName(pathName(f.pfadId)))}</span>
            <div class="hxa-dim">${esc(f.kreise)}<br>${esc(f.pflicht)}: ${esc(f.effekt)}</div></div><button type="button" data-faction="add" data-key="${esc(key)}">${esc(L('Add', 'Aufnehmen'))}</button></div>`);
        }
      }
      html.push(`<h3>${esc(L('Your factions', 'Eure Fraktionen'))}</h3>`);
      if (!list.length) html.push(`<p class="hxa-dim">${esc(L('None yet.', 'Noch keine.'))}</p>`);
      const sel = (name, options, value) => `<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      for (const e of list) {
        const f = resolve(e);
        const d = f.duty ?? {kind: 'none'};
        const chosen = d.skills ?? [];
        const picks = d.pick ?? [];
        const members = game.actors.filter((a) => isHunter(a) && a.flags?.[FIBEL]?.akte?.fraktionen?.[e.id]?.status === STATUS.member).map((a) => a.name);
        html.push(`<form class="hxa-factions-entry" data-id="${esc(e.id)}">
          <div class="hxa-factions-line"><label class="wide">${esc(L('Name', 'Name'))} <input type="text" name="name" value="${esc(f.name)}"></label>
            <label>${esc(L('Fee', 'Unterhalt'))} <input type="number" name="unterhalt" value="${num(f.unterhalt)}" min="0" step="5"></label></div>
          <div class="hxa-factions-line"><label class="wide">${esc(L('Circles', 'Personenkreise'))} <input type="text" name="kreise" value="${esc(f.kreise)}"></label></div>
          <div class="hxa-factions-line"><label>${esc(L('Exclusion', 'Ausschluss'))} ${sel('ausschluss', EXCLUSIONS.map((x) => [x, displayName(x)]), f.ausschluss)}</label>
            <label>${esc(L('Hunter path', 'Jägerpfad'))} ${sel('pfadId', [['', '–'], ...paths().map((p) => [p.id, displayName(p.name)])], f.pfadId ?? '')}</label></div>
          <div class="hxa-factions-line"><label>${esc(L('Duty', 'Pflicht-Fza'))} <input type="text" name="pflicht" value="${esc(f.pflicht)}"></label>
            <label>${esc(L('It brings', 'Sie bringt'))} ${sel('kind', DUTY_KINDS(), d.kind)}</label>
            <label>${esc(L('Gulden', 'Gulden'))} <input type="number" name="per" value="${num(d.per) || 10}" min="0" step="5"></label></div>
          <div class="hxa-factions-line"><label class="half">${esc(L('Skills of the test', 'Fertigkeiten der Probe'))}
            <select name="skills" multiple size="5">${SKILLS.map((s) => `<option value="${esc(s)}"${chosen.includes(s) ? ' selected' : ''}>${esc(displayName(s))}</option>`).join('')}</select></label>
            <label class="half">${esc(L('The +1 may go to', 'Das +1 darf gehen auf'))}
            <select name="pick" multiple size="5">${SKILLS.map((s) => `<option value="${esc(s)}"${picks.includes(s) ? ' selected' : ''}>${esc(displayName(s))}</option>`).join('')}</select></label>
            <div class="hxa-factions-col"><label>${esc(L('Points are called', 'Punkte heißen'))} <input type="text" name="punkte" value="${esc(f.punkte)}"></label>
            <label>${esc(L('A point gives', 'Ein Punkt gibt'))} ${sel('use', USE_KINDS(), useKey(f.use))}</label></div></div>
          <div class="hxa-factions-line"><label class="wide">${esc(L('What the duty does, in words (shown in the hunter file and the downtime window)', 'Was die Pflicht bewirkt, in Worten (steht in Jägerakte und Freizeitfenster)'))}
            <textarea name="effekt" rows="2">${esc(f.effekt)}</textarea></label></div>
          <div class="hxa-factions-line"><span class="hxa-dim">${esc(members.length ? `${L('Members', 'Mitglieder')}: ${members.join(', ')}` : L('No members yet – set the status in a hunter\'s file.', 'Noch keine Mitglieder – Status in der Jägerakte setzen.'))}</span>
            <span><button type="submit">${esc(L('Save', 'Speichern'))}</button> <button type="button" data-faction="remove" data-key="${esc(e.id)}">${esc(L('Remove', 'Entfernen'))}</button></span></div></form>`);
      }
      html.push(`<div class="hxa-factions-line"><button type="button" data-faction="new">${esc(L('New faction', 'Neue Fraktion'))}</button></div>`);
      root.innerHTML = html.join('');
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      const save = (list) => game.settings.set(MODULE_ID, 'factions', list);
      result.querySelectorAll('[data-faction]').forEach((b) => b.addEventListener('click', async (event) => {
        event.preventDefault();
        const list = stored();
        if (b.dataset.faction === 'add') await save([...list, {id: b.dataset.key, preset: b.dataset.key}]);
        else if (b.dataset.faction === 'new') await save([...list, {id: `x${foundry.utils.randomID(6).toLowerCase()}`, name: L('New faction', 'Neue Fraktion'), unterhalt: 10, ausschluss: 'Verpönt', pfadId: '', pflicht: L('Duty', 'Pflicht'), effekt: '', duty: {kind: 'none'}}]);
        else if (b.dataset.faction === 'remove') {
          const members = game.actors.filter((a) => a.flags?.[FIBEL]?.akte?.fraktionen?.[b.dataset.key]?.status).map((a) => a.name);
          const ok = await foundry.applications.api.DialogV2.confirm({window: {title: L('Remove the faction', 'Fraktion entfernen')},
            content: `<p>${esc(members.length ? L(`It is in the hunter file of: ${members.join(', ')}. There it stays unseen and comes back if you add the faction again.`, `Sie steht in der Jägerakte von: ${members.join(', ')}. Dort bleibt sie unsichtbar stehen und ist wieder da, wenn du die Fraktion erneut aufnimmst.`)
              : L('Remove this faction from the list?', 'Diese Fraktion aus der Liste nehmen?'))}</p>`});
          if (ok) await save(list.filter((e) => e.id !== b.dataset.key));
        }
      }));
      result.querySelectorAll('form.hxa-factions-entry').forEach((form) => form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const skills = data.getAll('skills').map(String);
        const pick = data.getAll('pick').map(String);
        const kind = String(data.get('kind'));
        const old = stored().find((e) => e.id === form.dataset.id) ?? {};
        const entry = {id: form.dataset.id, ...(old.preset ? {preset: old.preset} : {}), name: String(data.get('name') ?? '').trim(), unterhalt: Math.max(0, num(data.get('unterhalt'))),
          kreise: String(data.get('kreise') ?? '').trim(), ausschluss: String(data.get('ausschluss')), pfadId: String(data.get('pfadId') ?? ''), pflicht: String(data.get('pflicht') ?? '').trim(),
          effekt: String(data.get('effekt') ?? '').trim(), punkte: String(data.get('punkte') ?? '').trim(),
          duty: kind === 'bonus' ? {kind, pick} : kind === 'gulden' ? {kind, skills, per: Math.max(0, num(data.get('per')))} : kind === 'points' ? {kind, skills} : kind === 'mixed' ? {kind, skills, pick} : {kind: 'none'},
          use: ['points', 'mixed'].includes(kind) ? useFrom(String(data.get('use')), old.use?.skills ?? PRESETS[old.preset]?.use?.skills ?? skills) : null};
        await save(stored().map((e) => (e.id === entry.id ? entry : e)));
        ui.notifications.info(L(`${entry.name}: saved.`, `${entry.name}: gespeichert.`));
      }));
    }
  };
  return Window;
}

export function openFactions() {
  if (!game.user.isGM) return ui.notifications.warn(L('The list of factions is the GM\'s.', 'Die Liste der Fraktionen führt die Spielleitung.'));
  const Cls = windowClass();
  const app = foundry.applications.instances.get('hxa-factions') ?? new Cls();
  app.render(true);
  return app;
}

/**
 * Foundry 14 handles clicks on `data-action="tab"` itself and never calls an application's own `tab` action, so the
 * tabs of hexxen-fibel's windows do not switch. While the world setting is on and hexxen-fibel has no `_onClickTab`
 * of its own, the click is passed on to its handler.
 */
function passTabClicks() {
  const f = fibel();
  for (const cls of [f?.Jaegerakte, f?.Quartiere]) {
    if (typeof cls !== 'function' || Object.hasOwn(cls.prototype, '_onClickTab')) continue;
    const base = cls.prototype._onClickTab;
    cls.prototype._onClickTab = function onFibelTab(event) {
      const link = event.target?.closest?.('[data-action="tab"][data-tab]');
      const handler = this.options?.actions?.tab;
      let on = true;
      try {
        on = game.settings.get(MODULE_ID, 'fibelTabs') !== false;
      } catch (e) { /* not registered: leave it on */ }
      if (on && link && !link.dataset.group && typeof handler === 'function') return handler.call(this, event, link);
      return base?.call(this, event);
    };
  }
}

export function registerFactionSettings() {
  game.settings.register(MODULE_ID, 'fibelTabs', {name: 'HXA.settings.fibelTabs.name', hint: 'HXA.settings.fibelTabs.hint', scope: 'world', config: true, type: Boolean, default: true});
  game.settings.register(MODULE_ID, 'factions', {scope: 'world', config: false, type: Array, default: [], onChange: () => syncFactions()});
  game.settings.registerMenu(MODULE_ID, 'factionsMenu', {name: 'HXA.settings.factions.name', label: 'HXA.settings.factions.label', hint: 'HXA.settings.factions.hint', icon: 'fa-solid fa-people-group', restricted: true,
    type: class extends foundry.applications.api.ApplicationV2 {
      render() {
        openFactions();
        return this;
      }
    }});
}

/**
 * 0.57.0 suggested the Hospitallers as two factions; they are one order. The GM's client folds untouched entries of
 * the two into the one and carries memberships and points over in the hunter files.
 */
async function foldHospitallers() {
  const OLD = ['hospital_johannei', 'hospital_maltei'];
  if (!game.users.activeGM?.isSelf) return;
  const list = stored();
  if (!list.some((e) => OLD.includes(e.id))) return;
  const untouched = (e) => OLD.includes(e.id) && e.preset === e.id && !e.name;
  const gone = list.filter(untouched).map((e) => e.id);
  if (!gone.length) return;
  const next = list.filter((e) => !untouched(e));
  if (!next.some((e) => e.id === 'hospitaliter')) next.unshift({id: 'hospitaliter', preset: 'hospitaliter'});
  for (const actor of game.actors) {
    const fr = actor.flags?.[FIBEL]?.akte?.fraktionen;
    const had = gone.filter((id) => fr?.[id]?.status || num(fr?.[id]?.punkte) > 0);
    if (!had.length) continue;
    const status = had.map((id) => fr[id].status).find((x) => x === STATUS.member) ?? had.map((id) => fr[id].status).find(Boolean) ?? '';
    const update = {[`flags.${FIBEL}.akte.fraktionen.hospitaliter`]: {status: fr.hospitaliter?.status || status, punkte: num(fr.hospitaliter?.punkte) + had.reduce((sum, id) => sum + num(fr[id].punkte), 0)}};
    for (const id of had) update[`flags.${FIBEL}.akte.fraktionen.${id}`] = {status: '', punkte: 0};
    await actor.update(update);
  }
  await game.settings.set(MODULE_ID, 'factions', next);
  ui.notifications.info(L('Factions: the two Hospitaller entries are now the one order; memberships were carried over.', 'Fraktionen: Die beiden Hospitaliter-Einträge sind jetzt der eine Orden; Mitgliedschaften wurden übernommen.'));
}

export function registerFactions(apiRef) {
  foldHospitallers().catch((e) => warn('hospitallers could not be folded', e));
  try {
    syncFactions();
  } catch (e) {
    warn('factions could not be merged', e);
  }
  try {
    passTabClicks();
  } catch (e) {
    warn('hexxen-fibel tabs', e);
  }
  registerFactionPowers(apiRef);
  Hooks.on('chatMessage', function onFactionChat(log, text) {
    if (!/^\/(factions?|fraktion(en)?)\s*$/i.test(String(text ?? '').trim())) return true;
    openFactions();
    return false;
  });
  apiRef.factions = {open: openFactions, sync: syncFactions, of: factionsOf, points: pointsOf, presets: Object.keys(PRESETS), list: extras, duty: dutyOf};
}
