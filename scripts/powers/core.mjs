/**
 * Hunter powers of the core rules (Buch der Regeln, second edition), first batch.
 *
 * Powers are matched by the German name of the item, exactly as it is stored in the compendia. Only mechanics are
 * encoded here; the rule texts stay in the books and in the compendium items.
 *
 * Handler overview (see scripting.mjs and dialog.mjs):
 *   rollBonus   automatic bonus dice in the roll dialog
 *   options     things to tick in the roll dialog before rolling (with their cost)
 *   postRoll    look at the finished roll on the rolling client (esprit stars, "5 or more successes")
 *   preAttack   once per attack on the GM's client
 *   preDamage / postDamage   per target on the GM's client
 *   combatStart / roundStart / ini0 / ini0Damage
 *   reactions + react   buttons on the result card for the hunter who was hit
 */
import {DE} from '../const.mjs';
import {successesOf} from '../dice.mjs';

const MELEE = ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const CROSSBOW = ['Armbrüste', 'Armbrust'];
const MUSKET = ['Musketen', 'Muskete'];
const PISTOL = ['Pistolen', 'Pistole'];
const FIREARMS = [...MUSKET, ...PISTOL, ...CROSSBOW];

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const lep = (actor) => num(actor?.system?.health?.value);
const wounded = (actor) => lep(actor) < 0;
const chosen = (ctx, id) => num(ctx?.dialog?.options?.[id]);
const isDefense = (mode) => mode === 'parry' || mode === 'dodge';
const threshold = (ctx) => num(ctx?.extra?.threshold) || 5;

