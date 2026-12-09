/*
 * Sale price of a supplier item (Namez Business phase 3,
 * plans/namez-business/PHASE3-DESIGN.md, section 3.2).
 *
 *   sale = round( base x multiplier x fx_rate , round_step )
 *
 * One pure module for both sides: the API uses it to price variants (the
 * price resolver and the REPRICE run), the dashboard uses it for the live
 * example of the price rules screen. The same input gives the same text on
 * both sides.
 *
 * No import, no clock, no float: every amount is decimal TEXT and is turned
 * into a BigInt of a fixed scale (base 1/10^4, multiplier 1/10^4, FX rate
 * 1/10^6, step and money 1/10^2). A float would put some prices one step too
 * high (1.06 x 2.5 is 2.6500000000000004 in binary, so a float "round up to
 * 0.05" gives 2.70 instead of 2.65).
 *
 * Nothing here logs, and no error text carries an amount.
 */

/** `up`: to the next step (a value on the step stays). `nearest`: half goes up. */
export type RoundMode = 'up' | 'nearest';

export interface PriceRule {
  /** Decimal text, 0.0001 .. 1000, at most 4 places. */
  multiplier: string;
  /** Decimal text, 0.000001 .. 100000, at most 6 places. */
  fx_rate: string;
  /** Decimal text, 0.01 .. 1000, at most 2 places. */
  round_step: string;
  round_mode: RoundMode;
}

export type PriceRuleIssueCode = 'MULTIPLIER' | 'FX_RATE' | 'ROUND_STEP' | 'ROUND_MODE';

/** The highest sale price: `Product.base_price` is Decimal(10,2). */
export const SALE_PRICE_MAX = '9999999.99';
/** Decimal places a base amount may carry (the ledger column is Decimal(12,4)). */
export const PRICE_BASE_MAX_PLACES = 4;

const BASE_PLACES = 4;
const MULTIPLIER_PLACES = 4;
const FX_PLACES = 6;
const MONEY_PLACES = 2;
// Longest integer part accepted in any decimal text (keeps inputs sane; the
// arithmetic itself has no size limit).
const MAX_INT_DIGITS = 12;

const MULTIPLIER_MIN = 1n; // 0.0001
const MULTIPLIER_MAX = 10_000_000n; // 1000
const FX_MIN = 1n; // 0.000001
const FX_MAX = 100_000_000_000n; // 100000
const STEP_MIN = 1n; // 0.01
const STEP_MAX = 100_000n; // 1000
const SALE_MAX_MINOR = 999_999_999n; // 9,999,999.99
// base (10^4) x multiplier (10^4) x fx (10^6) = 10^14; the step is 10^2.
const STEP_SCALE_UP = 1_000_000_000_000n; // 10^12

const UNSIGNED = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;

/**
 * Canonical decimal text to an integer of 1/10^places. Null for anything
 * else: not a string, a sign, an exponent, spaces, leading zeros, a bare
 * dot, more places than allowed.
 */
function toScaled(text: unknown, places: number): bigint | null {
  if (typeof text !== 'string') return null;
  const m = UNSIGNED.exec(text);
  if (!m) return null;
  const int = m[1];
  const frac = m[2] ?? '';
  if (int.length > MAX_INT_DIGITS || frac.length > places) return null;
  return BigInt(int + frac.padEnd(places, '0'));
}

/** As `toScaled`, with an optional leading minus. */
function toSignedScaled(text: unknown, places: number): bigint | null {
  if (typeof text !== 'string') return null;
  const negative = text.startsWith('-');
  const abs = toScaled(negative ? text.slice(1) : text, places);
  if (abs === null) return null;
  return negative ? -abs : abs;
}

/** Integer of 1/100 to text with two places ("-0.50", "76.00"; never "-0.00"). */
function formatMinor(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const digits = abs.toString().padStart(MONEY_PLACES + 1, '0');
  const cut = digits.length - MONEY_PLACES;
  return `${negative ? '-' : ''}${digits.slice(0, cut)}.${digits.slice(cut)}`;
}

function inRange(v: bigint | null, min: bigint, max: bigint): v is bigint {
  return v !== null && v >= min && v <= max;
}

interface ScaledRule {
  multiplier: bigint;
  fx: bigint;
  step: bigint;
  mode: RoundMode;
}

