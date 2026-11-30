/**
 * The toll of the hunt: war scars, the kinds of corruption, madness and disorders (Fibel modules 12–14), written into
 * the hunter file (Jägerakte) of the hexxen-fibel module, which keeps the books on them. This file only works while
 * that module is active, and each part only while its own module switch in hexxen-fibel is on.
 *
 * - War scars: a hunter who drops below −10 LP in a fight earns one; when the fight is deleted the GM gets a card per
 *   hunter with the six kinds (one suggested from the hunter's state), a d6 and the limit (more scars than the higher
 *   of Körperkraft and Athletik end the career).
 * - Corruption: whenever a hunter's corruption on the sheet rises above the sum of its kinds, the GM gets a card to give
 *   the new points a kind (or a d6). A negligible kind is ignored (the point comes off again); a priority kind rolls a
 *   HeXXen die and the raven makes it two. Powers and spells always bring Vorsatz (suggested).
 * - Madness: `/madness` (a traumatic event, with a Janus die when in doubt how heavy) or `/madness N`; five lasting
 *   penalty levels bring the trauma card by themselves. Every level brings a disorder (picked or a d8).
 * - Recovery in downtime (`downtime.mjs` calls in here): salves and remedies for wound and burn scars and weak organs,
 *   the surgeon for broken bones, a companion's care for tremor, weak muscles and depression, the pilgrimage (sin),
 *   donations (corruption), the change of nature (intent), and the slow fading of odd behaviour. A hunter facing their
 *   phobia does so from the action panel in a fight.
 * - The optional rules of the three modules (hexxen-fibel's setting "optional rules"): roll modifiers, dice at the start
 *   and after a fight, and their limits on downtime. hexxen-fibel itself already counts the changed maxima and upkeep.
 */
import {MODULE_ID, t, esc, warn, isActiveGM, setting} from './const.mjs';
import {isHunter, actorLabel, hunterCount} from './actor-io.mjs';
import {request} from './chat.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {displayName} from './translate.mjs';
import {party, assets, addAssets} from './money.mjs';
import * as dice from './dice.mjs';

const FIBEL = 'hexxen-fibel';
const num = (v) => Math.trunc(Number(v) || 0);
const fibel = () => (game.modules.get(FIBEL)?.active ? game.modules.get(FIBEL).api ?? null : null);
const fset = (key) => {
  try {
    return game.settings.get(FIBEL, key);
  } catch (e) {
    return undefined;
  }
};
const SWITCH = {scars: 'modNarben', corruption: 'modVerderbnis', madness: 'modWahnsinn'};
/** A part of the toll is kept while hexxen-fibel is active and its module switch is on. */
export const tollOn = (part) => typeof fibel()?.akteOf === 'function' && fset(SWITCH[part]) !== false;
/** The optional rules of a part count when hexxen-fibel counts them. */
export const optionalOn = (part) => tollOn(part) && fset('optional') === true;

const rules = () => fibel()?.regeln ?? {};
const SCARS = () => rules().narben ?? [];
const KINDS = () => rules().verderbnis ?? [];
const DISORDERS = () => rules().stoerungen ?? [];
const LISTS = {scar: SCARS, corruption: KINDS, madness: DISORDERS};
const nameIn = (list, id) => list.find((x) => x.id === id)?.name ?? id;

export const akteOf = (actor) => (fibel()?.akteOf ? fibel().akteOf(actor) : null);
async function saveAkte(actor, akte) {
  await actor.update({[`flags.${FIBEL}.akte`]: akte});
}
const total = (o) => Object.values(o ?? {}).reduce((s, v) => s + Math.max(0, num(v)), 0);
const attr = (actor, key) => num(actor?.system?.attributes?.[key]?.value);
const rating = (actor, name) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === name)?.system?.value);
const corruptionOf = (actor) => num(actor?.system?.vitiation?.value);

/** How many of a scar, kind or disorder the hunter has (0 without the hunter file). */
export function count(actor, part, id) {
  const akte = akteOf(actor);
  if (!akte) return 0;
  if (part === 'scars') return num(akte.narben.arten[id]);
  if (part === 'corruption') return num(akte.verderbnis.arten[id]);
  return num(akte.wahnsinn.stoerungen[id]);
}

/** The three limits of the hunter file. */
export function limits(actor, akte = akteOf(actor)) {
  if (!akte) return null;
  return {
    scars: {value: total(akte.narben.arten), max: Math.max(attr(actor, 'KKR'), attr(actor, 'ATH'))},
    madness: {value: num(akte.wahnsinn.stufen), max: attr(actor, 'WIS')},
    corruption: {value: corruptionOf(actor), max: attr(actor, 'WIL'), intent: num(akte.verderbnis.arten.vorsatz) > 0}
  };
}
const beyond = (part, l) => (part === 'corruption' ? (l.intent ? l.value >= l.max : l.value > l.max) : l.value > l.max);

/* -------------------------------------------- */
/*  Cards                                       */
/* -------------------------------------------- */

const flagOf = (message) => message?.flags?.[MODULE_ID]?.toll ?? null;
const PART = {scar: 'scars', corruption: 'corruption', madness: 'madness', trauma: 'madness'};
const ICON = {scar: 'fa-user-injured', corruption: 'fa-skull', madness: 'fa-brain', trauma: 'fa-ghost'};
const gmIds = () => game.users.filter((u) => u.isGM).map((u) => u.id);

