import { BfcacheSegmentIdentity } from "./bfcache-identity.js";
import { AppElements, AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { BfcacheIdMap } from "./app-history-state.js";
//#region src/server/app-bfcache-identity.d.ts
export declare function isBfcacheSegmentId(id: string): boolean;
export type BfcacheSegmentIdentityMap = Readonly<Record<string, BfcacheSegmentIdentity>>;
export type InitialBfcacheMaps = Readonly<{
  bfcacheIds: BfcacheIdMap;
  identities: BfcacheSegmentIdentityMap;
}>;
type AppElementsMetadata = ReturnType<typeof AppElementsWire.readMetadata>;
export declare function createInitialBfcacheIdMap(elements: AppElements): BfcacheIdMap;
export declare function createBfcacheSegmentIdentityMap(options: {
  elements: AppElements;
}): BfcacheSegmentIdentityMap;
export declare function createInitialBfcacheMaps(options: {
  elements: AppElements;
  metadata: AppElementsMetadata;
}): InitialBfcacheMaps;
export declare function createNextBfcacheIdMap(options: {
  current: BfcacheIdMap;
  currentElements: AppElements;
  elements: AppElements;
  restored?: BfcacheIdMap | null;
  reuseCurrent?: boolean;
}): BfcacheIdMap;
export declare function preserveBfcacheIdsForMergedElements(options: {
  elements: AppElements;
  next: BfcacheIdMap;
  previous: BfcacheIdMap;
  preservedElementIds?: readonly string[];
  preservePreviousIds?: readonly string[];
}): BfcacheIdMap;
//#endregion