/*
 * Tests for @multi-stores/core/ab-testing (M181 A/B experiments).
 * Runs against the committed builds (dist/esm and dist/cjs).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import vm from 'node:vm';
import * as esm from '../dist/esm/ab-testing/index.js';

const require = createRequire(import.meta.url);
const cjs = require('../dist/cjs/ab-testing/index.js');

/** Deterministic pseudo-random ids (no Math.random: the run is repeatable). */
function ids(count, seed = 12345) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let state = seed >>> 0;
  // High bits only: the low bits of an LCG repeat with a short period.
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  const out = [];
  for (let n = 0; n < count; n++) {
    let id = '';
    for (let i = 0; i < 22; i++) id += alphabet[(next() >>> 16) % alphabet.length];
    out.push(id);
  }
  return out;
}

const EXP = '3f0c2a52-6f0e-4d4e-9a53-0d2f4c1b7a10';
/** Buckets of three fixed ids in EXP: a change re-buckets every visitor. */
const PINNED = [2823, 5315, 1202];

/** Independent reference (BigInt arithmetic): FNV-1a 32 then murmur3 fmix32. */
function referenceBucket(key) {
  const M = 0xffffffffn;
  let h = 0x811c9dc5n;
  for (let i = 0; i < key.length; i++) {
    h ^= BigInt(key.charCodeAt(i));
    h = (h * 0x01000193n) & M;
  }
  h ^= h >> 16n;
  h = (h * 0x85ebca6bn) & M;
  h ^= h >> 13n;
  h = (h * 0xc2b2ae35n) & M;
  h ^= h >> 16n;
  return Number(h % 10000n);
}

