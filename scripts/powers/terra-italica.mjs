/**
 * Terra Italica (second edition): the professions Goliardi, Venturiero, Mercorellista and Tarantist, the profession
 * variants Korsarenjäger, Hexenstreiter and Äthermatrose, the enemy traits and riders that are new in the book, and
 * the environment effects and allies of the adventure "Im Netz der Tarantel".
 *
 * Most enemy powers of the book are reprints from the Regionalia volumes and the core rules; they are in those packs.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * Simplifications:
 * - Bonds come from the bond tracker (bonds.mjs): Hiergeblieben! sets one, Schlachterfahrung counts them.
 * - Upkeep and downtime actions are not tracked.
 * - Allies who are no combatants (Yannis Cordella, Vittorio Borghese) act through buttons in the hunters' panels.
 */
import {environmentTools} from './environments.mjs';

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const RANGED = ['Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen'];
const ARMED = ['Dolche', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen'];
const LASTING = ['outerDamage', 'innerDamage', 'penaltyLevel', 'impediment'];
const MARKERS = ['coups', 'ideen', 'segnungen', 'ambition', 'quintessenz', 'rage'];

export function registerTerraItalica(api) {
  if (!api.gear?.environment) return;
  const T = environmentTools(api);
  const {P, A, E, name, label, isMob, isLeader, isNpc, alive, fight, influence, pain, groupEffect, setGroupEffect, jz, leadHunter, running, loseAp, end, quest, env} = T;
  const G = api.gear;
  const res = (actor, key) => num(actor?.system?.resources?.[key]);
  const word = (key) => game.i18n.localize(`HXA.resource.${key}`);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const round = (combat) => num(combat?.round ?? game.combat?.round);
  const levels = (actor) => A.influenceLevels(actor);
  const level = (actor) => Math.max(0, num(actor?.system?.level?.value ?? actor?.system?.level ?? 0));
  const picked = (ctx, id) => num(ctx?.dialog?.options?.[id]);
  const rating = (actor, skillName) => num([...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skillName)?.system?.value);
  const hunters = () => api.combatants().hunters;
  const effectOf = (actor, effectName) => E.effectsOf(actor).find((e) => e.name === effectName) ?? null;
  const dropGroup = (effectName) => E.updateCombatEffects((list) => list.filter((e) => e.name !== effectName));
  const rider = (ctx, start) => (ctx?.effects ?? []).map((e) => String(e.text ?? e.name ?? '').replace(/^\+\s*/, '')).find((t) => t.toLowerCase().startsWith(start.toLowerCase())) ?? null;
  const dice = async (ctx, key, attackerActor, n) => {
    ctx.extra ??= {};
    if (ctx.extra[key] === undefined) ctx.extra[key] = n < 1 ? 0 : (isMob(attackerActor) ? n : (await api.hexxenPool(n)).successes);
    return num(ctx.extra[key]);
  };
  /** a resource that changes hands without being spent (nothing that watches spending should see it) */
  const move = async (actor, key, delta) => {
    G.retributionPause = true;
    try {
      await actor.update({[`system.resources.${key}`]: Math.max(0, res(actor, key) + delta)});
    } finally {
      G.retributionPause = false;
    }
  };
  const helped = (actor, targets) => (targets ?? []).find((t) => A.isHunter(t)) ?? actor;

  /* ------------------------------------------------------------------ */
  /*  Goliardi                                                            */
  /* ------------------------------------------------------------------ */

  const friendOf = (actor) => {
    const bond = effectOf(actor, '§Bester Freund');
    return bond ? hunters().find((h) => h.uuid === bond.uuid) ?? null : null;
  };
  let listing = false;
  /** what the friend can do from the panel for at least 1 AP, by power: the cheapest price of each */
  const copyable = (actor, friend) => {
    if (listing) return [];
    listing = true;
    try {
      const known = effectOf(actor, '§Bester Freund')?.powers ?? [];
      const prices = new Map();
      for (const a of api.listActions(friend)) {
        const ap = num(a.cost?.ap);
        if (ap < 1 || String(a.power).startsWith('§') || known.includes(a.power) || api.hasPower(actor, a.power)) continue;
        prices.set(a.power, Math.min(ap, prices.get(a.power) ?? 99));
      }
      return [...prices];
    } finally {
      listing = false;
    }
  };
  P('Beste Freunde', {
    actions: ({actor, combat}) => {
      if (!fight(combat)) return null;
      const friend = friendOf(actor);
      if (!friend) return {id: 'friend', label: L('the targeted hunter is your best friend in this fight', 'der markierte Jäger ist in diesem Kampf dein bester Freund'), cost: {}, needs: 'hunter', hint: L('once a fight', 'einmal pro Kampf')};
      return copyable(actor, friend).map(([power, ap]) => ({id: `copy:${power}`, label: `${L('copy what your friend just did', 'kopieren, was dein Freund gerade getan hat')}: ${name(power)}`, cost: {ap},
        hint: L('a free reaction when your friend uses it; from then on it is in your panel until the fight ends, at its usual price', 'eine freie Reaktion, wenn dein Freund es einsetzt; danach steht es bis zum Kampfende zum üblichen Preis in deiner Aktionsleiste')}));
    },
    async act({id, actor, targets, notes}) {
      if (id === 'friend') {
        const friend = (targets ?? []).find((t) => A.isHunter(t) && t.uuid !== actor.uuid);
        if (!friend || effectOf(actor, '§Bester Freund')) return;
        await E.addEffect(actor, '§Bester Freund', {uuid: friend.uuid, powers: []});
        notes.push(`${label(actor)} – ${name('Beste Freunde')}: ${label(friend)}`);
        return;
      }
      const power = String(id).match(/^copy:(.+)$/)?.[1];
      const bond = effectOf(actor, '§Bester Freund');
      if (!power || !bond || (bond.powers ?? []).includes(power)) return;
      await E.addEffect(actor, '§Bester Freund', {...bond, powers: [...(bond.powers ?? []), power]});
      notes.push(`${label(actor)} – ${name('Beste Freunde')}: ${name(power)} ${L('is copied. Gear, weapons and costs must still be met.', 'ist kopiert. Ausrüstung, Waffen und Kosten müssen weiterhin erfüllt sein.')}`);
    }
  });
  P('§Bester Freund', {});
  // a copied power counts as a power of the Goliardi while the fight lasts
  api.registerVirtualPowers?.((actor) => effectOf(actor, '§Bester Freund')?.powers ?? []);

  P('Freiheit', {
    options: ({mode, skillName}) => (mode === 'skill' && skillName === 'Fingerfertigkeit' ? {id: 'Freiheit', label: `${name('Freiheit')}: ${L('opening a lock', 'ein Schloss öffnen')}`, cost: {}, max: 1, hint: '+5'} : null),
    rollBonus: ({mode, skillName, chosen}) => (mode === 'skill' && skillName === 'Fingerfertigkeit' && num(chosen?.Freiheit) ? 5 : 0)
  });
  P('Schnorrer', {});

  /* ------------------------------------------------------------------ */
  /*  Korsarenjäger, Venturiero                                           */
  /* ------------------------------------------------------------------ */

  P('Ritter zur See', {
    async combatStart({actor, notes}) {
      const n = rating(actor, 'Seefahrt');
      if (n < 1) return;
      await E.addEffect(actor, '§Ritter zur See', {value: n});
      notes.push(`${label(actor)} – ${name('Ritter zur See')}: ${L(`${n} buffer LP, Blessings or Coups – choose in the action panel.`, `${n} Puffer-Lep, Segnungen oder Coups – wähle in der Aktionsleiste.`)}`);
    }
  });
  P('§Ritter zur See', {
    actions: ({actor}) => {
      const n = num(E.effectValue(actor, '§Ritter zur See'));
      return n > 0 ? [['buffer', L('buffer LP', 'Puffer-Lep')], ['segnungen', word('segnungen')], ['coups', word('coups')]].map(([key, text]) => ({id: `sea:${key}`, label: `+${n} ${text}`, cost: {}})) : null;
    },
    async act({id, actor, notes}) {
      const key = String(id).match(/^sea:(buffer|segnungen|coups)$/)?.[1];
      const n = num(E.effectValue(actor, '§Ritter zur See'));
      if (!key || n < 1) return;
      await E.removeEffect(actor, '§Ritter zur See');
      notes.push(`${label(actor)}: +${key === 'buffer' ? `${await api.addBuffer(actor, n)} ${L('buffer LP', 'Puffer-Lep')}` : `${await api.gainResource(actor, key, n)} ${word(key)}`}`);
    }
  });

  P('Hiergeblieben!', {
    actions: ({combat}) => (fight(combat) ? {id: 'stay', label: L('the targeted enemy moves: bind it to you', 'der markierte Gegner bewegt sich: binde ihn an dich'), cost: {coups: 1}, needs: 'npc', hint: L('also one that cannot be bound, or only for a while; only a power that says so frees it again', 'auch einen, der nicht oder nur vorübergehend gebunden werden kann; nur eine Kraft, die es ausdrücklich erlaubt, löst ihn wieder')} : null),
    async act({id, actor, targets, notes}) {
      const foe = (targets ?? []).find((t) => isNpc(t) && alive(t));
      if (id !== 'stay' || !foe) return;
      await api.bonds?.free(foe);
      await api.bonds?.bind(foe, actor, {force: true});
      notes.push(`${label(foe)} ${L('is bound to', 'ist gebunden an')} ${label(actor)}.`);
    }
  });
  P('Schlachterfahrung', {
    preDamage({side, actor, ctx, opts, notes}) {
      const n = num(api.bonds?.count(actor));
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.ranged !== false || n < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + n;
      notes.push(`${name('Schlachterfahrung')}: +${n} ${L('base damage', 'Grundschaden')} (${api.bonds.line(actor)})`);
    }
  });
  P('Solddienst', {
    actions: ({combat}) => (fight(combat) ? null : {id: 'pay', label: L('after a fight: enter your share of the loot in Gulden', 'nach einem Kampf: trage deinen Anteil am Beutegut in Gulden ein'), cost: {}, input: {min: 50, max: 5000}, hint: L('1 Coup and 1 Ambition for every full 50 Gulden, up to your maximum', '1 Coup und 1 Ambition je volle 50 Gulden, bis zu deinem Höchstwert')}),
    async act({id, actor, value, notes}) {
      const n = Math.floor(num(value) / 50);
      if (id !== 'pay' || n < 1) return;
      notes.push(`${label(actor)} – ${name('Solddienst')}: +${await api.gainResource(actor, 'coups', n)} ${word('coups')}, +${await api.gainResource(actor, 'ambition', n)} ${word('ambition')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Mercorellista                                                       */
  /* ------------------------------------------------------------------ */

  P('Wurfsteine aus weissem Kalk', {
    preDamage({side, ctx, opts, notes}) {
      const base = num(ctx.baseDamage);
      if (side !== 'attacker' || ctx.kind !== 'attack' || ctx.name !== 'Wurfwaffen' || base >= 4) return;
      opts.bonusDamage = num(opts.bonusDamage) + (4 - base);
      notes.push(`${name('Wurfsteine aus weissem Kalk')}: ${L('base damage 4', 'Grundschaden 4')}`);
    }
  });
  P('Salentinische Seide', {
    rollBonus: ({mode, skillName}) => (mode === 'skill' && skillName === 'Unempfindlichkeit' ? 1 : 0),
    async combatStart({actor, notes}) {
      notes.push(`${label(actor)} – ${name('Salentinische Seide')}: +${await api.addBuffer(actor, 3)} ${L('buffer LP', 'Puffer-Lep')}`);
    },
    async roundStart({actor, notes}) {
      if (num(actor.system?.power?.value) >= 5) notes.push(`${label(actor)} – ${name('Salentinische Seide')}: +${await api.gainResource(actor, 'ambition', 1)} ${word('ambition')}`);
    }
  });
  P('Ambrosia-Honig', {
    actions: () => ({id: 'honey', label: L('you crossed off one of your own healing boxes', 'du hast eines deiner eigenen Heil-Kästchen ausgestrichen'), cost: {}, hint: L('only while you keep the honey\'s extra box yourself: a blood die more healing', 'nur solange du das zusätzliche Kästchen des Honigs selbst hast: ein Blutwürfel mehr Heilung')}),
    async act({id, actor, notes}) {
      if (id === 'honey') notes.push(`${label(actor)} – ${name('Ambrosia-Honig')}: +${await api.heal(actor, await api.bloodDice(1))} ${L('LP', 'Lep')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Hexenstreiter                                                       */
  /* ------------------------------------------------------------------ */

  P('Verhexte Waffe', {
    async rolled({actor, ctx, notes}) {
      if (ctx.kind !== 'attack' || ![...ARMED, 'Armbrüste'].includes(ctx.name) || num(ctx.successes) < 5) return;
      notes.push(`${label(actor)} – ${name('Verhexte Waffe')}: +${await api.gainResource(actor, 'quintessenz', 1)} ${word('quintessenz')}`);
    },
    actions: ({actor, combat}) => (fight(combat) && res(actor, 'quintessenz') >= 4 ? {id: 'hexed', label: L('4 Quintessence: what your weapon does at Ini 0', '4 Quintessenz: was deine Waffe in Ini 0 bewirkt'), cost: {}} : null),
    act({id, actor, notes}) {
      if (id === 'hexed') notes.push(`${label(actor)} – ${name('Verhexte Waffe')}: ${L('make your reduction roll before Ini 0 comes up, so that it counts before the damage of your lasting influences. No leader sheds influence levels with the blood die at this Ini 0 – the module sees to that.', 'würfle deine Reduzierungsprobe, bevor Ini 0 an der Reihe ist, dann zählt sie vor dem Schaden deiner anhaltenden Einflüsse. Kein Anführer baut in dieser Ini 0 Einflussstufen mit dem Blutwürfel ab – darum kümmert sich das Modul.')}`);
    },
    async ini0Start({actor, notes}) {
      if (res(actor, 'quintessenz') < 4) return;
      const held = api.combatants().npcs.filter((n) => isLeader(n) && alive(n) && !E.hasEffect(n, '§Verhext'));
      for (const foe of held) await E.addEffect(foe, '§Verhext', {lockInfluences: LASTING});
      if (held.length) notes.push(`${label(actor)} – ${name('Verhexte Waffe')}: ${L('no leader sheds influence levels at this Ini 0.', 'kein Anführer baut in dieser Ini 0 Einflussstufen ab.')}`);
    }
  });
  P('§Verhext', {});

  /* ------------------------------------------------------------------ */
  /*  Äthermatrose: the Sorbonnic navy weapons                            */
  /* ------------------------------------------------------------------ */

  P('Marine-Muskete', {
    options: ({actor, mode, skillName}) => (mode === 'attack' && skillName === 'Musketen' && rating(actor, 'Seefahrt') > 0
      ? {id: 'Marine-Muskete', label: `${name('Marine-Muskete')}: ${L('your Seefahrt rating as a bonus', 'dein Fw in Seefahrt als Bonus')}`, cost: {kp: 1}, max: 1, hint: `+${rating(actor, 'Seefahrt')}`} : null),
    rollBonus: ({actor, mode, skillName, chosen}) => (mode === 'attack' && skillName === 'Musketen' && num(chosen?.['Marine-Muskete']) ? rating(actor, 'Seefahrt') : 0)
  });
  P('Wasserbrechungsfeld', {
    actions: ({actor, combat}) => (fight(combat) && !E.hasEffect(actor, '§Wasserbrechungsfeld') ? {id: 'refract', label: L('switch the field on for this round', 'das Feld für diese Runde einschalten'), cost: {kp: 1}, hint: L('a free reaction: a leader\'s ranged attack on you loses three dice, a mob\'s only hits on a Janus symbol', 'eine freie Reaktion: der Fernkampfangriff eines Anführers gegen dich verliert drei Würfel, der eines Bandengegners trifft nur bei einem Janussymbol')} : null),
    async act({id, actor, notes}) {
      if (id !== 'refract') return;
      await E.addEffect(actor, '§Wasserbrechungsfeld', {});
      notes.push(`${label(actor)} – ${name('Wasserbrechungsfeld')}: ${L('on until the round ends.', 'an bis zum Ende der Runde.')}`);
    }
  });
  P('§Wasserbrechungsfeld', {
    async preDamage({side, ctx, attack, attackerActor, notes}) {
      if (side !== 'target' || ctx.kind !== 'attack' || !attack.ranged || !isNpc(attackerActor) || num(attack.successes) < 1) return;
      if (isMob(attackerActor)) {
        ctx.extra ??= {};
        if (ctx.extra.refracted === undefined) ctx.extra.refracted = (await api.janusBonus(1)) > 0 ? 1 : 0;
        if (ctx.extra.refracted) return;
        attack.successes = 0;
        attack.effects = [];
        notes.push(`${name('Wasserbrechungsfeld')}: ${L('the shot goes where the image is.', 'der Schuss geht dorthin, wo das Trugbild steht.')}`);
        return;
      }
      const less = await dice(ctx, 'refraction', attackerActor, 3);
      if (less < 1) return;
      attack.successes = Math.max(0, num(attack.successes) - less);
      notes.push(`${name('Wasserbrechungsfeld')}: −${many(less, L('attack success', 'Angriffserfolg'), L('attack successes', 'Angriffserfolge'))}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Wasserbrechungsfeld');
    }
  });
  P('Netzschleuder', {
    options: ({mode, skillName}) => (mode === 'attack' && skillName === 'Pistolen' ? {id: 'Netzschleuder', label: `${name('Netzschleuder')}: ${L('this shot is a net', 'dieser Schuss ist ein Netz')}`, cost: {}, max: 1, hint: L('base damage 1; after a hit 1 CP gives the target a penalty level', 'Grundschaden 1; nach einem Treffer gibt 1 Kp dem Ziel eine Malusstufe')} : null),
    preDamage({side, ctx, opts}) {
      if (side === 'attacker' && picked(ctx, 'Netzschleuder') && num(ctx.baseDamage) > 1) opts.bonusDamage = num(opts.bonusDamage) - (num(ctx.baseDamage) - 1);
    },
    attackerReactions: ({actor, ctx, summary, targetActor}) => (A.isHunter(actor) && picked(ctx, 'Netzschleuder') && summary.hit && targetActor && res(actor, 'kp') > 0
      ? {id: 'Netzschleuder', label: `${name('Netzschleuder')}: ${influence('penaltyLevel')} +1`, cost: {kp: 1}} : null),
    async react({id, targetActor, notes}) {
      if (id === 'Netzschleuder' && targetActor) notes.push(`${label(targetActor)} – ${name('Netzschleuder')}: ${influence('penaltyLevel')} ${await api.addInfluence(targetActor, 'penaltyLevel', 1)}`);
    }
  });
  for (const known of ['Sorbonnische Marinewaffen', 'Marinewaffen']) P(known, {});

  /* ------------------------------------------------------------------ */
  /*  Tarantist: three dances                                             */
  /* ------------------------------------------------------------------ */

  const danced = (actor) => api.isUsed(actor, 'Tarantistentanz', 'round');
  const dancing = (effectName, actor) => (groupEffect(effectName)?.dancers ?? []).includes(actor.id);
  /** a dance others can join: started for 1 AP and a Blessing, joined for 1 AP */
  const dance = (power, effectName, hint) => {
    P(power, {
      actions: ({actor, combat}) => (fight(combat) && !groupEffect(effectName) && !danced(actor) ? {id: `dance:${power}`, label: L('strike up the dance', 'den Tanz anstimmen'), cost: {ap: 1, segnungen: 1}, hint: hint()} : null),
      async act({id, actor, notes}) {
        if (id !== `dance:${power}` || groupEffect(effectName) || !(await api.once(actor, 'Tarantistentanz', 'round'))) return;
        await E.addCombatEffect({name: effectName, by: actor.id, dancers: [actor.id]});
        notes.push(`${label(actor)} – ${name(power)}: ${L('the dance lasts until the fight ends. The others join from their action panel for 1 AP.', 'der Tanz dauert bis zum Ende des Kampfes. Die anderen steigen über ihre Aktionsleiste für 1 Ap ein.')}`);
      }
    });
  };
  /** a dance ends when its dancer is carried out of the fight */
  const fades = async (effectName, actor, notes) => {
    if (!leadHunter(actor) || !groupEffect(effectName)) return false;
    const lead = hunters().find((h) => h.id === groupEffect(effectName).by);
    if (lead && num(lead.system?.health?.value) > -11) return false;
    await dropGroup(effectName);
    notes.push(`${name(effectName.slice(1))}: ${L('the dance ends with its dancer.', 'der Tanz endet mit seinem Tänzer.')}`);
    return true;
  };
  const join = (effectName) => ({
    actions: ({actor, combat}) => (fight(combat) && groupEffect(effectName) && !dancing(effectName, actor) ? {id: `join:${effectName}`, label: L('join the dance', 'in den Tanz einsteigen'), cost: {ap: 1}} : null),
    async act({id, actor, notes}) {
      if (id !== `join:${effectName}` || !groupEffect(effectName) || dancing(effectName, actor)) return;
      await setGroupEffect(effectName, (e) => ({...e, dancers: [...(e.dancers ?? []), actor.id]}));
      notes.push(`${label(actor)} ${L('joins the dance.', 'steigt in den Tanz ein.')}`);
    },
    async roundStart({actor, notes}) {
      await fades(effectName, actor, notes);
    }
  });

  dance('Zauberbanntanz', '§Zauberbanntanz', () => L('every dancer has +2 on comparative tests against enemy action powers (a box in the roll dialog)', 'jeder Tänzer hat +2 auf vergleichende Proben gegen gegnerische Handlungskräfte (ein Kästchen im Würfeldialog)'));
  P('§Zauberbanntanz', {
    ...join('§Zauberbanntanz'),
    options: ({actor, mode}) => (mode === 'skill' && dancing('§Zauberbanntanz', actor) ? {id: 'Zauberbanntanz', label: `${name('Zauberbanntanz')}: ${L('against an enemy action power', 'gegen eine gegnerische Handlungskraft')}`, cost: {}, max: 1, hint: '+2'} : null),
    rollBonus: ({actor, mode, chosen}) => (mode === 'skill' && num(chosen?.Zauberbanntanz) && dancing('§Zauberbanntanz', actor) ? 2 : 0)
  });
  dance('Schützender Tanz', '§Schützender Tanz', () => L('every dancer gains 1 buffer LP at the end of each Ini 0', 'jeder Tänzer erhält am Ende jeder Ini 0 1 Puffer-Lep'));
  P('§Schützender Tanz', {
    ...join('§Schützender Tanz'),
    async ini0({actor, notes}) {
      if (dancing('§Schützender Tanz', actor)) notes.push(`${label(actor)} – ${name('Schützender Tanz')}: +${await api.addBuffer(actor, 1)} ${L('buffer LP', 'Puffer-Lep')}`);
    }
  });

  const pool = () => groupEffect('§Koordinierter Tanz')?.pool ?? {};
  P('Koordinierter Tanz', {
    actions: ({actor, combat}) => (fight(combat) && !groupEffect('§Koordinierter Tanz') && !danced(actor) && res(actor, 'segnungen') > 0
      ? {id: 'dance:pool', label: L('strike up the dance', 'den Tanz anstimmen'), cost: {ap: 1}, hint: L('one of your Blessings is laid out, not spent. From then on every hunter can add a resource for 1 AP, and anyone can take one for free to use it at once', 'eine deiner Segnungen wird ausgelegt, nicht verbraucht. Fortan kann jeder Jäger für 1 Ap eine Ressource dazulegen, und jeder kann frei eine nehmen, um sie sofort zu verbrauchen')} : null),
    async act({id, actor, notes}) {
      if (id !== 'dance:pool' || groupEffect('§Koordinierter Tanz') || res(actor, 'segnungen') < 1 || !(await api.once(actor, 'Tarantistentanz', 'round'))) return;
      await move(actor, 'segnungen', -1);
      await E.addCombatEffect({name: '§Koordinierter Tanz', by: actor.id, pool: {segnungen: 1}});
      notes.push(`${label(actor)} – ${name('Koordinierter Tanz')}: ${L('1 Blessing lies in the middle.', '1 Segnung liegt in der Mitte.')}`);
    }
  });
  P('§Koordinierter Tanz', {
    actions: ({actor, combat}) => (fight(combat) && groupEffect('§Koordinierter Tanz') ? [
      ...MARKERS.filter((key) => res(actor, key) > 0).map((key) => ({id: `put:${key}`, label: `${L('lay out', 'auslegen')}: 1 ${word(key)}`, cost: {ap: 1}})),
      ...MARKERS.filter((key) => num(pool()[key]) > 0).map((key) => ({id: `take:${key}`, label: `${L('take to use at once', 'nehmen und sofort verbrauchen')}: 1 ${word(key)} (${num(pool()[key])})`, cost: {}}))
    ] : null),
    async act({id, actor, notes}) {
      const [, what, key] = String(id).match(/^(put|take):(\w+)$/) ?? [];
      if (!MARKERS.includes(key) || !groupEffect('§Koordinierter Tanz')) return;
      if (what === 'put') {
        if (res(actor, key) < 1) return;
        await move(actor, key, -1);
        await setGroupEffect('§Koordinierter Tanz', (e) => ({...e, pool: {...(e.pool ?? {}), [key]: num(e.pool?.[key]) + 1}}));
        notes.push(`${label(actor)} – ${name('Koordinierter Tanz')}: ${L('lays out', 'legt aus')} 1 ${word(key)}`);
      } else if (num(pool()[key]) > 0) {
        await setGroupEffect('§Koordinierter Tanz', (e) => ({...e, pool: {...(e.pool ?? {}), [key]: num(e.pool?.[key]) - 1}}));
        await api.gainResource(actor, key, 1, {overMax: true});
        notes.push(`${label(actor)} – ${name('Koordinierter Tanz')}: ${L('takes', 'nimmt')} 1 ${word(key)} ${L('– to be used at once.', '– sofort zu verbrauchen.')}`);
      }
    },
    async roundStart({actor, notes}) {
      await fades('§Koordinierter Tanz', actor, notes);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Enemy riders and traits                                             */
  /* ------------------------------------------------------------------ */

  // --- Wiederholung: after a hit the same attack once more, with fewer dice
  P('+Wiederholung', {
    attackerReactions: ({actor, ctx, summary, targetActor}) => (isNpc(actor) && ctx.kind === 'attack' && rider(ctx, 'Wiederholung') && num(summary.attack) > 0 && A.isHunter(targetActor) && !api.isUsed(actor, 'Wiederholung', 'round') && !ctx.extra?.repeated
      ? {id: 'Wiederholung', label: L('Repetition: the same attack again', 'Wiederholung: derselbe Angriff noch einmal'), cost: {}, hint: rider(ctx, 'Wiederholung')} : null),
    async react({id, actor, ctx, targetActor, notes}) {
      if (id !== 'Wiederholung' || !targetActor || !(await api.once(actor, 'Wiederholung', 'round'))) return;
      const x = num(String(rider(ctx, 'Wiederholung') ?? '').match(/Malus\s*[–−-]\s*(\d+)/i)?.[1]) || 3;
      const written = [...(actor.system?.attacks ?? [])].find((a) => a.name === ctx.name);
      const pool = num(written?.attack) || num(A.npcProfile(actor).attacks.find((a) => a.name === ctx.name)?.dice);
      const successes = isMob(actor) || written?.automaticSuccess || !pool ? Math.max(0, num(ctx.successes) - x) : (await api.hexxenPool(Math.max(0, pool - x))).successes;
      if (successes < 1) {
        notes.push(`${label(actor)}: ${L(`the repeated attack, ${x} dice down, misses.`, `der wiederholte Angriff, um ${x} Würfel schwächer, geht fehl.`)}`);
        return;
      }
      const message = await api.note(`<div class="hxa-line"><strong>${foundry.utils.escapeHTML(label(actor))}</strong>: ${foundry.utils.escapeHTML(`${name(ctx.name)} – ${name('Wiederholung')} (−${x})`)}</div>`);
      await api.engage(message, {kind: 'attack', name: ctx.name, successes, baseDamage: num(ctx.baseDamage), damageType: ctx.damageType ?? 'normal', ranged: ctx.ranged ?? false,
        effects: (ctx.effects ?? []).filter((e) => !/^\+?\s*Wiederholung/i.test(String(e.text ?? e.name ?? ''))), attackerUuid: actor.uuid, attackerIsHunter: false, hexCost: 0, extra: {repeated: true}, notes: []}, actor, [targetActor.uuid]);
      notes.push(`${label(actor)}: ${L(`the attack comes again, ${x} dice down.`, `der Angriff kommt noch einmal, um ${x} Würfel schwächer.`)}`);
    }
  });

  // --- Bandenopfer: a mob of its own is the missile, or the club
  P('+Bandenopfer', {
    async preDamage({side, actor, ctx, attack, notes}) {
      if (side !== 'attacker' || ctx.kind !== 'attack' || !isNpc(actor)) return;
      ctx.extra ??= {};
      if (ctx.extra.sacrificed === undefined) {
        const fuel = api.combatants().npcs.filter((n) => isMob(n) && alive(n) && n.uuid !== actor.uuid).sort((a, b) => level(a) - level(b))[0];
        ctx.extra.sacrificed = fuel && (await api.defeatMob(fuel, {source: name('Bandenopfer')})) ? label(fuel) : '';
      }
      if (ctx.extra.sacrificed) {
        notes.push(`${name('Bandenopfer')}: ${ctx.extra.sacrificed} ${L('is used up for this attack (the GM may pick another mob of the right kind instead).', 'wird für diesen Angriff verschlissen (die HeXXenmeisterin kann stattdessen einen anderen passenden Bandengegner wählen).')}`);
        return;
      }
      attack.successes = 0;
      attack.effects = [];
      notes.push(`${name('Bandenopfer')}: ${L('no mob is left to sacrifice – the attack cannot be made.', 'kein Bandengegner mehr zum Opfern – der Angriff ist nicht möglich.')}`);
    }
  });

  // --- Bandenverräter: the hunter's own followers turn the blade
  P('+Bandenverräter', {
    preDamage({side, ctx, opts, targetActor, notes}) {
      const n = Math.min(5, num(G.friends?.active?.(targetActor)));
      if (side !== 'attacker' || ctx.kind !== 'attack' || n < 1) return;
      opts.bonusDamage = num(opts.bonusDamage) + n;
      notes.push(`${name('Bandenverräter')}: +${n} ${L('damage', 'Schaden')}`);
    }
  });

  // --- Anpassung: every hit teaches it something, or costs it armour
  P('+Anpassung', {
    async postDamage({side, actor, ctx, result, notes, first}) {
      if (side !== 'attacker' || !isNpc(actor) || !result?.hit || !first('Anpassung')) return;
      if (/Pw/i.test(rider(ctx, 'Anpassung') ?? '')) {
        const armour = num(actor.system?.armorValue);
        if (armour < 1) return;
        const worn = effectOf(actor, '§Angepasst');
        await actor.update({'system.armorValue': armour - 1});
        await E.addEffect(actor, '§Angepasst', {restore: {path: 'system.armorValue', delta: num(worn?.restore?.delta) + 1}});
        notes.push(`${label(actor)} – ${name('Anpassung')}: ${L('armour', 'Pw')} ${armour - 1}`);
        return;
      }
      const to = Math.min(5, num(E.effectValue(actor, '§Anpassung')) + 1);
      await E.addEffect(actor, '§Anpassung', {value: to});
      notes.push(`${label(actor)} – ${name('Anpassung')}: +${to} ${L('on all its attacks and action powers', 'auf alle seine Angriffe und Handlungskräfte')}`);
    }
  });
  P('§Angepasst', {});
  P('§Anpassung', {
    async preDamage({side, actor, ctx, attack, attackerActor, notes}) {
      const n = num(E.effectValue(actor, '§Anpassung'));
      if (side !== 'attacker' || n < 1 || num(attack?.successes) < 1) return;
      const more = await dice(ctx, 'adapted', attackerActor, n);
      if (more < 1) return;
      attack.successes = num(attack.successes) + more;
      notes.push(`${name('Anpassung')}: +${many(more, L('success', 'Erfolg'), L('successes', 'Erfolge'))}`);
    }
  });

  // --- Uneins: two spirits in one body
  const quarrel = async ({actor, notes}) => {
    if (alive(actor) && (await api.hexxenDie()) === 'raven') notes.push(`${label(actor)} – ${name('Uneins')}: ${L('it wrestles with itself and has one action fewer this round.', 'er ringt mit sich selbst und hat in dieser Runde eine Handlung weniger.')}`);
  };
  P('Uneins', {combatStart: quarrel, roundStart: quarrel});

  // --- Einflussheilung: the hunters' wounds feed it
  P('Einflussheilung', {
    async ini0({actor, notes}) {
      const wounds = hunters().reduce((sum, h) => sum + num(levels(h).outerDamage), 0);
      if (wounds > 0 && alive(actor)) notes.push(`${label(actor)} – ${name('Einflussheilung')}: +${await api.heal(actor, wounds)} ${L('LP', 'Lep')}`);
    }
  });

  // --- Hex-Schutz: a Hex against five points of damage, once for each source
  P('Hex-Schutz', {
    reactions: ({actor, summary}) => (isNpc(actor) && summary.hit && num(summary.total) > 0 && num(actor.system?.hex) > 0
      ? {id: 'Hex-Schutz', label: `${name('Hex-Schutz')}: −5 ${L('damage', 'Schaden')}`, cost: {hex: 1}, hint: L('for the GM; damage that is no attack is lowered by hand', 'für die HeXXenmeisterin; Schaden, der kein Angriff ist, wird von Hand gesenkt')} : null),
    async react({id, reresolve}) {
      if (id === 'Hex-Schutz') await reresolve({mods: {bonusDamage: -5}, spent: ['Hex-Schutz'], note: `${name('Hex-Schutz')}: −5 ${L('damage', 'Schaden')}`});
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Environment effects                                                 */
  /* ------------------------------------------------------------------ */

  // --- Kakophonie: a din that hurts
  const deafen = async (hunter, notes) => {
    if (num(hunter.system?.health?.value) <= -11) return;
    if (E.hasEffect(hunter, '§Ohren verstopft') && (await api.janusBonus(1)) < 1) return;
    const p = await api.addInfluence(hunter, 'penaltyLevel', 1);
    const i = await api.addInfluence(hunter, 'innerDamage', 1);
    notes.push(`${name('Kakophonie')}: ${label(hunter)} – ${influence('penaltyLevel')} ${p}, ${influence('innerDamage')} ${i}`);
  };
  env('Kakophonie', {
    note: () => L('Kakophonie: the hunters cannot call instructions to each other – whether a power that passes resources or bonuses on still works is the GM\'s call. Every hunter gains a penalty level and a level of inner damage at the start of each round; with wax in the ears (action panel) only on a Janus symbol.', 'Kakophonie: Die Jäger können einander nichts zurufen – ob eine Kraft, die Ressourcen oder Boni weitergibt, noch funktioniert, entscheidet die HeXXenmeisterin. Jeder Jäger erhält zu Beginn jeder Runde eine Malusstufe und eine innere Schadensstufe; mit Wachs in den Ohren (Aktionsleiste) nur bei einem Janussymbol.'),
    start: async (value, notes) => {
      for (const h of hunters()) await deafen(h, notes);
    }
  });
  P('§Kakophonie', {
    actions: ({actor}) => ({id: 'ears', label: E.hasEffect(actor, '§Ohren verstopft') ? L('take the wax out of your ears', 'das Wachs aus den Ohren nehmen') : L('wax in your ears (or the like)', 'Wachs in die Ohren (oder Ähnliches)'), cost: {}}),
    async act({id, actor, notes}) {
      if (id !== 'ears') return;
      if (E.hasEffect(actor, '§Ohren verstopft')) await E.removeEffect(actor, '§Ohren verstopft');
      else await E.addEffect(actor, '§Ohren verstopft', {});
      notes.push(`${label(actor)}: ${E.hasEffect(actor, '§Ohren verstopft') ? L('ears stopped.', 'Ohren verstopft.') : L('ears open.', 'Ohren frei.')}`);
    },
    async roundStart({actor, notes}) {
      if (running('Kakophonie')) await deafen(actor, notes);
    }
  });
  P('§Ohren verstopft', {});

  // --- Überraschung: the enemies strike first in round 1
  const npcCombatants = () => (game.combat?.combatants ?? []).filter((c) => c.actor && isNpc(c.actor) && Number.isFinite(Number(c.initiative)));
  for (const ambush of ['Überraschung', 'Überraschungsangriff']) {
    env(ambush, {
      note: () => `${name(ambush)}: ${L('the enemies act in the first round with +10 initiative (or use the optional surprise rules of the core book instead and switch this off).', 'die Gegner handeln in der ersten Runde mit +10 Ini (oder nutze stattdessen die optionalen Überraschungsregeln des Grundregelwerks und schalte dies ab).')}`,
      start: async () => {
        const base = {};
        for (const c of npcCombatants()) {
          base[c.id] = Number(c.initiative);
          await game.combat.setInitiative(c.id, Number(c.initiative) + 10);
        }
        await setGroupEffect(`§${ambush}`, (e) => ({...e, base, at: round()}));
      }
    });
    P(`§${ambush}`, {
      async roundStart({actor, combat, notes}) {
        const effect = running(ambush);
        if (!leadHunter(actor) || !effect || num(effect.at) === round(combat)) return;
        for (const c of npcCombatants()) if (effect.base?.[c.id] !== undefined) await game.combat.setInitiative(c.id, Number(effect.base[c.id]));
        await end(ambush);
        notes.push(`${name(ambush)}: ${L('the head start is over.', 'der Vorsprung ist vorbei.')}`);
      }
    });
  }

  // --- Spinnenweben: sticky threads everywhere
  const snare = async (envName, hunter, notes) => {
    const lost = await loseAp(hunter, 1);
    await E.addEffect(hunter, '§Im Netz', {env: envName});
    notes.push(`${name(envName)}: ${label(hunter)} −${lost} ${L('AP – or tear free with Akrobatik (action panel).', 'Ap – oder reiß dich mit Akrobatik los (Aktionsleiste).')}`);
  };
  for (const webs of ['Spinnenweben', 'Spinnweben']) {
    env(webs, {
      note: () => `${name(webs)}: ${L('every hunter loses 1 AP at the start of each round. A free Akrobatik test at −2 gives it back, a failed one costs a second AP. Cutting the webs down is a group test (2 AP).', 'jeder Jäger verliert zu Beginn jeder Runde 1 Ap. Eine freie Akrobatik-Probe mit −2 gibt ihn zurück, eine misslungene kostet einen zweiten Ap. Die Netze zu zerstören ist eine Sammelprobe (2 Ap).')}`,
      start: async (value, notes) => {
        for (const h of hunters()) await snare(webs, h, notes);
      }
    });
    P(`§${webs}`, {
      async roundStart({actor, notes}) {
        if (running(webs)) await snare(webs, actor, notes);
      }
    });
    quest(webs, {skill: ['Praktisches Wissen', 'Fechtwaffen', 'Schwerter'], need: () => jz() * 4, what: () => L('cut the webs down', 'die Netze zerstören'),
      done: () => L('The webs hang in tatters.', 'Die Netze hängen in Fetzen.'), hint: () => L('group test; no attack, and 2 AP with any of the three skills', 'Sammelprobe; kein Angriff, und 2 Ap mit jeder der drei Fertigkeiten')});
  }
  P('§Im Netz', {
    actions: () => ({id: 'web', label: L('tear free', 'dich losreißen'), cost: {}, roll: 'Akrobatik', mod: -2, hint: L('a free reaction: a success gives the AP back, a failure costs another', 'eine freie Reaktion: ein Erfolg gibt den Ap zurück, ein Misserfolg kostet einen weiteren')}),
    async act({id, actor, successes, notes}) {
      if (id !== 'web' || !E.hasEffect(actor, '§Im Netz')) return;
      await E.removeEffect(actor, '§Im Netz');
      if (num(successes) > 0) {
        await actor.update({'system.encounter.ap.remaining': num(actor.system?.encounter?.ap?.remaining) + 1});
        notes.push(`${label(actor)}: ${L('free – 1 AP back.', 'frei – 1 Ap zurück.')}`);
      } else notes.push(`${label(actor)}: ${L('tangled worse', 'noch tiefer verfangen')} – −${await loseAp(actor, 1)} ${L('AP', 'Ap')}`);
    },
    async ini0({actor}) {
      await E.removeEffect(actor, '§Im Netz');
    }
  });

  // --- Allies of the adventure: one favour at every Ini 0
  const ally = (allyName, favours) => {
    env(allyName, {note: () => `${name(allyName)}: ${L('fights at the hunters\' side. At every Ini 0 the group picks one favour from the action panel.', 'kämpft an der Seite der Jäger. In jeder Ini 0 wählt die Gruppe einen Vorteil aus der Aktionsleiste.')}`});
    P(`§${allyName}`, {
      actions: ({combat}) => (fight(combat) && running(allyName) && num(running(allyName).asked) !== round(combat)
        ? favours.map((f) => ({id: `${allyName}:${f.id}`, label: `Ini 0: ${f.label()}`, cost: {}, ...(f.needs ? {needs: f.needs} : {})})) : null),
      async act({id, actor, targets, combat, notes}) {
        const favour = favours.find((f) => id === `${allyName}:${f.id}`);
        if (!favour || !running(allyName) || num(running(allyName).asked) === round(combat)) return;
        if ((await favour.run({actor, targets: targets ?? [], notes})) === false) return;
        await setGroupEffect(`§${allyName}`, (e) => ({...e, asked: round(combat)}));
      }
    });
  };
  const shed = (type) => async ({actor, targets, notes}) => {
    const who = helped(actor, targets);
    const n = Math.min(num(levels(who)[type]), await api.elixirDice(1));
    if (n > 0) await A.setInfluence(who, type, num(levels(who)[type]) - n);
    notes.push(`${label(who)}: ${influence(type)} −${n}`);
  };
  ally('Yannis Cordella', [
    {id: 'paralysis', label: () => L('you, or the targeted hunter, shed an elixir die of paralysis', 'du oder der markierte Jäger baut einen Elixierwürfel Lähmung ab'), run: shed('impediment')},
    {id: 'penalty', label: () => L('you, or the targeted hunter, shed an elixir die of penalty levels', 'du oder der markierte Jäger baut einen Elixierwürfel Malusstufen ab'), run: shed('penaltyLevel')},
    {id: 'foe', needs: 'npc', label: () => L('the targeted leader gains a blood die of penalty levels', 'der markierte Anführer erhält einen Blutwürfel Malusstufen'), run: async ({targets, notes}) => {
      const foe = targets.find((t) => isLeader(t) && alive(t));
      if (!foe) return false;
      const n = await api.bloodDice(1);
      notes.push(`${label(foe)}: ${influence('penaltyLevel')} ${n > 0 ? await api.addInfluence(foe, 'penaltyLevel', n) : num(levels(foe).penaltyLevel)} (+${n})`);
      return true;
    }}
  ]);
  ally('Vittorio Borghese', [
    {id: 'mobs', label: () => L('a blood die of mobs falls (the targeted ones first)', 'ein Blutwürfel Bandengegner fällt (die markierten zuerst)'), run: async ({actor, targets, notes}) => {
      const n = await api.bloodDice(1);
      const aimed = targets.filter((t) => isMob(t) && alive(t));
      const rest = api.combatants().npcs.filter((m) => isMob(m) && alive(m) && !aimed.some((t) => t.uuid === m.uuid));
      const done = [];
      for (const mob of [...aimed, ...rest].slice(0, n)) if (await api.defeatMob(mob, {source: name('Vittorio Borghese'), attackerActor: actor})) done.push(label(mob));
      notes.push(`${name('Vittorio Borghese')} (${n}): ${done.join(', ') || L('nobody', 'niemand')}`);
    }},
    {id: 'leader', needs: 'npc', label: () => L('the targeted leader takes three times an elixir die of pain damage', 'der markierte Anführer erleidet das Dreifache eines Elixierwürfels an Schmerzschaden'), run: async ({targets, notes}) => {
      const foe = targets.find((t) => isLeader(t) && alive(t));
      if (!foe) return false;
      const n = 3 * (await api.elixirDice(1));
      await api.damage(foe, n, {type: 'pain'});
      notes.push(`${label(foe)}: ${pain(n)}`);
      return true;
    }},
    {id: 'heal', label: () => L('you, or the targeted hunter, heal twice an elixir die of LP', 'du oder der markierte Jäger heilt das Doppelte eines Elixierwürfels an Lep'), run: async ({actor, targets, notes}) => {
      const who = helped(actor, targets);
      if (!api.boxes.has(who, 'either')) {
        notes.push(`${label(who)}: ${L('no EH or MH box left – the healing finds no hold.', 'kein Eh- oder Mh-Kästchen mehr frei – die Heilung greift nicht.')}`);
        return false;
      }
      notes.push(`${label(who)}: +${await api.heal(who, 2 * (await api.elixirDice(1)))} ${L('LP', 'Lep')}. ${await api.boxes.pay(who, 'either')}`);
    }}
  ]);
}
