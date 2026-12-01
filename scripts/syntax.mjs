/**
 * HeXXen 1733 – Automation
 * Parser for the short notation NPC stat blocks use in the books and in the official Foundry compendia, e.g.
 *   "Klauenhieb: Angriff 8, Schaden 3"
 *   "Hexenfuror: Angriff 8, Schaden 6 + äußerer Schaden (1 pro Angriffserfolg [Blutung])"
 *   "Biss: Erfolge 2, Schaden 2 + Panzerdurchdringer (ignoriert 1 Pw)"
 *   "Taubheit: 10 gegen Aufmerksamkeit, 1 Malusstufe pro Differenzerfolg [Taubheit], 1 Hex pro Ziel (Gruppe)"
 * German is the source language; the English equivalents this module displays are accepted as well.
 * Pure functions, no Foundry globals.
 */

const ENTITIES = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'', '&nbsp;': ' ', '&ndash;': '–',
  '&minus;': '−', '&auml;': 'ä', '&ouml;': 'ö', '&uuml;': 'ü', '&Auml;': 'Ä', '&Ouml;': 'Ö', '&Uuml;': 'Ü', '&szlig;': 'ß'};

export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp|ndash|minus|[aouAOU]uml|szlig);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(Number.parseInt(n, 16)));
}

/** Strip tags, decode entities (twice: compendium notes are double encoded) and collapse whitespace. */
export function plain(text) {
  let s = decodeEntities(decodeEntities(String(text ?? '')));
  s = s.replace(/<[^>]*>/g, ' ');
  return s.replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim();
}

const num = (s, fallback = null) => {
  const m = String(s ?? '').match(/-?\d+/);
  return m ? Number.parseInt(m[0], 10) : fallback;
};

/** name → effect type. Longer names first so "Schwäche ausnutzen" wins over "Schwäche". */
const EFFECT_NAMES = [
  ['schwäche ausnutzen', 'exploitWeakness'], ['exploit weakness', 'exploitWeakness'],
  ['äußerer schaden', 'outerDamage'], ['äusserer schaden', 'outerDamage'], ['outer damage', 'outerDamage'],
  ['innerer schaden', 'innerDamage'], ['inner damage', 'innerDamage'],
  ['lebenskraftentzug', 'lifeTheft'], ['life drain', 'lifeTheft'],
  ['panzerdurchdringer', 'armorPenetration'], ['panzerbrecher', 'armorPenetration'], ['armour piercing', 'armorPenetration'], ['armor piercing', 'armorPenetration'],
  ['bandenunterstützung', 'mobAlly'], ['mob support', 'mobAlly'],
  ['bandenverräter', 'mobEnemy'], ['mob traitor', 'mobEnemy'],
  ['arkane stärkung', 'arcaneRefresh'], ['arkane waffe', 'arcaneRefresh'], ['arcane surge', 'arcaneRefresh'],
  ['hex-aufladung', 'hexCharge'], ['hex charge', 'hexCharge'],
  ['ap-0-vorteil', 'ap0Boost'], ['ap0-vorteil', 'ap0Boost'], ['ap 0-vorteil', 'ap0Boost'], ['ap 0 advantage', 'ap0Boost'], ['ap-0 advantage', 'ap0Boost'],
  ['mehrfachtreffer', 'multiHits'], ['multiple hits', 'multiHits'],
  ['zusatzschaden', 'additionalDamage'], ['additional damage', 'additionalDamage'],
  ['ambitionsraub', 'ambitionTheft'], ['ambition theft', 'ambitionTheft'],
  ['segnungsraub', 'blessingsTheft'], ['blessing theft', 'blessingsTheft'],
  ['seelenraub', 'soulTheft'], ['soul theft', 'soulTheft'],
  ['magieraub', 'essenceTheft'], ['magic theft', 'essenceTheft'],
  ['zornraub', 'rageTheft'], ['rage theft', 'rageTheft'],
  ['blutheilung', 'bloodHealing'], ['blood healing', 'bloodHealing'],
  ['wegstoßen', 'shove'], ['wegstossen', 'shove'], ['shove', 'shove'],
  ['wartezeit', 'cooldown'], ['cooldown', 'cooldown'],
  ['anpassung', 'adaptation'], ['adaptation', 'adaptation'],
  ['lähmung', 'impediment'], ['paralysis', 'impediment'],
  ['schwäche', 'weakness'], ['weakness', 'weakness'],
  ['malus', 'penaltyLevel'], ['penalty', 'penaltyLevel']
];

