import { NextHeader, NextI18nConfig, NextRedirect, NextRewrite } from "../config/next-config.js";
import { PagesRouteDataKind } from "./pages-route-data-kind.js";
import { HeaderRecord } from "./request-pipeline.js";
//#region src/server/pages-request-pipeline.d.ts
export type PagesRenderOptions = {
  isDataReq?: boolean;
  renderErrorPageOnMiss?: boolean;
  originalUrl?: string;
};
export type FilesystemRoutePhase = "direct" | "beforeFiles" | "afterFiles" | "fallback";
type PageRouteMatch = {
  route: {
    isDynamic: boolean;
    pattern?: string;
    dataKind?: PagesRouteDataKind;
  };
};
/**
 * Whether a filesystem route may serve `requestPathname` from the client
 * build directory. Like Next.js, only a public file or a build asset resolves
 * there: the directory also holds build metadata and private artifacts. A
 * direct GET/HEAD reaches this route only for a public file, since servers
 * answer existing build assets before middleware.
 */
export declare function isServableFilesystemRoute(requestPathname: string, phase: FilesystemRoutePhase, method: string, publicFiles: ReadonlySet<string>, basePath?: string, assetPathPrefix?: string, pathnameHasBasePath?: boolean): boolean;
export declare function fetchWorkerFilesystemRoute(request: Request, requestPathname: string, phase: FilesystemRoutePhase, fetchAsset: (request: Request) => Promise<Response>, publicFiles: ReadonlySet<string>, basePath?: string, assetPathPrefix?: string, pathnameHasBasePath?: boolean): Promise<Response | false>;
export type MiddlewareResult = {
  continue: boolean;
  /** The pathname matches middleware, irrespective of request `has`/`missing` conditions. */
  pathnameEligible?: boolean;
  redirectUrl?: string;
  redirectStatus?: number;
  rewriteUrl?: string;
  /** False when a same-origin rewrite target was outside the basePath. */
  rewriteHadBasePath?: boolean;
  rewriteStatus?: number;
  status?: number;
  responseHeaders?: Iterable<[string, string]>;
  response?: Response;
  waitUntilPromises?: Promise<unknown>[];
};
export type PagesPipelineDeps = {
  assetPrefix?: string;
  basePath: string;
  trailingSlash: boolean;
  /** next.config `skipTrailingSlashRedirect`: serve both slash forms without a 308. */
  skipTrailingSlashRedirect?: boolean;
  i18nConfig: NextI18nConfig | null;
  configRedirects: NextRedirect[];
  configRewrites: {
    beforeFiles: NextRewrite[];
    afterFiles: NextRewrite[];
    fallback: NextRewrite[];
  };
  configHeaders: NextHeader[];
  hadBasePath: boolean;
  isDataReq: boolean;
  isDataRequest: boolean;
  hasMiddleware: boolean;
  ctx?: unknown;
  /** False when routing and middleware run outside the shared response stage. */
  recordCacheability?: boolean;
  rawSearch?: string;
  configMatchPathname?: string;
  /**
   * `shouldRestoreLocaleRootTrailingSlash` for the raw request pathname
   * (basePath included), which the basePath-stripped request no longer shows.
   */
  restoreLocaleRootTrailingSlash?: boolean;
  /**
   * Validate an on-demand revalidation credential using the runtime's
   * authoritative build secret. Production adapters must inject the verifier
   * exported by the generated server entry so this early middleware decision
   * uses the same baked secret as the eventual page renderer.
   */
  authorizeOnDemandRevalidate?: (headerValue: string | null) => boolean;
  matchPageRoute?: ((pathname: string, request: Request) => PageRouteMatch | null) | null;
  /**
   * Return the matching Pages (or hybrid App) API route, if one exists.
   *
   * When supplied, an `/api/*` filesystem miss continues through afterFiles and
   * fallback rewrites instead of being committed to the API 404 response.
   */
  matchApiRoute?: ((url: string, request: Request) => PageRouteMatch | null | Promise<PageRouteMatch | null>) | null;
  runMiddleware?: ((request: Request, ctx: unknown, opts: {
    isDataRequest: boolean;
    isStaleDataRequest?: boolean;
    restoreLocaleRootTrailingSlash?: boolean;
  }) => Promise<MiddlewareResult>) | null;
  /** Original URL presented to middleware when URL normalization is disabled. */
  middlewareRequest?: Request;
  /** Stale/malformed data response emitted only if middleware does not handle the request. */
  dataNotFoundResponse?: Response | null;
  renderPage?: ((request: Request, resolvedUrl: string, options?: PagesRenderOptions, stagedHeaders?: Headers) => Promise<Response>) | null;
  handleApi?: ((request: Request, apiUrl: string, ctx: unknown, stagedHeaders: Headers) => Promise<Response>) | null;
  /**
   * `handleApi` installs the staged headers on the handler's `res` before user
   * code runs, as Next.js does, so its response already reflects any header the
   * handler replaced and only middleware's status is applied here.
   * Workers leaves this unset: its response stage strips the inherited cookies
   * so they are not stored, and this merge adds them back.
   */
  handleApiAppliesStagedHeaders?: boolean;
  /**
   * Optional override for proxying external rewrite destinations.
   * When supplied, the pipeline calls this instead of proxyExternalRequest(currentRequest, url).
   * Receives the pipeline's current request (with post-middleware headers applied) and the
   * external target URL. Dev adapters supply this to forward the original Node req body
   * (which is not included in the pipeline's body-less Web Request).
   */
  proxyExternal?: ((currentRequest: Request, externalUrl: string) => Promise<Response>) | null;
  /**
   * Optional filesystem/static-asset probe supplied by each runtime adapter.
   * Called post-middleware (so middleware can intercept/redirect public files) with the
   * resolved basePath-stripped pathname and URL plus the staged middleware response headers.
   * `request` carries the request headers middleware overrode.
   * Node may write directly to `res` and return true; dev/Workers return a Response.
   * Resolves false to continue through rewrites, API routes, and page rendering.
   */
  serveFilesystemRoute?: ((requestPathname: string, stagedHeaders: HeaderRecord, phase: FilesystemRoutePhase, resolvedUrl: string, request: Request,
  /** Whether the resolved pathname is under the basePath, as Next.js checks before serving filesystem items. */
  resolvedPathnameHasBasePath: boolean) => Promise<boolean | Response>) | null;
};
/**
 * Wrap an adapter's `runMiddleware` callback so middleware receives the original
 * (pre-basePath-stripping) URL. Adapters strip the basePath before handing the
 * request to `runPagesRequest`, but Next.js passes the un-stripped URL to the
 * middleware adapter so `request.nextUrl.basePath` reflects whether the URL
 * actually had the basePath prefix. Requests outside the basePath
 * (`hadBasePath === false`) are passed through untouched so middleware sees
 * `nextUrl.basePath === ""` and can redirect them into the basePath
 * (see the middleware-base-path e2e test / #1830).
 *
 * Shared by the Node prod server (prod-server.ts) and the generated Pages
 * Router worker entry (deploy.ts) to keep the two adapters in sync.
 */
