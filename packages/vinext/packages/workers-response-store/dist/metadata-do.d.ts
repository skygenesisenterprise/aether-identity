import { CandidateMetadata, PurgedEntry, RefreshCandidate, ResponseStoreInvalidateOptions, ResponseStorePurgeOptions, ResponseStoreRefreshOptions, StoredEntry } from "./binding.js";
import { DurableObject } from "cloudflare:workers";
//#region src/metadata-do.d.ts
type RevalidationClaim = {
  claimId: string;
  entry: StoredEntry;
  objectKey: string;
  revision: number;
};
type PublicationResult = {
  edgePurgeRequired: boolean;
  entry: StoredEntry | null;
  published: boolean;
  /**
   * Published stale, or expired: generated before an invalidation, or with no fresh window
   * left by this transaction's clock.
   */
  publishedStale?: true;
};
type WriteReservation = {
  objectKey: string;
  r2ObjectAbsent: boolean;
  revision: number;
};
type RegenerationReservation = {
  entry: StoredEntry;
  reservation?: WriteReservation;
};
export type PurgeReservation = {
  backingStoreUpdated: boolean;
  pendingTombstones: number;
  tombstoneSequence: number;
};
/** The revision a refresh read stale, and the expiration of the soft tags that read saw. */
export type RefreshedRevision = {
  revision: number;
  tags?: string[];
  tagExpiration?: number;
};
type TombstoneDrainResult = {
  cursor?: string;
  failures: string[];
  pending: PurgedEntry[];
  purged: PurgedEntry[];
};
export type CacheMetadataStub = DurableObjectStub & {
  reserveWrite(keyHash: string, cacheKey: string, objectKeyPrefix: string, createdAt: number): Promise<WriteReservation>;
  replaceFailedWrite(keyHash: string, cacheKey: string, objectKeyPrefix: string, failedObjectKey: string, fenceTags: string[], createdAt: number): Promise<WriteReservation | null>;
  reserveRegeneration(keyHash: string, cacheKey: string, objectKeyPrefix: string, createdAt: number, expectedActiveRevision?: number, expectedLatestRevision?: number): Promise<RegenerationReservation | null>;
  claimRevalidation(keyHash: string, activeRevision: number, cacheKey: string, objectKeyPrefix: string, now: number, leaseMs: number): Promise<RevalidationClaim | null>;
  trackPendingObject(objectKey: string, createdAt: number): Promise<void>;
  trackPendingObjects(objectKeys: string[], createdAt: number): Promise<void>;
  releaseWrite(keyHash: string, objectKey: string, claimId?: string): Promise<void>;
  finishPendingObjects(objectKeys: string[]): Promise<void>;
  listExpiredPendingObjects(cutoff: number, limit: number): Promise<string[]>;
  sweepExpiredPendingObjects(cutoff?: number): Promise<number>;
  publish(keyHash: string, revision: number, metadata: CandidateMetadata, claimId?: string, reservationObjectKey?: string, replaces?: RefreshedRevision): Promise<PublicationResult>;
  invalidatePublishedRevision(keyHash: string, revision: number): Promise<TombstoneDrainResult>;
  getEntry(keyHash: string): Promise<StoredEntry | null>;
  getTagExpiration(tags: string[]): Promise<number>;
  findRefreshCandidates(options: ResponseStoreRefreshOptions): Promise<StoredEntry[]>;
  findRefreshCandidates(options: ResponseStoreRefreshOptions, projection: "reservation"): Promise<RefreshCandidate[]>;
  purgeMatching(options: ResponseStorePurgeOptions, invalidatedAt?: number): Promise<PurgeReservation>;
  invalidateMatching(options: Pick<ResponseStoreInvalidateOptions, "tags" | "pathPrefixes">, invalidatedAt: number, expiresAt?: number): Promise<PurgeReservation>;
  drainPendingTombstones(limit: number, keyHash?: string, afterKeyHash?: string, tombstoneSequence?: number): Promise<TombstoneDrainResult>;
  retryPendingTombstones(): Promise<boolean>;
  listPendingEdgePurges(limit: number, tombstoneSequence?: number): Promise<PurgedEntry[]>;
  markTombstonesEdgePurged(entries: PurgedEntry[]): Promise<void>;
  markTombstonesEdgePurgedThrough(tombstoneSequence: number): Promise<void>;
  inspect(): Promise<StoredEntry[]>;
};
type CacheMetadataEnv = {
  CACHE_BODIES: R2Bucket;
};
export declare class CacheMetadata extends DurableObject<CacheMetadataEnv> {
  private cleanupAlarmKnown;
  constructor(ctx: DurableObjectState, env: CacheMetadataEnv);
  private ensureCleanupAlarm;
  private scheduleCleanupAlarm;
  private logCleanupFailure;
  private tombstoneSequence;
  private getR2TombstoneEdgePurger;
  private findMatchingEntryRows;
  private replaceEntryTags;
  trackPendingObjects(objectKeys: string[], createdAt: number): Promise<void>;
  trackPendingObject(objectKey: string, createdAt: number): Promise<void>;
  releaseWrite(keyHash: string, objectKey: string, claimId?: string): void;
  finishPendingObjects(objectKeys: string[]): void;
  listExpiredPendingObjects(cutoff: number, limit: number): string[];
  sweepExpiredPendingObjects(cutoff?: number): Promise<number>;
  alarm(): Promise<void>;
  retryPendingTombstones(): Promise<boolean>;
  claimRevalidation(keyHash: string, activeRevision: number, cacheKey: string, objectKeyPrefix: string, now: number, leaseMs: number): Promise<RevalidationClaim | null>;
  private reserveRevision;
  reserveWrite(keyHash: string, cacheKey: string, objectKeyPrefix: string, createdAt: number): Promise<WriteReservation>;
  replaceFailedWrite(keyHash: string, cacheKey: string, objectKeyPrefix: string, failedObjectKey: string, fenceTags: string[], createdAt: number): Promise<WriteReservation | null>;
  reserveRegeneration(keyHash: string, cacheKey: string, objectKeyPrefix: string, createdAt: number, expectedActiveRevision?: number, expectedLatestRevision?: number): Promise<RegenerationReservation | null>;
  publish(keyHash: string, revision: number, metadata: CandidateMetadata, claimId?: string, reservationObjectKey?: string, replaces?: RefreshedRevision): Promise<PublicationResult>;
  invalidatePublishedRevision(keyHash: string, revision: number): Promise<TombstoneDrainResult>;
  getEntry(keyHash: string): StoredEntry | null;
  private getTagInvalidationMaximum;
  /** The earliest `expire` deadline still ahead of `now` among `tags`, or Infinity. */
  private getTagExpiryDeadline;
  /** Whether an `expire` deadline among `tags` passed at or after `since`, by `now`. */
  private hasTagExpiredSince;
  getTagExpiration(tags: string[]): number;
  findRefreshCandidates(options: ResponseStoreRefreshOptions): StoredEntry[];
  findRefreshCandidates(options: ResponseStoreRefreshOptions, projection: "reservation"): RefreshCandidate[];
  /**
   * Fence writes reserved before an invalidation from publishing over it.
   * `invalidatedAt` also expires the tags for soft-tag reads; pass 0 to leave
   * their expiration unchanged. Like Next.js, `expiresAt` replaces the tags'
   * deadline for entries published before it; null keeps the current one.
   * `staleAt` marks the tags stale for entries generated before it; pass 0 to
   * leave it unchanged.
   */
  private recordInvalidations;
  purgeMatching(options: ResponseStorePurgeOptions, invalidatedAt?: number): Promise<PurgeReservation>;
  /**
   * Mark matching entries stale without deleting them. Each entry moves to a
   * new revision with its freshness ended and its SWR window capped at
   * `expiresAt`, and its R2 object is queued for the same rewrite, so writes
   * reserved before the invalidation cannot publish over it.
   */
  invalidateMatching(options: Pick<ResponseStoreInvalidateOptions, "tags" | "pathPrefixes">, invalidatedAt: number, expiresAt?: number): Promise<PurgeReservation>;
  private writeR2Update;
  private finishCompletedTombstones;
  drainPendingTombstones(limit: number, keyHash?: string, afterKeyHash?: string, tombstoneSequence?: number): Promise<TombstoneDrainResult>;
  listPendingEdgePurges(limit: number, tombstoneSequence?: number): PurgedEntry[];
  markTombstonesEdgePurged(entries: PurgedEntry[]): void;
  markTombstonesEdgePurgedThrough(tombstoneSequence: number): void;
  inspect(): StoredEntry[];
}
//#endregion