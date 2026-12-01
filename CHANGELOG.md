# Changelog

## 0.62.1
- Powers are recognised by the name their role or profession gives them in the compendium, whatever name the sheet
  stores. A sheet filled in on a page the browser was translating holds names like "Powerful Blow" for "Mächtiger
  Hieb"; none of those powers was automated before. Nothing on the sheet is changed.
- Passive bonuses are counted by those names too; every hunter gets a fresh first look (no field is changed).

## 0.62.0
- Summoned creatures are placed: when an enemy summons, the module finds the creature by its name (world first,
  then the actor compendia), puts the tokens next to the caster and adds them to the fight. A summoning that lists
  several creatures gets one button for each. The tokens are taken off the map when the fight is deleted. Two
  settings, both on.
- Transformations: one button changes shape and back. Numbers the text gives (attributes, initiative, armour) are
  written to the sheet and restored; a creature that comes as two actors ("… (Menschengestalt)" and another
  "(…gestalt)") has its token switched to the other sheet, with lost life points, Hex and influences. Transformed
  and invisible creatures carry an icon on their token.
- Out of reach: a melee attack on a creature that is immune to melee while it stands free (Schweber, Flieger) is
  pointed out on the card; a flyer stands free again when its turn ends.
- Strict rules (setting, off): the fourth attack of a hunter in a round is not applied, and neither is a melee
  attack on a creature that is out of reach.
- Passive bonuses (life points, initiative, Ideas, Coups) of upgrade effects are added to the sheet's bonus fields
  when an effect is learned and taken off when it is lost. What is on a sheet already stays; the GM is told once
  where a sheet holds less than its powers give.
- `/surprise` and `/surprise hunters`: one side acts with +10 initiative for a round. `/threat`: the GM's threat
  level and threat markers as two counters.
- A world's rule summaries as journals, one per book: button under the journal list, or `/summaries`.
- Summaries are found for names with a trailing bracket or a leading "+".

## 0.61.0
- Links in journals: names of gear, elixirs, weapons, clothing, roles, professions, motivations and spells that
  exist in an item compendium become links when a journal page is shown – click to open, drag onto a sheet. Nothing
  is written to the journal; a client setting switches it off.
- A world's English summaries are also shown on the sheets of creatures, above their notes.
- Four faction suggestions for Sweden: the Hats, the Caps, the Church of Sweden, the Aschenritter.

## 0.60.1
- English rule summaries can live with the world: `worlds/<world id>/hexxen-automation/content-en.json` is read
  when the world loads; summaries are shown on item sheets and on top of the system's tooltips.
- Ready-made hunters: skill names are matched more carefully.

## 0.60.0
- Creating a hunter the short way: the rule book's ready-made hunters, read from its journal in the world and
  filled in with one click (level, role, attributes, skills, powers, gear and consumables, money, languages).
- Five more faction suggestions: Imperial Knighthood, Bannreiterei, Frederiksgarde, Rosicrucians, Brethren of the
  Coast.

## 0.59.0
Animal companions and hunter helpers (Fibel modules 16 and 5, with hexxen-fibel).

- The animals of the hunter file work: hunt bonus, buffer LP from a guarding animal, boxes for watch and scouting,
  a show as a downtime action, a fighting animal as a mob friend that comes back every round, fetching, dog post
  and pest control from the action panel, care owed for every animal beyond the first.
- Helpers get one downtime action for every two of the hunters, for crafting or earning for their hunter.
- English names for the animals.

## 0.58.0
Quarters (Fibel module 15, with hexxen-fibel).

- Visiting a quarter from the downtime window (after a handout of three or more actions): old quarter points
  lapse, the stable tends a horse per level.
- Every facility with a use is a row: points into the hunter file, Blessings, guests as mob friends, profits, the
  steward's building fund, supplies for all, a questioned prisoner. "Once a visit" is kept for the group.
- Laboratory and workshop add their level to crafts done there; chart room and hidden hold work for the ship.
- Quarter points are spent from the action panel.
- English names for the facilities and their points.

## 0.57.1
- The Knights Hospitaller are one faction, not two: its duty is either the hospital (points) or a caravan (a +1).
  Entries of the two old suggestions are folded into it, memberships and points included.
- The factions editor knows duties with a choice (points per success, or a +1 instead).

## 0.57.0
Factions (Fibel module 3, with hexxen-fibel).

- The duty action of every faction is carried out in the downtime window: money, goods, faction points, a bonus
  until the next rest phase.
- Faction points are spent from the action panel and lapse with the next rest phase; +1 on Redekunst among one's
  circles and −2 for the disgraced in the roll dialog; the dice of deserters and outlaws; a missed duty owed twice.
- More factions: `/factions` (GM) keeps a list of the world's own, merged into hexxen-fibel's hunter file. Suggested
  as house rules: the Order of the Hospital (Johannei and Maltei) and the Teutonic Order.
- The tabs of hexxen-fibel's hunter file answer clicks again on Foundry 14 (world setting).
- English names for the factions, their duties, points, statuses and paths.

## 0.56.0
Creating a hunter (Buch der Regeln 1).

- A "Creation" window per hunter (sheet menu, `/creation`): the steps of the checklist with their state, the
  points as the sheet counts them, level 0 → 1 with one click, role and motivation through the system's dialogs.
