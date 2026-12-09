/*
 * Tests for @multi-stores/core/supplier-price (Namez Business phase 3,
 * PHASE3-DESIGN.md sections 3.2 and 14.3, spec T-U1).
 * Runs against the committed builds (dist/esm and dist/cjs).
 *
 * Expected values come from three sources, none of them the module:
 *   1. fixtures/supplier-price.vectors.json (Python rational arithmetic);
 *   2. the design's hand table, typed in below;
 *   3. `reference()` in this file: exact rationals as numerator/denominator
 *      pairs with a remainder test (another formulation than the module's).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import * as esm from '../dist/esm/supplier-price/index.js';

const require = createRequire(import.meta.url);
const cjs = require('../dist/cjs/supplier-price/index.js');
const vectors = JSON.parse(
  readFileSync(new URL('../fixtures/supplier-price.vectors.json', import.meta.url), 'utf8'),
);
const source = readFileSync(new URL('../src/supplier-price/index.ts', import.meta.url), 'utf8');

const BUILDS = [
  ['esm', esm],
  ['cjs', cjs],
];
const R = vectors.rules;
const SEK = R.SEK;
const EUR = R.EUR;
const rule = (over = {}) => ({ multiplier: '2', fx_rate: '11.05', round_step: '1', round_mode: 'up', ...over });

// ---- independent reference ---------------------------------------------------
/** Decimal text to an exact fraction [numerator, denominator]. */
function frac(text) {
  const [int, dec = ''] = text.split('.');
  return [BigInt(int + dec), 10n ** BigInt(dec.length)];
}
/** Exact reference of the rule: [price in 1/100, product as a fraction]. */
function reference(base, r) {
  const [bn, bd] = frac(base);
  const [mn, md] = frac(r.multiplier);
  const [fn, fd] = frac(r.fx_rate);
  const [sn, sd] = frac(r.round_step);
  // product / step = (bn mn fn sd) / (bd md fd sn)
  const num = bn * mn * fn * sd;
  const den = bd * md * fd * sn;
  const whole = num / den;
  const rest = num % den;
  let steps;
  if (r.round_mode === 'up') steps = rest === 0n ? whole : whole + 1n;
  else steps = 2n * rest >= den ? whole + 1n : whole;
  if (steps === 0n) steps = 1n;
  // price in 1/100 = steps x step x 100
  const cents = (steps * sn * 100n) / sd;
  return { cents, productNum: bn * mn * fn, productDen: bd * md * fd };
}
const centsText = (c) => `${c / 100n}.${String(c % 100n).padStart(2, '0')}`;
const toCents = (text) => {
  const [n, d] = frac(text);
  assert.equal(100n % d === 0n || d === 1n, true);
  return (n * 100n) / d;
};
/** The naive float formula (what a `ceil(price * factor / step) * step` site computes). */
const floatSale = (base, r) =>
  (
    Math.ceil((Number(base) * Number(r.multiplier) * Number(r.fx_rate)) / Number(r.round_step)) *
    Number(r.round_step)
  ).toFixed(2);

/** Small deterministic generator (no Math.random: the run is repeatable). */
function lcg(seed) {
  let s = BigInt(seed);
  return (n) => {
    s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n);
    return Number((s >> 33n) % BigInt(n));
  };
}

describe('module shape', () => {
  test('both builds export the same names', () => {
    assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort());
    assert.deepEqual(Object.keys(esm).sort(), [
      'PRICE_BASE_MAX_PLACES',
      'SALE_PRICE_MAX',
      'changePct',
      'salePrice',
      'subtractMoney',
      'validatePriceRule',
    ]);
    assert.equal(esm.SALE_PRICE_MAX, '9999999.99');
    assert.equal(esm.PRICE_BASE_MAX_PLACES, 4);
  });

  test('the source is pure: no import, no clock, no float arithmetic', () => {
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\s\/\/ .*$/gm, '');
    for (const banned of [
      /\bimport\b/, /\brequire\s*\(/, /\bNumber\s*\(/, /\bparseFloat\b/, /\bparseInt\b/,
      /\bMath\./, /\bDate\b/, /\bconsole\./, /\btoFixed\b/, /\bprocess\./,
    ]) {
      assert.equal(banned.test(code), false, `source must not use ${banned}`);
    }
  });
});

