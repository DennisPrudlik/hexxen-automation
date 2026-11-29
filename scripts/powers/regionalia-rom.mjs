/**
 * Im Herzen der Ewigen Stadt – Regionalia Rom (second edition): the Kantor des Ewigen Gebets, the gear of the
 * city, the enemy powers that are new in the book, and the environment effects of its adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * The two song powers of the Kantor change the core power Worte des Herrn; that power calls
 * api.gear.prayerPool and api.gear.shatteringSong, which are defined here.
 *
 * Simplifications:
 * - Curse tablets bought in Rome are items named "Fluchtafel" (a consumable); they are not the tablets an
 *   Altertumsforscher counts.
 * - Achilleas Blut: the GM spends heart markers from any hunter's action panel.
 * - Shaitanzähler and Pfadglocken are narrative.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const BODY = ['KKR', 'ATH', 'GES'];

export function registerRegionaliaRom(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  /** a store of something the hunters share out between them (group effect with a value) */
  const pool = (effectName) => num(groupEffect(effectName)?.value);
  const addPool = (effectName, n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== effectName), {name: effectName, value: num(list.find((e) => e.name === effectName)?.value) + n}]);
  const takePool = (effectName, n) => E.updateCombatEffects((list) => list.flatMap((e) => (e.name !== effectName ? [e] : (num(e.value) - n > 0 ? [{...e, value: num(e.value) - n}] : []))));

  /* ------------------------------------------------------------------ */
  /*  Kantor des Ewigen Gebets                                            */
  /* ------------------------------------------------------------------ */

  P('Das Ewige Gebet', {});
  P('Schmetternder Gesang', {});
  G.prayerPool = async (actor, fallen, notes) => {
    if (fallen < 1) return;
    if (!game.combat?.started) {
      notes.push(`${name('Das Ewige Gebet')}: +${await api.addBuffer(actor, fallen)} ${L('buffer LP', 'Puffer-Lep')}`);
      return;
    }
    await addPool('§Ewiges Gebet', fallen);
    notes.push(`${name('Das Ewige Gebet')}: ${fallen} ${L('buffer LP to share out among the hunters – action panel.', 'Puffer-Lep zum Verteilen unter den Jägern – Aktionsleiste.')}`);
  };
  G.shatteringSong = async (actor, targets, successes, notes) => {
    if (!api.hasPower(actor, 'Schmetternder Gesang')) return;
    const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
    if (!foe) {
      notes.push(`${name('Schmetternder Gesang')}: ${L('no leader was targeted – target one along with the mobs next time.', 'kein Anführer war markiert – markiere beim nächsten Mal einen zusammen mit den Bandengegnern.')}`);
      return;
    }
    const alone = !api.combatants().npcs.some((m) => isMob(m) && alive(m)) && !(targets ?? []).some((m) => isMob(m));
    const dmg = Math.max(0, num(successes)) + (alone ? 2 : 0);
    if (dmg > 0) await api.damage(foe, dmg, {type: 'pain', source: actor});
    notes.push(`${name('Schmetternder Gesang')}: ${label(foe)} ${pain(dmg)}${alone ? L(' (no mobs in the fight: +2)', ' (keine Bandengegner im Kampf: +2)') : ''}`);
  };
  P('§Ewiges Gebet', {
    actions: ({combat}) => (fight(combat) && pool('§Ewiges Gebet') > 0
      ? {id: 'take', label: `${L('take buffer LP', 'Puffer-Lep nehmen')} (${pool('§Ewiges Gebet')})`, cost: {}, input: {min: 1, max: pool('§Ewiges Gebet')}} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'take' || pool('§Ewiges Gebet') < 1) return;
      const n = Math.min(pool('§Ewiges Gebet'), Math.max(1, num(value)));
      await takePool('§Ewiges Gebet', n);
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, n)} ${L('buffer LP', 'Puffer-Lep')} (${pool('§Ewiges Gebet')} ${L('left', 'übrig')})`);
    }
  });

  const GIFT = [['ideen', () => L('Idea', 'Idee')], ['segnungen', () => L('Blessing', 'Segnung')]];
  P('Überwinde die Grausamkeit', {
    async hexSpent({actor, spender, amount, notes}) {
      if (!isLeader(spender) || num(amount) < 2) return;
      if (num(actor.system?.health?.value) < 0) {
        const got = [];
        for (const [key, word] of GIFT) got.push(`+${await api.gainResource(actor, key, 1)} ${word()}`);
        notes.push(`${label(actor)} – ${name('Überwinde die Grausamkeit')}: ${got.join(', ')}`);
        return;
      }
      await E.addEffect(actor, '§Überwinde die Grausamkeit', {value: E.effectValue(actor, '§Überwinde die Grausamkeit') + 1});
      notes.push(`${label(actor)} – ${name('Überwinde die Grausamkeit')}: ${L('1 Idea or 1 Blessing – choose in the action panel.', '1 Idee oder 1 Segnung – wähle in der Aktionsleiste.')}`);
    }
  });
  P('§Überwinde die Grausamkeit', {
    actions: ({actor}) => (E.effectValue(actor, '§Überwinde die Grausamkeit') > 0
      ? GIFT.map(([key, word]) => ({id: `gift:${key}`, label: `1 ${word()}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const left = E.effectValue(actor, '§Überwinde die Grausamkeit');
      const gift = GIFT.find(([key]) => id === `gift:${key}`);
      if (!gift || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Überwinde die Grausamkeit', {value: left - 1});
      else await E.removeEffect(actor, '§Überwinde die Grausamkeit');
      notes.push(`${label(actor)}: +${await api.gainResource(actor, gift[0], 1)} ${gift[1]()}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gear                                                                */
  /* ------------------------------------------------------------------ */

  const WORSEN = [['penaltyLevel', 'malus'], ['innerDamage', 'inner'], ['outerDamage', 'outer']];
  P('Fluchtafel', {
    actions: ({actor, item, combat}) => (fight(combat) && api.countItem(actor, item?.name ?? 'Fluchtafel') > 0
      ? WORSEN.map(([type, id]) => ({id: `hurl:${id}`, label: `${influence(type)} +1`, cost: {ap: 1}, needs: 'npc', hint: L('only an influence the targeted enemy already has a level of', 'nur ein Einfluss, von dem der markierte Gegner bereits eine Stufe hat')})) : null),
    async act({id, actor, item, targets, notes}) {
      const kind = WORSEN.find(([, key]) => id === `hurl:${key}`);
      if (!kind) return;
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      const refund = async (why) => {
        await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + 1});
        notes.push(`${why} ${L('The tablet and the AP are kept.', 'Tafel und Ap bleiben erhalten.')}`);
      };
      if (!foe) return refund(L('Target an enemy first.', 'Markiere zuerst einen Gegner.'));
      if (num(A.influenceLevels(foe)[kind[0]]) < 1) return refund(`${label(foe)}: ${L('has no level of that influence yet.', 'hat von diesem Einfluss noch keine Stufe.')}`);
      if (!(await api.consume(actor, item?.name ?? 'Fluchtafel'))) return undefined;
      notes.push(`${label(foe)}: ${influence(kind[0])} ${await api.addInfluence(foe, kind[0], 1)}`);
      return undefined;
    }
  });

  // --- Dämonische Speise: strength for the body, fog for the mind, and a die for the soul afterwards
  const dessert = async (actor, notes) => {
    await E.removeEffect(actor, '§Dämonische Speise');
    const diceCount = Math.max(1, E.effectValue(actor, '§Speisen gegessen'));
    let stars = 0;
    for (let i = 0; i < diceCount; i++) if ((await api.hexxenDie()) === 'esprit') stars += 1;
    if (stars < 1) {
      await E.addEffect(actor, '§Speisen gegessen', {value: diceCount + 1, keep: true});
      notes.push(`${label(actor)} – ${name('Dämonische Speise')}: ${many(diceCount, L('die', 'Würfel'), L('dice', 'Würfel'))}, ${L(`no esprit star. Next time: ${diceCount + 1} dice.`, `kein Espritstern. Beim nächsten Mal: ${diceCount + 1} Würfel.`)}`);
      return;
    }
    await E.removeEffect(actor, '§Speisen gegessen');
    const to = num(actor.system?.vitiation?.value) + stars;
    await actor.update({'system.vitiation.value': to});
    notes.push(`${label(actor)} – ${name('Dämonische Speise')}: ${many(stars, L('esprit star', 'Espritstern'), L('esprit stars', 'Espritsterne'))} – ${L('Corruption', 'Verderbnis')} ${to}`);
  };
  P('Dämonische Speise', {
    actions: ({actor, item}) => (api.countItem(actor, item?.name ?? 'Dämonische Speise') > 0 && !E.hasEffect(actor, '§Dämonische Speise')
      ? {id: 'eat', label: L('eat', 'verzehren'), cost: {}, hint: L('for one fight or performance: +2 on skills of the body (KKR, ATH, GES), −2 on all others; afterwards HeXXen dice decide about Corruption', 'für einen Kampf oder eine Darbietung: +2 auf körperliche Fertigkeiten (KKR, ATH, GES), −2 auf alle anderen; danach entscheiden HeXXenwürfel über Verderbnis')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'eat' || !(await api.consume(actor, item?.name ?? 'Dämonische Speise'))) return;
      await E.addEffect(actor, '§Dämonische Speise', {keep: true});
      notes.push(`${label(actor)}: ${L('the body swells with strength, the mind clouds over.', 'der Körper strotzt vor Kraft, der Geist trübt sich.')}`);
    }
  });
  P('§Dämonische Speise', {
    rollBonus: ({skill}) => (skill?.system?.attribute ? (BODY.includes(String(skill.system.attribute).toUpperCase()) ? 2 : -2) : 0),
    async combatEnd({actor, notes}) {
      await dessert(actor, notes);
    },
    actions: ({combat}) => (fight(combat) ? null : {id: 'over', label: L('the performance is over', 'die Darbietung ist vorbei'), cost: {}}),
    async act({id, actor, notes}) {
      if (id === 'over') await dessert(actor, notes);
    }
  });
  P('§Speisen gegessen', {});
  for (const plain of ['Shaitanzähler', 'Sorbonnisches Präsenzmessgerät', 'Pfadglocken', 'Pfadglocke']) P(plain, {});

  /* ------------------------------------------------------------------ */
  /*  Enemy powers                                                        */
  /* ------------------------------------------------------------------ */

  P('Erwischt', {
    uses: ({actor}) => (E.hasEffect(actor, '§Erwischt') ? {id: 'none', label: L('only once per fight', 'nur einmal pro Kampf'), cost: {}, max: 1} : {id: 'alert', label: L('initiative +5 for the rest of the fight', 'Ini +5 für den Rest des Kampfes'), cost: {}, max: 1}),
    async react({id, actor, notes}) {
      if (id !== 'alert' || E.hasEffect(actor, '§Erwischt')) return;
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      if (!combatant || combatant.initiative === null || combatant.initiative === undefined) return;
      await E.addEffect(actor, '§Erwischt', {});
      await game.combat.setInitiative(combatant.id, Number(combatant.initiative) + 5);
      notes.push(`${label(actor)} – ${name('Erwischt')}: Ini ${Math.trunc(Number(combatant.initiative))}`);
    }
  });
  P('§Erwischt', {});

  P('+Lepröser Verfall', {
    postDamage({side, targetActor, result, notes, first}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result.target?.lepLost) < 1 || !first('Lepröser Verfall')) return;
      notes.push(`${name('Lepröser Verfall')}: ${label(targetActor)} ${L('crosses off an EH or MH box.', 'streicht ein EH- oder MH-Kästchen.')}`);
    }
  });

  // Arkanes Inferno: the hunter's own Quintessence burns
  P('Arkanes Inferno', {
    preDamage({side, ctx, targetActor}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Arkanes Inferno') return;
      const q = res(targetActor, 'quintessenz');
      ctx.opposedEffects = q > 0 ? [{type: 'mind', value: q * 2, per: 1, successBased: false}] : [];
    },
    postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Arkanes Inferno' || !result.hit || !first(`inferno:${targetActor?.uuid}`)) return;
      const q = res(targetActor, 'quintessenz');
      notes.push(`${name('Arkanes Inferno')}: ${q > 0
        ? L(`2 mind damage for each of ${label(targetActor)}'s ${q} Quintessence.`, `2 Geistschaden für jede der ${q} Quintessenz von ${label(targetActor)}.`)
        : L(`${label(targetActor)} holds no Quintessence – nothing burns.`, `${label(targetActor)} hält keine Quintessenz – nichts verbrennt.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Arenakampf: the crowd carries the enemies
  const arena = () => num(groupEffect('§Arenakampf')?.value);
  env('Arenakampf', {note: () => L('Arenakampf: at every Ini 0 an arena marker is laid out; every enemy attacks and works its powers at +1 per marker. A hunter who thrills the crowd (2 AP, Redekunst or Akrobatik, 5 successes) takes one away – no longer once there are 5.', 'Arenakampf: in jeder Ini 0 kommt ein Arenamarker hinzu; jeder Gegner greift an und wirkt seine Kräfte mit +1 pro Marker. Ein Jäger, der das Publikum begeistert (2 Ap, Redekunst oder Akrobatik, 5 Erfolge), nimmt einen weg – nicht mehr, sobald 5 ausliegen.')});
  P('§Arenakampf', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Arenakampf') || arena() >= 5) return;
      await T.setGroupEffect('§Arenakampf', (e) => ({...e, value: num(e.value) + 1}));
      notes.push(`${name('Arenakampf')}: ${many(arena(), L('arena marker', 'Arenamarker'), L('arena markers', 'Arenamarker'))}${arena() >= 5 ? L(' – the crowd is theirs for good.', ' – das Publikum gehört endgültig ihnen.') : ''}`);
    },
    actions: ({combat}) => (fight(combat) && arena() > 0 && arena() < 5
      ? {id: 'crowd', label: `${L('thrill the crowd', 'das Publikum begeistern')} (${arena()})`, cost: {ap: 2}, roll: ['Redekunst', 'Akrobatik'], hint: L('5 successes take one marker away', '5 Erfolge nehmen einen Marker weg')} : null),
    async act({id, successes, notes}) {
      if (id !== 'crowd' || arena() < 1 || arena() >= 5) return;
      if (num(successes) < 5) {
        notes.push(`${name('Arenakampf')}: ${L('the crowd is not impressed.', 'das Publikum bleibt unbeeindruckt.')}`);
        return;
      }
      await T.setGroupEffect('§Arenakampf', (e) => ({...e, value: num(e.value) - 1}));
      notes.push(`${name('Arenakampf')}: ${many(arena(), L('arena marker', 'Arenamarker'), L('arena markers', 'Arenamarker'))}`);
    },
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || ctx.attackerIsHunter || arena() < 1) return;
      ctx.extra ??= {};
      if (ctx.extra.arena === undefined) ctx.extra.arena = isMob(attackerActor) ? arena() : (await api.hexxenPool(arena())).successes;
      if (num(ctx.extra.arena) < 1) return;
      attack.successes = num(attack.successes) + num(ctx.extra.arena);
      notes.push(`${name('Arenakampf')}: +${num(ctx.extra.arena)}`);
    }
  });

  env('Gestaffelter Kampf', {note: () => L('Gestaffelter Kampf: the followers attack in round 1; in round 2 the heartless one joins and the priest withdraws; once most followers are down, the hound appears. Hold the reserves back unless the hunters have it too easy.', 'Gestaffelter Kampf: in Runde 1 greifen die Anhänger an; in Runde 2 greift der Herzlose ein, und der Priester zieht sich zurück; sind die meisten Anhänger besiegt, erscheint der Hund. Halte die Reserven zurück, solange die Jäger es nicht zu leicht haben.')});

  // --- Verbündeter Wolfspriester: one of three favours at every Ini 0
  env('Verbündeter Wolfspriester', {note: () => L(`Verbündeter Wolfspriester: at every Ini 0 the hunters pick one favour together (action panel, once a round): healing (three elixir dice of LP to share out), a spur (+1 on all tests next round), or ${Math.max(1, jz() - 1)} level-2 mob friends.`, `Verbündeter Wolfspriester: in jeder Ini 0 wählen die Jäger gemeinsam eine Gunst (Aktionsleiste, einmal pro Runde): Heilung (drei Elixierwürfel Lep zum Verteilen), Ansporn (+1 auf alle Proben in der nächsten Runde) oder ${Math.max(1, jz() - 1)} Bandenfreunde der Stufe 2.`)});
  P('§Verbündeter Wolfspriester', {
    actions: ({combat}) => (fight(combat) && num(groupEffect('§Verbündeter Wolfspriester')?.chosen) !== round(combat) ? [
      {id: 'wolf:heal', label: L('healing', 'Heilung'), cost: {}},
      {id: 'wolf:spur', label: L('a spur for the next round', 'Ansporn für die nächste Runde'), cost: {}},
      {id: 'wolf:call', label: L('followers come to you', 'Gefolgsleute kommen zu dir'), cost: {}}
    ] : null),
    async act({id, actor, combat, notes}) {
      if (!String(id).startsWith('wolf:') || num(groupEffect('§Verbündeter Wolfspriester')?.chosen) === round(combat)) return;
      await T.setGroupEffect('§Verbündeter Wolfspriester', (e) => ({...e, chosen: round(combat)}));
      if (id === 'wolf:heal') {
        const lp = await api.elixirDice(3);
        await addPool('§Wolfsheilung', lp);
        notes.push(`${name('Verbündeter Wolfspriester')}: ${lp} ${L('LP to share out – action panel.', 'Lep zum Verteilen – Aktionsleiste.')}`);
      } else if (id === 'wolf:spur') {
        await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Wolfsansporn'), {name: '§Wolfsansporn', round: round(combat) + 1}]);
        notes.push(`${name('Verbündeter Wolfspriester')}: ${L('+1 on all tests of the hunters in the next round.', '+1 auf alle Proben der Jäger in der nächsten Runde.')}`);
      } else if (id === 'wolf:call') {
        const n = Math.max(1, jz() - 1);
        await G.friends?.add(actor, {source: 'Verbündeter Wolfspriester', name: 'Verbündeter Wolfspriester', level: 2, count: n, until: 'fight'});
        notes.push(`${label(actor)}: ${G.friends?.line(actor) ?? n}`);
      }
    }
  });
  P('§Wolfsheilung', {
    actions: ({combat}) => (fight(combat) && pool('§Wolfsheilung') > 0 ? {id: 'lick', label: `${name('Verbündeter Wolfspriester')}: ${L('take healing', 'Heilung nehmen')} (${pool('§Wolfsheilung')})`, cost: {}, input: {min: 1, max: pool('§Wolfsheilung')}} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'lick' || pool('§Wolfsheilung') < 1) return;
      const n = Math.min(pool('§Wolfsheilung'), Math.max(1, num(value)));
      await takePool('§Wolfsheilung', n);
      notes.push(`${label(actor)}: +${await api.heal(actor, n)} ${L('LP', 'Lep')} (${pool('§Wolfsheilung')} ${L('left', 'übrig')})`);
    }
  });
  P('§Wolfsansporn', {
    // the effect carries the round it is good for, so it only exists in that round
    rollBonus: () => (groupEffect('§Wolfsansporn') ? 1 : 0)
  });

  // --- Achilleas Blut: heart markers the GM spends
  const hearts = () => num(groupEffect('§Achilleas Blut')?.value);
  env('Achilleas Blut', {note: () => L('Achilleas Blut: at every Ini 0 a heart marker is laid out. The GM spends them like threat markers, from any hunter\'s action panel: 1 – a hunter\'s attack goes astray, or a leader lands a hit with 3 successes that cannot be dodged or blocked; 2 – mobs worth twice the number of hunters arrive, or every hunter reels; 3 – a mighty servant enters the fight.', 'Achilleas Blut: in jeder Ini 0 kommt ein Herzmarker hinzu. Die HeXXenmeisterin gibt sie wie Bedrohungsmarker aus, über die Aktionsleiste eines beliebigen Jägers: 1 – der Angriff eines Jägers geht fehl, oder ein Anführer landet einen Treffer mit 3 Erfolgen, der sich weder ausweichen noch blocken lässt; 2 – Bandengegner im Wert der doppelten Jägerzahl erscheinen, oder alle Jäger taumeln; 3 – ein mächtiger Diener greift ein.')});
  const HEART = [
    ['heart:miss', 1, () => L('a hunter\'s attack goes astray (its AP are spent)', 'der Angriff eines Jägers geht fehl (seine Ap sind verbraucht)')],
    ['heart:hit', 1, () => L('a leader lands a hit with 3 successes, no dodge, no block', 'ein Anführer landet einen Treffer mit 3 Erfolgen, kein Ausweichen, kein Block')],
    ['heart:mobs', 2, () => L(`demonic mobs worth ${jz() * 2} levels arrive`, `dämonische Bandengegner mit insgesamt ${jz() * 2} Stufen erscheinen`)],
    ['heart:reel', 2, () => L('every hunter reels: an elixir die of penalty levels, mob friends run', 'alle Jäger taumeln: ein Elixierwürfel Malusstufen, Bandenfreunde suchen das Weite')],
    ['heart:lord', 3, () => L('a mighty servant enters the fight', 'ein mächtiger Diener greift ein')]
  ];
  P('§Achilleas Blut', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Achilleas Blut')) return;
      await T.setGroupEffect('§Achilleas Blut', (e) => ({...e, value: num(e.value) + 1}));
      notes.push(`${name('Achilleas Blut')}: ${many(hearts(), L('heart marker', 'Herzmarker'), L('heart markers', 'Herzmarker'))}`);
    },
    actions: ({combat}) => (fight(combat) && hearts() > 0
      ? HEART.filter(([, price]) => price <= hearts()).map(([id, price, text]) => ({id, label: `${L('GM', 'HeXXenmeisterin')} (${price} / ${hearts()}): ${text()}`, cost: {}})) : null),
    async act({id, notes}) {
      const entry = HEART.find(([key]) => key === id);
      if (!entry || hearts() < entry[1]) return;
      await T.setGroupEffect('§Achilleas Blut', (e) => ({...e, value: num(e.value) - entry[1]}));
      notes.push(`${name('Achilleas Blut')}: ${entry[2]()} (${hearts()} ${L('left', 'übrig')})`);
      if (id !== 'heart:reel') return;
      for (const hunter of api.combatants().hunters) {
        const rolled = Math.max(1, await api.elixirDice(1));
        // the friends are out of this fight, but they live
        let fled = 0;
        for (const group of G.friends?.groups(hunter) ?? []) fled += num(await G.friends.spend(hunter, group.id, num(group.count), 'spent'));
        notes.push(`${label(hunter)}: ${influence('penaltyLevel')} ${await api.addInfluence(hunter, 'penaltyLevel', rolled)}${fled > 0 ? ` – ${many(fled, L('mob friend runs', 'Bandenfreund sucht das Weite'), L('mob friends run', 'Bandenfreunde suchen das Weite'))}` : ''}`);
      }
    }
  });
}
