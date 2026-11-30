/**
 * Creating a hunter (Buch der Regeln 1, "Zusammenfassung: Jägererschaffung").
 *
 * The system and hexxen-stufenkonto already keep the budgets (hunter points, skill points, attribute increases,
 * roles) and work out life points, Coups, Ideas, initiative, AP and armour. This file adds what is left of the
 * checklist:
 *
 * - a window "Creation" per hunter (sheet menu, `/creation`) that shows every step with its state and opens the
 *   system's own dialogs for role and motivation;
 * - the starting gear of the first role with one click: the items the role links to (clothing in the cut chosen),
 *   and its rules – ten consumables of choice from the hunter's recipes (handed out in the downtime window's
 *   workshop), 10 CP, a count for the item before it, extra starting money;
 * - the 100 Gulden everyone starts with, and the two standard languages.
 *
 * What was taken is kept in `flags.hexxen-automation.creation = {gear, money}` on the actor.
 */
import {MODULE_ID, esc, warn} from './const.mjs';
import {isHunter} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {addEffect, effectsOf} from './effects.mjs';
import {assets, addAssets, upkeepOf, openMarket} from './money.mjs';
import {recipesOf, craftsOf} from './crafting.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const START_MONEY = 100;
const LOTS = '§Werkstücke';
/** The words of a role's rule for consumables → the crafts they mean. */
const KINDS = [[/elixier/i, 'elixirs'], [/geschoss/i, 'missiles'], [/gift/i, 'poisons'], [/pulver/i, 'powder']];

const state = (actor) => actor?.flags?.[MODULE_ID]?.creation ?? {};
const safe = (fn, fallback = null) => {
  try {
    return fn();
  } catch (e) {
    return fallback;
  }
};
const budget = (actor, method) => safe(() => actor[method]?.(), null);
const firstRole = (actor) => (actor.roles ?? actor.items.filter((i) => i.type === 'role'))[0] ?? null;
const gearOf = (role) => Object.values(role?.system?.startingGear ?? {});
/** "Reisekleidung (Frau)" and "Reisekleidung (Mann)" are one piece in two cuts. */
const cutOf = (name) => String(name ?? '').match(/^(.*)\s+\((Frau|Mann)\)$/);

/** The starting gear of a role as steps: items (with their cuts), counts and rules. */
function gearPlan(role) {
  const plan = [];
  for (const g of gearOf(role)) {
    const name = String(g.name ?? '').trim();
    if (g.uuid) {
      const cut = cutOf(name);
      const twin = cut ? plan.find((p) => p.kind === 'item' && p.base === cut[1]) : null;
      if (twin) twin.cuts.push({label: cut[2], uuid: g.uuid, name});
      else plan.push({kind: 'item', base: cut ? cut[1] : name, name, uuid: g.uuid, qty: 1, cuts: cut ? [{label: cut[2], uuid: g.uuid, name}] : []});
      continue;
    }
    const last = plan.at(-1);
    let m;
    if (/^\d+$/.test(name) && last?.kind === 'item') last.qty = num(name);
    else if ((m = name.match(/^(\d+)\s+beliebige Verbrauchsmittel\s*(?:\(([^)]*)\))?/i))) plan.push({kind: 'consumables', n: num(m[1]), crafts: KINDS.filter(([re]) => re.test(m[2] ?? '')).map(([, key]) => key), name});
    else if ((m = name.match(/^(\d+)\s*Kp$/i))) plan.push({kind: 'kp', n: num(m[1]), name});
    else if ((m = name.match(/^\+?\s*(\d+)\s+Gulden/i))) plan.push({kind: 'money', n: num(m[1]), name});
    else plan.push({kind: 'note', name});
  }
  return plan;
}
const planLine = (p) => (p.kind === 'item' ? `${p.qty > 1 ? `${p.qty} × ` : ''}${displayName(p.base)}`
  : p.kind === 'consumables' ? L(`${p.n} consumables of your choice from your recipes`, `${p.n} Verbrauchsmittel nach Wahl aus deinen Rezepten`)
    : p.kind === 'kp' ? `${p.n} ${L('CP', 'Kp')}` : p.kind === 'money' ? L(`${p.n} Gulden more starting money`, `${p.n} Gulden mehr Startgeld`) : p.name);

