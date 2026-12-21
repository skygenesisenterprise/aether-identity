import { badRequestResponse } from "./http-error-responses.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { isAnimatedImage } from "./image-animation.js";
import { ImageSourceReader, ImageSourceTooLargeError } from "./image-source-reader.js";
import { hasLocalMatch } from "./image-local-patterns.js";
//#region src/server/image-optimization.ts
/**
* Image optimization request handler.
*
* Handles `/_next/image?url=...&w=...&q=...` requests. In production
* on Cloudflare Workers, uses the Images binding (`env.IMAGES`) to
* resize and transcode on the fly. On other runtimes (Node.js dev/prod
* server), serves the original file as a passthrough with appropriate
* Cache-Control headers.
*
* Format negotiation: inspects the `Accept` header and serves AVIF, WebP,
* or JPEG depending on client support.
*
* Security: All image responses include Content-Security-Policy and
* X-Content-Type-Options headers to prevent XSS via SVG or Content-Type
* spoofing. SVG content is blocked by default (following Next.js behavior).
* When `dangerouslyAllowSVG` is enabled in next.config.js, SVGs are served
* as-is (no transformation) with security headers applied.
*
* Like Next.js, formats it does not optimize (SVG, ICO, ICNS, BMP, JPEG XL,
* HEIC) and animated images are served as-is too.
*/
/** The pathname that triggers image optimization (matches Next.js). */
const IMAGE_OPTIMIZATION_PATH = "/_next/image";
/**
* Vinext-prefixed alias for the image optimization endpoint. Accepted
* alongside IMAGE_OPTIMIZATION_PATH so apps that wire image URLs to the
* vinext-prefixed path continue to work; emit IMAGE_OPTIMIZATION_PATH
* for any newly generated URLs.
*/
const VINEXT_IMAGE_OPTIMIZATION_PATH = "/_vinext/image";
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
function isImageOptimizationPath(pathname) {
	if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
	return pathname === "/_next/image" || pathname === "/_vinext/image";
}
/**
* Next.js default device sizes and image sizes.
* These are the allowed widths for image optimization when no custom
* config is provided. Matches Next.js defaults exactly.
*/
const DEFAULT_DEVICE_SIZES = [
	640,
	750,
	828,
	1080,
	1200,
	1920,
	2048,
	3840
];
const DEFAULT_IMAGE_SIZES = [
	32,
	48,
	64,
	96,
	128,
	256,
	384
];
const DEV_BLUR_MAX_WIDTH = 8;
const DEV_BLUR_QUALITY = 70;
function resolveDevImageRedirect(requestUrl, allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES], allowedQualities, options = { isDev: true }) {
	const params = parseImageParams(requestUrl, allowedWidths, allowedQualities, options);
	if (!params) return null;
	if (params.imageUrl.startsWith("/@") || params.imageUrl.startsWith("/__vite") || params.imageUrl.startsWith("/node_modules")) return null;
	const resolved = new URL(params.imageUrl, requestUrl.origin);
	if (resolved.origin !== requestUrl.origin) return null;
	return resolved.pathname + resolved.search;
}
const IMAGE_OPTIMIZATION_SIGNAL = Symbol.for("vinext.image-optimization-signal");
/**
* Mark the App Router's image endpoint response once the request has passed
* middleware and rewrites. A host that serves images itself (the Node
* production server) replaces the response with the image; other hosts send
* the response unchanged. The symbol carries the signal across the built RSC
* module boundary, so response headers cannot forge it.
*/
function markImageOptimizationSignal(response, signal) {
	Object.defineProperty(response, IMAGE_OPTIMIZATION_SIGNAL, { value: signal });
	return response;
}
/** Return the signal of a framework-created image endpoint response. */
function readImageOptimizationSignal(response) {
	const signal = Reflect.get(response, IMAGE_OPTIMIZATION_SIGNAL);
	if (typeof signal !== "object" || signal === null) return null;
	const { middlewareHeaders, requestHeaders, search } = signal;
	return middlewareHeaders instanceof Headers && (requestHeaders === null || requestHeaders instanceof Headers) && typeof search === "string" ? {
		middlewareHeaders,
		requestHeaders,
		search
	} : null;
}
const IMAGE_OPTIMIZATION_SIGNAL_TRANSPORT_HEADER = "x-vinext-stage-image-optimization";
function isHeaderEntries(value) {
	return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string");
}
/**
* Carry a signal through the response-stage transport, which drops the
* symbol. The signal rides in the body of the bodiless carrier, with the
* carrier's status in the token-authenticated marker.
*/
function serializeImageOptimizationSignalForTransport(response, token) {
	const signal = readImageOptimizationSignal(response);
	if (signal === null) return response;
	const headers = new Headers(response.headers);
	headers.set(IMAGE_OPTIMIZATION_SIGNAL_TRANSPORT_HEADER, `${token}:${response.status}`);
	return new Response(JSON.stringify({
		middlewareHeaders: [...signal.middlewareHeaders],
		requestHeaders: signal.requestHeaders ? [...signal.requestHeaders] : null,
		search: signal.search
	}), { headers });
}
/** Restore and consume a signal returned by the trusted response-stage wrapper. */
async function restoreImageOptimizationSignalFromTransport(response, token) {
	const marker = response.headers.get(IMAGE_OPTIMIZATION_SIGNAL_TRANSPORT_HEADER);
	if (marker === null || response.status < 200 || response.status > 599) return response;
	const headers = new Headers(response.headers);
	headers.delete(IMAGE_OPTIMIZATION_SIGNAL_TRANSPORT_HEADER);
	const prefix = `${token}:`;
	const status = marker.startsWith(prefix) ? Number(marker.slice(prefix.length)) : NaN;
	if (!Number.isInteger(status) || status < 200 || status > 599) {
		const body = response.status === 204 || response.status === 205 || response.status === 304 ? null : response.body;
		return new Response(body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
	}
	const { middlewareHeaders, requestHeaders, search } = JSON.parse(await response.text()) ?? {};
	if (!isHeaderEntries(middlewareHeaders) || requestHeaders !== null && !isHeaderEntries(requestHeaders) || typeof search !== "string") throw new Error("Invalid image optimization signal from the response stage");
	return markImageOptimizationSignal(new Response(null, {
		headers,
		status
	}), {
		middlewareHeaders: new Headers(middlewareHeaders),
		requestHeaders: requestHeaders ? new Headers(requestHeaders) : null,
		search
	});
}
/**
* Whether a local source's pipeline status carries the file's bytes. A no-body
* success such as 204 serves no file, which Next.js rejects as an invalid
* image.
*/
function isImageSourceBodyStatus(status) {
	return status >= 200 && status < 300 && status !== 204 && status !== 205;
}
/**
* Body Next.js answers, with a 400, for a local source that yields no image:
* a missing file, or anything middleware or routing answers in its place.
*/
const INVALID_IMAGE_SOURCE_MESSAGE = "The requested resource isn't a valid image.";
function invalidImageSourceResponse() {
	return new Response(INVALID_IMAGE_SOURCE_MESSAGE, { status: 400 });
}
const RECURSIVE_IMAGE_URL_RE = /\/_(?:next|vinext)\/image(?:$|\/)/;
/**
* Next.js applies this when `images.localPatterns` is unset: every local path,
* but no query string.
*/
const DEFAULT_LOCAL_PATTERNS = [{
	pathname: "**",
	search: ""
}];
/**
* Parse and validate image optimization query parameters.
* Returns null if the request is malformed.
*
* Ported from Next.js:
* test/integration/image-optimizer/test/index.test.ts
* https://github.com/vercel/next.js/blob/canary/test/integration/image-optimizer/test/index.test.ts
*/
function parseImageParams(url, allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES], allowedQualities, options = {}) {
	const allowedParamNames = /* @__PURE__ */ new Set([
		"url",
		"w",
		"q",
		"dpl"
	]);
	for (const name of url.searchParams.keys()) if (!allowedParamNames.has(name) || url.searchParams.getAll(name).length !== 1) return null;
	const imageUrl = url.searchParams.get("url");
	if (!imageUrl) return null;
	if (imageUrl.length > 3072) return null;
	const widthParam = url.searchParams.get("w");
	const qualityParam = url.searchParams.get("q");
	if (!widthParam || !/^[0-9]+$/.test(widthParam)) return null;
	if (!qualityParam || !/^[0-9]+$/.test(qualityParam)) return null;
	const width = Number.parseInt(widthParam, 10);
	const quality = Number.parseInt(qualityParam, 10);
	if (String(width) !== widthParam || String(quality) !== qualityParam) return null;
	const isDevBlurWidth = options.isDev && width <= DEV_BLUR_MAX_WIDTH;
	const isDevBlurQuality = options.isDev && quality === DEV_BLUR_QUALITY;
	if (width <= 0 || !allowedWidths.includes(width) && !isDevBlurWidth) return null;
	if (quality < 1 || quality > 100) return null;
	if (allowedQualities && !allowedQualities.includes(quality) && !isDevBlurQuality) return null;
	const normalizedUrl = imageUrl.replaceAll("\\", "/");
	if (!normalizedUrl.startsWith("/") || normalizedUrl.startsWith("//")) return null;
	try {
		const base = "https://localhost";
		const resolved = new URL(normalizedUrl, base);
		if (resolved.origin !== base) return null;
		if (resolved.pathname.startsWith("//")) return null;
		if (RECURSIVE_IMAGE_URL_RE.test(decodeURIComponent(resolved.pathname))) return null;
		if (!options.isDev && !hasLocalMatch(options.localPatterns ?? DEFAULT_LOCAL_PATTERNS, resolved)) return null;
	} catch {
		return null;
	}
	return {
		imageUrl: normalizedUrl,
		width,
		quality
	};
}
/**
* Negotiate the best output format based on the Accept header.
* Returns an IANA media type.
*/
function negotiateImageFormat(acceptHeader) {
	if (!acceptHeader) return "image/jpeg";
	if (acceptHeader.includes("image/avif")) return "image/avif";
	if (acceptHeader.includes("image/webp")) return "image/webp";
	return "image/jpeg";
}
/**
* Standard Cache-Control header for optimized images.
* Optimized images are immutable because the URL encodes the transform params.
*/
const IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** Next.js's default `images.minimumCacheTTL`, in seconds. */
const DEFAULT_MINIMUM_CACHE_TTL = 14400;
/**
* Next.js's default `images.maximumResponseBody`: the most it reads of a
* source before answering 413.
*/
const DEFAULT_MAXIMUM_RESPONSE_BODY = 5e7;
/**
* Content-Security-Policy for image optimization responses.
* Blocks script execution and framing to prevent XSS via SVG or other
* active content that might be served through the image endpoint.
* Matches Next.js default: script-src 'none'; frame-src 'none'; sandbox;
*/
const IMAGE_CONTENT_SECURITY_POLICY = "script-src 'none'; frame-src 'none'; sandbox;";
/**
* Allowlist of Content-Types that are safe to serve from the image endpoint.
* SVG is intentionally excluded — it can contain embedded JavaScript and is
* essentially an XML document, not a safe raster image format.
*/
const SAFE_IMAGE_CONTENT_TYPES = /* @__PURE__ */ new Set([
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"image/avif",
	"image/x-icon",
	"image/vnd.microsoft.icon",
	"image/x-icns",
	"image/bmp",
	"image/tiff",
	"image/jxl",
	"image/heic"
]);
/**
* Formats Next.js serves as-is instead of optimizing (`BYPASS_TYPES` in
* packages/next/src/server/image-optimizer.ts), with ICO's registered name.
*/
const BYPASS_IMAGE_CONTENT_TYPES = /* @__PURE__ */ new Set([
	"image/svg+xml",
	"image/x-icon",
	"image/vnd.microsoft.icon",
	"image/x-icns",
	"image/bmp",
	"image/jxl",
	"image/heic"
]);
/** Formats Next.js serves as-is when animated (`ANIMATABLE_TYPES`). */
const ANIMATABLE_IMAGE_CONTENT_TYPES = /* @__PURE__ */ new Set([
	"image/webp",
	"image/png",
	"image/gif"
]);
/** Next.js's 400 body for a source whose type it does not serve, such as SVG. */
const IMAGE_TYPE_NOT_ALLOWED_MESSAGE = "\"url\" parameter is valid but image type is not allowed";
function imageTypeNotAllowedResponse() {
	return new Response(IMAGE_TYPE_NOT_ALLOWED_MESSAGE, { status: 400 });
}
function imageMediaType(contentType) {
	return contentType?.split(";")[0].trim().toLowerCase() ?? "";
}
/**
* Next.js's image signatures (`detectContentType` in
* packages/next/src/server/image-optimizer.ts); a null byte matches any value.
*/
const IMAGE_SIGNATURES = [
	["image/jpeg", [
		255,
		216,
		255
	]],
	["image/png", [
		137,
		80,
		78,
		71,
		13,
		10,
		26,
		10
	]],
	["image/gif", [
		71,
		73,
		70,
		56
	]],
	["image/webp", [
		82,
		73,
		70,
		70,
		null,
		null,
		null,
		null,
		87,
		69,
		66,
		80
	]],
	["image/svg+xml", [
		60,
		63,
		120,
		109,
		108
	]],
	["image/svg+xml", [
		60,
		115,
		118,
		103
	]],
	["image/avif", [
		null,
		null,
		null,
		null,
		102,
		116,
		121,
		112,
		97,
		118,
		105,
		102
	]],
	["image/x-icon", [
		0,
		0,
		1,
		0
	]],
	["image/x-icns", [
		105,
		99,
		110,
		115
	]],
	["image/tiff", [
		73,
		73,
		42,
		0
	]],
	["image/bmp", [66, 77]],
	["image/jxl", [255, 10]],
	["image/jxl", [
		0,
		0,
		0,
		12,
		74,
		88,
		76,
		32,
		13,
		10,
		135,
		10
	]],
	["image/heic", [
		null,
		null,
		null,
		null,
		102,
		116,
		121,
		112,
		104,
		101,
		105,
		99
	]]
];
const IMAGE_SIGNATURE_LENGTH = 12;
/** The image type Next.js detects from a source's first bytes, or null. */
function sniffImageContentType(bytes) {
	for (const [type, signature] of IMAGE_SIGNATURES) if (signature.every((byte, i) => byte === null || bytes[i] === byte)) return type;
	return null;
}
/**
* Label a source that arrives without an image Content-Type by its first
* bytes, as Next.js types every source. Workers static assets have no type for
* some formats Next.js serves, such as ICNS.
*/
async function withSniffedImageContentType(source) {
	if (!source.ok || !source.body || imageMediaType(source.headers.get("Content-Type")).startsWith("image/")) return source;
	const reader = source.body.getReader();
	const head = [];
	const signature = new Uint8Array(IMAGE_SIGNATURE_LENGTH);
	let length = 0;
	while (length < IMAGE_SIGNATURE_LENGTH) {
		const { done, value } = await reader.read();
		if (done) break;
		head.push(value);
		signature.set(value.subarray(0, IMAGE_SIGNATURE_LENGTH - length), length);
		length += Math.min(value.byteLength, IMAGE_SIGNATURE_LENGTH - length);
	}
	const body = new ReadableStream({
		start(controller) {
			for (const chunk of head) controller.enqueue(chunk);
		},
		async pull(controller) {
			const { done, value } = await reader.read();
			if (done) controller.close();
			else controller.enqueue(value);
		},
		cancel(reason) {
			return reader.cancel(reason);
		}
	});
	const headers = new Headers(source.headers);
	const type = sniffImageContentType(signature.subarray(0, length));
	if (type !== null) headers.set("Content-Type", type);
	return new Response(body, {
		status: source.status,
		statusText: source.statusText,
		headers
	});
}
/**
* Check if a Content-Type header value is a safe image type.
* Returns false for SVG (unless dangerouslyAllowSVG is true), HTML, or any non-image type.
*/
function isSafeImageContentType(contentType, dangerouslyAllowSVG = false) {
	const mediaType = imageMediaType(contentType);
	if (SAFE_IMAGE_CONTENT_TYPES.has(mediaType)) return true;
	if (dangerouslyAllowSVG && mediaType === "image/svg+xml") return true;
	return false;
}
/**
* Apply security headers to an image optimization response.
* These headers are set on every response from the image endpoint,
* regardless of whether the image was transformed or served as-is.
* When an ImageConfig is provided, uses its values for CSP and Content-Disposition.
*/
function setImageSecurityHeaders(headers, config) {
	headers.set("Content-Security-Policy", config?.contentSecurityPolicy ?? "script-src 'none'; frame-src 'none'; sandbox;");
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("Content-Disposition", config?.contentDispositionType === "attachment" ? "attachment" : "inline");
}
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
const IMAGE_RESPONSE_CACHE_STATE = "MISS";
/** Headers shared by every successful image response, transformed or not. */
function setImageResponseHeaders(headers, cacheControl, config) {
	headers.set("Cache-Control", cacheControl);
	headers.set("Vary", "Accept");
	setImageSecurityHeaders(headers, config);
	setCacheStateHeaders(headers, IMAGE_RESPONSE_CACHE_STATE);
}
/** The `s-maxage` or `max-age` of a Cache-Control value, like Next.js' getMaxAge. */
function cacheControlMaxAge(cacheControl) {
	const directives = /* @__PURE__ */ new Map();
	for (const directive of cacheControl?.split(",") ?? []) {
		const [key, value] = directive.trim().split("=", 2);
		directives.set(key.toLowerCase(), value?.toLowerCase());
	}
	let age = directives.get("s-maxage") || directives.get("max-age") || "";
	if (age.startsWith("\"") && age.endsWith("\"")) age = age.slice(1, -1);
	const seconds = Number.parseInt(age, 10);
	return Number.isNaN(seconds) ? 0 : seconds;
}
const IMAGE_BUILD_ASSET = Symbol.for("vinext.imageBuildAsset");
/**
* Mark a source the host fetched from its `_next/static` build output, which
* is served immutably like Next.js' `isStatic` sources. A public file is never
* marked, whatever its path.
*/
function markImageBuildAsset(response) {
	Reflect.set(response, IMAGE_BUILD_ASSET, true);
	return response;
}
function isImageBuildAsset(response) {
	return Reflect.get(response, IMAGE_BUILD_ASSET) === true;
}
/**
* Next.js's Cache-Control for a source it serves as-is: a build asset stays
* immutable, and any other source is revalidated after the larger of
* `images.minimumCacheTTL` and the source's own max-age. Next.js ignores the
* source's max-age when it falls back after a failed transform, so that
* fallback passes null.
*/
function sourceImageCacheControl(isBuildAsset, upstreamCacheControl, config) {
	if (isBuildAsset) return IMAGE_CACHE_CONTROL;
	return `public, max-age=${Math.max(config?.minimumCacheTTL ?? DEFAULT_MINIMUM_CACHE_TTL, cacheControlMaxAge(upstreamCacheControl))}, must-revalidate`;
}
function createPassthroughImageResponse(source, body, cacheControl, config, readLength = null) {
	const headers = new Headers(source.headers);
	setImageResponseHeaders(headers, cacheControl, config);
	if (readLength !== null) headers.set("Content-Length", String(readLength));
	return new Response(body, {
		status: 200,
		headers
	});
}
/** Whether a source's Content-Length is more than `limit` bytes. */
function declaresMoreThan(source, limit) {
	return Number(source.headers.get("Content-Length") ?? NaN) > limit;
}
/** Next.js's 413 for a source larger than `images.maximumResponseBody`. */
function sourceTooLargeResponse() {
	return new Response("\"url\" parameter is valid but internal response is invalid", { status: 413 });
}
/**
* Handle image optimization requests.
*
* Parses and validates the request, fetches the source image via the provided
* handlers, optionally transforms it, and returns the response with appropriate
* cache headers.
*/
async function handleImageOptimization(request, handlers, allowedWidths, imageConfig) {
	const params = parseImageParams(new URL(request.url), allowedWidths, imageConfig?.qualities, { localPatterns: imageConfig?.localPatterns });
	if (!params) return badRequestResponse();
	const { imageUrl, width, quality } = params;
	const fetchedSource = await handlers.fetchAsset(imageUrl, request);
	const isBuildAsset = isImageBuildAsset(fetchedSource);
	const source = await withSniffedImageContentType(fetchedSource);
	if (!source.ok || !source.body) return invalidImageSourceResponse();
	const format = negotiateImageFormat(request.headers.get("Accept"));
	const sourceContentType = source.headers.get("Content-Type");
	if (!isSafeImageContentType(sourceContentType, imageConfig?.dangerouslyAllowSVG)) return imageTypeNotAllowedResponse();
	const sourceMediaType = imageMediaType(sourceContentType);
	const sourceCacheControl = sourceImageCacheControl(isBuildAsset, source.headers.get("Cache-Control"), imageConfig);
	if (BYPASS_IMAGE_CONTENT_TYPES.has(sourceMediaType)) {
		const response = createPassthroughImageResponse(source, source.body, sourceCacheControl, imageConfig);
		if (sourceMediaType === "image/vnd.microsoft.icon") response.headers.set("Content-Type", "image/x-icon");
		return response;
	}
	const limit = imageConfig?.maximumResponseBody ?? DEFAULT_MAXIMUM_RESPONSE_BODY;
	let reader = null;
	if (handlers.transformImage) try {
		let body = source.body;
		if (ANIMATABLE_IMAGE_CONTENT_TYPES.has(sourceMediaType)) {
			if (declaresMoreThan(source, limit)) {
				source.body.cancel().catch(() => {});
				return sourceTooLargeResponse();
			}
			reader = new ImageSourceReader(source.body, limit);
			const animated = await isAnimatedImage(reader);
			let sourceBody = reader.body();
			if (!sourceBody) {
				reader.cancel();
				const refetched = await handlers.fetchAsset(imageUrl, request);
				if (!refetched.ok || !refetched.body) return invalidImageSourceResponse();
				reader = new ImageSourceReader(refetched.body, limit);
				sourceBody = reader.body();
			}
			if (animated) return createPassthroughImageResponse(source, sourceBody, sourceCacheControl, imageConfig, reader.completeLength);
			body = sourceBody;
		}
		const transformed = await handlers.transformImage(body, {
			width,
			format,
			quality
		});
		const headers = new Headers(transformed.headers);
		setImageResponseHeaders(headers, IMAGE_CACHE_CONTROL, imageConfig);
		if (!isSafeImageContentType(headers.get("Content-Type"), imageConfig?.dangerouslyAllowSVG)) headers.set("Content-Type", format);
		return new Response(transformed.body, {
			status: 200,
			headers
		});
	} catch (e) {
		if (e instanceof ImageSourceTooLargeError || reader?.tooLarge) return sourceTooLargeResponse();
		console.error("[vinext] Image optimization error:", e);
	}
	const fallbackCacheControl = handlers.transformImage ? sourceImageCacheControl(isBuildAsset, null, imageConfig) : sourceCacheControl;
	const readLength = reader?.completeLength ?? null;
	try {
		return createPassthroughImageResponse(source, readLength !== null && reader?.body() || source.body, fallbackCacheControl, imageConfig, readLength);
	} catch (e) {
		console.error("[vinext] Image fallback error, refetching source image:", e);
		reader?.cancel();
		const refetchedSource = await withSniffedImageContentType(await handlers.fetchAsset(imageUrl, request));
		if (!refetchedSource.ok || !refetchedSource.body) return invalidImageSourceResponse();
		if (!isSafeImageContentType(refetchedSource.headers.get("Content-Type"), imageConfig?.dangerouslyAllowSVG)) return imageTypeNotAllowedResponse();
		let body = refetchedSource.body;
		if (reader) {
			if (declaresMoreThan(refetchedSource, limit)) {
				body.cancel().catch(() => {});
				return sourceTooLargeResponse();
			}
			body = new ImageSourceReader(body, limit).body();
		}
		return createPassthroughImageResponse(refetchedSource, body, fallbackCacheControl, imageConfig);
	}
}
const _IMAGE_OPTIMIZER_KEY = Symbol.for("vinext.imageOptimizer");
const _gImageOptimizer = globalThis;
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
function setImageOptimizer(optimizer) {
	_gImageOptimizer[_IMAGE_OPTIMIZER_KEY] = optimizer ?? void 0;
}
/** Get the active image optimizer, or `null` when none is configured. */
function getImageOptimizer() {
	return _gImageOptimizer[_IMAGE_OPTIMIZER_KEY] ?? null;
}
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
function handleConfiguredImageOptimization(request, fetchAsset, allowedWidths, imageConfig) {
	const optimizer = getImageOptimizer();
	return handleImageOptimization(request, {
		fetchAsset,
		transformImage: optimizer ? (body, options) => optimizer.transformImage(body, options) : void 0
	}, allowedWidths, imageConfig);
}
//#endregion
export { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, DEFAULT_LOCAL_PATTERNS, IMAGE_CACHE_CONTROL, IMAGE_CONTENT_SECURITY_POLICY, IMAGE_OPTIMIZATION_PATH, IMAGE_RESPONSE_CACHE_STATE, IMAGE_TYPE_NOT_ALLOWED_MESSAGE, INVALID_IMAGE_SOURCE_MESSAGE, VINEXT_IMAGE_OPTIMIZATION_PATH, getImageOptimizer, handleConfiguredImageOptimization, handleImageOptimization, invalidImageSourceResponse, isImageOptimizationPath, isImageSourceBodyStatus, isSafeImageContentType, markImageBuildAsset, markImageOptimizationSignal, negotiateImageFormat, parseImageParams, readImageOptimizationSignal, resolveDevImageRedirect, restoreImageOptimizationSignalFromTransport, serializeImageOptimizationSignalForTransport, setImageOptimizer, sniffImageContentType, sourceImageCacheControl };
