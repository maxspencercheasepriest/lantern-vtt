import { parse, pushPool, pushNeeded } from '/shared/dice.js';
import { outcomeOf } from '/shared/plugin.js';
import { pctLevel, LEVELS, passes, earnsTick } from '/shared/coc.js';
import { store, call, toast, esc, $ } from './util.js';
import { rollPhysical, rollPhysicalWith, physicalAvailable } from './godice.js';

let socket;
export function initRolls(s) {
  socket = s;
  // Push buttons on roll cards (Call of Cthulhu and Year Zero)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-push]');
    if (!b) return;
    const m = store.chat.find((x) => x.id === b.dataset.push);
    // Call of Cthulhu: pushing is a bargain with the Keeper, so the first click only warns
    if (m?.meta?.pushable === 'coc' && !b.dataset.armed) {
      b.dataset.armed = '1';
      b.textContent = 'Push it: roll again';
      b.classList.add('armed');
      const warn = document.createElement('div');
      warn.className = 'push-warn small';
      warn.dataset.for = b.dataset.push;
      warn.textContent = 'Before you roll: say how you’re pushing it, and let the Keeper tell you what failing will cost. Fail a pushed roll and something worse happens. Luck can’t save it.';
      b.before(warn);
      setTimeout(() => { if (b.isConnected && !b.disabled) { delete b.dataset.armed; b.textContent = 'Push roll'; b.classList.remove('armed'); warn.remove(); } }, 15000);
      return;
    }
    b.disabled = true;
    const id = b.dataset.push;
    pushRoll(id).finally(() => { document.querySelectorAll(`.push-warn[data-for="${CSS.escape(id)}"]`).forEach((x) => x.remove()); b.remove(); });
  });
  socket.on('chat', (m) => {
    if (m.meta?.pushOf) document.querySelectorAll(`[data-push="${CSS.escape(m.meta.pushOf)}"], .push-warn[data-for="${CSS.escape(m.meta.pushOf)}"]`).forEach((x) => x.remove());
  });
}

/** Push (re-roll) one of your own rolls. Digital rolls are re-rolled by the server, physical ones with your dice. */
async function pushRoll(id) {
  const m = store.chat.find((x) => x.id === id);
  if (!m) return;
  try {
    const physical = m.source === 'godice' || m.source === 'mixed' || m.source === 'manual';
    if (!physical || !physicalAvailable()) return void (await call(socket, 'roll:push', { id }));
    let result;
    if (m.meta.pushable === 'yze') {
      const need = pushNeeded(m.result);
      result = await rollPhysicalWith(`${m.label || 'Roll'} — push`, need, (roller) => pushPool(m.result, roller));
    } else {
      result = (await rollPhysical(parse(m.result.expr), `${m.label || 'Roll'} — push`))?.result;
    }
    if (!result) return;
    await call(socket, 'roll:physical', {
      result, sources: ['godice'], label: `${m.label || 'Roll'} — pushed`,
      meta: { ...m.meta, pushed: true, pushOf: m.id }, visibility: m.visibility === 'gm' ? 'gm' : 'all',
    });
  } catch (e) { toast(e.message, true); }
}

// Call of Cthulhu success levels (shared with the server, which ticks skills from them)
export { pctLevel };
const PCT_LEVELS = LEVELS;

export const rollSource = { value: localStorage.getItem('lantern.diceSource') || 'digital' };
export function setRollSource(v) {
  rollSource.value = v;
  localStorage.setItem('lantern.diceSource', v);
  store.emit('rollSource', v);
}

const defaultVisibility = () => ($('#gm-only-rolls')?.checked ? 'gm' : 'all');

/**
 * Roll an expression, digitally (server) or with GoDice (browser), and post it to chat.
 * opts: { label, meta, visibility, digital: true to force digital }
 */
