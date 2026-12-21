import { GraphVersion, RouteManifest, RouteManifestInterception, RouteManifestLayout, RouteManifestRootBoundary, RouteManifestRoute, RouteManifestSlotBinding } from "./app-route-graph.js";
//#region src/routing/browser-route-manifest.d.ts
export type BrowserRouteManifestRoute = Pick<RouteManifestRoute, "id" | "patternParts" | "isDynamic" | "paramNames" | "rootBoundaryId" | "pageId" | "layoutIds" | "slotIds">;
type BrowserRouteManifestLayout = Pick<RouteManifestLayout, "id" | "patternParts" | "rootBoundaryId">;
type BrowserRouteManifestSlotBinding = Pick<RouteManifestSlotBinding, "id" | "routeId" | "slotId" | "ownerLayoutId" | "state" | "routeSegments" | "slotPatternParts" | "slotParamNames">;
export type BrowserRouteManifestInterception = Pick<RouteManifestInterception, "id" | "sourcePatternParts" | "targetPatternParts" | "slotId" | "ownerLayoutId" | "targetRouteId">;
type BrowserRouteManifestRootBoundary = Pick<RouteManifestRootBoundary, "id" | "treePath">;
/**
 * The part of the RouteManifest the browser navigation runtime reads: the
 * maps and fields the navigation planner, optimistic routing and interception
 * context resolution use.
 */
export type BrowserRouteManifest = {
  graphVersion: GraphVersion;
  segmentGraph: {
    routes: ReadonlyMap<string, BrowserRouteManifestRoute>;
    layouts: ReadonlyMap<string, BrowserRouteManifestLayout>;
    slotBindings: ReadonlyMap<string, BrowserRouteManifestSlotBinding>;
    interceptions: ReadonlyMap<string, BrowserRouteManifestInterception>;
    interceptionsBySlotId: ReadonlyMap<string, readonly BrowserRouteManifestInterception[]>;
    rootBoundaries: ReadonlyMap<string, BrowserRouteManifestRootBoundary>;
  };
};
/**
 * JSON form of `BrowserRouteManifest`. Every map is keyed by its values' `id`,
 * so maps travel as arrays of values in map order. A route omits `id` when it
 * is `route:` plus its pattern, and `interceptionsBySlotId` lists interception
 * ids instead of repeating the interceptions.
 */
export type BrowserRouteManifestWire = {
  graphVersion: string;
  routes: (Omit<BrowserRouteManifestRoute, "id"> & {
    id?: string;
  })[];
  layouts: BrowserRouteManifestLayout[];
  slotBindings: BrowserRouteManifestSlotBinding[];
  interceptions: BrowserRouteManifestInterception[];
  interceptionsBySlotId: [slotId: string, interceptionIds: string[]][];
  rootBoundaries: BrowserRouteManifestRootBoundary[];
};
export declare function toBrowserRouteManifestWire(routeManifest: RouteManifest): BrowserRouteManifestWire;
export declare function decodeBrowserRouteManifest(wire: BrowserRouteManifestWire): BrowserRouteManifest;
//#endregion