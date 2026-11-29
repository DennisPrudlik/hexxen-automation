/**
 * Passive bonuses of upgrade effects from the core rules. The system does not apply them; the sheet has fields for
 * them that are filled in by hand. This table lets the action panel tell a player what their powers add up to.
 */
const LEP = ['Resistenz des Jägers', 'Resistenz des Eiferers', 'Resistenz des Giftmischers', 'Resistenz des Soldaten I', 'Resistenz des Soldaten II',
  'Resistenz des Herausforderers', 'Resistenz des Predigers', 'Göttliche Resistenz', 'Resistenz des Schwertmeisters', 'Resistenz des Standhaften',
  'Resistenz des Kämpfers I', 'Resistenz des Kämpfers II', 'Resistenz der Wildnis',
  // Hexenjagd
  'Resistenz des Kräuterkundlers', 'Resistenz des Ritualisten', 'Resistenz des Verfluchers', 'Resistenz des Hexenjägers', 'Resistenz der Streiterin I',
  'Resistenz der Streiterin II', 'Resistenz des Bannbrechers', 'Resistenz des Vigilanten',
  // Teufelsbann
  'Resistenz des Beschwörers', 'Resistenz des Glyphenmeisters', 'Resistenz des Dämons',
  // Jäger des Ewigen Eises
  'Zähigkeit des Frostes', 'Resistenz des Runenmeisters',
  // Regionalia Alpen
  'Robuste Schnelligkeit',
  // Reiseführer der Deutschen Lande
  'Resistenz des Infanteristen'];
const INI = ['Schnelligkeit des Jägers', 'Schnelligkeit des Duellanten I', 'Schnelligkeit des Duellanten II', 'Schnelligkeit des Strategen',
  'Schnelligkeit des Eiferers', 'Schnelligkeit der Auren', 'Schnelligkeit des Musketiers I', 'Schnelligkeit des Musketiers II',
  'Schnelligkeit des Pistoleros I', 'Schnelligkeit des Pistoleros II', 'Göttliche Schnelligkeit', 'Schnelligkeit des Schattenkämpfers I',
  'Schnelligkeit des Schattenkämpfers II', 'Schnelligkeit der Wildnis', 'Schnelligkeit des Grenadiers',
  // Hexenjagd
  'Schnelligkeit des Kräuterkundlers', 'Schnelligkeit des Verfluchers', 'Schnelligkeit des Hexenjägers', 'Schnelligkeit des Ermittlers',
  'Schnelligkeit der Seelsorgerin', 'Schnelligkeit des Vigilanten',
  // Teufelsbann
  'Schnelligkeit des Dämons',
  // Jäger der Britischen Inseln
  'Schnelligkeit der Albenzauberei',
  // Jäger des Ewigen Eises
  'Schnelligkeit des Sturms',
  // Regionalia Alpen
  'Robuste Schnelligkeit',
  // Reiseführer der Deutschen Lande
  'Schnelligkeit des Infanteristen'];
const IDEAS = ['Armbrustkunde I', 'Armbrustkunde II', 'Elixierkunde I', 'Elixierkunde II', 'Kriegskunde I', 'Schmähungen I', 'Schmähungen II',
  'Musketenkunde I', 'Musketenkunde II', 'Pistolenkunde I', 'Pistolenkunde II', 'Bibelkunde I', 'Bibelkunde II', 'Rüstkunde I', 'Rüstkunde II',
  'Geschosskunde I', 'Geschosskunde II', 'Taktikkunde I', 'Taktikkunde II', 'Munitionskunde I', 'Munitionskunde II',
  // Hexenjagd
  'Pflanzenkunde I', 'Pflanzenkunde II', 'Visionskunde I', 'Visionskunde II',
  // Archiv des Wächterbundes II
  'Ingredienzenkunde I', 'Ingredienzenkunde II', 'Flüsterkunde I', 'Flüsterkunde II',
  // Reiseführer der Deutschen Lande
  'Infanteriekunde'];
const COUPS = ['Fechtkunde I', 'Fechtkunde II', 'Giftkunde I', 'Giftkunde II', 'Hammerkunde I', 'Hammerkunde II', 'Wappnungskunde', 'Schwertkunde I',
  'Schwertkunde II', 'Schildkunde I', 'Schildkunde II', 'Stangenkunde I', 'Stangenkunde II', 'Schattenkunde I', 'Schattenkunde II', 'Wildniskunde I',
  'Wildniskunde II', 'Kombinationskunde I', 'Kombinationskunde II', 'Rosskunde I', 'Rosskunde II', 'Reiterkunde I', 'Reiterkunde II',
  // Mare Monstrum
  'Seilkunde I', 'Seilkunde II', 'Seekampfkunde I', 'Seekampfkunde II',
  // Jäger des Ewigen Eises
  'Runenkunde I', 'Runenkunde II',
  // Regionalia Alpen
  'Robuste Intuition',
  // Archiv des Wächterbundes IV
  'Weihekunde I', 'Weihekunde II',
  // Archiv des Wächterbundes V
  'Kochkunde I', 'Kochkunde II', 'Shantykunde I', 'Shantykunde II',
  // Archiv des Wächterbundes VI
  'Waffenmeisterkunde I', 'Waffenmeisterkunde II',
  // Archiv des Wächterbundes III
  'Befestigungskunde I', 'Befestigungskunde II'];
const EITHER = ['Unikatkunde I', 'Unikatkunde II'];
const SKILLS = {
  'Grundwissen der Alchemie': 'Mystisches Wissen', Fingerspitzengefühl: 'Fingerfertigkeit', Hammerschmied: 'Muskelspiel', Seelsorger: 'Redekunst',
  'Gegner einschätzen': 'Recherche', 'Lautlos durch die Nacht': 'Heimlichkeit', 'Geschärfte Sinne': 'Aufmerksamkeit',
  // Hexenjagd
  Kochexperte: 'Praktisches Wissen', 'Sechster Sinn': 'Recherche'
};

/** What the passive upgrade effects among these power names add up to. */
export function passiveBonuses(names) {
  const has = (n) => names.has(n);
  const count = (list) => list.filter(has).length;
  return {
    lep: count(LEP) * 2, ini: count(INI), ideen: count(IDEAS), coups: count(COUPS), either: count(EITHER),
    skills: Object.entries(SKILLS).filter(([power]) => has(power)).map(([, skill]) => skill)
  };
}
