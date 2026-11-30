/**
 * The ship, sea travel and sea battles (Mare Monstrum, "Reisen über See"; Mare Monstrum Obscura, "Kämpfe auf See").
 * Both books are first edition; converted: Schiffsnavigation → Seefahrt, Land und Leute → Praktisches Wissen,
 * Erkennen → Recherche, Wissensgebiete → Akademisches Wissen.
 *
 * - The group's ship is a world record: name, size 1–11 (agility 6 − size, speed size − 6, or a type's own values),
 *   hits, the navigator (a hunter, or a crew member with a dice pool). A ship is disabled at hits = size and sunk at
 *   twice that; every hit is −1 on its Seefahrt tests.
 * - `/sail N` (GM): a journey on the own ship. Per stage a weather die and the navigator's Seefahrt test (+1 for every
 *   other hunter with the skill, −1 per hit); a stage that succeeds brings a downtime action. Upkeep of the hunters
 *   every 3 stages, of the ship (100 × size) every 15.
 * - `/passage N [crew] [direct]` (GM): as passengers. A blood die of extra stages unless direct, 15 Gulden a stage
 *   (3 in the crew's bunks, for half the downtime actions), one downtime action per stage.
 * - A sea battle: distance 0–7, high sea or coast, an environment modifier. Each round both ships make one manoeuvre
 *   (ahead, fast ahead, weaving course, daring weaving course, firing position, boarding); one hunter a round may do
 *   one of six jobs aboard, each once a battle; the round's end may change the conditions. Boarding hands over to an
 *   ordinary fight with the crews as mob friends and enemies in waves of five.
 * - Repairs: in downtime with Handwerken while the ship is disabled; the dry dock for 25 Gulden × size × hits.
 * - Ports and cargo: the GM says what kind of port the group lies in (a modifier of −5 to +5 on asking around).
 *   Downtime actions there: finding a passage (Praktisches Wissen; further successes are passage points that `/passage`
 *   spends on the detour and the fare), finding cargo (successes = ship loads on offer at 1000 Gulden, once a stay,
 *   the hold takes the ship's size in loads) and finding buyers in another port (bonus = stages the cargo was
 *   carried). One Redekunst test haggles over a whole lot, as on the market.
 * - House rule on top (sea-ports.mjs): named ports with their size, the goods each sells cheaply (−20 %) and pays well
 *   for (+20 %; −20 % for what it makes itself), and the direct distance between two named ports in stages – used for
 *   the journey's length and for the bonus when buyers are sought. An unnamed port trades mixed goods by the book.
 *
 * State: world settings `ship` and `seaBattle` (objects), changed only by the GM's client (`request('sea', …)`).
 */
import {MODULE_ID, warn, isActiveGM} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {request, noteCard} from './chat.mjs';
import {useAction} from './actions.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {party, runCommand as moneyCommand} from './money.mjs';
import {journey} from './downtime.mjs';
import * as dice from './dice.mjs';
import {GOODS, ZONES, RIVERS, PORT_LIST, PORTS, findPort, stagesBetween, goodsFor, buyFactor, sellFactor} from './sea-ports.mjs';
import {shipFacility} from './quarters.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
const clamp5 = (n) => Math.max(-5, Math.min(5, num(n)));
const signed = (n) => (num(n) >= 0 ? `+${num(n)}` : `−${Math.abs(num(n))}`);
const CHOICE = '§Seewahl';

/* -------------------------------------------- */
/*  The ship                                    */
/* -------------------------------------------- */

/** Typical ships: size, agility, speed (the adjusted values of the book's overview). */
export const SHIP_TYPES = {
  Feluke: [2, 5, -3], Fusta: [3, 3, -3], Galeere: [4, 3, -1], 'Schoner/Brigg': [5, 1, -1], 'Polacker/Schebecke': [6, 0, 0],
  Galeasse: [7, 0, -1], Fregatte: [8, 0, 2], Galeone: [9, -2, 2], Linienschiff: [10, -3, 3]
};
const blank = (v) => v === null || v === undefined || v === '';
export const agilityOf = (s) => (blank(s?.agility) ? 6 - num(s?.size) : num(s.agility));
export const speedOf = (s) => (blank(s?.speed) ? num(s?.size) - 6 : num(s.speed));
const SHIP_DEFAULT = {name: '', size: 0, agility: null, speed: null, hits: 0, sailed: 0, navigator: '', pool: 6, repair: 0, help: 0, voyage: null, port: null, cargo: [], pp: 0};
export const ship = () => ({...SHIP_DEFAULT, ...(game.settings.get(MODULE_ID, 'ship') ?? {})});
export const hasShip = () => num(ship().size) > 0;
const saveShip = (data) => game.settings.set(MODULE_ID, 'ship', {...ship(), ...data});
export const battle = () => {
  const b = game.settings.get(MODULE_ID, 'seaBattle') ?? {};
  return b.active ? b : null;
};
const saveBattle = (b) => game.settings.set(MODULE_ID, 'seaBattle', b ?? {});
const stateOf = (hits, size) => (num(size) > 0 && num(hits) >= 2 * num(size) ? 'sunk' : num(size) > 0 && num(hits) >= num(size) ? 'disabled' : 'ok');
const stateText = (st) => ({ok: L('seaworthy', 'seetüchtig'), disabled: L('disabled', 'manövrierunfähig'), sunk: L('sunk', 'versenkt')})[st];

const rating = (actor, skill) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === skill)?.system?.value);
const seafarer = (actor) => [...(actor?.items ?? [])].some((i) => i.type === 'role' && /Seefahrer/i.test(i.name));
/** The hunter at the helm, or null when a crew member steers. */
function navigator() {
  const uuid = ship().navigator;
  if (!uuid) return null;
  try {
    const a = fromUuidSync(uuid);
    return a && isHunter(a) ? a : null;
  } catch (e) {
    return null;
  }
}
/** A crew member's test: every esprit star is a success. */
async function crewRoll(pool) {
  const n = Math.max(0, num(pool));
  if (!n) return 0;
  const r = await dice.hexxenPool(n);
  return r.successes - Math.floor(r.esprit / 2) + r.esprit;
}
/** A hunter without a rating: the attribute alone. */
async function untrainedRoll(actor, skill, mod) {
  const item = actor.items.find((i) => i.type === 'skill' && i.name === skill);
  const attr = num(actor.system?.attributes?.[String(item?.system?.attribute ?? 'WIS').toUpperCase()]?.value);
  const n = Math.max(0, attr + num(mod));
  return n ? (await dice.hexxenPool(n)).successes : 0;
}
const say = (title, lines, icon = 'fa-ship') => noteCard(`<header><i class="fas ${icon}"></i> ${esc(title)}</header>${[].concat(lines).filter(Boolean).map((l) => `<div class="hxa-line">${esc(l)}</div>`).join('')}`);
const ownSide = (user) => user?.isGM || party().some((h) => h.testUserPermission?.(user, 'OWNER'));

/* -------------------------------------------- */
/*  Journeys                                    */
/* -------------------------------------------- */

const WEATHER = [[2, () => L('wind from astern', 'Rückenwind')], [0, () => L('fair wind', 'normaler Wind')], [0, () => L('fair wind', 'normaler Wind')], [-2, () => L('headwind', 'Gegenwind')], [-2, () => L('headwind', 'Gegenwind')], [-5, () => L('storm or dead calm', 'Sturm oder Flaute')]];
const helpers = (nav) => party().filter((h) => h.id !== nav?.id && rating(h, 'Seefahrt') >= 1).length;
/** The modifier of the stage that is up next. */
function stageMod(s = ship()) {
  const v = s.voyage;
  if (!v) return 0;
  // a chart room, when the ship is a quarter of hexxen-fibel, adds its level
  return clamp5(num(v.weather?.[v.at]) + helpers(navigator()) + shipFacility('kartenraum') - num(s.hits));
}

async function startVoyage(stages, to = '') {
  const dest = PORTS[to] ?? null;
  const n = Math.max(1, Math.min(9, num(stages) || (dest && here() ? stagesBetween(here(), dest) : 0) || 1));
  const weather = [];
  const names = [];
  for (let i = 0; i < n; i++) {
    const [mod, text] = WEATHER[Math.ceil(Math.random() * 6) - 1];
    weather.push(mod);
    names.push(text());
  }
  await saveShip({voyage: {stages: n, at: 0, ok: 0, weather, names, to: dest?.key ?? ''}, port: null});
  const nav = navigator();
  await say(L(`Under sail: ${n} stage(s)`, `Unter Segeln: ${n} Etappe(n)`), [
    dest ? L(`Bound for ${pname(dest)}.`, `Kurs auf ${pname(dest)}.`) : '',
    L(`${ship().name || 'The ship'} sets out. Each stage the navigator tests ${displayName('Seefahrt')}: a success brings every hunter a downtime action.`,
      `${ship().name || 'Das Schiff'} läuft aus. Für jede Etappe legt der Navigator eine Probe auf ${displayName('Seefahrt')} ab: bei Erfolg erhält jeder Jäger eine Freizeitaktion.`),
    nav ? L(`${nav.name} is at the helm (window "Ship", /ship).`, `${nav.name} steht am Ruder (Fenster „Schiff“, /ship).`) : L(`A crew member steers (${num(ship().pool)} dice); the GM rolls in the window "Ship".`, `Ein Crewmitglied steuert (${num(ship().pool)} Würfel); die SL würfelt im Fenster „Schiff“.`)
  ]);
}

async function resolveStage(successes) {
  const s = ship();
  const v = s.voyage;
  if (!v) return;
  const ok = num(successes) >= 1;
  const k = v.at + 1;
  const next = {...v, at: k, ok: v.ok + (ok ? 1 : 0)};
  const lines = [`${L('Stage', 'Etappe')} ${k}/${v.stages} – ${v.names?.[v.at] ?? ''} (${signed(stageMod(s))}): ${num(successes)} ${L('success(es)', 'Erfolg(e)')} – `
    + (ok ? L('a quiet passage, a downtime action for everyone.', 'eine ruhige Fahrt, eine Freizeitaktion für alle.') : L('all hands are busy with the ship: no downtime action.', 'alle Hände sind mit dem Schiff beschäftigt: keine Freizeitaktion.'))];
  if (k < v.stages) {
    await saveShip({voyage: next});
    await say(L('Under sail', 'Unter Segeln'), lines);
    return;
  }
  // landfall: downtime actions, upkeep of the hunters, and the ship's own upkeep every 15 stages
  const sailed = num(s.sailed) + v.stages;
  const due = Math.floor(sailed / 15);
  const carried = cargo(s).map((l) => ({...l, dist: num(l.dist) + v.stages}));
  await saveShip({voyage: null, sailed: sailed % 15, cargo: carried});
  lines.push(L(`Landfall after ${v.stages} stage(s): ${next.ok} downtime action(s) each.`, `Ankunft nach ${v.stages} Etappe(n): je ${next.ok} Freizeitaktion(en).`));
  if (carried.length) lines.push(L(`The cargo has come ${v.stages} stage(s) further (only the direct distance counts – the GM corrects it in the window "Ship").`, `Die Fracht ist ${v.stages} Etappe(n) weiter gekommen (es zählt nur die direkte Entfernung – die SL korrigiert sie im Fenster „Schiff“).`));
  if (!PORTS[v.to]) lines.push(L('In a port? The GM names it in the window "Ship".', 'In einem Hafen? Die SL gibt ihn im Fenster „Schiff“ an.'));
  if (due > 0) lines.push(L(`The ship's upkeep is due: ${due * 100 * num(s.size)} Gulden (100 × size, every 15 stages) – /pay.`, `Der Unterhalt des Schiffs ist fällig: ${due * 100 * num(s.size)} Gulden (100 × Größe, alle 15 Etappen) – /pay.`));
  else lines.push(L(`Ship's upkeep: ${sailed % 15} of 15 stages sailed.`, `Schiffsunterhalt: ${sailed % 15} von 15 Etappen gefahren.`));
  await say(L('Under sail', 'Unter Segeln'), lines);
  await journey(v.stages, {fza: next.ok, mode: 'sea'});
  if (PORTS[v.to]) await arrive({key: v.to});
}

