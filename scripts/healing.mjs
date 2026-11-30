/**
 * Wounds and healing without spells (Buch der Regeln 1, "Verletzte Jäger", "Heilung", "Anhaltende Einflüsse reduzieren").
 *
 * - First aid: a test of Erste Hilfe for oneself or another hunter, 1 LP per success; an EH box of the patient is
 *   crossed off when at least 1 LP came back, none when the test fails (it may be repeated). 3 AP in a fight. With
 *   both boxes crossed off there is no more first aid until the boxes come back.
 * - Help with lasting influences: 2 AP in a fight, for oneself or another hunter; Erste Hilfe against outer and inner
 *   damage (no EH box), Redekunst against penalty levels, Muskelspiel against paralysis; a level less per success.
 * - A hunter at −11 LP has dropped out: nothing heals them during that fight; afterwards they come to at −10.
 * - A night's rest (`/night`): 1 LP under the open sky, 2 in a tent or under a roof, 3 on a camp bed, 4 in an inn (or
 *   an elixir die, or a number), and every EH and MH box comes back.
 * - Magical healing: `api.boxes.magic(who)` is the one place that asks for and crosses off an MH box. Elixirs use it
 *   (gear-core.mjs); powers that spare the box put the effect `§Kästchen gespart` on the one who hands the elixir out.
 */
import {t, esc, warn} from './const.mjs';
import {isHunter, actorLabel, influenceLevels, setInfluence} from './actor-io.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {noteCard} from './chat.mjs';
import {party} from './money.mjs';
import {boxesFree, boxMax, crossBox, restoreBox, newDay} from './downtime.mjs';
import * as toll from './afflictions.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const SPARED = '§Kästchen gespart';
const AID = 'Erste Hilfe';
/** Which skill helps against which lasting influence. */
const HELP = {outerDamage: AID, innerDamage: AID, penaltyLevel: 'Redekunst', impediment: 'Muskelspiel'};

const rating = (actor, skill) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === skill)?.system?.value);
const lep = (actor) => num(actor?.system?.health?.value);
const maxLep = (actor) => num(actor?.system?.health?.max);
const inFight = (actor, combat = game.combat) => !!combat?.started && combat.combatants.some((c) => c.actor?.uuid === actor?.uuid);
/** The hunters at one's side: those of the fight, else the group. */
const comrades = (actor, combat = game.combat) => (inFight(actor, combat)
  ? combat.combatants.map((c) => c.actor).filter((a) => a && isHunter(a))
  : party()).filter((a) => a.uuid !== actor.uuid);
const out = (actor, combat = game.combat) => inFight(actor, combat) && lep(actor) <= -11;
const giveAp = (actor, n) => actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + n});

/**
 * Magical healing for a hunter: is an MH box free, and cross it off.
 * `check(who, giver)` → '' or the reason it cannot work; `use(who, giver)` → the words for the card.
 * A giver under `§Kästchen gespart` saves the box once.
 */
export function magicBlocked(who, giver = who) {
  if (!isHunter(who)) return '';
  if (out(who)) return L(`${actorLabel(who)} has dropped out: nothing brings them back during this fight.`, `${actorLabel(who)} ist ausgeschieden: in diesem Kampf holt nichts ihn zurück.`);
  if (effectsOf(giver).some((e) => e.name === SPARED)) return '';
  if (boxesFree(who, 'mh') < 1) return L(`${actorLabel(who)} has no MH box left: magical healing and elixirs find no hold.`, `${actorLabel(who)} hat kein MH-Kästchen mehr frei: magische Heilung und Elixiere greifen nicht.`);
  return '';
}
export async function magicUse(who, giver = who) {
  if (!isHunter(who)) return '';
  if (effectsOf(giver).some((e) => e.name === SPARED)) {
    await removeEffect(giver, SPARED);
    return L(' (no MH box is used)', ' (kein MH-Kästchen wird verbraucht)');
  }
  if (boxesFree(who, 'mh') < 1) return L(' (no MH box was left)', ' (es war kein MH-Kästchen mehr frei)');
  await crossBox(who, 'mh', 1);
  return L(` (MH box crossed off: ${boxesFree(who, 'mh')} of ${boxMax(who, 'mh')} free)`, ` (MH-Kästchen gestrichen: ${boxesFree(who, 'mh')} von ${boxMax(who, 'mh')} frei)`);
}
const KIND = {eh: 'EH', mh: 'MH'};
const count = (actor, key) => L(`${boxesFree(actor, key)} of ${boxMax(actor, key)} free`, `${boxesFree(actor, key)} von ${boxMax(actor, key)} frei`);
/** Is a box free to pay with? `kind`: 'eh', 'mh' or 'either'. */
export const boxHas = (actor, kind = 'either') => !isHunter(actor) || (kind === 'either' ? boxesFree(actor, 'eh') + boxesFree(actor, 'mh') : boxesFree(actor, kind)) > 0;
/**
 * A box as a price: crosses one off and returns the sentence for the card. 'either' takes an EH box while one is
 * free, else an MH box (the player may swap them on the sheet).
 */
