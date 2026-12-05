/** Store app that turns the feature on for a store. */
export declare const PRODUCT_CONTENT_APP_KEY = "product_content";
/** Page type of a content page owned by a product. */
export declare const PRODUCT_CONTENT_PAGE_TYPE = "PRODUCT_CONTENT";
/** Section key of the slot placed in the product template. */
export declare const PRODUCT_CONTENT_SLOT_KEY = "product-content";
/** Most sections one content page may hold. */
export declare const MAX_PRODUCT_CONTENT_SECTIONS = 30;
/** Versions kept per content page (older ones are pruned). */
export declare const PRODUCT_CONTENT_KEPT_VERSIONS = 10;
/** Sections an owner may add to product content. */
export declare const PRODUCT_CONTENT_ALLOWED_KEYS: readonly ["rich-text", "image-with-text", "single-image", "image-gallery", "video", "feature-grid", "steps", "faq-list", "testimonials", "trust-badges", "call-to-action", "comparison-table", "spacer"];
export type ProductContentAllowedKey = (typeof PRODUCT_CONTENT_ALLOWED_KEYS)[number];
/** Every other registered section key: never offered, dropped at read time. */
export declare const PRODUCT_CONTENT_EXCLUDED_KEYS: readonly ["hero-banner", "hero-slider", "aurora-hero", "hero-video", "hero-split", "hero-outline", "hero-sunrise", "hero-dawn", "cover-hero", "layout-columns", "embed-code", "featured-products", "product-slider", "collection-products", "category-tiles", "parallax-banner", "brand-band", "before-after", "image-hotspots", "masonry-gallery", "bento-grid", "animated-features", "marquee-text", "gallery-slider", "testimonial-carousel", "team-grid", "progress-spotlight", "project-cards", "timeline", "pricing-table", "quote-banner", "logo-list", "logo-marquee", "stats-bar", "countdown", "map", "newsletter-signup", "social-icons", "promise-band", "stage-scenes", "story-pinned", "sticky-steps", "motion-path", "marquee-band", "ornament-line", "look-spread", "object-study", "script-manifesto", "impact-arc", "pattern-band", "sticky-cta-bar", "product-page", "product-title", "product-price", "product-variants", "product-buy", "product-gallery", "product-details", "add-to-cart", "product-breadcrumb", "product-short-description", "product-promotions", "product-bundles", "product-personalization", "product-trust", "product-shipping", "product-tabs", "product-description", "product-specifications", "product-faq", "product-shipping-returns", "product-stories", "product-listing", "layout-row", "layout-column", "layout-grid", "header-bar", "footer-columns", "copyright-bar", "announcement-bar", "mega-menu", "mobile-bottom-nav"];
export type ProductContentExcludedKey = (typeof PRODUCT_CONTENT_EXCLUDED_KEYS)[number];
/** True when `key` is a section an owner may add to product content. */
export declare function isProductContentSectionAllowed(key: unknown): key is ProductContentAllowedKey;
