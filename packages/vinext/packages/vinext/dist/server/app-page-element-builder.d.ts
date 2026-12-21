import { MetadataFileRoute } from "./metadata-routes.js";
import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { AppPageParams } from "./app-page-boundary.js";
import { AppPagePreparedRouteHead, ApplyAppPageFileBasedMetadata } from "./app-page-head.js";
import { AppPageSemanticSegment } from "./app-page-segment-state.js";
import { AppPageErrorModule, AppPageModule, AppPageRouteWiringRoute } from "./app-page-route-wiring.js";
//#region src/server/app-page-element-builder.d.ts
/**
 * Route shape passed from the generated entry. Extends the wiring route with
 * the page module reference (used to extract the default export for the page
 * element) and the URL pattern (used as the route path in head resolution).
 */
export type AppPageBuildRoute<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = AppPageRouteWiringRoute<TModule, TErrorModule> & {
  page?: TModule | null;
  pattern: string;
  /** Param names captured by the route's URL pattern, in order. */
  params?: readonly string[] | null;
};
export type AppPageInterceptOptions<TModule extends AppPageModule = AppPageModule> = {
  interceptGraphId?: string | null;
  interceptionId?: string | null;
  interceptionContext?: string | null;
  interceptLayouts?: readonly (TModule | null | undefined)[] | null;
  interceptLayoutSegments?: readonly (readonly string[])[] | null;
  interceptBranchSegments?: readonly string[] | null;
  interceptLoadings?: readonly (TModule | null | undefined)[] | null;
  interceptLoadingTreePositions?: readonly number[] | null;
  interceptNotFoundBranchSegments?: readonly string[] | null;
  interceptNotFound?: TModule | null;
  interceptNotFoundTreePosition?: number | null;
  interceptForbiddens?: readonly (TModule | null | undefined)[] | null;
  interceptForbiddenTreePositions?: readonly number[] | null;
  interceptUnauthorizeds?: readonly (TModule | null | undefined)[] | null;
  interceptUnauthorizedTreePositions?: readonly number[] | null;
  interceptErrors?: readonly (AppPageErrorModule | null | undefined)[] | null;
  interceptErrorTreePositions?: readonly number[] | null;
  interceptNotFounds?: readonly (TModule | null | undefined)[] | null;
  interceptNotFoundTreePositions?: readonly number[] | null;
  interceptPage?: TModule | null;
  interceptParams?: AppPageParams | null;
  interceptSlotId?: string | null;
  interceptSlotKey?: string | null;
  interceptSourceMatchedUrl?: string | null;
  interceptSourcePageSegments?: readonly string[] | null;
  interceptTargetPatternParts?: readonly string[] | null;
  interceptTargetRouteGraphId?: string | null;
};
export type AppPagePageRequest<TModule extends AppPageModule = AppPageModule> = {
  /** Interception context from current-route navigation (null for direct visits). */
  opts?: AppPageInterceptOptions<TModule> | null;
  /** URL search params from the incoming request (null when unavailable). */
  searchParams?: URLSearchParams | null;
  /** Whether the incoming request is an RSC (client-side navigation) request. */
  isRscRequest: boolean;
  /** The incoming HTTP request (available but unused by this module). */
  request: Request;
  /** Normalized x-vinext-mounted-slots header value. */
  mountedSlotsHeader: string | null;
  /** Semantic RSC payload mode for this page render. */
  renderMode?: AppRscRenderMode;
  /** Observe page `searchParams` access for cache-safety classification. */
  observePageSearchParamsAccess?: boolean;
  /** The route is `dynamic = "force-static"`, so pages read an empty query. */
  isForceStatic?: boolean;
  /** The render can never be stored (see buildAppPageElements). */
  isUncacheableRender?: boolean;
  /** A loading shell without a loading boundary is the route tree (see buildAppPageElements). */
  routeTreeOnlyPrefetchShell?: boolean;
  /** Layouts the navigating client holds (see buildAppPageElements). */
  mountedLayouts?: ReadonlySet<string> | null;
  /** Observe page metadata `searchParams` access for cache-safety classification. */
  observeMetadataSearchParamsAccess?: boolean;
  /** Whether generated metadata may stream into the response body. */
  serveStreamingMetadata?: boolean;
  /**
   * Wait for streamed metadata in `<head>`, for a document rendered whole
   * before it's written, such as a background regeneration. Next.js does this
   * for every static or ISR render. Its errors still reach the route's
   * boundaries through the outlet.
   */
  placeStreamedMetadataInHead?: boolean;
  /** Whether streamed render errors must be sanitized for client transport. */
  isProduction?: boolean;
  /**
   * Receives the route's head once this render starts resolving it, so a
   * special-error fallback after the render can reuse it rather than calling
   * generateMetadata() again.
   */
  onHeadPrepared?: (head: AppPagePreparedRouteHead) => void;
};
export type BuildPageElementsOptions<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = {
  applyFileBasedMetadata?: ApplyAppPageFileBasedMetadata;
  route: AppPageBuildRoute<TModule, TErrorModule>;
  params: AppPageParams;
  routePath: string;
  displayPathname?: string;
  pageRequest: AppPagePageRequest<TModule>;
  /** Root-level global-error.tsx module. Present when the app defines this file. */
  globalErrorModule?: TErrorModule | null;
  /** Root-level not-found.tsx module. Present when the app defines this file. */
  rootNotFoundModule?: TModule | null;
  /** Root-level forbidden.tsx module. Present when the app defines this file. */
  rootForbiddenModule?: TModule | null;
  /** Root-level unauthorized.tsx module. Present when the app defines this file. */
  rootUnauthorizedModule?: TModule | null;
  /** File-based metadata routes (favicon, manifest, sitemap, etc.). */
  metadataRoutes: readonly MetadataFileRoute[];
  /**
   * Configured next.config `basePath`. Threaded through `resolveAppPageHead`
   * so file-based metadata route URLs emitted in <head> are prefixed.
   */
  basePath?: string;
  /** Configured next.config `trailingSlash`, threaded into canonical URL rendering. */
  trailingSlash?: boolean;
  /** Serialized next.config `htmlLimitedBots` regexp source. */
  htmlLimitedBots?: string;
  scriptNonce?: string;
};
/**
 * Build the App Router element tree for a matched route.
 *
 * This is the central element-construction path for the App Router RSC
 * handler. It resolves page head metadata (including parallel route metadata),
 * creates the page React element, and wires it into the nested layout +
 * boundary tree via {@link buildAppPageElements}.
 *
 * The function is extracted from the generated RSC entry template so it can
 * be unit-tested independently of the code-generation machinery.
 *
 * Next.js equivalent: the component tree construction in
 * {@link https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx|create-component-tree.tsx}
 * and the page head resolution in
 * {@link https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-metadata.tsx|create-metadata.tsx}.
 */
