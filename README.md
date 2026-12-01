# HeXXen 1733 – Automation

Add-on module for the official **hexxen-1733** system on Foundry VTT (system 3.0.3–3.0.6, Foundry 13/14).
It leaves the system, your world and the rulebook modules as they are and adds the part the system does not do:
resolving attacks.

> **Status: 0.2.0, early version.** The attack workflow was tested live on system 3.0.6 (GM and player seat). The
> power framework and the first hunter powers are new in this version and still need play-testing.

## What it does

**Attacks**

- A hunter rolls a weapon skill with tokens targeted: damage is base damage + successes, the enemy's armour value is
  taken off, the rest goes to its life points. Enemies do not react, so this happens at once.
- An enemy attacks a hunter: the hunter gets a reaction card with **Dodge**, **Parry** (one button per melee weapon
  skill, not offered against ranged attacks) and **No reaction**. The buttons open the system's normal roll dialog,
  so AP, Coups and Ideas are spent as usual. The defence successes are taken off the attack, then armour, buffer LP
  and life points are handled. A hunter with no AP left takes the hit without a card.
- Pain damage ignores armour, mind damage ignores armour and buffer LP. Hunters stop at −11.
- Every result is posted as a card with the calculation and an **Undo** button for the GM.
- No targets when rolling? The roll card has an **Apply to targets** button.

**Riders (Schadenszusätze)**

Outer damage, inner damage, penalty and paralysis per success (also "1 for every 2" and "on LP loss"), Coup, Idea,
Ambition, Blessing, Quintessence and Rage theft, blood healing, arcane surge, armour piercing, AP 0 advantage,
Hex charge, mob support, exploit weakness and additional damage dice are applied. Shove, waiting time, multiple
hits and mob traitor are shown as a reminder.

**Enemies from the compendia**

The official bestiaries keep attacks as text in the notes (`Angriff 9, Schaden 2 + äußerer Schaden (1 pro
Angriffserfolg [Blutung])`). The module reads that notation directly from the roll, so the inline roll links on
the enemy sheet work as they are. Mob attacks with fixed successes lose one success per two penalty levels;
leaders roll Janus dice against their penalty levels. The GM header button **Structure attacks from notes** turns
the text into the system's structured attacks if you prefer buttons on the sheet.

Traits read from the notes: defence advantage (melee/ranged), immunity, resistance, Hex power, Hex growth,
regeneration (fixed, by number of hunters or rolled), ethereal body.

Links in a creature's sheet text act for that creature, whichever token is selected.

**Enemy traits and action powers (core rules)**

- Applied on their own: Gegenschlag, Explosiv, Schleicher der Finsternis, Bandendeckung, Teufelsterror, Raserei
  (thresholds are watched; "+X Hex" is added, everything else is announced), Schildwache and Bandenwiderstand
  (Janus die; the attack is taken back when it fizzles), Anrückende Horde, Todesreife, Reittier.
- Buttons for the GM on the result card, paid in Hex where the trait costs Hex: Schicksalserfolg (a missed roll
  wins with 1 success), Zauberverbrennung (+2 damage per Hex), Tarnung der Geister (damage −5), Lebensverbindung,
  and, because the module does not track bonds, Zusammenrotten and Einzelkämpfer (the attack is worked out again
  with the bonus).
- Reminders at the right moment: Wildheit, In die Enge getrieben, Chaotisches Verhalten, Feigheit, Aura der
  Verzückung, Amorpher Körper and Riesig against insidious attacks.
- Action powers without a roll get a GM card when they are clicked in the sheet: Hex-Heilung, Blutmagie, Arkanes
  Wissen, Giftwolke, Schutzfeld, Seelenfressen, Leid ausnutzen, Tod im Schlaf, Unholdfeuer, Bandenstärke, Heilendes
  Mondlicht, Bandenexplosion, Beschwörung and Blutbeschwörung. Powers that hit chosen hunters use the GM's current
  targets. Any other power that names a Hex cost gets a **Pay Hex** button.
