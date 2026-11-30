/**
 * Quarters (Fibel, Modul 15). hexxen-fibel keeps the list of quarters, their facilities and levels, who shares the
 * upkeep, and a counter for quarter points in every hunter file; "use" there posts the facility's text. This file
 * does the visit itself:
 *
 * - a hunter who was handed three or more downtime actions at once may visit a quarter he shares (no action);
 *   old quarter points lapse, the stable tends horses;
 * - every facility with a use is a row of the downtime window: points written to the hunter file, Blessings from
 *   the chapel, guests as mob friends, profits and the steward's fund in Gulden, supplies for everyone, a prisoner
 *   questioned; "once a visit" is kept for the whole group;
 * - laboratory and workshop add their level to the crafts done there;
 * - quarter points are spent from the action panel;
 * - a ship that is a quarter lends its chart room and hidden hold to the ship of the sea rules.
 *
 * Buying, building and mothballing stay in hexxen-fibel's window; nothing of its data is written from here except
 * the points in the hunter file.
 */
import {MODULE_ID, esc} from './const.mjs';
import {isHunter, actorLabel} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {addEffect, removeEffect, effectsOf} from './effects.mjs';
import {addAssets} from './money.mjs';

const FIBEL = 'hexxen-fibel';
const POWER = '§Quartier';
const STABLE = '§Stallpflege';
const PRISONER = '§Verhör';
const SUPPLIED = '§Vorrat genutzt';
const GUESTS = 'Gästehaus';
const P = {rumour: 'Gerüchtepunkte', library: 'Bibliothekspunkte', training: 'Trainingspunkte', supply: 'Vorratspunkte', disguise: 'Verkleidungserfolge'};
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const api = () => game.modules.get(MODULE_ID).api;
const fibel = () => (game.modules.get(FIBEL)?.active ? game.modules.get(FIBEL).api ?? null : null);
const on = () => {
  try {
    return !!fibel() && game.settings.get(FIBEL, 'modQuartiere') !== false;
  } catch (e) {
    return false;
  }
};

/* -------------------------------------------- */
/*  Reading hexxen-fibel's list                 */
/* -------------------------------------------- */

/** The quarters in use: `{name, art (I|W|S), groesse, einrichtungen: {id: level}, anteile: [actor ids]}`. */
export function quarters() {
  if (!on()) return [];
  try {
    return (game.settings.get(FIBEL, 'quartiere') ?? []).filter((q) => q && q.name && !q.eingemottet);
  } catch (e) {
    return [];
  }
}
const quarter = (name) => quarters().find((q) => q.name === name) ?? null;
export const quartersOf = (actor) => quarters().filter((q) => (q.anteile ?? []).includes(actor?.id));
const level = (q, id) => Math.max(0, Math.min(5, num(q?.einrichtungen?.[id])));
const facility = (id) => (fibel()?.regeln?.einrichtungen ?? []).find((e) => e.id === id) ?? {id, name: id, nutzung: ''};
const sharers = (q) => (q.anteile ?? []).map((id) => game.actors.get(id)).filter((a) => a && isHunter(a));

const points = (actor, label) => num(actor?.flags?.[FIBEL]?.akte?.punkte?.[label]);
const setPoints = (actor, label, n) => actor.update({[`flags.${FIBEL}.akte.punkte.${label}`]: Math.max(0, num(n))});

/** What this module remembers of a quarter: `{stamp, used: {facility: n}, fund, steward}`. */
const memory = () => {
  try {
    return foundry.utils.deepClone(game.settings.get(MODULE_ID, 'quarters') ?? {});
  } catch (e) {
    return {};
  }
};
const remember = (all) => game.settings.set(MODULE_ID, 'quarters', all);
const noted = (name) => memory()[name] ?? {};

/** The ship of the sea rules as a quarter: the ship quarter of the same name, else the only one. */
export function shipFacility(id) {
  const ships = quarters().filter((q) => q.art === 'S');
  if (!ships.length) return 0;
  let name = '';
  try {
    name = String(game.settings.get(MODULE_ID, 'ship')?.name ?? '').trim().toLowerCase();
  } catch (e) { /* no ship kept */ }
  const q = ships.find((x) => String(x.name).trim().toLowerCase() === name) ?? (ships.length === 1 ? ships[0] : null);
  return level(q, id);
}

