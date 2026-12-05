/*
 * Tests for @multi-stores/core/product-content (M180 per-product page content).
 * Runs against the committed builds (dist/esm and dist/cjs).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import * as esm from '../dist/esm/product-content/index.js';

const require = createRequire(import.meta.url);
const cjs = require('../dist/cjs/product-content/index.js');

const KEY_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

for (const [name, mod] of [['esm', esm], ['cjs', cjs]]) {
  const {
    PRODUCT_CONTENT_APP_KEY,
    PRODUCT_CONTENT_PAGE_TYPE,
    PRODUCT_CONTENT_SLOT_KEY,
    MAX_PRODUCT_CONTENT_SECTIONS,
    PRODUCT_CONTENT_KEPT_VERSIONS,
    PRODUCT_CONTENT_ALLOWED_KEYS,
    PRODUCT_CONTENT_EXCLUDED_KEYS,
    isProductContentSectionAllowed,
  } = mod;

  describe(`product-content (${name})`, () => {
    test('constants', () => {
      assert.equal(PRODUCT_CONTENT_APP_KEY, 'product_content');
      assert.equal(PRODUCT_CONTENT_PAGE_TYPE, 'PRODUCT_CONTENT');
      assert.equal(PRODUCT_CONTENT_SLOT_KEY, 'product-content');
      assert.equal(MAX_PRODUCT_CONTENT_SECTIONS, 30);
      assert.equal(PRODUCT_CONTENT_KEPT_VERSIONS, 10);
    });

    test('allow-list is the 13 phase 1 keys', () => {
      assert.deepEqual([...PRODUCT_CONTENT_ALLOWED_KEYS], [
        'rich-text', 'image-with-text', 'single-image', 'image-gallery', 'video',
        'feature-grid', 'steps', 'faq-list', 'testimonials', 'trust-badges',
        'call-to-action', 'comparison-table', 'spacer',
      ]);
    });

    test('keys are well formed and unique within each list', () => {
      for (const list of [PRODUCT_CONTENT_ALLOWED_KEYS, PRODUCT_CONTENT_EXCLUDED_KEYS]) {
        assert.ok(list.length > 0);
        assert.equal(new Set(list).size, list.length);
        for (const key of list) assert.match(key, KEY_RE);
      }
    });

    test('lists are disjoint', () => {
      const excluded = new Set(PRODUCT_CONTENT_EXCLUDED_KEYS);
      assert.deepEqual(PRODUCT_CONTENT_ALLOWED_KEYS.filter((k) => excluded.has(k)), []);
    });

    test('slot key is in neither list', () => {
      assert.equal(PRODUCT_CONTENT_ALLOWED_KEYS.includes(PRODUCT_CONTENT_SLOT_KEY), false);
      assert.equal(PRODUCT_CONTENT_EXCLUDED_KEYS.includes(PRODUCT_CONTENT_SLOT_KEY), false);
    });

    test('sections the owner will ask about are excluded', () => {
      for (const key of ['hero-banner', 'hero-split', 'layout-columns', 'embed-code', 'featured-products',
        'product-slider', 'collection-products', 'sticky-cta-bar', 'progress-spotlight', 'project-cards',
        'ornament-line', 'product-page', 'product-listing', 'layout-row', 'header-bar']) {
        assert.equal(PRODUCT_CONTENT_EXCLUDED_KEYS.includes(key), true, key);
      }
    });

    test('isProductContentSectionAllowed', () => {
      for (const key of PRODUCT_CONTENT_ALLOWED_KEYS) assert.equal(isProductContentSectionAllowed(key), true, key);
      for (const key of PRODUCT_CONTENT_EXCLUDED_KEYS) assert.equal(isProductContentSectionAllowed(key), false, key);
      for (const v of [PRODUCT_CONTENT_SLOT_KEY, 'unknown-section', 'Rich-Text', ' rich-text', '', null, undefined,
        42, {}, ['rich-text'], 'constructor', '__proto__']) {
        assert.equal(isProductContentSectionAllowed(v), false, String(v));
      }
    });
  });
}
