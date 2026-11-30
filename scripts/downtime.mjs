/**
 * Downtime actions (Freizeitaktionen, Fza) and travel, in the manner of WFRP4e's endeavours and /travel.
 *
 * Rules (Buch der Regeln 1 and 2, Ausbauregeln / Sonstige Regeln): the GM hands out downtime actions – one a day, two
 * on a day off, one per travel stage, five in a rest phase, eight in a long phase (double upkeep). They are spent at
 * once and never saved. Uses: earning money (a skill test, 5 Gulden per success, 1–10 by the size of the place), mass
 * questioning (Praktisches Wissen, one piece of information per success), recovery (all EH and MH boxes; a whole day
 * off spent on it: everything), the market, producing with a power. Travel: 1–5 stages (an elixir die, or 3 on
 * average), upkeep every 3 stages (4 when all have pack animals, 5 when all ride), fully healed on arrival; a rest or
 * long phase also ends fully healed. The Fibel's appendix adds scouting, indulging a vice, hunting, tending horses,
 * practice and caring for weapons; its factions claim one action each when three or more come at once.
 *
 * EH and MH boxes: the system counts the used ones (`system.resources.eh`, 2 boxes; `mh`, 4 boxes).
 *
 * With hexxen-fibel's hunter file the window also offers the recovery from war scars, corruption and disorders
 * (`afflictions.mjs` does the work) and keeps to the optional rules that limit downtime.
 *
 * Chat commands: /downtime [day|dayoff|rest|long|N] (GM; a player opens their window), /travel <N|die|avg> [pack|riding].
 */
import {MODULE_ID, t, esc, warn} from './const.mjs';
import {isHunter, actorLabel, hunterCount} from './actor-io.mjs';
import {useAction, openActionPanel} from './actions.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {party, assets, addAssets, openMarket, upkeepCard} from './money.mjs';
import {request} from './chat.mjs';
import * as toll from './afflictions.mjs';
import {travelMode} from './pack.mjs';
import {needsSeaRepair, shipRepair, shipHelp, PORT_USES, portBlocked, portRows, portSpend, downtimeSeaMod} from './sea.mjs';
import {craftRows, craftLots, craftSkill, craftLabel, crafted, craftRecipients} from './crafting.mjs';
import * as factions from './factions.mjs';
import * as quarters from './quarters.mjs';
import * as companions from './companions.mjs';
import {craftNeedsLab} from './crafting.mjs';

const num = (v) => Math.trunc(Number(v) || 0);
const FZA = '§Freizeit';
const CHOICE = '§Freizeitwahl';
const flagOf = (message) => message?.flags?.[MODULE_ID]?.downtime ?? null;
const fibel = () => !!game.modules.get('hexxen-fibel')?.active;

/* -------------------------------------------- */
/*  EH and MH boxes                             */
/* -------------------------------------------- */

export const BOXES = {eh: 2, mh: 4};
/** hexxen-fibel may add boxes (an EH box for a depression, with its optional rules). */
export function boxMax(actor, key) {
  let extra = 0;
  try {
    if (game.modules.get('hexxen-fibel')?.active) extra = num(game.modules.get('hexxen-fibel').api?.boniOf?.(actor)?.[key]);
  } catch (e) {
    extra = 0;
  }
  return BOXES[key] + Math.max(0, extra);
}
export const boxesUsed = (actor, key) => num(actor?.system?.resources?.[key]);
export const boxesFree = (actor, key) => Math.max(0, boxMax(actor, key) - boxesUsed(actor, key));

export async function crossBox(actor, key, n = 1) {
  const value = Math.min(boxMax(actor, key), boxesUsed(actor, key) + num(n));
  await actor.update({[`system.resources.${key}`]: value});
  return value;
}

export async function restoreBox(actor, key, n = 1) {
  const value = Math.max(0, boxesUsed(actor, key) - num(n));
  await actor.update({[`system.resources.${key}`]: value});
  return value;
}

/** Fully healed: all LP and every EH and MH box. */
export async function fullHeal(actor) {
  const max = num(actor?.system?.health?.max);
  await actor.update({...(max ? {'system.health.value': max} : {}), 'system.resources.eh': 0, 'system.resources.mh': 0});
}

/* -------------------------------------------- */
/*  The hunter's downtime                       */
/* -------------------------------------------- */

const state = (actor) => effectsOf(actor).find((e) => e.name === FZA) ?? null;
export const fzaLeft = (actor) => num(state(actor)?.value);
const choiceOf = (actor) => effectsOf(actor).find((e) => e.name === CHOICE) ?? null;
const skill = (actor, name) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === name)?.system?.value);
const inFight = (actor) => !!game.combat?.started && game.combat.combatants.some((c) => c.actor?.uuid === actor?.uuid || c.actorId === actor?.id);
const elixirDie = () => {
  const api = game.modules.get(MODULE_ID)?.api;
  return api.elixirDice(1);
};

/** A faction of hexxen-fibel's rules: {id, name, pflicht (its duty), effekt}. */
function faction(id) {
  const list = game.modules.get('hexxen-fibel')?.api?.regeln?.fraktionen ?? [];
  return list.find((f) => f.id === id) ?? {id, name: id, pflicht: '', effekt: ''};
}
/** A duty's note is the faction's id, with what was picked after a bar ("militaer|Schwerter"). */
const dutyId = (note) => String(note ?? '').split('|')[0];
const factionLabel = (note) => {
  const f = faction(dutyId(note));
  return f.pflicht ? `${displayName(f.name)} (${displayName(f.pflicht)})` : displayName(f.name);
};

