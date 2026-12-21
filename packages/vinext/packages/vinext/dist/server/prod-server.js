import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { isUnknownRecord } from "../utils/record.js";
import { VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SECRET_HEADER, VINEXT_PRERENDER_SPECULATIVE_HEADER } from "../utils/protocol-headers.js";
import { hasBasePath, stripBasePath } from "../utils/base-path.js";
import { VINEXT_PRERENDER_RENDER_ERROR_HEADER, VINEXT_PRERENDER_SPECIAL_ERROR_HEADER } from "./headers.js";
import { notFoundResponse } from "./http-error-responses.js";
import { getRepeatedSlashRedirect, isOpenRedirectShaped, sendRepeatedSlashRedirect } from "./open-redirect.js";
import { readStaticFileSignal } from "./static-file-signal.js";
import { canonicalizeRequestPathname, filterInternalHeaders } from "./request-pipeline.js";
import { ASSET_PREFIX_URL_DIR, assetPrefixPathname, isAbsoluteAssetPrefix } from "../utils/asset-prefix.js";
import { StaticFileCache, contentTypeForPath, etagFromFilenameHash, staticFileCacheControl } from "./static-file-cache.js";
import { normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { resolveRequestHost, resolveRequestProtocol, resolveTrustedForwardedHost, trustProxy, trustedHosts } from "./proxy-trust.js";
import { normalizePath } from "./normalize-path.js";
import { shouldRestoreLocaleRootTrailingSlash } from "./pages-i18n.js";
import { buildNextDataNotFoundResponse, encodeUrlParserIgnoredCharacters, isNextDataPathname, normalizeNextDataPagePathname, parseNextDataPathname, shouldAddTrailingSlashToPagesDataPath, urlParserCreatesPagesDataPath } from "./pages-data-route.js";
import { buildCacheStateHeaders } from "./cache-headers.js";
import { parseHttpDate } from "./http-date.js";
import { evaluateStaticPreconditions } from "./http-conditional.js";
import { setPagesClientAssets } from "./pages-client-assets.js";
import { signalFromNodeResponse } from "./node-response-signal.js";
import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, IMAGE_RESPONSE_CACHE_STATE, IMAGE_TYPE_NOT_ALLOWED_MESSAGE, INVALID_IMAGE_SOURCE_MESSAGE, isImageOptimizationPath, isImageSourceBodyStatus, isSafeImageContentType, parseImageParams, readImageOptimizationSignal, sourceImageCacheControl } from "./image-optimization.js";
import { installSocketErrorBackstop } from "./socket-error-backstop.js";
import { collectInlineCssManifest } from "../build/inline-css.js";
import { readTrustedRevalidationHostname } from "./revalidation-host.js";
import { traceFrameworkRequest } from "./request-tracing.js";
import { mergeHeaders } from "./worker-utils.js";
import { isServableFilesystemRoute, runPagesRequest, wrapMiddlewareWithBasePath } from "./pages-request-pipeline.js";
import { computeClientRuntimeMetadata } from "../utils/client-runtime-metadata.js";
import { readPrerenderSecret, readServerCompress } from "../build/server-manifest.js";
import { readTrustedPrerenderRouteParamsFromHeaders, serializePrerenderRouteParamsHeader } from "./prerender-route-params.js";
import { resolveClientBuildFile } from "./client-build-files.js";
import { closeServerOnTerminationSignals, trackBackgroundWork } from "./prod-server-shutdown.js";
import { registerPrerenderCloudflareLoader } from "../build/prerender-cloudflare-loader.js";
import { negotiateEncoding, parseAcceptedEncodings, selectContentEncoding } from "./accept-encoding.js";
import { COMPRESS_THRESHOLD, hasNoTransform, isCompressibleContentType, parseContentLengthHeader, resolveResponseCompression } from "./response-compression.js";
import { ifRangeAllowsRange, parseByteRange } from "./http-range.js";
import { createRequire } from "node:module";
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Readable, pipeline } from "node:stream";
import zlib from "node:zlib";
import { createServer } from "node:http";
//#region src/server/prod-server.ts
/**
* Production server for vinext.
*
* Serves the built output from `vite build`. Handles:
* - Static asset serving from client build output
* - Pages Router: SSR rendering + API route handling
* - App Router: RSC/SSR rendering, route handlers, server actions
* - Zstd/Brotli/Gzip compression for text-based responses
* - Streaming SSR for App Router
*
* Build output for Pages Router:
* - dist/client/  — static assets (JS, CSS, images) + .vite/ssr-manifest.json
* - dist/server/entry.js — SSR entry point (virtual:vinext-server-entry)
*
* Build output for App Router:
* - dist/client/  — static assets (JS, CSS, images)
* - dist/server/index.js — RSC entry (default export: handler(Request) → Response)
* - dist/server/ssr/index.js — SSR entry (imported by RSC entry at runtime)
*/
/**
* mtime of the build each bare (query-less) server-entry URL was first
* imported from in this process. Node's ESM cache pins a bare URL to that
* build forever, so rebuilds to the same path must be detected and loaded
* through a cache-busted URL instead.
*/
const bareServerEntryMtimes = /* @__PURE__ */ new Map();
function resolveCanonicalServerEntry(entryPath) {
	let canonicalEntryPath;
	try {
		canonicalEntryPath = fs.realpathSync.native(entryPath);
	} catch {
		canonicalEntryPath = entryPath;
	}
	return {
		href: pathToFileURL(canonicalEntryPath).href,
		mtime: fs.statSync(canonicalEntryPath).mtimeMs
	};
}
/**
* Import a built server entry module (App Router RSC entry or Pages Router
* server entry) by absolute file path.
*
* The first import of a given path uses the plain file:// URL with NO query
* string. This is load-bearing: code-split builds emit lazy chunks that
* import the entry back by bare specifier (default Vite/Rolldown builds hoist
* modules shared between the entry's static graph and lazy route chunks into
* the entry chunk, which the chunks then import as e.g. "../../index.js").
* Node keys its ESM cache on the full URL including the query string, so if
* the server imported the entry as `index.js?t=<mtime>`, a chunk's bare
* back-import would evaluate the entire server bundle a second time and
* module-level singletons (db pools, service registries) would silently
* diverge between the two copies. See
* https://github.com/cloudflare/vinext/issues/1923.
*
* A `?t=<mtime>` query string is appended only when the same path is
* imported again after a rebuild (different mtime) — e.g. test suites that
* rebuild a fixture to the same output path within one process — where the
* bare URL's cache entry would return the stale previous build. Note this
* rebuild branch trades the single-instance guarantee back: chunks that
* import the entry by bare path still resolve to the FIRST build's cache
* entry, so freshness and single-instance only hold together on the first
* import of a path. Production processes import each entry path exactly
* once and always get both.
*
* The entry is imported via its canonical real path: the bundler
* canonicalizes module ids with fs.realpathSync.native, so chunks evaluate
* under realpath-based URLs and their relative imports resolve to realpath
* URLs too. Importing the entry through a symlinked path (macOS /var/...
* tmpdirs, symlinked deploy directories) would otherwise create a second
* instance keyed on the symlinked URL.
*
* Exported for direct unit testing of the URL choice.
*/
function resolveServerEntryImportUrl(entryPath) {
	const { href, mtime } = resolveCanonicalServerEntry(entryPath);
	const bareMtime = bareServerEntryMtimes.get(href);
	if (bareMtime === void 0 || bareMtime === mtime) {
		bareServerEntryMtimes.set(href, mtime);
		return href;
	}
	return `${href}?t=${mtime}`;
}
function rememberCurrentServerEntryImportMtime(entryPath) {
	const { href, mtime } = resolveCanonicalServerEntry(entryPath);
	bareServerEntryMtimes.set(href, mtime);
}
const serverEntryRequireStorage = new AsyncLocalStorage();
const inheritedGlobalRequire = typeof globalThis.require === "function" ? globalThis.require : void 0;
function activeServerEntryRequire() {
	const activeRequire = serverEntryRequireStorage.getStore() ?? inheritedGlobalRequire;
	if (activeRequire) return activeRequire;
	throw new Error("require() was called outside a Node production server entry context");
}
const serverEntryRequireDispatcher = new Proxy(((request) => activeServerEntryRequire()(request)), {
	apply(_target, thisArg, argumentsList) {
		return Reflect.apply(activeServerEntryRequire(), thisArg, argumentsList);
	},
	get(_target, property) {
		return Reflect.get(activeServerEntryRequire(), property);
	},
	set(_target, property, value) {
		return Reflect.set(activeServerEntryRequire(), property, value);
	}
});
function runWithServerEntryRequire(entryRequire, callback) {
	globalThis.require = serverEntryRequireDispatcher;
	return serverEntryRequireStorage.run(entryRequire, callback);
}
function createServerEntryRequire(entryPath) {
	return createRequire(pathToFileURL(entryPath));
}
async function importServerEntryModule(entryPath) {
	return runWithServerEntryRequire(createServerEntryRequire(entryPath), () => import(resolveServerEntryImportUrl(entryPath)));
}
/** Convert a Node.js IncomingMessage into a ReadableStream for Web Request body. */
function readNodeStream(req) {
	let cancelled = false;
	let cleanup = () => {};
	return new ReadableStream({
		start(controller) {
			cleanup = () => {
				req.off("data", onData);
				req.off("end", onEnd);
				req.off("error", onError);
			};
			const onData = (chunk) => {
				if (cancelled) return;
				controller.enqueue(new Uint8Array(chunk));
				if ((controller.desiredSize ?? 0) <= 0) req.pause();
			};
			const onEnd = () => {
				cleanup();
				if (!cancelled) controller.close();
			};
			const onError = (error) => {
				cleanup();
				if (!cancelled) controller.error(error);
			};
			req.on("data", onData);
			req.on("end", onEnd);
			req.on("error", onError);
			req.pause();
		},
		pull() {
			if (!cancelled) req.resume();
		},
		cancel() {
			cancelled = true;
			cleanup();
			req.resume();
		}
	});
}
/**
* Create a compression stream for the given encoding.
*/
function createCompressor(encoding, mode = "default") {
	switch (encoding) {
		case "zstd": return zlib.createZstdCompress({
			...mode === "streaming" ? { flush: zlib.constants.ZSTD_e_flush } : {},
			params: { [zlib.constants.ZSTD_c_compressionLevel]: 3 }
		});
		case "br": return zlib.createBrotliCompress({
			...mode === "streaming" ? { flush: zlib.constants.BROTLI_OPERATION_FLUSH } : {},
			params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
		});
		case "gzip": return zlib.createGzip({
			level: 6,
			...mode === "streaming" ? { flush: zlib.constants.Z_SYNC_FLUSH } : {}
		});
		case "deflate": return zlib.createDeflate({
			level: 6,
			...mode === "streaming" ? { flush: zlib.constants.Z_SYNC_FLUSH } : {}
		});
	}
}
/**
* Merge middleware headers and a Web Response's headers into a single
* record suitable for Node.js `res.writeHead()`. Uses `getSetCookie()`
* to preserve multiple Set-Cookie values instead of flattening them.
*/
function mergeResponseHeaders(middlewareHeaders, response) {
	const merged = { ...middlewareHeaders };
	response.headers.forEach((v, k) => {
		if (k === "set-cookie") return;
		merged[k] = v;
	});
	const responseCookies = response.headers.getSetCookie?.() ?? [];
	if (responseCookies.length > 0) {
		const existing = merged["set-cookie"];
		merged["set-cookie"] = [...existing ? Array.isArray(existing) ? existing : [existing] : [], ...responseCookies];
	}
	return merged;
}
function toWebHeaders(headersRecord) {
	const headers = new Headers();
	for (const [key, value] of Object.entries(headersRecord)) appendWebHeader(headers, key, value);
	return headers;
}
function appendWebHeader(headers, key, value) {
	if (value === void 0) return;
	if (key.startsWith(":")) return;
	if (Array.isArray(value)) {
		for (const item of value) headers.append(key, item);
		return;
	}
	headers.set(key, value);
}
function nodeHeadersToWebHeaders(headersRecord) {
	const headers = new Headers();
	for (const [key, value] of Object.entries(headersRecord)) appendWebHeader(headers, key, value);
	return headers;
}
const NO_BODY_RESPONSE_STATUSES = /* @__PURE__ */ new Set([
	204,
	205,
	304
]);
const IMAGE_REPRESENTATION_HEADERS = buildCacheStateHeaders(IMAGE_RESPONSE_CACHE_STATE);
const OMIT_BODY_HEADERS = /* @__PURE__ */ new Set(["content-length", "content-type"]);
const OMIT_STATIC_RESPONSE_HEADERS = /* @__PURE__ */ new Set([
	"content-encoding",
	"content-length",
	"content-range",
	"content-type",
	VINEXT_PRERENDER_SPECIAL_ERROR_HEADER
]);
const IMAGE_ERROR_SIGNAL_HEADERS = ["content-type", "content-encoding"];
function omitHeadersCaseInsensitive(headersRecord, targets) {
	const filtered = {};
	for (const [key, value] of Object.entries(headersRecord)) {
		if (targets.has(key.toLowerCase())) continue;
		filtered[key] = value;
	}
	return filtered;
}
function readHeaderCaseInsensitive(headersRecord, name) {
	const key = Object.keys(headersRecord).find((entry) => entry.toLowerCase() === name);
	if (key === void 0) return void 0;
	const value = headersRecord[key];
	return Array.isArray(value) ? value.join(", ") : value;
}
/** Spell a header's name as `name`, so spreading the record replaces that key. */
function withHeaderName(headersRecord, name) {
	const lowerName = name.toLowerCase();
	const key = Object.keys(headersRecord).find((entry) => entry !== name && entry.toLowerCase() === lowerName);
	if (key === void 0) return headersRecord;
	const { [key]: value, ...rest } = headersRecord;
	const existing = rest[name];
	rest[name] = existing === void 0 ? value : [existing, value].flat();
	return rest;
}
/** Remove one field name from a Vary header, dropping the header if it empties. */
function omitVaryToken(headers, token) {
	const varyKey = Object.keys(headers).find((key) => key.toLowerCase() === "vary");
	if (varyKey === void 0) return headers;
	const rawVary = headers[varyKey];
	const remaining = (Array.isArray(rawVary) ? rawVary.join(",") : rawVary).split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0 && entry.toLowerCase() !== token.toLowerCase());
	const result = { ...headers };
	delete result[varyKey];
	if (remaining.length > 0) result[varyKey] = remaining.join(", ");
	return result;
}
function mergeVaryHeader(headers, value) {
	const merged = { ...headers };
	const existingKey = Object.keys(merged).find((key) => key.toLowerCase() === "vary");
	if (!existingKey) {
		merged.Vary = value;
		return merged;
	}
	const rawVary = merged[existingKey];
	const existingVary = Array.isArray(rawVary) ? rawVary.join(", ") : rawVary;
	if (existingVary.trim().length === 0) {
		merged[existingKey] = value;
		return merged;
	}
	const values = existingVary.split(",").map((entry) => entry.trim().toLowerCase());
	if (!values.includes("*") && !values.includes(value.toLowerCase())) merged[existingKey] = `${existingVary}, ${value}`;
	return merged;
}
const OMIT_METHOD_NOT_ALLOWED_HEADERS = /* @__PURE__ */ new Set([
	"allow",
	"content-encoding",
	"content-length",
	"content-range",
	"content-type",
	"transfer-encoding"
]);
function installClientBuildManifestGlobals(clientDir, assetBase, assetPrefix, crossOrigin) {
	const metadata = computeClientRuntimeMetadata({
		clientDir,
		assetBase,
		assetPrefix
	});
	setPagesClientAssets({
		appBootstrapPreinitModules: metadata.appBootstrapPreinitModules,
		appBootstrapPreloadModules: metadata.appBootstrapPreloadModules,
		appRouteManifestModule: metadata.appRouteManifestModule,
		lazyChunks: metadata.lazyChunks,
		dynamicPreloads: metadata.dynamicPreloads,
		crossOrigin
	});
}
function isNoBodyResponseStatus(status) {
	return NO_BODY_RESPONSE_STATUSES.has(status);
}
/**
* Discard a response body nobody will read. When the client is gone, pass the
* request signal's reason: React reports a reasonless cancel of a pending
* render as a server error, but recognizes `ResponseAborted` as a disconnect.
*/
function cancelResponseBody(response, reason) {
	const body = response.body;
	if (!body || body.locked) return;
	body.cancel(reason).catch(() => {});
}
/**
* Buffer a response body, cancelling it if the client disconnects first so a
* stalled stream does not outlive the connection. Resolves null when aborted.
*/
async function bufferResponseBodyUntilAborted(response, signal) {
	const body = response.body;
	if (!body) return Buffer.alloc(0);
	const reader = body.getReader();
	const cancel = () => {
		reader.cancel(signal.reason).catch(() => {});
	};
	if (signal.aborted) cancel();
	else signal.addEventListener("abort", cancel, { once: true });
	const chunks = [];
	try {
		while (true) {
			const result = await reader.read();
			if (result.done) break;
			chunks.push(result.value);
		}
	} finally {
		signal.removeEventListener("abort", cancel);
		reader.releaseLock();
	}
	return signal.aborted ? null : Buffer.concat(chunks);
}
function isVinextStreamedHtmlResponse(response) {
	return response.__vinextStreamedHtmlResponse === true;
}
function isVinextStreamedApiResponse(response) {
	return response.__vinextStreamedApiResponse === true;
}
function disablePrerenderKeepAliveTimeout(server, purpose) {
	if (purpose === "prerender") server.keepAliveTimeout = 0;
}
function listen(server, port, host) {
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, host, () => {
			server.off("error", reject);
			const addr = server.address();
			resolve(typeof addr === "object" && addr ? addr.port : port);
		});
	});
}
function logProdServerStarted(host, port, purpose) {
	const url = `http://${host}:${port}`;
	if (purpose === "prerender") {
		console.log(`[vinext] Production server for prerendering running at ${url}`);
		return;
	}
	console.log(`[vinext] Production server running at ${url}`);
}
/**
* Merge middleware/config headers and an optional status override into a new
* Web Response while preserving the original body stream when allowed.
*
* This is the canonical {@link mergeHeaders} (server/worker-utils.ts) with the
* arguments in (headers, response) order. The request path now calls
* `runPagesRequest`, which uses `mergeHeaders` directly; this wrapper is retained
* only for its existing tests and any external callers, so there is a single
* implementation to keep in sync. The init-owned Cloudflare Worker template delegates here.
*/
function mergeWebResponse(middlewareHeaders, response, statusOverride) {
	return mergeHeaders(response, middlewareHeaders, statusOverride);
}
/**
* Send a compressed response if the content type is compressible and the
* client supports compression. Otherwise send uncompressed.
*/
function sendCompressed(req, res, body, contentType, statusCode, extraHeaders = {}, compress = true, statusText) {
	const buf = typeof body === "string" ? Buffer.from(body) : body;
	const headersWithoutBodyHeaders = omitHeadersCaseInsensitive(extraHeaders, OMIT_BODY_HEADERS);
	const { varyAcceptEncoding: varyByEncoding, encoding } = resolveResponseCompression(req, compress, {
		contentType,
		cacheControl: readHeaderCaseInsensitive(extraHeaders, "cache-control"),
		contentEncoding: readHeaderCaseInsensitive(extraHeaders, "content-encoding"),
		contentLength: buf.length
	});
	const writeHead = (headers, responseStatus = statusCode, responseStatusText = statusText) => {
		if (responseStatusText) res.writeHead(responseStatus, responseStatusText, headers);
		else res.writeHead(responseStatus, headers);
	};
	if (encoding !== "identity") {
		writeHead(mergeVaryHeader({
			...headersWithoutBodyHeaders,
			...contentType !== void 0 && { "Content-Type": contentType },
			"Content-Encoding": encoding
		}, "Accept-Encoding"));
		const compressor = createCompressor(encoding);
		compressor.end(buf);
		pipeline(compressor, res, () => {});
	} else {
		const identityHeaders = {
			...headersWithoutBodyHeaders,
			...contentType !== void 0 && { "Content-Type": contentType },
			"Content-Length": String(buf.length)
		};
		writeHead(varyByEncoding ? mergeVaryHeader(identityHeaders, "Accept-Encoding") : identityHeaders);
		if (req.method === "HEAD") {
			res.end();
			return;
		}
		res.end(buf);
	}
}
/** The StaticFileCache key for a request pathname, or null when it is never served. */
function staticCacheLookupPath(pathname) {
	let lookupPath = pathname;
	if (pathname.includes("%")) try {
		lookupPath = decodeURIComponent(pathname);
	} catch {
		return null;
	}
	if (lookupPath.startsWith("/.vite/") || lookupPath === "/.vite") return null;
	return lookupPath;
}
/**
* Give a Node image passthrough Next.js's image Cache-Control instead of the
* public-file default: a build asset keeps its immutable default, and a public
* file, whatever its path, is revalidated after `images.minimumCacheTTL`, or
* after the max-age a direct request for it gets (from middleware or
* `headers()`, else the public-file default) when that is longer.
*/
function withImageSourceCacheControl(headers, publicFileCacheControl, config) {
	if (publicFileCacheControl === void 0) return headers;
	return {
		...headers,
		"Cache-Control": sourceImageCacheControl(false, publicFileCacheControl ?? staticFileCacheControl(false), config)
	};
}
/**
* Try to serve a static file from the client build directory.
*
* When a `StaticFileCache` is provided, lookups are pure in-memory Map.get()
* with zero filesystem calls. Precompressed .br/.gz/.zst variants (generated at
* build time) are served directly — no per-request compression needed for
* hashed assets.
*
* Without a cache, falls back to async filesystem probing (still non-blocking,
* unlike the old sync existsSync/statSync approach).
*
* `stagedHeaders` go on every response for the file. `representationHeaders` go
* only on responses that carry the file's bytes (200 and 206), never on a 304,
* 412, 416 or 405.
*/
async function tryServeStatic(req, res, clientDir, pathname, compress, cache, stagedHeaders, statusCode, representationHeaders) {
	if (pathname === "/") return false;
	const extraHeaders = stagedHeaders && withHeaderName(stagedHeaders, "Cache-Control");
	const responseStatus = statusCode ?? 200;
	const omitBody = isNoBodyResponseStatus(responseStatus);
	const requestRange = req.method === "GET" || req.method === "HEAD" ? req.headers.range : void 0;
	const rawIfRange = req.headers["if-range"];
	const ifRange = typeof rawIfRange === "string" ? rawIfRange : void 0;
	if (cache) {
		const lookupPath = staticCacheLookupPath(pathname);
		if (lookupPath === null) return false;
		const entry = cache.lookup(lookupPath);
		if (!entry) return false;
		if (req.method !== "GET" && req.method !== "HEAD") {
			sendStaticMethodNotAllowed(res, extraHeaders);
			return true;
		}
		const encodingAllowed = compress && !hasNoTransform((extraHeaders && readHeaderCaseInsensitive(extraHeaders, "cache-control")) ?? entry.original.headers["Cache-Control"]);
		const rawAe = encodingAllowed ? req.headers["accept-encoding"] : void 0;
		const parsed = typeof rawAe === "string" ? parseAcceptedEncodings(rawAe) : void 0;
		const availableVariants = [
			...entry.zst ? ["zstd"] : [],
			...entry.br ? ["br"] : [],
			...entry.gz ? ["gzip"] : []
		];
		const variesByEncoding = encodingAllowed && availableVariants.length > 0;
		const selected = parsed ? selectContentEncoding(parsed, availableVariants) : "identity";
		const variant = selected === "zstd" ? entry.zst : selected === "br" ? entry.br : selected === "gzip" ? entry.gz : entry.original;
		const notModifiedBaseHeaders = encodingAllowed ? entry.notModifiedHeaders : omitVaryToken(entry.notModifiedHeaders, "Accept-Encoding");
		const originalHeaders = encodingAllowed ? entry.original.headers : omitVaryToken(entry.original.headers, "Accept-Encoding");
		const variantHeaders = variant === entry.original ? originalHeaders : variant.headers;
		const validators = extraHeaders ? resolveStaticValidators(entry.etag, entry.mtimeMs, extraHeaders) : void 0;
		const effectiveEtag = validators ? validators.etag : entry.etag;
		const effectiveMtimeMs = validators ? validators.mtimeMs : entry.mtimeMs;
		const preconditionResult = responseStatus === 200 ? evaluateRequestPreconditions(req, effectiveEtag, effectiveMtimeMs) : "proceed";
		if (preconditionResult === "precondition-failed") {
			res.writeHead(412, {
				...notModifiedBaseHeaders,
				...extraHeaders,
				"Content-Type": entry.original.headers["Content-Type"],
				"Accept-Ranges": "bytes"
			});
			res.end();
			return true;
		}
		if (preconditionResult === "not-modified") {
			const notModifiedHeaders = variesByEncoding ? mergeVaryHeader({
				...notModifiedBaseHeaders,
				...extraHeaders
			}, "Accept-Encoding") : {
				...notModifiedBaseHeaders,
				...extraHeaders
			};
			if (selected !== "identity") notModifiedHeaders["Content-Encoding"] = selected;
			res.writeHead(304, notModifiedHeaders);
			res.end();
			return true;
		}
		const range = resolveRequestedRange(requestRange, ifRange, entry.original.size, effectiveEtag ?? "", effectiveMtimeMs, responseStatus);
		if (range.kind === "unsatisfiable") {
			res.writeHead(416, {
				...notModifiedBaseHeaders,
				...extraHeaders,
				"Content-Type": entry.original.headers["Content-Type"],
				"Accept-Ranges": "bytes",
				"Content-Range": `bytes */${entry.original.size}`
			});
			res.end();
			return true;
		}
		if (range.kind === "range") {
			const length = range.end - range.start + 1;
			const rangeHeaders = {
				...originalHeaders,
				...extraHeaders,
				...representationHeaders,
				"Accept-Ranges": "bytes",
				"Content-Length": String(length),
				"Content-Range": `bytes ${range.start}-${range.end}/${entry.original.size}`
			};
			res.writeHead(206, variesByEncoding ? mergeVaryHeader(rangeHeaders, "Accept-Encoding") : rangeHeaders);
			if (req.method === "HEAD") {
				res.end();
				return true;
			}
			if (entry.original.buffer) res.end(entry.original.buffer.subarray(range.start, range.end + 1));
			else pipeStaticFileRange(entry.original.path, range, res);
			return true;
		}
		const responseHeaders = {
			...variantHeaders,
			...extraHeaders,
			...representationHeaders,
			"Accept-Ranges": "bytes"
		};
		res.writeHead(responseStatus, variesByEncoding ? mergeVaryHeader(responseHeaders, "Accept-Encoding") : responseHeaders);
		if (omitBody || req.method === "HEAD") {
			res.end();
			return true;
		}
		if (variant.buffer) res.end(variant.buffer);
		else pipeline(fs.createReadStream(variant.path), res, (err) => {
			if (err) {
				console.warn(`[vinext] Static file stream error for ${variant.path}:`, err.message);
				res.destroy(err);
			}
		});
		return true;
	}
	const resolvedClient = path.resolve(clientDir);
	let decodedPathname;
	try {
		decodedPathname = decodeURIComponent(pathname);
	} catch {
		return false;
	}
	if (decodedPathname.startsWith("/.vite/") || decodedPathname === "/.vite") return false;
	const staticFile = path.resolve(clientDir, "." + decodedPathname);
	if (!staticFile.startsWith(resolvedClient + path.sep) && staticFile !== resolvedClient) return false;
	const resolved = await resolveStaticFile(staticFile);
	if (!resolved) return false;
	if (req.method !== "GET" && req.method !== "HEAD") {
		sendStaticMethodNotAllowed(res, extraHeaders);
		return true;
	}
	const ext = path.extname(resolved.path);
	const ct = contentTypeForPath(resolved.path);
	const isHashed = pathname.includes(`/${ASSET_PREFIX_URL_DIR}/`);
	const cacheControl = staticFileCacheControl(isHashed);
	const etag = isHashed && etagFromFilenameHash(resolved.path, ext) || `W/"${resolved.size}-${Math.floor(resolved.mtimeMs / 1e3)}"`;
	const baseHeaders = {
		"Content-Type": ct,
		"Cache-Control": cacheControl,
		ETag: etag,
		"Last-Modified": new Date(resolved.mtimeMs).toUTCString(),
		"Accept-Ranges": "bytes",
		...extraHeaders
	};
	const { varyAcceptEncoding: isCompressible, encoding } = resolveResponseCompression(req, compress, {
		contentType: ct,
		cacheControl: (extraHeaders && readHeaderCaseInsensitive(extraHeaders, "cache-control")) ?? cacheControl,
		contentEncoding: extraHeaders && readHeaderCaseInsensitive(extraHeaders, "content-encoding"),
		contentLength: resolved.size
	});
	const validators = extraHeaders ? resolveStaticValidators(etag, resolved.mtimeMs, extraHeaders) : void 0;
	const effectiveEtag = validators ? validators.etag : etag;
	const effectiveMtimeMs = validators ? validators.mtimeMs : resolved.mtimeMs;
	const preconditionResult = responseStatus === 200 ? evaluateRequestPreconditions(req, effectiveEtag, effectiveMtimeMs) : "proceed";
	if (preconditionResult === "precondition-failed") {
		res.writeHead(412, baseHeaders);
		res.end();
		return true;
	}
	if (preconditionResult === "not-modified") {
		const notModifiedBaseHeaders = {
			"Cache-Control": cacheControl,
			ETag: etag,
			"Last-Modified": new Date(resolved.mtimeMs).toUTCString(),
			...extraHeaders
		};
		const notModifiedHeaders = isCompressible ? mergeVaryHeader(notModifiedBaseHeaders, "Accept-Encoding") : notModifiedBaseHeaders;
		if (encoding !== "identity") notModifiedHeaders["Content-Encoding"] = encoding;
		res.writeHead(304, notModifiedHeaders);
		res.end();
		return true;
	}
	const range = resolveRequestedRange(requestRange, ifRange, resolved.size, effectiveEtag ?? "", effectiveMtimeMs, responseStatus);
	if (range.kind === "unsatisfiable") {
		res.writeHead(416, {
			...baseHeaders,
			"Content-Range": `bytes */${resolved.size}`
		});
		res.end();
		return true;
	}
	if (range.kind === "range") {
		const length = range.end - range.start + 1;
		const rangeHeaders = {
			...baseHeaders,
			...representationHeaders,
			"Content-Length": String(length),
			"Content-Range": `bytes ${range.start}-${range.end}/${resolved.size}`
		};
		res.writeHead(206, isCompressible ? mergeVaryHeader(rangeHeaders, "Accept-Encoding") : rangeHeaders);
		if (req.method === "HEAD") {
			res.end();
			return true;
		}
		pipeStaticFileRange(resolved.path, range, res);
		return true;
	}
	if (isCompressible && encoding !== "identity") {
		res.writeHead(responseStatus, mergeVaryHeader({
			...baseHeaders,
			...representationHeaders,
			"Content-Encoding": encoding
		}, "Accept-Encoding"));
		if (omitBody || req.method === "HEAD") {
			res.end();
			return true;
		}
		const compressor = createCompressor(encoding);
		pipeline(fs.createReadStream(resolved.path), compressor, res, (err) => {
			if (err) {
				console.warn(`[vinext] Static file stream error for ${resolved.path}:`, err.message);
				res.destroy(err);
			}
		});
		return true;
	}
	const identityHeaders = {
		...baseHeaders,
		...representationHeaders,
		"Content-Length": String(resolved.size)
	};
	res.writeHead(responseStatus, isCompressible ? mergeVaryHeader(identityHeaders, "Accept-Encoding") : identityHeaders);
	if (omitBody || req.method === "HEAD") {
		res.end();
		return true;
	}
	pipeline(fs.createReadStream(resolved.path), res, (err) => {
		if (err) {
			console.warn(`[vinext] Static file stream error for ${resolved.path}:`, err.message);
			res.destroy(err);
		}
	});
	return true;
}
function sendStaticMethodNotAllowed(res, extraHeaders) {
	const body = "Method Not Allowed";
	res.writeHead(405, {
		...omitHeadersCaseInsensitive(extraHeaders ?? {}, OMIT_METHOD_NOT_ALLOWED_HEADERS),
		Allow: "GET, HEAD",
		"Content-Type": "text/plain; charset=utf-8",
		"Content-Length": String(Buffer.byteLength(body))
	});
	res.end(body);
}
function resolveStaticValidators(etag, mtimeMs, extraHeaders) {
	let effectiveEtag = etag;
	let effectiveMtimeMs = mtimeMs;
	for (const [name, value] of Object.entries(extraHeaders)) {
		const lowerName = name.toLowerCase();
		if (lowerName === "etag") effectiveEtag = typeof value === "string" ? value : void 0;
		else if (lowerName === "last-modified") effectiveMtimeMs = typeof value === "string" ? parseHttpDate(value) : NaN;
	}
	return {
		etag: effectiveEtag,
		mtimeMs: effectiveMtimeMs
	};
}
function evaluateRequestPreconditions(req, etag, mtimeMs) {
	const headers = req.headers;
	if (headers["if-match"] === void 0 && headers["if-unmodified-since"] === void 0 && headers["if-none-match"] === void 0 && headers["if-modified-since"] === void 0) return "proceed";
	return evaluateStaticPreconditions({
		cacheControl: headers["cache-control"],
		ifMatch: headers["if-match"],
		ifUnmodifiedSince: headers["if-unmodified-since"],
		ifNoneMatch: headers["if-none-match"],
		ifModifiedSince: headers["if-modified-since"]
	}, req.method, etag, mtimeMs);
}
function resolveRequestedRange(rangeHeader, ifRangeHeader, size, etag, mtimeMs, responseStatus) {
	if (responseStatus !== 200 || !ifRangeAllowsRange(ifRangeHeader, etag, mtimeMs)) return { kind: "ignore" };
	return parseByteRange(rangeHeader, size);
}
function pipeStaticFileRange(filePath, range, res) {
	pipeline(fs.createReadStream(filePath, {
		start: range.start,
		end: range.end
	}), res, (err) => {
		if (err) {
			console.warn(`[vinext] Static file range stream error for ${filePath}:`, err.message);
			res.destroy(err);
		}
	});
}
/** Returns the file's path + size + mtime, or null if it is not a regular file. */
async function resolveStaticFile(staticFile) {
	const stat = await statIfFile(staticFile);
	return stat ? {
		path: staticFile,
		size: stat.size,
		mtimeMs: stat.mtimeMs
	} : null;
}
async function statIfFile(filePath) {
	try {
		const stat = await fsp.stat(filePath);
		return stat.isFile() ? {
			size: stat.size,
			mtimeMs: stat.mtimeMs
		} : null;
	} catch {
		return null;
	}
}
/**
* Node's parser keeps a `#fragment` sent on the request line in `req.url`.
* Next.js rebuilds request URLs from pathname + search, so neither routing,
* middleware nor handlers observe one; drop it before anything reads the URL.
*/
function stripNodeRequestUrlFragment(req) {
	const hashIndex = req.url?.indexOf("#") ?? -1;
	if (hashIndex !== -1) req.url = req.url?.slice(0, hashIndex);
}
/**
* Convert a Node.js IncomingMessage to a Web Request object.
*
* When `urlOverride` is provided, it is used as the path + query string
* instead of `req.url`.
*/
function nodeToWebRequest(req, urlOverride, prerenderSecret, i18nConfig, authorizeOnDemandRevalidate, signal) {
	const proto = resolveRequestProtocol(req);
	const rawHeaders = nodeHeadersToWebHeaders(req.headers);
	const revalidationHostname = readTrustedRevalidationHostname(rawHeaders, i18nConfig, authorizeOnDemandRevalidate);
	const origin = `${proto}://${revalidationHostname ?? resolveRequestHost(req, "localhost")}`;
	const url = new URL(urlOverride ?? req.url ?? "/", origin);
	const prerenderRouteParamsPayload = prerenderSecret ? readTrustedPrerenderRouteParamsFromHeaders(rawHeaders, prerenderSecret) : null;
	const isTrustedSpeculativePrerender = process.env.VINEXT_PRERENDER === "1" && Boolean(prerenderSecret) && rawHeaders.get("x-vinext-prerender-secret") === prerenderSecret && rawHeaders.get("x-vinext-prerender-speculative") === "1";
	const headers = filterInternalHeaders(rawHeaders);
	if (revalidationHostname) headers.set("host", revalidationHostname);
	const prerenderRouteParamsHeader = serializePrerenderRouteParamsHeader(prerenderRouteParamsPayload);
	if (prerenderRouteParamsHeader !== null) headers.set(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, prerenderRouteParamsHeader);
	if (isTrustedSpeculativePrerender) headers.set(VINEXT_PRERENDER_SPECULATIVE_HEADER, "1");
	const method = req.method ?? "GET";
	const hasBody = method !== "GET" && method !== "HEAD";
	const init = {
		method,
		headers,
		signal
	};
	if (hasBody && !signal?.aborted) {
		init.body = readNodeStream(req);
		init.duplex = "half";
	}
	return new Request(url, init);
}
/**
* Stream a Web Response back to a Node.js ServerResponse.
* Supports streaming compression for SSR responses.
*/
async function sendWebResponse(webResponse, req, res, compress) {
	const status = webResponse.status;
	const statusText = webResponse.statusText || void 0;
	const writeHead = (headers) => {
		if (statusText) res.writeHead(status, statusText, headers);
		else res.writeHead(status, headers);
	};
	const nodeHeaders = {};
	webResponse.headers.forEach((value, key) => {
		const existing = nodeHeaders[key];
		if (existing !== void 0) nodeHeaders[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
		else nodeHeaders[key] = value;
	});
	const { varyAcceptEncoding: varyByEncoding, encoding } = resolveResponseCompression(req, compress, {
		contentType: webResponse.headers.get("content-type"),
		cacheControl: webResponse.headers.get("cache-control"),
		contentEncoding: webResponse.headers.get("content-encoding"),
		contentLength: webResponse.body ? parseContentLengthHeader(webResponse.headers.get("content-length")) : 0
	});
	const shouldCompress = encoding !== "identity";
	if (shouldCompress) {
		delete nodeHeaders["content-length"];
		delete nodeHeaders["content-encoding"];
		nodeHeaders["Content-Encoding"] = encoding;
	}
	writeHead(varyByEncoding ? mergeVaryHeader(nodeHeaders, "Accept-Encoding") : nodeHeaders);
	if (!webResponse.body) {
		res.end();
		return;
	}
	if (req.method === "HEAD") {
		cancelResponseBody(webResponse);
		res.end();
		return;
	}
	const nodeStream = Readable.fromWeb(webResponse.body);
	if (shouldCompress) {
		const compressor = createCompressor(encoding, "streaming");
		await new Promise((resolve) => {
			pipeline(nodeStream, compressor, res, () => {
				resolve();
			});
		});
	} else await new Promise((resolve) => {
		pipeline(nodeStream, res, () => {
			resolve();
		});
	});
}
function waitForNodeResponseCompletion(res) {
	if (res.writableFinished || res.destroyed) return Promise.resolve();
	return new Promise((resolve) => {
		const done = () => {
			res.off("finish", done);
			res.off("close", done);
			res.off("error", done);
			resolve();
		};
		res.once("finish", done);
		res.once("close", done);
		res.once("error", done);
	});
}
/**
* Start the production server.
*
* Automatically detects whether the build is App Router (dist/server/index.js) or
* Pages Router (dist/server/entry.js) and configures the appropriate handler.
*/
async function startProdServer(options = {}) {
	installSocketErrorBackstop({ runningServer: options.purpose !== "prerender" });
	if (options.purpose !== "prerender" && !process.env.NODE_ENV) Reflect.set(process.env, "NODE_ENV", "production");
	const { port = process.env.PORT ? parseInt(process.env.PORT) : 3e3, host = "0.0.0.0", outDir = path.resolve("dist"), rscEntryPath: explicitRscEntryPath, serverDir: explicitServerDir, serverEntryPath: explicitServerEntryPath, noCompression = false, purpose, silent = false } = options;
	if (purpose === "prerender") registerPrerenderCloudflareLoader();
	const compress = !noCompression;
	const resolvedOutDir = path.resolve(outDir);
	const clientDir = path.join(resolvedOutDir, "client");
	const serverDir = explicitServerDir ? path.resolve(explicitServerDir) : path.join(resolvedOutDir, "server");
	const rscEntryPath = explicitRscEntryPath ? path.resolve(explicitRscEntryPath) : path.join(serverDir, "index.js");
	const serverEntryPath = explicitServerEntryPath ? path.resolve(explicitServerEntryPath) : path.join(serverDir, "entry.js");
	const isAppRouter = fs.existsSync(rscEntryPath);
	if (!isAppRouter && !fs.existsSync(serverEntryPath)) {
		console.error(`[vinext] No build output found in ${outDir}`);
		console.error("Run `vite build` first.");
		process.exit(1);
	}
	const started = isAppRouter ? await startAppRouterServer({
		port,
		host,
		clientDir,
		serverDir,
		rscEntryPath,
		compress,
		purpose
	}) : await startPagesRouterServer({
		port,
		host,
		clientDir,
		serverDir,
		serverEntryPath,
		compress,
		purpose
	});
	if (purpose !== "prerender") closeServerOnTerminationSignals(started.server);
	if (!silent) logProdServerStarted(host, started.port, purpose);
	return started;
}
function createNodeExecutionContext(trustedRevalidateOrigin, { middlewareOrigin, requestSignal } = {}) {
	return {
		hostRuntime: "node",
		skipsPagesApiHandlerWaitUntil: true,
		requestSignal,
		waitUntil(promise) {
			trackBackgroundWork(promise);
		},
		passThroughOnException() {},
		trustedRevalidateOrigin,
		middlewareOrigin
	};
}
/**
* Sets the prerender special-error marker only from the page's recorded
* special error, which middleware, route handlers and external rewrites can't
* reach, and drops one they set.
*/
function markPrerenderSpecialError(response, marker) {
	const trusted = marker !== void 0 && marker.status === response.status;
	if (!trusted && !response.headers.has("x-vinext-prerender-special-error")) return response;
	const headers = new Headers(response.headers);
	headers.delete(VINEXT_PRERENDER_SPECIAL_ERROR_HEADER);
	if (trusted) headers.set(VINEXT_PRERENDER_SPECIAL_ERROR_HEADER, JSON.stringify(marker.headers));
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
function resolveTrustedNodeRevalidateOrigin(req, configuredHost, configuredPort) {
	return `http://${resolveNodeServerHost(req, configuredHost, configuredPort)}`;
}
/**
* The origin middleware runs against. The Host header is client-controlled,
* so, like Next.js, which builds the middleware URL from its own hostname and
* port, it never counts as the server's origin. Otherwise a client could send
* the host of an external middleware rewrite target and turn that rewrite into
* an internal one, skipping middleware's checks for the target path. A trusted
* `X-Forwarded-Host` is operator-approved, so it keeps the request origin, and
* rewrites to that host stay internal.
*/
function resolveNodeMiddlewareOrigin(req, requestUrl, configuredHost, configuredPort) {
	const url = new URL(requestUrl);
	if (resolveTrustedForwardedHost(req) !== void 0) return url.origin;
	return `${url.protocol}//${resolveNodeServerHost(req, configuredHost, configuredPort)}`;
}
/** The `host:port` this server is reachable at locally. */
function resolveNodeServerHost(req, configuredHost, configuredPort) {
	const port = req.socket.localPort ?? configuredPort;
	return `${normalizeInternalFetchHost(configuredHost)}:${port}`;
}
function normalizeInternalFetchHost(host) {
	if (!host || host === "0.0.0.0" || host === "::") return "localhost";
	if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
	return host;
}
function resolveAppRouterHandler(entry) {
	if (typeof entry === "function") {
		const handler = entry;
		return (request, ctx) => Promise.resolve(handler(request, ctx));
	}
	if (entry && typeof entry === "object" && "fetch" in entry) {
		const workerEntry = entry;
		if (typeof workerEntry.fetch === "function") return (request, ctx) => Promise.resolve(workerEntry.fetch(request, process.env, ctx));
	}
	console.error("[vinext] App Router entry must export either a default handler function or a Worker-style default export with fetch()");
	process.exit(1);
}
async function seedMemoryCacheFromPrerenderFallback(serverDir) {
	const { seedMemoryCacheFromPrerender } = await import("./seed-cache.js");
	return seedMemoryCacheFromPrerender(serverDir);
}
function isAppRouterPrerenderSeederExport(value) {
	return typeof value === "function";
}
function resolveAppRouterPrerenderSeeder(entryModule) {
	if (typeof entryModule !== "object" || entryModule === null) return seedMemoryCacheFromPrerenderFallback;
	const seedExport = Object.getOwnPropertyDescriptor(entryModule, "seedMemoryCacheFromPrerender")?.value;
	if (!isAppRouterPrerenderSeederExport(seedExport)) {
		if (process.env.NEXT_PRIVATE_DEBUG_CACHE) console.debug("[vinext] ISR: using fallback prerender cache seeder");
		return seedMemoryCacheFromPrerenderFallback;
	}
	if (process.env.NEXT_PRIVATE_DEBUG_CACHE) console.debug("[vinext] ISR: using App Router entry prerender cache seeder");
	return async (serverDir) => {
		const result = await Promise.resolve(seedExport(serverDir));
		return typeof result === "number" ? result : 0;
	};
}
/**
* Resolve a request pathname to a static-asset lookup path inside `clientDir`.
*
* Returns `null` when the request is not for a built asset, in which case
* the caller should let the request fall through to the RSC handler.
*
* Three URL shapes are recognised:
*
*  - `/_next/static/...` — the default layout. Files land on disk at
*    `dist/client/_next/static/...`, so the pathname maps 1:1. Also covers
*    absolute-URL `assetPrefix` with no path component (same on-disk and
*    URL shape).
*  - `<assetPathPrefix>/_next/static/...` — when `assetPrefix` is a path
*    prefix (e.g. `/custom-asset-prefix`). The on-disk layout is
*    `dist/client/<prefix>/_next/static/...`, so the pathname maps 1:1.
*  - `<absoluteURLPathname>/_next/static/...` — when `assetPrefix` is an
*    absolute URL with a non-empty pathname (e.g. `https://cdn/sub`).
*    Files are written to `dist/client/_next/static/...` but emitted URLs
*    prepend the full URL. Requests do not normally arrive here — they go
*    to the CDN — but we accept them so a same-origin reverse proxy can
*    route through; the on-disk path is just `_next/static/...`.
*/
function resolveAppRouterAssetPath(pathname, assetPathPrefix, assetPrefix) {
	const nextStaticDir = `/${ASSET_PREFIX_URL_DIR}/`;
	if (assetPathPrefix) {
		if (pathname === assetPathPrefix || pathname.startsWith(assetPathPrefix + "/")) {
			const rest = pathname.slice(assetPathPrefix.length) || "/";
			if (rest.startsWith(nextStaticDir)) {
				if (!isAbsoluteAssetPrefix(assetPrefix)) return pathname;
				return rest;
			}
		}
		return null;
	}
	if (pathname.startsWith(nextStaticDir)) return pathname;
	return null;
}
function isSsrManifest(value) {
	if (!isUnknownRecord(value)) return false;
	return Object.values(value).every((files) => Array.isArray(files) && files.every((file) => typeof file === "string"));
}
function readSsrManifest(clientDir) {
	const manifestPath = path.join(clientDir, ".vite", "ssr-manifest.json");
	if (!fs.existsSync(manifestPath)) return {};
	let parsed;
	try {
		parsed = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
	} catch (error) {
		console.warn(`[vinext] Ignoring unparseable SSR manifest at ${manifestPath}:`, error);
		return {};
	}
	if (!isSsrManifest(parsed)) {
		console.warn(`[vinext] Ignoring SSR manifest with unexpected shape at ${manifestPath}`);
		return {};
	}
	return parsed;
}
function installPagesClientAssets(options) {
	const ssrManifest = readSsrManifest(options.clientDir);
	const metadata = computeClientRuntimeMetadata({
		clientDir: options.clientDir,
		assetBase: options.assetBase,
		assetPrefix: options.assetPrefix,
		includeClientEntry: options.clientEntryLookup === "pages-client-entry" ? "pages-client-entry" : true
	});
	setPagesClientAssets({
		clientEntry: metadata.clientEntryFile,
		appBootstrapPreinitModules: metadata.appBootstrapPreinitModules,
		appBootstrapPreloadModules: metadata.appBootstrapPreloadModules,
		appRouteManifestModule: metadata.appRouteManifestModule,
		ssrManifest: Object.keys(ssrManifest).length > 0 ? ssrManifest : void 0,
		sharedChunks: metadata.sharedChunks,
		cssGraph: metadata.cssGraph,
		lazyChunks: metadata.lazyChunks,
		dynamicPreloads: metadata.dynamicPreloads,
		crossOrigin: options.crossOrigin
	});
	return ssrManifest;
}
/**
* Start the App Router production server.
*
* The App Router entry (dist/server/index.js) can export either:
*   - a default handler function: handler(request: Request) → Promise<Response>
*   - a Worker-style object: { fetch(request, env, ctx) → Promise<Response> }
*
* This handler already does everything: route matching, RSC rendering,
* SSR HTML generation (via import("./ssr/index.js")), route handlers,
* server actions, ISR caching, 404s, redirects, etc.
*
* The production server's job is simply to:
* 1. Serve static assets from dist/client/
* 2. Convert Node.js IncomingMessage → Web Request
* 3. Call the RSC handler
* 4. Stream the Web Response back (with optional compression)
*/
async function startAppRouterServer(options) {
	const { port, host, clientDir, serverDir, rscEntryPath, compress: compressOption, purpose } = options;
	const prerenderSecret = readPrerenderSecret(serverDir);
	const compress = compressOption && readServerCompress(serverDir);
	const rscModule = await importServerEntryModule(rscEntryPath);
	const rscEntryRequire = createServerEntryRequire(rscEntryPath);
	const rscHandler = resolveAppRouterHandler(rscModule.default);
	const workerEntry = rscModule.default && typeof rscModule.default === "object" ? rscModule.default : void 0;
	const ensureInstrumentation = typeof workerEntry?.__ensureInstrumentation === "function" ? () => workerEntry.__ensureInstrumentation() : typeof rscModule.__ensureInstrumentation === "function" ? () => rscModule.__ensureInstrumentation() : () => void 0;
	const appRouterAssetPrefix = typeof rscModule.__assetPrefix === "string" ? rscModule.__assetPrefix : "";
	const appRouterCrossOrigin = rscModule.__crossOrigin === "anonymous" || rscModule.__crossOrigin === "use-credentials" ? rscModule.__crossOrigin : "";
	const appRouterBasePath = typeof rscModule.__basePath === "string" ? rscModule.__basePath : "";
	const appRouterInlineCss = rscModule.__inlineCss === true;
	const appRouterHasPagesDir = rscModule.__hasPagesDir === true;
	const appRouterI18nConfig = rscModule.__i18nConfig ?? null;
	const appRouterAuthorizeOnDemandRevalidate = typeof rscModule.authorizeOnDemandRevalidate === "function" ? rscModule.authorizeOnDemandRevalidate : void 0;
	const appImageAllowedWidths = Array.isArray(rscModule.__imageAllowedWidths) ? rscModule.__imageAllowedWidths : [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
	let imageConfig = typeof rscModule.__imageConfig === "object" && rscModule.__imageConfig !== null ? rscModule.__imageConfig : void 0;
	if (imageConfig === void 0) {
		const imageConfigPath = path.join(serverDir, "image-config.json");
		if (fs.existsSync(imageConfigPath)) try {
			imageConfig = JSON.parse(fs.readFileSync(imageConfigPath, "utf-8"));
		} catch {}
	}
	globalThis.__VINEXT_INLINE_CSS__ = appRouterInlineCss ? collectInlineCssManifest(clientDir, appRouterAssetPrefix) : void 0;
	const appAssetPathPrefix = assetPrefixPathname(appRouterAssetPrefix);
	const appAssetBase = appRouterBasePath ? `${appRouterBasePath}/` : "/";
	if (appRouterHasPagesDir) installPagesClientAssets({
		clientDir,
		assetPrefix: appRouterAssetPrefix,
		assetBase: appAssetBase,
		clientEntryLookup: "pages-client-entry",
		crossOrigin: appRouterCrossOrigin
	});
	else installClientBuildManifestGlobals(clientDir, appAssetBase, appRouterAssetPrefix, appRouterCrossOrigin);
	const seedPrerenderedRoutes = resolveAppRouterPrerenderSeeder(rscModule);
	const seededRoutes = await runWithServerEntryRequire(rscEntryRequire, () => seedPrerenderedRoutes(serverDir));
	if (seededRoutes > 0) console.log(`[vinext] Seeded ${seededRoutes} pre-rendered route${seededRoutes !== 1 ? "s" : ""} into memory cache`);
	const staticCache = await StaticFileCache.create(clientDir);
	const serveImageOptimization = async (req, res, request, signal) => {
		const signalHeaders = mergeResponseHeaders({}, new Response(null, { headers: signal.middlewareHeaders }));
		const stagedHeaders = omitHeadersCaseInsensitive(signalHeaders, OMIT_STATIC_RESPONSE_HEADERS);
		for (const [name, value] of Object.entries(stagedHeaders)) res.setHeader(name, value);
		const sendBadRequest = (body) => {
			for (const name of IMAGE_ERROR_SIGNAL_HEADERS) {
				const value = signalHeaders[name];
				if (value !== void 0) res.setHeader(name, value);
			}
			res.writeHead(400);
			res.end(body);
		};
		const parsedUrl = new URL(`/${signal.search}`, "http://localhost");
		const params = parseImageParams(parsedUrl, appImageAllowedWidths, imageConfig?.qualities, { localPatterns: imageConfig?.localPatterns });
		if (!params) {
			sendBadRequest("Bad Request");
			return;
		}
		const sendUnsafeContentType = () => {
			sendBadRequest(IMAGE_TYPE_NOT_ALLOWED_MESSAGE);
		};
		const isSafeSourcePath = (sourcePath) => isSafeImageContentType(contentTypeForPath(sourcePath), imageConfig?.dangerouslyAllowSVG);
		const imageSecurityHeaders = {
			"Content-Security-Policy": imageConfig?.contentSecurityPolicy ?? "script-src 'none'; frame-src 'none'; sandbox;",
			"X-Content-Type-Options": "nosniff",
			"Content-Disposition": imageConfig?.contentDispositionType === "attachment" ? "attachment" : "inline"
		};
		const serveSource = (sourcePath, publicFileCacheControl) => tryServeStatic(req, res, clientDir, sourcePath, false, staticCache, withImageSourceCacheControl(imageSecurityHeaders, publicFileCacheControl, imageConfig), void 0, IMAGE_REPRESENTATION_HEADERS);
		const sourceUrl = new URL(params.imageUrl, request.url);
		let sourcePathname = null;
		try {
			sourcePathname = normalizePath(normalizePathnameForRouteMatchStrict(sourceUrl.pathname));
		} catch {}
		if (!isSafeSourcePath(sourcePathname ?? params.imageUrl)) {
			sendUnsafeContentType();
			return;
		}
		const assetLookupPath = sourcePathname !== null ? resolveAppRouterAssetPath(sourcePathname, appAssetPathPrefix, appRouterAssetPrefix) : null;
		if (assetLookupPath && await serveSource(assetLookupPath)) return;
		if (sourcePathname !== null) {
			const sourceResponse = await rscHandler(new Request(sourceUrl, { signal: request.signal }), createNodeExecutionContext(resolveTrustedNodeRevalidateOrigin(req, host, port), { middlewareOrigin: resolveNodeMiddlewareOrigin(req, request.url, host, port) }));
			const sourceSignal = isImageSourceBodyStatus(sourceResponse.status) ? readStaticFileSignal(sourceResponse) : null;
			cancelResponseBody(sourceResponse, request.signal.reason);
			if (request.signal.aborted) return;
			if (sourceSignal !== null) {
				let sourcePath = sourceSignal;
				try {
					sourcePath = decodeURIComponent(sourceSignal);
				} catch {}
				if (!isSafeSourcePath(sourcePath)) {
					sendUnsafeContentType();
					return;
				}
				if (await serveSource(sourcePath, sourceResponse.headers.get("Cache-Control"))) return;
			}
		}
		sendBadRequest(INVALID_IMAGE_SOURCE_MESSAGE);
	};
	const clientBuildFiles = new Set(Array.isArray(rscModule.__clientBuildFiles) ? rscModule.__clientBuildFiles : []);
	const handleRequestImpl = async (req, res) => {
		const rawUrl = req.url ?? "/";
		const rawPathname = rawUrl.split("?")[0];
		if (sendRepeatedSlashRedirect(rawUrl, res)) return;
		if (isOpenRedirectShaped(rawPathname)) {
			res.writeHead(404);
			res.end("This page could not be found");
			return;
		}
		const normalizedRawPathname = rawPathname.replaceAll("\\", "/");
		let pathname;
		try {
			pathname = normalizePath(normalizePathnameForRouteMatchStrict(normalizedRawPathname));
		} catch {
			res.writeHead(400);
			res.end("Bad Request");
			return;
		}
		if (pathname === "/__vinext/prerender/static-params" || pathname === "/__vinext/prerender/pages-static-paths" || pathname === "/__vinext/prerender/metadata-routes") {
			const secret = req.headers[VINEXT_PRERENDER_SECRET_HEADER];
			if (!prerenderSecret || secret !== prerenderSecret) {
				res.writeHead(403);
				res.end("Forbidden");
				return;
			}
		}
		{
			const assetLookupPath = resolveAppRouterAssetPath(pathname, appAssetPathPrefix, appRouterAssetPrefix);
			if (assetLookupPath) {
				if (await tryServeStatic(req, res, clientDir, assetLookupPath, compress, staticCache)) return;
			}
		}
		if (req.method === "GET" || req.method === "HEAD") {
			const clientBuildFile = resolveClientBuildFile(normalizedRawPathname, appRouterBasePath, clientBuildFiles);
			if (clientBuildFile && await tryServeStatic(req, res, clientDir, clientBuildFile, compress, staticCache)) return;
		}
		try {
			const signal = signalFromNodeResponse(res);
			const request = nodeToWebRequest(req, rawUrl, prerenderSecret, appRouterI18nConfig, appRouterAuthorizeOnDemandRevalidate, signal);
			const ctx = createNodeExecutionContext(resolveTrustedNodeRevalidateOrigin(req, host, port), {
				middlewareOrigin: resolveNodeMiddlewareOrigin(req, request.url, host, port),
				requestSignal: signal
			});
			const recorded = {};
			if (purpose === "prerender") ctx.recordPrerenderSpecialError = (marker) => {
				recorded.marker = marker;
			};
			const response = await rscHandler(request, ctx);
			if (request.signal.aborted) {
				cancelResponseBody(response, request.signal.reason);
				return;
			}
			const imageSignal = readImageOptimizationSignal(response);
			if (imageSignal) {
				cancelResponseBody(response);
				await serveImageOptimization(req, res, request, imageSignal);
				return;
			}
			const staticFileSignal = readStaticFileSignal(response);
			if (staticFileSignal) {
				let staticFilePath = "/";
				try {
					staticFilePath = decodeURIComponent(staticFileSignal);
				} catch {
					staticFilePath = staticFileSignal;
				}
				const staticResponseHeaders = omitHeadersCaseInsensitive(mergeResponseHeaders({}, response), OMIT_STATIC_RESPONSE_HEADERS);
				const served = await tryServeStatic(req, res, clientDir, staticFilePath, compress, staticCache, staticResponseHeaders, response.status);
				cancelResponseBody(response);
				if (served) return;
				await sendWebResponse(notFoundResponse({ headers: toWebHeaders(staticResponseHeaders) }), req, res, compress);
				return;
			}
			await sendWebResponse(purpose === "prerender" ? markPrerenderSpecialError(response, recorded.marker) : response, req, res, compress);
		} catch (e) {
			console.error("[vinext] Server error:", e);
			if (!res.headersSent) {
				if (purpose === "prerender") res.setHeader(VINEXT_PRERENDER_RENDER_ERROR_HEADER, "1");
				res.writeHead(500);
				res.end("Internal Server Error");
			}
		}
	};
	const handleRequest = async (req, res) => {
		stripNodeRequestUrlFragment(req);
		try {
			await ensureInstrumentation();
		} catch (error) {
			console.error("[vinext] Instrumentation error:", error);
			if (!res.headersSent) {
				if (purpose === "prerender") res.setHeader(VINEXT_PRERENDER_RENDER_ERROR_HEADER, "1");
				res.writeHead(500);
				res.end("Internal Server Error");
			}
			return;
		}
		const target = req.url ?? "/";
		const headers = nodeHeadersToWebHeaders(req.headers);
		return traceFrameworkRequest({
			callback: async () => {
				await handleRequestImpl(req, res);
				await waitForNodeResponseCompletion(res);
			},
			getStatus: () => res.statusCode,
			headers,
			isRsc: headers.get("RSC") === "1",
			method: req.method ?? "GET",
			target
		});
	};
	const server = createServer((req, res) => {
		runWithServerEntryRequire(rscEntryRequire, () => handleRequest(req, res));
	});
	disablePrerenderKeepAliveTimeout(server, purpose);
	return {
		server,
		port: await listen(server, port, host)
	};
}
function isPagesServerEntryPageRoute(value) {
	if (!value || typeof value !== "object" || !("pattern" in value)) return false;
	if (typeof value.pattern !== "string") return false;
	if (!("module" in value) || value.module === void 0) return true;
	const pageModule = value.module;
	if (pageModule === null) return true;
	if (typeof pageModule !== "object") return false;
	return !("getStaticPaths" in pageModule) || typeof pageModule.getStaticPaths === "function";
}
function readPagesServerEntryPageRoutes(value) {
	return Array.isArray(value) && value.every(isPagesServerEntryPageRoute) ? value : void 0;
}
/**
* Start the Pages Router production server.
*
* Uses the server entry (dist/server/entry.js) which exports:
* - renderPage(request, url, manifest, ctx?, middlewareHeaders?) — SSR rendering (Web Request → Response)
* - handleApiRoute(request, url, ctx?, trustedRevalidateOrigin?) — API route handling
*   (ctx optional; pass for ctx.waitUntil() on Workers)
* - authorizeOnDemandRevalidate(header) — validates against the bundled build secret
* - runMiddleware(request, ctx?) — middleware execution (ctx optional; pass for ctx.waitUntil() on Workers)
* - vinextConfig — embedded next.config.js settings
*/
async function startPagesRouterServer(options) {
	const { port, host, purpose } = options;
	const handler = await createPagesRouterRequestHandler(options);
	const server = createServer(handler);
	disablePrerenderKeepAliveTimeout(server, purpose);
	return {
		server,
		port: await listen(server, port, host)
	};
}
/**
* Create the Pages Router request handler for `vite preview`. Vite's preview
* middleware (proxy, compression, `base`, static files) runs first, so this
* handles only the requests Vite doesn't serve and leaves compression to Vite.
* Resolves to null when the build has no Pages Router server entry.
*/
async function createPagesPreviewHandler(options) {
	const clientDir = path.resolve(options.clientDir);
	const serverDir = path.resolve(options.serverDir);
	const serverEntryPath = path.join(serverDir, "entry.js");
	if (!fs.existsSync(serverEntryPath)) return null;
	return createPagesRouterRequestHandler({
		port: options.port,
		host: options.host,
		clientDir,
		serverDir,
		serverEntryPath,
		compress: false
	});
}
async function createPagesRouterRequestHandler(options) {
	const { port, host, clientDir, serverDir, serverEntryPath, compress: compressOption, purpose } = options;
	const serverEntry = await importServerEntryModule(serverEntryPath);
	const serverEntryRequire = createServerEntryRequire(serverEntryPath);
	const { renderPage, handleApiRoute: handleApi, authorizeOnDemandRevalidate, runMiddleware, vinextConfig, buildId: pagesBuildId } = serverEntry;
	const matchPageRoute = typeof serverEntry.matchPageRoute === "function" ? serverEntry.matchPageRoute : void 0;
	const matchApiRoute = typeof serverEntry.matchApiRoute === "function" ? serverEntry.matchApiRoute : void 0;
	const ensureInstrumentation = typeof serverEntry.__ensureInstrumentation === "function" ? () => serverEntry.__ensureInstrumentation() : () => void 0;
	const hasMiddleware = serverEntry.hasMiddleware === true;
	const pageRoutes = readPagesServerEntryPageRoutes(serverEntry.pageRoutes);
	const publicFiles = serverEntry.publicFiles instanceof Set ? serverEntry.publicFiles : /* @__PURE__ */ new Set();
	const clientBuildFiles = serverEntry.clientBuildFiles instanceof Set ? serverEntry.clientBuildFiles : /* @__PURE__ */ new Set();
	const prerenderSecret = readPrerenderSecret(path.dirname(serverEntryPath));
	const compress = compressOption && readServerCompress(serverDir);
	const basePath = vinextConfig?.basePath ?? "";
	const assetPrefix = vinextConfig?.assetPrefix ?? "";
	const pagesAssetPathPrefix = assetPrefixPathname(assetPrefix);
	const assetBase = basePath ? `${basePath}/` : "/";
	const trailingSlash = vinextConfig?.trailingSlash ?? false;
	const skipTrailingSlashRedirect = vinextConfig?.skipTrailingSlashRedirect ?? false;
	const skipProxyUrlNormalize = vinextConfig?.skipProxyUrlNormalize ?? false;
	const i18nConfig = vinextConfig?.i18n ?? null;
	const configRedirects = vinextConfig?.redirects ?? [];
	const configRewrites = vinextConfig?.rewrites ?? {
		beforeFiles: [],
		afterFiles: [],
		fallback: []
	};
	const configHeaders = vinextConfig?.headers ?? [];
	const allowedImageWidths = [...vinextConfig?.images?.deviceSizes ?? DEFAULT_DEVICE_SIZES, ...vinextConfig?.images?.imageSizes ?? DEFAULT_IMAGE_SIZES];
	const pagesImageConfig = vinextConfig?.images ? {
		dangerouslyAllowSVG: vinextConfig.images.dangerouslyAllowSVG,
		dangerouslyAllowLocalIP: vinextConfig.images.dangerouslyAllowLocalIP,
		qualities: vinextConfig.images.qualities,
		localPatterns: vinextConfig.images.localPatterns,
		contentDispositionType: vinextConfig.images.contentDispositionType,
		contentSecurityPolicy: vinextConfig.images.contentSecurityPolicy,
		minimumCacheTTL: vinextConfig.images.minimumCacheTTL,
		maximumResponseBody: vinextConfig.images.maximumResponseBody
	} : void 0;
	const ssrManifest = installPagesClientAssets({
		clientDir,
		assetPrefix,
		assetBase,
		clientEntryLookup: "any-client-entry",
		crossOrigin: vinextConfig?.crossOrigin ?? ""
	});
	const staticCache = await StaticFileCache.create(clientDir);
	const handleRequest = async (req, res) => {
		stripNodeRequestUrlFragment(req);
		try {
			await ensureInstrumentation();
		} catch (error) {
			console.error("[vinext] Instrumentation error:", error);
			if (!res.headersSent) {
				if (purpose === "prerender") res.setHeader(VINEXT_PRERENDER_RENDER_ERROR_HEADER, "1");
				res.writeHead(500);
				res.end("Internal Server Error");
			}
			return;
		}
		return traceFrameworkRequest({
			callback: async () => {
				await handleRequestImpl(req, res);
				await waitForNodeResponseCompletion(res);
			},
			getStatus: () => res.statusCode,
			headers: nodeHeadersToWebHeaders(req.headers),
			method: req.method ?? "GET",
			target: req.url ?? "/"
		});
	};
	const handleRequestImpl = async (req, res) => {
		const rawUrl = req.url ?? "/";
		const rawPagesPathnameBeforeNormalize = rawUrl.split("?")[0];
		if (sendRepeatedSlashRedirect(rawUrl, res)) return;
		if (isOpenRedirectShaped(rawPagesPathnameBeforeNormalize)) {
			res.writeHead(404);
			res.end("This page could not be found");
			return;
		}
		const rawPagesPathname = canonicalizeRequestPathname(rawPagesPathnameBeforeNormalize.replaceAll("\\", "/"));
		const rawQs = rawUrl.includes("?") ? rawUrl.slice(rawUrl.indexOf("?")) : "";
		let requestPathname = normalizePath(rawPagesPathname);
		let pathname;
		try {
			pathname = normalizePath(normalizePathnameForRouteMatchStrict(rawPagesPathname));
		} catch {
			res.writeHead(400);
			res.end("Bad Request");
			return;
		}
		let url = requestPathname + rawQs;
		if (pathname === "/__vinext/prerender/pages-static-paths") {
			const secret = req.headers[VINEXT_PRERENDER_SECRET_HEADER];
			if (!prerenderSecret || secret !== prerenderSecret) {
				res.writeHead(403);
				res.end("Forbidden");
				return;
			}
			const parsedUrl = new URL(rawUrl, "http://localhost");
			const pattern = parsedUrl.searchParams.get("pattern") ?? "";
			const localesRaw = parsedUrl.searchParams.get("locales");
			const locales = localesRaw ? JSON.parse(localesRaw) : [];
			const defaultLocale = parsedUrl.searchParams.get("defaultLocale") ?? "";
			const fn = (pageRoutes?.find((r) => r.pattern === pattern))?.module?.getStaticPaths;
			if (typeof fn !== "function") {
				res.writeHead(204);
				res.end();
				return;
			}
			try {
				const result = await fn({
					locales,
					defaultLocale
				});
				res.writeHead(200, { "Content-Type": "application/json" });
				res.end(JSON.stringify(result));
			} catch (e) {
				res.writeHead(500);
				res.end(e.message);
			}
			return;
		}
		const pagesAssetLookup = resolveAppRouterAssetPath(pathname, pagesAssetPathPrefix, assetPrefix);
		if (pagesAssetLookup) {
			if (await tryServeStatic(req, res, clientDir, pagesAssetLookup, compress, staticCache)) return;
		}
		if (req.method === "GET" || req.method === "HEAD") {
			const clientBuildFile = resolveClientBuildFile(rawPagesPathname, basePath, clientBuildFiles);
			if (clientBuildFile && await tryServeStatic(req, res, clientDir, clientBuildFile, compress, staticCache)) return;
		}
		try {
			const hadBasePath = !basePath || hasBasePath(requestPathname, basePath);
			const restoreLocaleRootTrailingSlash = shouldRestoreLocaleRootTrailingSlash(requestPathname, {
				trailingSlash,
				skipProxyUrlNormalize
			});
			let configMatchPathname = stripBasePath(requestPathname, basePath);
			{
				const strippedPathname = stripBasePath(pathname, basePath);
				const strippedRequestPathname = stripBasePath(requestPathname, basePath);
				pathname = strippedPathname;
				if (strippedRequestPathname !== requestPathname) {
					requestPathname = strippedRequestPathname;
					url = requestPathname + rawQs;
				}
			}
			if (urlParserCreatesPagesDataPath(pathname)) {
				res.writeHead(404);
				res.end("This page could not be found");
				return;
			}
			requestPathname = encodeUrlParserIgnoredCharacters(requestPathname);
			{
				const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
				url = requestPathname + qs;
			}
			let isDataReq = false;
			let dataNotFoundResponse = null;
			const originalRenderUrl = url;
			if (isNextDataPathname(requestPathname)) {
				const dataMatch = pagesBuildId ? parseNextDataPathname(requestPathname, pagesBuildId) : null;
				if (!dataMatch) {
					const notFound = buildNextDataNotFoundResponse();
					if (!skipProxyUrlNormalize) {
						await sendWebResponse(notFound, req, res, compress);
						return;
					}
					isDataReq = true;
					dataNotFoundResponse = notFound;
				} else {
					isDataReq = true;
					const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
					const pagePathname = normalizeNextDataPagePathname(dataMatch.pagePathname, shouldAddTrailingSlashToPagesDataPath(hasMiddleware, trailingSlash, skipProxyUrlNormalize));
					url = pagePathname + qs;
					requestPathname = pagePathname;
					pathname = pagePathname;
					configMatchPathname = pagePathname;
				}
			}
			const protocol = resolveRequestProtocol(req);
			const hostHeader = resolveRequestHost(req, `${host}:${port}`);
			const rawReqHeaders = nodeHeadersToWebHeaders(req.headers);
			const revalidationHostname = readTrustedRevalidationHostname(rawReqHeaders, i18nConfig, typeof authorizeOnDemandRevalidate === "function" ? authorizeOnDemandRevalidate : void 0);
			const isDataRequest = isDataReq;
			const reqHeaders = filterInternalHeaders(rawReqHeaders);
			if (revalidationHostname) reqHeaders.set("host", revalidationHostname);
			const method = req.method ?? "GET";
			const signal = signalFromNodeResponse(res);
			const hasBody = method !== "GET" && method !== "HEAD" && !signal.aborted;
			const requestOrigin = `${protocol}://${revalidationHostname ?? hostHeader}`;
			const webRequest = new Request(new URL(url, requestOrigin), {
				method,
				headers: reqHeaders,
				signal,
				body: hasBody ? readNodeStream(req) : void 0,
				duplex: hasBody ? "half" : void 0
			});
			const middlewareRequest = isDataReq && skipProxyUrlNormalize ? new Request(new URL(originalRenderUrl, webRequest.url), webRequest) : void 0;
			const middlewareCtx = createNodeExecutionContext(void 0, { middlewareOrigin: resolveNodeMiddlewareOrigin(req, webRequest.url, host, port) });
			const runNodeMiddleware = typeof runMiddleware === "function" ? (request, _ctx, opts) => runMiddleware(request, middlewareCtx, opts) : null;
			/** The public file a source resolves to, with the Cache-Control staged for it. */
			const resolvePublicImageSource = async (sourceUrl) => {
				const rawSourcePathname = sourceUrl.pathname;
				if (getRepeatedSlashRedirect(rawSourcePathname) || isOpenRedirectShaped(rawSourcePathname)) return null;
				const sourceRequestPathname = normalizePath(rawSourcePathname);
				const sourceHadBasePath = !basePath || hasBasePath(sourceRequestPathname, basePath);
				const strippedSourcePathname = stripBasePath(sourceRequestPathname, basePath);
				if (isNextDataPathname(strippedSourcePathname)) return null;
				let source = null;
				const result = await runPagesRequest(new Request(new URL(strippedSourcePathname + sourceUrl.search, sourceUrl), { signal: webRequest.signal }), {
					...deps,
					hadBasePath: sourceHadBasePath,
					isDataReq: false,
					isDataRequest: false,
					middlewareRequest: void 0,
					dataNotFoundResponse: null,
					recordCacheability: false,
					rawSearch: sourceUrl.search,
					configMatchPathname: strippedSourcePathname,
					restoreLocaleRootTrailingSlash: shouldRestoreLocaleRootTrailingSlash(sourceRequestPathname, {
						trailingSlash,
						skipProxyUrlNormalize
					}),
					runMiddleware: runNodeMiddleware ? wrapMiddlewareWithBasePath(runNodeMiddleware, basePath, sourceHadBasePath) : null,
					renderPage: null,
					handleApi: null,
					serveFilesystemRoute: async (candidate, stagedHeaders, phase, _resolvedUrl, sourceRequest, candidateHasBasePath) => {
						if (isImageOptimizationPath(candidate) || !isServableFilesystemRoute(candidate, phase, sourceRequest.method, publicFiles, basePath, pagesAssetPathPrefix, candidateHasBasePath)) return false;
						const lookupPath = staticCacheLookupPath(candidate);
						if (lookupPath === null || lookupPath === "/" || !staticCache.lookup(lookupPath)) return false;
						source = {
							path: candidate,
							cacheControl: readHeaderCaseInsensitive(stagedHeaders, "cache-control") ?? null
						};
						return new Response(null);
					}
				});
				if (result.type !== "response") return null;
				cancelResponseBody(result.response);
				return isImageSourceBodyStatus(result.response.status) ? source : null;
			};
			const deps = {
				assetPrefix,
				basePath,
				trailingSlash,
				skipTrailingSlashRedirect,
				i18nConfig,
				configRedirects,
				configRewrites,
				configHeaders,
				hadBasePath,
				isDataReq,
				isDataRequest,
				hasMiddleware,
				middlewareRequest,
				dataNotFoundResponse,
				ctx: void 0,
				rawSearch: rawQs,
				authorizeOnDemandRevalidate: typeof authorizeOnDemandRevalidate === "function" ? authorizeOnDemandRevalidate : void 0,
				configMatchPathname,
				restoreLocaleRootTrailingSlash,
				matchPageRoute: matchPageRoute ?? null,
				matchApiRoute: matchApiRoute ?? null,
				runMiddleware: runNodeMiddleware ? wrapMiddlewareWithBasePath(runNodeMiddleware, basePath, hadBasePath) : null,
				renderPage: typeof renderPage === "function" ? (request, resolvedUrl, options, stagedHeaders) => renderPage(request, resolvedUrl, ssrManifest, createNodeExecutionContext(), stagedHeaders, {
					...options,
					originalUrl: originalRenderUrl
				}, stagedHeaders?.has("Cache-Control") ? new Headers({ "Cache-Control": stagedHeaders.get("Cache-Control") }) : void 0) : null,
				handleApi: typeof handleApi === "function" ? (request, apiUrl, _ctx, stagedHeaders) => {
					stagedHeaders.delete("Content-Length");
					return handleApi(request, apiUrl, createNodeExecutionContext(), resolveTrustedNodeRevalidateOrigin(req, host, port), "node", stagedHeaders);
				} : null,
				handleApiAppliesStagedHeaders: true,
				serveFilesystemRoute: async (requestPathname, stagedHeaders, phase, resolvedUrl, filesystemRequest, resolvedPathnameHasBasePath) => {
					if (resolvedPathnameHasBasePath && isImageOptimizationPath(requestPathname)) {
						for (const [name, value] of Object.entries(stagedHeaders)) res.setHeader(name, value);
						const parsedUrl = new URL(resolvedUrl, "http://localhost");
						const params = parseImageParams(parsedUrl, allowedImageWidths, pagesImageConfig?.qualities, { localPatterns: pagesImageConfig?.localPatterns });
						if (!params) {
							res.writeHead(400);
							res.end("Bad Request");
							return true;
						}
						const sendUnsafeContentType = () => {
							res.writeHead(400);
							res.end(IMAGE_TYPE_NOT_ALLOWED_MESSAGE);
						};
						const isSafeSourcePath = (sourcePath) => isSafeImageContentType(contentTypeForPath(sourcePath), pagesImageConfig?.dangerouslyAllowSVG);
						const imageSecurityHeaders = {
							"Content-Security-Policy": pagesImageConfig?.contentSecurityPolicy ?? "script-src 'none'; frame-src 'none'; sandbox;",
							"X-Content-Type-Options": "nosniff",
							"Content-Disposition": pagesImageConfig?.contentDispositionType === "attachment" ? "attachment" : "inline"
						};
						const serveSource = (sourcePath, publicFileCacheControl) => tryServeStatic(req, res, clientDir, sourcePath, false, staticCache, withImageSourceCacheControl(imageSecurityHeaders, publicFileCacheControl, pagesImageConfig), void 0, IMAGE_REPRESENTATION_HEADERS);
						const sourceUrl = new URL(params.imageUrl, webRequest.url);
						let sourcePathname = null;
						try {
							sourcePathname = normalizePath(normalizePathnameForRouteMatchStrict(sourceUrl.pathname));
						} catch {}
						if (!isSafeSourcePath(sourcePathname ?? params.imageUrl)) {
							sendUnsafeContentType();
							return true;
						}
						const assetLookupPath = sourcePathname !== null ? resolveAppRouterAssetPath(sourcePathname, pagesAssetPathPrefix, assetPrefix) ?? resolveClientBuildFile(sourceUrl.pathname, basePath, clientBuildFiles) : null;
						if (assetLookupPath && await serveSource(assetLookupPath)) return true;
						const source = sourcePathname !== null ? await resolvePublicImageSource(sourceUrl) : null;
						if (webRequest.signal.aborted) return true;
						if (source !== null) {
							if (!isSafeSourcePath(staticCacheLookupPath(source.path) ?? source.path)) {
								sendUnsafeContentType();
								return true;
							}
							if (await serveSource(source.path, source.cacheControl)) return true;
						}
						res.writeHead(400);
						res.end(INVALID_IMAGE_SOURCE_MESSAGE);
						return true;
					}
					if (!isServableFilesystemRoute(requestPathname, phase, filesystemRequest.method, publicFiles, basePath, pagesAssetPathPrefix, resolvedPathnameHasBasePath)) return false;
					return tryServeStatic(req, res, clientDir, requestPathname, compress, staticCache, stagedHeaders);
				}
			};
			const result = await runPagesRequest(webRequest, deps);
			if (result.type === "handled") return;
			if (result.type === "response") {
				const { response } = result;
				if (webRequest.signal.aborted) {
					cancelResponseBody(response, webRequest.signal.reason);
					return;
				}
				const streamedApi = isVinextStreamedApiResponse(response);
				if (isVinextStreamedHtmlResponse(response) || streamedApi || !response.body || result.defaultContentType === void 0) {
					if (streamedApi && result.defaultContentType !== void 0 && !response.headers.has("content-type")) response.headers.set("content-type", result.defaultContentType);
					await sendWebResponse(response, req, res, compress);
					return;
				}
				const responseBody = await bufferResponseBodyUntilAborted(response, webRequest.signal);
				if (!responseBody) return;
				const ct = response.headers.get("content-type") ?? (responseBody.length > 0 ? result.defaultContentType : void 0);
				const responseHeaders = {};
				response.headers.forEach((v, k) => {
					if (k === "set-cookie") return;
					responseHeaders[k] = v;
				});
				const setCookies = response.headers.getSetCookie?.() ?? [];
				if (setCookies.length > 0) responseHeaders["set-cookie"] = setCookies;
				const finalStatusText = response.statusText || void 0;
				sendCompressed(req, res, responseBody, ct, response.status, responseHeaders, compress, finalStatusText);
				return;
			}
			res.writeHead(404);
			res.end("This page could not be found");
		} catch (e) {
			console.error("[vinext] Server error:", e);
			if (!res.headersSent) {
				if (purpose === "prerender") res.setHeader(VINEXT_PRERENDER_RENDER_ERROR_HEADER, "1");
				res.writeHead(500);
				res.end("Internal Server Error");
			}
		}
	};
	return (req, res) => {
		runWithServerEntryRequire(serverEntryRequire, () => handleRequest(req, res));
	};
}
//#endregion
export { COMPRESS_THRESHOLD, createPagesPreviewHandler, importServerEntryModule, isCompressibleContentType, mergeResponseHeaders, mergeWebResponse, negotiateEncoding, nodeToWebRequest, readNodeStream, rememberCurrentServerEntryImportMtime, resolveAppRouterAssetPath, resolveAppRouterPrerenderSeeder, resolveRequestHost as resolveHost, resolveServerEntryImportUrl, sendCompressed, sendWebResponse, startProdServer, trustProxy, trustedHosts, tryServeStatic, waitForNodeResponseCompletion };
