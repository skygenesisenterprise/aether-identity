import { DEFAULT_CDN_VERSION_METADATA_BINDING, workersCacheCdnAdapter } from "./workers-cache-cdn-adapter.js";
//#region src/cache/cdn-adapter.ts
/** @deprecated Use {@link workersCacheCdnAdapter} from `@vinext/cloudflare/cache/workers-cache-cdn-adapter` instead. */
const cdnAdapter = workersCacheCdnAdapter;
//#endregion
export { DEFAULT_CDN_VERSION_METADATA_BINDING, cdnAdapter };
