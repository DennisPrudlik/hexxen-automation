/**
 * HeXXen 1733 – Automation
 * Pure rules logic. No Foundry globals in this file, so it can be unit-tested with plain node.
 */

/** Persistent influences. `legacyKey` is the hunter resource key, `path` the NPC data path. */
export const INFLUENCES = {
  outerDamage: {key: 'outerDamage', legacyKey: 'odmg', damaging: true, npc: true},
  innerDamage: {key: 'innerDamage', legacyKey: 'idmg', damaging: true, npc: true},
  penaltyLevel: {key: 'penaltyLevel', legacyKey: 'mdmg', damaging: false, npc: true},
  impediment: {key: 'impediment', legacyKey: 'ldmg', damaging: false, npc: false}
};

/** Damage categories. Hunter damage flavours (fire, cold, …) behave like `normal` unless a script says otherwise. */
export const DAMAGE = {
  normal: {armor: true, buffer: true},
  pain: {armor: false, buffer: true},
  mind: {armor: false, buffer: false}
};

/** Resource theft effects → hunter resource keys. */
export const RESOURCE_THEFT = {
  weakness: ['coups'],
  soulTheft: ['ideen'],
  lifeTheft: ['coups', 'ideen'],
  ambitionTheft: ['ambition'],
  blessingsTheft: ['segnungen'],
  essenceTheft: ['quintessenz'],
  rageTheft: ['rage']
};

export const HUNTER_LEP_MIN = -11;
export const BUFFER_MAX = 10;
export const MAX_ATTACKS_PER_ROUND = 3;

const int = (v, fallback = 0) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Normalise the many ways a damage type is written (system keys, book abbreviations). */
export function normalizeDamageType(type) {
  const t = String(type ?? '').trim().toLowerCase();
  if (['sc', 'pain', 'paindamage', 'schmerzschaden'].includes(t)) return 'pain';
  if (['ge', 'mind', 'minddamage', 'geistschaden'].includes(t)) return 'mind';
  return 'normal';
}

/**
 * A mob attack has fixed successes; every two penalty levels remove one of them.
 */
export function mobSuccesses(base, penaltyLevels = 0) {
  return Math.max(0, int(base) - Math.floor(int(penaltyLevels) / 2));
}

/** Net successes after a defensive reaction. */
export function netSuccesses(attack, defense = 0) {
  return Math.max(0, int(attack) - Math.max(0, int(defense)));
}

/**
 * How many levels / points a success-based effect yields.
 * @param {object} effect   normalised effect ({value, per, successBased, onLepLoss})
 * @param {number} net      net attack successes
 * @param {boolean} lepLoss did the attack get through the armour?
 */
export function effectAmount(effect, net, lepLoss) {
  if (effect.onLepLoss && !lepLoss) return 0;
  const value = Math.max(0, int(effect.value, 1));
  if (effect.successBased === false) return net > 0 ? value : 0;
  const per = Math.max(1, int(effect.per, 1));
  return Math.floor(int(net) / per) * value;
}

/**
 * Damage of one attack before it is applied to life points.
 * @returns {{hit:boolean, gross:number, armorUsed:number, reduced:number, final:number}}
 */
export function computeDamage({net, baseDamage = 0, damageType = 'normal', armor = 0, armorPenetration = 0,
                                bonusDamage = 0, reduction = 0}) {
  net = int(net);
  if (net < 1) return {hit: false, gross: 0, armorUsed: 0, reduced: 0, final: 0};
  const type = DAMAGE[normalizeDamageType(damageType)];
  const gross = Math.max(0, int(baseDamage) + net + int(bonusDamage));
  const armorUsed = type.armor ? Math.max(0, int(armor) - Math.max(0, int(armorPenetration))) : 0;
  const reduced = Math.max(0, int(reduction));
  const final = Math.max(0, gross - armorUsed - reduced);
  return {hit: true, gross, armorUsed, reduced, final};
}

