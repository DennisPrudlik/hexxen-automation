/**
 * Named ports and goods for the trade by ship (a house rule on top of Mare Monstrum, in the manner of WFRP4e's trading).
 *
 * The book knows only "ship loads" of 1000 Gulden and five sizes of port. This file adds what the books leave to the
 * table: a gazetteer of ports of 1733 (those the HeXXen books travel to, and the river towns of the German lands),
 * what each of them sells cheaply and pays well for, and a rough count of stages between any two of them that follows
 * the book's examples (Thessaloniki–Athens 1, Athens–Constantinople 2, Venice–Alexandria 3, Gibraltar–Cyprus 4, across
 * the ocean 5; rivers 1–3, one more upriver).
 *
 * Pure data and arithmetic: no Foundry globals at import time.
 */

/** Goods: key → [English, German]. `mixed` is the book's nameless ship load. */
export const GOODS = {
  mixed: ['Mixed goods', 'Gemischte Waren'],
  grain: ['Grain & flour', 'Getreide & Mehl'],
  wine: ['Wine & brandy', 'Wein & Branntwein'],
  oil: ['Olive oil', 'Olivenöl'],
  salt: ['Salt', 'Salz'],
  fish: ['Salted fish', 'Salzfisch'],
  cloth: ['Woollens & linen', 'Tuch & Leinen'],
  silk: ['Silk', 'Seide'],
  cotton: ['Cotton', 'Baumwolle'],
  spices: ['Spices', 'Gewürze'],
  glass: ['Glass & porcelain', 'Glas & Porzellan'],
  arms: ['Ironware & arms', 'Eisenwaren & Waffen'],
  metal: ['Tin, copper & iron', 'Zinn, Kupfer & Eisen'],
  timber: ['Timber, tar & cordage', 'Holz, Teer & Tauwerk'],
  sugar: ['Sugar & rum', 'Zucker & Rum'],
  tobacco: ['Tobacco', 'Tabak'],
  coffee: ['Coffee & cocoa', 'Kaffee & Kakao'],
  furs: ['Furs & hides', 'Pelze & Häute'],
  amber: ['Amber', 'Bernstein'],
  carpets: ['Carpets', 'Teppiche'],
  mastic: ['Mastic & resins', 'Mastix & Harze'],
  dye: ['Dyes (indigo, cochineal)', 'Farbstoffe (Indigo, Cochenille)']
};

/** Sea zones: key → [English, German]. */
export const ZONES = {
  adria: ['Adriatic', 'Adria'],
  central: ['Central Mediterranean', 'Mittleres Mittelmeer'],
  westmed: ['Western Mediterranean', 'Westliches Mittelmeer'],
  aegean: ['Aegean', 'Ägäis'],
  bosporus: ['Bosporus', 'Bosporus'],
  blacksea: ['Black Sea', 'Schwarzes Meer'],
  levant: ['Levant', 'Levante'],
  iberia: ['Iberian coast', 'Iberische Küste'],
  biscay: ['Bay of Biscay', 'Biskaya'],
  northsea: ['North Sea', 'Nordsee'],
  irish: ['Irish Sea and the west coasts', 'Irische See und Westküsten'],
  baltic: ['Baltic', 'Ostsee'],
  north: ['Northern seas', 'Nordmeer'],
  caribbean: ['Caribbean', 'Karibik'],
  america: ['North America', 'Nordamerika']
};
/** Rivers: key → names, the sea zone at the mouth and the mouth's place on the river (places count downstream). */
export const RIVERS = {
  rhein: {name: ['Rhine and Main', 'Rhein und Main'], zone: 'northsea', pos: 11},
  donau: {name: ['Danube', 'Donau'], zone: 'blacksea', pos: 12},
  elbe: {name: ['Elbe and Havel', 'Elbe und Havel'], zone: 'northsea', pos: 8},
  oder: {name: ['Oder', 'Oder'], zone: 'baltic', pos: 8}
};
/** Which zones touch; an ocean lies between the last few. */
const OCEAN = 9;
const LINKS = [
  ['adria', 'central', 1], ['central', 'aegean', 1], ['central', 'westmed', 1], ['central', 'levant', 1], ['aegean', 'levant', 1],
  ['aegean', 'bosporus', 1], ['bosporus', 'blacksea', 1], ['westmed', 'iberia', 1], ['iberia', 'biscay', 1], ['biscay', 'northsea', 1],
  ['biscay', 'irish', 1], ['northsea', 'irish', 1], ['northsea', 'baltic', 1], ['northsea', 'north', 1], ['irish', 'north', 1],
  ['caribbean', 'america', 1],
  ['iberia', 'caribbean', OCEAN], ['iberia', 'america', OCEAN], ['biscay', 'caribbean', OCEAN], ['irish', 'america', OCEAN], ['irish', 'caribbean', OCEAN], ['north', 'america', OCEAN]
];

