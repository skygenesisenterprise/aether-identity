import { VinextResponseStoreEnv } from "./response-store-adapter.worker.js";
import "vinext/internal/server/cloudflare-workers-tracing";
import { ResponseStoreClientEntrypoint, ResponseStoreRevalidatorEntrypoint, WorkersResponseStoreClientEnv } from "@cloudflare/workers-response-store";
//#region src/cache/response-store-adapter.service-binding.worker.d.ts
export declare const ResponseStoreClient: ResponseStoreClientEntrypoint;
export declare const ResponseStoreRevalidator: ResponseStoreRevalidatorEntrypoint<WorkersResponseStoreClientEnv>;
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