/** Chat cards and their buttons. */
import {MODULE_ID, SOCKET, DE, setting, t, esc, isActiveGM, skillNames} from './const.mjs';
import {isHunter, actorLabel, defenseOptions} from './actor-io.mjs';
import {displayName} from './translate.mjs';
import {handleAction, currentTargets} from './workflow.mjs';
import {decorateMoneyCard} from './money.mjs';
import {decorateDowntimeCard} from './downtime.mjs';
import {decorateTollCard} from './afflictions.mjs';
import {mountedState, markSaddleDodge} from './riding.mjs';

const flag = (message) => message?.flags?.[MODULE_ID] ?? {};
const TYPE_KEYS = {normal: 'damage.normal', pain: 'damage.pain', mind: 'damage.mind'};
const RESOURCE_KEYS = {coups: 'resource.coups', ideen: 'resource.ideen', ambition: 'resource.ambition', segnungen: 'resource.segnungen', quintessenz: 'resource.quintessenz', rage: 'resource.rage'};

/** Send a request to the GM (or run it right away when this client is the active GM). */
export function request(action, data = {}) {
  if (isActiveGM()) return handleAction(action, data, game.user.id);
  if (!game.users.activeGM) {
    ui.notifications.warn(t('warn.noGM'));
    return null;
  }
  game.socket.emit(SOCKET, {action, data, userId: game.user.id});
  return null;
}

export function registerSocket() {
  game.socket.on(SOCKET, (payload) => {
    if (!payload?.action) return;
    handleAction(payload.action, payload.data ?? {}, payload.userId);
  });
}

function effectList(ctx) {
  const lines = (ctx.effects ?? []).map((e) => `<li>${esc(e.text ?? e.type)}</li>`);
  if (ctx.kind === 'opposed' && ctx.effect?.text) lines.push(`<li>${esc(ctx.effect.text)}</li>`);
  return lines.length ? `<ul class="hxa-effects">${lines.join('')}</ul>` : '';
}

function damageTypeLabel(type) {
  return type && type !== 'normal' ? ` (${t(TYPE_KEYS[type] ?? 'damage.normal')})` : '';
}

export function promptCard({prompt, attacker, targetActor}) {
  const ctx = prompt.ctx;
  const head = `<header><i class="fas fa-shield-halved"></i> ${esc(actorLabel(attacker))} <i class="fas fa-arrow-right"></i> ${esc(actorLabel(targetActor))}</header>`;
  if (prompt.kind === 'opposed') {
    return `<div class="hxa-card hxa-prompt">${head}
      <p><strong>${esc(displayName(ctx.name))}</strong>: ${t('card.opposedIntro', {successes: ctx.successes, skill: esc(displayName(ctx.skill))})}</p>
      ${effectList(ctx)}
      <div class="hxa-buttons">
        <button type="button" data-hxa="opposed"><i class="fas fa-dice"></i> ${t('button.rollSkill', {skill: esc(displayName(ctx.skill))})}</button>
        <button type="button" data-hxa="noReaction"><i class="fas fa-xmark"></i> ${t('button.noRoll')}</button>
      </div></div>`;
  }
  const {dodge, parry} = defenseOptions(targetActor);
  const buttons = [];
  // a rider dodges with Akrobatik
  const saddle = mountedState(targetActor) ? targetActor.items.find((i) => i.type === 'skill' && i.name === 'Akrobatik') : null;
  if (saddle) buttons.push(`<button type="button" data-hxa="dodge" data-saddle="1" data-skill="${saddle.id}"><i class="fas fa-horse"></i> ${t('button.dodgeSaddle', {skill: esc(displayName('Akrobatik'))})}</button>`);
  else if (dodge) buttons.push(`<button type="button" data-hxa="dodge" data-skill="${dodge.id}"><i class="fas fa-person-running"></i> ${t('button.dodge')}</button>`);
  // an area hit (Flächentreffer) can only be dodged
  const areaHit = (ctx.effects ?? []).some((e) => /^(flächentreffer|area hit)/i.test(String(e.text ?? e.name ?? '').replace(/^\+\s*/, '')));
  if (ctx.ranged !== true && !areaHit) {
    for (const skill of parry) {
      const mod = Number(skill.parryMod) || 0;
      const modText = mod ? ` (${mod > 0 ? '+' : ''}${mod})` : '';
      buttons.push(`<button type="button" data-hxa="parry" data-skill="${skill.id}"><i class="fas fa-swords"></i> ${t('button.parry', {skill: esc(displayName(skill.name))})}${modText}</button>`);
    }
  }
  buttons.push(`<button type="button" data-hxa="noReaction"><i class="fas fa-heart-crack"></i> ${t('button.takeHit')}</button>`);
  const rangeText = ctx.ranged === true ? ` · ${t('card.ranged')}` : (ctx.ranged === false ? ` · ${t('card.melee')}` : '');
  return `<div class="hxa-card hxa-prompt">${head}
    <p><strong>${esc(displayName(ctx.name))}</strong>: ${t('card.attackIntro', {successes: ctx.successes, damage: ctx.baseDamage})}${damageTypeLabel(ctx.damageType)}${rangeText}</p>
    ${effectList(ctx)}
    <p class="hint">${t('card.reactionHint')}</p>
    <div class="hxa-buttons">${buttons.join('')}</div></div>`;
}