const INFLUENCE_WORDS = [
  [/äu(?:ß|ss)ere[rn]?\s+schaden|äu(?:ß|ss)ere\s+schadensstufe|outer damage/i, 'outerDamage'],
  [/innere[rn]?\s+schaden|innere\s+schadensstufe|inner damage/i, 'innerDamage'],
  [/malus|penalty/i, 'penaltyLevel'],
  [/lähmung|paralysis/i, 'impediment']
];

export function influenceFromText(text) {
  for (const [re, key] of INFLUENCE_WORDS) if (re.test(text)) return key;
  return null;
}

/** Split on "+" that is not inside round or square brackets. */
export function splitTopLevel(text, separator = '+') {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of String(text)) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p) => p.length);
}

/** Parse one rider such as "äußerer Schaden (1 pro Angriffserfolg bei Lep-Verlust [Blutung])". */
export function parseEffect(text) {
  const raw = plain(text).replace(/^\+\s*/, '');
  if (!raw) return null;
  const lower = raw.toLowerCase();
  let type = 'custom';
  for (const [name, t] of EFFECT_NAMES) {
    if (lower.startsWith(name)) {
      type = t;
      break;
    }
  }
  const paren = raw.match(/\((.*)\)\s*$/s);
  const params = paren ? paren[1] : '';
  const effect = {type, text: raw, value: 1, per: 1, successBased: true, onLepLoss: false, condition: null};
  const cond = params.match(/\[([^\]]+)\]/);
  if (cond) effect.condition = cond[1].replace(/^optional:\s*/i, '').trim();
  if (/bei\s+lep-?\s?verlust|on\s+l[ei]p\s+loss|if\s+life\s+points?\s+are\s+lost/i.test(params)) effect.onLepLoss = true;

  const perEach = params.match(/(\d+)[^()\[\]]*?(?:für|for)\s+(?:je|every)\s+(\d+)/i);
  const perOne = params.match(/(\d+)[^()\[\]]*?\b(?:pro|per)\b/i);
  if (perEach) {
    effect.value = Number(perEach[1]);
    effect.per = Number(perEach[2]);
  } else if (perOne) {
    effect.value = Number(perOne[1]);
    effect.per = 1;
  }
  // first edition: "(je 2, Blutung)" – one level for every 2 successes, the condition after the comma
  const old = params.match(/^\s*je\s+(\d+)\b(?:[^,]*,\s*([^,()\[\]]+?))?\s*$/i);
  if (old && !perEach && !perOne) {
    effect.value = 1;
    effect.per = Math.max(1, Number(old[1]));
  }
  if (old?.[2] && !effect.condition) effect.condition = old[2].replace(/^\d+:\s*\S+\s*$/, '').trim() || null;

  switch (type) {
    case 'armorPenetration':
    case 'ap0Boost':
    case 'multiHits':
    case 'cooldown':
      effect.successBased = false;
      effect.value = num(params || raw.replace(/^[^\d]*/, ''), 1);
      // first edition writes "Panzerbrecher (-1)": one point of armour ignored
      if (type === 'armorPenetration') effect.value = Math.abs(effect.value);
      effect.per = 1;
      break;
    case 'arcaneRefresh':
      effect.successBased = false;
      effect.value = num(params, 1);
      effect.per = 1;
      effect.onLepLoss = true;
      break;
    case 'hexCharge':
      effect.successBased = false;
      effect.max = num((params.match(/max\.?\s*(\d+)/i) ?? [])[1], 5);
      break;
    case 'mobAlly':
    case 'mobEnemy': {
      effect.successBased = false;
      const m = params.match(/(?:für|for)\s+(?:je|every)\s+(\d+)/i);
      effect.per = m ? Number(m[1]) : 1;
      effect.value = 1;
      effect.max = num((params.match(/max\.?\s*(\d+)/i) ?? [])[1], 5);
      break;
    }
    case 'exploitWeakness':
      effect.successBased = false;
      effect.influence = influenceFromText(params);
      effect.value = num(params, 1);
      break;
    case 'additionalDamage': {
      effect.successBased = false;
      // "2 Blutwürfel", and without a number: "Zusatzschaden (Elixierwürfel)"
      const m = (params || raw).match(/(\d+)?\s*(blut|elixier|blood|elixir)/i);
      effect.value = m?.[1] ? Number(m[1]) : 1;
      effect.dice = m && /^(elixier|elixir)/i.test(m[2]) ? 'elixir' : 'blood';
      break;
    }
    case 'shove':
    case 'adaptation':
    case 'custom':
      effect.successBased = false;
      break;
    default:
      break;
  }
  return effect;
}

