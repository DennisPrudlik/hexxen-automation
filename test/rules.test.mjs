import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../scripts/rules.mjs';
import * as S from '../scripts/syntax.mjs';

const hunter = (o = {}) => ({isHunter: true, armor: 1, lep: 20, buffer: 0, availableAp: 3, maxAp: 5,
  influences: {outerDamage: 0, innerDamage: 0, penaltyLevel: 0, impediment: 0},
  resources: {coups: 4, ideen: 3, ambition: 2, segnungen: 1, quintessenz: 0, rage: 0}, reduction: 0, immunities: [], ...o});
const npc = (o = {}) => ({isHunter: false, armor: 2, wound: 0, maxLep: 60, influences: {outerDamage: 0, innerDamage: 0, penaltyLevel: 0},
  resources: {}, reduction: 0, immunities: [], ...o});

test('weapon damage is base damage plus successes', () => {
  const r = R.resolveAttack({successes: 3, baseDamage: 4}, npc({armor: 0}));
  assert.equal(r.damage.gross, 7);
  assert.equal(r.target.lepLost, 7);
});

test('a parry removes successes one for one', () => {
  const r = R.resolveAttack({successes: 5, baseDamage: 2}, hunter({armor: 0}), {defense: 1});
  assert.equal(r.net, 4);
  assert.equal(r.damage.final, 6);
});

test('a defence that cancels every success makes the attack miss, whatever its base damage', () => {
  const r = R.resolveAttack({successes: 2, baseDamage: 9}, hunter(), {defense: 3});
  assert.equal(r.hit, false);
  assert.equal(r.target, null);
});

test('armour is taken off before life points', () => {
  const r = R.resolveAttack({successes: 5, baseDamage: 2}, npc({armor: 2}));
  assert.equal(r.damage.final, 5);
  assert.equal(r.target.value, 55);
});

test('buffer life points soak damage first and the rest carries over', () => {
  const r = R.damageHunter({lep: 20, buffer: 2, amount: 5});
  assert.deepEqual([r.buffer, r.lep, r.bufferLost, r.lepLost], [0, 17, 2, 3]);
  const j = R.resolveAttack({successes: 3, baseDamage: 4}, hunter({armor: 3, buffer: 10, lep: 25}));
  assert.equal(j.damage.final, 4);
  assert.equal(j.target.buffer, 6);
  assert.equal(j.target.lep, 25);
});

test('pain damage ignores armour but not the buffer; mind damage ignores both', () => {
  const pain = R.resolveAttack({successes: 2, baseDamage: 5, damageType: 'Sc'}, hunter({armor: 3, buffer: 4}));
  assert.equal(pain.damage.final, 7);
  assert.equal(pain.target.bufferLost, 4);
  assert.equal(pain.target.lepLost, 3);
  const mind = R.resolveAttack({successes: 2, baseDamage: 4, damageType: 'Ge'}, hunter({armor: 3, buffer: 4}));
  assert.equal(mind.damage.final, 6);
  assert.equal(mind.target.bufferLost, 0);
  assert.equal(mind.target.lep, 14);
});

test('hunters stop at -11 and lose their buffer below zero', () => {
  const r = R.damageHunter({lep: 2, buffer: 3, amount: 40, damageType: 'mind'});
  assert.equal(r.lep, -11);
  assert.equal(r.buffer, 0);
  assert.equal(r.status, 'critical');
  assert.equal(R.damageHunter({lep: 3, buffer: 0, amount: 5}).status, 'wounded');
  // no buffer use while already below zero
  assert.equal(R.damageHunter({lep: -2, buffer: 5, amount: 3}).lep, -5);
});

test('an enemy is defeated at 0 life points', () => {
  const r = R.damageNpc({wound: 55, max: 60, amount: 9});
  assert.equal(r.wound, 60);
  assert.equal(r.defeated, true);
});

test('influence riders count net successes, not damage', () => {
  const attack = S.parseAttack('Klauenhieb: Angriff 8, Schaden 2 + innerer Schaden (1 pro Angriffserfolg bei Lep-Verlust [Vergiftung])');
  const r = R.resolveAttack({...attack, successes: 3}, hunter({armor: 3}));
  assert.equal(r.damage.final, 2);
  assert.equal(r.influences.innerDamage.to, 3);
  assert.deepEqual(r.conditions, [{name: 'Vergiftung', influence: 'innerDamage'}]);
  // fully stopped by armour: "on LP loss" riders do nothing
  const none = R.resolveAttack({...attack, successes: 1}, hunter({armor: 3}));
  assert.equal(none.damage.final, 0);
  assert.deepEqual(none.influences, {});
});