- The first role's starting gear with one click: items, clothing in the cut chosen, counts, 10 CP, extra money;
  the ten consumables of choice are picked in the downtime window's workshop from the hunter's recipes.
- 100 Gulden starting money, the two standard languages, selling unwanted starting gear at half price.
- English names for the clothing of the roles, the laboratory, the toolbox and the twenty motivations.

## 0.55.0
Crafting in downtime (Buch der Regeln 1).

- A "Workshop" in the downtime window: elixirs, missiles, poisons and mighty powder with the powers that make
  them – a downtime action, the test, then what to make and for whom; the items go onto the sheets.
- Panel actions of the other books that need a downtime action by the rules now cost one (about thirty: making CP,
  mead, voodoo medicine, practising, repairing, recruiting …). New world setting to switch that off.
- An action that is refused for want of a downtime action says so before any dice are rolled.

## 0.54.0
EH and MH boxes in the powers and items of the other books.

- About forty powers, remedies and artefacts that only said "cross off a box" now do it: Hexenjagd, Teufelsbann,
  Fibel, Karibik, Ewiges Eis, Britische Inseln, Sorbonnik, Archiv II–V, Aberglaube und Alchemie, Condemnatio,
  Koblenz, Rom, Reiseführer, Terra Italica, Unter Wölfen, Hexenzorn, and the spell Fest der Götter.
- A box as a price is checked before the action is offered; magical healing without a free MH box is refused and
  what was paid comes back; boxes that return are freed.
- Mächtige Heilung adds its +1 per EH box to the roll by itself; Libellentrank notes its Corruption; Flügelschuhe
  free the bonds.

## 0.53.0
Wounds and healing without spells (Buch der Regeln 1).

- First aid from the action panel, for oneself or another hunter, with the EH boxes.
- Help with lasting influences in a fight (Erste Hilfe, Redekunst, Muskelspiel).
- Elixirs cross off an MH box of the drinker and refuse when none is left; three powers that spare the box do so.
- Dropped-out hunters cannot be healed during the fight and come to at −10 LP afterwards.
- `/night`: a night's rest with LP by the place slept in, all boxes back, a new day.

## 0.52.0
Named ports and goods for the trade by ship – a house rule on top of Mare Monstrum, in the manner of WFRP4e.

- A gazetteer of 92 ports of 1733, sea and river, each with its size, what it sells cheaply and what it pays well
  for; 21 goods. Unnamed ports and "mixed goods" still trade by the book.
- The direct distance between two named ports in stages: for `/sail <port>`, `/passage <port>`, the window's
  "Journey to" (landfall makes port there) and as the bonus when buyers for a lot are sought.
- The hold shows what each lot is and where it comes from; the GM can name a stowed lot.

## 0.51.0
Ports, passages and trade by ship (Mare Monstrum; converted to the second edition).

- The GM names the port the group lies in (window "Ship"); its size modifies asking around.
- Downtime "In port": find a passage (passage points for `/passage`, spent by themselves on detour and fare), find
  cargo, find buyers.
- A hold of the ship's size in ship loads of 1000 Gulden; buying, selling and one haggling test per lot in the
  ship's window, with payment and reward cards for the group.
- `/sail` carries the cargo: the stages count as a bonus when buyers are sought.

## 0.50.0
The ship, sea travel and sea battles (Mare Monstrum, Mare Monstrum Obscura; converted to the second edition).

- A window "Ship" (sheet menu, `/ship`): the group's ship with size, agility, speed, hits and navigator.
- `/sail N`: a journey on the own ship with weather and a navigator's test per stage, downtime actions for the
  stages that succeed, upkeep of hunters and ship.
- `/passage N [crew] [direct]`: travelling as passengers, with fare, detour and downtime actions.
- Sea battles in the window: distance, high sea or coast, environment; six manoeuvres for both ships, six jobs
  aboard for the hunters, changing conditions at the end of a round, hits, disabled and sunk ships.
- Boarding leads into an ordinary fight: the crew joins as mob friends in waves, hidden hunters start at +10 Ini.
- Repairs at sea as downtime actions, the dry dock with its price.
- An action that posts its own result card no longer adds an empty action card.

## 0.49.1
- Fix: with 0.49.0 the browser froze as soon as the powers of a hunter without a horse on the sheet were looked up (a
  roll dialog, the action panel, the start of a fight). The look-up of "can this hunter ride" asked for the hunter's
  powers from inside that very question. It now reads the list it is given, and nested questions are cut short.

## 0.49.0
Mounted combat (Buch der Regeln 2).

- Mounting and dismounting from the action panel for hunters with a horse on the sheet; riders are not bound, shoot at
  −3 and dodge with Akrobatik from the defence card.
- Halting the horse at Ini 0, riding on, jumping off.
- The war horse's trample, by itself after its rider's melee attack or from the panel.
- Horses with LP and armour; hits moved from rider to horse; falls with an Akrobatik test.
- `/panic N`: discipline tests, bolting horses.
- Tending a hurt horse; Niederreiten of the Fibel uses the horse's discipline and LP.

## 0.48.0
Baggage: what a hunter can carry.