const ATTACK_RE = /(Angriff|Erfolge|Attack|Successes)\s*:?\s*(\d+)\s*[,;]?\s*(?:Schaden|Damage)\s*:?\s*(\d+)\s*(Sc|Ge)?\b/i;

/**
 * Parse an attack line.
 * @returns {null|{name,dice,auto,successes,baseDamage,damageType,effects[]}}
 */
export function parseAttack(text) {
  const raw = plain(text);
  const m = raw.match(ATTACK_RE);
  if (!m) return null;
  const head = raw.slice(0, m.index).replace(/[:\s]+$/, '').trim();
  const auto = /^(erfolge|successes)$/i.test(m[1]);
  const value = Number(m[2]);
  const tail = raw.slice(m.index + m[0].length).trim();
  const effects = [];
  if (tail) {
    for (const part of splitTopLevel(tail.replace(/^[,;]\s*/, ''), '+')) {
      const e = parseEffect(part);
      if (e) effects.push(e);
    }
  }
  return {
    name: head.replace(/^[NF|/\s]+:\s*/, '') || null,
    dice: auto ? null : value,
    auto,
    successes: auto ? value : null,
    baseDamage: Number(m[3]),
    damageType: m[4] ? (m[4].toLowerCase() === 'sc' ? 'pain' : 'mind') : 'normal',
    effects
  };
}

