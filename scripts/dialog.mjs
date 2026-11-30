/**
 * Integration with the system's roll dialogs.
 *
 * Powers can add automatic bonus dice to a roll (rollBonus) and offer options to tick before rolling (options),
 * e.g. "sacrifice 1 Coup before the attack". What was chosen is remembered for a moment and attached to the roll's
 * chat message, where the rest of the workflow picks it up.
 */
import {DE, t, esc, warn} from './const.mjs';
import {isHunter} from './actor-io.mjs';
import {collect} from './scripting.mjs';
import {kpSurcharge, lockedResource} from './effects.mjs';
import {displayName} from './translate.mjs';
import {saddleDodgePending} from './riding.mjs';

const pending = new Map();
const PENDING_MS = 20000;

function modeOf(app) {
  const skill = app.skill;
  if (!skill) return 'attribute';
  if (skill.name === 'Akrobatik' && saddleDodgePending(app.actor)) return 'dodge';
  if (skill.system?.type !== 'weapon') return 'skill';
  if (skill.name === DE.dodge) return 'dodge';
  if (app.rollOptions?.isParry?.checked) return 'parry';
  return 'attack';
}

function firstTarget() {
  const token = [...(game.user?.targets ?? [])][0];
  return token?.actor ?? null;
}

function stateOf(app) {
  app._hxa ??= {options: {}, bonus: 0, notes: []};
  return app._hxa;
}

function argsFor(app) {
  const state = stateOf(app);
  const dom = (name) => app._hxaRoot?.isConnected ? app._hxaRoot.querySelector(`input[name="${name}"]`) : null;
  const mode = modeOf(app);
  return {
    skill: app.skill ?? null,
    skillName: app.skill?.name ?? null,
    mode,
    focused: !!(dom('checkedResource')?.checked ?? app.formData?.checkedResource),
    insidious: mode === 'attack' && !!(dom('useInsidiousAttack')?.checked ?? app.rollOptions?.useInsidiousAttack?.checked),
    target: firstTarget(),
    chosen: state.options
  };
}

/** Sum of the automatic bonuses, with one note per source. */
function computeBonus(app) {
  const state = stateOf(app);
  const actor = app.actor;
  state.notes = [];
  let total = 0;
  if (!actor || !isHunter(actor)) return 0;
  for (const {power, value} of collect('rollBonus', actor, argsFor(app))) {
    const bonus = typeof value === 'number' ? value : Number(value.bonus) || 0;
    if (!bonus) continue;
    total += bonus;
    state.notes.push(`${displayName(power)} ${bonus > 0 ? '+' : ''}${bonus}`);
  }
  state.bonus = total;
  return total;
}

function availableOptions(app) {
  const actor = app.actor;
  if (!actor || !isHunter(actor)) return [];
  const out = [];
  for (const {power, value} of collect('options', actor, argsFor(app))) {
    for (const opt of Array.isArray(value) ? value : [value]) {
      // a resource under a curse cannot be spent
      if (Object.entries(opt.cost ?? {}).some(([key, n]) => n > 0 && lockedResource(actor, key))) continue;
      out.push({power, id: opt.id ?? power, label: opt.label ?? displayName(power), cost: opt.cost ?? {}, max: opt.max ?? 1, hint: opt.hint ?? ''});
    }
  }
  return out;
}

function costText(cost) {
  const parts = [];
  for (const [key, n] of Object.entries(cost ?? {})) {
    if (!n) continue;
    parts.push(`${key === 'ap' ? 'AP' : t(`resource.${key}`)} ${n}`);
  }
  return parts.join(', ');
}

