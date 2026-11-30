/**
 * Aberglaube und Alchemie (second edition, a collection of articles): the professions Walfänger, Schankwirt and
 * Rosenkreuzer, the optional weapon specialisations and special weapons, the magic objects of folk belief, two
 * optional motivations, and the enemy powers, traits and environment effects of its two adventures.
 *
 * Powers and items are matched by their German names. Only mechanics are encoded here; the rule texts stay in the
 * book.
 *
 * Names the pack expects on a hunter's sheet:
 * - a weapon specialisation is an item "Waffenspezialisierung <Fertigkeit> (<Effekt>)", e.g.
 *   "Waffenspezialisierung Stangenwaffen (Abstand)". Skills: Dolche, Fechtwaffen, Schwerter, Schlagwaffen,
 *   Stangenwaffen, Pistolen, Armbrüste, Musketen (the book's "Säbel" are the second edition's Schwerter).
 * - special weapons and magic objects under the book's names: Parierdolch, Rabenschnabel, Entermesser, Mordaxt,
 *   Luzerner Hammer, Pallasch, Muskete mit gezogenem Lauf, Repetierarmbrust, Maitau, Totenhand, Krötenstein.
 * - the motivations as "Abergläubisch" and "Alchemistische Strömung (Praktiker)" (… Mystiker, Spagyriker,
 *   Iatrochemiker, Orioniker).
 *
 * Simplifications:
 * - Erfahrener Harpunier spends all esprit stars of the attack on the chosen influence.
 * - Einmalschuss rolls the blank dice again by itself (HeXXen dice and bonus Janus dice).
 * - Gesegnete Alchemie is an action right after an elixir, a Brandgeschoss, Blitzbombe, Frostbombe or Wurfgranate.
 * - Ungestört cancels the penalties the module knows of and the hunter's penalty levels, on every attack with the
 *   weapon.
 * - Wirtskopplung: damage the coupled creature deals itself does not count towards shaking it off.
 * - "When it is your turn again" (Tief in den Wanst) is the start of the round.
 */
import {DE} from '../const.mjs';
import {collect} from '../scripting.mjs';
import {environmentTools} from './environments.mjs';