function influenceLines(result) {
  return Object.entries(result.influences ?? {}).filter(([, c]) => c.gained > 0).map(([type, c]) =>
    `<div class="hxa-line"><i class="fas fa-triangle-exclamation"></i> ${t(`influence.${type}`)} +${c.gained} <span class="hxa-dim">(${t('card.now', {value: c.to})})</span></div>`);
}

function noteLines(result, notes) {
  const out = [];
  for (const n of result.notes ?? []) {
    if (n.key === 'text') {
      if (n.text) out.push(esc(n.text));
    } else if (n.key === 'immune') out.push(t('note.immune', {influence: t(`influence.${n.type}`)}));
    else out.push(t(`note.${n.key}`, {value: n.value ?? ''}));
  }
  for (const n of notes ?? []) out.push(esc(n));
  return out.map((s) => `<div class="hxa-line hxa-note"><i class="fas fa-circle-info"></i> ${s}</div>`);
}

function reactionButtons(entries) {
  return entries.map(([r, i]) => {
    const cost = Object.entries(r.cost ?? {}).filter(([, n]) => n).map(([k, n]) => `${k === 'ap' ? 'AP' : (k === 'hex' ? 'Hex' : t(`resource.${k}`))} ${n}`).join(', ');
    const label = `${r.who ? `${r.who}: ` : ''}${r.power === '*' ? r.label : displayName(r.label)}`;
    return `<button type="button" data-hxa="react" data-index="${i}"${r.hint ? ` data-tooltip="${esc(r.hint)}"` : ''}><i class="fas fa-bolt"></i> ${esc(label)}${cost && r.power !== '*' ? ` (${esc(cost)})` : ''}</button>`;
  }).join('');
}

/** An action power that needs no roll: what it says and what the GM can do with it. */
export function powerCard({ctx, actor, reactions = []}) {
  const buttons = reactionButtons(reactions.map((r, i) => [r, i]));
  return `<div class="hxa-card hxa-result hxa-power"><header><i class="fas fa-hat-wizard"></i> ${esc(actorLabel(actor))}: ${esc(displayName(ctx.name))}</header>
    <div class="hxa-line hxa-dim">${esc(ctx.text)}</div>
    <div class="hxa-line hxa-dim">Hex: ${Number(actor.system?.hex) || 0} · ${t('card.powerHint')}</div>
    <div class="hxa-buttons hxa-reactions">${buttons}</div></div>`;
}

