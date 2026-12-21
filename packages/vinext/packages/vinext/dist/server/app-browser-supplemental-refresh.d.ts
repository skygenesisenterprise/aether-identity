import { BrowserRouteManifest, BrowserRouteManifestInterception } from "../routing/browser-route-manifest.js";
import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { AppRouterState } from "./app-browser-state.js";
//#region src/server/app-browser-supplemental-refresh.d.ts
export type SupplementalRefreshDegradedReason = "aborted" | "failed" | "timeout";
export type SupplementalRefreshResult<T> = {
  degraded: false;
  value: Awaited<T>;
} | {
  degraded: true;
  reason: SupplementalRefreshDegradedReason;
  value: Awaited<T>;
};
export declare class SupplementalRefreshError extends Error {
  readonly reason: SupplementalRefreshDegradedReason;
  constructor(reason: SupplementalRefreshDegradedReason);
}
export declare function requireCompleteSupplementalRefresh<T>(result: SupplementalRefreshResult<T>): Awaited<T>;
export declare function resolveServerActionSupplementalRefresh<T>(result: SupplementalRefreshResult<T>, currentValue: Awaited<T>): {
  retry: boolean;
  value: Awaited<T>;
};
export type SupplementalRefreshHandle = {
  finish(): void;
  signal: AbortSignal;
};
export declare function mergeRefreshedParallelSlot(currentElements: AppElements, refreshedElements: AppElements): AppElements;
export declare function resolvePersistedSourcePageRefreshes(options: {
  activeRoutePaths?: readonly string[];
  basePath: string;
  refreshUrl: URL;
  state: Pick<AppRouterState, "previousNextUrl" | "slotBindings">;
}): string[];
export type PersistedRefreshInterception = {
  interception: BrowserRouteManifestInterception;
  interceptionContext: string;
  targetPathname: string;
};
export declare function resolvePersistedRefreshInterceptions(options: {
  basePath: string;
  refreshUrl: URL;
  requestInterceptionContext: string | null;
  routeManifest: BrowserRouteManifest | null;
  state: Pick<AppRouterState, "interception" | "slotBindings">;
}): PersistedRefreshInterception[];
export declare function createSupplementalRefreshCoordinator(): {
  abortAll(): void;
  begin(options: {
    activeNavigationId: number;
    startedNavigationId: number;
  }): SupplementalRefreshHandle;
};
export declare function resolveSupplementalRefreshes<T>(options: {
  merge: (current: Awaited<T>, supplemental: Awaited<T>) => Awaited<T>;
  primary: Promise<T>;
  signal: AbortSignal;
  supplemental: ReadonlyArray<(signal: AbortSignal) => Promise<T>>;
  timeoutMs?: number;
}): Promise<SupplementalRefreshResult<T>>;
//#endregion