async function passage(text) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const isCrew = (w) => /^(crew|bunks|kojen|mannschaft)$/i.test(w);
  const isDirect = (w) => /^(direct|direkt)$/i.test(w);
  const crew = words.some(isCrew);
  const direct = words.some(isDirect);
  // "/passage 3", "/passage Venedig" (from a named port) or "/passage 3 Venedig"
  const dest = findPort(words.filter((w) => !isCrew(w) && !isDirect(w) && !/^\d+$/.test(w)).join(' '));
  const said = num(words.find((w) => /^\d+$/.test(w)));
  if (!said && !(dest && here())) return ui.notifications.warn(L('Say how many stages: /passage N [port] [crew] [direct] – a port alone is enough when the group lies in a named port.', 'Bitte die Etappen angeben: /passage N [Hafen] [crew] [direct] – der Hafen allein genügt, wenn die Gruppe in einem benannten Hafen liegt.'));
  const base = Math.max(1, Math.min(9, said || stagesBetween(here(), dest) || 1));
  // passage points first take stages off the detour, the rest lowers the fare by 5 % each
  const pp = num(ship().pp);
  const rolled = direct ? 0 : await dice.bloodDice(1);
  const off = Math.min(pp, rolled);
  const extra = rolled - off;
  const rebate = Math.min(50, (pp - off) * 5);
  const total = base + extra;
  const fee = Math.round((crew ? 3 : 15) * total * (100 - rebate) / 100);
  const fza = crew ? Math.ceil(total / 2) : total;
  await say(L(`Passage: ${total} stage(s)`, `Passage: ${total} Etappe(n)`), [
    dest ? L(`To ${pname(dest)}.`, `Nach ${pname(dest)}.`) : '',
    direct ? L('A ship on the direct route.', 'Ein Schiff auf direkter Route.')
      : L(`The ship's own route adds ${rolled} stage(s) (blood die)${off ? `; ${off} passage point(s) take ${off} of them off` : ''}.`, `Die Route des Schiffs kostet ${rolled} Etappe(n) mehr (Blutwürfel)${off ? `; ${off} Passagepunkt(e) nehmen ${off} davon wieder` : ''}.`),
    rebate ? L(`${pp - off} passage point(s) left: the fare is ${rebate} % lower.`, `${pp - off} Passagepunkt(e) übrig: die Überfahrt kostet ${rebate} % weniger.`) : '',
    crew ? L(`In the crew's bunks: ${fee} Gulden each, half the downtime actions (${fza}).`, `In den Kojen der Mannschaft: je ${fee} Gulden, halbe Freizeitaktionen (${fza}).`)
      : L(`In a cabin: ${fee} Gulden each, ${fza} downtime action(s).`, `In einer Kabine: je ${fee} Gulden, ${fza} Freizeitaktion(en).`)
  ]);
  await saveShip({pp: 0, port: null});
  if (fee > 0) await moneyCommand('pay', `${fee} ${L('Passage', 'Passage')}`);
  await journey(total, {fza, mode: 'sea'});
  if (dest) await arrive({key: dest.key});
}

/* -------------------------------------------- */
/*  Repairs                                     */
/* -------------------------------------------- */

/** At sea a ship is only patched up until it can manoeuvre again. */
export const needsSeaRepair = () => hasShip() && stateOf(ship().hits, ship().size) !== 'ok';
export const repairMod = () => Math.min(5, num(ship().help));
/** Downtime: the carpenter's test. Successes gather; the ship's size in successes mends one hit. */
export async function shipRepair(actor, successes, notes) {
  const s = ship();
  if (!needsSeaRepair()) return;
  let progress = num(s.repair) + Math.max(0, num(successes));
  let hits = num(s.hits);
  while (progress >= num(s.size) && hits >= num(s.size)) {
    progress -= num(s.size);
    hits -= 1;
  }
  const done = hits < num(s.size);
  await saveShip({hits, repair: done ? 0 : progress, help: 0});
  notes.push(L(`${actorLabel(actor)} works on ${s.name || 'the ship'}: ${num(successes)} success(es)${num(s.help) ? ` (with ${num(s.help)} helper(s))` : ''}. Hits ${num(s.hits)} → ${hits}${done ? ' – she answers the helm again; the rest is for a dry dock.' : `, ${progress} of ${num(s.size)} successes towards the next.`}`,
    `${actorLabel(actor)} arbeitet an ${s.name || 'dem Schiff'}: ${num(successes)} Erfolg(e)${num(s.help) ? ` (mit ${num(s.help)} Helfer(n))` : ''}. Treffer ${num(s.hits)} → ${hits}${done ? ' – es gehorcht dem Ruder wieder; der Rest ist Sache eines Trockendocks.' : `, ${progress} von ${num(s.size)} Erfolgen bis zum nächsten.`}`));
}
/** Downtime: lending a hand gives the carpenter's next test +1. */
export async function shipHelp(actor, notes) {
  if (!needsSeaRepair()) return;
  await saveShip({help: num(ship().help) + 1});
  notes.push(L(`${actorLabel(actor)} lends a hand with the repairs: +1 on the next repair test.`, `${actorLabel(actor)} packt bei der Reparatur mit an: +1 auf die nächste Reparaturprobe.`));
}

/* -------------------------------------------- */
/*  Ports, passages and cargo                   */
/* -------------------------------------------- */

const LOAD = 1000;
const SIZES = [[-5, () => L('small fishing place', 'kleiner Fischerort')], [-3, () => L('minor harbour', 'Nebenhafen')], [0, () => L('main harbour', 'Haupthafen')],
  [3, () => L('large port', 'große Hafenstadt')], [5, () => L('very large port', 'sehr große Hafenstadt')]];
const PORTS_SIZES = SIZES.map(([v]) => v);
const portName = (size) => (SIZES.find(([v]) => v === num(size)) ?? SIZES[2])[1]();
export const port = () => ship().port ?? null;
/** The gazetteer's entry of the port the group lies in (null in an unnamed port). */
const here = () => PORTS[port()?.key] ?? null;
const pname = (pt) => (de() ? pt.de : pt.en);
const portTitle = (p = port()) => (PORTS[p?.key] ? pname(PORTS[p.key]) : String(p?.name ?? '').trim() || L('a port', 'ein Hafen'));
const gname = (g) => (GOODS[g] ?? GOODS.mixed)[de() ? 1 : 0];
const glist = (keys) => (keys?.length ? keys.map(gname).join(', ') : '–');
const goodOf = (l) => (GOODS[l?.good] ? l.good : 'mixed');
/** How far a lot has come: the direct distance between two named ports, else the stages sailed with it. */
const fixedDist = (l) => !!(here() && PORTS[l?.from]);
const distOf = (l) => (fixedDist(l) ? stagesBetween(PORTS[l.from], here()) : num(l?.dist));
const pct = (f) => (f === 1 ? '' : ` (${f > 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)} %)`);
/** The lots in the hold: `{id, n, dist}` – ship loads and the stages they were carried. */
export const cargo = (s = ship()) => (Array.isArray(s.cargo) ? s.cargo : []).filter((l) => num(l?.n) > 0);
const cargoCount = (s = ship()) => cargo(s).reduce((a, l) => a + num(l.n), 0);
/** The hold takes the ship's size in loads, and one more per level of a hidden hold (a quarter's facility). */
const holdSize = (s = ship()) => num(s.size) + shipFacility('geheimlager');
const cargoFree = (s = ship()) => Math.max(0, holdSize(s) - cargoCount(s));
const sellable = () => {
  const p = port();
  return p ? cargo().filter((l) => distOf(l) >= 1 && !p.sales?.[l.id]) : [];
};
const lotLabel = (l) => `${num(l.n)} × ${gname(goodOf(l))}${PORTS[l.from] ? ` ${L('from', 'aus')} ${pname(PORTS[l.from])}` : ''}, ${L(`carried ${distOf(l)} stage(s)`, `${distOf(l)} Etappe(n) weit gebracht`)}`;
const priceOf = (percent, sign, factor = 1) => Math.round(LOAD * factor * (100 + sign * Math.min(50, Math.max(0, num(percent)))) / 100);
const buyPrice = (p, good) => priceOf(p?.buyPct, -1, buyFactor(here(), good));
const sellPrice = (sale, l) => priceOf(sale?.pct, 1, sellFactor(here(), goodOf(l)));
/** The group makes port: a new stay (GM). */
async function arrive({key = '', name = '', size = 0} = {}) {
  const named = PORTS[key] ?? null;
  const sz = named ? named.size : (PORTS_SIZES.includes(num(size)) ? num(size) : 0);
  await saveShip({port: {key: named?.key ?? '', name: named ? '' : String(name ?? '').trim(), size: sz, bought: false, offer: 0, buyPct: 0, buyHaggled: false, sales: {}}});
  const lines = [L(`The group lies in ${portTitle()} (${portName(sz)}): asking around for a passage, cargo or buyers is at ${signed(sz)} (downtime window).`,
    `Die Gruppe liegt in ${portTitle()} (${portName(sz)}): die Suche nach Passage, Fracht oder Abnehmern ist um ${signed(sz)} modifiziert (Freizeitfenster).`)];
  if (named) {
    lines.push(`${L('Cheap here', 'Hier günstig')}${pct(0.8)}: ${glist(named.exports)}`);
    lines.push(`${L('In demand here', 'Hier gefragt')}${pct(1.2)}: ${glist(named.imports)}`);
  }
  for (const l of cargo()) lines.push(`${L('In the hold', 'Im Laderaum')}: ${lotLabel(l)}${pct(sellFactor(named, goodOf(l)))}`);
  await say(L('In port', 'Im Hafen'), lines, 'fa-anchor');
}