/* -------------------------------------------- */
/*  What the facilities do                      */
/* -------------------------------------------- */

/** One line of English per facility with a use (the German line is hexxen-fibel's own). */
const HINTS = {
  ballsaal: (n) => `A feast, once a visit: ${n} rumour point(s) – each one more success on a later test on Praktisches Wissen.`,
  bibliothek: (n) => `Reading: ${n} library point(s) – each used once like an Idea.`,
  training: (n) => `Training: ${n} training point(s) – each used once like a Coup.`,
  garderobe: (n) => `A disguise: ${n} success(es) in store for passing as a member of some group.`,
  gaestehaus: (n) => `Calling helpers, once a visit: ${n} level(s) of mob friends without upkeep, until three or more downtime actions come again (five such friends at most).`,
  kapelle: (n) => `Prayer: ${n} Blessing(s).`,
  kerker: () => 'Questioning a prisoner: name one of his powers – +5 on comparative tests against it until the next visit.',
  schreibstube: (n) => `The steward goes over the books: ${n} elixir die/dice × 10 Gulden into the quarter's building fund.`,
  vorrat: (n) => `Fitting everyone out, once a visit: ${n} supply point(s) each – once a day a recovery without a downtime action.`,
  wirtschaft: (n) => `Collecting the profits, once a visit: ${n} elixir die/dice × 15 Gulden.`
};
const ONCE = ['ballsaal', 'gaestehaus', 'vorrat', 'wirtschaft'];
const USABLE = Object.keys(HINTS);

async function elixirSum(n) {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += await api().elixirDice(1);
  return sum;
}

/** Carries a facility's use out (GM's client). False when it cannot be done; then nothing is spent. */
export async function useFacility(actor, c, state, notes) {
  const [id, ...rest] = String(c.note ?? '').split('|');
  const text = rest.join('|').trim();
  const q = quarter(state?.visit);
  const n = level(q, id);
  const who = actorLabel(actor);
  if (!q || n < 1 || !USABLE.includes(id)) return false;
  const all = memory();
  const mem = all[q.name] ?? {};
  mem.used = mem.stamp === state.stamp ? mem.used ?? {} : {};
  mem.stamp = state.stamp;
  if (ONCE.includes(id) && mem.used[id]) {
    notes.push(L(`${displayName(facility(id).name)}: already used during this visit.`, `${facility(id).name}: bei diesem Besuch schon genutzt.`));
    return false;
  }
  const head = `${who} – ${displayName(facility(id).name)} (${q.name})`;
  switch (id) {
    case 'ballsaal':
    case 'bibliothek':
    case 'training':
    case 'garderobe': {
      const label = {ballsaal: P.rumour, bibliothek: P.library, training: P.training, garderobe: P.disguise}[id];
      await setPoints(actor, label, points(actor, label) + n);
      notes.push(L(`${head}: ${displayName(label)} ${points(actor, label)}.`, `${head}: ${label} ${points(actor, label)}.`));
      break;
    }
    case 'gaestehaus': {
      const come = await api().gear.friends.add(actor, {source: GUESTS, name: L('Guests', 'Gäste'), level: 1, count: n, max: 5});
      notes.push(L(`${head}: ${num(come)} helper(s) follow the call and stay until three or more downtime actions come again.`, `${head}: ${num(come)} Helfer folgen dem Ruf und bleiben, bis es wieder drei oder mehr Freizeitaktionen gibt.`));
      break;
    }
    case 'kapelle': {
      const got = await api().gainResource(actor, 'segnungen', n);
      notes.push(L(`${head}: ${num(got)} Blessing(s).`, `${head}: ${num(got)} Segnung(en).`));
      break;
    }
    case 'kerker': {
      if (!text) {
        notes.push(L('Name the power the prisoner is questioned about.', 'Nenne die Kraft, zu der der Gefangene befragt wird.'));
        return false;
      }
      await addEffect(actor, PRISONER, {text, keep: true});
      notes.push(L(`${head}: +5 on comparative tests against "${text}" until the next visit.`, `${head}: +5 bei Vergleichsproben gegen „${text}“ bis zum nächsten Besuch.`));
      break;
    }
    case 'schreibstube': {
      if (mem.steward && mem.steward !== actor.id && game.actors.get(mem.steward)) {
        notes.push(L(`The steward of ${q.name} is ${game.actors.get(mem.steward).name}.`, `Verwalter von ${q.name} ist ${game.actors.get(mem.steward).name}.`));
        return false;
      }
      mem.steward = actor.id;
      const gain = (await elixirSum(n)) * 10;
      mem.fund = num(mem.fund) + gain;
      notes.push(L(`${head}: ${gain} Gulden into the building fund (now ${mem.fund}; for building in this quarter only).`, `${head}: ${gain} Gulden in die Baukasse (jetzt ${mem.fund}; nur für Bau und Ausbau in diesem Quartier).`));
      break;
    }
    case 'vorrat': {
      const group = sharers(q);
      for (const h of group) await setPoints(h, P.supply, points(h, P.supply) + n);
      notes.push(L(`${head}: ${n} supply point(s) for ${group.map((h) => h.name).join(', ')}.`, `${head}: ${n} Vorratspunkt(e) für ${group.map((h) => h.name).join(', ')}.`));
      break;
    }
    case 'wirtschaft': {
      const gain = (await elixirSum(n)) * 15;
      await addAssets(actor, gain);
      notes.push(L(`${head}: ${gain} Gulden; the tills are empty until the next visit.`, `${head}: ${gain} Gulden; die Kassen sind bis zum nächsten Besuch leer.`));
      break;
    }
    default:
      return false;
  }
  mem.used[id] = num(mem.used[id]) + 1;
  all[q.name] = mem;
  await remember(all);
  return true;
}