describe('salePrice: independent vectors', () => {
  for (const [name, mod] of BUILDS) {
    test(`${name}: every vector of the fixture (${vectors.sale.length})`, () => {
      assert.ok(vectors.sale.length >= 900);
      for (const c of vectors.sale) {
        assert.equal(mod.salePrice(c.base, R[c.rule]), c.expected, `${c.base} with ${c.rule}`);
      }
    });
  }

  test('the fixture agrees with the reference of this file', () => {
    for (const c of vectors.sale) {
      const ref = reference(c.base, R[c.rule]);
      const expected = ref.cents > 999_999_999n ? null : centsText(ref.cents);
      assert.equal(c.expected, expected, `${c.base} with ${c.rule}`);
    }
  });

  test('the hand table of the design (section 14.3), typed in', () => {
    // base EUR, SEK (x 2 x 11.05, up to 1), EUR (x 2.5, up to 0.05)
    const table = [
      ['3.13', '70.00', '7.85'],
      ['3.40', '76.00', '8.50'],
      ['1.00', '23.00', '2.50'],
      ['10.00', '221.00', '25.00'],
      ['2.00', '45.00', '5.00'],
      ['20.00', '442.00', '50.00'],
      ['0.95', '21.00', '2.40'],
      ['4.5248', '100.00', '11.35'],
      ['4.5249', '101.00', '11.35'],
      ['21.50', '476.00', '53.75'],
      ['100.00', '2210.00', '250.00'],
      ['0.01', '1.00', '0.05'],
      ['7.69', '170.00', '19.25'],
      ['1.06', '24.00', '2.65'],
      ['1.62', '36.00', '4.05'],
      ['3.24', '72.00', '8.10'],
    ];
    const sek = { multiplier: '2', fx_rate: '11.05', round_step: '1', round_mode: 'up' };
    const eur = { multiplier: '2.5', fx_rate: '1', round_step: '0.05', round_mode: 'up' };
    for (const [name, mod] of BUILDS) {
      for (const [base, s, e] of table) {
        assert.equal(mod.salePrice(base, sek), s, `${name} SEK ${base}`);
        assert.equal(mod.salePrice(base, eur), e, `${name} EUR ${base}`);
      }
    }
    assert.equal(vectors.sale.filter((c) => c.set === 'design-table').length, 32);
  });

  test('the example line of the price screen: 3.13 EUR x 2 x 11.05 = 69.173, shown 70', () => {
    assert.equal(esm.salePrice('3.13', SEK), '70.00');
    assert.equal(vectors.sale.find((c) => c.base === '3.13' && c.rule === 'SEK').exact, '69.173');
  });

  test('a value already on the step stays (221, not 222)', () => {
    assert.equal(esm.salePrice('10', SEK), '221.00');
    assert.equal(esm.salePrice('10.0000', SEK), '221.00');
    assert.equal(esm.salePrice('10.0001', SEK), '222.00');
    assert.equal(esm.salePrice('3.4', EUR), '8.50');
    assert.equal(esm.salePrice('3.4001', EUR), '8.55');
  });

  test('the model example of section 5.1: 76 / 87 / 98, base 76.00, adjustments 0 / 11 / 22', () => {
    const m = vectors.model;
    const targets = {};
    for (const [size, base] of Object.entries(m.bases)) targets[size] = esm.salePrice(base, R[m.rule]);
    assert.deepEqual(targets, m.targets);
    assert.deepEqual(targets, { S: '76.00', M: '76.00', L: '76.00', XL: '76.00', XXL: '87.00', '3XL': '98.00' });
    assert.equal(m.base_price, '76.00');
    for (const size of Object.keys(targets)) {
      const adj = esm.subtractMoney(targets[size], m.base_price);
      assert.equal(adj, m.adjustments[size]);
      // base_price + adjustment gives the target back
      assert.equal(esm.subtractMoney(targets[size], adj), m.base_price);
    }
    assert.deepEqual(
      [m.adjustments.S, m.adjustments.XXL, m.adjustments['3XL']],
      ['0.00', '11.00', '22.00'],
    );
  });
});

