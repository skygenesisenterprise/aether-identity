import { AppMiddlewareContext } from "./app-middleware.js";
import { MiddlewareResponseMergeOptions } from "./middleware-response-headers.js";
import { EdgeApiExecutionRuntime } from "./edge-api-runtime.js";
import { RuntimePagesDataKind } from "./pages-route-data-kind.js";
//#region src/server/app-pages-bridge.d.ts
export type PagesEntry = {
  getRuntimePageDataKind?: (url: string, request: Request) => RuntimePagesDataKind;
  handleApiRoute?: (request: Request, url: string, ctx: unknown, trustedRevalidateOrigin: string | undefined, edgeRuntime: EdgeApiExecutionRuntime, initialResponseHeaders?: Headers) => Promise<Response> | Response;
  matchApiRoute?: (url: string, request: Request) => PagesRouteMatch | null;
  matchPageRoute?: (url: string, request: Request) => PagesRouteMatch | null;
  renderPage?: (request: Request, url: string, query: Record<string, unknown>, parsedUrl: unknown, middlewareRequestHeaders?: Headers | null, options?: {
    isDataReq?: boolean;
  }, initialResponseHeaders?: Headers) => Promise<Response> | Response;
};
type PagesRouteMatch = {
  route: {
    isDynamic: boolean;
    pattern: string;
  };
};
type AppRouteMatch = {
  route: {
    isDynamic: boolean;
    pattern: string;
  };
};
type RenderPagesFallbackDependencies = {
  loadPagesEntry: () => Promise<PagesEntry> | PagesEntry;
  buildRequestHeaders: (requestHeaders: Headers, middlewareRequestHeaders: Headers) => Headers | null;
  applyRouteHandlerMiddlewareContext: (response: Response, middlewareContext: AppMiddlewareContext, options?: MiddlewareResponseMergeOptions) => Response;
  /**
   * Returns the `__prerender_bypass` Set-Cookie header emitted by a
   * `draftMode().enable()`/`disable()` call inside middleware, if any. Reading
   * it clears it. Mirrors how App Router route handlers and page renders surface
   * the middleware-enabled draft cookie so the same flow works when the request
   * falls through to a Pages Router route.
   *
   * Note: this closes the draft-mode flow for production (Cloudflare Workers /
   * Node), where middleware runs inline in the same RSC handler context that
   * builds this fallback. In hybrid *dev*, middleware runs in a separate Vite
   * Pages SSR runner and `draftMode()` inside middleware is not yet permitted
   * there (it throws a scope error before any cookie is set), so this getter
   * returns `null` and no cookie is appended. That dev limitation is pre-existing
   * and tracked separately from #1520.
   */
  getDraftModeCookieHeader: () => string | null | undefined;
};
type RenderPagesFallbackOptions = {
  allowRscDocumentFallback?: boolean;
  appRouteMatch?: AppRouteMatch | null;
  isDataRequest?: boolean;
  isRscRequest: boolean;
  initialResponseHeaders?: Headers;
  matchKind?: "dynamic" | "static";
  middlewareContext: AppMiddlewareContext;
  /** Raw (still percent-encoded) Pages route URL; defaults to `url.pathname`. */
  pathname?: string;
  pagesDataRequest?: Request | null;
  request: Request;
  /**
   * The basePath `request.url` still carries. The page renderer receives the
   * URL without it, as in the Pages Router pipeline, so `req.url` and `asPath`
   * leave it out like Next.js.
   */
  requestBasePath?: string;
  /** The shared cache entry answers every host; a request-time render is not stored. */
  sharedAcrossHosts?: boolean;
  url: URL;
};
/**
 * Fallback handler to route App Router requests to the Pages Router when no App Router route matches.
 */
export declare function renderPagesFallback(options: RenderPagesFallbackOptions, dependencies: RenderPagesFallbackDependencies): Promise<Response | null>;
//#endregion