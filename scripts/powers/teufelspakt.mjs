/**
 * Teufelspakt: the enemy traits and action powers of the book's appendix that are new or were not wired up with
 * the core rules. The book has no hunter powers.
 *
 * Powers are matched by their German names. Only mechanics are encoded here; the rule texts stay in the book.
 * Comparative powers that follow the usual pattern (Paranoia verursachen, Halluzinationen, Fesseln, …) are read
 * from the creature's notes by the parser and need nothing here.
 */
const de = () => String(game.i18n.lang ?? 'en').toLowerCase().startsWith('de');
const L = (en, german) => (de() ? german : en);
const num = (v) => Math.trunc(Number(v) || 0);

export function registerTeufelspakt(api) {
  const P = api.registerPower;
  const A = api.actor;
  const E = api.effects;
  const name = (n) => api.displayName(n);
  const label = (actor) => A.actorLabel(actor);
  const level = (actor) => Math.max(1, num(actor?.system?.level?.value ?? actor?.system?.level ?? 1));
  const hexOf = (actor) => num(actor?.system?.hex);
  const influence = (type) => game.i18n.localize(`HXA.influence.${type}`);
  const textOf = (item) => String(item?.trait?.text ?? item?.power?.text ?? '');
  const pain = (n) => L(`${n} pain damage`, `${n} Schmerzschaden`);
  const melee = (ctx) => ctx?.kind === 'attack' && ctx.ranged === false;

  /* ------------------------------------------------------------------ */
  /*  Traits                                                              */
  /* ------------------------------------------------------------------ */

  P('Baphomets Segen', {
    reactions: ({actor, summary}) => (summary.lepLost > 0 ? [
      ...(hexOf(actor) >= 1 ? [{id: 'Baphomets Segen', label: L('Baphomets Segen: half the damage', 'Baphomets Segen: halber Schaden'), cost: {hex: 1}, hint: L('not against holy damage', 'nicht gegen heiligen Schaden')}] : []),
      ...(hexOf(actor) >= 2 ? [{id: 'Baphomets Segen 2', label: L('Baphomets Segen: no damage', 'Baphomets Segen: kein Schaden'), cost: {hex: 2}, hint: L('not against holy damage', 'nicht gegen heiligen Schaden')}] : [])
    ] : null),
    async react({id, summary, reresolve}) {
      const all = id === 'Baphomets Segen 2';
      const less = all ? 999 : Math.floor(num(summary.lepLost) / 2);
      // one blessing per hit: both buttons are spent together
      await reresolve({mods: {bonusDamage: -less}, spent: ['Baphomets Segen', 'Baphomets Segen 2'], note: `${name('Baphomets Segen')}: ${all ? L('the damage is ignored', 'der Schaden wird ignoriert') : `−${less} ${L('damage', 'Schaden')}`}`});
    }
  });

  P('Schnelle Raserei', {
    roundStart({actor, item, notes}) {
      if (actor.statuses?.has('dead')) return;
      notes.push(`${label(actor)} – ${name('Schnelle Raserei')}: ${L('on its turn', 'in seiner Ini-Phase')} ${textOf(item)}`);
    }
  });

  P('Teuflische Schnelligkeit', {
    async postDamage({side, actor, result, notes, first}) {
      if (side !== 'attacker' || (num(result.attackSuccesses ?? 0) < 5 && num(result.net) < 5) || !first('Teuflische Schnelligkeit')) return;
      const combatant = game.combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);
      if (!combatant || combatant.initiative === null || combatant.initiative === undefined) return;
      const base = num(combatant.getFlag('hexxen-automation', 'baseIni')) || num(combatant.initiative);
      if (!combatant.getFlag('hexxen-automation', 'baseIni')) await combatant.setFlag('hexxen-automation', 'baseIni', base);
      const to = Math.min(base * 2, num(combatant.initiative) + 2);
      if (to <= num(combatant.initiative)) return;
      await game.combat.setInitiative(combatant.id, to);
      notes.push(`${name('Teuflische Schnelligkeit')}: Ini ${to}`);
    }
  });

  P('Klebriger Körper', {
    async postDamage({side, ctx, actor, result, attackerActor, notes, first}) {
      if (side !== 'target' || !melee(ctx) || !result.hit || !A.isHunter(attackerActor) || !first('Klebriger Körper')) return;
      if (ctx.name === 'Fausthieb') {
        const rolled = await api.bloodDice(1);
        const to = rolled > 0 ? await api.addInfluence(attackerActor, 'impediment', rolled) : num(A.influenceLevels(attackerActor).impediment);
        notes.push(`${name('Klebriger Körper')}: ${label(attackerActor)} – ${influence('impediment')} ${to}`);
        return;
      }
      notes.push(`${name('Klebriger Körper')}: ${label(attackerActor)} ${L('rolls Muskelspiel against the strength of', 'würfelt Muskelspiel gegen die KKR von')} ${label(actor)}${L('. If the creature wins, the weapon sticks; getting it back is an action for 2 AP and the same test.', '. Gewinnt die Kreatur, bleibt die Waffe stecken; sie zurückzuholen ist eine Aktion für 2 Ap mit derselben Probe.')}`);
    }
  });

  /* ------------------------------------------------------------------ */
  /*  Action powers without a roll                                        */
  /* ------------------------------------------------------------------ */

  P('Doppelgänger', {
    // the book gives 2 Hex in the text and 3 in the cost line: a number in the creature's notes wins, else 3
    uses: ({text}) => ({id: 'copy', label: L('Take the shape of a bound hunter', 'Die Gestalt eines gebundenen Jägers annehmen'), cost: {hex: Number(String(text ?? '').match(/(\d+)\s*Hex/i)?.[1]) || 3}, max: 1}),
    async react({actor, notes}) {
      await E.addEffect(actor, '§Doppelgänger');
      notes.push(L('Every other hunter who attacks it rolls a Janus die on the first attack: on a blank the hunter it copies is hit instead. The button is on the result card.', 'Jeder andere Jäger, der es angreift, wirft beim ersten Angriff einen Januswürfel: Bei der leeren Seite wird stattdessen der kopierte Jäger getroffen. Der Knopf steht auf der Ergebniskarte.'));
    }
  });
  P('§Doppelgänger', {
    reactions: ({summary, attackerActor}) => (summary.hit && A.isHunter(attackerActor)
      ? {id: '§Doppelgänger', label: 'Doppelgänger', cost: {}, hint: L('this hunter\'s first attack on it: Janus die', 'erster Angriff dieses Jägers darauf: Januswürfel')} : null),
    async react({notes, reresolve}) {
      if ((await api.janusBonus(1)) > 0) {
        notes.push(L('Janus head: the attack hits the right one. This hunter now knows which is which.', 'Januskopf: Der Angriff trifft den Richtigen. Dieser Jäger weiß nun, wer wer ist.'));
        return;
      }
      await reresolve({successes: 0, spent: ['§Doppelgänger'], note: `${name('Doppelgänger')}: ${L('blank face, the attack hits the copied hunter instead. Apply it to that hunter.', 'leere Seite, der Angriff trifft stattdessen den kopierten Jäger. Wende ihn auf diesen Jäger an.')}`});
    }
  });

  P('Glyphe des Terrors', {
    uses: ({actor}) => (api.isUsed(actor, 'Glyphe des Terrors') ? null : {id: 'glyph', label: L('Place a glyph', 'Eine Glyphe anbringen'), cost: {hex: 2}, max: 1, hint: L('once per round', 'einmal pro Runde')}),
    async react({actor, notes}) {
      await api.once(actor, 'Glyphe des Terrors', 'round');
      const n = E.effectValue(actor, '§Glyphe des Terrors') + 1;
      await E.addEffect(actor, '§Glyphe des Terrors', {value: n});
      notes.push(`${n} ${L('glyphs. At the start of every round each strikes a random hunter with a blood die of penalty levels.', 'Glyphen. Zu Beginn jeder Runde trifft jede einen zufälligen Jäger mit Blutwürfel Malusstufen.')}`);
    }
  });
  P('§Glyphe des Terrors', {
    async roundStart({actor, notes}) {
      const {hunters} = api.combatants();
      if (!hunters.length) return;
      for (let i = 0; i < E.effectValue(actor, '§Glyphe des Terrors'); i++) {
        const hunter = hunters[Math.floor(Math.random() * hunters.length)];
        const rolled = await api.bloodDice(1);
        const to = rolled > 0 ? await api.addInfluence(hunter, 'penaltyLevel', rolled) : num(A.influenceLevels(hunter).penaltyLevel);
        notes.push(`${name('Glyphe des Terrors')}: ${label(hunter)} – ${L('blood die', 'Blutwürfel')} ${rolled}, ${influence('penaltyLevel')} ${to}`);
      }
    }
  });

  P('Höllenschlund erzeugen', {
    uses: ({actor}) => (E.hasEffect(actor, '§Höllenschlund') ? null : {id: 'maw', label: L('Open the maw of hell', 'Den Höllenschlund öffnen'), cost: {hex: 1}, max: 1}),
    async react({actor, notes}) {
      await E.addEffect(actor, '§Höllenschlund');
      notes.push(`${L('On their turn every hunter either gives up 1 AP or rolls Muskelspiel at', 'In seiner Ini-Phase opfert jeder Jäger entweder 1 Ap oder würfelt Muskelspiel mit')} −${level(actor)}${L('. On a failure: a blood die of mind damage and only reactions this round.', '. Bei Misserfolg: Blutwürfel Geistschaden und in dieser Runde nur Reaktionen.')}`);
    }
  });
  P('§Höllenschlund', {
    async roundStart({actor, notes}) {
      if (actor.statuses?.has('dead') || !(await api.spendHex(actor, 1))) {
        await E.removeEffect(actor, '§Höllenschlund');
        notes.push(`${label(actor)} – ${name('Höllenschlund erzeugen')}: ${L('the maw closes.', 'der Schlund schließt sich.')}`);
        return;
      }
      notes.push(`${label(actor)} – ${name('Höllenschlund erzeugen')} (1 Hex): ${L('every hunter gives up 1 AP on their turn or rolls Muskelspiel at', 'jeder Jäger opfert in seiner Ini-Phase 1 Ap oder würfelt Muskelspiel mit')} −${level(actor)}${L('; failure: a blood die of mind damage, only reactions.', '; Misserfolg: Blutwürfel Geistschaden, nur Reaktionen.')}`);
    }
  });

  P('Chemische Explosion', {
    uses: () => ({id: 'blast', label: L('The hunters\' consumables explode', 'Die Verbrauchsgüter der Jäger explodieren'), cost: {hex: 2}, max: 1}),
    async react({notes}) {
      for (const hunter of api.combatants().hunters) {
        const count = await api.bloodDice(1);
        const amount = count > 0 ? await api.bloodDice(count) : 0;
        if (amount > 0) await api.damage(hunter, amount, {type: 'pain'});
        notes.push(`${label(hunter)}: ${count} ${L('consumables of the player\'s choice are gone', 'Verbrauchsgüter nach Wahl des Spielers sind verloren')}, ${pain(amount)}`);
      }
    }
  });

  // hunters attack an unseen enemy at −5: the group effect carries the penalty to every hunter's roll dialog
  const unseen = (target) => !!target && E.hasEffect(target, '§Unsichtbar');
  P('Unsichtbarkeit', {
    uses: ({actor}) => (E.hasEffect(actor, '§Unsichtbar') ? null : {id: 'vanish', label: L('Become invisible', 'Unsichtbar werden'), cost: {hex: 3}, max: 1}),
    async react({actor, notes}) {
      await E.addEffect(actor, '§Unsichtbar');
      await E.addCombatEffect({name: '§Unsichtbarer Gegner'});
      notes.push(`${label(actor)}: ${L('invisible. It loses all bonds and cannot be bound; attacks and comparative tests against it are at −5. It shows itself when it rolls an attack.', 'unsichtbar. Verliert alle Bindungen und kann nicht gebunden werden; Angriffe und vergleichende Proben dagegen −5. Wird sichtbar, sobald es eine Angriffsprobe würfelt.')}`);
    }
  });
  P('§Unsichtbar', {
    async preAttack({ctx, actor, notes}) {
      if (ctx.kind !== 'attack') return;
      await E.removeEffect(actor, '§Unsichtbar');
      (ctx.notes ?? notes).push(`${label(actor)} ${L('becomes visible.', 'wird sichtbar.')}`);
    }
  });
  P('§Unsichtbarer Gegner', {
    rollBonus: ({mode, target}) => (mode === 'attack' && unseen(target) ? -5 : 0)
  });

  const CHAOS = [
    [2, 2, L('Weapons with 3 or less base damage cannot be used.', 'Waffen mit 3 oder weniger Grundschaden können nicht eingesetzt werden.')],
    [3, 3, null],
    [4, 6, L('Consumables of every kind (elixirs, projectiles, poisons …) fail.', 'Verbrauchsmittel aller Art (Elixiere, Geschosse, Gifte …) versagen.')],
    [7, 7, L('Mobs are summoned as if a leader had spent 2 Hex on a summoning.', 'Es werden Bandengegner beschworen, als hätte ein Anführer 2 Hex für eine Beschwörung ausgegeben.')],
    [8, 8, L('Weapons with 6 or more base damage cannot be used.', 'Waffen mit 6 oder mehr Grundschaden können nicht eingesetzt werden.')],
    [9, 10, L('Weapons with 4 or 5 base damage cannot be used.', 'Waffen mit 4 oder 5 Grundschaden können nicht eingesetzt werden.')]
  ];
  P('Woge des Chaos', {
    uses: () => ({id: 'chaos', label: L('Roll on the table', 'Auf die Tabelle würfeln'), cost: {hex: 3}, max: 9}),
    async react({notes}) {
      const rolled = (await api.elixirDice(1)) + (await api.elixirDice(1));
      const row = CHAOS.find(([from, to]) => rolled >= from && rolled <= to);
      if (rolled === 3) {
        const parts = [];
        for (const leader of api.combatants().leaders) parts.push(`${label(leader)} +${await api.heal(leader, Math.floor(num(leader.system.health?.wound) / 2))}`);
        notes.push(`${rolled}: ${L('every leader regains half of the LP it has lost', 'jeder Anführer gewinnt die Hälfte seiner verlorenen Lep zurück')} (${parts.join(', ')})`);
      } else notes.push(`${rolled}: ${row?.[2] ?? ''} ${L('Until its next Ini phase; a new wave replaces the old one.', 'Bis zu seiner nächsten Ini-Phase; eine neue Woge ersetzt die alte.')}`);
    }
  });
}
