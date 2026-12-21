import { WorkerEntrypoint } from "cloudflare:workers";
//#region src/binding.d.ts
type RevalidatorDescriptor = {
  id: string;
  args: SerializableValue[];
};
export type SerializableValue = null | boolean | number | string | SerializableValue[] | {
  [key: string]: SerializableValue;
};
export type ResponseStorePutOptions = {
  /** @internal Collapse overlapping framework writes for the same cache key. */
  coalesce?: boolean;
  /**
   * @internal The revision a stale read returned (`X-Workers-Response-Store-Revision`)
   * that this write refreshes. While another refresh of that revision is published and
   * fresh, and the key hasn't been invalidated or purged since, the write is dropped instead
   * of replacing (and purging) it, and returns
   * `{ backingStoreUpdated: false, edgePurgeAccepted: false }`. A value that isn't a
   * positive integer is ignored.
   */
  replacesRevision?: number;
  /**
   * @internal With `replacesRevision`: tags the caller checks itself when reading (soft
   * tags), and the `getTagExpiration()` of those tags that the stale read saw. Once they
   * have expired since, the write isn't dropped. A malformed value leaves an ordinary write.
   */
  replacesTagExpiration?: {
    tags: string[];
    expiration: number;
  };
  revalidator?: RevalidatorDescriptor;
  purgeExisting?: boolean;
  /**
   * What a read does once the entry is past its stale-while-revalidate window.
   * `"regenerate"` (the default) waits for the revalidator. `"miss"` returns a
   * Response Store miss so the caller regenerates the value itself; `refresh()`
   * still regenerates the entry through its revalidator.
   */
  expiryBehavior?: ExpiryBehavior;
};
export type ExpiryBehavior = "regenerate" | "miss";
export type ResponseStoreRefreshOptions = {
  tags?: string[];
  pathPrefixes?: string[];
};
export type ResponseStoreInvalidateOptions = ResponseStoreRefreshOptions & {
  /**
   * Seconds after the invalidation when matching entries stop being served
   * stale. Without it, entries keep their stored stale-while-revalidate window.
   */
  expire?: number;
};
export type ResponseStorePurgeOptions = ResponseStoreRefreshOptions & {
  purgeEverything?: boolean;
};
export type ResponseStoreMutationResult = {
  backingStoreUpdated: boolean;
  edgePurgeAccepted: boolean;
};
export type RevalidationReason = "swr" | "expired" | "missing" | "manual";
export type RevalidationInput = {
  request: Request;
  id: string;
  args: SerializableValue[];
  reason: RevalidationReason;
};
export type WorkersResponseStore = {
  fetch(request: Request): Promise<Response>;
  /** @internal Return the latest purge timestamp for framework-managed cache tags. */
  getTagExpiration(tags: string[]): Promise<number>;
  put(request: Request, response: Response, options?: ResponseStorePutOptions): Promise<ResponseStoreMutationResult>;
  refresh(options: ResponseStoreRefreshOptions): Promise<ResponseStoreMutationResult>;
  invalidate(options: ResponseStoreInvalidateOptions): Promise<ResponseStoreMutationResult>;
  purge(options: ResponseStorePurgeOptions): Promise<ResponseStoreMutationResult>;
};
type EntryMetadata = {
  objectKey: string;
  statusText: string;
  responseHeaders: [string, string][];
  freshUntil: number;
  swrUntil: number;
  revalidator: RevalidatorDescriptor | null;
  expiryBehavior: ExpiryBehavior;
  cacheTags: string[];
};
export type CandidateMetadata = EntryMetadata & {
  fenceTags: string[];
  /** When the response's generation started (`GENERATED_AT_HEADER`). */
  generatedAt?: number;
};
export type StoredEntry = EntryMetadata & {
  keyHash: string;
  cacheKey: string;
  activeRevision: number;
  latestRevision: number;
  /** Set on entries read from R2, whose metadata records only whether a revalidator exists. */
  hasRevalidator?: boolean;
};
export type RefreshCandidate = Pick<StoredEntry, "keyHash" | "cacheKey" | "activeRevision" | "latestRevision"> & ({
  hasRevalidator: boolean;
  revalidator?: never;
} | {
  hasRevalidator?: never;
  revalidator: RevalidatorDescriptor | null;
});
export type PurgedEntry = {
  keyHash: string;
  cacheKey: string;
  objectKey: string;
  revision: number;
  /** Invalidate rather than purge the edge response: the entry was marked stale. */
  edgeInvalidate?: boolean;
};
export type RevalidationService = {
  regenerate(input: RevalidationInput): Promise<Response>;
};
export type WorkersResponseStoreEnv = {
  CACHE_BODIES: R2Bucket;
  CACHE_METADATA: DurableObjectNamespace<undefined>;
  CF_VERSION_METADATA?: WorkerVersionMetadata;
  WORKERS_RESPONSE_STORE_E2E_EDGE_PURGE_MODE?: "disabled";
};
export type WorkersResponseStoreProps = {
  versionId?: string;
  locationHint?: ResponseStoreLocationHint;
  revalidator?: RevalidationService;
  shards?: number;
};
export type ResponseStoreLocationHint = DurableObjectLocationHint;
export declare function validateResponseStoreLocationHint(locationHint: unknown): ResponseStoreLocationHint | undefined;
export type ResponseStoreServiceProps = Pick<WorkersResponseStoreProps, "locationHint">;
export type ResponseStoreServiceInvocation = {
  versionId: string;
  revalidator: RevalidationService;
  locationHint?: ResponseStoreLocationHint;
  shards?: number;
};
export type ResponseStoreExecutionContext = Pick<ExecutionContext, "exports">;
export declare function getWorkersResponseStore(ctx: ResponseStoreExecutionContext, props?: WorkersResponseStoreProps): WorkersResponseStore;
export declare class ResponseStoreService extends WorkerEntrypoint<WorkersResponseStoreEnv, ResponseStoreServiceProps> {
  private getStore;
  read(request: Request, invocation: ResponseStoreServiceInvocation): Promise<Response>;
  getTagExpiration(tags: string[], invocation: ResponseStoreServiceInvocation): Promise<number>;
  put(request: Request, response: Response, options: ResponseStorePutOptions, invocation: ResponseStoreServiceInvocation): Promise<ResponseStoreMutationResult>;
  refresh(options: ResponseStoreRefreshOptions, invocation: ResponseStoreServiceInvocation): Promise<ResponseStoreMutationResult>;
  invalidate(options: ResponseStoreInvalidateOptions, invocation: ResponseStoreServiceInvocation): Promise<ResponseStoreMutationResult>;
  purge(options: ResponseStorePurgeOptions, invocation: ResponseStoreServiceInvocation): Promise<ResponseStoreMutationResult>;
}
export type ResponseStoreServiceBinding = Pick<ResponseStoreService, "read" | "getTagExpiration" | "put" | "refresh" | "invalidate" | "purge">;
export declare function validateResponseStoreShards(shards: number | undefined): number | undefined;
export declare class ResponseStoreBinding extends WorkerEntrypoint<WorkersResponseStoreEnv, WorkersResponseStoreProps> {
  private readonly shardCount;
  private getVersionId;
  private getMetadataShard;
  private getMetadata;
  private getMetadataShards;
  private entryReadKey;
  private invalidateEntryRead;
  private getTagMetadata;
  private deriveCacheKey;
  /**
   * `purge` deletes matching edge responses. `invalidate` marks them stale so
   * Workers Cache keeps serving them while it refetches from this binding in
   * the background.
   */
  private updateEdgeCache;
  private updateEdgeCacheByTags;
  /**
   * Update drained entries' edge responses. Stale entries with a revalidator
   * are invalidated, so Workers Cache keeps serving them while it refetches.
   * Tombstones are purged, as are stale entries the Store cannot regenerate,
   * so their next read reaches R2 and sees `BLOB-STALE`.
   */
  purgeR2TombstoneEdges(entries: PurgedEntry[]): Promise<boolean>;
  private purgePendingEdgeEntries;
  private objectKeyRoot;
  private objectKeyPrefix;
  private r2ObjectKey;
  private entryFromR2Metadata;
  private readR2Metadata;
  private readR2MetadataCached;
  private writeR2Revision;
  private writeR2Response;
  private readableEntry;
  private reserveWrite;
  private logCleanupFailure;
  private releaseFailedWrite;
  private createStoredResponse;
  private readStoredResponse;
  private storeResponse;
  private regenerateEntry;
  private revalidateEntry;
  private revalidateEntryInBackground;
  fetch(request: Request): Promise<Response>;
  getTagExpiration(tags: string[]): Promise<number>;
  put(request: Request, response: Response, options?: ResponseStorePutOptions): Promise<ResponseStoreMutationResult>;
  refresh(options: ResponseStoreRefreshOptions): Promise<ResponseStoreMutationResult>;
  /**
   * Marks matching entries stale. Reads keep serving them within their
   * stale-while-revalidate window (capped by `expire`) while the next read
   * regenerates them, instead of `refresh()` regenerating every match now.
   */
  invalidate(options: ResponseStoreInvalidateOptions): Promise<ResponseStoreMutationResult>;
  /** Write each shard's queued R2 tombstones and stale rewrites in bounded batches. */
  private drainReservations;
  /** Update the edge responses of drained entries, collecting failures. */
  private updatePendingEdges;
  purge(options: ResponseStorePurgeOptions): Promise<ResponseStoreMutationResult>;
}
//#endregion