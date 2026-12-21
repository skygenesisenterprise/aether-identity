import { RenderObservation } from "../server/cache-proof.js";
//#region src/shims/cache-handler.d.ts
export type CacheHandlerValue = {
  lastModified: number;
  age?: number;
  cacheState?: string;
  cacheControl?: CacheControlMetadata;
  value: IncrementalCacheValue | null;
};
export type CacheControlMetadata = {
  revalidate: number | false;
  expire?: number;
  /**
   * Client-router reuse bound from the render's resolved `cacheLife`,
   * persisted so warm hits replay the producing render's claim. Independent
   * of `revalidate`/`expire`; absent means no claim was made.
   */
  stale?: number;
};
export type IncrementalCacheValue = CachedFetchValue | CachedAppPageValue | CachedPagesValue | CachedRouteValue | CachedRedirectValue | CachedImageValue;
export type CachedFetchValue = {
  kind: "FETCH";
  data: {
    headers: Record<string, string>;
    body: string;
    url: string;
    status?: number;
  };
  tags?: string[];
  revalidate: number | false;
};
export type CachedAppPageValue = {
  kind: "APP_PAGE";
  html: string;
  rscData: ArrayBuffer | undefined;
  headers: Record<string, string | string[]> | undefined;
  postponed: string | undefined;
  /**
   * Set by a read-only adapter whose entries are build-time prerenders. A
   * prerender that reads the query is skipped as dynamic, so such an entry
   * serves every query without a render observation, as Next.js serves its
   * static output.
   */
  prerendered?: true;
  renderObservation?: RenderObservation;
  status: number | undefined;
};
export type CachedPagesValue = {
  kind: "PAGES";
  html: string;
  pageData: object;
  generatedFromDataRequest?: boolean;
  headers: Record<string, string | string[]> | undefined;
  status: number | undefined;
};
export type CachedRouteValue = {
  kind: "APP_ROUTE";
  body: ArrayBuffer;
  status: number;
  headers: Record<string, string | string[]>;
};
export type CachedRedirectValue = {
  kind: "REDIRECT";
  props: object;
};
export type CachedImageValue = {
  kind: "IMAGE";
  etag: string;
  buffer: ArrayBuffer;
  extension: string;
  revalidate?: number;
};
export type CacheHandlerContext = {
  dev?: boolean;
  maxMemoryCacheSize?: number;
  revalidatedTags?: string[];
  [key: string]: unknown;
};
export type CacheHandler = {
  get(key: string, ctx?: Record<string, unknown>): Promise<CacheHandlerValue | null>;
  set(key: string, data: IncrementalCacheValue | null, ctx?: Record<string, unknown>): Promise<void>;
  revalidateTag(tags: string | string[], durations?: {
    expire?: number;
  }): Promise<void>;
  resetRequestCache?(): void;
};
export declare class NoOpCacheHandler implements CacheHandler {
  get(_key: string, _ctx?: Record<string, unknown>): Promise<CacheHandlerValue | null>;
  set(_key: string, _data: IncrementalCacheValue | null, _ctx?: Record<string, unknown>): Promise<void>;
  revalidateTag(_tags: string | string[], _durations?: {
    expire?: number;
  }): Promise<void>;
}
type MemoryCacheHandlerOptions = Pick<CacheHandlerContext, "maxMemoryCacheSize"> & {
  cacheMaxMemorySize?: number;
};
export declare class MemoryCacheHandler implements CacheHandler {
  private store;
  private tagsManifest;
  private readonly maxMemoryCacheSize;
  private currentMemoryCacheSize;
  constructor(options?: number | MemoryCacheHandlerOptions);
  private estimateEntrySize;
  private deleteEntry;
  private touchEntry;
  private evictLeastRecentlyUsed;
  get(key: string, ctx?: Record<string, unknown>): Promise<CacheHandlerValue | null>;
  set(key: string, data: IncrementalCacheValue | null, ctx?: Record<string, unknown>): Promise<void>;
  revalidateTag(tags: string | string[], durations?: {
    expire?: number;
  }): Promise<void>;
  private isTagExpired;
  private isTagStale;
  resetRequestCache(): void;
}
export declare function configureMemoryCacheHandler(options?: MemoryCacheHandlerOptions): void;
export declare function setDataCacheHandler(handler: CacheHandler): void;
/**
 * Lazily keep the first declaratively configured handler shared across
 * duplicated stage modules. Imperative setters remain able to replace it.
 */
export declare function registerDataCacheHandler(factory: () => CacheHandler): void;
/** Register a lightweight proxy that imports the configured handler on first use. */
export declare function registerLazyDataCacheHandler(load: () => Promise<void>): void;
export declare function getDataCacheHandler(): CacheHandler;
export declare function setCacheHandler(handler: CacheHandler): void;
export declare function getCacheHandler(): CacheHandler;
//#endregion