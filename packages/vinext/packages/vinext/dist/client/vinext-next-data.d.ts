import { NEXT_DATA } from "../shims/internal/utils.js";
//#region src/client/vinext-next-data.d.ts
export type VinextLinkPrefetchRoute = {
  canPrefetchLoadingShell: boolean;
  documentOnly?: boolean;
  isDynamic: boolean;
  patternParts: string[];
  /**
   * The route's segment config rules out static generation, so Next.js
   * renders it on every request, and its automatic prefetch never renders the
   * page. Read at build time. Never set with Cache Components: segment config
   * doesn't decide what renders dynamically there, so an automatic prefetch of
   * a dynamic route without a loading boundary still renders its page
   * (Next.js prefetches its static shell instead).
   */
  rendersDynamically?: true;
  /**
   * Intercepting pages that can render a URL of this route under a matching
   * interception context. Next.js builds each as its own route, so its
   * `rendersDynamically` replaces the route's own then. Set only alongside
   * `rendersDynamically` classification.
   */
  intercepts?: VinextLinkPrefetchIntercept[];
  requiresDynamicNavigationRequest?: boolean;
  /** The route has dynamic params above its root layout. */
  hasRootParams?: true;
};
export type VinextLinkPrefetchIntercept = {
  /** The URL pattern of the route the interception context must be on, or below. */
  sourcePatternParts: string[];
  /** The URL pattern the intercepting page intercepts. */
  targetPatternParts: string[];
  rendersDynamically?: true;
};
/**
 * Pages Router route pattern exposed to the client so the App Router's
 * navigation runtime can decide whether a soft-navigated URL should be
 * handled by Pages (hard nav) or App (RSC). Mirrors the public shape of
 * `VinextLinkPrefetchRoute` so a single trie matcher handles both.
 *
 * `canPrefetchLoadingShell` is always `false` for Pages routes — Pages
 * does not have a separate loading boundary and its prefetch surface is
 * `_next/data/<buildId>/<page>.json`.
 */
export type VinextPagesLinkPrefetchRoute = {
  canPrefetchLoadingShell: false;
  isDynamic: boolean;
  patternParts: string[];
  requiresDynamicNavigationRequest?: boolean;
};
export type VinextNextData = {
  /** vinext-specific additions (not part of Next.js upstream). */
  __vinext?: {
    /** Absolute URL of the page module for dynamic import. */
    pageModuleUrl?: string;
    /** Absolute URL of the `_app` module for dynamic import. */
    appModuleUrl?: string;
    /** True when the Pages Router server has middleware/proxy configured. */
    hasMiddleware?: boolean;
    /** True when build-time rewrites can affect the initial Pages Router ready state. */
    hasRewrites?: boolean;
    /** Server-resolved Pages route URL used to hydrate fallback shells behind rewrites. */
    routeUrl?: string;
  };
} & NEXT_DATA;
type BrowserVinextNextData = NonNullable<Window["__NEXT_DATA__"]> & VinextNextData;
type VinextLocaleGlobalTarget = {
  __VINEXT_LOCALE__: string | undefined;
  __VINEXT_LOCALES__: string[] | undefined;
  __VINEXT_DEFAULT_LOCALE__: string | undefined;
};
export declare function extractVinextNextDataJson(html: string): string | null;
export declare function parseVinextNextDataJson(json: string): BrowserVinextNextData;
export declare function applyVinextLocaleGlobals(target: VinextLocaleGlobalTarget, nextData: VinextNextData): void;
//#endregion