- A baggage window per hunter (sheet menu, `/pack`): 15 consumables at hand, the rest stowed on animals or in vehicles
  and out of reach in a fight; elixir, poison and missile actions respect it.
- Wealth against what the body, animals, vehicles and chests can take; money cards say when a claim is more than fits.
- `/travel` reads horses and pack animals from the sheets.

## 0.47.0
War scars, corruption and madness, written into the hexxen-fibel hunter file.

- War scar card after a fight for every hunter who dropped below −10 LP (kind suggested, d6, career limit).
- Corruption card whenever corruption on the sheet rises: the kind, the negligible and priority kinds, the limit.
- `/madness`, `/scar`, `/corruption` for the GM; five lasting penalty levels ask about madness by themselves; every
  level of madness brings a disorder.
- Recovery in the downtime window: treatments, the surgeon, a companion's care, pilgrimage, donations, change of
  nature; odd behaviour fades; facing a phobia in a fight.
- hexxen-fibel's optional rules: roll modifiers, dice at the start and after a fight, limits on downtime, the bipolar
  mood of the day.
- Panel actions with a test modifier set it before the roll dialog opens (it could be missing at first).

## 0.46.0
Downtime actions and travel, in the manner of WFRP4e's endeavours and /travel.

- `/downtime [day|dayoff|rest|long|N]` (GM): hands out downtime actions; rest and long phases bring the upkeep card
  (double for a long phase) and heal everyone fully; unused actions of the last handout are lost.
- `/travel <N|die|avg> [pack|riding]` (GM): one action per stage, upkeep every 3/4/5 stages, healed on arrival.
- A downtime window per hunter (card button, sheet menu, `/downtime` for players): earning money, mass questioning,
  recovery, a day of recovery, market day, big purchase, work with a power, scraping by, anything else; with
  hexxen-fibel also scouting (terrain points), indulging a vice (buffer LP in the next fight), hunting, tending
  horses, practice, caring for weapons, and the duties of the factions in the hunter file.
- MH boxes: Wunden heilen and Blut reinigen cross one off and are refused (costs back) when none is free; Kraft aus
  Zauberei gives one back.
