/**
 * Unter Wölfen (first edition): the profession Infiltrator with its two general powers, the gear and artefacts
 * of Grauwarthe, the new enemy powers of the werewolf province and the environment effects of its places.
 *
 * The book is first edition and is converted here: Land und Leute → Praktisches Wissen, Hexenkunst → Mystisches
 * Wissen; lightning damage is pain damage; a hunter's test against an enemy's attribute takes the leader's level
 * off the successes, as in the other converted books.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds are not tracked: the hiding place only stops single attacks, and "bound to another hunter" is the
 *   player's word.
 * - Whether the moon shines is rolled once at the start of a fight with a child of the moon; the GM can change it.
 * - A hell artefact's effect and curse are rolled from the panel and kept on the hunter; only those with numbers act.
 * - The MH box a hell artefact holds is not tracked.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];

export function registerUnterWoelfen(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, byUuid, loseAp, end, env} = T;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const levels = (actor) => A.influenceLevels(actor);
  const level = (actor) => Math.max(0, num(actor?.system?.level?.value ?? actor?.system?.level ?? 0));
  const gm = () => L('GM', 'HeXXenmeister');
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const has = (actor, item) => api.countItem(actor, item) > 0;
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const corrupt = (actor, n = 1) => actor.update({'system.vitiation.value': corruption(actor) + n});
  const lost = (result) => num(result?.target?.lepLost) + num(result?.target?.bufferLost);
  const hasTrait = (actor, trait) => T.hasTrait(actor, trait);
  const traitText = (actor, trait) => String(A.npcProfile(actor).traits.find((tr) => String(tr.name ?? '').replace(/\s*\(.*$/, '').trim() === trait)?.text ?? '');
  const werewolf = (actor) => isNpc(actor) && /werw|werew/i.test(`${actor?.system?.strategy ?? ''} ${actor?.name ?? ''} ${A.npcProfile(actor).traits.map((tr) => tr.name).join(' ')}`);
  const unnatural = (actor) => isNpc(actor) && !!actor.system?.isUnnatural;
  const ownerOf = async (envName) => await byUuid(running(envName)?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;
  const dropGroup = (effectName) => E.updateCombatEffects((list) => list.filter((e) => e.name !== effectName));
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  /** the strongest leader among the living enemies: its level comes off a hunter's successes against "the enemy" */
  const watch = () => Math.max(0, ...api.combatants().npcs.filter((n) => isLeader(n) && alive(n)).map(level));
  const box = (item, fits, bonus, text) => P(item, {
    options: (args) => (fits(args) && has(args.actor, args.item?.name ?? item) ? {id: item, label: `${name(item)}: ${text()}`, cost: {}, max: 1, hint: `${bonus > 0 ? '+' : ''}${bonus}`} : null),
    rollBonus: (args) => (fits(args) && num(args.chosen?.[item]) ? bonus : 0)
  });
  const skillRoll = (...skills) => ({mode, skillName}) => mode === 'skill' && skills.includes(skillName);

  /* ------------------------------------------------------------------ */
  /*  Infiltrator: Schattenlenker                                         */
  /* ------------------------------------------------------------------ */

  const hidden = (actor) => E.hasEffect(actor, '§Schattenversteck');
  const barred = (actor) => E.hasEffect(actor, '§Versteck verwirkt');
  const absent = (actor) => E.hasEffect(actor, '§Abwesend');
  const others = (actor) => api.combatants().hunters.filter((h) => h.uuid !== actor.uuid);
  const expose = async (actor, notes, forGood = true) => {
    if (!hidden(actor)) return;
    await E.removeEffect(actor, '§Schattenversteck');
    if (forGood) await E.addEffect(actor, '§Versteck verwirkt', {});
    notes.push(`${label(actor)} ${forGood ? L('gives the hiding place away and cannot return to it in this fight.', 'gibt das Schattenversteck preis und kann in diesem Kampf nicht dorthin zurück.') : L('leaves the hiding place.', 'verlässt das Schattenversteck.')}`);
  };
  P('Schattenversteck', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || absent(actor)) return null;
      if (hidden(actor)) return {id: 'hide:leave', label: L('step out of the hiding place', 'aus dem Schattenversteck treten'), cost: {}, hint: L('you cannot return to it in this fight', 'du kannst in diesem Kampf nicht dorthin zurück')};
      if (barred(actor) || api.isUsed(actor, 'Schattenversteck', 'round')) return null;
      return {id: 'hide', label: L('slip into the hiding place', 'ins Schattenversteck gleiten'), cost: {ap: 1}, roll: 'Heimlichkeit', hint: L(`standing free; the level of the sharpest enemy leader (${watch()}) comes off your successes. Another hunter must stay in the open for each one who hides`, `freistehend; die Stufe des wachsamsten gegnerischen Anführers (${watch()}) wird von deinen Erfolgen abgezogen. Für jeden Versteckten muss ein Jäger im offenen Kampf bleiben`)};
    },
    async act({id, actor, successes, notes}) {
      if (id === 'hide:leave') {
        await expose(actor, notes);
      } else if (id === 'hide') {
        await api.once(actor, 'Schattenversteck', 'round');
        const inShadow = api.combatants().hunters.filter((h) => hidden(h) || absent(h)).length;
        if (inShadow + 1 > api.combatants().hunters.length - inShadow - 1) {
          notes.push(`${label(actor)}: ${L('nobody would be left in the open for you – you stay.', 'für dich bliebe niemand im offenen Kampf – du bleibst.')}`);
          return;
        }
        if (num(successes) - watch() < 1) {
          notes.push(`${label(actor)}: ${L('seen. Try again next round.', 'gesehen. Versuche es in der nächsten Runde erneut.')}`);
          return;
        }
        await E.addEffect(actor, '§Schattenversteck', {});
        notes.push(`${label(actor)} ${L('is in the hiding place: not bound, safe from every attack but those that strike an area, and able to act only on themselves. Anything else gives it away.', 'ist im Schattenversteck: nicht gebunden, sicher vor jedem Angriff außer Flächenwirkungen, und kann nur auf sich selbst wirken. Alles andere gibt es preis.')}`);
      }
    }
  });
  P('§Schattenversteck', {
    preDamage({side, actor, ctx, attack, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || (attack.effects ?? []).some((e) => /fläche|bereich|kegel/i.test(String(e?.text ?? '')))) return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Schattenversteck')}: ${label(actor)} ${L('cannot be attacked there – unless this strikes an area.', 'kann dort nicht angegriffen werden – es sei denn, dies ist eine Flächenwirkung.')}`);
    },
    async postDamage({side, actor, ctx, notes}) {
      if (side === 'attacker' && !picked(ctx, 'Schuss in den Rücken')) await expose(actor, notes);
    },
    async roundStart({actor, notes}) {
      const {hunters} = api.combatants();
      const inShadow = hunters.filter((h) => hidden(h) || absent(h));
      if (inShadow.length > hunters.length - inShadow.length && inShadow[0]?.uuid === actor.uuid) await expose(actor, notes, false);
    }
  });
  P('§Versteck verwirkt', {});
  P('Hilfe aus den Schatten', {
    actions: ({actor, combat}) => (fight(combat) && hidden(actor) ? {id: 'help', label: L('act on someone else without giving yourself away', 'auf jemand anderen wirken, ohne dich preiszugeben'), cost: {ideen: 1}, hint: L('one effect or skill use on another hunter or an enemy, at its usual price – never an attack', 'ein Effekt oder eine Fertigkeitsanwendung auf einen anderen Jäger oder einen Gegner, zu den üblichen Kosten – niemals ein Angriff')} : null),
    act({id, actor, notes}) {
      if (id === 'help') notes.push(`${label(actor)}: ${L('the next thing they do for or against someone leaves them hidden.', 'das Nächste, was er für oder gegen jemanden tut, lässt ihn verborgen.')}`);
    }
  });
  P('Schuss in den Rücken', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName) && hidden(actor)
      ? {id: 'Schuss in den Rücken', label: `${name('Schuss in den Rücken')}: ${L('at an enemy bound to another hunter', 'auf einen an einen anderen Jäger gebundenen Gegner')}`, cost: {ideen: 1}, max: 1, hint: L('+2, and you stay hidden', '+2, und du bleibst verborgen')} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.['Schuss in den Rücken']) ? 2 : 0)
  });
  P('Sammeln', {
    actions: ({actor, combat}) => (fight(combat) && hidden(actor) && !api.isUsed(actor, 'Sammeln', 'combat') && api.boxes.has(actor, 'mh') ? ['coups', 'ideen'].map((key) => ({
      id: `gather:${key}`, label: `${L('sit out this round', 'diese Runde aussetzen')}: +3 ${game.i18n.localize(`HXA.resource.${key}`)}`, cost: {}, hint: L('no actions or reactions this round; costs an MH box; once a fight', 'keine Aktionen oder Reaktionen in dieser Runde; kostet ein Mh-Kästchen; einmal pro Kampf')})) : null),
    async act({id, actor, notes}) {
      const key = String(id).match(/^gather:(coups|ideen)$/)?.[1];
      if (!key || !hidden(actor) || !(await api.once(actor, 'Sammeln', 'combat'))) return;
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 3)} ${game.i18n.localize(`HXA.resource.${key}`)}. ${L('No actions or reactions this round.', 'In dieser Runde keine Aktionen oder Reaktionen.')} ${await api.boxes.pay(actor, 'mh')}`);
    }
  });
  P('Hindernis', {
    allyReactions: ({actor, ctx, summary, targetActor}) => (hidden(actor) && ctx.kind === 'attack' && summary.hit && A.isHunter(targetActor) && res(actor, 'ideen') > 0 && !api.isUsed(actor, `Hindernis:${targetActor.id}`, 'round')
      ? {id: 'Hindernis', label: name('Hindernis'), cost: {ideen: 1}, hint: L('the attack of an enemy the hunter is not bound to hits an obstacle instead; not against attacks on an area; once a round for each companion', 'der Angriff eines Gegners, an den der Jäger nicht gebunden ist, trifft stattdessen ein Hindernis; nicht gegen Flächenangriffe; einmal pro Runde je Gefährte')} : null),
    async react({id, actor, targetActor, reresolve}) {
      if (id !== 'Hindernis' || !targetActor) return;
      await api.once(actor, `Hindernis:${targetActor.id}`, 'round');
      await reresolve({successes: 0, spent: ['Hindernis'], note: `${name('Hindernis')}: ${L('the blow lands on something that stood in the way.', 'der Hieb trifft etwas, das im Weg stand.')}`});
    }
  });
  P('Rettung aus den Schatten', {
    actions: ({actor, combat}) => (fight(combat) && hidden(actor) ? {id: 'swap', label: L('change places with the targeted hunter', 'mit dem markierten Jäger den Platz tauschen'), cost: {ideen: 1}, needs: 'hunter', hint: L('a free reaction: they hide, you take their place, their bonds and the defences they still owe', 'eine freie Reaktion: er verbirgt sich, du übernimmst seinen Platz, seine Bindungen und seine noch ausstehenden Verteidigungen')} : null),
    async act({id, actor, targets, notes}) {
      const friend = (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid && !hidden(t));
      if (id !== 'swap' || !friend || !hidden(actor)) return;
      await E.removeEffect(actor, '§Schattenversteck');
      await E.addEffect(actor, '§Versteck verwirkt', {});
      await E.addEffect(friend, '§Schattenversteck', {});
      notes.push(`${label(friend)} ${L('vanishes into the hiding place;', 'verschwindet im Schattenversteck;')} ${label(actor)} ${L('stands where they stood and cannot hide again in this fight.', 'steht, wo er stand, und kann sich in diesem Kampf nicht mehr verbergen.')}`);
    }
  });
  P('Schattenschlund', {
    actions: ({actor, combat}) => (fight(combat) && hidden(actor) && !api.isUsed(actor, 'Schattenschlund', 'round')
      ? {id: 'maw', label: L('lure the targeted enemy into the hiding place', 'den markierten Gegner ins Schattenversteck locken'), cost: {ideen: 1}, roll: 'Heimlichkeit', needs: 'npc', hint: L('its level comes off your successes; a mob follows anyway. Until Ini 0 it cannot act or be attacked', 'seine Stufe wird von deinen Erfolgen abgezogen; ein Bandengegner folgt ohnehin. Bis Ini 0 kann er weder handeln noch angegriffen werden')} : null),
    async act({id, actor, targets, successes, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (id !== 'maw' || !foe || !hidden(actor)) return;
      await api.once(actor, 'Schattenschlund', 'round');
      if (E.hasEffect(foe, '§Dem Schlund entkommen')) {
        notes.push(`${label(foe)}: ${L('will not be fooled twice.', 'lässt sich kein zweites Mal täuschen.')}`);
        return;
      }
      if (!isMob(foe) && num(successes) - level(foe) < 1) {
        notes.push(`${label(foe)}: ${L('does not take the bait.', 'beißt nicht an.')}`);
        return;
      }
      await E.addEffect(foe, '§Im Schattenschlund', {});
      await E.removeEffect(actor, '§Schattenversteck');
      await E.addEffect(actor, '§Versteck verwirkt', {});
      notes.push(`${label(foe)} ${L('is lost in the shadows until Ini 0: it cannot act and cannot be attacked.', 'ist bis Ini 0 in den Schatten verloren: er kann nicht handeln und nicht angegriffen werden.')} ${label(actor)} ${L('stands free and cannot hide again in this fight.', 'steht frei und kann sich in diesem Kampf nicht mehr verbergen.')}`);
    }
  });
  P('§Im Schattenschlund', {
    preDamage({side, actor, attack, notes}) {
      if (side !== 'target') return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Schattenschlund')}: ${label(actor)} ${L('cannot be attacked before Ini 0.', 'kann vor Ini 0 nicht angegriffen werden.')}`);
    },
    async ini0({actor, notes}) {
      await E.removeEffect(actor, '§Im Schattenschlund');
      await E.addEffect(actor, '§Dem Schlund entkommen', {});
      notes.push(`${label(actor)} ${L('finds the way out of the shadows.', 'findet aus den Schatten heraus.')}`);
    }
  });
  P('§Dem Schlund entkommen', {});
  P('Abwesenheit', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      if (absent(actor)) return [
        ...(api.isUsed(actor, 'Abwesenheit', 'round') ? [] : [{id: 'absent:rest', label: L('Ini 0: recover an elixir die of Coups and of Ideas', 'Ini 0: einen Elixierwürfel Coups und Ideen zurückgewinnen'), cost: {}}]),
        {id: 'absent:return', label: L('Ini 0: come back, into the hiding place', 'Ini 0: zurückkehren, ins Schattenversteck'), cost: {}}
      ];
      return hidden(actor) && !api.combatants().hunters.some(absent)
        ? {id: 'absent:go', label: L('start of the round: leave the fight', 'Rundenbeginn: den Kampf verlassen'), cost: {}, hint: L('your Coups and Ideas are shared out among the others', 'deine Coups und Ideen werden unter den anderen aufgeteilt')} : null;
    },
    async act({id, actor, notes}) {
      if (id === 'absent:go' && hidden(actor)) {
        const friends = others(actor);
        const given = [];
        for (const key of ['coups', 'ideen']) {
          let pool = res(actor, key);
          // one at a time, round and round, until nothing is left or nobody can take more
          for (let i = 0, idle = 0; pool > 0 && friends.length && idle < friends.length; i++) {
            const got = await api.gainResource(friends[i % friends.length], key, 1);
            pool -= got;
            idle = got > 0 ? 0 : idle + 1;
          }
          given.push(`${res(actor, key) - pool} ${game.i18n.localize(`HXA.resource.${key}`)}`);
          await actor.update({[`system.resources.${key}`]: 0});
        }
        await E.removeEffect(actor, '§Schattenversteck');
        await E.addEffect(actor, '§Abwesend', {});
        notes.push(`${label(actor)} ${L('leaves the fight; shared out:', 'verlässt den Kampf; aufgeteilt:')} ${given.join(', ')}.`);
      } else if (id === 'absent:rest' && absent(actor)) {
        await api.once(actor, 'Abwesenheit', 'round');
        notes.push(`${label(actor)}: +${await api.gainResource(actor, 'coups', await api.elixirDice(1))} ${game.i18n.localize('HXA.resource.coups')}, +${await api.gainResource(actor, 'ideen', await api.elixirDice(1))} ${game.i18n.localize('HXA.resource.ideen')}`);
      } else if (id === 'absent:return' && absent(actor)) {
        await E.removeEffect(actor, '§Abwesend');
        await E.addEffect(actor, '§Schattenversteck', {});
        notes.push(`${label(actor)} ${L('is back, in the hiding place.', 'ist zurück, im Schattenversteck.')}`);
      }
    }
  });
  P('§Abwesend', {});

  // --- the two general powers
  P('Spuren verwischen', {
    actions: ({actor, combat}) => (fight(combat) || E.hasEffect(actor, '§Spuren verwischt') ? null
      : {id: 'cover', label: L('cover the tracks of the group', 'die Spuren der Gruppe verwischen'), cost: {}, hint: L('once per town or region, in narrative time: the GM loses all threat markers, and you and the targeted hunters have +2 on Heimlichkeit here', 'einmal pro Stadt oder Gebiet, in Erzählzeit: der HeXXenmeister verliert alle Bedrohungsmarker, und du und die markierten Jäger habt hier +2 auf Heimlichkeit')}),
    async act({id, actor, targets, notes}) {
      if (id !== 'cover') return;
      const group = [actor, ...(targets ?? []).filter((t) => A.isHunter(t) && t.uuid !== actor.uuid)];
      for (const h of group) await E.addEffect(h, '§Spuren verwischt', {keep: true});
      notes.push(`${name('Spuren verwischen')}: ${group.map(label).join(', ')} – ${L('+2 on Heimlichkeit in this region, until someone reveals themselves. The threat markers are gone, the threat level stays.', '+2 auf Heimlichkeit in diesem Gebiet, bis sich jemand offenbart. Die Bedrohungsmarker sind fort, die Bedrohungsstufe bleibt.')}`);
    }
  });
  P('§Spuren verwischt', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Heimlichkeit' ? 2 : 0),
    actions: ({combat}) => (fight(combat) ? null : {id: 'uncover', label: L('you left the region, or the cover is blown', 'du hast das Gebiet verlassen, oder die Tarnung ist aufgeflogen'), cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'uncover') return;
      await E.removeEffect(actor, '§Spuren verwischt');
      notes.push(`${label(actor)}: ${L('the bonus is gone.', 'der Bonus ist dahin.')}`);
    }
  });
  P('Einbruch', {
    options: ({mode}) => (mode === 'skill' ? {id: 'Einbruch', label: `${name('Einbruch')}: ${L('getting into a place you are kept out of', 'an einen Ort gelangen, zu dem du keinen Zutritt hast')}`, cost: {}, max: 1, hint: L('every esprit star counts as a success; a hunter beside you may count theirs so too', 'jeder Espritstern zählt als Erfolg; ein Jäger neben dir darf seine ebenso werten')} : null),
    postRoll({ctx, chosen}) {
      if (!num(chosen?.Einbruch)) return;
      ctx.extra ??= {};
      ctx.extra.breakIn = num(ctx.esprit);
    },
    rolled({actor, ctx, notes}) {
      if (!picked(ctx, 'Einbruch')) return;
      const stars = num(ctx.extra?.breakIn);
      const total = num(ctx.successes) - (ctx.espritUsed ? 0 : Math.floor(stars / 2)) + stars;
      notes.push(`${label(actor)} – ${name('Einbruch')}: ${L(`${many(stars, 'esprit star', 'esprit stars')} as successes – ${total} in all.`, `${many(stars, 'Espritstern', 'Espritsterne')} als Erfolge – insgesamt ${total}.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gear and artefacts                                                  */
  /* ------------------------------------------------------------------ */

  box('Pelzling', skillRoll('Redekunst'), 2, () => L('dealing peacefully with werewolves', 'friedlicher Umgang mit Werwölfen'));
  for (const scent of ['Kräuterduft', 'Kräuterdüfte']) {
    box(scent, skillRoll('Heimlichkeit'), 2, () => L('against the kind of unnatural creature it was made for', 'gegen die Art widernatürlicher Kreaturen, für die er bereitet wurde'));
    P(scent, {
      actions: ({combat}) => (fight(combat) ? null : {id: 'herbs', label: L('look for the right herbs', 'die passenden Kräuter suchen'), cost: {}, roll: ['Praktisches Wissen', 'Mystisches Wissen'], hint: L('1 downtime action, once you have been taught: a dose per success, good until the next rest', '1 Freizeitaktion, sobald du eingewiesen bist: eine Dosis pro Erfolg, haltbar bis zur nächsten Ruhephase')}),
      act({id, actor, successes, notes}) {
        if (id === 'herbs') notes.push(`${label(actor)}: ${L(`${many(Math.max(0, num(successes)), 'dose', 'doses')} – add them to the sheet and note the kind of creature.`, `${many(Math.max(0, num(successes)), 'Dosis', 'Dosen')} – trage sie auf dem Bogen ein und notiere die Art der Kreatur.`)}`);
      }
    });
  }
  P('Fenris-Fessel', {
    actions: ({actor, combat, item}) => (has(actor, item?.name ?? 'Fenris-Fessel') && !E.hasEffect(actor, '§Fenris-Fessel')
      ? {id: 'fenris', label: L('call on the wolf\'s fury', 'die Wut des Wolfes rufen'), cost: fight(combat) ? {ap: 2} : {}, roll: 'Muskelspiel', mod: Math.min(5, corruption(actor)), hint: L('+1 for each Corruption; your melee attacks deal that many more damage as you roll successes, until the fight ends. 1 Corruption for every use', '+1 für jede Verderbnis; deine Nahkampfangriffe richten bis zum Kampfende so viel mehr Schaden an, wie du Erfolge würfelst. 1 Verderbnis bei jeder Anwendung')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'fenris') return;
      await corrupt(actor);
      if (num(successes) > 0) await E.addEffect(actor, '§Fenris-Fessel', {value: num(successes)});
      notes.push(`${label(actor)} – ${name('Fenris-Fessel')}: +${Math.max(0, num(successes))} ${L('damage with melee weapons until the fight ends; 1 Corruption.', 'Schaden mit Nahkampfwaffen bis zum Kampfende; 1 Verderbnis.')}`);
    }
  });
  P('§Fenris-Fessel', {
    preDamage({side, actor, ctx, opts, notes}) {
      const more = num(E.effectValue(actor, '§Fenris-Fessel'));
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged || more < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + more;
      notes.push(`${name('Fenris-Fessel')}: +${more} ${L('damage', 'Schaden')}`);
    }
  });
  P('Werwolfblut', {
    actions: ({actor, combat, item}) => (has(actor, item?.name ?? 'Werwolfblut') ? [
      {id: 'blood:self', label: L('drink', 'trinken'), cost: fight(combat) ? {ap: 1} : {}, hint: L('heals three elixir dice of LP (magical healing); an esprit star on a HeXXen die means 1 Corruption', 'heilt drei Elixierwürfel Lep (magische Heilung); ein Espritstern auf einem HeXXenwürfel bedeutet 1 Verderbnis')},
      {id: 'blood:give', label: L('give to the targeted hunter', 'dem markierten Jäger einflößen'), cost: fight(combat) ? {ap: 2} : {}, needs: 'hunter'}
    ] : null),
    async act({id, actor, item, targets, notes}) {
      if (id !== 'blood:self' && id !== 'blood:give') return;
      const who = id === 'blood:give' ? (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid) : actor;
      const why = who ? api.boxes.magicBlocked(who, actor) : '';
      if (why) {
        notes.push(why);
        return 'refund';
      }
      if (!who || !(await api.consume(actor, item?.name ?? 'Werwolfblut'))) return;
      notes.push(`${label(who)} – ${name('Werwolfblut')}: +${await api.heal(who, await api.elixirDice(3))} ${L('LP', 'Lep')} ${await api.boxes.note(who, actor)}`);
      if ((await api.hexxenDie()) !== 'esprit') return;
      await corrupt(who);
      notes.push(`${label(who)}: ${L('the wolf\'s rage stays – 1 Corruption.', 'der Zorn des Wolfes bleibt – 1 Verderbnis.')}`);
    }
  });

  // --- hell artefacts: an effect and a curse, each from a table of ten
  const WORKS = [
    () => L('nothing', 'keine'),
    () => L('an elixir die of buffer LP at the start of a fight with unnatural creatures', 'ein Elixierwürfel Puffer-Lep zu Beginn eines Kampfes mit widernatürlichen Kreaturen'),
    () => L('your weapons make wounds bleed: a hit adds a blood die of outer damage', 'deine Waffen lassen Wunden bluten: ein Treffer fügt einen Blutwürfel äußeren Schaden hinzu'),
    () => L('+1 damage on every attack for each of your Corruption', '+1 Schaden bei jedem Angriff für jede deiner Verderbnisse'),
    () => L('every day you find loot worth two elixir dice', 'jeden Tag findest du Beutegut im Wert von zwei Elixierwürfeln'),
    () => L('people find you irresistible: +3 on Redekunst', 'Menschen finden dich unwiderstehlich: +3 auf Redekunst'),
    () => L('people crave it: it is worth an elixir die × 100 Gulden more', 'Menschen begehren es: es ist einen Elixierwürfel × 100 Gulden mehr wert'),
    () => L('it stills hunger, thirst and tiredness: your upkeep is 50 Gulden lower', 'es stillt Hunger, Durst und Müdigkeit: dein Unterhalt sinkt um 50 Gulden'),
    () => L('with Aufmerksamkeit you sense what is unclean nearby: spoiled food, poison, sickness', 'mit Aufmerksamkeit spürst du Unreines in der Nähe: Verdorbenes, Gift, Krankheit'),
    () => L('healing hands: +3 on Erste Hilfe and on helping others shed a condition', 'heilende Hände: +3 auf Erste Hilfe und beim Helfen, Zustände abzubauen')
  ];
  const CURSES = [
    () => L('none', 'keiner'),
    () => L('unnatural creatures are drawn to it and go for you in a fight', 'widernatürliche Wesen werden angezogen und stürzen sich im Kampf auf dich'),
    () => L('whenever you deal damage you gain a level of outer damage (bleeding)', 'immer wenn du Schaden anrichtest, erhältst du eine äußere Schadensstufe (Blutung)'),
    () => L('Corruption finds you more easily than others (the GM decides)', 'Verderbnis findet dich leichter als andere (der HeXXenmeister entscheidet)'),
    () => L('every day you lose loot or coins worth two elixir dice', 'jeden Tag verlierst du Beutegut oder Münzen im Wert von zwei Elixierwürfeln'),
    () => L('people find you repulsive: −3 on Redekunst', 'Menschen finden dich abstoßend: −3 auf Redekunst'),
    () => L('those who crave it will do anything to get it – except pay', 'wer es begehrt, tut alles, um es zu bekommen – außer zahlen'),
    () => L('it wakes expensive needs: your upkeep is 50 Gulden higher', 'es weckt teure Bedürfnisse: dein Unterhalt steigt um 50 Gulden'),
    () => L('sickness: one penalty level that will not go away', 'Krankheit: eine Malusstufe, die nicht vergeht'),
    () => L('you recover badly: −3 on skills used to heal your LP, and rest restores half', 'du erholst dich schlecht: −3 auf Fertigkeiten, die deine Lep heilen sollen, und Ruhe bringt nur die Hälfte')
  ];
  const relic = (actor) => E.effectsOf(actor).find((e) => e.name === '§Höllenartefakt') ?? null;
  const relicLine = (r) => `${L('effect', 'Wirkung')} ${r.work}: ${WORKS[r.work - 1]()} – ${L('curse', 'Fluch')} ${r.curse}: ${CURSES[r.curse - 1]()}`;
  P('Höllenartefakt', {
    actions: ({actor, combat, item}) => (fight(combat) || !has(actor, item?.name ?? 'Höllenartefakt') ? null : [
      {id: 'relic:roll', label: relic(actor) ? L('roll its effect and curse anew', 'Wirkung und Fluch neu auswürfeln') : L('roll its effect and curse', 'Wirkung und Fluch auswürfeln'), cost: {}, hint: relic(actor) ? relicLine(relic(actor)) : L('two ten-sided dice; the GM may also set them', 'zwei zehnseitige Würfel; der HeXXenmeister kann sie auch festlegen')},
      {id: 'relic:work', label: `${gm()}: ${L('set the effect (1 to 10)', 'die Wirkung festlegen (1 bis 10)')}`, cost: {}, input: {min: 1, max: 10}},
      {id: 'relic:curse', label: `${gm()}: ${L('set the curse (1 to 10)', 'den Fluch festlegen (1 bis 10)')}`, cost: {}, input: {min: 1, max: 10}}
    ]),
    async act({id, actor, value, notes}) {
      if (!String(id).startsWith('relic:')) return;
      const old = relic(actor) ?? {work: 1, curse: 1};
      const d10 = () => 1 + Math.floor(Math.random() * 10);
      const next = id === 'relic:roll' ? {work: d10(), curse: d10()} : (id === 'relic:work' ? {...old, work: Math.max(1, Math.min(10, num(value)))} : {...old, curse: Math.max(1, Math.min(10, num(value)))});
      await E.addEffect(actor, '§Höllenartefakt', {work: next.work, curse: next.curse, keep: true});
      notes.push(`${label(actor)} – ${name('Höllenartefakt')}: ${relicLine(next)}. ${L('From its first use on it holds one of your MH boxes until you put it away and rest.', 'Ab der ersten Anwendung belegt es eines deiner Mh-Kästchen, bis du es ablegst und ruhst.')}`);
    }
  });
  P('§Höllenartefakt', {
    rollBonus: ({actor, mode, skillName}) => {
      const r = relic(actor);
      if (!r || mode !== 'skill') return 0;
      if (skillName === 'Redekunst') return (r.work === 6 ? 3 : 0) - (r.curse === 6 ? 3 : 0);
      if (skillName === 'Erste Hilfe') return r.work === 10 ? 3 : 0;
      return 0;
    },
    async combatStart({actor, notes}) {
      const r = relic(actor);
      if (!r || !A.isHunter(actor)) return;
      if (r.work === 2 && api.combatants().npcs.some(unnatural)) notes.push(`${label(actor)} – ${name('Höllenartefakt')}: +${await api.addBuffer(actor, await api.elixirDice(1))} ${L('buffer LP', 'Puffer-Lep')}`);
      if (r.curse === 9 && num(levels(actor).penaltyLevel) < 1) await api.addInfluence(actor, 'penaltyLevel', 1);
    },
    preDamage({side, actor, ctx, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || relic(actor)?.work !== 4 || corruption(actor) < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + corruption(actor);
      notes.push(`${name('Höllenartefakt')}: +${corruption(actor)} ${L('damage', 'Schaden')}`);
    },
    async postDamage({side, actor, ctx, result, targetActor, notes, first}) {
      const r = relic(actor);
      if (side !== 'attacker' || ctx.kind !== 'attack' || !r || !result?.hit || !first('relic')) return;
      if (r.work === 3 && isNpc(targetActor)) {
        const n = await api.bloodDice(1);
        if (n > 0) notes.push(`${name('Höllenartefakt')}: ${label(targetActor)} – ${influence('outerDamage')} ${await api.addInfluence(targetActor, 'outerDamage', n)}`);
      }
      if (r.curse === 3 && lost(result) > 0) notes.push(`${name('Höllenartefakt')}: ${label(actor)} – ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', 1)}`);
    }
  });
  for (const known of ['Markovianische Münze', 'Markovianische Münzen', 'Utzens drittes Bein', 'Kienlin-Bütte', 'Schneller Gestaltwechsel']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  The moon                                                            */
  /* ------------------------------------------------------------------ */

  const moon = () => num(groupEffect('§Mondlicht')?.value);
  const moonWord = (v) => (v >= 2 ? L('a bright, moonlit night', 'eine helle Mondnacht') : (v === 1 ? L('a moonlit night', 'eine Mondnacht') : L('no moon', 'kein Mond')));
  const setMoon = async (value, by = null) => {
    const old = groupEffect('§Mondlicht');
    if (value < 1) return dropGroup('§Mondlicht');
    if (old) return setGroupEffect('§Mondlicht', (e) => ({...e, value, by, base: by ? num(e.base ?? (e.by ? 0 : e.value)) : value}));
    return E.addCombatEffect({name: '§Mondlicht', value, by, base: by ? 0 : value});
  };
  P('§Mondstand', {
    actions: ({actor, combat}) => (fight(combat) && leadHunter(actor) ? [0, 1, 2].filter((v) => v !== moon()).map((v) => ({id: `moon:${v}`, label: `${gm()}: ${moonWord(v)}`, cost: {}})) : null),
    async act({id, notes}) {
      const v = String(id).match(/^moon:(\d)$/)?.[1];
      if (v === undefined) return;
      await setMoon(num(v));
      notes.push(`${L('The sky', 'Der Himmel')}: ${moonWord(moon())}`);
    },
    // a hunter who carries a moon heart is healed by it in moonlight
    async ini0({actor, notes}) {
      if (moon() < 1 || !has(actor, 'Mondherz')) return;
      notes.push(`${label(actor)} – ${name('Mondherz')}: +${await api.heal(actor, await api.elixirDice(1))} ${L('LP', 'Lep')}. ${L('One other hunter and every enemy bound to the bearer heal as much.', 'Ein weiterer Jäger und jeder an den Träger gebundene Gegner heilen ebenso viel.')}`);
    }
  });
  const sky = async (notes) => {
    if (groupEffect('§Mondstand')) return;
    await E.addCombatEffect({name: '§Mondstand'});
    if (groupEffect('§Mondlicht')) return;
    const face = await api.hexxenDie();
    await setMoon(face === 'esprit' ? 2 : (face === 'raven' ? 1 : 0));
    notes.push(`${L('The sky (a HeXXen die; the GM may change it in the action panel)', 'Der Himmel (ein HeXXenwürfel; der HeXXenmeister kann ihn in der Aktionsleiste ändern)')}: ${moonWord(moon())}`);
  };
  P('Mondherz', {
    async combatStart({actor, notes}) {
      if (A.isHunter(actor)) await sky(notes);
    }
  });
  P('Kind des Mondes', {
    async combatStart({notes}) {
      await sky(notes);
    },
    async ini0({actor, notes}) {
      if (!alive(actor) || moon() < 1) return;
      await api.gainHex(actor, moon() >= 2 ? 2 : 1);
      notes.push(`${label(actor)} – ${name('Kind des Mondes')}: +${moon() >= 2 ? 2 : 1} Hex (${num(actor.system?.hex)})`);
    }
  });
  P('Mondlicht', {
    uses: () => (moon() >= 2 ? null : {id: 'moonlight', label: L('make moonlight', 'Mondlicht erzeugen'), cost: {hex: 3}, max: 1, hint: L('counts as a bright moonlit night for the children of the moon, until the fight or its maker ends', 'gilt für die Kinder des Mondes als helle Mondnacht, bis der Kampf oder sein Erzeuger endet')}),
    async react({id, actor, notes}) {
      if (id !== 'moonlight') return;
      if (!groupEffect('§Mondstand')) await E.addCombatEffect({name: '§Mondstand'});
      await setMoon(2, actor.uuid);
      notes.push(`${label(actor)}: ${L('silver light fills the place – a bright moonlit night for everything that lives by the moon.', 'silbernes Licht erfüllt den Ort – eine helle Mondnacht für alles, was vom Mond lebt.')}`);
    },
    async defeated({actor, notes}) {
      const light = groupEffect('§Mondlicht');
      if (!light || light.by !== actor.uuid) return;
      await setMoon(num(light.base));
      notes.push(`${name('Mondlicht')}: ${L('the silver light goes out', 'das silberne Licht erlischt')} – ${moonWord(moon())}.`);
    }
  });
  P('Klauen des Mondes', {
    attackerReactions: ({actor, ctx, summary}) => (isNpc(actor) && moon() > 0 && ctx.kind === 'attack' && !ctx.ranged && num(summary.attack) > 0 && num(actor.system?.hex) > 0
      ? {id: 'Klauen des Mondes', label: `${name('Klauen des Mondes')}: ${L('ignore armour', 'Pw ignorieren')}`, cost: {hex: 1}, hint: L('an attack with its natural weapons, in moonlight', 'ein Angriff mit natürlichen Waffen, bei Mondlicht')} : null),
    async react({id, reresolve}) {
      if (id === 'Klauen des Mondes') await reresolve({mods: {ignoreArmor: true}, spent: ['Klauen des Mondes'], note: `${name('Klauen des Mondes')}: ${L('armour does not count.', 'der Pw zählt nicht.')}`});
    }
  });
  P('Mondbindung', {
    uses: () => (moon() < 1 || groupEffect('§Mondbindung') || groupEffect('§Mondbindung gewirkt') ? null : {id: 'moonbond', label: L('bind the hunters by the moon', 'die Jäger durch den Mond binden'), cost: {hex: 3}, max: 1, hint: L('once a fight, in moonlight', 'einmal pro Kampf, bei Mondlicht')}),
    async react({id, actor, notes}) {
      if (id !== 'moonbond' || moon() < 1 || groupEffect('§Mondbindung')) return;
      await E.addCombatEffect({name: '§Mondbindung', by: actor.uuid});
      await E.addCombatEffect({name: '§Mondbindung gewirkt'});
      notes.push(L('As long as the moon shines every hunter is at −2 on parrying and dodging, and whoever breaks out of a bond rolls a HeXXen die first (action panel): on a blank it fails, whatever it cost.', 'Solange der Mond scheint, hat jeder Jäger −2 auf Parade und Ausweichen, und wer sich aus einer Bindung löst, würfelt zuvor einen HeXXenwürfel (Aktionsleiste): bei einer leeren Seite misslingt es, was immer es gekostet hat.'));
    }
  });
  P('§Mondbindung', {
    rollBonus: ({actor, mode}) => (A.isHunter(actor) && (mode === 'parry' || mode === 'dodge') && moon() > 0 ? -2 : 0),
    actions: ({combat}) => (fight(combat) && moon() > 0 ? {id: 'bond', label: L('you break out of a bond: the die', 'du löst dich aus einer Bindung: der Würfel'), cost: {}} : null),
    async act({id, actor, notes}) {
      if (id !== 'bond') return;
      notes.push(`${label(actor)}: ${(await api.hexxenDie()) === 'blank' ? L('a blank – the moon holds you. What you spent is gone.', 'eine leere Seite – der Mond hält dich. Was du ausgegeben hast, ist verloren.') : L('free.', 'frei.')}`);
    },
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || moon() > 0) return;
      await dropGroup('§Mondbindung');
      notes.push(`${name('Mondbindung')}: ${L('ends without the moon.', 'endet ohne den Mond.')}`);
    }
  });
  P('§Mondbindung gewirkt', {});

  /* ------------------------------------------------------------------ */
  /*  Enemy traits and powers                                             */
  /* ------------------------------------------------------------------ */

  // --- Grauwarthe-Regeneration: an elixir die, and more for every other werewolf nearby
  const regrow = async (actor, notes) => {
    if (!alive(actor) || E.hasEffect(actor, '§Silberkugel')) return;
    const pack = api.combatants().npcs.filter((n) => n.uuid !== actor.uuid && alive(n) && werewolf(n)).length;
    const healed = await api.heal(actor, (await api.elixirDice(1)) + Math.min(10, pack * 2));
    if (healed > 0) notes.push(`${label(actor)} – ${name('Grauwarthe-Regeneration')}: +${healed} ${L('LP', 'Lep')}`);
  };
  for (const regen of ['Grauwarthe-Regeneration', 'GrauwartheRegeneration']) P(regen, {ini0: ({actor, notes}) => regrow(actor, notes)});
  // Heilendes Mondlicht and In die Enge getrieben are in the second-edition core pack (npc-core.mjs); that version counts.

  // --- Kampfwut (core rules, first edition): every melee hit drives it further into fury
  P('Kampfwut', {
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'attacker' || !isNpc(actor) || ctx.kind !== 'attack' || ctx.ranged || !result?.hit || !first('fury')) return;
      const to = num(await api.addInfluence(actor, 'penaltyLevel', 1));
      if (to < 5 || E.hasEffect(actor, '§Kampfwütig')) return;
      await E.addEffect(actor, '§Kampfwütig', {});
      notes.push(`${label(actor)} – ${name('Kampfwut')}: ${L('five penalty levels – one more melee action a round until the fight ends.', 'fünf Malusstufen – bis zum Kampfende eine Nahkampfhandlung mehr pro Runde.')}`);
    }
  });
  P('§Kampfwütig', {});

  // --- Schutz Grauwarthes: what is meant for the unnatural comes back at the one who used it
  P('Schutz Grauwarthes', {
    reactions: ({actor, summary, attackerActor}) => (isNpc(actor) && A.isHunter(attackerActor) && summary.hit && num(summary.total) > 0
      ? {id: 'Schutz Grauwarthes', label: `${name('Schutz Grauwarthes')}: ${L('this was a weapon against the unnatural', 'dies war eine Waffe gegen Widernatürliches')}`, cost: {}, hint: L('for the GM: an attack, power or effect that only works against the unnatural or hurts it more – the damage goes to the attacker, with all AP of the round', 'für den HeXXenmeister: ein Angriff, eine Kraft oder ein Effekt, der nur gegen Widernatürliches wirkt oder ihm mehr schadet – der Schaden trifft den Angreifer, samt aller Ap der Runde')} : null),
    async react({id, attackerActor, summary, reresolve, notes}) {
      if (id !== 'Schutz Grauwarthes' || !attackerActor) return;
      const dmg = num(summary?.total);
      await reresolve({successes: 0, spent: ['Schutz Grauwarthes'], note: `${name('Schutz Grauwarthes')}: ${L('the damage turns on its maker.', 'der Schaden wendet sich gegen seinen Urheber.')}`});
      if (dmg > 0) await api.damage(attackerActor, dmg, {type: summary?.damageType === 'mind' ? 'mind' : (summary?.damageType === 'pain' ? 'pain' : 'normal')});
      notes.push(`${label(attackerActor)}: ${dmg} ${L('damage and', 'Schaden und')} −${await loseAp(attackerActor, 99)} ${L('AP – cramps.', 'Ap – Krämpfe.')}`);
    }
  });

  P('Stationäre Verankerung', {
    uses: ({actor}) => ({id: 'anchor', label: E.hasEffect(actor, '§Stationär') ? L('leave the anchored position', 'die verankerte Stellung verlassen') : L('anchor itself', 'sich verankern'), cost: {}, max: 9, hint: L('one action either way', 'eine Handlung in beide Richtungen')}),
    async react({id, actor, notes}) {
      if (id !== 'anchor') return;
      if (E.hasEffect(actor, '§Stationär')) {
        await E.removeEffect(actor, '§Stationär');
        notes.push(`${label(actor)} ${L('moves again.', 'bewegt sich wieder.')}`);
        return;
      }
      await E.addEffect(actor, '§Stationär', {});
      notes.push(`${label(actor)}: ${L('one more ranged action a round, but it cannot move, and hunters bound to it may leave the bond when they like.', 'eine Fernkampfhandlung mehr pro Runde, aber es kann sich nicht bewegen, und an es gebundene Jäger dürfen die Bindung nach Belieben verlassen.')}`);
    }
  });
  P('§Stationär', {});

  // --- Zielautomatik: every miss teaches it
  const aimStart = (actor) => num(traitText(actor, 'Zielautomatik').match(/\d+/)?.[0]);
  const aimed = (actor, ctx) => /zielautomatik/i.test(String(ctx.name ?? '')) || !(actor.system?.attacks ?? []).concat(A.npcProfile(actor).attacks ?? []).some((a) => /zielautomatik/i.test(String(a?.name ?? '')));
  P('Zielautomatik', {
    async preDamage({side, actor, ctx, attack, notes}) {
      const points = num(E.effectValue(actor, '§Zielpunkte'));
      if (side !== 'attacker' || ctx.kind !== 'attack' || points < 1 || !aimed(actor, ctx)) return;
      const more = await dice(ctx, 'aim', actor, points);
      if (more < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Zielautomatik')} (${many(points, L('aim point', 'Zielpunkt'), L('aim points', 'Zielpunkte'))}): +${more} ${L(more === 1 ? 'attack success' : 'attack successes', more === 1 ? 'Angriffserfolg' : 'Angriffserfolge')}`);
    },
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !aimed(actor, ctx) || num(result?.attackSuccesses ?? ctx.successes) > 0 || !first('aimpoint')) return;
      const cap = Math.max(1, aimStart(actor) * 2 || 10);
      const points = Math.min(cap, num(E.effectValue(actor, '§Zielpunkte')) + 1);
      await E.addEffect(actor, '§Zielpunkte', {value: points});
      notes.push(`${label(actor)} – ${name('Zielautomatik')}: ${many(points, L('aim point', 'Zielpunkt'), L('aim points', 'Zielpunkte'))}`);
    }
  });
  P('§Zielpunkte', {});

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Mordmoos: its gas makes sleepy, and the sleeper is eaten
  env('Mordmoos', {
    value: async () => (await api.elixirDice(1)) + 4,
    note: (value) => L(`Mordmoos: the moss here has a power of ${value}. Every hunter rolls Unempfindlichkeit against it once (action panel): each success the moss has more is a penalty level that stays until the hunter leaves the place. At five the hunter sinks into a deep sleep and takes an elixir die of pain damage every few minutes. Demons and the undead are immune.`, `Mordmoos: das Moos hat hier eine Macht von ${value}. Jeder Jäger würfelt einmal Unempfindlichkeit dagegen (Aktionsleiste): jeder Erfolg, den das Moos mehr hat, ist eine Malusstufe, die bleibt, bis der Jäger den Ort verlässt. Bei fünf sinkt der Jäger in tiefen Schlaf und erleidet alle paar Minuten einen Elixierwürfel Schmerzschaden. Dämonen und Untote sind immun.`)
  });
  P('§Mordmoos', {
    actions: ({actor}) => (running('Mordmoos') ? [
      ...((running('Mordmoos').done ?? []).includes(actor.id) ? [] : [{id: 'moss', label: `${L('withstand the gas', 'dem Gas widerstehen')} (${num(running('Mordmoos').value)})`, cost: {}, roll: 'Unempfindlichkeit'}]),
      ...(E.hasEffect(actor, '§Moosschlaf') ? [{id: 'moss:hurt', label: L('a few minutes pass: the moss feeds', 'einige Minuten vergehen: das Moos frisst'), cost: {}}] : [])
    ] : null),
    async act({id, actor, successes, notes}) {
      if (!running('Mordmoos')) return;
      if (id === 'moss:hurt') {
        const n = await api.elixirDice(1);
        await api.damage(actor, n, {type: 'pain'});
        notes.push(`${name('Mordmoos')}: ${label(actor)} ${pain(n)}`);
      } else if (id === 'moss') {
        await setGroupEffect('§Mordmoos', (e) => ({...e, done: [...(e.done ?? []), actor.id]}));
        const net = (await api.hexxenPool(num(running('Mordmoos').value))).successes - num(successes);
        if (net < 1) {
          notes.push(`${name('Mordmoos')}: ${label(actor)} ${L('stays awake.', 'bleibt wach.')}`);
          return;
        }
        const to = num(await api.addInfluence(actor, 'penaltyLevel', net));
        notes.push(`${name('Mordmoos')}: ${label(actor)} – ${influence('penaltyLevel')} ${to}${to >= 5 ? L(' – asleep, and the moss begins to feed.', ' – eingeschlafen, und das Moos beginnt zu fressen.') : ''}`);
        if (to >= 5) await E.addEffect(actor, '§Moosschlaf', {});
      }
    }
  });
  P('§Moosschlaf', {});

  // --- Kerze der Sehnsüchte: the more a hunter did this round, the harder it is to resist
  const used = (actor) => {
    let max = 5;
    try {
      max = num(actor.maxAp) || 5;
    } catch (e) { /* enemies have no AP */ }
    return Math.max(0, max - num(actor.system?.encounter?.ap?.remaining));
  };
  env('Kerze der Sehnsüchte', {note: () => L('Kerze der Sehnsüchte: at every Ini 0 each hunter rolls Geistesstärke (action panel), −1 for every AP used this round. Without a success the hunter starts the next round with 1 AP less. Five successes make immune for this fight.', 'Kerze der Sehnsüchte: in jeder Ini 0 würfelt jeder Jäger Geistesstärke (Aktionsleiste), −1 für jeden in dieser Runde genutzten Ap. Ohne Erfolg beginnt der Jäger die nächste Runde mit 1 Ap weniger. Fünf Erfolge machen für diesen Kampf immun.')});
  P('§Kerze der Sehnsüchte', {
    actions: ({actor, combat}) => (fight(combat) && running('Kerze der Sehnsüchte') && !E.hasEffect(actor, '§Kerze durchschaut') && !api.isUsed(actor, 'Kerze der Sehnsüchte', 'round')
      ? {id: 'candle', label: `Ini 0: ${L('resist your longing', 'deiner Sehnsucht widerstehen')}`, cost: {}, roll: 'Geistesstärke', mod: -used(actor)} : null),
    async act({id, actor, successes, combat, notes}) {
      if (id !== 'candle' || !running('Kerze der Sehnsüchte')) return;
      await api.once(actor, 'Kerze der Sehnsüchte', 'round');
      if (num(successes) >= 5) {
        await E.addEffect(actor, '§Kerze durchschaut', {});
        notes.push(`${label(actor)} ${L('sees through the candle and is immune for this fight.', 'durchschaut die Kerze und ist für diesen Kampf immun.')}`);
      } else if (num(successes) >= 1) notes.push(`${label(actor)} ${L('resists.', 'widersteht.')}`);
      else {
        await E.addEffect(actor, '§Sehnsucht', {value: round(combat) + 1});
        notes.push(`${label(actor)}: ${L('1 AP less at the start of the next round.', '1 Ap weniger zu Beginn der nächsten Runde.')}`);
      }
    }
  });
  P('§Kerze durchschaut', {});
  P('§Sehnsucht', {
    async roundStart({actor, notes}) {
      await E.removeEffect(actor, '§Sehnsucht');
      notes.push(`${name('Kerze der Sehnsüchte')}: ${label(actor)} −${await loseAp(actor, 1)} ${L('AP', 'Ap')}`);
    }
  });

  // --- the moon heart of the seer: everyone heals, and its bearer heals completely
  const moonHeart = () => groupEffect('§Mondherz');
  env('Mondherz', {note: () => L('Mondherz: at every Ini 0 everyone in the fight heals an elixir die of LP – the hunters too, and the seer on top of his own regeneration. As long as he holds the heart he heals all his LP at Ini 0: he must be brought to 0 within one round, or the heart must be torn from him.', 'Mondherz: in jeder Ini 0 heilt jeder Kampfteilnehmer einen Elixierwürfel Lep – auch die Jäger, und der Seher zusätzlich zu seiner eigenen Regeneration. Solange er das Herz hält, heilt er in Ini 0 alle Lep: er muss innerhalb einer Runde auf 0 gebracht werden, oder das Herz muss ihm entrissen werden.')});
  P('§Mondherz', {
    async ini0({actor, notes}) {
      if (!running('Mondherz')) return;
      notes.push(`${name('Mondherz')}: ${label(actor)} +${await api.heal(actor, await api.elixirDice(1))} ${L('LP', 'Lep')}`);
      if (!leadHunter(actor)) return;
      const seer = await ownerOf('Mondherz');
      for (const foe of api.combatants().npcs.filter(alive)) {
        const full = seer && foe.uuid === seer.uuid && !moonHeart().wrested;
        const healed = await api.heal(foe, full ? 999 : await api.elixirDice(1));
        if (healed > 0) notes.push(`${name('Mondherz')}: ${label(foe)} +${healed} ${L('LP', 'Lep')}${full ? L(' – whole again', ' – wieder ganz') : ''}`);
      }
    }
  });
  env('Das Mondherz entreißen', {note: () => L('Das Mondherz entreißen: a hunter may tear the heart from the seer – 3 AP and a roll on Muskelspiel against his strength (his level comes off the successes). After that he no longer heals completely.', 'Das Mondherz entreißen: ein Jäger kann dem Seher das Herz entreißen – 3 Ap und eine Probe auf Muskelspiel gegen seine Körperkraft (seine Stufe wird von den Erfolgen abgezogen). Danach heilt er nicht mehr vollständig.')});
  P('§Das Mondherz entreißen', {
    actions: ({combat}) => (fight(combat) && running('Das Mondherz entreißen') ? {id: 'wrest', label: L('tear the heart from him', 'ihm das Herz entreißen'), cost: {ap: 3}, roll: 'Muskelspiel'} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'wrest' || !running('Das Mondherz entreißen')) return;
      const seer = await ownerOf('Das Mondherz entreißen');
      if (num(successes) - level(seer) < 1) {
        notes.push(`${label(actor)}: ${L('he holds on to it.', 'er hält es fest.')}`);
        return;
      }
      if (moonHeart()) await setGroupEffect('§Mondherz', (e) => ({...e, wrested: true}));
      await end('Das Mondherz entreißen');
      notes.push(`${label(actor)} ${L('has the heart. The seer no longer heals completely.', 'hat das Herz. Der Seher heilt nicht mehr vollständig.')}`);
    }
  });
  env('Quecksilber', {note: () => L(`Quecksilber: for one action and 2 Hex the seer wakes a soul from the quicksilver (button in the action panel): a quicksilver wolf that may attack in the same round. No more than ${Math.max(1, jz() - 2)} at a time, but as many in a row as he likes.`, `Quecksilber: für eine Handlung und 2 Hex weckt der Seher eine Seele aus dem Quecksilber (Knopf in der Aktionsleiste): ein Quecksilberwolf, der noch in derselben Runde angreifen darf. Nicht mehr als ${Math.max(1, jz() - 2)} gleichzeitig, aber beliebig viele nacheinander.`)});
  P('§Quecksilber', {
    actions: ({actor, combat}) => (fight(combat) && running('Quecksilber') && leadHunter(actor) ? {id: 'quicksilver', label: `${gm()}: ${L('he wakes a quicksilver wolf', 'er weckt einen Quecksilberwolf')}`, cost: {}, hint: L('2 Hex', '2 Hex')} : null),
    async act({id, notes}) {
      if (id !== 'quicksilver' || !running('Quecksilber')) return;
      const seer = await ownerOf('Quecksilber');
      if (!seer || !(await api.spendHex(seer, 2))) {
        notes.push(L('Not enough Hex.', 'Nicht genug Hex.'));
        return;
      }
      notes.push(`${label(seer)}: ${L(`place a quicksilver wolf (at most ${Math.max(1, jz() - 2)} at a time); it may attack this round.`, `stelle einen Quecksilberwolf auf (höchstens ${Math.max(1, jz() - 2)} gleichzeitig); er darf in dieser Runde angreifen.`)}`);
    }
  });
}