/** A hunter arrives (GM's client, no action): old points lapse, the stable takes his horse in. */
export async function visit(actor, name, state, next, notes) {
  const q = quartersOf(actor).find((x) => x.name === name);
  const who = actorLabel(actor);
  if (!q) return false;
  if (num(state?.handed) < 3) {
    notes.push(L('A visit needs three or more downtime actions handed out at once.', 'Ein Besuch braucht drei oder mehr Freizeitaktionen auf einmal.'));
    return false;
  }
  for (const label of [P.rumour, P.library, P.training, P.disguise]) if (points(actor, label) > 0) await setPoints(actor, label, 0);
  for (const name$ of [STABLE, PRISONER]) if (effectsOf(actor).some((e) => e.name === name$)) await removeEffect(actor, name$);
  next.visit = q.name;
  const all = memory();
  const mem = all[q.name] ?? {};
  if (mem.stamp !== state.stamp) {
    mem.stamp = state.stamp;
    mem.used = {};
  }
  const lines = [L(`${who} visits ${q.name}; quarter points from before lapse.`, `${who} besucht ${q.name}; frühere Quartierpunkte verfallen.`)];
  const stalls = level(q, 'stall');
  const hasHorse = [...(actor.items ?? [])].some((i) => /^(Reitpferd|Schlachtross)/.test(i.name));
  if (stalls > num(mem.used.stall) && hasHorse) {
    mem.used.stall = num(mem.used.stall) + 1;
    await addEffect(actor, STABLE, {keep: true});
    lines.push(L('The stable tends the horse: discipline +1 and 10 more LP until the next visit.', 'Der Stall versorgt das Pferd: Disziplin +1 und 10 Lep mehr bis zum nächsten Besuch.'));
  }
  all[q.name] = mem;
  await remember(all);
  notes.push(...lines);
  return true;
}

/** A handout of three or more: the guests of the guest house go home. */
export async function newHandout(actor) {
  if (!on()) return;
  const friends = api().gear?.friends;
  for (const g of friends?.groups(actor) ?? []) if (g.source === GUESTS && num(g.count) > 0) await friends.lose(actor, g.id, num(g.count));
}

