/**
 * Königreich der Sonne – Regionalia Neapel und Süditalien (second edition): the two Dianiden professions, their
 * elixirs, the enemy traits and powers that are new in the book, and the environment effects of its adventure.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - "Standing free" is not tracked: Jagdelixier and Dianas Segen are boxes in the roll dialog.
 * - The curse of the bronze tablets hangs on an item named "Bronzetafel" (or "Schattenfluch"); what a curse level
 *   does on a given day is the GM's pick from the book.
 * - The GM's moves in the environment effects (a bowl goes out, a Portachiave dies) are buttons in every
 *   hunter's action panel, marked "GM".
 */
import {environmentTools} from './environments.mjs';
import {DE} from '../const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const BOWS = ['Armbrüste', 'Armbrust', 'Bögen', 'Bogen'];
const RANGED = [...new Set([...DE.ranged, 'Bögen', 'Bogen'])];

export function registerRegionaliaSueditalien(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, groupEffect, setGroupEffect, jz, leadHunter, running, byUuid, loseAp, end, quest, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const gmCard = (actor, title, text) => ChatMessage.create({content: `<b>${title}:</b> ${text}`, speaker: ChatMessage.getSpeaker({actor}), whisper: game.users.filter((u) => u.isGM).map((u) => u.id)});
  const gm = () => L('GM', 'HeXXenmeisterin');
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);

  /* ------------------------------------------------------------------ */
  /*  Dianiden                                                            */
  /* ------------------------------------------------------------------ */

  P('Kräuter der Wälder', {});

  const freeBox = (effectName, id, bonus) => ({
    options: ({mode, skillName}) => (mode === 'attack' && RANGED.includes(skillName)
      ? {id, label: `${name(effectName.slice(1))}: ${L('you stand free', 'du stehst frei')}`, cost: {}, max: 1, hint: `+${bonus}`} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'attack' && RANGED.includes(skillName) && num(chosen?.[id]) ? bonus : 0)
  });

  P('Jagdelixier', {
    actions: ({actor, item, combat}) => (api.countItem(actor, item?.name ?? 'Jagdelixier') > 0 ? [
      {id: 'hunt:self', label: L('drink', 'trinken'), cost: fight(combat) ? {ap: 1} : {}, hint: L('+5 on the next ranged attack made while standing free (a box in the roll dialog); gone when used or when the fight ends', '+5 auf den nächsten Fernangriff, bei dem du freistehst (Kästchen im Würfeldialog); verfällt bei Gebrauch oder am Ende des Kampfes')},
      {id: 'hunt:give', label: L('give to the targeted hunter', 'dem markierten Jäger einflößen'), cost: fight(combat) ? {ap: api.hasPower(actor, 'Wundertäter') ? 1 : 2} : {}, needs: 'hunter'}
    ] : null),
    async act({id, actor, item, targets, notes}) {
      if (!String(id).startsWith('hunt:')) return;
      const who = id === 'hunt:give' ? hunterIn(targets, actor) : actor;
      if (!who || !(await api.consume(actor, item?.name ?? 'Jagdelixier'))) return;
      await E.addEffect(who, '§Jagdelixier', {});
      notes.push(`${label(who)}: ${L('+5 on the next ranged attack while standing free.', '+5 auf den nächsten Fernangriff im freien Stand.')}`);
    }
  });
  P('§Jagdelixier', {
    ...freeBox('§Jagdelixier', 'Jagdelixier', 5),
    async rolled({actor, ctx}) {
      if (num(ctx?.dialog?.options?.Jagdelixier) > 0) await E.removeEffect(actor, '§Jagdelixier');
    }
  });

  G.elixir?.('Dianas Tropfen', L('an elixir die of Ambition', 'Elixierwürfel Ambition'), async (who, rolled, notes) => {
    notes.push(`${label(who)}: +${await api.gainResource(who, 'ambition', rolled)} ${game.i18n.localize('HXA.resource.ambition')}`);
  });

  P('Mondtrank', {
    actions: ({actor, item, combat}) => (api.countItem(actor, item?.name ?? 'Mondtrank') > 0
      ? {id: 'moon', label: L('drink together with another elixir', 'zusammen mit einem anderen Elixier trinken'), cost: fight(combat) ? {ap: 1} : {}, hint: L('take the other elixir right after (its own AP): neither crosses off an MH box; needs one unused MH or EH box', 'nimm das andere Elixier gleich danach (eigene Ap): keines der beiden streicht ein MH-Kästchen; ein unverbrauchtes MH- oder EH-Kästchen ist nötig')} : null),
    async act({id, actor, item, notes}) {
      if (id !== 'moon' || !(await api.consume(actor, item?.name ?? 'Mondtrank'))) return;
      notes.push(`${label(actor)}: ${L('now take the other elixir – no MH box is crossed off for either of them.', 'nimm jetzt das andere Elixier – für keines der beiden wird ein MH-Kästchen gestrichen.')}`);
    }
  });

  P('Blick für Kräuter', {
    actions: ({combat}) => (fight(combat) ? null
      : {id: 'herbs', label: L('after a downtime action that made no consumables', 'nach einer Freizeitaktion ohne Herstellung'), cost: {}, hint: L('an elixir die of successes for your next production of consumables (not CP); a new roll replaces the old one', 'Elixierwürfel Erfolge für deine nächste Herstellung von Verbrauchsmitteln (nicht Kp); ein neuer Wurf ersetzt den alten')}),
    async act({id, actor, notes}) {
      if (id !== 'herbs') return;
      const found = await api.elixirDice(1);
      await E.addEffect(actor, '§Kräutervorrat', {value: found, keep: true});
      notes.push(`${label(actor)}: ${many(found, L('success', 'Erfolg'), L('successes', 'Erfolge'))} ${L('noted for the next production.', 'für die nächste Herstellung notiert.')}`);
    }
  });
  P('§Kräutervorrat', {
    actions: ({actor, combat}) => (fight(combat) ? null
      : {id: 'brew', label: `${L('add to a production roll', 'zu einer Herstellungsprobe addieren')} (+${E.effectValue(actor, '§Kräutervorrat')})`, cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'brew') return;
      const stock = E.effectValue(actor, '§Kräutervorrat');
      await E.removeEffect(actor, '§Kräutervorrat');
      notes.push(`${label(actor)}: +${stock} ${L('successes on this production.', 'Erfolge auf diese Herstellung.')}`);
    }
  });

  P('Gunst der Diana', {
    postRoll({ctx, actor, skillName}) {
      // the Ambition in store before the shot (boxes of the dialog are paid after this)
      if (ctx.kind !== 'attack' || !BOWS.includes(skillName) || res(actor, 'ambition') < 4) return;
      ctx.extra ??= {};
      ctx.extra.diana = 1;
    },
    preDamage({side, ctx, opts, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !ctx.extra?.diana) return;
      opts.bonusDamage = num(opts.bonusDamage) + 1;
      notes.push(`${name('Gunst der Diana')}: +1 ${L('base damage', 'Grundschaden')}`);
    },
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'attack' || !BOWS.includes(ctx.name) || num(ctx.successes) < 5) return;
      notes.push(`${label(actor)} – ${name('Gunst der Diana')}: +${await api.gainResource(actor, 'ambition', 1)} ${game.i18n.localize('HXA.resource.ambition')}`);
    }
  });

  P('Dianas Segen', {
    actions: () => ({id: 'bless', cost: {segnungen: 1, ap: 1}, hint: L('an aura for the targeted hunter or yourself: +2 on ranged attacks while standing free', 'eine Aura für den markierten Jäger oder dich selbst: +2 auf Fernkampfangriffe im freien Stand')}),
    async act({id, actor, targets, notes}) {
      if (id !== 'bless') return;
      const who = hunterIn(targets) ?? actor;
      if (api.giveAura) await api.giveAura(who, '§Dianas Segen', notes);
      else await E.addEffect(who, '§Dianas Segen', {group: 'aura'});
      notes.push(`${label(who)}: ${L('+2 on ranged attacks while standing free (a box in the roll dialog).', '+2 auf Fernkampfangriffe im freien Stand (Kästchen im Würfeldialog).')}`);
    }
  });
  P('§Dianas Segen', freeBox('§Dianas Segen', 'Dianas Segen', 2));

  const CALM = [['ideen', () => L('Ideas', 'Ideen')], ['coups', () => 'Coups']];
  P('Kontemplation der Jagd', {
    async combatEnd({actor, notes}) {
      await E.addEffect(actor, '§Kontemplation der Jagd', {keep: true});
      notes.push(`${label(actor)} – ${name('Kontemplation der Jagd')}: ${L('with a quiet moment before the next fight: +2 Ideas or +2 Coups above the maximum – action panel.', 'mit einem ruhigen Moment vor dem nächsten Kampf: +2 Ideen oder +2 Coups über das Maximum – Aktionsleiste.')}`);
    }
  });
  P('§Kontemplation der Jagd', {
    async combatStart({actor}) {
      await E.removeEffect(actor, '§Kontemplation der Jagd');
    },
    actions: ({combat}) => (fight(combat) ? null : CALM.map(([key, word]) => ({id: `calm:${key}`, label: `+2 ${word()}`, cost: {}}))),
    async act({id, actor, notes}) {
      const pick = CALM.find(([key]) => id === `calm:${key}`);
      if (!pick || !E.hasEffect(actor, '§Kontemplation der Jagd')) return;
      await E.removeEffect(actor, '§Kontemplation der Jagd');
      notes.push(`${label(actor)}: +${await api.gainResource(actor, pick[0], 2, {overMax: true})} ${pick[1]()}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Der Schattenfluch                                                   */
  /* ------------------------------------------------------------------ */

  const curse = (actor) => effectOf(actor, '§Schattenfluch');
  const curseMod = (level) => -Math.min(4, 1 + Math.max(1, num(level)));
  for (const item of ['Bronzetafel', 'Schattenfluch']) {
    P(item, {
      actions: ({actor, combat}) => (fight(combat) || curse(actor) ? null
        : {id: 'cursed', label: L('the curse takes hold', 'der Fluch ergreift dich'), cost: {}, hint: L('curse level 1; from then on a Geistesstärke test every morning (action panel)', 'Fluchstufe 1; von da an jeden Morgen eine Probe auf Geistesstärke (Aktionsleiste)')}),
      async act({id, actor, notes}) {
        if (id !== 'cursed' || curse(actor)) return;
        await E.addEffect(actor, '§Schattenfluch', {value: 1, failed: 0, keep: true});
        notes.push(`${label(actor)}: ${L('curse level 1.', 'Fluchstufe 1.')}`);
      }
    });
  }
  P('§Schattenfluch', {
    actions: ({actor, combat}) => (fight(combat) ? null : [
      {id: 'morning', label: `${L('the morning test', 'die Probe am Morgen')} (${L('curse level', 'Fluchstufe')} ${num(curse(actor)?.value)})`, cost: {}, roll: 'Geistesstärke', mod: curseMod(curse(actor)?.value),
        hint: L('failed: an effect of this curse level today (the GM picks); failed two mornings running: the curse grows, and beyond level 3 it brings Corruption instead', 'misslungen: heute ein Effekt dieser Fluchstufe (die HeXXenmeisterin wählt); an zwei Morgen in Folge misslungen: der Fluch wächst, über Stufe 3 hinaus bringt er stattdessen Verderbnis')},
      {id: 'lifted', label: L('the curse is broken', 'der Fluch ist gebrochen'), cost: {}, hint: L('the curse goes, and 1 Corruption with it', 'der Fluch verschwindet und mit ihm 1 Verderbnis')}
    ]),
    async act({id, actor, successes, notes}) {
      const now = curse(actor);
      if (!now) return;
      if (id === 'lifted') {
        await E.removeEffect(actor, '§Schattenfluch');
        const to = Math.max(0, num(actor.system?.vitiation?.value) - 1);
        await actor.update({'system.vitiation.value': to});
        notes.push(`${label(actor)}: ${L('free of the curse', 'frei vom Fluch')} – ${L('Corruption', 'Verderbnis')} ${to}`);
        return;
      }
      if (id !== 'morning') return;
      const level = Math.max(1, num(now.value));
      if (num(successes) > 0) {
        await E.addEffect(actor, '§Schattenfluch', {value: level, failed: 0, keep: true});
        notes.push(`${label(actor)}: ${L('the curse stays quiet today.', 'der Fluch bleibt heute still.')}`);
        return;
      }
      if (num(now.failed) < 1) {
        await E.addEffect(actor, '§Schattenfluch', {value: level, failed: 1, keep: true});
        notes.push(`${label(actor)}: ${L(`failed – an effect of curse level ${level} strikes today.`, `misslungen – heute trifft ein Effekt der Fluchstufe ${level} ein.`)}`);
        return;
      }
      if (level >= 3) {
        const to = num(actor.system?.vitiation?.value) + 1;
        await actor.update({'system.vitiation.value': to});
        await E.addEffect(actor, '§Schattenfluch', {value: 3, failed: 0, keep: true});
        notes.push(`${label(actor)}: ${L('failed for the second morning running – the curse cannot grow further:', 'am zweiten Morgen in Folge misslungen – der Fluch kann nicht weiter wachsen:')} ${L('Corruption', 'Verderbnis')} ${to}. ${L('An effect of curse level 3 strikes today.', 'Heute trifft ein Effekt der Fluchstufe 3 ein.')}`);
        return;
      }
      await E.addEffect(actor, '§Schattenfluch', {value: level + 1, failed: 0, keep: true});
      notes.push(`${label(actor)}: ${L(`failed for the second morning running – curse level ${level + 1}. The GM picks its effect.`, `am zweiten Morgen in Folge misslungen – Fluchstufe ${level + 1}. Die HeXXenmeisterin bestimmt den Effekt.`)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  What the GM client has to see happen on the sheets                  */
  /* ------------------------------------------------------------------ */

  const lastLevels = new Map();
  const lastBlessings = new Map();
  const levelsNow = (actor) => Object.fromEntries(LASTING.map((type) => [type, num(A.influenceLevels(actor)[type])]));
  const remember = (actor) => {
    lastLevels.set(actor.uuid, levelsNow(actor));
    lastBlessings.set(actor.uuid, res(actor, 'segnungen'));
  };
  Hooks.on('updateActor', async function watchSouth(actor, change) {
    if (!game.users.activeGM?.isSelf || !A.isHunter(actor) || change?.system?.resources === undefined) return;
    const before = lastLevels.get(actor.uuid);
    const blessed = lastBlessings.get(actor.uuid);
    const now = levelsNow(actor);
    remember(actor);
    if (!game.combat?.started) return;
    // other packs listen for Blessings being spent (Vergeltung Gottes of the Reiseführer)
    if (blessed !== undefined && blessed > res(actor, 'segnungen')) api.gear.blessingSpent?.(actor, blessed - res(actor, 'segnungen'));
    // Fluch der falschen Hoffnung: every lasting level that goes hurts
    if (before && E.hasEffect(actor, '§Falsche Hoffnung')) {
      const shed = LASTING.reduce((sum, type) => sum + Math.max(0, num(before[type]) - now[type]), 0);
      if (shed > 0) {
        await api.damage(actor, shed, {type: 'mind'});
        await api.note(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(`${label(actor)} – ${name('Fluch der falschen Hoffnung')}: ${mind(shed)}`)}</div>`);
      }
    }
    // Ort des Unheils: every Blessing spent hurts
    if (blessed !== undefined && running('Ort des Unheils')) {
      const spent = blessed - res(actor, 'segnungen');
      if (spent > 0) {
        await api.damage(actor, spent * 2, {type: 'mind'});
        await api.note(`<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${foundry.utils.escapeHTML(`${label(actor)} – ${name('Ort des Unheils')}: ${mind(spent * 2)}`)}</div>`);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits and powers                                             */
  /* ------------------------------------------------------------------ */

  const sameKind = (mob) => api.combatants().npcs.filter((m) => isMob(m) && alive(m) && m.uuid !== mob.uuid && m.name === mob.name);
  P('Kampfübersicht', {
    async defeated({actor}) {
      if (!isMob(actor) || !sameKind(actor).length) return;
      await gmCard(actor, 'Kampfübersicht', L('another of its kind may leave the fight in its place', 'ein anderer seiner Art kann an seiner Stelle den Kampf verlassen'));
    },
    uses: ({actor}) => (isMob(actor) && !alive(actor) && sameKind(actor).length
      ? {id: 'swap', label: L('it stands again at full LP; another of its kind leaves (the targeted one, else any)', 'er steht mit vollen Lep wieder auf; ein anderer seiner Art geht (der markierte, sonst ein beliebiger)'), cost: {}, max: 1}
      : {id: 'none', label: L('nobody of its kind is left to take its place', 'niemand seiner Art kann seinen Platz einnehmen'), cost: {}, max: 1}),
    async react({id, actor, targets, notes}) {
      if (id !== 'swap' || alive(actor)) return;
      const others = sameKind(actor);
      const other = (targets ?? []).find((m) => others.some((o) => o.uuid === m.uuid)) ?? others[0];
      if (!other) return;
      await A.markDefeated(other, true);
      await A.markDefeated(actor, false);
      await actor.update({'system.health.wound': 0, 'system.health.value': A.npcMaxLep(actor)});
      notes.push(`${name('Kampfübersicht')}: ${L(`${label(actor)} fights on at full LP, ${label(other)} is out. Bonds stay as they are.`, `${label(actor)} kämpft mit vollen Lep weiter, ${label(other)} scheidet aus. Bindungen bleiben bestehen.`)}`);
    }
  });

  P('Albengesänge', {
    uses: () => ({id: 'sing', label: L('it sings with the targeted creatures (three or more together)', 'er singt mit den markierten Kreaturen (mindestens drei zusammen)'), cost: {}, max: 9, hint: L('every singer gives up an action', 'jeder Sänger opfert eine Handlung')}),
    async react({id, actor, targets, notes}) {
      if (id !== 'sing') return;
      const choir = [actor, ...(targets ?? []).filter((a) => isNpc(a) && alive(a) && a.uuid !== actor.uuid)];
      if (choir.length < 3) {
        notes.push(`${name('Albengesänge')}: ${L('needs three singers – target the others first.', 'braucht drei Sänger – markiere zuerst die anderen.')}`);
        return;
      }
      for (const singer of choir) await E.addEffect(singer, '§Albengesang', {});
      notes.push(`${name('Albengesänge')}: ${choir.map(label).join(', ')} – ${L('immune to mob powers of the hunters for the rest of the fight; damage still fells them.', 'für den Rest des Kampfes immun gegen Bandenkräfte der Jäger; Schaden fällt sie weiterhin.')}`);
    }
  });
  P('§Albengesang', {
    beforeDefeat({byDamage, prevent}) {
      if (!byDamage) prevent(L('carried by the song – immune to mob powers', 'vom Gesang getragen – immun gegen Bandenkräfte'));
    }
  });

  P('Ausrüstungsexplosion', {
    uses: () => ({id: 'burst', label: L('3 consumables or CP burst, shared out among the targeted hunters (else all)', '3 Verbrauchsmittel oder Kp explodieren, verteilt auf die markierten Jäger (sonst alle)'), cost: {hex: 1}, max: 5}),
    async react({id, targets, notes}) {
      if (id !== 'burst') return;
      const picked = (targets ?? []).filter((a) => A.isHunter(a));
      const victims = picked.length ? picked : api.combatants().hunters;
      if (!victims.length) return;
      const share = new Map();
      const first = Math.floor(Math.random() * victims.length);
      for (let i = 0; i < 3; i++) {
        const hunter = victims[(first + i) % victims.length];
        share.set(hunter, num(share.get(hunter)) + 1);
      }
      for (const [hunter, n] of share) {
        const total = E.effectValue(hunter, '§Explodierende Ausrüstung') + n;
        await E.addEffect(hunter, '§Explodierende Ausrüstung', {value: total});
        notes.push(`${label(hunter)}: ${many(total, L('piece of gear is about to burst', 'Ausrüstungsstück explodiert gleich'), L('pieces of gear are about to burst', 'Ausrüstungsstücke explodieren gleich'))} – ${L('action panel.', 'Aktionsleiste.')}`);
      }
    }
  });
  P('§Explodierende Ausrüstung', {
    actions: ({actor}) => {
      const left = E.effectValue(actor, '§Explodierende Ausrüstung');
      if (left < 1) return null;
      return [
        {id: 'burst:item', label: `${L('consumables burst', 'Verbrauchsmittel explodieren')} (${left})`, cost: {}, input: {min: 1, max: left}, hint: L('1 pain damage each; strike them off your sheet – your pick', 'je 1 Schmerzschaden; streiche sie von deinem Bogen – deine Wahl')},
        ...(res(actor, 'kp') > 0 ? [{id: 'burst:kp', label: `${L('CP burst', 'Kp explodieren')} (${left})`, cost: {}, input: {min: 1, max: Math.min(left, res(actor, 'kp'))}, hint: L('1 pain damage each', 'je 1 Schmerzschaden')}] : []),
        {id: 'burst:none', label: L('nothing is left to burst', 'nichts mehr da, was explodieren könnte'), cost: {}}
      ];
    },
    async act({id, actor, value, notes}) {
      const left = E.effectValue(actor, '§Explodierende Ausrüstung');
      if (!String(id).startsWith('burst:') || left < 1) return;
      if (id === 'burst:none') {
        await E.removeEffect(actor, '§Explodierende Ausrüstung');
        notes.push(`${label(actor)}: ${L('nothing more bursts.', 'nichts explodiert mehr.')}`);
        return;
      }
      let n = Math.min(left, Math.max(1, num(value)));
      if (id === 'burst:kp') {
        n = Math.min(n, res(actor, 'kp'));
        if (n < 1) return;
        await actor.update({'system.resources.kp': res(actor, 'kp') - n});
      }
      if (left - n > 0) await E.addEffect(actor, '§Explodierende Ausrüstung', {value: left - n});
      else await E.removeEffect(actor, '§Explodierende Ausrüstung');
      await api.damage(actor, n, {type: 'pain'});
      notes.push(`${label(actor)}: ${id === 'burst:kp' ? `−${n} ${L('CP', 'Kp')}` : `${many(n, L('consumable', 'Verbrauchsmittel'), L('consumables', 'Verbrauchsmittel'))} ${L('gone (strike off your sheet)', 'dahin (vom Bogen streichen)')}`}, ${T.pain(n)}`);
    }
  });

  /** the comparative power `powerName` succeeded against a hunter: `land` runs once */
  const curseOf = (powerName, land) => ({
    async postDamage({side, ctx, attackerActor, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== powerName || !result.hit || !A.isHunter(targetActor) || !first(`${powerName}:${targetActor.uuid}`)) return;
      await land({caster: attackerActor, hunter: targetActor, notes});
    }
  });
  /** a curse that ends with the one who cast it */
  const endsWithCaster = (effectName, powerName) => ({
    async enemyFallen({actor, targetActor, notes}) {
      if (effectOf(actor, effectName)?.by !== targetActor?.uuid) return;
      await E.removeEffect(actor, effectName);
      notes.push(`${label(actor)}: ${name(powerName)} ${L('ends.', 'endet.')}`);
    }
  });

  P('Fluch der falschen Hoffnung', curseOf('Fluch der falschen Hoffnung', async ({caster, hunter, notes}) => {
    await E.addEffect(hunter, '§Falsche Hoffnung', {by: caster?.uuid ?? null});
    remember(hunter);
    notes.push(`${name('Fluch der falschen Hoffnung')}: ${L(`${label(hunter)} takes 1 mind damage for every level of a lasting influence that goes, until the fight ends or the caster falls.`, `${label(hunter)} erleidet 1 Geistschaden für jede anhaltende Einflussstufe, die verschwindet – bis zum Ende des Kampfes oder bis der Fluchwirker fällt.`)}`);
  }));
  P('§Falsche Hoffnung', endsWithCaster('§Falsche Hoffnung', 'Fluch der falschen Hoffnung'));

  P('Melodie der Schamanin', {
    ...curseOf('Melodie der Schamanin', async ({caster, hunter, notes}) => {
      await E.addEffect(hunter, '§Melodie der Schamanin', {by: caster?.uuid ?? null, value: Math.max(1, num(caster?.system?.level))});
      notes.push(`${name('Melodie der Schamanin')}: ${L(`before every attack on ${label(caster)}, ${label(hunter)} has to pass a Geistesstärke test (action panel).`, `vor jedem Angriff auf ${label(caster)} muss ${label(hunter)} eine Probe auf Geistesstärke bestehen (Aktionsleiste).`)}`);
    }),
    // the creature under attack by a hunter it has enchanted
    reactions: ({actor, summary, attackerActor}) => (isNpc(actor) && A.isHunter(attackerActor) && !summary.opposed && effectOf(attackerActor, '§Melodie der Schamanin')?.by === actor.uuid
      ? {id: 'Melodie', label: L('the Geistesstärke test failed: the attack is lost', 'die Probe auf Geistesstärke ist misslungen: der Angriff verfällt'), cost: {}} : null),
    async react({id, reresolve}) {
      if (id !== 'Melodie') return;
      await reresolve({successes: 0, spent: ['Melodie'], note: `${name('Melodie der Schamanin')}: ${L('the attack is lost, and its AP with it', 'der Angriff verfällt und mit ihm seine Ap')}`});
    }
  });
  P('§Melodie der Schamanin', {
    ...endsWithCaster('§Melodie der Schamanin', 'Melodie der Schamanin'),
    actions: ({actor, combat}) => (fight(combat)
      ? {id: 'resist', label: L('before you attack the singer', 'bevor du die Sängerin angreifst'), cost: {}, roll: 'Geistesstärke', mod: -Math.max(1, E.effectValue(actor, '§Melodie der Schamanin')), hint: L('no success: the attack does not happen and its AP are lost', 'kein Erfolg: der Angriff findet nicht statt, seine Ap verfallen')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'resist') return;
      notes.push(num(successes) > 0
        ? `${label(actor)}: ${L('shakes the melody off – attack as usual.', 'schüttelt die Melodie ab – greife wie üblich an.')}`
        : `${label(actor)}: ${L('cannot raise a hand against her – the attack is lost; take its AP off.', 'kann die Hand nicht gegen sie erheben – der Angriff verfällt; ziehe seine Ap ab.')}`);
    },
    preDamage({side, ctx, actor, targetActor, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || effectOf(actor, '§Melodie der Schamanin')?.by !== targetActor?.uuid) return;
      notes.push(`${name('Melodie der Schamanin')}: ${L('only with a passed Geistesstärke test.', 'nur mit bestandener Probe auf Geistesstärke.')}`);
    }
  });

  // Stimme der Unterwelt: the syntax carries two effects per success, the parser keeps one
  P('Stimme der Unterwelt', {
    preDamage({side, ctx}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Stimme der Unterwelt') return;
      ctx.opposedEffects = [{type: 'impediment', value: 1, per: 1}, {type: 'mind', value: 1, per: 1}];
    }
  });

  // --- Totem der Lähmung: every totem holds a hunter fast once a round
  const totems = () => [...(groupEffect('§Totem der Lähmung')?.totems ?? [])].map(num);
  const setTotems = (list) => E.updateCombatEffects((effects) => [...effects.filter((e) => e.name !== '§Totem der Lähmung'), ...(list.length ? [{name: '§Totem der Lähmung', totems: list, value: list.length}] : [])]);
  P('Totem der Lähmung', {
    uses: () => ({id: 'totem', label: L('a totem rises', 'ein Totem entsteht'), cost: {hex: 1}, max: 9}),
    async react({id, notes}) {
      if (id !== 'totem') return;
      await setTotems([...totems(), jz() * 5]);
      notes.push(`${name('Totem der Lähmung')}: ${many(totems().length, 'Totem', L('totems', 'Totems'))} (${jz() * 5} ${L('LP, armour 0', 'Lep, Pw 0')}). ${L('At every round start each one takes 1 AP from a random hunter. The hunters strike it from their action panel.', 'Zu Beginn jeder Runde nimmt jedes einem zufälligen Jäger 1 Ap. Die Jäger schlagen von der Aktionsleiste aus darauf ein.')}`);
    }
  });
  P('§Totem der Lähmung', {
    async roundStart({actor, notes}) {
      if (!leadHunter(actor) || !totems().length) return;
      const hunters = T.hunters();
      if (!hunters.length) return;
      const held = [];
      for (let i = 0; i < totems().length; i++) {
        const victim = hunters[Math.floor(Math.random() * hunters.length)];
        held.push(`${label(victim)} −${await loseAp(victim, 1)} ${L('AP', 'Ap')}`);
      }
      notes.push(`${name('Totem der Lähmung')}: ${held.join(', ')}`);
    },
    actions: ({combat}) => (fight(combat) && totems().length
      ? {id: 'smash', label: `${L('your attack struck a totem: enter the damage', 'dein Angriff traf ein Totem: trage den Schaden ein')} (${totems().join(' / ')} ${L('LP', 'Lep')})`, cost: {}, input: {min: 1, max: 99}, hint: L('roll the attack as usual; a totem has armour 0 and does not defend itself', 'würfle den Angriff wie üblich; ein Totem hat Pw 0 und wehrt sich nicht')} : null),
    async act({id, value, notes}) {
      if (id !== 'smash' || !totems().length) return;
      const [first, ...rest] = totems();
      const left = first - Math.max(1, num(value));
      await setTotems(left > 0 ? [left, ...rest] : rest);
      notes.push(`${name('Totem der Lähmung')}: ${left > 0 ? `${left} ${L('LP left', 'Lep übrig')}` : L('a totem splinters.', 'ein Totem zersplittert.')}${left > 0 || rest.length ? '' : L(' None is left.', ' Keines ist mehr übrig.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Verzauberter Auenwald: every step may be the one that leads astray
  env('Verzauberter Auenwald', {note: () => L(`Verzauberter Auenwald: a hunter who wants to move rolls a Janus die first (action panel) – on a blank they lose 1 AP and stay where they are for this round. A group test on Mystisches Wissen (2 AP each, ${jz() * 3} successes) breaks the spell.`, `Verzauberter Auenwald: ein Jäger, der sich bewegen will, würfelt zuerst einen Januswürfel (Aktionsleiste) – bei der leeren Seite verliert er 1 Ap und bleibt in dieser Runde stehen. Eine Sammelprobe auf Mystisches Wissen (je 2 Ap, ${jz() * 3} Erfolge) bricht den Bann.`)});
  quest('Verzauberter Auenwald', {skill: 'Mystisches Wissen', need: () => jz() * 3, what: () => L('see through the spell', 'den Bann durchschauen'), done: () => L('The paths lie open again.', 'Die Wege liegen wieder offen.')});
  P('§Verzauberter Auenwald', {
    actions: ({actor, combat}) => (fight(combat) && running('Verzauberter Auenwald') && E.effectValue(actor, '§Verirrt') !== round(combat)
      ? {id: 'step', label: L('you want to move: the Janus die', 'du willst dich bewegen: der Januswürfel'), cost: {}} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'step') return;
      if (await api.janusBonus(1)) {
        notes.push(`${label(actor)}: ${L('finds the way – move as usual.', 'findet den Weg – bewege dich wie üblich.')}`);
        return;
      }
      await E.addEffect(actor, '§Verirrt', {value: round(combat)});
      notes.push(`${label(actor)}: ${L('loses the way', 'verliert die Orientierung')} – −${await loseAp(actor, 1)} ${L('AP, no movement this round; everything else as usual.', 'Ap, keine Bewegung in dieser Runde; alles andere wie üblich.')}`);
    }
  });
  P('§Verirrt', {});

  // --- Schattenpräsenz: ghosts keep coming until the place is hallowed
  env('Schattenpräsenz', {
    value: () => jz() * 2,
    note: (value) => L(`Schattenpräsenz: at every Ini 0 nightmare ghosts rise until ${value} mobs stand. A hunter can hallow the place (2 AP and 1 Blessing): one fewer from then on; at 0 the presence is banished. No more come once the creature it belongs to has fallen.`, `Schattenpräsenz: in jeder Ini 0 entstehen Albtraumgeister, bis ${value} Bandengegner stehen. Ein Jäger kann den Ort weihen (2 Ap und 1 Segnung): fortan einer weniger; bei 0 ist die Präsenz gebannt. Fällt die Kreatur, zu der sie gehört, kommen keine mehr.`)
  });
  P('§Schattenpräsenz', {
    async ini0({actor, notes}) {
      const effect = groupEffect('§Schattenpräsenz');
      if (!leadHunter(actor) || !effect) return;
      const owner = await byUuid(effect.by);
      if (owner && !alive(owner)) return;
      const standing = api.combatants().npcs.filter((m) => isMob(m) && alive(m)).length;
      const more = Math.max(0, num(effect.value) - standing);
      if (more > 0) notes.push(`${name('Schattenpräsenz')}: ${L(`place ${many(more, 'nightmare ghost', 'nightmare ghosts')} (${standing} mobs stand, the limit is ${num(effect.value)}).`, `stelle ${many(more, 'Albtraumgeist', 'Albtraumgeister')} auf (${standing} Bandengegner stehen, die Grenze ist ${num(effect.value)}).`)}`);
    },
    actions: ({combat}) => (fight(combat) && groupEffect('§Schattenpräsenz')
      ? {id: 'hallow', label: `${L('hallow the place', 'den Ort weihen')} (${num(groupEffect('§Schattenpräsenz').value)})`, cost: {ap: 2, segnungen: 1}} : null),
    async act({id, notes}) {
      const effect = groupEffect('§Schattenpräsenz');
      if (id !== 'hallow' || !effect) return;
      const to = num(effect.value) - 1;
      if (to < 1) {
        await end('Schattenpräsenz');
        notes.push(`${name('Schattenpräsenz')}: ${L('the presence is banished from this chamber.', 'die Präsenz ist aus dieser Kammer gebannt.')}`);
        return;
      }
      await setGroupEffect('§Schattenpräsenz', (e) => ({...e, value: to}));
      notes.push(`${name('Schattenpräsenz')}: ${L(`at most ${many(to, 'mob', 'mobs')} from now on.`, `fortan höchstens ${many(to, 'Bandengegner', 'Bandengegner')}.`)}`);
    }
  });

  // --- Ort des Unheils: Blessings burn (the damage is dealt by the sheet watcher above)
  env('Ort des Unheils', {
    note: () => L('Ort des Unheils: every Blessing a hunter spends, for whatever purpose, costs that hunter 2 mind damage (dealt automatically).', 'Ort des Unheils: jede Segnung, die ein Jäger ausgibt, ganz gleich wofür, kostet ihn 2 Geistschaden (wird automatisch zugefügt).'),
    start: () => api.combatants().hunters.forEach(remember)
  });
  P('§Ort des Unheils', {
    combatStart({actor}) {
      remember(actor);
    }
  });

  env('Macht der Katakomben', {note: () => L('Macht der Katakomben: whenever the mummy lord summons walking corpses here, 2 more mobs come for every Hex it spends. Other undead or ghosts may come in their place.', 'Macht der Katakomben: beschwört der Mumienfürst hier wandelnde Leichen, erscheinen pro ausgegebenem Hex 2 Bandengegner mehr. An ihrer Stelle können auch andere Untote oder Geister kommen.')});

  // --- Kraft der Bronzetafeln: a tablet held up takes the blow
  env('Kraft der Bronzetafeln', {note: () => L('Kraft der Bronzetafeln: a hunter who carries a bronze tablet (item "Bronzetafel") and is struck by the mummy\'s attack or power can hold it up (a button on the result card, 1 AP): the hunter is spared and the tablet crumbles.', 'Kraft der Bronzetafeln: ein Jäger, der eine Bronzetafel trägt (Gegenstand „Bronzetafel“) und vom Angriff oder einer Kraft der Mumie getroffen wird, kann sie hochhalten (Schaltfläche auf der Ergebniskarte, 1 Ap): er bleibt verschont, und die Tafel zerfällt.')});
  P('§Kraft der Bronzetafeln', {
    reactions: ({actor, summary, attackerActor}) => {
      const effect = groupEffect('§Kraft der Bronzetafeln');
      if (!effect || !A.isHunter(actor) || !isLeader(attackerActor) || !summary.hit || api.countItem(actor, 'Bronzetafel') < 1) return null;
      if (effect.by && effect.by !== attackerActor.uuid) return null;
      return {id: 'Bronzetafel', label: `${L('hold up a bronze tablet', 'eine Bronzetafel hochhalten')} (${api.countItem(actor, 'Bronzetafel')})`, cost: {ap: 1}, hint: L('you are spared; the tablet crumbles to dust', 'du bleibst verschont; die Tafel zerfällt zu Staub')};
    },
    async react({id, actor, reresolve}) {
      if (id !== 'Bronzetafel' || !(await api.consume(actor, 'Bronzetafel'))) return;
      await reresolve({successes: 0, spent: ['Bronzetafel'], note: `${name('Kraft der Bronzetafeln')}: ${L(`${label(actor)} is spared, a tablet crumbles`, `${label(actor)} bleibt verschont, eine Tafel zerfällt`)}`});
    }
  });

  // --- Feuerschalen: the darker it gets, the harder everything is
  const DARK = [0, -1, -3, -5];
  const bowlsOut = () => Math.max(0, Math.min(3, num(groupEffect('§Feuerschalen')?.value)));
  env('Feuerschalen', {note: () => L('Feuerschalen: three bowls burn. The shadow can put one out as an action (the GM\'s button in the action panel): −1 on all tests of the hunters with one out, −3 with two, −5 with all three. A hunter relights one with 2 AP and a success on Handwerken.', 'Feuerschalen: drei Schalen brennen. Der Schatten kann als Handlung eine löschen (Schaltfläche der HeXXenmeisterin in der Aktionsleiste): −1 auf alle Proben der Jäger bei einer erloschenen, −3 bei zweien, −5 bei allen dreien. Ein Jäger entzündet eine mit 2 Ap und einem Erfolg auf Handwerken neu.')});
  P('§Feuerschalen', {
    rollBonus: () => DARK[bowlsOut()],
    actions: ({combat}) => (fight(combat) && groupEffect('§Feuerschalen') ? [
      ...(bowlsOut() < 3 ? [{id: 'bowl:out', label: `${gm()}: ${L('the shadow puts a bowl out', 'der Schatten löscht eine Schale')} (${3 - bowlsOut()} ${L('burn', 'brennen')})`, cost: {}}] : []),
      ...(bowlsOut() > 0 ? [{id: 'bowl:light', label: `${L('relight a bowl', 'eine Schale neu entzünden')} (${bowlsOut()} ${L('out', 'erloschen')})`, cost: {ap: 2}, roll: 'Handwerken', hint: L('one success is enough; the darkness already weighs on the roll', 'ein Erfolg genügt; die Dunkelheit lastet bereits auf dem Wurf')}] : [])
    ] : null),
    async act({id, successes, notes}) {
      if (!groupEffect('§Feuerschalen')) return;
      if (id === 'bowl:out' && bowlsOut() < 3) {
        await setGroupEffect('§Feuerschalen', (e) => ({...e, value: bowlsOut() + 1}));
      } else if (id === 'bowl:light' && bowlsOut() > 0) {
        if (num(successes) < 1) {
          notes.push(`${name('Feuerschalen')}: ${L('the bowl stays dark.', 'die Schale bleibt dunkel.')}`);
          return;
        }
        await setGroupEffect('§Feuerschalen', (e) => ({...e, value: bowlsOut() - 1}));
      } else return;
      notes.push(`${name('Feuerschalen')}: ${many(3 - bowlsOut(), L('bowl burns', 'Schale brennt'), L('bowls burn', 'Schalen brennen'))} – ${DARK[bowlsOut()] ? `${DARK[bowlsOut()]} ${L('on all tests of the hunters', 'auf alle Proben der Jäger')}` : L('no penalty', 'kein Malus')}`);
    }
  });

  // --- Portachiavi and Exorzismus: keep the keepers alive while they pray the shadow down
  const keepers = () => Math.max(0, num(groupEffect('§Portachiavi')?.value));
  env('Portachiavi', {
    value: 3,
    note: (value) => L(`Portachiavi: ${value} keepers stand in the fight and do not defend themselves. A keeper with two or more ghosts bound to him at Ini 0 dies (the GM's button in the action panel).`, `Portachiavi: ${value} Schlüsselträger stehen im Kampf und wehren sich nicht. Ein Schlüsselträger, an den in Ini 0 zwei oder mehr Geister gebunden sind, stirbt (Schaltfläche der HeXXenmeisterin in der Aktionsleiste).`)
  });
  P('§Portachiavi', {
    ini0({actor, notes}) {
      if (!leadHunter(actor) || keepers() < 1) return;
      notes.push(`${name('Portachiavi')}: ${L('any keeper with two or more ghosts bound to him dies now.', 'jeder Schlüsselträger, an den zwei oder mehr Geister gebunden sind, stirbt jetzt.')}`);
    },
    actions: ({combat}) => (fight(combat) && keepers() > 0 ? {id: 'keeper', label: `${gm()}: ${L('a keeper dies', 'ein Schlüsselträger stirbt')} (${keepers()})`, cost: {}} : null),
    async act({id, notes}) {
      if (id !== 'keeper' || keepers() < 1) return;
      await setGroupEffect('§Portachiavi', (e) => ({...e, value: keepers() - 1}));
      notes.push(`${name('Portachiavi')}: ${many(keepers(), L('keeper is left', 'Schlüsselträger ist übrig'), L('keepers are left', 'Schlüsselträger sind übrig'))}.`);
    }
  });

  const banNeed = () => jz() * 5;
  const ban = async (points, notes) => {
    const effect = groupEffect('§Exorzismus');
    if (!effect || points < 1) return;
    const progress = num(effect.progress) + points;
    if (progress < banNeed()) {
      await setGroupEffect('§Exorzismus', (e) => ({...e, progress}));
      notes.push(`${name('Exorzismus')}: ${progress} / ${banNeed()} ${L('ban points', 'Bannpunkte')}`);
      return;
    }
    const shadow = await byUuid(effect.by);
    await end('Exorzismus');
    if (shadow && alive(shadow)) {
      await E.addEffect(shadow, '§Geisterfalle', {});
      const armour = num(shadow.system?.armorValue);
      if (isLeader(shadow) && armour > 0) {
        await shadow.update({'system.armorValue': 0});
        await E.addEffect(shadow, '§Schatten gebannt', {restore: {path: 'system.armorValue', delta: armour}});
      }
    }
    notes.push(`${name('Exorzismus')}: ${L(`the ban is complete. ${shadow ? label(shadow) : 'The shadow'} is not beaten, but it loses its ethereal body and has armour 0.`, `der Bann ist vollendet. ${shadow ? label(shadow) : 'Der Schatten'} ist nicht besiegt, verliert aber seinen Ätherischen Körper und hat Pw 0.`)}`);
  };
  env('Exorzismus', {note: () => L(`Exorzismus: at the end of every Ini 0 each living keeper adds 1 ban point; ${banNeed()} are needed. A hunter can add one too: 3 AP and a success on Akademisches Wissen or Mystisches Wissen. Once they are gathered, the shadow loses its ethereal body and its armour.`, `Exorzismus: am Ende jeder Ini 0 baut jeder lebende Schlüsselträger 1 Bannpunkt auf; ${banNeed()} sind nötig. Auch ein Jäger kann einen beisteuern: 3 Ap und ein Erfolg auf Akademisches Wissen oder Mystisches Wissen. Sind sie beisammen, verliert der Schatten seinen Ätherischen Körper und seinen Pw.`)});
  P('§Exorzismus', {
    async ini0({actor, notes}) {
      if (leadHunter(actor)) await ban(keepers(), notes);
    },
    actions: ({combat}) => (fight(combat) && groupEffect('§Exorzismus')
      ? {id: 'chant', label: `${L('carry the rite on', 'das Ritual weiterführen')} (${num(groupEffect('§Exorzismus').progress)} / ${banNeed()})`, cost: {ap: 3}, roll: ['Akademisches Wissen', 'Mystisches Wissen'], hint: L('one success adds a ban point', 'ein Erfolg bringt einen Bannpunkt')} : null),
    async act({id, successes, notes}) {
      if (id !== 'chant') return;
      if (num(successes) < 1) notes.push(`${name('Exorzismus')}: ${L('the words will not come.', 'die Worte wollen nicht kommen.')}`);
      else await ban(1, notes);
    }
  });
  P('§Schatten gebannt', {});
}
