export const MODULE_ID = 'hexxen-automation';
export const SYSTEM_ID = 'hexxen-1733';
export const SOCKET = `module.${MODULE_ID}`;
/** Item type of a spell (declared in module.json under documentTypes) and the power name its handlers live under. */
export const SPELL_TYPE = `${MODULE_ID}.spell`;
export const SPELL_PREFIX = 'Zauber: ';
/** "Zauber: <automation key>" – the key is the German spell name the handlers know; without one the item's name. */
export const spellPowerName = (item) => `${SPELL_PREFIX}${String(item?.system?.key ?? '').trim() || item?.name}`;

/** Names the system uses internally. They stay German because the system looks items up by these names. */
export const DE = {
  dodge: 'Ausweichen',
  melee: ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Dolche & Messer', 'Lanzen', 'Säbel', 'Schildbenutzung'],
  ranged: ['Armbrust', 'Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen', 'Muskete', 'Pistole', 'Schleuder'],
  reduce: {odmg: 'Unempfindlichkeit', idmg: 'Unempfindlichkeit', mdmg: 'Geistesstärke', ldmg: 'Akrobatik'},
  ini0: 'Ini 0',
  /** first-edition skill names and what the publisher's conversion rules make of them */
  skillAlias: {
    Mystik: 'Mystisches Wissen', Hexenkunst: 'Mystisches Wissen', Erkennen: 'Recherche', 'Land und Leute': 'Praktisches Wissen',
    Wissensgebiete: 'Akademisches Wissen', Reflexe: 'Ausweichen', Reiten: 'Akrobatik', Schiffsnavigation: 'Seefahrt',
    Schleuder: 'Wurfwaffen', 'Säbel': 'Schwerter', Lanzen: 'Stangenwaffen'
  }
};

/** The names a skill asked for in a power may go by: "Geistesstärke oder Mystik" → both, each also in its second-edition form. */
export function skillNames(text) {
  const out = [];
  for (const part of String(text ?? '').split(/\s+(?:oder|or)\s+/i).map((s) => s.trim()).filter(Boolean)) {
    out.push(part);
    if (DE.skillAlias[part]) out.push(DE.skillAlias[part]);
  }
  return [...new Set(out)];
}

export const CONDITION_PACKS = ['hexxen-1733.condition-2e', 'hexxen-1733-2e-bdr-2.zustande-2e'];

export const log = (...args) => console.log('%cHeXXen Automation |', 'color:#8a1c1c;font-weight:bold', ...args);
export const warn = (...args) => console.warn('HeXXen Automation |', ...args);

export const setting = (key) => game.settings.get(MODULE_ID, key);
export const t = (key, data) => (data ? game.i18n.format(`HXA.${key}`, data) : game.i18n.localize(`HXA.${key}`));
export const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
export const isActiveGM = () => game.users.activeGM?.isSelf ?? false;
