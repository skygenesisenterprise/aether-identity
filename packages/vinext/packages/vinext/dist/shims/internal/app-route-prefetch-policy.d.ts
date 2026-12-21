import { VinextLinkPrefetchRoute } from "../../client/vinext-next-data.js";
//#region src/shims/internal/app-route-prefetch-policy.d.ts
declare global {
  interface Window {
    __VINEXT_LINK_PREFETCH_ROUTES__?: VinextLinkPrefetchRoute[];
  }
}
/**
 * How an App Router prefetch for a given href should behave: whether to issue
 * it at all, whether the response is reusable by a later navigation, and which
 * cache TTL family applies.
 */
export type AppRoutePrefetchPolicy = {
  cacheForNavigation: boolean;
  /**
   * How the dynamic stale-time signal affects this prefetch. Navigation data
   * takes it verbatim, explicit full prefetches fall back to the static window
   * only when it is zero, and loading shells ignore it because their contents
   * are static. "learning-only" keeps a dynamic render out of navigation reuse
   * and holds it for the static window instead.
   */
  dynamicStaleTime: "verbatim" | "full-prefetch" | "ignore" | "learning-only";
  fallbackTtl: "dynamic" | "static";
  prefetchShellFirst: boolean;
  /**
   * The route renders dynamically (`rendersDynamically`), so the prefetch
   * never renders its page: an href with search params fetches the loading
   * shell instead of the page with empty search params.
   */
  rendersDynamically?: true;
  /** Fetch the route tree before the concrete page segment. */
  requiresRouteTreePrefetch?: true;
  shouldPrefetch: boolean;
};
export declare function canAutoPrefetchFullAppRoute(href: string): boolean;
/**
 * `interceptionContext` is the prefetch's interception context
 * (`getPrefetchInterceptionContext`).
 */
export declare function resolveAutoAppRoutePrefetch(href: string, interceptionContext?: string | null): AppRoutePrefetchPolicy;
export declare function resolveFullAppRoutePrefetch(): AppRoutePrefetchPolicy;
//#endregion