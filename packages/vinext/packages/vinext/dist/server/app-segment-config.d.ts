import { FetchCacheMode } from "../shims/fetch-cache-state.js";
import "../shims/fetch-cache.js";
//#region src/server/app-segment-config.d.ts
type AppRouteSegmentDynamic = "auto" | "error" | "force-dynamic" | "force-static";
type AppRouteSegmentConfigModule = {
  dynamic?: unknown;
  dynamicParams?: unknown;
  fetchCache?: unknown;
  generateStaticParams?: unknown;
  revalidate?: unknown;
  runtime?: unknown;
  unstable_dynamicStaleTime?: unknown;
};
type EffectiveAppPageSegmentConfig = {
  dynamicConfig?: AppRouteSegmentDynamic;
  dynamicParamsConfig?: boolean;
  dynamicStaleTimeSeconds?: number;
  fetchCache?: FetchCacheMode;
  revalidateSeconds: number | null;
  runtime?: "edge" | "experimental-edge" | "nodejs";
};
type ParallelAppPageSegmentConfigBranch = {
  configLayouts?: readonly (AppRouteSegmentConfigModule | null | undefined)[] | null;
  configLayoutTreePositions?: readonly number[] | null;
  /** Whether the slot renders its `default` module instead of a matched page. */
  isDefault?: boolean;
  layout?: AppRouteSegmentConfigModule | null;
  /** The slot's name, which orders sibling slots in the loader tree. */
  name?: string;
  /** The main-tree position of the folder that owns the slot. */
  ownerTreePosition?: number | null;
  page?: AppRouteSegmentConfigModule | null;
  routeSegments?: readonly string[] | null;
};
/**
 * The route's implicit `children` slot. A route that only a nested slot page
 * materializes renders the owner's `default` (or nothing) as its children.
 */
type AppPageChildrenSlot = {
  ownerTreePath: string;
  state: "active" | "default" | "unmatched";
};
type ResolveAppPageSegmentConfigOptions = {
  layouts?: readonly (AppRouteSegmentConfigModule | null | undefined)[];
  layoutTreePositions?: readonly number[];
  page?: AppRouteSegmentConfigModule | null;
  parallelBranches?: readonly (ParallelAppPageSegmentConfigBranch | null | undefined)[];
  parallelPages?: readonly (AppRouteSegmentConfigModule | null | undefined)[];
  parallelSegments?: readonly (AppRouteSegmentConfigModule | null | undefined)[];
  routeSegments?: readonly string[];
};
/** Resolve the effective `dynamic` mode using the same traversal semantics as rendering. */
export declare function resolveAppPageDynamicConfig(options: Pick<ResolveAppPageSegmentConfigOptions, "layouts" | "page" | "parallelBranches" | "parallelSegments">): AppRouteSegmentDynamic | undefined;
/**
 * Resolve the route segment config that applies to an App page route.
 *
 * Next.js collects config from every segment in the loader tree and reduces it
 * into the effective route config. The generated vinext entry already knows
 * the concrete layout/page modules for a route, so it should only describe
 * those modules and delegate the behavior to this helper.
 */
export declare function resolveAppPageSegmentConfig(options: ResolveAppPageSegmentConfigOptions): EffectiveAppPageSegmentConfig;
export declare function resolveAppPageFetchCacheMode(options: ResolveAppPageSegmentConfigOptions): FetchCacheMode | null;
/**
 * Resolve the `fetchCache` segment config exported by a route handler module.
 *
 * Route handlers have no layout chain, so the module's own export applies
 * directly. Mirrors upstream's app-route module, which copies
 * `userland.fetchCache` into the work store before invoking the handler.
 */
export declare function resolveAppRouteHandlerFetchCacheMode(handler: Pick<AppRouteSegmentConfigModule, "fetchCache">): FetchCacheMode | null;
export declare function isEdgeRuntime(runtime: string | undefined): boolean;
/**
 * Resolve a `runtime` from a chain of segment values, outermost first: the
 * last valid value wins, as a child's value wins over its parent's.
 * `collectAppPageStaticGenerationRuntimes` supplies the value Next.js uses to
 * decide whether a page can be statically generated.
 */
export declare function resolveAppPageStaticGenerationRuntime(values: readonly unknown[]): EffectiveAppPageSegmentConfig["runtime"];
/**
 * The `runtime` Next.js's default build (Turbopack) derives for an App page,
 * for `resolveAppPageStaticGenerationRuntime`. It reads the whole loader tree:
 * at each node the values of every parallel branch (children, matched slots
 * and slots that render `default`) merge, and a conflict fails the build; the
 * node's own layout, page or default module then fills in only an unset value.
 * So an edge slot page next to a Node children page makes the route edge.
 * https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/segment_config.rs#L1323-L1357
 * https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/next_app/app_page_entry.rs#L40-L41
 */
