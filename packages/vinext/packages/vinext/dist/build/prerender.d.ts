import { AppRoute } from "../routing/app-route-graph.js";
import { ResolvedNextConfig } from "../config/next-config.js";
import { Route } from "../routing/pages-router.js";
import { MetadataFileRoute } from "../server/metadata-routes.js";
import { readPrerenderSecret } from "./server-manifest.js";
import { Server } from "node:http";
//#region src/build/prerender.d.ts
export type PrerenderResult = {
  /** One entry per route (including skipped/error routes). */
  routes: PrerenderRouteResult[];
  /** Additional generated files that are not represented as route entries. */
  outputFiles?: string[];
};
export type PrerenderRouteResult = {
  /** The route's file-system pattern, e.g. `/blog/:slug`. */
  route: string;
  status: "rendered";
  outputFiles: string[];
  revalidate: number | false;
  expire?: number;
  /** Client-router reuse bound resolved from the prerender's `cacheLife`. */
  stale?: number;
  /**
   * The concrete prerendered URL path, e.g. `/blog/hello-world`.
   * Only present when the route is dynamic and `path` differs from `route`.
   * Omitted for non-dynamic routes where pattern === path.
   */
  path?: string;
  /** Which router produced this route. Used by cache seeding. */
  router: "app" | "pages" | "metadata";
  /** Response headers that must be replayed with the prerendered artifact. */
  headers?: Record<string, string | string[]>;
  /** Original HTTP status for prerendered route responses. */
  responseStatus?: number;
  /** Pages source returned notFound, distinct from the custom 404 document. */
  notFound?: true;
  /** Original Pages redirect props, including client navigation semantics. */
  redirectProps?: object;
  /** Pages locale rendered for this public pathname. */
  locale?: string;
  /** Cache tags collected while rendering this route. */
  tags?: string[];
  /** Raw app-tree segments used to derive App Route implicit tags. */
  routeSegments?: string[];
  /** Set to true when this is a PPR fallback shell. */
  fallback?: boolean;
} | {
  route: string;
  status: "skipped";
  reason: "ssr" | "dynamic" | "no-static-params" | "empty-static-params" | "api" | "internal";
} | {
  route: string;
  status: "error";
  error: string;
  /**
   * Set when the error must fail the build in ALL modes (default included),
   * not just `output: 'export'`. Used for a thrown generateStaticParams /
   * getStaticPaths, which Next.js treats as a fatal build error rather than a
   * silently-skipped route. Refs cloudflare/vinext#1982
   */
  fatal?: true;
};
/** Called after each route is resolved (rendered, skipped, or error). */
type PrerenderProgressCallback = (update: {
  /** Routes completed so far (rendered + skipped + error). */
  completed: number;
  /** Total routes queued for rendering. */
  total: number;
  /** The route URL that just finished. */
  route: string;
  /** Its final status. */
  status: PrerenderRouteResult["status"];
}) => void;
type PrerenderOptions = {
  /**
   * 'default' — prerender static/ISR routes; skip SSR routes
   * 'export'  — same as default but SSR routes are errors
   */
  mode: "default" | "export";
  /** Output directory for generated HTML/RSC files. */
  outDir: string;
  /**
   * Directory where `vinext-prerender.json` is written.
   * Defaults to `outDir` when omitted.
   * Set this when the manifest should land in a different location than the
   * generated HTML/RSC files (e.g. `dist/server/` while HTML goes to `dist/server/prerendered-routes/`).
   */
  manifestDir?: string;
  /** Resolved next.config.js. */
  config: ResolvedNextConfig;
  /**
   * Maximum number of routes rendered in parallel.
   * Defaults to `os.availableParallelism()` capped at 8.
   */
  concurrency?: number;
  /**
   * Called after each route finishes rendering.
   * Use this to display a progress bar in the CLI.
   */
  onProgress?: PrerenderProgressCallback;
  /**
   * When true, skip writing `vinext-prerender.json` at the end of this phase.
   * Use this when the caller (e.g. `runPrerender`) will merge results from
   * multiple phases and write a single unified manifest itself.
   */
  skipManifest?: boolean;
};
type PrerenderPagesOptions = {
  /** Discovered page routes (non-API). */
  routes: Route[];
  /** Discovered API routes. */
  apiRoutes: Route[];
  /** Pages directory path. */
  pagesDir: string;
  /**
   * Absolute path to the pre-built Pages Router server bundle
   * (e.g. `dist/server/entry.js`).
   *
   * Required when not passing `_prodServer`. For hybrid builds,
   * `runPrerender` passes a shared `_prodServer` instead.
   */
  pagesBundlePath?: string;
} & PrerenderOptions;
type PrerenderAppOptions = {
  /** Discovered app routes. */
  routes: AppRoute[];
  /** Discovered file-based metadata routes. Used by static export. */
  metadataRoutes?: readonly MetadataFileRoute[];
  /**
   * Absolute path to the pre-built RSC handler bundle (e.g. `dist/server/index.js`).
   */
  rscBundlePath: string;
  /**
   * Root directory for build metadata and sibling server artifacts. Defaults
   * to the RSC entry's directory for compatibility with standalone callers.
   */
  serverDir?: string;
  /**
   * Root of the complete production build passed to the local prerender
   * server. Defaults to the parent of `serverDir` for standalone callers.
   */
  buildOutDir?: string;
} & PrerenderOptions;
type PrerenderPagesOptionsInternal = PrerenderPagesOptions & {
  _prodServer?: {
    server: Server;
    port: number;
  };
  /**
   * Prerender secret to use when `_prodServer` is provided and `pagesBundlePath`
   * is absent (hybrid builds). Read from `vinext-server.json` by `runPrerender`
   * and passed here so `prerenderPages` does not need to locate the manifest itself.
   */
  _prerenderSecret?: string;
};
type PrerenderAppOptionsInternal = PrerenderAppOptions & {
  _prodServer?: {
    server: Server;
    port: number;
  };
};
/**
 * Reconstruct the RSC payload from a prerender HTML response by parsing the
 * inline bootstrap chunk scripts emitted by createRscEmbedTransform.
 *
 * Returns null when the HTML contains no chunk scripts at all — the caller
 * should fall back to a second handler invocation. This is reachable when
 * middleware short-circuits the App Router pipeline with a custom 200 HTML
 * response that never went through createRscEmbedTransform.
 *
 * Throws on partial or malformed embeds (chunks present but no done marker,
 * tampered chunk JSON, etc.) — those are real vinext-internal regressions.
 *
 * Safe regex usage: scriptSafeJsonStringify (used by createRscEmbedTransform)
 * escapes every '<' that begins "</script" (case-insensitive) in the embedded
 * JSON, preventing false </script> matches.
 */