describe('salePrice: where floating point gives a wrong step', () => {
  test('the three rows of the design: float 2.70 / 4.10 / 8.15, exact 2.65 / 4.05 / 8.10', () => {
    for (const [base, exact, float] of [
      ['1.06', '2.65', '2.70'],
      ['1.62', '4.05', '4.10'],
      ['3.24', '8.10', '8.15'],
    ]) {
      assert.equal(floatSale(base, EUR), float, `float arithmetic for ${base}`);
      for (const [name, mod] of BUILDS) assert.equal(mod.salePrice(base, EUR), exact, `${name} ${base}`);
    }
  });

  test('every float trap of the fixture: the float formula is wrong here, the module is exact', () => {
    assert.ok(vectors.float_traps.length >= 40);
    const rulesSeen = new Set();
    for (const c of vectors.float_traps) {
      rulesSeen.add(c.rule);
      assert.notEqual(c.float, c.expected);
      // The trap is real on this engine too (same IEEE-754 doubles).
      assert.equal(floatSale(c.base, R[c.rule]), c.float, `float arithmetic for ${c.base} with ${c.rule}`);
      assert.equal(centsText(reference(c.base, R[c.rule]).cents), c.expected);
      for (const [name, mod] of BUILDS) {
        assert.equal(mod.salePrice(c.base, R[c.rule]), c.expected, `${name}: ${c.base} with ${c.rule}`);
      }
    }
    // SEK has traps too, above the range the design looked at (90.00 x 2 x 11.05 = 1989).
    assert.ok(rulesSeen.has('SEK') && rulesSeen.has('EUR') && rulesSeen.has('SEK_STEP5'));
    assert.equal(esm.salePrice('90.00', SEK), '1989.00');
    assert.equal(floatSale('90.00', SEK), '1990.00');
  });

  test('the scan counts recorded in the fixture hold on this engine (EUR and SEK, 0.01 to 50.00)', () => {
    for (const name of ['EUR', 'SEK']) {
      const scan = vectors.float_scans.find((s) => s.rule === name && s.base_places === 2 && s.to === '50.00');
      let differs = 0;
      for (let i = 1; i <= 5000; i++) {
        const base = `${Math.floor(i / 100)}.${String(i % 100).padStart(2, '0')}`;
        const exact = centsText(reference(base, R[name]).cents);
        assert.equal(esm.salePrice(base, R[name]), exact, `${name} ${base}`);
        if (floatSale(base, R[name]) !== exact) differs++;
      }
      assert.equal(differs, scan.float_differs, name);
    }
    // In SEK no base up to 50.00 is affected (design 14.3); in EUR 96 are.
    assert.equal(vectors.float_scans.find((s) => s.rule === 'SEK' && s.to === '50.00' && s.base_places === 2).float_differs, 0);
    assert.equal(vectors.float_scans.find((s) => s.rule === 'EUR' && s.to === '50.00' && s.base_places === 2).float_differs, 96);
  });
});

