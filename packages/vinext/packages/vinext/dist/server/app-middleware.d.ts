import { NextI18nConfig } from "../config/next-config.js";
import { MiddlewareModule } from "./middleware-runtime.js";
import { FLIGHT_HEADERS } from "./headers.js";
//#region src/server/app-middleware.d.ts
export type AppMiddlewareContext = {
  headers: Headers | null;
  requestHeaders: Headers | null;
  status: number | null;
};
export type ApplyAppMiddlewareOptions = {
  basePath?: string;
  cleanPathname: string;
  context: AppMiddlewareContext;
  hadBasePath?: boolean;
  i18nConfig?: NextI18nConfig | null;
  /**
   * Whether the inbound request was recognized as a `_next/data` fetch from
   * trusted URL normalization before internal headers were stripped.
   */
  isDataRequest?: boolean;
  filePath?: string;
  isProxy: boolean;
  /** Request URL for external proxying, retaining internal transport query params. */
  externalRewriteRequest?: Request;
  /** An App Router-created body branch dedicated to middleware. */
  middlewareRequest?: Request;
  module: MiddlewareModule;
  request: Request;
  /** Forwarded to `executeMiddleware`. */
  restoreLocaleRootTrailingSlash?: boolean;
  validateExternalRewriteRequest?: () => Promise<Response | null>;
  /**
   * Forwarded to `executeMiddleware` so the NextRequest exposes a NextURL with
   * the configured trailingSlash policy. This is what makes
   * `NextResponse.redirect(request.nextUrl)` emit a Location that honours
   * `trailingSlash`.
   */
  trailingSlash?: boolean;
  /** next.config `skipTrailingSlashRedirect`, forwarded to `executeMiddleware`. */
  skipTrailingSlashRedirect?: boolean;
};
export type ApplyAppMiddlewareResult = {
  kind: "continue";
  cleanPathname: string;
  /** Present on real middleware results; optional for older generated callers. */
  matched?: boolean;
  /** True when this pathname can match middleware for some request context. */
  pathnameEligible?: boolean;
  rewritten: boolean;
  /** False when a same-origin rewrite target was outside the basePath. */
  rewriteHadBasePath?: boolean;
  search: string | null;
} | {
  kind: "response";
  /**
   * True when `response` proxies a middleware external rewrite. It carries
   * middleware's headers, and the caller still stages next.config headers
   * beneath them.
   */
  externalRewrite?: boolean;
  /** Present on real middleware results; optional for older generated callers. */
  matched?: boolean;
  /** True when this pathname can match middleware for some request context. */
  pathnameEligible?: boolean;
  response: Response;
};
export declare function isExternalMiddlewareRewrite(rewriteUrl: string, request: Request): boolean;
/**
 * The request an external rewrite forwards after middleware ran: the complete
 * middleware request-header override, so deleted credentials stay deleted.
 * Flight headers come from the original request, matching Next.js, which
 * treats them as non-overridable.
 */
export declare function requestWithMiddlewareContextHeaders(request: Request, context: AppMiddlewareContext): Request;
export declare function proxyExternalMiddlewareRewrite(request: Request, rewriteUrl: string, context: AppMiddlewareContext): Promise<Response>;
export declare function applyAppMiddleware(options: ApplyAppMiddlewareOptions): Promise<ApplyAppMiddlewareResult>;
//#endregion
export { FLIGHT_HEADERS };