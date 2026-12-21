import { fileURLToPath } from "node:url";
//#region src/cache/kv-data-adapter.ts
const DEFAULT_KV_DATA_CACHE_BINDING = "VINEXT_KV_CACHE";
/**
* Cloudflare KV data cache.
*
* A KV namespace must be configured in your Wrangler config for this to work.
* ```jsonc
* // wrangler.jsonc
* {
*   "kv_namespaces": [
*     { "binding": "VINEXT_KV_CACHE" }
*   ]
* }
* ```
*/
function kvDataAdapter(options) {
	if (options?.binding !== void 0 && typeof options.binding !== "string") throw new TypeError("[vinext] kvDataAdapter({ binding }) must be a string KV binding name.");
	return {
		adapter: fileURLToPath(import.meta.resolve("./kv-data-adapter.runtime.js")),
		options,
		capabilities: {
			buildIdentity: "response-header",
			warmup: "data-cache"
		}
	};
}
//#endregion
export { DEFAULT_KV_DATA_CACHE_BINDING, kvDataAdapter };
