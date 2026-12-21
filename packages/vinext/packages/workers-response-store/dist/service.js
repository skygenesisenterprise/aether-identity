import { ResponseStoreBinding, ResponseStoreService } from "./binding.js";
import { CacheMetadata } from "./metadata-do.js";
//#region src/service.ts
var service_default = { fetch() {
	return new Response("Use the ResponseStoreService service binding entrypoint.", { status: 404 });
} };
//#endregion
export { CacheMetadata, ResponseStoreBinding, ResponseStoreService, service_default as default };