describe('salePrice: rounding modes', () => {
  const nearest1 = rule({ multiplier: '1', fx_rate: '1', round_step: '1', round_mode: 'nearest' });
  const up1 = rule({ multiplier: '1', fx_rate: '1', round_step: '1', round_mode: 'up' });

  test('up: anything above a step goes to the next one', () => {
    assert.equal(esm.salePrice('7', up1), '7.00');
    assert.equal(esm.salePrice('7.0001', up1), '8.00');
    assert.equal(esm.salePrice('7.5', up1), '8.00');
    assert.equal(esm.salePrice('7.9999', up1), '8.00');
    assert.equal(esm.salePrice('0.0001', up1), '1.00');
  });

  test('nearest: below half down, half and above up', () => {
    assert.equal(esm.salePrice('7.4999', nearest1), '7.00');
    assert.equal(esm.salePrice('7.5', nearest1), '8.00');
    assert.equal(esm.salePrice('7.5001', nearest1), '8.00');
    assert.equal(esm.salePrice('8.4999', nearest1), '8.00');
    assert.equal(esm.salePrice('8.5', nearest1), '9.00');
    const five = rule({ multiplier: '1', fx_rate: '1', round_step: '0.05', round_mode: 'nearest' });
    assert.equal(esm.salePrice('2.6249', five), '2.60');
    assert.equal(esm.salePrice('2.625', five), '2.65');
    assert.equal(esm.salePrice('2.65', five), '2.65');
    // SEK rule, nearest: 69.173 -> 69, 75.14 -> 75, 99.99808 -> 100, 20.995 -> 21
    assert.equal(esm.salePrice('3.13', R.SEK_NEAREST), '69.00');
    assert.equal(esm.salePrice('3.40', R.SEK_NEAREST), '75.00');
    assert.equal(esm.salePrice('4.5248', R.SEK_NEAREST), '100.00');
    assert.equal(esm.salePrice('0.95', R.SEK_NEAREST), '21.00');
  });

  test('nearest never gives zero: a tiny product becomes one step', () => {
    assert.equal(esm.salePrice('0.4999', nearest1), '1.00');
    assert.equal(esm.salePrice('0.0001', nearest1), '1.00');
    assert.equal(esm.salePrice('0.01', R.SEK_NEAREST), '1.00'); // 0.221
    assert.equal(esm.salePrice('0.01', R.EUR_NEAREST), '0.05'); // 0.025: half, up anyway
    assert.equal(esm.salePrice('0.0001', R.EUR_NEAREST), '0.05'); // 0.00025
    assert.equal(esm.salePrice('0.0001', R.SMALLEST_NEAREST), '1000.00');
    assert.equal(esm.salePrice('0.0001', R.SMALLEST), '0.01');
  });
});

describe('salePrice: the base', () => {
  test('one to four places and no places are the same amount', () => {
    for (const r of [SEK, EUR, R.ODD_UP]) {
      const want = esm.salePrice('3.4', r);
      for (const text of ['3.40', '3.400', '3.4000']) assert.equal(esm.salePrice(text, r), want);
      assert.equal(esm.salePrice('3', r), esm.salePrice('3.0000', r));
    }
    assert.equal(esm.salePrice('0.1', SEK), '3.00'); // 2.21
    assert.equal(esm.salePrice('0.12', SEK), '3.00'); // 2.652
    assert.equal(esm.salePrice('0.123', SEK), '3.00'); // 2.7183
    assert.equal(esm.salePrice('0.1358', SEK), '4.00'); // 3.00118
    assert.equal(esm.salePrice('0.1357', SEK), '3.00'); // 2.99897
  });

  test('zero, negative, more than four places and non-numeric text give null', () => {
    const bad = [
      '0', '0.0', '0.00', '0.0000', '-0', '-1', '-3.13', '+3.13', '3.13000', '0.00001', '1.23456',
      '', ' ', ' 3.13', '3.13 ', '3,13', '3.', '.5', '03.13', '00', '1e2', '1E2', '0x10', '3.13.1',
      'NaN', 'Infinity', '-Infinity', 'abc', '3.13kr', '١٢', '3\n', '1_000', '1 000', 'null',
      '1234567890123', // 13 integer digits
    ];
    for (const [name, mod] of BUILDS) {
      for (const b of bad) assert.equal(mod.salePrice(b, SEK), null, `${name}: ${JSON.stringify(b)}`);
    }
  });

  test('a value that is not a string gives null (never coerced)', () => {
    for (const b of [3.13, 0, 1, NaN, Infinity, 313n, null, undefined, true, {}, [], ['3.13'],
      { toString: () => '3.13' }, new String('3.13')]) {
      for (const [, mod] of BUILDS) assert.equal(mod.salePrice(b, SEK), null);
    }
  });

  test('a broken rule never invents a price', () => {
    const broken = [
      rule({ multiplier: '0' }), rule({ multiplier: '' }), rule({ multiplier: 2 }), rule({ multiplier: '1000.0001' }),
      rule({ multiplier: '2.00001' }), rule({ multiplier: '-2' }),
      rule({ fx_rate: '0' }), rule({ fx_rate: 11.05 }), rule({ fx_rate: '100000.000001' }), rule({ fx_rate: '11.0500001' }),
      rule({ round_step: '0' }), rule({ round_step: '0.001' }), rule({ round_step: '1000.01' }), rule({ round_step: 1 }),
      rule({ round_mode: 'down' }), rule({ round_mode: 'UP' }), rule({ round_mode: undefined }),
      {}, null, undefined, 'rule', 5, [], [SEK],
    ];
    for (const [, mod] of BUILDS) for (const r of broken) assert.equal(mod.salePrice('3.13', r), null);
  });

  test('above 9,999,999.99 there is no price; the limit itself is a price', () => {
    const one = rule({ multiplier: '1', fx_rate: '1', round_step: '0.01' });
    assert.equal(esm.salePrice('9999999.99', one), '9999999.99');
    assert.equal(esm.salePrice('9999999.9899', one), '9999999.99');
    assert.equal(esm.salePrice('9999999.9901', one), null);
    assert.equal(esm.salePrice('10000000', one), null);
    const whole = rule({ multiplier: '1', fx_rate: '1', round_step: '1' });
    assert.equal(esm.salePrice('9999999', whole), '9999999.00');
    assert.equal(esm.salePrice('9999999.0001', whole), null);
    // 452488.6877 x 22.1 = 9999999.99817 -> 10000000 with step 1: refused
    assert.equal(esm.salePrice('452488.6877', SEK), null);
    assert.equal(esm.salePrice('452488.6425', SEK), '9999999.00'); // 9999998.99925
    assert.equal(esm.salePrice('0.0001', R.LARGEST), '10000.00'); // 0.0001 x 1000 x 100000
    assert.equal(esm.salePrice('99.9999', R.LARGEST), null);
    assert.equal(esm.salePrice('999999999999.9999', R.LARGEST), null);
    assert.equal(esm.salePrice('9999', R.BIG_STEP), '10000.00');
    assert.equal(esm.salePrice('9999000', R.BIG_STEP), '9999000.00');
    assert.equal(esm.salePrice('9999000.0001', R.BIG_STEP), null);
    const nulls = vectors.sale.filter((c) => c.expected === null).length;
    assert.ok(nulls >= 50);
  });
});

