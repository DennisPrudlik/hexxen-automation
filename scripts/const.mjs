export const MODULE_ID = 'hexxen-automation';
export const SYSTEM_ID = 'hexxen-1733';
export const SOCKET = `module.${MODULE_ID}`;

/** Names the system uses internally. They stay German because the system looks items up by these names. */
export const DE = {
  dodge: 'Ausweichen',
  melee: ['Dolche', 'Fausthieb', 'Fechtwaffen', 'Schlagwaffen', 'Schwerter', 'Stangenwaffen', 'Dolche & Messer', 'Lanzen', 'Säbel', 'Schildbenutzung'],
  ranged: ['Armbrust', 'Armbrüste', 'Musketen', 'Pistolen', 'Wurfwaffen', 'Muskete', 'Pistole', 'Schleuder'],
  reduce: {odmg: 'Unempfindlichkeit', idmg: 'Unempfindlichkeit', mdmg: 'Geistesstärke', ldmg: 'Akrobatik'},
  ini0: 'Ini 0'
};

export const CONDITION_PACKS = ['hexxen-1733.condition-2e', 'hexxen-1733-2e-bdr-2.zustande-2e'];

export const log = (...args) => console.log('%cHeXXen Automation |', 'color:#8a1c1c;font-weight:bold', ...args);
export const warn = (...args) => console.warn('HeXXen Automation |', ...args);

export const setting = (key) => game.settings.get(MODULE_ID, key);
export const t = (key, data) => (data ? game.i18n.format(`HXA.${key}`, data) : game.i18n.localize(`HXA.${key}`));
export const esc = (s) => foundry.utils.escapeHTML(String(s ?? ''));
export const isActiveGM = () => game.users.activeGM?.isSelf ?? false;
