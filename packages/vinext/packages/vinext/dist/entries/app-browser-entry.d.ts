import { AppRoute, RouteManifest } from "../routing/app-route-graph.js";
import { NextRewrite } from "../config/next-config.js";
import { VinextLinkPrefetchRoute, VinextPagesLinkPrefetchRoute } from "../client/vinext-next-data.js";
//#region src/entries/app-browser-entry.d.ts
/**
 * Generate the virtual browser entry module.
 *
 * This runs in the client (browser). It hydrates the page from the
 * embedded RSC payload and handles client-side navigation by re-fetching
 * RSC streams.
 */
export declare function generateBrowserEntry(routes?: readonly AppRoute[], pagesPrefetchRoutes?: readonly VinextPagesLinkPrefetchRoute[], rewrites?: {
  afterFiles: NextRewrite[];
  beforeFiles: NextRewrite[];
  fallback: NextRewrite[];
}, locales?: readonly string[], classifier?: AppRouteDynamicRenderClassifier): string;
/**
 * App route handlers for hybrid App/Pages ownership, with their static
 * segments hashed so the client never receives their paths in plain text.
 */
export declare function toHashedRouteHandlerRoutes(routes: readonly AppRoute[]): VinextLinkPrefetchRoute[];
type AppRouteIntercept = AppRoute["siblingIntercepts"][number];
/** Reads, at build time, which App pages Next.js renders on every request. */
export type AppRouteDynamicRenderClassifier = {
  route(route: AppRoute): boolean;
  /**
   * `layoutPaths` holds the layouts above the intercepting page outside its
   * own branch: the source route's, and the slot's.
   */
  intercept(intercept: AppRouteIntercept, layoutPaths: readonly string[]): boolean;
};
/** Project an `AppRoute` down to the public `VinextLinkPrefetchRoute` shape. */
export declare function toLinkPrefetchRoute(route: AppRoute, hasSiblingInterceptLoading?: boolean, rendersDynamically?: boolean): VinextLinkPrefetchRoute;
/**
 * Project App routes together so sibling-intercept loading is applied to its
 * target route. `classifier` reads each route's segment config, and each
 * intercepting page's, which applies to its target route.
 */
export declare function toLinkPrefetchRoutes(routes: readonly AppRoute[], classifier?: AppRouteDynamicRenderClassifier): VinextLinkPrefetchRoute[];
/**
 * Generate the virtual module that holds the browser RouteManifest.
 *
 * The App browser runtime imports it dynamically when hydration starts, so the
 * manifest, which grows with every route, stays out of the entry chunk. The
 * JSON string keeps the parse on V8's fast JSON path.
 */
export declare function generateBrowserRouteManifestModule(routeManifest: RouteManifest | null): string;
//#endregion