function inject(app, root) {
  const form = root.querySelector('form') ?? root.querySelector('.window-content');
  if (!form) return;
  form.querySelector('.hxa-dialog')?.remove();
  const state = stateOf(app);
  const options = availableOptions(app);
  state.available = options;
  if (!options.length && !state.notes.length) return;
  const box = document.createElement('fieldset');
  box.className = 'hxa-dialog hxa-notranslate';
  let html = `<legend>${t('dialog.legend')}</legend>`;
  if (state.notes.length) html += `<div class="hxa-dim">${t('dialog.auto')}: ${state.notes.map(esc).join(' · ')}</div>`;
  for (const opt of options) {
    const count = Number(state.options[opt.id]) || 0;
    const cost = costText(opt.cost);
    const label = `${esc(displayName(opt.label))}${cost ? ` <span class="hxa-dim">(${esc(cost)})</span>` : ''}`;
    if (opt.max > 1) {
      html += `<label class="hxa-option"><input type="number" min="0" max="${opt.max}" step="1" value="${count}" data-hxa-option="${esc(opt.id)}"> ${label}</label>`;
    } else {
      html += `<label class="hxa-option"><input type="checkbox" ${count ? 'checked' : ''} data-hxa-option="${esc(opt.id)}"> ${label}</label>`;
    }
    if (opt.hint) html += `<div class="hxa-dim hxa-option-hint">${esc(opt.hint)}</div>`;
  }
  box.innerHTML = html;
  box.querySelectorAll('[data-hxa-option]').forEach((input) => {
    // keep these inputs out of the system's own form handling
    input.addEventListener('change', (event) => {
      event.stopPropagation();
      const id = input.dataset.hxaOption;
      const value = input.type === 'checkbox' ? (input.checked ? 1 : 0) : Math.max(0, Math.min(Number(input.max) || 1, Number(input.value) || 0));
      if (value) state.options[id] = value;
      else delete state.options[id];
      app.render();
    });
    input.addEventListener('input', (event) => event.stopPropagation());
  });
  const submit = form.querySelector('button[data-action="submitDialog"]');
  if (submit?.parentElement) submit.parentElement.insertBefore(box, submit);
  else form.append(box);
}

function remember(app) {
  const actor = app.actor;
  if (!actor) return;
  const state = stateOf(app);
  const args = argsFor(app);
  const chosen = {};
  const costs = {};
  for (const opt of state.available ?? []) {
    const count = Number(state.options[opt.id]) || 0;
    if (!count) continue;
    chosen[opt.id] = count;
    for (const [key, n] of Object.entries(opt.cost ?? {})) costs[key] = (costs[key] ?? 0) + (n + (key === 'kp' && n > 0 ? kpSurcharge() : 0)) * count;
  }
  pending.set(actor.uuid, {
    time: Date.now(), skillId: app.skill?.id ?? null, mode: args.mode, focused: args.focused, insidious: args.insidious,
    options: chosen, costs, bonus: state.bonus, bonusNotes: [...state.notes], targetUuid: args.target?.uuid ?? null,
    apCost: Number(app.usedAp ?? app.skill?.system?.ap) || 0
  });
}

/** What was chosen in the dialog for the roll that is being posted right now (used once). */
export function takePending(actorUuid, skillId) {
  const entry = pending.get(actorUuid);
  if (!entry) return null;
  pending.delete(actorUuid);
  if (Date.now() - entry.time > PENDING_MS) return null;
  if (skillId && entry.skillId && entry.skillId !== skillId) return null;
  return entry;
}

function onRender(app, element) {
  try {
    if (!app?.actor || !app?.rollOptions || typeof app._calculateJanusDiceAmount !== 'function') return;
    const root = element instanceof HTMLElement ? element : element?.[0];
    if (!root) return;
    app._hxaRoot = root;
    if (!app._hxaWrapped) {
      app._hxaWrapped = true;
      const original = app._calculateJanusDiceAmount.bind(app);
      app._calculateJanusDiceAmount = function () {
        try {
          this.janusDiceAmount += computeBonus(app);
        } catch (e) {
          warn('roll bonus failed', e);
        }
        return original();
      };
      // the first calculation happened before the wrapper existed
      if (computeBonus(app) !== 0) {
        app.render();
        return;
      }
    }
    inject(app, root);
    const submit = root.querySelector('button[data-action="submitDialog"]');
    if (submit && !submit.dataset.hxaBound) {
      submit.dataset.hxaBound = '1';
      submit.addEventListener('click', () => remember(app), {capture: true});
    }
  } catch (e) {
    warn('dialog integration failed', e);
  }
}

export function registerDialogHooks() {
  Hooks.on('renderApplicationV2', onRender);
}