/**
 * Apply damage points to a hunter. Buffer life points soak normal and pain damage first; mind damage ignores them.
 * Life points cannot drop below -11 (critically wounded). Dropping below 0 wipes the buffer – unless `deepBuffer`
 * is set (Letztes Aufbäumen): then the buffer keeps soaking below 0 and stays.
 */
export function damageHunter({lep, buffer = 0, amount, damageType = 'normal', useBuffer = true, deepBuffer = false}) {
  lep = int(lep);
  buffer = Math.max(0, int(buffer));
  amount = Math.max(0, int(amount));
  const type = DAMAGE[normalizeDamageType(damageType)];
  let bufferLost = 0;
  if (useBuffer && type.buffer && (lep >= 0 || deepBuffer) && buffer > 0) {
    bufferLost = Math.min(buffer, amount);
  }
  const lepLost = amount - bufferLost;
  let newLep = Math.max(HUNTER_LEP_MIN, lep - lepLost);
  let newBuffer = buffer - bufferLost;
  if (newLep < 0 && !deepBuffer) newBuffer = 0;
  return {
    lep: newLep,
    buffer: newBuffer,
    lepLost: lep - newLep,
    bufferLost,
    absorbed: bufferLost,
    status: hunterStatus(newLep)
  };
}

export function hunterStatus(lep) {
  lep = int(lep);
  if (lep <= HUNTER_LEP_MIN) return 'critical';
  if (lep < 0) return 'wounded';
  return 'ok';
}

/** Apply damage points to an NPC, tracked as wounds against a maximum. */
export function damageNpc({wound = 0, max, amount}) {
  wound = Math.max(0, int(wound));
  max = Math.max(0, int(max));
  const newWound = clamp(wound + Math.max(0, int(amount)), 0, max);
  return {wound: newWound, value: max - newWound, lepLost: newWound - wound, defeated: max > 0 && newWound >= max};
}

/** Heal an NPC (blood healing and the like). */
export function healNpc({wound = 0, amount}) {
  const newWound = Math.max(0, int(wound) - Math.max(0, int(amount)));
  return {wound: newWound, healed: int(wound) - newWound};
}

/**
 * New level of a persistent influence. Paralysis on hunters is capped by the action points their armour allows.
 */
export function influenceLevel({type, current = 0, delta, maxAp = 5, isHunter = true}) {
  if (!INFLUENCES[type]) return int(current);
  if (type === 'impediment' && !isHunter) return 0;
  const cap = type === 'impediment' ? clamp(int(maxAp, 5), 0, 5) : 5;
  return clamp(int(current) + int(delta), 0, cap);
}

/** Pain damage at Ini 0: two points per level of outer and inner damage, added together. */
export function ini0Damage(outer = 0, inner = 0) {
  return 2 * (Math.max(0, int(outer)) + Math.max(0, int(inner)));
}

/**
 * Remove up to `amount` influence levels from an NPC, outer and inner damage first (they hurt most).
 * A curse or poison can lock an influence or make its levels cost more than one symbol each.
 * @returns {{levels:object, removed:object}}
 */
export function reduceNpcInfluences(levels, amount, {locked = [], cost = {}} = {}) {
  const out = {...levels};
  const removed = {};
  let left = Math.max(0, int(amount));
  for (const key of ['outerDamage', 'innerDamage', 'penaltyLevel']) {
    // `locked`: an influence that cannot be shed at all; `cost`: symbols it takes to shed one level of it
    if (locked.includes(key)) continue;
    const per = Math.max(1, int(cost[key], 1));
    const take = Math.min(Math.floor(left / per), Math.max(0, int(out[key])));
    if (take > 0) {
      out[key] = int(out[key]) - take;
      removed[key] = take;
      left -= take * per;
    }
  }
  return {levels: out, removed};
}

/**
 * Evaluate the little formulas used in NPC stat blocks: "Jz + 2", "Jz x 15", "Jz", "3", "Jz / 2", "2 x Jz - 1".
 * Jz is the number of hunters in the fight. Returns null when the text is not such a formula.
 */