const OPPOSED_RE = /(\d+|[A-Za-zÄÖÜäöüß]{2,4}(?:\s*\+\s*[A-Za-zÄÖÜäöüß\d]{1,4})*)\s+(?:gegen|vs\.?|against)\s+([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß \-]*?)(?=\s*[,;(]|\s*$)/i;

/**
 * Parse a comparative power line ("12 gegen Geistesstärke, 1 Sc pro Differenzerfolg, 1 Hex pro Ziel (Gruppe)").
 * @returns {null|{name,dice,pool,skill,effect,hexCost,perTarget,scope,text}}
 */
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseOpposed(text) {
  const raw = plain(text);
  const m = raw.match(OPPOSED_RE);
  if (!m) return null;
  const head = raw.slice(0, m.index).replace(/[:\s]+$/, '').trim();
  const tail = raw.slice(m.index + m[0].length).replace(/^[,;\s]+/, '');
  const dice = /^\d+$/.test(m[1]) ? Number(m[1]) : null;
  const out = {
    name: head.replace(/^[NF|/\s]+:\s*/, '') || null,
    dice,
    pool: dice === null ? m[1].trim() : null,
    skill: m[2].trim(),
    effect: {type: 'custom', value: 1, per: 1, condition: null, text: tail},
    hexCost: 0,
    perTarget: false,
    scope: /\((?:gruppe|group)\)/i.test(tail) ? 'group' : (/\((?:einzeln|single)\)/i.test(tail) ? 'single' : null),
    text: raw
  };
  const eff = tail.match(/(\d+)\s+([^;]*?)\s+(?:pro|per|für je|for every)\s+(\d+\s+)?(?:Differenzerfolg\w*|difference success\w*|net success\w*)/i);
  if (eff) {
    const per = eff[3] ? Number(eff[3]) : 1;
    // conditions: "[Furcht, Verzauberung]" (second edition) or "(Furcht, 5: MFD)" (first edition)
    const seg = tail.slice(eff.index, eff.index + eff[0].length + 60);
    const brackets = [...seg.matchAll(/\[([^\]]+)\]/g)].flatMap((b) => b[1].split(',')).map((c) => c.trim()).filter(Boolean);
    const paren = eff[2].match(/\(([^,)]+)[,)]/);
    const conditions = brackets.length ? brackets : (paren ? [paren[1].trim()] : []);
    // "1 Malusstufe + 1 Lähmungsstufe pro Differenzerfolg": one entry per part
    // … or "1 Lähmungsstufe [Festgesetzt] und 1 äußere Schadensstufe [Erfrierung] pro 2 Differenzerfolge"
    const parts = splitTopLevel(`${eff[1]} ${eff[2]}`, '+').flatMap((p) => p.split(/\s+(?:und|and)\s+(?=\d)/i));
    const list = [];
    parts.forEach((part, i) => {
      const m = part.match(/^(\d+)?\s*(.*)$/);
      // the condition in brackets does not name the effect: "1 Malusstufe (Geistersturm)" is a penalty level
      const what = (m?.[2] ?? part).replace(/\([^)]*\)?/g, ' ').replace(/\[[^\]]*\]?/g, ' ').trim();
      const entry = {type: 'custom', value: m?.[1] ? Number(m[1]) : 1, per, condition: null, text: tail};
      if (/^sc\b|schmerz|pain/i.test(what)) entry.type = 'pain';
      else if (/^ge\b|geist|mind/i.test(what)) entry.type = 'mind';
      else {
        const inf = influenceFromText(what);
        if (inf) entry.type = inf;
        else if (/coup/i.test(what) && /idee|idea/i.test(what)) entry.type = 'lifeTheft';
        else if (/coup/i.test(what)) entry.type = 'weakness';
        else if (/idee|idea/i.test(what)) entry.type = 'soulTheft';
        else if (/segnung|blessing/i.test(what)) entry.type = 'blessingsTheft';
        else if (/quintessenz|quintessence/i.test(what)) entry.type = 'essenceTheft';
        else if (/ambition/i.test(what)) entry.type = 'ambitionTheft';
        else if (/rage/i.test(what)) entry.type = 'rageTheft';
      }
      entry.condition = conditions.length === parts.length ? conditions[i] : (i === 0 ? (conditions.join(', ') || null) : null);
      list.push(entry);
    });
    if (list.length) {
      out.effect = list[0];
      out.effects = list;
    }
  }
  // "pro Differenzerfolg −1 Ap" / "–1 Ap für je 2 Differenzerfolge"
  const apEach = tail.match(/(?:pro|per)\s+(?:Differenzerfolg|difference success)\s*[−–-]\s*(\d+)\s*Ap\b/i);
  const apPer = tail.match(/[−–-]\s*(\d+)\s*Ap\s+(?:für je|for every)\s+(\d+)\s+(?:Differenzerfolg|difference success)/i);
  if (apEach || apPer) {
    const entry = {type: 'ap', value: Number((apEach ?? apPer)[1]), per: apPer ? Number(apPer[2]) : 1, condition: null, text: tail};
    out.effects = [...(out.effects ?? []), entry];
    if (out.effect.type === 'custom') out.effect = entry;
  }
  const more = [];
  // "1 Blutwürfel Sc pro 2 Differenzerfolge": damage dice, rolled when the power is resolved
  const diceRe = /(\d+)\s+(Blutw\S*|Elixierw\S*|blood di\w+|elixir di\w+)\s+(Sc|Ge)\w*\s+(?:pro|per|für je|for every)\s+(\d+\s+)?(?:Differenzerfolg|difference success)\w*/i;
  const diceEff = tail.match(diceRe);
  if (diceEff) {
    more.push({type: /^ge/i.test(diceEff[3]) ? 'mind' : 'pain', value: Number(diceEff[1]), per: diceEff[4] ? Number(diceEff[4]) : 1,
      dice: /^e/i.test(diceEff[2]) ? 'elixir' : 'blood', condition: null, text: tail});
  }
  // "bei Erfolg: 2 Ge pro Quintessenz des Jägers": damage for every point of a resource the target holds
  const perRes = tail.match(/(\d+)\s+(Sc|Ge)\w*\s+(?:pro|per)\s+(Quintessenz|Coup|Idee|Segnung|Ambition|Rage|quintessence|idea|blessing)/i);
  if (perRes) {
    const key = /^q/i.test(perRes[3]) ? 'quintessenz' : (/^c/i.test(perRes[3]) ? 'coups' : (/^i/i.test(perRes[3]) ? 'ideen'
      : (/^(s|b)/i.test(perRes[3]) ? 'segnungen' : (/^a/i.test(perRes[3]) ? 'ambition' : 'rage'))));
    more.push({type: /^ge/i.test(perRes[2]) ? 'mind' : 'pain', value: Number(perRes[1]), per: 1, perResource: key, successBased: false, condition: null, text: tail});
  }
  // "–1 Ambition für je 2 verlorene Lep": a resource lost for the life points this power took
  const perLep = tail.match(/[−–-]\s*(\d+)\s+(Ambition|Coups?|Ideen?|Segnung\w*|Quintessenz|Rage)\s+(?:für je|for every)\s+(\d+)\s+(?:verlorene\s+Lep|LP lost|lost LP)/i);
  if (perLep) {
    const w = perLep[2];
    const type = /^a/i.test(w) ? 'ambitionTheft' : (/^c/i.test(w) ? 'weakness' : (/^i/i.test(w) ? 'soulTheft' : (/^s/i.test(w) ? 'blessingsTheft' : (/^q/i.test(w) ? 'essenceTheft' : 'rageTheft'))));
    more.push({type, value: Number(perLep[1]), perLepLost: Number(perLep[3]), per: 1, condition: null, text: tail});
  }
  if (more.length) {
    out.effects = [...(out.effects ?? []), ...more];
    if (out.effect.type === 'custom') out.effect = more[0];
  }
  // what is left of the text once everything understood is taken out: shown as a reminder when the power works
  if (out.effects?.length) {
    let left = tail;
    for (const re of [eff && new RegExp(escapeRe(eff[0])), diceRe, perRes && new RegExp(escapeRe(perRes[0])), perLep && new RegExp(escapeRe(perLep[0])),
      apEach && new RegExp(escapeRe(apEach[0])), apPer && new RegExp(escapeRe(apPer[0]))]) {
      if (re) left = left.replace(re, ' ');
    }
    left = left.replace(/\[[^\]]*\]/g, ' ')
      .replace(/\d+(?:\s*[–-]\s*\d+)?\s*Hex(?:\s+(?:pro Ziel|per target))?/gi, ' ')
      .replace(/\((?:gruppe|group|einzeln|single|\d+\s+Ziele?)\)/gi, ' ')
      .replace(/(?:bei Erfolg|on success)\s*:/gi, ' ')
      .replace(/\s+/g, ' ').replace(/^[\s,;:.)]+|[\s,;:(]+$/g, '').replace(/(?:\s*[,;]\s*){2,}/g, '; ');
    if (left.replace(/[^\p{L}]/gu, '').length >= 10) out.rider = left;
  }
  const hex = tail.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*Hex(?:\s+(pro Ziel|per target))?/i);
  if (hex) {
    out.hexCost = Number(hex[1]);
    out.hexCostMax = hex[2] ? Number(hex[2]) : null;
    out.perTarget = !!hex[3];
  }
  return out;
}

