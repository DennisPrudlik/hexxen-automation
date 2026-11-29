/**
 * Serenissima Sinistra – Regionalia Venedig (second edition): the Paduanischer Tüftler with his soul glass, the
 * mirrors and instruments of the city, the enemy powers that are new in the book, and the environment effects of
 * its adventure.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * "Vulnerable to light" is read from a creature's Anfällig trait (Licht / light), or lent by the Seelenglasprisma.
 *
 * Simplifications:
 * - Seelenglas answers every Hex payment the module sees (GM cards, comparative powers, priced buttons) by itself.
 * - Paduanik-Waffe and Paduanik-Panzerung are items on the hunter who carries them, not marks on one weapon.
 * - Flammende Kerzen acts at the start of the round instead of at Ini 1; the whip's attack is rolled and
 *   announced, the GM carries it out.
 * - Der Venezianische Traum and the purely narrative mirrors stay with the table.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const LIGHT = /licht|\blight\b/i;

export function registerRegionaliaVenedig(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, env} = T;
  const G = api.gear;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const owns = (actor, item) => api.countItem(actor, item) > 0 || api.hasPower(actor, item);
  const lightShy = (actor) => G.vulnerable(actor, LIGHT);
  /** blood dice one by one: the sum, and whether a blank was among them */
  const flash = async (count) => {
    let sum = 0;
    let blank = false;
    for (let i = 0; i < count; i++) {
      const rolled = await api.bloodDice(1);
      sum += rolled;
      if (rolled < 1) blank = true;
    }
    return {sum, blank};
  };
  const dazzled = async (actor, notes) => notes.push(`${label(actor)}: ${L('a blank – dazzled by the flash,', 'leere Seite – vom Blitz geblendet,')} ${influence('penaltyLevel')} ${await api.addInfluence(actor, 'penaltyLevel', 1)}`);

  /* ------------------------------------------------------------------ */
  /*  Paduanischer Tüftler                                                */
  /* ------------------------------------------------------------------ */

  // the bonus itself sits in the make-CP action of the Sorbonnik pack
  P('Kunstfertiges Handwerk', {});
  P('Paduanik-Unikate', {});

  P('Seelenglas', {
    async hexSpent({actor, spender, amount, notes}) {
      if (!isNpc(spender) || !alive(spender) || num(amount) < 1 || !game.combat?.started) return;
      const {sum} = await flash(num(amount) * (lightShy(spender) ? 2 : 1));
      if (sum > 0) await api.damage(spender, sum, {type: 'pain', source: actor});
      notes.push(`${label(actor)} – ${name('Seelenglas')}: ${label(spender)} ${pain(sum)} (${many(num(amount) * (lightShy(spender) ? 2 : 1), L('blood die', 'Blutwürfel'), L('blood dice', 'Blutwürfel'))})`);
    }
  });

  P('Paduanik-Waffe', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && num(summary?.lepLost) + num(summary?.bufferLost) > 0 && !api.isUsed(actor, 'Paduanik-Waffe', 'round')
      ? {id: 'Paduanik-Waffe', label: name('Paduanik-Waffe'), cost: {}, hint: L(`once a round: ${lightShy(targetActor) ? 'two blood dice' : 'a blood die'} of light damage on top; a blank dazzles you`, `einmal pro Runde: ${lightShy(targetActor) ? 'zwei Blutwürfel' : 'ein Blutwürfel'} Lichtschaden zusätzlich; eine leere Seite blendet dich`)} : null),
    async react({id, actor, targetActor, reresolve, notes}) {
      if (id !== 'Paduanik-Waffe') return;
      await api.once(actor, 'Paduanik-Waffe', 'round');
      const {sum, blank} = await flash(lightShy(targetActor) ? 2 : 1);
      if (blank) await dazzled(actor, notes);
      await reresolve({mods: {bonusDamage: sum}, spent: ['Paduanik-Waffe'], note: `${name('Paduanik-Waffe')}: +${sum} ${L('light damage', 'Lichtschaden')}`});
    }
  });

  P('Paduanik-Panzerung', {
    reactions: ({actor, summary, attackerActor}) => (A.isHunter(actor) && isNpc(attackerActor) && num(summary?.lepLost) + num(summary?.bufferLost) > 0 && !api.isUsed(actor, 'Paduanik-Panzerung', 'round')
      ? {id: 'Paduanik-Panzerung', label: name('Paduanik-Panzerung'), cost: {}, hint: L(`once a round: ${lightShy(attackerActor) ? 'two blood dice' : 'a blood die'} of penalty levels for whoever hurt you; a blank dazzles you`, `einmal pro Runde: ${lightShy(attackerActor) ? 'zwei Blutwürfel' : 'ein Blutwürfel'} Malusstufen für den, der dich verletzt hat; eine leere Seite blendet dich`)} : null),
    async react({id, actor, attackerActor, notes}) {
      if (id !== 'Paduanik-Panzerung') return;
      await api.once(actor, 'Paduanik-Panzerung', 'round');
      const {sum, blank} = await flash(lightShy(attackerActor) ? 2 : 1);
      if (sum > 0) notes.push(`${name('Paduanik-Panzerung')}: ${label(attackerActor)} – ${influence('penaltyLevel')} ${await api.addInfluence(attackerActor, 'penaltyLevel', sum)}`);
      if (blank) await dazzled(actor, notes);
    }
  });

  P('Seelenglaskolben', {
    async hexSpent({actor, spender, amount, notes}) {
      if (!isLeader(spender) || num(amount) < 2 || !G.gainKp) return;
      await G.gainKp(actor, 1, notes, 'Seelenglaskolben');
    }
  });

  P('Seelenglasprisma', {
    actions: ({combat}) => (fight(combat)
      ? {id: 'beam', label: name('Seelenglasprisma'), cost: {ap: 2}, roll: 'Akademisches Wissen', needs: 'npc',
        hint: L('like an attack on a leader: its level comes off your successes; with one left it is vulnerable to light until the fight ends. Not against constructs and spirits.', 'wie ein Angriff auf einen Anführer: seine As wird von deinen Erfolgen abgezogen; bleibt einer, ist er bis zum Ende des Kampfes anfällig gegen Licht. Nicht gegen Konstrukte und Geistwesen.')} : null),
    async act({id, targets, successes, notes}) {
      if (id !== 'beam') return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a));
      if (!foe) {
        notes.push(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));
        return;
      }
      if (/konstrukt|construct|geist|spirit|ghost/i.test(`${foe.name} ${foe.system?.strategy ?? ''}`) || A.npcProfile(foe).traits.some((tr) => tr.type === 'ethereal')) {
        notes.push(`${label(foe)}: ${L('constructs and spirits are immune to the prism.', 'Konstrukte und Geistwesen sind gegen das Prisma immun.')}`);
        return;
      }
      if (num(successes) - level(foe) < 1) {
        notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} – ${L('the beam does not take.', 'der Strahl verfängt nicht.')}`);
        return;
      }
      await E.addEffect(foe, '§Lichtanfällig', {text: 'Licht', lent: true});
      notes.push(`${label(foe)}: ${L('vulnerable to light until the fight ends.', 'bis zum Ende des Kampfes anfällig gegen Licht.')}`);
    }
  });
  P('§Lichtanfällig', {});

  /* ------------------------------------------------------------------ */
  /*  Gear, mirrors and instruments                                       */
  /* ------------------------------------------------------------------ */

  const glare = () => !!groupEffect('§Gleißendes Licht');
  for (const lamp of ['Seelenglaslaterne', 'Leuchtspiegel']) {
    P(lamp, {
      actions: ({combat}) => (fight(combat) && !glare() ? {id: 'glare', label: `${name(lamp)}: ${L('a glaring light', 'gleißendes Licht')}`, cost: {ap: 1}, hint: L('until the fight ends every enemy vulnerable to light has −1 on all tests', 'bis zum Ende des Kampfes hat jeder gegen Licht anfällige Gegner −1 auf alle Proben')} : null),
      async act({id, notes}) {
        if (id !== 'glare' || glare()) return;
        await E.addCombatEffect({name: '§Gleißendes Licht'});
        notes.push(`${name(lamp)}: ${L('enemies vulnerable to light act at −1 until the fight ends.', 'gegen Licht anfällige Gegner handeln bis zum Ende des Kampfes mit −1.')}`);
      }
    });
  }
  P('§Gleißendes Licht', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || ctx.attackerIsHunter || !lightShy(attackerActor)) return;
      ctx.extra ??= {};
      if (ctx.extra.glare === undefined) ctx.extra.glare = isMob(attackerActor) ? 1 : (await api.hexxenPool(1)).successes;
      const lost = Math.min(num(attack.successes), num(ctx.extra.glare));
      if (lost < 1) return;
      attack.successes = num(attack.successes) - lost;
      notes.push(`${name('Seelenglaslaterne')}: −${lost}`);
    }
  });

  P('Seelenglaslupe', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === 'Recherche' ? {id: 'Seelenglaslupe', label: `${name('Seelenglaslupe')}: ${L('searching a small spot', 'eine kleine Stelle absuchen')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.Seelenglaslupe) ? 2 : 0)
  });

  // a focused test on the mirror's one skill gets +5 instead of +3: the box adds the missing 2
  P('Begabungsspiegel', {
    options: ({mode}) => (mode === 'skill' ? {id: 'Begabungsspiegel', label: `${name('Begabungsspiegel')}: ${L('a focused test on the mirror\'s skill', 'eine fokussierte Probe auf die Fertigkeit des Spiegels')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'skill' && num(chosen?.Begabungsspiegel) ? 2 : 0)
  });

  P('Erkenntnisspiegel', {
    actions: ({actor}) => (res(actor, 'quintessenz') > 0 ? {id: 'reveal', label: `${name('Erkenntnisspiegel')}: ${L('see every hidden secret here', 'alle verborgenen Geheimnisse hier erkennen')}`, cost: {quintessenz: 1}, hint: L('if something that matters comes to light, a HeXXen die: on the esprit star the mirror shatters', 'kommt etwas Bedeutsames ans Licht, ein HeXXenwürfel: beim Espritstern zerspringt der Spiegel')} : null),
    async act({id, actor, notes}) {
      if (id !== 'reveal') return;
      await E.addEffect(actor, '§Erkenntnisspiegel', {});
      notes.push(`${label(actor)} ${L('sees what is hidden. If it was something that matters: roll for the mirror (action panel).', 'erkennt, was verborgen ist. War es etwas Bedeutsames: würfle für den Spiegel (Aktionsleiste).')}`);
    }
  });
  P('§Erkenntnisspiegel', {
    actions: () => [{id: 'crack', label: `${name('Erkenntnisspiegel')}: ${L('it showed something that matters', 'er hat etwas Bedeutsames gezeigt')}`, cost: {}}, {id: 'whole', label: `${name('Erkenntnisspiegel')}: ${L('nothing of note', 'nichts von Belang')}`, cost: {}}],
    async act({id, actor, notes}) {
      if (id !== 'crack' && id !== 'whole') return;
      await E.removeEffect(actor, '§Erkenntnisspiegel');
      if (id === 'crack') notes.push((await api.hexxenDie()) === 'esprit' ? `${label(actor)}: ${L('esprit star – the mirror shatters.', 'Espritstern – der Spiegel zerspringt.')}` : `${label(actor)}: ${L('the mirror holds.', 'der Spiegel hält.')}`);
    }
  });

  const taint = (item, {en, german, ideas = false}) => P(item, {
    actions: ({actor}) => (!ideas || res(actor, 'ideen') > 0
      ? {id: 'use', label: `${name(item)}: ${L(en, german)}`, cost: {}, ...(ideas ? {costPer: {ideen: 1}, input: {min: 1, max: Math.min(5, res(actor, 'ideen'))}} : {}), hint: L('a Janus die: on the symbol 1 Corruption', 'ein Januswürfel: beim Symbol 1 Verderbnis')} : null),
    async act({id, actor, notes}) {
      if (id !== 'use') return;
      if (!(await api.janusBonus(1))) {
        notes.push(`${label(actor)}: ${L('no harm done.', 'es bleibt ohne Folgen.')}`);
        return;
      }
      const to = num(actor.system?.vitiation?.value) + 1;
      await actor.update({'system.vitiation.value': to});
      notes.push(`${label(actor)}: ${L('Janus symbol – Corruption', 'Janussymbol – Verderbnis')} ${to}`);
    }
  });
  taint('Seelenheliograph', {en: 'send a signal through the ether (up to 5 km)', german: 'ein Signal durch den Äther senden (bis 5 km)'});
  taint('Fernglas Patent 453', {en: 'look through an obstacle – 1 Idea per 25 cm of solid matter', german: 'durch ein Hindernis blicken – 1 Idee pro 25 cm fester Masse', ideas: true});

  for (const mirror of ['Gleißender Spiegel', 'Gleissender Spiegel']) {
    P(mirror, {
      actions: ({combat}) => (fight(combat) ? {id: 'blind', label: name(mirror), cost: {ap: 2}, needs: 'mob', hint: L('a blood die: the targeted mob falls if its level is no higher', 'ein Blutwürfel: der markierte Bandengegner fällt, wenn seine Stufe nicht höher ist')} : null),
      async act({id, actor, targets, notes}) {
        if (id !== 'blind') return;
        const rolled = await api.bloodDice(1);
        const mob = (targets ?? []).filter((m) => isMob(m) && alive(m)).find((m) => level(m) <= rolled);
        if (mob && await api.defeatMob(mob, {source: mirror, attackerActor: actor})) notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${label(mob)} ${L('is blinded and flees.', 'ist geblendet und flieht.')}`);
        else notes.push(`${L('Blood die', 'Blutwürfel')} ${rolled}: ${L('none of the targeted mobs is weak enough.', 'keiner der markierten Bandengegner ist schwach genug.')}`);
      }
    });
  }
  for (const plain of ['La Lucciola', 'Tresorspiegel', 'Zwillingsspiegel', 'Bindung lösen']) P(plain, {});

  /* ------------------------------------------------------------------ */
  /*  Enemy traits and powers                                             */
  /* ------------------------------------------------------------------ */

  P('Verlangsamung', {
    async postDamage({side, actor, result, notes, first}) {
      if (side !== 'target' || num(result.target?.lepLost) < 5 || result.target?.defeated || !first(`slow:${actor.uuid}`)) return;
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      if (!combatant || combatant.initiative === null || combatant.initiative === undefined) return;
      const to = Math.max(1, Number(combatant.initiative) - 1);
      await game.combat.setInitiative(combatant.id, to);
      notes.push(`${label(actor)} – ${name('Verlangsamung')}: Ini ${Math.trunc(to)}`);
    }
  });

  P('Spiegelwelt', {
    preDamage({side, ctx}) {
      if (side === 'attacker' && ctx.kind === 'opposed' && ctx.name === 'Spiegelwelt') ctx.opposedEffects = [];
    },
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Spiegelwelt' || !result.hit || !A.isHunter(targetActor) || !first('Spiegelwelt')) return;
      await E.addEffect(targetActor, '§Spiegelwelt', {});
      notes.push(`${name('Spiegelwelt')}: ${label(targetActor)} ${L('is drawn into the mirror – out of play until Ini 0, then back and standing free.', 'wird in den Spiegel gezogen – bis Ini 0 aus dem Spiel, dann zurück und freistehend.')}`);
    }
  });
  P('§Spiegelwelt', {
    async ini0({actor, notes}) {
      await E.removeEffect(actor, '§Spiegelwelt');
      notes.push(`${label(actor)} ${L('steps out of the mirror world, standing free.', 'tritt aus der Spiegelwelt, freistehend.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects of the adventure                                */
  /* ------------------------------------------------------------------ */

  env('Gleissender Spiegel', {note: () => L('Gleissender Spiegel: at Ini 1 of every round the mirror maker blinds one mob, which flees and counts as defeated (any hunter\'s action panel, with the mob targeted).', 'Gleissender Spiegel: in Ini 1 jeder Runde blendet die Spiegelmacherin einen Bandengegner, der flieht und als besiegt gilt (Aktionsleiste eines beliebigen Jägers, mit markiertem Bandengegner).')});
  P('§Gleissender Spiegel', {
    actions: ({combat}) => (fight(combat) && num(groupEffect('§Gleissender Spiegel')?.round) !== num(combat.round)
      ? {id: 'ally', label: `${name('Gleissender Spiegel')}: ${L('Ini 1 – the targeted mob is blinded', 'Ini 1 – der markierte Bandengegner wird geblendet')}`, cost: {}, needs: 'mob'} : null),
    async act({id, targets, combat, notes}) {
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
      if (id !== 'ally' || !mob || !(await api.defeatMob(mob, {source: 'Gleissender Spiegel'}))) return;
      await T.setGroupEffect('§Gleissender Spiegel', (e) => ({...e, round: num(combat?.round ?? game.combat?.round)}));
      notes.push(`${name('Gleissender Spiegel')}: ${label(mob)} ${L('flees.', 'flieht.')}`);
    }
  });

  env('Opfer retten', {note: () => L(`Opfer retten: hunters bring the bound victim to safety with a group test (2 AP, Dolche or Muskelspiel, ${jz() * 2} successes).`, `Opfer retten: Jäger bringen das gefesselte Opfer mit einer Sammelprobe in Sicherheit (2 Ap, Dolche oder Muskelspiel, ${jz() * 2} Erfolge).`)});
  T.quest('Opfer retten', {skill: ['Dolche', 'Muskelspiel'], need: () => jz() * 2, what: () => `${name('Opfer retten')}: ${L('cut the bonds or carry the victim off', 'die Fesseln durchschneiden oder das Opfer davontragen')}`, done: () => L('The victim is out of danger.', 'Dem Opfer droht keine Gefahr mehr.')});

  // --- Flammende Kerzen: every round something of the fiend seeps through
  const candles = () => groupEffect('§Flammende Kerzen');
  env('Flammende Kerzen', {note: () => L('Flammende Kerzen: every round the ritual candles flare and an elixir die picks what happens. Hunters knock candles over (1 AP a group, action panel); every 5 groups lower the die by 1.', 'Flammende Kerzen: in jeder Runde flammen die Ritualkerzen auf, und ein Elixierwürfel bestimmt, was geschieht. Jäger stoßen Kerzen um (1 Ap pro Gruppe, Aktionsleiste); je 5 Gruppen senken den Würfel um 1.')});
  P('§Flammende Kerzen', {
    rollBonus: () => -num(candles()?.steam),
    actions: ({actor, combat}) => (fight(combat) && candles() && num(actor.system?.encounter?.ap?.remaining) > 0
      ? {id: 'candles', label: `${name('Flammende Kerzen')}: ${L('knock candles over', 'Kerzen umstoßen')} (${num(candles().value)})`, cost: {}, costPer: {ap: 1}, input: {min: 1, max: Math.min(5, num(actor.system.encounter.ap.remaining))}} : null),
    async act({id, value, notes}) {
      if (id !== 'candles' || !candles()) return;
      await T.setGroupEffect('§Flammende Kerzen', (e) => ({...e, value: num(e.value) + Math.max(1, Math.min(5, num(value)))}));
      notes.push(`${name('Flammende Kerzen')}: ${many(num(candles().value), L('group of candles down', 'Kerzengruppe umgestoßen'), L('groups of candles down', 'Kerzengruppen umgestoßen'))}`);
    },
    async roundStart({actor, notes}) {
      const state = candles();
      if (!state || !leadHunter(actor)) return;
      const hunters = api.combatants().hunters;
      const fresh = hunters.filter((h) => !(state.lashed ?? []).includes(h.uuid));
      if (!fresh.length && num(state.value) >= 20) {
        await T.end('Flammende Kerzen');
        notes.push(`${name('Flammende Kerzen')}: ${L('too few candles are left burning – nothing comes through any more.', 'es brennen zu wenige Kerzen – nichts dringt mehr durch.')}`);
        return;
      }
      const rolled = Math.max(1, (await api.elixirDice(1)) - Math.floor(num(state.value) / 5));
      const head = `${name('Flammende Kerzen')} (${rolled}):`;
      if (rolled === 1) {
        if (!fresh.length) {
          notes.push(`${head} ${L('the whip has struck everyone already – nothing happens.', 'die Peitsche hat bereits jeden getroffen – nichts geschieht.')}`);
          return;
        }
        const who = fresh[Math.floor(Math.random() * fresh.length)];
        await T.setGroupEffect('§Flammende Kerzen', (e) => ({...e, lashed: [...(e.lashed ?? []), who.uuid]}));
        const hits = (await api.hexxenPool(10)).successes;
        notes.push(`${head} ${L(`the fiend's whip lashes at ${label(who)}: ${hits} attack successes, base damage 3; a hit knocks the hunter out of every bond (GM: carry the attack out).`, `die Peitsche des Teufels schlägt nach ${label(who)}: ${hits} Angriffserfolge, Grundschaden 3; ein Treffer stößt den Jäger aus allen Bindungen (HeXXenmeisterin: den Angriff ausführen).`)}`);
      } else if (rolled === 2 || rolled === 5) {
        const key = rolled === 2 ? 'ideen' : 'coups';
        const lines = [];
        for (const hunter of hunters) {
          const dmg = res(hunter, key);
          if (dmg > 0) await api.damage(hunter, dmg, {type: 'pain'});
          lines.push(`${label(hunter)} ${dmg}`);
        }
        notes.push(`${head} ${L(`pain damage for every ${rolled === 2 ? 'Idea' : 'Coup'} a hunter holds`, `Schmerzschaden für ${rolled === 2 ? 'jede Idee' : 'jeden Coup'} im Vorrat eines Jägers`)} – ${lines.join(', ')}`);
      } else if (rolled === 3) {
        notes.push(`${head} ${L(`${jz()} strangling gnomes appear – place them.`, `${jz()} Würgegnome erscheinen – stelle sie auf.`)}`);
      } else {
        const steam = Math.min(3, num(state.steam) + 1);
        await T.setGroupEffect('§Flammende Kerzen', (e) => ({...e, steam}));
        notes.push(`${head} ${L(`green vapour – every hunter acts at −${steam} (at most −3).`, `grüner Dampf – jeder Jäger handelt mit −${steam} (höchstens −3).`)}`);
      }
    }
  });

  env('Spiegel im Raum', {
    value: () => jz() * 2,
    note: (value) => `${name('Spiegel im Raum')}: ${L(`${num(value)} mirrors are whole. A hunter standing free smashes one for 2 AP; a pistol shot does it too, bound or not. With the last one gone every animated reflection is destroyed.`, `${num(value)} Spiegel sind intakt. Ein freistehender Jäger zerschlägt einen für 2 Ap; ein Pistolenschuss schafft es ebenfalls, gebunden oder nicht. Mit dem letzten sind alle Beseelten Spiegelbilder vernichtet.`)}`
  });
  P('§Spiegel im Raum', {
    actions: ({combat}) => (fight(combat) && groupEffect('§Spiegel im Raum') ? [
      {id: 'smash', label: `${name('Spiegel im Raum')}: ${L('smash a mirror', 'einen Spiegel zerschlagen')} (${num(groupEffect('§Spiegel im Raum').value)})`, cost: {ap: 2}},
      {id: 'shoot', label: `${name('Spiegel im Raum')}: ${L('you spent a pistol shot on a mirror', 'du hast einen Pistolenschuss auf einen Spiegel abgegeben')}`, cost: {}}
    ] : null),
    async act({id, notes}) {
      const state = groupEffect('§Spiegel im Raum');
      if ((id !== 'smash' && id !== 'shoot') || !state) return;
      const left = num(state.value) - 1;
      if (left > 0) {
        await T.setGroupEffect('§Spiegel im Raum', (e) => ({...e, value: left}));
        notes.push(`${name('Spiegel im Raum')}: ${many(left, L('mirror left', 'Spiegel übrig'), L('mirrors left', 'Spiegel übrig'))}`);
        return;
      }
      await T.end('Spiegel im Raum');
      notes.push(`${name('Spiegel im Raum')}: ${L('the last mirror breaks – every animated reflection is destroyed.', 'der letzte Spiegel zerbricht – alle Beseelten Spiegelbilder sind vernichtet.')}`);
    }
  });
  env('In einen Spiegel', {note: () => L('In einen Spiegel: a reflection standing free seizes the mirror maker in its turn. Unless it is destroyed or bound to a hunter, she is drawn into the mirror two rounds later.', 'In einen Spiegel: ein freistehendes Spiegelbild packt in seinem Zug die Spiegelmacherin. Wird es nicht zerstört oder an einen Jäger gebunden, wird sie zwei Runden später in den Spiegel gezogen.')});
  env('Caterin Corner', {note: () => L('Caterin Corner: she is invisible from the start of the fight and only joins it, enraged, once the animated reflections are destroyed.', 'Caterin Corner: sie ist ab Kampfbeginn unsichtbar und greift erst wutentbrannt ein, wenn die Beseelten Spiegelbilder zerstört sind.')});
  env('Heimtückische Angreifer', {note: () => L('Heimtückische Angreifer: the big creature is a distraction; two attackers creep up on the person the hunters protect. Only if the players say they keep an eye on her do they see them coming.', 'Heimtückische Angreifer: das große Wesen ist eine Ablenkung; zwei Angreifer schleichen sich an die Person an, die die Jäger beschützen. Nur wenn die Spieler ansagen, sie im Auge zu behalten, sehen sie sie kommen.')});
  env('Angelo Barovier greift ein', {note: () => L('Angelo Barovier greift ein: what he does depends on who is to be sacrificed – see the adventure. If he fights beside the hunters, their attacks may simply be made at +5.', 'Angelo Barovier greift ein: was er tut, hängt davon ab, wer geopfert werden soll – siehe Abenteuer. Kämpft er an der Seite der Jäger, können deren Angriffe einfach mit +5 ausgeführt werden.')});
  env('Das Opfer stirbt', {note: () => L('Das Opfer stirbt: only if the cult\'s leader is left alone long enough to use an action on the victim, or through the revenant\'s own hand – see the adventure.', 'Das Opfer stirbt: nur wenn der Anführer der Kabale lange genug unbehelligt bleibt, um eine Handlung auf das Opfer zu verwenden, oder durch die Hand des Wiedergängers – siehe Abenteuer.')});
}