export function evalHunterFormula(text, hunters = 1) {
  if (text === null || text === undefined) return null;
  let s = String(text).replace(/[−–—]/g, '-').replace(/[×xX*]/g, '*').replace(/[÷:]/g, '/').replace(/,/g, '.');
  s = s.replace(/\bJ(?:z|ägerzahl)\b/gi, String(Math.max(0, int(hunters, 1))));
  s = s.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(s) || !/[0-9]/.test(s)) return null;
  const tokens = s.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens || tokens.join('') !== s) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const factor = () => {
    const t = next();
    if (t === '(') {
      const v = expr();
      if (next() !== ')') throw new Error('paren');
      return v;
    }
    if (t === '-') return -factor();
    if (t === '+') return factor();
    const v = Number(t);
    if (!Number.isFinite(v)) throw new Error('number');
    return v;
  };
  const term = () => {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = next();
      const r = factor();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const expr = () => {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = next();
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = expr();
    if (pos !== tokens.length || !Number.isFinite(v)) return null;
    return Math.max(0, Math.floor(v));
  } catch (e) {
    return null;
  }
}

/**
 * Resolve one attack against one target. Everything that needs dice is passed in already rolled.
 *
 * @param {object} attack  {successes, baseDamage, damageType, ranged, effects[], attackerHex, mobCount}
 * @param {object} target  {isHunter, armor, lep, buffer, wound, maxLep, availableAp, maxAp, influences{}, resources{},
 *                          reduction (flat, already picked for melee/ranged), immunities[]}
 * @param {object} opts    {defense, extraDice: {<effect index>: number}, bonusDamage, mobAllies}
 * @returns {object} a plain description of what happens; nothing is applied here
 */
