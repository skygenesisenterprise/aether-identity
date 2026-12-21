import { NextHeader } from "../config/next-config.js";
import { RequestContext } from "../config/request-context.js";
import { BasePathMatchState } from "../config/config-matchers.js";
import { HeaderRecord } from "./request-pipeline.js";
//#region src/server/config-headers.d.ts
export type RouteHandlerRuntime = "node" | "edge";
export type ResponseStageCachePolicyOptions = {
  basePathState?: BasePathMatchState;
  configHeaders: NextHeader[];
  pathname: string;
  requestContext: RequestContext;
};
/**
 * Resolve positive config cache policy that must accompany an inner artifact.
 * The request stage evaluates every condition. Shared stage transports must key
 * the complete serialized props, so the matched policy partitions the artifact
 * without exposing request-only header, cookie, or host values to the renderer.
 */
export declare function resolveResponseStageCachePolicy({ basePathState, configHeaders, pathname, requestContext }: ResponseStageCachePolicyOptions): Array<[string, string]> | null;
type ApplyConfigHeadersOptions = {
  configHeaders: NextHeader[];
  pathname: string;
  requestContext: RequestContext;
  /**
   * basePath gating state. When omitted, every rule is treated as a default
   * (basePath: true) rule for backward compatibility — callers that need to
   * support `basePath: false` headers must pass this in.
   */
  basePathState?: BasePathMatchState;
  /** Existing framework-generated headers that matching config rules may replace. */
  overwriteExisting?: ReadonlySet<string> | ((name: string) => boolean);
  /** Renderer and Edge-handler Link values are emitted after config headers in Next.js. */
  appendToPostConfigLink?: boolean;
  /** Middleware response headers run after config and therefore suppress config values. */
  middlewareHeaders?: Headers | null;
  /** Whether this composition participates in response-cache admission. */
  recordCacheability?: boolean;
  /**
   * Set when a Route Handler produced the response. Next.js copies a Node
   * handler's headers only where config left none, and appends an edge
   * handler's after config. Cache policy headers keep their own rules.
   */
  routeHandlerRuntime?: RouteHandlerRuntime;
};
/** Apply matched next.config.js headers to a Web Headers object. */
export declare function applyConfigHeadersToResponse(responseHeaders: Headers, options: ApplyConfigHeadersOptions): void;
/** Apply matched next.config.js headers to an early response header record. */
export declare function applyConfigHeadersToHeaderRecord(headers: HeaderRecord, options: ApplyConfigHeadersOptions): void;
//#endregion