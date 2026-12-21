import { ArtifactCompatibilityEnvelope } from "./artifact-compatibility.js";
import { CacheEntryReuseProof } from "./cache-proof.js";
import { BfcacheSegmentIdentity } from "./bfcache-identity.js";
import { compareStrings } from "../utils/compare.js";
import { AppElementsWireElementKey } from "./app-elements-wire-key.js";
import { ReactNode } from "react";
//#region src/server/app-elements-wire.d.ts
export declare const APP_ARTIFACT_COMPATIBILITY_KEY = "__artifactCompatibility";
export declare const APP_CACHE_ENTRY_REUSE_PROOF_KEY = "__cacheEntryReuseProof";
export declare const APP_DYNAMIC_STALE_TIME_KEY = "__dynamicStaleTime";
export declare const APP_INTERCEPTION_KEY = "__interception";
export declare const APP_INTERCEPTION_CONTEXT_KEY = "__interceptionContext";
export declare const APP_LAYOUT_IDS_KEY = "__layoutIds";
export declare const APP_ROUTE_KEY = "__route";
export declare const APP_ROOT_LAYOUT_KEY = "__rootLayout";
export declare const APP_SKIPPED_LAYOUT_IDS_KEY = "__skippedLayoutIds";
export declare const APP_SOURCE_PAGE_SEGMENTS_KEY = "__srcPage";
export declare const APP_SLOT_BINDINGS_KEY = "__slotBindings";
/** Opaque per-segment identities derived at the server route-graph boundary. */
export declare const APP_BFCACHE_SEGMENT_IDENTITIES_KEY = "__bfcacheSegmentIdentities";
/**
 * Static sibling segment names for the matched route, surfaced so the client
 * router can determine if a cached prefetch of a dynamic route can be reused
 * when navigating to a static sibling URL.
 *
 * Mirrors Next.js's `staticSiblings` tuple element on the loader-tree dynamic
 * segments (issue cloudflare/vinext#1525).
 */
export declare const APP_STATIC_SIBLINGS_KEY = "__staticSiblings";
export declare const APP_UNMATCHED_SLOT_WIRE_VALUE = "__VINEXT_UNMATCHED_SLOT__";
export declare const UNMATCHED_SLOT: unique symbol;
type AppElementsSlotBindingState = "active" | "default" | "unmatched";
export type AppElementsSlotBinding = Readonly<{
  activeRouteId?: string | null;
  interceptionId?: string | null;
  interceptionSourceMatchedUrl?: string | null;
  ownerLayoutId: string | null;
  slotId: string;
  state: AppElementsSlotBindingState;
}>;
export type AppElementsInterception = Readonly<{
  sourceMatchedUrl: string;
  sourceRouteId: string;
  slotId: string;
  targetMatchedUrl: string;
  targetRouteId: string;
}>;
export declare const compareAppElementsSlotIds: typeof compareStrings;
export declare function normalizeAppElementsSlotBindings(slotBindings: readonly AppElementsSlotBinding[], options?: {
  layoutIds?: readonly string[];
}): readonly AppElementsSlotBinding[];
export type AppElementValue = ReactNode | typeof UNMATCHED_SLOT | string | null | AppElementsBfcacheSegmentIdentities | ArtifactCompatibilityEnvelope | CacheEntryReuseProof | AppElementsInterception | readonly string[] | readonly AppElementsSlotBinding[];
type AppWireElementValue = ReactNode | string | null | AppElementsBfcacheSegmentIdentities | ArtifactCompatibilityEnvelope | CacheEntryReuseProof | AppElementsInterception | readonly string[] | readonly AppElementsSlotBinding[];
export type AppElements = Readonly<Record<string, AppElementValue>>;
export type AppWireElements = Readonly<Record<string, AppWireElementValue>>;
export type AppElementsBfcacheSegmentIdentities = Readonly<Record<string, BfcacheSegmentIdentity>>;
type AppElementsMetadata = {
  artifactCompatibility: ArtifactCompatibilityEnvelope;
  cacheEntryReuseProof?: CacheEntryReuseProof;
  dynamicStaleTimeSeconds?: number;
  interception: AppElementsInterception | null;
  interceptionContext: string | null;
  layoutIds: readonly string[];
  routeId: string;
  rootLayoutTreePath: string | null;
  bfcacheSegmentIdentities: AppElementsBfcacheSegmentIdentities;
  skippedLayoutIds: readonly string[];
  slotBindings: readonly AppElementsSlotBinding[];
  sourcePage: string | null;
};
type AppElementsWireMetadataInput = {
  dynamicStaleTimeSeconds?: number;
  interception?: AppElementsInterception | null;
  interceptionContext: string | null;
  layoutIds?: readonly string[];
  routeId: string;
  rootLayoutTreePath: string | null;
  bfcacheSegmentIdentities?: AppElementsBfcacheSegmentIdentities;
  slotBindings?: readonly AppElementsSlotBinding[];
  sourcePage?: string | null;
};
type AppElementsWireMetadataEntries = Readonly<{
  [APP_DYNAMIC_STALE_TIME_KEY]?: number;
  [APP_ROUTE_KEY]: string;
  [APP_INTERCEPTION_KEY]?: AppElementsInterception;
  [APP_INTERCEPTION_CONTEXT_KEY]: string | null;
  [APP_LAYOUT_IDS_KEY]: readonly string[];
  [APP_ROOT_LAYOUT_KEY]: string | null;
  [APP_BFCACHE_SEGMENT_IDENTITIES_KEY]?: AppElementsBfcacheSegmentIdentities;
  [APP_SOURCE_PAGE_SEGMENTS_KEY]?: readonly string[];
  [APP_SLOT_BINDINGS_KEY]?: readonly AppElementsSlotBinding[];
}>;
/**
 * The outgoing wire payload shape. Includes ReactNode values for the
 * rendered tree plus metadata values attached under known keys (e.g.
 * __artifactCompatibility). Distinct from AppElements / AppWireElements
 * which only carry render-time values.
 */
