/**
 * Summoned creatures as tokens.
 *
 * When an enemy summons, the module looks the creature up by its name – among the world's actors first, then in the
 * actor compendia (the world's own, then second edition, then the rest) – puts the tokens on free squares around the
 * caster, adds them to the running fight with their initiative and, when the fight is over, takes them off the map
 * again. A creature found in a compendium is imported once into a folder of its own and reused from there.
 *
 * Whatever cannot be placed (no token of the caster on a scene, no creature of that name) is announced as before.
 * Other packs reach it through api.summons.
 */
import {MODULE_ID, setting, isActiveGM, warn} from './const.mjs';
import {parseSummons, nameForms} from './syntax.mjs';
import {isNpc, actorLabel} from './actor-io.mjs';
import {noteCard} from './chat.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);

const packRank = (p) => (p.metadata?.packageType === 'world' ? 0 : (/2e/i.test(p.collection) ? 1 : (/hexxen-1733-bdr\.npc$/.test(p.collection) ? 3 : 2)));

async function folder() {
  const have = game.folders.find((f) => f.type === 'Actor' && f.getFlag(MODULE_ID, 'summonFolder'));
  return have ?? Folder.create({name: L('Summoned creatures', 'Beschworene Kreaturen'), type: 'Actor', flags: {[MODULE_ID]: {summonFolder: true}}});
}

/** The world actor that stands for a creature of this name; imported from a compendium when the world has none. */
export async function find(name) {
  const forms = nameForms(name).map((n) => n.toLowerCase());
  for (const form of forms) {
    const actor = game.actors.find((a) => isNpc(a) && a.name.toLowerCase() === form);
    if (actor) return actor;
  }
  const packs = game.packs.filter((p) => p.documentName === 'Actor').sort((a, b) => packRank(a) - packRank(b));
  for (const form of forms) {
    for (const pack of packs) {
      const index = pack.index?.size ? pack.index : await pack.getIndex();
      const entry = index.find((e) => ['npcMob', 'npcLeader'].includes(e.type ?? 'npcMob') && String(e.name).toLowerCase() === form);
      if (!entry) continue;
      try {
        return await game.actors.importFromCompendium(pack, entry._id, {folder: (await folder()).id, flags: {[MODULE_ID]: {summonBase: true}}});
      } catch (e) {
        warn('could not import a summoned creature', e);
      }
    }
  }
  return null;
}

/** Free squares around a token, nearest first. */
function squares(scene, origin, count) {
  const size = scene.grid?.size ?? 100;
  const dims = scene.dimensions ?? {width: Infinity, height: Infinity};
  const taken = new Set(scene.tokens.map((t) => `${Math.round(t.x / size)}:${Math.round(t.y / size)}`));
  const ox = Math.round(origin.x / size);
  const oy = Math.round(origin.y / size);
  const out = [];
  for (let r = 1; r <= 8 && out.length < count; r++) {
    for (let dx = -r; dx <= r && out.length < count; dx++) {
      for (let dy = -r; dy <= r && out.length < count; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const [x, y] = [(ox + dx) * size, (oy + dy) * size];
        if (x < 0 || y < 0 || x > dims.width - size || y > dims.height - size || taken.has(`${ox + dx}:${oy + dy}`)) continue;
        taken.add(`${ox + dx}:${oy + dy}`);
        out.push({x, y});
      }
    }
  }
  return out;
}

/**
 * Put `count` tokens of the creature next to the caster and into the fight.
 * @returns {Promise<{placed: number, actor: Actor|null, reason: string|null}>}
 */