export const PORT_USES = ['passagefind', 'cargobuy', 'cargosell'];
/** Why a downtime action of the port cannot be taken ('' when it can). */
export function portBlocked(kind) {
  const p = port();
  if (!p) return L('the group is not in a port', 'die Gruppe liegt in keinem Hafen');
  if (kind === 'passagefind') return '';
  if (!hasShip()) return L('no ship of your own', 'kein eigenes Schiff');
  if (kind === 'cargobuy') {
    if (p.bought) return L('cargo was already sought during this stay', 'bei diesem Aufenthalt wurde schon Fracht gesucht');
    if (cargoFree() < 1) return L('the hold is full', 'der Laderaum ist voll');
  }
  if (kind === 'cargosell' && !sellable().length) return L('nothing in the hold that was carried here and is still unsold', 'nichts im Laderaum, das hierher gebracht und noch nicht angeboten wurde');
  return '';
}
/** The rows of the downtime window while the group lies in a port: `{kind, extra, hint}`. */
export function portRows() {
  const p = port();
  if (!p) return [];
  const pw = displayName('Praktisches Wissen');
  const rows = [{kind: 'passagefind', extra: '', hint: L(`${pw} ${signed(p.size)}: one success finds a ship, every further one is a passage point (now ${num(ship().pp)}).`, `${pw} ${signed(p.size)}: ein Erfolg findet ein Schiff, jeder weitere ist ein Passagepunkt (derzeit ${num(ship().pp)}).`)}];
  if (hasShip()) {
    const cheap = here()?.exports?.length ? L(` Cheap here: ${glist(here().exports)}.`, ` Hier günstig: ${glist(here().exports)}.`) : '';
    rows.push({kind: 'cargobuy', extra: '', hint: L(`${pw} ${signed(p.size)}: each success is a ship load on offer at ${LOAD} Gulden; once a stay. Hold: ${cargoFree()} of ${holdSize()} free.`, `${pw} ${signed(p.size)}: jeder Erfolg ist eine angebotene Schiffsladung zu ${LOAD} Gulden; einmal pro Aufenthalt. Laderaum: ${cargoFree()} von ${holdSize()} frei.`) + cheap});
    if (cargo().length) rows.push({kind: 'cargosell', extra: sellable().length ? `<div class="hxa-downtime-fields"><select data-note>${sellable().map((l) => `<option value="${esc(l.id)}">${esc(lotLabel(l))} (${signed(clamp5(distOf(l)))})${esc(pct(sellFactor(here(), goodOf(l))))}</option>`).join('')}</select></div>` : '',
      hint: L(`${pw}, + the stages the cargo was carried: each success is a buyer for one ship load (${LOAD} Gulden; more for what is in demand here, less for what the port makes itself).`, `${pw}, + die Etappen, die die Fracht gebracht wurde: jeder Erfolg ist ein Abnehmer für eine Schiffsladung (${LOAD} Gulden; mehr für hier Gefragtes, weniger für das, was der Hafen selbst herstellt).`)});
  }
  return rows;
}
/** The modifier the ship or the port gives a downtime test. */
export function downtimeSeaMod(c) {
  if (c?.kind === 'shiprepair') return repairMod();
  const p = port();
  if (!p) return 0;
  if (c?.kind === 'passagefind' || c?.kind === 'cargobuy') return clamp5(p.size);
  if (c?.kind === 'cargosell') return clamp5(distOf(cargo().find((l) => l.id === c.note)));
  return 0;
}
/** Downtime in a port, carried out on the GM's client. Returns false when nothing came of it and no action is spent. */
export async function portSpend(actor, c, successes, notes) {
  const why = portBlocked(c.kind);
  if (why) {
    notes.push(`${actorLabel(actor)}: ${why}.`);
    return false;
  }
  const p = port();
  const n = Math.max(0, num(successes));
  const who = actorLabel(actor);
  if (c.kind === 'passagefind') {
    if (n < 1) notes.push(L(`${who} asks around the harbour: no ship that goes the right way.`, `${who} hört sich im Hafen um: kein Schiff, das in die richtige Richtung fährt.`));
    else {
      const pp = Math.max(num(ship().pp), n - 1);
      await saveShip({pp, port: {...p, passage: true}});
      notes.push(L(`${who} finds a ship that takes passengers${pp ? ` – ${pp} passage point(s): each takes a stage off the detour or 5 % off the fare (/passage)` : ''}.`, `${who} findet ein Schiff, das Passagiere mitnimmt${pp ? ` – ${pp} Passagepunkt(e): jeder nimmt eine Etappe vom Umweg oder 5 % von der Überfahrt (/passage)` : ''}.`));
    }
    return true;
  }
  if (c.kind === 'cargobuy') {
    await saveShip({port: {...p, bought: true, offer: n, buyPct: 0, buyHaggled: false}});
    notes.push(n ? L(`${who} finds cargo: ${n} ship load(s) on offer – ${goodsFor(here()).map((g) => `${gname(g)} ${buyPrice(p, g)} G`).join(', ')} (window "Ship": haggle and buy; the hold has room for ${cargoFree()}).`, `${who} findet Fracht: ${n} Schiffsladung(en) im Angebot – ${goodsFor(here()).map((g) => `${gname(g)} ${buyPrice(p, g)} G`).join(', ')} (Fenster „Schiff“: feilschen und kaufen; im Laderaum ist Platz für ${cargoFree()}).`)
      : L(`${who} finds no cargo worth the hold during this stay.`, `${who} findet bei diesem Aufenthalt keine lohnende Fracht.`));
    return true;
  }
  if (c.kind === 'cargosell') {
    const lot = sellable().find((l) => l.id === c.note) ?? sellable()[0];
    await saveShip({port: {...p, sales: {...(p.sales ?? {}), [lot.id]: {buyers: n, pct: 0, haggled: false}}}});
    const price = sellPrice(null, lot);
    notes.push(n ? L(`${who} finds buyers for ${Math.min(n, num(lot.n))} of ${num(lot.n)} ship load(s) of ${gname(goodOf(lot))} at ${price} Gulden each (window "Ship": haggle and sell).`, `${who} findet Abnehmer für ${Math.min(n, num(lot.n))} von ${num(lot.n)} Schiffsladung(en) ${gname(goodOf(lot))} zu je ${price} Gulden (Fenster „Schiff“: feilschen und verkaufen).`)
      : L(`${who} finds nobody here who wants the cargo.`, `${who} findet hier niemanden, der die Fracht haben will.`));
    return true;
  }
  return false;
}
/** One Redekunst test moves the price of a whole lot: 5 % a success, 50 % at most (GM). */
async function haggled(actor, what, successes) {
  const p = port();
  if (!p) return;
  const moved = Math.min(50, 5 * Math.max(0, num(successes)));
  if (what === 'buy') {
    if (p.buyHaggled || num(p.offer) < 1) return;
    await saveShip({port: {...p, buyPct: moved, buyHaggled: true}});
    await say(L('Cargo', 'Fracht'), [L(`${actorLabel(actor)} haggles over the offer: ${num(successes)} success(es) – ${moved} % off.`, `${actorLabel(actor)} feilscht um das Angebot: ${num(successes)} Erfolg(e) – ${moved} % Nachlass.`)], 'fa-boxes-stacked');
    return;
  }
  const sale = p.sales?.[what];
  const lot = cargo().find((l) => l.id === what);
  if (!sale || !lot || sale.haggled || num(sale.buyers) < 1) return;
  await saveShip({port: {...p, sales: {...p.sales, [what]: {...sale, pct: moved, haggled: true}}}});
  await say(L('Cargo', 'Fracht'), [L(`${actorLabel(actor)} haggles with the buyers: ${num(successes)} success(es) – ${sellPrice({pct: moved}, lot)} Gulden a ship load of ${gname(goodOf(lot))}.`, `${actorLabel(actor)} feilscht mit den Abnehmern: ${num(successes)} Erfolg(e) – ${sellPrice({pct: moved}, lot)} Gulden pro Schiffsladung ${gname(goodOf(lot))}.`)], 'fa-boxes-stacked');
}
async function cargoBuy(count, good) {
  const p = port();
  const n = Math.min(num(count), num(p?.offer), cargoFree());
  if (!p || n < 1) return;
  const g = goodsFor(here()).includes(good) ? good : 'mixed';
  const unit = buyPrice(p, g);
  const lots = cargo().map((l) => ({...l}));
  const fresh = lots.find((l) => num(l.dist) === 0 && goodOf(l) === g && String(l.from ?? '') === String(p.key ?? ''));
  if (fresh) fresh.n = num(fresh.n) + n;
  else lots.push({id: foundry.utils.randomID(6), n, dist: 0, good: g, from: p.key ?? ''});
  await saveShip({cargo: lots, port: {...p, offer: num(p.offer) - n}});
  const group = party();
  await say(L('Cargo', 'Fracht'), [L(`${n} ship load(s) of ${gname(g)} come aboard for ${unit * n} Gulden (${unit} each). Hold: ${cargoCount()} of ${num(ship().size)}.`, `${n} Schiffsladung(en) ${gname(g)} kommen für ${unit * n} Gulden an Bord (je ${unit}). Laderaum: ${cargoCount()} von ${num(ship().size)}.`),
    group.length ? '' : L('No group to bill: /pay.', 'Keine Gruppe für die Rechnung: /pay.')], 'fa-boxes-stacked');
  if (group.length) await moneyCommand('pay', `${Math.ceil(unit * n / group.length)} ${L('Cargo', 'Fracht')}`);
}
async function cargoSell(id, count) {
  const p = port();
  const sale = p?.sales?.[id];
  const lots = cargo().map((l) => ({...l}));
  const lot = lots.find((l) => l.id === id);
  const n = Math.min(num(count), num(sale?.buyers), num(lot?.n));
  if (!p || !lot || n < 1) return;
  const unit = sellPrice(sale, lot);
  lot.n = num(lot.n) - n;
  await saveShip({cargo: lots.filter((l) => num(l.n) > 0), port: {...p, sales: {...p.sales, [id]: {...sale, buyers: num(sale.buyers) - n}}}});
  await say(L('Cargo', 'Fracht'), [L(`${n} ship load(s) of ${gname(goodOf(lot))} sold for ${unit * n} Gulden (${unit} each). Hold: ${cargoCount()} of ${num(ship().size)}.`, `${n} Schiffsladung(en) ${gname(goodOf(lot))} für ${unit * n} Gulden verkauft (je ${unit}). Laderaum: ${cargoCount()} von ${num(ship().size)}.`)], 'fa-boxes-stacked');
  if (party().length) await moneyCommand('credit', `${unit * n} ${L('Cargo', 'Fracht')}`);
}

/* -------------------------------------------- */
/*  Sea battles                                 */
/* -------------------------------------------- */

const ENV = [-3, -1, 0, 1, 3];
const envDie = async () => ENV[(await dice.elixirDice(1)) - 1] ?? 0;
const condName = (c) => (c === 'coast' ? L('near the coast', 'Küstennähe') : L('high sea', 'hohe See'));
const MANOEUVRES = {
  ahead: {cond: 'high', test: true, step: 1, name: () => L('Ahead', 'Fahrt voraus')},
  fast: {cond: 'high', test: true, step: 2, risky: true, name: () => L('Fast ahead', 'Schnelle Fahrt voraus')},
  weave: {cond: 'coast', test: true, step: 1, name: () => L('Weaving course', 'Schlingerkurs')},
  daring: {cond: 'coast', test: true, step: 2, risky: true, name: () => L('Daring weaving course', 'Waghalsiger Schlingerkurs')},
  fire: {name: () => L('Firing position', 'Schussposition einnehmen')},
  board: {name: () => L('Close and board', 'Annähern und Entern')}
};
const JOBS = {
  repair: {skill: 'Handwerken', mod: (s) => -Math.min(5, num(s.hits)), name: () => L('Quick repair', 'Schnellreparatur'), hint: () => L('one hit is ignored for this battle', 'ein Treffer wird für dieses Gefecht ignoriert')},
  motivate: {skill: 'Redekunst', mod: () => 0, name: () => L('Rouse the crew', 'Crew motivieren'), hint: () => L('per success a sailor of level 2 if it comes to boarding', 'pro Erfolg ein Matrose der Stufe 2, falls geentert wird')},
  cannons: {skill: 'Handwerken', mod: (s) => -Math.min(5, num(s.size)), name: () => L('Ready the guns', 'Kanonen vorbereiten'), hint: () => L('the first broadside deals 1 more hit', 'die erste Breitseite macht 1 Treffer mehr')},
  lookout: {skill: 'Recherche', mod: () => 0, name: () => L('Keep a lookout', 'Ausschau halten'), hint: () => L('lookout points undo a change for the worse', 'Ausguck-Punkte machen eine Verschlechterung ungeschehen')},
  charts: {skill: 'Akademisches Wissen', mod: (s) => -Math.min(5, num(s.size)), name: () => L('Study the charts', 'Karten studieren'), hint: () => L('once: switch between high sea and coast', 'einmal: zwischen hoher See und Küstennähe wechseln')},
  hide: {skill: 'Heimlichkeit', mod: (s) => Math.min(5, num(s.size)), name: () => L('Hide below deck', 'Verstecken'), hint: () => L('per success one hunter starts a boarding fight at +10 Ini', 'pro Erfolg beginnt ein Jäger ein Bordgefecht mit +10 Ini')}
};
const sideShip = (b, side) => (side === 'own' ? ship() : b.enemy);
const sideState = (b, side) => stateOf(sideShip(b, side).hits, sideShip(b, side).size);
const sideName = (b, side) => (side === 'own' ? ship().name || L('your ship', 'euer Schiff') : b.enemy.name || L('the enemy', 'der Gegner'));

