/*
 * Tests for @multi-stores/core/quote-bands (Namez Business phase 7).
 * Runs against the committed builds (dist/esm and dist/cjs).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import * as esm from '../dist/esm/quote-bands/index.js';

const require = createRequire(import.meta.url);
const cjs = require('../dist/cjs/quote-bands/index.js');
const vectors = JSON.parse(
  readFileSync(new URL('../fixtures/quote-bands.vectors.json', import.meta.url), 'utf8'),
);

const D = esm.DEFAULT_QUOTE_TIERS;
const codes = (raw) => {
  const r = esm.validateQuoteTiers(raw);
  return r.ok ? [] : r.issues.map((i) => `${i.code}:${i.row}`);
};

/** Independent reference of the band price (BigInt, exact). */
function referenceUnit(listCents, pctBp, stepCents) {
  // list and step in 1/100, percent in 1/100 of a percent.
  const num = BigInt(listCents) * BigInt(10000 - pctBp);
  const den = 10000n * BigInt(stepCents);
  const steps = num / den + (num % den === 0n ? 0n : 1n);
  const unit = steps * BigInt(stepCents);
  return Number(unit < BigInt(listCents) ? unit : BigInt(listCents)) / 100;
}

describe('defaults and constants', () => {
  test('the five bands of the plan', () => {
    assert.deepEqual(
      D.map((t) => [t.min, t.max, t.pct]),
      [[1, 7, 0], [8, 23, 10], [24, 71, 20], [72, 143, 25], [144, 0, 30]],
    );
    assert.deepEqual(esm.validateQuoteTiers(D.map((t) => ({ ...t }))), {
      ok: true,
      tiers: D.map((t) => ({ ...t })),
    });
    assert.equal(esm.QUOTE_TIERS_MAX_ROWS, 8);
    assert.equal(esm.QUOTE_TIER_MAX_PCT, 90);
    assert.equal(esm.QUOTE_TIER_MAX_PIECES, 1_000_000);
  });

  test('the defaults cannot be changed by a caller', () => {
    assert.throws(() => {
      'use strict';
      D[0].pct = 50;
    });
    const parsed = esm.parseQuoteTiers(undefined);
    parsed[0].pct = 50;
    assert.equal(esm.parseQuoteTiers(undefined)[0].pct, 0);
  });

  test('both builds export the same names', () => {
    assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort());
  });
});

