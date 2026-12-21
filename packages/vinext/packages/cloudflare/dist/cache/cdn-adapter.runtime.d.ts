import { CdnCacheAdapter, CdnCacheableHeaderInput, CdnResponseHeaders } from "vinext/shims/cdn-cache";
import { CacheHandlerValue, IncrementalCacheValue } from "vinext/shims/cache";
//#region src/cache/cdn-adapter.runtime.d.ts
type WorkerVersionMetadata = {
  id: string;
};
type CdnAdapterOptions = {
  versionMetadataBinding?: string;
};
/** Encode a case-sensitive Next.js tag into a fixed Workers Cache tag. */
export declare function encodeCloudflareCacheTag(tag: string): string;
export declare class CloudflareCdnCacheAdapter implements CdnCacheAdapter {
  private readonly versionMetadata?;
  private readonly versionMetadataBinding;
  readonly requiresCompletedResponseAdmission = true;
  readonly responseStageCacheIdentity: "host-free";
  readonly responseVary: "verbatim";
  readonly responsePolicy: {
    isHeader(name: string): boolean;
    readCacheControl(headers: Headers): string | null;
    readCacheControlHeaderName(headers: Headers): string | null;
    hasExplicitNonCacheablePolicy(headers: Headers, baseline?: Headers): boolean;
  };
  constructor(versionMetadata?: WorkerVersionMetadata | undefined, versionMetadataBinding?: string);
  validateRequest(request: Request): Response | null;
  readonly ownsBackgroundRevalidation = false;
  /**
   * The origin keeps no page store — return null so the request renders fresh.
   * The edge serves cached HIT/STALE responses without reaching the origin.
   */
  get(): Promise<CacheHandlerValue | null>;
  /** No-op: the platform caches the response via its headers, not an origin store. */
  set(_key: string, _data: IncrementalCacheValue | null, _ctx?: Record<string, unknown>): Promise<void>;
  buildResponseIdentityHeaders(): CdnResponseHeaders;
  buildResponseHeaders(input: CdnCacheableHeaderInput): CdnResponseHeaders;
  /**
   * Invalidate edge-cached responses by tag via the request context's cache.
   * Stale tags map to `cache.invalidate`, so the edge serves the stale response
   * while it refetches; expired tags map to `cache.purge`.
   */
  revalidateTag(tags: string | string[], durations?: {
    expire?: number;
  }): Promise<void>;
}
declare const createCloudflareCdnCacheAdapter: ({ env, options }?: {
  env?: Record<string, unknown>;
  options?: CdnAdapterOptions;
}) => CdnCacheAdapter;
//#endregion
export { createCloudflareCdnCacheAdapter as default };