/** Store app that turns the feature on for a store. */
export declare const AB_TESTING_APP_KEY = "ab_testing";
/** Largest css box and largest js box, in UTF-8 bytes (each). */
export declare const AB_CODE_MAX_BYTES = 20000;
/** Most products one experiment may target. */
export declare const AB_MAX_PRODUCTS = 50;
/** Most section selectors kept as targets of one experiment. */
export declare const AB_MAX_TARGETS = 30;
/** Results stay "not enough data" before this many whole days. */
export declare const AB_MIN_DAYS = 14;
/** ... and before each variant has this many counted visitors. */
export declare const AB_MIN_VISITORS_PER_VARIANT = 100;
/** Shape of the random first-party visitor id (cookie `msab_vid`). */
export declare const AB_VID_RE: RegExp;
/** Experiment ids one checkout body may name. */
export declare const AB_MAX_CHECKOUT_EXPERIMENTS = 10;
export type AbVariant = 'A' | 'B';
export type AbCodeWarning = 'price_reference' | 'no_targets' | 'js_used';
export type AbCodeErrorCode = 'AB_CODE_TOO_LARGE' | 'AB_CSS_FORBIDDEN' | 'AB_JS_FORBIDDEN';
/**
 * Source of the crawler pattern (case-insensitive). Same list as the
 * storefront's market routing; kept as a string so the head script can embed
 * it. Bots always get variant A and are never counted.
 */
export declare const AB_BOT_UA_SOURCE = "bot|crawl|spider|slurp|facebookexternalhit|bingpreview|lighthouse";
/** True for a crawler user agent. A missing user agent is not a bot. */
export declare function abIsBotUserAgent(userAgent: string | null | undefined): boolean;
/** Buckets per experiment: a split is expressed in 1/100 of a percent. */
export declare const AB_BUCKETS = 10000;
/**
 * FNV-1a (32 bit) over the UTF-16 code units of `key`, then the murmur3
 * fmix32 finalizer. Returns 0..9999.
 */
export declare function abBucketOfKey(key: string): number;
/** Bucket (0..9999) of one visitor in one experiment. */
export declare function abBucket(vid: string, experimentId: string): number;
/**
 * Variant of one visitor in one experiment. `splitB` is the percentage of
 * visitors that get B (1..99; out-of-range values are clamped to 0..100).
 */
export declare function abVariant(vid: string, experimentId: string, splitB: number): AbVariant;
/**
 * `abBucketOfKey` as a JavaScript function expression (argument: the key
 * `vid + ':' + experimentId`), for the inline head script of the storefront.
 * A test evaluates this string and compares it with `abBucketOfKey` on
 * thousands of ids: the two can never drift apart unnoticed.
 */
export declare const AB_BUCKET_JS: string;
/** UTF-8 byte length of a string (lone surrogates count as 3 bytes). */
export declare function abUtf8Bytes(text: string): number;
/** The stored form of a code box: control characters removed. */
export declare function abCleanCode(raw: unknown): string;
/**
 * The css box as a browser reads its identifiers: comments removed and CSS
 * escapes decoded (a backslash followed by up to six hex digits, or by one
 * literal character), so a token written with escapes is checked like the
 * plain one.
 */
export declare function abDecodeCssEscapes(css: string): string;
/** Selector of a section: by id for a uuid, by key for anything else. */
export declare function abSectionSelector(idOrKey: string): string;
/**
 * Section selectors named in the code, normalized to
 * `[data-section-id="..."]` / `[data-section-key="..."]`, in order of first
 * appearance, without duplicates, at most AB_MAX_TARGETS. Also reads
 * `ab.section('...')` calls of the js box.
 */
export declare function extractAbTargets(css: string, js: string): string[];
/**
 * Non-blocking remarks on the code, shown in the admin form:
 * `price_reference` (the code names a price selector: experiment code must
 * never change the displayed price), `no_targets` (no section selector, so a
 * template change cannot be detected), `js_used` (prefer CSS).
 */
export declare function abCodeWarnings(css: string, js: string, targets?: readonly string[]): AbCodeWarning[];
export type AbCodeCheck = {
    ok: true;
    css: string;
    js: string;
    css_bytes: number;
    js_bytes: number;
    targets: string[];
    warnings: AbCodeWarning[];
} | {
    ok: false;
    code: AbCodeErrorCode;
    field: 'css' | 'js';
};
/**
 * Check of the two code boxes at save time. Returns the cleaned code with
 * its targets and warnings, or the first blocking problem.
 */
export declare function validateAbCode(rawCss: unknown, rawJs: unknown): AbCodeCheck;
/** conversions / visitors with 4 decimals; null without visitors. */
export declare function abRate(conversions: number, visitors: number): number | null;
export type AbNotEnoughReason = 'days' | 'sample';
/** Whether the two thresholds are met, and which are not. */
export declare function abEnoughData(daysRunning: number, visitorsA: number, visitorsB: number): {
    enough: boolean;
    reasons: AbNotEnoughReason[];
};
/**
 * Probability that the conversion rate of B is higher than that of A.
 * Beta-Binomial with a uniform prior: A ~ Beta(1 + cA, 1 + nA - cA),
 * B ~ Beta(1 + cB, 1 + nB - cB); exact closed form (a finite sum), so the
 * same input always gives the same output. 4 decimals, 0..1.
 */
export declare function abProbabilityBBeatsA(conversionsA: number, visitorsA: number, conversionsB: number, visitorsB: number): number;
