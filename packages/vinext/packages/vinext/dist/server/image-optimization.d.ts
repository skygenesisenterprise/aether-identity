import { LocalPattern } from "./image-local-patterns.js";
//#region src/server/image-optimization.d.ts
/** The pathname that triggers image optimization (matches Next.js). */
export declare const IMAGE_OPTIMIZATION_PATH = "/_next/image";
/**
 * Vinext-prefixed alias for the image optimization endpoint. Accepted
 * alongside IMAGE_OPTIMIZATION_PATH so apps that wire image URLs to the
 * vinext-prefixed path continue to work; emit IMAGE_OPTIMIZATION_PATH
 * for any newly generated URLs.
 */
export declare const VINEXT_IMAGE_OPTIMIZATION_PATH = "/_vinext/image";
/**
 * Returns true when `pathname` is either supported image optimization
 * endpoint.
 *
 * A single trailing slash is accepted (`/_next/image/`): with
 * `trailingSlash: true`, Next.js 308-redirects `/_next/image?url=...` to
 * `/_next/image/?url=...` and then serves the slashed form — its route
 * matching strips a trailing slash before matching internal paths (see
 * getItem in packages/next/src/server/lib/router-utils/filesystem.ts).
 * Rejecting the slashed form 404'd every dev-mode next/image request under
 * `trailingSlash: true`.
 */
export declare function isImageOptimizationPath(pathname: string): boolean;
/**
 * Image security configuration from next.config.js `images` section.
 * Controls SVG handling and security headers for the image endpoint.
 */
export type ImageConfig = {
  /** Allowed device widths. Defaults to Next.js device sizes. */
  deviceSizes?: number[];
  /** Allowed fixed-image widths. Defaults to Next.js image sizes. */
  imageSizes?: number[];
  /**
   * Allowed output qualities. When set, only the listed qualities are
   * accepted, as in Next.js. When unset, any quality from 1-100 is accepted.
   *
   * Intentional divergence from Next.js 16, which defaults this to `[75]`:
   * vinext keeps the Next.js 14/15 behaviour for an unset list so apps that
   * adopt vinext from those versions and pass `quality={N}` keep working
   * instead of getting 400s. Apps opt into Next.js 16's strict list by
   * configuring `images.qualities`.
   */
  qualities?: number[];
  /**
   * Local sources the endpoint may serve, resolved like Next.js: an app list
   * gains the static-import pattern, and an unset list becomes
   * DEFAULT_LOCAL_PATTERNS when checked.
   */
  localPatterns?: LocalPattern[];
  /** Allow SVG through the image optimization endpoint. Default: false. */
  dangerouslyAllowSVG?: boolean;
  /**
   * Allow image optimization for hostnames that resolve to private IP addresses.
   * Default: false.
   *
   * Note: This field is currently reserved for future server-side remote-image
   * fetching. vinext's image optimization endpoint only serves local files, so
   * there is no active server-side SSRF vector — the flag is consumed client-side
   * via the image shim instead.
   */
  dangerouslyAllowLocalIP?: boolean;
  /** Content-Disposition header value. Default: "inline". */
  contentDispositionType?: "inline" | "attachment";
  /** Content-Security-Policy header value. Default: "script-src 'none'; frame-src 'none'; sandbox;" */
  contentSecurityPolicy?: string;
  /** Least max-age, in seconds, of an image served as-is. Default: 14400. */
  minimumCacheTTL?: number;
  /**
   * Most bytes of a GIF, PNG or WebP source read for optimization before
   * answering 413. Default: 50000000.
   */
  maximumResponseBody?: number;
};
/**
 * Next.js default device sizes and image sizes.
 * These are the allowed widths for image optimization when no custom
 * config is provided. Matches Next.js defaults exactly.
 */
