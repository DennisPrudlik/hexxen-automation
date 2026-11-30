/**
 * Mounted combat (Buch der Regeln 2, optional rule "Berittener Kampf").
 *
 * - A hunter needs a riding horse or a war horse (the item on the sheet) and Akrobatik 1. Getting on or off costs 2 AP.
 * - Rider and horse are never bound while the horse moves; no insidious attacks; ranged attacks at −3.
 * - The rider dodges with Akrobatik (the dodge button of the defence card rolls it).
 * - At Ini 0 the rider may halt the horse: then both count as on foot (can be bound, no −3) and the rider gets off for
 *   2 AP. Leaving a moving horse is a fall. A halted horse rides on only when nothing is bound to its rider.
 * - A war horse tramples once a round (attack 8, damage 5): at the target of its rider's melee attack by itself, or at
 *   a targeted enemy from the action panel.
 * - Horses are fellow fighters: riding horse 20 LP, war horse 30 LP, armour 1 (a war horse in harness 2). The damage a
 *   horse has taken stays on its item. A dead or bolting horse throws its rider: 3 blood dice of pain damage, less
 *   the successes of an Akrobatik test.
 * - `/panic N` (GM, 0–5): every rider tests Praktisches Wissen with the horse's discipline (riding horse 2, war
 *   horse 4) as a bonus and N as a penalty; without a success the horse bolts.
 * - A horse's wounds heal by Praktisches Wissen, 1 LP per success, twice a day.
 *
 * The state is the effect `§Beritten {value: 'war'|'riding', itemId, halted, halting, trampled, lost}` that the
 * rider powers of the Fibel already read. Other packs reach this through api.riding.
 */
import {MODULE_ID} from './const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

const MOUNTED = '§Beritten';
const KINDS = {
  riding: {test: /^Reitpferd/i, lep: 20, armour: 1, discipline: 2},
  war: {test: /^Schlachtross/i, lep: 30, armour: 1, discipline: 4}
};
const RIDER_POWERS = ['Fest im Sattel', 'Umkreisen', 'Pferdepfleger', 'Berittener Späher', 'Pferdeharnisch', 'Sattelsprung', 'Niederreiten'];
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];
const kindName = (key) => (key === 'war' ? L('war horse', 'Schlachtross') : L('riding horse', 'Reitpferd'));

/* -------------------------------------------- */
/*  The dodge from the saddle (rolling client)   */
/* -------------------------------------------- */

const saddleDodge = new Map();
/** The dodge button of a defence card was pressed for a rider: the Akrobatik roll that follows is the dodge. */
export function markSaddleDodge(actor) {
  if (actor?.uuid) saddleDodge.set(actor.uuid, Date.now());
}
export const saddleDodgePending = (actor) => Date.now() - (saddleDodge.get(actor?.uuid) ?? 0) < 60000;
export function takeSaddleDodge(actor) {
  const yes = saddleDodgePending(actor);
  saddleDodge.delete(actor?.uuid);
  return yes;
}
const effectsOf = (actor) => actor?.getFlag?.(MODULE_ID, 'effects') ?? [];
/** The rider's state, or null on foot. */
export const mountedState = (actor) => effectsOf(actor).find((e) => e.name === MOUNTED) ?? null;
/** In the saddle of a moving horse. */
export const isRiding = (actor) => {
  const m = mountedState(actor);
  return !!m && !m.halted;
};

