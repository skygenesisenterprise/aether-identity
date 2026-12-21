import { MetadataFileRoute } from "./metadata-routes.js";
import { AppPageParams } from "./app-page-boundary.js";
import { Metadata, ResolvedViewport, Viewport } from "../shims/metadata.js";
import { ActiveParallelRouteHeadInput, AppPageHeadModule, ApplyAppPageFileBasedMetadata, OrderedAppPageMetadataSource } from "./app-page-head.js";
//#region src/server/app-page-http-access-fallback-metadata.d.ts
type HttpAccessFallbackMetadataPlanOptions<TModule extends AppPageHeadModule = AppPageHeadModule> = {
  boundaryModule?: TModule | null;
  boundaryParams: AppPageParams;
  boundaryRouteSegments?: readonly string[] | null;
  /** Whether active branches may replace the fallback with their local not-found convention. */
  branchNotFoundConventions?: boolean;
  errorConvention: "forbidden" | "not-found" | "unauthorized";
  layoutModules: readonly (TModule | null | undefined)[];
  layoutTreePositions?: readonly number[] | null;
  parallelBranches?: readonly ActiveParallelRouteHeadInput<TModule>[] | null;
  params: AppPageParams;
  primaryParallelBranch?: ActiveParallelRouteHeadInput<TModule> | null;
  routeSegments?: readonly string[] | null;
};
type ResolveHttpAccessFallbackMetadataOptions<TModule extends AppPageHeadModule = AppPageHeadModule> = HttpAccessFallbackMetadataPlanOptions<TModule> & {
  applyFileBasedMetadata?: ApplyAppPageFileBasedMetadata;
  basePath?: string;
  fallbackOnFileMetadataError?: boolean;
  metadataRoutes: readonly MetadataFileRoute[];
  routePath: string;
};
export declare function createHttpAccessFallbackMetadataPlan<TModule extends AppPageHeadModule>(options: HttpAccessFallbackMetadataPlanOptions<TModule>): OrderedAppPageMetadataSource<TModule>[];
export declare function resolveHttpAccessFallbackMetadata<TModule extends AppPageHeadModule>(options: ResolveHttpAccessFallbackMetadataOptions<TModule>): Promise<Metadata | null>;
type RouteNotFoundHeadPlanRoute<TModule extends AppPageHeadModule> = {
  layouts?: readonly (TModule | null | undefined)[];
  layoutTreePositions?: readonly number[] | null;
  notFound?: TModule | null;
  notFounds?: readonly (TModule | null | undefined)[] | null;
  notFoundTreePosition?: number | null;
  routeSegments?: readonly string[] | null;
  segmentNotFoundTreePositions?: readonly number[] | null;
};
/**
 * The not-found head a route's own head falls back to. Like Next.js's
 * metadata tree, every HTTP access signal from generateMetadata() or
 * generateViewport() resolves through the not-found convention, whichever
 * signal the route's render threw.
 */
export declare function createRouteNotFoundHeadPlanOptions<TModule extends AppPageHeadModule>(options: {
  parallelBranches: readonly ActiveParallelRouteHeadInput<TModule>[];
  params: AppPageParams;
  primaryParallelBranch: ActiveParallelRouteHeadInput<TModule> | null;
  rootNotFoundModule?: TModule | null;
  route: RouteNotFoundHeadPlanRoute<TModule>;
}): HttpAccessFallbackMetadataPlanOptions<TModule>;
/**
 * Settle each branch of a route's head on its own, as Next.js's MetadataTree
 * and ViewportTree do: an HTTP access signal from generateMetadata() keeps the
 * resolved viewport and resolves the metadata through the not-found
 * convention, and the same holds the other way round. Any other error leaves
 * that branch empty; the route's render reports it where it renders.
 *
 * A `dynamic = "error"` access error leaves its branch empty too, but
 * `accessError` keeps it, whether the route's head or the not-found head it
 * recovers through threw it: Next.js fails such a render even where its
 * metadata trees drop the error, so a fallback without the route's outlet
 * rethrows it.
 */
export declare function recoverAppPageRouteHead<TModule extends AppPageHeadModule>(head: {
  metadata: Promise<Metadata | null>;
  viewport: Promise<ResolvedViewport>;
}, options: Omit<ResolveHttpAccessFallbackMetadataOptions<TModule>, keyof HttpAccessFallbackMetadataPlanOptions<TModule>> & {
  resolvePlanOptions: () => HttpAccessFallbackMetadataPlanOptions<TModule>;
}): {
  accessError: Promise<Error | null>;
  metadata: Promise<Metadata | null>;
  /** `null` when the branch failed: like Next.js's, the head then has no viewport tags. */
  viewport: Promise<Viewport | null>;
};
export declare function resolveHttpAccessFallbackViewport<TModule extends AppPageHeadModule>(options: HttpAccessFallbackMetadataPlanOptions<TModule>): Promise<ResolvedViewport>;
//#endregion