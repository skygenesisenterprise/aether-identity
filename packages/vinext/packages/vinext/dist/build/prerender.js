import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { createValidFileMatcher, findFileWithExtensions } from "../routing/file-matcher.js";
import { isUnknownRecord } from "../utils/record.js";
import { BLOCKED_PAGES } from "../shims/constants.js";
import { VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SECRET_HEADER, VINEXT_PRERENDER_SPECULATIVE_HEADER } from "../utils/protocol-headers.js";
import { NEXT_CACHE_TAGS_HEADER, VINEXT_METADATA_ROUTE_CACHE_HEADER, VINEXT_PRERENDER_CACHE_LIFE_HEADER, VINEXT_PRERENDER_METADATA_ROUTES_PATH, VINEXT_PRERENDER_RENDER_ERROR_HEADER, VINEXT_PRERENDER_SPECIAL_ERROR_HEADER } from "../server/headers.js";
import { appRouteLayoutStaticParamsGroups } from "../routing/app-router.js";
import { extractLocaleFromUrl } from "../server/pages-i18n.js";
import { classifyAppRoute, classifyPagesRoute, getAppRouteRenderEntryPath } from "./report.js";
import { resolveClientStaleTimeSeconds } from "../utils/cache-control-metadata.js";
import { NoOpCacheHandler, getCacheHandler, setCacheHandler } from "../shims/cache-handler.js";
import { headersContextFromRequest, runWithHeadersContext } from "../shims/headers.js";
import { _consumeRequestScopedCacheLife } from "../shims/cache-request-state.js";
import { normalizeStaticPathname, normalizeStaticPathsEntry } from "../routing/route-pattern.js";
import { readPrerenderSecret } from "./server-manifest.js";
import { buildPregeneratedConcretePathTable } from "../server/prerender-manifest.js";
import { concatUint8Arrays, decodeRscEmbeddedChunk } from "../server/app-rsc-embedded-chunks.js";
import { createRscRequestUrl } from "../server/app-rsc-cache-busting.js";
import { navigationRuntimeRscBootstrapExpression } from "../server/app-ssr-stream.js";
import { encodePrerenderRouteParams, serializePrerenderRouteParamsHeader } from "../server/prerender-route-params.js";
import { startProdServer } from "../server/prod-server.js";
import { prerenderPoolAvailable, resolvePrerenderPoolSize, startPrerenderServerPool } from "./prerender-server-pool.js";
import { PagePathMismatchError, assertNormalizedPagePath, getAppRouteOutputPath, getOutputPath, getRscOutputPath } from "../utils/prerender-output-paths.js";
import { createAppPprFallbackShells, markAppPprDynamicFallbackShellHtml } from "../server/app-ppr-fallback-shell.js";
import { enterPrerenderPhase } from "./prerender-phase.js";
import { buildAppRouteCacheValue } from "../server/app-route-handler-response.js";
import fs from "node:fs";
import os from "node:os";
//#region src/build/prerender.ts
/**
* Prerendering phase for vite build.
*
* Classifies every route, renders static and ISR routes to HTML/JSON/RSC files,
* and writes a `vinext-prerender.json` build index.
*
* Two public functions:
*   prerenderPages()  — Pages Router
*   prerenderApp()    — App Router
*
* Both return a `PrerenderResult` with one entry per route. The caller
* (cli.ts) can merge these into the build report.
*
* Modes:
*   'default'  — skips SSR routes (served at request time); ISR routes rendered
*   'export'   — SSR routes are build errors; ISR treated as static (no revalidate)
*/
const EXPERIMENTAL_PPR_FALLBACK_SHELLS_ENV = "__VINEXT_EXPERIMENTAL_PPR_FALLBACK_SHELLS";
function isExperimentalPprFallbackShellGenerationEnabled(env = process.env) {
	return env[EXPERIMENTAL_PPR_FALLBACK_SHELLS_ENV] === "1";
}
function getErrorMessageWithStack(err) {
	return err.stack || err.message;
}
async function startOptionalPrerenderServerPool(outDir, poolSize, rscEntryPath, serverDir) {
	try {
		return await startPrerenderServerPool(outDir, poolSize, {
			rscEntryPath,
			serverDir
		});
	} catch (e) {
		console.warn(`[vinext] prerender render pool failed to start; falling back to single-process render: ${e instanceof Error ? e.message : String(e)}`);
		return null;
	}
}
var PrerenderUserFunctionError = class extends Error {};
var InvalidStaticParamsError = class extends Error {};
function parsePrerenderEndpointError(text) {
	try {
		const parsed = JSON.parse(text);
		if (parsed && typeof parsed === "object" && "error" in parsed) return typeof parsed.error === "string" && parsed.error.length > 0 ? parsed.error : "Unknown prerender endpoint error";
	} catch {}
	return text || "Unknown prerender endpoint error";
}
/** Sentinel path used to trigger 404 rendering without a real route match. */
const NOT_FOUND_SENTINEL_PATH = "/__vinext_nonexistent_for_404__";
const DEFAULT_CONCURRENCY = Math.min(os.availableParallelism(), 8);
const RSC_LEGACY_CHUNK_SCRIPT_PREFIX = "self.__VINEXT_RSC_CHUNKS__=self.__VINEXT_RSC_CHUNKS__||[];";
const RSC_LEGACY_DONE_SCRIPT = "self.__VINEXT_RSC_DONE__=true";
const RSC_LEGACY_CHUNK_FULL_PREFIX = `${RSC_LEGACY_CHUNK_SCRIPT_PREFIX}self.__VINEXT_RSC_CHUNKS__.push(`;
const RSC_RUNTIME_BOOTSTRAP_EXPRESSION = navigationRuntimeRscBootstrapExpression();
const RSC_RUNTIME_CHUNK_FULL_PREFIX = `${RSC_RUNTIME_BOOTSTRAP_EXPRESSION}.rsc.push(`;
const RSC_RUNTIME_DONE_SCRIPT = `${RSC_RUNTIME_BOOTSTRAP_EXPRESSION}.done=true`;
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
* escapes every '<' that begins "<\/script" (case-insensitive) in the embedded
* JSON, preventing false <\/script> matches.
*/
function extractRscPayloadFromPrerenderedHtml(html) {
	const scriptPattern = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi;
	const chunks = [];
	let sawDone = false;
	let match;
	while ((match = scriptPattern.exec(html)) !== null) {
		const script = (match[1] ?? "").trim().replace(/;$/, "");
		if (script === RSC_RUNTIME_DONE_SCRIPT || script === RSC_LEGACY_DONE_SCRIPT || script.endsWith(`;${RSC_RUNTIME_DONE_SCRIPT}`)) {
			sawDone = true;
			continue;
		}
		if (script.startsWith(RSC_RUNTIME_CHUNK_FULL_PREFIX)) {
			chunks.push(decodeRscEmbeddedChunk(parseRscChunkPushArgument(script, RSC_RUNTIME_CHUNK_FULL_PREFIX)));
			continue;
		}
		if (script.startsWith(RSC_LEGACY_CHUNK_SCRIPT_PREFIX)) chunks.push(decodeRscEmbeddedChunk(parseRscChunkPushArgument(script, RSC_LEGACY_CHUNK_FULL_PREFIX)));
	}
	if (chunks.length === 0 && !sawDone) return null;
	if (chunks.length === 0) throw new Error("[vinext] Malformed prerender RSC embed: done marker present without chunk scripts");
	if (!sawDone) throw new Error("[vinext] Malformed prerender RSC embed: missing RSC done marker");
	return concatUint8Arrays(chunks);
}
/**
* Parse the JSON argument of a single chunk-push script. The script
* shape is exactly `<prefix>(<safeJsonStringify(chunk)>)` because the writer
* concatenates those literals — so the body always starts with the full
* prefix and ends with `)`. JSON.parse on the slice catches any tampering or
* trailing code.
*/
function parseRscChunkPushArgument(script, chunkPrefix) {
	if (!script.startsWith(chunkPrefix) || !script.endsWith(")")) throw new Error("[vinext] Malformed prerender RSC embed: unexpected chunk script shape");
	const jsonSource = script.slice(chunkPrefix.length, -1);
	let parsed;
	try {
		parsed = JSON.parse(jsonSource);
	} catch {
		throw new Error("[vinext] Malformed prerender RSC embed: invalid chunk JSON");
	}
	if (typeof parsed === "string") return parsed;
	if (Array.isArray(parsed) && parsed.length === 2 && parsed[0] === 3 && typeof parsed[1] === "string") return [parsed[0], parsed[1]];
	throw new Error("[vinext] Malformed prerender RSC embed: unsupported chunk payload");
}
/**
* Run an array of async tasks with bounded concurrency.
* Results are returned in the same order as `items`.
*/
async function runWithConcurrency(items, concurrency, fn) {
	const results = Array.from({ length: items.length });
	let nextIndex = 0;
	async function worker() {
		while (nextIndex < items.length) {
			const i = nextIndex++;
			results[i] = await fn(items[i], i);
		}
	}
	if (items.length === 0) return results;
	const workers = Array.from({ length: Math.min(concurrency, items.length) }, worker);
	await Promise.all(workers);
	return results;
}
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
function buildUrlFromParams(pattern, params) {
	if (params === void 0 || params === null) throw new Error(`[vinext] buildUrlFromParams: params is ${params === null ? "null" : "undefined"} for pattern "${pattern}". Check that getStaticPaths / generateStaticParams returned an object with a "params" key, or pass a string path (see https://nextjs.org/docs/pages/api-reference/functions/get-static-paths).`);
	const parts = pattern.split("/").filter(Boolean);
	const result = [];
	for (const part of parts) if (part.endsWith("+") || part.endsWith("*")) {
		const value = params[part.slice(1, -1)];
		if (Array.isArray(value)) result.push(...value.map((s) => encodeURIComponent(s)));
		else if (value) result.push(encodeURIComponent(String(value)));
	} else if (part.startsWith(":")) {
		const paramName = part.slice(1);
		const value = params[paramName];
		if (value === void 0 || value === null) throw new Error(`[vinext] buildUrlFromParams: required param "${paramName}" is missing for pattern "${pattern}". Check that generateStaticParams (or getStaticPaths) returns an object with a "${paramName}" key.`);
		result.push(encodeURIComponent(String(value)));
	} else result.push(part);
	return "/" + result.join("/");
}
function metadataOutputPath(servedUrl) {
	const pathname = servedUrl.split("?", 1)[0];
	if (!pathname || !pathname.startsWith("/")) return null;
	const segments = pathname.split("/").filter(Boolean);
	if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) return null;
	return segments.join("/");
}
function emitStaticMetadataFiles(metadataRoutes, outDir, basePath = "") {
	const outputFiles = [];
	const outputPrefix = basePath.replace(/^\//, "").replace(/\/$/, "");
	for (const route of metadataRoutes) {
		if (route.isDynamic) continue;
		const outputPath = metadataOutputPath(route.servedUrl);
		if (!outputPath) continue;
		const namespacedOutputPath = outputPrefix ? `${outputPrefix}/${outputPath}` : outputPath;
		const fullPath = path.join(outDir, ...namespacedOutputPath.split("/"));
		fs.mkdirSync(path.dirname(fullPath), { recursive: true });
		fs.copyFileSync(route.filePath, fullPath);
		outputFiles.push(namespacedOutputPath);
	}
	return outputFiles;
}
function emitStatic404Files(outDir, html, trailingSlash) {
	const outputFiles = ["404.html"];
	if (trailingSlash) outputFiles.push("404/index.html");
	for (const outputFile of outputFiles) {
		const fullPath = path.join(outDir, ...outputFile.split("/"));
		fs.mkdirSync(path.dirname(fullPath), { recursive: true });
		fs.writeFileSync(fullPath, html, "utf-8");
	}
	return outputFiles;
}
/**
* Next.js fails `output: "export"` on any generateStaticParams call that
* returns no params (build/static-paths/app.ts callGenerateStaticParams).
*/
function emptyStaticExportParamsError(pattern) {
	return /* @__PURE__ */ new Error(`Page "${pattern}" returned an empty array from "generateStaticParams()". With "output: export", at least one route must be generated. See more info here: https://nextjs.org/docs/messages/generate-static-params`);
}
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
async function resolveParentParams(childRoute, staticParamsMap, options = {}) {
	if (childRoute.routePath && !childRoute.pagePath) return [];
	const parentSegments = [];
	for (const group of appRouteLayoutStaticParamsGroups(childRoute)) {
		if (group.pattern === childRoute.pattern) continue;
		const fn = staticParamsMap[group.key];
		if (typeof fn === "function") parentSegments.push(fn);
	}
	if (parentSegments.length === 0) return [];
	let currentParams = [];
	for (const generateStaticParams of parentSegments) {
		const nextParams = [];
		let resolvedThisParent = false;
		const hasParentSets = currentParams.length > 0;
		for (const parentParams of hasParentSets ? currentParams : [{}]) {
			const results = await generateStaticParams({ params: parentParams });
			if (results === null) continue;
			if (!Array.isArray(results)) return [];
			if (options.staticExport && results.length === 0) throw emptyStaticExportParamsError(childRoute.pattern);
			resolvedThisParent = true;
			if (results.length === 0 && hasParentSets) {
				nextParams.push(parentParams);
				continue;
			}
			for (const result of results) nextParams.push({
				...parentParams,
				...result
			});
		}
		if (resolvedThisParent) currentParams = nextParams;
	}
	return currentParams;
}
function getDynamicPatternParams(pattern) {
	return pattern.split("/").filter((segment) => segment.startsWith(":")).map((segment) => ({
		name: segment.slice(1, segment.endsWith("+") || segment.endsWith("*") ? -1 : void 0),
		optional: segment.endsWith("*"),
		repeat: segment.endsWith("+") || segment.endsWith("*")
	}));
}
function validateDiscoveredParams(value, pattern, source) {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidStaticParamsError(`${source} must return parameter objects for ${pattern}.`);
	const params = { ...value };
	for (const { name, optional, repeat } of getDynamicPatternParams(pattern)) {
		const hasValue = Object.prototype.hasOwnProperty.call(params, name);
		let paramValue = params[name];
		if (optional && hasValue && (paramValue === null || paramValue === void 0 || paramValue === false)) {
			paramValue = [];
			params[name] = paramValue;
		}
		if (!(repeat ? Array.isArray(paramValue) && paramValue.every((entry) => typeof entry === "string") : typeof paramValue === "string")) throw new InvalidStaticParamsError(`Parameter ${name} from ${source} for ${pattern} must be ${repeat ? "an array of strings" : "a string"}.`);
		if ((Array.isArray(paramValue) ? paramValue : [paramValue]).some((entry) => entry === "." || entry === "..")) throw new InvalidStaticParamsError(`Parameter ${name} from ${source} for ${pattern} must not contain dot path segments.`);
	}
	return params;
}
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
function routeStaticParamSets(route, paramSets, options = {}) {
	const patternParams = getDynamicPatternParams(route.pattern);
	const objects = paramSets.map((value) => {
		if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidStaticParamsError(`generateStaticParams must return parameter objects for ${route.pattern}.`);
		return value;
	});
	const missingParamNames = patternParams.filter(({ name }) => objects.some((params) => !(name in params))).map(({ name }) => name);
	if (missingParamNames.length > 0) {
		if (options.staticExport && objects.length > 0) throw new InvalidStaticParamsError(`Page "${route.pattern}" returned incomplete params from "generateStaticParams()". With "output: export", every params object must include all dynamic route parameters. Missing: ${missingParamNames.map((name) => `"${name}"`).join(", ")}. See more info here: https://nextjs.org/docs/messages/generate-static-params`);
		return [];
	}
	const materializable = [];
	for (const value of objects) {
		const params = validateDiscoveredParams(value, route.pattern, "generateStaticParams");
		if (patternParams.some(({ name, repeat }) => !repeat && params[name] === "")) continue;
		materializable.push(params);
	}
	return materializable;
}
/**
* The param sets a route's layouts generate, standing in for the route's own
* when none of the segments at its full pattern has generateStaticParams.
* Next.js prerenders none of a route's paths unless every set fills every
* pathname param (build/static-paths/app.ts hadAllParamsGenerated), so
* incomplete sets leave the route without static params (`null`). Complete
* sets still go through routeStaticParamSets.
*/
function layoutOnlyParamSets(route, parentParamSets) {
	return parentParamSets.length > 0 && parentParamSets.every((params) => route.params.every((name) => name in params)) ? parentParamSets : null;
}
function localizePagesPath(pathname, locale, i18n) {
	if (!i18n || !locale) return pathname;
	if (locale === i18n.defaultLocale) {
		const firstSegment = pathname.split("/")[1]?.toLowerCase();
		if (!i18n.locales.some((candidate) => candidate.toLowerCase() === firstSegment)) return pathname;
	}
	return pathname === "/" ? `/${locale}` : `/${locale}${pathname}`;
}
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
async function prerenderPages({ routes, apiRoutes, pagesDir, outDir, config, mode, ...options }) {
	const pagesBundlePath = options.pagesBundlePath;
	const manifestDir = options.manifestDir ?? outDir;
	const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
	const onProgress = options.onProgress;
	const skipManifest = options.skipManifest ?? false;
	const fileMatcher = createValidFileMatcher(config.pageExtensions);
	const results = [];
	if (!pagesBundlePath && !options._prodServer) throw new Error("[vinext] prerenderPages: either pagesBundlePath or _prodServer must be provided.");
	fs.mkdirSync(outDir, { recursive: true });
	for (const apiRoute of apiRoutes) results.push({
		route: apiRoute.pattern,
		status: "skipped",
		reason: "api"
	});
	const previousHandler = getCacheHandler();
	setCacheHandler(new NoOpCacheHandler());
	const restorePrerenderPhase = enterPrerenderPhase();
	let ownedProdServerHandle = null;
	let renderPool = null;
	try {
		let prerenderSecret = options._prerenderSecret;
		if (!prerenderSecret && pagesBundlePath) prerenderSecret = readPrerenderSecret(path.dirname(pagesBundlePath));
		if (!prerenderSecret) console.warn("[vinext] Warning: prerender secret not found. /__vinext/prerender/* endpoints will return 403 and dynamic routes will produce no paths. Run `vite build` to regenerate the secret.");
		const prodServer = options._prodServer ? options._prodServer : await (async () => {
			const srv = await startProdServer({
				port: 0,
				host: "127.0.0.1",
				outDir: path.dirname(path.dirname(pagesBundlePath)),
				serverDir: path.dirname(pagesBundlePath),
				serverEntryPath: pagesBundlePath,
				noCompression: true,
				purpose: "prerender"
			});
			ownedProdServerHandle = srv;
			return srv;
		})();
		const baseUrl = `http://127.0.0.1:${prodServer.port}`;
		const secretHeaders = prerenderSecret ? { [VINEXT_PRERENDER_SECRET_HEADER]: prerenderSecret } : {};
		let renderPorts = [prodServer.port];
		let renderRoundRobin = 0;
		const renderPage = (urlPath) => {
			const port = renderPorts[renderRoundRobin++ % renderPorts.length];
			const routeRequestPath = config.trailingSlash && !urlPath.endsWith("/") ? `${urlPath}/` : urlPath;
			const requestPath = config.basePath && routeRequestPath === "/" && !config.trailingSlash ? config.basePath : `${config.basePath ?? ""}${routeRequestPath}`;
			return fetch(`http://127.0.0.1:${port}${requestPath}`, {
				headers: secretHeaders,
				redirect: "manual"
			});
		};
		const bundlePageRoutes = routes.map((r) => ({
			pattern: r.pattern,
			isDynamic: r.isDynamic ?? false,
			params: {},
			filePath: r.filePath,
			module: { getStaticPaths: r.isDynamic ? async ({ locales, defaultLocale }) => {
				const search = new URLSearchParams({ pattern: r.pattern });
				if (locales.length > 0) search.set("locales", JSON.stringify(locales));
				if (defaultLocale) search.set("defaultLocale", defaultLocale);
				const res = await fetch(`${baseUrl}/__vinext/prerender/pages-static-paths?${search}`, { headers: secretHeaders });
				const text = await res.text();
				if (!res.ok) {
					if (res.status === 500) throw new PrerenderUserFunctionError(parsePrerenderEndpointError(text));
					console.warn(`[vinext] Warning: /__vinext/prerender/pages-static-paths returned ${res.status} for ${r.pattern}. Dynamic paths will be skipped. This may indicate a stale or missing prerender secret.`);
					return {
						paths: [],
						fallback: false
					};
				}
				if (res.status === 204 || text === "null") return {
					paths: [],
					fallback: false
				};
				return JSON.parse(text);
			} : void 0 }
		}));
		const pagesToRender = [];
		for (const route of bundlePageRoutes) {
			if (BLOCKED_PAGES.includes(route.pattern)) continue;
			if (route.pattern === "/404") continue;
			const { type, revalidate: classifiedRevalidate, hasStaticProps = false } = classifyPagesRoute(route.filePath);
			if (type === "ssr") {
				if (mode === "export") results.push({
					route: route.pattern,
					status: "error",
					error: `Page uses getServerSideProps which is not supported with output: 'export'. Use getStaticProps instead.`
				});
				else results.push({
					route: route.pattern,
					status: "skipped",
					reason: "ssr"
				});
				continue;
			}
			const revalidate = mode === "export" ? false : typeof classifiedRevalidate === "number" ? classifiedRevalidate : false;
			if (route.isDynamic) {
				if (typeof route.module.getStaticPaths !== "function") {
					if (mode === "export") results.push({
						route: route.pattern,
						status: "error",
						error: `Dynamic route requires getStaticPaths with output: 'export'`
					});
					else results.push({
						route: route.pattern,
						status: "skipped",
						reason: "no-static-params"
					});
					continue;
				}
				let pathsResult;
				try {
					pathsResult = await route.module.getStaticPaths({
						locales: [...config.i18n?.locales ?? []],
						defaultLocale: config.i18n?.defaultLocale ?? ""
					});
				} catch (e) {
					results.push({
						route: route.pattern,
						status: "error",
						error: `Failed to call getStaticPaths(): ${e.message}`,
						...e instanceof PrerenderUserFunctionError ? { fatal: true } : {}
					});
					continue;
				}
				const fallback = pathsResult?.fallback ?? false;
				if (mode === "export" && fallback !== false) {
					results.push({
						route: route.pattern,
						status: "error",
						error: `getStaticPaths must return fallback: false with output: 'export' (got: ${JSON.stringify(fallback)})`
					});
					continue;
				}
				const paths = pathsResult?.paths ?? [];
				let entryError = null;
				let entryFatal = false;
				const seenPaths = /* @__PURE__ */ new Set();
				for (const item of paths) {
					let locale = config.i18n?.defaultLocale;
					let pathEntry = item;
					if (config.i18n && typeof item === "string") {
						const localized = extractLocaleFromUrl(item, config.i18n);
						locale = localized.locale;
						pathEntry = localized.url;
					} else if (item && typeof item === "object" && item.locale !== void 0) locale = item.locale;
					try {
						if (typeof pathEntry === "string") assertNormalizedPagePath(normalizeStaticPathname(pathEntry).split("/").map((segment) => {
							try {
								return decodeURIComponent(segment).replaceAll("/", "%2F");
							} catch {
								return segment;
							}
						}).join("/"));
						const normalized = normalizeStaticPathsEntry(pathEntry, route.pattern);
						if ("error" in normalized) throw new Error(normalized.error);
						if (locale !== void 0 && !config.i18n?.locales.includes(locale)) throw new Error(`Invalid locale returned from getStaticPaths for ${route.pattern}: ${locale}`);
						const { params } = normalized;
						const urlPath = localizePagesPath(buildUrlFromParams(route.pattern, params), locale, config.i18n);
						assertNormalizedPagePath(urlPath);
						if (!seenPaths.has(urlPath)) {
							seenPaths.add(urlPath);
							pagesToRender.push({
								route,
								urlPath,
								params,
								revalidate,
								hasStaticProps,
								locale
							});
						}
					} catch (e) {
						entryError = e.message;
						entryFatal = e instanceof PagePathMismatchError;
						break;
					}
				}
				if (entryError) {
					results.push({
						route: route.pattern,
						status: "error",
						error: entryError,
						...entryFatal ? { fatal: true } : {}
					});
					continue;
				}
			} else for (const locale of config.i18n?.locales ?? [void 0]) pagesToRender.push({
				route,
				urlPath: localizePagesPath(route.pattern, locale, config.i18n),
				params: {},
				revalidate,
				hasStaticProps,
				locale
			});
		}
		if (!options._prodServer && pagesBundlePath && prerenderPoolAvailable()) {
			const poolSize = resolvePrerenderPoolSize(pagesToRender.length, concurrency);
			if (poolSize > 1) {
				renderPool = await startOptionalPrerenderServerPool(path.dirname(path.dirname(pagesBundlePath)), poolSize, void 0, path.dirname(pagesBundlePath));
				if (renderPool) renderPorts = renderPool.ports;
			}
		}
		let completed = 0;
		const pageResults = await runWithConcurrency(pagesToRender, concurrency, async ({ route, urlPath, revalidate, hasStaticProps, locale }) => {
			let result;
			try {
				const response = await renderPage(urlPath);
				if (mode === "default" && response.headers.get("x-vinext-prerender-rewritten") !== "0") {
					response.body?.cancel().catch(() => {});
					const skipped = {
						route: route.pattern,
						status: "skipped",
						reason: "dynamic"
					};
					onProgress?.({
						completed: ++completed,
						total: pagesToRender.length,
						route: urlPath,
						status: skipped.status
					});
					return skipped;
				}
				const contentType = response.headers.get("content-type");
				const isStaticPropsResponse = mode === "default" && hasStaticProps && response.headers.get("X-Vinext-Cache") === "MISS";
				const notFound = isStaticPropsResponse && response.status === 404;
				const redirect = isStaticPropsResponse && [
					301,
					302,
					303,
					307,
					308
				].includes(response.status);
				const renderedOk = response.ok || route.pattern === "/500" && response.status === 500 && response.headers.get("x-vinext-prerender-render-error") !== "1";
				let redirectProps;
				if (redirect) {
					const props = await response.json();
					if (!isUnknownRecord(props) || !isUnknownRecord(props.pageProps) || typeof props.pageProps.__N_REDIRECT !== "string" || props.pageProps.__N_REDIRECT_STATUS !== response.status || props.pageProps.__N_REDIRECT_BASE_PATH !== void 0 && typeof props.pageProps.__N_REDIRECT_BASE_PATH !== "boolean") throw new Error(`Invalid prerendered Pages redirect props for ${urlPath}`);
					redirectProps = props;
				}
				const outputFiles = [];
				const htmlOutputPath = getOutputPath(urlPath, config.trailingSlash, mode === "export" ? config.basePath : "");
				const htmlFullPath = path.join(outDir, htmlOutputPath);
				if (response.status >= 300 && response.status < 400) {
					const html = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${(response.headers.get("location") ?? "/").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}" /></head><body></body></html>`;
					fs.mkdirSync(path.dirname(htmlFullPath), { recursive: true });
					fs.writeFileSync(htmlFullPath, html, "utf-8");
					outputFiles.push(htmlOutputPath);
				} else {
					if (!renderedOk && !notFound) throw new Error(`renderPage returned ${response.status} for ${urlPath}`);
					const html = await response.text();
					fs.mkdirSync(path.dirname(htmlFullPath), { recursive: true });
					fs.writeFileSync(htmlFullPath, html, "utf-8");
					outputFiles.push(htmlOutputPath);
				}
				const renderedRevalidate = isStaticPropsResponse ? readPrerenderCacheLifeHeader(response.headers)?.revalidate ?? false : revalidate;
				result = {
					route: route.pattern,
					status: "rendered",
					outputFiles,
					revalidate: renderedRevalidate,
					...typeof renderedRevalidate === "number" ? { expire: config.expireTime } : {},
					router: "pages",
					...urlPath !== route.pattern ? { path: urlPath } : {},
					...locale ? { locale } : {},
					...renderedOk ? { responseStatus: response.status } : {},
					...renderedOk && contentType ? { headers: { "content-type": contentType } } : {},
					...notFound ? {
						notFound: true,
						responseStatus: 404
					} : {},
					...redirect ? {
						responseStatus: response.status,
						redirectProps,
						headers: { location: response.headers.get("location") ?? "/" }
					} : {}
				};
			} catch (e) {
				renderPool?.recordRenderError(e);
				const err = e;
				result = {
					route: route.pattern,
					status: "error",
					error: config.enablePrerenderSourceMaps ? getErrorMessageWithStack(err) : err.message
				};
			}
			onProgress?.({
				completed: ++completed,
				total: pagesToRender.length,
				route: urlPath,
				status: result.status
			});
			return result;
		});
		results.push(...pageResults);
		renderPool?.assertHealthy();
		const hasCustom404 = findFileWithExtensions(path.join(pagesDir, "404"), fileMatcher);
		const hasErrorPage = findFileWithExtensions(path.join(pagesDir, "_error"), fileMatcher);
		for (const locale of config.i18n?.locales ?? [void 0]) {
			if (!hasCustom404 && !hasErrorPage) break;
			try {
				const notFoundRes = await renderPage(localizePagesPath(hasCustom404 ? "/404" : NOT_FOUND_SENTINEL_PATH, locale, config.i18n));
				if (mode === "default" && notFoundRes.headers.get("x-vinext-prerender-rewritten") !== "0") {
					notFoundRes.body?.cancel().catch(() => {});
					continue;
				}
				const contentType = notFoundRes.headers.get("content-type") ?? "";
				if (notFoundRes.status === 404 && contentType.includes("text/html")) {
					const html404 = await notFoundRes.text();
					const pathname = localizePagesPath("/404", locale, config.i18n);
					let outputFiles;
					if (pathname === "/404") outputFiles = emitStatic404Files(outDir, html404, config.trailingSlash);
					else {
						const outputPath = getOutputPath(pathname, config.trailingSlash);
						const fullPath = path.join(outDir, outputPath);
						fs.mkdirSync(path.dirname(fullPath), { recursive: true });
						fs.writeFileSync(fullPath, html404, "utf8");
						outputFiles = [outputPath];
					}
					results.push({
						route: "/404",
						status: "rendered",
						outputFiles,
						revalidate: false,
						router: "pages",
						headers: { "content-type": contentType },
						...pathname !== "/404" ? { path: pathname } : {},
						...locale ? { locale } : {}
					});
				}
			} catch (e) {
				renderPool?.recordRenderError(e);
			}
		}
		renderPool?.assertHealthy();
		if (!skipManifest) writePrerenderIndex(results, manifestDir, {
			buildId: config.buildId,
			trailingSlash: config.trailingSlash
		});
		return { routes: results };
	} finally {
		try {
			if (renderPool) await renderPool.close();
			setCacheHandler(previousHandler);
			if (ownedProdServerHandle) await new Promise((resolve) => ownedProdServerHandle.server.close(() => resolve()));
		} finally {
			restorePrerenderPhase();
		}
	}
}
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
async function prerenderApp({ routes, metadataRoutes = [], outDir, config, mode, rscBundlePath, serverDir = path.dirname(rscBundlePath), buildOutDir = path.dirname(serverDir), ...options }) {
	const manifestDir = options.manifestDir ?? outDir;
	const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
	const onProgress = options.onProgress;
	const skipManifest = options.skipManifest ?? false;
	const results = [];
	fs.mkdirSync(outDir, { recursive: true });
	const previousHandler = getCacheHandler();
	setCacheHandler(new NoOpCacheHandler());
	const restorePrerenderPhase = enterPrerenderPhase();
	let rscHandler;
	let staticParamsMap = {};
	let ownedProdServerHandle = null;
	let renderPool = null;
	let renderPorts = [];
	let renderRoundRobin = 0;
	try {
		const prerenderSecret = readPrerenderSecret(serverDir);
		if (!prerenderSecret) console.warn("[vinext] Warning: prerender secret not found. /__vinext/prerender/* endpoints will return 403 and generateStaticParams will not be called. Run `vite build` to regenerate the secret.");
		const prodServer = options._prodServer ? options._prodServer : await (async () => {
			const srv = await startProdServer({
				port: 0,
				host: "127.0.0.1",
				outDir: buildOutDir,
				rscEntryPath: rscBundlePath,
				serverDir,
				noCompression: true,
				purpose: "prerender"
			});
			ownedProdServerHandle = srv;
			return srv;
		})();
		const baseUrl = `http://127.0.0.1:${prodServer.port}`;
		renderPorts = [prodServer.port];
		const secretHeaders = prerenderSecret ? { [VINEXT_PRERENDER_SECRET_HEADER]: prerenderSecret } : {};
		rscHandler = (req) => {
			const parsed = new URL(req.url);
			const url = `http://127.0.0.1:${renderPorts[renderRoundRobin++ % renderPorts.length]}${parsed.pathname}${parsed.search}`;
			return fetch(url, {
				method: req.method,
				headers: {
					...secretHeaders,
					...Object.fromEntries(req.headers.entries())
				},
				body: req.method !== "GET" && req.method !== "HEAD" ? req.body : void 0,
				redirect: "manual"
			});
		};
		const staticParamsCache = /* @__PURE__ */ new Map();
		staticParamsMap = new Proxy({}, {
			get(_target, pattern) {
				return async ({ params }) => {
					const cacheKey = `${pattern}\0${JSON.stringify(params)}`;
					const cached = staticParamsCache.get(cacheKey);
					if (cached !== void 0) return cached;
					const request = (async () => {
						const search = new URLSearchParams({ pattern });
						if (Object.keys(params).length > 0) search.set("parentParams", JSON.stringify(params));
						if (mode === "export") search.set("rejectEmptyResults", "1");
						const res = await fetch(`${baseUrl}/__vinext/prerender/static-params?${search}`, { headers: secretHeaders });
						const text = await res.text();
						if (!res.ok) {
							if (res.status === 500) throw new PrerenderUserFunctionError(parsePrerenderEndpointError(text));
							console.warn(`[vinext] Warning: /__vinext/prerender/static-params returned ${res.status} for ${pattern}. Static params will be skipped. This may indicate a stale or missing prerender secret.`);
							return null;
						}
						if (res.status === 204 || text === "null") return null;
						return JSON.parse(text);
					})();
					request.catch(() => staticParamsCache.delete(cacheKey));
					staticParamsCache.set(cacheKey, request);
					return request;
				};
			},
			has(_target, _pattern) {
				return false;
			}
		});
		const urlsToRender = [];
		for (const route of routes) {
			const renderEntryPath = getAppRouteRenderEntryPath(route);
			if (!renderEntryPath && route.routePath) {
				results.push({
					route: route.pattern,
					status: "skipped",
					reason: "api"
				});
				continue;
			}
			if (!renderEntryPath) continue;
			const { type, revalidate: classifiedRevalidate } = classifyAppRoute(renderEntryPath, route.routePath, route.isDynamic);
			if (type === "api") {
				results.push({
					route: route.pattern,
					status: "skipped",
					reason: "api"
				});
				continue;
			}
			if (type === "ssr" && !route.isDynamic) {
				if (mode === "export") results.push({
					route: route.pattern,
					status: "error",
					error: `Route uses dynamic rendering (force-dynamic or revalidate=0) which is not supported with output: 'export'`
				});
				else results.push({
					route: route.pattern,
					status: "skipped",
					reason: "dynamic"
				});
				continue;
			}
			const revalidate = mode === "export" ? false : typeof classifiedRevalidate === "number" ? classifiedRevalidate : false;
			if (route.isDynamic) try {
				const generateStaticParamsFn = staticParamsMap[route.pattern];
				if (typeof generateStaticParamsFn !== "function") {
					if (mode === "export") results.push({
						route: route.pattern,
						status: "error",
						error: `Dynamic route requires generateStaticParams() with output: 'export'`
					});
					else results.push({
						route: route.pattern,
						status: "skipped",
						reason: "no-static-params"
					});
					continue;
				}
				const parentParamSets = await resolveParentParams(route, staticParamsMap, { staticExport: mode === "export" });
				let paramSets;
				if (parentParamSets.length > 0) {
					paramSets = [];
					for (const parentParams of parentParamSets) {
						const childResults = await generateStaticParamsFn({ params: parentParams });
						if (childResults === null) {
							paramSets = layoutOnlyParamSets(route, parentParamSets);
							break;
						}
						if (Array.isArray(childResults)) {
							if (mode === "export" && childResults.length === 0) throw emptyStaticExportParamsError(route.pattern);
							if (childResults.length === 0) {
								paramSets.push(parentParams);
								continue;
							}
							for (const childParams of childResults) paramSets.push({
								...parentParams,
								...childParams
							});
						} else {
							paramSets = [];
							break;
						}
					}
					if (paramSets !== null) paramSets = routeStaticParamSets(route, paramSets, { staticExport: mode === "export" });
				} else {
					const results = await generateStaticParamsFn({ params: {} });
					if (mode === "export" && Array.isArray(results) && results.length === 0) throw emptyStaticExportParamsError(route.pattern);
					paramSets = results === null ? null : routeStaticParamSets(route, Array.isArray(results) ? results : [], { staticExport: mode === "export" });
				}
				if (paramSets === null) {
					if (mode === "export") results.push({
						route: route.pattern,
						status: "error",
						error: `Dynamic route requires generateStaticParams() with output: 'export'`
					});
					else results.push({
						route: route.pattern,
						status: "skipped",
						reason: "no-static-params"
					});
					continue;
				}
				if (paramSets.length === 0) {
					results.push({
						route: route.pattern,
						status: "skipped",
						reason: "empty-static-params"
					});
					continue;
				}
				const queuedRouteUrls = /* @__PURE__ */ new Set();
				for (const params of paramSets) {
					if (params === null || params === void 0) throw new Error(`generateStaticParams() for ${route.pattern} returned an entry with no params object.`);
					const urlPath = buildUrlFromParams(route.pattern, params);
					if (queuedRouteUrls.has(urlPath)) continue;
					queuedRouteUrls.add(urlPath);
					urlsToRender.push({
						urlPath,
						routePattern: route.pattern,
						prerenderRouteParams: encodePrerenderRouteParams(route.pattern, params),
						revalidate,
						isSpeculative: false
					});
					if (config.cacheComponents === true && isExperimentalPprFallbackShellGenerationEnabled()) for (const fallbackShell of createAppPprFallbackShells(route, params)) {
						if (queuedRouteUrls.has(fallbackShell.pathname)) continue;
						queuedRouteUrls.add(fallbackShell.pathname);
						urlsToRender.push({
							urlPath: fallbackShell.pathname,
							routePattern: route.pattern,
							prerenderRouteParams: encodePrerenderRouteParams(route.pattern, fallbackShell.params, fallbackShell.fallbackParamNames),
							revalidate,
							isSpeculative: false,
							isFallback: true
						});
					}
				}
			} catch (e) {
				const err = e;
				const detail = config.enablePrerenderSourceMaps ? getErrorMessageWithStack(err) : err.message;
				results.push({
					route: route.pattern,
					status: "error",
					error: `Failed to call generateStaticParams(): ${detail}`,
					...e instanceof PrerenderUserFunctionError || e instanceof InvalidStaticParamsError ? { fatal: true } : {}
				});
			}
			else if (type === "unknown") urlsToRender.push({
				urlPath: route.pattern,
				routePattern: route.pattern,
				prerenderRouteParams: null,
				revalidate: false,
				isSpeculative: true
			});
			else urlsToRender.push({
				urlPath: route.pattern,
				routePattern: route.pattern,
				prerenderRouteParams: null,
				revalidate,
				isSpeculative: false
			});
		}
		if (metadataRoutes.length > 0) {
			const response = await fetch(`${baseUrl}${VINEXT_PRERENDER_METADATA_ROUTES_PATH}`, { headers: secretHeaders });
			const text = await response.text();
			if (!response.ok) throw new Error(`[vinext] Failed to enumerate prerenderable metadata routes: ${parsePrerenderEndpointError(text)}`);
			const metadataEntries = JSON.parse(text);
			if (!Array.isArray(metadataEntries)) throw new Error("[vinext] Invalid prerender metadata route response");
			const queuedMetadataPaths = /* @__PURE__ */ new Set();
			for (const metadataEntry of metadataEntries) {
				if (typeof metadataEntry !== "object" || metadataEntry === null || typeof Reflect.get(metadataEntry, "path") !== "string" || typeof Reflect.get(metadataEntry, "routePattern") !== "string" || !Array.isArray(Reflect.get(metadataEntry, "routeSegments"))) continue;
				const { path: metadataPath, routePattern, routeSegments } = metadataEntry;
				if (!metadataPath.startsWith("/") || !routePattern.startsWith("/") || routeSegments.some((segment) => typeof segment !== "string") || queuedMetadataPaths.has(metadataPath)) continue;
				queuedMetadataPaths.add(metadataPath);
				urlsToRender.push({
					kind: "metadata",
					metadataRouteSegments: routeSegments,
					urlPath: metadataPath,
					routePattern,
					prerenderRouteParams: null,
					revalidate: false,
					isSpeculative: false
				});
			}
		}
		/**
		* Render a single URL and return its result.
		* `onProgress` is intentionally not called here; the outer loop calls it
		* exactly once per URL after this function returns, keeping the callback
		* at a single, predictable call site.
		*/
		async function renderUrl({ kind, metadataRouteSegments, urlPath, routePattern, prerenderRouteParams, revalidate, isSpeculative, isFallback }) {
			try {
				if (kind === "metadata") {
					const request = new Request(`http://localhost${config.basePath ?? ""}${urlPath}`);
					const response = await runWithHeadersContext(headersContextFromRequest(request), () => rscHandler(request));
					if (!response.ok) {
						const fatal = response.headers.get(VINEXT_PRERENDER_RENDER_ERROR_HEADER) === "1";
						await response.body?.cancel();
						return {
							route: routePattern,
							status: "error",
							error: `Metadata route returned ${response.status}`,
							...fatal ? { fatal: true } : {}
						};
					}
					const cacheControl = response.headers.get("cache-control") ?? "";
					const requestCacheLife = readPrerenderCacheLifeHeader(response.headers);
					if (requestCacheLife?.revalidate === 0) {
						await response.body?.cancel();
						return {
							route: routePattern,
							status: "skipped",
							reason: "dynamic"
						};
					}
					const collectedTags = readPrerenderCacheTagsHeader(response.headers);
					const cacheValue = await buildAppRouteCacheValue(response, cacheControl);
					cacheValue.headers[VINEXT_METADATA_ROUTE_CACHE_HEADER] = "1";
					const outputPath = getAppRouteOutputPath(urlPath);
					const fullPath = path.join(outDir, outputPath);
					fs.mkdirSync(path.dirname(fullPath), { recursive: true });
					fs.writeFileSync(fullPath, new Uint8Array(cacheValue.body));
					const renderedCacheControl = resolveRenderedCacheControl(requestCacheLife ?? {}, "", config.expireTime);
					const renderedRevalidate = renderedCacheControl.revalidate ?? false;
					const renderedStale = resolveClientStaleTimeSeconds(requestCacheLife ?? void 0);
					return {
						route: routePattern,
						...urlPath === routePattern ? {} : { path: urlPath },
						status: "rendered",
						outputFiles: [outputPath],
						revalidate: renderedRevalidate,
						...typeof renderedRevalidate === "number" ? { expire: renderedCacheControl.expire } : {},
						...renderedStale === void 0 ? {} : { stale: renderedStale },
						router: "metadata",
						headers: cacheValue.headers,
						responseStatus: cacheValue.status,
						routeSegments: metadataRouteSegments ?? [],
						tags: collectedTags
					};
				}
				const prerenderRouteParamsHeader = serializePrerenderRouteParamsHeader(prerenderRouteParams);
				const htmlHeaders = new Headers();
				if (prerenderRouteParamsHeader !== null) htmlHeaders.set(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, prerenderRouteParamsHeader);
				if (isSpeculative) htmlHeaders.set(VINEXT_PRERENDER_SPECULATIVE_HEADER, "1");
				const routeRequestPath = config.trailingSlash && !urlPath.endsWith("/") ? `${urlPath}/` : urlPath;
				const requestPath = config.basePath && routeRequestPath === "/" && !config.trailingSlash ? config.basePath : `${config.basePath ?? ""}${routeRequestPath}`;
				const htmlRequest = new Request(`http://localhost${requestPath}`, { headers: htmlHeaders });
				const htmlRender = await runWithHeadersContext(headersContextFromRequest(htmlRequest), async () => {
					const response = await rscHandler(htmlRequest);
					const cacheControl = response.headers.get("cache-control") ?? "";
					const linkHeader = response.headers.get("link");
					const responseCacheLife = readPrerenderCacheLifeHeader(response.headers);
					const cacheTags = readPrerenderCacheTagsHeader(response.headers);
					const fatal = response.headers.get(VINEXT_PRERENDER_RENDER_ERROR_HEADER) === "1";
					const specialError = mode === "export" ? null : readPrerenderSpecialErrorHeader(response.headers);
					const isSpecialError = specialError !== null;
					const ok = response.ok || isSpecialError;
					if (!ok || cacheControl.includes("no-store")) {
						await response.body?.cancel();
						return {
							cacheControl,
							linkHeader,
							html: null,
							ok,
							requestCacheLife: null,
							tags: [],
							status: response.status,
							fatal,
							specialErrorLocation: null,
							isSpecialError
						};
					}
					const html = await response.text();
					const processCacheLife = _consumeRequestScopedCacheLife();
					return {
						cacheControl,
						linkHeader,
						html,
						ok: true,
						requestCacheLife: responseCacheLife ?? processCacheLife,
						status: response.status,
						tags: cacheTags,
						fatal: false,
						specialErrorLocation: specialError?.location ?? null,
						isSpecialError
					};
				});
				const htmlCacheControl = htmlRender.cacheControl;
				if (!htmlRender.ok) {
					if (isSpeculative && !htmlRender.fatal) return {
						route: routePattern,
						status: "skipped",
						reason: "dynamic"
					};
					return {
						route: routePattern,
						status: "error",
						error: `RSC handler returned ${htmlRender.status}`,
						...htmlRender.fatal ? { fatal: true } : {}
					};
				}
				if (htmlCacheControl.includes("no-store")) return {
					route: routePattern,
					status: "skipped",
					reason: "dynamic"
				};
				if (htmlRender.html === null) return {
					route: routePattern,
					status: "error",
					error: "RSC handler returned no prerender HTML"
				};
				const html = isFallback ? markAppPprDynamicFallbackShellHtml(htmlRender.html) : htmlRender.html;
				let rscData = htmlRender.isSpecialError ? null : extractRscPayloadFromPrerenderedHtml(html);
				if (rscData === null) {
					const rscHeaders = new Headers({
						Accept: "text/x-component",
						RSC: "1"
					});
					if (prerenderRouteParamsHeader !== null) rscHeaders.set(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, prerenderRouteParamsHeader);
					if (isSpeculative) rscHeaders.set(VINEXT_PRERENDER_SPECULATIVE_HEADER, "1");
					const rscRequest = new Request(`http://localhost${await createRscRequestUrl(requestPath, rscHeaders)}`, { headers: rscHeaders });
					const rscRes = await runWithHeadersContext(headersContextFromRequest(rscRequest), () => rscHandler(rscRequest));
					if (!rscRes.ok) {
						await rscRes.body?.cancel();
						throw new Error(`[vinext] prerenderApp: RSC fallback returned ${rscRes.status} for ${urlPath}`);
					}
					rscData = new Uint8Array(await rscRes.arrayBuffer());
				}
				const outputFiles = [];
				const htmlOutputPath = getOutputPath(urlPath, config.trailingSlash, mode === "export" ? config.basePath : "");
				const htmlFullPath = path.join(outDir, htmlOutputPath);
				fs.mkdirSync(path.dirname(htmlFullPath), { recursive: true });
				fs.writeFileSync(htmlFullPath, html, "utf-8");
				outputFiles.push(htmlOutputPath);
				const rscOutputPath = getRscOutputPath(urlPath, {
					mode,
					trailingSlash: config.trailingSlash,
					basePath: mode === "export" ? config.basePath : ""
				});
				const rscFullPath = path.join(outDir, rscOutputPath);
				fs.mkdirSync(path.dirname(rscFullPath), { recursive: true });
				fs.writeFileSync(rscFullPath, rscData);
				outputFiles.push(rscOutputPath);
				const renderedCacheControl = resolveRenderedCacheControl(htmlRender.requestCacheLife ?? {}, htmlCacheControl, config.expireTime);
				const renderedRevalidate = typeof revalidate === "number" ? renderedCacheControl.revalidate === void 0 ? revalidate : Math.min(revalidate, renderedCacheControl.revalidate) : renderedCacheControl.revalidate ?? revalidate;
				const renderedStale = resolveClientStaleTimeSeconds(htmlRender.requestCacheLife);
				return {
					route: routePattern,
					status: "rendered",
					outputFiles,
					revalidate: renderedRevalidate,
					...typeof renderedRevalidate === "number" ? { expire: renderedCacheControl.expire } : {},
					...renderedStale === void 0 ? {} : { stale: renderedStale },
					router: "app",
					...htmlRender.tags.length > 0 ? { tags: htmlRender.tags } : {},
					...htmlRender.linkHeader || htmlRender.specialErrorLocation !== null ? { headers: {
						...htmlRender.linkHeader ? { link: htmlRender.linkHeader } : {},
						...htmlRender.specialErrorLocation !== null ? { location: htmlRender.specialErrorLocation } : {}
					} } : {},
					...htmlRender.isSpecialError ? { responseStatus: htmlRender.status } : {},
					...urlPath !== routePattern ? { path: urlPath } : {},
					...isFallback ? { fallback: true } : {}
				};
			} catch (e) {
				renderPool?.recordRenderError(e);
				if (isSpeculative) return {
					route: routePattern,
					status: "skipped",
					reason: "dynamic"
				};
				const err = e;
				const base = config.enablePrerenderSourceMaps ? getErrorMessageWithStack(err) : err.message;
				return {
					route: routePattern,
					status: "error",
					error: err.digest ? `${base} (digest: ${err.digest})` : base
				};
			}
		}
		if (!options._prodServer && prerenderPoolAvailable()) {
			const poolSize = resolvePrerenderPoolSize(urlsToRender.length, concurrency);
			if (poolSize > 1) {
				renderPool = await startOptionalPrerenderServerPool(buildOutDir, poolSize, rscBundlePath, serverDir);
				if (renderPool) renderPorts = renderPool.ports;
			}
		}
		let completedApp = 0;
		const appResults = await runWithConcurrency(urlsToRender, concurrency, async (urlToRender) => {
			const result = await renderUrl(urlToRender);
			onProgress?.({
				completed: ++completedApp,
				total: urlsToRender.length,
				route: urlToRender.urlPath,
				status: result.status
			});
			return result;
		});
		results.push(...appResults);
		renderPool?.assertHealthy();
		const outputFiles = mode === "export" && metadataRoutes.length > 0 ? emitStaticMetadataFiles(metadataRoutes, outDir, config.basePath) : [];
		try {
			const notFoundPath = config.trailingSlash && !NOT_FOUND_SENTINEL_PATH.endsWith("/") ? `${NOT_FOUND_SENTINEL_PATH}/` : NOT_FOUND_SENTINEL_PATH;
			const notFoundRequest = new Request(`http://localhost${config.basePath ?? ""}${notFoundPath}`);
			const notFoundRes = await runWithHeadersContext(headersContextFromRequest(notFoundRequest), () => rscHandler(notFoundRequest));
			if (notFoundRes.status === 404) {
				const html404 = await notFoundRes.text();
				results.push({
					route: "/404",
					status: "rendered",
					outputFiles: emitStatic404Files(outDir, html404, config.trailingSlash),
					revalidate: false,
					router: "app"
				});
			}
		} catch (e) {
			renderPool?.recordRenderError(e);
		}
		renderPool?.assertHealthy();
		if (!skipManifest) writePrerenderIndex(results, manifestDir, {
			buildId: config.buildId,
			trailingSlash: config.trailingSlash
		});
		return {
			routes: results,
			...outputFiles.length > 0 ? { outputFiles } : {}
		};
	} finally {
		try {
			if (renderPool) await renderPool.close();
			setCacheHandler(previousHandler);
			if (ownedProdServerHandle) await new Promise((resolve) => ownedProdServerHandle.server.close(() => resolve()));
		} finally {
			restorePrerenderPhase();
		}
	}
}
function resolveRenderedCacheControl(requestCacheLife, cacheControl, fallbackExpireSeconds) {
	const sMaxage = parseCacheControlSeconds(cacheControl, "s-maxage");
	const staleWhileRevalidate = parseCacheControlSeconds(cacheControl, "stale-while-revalidate");
	const revalidate = requestCacheLife.revalidate ?? (staleWhileRevalidate === void 0 ? void 0 : sMaxage);
	return {
		expire: requestCacheLife.expire ?? resolveRenderedExpireSeconds({
			fallbackExpireSeconds,
			sMaxage,
			staleWhileRevalidate
		}),
		...revalidate === void 0 ? {} : { revalidate }
	};
}
function readPrerenderCacheLifeHeader(headers) {
	const value = headers.get(VINEXT_PRERENDER_CACHE_LIFE_HEADER);
	if (!value) return null;
	try {
		const parsed = JSON.parse(value);
		const cacheLife = {};
		if (typeof parsed.revalidate === "number" && Number.isFinite(parsed.revalidate)) cacheLife.revalidate = parsed.revalidate;
		if (typeof parsed.expire === "number" && Number.isFinite(parsed.expire)) cacheLife.expire = parsed.expire;
		if (typeof parsed.stale === "number" && Number.isFinite(parsed.stale) && parsed.stale >= 0) cacheLife.stale = parsed.stale;
		return cacheLife.revalidate === void 0 && cacheLife.expire === void 0 && cacheLife.stale === void 0 ? null : cacheLife;
	} catch {
		return null;
	}
}
/** Reads the special-error marker: the page's stored headers, or null. */
function readPrerenderSpecialErrorHeader(headers) {
	const value = headers.get(VINEXT_PRERENDER_SPECIAL_ERROR_HEADER);
	if (!value) return null;
	try {
		const parsed = JSON.parse(value);
		if (typeof parsed !== "object" || parsed === null) return null;
		const location = parsed.location;
		return { location: typeof location === "string" ? location : null };
	} catch {
		return null;
	}
}
function readPrerenderCacheTagsHeader(headers) {
	const value = headers.get(NEXT_CACHE_TAGS_HEADER);
	if (!value) return [];
	return [...new Set(value.split(",").filter(Boolean))];
}
function resolveRenderedExpireSeconds(options) {
	const { fallbackExpireSeconds, sMaxage, staleWhileRevalidate } = options;
	if (sMaxage === void 0 || staleWhileRevalidate === void 0) return fallbackExpireSeconds;
	return sMaxage + staleWhileRevalidate;
}
function parseCacheControlSeconds(cacheControl, directive) {
	for (const part of cacheControl.split(",")) {
		const [rawName, rawValue] = part.trim().split("=", 2);
		if (rawName.trim().toLowerCase() !== directive) continue;
		if (rawValue === void 0) return void 0;
		const value = Number(rawValue.trim());
		if (!Number.isFinite(value) || value < 0) return void 0;
		return value;
	}
}
/**
* Write `vinext-prerender.json` to `outDir`.
*
* Contains a flat list of route results used during testing and as a seed for
* ISR cache population at production startup. The `buildId` is included so
* the seeding function can construct matching cache keys.
*/
function writePrerenderIndex(routes, outDir, options) {
	const { buildId, trailingSlash } = options ?? {};
	const indexRoutes = routes.map((r) => {
		if (r.status === "rendered") return {
			route: r.route,
			status: r.status,
			revalidate: r.revalidate,
			...typeof r.revalidate === "number" ? { expire: r.expire } : {},
			...typeof r.stale === "number" ? { stale: r.stale } : {},
			router: r.router,
			...r.tags && r.tags.length > 0 ? { tags: r.tags } : {},
			...r.routeSegments ? { routeSegments: r.routeSegments } : {},
			...r.headers ? { headers: r.headers } : {},
			...typeof r.responseStatus === "number" ? { responseStatus: r.responseStatus } : {},
			...r.notFound ? { notFound: true } : {},
			...r.redirectProps ? { redirectProps: r.redirectProps } : {},
			...r.locale ? { locale: r.locale } : {},
			...r.path ? { path: r.path } : {},
			...r.fallback ? { fallback: true } : {}
		};
		if (r.status === "skipped") return {
			route: r.route,
			status: r.status,
			reason: r.reason
		};
		return {
			route: r.route,
			status: r.status,
			error: r.error
		};
	});
	const index = {
		...buildId ? { buildId } : {},
		...typeof trailingSlash === "boolean" ? { trailingSlash } : {},
		routes: indexRoutes,
		pregeneratedConcretePaths: buildPregeneratedConcretePathTable({ routes: indexRoutes })
	};
	fs.writeFileSync(path.join(outDir, "vinext-prerender.json"), JSON.stringify(index, null, 2), "utf-8");
}
//#endregion
export { buildUrlFromParams, extractRscPayloadFromPrerenderedHtml, layoutOnlyParamSets, localizePagesPath, prerenderApp, prerenderPages, readPrerenderSecret, resolveParentParams, routeStaticParamSets, validateDiscoveredParams, writePrerenderIndex };
