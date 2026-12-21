import { AppRoute } from "../routing/app-route-graph.js";
//#region src/build/app-page-static-eligibility.d.ts
/**
 * Whether Next.js classifies an App page route as static or SSG, read from its
 * layout, page and parallel-slot sources with the helpers dispatch applies to
 * the loaded modules. Only such a route has listed paths.
 *
 * An MDX source read without the MDX parser has unknown exports, so its route
 * is "unreadable". Its paths are still listed: the built runtime reads the real
 * exports and never stores a route that isn't static, while an unlisted path's
 * render failure would be dropped instead of failing. But no probe renders an
 * unreadable route's fallback, so it never certifies one.
 */
export declare function classifyAppPageRouteStaticEligibility(route: AppRoute, readMdxEsm: ((source: string) => string) | null): "eligible" | "ineligible" | "unreadable";
/**
 * Whether the route's segment config rules out static generation, so Next.js
 * renders it on every request. An "unreadable" route or a source that can't be
 * read counts as not dynamic.
 */
export declare function isAppPageRouteRenderedDynamically(route: AppRoute, readMdxEsm: ((source: string) => string) | null): boolean;
type AppRouteIntercept = AppRoute["siblingIntercepts"][number];
/**
 * Whether Next.js renders an intercepted page on every request. Next.js builds
 * the intercepting page as its own route (`/feed/(.)photos/[id]`): the
 * layouts of every folder from `app/` down to the intercepting page, then the
 * page. `layoutPaths` are the candidate layouts; those outside the page's
 * folder chain are ignored. An unreadable source counts as not dynamic.
 */
export declare function isAppInterceptRenderedDynamically(intercept: AppRouteIntercept, layoutPaths: readonly string[], readMdxEsm: ((source: string) => string) | null): boolean;
//#endregion