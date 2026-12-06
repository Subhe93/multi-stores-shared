/*
 * A/B experiments on storefront product pages (M181).
 *
 * The only place the bucket function, the limits, the code checks and the
 * result maths exist: the api computes the variant with `abVariant`, the
 * storefront head script embeds the very same function as source text
 * (`AB_BUCKET_JS`), and the dashboard shows live warnings with
 * `abCodeWarnings`. Pure code: no imports, no randomness, no clock.
 */

/** Store app that turns the feature on for a store. */
export const AB_TESTING_APP_KEY = 'ab_testing';

/** Largest css box and largest js box, in UTF-8 bytes (each). */
export const AB_CODE_MAX_BYTES = 20000;
/** Most products one experiment may target. */
export const AB_MAX_PRODUCTS = 50;
/** Most section selectors kept as targets of one experiment. */
export const AB_MAX_TARGETS = 30;
/** Results stay "not enough data" before this many whole days. */
export const AB_MIN_DAYS = 14;
/** ... and before each variant has this many counted visitors. */
export const AB_MIN_VISITORS_PER_VARIANT = 100;
/** Shape of the random first-party visitor id (cookie `msab_vid`). */
export const AB_VID_RE = /^[A-Za-z0-9_-]{16,40}$/;
/** Experiment ids one checkout body may name. */
export const AB_MAX_CHECKOUT_EXPERIMENTS = 10;

export type AbVariant = 'A' | 'B';
export type AbCodeWarning = 'price_reference' | 'no_targets' | 'js_used';
export type AbCodeErrorCode =
  | 'AB_CODE_TOO_LARGE'
  | 'AB_CSS_FORBIDDEN'
  | 'AB_JS_FORBIDDEN';

// -- Bots --------------------------------------------------------------------

/**
 * Source of the crawler pattern (case-insensitive). Same list as the
 * storefront's market routing; kept as a string so the head script can embed
 * it. Bots always get variant A and are never counted.
 */
export const AB_BOT_UA_SOURCE =
  'bot|crawl|spider|slurp|facebookexternalhit|bingpreview|lighthouse';

const BOT_UA_RE = new RegExp(AB_BOT_UA_SOURCE, 'i');

/** True for a crawler user agent. A missing user agent is not a bot. */
export function abIsBotUserAgent(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && BOT_UA_RE.test(userAgent);
}

// -- Bucket ------------------------------------------------------------------

/** Buckets per experiment: a split is expressed in 1/100 of a percent. */
export const AB_BUCKETS = 10000;

/**
 * FNV-1a (32 bit) over the UTF-16 code units of `key`, then the murmur3
 * fmix32 finalizer. Returns 0..9999.
 */
export function abBucketOfKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % AB_BUCKETS;
}

/** Bucket (0..9999) of one visitor in one experiment. */
export function abBucket(vid: string, experimentId: string): number {
  return abBucketOfKey(vid + ':' + experimentId);
}

/**
 * Variant of one visitor in one experiment. `splitB` is the percentage of
 * visitors that get B (1..99; out-of-range values are clamped to 0..100).
 */
export function abVariant(
  vid: string,
  experimentId: string,
  splitB: number,
): AbVariant {
  const split = Number.isFinite(splitB)
    ? Math.min(100, Math.max(0, Math.floor(splitB)))
    : 0;
  return abBucket(vid, experimentId) < split * 100 ? 'B' : 'A';
}

/**
 * `abBucketOfKey` as a JavaScript function expression (argument: the key
 * `vid + ':' + experimentId`), for the inline head script of the storefront.
 * A test evaluates this string and compares it with `abBucketOfKey` on
 * thousands of ids: the two can never drift apart unnoticed.
 */
export const AB_BUCKET_JS =
  'function(k){var h=2166136261,i=0;for(;i<k.length;i++){h^=k.charCodeAt(i);h=Math.imul(h,16777619)}' +
  'h^=h>>>16;h=Math.imul(h,2246822507);h^=h>>>13;h=Math.imul(h,3266489909);h^=h>>>16;return(h>>>0)%10000}';

