import { WorkersResponseStore, WorkersResponseStoreClientEnv, WorkersResponseStoreEnv, WorkersResponseStoreOptions } from "@cloudflare/workers-response-store";
//#region src/cache/response-store-adapter.worker.d.ts
type WorkerExecutionContext = {
  exports?: Record<string, unknown>;
  passThroughOnException(): void;
  props?: unknown;
  waitUntil(promise: Promise<unknown>): void;
};
export type VinextResponseStoreEnv = WorkersResponseStoreClientEnv | WorkersResponseStoreEnv;
export declare function createVinextResponseStoreOptions<Env extends VinextResponseStoreEnv>(configuration?: Record<string, unknown>): WorkersResponseStoreOptions<Env>;
export declare function createVinextResponseStoreHandler(store: WorkersResponseStore): {
  fetch(request: Request, env: VinextResponseStoreEnv, ctx: WorkerExecutionContext): Promise<Response>;
};
//#endregion