describe('salePrice: properties against the reference', () => {
  test('5,000 generated cases: positive multiple of the step, within one step of the exact product', () => {
    const next = lcg(20261209);
    const places = (n, p) => (p === 0 ? String(n) : `${n}.${String(next(10 ** p)).padStart(p, '0')}`);
    let checked = 0;
    let refused = 0;
    for (let i = 0; i < 5000; i++) {
      const r = {
        multiplier: places(next(next(2) ? 5 : 1001), next(5)),
        fx_rate: places(next(next(2) ? 20 : 100000), next(7)),
        round_step: ['0.01', '0.05', '0.1', '0.5', '1', '5', '10', '100', '1000', places(next(1000), 2)][next(10)],
        round_mode: next(2) ? 'up' : 'nearest',
      };
      if (!esm.validatePriceRule(r).ok) continue;
      const base = places(next(next(3) ? 100 : 100000), next(5));
      const got = esm.salePrice(base, r);
      assert.equal(got, cjs.salePrice(base, r));
      if (!/[1-9]/.test(base)) {
        assert.equal(got, null);
        continue;
      }
      const ref = reference(base, r);
      if (ref.cents > 999_999_999n) {
        assert.equal(got, null, `${base} ${JSON.stringify(r)}`);
        refused++;
        continue;
      }
      assert.equal(got, centsText(ref.cents), `${base} ${JSON.stringify(r)}`);
      assert.match(got, /^(0|[1-9][0-9]*)\.[0-9]{2}$/);
      const cents = toCents(got);
      const step = toCents(r.round_step);
      assert.ok(cents > 0n, 'a price is never zero or negative');
      assert.equal(cents % step, 0n, 'a price is a whole multiple of the step');
      // Compare price and exact product as fractions over (100 x productDen).
      const price = cents * ref.productDen;
      const product = ref.productNum * 100n;
      const stepScaled = step * ref.productDen;
      if (r.round_mode === 'up') {
        assert.ok(price >= product, 'round up never goes below the product');
        assert.ok(price - product < stepScaled, 'round up adds less than one step');
      } else if (cents > step) {
        const diff = price > product ? price - product : product - price;
        assert.ok(2n * diff <= stepScaled, 'nearest is within half a step');
      }
      checked++;
    }
    assert.ok(checked >= 2500, `checked ${checked}`);
    assert.ok(refused > 20, `refused ${refused}`);
  });

  test('a higher base never gives a lower price', () => {
    for (const r of [SEK, EUR, R.SEK_NEAREST, R.EUR_NEAREST, R.ODD_UP, R.ODD_NEAREST, R.SEK_STEP5]) {
      let last = 0n;
      for (let i = 1; i <= 3000; i++) {
        const base = `${Math.floor(i / 100)}.${String(i % 100).padStart(2, '0')}`;
        const cents = toCents(esm.salePrice(base, r));
        assert.ok(cents >= last, `${base}`);
        last = cents;
      }
    }
  });

  test('the rule object and a frozen rule are left alone', () => {
    const r = Object.freeze({ ...SEK });
    assert.equal(esm.salePrice('3.13', r), '70.00');
    assert.deepEqual(r, SEK);
    // Extra keys of a stored rule row are ignored.
    assert.equal(
      esm.salePrice('3.13', { ...SEK, currency: 'SEK', scope: 'GLOBAL', scope_ref: null, fx_set_at: '2026-12-08' }),
      '70.00',
    );
  });
});