/** What each use needs; `roll` is the skill of its test. */
const USES = {
  earn: {cost: 1, roll: 'chosen'},
  ask: {cost: 1, roll: 'Praktisches Wissen'},
  recover: {cost: 1},
  fullrecover: {cost: 2},
  market: {cost: 1},
  buy: {cost: 1},
  power: {cost: 1},
  scrape: {cost: 1},
  other: {cost: 1},
  duty: {cost: 1, roll: 'optional'},
  scout: {cost: 1, roll: 'Recherche', fibel: true},
  indulge: {cost: 1, fibel: true},
  hunt: {cost: 1, roll: 'Heimlichkeit', fibel: true},
  horses: {cost: 1, fibel: true},
  practice: {cost: 1, fibel: true},
  weapons: {cost: 1, roll: 'Handwerken', fibel: true},
  // recovery of the hunter file (hexxen-fibel)
  surgeon: {cost: 3, toll: 'scars'},
  care: {cost: 1, roll: 'care', toll: true},
  pilgrim: {cost: 1, toll: 'corruption'},
  nature: {cost: 2, toll: 'corruption'},
  // the group's ship (sea.mjs)
  shiprepair: {cost: 1, roll: 'Handwerken'},
  shiphelp: {cost: 1},
  // in a port (sea.mjs)
  passagefind: {cost: 1, roll: 'Praktisches Wissen'},
  cargobuy: {cost: 1, roll: 'Praktisches Wissen'},
  cargosell: {cost: 1, roll: 'Praktisches Wissen'},
  // producing with a power (crafting.mjs); the craft is in the note
  craft: {cost: 1, roll: 'craft'},
  // quarters of hexxen-fibel: the visit costs nothing, a facility's use one action
  visit: {cost: 0},
  quarter: {cost: 1},
  // animal companions of hexxen-fibel: a show for money, the care every animal beyond the first asks for
  show: {cost: 1, roll: 'Abrichten'},
  animalcare: {cost: 1}
};

function useLabel(c) {
  const what = t(`downtime.use.${c.kind}`);
  if (PORT_USES.includes(c.kind)) return what;
  if (c.kind === 'craft') return craftLabel(c.note);
  if (c.kind === 'visit') return `${what}: ${c.note}`;
  if (c.kind === 'quarter') return `${what}: ${displayName(game.modules.get('hexxen-fibel')?.api?.regeln?.einrichtungen?.find((e) => e.id === String(c.note).split('|')[0])?.name ?? c.note)}`;
  if (c.kind === 'earn') return `${what}: ${displayName(c.skill)}`;
  if (c.kind === 'duty') return `${what}: ${factionLabel(c.note)}`;
  if (c.kind === 'practice') return `${what}: ${t(`resource.${c.note === 'ideen' ? 'ideen' : 'coups'}`)}`;
  if (c.kind === 'care') {
    const [uuid, id] = String(c.note ?? '').split('|');
    let patient = null;
    try {
      patient = fromUuidSync(uuid);
    } catch (e) {
      patient = null;
    }
    return `${what}: ${patient?.name ?? '?'} (${toll.careName(id)})`;
  }
  return c.note ? `${what}: ${c.note}` : what;
}