/** Traits whose mechanics the module applies on its own. */
export function parseTrait(name, text) {
  const n = plain(name);
  const t = plain(text);
  const lower = n.toLowerCase();
  if (/^(abwehrvorteil|defen[cs]e advantage)/.test(lower)) {
    const ranged = /fernkampf|ranged/i.test(n + ' ' + t);
    const melee = /nahkampf|melee/i.test(n + ' ' + t);
    const m = t.match(/[−–-]\s*(\d+)/) ?? t.match(/(\d+)/);
    return {type: 'defenseAdvantage', mode: ranged && !melee ? 'ranged' : (melee && !ranged ? 'melee' : 'all'), value: m ? Number(m[1]) : 0, name: n, text: t};
  }
  if (/^ätherischer körper|^ethereal body/.test(lower)) {
    const m = `${n} ${t}`.match(/(\d+)/);
    return {type: 'ethereal', value: m ? Number(m[1]) : 0, name: n, text: t};
  }
  if (/^hex-?macht|^hex power/.test(lower)) {
    return {type: 'hexStart', formula: t.replace(/hex.*$/i, '').trim(), name: n, text: t};
  }
  if (/^hex-?wachstum|^hex growth/.test(lower)) {
    // "1 Hex in Ini 0 für jeden Jäger mit äußeren Schadensstufen": grows per hunter who carries that influence
    const per = t.match(/(?:(?:für|for)\s+(?:jeden|every|each)|\bpro|\bper)\s+(?:Jäger|hunter)\s+(?:mit|with)\s+(.+)$/i);
    const perInfluence = per ? influenceFromText(per[1]) : null;
    // "… für jeden Jäger mit Todesmal": no influence, but a mark a pack may keep as the effect "§Todesmal"
    // the amount may follow the mark: "in Ini 0: pro Jäger mit Pilzinfektion +1 Hex"
    const late = per ? per[1].match(/\s*([+]?\s*\d+)\s*Hex\b.*$/i) : null;
    const perHunterMark = per && !perInfluence ? per[1].replace(/\s*[+]?\s*\d+\s*Hex\b.*$/i, '').replace(/^(?:dem\s+)?(?:Zustand|condition)\s+/i, '').replace(/[\s.)]+$/, '').trim() : null;
    const conditional = (!per && /(?:für jeden|for every|for each|wenn|falls|\bif\b|sobald)/i.test(t)) || !!perHunterMark;
    return {type: 'hexGrowth', formula: late ? late[1].replace(/\s+/g, '') : t.replace(/hex.*$/i, '').replace(/^[(\s]+/, '').trim(), ini0: /ini\s*0/i.test(t),
      perHunterWith: perInfluence, perHunterMark, conditional, name: n, text: t};
  }
  if (/^immunität|^immunity/.test(lower) || /^resistenz|^resistance/.test(lower)) {
    const list = [];
    if (/äu(?:ß|ss)ere|outer/i.test(t)) list.push('outerDamage');
    if (/innere|inner/i.test(t)) list.push('innerDamage');
    if (/malus|penalty/i.test(t)) list.push('penaltyLevel');
    // "innerer und äußerer Schaden" lists both adjectives; "Schaden" alone is not an influence
    return {type: /^immun/.test(lower) ? 'immunity' : 'resistance', influences: list, name: n, text: t};
  }
  if (/^regeneration/.test(lower)) {
    const m = t.match(/(\d+|Jz[^,;]*?)\s*Lep/i);
    const dice = /elixierw|elixir di/i.test(t) ? 'elixir' : (/blutw|blood di/i.test(t) ? 'blood' : null);
    const conditional = /(?:für|for)\s+\d+\s+Hex|\bmax\b|wenn|falls|solange|\bif\b|while/i.test(t);
    return {type: 'regeneration', formula: m ? m[1].trim() : null, dice, conditional, ini0: /ini\s*0/i.test(t), name: n, text: t};
  }
  return {type: 'text', name: n, text: t};
}

