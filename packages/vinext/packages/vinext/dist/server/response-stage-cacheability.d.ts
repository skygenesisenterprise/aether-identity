import { CacheabilityRepresentation } from "./cacheability-manifest.js";
import { VinextResponseStageDispatchOptions } from "./multi-stage.js";
import { ExecutionContextLike } from "../shims/request-context.js";
import { WorkerCacheabilityProbeMode } from "./cacheability-request.js";
//#region src/server/response-stage-cacheability.d.ts
export type ResponseStageCacheabilityOptions = {
  buildId: string | null | undefined;
  cache: VinextResponseStageDispatchOptions["cache"];
  context: ExecutionContextLike;
  forceDynamic?: boolean;
  probeMode?: WorkerCacheabilityProbeMode | null;
  policyHeaders?: ReadonlyArray<readonly [string, string]> | null;
  /** The renderer receives policy before user Pages code and applies it itself. */
  policyHeadersAppliedBeforeRender?: boolean;
  rawManifest: string | null | undefined;
  /** The trusted route target after request-stage rewrites. */
  resolvedRoutePathname?: string;
  /** Trusted representation retained when request-stage normalization changes the URL shape. */
  representation?: CacheabilityRepresentation;
  /**
   * The request stage recomposes `X-Vinext-Params` and
   * `X-Vinext-Rendered-Path-And-Search` per request (App page RSC), so a
   * shared response drops them before admission and storage.
   */
  recomposesRequestScopedHeaders?: boolean;
  /**
   * Keeps `X-Vinext-Params` when the request scoped headers are dropped. An
   * intercepted response's params include its target's, which the request
   * stage doesn't match. Its identity holds the interception context, so the
   * stored params are its own.
   */
  keepsParamsHeader?: boolean;
  /** Generated adapter registration, deferred until the response stage executes. */
  registerCacheAdapters(): void;
  request: Request;
};
/**
 * Run a response-stage render behind completed-response cache admission.
 *
 * Adapter registration and cacheability state live here so a shared transport
 * hit can avoid loading the response stage and its application graph entirely.
 */
export declare function withResponseStageCacheability(options: ResponseStageCacheabilityOptions, render: (context: ExecutionContextLike) => Promise<Response>): Promise<Response>;
//#endregion