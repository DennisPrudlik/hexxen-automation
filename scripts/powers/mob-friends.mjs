/**
 * Mob friends (Buch der Regeln 1, "Bandenfreunde"): who follows a hunter, sending them against mobs the risky or
 * the safe way, and who is still there after the fight. Also the core powers that bring mob friends.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the books.
 *
 * The friends of a hunter are groups in the effect "§Bandenfreunde" (it survives fights). A group has a name, a
 * level and a count; in a fight some of its members are spent (safe), hurt (risky) or doomed (certain to fall).
 * "Standing" groups belong to a power and have a size worked out from the sheet (a pack of hounds, a faithful
 * dog): they need no entry until something happens to them.
 *
 * Other packs reach this through api.gear.friends: add, standing, count, active, spend, lose, revive, sent.
 *
 * Simplifications:
 * - Friends are sent from the action panel at any time; that it is the hunter's own phase is up to the table.
 * - Mobs that do not fit into the levels that are left are skipped; unused levels are lost.
 * - Money (hiring, upkeep) and the time friends stay are named, not counted.
 */

const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);
const EFFECT = '§Bandenfreunde';

export function registerMobFriends(api) {
  if (!api.gear) return;
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const isHunter = (actor) => A.isHunter(actor);
  const isMob = (actor) => actor?.type === 'npcMob';
  const alive = (actor) => !!actor && !actor.statuses?.has('dead');
  const fight = (combat) => !!combat?.started;
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const rating = (actor, skill) => num([...(actor?.items ?? [])].find((i) => i.type === 'skill' && i.name === skill)?.system?.value);
  const many = (n, one, more) => `${n} ${Math.abs(n) === 1 ? one : more}`;
  const friendsWord = (n) => many(n, L('mob friend', 'Bandenfreund'), L('mob friends', 'Bandenfreunde'));
  const levelsWord = (n) => many(n, L('level', 'Stufe'), L('levels', 'Stufen'));

  /* ------------------------------------------------------------------ */
  /*  The groups of a hunter                                              */
  /* ------------------------------------------------------------------ */

  const STANDING = new Map();
  const stored = (actor) => [...(E.effectsOf(actor).find((e) => e.name === EFFECT)?.groups ?? [])];
  const save = async (actor, groups) => {
    const kept = groups.filter((g) => !g.virtual && (num(g.count) > 0 || g.standing));
    if (kept.length) await E.addEffect(actor, EFFECT, {groups: kept, keep: true});
    else await E.removeEffect(actor, EFFECT);
  };
  /** every group: what is written down, and the standing groups nothing has happened to yet */
  function groups(actor) {
    if (!actor || !isHunter(actor)) return [];
    const list = stored(actor);
    for (const [source, def] of STANDING) {
      if (list.some((g) => g.source === source)) continue;
      let size = 0;
      try {
        size = def.has(actor) ? Math.max(0, num(def.size(actor))) : 0;
      } catch (e) {
        size = 0;
      }
      if (size > 0) list.push({id: source, source, name: def.name ?? source, level: typeof def.level === 'function' ? Math.max(1, num(def.level(actor))) : def.level ?? 1, count: size, standing: true, esprit: !!def.esprit, virtual: true});
    }
    return list;
  }
  const ready = (g) => Math.max(0, num(g.count) - num(g.spent) - num(g.hurt) - num(g.doomed));
  const group = (actor, source) => groups(actor).find((g) => g.source === source || g.id === source) ?? null;
  const count = (actor, source = null) => groups(actor).filter((g) => !source || g.source === source).reduce((sum, g) => sum + num(g.count), 0);
  const active = (actor, source = null) => groups(actor).filter((g) => !source || g.source === source).reduce((sum, g) => sum + ready(g), 0);
  const groupLine = (g) => `${name(g.name)} (${L('level', 'Stufe')} ${g.level}): ${ready(g)} / ${g.count}`;
  const line = (actor) => groups(actor).map(groupLine).join(', ') || L('no mob friends', 'keine Bandenfreunde');

  /** change one group (a standing one is written down by this); `change` may return null to remove it */
  async function update(actor, id, change) {
    const list = groups(actor);
    const i = list.findIndex((g) => g.id === id || g.source === id);
    if (i < 0) return null;
    const {virtual, ...current} = list[i];
    const next = change({...current});
    if (next) list[i] = next;
    else list.splice(i, 1);
    await save(actor, list);
    return next;
  }

  /** new friends; with `source` they join the group of that source. Returns how many came. */
  async function add(actor, {name: groupName, level: lvl = 1, count: n = 1, until = null, source = null, max = null, esprit = false} = {}) {
    if (!actor || !isHunter(actor)) return 0;
    let come = Math.max(0, num(n));
    const list = groups(actor);
    const same = list.find((g) => (source ? g.source === source : (!g.source && g.name === groupName)) && num(g.level) === num(lvl) && (g.until ?? null) === until);
    if (max !== null) come = Math.max(0, Math.min(come, num(max) - num(same?.count)));
    if (come < 1) return 0;
    if (same) {
      delete same.virtual;
      same.count = num(same.count) + come;
    } else {
      list.push({id: foundry.utils.randomID(8), source, name: groupName ?? source ?? 'Bandenfreunde', level: Math.max(1, Math.min(3, num(lvl))), count: come, until, esprit});
    }
    await save(actor, list);
    return come;
  }

  /** members of a group are used in this fight: 'spent' (they live), 'hurt' (a die decides) or 'doomed' */
  async function spend(actor, id, n, how = 'spent') {
    let done = 0;
    await update(actor, id, (g) => {
      done = Math.min(ready(g), Math.max(0, num(n)));
      g[how] = num(g[how]) + done;
      return g;
    });
    return done;
  }
  /** members leave for good */
  async function lose(actor, id, n) {
    let gone = 0;
    await update(actor, id, (g) => {
      gone = Math.min(num(g.count), Math.max(0, num(n)));
      g.count = num(g.count) - gone;
      for (const key of ['doomed', 'hurt', 'spent']) g[key] = Math.min(num(g[key]), g.count);
      if (g.standing && gone > 0) g.short = true;
      return g.count > 0 || g.standing ? g : null;
    });
    return gone;
  }
  /** members that fell in the last fight live after all */
  async function revive(actor, id, n) {
    let back = 0;
    await update(actor, id, (g) => {
      back = Math.min(num(g.lost), Math.max(0, num(n)));
      g.count = num(g.count) + back;
      g.lost = num(g.lost) - back;
      return g;
    });
    // whole again: the sheet decides its size from here on
    const g = stored(actor).find((x) => x.id === id || x.source === id);
    const def = g?.standing ? STANDING.get(g.source) : null;
    if (def && num(g.count) >= Math.max(0, num(def.size(actor))) && !num(g.spent) && !num(g.hurt) && !num(g.doomed)) await restock(actor, g.source);
    return back;
  }
  /** a standing group is whole again: its entry goes, the sheet decides its size */
  async function restock(actor, source) {
    await save(actor, stored(actor).filter((g) => g.source !== source));
  }

  /**
   * A group that belongs to a power. `has(actor)` and `size(actor)` are read from the sheet and must not ask for
   * the actor's powers through the module (use the names given to `powers`).
   */
  function standing(source, {name: groupName = null, level: lvl = 1, size, powers = [source], esprit = false, restock: restockLabel = null, has: hasOwn = null} = {}) {
    const names = new Set(powers);
    // `has` may be handed in for groups that do not come from a power (a fighting animal); `level` may be a function of the actor
    const has = hasOwn ?? ((actor) => {
      for (const item of actor.items ?? []) {
        if (names.has(item.name) && item.system?.isEnabled !== false) return true;
        if (item.type !== 'role' && item.type !== 'profession') continue;
        for (const ability of item.system?.abilities ?? []) {
          if (ability.system?.isEnabled === false) continue;
          if (names.has(api.canonicalName(ability))) return true;
          if ((ability.system?.abilityEffects ?? []).some((effect) => names.has(api.canonicalName(effect)))) return true;
        }
      }
      return false;
    });
    STANDING.set(source, {name: groupName ?? source, level: lvl, size, has, esprit});
    for (const power of names) {
      P(power, {
        actions: ({actor, combat, power: asked}) => {
          // a hunter may carry several of the names: one entry is enough
          if (asked !== [...names].find((n) => api.hasPower(actor, n))) return null;
          const g = stored(actor).find((x) => x.source === source);
          const full = Math.max(0, num(size(actor)));
          return !fight(combat) && g && num(g.count) < full
            ? {id: `restock:${source}`, label: `${name(source)}: ${restockLabel ? restockLabel() : L('back to full strength', 'wieder vollzählig')} (${g.count} → ${full})`, cost: {}} : null;
        },
        async act({id, actor, notes}) {
          if (id !== `restock:${source}`) return;
          await restock(actor, source);
          notes.push(`${label(actor)}: ${line(actor)}`);
        }
      });
    }
  }

  /** friends have taken mobs out: powers that feed on that (Schlachtgetümmel) */
  async function sent(actor, removedLevels, notes) {
    if (removedLevels < 1) return;
    for (const hunter of api.combatants().hunters) {
      if (!api.hasPower(hunter, 'Schlachtgetümmel') || api.isUsed(hunter, 'Schlachtgetümmel', 'combat')) continue;
      await api.once(hunter, 'Schlachtgetümmel', 'combat');
      const pool = removedLevels * 2;
      await E.updateCombatEffects((list) => {
        const old = list.find((e) => e.name === '§Schlachtgetümmel');
        return [...list.filter((e) => e.name !== '§Schlachtgetümmel'), {name: '§Schlachtgetümmel', value: num(old?.value) + pool}];
      });
      notes.push(`${name('Schlachtgetümmel')} (${label(hunter)}): ${pool} ${L('buffer LP to hand out among the hunters – action panel.', 'Puffer-Lep zum Verteilen unter den Jägern – Aktionsleiste.')}`);
    }
  }

  api.gear.friends = {groups, group, count, active, ready, line, add, spend, lose, revive, restock, standing, sent, update};

  // a hunter with friends has the virtual power "§Bandenfreunde", whether an effect exists or not
  let inside = false;
  api.registerVirtualPowers?.((actor) => {
    if (inside || !isHunter(actor)) return [];
    inside = true;
    try {
      return groups(actor).length ? [EFFECT] : [];
    } finally {
      inside = false;
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Sending them, and the end of the fight                              */
  /* ------------------------------------------------------------------ */

  const pool = () => num(E.combatEffects().find((e) => e.name === '§Schlachtgetümmel')?.value);

  P(EFFECT, {
    actions({actor, combat}) {
      const list = groups(actor);
      if (!list.length) return null;
      const out = [];
      if (fight(combat)) {
        const able = list.filter((g) => ready(g) > 0);
        for (const g of able) {
          const budget = ready(g) * num(g.level);
          out.push({id: `risky:${g.id}`, label: `${groupLine(g)} – ${L('send, the risky way', 'einsetzen, riskante Variante')}`, cost: {}, input: {min: 1, max: ready(g)}, needs: 'mob',
            hint: L(`enter how many; the targeted mobs fall, a level for a level (up to ${budget}). After the fight a HeXXen die decides for each one sent whether it is lost.`, `Anzahl eintragen; die markierten Bandengegner fallen, Stufe für Stufe (bis zu ${budget}). Nach dem Kampf entscheidet für jeden Eingesetzten ein HeXXenwürfel, ob er verloren ist.`)});
          if (budget >= 2) {
            out.push({id: `safe:${g.id}`, label: `${groupLine(g)} – ${L('send, the safe way', 'einsetzen, sichere Variante')}`, cost: {}, input: {min: 1, max: ready(g)}, needs: 'mob',
              hint: L(`enter how many; their levels count half (up to ${Math.floor(budget / 2)}), and all of them survive`, `Anzahl eintragen; ihre Stufen zählen halb (bis zu ${Math.floor(budget / 2)}), und alle überleben`)});
          }
        }
        if (able.length > 1) {
          const all = able.reduce((sum, g) => sum + ready(g) * num(g.level), 0);
          out.push({id: 'risky:*', label: `${L('All mob friends together, the risky way', 'Alle Bandenfreunde gemeinsam, riskante Variante')} (${levelsWord(all)})`, cost: {}, needs: 'mob'});
          out.push({id: 'safe:*', label: `${L('All mob friends together, the safe way', 'Alle Bandenfreunde gemeinsam, sichere Variante')} (${levelsWord(Math.floor(all / 2))})`, cost: {}, needs: 'mob'});
        }
      } else {
        for (const g of list.filter((x) => !x.standing)) {
          out.push({id: `drop:${g.id}`, label: `${groupLine(g)} – ${L('send away', 'entlassen')}`, cost: {}, input: {min: 1, max: num(g.count)}});
        }
      }
      return out.length ? out : null;
    },
    async act({id, actor, value, targets, notes}) {
      const [how, gid] = String(id).split(':');
      if (how === 'drop') {
        await lose(actor, gid, value);
        notes.push(`${label(actor)}: ${line(actor)}`);
        return;
      }
      if (how !== 'risky' && how !== 'safe') return;
      const chosen = groups(actor).filter((g) => ready(g) > 0 && (gid === '*' || g.id === gid)).map((g) => ({g, n: gid === '*' ? ready(g) : Math.min(ready(g), Math.max(1, num(value)))}));
      if (!chosen.length) return;
      const levels = chosen.reduce((sum, c) => sum + c.n * num(c.g.level), 0);
      let budget = how === 'safe' ? Math.floor(levels / 2) : levels;
      const mobs = (targets ?? []).filter((m) => isMob(m) && alive(m)).sort((a, b) => level(b) - level(a));
      if (budget < 1 || !mobs.some((m) => level(m) <= budget)) {
        notes.push(`${label(actor)}: ${L(`${levelsWord(budget)} ${budget === 1 ? 'is' : 'are'} not enough for any of the targeted mobs – nobody was sent.`, `${levelsWord(budget)} ${budget === 1 ? 'reicht' : 'reichen'} für keinen der markierten Bandengegner – niemand wurde eingesetzt.`)}`);
        return;
      }
      const down = [];
      let removed = 0;
      for (const mob of mobs) {
        if (level(mob) > budget) continue;
        if (!(await api.defeatMob(mob, {source: 'Bandenfreunde', attackerActor: actor}))) continue;
        budget -= level(mob);
        removed += level(mob);
        down.push(`${label(mob)} (${level(mob)})`);
      }
      for (const c of chosen) await spend(actor, c.g.id, c.n, how === 'safe' ? 'spent' : 'hurt');
      const who = chosen.map((c) => `${c.n} × ${name(c.g.name)}`).join(', ');
      notes.push(`${label(actor)} – ${who} (${how === 'safe' ? L('safe', 'sicher') : L('risky', 'riskant')}): ${L('defeated', 'besiegt')} ${down.join(', ') || '–'}${budget > 0 ? ` (${L('levels unused', 'Stufen ungenutzt')}: ${budget})` : ''}. ${how === 'safe'
        ? L('Those sent sit out the rest of the fight and survive it.', 'Die Eingesetzten setzen für den Rest des Kampfes aus und überleben ihn.')
        : L('Those sent are hurt and out of this fight; afterwards a die decides for each whether it is lost.', 'Die Eingesetzten sind verletzt und für diesen Kampf ausgefallen; danach entscheidet für jeden ein Würfel, ob er verloren ist.')}`);
      await sent(actor, removed, notes);
    },
    async combatStart({actor}) {
      const list = stored(actor);
      if (!list.some((g) => num(g.lost) || num(g.spent) || num(g.hurt) || num(g.doomed))) return;
      await save(actor, list.map((g) => ({...g, lost: 0, spent: 0, hurt: 0, doomed: 0})));
    },
    async combatEnd({actor, notes}) {
      const list = stored(actor);
      if (!list.length) return;
      const next = [];
      for (const g of list) {
        let fallen = num(g.doomed);
        let lived = 0;
        for (let i = 0; i < num(g.hurt); i++) {
          const face = await api.hexxenDie();
          if (face === (g.esprit ? 'esprit' : 'raven')) fallen += 1;
          else lived += 1;
        }
        if (num(g.hurt) || num(g.doomed)) {
          notes.push(`${label(actor)} – ${name(g.name)}: ${fallen > 0 ? L(`${fallen} lost`, `${fallen} verloren`) : L('none lost', 'keiner verloren')}${num(g.hurt) ? ` (${many(num(g.hurt), L('die', 'Würfel'), L('dice', 'Würfel'))}, ${L('survived', 'überlebt')}: ${lived})` : ''}`);
        }
        if (g.until === 'fight') continue;
        const left = Math.max(0, num(g.count) - fallen);
        // a standing group that is whole needs no entry
        const short = !!g.short || fallen > 0;
        if (g.standing && !short) continue;
        if (left > 0 || g.standing) next.push({...g, count: left, lost: fallen, spent: 0, hurt: 0, doomed: 0, ...(g.standing ? {short} : {})});
      }
      await save(actor, next);
      if (list.some((g) => g.until === 'fight')) notes.push(`${label(actor)}: ${L('the mob friends who came for this fight leave.', 'die Bandenfreunde, die für diesen Kampf kamen, gehen.')}`);
    }
  });

  P('§Schlachtgetümmel', {
    actions: ({actor, combat}) => (fight(combat) && pool() > 0
      ? {id: 'take', label: `${name('Schlachtgetümmel')}: ${L('take buffer LP from the pool', 'Puffer-Lep aus dem Vorrat nehmen')} (${pool()})`, cost: {}, input: {min: 1, max: pool()}} : null),
    async act({id, actor, value, notes}) {
      if (id !== 'take' || pool() < 1) return;
      const n = Math.min(pool(), Math.max(1, num(value)));
      await E.updateCombatEffects((list) => list.flatMap((e) => (e.name !== '§Schlachtgetümmel' ? [e] : (num(e.value) - n > 0 ? [{...e, value: num(e.value) - n}] : []))));
      notes.push(`${label(actor)}: +${await api.addBuffer(actor, n)} ${L('buffer LP', 'Puffer-Lep')} (${pool()} ${L('left', 'übrig')})`);
    }
  });
  // the power itself only needs to exist: `sent` looks for it
  P('Schlachtgetümmel', {});

  /* ------------------------------------------------------------------ */
  /*  Friends the story brings: an item named "Bandenfreunde"             */
  /* ------------------------------------------------------------------ */

  P('Bandenfreunde', {
    actions: () => [1, 2, 3].map((lvl) => ({id: `join:${lvl}`, label: L(`mob friends of level ${lvl} join you (enter how many)`, `Bandenfreunde der Stufe ${lvl} schließen sich dir an (Anzahl eintragen)`), cost: {}, input: {min: 1, max: 30}})),
    async act({id, actor, value, notes}) {
      const [how, lvl] = String(id).split(':');
      if (how !== 'join') return;
      await add(actor, {name: 'Bandenfreunde', level: num(lvl), count: value});
      notes.push(`${label(actor)}: ${line(actor)}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Core powers that bring mob friends                                  */
  /* ------------------------------------------------------------------ */

  standing('Treuer Hund', {level: 2, size: () => 1, restock: () => L('a new dog (1 downtime action)', 'ein neuer Hund (1 Freizeitaktion)')});
  standing('Missioniertes Gefolge', {level: 1, size: (actor) => rating(actor, 'Akademisches Wissen'), esprit: true,
    restock: () => L('refilled in a settlement, with a downtime action that is not used up', 'in einer Siedlung aufgefüllt, mit einer Freizeitaktion, die nicht verbraucht wird')});

  const recruit = (power, {hint, after}) => P(power, {
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'recruit', label: `${L('recruit', 'anwerben')} (${count(actor, power)} / ${rating(actor, 'Redekunst') * 2})`, cost: {fza: 1}, roll: 'Redekunst', hint: hint()}),
    async act({id, actor, successes, notes}) {
      if (id !== 'recruit') return;
      const come = await add(actor, {source: power, name: power, level: 1, count: num(successes), max: rating(actor, 'Redekunst') * 2});
      notes.push(`${label(actor)}: +${friendsWord(come)} (${L('level', 'Stufe')} 1). ${after(come)} ${line(actor)}`);
    }
  });
  recruit('Aufwiegeln', {
    hint: () => L('1 downtime action in a busy place: one level-1 mob friend per success, at most Redekunst × 2 through this power', '1 Freizeitaktion in belebter Umgebung: ein Bandenfreund der Stufe 1 pro Erfolg, höchstens Redekunst × 2 über diese Kraft'),
    after: () => L('They cost no upkeep and leave when the deed is done, after a week at the latest.', 'Sie kosten keinen Unterhalt und gehen, wenn das Vorhaben erledigt ist, spätestens nach einer Woche.')
  });
  recruit('Einfaches Gefolge', {
    hint: () => L('1 downtime action where people can be hired: one level-1 mob friend per success, at most Redekunst × 2', '1 Freizeitaktion, wo sich Leute anwerben lassen: ein Bandenfreund der Stufe 1 pro Erfolg, höchstens Redekunst × 2'),
    after: (come) => L(`Pay ${come * 5} Gulden now; each of them adds 5 Gulden to your upkeep.`, `Bezahle jetzt ${come * 5} Gulden; jeder von ihnen erhöht deinen Unterhalt um 5 Gulden.`)
  });

  P('Räuberbande', {
    actions: ({actor, combat}) => (fight(combat) ? null : {id: 'band', label: `${L('who joins, who leaves', 'wer kommt, wer geht')} (${count(actor, 'Räuberbande')} / ${rating(actor, 'Praktisches Wissen') * 2})`, cost: {},
      hint: L('whenever you gain a downtime action, once a day: an elixir die of level-1 mob friends join, then a blood die of your level-1 friends leave', 'immer wenn du eine Freizeitaktion erhältst, einmal pro Tag: Elixierwürfel Bandenfreunde der Stufe 1 kommen, danach gehen Blutwürfel deiner Bandenfreunde der Stufe 1')}),
    async act({id, actor, notes}) {
      if (id !== 'band') return;
      const join = await api.elixirDice(1);
      const come = await add(actor, {source: 'Räuberbande', name: 'Räuberbande', level: 1, count: join, max: rating(actor, 'Praktisches Wissen') * 2});
      let leave = await api.bloodDice(1);
      const rolledLeave = leave;
      // the band's own people go first, then other level-1 friends
      for (const g of groups(actor).filter((x) => num(x.level) === 1).sort((a, b) => (b.source === 'Räuberbande') - (a.source === 'Räuberbande'))) {
        if (leave < 1) break;
        leave -= await lose(actor, g.id, leave);
      }
      notes.push(`${label(actor)}: ${L('elixir die', 'Elixierwürfel')} ${join} (+${come}), ${L('blood die', 'Blutwürfel')} ${rolledLeave} (−${rolledLeave - leave}). ${line(actor)}. ${L('Each costs 5 Gulden at every upkeep.', 'Jeder kostet bei jeder Unterhaltszahlung 5 Gulden.')}`);
    }
  });
}
