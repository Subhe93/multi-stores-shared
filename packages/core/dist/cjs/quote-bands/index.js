"use strict";
/*
 * Quantity bands of a quote request (Namez Business phase 7,
 * plans/namez-business/PHASE7-DESIGN.md, section 3).
 *
 * One pure module for both sides: the storefront uses it to show prices on
 * the product page, the API uses it to price the preview and the stored
 * request. The same input gives the same numbers on both sides, so the
 * page, the basket, the stored request and the mail agree.
 *
 * No import, no clock. Money is computed on integers (1/10000 of a unit);
 * a float is only read once, when a listed price is rounded to the
 * currency's decimals.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_QUOTE_TIERS = exports.QUOTE_BAND_MAX_PRICE = exports.QUOTE_TIER_MAX_PIECES = exports.QUOTE_TIER_MAX_PCT = exports.QUOTE_TIERS_MAX_ROWS = void 0;
exports.validateQuoteTiers = validateQuoteTiers;
exports.parseQuoteTiers = parseQuoteTiers;
exports.quoteMoneyDecimals = quoteMoneyDecimals;
exports.bandRoundStep = bandRoundStep;
exports.tierIndexFor = tierIndexFor;
exports.tierLabel = tierLabel;
exports.bandUnitPrice = bandUnitPrice;
exports.quoteLineTotal = quoteLineTotal;
exports.bandFor = bandFor;
exports.priceWithBands = priceWithBands;
exports.QUOTE_TIERS_MAX_ROWS = 8;
exports.QUOTE_TIER_MAX_PCT = 90;
exports.QUOTE_TIER_MAX_PIECES = 1_000_000;
/** A listed price above this gets no band (keeps every product below 2^53). */
exports.QUOTE_BAND_MAX_PRICE = 10_000_000;
/** The five bands of the plan (section 1.2). */
exports.DEFAULT_QUOTE_TIERS = Object.freeze([
    Object.freeze({ min: 1, max: 7, pct: 0 }),
    Object.freeze({ min: 8, max: 23, pct: 10 }),
    Object.freeze({ min: 24, max: 71, pct: 20 }),
    Object.freeze({ min: 72, max: 143, pct: 25 }),
    Object.freeze({ min: 144, max: 0, pct: 30 }),
]);
const ROW_KEYS = ['max', 'min', 'pct'];
function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}
/** A number with at most two decimals (the stored column is Decimal(5,2)). */
function hasAtMostTwoDecimals(n) {
    return Math.abs(n * 100 - Math.round(n * 100)) < 1e-9;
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
function validateQuoteTiers(raw) {
    if (!Array.isArray(raw)) {
        return { ok: false, issues: [{ code: 'NOT_A_LIST', row: null }] };
    }
    if (raw.length > exports.QUOTE_TIERS_MAX_ROWS) {
        return { ok: false, issues: [{ code: 'TOO_MANY_ROWS', row: null }] };
    }
    const issues = [];
    const rows = [];
    raw.forEach((item, i) => {
        if (!isPlainObject(item) ||
            Object.keys(item).sort().join(',') !== ROW_KEYS.join(',')) {
            issues.push({ code: 'ROW_SHAPE', row: i });
            rows.push(null);
            return;
        }
        const { min, max, pct } = item;
        let good = true;
        if (typeof min !== 'number' ||
            !Number.isInteger(min) ||
            min < 1 ||
            min > exports.QUOTE_TIER_MAX_PIECES) {
            issues.push({ code: 'MIN', row: i });
            good = false;
        }
        if (typeof max !== 'number' ||
            !Number.isInteger(max) ||
            max < 0 ||
            max > exports.QUOTE_TIER_MAX_PIECES ||
            (max !== 0 && typeof min === 'number' && Number.isInteger(min) && max < min)) {
            issues.push({ code: 'MAX', row: i });
            good = false;
        }
        if (typeof pct !== 'number' ||
            !Number.isFinite(pct) ||
            pct < 0 ||
            pct > exports.QUOTE_TIER_MAX_PCT ||
            !hasAtMostTwoDecimals(pct)) {
            issues.push({ code: 'PCT', row: i });
            good = false;
        }
        rows.push(good
            ? {
                min: min,
                max: max,
                pct: Math.round(pct * 100) / 100,
            }
            : null);
    });
    // Rules between rows, only where both rows are well-formed themselves.
    const last = rows.length - 1;
    rows.forEach((row, i) => {
        if (!row)
            return;
        if (i === 0 && row.min !== 1)
            issues.push({ code: 'FIRST_MIN', row: 0 });
        if (row.max === 0 && i !== last) {
            issues.push({ code: 'OPEN_END_NOT_LAST', row: i });
        }
        if (i === last && row.max !== 0) {
            issues.push({ code: 'LAST_NOT_OPEN', row: i });
        }
        const prev = i > 0 ? rows[i - 1] : null;
        if (!prev)
            return;
        // An open previous row is already reported; nothing can follow it.
        if (prev.max !== 0) {
            if (row.min > prev.max + 1)
                issues.push({ code: 'GAP', row: i });
            else if (row.min < prev.max + 1)
                issues.push({ code: 'OVERLAP', row: i });
        }
        if (row.pct < prev.pct)
            issues.push({ code: 'PCT_ORDER', row: i });
    });
    if (issues.length > 0)
        return { ok: false, issues };
    return { ok: true, tiers: rows.map((r) => ({ ...r })) };
}
/**
 * Lenient read of a stored band list. Never throws.
 * Absent (undefined / null) = the default bands; a valid list = a copy of
 * it; anything else = no bands. A broken stored value never invents a
 * discount.
 */
function parseQuoteTiers(raw) {
    if (raw === undefined || raw === null) {
        return exports.DEFAULT_QUOTE_TIERS.map((t) => ({ ...t }));
    }
    const checked = validateQuoteTiers(raw);
    return checked.ok ? checked.tiers : [];
}
// Currencies without a minor unit (the list of the API's currency helper).
const ZERO_DECIMAL = {
    bif: true,
    clp: true,
    djf: true,
    gnf: true,
    jpy: true,
    kmf: true,
    krw: true,
    mga: true,
    pyg: true,
    rwf: true,
    ugx: true,
    vnd: true,
    vuv: true,
    xaf: true,
    xof: true,
    xpf: true,
};
const currencyKey = (currency) => String(currency ?? '').toLowerCase();
/** 0 for the zero-decimal currencies, else 2 (mirror of the API's currencyDecimals). */
function quoteMoneyDecimals(currency) {
    return ZERO_DECIMAL[currencyKey(currency)] === true ? 0 : 2;
}
// Round step of a band price per currency. The only table of its kind: a
// later setting replaces `bandRoundStep` alone.
const ROUND_STEP = { sek: 1, eur: 0.05 };
/** SEK 1, EUR 0.05, zero-decimal currencies 1, every other currency 0.01. */
function bandRoundStep(currency) {
    const key = currencyKey(currency);
    const step = ROUND_STEP[key];
    if (step !== undefined)
        return step;
    return ZERO_DECIMAL[key] === true ? 1 : 0.01;
}
/** A listed price as both sides read it: not negative, in the currency's decimals. */
function cleanPrice(value, currency) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0)
        return 0;
    const factor = quoteMoneyDecimals(currency) === 0 ? 1 : 100;
    // Same rounding as the API's roundMoney.
    return Math.round((n + Number.EPSILON) * factor) / factor;
}
/** A whole number of pieces from 1, else 0. */
function cleanQuantity(value) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0
        ? value
        : 0;
}
function validPct(pct) {
    return (typeof pct === 'number' &&
        Number.isFinite(pct) &&
        pct > 0 &&
        pct <= exports.QUOTE_TIER_MAX_PCT);
}
/** Index of the band holding `pieces`, -1 when none (no tiers, pieces < 1). */
function tierIndexFor(tiers, pieces) {
    if (typeof pieces !== 'number' || !Number.isFinite(pieces) || pieces < 1) {
        return -1;
    }
    for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        if (pieces >= t.min && (t.max === 0 || pieces <= t.max))
            return i;
    }
    return -1;
}
/** Language-neutral label kept in the snapshot: '8-23', '144+'. */
function tierLabel(tier) {
    if (tier.max === 0)
        return `${tier.min}+`;
    return tier.max === tier.min ? `${tier.min}` : `${tier.min}-${tier.max}`;
}
/**
 * Unit price after a band: ceil(list x (1 - pct/100) / step) x step, on
 * integers. Always a multiple of the currency's round step unless that
 * would be above the listed price, never above the listed price.
 *
 * The listed price is returned unchanged (rounded to the currency's
 * decimals) when `pct` is 0, negative, not a number or above 90, and when
 * the price is above 10,000,000.
 */
