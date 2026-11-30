/**
 * Archiv des Wächterbundes VI (second edition): the professions Waffenmeister and Teufelsgeiger, the musical
 * instruments and the cursed ones among them, the optional sway of a werecat over those who live with it, and
 * the environment effects of the volume's adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds are not tracked: Fehdehandschuh werfen drives off the mobs the hunter targets together with the leader.
 * - Ernstfall sends the hunter's own mob friends; friends of other hunters are sent by their owners.
 * - Lehren der Schlacht puts back every level-1 friend used since the round began, for all hunters in the fight.
 * - A fencing school raises the Coup maximum on the sheet by 1 until it is struck again.
 * - The fame of the hunters (Ruhmespunkte) is kept on one hunter and survives fights.
 * - The wearer of the water amulet takes no damage from attacks; other losses of LP are for the table to skip.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const BLADES = MELEE.filter((s) => s !== 'Fausthieb');
const WEAPONS = [...BLADES, 'Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];
const INSTRUMENTS = {Chalumeau: 2, Laute: 4, Theorbe: 4, Marschtrommel: 1, Oboe: 4, Fagott: 4, 'Traversflöte': 3, Trompete: 4, Violine: 5, Viola: 5, 'Laute der Herrlichkeit': 5};
const HEXED = ['Verhextes Instrument', 'Verhextes Orchesterinstrument'];
const FIRE_BOOK = ['Von den Feuerteufeln von Naza’ar', "Von den Feuerteufeln von Naza'ar", 'Von den Feuerteufeln von Nazaar'];

export function registerArchiv6(api) {
  if (!api.gear?.environment || !api.gear?.friends) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, param, counted, hasTrait, byUuid, loseAp, bloodPain, end, env} = T;
  const G = api.gear;
  const F = G.friends;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const rating = (actor, skill) => num([...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skill)?.system?.value);
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const corrupt = (actor, n = 1) => actor.update({'system.vitiation.value': corruption(actor) + n});
  const gm = () => L('GM', 'HeXXenmeisterin');
  const friendsWord = (n) => many(n, L('mob friend', 'Bandenfreund'), L('mob friends', 'Bandenfreunde'));
  const kindText = (actor) => `${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`;
  const demon = (actor) => isNpc(actor) && /dämon|daemon|demon|teufel|devil/i.test(kindText(actor));
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const ownerGone = async (envName) => {
    const owner = await byUuid(running(envName)?.by);
    return !!owner && !alive(owner);
  };

  /* ------------------------------------------------------------------ */
  /*  Waffenmeister                                                       */
  /* ------------------------------------------------------------------ */

  P('Fehdehandschuh werfen', {
    actions: ({combat}) => (fight(combat)
      ? {id: 'gauntlet', cost: {ap: 1}, roll: 'Redekunst', needs: 'npc', hint: L('target the leader bound to you and the mobs bound to you: with more successes than the leader has levels, the others are driven off and count as defeated', 'markiere den an dich gebundenen Anführer und die an dich gebundenen Bandengegner: mit mehr Erfolgen, als der Anführer Stufen hat, werden die anderen verscheucht und gelten als besiegt')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'gauntlet') return;
      const leader = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!leader) {
        notes.push(`${label(actor)}: ${L('target the leader you challenge.', 'markiere den Anführer, den du herausforderst.')}`);
        return;
      }
      if (num(successes) <= level(leader)) {
        notes.push(`${label(actor)} → ${label(leader)}: ${L(`${num(successes)} against level ${level(leader)} – the challenge goes unanswered.`, `${num(successes)} gegen Stufe ${level(leader)} – die Forderung bleibt unbeantwortet.`)}`);
        return;
      }
      const gone = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        if (await api.defeatMob(mob, {source: 'Fehdehandschuh werfen', attackerActor: actor})) gone.push(label(mob));
      }
      notes.push(`${label(actor)} → ${label(leader)}: ${L('the challenge is taken up. Every other enemy bound to you is sent away and counts as defeated', 'die Forderung wird angenommen. Jeder andere an dich gebundene Gegner wird fortgeschickt und gilt als besiegt')}${gone.length ? ` – ${gone.join(', ')}` : L(' (take them off the field).', ' (nimm sie vom Feld).')}`);
    }
  });

  P('Fechtlektionen', {
    rollBonus: ({actor, mode, skillName}) => {
      const lessons = effectOf(actor, '§Fechtlektionen');
      return mode === 'attack' && lessons && lessons.skill === skillName ? num(lessons.value) : 0;
    },
    async rolled({actor, ctx, notes}) {
      if (!game.combat?.started || ctx.kind !== 'attack' || !BLADES.includes(ctx.name) || num(ctx.successes) < 5) return;
      const lessons = effectOf(actor, '§Fechtlektionen');
      if ((lessons && lessons.skill !== ctx.name) || api.isUsed(actor, 'Fechtlektionen', 'round')) return;
      await api.once(actor, 'Fechtlektionen', 'round');
      const value = num(lessons?.value) + 1;
      await E.addEffect(actor, '§Fechtlektionen', {value, skill: ctx.name});
      notes.push(`${label(actor)} – ${name('Fechtlektionen')}: +${value} ${L('on attacks with', 'auf Angriffe mit')} ${name(ctx.name)}`);
    },
    actions: ({actor, combat}) => {
      const lessons = effectOf(actor, '§Fechtlektionen');
      return fight(combat) && lessons
        ? {id: 'lessons', label: L(`start over with another weapon (now +${num(lessons.value)} with ${name(lessons.skill)})`, `mit einer anderen Waffe neu beginnen (jetzt +${num(lessons.value)} mit ${name(lessons.skill)})`), cost: {}, hint: L('the bonus is lost; your next attack with 5 or more successes names the new weapon skill', 'der Bonus verfällt; dein nächster Angriff mit 5 oder mehr Erfolgen bestimmt die neue Waffenfertigkeit')} : null;
    },
    async act({id, actor, notes}) {
      if (id !== 'lessons') return;
      await E.removeEffect(actor, '§Fechtlektionen');
      notes.push(`${label(actor)} – ${name('Fechtlektionen')}: ${L('a new weapon, a new lesson.', 'eine neue Waffe, eine neue Lektion.')}`);
    }
  });

  // --- Fechtschule: the school itself, its students and what they do in a fight
  const STUDENTS = 'Rekruten';
  const students = (actor) => Math.min(5, F.count(actor, STUDENTS));
  const school = (actor) => E.hasEffect(actor, '§Fechtschule');
  P('Fechtschule', {
    actions: ({actor, combat}) => (fight(combat) ? null : (school(actor)
      ? {id: 'school', label: L('strike the fencing school (you leave the town)', 'die Fechtschule abbauen (du verlässt die Stadt)'), cost: {}}
      : {id: 'school', label: L('set up a fencing school', 'eine Fechtschule aufbauen'), cost: {fza: 1}, hint: L('1 downtime action in a village or anything larger: your Coup maximum is 1 higher while it stands', '1 Freizeitaktion in einem Dorf oder größer: dein Coup-Maximum ist um 1 höher, solange sie steht')})),
    async act({id, actor, notes}) {
      if (id !== 'school') return;
      if (school(actor)) {
        await E.removeEffect(actor, '§Fechtschule');
        notes.push(`${label(actor)}: ${L('the school is struck; the Coup maximum is back to normal.', 'die Schule ist abgebaut; das Coup-Maximum ist wieder normal.')}`);
        return;
      }
      await actor.update({'system.resources.coupsMaxMod': res(actor, 'coupsMaxMod') + 1});
      await E.addEffect(actor, '§Fechtschule', {keep: true, restore: {path: 'system.resources.coupsMaxMod', delta: -1}});
      notes.push(`${label(actor)}: ${L('the fencing school stands – Coup maximum +1.', 'die Fechtschule steht – Coup-Maximum +1.')}${api.hasPower(actor, 'Rekruten') ? L(' One recruiting roll is free now.', ' Ein Rekrutierungswurf ist jetzt frei.') : ''}`);
    }
  });
  P('§Fechtschule', {});
  P('Privileg', {});

  P('Rekruten', {
    actions: ({actor, combat}) => (!fight(combat) && school(actor)
      ? {id: 'recruit', label: `${L('recruit students', 'Schüler rekrutieren')} (${F.count(actor, STUDENTS)} / 5)`, cost: {}, roll: 'Redekunst', hint: L('once a day, 1 downtime action (free when the school is set up): one level-1 mob friend per success, five at most; they cost no upkeep', 'einmal am Tag, 1 Freizeitaktion (beim Aufbau der Schule frei): ein Bandenfreund der Stufe 1 pro Erfolg, höchstens fünf; sie kosten keinen Unterhalt')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'recruit') return;
      const come = await F.add(actor, {source: STUDENTS, name: 'Schüler', level: 1, count: num(successes), max: 5});
      notes.push(`${label(actor)}: +${friendsWord(come)} (${L('level', 'Stufe')} 1). ${F.line(actor)}`);
    }
  });

  const fallen = (hunter) => F.groups(hunter).find((g) => num(g.lost) > 0) ?? null;
  P('Schüler retten', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      ...F.groups(actor).filter((g) => num(g.lost) > 0).map((g) => ({id: `save:${g.id}`, label: `${name(g.name)}: ${L('one who fell lives after all', 'einer der Gefallenen lebt doch')} (${num(g.lost)})`, cost: {coups: 1}, hint: L('after your Coups have come back at the end of the fight', 'nachdem deine Coups am Ende des Kampfes zurückgekehrt sind')})),
      {id: 'save:other', label: L('a fallen mob friend of the targeted hunter lives after all', 'ein gefallener Bandenfreund des markierten Jägers lebt doch'), cost: {coups: 1}, needs: 'hunter'}
    ]),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('save:')) return;
      const owner = id === 'save:other' ? hunterIn(targets, actor) : actor;
      const g = owner ? (id === 'save:other' ? fallen(owner) : F.groups(owner).find((x) => x.id === id.slice(5))) : null;
      const back = g ? await F.revive(owner, g.id, 1) : 0;
      if (back < 1) {
        await api.gainResource(actor, 'coups', 1);
        notes.push(`${label(actor)}: ${L('nobody there to save – the Coup is yours again.', 'niemand da, der zu retten wäre – der Coup gehört wieder dir.')}`);
        return;
      }
      notes.push(`${label(actor)} – ${name('Schüler retten')}: ${label(owner)}, ${F.line(owner)}`);
    }
  });

  P('Schaukampf', {
    actions: ({combat}) => (fight(combat) ? null
      : {id: 'show', cost: {fza: 1}, roll: WEAPONS, hint: L('the downtime action for earning money, rolled on a weapon skill: 5 Gulden per success whatever the size of the town', 'die Freizeitaktion Geld verdienen, gewürfelt auf eine Waffenfertigkeit: 5 Gulden pro Erfolg, gleich wie groß die Stadt ist')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'show') return;
      const n = Math.max(0, num(successes));
      notes.push(`${label(actor)} – ${name('Schaukampf')}: ${n * 5} ${L('Gulden', 'Gulden')}${Math.floor(n / 2) > 0 ? L(`, and ${many(Math.floor(n / 2), 'success', 'successes')} for asking around in the crowd (the downtime action Massenbefragung).`, ` und ${many(Math.floor(n / 2), 'Erfolg', 'Erfolge')} für eine Massenbefragung.`) : '.'}`);
    }
  });

  const together = (power, modes, text) => P(power, {
    options: ({actor, mode, skillName}) => (game.combat?.started && modes(mode, skillName) && students(actor) > 0 && res(actor, 'coups') > 0 && !api.isUsed(actor, power, 'combat')
      ? {id: power, label: `${name(power)}: ${text()}`, cost: {coups: 1}, max: 1, hint: L(`once a fight: ${students(actor)} buffer LP, one for each student with you`, `einmal pro Kampf: ${students(actor)} Puffer-Lep, einer für jeden Schüler bei dir`)} : null),
    async rolled({actor, ctx, notes}) {
      if (!picked(ctx, power) || !game.combat?.started || api.isUsed(actor, power, 'combat')) return;
      await api.once(actor, power, 'combat');
      const n = students(actor);
      if (n > 0) await api.addBuffer(actor, n);
      notes.push(`${label(actor)} – ${name(power)}: +${n} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  together('Gemeinsamer Angriff', (mode, skillName) => mode === 'attack' && MELEE.includes(skillName), () => L('your students strike with you', 'deine Schüler schlagen mit dir zu'));
  for (const power of ['Gemeinsame Verteidigung', 'Gemeinsame Verteidung']) together(power, (mode) => mode === 'parry' || mode === 'dodge', () => L('your students cover you', 'deine Schüler decken dich'));

  // --- Ernstfall and Lehren der Schlacht: who was used since the round began
  const usedOf = (g) => num(g.spent) + num(g.hurt) + num(g.doomed);
  const snapshot = () => Object.fromEntries(api.combatants().hunters.map((h) => [h.id, Object.fromEntries(F.groups(h).map((g) => [g.id, usedOf(g)]))]));
  const sentThisRound = (actor) => {
    const base = effectOf(actor, '§Schlachtstand')?.used ?? {};
    let n = 0;
    for (const hunter of api.combatants().hunters) for (const g of F.groups(hunter)) if (num(g.level) === 1) n += Math.max(0, usedOf(g) - num(base[hunter.id]?.[g.id]));
    return n;
  };
  P('Ernstfall', {
    actions: ({actor, combat}) => {
      const ready = F.active(actor);
      return fight(combat) && ready > 0 && !api.isUsed(actor, 'Ernstfall', 'round')
        ? {id: 'charge', label: `${L('set your mob friends on the targeted leader', 'deine Bandenfreunde auf den markierten Anführer hetzen')} (${ready})`, cost: {ap: 1}, input: {min: 1, max: Math.min(5, ready)}, needs: 'npc', hint: L('enter how many (up to 5): a blood die of pain damage each. It is a risky use – they are out of this fight, and a die decides afterwards who is lost', 'Anzahl eintragen (bis zu 5): je ein Blutwürfel Schmerzschaden. Es ist ein riskanter Einsatz – sie fallen für diesen Kampf aus, und danach entscheidet ein Würfel, wer verloren ist')} : null;
    },
    async act({id, actor, value, targets, notes}) {
      if (id !== 'charge') return;
      const leader = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!leader) {
        notes.push(`${label(actor)}: ${L('target a leader.', 'markiere einen Anführer.')}`);
        return;
      }
      await api.once(actor, 'Ernstfall', 'round');
      let left = Math.max(1, Math.min(5, num(value)));
      let sent = 0;
      for (const g of [...F.groups(actor)].sort((a, b) => Number(b.source === STUDENTS) - Number(a.source === STUDENTS))) {
        if (left < 1) break;
        const done = await F.spend(actor, g.id, left, 'hurt');
        left -= done;
        sent += done;
      }
      if (sent < 1) return;
      const dmg = await api.bloodDice(sent);
      if (dmg > 0) await api.damage(leader, dmg, {type: 'pain', source: actor});
      notes.push(`${label(actor)} – ${name('Ernstfall')}: ${friendsWord(sent)} → ${label(leader)}, ${pain(dmg)}. ${F.line(actor)}`);
    }
  });
  P('Lehren der Schlacht', {
    async roundStart({actor}) {
      await E.addEffect(actor, '§Schlachtstand', {used: snapshot()});
    },
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Lehren der Schlacht', 'combat') && sentThisRound(actor) > 0
      ? {id: 'lessons-of-war', label: `${L('those sent this round stay in the fight', 'die in dieser Runde Eingesetzten bleiben im Kampf')} (${sentThisRound(actor)})`, cost: {coups: 1}, hint: L('at Ini 0, once a fight: every level-1 mob friend used this round is ready again next round', 'in Ini 0, einmal pro Kampf: jeder in dieser Runde eingesetzte Bandenfreund der Stufe 1 ist in der nächsten Runde wieder bereit')} : null),
    async act({id, actor, notes}) {
      if (id !== 'lessons-of-war') return;
      await api.once(actor, 'Lehren der Schlacht', 'combat');
      const base = effectOf(actor, '§Schlachtstand')?.used ?? {};
      let back = 0;
      for (const hunter of api.combatants().hunters) {
        for (const g of F.groups(hunter).filter((x) => num(x.level) === 1)) {
          let give = Math.max(0, usedOf(g) - num(base[hunter.id]?.[g.id]));
          if (give < 1) continue;
          back += give;
          await F.update(hunter, g.id, (next) => {
            for (const key of ['doomed', 'hurt', 'spent']) {
              const take = Math.min(num(next[key]), give);
              next[key] = num(next[key]) - take;
              give -= take;
            }
            return next;
          });
        }
      }
      notes.push(`${label(actor)} – ${name('Lehren der Schlacht')}: ${friendsWord(back)} ${L(back === 1 ? 'stays in the fight.' : 'stay in the fight.', back === 1 ? 'bleibt im Kampf.' : 'bleiben im Kampf.')}`);
    }
  });
  P('§Schlachtstand', {});

  /* ------------------------------------------------------------------ */
  /*  Teufelsgeiger                                                       */
  /* ------------------------------------------------------------------ */

  P('Höllenweise', {
    actions: ({actor, combat}) => (fight(combat)
      ? {id: 'tune', label: `${L('play at the targeted enemy', 'dem markierten Gegner aufspielen')} (${L('base damage', 'Grundschaden')} ${corruption(actor)})`, cost: {ap: 2}, roll: 'Fingerfertigkeit', needs: 'npc', hint: L('a ranged attack with your Corruption as base damage; it ignores armour and, like a pistol, also reaches enemies bound to you', 'ein Fernkampfangriff mit deiner Verderbnis als Grundschaden; er ignoriert den Panzerwert und trifft wie eine Pistole auch an dich gebundene Gegner')} : null),
    async act({id, actor, targets, successes}) {
      if (id !== 'tune') return;
      const target = (targets ?? []).find((a) => isLeader(a) && alive(a)) ?? (targets ?? []).find((a) => isNpc(a) && alive(a));
      if (!target) return;
      await api.resolve(null, {kind: 'attack', name: 'Höllenweise', successes: num(successes), baseDamage: corruption(actor), damageType: 'normal', ranged: true, effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: true, extra: {mods: {ignoreArmor: true}}, notes: []}, actor, target, {defense: 0});
    }
  });

  const music = (actor) => num(E.effectValue(actor, '§Kraft der Musik'));
  P('Kraft der Musik', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || api.isUsed(actor, 'Kraft der Musik: Finale', 'combat')) return null;
      const n = music(actor);
      return [
        ...(n < 5 && !api.isUsed(actor, 'Kraft der Musik', 'round') ? [{id: 'music:swell', label: L(`let the music swell (${n} → ${n + 1})`, `die Musik anschwellen lassen (${n} → ${n + 1})`), cost: {}, hint: L('a free action, once a round, up to 5 markers: each adds 1 to the base damage of what you deal', 'eine freie Aktion, einmal pro Runde, bis zu 5 Marker: jeder erhöht den Grundschaden dessen, was du austeilst, um 1')}] : []),
        ...(n > 0 ? [{id: 'music:finale', label: L(`spend ${n === 1 ? 'your marker' : `all ${n} markers`} on the targeted enemy: ${pain(n * 3)}`, `${n === 1 ? 'deinen Marker' : `alle ${n} Marker`} auf den markierten Gegner verbrauchen: ${pain(n * 3)}`), cost: {ap: 2}, needs: 'npc', hint: L('once a fight; after that the power rests until the fight is over', 'einmal pro Kampf; danach ruht die Kraft bis zum Ende des Kampfes')}] : [])
      ];
    },
    async act({id, actor, targets, notes}) {
      const n = music(actor);
      if (id === 'music:swell') {
        if (n >= 5 || api.isUsed(actor, 'Kraft der Musik', 'round')) return;
        await api.once(actor, 'Kraft der Musik', 'round');
        await E.addEffect(actor, '§Kraft der Musik', {value: n + 1});
        notes.push(`${label(actor)} – ${name('Kraft der Musik')}: ${many(n + 1, L('marker', 'Marker'), L('markers', 'Marker'))}`);
      } else if (id === 'music:finale') {
        const target = (targets ?? []).find((a) => isNpc(a) && alive(a));
        if (!target || n < 1) return;
        await api.once(actor, 'Kraft der Musik: Finale', 'combat');
        await E.removeEffect(actor, '§Kraft der Musik');
        await api.damage(target, n * 3, {type: 'pain', source: actor});
        notes.push(`${label(actor)} – ${name('Kraft der Musik')}: ${label(target)}, ${pain(n * 3)}. ${L('The music falls silent for this fight.', 'Die Musik verstummt für diesen Kampf.')}`);
      }
    },
    preDamage({side, actor, ctx, opts, notes}) {
      const n = music(actor);
      if (side !== 'attacker' || ctx.kind !== 'attack' || n < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + n;
      notes.push(`${name('Kraft der Musik')}: +${n} ${L('base damage', 'Grundschaden')}`);
    }
  });
  P('§Kraft der Musik', {});

  P('Teuflische Techniken', {
    actions: ({combat}) => (fight(combat)
      ? {id: 'devil', cost: {ap: 3}, roll: 'Fingerfertigkeit', hint: L('target the mobs you want to win over: one success per mob level makes a mob your mob friend; every success left frees you from one enemy bound to you', 'markiere die Bandengegner, die du für dich gewinnen willst: ein Erfolg pro Bandenstufe macht einen Bandengegner zu deinem Bandenfreund; jeder übrige Erfolg löst dich von einem an dich gebundenen Gegner')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'devil') return;
      let left = Math.max(0, num(successes));
      const won = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        const lvl = level(mob);
        if (lvl > left) continue;
        if (!(await api.defeatMob(mob, {source: 'Teuflische Techniken', attackerActor: actor}))) continue;
        left -= lvl;
        await F.add(actor, {name: mob.name, level: lvl, count: 1});
        won.push(label(mob));
      }
      notes.push(`${label(actor)} – ${name('Teuflische Techniken')}: ${won.length ? `${won.join(', ')} ${L(won.length === 1 ? 'now fights for you' : 'now fight for you', won.length === 1 ? 'kämpft jetzt für dich' : 'kämpfen jetzt für dich')}` : L('nobody changes sides', 'niemand wechselt die Seite')}${left > 0 ? L(`; ${many(left, 'success is', 'successes are')} left – each frees you from one enemy bound to you.`, `; ${many(left, 'Erfolg ist', 'Erfolge sind')} übrig – jeder löst dich von einem an dich gebundenen Gegner.`) : '.'}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Instruments                                                         */
  /* ------------------------------------------------------------------ */

  for (const [instrument, bonus] of Object.entries(INSTRUMENTS)) {
    P(instrument, {
      options: ({actor, mode, skillName, item}) => (mode === 'skill' && skillName === 'Fingerfertigkeit' && api.countItem(actor, item?.name ?? instrument) > 0
        ? {id: instrument, label: `${name(instrument)}: ${L('a performance', 'eine Aufführung')}`, cost: {}, max: 1, hint: `+${bonus}`} : null),
      rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && skillName === 'Fingerfertigkeit' && num(chosen?.[instrument]) ? bonus : 0)
    });
  }

  // --- Laute der Herrlichkeit: a day without music gnaws at its owner
  P('Laute der Herrlichkeit', {
    actions: ({actor, combat, item}) => (fight(combat) || api.countItem(actor, item?.name ?? 'Laute der Herrlichkeit') < 1 ? null : (E.hasEffect(actor, '§Ruf der Laute')
      ? {id: 'lute:play', label: L('make music at last', 'endlich musizieren'), cost: {fza: 1}, hint: L('1 downtime action: the −2 on all tests ends', '1 Freizeitaktion: die −2 auf alle Proben enden')}
      : {id: 'lute:skip', label: L('a day without playing it', 'ein Tag, ohne sie zu spielen'), cost: {}, roll: 'Geistesstärke', hint: L('without a success you are at −2 on all tests until you spend a downtime action on music', 'ohne Erfolg hast du −2 auf alle Proben, bis du eine Freizeitaktion mit Musik verbringst')})),
    async act({id, actor, successes, notes}) {
      if (id === 'lute:play') {
        await E.removeEffect(actor, '§Ruf der Laute');
        notes.push(`${label(actor)}: ${L('the lute is content.', 'die Laute gibt Ruhe.')}`);
      } else if (id === 'lute:skip') {
        if (num(successes) >= 1) {
          notes.push(`${label(actor)}: ${L('resists the call of the lute today.', 'widersteht heute dem Ruf der Laute.')}`);
          return;
        }
        await E.addEffect(actor, '§Ruf der Laute', {keep: true});
        notes.push(`${label(actor)}: ${L('the lute calls – −2 on all tests until it is played.', 'die Laute ruft – −2 auf alle Proben, bis sie gespielt wird.')}`);
      }
    }
  });
  P('§Ruf der Laute', {rollBonus: () => -2});

  // --- Verhextes Instrument: it drinks from the player and gives it back in one blow
  const stored = (actor) => num(E.effectValue(actor, '§Gespeicherte Kraft'));
  for (const hexed of HEXED) {
    P(hexed, {
      actions: ({actor, combat, item}) => {
        if (api.countItem(actor, item?.name ?? hexed) < 1) return null;
        const n = stored(actor);
        if (!fight(combat)) return {id: 'hexed:play', label: `${L('make music on it', 'darauf musizieren')} (${n} / ${level(actor)})`, cost: {fza: 1}, hint: L('1 downtime action: a blood die of pain damage to you, and as many markers on the instrument (never more than your level)', '1 Freizeitaktion: ein Blutwürfel Schmerzschaden für dich und ebenso viele Marker auf dem Instrument (nie mehr als deine Stufe)')};
        return n > 0 ? {id: 'hexed:unleash', label: L(`unleash its power on the targeted mobs (${many(n, 'mob level', 'mob levels')})`, `seine Kraft auf die markierten Bandengegner entfesseln (${many(n, 'Bandenstufe', 'Bandenstufen')})`), cost: {ap: 1}, needs: 'mob', hint: L('a reaction: all markers go; a HeXXen die decides whether you gain 1 Corruption', 'eine Reaktion: alle Marker gehen; ein HeXXenwürfel entscheidet, ob du 1 Verderbnis erhältst')} : null;
      },
      async act({id, actor, targets, notes}) {
        if (id === 'hexed:play') {
          const rolled = await bloodPain(actor);
          const now = Math.min(level(actor), stored(actor) + rolled);
          if (now > 0) await E.addEffect(actor, '§Gespeicherte Kraft', {value: now, keep: true});
          notes.push(`${label(actor)}: ${pain(rolled)} – ${many(now, L('marker', 'Marker'), L('markers', 'Marker'))} ${L('on the instrument', 'auf dem Instrument')}`);
        } else if (id === 'hexed:unleash') {
          let left = stored(actor);
          if (left < 1) return;
          await E.removeEffect(actor, '§Gespeicherte Kraft');
          const gone = [];
          for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
            const lvl = level(mob);
            if (lvl > left) continue;
            if (await api.defeatMob(mob, {source: hexed, attackerActor: actor})) {
              left -= lvl;
              gone.push(label(mob));
            }
          }
          const face = await api.hexxenDie();
          if (face === 'raven') await corrupt(actor);
          notes.push(`${label(actor)} – ${name(hexed)}: ${gone.length ? gone.join(', ') : L('nobody falls', 'niemand fällt')}. ${L('HeXXen die', 'HeXXenwürfel')}: ${face === 'raven' ? L('a success – 1 Corruption.', 'ein Erfolg – 1 Verderbnis.') : L('nothing.', 'nichts.')}`);
        }
      }
    });
  }
  P('§Gespeicherte Kraft', {});

  // --- Teufelstriller-Sonate: learned over days, and demons take the player for no enemy
  P('Teufelstriller-Sonate', {
    actions: ({actor, combat}) => {
      if (fight(combat)) return null;
      if (!E.hasEffect(actor, '§Sonate erlernt')) return {id: 'sonata:learn', label: `${L('practise the sonata', 'die Sonate üben')} (${num(E.effectValue(actor, '§Sonate geübt'))} / 10)`, cost: {fza: 1}, roll: 'Fingerfertigkeit', hint: L('1 downtime action per roll; you must play an instrument. With 10 successes it is learned, at the price of 1 Corruption', '1 Freizeitaktion pro Probe; du musst ein Instrument beherrschen. Mit 10 Erfolgen ist sie erlernt, um den Preis von 1 Verderbnis')};
      return E.hasEffect(actor, '§Teufelstriller') ? null : {id: 'sonata:play', label: L('play the sonata', 'die Sonate spielen'), cost: {}, hint: L('for 24 hours demons do not take you for an enemy – until you attack one yourself', '24 Stunden lang halten Dämonen dich nicht für einen Gegner – bis du selbst einen angreifst')};
    },
    async act({id, actor, successes, notes}) {
      if (id === 'sonata:learn') {
        const now = num(E.effectValue(actor, '§Sonate geübt')) + Math.max(0, num(successes));
        if (now < 10) {
          await E.addEffect(actor, '§Sonate geübt', {value: now, keep: true});
          notes.push(`${label(actor)} – ${name('Teufelstriller-Sonate')}: ${now} / 10 ${L('successes', 'Erfolge')}`);
          return;
        }
        await E.removeEffect(actor, '§Sonate geübt');
        await E.addEffect(actor, '§Sonate erlernt', {keep: true});
        await corrupt(actor);
        notes.push(`${label(actor)}: ${L('the sonata is learned – 1 Corruption.', 'die Sonate ist erlernt – 1 Verderbnis.')}`);
      } else if (id === 'sonata:play') {
        await E.addEffect(actor, '§Teufelstriller', {keep: true});
        notes.push(`${label(actor)}: ${L('the trill hangs in the air. Demons leave you be for a day, unless you strike first.', 'der Triller hängt in der Luft. Dämonen lassen dich einen Tag lang in Ruhe, solange du nicht zuerst zuschlägst.')}`);
      }
    }
  });
  P('§Sonate geübt', {});
  P('§Sonate erlernt', {});
  P('§Teufelstriller', {
    async preDamage({side, actor, ctx, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !demon(targetActor) || !first('Teufelstriller')) return;
      await E.removeEffect(actor, '§Teufelstriller');
      notes.push(`${label(actor)}: ${L('the spell of the sonata is broken – the demons know their enemy again.', 'der Bann der Sonate ist gebrochen – die Dämonen erkennen ihren Feind wieder.')}`);
    }
  });

  // --- the book on the fire devils
  for (const book of FIRE_BOOK) {
    P(book, {
      options: ({actor, mode, skillName, item}) => (mode === 'skill' && skillName === 'Akademisches Wissen' && api.countItem(actor, item?.name ?? book) > 0
        ? {id: 'Feuerteufel-Buch', label: `${name(book)}: ${L('a question about demons', 'eine Frage zu Dämonen')}`, cost: {}, max: 1, hint: '+1'} : null),
      rollBonus: ({actor, mode, skillName, chosen, item}) => {
        if (mode !== 'skill' || api.countItem(actor, item?.name ?? book) < 1) return 0;
        if (skillName === 'Mystisches Wissen') return 1;
        return skillName === 'Akademisches Wissen' && num(chosen?.['Feuerteufel-Buch']) ? 1 : 0;
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Enemies                                                             */
  /* ------------------------------------------------------------------ */

  // --- the sway of a werecat over those who live with it (optional rule)
  const werecat = (actor) => isNpc(actor) && (hasTrait(actor, 'Aura der Katzenherrschaft') || /werkatze|werecat/i.test(String(actor?.name ?? '')));
  const will = (hunter) => num(hunter?.system?.attributes?.WIL?.value) + rating(hunter, 'Geistesstärke');
  const allHunters = () => [...(game.actors ?? [])].filter((a) => A.isHunter(a));
  P('Aura der Katzenherrschaft', {
    uses: () => [
      {id: 'sway:1', label: L('the targeted hunters were near the werecat today (+1)', 'die markierten Jäger hatten heute Kontakt mit der Werkatze (+1)'), cost: {}, max: 99},
      {id: 'sway:3', label: L('the targeted hunters let it into their bedchamber (+3)', 'die markierten Jäger ließen sie in ihr Schlafgemach (+3)'), cost: {}, max: 99}
    ],
    async react({id, targets, notes}) {
      if (!String(id).startsWith('sway:')) return;
      const list = (targets ?? []).filter((a) => A.isHunter(a));
      if (!list.length) {
        notes.push(L('Target the hunters.', 'Markiere die Jäger.'));
        return;
      }
      for (const hunter of list) {
        const now = num(E.effectValue(hunter, '§Katzenherrschaft')) + num(id.slice(5));
        await E.addEffect(hunter, '§Katzenherrschaft', {value: now, keep: true});
        if (now >= will(hunter) && !E.hasEffect(hunter, '§Verfallen')) {
          await E.addEffect(hunter, '§Verfallen', {keep: true});
          notes.push(`${label(hunter)}: ${now} / ${will(hunter)} – ${L('has fallen under the werecat\'s sway: −3 in a fight against one, and no focusing.', 'ist der Werkatze verfallen: −3 im Kampf gegen eine Werkatze und kein Fokussieren.')}`);
        } else {
          notes.push(`${label(hunter)}: ${now} / ${will(hunter)}`);
        }
      }
    },
    async defeated({actor, notes}) {
      const freed = [];
      for (const hunter of allHunters()) {
        if (!E.hasEffect(hunter, '§Katzenherrschaft') && !E.hasEffect(hunter, '§Verfallen')) continue;
        await E.removeEffect(hunter, '§Katzenherrschaft');
        await E.removeEffect(hunter, '§Verfallen');
        freed.push(label(hunter));
      }
      if (freed.length) notes.push(`${label(actor)}: ${L('with its death its sway ends', 'mit ihrem Tod endet ihr Einfluss')} – ${freed.join(', ')}`);
    }
  });
  P('§Katzenherrschaft', {});
  P('§Verfallen', {
    rollBonus: () => (game.combat?.started && api.combatants().npcs.some((n) => alive(n) && werecat(n)) ? -3 : 0)
  });
  P('Winzig', {});
  P('Verwandlung', {});

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Einstürzendes Gebäude: rubble from above, the floor in waves
  const shake = async (notes) => {
    const malus = Math.max(1, Math.min(5, await api.elixirDice(1)));
    await setGroupEffect('§Einstürzendes Gebäude', (e) => ({...e, malus}));
    notes.push(`${name('Einstürzendes Gebäude')}: ${L(`this round the Akrobatik roll is at −${malus}.`, `in dieser Runde gilt für die Akrobatik-Probe −${malus}.`)}`);
  };
  env('Einstürzendes Gebäude', {
    note: () => L('Einstürzendes Gebäude: a hunter who spends 3 or more AP on actions in a round rolls Akrobatik at once (action panel), at a penalty an elixir die sets anew every round. Without a success: a blood die of pain damage and 1 AP gone before the action. The effect ends when the creature it belongs to is beaten.', 'Einstürzendes Gebäude: ein Jäger, der in einer Runde 3 oder mehr Ap für Aktionen ausgibt, würfelt sofort Akrobatik (Aktionsleiste), mit einem Malus, den ein Elixierwürfel jede Runde neu bestimmt. Ohne Erfolg: ein Blutwürfel Schmerzschaden und 1 Ap weniger vor der Aktion. Der Effekt endet, sobald die Kreatur besiegt ist, zu der er gehört.'),
    start: (value, notes) => shake(notes)
  });
  P('§Einstürzendes Gebäude', {
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || !running('Einstürzendes Gebäude')) return;
      if (await ownerGone('Einstürzendes Gebäude')) {
        await end('Einstürzendes Gebäude', false);
        notes.push(`${name('Einstürzendes Gebäude')}: ${L('the walls come to rest.', 'die Mauern kommen zur Ruhe.')}`);
        return;
      }
      await shake(notes);
    },
    actions: ({actor, combat}) => (fight(combat) && running('Einstürzendes Gebäude') && !api.isUsed(actor, 'Einstürzendes Gebäude', 'round')
      ? {id: 'rubble', label: L(`3 or more AP spent on actions (−${num(running('Einstürzendes Gebäude').malus)})`, `3 oder mehr Ap für Aktionen ausgegeben (−${num(running('Einstürzendes Gebäude').malus)})`), cost: {}, roll: 'Akrobatik', mod: -num(running('Einstürzendes Gebäude').malus), hint: L('the penalty is built in', 'der Malus ist eingerechnet')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'rubble' || !running('Einstürzendes Gebäude')) return;
      await api.once(actor, 'Einstürzendes Gebäude', 'round');
      if (num(successes) >= 1) {
        notes.push(`${name('Einstürzendes Gebäude')}: ${label(actor)} ${L('keeps their feet.', 'bleibt auf den Beinen.')}`);
        return;
      }
      const rolled = await bloodPain(actor);
      const lost = await loseAp(actor, 1);
      notes.push(`${name('Einstürzendes Gebäude')}: ${label(actor)} – ${pain(rolled)}${lost ? ', −1 AP' : ''}`);
    }
  });

  // --- fame: earned in one fight, spent after it, counted again in the last one
  const fameHolder = () => allHunters().find((a) => E.hasEffect(a, '§Ruhm der Jäger')) ?? null;
  const fame = () => (fameHolder() ? num(E.effectValue(fameHolder(), '§Ruhm der Jäger')) : 0);
  const addFame = async (n) => {
    const holder = fameHolder() ?? api.combatants().hunters[0] ?? allHunters()[0];
    if (!holder) return 0;
    const now = Math.max(0, fame() + n);
    if (now > 0) await E.addEffect(holder, '§Ruhm der Jäger', {value: now, keep: true});
    else await E.removeEffect(holder, '§Ruhm der Jäger');
    return now;
  };
  const fameWord = (n) => many(n, L('fame point', 'Ruhmespunkt'), L('fame points', 'Ruhmespunkte'));
  env('Ruhmespunkte', {note: () => L(`Ruhmespunkte: what the hunters earn in this fight (${fame()} so far) is kept on one of them. After the fight a point buys 50 Gulden or a piece of information; what is left counts in the last fight.`, `Ruhmespunkte: was die Jäger in diesem Kampf verdienen (bisher ${fame()}), wird bei einem von ihnen notiert. Nach dem Kampf kauft ein Punkt 50 Gulden oder eine Auskunft; was übrig ist, zählt im letzten Kampf.`)});
  P('§Ruhm der Jäger', {
    actions: ({actor, combat}) => (!fight(combat) && E.hasEffect(actor, '§Ruhm der Jäger')
      ? {id: 'fame:spend', label: `${L('spend 1 fame point', '1 Ruhmespunkt ausgeben')} (${fame()})`, cost: {}, hint: L('50 Gulden, or a piece of information the hunters need', '50 Gulden oder eine Auskunft, die die Jäger brauchen')} : null),
    async act({id, actor, notes}) {
      if (id !== 'fame:spend' || !E.hasEffect(actor, '§Ruhm der Jäger')) return;
      notes.push(`${name('Ruhmespunkte')}: ${fameWord(await addFame(-1))} ${L('left.', 'übrig.')}`);
    }
  });

  // --- König beschützen: the guards fall one by one
  const guards = () => num(running('König beschützen')?.guards);
  env('König beschützen', {
    note: () => L(`König beschützen: the king stands in the fight with ${jz()} guards. A free enemy at the start of its phase binds to a guard; an enemy already bound to one at the start of its turn beats him and may go on to the next (the GM's buttons in the action panel). With no guard left the king himself falls the same way. If he lives, the hunters earn 3 fame points.`, `König beschützen: der König steht mit ${jz()} Leibgardisten im Kampf. Ein freistehender Gegner bindet sich zu Beginn seiner Phase an einen Gardisten; ein Gegner, der zu Beginn seines Zuges bereits an einen gebunden ist, besiegt ihn und kann zum nächsten weiterziehen (Schaltflächen der HeXXenmeisterin in der Aktionsleiste). Ist kein Gardist mehr übrig, fällt der König auf dieselbe Weise. Überlebt er, erhalten die Jäger 3 Ruhmespunkte.`),
    start: () => setGroupEffect('§König beschützen', (e) => ({...e, guards: jz(), king: true}))
  });
  P('§König beschützen', {
    actions: ({actor, combat}) => (fight(combat) && running('König beschützen') && leadHunter(actor) && running('König beschützen').king ? [
      {id: 'king:guard', label: `${gm()}: ${guards() > 0 ? L('an enemy bound to a guard beats him', 'ein an einen Gardisten gebundener Gegner besiegt ihn') : L('an enemy reaches the king', 'ein Gegner erreicht den König')} (${many(guards(), L('guard', 'Gardist'), L('guards', 'Gardisten'))})`, cost: {}},
      {id: 'king:safe', label: `${gm()}: ${L('the fight is won and the king lives', 'der Kampf ist gewonnen, und der König lebt')}`, cost: {}}
    ] : null),
    async act({id, notes}) {
      if (!running('König beschützen')?.king) return;
      if (id === 'king:guard') {
        if (guards() > 0) {
          await setGroupEffect('§König beschützen', (e) => ({...e, guards: guards() - 1}));
          notes.push(`${name('König beschützen')}: ${guards() > 0 ? `${many(guards(), L('guard', 'Gardist'), L('guards', 'Gardisten'))} ${L('left', 'übrig')}` : L('the last guard is down – the next attack is on the king.', 'der letzte Gardist liegt am Boden – der nächste Angriff gilt dem König.')}`);
          return;
        }
        await setGroupEffect('§König beschützen', (e) => ({...e, king: false}));
        notes.push(`${name('König beschützen')}: ${L('the king is struck down. Help from outside may still carry him off badly hurt – but the fame for saving him is lost.', 'der König wird niedergestreckt. Hilfe von außen kann ihn noch schwer verletzt fortbringen – der Ruhm für seine Rettung ist jedoch dahin.')}`);
      } else if (id === 'king:safe') {
        await setGroupEffect('§König beschützen', (e) => ({...e, king: false}));
        notes.push(`${name('König beschützen')}: ${L('the king owes the hunters his life', 'der König verdankt den Jägern sein Leben')} – ${fameWord(await addFame(3))}`);
      }
    }
  });

  // --- Arbeiter beschützen: help elsewhere brings fame and more enemies
  env('Arbeiter beschützen', {note: () => L('Arbeiter beschützen: a hunter who stands free at the start of a round may help the workers (action panel) – 2 more mobs enter the fight, and the hunters earn 1 fame point.', 'Arbeiter beschützen: ein Jäger, der zu Beginn einer Runde freisteht, kann den Arbeitern helfen (Aktionsleiste) – 2 weitere Bandengegner betreten den Kampf, und die Jäger erhalten 1 Ruhmespunkt.')});
  P('§Arbeiter beschützen', {
    actions: ({actor, combat}) => (fight(combat) && running('Arbeiter beschützen') && !api.isUsed(actor, 'Arbeiter beschützen', 'round')
      ? {id: 'workers', label: L('come to the workers\' aid', 'den Arbeitern zu Hilfe kommen'), cost: {}, hint: L('only at the start of a round, while you stand free', 'nur zu Beginn einer Runde, solange du freistehst')} : null),
    async act({id, actor, notes}) {
      if (id !== 'workers' || !running('Arbeiter beschützen')) return;
      await api.once(actor, 'Arbeiter beschützen', 'round');
      notes.push(`${label(actor)} – ${name('Arbeiter beschützen')}: ${L('place 2 more mobs', 'stelle 2 weitere Bandengegner auf')} – ${fameWord(await addFame(1))}`);
    }
  });

  // --- Unerwartete Hilfe: fame left over brings volunteers
  env('Unerwartete Hilfe', {
    note: () => L(`Unerwartete Hilfe: for every fame point the hunters still have (${fame()}), 2 level-2 mob friends stand with them in this fight; the points are not used up.`, `Unerwartete Hilfe: für jeden Ruhmespunkt, den die Jäger noch haben (${fame()}), stehen ihnen in diesem Kampf 2 Bandenfreunde der Stufe 2 bei; die Punkte werden dadurch nicht verbraucht.`),
    start: async (value, notes) => {
      const leader = api.combatants().hunters[0];
      if (!leader || fame() < 1) return;
      const come = await F.add(leader, {name: 'Freiwillige Helfer', level: 2, count: fame() * 2, until: 'fight'});
      notes.push(`${name('Unerwartete Hilfe')}: ${label(leader)} +${friendsWord(come)} (${L('level', 'Stufe')} 2)`);
    }
  });

  // --- Blutfluss: slippery ground around the creature
  env('Blutfluss', {note: () => L('Blutfluss: a hunter who moves across the field, or has spent all the AP they started the round with, rolls Akrobatik at −2 (action panel). Without a success they fall: a blood die of pain damage, and a move ends on the spot – ranged attacks stay possible.', 'Blutfluss: ein Jäger, der sich über das Kampfgebiet bewegt oder alle Ap ausgegeben hat, mit denen er die Runde begann, würfelt Akrobatik mit −2 (Aktionsleiste). Ohne Erfolg stürzt er: ein Blutwürfel Schmerzschaden, und eine Bewegung endet an Ort und Stelle – Fernkampfangriffe bleiben möglich.')});
  P('§Blutfluss', {
    actions: ({combat}) => (fight(combat) && running('Blutfluss')
      ? {id: 'slip', label: L('you move, or your AP are all spent', 'du bewegst dich, oder deine Ap sind alle ausgegeben'), cost: {}, roll: 'Akrobatik', mod: -2, hint: L('the −2 is built in', 'die −2 sind eingerechnet')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'slip' || !running('Blutfluss')) return;
      if (num(successes) >= 1) {
        notes.push(`${name('Blutfluss')}: ${label(actor)} ${L('stays upright.', 'bleibt aufrecht.')}`);
        return;
      }
      notes.push(`${name('Blutfluss')}: ${label(actor)} ${L('falls', 'stürzt')} – ${pain(await bloodPain(actor))}`);
    }
  });

  // --- Verstärkung: more of them at every Ini 0, as long as their mistress lives
  env('Verstärkung', {note: (value, text) => L(`Verstärkung: at every Ini 0 a blood die of ${param('Verstärkung') || 'mobs'} joins the fight, until the creature this effect belongs to is destroyed.`, `Verstärkung: in jeder Ini 0 stößt ein Blutwürfel ${param('Verstärkung') || 'Bandengegner'} zum Kampf, bis die Kreatur vernichtet ist, zu der dieser Effekt gehört.`)});
  P('§Verstärkung', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !running('Verstärkung')) return;
      if (await ownerGone('Verstärkung')) {
        await end('Verstärkung', false);
        return;
      }
      const n = await api.bloodDice(1);
      notes.push(`${name('Verstärkung')}: ${n > 0 ? L(`place ${n} more ${param('Verstärkung') || (n === 1 ? 'mob' : 'mobs')}.`, `stelle ${n} weitere ${param('Verstärkung') || 'Bandengegner'} auf.`) : L('nobody comes this round.', 'in dieser Runde kommt niemand.')}`);
    }
  });

  // --- Wasserschlacht: a bucket of water for a burning enemy
  env('Wasserschlacht', {note: () => L('Wasserschlacht: with water at hand a hunter can douse the burning creature for 2 AP (action panel, filling the bucket included) – an attack with Wurfwaffen, base damage 5, pain damage that ignores armour. Summoned phantasms do not mind the water. There are only so many buckets.', 'Wasserschlacht: mit Wasser in Reichweite kann ein Jäger die brennende Kreatur für 2 Ap übergießen (Aktionsleiste, das Füllen des Eimers eingeschlossen) – ein Angriff mit Wurfwaffen, Grundschaden 5, Schmerzschaden, der den Panzerwert ignoriert. Beschworene Phantasmen stört das Wasser nicht. Es gibt nur eine begrenzte Zahl Eimer.')});
  P('§Wasserschlacht', {
    actions: ({combat}) => (fight(combat) && running('Wasserschlacht')
      ? {id: 'douse', label: L('douse the targeted leader', 'den markierten Anführer übergießen'), cost: {ap: 2}, roll: 'Wurfwaffen', needs: 'npc', hint: L('everything that holds for a thrown weapon holds here', 'alles, was für eine Wurfwaffe gilt, gilt auch hier')} : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'douse' || !running('Wasserschlacht')) return;
      const target = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!target) {
        notes.push(`${name('Wasserschlacht')}: ${L('the water only troubles the burning creature itself – target the leader.', 'das Wasser stört nur die brennende Kreatur selbst – markiere den Anführer.')}`);
        return;
      }
      await api.resolve(null, {kind: 'attack', name: 'Wasserschlacht', successes: num(successes), baseDamage: 5, damageType: 'pain', ranged: true, effects: [],
        attackerUuid: actor.uuid, attackerIsHunter: true, extra: {mods: {ignoreArmor: true}}, notes: []}, actor, target, {defense: 0});
    }
  });

  // --- Amulett des Wassers and Bannritual: one hunter carries the fire, the others speak the ban
  const wearer = () => api.combatants().hunters.find((h) => E.hasEffect(h, '§Vom Feuer besessen')) ?? null;
  const banNeed = () => Math.max(1, jz() - (wearer() ? 1 : 0)) * 4;
  env('Amulett des Wassers', {note: () => L('Amulett des Wassers: the hunter who wears the amulet and carries the fire devil says so in the action panel. That hunter loses no LP in this fight and does not count for the creature\'s LP or the ban markers. In their own phase they may roll Geistesstärke against its will: with a success, every success is 1 pain damage to it or one mob beaten. At 0 LP the creature can no longer act and the ritual is finished in peace.', 'Amulett des Wassers: der Jäger, der das Amulett trägt und den Feuerteufel in sich hat, gibt das in der Aktionsleiste an. Er verliert in diesem Kampf keine Lep und zählt weder für die Lep der Kreatur noch für die Bannmarker. In seiner eigenen Phase darf er Geistesstärke gegen ihren Willen würfeln: bei Gelingen ist jeder Erfolg 1 Schmerzschaden für sie oder ein besiegter Bandengegner. Bei 0 Lep kann die Kreatur nicht mehr handeln, und das Ritual wird in Ruhe beendet.')});
  P('§Amulett des Wassers', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || !running('Amulett des Wassers')) return null;
      if (!wearer()) return {id: 'amulet:wear', label: L('I wear the amulet', 'ich trage das Amulett'), cost: {}};
      if (wearer().uuid !== actor.uuid || api.isUsed(actor, 'Amulett des Wassers', 'round')) return null;
      return {id: 'amulet:resist', label: L('turn on the fire within', 'dich gegen das Feuer in dir wenden'), cost: {}, roll: 'Geistesstärke', hint: L('target the mobs you want to beat (one success each); the rest is pain damage to the creature', 'markiere die Bandengegner, die du besiegen willst (je ein Erfolg); der Rest ist Schmerzschaden für die Kreatur')};
    },
    async act({id, actor, targets, successes, notes}) {
      if (!running('Amulett des Wassers')) return;
      if (id === 'amulet:wear') {
        if (wearer()) return;
        await E.addEffect(actor, '§Vom Feuer besessen', {});
        notes.push(`${label(actor)}: ${L('carries the fire devil and is shielded by the amulet – no LP are lost in this fight.', 'trägt den Feuerteufel in sich und wird vom Amulett geschützt – in diesem Kampf gehen keine Lep verloren.')}`);
        return;
      }
      if (id !== 'amulet:resist' || wearer()?.uuid !== actor.uuid) return;
      await api.once(actor, 'Amulett des Wassers', 'round');
      const owner = await byUuid(running('Amulett des Wassers')?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;
      const rolled = Math.max(0, num(successes));
      if (rolled - (owner ? level(owner) : 0) < 1) {
        notes.push(`${label(actor)}: ${L(`${rolled} against level ${owner ? level(owner) : 0} – the fire holds.`, `${rolled} gegen Stufe ${owner ? level(owner) : 0} – das Feuer hält stand.`)}`);
        return;
      }
      let left = rolled;
      const gone = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        if (left < 1) break;
        if (await api.defeatMob(mob, {source: 'Amulett des Wassers', attackerActor: actor})) {
          left -= 1;
          gone.push(label(mob));
        }
      }
      if (left > 0 && owner && alive(owner)) await api.damage(owner, left, {type: 'pain', source: actor});
      notes.push(`${label(actor)} – ${name('Amulett des Wassers')}: ${[gone.join(', '), left > 0 && owner ? `${label(owner)} ${pain(left)}` : ''].filter(Boolean).join('; ') || '–'}`);
    }
  });
  P('§Vom Feuer besessen', {
    preDamage({side, attack, opts, notes}) {
      if (side !== 'target') return;
      opts.bonusDamage = -9999;
      attack.effects = [];
      notes.push(`${name('Amulett des Wassers')}: ${L('the amulet takes the blow.', 'das Amulett fängt den Schlag ab.')}`);
    }
  });

  const banned = async (notes) => {
    const owner = await byUuid(running('Bannritual')?.by);
    await end('Bannritual');
    if (owner && alive(owner)) await A.markDefeated(owner, true);
    notes.push(`${name('Bannritual')}: ${L('the last words are spoken – the creature is banished and the fight is won.', 'die letzten Worte sind gesprochen – die Kreatur ist gebannt und der Kampf gewonnen.')}`);
  };
  const ban = async (n, notes) => {
    const progress = num(running('Bannritual')?.progress) + Math.max(0, n);
    if (progress >= banNeed()) return banned(notes);
    await setGroupEffect('§Bannritual', (e) => ({...e, progress}));
    notes.push(`${name('Bannritual')}: ${progress} / ${banNeed()} ${L('ban markers', 'Bannmarker')}`);
  };
  env('Bannritual', {note: () => L(`Bannritual: once a round a hunter may join the ritual for 1 AP with a roll on Mystisches Wissen (action panel) – 1 ban marker for every 2 successes; with no success at all, 1 penalty level (curse) instead. For every helper who is not a hunter the GM rolls a HeXXen die at Ini 0. With ${banNeed()} markers the creature is banished.`, `Bannritual: einmal pro Runde kann sich ein Jäger für 1 Ap mit einer Probe auf Mystisches Wissen am Ritual beteiligen (Aktionsleiste) – 1 Bannmarker je 2 Erfolge; ganz ohne Erfolg stattdessen 1 Malusstufe (Fluch). Für jeden Helfer, der kein Jäger ist, würfelt die HeXXenmeisterin in Ini 0 einen HeXXenwürfel. Mit ${banNeed()} Markern ist die Kreatur gebannt.`)});
  P('§Bannritual', {
    actions: ({actor, combat}) => (fight(combat) && running('Bannritual') ? [
      ...(wearer()?.uuid === actor.uuid || api.isUsed(actor, 'Bannritual', 'round') ? [] : [{id: 'ban:speak', label: `${L('speak your part of the ban', 'deinen Teil der Bannformel sprechen')} (${num(running('Bannritual').progress)} / ${banNeed()})`, cost: {ap: 1}, roll: 'Mystisches Wissen', hint: L('1 marker for every 2 successes; no success: 1 penalty level (curse)', '1 Marker je 2 Erfolge; kein Erfolg: 1 Malusstufe (Fluch)')}]),
      ...(leadHunter(actor) ? [{id: 'ban:helpers', label: `${gm()}: ${L('helpers at Ini 0 (enter how many)', 'Helfer in Ini 0 (Anzahl eintragen)')}`, cost: {}, input: {min: 1, max: 12}}] : [])
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (!running('Bannritual')) return;
      if (id === 'ban:speak') {
        await api.once(actor, 'Bannritual', 'round');
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the creature\'s will is stronger', 'der Wille der Kreatur ist stärker')} – ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', 1)}`);
          return;
        }
        await ban(Math.floor(num(successes) / 2), notes);
      } else if (id === 'ban:helpers') {
        const rolled = await api.hexxenPool(Math.max(1, num(value)));
        await ban(num(rolled.successes), notes);
      }
    }
  });
}