/** The modifier of a manoeuvre test. */
export function manoeuvreMod(b, side, kind) {
  if (MANOEUVRES[kind]?.risky) return -5;
  const v = sideShip(b, side);
  const hits = Math.max(0, num(v.hits) - (side === 'own' ? num(b.patched) : 0));
  return clamp5((kind === 'ahead' ? speedOf(v) : agilityOf(v)) + num(b.env) - hits);
}
/** Whose manoeuvre it is: 'own', 'enemy' or 'end'. The faster ship goes first on the high sea, the nimbler near the coast. */
export function turnOf(b) {
  if (!b || b.boarding) return 'end';
  const key = b.condition === 'coast' ? agilityOf : speedOf;
  const first = key(b.enemy) > key(ship()) ? 'enemy' : 'own';
  for (const side of [first, first === 'own' ? 'enemy' : 'own']) if (!b.acted?.[side] && sideState(b, side) === 'ok') return side;
  return 'end';
}
/** Why a manoeuvre cannot be made right now ('' when it can). */
export function manoeuvreBlocked(b, side, kind) {
  const m = MANOEUVRES[kind];
  if (!b || !m) return '?';
  if (turnOf(b) !== side) return L('not this ship\'s turn', 'dieses Schiff ist nicht am Zug');
  if (m.cond && m.cond !== b.condition) return m.cond === 'high' ? L('only on the high sea', 'nur auf hoher See') : L('only near the coast', 'nur in Küstennähe');
  if (kind === 'fire' && num(b.distance) > 2) return L('distance 2 or less', 'Distanz höchstens 2');
  if (kind === 'board' && num(b.distance) > 0) return L('distance 0', 'Distanz 0');
  return '';
}

async function startBattle(data) {
  if (!hasShip()) return ui.notifications.warn(L('Set up the ship first.', 'Zuerst das Schiff anlegen.'));
  const condition = data.condition === 'coast' ? 'coast' : 'high';
  const type = SHIP_TYPES[data.type];
  const size = Math.max(1, Math.min(11, num(data.size) || type?.[0] || 5));
  const enemy = {name: String(data.name ?? '').trim() || L('Enemy ship', 'Feindliches Schiff'), size, agility: type && num(data.size) === 0 ? type[1] : null, speed: type && num(data.size) === 0 ? type[2] : null, hits: 0,
    pool: Math.max(1, num(data.pool) || 6)};
  const distance = blank(data.distance) ? (await dice.elixirDice(1)) + (condition === 'high' ? 2 : 0) : Math.max(0, num(data.distance));
  const env = blank(data.env) ? await envDie() : clamp5(data.env);
  const b = {active: true, round: 1, condition, distance, env, fleeAt: Math.max(1, num(data.fleeAt) || 7), acted: {}, jobRound: 0, used: {}, patched: 0, cannons: false, fired: false, crew: 0, lookout: 0, hidden: 0, hider: '', charts: false, prev: null, enemy};
  await saveBattle(b);
  await say(L('Sea battle', 'Seegefecht'), [
    L(`${sideName(b, 'own')} (size ${num(ship().size)}) against ${enemy.name} (size ${size}, navigator ${enemy.pool} dice).`, `${sideName(b, 'own')} (Größe ${num(ship().size)}) gegen ${enemy.name} (Größe ${size}, Navigator ${enemy.pool} Würfel).`),
    L(`${condName(condition)}, distance ${distance}, environment ${signed(env)}. Flight succeeds beyond distance ${b.fleeAt}.`, `${condName(condition)}, Distanz ${distance}, Umgebung ${signed(env)}. Die Flucht gelingt jenseits von Distanz ${b.fleeAt}.`),
    L('Manoeuvres and jobs aboard: window "Ship" (/ship).', 'Manöver und Tätigkeiten an Bord: Fenster „Schiff“ (/ship).')
  ]);
}

async function hit(b, side, n, lines) {
  if (side === 'own') await saveShip({hits: num(ship().hits) + n});
  else b.enemy.hits = num(b.enemy.hits) + n;
  const v = sideShip(b, side);
  const st = sideState(b, side);
  lines.push(L(`${sideName(b, side)} takes ${n} hit(s): ${num(v.hits)} of ${num(v.size)}${st !== 'ok' ? ` – ${stateText(st)}!` : '.'}`, `${sideName(b, side)} erleidet ${n} Treffer: ${num(v.hits)} von ${num(v.size)}${st !== 'ok' ? ` – ${stateText(st)}!` : '.'}`));
}

/** Carry out a manoeuvre (GM). `successes` is null for those without a test. */
async function manoeuvre(side, kind, dir, successes, pool = null) {
  const b = foundry.utils.deepClone(battle());
  if (!b || manoeuvreBlocked(b, side, kind)) return;
  const m = MANOEUVRES[kind];
  const other = side === 'own' ? 'enemy' : 'own';
  const sign = dir === 'out' ? 1 : -1;
  const lines = [];
  const who = sideName(b, side);
  if (m.test) {
    const ok = num(successes) >= 1;
    const head = `${who} – ${m.name()} (${signed(manoeuvreMod(b, side, kind))}${pool === null ? '' : `, ${L('crew at the helm', 'Crew am Ruder')}: ${pool} ${pool === 1 ? L('die', 'Würfel') : L('dice', 'Würfel')}`}): ${num(successes)} ${L('success(es)', 'Erfolg(e)')}`;
    if (ok) {
      b.distance = Math.max(0, num(b.distance) + sign * m.step);
      lines.push(`${head} – ${L('distance', 'Distanz')} ${b.distance}.`);
    } else {
      lines.push(`${head} – ${L('the distance stays at', 'die Distanz bleibt bei')} ${b.distance}.`);
      if (m.risky) await hit(b, side, 1, lines);
    }
  } else if (kind === 'fire') {
    const bonus = side === 'own' && b.cannons && !b.fired ? 1 : 0;
    if (side === 'own') b.fired = true;
    lines.push(L(`${who} comes about and fires a broadside${bonus ? ' from well-laid guns' : ''}.`, `${who} dreht bei und feuert eine Breitseite${bonus ? ' aus gut vorbereiteten Kanonen' : ''}.`));
    await hit(b, other, 1 + bonus, lines);
    b.distance = Math.max(0, num(b.distance) + sign);
    lines.push(`${L('Distance', 'Distanz')} ${b.distance}.`);
  } else if (kind === 'board') {
    const s = ship();
    b.boarding = {own: num(s.size) * 3, enemy: num(b.enemy.size) * 3, crew: num(b.crew), hidden: num(b.hidden), hider: b.hider, by: side};
    lines.push(L(`${who} closes and boards! The ships are grappled – a fight on deck decides.`, `${who} geht längsseits und entert! Die Schiffe sind aneinander gebunden – ein Bordgefecht entscheidet.`));
    lines.push(L(`Your crew: mob friends worth ${b.boarding.own} levels; theirs: mob enemies worth ${b.boarding.enemy} levels. Both arrive in waves of five a round (the first hunter's action panel brings yours).`,
      `Eure Mannschaft: Bandenfreunde im Wert von ${b.boarding.own} Stufen; ihre: Bandengegner im Wert von ${b.boarding.enemy} Stufen. Beide kommen in Wellen zu fünft pro Runde (die Aktionsleiste des ersten Jägers holt eure).`));
    if (Math.abs(num(s.size) - num(b.enemy.size)) > 3) lines.push(L('The ships are more than three sizes apart: the smaller crew has no chance in an open fight (optional rule).', 'Die Schiffe liegen mehr als drei Größen auseinander: die kleinere Mannschaft ist im offenen Kampf chancenlos (optionale Regel).'));
    if (b.boarding.crew) lines.push(L(`Roused crew: ${b.boarding.crew} of the sailors fight at level 2.`, `Motivierte Crew: ${b.boarding.crew} der Matrosen kämpfen auf Stufe 2.`));
    if (b.boarding.hidden) lines.push(L(`Hidden below deck: ${b.boarding.hidden} hunter(s) start at +10 Ini.`, `Unter Deck versteckt: ${b.boarding.hidden} Jäger beginnen mit +10 Ini.`));
    lines.push(L('No resources come back in between: it is the same conflict.', 'Dazwischen frischt nichts auf: es ist derselbe Konflikt.'));
  }
  b.acted = {...(b.acted ?? {}), [side]: true};
  if (!b.boarding) {
    if (num(b.distance) > num(b.fleeAt)) lines.push(L(`Distance beyond ${b.fleeAt}: whoever wants to get away has made it.`, `Distanz jenseits von ${b.fleeAt}: wer fliehen will, ist entkommen.`));
    if (sideState(b, 'own') === 'sunk' || sideState(b, 'enemy') === 'sunk') lines.push(L('A ship goes down. The battle is over.', 'Ein Schiff sinkt. Das Gefecht ist vorbei.'));
  }
  await saveBattle(b);
  await say(`${L('Sea battle – round', 'Seegefecht – Runde')} ${b.round}`, lines);
}

/** A job aboard (GM): one hunter a round, each job once a battle. */
async function job(actor, kind, successes) {
  const b = foundry.utils.deepClone(battle());
  const j = JOBS[kind];
  if (!b || !j || b.boarding || b.used?.[kind] || num(b.jobRound) === num(b.round)) return;
  const n = Math.max(0, num(successes));
  b.used = {...(b.used ?? {}), [kind]: true};
  b.jobRound = b.round;
  let text = '';
  if (kind === 'repair') {
    if (n >= 1) b.patched = num(b.patched) + 1;
    text = n >= 1 ? L('one hit is ignored until the battle ends.', 'ein Treffer wird bis zum Ende des Gefechts ignoriert.') : L('the patch does not hold.', 'der Flicken hält nicht.');
  } else if (kind === 'motivate') {
    b.crew = num(b.crew) + n;
    text = L(`${n} sailor(s) will fight at level 2.`, `${n} Matrose(n) werden auf Stufe 2 kämpfen.`);
  } else if (kind === 'cannons') {
    if (n >= 1) b.cannons = true;
    text = n >= 1 ? L('the first broadside deals 1 more hit.', 'die erste Breitseite macht 1 Treffer mehr.') : L('the guns are no readier than before.', 'die Kanonen sind nicht besser vorbereitet als zuvor.');
  } else if (kind === 'lookout') {
    b.lookout = num(b.lookout) + n;
    text = L(`${n} lookout point(s).`, `${n} Ausguck-Punkt(e).`);
  } else if (kind === 'charts') {
    if (n >= 1) b.charts = true;
    text = n >= 1 ? L('a course is found: the condition can be switched once (window "Ship").', 'ein Kurs ist gefunden: die Kampfbedingung kann einmal gewechselt werden (Fenster „Schiff“).') : L('the charts give nothing away.', 'die Karten geben nichts her.');
  } else if (kind === 'hide') {
    b.hidden = n;
    b.hider = actor.uuid;
    text = L(`${n} hunter(s) lie in wait below deck (the one hiding does no other job).`, `${n} Jäger lauern unter Deck (wer sich versteckt, übernimmt keine andere Tätigkeit).`);
  }
  await saveBattle(b);
  await say(`${L('Sea battle – round', 'Seegefecht – Runde')} ${b.round}`, [`${actorLabel(actor)} – ${j.name()} (${displayName(j.skill)}): ${n} ${L('success(es)', 'Erfolg(e)')} – ${text}`]);
}

