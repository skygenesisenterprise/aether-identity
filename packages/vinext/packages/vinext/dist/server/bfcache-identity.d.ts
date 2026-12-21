//#region src/server/bfcache-identity.d.ts
type ParallelSlotBindingState = "active" | "default" | "unmatched";
export declare function createNestedBfcacheSlotSegmentId(parentSlotId: string, level: number): string;
export declare function isNestedBfcacheSlotSegmentId(id: string): boolean;
export declare function isNestedBfcacheSlotSegmentIdFor(id: string, parentSlotId: string): boolean;
/**
 * Activity key for a route segment whose directory has no layout of its own.
 * Next.js keeps a layout-router Activity list at every segment level, implicit
 * layouts included, keyed by the child segment. The tag keeps these keys apart
 * from identity strings, whose kinds never use it, and from BFCache ids.
 */
export declare function createBfcacheChildSegmentStateKey(segmentPathKey: string): string;
export type BfcacheSegmentIdentity = string;
export type BfcacheSegmentDescriptor = {
  kind: "page";
  graphId: string;
  rootBoundaryId: string | null;
  boundSegmentKey: string;
} | {
  kind: "layout";
  graphId: string;
  rootBoundaryId: string | null;
  boundSegmentKey: string;
} | {
  kind: "template";
  graphId: string;
  rootBoundaryId: string | null;
  boundSegmentKey: string;
} | {
  kind: "slot-shell";
  slotGraphId: string;
  ownerLayoutGraphId: string | null;
  boundOwnerSegmentKey: string;
} | {
  kind: "slot";
  slotGraphId: string;
  ownerLayoutGraphId: string | null;
  state: ParallelSlotBindingState;
  activeRouteGraphId: string | null;
  interceptionTargetRouteGraphId: string | null;
  boundSegmentKey: string;
} | {
  kind: "sibling-interception";
  interceptionGraphId: string;
  sourceRouteGraphId: string;
  rootBoundaryId: string | null;
  boundSegmentKey: string;
  sourceBoundSegmentKey: string;
};
export declare function deriveBfcacheSegmentIdentity(descriptor: BfcacheSegmentDescriptor): string;
//#endregion