test('"1 for every 2 successes" rounds down', () => {
  const e = S.parseEffect('Malus (1 für je 2 Angriffserfolge [Furcht])');
  assert.equal(R.effectAmount(e, 5, true), 2);
  assert.equal(R.effectAmount(e, 1, true), 0);
});

test('mob attacks: fixed successes, armour piercing, penalty levels', () => {
  const a = S.parseAttack('Schleimspucke: Erfolge 2, Schaden 3 + Panzerdurchdringer (ignoriert 1 Pw)');
  assert.equal(a.auto, true);
  const r = R.resolveAttack(a, hunter({armor: 1}));
  assert.equal(r.damage.final, 5);
  assert.equal(R.mobSuccesses(2, 2), 1);
  assert.equal(R.mobSuccesses(2, 5), 0);
  assert.equal(R.mobSuccesses(3, 1), 3);
});

test('paralysis is capped by the action points the armour allows; enemies never get it', () => {
  assert.equal(R.influenceLevel({type: 'impediment', current: 2, delta: 4, maxAp: 3}), 3);
  assert.equal(R.influenceLevel({type: 'outerDamage', current: 4, delta: 4}), 5);
  assert.equal(R.influenceLevel({type: 'impediment', current: 0, delta: 2, isHunter: false}), 0);
});

test('resource theft and attacker effects', () => {
  const a = S.parseAttack('Biss: Angriff 9, Schaden 3 + Lebenskraftentzug (–1 Coup und –1 Idee pro Angriffserfolg) + Blutheilung (+1 Lep pro Angriffserfolg bei Lep-Verlust) + Arkane Stärkung (+2 Hex bei Lep-Verlust)');
  const r = R.resolveAttack({...a, successes: 4}, hunter({armor: 1}), {defense: 1});
  assert.equal(r.resources.coups.to, 1);
  assert.equal(r.resources.ideen.to, 0);
  assert.equal(r.attacker.heal, 3);
  assert.equal(r.attacker.hex, 2);
});

test('AP-0 advantage, exploit weakness, additional damage dice', () => {
  const a = S.parseAttack('Hieb: Angriff 8, Schaden 4 + Ap-0-Vorteil (+3 Schaden, wenn Jäger 0 Ap hat) + Schwäche ausnutzen (+1 Schaden pro Malus-Stufe) + Zusatzschaden (2 Blutwürfel bei Lep-Verlust)');
  assert.deepEqual(a.effects.map((e) => e.type), ['ap0Boost', 'exploitWeakness', 'additionalDamage']);
  const target = hunter({armor: 2, availableAp: 0, influences: {outerDamage: 0, innerDamage: 0, penaltyLevel: 2, impediment: 0}});
  const r = R.resolveAttack({...a, successes: 2}, target, {extraDice: {2: 4}});
  assert.equal(r.damage.gross, 4 + 2 + 3 + 2);
  assert.equal(r.damage.final, 9);
  assert.equal(r.total, 13);
});

test('defence advantage reduces damage after armour; immunity blocks influences', () => {
  const r = R.resolveAttack({successes: 3, baseDamage: 5, effects: [{type: 'outerDamage', value: 1, per: 1}]},
    npc({armor: 1, reduction: 3, immunities: ['outerDamage']}));
  assert.equal(r.damage.final, 4);
  assert.deepEqual(r.influences, {});
  assert.equal(r.notes[0].key, 'immune');
});

test('Ini 0: two pain damage per level, outer and inner added', () => {
  assert.equal(R.ini0Damage(2, 3), 10);
  const {levels, removed} = R.reduceNpcInfluences({outerDamage: 1, innerDamage: 2, penaltyLevel: 3}, 2);
  assert.deepEqual(levels, {outerDamage: 0, innerDamage: 1, penaltyLevel: 3});
  assert.deepEqual(removed, {outerDamage: 1, innerDamage: 1});
});

