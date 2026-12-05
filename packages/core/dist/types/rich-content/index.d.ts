/** What an editor usage may hold: nothing, images only, or images + embeds + uploaded video. */
export declare const RTE_MEDIA_MODES: readonly ["none", "images", "full"];
export type RteMediaMode = (typeof RTE_MEDIA_MODES)[number];
export declare const RTE_IMG_CLASS = "rte-img";
export declare const RTE_FIGURE_CLASS = "rte-figure";
export declare const RTE_VIDEO_CLASS = "rte-video";
export declare const RTE_ALIGN_CLASS_PREFIX = "rte-align-";
export declare const RTE_SIZE_CLASS_PREFIX = "rte-size-";
/** Logical alignment (start/end follow the text direction). */
export declare const RTE_ALIGNS: readonly ["start", "center", "end"];
export type RteAlign = (typeof RTE_ALIGNS)[number];
/** Width presets in percent of the content column. */
export declare const RTE_SIZES: readonly [25, 50, 75, 100];
export type RteSize = (typeof RTE_SIZES)[number];
/** Upload folder of images inserted through the editor (`/uploads/content/...`). */
export declare const RTE_CONTENT_UPLOAD_FOLDER = "content";
/** Attributes an uploaded `<video>` in rich content must never carry. */
export declare const RTE_VIDEO_FORBIDDEN_ATTRS: readonly ["autoplay", "loop", "muted"];
export declare function isRteAlign(value: unknown): value is RteAlign;
export declare function isRteSize(value: unknown): value is RteSize;
export declare function rteAlignClass(align: RteAlign): string;
export declare function rteSizeClass(size: RteSize): string;
/** Alignment held by a class string, or null (no align class, or an unknown value). */
export declare function readRteAlign(className: string | null | undefined): RteAlign | null;
/**
 * Size preset held by a class string, or null. Null means "no preset": the
 * image keeps its natural / attribute size and must not be given one.
 */
export declare function readRteSize(className: string | null | undefined): RteSize | null;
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
export declare function writeRteClasses(className: string | null | undefined, patch?: RteClassPatch): string;
/**
 * Canonical class string of a media element: `<base> [align] [size]`, e.g.
 * `rteMediaClass(RTE_IMG_CLASS, { align: 'center', size: 50 })`.
 */
export declare function rteMediaClass(base: string, options?: {
    align?: RteAlign | null;
    size?: RteSize | null;
}): string;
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
export declare const RTE_EMBED_WIDTH = 560;
export declare const RTE_EMBED_HEIGHT = 315;
export declare const RTE_EMBED_HOST_YOUTUBE = "www.youtube-nocookie.com";
export declare const RTE_EMBED_HOST_VIMEO = "player.vimeo.com";
/**
 * Canonical embed URL for a video:
 *   youtube  https://www.youtube-nocookie.com/embed/<id>
 *   vimeo    https://player.vimeo.com/video/<id>?h=<hash>&dnt=1   (no `h` without a hash)
 * Returns null when the id or hash is not valid for the provider.
 */
export declare function buildEmbedUrl(video: {
    kind: RichEmbedKind;
    id: string;
    hash?: string | null;
}): string | null;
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
export declare function parseEmbedUrl(raw: unknown): RichEmbed | null;
/**
 * Canonical embed URL for any accepted YouTube / Vimeo URL, or null. Use it
 * for the stored iframe `src` (sanitiser, editor) so `youtube.com/embed/<id>`
 * becomes the nocookie host and a Vimeo URL keeps its privacy hash.
 */
export declare function normalizeEmbedUrl(raw: unknown): string | null;
/** The only accepted shape of an iframe `data-poster` value (lowercase uuid, webp). */
export declare const RTE_EMBED_POSTER_RE: RegExp;
/** True when the value is exactly `/uploads/video-posters/<uuid>.webp`. */
export declare function isRteEmbedPoster(value: unknown): value is string;
/**
 * True for a relative path into our own storage (`/uploads/<...>`), the only
 * image / video source the editor inserts. Refuses `..` segments, a second
 * leading slash, backslashes, whitespace, control characters and quotes.
 */
export declare function isRteUploadPath(value: unknown): value is string;
/** Tags that count as content on their own (an HTML value with one of them is not blank). */
export declare const RTE_MEDIA_TAGS: readonly ["img", "picture", "iframe", "video", "audio"];
/** True when the HTML holds at least one media tag (img, picture, iframe, video, audio). */
export declare function hasRichMedia(html: unknown): boolean;
/**
 * True when the HTML shows something: visible text or a media tag. Empty
 * paragraphs, `<br>`, `&nbsp;` and zero-width characters are blank. Use it
 * wherever "is this description empty" was decided from stripped text, so an
 * image-only or video-only value is not treated as blank.
 */
export declare function hasRichContent(html: unknown): boolean;