export declare const DEFAULT_DEVICE_SIZES: number[];
export declare const DEFAULT_IMAGE_SIZES: number[];
export type ParseImageParamsOptions = {
  isDev?: boolean;
  /** `images.localPatterns`; DEFAULT_LOCAL_PATTERNS when unset. */
  localPatterns?: LocalPattern[];
};
export declare function resolveDevImageRedirect(requestUrl: URL, allowedWidths?: number[], allowedQualities?: number[], options?: ParseImageParamsOptions): string | null;
export type ImageOptimizationSignal = {
  /** next.config and middleware response headers to send with the image. */
  middlewareHeaders: Headers;
  /** The request headers after middleware's overrides, when it set any. */
  requestHeaders: Headers | null;
  /** The image query after middleware and rewrites. */
  search: string;
};
/**
 * Mark the App Router's image endpoint response once the request has passed
 * middleware and rewrites. A host that serves images itself (the Node
 * production server) replaces the response with the image; other hosts send
 * the response unchanged. The symbol carries the signal across the built RSC
 * module boundary, so response headers cannot forge it.
 */
export declare function markImageOptimizationSignal(response: Response, signal: ImageOptimizationSignal): Response;
/** Return the signal of a framework-created image endpoint response. */
export declare function readImageOptimizationSignal(response: Response): ImageOptimizationSignal | null;
/**
 * Carry a signal through the response-stage transport, which drops the
 * symbol. The signal rides in the body of the bodiless carrier, with the
 * carrier's status in the token-authenticated marker.
 */
export declare function serializeImageOptimizationSignalForTransport(response: Response, token: string): Response;
/** Restore and consume a signal returned by the trusted response-stage wrapper. */
export declare function restoreImageOptimizationSignalFromTransport(response: Response, token: string): Promise<Response>;
/**
 * Whether a local source's pipeline status carries the file's bytes. A no-body
 * success such as 204 serves no file, which Next.js rejects as an invalid
 * image.
 */
export declare function isImageSourceBodyStatus(status: number): boolean;
/**
 * Body Next.js answers, with a 400, for a local source that yields no image:
 * a missing file, or anything middleware or routing answers in its place.
 */
export declare const INVALID_IMAGE_SOURCE_MESSAGE = "The requested resource isn't a valid image.";
export declare function invalidImageSourceResponse(): Response;
/**
 * Next.js applies this when `images.localPatterns` is unset: every local path,
 * but no query string.
 */
export declare const DEFAULT_LOCAL_PATTERNS: LocalPattern[];
/**
 * Parse and validate image optimization query parameters.
 * Returns null if the request is malformed.
 *
 * Ported from Next.js:
 * test/integration/image-optimizer/test/index.test.ts
 * https://github.com/vercel/next.js/blob/canary/test/integration/image-optimizer/test/index.test.ts
 */
export declare function parseImageParams(url: URL, allowedWidths?: number[], allowedQualities?: number[], options?: ParseImageParamsOptions): {
  imageUrl: string;
  width: number;
  quality: number;
} | null;
/**
 * Negotiate the best output format based on the Accept header.
 * Returns an IANA media type.
 */
export declare function negotiateImageFormat(acceptHeader: string | null): string;
/**
 * Standard Cache-Control header for optimized images.
 * Optimized images are immutable because the URL encodes the transform params.
 */
export declare const IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";
/**
 * Content-Security-Policy for image optimization responses.
 * Blocks script execution and framing to prevent XSS via SVG or other
 * active content that might be served through the image endpoint.
 * Matches Next.js default: script-src 'none'; frame-src 'none'; sandbox;
 */
export declare const IMAGE_CONTENT_SECURITY_POLICY = "script-src 'none'; frame-src 'none'; sandbox;";
/** Next.js's 400 body for a source whose type it does not serve, such as SVG. */
export declare const IMAGE_TYPE_NOT_ALLOWED_MESSAGE = "\"url\" parameter is valid but image type is not allowed";
/** The image type Next.js detects from a source's first bytes, or null. */
export declare function sniffImageContentType(bytes: Uint8Array): string | null;
/**
 * Check if a Content-Type header value is a safe image type.
 * Returns false for SVG (unless dangerouslyAllowSVG is true), HTML, or any non-image type.
 */
export declare function isSafeImageContentType(contentType: string | null, dangerouslyAllowSVG?: boolean): boolean;
/**
 * Cache state for a successful image response, sent as both `X-Nextjs-Cache`
 * and `X-Vinext-Cache`.
 *
 * Next.js keeps optimized images in an image cache and labels each 200 with
 * where the bytes came from: `MISS` when the optimizer ran for this request,
 * `HIT` or `STALE` when the cache served them. vinext has no image cache on any
 * runtime, so every successful response is transformed (or passed through) from
 * the source for the request that receives it. Next.js behaves the same way
 * when its image cache is disabled (`images.maximumDiskCacheSize: 0`): every
 * 200 is a `MISS`. `HIT` and `STALE` need a cache of optimized images.
 *
 * Next.js sets the header after its ETag check, so a 304 and error responses
 * go out without it. Only full image responses carry either header here too.
 */