/** The scaled fields of a rule plus the codes of the fields that are wrong. */
function readRule(raw: unknown): { scaled: ScaledRule | null; issues: PriceRuleIssueCode[] } {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const issues: PriceRuleIssueCode[] = [];
  const multiplier = toScaled(obj.multiplier, MULTIPLIER_PLACES);
  const fx = toScaled(obj.fx_rate, FX_PLACES);
  const step = toScaled(obj.round_step, MONEY_PLACES);
  const mode = obj.round_mode;
  if (!inRange(multiplier, MULTIPLIER_MIN, MULTIPLIER_MAX)) issues.push('MULTIPLIER');
  if (!inRange(fx, FX_MIN, FX_MAX)) issues.push('FX_RATE');
  if (!inRange(step, STEP_MIN, STEP_MAX)) issues.push('ROUND_STEP');
  if (mode !== 'up' && mode !== 'nearest') issues.push('ROUND_MODE');
  if (issues.length > 0) return { scaled: null, issues };
  return {
    scaled: {
      multiplier: multiplier as bigint,
      fx: fx as bigint,
      step: step as bigint,
      mode: mode as RoundMode,
    },
    issues,
  };
}

/**
 * Strict check of one rule; codes MULTIPLIER, FX_RATE, ROUND_STEP,
 * ROUND_MODE (in that order, each at most once).
 *
 * Every amount must be canonical decimal text ("2", "11.05", "0.05"): no
 * number type, no sign, no exponent, no spaces, no leading zeros. Other keys
 * of `raw` (currency, scope, ...) are ignored and are not part of the
 * returned rule. Something that is not an object fails all four codes.
 */
export function validatePriceRule(
  raw: unknown,
): { ok: true; rule: PriceRule } | { ok: false; issues: string[] } {
  const { scaled, issues } = readRule(raw);
  if (!scaled) return { ok: false, issues };
  const obj = raw as Record<string, unknown>;
  return {
    ok: true,
    rule: {
      multiplier: obj.multiplier as string,
      fx_rate: obj.fx_rate as string,
      round_step: obj.round_step as string,
      round_mode: scaled.mode,
    },
  };
}

/**
 * Sale price as decimal text with two places; null when base is not a
 * positive decimal of at most 4 places.
 *
 * Also null when the rule does not pass `validatePriceRule` (a broken rule
 * never invents a price) and when the result is above `SALE_PRICE_MAX`.
 * The result is always a positive whole multiple of the step: mode `nearest`
 * would round a tiny product down to zero, which becomes one step instead.
 */
export function salePrice(base: string, rule: PriceRule): string | null {
  const b = toScaled(base, BASE_PLACES);
  if (b === null || b <= 0n) return null;
  const { scaled } = readRule(rule);
  if (!scaled) return null;
  const numerator = b * scaled.multiplier * scaled.fx;
  const denominator = scaled.step * STEP_SCALE_UP;
  let steps =
    scaled.mode === 'up'
      ? (numerator + denominator - 1n) / denominator
      : (2n * numerator + denominator) / (2n * denominator);
  if (steps < 1n) steps = 1n;
  const minor = steps * scaled.step;
  if (minor > SALE_MAX_MINOR) return null;
  return formatMinor(minor);
}

/**
 * (new - old) / old in percent, two places, from two decimal texts; null
 * when old is not positive.
 *
 * Both amounts: canonical decimal text, zero or more, at most 4 places (so
 * it serves sale prices and base amounts alike); null when either is not.
 * The percentage is rounded to two places, half away from zero, so a tiny
 * change prints as "0.00" (never "-0.00"). A caller that compares against a
 * limit compares this rounded value.
 */
export function changePct(oldAmount: string, newAmount: string): string | null {
  const oldValue = toScaled(oldAmount, BASE_PLACES);
  const newValue = toScaled(newAmount, BASE_PLACES);
  if (oldValue === null || newValue === null || oldValue <= 0n) return null;
  const diff = newValue - oldValue;
  // Percent with two places = diff x 100 x 100 / old.
  const scaledAbs = (diff < 0n ? -diff : diff) * 10_000n;
  const rounded = (2n * scaledAbs + oldValue) / (2n * oldValue);
  return formatMinor(diff < 0n ? -rounded : rounded);
}

/**
 * a - b as decimal text with two places (the price adjustment).
 *
 * Both amounts: canonical decimal text with at most 2 places, a leading
 * minus allowed. Anything else throws a TypeError (without the values): a
 * difference is never guessed.
 */
export function subtractMoney(a: string, b: string): string {
  const left = toSignedScaled(a, MONEY_PLACES);
  const right = toSignedScaled(b, MONEY_PLACES);
  if (left === null || right === null) {
    throw new TypeError('subtractMoney: not a decimal text with at most two places');
  }
  return formatMinor(left - right);
}