function limitLine(actor, part) {
  const l = limits(actor)?.[part];
  if (!l) return '';
  const warnText = beyond(part, l) ? ` <strong class="hxa-toll-warn">${esc(t(`toll.beyond.${part}`))}</strong>` : '';
  return `<div class="hxa-dim">${esc(t(`toll.limit.${part}`, {value: l.value, max: l.max}))}${warnText}</div>`;
}

function cardHTML(toll, actor) {
  const list = LISTS[toll.kind]?.() ?? [];
  const akte = actor ? akteOf(actor) : null;
  const left = num(toll.left);
  const mark = (id) => {
    if (toll.kind !== 'corruption' || !akte) return '';
    if (akte.verderbnis.vernachlaessigbar === id) return ` <span class="hxa-dim">(${esc(t('toll.negligible'))})</span>`;
    if (akte.verderbnis.vorrangig.includes(id)) return ` <span class="hxa-dim">(${esc(t('toll.priority'))})</span>`;
    return '';
  };
  const buttons = toll.kind === 'trauma'
    ? `<button type="button" data-hxa-toll="give">${esc(t('toll.giveLevel'))}</button>
       <button type="button" data-hxa-toll="janus">${esc(t('toll.janus'))}</button>
       <button type="button" data-hxa-toll="dismiss">${esc(t('toll.dismiss'))}</button>`
    : `${list.map((x) => `<button type="button" data-hxa-toll="pick" data-id="${esc(x.id)}"${toll.suggest === x.id ? ' class="hxa-toll-suggested"' : ''}>${esc(x.name)}${mark(x.id)}</button>`).join('')}
       <button type="button" data-hxa-toll="roll"><i class="fas fa-dice"></i> ${esc(t(`toll.roll.${toll.kind}`))}</button>`;
  const open = left > 0 && !toll.done;
  return `<div class="hxa-card hxa-toll hxa-notranslate"><header><i class="fas ${ICON[toll.kind]}"></i> ${esc(t(`toll.title.${toll.kind}`, {name: toll.name}))}</header>
    ${toll.reason ? `<div class="hxa-dim">${esc(toll.reason)}</div>` : ''}
    ${open ? `<div class="hxa-line">${esc(t(`toll.open.${toll.kind}`, {n: left}))}${toll.suggest && toll.kind !== 'trauma' ? ` ${esc(t('toll.suggested', {name: nameIn(list, toll.suggest)}))}` : ''}</div>
      <div class="hxa-toll-buttons">${buttons}</div>` : ''}
    ${(toll.log ?? []).map((l) => `<div class="hxa-line">${esc(l)}</div>`).join('')}
    ${actor ? limitLine(actor, PART[toll.kind]) : ''}</div>`;
}

async function postCard(toll, actor) {
  return ChatMessage.create({content: cardHTML(toll, actor), speaker: {alias: t('card.title')}, whisper: gmIds(), flags: {[MODULE_ID]: {toll}}});
}

async function rewrite(message, toll) {
  let actor = null;
  try {
    actor = await fromUuid(toll.uuid);
  } catch (e) {
    actor = null;
  }
  await message.update({content: cardHTML(toll, actor), [`flags.${MODULE_ID}.toll`]: toll});
}

/** An open card of that kind for that hunter, so new points join it instead of a new card. */
function openCard(kind, actor) {
  return game.messages.contents.slice(-60).reverse().find((m) => {
    const f = flagOf(m);
    return f && f.kind === kind && f.uuid === actor.uuid && !f.done && num(f.left) > 0;
  }) ?? null;
}

export function decorateTollCard(message, root) {
  if (!flagOf(message)) return;
  root.querySelectorAll('[data-hxa-toll]').forEach((b) => {
    if (!game.user.isGM) return b.remove();
    b.addEventListener('click', (event) => {
      event.preventDefault();
      root.querySelectorAll('[data-hxa-toll]').forEach((x) => {
        x.disabled = true;
      });
      request('toll', {op: b.dataset.hxaToll, id: b.dataset.id ?? '', messageId: message.id});
    });
  });
}

/** A war scar card: n scars to give out, one kind suggested. */
export async function scarCard(actor, n = 1, suggest = '', reason = '') {
  if (!tollOn('scars') || !isHunter(actor) || n < 1) return null;
  return postCard({kind: 'scar', uuid: actor.uuid, name: actor.name, left: n, suggest, reason: reason || t('toll.scarReason'), log: []}, actor);
}

/** A madness card: n levels, each with a disorder. */
export async function madnessCard(actor, n = 1, reason = '') {
  if (!tollOn('madness') || !isHunter(actor) || n < 1) return null;
  return postCard({kind: 'madness', uuid: actor.uuid, name: actor.name, left: n, reason, log: []}, actor);
}

/** A traumatic event: the GM decides whether (and how heavily) it brings madness. */
export async function traumaCard(actor, reason = '') {
  if (!tollOn('madness') || !isHunter(actor)) return null;
  if (openCard('trauma', actor)) return null;
  return postCard({kind: 'trauma', uuid: actor.uuid, name: actor.name, left: 1, reason, log: []}, actor);
}

/* -------------------------------------------- */
/*  Corruption: kinds for new points            */
/* -------------------------------------------- */

