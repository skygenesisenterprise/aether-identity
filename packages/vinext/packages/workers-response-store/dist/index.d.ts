import { ExpiryBehavior, ResponseStoreBinding, ResponseStoreInvalidateOptions, ResponseStoreLocationHint, ResponseStoreMutationResult, ResponseStorePurgeOptions, ResponseStorePutOptions, ResponseStoreRefreshOptions, RevalidationInput, RevalidationReason, RevalidationService, SerializableValue, WorkersResponseStore, WorkersResponseStoreEnv } from "./binding.js";
import { CacheMetadata } from "./metadata-do.js";
import { WorkerEntrypoint } from "cloudflare:workers";
//#region src/index.d.ts
export type ResponseStoreRevalidationContext<Env> = {
  env: Env;
  ctx: ExecutionContext;
};
export type ResponseStoreRevalidatorEntrypoint<Env = WorkersResponseStoreEnv> = new (ctx: ExecutionContext, env: Env) => WorkerEntrypoint<Env> & RevalidationService;
type WorkersResponseStoreDefinition<Env extends WorkersResponseStoreEnv = WorkersResponseStoreEnv> = WorkersResponseStore & {
  entrypoints: {
    CacheMetadata: typeof CacheMetadata;
    ResponseStoreRevalidator: ResponseStoreRevalidatorEntrypoint<Env>;
    ResponseStoreBinding: typeof ResponseStoreBinding;
  };
};
type WorkersResponseStoreClientDefinition<Env> = WorkersResponseStore & {
  entrypoints: {
    ResponseStoreRevalidator: ResponseStoreRevalidatorEntrypoint<Env>;
    ResponseStoreClient: new (ctx: ExecutionContext, env: Env) => WorkerEntrypoint<Env> & WorkersResponseStore;
  };
};
export type ResponseStoreClientEntrypoint<Env = WorkersResponseStoreClientEnv> = new (ctx: ExecutionContext, env: Env) => WorkerEntrypoint<Env> & WorkersResponseStore;
export type WorkersResponseStoreOptions<Env> = {
  /**
   * Best-effort location for metadata Durable Objects on first creation.
   * Changing this does not move existing objects and should be treated as a
   * cache-cold deployment change.
   */
  locationHint?: ResponseStoreLocationHint;
  /** Split version-scoped metadata across this many Durable Objects. */
  shards?: number;
  regenerate(input: RevalidationInput, context: ResponseStoreRevalidationContext<Env>): Response | Promise<Response>;
};
export declare function createWorkersResponseStore<Env extends WorkersResponseStoreEnv = WorkersResponseStoreEnv>(options: WorkersResponseStoreOptions<Env>): WorkersResponseStoreDefinition<Env>;
export type WorkersResponseStoreClientEnv = {
  RESPONSE_STORE: Service;
  CF_VERSION_METADATA: WorkerVersionMetadata;
};
export declare function createWorkersResponseStoreClient<Env extends WorkersResponseStoreClientEnv = WorkersResponseStoreClientEnv>(options: WorkersResponseStoreOptions<Env>): WorkersResponseStoreClientDefinition<Env>;
//#endregion
export type { ExpiryBehavior, ResponseStoreInvalidateOptions, ResponseStoreLocationHint, ResponseStoreMutationResult, ResponseStorePurgeOptions, ResponseStorePutOptions, ResponseStoreRefreshOptions, RevalidationInput, RevalidationReason, SerializableValue, WorkersResponseStore, WorkersResponseStoreEnv };