for (const [name, mod] of [['esm', esm], ['cjs', cjs]]) {
  const {
    AB_TESTING_APP_KEY,
    AB_CODE_MAX_BYTES,
    AB_MAX_PRODUCTS,
    AB_MAX_TARGETS,
    AB_MIN_DAYS,
    AB_MIN_VISITORS_PER_VARIANT,
    AB_VID_RE,
    AB_BOT_UA_SOURCE,
    AB_BUCKET_JS,
    abIsBotUserAgent,
    abBucket,
    abBucketOfKey,
    abVariant,
    abUtf8Bytes,
    abSectionSelector,
    extractAbTargets,
    abCodeWarnings,
    validateAbCode,
    abRate,
    abEnoughData,
    abProbabilityBBeatsA,
  } = mod;

  describe(`ab-testing (${name})`, () => {
    test('constants', () => {
      assert.equal(AB_TESTING_APP_KEY, 'ab_testing');
      assert.equal(AB_CODE_MAX_BYTES, 20000);
      assert.equal(AB_MAX_PRODUCTS, 50);
      assert.equal(AB_MAX_TARGETS, 30);
      assert.equal(AB_MIN_DAYS, 14);
      assert.equal(AB_MIN_VISITORS_PER_VARIANT, 100);
      assert.ok(AB_VID_RE.test('abcdefghijklmnopqrstuv'));
      assert.ok(!AB_VID_RE.test('short'));
      assert.ok(!AB_VID_RE.test('abcdefghijklmnop qrstuv'));
      assert.ok(!AB_VID_RE.test('a'.repeat(41)));
    });

    test('bot user agents', () => {
      assert.equal(typeof AB_BOT_UA_SOURCE, 'string');
      assert.ok(abIsBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)'));
      assert.ok(abIsBotUserAgent('facebookexternalhit/1.1'));
      assert.ok(abIsBotUserAgent('Chrome-Lighthouse'));
      assert.ok(!abIsBotUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36'));
      assert.ok(!abIsBotUserAgent(undefined));
      assert.ok(!abIsBotUserAgent(null));
    });

    test('bucket: known vectors stay stable', () => {
      // FNV-1a of the empty string is the offset basis; fmix32 of it is fixed.
      const empty = abBucketOfKey('');
      assert.equal(empty, abBucketOfKey(''));
      assert.ok(Number.isInteger(empty) && empty >= 0 && empty < 10000);
      // Pinned values: a change of the function re-buckets every visitor.
      assert.deepEqual(
        [
          abBucket('abcdefghijklmnopqrstuv', EXP),
          abBucket('ABCDEFGHIJKLMNOPQRSTUV', EXP),
          abBucket('0123456789_-0123456789', EXP),
        ],
        PINNED,
      );
      assert.equal(abBucket('v1', 'e1'), abBucketOfKey('v1:e1'));
      for (const key of ['', 'a', 'foobar', `abc:${EXP}`, ...ids(200, 5)]) {
        assert.equal(abBucketOfKey(key), referenceBucket(key), key);
      }
    });

    test('bucket: the embedded JS source agrees with the function', () => {
      const fromSource = vm.runInNewContext(`(${AB_BUCKET_JS})`);
      for (const id of ids(10000)) {
        const key = `${id}:${EXP}`;
        assert.equal(fromSource(key), abBucketOfKey(key));
      }
    });

    test('bucket: uniform, and independent between experiments', () => {
      const all = ids(10000, 777);
      const deciles = new Array(10).fill(0);
      for (const id of all) deciles[Math.floor(abBucket(id, EXP) / 1000)]++;
      for (const n of deciles) assert.ok(n > 850 && n < 1150, `decile ${n}`);
      // The same visitors are split differently by another experiment.
      const other = '9b1d7c1e-1111-4222-8333-444455556666';
      let same = 0;
      for (const id of all) {
        if (abVariant(id, EXP, 50) === abVariant(id, other, 50)) same++;
      }
      assert.ok(same > 4700 && same < 5300, `same ${same}`);
    });

    test('variant: split share, determinism, clamping', () => {
      const all = ids(10000, 99);
      const share = (split) => all.filter((id) => abVariant(id, EXP, split) === 'B').length / all.length;
      assert.ok(Math.abs(share(50) - 0.5) < 0.02);
      assert.ok(Math.abs(share(1) - 0.01) < 0.005);
      assert.ok(Math.abs(share(99) - 0.99) < 0.005);
      assert.equal(share(0), 0);
      assert.equal(share(100), 1);
      assert.equal(share(-5), 0);
      assert.equal(share(Number.NaN), 0);
      assert.equal(abVariant(all[0], EXP, 50), abVariant(all[0], EXP, 50));
      // Raising the split never moves a B visitor back to A.
      for (const id of all.slice(0, 500)) {
        if (abVariant(id, EXP, 30) === 'B') assert.equal(abVariant(id, EXP, 60), 'B');
      }
    });

    test('utf-8 byte length', () => {
      assert.equal(abUtf8Bytes(''), 0);
      assert.equal(abUtf8Bytes('abc'), 3);
      assert.equal(abUtf8Bytes('é'), 2);
      assert.equal(abUtf8Bytes('€'), 3);
      assert.equal(abUtf8Bytes('😀'), 4);
      for (const text of ['a{color:red}', 'ñandú €5 😀😀', '中文']) {
        assert.equal(abUtf8Bytes(text), Buffer.byteLength(text, 'utf8'));
      }
    });

    test('validateAbCode: size is measured in bytes, per box', () => {
      const ok = validateAbCode('a'.repeat(20000), '');
      assert.equal(ok.ok, true);
      assert.equal(ok.css_bytes, 20000);
      assert.deepEqual(validateAbCode('a'.repeat(20001), ''), {
        ok: false, code: 'AB_CODE_TOO_LARGE', field: 'css',
      });
      // 10 001 two-byte characters: under the limit in characters, over in bytes.
      assert.deepEqual(validateAbCode('', 'é'.repeat(10001)), {
        ok: false, code: 'AB_CODE_TOO_LARGE', field: 'js',
      });
      assert.equal(validateAbCode('é'.repeat(10000), 'é'.repeat(10000)).ok, true);
    });

    test('validateAbCode: forbidden tokens', () => {
      for (const css of ['@import url(x.css);', 'a{}</STYLE><script>', 'a{width:expression(1)}', 'a{background:url(JavaScript:alert(1))}']) {
        assert.deepEqual(validateAbCode(css, ''), { ok: false, code: 'AB_CSS_FORBIDDEN', field: 'css' });
      }
      assert.deepEqual(validateAbCode('', 'var s = "</script>";'), {
        ok: false, code: 'AB_JS_FORBIDDEN', field: 'js',
      });
      assert.equal(validateAbCode('a{color:red}', 'var x = 1;').ok, true);
    });

    test('validateAbCode: forbidden css tokens written with escapes or comments', () => {
      for (const css of [
        String.raw`@\69mport url(x.css);`,
        String.raw`@\000069 mport "x.css";`,
        String.raw`@\import url(x.css);`,
        String.raw`@IMP\4f RT url(x.css);`,
        String.raw`a{width:e\78pression(1)}`,
        String.raw`a{background:url(java\73 cript:alert(1))}`,
        'a{background:url(java/**/script:alert(1))}',
      ]) {
        assert.deepEqual(validateAbCode(css, ''), { ok: false, code: 'AB_CSS_FORBIDDEN', field: 'css' }, css);
      }
      // Ordinary escapes and comments stay valid.
      for (const css of [
        String.raw`.a\:hover{color:red}`,
        String.raw`/* note */ .b::before{content:"\201C"}`,
        String.raw`.c::after{content:"\\"}`,
      ]) {
        assert.equal(validateAbCode(css, '').ok, true, css);
      }
    });

    test('validateAbCode: control characters are removed, non-strings are empty', () => {
      const res = validateAbCode('a{\u0000color:\u0007red}\n\tb{}', 42);
      assert.equal(res.ok, true);
      assert.equal(res.css, 'a{color:red}\n\tb{}');
      assert.equal(res.js, '');
    });

    test('targets: ids, keys, quotes, ab.section, dedupe, cap', () => {
      const uuid = '0b7e3c2e-5a9d-4f43-8c7b-2a2f7f1f9d10';
      const css = `[data-section-id="${uuid}"]{display:none}[data-section-key='product-buy'] a{}[data-section-key=product-tabs]{}[data-section-id="${uuid}"] p{}`;
      const js = `ab.setText('[data-section-key="product-title"] h1','x'); ab.apply(ab.section('${uuid}'), f); ab.section("add-to-cart");`;
      assert.deepEqual(extractAbTargets(css, js), [
        `[data-section-id="${uuid}"]`,
        '[data-section-key="product-buy"]',
        '[data-section-key="product-tabs"]',
        '[data-section-key="product-title"]',
        '[data-section-key="add-to-cart"]',
      ]);
      assert.equal(abSectionSelector(uuid), `[data-section-id="${uuid}"]`);
      assert.equal(abSectionSelector('product-buy'), '[data-section-key="product-buy"]');
      const many = Array.from({ length: 40 }, (_, i) => `[data-section-key="k${i}"]{}`).join('');
      assert.equal(extractAbTargets(many, '').length, 30);
      assert.deepEqual(extractAbTargets('.x{color:red}', ''), []);
    });

    test('warnings', () => {
      assert.deepEqual(abCodeWarnings('', ''), []);
      assert.deepEqual(abCodeWarnings('.x{color:red}', ''), ['no_targets']);
      assert.deepEqual(abCodeWarnings('[data-section-key="product-buy"]{color:red}', ''), []);
      assert.deepEqual(
        abCodeWarnings('[data-section-key="product-price"]{display:none}', ''),
        ['price_reference'],
      );
      assert.deepEqual(
        abCodeWarnings('', "document.querySelector('[data-product-price]').textContent='1'"),
        ['price_reference', 'no_targets', 'js_used'],
      );
      assert.deepEqual(abCodeWarnings('', "ab.setText(ab.section('product-title')+' h1','Hi')"), ['js_used']);
      // "price" as a whole word only.
      assert.deepEqual(abCodeWarnings('[data-section-key="product-buy"] .priceless{}', ''), []);
      assert.deepEqual(validateAbCode('.price{color:red}', '').warnings, ['price_reference', 'no_targets']);
    });

    test('rate and thresholds', () => {
      assert.equal(abRate(0, 0), null);
      assert.equal(abRate(1, 3), 0.3333);
      assert.equal(abRate(5, 4), 1);
      assert.equal(abRate(-1, 10), 0);
      assert.deepEqual(abEnoughData(0, 0, 0), { enough: false, reasons: ['days', 'sample'] });
      assert.deepEqual(abEnoughData(14, 99, 500), { enough: false, reasons: ['sample'] });
      assert.deepEqual(abEnoughData(13, 100, 100), { enough: false, reasons: ['days'] });
      assert.deepEqual(abEnoughData(14, 100, 100), { enough: true, reasons: [] });
    });

    test('probability: symmetric data is one half', () => {
      assert.equal(abProbabilityBBeatsA(0, 0, 0, 0), 0.5);
      assert.equal(abProbabilityBBeatsA(10, 100, 10, 100), 0.5);
      assert.equal(abProbabilityBBeatsA(300, 4000, 300, 4000), 0.5);
    });

    test('probability: hand-computed small cases', () => {
      // A ~ Beta(1,1), B ~ Beta(2,1): P(B > A) = integral of 2b * b = 2/3.
      assert.equal(abProbabilityBBeatsA(0, 0, 1, 1), 0.6667);
      // A ~ Beta(1,2), B ~ Beta(2,1): P(B > A) = 5/6.
      assert.equal(abProbabilityBBeatsA(0, 1, 1, 1), 0.8333);
      // A ~ Beta(2,1), B ~ Beta(1,2): the mirror, 1/6.
      assert.equal(abProbabilityBBeatsA(1, 1, 0, 1), 0.1667);
    });

    test('probability: complements add up to one', () => {
      const cases = [
        [3, 20, 9, 25], [12, 150, 20, 140], [0, 50, 5, 50], [40, 400, 55, 410],
        [900, 10000, 1000, 10000],
      ];
      for (const [cA, nA, cB, nB] of cases) {
        const sum = abProbabilityBBeatsA(cA, nA, cB, nB) + abProbabilityBBeatsA(cB, nB, cA, nA);
        assert.ok(Math.abs(sum - 1) <= 0.00011, `${cA}/${nA} vs ${cB}/${nB}: ${sum}`);
      }
    });

    test('probability: grows with the conversions of B, stays in 0..1', () => {
      let previous = -1;
      for (let cB = 0; cB <= 200; cB += 10) {
        const p = abProbabilityBBeatsA(40, 400, cB, 400);
        assert.ok(p >= previous, `cB=${cB}`);
        assert.ok(p >= 0 && p <= 1);
        previous = p;
      }
      assert.equal(abProbabilityBBeatsA(40, 400, 0, 400), 0);
      assert.equal(abProbabilityBBeatsA(40, 400, 200, 400), 1);
    });

    test('probability: large counts are finite, fast and repeatable', () => {
      const started = Date.now();
      const p = abProbabilityBBeatsA(8000, 100000, 8300, 100000);
      assert.ok(Date.now() - started < 2000);
      assert.ok(Number.isFinite(p) && p > 0.98 && p <= 1, String(p));
      assert.equal(p, abProbabilityBBeatsA(8000, 100000, 8300, 100000));
      // Conversions above visitors and odd input never throw or leave 0..1.
      for (const args of [[5, 3, 2, 1], [Number.NaN, 10, 1, 10], [-1, -1, -1, -1], [1.7, 9.9, 2.2, 9.1]]) {
        const q = abProbabilityBBeatsA(...args);
        assert.ok(Number.isFinite(q) && q >= 0 && q <= 1);
      }
    });
  });
}