export async function boxPay(actor, kind = 'either') {
  if (!isHunter(actor)) return '';
  const key = kind === 'either' ? (boxesFree(actor, 'eh') > 0 ? 'eh' : 'mh') : kind;
  if (boxesFree(actor, key) < 1) return kind === 'either' ? L('No EH or MH box was free.', 'Es war kein EH- oder MH-Kästchen mehr frei.') : L(`No ${KIND[key]} box was free.`, `Es war kein ${KIND[key]}-Kästchen mehr frei.`);
  await crossBox(actor, key, 1);
  const swap = kind === 'either' && key === 'eh' && boxesFree(actor, 'mh') > 0 ? L('; swap it for an MH box on the sheet if you would rather', '; auf dem Bogen gegen ein MH-Kästchen tauschen, wenn dir das lieber ist') : '';
  return L(`${KIND[key]} box crossed off (${count(actor, key)}${swap}).`, `${KIND[key]}-Kästchen gestrichen (${count(actor, key)}${swap}).`);
}
/** Boxes that come back: 'either' frees the kind that is used up more. Returns the sentence for the card. */
export async function boxBack(actor, kind = 'either', n = 1) {
  if (!isHunter(actor)) return '';
  const used = (k) => boxMax(actor, k) - boxesFree(actor, k);
  const lines = [];
  for (let i = 0; i < Math.max(1, num(n)); i++) {
    const key = kind === 'either' ? (used('eh') / boxMax(actor, 'eh') > used('mh') / boxMax(actor, 'mh') ? 'eh' : 'mh') : kind;
    if (used(key) < 1) break;
    await restoreBox(actor, key, 1);
    lines.push(L(`${KIND[key]} box free again (${count(actor, key)}).`, `${KIND[key]}-Kästchen wieder frei (${count(actor, key)}).`));
  }
  return lines.length ? lines.join(' ') : L('No box was crossed off.', 'Es war kein Kästchen gestrichen.');
}
/** Every EH and MH box free again. */
export async function boxAll(actor) {
  if (isHunter(actor)) await actor.update({'system.resources.eh': 0, 'system.resources.mh': 0});
  return L('Every EH and MH box is free again.', 'Alle EH- und MH-Kästchen sind wieder frei.');
}

/** The next elixir this hunter hands out or drinks crosses off no MH box. */
export const spareBox = (giver) => addEffect(giver, SPARED, {});

/* -------------------------------------------- */
/*  A night's rest                              */
/* -------------------------------------------- */

const PLACES = [
  [/^(sky|open|himmel|frei|freien)$/i, 1, () => L('under the open sky', 'unter freiem Himmel')],
  [/^(tent|roof|zelt|dach)$/i, 2, () => L('in a tent or under a roof', 'im Zelt oder unter einem Dach')],
  [/^(bed|camp|cot|feldbett|bett)$/i, 3, () => L('on a camp bed under a roof', 'im Feldbett unter einem Dach')],
  [/^(inn|herberge|gasthaus)$/i, 4, () => L('in an inn', 'in einer Herberge')]
];