test('comparative powers apply their effect per success of difference', () => {
  const p = S.parseOpposed('Terrorwelle: 12 gegen Geistesstärke, 1 Malusstufe pro Differenzerfolg [Furcht], 1 Hex pro Ziel (Gruppe)');
  assert.equal(p.skill, 'Geistesstärke');
  assert.equal(p.hexCost, 1);
  assert.equal(p.perTarget, true);
  assert.equal(p.scope, 'group');
  const r = R.resolveOpposed({successes: 6, effect: p.effect}, hunter(), 2);
  assert.equal(r.influences.penaltyLevel.to, 4);
  const pain = S.parseOpposed('Todesleuchten: 12 gegen Geistesstärke, 1 Sc pro Differenzerfolg, 1 Hex pro Ziel (Gruppe)');
  const d = R.resolveOpposed({successes: 5, effect: pain.effect}, hunter({armor: 3, buffer: 1}), 1);
  assert.equal(d.total, 4);
  assert.equal(d.target.bufferLost, 1);
  assert.equal(d.target.lepLost, 3);
  assert.equal(R.resolveOpposed({successes: 2, effect: p.effect}, hunter(), 4).hit, false);
});

test('hunter-count formulas', () => {
  assert.equal(R.evalHunterFormula('Jz + 2', 4), 6);
  assert.equal(R.evalHunterFormula('Jz x 15', 4), 60);
  assert.equal(R.evalHunterFormula('Jz', 3), 3);
  assert.equal(R.evalHunterFormula('2', 3), 2);
  assert.equal(R.evalHunterFormula('Jz – 1', 3), 2);
  assert.equal(R.evalHunterFormula('Jz / 2', 5), 2);
  assert.equal(R.evalHunterFormula('alert(1)', 3), null);
  assert.equal(R.evalHunterFormula('', 3), null);
});

test('notes of a compendium NPC are parsed into attacks, powers and traits', () => {
  const notes = `<h3>Attacken</h3><p>N: [[/hex 9g # &lt;b&gt;Fechtwaffe:&lt;/b&gt; Angriff 9, Schaden 2]]</p>
<p>F: [[/hex 8g # &lt;b&gt;Pistole:&lt;/b&gt; Angriff 8, Schaden 3]]</p><h3>Kräfte</h3>
<p><strong>@UUID[Compendium.x.y.Item.a]{ }  Abwehrvorteil: Fernkampf</strong>: Schaden aus Fernkampfangriffen wird um –3 reduziert</p>
<p><strong>@UUID[Compendium.x.y.Item.b]{ }  Hex-Macht</strong>: Jz + 2 Hex bei Start</p>
<p><strong>@UUID[Compendium.x.y.Item.c]{ }  Hex-Wachstum</strong>: Jz + 1 Hex in Ini 0</p>
<p><strong>@UUID[Compendium.x.y.Item.d]{ }  Immunität</strong>: innerer und äußerer Schaden</p>
<p>@UUID[Compendium.x.y.Item.e]{ }  N|F: [[/hex 10g # &lt;b&gt;Taubheit:&lt;/b&gt; 10 gegen Aufmerksamkeit, 1 Malusstufe pro Differenzerfolg [Taubheit], 1 Hex pro Ziel (Gruppe)]] [[/hp Aufmerksamkeit]]</p>
<p>@UUID[Compendium.x.y.Item.f]{ }  N|F: [[/hc &lt;b&gt;Versetzung:&lt;/b&gt; Nsc verliert alle Bindungen, 3 Hex]]</p>
<p>N|F: [[/hc &lt;b&gt;Biss:&lt;/b&gt; Erfolge 2, Schaden 2 +Panzerdurchdringer (ignoriert 1 Pw)]]</p>`;
  const p = S.parseNpcNotes(notes);
  assert.deepEqual(p.attacks.map((a) => [a.name, a.cost, a.dice, a.baseDamage, a.auto]),
    [['Fechtwaffe', 'N', 9, 2, false], ['Pistole', 'F', 8, 3, false], ['Biss', 'N|F', null, 2, true]]);
  assert.equal(p.opposed[0].skill, 'Aufmerksamkeit');
  assert.equal(p.opposed[0].effect.type, 'penaltyLevel');
  assert.equal(p.powers[0].name, 'Versetzung');
  const byType = Object.fromEntries(p.traits.map((tr) => [tr.type, tr]));
  assert.deepEqual([byType.defenseAdvantage.mode, byType.defenseAdvantage.value], ['ranged', 3]);
  assert.equal(R.evalHunterFormula(byType.hexStart.formula, 4), 6);
  assert.equal(R.evalHunterFormula(byType.hexGrowth.formula, 4), 5);
  assert.deepEqual(byType.immunity.influences.sort(), ['innerDamage', 'outerDamage']);
});

