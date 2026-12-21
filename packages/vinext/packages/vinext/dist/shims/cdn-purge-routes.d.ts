//#region src/shims/cdn-purge-routes.d.ts
type CdnPurgeRoute = {
  patternParts: readonly string[];
  routeSegments: readonly string[];
};
type CdnPurgeRoutes = {
  metadataRoutes: readonly (Omit<CdnPurgeRoute, "patternParts"> & {
    patternParts: readonly string[] | null;
    servedUrl: string;
  })[];
  routes: readonly (CdnPurgeRoute & {
    forceDynamic?: boolean;
  })[];
};
/** Register the App Router's routes. Apps with a Pages Router never register. */
export declare function registerCdnPurgeRoutes(routes: CdnPurgeRoutes): void;
/**
 * Whether no edge-cacheable response can carry the implicit tags of
 * `revalidatePath(path)`, for any `type`. Paths that need encoding, the
 * `/index` alias, and paths ending in a derived tag suffix (`/docs/page` is
 * also the `/docs` page tag) always purge.
 */
export declare function isPathKnownNotEdgeCached(path: string): boolean;
//#endregion