import { AppRoute } from "../routing/app-route-graph.js";
import { Rollup } from "vite";
import { RscPluginManager } from "@vitejs/plugin-rsc";
//#region src/build/action-owner-manifest.d.ts
type ActionOwnerRoute = Pick<AppRoute, "errorPath" | "errorPaths" | "forbiddenPath" | "forbiddenPaths" | "layoutErrorPaths" | "layouts" | "loadingPath" | "loadingPaths" | "notFoundPath" | "notFoundPaths" | "pagePath" | "parallelSlots" | "pattern" | "segmentForbiddenPaths" | "segmentNotFoundPaths" | "segmentUnauthorizedPaths" | "siblingIntercepts" | "templates" | "unauthorizedPath" | "unauthorizedPaths">;
export type ActionOwnerRouteReachability = Map<string, {
  clientReferenceImportIds: Set<string>;
  serverReferenceIds: Set<string>;
}>;
type ActionOwnerModuleInfo = Pick<Rollup.ModuleInfo, "dynamicallyImportedIds" | "importedIds">;
type ActionOwnerReferenceMaps = {
  clientReferenceMetaMap: RscPluginManager["clientReferenceMetaMap"];
  serverReferenceMetaMap: RscPluginManager["serverReferences"]["metaMap"];
};
export declare function actionOwnerRouteEntryIds(route: ActionOwnerRoute): string[];
export declare function collectReachableActionReferences(options: {
  canonicalizeModuleId?: (id: string) => string;
  getModuleInfo: (id: string) => ActionOwnerModuleInfo | null;
  roots: readonly string[];
} & ActionOwnerReferenceMaps): {
  clientReferenceImportIds: Set<string>;
  serverReferenceIds: Set<string>;
};
export declare function collectRscActionReachability(options: {
  canonicalizeModuleId?: (id: string) => string;
  getModuleInfo: (id: string) => ActionOwnerModuleInfo | null;
  routes: readonly ActionOwnerRoute[];
  sharedRoots?: readonly string[];
} & ActionOwnerReferenceMaps): ActionOwnerRouteReachability;
export declare function resolveClientReferenceImportIds(options: {
  canonicalizeModuleId?: (id: string) => string;
  resolveId: (id: string) => Promise<string | null>;
  routeReachability: ActionOwnerRouteReachability;
}): Promise<void>;
export declare function addClientActionReachability(options: {
  canonicalizeModuleId?: (id: string) => string;
  getModuleInfo: (id: string) => ActionOwnerModuleInfo | null;
  routeReachability: ActionOwnerRouteReachability;
} & ActionOwnerReferenceMaps): void;
export declare function buildActionOwnerManifest(routeReachability: ActionOwnerRouteReachability): Record<string, string[]>;
//#endregion