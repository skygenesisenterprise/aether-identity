import { CdnAdapterOptions, DEFAULT_CDN_VERSION_METADATA_BINDING, workersCacheCdnAdapter } from "./workers-cache-cdn-adapter.js";
//#region src/cache/cdn-adapter.d.ts
/** @deprecated Use {@link workersCacheCdnAdapter} from `@vinext/cloudflare/cache/workers-cache-cdn-adapter` instead. */
export declare const cdnAdapter: typeof workersCacheCdnAdapter;
//#endregion
export { type CdnAdapterOptions, DEFAULT_CDN_VERSION_METADATA_BINDING };