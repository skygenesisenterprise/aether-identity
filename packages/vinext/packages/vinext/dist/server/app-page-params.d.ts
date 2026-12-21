import { AppPageParams } from "./app-page-boundary.js";
//#region src/server/app-page-params.d.ts
export declare function getAppPageSegmentParamName(segment: string): string | null;
export declare function resolveAppPageSegmentParams(routeSegments: readonly string[] | null | undefined, treePosition: number, matchedParams: AppPageParams): AppPageParams;
export declare function resolveAppPageBranchParams(branchSegments: readonly string[], treePosition: number, matchedParams: AppPageParams, scopedSegments?: readonly string[]): AppPageParams;
//#endregion