export function registerCorePowers(api) {
  const P = api.registerPower;
  const name = (n) => api.displayName(n);
  const isMob = (actor) => actor?.type === 'npcMob';
  const isNpc = (actor) => actor?.type === 'npcMob' || actor?.type === 'npcLeader';
  const mobLevel = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? actor?.system?.mobLevel ?? 1));
  const vulnerable = (actor, re) => isNpc(actor) && api.actor.npcProfile(actor).traits.some((tr) => /^(anfällig|vulnerable)/i.test(tr.name) && re.test(`${tr.name} ${tr.text}`));
  const influence = (actor, type) => num(api.actor.influenceLevels(actor)[type]);

  /** An option that simply has to be ticked: {when(args), cost, max, hint} */
  const option = (id, {when, cost = {}, max = 1, hint = ''}) => (args) => (when(args) ? {id, label: id, cost, max, hint} : null);
  const attackWith = (list) => ({mode, skillName}) => mode === 'attack' && list.includes(skillName);
  const meleeAttack = attackWith(MELEE);

  /* ------------------------------------------------------------------ */
  /*  Esprit powers                                                      */
  /* ------------------------------------------------------------------ */

  P('Duellant', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind !== 'attack' || !['Fechtwaffen', 'Schwerter'].includes(skillName)) return;
      useEsprit('Duellant');
      if (ctx.successes >= threshold(ctx)) ctx.extra.duellant = true;
    },
    preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !ctx.extra?.duellant) return;
      attack.effects.push({type: 'outerDamage', value: 1, per: 1, successBased: false, text: 'Duellant'});
      notes.push(`${name('Duellant')}: ${L('1 level of outer damage', '1 äußere Schadensstufe')}`);
    }
  });

  P('Mächtiger Hieb', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind !== 'attack' || !['Schlagwaffen', 'Stangenwaffen'].includes(skillName)) return;
      useEsprit('Mächtiger Hieb');
      if (ctx.successes >= threshold(ctx)) ctx.extra.hieb = skillName === 'Schlagwaffen' ? 'blood' : 'elixir';
    },
    async preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !ctx.extra?.hieb) return;
      const rolled = ctx.extra.hieb === 'blood' ? await api.bloodDice(1) : await api.elixirDice(1);
      opts.bonusDamage += rolled;
      notes.push(`${name('Mächtiger Hieb')}: +${rolled} ${L('damage', 'Schaden')}`);
    }
  });

  P('Meuchelmord', {
    postRoll({ctx, dialog, useEsprit}) {
      if (ctx.kind !== 'attack' || !dialog?.insidious) return;
      useEsprit('Meuchelmord');
      if (ctx.successes >= threshold(ctx)) ctx.extra.meuchelmord = true;
    },
    async preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || !ctx.extra?.meuchelmord) return;
      const rolled = await api.bloodDice(1);
      opts.bonusDamage += rolled;
      notes.push(`${name('Meuchelmord')}: +${rolled} ${L('damage', 'Schaden')}`);
    }
  });

  P('Scharfschütze', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind !== 'attack' || ![...MUSKET, ...PISTOL].includes(skillName)) return;
      useEsprit('Scharfschütze');
      if (ctx.successes >= threshold(ctx)) ctx.extra.scharfschuetze = true;
    },
    async preAttack({ctx, actor, notes}) {
      if (!ctx.extra?.scharfschuetze || !(await api.once(actor, 'Scharfschütze', 'round'))) return;
      if (await api.gainResource(actor, 'ambition', 1)) ctx.notes.push(`${name('Scharfschütze')}: +1 Ambition`);
    }
  });

  P('Unscheinbar', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'defense' || (ctx.kind === 'attack' && skillName === 'Wurfwaffen')) useEsprit('Unscheinbar');
    }
  });

  P('Meister der Dolche', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'attack' && skillName === 'Dolche') useEsprit('Meister der Dolche');
    }
  });

  P('Der Wissenschaft verschrieben', {
    postRoll({ctx, skillName, useEsprit, actor}) {
      if (ctx.kind !== 'skill' || skillName !== 'Akademisches Wissen') return;
      useEsprit('Der Wissenschaft verschrieben');
      if (ctx.successes >= 5) api.gainResource(actor, 'quintessenz', 1);
    }
  });

  P('Gefahreninstinkt', {
    postRoll({ctx, skillName, useEsprit, actor}) {
      if (ctx.kind !== 'skill' || skillName !== 'Aufmerksamkeit') return;
      useEsprit('Gefahreninstinkt');
      if (ctx.successes >= 5) api.gainResource(actor, 'ambition', 1);
    }
  });

  P('Hart wie Stahl', {
    options: option('Hart wie Stahl', {when: ({mode}) => isDefense(mode), hint: L('esprit stars become buffer LP instead of successes', 'Espritsterne werden Puffer-Lep statt Erfolge')}),
    postRoll({ctx, roll, esprit, actor}) {
      if (ctx.kind !== 'defense' || !chosen(ctx, 'Hart wie Stahl') || esprit < 1 || ctx.espritUsed) return;
      ctx.espritUsed = true;
      ctx.successes = successesOf(roll, 0);
      api.addBuffer(actor, esprit);
      ctx.notes.push(`${name('Hart wie Stahl')}: +${esprit} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  P('In die Klinge laufen lassen', {
    options: option('In die Klinge laufen lassen', {when: ({mode, skillName}) => mode === 'parry' && skillName === 'Fechtwaffen', hint: L('esprit stars deal 2 pain damage each instead of counting as successes', 'Espritsterne verursachen je 2 Schmerzschaden statt Erfolge')}),
    postRoll({ctx, roll, esprit, skillName}) {
      if (ctx.kind !== 'defense' || skillName !== 'Fechtwaffen') return;
      ctx.extra.klinge = {esprit: 0, dice: 0};
      if (chosen(ctx, 'In die Klinge laufen lassen') && esprit > 0 && !ctx.espritUsed) {
        ctx.espritUsed = true;
        ctx.successes = successesOf(roll, 0);
        ctx.extra.klinge.esprit = esprit;
      }
      if (ctx.successes >= 5) ctx.extra.klinge.dice = 1;
    },
    async postDamage({side, opts, attackerActor, notes, first}) {
      const k = opts.defenseCtx?.extra?.klinge;
      if (side !== 'target' || !k || !attackerActor || !first('In die Klinge laufen lassen')) return;
      const amount = k.esprit * 2 + (k.dice ? await api.bloodDice(k.dice) : 0);
      if (amount < 1) return;
      await api.damage(attackerActor, amount, {type: 'pain'});
      await api.note(`<div class="hxa-line">${name('In die Klinge laufen lassen')}: ${amount} ${L('pain damage to the attacker', 'Schmerzschaden beim Angreifer')}</div>`);
    }
  });

  P('Teufelsaustreibung', {
    options: option('Teufelsaustreibung', {when: ({mode}) => mode === 'attack', hint: L('once per round: esprit stars become Blessings instead of successes', 'einmal pro Runde: Espritsterne werden Segnungen statt Erfolge')}),
    postRoll({ctx, roll, esprit}) {
      if (ctx.kind !== 'attack' || !chosen(ctx, 'Teufelsaustreibung') || esprit < 1 || ctx.espritUsed) return;
      ctx.espritUsed = true;
      ctx.successes = successesOf(roll, 0);
      ctx.extra.blessings = esprit;
    },
    async preAttack({ctx, actor, notes}) {
      if (!ctx.extra?.blessings || !(await api.once(actor, 'Teufelsaustreibung', 'round'))) return;
      const gained = await api.gainResource(actor, 'segnungen', ctx.extra.blessings);
      ctx.notes.push(`${name('Teufelsaustreibung')}: +${gained} ${L('Blessings', 'Segnungen')}`);
    }
  });

  P('Panzermeister', {
    async ini0({actor, notes}) {
      const pw = num(actor.protectionTotal ?? actor.system.temp?.pw);
      if (pw < 2) return;
      const roll = await new Roll(`${pw * 2}d6`).evaluate();
      const stars = roll.dice[0].results.filter((r) => r.result === 1).length;
      if (stars > 0) await api.gainResource(actor, 'coups', stars, {overMax: true});
      notes.push(`${api.actor.actorLabel(actor)} – ${name('Panzermeister')}: ${pw * 2} ${L('dice', 'Würfel')}, +${stars} Coups`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  General hunter powers                                              */
  /* ------------------------------------------------------------------ */

  P('Gardehandwerk', {
    async postDamage({side, result, targetActor, notes, first}) {
      if (side !== 'target' || result.hit || result.attackSuccesses < 1 || result.defenseSuccesses < 1 || !first('Gardehandwerk')) return;
      if (await api.gainResource(targetActor, 'ambition', 1)) await api.note(`<div class="hxa-line">${name('Gardehandwerk')}: ${api.actor.actorLabel(targetActor)} +1 Ambition</div>`);
    }
  });

  P('Heiliger Eifer', {
    preDamage({side, ctx, targetActor, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !vulnerable(targetActor, /heilig|holy/i)) return;
      opts.bonusDamage += 3;
      notes.push(`${name('Heiliger Eifer')}: +3 ${L('damage', 'Schaden')}`);
    }
  });

  // The hunter power and the upgrade effect of "Wie ein Schatten" share this name.
  P('Heimtücke', {
    rollBonus({item, insidious, mode, skillName, chosen: picked}) {
      if (item?.type === 'abilityEffect') return picked?.['Heimtücke'] && mode === 'attack' ? 2 : 0;
      return insidious && MELEE.includes(skillName) ? 1 : 0;
    },
    options(args) {
      if (args.item?.type !== 'abilityEffect' || !meleeAttack(args) || args.insidious) return null;
      return {id: 'Heimtücke', label: 'Heimtücke', cost: {coups: 1}, hint: L('counts as an insidious attack', 'zählt als heimtückische Attacke')};
    },
    rollSetup({ctx}) {
      if (chosen(ctx, 'Heimtücke')) ctx.dialog.insidious = true;
    }
  });

  P('Kontemplation', {
    rollBonus: ({actor, focused}) => (focused && wounded(actor) ? 2 : 0),
    postRoll({ctx, dialog, actor}) {
      if (dialog?.focused && wounded(actor)) {
        api.gainResource(actor, 'segnungen', 1);
        ctx.notes.push(`${name('Kontemplation')}: +1 ${L('Blessing', 'Segnung')}`);
      }
    }
  });

  P('Erwischt!', {
    rollBonus({actor, mode, target, skill}) {
      if (mode !== 'attack' || !target || !game.combat) return 0;
      const ini = (a) => game.combat.combatants.find((c) => c.actor?.uuid === a.uuid)?.initiative;
      const own = ini(actor);
      const other = ini(target);
      if (!Number.isFinite(own) || !Number.isFinite(other) || other > own - 3) return 0;
      return num(skill?.system?.ap);
    }
  });

  P('Einschmeicheln', {
    rollBonus({actor, mode}) {
      if (!isDefense(mode) && mode !== 'skill') return 0;
      const prompts = game.messages.contents.filter((m) => {
        const p = m.flags?.['hexxen-automation']?.prompt;
        return p && p.state === 'pending' && p.targetActorUuid === actor.uuid;
      });
      const prompt = prompts.at(-1)?.flags['hexxen-automation'].prompt;
      if (!prompt) return 0;
      let attacker = null;
      try {
        attacker = fromUuidSync(prompt.ctx.attackerUuid);
      } catch (e) { /* ignore */ }
      return attacker ? influence(attacker, 'penaltyLevel') : 0;
    }
  });

  P('Feuer und Stahl', {
    async postDamage({side, ctx, result, targetActor, attackerActor}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || num(ctx.apCost) < 2 || !isMob(targetActor)) return;
      if (!(result.total > 0) || result.target?.defeated) return;
      if (!(await api.defeatMob(targetActor, {source: 'Feuer und Stahl', attackerActor}))) return;
      await api.note(`<div class="hxa-line"><i class="fas fa-skull"></i> ${name('Feuer und Stahl')}: ${api.actor.actorLabel(targetActor)} ${L('is defeated', 'ist besiegt')}</div>`);
    }
  });

  P('Experimentelle Schusswaffe', {
    options: option('Experimentelle Schusswaffe', {when: attackWith(FIREARMS), hint: L('roll a blood die along: more damage, but a blank face hurts you', 'Blutwürfel mitwürfeln: mehr Schaden, bei der leeren Seite trifft es dich')}),
    async preAttack({ctx, actor, notes}) {
      if (!chosen(ctx, 'Experimentelle Schusswaffe')) return;
      const rolled = await api.bloodDice(1);
      ctx.extra.experimental = rolled;
      if (rolled === 0) {
        const self = await api.bloodDice(1);
        if (self > 0) await api.damage(actor, self, {type: 'pain'});
        ctx.notes.push(`${name('Experimentelle Schusswaffe')}: ${L('blank face', 'leere Seite')}, ${self} ${L('pain damage to yourself', 'Schmerzschaden bei dir')}`);
      } else {
        ctx.notes.push(`${name('Experimentelle Schusswaffe')}: +${rolled} ${L('damage', 'Schaden')}`);
      }
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && ctx.extra?.experimental > 0) opts.bonusDamage += ctx.extra.experimental;
    }
  });

  P('Glorreicher Sieg', {
    async ini0({actor, notes}) {
      const amount = wounded(actor) ? 2 : 1;
      const gained = await api.gainResource(actor, 'ambition', amount);
      notes.push(`${api.actor.actorLabel(actor)} – ${name('Glorreicher Sieg')}: +${gained} Ambition ${L('(or Blessings instead, may be passed on)', '(oder stattdessen Segnungen, darf weitergegeben werden)')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Upgrade effects: options before the attack                          */
  /* ------------------------------------------------------------------ */

  P('Weiter Schwung', {
    options: option('Weiter Schwung', {when: attackWith(['Schlagwaffen']), cost: {coups: 1}}),
    preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Weiter Schwung')) return;
      attack.baseDamage += 2;
      notes.push(`${name('Weiter Schwung')}: ${L('base damage +2', 'Grundschaden +2')}`);
    }
  });

  P('Sturmangriff', {
    options: option('Sturmangriff', {when: attackWith(['Schwerter']), cost: {coups: 1}, hint: L('first melee attack of the round against a newly bound enemy', 'erster Nahkampfangriff der Runde gegen einen neu gebundenen Gegner')}),
    preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Sturmangriff')) return;
      attack.baseDamage += 3;
      notes.push(`${name('Sturmangriff')}: ${L('base damage +3', 'Grundschaden +3')}`);
    }
  });

  P('Teufelsrüstung durchdringen', {
    options: option('Teufelsrüstung durchdringen', {when: meleeAttack, cost: {segnungen: 1}, max: 5, hint: L('ignores 2 armour per Blessing', 'ignoriert 2 Pw pro Segnung')}),
    preDamage({side, ctx, attack, notes}) {
      const n = chosen(ctx, 'Teufelsrüstung durchdringen');
      if (side !== 'attacker' || !n) return;
      attack.effects.push({type: 'armorPenetration', value: 2 * n, successBased: false, text: 'Teufelsrüstung durchdringen'});
      notes.push(`${name('Teufelsrüstung durchdringen')}: ${L('ignores', 'ignoriert')} ${2 * n} ${L('armour', 'Pw')}`);
    }
  });

  P('Flammenschlag', {
    options: option('Flammenschlag', {when: meleeAttack, cost: {segnungen: 1}}),
    async preDamage({side, ctx, attack, targetActor, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Flammenschlag')) return;
      const levels = vulnerable(targetActor, /feuer|fire/i) ? Math.max(1, await api.bloodDice(1)) : 1;
      attack.effects.push({type: 'outerDamage', value: levels, per: 1, successBased: false, text: 'Flammenschlag'});
      notes.push(`${name('Flammenschlag')}: ${levels} ${L('level(s) of outer damage', 'äußere Schadensstufe(n)')}`);
    }
  });

  P('Teufelsbann', {
    options: option('Teufelsbann', {when: meleeAttack, cost: {segnungen: 1}}),
    async preDamage({side, ctx, opts, targetActor, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Teufelsbann')) return;
      const holy = vulnerable(targetActor, /heilig|holy/i);
      const rolled = await api.bloodDice(holy ? 2 : 1);
      opts.bonusDamage += rolled;
      notes.push(`${name('Teufelsbann')}: +${rolled} ${L('damage', 'Schaden')}`);
    }
  });

  P('Finte', {
    options: option('Finte', {when: attackWith(['Fechtwaffen']), cost: {coups: 1}}),
    async preDamage({side, ctx, attack, opts, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Finte')) return;
      const rolled = await api.bloodDice(1);
      if (rolled < 1) return notes.push(`${name('Finte')}: 0`);
      attack.effects.push({type: 'penaltyLevel', value: rolled, per: 1, successBased: false, text: 'Finte'});
      opts.bonusDamage -= rolled;
      notes.push(`${name('Finte')}: ${rolled} ${L('penalty level(s), damage', 'Malusstufe(n), Schaden')} −${rolled}`);
    }
  });

  P('Blattschuss', {
    options: option('Blattschuss', {when: attackWith(CROSSBOW), cost: {ideen: 1}}),
    async preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Blattschuss')) return;
      const rolled = await api.bloodDice(1);
      if (rolled > 0) attack.effects.push({type: 'innerDamage', value: rolled, per: 1, successBased: false, text: 'Blattschuss'});
      notes.push(`${name('Blattschuss')}: ${rolled} ${L('level(s) of inner damage', 'innere Schadensstufe(n)')}`);
    }
  });

  P('Niederreißen', {
    options: option('Niederreißen', {when: attackWith(['Stangenwaffen']), cost: {coups: 1}}),
    async preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Niederreißen')) return;
      const rolled = Math.max(await api.bloodDice(1), await api.bloodDice(1));
      if (rolled > 0) attack.effects.push({type: 'penaltyLevel', value: rolled, per: 1, successBased: false, text: 'Niederreißen'});
      notes.push(`${name('Niederreißen')}: ${rolled} ${L('penalty level(s)', 'Malusstufe(n)')}`);
    }
  });

  P('Zurückdrängen', {
    options: option('Zurückdrängen', {when: meleeAttack, cost: {coups: 1}}),
    preDamage({side, ctx, attack, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Zurückdrängen')) return;
      const levels = Math.max(1, num(ctx.apCost));
      attack.effects.push({type: 'penaltyLevel', value: levels, per: 1, successBased: false, text: 'Zurückdrängen'});
      notes.push(`${name('Zurückdrängen')}: ${levels} ${L('penalty level(s)', 'Malusstufe(n)')}`);
    }
  });

  P('Arkane Taktik', {
    options: option('Arkane Taktik', {when: ({mode}) => mode === 'attack', cost: {ideen: 1}, hint: L('base damage +1 per Hex of the target', 'Grundschaden +1 pro Hex des Ziels')}),
    preDamage({side, ctx, attack, targetActor, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Arkane Taktik')) return;
      const hex = num(targetActor?.system?.hex);
      attack.baseDamage += hex;
      notes.push(`${name('Arkane Taktik')}: ${L('base damage', 'Grundschaden')} +${hex}`);
    }
  });

  P('Mitten ins Gesicht', {
    options: option('Mitten ins Gesicht', {when: attackWith(PISTOL), cost: {ideen: 1}, hint: L('against an enemy bound to you: ignores armour, bonus equal to its armour', 'gegen einen an dich gebundenen Gegner: ignoriert Pw, Bonus in Höhe des Pw')}),
    rollBonus({chosen: picked, target, mode}) {
      if (mode !== 'attack' || !picked?.['Mitten ins Gesicht'] || !target) return 0;
      return Math.min(5, num(api.actor.readTarget(target).armor));
    },
    preDamage({side, ctx, target, notes}) {
      if (side !== 'attacker' || !chosen(ctx, 'Mitten ins Gesicht')) return;
      target.armor = 0;
      notes.push(`${name('Mitten ins Gesicht')}: ${L('armour ignored', 'Pw ignoriert')}`);
    }
  });

  P('Defensive Haltung', {
    options: option('Defensive Haltung', {when: attackWith(['Schwerter']), cost: {coups: 1}, hint: L('2 buffer LP after the attack', '2 Puffer-Lep nach dem Angriff')}),
    async preAttack({ctx, actor}) {
      if (!chosen(ctx, 'Defensive Haltung')) return;
      const gained = await api.addBuffer(actor, 2);
      ctx.notes.push(`${name('Defensive Haltung')}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Upgrade effects: automatic bonuses and damage                       */
  /* ------------------------------------------------------------------ */

  P('Sichere Klinge', {rollBonus: ({mode, skillName}) => (mode === 'parry' && skillName === 'Schwerter' ? 1 : 0)});
  P('Degenmeisterschaft', {rollBonus: ({mode, skillName, skill}) => (mode === 'parry' && skillName === 'Fechtwaffen' ? Math.max(0, -num(skill?.parryMod)) : 0)});
  P('Verbissenheit', {rollBonus: ({mode, actor}) => (isDefense(mode) && wounded(actor) ? 3 : 0)});
  P('Stärke aus Schwäche', {rollBonus: ({mode, actor}) => ((mode === 'attack' || isDefense(mode)) && wounded(actor) ? 1 : 0)});
  P('Fußangel', {rollBonus: ({mode, skillName, target}) => (mode === 'attack' && MELEE.includes(skillName) && target && influence(target, 'penaltyLevel') > 0 ? 3 : 0)});
  P('Pistolenheld', {rollBonus: ({mode, skillName, target}) => (mode === 'attack' && PISTOL.includes(skillName) && isMob(target) ? 2 : 0)});
  P('Zerschmettertes Schwert', {rollBonus: ({mode, skillName, focused, actor}) => (mode === 'attack' && skillName === 'Schwerter' && focused && wounded(actor) ? 2 : 0)});

  P('Schwertstreich', {
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || ctx.name !== 'Schwerter' || !ctx.dialog?.focused) return;
      opts.bonusDamage += 1;
      notes.push(`${name('Schwertstreich')}: +1 ${L('damage', 'Schaden')}`);
    }
  });

  P('Bewaffnung des Meuchlers', {
    preDamage({side, ctx, attackerActor, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || num(ctx.apCost) !== 1 || !wounded(attackerActor)) return;
      opts.bonusDamage += 1;
      notes.push(`${name('Bewaffnung des Meuchlers')}: +1 ${L('damage', 'Schaden')}`);
    }
  });

  const firstShot = (power, skills, dice) => P(power, {
    async preAttack({ctx, actor}) {
      if (ctx.kind !== 'attack' || !skills.includes(ctx.name) || !game.combat) return;
      if (!(await api.once(actor, power, 'combat'))) return;
      ctx.extra.firstShot = dice === 'elixir' ? await api.elixirDice(1) : await api.bloodDice(1);
      ctx.notes.push(`${name(power)}: +${ctx.extra.firstShot} ${L('damage', 'Schaden')}`);
    },
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && skills.includes(ctx.name) && ctx.extra?.firstShot > 0) opts.bonusDamage += ctx.extra.firstShot;
    }
  });
  firstShot('Waffenlinie', MUSKET, 'elixir');
  firstShot('Kugel im Lauf', PISTOL, 'blood');

  P('Trickschuss', {
    async postDamage({side, ctx, result, attackerActor, first}) {
      if (side !== 'attacker' || !PISTOL.includes(ctx.name) || !result.target?.defeated || !first('Trickschuss')) return;
      if (await api.gainResource(attackerActor, 'ideen', 1)) await api.note(`<div class="hxa-line">${name('Trickschuss')}: ${api.actor.actorLabel(attackerActor)} +1 ${L('Idea', 'Idee')}</div>`);
    }
  });

  P('Riposte', {
    async postDamage({side, opts, result, attackerActor}) {
      if (side !== 'target' || opts.defenseName !== 'Fechtwaffen' || !attackerActor) return;
      if (!(result.defenseSuccesses > result.attackSuccesses)) return;
      const rolled = await api.bloodDice(1);
      if (isMob(attackerActor)) {
        if (rolled >= mobLevel(attackerActor)) {
          if (!(await api.defeatMob(attackerActor, {source: 'Riposte'}))) return;
          await api.note(`<div class="hxa-line"><i class="fas fa-skull"></i> ${name('Riposte')} (${rolled}): ${api.actor.actorLabel(attackerActor)} ${L('is defeated', 'ist besiegt')}</div>`);
        } else {
          await api.note(`<div class="hxa-line">${name('Riposte')} (${rolled}): ${L('no effect', 'keine Wirkung')}</div>`);
        }
      } else {
        if (rolled > 0) await api.damage(attackerActor, rolled, {type: 'pain'});
        await api.note(`<div class="hxa-line">${name('Riposte')}: ${rolled} ${L('pain damage to', 'Schmerzschaden bei')} ${api.actor.actorLabel(attackerActor)}</div>`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Start of the fight, round start, Ini 0                              */
  /* ------------------------------------------------------------------ */

  const startBuffer = (power, amountOf) => P(power, {
    async combatStart({actor, notes}) {
      const gained = await api.addBuffer(actor, await amountOf(actor));
      if (gained > 0) notes.push(`${api.actor.actorLabel(actor)} – ${name(power)}: +${gained} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  startBuffer('In vorderster Reihe', (actor) => num(actor.protectionTotal ?? actor.system.temp?.pw));
  startBuffer('Grundgerüst', () => 2);
  startBuffer('Gewandung des Eiferers', async (actor) => (api.hasPower(actor, 'Gotteskrieger') ? 2 : api.bloodDice(1)));

  const startBlessing = (power, boosters) => P(power, {
    async combatStart({actor, notes}) {
      const amount = 1 + boosters.filter((b) => api.hasPower(actor, b)).length;
      const gained = await api.gainResource(actor, 'segnungen', amount);
      if (gained > 0) notes.push(`${api.actor.actorLabel(actor)} – ${name(power)}: +${gained} ${L('Blessing(s)', 'Segnung(en)')}`);
    }
  });
  startBlessing('Waffensegen', ['Teufelskunde']);
  startBlessing('Litanei des Schutzes', ['Aurenkunde I', 'Aurenkunde II']);

  P('Kühler Kopf', {
    async roundStart({actor, notes}) {
      if (!wounded(actor)) return;
      if (await api.gainResource(actor, 'ideen', 1)) notes.push(`${api.actor.actorLabel(actor)} – ${name('Kühler Kopf')}: +1 ${L('Idea', 'Idee')}`);
    }
  });

  P('Ich stecke das weg', {
    async ini0Damage({actor, dmg}) {
      if (!wounded(actor) || dmg.amount < 1) return;
      let amount = 0;
      if (dmg.levels.outerDamage > 0) amount += await api.bloodDice(1);
      if (dmg.levels.innerDamage > 0) amount += await api.bloodDice(1);
      dmg.notes.push(`${name('Ich stecke das weg')}: ${amount} ${L('instead of', 'statt')} ${dmg.amount}`);
      dmg.amount = amount;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Reactions after being hit                                           */
  /* ------------------------------------------------------------------ */

  const dieOrTwo = async (actor) => (api.hasPower(actor, 'Gotteskrieger') ? 2 : api.bloodDice(1));

  P('Göttliche Intervention', {
    reactions: ({summary}) => (summary.lepLost + summary.bufferLost > 0 ? {id: 'Göttliche Intervention', label: 'Göttliche Intervention', cost: {coups: 1}, max: 2} : null),
    async react({actor, summary, notes}) {
      const rolled = await dieOrTwo(actor);
      const back = Math.min(rolled, summary.lepLost + summary.bufferLost);
      const toLep = Math.min(back, summary.lepLost);
      if (toLep > 0) await actor.update({'system.health.value': lep(actor) + toLep});
      if (back - toLep > 0 && lep(actor) >= 0) await api.addBuffer(actor, back - toLep);
      notes.push(`${L('Damage reduced by', 'Schaden reduziert um')} ${back} (${L('rolled', 'gewürfelt')} ${rolled})`);
    }
  });

  const ignore = (power, type) => P(power, {
    reactions: ({summary}) => (num(summary.influences?.[type]) > 0 ? {id: power, label: power, cost: {coups: 1}, max: 2} : null),
    async react({actor, summary, notes}) {
      const rolled = await dieOrTwo(actor);
      const removed = Math.min(rolled, num(summary.influences?.[type]), influence(actor, type));
      if (removed > 0) await api.addInfluence(actor, type, -removed);
      notes.push(`${L('Levels removed', 'Stufen abgebaut')}: ${removed} (${L('rolled', 'gewürfelt')} ${rolled})`);
    }
  });
  ignore('Schmerzen ignorieren', 'outerDamage');
  ignore('Krankheit ignorieren', 'innerDamage');
  ignore('Furcht ignorieren', 'penaltyLevel');
  ignore('Behinderung ignorieren', 'impediment');

  P('Gegenangriff', {
    reactions: ({summary}) => (summary.ranged === false && !summary.opposed && summary.lepLost + summary.bufferLost >= 5 ? {id: 'Gegenangriff', label: 'Gegenangriff', cost: {coups: 1}} : null),
    async react({attackerActor, notes}) {
      if (!attackerActor) return;
      await api.damage(attackerActor, 5, {type: 'pain'});
      notes.push(`5 ${L('pain damage to', 'Schmerzschaden bei')} ${api.actor.actorLabel(attackerActor)}`);
    }
  });

  P('Feld-Sanitäter', {
    reactions: ({summary}) => (!summary.opposed && summary.lepLost > 0 ? {id: 'Feld-Sanitäter', label: 'Feld-Sanitäter', cost: {}, max: 1} : null),
    async react({actor, notes}) {
      const rolled = await api.bloodDice(1);
      const healed = rolled > 0 ? await api.heal(actor, rolled) : 0;
      notes.push(`${L('Healed', 'Geheilt')}: ${healed} ${L('LP (first use per round is free, later ones cost 1 AP)', 'Lep (erste Anwendung pro Runde frei, weitere kosten 1 Ap)')}`);
    }
  });
}

export const CORE_POWER_SKILLS = {MELEE, CROSSBOW, MUSKET, PISTOL, dodge: DE.dodge};
