/**
 * States of an enemy that the table used to keep in its head.
 *
 *   - Shape: a transformation toggles the effect "§Gestalt". Where its text gives numbers (attributes, initiative,
 *     armour) they are written to the sheet and put back when the creature changes back or the fight ends. A creature
 *     that the bestiary splits into two actors, "Name (Menschengestalt)" and "Name (…gestalt)", has its token switched
 *     to the other actor instead; lost life points, Hex and lasting influences go with it.
 *   - Out of reach: a creature whose trait says it is immune to melee attacks while it stands free (Schweber, Flieger)
 *     is checked against the bonds. The card says so; with the strict rules on, the attack does nothing.
 *     A flyer that was bound for its own attack stands free again when its turn ends.
 *   - Surprise (/surprise): one side acts ten initiative points earlier in the first round.
 *   - Threat (/threat): the GM's threat level and threat markers as two counters.
 *   - The strict rules (setting): a hunter's fourth attack in a round is not applied either (workflow.mjs).
 *
 * Invisibility lives in its own pack (teufelspakt.mjs); here it only gets its icon on the token.
 */
import {MODULE_ID, setting, isActiveGM, warn} from './const.mjs';
import {parseShape, shapeOfName} from './syntax.mjs';
import {isNpc, isHunter, actorLabel, influenceLevels, setInfluence, npcMaxLep, npcProfile} from './actor-io.mjs';
import {effectsOf, addEffect, removeEffect} from './effects.mjs';
import {noteCard} from './chat.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const SHAPE = '§Gestalt';
const REACH = '§Außer Reichweite';

/** Icons for the module's own states; the system has already set its list when this runs. */
export function registerStateStatuses() {
  const add = (id, name, img) => {
    if (!CONFIG.statusEffects.some((s) => s.id === id)) CONFIG.statusEffects.push({id, name, img});
  };
  add('hxaUnseen', 'HXA.state.unseen', 'icons/svg/invisible.svg');
  add('hxaShape', 'HXA.state.shape', 'icons/svg/pawprint.svg');
}

export function registerStateSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {name: `HXA.settings.${key}.name`, hint: `HXA.settings.${key}.hint`, scope: 'world', config: true, ...data});
  reg('strictRules', {type: Boolean, default: false});
  game.settings.register(MODULE_ID, 'threat', {scope: 'world', config: false, type: Object, default: {level: 0, markers: 0}});
}

/* -------------------------------------------- */
/*  Shape                                       */
/* -------------------------------------------- */

/** The other actor of a creature that comes as two: same name, another "(…gestalt)". */
async function sibling(actor) {
  const base = actor?.token?.baseActor ?? actor;
  const mine = shapeOfName(base?.name);
  if (!mine) return null;
  const twin = (name) => {
    const other = shapeOfName(name);
    return !!other && other[0] === mine[0] && other[1] !== mine[1];
  };
  const inWorld = game.actors.find((a) => isNpc(a) && twin(a.name));
  if (inWorld) return inWorld;
  const source = base._stats?.compendiumSource ?? base.flags?.core?.sourceId ?? '';
  const pack = game.packs.find((p) => p.documentName === 'Actor' && source.startsWith(`Compendium.${p.collection}.`));
  if (!pack) return null;
  const index = pack.index?.size ? pack.index : await pack.getIndex();
  const entry = index.find((e) => twin(e.name));
  if (!entry) return null;
  try {
    return await game.actors.importFromCompendium(pack, entry._id, {folder: base.folder?.id ?? null});
  } catch (e) {
    warn('could not import the other shape', e);
    return null;
  }
}

async function swapActor(actor, other, notes) {
  const token = actor.token ?? actor.getActiveTokens(false, true)[0] ?? null;
  if (!token) {
    notes.push(L(`${actorLabel(actor)} has no token: open ${other.name} for its other shape.`, `${actorLabel(actor)} hat keine Spielfigur: Für die andere Gestalt ${other.name} öffnen.`));
    return;
  }
  const keep = {wound: num(actor.system.health?.wound), hex: num(actor.system.hex), levels: influenceLevels(actor), effects: effectsOf(actor)};
  const proto = other.prototypeToken;
  await token.update({actorId: other.id, name: proto.name, 'texture.src': proto.texture.src});
  // what the token carried on top of the old actor would now sit on top of the new one
  if (!token.actorLink && typeof token.delta?.restore === 'function') await token.delta.restore();
  const now = token.actor;
  if (!now) return;
  const update = {'system.health.wound': Math.min(keep.wound, Math.max(0, npcMaxLep(now) - 1))};
  if (now.type === 'npcLeader') update['system.hex'] = keep.hex;
  await now.update(update);
  for (const [type, level] of Object.entries(keep.levels)) if (level > 0) await setInfluence(now, type, level);
  if (keep.effects.length) await now.setFlag(MODULE_ID, 'effects', keep.effects);
  const combatant = game.combat?.combatants.find((c) => c.tokenId === token.id);
  if (combatant && combatant.actorId !== other.id) await combatant.update({actorId: other.id, initiative: combatant.initiative});
  notes.push(L(`${actorLabel(now)}: the token now uses this sheet; lost life points, Hex and lasting influences came along.`,
    `${actorLabel(now)}: Die Spielfigur nutzt jetzt diesen Bogen; verlorene Lep, Hex und anhaltende Einflüsse wurden übernommen.`));
}

