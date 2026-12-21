import { StaticAssetsAdapterOptions } from "./static-assets-adapter.js";
import { CdnCacheAdapter, CdnCacheableHeaderInput, CdnResponseHeaders } from "vinext/shims/cdn-cache";
import { CacheHandlerValue, IncrementalCacheValue } from "vinext/shims/cache-handler";
//#region src/cache/static-assets-adapter.runtime.d.ts
type AssetFetcher = {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
};
export declare class StaticAssetsCacheAdapter implements CdnCacheAdapter {
  readonly assets: AssetFetcher;
  readonly hasPrerenderedPages = true;
  readonly ownsBackgroundRevalidation = false;
  private index;
  private pendingIndex;
  constructor(assets: AssetFetcher);
  private loadIndex;
  private fetchIndex;
  get(key: string): Promise<CacheHandlerValue | null>;
  set(_key: string, _data: IncrementalCacheValue | null, _ctx?: Record<string, unknown>): Promise<void>;
  buildResponseHeaders(input: CdnCacheableHeaderInput): CdnResponseHeaders;
  buildResponseIdentityHeaders(): CdnResponseHeaders;
  revalidateTag(_tags: string | string[], _durations?: {
    expire?: number;
  }): Promise<void>;
}
export default function createStaticAssetsCacheAdapter({ env, options }?: {
  env?: Record<string, unknown>;
  options?: StaticAssetsAdapterOptions;
}): CdnCacheAdapter;
//#endregion