describe('validatePriceRule', () => {
  const issues = (raw) => {
    const r = esm.validatePriceRule(raw);
    assert.deepEqual(cjs.validatePriceRule(raw), r);
    return r.ok ? [] : r.issues;
  };

  test('the launch rules pass and only the four fields come back', () => {
    assert.deepEqual(esm.validatePriceRule(SEK), { ok: true, rule: { ...SEK } });
    assert.deepEqual(esm.validatePriceRule(EUR), { ok: true, rule: { ...EUR } });
    const row = { currency: 'SEK', scope: 'GLOBAL', scope_ref: null, ...SEK, fx_set_at: '2026-12-08' };
    const res = esm.validatePriceRule(row);
    assert.deepEqual(res, { ok: true, rule: { ...SEK } });
    assert.notEqual(res.rule, row);
    assert.deepEqual(Object.keys(res.rule), ['multiplier', 'fx_rate', 'round_step', 'round_mode']);
    for (const name of Object.keys(R)) assert.equal(esm.validatePriceRule(R[name]).ok, true, name);
  });

  test('multiplier: 0.0001 to 1000, at most 4 places', () => {
    for (const ok of ['0.0001', '0.5', '1', '2', '2.5', '2.0000', '999.9999', '1000', '1000.0000']) {
      assert.deepEqual(issues(rule({ multiplier: ok })), [], ok);
    }
    for (const bad of ['0', '0.0000', '0.00001', '0.00009', '1000.0001', '1001', '2.50000', '-2', '+2', '2e0', ' 2', '2 ', '02', '.5', '2.', '2,5', '', 'two', 'NaN']) {
      assert.deepEqual(issues(rule({ multiplier: bad })), ['MULTIPLIER'], JSON.stringify(bad));
    }
  });

  test('fx_rate: 0.000001 to 100000, at most 6 places', () => {
    for (const ok of ['0.000001', '1', '11.05', '11.050000', '11.123456', '99999.999999', '100000', '100000.000000']) {
      assert.deepEqual(issues(rule({ fx_rate: ok })), [], ok);
    }
    for (const bad of ['0', '0.000000', '0.0000001', '100000.000001', '100001', '11.0500000', '-11.05', '11,05', '1e1', '', '011.05']) {
      assert.deepEqual(issues(rule({ fx_rate: bad })), ['FX_RATE'], JSON.stringify(bad));
    }
  });

  test('round_step: 0.01 to 1000, at most 2 places', () => {
    for (const ok of ['0.01', '0.05', '0.5', '0.50', '1', '1.00', '5', '999.99', '1000', '1000.00']) {
      assert.deepEqual(issues(rule({ round_step: ok })), [], ok);
    }
    for (const bad of ['0', '0.00', '0.001', '0.005', '0.050', '1000.01', '1001', '-1', '1e0', '', '01']) {
      assert.deepEqual(issues(rule({ round_step: bad })), ['ROUND_STEP'], JSON.stringify(bad));
    }
  });

  test('round_mode: up or nearest only', () => {
    assert.deepEqual(issues(rule({ round_mode: 'up' })), []);
    assert.deepEqual(issues(rule({ round_mode: 'nearest' })), []);
    for (const bad of ['down', 'UP', 'Up', ' up', '', 'ceil', 'floor', null, undefined, 1, true]) {
      assert.deepEqual(issues(rule({ round_mode: bad })), ['ROUND_MODE'], JSON.stringify(bad));
    }
  });

  test('numbers and other types are not accepted as amounts', () => {
    for (const v of [2, 2.5, 0, NaN, 2n, null, undefined, true, {}, ['2'], new String('2')]) {
      assert.deepEqual(issues(rule({ multiplier: v })), ['MULTIPLIER']);
      assert.deepEqual(issues(rule({ fx_rate: v })), ['FX_RATE']);
      assert.deepEqual(issues(rule({ round_step: v })), ['ROUND_STEP']);
    }
  });

  test('several problems are all named, in a fixed order; not an object fails all four', () => {
    const all = ['MULTIPLIER', 'FX_RATE', 'ROUND_STEP', 'ROUND_MODE'];
    assert.deepEqual(issues({ round_mode: 'x', round_step: '0', fx_rate: '0', multiplier: '0' }), all);
    assert.deepEqual(issues({ multiplier: '2', fx_rate: 'x', round_step: '1', round_mode: 'x' }), ['FX_RATE', 'ROUND_MODE']);
    for (const raw of [undefined, null, '', 'rule', 0, 5, true, [], [SEK], {}, () => SEK]) {
      assert.deepEqual(issues(raw), all);
    }
  });

  test('a rule that passes always prices a positive base, a rule that fails never does', () => {
    const next = lcg(7);
    const pick = (list) => list[next(list.length)];
    for (let i = 0; i < 2000; i++) {
      const r = {
        multiplier: pick(['2', '0', '0.0001', '1000', '1000.0001', '2.5', '2.55555', 'x']),
        fx_rate: pick(['1', '11.05', '0', '0.000001', '100000', '100001', '1.1234567']),
        round_step: pick(['1', '0.05', '0.01', '0', '0.001', '1000', '1001']),
        round_mode: pick(['up', 'nearest', 'down']),
      };
      const ok = esm.validatePriceRule(r).ok;
      const price = esm.salePrice('1', r);
      if (!ok) assert.equal(price, null);
      else if (price === null) {
        // Only the upper limit may refuse a valid rule.
        assert.ok(reference('1', r).cents > 999_999_999n);
      } else assert.ok(toCents(price) > 0n);
    }
  });
});

