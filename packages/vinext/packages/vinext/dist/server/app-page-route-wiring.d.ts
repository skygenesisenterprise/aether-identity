import { AppRouteSemanticIds } from "../routing/app-route-graph.js";
import { AppElements, AppElementsInterception, AppElementsSlotBinding } from "./app-elements-wire.js";
import "./app-elements.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { AppPageParams } from "./app-page-boundary.js";
import { Metadata, Viewport } from "../shims/metadata.js";
import { AppPageRenderDependency } from "./app-render-dependency.js";
import { AppPageSemanticSegment, resolveAppPageChildSegments } from "./app-page-segment-state.js";
import { AppPageRenderIdentity } from "./app-page-render-identity.js";
import { ComponentType, ReactNode } from "react";
//#region src/server/app-page-route-wiring.d.ts
type AppPageComponentProps = {
  children?: ReactNode;
  error?: unknown;
  params?: unknown;
  reset?: () => void;
} & Record<string, unknown>;
type AppPageComponent = ComponentType<AppPageComponentProps>;
type AppPageErrorComponent = ComponentType<{
  error: unknown;
  reset: () => void;
}>;
export type AppPageModule = Record<string, unknown> & {
  default?: AppPageComponent | null | undefined;
};
export type AppPageErrorModule = Record<string, unknown> & {
  default?: AppPageErrorComponent | null | undefined;
};
export type AppPageRouteWiringSlot<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = {
  /** Graph-owned semantic slot identity. */
  id?: string | null;
  /** Slot prop name passed to the owning layout (e.g. "modal" from @modal). */
  name: string;
  default?: TModule | null;
  configLayouts?: readonly (TModule | null | undefined)[] | null;
  configLayoutTreePositions?: readonly number[] | null;
  error?: TErrorModule | null;
  errors?: readonly (TErrorModule | null | undefined)[] | null;
  errorTreePositions?: readonly number[] | null;
  layout?: TModule | null;
  layoutIndex: number;
  loading?: TModule | null;
  loadings?: readonly (TModule | null | undefined)[] | null;
  loadingTreePositions?: readonly number[] | null;
  ownerTreePosition?: number | null;
  notFound?: TModule | null;
  notFoundTreePosition?: number | null;
  notFounds?: readonly (TModule | null | undefined)[] | null;
  notFoundTreePositions?: readonly number[] | null;
  page?: TModule | null;
  routeSegments?: readonly string[] | null;
  /**
   * Full URL pattern parts for the slot's mirrored sub-page. Set when the
   * slot's params may differ from the route's (e.g. inherited slot whose
   * dynamic markers have different names than the route's). The runtime
   * matches the request URL against these parts to extract slot params.
   */
  slotPatternParts?: readonly string[] | null;
  /** Param names captured by `slotPatternParts`, in order. */
  slotParamNames?: readonly string[] | null;
};
export type AppPageRouteWiringRoute<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = {
  ids?: AppRouteSemanticIds | null;
  error?: TErrorModule | null;
  errorPaths?: readonly TErrorModule[] | null;
  errors?: readonly (TErrorModule | null | undefined)[] | null;
  errorTreePositions?: readonly number[] | null;
  layoutTreePositions?: readonly number[] | null;
  layouts: readonly (TModule | null | undefined)[];
  loading?: TModule | null;
  loadings?: readonly (TModule | null | undefined)[] | null;
  loadingTreePositions?: readonly number[] | null;
  notFound?: TModule | null;
  notFounds?: readonly (TModule | null | undefined)[] | null;
  notFoundTreePosition?: number | null;
  forbidden?: TModule | null;
  forbiddenTreePosition?: number | null;
  forbiddens?: readonly (TModule | null | undefined)[] | null;
  unauthorized?: TModule | null;
  unauthorizedTreePosition?: number | null;
  unauthorizeds?: readonly (TModule | null | undefined)[] | null;
  /**
   * Every segment's not-found, forbidden and unauthorized file, with or
   * without a layout, aligned with the matching tree positions. Without them,
   * only the files beside a layout wrap the tree.
   */
  segmentNotFounds?: readonly (TModule | null | undefined)[] | null;
  segmentNotFoundTreePositions?: readonly number[] | null;
  segmentForbiddens?: readonly (TModule | null | undefined)[] | null;
  segmentForbiddenTreePositions?: readonly number[] | null;
  segmentUnauthorizeds?: readonly (TModule | null | undefined)[] | null;
  segmentUnauthorizedTreePositions?: readonly number[] | null;
  routeSegments?: readonly string[];
  childrenRouteSegments?: readonly string[] | null;
  /**
   * Keyed by stable slot id (name + owner path), not necessarily the slot prop name.
   */
  slots?: Readonly<Record<string, AppPageRouteWiringSlot<TModule, TErrorModule>>> | null;
  childrenSlot?: {
    /** Graph-owned semantic identity; the wire address is derived from ownerTreePath. */
    id: string;
    ownerTreePath: string;
    state: AppElementsSlotBinding["state"];
    /** A slot sub-route whose children its route segments don't describe. */
    synthetic?: boolean;
  } | null;
  /**
   * Static sibling segment names at each dynamic URL level for this route. Used
   * by the client router to determine if a cached prefetch of the dynamic
   * route can be reused when navigating to a static sibling URL.
   *
   * Mirrors Next.js's `staticSiblings` tuple element on the loader-tree
   * dynamic segments — see `.nextjs-ref/packages/next/src/shared/lib/app-router-types.ts`
   * (DynamicSegmentTuple) and the loader emit in
   * `packages/next/src/build/webpack/loaders/next-app-loader/index.ts`.
   *
   * Issue: https://github.com/cloudflare/vinext/issues/1525
   */
  staticSiblings?: readonly string[] | null;
  templateTreePositions?: readonly number[] | null;
  templates?: readonly (TModule | null | undefined)[] | null;
};
export type AppPageSlotOverride<TModule extends AppPageModule = AppPageModule> = {
  branchSegments?: readonly string[] | null;
  /** Route-matcher-resolved semantic branch, aligned with the flattened branch. */
  identitySegments?: readonly AppPageSemanticSegment[] | null;
  layoutSegments?: readonly (readonly string[])[] | null;
  layoutModules?: readonly (TModule | null | undefined)[] | null;
  loadingModules?: readonly (TModule | null | undefined)[] | null;
  loadingTreePositions?: readonly number[] | null;
  /**
   * Rendered beside the override's page, inside the slot's boundaries, as
   * Next.js renders a page's MetadataOutlet in the page's own segment.
   */
  metadataOutlet?: ReactNode;
  /** The intercepting route's not-found.tsx files and their branch tree positions. */
  notFoundModules?: readonly (TModule | null | undefined)[] | null;
  notFoundTreePositions?: readonly number[] | null;
  /** The intercepting route's forbidden.tsx files and their branch tree positions. */
  forbiddenModules?: readonly (TModule | null | undefined)[] | null;
  forbiddenTreePositions?: readonly number[] | null;
  /** The intercepting route's unauthorized.tsx files and their branch tree positions. */
  unauthorizedModules?: readonly (TModule | null | undefined)[] | null;
  unauthorizedTreePositions?: readonly number[] | null;
  /** The intercepting route's error.tsx files and their branch tree positions. */
  errorModules?: readonly (AppPageErrorModule | null | undefined)[] | null;
  errorTreePositions?: readonly number[] | null;
  /**
   * The page module to render for this slot. Optional — when omitted, the
   * slot's existing `page` is used (e.g. when the override only changes the
   * slot's `params` for an inherited mirror with distinct param names).
   */
  pageModule?: TModule | null;
  params?: AppPageParams;
  props?: Readonly<Record<string, unknown>>;
  routeSegments?: readonly string[] | null;
};
export type AppPageLayoutEntry<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = {
  errorModule?: TErrorModule | null | undefined;
  forbiddenModule?: TModule | null | undefined;
  id: string;
  layoutModule?: TModule | null | undefined;
  notFoundModule?: TModule | null | undefined;
  unauthorizedModule?: TModule | null | undefined;
  treePath: string;
  treePosition: number;
};
type BuildAppPageRouteElementOptions<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = {
  element: ReactNode;
  /**
   * Builds the page element around the head's error outlet, in place of
   * `element`, for a page whose own boundaries must catch its
   * generateMetadata() errors, such as a sibling intercepting route's.
   */
  renderElementWithMetadataOutlet?: ((metadataOutlet: ReactNode) => ReactNode) | null;
  globalErrorModule?: TErrorModule | null;
  makeThenableParams: MakeThenableParams;
  matchedParams: AppPageParams;
  metadataPlacement?: "body" | "head";
  /**
   * Starts resolving the page's head. The head, its streamed body tags and its
   * error outlet each call this while Flight renders them, so callers memoise
   * it per render with React's `cache()`. Without it the head has no metadata.
   */
  resolveHead?: (() => AppPageRouteHead) | null;
  resolvedMetadataPathname?: string;
  scriptNonce?: string;
  streamingMetadataOutletSuspended?: boolean;
  trailingSlash?: boolean;
  rootForbiddenModule?: TModule | null;
  rootNotFoundModule?: TModule | null;
  rootUnauthorizedModule?: TModule | null;
  route: AppPageRouteWiringRoute<TModule, TErrorModule>;
  createPageElement?: (component: AppPageComponent, props: Readonly<Record<string, unknown>>,
  /** For a parallel slot's page or default: the layout that renders the slot. */
  slotLayoutIndex?: number,
  /** The id of the slot's own not-found boundary that catches its notFound(). */
  slotNotFoundBoundary?: string) => ReactNode;
  pageRenderDependency?: AppPageRenderDependency | null;
  searchParams?: unknown;
  slotOverrides?: Readonly<Record<string, AppPageSlotOverride<TModule>>> | null;
};
/**
 * A page's head as Flight renders it. `metadata` and `viewport` hold the tags
 * to render, including the HTTP access fallback's when resolution failed, so
 * they never reject. `outlet` rejects with the resolution error so the route's
 * boundaries can handle it.
 */