const hints = new Map();
/** A power or spell is about to bring corruption: suggest its kind on the card (Vorsatz for powers and spells). */
export function hintCorruption(actor, kind = 'vorsatz', reason = '') {
  if (actor?.id) hints.set(actor.id, {kind, reason, until: Date.now() + 10000});
}

const quiet = new Set();
const untyped = (actor, akte = akteOf(actor)) => (akte ? corruptionOf(actor) - total(akte.verderbnis.arten) : 0);

async function checkCorruption(actor) {
  if (!tollOn('corruption') || quiet.has(actor.id)) return;
  const left = untyped(actor);
  if (left <= 0) return;
  const h = hints.get(actor.id);
  const hint = h && h.until > Date.now() ? h : null;
  hints.delete(actor.id);
  const open = openCard('corruption', actor);
  if (open) {
    const f = foundry.utils.deepClone(flagOf(open));
    await rewrite(open, {...f, left, ...(hint ? {suggest: hint.kind, reason: hint.reason || f.reason} : {})});
    return;
  }
  await postCard({kind: 'corruption', uuid: actor.uuid, name: actor.name, left, suggest: hint?.kind ?? '', reason: hint?.reason || t('toll.corruptionReason'), log: []}, actor);
}

/* -------------------------------------------- */
/*  Pressing the buttons (GM)                   */
/* -------------------------------------------- */

async function pickScar(actor, id, log) {
  const akte = akteOf(actor);
  akte.narben.arten[id] = num(akte.narben.arten[id]) + 1;
  await saveAkte(actor, akte);
  log.push(t('toll.scarGiven', {name: nameIn(SCARS(), id), n: num(akte.narben.arten[id])}));
}

async function pickKind(actor, id, log) {
  const akte = akteOf(actor);
  const kind = nameIn(KINDS(), id);
  if (akte.verderbnis.vernachlaessigbar === id && id !== 'vorsatz') {
    await actor.update({'system.vitiation.value': Math.max(0, corruptionOf(actor) - 1)});
    log.push(t('toll.ignored', {kind}));
    return;
  }
  let n = 1;
  let extra = '';
  if (akte.verderbnis.vorrangig.includes(id)) {
    const face = await dice.hexxenDie();
    if (face === 'raven') n = 2;
    extra = ` (${t('toll.priorityDie', {face: t(`toll.face.${face}`), n})})`;
  }
  akte.verderbnis.arten[id] = num(akte.verderbnis.arten[id]) + n;
  await saveAkte(actor, akte);
  if (n > 1) await actor.update({'system.vitiation.value': corruptionOf(actor) + n - 1});
  log.push(`${t('toll.kindGiven', {kind, n: num(akte.verderbnis.arten[id])})}${extra}.`);
}

async function pickDisorder(actor, id, log) {
  const akte = akteOf(actor);
  akte.wahnsinn.stufen = num(akte.wahnsinn.stufen) + 1;
  akte.wahnsinn.stoerungen[id] = num(akte.wahnsinn.stoerungen[id]) + 1;
  await saveAkte(actor, akte);
  log.push(t('toll.disorderGiven', {name: nameIn(DISORDERS(), id), n: num(akte.wahnsinn.stoerungen[id]), level: akte.wahnsinn.stufen}));
}

export async function handleToll(data, user) {
  if (data.op === 'treat' || data.op === 'donate') return ownerOp(data, user);
  if (!user?.isGM) return;
  const message = game.messages.get(data.messageId);
  const f = flagOf(message);
  if (!f) return;
  const toll = foundry.utils.deepClone(f);
  toll.log ??= [];
  const actor = await fromUuid(toll.uuid);
  if (!actor || !akteOf(actor)) return rewrite(message, {...toll, done: true});
  try {
    if (toll.kind === 'trauma') {
      if (data.op === 'dismiss') {
        toll.done = true;
        toll.log.push(t('toll.notTraumatic'));
      } else {
        let n = 1;
        if (data.op === 'janus') {
          n = (await dice.janusBonus(1)) > 0 ? 2 : 1;
          toll.log.push(t('toll.janusRolled', {n}));
        }
        Object.assign(toll, {kind: 'madness', left: n});
      }
      return rewrite(message, toll);
    }
    if (num(toll.left) < 1 || toll.done) return rewrite(message, toll);
    const list = LISTS[toll.kind]();
    let id = data.id;
    if (data.op === 'roll') {
      const [face] = (await new Roll(`1d${list.length}`).evaluate()).dice[0].results.map((r) => r.result);
      id = list[face - 1]?.id;
      toll.log.push(t('toll.rolled', {n: face, name: nameIn(list, id)}));
    }
    if (!list.some((x) => x.id === id)) return rewrite(message, toll);
    if (toll.kind === 'scar') {
      await pickScar(actor, id, toll.log);
      toll.left = num(toll.left) - 1;
    } else if (toll.kind === 'corruption') {
      await pickKind(actor, id, toll.log);
      toll.left = Math.max(0, untyped(actor));
      const l = limits(actor).corruption;
      if (!toll.left && beyond('corruption', l)) toll.log.push(t('toll.fallen', {name: actor.name}));
    } else if (toll.kind === 'madness') {
      await pickDisorder(actor, id, toll.log);
      toll.left = num(toll.left) - 1;
    }
    if (num(toll.left) < 1) toll.done = true;
  } catch (e) {
    warn('toll card failed', e);
  }
  return rewrite(message, toll);
}

/* -------------------------------------------- */
/*  Watching the hunters (GM)                   */
/* -------------------------------------------- */