/** Laboratory and workshop of the quarter being visited: their level on the crafts done there. */
export function downtimeMod(actor, c, state, {lab = false} = {}) {
  const q = quarter(state?.visit);
  if (!q || !c?.skill) return 0;
  let mod = 0;
  if (c.kind === 'craft' && lab) mod += level(q, 'labor');
  if (['craft', 'weapons', 'shiprepair'].includes(c.kind) && c.skill === 'Handwerken') mod += level(q, 'werkstatt');
  return mod;
}

/* -------------------------------------------- */
/*  The downtime window                         */
/* -------------------------------------------- */

/** Rows for the section "Quarters": `{kind, extra, label, hint, block}`. */
export function quarterRows(actor, state) {
  const mine = quartersOf(actor);
  if (!mine.length) return [];
  const rows = [];
  const here = mine.find((q) => q.name === state?.visit);
  if (!here) {
    for (const q of mine) {
      const list = Object.entries(q.einrichtungen ?? {}).filter(([, n]) => num(n) > 0).map(([id, n]) => `${displayName(facility(id).name)} ${num(n)}`).join(', ');
      rows.push({kind: 'visit', extra: `<input type="hidden" data-note value="${esc(q.name)}">`, label: `${L('Visit', 'Besuchen')}: ${q.name}`,
        hint: `${L('No action. Old quarter points lapse.', 'Kostet keine Aktion. Alte Quartierpunkte verfallen.')} ${list || L('No facilities yet.', 'Noch keine Einrichtungen.')}`,
        block: num(state?.handed) < 3 ? L('needs three or more downtime actions handed out at once', 'braucht drei oder mehr Freizeitaktionen auf einmal') : ''});
    }
    return rows;
  }
  const mem = noted(here.name);
  const used = mem.stamp === state.stamp ? mem.used ?? {} : {};
  const passive = [['labor', L('laboratory', 'Labor')], ['werkstatt', L('workshop', 'Werkstatt')]].filter(([id]) => level(here, id) > 0).map(([id, name]) => `${name} +${level(here, id)}`);
  rows.push({note: `${L('At', 'In')} ${here.name}${passive.length ? ` – ${passive.join(', ')} ${L('on the crafts done here', 'auf die Arbeiten hier')}` : ''}${num(mem.fund) > 0 ? ` – ${L('building fund', 'Baukasse')}: ${num(mem.fund)} Gulden` : ''}`});
  for (const id of USABLE) {
    const n = level(here, id);
    if (n < 1) continue;
    const steward = id === 'schreibstube' && mem.steward && mem.steward !== actor.id && game.actors.get(mem.steward);
    rows.push({kind: 'quarter', label: `${displayName(facility(id).name)} ${n}`, hint: de() ? facility(id).nutzung : HINTS[id](n),
      extra: id === 'kerker' ? `<input type="hidden" data-note-prefix value="kerker|"><div class="hxa-downtime-fields"><input type="text" data-note placeholder="${esc(L('the prisoner\'s power', 'Kraft des Gefangenen'))}"></div>` : `<input type="hidden" data-note value="${esc(id)}">`,
      block: ONCE.includes(id) && used[id] ? L('already used during this visit', 'bei diesem Besuch schon genutzt') : steward ? L(`the steward is ${steward.name}`, `Verwalter ist ${steward.name}`) : ''});
  }
  return rows;
}

/* -------------------------------------------- */
/*  Spending what a visit brought               */
/* -------------------------------------------- */