export type AppPageRouteHead = {
  metadata: Promise<Metadata | null>;
  outlet: Promise<null>;
  /** `null` when resolution failed: like Next.js, the head then has no viewport tags. */
  viewport: Promise<Viewport | null>;
};
type MakeThenableParams = (params: AppPageParams) => unknown;
type BuildAppPageElementsOptions<TModule extends AppPageModule = AppPageModule, TErrorModule extends AppPageErrorModule = AppPageErrorModule> = BuildAppPageRouteElementOptions<TModule, TErrorModule> & {
  interception?: AppElementsInterception | null;
  interceptionId?: string | null;
  interceptionContext?: string | null;
  isRscRequest?: boolean;
  /**
   * The render can never be stored and, in production, is never sent with
   * static cache headers (see app-page-dispatch.ts).
   */
  isUncacheableRender?: boolean;
  /**
   * Hashed segment identities of the layouts the navigating client holds (see
   * app-mounted-layouts.ts). A render that can never be stored leaves out the
   * outermost layouts it names, as Next.js renders only below where a
   * navigation diverges from the client's router state.
   */
  mountedLayouts?: ReadonlySet<string> | null;
  mountedSlotIds?: ReadonlySet<string> | null;
  renderIdentity?: AppPageRenderIdentity;
  /**
   * The render has no PPR (see app-page-dispatch.ts), so a loading-shell
   * prefetch without a loading boundary sends only the route tree. Without it,
   * the layouts render, as Next.js renders them with isRoutePPREnabled.
   */
  routeTreeOnlyPrefetchShell?: boolean;
  renderMode?: AppRscRenderMode;
  routePath: string;
  semanticPageIdentity?: Readonly<{
    boundSegmentKey: string;
    interceptionGraphId: string;
    sourceBoundSegmentKey: string;
    sourceRouteGraphId: string;
  }> | null;
  semanticInterceptionTargetRouteId?: string | null;
  /**
   * A sibling intercept's segment state keys, app root first, down to the
   * segment its page element renders. Its BFCache segment levels follow these
   * rather than the source route's segments.
   */
  siblingInterceptSegmentKeys?: readonly string[] | null;
  sourcePageSegments?: readonly string[] | null;
};
export type AppPageTemplateEntry<TModule extends AppPageModule = AppPageModule> = {
  id: string;
  templateModule?: TModule | null | undefined;
  treePath: string;
  treePosition: number;
};
export declare function createAppPageTreePath(routeSegments: readonly string[] | null | undefined, treePosition: number): string;
/**
 * Renders the layout at `layoutIndex` with a placeholder for its children, so
 * whatever it or a component it renders throws comes out.
 */