const fightOf = (actor) => game.combats.find((c) => c.started && c.combatants.some((cb) => cb.actorId === actor.id || cb.actor?.uuid === actor.uuid)) ?? null;

/** The kind of scar the hunter's state points to (the GM decides; the card only marks it). */
function suggestScar(actor) {
  const r = actor.system?.resources ?? {};
  const boxes = game.modules.get(MODULE_ID).api?.boxes;
  if (boxes && (boxes.free(actor, 'eh') < 1 || boxes.free(actor, 'mh') < 1)) return 'muskel';
  if (num(r.idmg) > 0) return 'organ';
  if (num(r.ldmg) > 0 || num(r.mdmg) > 0) return 'zittern';
  if (num(r.odmg) > 0) return 'brand';
  return '';
}

async function trackScar(actor) {
  const combat = fightOf(actor);
  if (!combat) return;
  const lep = num(actor.system?.health?.value);
  const all = foundry.utils.deepClone(combat.getFlag(MODULE_ID, 'scars') ?? {});
  const s = all[actor.id] ?? {count: 0, down: false, suggest: ''};
  if (lep < -10 && !s.down) Object.assign(s, {count: s.count + 1, down: true, suggest: suggestScar(actor)});
  else if (lep >= -10 && s.down) s.down = false;
  else return;
  all[actor.id] = s;
  await combat.setFlag(MODULE_ID, 'scars', all);
}

function onTollActor(actor, changes) {
  if (!isActiveGM() || !setting('enabled') || !isHunter(actor) || !fibel()) return;
  const sys = changes?.system ?? {};
  (async () => {
    if (tollOn('scars') && sys.health?.value !== undefined) await trackScar(actor);
    if (tollOn('corruption') && sys.vitiation?.value !== undefined) await checkCorruption(actor);
    if (tollOn('madness') && sys.resources?.mdmg !== undefined && num(actor.system.resources?.mdmg) >= 5) await traumaCard(actor, t('toll.fivePenalty'));
  })().catch((e) => warn('toll watch failed', e));
}

/** The fight is over: a war scar card for every hunter who dropped below −10. */
async function onFightToll(combat) {
  if (!isActiveGM() || !setting('enabled') || !tollOn('scars')) return;
  try {
    for (const [id, s] of Object.entries(combat.getFlag(MODULE_ID, 'scars') ?? {})) {
      const actor = game.actors.get(id);
      if (actor && num(s.count) > 0) await scarCard(actor, num(s.count), s.suggest ?? '');
    }
  } catch (e) {
    warn('war scar card failed', e);
  }
}

/* -------------------------------------------- */
/*  Recovery (called from downtime.mjs, GM)     */
/* -------------------------------------------- */

/** Scars that heal with treatments (salves, inner remedies). */
export const TREATABLE = ['wunde', 'brand', 'organ'];
/** Afflictions a companion's care helps: helper's skill, patient's skill, the rating that sets the points needed. */
export const CARE = {
  zittern: {part: 'scars', helper: 'Redekunst', patient: 'Geistesstärke', need: 'Unempfindlichkeit'},
  muskel: {part: 'scars', helper: 'Fingerfertigkeit', patient: 'Muskelspiel', need: 'Unempfindlichkeit'},
  depression: {part: 'madness', helper: 'Redekunst', patient: 'Geistesstärke', need: 'Geistesstärke'},
  bipolar: {part: 'madness', helper: 'Redekunst', patient: 'Geistesstärke', need: 'Geistesstärke'}
};
export const careName = (id) => nameIn(CARE[id]?.part === 'scars' ? SCARS() : DISORDERS(), id);
export const scarName = (id) => nameIn(SCARS(), id);

/** A disorder healed takes one level of madness with it. */
async function healDisorder(actor, akte, id) {
  akte.wahnsinn.stoerungen[id] = Math.max(0, num(akte.wahnsinn.stoerungen[id]) - 1);
  akte.wahnsinn.stufen = Math.max(0, num(akte.wahnsinn.stufen) - 1);
}

/** A kind of corruption healed: one point less of it and on the sheet. */
async function healKind(actor, akte, id) {
  akte.verderbnis.arten[id] = Math.max(0, num(akte.verderbnis.arten[id]) - 1);
  await saveAkte(actor, akte);
  await actor.update({'system.vitiation.value': Math.max(0, corruptionOf(actor) - 1)});
}

/** Salve or inner remedy alongside a downtime action: 10 Gulden or an own remedy; from the sixth on a blood die. */
export async function treatScar(actor, id, own, notes) {
  const akte = akteOf(actor);
  const name = actorLabel(actor);
  if (!akte || !TREATABLE.includes(id) || num(akte.narben.arten[id]) < 1) return false;
  if (!own) {
    if (assets(actor) < 10) {
      notes.push(t('toll.tooPoor', {name, n: 10}));
      return false;
    }
    await addAssets(actor, -10);
  }
  akte.narben.zaehler[id] = num(akte.narben.zaehler[id]) + 1;
  const done = akte.narben.zaehler[id];
  let line = t('toll.treated', {name, scar: scarName(id), n: done, paid: own ? t('toll.ownRemedy') : t('toll.paid', {n: 10})});
  if (done > 5) {
    const drops = await dice.bloodDice(1);
    if (drops === 0) {
      akte.narben.arten[id] = Math.max(0, num(akte.narben.arten[id]) - 1);
      line += ` ${t('toll.scarHealed', {scar: scarName(id)})}`;
    } else line += ` ${t('toll.bloodDrops', {n: drops})}`;
  } else line += ` ${t('toll.treatMore', {n: 6 - done})}`;
  await saveAkte(actor, akte);
  notes.push(line);
  return true;
}