test('damage type abbreviations and action costs', () => {
  assert.equal(S.parseAttack('Schrei: Angriff 7, Schaden 4 Ge').damageType, 'mind');
  assert.equal(S.parseAttack('Feuer: Angriff 7, Schaden 5 Sc').damageType, 'pain');
  assert.deepEqual(S.parseCost('NN'), {melee: 2, ranged: 0, either: false});
  assert.equal(S.parseCost('N|F').either, true);
  assert.equal(S.parseAttack('Nur Text ohne Werte'), null);
});

test('a comparative power can carry several effects and conditions', () => {
  const p = S.parseOpposed('Blick des Verderbens: 13 gegen Geistesstärke, 1 Malusstufe + 1 Lähmungsstufe pro Differenzerfolg [Furcht, Verzauberung], 3 Hex (Einzeln)');
  assert.deepEqual(p.effects.map((e) => [e.type, e.value, e.condition]), [['penaltyLevel', 1, 'Furcht'], ['impediment', 1, 'Verzauberung']]);
  assert.equal(p.hexCost, 3);
  assert.equal(p.scope, 'single');
  const r = R.resolveOpposed({successes: 9, effects: p.effects}, hunter({maxAp: 4}), 4);
  assert.equal(r.influences.penaltyLevel.to, 5);
  assert.equal(r.influences.impediment.to, 4);
  assert.deepEqual(r.conditions.map((c) => c.name), ['Furcht', 'Verzauberung']);
  // enemies never take paralysis
  const n = R.resolveOpposed({successes: 5, effects: p.effects}, npc(), 0);
  assert.deepEqual(Object.keys(n.influences), ['penaltyLevel']);
});

test('one rider can name two conditions', () => {
  const a = S.parseAttack('Biss: Angriff 9, Schaden 2 + innerer Schaden (1 pro Angriffserfolg [Vergiftung, Krankheit])');
  const r = R.resolveAttack({...a, successes: 2}, hunter({armor: 0}));
  assert.deepEqual(r.conditions.map((c) => c.name), ['Vergiftung', 'Krankheit']);
});

test('hex growth per hunter with an influence is recognised as such', () => {
  const tr = S.parseTrait('Hex-Wachstum', '1 Hex in Ini 0 für jeden Jäger mit äußeren Schadensstufen');
  assert.equal(tr.perHunterWith, 'outerDamage');
  assert.equal(R.evalHunterFormula(tr.formula, 4), 1);
  const plain = S.parseTrait('Hex-Wachstum', 'Jz – 2 Hex in Ini 0');
  assert.equal(plain.perHunterWith, null);
  assert.equal(plain.conditional, false);
  assert.equal(R.evalHunterFormula(plain.formula, 5), 3);
  assert.equal(S.parseTrait('Hex-Wachstum', '2 Hex in Ini 0, wenn ein Jäger besiegt wurde').conditional, true);
});

test('comparative powers can take action points', () => {
  const shot = S.parseOpposed('Hexenschuss: 9 gegen Akrobatik, pro Differenzerfolg −1 Ap, 2 Hex (Einzeln)');
  assert.deepEqual(shot.effects.map((e) => [e.type, e.value, e.per]), [['ap', 1, 1]]);
  assert.equal(R.resolveOpposed({successes: 5, effects: shot.effects}, hunter(), 2).apLost, 3);
  const jet = S.parseOpposed('Wasserfontäne: 9 gegen Akrobatik, 1 Sc pro Differenzerfolg, –1 Ap für je 2 Differenzerfolge, 1 Hex pro Ziel (Gruppe)');
  const r = R.resolveOpposed({successes: 5, effects: jet.effects}, hunter({lep: 20, buffer: 0}), 0);
  assert.equal(r.total, 5);
  assert.equal(r.apLost, 2);
  // enemies have no action points to lose
  assert.equal(R.resolveOpposed({successes: 5, effects: shot.effects}, npc(), 0).apLost, undefined);
});