export declare function extractRscPayloadFromPrerenderedHtml(html: string): Uint8Array | null;
/**
 * Build a URL path from a route pattern and params.
 * "/posts/:id" + { id: "42" } → "/posts/42"
 * "/docs/:slug+" + { slug: ["a", "b"] } → "/docs/a/b"
 *
 * Throws a descriptive error rather than a cryptic `Cannot read properties of
 * undefined` if `params` itself is missing or required keys are absent — the
 * caller (prerenderPages / prerenderApp) catches this and surfaces it as a
 * per-route error result.
 */
export declare function buildUrlFromParams(pattern: string, params: Record<string, string | string[]> | undefined | null): string;
/** Map of route patterns to generateStaticParams functions (or null/undefined). */
export type StaticParamsMap = Record<string, ((opts: {
  params: Record<string, string | string[]>;
}) => Promise<unknown>) | null | undefined>;
/**
 * Resolve the params a route's layouts above its own pattern generate.
 * Handles top-down generateStaticParams resolution for nested dynamic routes.
 *
 * Uses the `staticParamsMap` (pattern → generateStaticParams) exported from
 * the production bundle. As in Next.js, which walks every segment of the
 * route's own loader tree top-down and passes each parent param set to the
 * next generateStaticParams (build/static-paths/app.ts
 * generateRouteStaticParams), every layout of the route contributes, including
 * one at the last dynamic segment when static segments follow it. The layouts
 * at the route's full pattern compose with its page under
 * `staticParamsMap[route.pattern]`, so they're left to the caller. A page or a
 * route group's layout at the same prefix belongs to a sibling route and never
 * supplies params.
 *
 * An App Route handler inherits no layouts: Next.js builds its segments from
 * the route module alone (build/segment-config/app/app-segments.ts
 * collectAppRouteSegments), so it has no parent params. A layout that returns
 * no params passes each parent set through unchanged, as Next.js does outside
 * Cache Components, except under `output: "export"`, where Next.js rejects any
 * generateStaticParams that returns no params (build/static-paths/app.ts
 * callGenerateStaticParams).
 */