export async function roll(expr, opts = {}) {
  const visibility = opts.visibility || defaultVisibility();
  try {
    const parsed = parse(expr); // validate before doing anything
    if (rollSource.value === 'godice' && !opts.digital) {
      if (!physicalAvailable()) {
        toast('No GoDice connected — rolling digitally instead');
      } else {
        const out = await rollPhysical(parsed, opts.label || expr);
        if (!out) return null; // cancelled
        await call(socket, 'roll:physical', { result: out.result, sources: out.sources, label: opts.label, meta: opts.meta, visibility });
        return out.result;
      }
    }
    return await call(socket, 'roll:digital', { expr, label: opts.label, meta: opts.meta, visibility });
  } catch (e) {
    toast(e.message, true);
    return null;
  }
}

// ---------- chat rendering ----------
const LADDER = { 8: 'Legendary', 7: 'Epic', 6: 'Fantastic', 5: 'Superb', 4: 'Great', 3: 'Good', 2: 'Fair', 1: 'Average', 0: 'Mediocre', '-1': 'Poor', '-2': 'Terrible' };
export const ladderName = (n) => `${n >= 0 ? '+' : ''}${n} ${LADDER[Math.max(-2, Math.min(8, n))] || ''}${n > 8 ? '+' : n < -2 ? '−' : ''}`.trim();
// ---------- chat rendering ----------
function dieChips(d, parentSides, succ, p = {}) {
  const sides = d.sides || parentSides;
  if (d.label === 'fate') {
    const v = d.value;
    return `<span class="die fatedie ${v > 0 ? 'succ' : v < 0 ? 'nosucc' : ''}" title="Fate die (rolled ${d.chain[0]})">${v > 0 ? '+' : v < 0 ? '−' : '&nbsp;'}</span>`;
  }
  if (d.label === 'cd') {
    const fx = d.chain[0] >= 5;
    return `<span class="die chdie ${d.value ? 'succ' : 'nosucc'}" title="Challenge die (rolled ${d.chain[0]})${fx ? ': an Effect' : ''}">${d.value}${fx ? '✦' : ''}</span>`;
  }
  if (p.under != null) {
    const cls = ['die', d.hits ? 'succ' : 'nosucc'];
    if (d.hits === 2) cls.push('max');
    if (d.comp) cls.push('min');
    if (!d.kept) cls.push('dropped');
    return `<span class="${cls.join(' ')}" title="d${sides}: ${d.hits === 2 ? 'two successes (focus)' : d.hits ? 'a success' : 'no success'}${d.comp ? ', a complication' : ''}">${d.value}</span>`;
  }
  if (d.label === 'tens' || d.label === 'units') {
    const shown = d.label === 'tens' ? String(d.chain[0]).padStart(2, '0') : d.chain[0];
    return `<span class="die ${d.kept ? '' : 'dropped'}" title="${d.label} die">${shown}</span>`;
  }
  const chips = d.chain.map((v, i) => {
    const cls = ['die'];
    if (succ) cls.push(d.kept && v >= succ ? 'succ' : 'nosucc');
    else if (i === 0 && v === sides) cls.push('max');
    if (!succ && i === 0 && v === 1) cls.push('min');
    if (d.pushed) cls.push('pushed');
    if (!d.kept) cls.push('dropped');
    if (d.label === 'wild') cls.push('wild');
    const sep = i ? `<span class="chainsep">${v < 0 ? '−' : '+'}</span>` : '';
    return `${sep}<span class="${cls.join(' ')}" title="d${sides}${d.label ? ' ' + d.label : ''}">${Math.abs(v)}</span>`;
  });
  return chips.join('');
}