export async function place(caster, name, count) {
  if (!isActiveGM() || !setting('placeSummons')) return {placed: 0, actor: null, reason: 'off'};
  const origin = caster?.token ?? caster?.getActiveTokens?.(false, true)?.[0] ?? null;
  const scene = origin?.parent ?? null;
  if (!origin || !scene) return {placed: 0, actor: null, reason: 'noToken'};
  const base = await find(name);
  if (!base) return {placed: 0, actor: null, reason: 'unknown'};
  const spots = squares(scene, origin, Math.max(0, Math.trunc(Number(count) || 0)));
  if (!spots.length) return {placed: 0, actor: base, reason: 'noRoom'};
  const combat = game.combat?.started && (!game.combat.scene || game.combat.scene.id === scene.id) ? game.combat : null;
  const data = [];
  for (const spot of spots) {
    const doc = await base.getTokenDocument({...spot, hidden: origin.hidden, actorLink: false,
      flags: {[MODULE_ID]: {summoned: {by: caster.uuid, round: combat?.round ?? null}}}});
    data.push(doc.toObject());
  }
  const tokens = await scene.createEmbeddedDocuments('Token', data);
  if (combat) {
    const created = await combat.createEmbeddedDocuments('Combatant', tokens.map((tk) => ({tokenId: tk.id, sceneId: scene.id, actorId: tk.actorId, hidden: tk.hidden})));
    const ini = created.map((c) => ({_id: c.id, initiative: Number(c.actor?.getRollData?.().ini ?? c.actor?.system?.ini) || 0}));
    await combat.updateEmbeddedDocuments('Combatant', ini);
  }
  return {placed: tokens.length, actor: base, reason: null};
}

/** The line a card shows after a summoning: what was placed, or what the GM has to place and why. */
export function report(done, name, count) {
  if (done?.placed) {
    const short = done.placed < count ? L(` (room for ${done.placed} of ${count})`, ` (Platz für ${done.placed} von ${count})`) : '';
    return L(`${done.placed} × ${actorLabel(done.actor)} placed next to the caster${short}. They act from the next round on.`,
      `${done.placed} × ${actorLabel(done.actor)} neben dem Beschwörer aufgestellt${short}. Sie handeln ab der nächsten Runde.`);
  }
  const why = {
    noToken: L(' (the caster has no token on a scene)', ' (der Beschwörer hat keine Spielfigur auf einer Szene)'),
    unknown: L(' (no creature of that name in the world or its compendia)', ' (keine Kreatur dieses Namens in der Welt oder ihren Kompendien)'),
    noRoom: L(' (no free square nearby)', ' (kein freies Feld in der Nähe)')
  }[done?.reason] ?? '';
  return L(`Place ${count} × ${name}${why}. They act from the next round on.`, `Stelle ${count} × ${name} auf${why}. Sie handeln ab der nächsten Runde.`);
}

async function onDeleteCombat(combat) {
  if (!isActiveGM() || !setting('enabled') || !setting('placeSummons') || !setting('removeSummons')) return;
  try {
    let gone = 0;
    // only where this fight took place
    const where = new Set([combat.scene?.id, ...combat.combatants.map((c) => c.sceneId)].filter(Boolean));
    for (const scene of game.scenes) {
      if (!where.has(scene.id)) continue;
      const ids = scene.tokens.filter((tk) => tk.getFlag(MODULE_ID, 'summoned')).map((tk) => tk.id);
      if (!ids.length) continue;
      await scene.deleteEmbeddedDocuments('Token', ids);
      gone += ids.length;
    }
    if (gone) await noteCard(`<div class="hxa-line hxa-note"><i class="fas fa-ghost"></i> ${L(`${gone} summoned tokens were taken off the map.`, `${gone} beschworene Spielfiguren wurden von der Karte genommen.`)}</div>`, {gmOnly: true});
  } catch (e) {
    warn('could not remove summoned tokens', e);
  }
}

export function registerSummonSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {name: `HXA.settings.${key}.name`, hint: `HXA.settings.${key}.hint`, scope: 'world', config: true, ...data});
  reg('placeSummons', {type: Boolean, default: true});
  reg('removeSummons', {type: Boolean, default: true});
}

export function registerSummons(api) {
  api.summons = {parse: parseSummons, find, place, report};
  Hooks.on('deleteCombat', onDeleteCombat);
}