/** Carries out a use on the GM's client. */
async function spend(actor, c, successes, notes) {
  const api = game.modules.get(MODULE_ID).api;
  const s = state(actor) ?? {};
  const cost = USES[c.kind]?.cost ?? 1;
  const left = num(s.value);
  if (left < cost) {
    notes.push(t('downtime.noneLeft', {name: actorLabel(actor)}));
    return;
  }
  if (c.kind === 'animalcare' && num(s.care) < 1) return;
  if (!['duty', 'animalcare'].includes(c.kind) && left - (s.duty ?? []).length - num(s.care) < cost) {
    notes.push(t((s.duty ?? []).length ? 'downtime.dutyFirst' : 'downtime.careFirst'));
    return;
  }
  if (c.kind === 'duty' && !(s.duty ?? []).includes(dutyId(c.note))) return;
  const name = actorLabel(actor);
  // a deserter may lose the action to hiding
  if (cost > 0 && await factions.actionLost(actor, notes)) {
    await addEffect(actor, FZA, {...s, value: left - 1, spent: num(s.spent) + 1});
    notes.push(t('downtime.left', {n: Math.max(0, left - 1)}));
    return;
  }
  // optional rules: mania shuts out recovery; weak organs may leave nothing but recovery
  if ((c.kind === 'recover' || c.kind === 'fullrecover') && toll.manic(actor)) {
    notes.push(t('downtime.manic', {name}));
    return;
  }
  if (c.kind !== 'recover' && c.kind !== 'fullrecover' && cost > 0 && await toll.organsGiveOut(actor)) {
    notes.push(t('downtime.organs', {name, use: useLabel(c)}));
    c = {kind: 'recover'};
  }
  const next = {...s, value: left - cost};
  let used = cost;
  switch (c.kind) {
    case 'earn': {
      // a helper lives in a large city and earns for the hunter he helps
      const rate = s.helper ? 10 : Math.max(1, num(c.rate));
      const purse = (s.helper && game.actors.get(s.patron)) || actor;
      const n = Math.max(0, num(successes)) * rate;
      if (n) await addAssets(purse, n);
      notes.push(t('downtime.earned', {name, n, skill: displayName(c.skill), rate}) + (purse !== actor ? ` → ${purse.name}` : ''));
      break;
    }
    case 'show':
      if (!(await companions.showDone(actor, successes, notes))) return;
      break;
    case 'animalcare':
      next.care = Math.max(0, num(s.care) - 1);
      notes.push(`${name}: ${t('downtime.use.animalcare')}.`);
      break;
    case 'ask':
      notes.push(t('downtime.asked', {name, n: Math.max(0, num(successes))}));
      break;
    case 'recover':
      await actor.update({'system.resources.eh': 0, 'system.resources.mh': 0});
      if (effectsOf(actor).some((e) => e.name === '§Laster')) await removeEffect(actor, '§Laster');
      notes.push(t('downtime.recovered', {name}));
      break;
    case 'fullrecover':
      await fullHeal(actor);
      await actor.update({'system.resources.coups': num(actor.maxCoupsTotal ?? actor.system?.resources?.coups), 'system.resources.ideen': num(actor.maxIdeasTotal ?? actor.system?.resources?.ideen)});
      if (effectsOf(actor).some((e) => e.name === '§Laster')) await removeEffect(actor, '§Laster');
      notes.push(t('downtime.fullyRecovered', {name}));
      break;
    case 'market':
      next.market = true;
      notes.push(t('downtime.marketDay', {name}));
      break;
    case 'buy':
      notes.push(t('downtime.bigPurchase', {name}));
      break;
    case 'duty': {
      next.duty = (s.duty ?? []).filter((d, i) => i !== (s.duty ?? []).indexOf(dutyId(c.note)));
      if (await factions.dutyDone(actor, c, successes, notes)) break;
      notes.push(successes === null ? t('downtime.dutyDone', {name, faction: factionLabel(c.note)})
        : t('downtime.dutyRolled', {name, faction: factionLabel(c.note), n: Math.max(0, num(successes)), skill: displayName(c.skill)}));
      break;
    }
    case 'scout': {
      const n = Math.max(0, num(successes));
      if (n) await addEffect(actor, '§Umgebungspunkte', {value: num(effectsOf(actor).find((e) => e.name === '§Umgebungspunkte')?.value) + n, keep: true});
      notes.push(t('downtime.scouted', {name, n}));
      break;
    }
    case 'indulge': {
      const cost$ = (await elixirDie()) * 10;
      if (assets(actor) < cost$) {
        notes.push(t('downtime.tooPoorVice', {name, n: cost$}));
        return;
      }
      await addAssets(actor, -cost$);
      await crossBox(actor, 'eh', 1);
      const buffer = (await elixirDie()) * 2;
      await addEffect(actor, '§Laster', {value: buffer, keep: true});
      notes.push(t('downtime.indulged', {name, n: cost$, buffer}));
      break;
    }
    case 'hunt': {
      const n = Math.max(0, num(successes)) * 3;
      if (n) await addAssets(actor, n);
      notes.push(t('downtime.hunted', {name, n}));
      break;
    }
    case 'horses':
      await addEffect(actor, '§Pferde gepflegt', {});
      notes.push(t('downtime.horses', {name}));
      break;
    case 'practice': {
      if (s.practised) {
        notes.push(t('downtime.practisedAlready', {name}));
        return;
      }
      const key = c.note === 'ideen' ? 'ideen' : 'coups';
      await api.gainResource(actor, key, 1, {overMax: true});
      next.practised = true;
      notes.push(t('downtime.practised', {name, what: t(`resource.${key}`)}));
      break;
    }
    case 'weapons': {
      const n = Math.max(0, num(successes));
      if (n) await addEffect(actor, '§Waffen gepflegt', {value: n});
      notes.push(t(n ? 'downtime.weapons' : 'downtime.weaponsNone', {name, n}));
      break;
    }
    case 'surgeon':
      used = await toll.surgeon(actor, notes);
      next.value = left - used;
      break;
    case 'care': {
      const [uuid, id] = String(c.note ?? '').split('|');
      await toll.care(actor, uuid, id, successes, notes);
      break;
    }
    case 'pilgrim':
      await toll.pilgrimage(actor, notes);
      break;
    case 'shiprepair':
      await shipRepair(actor, successes, notes);
      break;
    case 'shiphelp':
      await shipHelp(actor, notes);
      break;
    case 'craft':
      await crafted(actor, c.note, successes, notes);
      break;
    case 'visit':
      if (!(await quarters.visit(actor, c.note, s, next, notes))) return;
      break;
    case 'quarter':
      // nothing is spent when the facility cannot be used (any more)
      if (!(await quarters.useFacility(actor, c, s, notes))) return;
      break;
    case 'passagefind':
    case 'cargobuy':
    case 'cargosell':
      // nothing is spent when it cannot be done (any more)
      used = (await portSpend(actor, c, successes, notes)) === false ? 0 : cost;
      next.value = left - used;
      break;
    case 'nature':
      notes.push(t('downtime.nature', {name}));
      break;
    case 'power':
      notes.push(t('downtime.worked', {name}));
      break;
    case 'scrape':
      notes.push(t('downtime.scraped', {name}));
      break;
    case 'other':
    default:
      notes.push(t('downtime.done', {name}));
  }
  // kept until the next handout, also at 0: a market day covers the sales of the rest of the stay, and treatments go
  // alongside the actions spent
  next.spent = num(s.spent) + used;
  await addEffect(actor, FZA, next);
  await toll.behaviourFades(actor, used, notes);
  if (used > 0) await factions.afterAction(actor, notes);
  notes.push(t('downtime.left', {n: Math.max(0, next.value)}));
}

/* -------------------------------------------- */
/*  Handing out downtime (GM)                   */
/* -------------------------------------------- */

const GRANTS = {day: 1, dayoff: 2, rest: 5, long: 8};

/** What a night's rest ends: the buffer of an indulged vice, the mystic's day (spells cast, the one given up). */
export async function newDay(actor) {
  for (const name of ['§Laster', '§Zaubertag', '§Glückswürfel', '§Pferd versorgt', '§Vorrat genutzt']) if (effectsOf(actor).some((e) => e.name === name)) await removeEffect(actor, name);
}