- Spells tab: a button adds the spells written in the hexxen-fibel hunter file.
- A market day covers every sale in town (shown in the market's sell tab and on the sale).

## 0.45.0
Money, loot, upkeep and the market, in the manner of WFRP4e.

- Chat commands `/credit`, `/pay`, `/give`, `/upkeep`, `/loot`, `/market` and `/hxa` (the list).
- Reward, payment, upkeep and loot cards with a button per hunter (players press their own; the GM can do all).
- A loot card after every fight, from the loot written in the beaten enemies' notes (new setting).
- A market window for each hunter: buying and selling everything that has a price, haggling with Redekunst
  (5 % per success, 50 % at most, against the merchant's cunning).
- Upkeep comes from the system (and what other modules add to it); the "cannot pay" rule is shown on the card.

## 0.44.0
Spells as items, in the manner of the WFRP4e system.

- New item type **Spell** (`hexxen-automation.spell`) with its own sheet: teachings, casting time, AP,
  Quintessence, test, modifier, corruption, source, description, and the link to the automation.
- A **Spells** tab on the hunter sheet of casters: the known spells with casting time, cost and test, cast and
  free-cast buttons, the description to unfold, Quintessence, free casts left and the night's rest.
- A spell card in chat for every cast.
- Spells without automation are cast generically from their own fields; the item's values replace the defaults of
  automated spells.
- `hexxenAutomation.spells.createCompendium()` (or the button in an empty Spells tab) builds a world compendium
  with the 30 spells of the Fibel.
- The world has to be restarted once after the update so the new item type is known.

## 0.43.0
Spells of the Mystische Tradition (Fibel).

- New pack `zauber.mjs`: the 30 spells of the Fibel. A hunter knows a spell through an item named
  `Zauber: <name>` (an equipment item; not a state item).
- Casting from the action panel: AP, Quintessence, the test on Mystisches Wissen and the outcome on the targeted
  tokens. Free casts of the day for Grundlegendes and Fortgeschrittenes Zauberwissen; the day is kept on the
  hunter until "a night's rest".
- Kraft aus Zauberei, Mystischer Experte and Mystische Untersuchung.
- Lasting spell effects: Aura der Spirituellen Führung, Todesstarre, Vertreibung der Untoten (reaction on the result
  card), Zahlenreihe, pact points, lucky dice, Göttermahl, Naturverbindung, Ritual der Hast, Schutz vor Bösem,
  Rettung vor dem sicheren Tod.

## 0.42.0
Rerolls.

- Ambition rerolls are buttons on the result card, for the attacker's roll and for a defensive reaction; the card is
  worked out again with the new dice.
- Waffenambition, Dämonenbann and Verstecke auskundschaften (four dice), Vielseitiger Zorn (Rage, three dice).
- The last plain skill test can be rerolled from the action panel.
- Verwirren makes a leader roll its attack or power again.
- A context now carries what the HeXXen dice showed (`ctx.faces`, `ctx.pool`); a re-resolution can change the
  defence (`defenseDelta`).

## 0.41.0
More powers read the bonds.

- No box any more for "you stand free": Jagdelixier and Dianas Segen apply while the hunter is not bound; Speerwurf
  and Auf der Pirsch are offered only then; Feuerregen leaves bound mobs alone.
- Deckungsschutz and Sturmangriff act by themselves for a creature that stands free; Bandenexplosion damages the
  hunters bound to the mob.
- Frontschwein, An deine Seite rufen and Goldene Zunge work on the bonds; a hunter in cover (Deckung) takes no
  second enemy until Ini 0; Verhöhnen and Winken give the Idea back when the enemy is bound.
- A note when a bound enemy shoots.

## 0.40.0
Bonds.

- The module tracks who is bound to whom: melee attacks bind, the fallen are freed, the combat tracker and the
  action panel show it, and the panel corrects it by hand.
- Relieving a companion is a button on the result card of the hunter who steps in.
- Reminders when a bound hunter shoots a weapon that needs a free shooter or a free target.
- Wegstoßen, Abtauchen, Deckung, Leibgarde, Verhöhnen and Winken of the core rules; Nebelbombe, Chaotisches
  Verhalten, Versetzung, Jägerwurf and Feindmagnet now change bonds themselves.
- Schlachterfahrung and Festnahme work from the bonds instead of a box and a button.

## 0.39.0
Terra Italica.

- The professions Goliardi, Venturiero, Mercorellista and Tarantist, and the variants Korsarenjäger, Hexenstreiter
  and Äthermatrose.
- New riders (Wiederholung, Bandenopfer, Bandenverräter, Anpassung) and traits (Uneins, Einflussheilung,
  Hex-Schutz, further wordings of Hex-Reaktion).
- Environment effects Kakophonie, Überraschung and Spinnenweben, and the two allies of the adventure.
- A new trigger `ini0Start` runs before anything is counted at Ini 0.
- English names for the book's powers, items and effects (names only).

## 0.38.0
Reiseführer der Deutschen Lande.

- The powers and gear of the guide's professions and profession variants (22 in all), from the Grenzjäger
  Markovias to the Ränkeschmied.
- The Konverse follows the revised second-edition profession; its first-edition handlers of Archiv IV are gone.
- A free pick of resources can be limited to a number above the base (Jagdtrieb).
- Poisons can ride on a bullet (Schmutzige Kugeln); other packs can react to Blessings being spent.
- English names for the book's powers, items and effects (names only).

## 0.37.0
Das Geheimnis der Inseln, Geisterhafter Rhein, Havelland.

- Enemy powers Dämonologie, Zauberverwertung and Klingenwirbel; Hex-Reaktion for spent construction points;
  the rider Zorneswallung.
- Environment effects Carlotta, Enge Gasse, Im Boot, Beklemmende Umgebung, Parley!.
- The profession Landvermesser with its three general powers.
- Attacks that cannot be defended against skip the defence prompt.
- English names for these products (names only).

## 0.36.0
Unter Wölfen.

- The profession Infiltrator with its hiding place, and the general powers Spuren verwischen and Einbruch.
- Gear and artefacts of Grauwarthe, hell artefacts with their effect and curse.
- Moonlight as a state of the fight and the powers that live by it; further enemy traits of the province.
- Environment effects: Mordmoos, Kerze der Sehnsüchte, Mondherz, Quecksilber.
- Extra damage "by an elixir die" rolls an elixir die (it rolled a blood die).
- English names for the book's powers, items and effects (names only).

## 0.35.0
Finstere Herzen.

- The new enemy powers and conditions of the three adventures, and Dornendickicht of the first-edition core rules.
- The environment effects of all three adventures; narrative ones as reminders.
- Two exploration effects of Schaurige Stätten that were missing: Szenen der Vergangenheit, Fliegende Gegenstände.
- The condition of a comparative power ("1 Malusstufe (Schläfrigkeit) …") now runs that condition's own rules.
- English names for the adventures' powers and effects (names only).

## 0.34.0
Condemnatio and Schaurige Stätten.

- The cult objects and tools of Condemnatio as items: roll adjustments, boxes in the roll dialog, buttons on the
  result card and actions in the panel; the relics hand out their Corruption themselves.
- Enemy powers: Goldruf, Aushärten, Zwischen den Sphären, Lockruf, Blutpfütze, Glyphe des Unheils.
- Environment effects of the four Condemnatio adventures and of the places in Schaurige Stätten.
- English names for both products (names only).

## 0.33.0
Archiv des Wächterbundes II and III.

- The professions Henker and Sappeur, the Henker's objects, skin glyphs.
- Enemy traits and conditions of both volumes; environment effects of their adventures.
- First-edition attack riders are read with their number and condition (they counted one level per success).
- An armour breaker written with a minus sign ignores armour (it ignored none).
- Hex growth per hunter who carries a named mark.
- Creatures that cannot be destroyed also survive damage that is not an attack.
- English names for both volumes (names only).

## 0.32.0
Archiv des Wächterbundes VI.

- The professions Waffenmeister and Teufelsgeiger.
- Musical instruments, Laute der Herrlichkeit, the hexed orchestra instrument, the Teufelstriller-Sonate and
  the book on the fire devils as items.
- The optional sway of a werecat as a GM card.
- Environment effects of the volume's adventures.
- A frenzy trait with one text for several thresholds is read correctly.
- English names for the volume (names only).

## 0.31.0
Archiv des Wächterbundes V.

- The professions Bukanier, Smutje and Shantyman; Briefwissen and Sicherer Stand of the post variants.
- Seelenextraktion, Irrlichtmantel, Ablenkung, Gliedervermehrung, Brut erwecken.
- Environment effects of the volume's adventures.
- English names for the volume (names only).

## 0.30.0
Archiv des Wächterbundes IV.

- The professions Konverser and Konsekrator.
- Twelve consecrated objects and sixteen artefacts as items.
- Seelenraub, Blutbesudelt, Der große Jäger, Alle sind einer, Ansteckendes Chaos.
- English names for the volume (names only).

## 0.29.0
Zornige Gipfel – Regionalia Alpen.

- The Bergschütze with all effects of Robuster Schütze, Stangen-Klingen-Kombination and Bestechung.
- Kurzgewehr, Grubenlampe, Tarnkappe.
- Chamäleon, Fluch der Blitze, Hagel, Totem des Zorns.
- Environment effects Albenmagie, Nest, Gestank, Gewitter, Höhlensystem and those of the three adventures.
- Buffer life points can now work below 0 for a hunter under Letztes Aufbäumen.
- English names for the book (names only).

## 0.28.0
Königreich der Sonne – Regionalia Neapel und Süditalien.

- The Dianiden: Kräuter der Wälder (Jagdelixier, Dianas Tropfen, Mondtrank), Blick für Kräuter, Gunst der Diana,
  Dianas Segen, Kontemplation der Jagd.
- The curse of the bronze tablets with its morning test.
- Kampfübersicht, Macht aus Schmerzen, Albengesänge, Ausrüstungsexplosion, Fluch der falschen Hoffnung, Melodie
  der Schamanin, Stimme der Unterwelt, Totem der Lähmung.
- Environment effects of the adventure, from Verzauberter Auenwald to Exorzismus.
- Fix: an attack that a reaction made fail stays failed. Before, bonus successes of the attacker (Macht aus
  Schmerz, Arenakampf and the like) were added again and could bring the hit back.
- English names for the book (names only).

## 0.27.0
Im Herzen der Ewigen Stadt – Regionalia Rom.

- The Kantor des Ewigen Gebets: Das Ewige Gebet, Schmetternder Gesang and Überwinde die Grausamkeit; Worte des
  Herrn can now be aimed at a leader by a hunter who has the song.
- Fluchtafel as an item and Dämonische Speise.
- Erwischt, the rider Lepröser Verfall, Arkanes Inferno.
- Environment effects Arenakampf, Verbündeter Wolfspriester, Achilleas Blut and Gestaffelter Kampf.
- English names for the book (names only).

## 0.26.0
Serenissima Sinistra – Regionalia Venedig.

- The Paduanischer Tüftler (Kunstfertiges Handwerk, Seelenglas, the Paduanik one-offs, Seelenglaskolben,
  Seelenglasprisma).
- Lantern, loupe, mirrors and instruments of the city.
- Verlangsamung, Spiegelwelt, and the environment effects of the adventure.
- Any effect with `lent: true` and a `text` reads as a vulnerability of the creature.
- English names for the book (names only).

## 0.25.0
Kaisergambit – Regionalia Wien.

- The Höfling (Ehrenduell, Unterschwellige Motivation, Titel und Wissen).
- Fluch des Goldes, Kraftlose Gliedmaßen, Parasit, Zwingtanz.
- The environment effects of the book's adventures (Teufelsmusik, Belebte Säcke, Gehstock des Tanzmeisters and
  two reminders).
- English names for the book (names only).

## 0.24.0
Ordensmacht & Römerfluch – Regionalia Koblenz.

- The Altertumsforscher with his curse tablets (Mystik der Tafeln, Geister anrufen, Universaltalent) and the
  Füsilier (In die Irre führen).
- Karnevalsmaske, Trank des starken Geistes, Emser Heilwasser.
- Enemy traits and powers of the book, and the environment effects of its adventures.
- A vulnerability lent until Ini 0 (effect `§Fluch der Anfälligkeit`) reads as a trait of the creature.
- English names for the book (names only).

## 0.23.0
Dinge aus dem Sumpf – Regionalia Unthote Marschen, converted to the second edition.

- Utrechter Schildknaape and Klever Totengräber (Blockade, Hordendezimierung), the Berger, the Tovénaar with his
  fogs.
- The enemy traits and powers of the marsh bestiary, and the environment effects of the region and of the
  adventure "Bilder der Marschen".
- English names for the book (names only).

## 0.22.0
Mob friends, and Die Bannreiterei.

- Mob friends by the core rule: groups on the hunter, sent the risky or the safe way from the action panel, dice
  for the hurt ones at the end of the fight. Treuer Hund, Missioniertes Gefolge, Aufwiegeln, Einfaches Gefolge,
  Räuberbande and Schlachtgetümmel; an item "Bandenfreunde" for friends the story brings.
- Powers of earlier books that grant mob friends now add them to that count; the safe use of Albentiere follows
  the rule.
- Die Bannreiterei: the Hundeführer with his pack, Bannketten and Jagdeifer.
- Packs can give a hunter powers that are not on the sheet (`registerVirtualPowers`).
- English names for the article and the mob-friend powers (names only).

## 0.21.0
Von den Wundern der Welt 1 and 2, converted to the second edition.

- The professions Forschungsreisender, Handelsreisender and Rōnin.
- The weather powers of the Japan chapter (Donnerwolke beschwören, Toxischer Regen, Feuerlohen), Geistertrommel,
  and the traits Glitschige Haut, Meister der Magie and Meisterschaft.
- A power that prevents a defeat can say how much life the creature keeps.
- English names for both books (names only).

## 0.20.0
Aberglaube und Alchemie.

- The professions Walfänger, Schankwirt and Rosenkreuzer.
- The optional weapon specialisations (items named "Waffenspezialisierung <Fertigkeit> (<Effekt>)") and eight
  special weapons.
- Maitau, Totenhand and Krötenstein; the motivations Abergläubisch and the alchemical schools.
- Enemy traits and powers of the book's two adventures, and their environment effects.
- An effect can keep a creature from shedding an influence at one Ini 0; alchemical dice can be changed by powers
  (improved poisons, the blessing die).
- English names for the book (names only).

## 0.19.0
Geheimnisse des Ewigen Eises, and the environment effects of the core rules.

- The environment effects of the core rules (Buch der Regeln 2, appendix C): creatures of the bestiary that name
  one now bring up their GM card, and the card switches each effect on and off.
- The book's own environment effects Eisfläche, Erdbeben, Eiswüste, Lawine and Schneesturm, and Umgebung
  verändern.
- The enemy powers, traits and riders of the book's appendix.
- Tests started from the action panel carry their bonus or penalty into the roll dialog.
- A curse can lock a resource (Fluch des Versagens) or keep it from being gained (Störung des Äthers).
- Parser: two effects joined by "und" in a comparative power, the spelling "Ap0-Vorteil", and linked names in a
  creature's notes.
- English names for the book and the environment effects (names only).

## 0.18.0
Jäger des Ewigen Eises.

- The role Albenblütiger and the professions Runenmeister, Berserker, Skalde, Einherjar, Schildmaid, Völva and
  Eisforscher, plus the Frederiksgardist.
- Eleven kinds of runes as items, Met, Eispickel, Fellharnisch and the Schärpe der Frederiksgarde.
- Geisterbann of the Völva next to the power of the same name from the British Isles.
- Wegfinder ignores the penalty of Stürmische See.
- English names for the book (names only).

## 0.17.0
Geheimnisse der Karibik (a first-edition GM book, converted to the second edition).

- The appendix of the book: ten traits, two riders, eleven GM cards, two touch attacks, nine comparative powers
  with what goes beyond the parser, and the conditions Herzfeuer, Geistersturm, Verwünschung and Atemnot.
- Six environment effects of the cursed places and of fights on board.
- The artefacts Wahrer Jolly Roger, Kairouane-Machete and Ahnen-Hamáka.
- Comparative powers accept first-edition skill names and "A oder B": the hunter rolls the second-edition skill,
  the better one where there is a choice.
- Fixed: a condition in brackets could decide the effect type of a comparative power ("1 Malusstufe
  (Geistersturm)" was read as mind damage).
- English names for the book (names only).

## 0.16.0
Jäger der Karibik (a first-edition book, converted to the second edition).

- The role Voodoo-Mystiker: possession by one of fifteen Loa with their bonuses and their ways of bringing
  Quintessence, twenty voodoo spells, the general use of Quintessence.
- The professions Kopfjäger, Gouverneur, Hexendoktor, Voodoo-Priester, Karibischer Pirat and Libertador, and the
  Inquisitor der Neuen Welt.
- Voodoo medicine, Omiero-Kräutersäckchen, Sparks-Rum and the optional Mastzier as items.
- An enemy under Kugelfischgift cannot shed inner damage at Ini 0; under Herzfeuer it takes two symbols per level.
- For script authors: the triggers `rolled` (every roll of a hunter, with its context) and `consumed` (a carried
  item was used up through `api.consume`), and `api.gear.takesPoison(actor, ctx)`.
- English names for the book (names only).

## 0.15.0
Geheimnisse der Britischen Inseln.

- The appendix of the GM book: eleven enemy powers, five traits, four riders, and the environment effects Inferno,
  Tunnelkampf and Zusammenschluss.
- The Tyrant Slayer.
- For script authors: riders the engine does not know run handlers registered as `+Name`, `mods.damageType` when
  a result is worked out again, the trigger `ini0Damage` now also runs for enemies, and
  `api.gear.environment(name, {value, note, start})` adds an environment effect to the GM card.
- English names for the book (names only).

## 0.14.0
Jäger der Britischen Inseln.

- The role Feenzauberer (nature markers, Albenzauberei, Albentiere) and the professions Druide, Hexenkommissar,
  Artusritter, Albanitschürfer, Highwayman, Geisterspürer and Feenkrieger: about 70 powers, effects and Unikate.
- Powers from other books that collect CP (here Alchemie des Feenbluts and Albanitwaffen) get the "make CP" action.
- For script authors: the effect `§Anfällig` with a `text` makes a creature vulnerable for one attack, and every
  attack context carries `ctx.extra.id`, which stays the same when a result is worked out again.
- English names for the book (names only).

## 0.13.0
Geheimnisse der Sorbonnik.

- Charges of constructs with everything that feeds on them: Start-Ladung, Aufladung, Überladung, Ladungszauberei,
  Selbstreparatur, Ladungsbogen, Ladungsmacht, Ladungsexplosion.
- Schmerzimmunität, Flächentreffer, Massenaura, Verankern, Vorteilhafte Position, Ziel markieren, Sabotierbar.
- The environment effects Seelenlichtfänger, Seelenfallenbetrieb and Sorbonnik-Werkstatt with their group tests.
- Faust-Laudanum and Muscarit.
- For script authors: a trigger `hexPaid` for the creature that paid Hex through a button (`args.amount`), and
  button handlers of GM cards get the card as `message`.
- English names for the book's traits and powers (names only).

## 0.12.0
Handbuch der Sorbonnik.

- Construction points: until now the module only spent them. Now they are made with a Handwerken roll from the
  action panel, up to a maximum of 15 (20 with Effizientes Arbeiten), with stores for what does not fit.
- The professions Sorbonniker, Gliedmaßenkünstler, Äthermystiker, Apparitor, Seelenritter, Abgrundmechaniker and
  Äthermeister: their powers, implants, prostheses, ether devices and Unikate.
- Machinae that act in a fight, the Seelenschnaps, and the Konstrukteur's Schredderwaffen and Praktische Helfer.
- Notes of powers that act when a fight ends are now shown on a card.
- For script authors: a trigger `enemyFallen` for every hunter when an enemy goes down, `api.hexxenDie()`,
  `api.hexxenPool(n)`, and the mod `painToNormal` when a result is worked out again.
- English names for the book (names only).

## 0.11.0
Mare Monstrum Obscura and the Heroen.

- The enemy traits and powers of the Obscura appendix that were not covered yet (about 15), converted to the second
  edition.
- The hero powers of the Heroen from Mare Monstrum.
- English names for both (names only).

## 0.10.2
- Mare Monstrum, second-edition conversion finished: Netzangriff costs the AP of the sheet's Wurfwaffen skill
  instead of a fixed 2, Fischfang also accepts a Seefahrt roll.

## 0.10.1
- Mare Monstrum follows the publisher's conversion rules for the second edition: Steuermann rolls Seefahrt (it asked
  for Schiffsnavigation), Seilschutz rolls Recherche (it asked for Aufmerksamkeit).

## 0.10.0
Mare Monstrum.

- The role Seefahrer and the professions Schatzjäger, Assassine, Seeräuber and Johanneus-Bruder (about 40 powers
  and effects).
- English names for the Mare Monstrum content (names only).

## 0.9.0
Teufelsbann.

- The roles Verbanner and Anrufer, the professions Sphärenprotektor, Geläuterter, Gezeichnete, Freie Mägde Gottes,
  Exorzist der Karmesinkammer, Höllenkoch and Freier Dämonenjäger, and the master profession Höllenprominenz (about
  110 powers, effects and mutations).
- Effects on the whole group can offer actions: every hunter's action panel shows them (used by Der Stählerne
  Kampf).