export declare function resolveParentParams(childRoute: AppRoute, staticParamsMap: StaticParamsMap, options?: {
  staticExport?: boolean;
}): Promise<Record<string, string | string[]>[]>;
export declare function validateDiscoveredParams(value: unknown, pattern: string, source: "generateStaticParams" | "getStaticPaths"): Record<string, string | string[]>;
/**
 * The param sets of an App route that become concrete paths, following
 * Next.js's buildAppStaticPaths (build/static-paths/app.ts). Unless every set
 * names every pathname param (hadAllParamsGenerated), none is prerendered.
 * Otherwise every set is checked against the route's pathname params
 * (validateParams), and, outside a partial prerender, a set with an empty
 * required value is skipped rather than built into a path with an empty
 * segment. An array, including an optional catch-all's empty one, is never
 * empty in that sense. Under `output: "export"` incomplete sets fail the
 * build instead, as Next.js requires every export path to be generated.
 */
export declare function routeStaticParamSets(route: Pick<AppRoute, "pattern">, paramSets: readonly unknown[], options?: {
  staticExport?: boolean;
}): Record<string, string | string[]>[];
/**
 * The param sets a route's layouts generate, standing in for the route's own
 * when none of the segments at its full pattern has generateStaticParams.
 * Next.js prerenders none of a route's paths unless every set fills every
 * pathname param (build/static-paths/app.ts hadAllParamsGenerated), so
 * incomplete sets leave the route without static params (`null`). Complete
 * sets still go through routeStaticParamSets.
 */
export declare function layoutOnlyParamSets(route: Pick<AppRoute, "params" | "pattern">, parentParamSets: Record<string, string | string[]>[]): Record<string, string | string[]>[] | null;
export declare function localizePagesPath(pathname: string, locale: string | undefined, i18n: ResolvedNextConfig["i18n"]): string;
/**
 * Run the prerender phase for Pages Router.
 *
 * Rendering is done via HTTP through a locally-spawned production server.
 * Works for both plain Node and Cloudflare Workers builds.
 * Route classification uses static file analysis (classifyPagesRoute);
 * getStaticPaths is fetched via a dedicated
 * `/__vinext/prerender/pages-static-paths?pattern=…` endpoint on the server.
 *
 * Returns structured results for every route (rendered, skipped, or error).
 * Writes HTML files to `outDir`. If `manifestDir` is set, writes
 * `vinext-prerender.json` there; otherwise writes it to `outDir`.
 */
export declare function prerenderPages({ routes, apiRoutes, pagesDir, outDir, config, mode, ...options }: PrerenderPagesOptionsInternal): Promise<PrerenderResult>;
/**
 * Run the prerender phase for App Router.
 *
 * Starts a local production server and fetches every static/ISR route via HTTP.
 * Works for both plain Node and Cloudflare Workers builds — the CF Workers bundle
 * (`dist/server/index.js`) is a standard Node-compatible server entry, so no
 * wrangler/miniflare is needed. Writes HTML files, Flight payloads, and
 * `vinext-prerender.json` to `outDir`.
 *
 * If the bundle does not exist, an error is thrown directing the user to run
 * `vite build` first.
 *
 * Speculative static rendering: routes classified as 'unknown' (no explicit
 * config, non-dynamic URL) are attempted with an empty headers/cookies context.
 * If they succeed, they are marked as rendered. If they throw a DynamicUsageError
 * or fail, they are marked as skipped with reason 'dynamic'.
 */
export declare function prerenderApp({ routes, metadataRoutes, outDir, config, mode, rscBundlePath, serverDir, buildOutDir, ...options }: PrerenderAppOptionsInternal): Promise<PrerenderResult>;
/**
 * Write `vinext-prerender.json` to `outDir`.
 *
 * Contains a flat list of route results used during testing and as a seed for
 * ISR cache population at production startup. The `buildId` is included so
 * the seeding function can construct matching cache keys.
 */
export declare function writePrerenderIndex(routes: PrerenderRouteResult[], outDir: string, options?: {
  buildId?: string;
  trailingSlash?: boolean;
}): void;
//#endregion
export { readPrerenderSecret };