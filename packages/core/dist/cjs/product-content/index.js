"use strict";
/*
 * Per-product page content (M180).
 *
 * A product can own one content page (page type PRODUCT_CONTENT) whose
 * sections are rendered inside the shared product template at the slot
 * section. This module is the only place the slot key, the limits and the
 * section allow-list exist (api, web and dashboard import it).
 *
 * Every section key registered in the storefront theme is on exactly one of
 * the two lists below, except the slot key itself, which is on neither. A
 * test in each app fails when a registered key is unclassified, so a new
 * section is never allowed (or hidden) by accident.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRODUCT_CONTENT_EXCLUDED_KEYS = exports.PRODUCT_CONTENT_ALLOWED_KEYS = exports.PRODUCT_CONTENT_KEPT_VERSIONS = exports.MAX_PRODUCT_CONTENT_SECTIONS = exports.PRODUCT_CONTENT_SLOT_KEY = exports.PRODUCT_CONTENT_PAGE_TYPE = exports.PRODUCT_CONTENT_APP_KEY = void 0;
exports.isProductContentSectionAllowed = isProductContentSectionAllowed;
/** Store app that turns the feature on for a store. */
exports.PRODUCT_CONTENT_APP_KEY = 'product_content';
/** Page type of a content page owned by a product. */
exports.PRODUCT_CONTENT_PAGE_TYPE = 'PRODUCT_CONTENT';
/** Section key of the slot placed in the product template. */
exports.PRODUCT_CONTENT_SLOT_KEY = 'product-content';
/** Most sections one content page may hold. */
exports.MAX_PRODUCT_CONTENT_SECTIONS = 30;
/** Versions kept per content page (older ones are pruned). */
exports.PRODUCT_CONTENT_KEPT_VERSIONS = 10;
/** Sections an owner may add to product content. */
exports.PRODUCT_CONTENT_ALLOWED_KEYS = [
    'rich-text',
    'image-with-text',
    'single-image',
    'image-gallery',
    'video',
    'feature-grid',
    'steps',
    'faq-list',
    'testimonials',
    'trust-badges',
    'call-to-action',
    'comparison-table',
    'spacer',
];
/** Every other registered section key: never offered, dropped at read time. */
exports.PRODUCT_CONTENT_EXCLUDED_KEYS = [
    // Heroes: default to an <h1> and preload their image at high priority.
    'hero-banner',
    'hero-slider',
    'aurora-hero',
    'hero-video',
    'hero-split',
    'hero-outline',
    'hero-sunrise',
    'hero-dawn',
    'cover-hero',
    // Offers an H1 block and a raw HTML block; third-party script.
    'layout-columns',
    'embed-code',
    // Product rows belong in the shared template.
    'featured-products',
    'product-slider',
    'collection-products',
    'category-tiles',
    // Client-heavy or not yet run inside a product page.
    'parallax-banner',
    'brand-band',
    'before-after',
    'image-hotspots',
    'masonry-gallery',
    'bento-grid',
    'animated-features',
    'marquee-text',
    'gallery-slider',
    'testimonial-carousel',
    'team-grid',
    'progress-spotlight',
    'project-cards',
    'timeline',
    'pricing-table',
    'quote-banner',
    'logo-list',
    'logo-marquee',
    'stats-bar',
    'countdown',
    'map',
    'newsletter-signup',
    'social-icons',
    'promise-band',
    'stage-scenes',
    'story-pinned',
    'sticky-steps',
    'motion-path',
    'marquee-band',
    'ornament-line',
    'look-spread',
    'object-study',
    'script-manifesto',
    'impact-arc',
    'pattern-band',
    // Clashes with the buy area on mobile.
    'sticky-cta-bar',
    // Product template sections.
    'product-page',
    'product-title',
    'product-price',
    'product-variants',
    'product-buy',
    'product-gallery',
    'product-details',
    'add-to-cart',
    'product-breadcrumb',
    'product-short-description',
    'product-promotions',
    'product-bundles',
    'product-personalization',
    'product-trust',
    'product-shipping',
    'product-tabs',
    'product-description',
    'product-specifications',
    'product-faq',
    'product-shipping-returns',
    'product-stories',
    // Listing section.
    'product-listing',
    // Containers.
    'layout-row',
    'layout-column',
    'layout-grid',
    // Chrome sections.
    'header-bar',
    'footer-columns',
    'copyright-bar',
    'announcement-bar',
    'mega-menu',
    'mobile-bottom-nav',
];
const ALLOWED = new Set(exports.PRODUCT_CONTENT_ALLOWED_KEYS);
/** True when `key` is a section an owner may add to product content. */
function isProductContentSectionAllowed(key) {
    return typeof key === 'string' && ALLOWED.has(key);
}