export function resultCard({ctx, attacker, targetActor, target, result, defenseName, noAp, notes, isOpposed, reactions = []}) {
  const lines = [];
  const head = `<header><i class="fas fa-burst"></i> ${esc(actorLabel(attacker))}: ${esc(displayName(ctx.name))} <i class="fas fa-arrow-right"></i> ${esc(actorLabel(targetActor))}</header>`;
  if (ctx.penalty?.lost) {
    lines.push(`<div class="hxa-line hxa-dim">${t('card.penalty', {levels: ctx.penalty.levels, lost: ctx.penalty.lost})}</div>`);
  }
  let math = `${t('card.successes')} ${result.attackSuccesses}`;
  if (result.defenseSuccesses > 0 || defenseName) {
    math += ` − ${esc(displayName(defenseName ?? t('card.defense')))} ${result.defenseSuccesses} = <strong>${result.net}</strong>`;
  } else if (noAp) {
    math += ` <span class="hxa-dim">(${t('card.noAp')})</span>`;
  }
  lines.push(`<div class="hxa-line">${math}</div>`);

  if (!result.hit) {
    lines.push(`<div class="hxa-line hxa-miss"><i class="fas fa-shield"></i> ${t(isOpposed ? 'card.resisted' : 'card.miss')}</div>`);
  } else {
    const d = result.damage;
    // a reaction may have turned pain damage into ordinary damage
    const shown = (type) => (!isOpposed && ctx.extra?.mods?.damageType ? ctx.extra.mods.damageType : (ctx.extra?.mods?.painToNormal && type === 'pain' ? 'normal' : type));
    if (!isOpposed || d.final > 0) {
      let dmg;
      if (isOpposed) {
        dmg = `${t('card.damage')}: <strong>${d.final}</strong>${damageTypeLabel(shown(result.damageType ?? ctx.effect?.type))}`;
      } else {
        dmg = `${t('card.damage')}: ${ctx.baseDamage ?? 0} + ${result.net}`;
        const bonus = d.gross - (Number(ctx.baseDamage) || 0) - result.net;
        if (bonus) dmg += ` ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)}`;
        if (d.armorUsed) dmg += ` − ${t('card.armor')} ${d.armorUsed}`;
        if (d.reduced) dmg += ` − ${t('card.reduction')} ${d.reduced}`;
        dmg += ` = <strong>${d.final}</strong>${damageTypeLabel(shown(ctx.damageType))}`;
        if (result.extraDamage) dmg += ` + ${result.extraDamage} <span class="hxa-dim">(${t('card.extraDice')})</span>`;
      }
      lines.push(`<div class="hxa-line">${dmg}</div>`);
    }
    const tr = result.target;
    if (target.isHunter) {
      const parts = [];
      if (tr.bufferLost) parts.push(`${t('card.buffer')} −${tr.bufferLost}`);
      if (tr.lepLost) parts.push(`${t('card.lep')} ${target.lep} → <strong>${tr.lep}</strong>`);
      if (!parts.length && !isOpposed) parts.push(t('card.noLepLoss'));
      if (parts.length) lines.push(`<div class="hxa-line"><i class="fas fa-heart"></i> ${parts.join(' · ')}</div>`);
      if (tr.status === 'wounded' && target.lep >= 0) lines.push(`<div class="hxa-line hxa-status">${t('card.wounded')}</div>`);
      if (tr.status === 'critical') lines.push(`<div class="hxa-line hxa-status">${t('card.critical')}</div>`);
    } else {
      if (tr.lepLost) {
        lines.push(`<div class="hxa-line"><i class="fas fa-heart"></i> ${t('card.npcLoses', {value: tr.lepLost})} <span class="hxa-gm">(${target.maxLep - target.wound} → ${tr.value} / ${target.maxLep})</span></div>`);
      } else if (!isOpposed) {
        lines.push(`<div class="hxa-line"><i class="fas fa-heart"></i> ${t('card.noLepLoss')}</div>`);
      }
      if (tr.defeated) lines.push(`<div class="hxa-line hxa-status"><i class="fas fa-skull"></i> ${t('card.defeated')}</div>`);
    }
    lines.push(...influenceLines(result));
    if (result.apLost > 0 && target.isHunter) lines.push(`<div class="hxa-line"><i class="fas fa-person-running"></i> ${t('card.apLost', {value: result.apLost})}</div>`);
    for (const [key, c] of Object.entries(result.resources ?? {})) {
      if (c.lost > 0) lines.push(`<div class="hxa-line"><i class="fas fa-arrow-trend-down"></i> ${t(RESOURCE_KEYS[key] ?? 'resource.other')} −${c.lost} <span class="hxa-dim">(${t('card.now', {value: c.to})})</span></div>`);
    }
    if (result.attacker?.heal > 0) lines.push(`<div class="hxa-line"><i class="fas fa-droplet"></i> ${t('card.attackerHeals', {name: esc(actorLabel(attacker)), value: result.attacker.heal})}</div>`);
    if (result.attacker?.hex > 0) lines.push(`<div class="hxa-line"><i class="fas fa-hat-wizard"></i> ${t('card.attackerHex', {name: esc(actorLabel(attacker)), value: result.attacker.hex})}</div>`);
    for (const c of (setting('applyConditions') && target.isHunter ? result.conditions ?? [] : [])) {
      if (result.influences?.[c.influence]?.gained) lines.push(`<div class="hxa-line hxa-dim">${t('card.condition', {name: esc(displayName(c.name))})}</div>`);
    }
  }
  lines.push(...noteLines(result, notes));
  const mine = reactionButtons(reactions.map((r, i) => [r, i]).filter(([r]) => !r.gm));
  if (mine) lines.push(`<div class="hxa-buttons hxa-reactions">${mine}</div>`);
  const theirs = reactionButtons(reactions.map((r, i) => [r, i]).filter(([r]) => r.gm));
  if (theirs) lines.push(`<div class="hxa-buttons hxa-reactions hxa-gm">${theirs}</div>`);
  return `<div class="hxa-card hxa-result">${head}${lines.join('')}
    <div class="hxa-buttons hxa-gm"><button type="button" data-hxa="undo"><i class="fas fa-rotate-left"></i> ${t('button.undo')}</button></div>
    <div class="hxa-undone">${t('card.undone')}</div></div>`;
}