/** Gives every hunter of the group `n` downtime actions; unused ones from before are lost. */
export async function grant(n, {kind = 'custom', reason = '', group = party(), heal = false, upkeep = 0, travel = null} = {}) {
  n = Math.max(0, num(n));
  const rows = [];
  const dayNotes = [];
  const stamp = Date.now();
  for (const h of group) {
    const before = state(h);
    const lost = num(before?.value);
    // what the last handout asked of the hunter's factions and was not done; a rest phase ends faction points
    dayNotes.push(...await factions.settleDuties(h, before, {rest: kind === 'rest' || kind === 'long'}));
    const duty = n >= 3 ? factions.dutiesFor(h) : [];
    if (n >= 3) await quarters.newHandout(h);
    const care = n >= 3 ? companions.careOwed(h) : 0;
    if (n > 0) await addEffect(h, FZA, {value: n, from: kind, duty, owed: [...new Set(duty)], care, handed: n, stamp, keep: true});
    else if (before) await removeEffect(h, FZA);
    // a new day: at least one night has passed (an indulged vice wears off, spells are fresh, a bipolar mood is rolled)
    if (kind !== 'custom') {
      await newDay(h);
      await toll.newDayToll(h, dayNotes);
    }
    if (heal) await fullHeal(h);
    rows.push({uuid: h.uuid, name: h.name, n, lost, duty, extra: care ? t('downtime.careOwed', {n: care}) : ''});
  }
  // hunter helpers: one action for every two of the hunters, for crafting or earning
  const share = Math.floor(n / 2);
  for (const {helper, patron} of share > 0 ? companions.helpersFor(group) : []) {
    const lost = num(state(helper)?.value);
    await addEffect(helper, FZA, {value: share, from: kind, duty: [], owed: [], handed: 0, stamp, helper: true, patron: patron.id, keep: true});
    rows.push({uuid: helper.uuid, name: helper.name, n: share, lost, duty: [], extra: t('downtime.helperOf', {name: patron.name})});
  }
  const downtime = {kind, n, reason, heal, travel, rows, notes: dayNotes};
  await ChatMessage.create({content: grantHTML(downtime), speaker: {alias: t('card.title')}, flags: {[MODULE_ID]: {downtime}}});
  if (upkeep > 0) await upkeepCard(group, upkeep, t(kind === 'travel' ? 'downtime.upkeepTravel' : kind === 'long' ? 'downtime.upkeepLong' : 'downtime.upkeepRest'));
  return downtime;
}

function grantHTML(d) {
  const title = d.kind === 'travel'
    ? t('downtime.travelTitle', {n: num(d.travel?.stages)})
    : t('downtime.grantTitle', {n: d.n, kind: t(`downtime.kind.${d.kind}`)});
  const sub = [
    d.reason ? esc(d.reason) : '',
    d.kind === 'travel' && d.travel?.mode ? esc(t(`downtime.travelMode.${d.travel.mode}`) + (d.travel.read ? ` (${t('downtime.travelRead')})` : '')) : '',
    d.kind === 'travel' ? esc(t('downtime.travelUpkeep', {done: num(d.travel?.due), carried: num(d.travel?.carried), every: num(d.travel?.every)})) : '',
    d.heal ? esc(t('downtime.healed')) : '',
    d.kind !== 'custom' ? esc(t('downtime.newDay')) : ''
  ].filter(Boolean).join(' · ');
  const rows = (d.rows ?? []).map((r) => `<div class="hxa-money-row"><div class="hxa-money-line"><span class="hxa-money-name">${esc(r.name)}</span><strong>${esc(t('downtime.actions', {n: r.n}))}</strong></div>
      <div class="hxa-money-line hxa-money-sub"><span>${r.lost ? esc(t('downtime.lost', {n: r.lost})) : ''}${r.duty?.length ? ` ${esc(t('downtime.duties', {list: [...new Set(r.duty)].map((id) => `${displayName(faction(id).name)}${r.duty.filter((d) => d === id).length > 1 ? ' ×2' : ''}`).join(', ')}))}` : ''}${r.extra ? ` ${esc(r.extra)}` : ''}</span>
      ${num(r.n ?? d.n) > 0 ? `<button type="button" data-hxa-downtime="${esc(r.uuid)}">${esc(t('downtime.spend'))}</button>` : ''}</div></div>`).join('');
  return `<div class="hxa-card hxa-money hxa-downtime-card hxa-notranslate"><header><i class="fas ${d.kind === 'travel' ? 'fa-route' : 'fa-mug-hot'}"></i> ${esc(title)}</header>
    ${sub ? `<div class="hxa-dim">${sub}</div>` : ''}<div class="hxa-money-rows">${rows}</div>
    ${(d.notes ?? []).map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}<p class="hxa-dim">${esc(t('downtime.spendNow'))}</p></div>`;
}

/** The "Spend downtime" buttons open the window of that hunter for its owner. */
export function decorateDowntimeCard(message, root) {
  if (!flagOf(message)) return;
  root.querySelectorAll('[data-hxa-downtime]').forEach((b) => {
    let actor = null;
    try {
      actor = fromUuidSync(b.dataset.hxaDowntime);
    } catch (e) {
      actor = null;
    }
    if (!actor?.isOwner) return b.remove();
    b.addEventListener('click', (event) => {
      event.preventDefault();
      openDowntime(actor);
    });
  });
}

/** A journey: stages, one downtime action each, upkeep every 3 (4 with pack animals, 5 riding), healed on arrival. */
export async function travel(stagesArg, mount = '') {
  let stages = num(stagesArg);
  if (/^(die|würfel|w|elixir)/i.test(String(stagesArg))) stages = await elixirDie();
  else if (/^(avg|schnitt|average)/i.test(String(stagesArg))) stages = 3;
  stages = Math.max(1, Math.min(5, stages || 3));
  // how the group travels: said by the GM, else read from the animals on the sheets
  const said = /^(riding|reit|horses|pferde)/i.test(mount) ? 'riding' : /^(pack|last)/i.test(mount) ? 'pack' : /^(foot|fuß|fuss|walk)/i.test(mount) ? 'foot' : '';
  const mode = said || travelMode(party()) || 'foot';
  return journey(stages, {mode, read: !said});
}