test('damage per resource point, damage dice and losses per life point', () => {
  const inferno = S.parseOpposed('Arkanes Inferno: 12 gegen Mystisches Wissen, bei Erfolg: 2 Ge pro Quintessenz des Jägers, 1 Hex pro Ziel (Gruppe)');
  assert.equal(inferno.effects[0].perResource, 'quintessenz');
  const burned = R.resolveOpposed({successes: 4, effects: inferno.effects}, hunter({lep: 20, buffer: 5, resources: {quintessenz: 3}}), 1);
  assert.equal(burned.total, 6);
  assert.equal(burned.target.lep, 14);
  assert.equal(burned.target.bufferLost, 0);
  assert.equal(R.resolveOpposed({successes: 4, effects: inferno.effects}, hunter({resources: {quintessenz: 0}}), 1).total, 0);

  const wave = S.parseOpposed('Wasserwelle: 10 gegen Akrobatik, 1 Malusstufe pro Differenzerfolg [Taumeln], 1 Blutwürfel Sc pro 2 Differenzerfolge, 3 Hex');
  assert.deepEqual(wave.effects.map((e) => [e.type, e.dice ?? null, e.per]), [['penaltyLevel', null, 1], ['pain', 'blood', 2]]);

  const scream = S.parseOpposed('Schrei der Sirene: 9 gegen Aufmerksamkeit, 1 Sc pro Differenzerfolg; –1 Ambition für je 2 verlorene Lep, 1 Hex pro Ziel (Gruppe)');
  const s = R.resolveOpposed({successes: 5, effects: scream.effects}, hunter({lep: 20, buffer: 0, resources: {ambition: 4}}), 0);
  assert.equal(s.total, 5);
  assert.equal(s.resources.ambition.to, 2);
});

test('what a power says beyond its numbers is kept as a reminder', () => {
  const blood = S.parseOpposed('Kochendes Blut: 9 gegen Unempfindlichkeit, 1 Sc pro Differenzerfolg, bei mindestens 1 Lep-Verlust: Jäger verliert 1 Blutwürfel Coups oder Ideen nach eigener Wahl, 1 Hex pro Ziel (Gruppe)');
  assert.match(blood.rider, /Coups oder Ideen/);
  assert.equal(S.parseOpposed('Blitz: 9 gegen Unempfindlichkeit, 1 Sc pro Differenzerfolg, 1 Hex pro Ziel (Gruppe)').rider, undefined);
});

test('traits: ethereal body, dice regeneration, old-style notes', () => {
  const eth = S.parseTrait('Ätherischer Körper (-3)', '-3 Schaden durch Waffen; immun gegen alle anhaltenden Einflüsse');
  assert.deepEqual([eth.type, eth.value], ['ethereal', 3]);
  assert.equal(S.parseTrait('Regeneration', 'Ini 0: 1 Elixierwürfel Lep').dice, 'elixir');
  assert.equal(S.parseTrait('Regeneration', 'Ini 0: Jz x 2 Lep').conditional, false);
  assert.equal(S.parseTrait('Regeneration', 'Ini 0: +5 Lep für 1 Hex im Vorrat (max. 15 Lep), Hex wird dadurch nicht verbraucht').conditional, true);
  const notes = S.parseNpcNotes('<p><b>@Compendium[hexxen-1733-bdr.npc-ability.abc]{ }  Teufelsterror:</b> +1 Lep pro Malusstufe aller Jäger</p>'
    + '<p><strong>@UUID[Compendium.x.y.Item.z]{ }  Explosiv</strong>: Lep 0: 3 Blutwürfel Schmerzschaden gegen gebundene Jäger</p>'
    + '<p>@UUID[Compendium.x.y.Item.q]{ }  N|F: [[/hc &lt;b&gt;Blutmagie:&lt;/b&gt; Lep - (Jz x 2), erhalte Jz Hex]]</p>');
  assert.deepEqual(notes.traits.map((tr) => tr.name), ['Teufelsterror', 'Explosiv']);
  assert.deepEqual(notes.powers.map((p) => p.name), ['Blutmagie']);
});