const P = (key, en, de, where, size, exports, imports) => ({key, en, de: de ?? en, ...where, size, exports, imports});
const sea = (zone) => ({zone});
const river = (r, pos, zone = null) => ({river: r, pos, ...(zone ? {zone} : {})});

/**
 * The ports: size is the book's modifier (−5 fishing place, −3 minor harbour, 0 main harbour, +3 large, +5 very large);
 * `exports` are sold cheaply there, `imports` fetch a good price.
 */
export const PORT_LIST = [
  // Adriatic
  P('venedig', 'Venice', 'Venedig', sea('adria'), 5, ['glass', 'silk', 'cloth'], ['grain', 'spices', 'timber', 'mastic', 'dye']),
  P('triest', 'Trieste', 'Triest', sea('adria'), 0, ['arms', 'timber'], ['oil', 'wine', 'coffee']),
  P('ragusa', 'Ragusa', null, sea('adria'), 0, ['salt', 'cloth'], ['grain', 'arms']),
  P('senj', 'Senj', null, sea('adria'), -3, ['timber'], ['grain', 'arms', 'wine']),
  P('ancona', 'Ancona', null, sea('adria'), 0, ['grain'], ['cloth', 'fish']),
  P('brindisi', 'Brindisi', null, sea('adria'), -3, ['oil', 'wine'], ['cloth', 'arms']),
  // Central Mediterranean
  P('neapel', 'Naples', 'Neapel', sea('central'), 5, ['wine', 'oil', 'silk'], ['grain', 'arms', 'fish']),
  P('palermo', 'Palermo', null, sea('central'), 3, ['grain', 'silk'], ['cloth', 'arms', 'timber']),
  P('messina', 'Messina', null, sea('central'), 0, ['silk', 'wine'], ['grain', 'cloth']),
  P('malta', 'Valletta (Malta)', null, sea('central'), 0, ['cotton'], ['grain', 'timber', 'arms', 'wine']),
  P('tunis', 'Tunis', null, sea('central'), 3, ['oil', 'cloth'], ['arms', 'timber', 'sugar']),
  // Western Mediterranean
  P('genua', 'Genoa', 'Genua', sea('westmed'), 3, ['silk', 'oil'], ['grain', 'sugar', 'dye']),
  P('livorno', 'Livorno', null, sea('westmed'), 3, ['oil', 'wine'], ['fish', 'metal', 'cloth']),
  P('marseille', 'Marseille', null, sea('westmed'), 3, ['cloth', 'wine'], ['spices', 'coffee', 'oil', 'cotton', 'carpets']),
  P('barcelona', 'Barcelona', null, sea('westmed'), 0, ['wine', 'cloth'], ['fish', 'grain']),
  P('algier', 'Algiers', 'Algier', sea('westmed'), 3, ['grain', 'carpets'], ['arms', 'timber', 'cloth']),
  P('ajaccio', 'Ajaccio', null, sea('westmed'), -3, ['wine', 'timber'], ['grain', 'salt']),
  // Aegean
  P('athen', 'Athens', 'Athen', sea('aegean'), -3, ['oil'], ['cloth', 'grain']),
  P('thessaloniki', 'Thessaloniki', null, sea('aegean'), 3, ['tobacco', 'cotton'], ['cloth', 'sugar', 'coffee']),
  P('smyrna', 'Smyrna', null, sea('aegean'), 5, ['carpets', 'silk', 'cotton'], ['cloth', 'metal', 'sugar', 'amber']),
  P('chios', 'Chios', null, sea('aegean'), 0, ['mastic', 'silk'], ['grain', 'cloth']),
  P('candia', 'Candia (Crete)', 'Candia (Kreta)', sea('aegean'), 3, ['oil', 'wine', 'cloth'], ['grain', 'arms', 'timber']),
  P('rhodos', 'Rhodes', 'Rhodos', sea('aegean'), 0, ['wine', 'carpets'], ['grain', 'arms']),
  // Bosporus and Black Sea
  P('konstantinopel', 'Constantinople', 'Konstantinopel', sea('bosporus'), 5, ['carpets', 'silk', 'spices'], ['grain', 'metal', 'cloth', 'furs', 'amber', 'glass', 'mastic']),
  P('trapezunt', 'Trebizond', 'Trapezunt', sea('blacksea'), 0, ['silk', 'metal'], ['cloth', 'glass']),
  P('kaffa', 'Caffa', 'Kaffa', sea('blacksea'), -3, ['grain', 'furs', 'fish'], ['wine', 'cloth']),
  // Levant
  P('alexandria', 'Alexandria', null, sea('levant'), 5, ['grain', 'spices', 'cotton', 'coffee'], ['timber', 'metal', 'cloth', 'glass', 'mastic']),
  P('famagusta', 'Famagusta (Cyprus)', 'Famagusta (Zypern)', sea('levant'), 0, ['cotton', 'salt', 'wine'], ['grain', 'arms']),
  P('akkon', 'Acre', 'Akkon', sea('levant'), 0, ['cotton', 'grain'], ['cloth', 'metal']),
  P('beirut', 'Beirut', null, sea('levant'), -3, ['silk'], ['grain', 'cloth']),
  // Iberian coast
  P('gibraltar', 'Gibraltar', null, sea('iberia'), -3, [], ['grain', 'wine', 'timber']),
  P('cadiz', 'Cádiz', null, sea('iberia'), 5, ['wine', 'salt', 'dye'], ['cloth', 'arms', 'metal', 'grain']),
  P('lissabon', 'Lisbon', 'Lissabon', sea('iberia'), 5, ['wine', 'sugar', 'spices', 'salt'], ['grain', 'fish', 'cloth']),
  // Bay of Biscay
  P('bordeaux', 'Bordeaux', null, sea('biscay'), 3, ['wine'], ['fish', 'timber', 'grain']),
  P('larochelle', 'La Rochelle', null, sea('biscay'), 0, ['salt', 'furs'], ['timber', 'cloth']),
  // North Sea
  P('london', 'London', null, sea('northsea'), 5, ['cloth', 'metal', 'tobacco'], ['wine', 'timber', 'sugar', 'silk', 'dye', 'furs']),
  P('amsterdam', 'Amsterdam', null, sea('northsea'), 5, ['spices', 'fish', 'cloth'], ['grain', 'timber', 'wine', 'tobacco', 'dye', 'cotton']),
  P('rotterdam', 'Rotterdam', null, river('rhein', 11, 'northsea'), 0, ['fish'], ['wine', 'timber', 'grain']),
  P('hamburg', 'Hamburg', null, river('elbe', 8, 'northsea'), 3, ['sugar', 'cloth'], ['wine', 'spices', 'coffee', 'grain']),
  P('bremen', 'Bremen', null, sea('northsea'), 0, ['cloth', 'grain'], ['tobacco', 'wine', 'fish']),
  P('leith', 'Leith (Edinburgh)', null, sea('northsea'), 0, ['fish', 'cloth'], ['wine', 'timber']),
  P('kristiansand', 'Kristiansand', null, sea('northsea'), -3, ['timber', 'fish'], ['grain', 'salt']),
  // Irish Sea and the west coasts
  P('bristol', 'Bristol', null, sea('irish'), 3, ['metal', 'glass', 'cloth'], ['sugar', 'tobacco', 'wine']),
  P('liverpool', 'Liverpool', null, sea('irish'), 0, ['salt', 'cloth'], ['sugar', 'tobacco', 'cotton']),
  P('dublin', 'Dublin', null, sea('irish'), 3, ['cloth', 'furs'], ['wine', 'sugar', 'metal']),
  P('glasgow', 'Glasgow', null, sea('irish'), 0, ['fish', 'cloth'], ['tobacco', 'sugar']),
  // Baltic
  P('luebeck', 'Lübeck', null, sea('baltic'), 3, ['salt', 'wine'], ['fish', 'furs', 'timber', 'grain']),
  P('kopenhagen', 'Copenhagen', 'Kopenhagen', sea('baltic'), 3, ['fish', 'grain'], ['wine', 'salt', 'cloth', 'sugar']),
  P('karlskrona', 'Karlskrona', null, sea('baltic'), -3, ['timber', 'metal'], ['grain', 'salt']),
  P('stockholm', 'Stockholm', null, sea('baltic'), 3, ['metal', 'timber'], ['salt', 'grain', 'wine']),
  P('danzig', 'Danzig', null, sea('baltic'), 3, ['grain', 'timber', 'amber'], ['wine', 'salt', 'cloth', 'fish']),
  P('koenigsberg', 'Königsberg', null, sea('baltic'), 0, ['amber', 'grain'], ['salt', 'wine', 'spices']),
  P('riga', 'Riga', null, sea('baltic'), 0, ['timber', 'furs'], ['salt', 'wine', 'cloth']),
  P('stettin', 'Stettin', null, river('oder', 8, 'baltic'), 0, ['grain', 'timber'], ['salt', 'fish', 'wine']),
  // Northern seas
  P('bergen', 'Bergen', null, sea('north'), 3, ['fish', 'timber'], ['grain', 'salt', 'cloth']),
  P('trondheim', 'Trondheim', null, sea('north'), -3, ['fish', 'metal'], ['grain', 'salt']),
  P('reykjavik', 'Reykjavík', null, sea('north'), -5, ['fish'], ['grain', 'timber', 'metal', 'salt']),
  P('archangelsk', 'Arkhangelsk', 'Archangelsk', sea('north'), 0, ['furs', 'timber'], ['wine', 'cloth', 'metal']),
  // Caribbean
  P('havanna', 'Havana', 'Havanna', sea('caribbean'), 5, ['sugar', 'tobacco'], ['cloth', 'arms', 'wine', 'grain', 'glass']),
  P('santodomingo', 'Santo Domingo', null, sea('caribbean'), 0, ['sugar', 'furs'], ['cloth', 'wine']),
  P('capfrancais', 'Cap-Français', null, sea('caribbean'), 3, ['sugar', 'coffee', 'dye'], ['wine', 'grain', 'cloth']),
  P('portroyal', 'Port Royal / Kingston', null, sea('caribbean'), 3, ['sugar', 'dye'], ['grain', 'fish', 'cloth', 'timber']),
  P('tortuga', 'Tortuga', null, sea('caribbean'), -3, ['tobacco', 'furs'], ['arms', 'wine']),
  P('willemstad', 'Willemstad (Curaçao)', null, sea('caribbean'), 3, ['salt', 'coffee'], ['cloth', 'grain', 'arms']),
  P('charlotteamalie', 'Charlotte Amalie', null, sea('caribbean'), 0, ['sugar', 'cotton'], ['grain', 'fish']),
  P('bridgetown', 'Bridgetown (Barbados)', null, sea('caribbean'), 3, ['sugar'], ['fish', 'timber', 'grain']),
  P('cartagena', 'Cartagena de Indias', null, sea('caribbean'), 3, ['coffee', 'dye'], ['cloth', 'wine', 'arms']),
  P('veracruz', 'Veracruz', null, sea('caribbean'), 3, ['dye', 'coffee'], ['wine', 'cloth', 'metal']),
  P('laguaira', 'La Guaira', null, sea('caribbean'), 0, ['coffee', 'tobacco'], ['cloth', 'grain']),
  P('nassau', 'Nassau', null, sea('caribbean'), -3, ['salt'], ['arms', 'grain', 'wine']),
  // North America
  P('newyork', 'New York', null, sea('america'), 3, ['grain', 'furs', 'timber'], ['sugar', 'cloth', 'wine']),
  P('boston', 'Boston', null, sea('america'), 3, ['fish', 'timber'], ['sugar', 'cloth', 'salt']),
  P('charleston', 'Charleston', null, sea('america'), 0, ['grain', 'dye', 'timber'], ['cloth', 'wine', 'sugar']),
  // Rhine and Main
  P('basel', 'Basel', null, river('rhein', 0), 0, ['silk', 'cloth'], ['salt', 'wine']),
  P('strassburg', 'Strasbourg', 'Straßburg', river('rhein', 2), 0, ['wine', 'tobacco'], ['salt', 'fish']),
  P('frankfurt', 'Frankfurt am Main', null, river('rhein', 3), 3, ['wine', 'cloth'], ['spices', 'sugar', 'fish', 'silk']),
  P('mainz', 'Mainz', null, river('rhein', 4), 0, ['wine'], ['fish', 'salt']),
  P('koblenz', 'Koblenz', null, river('rhein', 5), -3, ['wine'], ['salt', 'fish']),
  P('koeln', 'Cologne', 'Köln', river('rhein', 6), 3, ['wine', 'arms'], ['fish', 'spices', 'sugar']),
  P('duisburg', 'Duisburg', null, river('rhein', 7), -3, ['cloth', 'tobacco'], ['grain', 'wine']),
  P('kleve', 'Kleve (Unthote Marschen)', null, river('rhein', 9), -3, ['grain'], ['arms', 'salt']),
  // Danube
  P('regensburg', 'Regensburg', null, river('donau', 1), 0, ['salt'], ['wine', 'metal']),
  P('passau', 'Passau', null, river('donau', 2), -3, ['salt', 'arms'], ['wine', 'grain']),
  P('wien', 'Vienna', 'Wien', river('donau', 4), 5, ['arms', 'silk', 'wine'], ['spices', 'coffee', 'carpets', 'furs']),
  P('pressburg', 'Pressburg', null, river('donau', 5), -3, ['wine', 'grain'], ['cloth', 'salt']),
  P('ofen', 'Buda', 'Ofen', river('donau', 7), 0, ['grain', 'wine'], ['cloth', 'arms', 'salt']),
  P('belgrad', 'Belgrade', 'Belgrad', river('donau', 9), 0, ['grain', 'tobacco'], ['arms', 'cloth']),
  // Elbe and Havel
  P('dresden', 'Dresden', null, river('elbe', 1), 3, ['glass', 'cloth'], ['sugar', 'coffee', 'fish']),
  P('magdeburg', 'Magdeburg', null, river('elbe', 4), 0, ['grain', 'salt'], ['fish', 'sugar', 'wine']),
  P('berlin', 'Berlin', null, river('elbe', 5), 3, ['cloth', 'arms'], ['sugar', 'coffee', 'wine', 'fish']),
  // Oder
  P('breslau', 'Breslau', null, river('oder', 2), 3, ['cloth', 'grain'], ['fish', 'salt', 'spices', 'sugar']),
  P('frankfurtoder', 'Frankfurt an der Oder', null, river('oder', 5), 0, ['furs', 'cloth'], ['wine', 'fish'])
];
export const PORTS = Object.fromEntries(PORT_LIST.map((p) => [p.key, p]));

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** A port by key or by (the start of) one of its names. */
export function findPort(query) {
  const q = fold(query);
  if (!q) return null;
  if (PORTS[q]) return PORTS[q];
  const names = (p) => [fold(p.en), fold(p.de), p.key];
  return PORT_LIST.find((p) => names(p).includes(q)) ?? PORT_LIST.find((p) => names(p).some((n) => n.startsWith(q))) ?? PORT_LIST.find((p) => names(p).some((n) => n.includes(q))) ?? null;
}

