import { MiddlewareResponseMergeOptions } from "./middleware-response-headers.js";
import { CacheControlMetadata, CachedRouteValue } from "../shims/cache-handler.js";
//#region src/server/app-route-handler-response.d.ts
export type RouteHandlerMiddlewareContext = {
  headers: Headers | null;
  status: number | null;
};
type BuildRouteHandlerCachedResponseOptions = {
  cacheControl?: CacheControlMetadata;
  cacheState: "HIT" | "STALE";
  expireSeconds?: number;
  isHead: boolean;
  revalidateSeconds: number;
};
type FinalizeRouteHandlerResponseOptions = {
  pendingCookies: string[];
  draftCookie?: string | null;
  isHead: boolean;
};
export declare function stripRouteHandlerFramingHeaders(response: Response): Response;
export declare function applyRouteHandlerMiddlewareContext(response: Response, middlewareContext: RouteHandlerMiddlewareContext, options?: MiddlewareResponseMergeOptions & {
  appendResponseLink?: boolean;
}): Response;
export declare function assertSupportedAppRouteHandlerResponse(response: Response): void;
/** Drop a route-miss marker the handler set, so only routing can mark a miss. */
export declare function stripAppRouteHandlerRouteMissMarker(response: Response): Response;
export declare function buildRouteHandlerCachedResponse(cachedValue: CachedRouteValue, options: BuildRouteHandlerCachedResponseOptions): Response;
export declare function applyRouteHandlerRevalidateHeader(response: Response, revalidateSeconds: number, expireSeconds?: number, tags?: readonly string[]): void;
export declare function markRouteHandlerCacheMiss(response: Response): void;
export declare function buildAppRouteCacheValue(response: Response, browserCacheControl?: string): Promise<CachedRouteValue>;
export declare function finalizeRouteHandlerResponse(response: Response, options: FinalizeRouteHandlerResponseOptions): Response;
//#endregion