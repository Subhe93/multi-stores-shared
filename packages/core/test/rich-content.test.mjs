/*
 * Tests for @multi-stores/core/rich-content (M176 rich-content markup contract).
 * Runs against the committed builds (dist/esm and dist/cjs).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import * as esm from '../dist/esm/rich-content/index.js';

const require = createRequire(import.meta.url);
const cjs = require('../dist/cjs/rich-content/index.js');

const YT = 'dQw4w9WgXcQ';
const YT_EMBED = `https://www.youtube-nocookie.com/embed/${YT}`;
const UUID = '0f8b2c4e-1a2b-4c3d-8e9f-a0b1c2d3e4f5';

for (const [name, mod] of [['esm', esm], ['cjs', cjs]]) {
  describe(`rich-content (${name})`, () => {
    test('constants', () => {
      assert.equal(mod.RTE_IMG_CLASS, 'rte-img');
      assert.equal(mod.RTE_FIGURE_CLASS, 'rte-figure');
      assert.equal(mod.RTE_VIDEO_CLASS, 'rte-video');
      assert.deepEqual([...mod.RTE_ALIGNS], ['start', 'center', 'end']);
      assert.deepEqual([...mod.RTE_SIZES], [25, 50, 75, 100]);
      assert.deepEqual([...mod.RTE_MEDIA_MODES], ['none', 'images', 'full']);
      assert.equal(mod.RTE_CONTENT_UPLOAD_FOLDER, 'content');
      assert.equal(mod.RTE_EMBED_WIDTH, 560);
      assert.equal(mod.RTE_EMBED_HEIGHT, 315);
      assert.deepEqual([...mod.RTE_VIDEO_FORBIDDEN_ATTRS], ['autoplay', 'loop', 'muted']);
    });

    test('class builders and guards', () => {
      assert.equal(mod.rteAlignClass('end'), 'rte-align-end');
      assert.equal(mod.rteSizeClass(75), 'rte-size-75');
      assert.equal(mod.isRteAlign('center'), true);
      assert.equal(mod.isRteAlign('left'), false);
      assert.equal(mod.isRteSize(50), true);
      assert.equal(mod.isRteSize('50'), false);
      assert.equal(mod.isRteSize(33), false);
    });

    test('reads align and size from a class string', () => {
      assert.equal(mod.readRteAlign('rte-img rte-align-center rte-size-50'), 'center');
      assert.equal(mod.readRteSize('rte-img rte-align-center rte-size-50'), 50);
      assert.equal(mod.readRteSize('  rte-size-100\n'), 100);
    });

    test('no class, foreign classes and unknown presets read as null', () => {
      for (const v of [undefined, null, '', 'alignnone size-medium wp-image-12', 'rte-img']) {
        assert.equal(mod.readRteAlign(v), null, String(v));
        assert.equal(mod.readRteSize(v), null, String(v));
      }
      assert.equal(mod.readRteAlign('rte-align-left'), null);
      assert.equal(mod.readRteSize('rte-size-33'), null);
      assert.equal(mod.readRteSize('rte-size-'), null);
      assert.equal(mod.readRteSize('rte-size-50px'), null);
      assert.equal(mod.readRteSize('xrte-size-50'), null);
    });

    test('an unknown token does not hide a valid one', () => {
      assert.equal(mod.readRteSize('rte-size-33 rte-size-25'), 25);
      assert.equal(mod.readRteAlign('rte-align-left rte-align-end'), 'end');
    });

    test('writeRteClasses replaces, keeps and removes', () => {
      assert.equal(mod.writeRteClasses('rte-img rte-align-start rte-size-25', { align: 'end' }), 'rte-img rte-align-end rte-size-25');
      assert.equal(mod.writeRteClasses('rte-img rte-align-start rte-size-25', { size: 100 }), 'rte-img rte-align-start rte-size-100');
      assert.equal(mod.writeRteClasses('rte-img rte-align-start rte-size-25', { align: null, size: null }), 'rte-img');
      assert.equal(mod.writeRteClasses('rte-size-50 foo rte-img', {}), 'foo rte-img rte-size-50');
      assert.equal(mod.writeRteClasses(null, { align: 'center' }), 'rte-align-center');
      assert.equal(mod.writeRteClasses('', {}), '');
    });

    test('writeRteClasses never adds a size preset on its own (R5)', () => {
      assert.equal(mod.writeRteClasses('wp-image-7 size-full', { align: 'center' }), 'wp-image-7 size-full rte-align-center');
      assert.equal(mod.readRteSize(mod.writeRteClasses('wp-image-7', { align: 'center' })), null);
    });

    test('writeRteClasses drops duplicates and unknown rte tokens', () => {
      assert.equal(mod.writeRteClasses('a a rte-size-33 rte-size-25 rte-size-50 rte-align-left', {}), 'a rte-size-25');
      assert.equal(mod.writeRteClasses('a', { align: 'left', size: 33 }), 'a');
    });

    test('writeRteClasses is idempotent', () => {
      const once = mod.writeRteClasses('x rte-align-end y rte-size-75', {});
      assert.equal(mod.writeRteClasses(once, {}), once);
    });

    test('rteMediaClass builds the canonical string', () => {
      assert.equal(mod.rteMediaClass('rte-img'), 'rte-img');
      assert.equal(mod.rteMediaClass('rte-img', { align: 'center', size: 50 }), 'rte-img rte-align-center rte-size-50');
      assert.equal(mod.rteMediaClass('rte-figure', { size: 25 }), 'rte-figure rte-size-25');
      assert.equal(mod.rteMediaClass('rte-img', { align: null, size: null }), 'rte-img');
    });

    test('buildEmbedUrl', () => {
      assert.equal(mod.buildEmbedUrl({ kind: 'youtube', id: YT }), YT_EMBED);
      assert.equal(mod.buildEmbedUrl({ kind: 'vimeo', id: '123456789' }), 'https://player.vimeo.com/video/123456789?dnt=1');
      assert.equal(mod.buildEmbedUrl({ kind: 'vimeo', id: '123456789', hash: 'abcdef1234' }),
        'https://player.vimeo.com/video/123456789?h=abcdef1234&dnt=1');
      assert.equal(mod.buildEmbedUrl({ kind: 'vimeo', id: '123456789', hash: null }), 'https://player.vimeo.com/video/123456789?dnt=1');
    });

    test('buildEmbedUrl refuses invalid ids, hashes and kinds', () => {
      assert.equal(mod.buildEmbedUrl({ kind: 'youtube', id: 'short' }), null);
      assert.equal(mod.buildEmbedUrl({ kind: 'youtube', id: `${YT}"` }), null);
      assert.equal(mod.buildEmbedUrl({ kind: 'vimeo', id: '12a' }), null);
      assert.equal(mod.buildEmbedUrl({ kind: 'vimeo', id: '123', hash: 'a&b=c' }), null);
      assert.equal(mod.buildEmbedUrl({ kind: 'dailymotion', id: 'x' }), null);
      assert.equal(mod.buildEmbedUrl(null), null);
      assert.equal(mod.buildEmbedUrl({ kind: 'youtube' }), null);
    });

    test('parses every YouTube shape to the nocookie embed', () => {
      for (const url of [
        `https://www.youtube.com/watch?v=${YT}`,
        `https://youtube.com/watch?v=${YT}&t=42s`,
        `https://www.youtube.com/watch?feature=share&v=${YT}`,
        `http://m.youtube.com/watch?v=${YT}`,
        `https://youtu.be/${YT}`,
        `https://youtu.be/${YT}?si=abc`,
        `https://www.youtube.com/embed/${YT}`,
        `https://www.youtube.com/embed/${YT}?rel=0&amp;start=3`,
        `https://www.youtube-nocookie.com/embed/${YT}`,
        `https://www.youtube.com/shorts/${YT}`,
        `https://www.youtube.com/live/${YT}`,
        `//www.youtube.com/embed/${YT}`,
        `  HTTPS://WWW.YOUTUBE.COM/embed/${YT}  `,
      ]) {
        const parsed = mod.parseEmbedUrl(url);
        assert.ok(parsed, url);
        assert.deepEqual(parsed, {
          kind: 'youtube', id: YT, embedUrl: YT_EMBED, canonicalUrl: `https://www.youtube.com/watch?v=${YT}`,
        }, url);
        assert.equal(mod.normalizeEmbedUrl(url), YT_EMBED);
      }
    });

    test('parses Vimeo and keeps the privacy hash (R4)', () => {
      assert.deepEqual(mod.parseEmbedUrl('https://vimeo.com/123456789'), {
        kind: 'vimeo', id: '123456789',
        embedUrl: 'https://player.vimeo.com/video/123456789?dnt=1',
        canonicalUrl: 'https://vimeo.com/123456789',
      });
      const withHash = {
        kind: 'vimeo', id: '123456789', hash: 'abcdef1234',
        embedUrl: 'https://player.vimeo.com/video/123456789?h=abcdef1234&dnt=1',
        canonicalUrl: 'https://vimeo.com/123456789/abcdef1234',
      };
      assert.deepEqual(mod.parseEmbedUrl('https://vimeo.com/123456789/abcdef1234'), withHash);
      assert.deepEqual(mod.parseEmbedUrl('https://player.vimeo.com/video/123456789?h=abcdef1234'), withHash);
      assert.deepEqual(mod.parseEmbedUrl('https://player.vimeo.com/video/123456789?dnt=1&h=abcdef1234'), withHash);
      // The stored attribute value, entity-encoded as it sits in HTML.
      assert.deepEqual(mod.parseEmbedUrl('https://player.vimeo.com/video/123456789?h=abcdef1234&amp;dnt=1'), withHash);
      assert.equal(mod.parseEmbedUrl('https://player.vimeo.com/video/123456789').hash, undefined);
    });

    test('canonical embed URLs round-trip unchanged', () => {
      for (const url of [
        YT_EMBED,
        'https://player.vimeo.com/video/123456789?dnt=1',
        'https://player.vimeo.com/video/123456789?h=abcdef1234&dnt=1',
      ]) {
        assert.equal(mod.normalizeEmbedUrl(url), url);
        assert.equal(mod.buildEmbedUrl(mod.parseEmbedUrl(url)), url);
      }
    });

    test('canonical watch URLs round-trip through the parser', () => {
      for (const url of [`https://www.youtube.com/watch?v=${YT}`, 'https://vimeo.com/123456789/abcdef1234']) {
        assert.equal(mod.parseEmbedUrl(url).canonicalUrl, url);
        assert.equal(mod.parseEmbedUrl(mod.parseEmbedUrl(url).embedUrl).canonicalUrl, url);
      }
    });

    test('rejects other hosts, schemes and shapes', () => {
      for (const v of [
        '', '   ', null, undefined, 42, {},
        'https://example.com/embed/' + YT,
        `https://www.youtube.com.evil.example/embed/${YT}`,
        `https://evilyoutube.com/embed/${YT}`,
        `https://youtube.com@evil.example/embed/${YT}`,
        `https://user:pw@www.youtube.com/embed/${YT}`,
        `https://www.youtube.com:8443/embed/${YT}`,
        `https://www.youtube.com/embed/${YT}/extra`,
        'https://www.youtube.com/embed/short',
        'https://www.youtube.com/embed/videoseries?list=PLx',
        'https://www.youtube.com/channel/UCabc',
        'https://www.youtube.com/watch',
        `https://www.youtube.com/watch?vv=${YT}`,
        `https://youtu.be/${YT}/x`,
        `javascript:alert(1)//youtube.com/embed/${YT}`,
        `data:text/html,https://www.youtube.com/embed/${YT}`,
        `ftp://www.youtube.com/embed/${YT}`,
        `https://www.youtube.com\\@evil.example/embed/${YT}`,
        `https://www.youtube.com/embed/${YT}" onload="x`,
        `https://www.youtube.com/embed/${YT}\n`.padStart(600, ' ').replace(/^ +/, (s) => 'h'.repeat(s.length)),
        'https://vimeo.com/channels/staffpicks/123',
        'https://vimeo.com/abc',
        'https://vimeo.com/123456789/bad-hash!',
        'https://player.vimeo.com/video/123456789?h=bad-hash',
        'https://player.vimeo.com/123456789',
        'https://www.dailymotion.com/video/x8abc',
        'https://www.facebook.com/plugins/video.php?href=x',
        `/embed/${YT}`,
      ]) {
        assert.equal(mod.parseEmbedUrl(v), null, String(v));
        assert.equal(mod.normalizeEmbedUrl(v), null, String(v));
      }
    });

    test('embed poster pattern is exact (R3)', () => {
      const ok = `/uploads/video-posters/${UUID}.webp`;
      assert.equal(mod.isRteEmbedPoster(ok), true);
      assert.equal(mod.RTE_EMBED_POSTER_RE.test(ok), true);
      for (const v of [
        '', null, undefined, 7,
        `/uploads/video-posters/${UUID}.jpg`,
        `/uploads/video-posters/${UUID}.webp?x=1`,
        `/uploads/video-posters/${UUID.toUpperCase()}.webp`,
        `/uploads/video-posters/../content/${UUID}.webp`,
        `/uploads/content/${UUID}.webp`,
        `/uploads/video-posters/${UUID}.webp ` ,
        `/uploads/video-posters/${UUID}.webp\n`,
        `https://example.com/uploads/video-posters/${UUID}.webp`,
        `//example.com/uploads/video-posters/${UUID}.webp`,
        `/uploads/video-posters/x.webp`,
        `/uploads/video-posters/${UUID}.webp);background:url(x`,
      ]) {
        assert.equal(mod.isRteEmbedPoster(v), false, String(v));
      }
    });

    test('isRteUploadPath', () => {
      for (const v of ['/uploads/content/a.webp', '/uploads/products/x.mp4', '/uploads/imports/2026/a-b_c.jpg?v=2']) {
        assert.equal(mod.isRteUploadPath(v), true, v);
      }
      for (const v of [
        '', null, undefined, 3, '/uploads/', '/uploads', 'uploads/content/a.webp', '//uploads/content/a.webp',
        '/uploads//evil.example/a.webp', '/uploads/../etc/passwd', '/uploads/content/../../x', '/uploads/content/%2e%2e/x',
        '/uploads/content/./a.webp', '/uploads/content/a b.webp', '/uploads\\content\\a.webp', '/uploads/content/a.webp"x',
        'https://example.com/uploads/content/a.webp', 'data:image/png;base64,AAAA', 'blob:https://x/y',
      ]) {
        assert.equal(mod.isRteUploadPath(v), false, String(v));
      }
    });

    test('hasRichMedia', () => {
      for (const v of ['<img src="/uploads/content/a.webp">', '<p><IMG src=x></p>', '<iframe src="x"></iframe>',
        '<video class="rte-video" src="/uploads/products/a.mp4" controls></video>', '<figure class="rte-figure"><img/></figure>',
        '<picture><source srcset="a"></picture>', '<audio controls></audio>', '<img/>']) {
        assert.equal(mod.hasRichMedia(v), true, v);
      }
      for (const v of ['', null, undefined, 5, '<p>x</p>', '<images>', '<imgx>', '&lt;img src=x&gt;', 'img', '<figure></figure>']) {
        assert.equal(mod.hasRichMedia(v), false, String(v));
      }
    });

    test('hasRichContent: text or media', () => {
      for (const v of ['x', '<p>x</p>', '<p><br></p><p>x</p>', '<p><img src="/uploads/content/a.webp" alt=""></p>',
        `<iframe src="${YT_EMBED}"></iframe>`, '<video class="rte-video" src="/uploads/products/a.mp4"></video>',
        '<p>&amp;</p>', '<p>&#8364;</p>', '<ul><li>x</li></ul>']) {
        assert.equal(mod.hasRichContent(v), true, v);
      }
    });

    test('hasRichContent: blank values', () => {
      for (const v of ['', null, undefined, 0, {}, '   ', '<p></p>', '<p><br></p>', '<p>&nbsp;</p>', '<p>&#160;&#xA0;</p>',
        '<p> ​﻿</p>', '<p>&#8203;&zwnj;</p>', '<div><span class="a"></span></div>', '<!-- x -->',
        '<style>.a{color:red}</style>', '<script>var a = 1;</script>', '<h2> </h2>\n<p>\t</p>', '<figure><figcaption></figcaption></figure>',
        '<table><tbody><tr><td></td></tr></tbody></table>', '<hr>']) {
        assert.equal(mod.hasRichContent(v), false, String(v));
      }
    });
  });
}
