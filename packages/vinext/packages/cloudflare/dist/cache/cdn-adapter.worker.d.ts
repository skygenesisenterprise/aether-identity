import { WorkerEntrypoint } from "cloudflare:workers";
import "vinext/internal/server/cloudflare-workers-tracing";
import { VinextAssetFetcher } from "vinext/server/multi-stage";
//#region src/cache/cdn-adapter.worker.d.ts
type CloudflareStageContext = {
  assets?: VinextAssetFetcher;
  cache?: unknown;
  exports?: Record<string, unknown>;
  props?: unknown;
  hostRuntime?: "worker";
  passThroughOnException?(): void;
  waitUntil?(promise: Promise<unknown>): void;
};
type CachePurgeOptions = {
  tags: string[];
};
/** Cache-bearing entrypoint. Workers Cache HITs bypass this class entirely. */
export declare class VinextCachedResponse extends WorkerEntrypoint<unknown, unknown> {
  fetch(request: Request): Promise<Response>;
  purge(options: CachePurgeOptions): Promise<unknown>;
  invalidate(options: CachePurgeOptions): Promise<unknown>;
}
/** Uncached response entrypoint retained for deployment readiness probes. */
export declare class VinextUncachedResponse extends WorkerEntrypoint<unknown, unknown> {
  fetch(request: Request): Promise<Response>;
}
/** Uncached gateway: request routing and middleware always execute here. */
declare const _default: {
  fetch(request: Request, env: unknown, context: CloudflareStageContext | undefined): Promise<Response>;
};
//#endregion
export { _default as default };