export declare const IMAGE_RESPONSE_CACHE_STATE = "MISS";
/**
 * Mark a source the host fetched from its `_next/static` build output, which
 * is served immutably like Next.js' `isStatic` sources. A public file is never
 * marked, whatever its path.
 */
export declare function markImageBuildAsset(response: Response): Response;
/**
 * Next.js's Cache-Control for a source it serves as-is: a build asset stays
 * immutable, and any other source is revalidated after the larger of
 * `images.minimumCacheTTL` and the source's own max-age. Next.js ignores the
 * source's max-age when it falls back after a failed transform, so that
 * fallback passes null.
 */
export declare function sourceImageCacheControl(isBuildAsset: boolean, upstreamCacheControl: string | null, config?: ImageConfig): string;
/**
 * Handlers for image optimization I/O operations.
 * Workers provide these callbacks to adapt their specific bindings.
 */
export type ImageHandlers = {
  /** Fetch the source image from storage (e.g., Cloudflare ASSETS binding). */
  fetchAsset: (path: string, request: Request) => Promise<Response>;
  /** Optional: Transform the image (resize, format, quality). */
  transformImage?: (body: ReadableStream, options: {
    width: number;
    format: string;
    quality: number;
  }) => Promise<Response>;
};
/**
 * Handle image optimization requests.
 *
 * Parses and validates the request, fetches the source image via the provided
 * handlers, optionally transforms it, and returns the response with appropriate
 * cache headers.
 */
export declare function handleImageOptimization(request: Request, handlers: ImageHandlers, allowedWidths?: number[], imageConfig?: ImageConfig): Promise<Response>;
/**
 * A server-side image optimizer: the transform backend that resizes/transcodes
 * a source image. Produced by an adapter factory (e.g. `imagesOptimizer()` from
 * `@vinext/cloudflare/images/images-optimizer`) and registered via
 * {@link setImageOptimizer}.
 */
export type ImageOptimizer = {
  /** Transform the source image (resize, format, quality). */
  transformImage: (body: ReadableStream, options: {
    width: number;
    format: string;
    quality: number;
  }) => Promise<Response>;
};
/**
 * Register the active image optimizer (transform backend). An explicit
 * registration always wins; passing `null` clears it (falling back to
 * unoptimized passthrough).
 *
 * Configure this declaratively via the `images.optimizer` option on the
 * `vinext()` plugin in your `vite.config.ts` rather than calling it directly.
 * On Cloudflare Workers:
 *
 * ```ts
 * import { vinext } from "vinext";
 * import { imagesOptimizer } from "@vinext/cloudflare/images/images-optimizer";
 *
 * export default defineConfig({
 *   plugins: [vinext({ images: { optimizer: imagesOptimizer() } })],
 * });
 * ```
 *
 * The plugin registers the optimizer across every runtime/router entry, so you
 * don't have to wire `env.IMAGES` into a custom worker entry. This setter
 * remains the internal registration target.
 */
export declare function setImageOptimizer(optimizer: ImageOptimizer | null): void;
/** Get the active image optimizer, or `null` when none is configured. */
export declare function getImageOptimizer(): ImageOptimizer | null;
/**
 * Handle an image optimization request using the configured optimizer (if any).
 *
 * This is the single entry point every runtime/router seam (App Router worker,
 * Pages worker, Node prod server) should call: it reads the registered
 * {@link ImageOptimizer} and wires its `transformImage` into
 * {@link handleImageOptimization}, with the caller supplying the runtime's
 * `fetchAsset` (e.g. the Cloudflare `ASSETS` binding, or filesystem reads on
 * Node). When no optimizer is registered, the request is served unoptimized
 * (passthrough) with the same security/cache headers.
 */
export declare function handleConfiguredImageOptimization(request: Request, fetchAsset: (path: string, request: Request) => Promise<Response>, allowedWidths?: number[], imageConfig?: ImageConfig): Promise<Response>;
//#endregion