- An enemy can lose its traits for a while (Austreibung): they are skipped when its numbers are read and when its
  powers are looked up.
- English names for the Teufelsbann content (names only).

## 0.8.0
Teufelspakt.

- The demon traits and action powers of the book's appendix (about 10 powers).
- Fixed: when a button on a result card worked the result out again, effects on the attacker were applied a second
  time (the pain damage of Gegenschlag or In die Klinge laufen lassen, the levels from Feuerpanzer, Blendender Kürass
  and Klingenschild, the Ambition of Gardehandwerk, the Idea of Trickschuss). Handlers now get `first(key)`, which
  is true once per attack.
- English names for the Teufelspakt content (names only).

## 0.7.0
Hexenzorn.

- The new enemy traits and action powers of the book, Tanzplatzresistenz, and the witches' magic items that hunters
  can use (about 35 powers and items).
- An enemy's power is found by its name during a resolution even when the creature's notes do not list it (a power
  the GM typed into chat, for example).
- Fixed: the last lasting effect on an unlinked token (a mob, most leaders) was not removed, neither by a power nor
  at the end of the fight. The Raserei threshold list is cleared the same way now, as a precaution.
- Fixed: Wurzelranken subtracted the leader's armour instead of its leader level.
- Resource maximums follow the sheet's own adjustment fields, so a lowered maximum of Blessings is respected.
- "Blut-Beschwörung" is recognised with the hyphen as well.
- English names for the Hexenzorn content (names only).