/** Puts the first role's starting gear on the sheet (owner or GM). A package brings its own consumables. */
async function takeGear(actor, cuts, {ownConsumables = false} = {}) {
  const role = firstRole(actor);
  if (!role || state(actor).gear || !mayTake(actor)) return;
  const lines = [];
  for (const p of gearPlan(role)) {
    try {
      if (p.kind === 'item') {
        const uuid = p.cuts.length ? (p.cuts.find((c) => c.label === cuts[p.base]) ?? p.cuts[0]).uuid : p.uuid;
        const source = await fromUuid(uuid);
        if (!source) {
          lines.push(L(`${p.name}: not found in the compendium – add it by hand.`, `${p.name}: nicht im Kompendium gefunden – bitte von Hand eintragen.`));
          continue;
        }
        const data = source.toObject();
        delete data._id;
        if (p.qty > 1) data.system = {...(data.system ?? {}), quantity: p.qty};
        data.flags = {...(data.flags ?? {}), [MODULE_ID]: {...(data.flags?.[MODULE_ID] ?? {}), starter: true}};
        await CONFIG.Item.documentClass.create(data, {parent: actor});
        lines.push(`${p.qty > 1 ? `${p.qty} × ` : ''}${displayName(source.name)}`);
      } else if (p.kind === 'consumables' && ownConsumables) {
        continue;
      } else if (p.kind === 'consumables') {
        const known = (p.crafts.length ? p.crafts : craftsOf(actor)).flatMap((key) => recipesOf(actor, key));
        const key = `starter|${p.crafts.join(',')}`;
        const lots = {...(effectsOf(actor).find((e) => e.name === LOTS)?.lots ?? {})};
        lots[key] = num(lots[key]) + p.n;
        await addEffect(actor, LOTS, {lots, keep: true});
        lines.push(known.length ? L(`${p.n} consumables to choose in the downtime window (workshop).`, `${p.n} Verbrauchsmittel im Freizeitfenster (Werkstatt) auszuwählen.`)
          : L(`${p.n} consumables to choose in the downtime window – once you have learnt a recipe.`, `${p.n} Verbrauchsmittel im Freizeitfenster auszuwählen – sobald du ein Rezept gelernt hast.`));
      } else if (p.kind === 'kp') {
        await actor.update({'system.resources.kp': num(actor.system?.resources?.kp) + p.n});
        lines.push(`${p.n} ${L('CP', 'Kp')}`);
      } else if (p.kind === 'money') {
        await addAssets(actor, p.n);
        lines.push(`+${p.n} Gulden`);
      } else lines.push(L(`${p.name}: by hand.`, `${p.name}: von Hand.`));
    } catch (e) {
      warn('starting gear failed', e);
      lines.push(L(`${p.name}: could not be added.`, `${p.name}: konnte nicht eingetragen werden.`));
    }
  }
  await actor.update({[`flags.${MODULE_ID}.creation.gear`]: role.name});
  await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content: `<div class="hxa-card hxa-info hxa-notranslate"><header><i class="fas fa-box-open"></i> ${esc(L('Starting gear', 'Startausrüstung'))}: ${esc(displayName(role.name))}</header>${lines.map((l) => `<div class="hxa-line">${esc(l)}</div>`).join('')}</div>`});
}

const languagesOf = (actor) => {
  const l = actor.system?.languages;
  return (Array.isArray(l) ? l : Object.values(l ?? {})).map((x) => String(x?.value ?? '').trim()).filter(Boolean).join(', ');
};
/** Starting gear and starting money are for new hunters: the player takes them at level 0 or 1, later only the GM hands them out. */
const mayTake = (actor) => game.user.isGM || num(actor.system?.level?.value) <= 1;
const LATE = () => L('past level 1 – only the GM hands this out', 'über Stufe 1 – das gibt nur noch die Spielleitung aus');
/* -------------------------------------------- */
/*  Ready-made packages                         */
/* -------------------------------------------- */

/**
 * The book's ready-made hunters, one or two per role. Nothing of them is in this module: they are read from the
 * rule book's journal in the world (the official module of Buch der Regeln 1), where each is a heading
 * "Rolle X, <variant>" and one paragraph of fields.
 */
