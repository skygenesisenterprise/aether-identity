import { markFullyBufferedBody } from "./fully-buffered-response.js";
import { closeAfterResponse, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { VINEXT_METADATA_ROUTE_CACHE_HEADER } from "./headers.js";
import { notFoundResponse } from "./http-error-responses.js";
import { decodeMatchedParams, normalizePathnameForRouteMatch } from "../routing/utils.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { beginRouteCacheability, markRouteCacheabilityExplicitResponsePolicy, markRouteCacheabilityResponseBodyComplete, recordRouteCacheability } from "../shims/cacheability-classification.js";
import { NEVER_CACHE_CONTROL, applyCdnResponseHeaders, hasCdnResponsePolicy } from "./cache-control.js";
import { buildAppRouteMissIsrCacheControl } from "./isr-decision.js";
import { coalesceOnDemandResponse, isrCacheControl } from "./isr-cache.js";
import { resolveClientStaleTimeSeconds } from "../utils/cache-control-metadata.js";
import { isRenderDynamicLatched } from "../shims/internal/headers-state.js";
import { getActiveDraftModeState, getHeadersContext, hasDraftModeCookieHeader, replaceHeadersContext } from "../shims/headers.js";
import { _consumeRequestScopedCacheLife, _isOnDemandRevalidate } from "../shims/cache-request-state.js";
import { ensureFetchPatch, getCollectedFetchTags, setCurrentFetchSoftTags } from "../shims/fetch-cache.js";
import { applyPrerenderCacheLifeHeader, applyPrerenderCacheTagsHeader } from "./prerender-cache-life-header.js";
import { isValidMetadataImageId, manifestToJson, matchMetadataRoutePattern, robotsToText, sitemapToXml } from "./metadata-routes.js";
import { buildAppRouteCacheValue, buildRouteHandlerCachedResponse, stripRouteHandlerFramingHeaders } from "./app-route-handler-response.js";
import { canonicalizeAppPageParams } from "./app-page-segment-state.js";
import { buildPageCacheTags } from "./implicit-tags.js";
import { createStaticGenerationHeadersContext } from "./app-static-generation.js";
import { completeAppRouteHandlerResponse } from "./app-route-handler-execution.js";
//#region src/server/metadata-route-response.ts
function isOuterMetadataCacheEnabled() {
	return process.env.NODE_ENV !== "development";
}
const routeFunctionCache = /* @__PURE__ */ new WeakMap();
const userMetadataResponses = /* @__PURE__ */ new WeakSet();
const USE_CACHE_FUNCTION_SYMBOL = Symbol.for("vinext.useCacheFunction");
const CACHE_HEADERS = {
	noCache: "no-cache, no-store",
	revalidate: "public, max-age=0, must-revalidate"
};
function isObject(value) {
	return typeof value === "object" && value !== null;
}
function readFunction(module, key) {
	if (!module) return null;
	const value = Reflect.get(module, key);
	if (typeof value !== "function") return null;
	const fn = (props) => Reflect.apply(value, module, [props]);
	if (Reflect.get(value, USE_CACHE_FUNCTION_SYMBOL) === true) Reflect.set(fn, USE_CACHE_FUNCTION_SYMBOL, true);
	return fn;
}
function isSitemapEntries(value) {
	return Array.isArray(value);
}
function isRobotsConfig(value) {
	return isObject(value) && !Array.isArray(value);
}
function isManifestConfig(value) {
	return isObject(value) && !Array.isArray(value);
}
function isImageMetadataRoute(route) {
	return route.type === "icon" || route.type === "apple-icon" || route.type === "opengraph-image" || route.type === "twitter-image";
}
function metadataRouteCacheHeader(route) {
	if (route.isDynamic && isImageMetadataRoute(route) && process.env.NODE_ENV === "development") return CACHE_HEADERS.noCache;
	return CACHE_HEADERS.revalidate;
}
function beginMetadataRouteCacheability(route) {
	const dynamic = route.module?.dynamic;
	if (dynamic === "force-static" || dynamic === "error") {
		const current = getHeadersContext();
		const staticContext = createStaticGenerationHeadersContext({
			dynamicConfig: dynamic,
			routeKind: "route",
			routePattern: route.servedUrl,
			draftModeEnabled: getActiveDraftModeState() ?? void 0,
			draftModeSecret: current?.draftModeSecret
		});
		replaceHeadersContext(staticContext);
	}
	beginRouteCacheability("app-route", route.patternParts ? `/${route.patternParts.join("/")}` : route.servedUrl);
}
function getMetadataRouteFunctions(route) {
	const cached = routeFunctionCache.get(route);
	if (cached) return cached;
	const generateImageMetadata = route.isDynamic && isImageMetadataRoute(route) ? readFunction(route.module, "generateImageMetadata") : null;
	const functions = {
		defaultExport: route.isDynamic ? readFunction(route.module, "default") : null,
		dynamicParams: route.isDynamic && typeof route.module?.dynamicParams === "boolean" ? route.module.dynamicParams : void 0,
		generateImageMetadata,
		generateStaticParams: route.isDynamic ? readFunction(route.module, "generateStaticParams") : null,
		generateSitemaps: route.type === "sitemap" && route.isDynamic ? readFunction(route.module, "generateSitemaps") : null,
		hasGeneratedImageMetadata: route.isDynamic && isImageMetadataRoute(route) && Boolean(generateImageMetadata)
	};
	routeFunctionCache.set(route, functions);
	return functions;
}
/**
* Next.js compiles a metadata route into a Route Handler, and under a dynamic
* segment its build stores it only when the route's own module generates its
* params or is `force-static`/`error` (collectAppRouteSegments reads no parent
* layout). Its metadata loader adds generateStaticParams for
* generateImageMetadata. Probed on next@16.2.7: a parent layout's
* generateStaticParams, `revalidate` or `dynamicParams` leave the route
* dynamic. Generated sitemaps are only served below a static prefix.
*/
function isMetadataRouteStaticGenEnabled(route) {
	if (!route.isDynamic || !route.patternParts) return true;
	const functions = getMetadataRouteFunctions(route);
	return route.module?.dynamic === "force-static" || route.module?.dynamic === "error" || functions.generateStaticParams !== null || functions.generateImageMetadata !== null;
}
function isUseCacheFunction(value) {
	return value !== null && Reflect.get(value, USE_CACHE_FUNCTION_SYMBOL) === true;
}
/**
* Enumerate metadata URLs whose default export is an explicit public
* `"use cache"` function. These are safe to invoke during prerendering and the
* resulting response can be seeded as an App Route artifact.
*/
async function getPrerenderableMetadataRoutePaths(metadataRoutes) {
	const paths = [];
	for (const route of metadataRoutes) {
		if (!route.isDynamic || route.servedUrl.includes("[")) continue;
		const functions = getMetadataRouteFunctions(route);
		if (!isUseCacheFunction(functions.defaultExport)) continue;
		if (route.type !== "sitemap" || !functions.generateSitemaps) {
			paths.push({
				path: route.servedUrl,
				routePattern: route.servedUrl,
				routeSegments: route.routeSegments ?? []
			});
			continue;
		}
		const entries = await functions.generateSitemaps({});
		if (!Array.isArray(entries)) continue;
		const sitemapPrefix = route.servedUrl.slice(0, -4);
		for (const entry of entries) {
			if (!isObject(entry) || Reflect.get(entry, "id") == null) throw new Error("id property is required for every item returned from generateSitemaps");
			const id = String(Reflect.get(entry, "id"));
			if (!id || id.includes("/")) continue;
			paths.push({
				path: `${sitemapPrefix}/${encodeURIComponent(id)}.xml`,
				routePattern: route.servedUrl,
				routeSegments: route.routeSegments ?? []
			});
		}
	}
	return paths;
}
function getCachedMetadataRouteValue(entry) {
	const value = entry?.value.value;
	if (!value || value.kind !== "APP_ROUTE") return null;
	return value.headers["x-vinext-metadata-route-cache"] === "1" ? value : null;
}
function buildCachedMetadataRouteResponse(value, options) {
	return buildRouteHandlerCachedResponse(value, {
		...options,
		isHead: false
	});
}
function markMetadataRouteCacheValue(value) {
	value.headers[VINEXT_METADATA_ROUTE_CACHE_HEADER] = "1";
	return value;
}
function buildMetadataRouteTags(route, cleanPathname, collectedTags) {
	return buildPageCacheTags(cleanPathname, collectedTags, route.routeSegments ?? [], "route");
}
async function captureRenderedMetadataRoute(response, route, cleanPathname) {
	const isUserResponse = userMetadataResponses.has(response);
	let completed = false;
	if (isOuterMetadataCacheEnabled()) {
		const result = await completeAppRouteHandlerResponse(response);
		response = result.response;
		completed = result.completed;
		if (completed) markRouteCacheabilityResponseBodyComplete();
	}
	const browserCacheControl = response.headers.get("Cache-Control") ?? void 0;
	const hasUserPolicy = isUserResponse && hasCdnResponsePolicy(response.headers);
	if (hasUserPolicy) markRouteCacheabilityExplicitResponsePolicy();
	const observedCacheLife = _consumeRequestScopedCacheLife();
	const collectedTags = getCollectedFetchTags();
	const revalidate = typeof route.module?.revalidate === "number" ? route.module.revalidate : Infinity;
	const frameworkRevalidate = Math.min(observedCacheLife?.revalidate ?? Infinity, revalidate);
	const cacheLife = {
		...observedCacheLife,
		revalidate: frameworkRevalidate
	};
	const cacheable = (_isOnDemandRevalidate() || response.status < 400 || response.status === 404) && completed && !isRenderDynamicLatched() && !getActiveDraftModeState() && !hasDraftModeCookieHeader() && route.module?.dynamic !== "force-dynamic" && isMetadataRouteStaticGenEnabled(route) && frameworkRevalidate > 0 && !response.headers.has("set-cookie");
	const cacheControl = cacheable ? buildAppRouteMissIsrCacheControl(frameworkRevalidate, cacheLife?.expire) : NEVER_CACHE_CONTROL;
	if (isUserResponse && !hasUserPolicy) {
		response = new Response(response.body, {
			headers: new Headers(response.headers),
			status: response.status,
			statusText: response.statusText
		});
		applyCdnResponseHeaders(response.headers, { cacheControl: isOuterMetadataCacheEnabled() ? cacheControl : metadataRouteCacheHeader(route) });
	}
	recordRouteCacheability(cacheable ? {
		cacheable: true,
		cacheControl,
		tags: buildMetadataRouteTags(route, cleanPathname, collectedTags)
	} : {
		cacheable: false,
		dynamicUsage: true
	});
	if (process.env.VINEXT_PRERENDER === "1") {
		applyPrerenderCacheLifeHeader(response.headers, {
			...cacheLife,
			revalidate: cacheable ? frameworkRevalidate : 0
		});
		applyPrerenderCacheTagsHeader(response.headers, collectedTags);
	}
	return {
		browserCacheControl,
		cacheLife,
		cacheable,
		collectedTags,
		response
	};
}
async function writeRenderedMetadataRoute(options, route, routeKey, rendered, previousEntry) {
	if (!options.isrSet || !rendered.cacheable) return;
	const previousCacheControl = previousEntry?.value.cacheControl;
	const revalidate = rendered.cacheLife?.revalidate ?? previousCacheControl?.revalidate ?? (typeof route.module?.revalidate === "number" ? route.module.revalidate : false);
	const expire = rendered.cacheLife?.expire ?? previousCacheControl?.expire;
	const stale = resolveClientStaleTimeSeconds(rendered.cacheLife) ?? previousCacheControl?.stale;
	const value = markMetadataRouteCacheValue(await buildAppRouteCacheValue(rendered.response, rendered.browserCacheControl));
	await options.isrSet(routeKey, value, {
		cacheControl: isrCacheControl(revalidate === Infinity ? false : revalidate, {
			...typeof expire === "number" ? { expireSeconds: expire } : {},
			...typeof stale === "number" ? { staleSeconds: stale } : {}
		}),
		tags: buildMetadataRouteTags(route, options.cleanPathname, rendered.collectedTags)
	});
}
async function runMetadataRouteRegeneration(options, route, render, routeKey, previousEntry, executionContext) {
	const requestContext = createRequestContext({ executionContext });
	try {
		await runWithRequestContext(requestContext, () => runInWorkStoreScope(async () => {
			ensureFetchPatch();
			beginMetadataRouteCacheability(route);
			setCurrentFetchSoftTags(buildMetadataRouteTags(route, options.cleanPathname, []));
			const rendered = await render();
			if (rendered) try {
				await writeRenderedMetadataRoute(options, route, routeKey, rendered, previousEntry);
			} finally {
				rendered.response.body?.cancel().catch(() => {});
			}
		}));
	} finally {
		await closeAfterResponse(requestContext);
	}
}
/** The outer ISR key for a matched metadata route, or null if it's never cached. */
function getOuterMetadataCacheKey(options, route) {
	if (!isOuterMetadataCacheEnabled() || !options.isrRouteKey || getActiveDraftModeState() || hasDraftModeCookieHeader() || route.module?.dynamic === "force-dynamic" || route.module?.revalidate === 0 || !isMetadataRouteStaticGenEnabled(route)) return null;
	return options.isrRouteKey(options.cleanPathname);
}
/**
* Renders a matched metadata route that wasn't served from the cache, and
* stores it. Concurrent on-demand revalidations of one entry share a single
* render, as Next.js batches ResponseCache work by its key and
* isOnDemandRevalidate.
*/
async function renderMetadataRouteMiss(options, route, render, cachedEntry) {
	const renderAndStore = async () => {
		const rendered = await render();
		if (!rendered) return null;
		await writeMetadataRouteMiss(options, route, rendered, cachedEntry);
		return stripRouteHandlerFramingHeaders(rendered.response);
	};
	const routeKey = _isOnDemandRevalidate() ? getOuterMetadataCacheKey(options, route) : null;
	if (routeKey === null || !options.isrSet) return renderAndStore();
	return coalesceOnDemandResponse(routeKey, "GET", renderAndStore);
}
async function readMatchedPrerenderedMetadataRouteResponse(options, route, render) {
	const routeKey = getOuterMetadataCacheKey(options, route);
	if (routeKey === null || !options.isrGet || _isOnDemandRevalidate()) return {
		cachedEntry: null,
		response: null
	};
	let cached;
	try {
		cached = await options.isrGet(routeKey);
	} catch (error) {
		console.error("[vinext] Metadata route ISR cache read error:", error);
		return {
			cachedEntry: null,
			response: null
		};
	}
	const value = getCachedMetadataRouteValue(cached);
	if (!cached || !value) return {
		cachedEntry: null,
		response: null
	};
	if (cached.isExpired) return {
		cachedEntry: cached,
		response: null
	};
	const revalidate = cached.value.cacheControl?.revalidate;
	const revalidateSeconds = typeof revalidate === "number" ? revalidate : Infinity;
	if (!cached.isStale) return {
		cachedEntry: cached,
		response: buildCachedMetadataRouteResponse(value, {
			cacheControl: cached.value.cacheControl,
			cacheState: "HIT",
			revalidateSeconds
		})
	};
	if (options.isrSet && options.scheduleBackgroundRegeneration) {
		const executionContext = getRequestExecutionContext();
		options.scheduleBackgroundRegeneration(routeKey, () => runMetadataRouteRegeneration(options, route, render, routeKey, cached, executionContext), {
			routerKind: "App Router",
			routePath: route.servedUrl,
			routeType: "route"
		});
	}
	return {
		cachedEntry: cached,
		response: buildCachedMetadataRouteResponse(value, {
			cacheControl: cached.value.cacheControl,
			cacheState: "STALE",
			revalidateSeconds
		})
	};
}
function isGeneratedSitemapPath(route, cleanPathname) {
	const prefix = route.servedUrl.slice(0, -4);
	if (!cleanPathname.startsWith(`${prefix}/`) || !cleanPathname.endsWith(".xml")) return false;
	const id = cleanPathname.slice(prefix.length + 1, -4);
	return id.length > 0 && !id.includes("/");
}
function matchMetadataRoute(route, cleanPathname, functions, getUrlParts) {
	if (route.patternParts) {
		const urlParts = getUrlParts();
		if (functions.hasGeneratedImageMetadata && urlParts.length > 0) {
			const params = matchMetadataRoutePattern(urlParts.slice(0, -1), route.patternParts);
			if (params) return {
				params,
				imageId: urlParts[urlParts.length - 1]
			};
		}
		const params = matchMetadataRoutePattern(urlParts, route.patternParts);
		return params ? {
			params,
			imageId: null
		} : null;
	}
	if (functions.hasGeneratedImageMetadata && cleanPathname.startsWith(`${route.servedUrl}/`)) {
		const imageSuffix = cleanPathname.slice(route.servedUrl.length + 1);
		if (!imageSuffix || imageSuffix.includes("/")) return null;
		return {
			params: Object.create(null),
			imageId: imageSuffix
		};
	}
	return cleanPathname === route.servedUrl ? {
		params: null,
		imageId: null
	} : null;
}
function metadataRouteRawParams(route, match, routePathname) {
	const urlParts = routePathname.split("/").filter(Boolean);
	if (match.imageId !== null) urlParts.pop();
	const params = Object.create(null);
	let urlIndex = 0;
	for (const part of route.patternParts ?? []) {
		if (!part.startsWith(":")) {
			urlIndex++;
			continue;
		}
		const isCatchAll = part.endsWith("+") || part.endsWith("*");
		const name = part.slice(1, isCatchAll ? -1 : void 0);
		if (!isCatchAll) {
			const value = urlParts[urlIndex++];
			if (value !== void 0) params[name] = value;
			continue;
		}
		const matchedValue = match.params?.[name];
		const valueCount = Array.isArray(matchedValue) ? matchedValue.length : matchedValue ? 1 : 0;
		if (valueCount > 0) params[name] = urlParts.slice(urlIndex, urlIndex + valueCount);
		urlIndex += valueCount;
	}
	return params;
}
function findGeneratedSitemapId(entries, rawId) {
	if (!Array.isArray(entries)) return null;
	for (const entry of entries) {
		if (!isObject(entry) || Reflect.get(entry, "id") == null) throw new Error("id property is required for every item returned from generateSitemaps");
		const id = Reflect.get(entry, "id");
		if (String(id) === rawId) return rawId;
	}
	return null;
}
function makeThenableMetadataRouteId(id) {
	return Object.assign(Promise.resolve(id), {
		toString() {
			return id;
		},
		valueOf() {
			return id;
		},
		[Symbol.toPrimitive]() {
			return id;
		}
	});
}
async function handleGeneratedSitemap(route, cleanPathname, functions) {
	if (!functions.generateSitemaps || !functions.defaultExport) return null;
	const sitemapPrefix = route.servedUrl.slice(0, -4);
	if (!cleanPathname.startsWith(`${sitemapPrefix}/`) || !cleanPathname.endsWith(".xml")) return null;
	const rawId = cleanPathname.slice(sitemapPrefix.length + 1, -4);
	if (rawId.includes("/")) return null;
	const matchedId = findGeneratedSitemapId(await functions.generateSitemaps({}), rawId);
	if (!matchedId) return notFoundResponse();
	const result = await functions.defaultExport({ id: makeThenableMetadataRouteId(matchedId) });
	if (result instanceof Response) {
		userMetadataResponses.add(result);
		return result;
	}
	if (!isSitemapEntries(result)) throw new TypeError("Metadata sitemap routes must return an array.");
	return markFullyBufferedBody(new Response(sitemapToXml(result), { headers: {
		"Content-Type": route.contentType,
		"Cache-Control": metadataRouteCacheHeader(route)
	} }));
}
function findGeneratedImageId(imageMetadata, imageId, servedUrl) {
	if (!Array.isArray(imageMetadata)) return null;
	for (const item of imageMetadata) {
		if (!isObject(item) || Reflect.get(item, "id") == null) throw new Error("id property is required for every item returned from generateImageMetadata");
		const itemId = String(Reflect.get(item, "id"));
		if (!isValidMetadataImageId(itemId)) {
			console.warn(`[vinext] Skipping metadata route ${servedUrl} image id "${itemId}" because metadata image ids must match /^[a-zA-Z0-9-_.]+$/.`);
			continue;
		}
		if (itemId === imageId) return itemId;
	}
	return null;
}
async function callDynamicMetadataRoute(route, match, makeThenableParams, functions) {
	if (!functions.defaultExport) {
		console.warn(`[vinext] Dynamic metadata route ${route.servedUrl} has no default export.`);
		return notFoundResponse();
	}
	const paramsThenable = makeThenableParams(match.params ?? {});
	let result;
	if (functions.hasGeneratedImageMetadata) {
		if (match.imageId === null || !isValidMetadataImageId(match.imageId)) return notFoundResponse();
		if (!functions.generateImageMetadata) return notFoundResponse();
		const matchedImageId = findGeneratedImageId(await functions.generateImageMetadata({ params: paramsThenable }), match.imageId, route.servedUrl);
		if (!matchedImageId) return notFoundResponse();
		result = await functions.defaultExport({
			params: paramsThenable,
			id: makeThenableMetadataRouteId(matchedImageId)
		});
	} else result = await functions.defaultExport({ params: paramsThenable });
	if (result instanceof Response) {
		userMetadataResponses.add(result);
		return result;
	}
	let body;
	if (route.type === "sitemap") {
		if (!isSitemapEntries(result)) throw new TypeError("Metadata sitemap routes must return an array.");
		body = sitemapToXml(result);
	} else if (route.type === "robots") {
		if (!isRobotsConfig(result)) throw new TypeError("Metadata robots routes must return an object.");
		body = robotsToText(result);
	} else if (route.type === "manifest") {
		if (!isManifestConfig(result)) throw new TypeError("Metadata manifest routes must return an object.");
		body = manifestToJson(result);
	} else if (isImageMetadataRoute(route)) throw new TypeError(`Dynamic metadata ${route.type} route ${route.servedUrl} must return a Response.`);
	else body = JSON.stringify(result);
	return markFullyBufferedBody(new Response(body, { headers: {
		"Content-Type": route.contentType,
		"Cache-Control": metadataRouteCacheHeader(route)
	} }));
}
function serveStaticMetadataRoute(route) {
	if (typeof route.fileDataBase64 !== "string") throw new Error(`[vinext] Static metadata route ${route.servedUrl} is missing embedded file data.`);
	try {
		const binary = atob(route.fileDataBase64);
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
		return markFullyBufferedBody(new Response(bytes, { headers: {
			"Content-Type": route.contentType,
			"Cache-Control": metadataRouteCacheHeader(route)
		} }));
	} catch (error) {
		const reason = error instanceof Error && error.message ? `: ${error.message}` : "";
		throw new Error(`[vinext] Failed to decode embedded metadata route file data for ${route.servedUrl}${reason}`, { cause: error });
	}
}
function isMetadataRouteRequestPath(metadataRoutes, cleanPathname) {
	let urlParts;
	const getUrlParts = () => urlParts ??= cleanPathname.split("/").filter(Boolean);
	for (const route of metadataRoutes) {
		const functions = getMetadataRouteFunctions(route);
		if (route.type === "sitemap" && route.isDynamic && functions.generateSitemaps && isGeneratedSitemapPath(route, cleanPathname)) return true;
		if (matchMetadataRoute(route, cleanPathname, functions, getUrlParts)) return true;
	}
	return false;
}
async function writeMetadataRouteMiss(options, route, rendered, cachedEntry) {
	if (process.env.VINEXT_PRERENDER === "1" || !isOuterMetadataCacheEnabled() || !rendered.cacheable || !options.isrRouteKey || !options.isrSet) return;
	try {
		await writeRenderedMetadataRoute(options, route, options.isrRouteKey(options.cleanPathname), {
			...rendered,
			response: rendered.response.clone()
		}, cachedEntry);
	} catch (error) {
		console.error("[vinext] Metadata route ISR cache write error:", error);
	}
}
async function handleMetadataRouteRequest(requestOptions) {
	const options = requestOptions.routePathname === requestOptions.cleanPathname ? {
		...requestOptions,
		cleanPathname: normalizePathnameForRouteMatch(requestOptions.cleanPathname)
	} : requestOptions;
	let urlParts;
	const getUrlParts = () => urlParts ??= options.cleanPathname.split("/").filter(Boolean);
	const routePathname = options.routePathname ?? options.cleanPathname;
	let routeUrlParts;
	const getRouteUrlParts = () => routeUrlParts ??= routePathname.split("/").filter(Boolean);
	let cacheOptions = options;
	const skipDecodedOwner = () => {
		cacheOptions = {
			...options,
			isrGet: void 0,
			isrRouteKey: void 0,
			isrSet: void 0
		};
	};
	for (const route of options.metadataRoutes) {
		const functions = getMetadataRouteFunctions(route);
		if (route.type === "sitemap" && route.isDynamic) {
			if (functions.generateSitemaps) {
				if (!isGeneratedSitemapPath(route, options.cleanPathname)) continue;
				if (!isGeneratedSitemapPath(route, routePathname)) skipDecodedOwner();
				else {
					beginMetadataRouteCacheability(route);
					const render = async () => {
						setCurrentFetchSoftTags(buildMetadataRouteTags(route, options.cleanPathname, []));
						const response = await handleGeneratedSitemap(route, options.cleanPathname, functions);
						return response ? captureRenderedMetadataRoute(response, route, options.cleanPathname) : null;
					};
					const cached = await readMatchedPrerenderedMetadataRouteResponse(cacheOptions, route, render);
					if (cached.response) return cached.response;
					const response = await renderMetadataRouteMiss(cacheOptions, route, render, cached.cachedEntry);
					if (response) return response;
				}
				continue;
			}
		}
		const match = matchMetadataRoute(route, options.cleanPathname, functions, getUrlParts);
		if (!match) continue;
		if (!matchMetadataRoute(route, routePathname, functions, getRouteUrlParts)) {
			skipDecodedOwner();
			continue;
		}
		beginMetadataRouteCacheability(route);
		const rawParams = route.patternParts ? metadataRouteRawParams(route, match, routePathname) : Object.create(null);
		if (route.patternParts) {
			const runtimeParams = { ...rawParams };
			decodeMatchedParams(runtimeParams);
			match.params = runtimeParams;
		}
		const render = async () => {
			setCurrentFetchSoftTags(buildMetadataRouteTags(route, options.cleanPathname, []));
			return captureRenderedMetadataRoute(route.isDynamic ? await callDynamicMetadataRoute(route, match, options.makeThenableParams, functions) : serveStaticMetadataRoute(route), route, options.cleanPathname);
		};
		const cached = await readMatchedPrerenderedMetadataRouteResponse(cacheOptions, route, render);
		if (cached.response) return cached.response;
		if (route.isDynamic && isImageMetadataRoute(route) && functions.dynamicParams === false) {
			const validationParams = { ...rawParams };
			canonicalizeAppPageParams(validationParams);
			const { routePatternOptionalCatchAllParamNames, routePatternParamNames, validateAppPageDynamicParams } = await import("./app-page-request.js");
			const dynamicParamsResponse = await validateAppPageDynamicParams({
				enforceStaticParamsOnly: true,
				generateStaticParams: functions.generateStaticParams,
				isDynamicRoute: Boolean(route.patternParts),
				optionalCatchAllParamNames: routePatternOptionalCatchAllParamNames(route.patternParts ?? []),
				params: validationParams,
				requiredParamNames: routePatternParamNames(route.patternParts ?? [])
			});
			if (dynamicParamsResponse) return dynamicParamsResponse;
		}
		return renderMetadataRouteMiss(cacheOptions, route, render, cached.cachedEntry);
	}
	return null;
}
//#endregion
export { getPrerenderableMetadataRoutePaths, handleMetadataRouteRequest, isMetadataRouteRequestPath };