test('passive bonuses of upgrade effects are added up', async () => {
  const {passiveBonuses} = await import('../scripts/powers/passive.mjs');
  const p = passiveBonuses(new Set(['Resistenz des Jägers', 'Resistenz des Soldaten II', 'Schnelligkeit des Jägers', 'Fechtkunde I', 'Fechtkunde II', 'Bibelkunde I', 'Seelsorger', 'Duellant']));
  assert.deepEqual([p.lep, p.ini, p.coups, p.ideen, p.either], [4, 1, 2, 1, 0]);
  assert.deepEqual(p.skills, ['Redekunst']);
});

test('reduceNpcInfluences: locked influences stay, costly ones take more symbols', () => {
  const locked = R.reduceNpcInfluences({outerDamage: 1, innerDamage: 2, penaltyLevel: 1}, 3, {locked: ['innerDamage']});
  assert.deepEqual(locked.levels, {outerDamage: 0, innerDamage: 2, penaltyLevel: 0});
  const costly = R.reduceNpcInfluences({outerDamage: 0, innerDamage: 2, penaltyLevel: 1}, 3, {cost: {innerDamage: 2}});
  assert.deepEqual(costly.levels, {outerDamage: 0, innerDamage: 1, penaltyLevel: 0});
  assert.deepEqual(costly.removed, {innerDamage: 1, penaltyLevel: 1});
});

test('comparative powers: a condition in brackets does not decide the effect type', () => {
  const p = S.parseOpposed('Geistersturm entfesseln: 10 gegen Geistesstärke oder Mystik, 1 innere Schadensstufe + 1 Malusstufe (Geistersturm) pro Differenzerfolg, 1 Hex pro Ziel (1–3 Ziele)');
  assert.equal(p.skill, 'Geistesstärke oder Mystik');
  assert.deepEqual(p.effects.map((e) => e.type), ['innerDamage', 'penaltyLevel']);
  const q = S.parseOpposed('Arkanes Inferno: 9 gegen Mystik, bei Erfolg: 2 Ge pro Quintessenz des Jägers, 1 Hex pro Ziel (1–3 Ziele)');
  assert.equal(q.effects[0].type, 'mind');
  assert.equal(q.effects[0].perResource, 'quintessenz');
});

test('comparative powers: two effects joined by "und", each with its own condition', () => {
  const p = S.parseOpposed('Decke aus Eis: 13 gegen Unempfindlichkeit, 1 Lähmungsstufe [Festgesetzt] und 1 äußere Schadensstufe [Erfrierung] pro 2 Differenzerfolge, 2 Hex pro Ziel (Gruppe)');
  assert.deepEqual(p.effects.map((e) => [e.type, e.value, e.per, e.condition]), [['impediment', 1, 2, 'Festgesetzt'], ['outerDamage', 1, 2, 'Erfrierung']]);
  assert.equal(p.hexCost, 2);
  assert.equal(p.perTarget, true);
  // one bracket for both parts still works
  const q = S.parseOpposed('14 gegen Geistesstärke, 1 Malusstufe + 1 Lähmungsstufe pro Differenzerfolg [Furcht, Verzauberung], 3 Hex (Einzeln)');
  assert.deepEqual(q.effects.map((e) => [e.type, e.condition]), [['penaltyLevel', 'Furcht'], ['impediment', 'Verzauberung']]);
});

test('riders: spellings of the AP-0 advantage, and riders the engine leaves to the packs', () => {
  assert.equal(S.parseEffect('Ap0-Vorteil (+3 Schaden, wenn Jäger 0 Ap hat)').type, 'ap0Boost');
  assert.equal(S.parseEffect('Ap-0-Vorteil (+3 Schaden, wenn Jäger 0 Ap hat)').value, 3);
  const a = S.parseAttack('Aseneisaxt Erfolge 15, Schaden 4 + äußerer Schaden (je 1 pro Angriffserfolg [Erfrierung]) + Wille der Götter (5 Mindesterfolge)');
  assert.deepEqual(a.effects.map((e) => e.type), ['outerDamage', 'custom']);
  assert.equal(S.parseEffect('Bewegungsentzug (–1 Ap pro Erfolg, verursacht keine Lähmungsstufen)').type, 'custom');
});