export function resolveAttack(attack, target, opts = {}) {
  const net = netSuccesses(attack.successes, opts.defense ?? 0);
  const effects = attack.effects ?? [];
  const notes = [];
  const result = {
    net, attackSuccesses: int(attack.successes), defenseSuccesses: Math.max(0, int(opts.defense ?? 0)),
    hit: net > 0, damage: null, target: null, influences: {}, resources: {}, attacker: {heal: 0, hex: 0},
    conditions: [], notes, lepLoss: false, extraDamage: 0
  };
  if (!result.hit) return result;

  // --- modifiers that change the damage before armour
  let armorPenetration = 0;
  let bonusDamage = int(opts.bonusDamage);
  effects.forEach((e) => {
    switch (e.type) {
      case 'armorPenetration':
        armorPenetration += Math.max(0, int(e.value, 1));
        break;
      case 'ap0Boost':
        if (target.isHunter && int(target.availableAp) <= 0) bonusDamage += Math.max(0, int(e.value, 1));
        break;
      case 'hexCharge':
        bonusDamage += clamp(int(attack.attackerHex), 0, int(e.max, 5));
        break;
      case 'mobAlly':
        bonusDamage += clamp(Math.floor(int(opts.mobAllies ?? attack.mobCount) / Math.max(1, int(e.per ?? e.value, 1))), 0, int(e.max, 5));
        break;
      case 'exploitWeakness': {
        const lvl = int(target.influences?.[e.influence]);
        if (lvl > 0) bonusDamage += lvl * Math.max(1, int(e.value, 1));
        break;
      }
      default:
        break;
    }
  });

  const dmg = computeDamage({
    net, baseDamage: attack.baseDamage, damageType: attack.damageType, armor: target.armor,
    armorPenetration, bonusDamage, reduction: target.reduction
  });
  result.damage = dmg;
  // "Lep loss" means the attack got through the armour; hitting buffer life points counts.
  result.lepLoss = dmg.final > 0;

  // --- additional damage dice (rolled by the caller)
  let extra = 0;
  effects.forEach((e, i) => {
    if (e.type !== 'additionalDamage') return;
    if (e.onLepLoss && !result.lepLoss) return;
    extra += Math.max(0, int(opts.extraDice?.[i]));
  });
  result.extraDamage = extra;
  const total = dmg.final + extra;
  if (extra > 0) result.lepLoss = true;

  // --- life points
  if (target.isHunter) {
    result.target = damageHunter({lep: target.lep, buffer: target.buffer, amount: total, damageType: attack.damageType, deepBuffer: !!target.deepBuffer});
  } else {
    result.target = damageNpc({wound: target.wound, max: target.maxLep, amount: total});
  }
  result.total = total;

  // --- success based riders
  const immune = new Set(target.immunities ?? []);
  effects.forEach((e) => {
    if (INFLUENCES[e.type]) {
      const amount = effectAmount(e, net, result.lepLoss);
      if (amount < 1) return;
      if (immune.has(e.type)) {
        notes.push({key: 'immune', type: e.type});
        return;
      }
      if (e.type === 'impediment' && !target.isHunter) return;
      const before = int(result.influences[e.type]?.to ?? target.influences?.[e.type]);
      const to = influenceLevel({type: e.type, current: before, delta: amount, maxAp: target.maxAp, isHunter: target.isHunter});
      result.influences[e.type] = {from: int(target.influences?.[e.type]), to, gained: to - int(target.influences?.[e.type])};
      for (const name of conditionNames(e.condition)) result.conditions.push({name, influence: e.type});
    } else if (RESOURCE_THEFT[e.type]) {
      if (!target.isHunter) return;
      const amount = effectAmount(e, net, result.lepLoss);
      if (amount < 1) return;
      for (const key of RESOURCE_THEFT[e.type]) {
        const from = int(result.resources[key]?.to ?? target.resources?.[key]);
        const to = Math.max(0, from - amount);
        result.resources[key] = {from: int(target.resources?.[key]), to, lost: int(target.resources?.[key]) - to};
      }
    } else if (e.type === 'bloodHealing') {
      result.attacker.heal += effectAmount(e, net, result.lepLoss);
    } else if (e.type === 'arcaneRefresh') {
      if (result.lepLoss || !e.onLepLoss) result.attacker.hex += Math.max(0, int(e.value, 1));
    } else if (e.type === 'shove') {
      notes.push({key: 'shove'});
    } else if (e.type === 'cooldown') {
      notes.push({key: 'cooldown', value: int(e.value, 1)});
    } else if (e.type === 'multiHits') {
      notes.push({key: 'multiHits', value: int(e.value, 1)});
    } else if (e.type === 'mobEnemy') {
      notes.push({key: 'mobEnemy', value: int(e.per ?? e.value, 1)});
    } else if (e.type === 'custom' || e.type === 'adaptation') {
      notes.push({key: 'text', text: e.text ?? e.name ?? ''});
    }
  });
  return result;
}

/**
 * Resolve a comparative power (NPC dice against a hunter skill): every success of difference triggers the effects.
 * @param {object} power  {successes, effects:[{type, value, per, condition}]} (a single `effect` is accepted too)
 * @param {object} target same shape as in resolveAttack
 * @param {number} defense successes of the hunter's skill roll
 */