export async function noteCard(html, {gmOnly = false, flags = {}} = {}) {
  return ChatMessage.create({
    content: `<div class="hxa-card hxa-info">${html}</div>`,
    speaker: {alias: t('card.title')},
    whisper: gmOnly ? game.users.filter((u) => u.isGM).map((u) => u.id) : undefined,
    flags: {[MODULE_ID]: flags}
  });
}

/* -------------------------------------------- */
/*  Rendering                                   */
/* -------------------------------------------- */

async function promptActor(message) {
  const uuid = flag(message).prompt?.targetActorUuid;
  if (!uuid) return null;
  const doc = await fromUuid(uuid);
  return doc?.actor ?? doc ?? null;
}

async function onPromptClick(message, button) {
  const action = button.dataset.hxa;
  const prompt = flag(message).prompt;
  if (!prompt || prompt.state !== 'pending') return;
  const actor = await promptActor(message);
  if (!actor?.isOwner) {
    ui.notifications.warn(t('warn.notOwner'));
    return;
  }
  if (action === 'noReaction') {
    request('noReaction', {messageId: message.id});
    return;
  }
  request('arm', {messageId: message.id});
  if (action === 'dodge' && button.dataset.saddle) {
    // from the saddle: the Akrobatik roll that follows is the dodge, and it costs its AP like any dodge
    markSaddleDodge(actor);
    const ap = Number(actor.system?.encounter?.ap?.remaining) || 0;
    if (game.combat?.started && ap > 0) await actor.update({'system.encounter.ap.remaining': ap - 1});
    actor.rollSkill(button.dataset.skill, {});
  } else if (action === 'dodge') actor.rollSkill(button.dataset.skill, {});
  else if (action === 'parry') actor.rollSkill(button.dataset.skill, {isParry: true});
  else if (action === 'opposed') {
    // "Geistesstärke oder Mystik": the better of the skills the hunter has; first-edition names find their successors
    const skill = skillNames(prompt.ctx.skill).map((n) => actor.getSkillByName?.(n) ?? actor.items.find((i) => i.type === 'skill' && i.name === n))
      .filter(Boolean).sort((a, b) => (Number(b.system?.value) || 0) - (Number(a.system?.value) || 0))[0];
    if (skill) actor.rollSkill(skill.id, {});
    else ui.notifications.warn(t('warn.noSkill', {skill: displayName(prompt.ctx.skill)}));
  }
}

