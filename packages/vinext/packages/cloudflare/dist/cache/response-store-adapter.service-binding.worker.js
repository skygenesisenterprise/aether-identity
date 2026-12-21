import { createVinextResponseStoreHandler, createVinextResponseStoreOptions } from "./response-store-adapter.worker.js";
import "vinext/internal/server/cloudflare-workers-tracing";
import { createWorkersResponseStoreClient } from "@cloudflare/workers-response-store";
import { configuredCdnCacheAdapterOptions } from "virtual:vinext-cdn-cache-adapter";
//#region src/cache/response-store-adapter.service-binding.worker.ts
const responseStore = createWorkersResponseStoreClient(createVinextResponseStoreOptions(configuredCdnCacheAdapterOptions));
const ResponseStoreClient = responseStore.entrypoints.ResponseStoreClient;
const ResponseStoreRevalidator = responseStore.entrypoints.ResponseStoreRevalidator;
var response_store_adapter_service_binding_worker_default = createVinextResponseStoreHandler(responseStore);
//#endregion
export { ResponseStoreClient, ResponseStoreRevalidator, response_store_adapter_service_binding_worker_default as default };