export declare function wrapMiddlewareWithBasePath(runMiddleware: NonNullable<PagesPipelineDeps["runMiddleware"]>, basePath: string, hadBasePath: boolean): NonNullable<PagesPipelineDeps["runMiddleware"]>;
export type PagesPipelineResult = {
  type: "response";
  response: Response;
  defaultContentType?: string;
} | {
  type: "handled";
} | {
  type: "render";
  resolvedUrl: string;
  renderOptions: PagesRenderOptions | undefined;
  stagedHeaders: HeaderRecord;
  /** Post-middleware request headers — dev adapters apply these to req.headers before SSR. */
  requestHeaders: Headers;
  middlewareStatus: number | undefined;
  isDataReq: boolean;
} | {
  type: "api";
  apiUrl: string;
  /** True only when next.config rewrites changed API resolution. */
  configRewriteFired: boolean;
  stagedHeaders: HeaderRecord;
  /** Post-middleware request headers — dev adapters apply these to req.headers before API handler. */
  requestHeaders: Headers;
  middlewareStatus: number | undefined;
} | {
  type: "next";
};
/**
 * Run the Pages Router request pipeline.
 *
 * ASSUMPTION: request already has internal headers filtered and basePath stripped.
 * The adapter is responsible for that pre-processing before calling runPagesRequest.
 * The adapter also handles: open-redirect guard, _next/static 404, image optimization,
 * _next/data normalization and classification: adapters must rewrite the data
 * URL to its page pathname and set `isDataReq` (the source of truth here), Node
 * decode/normalize/400, public-file serving.
 * runPagesRequest receives a "clean" request with basePath-stripped URL.
 */
export declare function runPagesRequest(request: Request, deps: PagesPipelineDeps): Promise<PagesPipelineResult>;
//#endregion