- Comparative powers also take AP ("pro Differenzerfolg −1 Ap"), roll damage dice ("1 Blutwürfel Sc pro 2
  Differenzerfolge"), deal damage per resource point and take resources per life point lost. What a power says
  beyond that is shown on the card as a reminder.

**Hunter powers: the action panel**

Hunter sheets get a lightning-bolt button in the window header (also "Power actions" in the sheet's menu). It lists
what the hunter's powers allow as an action or free action, with the cost: Hürden überwinden, Gerechter Zorn, Ikone,
Kraftreserven, Markierung, Fecht-Etikette, the five Heilige Auren, Astrologie, Guerillakampf, Aufbegehren, Gift
versprühen, Tödliche Substanzen and more. A click takes the cost and applies the effect; powers that need a target
use the tokens the player has targeted. Actions with a roll (Strafe Gottes, Feuerregen, Tod der Ungerechten, Worte
des Herrn, Gelände sondieren, …) open the normal roll dialog and act on the result. Auras, marks and similar effects
last until the fight ends and are removed then. At the bottom the panel adds up the passive bonuses of the hunter's
upgrade effects (LP, Ini, Coups, Ideas, skills) so they can be checked against the sheet.

**Hunter powers: buttons on the result card**

- For the attacker after the attack: Panzerschmetterer, Gotteskraft, Geisterschlag, Verkrüppeln, Schneller Tod,
  Stangenwirbel, Passgenauer Treffer.
- For the hunter who was hit: Stange verankern, Arret-Stoß, Gegenschlag, Nachteil überwinden, Zauberwerk
  durchkreuzen, besides the reactions of the first batch.
- For hunters standing by: Lücke in der Panzerung, Märtyrer, Passgenauer Treffer, Nachteil überwinden, Zauberwerk
  durchkreuzen. The button carries the name of the hunter who may use it.
Where a power changes the attack itself (ignore armour, ignore riders, armour +1), the result is taken back and
worked out again. Taking back works by difference, so damage dealt in between stays.

**Gear of the core rules**

Gear is matched by the name of the item on the hunter's sheet; consumables lower its quantity.

- Elixirs are in the action panel: drink (1 AP in a fight) or give to the targeted hunter (2 AP). The elixir die is
  rolled and applied: life points, buffer LP, Coups, Ideas, or influence levels taken off.
- Weapon poisons appear as buttons on the result card after a dagger attack that cost life points (also fencing
  weapons, swords and crossbows with the matching gear or power): Schwächegift, Wundgift, Feuergift, Einfaches and
  Effektives Waffengift, Lotusgift, Gift des Erstarrens. Resistance, immunity and vulnerability to fire are respected.
- Projectiles appear after a hit with Wurfwaffen: Blitzbombe, Brandgeschoss, Frostbombe, Säurebombe, Wurfgranate,
  Schmierbombe. Explosivgranate and Nebelbombe are in the action panel. Mächtiges Schießpulver is ticked in the
  roll dialog of a pistol or musket attack.
- Mechanikum apparatus: the "+1 success for 1 Kp" devices and Waffenhalterung are ticked in the roll dialog,
  Vibrierende Klinge and Zielsystem are buttons after the attack, Bewegungsunterstützer, Linsensystem, Kraftquelle
  and Panzerplatten act at the start of a fight.
- Unikate: Donnerschuss weapons, silver weapons, Entflammbares Schwert, Feuerbolzen-Armbrust, Repetier-Armbrust,
  Schnellschuss-Pistole, Wirbel weapons, Schleuder weapons, Blendender Kürass, Feuerpanzer.

**Fibel des Jägerhandwerks**

Mystiker (Quintessence powers, Zauberentladung, Magischer Funken), Reiter (a mount/dismount switch in the action
panel; saddle bonuses, the −3 for shooting from the saddle, Niederreiten, Überspringen), Garde-Offizier (battle
tactics for the whole group), Elitegrenadier, Hand Gottes, Komtur, Monsterjäger (beast ammunition is ticked in the
roll dialog: Silberkugel, Geweihte Kugel, Teufelsbolzen, Feenbolzen, Erlöserbolzen, Schmerzbolzen, Fluchkugel,
Explosionskugel), Waffenerfinder and a dozen combination weapons. The spells of the Mystische Tradition are items
of their own (see "Spell items" below). Horses as fighters of their own and the powers built on them are not
automated.

**Hexenjagd**

- Hexenmystiker: Hand auflegen, Mystizismus, the blood rituals, and the folk curses. Mystik der Flüche curses a
  leader (with a roll) or the targeted mobs; the curse effects (Fluch des Unglücks, der Schmerzen, der Zwietracht,
  des Chaos, des Scheiterns) then work on cursed enemies only.
- Herbal remedies are used from the action panel or after an attack and counted down: Bannpulver, Glitzerpulver (a
  button on every ranged attack or power against the protected hunter until the Janus head falls), Heilungssalbe,
  Notfallabsud, Irrwischkraut, Zauberkraut, Wundtrank, Hexengift, Warzengift, Verhextes Wasser (lifts an enemy's
  immunities until the next round). Kräuteressenzen burns one for an Idea.
- Hexenfeind: Erzfeind Hexen at the start of a fight, Hexenjäger adds the weapon's AP cost as damage against
  witches, Geistiger Schutz and Verhör win a comparative test outright at five successes, Hexenwerk durchkreuzen and
  Fluch des Scheiterns answer whenever an enemy pays Hex.
- The professions Purgator, Okuluth, Investigator, Feuerprediger, Mariannen-Streiterin and -Seelsorgerin,
  Freischaffender Hexenjäger, Hexenrichter and Vigilant: Flammenexplosion, Heiliger Zorn and Schuldig! as attacks
  from the panel, Absichten durchschauen and Das Gezücht herausfordern as buttons on the result card, guilt points
  for the Hexenrichter, resources when a comrade falls, and reminders where the table has to rule.
- White witches: put a state item called "Weiße Hexe" on the sheet and two esprit stars count as one success. The
  witch powers (Arkanes Leuchtfeuer, Den Tod besiegen, Wurzelranken, Mächtige Heilung, Tiere beschwören, …) are in
  the action panel.
- "Witch" is read from an enemy's name and notes (Hexe, Hexen…, Zauber…). Status (hunted/in hiding), corruption,
  downtime actions and EH/MH boxes stay with the table; the cards say when to cross one off.

**Hexenzorn**

- The new enemy powers of the appendix. Without a roll, as a GM card with buttons that take the Hex and apply the
  effect: Den Götzen beschwören (every totem is −1 on all hunter tests), Opfer für den Meister, Feuer verschlingen,
  Fleisches Untertan, Freiwillige Explosion, Körper aus Eis, Macht der Kelten (heals at Ini 0), Magischer Pfeil,
  Schrei der Sirene, Schutzzauber (a real immunity until the fight ends), Sphäre des Blutes (pays its Hex and adds
  the impediment level every round), Tausend Taranteln, Unbezwingbare Diener. Powers that last "until the enemy's
  next Ini phase" have a second button to end them.
- The comparative powers of the book are read from the creature's notes like any other. Herz aus Eis gives its five
  levels on the first success of difference; Sündige Gedanken lowers the maximum of Blessings on the sheet.
- In die Schatten is a button on a ranged hit against the mob; Tanzplatzresistenz lowers the damage of weapons
  under 3 base damage.
- Witches' magic items in the hands of hunters: Alraunenelixier, Libellentrank, Trank der Hekate, Topf der
  Finsternis, Miniaturhelfer, Flugsalbe, Nachtmahrgift (weapon poison), Trank der schönen Maid, Hexenpuppe (+2 in
  the roll dialog when working a curse). A witch drinks Alraunenelixier or Trank der Hekate from a GM card.
- Not automated: the book's optional conditions (Entrückung, Schlechtes Gewissen, Spinnenfluch, Tollwut,
  Verschmutzung), environment effects, rituals, witch signs and the slow-acting items (Bilsenrauschpulver,
  Geistesparasit, Gift des ewigen Schlummers, Hörigkeits- and Liebestrank).

**Teufelspakt**

The book has no hunter powers; this is the demons' side.

- Traits: Baphomets Segen (two buttons on the result card: half the damage for 1 Hex, none for 2), Teuflische
  Schnelligkeit (raises the creature's initiative in the tracker by 2 after five successes, up to double), Klebriger
  Körper (a punch gives the hunter a blood die of impediment levels; for weapons the card asks for the test),
  Schnelle Raserei (a reminder at the start of each round).
- Action powers as GM cards: Doppelgänger (then a Janus button on hits against it), Glyphe des Terrors (each glyph
  strikes a random hunter at the start of every round), Höllenschlund erzeugen (pays its Hex every round or closes),
  Chemische Explosion, Unsichtbarkeit (hunters attack it at −5 in the roll dialog until it attacks), Woge des Chaos
  (rolls on the table).
- The comparative powers (Paranoia verursachen, Halluzinationen, Fesseln, Arkanes Inferno, …) are read from the
  creature's notes. Offene Wunden, the riders Lepröser Verfall and Experimenteller Effekt, Ablenkend and the
  environment effects come as text on the card only.

**Teufelsbann**

- Verbanner: Ambition at the start of a fight, Dämonenjäger (+2 base damage on a focused attack against an
  unnatural enemy), Dämonen-Nemesis, Reaktivbannung (a button after a defence with five successes), Austreibung
  (once the test is won the enemy has no traits except vulnerabilities until Ini 0), Der Stählerne Kampf (marks a
  leader; every hunter then finds "strike the marked enemy" in the action panel), Kombinatorik des wahren Namens
  (tick "True name" in the roll dialog: esprit stars count double).
- Anrufer: the summonings and powers of Dämonen beschwören, Teufelsdiener, Teufelswut, Infernale Raserei, and the
  demonic glyphs: place a glyph for 2 AP, wake it each round for 1 Quintessence. Glyphs of doom are counted and
  strike a random hunter at the start of every round.
- Professions: Sphärenprotektor (Nexuskrieger, Ätherspürsinn), Geläuterter (Geheime Rituale, Zorn des Büßers),
  Gezeichnete (put the mutation's name on the sheet as a state item: Geschuppte Haut, Hörner, Tentakelhaare,
  Pulsierendes Geflecht, …), Freie Mägde Gottes (the tattoo effects, Vielseitige Waffennutzung, Verbissenheit),
  Exorzist (Kleiner and Großer Exorzismus, Heiliger Choral), Höllenkoch, Freier Dämonenjäger (Heilige Kraft as a
  button for the attacker or a comrade, Einschwören, Gabe des Sterbenden).
- Höllenkoch: demonic ingredients are an item called "Dämonische Zutat" with a quantity; the dishes use one up.
- Höllenprominenz: Infernale Insignien, Infernale Reputation (a mob's hit is turned into a miss for 1 AP), and the
  game for your soul with its soul markers: pain damage at every Ini 0, the moves in the action panel, LP back when
  the fight ends.
- Corruption is read from the sheet. Hass des Teufels and Infernale Insignien change it and put it back.
- Comparative tests against an enemy's Wil (Austreibung, Der Stählerne Kampf) show the hunter's successes and the
  enemy's dice; the GM rolls and presses the follow-up.
- Left to the table: rerolls (Dämonenbann), Bannsiegel, Widerstand gegen Teufelsmacht, Teuflische Mutation as a
  purchase, the remaining mutations (Schwanz, Dornenhaut, Schleimige Haut, Schwarzes Blut, Ledrige Schwingen),
  Tätowierung der Schnelligkeit, initiative changes in general, Homunkuli and Dz as stock you count yourself.

**Mare Monstrum**

- Seefahrer: boxes in the roll dialog for "on a ship or in the water" (Meine Heimat ist das Meer, Enterspezialist,
  Seemannswaffen, Seilschwinger, Nautik), Seilschutz, Netzangriff, Seile durchschlagen and Löse die Taue against
  the targeted mobs, Kanonier as an attack with base damage 10, Harpunier, and Steuermann: its navigation markers
  belong to the group and every hunter spends them from the action panel.
- Schatzjäger, Assassine (Todeshieb is a box on a punch: a mob dies when the successes reach its level, against a
  leader every two successes ignore one armour; Skrupellosigkeit adds your corruption once per fight), Seeräuber,
  Johanneus-Bruder (Mystik des Teufels, Waffenöl, Göttliche Essenz).
- Items with a quantity on the sheet: "Waffenöl", "Göttliche Essenz", "Assassinendroge".
- The book is written for the first edition. Skills follow Ulisses' conversion rules for the second edition:
  Erkennen → Recherche, Wissensgebiete → Akademisches Wissen, Land und Leute → Praktisches Wissen,
  Schiffsnavigation → Seefahrt, Schleuder → Wurfwaffen. A roll with the old name is accepted too. The effect
  keywords (Gestik, Sicht …) are ignored, as those rules say.
- Heroen: Donnerkeil as a ranged attack from the action panel, Flinkheit der Artemis, and boxes in the roll dialog
  for Albenblut, Poseidons Atem, Flügel des Hermes and Helm des Hades.
- Not automated: sea travel and ship battles, Beute verprassen, and the Heroen powers that remove two influence
  levels instead of one (the system makes that roll).

**Mare Monstrum Obscura**

- Traits: Ätherschritt (a button on the result card, 2 Hex: no damage from this attack), Blutwachstum (blood
  markers when a hunter loses LP; heals at Ini 0), Geschossabwehr, Versteckte Klinge (an elixir die of pain damage
  back at a hunter who hits with five or more successes), Sirenenaura, Aura des Wahnsinns and Unzerstörbare
  Panzerung as reminders.
- GM cards: Waffenaufwertung (its mobs hit with one more success per marker), Panzerverbesserung, Droge der
  Assassinen, Glutofen (keeps the glow level), Wasserfontäne, Wüstenwind beschwören (storm markers, three ways to
  spend one).
- First-edition book, converted: fire damage is pain damage, the graded conditions are dropped.
- Not automated: Meeresstrudel and Schiffswürger (they act on ships), the three Verwandlung powers, Atlantische
  Relikte, Wellen, Nachfolger, Abtauchen. They show as text with a Hex button where a cost is named.

**Handbuch der Sorbonnik**

- Construction points (Kp, shown as CP in English): the maximum is 15, 20 with Effizientes Arbeiten, one less per
  prosthesis. "Make CP" in the action panel outside of a fight asks for a Handwerken roll (Effizientes Arbeiten and a
  Wundersame Werkbank are counted in). CP above the maximum go into a Sorbonnische Verarbeitungsanlage (15) or the
  chest's Seelenkraftspeicher (5) and are taken out from the panel between fights.
- Konstrukteur, added to the core pack: Schredderwaffen (a button after a gun or crossbow attack with five
  successes, for the shooter and for the Konstrukteur standing by) and Praktische Helfer (a box on skill tests).
- Sorbonniker (Plündern und lernen pays out when the fight ends, three times for constructs), Gliedmaßenkünstler
  (Organisches Mechanikum, the five implants, prostheses), Äthermystiker (the six ether devices, Seelenfressen,
  Ätherverbindung), Apparitor (Seelenlichtparade, Seelenlichtwerfer, four Unikate), Seelenritter (Schutz und Wissen,
  Feindmagnet, four Unikate), Abgrundmechaniker (Abgrundwissen, Explodierende Unikate, three Unikate that roll a
  HeXXen die), Äthermeister (Wissensvorrat, Technische Erleuchtung).
- Machinae with rules for a fight: Blitzfänger (the die picks the victim), Seelentrichter, Abwehrvorrichtung,
  Adaptive Barrikaden, Seelenlicht-Geschütz „Inferno“, Seelenlichtfänger, Seelenlichtlampe, the Geisterdestille and
  its Seelenschnaps (−1 on every test per point of Quintessence until it is used up).
- Items the pack looks for on the sheet, under these names: the implants, ether devices, Unikate and machinae as
  the book calls them; "Armprothese" and "Beinprothese" (quantity 1–2); and for the extensions of the Sorbonnisches
  Ross and the Wundersame Truhe "Ross-Feueratem", "Ross-Klinge", "Eingelassener Sitz", "Selbstschusspistole",
  "Schutzfunktion", "Seelenkraftspeicher".
- By hand: a prosthesis lets a hunter fight on below −11 LP, but the sheet stops at −11 (the card says where the
  hunter really drops out). Initiative from the Schnelligkeitsschub, the shared resources of an Ätherverbindung,
  MH boxes and bonds are announced, not tracked.
- Not automated: building machinae and their components, upkeep, the vehicle and its extensions outside of a fight,
  Taureau and Andromechanikum (they fight as extra combatants), mounted combat with the Sorbonnisches Ross.

**Geheimnisse der Sorbonnik**

- Charges (Ladungs-Punkte) of constructs: Start-Ladung and Aufladung fill them, Überladung burns the creature above
  five, and the Ini 0 card says how many it holds. A charge serves one effect per round and is not used up.
  Ladungszauberei puts the charges that are still free into the creature's Hex, so every Hex button works with
  them; what was not spent is taken out again at Ini 0. Pay such Hex through the buttons, not on the sheet.
- Spending charges: Selbstreparatur and Ladungsbogen (GM cards with one button per number of charges; the arc asks
  the hunter for an Ausweichen roll that takes the damage down point by point), the rider "+ Ladungsmacht", and
  Ladungsexplosion when the creature falls.
- Other traits and powers: Schmerzimmunität (pain damage and its side effects do nothing, also from powers and
  machinae), "+ Flächentreffer" (the reaction card offers no parry), Massenaura, Verankern, Vorteilhafte Position
  and Ziel markieren (their bonus is rolled as extra dice on the creature's attack).
- Sabotierbar: every hunter's action panel offers "sabotage with <weapon>" – the melee attack is rolled with
  Handwerken, and each esprit star takes 1 off the construct's armour for the rest of the fight.
- Environment effects Seelenlichtfänger, Seelenfallenbetrieb and Sorbonnik-Werkstatt: a creature that names one
  under "Typischer Umgebungseffekt" brings up a GM card at the start of the fight to switch it on. The hunters
  work against it with a group test from their action panel. While a Seelenlichtfänger runs, every use of CP
  costs 1 more (taken automatically; the buttons still show the normal price). The hunters' own Seelenlichtfänger
  from the Handbuch switches the same effect.
- Faust-Laudanum and Muscarit as items with a quantity; the card counts the doses for the addiction test.
- Not automated: the creatures themselves (write their stat block into the notes of a creature as the bestiaries
  do), Beritten, Stationär and Langsam (bonds and movement), addiction points, soul-light expeditions and their
  income, the 10-CP limit under a Seelenlichtfänger.

**Jäger der Britischen Inseln**

- Feenzauberer: Albenblut (2 pain damage for 1 Quintessence), Quintessenz-Entladung as a ranged attack from the
  action panel, Albenzauberei (Illusionsgeräusche, Bedrohliche Illusion and Waffenbann as buttons on the result
  card, Elementarmeister lends an enemy a vulnerability for the next attack against it), Albentiere.
- Keim des Lebens: the nature markers lie out for the whole group. They come in by themselves (start of the fight,
  the first mob to fall in a round, a leader losing 10 LP to one attack, a hunter dropping below 0, the first
  Quintessence you spend in a round). Every hunter's panel offers Ernte des Schutzes and Frucht der Sporen while
  enough markers lie out.
- Albentiere are counted on the caster. "Send all, the risky way" takes out the targeted mobs up to the animals'
  levels and blocks further summoning. The Druide's effects (Rasender Stier and its two siblings, Schutz der Tiere)
  appear in the panel right after the animals were sent; Zorn des Bären is its own way of sending them.
- Druide (Eins mit der Natur, Heilige Druidenwut), Hexenkommissar (Schmerzhaftes Austreiben after a
  Teufelsaustreibung, Eifer der Republik), Artusritter (Ritterliche Tugend, Verteidiger des Reiches caps three
  influences at 4, Ritterlicher Schildschlag), Albanitschürfer (Albanitwaffen and the four Albanit-Unikate),
  Highwayman, Geisterspürer (Geistervertreibung, Geisterbann, the four ghost devices), Feenkrieger (Blutkrieger,
  Magischer Schutz, Magische Waffe).
- The Unikate are items on the sheet under the book's names ("Albanit-Kürass", "Geisterbrille", "Elektrumnetz" …).
- By hand: how many mobs the safe use of mob friends removes and whether the animals survive (core rule), EH and
  MH boxes, bonds (Zuschlagen und verschwinden, An deine Seite rufen), Feenglanz, the mob friends of Rächer der
  Armen, Autorität des Kommissars and the Albanit-Zügel after they are won.
- The Heroen power Albenblut from Mare Monstrum has the same name: a hunter with Feenzauberer powers gets this
  book's version.

**Geheimnisse der Britischen Inseln**

- GM cards: Aura der Schatten (shadow markers: every hunter rolls at −1 per marker, one goes at each Ini 0),
  Choral der Sidhe (one button per number of singers), Horn der Túatha (rolls the pool named in the power),
  Konzentrierte Regeneration, Technisches Versagen, Verschmelzen mit dem Stein, Bandenvermehrung.
- Comparative powers of the book parse as usual; Fluch der Untätigkeit, Fluch des Vergessens and Transmutation
  add what their result means for the hunter.
- Traits: Verlockung (the first attack of a hunter on the creature each round reminds of the test; a GM button
  takes the AP on a failure), Todesverschmelzung, Waffenopfer (a GM button on the creature's attack: +5 dice, mind
  damage, the attack is gone for the fight), Variable Immunität (at Ini 0, before its damage levels hurt it).
- Riders: "+ Sturmangriff" and "+ Bandenheilung" as GM buttons on the attack, "+ Höchster Einflussverlust" takes
  the hunter's fullest resource, "+ Zucht" tells the GM what to place.
- Environment effects on the same GM card as the Sorbonnik ones: Inferno (outer damage levels for every hunter
  when it starts and at every round start, one level less each Ini 0), Tunnelkampf and Zusammenschluss (reminders).
- Tyrant Slayer: an item of that name gives a box on musket attacks (base damage 10, 1 penalty level per 2
  successes); its wear is kept from the action panel.
- By hand: armour, weapons and skills changed by Transmutation or Fluch des Vergessens, initiative after
  Verschmelzen mit dem Stein, the optional conditions (Erschüttert), Fremdartigkeit, the creatures themselves.

**Jäger der Karibik**

A first-edition book, converted with the official rules (Mystik → Mystisches Wissen, Schiffsnavigation → Seefahrt,
Erkennen → Recherche, Land und Leute → Praktisches Wissen, Schleuder → Wurfwaffen; fire damage is pain damage).

- Voodoo-Mystiker: Gefäß für die Loa calls a Loa from the action panel (Janus die: you choose, or a d20 does;
  "Diener eines Loa (Ogoun)" on the sheet lets you take that Loa without the die). The possession is an effect that
  stays between fights. Each of the fifteen Loa gives its bonus by itself and brings Quintessence the way the table
  says: successful tests of its skill, attacks that harm the right enemy, a defence that holds, a consumable used,
  the end of a fight. Nothing that costs Quintessence is offered while a Loa rides you.
- Quintessence staked on a resource point you just spent (one HeXXen die each), Christianisiertes Voodoo,
  Voodoo-Kleidung, Loa-Orakel.
- Twenty spells, among them Angriff der Geister, Ätherwaffe (a box on attacks), Herzfeuer entzünden (its inner damage
  takes two symbols per level to shed), Kreislauf des Lebens, Rache der Halbtoten, Tod zu Leben (heals the other
  hunter with the fewest LP whenever a mob falls), Unsichtbar für die Toten (attacks of spirits and the half-dead
  fail), Veve des Schutzbanns (banned mobs roll a Janus die at Ini 0), Voodoo-Puppe (five needles for one victim),
  Voodoo-Ritual (every dancer is ridden by a random Loa until it has brought 3 Quintessence) and Zombifizierung.
- Kopfjäger: head points are counted at the end of a fight, Präparator turns them into shrunken heads (an item with
  a quantity), and the craft's effects use them up. Wie ein Blitz, Übertölpeln.
- Gouverneur (Inseldomäne, Opportunistisches Gefolge, Steckbrief ausstellen), Hexendoktor (Voodoo-Medizin,
  Medizinische Zauberkraft, Wunderheiler, Fernheilung), Voodoo-Priester (Voodoo-Macht raises the Quintessence cap to
  6, Voodoo-Weihe, Rassel und Trommel as a box in the other hunters' roll dialogs), Karibischer Pirat (Schätze
  vergraben, Aberglaube des Piraten), Libertador (Zorn des Hidalgo, Vertrauen in den Herrn, Gefährten Gottes) and
  the Inquisitor der Neuen Welt (Gewaltsame Bekehrung).
- Voodoo medicine as items: Regenerationstrank (heals at every Ini 0 until the die says stop), Friedhofsgift,
  Kugelfischgift (inner damage that can never be shed), Gift der Todesstarre, Loa-Blut, Pulver der Trägheit,
  Pulver des Erwachens, Tiefschlafsaft, Trancebeutel, Muschelpulver, Zombiegift. Also Omiero-Kräutersäckchen (rolls
  its table at every Ini 0), Sparks-Rum and the optional Mastzier.
- Which enemies are half-dead or undead is read from their type line, name and trait names ("halbtot", "untot",
  "Zombie" …).
- By hand: whether a test was "relevant" for a Loa, reduction tests and tests to make consumables are ticked in the
  roll dialog (Jean Petro, Ogoun), mob friends, money, initiative changes (Übertölpeln, Omiero), EH and MH boxes,
  the maximum LP lost to Reinigung der Seele, which medicines a brewing test yields. Enterspezialist is the power
  of the Mare Monstrum pack; the sea appendix repeats that book.

**Geheimnisse der Karibik**

A first-edition GM book. Its comparative powers are read from the notes as usual; skills named the old way
("gegen Mystik", "gegen Geistesstärke oder Mystik") find the hunter's second-edition skill.

- Traits: Geisterhafte Führung (GM buttons on the creature's attack: 1–3 Hex for +2 successes each), Holzkörper and
  Schleimkörper (damage reduction against the hunters' weapons), Blick der Wahrheit, Hex-Raserei (reminder while
  the creature holds exactly that much Hex), Horde (Janus die when one falls), Rückverwandlung (when the last one
  falls), Panzerungs-Derwisch (GM button), Unter Wasser (note on firearm attacks), Wellen (reminder every round and
  a button for hunters in the water).
- Riders: "+ Feuersucher" (+1 damage per outer damage level of the victim) and "+ Sezieren (+x)" (x extra dice on
  the creature's further attacks against that target this round).
- GM cards: Demolieren (rolls Kkr + level; every enemy takes the damage, the hunters are asked for their dodge),
  Fest der Loa (its mobs get +1 success and +1 damage; 1 Hex is taken at every round start), Gefühlsnetz abwerfen,
  Richtspruch, Spirituelle Sammlung (a Hex pool for the Zemis), Tezcatlipocas Spiegel (out of play, then +3 dice
  against a random hunter), the four Verwandlung powers (the card says what changes).
- Touch attacks as GM cards: Herzfeuer entfachen and Opfer für die Geister roll their dice and ask the hunter for a
  defence like any attack.
- By name, on top of the parser: Körperfresser, Schmerzhafte Gefühle, Voodoo-Fluch, Kraftlose Gliedmaße (1 AP less
  every round), Gedanken beherrschen (the GM gets a card with a "void it" button for every roll of the controlled
  hunter), Geistersturm entfesseln, Strafende Verwünschung, Wasser in den Lungen, Einschnürende Seile.
- Conditions: Herzfeuer (rises every round, 10 damage at 5), Geistersturm (protects against mind damage; reduced
  with one Aufmerksamkeit roll from the action panel), Verwünschung, Atemnot (every hunter's panel offers the stab
  and the cut).
- Environment effects on the GM card that the trait "Typischer Umgebungseffekt" brings up: Monströser Urwald and
  Dämonisches Walzwerk (automatic every round), Geister der Toten, Stürmische See (−5, or −3 below deck by a box
  in the roll dialog), Friedhof der versunkenen Seelen and Schieflage (reminders with buttons).
- Artefacts as items: Wahrer Jolly Roger (every hunter may accept its aura for the fight), Kairouane-Machete (a box
  on sword attacks), Ahnen-Hamáka.
- By hand: ship powers (Schiffsbrecher, Schiffsfresser, Schiffswürger) and ship battles, Klebrige Haut, Langsam,
  Unerschütterlicher Wille, the values a transformation changes, Banngold, Amulett des Kaziken, the "mighty"
  grades of conditions. Geisterhafte Führung is pressed after the defence, not before it.

**Jäger des Ewigen Eises**

- Albenblütiger: Halbblut (life or buffer LP for Quintessence, once per round; with Arkanes Blut for any resource),
  Hart wie der Norden, Feuer und Eis (Elementarkraft, Kraft des Feuers and Eisblock as buttons after a hit, Schutz
  des Eises, Vorteil des Sturms, Kraft aus den Elementen, Glutlohe, Kraft aus Leid), Macht des Nordens, Rituelle
  Narben.
- Runenmeister: runes are items named like the rune; whoever carries one has it. Arkane Rune, Berserker-Rune and
  Skalden-Rune give their resource at the start of a fight; Blitzrune is an action; Dolch-Rune, Hammer-Rune, Odins,
  Thors and Ymirs Rune and the Waffe aus Aseneis are boxes on melee attacks; Fenris-Rune and Rabenrune work by
  themselves; Explodierende Runen is a button after a defence.
- Berserker (Wildes Gemetzel, Kampfrausch, Rücksichtsloser Angriff), Skalde (Mythen und Geschichten with up to
  three noted deeds, Met brauen and Met, Heldenhafte Kriegstaktik), Einherjar (Dem Tode nahe, Geleitet durch die
  Ahnen, Riesenbändiger), Schildmaid (Freyas Segen, Schildwall with the shield bash, Speerwurf), Völva
  (Geisterbann, Heiliges Blut, Weissagung), Eisforscher (Gespür für die Umgebung, Wetterresistenz, Wegfinder) and
  the Frederiksgardist (Leidensgeschichte).
- Gear: Eispickel (a box on Schlagwaffen attacks and parries), Fellharnisch, Schärpe der Frederiksgarde.
- Geisterbann exists twice: hunters with Halbblut, Heiliges Blut or Weissagung get the Völva's, everyone else the
  Geisterspürer's from the British Isles.
- By hand: EH and MH boxes, the lowered maximum LP of Rituelle Narben (the current LP are capped once), initiative
  from Freyas Segen, the Sleipnir-Rune, Herzrunen, how many runes a group may carry, who rolls under Weissagung,
  taking back life points gained under Dem Tode nahe (the module only says so), whether a creature is "at home in
  the icy north" for the Eispickel.

**Environment effects of the core rules**

- A creature of the bestiary that names a typical environment effect brings up a GM card at the start of the
  fight. Every effect on it is a switch: on, and off again when the story ends it.
- Automated: Alchemistisches Labor (Janus die on every attack of 2 AP or more, a button for other actions),
  Attentäter (the second AP for a defence in round 1), Fluchtweg, Glutofen, Heilende Umgebung, Heulende Hallen,
  Höllenportal, Leichenberg, Menschenmasse, Miasma, Morast, Nachtkampf, Nebelbank, Schattennukleus, Sturmwind,
  Verdorbenes Land, Wasserkampf (dive and surface), Zauberball and Zauberwald. Begleiter, Horde and Zirkel say what
  to place, with the numbers worked out for the group.
- What the hunters can end, they end from the action panel: a group test (every roll for 2 AP adds its successes)
  or, for Heulende Hallen, Blessings.
- Tests the rules ask for are buttons in the action panel; their penalty is built into the roll ("Akrobatik at
  −3"), so nobody has to type it.
- By hand: placing new mobs, the order of initiative (Attentäter, Nachtkampf), movement costs in the water.

**Geheimnisse des Ewigen Eises**

- Environment effects Eisfläche, Erdbeben, Eiswüste, Lawine and Schneesturm. An avalanche rolls its damage at the
  start of the round; a hunter's dodge takes 1 off per success, the rest lands at Ini 0 at the latest.
- Umgebung verändern: a GM card with the effects the stat block names; the new one is in force from the next
  round, replaces the creature's last one, and what the hunters ended does not come back.
- Comparative powers: Decke aus Eis (both effects), Fluch des Versagens (a generic resource is locked: actions,
  reactions and roll options that cost it are not available; the GM can name another resource on the card), Fluch
  der Rache, Schadensspitze.
- GM cards: Einigeln, Gift verschlingen, Hornstoß, Markierung der Schwäche (kept up for 1 Hex each round),
  Pilzwolke, Störung des Äthers (the resource is emptied and cannot be gained through the module), Totem der
  Schwäche, Totem des Frostes.
- Traits: Aura der Unheiligkeit, Kettenexplosion, Macht aus Schmerz, Verderbnisgespür and Bewegungsbeschwörung (a
  reminder) work by themselves; Ausweichschritt, Deckung fallenlassen, Panzerrisse and Zukunft berechnen are GM
  buttons on the result card.
- Riders: Bewegungsentzug, Jägerwurf (a button for the hunter who is landed on), Maximalstufe, Überwältigen,
  Verderbnisbonus, Versetzung (a note), Wille der Götter.
- By hand: who is bound to whom (Pilzwolke: target the bound hunters first), the LP of totems, the extra attack
  of mobs called by Hornstoß, resources a hunter gains or spends on the sheet itself while cursed.

**Aberglaube und Alchemie**

- Walfänger: Erfahrener Harpunier (two boxes on polearm attacks: the esprit stars become penalty levels or outer
  damage; with two or more the enemy cannot shed them at the next Ini 0), Tief in den Wanst (a button after a melee
  hit with 5 successes; the weapon's base damage at the start of every round until you pull it out), Gemeinsamer
  Schlag (+2 on attacks for the others for the rest of the round).
- Schankwirt: Kneipenschläger (once per fight Coups or Ideas for the enemies present, +1 with ten or more of them),
  Guter Rat. Gespitzte Ohren is downtime and stays with the table.
- Rosenkreuzer: Geheimlehren der Rosenkreuzer (exactly two or four Janus heads on a roll), Unscheinbar, aber
  effektiv (stars count twice on a defence; one mob per star from the action panel), Gesegnete Alchemie (an action
  right after an elixir, a Brandgeschoss, Blitzbombe, Frostbombe or Wurfgranate adds the blessing die).
- Optional weapon specialisations: an item named "Waffenspezialisierung <Fertigkeit> (<Effekt>)", for example
  "Waffenspezialisierung Stangenwaffen (Abstand)". All twelve effects for the eight weapon skills; the book's
  "Säbel" are Schwerter. Einmalschuss rolls the blank dice again by itself; Giftverbesserung works on the core
  weapon poisons.
- Special weapons as boxes on attacks: Rabenschnabel, Entermesser, Mordaxt, Luzerner Hammer, Pallasch (mounted),
  Muskete mit gezogenem Lauf and Repetierarmbrust (a Janus die after the fight may put them out of use), and the
  Parierdolch on fencing parries. The skill ratings they require are named in the hint, not checked.
- Folk magic as items: Maitau, Totenhand (five fingers a hand), Krötenstein (armed from the action panel, used at
  Ini 0). Motivations: Abergläubisch (the luck point) and "Alchemistische Strömung (Praktiker)" and its four
  siblings.
- Enemies: Umgebungsraserei (a GM card at the start of the fight; shots at the creature are noticed by
  themselves), Deckungsschutz and Fehlerfrei und fehlerhaft (buttons on the result card), Tintenkörper (ink markers
  with a wipe action for the hunters), Wirtskopplung (one GM card binds the targeted creatures to a hunter and
  lets them burn in; they go when their host has lost enough life), Spiegelbild, Heilmagie, Verwirrung, Versetzung.
- Environment effects of the two adventures: Lebende Statuen, Pingen, Lotte kämpft mit, Rosa kämpft mit.
- By hand: Armsünderfinger and Bezoar (no numbers), buying and gathering, the reroll a luck point or Fehlerfrei
  und fehlerhaft grants, LP a host loses through anything but an attack or Ini 0.

**Von den Wundern der Welt 1 and 2**

Both volumes are first-edition books; the pack applies the publisher's conversion to the second edition (Erkennen
is Recherche, Land und Leute is Praktisches Wissen, Säbel are Schwerter, lightning, poison and fire are pain
damage, the grades of conditions are gone).

- Forschungsreisender: Studium der Kulturen (a +3 box on skill tests, and an action for the Idea a discovery
  earns), Über Sand und Eis (lasting damage hurts for one point a level at Ini 0), Fluchtweg (once per fight for
  1 AP: flight markers for the whole group; every hunter spends them from the action panel, or on the result card
  of an enemy's ranged attack to take 5 off it).
- Handelsreisender: Niederlassung gründen (branches with their levels are kept on the hunter; actions out of a
  fight found one, raise one, and roll the profit of all of them when upkeep is due), Kuriositätensammler (the test
  at −5 from the action panel; what was found and what it is worth; from 5 successes on the artefact's boon and
  curse are rolled and whispered to the GM).
- Rōnin: Wandernder Schwertkämpfer (+1 base damage with Schwerter, no parry penalty), Ein Schnitt (initiative +2
  at every Ini 0 up to 20; a sword hit that costs a slower enemy life adds a level of outer damage), Ehrlose
  Reputation (a +3 box on Redekunst and Muskelspiel; an action for the Coup a mass questioning earns, up to 3
  above the maximum).
- Enemies of the Japan chapter: Donnerwolke beschwören (also written Gewitterwolke beschwören), Toxischer Regen
  and Feuerlohen (Fuchsfeuer) for 3 Hex – the weather has a level, hurts every fighter at the start of each round
  and rolls a HeXXen die at Ini 0: esprit star, it is gone for good; raven, one level more. Geistertrommel with its
  three effects (mobs stay at 1 LP once; the drummer heals; every hunter at −1). Traits: Glitschige Haut, Meister
  der Magie, Meisterschaft. Toxisches Blut and Ersticken are read by the parser.
- By hand: the travel rules and travel events of volume 1, money, where a branch stands and how big the place is,
  the +1 a branch gives on a mass questioning, what an artefact does once it is owned, Albenstich where it is
  written as a power.

**Mob friends (Buch der Regeln 1)**

- A hunter's mob friends are kept as groups (name, level, number). The action panel sends them against the
  targeted mobs: the risky way (a level for a level; after the fight a HeXXen die decides for each one sent whether
  it is lost) or the safe way (their levels count half, all survive), one group or all together. Whoever was sent
  sits out the rest of the fight.
- An item named "Bandenfreunde" on a hunter adds friends the story brings (level 1 to 3). Out of a fight, groups
  can be sent away.
- Core powers: Treuer Hund (level 2) and Missioniertes Gefolge (lost only on an esprit star) are always there and
  are filled up from the action panel; Aufwiegeln and Einfaches Gefolge recruit with a Redekunst test, Räuberbande
  rolls who joins and who leaves; Schlachtgetümmel opens a pool of buffer LP for all hunters.
- Powers of other books that used to announce their mob friends now add them: Tiere beschwören, Beschwörung der
  Ahnen, Rache der Halbtoten, Schrumpfkopfbeißer, Gift der Todesstarre, Pulsierender Buckel, Macht des Erzdämons,
  Flatterwürmer and Flatterschrecken beschwören, Verzweifelter Pakt, Autorität des Kommissars, Albanit-Zügel.
  Albentiere keep their own count; their safe use now follows the same rule.
- By hand: that friends act in the hunter's own phase, money for hiring and upkeep, how long they stay.

**Die Bannreiterei**

- Hundeführer: the hounds are mob friends of level 1 – as many as the rating in Praktisches Wissen, +1 each for
  Hundestaffel I and II – read from an item or effect named "Meute" or the power "Hundestaffel". Spürhund (bonus
  on Aufmerksamkeit and Recherche), Kampfhund (a box on one attack per round), Helferhund (Coups or Ideas at the
  start of a fight, to take or to give), Verbeißen (up to three hounds: blood dice of penalty levels and pain
  damage for a leader), Angriff der Meute (two hounds, 2 AP and 2 Coups: a leader loses an action – announced, the
  GM takes it away), Hundeheilung (after the fight, a Coup saves a fallen hound).
- Bannketten (the Hex loss at 5 penalty levels once per round for the group) and Jagdeifer (Rage for a hit of 5 or
  more; with full Rage the point can be passed on).
- By hand: Hundemacht.

**Dinge aus dem Sumpf – Regionalia Unthote Marschen**

A first-edition book; the pack applies the conversion to the second edition.

- Profession variants: Blockade of the Utrechter Schildknaape (a Coup button when a mob hits you: the attack
  fails) and Hordendezimierung of the Klever Totengräber (1 AP: targeted mobs die one after the other while the
  blood die shows a blank or a 3; the pain damage is applied).
- Berger: Findiger Berger (+3 box on Recherche and Aufmerksamkeit), Kampfkenntnisse: Untote (+2 by itself against
  recognised undead, a box otherwise).
- Tovénaar: Verbergender, Wirbelnder and Ätzender Nebel (one fog at a time, with strength and rounds; the bonus
  on Heimlichkeit, the penalty on ranged attacks of hunters and enemies, the damage at every round start), Nebel
  des Grauens (the blood die once a round from the action panel), Nebel zerstreuen, Nebelwolke, Nebelschutz (an
  aura), Marschgespür, Teil der Marschen (as often per fight as the hunter has Corruption).
- Gear: Klever Schwurkreuz (+2 on Geistesstärke; an action lets it splinter).
- Enemies: Löchriger Körper, Deckungshaltung, Marschregeneration, Derwisch, Hinterhalt (reminder); GM cards for
  Anlockungsschrei, Geballte Macht (gather, then release at Ini 1), Grachtenruf, Kämpft weiter! (targeted fallen
  mobs stand up with 1 LP), Morastiger Boden, Ansporn. Geistige Fessel, Rückensprung, Wasserwelle, Terrorwelle and
  Ersticken are read by the parser.
- Environment effects: Anlockungsgefahr (the first shot from a firearm starts it; the hidden die is whispered to
  the GM), Dichter Nebel, Kampf im Schlamm, Knietiefer Schlick, Die Flut, Über Bord (boxes for swimming and
  diving), Trümmerfeld and Immer mehr Schlick (tests from the action panel), and the paintings of the adventure:
  Der Nebel (fog points as a penalty, blowing them away), Der Heiler, Die Leichen aus der See, Der Spiegel, Die
  Schützen, Das Ding in der Tiefe, Eberdings Bilder zerstören.
- By hand: Unaufhaltsam (+3 on shedding paralysis), loot (Findiger Berger, Lütticher Beutesack), Marschreisen,
  Utrechter Schlickschuhe, the shots and the tentacle of the paintings, Terrorwelle's cost in LP, the conditions
  Belastung and Verschmutzung, placing creatures that appear.

**Ordensmacht & Römerfluch – Regionalia Koblenz**

- Altertumsforscher: curse tablets are counted on the hunter (at most 15; made with a test on Akademisches Wissen
  from the action panel, or entered when the story hands some out). Mystik der Tafeln: Antikes Wissen, Mauer ins
  Jenseits, Schadensfluch (a mob falls, or pain for a leader once), Bannfluch, Stärkung, Gegenfluch (a button on
  every comparative power of an enemy, also for hunters standing by: 3 dice off), Licht und Schatten, Fluch der
  Anfälligkeit (the new vulnerability holds until Ini 0). Geister anrufen: the backlash die is rolled with every
  use; Unsichtbares erkennen, Geister des Wissens, Geister der Rache, Belebte Objekte, Gelenkter Geist, Wandelnde
  Leiche (mob friends), Geister der Intuition, Geisterhafter Lenker (the hunter drops to −10 LP when the fight
  ends). Universaltalent: esprit stars count as successes on Akademisches Wissen.
- Füsilier: In die Irre führen (the initiative difference as a bonus on shots at a slower enemy).
- Gear: Karnevalsmaske, Trank des starken Geistes (the days are whispered to the GM), Emser Heilwasser.
- Enemies: Ablenkend (a box: how many such enemies are bound to you), Hex-Reaktion (both kinds), Krähenzorn
  (infection markers, the test after the fight), reminders for Informationsbeschaffung and Wache; GM cards for
  Krähenschwarm (the hunters duck or take it from the action panel) and Faulendes Fleisch; Kochendes Blut takes
  its blood die of Coups or Ideas. Geistschlag, Stimme der Unterwelt, Tödlicher Sog, Halluzinationen, Blick des
  Verderbens and Fluch des Unglücks are read by the parser.
- Environment effects of the adventures: Leichenschmaus (corpses counted; the creature feeds from its card, hunters
  destroy them), Seelenfalle with its group test, Hilfe der Verteidiger, Hilfe der Mariannen, Flucht.
- By hand: Halluzinationsstufen, the course of Krähenzorn, Schnelligkeit and Resistenz of the two powers (sheet),
  what a mask cost, bonds.

**Kaisergambit – Regionalia Wien**

- Höfling: Ehrenduell (1 AP: a leader gains 5 penalty levels and is marked as challenged; by itself against
  human-like leaders, with a test on Praktisches Wissen against other creatures), Unterschwellige Motivation (once
  a round a blood die of Coups or Ideas for a hunter; on a blank that hunter loses both and gains none until the
  fight ends), Titel und Wissen (the purse test).
- Enemies: Fluch des Goldes (paralysis, LP back, the Gulden named), Kraftlose Gliedmaßen, Parasit (it latches on,
  stops attacking, hurts its host at every round start and whenever it is struck), Zwingtanz (dancers counted, the
  penalty on hunter and creature, breaking free for a blood die of Coups). The witch powers of the stat blocks
  are read by the parser.
- Environment effects: Teufelsmusik (5 penalty levels on start, one test to shake some off), Belebte Säcke
  (who rises at Ini 4, counted down), Gehstock des Tanzmeisters (the knocks are rolled at every round start and
  the card says who wakes), Verborgen in der Menge, Halbmotiviert.
- By hand: titles and bribes, the second mass questioning of Titel und Wissen, who is bound to whom after an
  Ehrenduell, the Gulden lost to Fluch des Goldes.

**Serenissima Sinistra – Regionalia Venedig**

- Paduanischer Tüftler: Kunstfertiges Handwerk (the rating in Fingerfertigkeit is added when CP are made),
  Seelenglas (every Hex an enemy pays through the module is answered with blood dice of pain damage, doubled
  against creatures vulnerable to light), Paduanik-Waffe and Paduanik-Panzerung (buttons once a round; a blank
  dazzles the user), Seelenglaskolben (+1 CP when a leader pays 2 Hex or more at once), Seelenglasprisma (a leader
  becomes vulnerable to light until the fight ends).
- Gear: Seelenglaslaterne and Leuchtspiegel (−1 for enemies vulnerable to light), Seelenglaslupe, Begabungsspiegel
  (a box for the +5 focus), Erkenntnisspiegel, Seelenheliograph and Fernglas Patent 453 (the Janus die for
  Corruption), Gleißender Spiegel.
- Enemies: Verlangsamung (initiative −1 after a hit of 5 LP or more), Spiegelwelt (the hunter is out until Ini 0).
  Glassplitterregen and Todesleuchten are read by the parser.
- Environment effects of the adventure: Flammende Kerzen (the die every round, candle markers, the vapour as a
  penalty, damage for held Ideas or Coups), Spiegel im Raum (mirrors counted down), Opfer retten (group test),
  Gleissender Spiegel, and reminders for In einen Spiegel, Caterin Corner, Heimtückische Angreifer, Angelo
  Barovier greift ein and Das Opfer stirbt.
- By hand: Der Venezianische Traum, La Lucciola, Tresorspiegel and Zwillingsspiegel, the whip's attack of
  Flammende Kerzen, building the Paduanik one-offs.

**Im Herzen der Ewigen Stadt – Regionalia Rom**

- Kantor des Ewigen Gebets: Das Ewige Gebet (Worte des Herrn takes the mobs it reaches out of the fight; every
  mob that falls puts 1 buffer LP into a pool the hunters share out from the action panel), Schmetternder Gesang
  (target a leader along with the mobs: pain damage equal to the Redekunst successes, 2 more when no mob is left
  in the fight), Überwinde die Grausamkeit (a leader pays 2 Hex or more at once: an Idea or a Blessing from the
  action panel, both at once below 0 LP).
- Gear: Fluchtafel as an item (1 AP, one more level of a lasting influence the targeted enemy already has; AP and
  tablet are kept when it has none), Dämonische Speise (+2 on skills of KKR, ATH and GES and −2 on all others for
  one fight or performance; afterwards HeXXen dice decide about Corruption, one more die for every meal that
  went well).
- Enemies: Erwischt (initiative +5, once a fight), the rider Lepröser Verfall, Arkanes Inferno (mind damage for
  the Quintessence the hunter holds). Feuerreigen is read by the parser.
- Environment effects: Arenakampf (arena markers at Ini 0, a bonus for every enemy attack, the crowd can be won
  back), Verbündeter Wolfspriester (one favour a round: healing to share out, +1 on all tests next round, or mob
  friends), Achilleas Blut (heart markers the GM spends from the action panel; the reeling effect rolls the
  penalty levels and sends mob friends out of the fight), Gestaffelter Kampf (a reminder).
- By hand: Shaitanzähler and Pfadglocken, the EH or MH box of Lepröser Verfall, and what the heart markers bring
  into the fight (mobs, the unblockable hit, the servant).

**Königreich der Sonne – Regionalia Neapel und Süditalien**

- Dianiden: Kräuter der Wälder with its three elixirs – Jagdelixier (a +5 box for the next ranged attack made
  while standing free), Dianas Tropfen (an elixir die of Ambition), Mondtrank (taken with another elixir, no MH
  box for either). Blick für Kräuter (an elixir die of successes noted for the next production), Gunst der Diana
  (+1 Ambition on a crossbow attack with 5 successes or more; +1 base damage with 4 Ambition in store), Dianas
  Segen (an aura: a +2 box on ranged attacks while standing free), Kontemplation der Jagd (+2 Ideas or +2 Coups
  above the maximum after a fight).
- The curse of the bronze tablets: the item "Bronzetafel" (or "Schattenfluch") starts it; the morning test with
  its growing penalty, the curse levels and the Corruption at the top are kept by the module. What a level does
  on a given day is the GM's pick from the book.
- Enemies: Kampfübersicht (a GM card when such a mob falls: it stands again, another of its kind leaves), Macht
  aus Schmerzen, Albengesänge (three singers become immune to mob powers), Ausrüstungsexplosion (3 pieces of
  gear per Hex; the hunters choose in their action panel what bursts), Fluch der falschen Hoffnung (mind damage
  for every lasting level that goes), Melodie der Schamanin (the test before every attack on the singer, and a
  button that makes the attack fail), Stimme der Unterwelt (both effects per success), Totem der Lähmung (AP
  lost at round start; the hunters enter their damage to break a totem).
- Environment effects: Verzauberter Auenwald, Schattenpräsenz, Ort des Unheils (2 mind damage for every Blessing
  spent, dealt automatically), Kraft der Bronzetafeln (hold up a tablet: the attack fails), Feuerschalen (−1, −3,
  −5 on all tests), Portachiavi and Exorzismus (ban points at Ini 0 and by the hunters; at the end the shadow
  loses its ethereal body and its armour), Macht der Katakomben (a reminder).
- By hand: the AP of an attack lost to the melody, striking burst consumables off the sheet, placing the ghosts
  of Schattenpräsenz, the attacks on a totem (roll as usual, enter the damage).

**Zornige Gipfel – Regionalia Alpen**

- Bergschütze: Schuss aus der Deckung (esprit stars count on crossbow attacks; 5 successes bring 2 buffer LP or
  1 Ambition), Widerstand gegen die Umwelt (+2 on Unempfindlichkeit; a button that takes a blood die of
  environment damage back). Robuster Schütze: Robust, Armbrustparade, Konzentrierter Schuss (a button on the
  result card raises a crossbow hit to 5 successes for buffer LP), Siegestreffer, Letztes Aufbäumen (10 buffer LP
  that keep working below 0, at the price of an elixir die every Ini 0), Verzweifelte Standhaftigkeit, Robuste
  Erinnerung, Robuster Schuss. Where buffer LP are a price and the buffer runs short, 2 LP pay for a point.
- Reisläufer and Patrizier: Stangen-Klingen-Kombination (a Coup at Ini 0 after a round with polearm and blade),
  Bestechung (a mob leaves for 1 AP, an Idea on top when it is not human; a lost mob friend stays).
- Gear: Kurzgewehr (a Coup turns a parry without successes into 2), Grubenlampe (Nachtkampf only costs −2),
  Tarnkappe (+3 on Heimlichkeit, −2 on everything else while worn).
- Enemies: Chamäleon (−2 on melee and −4 on ranged attacks against it), Fluch der Blitze, Hagel, Totem des
  Zorns. Blick des Basilisken, Decke aus Eis and Steingefängnis are read by the parser.
- Environment effects: Albenmagie, Nest, Gestank, Gewitter, Höhlensystem, and from the adventures Gefangener
  Riese, Georg in Gefahr, Ein Messer an der Kehle, Die Lieferung schützen and Wildes Gemetzel (a reminder).
- By hand: Gulden, the lightning attack of Fluch der Blitze, the attacks on a totem (roll as usual, enter the
  damage), the giant's and the factions' moves, Saumtier.

**Archiv des Wächterbundes IV** (first edition, converted)

- Konverser: replaced by the revised second-edition profession of the Reiseführer der Deutschen Lande (see there).
- Konsekrator: Sakrale Elixiere (a Janus die on the next elixir: no MH box, or the elixir die rolled twice),
  Weihe with its effects, Abendmahl, Standort-Weihe (consecration markers for rerolling the blessing die).
- Consecrated objects as items: Geweihtes Bild, Geweihtes Brot, Geweihte Kerze, Geweihtes Kreuz, Geweihtes
  Lampenöl, Geweihter Wein, Hostie, Krankenöl, Rosenkranz, Salbungsöl, Weihrauch, Weihwasser.
- Artefacts as items: Äskulaps Schlangenstab, Ambrosia, Bogen der Heroen, Cestus, Flügelschuhe, Goldenes Vlies,
  Harpe, Helm des Hades (item name "Helm des Hades (Artefakt)"), Knoten des Herakles, Nebris, Nepenthes,
  Palladion, Speer der Prokris, Ring des Salomon, Hand der Fatima, Spiegel des Archimedes. The others are known
  by name only.
- Enemies: Seelenraub, Blutbesudelt, Der große Jäger, Alle sind einer, Ansteckendes Chaos; the environment
  effect Zerstörtes Dorf.
- By hand: EH and MH boxes, the rerolls, Davids Schleuder, Aigis, Gift der Hydra, Heroldsstab.

**Archiv des Wächterbundes V** (first edition, converted)

- Bukanier: Tod von oben (a raised position: +2 with muskets and pistols), Kugeln der Macht (+2 with them
  against unnatural and half-dead creatures).
- Smutje: Kochkunst – the meal is cooked for the targeted hunters, the successes are a store the cook serves
  from the action panel (Coups, Ideas, EH and MH boxes, preserved elixirs), with Frische Zutaten, Gesegnete
  Mahlzeit, Meisterkoch, Schiffssanitäter, Konservieren and Gehobene Verpflegung. Kräfte aufsparen (negative LP
  are halved after a fight), Kampfunterstützung (2 AP of yours for 1 AP of a friend).
- Shantyman: the six shanties of the Shantymeister. Intoning costs an Idea and moves the singer to the end of
  the round; the others join in from their action panel and get the song's effect. The initiative goes back
  when the next round starts. Neuer Shantyman, Alle an einem Strang, Lieder erfinden, Gegen den Sturm.
- Postreiter and Postwächter: Briefwissen, Sicherer Stand.
- Enemies: Seelenextraktion (a button after its hit starts the comparative roll; Hex for the creature),
  Irrlichtmantel (buttons for 1 Hex, 2 Hex or the whole attack), Ablenkung (a counter in the roll dialog),
  Gliedervermehrung and Brut erwecken (the module says how many mobs to place).
- Environment effects: Dem Geist schaden, Verlies der Schatten, Hilfe der Königin, Verstärkung rückt an,
  Menschen retten, and as reminders Mama Hata erscheint, Blutdurst and Luzifers Drachendiener.
- By hand: EH and MH boxes, the skill of Shanty der Fertigkeit (agreed at the table), placing the mobs.

**Archiv des Wächterbundes VI** (second edition)

- Waffenmeister: Fehdehandschuh werfen (Redekunst against the leader's level; the mobs targeted with him are
  driven off), Fechtlektionen (+1 on attacks with one melee weapon skill after an attack with 5 or more
  successes, growing once a round), and the Fechtschule: setting up the school (Coup maximum +1 while it
  stands), Rekruten (up to five students as level-1 mob friends), Schüler retten, Schaukampf, Gemeinsamer
  Angriff and Gemeinsame Verteidigung (a box in the roll dialog: buffer LP for every student), Ernstfall (up to
  five mob friends at a leader, a blood die of pain damage each) and Lehren der Schlacht.
- Teufelsgeiger: Höllenweise (an attack on Fingerfertigkeit with Corruption as base damage, armour ignored),
  Kraft der Musik (markers that add to base damage, spent once a fight for 3 pain damage each) and Teuflische
  Techniken (mobs become mob friends, a success per level).
- Instruments as items: a box in the roll dialog for a performance (+1 to +5). Laute der Herrlichkeit (a day
  without music may cost −2 on all tests), the hexed orchestra instrument (it stores what it takes from the
  player and removes mob levels in a fight), the Teufelstriller-Sonate (practised over days; demons leave the
  player be until they attack one), and the book on the fire devils (+1 on Mystisches Wissen).
- Enemies: the optional sway of a werecat – add a trait line "Aura der Katzenherrschaft" to the creature and
  the GM card counts the points for the targeted hunters; a hunter who has fallen under it is at −3 while a
  werecat is in the fight. A frenzy trait that names several thresholds with one text now reads cleanly.
- Environment effects: Einstürzendes Gebäude, König beschützen, Arbeiter beschützen, Ruhmespunkte, Unerwartete
  Hilfe, Blutfluss, Verstärkung, Wasserschlacht, Bannritual and Amulett des Wassers.
- By hand: who is bound to whom, the form change of a werecat (Verwandlung), placing the mobs, and the
  obstacles of the burning house.

**Archiv des Wächterbundes II and III** (first edition, converted)

- Henker: Hals durchtrennen (a button after a hit with a blunt weapon or sword: one level of outer damage for
  every full 5 LP, against an enemy with a neck), Im Leben und im Tod (+3 on Erste Hilfe, a box for examining a
  body), and Körper verwerten: ingredients of three kinds are a store on the hunter, booked from the action
  panel and turned into the eleven objects of the profession (the finished object is added to the sheet by
  hand). Schwarzmarkt and Zweitverwertung are roll actions.
- The Henker's objects as items: Henkersmaske, Knochenflöte, Knochenwürfelset, Schädelpulver, Schmerzsalbe (an
  armour elixir), Teufelsamulett, Zahnkette. Totenhand was already in.
- Skin glyphs, for hunters and for creatures: Glyphe der Arkanen Macht, Rüstungsglyphe, Glyphe der Raserei,
  Glyphe des Schattenwandelns.
- Sappeur: Gesichertes Lager is built from the action panel (walls, trip wires, stakes, workshop, sally port,
  a fitted camp, everything to hand – a Coup each, and entrenching tools may give it back). When a fight starts
  in the camp the Sappeur says so and the camp does its work. Blockade brechen (esprit stars count as successes
  with blunt weapons; more stars than armour add outer damage).
- Items: Zimmermannsaxt, Ballkleidung, Pestmaske (boxes in the roll dialog).
- Enemies: Kopflose Unsterblichkeit (ghost form instead of death), Todesmal (a marker that grows with the
  days and feeds the creature's Hex), Aufbäumen, Reittier aus der Hölle, Blutabnahme, Schadensverteilung,
  Verfallender Körper, Vergeltung des Unheils, Pestaura, Verzweiflung des Beschützers, Fungusregeneration, and
  the conditions Leichenstarre, Tanzwut, Unheilfluch and Pilzinfektion with their own rules.
- Environment effects: Lyra greift ein, Verbarrikadieren with Unerwartete Ereignisse, Die Vettelnemesis
  verbannen, Blutiges Schicksal, Heiliger Boden, Kampf anpassen, Nachschub, Der Brunnen in die Hölle with Die
  Vogelscheuche greift ein, Gesang der Wigbolde, Kräuterqualm, Das Götzenbild, and as reminders Kilian
  erscheint, Den Täter schützen, Letzte Worte and Geteilter Kampf.
- Engine: first-edition riders ("je 2, Blutung") are read with their number and condition; an armour breaker
  written with a minus sign counts; Hex growth "for every hunter with <mark>" counts hunters who carry that
  mark; damage that is not an attack can now be survived by creatures that cannot be destroyed.
- By hand: oaths, banishing paints, severe illness, the form of a goat, who is bound to whom.

**Condemnatio and Schaurige Stätten** (second edition)

- Cult objects of Condemnatio as items: Pestdoktorengewand, Lazaruskleid and Siegelring der Schatten adjust
  rolls by themselves; Sorbonnische Atemmaske, Schweißtuch der Berenike, Peststab, Lazarusklapper, Schlepphaken,
  Luziferdolch, Erntehelfer and the unholy lances are boxes in the roll dialog with their effects on a hit.
  Grabtuch Christi fills the buffer at the start of a fight. The relics hand out their Corruption themselves.
- On the result card: Schutzbrief der Baphomet (Coups and Ideas buy off the damage – or are lost),
  Fleischerjacke, Schädel des Märtyrers (the enemy rolls its attack again).
- From the action panel: Exorzismus-Rüstzeug, Austreibungsöl, Judaslohn, Kampfhabit, Schutzkleidung gegen
  Säure, Kokkinopilzkugel, and out of a fight Schierlingsbecher (a day's poison, and the die that may end it)
  and Delomelanicon (studied in steps of ten successes).
- Enemies: Goldruf, Aushärten (a button on the GM's card), Zwischen den Sphären (a blood die with every attack
  on it), Lockruf, Blutpfütze (puddles that may stand up again at Ini 0), Glyphe des Unheils.
- Environment effects of Condemnatio: Früchte der Sünde with Aura der Lust, Das Portal schließen and
  Verstärkung durch das Portal; Gulden der ewigen Gier; Blendender Glanz; Fratzen des Baal (each face is a point
  of the priest's armour).
- Environment effects of Schaurige Stätten: In der Brandung, Chaos allenthalben, Blutrausch, Beengter Raum,
  Einsturzgefährdet, Schleichender Wahn, Blutende Heide, Es werde Licht, Wiederbelebung, Belebte Umgebung (an
  object flies at a hunter whenever its master spends Hex; the hunter may dodge), and as reminders
  Widerspiegelung, Forzas Bann and Fluch der Frosthexe.
- By hand: MH and EH boxes, upkeep, the travel gear of the hell realms, halved LP of undead mobs in the light,
  the roll after calling on a Judas coin (the panel rolls the pool and names the result).

**Finstere Herzen** (first edition, converted)

- Enemies: Arkaner Angriff (Hex buy more levels of the harm a hit left, as buttons for the GM), Stachelpanzer,
  Glyphe des Widerstands, Glyphe des geteilten Lebens (a loss is shared out among all bearers), Aura der
  Rechtschaffenheit (−5 on attacks, less for the corrupt; a hunter may shatter it for a Corruption), Körper aus
  Rauch und Flammen, Feuer legen (a fire level for the whole fight, buckets of water), Glut beleben,
  Wasserwelle's pain damage, Atem des Grau (breathlessness as in Geheimnisse der Karibik).
- Dornendickicht of the first-edition core rules: dodged round by round, or cut down with swords.
- Conditions: Teerglut (half the damage at Ini 0) and Schläfrigkeit (asleep at five penalty levels, woken by a
  hunter or by damage).
- Herz des Waldes: Helfender Wolf, Der weiße Wolf, Tummelplatz der Waldtiere, Die Hexe flieht, Den Freiherrn
  beschützen, Heilende Aura with Das Herz zerstören, Der Junge verwandelt sich; reminders Für die Königin,
  Rückzug, Dragicas Strategie.
- In Flammen geboren: Weggeschleuderte Jäger, Panik, Verrammelte Türen, Verhalten des Grafen, Kampf der Hexen,
  Anrufung der Geister with the six pillars (their gifts, the two lent spells cast from the panel, breaking a
  pillar), Im Becken; reminders Zonen, Mitte der Felsplatte, Verhalten der Infamis, Verhalten der Maria,
  Beelzebubs Kind.
- Sieben mal sieben Jahre: Kampf in Wellen, Die Feuergrube with the captive above it (freeing him, the rope),
  Gottfried und das Kreuz, Das Kreuz des Inquisitors, Der Schädel des Dämons; reminders Unhold-Grotte,
  Kampfablauf.
- Schaurige Stätten, added: Szenen der Vergangenheit and Fliegende Gegenstände.
- By hand: zones and bonds, the pact that wakes the cross, Wie ein Blitz as an enemy trait.

**Unter Wölfen** (first edition, converted)

- Infiltrator (Schattenlenker): Schattenversteck is a state – slipped into with Heimlichkeit, left by anything
  done to someone else. In it single attacks on the hunter fail. From the action panel: Hilfe aus den Schatten,
  Sammeln, Rettung aus den Schatten, Schattenschlund (an enemy is out of the fight until Ini 0), Abwesenheit
  (Coups and Ideas are shared out, an elixir die of each comes back at Ini 0). Schuss in den Rücken is a box in
  the roll dialog, Hindernis a button on the result card of an attack on a companion. Flüsterkunde I and II.
- General powers: Spuren verwischen (+2 on Heimlichkeit for the group in a region), Einbruch (esprit stars count
  as successes).
- Gear and artefacts: Pelzling, Kräuterduft (also looking for the herbs), Fenris-Fessel, Werwolfblut, Mondherz,
  and Höllenartefakt: effect and curse are rolled from the panel and kept; those with numbers act by themselves.
- The moon: a fight with a child of the moon rolls whether it shines; the GM can change it. Kind des Mondes,
  Mondlicht, Klauen des Mondes, Mondbindung.
- Enemies: Grauwarthe-Regeneration, Kampfwut (first-edition core rules), Schutz Grauwarthes (a GM button that
  throws the damage back), Stationäre Verankerung, Zielautomatik. Heilendes Mondlicht and In die Enge getrieben
  keep their second-edition form from the core pack.
- Environment effects: Mordmoos, Kerze der Sehnsüchte, Mondherz with Das Mondherz entreißen, Quecksilber.
- Engine: extra damage written as "Zusatzschaden (Elixierwürfel)" rolls an elixir die (it rolled a blood die).
- By hand: bonds, area attacks on a hidden hunter, MH boxes, Utzens drittes Bein, the coins and prints.

**Das Geheimnis der Inseln, Geisterhafter Rhein, Havelland** (the first is first edition)

- Enemies: Dämonologie (three summoning buttons), Zauberverwertung (targeted mobs become Hex), Klingenwirbel
  (its attacks cannot be parried or dodged), Hex-Reaktion for construction points a hunter spends in the roll
  dialog, and the rider Zorneswallung (Rage until the hunter boils over).
- Environment effects: Carlotta (a companion who is no combatant), Enge Gasse, Im Boot, Beklemmende Umgebung;
  Parley! as a reminder. Nachschub, Gestaffelter Kampf and Flucht were already in.
- Landvermesser (Havelland – Burg und Macht): Vermessungen, Entfernung schätzen (a shot without penalty dice,
  for the hunter or for a companion), Bodenbeschaffenheit.
- Engine: a `preAttack` handler can set `ctx.extra.noDefense` – the attack is resolved without a defence prompt.
- No rules of their own: Felder, Höfe, Dorfidylle; Ruhm und Ehre (fame and its events are told, not rolled).

**Reiseführer der Deutschen Lande** (second edition)

The professions and profession variants of the guide. Bonds, movement and downtime actions are not tracked, so a
power that frees, binds or needs a downtime action is a button that does what follows from it.

- Grenzjäger Markovias: In der Haut des Feindes (a box for hiding; the insidious attack counts Heimlichkeit),
  Widerstand des kalten Herzens (Corruption as a bonus and as buffer LP), Markovianisches Wissen (an enemy you
  know: a bonus against it, its immunities do not count).
- Tunnelpionier: Tunnelkampf (the ceiling comes down on everyone).
- Wunderheiler: the three superior elixirs, Aus der Praxis lernen, Studium der Heimtücke.
- Diplomat: Goldene Zunge (successes to spend on freeing and binding, with the reward for binding to yourself).
- Nachtwächter: Genau hinschauen, Alarmsignal (rising cost; for the round a +2 box on melee attacks or a button
  to break away), Festnahme (an enemy two hunters are bound to has no immunities and sheds no influence levels).
- Bänkelsänger: Musizieren, Lernen durch Gesang, Koordinierter Angriff.
- Bannmaler: Bannzeichnung (ban points that hurt at every Ini 0), Kreaturengemälde (painting points that focus a
  test, with the Janus die), Verbannung.
- Hermetiker: the three hermetic elixirs, Studium der arkanen Wege (a leader's Hex set aside for Quintessence),
  Das dritte Auge.
- Infanterist: Grundausbildung, Feldbehandlung, Siegesruf, Alle in Deckung!, Waffendrill, Verwundeter Kamerad,
  the three passive effects, Für Fürst und Heimat, Letzte Anstrengung.
- Studiosus: Akademisches Studium, Herzstich (a penalty level that stays), Horizont erweitern (a growing bonus on
  a skill picked with a box).
- Wanderhändler: Geleitschutz (mob friends), Ortskenntnisse (initiative and attack bonus for a round; a hunter
  can decline), Bestechungsgeld.
- Postreiter: Unaufhaltsam, Augen zu und durch, Aufstöbern (resources above the base; initiative from them).
- Mechanikus: Verwertbare Teile (a button for every hunter), Diagnose-Einheit, Magnetbola, Blutgespeister Schild,
  Mechanischer Verteidiger.
- Wildschütz: Schmutzige Kugeln (a box that lets the poison buttons ride on a bullet), Jagdtrieb, Auf der Pirsch.
- Synodalagent: Vergeltung Gottes (the mark answers every Blessing a hunter spends).
- Reichsritter and the Teutonic Order: Rittergut, Anführer an der Spitze, Schutz durch Gefolge,
  Ordenskameradschaft, Ordensgebete.
- Gelehrter des Wächterbunds: Belesen. Ränkeschmied: Lügen, Adaption, Kontakte und Gefallen.
- Konverse (revised; replaces the first-edition version of Archiv IV): Boden segnen (a stack of Blessings to heal
  from), Reinigende Natur (a stack of Coups to strike with), Hilfsbereitschaft.
- "As if below 0 LP" (Letzte Anstrengung, Ordenskameradschaft) is an effect that the powers of this pack respect;
  powers of other books still read the life points.

**Terra Italica** (second edition)

Most enemy powers of the book are reprints from the Regionalia volumes and the core rules and were already there.

- Goliardi: Beste Freunde (name a friend once a fight; whatever the friend can do from the panel for AP can be
  copied for the same AP and is then in the Goliardi's panel until the fight ends), Freiheit (a +5 box for locks).
- Korsarenjäger: Ritter zur See (a choice of buffer LP, Blessings or Coups at the start of a fight).
- Venturiero: Hiergeblieben!, Schlachterfahrung (counts the enemies bound to you), Solddienst.
- Mercorellista: Wurfsteine aus weissem Kalk (thrown weapons have base damage 4), Salentinische Seide,
  Ambrosia-Honig.
- Hexenstreiter: Verhexte Waffe (Quintessence at 5 successes; with 4 Quintessence no leader sheds influence levels
  at Ini 0).
- Äthermatrose: Marine-Muskete, Wasserbrechungsfeld, Netzschleuder.
- Tarantist: Koordinierter Tanz (a shared pool of resources), Zauberbanntanz (a +2 box for dancers), Schützender
  Tanz (buffer LP at Ini 0); one dance a round, others join for 1 AP, a dance ends with its dancer.
- Riders: Wiederholung (a GM button repeats the attack with fewer dice, once a round), Bandenopfer (a mob is used
  up, or the attack cannot be made), Bandenverräter, Anpassung (both forms).
- Traits: Uneins, Einflussheilung, Hex-Schutz (a GM button on the result card), and three more wordings of
  Hex-Reaktion.
- Environment effects: Kakophonie (with ear protection), Überraschung, Spinnenweben (the AP, the free test, the
  group test); the allies Yannis Cordella and Vittorio Borghese with one favour at every Ini 0.

**Bonds** (`scripts/bonds.mjs`)

Who is in melee with whom is tracked for every fight and shown in the combat tracker (a line under each
combatant) and at the top of a hunter's bond buttons in the action panel.

- A melee attack between a hunter and an enemy binds the two – not an insidious attack, not an area attack, not
  an enemy whose traits say it cannot be bound. Whoever falls loses its bonds.
- A hunter who attacks an enemy that companions are bound to gets a button per companion on the result card: that
  companion steps back (relieving, pushing in between).
- The action panel sets and ends bonds by hand: go into melee with the targeted enemy, no longer bound to it, stand
  free again, and for the GM "the targeted enemy stands free". Nothing is ever refused because of a bond.
- A bound hunter who shoots is reminded of what the weapon needs (a free shooter for thrown weapons, crossbows and
  muskets; a free target for muskets).
- Core powers that now act by themselves: Wegstoßen, Abtauchen, Deckung (one enemy at most until Ini 0), Leibgarde,
  Verhöhnen and Winken (they check that the enemy stands free), the rider Wegstoßen, Nebelbombe, Chaotisches
  Verhalten (the new target is drawn by lot), Versetzung, Jägerwurf, Feindmagnet.
- Newer books: Schlachterfahrung counts the bound enemies itself, Festnahme holds whoever two hunters are bound to
  (no button any more), Hiergeblieben!, Magnetbola, Augen zu und durch and Alarmsignal set or end bonds.
- Standing free is read from the bonds where a power asks for it: Jagdelixier and Dianas Segen (no box any more),
  Speerwurf and Auf der Pirsch (offered only to a free hunter), Feuerregen (bound mobs are out of reach),
  Deckungsschutz and the rider Sturmangriff (applied by themselves when the creature stands free; the GM's button
  stays for a bound one), Bandenexplosion (the bound hunters take the damage), Frontschwein (a button after a
  ranged hit), An deine Seite rufen, Goldene Zunge (its successes free and bind the targeted enemies), and the
  limit of one bond in an Enge Gasse.
- A bound enemy that shoots is noted on the card.
- Other packs read `api.bonds` (`of`, `count`, `isFree`, `bound`, `bind`, `unbind`, `free`, `line`).

**Rerolls** (`scripts/rerolls.mjs`)

- Ambition: after an attack or a defensive reaction the result card has a button that spends 1 Ambition and rolls
  up to two HeXXen dice of that roll again – blank faces first, then a single esprit star that makes no pair; a
  success is never touched. The card is worked out again with the new dice. Once per test, for the attacker's roll
  and for the defender's.
- Four dice on attacks with Waffenambition or Dämonenbann, and on an insidious attack with Verstecke
  auskundschaften. Vielseitiger Zorn adds a second button that spends Rage and rolls at least three.
- A plain skill test has no result card: the last one is remembered on the hunter for ten minutes, and the action
  panel offers the reroll and says the new total.
- Verwirren: for 1 Idea a leader's attack or comparative power is rolled again with as many dice; the second
  result stands. The hunter who was attacked and every companion with the power get the button.
- Other packs use `api.rerolls` (`candidates`, `roll`, `whole`, `worth`); a roll's dice are in `ctx.faces`
  (`raven`, `esprit`, `blank`) and `ctx.pool`.
- By hand as before: rerolling a blessing die, a blood die (Anatomische Kenntnisse) or a whole test of one's own
  (luck point, Loa-Orakel, Fehlerfrei und fehlerhaft).

**Money, loot, upkeep and the market** (`scripts/money.mjs`), in the manner of WFRP4e's /pay, /credit and trade

- Works on the system's own fields: assets (Vermögen), loot (Beutegut) and the upkeep the system works out for each
  hunter (including what other modules such as hexxen-fibel add to it). The system's own assets, loot, buy and sell
  dialogs stay as they are.
- Chat commands (`/hxa` lists them):
  - `/credit 100 [each] [loot] [reason]` (GM): a reward card for the group; each hunter's player claims their share
    (split evenly, or the full amount each with `each`; `loot` adds it as loot instead of money).
  - `/pay 50 [reason]`: the GM asks the group to pay (a Pay button per hunter); a player pays from their hunter.
  - `/give 20 <hunter>`: hand money to another hunter.
  - `/upkeep [x2]` (GM): collects upkeep from the group; who cannot pay is marked with the shortfall and the rule
    for it. `x2` for a long phase.
  - `/loot` (GM): the loot of the current fight. `/market`: opens the market for your hunter.
- The group is the hunters the GM has selected; else the player hunters with a token on the scene; else all player
  hunters.
- After a fight the GM gets a loot card (setting): the loot written in the beaten enemies' notes ("Jz x N Gulden" =
  N for every hunter, "N Gulden" = shared) plus the system's loot fields, with a button per hunter and one for all.
- The market (sheet menu "Market" or `/market`): buy everything with a price from the item compendia and the world;
  sell what has a price. Haggling is a Redekunst test with the merchant's cunning as a penalty (the GM picks it in
  the window, or an elixir die is rolled); each success moves the price by 5 %, 50 % at most. The deal is carried
  out on the GM's client and posted. Selling reminds that it takes a downtime action (or that a market day covers it).

**Downtime actions and travel** (`scripts/downtime.mjs`), in the manner of WFRP4e's endeavours and /travel

- `/downtime [day|dayoff|rest|long|N] [reason]` (GM) hands out downtime actions to the group: 1 for a day, 2 for a
  day off, 5 for a rest phase (with an upkeep card, everyone fully healed), 8 for a long phase (double upkeep, fully
  healed), or any number. Unused actions from the last handout are lost and shown on the card. Every handout except
  a bare number starts a new day: the mystic's day (spells cast, the one given up) and an indulged vice end.
- `/travel <N|die|avg> [pack|riding]` (GM): a journey of 1–5 stages (an elixir die, or 3 on average), one action per
  stage, upkeep every 3 stages (4 when all have pack animals, 5 when all ride; stages carry over to the next
  journey), everyone fully healed on arrival.
- The card has a "Spend downtime" button for each hunter's owner; players can also type `/downtime` or use the sheet
  menu "Downtime". The window lists what the hunter can do and rolls the test where there is one; the GM's client
  carries it out and posts it:
  - earn money (a skill of the hunter's choice, Gulden per success by the size of the place: 1, 2, 5 or 10),
    mass questioning (Praktisches Wissen, information per success), recovery (every EH and MH box), a whole day of
    recovery (2 actions: LP, boxes, Coups and Ideas), market day (covers every sale in town; opens the market), a
    big purchase, work with a power (opens the action panel), scraping by, or anything else with a note.
  - With hexxen-fibel: scouting (Recherche; terrain points, +1 on a later Akrobatik, Heimlichkeit or Praktisches
    Wissen test, ticked in the roll dialog), indulging a vice (elixir die × 10 Gulden and an EH box; elixir die × 2
    buffer LP at the start of the next fight), hunting (Heimlichkeit, 3 Gulden per success), tending the horses
    (+1 on Akrobatik in the next fight while mounted), practice (1 Coup or 1 Idea above the maximum, once per
    handout), caring for weapons (Handwerken; +1 on attacks in the next fight).
  - Faction duty: a hunter whose hunter file (hexxen-fibel) lists faction memberships owes one action to each of them
    when three or more come at once; the window shows the faction's duty and offers a test.
- EH and MH boxes use the system's own counters (2 first-aid boxes, 4 magical-healing boxes). Wunden heilen and Blut
  reinigen cross off an MH box of the patient and are not cast when none is left (the costs come back); Kraft aus
  Zauberei gives one back.
- By hand: what a mass questioning reveals, producing things with powers, which weapons were cared for, a hunting
  companion's bonus (entered in the roll dialog), whether a big purchase needs an action.

**Mounted combat** (`scripts/riding.mjs`), the optional rule of Buch der Regeln 2

- A hunter with a riding horse or war horse on the sheet (items Reitpferd, Schlachtross) and Akrobatik 1 gets "mount"
  in the action panel (2 AP in a fight); riders of the Fibel without such an item keep their two mount buttons.
- In the saddle: rider and horse are not bound (bonds end on mounting, melee attacks bind nobody), ranged attacks are
  at −3, an insidious attack gets a reminder, and the defence card's dodge button rolls Akrobatik (1 AP).
- "Halt the horse" takes hold at Ini 0: then the rider counts as on foot (can be bound, no −3), gets off for 2 AP and
  rides on only while unbound. Jumping off a moving horse is a fall.
- A war horse tramples once a round (8 dice, damage 5 + successes, armour counts): by itself at the target of its
  rider's melee attack, or from the panel at a targeted enemy.
- Horses have LP on their item (riding horse 20, war horse 30; armour 1, a war horse in harness 2). A result-card
  button moves an enemy's hit from the rider to the horse (the GM's call), and "the horse is hit" takes a number. A
  dead horse throws its rider: 3 blood dice of pain damage, less the successes of an Akrobatik test from the panel
  (untested it lands at Ini 0).
- `/panic N` (GM, 0–5): every rider gets a discipline test (Praktisches Wissen, the horse's discipline 2 or 4 as a
  bonus, N as a penalty; without a rating the attribute alone is rolled). No success: the horse bolts and throws.
- Outside a fight a hurt horse is tended with Praktisches Wissen (1 LP per success, twice a day; a downtime handout
  starts the new day).
- Fibel: Niederreiten adds the horse's discipline by itself, throws the rider when it fails and hurts the horse.
- By hand: taking the insidious bonus off again, enemy attacks aimed at a horse without a rider, a horse's own place
  in the initiative.

**Crafting in downtime** (`scripts/crafting.mjs`), Buch der Regeln 1

- The downtime window has a "Workshop" for hunters with a production power: Elixiere herstellen (Mystisches
  Wissen), Wurfgeschosse herstellen (Handwerken), Gifte herstellen (Fingerfertigkeit), Schießpulver herstellen
  (Handwerken). One downtime action and the test; every success is one unit among the recipes the hunter's effects
  have taught (Elixiere der Heilung: Heil-Elixier and Gegengift, and so on).
- After the test the window lists what is still to hand out: how many, what, and for whom (the maker or a comrade).
  The GM's client raises the count on that sheet or copies the item from the item compendium. With a single recipe
  (powder) the units go straight to the sheet.
- The window says whether a laboratory is on the sheet; it does not refuse without one (there may be one in town).
- A downtime action as a price: panel actions of the other books that take one by the rules (making CP, mead,
  voodoo medicine, dolls, shrunken heads, curse tablets, Seelenschnaps; practising, repairing, recruiting, a
  fencing school, rituals) now cost one of the hunter's downtime actions and say so when none is left. The world
  setting "Powers cost their downtime action" turns that off.
- By hand: the +2 of the root effects (Grundwissen der Alchemie, Fingerspitzengefühl) as with all passive bonuses,
  Labor des Elixiermischers, building Unikate (one per level, picked on the sheet), selling what was made.

**Animal companions and hunter helpers** (`scripts/companions.mjs`), Fibel modules 16 and 5 – need hexxen-fibel

- hexxen-fibel keeps a hunter's animals and the mark "is a helper" in the hunter file, counts their upkeep and
  brings the skill Abrichten. This module lets the animals work, by what each kind is good for:
  hunting animals add the rating in Abrichten to the downtime action "hunt" (+5 at most); a guarding animal gives
  that many buffer LP when a fight starts; watch and scouting are boxes in the roll dialog of Aufmerksamkeit and
  Recherche; a show is a downtime action rolled with Abrichten (5 Gulden a success, times two to four by the
  animal, the size of the place as a bonus); fetching, dog post and pest control are tests from the action panel.
- A fighting animal is a mob friend of half the rating (rounded up): sent the safe way it is back with the next
  round, only a risky use can cost it.
- Every animal beyond the first asks for one downtime action when three or more are handed out; those actions are
  held back like a faction's duty.
- A helper (marked in his hunter file, with the name of the hunter he helps) gets one downtime action for every
  two the group is handed. His window only offers crafting and earning money – ten Gulden a success, paid to the
  hunter he helps; what he makes is handed over from the workshop rows.
- By hand: representation, pigeon post, swapping hunter and helper, a helper's level-up.

**Quarters** (`scripts/quarters.mjs`), Fibel module 15 – needs hexxen-fibel, which keeps the quarters

- hexxen-fibel holds the list of quarters, their facilities and levels, who shares the upkeep, and counters for
  quarter points in the hunter file. This module plays the visit: a hunter who was handed three or more downtime
  actions at once may visit a quarter he shares (no action); his old quarter points lapse.
- The facilities are rows of the downtime window, one action each: ballroom, library, training room and wardrobe
  write their points into the hunter file; the chapel gives Blessings; the guest house calls mob friends who stay
  until the next handout of three or more; the steward's office fills a building fund; the storeroom gives
  everyone supply points; the estates pay out; in the dungeon a prisoner is questioned (+5 against the power
  named, a box in the roll dialog). "Once a visit" counts for the whole group; the steward is whoever used the
  office first.
- Laboratory and workshop add their level to the crafts done during the visit (the laboratory to elixirs, missiles
  and poisons; the workshop to everything rolled with Handwerken). The stable tends one horse per level:
  discipline +1 and 10 more LP until the next visit.
- Quarter points are spent from the action panel: a library point as an Idea, a training point as a Coup, a rumour
  point or a wardrobe success as a note, a supply point for a recovery once a day.
- A ship that is a quarter: its chart room adds its level to the navigator's stage tests, its hidden hold a load
  per level (the ship quarter with the name of the ship of the sea rules, else the only one).
- By hand, in hexxen-fibel's window: buying, building and paying for it (the building fund is only counted),
  mothballing, kitchen, servants' quarters, steering, rigging and guns, the prisoner himself.

**Factions** (`scripts/factions.mjs`), Fibel module 3 – needs the module hexxen-fibel, which keeps the hunter file

- hexxen-fibel knows the fourteen factions, who is a member, the fee in the upkeep and the paths they open. This
  module carries out the duty action in the downtime window: Gulden per success (with the losses of a botched
  deal or investment), weapon poison bought, faction points written into the hunter file, +1 on a skill until the
  next rest phase, soul-light research (1 LP of the maximum for 25 Gulden or 3 CP) and salvage (a blood die × 25
  Gulden of loot, a box on a blank).
- Faction points are spent from the action panel: a Coup or an Idea, one more success, a failed test saved. They
  lapse when the next rest phase is handed out, and so does what a duty lent.
- Roll dialog: +1 on Redekunst among the circles of one's faction, −2 for the disgraced (boxes to tick).
- A deserter rolls a HeXXen die before every downtime action and loses it on the esprit star; an outlaw rolls after
  every action and pays 20 Gulden on the star, 20 more each time.
- A duty that was not done is owed twice with the next handout of three or more actions; missed again, the GM is
  told to exclude the hunter.
- **More factions** (`/factions`, GM; also in the module settings): a list of the world's own factions – name, fee,
  circles, exclusion, hunter path, the duty and what it brings (Gulden, points, a +1, or the member's choice
  between points and the +1), what a point is good for.
  They are merged into hexxen-fibel's list on every client, so its hunter file, fee and paths treat them like the
  Fibel's. Seven suggestions come along as house rules, not from a book: the Knights Hospitaller (one order; the
  duty is either the hospital – points for Erste Hilfe – or a caravan – +1 on a weapon skill or Seefahrt), the
  Teutonic Order, the Imperial Knighthood (favour for a Coup), the Bannreiterei and the Frederiksgarde (a +1 from
  patrol or night watch), the Rosicrucians (secrets for Mystisches Wissen), the Brethren of the Coast (a share
  of the prize in Gulden), and four for Sweden: the Hats and the Caps (the two parties of the Riksdag: Gulden for
  the one, backing for speeches for the other), the Church of Sweden and the Aschenritter.
- Foundry 14 swallows the clicks on the tabs of hexxen-fibel's hunter file; a world setting (on by default) passes
  them on to its handler and steps aside once hexxen-fibel handles them itself.
- By hand: joining and leaving, the status after an exclusion, double prices for the disgraced, the box that only
  comes back one per rest, a masterpiece's waiver.

**Creating a hunter** (`scripts/creation.mjs`), Buch der Regeln 1

- "Creation" in the sheet menu of a new hunter (for the GM on any hunter), or `/creation` with the token selected:
  a checklist of the steps with their state. The points come from the sheet itself (hunter points, skill points,
  attribute increases, roles), so hexxen-stufenkonto's budgets are the ones shown.
- A sheet fresh from the sidebar stands at level 0: one button raises it to level 1. Role and motivation open the
  system's own dialogs.
- Warnings at creation: a skill above 4, an attribute at 6.
- "Take the starting gear" puts what the first role lists on the sheet: the linked items (clothing that comes in
  two cuts asks which), a count for the item before it (three vials of weapon poison), 10 CP, the priest's extra
  100 Gulden. "Ten consumables of your choice" become a lot in the downtime window's workshop – free picks among
  the hunter's own recipes of the crafts the role names, no test and no downtime action. Without a recipe the lot
  waits.
- 100 Gulden starting money, once. German and French as languages when the field is empty.
- Starting gear the hunter does not want sells from the same window at half its list price.
- Starting gear and starting money can be taken by the player up to level 1; later only the GM hands them out.
- The short way: one of the rule book's ready-made hunters (one or two per role). The window reads them from the
  rule book's journal in the world – nothing of them is in this module – and fills in level 1, the role,
  attributes, skills, powers, the role's gear with the package's consumables, starting money and languages.
  Offered as long as nothing was bought; everything can be changed afterwards. Needs the official module of
  Buch der Regeln 1.
- By hand: buying powers, skills and attributes one by one (on the sheet), origin, factions and paths
  (hexxen-fibel's hunter file, linked from the window), starting at level 2 with a profession.

**Wounds and healing** (`scripts/healing.mjs`), Buch der Regeln 1

- First aid: every hunter with a rating in Erste Hilfe has it in the action panel, for themselves or the targeted
  hunter (3 AP in a fight). 1 LP per success; an EH box of the patient is crossed off when it healed, none when the
  test failed. The action is only offered while the patient is hurt and has an EH box left.
- Help with lasting influences, in a fight for 2 AP: Erste Hilfe against outer and inner damage (no EH box),
  Redekunst against penalty levels, Muskelspiel against paralysis – a level less per success, for oneself or the
  targeted hunter. Offered while someone in the fight carries that influence.
- Elixirs are magical healing: drinking one crosses off an MH box of the drinker, and with none left the elixir
  stays in its bottle (the AP come back). Sakrale Elixiere, Elixiereinspritzer and Mondtrank spare the box.
- A hunter at −11 LP has dropped out: first aid and elixirs refuse during that fight; at its end they come to at −10.
- `/night [sky|tent|bed|inn|die|N]` (GM): a night's rest for the group – 1, 2, 3 or 4 LP (inn when nothing is said),
  an elixir die or a number; every EH and MH box comes back and a new day begins.
- Powers and items of the other books that cost, need or give back a box do so by themselves: a box as a price is
  crossed off and the action is not offered while none is free ("EH or MH" takes an EH box while one is free –
  swap it on the sheet if you would rather give the other); magical healing and remedies ask for an MH box of the
  patient and hand the costs back when there is none; boxes that return are freed on the sheet.
- By hand: Tiefschlafsaft's extra EH box, the MH box a hell artefact holds, the choice of Shanty der Moral and
  Fernheilung, and healing of a dropped-out hunter by a power that says it can.

**The ship, sea travel and sea battles** (`scripts/sea.mjs`), from Mare Monstrum and Mare Monstrum Obscura

Both books are first edition. Converted for the second: the navigator tests Seefahrt, the lookout Recherche, the
charts Akademisches Wissen.

- Sheet menu "Ship" or `/ship` opens the ship's window for everyone. The GM enters the group's ship: name, a type
  from the list or a size of 1–11 (agility and speed follow from the size unless entered), hits, and who steers – a
  hunter, or a crew member with a number of dice. A ship is disabled when its hits reach its size and sunk at twice
  that; every hit is −1 on its tests.
- `/sail N` (GM): a journey of N stages on the own ship. Every stage has its weather, and the navigator rolls from
  the window (a hunter's own roll dialog with the modifier filled in; +1 for every other hunter who knows Seefahrt).
  A stage that succeeds brings each hunter a downtime action. On landfall the journey card of `/travel` follows
  (upkeep every 3 stages, everyone healed), and the ship's own upkeep is announced every 15 stages.
- `/passage N [crew] [direct]` (GM): the group as passengers. The ship's route adds a blood die of stages unless
  `direct`; a payment card asks for the fare (cabin, or the crew's bunks for less money and half the downtime
  actions), then the journey card. Passage points are spent by themselves: first on the detour, the rest on the fare.
- Ports: the GM names the kind of port in the window (five sizes, −5 to +5 on asking around). While the group lies
  in one, the downtime window has "In port": find a passage (Praktisches Wissen; a success finds a ship, further
  ones are passage points), and with a ship of one's own find cargo (each success is a ship load on offer at 1000
  Gulden, once a stay) and find buyers (bonus = the stages the cargo was carried, each success a buyer for one
  load).
- Cargo: the hold takes the ship's size in ship loads. Buying and selling is done in the ship's window; one
  Redekunst test haggles over a whole lot (5 % a success, the merchant of the market setting). Buying posts a
  payment card for the group, selling a reward card. A journey with `/sail` adds its stages to what is aboard; the
  GM corrects the distance, the loads and the passage points in the window and can stow a load by hand.
- A sea battle is started in the window by the GM: the enemy (type or size, navigator dice), high sea or coast,
  distance and environment (rolled when left empty) and the distance beyond which a flight succeeds. Each round the
  window shows whose manoeuvre it is and offers what is possible: ahead and fast ahead on the high sea, weaving and
  daring weaving near the coast (each closer or away), a firing position at distance 2 or less (a broadside: 1 hit),
  closing and boarding at distance 0. The risky ones cost a hit when they fail. The GM plays the enemy with the same
  buttons; a crew member's dice are rolled by the module.
- Jobs aboard: one hunter a round, each job once a battle – a quick repair, rousing the crew, readying the guns,
  keeping a lookout, studying the charts, hiding below deck. Seafarers get +2. The window rolls the test and keeps the
  result: an ignored hit, sailors of level 2, a stronger first broadside, lookout points that undo a change of
  conditions, one switch between high sea and coast, hunters who start the fight on deck at +10 Ini.
- The end of a round: with a die (wind and current may shift, the chase may reach or leave the coast) or without.
- Boarding hands over to an ordinary fight. Start it as usual: the first hunter's action panel brings the own crew
  as mob friends in waves of up to five (the roused ones at level 2) and counts down the enemy's waves; those who
  hid get their +10 Ini at the start.
- Repairs: while the ship is disabled the downtime window offers "repair the ship" (Handwerken; successes gather,
  the ship's size in successes mends a hit) and "lend a hand" (+1 on the next repair test). The dry dock in the
  window mends everything and names the price.
- Named ports and goods (`scripts/sea-ports.mjs`) – a house rule on top of the book, in the manner of WFRP4e's
  trading. The GM picks the port from a gazetteer of 92 ports of 1733 (Mediterranean, Atlantic coasts, North Sea,
  Baltic, northern seas, Caribbean, North America, and the river towns on Rhine, Main, Danube, Elbe, Havel and Oder),
  each with its size, the goods it sells cheaply (−20 %) and the goods it pays well for (+20 %; what it makes itself
  sells there at −20 %). There are 21 goods from grain to amber; "mixed goods" at the book's flat 1000 Gulden are on
  sale everywhere, and an unnamed port (name and size typed in) trades only those, exactly by the book.
- Distances: between two named ports the module knows the direct distance in stages (the same waters 1, one more
  for every sea in between, an ocean 5; on a river 1–3 and one more upriver). `/sail Venedig`, `/sail 3 Venedig` and
  the window's "Journey to" use it and make port there on landfall; `/passage Athen` does the same for passengers.
  For cargo between named ports the direct distance is the bonus on finding buyers, whatever detours were sailed.
  The GM can say what a stowed lot is (a prize of sugar, loot turned into goods).
- By hand: placing the enemy crew, sea monsters and special ships, cannon types, turning loot packages into ship
  loads, favours bought with passage points, paying the dock and the ship's upkeep (`/pay`).

**Baggage** (`scripts/pack.mjs`), HeXXen's answer to encumbrance

- Sheet menu "Baggage" or `/pack`. HeXXen has no weights; two things are limited.
- Consumables: elixirs, poisons and missiles (grenades, special bullets, mighty powder), 15 units at hand. The window
  moves units between "at hand" and "stowed" (on an animal or in a vehicle of the hunter or a companion), not during
  a fight. Stowed units are out of reach in a fight: the module's elixir, poison and missile actions do not count or
  use them. Other things with a count can be marked as consumables. A hunter who starts a fight with more than 15 at
  hand gets a line on the start card.
- Wealth (Gulden and loot): twice the upkeep on the body (100 to 300), plus what the animals, vehicles and chests on
  the sheet take (items named Lasttier, Reitpferd, Schlachtross, Kutsche, Wagen, Truhe, Flussschiff). Animals that pull
  a vehicle carry nothing, a vehicle without its animals neither. The window shows the hunter's and the group's room;
  a money card says when a claim brings more than fits.
- `/travel` reads from the sheets how the group travels (all with a horse: upkeep every 5 stages; all with a horse or
  pack animal: every 4), unless the GM says `foot`, `pack` or `riding`.
- By hand: who carries whose surplus, loot loads of a river boat, the upkeep of animals and vehicles (shown as a sum).

**War scars, corruption and madness** (`scripts/afflictions.mjs`), written into the hunter file of hexxen-fibel

- Works only with the hexxen-fibel module (its hunter file, "Jägerakte", keeps the books); each part follows that
  module's switches for Fibel modules 12 (kinds of corruption), 13 (madness) and 14 (war scars).
- War scars: a hunter who drops below −10 LP in a fight earns one (again if revived and dropped again). When the
  fight is deleted the GM gets a card per hunter: the six kinds as buttons, one suggested from the hunter's state
  (inner damage → weak organs, paralysis or penalty levels → tremor, outer damage → burn scar, no EH or MH box left →
  weak muscles), a d6, and the limit (more than the higher of Körperkraft and Athletik ends the career).
- Corruption: when the corruption on the sheet rises above the sum of its kinds, the GM gets a card to give the new
  points a kind (or a d6). The hunter's negligible kind is ignored (the point comes off again); a priority kind rolls
  a HeXXen die, the raven makes it two. Spells that bring corruption suggest intent (Vorsatz). The limit is the
  Willenskraft (with intent: reached already at equal).
- Madness: `/madness` (GM) asks whether an event was traumatic – one level, or a Janus die when it may be heavy
  (blank 1, Janus 2) – and five lasting penalty levels bring the same card by themselves. Every level brings a
  disorder (picked or a d8); the limit is Wissen.
- GM commands for the targeted (else selected) hunters: `/scar [N]`, `/corruption [N] [kind]` (with a kind it is
  given at once), `/madness [N]`.
- Recovery in the downtime window (section "Hunter file: recovery", only what the hunter has):
  - treating wound and burn scars and weak organs alongside a downtime action (10 Gulden or an own remedy; from the
    sixth treatment a blood die each time, the blank heals one),
  - the surgeon for a broken bone (200 Gulden, a blood die of actions at once, in vain on the blank),
  - caring for a companion's tremor, weak muscles, depression or bipolar disorder (helper's test against the
    patient's pool rolled for them; net successes are points, 10 minus the patient's rating heals one),
  - the pilgrimage against sin (once in a life), donations against corruption (the hunter count × 100 Gulden), the
    change of nature against intent (a note), and odd behaviour fading (a HeXXen die after every two actions).
  - Facing a phobia is a panel action in a fight (−5 for the fight; lasting it out takes one phobia away).
- With hexxen-fibel's "optional rules" on: broken bone −1 on Athletik skills, tremor −1 on Geschick skills, weak
  muscles −1 on Muskelspiel and Unempfindlichkeit, burn scar −1 on Redekunst, a roll-dialog box for refined company;
  wrath −1 per point on Redekunst and +Coups (or Ambition) after a fight, corruption −1 per point on Erste Hilfe,
  guilt's blood dice at the start of a fight, helplessness's dice after one (+1 on Geistesstärke in the next fight);
  mania (+2 Aufmerksamkeit, no recovery), the bipolar mood rolled every new day, schizophrenia (+2 Recherche, −2 on
  downtime tests), narcissism (−3 on Redekunst and Erste Hilfe, a blood die of Coups or Ideas at the start of a fight),
  passive aggression (−2 on Redekunst), weak organs (a HeXXen die before each downtime action, the esprit star leaves
  only recovery). The changed maxima and upkeep are hexxen-fibel's own.
- By hand: the kind of a scar when the cause is clear, which disorder is the strongest one to play, the recovery
  points of wrath, helplessness and narcissism and the adventures of mania and passive aggression (counters in the
  hunter file), the witch's cure for schizophrenia, the persuasion of a companion with a phobia.

**Spell items** (`scripts/spells.mjs`), in the manner of the WFRP4e system

- The module adds the item type **Spell** (`hexxen-automation.spell`, declared in `module.json`). Its sheet shows
  teachings, casting time, AP, Quintessence cost, test and modifier, corruption when learned, source and a
  description; the "Details" side edits them. "Automation" links the item to one of the automated spells (a spell
  named like one is linked by itself); without a link the spell is cast generically: the item's AP and cost are
  paid, its test is rolled with its modifier and the card shows the successes.
- Hunter sheets of casters get a **Spells** tab (wand icon): every known spell with its casting time, cost and
  test, split into spells for a fight and spells outside one. Click a name for its description; the dice button
  casts it for Quintessence, the star as a free cast of the day; marks show what was cast today and what was given
  up for Kraft aus Zauberei. The tab also shows the Quintessence, the free casts left and the night's rest. Spells
  with several ways to cast them, or an amount to enter, ask in a small dialog.
- Every cast posts a spell card in the caster's name: the spell, how it was cast and paid, the successes, what the
  automation did, and the description to unfold.
- With hexxen-fibel, spells written in the hunter file (Jägerakte) get a button in the Spells tab that adds them as
  items (from the world compendium where it has them).
- Spells are dragged onto the sheet like other items (the sheet's edit mode). A GM gets a button in an empty Spells
  tab, or calls `hexxenAutomation.spells.createCompendium()`, to create the world compendium "Spells (HeXXen
  Automation)" with the 30 spells of the Fibel (fields filled in; the description is the module's own short note).
- What the item says replaces the automation's defaults (AP, cost, test, modifier), so a house rule is entered on
  the spell. Items named `Zauber: <name>` from 0.43.0 still work.
- The HeXXen system does not know the type and ignores such items everywhere else.

**Spells of the Mystische Tradition** (`scripts/powers/zauber.mjs`)

- Every spell is an entry in the action panel and in the Spells tab: it takes the AP and 1 Quintessence (or what the spell asks for),
  rolls Mystisches Wissen with the spell's own modifier where there is one, and applies the outcome to the targeted
  tokens. While Grundlegendes or Fortgeschrittenes Zauberwissen has a cast left, each spell has a second entry,
  "free cast of the day".
- The day is kept on the hunter (effect "Zaubertag": free casts used, spells cast, the spell given up for Kraft aus
  Zauberei). "A night's rest" in the action panel starts a new day and ends everyone's lucky dice.
- In a fight: Ableitung (to a hunter, or to an enemy after a touch; paralysis becomes penalty levels), Aura der
  Spirituellen Führung (Blessings past every limit, mind damage for each one spent, all gone at the end of the
  fight), Blut reinigen, Dämonische Aura, Fesseln lösen, Fest der Götter, Gleißendes Licht (more against what is
  vulnerable to light), Lebensraub (a box on the Fausthieb attack), Rettung vor dem sicheren Tod (against the
  highest leader's level; wakes the hunter at the end of the fight), Segensraub, Todesstarre (heals at Ini 0),
  Verbannung (unnatural mobs among the targets), Vertreibung der Untoten (points spent from the result card when
  an undead attacks in melee), Wiedererweckung (mob friends for the fight), Wunden heilen, Zahlenreihe (the row is
  counted; the Quintessence is paid with the "one").
- Outside a fight: Dämonenpakt (pact points as a box in the roll dialog, the die afterwards is rolled), Exorzismus
  (rolls the spirit's Willenskraft), Glückszauber and Schutz vor Bösem (dice counted on the hunter, added in the
  roll dialog by hand), Göttermahl (each success becomes a Coup, an Idea or buffer LP from the panel),
  Naturverbindung (LP after every test), Ritual der Hast (initiative at the start of the next fight). Ausspähen,
  Mit Toten sprechen, Person ergründen, Rauschkampf, Schicksal formen, Zauber des Reichtums and Zukunft vorhersagen
  roll and say what the successes are worth.
- Mystischer Experte is a box on Mystisches Wissen, Mystische Untersuchung an action with its three difficulties,
  Kraft aus Zauberei an action per spell not cast today.
- By hand: EH and MH boxes (the note says when to cross one off or restore one), foci and ingredients, learning
  spells.

**Summoned creatures** (`scripts/summons.mjs`)

- A summoning in a creature's notes – `Beschwörung (Wandelnde Leiche (3 für 1 Hex), Hetzender Schemen (2 für 1
  Hex))` – gets one button per creature on the GM's card. The button pays the Hex (or the life points of a blood
  summoning) and places the tokens on free squares around the caster, hidden if the caster is hidden.
- The creature is looked up by name: actors of the world first, then the actor compendia (the world's own, second
  edition, then the rest). Singular and plural are tried, the letters books stick to a name ("BdR2") are dropped.
  A creature found in a compendium is imported once into the folder "Summoned creatures".
- In a running fight the tokens join the tracker with their initiative. When the fight is deleted, the tokens the
  module placed are removed. Settings: "Place summoned creatures", "Remove summoned tokens after the fight".
- No token of the caster on a scene, or no creature of that name: the card says what to place, as before.
- For packs: `api.summons.place(caster, name, count)`.

**Enemy states** (`scripts/states.mjs`)

- Transformation: any power whose name starts with "Verwandlung" has a button to transform and to change back.
  Attribute changes, initiative and armour that the text gives as numbers ("Kkr +4, Ini +2, Pw 3") are written to
  the sheet, the place in the tracker moves with the initiative, and everything is put back on changing back or at
  the end of the fight.
- A creature split into two actors, "Name (Menschengestalt)" and "Name (Werrattengestalt)": the token is switched
  to the other actor (taken from the same compendium if the world does not have it). Lost life points, Hex,
  lasting influences and effects go along.
- Transformed and invisible creatures show an icon on the token.
- Schweber and Flieger – any trait that says "immun gegen Nahkampfangriffe" while standing free: a hunter's melee
  attack on such a creature that is bound to nobody gets a remark on the card. A Flieger loses its bonds when its
  turn ends.
- Setting "Strict rules" (off by default): that attack does nothing and binds nobody, and a hunter's fourth attack
  in a round is not applied. The "Apply to targets" button on the roll card overrides the latter.
- `/surprise` gives the enemies +10 initiative for the current round, `/surprise hunters` the hunters; the next
  round puts it back.
- `/threat` shows the GM's threat level and threat markers; `/threat +2`, `/threat -1`, `/threat 3` change the
  markers, `/threat level +1` or `/threat level 2` the level, `/threat clear` empties the markers. Packs reach the
  counters through `api.threat`.

**Powers under another name** (`scripts/canon.mjs`)

- The module finds a power by its German name. A player whose browser translates the page stores whatever the page
  showed when a power was learned ("Powerful Blow" for "Mächtiger Hieb"). The id of a power stays the same from the
  compendium to the sheet, so the module reads the roles and professions of the item compendia once per session and
  uses their names. Sheets are not changed; `api.renamedPowers(actor)` lists what a sheet stores differently.
- Powers of roles and professions that are in no compendium keep the stored name.

**Passive bonuses** (`scripts/passives.mjs`)

- LP +2, initiative +1, Ideas +1 and Coups +1 from upgrade effects are kept in the sheet's bonus fields. The module
  remembers its own share per hunter and only moves the field by the difference when an effect is learned or lost,
  so hand-made entries stay.
- First contact with a hunter changes nothing. Where a sheet then holds less than the powers give, the GM gets one
  card naming the hunter and the numbers.
- Setting "Write passive bonuses to the sheet" (on).

**Rule summaries as journals** (`scripts/summary-journals.mjs`)

- For a world with its own summary file (see "English display"): the button "Refresh rule summaries" under the
  journal list, or `/summaries`, builds one GM-only journal per book with one page per section. Headings link to
  the compendium entry of the same name. Unchanged books are skipped.

**Comparative powers**

`Terrorwelle: 12 gegen Geistesstärke, 1 Malusstufe pro Differenzerfolg, 1 Hex pro Ziel (Gruppe)`: after the GM's
roll each targeted hunter gets a card to roll the named skill. Every success of difference applies the effect
(influence levels, pain or mind damage, resource loss). Hex is paid per target.

**Ini 0**

When the tracker reaches the system's "Ini 0" entry (or the round is advanced past it):

1. two pain damage per level of outer and inner damage, hunters first, then enemies;
2. enemies with a resistance drop those levels, then roll a blood die and remove that many levels; hunters get
   buttons for their free reduction roll;
3. Hex growth and regeneration.

At the start of a fight leaders receive their starting Hex.

**English display**

The system ships German only and looks things up by their German names, so nothing is renamed. Instead the module
translates what is displayed: interface labels, dialogs, chat cards, and the names of skills, conditions, roles,
professions, hunter powers and NPC powers from the core rules. Active when Foundry is set to English (setting
"English display"). German players are not affected.

**Scripted powers**

Hunter powers, weapons, conditions and NPC traits can carry scripts, matched by item name. Open an item as GM and
use the scroll icon in the header, or register handlers from a module or world script:

```js
Hooks.once('hexxen-automation.ready', (api) => {
  // +2 damage against unnatural enemies
  api.registerPower('Gesegnete Waffe', {
    preDamage({side, targetActor, opts, notes}) {
      if (side === 'attacker' && targetActor.system.isUnnatural) {
        opts.bonusDamage += 2;
        notes.push('Blessed Weapon: +2 damage');
      }
    }
  });
});
```

Triggers: `preAttack`, `preDamage`, `postDamage`, `beforeDefeat`, `defeated`, `ini0`, `roundStart`, `combatStart`,
`combatEnd`, `manual`. Code handlers can also offer buttons: `reactions` (the side that was hit),
`attackerReactions` (the side that attacked), `allyReactions` (hunters standing by) and `uses` (an action power
without a roll), each answered by `react`; `actions` + `act` put a power into the hunters' action panel.
Lasting effects: `api.effects.addEffect(actor, '§Name', {value})` makes `§Name` a power of that actor until the
fight ends.
Helpers on `api`: `damage(actor, n, {type})`, `heal`, `addInfluence(actor, 'outerDamage', 2)`, `addBuffer`,
`changeResource(actor, 'coups', -1)`, `spendHex`, `gainHex`, `defeatMob(actor)`, `reresolve(message, {successesDelta})`,
`combatants()`, `bloodDice`, `elixirDice`, `janusBonus`, `note(html)`. Scripts written in the editor are
stored in a world setting only a GM can change and run on the GM's client.

## Using it at the table

1. Target the token(s), then roll as usual from the sheet.
2. Players click their reaction on the card and roll.
3. Advance the combat tracker; stop on "Ini 0" at the end of the round.

A GM must be connected: all changes to actors are made by the GM's client.

## What it does not do yet

- About 110 hunter powers and upgrade effects of the core rules are automated (`scripts/powers/core.mjs`,
  `core2.mjs`), their gear (`gear-core.mjs`), the Fibel (`fibel.mjs`), Hexenjagd (`hexenjagd.mjs`), Hexenzorn (`hexenzorn.mjs`), Teufelspakt (`teufelspakt.mjs`), Teufelsbann (`teufelsbann.mjs`), Mare Monstrum and Obscura (`mare-monstrum*.mjs`), the Handbuch and the Geheimnisse der Sorbonnik (`sorbonnik.mjs`, `geheimnisse-sorbonnik.mjs`), Jäger and Geheimnisse der Britischen Inseln (`britische-inseln.mjs`, `geheimnisse-britische-inseln.mjs`), Jäger and Geheimnisse der Karibik (`karibik.mjs`, `geheimnisse-karibik.mjs`), Jäger and Geheimnisse des Ewigen Eises (`ewiges-eis.mjs`, `geheimnisse-ewiges-eis.mjs`), the environment effects of the core rules (`environments.mjs`), Aberglaube und Alchemie (`aberglaube-alchemie.mjs`), Von den Wundern der Welt 1 and 2 (`wunder-der-welt.mjs`), mob friends (`mob-friends.mjs`), Die Bannreiterei (`bannreiterei.mjs`), Regionalia Unthote Marschen (`regionalia-marschen.mjs`), Regionalia Koblenz (`regionalia-koblenz.mjs`), Regionalia Wien (`regionalia-wien.mjs`), Regionalia Venedig (`regionalia-venedig.mjs`), Regionalia Rom (`regionalia-rom.mjs`), Regionalia Süditalien (`regionalia-sueditalien.mjs`), Regionalia Alpen (`regionalia-alpen.mjs`), Archiv des Wächterbundes IV (`archiv-4.mjs`), Archiv des Wächterbundes V (`archiv-5.mjs`), Archiv des Wächterbundes VI (`archiv-6.mjs`), Archiv des Wächterbundes II and III (`archiv-2-3.mjs`), Condemnatio and Schaurige Stätten (`condemnatio-staetten.mjs`), Finstere Herzen (`finstere-herzen.mjs`), Unter Wölfen (`unter-woelfen.mjs`), Das Geheimnis der Inseln and Geisterhafter Rhein (`geheimnis-der-inseln.mjs`), Havelland (`havelland.mjs`), Reiseführer der Deutschen Lande (`reisefuehrer.mjs`), Terra Italica (`terra-italica.mjs`), the spells of the Fibel (`zauber.mjs`). Left to the table: movement, horses as fighters, crafting powers, sea
  monsters.
- Passive bonuses of upgrade effects: LP +2, Ini +1, Ideas +1 and Coups +1 are written to the sheet (see "Passive
  bonuses"); a skill +2 and bonuses with a choice are still entered by hand. The action panel shows what they add
  up to.
- Skills rated 0 produce no roll in the system, so nothing happens after the roll dialog.
- Bonds are tracked (see above); movement is not checked. The GM is told when a hunter makes a fourth attack;
  the setting "Strict rules" stops that attack from being applied.
- A transformation changes the numbers its text gives; the attacks and traits of the new shape are the GM's to
  pick. Creatures a summoning names that are in no compendium of the world are announced, not placed.
- The surprise rule of Buch der Regeln 2 is not built in; `/surprise` is the plain +10 for one round.
- `/threat` only counts; when markers are gained or spent is the GM's call.
- Rule summaries in English: the file `data/content-en.json` holds names only. A world can keep its own summaries
  in `worlds/<world id>/hexxen-automation/content-en.json` (`{"<German name>": {"summary": "…", "source": "book,
  page"}}`); the module reads that file when the world loads and shows the summary on item sheets and on top of the
  system's tooltips of powers and items, and on the sheets of creatures above their notes. The file belongs to the
  world and is not part of this repository.
- Links in journals: when a journal page is shown, names of gear, elixirs, weapons, clothing, roles, professions,
  motivations and spells that exist in an item compendium become links – click to open, drag onto a sheet (a hunter
  sheet takes drops in edit mode). Each name once per paragraph; weapon categories such as "Schwert" only in lists
  and tables. Second-edition compendia come first, items in the sidebar are left out, and nothing is written to
  the journal. Where the world has an English summary, it is the link's tooltip. Client setting, on by default.

## Install

In Foundry: *Add-on Modules → Install Module*, manifest URL

```
https://github.com/DennisPrudlik/hexxen-automation/releases/latest/download/module.json
```

Then enable **HeXXen 1733 – Automation** in the world.

The install files are built by the included workflow: every push to `main` creates the release for the version in `module.json` if it does not exist yet. To publish a new version, raise `version` in `module.json` and push.

Settings are under *Configure Settings → HeXXen 1733 – Automation*.

## Development

```
node --test test/rules.test.mjs
```

`scripts/rules.mjs` and `scripts/syntax.mjs` contain the rules and the parser without any Foundry dependency.

## Licence and trademarks

Code: GNU General Public License v3.0 or later (see `LICENSE`), like the system it extends.

HeXXen 1733 is a trademark of Ulisses Medien & Spiel Distribution GmbH. This is an unofficial fan project and is
not affiliated with or endorsed by Ulisses Spiele. The module contains no rule texts; it works with the content of
the system and the modules you own. `data/content-en.json` contains English names for game terms only; delete it
if you want a repository without game terms.