/**
 * Parse the notes of an NPC from the official compendia into attacks, comparative powers, other powers and traits.
 * Lines look like  "<p>N: [[/hex 9g # <b>Fechtwaffe:</b> Angriff 9, Schaden 2]]</p>"  (entity-encoded inside).
 */
const LINK_RE = /@(?:UUID|Compendium)\[[^\]]*\](?:\{[^}]*\})?/g;
const LINK_LABEL_RE = /@(?:UUID|Compendium)\[[^\]]*\]\{([^}]*)\}/g;

export function parseNpcNotes(html) {
  const out = {attacks: [], opposed: [], powers: [], traits: []};
  if (!html) return out;
  const blocks = String(html).split(/<\/p>|<\/li>|<br\s*\/?>|<\/h\d>/i);
  for (const block of blocks) {
    const text = plain(block.replace(LINK_RE, ' '));
    if (!text) continue;
    const cmd = text.match(/\[\[\/(hex|hc|hp)\s+(.*?)\]\]/i);
    const costMatch = text.match(/^\s*((?:[NF]+\s*(?:[|/]\s*[NF]+)?))\s*:/);
    const cost = costMatch ? costMatch[1].replace(/\s+/g, '') : null;
    if (cmd) {
      let body = cmd[2];
      let dice = null;
      if (cmd[1].toLowerCase() === 'hex') {
        const parts = body.split('#');
        const formula = parts.shift().trim();
        dice = num(formula, null);
        body = parts.join('#').trim();
      }
      const attack = parseAttack(body);
      if (attack) {
        if (!attack.auto && attack.dice === null) attack.dice = dice;
        out.attacks.push({...attack, cost, text: plain(body)});
        continue;
      }
      const opposed = parseOpposed(body);
      if (opposed) {
        if (opposed.dice === null && dice !== null) opposed.dice = dice;
        out.opposed.push({...opposed, cost});
        continue;
      }
      const name = plain(body).split(':')[0].trim();
      out.powers.push({name, cost, text: plain(body)});
      continue;
    }
    // trait lines: "<strong>Name</strong>: text"
    const strong = block.match(/<(strong|b)>(.*?)<\/\1>\s*:?\s*(.*)$/is);
    if (strong) {
      const name = plain(strong[2].replace(LINK_RE, ' ')).replace(/\s*:\s*$/, '').replace(/\s+\)/g, ')');
      // a link in the text keeps its label: "Typischer Umgebungseffekt: @UUID[…]{Horde} (Jz Wölfe)"
      const rest = plain(strong[3].replace(LINK_LABEL_RE, ' $1 ').replace(LINK_RE, ' '));
      if (name && rest && !/^(eigenschaften|handlungskräfte|beutegut|traits|action powers|loot)$/i.test(name)) {
        out.traits.push(parseTrait(name, rest));
      }
    }
  }
  return out;
}