function bandUnitPrice(listPrice, pct, currency) {
    const list = cleanPrice(listPrice, currency);
    if (list === 0 || !validPct(pct) || list > exports.QUOTE_BAND_MAX_PRICE)
        return list;
    const listU = Math.round(list * 10000);
    const stepU = Math.round(bandRoundStep(currency) * 10000);
    const pctBp = Math.round(pct * 100);
    // listU <= 10^11 and (10000 - pctBp) <= 10^4: the product stays below 2^53.
    const num = listU * (10000 - pctBp);
    const den = 10000 * stepU;
    const rest = num % den;
    const steps = (num - rest) / den + (rest === 0 ? 0 : 1);
    return Math.min(listU, steps * stepU) / 10000;
}
/** unit x quantity in the currency's decimals (integer arithmetic). */
function quoteLineTotal(unitPrice, quantity, currency) {
    const qty = cleanQuantity(quantity);
    const unit = Number(unitPrice);
    if (qty === 0 || !Number.isFinite(unit) || unit <= 0)
        return 0;
    const factor = quoteMoneyDecimals(currency) === 0 ? 1 : 100;
    return (Math.round((unit + Number.EPSILON) * factor) * qty) / factor;
}
/**
 * Band and unit price of one listed price when `pieces` count towards the
 * band. The single place that joins a band to a price: `priceWithBands`
 * and the API's band resolver both call it.
 */