export function resolveOpposed(power, target, defense = 0) {
  const net = netSuccesses(power.successes, defense);
  const effects = power.effects?.length ? power.effects : (power.effect ? [power.effect] : []);
  const out = {
    net, attackSuccesses: int(power.successes), defenseSuccesses: Math.max(0, int(defense)), hit: net > 0,
    damage: {hit: net > 0, gross: 0, armorUsed: 0, reduced: 0, final: 0}, target: null, influences: {}, resources: {},
    attacker: {heal: 0, hex: 0}, conditions: [], notes: [], lepLoss: false, extraDamage: 0, total: 0, damageType: null
  };
  if (!out.hit) return out;
  const immune = new Set(target.immunities ?? []);
  let lep = target.lep;
  let buffer = target.buffer;
  let wound = target.wound;
  let bufferLost = 0;
  let armoured = false;
  const late = [];
  for (const effect of effects) {
    if (effect.perLepLost) {
      late.push(effect);
      continue;
    }
    let amount = effectAmount({value: effect.value, per: effect.per, successBased: effect.successBased !== false}, net, true);
    if (effect.perResource) amount = Math.max(0, int(effect.value, 1)) * Math.max(0, int(target.resources?.[effect.perResource]));
    if (effect.type === 'pain' && int(target.painArmor) > 0 && !armoured) {
      // a reaction turned this pain damage into ordinary damage: armour counts once
      armoured = true;
      amount = Math.max(0, amount - int(target.painArmor));
    }
    if (effect.type === 'pain' || effect.type === 'mind') {
      // direct damage: armour does not apply, no base damage and no extra "+ successes"
      if (amount < 1) continue;
      out.total += amount;
      out.damageType = effect.type;
      if (target.isHunter) {
        const r = damageHunter({lep, buffer, amount, damageType: effect.type, deepBuffer: !!target.deepBuffer});
        bufferLost += r.bufferLost;
        lep = r.lep;
        buffer = r.buffer;
      } else {
        wound = damageNpc({wound, max: target.maxLep, amount}).wound;
      }
    } else if (INFLUENCES[effect.type]) {
      if (amount < 1) continue;
      if (immune.has(effect.type)) {
        out.notes.push({key: 'immune', type: effect.type});
        continue;
      }
      if (effect.type === 'impediment' && !target.isHunter) continue;
      const from = int(target.influences?.[effect.type]);
      const current = int(out.influences[effect.type]?.to ?? from);
      const to = influenceLevel({type: effect.type, current, delta: amount, maxAp: target.maxAp, isHunter: target.isHunter});
      out.influences[effect.type] = {from, to, gained: to - from};
      for (const name of conditionNames(effect.condition)) out.conditions.push({name, influence: effect.type});
    } else if (effect.type === 'ap') {
      if (target.isHunter && amount > 0) out.apLost = (out.apLost ?? 0) + amount;
    } else if (RESOURCE_THEFT[effect.type]) {
      if (!target.isHunter || amount < 1) continue;
      for (const key of RESOURCE_THEFT[effect.type]) {
        const from = int(target.resources?.[key]);
        const current = int(out.resources[key]?.to ?? from);
        const to = Math.max(0, current - amount);
        out.resources[key] = {from, to, lost: from - to};
      }
    } else if (effect.text) {
      out.notes.push({key: 'text', text: effect.text});
    }
  }
  // "−1 Ambition for every 2 life points lost": counted once all damage of the power is known
  for (const effect of late) {
    if (!target.isHunter || !RESOURCE_THEFT[effect.type]) continue;
    const lost = (int(target.lep) - int(lep)) + bufferLost;
    const amount = Math.floor(lost / Math.max(1, int(effect.perLepLost, 1))) * Math.max(0, int(effect.value, 1));
    if (amount < 1) continue;
    for (const key of RESOURCE_THEFT[effect.type]) {
      const from = int(target.resources?.[key]);
      const current = int(out.resources[key]?.to ?? from);
      const to = Math.max(0, current - amount);
      out.resources[key] = {from, to, lost: from - to};
    }
  }
  out.damage.gross = out.total;
  out.damage.final = out.total;
  out.lepLoss = out.total > 0;
  if (target.isHunter) {
    out.target = {lep, buffer, lepLost: int(target.lep) - lep, bufferLost, absorbed: bufferLost, status: hunterStatus(lep)};
  } else {
    const max = Math.max(0, int(target.maxLep));
    out.target = {wound, value: max - wound, lepLost: wound - Math.max(0, int(target.wound)), defeated: max > 0 && wound >= max};
  }
  return out;
}

/** "Furcht, Verzauberung" → ['Furcht', 'Verzauberung'] */
export function conditionNames(text) {
  return String(text ?? '').split(',').map((c) => c.trim()).filter(Boolean);
}