async function endRound(roll) {
  const b = foundry.utils.deepClone(battle());
  if (!b || b.boarding) return;
  const lines = [];
  b.prev = null;
  if (roll) {
    const d = await dice.elixirDice(1);
    const before = {condition: b.condition, env: b.env};
    if (d <= 2) {
      b.env = await envDie();
      lines.push(L(`Wind and current shift: environment ${signed(before.env)} → ${signed(b.env)}.`, `Wind und Strömung schlagen um: Umgebung ${signed(before.env)} → ${signed(b.env)}.`));
    } else if (d >= 5) {
      b.condition = b.condition === 'high' ? 'coast' : 'high';
      b.env = await envDie();
      lines.push(L(`The chase reaches ${b.condition === 'coast' ? 'a coast' : 'open water'}: ${condName(b.condition)}, environment ${signed(b.env)}.`, `Die Jagd erreicht ${b.condition === 'coast' ? 'eine Küste' : 'offenes Wasser'}: ${condName(b.condition)}, Umgebung ${signed(b.env)}.`));
    } else lines.push(L('Nothing changes.', 'Nichts ändert sich.'));
    if ((b.env !== before.env || b.condition !== before.condition) && num(b.lookout) > 0) {
      b.prev = before;
      lines.push(L(`The lookout saw it coming: a lookout point undoes the change (${b.lookout} left).`, `Der Ausguck hat es kommen sehen: ein Ausguck-Punkt macht die Änderung ungeschehen (noch ${b.lookout}).`));
    }
  }
  b.round = num(b.round) + 1;
  b.acted = {};
  lines.push(L(`Round ${b.round}: ${condName(b.condition)}, distance ${b.distance}, environment ${signed(b.env)}.`, `Runde ${b.round}: ${condName(b.condition)}, Distanz ${b.distance}, Umgebung ${signed(b.env)}.`));
  await saveBattle(b);
  await say(L('Sea battle – end of the round', 'Seegefecht – Ende der Runde'), lines);
}

/* -------------------------------------------- */
/*  GM side of the buttons                      */
/* -------------------------------------------- */

export async function handleSea(data, user) {
  if (!isActiveGM()) return;
  const b = battle();
  try {
    switch (data.op) {
      case 'ship':
        if (!user?.isGM) return;
        return saveShip(data.ship ?? {});
      case 'dock': {
        if (!user?.isGM) return;
        const s = ship();
        const cost = 25 * num(s.size) * num(s.hits);
        await saveShip({hits: 0, repair: 0, help: 0});
        return say(L('Dry dock', 'Trockendock'), [L(`${s.name || 'The ship'} is made whole: ${num(s.hits)} hit(s), ${cost} Gulden (25 × size × hits) – /pay.`, `${s.name || 'Das Schiff'} wird instand gesetzt: ${num(s.hits)} Treffer, ${cost} Gulden (25 × Größe × Treffer) – /pay.`)], 'fa-hammer');
      }
      case 'sail':
        if (!user?.isGM) return;
        return startVoyage(data.stages, data.to);
      case 'stage': {
        // a crew member at the helm, or a hunter without the skill
        if (!ship().voyage) return;
        const nav = navigator();
        if (nav ? !nav.testUserPermission(user, 'OWNER') && !user?.isGM : !user?.isGM) return;
        return resolveStage(nav ? await untrainedRoll(nav, 'Seefahrt', stageMod()) : await crewRoll(num(ship().pool) + stageMod()));
      }
      case 'abandon':
        if (!user?.isGM) return;
        return saveShip({voyage: null});
      case 'start':
        if (!user?.isGM) return;
        return startBattle(data);
      case 'end':
        if (!user?.isGM) return;
        await saveBattle({});
        return say(L('Sea battle', 'Seegefecht'), [L('The battle is over.', 'Das Gefecht ist vorbei.')]);
      case 'manoeuvre': {
        if (!b) return;
        const side = data.side === 'enemy' ? 'enemy' : 'own';
        if (side === 'enemy' ? !user?.isGM : !ownSide(user)) return;
        if (manoeuvreBlocked(b, side, data.kind)) return;
        let successes = null;
        let pool = null;
        if (MANOEUVRES[data.kind].test) {
          const mod = manoeuvreMod(b, side, data.kind);
          const nav = side === 'own' ? navigator() : null;
          if (!nav) pool = Math.max(0, num(side === 'own' ? ship().pool : b.enemy.pool) + mod);
          successes = nav ? await untrainedRoll(nav, 'Seefahrt', mod) : await crewRoll(pool);
        }
        return manoeuvre(side, data.kind, data.dir, successes, pool);
      }
      case 'endRound':
        if (!user?.isGM) return;
        return endRound(!!data.roll);
      case 'undo': {
        if (!b?.prev || num(b.lookout) < 1 || !ownSide(user)) return;
        await saveBattle({...b, condition: b.prev.condition, env: b.prev.env, lookout: num(b.lookout) - 1, prev: null});
        return say(L('Sea battle', 'Seegefecht'), [L(`A lookout point: the change is undone – ${condName(b.prev.condition)}, environment ${signed(b.prev.env)}.`, `Ein Ausguck-Punkt: die Änderung ist ungeschehen – ${condName(b.prev.condition)}, Umgebung ${signed(b.prev.env)}.`)]);
      }
      case 'charts': {
        if (!b?.charts || !ownSide(user)) return;
        const condition = b.condition === 'high' ? 'coast' : 'high';
        await saveBattle({...b, condition, charts: false});
        return say(L('Sea battle', 'Seegefecht'), [L(`The charted course pays off: ${condName(condition)}.`, `Der Kurs aus den Karten geht auf: ${condName(condition)}.`)]);
      }
      case 'port': {
        if (!user?.isGM) return;
        return arrive({key: data.key, name: data.name, size: data.size});
      }
      case 'leave':
        if (!user?.isGM) return;
        return saveShip({port: null});
      case 'cargoBuy':
        if (!ownSide(user)) return;
        return cargoBuy(data.n, data.good);
      case 'cargoSell':
        if (!ownSide(user)) return;
        return cargoSell(data.lot, data.n);
      case 'cargoSet': {
        // the GM's corrections: loot stowed as cargo, a prize, the direct distance
        if (!user?.isGM) return;
        const lots = cargo().map((l) => ({...l}));
        if (data.add) {
          if (cargoFree() < 1) return;
          // no origin: its distance is what the GM says, and it can be sold where it was stowed once that is 1 or more
          lots.push({id: foundry.utils.randomID(6), n: 1, dist: 0, good: 'mixed', from: ''});
        } else {
          const lot = lots.find((l) => l.id === data.lot);
          if (!lot) return;
          if (data.field === 'good') lot.good = GOODS[data.value] ? data.value : 'mixed';
          else if (data.field === 'dist') lot.dist = Math.max(0, num(lot.dist) + num(data.delta));
          else lot.n = Math.max(0, Math.min(num(lot.n) + num(data.delta), num(lot.n) + (num(data.delta) > 0 ? cargoFree() : 0)));
        }
        return saveShip({cargo: lots.filter((l) => num(l.n) > 0)});
      }
      case 'pp':
        if (!user?.isGM) return;
        return saveShip({pp: Math.max(0, num(ship().pp) + num(data.delta))});
      case 'set': {
        // the GM's corrections
        if (!b || !user?.isGM) return;
        const next = foundry.utils.deepClone(b);
        if (data.field === 'enemyHits') next.enemy.hits = Math.max(0, num(next.enemy.hits) + num(data.delta));
        else if (data.field === 'ownHits') return saveShip({hits: Math.max(0, num(ship().hits) + num(data.delta))});
        else if (['distance', 'env', 'fleeAt'].includes(data.field)) next[data.field] = data.field === 'env' ? clamp5(num(next.env) + num(data.delta)) : Math.max(0, num(next[data.field]) + num(data.delta));
        else if (data.field === 'condition') next.condition = next.condition === 'high' ? 'coast' : 'high';
        return saveBattle(next);
      }
      default:
    }
  } catch (e) {
    warn('sea action failed', e);
  }
}

/* -------------------------------------------- */
/*  The window                                  */
/* -------------------------------------------- */

/** The gazetteer as options, grouped by waters; from a named port each shows its distance. */
function portOptions(selected = '', from = '') {
  const groups = [...Object.keys(ZONES).map((z) => [ZONES[z], PORT_LIST.filter((pt) => pt.zone === z)]), ...Object.keys(RIVERS).map((r) => [RIVERS[r].name, PORT_LIST.filter((pt) => !pt.zone && pt.river === r)])];
  return groups.filter(([, list]) => list.length).map(([name, list]) => `<optgroup label="${esc(name[de() ? 1 : 0])}">${list.filter((pt) => pt.key !== from).sort((a, b) => pname(a).localeCompare(pname(b))).map((pt) =>
    `<option value="${pt.key}"${pt.key === selected ? ' selected' : ''}>${esc(pname(pt))} (${signed(pt.size)})${PORTS[from] ? ` · ${stagesBetween(PORTS[from], pt)}` : ''}</option>`).join('')}</optgroup>`).join('');
}