/** The surgeon: 200 Gulden and a blood die of downtime actions at once; on the blank it was in vain. Returns the actions used. */
export async function surgeon(actor, notes) {
  const akte = akteOf(actor);
  const name = actorLabel(actor);
  if (!akte || num(akte.narben.arten.knochen) < 1) return 0;
  if (assets(actor) < 200) {
    notes.push(t('toll.tooPoor', {name, n: 200}));
    return 0;
  }
  await addAssets(actor, -200);
  const drops = await dice.bloodDice(1);
  if (drops === 0) {
    notes.push(t('toll.surgeonVain', {name, scar: scarName('knochen')}));
    return 0;
  }
  akte.narben.arten.knochen = Math.max(0, num(akte.narben.arten.knochen) - 1);
  await saveAkte(actor, akte);
  notes.push(t('toll.surgeonDone', {name, scar: scarName('knochen'), n: drops}));
  return drops;
}

/** A companion's care: the helper's successes against the patient's pool; the net ones are points and free days. */
export async function care(helper, patientUuid, id, successes, notes) {
  const c = CARE[id];
  const patient = await fromUuid(patientUuid);
  const akte = patient ? akteOf(patient) : null;
  if (!c || !akte) return;
  const has = c.part === 'scars' ? num(akte.narben.arten[id]) : num(akte.wahnsinn.stoerungen[id]);
  if (has < 1) return;
  const pool = rating(patient, c.patient);
  const resist = pool > 0 ? (await dice.hexxenPool(pool)).successes : 0;
  const net = Math.max(0, num(successes) - resist);
  const bucket = c.part === 'scars' ? akte.narben.zaehler : akte.wahnsinn.zaehler;
  bucket[id] = num(bucket[id]) + net;
  const need = Math.max(1, 10 - rating(patient, c.need));
  let line = t('toll.cared', {helper: actorLabel(helper), patient: actorLabel(patient), what: careName(id), n: num(successes), resist, net, points: bucket[id], need});
  if (bucket[id] >= need) {
    bucket[id] -= need;
    if (c.part === 'scars') akte.narben.arten[id] = Math.max(0, has - 1);
    else await healDisorder(patient, akte, id);
    line += ` ${t('toll.careHealed', {what: careName(id)})}`;
  }
  await saveAkte(patient, akte);
  notes.push(line);
}

/** Treatments and donations come from the downtime window of the hunter's owner. */
async function ownerOp(data, user) {
  const actor = await fromUuid(data.uuid);
  if (!actor || !isHunter(actor) || !actor.testUserPermission?.(user, 'OWNER')) return;
  const notes = [];
  if (data.op === 'treat') {
    if (!tollOn('scars')) return;
    const s = effectsOf(actor).find((e) => e.name === '§Freizeit') ?? null;
    if (!s || num(s.spent) <= num(s.treated)) notes.push(t('toll.treatFirst', {name: actorLabel(actor)}));
    else if (await treatScar(actor, data.id, !!data.own, notes)) await addEffect(actor, '§Freizeit', {...s, treated: num(s.treated) + 1});
  } else if (data.op === 'donate') {
    if (!tollOn('corruption')) return;
    await donate(actor, data.amount, notes);
  }
  if (notes.length) await ChatMessage.create({content: `<div class="hxa-card hxa-notranslate"><header><i class="fas fa-file-signature"></i> ${esc(t(`toll.op.${data.op}`, {name: actor.name}))}</header>${notes.map((n) => `<div class="hxa-line">${esc(n)}</div>`).join('')}</div>`,
    speaker: ChatMessage.getSpeaker({actor})});
}

/** Pilgrimage (sin): 50 Gulden and a HeXXen die; the esprit star takes one point of sin. Once in a life. */
export async function pilgrimage(actor, notes) {
  const akte = akteOf(actor);
  const name = actorLabel(actor);
  if (!akte || num(akte.verderbnis.arten.suende) < 1) return;
  if (num(akte.verderbnis.zaehler.suende) > 0) {
    notes.push(t('toll.pilgrimDone', {name}));
    return;
  }
  if (assets(actor) < 50) {
    notes.push(t('toll.tooPoor', {name, n: 50}));
    return;
  }
  await addAssets(actor, -50);
  akte.verderbnis.zaehler.suende = 1;
  const face = await dice.hexxenDie();
  if (face === 'esprit') {
    await healKind(actor, akte, 'suende');
    notes.push(t('toll.pilgrimHealed', {name, kind: nameIn(KINDS(), 'suende')}));
  } else {
    await saveAkte(actor, akte);
    notes.push(t('toll.pilgrimNothing', {name, face: t(`toll.face.${face}`)}));
  }
}

