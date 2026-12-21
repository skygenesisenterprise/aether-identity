import { VinextResponseStoreEnv } from "./response-store-adapter.worker.js";
import "vinext/internal/server/cloudflare-workers-tracing";
import { ResponseStoreRevalidatorEntrypoint, WorkersResponseStoreEnv } from "@cloudflare/workers-response-store";
import { CacheMetadata as CacheMetadata$1, ResponseStoreBinding as ResponseStoreBinding$1 } from "@cloudflare/workers-response-store/service";
//#region src/cache/response-store-adapter.self-contained.worker.d.ts
export declare const CacheMetadata: typeof CacheMetadata$1;
export declare const ResponseStoreBinding: typeof ResponseStoreBinding$1;
export declare const ResponseStoreRevalidator: ResponseStoreRevalidatorEntrypoint<WorkersResponseStoreEnv>;
declare const _default: {
  fetch(request: Request, env: VinextResponseStoreEnv, ctx: {
    exports?: Record<string, unknown>;
    passThroughOnException(): void;
    props?: unknown;
    waitUntil(promise: Promise<unknown>): void;
  }): Promise<Response>;
};
//#endregion
export { _default as default };