let Window = null;
function windowClass() {
  if (Window) return Window;
  const {ApplicationV2} = foundry.applications.api;
  Window = class SeaWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: 'hxa-sea', classes: ['hxa-sea'], tag: 'section',
      window: {icon: 'fa-solid fa-ship', resizable: true},
      position: {width: 560, height: 680}
    };

    get title() {
      return L('Ship', 'Schiff');
    }

    async _renderHTML() {
      const s = ship();
      const b = battle();
      const gm = game.user.isGM;
      const mine = ownSide(game.user);
      const nav = navigator();
      const root = document.createElement('div');
      root.className = 'hxa-sea-body hxa-notranslate';
      const html = [];
      const btn = (attrs, label, why = '') => `<button type="button" ${attrs}${why ? ` disabled data-tooltip="${esc(why)}"` : ''}>${label}</button>`;

      // --- the ship
      html.push(`<h3>${esc(s.name || L('The ship', 'Das Schiff'))}</h3>`);
      if (gm) {
        const hunters = party().length ? party() : game.actors.filter((a) => isHunter(a) && a.hasPlayerOwner);
        html.push(`<div class="hxa-sea-form" data-form="ship">
          <label>${L('Name', 'Name')} <input type="text" name="name" value="${esc(s.name)}"></label>
          <label>${L('Type', 'Typ')} <select name="type"><option value="">—</option>${Object.keys(SHIP_TYPES).map((k) => `<option value="${esc(k)}">${esc(k)} (${SHIP_TYPES[k][0]})</option>`).join('')}</select></label>
          <label>${L('Size', 'Größe')} <input type="number" name="size" min="0" max="11" value="${num(s.size)}"></label>
          <label>${L('Agility', 'Wendigkeit')} <input type="number" name="agility" min="-5" max="5" value="${blank(s.agility) ? '' : num(s.agility)}" placeholder="${agilityOf(s)}"></label>
          <label>${L('Speed', 'Schnelligkeit')} <input type="number" name="speed" min="-5" max="5" value="${blank(s.speed) ? '' : num(s.speed)}" placeholder="${speedOf(s)}"></label>
          <label>${L('Hits', 'Treffer')} <input type="number" name="hits" min="0" max="30" value="${num(s.hits)}"></label>
          <label>${L('Navigator', 'Navigator')} <select name="navigator"><option value="">${L('crew member', 'Crewmitglied')}</option>${hunters.map((h) => `<option value="${esc(h.uuid)}"${h.uuid === s.navigator ? ' selected' : ''}>${esc(h.name)} (${rating(h, 'Seefahrt')})</option>`).join('')}</select></label>
          <label>${L('Crew dice', 'Crew-Würfel')} <input type="number" name="pool" min="1" max="12" value="${num(s.pool)}"></label>
          ${btn('data-sea="saveShip"', L('Save', 'Speichern'))}
          ${num(s.hits) > 0 ? btn('data-sea="dock"', `${L('Dry dock', 'Trockendock')} (${25 * num(s.size) * num(s.hits)} G)`) : ''}</div>`);
      }
      if (hasShip()) {
        const st = stateOf(s.hits, s.size);
        html.push(`<div class="hxa-sea-line">${L('Size', 'Größe')} <strong>${num(s.size)}</strong> · ${L('agility', 'Wendigkeit')} <strong>${signed(agilityOf(s))}</strong> · ${L('speed', 'Schnelligkeit')} <strong>${signed(speedOf(s))}</strong> · ${L('hits', 'Treffer')} <strong class="${st !== 'ok' ? 'hxa-sea-bad' : ''}">${num(s.hits)}/${num(s.size)}</strong> (${stateText(st)})</div>
          <div class="hxa-sea-line hxa-dim">${L('At the helm', 'Am Ruder')}: ${nav ? `${esc(nav.name)} (${esc(displayName('Seefahrt'))} ${rating(nav, 'Seefahrt')})` : `${L('a crew member', 'ein Crewmitglied')} (${num(s.pool)} ${L('dice', 'Würfel')})`} · ${L('upkeep', 'Unterhalt')} ${100 * num(s.size)} G ${L('every 15 stages', 'alle 15 Etappen')} (${num(s.sailed)}/15)</div>`);
      } else html.push(`<p class="hxa-dim">${L('No ship yet. The GM enters a size (1–11) or picks a type.', 'Noch kein Schiff. Die SL trägt eine Größe (1–11) ein oder wählt einen Typ.')}</p>`);

      // --- the port and the hold
      const p = s.port;
      const lots = cargo(s);
      if (!s.voyage && !b) {
        const sizes = SIZES.map(([v, name]) => `<option value="${v}"${p ? (num(p.size) === v ? ' selected' : '') : (v === 0 ? ' selected' : '')}>${esc(name())} (${signed(v)})</option>`).join('');
        const ppAdj = gm ? ` <a data-sea="pp" data-delta="-1">−</a><a data-sea="pp" data-delta="1">+</a>` : '';
        if (p || gm || num(s.pp)) html.push(`<h3>${L('Port', 'Hafen')}</h3>`);
        if (p) {
          const named = PORTS[p.key];
          html.push(`<div class="hxa-sea-line">${L('In port', 'Im Hafen')}: <strong>${esc(portTitle(p))}</strong> – ${esc(portName(p.size))} (${L('asking around', 'Umhören')} ${signed(p.size)}) · ${L('passage points', 'Passagepunkte')} <strong>${num(s.pp)}</strong>${ppAdj}</div>
            ${named ? `<div class="hxa-sea-line">${L('Cheap here', 'Hier günstig')}${pct(0.8)}: ${esc(glist(named.exports))}<br>${L('In demand', 'Gefragt')}${pct(1.2)}: ${esc(glist(named.imports))}</div>` : ''}
            <div class="hxa-sea-line hxa-dim">${L('Finding a passage, cargo or buyers takes a downtime action each (downtime window).', 'Eine Passage, Fracht oder Abnehmer zu finden kostet je eine Freizeitaktion (Freizeitfenster).')}</div>`);
        }
        else if (num(s.pp) || gm) html.push(`<div class="hxa-sea-line hxa-dim">${L('Not in a port', 'In keinem Hafen')} · ${L('passage points', 'Passagepunkte')} ${num(s.pp)}${ppAdj}</div>`);
        if (gm) html.push(`<div class="hxa-sea-form" data-form="port"><label>${L('Port', 'Hafen')} <select name="key"><option value="">${L('– another port –', '– anderer Hafen –')}</option>${portOptions(p?.key)}</select></label>
          <label>${L('or', 'oder')} <input type="text" name="name" placeholder="${L('name', 'Name')}" value="${esc(p && !PORTS[p.key] ? p.name ?? '' : '')}"> <select name="size">${sizes}</select></label>
          ${btn('data-sea="port"', p ? L('A new stay', 'Neuer Aufenthalt') : L('Make port', 'Einlaufen'))}${p ? btn('data-sea="leave"', L('Leave port', 'Auslaufen')) : ''}</div>`);
      }
      if (hasShip() && (lots.length || p || gm)) {
        const traders = party().filter((h) => h.isOwner && rating(h, 'Redekunst') >= 1);
        const haggle = (what, done) => btn(`data-sea="haggle" data-what="${esc(what)}"`, `${L('Haggle', 'Feilschen')} (${esc(displayName('Redekunst'))})`,
          done ? L('already haggled over', 'darum wurde schon gefeilscht') : !traders.length ? L('none of your hunters has Redekunst', 'keiner deiner Jäger hat Redekunst') : '');
        html.push(`<h3>${L('Hold', 'Laderaum')}: ${cargoCount(s)}/${num(s.size)} ${L('ship loads', 'Schiffsladungen')}</h3>`);
        if (!lots.length) html.push(`<p class="hxa-dim">${L('Empty. A ship load is goods worth about 1000 Gulden (or ten loot packages).', 'Leer. Eine Schiffsladung sind Waren im Wert von etwa 1000 Gulden (oder zehn Beutegut-Pakete).')}</p>`);
        for (const l of lots) {
          const adj = (field) => (gm ? ` <a data-sea="cargoSet" data-lot="${esc(l.id)}" data-field="${field}" data-delta="-1">−</a><a data-sea="cargoSet" data-lot="${esc(l.id)}" data-field="${field}" data-delta="1">+</a>` : '');
          const what = gm ? `<select data-sea-good="${esc(l.id)}">${Object.keys(GOODS).map((g) => `<option value="${g}"${g === goodOf(l) ? ' selected' : ''}>${esc(gname(g))}</option>`).join('')}</select>` : `<strong>${esc(gname(goodOf(l)))}</strong>`;
          html.push(`<div class="hxa-sea-line"><strong>${num(l.n)}</strong>${adj('n')} × ${what}${PORTS[l.from] ? ` ${L('from', 'aus')} ${esc(pname(PORTS[l.from]))}` : ''} · ${L('carried', 'gebracht über')} <strong>${distOf(l)}</strong> ${L('stage(s)', 'Etappe(n)')}${fixedDist(l) ? ` <span class="hxa-dim">(${L('direct', 'direkt')})</span>` : adj('dist')}${p ? esc(pct(sellFactor(here(), goodOf(l)))) : ''}</div>`);
          const sale = p?.sales?.[l.id];
          if (sale) {
            const n = Math.min(num(sale.buyers), num(l.n));
            html.push(n > 0 ? `<div class="hxa-sea-form" data-form="sell-${esc(l.id)}"><label>${L('Buyers for', 'Abnehmer für')} ${n} ${L('at', 'zu')} <strong>${sellPrice(sale, l)}</strong> G${num(sale.pct) ? ` (${L('haggled', 'gefeilscht')} +${num(sale.pct)} %)` : ''}: <input type="number" name="n" min="1" max="${n}" value="${n}"></label>
              ${btn(`data-sea="cargoSell" data-lot="${esc(l.id)}"`, L('Sell', 'Verkaufen'), mine ? '' : L('not your ship', 'nicht euer Schiff'))}${haggle(l.id, sale.haggled)}</div>`
              : `<div class="hxa-sea-line hxa-dim">${L('No (more) buyers for this lot here.', 'Hier keine Abnehmer (mehr) für diesen Posten.')}</div>`);
          }
        }
        if (p && num(p.offer) > 0) {
          const n = Math.min(num(p.offer), cargoFree(s));
          html.push(`<div class="hxa-sea-form" data-form="buy"><label>${L('On offer', 'Im Angebot')}: ${num(p.offer)} ${L('ship load(s)', 'Schiffsladung(en)')}${num(p.buyPct) ? ` (${L('haggled', 'gefeilscht')} −${num(p.buyPct)} %)` : ''} <select name="good">${goodsFor(here()).map((g) => `<option value="${g}">${esc(gname(g))} – ${buyPrice(p, g)} G</option>`).join('')}</select> × <input type="number" name="n" min="1" max="${Math.max(1, n)}" value="${Math.max(1, n)}"></label>
            ${btn('data-sea="cargoBuy"', L('Buy', 'Kaufen'), !mine ? L('not your ship', 'nicht euer Schiff') : n < 1 ? L('the hold is full', 'der Laderaum ist voll') : '')}${haggle('buy', p.buyHaggled)}</div>`);
        } else if (p?.bought) html.push(`<div class="hxa-sea-line hxa-dim">${L('Cargo was sought during this stay; nothing (more) on offer.', 'Bei diesem Aufenthalt wurde Fracht gesucht; nichts (mehr) im Angebot.')}</div>`);
        if (traders.length > 1) html.push(`<label class="hxa-sea-line">${L('Who haggles', 'Wer feilscht')}: <select data-trader>${traders.map((h) => `<option value="${esc(h.uuid)}">${esc(h.name)} (${rating(h, 'Redekunst')})</option>`).join('')}</select></label>`);
        if (gm && cargoFree(s) > 0) html.push(`<div class="hxa-sea-buttons">${btn('data-sea="cargoSet" data-add="1"', L('Stow a ship load (loot, a prize)', 'Eine Schiffsladung verstauen (Beute, Prise)'))}</div>`);
      }

      // --- a journey
      if (s.voyage) {
        const v = s.voyage;
        const can = nav ? nav.isOwner : gm;
        html.push(`<h3>${L('Under sail', 'Unter Segeln')}${PORTS[v.to] ? ` – ${L('bound for', 'Kurs auf')} ${esc(pname(PORTS[v.to]))}` : ''}</h3><div class="hxa-sea-line">${L('Stage', 'Etappe')} <strong>${v.at + 1}/${v.stages}</strong> – ${esc(v.names?.[v.at] ?? '')}, ${L('test', 'Probe')} ${signed(stageMod(s))} · ${v.ok} ${L('succeeded', 'gelungen')}</div>
          <div class="hxa-sea-buttons">${btn('data-sea="stage"', `${L('Navigator\'s test', 'Probe des Navigators')} (${esc(displayName('Seefahrt'))})`, can ? '' : L('the navigator\'s player rolls', 'der Spieler des Navigators würfelt'))}${gm ? btn('data-sea="abandon"', L('Break off', 'Abbrechen')) : ''}</div>`);
      } else if (hasShip() && gm && !b) {
        html.push(`<div class="hxa-sea-form" data-form="sail"><label>${L('Journey to', 'Reise nach')} <select name="to"><option value="">${L('– no named port –', '– kein benannter Hafen –')}</option>${portOptions('', here()?.key)}</select></label>
          <label>${L('over', 'über')} <input type="number" name="stages" min="1" max="9" value="3"> ${L('stage(s)', 'Etappe(n)')}</label>${btn('data-sea="sail"', L('Set sail', 'Auslaufen'))}</div>`);
      }

      // --- a battle
      if (b) {
        const turn = turnOf(b);
        const e = b.enemy;
        const est = stateOf(e.hits, e.size);
        const adj = (field) => (gm ? ` <a data-sea="set" data-field="${field}" data-delta="-1">−</a><a data-sea="set" data-field="${field}" data-delta="1">+</a>` : '');
        html.push(`<h3>${L('Sea battle – round', 'Seegefecht – Runde')} ${b.round}</h3>
          <div class="hxa-sea-line"><strong>${esc(condName(b.condition))}</strong>${gm ? ` <a data-sea="set" data-field="condition" data-delta="1"><i class="fas fa-right-left"></i></a>` : ''} · ${L('distance', 'Distanz')} <strong>${num(b.distance)}</strong>${adj('distance')} · ${L('environment', 'Umgebung')} <strong>${signed(b.env)}</strong>${adj('env')} · ${L('flight beyond', 'Flucht jenseits von')} ${num(b.fleeAt)}${adj('fleeAt')}</div>
          <div class="hxa-sea-line">${esc(e.name)}: ${L('size', 'Größe')} ${num(e.size)}, ${L('agility', 'Wendigkeit')} ${signed(agilityOf(e))}, ${L('speed', 'Schnelligkeit')} ${signed(speedOf(e))}, ${L('navigator', 'Navigator')} ${num(e.pool)} · ${L('hits', 'Treffer')} <strong class="${est !== 'ok' ? 'hxa-sea-bad' : ''}">${num(e.hits)}/${num(e.size)}</strong>${adj('enemyHits')} (${stateText(est)})</div>
          <div class="hxa-sea-line hxa-dim">${L('Yours', 'Euer Schiff')}: ${L('hits', 'Treffer')} ${num(s.hits)}/${num(s.size)}${adj('ownHits')}${b.patched ? `, ${b.patched} ${L('patched', 'geflickt')}` : ''}${b.cannons && !b.fired ? ` · ${L('guns ready', 'Kanonen bereit')}` : ''}${b.crew ? ` · ${L('crew roused', 'Crew motiviert')} ${b.crew}` : ''}${b.lookout ? ` · ${L('lookout', 'Ausguck')} ${b.lookout}` : ''}${b.hidden ? ` · ${L('hidden', 'versteckt')} ${b.hidden}` : ''}</div>`);
        if (b.boarding) html.push(`<p><strong>${L('Boarded: the fight on deck decides.', 'Geentert: das Bordgefecht entscheidet.')}</strong> ${L('Start the fight as usual; the first hunter\'s action panel brings the crew in waves.', 'Den Kampf wie üblich beginnen; die Aktionsleiste des ersten Jägers holt die Mannschaft in Wellen.')}</p>`);
        else {
          const row = (side) => {
            const can = side === 'own' ? mine : gm;
            const out = [];
            for (const [kind, m] of Object.entries(MANOEUVRES)) {
              const why = !can ? L('not yours to steer', 'nicht euer Schiff') : manoeuvreBlocked(b, side, kind);
              const mod = m.test ? ` ${signed(manoeuvreMod(b, side, kind))}` : '';
              if (kind === 'board') out.push(btn(`data-sea="manoeuvre" data-side="${side}" data-kind="${kind}" data-dir="in"`, esc(m.name()), why));
              else {
                out.push(btn(`data-sea="manoeuvre" data-side="${side}" data-kind="${kind}" data-dir="in"`, `${esc(m.name())}${mod} <i class="fas fa-arrows-to-dot" data-tooltip="${L('closer', 'näher')}"></i>`, why));
                out.push(btn(`data-sea="manoeuvre" data-side="${side}" data-kind="${kind}" data-dir="out"`, `${esc(m.name())}${mod} <i class="fas fa-arrows-left-right" data-tooltip="${L('away', 'weg')}"></i>`, why));
              }
            }
            return `<div class="hxa-sea-side${turn === side ? ' hxa-sea-turn' : ''}"><div class="hxa-sea-line"><strong>${esc(sideName(b, side))}</strong>${turn === side ? ` – ${L('to move', 'am Zug')}` : b.acted?.[side] ? ` – ${L('done', 'fertig')}` : ''}</div><div class="hxa-sea-buttons">${out.join('')}</div></div>`;
          };
          html.push(row('own'), row('enemy'));
          if (turn === 'end' && gm) html.push(`<div class="hxa-sea-buttons">${btn('data-sea="endRound" data-roll="1"', L('End the round: roll for a change', 'Runde beenden: Änderung auswürfeln'))}${btn('data-sea="endRound"', L('End the round: no change', 'Runde beenden: keine Änderung'))}</div>`);
          if (b.prev && num(b.lookout) > 0 && mine) html.push(`<div class="hxa-sea-buttons">${btn('data-sea="undo"', L(`Lookout point: undo the change (${b.lookout})`, `Ausguck-Punkt: Änderung ungeschehen machen (${b.lookout})`))}</div>`);
          if (b.charts && mine) html.push(`<div class="hxa-sea-buttons">${btn('data-sea="charts"', L('The charts: switch high sea and coast', 'Die Karten: hohe See und Küstennähe wechseln'))}</div>`);
          // jobs aboard
          const me = party().filter((h) => h.isOwner);
          html.push(`<h3>${L('Jobs aboard', 'Tätigkeiten an Bord')}</h3><p class="hxa-dim">${L('One hunter a round, each job once a battle. Seafarers get +2.', 'Ein Jäger pro Runde, jede Tätigkeit einmal pro Gefecht. Seefahrer erhalten +2.')}</p>
            ${me.length > 1 ? `<label>${L('Who', 'Wer')}: <select data-who>${me.map((h) => `<option value="${esc(h.uuid)}">${esc(h.name)}</option>`).join('')}</select></label>` : `<input type="hidden" data-who value="${esc(me[0]?.uuid ?? '')}">`}
            <div class="hxa-sea-jobs">${Object.entries(JOBS).map(([kind, j]) => {
              const why = !me.length ? L('no hunter of yours aboard', 'kein eigener Jäger an Bord') : b.used?.[kind] ? L('done this battle', 'in diesem Gefecht schon geschehen') : num(b.jobRound) === num(b.round) ? L('a job was done this round', 'in dieser Runde wurde schon gearbeitet') : '';
              return `<div class="hxa-sea-job">${btn(`data-sea="job" data-kind="${kind}"`, `${esc(j.name())} (${esc(displayName(j.skill))} ${signed(j.mod(s))})`, why)}<span class="hxa-dim">${esc(j.hint())}</span></div>`;
            }).join('')}</div>`);
        }
        if (gm) html.push(`<div class="hxa-sea-buttons">${btn('data-sea="end"', L('End the battle', 'Gefecht beenden'))}</div>`);
      } else if (hasShip() && gm && !s.voyage) {
        html.push(`<h3>${L('Sea battle', 'Seegefecht')}</h3><div class="hxa-sea-form" data-form="battle">
          <label>${L('Enemy', 'Gegner')} <input type="text" name="name" placeholder="${L('Enemy ship', 'Feindliches Schiff')}"></label>
          <label>${L('Type', 'Typ')} <select name="type"><option value="">—</option>${Object.keys(SHIP_TYPES).map((k) => `<option value="${esc(k)}">${esc(k)} (${SHIP_TYPES[k][0]})</option>`).join('')}</select></label>
          <label>${L('or size', 'oder Größe')} <input type="number" name="size" min="0" max="11" value="" placeholder="—"></label>
          <label>${L('Navigator dice', 'Navigator-Würfel')} <input type="number" name="pool" min="1" max="14" value="6" data-tooltip="${L('2 never steered, 4 beginner, 6 coastal, 8 open sea, 10 exceptional, 12 legend; a leader: Wis', '2 nie gesteuert, 4 Anfänger, 6 Küste, 8 offene See, 10 außergewöhnlich, 12 Legende; Anführer: Wis')}"></label>
          <label>${L('Condition', 'Bedingung')} <select name="condition"><option value="high">${condName('high')}</option><option value="coast">${condName('coast')}</option></select></label>
          <label>${L('Distance', 'Distanz')} <input type="number" name="distance" min="0" max="7" value="" placeholder="${L('die', 'Würfel')}"></label>
          <label>${L('Environment', 'Umgebung')} <input type="number" name="env" min="-3" max="3" value="" placeholder="${L('die', 'Würfel')}"></label>
          <label>${L('Flight beyond', 'Flucht jenseits von')} <input type="number" name="fleeAt" min="1" max="7" value="7" data-tooltip="${L('3 fog or broken coast, 5 storm or hilly coast, 7 clear; −1 at night', '3 Nebel oder zerklüftete Küste, 5 Sturm oder hügelige Küste, 7 klare Sicht; −1 bei Nacht')}"></label>
          ${btn('data-sea="start"', L('Begin the battle', 'Gefecht beginnen'))}</div>`);
      }
      root.innerHTML = html.join('');
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      const form = (name) => Object.fromEntries([...result.querySelectorAll(`[data-form="${name}"] [name]`)].map((el) => [el.name, el.value]));
      result.querySelectorAll('[data-sea]').forEach((el) => el.addEventListener('click', (event) => {
        event.preventDefault();
        const d = el.dataset;
        switch (d.sea) {
          case 'saveShip': {
            const f = form('ship');
            const type = SHIP_TYPES[f.type];
            const data = {name: f.name.trim(), size: Math.max(0, Math.min(11, num(f.size))), agility: f.agility === '' ? null : num(f.agility), speed: f.speed === '' ? null : num(f.speed), hits: Math.max(0, num(f.hits)), navigator: f.navigator, pool: Math.max(1, num(f.pool) || 6)};
            if (type) Object.assign(data, {size: type[0], agility: type[1], speed: type[2]});
            return request('sea', {op: 'ship', ship: data});
          }
          case 'dock': return request('sea', {op: 'dock'});
          case 'sail': return request('sea', {op: 'sail', stages: num(form('sail').stages), to: form('sail').to});
          case 'abandon': return request('sea', {op: 'abandon'});
          case 'stage': return this.#stage();
          case 'start': return request('sea', {op: 'start', ...form('battle')});
          case 'end': return request('sea', {op: 'end'});
          case 'endRound': return request('sea', {op: 'endRound', roll: !!d.roll});
          case 'undo': return request('sea', {op: 'undo'});
          case 'charts': return request('sea', {op: 'charts'});
          case 'set': return request('sea', {op: 'set', field: d.field, delta: num(d.delta)});
          case 'port': return request('sea', {op: 'port', key: form('port').key, name: form('port').name, size: num(form('port').size)});
          case 'leave': return request('sea', {op: 'leave'});
          case 'pp': return request('sea', {op: 'pp', delta: num(d.delta)});
          case 'cargoSet': return request('sea', d.add ? {op: 'cargoSet', add: true} : {op: 'cargoSet', lot: d.lot, field: d.field, delta: num(d.delta)});
          case 'cargoBuy': return request('sea', {op: 'cargoBuy', n: num(form('buy').n) || 1, good: form('buy').good});
          case 'cargoSell': return request('sea', {op: 'cargoSell', lot: d.lot, n: num(form(`sell-${d.lot}`).n) || 1});
          case 'haggle': return this.#haggle(d.what, result.querySelector('[data-trader]')?.value);
          case 'manoeuvre': return this.#manoeuvre(d.side, d.kind, d.dir);
          case 'job': return this.#job(d.kind, result.querySelector('[data-who]')?.value);
          default: return null;
        }
      }));
      // the GM says what a lot is; a named destination suggests the stages
      result.querySelectorAll('[data-sea-good]').forEach((el) => el.addEventListener('change', () => request('sea', {op: 'cargoSet', lot: el.dataset.seaGood, field: 'good', value: el.value})));
      const to = result.querySelector('[data-form="sail"] [name="to"]');
      to?.addEventListener('change', () => {
        const n = stagesBetween(here(), PORTS[to.value]);
        if (n) result.querySelector('[data-form="sail"] [name="stages"]').value = n;
      });
    }

    /** A test the navigating hunter rolls: the choice goes on the hunter, the roll comes back through the action. */
    async #roll(actor, choice, skill) {
      if (rating(actor, skill) < 1) return false;
      await addEffect(actor, CHOICE, choice);
      await new Promise((r) => setTimeout(r, 250));
      await useAction(actor, {power: CHOICE, id: 'roll', roll: skill});
      return true;
    }

    async #stage() {
      const nav = navigator();
      if (nav?.isOwner && await this.#roll(nav, {kind: 'stage'}, 'Seefahrt')) return;
      request('sea', {op: 'stage'});
    }

    async #manoeuvre(side, kind, dir) {
      const nav = side === 'own' ? navigator() : null;
      if (nav && MANOEUVRES[kind].test) {
        if (!nav.isOwner) return ui.notifications.warn(L('The navigator\'s player rolls this.', 'Das würfelt der Spieler des Navigators.'));
        if (await this.#roll(nav, {kind: 'manoeuvre', what: kind, dir}, 'Seefahrt')) return;
      }
      request('sea', {op: 'manoeuvre', side, kind, dir});
    }

    /** One Redekunst test for the whole lot, against the merchant of the market setting. */
    async #haggle(what, uuid) {
      const traders = party().filter((h) => h.isOwner && rating(h, 'Redekunst') >= 1);
      const actor = traders.find((h) => h.uuid === uuid) ?? traders[0];
      if (!actor) return;
      const set = num(game.settings.get(MODULE_ID, 'marketMalus'));
      await this.#roll(actor, {kind: 'haggle', what, malus: set >= 0 ? set : Math.ceil(Math.random() * 6)}, 'Redekunst');
    }

    async #job(kind, uuid) {
      const actor = party().find((h) => h.uuid === uuid && h.isOwner);
      if (!actor) return;
      if (rating(actor, JOBS[kind].skill) < 1) return ui.notifications.warn(L(`${actor.name} has no rating in ${displayName(JOBS[kind].skill)}.`, `${actor.name} hat keinen Wert in ${displayName(JOBS[kind].skill)}.`));
      await this.#roll(actor, {kind: 'job', what: kind}, JOBS[kind].skill);
    }
  };
  return Window;
}

