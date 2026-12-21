import { NextHeader, NextI18nConfig } from "../config/next-config.js";
import { RequestContext } from "../config/request-context.js";
import { RouteHandlerRuntime } from "./config-headers.js";
//#region src/server/app-rsc-response-finalizer.d.ts
type FinalizeAppRscResponseOptions = {
  basePath: string;
  configHeaders: NextHeader[];
  /**
   * i18n config used to splice the default locale into unprefixed paths
   * before config header matching, so locale-aware `has`/`missing` rules
   * with `:locale` placeholders or `locale: false` overrides still match
   * default-locale URLs (issue #1336, item 4).
   */
  i18nConfig: NextI18nConfig | null;
  /**
   * Whether the root keeps its trailing slash when the default locale is
   * spliced in (`shouldRestoreLocaleRootTrailingSlash` on the raw request).
   */
  restoreLocaleRootTrailingSlash?: boolean;
  /**
   * Original pre-middleware request context.
   * Next.js evaluates config header has/missing conditions against the
   * unmodified incoming request, so callers must pass the snapshot taken
   * before middleware runs.
   */
  requestContext: RequestContext;
  /** Existing response headers that matching next.config rules may replace. */
  overwriteExisting?: ReadonlySet<string> | ((name: string) => boolean);
  /** Response headers emitted by middleware after config matching. */
  middlewareHeaders?: Headers | null;
  /** Whether config matching should update the active cacheability classification. */
  recordCacheability?: boolean;
  /** The runtime of the Route Handler that produced the response, if one did. */
  routeHandlerRuntime?: RouteHandlerRuntime;
};
/** Mark a response whose final target pipeline has already applied config headers. */
export declare function markAppRscResponseConfigHeadersApplied(response: Response): Response;
/** Mark a Server Action redirect that streams its target's render, and so keeps its policy. */
export declare function markStreamedActionRedirectResponse(response: Response): Response;
export declare function isStreamedActionRedirectResponse(response: Response): boolean;
/**
 * Mark a response that a page, Route Handler, Server Action or Pages route
 * produced. Next.js stages next.config headers before application code runs,
 * so the redirects these return carry them. Redirects that routing answers
 * itself (next.config redirects, trailing slash, middleware) go out without.
 */
export declare function markAppRscApplicationResponse(response: Response): Response;
/** Mark a response a Route Handler produced, so its own headers meet config as in Next.js. */
export declare function markAppRscRouteHandlerResponse(response: Response, runtime: RouteHandlerRuntime): Response;
/** Whether a response's final target pipeline has already applied config headers. */
export declare function isAppRscResponseConfigHeadersApplied(response: Response): boolean;
/** Apply only the matching next.config headers for an App Router request. */
export declare function applyAppRscConfigHeaders(headers: Headers, request: Request, options: FinalizeAppRscResponseOptions): Promise<void>;
/**
 * Apply App Router response finalization that must happen outside individual
 * route dispatchers.
 *
 * Called once per request in the outer handler() wrapper, after all route
 * handling, so that every response path (page, route handler, server action,
 * metadata, not-found) gets headers applied consistently.
 *
 * Skips 3xx responses that routing answered itself, as Next.js does not
 * apply config headers to those. A 3xx that application code returned is
 * finalized like any other response.
 */
export declare function finalizeAppRscResponse(response: Response, request: Request, options: FinalizeAppRscResponseOptions): Promise<Response>;
//#endregion