export function renderRollCard(m) {
  const r = m.result || {};
  const flags = new Set(r.flags || []);
  const pieces = [];
  (r.parts || []).forEach((p, i) => {
    if (i || p.sign < 0) pieces.push(`<span class="op">${p.sign < 0 ? '−' : '+'}</span>`);
    if (p.type === 'num') pieces.push(`<span>${esc(p.value)}</span>`);
    else (p.dice || []).forEach((d, k) => {
      if (k) pieces.push('<span class="op">·</span>');
      pieces.push(dieChips(d, p.sides, p.succ, p));
    });
  });

  const extras = [];
  const pool = r.mode === 'successes';
  const hasPct = (r.parts || []).some((p) => p.type === 'pct');
  if (hasPct) { flags.delete('crit'); flags.delete('fumble'); } // shown as success levels instead
  const comps = (r.parts || []).reduce((a, p) => a + (+p.complications || 0), 0);
  if (comps) { flags.delete('complication'); extras.push(`<span class="flag bad">${comps > 1 ? `${comps} complications` : 'Complication'}</span>`); }
  if ((r.parts || []).some((p) => p.under != null)) flags.delete('crit'); // focus hits are shown on the dice
  const effects = (r.parts || []).reduce((a, p) => a + (+p.effects || 0), 0);
  if (effects) { flags.delete('effect'); extras.push(`<span class="flag neutral" title="Challenge dice showing an Effect">${effects} Effect${effects > 1 ? 's' : ''}</span>`); }
  const flagLabels = {
    pushed: ['Pushed', 'neutral'],
    crit: ['Crit!', ''], fumble: ['Fumble', 'bad'], ace: ['Ace!', 'neutral'],
    'snake-eyes': ['Snake eyes', 'bad'], nat20: ['Natural 20', ''], nat1: ['Natural 1', 'bad'],
  };
  for (const f of flags) if (flagLabels[f]) extras.push(`<span class="flag ${flagLabels[f][1]}">${flagLabels[f][0]}</span>`);

  const check = m.meta?.check;
  let cardCls = flags.has('crit') || flags.has('nat20') ? 'crit' : flags.has('fumble') || flags.has('nat1') || flags.has('snake-eyes') ? 'fumble' : '';
  if (check) {
    const t = r.total;
    if (check.type === 'effect') {
      const eff = t - check.target;
      // Traveller effect tiers (Marginal, Average, Exceptional…) from the extension's rules
      const tier = globalThis.Traveller?.effectTier(eff) || { label: eff >= 0 ? 'Success' : 'Failure', success: eff >= 0 };
      extras.push(`<span class="flag ${tier.success ? '' : 'bad'}">${tier.label} · Effect ${eff >= 0 ? '+' : ''}${eff}</span>`);
      if (eff >= 6) cardCls = 'crit';
      if (eff <= -6) cardCls = 'fumble';
    } else if (check.type === 'raises') {
      if (flags.has('snake-eyes')) extras.push('<span class="flag bad">Critical failure</span>');
      else if (t >= check.target) {
        const raises = Math.floor((t - check.target) / 4);
        extras.push(`<span class="flag">Success${raises ? ` · ${raises} raise${raises > 1 ? 's' : ''}` : ''}</span>`);
      } else extras.push('<span class="flag bad">Failure</span>');
    } else if (check.type === 'pct') {
      const lvl = pctLevel(t, check.target);
      const need = { regular: 2, hard: 3, extreme: 4 }[check.need] || 2;
      const ok = lvl >= need && lvl > 0;
      extras.push(`<span class="flag ${lvl >= 2 ? '' : 'bad'}">${PCT_LEVELS[lvl]}</span>`);
      if (need > 2) extras.push(`<span class="flag ${ok ? '' : 'bad'}">${ok ? 'Passes' : 'Fails'} ${check.need}</span>`);
      extras.push(`<span class="muted small">vs ${check.target} · ½ ${Math.floor(check.target / 2)} · ⅕ ${Math.floor(check.target / 5)}</span>`);
      cardCls = lvl >= 4 ? 'crit' : lvl === 0 ? 'fumble' : cardCls;
    } else if (check.type === 'succ') {
      const ok = t >= check.target;
      extras.push(`<span class="flag ${ok ? '' : 'bad'}">${ok ? (t > check.target ? `Success · ${t - check.target} extra` : 'Success') : 'Failure'}</span>`);
    } else if (check.type === 'ladder') {
      // Fate: the result on the ladder, and shifts against the opposition
      const shifts = t - check.target;
      extras.push(`<span class="flag neutral">${esc(ladderName(t))}</span>`);
      extras.push(`<span class="flag ${shifts >= 0 ? '' : 'bad'}">${shifts >= 3 ? `Succeed with style · ${shifts} shifts` : shifts > 0 ? `Succeed · ${shifts} shift${shifts > 1 ? 's' : ''}` : shifts === 0 ? 'Tie' : `Fail by ${-shifts}`}</span>`);
      if (shifts >= 3) cardCls = 'crit';
    } else if (check.type === 'lf') {
      // Lasers & Feelings: each die under your number (lasers) or over it (feelings) counts; your number exactly is insight
      const dice = (r.parts || []).flatMap((p) => p.dice || []).map((d) => d.value);
      const n = check.target, feel = check.mode === 'feelings';
      const hits = dice.filter((v) => (feel ? v > n : v < n)).length;
      const insight = dice.filter((v) => v === n).length;
      extras.push(`<span class="flag ${hits ? '' : 'bad'}">${['Failure', 'Success, with a complication', 'Success', 'Critical success'][Math.min(3, hits)]}</span>`);
      if (insight) extras.push(`<span class="flag neutral" title="You rolled your number exactly">✦ Insight${insight > 1 ? ` ×${insight}` : ''}: ask the GM a question</span>`);
      if (hits >= 3) cardCls = 'crit';
    } else if (check.type === 'fitd' || check.type === 'resist' || check.type === 'engage') {
      // Forged in the Dark: the highest die (the lowest of two at zero dice); two 6s = critical
      const all = (r.parts || []).flatMap((p) => p.dice || []);
      const zero = check.target === 1;
      const six = zero ? 0 : all.filter((d) => d.value === 6).length;
      const top = t;
      if (check.type === 'resist') {
        const cost = six >= 2 ? -1 : 6 - top;
        extras.push(`<span class="flag ${cost > 0 ? 'neutral' : ''}">${cost < 0 ? 'Critical: clear 1 stress' : cost === 0 ? 'No stress' : `Take ${cost} stress`}</span>`);
      } else {
        const words = check.type === 'engage'
          ? ['Desperate start', 'Risky start', 'Controlled start', 'Critical: exceptional start']
          : ['Bad outcome', 'Partial success', 'Full success', 'Critical success'];
        const i = six >= 2 ? 3 : top === 6 ? 2 : top >= 4 ? 1 : 0;
        extras.push(`<span class="flag ${i === 0 ? 'bad' : ''}">${words[i]}</span>`);
        if (i === 3) cardCls = 'crit';
      }
      if (zero) extras.push('<span class="muted small">zero dice: lowest of 2</span>');
    } else if (check.type === 'tn') {
      extras.push(t >= check.target ? `<span class="flag">Makes ${check.target}</span>` : `<span class="flag bad">Short of ${check.target}</span>`);
    } else if (check.type === 'd20') {
      // 2d20: successes against the difficulty; each one over is Momentum
      const ok = t >= check.target, spare = t - check.target;
      extras.push(`<span class="flag ${ok ? '' : 'bad'}">${ok ? `Success${spare > 0 ? ` · ${spare} Momentum` : ''}` : 'Failure'}</span><span class="muted small">difficulty ${check.target}</span>`);
    } else if (check.type === 'under') {
      extras.push(t <= check.target ? `<span class="flag">Success (${check.target} or under)</span>` : `<span class="flag bad">Failure (needed ${check.target} or under)</span>`);
    } else if (check.type === 'dc') {
      extras.push(t >= check.target ? `<span class="flag">Beats DC ${check.target}</span>` : `<span class="flag bad">Misses DC ${check.target}</span>`);
    } else if (check.type === 'beat') {
      extras.push(t > check.target ? `<span class="flag">Beats DV ${check.target}</span>` : `<span class="flag bad">Fails DV ${check.target}</span>`);
    }
  }
  // a game plugin's outcome table: what the roll means in that game
  const said = outcomeOf(m.meta?.outcome, r.total, (r.parts || []).flatMap((p) => p.dice || []).map((d) => d.chain?.[0] ?? d.value));
  if (said) {
    extras.push(`<span class="flag ${{ good: '', crit: '', partial: 'neutral', neutral: 'neutral', bad: 'bad' }[said.tone] ?? 'neutral'}">${esc(said.text)}</span>`);
    if (said.tone === 'crit') cardCls = 'crit';
  }
  if (m.meta?.cprDamage) {
    const sixes = (r.parts || []).flatMap((p) => p.dice || []).filter((d) => d.kept && d.chain[0] === 6).length;
    if (sixes >= 2) { extras.push('<span class="flag bad">Critical Injury!</span>'); cardCls = 'crit'; }
  }

  const sourceTag = m.source === 'godice' ? '<span class="tag godice">GoDice</span>'
    : m.source === 'mixed' ? '<span class="tag godice" title="Some dice rolled physically, some entered or rolled digitally">GoDice + other</span>'
    : m.source === 'manual' ? '<span class="tag">entered</span>' : '';

  const flavour = flavourLine(m);
  const pushed = m.meta?.pushed || store.chat.some((x) => x.meta?.pushOf === m.id);
  const canPush = m.meta?.pushable && !pushed && m.from === store.me &&
    (m.meta.pushable === 'coc' ? (m.meta.check && pctLevel(r.total, m.meta.check.target) < ({ regular: 2, hard: 3, extreme: 4 }[m.meta.check.need] || 2))
      : pushNeeded(r).length > 0 && (!m.meta.check || r.total < m.meta.check.target)); // Year Zero: push a roll that fell short
  const cocPushFailed = m.meta?.pushed && m.meta.pushable === 'coc' && m.meta.check && !passes(m.meta.check, r.total);
  if (cocPushFailed) { extras.push('<span class="flag bad">Pushed and failed</span>'); cardCls = 'fumble'; }
  const pushNote = m.meta?.pushed ? (m.meta.pushable === 'yze' ? 'Pushed — mark a Condition.'
    : cocPushFailed ? 'The push failed: the Keeper’s consequence happens now.' : 'Pushed, and it worked.') : '';
  if (m.meta?.improve?.skill && earnsTick(m.meta, r.total)) extras.push(`<span class="flag neutral" title="Ticked on the sheet for the development phase">✓ ${esc(m.meta.improve.skill)} ticked</span>`);
  return `<div class="roll ${cardCls}">
    ${m.label ? `<div class="label">${esc(m.label)}</div>` : ''}
    ${flavour ? `<div class="flavour">${esc(flavour)}</div>` : ''}
    ${m.meta?.note ? `<div class="muted small">${esc(m.meta.note)}</div>` : ''}
    <div class="expr">${esc(r.expr)} ${sourceTag}</div>
    <div class="dice">${pieces.join('')}</div>
    <div class="total"><b>${esc(r.total)}</b>${pool ? `<span class="muted">success${r.total === 1 ? '' : 'es'}</span>` : ''}${extras.join('')}</div>
    ${pushNote ? `<div class="muted small">${pushNote}</div>` : ''}
    ${canPush ? `<button class="btn push" data-push="${esc(m.id)}" title="${m.meta.pushable === 'yze' ? 'Re-roll every die that isn’t a success. You must take a Condition.' : 'Re-roll once. Failing a pushed roll brings dire consequences.'}">Push roll</button>` : ''}
  </div>`;
}

// Flavour lines from the extension (js/lib/flavour.js). Picked by message id so every client shows the same line.
function flavourLine(m) {
  const F = globalThis.Flavour;
  const fl = m.meta?.flavour;
  const check = m.meta?.check;
  if (!F || !fl || !check || check.type !== 'effect') return null;
  const effect = m.result.total - check.target;
  const res = { effect, success: effect >= 0 };
  const kind = fl.power ? 'psionic' : F.kindOf({ name: fl.weapon || '', skill: fl.skill || '' });
  const lines = F.LINES[kind]?.[F.outcome(res)];
  if (!lines?.length) return null;
  let h = 0;
  for (const c of String(m.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return lines[h % lines.length]
    .replace(/\{n\}/g, fl.name || 'Someone').replace(/\{w\}/g, fl.weapon || '').replace(/\{p\}/g, fl.power || '');
}