export declare function buildPageElements<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule>(options: BuildPageElementsOptions<TModule, TErrorModule>): Promise<AppElements>;
/**
 * The state key of each segment a sibling intercept's levels retain, from the
 * app root down to the segment its element renders, so its Activity lists key
 * like Next.js's for the intercepting route: the marker segment carries its
 * marker, and a dynamic marker segment keys per value. The intercepting
 * route's own layouts and boundaries render inside its page element, so the
 * levels stop above the first of them.
 */
export declare function resolveSiblingInterceptSegmentKeys(sourcePageSegments: readonly string[] | null | undefined, routeSegments: readonly string[] | null | undefined, opts: AppPageInterceptOptions | null | undefined, routeParams: AppPageParams, interceptParams: AppPageParams): readonly string[] | null;
export declare const APP_PAGE_INTERCEPTION_MARKER_TRAVERSALS: readonly [{
  readonly prefix: "(...)";
  readonly levels: number;
}, {
  readonly prefix: "(..)(..)";
  readonly levels: 2;
}, {
  readonly prefix: "(..)";
  readonly levels: 1;
}, {
  readonly prefix: "(.)";
  readonly levels: 0;
}];
/**
 * Resolve the slot's semantic branch: the segments that give the intercepted
 * slot its identity, with the interception marker split off and each segment
 * already bound to the param map that owns it (the route's params up to the
 * marker, the slot's params from the marker on).
 */
export declare function resolveInterceptedSlotIdentitySegments(sourcePageSegments: readonly string[] | null | undefined, slotKey: string): readonly AppPageSemanticSegment[] | null;
export declare function resolveInterceptedSlotSegments(sourcePageSegments: readonly string[] | null | undefined, slotKey: string): readonly string[] | null;
//#endregion
export type { AppPageErrorModule, AppPageRouteWiringRoute };