## 0.6.0
Hexenjagd.

- The roles Hexenmystiker and Hexenfeind, the ten professions for witch hunters, the herbal remedies, a few items
  and the witch powers of white witches (about 100 powers and items).
- New trigger `hexSpent`: powers of the hunters can answer whenever an enemy pays Hex.
- A hunter's power can win a comparative test outright (`ctx.extra.winOpposed`).
- Lasting effects can outlast a fight (`keep`), for downtime effects such as Erleuchtung.
- Damage bonuses and armour changes from several buttons on one result card add up. Before, the later one replaced
  the earlier one (a poison bonus after an apparatus bonus, for example).
- `api.gear` lets other packs and world scripts add elixirs, poisons and projectiles with the core helpers.
- English names for the Hexenjagd content (names only).

## 0.5.0
Gear of the core rules and the Fibel des Jägerhandwerks.

- Elixirs, weapon poisons, projectiles, Mechanikum apparatus and Unikate (about 60 items): used from the action
  panel, the roll dialog or the result card, with the item's quantity counted down.
- Fibel: Mystiker, Reiter, the eight master professions, beast ammunition and combination weapons (about 70 powers
  and items). Riders switch between mounted and on foot in the action panel; battle tactics of the Garde-Offizier
  apply to every hunter in the fight.