/** Number of actions an attack costs ("NN" → 2) and which pools it may use. */
export function parseCost(cost) {
  const c = String(cost ?? '').toUpperCase();
  const melee = (c.match(/N/g) ?? []).length;
  const ranged = (c.match(/F/g) ?? []).length;
  if (c.includes('|') || c.includes('/')) return {melee: Math.max(melee, 0), ranged: Math.max(ranged, 0), either: true};
  return {melee, ranged, either: false};
}

/* -------------------------------------------- */
/*  Summonings and transformations              */
/* -------------------------------------------- */

/** "Hetzender SchemenBdR2" → "Hetzender Schemen": the books mark a creature's source with letters stuck to its name. */
const cleanCreature = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().replace(/(?<=[a-zäöüß])(?:BdR\s?2?|MMO|WDH|HZO)$/, '').trim();

/**
 * The creatures a summoning lists, e.g. "Werwolf-Welpe (Bande 1, 3 für 1 Hex), Wolf (Bande 2, 2 für 1 Hex)",
 * "7|8: Hetzender SchemenBdR2 (3 für 1 Hex)", "Todesschwinge, Bande 2, 2 für 1 Hex", "Schlickknecht (2 für 3 Lep)".
 * @returns {{name: string, level: number|null, count: number, cost: number, unit: 'hex'|'lep', dice: string|null}[]}
 */