function decorateRoll(message, root, ctx) {
  if (ctx.kind !== 'attack' && ctx.kind !== 'opposed') return;
  if (!(game.user.isGM || message.isAuthor)) return;
  const host = root.querySelector('.message-content') ?? root;
  if (host.querySelector('.hxa-footer')) return;
  const footer = document.createElement('div');
  footer.className = 'hxa-footer';
  const info = [];
  if (ctx.penalty?.lost) info.push(t('card.penalty', {levels: ctx.penalty.levels, lost: ctx.penalty.lost}));
  const engaged = (flag(message).engaged ?? []).length;
  if (engaged) info.push(t('card.engaged', {count: engaged}));
  footer.innerHTML = `${info.length ? `<div class="hxa-dim">${info.join(' · ')}</div>` : ''}
    <button type="button" data-hxa="applyToTargets"><i class="fas fa-crosshairs"></i> ${t(ctx.kind === 'opposed' ? 'button.useOnTargets' : 'button.applyToTargets')}</button>`;
  footer.querySelector('button').addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const targets = currentTargets();
    if (!targets.length) {
      ui.notifications.warn(t('warn.noTargets'));
      return;
    }
    request('applyToTargets', {messageId: message.id, targets});
  });
  host.append(footer);
}

export function onRenderChatMessage(message, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  const f = flag(message);
  if (!game.user.isGM) root.querySelectorAll('.hxa-gm').forEach((el) => el.remove());
  if (f.ctx && setting('enabled')) decorateRoll(message, root, f.ctx);
  if (f.money) decorateMoneyCard(message, root);
  if (f.downtime) decorateDowntimeCard(message, root);
  if (f.toll) decorateTollCard(message, root);
  if (f.prompt) {
    const card = root.querySelector('.hxa-prompt');
    if (f.prompt.state !== 'pending') {
      card?.classList.add('hxa-resolved');
      root.querySelectorAll('.hxa-prompt button').forEach((b) => (b.disabled = true));
    } else {
      root.querySelectorAll('.hxa-prompt button[data-hxa]').forEach((b) => {
        b.addEventListener('click', (event) => {
          event.preventDefault();
          onPromptClick(message, b);
        });
      });
    }
  }
  if (f.result) {
    const card = root.querySelector('.hxa-result');
    if (f.result.undone) {
      card?.classList.add('hxa-is-undone');
      root.querySelectorAll('.hxa-result button').forEach((b) => (b.disabled = true));
    }
    root.querySelector('.hxa-result button[data-hxa="undo"]')?.addEventListener('click', (event) => {
      event.preventDefault();
      request('undo', {messageId: message.id});
    });
    const owns = (uuid) => {
      if (game.user.isGM) return true;
      try {
        const doc = uuid ? fromUuidSync(uuid) : null;
        return !!(doc?.actor ?? doc)?.isOwner;
      } catch (e) {
        return false;
      }
    };
    root.querySelectorAll('.hxa-result button[data-hxa="react"]').forEach((b) => {
      const reaction = f.result.reactions?.[Number(b.dataset.index)];
      if (!reaction) return b.remove();
      const uuid = reaction.actorUuid ?? (reaction.side === 'attacker' ? f.result.summary?.attackerUuid : f.result.summary?.targetUuid);
      if (!owns(uuid)) return b.remove();
      b.disabled = (f.result.undone && !reaction.keep) || (reaction.used ?? 0) >= (reaction.max ?? 1);
      if ((reaction.max ?? 1) > 1) b.append(` ${reaction.used ?? 0}/${reaction.max}`);
      b.addEventListener('click', (event) => {
        event.preventDefault();
        request('react', {messageId: message.id, index: Number(b.dataset.index), targets: currentTargets()});
      });
    });
  }
  if (f.ini0) {
    root.querySelectorAll('button[data-hxa="reduce"]').forEach((b) => {
      b.addEventListener('click', async (event) => {
        event.preventDefault();
        const doc = await fromUuid(b.dataset.actor);
        const actor = doc?.actor ?? doc;
        if (!actor?.isOwner) return ui.notifications.warn(t('warn.notOwner'));
        const key = b.dataset.influence;
        const skill = actor.getSkillByName?.(DE.reduce[key]);
        if (!skill) return ui.notifications.warn(t('warn.noSkill', {skill: displayName(DE.reduce[key])}));
        actor.setupReducingInfluenceRoll(key, skill);
      });
    });
  }
}

export {isHunter};