test('creature notes: a linked environment effect keeps its name', () => {
  const notes = '<p><strong>@UUID[Compendium.x.y.JournalEntry.a.JournalEntryPage.b#hex-macht]{ } Hex-Macht</strong>: (Jz + 2 Hex bei Start)</p>'
    + '<p><strong>Typische Umgebungseffekte</strong>: @UUID[Compendium.x.y.JournalEntry.a.JournalEntryPage.b#horde-(x)]{Horde} (Jz Schwarzalben-Späher) + @UUID[Compendium.x.y.JournalEntry.a.JournalEntryPage.b#miasma]{Miasma}</p>';
  const profile = S.parseNpcNotes(notes);
  assert.equal(profile.traits.find((tr) => tr.name === 'Typische Umgebungseffekte').text, 'Horde (Jz Schwarzalben-Späher) + Miasma');
  assert.equal(profile.traits[0].name, 'Hex-Macht');
});

test('with a deep buffer the buffer soaks below zero and is kept', () => {
  const r = R.damageHunter({lep: -2, buffer: 6, amount: 4, damageType: 'pain', deepBuffer: true});
  assert.equal(r.lep, -2);
  assert.equal(r.buffer, 2);
  const s = R.damageHunter({lep: 1, buffer: 3, amount: 6, deepBuffer: true});
  assert.equal(s.lep, -2);
  assert.equal(s.buffer, 0);
  assert.equal(R.damageHunter({lep: -2, buffer: 6, amount: 4, damageType: 'mind', deepBuffer: true}).buffer, 6);
});

test('a summoning lists its creatures', () => {
  assert.deepEqual(S.parseSummons('7|8: Hetzender SchemenBdR2 (3 für 1 Hex)'), [{name: 'Hetzender Schemen', level: null, count: 3, cost: 1, unit: 'hex', dice: null}]);
  const two = S.parseSummons('N|F: Werwolf-Welpe (Bande 1, 3 für 1 Hex), Wolf (Bande 2, 2 für 1 Hex)');
  assert.deepEqual(two.map((s) => [s.name, s.level, s.count, s.cost]), [['Werwolf-Welpe', 1, 3, 1], ['Wolf', 2, 2, 1]]);
  assert.deepEqual(S.parseSummons('Todesschwinge, Bande 2, 2 für 1 Hex').map((s) => [s.name, s.count]), [['Todesschwinge', 2]]);
  assert.deepEqual(S.parseSummons('Schlickknecht (2 für 3 Lep)')[0], {name: 'Schlickknecht', level: null, count: 2, cost: 3, unit: 'lep', dice: null});
  assert.equal(S.parseSummons('Werwolf-Welpe (Bande 1, 3 für 1 Elixierwürfel Lep)')[0].dice, 'elixir');
  assert.deepEqual(S.parseSummons('7|8: Spinnenbrut (2 für 1 Hex), Tarantel (3 für 1 Hex)').map((s) => s.name), ['Spinnenbrut', 'Tarantel']);
  assert.deepEqual(S.parseSummons('Zaubernder wird unsichtbar, 2 Hex freistehend'), []);
});

test('creature names are tried in singular and plural', () => {
  assert.ok(S.nameForms('Mooralben').includes('Mooralb'));
  assert.ok(S.nameForms('Giftspinnen').includes('Giftspinne'));
  assert.ok(S.nameForms('Tiefenechse').includes('Tiefenechsen'));
  assert.equal(S.nameForms('Wandelnde LeicheBdR')[0], 'Wandelnde Leiche');
});

test('a transformation gives its numbers', () => {
  const s = S.parseShape('Kkr +4, Ath +1, Ges –1, Ini +2; Werwolf-Reißen (Kkr), Schaden 5 + Malus (je 2, Furcht), Krallen (Ath +As), Raserei (LEP < 50%: Bonus +2)');
  assert.deepEqual(s.attributes, [{key: 'strength', delta: 4}, {key: 'athletics', delta: 1}, {key: 'dexterity', delta: -1}]);
  assert.equal(s.ini, 2);
  assert.equal(s.armor, null);
  assert.deepEqual(S.parseShape('Kkr +3, Ath +2, Ges −4, Ini +2, Pw 2 (Fell)').armor, {set: 2});
  assert.deepEqual(S.shapeOfName('Stepan, Werratte (Menschengestalt)'), ['Stepan, Werratte', 'Menschengestalt']);
  assert.equal(S.shapeOfName('Rosenritter'), null);
});
