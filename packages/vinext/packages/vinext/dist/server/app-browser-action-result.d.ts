import { OperationLane } from "./operation-token.js";
import { ServerActionResultFacts } from "./navigation-planner.js";
//#region src/server/app-browser-action-result.d.ts
export type AppBrowserServerActionResult<TRoot> = {
  root?: TRoot;
  returnValue?: {
    ok: boolean;
    data: unknown;
  };
};
export type ServerActionRevalidationKind = "dynamicOnly" | "none" | "staticAndDynamic";
type ServerActionInitiationSnapshot<TRouterState> = {
  href: string;
  navigationId: number;
  path: string;
  routerState: TRouterState;
};
/**
 * Structural discriminator: matches on `"returnValue"` or `"root"` keys.
 * This is safe because {@link AppWireElements} keys are prefixed (`route:`,
 * `slot:`, `__route`, etc.) and will never collide with these property names.
 * If the wire format ever adds a `"root"` key, this guard must be updated.
 */
export declare function isServerActionResult<TRoot>(value: unknown): value is AppBrowserServerActionResult<TRoot>;
export declare function shouldClearClientNavigationCachesForServerActionResult<TRoot>(result: AppBrowserServerActionResult<TRoot> | TRoot, revalidation?: ServerActionRevalidationKind): boolean;
export declare function parseServerActionRevalidationHeader(headers: Pick<Headers, "get">): ServerActionRevalidationKind;
export declare function resolveServerActionOperationLane(revalidation: ServerActionRevalidationKind): Extract<OperationLane, "refresh" | "server-action">;
export declare function normalizeServerActionThrownValue(data: unknown, responseStatus: number): Promise<unknown>;
export declare function shouldSyncServerActionHttpFallbackHead<TRoot>(result: AppBrowserServerActionResult<TRoot> | TRoot): boolean;
export declare function readInvalidServerActionResponseError(response: Pick<Response, "headers" | "status" | "text">, hasRedirectLocation: boolean): Promise<Error | null>;
export type ServerActionResultResponseFactsInput = {
  actionRedirectHref: string | null;
  actionRedirectType: string | null;
  clientCompatibilityId: string | null;
  contentTypeHeader: string | null;
  compatibilityIdHeader: string | null;
  currentHref: string;
  origin: string;
  responseUrl: string | null;
};
/**
 * Converts raw browser response data into the narrow facts expected by the
 * navigation planner. This is the single place where redirect-type
 * normalisation and RSC content-type detection happen for server-action
 * compatibility checks.
 */
export declare function createServerActionResultFacts(input: ServerActionResultResponseFactsInput): ServerActionResultFacts;
export declare function shouldScheduleRefreshForDiscardedServerAction(revalidation: ServerActionRevalidationKind): boolean;
export declare function createServerActionInitiationSnapshot<TRouterState>(options: {
  href: string;
  navigationId: number;
  origin?: string;
  routerState: TRouterState;
}): ServerActionInitiationSnapshot<TRouterState>;
type DiscardedServerActionRefreshScheduler = {
  markNavigationSettled(): void;
  markNavigationStart(): void;
  schedule(): void;
};
type DiscardedServerActionRefreshSchedulerOptions = {
  queueTask?: (callback: () => void) => void;
  runRefresh: () => void;
};
export declare function createDiscardedServerActionRefreshScheduler(options: DiscardedServerActionRefreshSchedulerOptions): DiscardedServerActionRefreshScheduler;
//#endregion