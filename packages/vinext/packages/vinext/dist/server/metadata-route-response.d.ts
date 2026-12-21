import { MetadataFileRoute } from "./metadata-routes.js";
import { CachedRouteValue } from "../shims/cache-handler.js";
import { ISRCacheEntry, IsrWritePolicy } from "./isr-cache.js";
//#region src/server/metadata-route-response.d.ts
type AppPageParams = Record<string, string | string[]>;
type MetadataRouteMakeThenableParams = (params: AppPageParams) => unknown;
type MetadataRouteCacheGetter = (key: string) => Promise<ISRCacheEntry | null>;
type MetadataRouteCacheSetter = (key: string, data: CachedRouteValue, policy: IsrWritePolicy) => Promise<void>;
type MetadataRouteBackgroundRegenerator = (key: string, renderFn: () => Promise<void>, errorContext?: {
  routerKind: "App Router";
  routePath: string;
  routeType: "route";
}) => void;
export type MetadataRuntimeRoute = MetadataFileRoute & {
  fileDataBase64?: string;
};
type MetadataRouteRequestOptions = {
  metadataRoutes: readonly MetadataRuntimeRoute[];
  cleanPathname: string;
  isrGet?: MetadataRouteCacheGetter;
  isrRouteKey?: (pathname: string) => string;
  isrSet?: MetadataRouteCacheSetter;
  makeThenableParams: MetadataRouteMakeThenableParams;
  /**
   * The pathname params are read from. A direct request passes its raw path
   * here and its decoded path as `cleanPathname`; a rewrite passes its
   * destination, still percent-encoded, as both.
   */
  routePathname?: string;
  scheduleBackgroundRegeneration?: MetadataRouteBackgroundRegenerator;
};
export type PrerenderableMetadataRoute = {
  path: string;
  routePattern: string;
  routeSegments: string[];
};
/**
 * Enumerate metadata URLs whose default export is an explicit public
 * `"use cache"` function. These are safe to invoke during prerendering and the
 * resulting response can be seeded as an App Route artifact.
 */
export declare function getPrerenderableMetadataRoutePaths(metadataRoutes: readonly MetadataRuntimeRoute[]): Promise<PrerenderableMetadataRoute[]>;
export declare function isMetadataRouteRequestPath(metadataRoutes: readonly MetadataRuntimeRoute[], cleanPathname: string): boolean;
export declare function handleMetadataRouteRequest(requestOptions: MetadataRouteRequestOptions): Promise<Response | null>;
//#endregion