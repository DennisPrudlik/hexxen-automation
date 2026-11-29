/**
 * Die Bannreiterei (second edition, 2026): the profession Hundeführer with its pack of hounds, and the general
 * powers Bannketten and Jagdeifer.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * The hounds are mob friends of level 1 (see mob-friends.mjs): a standing group "Meute" whose size is the
 * hunter's rating in Praktisches Wissen, +1 each for Hundestaffel I and II. The pack is read from an item or
 * power effect named "Meute", or from the power "Hundestaffel" itself.
 *
 * Simplifications:
 * - Angriff der Meute announces the action the leader loses; the GM takes it away.
 * - Hundemacht (Coups +1 or LP +2) is a sheet matter.
 * - Hounds that fell are saved with Hundeheilung from the action panel after the fight.
 */

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerBannreiterei(api) {
  const F = api.gear?.friends;
  if (!F) return;
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isLeader = (actor) => actor?.type === 'npcLeader';
  const alive = (actor) => !!actor && !actor.statuses?.has('dead');
  const fight = (combat) => !!combat?.started;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const rating = (actor, skill) => num([...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skill)?.system?.value);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const houndsWord = (n) => many(n, L('hound', 'Hund'), L('hounds', 'Hunde'));
  const chose = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const outOfReach = (actor) => A.npcProfile(actor).traits.some((tr) => TOO_MUCH.test(String(tr.name ?? '')) || tr.type === 'ethereal');
  const TOO_MUCH = /^(riesig|huge|flieger|flyer|schweber|hoverer|ätherischer körper|ethereal body)/i;
  const needLeader = (notes) => notes.push(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));

  /* ------------------------------------------------------------------ */
  /*  Hundestaffel                                                        */
  /* ------------------------------------------------------------------ */

  const PACK = 'Meute';
  const hounds = (actor) => F.count(actor, PACK);
  const readyHounds = (actor) => F.active(actor, PACK);
  F.standing(PACK, {
    level: 1,
    powers: ['Meute', 'Hundestaffel'],
    size: (actor) => rating(actor, 'Praktisches Wissen') + (api.hasPower(actor, 'Hundestaffel I') ? 1 : 0) + (api.hasPower(actor, 'Hundestaffel II') ? 1 : 0),
    restock: () => L('the pack is filled up (1 downtime action)', 'die Meute wird aufgefüllt (1 Freizeitaktion)')
  });
  // sheet effects without a mechanic of their own
  for (const passive of ['Hundestaffel I', 'Hundestaffel II', 'Hundemacht']) P(passive, {});

  P('Spürhund', {
    rollBonus: ({actor, mode, skillName}) => (mode === 'skill' && ['Aufmerksamkeit', 'Recherche'].includes(skillName) ? hounds(actor) : 0)
  });

  P('Kampfhund', {
    options: ({actor, mode}) => (mode === 'attack' && game.combat?.started && hounds(actor) > 0 && !api.isUsed(actor, 'Kampfhund', 'round')
      ? {id: 'Kampfhund', label: `${name('Kampfhund')}: ${L('the hounds join this attack (once per round)', 'die Hunde greifen mit an (einmal pro Runde)')}`, cost: {}, max: 1, hint: `+${hounds(actor)}`} : null),
    rollBonus: ({actor, mode, chosen}) => (mode === 'attack' && num(chosen?.Kampfhund) ? hounds(actor) : 0),
    async rolled({actor, ctx}) {
      if (chose(ctx, 'Kampfhund')) await api.once(actor, 'Kampfhund', 'round');
    }
  });

  // --- Helferhund: a Coup or an Idea per hound at the start of the fight, for anyone
  const HELP = [['coups', 'Coup'], ['ideen', L('Idea', 'Idee')]];
  P('Helferhund', {
    async combatStart({actor, notes}) {
      const n = hounds(actor);
      if (n < 1) return;
      await E.addEffect(actor, '§Helferhund', {value: n});
      notes.push(`${label(actor)} – ${name('Helferhund')}: ${many(n, L('Coup or Idea', 'Coup oder Idee'), L('Coups or Ideas', 'Coups oder Ideen'))} ${L('to take or to give to other hunters (action panel).', 'zum Nehmen oder zum Weitergeben an andere Jäger (Aktionsleiste).')}`);
    }
  });
  P('§Helferhund', {
    actions: ({actor}) => (E.effectValue(actor, '§Helferhund') > 0 ? HELP.flatMap(([key, word]) => [
      {id: `help:${key}`, label: `${name('Helferhund')} (${E.effectValue(actor, '§Helferhund')}): 1 ${word}`, cost: {}},
      {id: `give:${key}`, label: `${name('Helferhund')}: 1 ${word} ${L('for the targeted hunter', 'für den markierten Jäger')}`, cost: {}, needs: 'hunter'}
    ]) : null),
    async act({id, actor, targets, notes}) {
      const [how, key] = String(id).split(':');
      const left = E.effectValue(actor, '§Helferhund');
      if ((how !== 'help' && how !== 'give') || left < 1) return;
      const who = how === 'give' ? (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid) : actor;
      if (!who) return;
      if (left > 1) await E.addEffect(actor, '§Helferhund', {value: left - 1});
      else await E.removeEffect(actor, '§Helferhund');
      const word = HELP.find(([k]) => k === key)?.[1] ?? key;
      const got = await api.gainResource(who, key, 1);
      notes.push(`${label(who)}: +${got} ${word} (${left - 1} ${L('left', 'übrig')})`);
    }
  });

  // --- Verbeißen: up to three hounds hang on to a leader
  P('Verbeißen', {
    actions: ({actor, combat}) => (fight(combat) && readyHounds(actor) > 0
      ? {id: 'bite', label: `${L('set hounds on a leader', 'Hunde auf einen Anführer hetzen')} (${houndsWord(readyHounds(actor))} ${L('ready', 'bereit')})`, cost: {}, input: {min: 1, max: Math.min(3, readyHounds(actor))}, needs: 'npc',
        hint: L('enter how many hounds: a blood die each of penalty levels and as much pain damage for the targeted leader; the hounds sit out the rest of the fight', 'Anzahl der Hunde eintragen: je ein Blutwürfel Malusstufen und ebenso viel Schmerzschaden für den markierten Anführer; die Hunde setzen für den Rest des Kampfes aus')} : null),
    async act({id, actor, value, targets, notes}) {
      if (id !== 'bite') return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!foe) return needLeader(notes);
      const n = await F.spend(actor, PACK, Math.min(3, Math.max(1, num(value))), 'spent');
      if (n < 1) return undefined;
      const rolled = await api.bloodDice(n);
      if (rolled < 1) {
        notes.push(`${houndsWord(n)}: ${L('blood dice 0 – the leader shakes them off.', 'Blutwürfel 0 – der Anführer schüttelt sie ab.')}`);
        return undefined;
      }
      const to = await api.addInfluence(foe, 'penaltyLevel', rolled);
      await api.damage(foe, rolled, {type: 'pain', source: actor});
      notes.push(`${houndsWord(n)}, ${L('blood dice', 'Blutwürfel')} ${rolled}: ${label(foe)} – ${influence('penaltyLevel')} ${to}, ${L(`${rolled} pain damage`, `${rolled} Schmerzschaden`)}`);
      return undefined;
    }
  });

  // --- Hundeheilung: a Coup saves a hound that fell
  const fallen = (actor) => num(F.group(actor, PACK)?.lost);
  P('Hundeheilung', {
    actions: ({actor, combat}) => (!fight(combat) && fallen(actor) > 0 && res(actor, 'coups') > 0
      ? {id: 'mend', label: `${L('save a hound', 'einen Hund retten')} (${houndsWord(fallen(actor))} ${L('fell in the last fight', 'im letzten Kampf gefallen')})`, costPer: {coups: 1}, input: {min: 1, max: Math.min(fallen(actor), res(actor, 'coups'))},
        hint: L('1 Coup per hound: it lives after all', '1 Coup pro Hund: er lebt doch weiter')} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'mend') return;
      const back = await F.revive(actor, PACK, value);
      notes.push(`${label(actor)}: ${houndsWord(back)} ${L(back === 1 ? 'lives' : 'live', back === 1 ? 'lebt weiter' : 'leben weiter')}. ${F.line(actor)}`);
    }
  });

  // --- Angriff der Meute: two hounds cost a leader one action
  P('Angriff der Meute', {
    actions: ({actor, combat}) => (fight(combat) && readyHounds(actor) >= 2 && res(actor, 'coups') >= 2
      ? {id: 'rush', label: name('Angriff der Meute'), cost: {ap: 2, coups: 2}, needs: 'npc',
        hint: L('two hounds: the targeted leader loses one melee or ranged action – once per leader, not against huge, flying, hovering or ethereal ones. The two hounds fall at the end of the fight unless Hundeheilung saves them.', 'zwei Hunde: der markierte Anführer verliert eine Nahkampf- oder Fernkampfhandlung – einmal pro Anführer, nicht gegen riesige, fliegende, schwebende oder ätherische. Die beiden Hunde fallen am Ende des Kampfes, wenn Hundeheilung sie nicht rettet.')} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'rush') return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      const refund = async (why) => {
        await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + 2, 'system.resources.coups': res(actor, 'coups') + 2});
        notes.push(`${why} ${L('AP and Coups are back.', 'Ap und Coups sind zurück.')}`);
      };
      if (!foe) return refund(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));
      if (outOfReach(foe)) return refund(`${label(foe)}: ${L('the hounds cannot get at it.', 'die Hunde kommen nicht an ihn heran.')}`);
      if (E.hasEffect(foe, '§Meute abgewehrt')) return refund(`${label(foe)}: ${L('it has learned to deal with the pack.', 'er weiß inzwischen mit der Meute umzugehen.')}`);
      if ((await F.spend(actor, PACK, 2, 'doomed')) < 2) return refund(L('Two hounds are needed.', 'Es braucht zwei Hunde.'));
      await E.addEffect(foe, '§Meute abgewehrt', {});
      notes.push(`${label(foe)} ${L('loses one melee or ranged action (GM). The pack cannot do this to it again.', 'verliert eine Nahkampf- oder Fernkampfhandlung (HeXXenmeisterin). Die Meute kann ihm das nicht noch einmal antun.')}`);
      return undefined;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  General powers                                                      */
  /* ------------------------------------------------------------------ */

  P('Bannketten', {
    actions: ({combat}) => (fight(combat)
      ? {id: 'chain', label: name('Bannketten'), cost: {ap: 3}, roll: 'Fingerfertigkeit', needs: 'npc',
        hint: L('the targeted leader: its level comes off your successes, a penalty level for each one left; at 5 penalty levels it loses 1 Hex (once per round for the whole group)', 'der markierte Anführer: seine As wird von deinen Erfolgen abgezogen, pro übrigem Erfolg eine Malusstufe; bei 5 Malusstufen verliert er 1 Hex (einmal pro Runde für die ganze Gruppe)')} : null),
    async act({id, actor, targets, successes, combat, notes}) {
      if (id !== 'chain') return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!foe) return needLeader(notes);
      const left = num(successes) - level(foe);
      if (left < 1) {
        notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} – ${L('the chains do not hold.', 'die Ketten halten nicht.')}`);
        return undefined;
      }
      const to = await api.addInfluence(foe, 'penaltyLevel', left);
      notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} → ${influence('penaltyLevel')} ${to}`);
      const round = num(combat?.round ?? game.combat?.round);
      const drained = E.combatEffects().some((e) => e.name === '§Bannketten' && num(e.round) === round);
      if (num(to) >= 5 && !drained && num(foe.system?.hex) > 0) {
        await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Bannketten'), {name: '§Bannketten', round}]);
        await foe.update({'system.hex': num(foe.system.hex) - 1});
        notes.push(`${label(foe)}: −1 Hex (${num(foe.system.hex)})`);
      }
      return undefined;
    }
  });
  P('§Bannketten', {});

  P('Jagdeifer', {
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(actor) || ctx.kind !== 'attack' || num(result.total) < 5 || !first('Jagdeifer')) return;
      const got = await api.gainResource(actor, 'rage', 1);
      if (got > 0) {
        notes.push(`${name('Jagdeifer')}: +1 Rage`);
        return;
      }
      await E.addEffect(actor, '§Jagdeifer', {value: E.effectValue(actor, '§Jagdeifer') + 1});
      notes.push(`${name('Jagdeifer')}: ${L('your Rage is full – give this point to another hunter (action panel).', 'deine Rage ist voll – gib diesen Punkt einem anderen Jäger (Aktionsleiste).')}`);
    }
  });
  P('§Jagdeifer', {
    actions: ({actor}) => (E.effectValue(actor, '§Jagdeifer') > 0
      ? {id: 'pass', label: `${name('Jagdeifer')}: ${L('1 Rage for the targeted hunter', '1 Rage für den markierten Jäger')} (${E.effectValue(actor, '§Jagdeifer')})`, cost: {}, needs: 'hunter'} : null),
    async act({id, actor, targets, notes}) {
      const left = E.effectValue(actor, '§Jagdeifer');
      const who = (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== actor.uuid);
      if (id !== 'pass' || left < 1 || !who) return;
      if (left > 1) await E.addEffect(actor, '§Jagdeifer', {value: left - 1});
      else await E.removeEffect(actor, '§Jagdeifer');
      notes.push(`${label(who)}: +${await api.gainResource(who, 'rage', 1)} Rage`);
    }
  });
}