/** The end of a journey of `stages` stages: `fza` downtime actions each, upkeep by the stage count, healed on arrival. */
export async function journey(stages, {fza = stages, mode = 'foot', read = false, reason = ''} = {}) {
  const every = mode === 'riding' ? 5 : mode === 'pack' ? 4 : 3;
  const carried = num(game.settings.get(MODULE_ID, 'travelStages'));
  const total = carried + num(stages);
  const due = Math.floor(total / every);
  await game.settings.set(MODULE_ID, 'travelStages', total % every);
  return grant(fza, {kind: 'travel', heal: true, upkeep: due, reason, travel: {stages: num(stages), every, due, carried: total % every, mode, read}});
}

/* -------------------------------------------- */
/*  The downtime window                         */
/* -------------------------------------------- */

/** Skill names for the rule lines, in the language of the table. */
const ruleData = () => ({
  terrain: ['Akrobatik', 'Heimlichkeit', 'Praktisches Wissen'].map(displayName).join(', '),
  riding: displayName('Akrobatik'),
  training: displayName('Abrichten')
});

let Window = null;
function windowClass() {
  if (Window) return Window;
  const {ApplicationV2} = foundry.applications.api;
  Window = class DowntimeWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hxa-downtime'], tag: 'section',
      window: {icon: 'fa-solid fa-mug-hot', resizable: true},
      position: {width: 520, height: 680}
    };

    constructor(actor, options = {}) {
      super({...options, id: `hxa-downtime-${actor.id}`});
      this.actor = actor;
    }

    get title() {
      return `${t('downtime.title')}: ${this.actor.name}`;
    }

    async _renderHTML() {
      const actor = this.actor;
      const s = state(actor) ?? {};
      const left = num(s.value);
      const duty = s.duty ?? [];
      const free = left - duty.length - num(s.care);
      const skills = actor.items.filter((i) => i.type === 'skill' && num(i.system?.value) > 0).sort((a, b) => displayName(a.name).localeCompare(displayName(b.name)));
      const root = document.createElement('div');
      root.className = 'hxa-downtime-body hxa-notranslate';
      const needs = (kind) => {
        const u = USES[kind];
        if (inFight(actor)) return t('downtime.notInFight');
        if (!['duty', 'animalcare'].includes(kind) && free < u.cost) return left >= u.cost && duty.length ? t('downtime.dutyFirst') : left >= u.cost && num(s.care) ? t('downtime.careFirst') : t('downtime.notEnough');
        if (u.roll && !['chosen', 'optional', 'care', 'craft'].includes(u.roll) && skill(actor, u.roll) < 1) return t('downtime.needsSkill', {skill: displayName(u.roll)});
        if (kind === 'practice' && s.practised) return t('downtime.practisedAlready', {name: actor.name});
        if ((kind === 'recover' || kind === 'fullrecover') && toll.manic(actor)) return t('downtime.manicShort');
        if (PORT_USES.includes(kind)) return portBlocked(kind);
        return '';
      };
      // a helper only crafts or earns money
      const helper = !!s.helper;
      const row = (kind, extra = '', label = null, hint = null, block = '') => {
        if (helper && !['earn', 'craft'].includes(kind)) return '';
        const why = block || needs(kind);
        const fixed = USES[kind].roll && !['chosen', 'optional', 'care', 'craft'].includes(USES[kind].roll);
        return `<div class="hxa-downtime-row" data-kind="${kind}">
          <div class="hxa-downtime-text"><strong>${esc(label ?? t(`downtime.use.${kind}`))}</strong>${fixed ? ` <span class="hxa-dim">(${esc(displayName(USES[kind].roll))})</span>` : ''}
            <div class="hxa-dim">${esc(hint ?? t(`downtime.rule.${kind}`, ruleData()))}</div>${extra}</div>
          <button type="button" data-spend="${kind}"${why ? ` disabled data-tooltip="${esc(why)}"` : ''}>${esc(t(USES[kind].cost > 1 ? 'downtime.spendN' : USES[kind].cost < 1 ? 'downtime.spendNone' : 'downtime.spendOne', {n: USES[kind].cost}))}</button></div>`;
      };
      const places = [[1, 'hamlet'], [2, 'village'], [5, 'town'], [10, 'metropolis']];
      const html = [];
      html.push(`<div class="hxa-downtime-head"><span class="hxa-downtime-count">${esc(t('downtime.leftNow', {n: left}))}</span>
        ${s.from ? `<span class="hxa-dim">${esc(t(`downtime.kind.${s.from}`))}</span>` : ''}
        <span class="hxa-dim">${esc(t('money.assets'))}: ${assets(actor)} · EH ${boxesFree(actor, 'eh')}/${boxMax(actor, 'eh')} · MH ${boxesFree(actor, 'mh')}/${boxMax(actor, 'mh')}</span></div>`);
      if (!left) html.push(`<p class="hxa-dim">${esc(t('downtime.none'))}</p>`);
      const skillOptions = skills.map((i) => `<option value="${esc(i.name)}">${esc(displayName(i.name))} (${num(i.system.value)})</option>`).join('');
      for (const id of duty) {
        const f = faction(id);
        const known = factions.dutyRow(actor, id);
        if (known) {
          html.push(row('duty', known.extra, `${t('downtime.use.duty')}: ${factionLabel(id)}`, known.hint || t('downtime.rule.duty')));
          continue;
        }
        html.push(row('duty', `<input type="hidden" data-note value="${esc(id)}"><div class="hxa-downtime-fields"><select data-skill><option value="">${esc(t('downtime.noTest'))}</option>${skillOptions}</select></div>`,
          `${t('downtime.use.duty')}: ${factionLabel(id)}`, f.effekt || t('downtime.rule.duty')));
      }
      if (helper) html.push(`<p class="hxa-dim">${esc(t('downtime.helperNote', {name: game.actors.get(s.patron)?.name ?? '–'}))}</p>`);
      html.push(`<h3>${esc(t('downtime.core'))}</h3>`);
      if (helper) html.push(row('earn', `<div class="hxa-downtime-fields"><select data-skill>${skillOptions}</select></div>`));
      else html.push(row('earn', `<div class="hxa-downtime-fields"><select data-skill>${skillOptions}</select>
        <select data-rate>${places.map(([v, k]) => `<option value="${v}"${v === 5 ? ' selected' : ''}>${esc(t(`downtime.place.${k}`))} (${v})</option>`).join('')}</select></div>`));
      html.push(row('ask'));
      html.push(row('recover'));
      html.push(row('fullrecover'));
      html.push(row('market'));
      html.push(row('buy'));
      html.push(row('power', `<input type="text" data-note placeholder="${esc(t('downtime.whichPower'))}">`));
      html.push(row('scrape'));
      html.push(row('other', `<input type="text" data-note placeholder="${esc(t('downtime.what'))}">`));
      if (fibel() && !helper) {
        html.push(`<h3>${esc(t('downtime.fibel'))}</h3>`);
        html.push(row('scout'));
        html.push(row('indulge'));
        html.push(row('hunt'));
        html.push(row('horses'));
        html.push(row('practice', `<div class="hxa-downtime-fields"><select data-note><option value="coups">${esc(t('resource.coups'))}</option><option value="ideen">${esc(t('resource.ideen'))}</option></select></div>`));
        html.push(row('weapons'));
      }
      html.push(...this.#tollRows(row, s));
      // animal companions (hexxen-fibel): care owed, a show, the hunting animals
      const pets = helper ? [] : companions.animalRows(actor, s);
      if (pets.length) html.push(`<h3>${esc(t('downtime.animals'))}</h3>`);
      for (const r of pets) html.push(r.note ? `<p class="hxa-dim">${esc(r.note)}</p>` : row(r.kind, r.extra, r.label, r.hint, r.block));
      if (needsSeaRepair() && !helper) html.push(`<h3>${esc(t('downtime.ship'))}</h3>`, row('shiprepair'), row('shiphelp'));
      // the workshop: what the hunter's production powers make, and what is still to be handed out
      const crafts = craftRows(actor);
      const lots = craftLots(actor);
      if (crafts.length || lots.length) html.push(`<h3>${esc(t('downtime.workshop'))}</h3>`);
      for (const c of crafts) html.push(row('craft', `<input type="hidden" data-note value="${esc(c.key)}">`, c.label, c.hint, c.why));
      if (lots.length) {
        const who = craftRecipients(actor).map((h) => `<option value="${esc(h.uuid)}">${esc(h.name)}</option>`).join('');
        for (const l of lots) {
          if (!l.recipes.length) {
            html.push(`<div class="hxa-downtime-row hxa-downtime-lot"><div class="hxa-downtime-text"><strong>${esc(t('downtime.lotLeft', {n: l.left, unit: l.unit}))}</strong><div class="hxa-dim">${esc(t('downtime.lotNoRecipe'))}</div></div></div>`);
            continue;
          }
          html.push(`<div class="hxa-downtime-row hxa-downtime-lot" data-craft="${esc(l.key)}"><div class="hxa-downtime-text"><strong>${esc(t('downtime.lotLeft', {n: l.left, unit: l.unit}))}</strong>
            <div class="hxa-downtime-fields"><input type="number" data-n min="1" max="${l.left}" value="1"> × <select data-item>${l.recipes.map((r) => `<option value="${esc(r)}">${esc(displayName(r))}</option>`).join('')}</select>
              ${esc(t('downtime.lotFor'))} <select data-to>${who}</select></div></div>
            <button type="button" data-craft-take>${esc(t('downtime.lotTake'))}</button></div>`);
        }
      }
      // the quarters the hunter shares (hexxen-fibel): a visit, then the facilities
      const atHome = quarters.quarterRows(actor, s);
      if (atHome.length) html.push(`<h3>${esc(t('downtime.quarters'))}</h3>`);
      for (const r of atHome) html.push(r.note ? `<p class="hxa-dim">${esc(r.note)}</p>` : row(r.kind, r.extra, r.label, r.hint, r.block));
      const inPort = helper ? [] : portRows();
      if (inPort.length) html.push(`<h3>${esc(t('downtime.port'))}</h3>`, ...inPort.map((r) => row(r.kind, r.extra, null, r.hint)));
      root.innerHTML = html.join('');
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      result.querySelectorAll('button[data-toll]').forEach((b) => b.addEventListener('click', (event) => {
        event.preventDefault();
        const r = b.closest('.hxa-downtime-row');
        b.disabled = true;
        request('toll', {op: b.dataset.toll, uuid: this.actor.uuid, id: r.querySelector('[data-scar]')?.value ?? '',
          own: !!r.querySelector('[data-own]')?.checked, amount: num(r.querySelector('[data-amount]')?.value)});
      }));
      result.querySelectorAll('button[data-craft-take]').forEach((b) => b.addEventListener('click', (event) => {
        event.preventDefault();
        const r = b.closest('[data-craft]');
        b.disabled = true;
        request('craft', {actorUuid: this.actor.uuid, craft: r.dataset.craft, item: r.querySelector('[data-item]')?.value, n: num(r.querySelector('[data-n]')?.value) || 1, toUuid: r.querySelector('[data-to]')?.value});
      }));
      result.querySelectorAll('button[data-spend]').forEach((b) => b.addEventListener('click', (event) => {
        event.preventDefault();
        const r = b.closest('.hxa-downtime-row');
        this.#use(b.dataset.spend, {
          skill: r.querySelector('[data-skill]')?.value ?? '',
          rate: num(r.querySelector('[data-rate]')?.value) || 5,
          note: `${r.querySelector('[data-note-prefix]')?.value ?? ''}${String(r.querySelector('[data-note]')?.value ?? '').trim()}`
        });
      }));
    }

    /** The recovery of the hunter file (hexxen-fibel): only what the hunter has, only parts that are switched on. */
    #tollRows(row, s) {
      const actor = this.actor;
      const out = [];
      if (toll.tollOn('scars')) {
        const treat = toll.TREATABLE.filter((id) => toll.count(actor, 'scars', id) > 0);
        if (treat.length) {
          const why = inFight(actor) ? t('downtime.notInFight') : num(s.spent) <= num(s.treated) ? t('downtime.treatFirst') : '';
          out.push(`<div class="hxa-downtime-row" data-kind="treat"><div class="hxa-downtime-text"><strong>${esc(t('downtime.use.treat'))}</strong>
            <div class="hxa-dim">${esc(t('downtime.rule.treat'))}</div>
            <div class="hxa-downtime-fields"><select data-scar>${treat.map((id) => `<option value="${id}">${esc(toll.scarName(id))}</option>`).join('')}</select>
              <label class="hxa-downtime-check"><input type="checkbox" data-own> ${esc(t('downtime.ownRemedy'))}</label></div></div>
            <button type="button" data-toll="treat"${why ? ` disabled data-tooltip="${esc(why)}"` : ''}>${esc(t('downtime.treatButton'))}</button></div>`);
        }
        if (toll.count(actor, 'scars', 'knochen') > 0) out.push(row('surgeon'));
      }
      const patients = [];
      for (const p of party()) {
        if (p.id === actor.id) continue;
        for (const [id, c] of Object.entries(toll.CARE)) {
          if (toll.tollOn(c.part) && toll.count(p, c.part, id) > 0) patients.push(`<option value="${esc(`${p.uuid}|${id}`)}">${esc(p.name)}: ${esc(toll.careName(id))} (${esc(displayName(c.helper))})</option>`);
        }
      }
      if (patients.length) out.push(row('care', `<div class="hxa-downtime-fields"><select data-note>${patients.join('')}</select></div>`));
      if (toll.tollOn('corruption')) {
        const akte = toll.akteOf(actor);
        if (toll.count(actor, 'corruption', 'suende') > 0 && !num(akte?.verderbnis?.zaehler?.suende)) out.push(row('pilgrim'));
        if (toll.count(actor, 'corruption', 'korruption') > 0) {
          out.push(`<div class="hxa-downtime-row" data-kind="donate"><div class="hxa-downtime-text"><strong>${esc(t('downtime.use.donate'))}</strong>
            <div class="hxa-dim">${esc(t('downtime.rule.donate', {step: hunterCount() * 100, sum: num(akte?.verderbnis?.zaehler?.korruption)}))}</div>
            <div class="hxa-downtime-fields"><input type="number" data-amount min="1" step="10" value="100"></div></div>
            <button type="button" data-toll="donate"${inFight(actor) ? ` disabled data-tooltip="${esc(t('downtime.notInFight'))}"` : ''}>${esc(t('downtime.donateButton'))}</button></div>`);
        }
        if (toll.count(actor, 'corruption', 'vorsatz') > 0) out.push(row('nature'));
      }
      return out.length ? [`<h3>${esc(t('downtime.toll'))}</h3>`, ...out] : [];
    }

    async #use(kind, {skill: chosen, rate, note}) {
      const actor = this.actor;
      const u = USES[kind];
      let roll = ['chosen', 'optional'].includes(u.roll) ? chosen : u.roll ?? '';
      if (u.roll === 'care') {
        roll = toll.CARE[String(note).split('|')[1]]?.helper ?? '';
        if (skill(actor, roll) < 1) return ui.notifications.warn(t('downtime.needsSkill', {skill: displayName(roll)}));
      }
      if (u.roll === 'craft') roll = craftSkill(note);
      if (u.roll === 'chosen' && !roll) return ui.notifications.warn(t('downtime.pickSkill'));
      await addEffect(actor, CHOICE, {kind, skill: roll, rate, note});
      await new Promise((r) => setTimeout(r, 250));
      await useAction(actor, {power: FZA, id: 'spend', ...(roll ? {roll} : {})});
      if (kind === 'market') openMarket(actor);
      if (kind === 'buy') openMarket(actor);
      if (kind === 'power') openActionPanel(actor);
    }
  };
  return Window;
}

