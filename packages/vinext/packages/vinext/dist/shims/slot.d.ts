import { ClientNavigationRenderSnapshot } from "./navigation.js";
import { AppElementValue, AppElements, UNMATCHED_SLOT } from "../server/app-elements-wire.js";
import "../server/app-elements.js";
import * as React$1 from "react";
//#region src/shims/slot.d.ts
/**
 * Holds resolved AppElements (not a Promise). React 19's use(Promise) during
 * hydration triggers "async Client Component" for native Promises that lack
 * React's internal .status property. Storing resolved values sidesteps this.
 */
export declare const ElementsContext: React$1.Context<Readonly<Record<string, AppElementValue>>>;
export declare const ChildrenContext: React$1.Context<React$1.ReactNode>;
export declare const ParallelSlotsContext: React$1.Context<Readonly<Record<string, React$1.ReactNode>> | null>;
/**
 * The query the server rendered a Slot's element with. Client pages read it
 * (see `client-page-root.tsx`), so a page that first renders under a later
 * navigation (a kept branch a refresh fetched from its own URL, or one still
 * streaming when an intercepted navigation keeps it) reads its own response's
 * query.
 */
export declare const RenderedSearchContext: React$1.Context<string | undefined>;
/** Record the query the server rendered these elements with. */
export declare function setAppElementsRenderedSearch(elements: AppElements, search: string): void;
/**
 * Bind a payload's elements to the snapshot of the navigation that delivers
 * them, unless they already carry a query (a merged supplemental refresh, or
 * an element an earlier payload delivered). Read at render time, so a query
 * that arrives after the head (initial hydration) is still seen.
 */
export declare function bindAppElementsRenderedSearch(elements: AppElements, snapshot: Pick<ClientNavigationRenderSnapshot, "renderedSearch" | "search">): void;
export declare function isBfcacheIdentityRetained(identity: string): boolean;
export declare const BfcacheIdentityMapContext: React$1.Context<Readonly<Record<string, string>>>;
export type BfcacheSlotEntry = {
  content: React$1.ReactNode;
  elements?: AppElements;
  /** Every entry key inside a hidden entry, its own included. */
  retainedKeys?: readonly string[];
  segmentId?: string;
  stateKey: string;
  stateKeyMap?: Readonly<Record<string, string>>;
};
type MergeElementsOptions = {
  clearAbsentSlots?: boolean;
  preserveAbsentSlots?: boolean;
  preserveElementIds?: readonly string[];
  preserveElementSeedIds?: readonly string[];
  preservePreviousSlotIds?: readonly string[];
};
export declare function updateBfcacheSlotEntryOrder(previousOrder: readonly string[], activeStateKey: string, maxEntries?: number): string[];
export declare function stageBfcacheSlotEntryForRender(committedSnapshots: ReadonlyMap<string, BfcacheSlotEntry>, committedOrder: readonly string[], activeEntry: BfcacheSlotEntry, maxEntries?: number): Readonly<{
  entries: BfcacheSlotEntry[];
  order: string[];
  snapshots: Map<string, BfcacheSlotEntry>;
}>;
/**
 * Adds a nested segment-owned Activity cache inside a flattened AppElements
 * entry. Named parallel routes are transported as one slot value, but Next.js
 * retains each descendant segment independently. This boundary recreates that
 * ownership without requiring a separate wire entry for every nested segment.
 */
export declare function BfcacheSegmentBoundary({ children, id, stateKey }: {
  children: React$1.ReactNode;
  id: string;
  stateKey: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * Retains a layout's children across navigations that change which segment
 * they render. Each child keeps its own wrappers, so a page and a nested layout
 * give the layout's children different element shapes, and a retention list
 * inside the child would remount with them. Next.js keeps this Activity list in
 * the parent's layout router, above the child's boundaries, so a page left for a
 * sibling with its own layout keeps its state when navigating back.
 */
export declare function BfcacheChildrenBoundary({ children, id, stateKey }: {
  children: React$1.ReactNode;
  /** The child element whose identity keys the entries. */
  id?: string;
  /** A fixed key, for a segment level with no element of its own. */
  stateKey?: string;
}): import("react/jsx-runtime").JSX.Element;
export declare function getNonCacheComponentsSegmentKey(id: string, activeStateKey: string): string | undefined;
export declare function resolveBfcacheSegmentStateKey(id: string, identityMap: Readonly<Record<string, string>>, bfcacheIdMap: Readonly<Record<string, string>> | null): string | undefined;
export declare function mergeElements(prev: AppElements, next: AppElements, options?: MergeElementsOptions | boolean): AppElements;
export declare function Slot({ id, children, parallelSlots }: {
  id: string;
  children?: React$1.ReactNode;
  parallelSlots?: Readonly<Record<string, React$1.ReactNode>>;
}): import("react/jsx-runtime").JSX.Element | null;
export declare function Children(): React$1.ReactNode;
export declare function ParallelSlot({ name }: {
  name: string;
}): string | number | bigint | boolean | Iterable<React$1.ReactNode> | Promise<React$1.AwaitedReactNode> | React$1.ReactElement<any, string | React$1.JSXElementConstructor<any>> | null;
//#endregion
export { UNMATCHED_SLOT };