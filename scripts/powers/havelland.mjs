/**
 * Havelland – Burg und Macht and Havelland – Sumpf und Sand (both second edition): the profession Landvermesser
 * with its three general powers and the attack rider Zorneswallung.
 * Ruhm und Ehre and Felder, Höfe, Dorfidylle have no rules a fight could use.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds and movement are not tracked: Bodenbeschaffenheit says what it does.
 * - "Counts as focused" cannot be set from outside the roll dialog: the hunter ticks the focus as usual.
 */
import {environmentTools} from './environments.mjs';
import {collect} from '../scripting.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];

export function registerHavelland(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, fight, pain, bloodPain} = T;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const levels = (actor) => A.influenceLevels(actor);
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const ambition = () => game.i18n.localize('HXA.resource.ambition');

  // --- Vermessungen: downtime actions bring Ambition for the whole group
  P('Vermessungen', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'survey', label: L('you received downtime actions (enter how many)', 'du hast Freizeitaktionen erhalten (Anzahl eintragen)'), cost: {}, input: {min: 1, max: 5}, hint: L('1 Ambition for each of them, for you and for every targeted companion', '1 Ambition je Aktion, für dich und für jeden markierten Gefährten')}),
    async act({id, actor, value, targets, notes}) {
      if (id !== 'survey') return;
      const group = [actor, ...(targets ?? []).filter((t) => A.isHunter(t) && t.uuid !== actor.uuid)];
      const got = [];
      for (const h of group) got.push(`${label(h)} +${await api.gainResource(h, 'ambition', Math.max(1, num(value)))}`);
      notes.push(`${name('Vermessungen')}: ${ambition()} – ${got.join(', ')}`);
    }
  });

  // --- Entfernung schätzen: one shot without any penalty dice
  let weighing = false;
  const clear = (args) => {
    if (weighing) return 0;
    weighing = true;
    try {
      const penalties = collect('rollBonus', args.actor, args).reduce((sum, {value}) => {
        const bonus = typeof value === 'number' ? value : num(value?.bonus);
        return bonus < 0 ? sum - bonus : sum;
      }, 0);
      return penalties + num(levels(args.actor).penaltyLevel);
    } finally {
      weighing = false;
    }
  };
  const shot = ({mode, skillName}) => mode === 'attack' && RANGED.includes(skillName);
  P('Entfernung schätzen', {
    options: (args) => (shot(args) ? {id: 'Entfernung schätzen', label: `${name('Entfernung schätzen')}: ${L('no penalty dice on this shot', 'keine Maluswürfel bei diesem Schuss')}`, cost: {ambition: 1}, max: 1, hint: L('it also counts as focused – tick the focus', 'er gilt zudem als fokussiert – setze den Fokus')} : null),
    rollBonus: (args) => (shot(args) && num(args.chosen?.['Entfernung schätzen']) ? clear(args) : 0),
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? {id: 'range', label: L('call the distance for the targeted hunter', 'dem markierten Jäger die Entfernung zurufen'), cost: {ambition: 1}, needs: 'hunter', hint: L('their next ranged attack ignores all penalty dice and counts as focused', 'sein nächster Fernkampfangriff ignoriert alle Maluswürfel und gilt als fokussiert')} : null),
    async act({id, actor, targets, notes}) {
      const friend = (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
      if (id !== 'range' || !friend) return;
      await E.addEffect(friend, '§Entfernung geschätzt', {});
      notes.push(`${label(friend)}: ${L('the next ranged attack is rolled without penalty dice and counts as focused.', 'der nächste Fernkampfangriff wird ohne Maluswürfel gewürfelt und gilt als fokussiert.')}`);
    }
  });
  P('§Entfernung geschätzt', {
    rollBonus: (args) => (shot(args) ? clear(args) : 0),
    async rolled({actor, ctx}) {
      if (ctx.kind === 'attack' && ctx.ranged) await E.removeEffect(actor, '§Entfernung geschätzt');
    }
  });

  // --- Bodenbeschaffenheit: the ground holds no surprises, and a bond can be slipped
  P('Bodenbeschaffenheit', {
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'ambition') > 0 ? [
      ...(api.isUsed(actor, 'Bodenbeschaffenheit', 'round') ? [] : [{id: 'ground', label: L('read the ground for everyone', 'den Boden für alle lesen'), cost: {ambition: 1}, hint: L('a free reaction: this round no hunter has a penalty or extra AP cost for moving because of the ground or the surroundings', 'eine freie Reaktion: in dieser Runde hat kein Jäger Mali oder Ap-Mehrkosten bei Bewegungen durch Untergrund oder Umgebung')}]),
      {id: 'ground:free', label: L('show a hunter the way out of every bond', 'einem Jäger den Weg aus allen Bindungen weisen'), cost: {ap: 1, ambition: 1}, hint: L('the targeted hunter, or you yourself', 'der markierte Jäger, oder du selbst')}
    ] : null),
    async act({id, actor, targets, notes}) {
      if (id === 'ground') {
        await api.once(actor, 'Bodenbeschaffenheit', 'round');
        notes.push(`${name('Bodenbeschaffenheit')}: ${L('this round the ground and the surroundings cost no hunter a penalty or extra AP for moving.', 'in dieser Runde kosten Untergrund und Umgebung keinen Jäger Mali oder zusätzliche Ap bei Bewegungen.')}`);
      } else if (id === 'ground:free') {
        const who = (targets ?? []).find((t) => A.isHunter(t)) ?? actor;
        notes.push(`${label(who)} ${L('is free of all bonds.', 'ist frei von allen Bindungen.')}`);
      }
    }
  });

  // --- Zorneswallung: the hit fills the hunter with rage until it bursts
  P('+Zorneswallung', {
    async postDamage({side, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || !result?.hit || !first(`wrath:${targetActor.uuid}`)) return;
      const rage = res(targetActor, 'rage') + Math.max(1, num(result.net));
      if (rage < 6) {
        await targetActor.update({'system.resources.rage': rage});
        notes.push(`${name('Zorneswallung')}: ${label(targetActor)} – ${game.i18n.localize('HXA.resource.rage')} ${rage}`);
        return;
      }
      await targetActor.update({'system.resources.rage': 0});
      notes.push(`${name('Zorneswallung')}: ${label(targetActor)} ${L('boils over – all Rage gone,', 'kocht über – alle Rage verloren,')} ${pain(await bloodPain(targetActor, 5))}`);
    }
  });
}