- New trigger `enemyDefeated` for the powers of whoever brought an enemy down; lasting effects can put a value back
  when they end; `api.countItem` and `api.consume` for consumables.
- English names for the gear and the Fibel content (names only).

## 0.4.0
Second batch of hunter powers from the core rules, about 55 more.

- Action panel on hunter sheets (lightning bolt in the header): actions and free actions of the hunter's powers with
  their cost, including actions with a roll. Players use it themselves; the GM's client applies the effect.
- Lasting effects until the end of the fight: Heilige Auren, Markierung, Fecht-Etikette, Gotteskraft,
  Panzerschmetterer, Guerillakampf. They are cleared when the fight is deleted and numbers they changed are put back.
- Result cards offer buttons to the attacking hunter and to hunters standing by (Lücke in der Panzerung, Märtyrer,
  Passgenauer Treffer, …).
- Mob-clearing powers (Aufbegehren, Feuerregen, Gift versprühen, Tod der Ungerechten, Schneller Tod, Überlegene
  Fechtkunst, Tödliche Substanzen) work on the targeted mobs and respect Bandenwiderstand and Schildwache.
- Undo and re-resolution work by difference: what happened to the target in between is kept.
- The panel adds up the passive bonuses of upgrade effects for checking against the sheet.
- Fixed: `api.addInfluence` failed on enemies.