export type AppOutgoingElements = Readonly<Record<string, ReactNode | AppElementsBfcacheSegmentIdentities | ArtifactCompatibilityEnvelope | CacheEntryReuseProof | AppElementsInterception | number | readonly string[] | readonly AppElementsSlotBinding[]>>;
type AppElementsWireKeys = {
  readonly artifactCompatibility: typeof APP_ARTIFACT_COMPATIBILITY_KEY;
  readonly cacheEntryReuseProof: typeof APP_CACHE_ENTRY_REUSE_PROOF_KEY;
  readonly dynamicStaleTime: typeof APP_DYNAMIC_STALE_TIME_KEY;
  readonly interception: typeof APP_INTERCEPTION_KEY;
  readonly interceptionContext: typeof APP_INTERCEPTION_CONTEXT_KEY;
  readonly layoutIds: typeof APP_LAYOUT_IDS_KEY;
  readonly rootLayout: typeof APP_ROOT_LAYOUT_KEY;
  readonly route: typeof APP_ROUTE_KEY;
  readonly bfcacheSegmentIdentities: typeof APP_BFCACHE_SEGMENT_IDENTITIES_KEY;
  readonly skippedLayoutIds: typeof APP_SKIPPED_LAYOUT_IDS_KEY;
  readonly slotBindings: typeof APP_SLOT_BINDINGS_KEY;
  readonly sourcePageSegments: typeof APP_SOURCE_PAGE_SEGMENTS_KEY;
};
type AppElementsWireCodec = {
  readonly keys: AppElementsWireKeys;
  readonly unmatchedSlotValue: typeof APP_UNMATCHED_SLOT_WIRE_VALUE;
  createMetadataEntries(input: AppElementsWireMetadataInput): AppElementsWireMetadataEntries;
  decode(elements: AppWireElements): AppElements;
  decodeCacheKey(cacheKey: string): {
    interceptionContext: string | null;
    rscUrl: string;
  };
  encodeCacheKey(rscUrl: string, interceptionContext: string | null): string;
  encodeLayoutId(treePath: string): string;
  encodeOutgoingPayload(input: {
    element: ReactNode | AppElements;
    artifactCompatibility?: ArtifactCompatibilityEnvelope;
    cacheEntryReuseProof?: CacheEntryReuseProof;
    dynamicStaleTimeSeconds?: number;
  }): ReactNode | AppOutgoingElements;
  encodePageId(routePath: string, interceptionContext: string | null): string;
  encodeRouteId(routePath: string, interceptionContext: string | null): string;
  encodeSlotId(slotName: string, treePath: string): string;
  encodeTemplateId(treePath: string): string;
  isSlotId(key: string): boolean;
  parseElementKey(key: string): AppElementsWireElementKey | null;
  readMetadata(elements: Readonly<Record<string, unknown>>): AppElementsMetadata;
};
export declare function normalizeAppElements(elements: AppWireElements): AppElements;
/**
 * Type predicate for a plain (non-null, non-array) record of app payload values.
 * Used to distinguish the App Router payload object from bare React elements at
 * the render boundary. Narrows to `Readonly<Record<string, unknown>>` because
 * the outgoing payload carries heterogeneous values (ReactNodes for the rendered
 * tree, plus metadata like `__artifactCompatibility`, a plain object). Delegates
 * to React's canonical `isValidElement` so we don't depend on React's internal
 * `$$typeof` marker scheme.
 */
export declare function isAppElementsRecord(value: unknown): value is Readonly<Record<string, unknown>>;
export declare function buildOutgoingAppPayload(input: {
  element: ReactNode | AppElements;
  artifactCompatibility?: ArtifactCompatibilityEnvelope;
  cacheEntryReuseProof?: CacheEntryReuseProof;
  dynamicStaleTimeSeconds?: number;
}): ReactNode | AppOutgoingElements;
export declare function readAppElementsMetadata(elements: Readonly<Record<string, unknown>>): AppElementsMetadata;
export declare const AppElementsWire: AppElementsWireCodec;
//#endregion