export declare function collectAppPageStaticGenerationRuntimes(options: Parameters<typeof collectAppPageStaticParamsWalkSegments>[0]): unknown[];
/**
 * One segment of an App page's loader tree, as Next.js's build visits it when
 * it classifies the route.
 */
export type AppPageStaticParamsWalkSegment = {
  /** Whether the segment is a dynamic URL segment (`[slug]`, `[...slug]`). */
  dynamic: boolean;
  /** Whether the segment's layout (or page) exports `generateStaticParams`. */
  generateStaticParams: boolean;
  /**
   * The segment name and the file that supplies its module. Next.js visits
   * each distinct pair once, so a slot's layout-less `[slug]` folder that
   * repeats the main tree's does not count twice.
   */
  identity: readonly [name: string, file: unknown];
  /**
   * The segment's position in the loader tree: its index among its parent's
   * children at each level, from the root. The root layout's segment is `[]`.
   */
  treePath: readonly number[];
};
/**
 * Whether `generateStaticParams` is exported at or below the route's last
 * dynamic segment: by that segment's layout, a deeper layout, or the page.
 * Next.js classifies such a route as SSG (static generation with an on-demand
 * fallback). A dynamic-segment route without it is dynamic (ƒ) and is never
 * full-page cached.
 *
 * Port of Next.js's `lastDynamicSegmentHadGenerateStaticParams` walk: segments
 * are visited breadth-first, a dynamic segment without `generateStaticParams`
 * clears the flag, and any segment with it sets the flag.
 * https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/static-paths/app.ts#L926-L935
 * https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/segment-config/app/app-segments.ts#L72-L126
 */
export declare function lastDynamicSegmentHasGenerateStaticParams(segments: readonly AppPageStaticParamsWalkSegment[]): boolean;
/**
 * Collect the loader-tree segments of an App page route from its layout, page
 * and parallel-slot modules, for `lastDynamicSegmentHasGenerateStaticParams`.
 *
 * Children follow the loader tree Next.js's default build (Turbopack) makes:
 * `children` first, then every slot in folder-name order, whether it matched
 * a page or renders `default`. A default slot is a single `__DEFAULT__`
 * segment without the slot's layout.
 * https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/app_structure.rs#L1489-L1511
 * https://github.com/vercel/next.js/blob/v16.2.7/crates/next-core/src/app_structure.rs#L1515-L1548
 */
export declare function collectAppPageStaticParamsWalkSegments(options: Pick<ResolveAppPageSegmentConfigOptions, "layoutTreePositions" | "layouts" | "page" | "parallelBranches" | "routeSegments"> & {
  childrenSlot?: AppPageChildrenSlot | null;
}): AppPageStaticParamsWalkSegment[];
/**
 * Whether an App page route exports `generateStaticParams` at or below its last
 * dynamic segment, read from its layout, page and parallel-slot modules.
 */
export declare function hasAppPageGenerateStaticParamsAtLastDynamicSegment(options: Parameters<typeof collectAppPageStaticParamsWalkSegments>[0]): boolean;
/**
 * Whether Next.js would classify an App page route as static or SSG from its
 * config alone. Only such routes are full-page cache candidates; every other
 * route renders per request with real values and is never ISR-cached.
 *
 * - `runtime = "edge"` disables static generation, whatever else the route
 *   sets.
 * - `dynamic = "force-dynamic"` and `revalidate = 0` are dynamic.
 * - `dynamic = "force-static"` and `dynamic = "error"` are static.
 * - Otherwise a route is static when it has no dynamic segments, or when
 *   `generateStaticParams` sits at or below its last dynamic segment.
 *
 * Next.js also treats a route as SSG when an ancestor's `generateStaticParams`
 * returns every pathname param (`hadAllParamsGenerated`). That depends on the
 * generator's output, which vinext doesn't compute per request, so such a
 * route is treated as dynamic here. Adding `generateStaticParams` to the last
 * dynamic segment (even returning `[]`) opts it in, on both.
 *
 * https://github.com/vercel/next.js/blob/v16.2.6/packages/next/src/build/index.ts#L2333-L2408
 */
export declare function isAppPageStaticEligible(options: {
  dynamicConfig?: string;
  hasGenerateStaticParams: boolean;
  isDynamicRoute: boolean;
  isStaticGenerationEdgeRuntime: boolean;
  revalidateSeconds: number | null;
}): boolean;
//#endregion