// -- Code checks -------------------------------------------------------------

/** UTF-8 byte length of a string (lone surrogates count as 3 bytes). */
export function abUtf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

/** Control characters except tab, line feed and carriage return. */
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** The stored form of a code box: control characters removed. */
export function abCleanCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(CONTROL_CHARS_RE, '') : '';
}

const CSS_FORBIDDEN_RE = /@import|<\/style|expression\s*\(|javascript\s*:/i;

const CSS_COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const CSS_ESCAPE_RE = /\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\([^\n\r\f])/g;

/**
 * The css box as a browser reads its identifiers: comments removed and CSS
 * escapes decoded (a backslash followed by up to six hex digits, or by one
 * literal character), so a token written with escapes is checked like the
 * plain one.
 */
export function abDecodeCssEscapes(css: string): string {
  return css
    .replace(CSS_COMMENT_RE, '')
    .replace(CSS_ESCAPE_RE, (_m: string, hex?: string, ch?: string) => {
      if (hex === undefined) return ch ?? '';
      const cp = parseInt(hex, 16);
      return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)
        ? String.fromCodePoint(cp)
        : String.fromCharCode(0xfffd);
    });
}

/**
 * Whether the css box holds a forbidden token, written plainly or with CSS
 * escapes / comments inside it. A lint for the trusted admin who writes the
 * code (the js box can do far more), not a security boundary.
 */
function cssForbidden(css: string): boolean {
  return (
    CSS_FORBIDDEN_RE.test(css) || CSS_FORBIDDEN_RE.test(abDecodeCssEscapes(css))
  );
}

const JS_FORBIDDEN_RE = /<\/script/i;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Selector of a section: by id for a uuid, by key for anything else. */
export function abSectionSelector(idOrKey: string): string {
  return UUID_RE.test(idOrKey)
    ? `[data-section-id="${idOrKey}"]`
    : `[data-section-key="${idOrKey}"]`;
}

/**
 * Section selectors named in the code, normalized to
 * `[data-section-id="..."]` / `[data-section-key="..."]`, in order of first
 * appearance, without duplicates, at most AB_MAX_TARGETS. Also reads
 * `ab.section('...')` calls of the js box.
 */
