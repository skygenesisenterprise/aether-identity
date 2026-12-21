import { ExecutionContextLike } from "../shims/request-context.js";
import { AppMiddlewareContext } from "./app-middleware.js";
//#region src/server/app-action-forwarding.d.ts
type ActionOwnerManifest = Readonly<Record<string, readonly string[]>>;
type ForwardServerActionOptions = {
  actionId: string;
  actionOwners: ActionOwnerManifest | null;
  allowedOrigins: string[];
  basePath: string;
  clearRequestContext: () => void;
  currentRoutePattern: string | null;
  dispatch: (request: Request) => Promise<Response>;
  middlewareContext: AppMiddlewareContext;
  request: Request;
};
export declare function areServerActionsOwnedByRoute(actionOwners: ActionOwnerManifest | null, actionIds: readonly string[], currentRoutePattern: string | null): boolean;
/**
 * The execution context a forwarded action re-enters the app handler with.
 * Middleware runs again there, so it keeps the server-owned middleware origin.
 */
export declare function createForwardedActionContext(executionContext: ExecutionContextLike | null | undefined): {
  actionForwarded: true;
} & Partial<ExecutionContextLike>;
export declare function forwardServerActionIfNeeded(options: ForwardServerActionOptions): Promise<Response | null>;
//#endregion