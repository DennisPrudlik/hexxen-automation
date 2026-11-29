/**
 * Bonds: who is in melee with whom.
 *
 * The rules know two states, standing free and bound. A melee attack binds attacker and target to each other, and a
 * bond lasts until one of the two falls or something frees them. The module keeps the pairs (always one enemy and one
 * hunter) in a flag of the fight and
 *   - binds on every melee attack between a hunter and an enemy (not on an insidious attack, not on area attacks),
 *   - lets a hunter who attacks an enemy that others are bound to relieve one of them,
 *   - drops the bonds of whoever falls,
 *   - shows them in the combat tracker and in the hunters' action panel, where they can also be set by hand,
 *   - reminds a bound hunter of what a ranged weapon needs.
 * Nothing is ever refused because of a bond: the table moves faster than any tracker, so the state is a default that
 * the action panel can correct at any time.
 *
 * Other packs reach it through api.bonds.
 */
import {MODULE_ID} from './const.mjs';

const FLAG = 'bonds';
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerBonds(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isNpc = (actor) => A.isNpc(actor);
  const isHunter = (actor) => A.isHunter(actor);
  const fighters = () => [...(game.combat?.combatants ?? [])].map((c) => c.actor).filter(Boolean);
  const byUuid = (uuid) => fighters().find((a) => a.uuid === uuid) ?? null;
  const standing = (actor) => !!actor && (isNpc(actor) ? !actor.statuses?.has('dead') : num(actor.system?.health?.value) > -11);
  const inFight = (actor) => !!game.combat?.started && fighters().some((a) => a.uuid === actor?.uuid);
  const gm = () => L('GM', 'HeXXenmeister');

  /** every bond of the fight as [enemy, hunter], without the fallen */
  const pairs = () => (game.combat?.getFlag(MODULE_ID, FLAG) ?? [])
    .map(([npc, hunter]) => [byUuid(npc), byUuid(hunter)])
    .filter(([npc, hunter]) => standing(npc) && standing(hunter));
  const save = (list) => game.combat?.setFlag(MODULE_ID, FLAG, list.map(([npc, hunter]) => [npc.uuid, hunter.uuid]));
  /** whom this fighter is bound to */
  const of = (actor) => pairs().filter(([npc, hunter]) => npc.uuid === actor?.uuid || hunter.uuid === actor?.uuid).map(([npc, hunter]) => (npc.uuid === actor.uuid ? hunter : npc));
  const count = (actor) => of(actor).length;
  const isFree = (actor) => count(actor) === 0;
  const bound = (a, b) => of(a).some((x) => x.uuid === b?.uuid);
  /** a creature whose traits say it cannot be bound (Riesig) */
  const unbindable = (npc) => A.npcProfile(npc).traits.some((tr) => /nicht gebunden/i.test(String(tr.text ?? '')));
  /** how many bonds the rules allow: four, and more of the tiny ones */
  const limit = (actor, other) => {
    if (!isHunter(actor) || !isNpc(other)) return 4;
    // a narrow alley: nobody can be surrounded
    if (E.combatEffects().some((e) => e.name === '§Enge Gasse')) return 1;
    const tiny = A.npcProfile(other).traits.find((tr) => /^winzig/i.test(String(tr.name ?? '')));
    return tiny ? num(String(tiny.text ?? '').match(/(\d+)\s*pro\s*J/i)?.[1]) || 6 : 4;
  };

  /** Bind an enemy and a hunter. Returns true when the bond is new. `force` also binds what cannot normally be bound. */
  async function bind(a, b, {force = false} = {}) {
    const npc = isNpc(a) ? a : b;
    const hunter = isHunter(a) ? a : b;
    if (!game.combat?.started || !isNpc(npc) || !isHunter(hunter) || !standing(npc) || !standing(hunter)) return false;
    if (!inFight(npc) || !inFight(hunter) || bound(npc, hunter)) return false;
    if (!force && unbindable(npc)) return false;
    // Deckung: a hunter in cover has one enemy at most until the round ends
    if (!force && E.hasEffect(hunter, '§In Deckung') && count(hunter) >= 1) return false;
    // a power that keeps a hunter clear of every enemy until Ini 0
    if (!force && E.hasEffect(hunter, '§Nicht zu binden')) return false;
    await save([...pairs(), [npc, hunter]]);
    return true;
  }
  /** End the bond between two fighters. Returns true when there was one. */
  async function unbind(a, b) {
    if (!bound(a, b)) return false;
    await save(pairs().filter(([npc, hunter]) => !([npc.uuid, hunter.uuid].includes(a.uuid) && [npc.uuid, hunter.uuid].includes(b.uuid))));
    return true;
  }
  /** End bonds of a fighter – all of them, or all but `keep`. Returns how many ended. */
  async function free(actor, {keep = 0, only = null} = {}) {
    const mine = of(actor);
    const gone = (only ? mine.filter((x) => only.some((o) => o.uuid === x.uuid)) : mine).slice(0, Math.max(0, mine.length - keep));
    if (!gone.length) return 0;
    await save(pairs().filter(([npc, hunter]) => !([npc.uuid, hunter.uuid].includes(actor.uuid) && gone.some((x) => [npc.uuid, hunter.uuid].includes(x.uuid)))));
    return gone.length;
  }
  const line = (actor) => of(actor).map(label).join(', ');
  /** a remark when a new bond goes past what the rules allow */
  const crowded = (npc, hunter) => {
    const out = [];
    if (count(hunter) > limit(hunter, npc)) out.push(L(`${label(hunter)} now has more enemies bound than the rules allow (${limit(hunter, npc)}).`, `${label(hunter)} hat nun mehr Gegner an sich gebunden, als die Regeln erlauben (${limit(hunter, npc)}).`));
    if (count(npc) > 4) out.push(L(`More than four hunters are bound to ${label(npc)}.`, `An ${label(npc)} sind mehr als vier Jäger gebunden.`));
    return out;
  };

  api.bonds = {pairs, of, count, isFree, bound, bind, unbind, free, line, unbindable};

  // every fighter has the bond rules while a fight runs
  api.registerVirtualPowers((actor) => (inFight(actor) ? ['§Bindungen'] : []));

  // area attacks bind nobody, and neither do riders that throw the target clear
  const melee = (ctx) => ctx.kind === 'attack' && ctx.ranged === false && !/fläche|mehrfach|area|multi|jägerwurf|wegsto/i.test(JSON.stringify(ctx.effects ?? []));
  const NEEDS_FREE = {Wurfwaffen: 'Schleudermeister', Armbrüste: 'Jagdbereit', Musketen: null};

  P('§Bindungen', {
    async postDamage({side, actor, ctx, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !targetActor || !inFight(targetActor)) return;
      const hunterAttacks = isHunter(actor) && isNpc(targetActor);
      if (!hunterAttacks && !(isNpc(actor) && isHunter(targetActor))) return;
      // a shot from inside a melee: what the weapon asks for
      // an enemy shooting out of a melee: its ranged actions need it to stand free
      if (!hunterAttacks && ctx.ranged === true && !isFree(actor) && first('bond:shot')) {
        notes.push(L(`${label(actor)} is bound (${line(actor)}): an enemy's ranged actions need it to stand free.`, `${label(actor)} ist gebunden (${line(actor)}): Fernkampfhandlungen eines Gegners setzen voraus, dass er freisteht.`));
        return;
      }
      // an insidious attack on something too big for it
      if (hunterAttacks && ctx.ranged === false && ctx.dialog?.insidious && unbindable(targetActor) && first('bond:giant')) {
        notes.push(L(`${label(targetActor)} cannot be attacked insidiously – take the +2 off this attack.`, `${label(targetActor)} kann nicht heimtückisch angegriffen werden – nimm die +2 von diesem Angriff zurück.`));
      }
      if (hunterAttacks && ctx.ranged === true && first('bond:shot')) {
        const lifted = NEEDS_FREE[ctx.name];
        const chosen = ctx.dialog?.options ?? {};
        if (num(chosen.Verzweiflungsschuss) > 0) return;
        if (ctx.name in NEEDS_FREE && !isFree(actor) && !bound(actor, targetActor) && !(lifted && api.hasPower(actor, lifted))) {
          notes.push(L(`${label(actor)} is bound (${line(actor)}): this weapon needs a shooter who stands free, unless a power lifts that.`, `${label(actor)} ist gebunden (${line(actor)}): Diese Waffe verlangt einen freistehenden Schützen, sofern keine Kraft das aufhebt.`));
        }
        if (ctx.name === 'Musketen' && !isFree(targetActor) && !bound(actor, targetActor) && num(chosen['Gezielter Schuss']) < 1) {
          notes.push(L(`${label(targetActor)} is bound (${line(targetActor)}): a musket needs a target that stands free, unless a power lifts that.`, `${label(targetActor)} ist gebunden (${line(targetActor)}): Eine Muskete verlangt ein freistehendes Ziel, sofern keine Kraft das aufhebt.`));
        }
        return;
      }
      if (!melee(ctx) || (hunterAttacks && ctx.dialog?.insidious) || !first('bond')) return;
      const [npc, hunter] = hunterAttacks ? [targetActor, actor] : [actor, targetActor];
      if (!(await bind(npc, hunter))) {
        if (!bound(npc, hunter) && E.hasEffect(hunter, '§In Deckung')) notes.push(L(`${label(hunter)} is in cover: ${label(npc)} does not get bound.`, `${label(hunter)} ist in Deckung: ${label(npc)} wird nicht gebunden.`));
        return;
      }
      notes.push(L(`${label(hunter)} and ${label(npc)} are bound to each other.`, `${label(hunter)} und ${label(npc)} sind aneinander gebunden.`));
      notes.push(...crowded(npc, hunter));
    },
    // relieving a companion: the attacker says who may step back
    attackerReactions: ({actor, ctx, targetActor}) => (isHunter(actor) && isNpc(targetActor) && melee(ctx) && !ctx.dialog?.insidious && standing(targetActor)
      ? of(targetActor).filter((h) => h.uuid !== actor.uuid).map((h) => ({id: `relieve:${h.id}`, label: L(`${label(h)} steps back from ${label(targetActor)}`, `${label(h)} löst sich von ${label(targetActor)}`), cost: {},
        hint: L('you stepped between them', 'du hast dich dazwischengedrängt')})) : null),
    async react({id, targetActor, notes}) {
      const who = String(id).match(/^relieve:(.+)$/)?.[1];
      const friend = who ? of(targetActor).find((h) => h.id === who) : null;
      if (friend && (await unbind(targetActor, friend))) notes.push(L(`${label(friend)} is no longer bound to ${label(targetActor)}.`, `${label(friend)} ist nicht mehr an ${label(targetActor)} gebunden.`));
    },
    async defeated({actor}) {
      // the flag still lists the fallen: rewrite it without them
      if (game.combat?.started) await save(pairs().filter(([npc, hunter]) => npc.uuid !== actor.uuid && hunter.uuid !== actor.uuid));
    },
    actions: ({actor, combat}) => {
      if (!combat?.started || !isHunter(actor)) return null;
      const n = count(actor);
      return [
        {id: 'bond:bind', label: `${L('go into melee with the targeted enemy', 'in den Nahkampf mit dem markierten Gegner gehen')}${n ? ` (${L('bound to', 'gebunden an')}: ${line(actor)})` : ` (${L('you stand free', 'du stehst frei')})`}`, cost: {}, needs: 'npc',
          hint: L('a melee attack does this by itself; the button is for everything else', 'ein Nahkampfangriff erledigt das von selbst; der Knopf ist für alles andere')},
        ...(n ? [{id: 'bond:loose', label: L('you are no longer bound to the targeted enemy', 'du bist nicht mehr an den markierten Gegner gebunden'), cost: {}, needs: 'npc', hint: L('when a power or an effect has freed you', 'wenn eine Kraft oder ein Effekt dich gelöst hat')},
          {id: 'bond:free', label: L(`you stand free again (${n})`, `du stehst wieder frei (${n})`), cost: {}}] : []),
        {id: 'bond:clear', label: `${gm()}: ${L('the targeted enemy stands free', 'der markierte Gegner steht frei')}`, cost: {}, needs: 'npc'}
      ];
    },
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && standing(t));
      if (id === 'bond:bind' && foe) {
        if (await bind(foe, actor, {force: true})) notes.push(L(`${label(actor)} and ${label(foe)} are bound to each other.`, `${label(actor)} und ${label(foe)} sind aneinander gebunden.`), ...crowded(foe, actor));
      } else if (id === 'bond:loose' && foe) {
        if (await unbind(foe, actor)) notes.push(L(`${label(actor)} is no longer bound to ${label(foe)}.`, `${label(actor)} ist nicht mehr an ${label(foe)} gebunden.`));
      } else if (id === 'bond:free') {
        if (await free(actor)) notes.push(L(`${label(actor)} stands free.`, `${label(actor)} steht frei.`));
      } else if (id === 'bond:clear' && foe) {
        if (await free(foe)) notes.push(L(`${label(foe)} stands free.`, `${label(foe)} steht frei.`));
      }
    }
  });

  // --- the rider Wegstoßen: whoever is hit stands free afterwards
  P('+Wegstoßen', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !result?.hit || !isHunter(targetActor) || !first('Wegstoßen')) return;
      const n = await free(targetActor);
      notes.push(`${name('Wegstoßen')}: ${L(`${label(targetActor)} loses all bonds${n ? ` (${n})` : ''} and stands free.`, `${label(targetActor)} verliert alle Bindungen${n ? ` (${n})` : ''} und steht frei.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Core powers that are nothing but bonds                              */
  /* ------------------------------------------------------------------ */

  // --- Wegstoßen: an enemy stands free again; for 1 AP more it bleeds
  P('Wegstoßen', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) ? [
      {id: 'shove', label: L('push the targeted enemy away', 'den markierten Gegner wegstoßen'), cost: {coups: 1}, needs: 'npc', hint: L('one bound to you – or, while you stand free, one bound to a companion. No attack, as often as you like', 'einen an dich gebundenen – oder, solange du freistehst, einen an einen Gefährten gebundenen. Kein Angriff, beliebig oft')},
      {id: 'shove:hard', label: L('push it away, hard', 'ihn kräftig wegstoßen'), cost: {coups: 1, ap: 1}, needs: 'npc', hint: L('it also gains a level of outer damage', 'er erhält zusätzlich eine Stufe äußeren Schaden')}
    ] : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && standing(t));
      if ((id !== 'shove' && id !== 'shove:hard') || !foe) return;
      await free(foe);
      notes.push(`${name('Wegstoßen')}: ${L(`${label(foe)} stands free.`, `${label(foe)} steht frei.`)}`);
      if (id === 'shove:hard') notes.push(`${label(foe)}: ${game.i18n.localize('HXA.influence.outerDamage')} ${await api.addInfluence(foe, 'outerDamage', 1)}`);
    }
  });

  // --- Abtauchen: out of every bond at once (enemies of that name simply slip away; the GM frees them from the panel)
  P('Abtauchen', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) && count(actor) > 0 ? {id: 'dive', label: L('slip away from everyone bound to you', 'dich von allen an dich gebundenen Gegnern lösen'), cost: {coups: 1}} : null),
    async act({id, actor, notes}) {
      if (id === 'dive' && (await free(actor))) notes.push(`${name('Abtauchen')}: ${L(`${label(actor)} stands free.`, `${label(actor)} steht frei.`)}`);
    }
  });

  // --- Deckung: one enemy at most for this round
  P('Deckung', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) ? {id: 'cover', label: L('take cover: at most one enemy bound to you this round', 'in Deckung gehen: in dieser Runde höchstens ein Gegner an dich gebunden'), cost: {ideen: 1},
      hint: L('a free reaction; target the one enemy you keep, or the first stays', 'eine freie Reaktion; markiere den einen Gegner, den du behältst, sonst bleibt der erste')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'cover') return;
      const kept = of(actor).find((f) => (targets ?? []).some((t) => t.uuid === f.uuid)) ?? of(actor)[0] ?? null;
      const gone = await free(actor, {only: of(actor).filter((f) => f.uuid !== kept?.uuid)});
      await E.addEffect(actor, '§In Deckung', {});
      notes.push(`${name('Deckung')}: ${label(actor)} – ${kept ? L(`only ${label(kept)} stays bound`, `nur ${label(kept)} bleibt gebunden`) : L('stands free', 'steht frei')}${gone ? ` (−${gone})` : ''}. ${L('No second enemy can bind this hunter before the round ends.', 'Bis zum Ende der Runde kann kein zweiter Gegner diesen Jäger binden.')}`);
    }
  });

  P('§In Deckung', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§In Deckung');
    }
  });

  P('§Nicht zu binden', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Nicht zu binden');
    }
  });

  // --- Frontschwein: the enemies crowding you are your cover against a shot
  P('Frontschwein', {
    reactions: ({actor, summary}) => (isHunter(actor) && summary.ranged === true && summary.hit && num(summary.total) > 0 && count(actor) > 0 && !/ausweich|dodge/i.test(String(summary.defenseName ?? ''))
      ? {id: 'Frontschwein', label: `${name('Frontschwein')}: −${count(actor)} ${L('damage', 'Schaden')}`, cost: {ideen: 1}, hint: L('the master effect: one point for every enemy bound to you; not after dodging', 'der Meistereffekt: ein Punkt für jeden an dich gebundenen Gegner; nicht nach dem Ausweichen')} : null),
    async react({id, actor, reresolve}) {
      if (id === 'Frontschwein') await reresolve({mods: {bonusDamage: -count(actor)}, spent: ['Frontschwein'], note: `${name('Frontschwein')}: −${count(actor)} ${L('damage', 'Schaden')} (${line(actor)})`});
    }
  });

  // --- Leibgarde: the enemy that was heading for a companion is yours
  P('Leibgarde', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) ? {id: 'guard', label: L('the targeted enemy moves on a companion: bind it to you instead', 'der markierte Gegner zieht auf einen Gefährten: binde ihn stattdessen an dich'), cost: {}, needs: 'npc'} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && standing(t));
      if (id !== 'guard' || !foe) return;
      await free(foe);
      await bind(foe, actor);
      notes.push(`${name('Leibgarde')}: ${L(`${label(foe)} is bound to ${label(actor)}.`, `${label(foe)} ist an ${label(actor)} gebunden.`)}`, ...crowded(foe, actor));
    }
  });

  // --- Verhöhnen and Winken: a free enemy is told where to go
  P('Verhöhnen', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) ? {id: 'taunt', label: L('taunt the targeted enemy (it must stand free)', 'den markierten Gegner verhöhnen (er muss freistehen)'), cost: {ideen: 1}, needs: 'npc'} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && standing(t));
      if (id !== 'taunt' || !foe) return;
      if (!isFree(foe)) await api.gainResource(actor, 'ideen', 1, {overMax: true});
      notes.push(`${name('Verhöhnen')}: ${isFree(foe) ? L(`in its next phase ${label(foe)} must aim every attack and power at ${label(actor)} – as the first target where a power has several.`, `in seiner nächsten Phase muss ${label(foe)} alle Angriffe und Kräfte gegen ${label(actor)} richten – als erstes Ziel, wenn eine Kraft mehrere hat.`) : L(`${label(foe)} is bound (${line(foe)}) – the taunt only works on an enemy that stands free. The Idea is back.`, `${label(foe)} ist gebunden (${line(foe)}) – das Verhöhnen wirkt nur auf einen freistehenden Gegner. Die Idee ist zurück.`)}`);
    }
  });
  P('Winken', {
    actions: ({actor, combat}) => (combat?.started && isHunter(actor) ? {id: 'beckon', label: L('beckon the targeted enemy (it must stand free)', 'den markierten Gegner heranwinken (er muss freistehen)'), cost: {ideen: 1}, needs: 'npc'} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && standing(t));
      if (id !== 'beckon' || !foe) return;
      if (!isFree(foe)) await api.gainResource(actor, 'ideen', 1, {overMax: true});
      const list = fighters().filter((a) => isHunter(a) && standing(a));
      const prey = list[Math.floor(Math.random() * list.length)];
      notes.push(`${name('Winken')}: ${isFree(foe) && prey ? L(`at its next chance ${label(foe)} must go into melee – by lot with ${label(prey)}. A leader takes the place of a mob there if the hunter is full.`, `bei nächster Gelegenheit muss ${label(foe)} in den Nahkampf gehen – per Los mit ${label(prey)}. Ein Anführer verdrängt dort einen Bandengegner, wenn der Jäger voll ist.`) : L(`${label(foe)} is bound – beckoning only works on an enemy that stands free. The Idea is back.`, `${label(foe)} ist gebunden – Winken wirkt nur auf einen freistehenden Gegner. Die Idee ist zurück.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  The combat tracker shows who is bound to whom                       */
  /* ------------------------------------------------------------------ */

  Hooks.on('renderCombatTracker', function onRenderCombatTracker(app, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || !game.combat?.started) return;
    root.querySelectorAll('.hxa-bonds').forEach((el) => el.remove());
    for (const li of root.querySelectorAll('[data-combatant-id]')) {
      const actor = game.combat.combatants.get(li.dataset.combatantId)?.actor;
      const text = actor ? line(actor) : '';
      if (!text) continue;
      const row = document.createElement('div');
      row.className = 'hxa-bonds';
      row.style.cssText = 'font-size:0.75em;opacity:0.8;white-space:normal;line-height:1.2';
      row.title = L('bound to', 'gebunden an');
      row.innerHTML = `<i class="fas fa-link"></i> ${foundry.utils.escapeHTML(text)}`;
      (li.querySelector('.token-name') ?? li).appendChild(row);
    }
  });
}
