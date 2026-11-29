/**
 * Zornige Gipfel – Regionalia Alpen (second edition): the Bergschütze with Robuster Schütze, the two profession
 * variants (Reisläufer, Patrizier), the gear of the mountains, the enemy powers that are new in the book, and
 * its environment effects.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Gulden are not on the sheet: Bestechung says what to pay.
 * - Albenmagie works once a round at Ini 0 instead of in everybody's own phase.
 * - The GM's moves in the environment effects are buttons in every hunter's action panel, marked "GM".
 * - Totems are struck with a normal attack roll; the hunter enters the damage.
 */
import {environmentTools} from './environments.mjs';
import {DE} from '../const.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const BOWS = ['Armbrüste', 'Armbrust', 'Bögen', 'Bogen'];
const RANGED = [...new Set([...DE.ranged, 'Bögen', 'Bogen'])];
const POLE = ['Stangenwaffen', 'Lanzen'];
const BLADES = ['Schwerter', 'Fechtwaffen', 'Säbel'];

export function registerRegionaliaAlpen(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, pain, groupEffect, setGroupEffect, jz, leadHunter, running, hasTrait, loseAp, quest, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const lep = (actor) => num(actor?.system?.health?.value);
  const buffer = (actor) => num(actor?.system?.power?.value);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const gm = () => L('GM', 'HeXXenmeisterin');
  const mind = (n) => L(`${n} mind damage`, `${n} Geistschaden`);
  const anyHunter = () => {
    const list = T.hunters();
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  };
  /** buffer life points as a price: what the buffer cannot pay costs 2 life points a point */
  const payBuffer = async (actor, n) => {
    const fromBuffer = Math.min(buffer(actor), Math.max(0, num(n)));
    const fromLife = (Math.max(0, num(n)) - fromBuffer) * 2;
    await actor.update({'system.power.value': buffer(actor) - fromBuffer, ...(fromLife ? {'system.health.value': Math.max(-11, lep(actor) - fromLife)} : {})});
    return [fromBuffer ? `−${fromBuffer} ${L('buffer LP', 'Puffer-Lep')}` : null, fromLife ? `−${fromLife} ${L('LP', 'Lep')}` : null].filter(Boolean).join(', ');
  };

  /* ------------------------------------------------------------------ */
  /*  Reisläufer and Patrizier                                            */
  /* ------------------------------------------------------------------ */

  P('Stangen-Klingen-Kombination', {
    async rolled({actor, ctx}) {
      if (!game.combat?.started || !(ctx.kind === 'attack' || (ctx.kind === 'defense' && !ctx.dodge))) return;
      const used = POLE.includes(ctx.name) ? 'pole' : (BLADES.includes(ctx.name) ? 'blade' : null);
      if (!used) return;
      const now = effectOf(actor, '§Stangen-Klingen') ?? {};
      await E.addEffect(actor, '§Stangen-Klingen', {pole: !!now.pole || used === 'pole', blade: !!now.blade || used === 'blade'});
    },
    async ini0({actor, notes}) {
      const now = effectOf(actor, '§Stangen-Klingen');
      if (!now) return;
      await E.removeEffect(actor, '§Stangen-Klingen');
      if (now.pole && now.blade) notes.push(`${label(actor)} – ${name('Stangen-Klingen-Kombination')}: +${await api.gainResource(actor, 'coups', 1)} Coup`);
    }
  });
  P('§Stangen-Klingen', {});

  P('Bestechung', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'bribe:human', label: L('a human mob deserts', 'ein menschlicher Bandengegner desertiert'), cost: {ap: 1}, needs: 'mob', hint: L('5 Gulden per mob level', '5 Gulden pro Bandenstufe')},
      {id: 'bribe:other', label: L('a mob that is not human gives way', 'ein nichtmenschlicher Bandengegner lässt sich kaufen'), cost: {ap: 1, ideen: 1}, needs: 'mob', hint: L('5 Gulden per mob level', '5 Gulden pro Bandenstufe')}
    ] : {id: 'bribe:keep', label: L('a human mob friend lost to a risky send stays', 'ein durch riskanten Einsatz verlorener menschlicher Bandenfreund bleibt'), cost: {}, hint: L('10 Gulden; yours or the targeted hunter\'s', '10 Gulden; deiner oder der des markierten Jägers')}),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('bribe:')) return;
      if (id === 'bribe:keep') {
        const who = hunterIn(targets) ?? actor;
        const group = (G.friends?.groups(who) ?? []).find((g) => num(g.lost) > 0);
        if (!group || !(await G.friends.revive(who, group.id, 1))) {
          notes.push(`${label(who)}: ${L('no mob friend was lost.', 'kein Bandenfreund ging verloren.')}`);
          return;
        }
        notes.push(`${label(who)}: ${G.friends.line(who)} – ${L('pay 10 Gulden.', 'zahle 10 Gulden.')}`);
        return;
      }
      const mob = (targets ?? []).find((m) => isMob(m) && alive(m));
      if (!mob) return;
      const price = Math.max(1, num(mob.system?.level)) * 5;
      const gone = await api.defeatMob(mob, {source: 'Bestechung', attackerActor: actor});
      notes.push(`${label(mob)}: ${gone ? L(`takes the money and leaves – pay ${price} Gulden.`, `nimmt das Geld und geht – zahle ${price} Gulden.`) : L('cannot be bought.', 'lässt sich nicht kaufen.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Bergschütze                                                         */
  /* ------------------------------------------------------------------ */

  const COVER = [['buffer', () => `2 ${L('buffer LP', 'Puffer-Lep')}`], ['ambition', () => `1 ${game.i18n.localize('HXA.resource.ambition')}`]];
  P('Schuss aus der Deckung', {
    postRoll({ctx, skillName, useEsprit}) {
      if (ctx.kind === 'attack' && BOWS.includes(skillName)) useEsprit('Schuss aus der Deckung');
    },
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'attack' || !BOWS.includes(ctx.name) || num(ctx.successes) < 5) return;
      await E.addEffect(actor, '§Schuss aus der Deckung', {value: E.effectValue(actor, '§Schuss aus der Deckung') + 1});
      notes.push(`${label(actor)} – ${name('Schuss aus der Deckung')}: ${L('2 buffer LP or 1 Ambition – choose in the action panel.', '2 Puffer-Lep oder 1 Ambition – wähle in der Aktionsleiste.')}`);
    }
  });
  P('§Schuss aus der Deckung', {
    actions: ({actor}) => (E.effectValue(actor, '§Schuss aus der Deckung') > 0 ? COVER.map(([key, word]) => ({id: `cover:${key}`, label: word(), cost: {}})) : null),
    async act({id, actor, notes}) {
      const left = E.effectValue(actor, '§Schuss aus der Deckung');
      if (!String(id).startsWith('cover:') || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Schuss aus der Deckung', {value: left - 1});
      else await E.removeEffect(actor, '§Schuss aus der Deckung');
      notes.push(id === 'cover:buffer'
        ? `${label(actor)}: +${await api.addBuffer(actor, 2)} ${L('buffer LP', 'Puffer-Lep')}`
        : `${label(actor)}: +${await api.gainResource(actor, 'ambition', 1)} ${game.i18n.localize('HXA.resource.ambition')}`);
    }
  });

  P('Widerstand gegen die Umwelt', {
    rollBonus: ({skillName}) => (skillName === 'Unempfindlichkeit' ? 2 : 0),
    actions: () => ({id: 'weather', label: L('you just took damage from the environment', 'du hast gerade Schaden durch die Umgebung erlitten'), cost: {}, hint: L('a blood die of it is taken back (never more than you lost)', 'ein Blutwürfel davon wird zurückgenommen (nie mehr, als du verloren hast)')}),
    async act({id, actor, notes}) {
      if (id !== 'weather') return;
      const back = await api.bloodDice(1);
      notes.push(`${label(actor)}: ${L('blood die', 'Blutwürfel')} ${back} – +${back > 0 ? await api.heal(actor, back) : 0} ${L('LP back.', 'Lep zurück.')}`);
    }
  });

  P('Robuster Schütze', {});
  P('Robust', {
    async combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Robust')}: +${await api.addBuffer(actor, 2)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });
  P('Armbrustparade', {
    rollBonus: ({mode, skillName}) => (mode === 'parry' && BOWS.includes(skillName) ? -1 : 0)
  });
  P('Konzentrierter Schuss', {
    attackerReactions: ({actor, ctx, summary}) => (A.isHunter(actor) && ctx.kind === 'attack' && BOWS.includes(ctx.name) && num(summary.attack) >= 1 && num(summary.attack) < 5
      ? {id: 'Konzentrierter Schuss', label: `${name('Konzentrierter Schuss')}: ${L(`5 successes for ${5 - num(summary.attack)} buffer LP`, `5 Erfolge für ${5 - num(summary.attack)} Puffer-Lep`)}`, cost: {}, hint: L('what the buffer cannot pay costs 2 LP a point', 'was der Puffer nicht decken kann, kostet 2 Lep pro Punkt')} : null),
    async react({id, actor, summary, reresolve}) {
      if (id !== 'Konzentrierter Schuss') return;
      const more = 5 - num(summary.attack);
      if (more < 1) return;
      const cost = await payBuffer(actor, more);
      await reresolve({successesDelta: more, spent: ['Konzentrierter Schuss'], note: `${name('Konzentrierter Schuss')}: +${more} ${L('successes', 'Erfolge')} (${cost})`});
    }
  });

  const WIN = [['coups', () => 'Coup'], ['ideen', () => L('Idea', 'Idee')]];
  P('Siegestreffer', {
    async enemyDefeated({actor, byDamage, notes}) {
      if (!byDamage || !game.combat?.started) return;
      await E.addEffect(actor, '§Siegestreffer', {value: E.effectValue(actor, '§Siegestreffer') + 1});
      notes.push(`${label(actor)} – ${name('Siegestreffer')}: ${L('5 buffer LP for 1 Coup or 1 Idea – action panel.', '5 Puffer-Lep für 1 Coup oder 1 Idee – Aktionsleiste.')}`);
    }
  });
  P('§Siegestreffer', {
    actions: ({actor}) => (E.effectValue(actor, '§Siegestreffer') > 0 ? [
      ...WIN.map(([key, word]) => ({id: `win:${key}`, label: `1 ${word()} ${L('for 5 buffer LP', 'für 5 Puffer-Lep')}`, cost: {}, hint: L('what the buffer cannot pay costs 2 LP a point', 'was der Puffer nicht decken kann, kostet 2 Lep pro Punkt')})),
      {id: 'win:none', label: L('let it pass', 'verzichten'), cost: {}}
    ] : null),
    async act({id, actor, notes}) {
      const left = E.effectValue(actor, '§Siegestreffer');
      if (!String(id).startsWith('win:') || left < 1) return;
      if (left > 1) await E.addEffect(actor, '§Siegestreffer', {value: left - 1});
      else await E.removeEffect(actor, '§Siegestreffer');
      const pick = WIN.find(([key]) => id === `win:${key}`);
      if (!pick) return;
      const cost = await payBuffer(actor, 5);
      notes.push(`${label(actor)}: ${cost}, +${await api.gainResource(actor, pick[0], 1)} ${pick[1]()}`);
    }
  });

  // --- Letztes Aufbäumen: ten buffer life points that hold below zero, at a price every Ini 0
  const offerStand = async (actor, notes, life = lep(actor)) => {
    if (life >= 0 || !game.combat?.started || api.isUsed(actor, 'Letztes Aufbäumen', 'combat')) return;
    await api.once(actor, 'Letztes Aufbäumen', 'combat');
    await E.addEffect(actor, '§Aufbäumen möglich', {});
    notes.push(`${label(actor)} – ${name('Letztes Aufbäumen')}: ${L('below 0 LP for the first time in this fight – decide in the action panel.', 'zum ersten Mal in diesem Kampf unter 0 Lep – entscheide in der Aktionsleiste.')}`);
  };
  P('Letztes Aufbäumen', {
    async postDamage({side, actor, result, notes}) {
      if (side === 'target') await offerStand(actor, notes, Math.min(lep(actor), num(result?.target?.lep ?? lep(actor))));
    },
    async ini0({actor, notes}) {
      await offerStand(actor, notes);
    }
  });
  P('§Aufbäumen möglich', {
    actions: () => [
      {id: 'rear:yes', label: L('rear up: 10 buffer LP that hold below 0', 'aufbäumen: 10 Puffer-Lep, die auch unter 0 halten'), cost: {}, hint: L('from now on you lose an elixir die of buffer LP or LP at every Ini 0, until the fight ends', 'fortan verlierst du in jeder Ini 0 Elixierwürfel Puffer-Lep bzw. Lep, bis der Kampf endet')},
      {id: 'rear:no', label: L('let it pass', 'verzichten'), cost: {}}
    ],
    async act({id, actor, notes}) {
      if (!String(id).startsWith('rear:') || !E.hasEffect(actor, '§Aufbäumen möglich')) return;
      await E.removeEffect(actor, '§Aufbäumen möglich');
      if (id !== 'rear:yes') return;
      await E.addEffect(actor, '§Letztes Aufbäumen', {});
      await actor.update({'system.power.value': 10});
      notes.push(`${label(actor)}: ${L('10 buffer LP. They do not lapse below 0.', '10 Puffer-Lep. Sie verfallen unter 0 nicht.')}`);
    }
  });
  P('§Letztes Aufbäumen', {
    async ini0({actor, notes}) {
      const toll = await api.elixirDice(1);
      const r = await api.damage(actor, toll, {type: 'pain'});
      notes.push(`${label(actor)} – ${name('Letztes Aufbäumen')}: ${L('elixir die', 'Elixierwürfel')} ${toll} – ${[r?.bufferLost ? `−${r.bufferLost} ${L('buffer LP', 'Puffer-Lep')}` : null, r?.lepLost ? `−${r.lepLost} ${L('LP', 'Lep')}` : null].filter(Boolean).join(', ') || '0'}`);
    }
  });

  P('Verzweifelte Standhaftigkeit', {
    actions: ({actor, combat}) => (fight(combat) && buffer(actor) > 0 ? [
      {id: 'hold:bound', label: L(`all ${buffer(actor)} buffer LP: ${buffer(actor) * 2} damage to an enemy bound to you`, `alle ${buffer(actor)} Puffer-Lep: ${buffer(actor) * 2} Schaden an einem an dich gebundenen Gegner`), cost: {ap: 1}, needs: 'npc'},
      {id: 'hold:far', label: L(`all ${buffer(actor)} buffer LP: ${buffer(actor)} damage to an enemy at a distance`, `alle ${buffer(actor)} Puffer-Lep: ${buffer(actor)} Schaden an einem Gegner auf Distanz`), cost: {ap: 1}, needs: 'npc'}
    ] : null),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('hold:')) return;
      const foe = (targets ?? []).find((a) => isNpc(a) && alive(a));
      const given = buffer(actor);
      if (!foe || given < 1) return;
      await actor.update({'system.power.value': 0});
      const dmg = id === 'hold:bound' ? given * 2 : given;
      await api.damage(foe, dmg, {type: 'normal', ignoreArmor: true, source: actor});
      notes.push(`${label(actor)}: −${given} ${L('buffer LP', 'Puffer-Lep')} – ${label(foe)}: ${dmg} ${L('damage', 'Schaden')}`);
    }
  });

  P('Robuste Schnelligkeit', {});
  P('Robuste Intuition', {});
  P('Robuste Erinnerung', {
    async combatStart({actor, notes}) {
      const kept = E.effectValue(actor, '§Robuste Erinnerung');
      if (!E.hasEffect(actor, '§Robuste Erinnerung')) return;
      await E.removeEffect(actor, '§Robuste Erinnerung');
      if (kept > 0) notes.push(`${label(actor)} – ${name('Robuste Erinnerung')}: +${await api.addBuffer(actor, Math.ceil(kept / 2))} ${L('buffer LP', 'Puffer-Lep')}`);
    },
    async combatEnd({actor, notes}) {
      const now = buffer(actor);
      if (now < 1) return;
      await E.addEffect(actor, '§Robuste Erinnerung', {value: now, keep: true});
      notes.push(`${label(actor)} – ${name('Robuste Erinnerung')}: ${now} ${L('buffer LP remembered; half of them come back when the next fight starts.', 'Puffer-Lep gemerkt; die Hälfte kehrt zu Beginn des nächsten Kampfes zurück.')}`);
    }
  });
  P('§Robuste Erinnerung', {});

  const bowAp = (actor) => num([...(actor?.items ?? [])].find((i) => BOWS.includes(i.name))?.system?.ap);
  P('Robuster Schuss', {
    async rolled({actor, ctx, notes}) {
      if (!game.combat?.started || ctx.kind !== 'attack' || !BOWS.includes(ctx.name) || num(ctx.successes) < 5) return;
      await E.addEffect(actor, '§Robuster Schuss', {});
      notes.push(`${label(actor)} – ${name('Robuster Schuss')}: ${L('5 buffer LP buy another shot for 1 AP right now – action panel.', '5 Puffer-Lep erkaufen sofort einen weiteren Schuss für 1 Ap – Aktionsleiste.')}`);
    }
  });
  P('§Robuster Schuss', {
    actions: ({combat}) => (fight(combat) ? {id: 'again', label: L('5 buffer LP: shoot again for 1 AP', '5 Puffer-Lep: noch einmal für 1 Ap schießen'), cost: {}, hint: L('never more than 3 attacks a round; what the buffer cannot pay costs 2 LP a point', 'nie mehr als 3 Angriffe pro Runde; was der Puffer nicht decken kann, kostet 2 Lep pro Punkt')} : null),
    async act({id, actor, notes}) {
      if (id !== 'again' || !E.hasEffect(actor, '§Robuster Schuss')) return;
      await E.removeEffect(actor, '§Robuster Schuss');
      const cost = await payBuffer(actor, 5);
      // the shot is rolled from the sheet at its usual price: hand back what it costs beyond 1 AP
      const back = Math.max(0, bowAp(actor) - 1);
      if (back > 0) await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + back});
      notes.push(`${label(actor)}: ${cost}${back > 0 ? `, +${back} ${L('AP in advance', 'Ap im Voraus')}` : ''} – ${L('roll the crossbow attack now.', 'würfle jetzt den Armbrustangriff.')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Robuster Schuss');
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Gear                                                                */
  /* ------------------------------------------------------------------ */

  P('Kurzgewehr', {
    reactions: ({actor, summary}) => (A.isHunter(actor) && summary.hit && summary.defended && POLE.includes(summary.defenseName) && num(summary.defense) < 1 && res(actor, 'coups') > 0
      ? {id: 'Kurzgewehr', label: `${name('Kurzgewehr')}: ${L('the parry counts 2 successes after all', 'die Parade zählt doch 2 Erfolge')}`, cost: {coups: 1}} : null),
    async react({id, summary, reresolve}) {
      if (id !== 'Kurzgewehr') return;
      await reresolve({successesDelta: -Math.min(2, num(summary.attack)), spent: ['Kurzgewehr'], note: `${name('Kurzgewehr')}: ${L('2 parry successes', '2 Paradeerfolge')}`});
    }
  });
  P('Grubenlampe', {});
  P('Saumtier', {});
  P('Tarnkappe', {
    actions: ({actor, combat}) => ({id: 'cloak', label: E.hasEffect(actor, '§Tarnkappe') ? L('take it off', 'ablegen') : L('put it on', 'anlegen'), cost: fight(combat) ? {ap: 1} : {}, hint: L('worn: +3 on Heimlichkeit, −2 on every other skill', 'getragen: +3 auf Heimlichkeit, −2 auf jede andere Fertigkeit')}),
    async act({id, actor, notes}) {
      if (id !== 'cloak') return;
      if (E.hasEffect(actor, '§Tarnkappe')) await E.removeEffect(actor, '§Tarnkappe');
      else await E.addEffect(actor, '§Tarnkappe', {keep: true});
      notes.push(`${label(actor)}: ${E.hasEffect(actor, '§Tarnkappe') ? L('wears the cloak.', 'trägt die Tarnkappe.') : L('has taken the cloak off.', 'hat die Tarnkappe abgelegt.')}`);
    }
  });
  P('§Tarnkappe', {
    rollBonus: ({skillName}) => (skillName === 'Heimlichkeit' ? 3 : (skillName ? -2 : 0))
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy traits and powers                                             */
  /* ------------------------------------------------------------------ */

  P('Chamäleon', {
    async combatStart() {
      if (!groupEffect('§Chamäleon')) await E.addCombatEffect({name: '§Chamäleon'});
    }
  });
  P('§Chamäleon', {
    rollBonus: ({mode, target, skillName}) => (mode === 'attack' && target && hasTrait(target, 'Chamäleon') ? (RANGED.includes(skillName) ? -4 : -2) : 0)
  });

  P('Fluch der Blitze', {
    uses: () => ({id: 'bolt', label: L('mark the targeted hunter for lightning', 'den markierten Jäger für Blitze zeichnen'), cost: {hex: 1}, max: 9}),
    async react({id, actor, targets, combat, notes}) {
      if (id !== 'bolt') return;
      const hunter = hunterIn(targets);
      if (!hunter) {
        notes.push(`${name('Fluch der Blitze')}: ${L('target a hunter first.', 'markiere zuerst einen Jäger.')}`);
        return;
      }
      for (const other of api.combatants().hunters) if (effectOf(other, '§Fluch der Blitze')?.by === actor.uuid) await E.removeEffect(other, '§Fluch der Blitze');
      await E.addEffect(hunter, '§Fluch der Blitze', {by: actor.uuid, value: round(combat)});
      notes.push(`${name('Fluch der Blitze')}: ${L(`${label(hunter)} draws lightning. From the next round on, ${label(actor)} may make one lightning attack against them each round as a free action.`, `${label(hunter)} zieht Blitze an. Ab der nächsten Runde darf ${label(actor)} pro Runde einen Blitzangriff gegen ihn als freie Handlung ausführen.`)}`);
    }
  });
  P('§Fluch der Blitze', {
    async roundStart({actor, notes}) {
      const curse = effectOf(actor, '§Fluch der Blitze');
      const caster = curse ? await T.byUuid(curse.by) : null;
      if (!caster || !alive(caster)) {
        await E.removeEffect(actor, '§Fluch der Blitze');
        return;
      }
      notes.push(`${name('Fluch der Blitze')}: ${L(`${label(caster)} has a free lightning attack against ${label(actor)} this round.`, `${label(caster)} hat in dieser Runde einen freien Blitzangriff gegen ${label(actor)}.`)}`);
    }
  });

  P('Hagel', {
    uses: () => ({id: 'hail', label: L('hail on the targeted hunter', 'Hagel auf den markierten Jäger'), cost: {hex: 1}, max: 5, hint: L('a blood die of pain damage for every point their armour is below 4', 'ein Blutwürfel Schmerzschaden für jeden Punkt, den sein Pw unter 4 liegt')}),
    async react({id, targets, notes}) {
      if (id !== 'hail') return;
      const hunter = hunterIn(targets);
      if (!hunter) {
        notes.push(`${name('Hagel')}: ${L('target a hunter first.', 'markiere zuerst einen Jäger.')}`);
        return;
      }
      const dice = Math.max(0, 4 - num(A.readTarget(hunter).armor));
      const dmg = dice > 0 ? await api.bloodDice(dice) : 0;
      if (dmg > 0) await api.damage(hunter, dmg, {type: 'pain'});
      notes.push(`${name('Hagel')}: ${label(hunter)} – ${many(dice, L('blood die', 'Blutwürfel'), L('blood dice', 'Blutwürfel'))}, ${pain(dmg)}`);
    }
  });

  // --- Totem des Zorns: every totem strikes a hunter at Ini 0
  const totems = () => [...(groupEffect('§Totem des Zorns')?.totems ?? [])].map(num);
  const setTotems = (list) => E.updateCombatEffects((effects) => [...effects.filter((e) => e.name !== '§Totem des Zorns'), ...(list.length ? [{name: '§Totem des Zorns', totems: list, value: list.length}] : [])]);
  P('Totem des Zorns', {
    uses: () => ({id: 'wrath', label: L('a totem rises', 'ein Totem entsteht'), cost: {hex: 1}, max: 9}),
    async react({id, notes}) {
      if (id !== 'wrath') return;
      await setTotems([...totems(), jz() * 5]);
      notes.push(`${name('Totem des Zorns')}: ${many(totems().length, 'Totem', L('totems', 'Totems'))} (${jz() * 5} ${L('LP, armour 0', 'Lep, Pw 0')}). ${L('At every Ini 0 each one deals 3 pain damage to a random hunter. The hunters strike it from their action panel.', 'In jeder Ini 0 fügt jedes einem zufälligen Jäger 3 Schmerzschaden zu. Die Jäger schlagen von der Aktionsleiste aus darauf ein.')}`);
    }
  });
  P('§Totem des Zorns', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !totems().length) return;
      const struck = [];
      for (let i = 0; i < totems().length; i++) {
        const victim = anyHunter();
        if (!victim) break;
        await api.damage(victim, 3, {type: 'pain'});
        struck.push(label(victim));
      }
      if (struck.length) notes.push(`${name('Totem des Zorns')}: ${pain(3)} – ${struck.join(', ')}`);
    },
    actions: ({combat}) => (fight(combat) && totems().length
      ? {id: 'shatter', label: `${L('your attack struck a totem: enter the damage', 'dein Angriff traf ein Totem: trage den Schaden ein')} (${totems().join(' / ')} ${L('LP', 'Lep')})`, cost: {}, input: {min: 1, max: 99}, hint: L('roll the attack as usual; a totem has armour 0 and does not defend itself', 'würfle den Angriff wie üblich; ein Totem hat Pw 0 und wehrt sich nicht')} : null),
    async act({id, value, notes}) {
      if (id !== 'shatter' || !totems().length) return;
      const [first, ...rest] = totems();
      const left = first - Math.max(1, num(value));
      await setTotems(left > 0 ? [left, ...rest] : rest);
      notes.push(`${name('Totem des Zorns')}: ${left > 0 ? `${left} ${L('LP left', 'Lep übrig')}` : L('a totem splinters.', 'ein Totem zersplittert.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Albenmagie: magic for those who can hold it, pain for those who cannot
  const alb = (actor) => /alb/i.test(`${actor?.name ?? ''} ${actor?.system?.strategy ?? ''}`);
  const makesHex = (actor) => A.npcProfile(actor).traits.some((tr) => /^hex-/i.test(String(tr.name ?? '')));
  env('Albenmagie', {note: () => L('Albenmagie: at every Ini 0 each alb with a trait that makes Hex gains 1 Hex; each hunter who holds Quintessence gains 1, and each hunter who holds none takes a blood die of mind damage.', 'Albenmagie: in jeder Ini 0 erhält jeder Alb mit einer Eigenschaft, die Hex erzeugt, 1 Hex; jeder Jäger, der Quintessenz hält, erhält 1 dazu, und jeder Jäger ohne Quintessenz erleidet einen Blutwürfel Geistschaden.')});
  P('§Albenmagie', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Albenmagie')) return;
      const lines = [];
      for (const hunter of T.hunters()) {
        if (res(hunter, 'quintessenz') > 0) {
          lines.push(`${label(hunter)} +${await api.gainResource(hunter, 'quintessenz', 1)} ${game.i18n.localize('HXA.resource.quintessenz')}`);
        } else {
          const dmg = await api.bloodDice(1);
          if (dmg > 0) await api.damage(hunter, dmg, {type: 'mind'});
          lines.push(`${label(hunter)} ${mind(dmg)}`);
        }
      }
      for (const foe of api.combatants().npcs.filter((n) => isLeader(n) && alive(n) && alb(n) && makesHex(n))) {
        await api.gainHex(foe, 1);
        lines.push(`${label(foe)} +1 Hex`);
      }
      if (lines.length) notes.push(`${name('Albenmagie')}: ${lines.join(', ')}`);
    }
  });

  env('Nest', {note: () => L(`Nest: once a round its owner may summon as a free action (the Hex are still paid). A group test on Praktisches Wissen (2 AP each, ${jz() * 4} successes) destroys the nest.`, `Nest: einmal pro Runde darf der Besitzer als freie Handlung beschwören (die Hex werden trotzdem bezahlt). Eine Sammelprobe auf Praktisches Wissen (je 2 Ap, ${jz() * 4} Erfolge) zerstört das Nest.`)});
  quest('Nest', {skill: 'Praktisches Wissen', need: () => jz() * 4, what: () => L('destroy the nest', 'das Nest zerstören'), done: () => L('The brood is no more.', 'Die Brut ist vernichtet.')});

  // --- Gestank: a penalty that fades, or a round of holding one's breath
  const stench = () => Math.max(0, num(groupEffect('§Gestank')?.value));
  const braving = (actor) => E.effectValue(actor, '§Gestank ertragen') === round();
  env('Gestank', {
    value: 5,
    note: (value) => L(`Gestank: stench level ${value} – every hunter is at −${value} on all tests, or shrugs the penalty off for a round and takes an elixir die of mind damage (action panel). The level drops by 1 at every Ini 0.`, `Gestank: Gestankstufe ${value} – jeder Jäger hat −${value} auf alle Proben oder ignoriert den Malus für eine Runde und erleidet einen Elixierwürfel Geistschaden (Aktionsleiste). Die Stufe sinkt in jeder Ini 0 um 1.`)
  });
  P('§Gestank', {
    rollBonus: ({actor}) => (stench() > 0 && !braving(actor) ? -stench() : 0),
    actions: ({actor, combat}) => (fight(combat) && stench() > 0 && !braving(actor)
      ? {id: 'brave', label: `${L('ignore the stench this round', 'den Gestank in dieser Runde ignorieren')} (−${stench()})`, cost: {}, hint: L('an elixir die of mind damage', 'ein Elixierwürfel Geistschaden')} : null),
    async act({id, actor, combat, notes}) {
      if (id !== 'brave' || braving(actor)) return;
      const dmg = await api.elixirDice(1);
      await E.addEffect(actor, '§Gestank ertragen', {value: round(combat)});
      await api.damage(actor, dmg, {type: 'mind'});
      notes.push(`${label(actor)}: ${mind(dmg)} – ${L('no penalty from the stench this round.', 'kein Malus durch den Gestank in dieser Runde.')}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Gestank')) return;
      if (stench() <= 1) {
        await T.end('Gestank', false);
        notes.push(`${name('Gestank')}: ${L('the air clears.', 'die Luft wird wieder klar.')}`);
        return;
      }
      await setGroupEffect('§Gestank', (e) => ({...e, value: stench() - 1}));
      notes.push(`${name('Gestank')}: ${L('level', 'Stufe')} ${stench()}`);
    }
  });
  P('§Gestank ertragen', {});

  env('Gewitter', {note: () => L('Gewitter: at every Ini 0 a Janus die is rolled; on its symbol lightning strikes a random hunter for 2 blood dice of pain damage.', 'Gewitter: in jeder Ini 0 wird ein Januswürfel geworfen; bei seinem Symbol trifft ein Blitz einen zufälligen Jäger mit 2 Blutwürfeln Schmerzschaden.')});
  P('§Gewitter', {
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Gewitter')) return;
      if (!(await api.janusBonus(1))) {
        notes.push(`${name('Gewitter')}: ${L('thunder, but no strike.', 'Donner, aber kein Einschlag.')}`);
        return;
      }
      const victim = anyHunter();
      if (!victim) return;
      const dmg = await api.bloodDice(2);
      if (dmg > 0) await api.damage(victim, dmg, {type: 'pain'});
      notes.push(`${name('Gewitter')}: ${L('lightning strikes', 'ein Blitz trifft')} ${label(victim)} – ${pain(dmg)}`);
    }
  });

  // --- Höhlensystem: a leader slips into a tunnel and comes back first
  env('Höhlensystem', {note: () => L('Höhlensystem: with an action a leader breaks away and vanishes into a tunnel for the rest of the round (the GM\'s button in the action panel, with the leader targeted). At the start of the next round it stands free again, acts first and has +1 on all its tests that round.', 'Höhlensystem: mit einer Handlung löst sich ein Anführer und verschwindet für den Rest der Runde in einem Tunnel (Schaltfläche der HeXXenmeisterin in der Aktionsleiste, der Anführer markiert). Zu Beginn der nächsten Runde steht er wieder frei, handelt als Erster und hat in dieser Runde +1 auf alle Proben.')});
  P('§Höhlensystem', {
    actions: ({combat}) => (fight(combat) && groupEffect('§Höhlensystem') ? {id: 'tunnel', label: `${gm()}: ${L('the targeted leader vanishes into a tunnel', 'der markierte Anführer verschwindet in einem Tunnel')}`, cost: {}, needs: 'npc'} : null),
    async act({id, targets, combat, notes}) {
      if (id !== 'tunnel') return;
      const foe = (targets ?? []).find((a) => isLeader(a) && alive(a) && !E.hasEffect(a, '§Im Tunnel'));
      if (!foe) return;
      await E.removeEffect(foe, '§Aus dem Tunnel');
      await E.addEffect(foe, '§Im Tunnel', {value: round(combat)});
      notes.push(`${name('Höhlensystem')}: ${label(foe)} ${L('is gone until the next round starts – no attacks against it.', 'ist bis zum Beginn der nächsten Runde verschwunden – keine Angriffe gegen ihn.')}`);
    },
    async roundStart({actor, combat, notes}) {
      if (!leadHunter(actor)) return;
      for (const foe of api.combatants().npcs.filter((n) => isLeader(n) && E.hasEffect(n, '§Im Tunnel'))) {
        await E.removeEffect(foe, '§Im Tunnel');
        await E.addEffect(foe, '§Aus dem Tunnel', {value: round(combat)});
        notes.push(`${name('Höhlensystem')}: ${label(foe)} ${L('is back, stands free, acts first this round and has +1 on all its tests.', 'ist zurück, steht frei, handelt in dieser Runde als Erster und hat +1 auf alle Proben.')}`);
      }
    }
  });
  P('§Im Tunnel', {});
  P('§Aus dem Tunnel', {
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || !['attack', 'opposed'].includes(ctx.kind) || E.effectValue(actor, '§Aus dem Tunnel') !== round()) return;
      ctx.extra ??= {};
      if (ctx.extra.tunnel === undefined) ctx.extra.tunnel = (await api.hexxenPool(1)).successes;
      attack.successes = num(attack.successes) + num(ctx.extra.tunnel);
      notes.push(`${name('Höhlensystem')}: +1 ${L('die', 'Würfel')}, +${num(ctx.extra.tunnel)} ${L('successes', 'Erfolge')}`);
    }
  });

  // --- the adventures
  env('Gefangener Riese', {note: () => L('Gefangener Riese: the giant is chained until round 3 starts; it can be attacked, but does not attack. Once free it has only 1 action against the hunters: in each of its phases it takes a mob out of the fight, or deals 10 damage to the chieftain when no mob is left. Only when no other enemy stands does it use both actions. The quake here hurts the enemies too: at Ini 0 every mob loses 1 LP and every leader 2 (by hand; not the giant).', 'Gefangener Riese: der Riese ist bis zum Beginn von Runde 3 gefesselt; er kann angegriffen werden, greift aber nicht an. Befreit hat er gegen die Jäger nur 1 Handlung: in jeder seiner Phasen nimmt er einen Bandengegner aus dem Kampf oder fügt dem Stammesführer 10 Schaden zu, wenn keiner mehr da ist. Erst wenn kein anderer Gegner mehr steht, nutzt er beide Handlungen. Das Beben trifft hier auch die Gegner: in Ini 0 verliert jeder Bandengegner 1 Lep und jeder Anführer 2 (von Hand; nicht der Riese).')});
  P('§Gefangener Riese', {
    roundStart({actor, combat, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Gefangener Riese') || round(combat) !== 3) return;
      notes.push(`${name('Gefangener Riese')}: ${L('the chains burst – the giant is free.', 'die Ketten bersten – der Riese ist frei.')}`);
    }
  });

  const georg = () => num(groupEffect('§Georg in Gefahr')?.value);
  const hitGeorg = async (notes) => {
    if (!groupEffect('§Georg in Gefahr') || georg() >= 5) return;
    await setGroupEffect('§Georg in Gefahr', (e) => ({...e, value: georg() + 1}));
    notes.push(georg() >= 5
      ? `${name('Georg in Gefahr')}: ${L('the fifth attack strikes Georg down. After the fight a hunter needs 2 successes on Erste Hilfe, or he dies.', 'der fünfte Angriff schlägt Georg nieder. Nach dem Kampf braucht ein Jäger 2 Erfolge auf Erste Hilfe, sonst stirbt er.')}`
      : `${name('Georg in Gefahr')}: ${many(georg(), L('attack', 'Angriff'), L('attacks', 'Angriffe'))} ${L('of 5', 'von 5')}`);
  };
  env('Georg in Gefahr', {note: () => L('Georg in Gefahr: Georg stands in the fight and enemies can bind to him. An enemy bound to him can give up an action to attack him (the GM\'s button in the action panel). The fifth attack strikes him down.', 'Georg in Gefahr: Georg steht im Kampf, und Gegner können sich an ihn binden. Ein an ihn gebundener Gegner kann eine Handlung opfern, um ihn anzugreifen (Schaltfläche der HeXXenmeisterin in der Aktionsleiste). Der fünfte Angriff schlägt ihn nieder.')});
  P('§Georg in Gefahr', {
    actions: ({combat}) => (fight(combat) && groupEffect('§Georg in Gefahr') && georg() < 5 ? {id: 'georg', label: `${gm()}: ${L('an enemy bound to Georg attacks him', 'ein an Georg gebundener Gegner greift ihn an')} (${georg()} / 5)`, cost: {}} : null),
    async act({id, notes}) {
      if (id === 'georg') await hitGeorg(notes);
    }
  });
  env('Ein Messer an der Kehle', {
    note: () => L('Ein Messer an der Kehle: before round 2 a mercenary appears with Georg as his hostage, bound to him, and attacks him at once. From then on Georg in Gefahr applies.', 'Ein Messer an der Kehle: vor Runde 2 erscheint ein Söldner mit Georg als Geisel, an ihn gebunden, und greift ihn sofort an. Von da an gilt Georg in Gefahr.')
  });
  P('§Ein Messer an der Kehle', {
    async roundStart({actor, combat, notes}) {
      if (!leadHunter(actor) || !groupEffect('§Ein Messer an der Kehle') || round(combat) !== 2) return;
      notes.push(`${name('Ein Messer an der Kehle')}: ${L('place the mercenary and Georg; he acts in his own phase as well.', 'stelle den Söldner und Georg auf; er handelt außerdem in seiner eigenen Phase.')}`);
      if (!running('Georg in Gefahr')) await env.start('Georg in Gefahr', notes, {text: 'Georg in Gefahr'});
      await hitGeorg(notes);
    }
  });

  // --- Die Lieferung schützen: an AP for the column, or the dice decide
  const convoy = () => groupEffect('§Die Lieferung schützen');
  env('Die Lieferung schützen', {
    note: () => L('Die Lieferung schützen: 8 carters and 4 carts. In their phase each hunter may give up 1 AP to defend the column (action panel). At Ini 0 a HeXXen die is rolled for every hunter who did not: a raven kills a carter, an esprit star costs a cart.', 'Die Lieferung schützen: 8 Fuhrleute und 4 Karren. In seiner Phase kann jeder Jäger auf 1 Ap verzichten, um die Kolonne zu verteidigen (Aktionsleiste). In Ini 0 wird für jeden Jäger, der das nicht tat, ein HeXXenwürfel geworfen: ein Rabe tötet einen Fuhrmann, ein Espritstern kostet einen Karren.'),
    start: () => setGroupEffect('§Die Lieferung schützen', (e) => ({...e, carters: 8, carts: 4, guards: []}))
  });
  P('§Die Lieferung schützen', {
    actions: ({actor, combat}) => (fight(combat) && convoy() && !(convoy().guards ?? []).includes(actor.uuid)
      ? {id: 'guard', label: L('defend the column this round', 'die Kolonne in dieser Runde verteidigen'), cost: {ap: 1}} : null),
    async act({id, actor, notes}) {
      if (id !== 'guard' || !convoy() || (convoy().guards ?? []).includes(actor.uuid)) return;
      await setGroupEffect('§Die Lieferung schützen', (e) => ({...e, guards: [...(e.guards ?? []), actor.uuid]}));
      notes.push(`${label(actor)}: ${L('stands by the carts.', 'steht bei den Karren.')}`);
    },
    async ini0({actor, notes}) {
      if (!leadHunter(actor) || !convoy()) return;
      let carters = num(convoy().carters);
      let carts = num(convoy().carts);
      const lines = [];
      for (const hunter of T.hunters().filter((h) => !(convoy().guards ?? []).includes(h.uuid))) {
        const face = await api.hexxenDie();
        if (face === 'raven' && carters > 0) {
          carters -= 1;
          lines.push(`${label(hunter)}: ${L('a carter dies', 'ein Fuhrmann stirbt')}`);
        } else if (face === 'esprit' && carts > 0) {
          carts -= 1;
          lines.push(`${label(hunter)}: ${L('a cart is lost', 'ein Karren geht verloren')}`);
        }
      }
      await setGroupEffect('§Die Lieferung schützen', (e) => ({...e, carters, carts, guards: []}));
      notes.push(`${name('Die Lieferung schützen')}: ${lines.join(', ') || L('nothing happens', 'nichts geschieht')} – ${many(carters, L('carter', 'Fuhrmann'), L('carters', 'Fuhrleute'))}, ${many(carts, L('cart', 'Karren'), L('carts', 'Karren'))}`);
    }
  });

  env('Wildes Gemetzel', {note: () => L('Wildes Gemetzel: three sides fight each other. In its phase a mob may attack the hunters or take an enemy mob of another side out of the fight whose level is not above its own. The seneschal gives up one action every round to remove an enemy mob of any level; only when none is left does it use all its actions against the hunters. Mob friends of the hunters cannot be removed this way.', 'Wildes Gemetzel: drei Parteien bekämpfen einander. In seiner Phase kann ein Bandengegner die Jäger angreifen oder einen verfeindeten Bandengegner einer anderen Partei aus dem Kampf nehmen, dessen Stufe die eigene nicht übersteigt. Der Truchsess verzichtet in jeder Runde auf eine Handlung und entfernt dafür einen verfeindeten Bandengegner beliebiger Stufe; erst wenn keiner mehr da ist, setzt er alle Handlungen gegen die Jäger ein. Bandenfreunde der Jäger können so nicht entfernt werden.')});
}