export function openDowntime(actor) {
  if (!actor || !isHunter(actor)) return null;
  const Cls = windowClass();
  const app = foundry.applications.instances.get(`hxa-downtime-${actor.id}`) ?? new Cls(actor);
  app.render(true);
  return app;
}

/* -------------------------------------------- */
/*  Powers: the pending use and its after-effects */
/* -------------------------------------------- */

function registerDowntimePowers(api) {
  api.registerPower(FZA, {
    actions: ({actor}) => {
      const c = choiceOf(actor);
      if (!c || inFight(actor) || fzaLeft(actor) < 1) return null;
      const mod = c.skill ? toll.downtimeMod(actor) + downtimeSeaMod(c) + (c.kind === 'duty' ? factions.dutyMod(actor, c) : 0) + companions.downtimeMod(actor, c) + quarters.downtimeMod(actor, c, state(actor), {lab: c.kind === 'craft' && craftNeedsLab(c.note)}) : 0;
      return {id: 'spend', label: useLabel(c), cost: {}, ...(c.skill ? {roll: c.skill} : {}), ...(mod ? {mod} : {})};
    },
    async act({id, actor, successes, notes}) {
      if (id !== 'spend') return;
      const c = choiceOf(actor);
      if (!c) return;
      await removeEffect(actor, CHOICE);
      await spend(actor, c, c.skill ? num(successes) : null, notes);
    }
  });

  // Scouting: a terrain point gives +1 on a later test of Akrobatik, Heimlichkeit or Praktisches Wissen (one per test)
  const TERRAIN = ['Akrobatik', 'Heimlichkeit', 'Praktisches Wissen'];
  api.registerPower('§Umgebungspunkte', {
    options: ({actor, mode, skillName}) => (mode === 'skill' && TERRAIN.includes(skillName) && num(effectsOf(actor).find((e) => e.name === '§Umgebungspunkte')?.value) > 0
      ? {id: 'Umgebungspunkt', label: t('downtime.terrainBox', {n: num(effectsOf(actor).find((e) => e.name === '§Umgebungspunkte')?.value)}), cost: {}, max: 1, hint: '+1'} : null),
    rollBonus: ({chosen}) => (num(chosen?.Umgebungspunkt) ? 1 : 0),
    async rolled({actor, ctx}) {
      if (num(ctx?.dialog?.options?.Umgebungspunkt) < 1) return;
      const left = num(effectsOf(actor).find((e) => e.name === '§Umgebungspunkte')?.value) - 1;
      if (left > 0) await addEffect(actor, '§Umgebungspunkte', {value: left, keep: true});
      else await removeEffect(actor, '§Umgebungspunkte');
    }
  });

  // Indulging a vice: buffer LP at the start of the next fight (unless a night or recovery comes first)
  api.registerPower('§Laster', {
    async combatStart({actor, notes}) {
      const n = num(effectsOf(actor).find((e) => e.name === '§Laster')?.value);
      await removeEffect(actor, '§Laster');
      if (n > 0) notes.push(`${actorLabel(actor)} – ${t('downtime.use.indulge')}: +${await api.addBuffer(actor, n)} ${t('downtime.bufferLp')}`);
    }
  });

  // Tended horses: +1 on riding tests (Akrobatik) in the next fight while mounted; gone when that fight ends
  api.registerPower('§Pferde gepflegt', {
    rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && skillName === 'Akrobatik' && inFight(actor) && effectsOf(actor).some((e) => e.name === '§Beritten') ? 1 : 0)
  });

  // Cared-for weapons: +1 on attacks in the next fight; gone when it ends
  api.registerPower('§Waffen gepflegt', {
    rollBonus: ({actor, mode}) => (mode === 'attack' && inFight(actor) ? 1 : 0)
  });
}

