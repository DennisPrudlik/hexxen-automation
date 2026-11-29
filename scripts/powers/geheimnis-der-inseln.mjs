/**
 * Das Geheimnis der Inseln (a campaign in the Aegean, first edition) and Geisterhafter Rhein (second edition):
 * the few enemy powers that are new in them and the environment effects of their fights.
 * Felder, Höfe, Dorfidylle has no rules of its own.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds are not tracked: "at most one enemy bound to a hunter" is a reminder.
 * - An ally who is no combatant (Carlotta) acts through buttons of the GM in the first hunter's action panel.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];

export function registerGeheimnisDerInseln(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, byUuid, end, env} = T;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const levels = (actor) => A.influenceLevels(actor);
  const gm = () => L('GM', 'HeXXenmeister');
  const ownerOf = async (envName) => await byUuid(running(envName)?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  const reminder = (envName, en, german) => env(envName, {note: () => `${name(envName)}: ${L(en, german)}`});

  /* ------------------------------------------------------------------ */
  /*  Enemy powers                                                        */
  /* ------------------------------------------------------------------ */

  // --- Dämonologie: like the necromancer's art, but for demons
  P('Dämonologie', {
    uses: () => [[4, 1], [3, 2], [2, 3]].map(([count, lvl]) => ({id: `demons:${lvl}`, label: L(`summon ${count} demonic mobs of level ${lvl}`, `${count} dämonische Bandengegner der Stufe ${lvl} beschwören`), cost: {hex: 1}, max: 9})),
    react({id, actor, notes}) {
      const lvl = num(String(id).match(/^demons:(\d)$/)?.[1]);
      if (lvl) notes.push(`${label(actor)}: ${L(`place ${[4, 3, 2][lvl - 1]} demonic mobs of level ${lvl}; the usual rules for summoning apply.`, `stelle ${[4, 3, 2][lvl - 1]} dämonische Bandengegner der Stufe ${lvl} auf; es gelten die üblichen Regeln für Beschwörungen.`)}`);
    }
  });

  // --- Zauberverwertung: its own creatures are fuel
  P('Zauberverwertung', {
    uses: () => ({id: 'recycle', label: L('sacrifice the targeted mobs (up to 3)', 'die markierten Bandengegner opfern (bis zu 3)'), cost: {}, max: 9, hint: L('not those summoned this round: 1 Hex each', 'nicht die in dieser Runde beschworenen: je 1 Hex')}),
    async react({id, actor, targets, notes}) {
      if (id !== 'recycle') return;
      const fuel = (targets ?? []).filter((t) => isMob(t) && alive(t)).slice(0, 3);
      if (!fuel.length) {
        notes.push(L('Target up to three mobs first, then press the button again.', 'Erst bis zu drei Bandengegner als Ziel markieren, dann den Knopf noch einmal drücken.'));
        return;
      }
      let gained = 0;
      for (const mob of fuel) if (await api.defeatMob(mob, {source: name('Zauberverwertung')})) gained += 1;
      if (gained > 0) notes.push(`${label(actor)}: +${gained} Hex (${await api.gainHex(actor, gained)})`);
    }
  });

  // --- Klingenwirbel: nobody parries or dodges this
  P('Klingenwirbel', {
    preAttack({ctx}) {
      if (ctx.kind !== 'attack') return;
      ctx.extra ??= {};
      ctx.extra.noDefense = true;
      ctx.notes = [...(ctx.notes ?? []), `${name('Klingenwirbel')}: ${L('no defensive reaction is possible. When its turn ends, at most one such creature stays bound to a hunter.', 'keine defensive Reaktion möglich. Am Ende seiner Ini-Phase bleibt höchstens eine solche Kreatur an einen Jäger gebunden.')}`];
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Das Geheimnis der Inseln                                            */
  /* ------------------------------------------------------------------ */

  // --- Carlotta: a companion who is no combatant
  const carlotta = () => running('Carlotta');
  env('Carlotta', {note: () => L('Carlotta: she fights at the hunters\' side without being a combatant. At every Ini 0 she takes out one mob of your choice (target it and use the button in the action panel); when no mob is left she deals two elixir dice of damage to the creature this effect belongs to. An enemy may spend an action to knock her down: she sits out one round (button).', 'Carlotta: sie kämpft an der Seite der Jäger, ohne Kampfteilnehmerin zu sein. In jeder Ini 0 schaltet sie einen Bandengegner deiner Wahl aus (markiere ihn und nutze den Knopf in der Aktionsleiste); ist keiner mehr übrig, fügt sie der Kreatur, zu der dieser Effekt gehört, zwei Elixierwürfel Schaden zu. Ein Gegner kann sie mit einer Handlung zu Boden schlagen: sie setzt eine Runde aus (Knopf).')});
  P('§Carlotta', {
    actions: ({actor, combat}) => (fight(combat) && carlotta() && leadHunter(actor) ? [
      ...(num(carlotta().struck) !== round(combat) && num(carlotta().down) !== round(combat) ? [{id: 'carlotta:mob', label: `${gm()}: ${L('she takes out the targeted mob', 'sie schaltet den markierten Bandengegner aus')}`, cost: {}, needs: 'mob'}] : []),
      {id: 'carlotta:down', label: `${gm()}: ${L('she is knocked down and sits out a round', 'sie wird zu Boden geschlagen und setzt eine Runde aus')}`, cost: {}}
    ] : null),
    async act({id, targets, combat, notes}) {
      if (!carlotta()) return;
      if (id === 'carlotta:down') {
        await setGroupEffect('§Carlotta', (e) => ({...e, down: round(combat)}));
        notes.push(L('Carlotta is down for this round.', 'Carlotta liegt in dieser Runde am Boden.'));
      } else if (id === 'carlotta:mob') {
        const prey = (targets ?? []).find((t) => isMob(t) && alive(t));
        if (!prey) return;
        await setGroupEffect('§Carlotta', (e) => ({...e, struck: round(combat)}));
        await api.defeatMob(prey, {source: name('Carlotta')});
        notes.push(`${name('Carlotta')}: ${label(prey)}`);
      }
    },
    async ini0({actor, combat, notes}) {
      if (!leadHunter(actor) || !carlotta() || num(carlotta().down) === round(combat) || num(carlotta().struck) === round(combat)) return;
      if (api.combatants().npcs.some((n) => isMob(n) && alive(n))) {
        notes.push(`${name('Carlotta')}: ${L('she takes out one mob – pick it (action panel).', 'sie schaltet einen Bandengegner aus – wähle ihn (Aktionsleiste).')}`);
        return;
      }
      const foe = await ownerOf('Carlotta');
      if (!foe || !alive(foe)) return;
      const n = await api.elixirDice(2);
      await api.damage(foe, n, {type: 'normal'});
      notes.push(`${name('Carlotta')}: ${label(foe)} – ${n} ${L('damage', 'Schaden')}`);
    }
  });

  // --- Enge Gasse: no room to shoot, no room to be surrounded
  env('Enge Gasse', {note: () => L('Enge Gasse: every ranged attack is at −2 (the hunters\' rolls are adjusted, a leader\'s shot loses two dice), and no more than one enemy can be bound to a hunter – unless something raises that limit.', 'Enge Gasse: jeder Fernkampfangriff ist um −2 erschwert (die Proben der Jäger werden angepasst, der Schuss eines Anführers verliert zwei Würfel), und an einen Jäger kann höchstens ein Gegner gebunden sein – es sei denn, etwas erhöht diese Grenze.')});
  P('§Enge Gasse', {
    rollBonus: ({actor, mode, skillName}) => (A.isHunter(actor) && mode === 'attack' && RANGED.includes(skillName) ? -2 : 0),
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !A.isHunter(actor) || !isNpc(attackerActor) || ctx.kind !== 'attack' || !attack.ranged || num(attack.successes) < 1) return;
      const less = await dice(ctx, 'alley', attackerActor, 2);
      if (less < 1) return;
      attack.successes = Math.max(0, num(attack.successes) - less);
      notes.push(`${name('Enge Gasse')}: −${less} ${L(less === 1 ? 'attack success' : 'attack successes', less === 1 ? 'Angriffserfolg' : 'Angriffserfolge')}`);
    }
  });
  // Flucht is an effect of the Koblenz pack (the creature flees below half its LP); this campaign's variants are told by the GM.
  reminder('Parley!', 'when things look bad for him the commander throws down his weapons and surrenders; the fighting stops moments later, and he offers a ransom for himself and his crew. A hunter who kills the helpless man gains 1 Corruption.', 'steht es schlecht um ihn, wirft der Befehlshaber die Waffen fort und ergibt sich; Augenblicke später ruhen die Kämpfe, und er bietet ein Lösegeld für sich und seine Mannschaft. Ein Jäger, der den Hilflosen tötet, erhält 1 Verderbnis.');

  // --- Im Boot: a bite may knock a hunter overboard
  env('Im Boot', {note: () => L('Im Boot: whenever a hunter in the boat is hit, an Akrobatik test at a penalty of the hit\'s successes keeps them aboard (action panel). Whoever falls in swims – hooves and fins reach them now, and the rules for a fight overboard apply.', 'Im Boot: immer wenn ein Jäger im Boot getroffen wird, hält ihn eine Akrobatik-Probe mit einem Malus in Höhe der Treffererfolge an Bord (Aktionsleiste). Wer hineinfällt, schwimmt – Hufe und Flossen erreichen ihn nun, und es gelten die Regeln für Kämpfe über Bord.')});
  P('§Im Boot', {
    async postDamage({side, actor, ctx, result, attackerActor, notes, first}) {
      if (side !== 'target' || !running('Im Boot') || !A.isHunter(actor) || !isNpc(attackerActor) || ctx.kind !== 'attack' || !result?.hit || E.hasEffect(actor, '§Über Bord gegangen') || !first(`boat:${actor.uuid}`)) return;
      await E.addEffect(actor, '§Bootsprobe', {value: Math.max(1, num(result.net))});
      notes.push(`${name('Im Boot')}: ${label(actor)} – Akrobatik −${Math.max(1, num(result.net))} (${L('action panel', 'Aktionsleiste')})`);
    }
  });
  P('§Bootsprobe', {
    actions: ({actor}) => ({id: 'boat', label: L('stay in the boat', 'im Boot bleiben'), cost: {}, roll: 'Akrobatik', mod: -Math.min(5, num(E.effectValue(actor, '§Bootsprobe')))}),
    async act({id, actor, successes, notes}) {
      if (id !== 'boat') return;
      await E.removeEffect(actor, '§Bootsprobe');
      if (num(successes) >= 1) {
        notes.push(`${label(actor)} ${L('keeps their footing.', 'hält sich auf den Beinen.')}`);
        return;
      }
      await E.addEffect(actor, '§Über Bord gegangen', {});
      notes.push(`${label(actor)} ${L('goes overboard and swims.', 'geht über Bord und schwimmt.')}`);
    }
  });
  P('§Über Bord gegangen', {
    actions: ({combat}) => (fight(combat) ? {id: 'aboard', label: L('you are back in the boat', 'du bist wieder im Boot'), cost: {}} : null),
    async act({id, actor, notes}) {
      if (id !== 'aboard') return;
      await E.removeEffect(actor, '§Über Bord gegangen');
      notes.push(`${label(actor)} ${L('is back aboard.', 'ist wieder an Bord.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Geisterhafter Rhein                                                 */
  /* ------------------------------------------------------------------ */

  // --- Beklemmende Umgebung: dread, round after round, until a hunter shakes it off
  env('Beklemmende Umgebung', {note: () => L('Beklemmende Umgebung: at every Ini 0 each hunter rolls a blood die and gains that many penalty levels (fear). A hunter who rolls the blank face may give 1 Idea or 1 Blessing (action panel) and is immune for the rest of the fight.', 'Beklemmende Umgebung: in jeder Ini 0 würfelt jeder Jäger einen Blutwürfel und erhält so viele Malusstufen (Furcht). Ein Jäger, der die leere Seite würfelt, kann 1 Idee oder 1 Segnung opfern (Aktionsleiste) und ist für den Rest des Kampfes immun.')});
  P('§Beklemmende Umgebung', {
    actions: ({actor, combat}) => (fight(combat) && running('Beklemmende Umgebung') && E.hasEffect(actor, '§Beklemmung gewichen') && !E.hasEffect(actor, '§Unbeklommen')
      ? ['ideen', 'segnungen'].filter((key) => res(actor, key) > 0).map((key) => ({id: `dread:${key}`, label: L('shake the dread off for this fight', 'die Beklemmung für diesen Kampf abschütteln'), cost: {[key]: 1}})) : null),
    async act({id, actor, notes}) {
      if (!/^dread:(ideen|segnungen)$/.test(String(id)) || !E.hasEffect(actor, '§Beklemmung gewichen')) return;
      await E.removeEffect(actor, '§Beklemmung gewichen');
      await E.addEffect(actor, '§Unbeklommen', {});
      notes.push(`${label(actor)} ${L('is immune to the dread of this place for the rest of the fight.', 'ist für den Rest des Kampfes immun gegen die Beklemmung dieses Ortes.')}`);
    },
    async ini0({actor, notes}) {
      if (!running('Beklemmende Umgebung') || E.hasEffect(actor, '§Unbeklommen')) return;
      const n = await api.bloodDice(1);
      if (n > 0) {
        await E.removeEffect(actor, '§Beklemmung gewichen');
        notes.push(`${name('Beklemmende Umgebung')}: ${label(actor)} – ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', n)}`);
        return;
      }
      await E.addEffect(actor, '§Beklemmung gewichen', {});
      notes.push(`${name('Beklemmende Umgebung')}: ${label(actor)} – ${L('the blank face: for 1 Idea or 1 Blessing immune from now on (action panel).', 'die leere Seite: für 1 Idee oder 1 Segnung fortan immun (Aktionsleiste).')}`);
    }
  });
  P('§Beklemmung gewichen', {});
  P('§Unbeklommen', {});

  // --- Hex-Reaktion, the kind that feeds on construction points (the trait itself is in the Koblenz pack)
  P('§Kp-Reaktion', {
    async rolled({actor, ctx, notes}) {
      if (!A.isHunter(actor) || num(ctx?.dialog?.costs?.kp) < 1) return;
      for (const foe of api.combatants().npcs.filter((n) => alive(n) && A.npcProfile(n).traits.some((tr) => /^Hex-Reaktion/.test(String(tr.name ?? '')) && /\bKP\b/i.test(String(tr.text ?? ''))))) {
        notes.push(`${label(foe)} – ${name('Hex-Reaktion')}: +1 Hex (${await api.gainHex(foe, 1)})`);
      }
    }
  });
}