/** Stages on one river between two places (counted downstream): 1 short, 2 medium, 3 long; one more upriver. */
function riverLeg(from, to) {
  const d = Math.abs(to - from);
  if (!d) return 0;
  return Math.max(1, Math.min(3, Math.ceil(d / 2))) + (to < from ? 1 : 0);
}
/** The shortest way between two sea zones, as a sum of link weights. */
function zoneHops(a, b) {
  if (a === b) return 0;
  const dist = {[a]: 0};
  const open = [a];
  while (open.length) {
    open.sort((x, y) => dist[x] - dist[y]);
    const z = open.shift();
    for (const [p, q, w] of LINKS) {
      const other = p === z ? q : q === z ? p : null;
      if (!other) continue;
      const d = dist[z] + w;
      if (dist[other] === undefined || d < dist[other]) {
        dist[other] = d;
        if (!open.includes(other)) open.push(other);
      }
    }
  }
  return dist[b] ?? OCEAN;
}
/**
 * The direct distance between two ports in stages (1–5; 0 for the same port), after the book's examples: the same
 * waters 1, one more for every sea in between, an ocean 5; on one river 1–3 and one more upriver.
 */
export function stagesBetween(a, b) {
  a = typeof a === 'string' ? PORTS[a] : a;
  b = typeof b === 'string' ? PORTS[b] : b;
  if (!a || !b) return 0;
  if (a.key === b.key) return 0;
  if (a.river && a.river === b.river) return Math.max(1, riverLeg(a.pos, b.pos));
  const legA = a.zone ? 0 : riverLeg(a.pos, RIVERS[a.river].pos);
  const legB = b.zone ? 0 : riverLeg(RIVERS[b.river].pos, b.pos);
  const hops = zoneHops(a.zone ?? RIVERS[a.river].zone, b.zone ?? RIVERS[b.river].zone);
  return Math.max(1, Math.min(5, legA + legB + 1 + hops));
}

/** What a ship load of a good costs in a port, as a factor of the book's 1000 Gulden. */
export const BUY_FACTOR = 0.8;
export const DEMAND_FACTOR = 1.2;
export const GLUT_FACTOR = 0.8;
/** The goods on sale in a port: its own at a good price, and mixed goods everywhere. */
export const goodsFor = (port) => [...(port?.exports ?? []), 'mixed'];
export const buyFactor = (port, good) => (good !== 'mixed' && port?.exports?.includes(good) ? BUY_FACTOR : 1);
export const sellFactor = (port, good) => (good === 'mixed' || !port ? 1 : port.imports?.includes(good) ? DEMAND_FACTOR : port.exports?.includes(good) ? GLUT_FACTOR : 1);