let PACKAGES = null;
const splitTop = (text) => {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(text ?? '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && !depth) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
function parsePackage(role, variant, body) {
  const text = String(body).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const fields = {};
  for (const part of text.split('|')) {
    const i = part.indexOf(':');
    if (i > 0) fields[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  const attributes = {};
  for (const m of String(fields.Attribute ?? '').matchAll(/(Kkr|Ath|Ges|Sin|Wis|Wil)\s*(\d)/gi)) attributes[m[1].toUpperCase()] = num(m[2]);
  const powers = splitTop(fields['Jägerkräfte']).map((entry) => {
    const m = entry.match(/^(.*?)\s*\(\s*Effekte?\s*:\s*(.*)\)\s*$/);
    return m ? {name: m[1].trim(), effects: m[2].split(',').map((x) => x.trim()).filter(Boolean)} : {name: entry.trim(), effects: []};
  }).filter((x) => x.name);
  const skills = splitTop(fields.Fertigkeiten).map((entry) => entry.match(/^(.*?)\s*(?:Fw\s*)?(\d)$/)).filter(Boolean).map((m) => ({name: m[1].trim(), value: num(m[2])}));
  const counted = splitTop(fields['Ausrüstung']).map((entry) => entry.match(/^(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({n: num(m[1]), name: m[2].trim()})).filter((x) => !/^kp$/i.test(x.name));
  if (Object.keys(attributes).length < 6 || !skills.length) return null;
  return {key: `${role.trim()}|${variant.trim()}`, role: role.trim(), variant: variant.trim(), attributes, powers, skills, counted};
}
async function packages() {
  if (PACKAGES) return PACKAGES;
  const out = [];
  const packs = game.packs.filter((p) => p.documentName === 'JournalEntry' && /^hexxen-1733/.test(p.collection)).sort((a, b) => (a.collection === 'hexxen-1733-bdr.bdr1' ? -1 : 0) - (b.collection === 'hexxen-1733-bdr.bdr1' ? -1 : 0));
  for (const pack of packs) {
    let docs = [];
    try {
      docs = await pack.getDocuments();
    } catch (e) {
      continue;
    }
    for (const d of docs) for (const page of d.pages ?? []) {
      const html = String(page.text?.content ?? '');
      if (!html.includes('Jägerstufe')) continue;
      for (const m of html.matchAll(/<h3[^>]*>\s*Rolle\s+([^<,]+),\s*([^<]+?)\s*<\/h3>\s*(?:<div[^>]*>\s*)*<p[^>]*>([\s\S]*?)<\/p>/g)) {
        const p = parsePackage(m[1], m[2], m[3]);
        if (p) out.push(p);
      }
    }
    if (out.length) break;
  }
  PACKAGES = out;
  return out;
}
/** "Spezialisierung Elixiere" / "Standard-Aufbau", in the reader's language. */
const variantLabel = (variant) => {
  if (de()) return variant;
  if (/^Standard/i.test(variant)) return 'standard build';
  return displayName(String(variant).replace(/^Spezialisierung\s+/i, ''));
};
/** Names in the packages are written loosely ("Fechtwaffe", "4 Heil-Elixiere", "einfache Waffengifte"). */
const sameWord = (a, b) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.startsWith(short) && long.length - short.length <= 2 && short.length >= 4;
};
const same = (a, b) => {
  const x = String(a ?? '').toLowerCase().trim().split(/\s+/);
  const y = String(b ?? '').toLowerCase().trim().split(/\s+/);
  return x.length === y.length && x.every((w, k) => w === y[k] || sameWord(w, y[k]));
};
async function findItemName(name) {
  for (const pack of game.packs.filter((p) => p.documentName === 'Item').sort((a, b) => (a.collection === 'hexxen-1733.items-2e' ? -1 : 0) - (b.collection === 'hexxen-1733.items-2e' ? -1 : 0))) {
    const hit = pack.index.find((i) => !['skill', 'role', 'profession', 'ability', 'abilityEffect', 'motivation', 'npc-power', 'state'].includes(i.type) && same(i.name, name));
    if (hit) return {name: hit.name, type: hit.type};
  }
  return null;
}

/** Fills the sheet from a package (owner or GM): level, role, attributes, skills, powers, gear, money, languages. */
async function applyPackage(actor, key, cuts) {
  const pkg = (await packages()).find((p) => p.key === key);
  if (!pkg || state(actor).package || !mayTake(actor)) return;
  const lines = [];
  const missing = [];
  if (num(actor.system?.level?.value) < 1) await actor.update({'system.level.value': 1});
  let role = firstRole(actor);
  if (!role) {
    const pack = game.packs.get('hexxen-1733.role-2e');
    const entry = pack?.index.find((i) => i.name === pkg.role);
    const doc = entry ? await pack.getDocument(entry._id) : null;
    if (!doc) return ui.notifications.warn(L(`The role ${pkg.role} was not found in the compendium.`, `Die Rolle ${pkg.role} wurde im Kompendium nicht gefunden.`));
    const data = doc.toObject();
    delete data._id;
    await CONFIG.Item.documentClass.create(data, {parent: actor});
    role = firstRole(actor);
  }
  if (!role || role.name !== pkg.role) return ui.notifications.warn(L(`This package belongs to the role ${displayName(pkg.role)}.`, `Dieses Paket gehört zur Rolle ${pkg.role}.`));
  await actor.update(Object.fromEntries(Object.entries(pkg.attributes).map(([k, v]) => [`system.attributes.${k}.value`, v])));
  lines.push(`${L('Attributes', 'Attribute')}: ${Object.entries(pkg.attributes).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const set = [];
  for (const sk of pkg.skills) {
    // the loose match first ("Muskete" is Musketen, not Muskelspiel); then the first letters ("Armbrust" – Armbrüste)
    const skillItems = actor.items.filter((i) => i.type === 'skill');
    const item = skillItems.find((i) => same(i.name, sk.name)) ?? skillItems.find((i) => i.name.toLowerCase().startsWith(sk.name.toLowerCase().slice(0, 5)));
    if (!item) {
      missing.push(sk.name);
      continue;
    }
    await item.update({'system.value': sk.value});
    set.push(`${displayName(item.name)} ${sk.value}`);
  }
  lines.push(`${L('Skills', 'Fertigkeiten')}: ${set.join(', ')}`);
  const bought = [];
  for (const power of pkg.powers) {
    const ability = role.system?.abilities?.find?.((a) => same(a.name, power.name));
    if (!ability) {
      missing.push(power.name);
      continue;
    }
    await ability.update({'system._isEnabled': true});
    bought.push(displayName(ability.name));
    for (const name of power.effects) {
      const effect = ability.system?.abilityEffects?.find?.((e) => same(e.name, name));
      if (effect) await effect.update({'system._isEnabled': true});
      else missing.push(name);
    }
  }
  lines.push(`${L('Powers', 'Kräfte')}: ${bought.join(', ')}`);
  await actor.update({[`flags.${MODULE_ID}.creation.package`]: pkg.key});
  if (!state(actor).gear) await takeGear(actor, cuts, {ownConsumables: pkg.counted.length > 0});
  const stock = [];
  for (const c of pkg.counted) {
    const found = await findItemName(c.name);
    if (!found) {
      missing.push(`${c.n} × ${c.name}`);
      continue;
    }
    await game.modules.get(MODULE_ID).api.crafting.give(actor, found.name, c.n, found.type);
    stock.push(`${c.n} × ${displayName(found.name)}`);
  }
  if (stock.length) lines.push(`${L('Consumables', 'Verbrauchsmittel')}: ${stock.join(', ')}`);
  if (!state(actor).money) {
    await actor.update({[`flags.${MODULE_ID}.creation.money`]: true});
    await addAssets(actor, START_MONEY);
    lines.push(`${START_MONEY} Gulden`);
  }
  if (!languagesOf(actor)) await setLanguages(actor);
  if (missing.length) lines.push(L(`By hand (not found on the sheet or in the compendia): ${missing.join(', ')}`, `Von Hand (auf dem Bogen oder in den Kompendien nicht gefunden): ${missing.join(', ')}`));
  await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content: `<div class="hxa-card hxa-info hxa-notranslate"><header><i class="fas fa-user-plus"></i> ${esc(L('Ready-made hunter', 'Fertiger Jäger'))}: ${esc(displayName(pkg.role))} – ${esc(variantLabel(pkg.variant))}</header>${lines.map((l) => `<div class="hxa-line">${esc(l)}</div>`).join('')}</div>`});
}
async function setLanguages(actor) {
  const text = L('German, French', 'Deutsch, Französisch');
  const now = actor.system?.languages;
  // a list on new sheets, a keyed object on older ones
  if (Array.isArray(now)) return actor.update({'system.languages': [{...(now[0] ?? {id: ''}), value: text}, ...now.slice(1)]});
  return actor.update({'system.languages.0.value': text});
}

const halfPrice = (item) => Math.floor(num(item?.system?.cost) / 2);
/** What came with the starting gear and has a price. */
const starterItems = (actor) => actor.items.filter((i) => i.flags?.[MODULE_ID]?.starter && halfPrice(i) > 0);

let Window = null;
function windowClass() {
  if (Window) return Window;
  const {ApplicationV2} = foundry.applications.api;
  Window = class CreationWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ['hxa-creation'], tag: 'section',
      window: {icon: 'fa-solid fa-user-plus', resizable: true},
      position: {width: 520, height: 700}
    };

    constructor(actor, options = {}) {
      super({...options, id: `hxa-creation-${actor.id}`});
      this.actor = actor;
    }

    get title() {
      return `${L('Creation', 'Erschaffung')}: ${this.actor.name}`;
    }

    async _renderHTML() {
      const actor = this.actor;
      const s = state(actor);
      const level = num(actor.system?.level?.value);
      const role = firstRole(actor);
      const root = document.createElement('div');
      root.className = 'hxa-creation-body hxa-notranslate';
      const html = [];
      const step = (done, title, body, buttons = '') => html.push(`<div class="hxa-creation-step${done ? ' hxa-done' : ''}"><i class="fas ${done ? 'fa-circle-check' : 'fa-circle'}"></i>
        <div class="hxa-creation-text"><strong>${esc(title)}</strong><div class="hxa-dim">${body}</div>${buttons ? `<div class="hxa-creation-buttons">${buttons}</div>` : ''}</div></div>`);
      const btn = (action, label, why = '') => `<button type="button" data-create="${action}"${why ? ` disabled data-tooltip="${esc(why)}"` : ''}>${esc(label)}</button>`;
      const points = (b) => (b ? L(`${num(b.used)} of ${num(b.max)} spent, ${num(b.available)} left`, `${num(b.used)} von ${num(b.max)} ausgegeben, ${num(b.available)} übrig`) + (num(b.debts) > 0 ? L(` – ${b.debts} too many!`, ` – ${b.debts} zu viel!`) : '') : '–');
      const ok = (b) => !!b && num(b.available) === 0 && num(b.debts) === 0;

      html.push(`<p class="hxa-dim">${esc(L(`Level ${level}. The sheet keeps the points; this list shows what is still open and hands out what a new hunter starts with.`, `Stufe ${level}. Der Bogen führt die Punkte; diese Liste zeigt, was noch offen ist, und gibt aus, womit ein neuer Jäger beginnt.`))}</p>`);

      // 0 – a fresh sheet stands at level 0 and may lack the skill list
      if (level < 1) step(false, L('Level 1', 'Stufe 1'), esc(L('A new sheet stands at level 0 and has no points yet. Level 1 brings the first role, 6 hunter points, 12 skill points and 9 attribute points.', 'Ein neuer Bogen steht auf Stufe 0 und hat noch keine Punkte. Stufe 1 bringt die erste Rolle, 6 Jägerpunkte, 12 Fertigkeitspunkte und 9 Attributspunkte.')), btn('level', L('Raise to level 1', 'Auf Stufe 1 setzen')));
      if (!actor.items.some((i) => i.type === 'skill') && typeof actor.constructor.addHunter2eSkillItems === 'function') step(false, L('Skill list', 'Fertigkeitenliste'), esc(L('This sheet has no skills yet.', 'Dieser Bogen hat noch keine Fertigkeiten.')), btn('skills', L('Add the skills', 'Fertigkeiten eintragen')));

      // the short way: one of the book's ready-made hunters, as long as nothing was bought yet
      if (level <= 1 && !s.package && !s.gear && mayTake(actor) && num(budget(actor, 'calculateHunterPoints')?.used) < 1 && num(budget(actor, 'calculateSkillPoints')?.used) < 1) {
        const list = (await packages()).filter((p) => !role || p.role === role.name);
        if (list.length) step(false, L('The short way: a ready-made hunter', 'Der schnelle Weg: ein fertiger Jäger'),
          esc(L('Fills in level 1, the role, attributes, skills, powers, starting gear with its consumables, starting money and languages – as the rule book lists them. Everything can be changed afterwards.',
            'Trägt Stufe 1, Rolle, Attribute, Fertigkeiten, Kräfte, Startausrüstung samt Verbrauchsmitteln, Startgeld und Sprachen ein – so, wie das Regelbuch sie aufführt. Danach lässt sich alles ändern.')),
          `<select data-package>${list.map((p) => `<option value="${esc(p.key)}">${esc(displayName(p.role))} – ${esc(variantLabel(p.variant))}</option>`).join('')}</select> ${btn('package', L('Take this hunter', 'Diesen Jäger nehmen'))}`);
      }

      // 1 – role
      const roles = budget(actor, 'calculateRoles');
      step(!!role, L('Role', 'Rolle'), role ? esc(`${(actor.roles ?? []).map((r) => displayName(r.name)).join(', ')}${roles && num(roles.available) > 0 ? L(` – ${roles.available} more to choose`, ` – noch ${roles.available} zu wählen`) : ''}`)
        : esc(L('Choose the hunter\'s first role: its five powers and its starting gear.', 'Wähle die erste Rolle des Jägers: ihre fünf Kräfte und ihre Startausrüstung.')), !role || (roles && num(roles.available) > 0) ? btn('role', L('Choose a role', 'Rolle wählen')) : '');

      // 2 – powers
      const jp = budget(actor, 'calculateHunterPoints');
      const fresh = level <= 1;
      step(ok(jp), L('Powers (hunter points)', 'Jägerkräfte (Jägerpunkte)'), `${esc(points(jp))}<br>${esc(L('A general power costs 2, an esprit power 3, and each effect of an upgrade power (Ausbaukraft) 1: the root effect first, then two journeyman effects before an expert one, two expert effects before a master one. Points may be kept for later. Buy them on the sheet.',
        'Eine allgemeine Kraft kostet 2, eine Espritkraft 3, jeder Effekt einer Ausbaukraft 1: zuerst der Stammeffekt, dann zwei Geselleneffekte vor einem Experteneffekt und zwei Experteneffekte vor einem Meistereffekt. Punkte dürfen aufgespart werden. Gekauft wird auf dem Bogen.'))}`);

      // 3 – skills
      const fp = budget(actor, 'calculateSkillPoints');
      const high = level <= 1 ? actor.items.filter((i) => i.type === 'skill' && num(i.system?.value) > 4).map((i) => displayName(i.name)) : [];
      step(ok(fp) && !high.length, L('Skills (skill points)', 'Fertigkeiten (Fertigkeitspunkte)'), `${esc(points(fp))}<br>${esc(fresh ? L('Raising a skill costs its new rating (1, 2, 3, 4); no skill above 4 at creation.', 'Eine Steigerung kostet den neuen Wert (1, 2, 3, 4); bei der Erschaffung keine Fertigkeit über 4.') : L('Raising a skill costs its new rating.', 'Eine Steigerung kostet den neuen Wert.'))}${high.length ? `<br><span class="hxa-warn">${esc(L(`Above 4: ${high.join(', ')}`, `Über 4: ${high.join(', ')}`))}</span>` : ''}`);

      // 4 – attributes
      const at = budget(actor, 'calculateAttributesIncrease');
      const six = level <= 1 ? Object.entries(actor.system?.attributes ?? {}).filter(([, a]) => num(a?.value) >= 6).map(([k, a]) => displayName(a?.label ?? k)) : [];
      step(ok(at) && !six.length, L('Attributes', 'Attribute'), `${esc(points(at))}${fresh ? `<br>${esc(L('Every attribute starts at 2; nine more points, and none may reach 6 at creation.', 'Jedes Attribut beginnt bei 2; neun weitere Punkte, und bei der Erschaffung darf keines 6 erreichen.'))}` : ''}${six.length ? `<br><span class="hxa-warn">${esc(L(`At 6 already: ${six.join(', ')}`, `Schon auf 6: ${six.join(', ')}`))}</span>` : ''}`);

      // derived values, for the eye
      html.push(`<div class="hxa-creation-values">${[[L('LP', 'Lep'), safe(() => actor.lepMaxTotal)], ['Coups', safe(() => actor.maxCoupsTotal)], [L('Ideas', 'Ideen'), safe(() => actor.maxIdeasTotal)], ['Ini', safe(() => actor.ini)],
        ['AP', safe(() => actor.maxAp)], [L('Armour', 'Pw'), safe(() => actor.protectionTotal)], [L('Upkeep', 'Unterhalt'), upkeepOf(actor)], [L('Gulden', 'Gulden'), assets(actor)]]
        .map(([k, v]) => `<span><em>${esc(k)}</em> <strong>${v ?? '–'}</strong></span>`).join('')}</div>`);

      // 5 – starting gear
      if (role) {
        const plan = gearPlan(role);
        const cuts = plan.filter((p) => p.cuts?.length > 1).map((p) => `<label>${esc(displayName(p.base))}: <select data-cut="${esc(p.base)}">${p.cuts.map((c) => `<option value="${esc(c.label)}">${esc(c.label === 'Frau' ? L('woman\'s cut', 'Frau') : L('man\'s cut', 'Mann'))}</option>`).join('')}</select></label>`).join(' ');
        step(!!s.gear, L('Starting gear', 'Startausrüstung'), `${esc(displayName(role.name))}: ${esc(plan.map(planLine).join(', ') || '–')}${s.gear ? `<br>${esc(L('Taken.', 'Ausgegeben.'))}` : cuts ? `<br>${cuts}` : ''}`,
          s.gear ? '' : btn('gear', L('Take the starting gear', 'Startausrüstung nehmen'), !plan.length ? L('this role lists none', 'diese Rolle nennt keine') : mayTake(actor) ? '' : LATE()));
      } else step(false, L('Starting gear', 'Startausrüstung'), esc(L('Comes with the role.', 'Kommt mit der Rolle.')));

      // 6 – motivation
      const motive = actor.items.find((i) => i.type === 'motivation');
      step(!!motive, L('Motivation', 'Motivation'), esc(motive ? displayName(motive.name) : L('Free to choose, whatever the role.', 'Frei wählbar, gleich welche Rolle.')), motive ? '' : btn('motivation', L('Choose a motivation', 'Motivation wählen')));

      // 7 – languages
      const lang = languagesOf(actor);
      step(!!lang, L('Languages', 'Sprachen'), esc(lang || L('By default German and French; one more for every rating in Praktisches Wissen, Latin and the like with Akademisches Wissen.', 'Üblicherweise Deutsch und Französisch; je Wert in Praktisches Wissen eine weitere, Latein und dergleichen über Akademisches Wissen.')),
        lang ? '' : btn('languages', L('German and French', 'Deutsch und Französisch')));

      // 8 – money and shopping
      step(!!s.money, L('Starting money', 'Startgeld'), esc(s.money ? L(`${START_MONEY} Gulden handed out. Now: ${assets(actor)}.`, `${START_MONEY} Gulden ausgegeben. Jetzt: ${assets(actor)}.`) : L(`Every hunter starts with ${START_MONEY} Gulden.`, `Jeder Jäger beginnt mit ${START_MONEY} Gulden.`)),
        `${s.money ? '' : btn('money', `${START_MONEY} Gulden`, mayTake(actor) ? '' : LATE())}${btn('market', L('Go shopping', 'Einkaufen'))}`);
      // starting gear the hunter does not want: half the list price, before play starts
      const spare = starterItems(actor);
      if (spare.length) {
        html.push(`<h3>${esc(L('Sell starting gear you do not need', 'Nicht benötigte Startausrüstung verkaufen'))}</h3><p class="hxa-dim">${esc(L('Before the game starts, at half the list price.', 'Vor Spielbeginn, zum halben Listenpreis.'))}</p>`);
        for (const i of spare) html.push(`<div class="hxa-creation-sale"><span>${esc(displayName(i.name))}${num(i.system?.quantity) > 1 ? ` (${num(i.system.quantity)})` : ''}</span><button type="button" data-create="sell" data-item="${esc(i.id)}">${esc(L(`Sell one: ${halfPrice(i)} Gulden`, `Eines verkaufen: ${halfPrice(i)} Gulden`))}</button></div>`);
      }
      html.push(`<p class="hxa-dim">${esc(L('Animals and vehicles raise the upkeep.', 'Tiere und Fahrzeuge erhöhen den Unterhalt.'))}</p>`);
      if (game.modules.get('hexxen-fibel')?.active) html.push(`<div class="hxa-creation-buttons">${btn('akte', L('Hunter file (origin, factions, paths)', 'Jägerakte (Herkunft, Fraktionen, Pfade)'))}</div>`);
      root.innerHTML = html.join('');
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
      const actor = this.actor;
      result.querySelectorAll('[data-create]').forEach((b) => b.addEventListener('click', async (event) => {
        event.preventDefault();
        try {
          switch (b.dataset.create) {
            case 'role': return actor.addRoleDialog?.render(true);
            case 'motivation': return actor.addMotivationDialog?.render(true);
            case 'gear': {
              if (!mayTake(actor)) return null;
              b.disabled = true;
              const cuts = Object.fromEntries([...result.querySelectorAll('[data-cut]')].map((el) => [el.dataset.cut, el.value]));
              return await takeGear(actor, cuts);
            }
            case 'money':
              if (state(actor).money || !mayTake(actor)) return null;
              b.disabled = true;
              await actor.update({[`flags.${MODULE_ID}.creation.money`]: true});
              return await addAssets(actor, START_MONEY);
            case 'sell': {
              const item = actor.items.get(b.dataset.item);
              if (!item?.flags?.[MODULE_ID]?.starter) return null;
              b.disabled = true;
              const gain = halfPrice(item);
              const name = item.name;
              if (num(item.system?.quantity) > 1) await item.update({'system.quantity': num(item.system.quantity) - 1});
              else await item.delete();
              await addAssets(actor, gain);
              return await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content: `<div class="hxa-card hxa-info hxa-notranslate"><div class="hxa-line"><i class="fas fa-coins"></i> ${esc(L(`${actor.name} sells ${displayName(name)} from the starting gear: +${gain} Gulden.`, `${actor.name} verkauft ${displayName(name)} aus der Startausrüstung: +${gain} Gulden.`))}</div></div>`});
            }
            case 'languages': return await setLanguages(actor);
            case 'package': {
              const key = result.querySelector('[data-package]')?.value;
              if (!key) return null;
              b.disabled = true;
              const cuts = Object.fromEntries([...result.querySelectorAll('[data-cut]')].map((el) => [el.dataset.cut, el.value]));
              return await applyPackage(actor, key, cuts);
            }
            case 'level':
              b.disabled = true;
              return num(actor.system?.level?.value) < 1 ? actor.levelUp?.() : null;
            case 'skills':
              b.disabled = true;
              return await actor.constructor.addHunter2eSkillItems?.(actor);
            case 'market': return openMarket(actor);
            case 'akte': return game.modules.get('hexxen-fibel')?.api?.akte?.(actor);
            default: return null;
          }
        } catch (e) {
          warn('creation step failed', e);
          return null;
        }
      }));
    }
  };
  return Window;
}

export function openCreation(actor) {
  if (!actor || !isHunter(actor)) return null;
  const Cls = windowClass();
  const app = foundry.applications.instances.get(`hxa-creation-${actor.id}`) ?? new Cls(actor);
  app.render(true);
  return app;
}

export function registerCreation(api) {
  const refresh = (actor) => {
    const app = foundry.applications.instances.get(`hxa-creation-${actor?.id}`);
    if (app?.rendered) app.render();
  };
  Hooks.on('updateActor', function onCreationActor(actor) {
    refresh(actor);
  });
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, function onCreationItem(item) {
    if (item?.parent?.documentName === 'Actor') refresh(item.parent);
  });
  Hooks.on('chatMessage', function onCreationChat(log, text) {
    if (!/^\/(creation|erschaffung)\s*$/i.test(String(text ?? '').trim())) return true;
    const actor = canvas.tokens?.controlled?.map((tk) => tk.actor).find((a) => a && isHunter(a) && a.isOwner) ?? (game.user.character && isHunter(game.user.character) ? game.user.character : null);
    if (actor) openCreation(actor);
    else ui.notifications.warn(L('Select your hunter\'s token, or open "Creation" from the sheet\'s menu.', 'Markiere den Token deines Jägers oder öffne „Erschaffung“ im Menü des Bogens.'));
    return false;
  });
  api.creation = {open: openCreation, gearPlan, takeGear};
}