const WEAPONS = {
  Dolche: ['Dolche', 'Dolche & Messer'], Fechtwaffen: ['Fechtwaffen'], Schwerter: ['Schwerter', 'Säbel'], Schlagwaffen: ['Schlagwaffen'],
  Stangenwaffen: ['Stangenwaffen', 'Lanzen'], Pistolen: ['Pistolen', 'Pistole'], 'Armbrüste': ['Armbrüste', 'Armbrust'], Musketen: ['Musketen', 'Muskete']
};
const SPECIALISATIONS = {
  Dolche: ['Giftverbesserung', 'Panzerdurchdringung', 'Finesse'], Fechtwaffen: ['Schnelligkeit', 'Panzerdurchdringung', 'Finesse'],
  Schwerter: ['Ambition', 'Hieb', 'Parade'], Schlagwaffen: ['Ambition', 'Hieb', 'Panzerdurchdringung'], Stangenwaffen: ['Abstand', 'Parade', 'Ungestört'],
  Pistolen: ['Schwachstelle', 'Bandenkraft', 'Ambition'], 'Armbrüste': ['Schwachstelle', 'Bandenkraft', 'Panzerdurchdringung'],
  Musketen: ['Panzerdurchdringung', 'Ungestört', 'Einmalschuss']
};
const specName = (weapon, effect) => `Waffenspezialisierung ${weapon} (${effect})`;
const MELEE = [...new Set([...DE.melee, 'Dolche & Messer'])].filter((s) => s !== 'Fausthieb');
const ATTACK_SKILLS = [...new Set([...DE.melee, ...DE.ranged, 'Bögen', 'Bogen'])];
const GUNS = ['Musketen', 'Muskete', 'Pistolen', 'Pistole'];
const PHYSICAL = ['KKR', 'ATH', 'GES'];
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const STREAMS = {Praktiker: 'Handwerken', Mystiker: 'Mystisches Wissen', Spagyriker: 'Erste Hilfe', Iatrochemiker: 'Akademisches Wissen', Orioniker: 'Heimlichkeit'};

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerAberglaubeAlchemie(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, levels, pain, groupEffect, setGroupEffect, jz, hunters, leadHunter,
    running, byUuid, loseAp, bloodPain, env} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const resName = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const base = (n) => String(n ?? '').replace(/\s*\(.*$/, '').trim();
  const traitText = (actor, trait) => String(A.npcProfile(actor).traits.find((tr) => base(tr.name) === trait)?.text ?? '');
  const hunterTargets = (targets) => (targets ?? []).filter((a) => A.isHunter(a));
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const rating = (actor, skillName) => num([...(actor?.items ?? [])].find((i) => i.name === skillName)?.system?.value);
  const chose = (ctx, id) => num(ctx?.dialog?.options?.[id]) > 0;
  const left = (actor, item) => api.countItem(actor, item);
  const gmCard = (actor, title, text) => ChatMessage.create({content: `<b>${title}:</b> ${text}`, speaker: ChatMessage.getSpeaker({actor}), whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
  /** dice rolled once per attack and kept when its result is worked out again */
  const dice = async (ctx, key, count) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = count > 0 ? (await api.hexxenPool(count)).successes : 0;
    return num(ctx.extra[key]);
  };
  const physical = ({mode, skill}) => ['attack', 'parry', 'dodge'].includes(mode) || PHYSICAL.includes(String(skill?.system?.attribute ?? '').toUpperCase());

  /* ------------------------------------------------------------------ */
  /*  Walfänger                                                           */
  /* ------------------------------------------------------------------ */

  P('Erfahrener Harpunier', {
    options: ({mode, skillName}) => (mode === 'attack' && WEAPONS.Stangenwaffen.includes(skillName) ? [
      {id: 'Harpunier:penaltyLevel', label: `${name('Erfahrener Harpunier')}: ${L('esprit stars become penalty levels', 'Espritsterne werden zu Malusstufen')}`, cost: {}, max: 1,
        hint: L('one level per star; with 2 or more the enemy cannot shed them at the next Ini 0', 'eine Stufe pro Stern; ab 2 kann der Gegner sie in der nächsten Ini 0 nicht abbauen')},
      {id: 'Harpunier:outerDamage', label: `${name('Erfahrener Harpunier')}: ${L('esprit stars become outer damage', 'Espritsterne werden zu äußerem Schaden')}`, cost: {}, max: 1}
    ] : null),
    postRoll({ctx, chosen}) {
      const type = num(chosen?.['Harpunier:penaltyLevel']) ? 'penaltyLevel' : (num(chosen?.['Harpunier:outerDamage']) ? 'outerDamage' : null);
      if (!type || ctx.kind !== 'attack' || num(ctx.esprit) < 1 || ctx.espritUsed) return;
      // the stars are spent: they no longer pair up into successes
      ctx.successes = Math.max(0, num(ctx.successes) - Math.floor(num(ctx.esprit) / 2));
      ctx.espritUsed = true;
      ctx.extra ??= {};
      ctx.extra.harpunier = {type, n: num(ctx.esprit)};
      ctx.notes.push(`${name('Erfahrener Harpunier')}: ${num(ctx.esprit)} ${L('esprit stars spent', 'Espritsterne verbraucht')}`);
    },
    preDamage({side, ctx, attack}) {
      const spent = ctx.extra?.harpunier;
      if (side !== 'attacker' || !spent) return;
      attack.effects.push({type: spent.type, value: spent.n, per: 1, successBased: false, text: 'Erfahrener Harpunier'});
    },
    async postDamage({side, ctx, result, targetActor, notes, first}) {
      const spent = ctx.extra?.harpunier;
      if (side !== 'attacker' || !spent || spent.n < 2 || !result.hit || !isNpc(targetActor) || !first('harpunier')) return;
      await E.addEffect(targetActor, '§Harpuniert', {lockInfluences: [spent.type]});
      notes.push(`${name('Erfahrener Harpunier')}: ${label(targetActor)} ${L('cannot shed', 'kann')} ${influence(spent.type)} ${L('at the next Ini 0.', 'in der nächsten Ini 0 nicht abbauen.')}`);
    }
  });

  P('Tief in den Wanst', {
    attackerReactions: ({actor, ctx, result, targetActor}) => (A.isHunter(actor) && ctx.kind === 'attack' && MELEE.includes(ctx.name) && result.hit && num(result.attackSuccesses) >= 5
      && isNpc(targetActor) && !result.target?.defeated && !E.hasEffect(actor, '§Steckende Waffe')
      ? {id: 'Tief in den Wanst', label: L('leave the weapon stuck in the enemy', 'die Waffe im Gegner stecken lassen'), cost: {},
        hint: L(`its base damage (${num(ctx.baseDamage)}) every time your turn comes, while you stay bound to it; you cannot use ${name(ctx.name)} meanwhile`, `ihr Grundschaden (${num(ctx.baseDamage)}) jedes Mal, wenn du an die Reihe kommst, solange du an ihn gebunden bleibst; ${name(ctx.name)} kannst du so lange nicht einsetzen`)} : null),
    async react({id, actor, ctx, targetActor, notes}) {
      if (id !== 'Tief in den Wanst' || !targetActor) return;
      await E.addEffect(actor, '§Steckende Waffe', {target: targetActor.uuid, value: num(ctx?.baseDamage), skill: ctx?.name ?? ''});
      notes.push(`${label(actor)}: ${L('the weapon stays in', 'die Waffe bleibt in')} ${label(targetActor)} ${L('– end it from the action panel when you are no longer bound to it.', '– beende es über die Aktionsleiste, sobald du nicht mehr an ihn gebunden bist.')}`);
    }
  });
  P('§Steckende Waffe', {
    async roundStart({actor, notes}) {
      const stuck = effectOf(actor, '§Steckende Waffe');
      const foe = await byUuid(stuck?.target);
      if (!foe || !alive(foe)) {
        await E.removeEffect(actor, '§Steckende Waffe');
        notes.push(`${name('Tief in den Wanst')}: ${label(actor)} ${L('has the weapon back.', 'hat die Waffe zurück.')}`);
        return;
      }
      await api.damage(foe, num(stuck.value), {type: 'normal', source: actor});
      notes.push(`${name('Tief in den Wanst')}: ${label(foe)} – ${num(stuck.value)} ${L('damage from the weapon of', 'Schaden durch die Waffe von')} ${label(actor)}`);
    },
    preDamage({side, ctx, actor, notes}) {
      if (side === 'attacker' && ctx.kind === 'attack' && effectOf(actor, '§Steckende Waffe')?.skill === ctx.name) {
        notes.push(`${name('Tief in den Wanst')}: ${L('this kind of weapon is still stuck in an enemy – undo, or pull it out first.', 'diese Waffenart steckt noch in einem Gegner – rückgängig machen oder sie erst herausziehen.')}`);
      }
    },
    actions: ({actor}) => (E.hasEffect(actor, '§Steckende Waffe') ? {id: 'pull', label: L('Tief in den Wanst: the weapon comes free', 'Tief in den Wanst: die Waffe kommt frei'), cost: {}, hint: L('when you are no longer bound to that enemy', 'sobald du nicht mehr an diesen Gegner gebunden bist')} : null),
    async act({id, actor, notes}) {
      if (id !== 'pull') return;
      await E.removeEffect(actor, '§Steckende Waffe');
      notes.push(`${label(actor)} ${L('has the weapon back.', 'hat die Waffe zurück.')}`);
    }
  });

  P('Gemeinsamer Schlag', {
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !WEAPONS.Stangenwaffen.includes(ctx.name) || num(result.target?.lepLost) < 10 || !game.combat?.started || !first('gemeinsam')) return;
      await E.addCombatEffect({name: '§Gemeinsamer Schlag', round: game.combat.round, by: actor.uuid});
      notes.push(`${name('Gemeinsamer Schlag')}: ${L('every hunter who attacks after this gets +2 on all attacks for the rest of the round.', 'jeder Jäger, der danach angreift, erhält für den Rest der Runde +2 auf alle Angriffe.')}`);
    }
  });
  P('§Gemeinsamer Schlag', {
    rollBonus: ({actor, mode}) => (mode === 'attack' && groupEffect('§Gemeinsamer Schlag') && groupEffect('§Gemeinsamer Schlag').by !== actor.uuid ? 2 : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Schankwirt                                                          */
  /* ------------------------------------------------------------------ */

  const foes = () => api.combatants().npcs.filter(alive).length;
  P('Kneipenschläger', {
    rollBonus: ({mode}) => (['attack', 'parry', 'dodge'].includes(mode) && game.combat?.started && foes() >= 10 ? 1 : 0),
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Kneipenschläger', 'combat') && foes() >= 3 ? ['coups', 'ideen'].map((key) => ({
      id: `brawl:${key}`, label: `${name('Kneipenschläger')}: ${Math.floor(foes() / 3)} ${resName(key)}`, cost: {},
      hint: L('once per fight, in your Ini phase: one per 3 enemies, for you or for the targeted hunter', 'einmal pro Kampf, in deiner Ini-Phase: eine pro 3 Gegner, für dich oder den markierten Jäger')})) : null),
    async act({id, actor, targets, notes}) {
      const key = String(id).replace('brawl:', '');
      if (!String(id).startsWith('brawl:') || !['coups', 'ideen'].includes(key) || api.isUsed(actor, 'Kneipenschläger', 'combat')) return;
      await api.once(actor, 'Kneipenschläger', 'combat');
      const who = hunterTargets(targets)[0] ?? actor;
      notes.push(`${label(who)}: +${await api.gainResource(who, key, Math.floor(foes() / 3))} ${resName(key)} (${foes()} ${L('enemies', 'Gegner')})`);
    }
  });

  P('Guter Rat', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Guter Rat')
      ? {id: 'advice', label: L('a piece of good advice for the targeted hunter', 'ein guter Rat für den markierten Jäger'), cost: {ap: 1}, needs: 'hunter', hint: L('once per round: an elixir die says which resource they gain', 'einmal pro Runde: ein Elixierwürfel bestimmt, welche Ressource er erhält')} : null),
    async act({id, actor, targets, notes}) {
      const who = hunterTargets(targets).find((h) => h.uuid !== actor.uuid);
      if (id !== 'advice' || !who) return;
      await api.once(actor, 'Guter Rat', 'round');
      const rolled = await api.elixirDice(1);
      const key = {1: 'ideen', 2: 'coups', 4: 'ambition', 5: 'segnungen'}[rolled];
      if (key) {
        notes.push(`${L('Elixir die', 'Elixierwürfel')} ${rolled} – ${label(who)}: +${await api.gainResource(who, key, 1)} ${resName(key)}`);
        return;
      }
      await E.addEffect(who, '§Guter Rat', {});
      notes.push(`${L('Elixir die', 'Elixierwürfel')} 3 – ${label(who)} ${L('picks an Idea, a Coup, an Ambition or a Blessing from the action panel.', 'wählt in der Aktionsleiste eine Idee, einen Coup, eine Ambition oder eine Segnung.')}`);
    }
  });
  P('§Guter Rat', {
    actions: ({actor}) => (E.hasEffect(actor, '§Guter Rat') ? ['ideen', 'coups', 'ambition', 'segnungen'].map((key) => ({id: `rat:${key}`, label: `${name('Guter Rat')}: 1 ${resName(key)}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const key = String(id).replace('rat:', '');
      if (!String(id).startsWith('rat:') || !E.hasEffect(actor, '§Guter Rat')) return;
      await E.removeEffect(actor, '§Guter Rat');
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 1)} ${resName(key)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Rosenkreuzer                                                        */
  /* ------------------------------------------------------------------ */

  P('Geheimlehren der Rosenkreuzer', {
    postRoll({ctx, roll}) {
      let heads = 0;
      for (const die of roll?.dice ?? []) {
        if (!['hg', 'hj', 'hm'].includes(die.constructor?.DENOMINATION)) continue;
        heads += (die.results ?? []).filter((r) => r.result >= 4).length;
      }
      ctx.extra ??= {};
      ctx.extra.janusHeads = heads;
    },
    async rolled({actor, ctx, notes}) {
      const heads = num(ctx.extra?.janusHeads);
      if (heads !== 2 && heads !== 4) return;
      await E.addEffect(actor, '§Geheimlehre', {value: E.effectValue(actor, '§Geheimlehre') + 1, keep: true});
      notes.push(`${name('Geheimlehren der Rosenkreuzer')}: ${heads} ${L('Janus heads – 1 Blessing or 1 Quintessence (action panel).', 'Janusköpfe – 1 Segnung oder 1 Quintessenz (Aktionsleiste).')}`);
    }
  });
  P('§Geheimlehre', {
    actions: ({actor}) => (E.effectValue(actor, '§Geheimlehre') > 0 ? ['segnungen', 'quintessenz'].map((key) => ({id: `lehre:${key}`, label: `${name('Geheimlehren der Rosenkreuzer')}: 1 ${resName(key)}`, cost: {}})) : null),
    async act({id, actor, notes}) {
      const key = String(id).replace('lehre:', '');
      const n = E.effectValue(actor, '§Geheimlehre');
      if (!String(id).startsWith('lehre:') || n < 1) return;
      if (n > 1) await E.addEffect(actor, '§Geheimlehre', {value: n - 1, keep: true});
      else await E.removeEffect(actor, '§Geheimlehre');
      notes.push(`${label(actor)}: +${await api.gainResource(actor, key, 1)} ${resName(key)}`);
    }
  });

  P('Unscheinbar, aber effektiv', {
    postRoll({ctx, skillName, useEsprit}) {
      const defence = ctx.kind === 'defense';
      if (num(ctx.esprit) < 1 || !(defence || (ctx.kind === 'attack' && skillName === 'Wurfwaffen'))) return;
      ctx.extra ??= {};
      ctx.extra.effektiv = num(ctx.esprit);
      if (!defence) return;
      // every star counts twice on a defence: once through Unscheinbar, once more here
      if (ctx.espritUsed) {
        ctx.successes = num(ctx.successes) + num(ctx.esprit);
        ctx.notes.push(`${name('Unscheinbar, aber effektiv')}: +${num(ctx.esprit)}`);
      } else {
        ctx.extra.espritBonus = num(ctx.extra.espritBonus) + num(ctx.esprit);
        useEsprit('Unscheinbar, aber effektiv');
      }
    },
    async rolled({actor, ctx, notes}) {
      const stars = num(ctx.extra?.effektiv);
      if (stars < 1 || !game.combat?.started) return;
      await E.addEffect(actor, '§Effektiv', {value: stars});
      notes.push(`${name('Unscheinbar, aber effektiv')}: ${label(actor)} ${L(`may strike down ${stars} mob${stars === 1 ? '' : 's'} of any level – target them and use the action panel.`, `darf ${stars} Bandengegner beliebiger Stufe besiegen – markiere sie und nutze die Aktionsleiste.`)}`);
    }
  });
  P('§Effektiv', {
    actions: ({actor}) => (E.effectValue(actor, '§Effektiv') > 0 ? {id: 'strike', label: `${name('Unscheinbar, aber effektiv')}: ${L('strike down the targeted mobs', 'die markierten Bandengegner besiegen')} (${E.effectValue(actor, '§Effektiv')})`, cost: {}, needs: 'mob'} : null),
    async act({id, actor, targets, notes}) {
      let n = E.effectValue(actor, '§Effektiv');
      if (id !== 'strike' || n < 1) return;
      const done = [];
      for (const mob of (targets ?? []).filter((m) => isMob(m) && alive(m))) {
        if (n < 1) break;
        if (await api.defeatMob(mob, {source: 'Unscheinbar, aber effektiv', attackerActor: actor})) {
          done.push(label(mob));
          n -= 1;
        }
      }
      if (n > 0) await E.addEffect(actor, '§Effektiv', {value: n});
      else await E.removeEffect(actor, '§Effektiv');
      if (done.length) notes.push(`${L('Struck down', 'Besiegt')}: ${done.join(', ')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Effektiv');
    }
  });

  // --- Gesegnete Alchemie: a blessing die on top of the last elixir or projectile
  P('Gesegnete Alchemie', {
    actions: ({actor}) => (E.hasEffect(actor, '§Alchemie gewürfelt')
      ? {id: 'bless', label: L('Gesegnete Alchemie: add the blessing die to that roll', 'Gesegnete Alchemie: den Segnungswürfel auf diesen Wurf addieren'), cost: {segnungen: 1},
        hint: L('raven or esprit star +1, double raven +2; a Blessing comes back if the die had shown its highest face', 'Rabe oder Espritstern +1, Doppelrabe +2; eine Segnung kehrt zurück, wenn der Würfel seine höchste Seite gezeigt hatte')} : null),
    async act({id, actor, notes}) {
      const marked = effectOf(actor, '§Alchemie gewürfelt');
      const last = api.gear.lastAlchemy?.get(actor.uuid);
      if (id !== 'bless' || !marked) return;
      await E.removeEffect(actor, '§Alchemie gewürfelt');
      if (!last) {
        await api.gainResource(actor, 'segnungen', 1);
        notes.push(L('That roll is too long ago – the Blessing is back.', 'Dieser Wurf liegt zu lange zurück – die Segnung ist wieder da.'));
        return;
      }
      api.gear.lastAlchemy.delete(actor.uuid);
      const [face] = (await new Roll('1d6').evaluate()).dice[0].results.map((r) => r.result);
      // the blessing die: one double raven, two ravens, two esprit stars, one blank
      const extra = face === 6 ? 2 : (face === 3 ? 0 : 1);
      notes.push(`${L('Blessing die', 'Segnungswürfel')}: +${extra}`);
      if (extra > 0) await last.apply(extra, notes);
      if (marked.top) notes.push(`${L('The die had shown its highest face', 'Der Würfel hatte seine höchste Seite gezeigt')}: +${await api.gainResource(actor, 'segnungen', 1)} ${resName('segnungen')}`);
    }
  });
  P('§Alchemie gewürfelt', {
    async ini0({actor}) {
      await E.removeEffect(actor, '§Alchemie gewürfelt');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Optional motivations                                                */
  /* ------------------------------------------------------------------ */

  P('Abergläubisch', {
    options: ({actor, focused}) => (focused && !E.hasEffect(actor, '§Glückspunkt') && !E.hasEffect(actor, '§Glück aufgebraucht')
      ? {id: 'Abergläubisch', label: L('Abergläubisch: forgo the +3 of the focus for a luck point', 'Abergläubisch: auf die +3 des Fokus verzichten und einen Glückspunkt notieren'), cost: {}, max: 1} : null),
    rollBonus: ({focused, chosen}) => (focused && num(chosen?.['Abergläubisch']) ? -3 : 0),
    async rolled({actor, ctx, notes}) {
      if (!chose(ctx, 'Abergläubisch') || !ctx.dialog?.focused) return;
      await E.addEffect(actor, '§Glückspunkt', {keep: true});
      notes.push(`${name('Abergläubisch')}: ${label(actor)} ${L('has a luck point.', 'hat einen Glückspunkt.')}`);
    },
    actions: ({actor}) => (E.hasEffect(actor, '§Glückspunkt')
      ? {id: 'luck', label: L('spend the luck point: roll any test again', 'den Glückspunkt opfern: eine beliebige Probe neu würfeln'), cost: {}}
      : (E.hasEffect(actor, '§Glück aufgebraucht') ? {id: 'rested', label: L('Abergläubisch: a downtime action has passed', 'Abergläubisch: eine Freizeitaktion ist vergangen'), cost: {}} : null)),
    async act({id, actor, notes}) {
      if (id === 'luck' && E.hasEffect(actor, '§Glückspunkt')) {
        await E.removeEffect(actor, '§Glückspunkt');
        await E.addEffect(actor, '§Glück aufgebraucht', {keep: true});
        notes.push(`${label(actor)} ${L('spends the luck point: roll the whole test again (undo its result first). No new luck point before the next downtime action.', 'opfert den Glückspunkt: die ganze Probe neu würfeln (ihr Ergebnis zuvor rückgängig machen). Kein neuer Glückspunkt vor der nächsten Freizeitaktion.')}`);
      } else if (id === 'rested') {
        await E.removeEffect(actor, '§Glück aufgebraucht');
        notes.push(`${label(actor)} ${L('can gather luck again.', 'kann wieder Glück sammeln.')}`);
      }
    }
  });

  for (const [stream, skill] of Object.entries(STREAMS)) {
    P(`Alchemistische Strömung (${stream})`, {rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === skill ? 2 : 0)});
  }

  /* ------------------------------------------------------------------ */
  /*  Weapon specialisations                                              */
  /* ------------------------------------------------------------------ */

  const hasSpec = (actor, skillName, effect) => Object.entries(WEAPONS).some(([weapon, skills]) => skills.includes(skillName) && api.hasPower(actor, specName(weapon, effect)));
  const specialised = (actor, weapon) => (SPECIALISATIONS[weapon] ?? []).some((effect) => api.hasPower(actor, specName(weapon, effect)));
  let weighing = false;
  const SPEC = {
    Abstand: (item, skills) => ({
      rolled({actor, ctx, notes}) {
        if (ctx.kind === 'defense' && !ctx.dodge && skills.includes(ctx.name) && num(ctx.successes) >= 5) notes.push(`${name(item)}: ${label(actor)} ${L('may break away from that enemy at once.', 'darf sich sofort von diesem Gegner trennen.')}`);
      }
    }),
    Ambition: (item, skills) => ({
      async rolled({actor, ctx, notes}) {
        if (ctx.kind !== 'attack' || !skills.includes(ctx.name) || num(ctx.successes) < 5) return;
        const gained = await api.gainResource(actor, 'ambition', 1);
        if (gained > 0) notes.push(`${name(item)}: +1 ${resName('ambition')} ${L('(does not add to a power with the same effect)', '(nicht zusätzlich zu einer Jägerkraft mit demselben Effekt)')}`);
      }
    }),
    Bandenkraft: (item, skills) => ({rollBonus: ({mode, skillName, target}) => (mode === 'attack' && skills.includes(skillName) && isMob(target) ? 1 : 0)}),
    Einmalschuss: (item, skills) => ({
      options: ({actor, mode, skillName}) => (mode === 'attack' && skills.includes(skillName) && !E.hasEffect(actor, '§Einmalschuss')
        ? {id: item, label: `${L('One shot', 'Einmalschuss')}: ${L('roll all blank dice again', 'alle leeren Würfel neu würfeln')}`, cost: {}, max: 1, hint: L('afterwards you cannot use this kind of weapon for the rest of the fight', 'danach kannst du diese Waffenart für den Rest des Kampfes nicht mehr einsetzen')} : null),
      postRoll({ctx, roll, chosen}) {
        if (!num(chosen?.[item]) || ctx.kind !== 'attack') return;
        let blanks = 0;
        let janusBlanks = 0;
        for (const die of roll?.dice ?? []) {
          const kind = die.constructor?.DENOMINATION;
          for (const r of die.results ?? []) {
            if (kind === 'hh' && r.result >= 2 && r.result <= 4) blanks += 1;
            else if ((kind === 'hg' || kind === 'hj') && r.result < 4) janusBlanks += 1;
          }
        }
        let successes = 0;
        let stars = 0;
        for (let i = 0; i < blanks; i++) {
          const face = 1 + Math.floor(Math.random() * 6);
          if (face >= 5) successes += 1;
          else if (face === 1) stars += 1;
        }
        for (let i = 0; i < janusBlanks; i++) if (Math.random() < 0.5) successes += 1;
        // new stars pair up with the ones already rolled
        if (!ctx.espritUsed) successes += Math.floor((num(ctx.esprit) + stars) / 2) - Math.floor(num(ctx.esprit) / 2);
        ctx.esprit = num(ctx.esprit) + stars;
        ctx.successes = num(ctx.successes) + successes;
        ctx.notes.push(`${L('One shot', 'Einmalschuss')}: ${blanks + janusBlanks} ${L('blank dice rolled again', 'leere Würfel neu gewürfelt')}, +${successes} ${L('successes', 'Erfolge')}${stars ? `, +${stars} ${L('esprit', 'Esprit')}` : ''}`);
      },
      async rolled({actor, ctx}) {
        if (chose(ctx, item) && game.combat?.started) await E.addEffect(actor, '§Einmalschuss', {skills});
      },
      preDamage({side, ctx, actor, notes}) {
        if (side === 'attacker' && ctx.kind === 'attack' && skills.includes(ctx.name) && !chose(ctx, item) && E.hasEffect(actor, '§Einmalschuss')) {
          notes.push(`${L('One shot', 'Einmalschuss')}: ${L('this kind of weapon is used up for this fight – undo.', 'diese Waffenart ist für diesen Kampf verbraucht – rückgängig machen.')}`);
        }
      }
    }),
    Finesse: (item, skills) => ({rollBonus: ({actor, mode, skillName}) => (mode === 'attack' && skills.includes(skillName) && rating(actor, 'Fingerfertigkeit') >= 3 ? 1 : 0)}),
    Hieb: (item, skills) => ({rollBonus: ({actor, mode, skillName}) => (mode === 'attack' && skills.includes(skillName) && rating(actor, 'Muskelspiel') >= 3 ? 1 : 0)}),
    Schwachstelle: (item, skills) => ({rollBonus: ({actor, mode, skillName}) => (mode === 'attack' && skills.includes(skillName) && rating(actor, 'Recherche') >= 3 ? 1 : 0)}),
    Parade: (item, skills) => ({rollBonus: ({actor, mode, skillName}) => (mode === 'parry' && skills.includes(skillName) && rating(actor, 'Ausweichen') >= 3 ? 1 : 0)}),
    // the poison die is changed through the hook below
    Giftverbesserung: () => ({}),
    Panzerdurchdringung: (item, skills) => ({
      preDamage({side, ctx, attack, target, notes}) {
        if (side !== 'attacker' || ctx.kind !== 'attack' || !skills.includes(ctx.name) || num(target.armor) < 3) return;
        attack.effects.push({type: 'armorPenetration', value: 1, successBased: false, text: item});
        notes.push(`${name(item)}: ${L('ignores 1 armour', 'ignoriert 1 Pw')}`);
      }
    }),
    Schnelligkeit: (item) => ({
      actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, item, 'combat') ? {id: 'fourth', label: `${L('Speed', 'Schnelligkeit')}: ${L('a fourth attack with the fencing weapon', 'ein vierter Angriff mit der Fechtwaffe')}`, cost: {}, hint: L('once per fight; the attack itself costs its AP as usual', 'einmal pro Kampf; der Angriff selbst kostet wie üblich seine Ap')} : null),
      async act({id, actor, notes}) {
        if (id !== 'fourth') return;
        await api.once(actor, item, 'combat');
        notes.push(`${label(actor)} ${L('may attack a fourth time with the fencing weapon this round.', 'darf in dieser Runde ein viertes Mal mit der Fechtwaffe angreifen.')}`);
      }
    }),
    Ungestört: (item, skills) => ({
      rollBonus(args) {
        if (weighing || args.mode !== 'attack' || !skills.includes(args.skillName)) return 0;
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
      }
    })
  };
  for (const [weapon, effects] of Object.entries(SPECIALISATIONS)) {
    for (const effect of effects) P(specName(weapon, effect), SPEC[effect](specName(weapon, effect), WEAPONS[weapon]));
  }
  // an improved poison: one drop more on the blood die, three at most; a blank stays a blank
  api.gear.dieHooks?.push(({kind, rolled, actor, ctx}) => (kind === 'poison' && actor && ctx && rolled >= 1 && rolled < 3 && hasSpec(actor, ctx.name, 'Giftverbesserung') ? rolled + 1 : rolled));

  /* ------------------------------------------------------------------ */
  /*  Special weapons                                                     */
  /* ------------------------------------------------------------------ */

  /** a special weapon is a box on attacks with its skill */
  const weaponBox = (item, skills, {hint, bonus = 0, damage = 0, when = () => true, extra = {}}) => P(item, {
    options: ({actor, mode, skillName}) => (mode === 'attack' && skills.includes(skillName) && when(actor) ? {id: item, label: item, cost: {}, max: 1, hint: hint()} : null),
    rollBonus: ({mode, chosen}) => (mode === 'attack' && num(chosen?.[item]) ? bonus : 0),
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !chose(ctx, item) || !damage) return;
      opts.bonusDamage = num(opts.bonusDamage) + damage;
      notes.push(`${name(item)}: ${damage > 0 ? '+' : '−'}${Math.abs(damage)} ${L('base damage', 'Grundschaden')}`);
    },
    ...extra
  });
  weaponBox('Rabenschnabel', WEAPONS.Schlagwaffen, {bonus: -2, damage: 2, hint: () => L('+2 base damage, −2 on the attack (needs Schlagwaffen 3 and Muskelspiel 2)', '+2 Grundschaden, −2 auf den Angriff (erfordert Schlagwaffen 3 und Muskelspiel 2)')});
  weaponBox('Entermesser', WEAPONS.Schwerter, {bonus: -2, hint: () => L('−2 on the attack; 5 or more successes still bring 1 Ambition (needs Schwerter 2 and Seefahrt 2)', '−2 auf den Angriff; 5 oder mehr Erfolge bringen dennoch 1 Ambition (erfordert Schwerter 2 und Seefahrt 2)'),
    extra: {
      async rolled({actor, ctx, notes}) {
        if (ctx.kind !== 'attack' || !chose(ctx, 'Entermesser') || num(ctx.successes) < 5) return;
        if ((await api.gainResource(actor, 'ambition', 1)) > 0) notes.push(`${name('Entermesser')}: +1 ${resName('ambition')}`);
      }
    }});
  weaponBox('Mordaxt', WEAPONS.Schlagwaffen, {damage: 1, when: (actor) => specialised(actor, 'Schlagwaffen'), hint: () => L('+1 base damage (needs the specialisation in Schlagwaffen and Muskelspiel 3)', '+1 Grundschaden (erfordert die Spezialisierung in Schlagwaffen und Muskelspiel 3)')});
  weaponBox('Luzerner Hammer', WEAPONS.Stangenwaffen, {damage: 1, when: (actor) => specialised(actor, 'Stangenwaffen'), hint: () => L('+1 base damage (needs the specialisation in Stangenwaffen and Muskelspiel 3)', '+1 Grundschaden (erfordert die Spezialisierung in Stangenwaffen und Muskelspiel 3)')});
  weaponBox('Pallasch', WEAPONS.Schwerter, {damage: 1, when: (actor) => E.hasEffect(actor, '§Beritten'), hint: () => L('+1 base damage while mounted (needs Schwerter 2 and Akrobatik 2)', '+1 Grundschaden, solange du beritten bist (erfordert Schwerter 2 und Akrobatik 2)')});

  // the two that may fail after a fight
  const fragile = (item, broken, {en, german}) => ({
    async rolled({actor, ctx}) {
      if (ctx.kind === 'attack' && chose(ctx, item) && game.combat?.started && !E.hasEffect(actor, `§${item} benutzt`)) await E.addEffect(actor, `§${item} benutzt`, {keep: true});
    },
    async combatEnd({actor, notes}) {
      if (!E.hasEffect(actor, `§${item} benutzt`)) return;
      await E.removeEffect(actor, `§${item} benutzt`);
      if (!(await api.janusBonus(1))) return;
      await E.addEffect(actor, broken, {keep: true});
      notes.push(`${name(item)}: ${label(actor)} – ${L(en, german)}`);
    },
    actions: ({actor, combat}) => (!fight(combat) && E.hasEffect(actor, broken) ? {id: `fix:${item}`, label: `${name(item)}: ${L('put right again (1 downtime action)', 'wieder instand gesetzt (1 Freizeitaktion)')}`, cost: {fza: 1}} : null),
    async act({id, actor, notes}) {
      if (id !== `fix:${item}`) return;
      await E.removeEffect(actor, broken);
      notes.push(`${label(actor)}: ${name(item)} ${L('works again.', 'ist wieder einsatzbereit.')}`);
    }
  });
  weaponBox('Muskete mit gezogenem Lauf', WEAPONS.Musketen, {bonus: 2, when: (actor) => !E.hasEffect(actor, '§Lauf verdreckt'),
    hint: () => L('+2 on the shot; after the fight a Janus die may foul the barrel (needs Musketen 2 and Handwerken 2)', '+2 auf den Schuss; nach dem Kampf kann ein Januswürfel den Lauf verdrecken (erfordert Musketen 2 und Handwerken 2)'),
    extra: fragile('Muskete mit gezogenem Lauf', '§Lauf verdreckt', {en: 'Janus symbol: the barrel is fouled; no use before it is cleaned (1 downtime action).', german: 'Janussymbol: der Lauf ist verdreckt; kein Einsatz, bevor er gereinigt wurde (1 Freizeitaktion).'})});
  weaponBox('Repetierarmbrust', WEAPONS['Armbrüste'], {damage: -2, when: (actor) => !E.hasEffect(actor, '§Repetierarmbrust beschädigt'),
    hint: () => L('−2 base damage; with 5 or more successes a second attack for 1 AP, once per fight (needs Armbrüste 3 and Handwerken 3)', '−2 Grundschaden; bei 5 oder mehr Erfolgen ein zweiter Angriff für 1 Ap, einmal pro Kampf (erfordert Armbrüste 3 und Handwerken 3)'),
    extra: (() => {
      const wear = fragile('Repetierarmbrust', '§Repetierarmbrust beschädigt', {en: 'Janus symbol: the loading mechanism is damaged; no use before it is repaired (1 downtime action).', german: 'Janussymbol: der Lademechanismus ist beschädigt; kein Einsatz, bevor er repariert wurde (1 Freizeitaktion).'});
      return {...wear,
        async rolled(args) {
          await wear.rolled(args);
          const {actor, ctx, notes} = args;
          if (ctx.kind !== 'attack' || !chose(ctx, 'Repetierarmbrust') || num(ctx.successes) < 5 || api.isUsed(actor, 'Repetierarmbrust', 'combat')) return;
          await api.once(actor, 'Repetierarmbrust', 'combat');
          notes.push(`${name('Repetierarmbrust')}: ${label(actor)} ${L('may attack with it a second time at once for 1 AP (only once per fight).', 'darf sofort für 1 Ap ein zweites Mal damit angreifen (nur einmal pro Kampf).')}`);
        }};
    })()});

  P('Parierdolch', {
    // the same as Degenmeisterschaft: with both, the penalty is only taken off once
    rollBonus: ({actor, mode, skillName, skill}) => (mode === 'parry' && skillName === 'Fechtwaffen' && !api.hasPower(actor, 'Degenmeisterschaft') ? Math.max(0, -num(skill?.parryMod)) : 0)
  });

  /* ------------------------------------------------------------------ */
  /*  Magic objects of folk belief                                        */
  /* ------------------------------------------------------------------ */

  P('Maitau', {
    actions: ({actor, combat}) => {
      const out = [];
      if (left(actor, 'Maitau') > 0) {
        if (!E.hasEffect(actor, '§Maitau wirkungslos')) out.push({id: 'self', label: L('apply', 'anwenden'), cost: fight(combat) ? {ap: 1} : {}, hint: `${L('heals a blood die of LP, no EH or MH box; on a blank it does nothing more for you today', 'heilt einen Blutwürfel Lep, ohne EH- oder MH-Kästchen; bei der leeren Seite wirkt er heute nicht mehr bei dir')} (${left(actor, 'Maitau')}×)`});
        out.push({id: 'give', label: L('apply to the targeted hunter', 'beim markierten Jäger anwenden'), cost: fight(combat) ? {ap: 2} : {}, needs: 'hunter'});
      }
      if (!fight(combat) && E.hasEffect(actor, '§Maitau wirkungslos')) out.push({id: 'newday', label: L('a new day: Maitau works again', 'ein neuer Tag: Maitau wirkt wieder'), cost: {}});
      return out.length ? out : null;
    },
    async act({id, actor, targets, notes}) {
      if (id === 'newday') {
        await E.removeEffect(actor, '§Maitau wirkungslos');
        notes.push(`${label(actor)}: ${L('Maitau works again.', 'Maitau wirkt wieder.')}`);
        return;
      }
      if (id !== 'self' && id !== 'give') return;
      const who = id === 'give' ? hunterTargets(targets).find((h) => h.uuid !== actor.uuid) : actor;
      if (!who) return;
      if (E.hasEffect(who, '§Maitau wirkungslos')) {
        notes.push(`${label(who)}: ${L('Maitau does nothing more today.', 'Maitau wirkt heute nicht mehr.')}`);
        return;
      }
      if (!(await api.consume(actor, 'Maitau'))) {
        notes.push(L('None left.', 'Keiner mehr vorhanden.'));
        return;
      }
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        await E.addEffect(who, '§Maitau wirkungslos', {keep: true});
        notes.push(`${label(who)}: ${L('blank – no healing, and Maitau does nothing more for them today.', 'leere Seite – keine Heilung, und Maitau wirkt heute nicht mehr bei ihm.')}`);
        return;
      }
      notes.push(`${label(who)}: +${await api.heal(who, rolled)} ${L('LP', 'Lep')}`);
    }
  });

  const fingers = (actor) => (E.hasEffect(actor, '§Totenhand') ? E.effectValue(actor, '§Totenhand') : 5);
  P('Totenhand', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Totenhand') > 0 && num(levels(actor).outerDamage) > 0 && !api.isUsed(actor, 'Totenhand')
      ? {id: 'finger', label: `${name('Totenhand')}: ${L('give up a finger', 'einen Finger opfern')} (${fingers(actor)})`, cost: {}, hint: L('with your reduction roll for outer damage: one success more, so one level less; one finger per roll', 'bei deiner Reduzierungsprobe für äußeren Schaden: ein Erfolg mehr, also eine Stufe weniger; ein Finger pro Probe')} : null),
    async act({id, actor, notes}) {
      const from = num(levels(actor).outerDamage);
      if (id !== 'finger' || from < 1 || left(actor, 'Totenhand') < 1) return;
      await api.once(actor, 'Totenhand', 'round');
      await A.setInfluence(actor, 'outerDamage', from - 1);
      const rest = fingers(actor) - 1;
      if (rest > 0) await E.addEffect(actor, '§Totenhand', {value: rest, keep: true});
      else {
        await E.removeEffect(actor, '§Totenhand');
        await api.consume(actor, 'Totenhand');
      }
      notes.push(`${label(actor)}: ${influence('outerDamage')} ${from} → ${from - 1}. ${rest > 0 ? L(`${rest} finger${rest === 1 ? '' : 's'} left on the hand.`, `Noch ${rest} Finger an der Hand.`) : L('The hand is used up.', 'Die Hand ist aufgebraucht.')}`);
    }
  });

  P('Krötenstein', {
    actions: ({actor, combat}) => (fight(combat) && left(actor, 'Krötenstein') > 0 && (api.boxes.has(actor, 'mh') || E.hasEffect(actor, '§Krötenstein bereit')) ? (E.hasEffect(actor, '§Krötenstein bereit')
      ? {id: 'toad-off', label: L('Krötenstein: keep it after all', 'Krötenstein: doch aufsparen'), cost: {}}
      : {id: 'toad-on', label: L('Krötenstein: ignore the damage from inner damage at the next Ini 0', 'Krötenstein: den Schaden aus innerem Schaden in der nächsten Ini 0 ignorieren'), cost: {}, hint: L('once, then the stone is spent; cross off 1 MH box', 'einmalig, danach ist der Stein verbraucht; streiche 1 MH-Kästchen aus')}) : null),
    async act({id, actor, notes}) {
      if (id === 'toad-on') {
        await E.addEffect(actor, '§Krötenstein bereit', {});
        notes.push(`${label(actor)} ${L('clasps the toad stone.', 'umfasst den Krötenstein.')}`);
      } else if (id === 'toad-off') {
        await E.removeEffect(actor, '§Krötenstein bereit');
        notes.push(`${label(actor)} ${L('keeps the toad stone for later.', 'spart den Krötenstein auf.')}`);
      }
    }
  });
  P('§Krötenstein bereit', {
    async ini0Damage({actor, dmg}) {
      const inner = api.rules.ini0Damage(0, num(dmg.levels?.innerDamage));
      if (inner < 1 || !api.boxes.has(actor, 'mh') || !(await api.consume(actor, 'Krötenstein'))) return;
      dmg.amount = Math.max(0, num(dmg.amount) - inner);
      await E.removeEffect(actor, '§Krötenstein bereit');
      dmg.notes.push(`${name('Krötenstein')}: −${inner} ${L('(damage from inner damage ignored; the stone is spent)', '(Schaden aus innerem Schaden ignoriert; der Stein ist verbraucht)')} ${await api.boxes.pay(actor, 'mh')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits                                                        */
  /* ------------------------------------------------------------------ */

  // --- Umgebungsraserei (cause: effect): grows with every time the cause occurs
  const frenzy = (actor) => {
    const text = traitText(actor, 'Umgebungsraserei');
    return {text, penalty: num(text.match(/(\d+)\s*Malusstufe/i)?.[1]), bonus: num(text.match(/\+\s*(\d+)\s+auf\s+alle\s+Angriffe/i)?.[1]) || 1, max: num(text.match(/max\.?\s*\+?\s*(\d+)/i)?.[1]) || 5,
      shots: /musket|pistol|schuss|shot/i.test(text)};
  };
  async function enrage(actor, notes) {
    const f = frenzy(actor);
    const now = E.effectValue(actor, '§Umgebungsraserei');
    const to = Math.min(f.max, now + f.bonus);
    if (f.penalty > 0) await api.addInfluence(actor, 'penaltyLevel', f.penalty);
    if (to > now) await E.addEffect(actor, '§Umgebungsraserei', {value: to});
    notes.push(`${name('Umgebungsraserei')}: ${label(actor)} – ${f.penalty > 0 ? `${influence('penaltyLevel')} +${f.penalty}, ` : ''}+${to} ${L('on all its attacks', 'auf alle seine Angriffe')}${to >= f.max ? L(' (the most it gets)', ' (das Maximum)') : ''}`);
  }
  P('Umgebungsraserei', {
    async combatStart({actor, item}) {
      if (isNpc(actor)) await gmCard(actor, 'Umgebungsraserei', String(item?.trait?.text ?? traitText(actor, 'Umgebungsraserei')));
    },
    uses: () => ({id: 'cause', label: L('the cause has occurred', 'die Ursache ist eingetreten'), cost: {}, max: 20, hint: L('shots at the creature itself are noticed without this button', 'Schüsse auf die Kreatur selbst werden auch ohne diesen Knopf bemerkt')}),
    async react({id, actor, notes}) {
      if (id === 'cause') await enrage(actor, notes);
    },
    async preDamage({side, ctx, actor, attackerActor, notes, first}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !A.isHunter(attackerActor) || !GUNS.includes(ctx.name) || !frenzy(actor).shots || !first('umgebungsraserei')) return;
      await enrage(actor, notes);
    }
  });
  P('§Umgebungsraserei', {
    async preDamage({side, ctx, actor, attack, notes}) {
      const n = E.effectValue(actor, '§Umgebungsraserei');
      if (side !== 'attacker' || ctx.kind !== 'attack' || n < 1) return;
      const more = isLeader(actor) ? await dice(ctx, 'umgebungsraserei', n) : n;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Umgebungsraserei')}: +${n}${isLeader(actor) ? ` ${L('dice', 'Würfel')}` : ''}, +${more} ${L('successes', 'Erfolge')}`);
    }
  });

  // --- Deckungsschutz: less damage while it stands free
  P('Deckungsschutz', {
    // with the bond tracker the creature's stand is known when the blow lands; the button is for a table without it
    preDamage({side, actor, ctx, opts, notes}) {
      if (side !== 'target' || !isNpc(actor) || ctx.kind !== 'attack' || !api.bonds) return;
      ctx.extra ??= {};
      // only a free stand is remembered: the blow itself binds, and the result may be worked out again
      if (ctx.extra.stoodFree === undefined && api.bonds.isFree(actor)) ctx.extra.stoodFree = true;
      if (!ctx.extra.stoodFree) return;
      const x = Math.abs(num(traitText(actor, 'Deckungsschutz').match(/[−–-]\s*(\d+)/)?.[1])) || level(actor);
      opts.bonusDamage = num(opts.bonusDamage) - x;
      notes.push(`${name('Deckungsschutz')}: −${x} ${L('damage – it stood free', 'Schaden – sie stand frei')}`);
    },
    reactions: ({actor, ctx, summary}) => {
      const x = Math.abs(num(traitText(actor, 'Deckungsschutz').match(/[−–-]\s*(\d+)/)?.[1])) || level(actor);
      return isNpc(actor) && num(summary.total) > 0 && !summary.opposed && ctx.extra?.stoodFree === undefined
        ? {id: 'Deckungsschutz', label: L(`it stood free: ${x} damage less`, `sie stand frei: ${x} Schaden weniger`), cost: {}, hint: L('against melee only once – after that it is bound', 'gegen Nahkampf nur einmal – danach ist sie gebunden')} : null;
    },
    async react({id, actor, reresolve}) {
      if (id !== 'Deckungsschutz') return;
      const x = Math.abs(num(traitText(actor, 'Deckungsschutz').match(/[−–-]\s*(\d+)/)?.[1])) || level(actor);
      await reresolve({mods: {bonusDamage: -x}, spent: ['Deckungsschutz'], note: `${name('Deckungsschutz')}: −${x} ${L('damage', 'Schaden')}`});
    }
  });

  // --- Fehlerfrei und fehlerhaft: any roll again for 1 Hex
  const again = {id: 'Fehlerfrei und fehlerhaft', cost: {hex: 1}};
  P('Fehlerfrei und fehlerhaft', {
    reactions: ({actor}) => (isNpc(actor) && hexOf(actor) > 0 ? {...again, label: L('the hunter\'s roll is repeated', 'die Probe des Jägers wird wiederholt')} : null),
    attackerReactions: ({actor}) => (isNpc(actor) && hexOf(actor) > 0 ? {...again, label: L('its own roll is repeated', 'die eigene Probe wird wiederholt')} : null),
    react({id, notes}) {
      if (id === 'Fehlerfrei und fehlerhaft') notes.push(`${name('Fehlerfrei und fehlerhaft')}: ${L('undo this result and roll again – the second result counts.', 'dieses Ergebnis rückgängig machen und neu würfeln – das zweite Ergebnis zählt.')}`);
    }
  });

  // --- Tintenkörper: ink markers weigh on every physical test
  const ink = () => num(groupEffect('§Tintenmarker')?.value);
  const setInk = (n) => E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Tintenmarker'), ...(n > 0 ? [{name: '§Tintenmarker', value: n}] : [])]);
  P('Tintenkörper', {
    async postDamage({side, result, attackerActor, notes, first}) {
      if (side !== 'target' || !A.isHunter(attackerActor) || num(result.attackSuccesses) < 5 || num(result.target?.lepLost) < 1 || ink() >= 5 || !game.combat?.started || !first('tinte')) return;
      await setInk(ink() + 1);
      notes.push(`${name('Tintenkörper')}: ${L('ink sprays everywhere', 'Tinte spritzt in alle Richtungen')} – ${L(ink() === 1 ? '1 ink marker' : `${ink()} ink markers`, `${ink()} Tintenmarker`)}${L(', that much off every physical test of the hunters (wipe one off from the action panel).', ', so viel Malus auf jede körperliche Probe der Jäger (über die Aktionsleiste abwischen).')}`);
    },
    // "Hex-Wachstum (+1 Hex pro Tintenmarker in Ini 0, mindestens 1)": the engine has given the first one
    async ini0({actor, notes}) {
      if (!alive(actor) || ink() < 2 || !/Tintenmarker/i.test(traitText(actor, 'Hex-Wachstum'))) return;
      notes.push(`${label(actor)} – ${name('Tintenkörper')}: +${ink() - 1} Hex (${await api.gainHex(actor, ink() - 1)})`);
    }
  });
  P('§Tintenmarker', {
    rollBonus: (args) => (physical(args) ? -ink() : 0),
    actions: ({combat}) => (fight(combat) && ink() > 0 ? {id: 'wipe', label: `${L('wipe the ink off', 'die Tinte abwischen')} (${ink()})`, cost: {ap: 2}, roll: 'Fingerfertigkeit', hint: L('a success takes one ink marker away', 'ein Erfolg entfernt einen Tintenmarker')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'wipe') return;
      if (num(successes) < 1 || ink() < 1) {
        notes.push(`${label(actor)} ${L('only smears the ink.', 'verschmiert die Tinte nur.')}`);
        return;
      }
      await setInk(ink() - 1);
      notes.push(`${label(actor)} ${L('wipes ink away', 'wischt Tinte fort')} – ${L(ink() === 1 ? '1 ink marker left.' : `${ink()} ink markers left.`, `${ink()} Tintenmarker übrig.`)}`);
    }
  });

  // --- Wirtskopplung: no body of its own; it goes when its host has lost enough life
  const hostNeed = (actor) => num(traitText(actor, 'Wirtskopplung').match(/(\d+)\s*Lep/i)?.[1]) || 3;
  const coupled = (actor) => isMob(actor) && A.npcProfile(actor).traits.some((tr) => base(tr.name) === 'Wirtskopplung');
  async function shake(host, lost, notes) {
    const state = effectOf(host, '§Wirt');
    if (!state || lost < 1) return;
    let pool = num(state.lost) + lost;
    const still = [];
    for (const uuid of state.mobs ?? []) {
      const mob = await byUuid(uuid);
      if (!mob || !alive(mob)) continue;
      if (pool >= hostNeed(mob)) {
        pool -= hostNeed(mob);
        await api.defeatMob(mob, {source: 'Wirtskopplung'});
        notes.push(`${name('Wirtskopplung')}: ${label(mob)} ${L('is destroyed with the life its host lost.', 'vergeht mit dem Leben, das sein Wirt verlor.')}`);
      } else still.push(uuid);
    }
    if (still.length) await E.addEffect(host, '§Wirt', {mobs: still, lost: pool});
    else await E.removeEffect(host, '§Wirt');
  }
  P('Wirtskopplung', {
    async combatStart({actor, item, combat}) {
      if (!coupled(actor) || combat?.getFlag('hexxen-automation', 'hostCard')) return;
      await combat?.setFlag('hexxen-automation', 'hostCard', true);
      await gmCard(actor, 'Wirtskopplung', String(item?.trait?.text ?? traitText(actor, 'Wirtskopplung')));
    },
    uses: () => [
      {id: 'couple', label: L('the targeted creatures bind to the targeted hunter', 'die markierten Kreaturen binden sich an den markierten Jäger'), cost: {}, max: 99, hint: L('target one hunter and the creatures; the bond cannot be broken', 'markiere einen Jäger und die Kreaturen; die Bindung lässt sich nicht lösen')},
      {id: 'burn', label: L('the targeted creatures burn in: a blood die of pain damage each', 'die markierten Kreaturen brennen sich ein: je ein Blutwürfel Schmerzschaden'), cost: {}, max: 99, hint: L('always hits its host, no defence', 'trifft den Wirt immer, keine Abwehr')}
    ],
    async react({id, targets, notes}) {
      const mobs = (targets ?? []).filter((m) => coupled(m) && alive(m));
      if (id === 'couple') {
        const host = hunterTargets(targets)[0];
        if (!host || !mobs.length) {
          notes.push(L('Target one hunter and the creatures that bind to them.', 'Markiere einen Jäger und die Kreaturen, die sich an ihn binden.'));
          return;
        }
        for (const mob of mobs) await E.addEffect(mob, '§Gekoppelt', {host: host.uuid});
        const state = effectOf(host, '§Wirt');
        await E.addEffect(host, '§Wirt', {mobs: [...new Set([...(state?.mobs ?? []), ...mobs.map((m) => m.uuid)])], lost: num(state?.lost)});
        notes.push(`${name('Wirtskopplung')}: ${mobs.map(label).join(', ')} → ${label(host)}. ${L('Each goes when the host has lost enough LP or buffer LP.', 'Jede vergeht, sobald der Wirt genug Lep oder Puffer-Lep verloren hat.')}`);
      } else if (id === 'burn') {
        for (const mob of mobs) {
          const host = await byUuid(effectOf(mob, '§Gekoppelt')?.host);
          if (!host) {
            notes.push(`${label(mob)}: ${L('not bound to a hunter yet.', 'noch an keinen Jäger gebunden.')}`);
            continue;
          }
          notes.push(`${label(mob)} → ${label(host)}: ${pain(await bloodPain(host))}`);
        }
        if (!mobs.length) notes.push(L('Target the creatures that burn in.', 'Markiere die Kreaturen, die sich einbrennen.'));
      }
    },
    preDamage({side, attack, notes}) {
      if (side !== 'target') return;
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Wirtskopplung')}: ${L('it has no body to strike – hurt what it sits on.', 'sie hat keinen Körper, den man treffen könnte – verletze, worauf sie sitzt.')}`);
    }
  });
  P('§Wirt', {
    async postDamage({side, actor, result, notes, first}) {
      if (side === 'target' && first('wirt')) await shake(actor, num(result.target?.lepLost) + num(result.target?.bufferLost), notes);
    },
    async ini0Damage({actor, dmg}) {
      await shake(actor, num(dmg.amount), dmg.notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy powers: GM cards                                              */
  /* ------------------------------------------------------------------ */

  // --- Spiegelbild: most blows strike an image
  P('Spiegelbild', {
    uses: ({actor}) => (E.effectValue(actor, '§Spiegelbilder') > 0
      ? {id: 'none', label: L(`only when no image is left (${E.effectValue(actor, '§Spiegelbilder')} stand)`, `erst wieder, wenn kein Spiegelbild mehr steht (${E.effectValue(actor, '§Spiegelbilder')} vorhanden)`), cost: {}, max: 1}
      : Array.from({length: jz()}, (_, i) => ({id: `mirror${i + 1}`, label: L(`${i + 1} mirror image${i ? 's' : ''}`, `${i + 1} Spiegelbild${i ? 'er' : ''}`), cost: {hex: i + 1}, max: 1}))),
    async react({id, actor, notes}) {
      const n = num(String(id).replace('mirror', ''));
      if (!String(id).startsWith('mirror') || n < 1) return;
      if (E.effectValue(actor, '§Spiegelbilder') > 0) {
        await api.gainHex(actor, n);
        notes.push(L('Only when no image is left.', 'Erst wieder, wenn kein Spiegelbild mehr steht.'));
        return;
      }
      await E.addEffect(actor, '§Spiegelbilder', {value: n});
      notes.push(`${label(actor)}: ${n} ${L('mirror images. A hunter\'s attack finds the original only on a raven of the HeXXen die; an image bursts when the attack had 5 or more successes.', 'Spiegelbilder. Der Angriff eines Jägers trifft das Original nur bei einem Raben auf dem HeXXenwürfel; ein Spiegelbild zerplatzt, wenn der Angriff 5 oder mehr Erfolge hatte.')}`);
    }
  });
  P('§Spiegelbilder', {
    async preDamage({side, ctx, actor, attack, attackerActor, notes, first}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !A.isHunter(attackerActor)) return;
      ctx.extra ??= {};
      if (ctx.extra.mirror === undefined) {
        if (E.effectValue(actor, '§Spiegelbilder') < 1) return;
        ctx.extra.mirror = (await api.hexxenDie()) === 'raven' ? 'original' : 'image';
      }
      if (ctx.extra.mirror === 'original') {
        notes.push(`${name('Spiegelbild')}: ${L('raven – the original is hit.', 'Rabe – das Original wird getroffen.')}`);
        return;
      }
      const bursts = num(attack.successes) >= 5;
      attack.successes = 0;
      attack.effects = [];
      if (bursts && first('spiegelbild')) {
        const rest = Math.max(0, E.effectValue(actor, '§Spiegelbilder') - 1);
        if (rest > 0) await E.addEffect(actor, '§Spiegelbilder', {value: rest});
        else await E.removeEffect(actor, '§Spiegelbilder');
      }
      notes.push(`${name('Spiegelbild')}: ${L('a mirror image is hit', 'ein Spiegelbild wird getroffen')}${bursts ? L(' and bursts', ' und zerplatzt') : L(' – it only bursts at 5 or more successes', ' – es zerplatzt erst ab 5 Erfolgen')} (${E.effectValue(actor, '§Spiegelbilder')} ${L('left', 'übrig')}).`);
    }
  });

  const pool = (actor, text) => num(String(text ?? '').match(/Probe\s+auf\s+(\d+)/i)?.[1]) || (num(actor.system?.attributes?.knowledge?.value) + level(actor));
  P('Heilmagie', {
    uses: ({actor, text}) => ({id: 'heal', label: L(`heal the targeted creatures (${pool(actor, text)} dice)`, `die markierten Kreaturen heilen (${pool(actor, text)} Würfel)`), cost: {hex: 1}, max: 9, hint: L('3 LP per success, shared out in turn; without targets it heals itself', '3 Lep pro Erfolg, reihum verteilt; ohne Ziele heilt sie sich selbst')}),
    async react({id, actor, targets, text, notes}) {
      if (id !== 'heal') return;
      const list = (targets ?? []).filter((n) => isNpc(n) && alive(n));
      if (!list.length) list.push(actor);
      const successes = (await api.hexxenPool(pool(actor, text))).successes;
      const share = new Map(list.map((n) => [n.uuid, 0]));
      for (let i = 0; i < successes; i++) share.set(list[i % list.length].uuid, share.get(list[i % list.length].uuid) + 3);
      const lines = [];
      for (const npc of list) if (share.get(npc.uuid) > 0) lines.push(`${label(npc)} +${await api.heal(npc, share.get(npc.uuid))}`);
      notes.push(`${name('Heilmagie')}: ${successes} ${L('successes', 'Erfolge')}${lines.length ? ` – ${lines.join(', ')} ${L('LP', 'Lep')}` : ''}`);
    }
  });
  P('Verwirrung', {
    uses: () => ({id: 'confuse', label: L('move a hunter somewhere else', 'einen Jäger umpositionieren'), cost: {hex: 1}, max: 9}),
    react({id, notes}) {
      if (id === 'confuse') notes.push(`${name('Verwirrung')}: ${L('move one hunter\'s token; bonds may break and new ones form.', 'setze das Plättchen eines Jägers um; Bindungen können sich dabei lösen und neu entstehen.')}`);
    }
  });
  P('Versetzung', {
    uses: () => ({id: 'shift', label: L('slip out of every bond', 'sich aus allen Bindungen lösen'), cost: {hex: 3}, max: 9}),
    async react({id, actor, notes}) {
      if (id !== 'shift') return;
      await api.bonds?.free(actor);
      notes.push(`${label(actor)} ${L('is bound to nobody any more and stands free.', 'ist an niemanden mehr gebunden und steht frei.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects of the two adventures                           */
  /* ------------------------------------------------------------------ */

  // --- Lebende Statuen
  P('§Lebende Statuen', {
    async ini0({actor, notes}) {
      const effect = running('Lebende Statuen');
      if (!leadHunter(actor) || !effect || num(effect.value) < 1) return;
      const wake = Math.min(num(effect.value), await api.bloodDice(1));
      if (wake > 0) await setGroupEffect('§Lebende Statuen', (e) => ({...e, value: num(e.value) - wake}));
      notes.push(`${name('Lebende Statuen')}: ${wake > 0 ? L(`${wake === 1 ? '1 wakes – place it, it acts' : `${wake} wake – place them, they act`} from the next round. ${num(effect.value) - wake} still stand still.`, `${wake} erwachen – stelle sie auf, sie handeln ab der nächsten Runde. ${num(effect.value) - wake} stehen noch still.`) : L('none stirs this time.', 'diesmal regt sich keine.')}`);
    },
    actions: ({combat}) => (fight(combat) && num(running('Lebende Statuen')?.value) > 0
      ? {id: 'smash', label: `${L('smash a statue that has not woken', 'eine noch reglose Statue zerschlagen')} (${num(running('Lebende Statuen').value)})`, cost: {ap: 2}, roll: [...ATTACK_SKILLS, 'Handwerken', 'Muskelspiel'], hint: L('any attack roll, Handwerken or Muskelspiel: one success is enough', 'eine beliebige Angriffsprobe, Handwerken oder Muskelspiel: ein Erfolg genügt')} : null),
    async act({id, actor, successes, notes}) {
      const effect = running('Lebende Statuen');
      if (id !== 'smash' || !effect || num(effect.value) < 1) return;
      if (num(successes) < 1) {
        notes.push(`${label(actor)} ${L('does not get through the stone.', 'kommt nicht durch den Stein.')}`);
        return;
      }
      await setGroupEffect('§Lebende Statuen', (e) => ({...e, value: num(e.value) - 1}));
      notes.push(`${label(actor)} ${L('smashes a statue', 'zerschlägt eine Statue')} – ${num(effect.value) - 1} ${L('still stand still.', 'stehen noch still.')}`);
    }
  });

  // --- Pingen
  const pit = (actor, id, mod) => ({id, label: mod === -1 ? L('Pits: by day', 'Pingen: bei Tag') : L('Pits: by night', 'Pingen: bei Nacht'), cost: {}, roll: 'Akrobatik', mod,
    hint: L('before you move to bind an enemy or roll a dodge; the penalty is built in, a failure costs a blood die of pain damage', 'bevor du dich an einen Gegner bindest oder ausweichst; der Malus ist eingerechnet, ein Misslingen kostet einen Blutwürfel Schmerzschaden')});
  P('§Pingen', {
    actions: ({actor, combat}) => (fight(combat) ? [pit(actor, 'pit-day', -1), pit(actor, 'pit-night', -3)] : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'pit-day' && id !== 'pit-night') return;
      if (num(successes) >= 1) notes.push(`${name('Pingen')}: ${label(actor)} ${L('finds firm ground.', 'findet festen Boden.')}`);
      else notes.push(`${name('Pingen')}: ${label(actor)} ${L('steps into a pit', 'tritt in eine Pinge')} – ${pain(await bloodPain(actor))}`);
    }
  });

  const remind = (envName, text) => P(`§${envName}`, {
    ini0({actor, notes}) {
      if (leadHunter(actor)) notes.push(`${name(envName)}: ${text()}`);
    }
  });
  remind('Lotte kämpft mit', () => L('take one mob out of the fight – Lotte has crept up on it.', 'nimm einen Bandengegner aus dem Spiel – Lotte hat sich an ihn herangepirscht.'));
  remind('Rosa kämpft mit', () => L('one of three: roots hinder Janek (3 penalty levels or an elixir die of them); a hunter below 0 LP gains 6 LP (or twice an elixir die); or two tokens are moved as by Verwirrung. The players pick the method where there is a choice.', 'eines von dreien: Wurzelranken behindern Janek (3 Malusstufen oder ein Elixierwürfel davon); ein Jäger unter 0 Lep erhält 6 Lep (oder zweimal einen Elixierwürfel); oder zwei Plättchen werden wie bei Verwirrung umgesetzt. Wo es eine Wahl gibt, entscheiden die Spieler über die Methode.'));

  env('Lebende Statuen', {value: () => jz() * 2,
    note: (value) => L(`Lebende Statuen: ${value} statues stand in the room. At every Ini 0 a blood die of them wake. The hunters can smash one that has not woken yet (action panel, 2 AP).`, `Lebende Statuen: ${value} Statuen stehen im Raum. In jeder Ini 0 erwacht ein Blutwürfel von ihnen. Die Jäger können eine noch reglose zerschlagen (Aktionsleiste, 2 Ap).`)});
  env('Pingen', {note: () => L('Pingen: whoever moves to bind an enemy or rolls a dodge first rolls Akrobatik (−1 by day, −3 by night; action panel) or takes a blood die of pain damage. For a mob roll a HeXXen die: on a raven it steps into a pit.', 'Pingen: wer sich an einen Gegner bindet oder ausweicht, würfelt zuvor Akrobatik (−1 bei Tag, −3 bei Nacht; Aktionsleiste) oder erleidet einen Blutwürfel Schmerzschaden. Für einen Bandengegner rollt ein HeXXenwürfel: bei einem Raben tritt er in eine Pinge.')});
  env('Lotte kämpft mit', {note: () => L('Lotte kämpft mit: at every Ini 0 you take one mob out of the fight. She needs no token.', 'Lotte kämpft mit: in jeder Ini 0 nimmst du einen Bandengegner aus dem Spiel. Sie braucht kein Plättchen.')});
  env('Rosa kämpft mit', {note: () => L('Rosa kämpft mit: at every Ini 0 she works one of three effects; the card reminds you. She needs no token.', 'Rosa kämpft mit: in jeder Ini 0 löst sie einen von drei Effekten aus; die Karte erinnert dich daran. Sie braucht kein Plättchen.')});
}
