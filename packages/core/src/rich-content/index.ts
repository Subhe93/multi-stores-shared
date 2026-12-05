/*
 * Rich-content markup contract (M176).
 *
 * The dashboard editor writes this markup into HTML fields (product
 * description first), the API sanitiser keeps exactly this markup, and the
 * storefront styles and post-processes it. Class names, presets, the embed
 * URL grammar and the poster pattern exist only here (api, web and dashboard
 * import them).
 *
 *   image     <img class="rte-img [rte-align-*] [rte-size-*]" src="/uploads/content/<file>.webp"
 *                  alt width height loading="lazy" decoding="async">
 *   figure    <figure class="rte-figure [rte-align-*] [rte-size-*]">
 *               <img class="rte-img" ...><figcaption>text</figcaption></figure>
 *   linked    <a href><img ...></a>
 *   embed     <iframe src="<canonical embed URL>" width="560" height="315" title
 *                  loading="lazy" allowfullscreen data-poster="/uploads/video-posters/<uuid>.webp">
 *   video     <video class="rte-video" src="/uploads/..." controls preload="metadata"
 *                  playsinline poster="/uploads/..." width height></video>
 *
 * An image without an rte-size class keeps its natural / attribute size
 * (max-width: 100%); presets apply only to images inserted or resized in the
 * editor. Pure string functions: no DOM, no URL global, no imports.
 */

// ── Media modes ──

/** What an editor usage may hold: nothing, images only, or images + embeds + uploaded video. */
export const RTE_MEDIA_MODES = ['none', 'images', 'full'] as const;
export type RteMediaMode = (typeof RTE_MEDIA_MODES)[number];

// ── Class names ──

export const RTE_IMG_CLASS = 'rte-img';
export const RTE_FIGURE_CLASS = 'rte-figure';
export const RTE_VIDEO_CLASS = 'rte-video';
export const RTE_ALIGN_CLASS_PREFIX = 'rte-align-';
export const RTE_SIZE_CLASS_PREFIX = 'rte-size-';

/** Logical alignment (start/end follow the text direction). */
export const RTE_ALIGNS = ['start', 'center', 'end'] as const;
export type RteAlign = (typeof RTE_ALIGNS)[number];

/** Width presets in percent of the content column. */
export const RTE_SIZES = [25, 50, 75, 100] as const;
export type RteSize = (typeof RTE_SIZES)[number];

/** Upload folder of images inserted through the editor (`/uploads/content/...`). */
export const RTE_CONTENT_UPLOAD_FOLDER = 'content';

/** Attributes an uploaded `<video>` in rich content must never carry. */
export const RTE_VIDEO_FORBIDDEN_ATTRS = ['autoplay', 'loop', 'muted'] as const;

export function isRteAlign(value: unknown): value is RteAlign {
  return typeof value === 'string' && (RTE_ALIGNS as readonly string[]).includes(value);
}

export function isRteSize(value: unknown): value is RteSize {
  return typeof value === 'number' && (RTE_SIZES as readonly number[]).includes(value);
}

export function rteAlignClass(align: RteAlign): string {
  return `${RTE_ALIGN_CLASS_PREFIX}${align}`;
}

export function rteSizeClass(size: RteSize): string {
  return `${RTE_SIZE_CLASS_PREFIX}${size}`;
}

function classTokens(className: string | null | undefined): string[] {
  return typeof className === 'string' ? className.split(/\s+/).filter(Boolean) : [];
}

/** Alignment held by a class string, or null (no align class, or an unknown value). */
export function readRteAlign(className: string | null | undefined): RteAlign | null {
  for (const token of classTokens(className)) {
    if (!token.startsWith(RTE_ALIGN_CLASS_PREFIX)) continue;
    const value = token.slice(RTE_ALIGN_CLASS_PREFIX.length);
    if (isRteAlign(value)) return value;
  }
  return null;
}

/**
 * Size preset held by a class string, or null. Null means "no preset": the
 * image keeps its natural / attribute size and must not be given one.
 */
export function readRteSize(className: string | null | undefined): RteSize | null {
  for (const token of classTokens(className)) {
    if (!token.startsWith(RTE_SIZE_CLASS_PREFIX)) continue;
    const raw = token.slice(RTE_SIZE_CLASS_PREFIX.length);
    if (!/^\d{1,3}$/.test(raw)) continue;
    const value = Number(raw);
    if (isRteSize(value)) return value;
  }
  return null;
}

export interface RteClassPatch {
  /** undefined keeps the current alignment, null removes it. */
  align?: RteAlign | null;
  /** undefined keeps the current size preset, null removes it. */
  size?: RteSize | null;
}

/**
 * Returns the class string with its align / size classes replaced. Every
 * other class is kept in its order; the align class then the size class are
 * appended last. Unknown `rte-align-*` / `rte-size-*` tokens are dropped, so
 * the result never holds two of a kind.
 */
