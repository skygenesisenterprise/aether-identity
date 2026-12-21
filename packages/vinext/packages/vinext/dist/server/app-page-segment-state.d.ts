import { AppPageParams } from "./app-page-boundary.js";
//#region src/server/app-page-segment-state.d.ts
export declare const APP_PAGE_SEGMENT_KEY = "__PAGE__";
export declare const APP_PAGE_DEFAULT_SEGMENT_KEY = "__DEFAULT__";
export declare function isAppPageRouteGroupSegment(segment: string): boolean;
export declare function canonicalizeAppPageParams(params: AppPageParams): void;
/**
 * Rebinds segment state keys and BFCache identities resolved with one set of
 * params to another. Keys are JSON arrays of segment keys, nested to any
 * depth, so each whole segment key is compared with the param tokens
 * `resolveSingleSegmentStateKey` produced for the learned params; only those
 * whose value differs are replaced. Returns null when no token changes.
 */
export declare function createAppPageSegmentStateKeyRebinder(fromParams: AppPageParams, toParams: AppPageParams): ((stateKey: string) => string) | null;
export declare function resolveAppPageChildSegments(routeSegments: readonly string[], treePosition: number, params: AppPageParams): string[];
export declare function resolveAppPageSegmentStateKey(routeSegments: readonly string[], treePosition: number, params: AppPageParams): string;
/**
 * A branch segment already resolved by route matching: the interception marker
 * is split off and the param map that binds the segment is chosen. Downstream
 * layers serialise these; they never reparse filesystem interception syntax.
 */
export type AppPageSemanticSegment = Readonly<{
  /** Interception marker this segment carries, or null when it is a plain segment. */
  marker: string | null;
  /** Whether the route's matched params or the slot's own params bind the segment. */
  paramSource: "route" | "slot";
  /** Segment name with any interception marker removed. */
  segment: string;
}>;
export declare function resolveAppPageSemanticSegmentStateKey(semanticSegment: AppPageSemanticSegment, params: AppPageParams): string;
export declare function resolveAppPageRouteStateKey(routeSegments: readonly string[], params: AppPageParams): string;
export declare function resolveAppPagePatternStateKey(patternParts: readonly string[], params: AppPageParams): string;
export declare function resolveAppPageTemplateStateKey(routeSegments: readonly string[], treePosition: number, params: AppPageParams): string;
//#endregion