export function registerQuarters(apiRef) {
  apiRef.registerVirtualPowers((actor) => (isHunter(actor) && on() && Object.values(P).some((label) => points(actor, label) > 0) ? [POWER] : []));
  apiRef.registerPower(POWER, {
    actions: ({actor, combat}) => {
      const out = [];
      const left = (label) => points(actor, label);
      if (left(P.library) > 0) out.push({id: 'q:idea', label: L(`Library point as an Idea (${left(P.library)})`, `Bibliothekspunkt als Idee (${left(P.library)})`), cost: {}});
      if (left(P.training) > 0) out.push({id: 'q:coup', label: L(`Training point as a Coup (${left(P.training)})`, `Trainingspunkt als Coup (${left(P.training)})`), cost: {}});
      if (left(P.rumour) > 0 && !combat?.started) out.push({id: 'q:rumour', label: L(`Rumour point: +1 success on Praktisches Wissen (${left(P.rumour)})`, `Gerüchtepunkt: +1 Erfolg auf Praktisches Wissen (${left(P.rumour)})`), cost: {}});
      if (left(P.disguise) > 0 && !combat?.started) out.push({id: 'q:disguise', label: L(`A success from the wardrobe (${left(P.disguise)})`, `Ein Erfolg aus der Garderobe (${left(P.disguise)})`), cost: {},
        hint: L('For passing as a member of some group.', 'Um sich als Mitglied einer Gruppierung auszugeben.')});
      if (left(P.supply) > 0 && !combat?.started && !effectsOf(actor).some((e) => e.name === SUPPLIED)) out.push({id: 'q:supply', label: L(`Recover from the supplies (${left(P.supply)})`, `Aus den Vorräten regenerieren (${left(P.supply)})`), cost: {},
        hint: L('All EH and MH boxes come back; once a day.', 'Alle Eh- und Mh-Kästchen kehren zurück; einmal pro Tag.')});
      return out;
    },
    async act({id, actor, notes}) {
      const who = actorLabel(actor);
      const take = async (label) => {
        if (points(actor, label) < 1) return false;
        await setPoints(actor, label, points(actor, label) - 1);
        return true;
      };
      switch (id) {
        case 'q:idea':
        case 'q:coup': {
          const key = id === 'q:idea' ? 'ideen' : 'coups';
          const label = id === 'q:idea' ? P.library : P.training;
          if (points(actor, label) < 1) return false;
          await apiRef.gainResource(actor, key, 1, {overMax: true});
          await take(label);
          notes.push(L(`${who} draws on a ${id === 'q:idea' ? 'library point: 1 Idea' : 'training point: 1 Coup'}.`, `${who} nutzt einen ${id === 'q:idea' ? 'Bibliothekspunkt: 1 Idee' : 'Trainingspunkt: 1 Coup'}.`));
          return true;
        }
        case 'q:rumour':
          if (!(await take(P.rumour))) return false;
          notes.push(L(`${who} has heard about it at the feast: one more success on the test on Praktisches Wissen.`, `${who} hat auf dem Fest davon gehört: 1 zusätzlicher Erfolg bei der Probe auf Praktisches Wissen.`));
          return true;
        case 'q:disguise':
          if (!(await take(P.disguise))) return false;
          notes.push(L(`${who} wears the right clothes: one success from the wardrobe.`, `${who} trägt die passende Kleidung: 1 Erfolg aus der Garderobe.`));
          return true;
        case 'q:supply':
          if (effectsOf(actor).some((e) => e.name === SUPPLIED) || !(await take(P.supply))) return false;
          await actor.update({'system.resources.eh': 0, 'system.resources.mh': 0});
          await addEffect(actor, SUPPLIED, {keep: true});
          notes.push(L(`${who} recovers from the supplies: all EH and MH boxes are back.`, `${who} regeneriert aus den Vorräten: alle Eh- und Mh-Kästchen sind zurück.`));
          return true;
        default:
          return false;
      }
    }
  });

  // a questioned prisoner: the highest bonus on comparative tests against the power he gave away
  apiRef.registerPower(PRISONER, {
    options: ({actor}) => {
      const text = effectsOf(actor).find((e) => e.name === PRISONER)?.text;
      return text ? {id: 'Verhör', label: L(`Against "${text}" (questioned prisoner)`, `Gegen „${text}“ (verhörter Gefangener)`), cost: {}, max: 1, hint: '+5'} : null;
    },
    rollBonus: ({chosen}) => (num(chosen?.['Verhör']) ? 5 : 0)
  });
  apiRef.registerPower(STABLE, {});
  apiRef.registerPower(SUPPLIED, {});

  apiRef.quarters = {list: quarters, of: quartersOf, level: (name, id) => level(quarter(name), id), memory: noted, ship: shipFacility};
}

export function registerQuarterSettings() {
  const refresh = () => {
    for (const app of foundry.applications.instances.values()) if (String(app.id ?? '').startsWith('hxa-downtime-')) app.render?.();
  };
  game.settings.register(MODULE_ID, 'quarters', {scope: 'world', config: false, type: Object, default: {}, onChange: refresh});
}