/** Donations (corruption): Jz × 100 Gulden in all take one point. */
export async function donate(actor, amount, notes) {
  const akte = akteOf(actor);
  const name = actorLabel(actor);
  amount = Math.max(0, num(amount));
  if (!akte || !amount) return;
  if (assets(actor) < amount) {
    notes.push(t('toll.tooPoor', {name, n: amount}));
    return;
  }
  await addAssets(actor, -amount);
  akte.verderbnis.zaehler.korruption = num(akte.verderbnis.zaehler.korruption) + amount;
  const step = hunterCount() * 100;
  let healed = 0;
  while (akte.verderbnis.zaehler.korruption >= step && num(akte.verderbnis.arten.korruption) > healed) {
    akte.verderbnis.zaehler.korruption -= step;
    healed += 1;
  }
  akte.verderbnis.arten.korruption = Math.max(0, num(akte.verderbnis.arten.korruption) - healed);
  await saveAkte(actor, akte);
  if (healed) await actor.update({'system.vitiation.value': Math.max(0, corruptionOf(actor) - healed)});
  notes.push(t('toll.donated', {name, n: amount, sum: akte.verderbnis.zaehler.korruption, step}) + (healed ? ` ${t('toll.donationHealed', {kind: nameIn(KINDS(), 'korruption'), n: healed})}` : ''));
}

/** Odd behaviour fades: after every two downtime actions a HeXXen die, the esprit star takes one. */
export async function behaviourFades(actor, used, notes) {
  if (!tollOn('madness')) return;
  const akte = akteOf(actor);
  if (!akte || num(akte.wahnsinn.stoerungen.verhalten) < 1) return;
  akte.wahnsinn.zaehler.verhalten = num(akte.wahnsinn.zaehler.verhalten) + Math.max(0, num(used));
  let changed = false;
  while (akte.wahnsinn.zaehler.verhalten >= 2 && num(akte.wahnsinn.stoerungen.verhalten) > 0) {
    akte.wahnsinn.zaehler.verhalten -= 2;
    const face = await dice.hexxenDie();
    changed = true;
    if (face === 'esprit') {
      await healDisorder(actor, akte, 'verhalten');
      notes.push(t('toll.behaviourHealed', {name: actorLabel(actor), what: nameIn(DISORDERS(), 'verhalten')}));
    } else notes.push(t('toll.behaviourDie', {name: actorLabel(actor), face: t(`toll.face.${face}`)}));
  }
  if (changed || used) await saveAkte(actor, akte);
}

/** Before a downtime action (optional rule of weak organs): on an esprit star only recovery is left. */
export async function organsGiveOut(actor) {
  if (!optionalOn('scars') || count(actor, 'scars', 'organ') < 1) return false;
  return (await dice.hexxenDie()) === 'esprit';
}

/** Mania (or a manic day of a bipolar hunter) shuts out recovery (optional rule). */
export function manic(actor) {
  if (!optionalOn('madness')) return false;
  if (count(actor, 'madness', 'manie') > 0) return true;
  return count(actor, 'madness', 'bipolar') > 0 && effectsOf(actor).find((e) => e.name === '§Stimmung')?.value === 'manie';
}

/** Schizophrenia: −2 on every test of a downtime action (optional rule). */
export const downtimeMod = (actor) => (optionalOn('madness') && count(actor, 'madness', 'schizophrenie') > 0 ? -2 : 0);

/** The start of a day (a new downtime handout): the mood of a bipolar hunter (optional rule). */
export async function newDayToll(actor, notes) {
  if (!optionalOn('madness') || count(actor, 'madness', 'bipolar') < 1) return;
  const d = await dice.elixirDice(1);
  const mood = d <= 2 ? 'manie' : d === 3 ? 'ruhig' : 'depression';
  await addEffect(actor, '§Stimmung', {value: mood, keep: true});
  notes.push(t('toll.mood', {name: actorLabel(actor), n: d, mood: t(`toll.moods.${mood}`)}));
}

/* -------------------------------------------- */
/*  In a fight: the panel and the optional rules */
/* -------------------------------------------- */

const SOCIAL = ['Redekunst'];