export function parseSummons(text) {
  const out = [];
  const re = /([^,;:()|{}\[\]]+?)\s*[(,]\s*(?:Bande\s*(\d)(?:\s*bzw\.\s*\d)?\s*,\s*)?(?:je\s+)?(\d+)(?:\s*bzw\.\s*\d+)?\s+für\s+(\d+)\s+(?:(Elixierwürfel|Blutwürfel)\s+)?(Hex|Lep)/gi;
  for (const m of decodeEntities(String(text ?? '')).matchAll(re)) {
    const name = cleanCreature(m[1]);
    if (!name || /^\d+$/.test(name)) continue;
    out.push({
      name, level: m[2] ? Number(m[2]) : null, count: Number(m[3]), cost: Number(m[4]),
      unit: /lep/i.test(m[6]) ? 'lep' : 'hex', dice: m[5] ? (/elixier/i.test(m[5]) ? 'elixir' : 'blood') : null
    });
  }
  return out;
}

/** The forms a creature's name may take between a stat block and a compendium: as written, then singular and plural guesses. */
export function nameForms(name) {
  const n = cleanCreature(name);
  const out = [n];
  for (const end of ['en', 'n', 'e', 's']) if (n.length > end.length + 3 && n.endsWith(end)) out.push(n.slice(0, -end.length));
  for (const end of ['n', 'en', 'e']) out.push(n + end);
  return [...new Set(out)];
}

const SHAPE_ATTRIBUTES = {kkr: 'strength', ath: 'athletics', ges: 'dexterity', sin: 'perception', wis: 'knowledge', wil: 'willpower'};

/**
 * What a transformation changes, as far as its text gives numbers: "Kkr +4, Ath +1, Ges –1, Ini +2, Pw 2 (Fell); …".
 * @returns {{attributes: {key: string, delta: number}[], ini: number, armor: {set?: number, delta?: number}|null}}
 */
export function parseShape(text) {
  const src = decodeEntities(String(text ?? ''));
  const sign = (s) => (/[−–-]/.test(s) ? -1 : 1);
  const attributes = [];
  for (const m of src.matchAll(/\b(Kkr|Ath|Ges|Wil|Wis|Sin)\s*([+−–-])\s*(\d+)/gi)) {
    const key = SHAPE_ATTRIBUTES[m[1].toLowerCase()];
    if (!attributes.some((a) => a.key === key)) attributes.push({key, delta: sign(m[2]) * Number(m[3])});
  }
  const ini = src.match(/\bIni\s*([+−–-])\s*(\d+)/i);
  const pw = src.match(/\bPw\s*([+−–-])?\s*(\d+)/i);
  return {
    attributes, ini: ini ? sign(ini[1]) * Number(ini[2]) : 0,
    armor: pw ? (pw[1] ? {delta: sign(pw[1]) * Number(pw[2])} : {set: Number(pw[2])}) : null
  };
}

/** "Stepan, Werratte (Menschengestalt)" → ["Stepan, Werratte", "Menschengestalt"]; null for a name without a shape. */
export function shapeOfName(name) {
  const m = String(name ?? '').match(/^(.*\S)\s*\(([^()]*gestalt)\)\s*$/i);
  return m ? [m[1].trim(), m[2].trim()] : null;
}
