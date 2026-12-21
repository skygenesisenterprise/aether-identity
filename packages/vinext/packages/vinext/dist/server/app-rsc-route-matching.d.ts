import { RoutePatternParams } from "../routing/route-pattern.js";
//#region src/server/app-rsc-route-matching.d.ts
/**
 * Sentinel slot key used for sibling-style interception entries.
 * When a matched intercept carries this key, the render layer replaces the
 * route's main page element instead of a parallel slot.
 */
export declare const SIBLING_PAGE_INTERCEPT_SLOT_KEY = "__vinext_page_intercept";
type AppRscRouteParams = RoutePatternParams;
type AppRscInterceptForMatching = {
  targetPattern: string;
  /**
   * URL pattern of the *intercepting route* (the path that owns the slot,
   * with route groups and `@slot` segments stripped). Mirrors Next.js'
   * `interceptingRoute` from `extractInterceptionRouteInformation`.
   *
   * Next.js implements interception as a rewrite that fires only when the
   * `Next-URL` header matches `^<sourceMatchPattern>(?:/.*)?$`. vinext's
   * matcher enforces the same constraint at `findIntercept`: an intercept
   * whose `targetPattern` matches the request URL is only valid when the
   * provided source pathname (X-Vinext-Interception-Context / Next-URL)
   * matches this pattern, with descendants allowed.
   *
   * Optional for backwards compat: when absent or empty, the matcher falls
   * back to the legacy behavior of matching by target alone (still gated on
   * a non-null source pathname).
   *
   * @see https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/generate-interception-routes-rewrites.ts
   */
  sourceMatchPattern?: string;
  sourcePageSegments?: readonly string[];
  interceptLayouts: readonly unknown[];
  interceptLayoutSegments?: readonly (readonly string[])[];
  interceptBranchSegments?: readonly string[];
  interceptLoadings?: readonly unknown[];
  interceptLoadingTreePositions?: readonly number[];
  interceptNotFoundBranchSegments?: readonly string[];
  interceptNotFounds?: readonly unknown[];
  interceptNotFoundTreePositions?: readonly number[];
  __loadInterceptLayouts?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptLoadings?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptNotFounds?: readonly (() => Promise<unknown>)[] | null;
  page: unknown;
  __pageLoader?: (() => Promise<unknown>) | null;
  notFound?: unknown;
  __loadNotFound?: (() => Promise<unknown>) | null;
  notFoundTreePosition?: number | null;
  interceptForbiddens?: readonly unknown[];
  interceptForbiddenTreePositions?: readonly number[];
  __loadInterceptForbiddens?: readonly (() => Promise<unknown>)[] | null;
  interceptUnauthorizeds?: readonly unknown[];
  interceptUnauthorizedTreePositions?: readonly number[];
  __loadInterceptUnauthorizeds?: readonly (() => Promise<unknown>)[] | null;
  interceptErrors?: readonly unknown[];
  interceptErrorTreePositions?: readonly number[];
  __loadInterceptErrors?: readonly (() => Promise<unknown>)[] | null;
  params: readonly string[];
};
type AppRscSlotForMatching = {
  id?: string | null;
  intercepts?: readonly AppRscInterceptForMatching[];
};
type AppRscSiblingInterceptForMatching = {
  id?: string | null;
  targetPattern: string;
  sourceMatchPattern: string | null;
  sourcePageSegments?: readonly string[];
  slotId: string | null;
  interceptLayouts: readonly unknown[];
  interceptLayoutSegments?: readonly (readonly string[])[];
  interceptBranchSegments?: readonly string[];
  interceptLoadings?: readonly unknown[];
  interceptLoadingTreePositions?: readonly number[];
  interceptNotFoundBranchSegments?: readonly string[];
  interceptNotFounds?: readonly unknown[];
  interceptNotFoundTreePositions?: readonly number[];
  __loadInterceptLayouts?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptLoadings?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptNotFounds?: readonly (() => Promise<unknown>)[] | null;
  page: unknown;
  __pageLoader?: (() => Promise<unknown>) | null;
  notFound?: unknown;
  __loadNotFound?: (() => Promise<unknown>) | null;
  notFoundTreePosition?: number | null;
  interceptForbiddens?: readonly unknown[];
  interceptForbiddenTreePositions?: readonly number[];
  __loadInterceptForbiddens?: readonly (() => Promise<unknown>)[] | null;
  interceptUnauthorizeds?: readonly unknown[];
  interceptUnauthorizedTreePositions?: readonly number[];
  __loadInterceptUnauthorizeds?: readonly (() => Promise<unknown>)[] | null;
  interceptErrors?: readonly unknown[];
  interceptErrorTreePositions?: readonly number[];
  __loadInterceptErrors?: readonly (() => Promise<unknown>)[] | null;
  params: readonly string[];
};
type AppRscRouteForMatching = {
  __loadRouteHandler?: unknown;
  ids?: {
    route?: string | null;
  } | null;
  pattern: string;
  patternParts: string[];
  routeHandler?: unknown;
  routeSegments?: readonly string[] | null;
  slots?: Record<string, AppRscSlotForMatching>;
  siblingIntercepts?: AppRscSiblingInterceptForMatching[];
};
type AppRscInterceptMatch = AppRscInterceptLookupEntry & {
  matchedParams: AppRscRouteParams;
  sourceRouteIsConcrete: boolean;
  sourceMatchedParams: AppRscRouteParams;
  /**
   * The source route and params the request's interception context names,
   * which the request handler authorizes. They differ from the rendered
   * `sourceRouteIndex` only for a sibling intercept opened from a deeper
   * source, which renders the intercepting route itself.
   */
  authorizationSourceRouteIndex: number;
  authorizationSourceParams: AppRscRouteParams;
};
type AppRscInterceptLoadState = {
  page: unknown;
  pageLoading: Promise<unknown> | null;
  notFound: unknown;
  notFoundLoading: Promise<unknown> | null;
  interceptLayoutsLoading: Promise<readonly unknown[]> | null;
};
type AppRscInterceptLookupEntry = {
  interceptionId: string | null;
  interceptionGraphId: string | null;
  sourceRouteIndex: number;
  /**
   * A sibling intercept whose owner route's page sits in the directory of the
   * interception marker, so the owner is the intercepting route itself.
   */
  ownerIsInterceptingRoute: boolean;
  slotKey: string;
  targetPattern: string;
  targetPatternParts: string[];
  sourceMatchPattern: string | null;
  sourceMatchPatternParts: string[] | null;
  sourcePageSegments: readonly string[] | null;
  interceptLayouts: readonly unknown[];
  interceptLayoutSegments?: readonly (readonly string[])[];
  interceptBranchSegments?: readonly string[];
  interceptLoadings?: readonly unknown[];
  interceptLoadingTreePositions?: readonly number[];
  interceptNotFoundBranchSegments?: readonly string[];
  interceptNotFounds?: readonly unknown[];
  interceptNotFoundTreePositions?: readonly number[];
  __loadInterceptLayouts?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptLoadings?: readonly (() => Promise<unknown>)[] | null;
  __loadInterceptNotFounds?: readonly (() => Promise<unknown>)[] | null;
  page: unknown;
  __pageLoader?: (() => Promise<unknown>) | null;
  notFound: unknown;
  __loadNotFound?: (() => Promise<unknown>) | null;
  notFoundTreePosition?: number | null;
  interceptForbiddens?: readonly unknown[];
  interceptForbiddenTreePositions?: readonly number[];
  __loadInterceptForbiddens?: readonly (() => Promise<unknown>)[] | null;
  interceptUnauthorizeds?: readonly unknown[];
  interceptUnauthorizedTreePositions?: readonly number[];
  __loadInterceptUnauthorizeds?: readonly (() => Promise<unknown>)[] | null;
  interceptErrors?: readonly unknown[];
  interceptErrorTreePositions?: readonly number[];
  __loadInterceptErrors?: readonly (() => Promise<unknown>)[] | null;
  __loadState: AppRscInterceptLoadState;
  params: readonly string[];
  slotId: string | null;
  targetRouteGraphId: string | null;
};
export declare function isAppRouteHandlerRoute(route: Pick<AppRscRouteForMatching, "__loadRouteHandler" | "routeHandler">): boolean;
/**
 * @param decodedPathnamePatterns Static page patterns that answer their
 *   segment-decoded pathname (built by `buildAppDecodedPathnamePatterns`).
 */
export declare function createAppRscRouteMatcher<Route extends AppRscRouteForMatching>(routes: Route[], decodedPathnamePatterns?: readonly string[]): {
  hasInterceptionId(interceptionId: string): boolean;
  matchRoute(url: string): {
    route: Route;
    params: AppRscRouteParams;
  } | null;
  matchRequestRoute(url: string): {
    route: Route;
    params: AppRscRouteParams;
  } | null;
  matchRawRequestRoute(url: string): {
    route: Route;
    params: AppRscRouteParams;
  } | null;
  findIntercept(pathname: string, sourcePathname?: string | null, interceptionId?: string | null): AppRscInterceptMatch | null;
};
//#endregion