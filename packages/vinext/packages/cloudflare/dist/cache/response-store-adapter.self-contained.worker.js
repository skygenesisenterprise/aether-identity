import { createVinextResponseStoreHandler, createVinextResponseStoreOptions } from "./response-store-adapter.worker.js";
import "vinext/internal/server/cloudflare-workers-tracing";
import { createWorkersResponseStore } from "@cloudflare/workers-response-store";
import { configuredCdnCacheAdapterOptions } from "virtual:vinext-cdn-cache-adapter";
//#region src/cache/response-store-adapter.self-contained.worker.ts
const responseStore = createWorkersResponseStore(createVinextResponseStoreOptions(configuredCdnCacheAdapterOptions));
const CacheMetadata = responseStore.entrypoints.CacheMetadata;
const ResponseStoreBinding = responseStore.entrypoints.ResponseStoreBinding;
const ResponseStoreRevalidator = responseStore.entrypoints.ResponseStoreRevalidator;
var response_store_adapter_self_contained_worker_default = createVinextResponseStoreHandler(responseStore);
//#endregion
export { CacheMetadata, ResponseStoreBinding, ResponseStoreRevalidator, response_store_adapter_self_contained_worker_default as default };