/* -------------------------------------------- */
/*  Commands and registration                   */
/* -------------------------------------------- */

export async function runDowntimeCommand(cmd, text) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (cmd === 'travel') {
    if (!game.user.isGM) return ui.notifications.warn(t('money.gmOnly'));
    if (!party().length) return ui.notifications.warn(t('money.noParty'));
    return travel(words[0] ?? 'avg', words[1] ?? '');
  }
  // /downtime: the GM hands out, a player opens their window
  if (!game.user.isGM) {
    const me = game.user.character && isHunter(game.user.character) ? game.user.character
      : (canvas?.tokens?.controlled ?? []).map((tk) => tk.actor).find((a) => a && isHunter(a) && a.isOwner);
    if (!me) return ui.notifications.warn(t('money.noCharacter'));
    return openDowntime(me);
  }
  if (!party().length) return ui.notifications.warn(t('money.noParty'));
  const first = String(words[0] ?? 'day').toLowerCase();
  const reason = words.slice(1).join(' ');
  if (/^\d+$/.test(first)) return grant(num(first), {kind: 'custom', reason});
  const kind = {day: 'day', tag: 'day', dayoff: 'dayoff', freizeittag: 'dayoff', rest: 'rest', ruhe: 'rest', ruhephase: 'rest', long: 'long', lang: 'long'}[first] ?? 'day';
  return grant(GRANTS[kind], {kind, reason, heal: kind === 'rest' || kind === 'long', upkeep: kind === 'rest' ? 1 : kind === 'long' ? 2 : 0});
}