export function extractAbTargets(css: string, js: string): string[] {
  const found: string[] = [];
  const add = (selector: string) => {
    if (found.length < AB_MAX_TARGETS && !found.includes(selector)) {
      found.push(selector);
    }
  };
  const attrRe =
    /\[\s*data-section-(id|key)\s*=\s*(\\?["']?)([A-Za-z0-9_-]{1,80})\2\s*\]/g;
  for (const text of [css, js]) {
    for (const m of text.matchAll(attrRe)) {
      add(`[data-section-${m[1]}="${m[3]}"]`);
    }
  }
  const callRe = /\bab\s*\.\s*section\s*\(\s*(["'])([A-Za-z0-9_-]{1,80})\1\s*\)/g;
  for (const m of js.matchAll(callRe)) add(abSectionSelector(m[2]));
  return found;
}

const PRICE_REFERENCE_RE = /product-price|data-product-price|\bprice\b/i;

/**
 * Non-blocking remarks on the code, shown in the admin form:
 * `price_reference` (the code names a price selector: experiment code must
 * never change the displayed price), `no_targets` (no section selector, so a
 * template change cannot be detected), `js_used` (prefer CSS).
 */
export function abCodeWarnings(
  css: string,
  js: string,
  targets: readonly string[] = extractAbTargets(css, js),
): AbCodeWarning[] {
  const warnings: AbCodeWarning[] = [];
  if (PRICE_REFERENCE_RE.test(css) || PRICE_REFERENCE_RE.test(js)) {
    warnings.push('price_reference');
  }
  if ((css.trim() || js.trim()) && targets.length === 0) {
    warnings.push('no_targets');
  }
  if (js.trim()) warnings.push('js_used');
  return warnings;
}

export type AbCodeCheck =
  | {
      ok: true;
      css: string;
      js: string;
      css_bytes: number;
      js_bytes: number;
      targets: string[];
      warnings: AbCodeWarning[];
    }
  | { ok: false; code: AbCodeErrorCode; field: 'css' | 'js' };

/**
 * Check of the two code boxes at save time. Returns the cleaned code with
 * its targets and warnings, or the first blocking problem.
 */
export function validateAbCode(rawCss: unknown, rawJs: unknown): AbCodeCheck {
  const css = abCleanCode(rawCss);
  const js = abCleanCode(rawJs);
  const cssBytes = abUtf8Bytes(css);
  const jsBytes = abUtf8Bytes(js);
  if (cssBytes > AB_CODE_MAX_BYTES) {
    return { ok: false, code: 'AB_CODE_TOO_LARGE', field: 'css' };
  }
  if (jsBytes > AB_CODE_MAX_BYTES) {
    return { ok: false, code: 'AB_CODE_TOO_LARGE', field: 'js' };
  }
  if (cssForbidden(css)) {
    return { ok: false, code: 'AB_CSS_FORBIDDEN', field: 'css' };
  }
  if (JS_FORBIDDEN_RE.test(js)) {
    return { ok: false, code: 'AB_JS_FORBIDDEN', field: 'js' };
  }
  const targets = extractAbTargets(css, js);
  return {
    ok: true,
    css,
    js,
    css_bytes: cssBytes,
    js_bytes: jsBytes,
    targets,
    warnings: abCodeWarnings(css, js, targets),
  };
}

// -- Results -----------------------------------------------------------------

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function count(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** conversions / visitors with 4 decimals; null without visitors. */
export function abRate(conversions: number, visitors: number): number | null {
  const n = count(visitors);
  if (n === 0) return null;
  return round4(Math.min(count(conversions), n) / n);
}

export type AbNotEnoughReason = 'days' | 'sample';

/** Whether the two thresholds are met, and which are not. */
export function abEnoughData(
  daysRunning: number,
  visitorsA: number,
  visitorsB: number,
): { enough: boolean; reasons: AbNotEnoughReason[] } {
  const reasons: AbNotEnoughReason[] = [];
  if (!(daysRunning >= AB_MIN_DAYS)) reasons.push('days');
  if (
    !(visitorsA >= AB_MIN_VISITORS_PER_VARIANT) ||
    !(visitorsB >= AB_MIN_VISITORS_PER_VARIANT)
  ) {
    reasons.push('sample');
  }
  return { enough: reasons.length === 0, reasons };
}

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028,
  771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** ln(Gamma(x)) for x > 0 (Lanczos, g = 7). */
function lnGamma(x: number): number {
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  }
  const z = x - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < 9; i++) sum += LANCZOS[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

function lnBeta(a: number, b: number): number {
  return lnGamma(a) + lnGamma(b) - lnGamma(a + b);
}

/**
 * Probability that the conversion rate of B is higher than that of A.
 * Beta-Binomial with a uniform prior: A ~ Beta(1 + cA, 1 + nA - cA),
 * B ~ Beta(1 + cB, 1 + nB - cB); exact closed form (a finite sum), so the
 * same input always gives the same output. 4 decimals, 0..1.
 */
export function abProbabilityBBeatsA(
  conversionsA: number,
  visitorsA: number,
  conversionsB: number,
  visitorsB: number,
): number {
  const nA = count(visitorsA);
  const nB = count(visitorsB);
  const cA = Math.min(count(conversionsA), nA);
  const cB = Math.min(count(conversionsB), nB);
  const alphaA = 1 + cA;
  const betaA = 1 + nA - cA;
  const alphaB = 1 + cB;
  const betaB = 1 + nB - cB;
  const base = lnBeta(alphaA, betaA);
  let total = 0;
  for (let i = 0; i < alphaB; i++) {
    total += Math.exp(
      lnBeta(alphaA + i, betaA + betaB) -
        Math.log(betaB + i) -
        lnBeta(1 + i, betaB) -
        base,
    );
  }
  // The sum is P(rate of B > rate of A); rounding noise is clamped to 0..1.
  return round4(Math.min(1, Math.max(0, total)));
}
