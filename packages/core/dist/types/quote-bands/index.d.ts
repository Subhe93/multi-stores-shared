/** One band: `min` to `max` pieces get `pct` percent off. `max: 0` = and up. */
export interface QuoteTier {
    min: number;
    max: number;
    pct: number;
}
/** `basket`: all pieces of the request count. `model`: pieces of the same product. */
export type QuoteTierScope = 'basket' | 'model';
export declare const QUOTE_TIERS_MAX_ROWS = 8;
export declare const QUOTE_TIER_MAX_PCT = 90;
export declare const QUOTE_TIER_MAX_PIECES = 1000000;
/** A listed price above this gets no band (keeps every product below 2^53). */
export declare const QUOTE_BAND_MAX_PRICE = 10000000;
/** The five bands of the plan (section 1.2). */
export declare const DEFAULT_QUOTE_TIERS: readonly QuoteTier[];
export type QuoteTierIssueCode = 'NOT_A_LIST' | 'TOO_MANY_ROWS' | 'ROW_SHAPE' | 'MIN' | 'MAX' | 'PCT' | 'FIRST_MIN' | 'GAP' | 'OVERLAP' | 'OPEN_END_NOT_LAST' | 'LAST_NOT_OPEN' | 'PCT_ORDER';
/** `row` is the zero-based index of the row, null for a problem of the list. */
export interface QuoteTierIssue {
    code: QuoteTierIssueCode;
    row: number | null;
}
/**
 * Strict check of a band list: used on save and by the dashboard editor.
 *
 * Rules: at most 8 rows; each row has exactly `min`, `max`, `pct`; `min` an
 * integer from 1; `max` an integer, 0 or at least `min`, at most 1,000,000;
 * `pct` from 0 to 90 with at most two decimals; the first row starts at 1;
 * each next row starts at the previous `max + 1`; only the last row is open
 * (`max: 0`) and it must be; `pct` never goes down. An empty list is valid
 * and means "no bands".
 */
export declare function validateQuoteTiers(raw: unknown): {
    ok: true;
    tiers: QuoteTier[];
} | {
    ok: false;
    issues: QuoteTierIssue[];
};
/**
 * Lenient read of a stored band list. Never throws.
 * Absent (undefined / null) = the default bands; a valid list = a copy of
 * it; anything else = no bands. A broken stored value never invents a
 * discount.
 */
export declare function parseQuoteTiers(raw: unknown): QuoteTier[];
/** 0 for the zero-decimal currencies, else 2 (mirror of the API's currencyDecimals). */
export declare function quoteMoneyDecimals(currency: string): 0 | 2;
/** SEK 1, EUR 0.05, zero-decimal currencies 1, every other currency 0.01. */
export declare function bandRoundStep(currency: string): number;
/** Index of the band holding `pieces`, -1 when none (no tiers, pieces < 1). */
export declare function tierIndexFor(tiers: readonly QuoteTier[], pieces: number): number;
/** Language-neutral label kept in the snapshot: '8-23', '144+'. */
export declare function tierLabel(tier: QuoteTier): string;
/**
 * Unit price after a band: ceil(list x (1 - pct/100) / step) x step, on
 * integers. Always a multiple of the currency's round step unless that
 * would be above the listed price, never above the listed price.
 *
 * The listed price is returned unchanged (rounded to the currency's
 * decimals) when `pct` is 0, negative, not a number or above 90, and when
 * the price is above 10,000,000.
 */
export declare function bandUnitPrice(listPrice: number, pct: number, currency: string): number;
/** unit x quantity in the currency's decimals (integer arithmetic). */
export declare function quoteLineTotal(unitPrice: number, quantity: number, currency: string): number;
/** The band of one listed price for a piece count. */
export interface BandOfPrice {
    /** -1 = no band. */
    tierIndex: number;
    pct: number;
    label: string | null;
    /** The listed price in the currency's decimals. */
    listPrice: number;
    unitPrice: number;
}
/**
 * Band and unit price of one listed price when `pieces` count towards the
 * band. The single place that joins a band to a price: `priceWithBands`
 * and the API's band resolver both call it.
 */
export declare function bandFor(tiers: readonly QuoteTier[], pieces: number, listPrice: number, currency: string): BandOfPrice;
export interface BandLineInput {
    /** Variant id. */
    key: string;
    /** Product id: the lines of one `group` count together in `model` scope. */
    group: string;
    quantity: number;
    listPrice: number;
}
export interface BandedLine extends BandLineInput {
    /** The count that chose the band. */
    pieces: number;
    /** -1 = no band. */
    tierIndex: number;
    pct: number;
    label: string | null;
    unitPrice: number;
    lineTotal: number;
}
export interface BandedBasket {
    lines: BandedLine[];
    /** Pieces of the priced lines (without `otherPieces`). */
    totalPieces: number;
    total: number;
}
/**
 * Prices lines with the bands. The order of the lines is kept.
 *
 * In the result `quantity` is the counted quantity (0 for a value that is
 * not a whole number from 1) and `listPrice` is the listed price in the
 * currency's decimals (0 for a negative or broken value).
 */
export declare function priceWithBands(lines: readonly BandLineInput[], opts: {
    tiers: readonly QuoteTier[];
    scope: QuoteTierScope;
    currency: string;
    /** Pieces that count towards the band but are not priced here (already in the basket). */
    otherPieces?: {
        total: number;
        byGroup?: Readonly<Record<string, number>>;
    };
}): BandedBasket;