function onDowntimeChat(log, text) {
  const m = String(text ?? '').trim().match(/^\/(downtime|fza|travel|reise)(?:\s+(.*))?$/i);
  if (!m) return true;
  const cmd = /^(travel|reise)$/i.test(m[1]) ? 'travel' : 'downtime';
  runDowntimeCommand(cmd, m[2] ?? '').catch((e) => warn(`/${m[1]} failed`, e));
  return false;
}

export function registerDowntimeSettings() {
  game.settings.register(MODULE_ID, 'travelStages', {scope: 'world', config: false, type: Number, default: 0});
  game.settings.register(MODULE_ID, 'chargeDowntime', {name: 'HXA.settings.chargeDowntime.name', hint: 'HXA.settings.chargeDowntime.hint', scope: 'world', config: true, type: Boolean, default: true});
}

/** An open downtime window follows the hunter (actions spent, money, boxes). */
function onDowntimeActor(actor) {
  const app = foundry.applications.instances.get(`hxa-downtime-${actor?.id}`);
  if (app?.rendered) app.render();
}

export function registerDowntime(api) {
  registerDowntimePowers(api);
  Hooks.on('chatMessage', onDowntimeChat);
  Hooks.on('updateActor', onDowntimeActor);
  api.downtime = {grant, travel, openDowntime, fzaLeft, run: runDowntimeCommand};
  api.boxes = {max: BOXES, maxOf: boxMax, used: boxesUsed, free: boxesFree, cross: crossBox, restore: restoreBox, fullHeal};
}