/** Change shape, or change back. `text` is what the creature's notes say about the transformation. */
export async function shift(actor, power, text, notes = []) {
  if (!isNpc(actor)) return notes;
  const worn = effectsOf(actor).find((e) => e.name === SHAPE);
  if (worn) {
    await removeEffect(actor, SHAPE);
    // the place in the order of the round goes back with the initiative
    const combatant = worn.ini ? game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid) : null;
    if (combatant && combatant.initiative !== null) await combatant.update({initiative: Number(combatant.initiative) - Number(worn.ini)});
    notes.push(L(`${actorLabel(actor)} changes back; the numbers on the sheet are as before.`, `${actorLabel(actor)} verwandelt sich zurück; die Werte auf dem Bogen sind wieder wie zuvor.`));
    return notes;
  }
  const other = await sibling(actor);
  if (other) {
    await swapActor(actor, other, notes);
    return notes;
  }
  const shape = parseShape(text);
  const update = {};
  const restore = [];
  const change = (path, to) => {
    const was = num(foundry.utils.getProperty(actor, path));
    if (to === was) return;
    update[path] = to;
    restore.push({path, delta: was - to});
  };
  if (actor.type === 'npcLeader') {
    for (const a of shape.attributes) change(`system.attributes.${a.key}.value`, Math.max(2, num(actor.system.attributes?.[a.key]?.value) + a.delta));
    if (shape.armor) change('system.armorValue', Math.max(0, shape.armor.set ?? num(actor.system.armorValue) + shape.armor.delta));
  }
  if (shape.ini) change('system.ini', num(actor.system.ini) + shape.ini);
  if (Object.keys(update).length) await actor.update(update);
  await addEffect(actor, SHAPE, {value: power, restore, ini: shape.ini || 0});
  if (shape.ini) {
    const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
    if (combatant && combatant.initiative !== null) await combatant.update({initiative: Number(combatant.initiative) + shape.ini});
  }
  const what = String(text ?? '').replace(/^[^:]*:\s*/, '').trim();
  notes.push(`${actorLabel(actor)} – ${power}${what ? `: ${what}` : ''}`);
  notes.push(restore.length
    ? L('The numbers the text gives are on the sheet now; attacks and traits of the new shape are yours to use.', 'Die im Text genannten Werte stehen jetzt auf dem Bogen; Angriffe und Eigenschaften der neuen Gestalt setzt du selbst ein.')
    : L('The text gives no numbers to change; use the attacks and traits of the new shape.', 'Der Text nennt keine Werte zum Ändern; nutze die Angriffe und Eigenschaften der neuen Gestalt.'));
  return notes;
}

/* -------------------------------------------- */
/*  Surprise and threat                         */
/* -------------------------------------------- */

async function surprise(side) {
  const combat = game.combat;
  if (!combat) return ui.notifications.warn(L('No fight is set up.', 'Es ist kein Kampf angelegt.'));
  const hunters = /^(hunters?|j(ä|ae)ger)$/i.test(side);
  const who = combat.combatants.filter((c) => c.actor && c.initiative !== null && (hunters ? isHunter(c.actor) : isNpc(c.actor)));
  if (!who.length) return ui.notifications.warn(L('Nobody on that side has an initiative yet.', 'Auf dieser Seite hat noch niemand eine Initiative.'));
  const round = Math.max(1, combat.round);
  await combat.setFlag(MODULE_ID, 'surprise', {round, ids: who.map((c) => c.id)});
  await combat.updateEmbeddedDocuments('Combatant', who.map((c) => ({_id: c.id, initiative: Number(c.initiative) + 10})));
  await noteCard(`<header><i class="fas fa-bolt"></i> ${L('Surprise', 'Überraschung')}</header><div class="hxa-line">${hunters
    ? L(`The hunters act with +10 initiative in round ${round}.`, `Die Jäger handeln in Runde ${round} mit Initiative +10.`)
    : L(`The enemies act with +10 initiative in round ${round}.`, `Die Gegner handeln in Runde ${round} mit Initiative +10.`)}</div>`);
}

async function endSurprise(combat) {
  const s = combat.getFlag(MODULE_ID, 'surprise');
  if (!s || combat.round <= s.round) return;
  const back = (s.ids ?? []).map((id) => combat.combatants.get(id)).filter((c) => c && c.initiative !== null).map((c) => ({_id: c.id, initiative: Number(c.initiative) - 10}));
  await combat.unsetFlag(MODULE_ID, 'surprise');
  if (back.length) await combat.updateEmbeddedDocuments('Combatant', back);
}