export declare function probeAppPageLayout<TModule extends AppPageModule>(options: {
  layoutIndex: number;
  makeThenableParams: MakeThenableParams;
  matchedParams: AppPageParams;
  route: Pick<AppPageRouteWiringRoute<TModule>, "layoutTreePositions" | "layouts" | "routeSegments">;
}): unknown;
export declare function createAppPageLayoutEntries<TModule extends AppPageModule, TErrorModule extends AppPageErrorModule>(route: Pick<AppPageRouteWiringRoute<TModule, TErrorModule>, "errors" | "errorTreePositions" | "layoutTreePositions" | "layouts" | "notFounds" | "routeSegments"> & {
  forbiddens?: readonly (TModule | null | undefined)[] | null;
  unauthorizeds?: readonly (TModule | null | undefined)[] | null;
}): AppPageLayoutEntry<TModule, TErrorModule>[];
export declare function createAppPageSourcePage(routeSegments: readonly string[] | null | undefined): string;
export declare function resolveAppPageLoadingModuleAtOrAbove<TModule extends AppPageModule>(route: Pick<AppPageRouteWiringRoute<TModule>, "loading" | "loadings" | "loadingTreePositions">, treePosition: number): TModule | null;
export declare function createAppPageRouteBodyMetadata(metadata: Metadata | null, pathname: string, metadataPlacement: "body" | "head", trailingSlash?: boolean, scriptNonce?: string): ReactNode;
export declare function buildAppPageElements<TModule extends AppPageModule, TErrorModule extends AppPageErrorModule>(options: BuildAppPageElementsOptions<TModule, TErrorModule>): AppElements;
//#endregion
export { resolveAppPageChildSegments };