describe('changePct', () => {
  test('every vector of the fixture', () => {
    assert.ok(vectors.change_pct.length >= 35);
    for (const c of vectors.change_pct) {
      for (const [name, mod] of BUILDS) {
        assert.equal(mod.changePct(c.old, c.new), c.expected, `${name}: ${c.old} -> ${c.new}`);
      }
    }
  });

  test('typed-in cases: sign, two places, half away from zero, never "-0.00"', () => {
    assert.equal(esm.changePct('100', '115'), '15.00');
    assert.equal(esm.changePct('100', '85'), '-15.00');
    assert.equal(esm.changePct('76', '76.00'), '0.00');
    assert.equal(esm.changePct('3', '4'), '33.33');
    assert.equal(esm.changePct('3', '2'), '-33.33');
    assert.equal(esm.changePct('3', '5'), '66.67');
    assert.equal(esm.changePct('3', '1'), '-66.67');
    // 0.005 % exactly: half away from zero in both directions
    assert.equal(esm.changePct('200', '200.01'), '0.01');
    assert.equal(esm.changePct('200', '199.99'), '-0.01');
    // below half: zero without a sign
    assert.equal(esm.changePct('300', '299.99'), '0.00');
    assert.equal(esm.changePct('300', '300.01'), '0.00');
    assert.equal(esm.changePct('1', '0'), '-100.00');
    // a base with four places (the supplier-side change of the hold rule)
    assert.equal(esm.changePct('3.4000', '5.1000'), '50.00');
    assert.equal(esm.changePct('3.1300', '3.5995'), '15.00');
    assert.equal(esm.changePct('3.13', '3.6'), '15.02');
  });

  test('null when old is not positive or an amount is not a plain decimal text', () => {
    for (const [o, n] of [
      ['0', '5'], ['0.00', '5'], ['-1', '5'], ['', '5'], ['abc', '5'], ['1e2', '5'], [' 1', '5'],
      ['1.00001', '5'], ['1', ''], ['1', '-5'], ['1', 'abc'], ['1', '5.00001'], ['1', '+5'],
      [1, '5'], ['1', 5], [null, '5'], ['1', undefined], [100n, '5'], ['01', '5'],
    ]) {
      for (const [, mod] of BUILDS) assert.equal(mod.changePct(o, n), null, `${String(o)} -> ${String(n)}`);
    }
  });
});

