/**
 * Finstere Herzen (three adventures, first edition): the enemy powers that are new in them, the witch power
 * Dornendickicht of the first-edition core rules, and the environment effects of their fights.
 *
 * The adventures are first edition and are converted here: Erkennen → Recherche, Reflexe → Ausweichen,
 * Handwerk → Handwerken, Lanzen → Stangenwaffen; fire damage is pain damage; the grades of a condition are dropped.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Who is bound to whom and who stands in which zone is not tracked; the effects say what follows.
 * - Things with life points that are no creatures (the heart, the pillars, the baron, the thicket) are counters
 *   of their effect: a hunter rolls the attack as usual and enters the damage in the action panel.
 * - Buttons of the GM sit in the first hunter's action panel.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const PHYSICAL = ['KKR', 'ATH', 'GES'];
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];
const ARCANE = ['arcane:1', 'arcane:2', 'arcane:all'];
/** the six spirits of the temple, in the order of the die */
const SPIRITS = ['Grinda', 'Hadrea', 'Arborea', 'Norn', 'Mort', 'Sissila'];

export function registerFinstereHerzen(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, byUuid, loseAp, bloodPain, end, env} = T;
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const levels = (actor) => A.influenceLevels(actor);
  const gm = () => L('GM', 'HeXXenmeister');
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const corruption = (actor) => num(actor?.system?.vitiation?.value);
  const physical = ({mode, skill}) => ['attack', 'parry', 'dodge'].includes(mode) || PHYSICAL.includes(String(skill?.system?.attribute ?? '').toUpperCase());
  const hasTrait = (actor, trait) => T.hasTrait(actor, trait);
  const lost = (result) => num(result?.target?.lepLost) + num(result?.target?.bufferLost);
  const ownerOf = async (envName) => await byUuid(running(envName)?.by) ?? api.combatants().npcs.find((n) => isLeader(n) && alive(n)) ?? null;
  const dropGroup = (effectName) => E.updateCombatEffects((list) => list.filter((e) => e.name !== effectName));
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  /** an effect that only reminds the GM */
  const reminder = (envName, en, german) => env(envName, {note: () => `${name(envName)}: ${L(en, german)}`});
  /** a thing with life points: what a hit does to it */
  const strikeLabel = (en, german) => `${L('your hit', 'dein Treffer')} – ${L(en, german)}`;

  /* ------------------------------------------------------------------ */
  /*  Enemy traits                                                        */
  /* ------------------------------------------------------------------ */

  // --- Arkaner Angriff: Hex make the lasting harm of a hit worse, level for level
  const arcaneTop = new Map();
  P('Arkaner Angriff', {
    attackerReactions: ({actor, ctx, summary}) => {
      if (ctx?.kind !== 'attack') return null;
      const gained = Math.max(0, ...Object.values(summary?.influences ?? {}).map(num));
      const top = Math.min(gained, num(actor?.system?.hex));
      if (!isNpc(actor) || top < 1) return null;
      arcaneTop.set(actor.uuid, top);
      const more = (n) => L(`${name('Arkaner Angriff')}: +${n} ${n === 1 ? 'level' : 'levels'}`, `${name('Arkaner Angriff')}: +${n} ${n === 1 ? 'Stufe' : 'Stufen'}`);
      return [
        {id: ARCANE[0], label: more(1), cost: {hex: 1}},
        ...(top >= 3 ? [{id: ARCANE[1], label: more(2), cost: {hex: 2}}] : []),
        ...(top >= 2 ? [{id: ARCANE[2], label: more(top), cost: {hex: top}}] : [])
      ];
    },
    async react({id, actor, summary, targetActor, reresolve}) {
      if (!ARCANE.includes(id) || !targetActor) return;
      const [type, gained] = Object.entries(summary?.influences ?? {}).sort((a, b) => num(b[1]) - num(a[1]))[0] ?? [];
      if (!type || num(gained) < 1) return;
      const n = id === ARCANE[0] ? 1 : (id === ARCANE[1] ? 2 : Math.max(1, Math.min(num(gained), num(arcaneTop.get(actor.uuid)) || num(gained))));
      await reresolve({spent: ARCANE, note: `${name('Arkaner Angriff')}: ${influence(type)} +${n}`});
      await api.addInfluence(targetActor, type, n);
    }
  });

  // --- Stachelpanzer: whoever strikes it at close quarters is pricked
  P('Stachelpanzer', {
    async postDamage({side, ctx, attackerActor, notes, first}) {
      if (side !== 'target' || !A.isHunter(attackerActor) || ctx.kind !== 'attack' || ctx.ranged || ctx.name === 'Stangenwaffen' || ctx.dialog?.insidious || !first('Stachelpanzer')) return;
      const hurt = await bloodPain(attackerActor, ['Dolche', 'Fausthieb'].includes(ctx.name) ? 2 : 1);
      notes.push(`${name('Stachelpanzer')}: ${label(attackerActor)} ${pain(hurt)}`);
    }
  });

  // --- Glyphe des Widerstands: lasting damage bites only half as hard
  P('Glyphe des Widerstands', {
    ini0Damage({dmg, notes}) {
      if (num(dmg.amount) < 2) return;
      dmg.amount = Math.ceil(num(dmg.amount) / 2);
      notes.push(`${name('Glyphe des Widerstands')}: ${L('one point per level', 'ein Punkt pro Stufe')}`);
    }
  });

  // --- Glyphe des geteilten Lebens: what one bearer loses is shared out among all of them
  P('Glyphe des geteilten Lebens', {
    async postDamage({side, actor, result, notes, first}) {
      const loss = num(result?.target?.lepLost);
      if (side !== 'target' || !isNpc(actor) || loss < 2) return;
      const others = api.combatants().npcs.filter((n) => n.uuid !== actor.uuid && alive(n) && hasTrait(n, 'Glyphe des geteilten Lebens'));
      if (!others.length || !first(`shared:${actor.uuid}`)) return;
      const share = Math.floor(loss / (others.length + 1));
      if (share < 1) return;
      await api.heal(actor, share * others.length);
      for (const other of others) await api.damage(other, share, {type: 'pain', ignoreArmor: true});
      notes.push(`${name('Glyphe des geteilten Lebens')}: ${L(`${label(actor)} keeps ${loss - share * others.length} of the loss, ${others.map(label).join(', ')} ${others.length === 1 ? 'takes' : 'take'} ${share}${others.length === 1 ? '' : ' each'}.`, `${label(actor)} behält ${loss - share * others.length} des Verlusts, ${others.map(label).join(', ')} ${others.length === 1 ? 'nimmt' : 'nehmen je'} ${share}.`)}`);
    }
  });

  // --- Aura der Rechtschaffenheit: the pure are hard to strike – the corrupt less so
  const righteous = (actor) => isNpc(actor) && hasTrait(actor, 'Aura der Rechtschaffenheit') && !E.hasEffect(actor, '§Aura zerschmettert');
  P('Aura der Rechtschaffenheit', {
    async combatStart() {
      if (!groupEffect('§Aura der Rechtschaffenheit')) await E.addCombatEffect({name: '§Aura der Rechtschaffenheit'});
    }
  });
  P('§Aura der Rechtschaffenheit', {
    rollBonus: ({actor, mode, target}) => (mode === 'attack' && A.isHunter(actor) && righteous(target) ? -Math.max(0, 5 - corruption(actor)) : 0),
    attackerReactions: ({actor, summary, targetActor}) => (A.isHunter(actor) && righteous(targetActor) && summary.hit && num(summary.total) > 0
      ? {id: 'shatter', label: L('shatter the aura with your dark side', 'die Aura mit deiner finsteren Seite zerschmettern'), cost: {}, hint: L('1 Corruption for good; the aura is gone for all hunters', '1 dauerhafte Verderbnis; die Aura ist für alle Jäger vernichtet')} : null),
    async react({id, actor, targetActor, notes}) {
      if (id !== 'shatter' || !righteous(targetActor)) return;
      await actor.update({'system.vitiation.value': corruption(actor) + 1});
      await E.addEffect(targetActor, '§Aura zerschmettert', {});
      notes.push(`${label(actor)}: ${L('1 Corruption – the aura of', '1 Verderbnis – die Aura von')} ${label(targetActor)} ${L('breaks.', 'zerbricht.')}`);
    }
  });
  P('§Aura zerschmettert', {});

  // --- Körper aus Rauch und Flammen: hardly anything of matter can hurt it, and it can only cast
  P('Körper aus Rauch und Flammen', {
    uses: ({actor}) => (E.hasEffect(actor, '§Rauch und Flammen') || E.hasEffect(actor, '§Vom Kreuz gebannt') ? null
      : {id: 'smoke', label: L('dissolve into smoke and flames', 'sich in Rauch und Flammen auflösen'), cost: {hex: 1}, max: 1, hint: L('takes both actions; 1 Hex at every round start to stay so', 'kostet beide Handlungen; 1 Hex zu jedem Rundenbeginn, um so zu bleiben')}),
    async react({id, actor, notes}) {
      if (id !== 'smoke' || E.hasEffect(actor, '§Vom Kreuz gebannt')) return;
      await E.addEffect(actor, '§Rauch und Flammen', {});
      await E.addEffect(actor, '§Hex-Wachstum verloren', {});
      notes.push(`${label(actor)}: ${L('weapons do 7 less. It cannot strike and gains no Hex, but it can still cast.', 'Waffen richten 7 weniger an. Es kann nicht zuschlagen und baut keine Hex auf, kann aber weiterhin zaubern.')}`);
    }
  });
  const solid = async (actor) => {
    await E.removeEffect(actor, '§Rauch und Flammen');
    await E.removeEffect(actor, '§Hex-Wachstum verloren');
  };
  P('§Rauch und Flammen', {
    preDamage({side, ctx, target, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack') return;
      target.reduction = num(target.reduction) + 7;
      notes.push(`${name('Körper aus Rauch und Flammen')}: −7 ${L('damage', 'Schaden')}`);
    },
    async roundStart({actor, notes}) {
      if (!alive(actor)) return;
      if (await api.spendHex(actor, 1)) return;
      await solid(actor);
      notes.push(`${label(actor)} – ${name('Körper aus Rauch und Flammen')}: ${L('no Hex left, the body is solid again.', 'kein Hex mehr, der Körper ist wieder fest.')}`);
    }
  });
  P('§Vom Kreuz gebannt', {});
  const banish = async (target, notes) => {
    await solid(target);
    await E.addEffect(target, '§Vom Kreuz gebannt', {});
    notes.push(`${label(target)}: ${L('the cross tears the body of smoke and flames away, and it cannot take that shape again.', 'das Kreuz reißt den Körper aus Rauch und Flammen fort, und es kann diese Gestalt nicht mehr annehmen.')}`);
  };

  /* ------------------------------------------------------------------ */
  /*  Conditions                                                          */
  /* ------------------------------------------------------------------ */

  // --- Teerglut: burns slower than other fire and is hard to get off
  P('+Teerglut', {
    async postDamage({side, targetActor, result, notes}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result?.influences?.outerDamage?.gained) < 1 || E.hasEffect(targetActor, '§Teerglut')) return;
      await E.addEffect(targetActor, '§Teerglut', {});
      notes.push(`${name('Teerglut')}: ${label(targetActor)} – ${L('at Ini 0 only 1 damage per level of outer damage; shedding it is rolled with Fingerfertigkeit at −2.', 'in Ini 0 nur 1 Schaden pro äußerer Schadensstufe; der Abbau wird mit Fingerfertigkeit −2 gewürfelt.')}`);
    }
  });
  P('§Teerglut', {
    ini0Damage({dmg, notes}) {
      const outer = num(dmg.levels?.outerDamage);
      if (outer < 1) return;
      dmg.amount = Math.max(0, num(dmg.amount) - outer);
      notes.push(`${name('Teerglut')}: ${L('1 damage per level of outer damage', '1 Schaden pro äußerer Schadensstufe')}`);
    },
    async ini0({actor, notes}) {
      if (num(levels(actor).outerDamage) > 0) notes.push(`${name('Teerglut')}: ${label(actor)} ${L('sheds outer damage with Fingerfertigkeit at −2.', 'baut äußeren Schaden mit Fingerfertigkeit −2 ab.')}`);
      else await E.removeEffect(actor, '§Teerglut');
    }
  });

  // --- Schläfrigkeit: at five penalty levels the hunter sleeps
  const nod = async (actor, notes) => {
    if (!E.hasEffect(actor, '§Schläfrigkeit') || E.hasEffect(actor, '§Schlafend') || num(levels(actor).penaltyLevel) < 5) return;
    await E.addEffect(actor, '§Schlafend', {});
    if (!groupEffect('§Schlaflied')) await E.addCombatEffect({name: '§Schlaflied'});
    notes.push(`${label(actor)} ${L('falls asleep: no actions, and attacks on the sleeper are at +5. Another hunter wakes them for 2 AP (action panel); so does any damage.', 'schläft ein: keine Handlungen, und Angriffe auf den Schlafenden erhalten +5. Ein anderer Jäger weckt ihn für 2 Ap (Aktionsleiste); Schaden ebenso.')}`);
  };
  const wake = async (actor, notes) => {
    if (!E.hasEffect(actor, '§Schlafend')) return;
    await E.removeEffect(actor, '§Schlafend');
    if (num(levels(actor).penaltyLevel) > 4) await A.setInfluence(actor, 'penaltyLevel', 4);
    if (!api.combatants().hunters.some((h) => E.hasEffect(h, '§Schlafend'))) await dropGroup('§Schlaflied');
    notes.push(`${label(actor)} ${L('wakes with 4 penalty levels, still drowsy.', 'erwacht mit 4 Malusstufen, noch immer schläfrig.')}`);
  };
  P('+Schläfrigkeit', {
    async postDamage({side, targetActor, result, notes}) {
      if (side !== 'attacker' || !A.isHunter(targetActor) || num(result?.influences?.penaltyLevel?.gained) < 1) return;
      if (!E.hasEffect(targetActor, '§Schläfrigkeit')) await E.addEffect(targetActor, '§Schläfrigkeit', {});
      await nod(targetActor, notes);
    }
  });
  P('§Schläfrigkeit', {
    async roundStart({actor, notes}) {
      await nod(actor, notes);
    },
    async ini0({actor, notes}) {
      if (num(levels(actor).penaltyLevel) < 1 && !E.hasEffect(actor, '§Schlafend')) await E.removeEffect(actor, '§Schläfrigkeit');
      else await nod(actor, notes);
    },
    async postDamage({side, actor, result, notes}) {
      if (side === 'target' && lost(result) > 0) await wake(actor, notes);
    },
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || !E.hasEffect(actor, '§Schlafend') || ctx.kind !== 'attack' || !isNpc(attackerActor) || num(attack.successes) < 1) return;
      const more = await dice(ctx, 'asleep', attackerActor, 5);
      if (more < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${L('Asleep', 'Schlafend')}: +${more} ${L(more === 1 ? 'attack success' : 'attack successes', more === 1 ? 'Angriffserfolg' : 'Angriffserfolge')}`);
    }
  });
  P('§Schlafend', {});
  P('§Schlaflied', {
    actions: ({actor, combat}) => (fight(combat) && api.combatants().hunters.some((h) => h.uuid !== actor.uuid && E.hasEffect(h, '§Schlafend'))
      ? {id: 'wake', label: L('wake the targeted hunter', 'den markierten Jäger wecken'), cost: {ap: 2}, needs: 'hunter'} : null),
    async act({id, targets, notes}) {
      if (id !== 'wake') return;
      for (const sleeper of (targets ?? []).filter((t) => E.hasEffect(t, '§Schlafend'))) await wake(sleeper, notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy powers                                                        */
  /* ------------------------------------------------------------------ */

  // --- Wasserwelle: besides the stagger, every two net successes cost a blood die
  P('Wasserwelle', {
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || !result?.hit || !targetActor || !first(`wave:${targetActor.uuid}`)) return;
      const n = Math.floor(num(result.net) / 2);
      if (n > 0) notes.push(`${name('Wasserwelle')}: ${label(targetActor)} ${pain(await bloodPain(targetActor, n))}`);
      // a hunter beside the pool may be washed into it
      if (running('Im Becken') && A.isHunter(targetActor) && !E.hasEffect(targetActor, '§Im Wasser des Beckens') && (await api.janusBonus(1))) {
        await E.addEffect(targetActor, '§Im Wasser des Beckens', {});
        notes.push(`${name('Im Becken')}: ${label(targetActor)} ${L('is washed into the pool.', 'wird ins Becken gespült.')}`);
      }
    }
  });

  // --- Feuer legen: the place burns, and the creature feeds the fire with Hex
  const fire = () => groupEffect('§Feuerstufe');
  const burn = async (notes) => {
    const level = num(fire()?.value);
    if (level < 1) return;
    const {hunters, npcs} = api.combatants();
    const hit = [];
    for (const who of [...hunters, ...npcs.filter(alive)]) {
      const before = num(levels(who).outerDamage);
      const after = await api.addInfluence(who, 'outerDamage', level);
      if (num(after) > before) hit.push(`${label(who)} ${num(after)}`);
    }
    notes.push(`${name('Feuer legen')} (${L('fire level', 'Feuerstufe')} ${level}): ${influence('outerDamage')} – ${hit.join(', ') || L('nobody', 'niemand')}`);
  };
  P('Feuer legen', {
    async combatStart({actor, notes}) {
      if (fire()) return;
      await E.addCombatEffect({name: '§Feuerstufe', value: 1, by: actor.uuid});
      notes.push(`${name('Feuer legen')}: ${L('the place burns at fire level 1. Now and at every Ini 0 everyone who is not immune gains that many levels of outer damage. A bucket of water (2 AP, action panel) lowers the level by a blood die, at least by 1.', 'der Ort brennt mit Feuerstufe 1. Jetzt und in jeder Ini 0 erhält jeder, der nicht immun ist, so viele äußere Schadensstufen. Ein Eimer Wasser (2 Ap, Aktionsleiste) senkt die Stufe um einen Blutwürfel, mindestens um 1.')}`);
      await burn(notes);
    },
    uses: () => (num(fire()?.value) >= 5 ? null : {id: 'kindle', label: L('fire level +1', 'Feuerstufe +1'), cost: {hex: 1}, max: 5 - num(fire()?.value)}),
    async react({id, actor, notes}) {
      if (id !== 'kindle') return;
      if (!fire()) await E.addCombatEffect({name: '§Feuerstufe', value: 0, by: actor.uuid});
      await setGroupEffect('§Feuerstufe', (e) => ({...e, value: Math.min(5, num(e.value) + 1)}));
      notes.push(`${L('Fire level', 'Feuerstufe')} ${num(fire()?.value)}`);
    }
  });
  P('§Feuerstufe', {
    actions: ({combat}) => (fight(combat) && num(fire()?.value) > 0 ? {id: 'bucket', label: `${L('a bucket of water on the fire', 'ein Eimer Wasser ins Feuer')} (${L('level', 'Stufe')} ${num(fire().value)})`, cost: {ap: 2}} : null),
    async act({id, actor, notes}) {
      if (id !== 'bucket' || !fire()) return;
      const off = Math.max(1, await api.bloodDice(1));
      await setGroupEffect('§Feuerstufe', (e) => ({...e, value: Math.max(0, num(e.value) - off)}));
      notes.push(`${label(actor)}: ${L('fire level', 'Feuerstufe')} −${off} → ${num(fire()?.value)}`);
    },
    async ini0({actor, notes}) {
      if (leadHunter(actor)) await burn(notes);
    }
  });
  for (const sparks of ['Glut beleben', 'Lebende Funken erzeugen']) {
    P(sparks, {
      uses: ({actor}) => (num(actor.system?.health?.value) > 5 && num(E.effectValue(actor, '§Glut belebt')) < jz()
        ? {id: 'sparks', label: L('give 5 LP: three living sparks', '5 Lep opfern: drei Lebende Funken'), cost: {}, max: jz() - num(E.effectValue(actor, '§Glut belebt'))} : null),
      async react({id, actor, notes}) {
        if (id !== 'sparks' || num(E.effectValue(actor, '§Glut belebt')) >= jz()) return;
        await E.addEffect(actor, '§Glut belebt', {value: num(E.effectValue(actor, '§Glut belebt')) + 1});
        await api.damage(actor, 5, {type: 'pain', ignoreArmor: true});
        notes.push(`${label(actor)}: −5 ${L('LP', 'Lep')} – ${L('place three living sparks.', 'stelle drei Lebende Funken auf.')}`);
      }
    });
  }
  P('§Glut belebt', {});

  // --- Dornendickicht (core rules, first edition): thorns everywhere until the witch falls or they are cut down
  const thorns = () => groupEffect('§Dornendickicht');
  P('Dornendickicht', {
    uses: () => (thorns() || groupEffect('§Dornen gerodet') ? null : {id: 'thorns', label: L('raise the thicket', 'das Dickicht wachsen lassen'), cost: {hex: 5}, max: 1}),
    async react({id, actor, notes}) {
      if (id !== 'thorns' || thorns()) return;
      await E.addCombatEffect({name: '§Dornendickicht', value: 30, by: actor.uuid, pending: api.combatants().hunters.map((h) => h.id)});
      notes.push(L('Thorns cover the ground. When a round begins every hunter is in for a level of outer damage (bleeding): dodge it for 1 AP with a success on Ausweichen (action panel), or it comes at Ini 0. Sword hits for 30 damage in all cut the thicket down (its armour is 2).', 'Dornen überwuchern den Boden. Zu Beginn jeder Runde droht jedem Jäger eine äußere Schadensstufe (Blutung): weiche ihr für 1 Ap mit einem Erfolg auf Ausweichen aus (Aktionsleiste), sonst kommt sie in Ini 0. Schwerttreffer mit insgesamt 30 Schaden roden das Dickicht (es hat Pw 2).'));
    }
  });
  P('§Dornendickicht', {
    actions: ({actor, combat}) => (fight(combat) && thorns() ? [
      ...((thorns().pending ?? []).includes(actor.id) ? [{id: 'thorns:dodge', label: L('get clear of the thorns this round', 'den Dornen in dieser Runde entgehen'), cost: {ap: 1}, roll: 'Ausweichen'}] : []),
      {id: 'thorns:cut', label: `${strikeLabel('a sword on the thicket: enter the damage', 'ein Schwert ins Dickicht: trage den Schaden ein')} (${num(thorns().value)})`, cost: {}, input: {min: 1, max: 99}}
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (!thorns()) return;
      if (id === 'thorns:dodge') {
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the thorns hold on.', 'die Dornen halten fest.')}`);
          return;
        }
        await setGroupEffect('§Dornendickicht', (e) => ({...e, pending: (e.pending ?? []).filter((x) => x !== actor.id)}));
        notes.push(`${label(actor)}: ${L('clear of the thorns this round.', 'in dieser Runde frei von den Dornen.')}`);
      } else if (id === 'thorns:cut') {
        const left = num(thorns().value) - Math.max(0, num(value) - 2);
        if (left > 0) {
          await setGroupEffect('§Dornendickicht', (e) => ({...e, value: left}));
          notes.push(`${name('Dornendickicht')}: ${left} ${L('left', 'übrig')}`);
          return;
        }
        await dropGroup('§Dornendickicht');
        await E.addCombatEffect({name: '§Dornen gerodet'});
        notes.push(`${name('Dornendickicht')}: ${L('cut down; it cannot be raised again in this fight.', 'gerodet; es kann in diesem Kampf nicht erneut beschworen werden.')}`);
      }
    },
    async roundStart({actor}) {
      if (leadHunter(actor) && thorns()) await setGroupEffect('§Dornendickicht', (e) => ({...e, pending: api.combatants().hunters.map((h) => h.id)}));
    },
    async ini0({actor, notes}) {
      if (!thorns() || !(thorns().pending ?? []).includes(actor.id)) return;
      await setGroupEffect('§Dornendickicht', (e) => ({...e, pending: (e.pending ?? []).filter((x) => x !== actor.id)}));
      notes.push(`${name('Dornendickicht')}: ${label(actor)} – ${influence('outerDamage')} ${await api.addInfluence(actor, 'outerDamage', 1)}`);
    },
    async enemyFallen({actor, targetActor, notes}) {
      if (!leadHunter(actor) || !thorns() || thorns().by !== targetActor?.uuid) return;
      await dropGroup('§Dornendickicht');
      notes.push(`${name('Dornendickicht')}: ${L('withers with its witch.', 'verdorrt mit seiner Hexe.')}`);
    }
  });
  P('§Dornen gerodet', {});
  for (const known of ['Heilelixiere', 'Dolch der Anderswelt', 'Madonnenstatue']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  Herz des Waldes                                                     */
  /* ------------------------------------------------------------------ */

  reminder('Für die Königin', 'the sorcerer shouts it in the middle of the fight – a clue for later, nothing more.', 'der Zauberer ruft es mitten im Kampf – ein Hinweis für später, mehr nicht.');
  reminder('Rückzug', 'if the fight goes badly for the hunters, the scouts that stand free withdraw into the wood whenever you say so.', 'läuft der Kampf schlecht für die Jäger, ziehen sich freistehende Späher in den Wald zurück, sobald du es sagst.');
  reminder('Dragicas Strategie', 'witch and goat attack from afar until either is down to half its LP. Then the witch jumps to the balcony and goes for the baron. If the goat dies first she saves herself there too, at the price of a blood die of pain damage; a goat that lives flies off and may come back.', 'Hexe und Ziege greifen aus der Ferne an, bis eine von beiden auf die Hälfte ihrer Lep gefallen ist. Dann springt die Hexe auf den Balkon und geht auf den Freiherrn los. Stirbt die Ziege vorher, rettet sie sich ebenfalls dorthin, zum Preis eines Blutwürfels Schmerzschaden; eine überlebende Ziege fliegt fort und kann zurückkehren.');

  env('Helfender Wolf', {note: () => L('Helfender Wolf: a wolf fights on the hunters\' side. At every Ini 0 it takes out one scout of your choice (target it and use the button in the action panel). If the hunters attack the wolf, it flees.', 'Helfender Wolf: ein Wolf kämpft auf der Seite der Jäger. In jeder Ini 0 besiegt er einen Späher deiner Wahl (markiere ihn und nutze den Knopf in der Aktionsleiste). Greifen die Jäger den Wolf an, flieht er.')});
  P('§Helfender Wolf', {
    actions: ({actor, combat}) => (fight(combat) && running('Helfender Wolf') && leadHunter(actor) ? [
      ...(num(running('Helfender Wolf').bit) !== round(combat) ? [{id: 'wolf:bite', label: `${gm()}: ${L('the wolf takes the targeted mob', 'der Wolf reißt den markierten Bandengegner')}`, cost: {}, needs: 'mob'}] : []),
      {id: 'wolf:flee', label: `${gm()}: ${L('the hunters attacked the wolf – it flees', 'die Jäger haben den Wolf angegriffen – er flieht')}`, cost: {}}
    ] : null),
    async act({id, targets, combat, notes}) {
      if (!running('Helfender Wolf')) return;
      if (id === 'wolf:flee') {
        await end('Helfender Wolf');
        notes.push(L('The wolf is gone.', 'Der Wolf ist fort.'));
      } else if (id === 'wolf:bite') {
        const prey = (targets ?? []).find((t) => isMob(t) && alive(t));
        if (!prey) return;
        await setGroupEffect('§Helfender Wolf', (e) => ({...e, bit: round(combat)}));
        await api.defeatMob(prey, {source: name('Helfender Wolf')});
        notes.push(`${name('Helfender Wolf')}: ${label(prey)}`);
      }
    },
    ini0({actor, notes}) {
      if (leadHunter(actor) && running('Helfender Wolf') && num(running('Helfender Wolf').bit) !== round()) notes.push(`${name('Helfender Wolf')}: ${L('the wolf takes one scout – pick it (action panel).', 'der Wolf reißt einen Späher – wähle ihn (Aktionsleiste).')}`);
    }
  });

  // --- Der weiße Wolf: goes for one enemy's throat, round after round
  env('Der weiße Wolf', {
    value: (text) => (/elixier|würfel/i.test(String(text ?? '')) ? 0 : 5),
    note: (value) => L(`Der weiße Wolf: from the second round on the white wolf tears at the creature this effect belongs to – ${value ? `${value} pain damage` : 'an elixir die of pain damage'} at every round start. It is no combatant; if the hunters attack it, it flees. The GM switches between the two amounts in the action panel.`, `Der weiße Wolf: ab der zweiten Runde verbeißt sich der weiße Wolf in die Kreatur, zu der dieser Effekt gehört – ${value ? `${value} Schmerzschaden` : 'ein Elixierwürfel Schmerzschaden'} zu jedem Rundenbeginn. Er ist kein Kampfteilnehmer; greifen die Jäger ihn an, flieht er. Der HeXXenmeister wechselt in der Aktionsleiste zwischen den beiden Mengen.`)
  });
  P('§Der weiße Wolf', {
    actions: ({actor, combat}) => (fight(combat) && running('Der weiße Wolf') && leadHunter(actor) ? [
      {id: 'white:amount', label: `${gm()}: ${num(running('Der weiße Wolf').value) ? L('an elixir die instead of 5 points', 'ein Elixierwürfel statt 5 Punkten') : L('5 points instead of an elixir die', '5 Punkte statt eines Elixierwürfels')}`, cost: {}},
      {id: 'white:flee', label: `${gm()}: ${L('the hunters attacked the white wolf – it flees', 'die Jäger haben den weißen Wolf angegriffen – er flieht')}`, cost: {}}
    ] : null),
    async act({id, notes}) {
      if (!running('Der weiße Wolf')) return;
      if (id === 'white:flee') {
        await end('Der weiße Wolf');
        notes.push(L('The white wolf is gone.', 'Der weiße Wolf ist fort.'));
      } else if (id === 'white:amount') {
        await setGroupEffect('§Der weiße Wolf', (e) => ({...e, value: num(e.value) ? 0 : 5}));
        notes.push(`${name('Der weiße Wolf')}: ${num(running('Der weiße Wolf').value) ? L('5 points a round', '5 Punkte pro Runde') : L('an elixir die a round', 'ein Elixierwürfel pro Runde')}`);
      }
    },
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || !running('Der weiße Wolf')) return;
      const prey = await ownerOf('Der weiße Wolf');
      if (!prey || !alive(prey)) return;
      const n = num(running('Der weiße Wolf').value) || await api.elixirDice(1);
      await api.damage(prey, n, {type: 'pain'});
      notes.push(`${name('Der weiße Wolf')}: ${label(prey)} ${pain(n)}`);
    }
  });

  env('Tummelplatz der Waldtiere', {
    note: () => L('Tummelplatz der Waldtiere: whoever harms this place has the beasts of the wood against them from the first moment.', 'Tummelplatz der Waldtiere: wer diesem Ort schadet, hat vom ersten Augenblick an die Tiere des Waldes gegen sich.'),
    start: async (value, notes) => {
      const die = await api.elixirDice(1);
      notes.push(`${name('Tummelplatz der Waldtiere')}: ${L(`place forest animals worth ${jz() * die} mob levels in all (elixir die ${die}).`, `stelle Waldtiere im Wert von insgesamt ${jz() * die} Bandenstufen auf (Elixierwürfel ${die}).`)}`);
    }
  });

  env('Die Hexe flieht', {note: () => L('Die Hexe flieht: not before round 3. The witch or the goat must stand free and run to the other – both of its actions. The hunters then have one more round to shoot at them. If the goat is killed in the air the witch falls (button in the action panel).', 'Die Hexe flieht: nicht vor Runde 3. Die Hexe oder die Ziege muss freistehen und zur anderen laufen – beide Handlungen. Die Jäger haben dann noch eine Runde, um auf sie zu schießen. Wird die Ziege in der Luft getötet, stürzt die Hexe ab (Knopf in der Aktionsleiste).')});
  P('§Die Hexe flieht', {
    actions: ({actor, combat}) => (fight(combat) && running('Die Hexe flieht') && leadHunter(actor)
      ? {id: 'fall', label: `${gm()}: ${L('the goat is shot down – the witch falls', 'die Ziege wird abgeschossen – die Hexe stürzt ab')}`, cost: {}} : null),
    async act({id, notes}) {
      if (id !== 'fall' || !running('Die Hexe flieht')) return;
      const witch = await ownerOf('Die Hexe flieht');
      await end('Die Hexe flieht');
      if (!witch || !alive(witch)) return;
      const n = await api.bloodDice(3);
      if (n > 0) await api.damage(witch, n, {type: 'pain'});
      notes.push(`${label(witch)}: ${pain(n)}`);
    }
  });

  // --- Den Freiherrn beschützen: a man with 10 LP whom the witch wants dead
  const baron = () => running('Den Freiherrn beschützen');
  env('Den Freiherrn beschützen', {
    value: () => 10,
    note: (value) => L(`Den Freiherrn beschützen: the baron has ${value} LP and armour 1 and does nothing himself; the witch aims at least one attack a round at him. A hunter who announces at round start that they guard him has 1 AP less that round and may, standing free, draw attacks meant for him onto themselves. Enter hits on him in the action panel.`, `Den Freiherrn beschützen: der Freiherr hat ${value} Lep und Pw 1 und tut selbst nichts; die Hexe richtet pro Runde mindestens einen Angriff auf ihn. Ein Jäger, der zu Rundenbeginn ankündigt, ihn zu beschützen, hat in dieser Runde 1 Ap weniger und darf, wenn er freisteht, Angriffe auf ihn auf sich lenken. Trage Treffer auf ihn in der Aktionsleiste ein.`)
  });
  P('§Den Freiherrn beschützen', {
    actions: ({actor, combat}) => (fight(combat) && baron() ? [
      ...((baron().guards ?? []).includes(actor.id) ? [] : [{id: 'baron:guard', label: L('guard the baron this round', 'den Freiherrn in dieser Runde beschützen'), cost: {ap: 1}}]),
      ...(leadHunter(actor) ? [{id: 'baron:hit', label: `${gm()}: ${L('the baron is hit: enter the damage', 'der Freiherr wird getroffen: trage den Schaden ein')} (${num(baron().value)} ${L('LP', 'Lep')})`, cost: {}, input: {min: 1, max: 99}}] : [])
    ] : null),
    async act({id, actor, value, notes}) {
      if (!baron()) return;
      if (id === 'baron:guard') {
        await setGroupEffect('§Den Freiherrn beschützen', (e) => ({...e, guards: [...(e.guards ?? []), actor.id]}));
        notes.push(`${label(actor)} ${L('guards the baron: standing free, they may take any attack meant for him.', 'beschützt den Freiherrn: freistehend darf er jeden Angriff auf ihn auf sich lenken.')}`);
      } else if (id === 'baron:hit') {
        const left = num(baron().value) - Math.max(0, num(value) - 1);
        if (left > 0) {
          await setGroupEffect('§Den Freiherrn beschützen', (e) => ({...e, value: left}));
          notes.push(`${L('The baron has', 'Der Freiherr hat')} ${left} ${L('LP left.', 'Lep übrig.')}`);
          return;
        }
        await end('Den Freiherrn beschützen', false);
        notes.push(L('The baron is dead.', 'Der Freiherr ist tot.'));
      }
    },
    async roundStart({actor}) {
      if (leadHunter(actor) && baron()) await setGroupEffect('§Den Freiherrn beschützen', (e) => ({...e, guards: []}));
    }
  });

  // --- the dark heart: it heals everyone until it is destroyed
  const heart = () => running('Das Herz zerstören');
  env('Heilende Aura', {note: () => L('Heilende Aura: at every Ini 0 the heart heals every hunter and the creature this effect belongs to by two elixir dice of LP each (its own regeneration comes on top). It ends when the heart is destroyed.', 'Heilende Aura: in jeder Ini 0 heilt das Herz jeden Jäger und die Kreatur, zu der dieser Effekt gehört, um je zwei Elixierwürfel Lep (ihre eigene Regeneration kommt hinzu). Sie endet, wenn das Herz zerstört ist.')});
  P('§Heilende Aura', {
    async ini0({actor, notes}) {
      if (!running('Heilende Aura')) return;
      notes.push(`${name('Heilende Aura')}: ${label(actor)} +${await api.heal(actor, await api.elixirDice(2))} ${L('LP', 'Lep')}`);
      if (!leadHunter(actor)) return;
      const foe = await ownerOf('Heilende Aura');
      if (foe && alive(foe)) notes.push(`${name('Heilende Aura')}: ${label(foe)} +${await api.heal(foe, await api.elixirDice(2))} ${L('LP', 'Lep')}`);
    }
  });
  env('Das Herz zerstören', {
    value: () => jz() * 20,
    note: (value) => L(`Das Herz zerstören: the heart has ${value} LP and armour 7. Every hit that gets through lowers its armour by 1 for good; whoever carries the statue of the Madonna ignores the armour. Roll your attack as usual and enter the damage in the action panel. At 0 LP the healing aura ends.`, `Das Herz zerstören: das Herz hat ${value} Lep und Pw 7. Jeder Treffer, der durchdringt, senkt seinen Pw dauerhaft um 1; wer die Madonnenstatue trägt, ignoriert den Pw. Würfle deinen Angriff wie üblich und trage den Schaden in der Aktionsleiste ein. Bei 0 Lep endet die heilende Aura.`),
    start: async () => setGroupEffect('§Das Herz zerstören', (e) => ({...e, armour: 7}))
  });
  P('§Das Herz zerstören', {
    actions: ({combat}) => (fight(combat) && heart() ? [
      {id: 'heart:hit', label: `${strikeLabel('the heart: enter the damage', 'das Herz: trage den Schaden ein')} (${num(heart().value)} ${L('LP', 'Lep')}, ${L('armour', 'Pw')} ${num(heart().armour)})`, cost: {}, input: {min: 1, max: 99}},
      {id: 'heart:madonna', label: strikeLabel('the heart, carrying the Madonna: enter the damage', 'das Herz, mit der Madonna in der Hand: trage den Schaden ein'), cost: {}, input: {min: 1, max: 99}}
    ] : null),
    async act({id, value, notes}) {
      if (!heart() || !String(id).startsWith('heart:')) return;
      const through = Math.max(0, num(value) - (id === 'heart:madonna' ? 0 : num(heart().armour)));
      if (through < 1) {
        notes.push(`${name('Das Herz zerstören')}: ${L('the blow does not get through.', 'der Hieb dringt nicht durch.')}`);
        return;
      }
      const left = num(heart().value) - through;
      if (left > 0) {
        await setGroupEffect('§Das Herz zerstören', (e) => ({...e, value: left, armour: Math.max(0, num(e.armour) - 1)}));
        notes.push(`${name('Das Herz zerstören')}: ${left} ${L('LP', 'Lep')}, ${L('armour', 'Pw')} ${num(heart().armour)}`);
        return;
      }
      await end('Das Herz zerstören');
      if (running('Heilende Aura')) await end('Heilende Aura');
      notes.push(`${name('Das Herz zerstören')}: ${L('its light sinks to a glow. The healing aura is gone.', 'sein Licht sinkt zu einem Glühen. Die heilende Aura ist erloschen.')}`);
    }
  });

  // --- the boy turns, marker by marker
  const boy = () => running('Der Junge verwandelt sich');
  const turnAt = () => Math.max(1, jz() * 5 - 2 * num(boy()?.threat));
  env('Der Junge verwandelt sich', {note: () => L(`Der Junge verwandelt sich: at every Ini 0 the boy gains an elixir die of werewolf markers. At ${jz() * 5} he turns – two fewer for every level of the werewolf threat (the GM sets it in the action panel).`, `Der Junge verwandelt sich: in jeder Ini 0 baut der Junge Werwolf-Marker in Höhe eines Elixierwürfels auf. Bei ${jz() * 5} verwandelt er sich – zwei weniger für jede Stufe der Werwolf-Bedrohung (der HeXXenmeister stellt sie in der Aktionsleiste ein).`)});
  P('§Der Junge verwandelt sich', {
    actions: ({actor, combat}) => (fight(combat) && boy() && leadHunter(actor)
      ? {id: 'boy:threat', label: `${gm()}: ${L('set the werewolf threat level', 'die Werwolf-Bedrohungsstufe einstellen')} (${num(boy().value)} / ${turnAt()})`, cost: {}, input: {min: 0, max: 9}} : null),
    async act({id, value, notes}) {
      if (id !== 'boy:threat' || !boy()) return;
      await setGroupEffect('§Der Junge verwandelt sich', (e) => ({...e, threat: Math.max(0, num(value))}));
      notes.push(`${name('Der Junge verwandelt sich')}: ${num(boy().value)} / ${turnAt()}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !boy()) return;
      const markers = num(boy().value) + await api.elixirDice(1);
      if (markers >= turnAt()) {
        await end('Der Junge verwandelt sich', false);
        notes.push(`${name('Der Junge verwandelt sich')}: ${L('the boy is a werewolf now.', 'der Junge ist nun ein Werwolf.')}`);
        return;
      }
      await setGroupEffect('§Der Junge verwandelt sich', (e) => ({...e, value: markers}));
      notes.push(`${name('Der Junge verwandelt sich')}: ${markers} / ${turnAt()}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  In Flammen geboren                                                  */
  /* ------------------------------------------------------------------ */

  env('Weggeschleuderte Jäger', {note: () => L('Weggeschleuderte Jäger: a hunter hit by the oak guardian\'s branch thrust is flung away – all bonds gone and a blood die of pain damage (dealt by the module when the attack is called Aststoß).', 'Weggeschleuderte Jäger: ein vom Aststoß des Eichenwächters getroffener Jäger wird fortgeschleudert – alle Bindungen verloren und ein Blutwürfel Schmerzschaden (das Modul verteilt ihn, wenn der Angriff Aststoß heißt).')});
  P('§Weggeschleuderte Jäger', {
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'target' || !running('Weggeschleuderte Jäger') || !result?.hit || !/aststo(ß|ss)/i.test(String(ctx.name ?? '')) || !first(`flung:${actor.uuid}`)) return;
      notes.push(`${name('Weggeschleuderte Jäger')}: ${label(actor)} ${pain(await bloodPain(actor))} – ${L('all bonds gone.', 'alle Bindungen verloren.')}`);
    }
  });
  for (const middle of ['Mitte der Felsplatte', 'Mitte des Tanzplatzes']) reminder(middle, 'one hunter – no more – can stand in the middle, out of reach of the guardian and its roots; only the birds attack them there.', 'ein Jäger – nicht mehr – kann in der Mitte stehen, außer Reichweite des Wächters und seiner Wurzeln; dort greifen ihn nur die Vögel an.');

  reminder('Zonen', 'the hall has three zones: left (the margrave), middle (the false countess), right (where the fire witch appears). If it is unclear where a hunter stands, a Janus die decides: symbol middle, blank right – or middle and left for those who break in through a door.', 'der Saal hat drei Zonen: links (der Markgraf), Mitte (die falsche Gräfin), rechts (wo die Feuerhexe erscheint). Ist unklar, wo ein Jäger steht, entscheidet ein Januswürfel: Symbol Mitte, leere Seite rechts – oder Mitte und links für jene, die durch eine Tür hereinbrechen.');
  const panic = () => num(running('Panik')?.value);
  env('Panik', {
    value: (text) => num(String(text ?? '').match(/\d+/)?.[0]) || 5,
    note: (value) => L(`Panik: ${value} panic markers. Changing zone costs 2 AP and a roll on Muskelspiel, Akrobatik or Ausweichen at a penalty of the markers; a ranged attack into the next zone has the same penalty (a box in the roll dialog). At Ini 0 a Janus die: on the symbol one marker goes.`, `Panik: ${value} Panikmarker. Ein Zonenwechsel kostet 2 Ap und eine Probe auf Muskelspiel, Akrobatik oder Ausweichen mit einem Malus in Höhe der Marker; ein Fernkampfangriff in die Nachbarzone hat denselben Malus (ein Kästchen im Würfeldialog). In Ini 0 ein Januswürfel: beim Symbol verschwindet ein Marker.`)
  });
  P('§Panik', {
    actions: ({actor, combat}) => (fight(combat) && running('Panik') ? [
      {id: 'panic:zone', label: `${L('push through to the next zone', 'in die nächste Zone durchschlagen')} (${panic()})`, cost: {ap: 2}, roll: ['Muskelspiel', 'Akrobatik', 'Ausweichen'], mod: -panic()},
      ...(leadHunter(actor) ? [{id: 'panic:set', label: `${gm()}: ${L('set the panic markers', 'die Panikmarker einstellen')}`, cost: {}, input: {min: 0, max: 5}}] : [])
    ] : null),
    async act({id, actor, value, successes, notes}) {
      if (!running('Panik')) return;
      if (id === 'panic:zone') notes.push(`${label(actor)}: ${num(successes) >= 1 ? L('is through – move to the next zone.', 'ist durch – wechsle in die nächste Zone.') : L('is stuck in the crowd.', 'steckt in der Menge fest.')}`);
      else if (id === 'panic:set') {
        await setGroupEffect('§Panik', (e) => ({...e, value: Math.max(0, Math.min(5, num(value)))}));
        notes.push(`${name('Panik')}: ${panic()}`);
      }
    },
    options: ({mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName) && panic() > 0
      ? {id: 'panic', label: `${name('Panik')}: ${L('a shot into the next zone', 'ein Schuss in die Nachbarzone')}`, cost: {}, max: 1, hint: `−${panic()}`} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.panic) ? -panic() : 0),
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || panic() < 1 || !(await api.janusBonus(1))) return;
      await setGroupEffect('§Panik', (e) => ({...e, value: panic() - 1}));
      notes.push(`${name('Panik')}: ${L('people die in the fire – one marker less', 'Menschen sterben im Feuer – ein Marker weniger')} (${panic()})`);
    }
  });
  env('Verrammelte Türen', {
    value: () => 2,
    note: () => L('Verrammelte Türen: both doors of the hall are barred from outside. Forcing one from inside costs 3 AP a roll on Muskelspiel or Handwerken (with a tool chest; the book grants it +2) and takes 12 successes for each door.', 'Verrammelte Türen: beide Türen des Saals sind von außen verrammelt. Eine von innen aufzubrechen kostet 3 Ap pro Probe auf Muskelspiel oder Handwerken (mit Werkzeugkiste; das Buch gewährt dafür +2) und braucht 12 Erfolge pro Tür.')
  });
  P('§Verrammelte Türen', {
    actions: ({combat}) => (fight(combat) && running('Verrammelte Türen')
      ? {id: 'door', label: `${L('force a door', 'eine Tür aufbrechen')} (${num(running('Verrammelte Türen').progress)} / 12, ${many(num(running('Verrammelte Türen').value), L('door shut', 'Tür zu'), L('doors shut', 'Türen zu'))})`, cost: {ap: 3}, roll: ['Muskelspiel', 'Handwerken'], hint: L('group test: every roll adds its successes', 'Sammelprobe: jede Probe zählt ihre Erfolge dazu')} : null),
    async act({id, successes, notes}) {
      const doors = running('Verrammelte Türen');
      if (id !== 'door' || !doors) return;
      const progress = num(doors.progress) + Math.max(0, num(successes));
      if (progress < 12) {
        await setGroupEffect('§Verrammelte Türen', (e) => ({...e, progress}));
        notes.push(`${name('Verrammelte Türen')}: ${progress} / 12`);
        return;
      }
      if (num(doors.value) <= 1) {
        await end('Verrammelte Türen');
        notes.push(L('The last door breaks – the way out is open.', 'Die letzte Tür bricht – der Weg hinaus ist frei.'));
        return;
      }
      await setGroupEffect('§Verrammelte Türen', (e) => ({...e, value: num(e.value) - 1, progress: 0}));
      notes.push(L('A door breaks. One is still shut.', 'Eine Tür bricht. Eine ist noch verschlossen.'));
    }
  });
  env('Verhalten des Grafen', {note: () => L('Verhalten des Grafen: the margrave stands frozen. A hunter breaks his stupor with a roll on Redekunst at a penalty of the panic markers (action panel); after that he needs two rounds to reach safety.', 'Verhalten des Grafen: der Markgraf steht wie erstarrt. Ein Jäger löst seine Starre mit einer Probe auf Redekunst mit einem Malus in Höhe der Panikmarker (Aktionsleiste); danach braucht er zwei Runden, um in Sicherheit zu kommen.')});
  P('§Verhalten des Grafen', {
    actions: ({combat}) => (fight(combat) && running('Verhalten des Grafen') && !num(running('Verhalten des Grafen').value)
      ? {id: 'count', label: L('shake the margrave awake', 'den Markgrafen wachrütteln'), cost: {}, roll: 'Redekunst', mod: -panic()} : null),
    async act({id, actor, successes, combat, notes}) {
      if (id !== 'count' || !running('Verhalten des Grafen')) return;
      if (num(successes) < 1) {
        notes.push(`${label(actor)}: ${L('he does not hear a word.', 'er hört kein Wort.')}`);
        return;
      }
      await setGroupEffect('§Verhalten des Grafen', (e) => ({...e, value: round(combat)}));
      notes.push(L('The margrave stirs: one round to get up, one to leave the hall.', 'Der Markgraf regt sich: eine Runde zum Aufrappeln, eine, um den Saal zu verlassen.'));
    },
    async roundStart({actor, combat, notes}) {
      const since = num(running('Verhalten des Grafen')?.value);
      if (!leadHunter(actor) || !since) return;
      if (round(combat) - since < 2) {
        notes.push(L('The margrave is on his feet and heads for the door.', 'Der Markgraf ist auf den Beinen und strebt zur Tür.'));
        return;
      }
      await end('Verhalten des Grafen');
      notes.push(L('The margrave is safe.', 'Der Markgraf ist in Sicherheit.'));
    }
  });
  reminder('Verhalten der Infamis', 'she wants the margrave dead. To cross into his zone she must stand free and spend all her actions; in the round after that one action kills him – unless a hunter has bound her.', 'sie will den Markgrafen tot sehen. Um in seine Zone zu wechseln, muss sie freistehen und alle Handlungen aufwenden; in der Runde darauf tötet ihn eine Handlung – es sei denn, ein Jäger hat sie gebunden.');
  reminder('Verhalten der Maria', 'called against her will she stands still on the right and only defends herself. Freed from her bonds she attacks the other witch with fire from afar – see Kampf der Hexen.', 'gegen ihren Willen gerufen, steht sie reglos rechts und wehrt sich nur. Von ihren Fesseln befreit, greift sie die andere Hexe aus der Ferne mit Feuer an – siehe Kampf der Hexen.');
  reminder('Beelzebubs Kind', 'the cradle stands in the middle zone. A hunter who looks closer and has the vision loses a whole round. The child cannot be killed for good here.', 'die Wiege steht in der mittleren Zone. Ein Jäger, der genauer hinsieht und die Vision hat, verliert eine volle Runde. Das Kind kann hier nicht endgültig getötet werden.');
  env('Kampf der Hexen', {note: () => L('Kampf der Hexen: the two witches fight each other – tell it, do not roll it. From the next round on the module rolls a blood die for each at round start; three drops and that witch is beaten. A witch the hunters attack is left alone by the other.', 'Kampf der Hexen: die beiden Hexen bekämpfen einander – erzähle es, würfle es nicht aus. Ab der nächsten Runde würfelt das Modul zu Rundenbeginn für jede einen Blutwürfel; drei Tropfen, und diese Hexe ist besiegt. Eine Hexe, die die Jäger angreifen, lässt die andere in Ruhe.')});
  P('§Kampf der Hexen', {
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || !running('Kampf der Hexen')) return;
      const fire3 = (await api.bloodDice(1)) >= 3;
      const queen3 = (await api.bloodDice(1)) >= 3;
      if (!fire3 && !queen3) {
        notes.push(`${name('Kampf der Hexen')}: ${L('neither gives way.', 'keine weicht.')}`);
        return;
      }
      await end('Kampf der Hexen', false);
      notes.push(`${name('Kampf der Hexen')}: ${queen3 ? L('the witch queen is beaten and vanishes to her hiding place; the fire witch dissolves into sparks.', 'die Hexenkönigin ist besiegt und verschwindet in ihr Versteck; die Feuerhexe löst sich in Funken auf.') : L('the fire witch is beaten and dissolves into sparks; the witch queen turns to the margrave.', 'die Feuerhexe ist besiegt und löst sich in Funken auf; die Hexenkönigin wendet sich dem Markgrafen zu.')}`);
    }
  });

  // --- the spirit temple: six pillars lend the witch queen their gifts, and can be broken
  const temple = () => running('Anrufung der Geister');
  const called = () => temple()?.spirits ?? [];
  const lit = (n) => called().some((s) => s.id === n);
  const gift = (n) => [
    L('bark skin: armour +2', 'Rindenhaut: Pw +2'),
    L('she can cast Terrorwelle', 'sie kann Terrorwelle wirken'),
    L(`horned game worth ${jz()} mob levels at every Ini 0`, `Gehörntes Wild im Wert von ${jz()} Bandenstufen in jeder Ini 0`),
    L('she heals two elixir dice of LP at every Ini 0', 'sie heilt in jeder Ini 0 zwei Elixierwürfel Lep'),
    L('she can cast Spinnenfluch', 'sie kann Spinnenfluch wirken'),
    L('her punches poison: a level of inner damage for every two successes', 'ihre Fausthiebe vergiften: eine innere Schadensstufe je zwei Erfolge')
  ][n - 1];
  // the two spells a spirit lends: dice, the skill that resists, the condition of the penalty levels, most targets
  const SPELLS = {
    2: {power: 'Terrorwelle', dice: 13, skill: 'Geistesstärke', condition: 'Furcht', most: () => 3},
    5: {power: 'Spinnenfluch', dice: 15, skill: 'Recherche', condition: 'Spinnenfluch', most: () => jz()}
  };
  const aimed = (actor) => called().find((s) => s.id === num(temple()?.aim?.[actor.id])) ?? called()[0] ?? null;
  env('Anrufung der Geister', {note: () => L('Anrufung der Geister: once in her turn, as a free action, the witch queen calls one of the six spirits (button in the action panel; the module rolls which). Each lit pillar lends her a gift – and can now be broken: 12 LP, 4 less from everything but blunt weapons, nothing at all from weapons with a base damage below 3; or with tools for 3 AP and Handwerken (successes + 4). A broken pillar takes its gift with it.', 'Anrufung der Geister: einmal in ihrem Zug ruft die Hexenkönigin als freie Handlung einen der sechs Geister an (Knopf in der Aktionsleiste; das Modul würfelt, welchen). Jede leuchtende Säule verleiht ihr eine Gabe – und kann nun zerstört werden: 12 Lep, 4 weniger von allem außer Schlagwaffen, gar nichts von Waffen mit einem Grundschaden unter 3; oder mit Werkzeug für 3 Ap und Handwerken (Erfolge + 4). Eine zerstörte Säule nimmt ihre Gabe mit.')});
  reminder('Säulen zerstören', 'part of Anrufung der Geister – the strikes on the pillars are in the action panel there.', 'Teil von Anrufung der Geister – die Schläge auf die Säulen stehen dort in der Aktionsleiste.');
  const dim = async (n, notes) => {
    const queen = await ownerOf('Anrufung der Geister');
    if (n === 1 && queen && alive(queen)) await queen.update({'system.armorValue': Math.max(0, num(queen.system?.armorValue) - 2)});
    await setGroupEffect('§Anrufung der Geister', (e) => ({...e, spirits: (e.spirits ?? []).filter((s) => s.id !== n), broken: [...(e.broken ?? []), n]}));
    notes.push(`${SPIRITS[n - 1]}: ${L('the pillar breaks, its gift is gone', 'die Säule bricht, ihre Gabe erlischt')} (${gift(n)}).`);
  };
  P('§Anrufung der Geister', {
    actions: ({actor, combat}) => (fight(combat) && temple() ? [
      ...(called().length > 1 ? called().filter((s) => s.id !== aimed(actor)?.id).map((s) => ({id: `pillar:aim:${s.id}`, label: `${L('turn to the pillar of', 'sich der Säule zuwenden von')} ${SPIRITS[s.id - 1]} (${s.lep} ${L('LP', 'Lep')})`, cost: {}})) : []),
      ...(aimed(actor) ? [
        {id: 'pillar:blunt', label: `${strikeLabel('a blunt weapon on the pillar of', 'eine Schlagwaffe auf die Säule von')} ${SPIRITS[aimed(actor).id - 1]} (${aimed(actor).lep} ${L('LP', 'Lep')}): ${L('enter the damage', 'trage den Schaden ein')}`, cost: {}, input: {min: 1, max: 99}},
        {id: 'pillar:other', label: strikeLabel('any other weapon with a base damage of 3 or more: enter the damage (4 are taken off)', 'eine andere Waffe mit Grundschaden 3 oder mehr: trage den Schaden ein (4 werden abgezogen)'), cost: {}, input: {min: 1, max: 99}},
        {id: 'pillar:tools', label: L('take tools to the pillar', 'der Säule mit Werkzeug zu Leibe rücken'), cost: {ap: 3}, roll: 'Handwerken', hint: L('needs a tool chest: successes + 4 damage', 'braucht eine Werkzeugkiste: Erfolge + 4 Schaden')}
      ] : []),
      ...(leadHunter(actor) ? [
        ...(called().length + (temple().broken ?? []).length < 6 && num(temple().asked) !== round(combat) ? [{id: 'spirit:call', label: `${gm()}: ${L('she calls a spirit', 'sie ruft einen Geist an')}`, cost: {}}] : []),
        ...[2, 5].filter(lit).map((n) => ({id: `spirit:cast:${n}`, label: `${gm()}: ${L('she casts', 'sie wirkt')} ${name(SPELLS[n].power)} ${L('on the targeted hunters', 'auf die markierten Jäger')}`, cost: {}, hint: L(`1 Hex per target, at most ${SPELLS[n].most()}`, `1 Hex pro Ziel, höchstens ${SPELLS[n].most()}`)}))
      ] : [])
    ] : null),
    async act({id, actor, value, targets, successes, combat, notes}) {
      if (!temple()) return;
      const aim = String(id).match(/^pillar:aim:(\d)$/);
      const cast = String(id).match(/^spirit:cast:(\d)$/);
      if (aim) {
        await setGroupEffect('§Anrufung der Geister', (e) => ({...e, aim: {...(e.aim ?? {}), [actor.id]: num(aim[1])}}));
        notes.push(`${label(actor)}: ${SPIRITS[num(aim[1]) - 1]}`);
      } else if (cast && SPELLS[num(cast[1])]) {
        const spell = SPELLS[num(cast[1])];
        const queen = await ownerOf('Anrufung der Geister');
        const victims = (targets ?? []).filter((t) => A.isHunter(t)).slice(0, spell.most());
        if (!queen || !lit(num(cast[1]))) return;
        if (!victims.length) {
          notes.push(L('Target the hunters she casts it on.', 'Markiere die Jäger, auf die sie es wirkt.'));
          return;
        }
        if (!(await api.spendHex(queen, victims.length))) {
          notes.push(`${label(queen)}: ${L('not enough Hex.', 'nicht genug Hex.')}`);
          return;
        }
        const rolled = (await api.hexxenPool(spell.dice)).successes;
        const effect = {type: 'penaltyLevel', value: 1, per: 1, condition: spell.condition, text: L(`1 penalty level (${name(spell.condition)}) per net success`, `1 Malusstufe (${spell.condition}) pro Differenzerfolg`)};
        const message = await api.note(`<div class="hxa-line"><strong>${foundry.utils.escapeHTML(label(queen))}</strong>: ${foundry.utils.escapeHTML(name(spell.power))} – ${rolled} ${foundry.utils.escapeHTML(L(rolled === 1 ? 'success' : 'successes', rolled === 1 ? 'Erfolg' : 'Erfolge'))}</div>`);
        await api.engage(message, {kind: 'opposed', name: spell.power, skill: spell.skill, successes: rolled, effect, opposedEffects: [effect], effects: [],
          attackerUuid: queen.uuid, attackerIsHunter: false, hexCost: 0, extra: {}, notes: []}, queen, victims.map((v) => v.uuid));
      } else if (id === 'spirit:call') {
        const free = [1, 2, 3, 4, 5, 6].filter((n) => !lit(n) && !(temple().broken ?? []).includes(n));
        if (!free.length) return;
        const n = free[Math.floor(Math.random() * free.length)];
        const queen = await ownerOf('Anrufung der Geister');
        if (n === 1 && queen) await queen.update({'system.armorValue': num(queen.system?.armorValue) + 2});
        await setGroupEffect('§Anrufung der Geister', (e) => ({...e, asked: round(combat), spirits: [...(e.spirits ?? []), {id: n, lep: 12}]}));
        notes.push(`${SPIRITS[n - 1]}: ${gift(n)}. ${L('Her pillar glows and begins to crumble.', 'Ihre Säule leuchtet auf und beginnt zu bröckeln.')}`);
      } else if (['pillar:blunt', 'pillar:other', 'pillar:tools'].includes(id)) {
        const pillar = aimed(actor);
        if (!pillar) return;
        const dmg = id === 'pillar:tools' ? (num(successes) > 0 ? num(successes) + 4 : 0) : Math.max(0, num(value) - (id === 'pillar:other' ? 4 : 0));
        if (pillar.lep - dmg <= 0) {
          await dim(pillar.id, notes);
          return;
        }
        await setGroupEffect('§Anrufung der Geister', (e) => ({...e, spirits: (e.spirits ?? []).map((s) => (s.id === pillar.id ? {...s, lep: s.lep - dmg} : s))}));
        notes.push(`${SPIRITS[pillar.id - 1]}: ${pillar.lep - dmg} ${L('LP', 'Lep')}`);
      }
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !temple()) return;
      if (lit(3)) notes.push(`${SPIRITS[2]}: ${L(`place horned game worth ${jz()} mob levels.`, `stelle Gehörntes Wild im Wert von ${jz()} Bandenstufen auf.`)}`);
      const queen = lit(4) ? await ownerOf('Anrufung der Geister') : null;
      if (queen && alive(queen)) notes.push(`${SPIRITS[3]}: ${label(queen)} +${await api.heal(queen, await api.elixirDice(2))} ${L('LP', 'Lep')}`);
    },
    preDamage({side, ctx, attack, attackerActor}) {
      if (side !== 'target' || !lit(6) || ctx.kind !== 'attack' || !/faust/i.test(String(ctx.name ?? ''))) return;
      if (temple().by ? attackerActor?.uuid !== temple().by : !isLeader(attackerActor)) return;
      if (!(attack.effects ?? []).some((e) => e.type === 'innerDamage')) attack.effects = [...(attack.effects ?? []), {type: 'innerDamage', text: 'innerer Schaden (je 2, Vergiftung)', value: 1, per: 2, successBased: true, onLepLoss: false, condition: 'Vergiftung'}];
    }
  });

  // --- Im Becken: the water slows the hunters and heals whoever stands in it
  const wet = (actor) => E.hasEffect(actor, '§Im Wasser des Beckens');
  env('Im Becken', {note: () => L('Im Becken: the water spirit fights only from her pool; to strike her in melee a hunter must get in (1 AP in or out, action panel). In the water every roll of the body is at −2. A hunter outside who is hit by Wasserwelle may be washed in (a Janus die). At Ini 0 everyone in the water heals a blood die of LP.', 'Im Becken: die Wasserfrau kämpft nur aus ihrem Becken heraus; um sie im Nahkampf zu treffen, muss ein Jäger hinein (1 Ap hinein oder heraus, Aktionsleiste). Im Wasser ist jede körperliche Probe um −2 erschwert. Ein Jäger außerhalb, den eine Wasserwelle trifft, kann hineingespült werden (ein Januswürfel). In Ini 0 heilt jeder im Wasser einen Blutwürfel Lep.')});
  P('§Im Becken', {
    actions: ({actor, combat}) => (fight(combat) && running('Im Becken')
      ? {id: 'pool', label: wet(actor) ? L('climb out', 'herausklettern') : L('get into the water', 'ins Wasser steigen'), cost: {ap: 1}} : null),
    async act({id, actor, notes}) {
      if (id !== 'pool' || !running('Im Becken')) return;
      if (wet(actor)) await E.removeEffect(actor, '§Im Wasser des Beckens');
      else await E.addEffect(actor, '§Im Wasser des Beckens', {});
      notes.push(`${label(actor)}: ${wet(actor) ? L('in the water.', 'im Wasser.') : L('out of the water.', 'aus dem Wasser.')}`);
    },
    async ini0({actor, notes}) {
      if (!running('Im Becken')) return;
      if (wet(actor)) notes.push(`${name('Im Becken')}: ${label(actor)} +${await api.heal(actor, await api.bloodDice(1))} ${L('LP', 'Lep')}`);
      if (!leadHunter(actor)) return;
      const spirit = await ownerOf('Im Becken');
      if (spirit && alive(spirit)) notes.push(`${name('Im Becken')}: ${label(spirit)} +${await api.heal(spirit, await api.bloodDice(1))} ${L('LP', 'Lep')}`);
    }
  });
  P('§Im Wasser des Beckens', {rollBonus: (args) => (physical(args) ? -2 : 0)});

  /* ------------------------------------------------------------------ */
  /*  Sieben mal sieben Jahre                                             */
  /* ------------------------------------------------------------------ */

  env('Kampf in Wellen', {note: () => L('Kampf in Wellen: the brood stands in round 1, the scouts join in round 2, the warriors and their sorcerer in round 3 (the module reminds you).', 'Kampf in Wellen: in Runde 1 steht die Brut, in Runde 2 kommen die Späher dazu, in Runde 3 die Krieger mit ihrem Zauberer (das Modul erinnert dich).')});
  P('§Kampf in Wellen', {
    async roundStart({actor, combat, notes}) {
      if (!leadHunter(actor) || !running('Kampf in Wellen')) return;
      if (round(combat) === 2) notes.push(`${name('Kampf in Wellen')}: ${L('place the scouts.', 'stelle die Späher auf.')}`);
      else if (round(combat) === 3) {
        notes.push(`${name('Kampf in Wellen')}: ${L('place the warriors and the sorcerer.', 'stelle die Krieger und den Zauberer auf.')}`);
        await end('Kampf in Wellen', false);
      }
    }
  });
  const pit = () => running('Die Feuergrube');
  const captive = () => groupEffect('§Der Gefangene');
  env('Die Feuergrube', {
    note: () => L(`Die Feuergrube: once a round an enemy that is not bound may feed the fire with one action (button in the action panel) – a fire marker. At Ini 0 everyone in the fight loses 1 LP per marker. At ${jz() + 1} markers the captive above the pit is dead.`, `Die Feuergrube: einmal pro Runde kann ein nicht gebundener Gegner mit einer Handlung das Feuer anheizen (Knopf in der Aktionsleiste) – ein Feuermarker. In Ini 0 verliert jeder Kampfteilnehmer 1 Lep pro Marker. Bei ${jz() + 1} Markern ist der Gefangene über der Grube tot.`),
    start: async () => {
      if (!captive()) await E.addCombatEffect({name: '§Der Gefangene', rope: 0, loose: false});
    }
  });
  P('§Die Feuergrube', {
    actions: ({actor, combat}) => (fight(combat) && pit() && leadHunter(actor) && num(pit().fed) !== round(combat)
      ? {id: 'pit:feed', label: `${gm()}: ${L('an enemy feeds the fire', 'ein Gegner heizt das Feuer an')} (${num(pit().value)})`, cost: {}} : null),
    async act({id, combat, notes}) {
      if (id !== 'pit:feed' || !pit()) return;
      await setGroupEffect('§Die Feuergrube', (e) => ({...e, value: num(e.value) + 1, fed: round(combat)}));
      notes.push(`${name('Die Feuergrube')}: ${many(num(pit().value), L('fire marker', 'Feuermarker'), L('fire markers', 'Feuermarker'))}`);
      if (num(pit().value) > jz() && captive()) {
        await dropGroup('§Der Gefangene');
        notes.push(L('The flames reach the captive. He is dead.', 'Die Flammen erreichen den Gefangenen. Er ist tot.'));
      }
    },
    async ini0({actor, notes}) {
      const heat = num(pit()?.value);
      if (heat < 1) return;
      await api.damage(actor, heat, {type: 'pain', ignoreArmor: true});
      if (!leadHunter(actor)) return;
      for (const foe of api.combatants().npcs.filter(alive)) await api.damage(foe, heat, {type: 'pain', ignoreArmor: true});
      notes.push(`${name('Die Feuergrube')}: ${L(`everyone loses ${heat} LP.`, `jeder verliert ${heat} Lep.`)}`);
    }
  });
  reminder('Köhler befreien', 'the steps are in every hunter\'s action panel while the captive hangs above the pit: jump to him (1 AP, Akrobatik −2 – a miss lands in the pit), loosen his bonds (2 AP, Fingerfertigkeit −2), jump down with him (1 AP).', 'die Schritte stehen in der Aktionsleiste jedes Jägers, solange der Gefangene über der Grube hängt: zu ihm springen (1 Ap, Akrobatik −2 – ein Fehlsprung endet in der Grube), seine Fesseln lösen (2 Ap, Fingerfertigkeit −2), mit ihm herabspringen (1 Ap).');
  reminder('Köhler opfern', 'the sorcerer, standing free, may spend one action in each of two rounds to cut the rope (button in the action panel). When it parts the captive dies – unless a hunter who has not acted yet may free him at once, or a hunter standing free catches the rope with a roll on Ausweichen and holds it for 3 AP a round.', 'der Zauberer kann freistehend in zwei Runden je eine Handlung aufwenden, um das Seil zu durchtrennen (Knopf in der Aktionsleiste). Reißt es, stirbt der Gefangene – es sei denn, ein Jäger, der noch nicht an der Reihe war, darf ihn sofort befreien, oder ein freistehender Jäger fängt das Seil mit einer Probe auf Ausweichen und hält es für 3 Ap pro Runde.');
  P('§Der Gefangene', {
    actions: ({actor, combat}) => {
      if (!fight(combat) || !captive()) return null;
      const mine = E.effectValue(actor, '§Am Gefangenen');
      const holder = captive().holder;
      return [
        ...(!mine && !captive().with ? [{id: 'captive:jump', label: L('jump to the captive', 'zum Gefangenen springen'), cost: {ap: 1}, roll: 'Akrobatik', mod: -2, hint: L('standing free; a miss lands in the pit', 'freistehend; ein Fehlsprung endet in der Grube')}] : []),
        ...(mine === 1 ? [{id: 'captive:untie', label: L('loosen his bonds', 'seine Fesseln lösen'), cost: {ap: 2}, roll: 'Fingerfertigkeit', mod: -2}] : []),
        ...(mine === 2 ? [{id: 'captive:down', label: L('jump down with him', 'mit ihm herabspringen'), cost: {ap: 1}}] : []),
        ...(num(captive().rope) >= 2 && !holder ? [{id: 'captive:hold', label: L('catch the rope', 'das Seil fangen'), cost: {}, roll: 'Ausweichen', hint: L('standing free; holding it costs 3 AP every round', 'freistehend; es zu halten kostet jede Runde 3 Ap')}] : []),
        ...(leadHunter(actor) && num(captive().rope) < 2 ? [{id: 'captive:cut', label: `${gm()}: ${L('the sorcerer cuts at the rope', 'der Zauberer schneidet am Seil')} (${num(captive().rope)} / 2)`, cost: {}}] : [])
      ];
    },
    async act({id, actor, successes, notes}) {
      if (!captive() || !String(id).startsWith('captive:')) return;
      const set = (change) => E.updateCombatEffects((list) => list.map((e) => (e.name === '§Der Gefangene' ? {...e, ...change} : e)));
      if (id === 'captive:cut') {
        await set({rope: num(captive().rope) + 1});
        notes.push(num(captive().rope) >= 2
          ? L('The rope parts. The captive falls – unless a hunter frees him now or catches the rope (action panel).', 'Das Seil reißt. Der Gefangene stürzt – es sei denn, ein Jäger befreit ihn jetzt oder fängt das Seil (Aktionsleiste).')
          : L('The rope is half cut.', 'Das Seil ist halb durchtrennt.'));
      } else if (id === 'captive:hold') {
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the rope slips through their fingers.', 'das Seil gleitet ihm durch die Finger.')}`);
          return;
        }
        await set({holder: actor.id});
        await E.addEffect(actor, '§Hält das Seil', {});
        notes.push(`${label(actor)} ${L('holds the rope: 3 AP less every round, and it slips when their LP fall below 0.', 'hält das Seil: jede Runde 3 Ap weniger, und es entgleitet ihm, wenn seine Lep unter 0 fallen.')}`);
      } else if (id === 'captive:jump') {
        if (num(successes) >= 1) {
          await E.addEffect(actor, '§Am Gefangenen', {value: 1});
          await set({with: actor.id});
          notes.push(`${label(actor)} ${L('clings to the captive.', 'klammert sich an den Gefangenen.')}`);
          return;
        }
        const n = (await api.bloodDice(1)) + num(pit()?.value);
        if (n > 0) await api.damage(actor, n, {type: 'pain'});
        notes.push(`${label(actor)} ${L('lands in the pit', 'landet in der Grube')}: ${pain(n)}. ${L('They can climb out by themselves.', 'Er kann sich selbst herausziehen.')}`);
      } else if (id === 'captive:untie') {
        if (num(successes) < 1) {
          notes.push(`${label(actor)}: ${L('the knots hold.', 'die Knoten halten.')}`);
          return;
        }
        await E.addEffect(actor, '§Am Gefangenen', {value: 2});
        notes.push(`${label(actor)}: ${L('the bonds are loose.', 'die Fesseln sind gelöst.')}`);
      } else if (id === 'captive:down') {
        await E.removeEffect(actor, '§Am Gefangenen');
        for (const h of api.combatants().hunters) await E.removeEffect(h, '§Hält das Seil');
        await dropGroup('§Der Gefangene');
        notes.push(`${label(actor)} ${L('brings the captive down safely.', 'bringt den Gefangenen sicher herunter.')}`);
      }
    }
  });
  P('§Am Gefangenen', {});
  P('§Hält das Seil', {
    async roundStart({actor, notes}) {
      if (num(actor.system?.health?.value) < 0 || !captive()) {
        await E.removeEffect(actor, '§Hält das Seil');
        if (captive()) notes.push(`${label(actor)} ${L('lets go of the rope.', 'lässt das Seil los.')}`);
        return;
      }
      notes.push(`${label(actor)} ${L('holds the rope', 'hält das Seil')}: −${await loseAp(actor, 3)} ${L('AP', 'Ap')}`);
    }
  });
  reminder('Unhold-Grotte', 'if the fight is too easy, use the rules for such a grotto from Hexenzorn; the idol is weak here, so the cave\'s power is 6.', 'ist der Kampf zu leicht, nutze die Regeln für eine solche Grotte aus Hexenzorn; der Götze ist hier schwach, der Machtwert der Höhle beträgt 6.');
  reminder('Kampfablauf', 'the goat devil opens with claws and fire (the fire at most once a round). At about a third of its LP it turns to smoke and flames and attacks with fire only.', 'der Ziegenteufel beginnt mit Klauen und Feuer (das Feuer höchstens einmal pro Runde). Bei etwa einem Drittel seiner Lep wird er zu Rauch und Flammen und greift nur noch mit Feuer an.');
  env('Gottfried und das Kreuz', {note: () => L('Gottfried und das Kreuz: when you choose – the hunters are losing, or the devil is nearly beaten and has turned to smoke – the old man appears and raises the cross (button in the action panel). The devil loses its body of smoke and flames and cannot take it again.', 'Gottfried und das Kreuz: wenn du es willst – die Jäger verlieren, oder der Teufel ist fast besiegt und zu Rauch geworden – erscheint der Alte und hebt das Kreuz (Knopf in der Aktionsleiste). Der Teufel verliert seinen Körper aus Rauch und Flammen und kann ihn nicht mehr annehmen.')});
  P('§Gottfried und das Kreuz', {
    actions: ({actor, combat}) => (fight(combat) && running('Gottfried und das Kreuz') && leadHunter(actor)
      ? {id: 'gottfried', label: `${gm()}: ${L('the old man raises the cross', 'der Alte hebt das Kreuz')}`, cost: {}} : null),
    async act({id, notes}) {
      if (id !== 'gottfried' || !running('Gottfried und das Kreuz')) return;
      const devil = await ownerOf('Gottfried und das Kreuz');
      await end('Gottfried und das Kreuz', false);
      if (devil) await banish(devil, notes);
    }
  });
  const cross = () => running('Das Kreuz des Inquisitors');
  env('Das Kreuz des Inquisitors', {
    value: (text) => num(String(text ?? '').match(/\d+/)?.[0]) || 7,
    note: (value) => L(`Das Kreuz des Inquisitors: a hunter who knows how to wake it – the book says who does – raises it for 3 AP and 2 Ideas, and one enchantment or immunity of the targeted enemy is destroyed (the GM says which; a body of smoke and flames goes first). Its power lasts for ${value} more uses in all.`, `Das Kreuz des Inquisitors: ein Jäger, der es zu wecken weiß – wer das ist, steht im Buch –, hebt es für 3 Ap und 2 Ideen, und eine Verzauberung oder Immunität des markierten Gegners wird vernichtet (der HeXXenmeister sagt, welche; ein Körper aus Rauch und Flammen zuerst). Seine Kraft reicht insgesamt noch für ${value} Anwendungen.`)
  });
  P('§Das Kreuz des Inquisitors', {
    actions: ({combat}) => (fight(combat) && cross() && num(cross().value) > 0
      ? {id: 'cross', label: `${L('raise the cross against the targeted enemy', 'das Kreuz gegen den markierten Gegner erheben')} (${num(cross().value)})`, cost: {ap: 3, ideen: 2}, needs: 'npc'} : null),
    async act({id, actor, targets, notes}) {
      if (id !== 'cross' || !cross()) return;
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (!foe) return;
      await setGroupEffect('§Das Kreuz des Inquisitors', (e) => ({...e, value: num(e.value) - 1}));
      if (E.hasEffect(foe, '§Rauch und Flammen')) await banish(foe, notes);
      else notes.push(`${label(actor)}: ${L('one enchantment or immunity of', 'eine Verzauberung oder Immunität von')} ${label(foe)} ${L('is destroyed – the GM says which.', 'ist vernichtet – der HeXXenmeister sagt, welche.')}`);
      notes.push(`${name('Das Kreuz des Inquisitors')}: ${many(num(cross().value), L('use left', 'Anwendung übrig'), L('uses left', 'Anwendungen übrig'))}`);
    }
  });
  const skull = () => running('Der Schädel des Dämons');
  env('Der Schädel des Dämons', {note: () => L(`Der Schädel des Dämons: a hunter who knows what the skull means may aim at it – a box in the roll dialog, −1. Every such hit that does damage leaves a death marker. At ${jz() * 3} markers the devil dies at once and for good; if it falls with 5 or more its body crumbles and the skull remains; with fewer it is only driven off.`, `Der Schädel des Dämons: ein Jäger, der die Bedeutung des Schädels kennt, kann auf ihn zielen – ein Kästchen im Würfeldialog, −1. Jeder solche Treffer, der Schaden anrichtet, hinterlässt einen Todesmarker. Bei ${jz() * 3} Markern stirbt der Teufel sofort und endgültig; fällt er mit 5 oder mehr, zerfällt sein Körper, und der Schädel bleibt; mit weniger wird er nur vertrieben.`)});
  P('§Der Schädel des Dämons', {
    options: ({mode}) => (mode === 'attack' && skull() ? {id: 'skull', label: `${name('Der Schädel des Dämons')}: ${L('aimed at the skull', 'auf den Schädel gezielt')}`, cost: {}, max: 1, hint: '−1'} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.skull) ? -1 : 0),
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      if (side !== 'attacker' || !skull() || !picked(ctx, 'skull') || !result?.hit || lost(result) < 1 || (skull().by && targetActor?.uuid !== skull().by) || !first('skull')) return;
      await setGroupEffect('§Der Schädel des Dämons', (e) => ({...e, value: num(e.value) + 1}));
      const n = num(skull().value);
      notes.push(`${name('Der Schädel des Dämons')}: ${many(n, L('death marker', 'Todesmarker'), L('death markers', 'Todesmarker'))}${n >= jz() * 3 ? L(' – the devil dies at once, and for good.', ' – der Teufel stirbt sofort und endgültig.') : ''}`);
    },
    enemyFallen({actor, targetActor, notes}) {
      if (!leadHunter(actor) || !skull() || (skull().by && targetActor?.uuid !== skull().by)) return;
      const n = num(skull().value);
      notes.push(`${name('Der Schädel des Dämons')}: ${n >= jz() * 3 ? L('destroyed for good.', 'endgültig vernichtet.') : (n >= 5 ? L('the body crumbles to dust, the skull remains.', 'der Körper zerfällt zu Staub, der Schädel bleibt.') : L('only driven off – it will be back.', 'nur vertrieben – er kommt wieder.'))}`);
    }
  });
}