export function writeRteClasses(className: string | null | undefined, patch: RteClassPatch = {}): string {
  const align = patch.align === undefined ? readRteAlign(className) : patch.align;
  const size = patch.size === undefined ? readRteSize(className) : patch.size;
  const out: string[] = [];
  for (const token of classTokens(className)) {
    if (token.startsWith(RTE_ALIGN_CLASS_PREFIX) || token.startsWith(RTE_SIZE_CLASS_PREFIX)) continue;
    if (!out.includes(token)) out.push(token);
  }
  if (align && isRteAlign(align)) out.push(rteAlignClass(align));
  if (size != null && isRteSize(size)) out.push(rteSizeClass(size));
  return out.join(' ');
}

/**
 * Canonical class string of a media element: `<base> [align] [size]`, e.g.
 * `rteMediaClass(RTE_IMG_CLASS, { align: 'center', size: 50 })`.
 */
export function rteMediaClass(
  base: string,
  options: { align?: RteAlign | null; size?: RteSize | null } = {},
): string {
  return writeRteClasses(base, { align: options.align ?? null, size: options.size ?? null });
}

// ── Embeds by link (YouTube / Vimeo) ──

export type RichEmbedKind = 'youtube' | 'vimeo';

export interface RichEmbed {
  kind: RichEmbedKind;
  /** Provider video id. */
  id: string;
  /** Vimeo privacy hash of an unlisted video, when present. */
  hash?: string;
  /** The only `src` an `<iframe>` in rich content may hold. */
  embedUrl: string;
  /** Watch page (`https://www.youtube.com/watch?v=<id>`, `https://vimeo.com/<id>[/<hash>]`). */
  canonicalUrl: string;
}

/** Fixed `width` / `height` attributes of a stored embed iframe (16:9 box). */
export const RTE_EMBED_WIDTH = 560;
export const RTE_EMBED_HEIGHT = 315;

export const RTE_EMBED_HOST_YOUTUBE = 'www.youtube-nocookie.com';
export const RTE_EMBED_HOST_VIMEO = 'player.vimeo.com';

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
const VIMEO_HASH = /^[A-Za-z0-9]{6,20}$/;

/**
 * Canonical embed URL for a video:
 *   youtube  https://www.youtube-nocookie.com/embed/<id>
 *   vimeo    https://player.vimeo.com/video/<id>?h=<hash>&dnt=1   (no `h` without a hash)
 * Returns null when the id or hash is not valid for the provider.
 */
export function buildEmbedUrl(video: { kind: RichEmbedKind; id: string; hash?: string | null }): string | null {
  if (!video || typeof video.id !== 'string') return null;
  if (video.kind === 'youtube') {
    return YT_ID.test(video.id) ? `https://${RTE_EMBED_HOST_YOUTUBE}/embed/${video.id}` : null;
  }
  if (video.kind === 'vimeo') {
    if (!VIMEO_ID.test(video.id)) return null;
    if (video.hash != null && video.hash !== '' && !VIMEO_HASH.test(video.hash)) return null;
    const base = `https://${RTE_EMBED_HOST_VIMEO}/video/${video.id}`;
    return video.hash ? `${base}?h=${video.hash}&dnt=1` : `${base}?dnt=1`;
  }
  return null;
}

function makeEmbed(kind: RichEmbedKind, id: string | null | undefined, hash?: string | null): RichEmbed | null {
  if (!id) return null;
  const embedUrl = buildEmbedUrl({ kind, id, hash });
  if (!embedUrl) return null;
  if (kind === 'youtube') {
    return { kind, id, embedUrl, canonicalUrl: `https://www.youtube.com/watch?v=${id}` };
  }
  return hash
    ? { kind, id, hash, embedUrl, canonicalUrl: `https://vimeo.com/${id}/${hash}` }
    : { kind, id, embedUrl, canonicalUrl: `https://vimeo.com/${id}` };
}

/** First value of a query parameter in `?a=1&b=2` (raw, not percent-decoded), or null. */
function queryParam(query: string, name: string): string | null {
  for (const pair of query.replace(/^\?/, '').split('&')) {
    const eq = pair.indexOf('=');
    const key = eq < 0 ? pair : pair.slice(0, eq);
    if (key === name) return eq < 0 ? '' : pair.slice(eq + 1);
  }
  return null;
}

/**
 * Strict YouTube / Vimeo parser for watch, share and embed URLs. Accepts
 *   youtube.com | m.youtube.com | youtube-nocookie.com (with or without www):
 *     /watch?v=<id>, /embed/<id>, /shorts/<id>, /live/<id>
 *   youtu.be/<id>
 *   vimeo.com/<id>[/<hash>]
 *   player.vimeo.com/video/<id>[?h=<hash>]
 * over http(s) or protocol-relative, with `&amp;` in the query tolerated.
 * Every other host or shape returns null: never iframe a generic URL.
 * Extra query parameters (start time, tracking) are dropped.
 */