function registerTollPowers(api) {
  api.registerVirtualPowers((actor) => (isHunter(actor) && fibel() ? ['§Jägerakte'] : []));
  api.registerPower('§Jägerakte', {
    actions: ({actor, combat}) => {
      if (!combat?.started || !tollOn('madness') || count(actor, 'madness', 'phobie') < 1 || effectsOf(actor).some((e) => e.name === '§Furcht gestellt')) return null;
      return {id: 'face', label: t('toll.faceFear'), cost: {}, hint: t('toll.faceFearHint')};
    },
    async act({id, actor, notes}) {
      if (id !== 'face') return;
      await addEffect(actor, '§Furcht gestellt', {});
      notes.push(t('toll.facing', {name: actorLabel(actor)}));
    },
    options: ({actor, mode, skillName}) => {
      if (mode !== 'skill' || skillName !== 'Redekunst' || !optionalOn('scars')) return null;
      if (count(actor, 'scars', 'wunde') < 1 && count(actor, 'scars', 'brand') < 1) return null;
      return {id: 'Gehobene Kreise', label: t('toll.refined'), cost: {}, max: 1, hint: t('toll.refinedHint')};
    },
    rollBonus: ({actor, skill, skillName, mode, chosen}) => {
      const akte = akteOf(actor);
      if (!akte) return 0;
      let b = 0;
      const attrKey = String(skill?.system?.attribute ?? '').toUpperCase();
      if (optionalOn('scars')) {
        const s = akte.narben.arten;
        if (num(s.knochen) > 0 && attrKey === 'ATH') b -= 1;
        if (num(s.zittern) > 0 && attrKey === 'GES') b -= 1;
        if (num(s.muskel) > 0 && ['Muskelspiel', 'Unempfindlichkeit'].includes(skillName)) b -= 1;
        if (num(s.brand) > 0 && skillName === 'Redekunst') b -= 1;
        if (num(chosen?.['Gehobene Kreise']) && skillName === 'Redekunst') b -= (num(s.brand) > 0 ? 1 : 0) + (num(s.wunde) > 0 ? 1 : 0);
      }
      if (optionalOn('corruption')) {
        const v = akte.verderbnis.arten;
        if (num(v.zorn) > 0 && SOCIAL.includes(skillName)) b -= num(v.zorn);
        if (num(v.korruption) > 0 && skillName === 'Erste Hilfe') b -= num(v.korruption);
      }
      if (optionalOn('madness')) {
        const d = akte.wahnsinn.stoerungen;
        if (manic(actor) && skillName === 'Aufmerksamkeit') b += 2;
        if (num(d.schizophrenie) > 0 && skillName === 'Recherche') b += 2;
        if (num(d.narzissmus) > 0 && (skillName === 'Redekunst' || skillName === 'Erste Hilfe')) b -= 3;
        if (num(d.passivaggressiv) > 0 && skillName === 'Redekunst') b -= 2;
        if (mode === 'skill' && skillName === 'Geistesstärke' && effectsOf(actor).some((e) => e.name === '§Gefestigt') && !!game.combat?.started) b += 1;
      }
      return b;
    },
    // optional rules at the start of a fight: guilt and narcissism
    async combatStart({actor, notes}) {
      const akte = akteOf(actor);
      if (!akte) return;
      const name = actorLabel(actor);
      let choose = 0;
      if (optionalOn('corruption')) {
        for (let i = 0; i < num(akte.verderbnis.arten.schuld); i++) {
          const drops = await dice.bloodDice(1);
          if (drops === 3) {
            const key = num(actor.system.resources?.coups) >= num(actor.system.resources?.ideen) ? 'coups' : 'ideen';
            if (num(actor.system.resources?.[key]) > 0) await actor.update({[`system.resources.${key}`]: num(actor.system.resources[key]) - 1});
            notes.push(t('toll.guiltLoss', {name, what: t(`resource.${key}`)}));
          } else if (drops === 0) {
            choose += 2;
            notes.push(t('toll.guiltGain', {name}));
          }
        }
      }
      if (optionalOn('madness') && num(akte.wahnsinn.stoerungen.narzissmus) > 0) {
        const n = await dice.bloodDice(1);
        choose += n;
        notes.push(t('toll.narcissism', {name, n}));
      }
      if (choose > 0) await addEffect(actor, '§Aktenwahl', {value: choose + num(effectsOf(actor).find((e) => e.name === '§Aktenwahl')?.value)});
      // helplessness: the +1 against mind control lasts to the end of this fight
      if (effectsOf(actor).some((e) => e.name === '§Gefestigt')) await addEffect(actor, '§Gefestigt', {keep: true, fought: true});
    },
    // optional rules after a fight: wrath brings Coups, helplessness rolls (after the system's reset, from the panel)
    async combatEnd({actor, notes}) {
      const akte = akteOf(actor);
      if (!akte) return;
      if (effectsOf(actor).some((e) => e.name === '§Furcht gestellt')) {
        if (num(actor.system.health?.value) >= -10 && num(akte.wahnsinn.stoerungen.phobie) > 0) {
          await healDisorder(actor, akte, 'phobie');
          await saveAkte(actor, akte);
          notes.push(t('toll.fearOvercome', {name: actorLabel(actor), what: nameIn(DISORDERS(), 'phobie')}));
        } else notes.push(t('toll.fearNot', {name: actorLabel(actor)}));
      }
      if (effectsOf(actor).some((e) => e.name === '§Gefestigt' && e.fought)) await removeEffect(actor, '§Gefestigt');
      if (!optionalOn('corruption')) return;
      const wrath = num(akte.verderbnis.arten.zorn);
      const helpless = num(akte.verderbnis.arten.hilflos);
      if (wrath || helpless) {
        await addEffect(actor, '§Nach dem Kampf', {wrath, helpless, keep: true});
        notes.push(t('toll.afterFight', {name: actorLabel(actor)}));
      }
    }
  });

  api.registerPower('§Furcht gestellt', {
    rollBonus: () => -5
  });

  // a choice of Coups or Ideas (guilt, narcissism)
  api.registerPower('§Aktenwahl', {
    actions: ({actor}) => {
      const n = num(effectsOf(actor).find((e) => e.name === '§Aktenwahl')?.value);
      if (n < 1) return null;
      return [
        {id: 'coups', label: t('toll.takeN', {n, what: t('resource.coups')}), cost: {}},
        {id: 'ideen', label: t('toll.takeN', {n, what: t('resource.ideen')}), cost: {}}
      ];
    },
    async act({id, actor, notes}) {
      const n = num(effectsOf(actor).find((e) => e.name === '§Aktenwahl')?.value);
      if (n < 1 || !['coups', 'ideen'].includes(id)) return;
      await api.gainResource(actor, id, n, {overMax: true});
      await removeEffect(actor, '§Aktenwahl');
      notes.push(`${actorLabel(actor)}: +${n} ${t(`resource.${id}`)}`);
    }
  });

  // after the fight, once the resources are back: wrath gives Coups (or Ambition), helplessness rolls its dice
  api.registerPower('§Nach dem Kampf', {
    actions: ({actor, combat}) => {
      const e = effectsOf(actor).find((x) => x.name === '§Nach dem Kampf');
      if (!e || combat?.started) return null;
      const out = [];
      if (num(e.wrath) > 0) {
        out.push({id: 'wrath', label: t('toll.wrathCoups', {n: num(e.wrath)}), cost: {}});
        if (num(actor.system.resources?.ambitionMaxMod) > 0 || num(actor.system.resources?.ambition) > 0) out.push({id: 'wrathAmbition', label: t('toll.wrathAmbition', {n: num(e.wrath)}), cost: {}});
      }
      if (num(e.helpless) > 0) out.push({id: 'helpless', label: t('toll.helplessRoll', {n: num(e.helpless)}), cost: {}});
      return out.length ? out : null;
    },
    async act({id, actor, notes}) {
      const e = {...(effectsOf(actor).find((x) => x.name === '§Nach dem Kampf') ?? {})};
      const name = actorLabel(actor);
      if (id === 'wrath' || id === 'wrathAmbition') {
        if (num(e.wrath) < 1) return;
        const key = id === 'wrath' ? 'coups' : 'ambition';
        await api.gainResource(actor, key, num(e.wrath), {overMax: true});
        notes.push(`${name}: +${num(e.wrath)} ${t(`resource.${key}`)}`);
        e.wrath = 0;
      } else if (id === 'helpless') {
        if (num(e.helpless) < 1) return;
        let three = false;
        for (let i = 0; i < num(e.helpless); i++) if ((await dice.bloodDice(1)) === 3) three = true;
        if (three) {
          const r = actor.system.resources ?? {};
          await actor.update({'system.resources.coups': Math.max(0, num(r.coups) - 1), 'system.resources.ideen': Math.max(0, num(r.ideen) - 1)});
        }
        await addEffect(actor, '§Gefestigt', {keep: true});
        notes.push(three ? t('toll.helplessLoss', {name}) : t('toll.helplessNone', {name}));
        e.helpless = 0;
      }
      if (num(e.wrath) > 0 || num(e.helpless) > 0) await addEffect(actor, '§Nach dem Kampf', {wrath: e.wrath, helpless: e.helpless, keep: true});
      else await removeEffect(actor, '§Nach dem Kampf');
    }
  });

  api.registerPower('§Gefestigt', {});
  api.registerPower('§Stimmung', {});
}

