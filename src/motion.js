// motion.js — the motion layer. Count-ups, staggered reveals, directed
// transitions and a single reduced-motion switch that makes every value land
// final with no animation.
// The pure parts (TIMING, easing, interpolation) are node-testable; the DOM
// parts take elements and a clock so they can be driven headlessly.

/** Timings in ms. The CSS custom properties at the top of styles.css mirror these. */
export const TIMING = Object.freeze({
  countUp: 1400,
  reveal: 520,
  stagger: 110,
  transition: 480,
  press: 120,
});

/** Quartic ease-out: fast start, long settle. The count-up curve. */
export function easeOutQuart(t) {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Value shown at progress t in [0,1] for a count-up from 0 to target.
 * Integers stay integers. A fractional target counts in its own precision
 * (`decimals`, e.g. 1 for 2.5) and lands on the target itself at t = 1 —
 * never on a rounded integer.
 */
export function countValueAt(target, t, decimals = decimalsOf(target)) {
  const eased = easeOutQuart(t);
  if (eased >= 1) return target;
  if (Number.isInteger(target)) return Math.round(target * eased);
  const scale = 10 ** Math.min(decimals, 15);
  return Math.round(target * eased * scale) / scale;
}

/** Decimal places a number carries (2.5 -> 1, 1475 -> 0, 2.345 -> 3). */
export function decimalsOf(n) {
  if (!Number.isFinite(n) || Number.isInteger(n)) return 0;
  const s = Math.abs(n).toString();
  if (/e/i.test(s)) return 0;
  return (s.split('.')[1] || '').length;
}

/** Reads the OS preference. Safe without a window (returns false). */
export function prefersReducedMotion(win = typeof window !== 'undefined' ? window : null) {
  try {
    return Boolean(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

const pending = new Set();

/**
 * Animate el.textContent from 0 to target using `format`.
 * Under reduced motion the final value is written immediately.
 * Resolves with the final formatted string when the value has landed.
 *
 * Headless note: under a virtual-time budget requestAnimationFrame rarely fires,
 * so a 40 ms timer races it. Whichever ticks first advances the frame.
 */
export function countUp(el, target, { format = String, duration = TIMING.countUp, reduced = prefersReducedMotion(), now = () => performance.now() } = {}) {
  const finalText = format(target);
  if (reduced || duration <= 0 || !Number.isFinite(target)) {
    el.textContent = finalText;
    return Promise.resolve(finalText);
  }
  return new Promise((resolve) => {
    const start = now();
    let done = false;
    const token = {};
    pending.add(token);
    const tick = () => {
      if (done) return;
      const t = Math.min(1, (now() - start) / duration);
      el.textContent = format(countValueAt(target, t));
      if (t >= 1) {
        done = true;
        pending.delete(token);
        el.textContent = finalText;
        resolve(finalText);
        return;
      }
      schedule(tick);
    };
    schedule(tick);
  });
}

function schedule(fn) {
  let fired = false;
  const once = () => { if (!fired) { fired = true; fn(); } };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(once);
  setTimeout(once, 40);
}

/** Resolves when every running count-up has landed (used by the headless selftest). */
export function settle() {
  return new Promise((resolve) => {
    const check = () => (pending.size === 0 ? resolve() : setTimeout(check, 50));
    check();
  });
}

/**
 * Stagger children: sets --i on each so CSS can delay its reveal, then adds
 * `is-in` on the parent. Under reduced motion everything is visible at once.
 */
export function stageReveal(parent, { reduced = prefersReducedMotion(), selector = '[data-reveal]' } = {}) {
  const items = Array.from(parent.querySelectorAll(selector));
  items.forEach((item, i) => item.style.setProperty('--i', reduced ? 0 : i));
  if (reduced) parent.classList.add('no-motion');
  // Force a style flush so the transition starts from the hidden state.
  void parent.offsetWidth;
  parent.classList.add('is-in');
  return items.length;
}

/** Total time a stagger takes, so transitions can be sequenced predictably. */
export function revealDuration(count) {
  if (count <= 0) return 0;
  return TIMING.reveal + TIMING.stagger * (count - 1);
}