export function parseEmbedUrl(raw: unknown): RichEmbed | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().replace(/&amp;/gi, '&');
  if (value.length === 0 || value.length > 500) return null;
  // No whitespace, control characters, backslashes or quotes anywhere.
  if (/[\s\u0000-\u001f\u007f\\"'<>]/.test(value)) return null;
  if (value.startsWith('//')) value = `https:${value}`;
  const m = /^https?:\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(value);
  if (!m) return null;
  const authority = m[1].toLowerCase();
  // Credentials and ports are refused; so is anything that is not a plain host name.
  if (!/^[a-z0-9.-]+$/.test(authority)) return null;
  const host = authority.replace(/^www\./, '');
  const parts = m[2].split('/').filter(Boolean);
  const query = m[3] ?? '';

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (parts.length === 1 && parts[0] === 'watch') return makeEmbed('youtube', queryParam(query, 'v'));
    if (parts.length === 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
      // /embed/videoseries?list=... is a playlist player whose name happens to fit the id pattern.
      if (parts[1] === 'videoseries') return null;
      return makeEmbed('youtube', parts[1]);
    }
    return null;
  }
  if (host === 'youtu.be') return parts.length === 1 ? makeEmbed('youtube', parts[0]) : null;
  if (host === 'vimeo.com') {
    if (parts.length === 1) return makeEmbed('vimeo', parts[0]);
    if (parts.length === 2) return VIMEO_HASH.test(parts[1]) ? makeEmbed('vimeo', parts[0], parts[1]) : null;
    return null;
  }
  if (host === 'player.vimeo.com') {
    if (parts.length !== 2 || parts[0] !== 'video') return null;
    const hash = queryParam(query, 'h');
    if (hash === null || hash === '') return makeEmbed('vimeo', parts[1]);
    return VIMEO_HASH.test(hash) ? makeEmbed('vimeo', parts[1], hash) : null;
  }
  return null;
}

/**
 * Canonical embed URL for any accepted YouTube / Vimeo URL, or null. Use it
 * for the stored iframe `src` (sanitiser, editor) so `youtube.com/embed/<id>`
 * becomes the nocookie host and a Vimeo URL keeps its privacy hash.
 */
export function normalizeEmbedUrl(raw: unknown): string | null {
  return parseEmbedUrl(raw)?.embedUrl ?? null;
}

// ── Embed poster ──

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** The only accepted shape of an iframe `data-poster` value (lowercase uuid, webp). */
export const RTE_EMBED_POSTER_RE = new RegExp(`^/uploads/video-posters/${UUID}\\.webp$`);

/** True when the value is exactly `/uploads/video-posters/<uuid>.webp`. */
export function isRteEmbedPoster(value: unknown): value is string {
  return typeof value === 'string' && RTE_EMBED_POSTER_RE.test(value);
}

// ── Upload paths ──

/**
 * True for a relative path into our own storage (`/uploads/<...>`), the only
 * image / video source the editor inserts. Refuses `..` segments, a second
 * leading slash, backslashes, whitespace, control characters and quotes.
 */
export function isRteUploadPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!/^\/uploads\/[^/]/.test(value)) return false;
  if (/[\s\u0000-\u001f\u007f\\"'<>]/.test(value)) return false;
  const path = value.split(/[?#]/)[0];
  return !path.split('/').some((segment) => segment === '..' || segment === '.' || /^%2e/i.test(segment));
}

// ── Content detection ──

/** Tags that count as content on their own (an HTML value with one of them is not blank). */
export const RTE_MEDIA_TAGS = ['img', 'picture', 'iframe', 'video', 'audio'] as const;

const MEDIA_TAG_RE = new RegExp(`<(?:${RTE_MEDIA_TAGS.join('|')})(?=[\\s/>])`, 'i');

/** True when the HTML holds at least one media tag (img, picture, iframe, video, audio). */
export function hasRichMedia(html: unknown): boolean {
  return typeof html === 'string' && MEDIA_TAG_RE.test(html);
}

/**
 * True when the HTML shows something: visible text or a media tag. Empty
 * paragraphs, `<br>`, `&nbsp;` and zero-width characters are blank. Use it
 * wherever "is this description empty" was decided from stripped text, so an
 * image-only or video-only value is not treated as blank.
 */
export function hasRichContent(html: unknown): boolean {
  if (typeof html !== 'string' || html.length === 0) return false;
  if (hasRichMedia(html)) return true;
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|#0*160|#x0*a0|#0*8203|#x0*200b|zwnj|zwj|#0*65279|#x0*feff);/gi, ' ')
    .replace(/[​-‍⁠﻿]/g, ' ');
  return /\S/.test(text);
}