describe('subtractMoney', () => {
  test('every vector of the fixture', () => {
    assert.ok(vectors.subtract.length >= 19);
    for (const c of vectors.subtract) {
      for (const [name, mod] of BUILDS) {
        assert.equal(mod.subtractMoney(c.a, c.b), c.expected, `${name}: ${c.a} - ${c.b}`);
      }
    }
  });

  test('typed-in cases: exact where floats are not, two places, signed', () => {
    assert.equal(esm.subtractMoney('0.3', '0.1'), '0.20'); // float: 0.19999999999999998
    assert.equal(esm.subtractMoney('87.00', '76.00'), '11.00');
    assert.equal(esm.subtractMoney('76', '87'), '-11.00');
    assert.equal(esm.subtractMoney('76.5', '76.50'), '0.00');
    assert.equal(esm.subtractMoney('0', '0.01'), '-0.01');
    assert.equal(esm.subtractMoney('-0.50', '0.25'), '-0.75');
    assert.equal(esm.subtractMoney('-11', '-11'), '0.00');
    assert.equal(esm.subtractMoney('-0', '0'), '0.00');
    assert.equal(esm.subtractMoney('5', '-0.05'), '5.05');
    // re-basing: a stored adjustment moved by the change of the base
    assert.equal(esm.subtractMoney('11.00', esm.subtractMoney('80.00', '76.00')), '7.00');
  });

  test('1,000 generated pairs agree with integer cents', () => {
    const next = lcg(99);
    const text = (c) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
    for (let i = 0; i < 1000; i++) {
      const a = next(2_000_001) - 1_000_000;
      const b = next(2_000_001) - 1_000_000;
      assert.equal(esm.subtractMoney(text(a), text(b)), text(a - b));
      assert.equal(cjs.subtractMoney(text(a), text(b)), text(a - b));
    }
  });

  test('anything that is not a money text throws, and the message holds no amount', () => {
    for (const [a, b] of [
      ['1.234', '1'], ['1', '1.234'], ['', '1'], ['1', ''], ['abc', '1'], ['1e2', '1'], ['+1', '1'],
      ['--1', '1'], ['1', ' 1'], ['1,50', '1'], ['01', '1'], ['.5', '1'], ['-', '1'], ['- 1', '1'],
      [1, '1'], ['1', 1], [null, '1'], ['1', undefined], ['734.21', 'x'], ['NaN', '1'], ['1', 'Infinity'],
    ]) {
      for (const [, mod] of BUILDS) {
        assert.throws(
          () => mod.subtractMoney(a, b),
          (err) => {
            assert.ok(err instanceof TypeError);
            assert.equal(/734|[0-9]{2,}/.test(err.message), false);
            return true;
          },
          `${String(a)} - ${String(b)}`,
        );
      }
    }
  });
});