## 0.3.0
Enemy traits and action powers of the core rules (Buch der Regeln 2).

- About 25 traits are wired up: applied on their own where the module knows enough (Gegenschlag, Explosiv, Raserei
  thresholds, Schildwache, Teufelsterror, …), as a GM button on the result card where the enemy pays Hex or the
  condition depends on bonds (Schicksalserfolg, Zauberverbrennung, Tarnung der Geister, Zusammenrotten, …), or as a
  reminder at the right moment.
- Action powers without a roll (Blutmagie, Giftwolke, Schutzfeld, Beschwörung, …) get a GM card with buttons that
  take the Hex and apply the effect; every other power that names a Hex cost gets a pay button.
- Comparative powers: AP loss, damage dice, damage per resource point, resource loss per life point, and the rest
  of the text as a reminder.
- Result cards can carry buttons for the attacking side; a result can be taken back and worked out again with
  changed numbers (`api.reresolve`).
- Links clicked in a creature's sheet now act for that creature. The system posted them for the selected token or
  the GM's own character.
- New triggers `beforeDefeat` and `defeated`; hunter powers that take a mob out without damage respect
  Bandenwiderstand and Schildwache (`api.defeatMob`).
- Trait lines written with `<b>` and old `@Compendium` links (first-edition packs) are read.

## 0.2.0
Power framework and a first batch of hunter powers from the core rules.

- Roll dialog: powers add automatic bonus dice and offer options to tick before rolling ("sacrifice 1 Coup before
  the attack"); the cost is paid when the roll is made.
- Esprit powers: esprit stars count as successes where the power says so, "5 or more successes" extras are applied.
- Reactions: buttons on the result card for the hunter who was hit (Göttliche Intervention, Schmerzen ignorieren, …).
- Start-of-fight, round-start and Ini 0 powers (buffer LP, Blessings, Panzermeister, Glorreicher Sieg, …).
- About 50 powers and upgrade effects are wired up; see `scripts/powers/core.mjs`.
- `api.once`, `api.gainResource`, `api.hasPower` for scripts.

## 0.1.1
After the first live test (system 3.0.6, Foundry 14, GM and player seat).

- Comparative powers with several effects ("1 Malusstufe + 1 Lähmungsstufe pro Differenzerfolg") apply all of them.
- Riders and powers that name two conditions are split correctly.
- Hex growth "for every hunter with …" counts those hunters; other conditional Hex growth is shown to the GM as a reminder instead of being applied.
- Result cards only mention a condition when the optional condition rule is switched on.
- English display: window titles such as "Rolle: Alchemist", the roll button, focus and attribute labels in dialogs.

## 0.1.0
First version. Written against system 3.0.3 on Foundry 14 and checked with unit tests for the rules and the
notation parser; not yet played in a live world.

- Attacks: targets, dodge and parry reactions, armour, buffer LP, pain and mind damage, undo.
- Riders: persistent influences, resource theft, blood healing, arcane surge, armour piercing, AP 0 advantage,
  Hex charge, mob support, exploit weakness, additional damage dice.
- Comparative powers ("12 gegen Geistesstärke, …") with a roll request for the targets.
- NPC notation parser for attacks, powers and traits in the notes of compendium enemies.
- Ini 0: persistent damage, enemy reductions, Hex growth, regeneration, reduction-roll buttons for hunters.
- Scripted powers: code registry and a GM script editor.
- English display layer for the interface and the names of core content.
