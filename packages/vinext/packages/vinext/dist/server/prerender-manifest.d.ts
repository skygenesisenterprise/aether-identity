//#region src/server/prerender-manifest.d.ts
export type PrerenderManifestRoute = {
  route: string;
  status?: string;
  reason?: string;
  revalidate?: number | false;
  expire?: number;
  /**
   * Client-router reuse bound resolved by the prerender's `cacheLife`. Absent on
   * manifests written by older builds, which seed entries without a
   * client-freshness claim and leave the client on its configured staleTimes.
   */
  stale?: number;
  path?: string;
  router?: string;
  fallback?: boolean;
  headers?: Record<string, string | string[]>;
  responseStatus?: number;
  /** Pages source returned notFound, rather than rendering a custom 404 document. */
  notFound?: true;
  /** Original Pages redirect props, including client navigation semantics. */
  redirectProps?: object;
  /** Pages locale rendered for this public pathname. */
  locale?: string;
  routeSegments?: string[];
  tags?: string[];
};
export type PrerenderManifest = {
  buildId?: string;
  trailingSlash?: boolean;
  routes?: PrerenderManifestRoute[];
  pregeneratedConcretePaths?: Array<[string, string[]]>;
};
export type PrerenderedPathSelectionOptions = {
  includeErrorDocuments?: boolean;
};
export declare function readPrerenderManifest(manifestPath: string): PrerenderManifest | null;
export declare function getRenderedAppRoutes(routes: PrerenderManifestRoute[]): PrerenderManifestRoute[];
export declare function getRenderedMetadataRoutes(routes: PrerenderManifestRoute[]): PrerenderManifestRoute[];
/**
 * Returns true when `pathname` contains bracket-delimited route params,
 * indicating it is a fallback-shell placeholder (e.g. `/en/blog/[slug]`)
 * rather than a concrete rendered URL.
 */
export declare function isFallbackShellArtifactPath(pathname: string, route?: PrerenderManifestRoute): boolean;
/**
 * Build the pregenerated concrete-path payload table from a prerender manifest.
 *
 * Filters out fallback-shell placeholder paths and groups remaining concrete
 * paths by route pattern. Returns an empty array when the manifest has no
 * rendered App routes or all routes are fallback-shell artifacts.
 */
export declare function buildPregeneratedConcretePathTable(manifest: PrerenderManifest): Array<[string, string[]]>;
/**
 * Select concrete URL paths that were rendered by the prerender engine.
 *
 * This intentionally includes both App Router and Pages Router entries because
 * deploy-time cache warmup should exercise the same URLs the prerender phase
 * proved are statically renderable. PPR fallback-shell placeholder artifacts
 * are always excluded, and known error documents by default, so warmup does not
 * request synthetic bracket paths or treat a healthy 404 response as a failed
 * warmup.
 */
export declare function getPrerenderedConcretePaths(manifest: PrerenderManifest, options?: PrerenderedPathSelectionOptions): string[];
//#endregion