import { NextI18nConfig } from "../config/next-config.js";
import { ExecutionContextLike } from "../shims/request-context.js";
import { NextRequest } from "../shims/server.js";
import { FrameworkSpan } from "./framework-tracer.js";
import { CachedRouteValue } from "../shims/cache-handler.js";
import { IsrWritePolicy } from "./isr-cache.js";
import { HeadersAccessPhase } from "../shims/internal/headers-state.js";
import "../shims/headers.js";
import { RouteHandlerMiddlewareContext } from "./app-route-handler-response.js";
import { AppRouteHandlerModule } from "./app-route-handler-policy.js";
//#region src/server/app-route-handler-execution.d.ts
export type AppRouteParams = Record<string, string | string[]>;
export type AppRouteDynamicUsageFn = () => boolean;
export type MarkAppRouteDynamicUsageFn = () => void;
/**
 * Route handler context.
 *
 * `params` is `null` for non-dynamic routes (no `[param]` segments) so that
 * user code like `params ? await params : null` resolves to `null`, matching
 * Next.js behavior. For dynamic routes it's a thenable that resolves to the
 * matched params object.
 *
 * See: test/e2e/app-dir/app-routes/app-custom-routes.test.ts in Next.js for
 * the authoritative assertion (`expect(meta.params).toEqual(null)`).
 */
export type AppRouteHandlerFunction = (request: NextRequest, context: {
  params: AppRouteParams | null;
}) => Response | Promise<Response>;
export type RouteHandlerCacheSetter = (key: string, data: CachedRouteValue, policy: IsrWritePolicy) => Promise<void>;
type AppRouteErrorReporter = (error: unknown, request: {
  path: string;
  method: string;
  headers: Record<string, string>;
}, route: {
  routerKind: "App Router";
  routePath: string;
  routeType: "route";
  revalidateReason: "on-demand" | "stale" | undefined;
}) => void | Promise<void>;
export type AppRouteDebugLogger = (event: string, detail: string) => void;
type RunAppRouteHandlerOptions = {
  basePath?: string;
  consumeDynamicUsage: AppRouteDynamicUsageFn;
  draftModeSecret?: string;
  dynamicConfig?: string;
  handlerFn: AppRouteHandlerFunction;
  i18n?: NextI18nConfig | null;
  isDraftMode?: boolean;
  trailingSlash?: boolean;
  skipTrailingSlashRedirect?: boolean;
  markDynamicUsage: MarkAppRouteDynamicUsageFn;
  middlewareRequestHeaders?: Headers | null;
  /**
   * `null` for non-dynamic routes. Passed through to the handler context
   * unchanged — callers are expected to compute this from `route.isDynamic`.
   */
  params: AppRouteParams | null;
  request: Request;
  /** Host signal for the client connection; only the foreground request has one. */
  requestSignal?: AbortSignal;
  routePattern?: string;
  setHeadersAccessPhase?: (phase: HeadersAccessPhase) => HeadersAccessPhase;
};
type RunAppRouteHandlerResult = {
  didAccessDynamicRequest: () => boolean;
  dynamicUsedInHandler: boolean;
  response: Response;
};
type CompletedAppRouteHandlerResponse = {
  completed: boolean;
  response: Response;
};
export declare function completeAppRouteHandlerResponse(response: Response): Promise<CompletedAppRouteHandlerResponse>;
export declare function applyDraftModeCachePolicy(response: Response, isDraftMode: boolean): Response;
type ExecuteAppRouteHandlerOptions = {
  buildPageCacheTags: (pathname: string, extraTags: string[]) => string[];
  bypassSharedCache?: boolean;
  clearRequestContext: () => void;
  cleanPathname: string;
  executionContext: ExecutionContextLike | null;
  getAndClearPendingCookies: () => string[];
  getCollectedFetchTags: () => string[];
  getActiveDraftModeState?: () => boolean | null;
  getDraftModeCookieHeader: () => string | null | undefined;
  handler: AppRouteHandlerModule;
  isAutoHead: boolean;
  initialDraftModeCookie?: string | null;
  isDraftMode?: boolean;
  isProduction: boolean;
  /** An existing entry may require foreground regeneration after hard expiry. */
  isRevalidation?: boolean;
  isrDebug?: AppRouteDebugLogger;
  isrRouteKey: (pathname: string) => string;
  isrSet: RouteHandlerCacheSetter;
  method: string;
  middlewareContext: RouteHandlerMiddlewareContext;
  reportRequestError: AppRouteErrorReporter;
  expireSeconds?: number;
  revalidateSeconds: number | null;
  revalidateReason?: "on-demand" | "stale";
  routePattern: string;
  setHeadersAccessPhase: (phase: HeadersAccessPhase) => HeadersAccessPhase;
} & RunAppRouteHandlerOptions;
export declare function runAppRouteHandler(options: RunAppRouteHandlerOptions): Promise<RunAppRouteHandlerResult>;
export declare function executeAppRouteHandler(options: ExecuteAppRouteHandlerOptions): Promise<Response>;
export declare function traceAppRouteHandlerExecution<T>(routePattern: string, callback: (span: FrameworkSpan) => T): T;
//#endregion