/* -------------------------------------------- */
/*  Commands and registration                   */
/* -------------------------------------------- */

const targetsOrParty = () => {
  const targeted = [...(game.user?.targets ?? [])].map((tk) => tk.actor).filter((a) => a && isHunter(a));
  return targeted.length ? targeted : party();
};

export async function runTollCommand(cmd, text) {
  if (!game.user.isGM) return ui.notifications.warn(t('money.gmOnly'));
  if (!fibel()) return ui.notifications.warn(t('toll.noFibel'));
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const n = /^\d+$/.test(words[0] ?? '') ? num(words.shift()) : 0;
  const rest = words.join(' ');
  const group = targetsOrParty();
  if (!group.length) return ui.notifications.warn(t('money.noParty'));
  for (const actor of group) {
    if (cmd === 'scar') await scarCard(actor, Math.max(1, n), suggestScar(actor), rest);
    else if (cmd === 'madness') await (n > 0 ? madnessCard(actor, n, rest) : traumaCard(actor, rest || t('toll.traumaReason')));
    else if (cmd === 'corruption') {
      const kind = KINDS().find((k) => k.id === rest.toLowerCase() || k.name.toLowerCase() === rest.toLowerCase())?.id ?? '';
      if (!kind || !tollOn('corruption')) {
        await actor.update({'system.vitiation.value': corruptionOf(actor) + Math.max(1, n)});
        continue;
      }
      // a kind was named: given at once
      quiet.add(actor.id);
      const log = [];
      try {
        await actor.update({'system.vitiation.value': corruptionOf(actor) + Math.max(1, n)});
        for (let i = 0; i < Math.max(1, n); i++) await pickKind(actor, kind, log);
      } finally {
        quiet.delete(actor.id);
      }
      if (beyond('corruption', limits(actor).corruption)) log.push(t('toll.fallen', {name: actor.name}));
      await postCard({kind: 'corruption', uuid: actor.uuid, name: actor.name, left: 0, done: true, reason: '', log}, actor);
    }
  }
}

function onTollChat(log, text) {
  const m = String(text ?? '').trim().match(/^\/(scar|narbe|corruption|verderbnis|madness|wahnsinn)(?:\s+(.*))?$/i);
  if (!m) return true;
  const cmd = {scar: 'scar', narbe: 'scar', corruption: 'corruption', verderbnis: 'corruption', madness: 'madness', wahnsinn: 'madness'}[m[1].toLowerCase()];
  runTollCommand(cmd, m[2] ?? '').catch((e) => warn(`/${m[1]} failed`, e));
  return false;
}

export function registerToll(api) {
  registerTollPowers(api);
  Hooks.on('updateActor', onTollActor);
  Hooks.on('deleteCombat', onFightToll);
  Hooks.on('chatMessage', onTollChat);
  api.toll = {on: tollOn, optional: optionalOn, akteOf, limits, count, hintCorruption, scarCard, madnessCard, traumaCard, run: runTollCommand};
}