describe('validateQuoteTiers', () => {
  test('an empty list is valid: bands off', () => {
    assert.deepEqual(esm.validateQuoteTiers([]), { ok: true, tiers: [] });
  });

  test('one open row is valid', () => {
    assert.deepEqual(codes([{ min: 1, max: 0, pct: 5 }]), []);
  });

  test('NOT_A_LIST', () => {
    for (const raw of [undefined, null, {}, 'x', 5]) {
      assert.deepEqual(codes(raw), ['NOT_A_LIST:null']);
    }
  });

  test('TOO_MANY_ROWS', () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({
      min: i * 10 + 1,
      max: i === 8 ? 0 : i * 10 + 10,
      pct: i,
    }));
    assert.deepEqual(codes(rows), ['TOO_MANY_ROWS:null']);
    assert.deepEqual(codes(rows.slice(0, 7).concat({ min: 71, max: 0, pct: 9 })), []);
  });

  test('ROW_SHAPE: not an object, a missing key, an extra key', () => {
    assert.deepEqual(codes([5]), ['ROW_SHAPE:0']);
    assert.deepEqual(codes([{ min: 1, max: 0 }]), ['ROW_SHAPE:0']);
    assert.deepEqual(codes([{ min: 1, max: 0, pct: 0, label: 'x' }]), ['ROW_SHAPE:0']);
    assert.deepEqual(codes([[1, 0, 0]]), ['ROW_SHAPE:0']);
  });

  test('MIN', () => {
    for (const min of [0, -1, 1.5, '1', NaN, 1_000_001]) {
      assert.ok(codes([{ min, max: 0, pct: 0 }]).includes('MIN:0'), String(min));
    }
  });

  test('MAX: not an integer, negative, below min, above the limit', () => {
    for (const max of [-1, 2.5, '7', 1_000_001]) {
      assert.ok(codes([{ min: 1, max, pct: 0 }]).includes('MAX:0'), String(max));
    }
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 0 }, { min: 8, max: 5, pct: 1 }, { min: 6, max: 0, pct: 2 }]),
      ['MAX:1'],
    );
  });

  test('PCT: range and decimals', () => {
    for (const pct of [-1, 90.01, 100, '10', NaN, 10.001]) {
      assert.ok(codes([{ min: 1, max: 0, pct }]).includes('PCT:0'), String(pct));
    }
    assert.deepEqual(codes([{ min: 1, max: 0, pct: 90 }]), []);
    assert.deepEqual(codes([{ min: 1, max: 0, pct: 12.25 }]), []);
    assert.deepEqual(codes([{ min: 1, max: 0, pct: 0.07 }]), []);
  });

  test('FIRST_MIN', () => {
    assert.deepEqual(codes([{ min: 2, max: 0, pct: 0 }]), ['FIRST_MIN:0']);
  });

  test('GAP and OVERLAP name the later row', () => {
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 0 }, { min: 9, max: 0, pct: 10 }]),
      ['GAP:1'],
    );
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 0 }, { min: 7, max: 0, pct: 10 }]),
      ['OVERLAP:1'],
    );
  });

  test('OPEN_END_NOT_LAST and LAST_NOT_OPEN', () => {
    assert.deepEqual(
      codes([{ min: 1, max: 0, pct: 0 }, { min: 8, max: 0, pct: 10 }]),
      ['OPEN_END_NOT_LAST:0'],
    );
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 0 }, { min: 8, max: 23, pct: 10 }]),
      ['LAST_NOT_OPEN:1'],
    );
  });

  test('PCT_ORDER: a discount never goes down; equal is allowed', () => {
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 10 }, { min: 8, max: 0, pct: 5 }]),
      ['PCT_ORDER:1'],
    );
    assert.deepEqual(
      codes([{ min: 1, max: 7, pct: 10 }, { min: 8, max: 0, pct: 10 }]),
      [],
    );
  });

  test('several problems are all reported, each with its row', () => {
    assert.deepEqual(
      codes([
        { min: 2, max: 7, pct: 20 },
        { min: 10, max: 23, pct: 10 },
        { min: 24, max: 30, pct: 95 },
      ]),
      ['PCT:2', 'FIRST_MIN:0', 'GAP:1', 'PCT_ORDER:1'],
    );
  });

  test('the answer is a copy', () => {
    const raw = [{ min: 1, max: 0, pct: 5 }];
    const r = esm.validateQuoteTiers(raw);
    assert.ok(r.ok);
    assert.notEqual(r.tiers[0], raw[0]);
  });
});

describe('parseQuoteTiers (lenient)', () => {
  test('absent = the defaults', () => {
    assert.deepEqual(esm.parseQuoteTiers(undefined), D.map((t) => ({ ...t })));
    assert.deepEqual(esm.parseQuoteTiers(null), D.map((t) => ({ ...t })));
  });

  test('valid = itself, empty stays empty', () => {
    const own = [{ min: 1, max: 9, pct: 0 }, { min: 10, max: 0, pct: 15 }];
    assert.deepEqual(esm.parseQuoteTiers(own), own);
    assert.deepEqual(esm.parseQuoteTiers([]), []);
  });

  test('broken = no bands, never the defaults', () => {
    for (const raw of [
      'x',
      {},
      [{ min: 2, max: 0, pct: 10 }],
      [{ min: 1, max: 7, pct: 50 }, { min: 9, max: 0, pct: 60 }],
      [{ min: 1, max: 0, pct: 99 }],
    ]) {
      assert.deepEqual(esm.parseQuoteTiers(raw), []);
    }
  });
});