export function openSea() {
  const Cls = windowClass();
  const app = foundry.applications.instances.get('hxa-sea') ?? new Cls();
  app.render(true);
  return app;
}
const refresh = () => {
  const app = foundry.applications.instances.get('hxa-sea');
  if (app?.rendered) app.render();
  // the downtime windows show what the port offers
  for (const w of foundry.applications.instances.values()) if (String(w.id).startsWith('hxa-downtime-') && w.rendered) w.render();
};

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerSeaSettings() {
  game.settings.register(MODULE_ID, 'ship', {scope: 'world', config: false, type: Object, default: {}, onChange: refresh});
  game.settings.register(MODULE_ID, 'seaBattle', {scope: 'world', config: false, type: Object, default: {}, onChange: refresh});
}

export function registerSea(api) {
  const choiceOf = (actor) => effectsOf(actor).find((e) => e.name === CHOICE) ?? null;
  const modOf = (actor, c) => {
    const b = battle();
    if (c.kind === 'stage') return stageMod();
    if (c.kind === 'manoeuvre') return b ? manoeuvreMod(b, 'own', c.what) : 0;
    if (c.kind === 'job') return clamp5(JOBS[c.what].mod(ship()) + (seafarer(actor) ? 2 : 0));
    if (c.kind === 'haggle') return -Math.min(5, num(c.malus));
    return 0;
  };
  const labelOf = (c) => (c.kind === 'stage' ? L('a stage under sail', 'eine Etappe unter Segeln') : c.kind === 'haggle' ? L('haggling over cargo', 'Feilschen um Fracht') : c.kind === 'manoeuvre' ? MANOEUVRES[c.what].name() : JOBS[c.what].name());

  // the pending test of the navigator or of a hunter with a job aboard
  api.registerPower(CHOICE, {
    actions: ({actor}) => {
      const c = choiceOf(actor);
      if (!c) return null;
      const skill = c.kind === 'job' ? JOBS[c.what].skill : c.kind === 'haggle' ? 'Redekunst' : 'Seefahrt';
      const mod = modOf(actor, c);
      return {id: 'roll', label: labelOf(c), cost: {}, roll: skill, ...(mod ? {mod} : {})};
    },
    async act({id, actor, successes}) {
      const c = choiceOf(actor);
      if (id !== 'roll' || !c) return 'silent';
      await removeEffect(actor, CHOICE);
      if (c.kind === 'stage') await resolveStage(successes);
      else if (c.kind === 'manoeuvre') await manoeuvre('own', c.what, c.dir, successes);
      else if (c.kind === 'job') await job(actor, c.what, successes);
      else if (c.kind === 'haggle') await haggled(actor, c.what, successes);
      // the outcome has its own card
      return 'silent';
    }
  });

  // the fight on deck: the crew comes in waves of five
  const boarding = () => battle()?.boarding ?? null;
  const lead = () => api.combatants().hunters.map((x) => x.actor ?? x)[0] ?? null;
  api.registerVirtualPowers((actor) => (boarding() && game.combat && isHunter(actor) && lead()?.uuid === actor.uuid ? ['§Bordgefecht'] : []));
  api.registerPower('§Bordgefecht', {
    actions: () => {
      const bo = boarding();
      if (!bo) return null;
      return [
        ...(num(bo.own) > 0 ? [{id: 'wave', label: L(`the crew joins: a wave of ${Math.min(5, num(bo.own))} (${bo.own} levels left)`, `die Mannschaft greift ein: eine Welle von ${Math.min(5, num(bo.own))} (noch ${bo.own} Stufen)`), cost: {}}] : []),
        ...(num(bo.enemy) > 0 ? [{id: 'foes', label: L(`an enemy wave arrives (${bo.enemy} levels left)`, `eine gegnerische Welle trifft ein (noch ${bo.enemy} Stufen)`), cost: {}}] : [])
      ];
    },
    async act({id, actor, notes}) {
      const b = foundry.utils.deepClone(battle());
      const bo = b?.boarding;
      if (!bo) return;
      if (id === 'wave' && num(bo.own) > 0) {
        // up to five sailors; the roused ones fight at level 2
        let levels = num(bo.own);
        let roused = 0;
        let plain = 0;
        for (let i = 0; i < 5 && levels > 0; i++) {
          if (num(bo.crew) - roused > 0 && levels >= 2) {
            roused += 1;
            levels -= 2;
          } else {
            plain += 1;
            levels -= 1;
          }
        }
        const F = api.gear?.friends;
        if (F && plain) await F.add(actor, {source: 'Schiffsmannschaft', name: 'Schiffsmannschaft', level: 1, count: plain, until: 'fight'});
        if (F && roused) await F.add(actor, {source: 'Motivierte Schiffsmannschaft', name: 'Motivierte Schiffsmannschaft', level: 2, count: roused, until: 'fight'});
        bo.crew = num(bo.crew) - roused;
        bo.own = levels;
        notes.push(L(`${plain + roused} sailor(s) join ${actorLabel(actor)} as mob friends${roused ? ` (${roused} at level 2)` : ''}; ${levels} level(s) of crew are still fighting elsewhere.`,
          `${plain + roused} Matrose(n) stoßen als Bandenfreunde zu ${actorLabel(actor)}${roused ? ` (${roused} auf Stufe 2)` : ''}; ${levels} Stufe(n) Mannschaft kämpfen noch anderswo.`));
      } else if (id === 'foes' && num(bo.enemy) > 0) {
        const before = num(bo.enemy);
        bo.enemy = Math.max(0, before - 5);
        notes.push(L(`Up to five more of the enemy crew reach the fight – place them (levels counted as 1 each: ${bo.enemy} left; correct by hand for tougher men).`,
          `Bis zu fünf weitere Gegner erreichen den Kampf – bitte aufstellen (als je Stufe 1 gezählt: noch ${bo.enemy}; bei härteren Kerlen von Hand anpassen).`));
      }
      await saveBattle(b);
    },
    // those who hid below deck start at +10 Ini
    async combatStart({actor, combat, notes}) {
      const b = foundry.utils.deepClone(battle());
      const bo = b?.boarding;
      if (!bo || num(bo.hidden) < 1) return;
      const all = api.combatants().hunters.map((x) => x.actor ?? x);
      const order = [...all.filter((h) => h.uuid === bo.hider), ...all.filter((h) => h.uuid !== bo.hider)].slice(0, num(bo.hidden));
      setTimeout(async () => {
        for (const h of order) {
          const c = combat.combatants.find((x) => x.actor?.uuid === h.uuid);
          if (!c) continue;
          await addEffect(h, '§Ini verändert', {base: Number(c.initiative)});
          await combat.setInitiative(c.id, Number(c.initiative) + 10);
        }
      }, 1500);
      notes.push(L(`Out of hiding: ${order.map((h) => h.name).join(', ')} at +10 Ini this round.`, `Aus dem Versteck: ${order.map((h) => h.name).join(', ')} mit +10 Ini in dieser Runde.`));
      bo.hidden = 0;
      await saveBattle(b);
    }
  });

  Hooks.on('chatMessage', function onSeaChat(log, text) {
    const m = String(text ?? '').trim().match(/^\/(ship|schiff|seabattle|seegefecht|sail|segeln|passage)(?:\s+(.*))?$/i);
    if (!m) return true;
    const cmd = m[1].toLowerCase();
    if (['ship', 'schiff', 'seabattle', 'seegefecht'].includes(cmd)) openSea();
    else if (!game.user.isGM) ui.notifications.warn(game.i18n.localize('HXA.money.gmOnly'));
    else if (['sail', 'segeln'].includes(cmd)) {
      if (!hasShip()) ui.notifications.warn(L('Set up the ship first (/ship).', 'Zuerst das Schiff anlegen (/ship).'));
      else {
        // "/sail 3", "/sail Venedig" (from a named port) or "/sail 3 Venedig"
        const words = String(m[2] ?? '').trim().split(/\s+/).filter(Boolean);
        const said = num(words.find((w) => /^\d+$/.test(w)));
        const dest = findPort(words.filter((w) => !/^\d+$/.test(w)).join(' '));
        if (!said && !(dest && here())) ui.notifications.warn(L('Say how many stages: /sail N [port] – a port alone is enough when the ship lies in a named port.', 'Bitte die Etappen angeben: /sail N [Hafen] – der Hafen allein genügt, wenn das Schiff in einem benannten Hafen liegt.'));
        else request('sea', {op: 'sail', stages: said, to: dest?.key ?? ''});
      }
    } else passage(m[2] ?? '').catch((e) => warn('/passage failed', e));
    return false;
  });

  api.sea = {ship, battle, hasShip, types: SHIP_TYPES, agilityOf, speedOf, manoeuvreMod, turnOf, open: openSea, needsSeaRepair, shipRepair, shipHelp, port, cargo, portBlocked, portRows,
    ports: PORTS, goods: GOODS, stagesBetween, findPort};
}
