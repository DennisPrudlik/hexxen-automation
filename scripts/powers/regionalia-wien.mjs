/**
 * Kaisergambit – Regionalia Wien (second edition): the Höfling, the enemy powers that are new in the book, and
 * the environment effects of its adventures.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Ehrenduell against a creature that is not human-like: the leader's level comes off the hunter's successes
 *   (as elsewhere in the module); one success left is enough. Who is bound to whom stays with the table.
 * - Titles, bribes and money (Titel und Wissen, Fluch des Goldes) are named, not counted.
 * - Gehstock des Tanzmeisters rolls the number of knocks; the GM may always pick another one.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerRegionaliaWien(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, jz, leadHunter, byUuid, env} = T;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const hunterIn = (targets, not = null) => (targets ?? []).find((a) => A.isHunter(a) && a.uuid !== not?.uuid);
  const leaderIn = (targets) => (targets ?? []).find((a) => isLeader(a) && alive(a));
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;

  /* ------------------------------------------------------------------ */
  /*  Höfling                                                             */
  /* ------------------------------------------------------------------ */

  async function duel(actor, foe, notes) {
    await E.addEffect(foe, '§Ehrenduell', {by: actor.uuid});
    const to = await api.addInfluence(foe, 'penaltyLevel', 5);
    notes.push(`${label(foe)} ${L('drops every bond and is bound to', 'löst alle Bindungen und ist an')} ${label(actor)}${L('', ' gebunden')}; ${influence('penaltyLevel')} ${to}. ${L('It cannot be challenged again.', 'Er lässt sich kein zweites Mal herausfordern.')}`);
  }
  const duelTarget = (targets, notes) => {
    const foe = leaderIn(targets);
    if (!foe) notes.push(L('Target a leader first.', 'Markiere zuerst einen Anführer.'));
    else if (E.hasEffect(foe, '§Ehrenduell')) notes.push(`${label(foe)}: ${L('has been challenged before – no effect.', 'wurde bereits herausgefordert – keine Wirkung.')}`);
    else return foe;
    return null;
  };
  P('§Ehrenduell', {});
  P('Ehrenduell', {
    actions: ({combat}) => (fight(combat) ? [
      {id: 'duel', label: `${name('Ehrenduell')}: ${L('an intelligent, human or human-like leader', 'ein intelligenter, menschlicher oder menschenähnlicher Anführer')}`, cost: {ap: 1}, needs: 'npc',
        hint: L('works by itself: it lets go of everyone, is bound to you and gains 5 penalty levels', 'gelingt von selbst: er löst sich von allen, ist an dich gebunden und erhält 5 Malusstufen')},
      {id: 'duel:beast', label: `${name('Ehrenduell')}: ${L('another creature or an animal', 'eine andere Kreatur oder ein Tier')}`, cost: {ap: 1}, needs: 'npc', roll: 'Praktisches Wissen',
        hint: L('its level comes off your successes; one left is enough', 'seine As wird von deinen Erfolgen abgezogen; ein übriger genügt')}
    ] : null),
    async act({id, actor, targets, successes, notes}) {
      if (id !== 'duel' && id !== 'duel:beast') return;
      const foe = duelTarget(targets, notes);
      if (!foe) return;
      if (id === 'duel:beast' && num(successes) - level(foe) < 1) {
        notes.push(`${label(foe)}: ${num(successes)} − ${level(foe)} – ${L('it takes no notice.', 'er lässt sich nicht reizen.')}`);
        return;
      }
      await duel(actor, foe, notes);
    }
  });

  const UPSET = ['§Aufgebracht', '§Aufgebracht (Ideen)'];
  for (const effectName of UPSET) P(effectName, {});
  P('Unterschwellige Motivation', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Unterschwellige Motivation', 'round')
      ? [['coups', 'Coups'], ['ideen', L('Ideas', 'Ideen')]].map(([key, word]) => ({id: `stir:${key}`, label: `${name('Unterschwellige Motivation')}: ${L('a blood die of', 'ein Blutwürfel')} ${word}`, cost: {ap: 1},
        hint: L('for the targeted hunter (else for you), once a round; on a blank that hunter loses all Coups and Ideas and gains none for the rest of the fight', 'für den markierten Jäger (sonst für dich), einmal pro Runde; bei der leeren Seite verliert dieser Jäger alle Coups und Ideen und erhält für den Rest des Kampfes keine mehr')})) : null),
    async act({id, actor, targets, notes}) {
      if (!String(id).startsWith('stir:')) return;
      const key = String(id).slice(5);
      const who = hunterIn(targets) ?? actor;
      await api.once(actor, 'Unterschwellige Motivation', 'round');
      const rolled = await api.bloodDice(1);
      if (rolled < 1) {
        await who.update({'system.resources.coups': 0, 'system.resources.ideen': 0});
        await E.addEffect(who, UPSET[0], {bars: 'coups'});
        await E.addEffect(who, UPSET[1], {bars: 'ideen'});
        notes.push(`${label(who)}: ${L('blank – beside themselves with anger: all Coups and Ideas are gone, and none come in until the fight ends.', 'leere Seite – außer sich vor Ärger: alle Coups und Ideen sind dahin, und bis zum Ende des Kampfes kommen keine hinzu.')}`);
        return;
      }
      notes.push(`${label(who)}: +${await api.gainResource(who, key, rolled)} ${key === 'coups' ? 'Coups' : L('Ideas', 'Ideen')} (${L('blood die', 'Blutwürfel')} ${rolled})`);
    }
  });

  P('Titel und Wissen', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'purse', label: `${name('Titel und Wissen')}: ${L('fill your purse (1 downtime action, in a town)', 'die Kasse füllen (1 Freizeitaktion, in einer Stadt)')}`, cost: {fza: 1}, roll: 'Redekunst', hint: L('15 Gulden per success', '15 Gulden pro Erfolg')}),
    async act({id, actor, successes, notes}) {
      if (id === 'purse') notes.push(`${label(actor)}: +${Math.max(0, num(successes)) * 15} ${L('Gulden – add them to the sheet.', 'Gulden – trage sie auf dem Bogen ein.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy powers and traits                                             */
  /* ------------------------------------------------------------------ */

  // Fluch des Goldes: besides the paralysis, gold grows into the body
  P('Fluch des Goldes', {
    preDamage({side, ctx}) {
      if (side === 'attacker' && ctx.kind === 'opposed' && ctx.name === 'Fluch des Goldes') ctx.opposedEffects = [{type: 'impediment', value: 1, per: 1, successBased: true}];
    },
    async postDamage({side, ctx, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Fluch des Goldes' || !result.hit || !A.isHunter(targetActor) || !first('Fluch des Goldes')) return;
      const net = Math.max(1, num(result.net));
      notes.push(`${name('Fluch des Goldes')}: ${label(targetActor)} +${await api.heal(targetActor, net)} ${L('LP', 'Lep')}, −${net * 5} ${L('Gulden (strike them off the sheet).', 'Gulden (vom Bogen streichen).')}`);
    }
  });

  // Kraftlose Gliedmaßen: the plural spelling of a power the Karibik pack knows; same mark on the hunter
  P('Kraftlose Gliedmaßen', {
    preDamage({side, ctx}) {
      if (side === 'attacker' && ctx.kind === 'opposed' && ctx.name === 'Kraftlose Gliedmaßen') ctx.opposedEffects = [];
    },
    async postDamage({side, ctx, actor, targetActor, result, notes, first}) {
      if (side !== 'attacker' || ctx.kind !== 'opposed' || ctx.name !== 'Kraftlose Gliedmaßen' || !result.hit || !A.isHunter(targetActor) || !first('Kraftlose Gliedmaßen')) return;
      if (E.hasEffect(targetActor, '§Kraftlose Gliedmaße')) {
        notes.push(`${name('Kraftlose Gliedmaßen')}: ${label(targetActor)} ${L('has been struck by it before – no effect.', 'wurde bereits davon getroffen – keine Wirkung.')}`);
        return;
      }
      await E.addEffect(targetActor, '§Kraftlose Gliedmaße', {by: actor.uuid});
      const now = num(targetActor.system?.encounter?.ap?.remaining);
      if (now > 0) await targetActor.update({'system.encounter.ap.remaining': now - 1});
      notes.push(`${name('Kraftlose Gliedmaßen')}: ${label(targetActor)} ${L('has 1 AP less until the fight ends or the caster dies.', 'hat 1 Ap weniger, bis der Kampf endet oder der Verursacher stirbt.')}`);
    }
  });

  // --- Parasit: once it has bitten, it hangs on
  P('Parasit', {
    preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !E.hasEffect(actor, '§Verbissen')) return;
      attack.successes = 0;
      notes.push(`${name('Parasit')}: ${L('it hangs on and does not attack any more.', 'er hat sich verbissen und greift nicht mehr an.')}`);
    },
    async postDamage({side, ctx, actor, targetActor, result, notes, first}) {
      if (side === 'attacker' && ctx.kind === 'attack' && A.isHunter(targetActor) && num(result.target?.lepLost) + num(result.target?.bufferLost) > 0 && !E.hasEffect(actor, '§Verbissen') && first('Parasit')) {
        await E.addEffect(actor, '§Verbissen', {host: targetActor.uuid});
        await E.addEffect(targetActor, '§Parasit', {value: E.effectValue(targetActor, '§Parasit') + 1});
        notes.push(`${name('Parasit')}: ${L('it hangs on to', 'er hat sich verbissen in')} ${label(targetActor)} (${E.effectValue(targetActor, '§Parasit')}). ${L('1 pain damage per parasite at every round start; striking at one hurts the host too.', '1 Schmerzschaden pro Parasit zu Beginn jeder Runde; ein Angriff auf einen schmerzt auch den Wirt.')}`);
      }
    }
  });
  const release = async (parasite) => {
    const host = await byUuid(effectOf(parasite, '§Verbissen')?.host);
    await E.removeEffect(parasite, '§Verbissen');
    if (!host) return;
    const left = E.effectValue(host, '§Parasit') - 1;
    if (left > 0) await E.addEffect(host, '§Parasit', {value: left});
    else await E.removeEffect(host, '§Parasit');
  };
  P('§Verbissen', {
    async postDamage({side, ctx, actor, result, notes, first}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !first(`host:${actor.uuid}`)) return;
      const host = await byUuid(effectOf(actor, '§Verbissen')?.host);
      if (host) {
        await api.damage(host, 1, {type: 'pain'});
        notes.push(`${name('Parasit')}: ${label(host)} ${pain(1)}`);
      }
      if (result.target?.defeated) await release(actor);
    },
    async defeated({actor}) {
      await release(actor);
    }
  });
  P('§Parasit', {
    async roundStart({actor, notes}) {
      const n = E.effectValue(actor, '§Parasit');
      if (n < 1) return;
      await api.damage(actor, n, {type: 'pain'});
      notes.push(`${name('Parasit')}: ${label(actor)} ${pain(n)}`);
    }
  });

  // --- Zwingtanz: the caster and a hunter dance; every dancer is hampered by the number of dancers
  const dance = () => groupEffect('§Zwingtanz');
  const dancers = () => (dance()?.npcs ?? []).length + api.combatants().hunters.filter((h) => E.hasEffect(h, '§Tanzend')).length;
  P('Zwingtanz', {
    uses: () => ({id: 'dance', label: L('it starts to dance, and the targeted hunter with it', 'er beginnt zu tanzen, und der markierte Jäger mit ihm'), cost: {hex: 1}, max: 9}),
    async react({id, actor, targets, notes}) {
      if (id !== 'dance') return;
      const who = hunterIn(targets);
      if (!who) {
        await api.gainHex(actor, 1);
        notes.push(L('Target a hunter first.', 'Markiere zuerst einen Jäger.'));
        return;
      }
      await E.addEffect(who, '§Tanzend', {});
      await E.updateCombatEffects((list) => [...list.filter((e) => e.name !== '§Zwingtanz'), {name: '§Zwingtanz', npcs: [...new Set([...(list.find((e) => e.name === '§Zwingtanz')?.npcs ?? []), actor.uuid])]}]);
      notes.push(`${name('Zwingtanz')}: ${label(who)} ${L('dances', 'tanzt')} – ${many(dancers(), L('dancer', 'Tänzer'), L('dancers', 'Tänzer'))}, ${L('each at', 'jeder mit')} −${Math.min(5, dancers())}. ${L('A hunter breaks free by paying a blood die of Coups (action panel).', 'Ein Jäger befreit sich, indem er einen Blutwürfel Coups bezahlt (Aktionsleiste).')}`);
    },
    // the dancing creature is hampered as well
    async preDamage({side, ctx, actor, attack, notes}) {
      if (side !== 'attacker' || !(dance()?.npcs ?? []).includes(actor.uuid) || !alive(actor)) return;
      ctx.extra ??= {};
      if (ctx.extra.zwingtanz === undefined) ctx.extra.zwingtanz = isMob(actor) ? Math.min(5, dancers()) : (await api.hexxenPool(Math.min(5, dancers()))).successes;
      const lost = Math.min(num(attack.successes), num(ctx.extra.zwingtanz));
      if (lost < 1) return;
      attack.successes = num(attack.successes) - lost;
      notes.push(`${name('Zwingtanz')}: −${many(lost, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`);
    }
  });
  P('§Zwingtanz', {});
  P('§Tanzend', {
    rollBonus: () => -Math.min(5, dancers()),
    actions: ({actor}) => ({id: 'break', label: `${name('Zwingtanz')}: ${L('break free', 'sich befreien')} (${res(actor, 'coups')} Coups)`, cost: {}, hint: L('a blood die of Coups; if you cannot pay it, you keep dancing and keep your Coups', 'ein Blutwürfel Coups; kannst du ihn nicht bezahlen, tanzt du weiter und behältst deine Coups')}),
    async act({id, actor, notes}) {
      if (id !== 'break') return;
      const price = await api.bloodDice(1);
      if (res(actor, 'coups') < price) {
        notes.push(`${label(actor)}: ${L(`the blood die shows ${price} – not enough Coups, the dance goes on.`, `der Blutwürfel zeigt ${price} – nicht genug Coups, der Tanz geht weiter.`)}`);
        return;
      }
      if (price > 0) await actor.update({'system.resources.coups': res(actor, 'coups') - price});
      await E.removeEffect(actor, '§Tanzend');
      notes.push(`${label(actor)}: −${price} Coups – ${L('free of the dance.', 'frei vom Tanz.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  env('Teufelsmusik', {
    note: () => L('Teufelsmusik: every hunter gains 5 penalty levels on entering and may shake some off at once with Geistesstärke (action panel, 1 per success). What is left only sleep or a Blessing takes away.', 'Teufelsmusik: jeder Jäger erhält beim Betreten 5 Malusstufen und kann sofort mit Geistesstärke einige abschütteln (Aktionsleiste, 1 pro Erfolg). Den Rest nehmen nur Schlaf oder eine Segnung.'),
    async start(value, notes) {
      for (const hunter of api.combatants().hunters) await api.addInfluence(hunter, 'penaltyLevel', 5);
      notes.push(`${name('Teufelsmusik')}: ${L('5 penalty levels for every hunter.', '5 Malusstufen für jeden Jäger.')}`);
    }
  });
  P('§Teufelsmusik', {
    actions: ({actor, combat}) => (fight(combat) && !api.isUsed(actor, 'Teufelsmusik', 'combat')
      ? {id: 'tune', label: `${name('Teufelsmusik')}: ${L('shut the tune out', 'die Melodie verdrängen')}`, cost: {}, roll: 'Geistesstärke', hint: L('once, right away: 1 penalty level less per success', 'einmal, sofort: 1 Malusstufe weniger pro Erfolg')} : null),
    async act({id, actor, successes, notes}) {
      if (id !== 'tune') return;
      await api.once(actor, 'Teufelsmusik', 'combat');
      const to = Math.max(0, num(A.influenceLevels(actor).penaltyLevel) - Math.min(5, Math.max(0, num(successes))));
      await A.setInfluence(actor, 'penaltyLevel', to);
      notes.push(`${label(actor)}: ${influence('penaltyLevel')} ${to}`);
    }
  });

  env('Belebte Säcke', {
    value: () => jz() * 4,
    note: (value) => `${name('Belebte Säcke')}: ${L(`at Ini 4 of every round ${jz()} of them get up and attack at once; ${num(value)} lie here in all.`, `in Ini 4 jeder Runde rappeln sich ${jz()} von ihnen auf und greifen sofort an; insgesamt liegen hier ${num(value)}.`)}`,
    start: (value, notes) => notes.push(`${name('Belebte Säcke')}: ${L(`${Math.min(jz(), num(value))} rise at Ini 4 of this round.`, `${Math.min(jz(), num(value))} erheben sich in Ini 4 dieser Runde.`)}`)
  });
  P('§Belebte Säcke', {
    async roundStart({actor, notes}) {
      const state = groupEffect('§Belebte Säcke');
      if (!state || !leadHunter(actor)) return;
      const left = num(state.value) - jz();
      if (left < 1) {
        await T.end('Belebte Säcke', false);
        return;
      }
      await T.setGroupEffect('§Belebte Säcke', (e) => ({...e, value: left}));
      notes.push(`${name('Belebte Säcke')}: ${L(`${Math.min(jz(), left)} rise at Ini 4 – place them (${left} left in all).`, `${Math.min(jz(), left)} erheben sich in Ini 4 – stelle sie auf (insgesamt noch ${left}).`)}`);
    }
  });

  env('Halbmotiviert', {note: () => L('Halbmotiviert: these enemies break away and run once half their LP are gone; they carry no crossbows and are not ready for a fight.', 'Halbmotiviert: diese Gegner lösen sich und fliehen, sobald die Hälfte ihrer Lep verloren ist; sie haben keine Armbrüste dabei und sind auf keinen Kampf vorbereitet.')});
  env('Verborgen in der Menge', {note: () => L('Verborgen in der Menge: the master vanishes among the guests when the fight begins (take his token away) and cannot be attacked; he sheds all lasting influences while he is gone and only steps out on three knocks of his cane.', 'Verborgen in der Menge: der Meister verschwindet zu Kampfbeginn zwischen den Gästen (nimm sein Plättchen weg) und ist nicht angreifbar; solange er fort ist, verliert er alle anhaltenden Einflüsse und tritt erst bei drei Schlägen seines Stocks hervor.')});

  const KNOCKS = {
    1: () => L(`the dancers wake: ${jz() * 2} of them rush the hunters (fill their number up to that). The first hunter who kills one gains 1 Corruption.`, `die Tanzenden erwachen: ${jz() * 2} von ihnen stürzen sich auf die Jäger (fülle ihre Zahl bis dahin auf). Der erste Jäger, der einen tötet, erhält 1 Verderbnis.`),
    2: () => L(`the snakes wake: ${jz() * 2} attack (fill their number up).`, `die Giftschlangen erwachen: ${jz() * 2} greifen an (fülle ihre Zahl auf).`),
    3: () => L('the master himself steps out – put his token down. The ritual only ends with his death.', 'der Meister selbst tritt hervor – stelle sein Plättchen auf. Das Ritual endet erst mit seinem Tod.'),
    4: () => L(`the spiders wake: ${jz() * 3} attack (fill their number up).`, `die Spinnen erwachen: ${jz() * 3} greifen an (fülle ihre Zahl auf).`),
    5: () => L('the corrupted tree wakes and can be attacked. Once it is destroyed it stays down, and snakes and spiders are no longer filled up.', 'der verdorbene Baum erwacht und kann angegriffen werden. Ist er zerstört, bleibt er es, und Schlangen und Spinnen werden nicht mehr aufgefüllt.')
  };
  async function knock(notes) {
    const state = groupEffect('§Gehstock des Tanzmeisters');
    if (!state) return;
    let n = await api.elixirDice(1);
    if (n === 3 && num(state.last) === 3) n = await api.elixirDice(1);
    n = Math.max(1, Math.min(5, n));
    await T.setGroupEffect('§Gehstock des Tanzmeisters', (e) => ({...e, last: n}));
    notes.push(`${name('Gehstock des Tanzmeisters')}: ${many(n, L('knock', 'Schlag'), L('knocks', 'Schläge'))} – ${L('everyone else on his side goes still: no actions, no damage taken, bonds dropped; their lasting influences rest until they wake again. Then', 'alle anderen auf seiner Seite erstarren: keine Handlungen, kein erlittener Schaden, Bindungen gelöst; ihre anhaltenden Einflüsse ruhen, bis sie wieder erwachen. Dann')} ${KNOCKS[n]()}`);
  }
  env('Gehstock des Tanzmeisters', {
    note: () => L('Gehstock des Tanzmeisters: at every round start the cane knocks one to five times and wakes one group of his creatures while the others go still. The number is rolled; the GM may pick another.', 'Gehstock des Tanzmeisters: zu Beginn jeder Runde schlägt der Stock ein- bis fünfmal auf und weckt eine Gruppe seiner Wesen, während die anderen erstarren. Die Zahl wird gewürfelt; die HeXXenmeisterin kann eine andere wählen.'),
    start: (value, notes) => knock(notes)
  });
  P('§Gehstock des Tanzmeisters', {
    async roundStart({actor, notes}) {
      if (leadHunter(actor)) await knock(notes);
    }
  });
}
