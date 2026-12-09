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
export declare const SALE_PRICE_MAX = "9999999.99";
/** Decimal places a base amount may carry (the ledger column is Decimal(12,4)). */
export declare const PRICE_BASE_MAX_PLACES = 4;
/**
 * Strict check of one rule; codes MULTIPLIER, FX_RATE, ROUND_STEP,
 * ROUND_MODE (in that order, each at most once).
 *
 * Every amount must be canonical decimal text ("2", "11.05", "0.05"): no
 * number type, no sign, no exponent, no spaces, no leading zeros. Other keys
 * of `raw` (currency, scope, ...) are ignored and are not part of the
 * returned rule. Something that is not an object fails all four codes.
 */
export declare function validatePriceRule(raw: unknown): {
    ok: true;
    rule: PriceRule;
} | {
    ok: false;
    issues: string[];
};
/**
 * Sale price as decimal text with two places; null when base is not a
 * positive decimal of at most 4 places.
 *
 * Also null when the rule does not pass `validatePriceRule` (a broken rule
 * never invents a price) and when the result is above `SALE_PRICE_MAX`.
 * The result is always a positive whole multiple of the step: mode `nearest`
 * would round a tiny product down to zero, which becomes one step instead.
 */
export declare function salePrice(base: string, rule: PriceRule): string | null;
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
export declare function changePct(oldAmount: string, newAmount: string): string | null;
/**
 * a - b as decimal text with two places (the price adjustment).
 *
 * Both amounts: canonical decimal text with at most 2 places, a leading
 * minus allowed. Anything else throws a TypeError (without the values): a
 * difference is never guessed.
 */
export declare function subtractMoney(a: string, b: string): string;