export const threat = {
  get: () => ({level: 0, markers: 0, ...(setting('threat') ?? {})}),
  async set(data) {
    const now = {...threat.get(), ...data};
    now.level = Math.max(0, num(now.level));
    now.markers = Math.max(0, num(now.markers));
    await game.settings.set(MODULE_ID, 'threat', now);
    return now;
  },
  addMarkers: (n) => threat.set({markers: threat.get().markers + num(n)}),
  addLevel: (n) => threat.set({level: threat.get().level + num(n)}),
  async show() {
    const now = threat.get();
    await noteCard(`<header><i class="fas fa-skull-crossbones"></i> ${L('Threat', 'Bedrohung')}</header><div class="hxa-line">${L('Threat level', 'Bedrohungsstufe')}: <strong>${now.level}</strong> · ${L('threat markers', 'Bedrohungsmarker')}: <strong>${now.markers}</strong></div>`, {gmOnly: true});
  }
};

function onChatMessage(log, text) {
  const m = String(text ?? '').trim().match(/^\/(surprise|threat)\b\s*(.*)$/i);
  if (!m) return true;
  if (!game.user.isGM) {
    ui.notifications.warn(L('Only the GM can do that.', 'Das kann nur der HeXXenmeister.'));
    return false;
  }
  const arg = m[2].trim();
  (async () => {
    if (m[1].toLowerCase() === 'surprise') return surprise(arg);
    // "/threat +2", "/threat -1", "/threat 3" (markers); "/threat level +1", "/threat level 2"; "/threat clear" (markers to 0)
    const level = arg.match(/^(?:level|stufe)\s*([+−–-])?\s*(\d+)$/i);
    const markers = arg.match(/^([+−–-])?\s*(\d+)$/);
    const sign = (s) => (/[−–-]/.test(s) ? -1 : 1);
    if (level) await (level[1] ? threat.addLevel(sign(level[1]) * Number(level[2])) : threat.set({level: Number(level[2])}));
    else if (markers) await (markers[1] ? threat.addMarkers(sign(markers[1]) * Number(markers[2])) : threat.set({markers: Number(markers[2])}));
    else if (/^(clear|leeren)$/i.test(arg)) await threat.set({markers: 0});
    await threat.show();
  })().catch((e) => warn('command failed', e));
  return false;
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerStates(api) {
  const P = api.registerPower;
  const reachText = (actor) => npcProfile(actor).traits.find((tr) => /immun gegen nahkampf/i.test(String(tr.text ?? '')));

  api.states = {shift, threat, surprise};
  api.threat = threat;

  // any transformation that has no handler of its own (workflow.mjs sends them here)
  P('§Verwandlung', {
    uses: ({actor}) => ({id: 'shape', label: effectsOf(actor).some((e) => e.name === SHAPE) ? L('change back', 'zurückverwandeln') : L('transform', 'verwandeln'), cost: {}, max: 9}),
    async react({actor, name, text, notes, power}) {
      await shift(actor, api.displayName(name ?? power ?? 'Verwandlung'), text, notes);
    }
  });
  P(SHAPE, {});

  // creatures that are out of reach while they stand free
  api.registerVirtualPowers((actor) => (isNpc(actor) && game.combat?.started && reachText(actor) ? [REACH] : []));
  P(REACH, {
    async preDamage({side, ctx, actor, attackerActor, notes, first}) {
      if (side !== 'target' || ctx.kind !== 'attack' || ctx.ranged !== false || !isHunter(attackerActor)) return;
      if (!api.bonds || !api.bonds.isFree(actor) || !game.combat?.combatants.some((c) => c.actor?.uuid === actor.uuid)) return;
      const strict = setting('strictRules');
      if (strict) {
        ctx.extra ??= {};
        ctx.extra.failed = true;
        ctx.extra.outOfReach = true;
      }
      if (first('reach')) {
        notes.push(strict
          ? L(`${actorLabel(actor)} stands free and is out of reach of melee attacks: the attack does nothing.`, `${actorLabel(actor)} steht frei und ist für Nahkampfangriffe unerreichbar: Der Angriff bleibt ohne Wirkung.`)
          : L(`${actorLabel(actor)} stands free: by its trait it is immune to melee attacks until it is bound. Take the result back if that applies.`, `${actorLabel(actor)} steht frei: Laut Eigenschaft ist es bis zu einer Bindung immun gegen Nahkampfangriffe. Nimm das Ergebnis zurück, falls das zutrifft.`));
      }
    }
  });

  Hooks.on('combatTurnChange', async (combat, prior) => {
    if (!isActiveGM() || !setting('enabled')) return;
    try {
      await endSurprise(combat);
      // a flyer is only bound for as long as its own turn lasts
      const actor = combat.combatants.get(prior?.combatantId)?.actor;
      if (!actor || !isNpc(actor) || !api.bonds) return;
      if (!npcProfile(actor).traits.some((tr) => /am ende der ini-phase freistehend/i.test(String(tr.text ?? '')))) return;
      const n = await api.bonds.free(actor);
      if (n > 0) await noteCard(`<div class="hxa-line hxa-note"><i class="fas fa-dove"></i> ${L(`${actorLabel(actor)} rises again and stands free.`, `${actorLabel(actor)} steigt wieder auf und steht frei.`)}</div>`, {gmOnly: true});
    } catch (e) {
      warn('turn handling failed', e);
    }
  });
  Hooks.on('chatMessage', onChatMessage);
}