function bandFor(tiers, pieces, listPrice, currency) {
    const list = cleanPrice(listPrice, currency);
    const index = list > exports.QUOTE_BAND_MAX_PRICE ? -1 : tierIndexFor(tiers, pieces);
    if (index < 0) {
        return {
            tierIndex: -1,
            pct: 0,
            label: null,
            listPrice: list,
            unitPrice: list,
        };
    }
    const tier = tiers[index];
    const pct = validPct(tier.pct) ? tier.pct : 0;
    return {
        tierIndex: index,
        pct,
        label: tierLabel(tier),
        listPrice: list,
        unitPrice: bandUnitPrice(list, pct, currency),
    };
}
const piecesOf = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
/**
 * Prices lines with the bands. The order of the lines is kept.
 *
 * In the result `quantity` is the counted quantity (0 for a value that is
 * not a whole number from 1) and `listPrice` is the listed price in the
 * currency's decimals (0 for a negative or broken value).
 */
function priceWithBands(lines, opts) {
    const { tiers, currency } = opts;
    const byGroup = new Map();
    let totalPieces = 0;
    for (const line of lines) {
        const qty = cleanQuantity(line.quantity);
        totalPieces += qty;
        byGroup.set(line.group, (byGroup.get(line.group) ?? 0) + qty);
    }
    const otherTotal = piecesOf(opts.otherPieces?.total);
    const otherByGroup = opts.otherPieces?.byGroup;
    const factor = quoteMoneyDecimals(currency) === 0 ? 1 : 100;
    let totalMinor = 0;
    const out = lines.map((line) => {
        const quantity = cleanQuantity(line.quantity);
        const pieces = opts.scope === 'model'
            ? (byGroup.get(line.group) ?? 0) +
                piecesOf(otherByGroup &&
                    Object.prototype.hasOwnProperty.call(otherByGroup, line.group)
                    ? otherByGroup[line.group]
                    : 0)
            : totalPieces + otherTotal;
        const band = bandFor(tiers, pieces, line.listPrice, currency);
        const lineTotal = quoteLineTotal(band.unitPrice, quantity, currency);
        totalMinor += Math.round(lineTotal * factor);
        return {
            key: line.key,
            group: line.group,
            quantity,
            listPrice: band.listPrice,
            pieces,
            tierIndex: band.tierIndex,
            pct: band.pct,
            label: band.label,
            unitPrice: band.unitPrice,
            lineTotal,
        };
    });
    return { lines: out, totalPieces, total: totalMinor / factor };
}
