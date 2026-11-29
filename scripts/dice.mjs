/**
 * Dice helpers. The special dice are rolled as plain d6 and read through their printed faces, so this file does
 * not depend on the internals of the system's roll classes.
 */
const BLOOD = [0, 1, 1, 2, 2, 3];
const ELIXIR = [1, 2, 3, 4, 5, 3];

async function d6(count) {
  count = Math.max(0, Math.trunc(Number(count) || 0));
  if (!count) return [];
  try {
    const roll = new Roll(`${count}d6`);
    await roll.evaluate();
    const faces = roll.dice[0]?.results.map((r) => r.result) ?? [];
    if (faces.length === count) return faces;
  } catch (e) { /* fall through */ }
  return Array.from({length: count}, () => 1 + Math.floor(Math.random() * 6));
}

/** Blood dice: 0–3 drops per die. */
export async function bloodDice(count = 1) {
  return (await d6(count)).reduce((sum, f) => sum + BLOOD[f - 1], 0);
}

/** Elixir dice: 1–5, the 3 is printed twice. */
export async function elixirDice(count = 1) {
  return (await d6(count)).reduce((sum, f) => sum + ELIXIR[f - 1], 0);
}

/** One HeXXen die read by its symbol: two raven faces, one esprit star, three blank. */
export async function hexxenDie() {
  const [face] = await d6(1);
  return face <= 2 ? 'raven' : (face === 3 ? 'esprit' : 'blank');
}

/** A pool of HeXXen dice rolled without a sheet (a built-in gun): two esprit stars make one success. */
export async function hexxenPool(count) {
  const faces = await d6(count);
  const esprit = faces.filter((f) => f === 3).length;
  return {successes: faces.filter((f) => f <= 2).length + Math.floor(esprit / 2), esprit};
}

/** Janus dice rolled as a penalty: three of six faces cancel one success each. */
export async function janusPenalty(count = 1) {
  return (await d6(count)).reduce((sum, f) => sum + (f >= 4 ? 1 : 0), 0);
}

/** Janus dice rolled as a bonus: three of six faces add one success each. */
export async function janusBonus(count = 1) {
  return (await d6(count)).reduce((sum, f) => sum + (f >= 4 ? 1 : 0), 0);
}

/** Successes from the faces, for rolls the system has not prepared yet. Half the esprit stars count. */
function successesFromFaces(roll, factor = 0.5) {
  let success = 0;
  let esprit = 0;
  for (const die of roll.dice ?? []) {
    const denomination = die.constructor?.DENOMINATION;
    for (const r of die.results ?? []) {
      const f = r.result;
      if (denomination === 'hh') {
        if (f >= 5) success++;
        else if (f === 1) esprit++;
      } else if (denomination === 'hg' || denomination === 'hj') {
        if (f >= 4) success++;
      } else if (denomination === 'hm') {
        if (f >= 4) success--;
      } else if (denomination === 'hs') {
        if (f === 6) success += 2;
        else if (f >= 4) success++;
        else if (f <= 2) esprit++;
      }
    }
  }
  return success + Math.floor(esprit * factor);
}

/** The HeXXen dice of a roll by what they show (for rerolls): ravens, esprit stars, blank faces. */
export function facesOf(roll) {
  const faces = {raven: 0, esprit: 0, blank: 0};
  for (const die of roll?.dice ?? []) {
    if (die.constructor?.DENOMINATION !== 'hh') continue;
    for (const r of die.results ?? []) faces[r.result >= 5 ? 'raven' : (r.result === 1 ? 'esprit' : 'blank')] += 1;
  }
  return faces;
}

/** Esprit stars shown by the roll. */
export function espritOf(roll) {
  let esprit = 0;
  for (const die of roll?.dice ?? []) {
    const denomination = die.constructor?.DENOMINATION;
    for (const r of die.results ?? []) {
      if (denomination === 'hh' && r.result === 1) esprit++;
      else if (denomination === 'hs' && r.result <= 2) esprit++;
    }
  }
  return esprit;
}

/**
 * Successes of a roll. Normally two esprit stars make one success (factor 0.5, as on the system's roll card);
 * esprit powers let every star count (factor 1).
 */
export function successesOf(roll, factor = 0.5) {
  if (!roll) return 0;
  let value = null;
  try {
    if (typeof roll.getSuccess === 'function') value = roll.getSuccess(factor);
  } catch (e) {
    value = null;
  }
  if (!Number.isFinite(value)) value = successesFromFaces(roll, factor);
  return Math.max(0, Math.trunc(value) || 0);
}
