import createCloudflareCdnCacheAdapter from "./cdn-adapter.runtime.js";
import { CdnCacheAdapter } from "vinext/shims/cdn-cache";
//#region src/cache/response-store-cdn.runtime.d.ts
export default function createResponseStoreCdnCacheAdapter(context: Parameters<typeof createCloudflareCdnCacheAdapter>[0]): CdnCacheAdapter;
//#endregion