/** GM: the group sleeps. */
export async function nightRest(text) {
  const word = String(text ?? '').trim().split(/\s+/)[0] ?? '';
  const api = game.modules.get('hexxen-automation').api;
  let n = 4;
  let where = PLACES[3][2]();
  const place = PLACES.find(([re]) => re.test(word));
  if (place) {
    n = place[1];
    where = place[2]();
  } else if (/^(die|würfel|wuerfel)$/i.test(word)) {
    n = await api.elixirDice(1);
    where = L('as the die has it', 'wie der Würfel fällt');
  } else if (/^\d+$/.test(word)) {
    n = Math.max(0, Math.min(20, num(word)));
    where = L('as the GM says', 'nach Ansage der SL');
  } else if (word) return ui.notifications.warn(L('/night [sky|tent|bed|inn|die|N] – 1, 2, 3 or 4 LP, an elixir die, or a number.', '/night [sky|tent|bed|inn|die|N] – 1, 2, 3 oder 4 Lep, ein Elixierwürfel oder eine Zahl.'));
  const group = party();
  if (!group.length) return ui.notifications.warn(t('money.noParty'));
  const rows = [];
  const notes = [];
  for (const h of group) {
    const before = lep(h);
    const to = Math.min(maxLep(h) || before + n, before + n);
    await h.update({'system.health.value': Math.max(before, to), 'system.resources.eh': 0, 'system.resources.mh': 0});
    await newDay(h);
    await toll.newDayToll(h, notes);
    rows.push(`<div class="hxa-line">${esc(actorLabel(h))}: +${Math.max(0, to - before)} ${L('LP', 'Lep')} (${Math.max(before, to)}/${maxLep(h)})</div>`);
  }
  await noteCard(`<header><i class="fas fa-bed"></i> ${esc(L('A night\'s rest', 'Nachtruhe'))} – ${esc(where)}: ${n} ${L('LP', 'Lep')}</header>${rows.join('')}
    <div class="hxa-line hxa-dim">${esc(L('Every EH and MH box is free again. A new day: spells are fresh, an indulged vice has worn off.', 'Alle EH- und MH-Kästchen sind wieder frei. Ein neuer Tag: Zauber sind frisch, ein ausgelebtes Laster ist verflogen.'))}</div>
    ${notes.map((x) => `<div class="hxa-line">${esc(x)}</div>`).join('')}`);
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerHealing(api) {
  api.boxes = {...(api.boxes ?? {}), magicBlocked, magic: magicUse, spare: spareBox, out, has: boxHas, pay: boxPay, back: boxBack, all: boxAll,
    note: async (who, giver = who) => String(await magicUse(who, giver)).trim()};

  api.registerVirtualPowers((actor) => (isHunter(actor) ? ['§Erste Hilfe'] : []));
  api.registerPower(SPARED, {});
  api.registerPower('§Erste Hilfe', {
    actions: ({actor, combat}) => {
      const fight = inFight(actor, combat);
      if (out(actor, combat)) return null;
      const list = [];
      const others = comrades(actor, combat);
      if (rating(actor, AID) >= 1) {
        const cost = fight ? {ap: 3} : {};
        const can = (h) => lep(h) < maxLep(h) && boxesFree(h, 'eh') > 0 && !out(h, combat);
        const boxes = (h) => L(`${boxesFree(h, 'eh')} of ${boxMax(h, 'eh')} EH boxes free`, `${boxesFree(h, 'eh')} von ${boxMax(h, 'eh')} EH-Kästchen frei`);
        if (can(actor)) list.push({id: 'aid:self', label: L('yourself', 'du selbst'), cost, roll: AID, hint: L(`1 LP per success; an EH box when it heals (${boxes(actor)})`, `1 Lep pro Erfolg; ein EH-Kästchen, wenn es heilt (${boxes(actor)})`)});
        const patients = others.filter(can);
        if (patients.length) list.push({id: 'aid:other', label: L('the targeted hunter', 'der markierte Jäger'), cost, roll: AID, needs: 'hunter',
          hint: `${L('1 LP per success; an EH box of the patient when it heals', '1 Lep pro Erfolg; ein EH-Kästchen des Patienten, wenn es heilt')} – ${patients.map((h) => `${h.name} (${lep(h)}/${maxLep(h)}, ${boxes(h)})`).join(', ')}`});
      }
      if (fight) {
        for (const [type, skill] of Object.entries(HELP)) {
          if (rating(actor, skill) < 1) continue;
          const who = [actor, ...others].filter((h) => num(influenceLevels(h)[type]) > 0 && !out(h, combat));
          if (!who.length) continue;
          list.push({id: `help:${type}`, label: `${L('help with', 'Hilfe bei')} ${t(`influence.${type}`)}`, cost: {ap: 2}, roll: skill,
            hint: `${L('you, or the targeted hunter: a level less per success', 'du oder der markierte Jäger: je Erfolg eine Stufe weniger')}${type === 'outerDamage' || type === 'innerDamage' ? L(' (no EH box)', ' (kein EH-Kästchen)') : ''} – ${who.map((h) => `${h.name} ${num(influenceLevels(h)[type])}`).join(', ')}`});
        }
      }
      return list.length ? list : null;
    },
    async act({id, actor, targets, successes, combat, notes}) {
      const fight = inFight(actor, combat);
      const other = (targets ?? []).find((a) => isHunter(a) && a.uuid !== actor.uuid) ?? null;
      const n = Math.max(0, num(successes));
      const refuse = async (why, ap) => {
        if (fight && ap) await giveAp(actor, ap);
        notes.push(`${why}${fight && ap ? L(` The ${ap} AP come back.`, ` Die ${ap} Ap kommen zurück.`) : ''}`);
        return false;
      };
      if (String(id).startsWith('aid:')) {
        const who = id === 'aid:self' ? actor : other;
        if (!who) return refuse(L('First aid needs a targeted hunter.', 'Erste Hilfe braucht einen markierten Jäger.'), 3);
        if (out(who, combat)) return refuse(L(`${actorLabel(who)} has dropped out: nothing brings them back during this fight.`, `${actorLabel(who)} ist ausgeschieden: in diesem Kampf holt nichts ihn zurück.`), 3);
        if (boxesFree(who, 'eh') < 1) return refuse(L(`${actorLabel(who)} has no EH box left: no more first aid before the boxes come back.`, `${actorLabel(who)} hat kein EH-Kästchen mehr frei: keine weitere Erste Hilfe, bevor die Kästchen zurückkehren.`), 3);
        if (lep(who) >= maxLep(who)) return refuse(L(`${actorLabel(who)} is unhurt.`, `${actorLabel(who)} ist unverletzt.`), 3);
        if (n < 1) {
          notes.push(L(`${actorLabel(who)}: the treatment does not take – no LP, no EH box; the test may be repeated.`, `${actorLabel(who)}: die Behandlung schlägt nicht an – keine Lep, kein EH-Kästchen; die Probe darf wiederholt werden.`));
          return true;
        }
        const healed = await api.heal(who, n);
        if (healed > 0) await crossBox(who, 'eh', 1);
        notes.push(L(`${actorLabel(who)}: +${healed} LP (${lep(who)}/${maxLep(who)})${healed > 0 ? ` – an EH box crossed off, ${boxesFree(who, 'eh')} of ${boxMax(who, 'eh')} free` : ''}.`,
          `${actorLabel(who)}: +${healed} Lep (${lep(who)}/${maxLep(who)})${healed > 0 ? ` – ein EH-Kästchen gestrichen, ${boxesFree(who, 'eh')} von ${boxMax(who, 'eh')} frei` : ''}.`));
        return true;
      }
      const m = String(id).match(/^help:(\w+)$/);
      if (m && HELP[m[1]]) {
        const type = m[1];
        // the targeted hunter if they carry it, else oneself
        const who = other && num(influenceLevels(other)[type]) > 0 ? other : actor;
        const level = num(influenceLevels(who)[type]);
        if (level < 1) return refuse(L(`${actorLabel(who)} carries no ${t(`influence.${type}`)}.`, `${actorLabel(who)} trägt keine Stufen von ${t(`influence.${type}`)}.`), 2);
        const less = Math.min(level, n);
        if (less > 0) await setInfluence(who, type, level - less);
        notes.push(`${actorLabel(who)} – ${t(`influence.${type}`)}: ${level} → ${level - less} (${n} ${L('success(es)', 'Erfolg(e)')})${type === 'impediment' && less > 0 ? L('; the AP it has cost this round stay lost.', '; die in dieser Runde dadurch verlorenen Ap bleiben verloren.') : ''}`);
        return true;
      }
      return true;
    },
    // who dropped out comes to after the fight
    async combatEnd({actor, notes}) {
      if (lep(actor) > -11) return;
      await actor.update({'system.health.value': -10});
      notes.push(L(`${actorLabel(actor)} comes to: −10 LP, and can be healed again.`, `${actorLabel(actor)} kommt wieder zu sich: −10 Lep, und kann wieder geheilt werden.`));
    }
  });

  Hooks.on('chatMessage', function onHealingChat(log, text) {
    const m = String(text ?? '').trim().match(/^\/(night|nacht|nachtruhe)(?:\s+(.*))?$/i);
    if (!m) return true;
    if (!game.user.isGM) ui.notifications.warn(t('money.gmOnly'));
    else nightRest(m[2] ?? '').catch((e) => warn('/night failed', e));
    return false;
  });

  api.healing = {nightRest, magicBlocked, magicUse, spareBox};
}