export function registerRiding(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isNpc = (actor) => A.isNpc(actor);
  const rating = (actor, skill) => num(actor?.items?.find?.((i) => i.type === 'skill' && i.name === skill)?.system?.value);
  const inFight = (actor) => !!game.combat?.started && game.combat.combatants.some((c) => c.actor?.uuid === actor?.uuid);
  const alive = (actor) => !actor?.statuses?.has('dead');
  const mounted = mountedState;

  /* ------------------------------------------------------------------ */
  /*  Horses                                                              */
  /* ------------------------------------------------------------------ */

  const harness = (actor) => [...(actor?.items ?? [])].some((i) => /^(Pferde|Ross)harnisch|^Harnisch/i.test(i.name)) || api.hasPower(actor, 'Pferdeharnisch');
  const lostOf = (item) => num(item?.flags?.[MODULE_ID]?.horse?.lost);
  /** The horses on the sheet a hunter can ride: [{key, item, max, lost}] (dead ones left out). */
  const horses = (actor) => {
    const out = [];
    for (const item of actor?.items ?? []) {
      const key = Object.keys(KINDS).find((k) => KINDS[k].test.test(item.name));
      if (key && num(item.system?.quantity ?? 1) > 0 && lostOf(item) < KINDS[key].lep) out.push({key, item, max: KINDS[key].lep, lost: lostOf(item)});
    }
    return out;
  };
  /** The horse a rider sits on: {key, item, max, lost, armour, discipline}. */
  const horse = (actor) => {
    const m = mounted(actor);
    if (!m) return null;
    const key = m.value === 'war' ? 'war' : 'riding';
    const item = m.itemId ? actor.items.get(m.itemId) ?? null : null;
    // a quarter's stable has tended it (hexxen-fibel's quarters): discipline +1 and 10 more LP until the next visit
    const stable = E.effectsOf(actor).some((e) => e.name === '§Stallpflege') ? 1 : 0;
    return {key, item, max: KINDS[key].lep + stable * 10, lost: item ? lostOf(item) : num(m.lost), armour: key === 'war' && harness(actor) ? 2 : KINDS[key].armour, discipline: KINDS[key].discipline + stable};
  };
  const discipline = (actor) => horse(actor)?.discipline ?? 0;
  const lepLine = (h) => `${h.max - h.lost}/${h.max} ${L('LP', 'Lep')}`;

  /** The rider leaves the saddle the hard way: 3 blood dice of pain damage, lessened by an Akrobatik test. */
  async function throwRider(actor, notes, reason = '') {
    if (!mounted(actor)) return;
    await E.removeEffect(actor, MOUNTED);
    const fall = await api.bloodDice(3);
    if (fall > 0) await E.addEffect(actor, '§Sturz', {value: fall});
    notes.push(`${label(actor)} ${L('is thrown', 'wird abgeworfen')}${reason ? ` (${reason})` : ''}: ${fall} ${L('pain damage from the fall', 'Schmerzschaden durch den Aufprall')}`
      + (fall > 0 ? ` – ${L(`a test of ${name('Akrobatik')} from the action panel takes 1 off per success (else it lands at Ini 0).`, `eine Probe auf ${name('Akrobatik')} aus der Aktionsleiste nimmt 1 pro Erfolg (sonst trifft er in Ini 0).`)}` : '.'));
  }

  /** Damage to the horse a hunter rides (armour taken off unless `direct`). Returns the LP it lost. */
  async function harmHorse(actor, amount, notes, {direct = false} = {}) {
    const h = horse(actor);
    if (!h) return 0;
    const net = Math.max(0, num(amount) - (direct ? 0 : h.armour));
    const lost = Math.min(h.max, h.lost + net);
    if (h.item) await h.item.update({[`flags.${MODULE_ID}.horse.lost`]: lost});
    else await E.addEffect(actor, MOUNTED, {...stripName(mounted(actor)), lost});
    notes.push(`${L('The horse of', 'Das Pferd von')} ${label(actor)}: ${num(amount)} ${L('damage', 'Schaden')}${direct ? '' : ` − ${h.armour} ${L('armour', 'Panzerung')}`} = ${net} → ${h.max - lost}/${h.max} ${L('LP', 'Lep')}`);
    if (lost >= h.max) {
      notes.push(L('The horse falls.', 'Das Pferd geht zu Boden.') + (h.item ? ` ${L('It stays on the sheet as dead until you remove it.', 'Es bleibt als tot auf dem Bogen, bis du es entfernst.')}` : ''));
      await throwRider(actor, notes, L('the horse is dead', 'das Pferd ist tot'));
    }
    return net;
  }
  const stripName = (effect) => {
    const {name: ignored, ...rest} = effect ?? {};
    return rest;
  };
  const setMounted = (actor, data) => E.addEffect(actor, MOUNTED, {...stripName(mounted(actor)), ...data});

  /** The war horse's trample: attack 8, damage 5, once a round. */
  async function trample(actor, target, notes) {
    const m = mounted(actor);
    const round = num(game.combat?.round);
    if (!m || m.value !== 'war' || !target || !isNpc(target) || !alive(target) || !inFight(actor) || num(m.trampled) === round) return false;
    await setMounted(actor, {trampled: round});
    const {successes} = await api.hexxenPool(8);
    if (successes < 1) {
      notes.push(`${L('The war horse of', 'Das Schlachtross von')} ${label(actor)} ${L('tramples at', 'trampelt nach')} ${label(target)}: ${L('no success.', 'kein Erfolg.')}`);
      return true;
    }
    const before = A.readTarget(target);
    const r = await api.damage(target, 5 + successes, {type: 'normal', source: actor});
    notes.push(`${L('The war horse of', 'Das Schlachtross von')} ${label(actor)} ${L('tramples', 'trampelt')} ${label(target)} ${L('down', 'nieder')}: ${successes} ${L('successes', 'Erfolge')}, ${5 + successes} ${L('damage', 'Schaden')}`
      + (before.armor ? ` (${L('armour', 'Panzerung')} ${before.armor})` : '') + (r?.defeated ? ` – ${L('defeated', 'besiegt')}` : '') + '.');
    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  On foot: getting on, tending the horse                              */
  /* ------------------------------------------------------------------ */

  const riderPower = (actor) => RIDER_POWERS.some((p) => api.hasPower(actor, p));
  // a hurt horse can be tended, a dead one not
  const wounded = (actor) => [...(actor?.items ?? [])].filter((i) => Object.values(KINDS).some((k) => k.test.test(i.name) && lostOf(i) > 0 && lostOf(i) < k.lep));
  const tended = (actor) => num(E.effectsOf(actor).find((e) => e.name === '§Pferd versorgt')?.value);

  // (the list of the actor's other powers is handed in: asking for the powers from in here would never end)
  api.registerVirtualPowers((actor, list = []) => {
    if (!A.isHunter(actor) || mounted(actor)) return [];
    const has = [...(actor.items ?? [])].some((i) => Object.values(KINDS).some((k) => k.test.test(i.name)));
    return has || list.some((i) => RIDER_POWERS.includes(i.name)) ? ['§Reiten'] : [];
  });

  P('§Reiten', {
    actions: ({actor}) => {
      if (mounted(actor)) return null;
      const out = [];
      const cost = inFight(actor) ? {ap: 2} : {};
      if (rating(actor, 'Akrobatik') >= 1) {
        const mine = horses(actor);
        for (const h of mine) out.push({id: `mount:${h.key}:${h.item.id}`, label: `${L('mount', 'aufsitzen')}: ${name(h.item.name)} (${lepLine(h)})`, cost});
        // a rider of the Fibel without a horse on the sheet
        if (!mine.length && riderPower(actor)) for (const key of ['war', 'riding']) out.push({id: `mount:${key}`, label: `${L('mount', 'aufsitzen')} (${kindName(key)})`, cost});
      }
      if (!inFight(actor) && tended(actor) < 2 && rating(actor, 'Praktisches Wissen') >= 1) {
        for (const item of wounded(actor)) out.push({id: `tend:${item.id}`, label: `${L('tend the wounds of', 'Wunden versorgen:')} ${name(item.name)} (−${lostOf(item)} ${L('LP', 'Lep')})`, cost: {}, roll: 'Praktisches Wissen',
          hint: L('1 LP per success, twice a day', '1 Lep pro Erfolg, zweimal am Tag')});
      }
      return out.length ? out : null;
    },
    async act({id, actor, successes, notes}) {
      const [what, key, itemId] = String(id).split(':');
      if (what === 'mount') {
        if (mounted(actor)) return;
        const item = itemId ? actor.items.get(itemId) : null;
        await E.addEffect(actor, MOUNTED, {value: key === 'war' ? 'war' : 'riding', ...(item ? {itemId: item.id} : {})});
        const freed = inFight(actor) ? await api.bonds?.free(actor) : 0;
        notes.push(`${label(actor)} ${L('is in the saddle', 'sitzt im Sattel')} (${item ? name(item.name) : kindName(key)}).`
          + (freed ? ` ${L(`${freed} bond(s) end: a rider is never bound.`, `${freed} Bindung(en) enden: ein Reiter ist nie gebunden.`)}` : ''));
        notes.push(L(`Dodging is done with ${name('Akrobatik')}, ranged attacks are at −3, no insidious attacks.`, `Ausgewichen wird mit ${name('Akrobatik')}, Fernkampfangriffe mit −3, keine heimtückischen Angriffe.`));
      } else if (what === 'tend') {
        const item = actor.items.get(key);
        if (!item || lostOf(item) < 1) return;
        const back = Math.min(lostOf(item), Math.max(0, num(successes)));
        if (back) await item.update({[`flags.${MODULE_ID}.horse.lost`]: lostOf(item) - back});
        await E.addEffect(actor, '§Pferd versorgt', {value: tended(actor) + 1, keep: true});
        notes.push(`${name(item.name)}: +${back} ${L('LP', 'Lep')} (${L('use', 'Anwendung')} ${tended(actor)} ${L('of 2 today', 'von 2 heute')}).`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  In the saddle                                                       */
  /* ------------------------------------------------------------------ */

  P(MOUNTED, {
    actions: ({actor}) => {
      const m = mounted(actor);
      if (!m) return null;
      const fight = inFight(actor);
      const h = horse(actor);
      const out = [];
      if (!fight) out.push({id: 'dismount', label: L('dismount', 'absitzen'), cost: {}});
      else if (m.halted) {
        out.push({id: 'dismount', label: L('dismount', 'absitzen'), cost: {ap: 2}});
        if (api.bonds?.isFree(actor) ?? true) out.push({id: 'ride', label: L('ride on', 'weiterreiten'), cost: {}});
      } else {
        if (!m.halting) out.push({id: 'halt', label: L('halt the horse at Ini 0', 'das Pferd in Ini 0 anhalten'), cost: {}, hint: L('then you count as on foot and can get off for 2 AP', 'dann zählst du als Fußeinheit und kannst für 2 Ap absitzen')});
        out.push({id: 'jump', label: L('jump off the moving horse (a fall)', 'vom laufenden Pferd abspringen (Abwurf)'), cost: {}});
      }
      if (fight && m.value === 'war' && num(m.trampled) !== num(game.combat?.round)) {
        out.push({id: 'trample', label: L('trample (attack 8, damage 5)', 'Niedertrampeln (Angriff 8, Schaden 5)'), cost: {}, needs: 'npc',
          hint: L('once a round; by itself at the target of your melee attack', 'einmal pro Runde; von selbst gegen das Ziel deines Nahkampfangriffs')});
      }
      out.push({id: 'hit', label: `${L('the horse is hit', 'das Pferd wird getroffen')} (${lepLine(h)}, ${L('armour', 'Panzerung')} ${h.armour})`, cost: {}, input: {min: 1, max: 40},
        hint: L('enter the damage before armour', 'den Schaden vor Panzerung eingeben')});
      return out;
    },
    async act({id, actor, value, targets, notes}) {
      const m = mounted(actor);
      if (!m) return;
      if (id === 'dismount') {
        await E.removeEffect(actor, MOUNTED);
        notes.push(`${label(actor)} ${L('is on foot again.', 'ist wieder zu Fuß.')}`);
      } else if (id === 'jump') {
        await throwRider(actor, notes, L('jumped off', 'abgesprungen'));
      } else if (id === 'halt') {
        await setMounted(actor, {halting: true});
        notes.push(`${label(actor)} ${L('reins in: the horse stands from Ini 0.', 'zügelt das Pferd: ab Ini 0 steht es.')}`);
      } else if (id === 'ride') {
        if (!(api.bonds?.isFree(actor) ?? true)) {
          notes.push(L('Bound: the horse cannot move on.', 'Gebunden: das Pferd kann nicht weiter.'));
          return;
        }
        await setMounted(actor, {halted: false, halting: false});
        notes.push(`${label(actor)} ${L('rides on.', 'reitet weiter.')}`);
      } else if (id === 'trample') {
        const target = (targets ?? []).find((x) => isNpc(x) && alive(x));
        if (target) await trample(actor, target, notes);
      } else if (id === 'hit') {
        await harmHorse(actor, Math.max(1, num(value)), notes);
      }
    },
    // shooting from a moving horse is hard (Ruhiger Gang of the Fibel turns it into a bonus)
    rollBonus: ({actor, mode, skillName, chosen}) => (mode === 'attack' && RANGED.includes(skillName) && isRiding(actor) && !chosen?.['Ruhiger Gang'] ? -3 : 0),
    async ini0({actor, notes}) {
      const m = mounted(actor);
      if (!m?.halting) return;
      await setMounted(actor, {halted: true, halting: false});
      notes.push(`${label(actor)}: ${L('the horse stands. Rider and horse count as on foot and can be bound.', 'das Pferd steht. Reiter und Pferd zählen als Fußeinheit und können gebunden werden.')}`);
    },
    async rolled({actor, ctx, notes}) {
      if (ctx?.kind === 'attack' && ctx.dialog?.insidious && isRiding(actor)) {
        notes.push(`${label(actor)}: ${L('no insidious attack from a moving horse – take its bonus off again.', 'kein heimtückischer Angriff vom laufenden Pferd – den Bonus wieder abziehen.')}`);
      }
    },
    // the war horse follows its rider's blow
    async postDamage({side, actor, ctx, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx?.kind !== 'attack' || ctx.ranged !== false || !isNpc(targetActor) || !first('Niedertrampeln')) return;
      if (alive(targetActor)) await trample(actor, targetActor, notes);
    },
    // an enemy's blow may have been meant for the horse (the GM says so)
    reactions: ({side, actor, summary, result}) => (side === 'target' && mounted(actor) && summary?.hit && !summary.opposed && num(result?.damage?.gross ?? summary.total) > 0
      ? {id: `horse:${num(result?.damage?.gross ?? summary.total)}`, label: L('the blow was for the horse', 'der Hieb galt dem Pferd'), cost: {}, hint: L('the GM decides whom an enemy attacks; the rider takes nothing', 'wen ein Gegner angreift, entscheidet die SL; der Reiter erleidet nichts')} : null),
    async react({id, actor, summary, notes, reresolve}) {
      if (!String(id).startsWith('horse:')) return;
      const amount = num(String(id).split(':')[1]) || num(summary?.total);
      await reresolve({successes: 0});
      await harmHorse(actor, amount, notes);
    }
  });

  // the fall: an Akrobatik test softens it, Ini 0 delivers what is left
  const land = async (actor, successes, notes) => {
    const fall = num(E.effectsOf(actor).find((e) => e.name === '§Sturz')?.value);
    await E.removeEffect(actor, '§Sturz');
    const amount = Math.max(0, fall - Math.max(0, num(successes)));
    if (amount > 0) await api.damage(actor, amount, {type: 'pain'});
    notes.push(`${label(actor)} – ${L('the fall', 'der Sturz')}: ${fall}${successes ? ` − ${num(successes)}` : ''} = ${amount} ${L('pain damage', 'Schmerzschaden')}.`);
  };
  P('§Sturz', {
    actions: ({actor}) => (E.hasEffect(actor, '§Sturz') ? {id: 'roll', label: L('roll with the fall', 'den Sturz abrollen'), cost: {}, roll: 'Akrobatik', hint: L('1 less per success', '1 weniger pro Erfolg')} : null),
    async act({id, actor, successes, notes}) {
      if (id === 'roll' && E.hasEffect(actor, '§Sturz')) await land(actor, successes, notes);
    },
    async ini0({actor, notes}) {
      if (E.hasEffect(actor, '§Sturz')) await land(actor, 0, notes);
    },
    async combatEnd({actor, notes}) {
      if (E.hasEffect(actor, '§Sturz')) await land(actor, 0, notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Panic                                                               */
  /* ------------------------------------------------------------------ */

  const panicOf = (actor) => E.effectsOf(actor).find((e) => e.name === '§Panikgefahr') ?? null;
  P('§Panikgefahr', {
    actions: ({actor}) => {
      const p = panicOf(actor);
      if (!p || !mounted(actor)) return null;
      const mod = discipline(actor) - num(p.value);
      const text = `${L('discipline', 'Disziplin')} +${discipline(actor)}, ${L('din', 'Lärm')} −${num(p.value)}`;
      return rating(actor, 'Praktisches Wissen') >= 1
        ? {id: 'test', label: L('discipline test', 'Disziplinprobe'), cost: {}, roll: 'Praktisches Wissen', ...(mod ? {mod} : {}), hint: text}
        : {id: 'untrained', label: L('discipline test (untrained)', 'Disziplinprobe (ungelernt)'), cost: {}, hint: text};
    },
    async act({id, actor, successes, notes}) {
      const p = panicOf(actor);
      if (!p || !['test', 'untrained'].includes(id)) return;
      await E.removeEffect(actor, '§Panikgefahr');
      if (!mounted(actor)) return;
      let got = num(successes);
      if (id === 'untrained') {
        // no rating: the attribute alone, with discipline and din
        const pool = Math.max(0, num(actor.system?.attributes?.WIS?.value) + discipline(actor) - num(p.value));
        got = pool > 0 ? (await api.hexxenPool(pool)).successes : 0;
      }
      if (got >= 1) notes.push(`${label(actor)} ${L('keeps the horse in hand', 'behält das Pferd in der Hand')} (${got} ${L('success(es)', 'Erfolg(e)')}).`);
      else await throwRider(actor, notes, L('the horse bolts', 'das Pferd geht durch'));
    }
  });

  /** GM: danger of panic 0–5 for every rider of the fight (or of the scene). */
  async function panic(level) {
    const n = Math.max(0, Math.min(5, num(level)));
    const riders = (game.combat?.started ? [...game.combat.combatants].map((c) => c.actor) : (canvas?.tokens?.placeables ?? []).map((tk) => tk.actor))
      .filter((a, i, list) => a && A.isHunter(a) && mounted(a) && list.findIndex((x) => x?.uuid === a.uuid) === i);
    for (const r of riders) await E.addEffect(r, '§Panikgefahr', {value: n});
    await api.note(`<header><i class="fas fa-horse"></i> ${L('Danger of panic', 'Panikgefahr')} ${n}</header>`
      + (riders.length ? riders.map((r) => `<div class="hxa-line">${foundry.utils.escapeHTML(label(r))}: ${L('discipline test from the action panel', 'Disziplinprobe aus der Aktionsleiste')} (${name('Praktisches Wissen')}, ${L('horse', 'Pferd')} +${discipline(r)}, ${L('din', 'Lärm')} −${n}).</div>`).join('')
        : `<div class="hxa-line">${L('Nobody is in the saddle.', 'Niemand sitzt im Sattel.')}</div>`));
    return riders.length;
  }

  Hooks.on('chatMessage', function onRidingChat(log, text) {
    const m = String(text ?? '').trim().match(/^\/(panic|panik)(?:\s+(\d+))?\s*$/i);
    if (!m) return true;
    if (!game.user.isGM) ui.notifications.warn(game.i18n.localize('HXA.money.gmOnly'));
    else panic(m[2] ?? 0).catch((e) => console.warn(`${MODULE_ID} | /panic failed`, e));
    return false;
  });

  api.riding = {mounted, isRiding, horse, horses, discipline, harmHorse, throwRider, trample, panic, kinds: KINDS};
}