describe('tierIndexFor and tierLabel', () => {
  test('each boundary of the default bands', () => {
    const at = (n) => esm.tierIndexFor(D, n);
    assert.deepEqual(
      [1, 7, 8, 23, 24, 71, 72, 143, 144, 1_000_000].map(at),
      [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
    );
  });

  test('no band below 1, for a broken count and without tiers', () => {
    assert.equal(esm.tierIndexFor(D, 0), -1);
    assert.equal(esm.tierIndexFor(D, -5), -1);
    assert.equal(esm.tierIndexFor(D, NaN), -1);
    assert.equal(esm.tierIndexFor([], 50), -1);
  });

  test('labels', () => {
    assert.deepEqual(D.map(esm.tierLabel), ['1-7', '8-23', '24-71', '72-143', '144+']);
    assert.equal(esm.tierLabel({ min: 5, max: 5, pct: 0 }), '5');
  });
});

describe('currency helpers', () => {
  test('decimals', () => {
    assert.equal(esm.quoteMoneyDecimals('SEK'), 2);
    assert.equal(esm.quoteMoneyDecimals('eur'), 2);
    assert.equal(esm.quoteMoneyDecimals('JPY'), 0);
    assert.equal(esm.quoteMoneyDecimals('krw'), 0);
  });

  test('round step', () => {
    assert.equal(esm.bandRoundStep('SEK'), 1);
    assert.equal(esm.bandRoundStep('sek'), 1);
    assert.equal(esm.bandRoundStep('EUR'), 0.05);
    assert.equal(esm.bandRoundStep('JPY'), 1);
    assert.equal(esm.bandRoundStep('USD'), 0.01);
    assert.equal(esm.bandRoundStep('NOK'), 0.01);
  });
});

describe('bandUnitPrice', () => {
  test('the examples of the design', () => {
    assert.equal(esm.bandUnitPrice(70, 10, 'SEK'), 63);
    assert.equal(esm.bandUnitPrice(70, 25, 'SEK'), 53);
    assert.equal(esm.bandUnitPrice(7.85, 10, 'EUR'), 7.1);
    assert.equal(esm.bandUnitPrice(6, 20, 'EUR'), 4.8);
  });

  test('the float formula is wrong for 6.00 EUR at 20 %, this one is not', () => {
    const float = Math.ceil((6 * (1 - 20 / 100)) / 0.05) * 0.05;
    assert.notEqual(Number(float.toFixed(2)), 4.8);
    assert.equal(esm.bandUnitPrice(6, 20, 'EUR'), 4.8);
  });

  test('pct 0, negative, not a number or above 90: the listed price', () => {
    for (const pct of [0, -10, NaN, 90.5, 100, Infinity, '10']) {
      assert.equal(esm.bandUnitPrice(7.99, pct, 'EUR'), 7.99);
      assert.equal(esm.bandUnitPrice(69.5, pct, 'SEK'), 69.5);
    }
  });

  test('never above the listed price', () => {
    assert.equal(esm.bandUnitPrice(69.5, 0.5, 'SEK'), 69.5);
    assert.equal(esm.bandUnitPrice(0.5, 10, 'SEK'), 0.5);
    assert.equal(esm.bandUnitPrice(0.03, 10, 'EUR'), 0.03);
  });

  test('zero, negative and broken prices are 0', () => {
    for (const price of [0, -5, NaN, Infinity, undefined, null, 'abc']) {
      assert.equal(esm.bandUnitPrice(price, 20, 'SEK'), 0);
    }
  });

  test('a float input is rounded to the currency first', () => {
    assert.equal(esm.bandUnitPrice(69.17000001, 0, 'SEK'), 69.17);
    assert.equal(esm.bandUnitPrice(1.005, 0, 'USD'), 1.01);
    assert.equal(esm.bandUnitPrice(1554.6, 0, 'JPY'), 1555);
  });

  test('above 10,000,000 there is no band', () => {
    assert.equal(esm.bandUnitPrice(10_000_000, 10, 'SEK'), 9_000_000);
    assert.equal(esm.bandUnitPrice(10_000_000.01, 10, 'SEK'), 10_000_000.01);
  });

  test('equals an exact BigInt reference: EUR 0.05 to 3000.00, SEK and USD, every default percent', () => {
    const pcts = [1000, 2000, 2500, 3000];
    let checked = 0;
    for (let cents = 5; cents <= 300000; cents += 5) {
      for (const bp of pcts) {
        const got = esm.bandUnitPrice(cents / 100, bp / 100, 'EUR');
        assert.equal(got, referenceUnit(cents, bp, 5), `EUR ${cents / 100} at ${bp / 100} %`);
        checked++;
      }
    }
    assert.equal(checked, 240000);
    for (let cents = 1; cents <= 300000; cents += 37) {
      for (const bp of [...pcts, 50, 1225, 9000]) {
        assert.equal(esm.bandUnitPrice(cents / 100, bp / 100, 'SEK'), referenceUnit(cents, bp, 100));
        assert.equal(esm.bandUnitPrice(cents / 100, bp / 100, 'USD'), referenceUnit(cents, bp, 1));
        assert.equal(cjs.bandUnitPrice(cents / 100, bp / 100, 'EUR'), referenceUnit(cents, bp, 5));
      }
    }
  });

  test('integer SEK prices up to 3000: equal to the old float formula', () => {
    for (let kr = 1; kr <= 3000; kr++) {
      for (const pct of [10, 20, 25, 30]) {
        assert.equal(
          esm.bandUnitPrice(kr, pct, 'SEK'),
          Math.ceil(kr * (1 - pct / 100)),
          `${kr} kr at ${pct} %`,
        );
      }
    }
  });

  test('the result is a multiple of the step, or the listed price', () => {
    for (let cents = 5; cents <= 20000; cents += 5) {
      const unit = esm.bandUnitPrice(cents / 100, 25, 'EUR');
      assert.equal(Math.round(unit * 100) % 5, 0);
      assert.ok(unit <= cents / 100);
    }
  });
});

describe('quoteLineTotal', () => {
  test('unit x quantity without a float gap', () => {
    assert.equal(esm.quoteLineTotal(4.8, 24, 'EUR'), 115.2);
    assert.equal(esm.quoteLineTotal(0.1, 3, 'EUR'), 0.3);
    assert.equal(esm.quoteLineTotal(89.55, 5, 'SEK'), 447.75);
    assert.equal(esm.quoteLineTotal(1167, 72, 'JPY'), 84024);
  });

  test('quantity 0, negative or not whole: 0', () => {
    for (const qty of [0, -1, 2.5, NaN, '3']) {
      assert.equal(esm.quoteLineTotal(70, qty, 'SEK'), 0);
    }
  });

  test('a zero or broken unit price: 0', () => {
    assert.equal(esm.quoteLineTotal(0, 10, 'SEK'), 0);
    assert.equal(esm.quoteLineTotal(NaN, 10, 'SEK'), 0);
    assert.equal(esm.quoteLineTotal(-3, 10, 'SEK'), 0);
  });
});

describe('bandFor', () => {
  test('joins band and price', () => {
    assert.deepEqual(esm.bandFor(D, 24, 129, 'SEK'), {
      tierIndex: 2,
      pct: 20,
      label: '24-71',
      listPrice: 129,
      unitPrice: 104,
    });
  });

  test('no tiers, no pieces, a price above the limit: no band', () => {
    const none = { tierIndex: -1, pct: 0, label: null };
    assert.deepEqual(esm.bandFor([], 50, 70, 'SEK'), { ...none, listPrice: 70, unitPrice: 70 });
    assert.deepEqual(esm.bandFor(D, 0, 70, 'SEK'), { ...none, listPrice: 70, unitPrice: 70 });
    assert.deepEqual(esm.bandFor(D, 500, 20_000_000, 'SEK'), {
      ...none,
      listPrice: 20_000_000,
      unitPrice: 20_000_000,
    });
  });

  test('a zero price keeps its band', () => {
    assert.deepEqual(esm.bandFor(D, 24, 0, 'SEK'), {
      tierIndex: 2,
      pct: 20,
      label: '24-71',
      listPrice: 0,
      unitPrice: 0,
    });
  });
});

describe('priceWithBands', () => {
  for (const build of [['esm', esm], ['cjs', cjs]]) {
    for (const c of vectors.cases) {
      test(`${build[0]}: ${c.name}`, () => {
        const got = build[1].priceWithBands(c.lines, {
          tiers: vectors.tiers[c.tiers],
          scope: c.scope,
          currency: c.currency,
          otherPieces: c.otherPieces,
        });
        assert.equal(got.totalPieces, c.expected.totalPieces);
        assert.equal(got.total, c.expected.total);
        assert.deepEqual(
          got.lines.map((l) => ({
            key: l.key,
            listPrice: l.listPrice,
            pieces: l.pieces,
            tierIndex: l.tierIndex,
            pct: l.pct,
            label: l.label,
            unitPrice: l.unitPrice,
            lineTotal: l.lineTotal,
          })),
          c.expected.lines,
        );
        // The order, the groups and the quantities are kept.
        assert.deepEqual(
          got.lines.map((l) => [l.key, l.group, l.quantity]),
          c.lines.map((l) => [l.key, l.group, l.quantity]),
        );
      });
    }
  }

  test('the vector file names every tier list it uses, and the default list is the module default', () => {
    assert.deepEqual(vectors.tiers.default, D.map((t) => ({ ...t })));
    for (const c of vectors.cases) assert.ok(Array.isArray(vectors.tiers[c.tiers]), c.name);
    assert.ok(vectors.cases.length >= 15);
  });

  test('a line with a broken quantity counts 0 pieces and totals 0', () => {
    const got = esm.priceWithBands(
      [
        { key: 'a', group: 'p1', quantity: 0, listPrice: 70 },
        { key: 'b', group: 'p1', quantity: 2.5, listPrice: 70 },
        { key: 'c', group: 'p1', quantity: -4, listPrice: 70 },
        { key: 'd', group: 'p1', quantity: 8, listPrice: 70 },
      ],
      { tiers: D, scope: 'basket', currency: 'SEK' },
    );
    assert.equal(got.totalPieces, 8);
    assert.equal(got.total, 504);
    assert.deepEqual(got.lines.map((l) => [l.quantity, l.lineTotal]), [[0, 0], [0, 0], [0, 0], [8, 504]]);
  });

  test('no lines: an empty basket', () => {
    assert.deepEqual(esm.priceWithBands([], { tiers: D, scope: 'basket', currency: 'SEK' }), {
      lines: [],
      totalPieces: 0,
      total: 0,
    });
  });

  test('otherPieces: broken values count 0, and a group named like an object method is safe', () => {
    const got = esm.priceWithBands(
      [{ key: 'a', group: 'toString', quantity: 4, listPrice: 70 }],
      { tiers: D, scope: 'model', currency: 'SEK', otherPieces: { total: NaN, byGroup: {} } },
    );
    assert.equal(got.lines[0].pieces, 4);
    assert.equal(got.lines[0].unitPrice, 70);
    const basket = esm.priceWithBands(
      [{ key: 'a', group: 'p1', quantity: 4, listPrice: 70 }],
      { tiers: D, scope: 'basket', currency: 'SEK', otherPieces: { total: -20 } },
    );
    assert.equal(basket.lines[0].pieces, 4);
  });

  test('the total is the sum of the line totals (no float gap over 200 lines)', () => {
    const lines = Array.from({ length: 200 }, (_, i) => ({
      key: `v${i}`,
      group: `p${i % 7}`,
      quantity: 1 + (i % 9),
      listPrice: 0.1 + i * 0.07,
    }));
    const got = esm.priceWithBands(lines, { tiers: D, scope: 'basket', currency: 'EUR' });
    const cents = got.lines.reduce((sum, l) => sum + Math.round(l.lineTotal * 100), 0);
    assert.equal(Math.round(got.total * 100), cents);
    assert.equal(got.total, cents / 100);
  });

  test('the input is not changed', () => {
    const lines = [{ key: 'a', group: 'p1', quantity: 8, listPrice: 69.17000001 }];
    const copy = JSON.parse(JSON.stringify(lines));
    esm.priceWithBands(lines, { tiers: D, scope: 'basket', currency: 'SEK' });
    assert.deepEqual(lines, copy);
  });
});
