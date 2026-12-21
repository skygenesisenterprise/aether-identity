import { closeAfterResponse, createRequestContext, getRequestContext, runWithRequestContext, runWithUnifiedStateMutation } from "../shims/unified-request-context.js";
import { PRERENDER_REVALIDATE_HEADER } from "../utils/protocol-headers.js";
import { notFoundResponse } from "./http-error-responses.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { workUnitAsyncStorage } from "../shims/internal/work-unit-async-storage.js";
import { reportRequestError } from "./instrumentation.js";
import { beginRouteCacheability, getRouteCacheabilityDynamicReason } from "../shims/cacheability-classification.js";
import { applyCdnResponseBuildIdentityHeaders } from "./cache-control.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { coalesceOnDemandResponse } from "./isr-cache.js";
import { markDynamicUsage } from "../shims/internal/headers-state.js";
import { consumeDynamicUsage, getActiveDraftModeState, getAndClearPendingCookies, getDraftModeCookieHeader, isDraftModeRequest, restoreDraftModeCookieHeader, setHeadersAccessPhase } from "../shims/headers.js";
import { _drainPendingRevalidations } from "../shims/cache-request-state.js";
import { ensureFetchPatch, getCollectedFetchTags, setCurrentFetchCacheMode, setCurrentFetchRevalidate, setCurrentFetchSoftTags, setCurrentForceDynamicFetchDefault } from "../shims/fetch-cache.js";
import { resolveAppRouteHandlerFetchCacheMode } from "./app-segment-config.js";
import { traceResponseStart } from "./response-start-tracing.js";
import { applyRouteHandlerMiddlewareContext, finalizeRouteHandlerResponse } from "./app-route-handler-response.js";
import { setNavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { makeThenableParams } from "../shims/thenable-params.js";
import { buildAppStaticParamsTags, buildPageCacheTags } from "./implicit-tags.js";
import { markRouteMissResponse } from "./route-miss-response.js";
import { isKnownDynamicAppRoute, isValidHTTPMethod } from "./app-route-handler-runtime.js";
import { getAppRouteHandlerRevalidateSeconds, hasAppRouteHandlerDefaultExport, hasNonStaticAppRouteHandlerMethods, resolveAppRouteHandlerMethod, resolveAppRouteHandlerStaticParamsEnforcement, shouldReadAppRouteHandlerCache } from "./app-route-handler-policy.js";
import { createStaticGenerationHeadersContext } from "./app-static-generation.js";
import { applyDraftModeCachePolicy, executeAppRouteHandler } from "./app-route-handler-execution.js";
import { readAppRouteHandlerCacheResponse } from "./app-route-handler-cache.js";
//#region src/server/app-route-handler-dispatch.ts
function isAppRouteHandlerFunction(value) {
	return typeof value === "function";
}
function encodeAppRouteParams(params) {
	const encoded = Object.create(null);
	for (const [key, value] of Object.entries(params)) encoded[key] = Array.isArray(value) ? value.map((item) => encodeURIComponent(item)) : encodeURIComponent(value);
	return encoded;
}
/**
* Runs a route's generateStaticParams as Next.js does, in a work store of its
* own: root params come only from parent params, which a route handler's
* generator has none of, request APIs throw because there is no request, and
* its fetches leave the request's tags, revalidate and dynamic-usage
* observations alone.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/static-paths/app.ts
*/
function runStaticParamsGeneration(handler, pattern, routeSegments, fn) {
	const afterPromises = [];
	let afterTaskError = null;
	let generatorContext;
	const generate = async () => {
		let result;
		try {
			result = await workUnitAsyncStorage.run({ type: "generate-static-params" }, fn);
		} catch (error) {
			if (generatorContext) {
				generatorContext.afterContext.cancelled = true;
				generatorContext.afterContext.callbacks.length = 0;
				closeAfterResponse(generatorContext);
			}
			throw error;
		}
		if (generatorContext) {
			await closeAfterResponse(generatorContext);
			while (afterPromises.length > 0) {
				await Promise.all(afterPromises.splice(0));
				await closeAfterResponse(generatorContext);
			}
		}
		if (afterTaskError) throw afterTaskError.error;
		return result;
	};
	return runWithUnifiedStateMutation((ctx) => {
		generatorContext = ctx;
		ctx.afterContext = {
			callbacks: [],
			responseClosed: false,
			pendingCallbacks: 0,
			pendingPromises: 0,
			completion: null,
			resolveCompletion: null,
			waitUntil: (promise) => afterPromises.push(promise),
			onTaskError: (error) => {
				afterTaskError ??= { error };
			}
		};
		ctx.rootParams = {};
		ctx.currentRequestTags = [];
		ctx.currentFetchSoftTags = buildAppStaticParamsTags(routeSegments, "route");
		ctx.dynamicFetchUrls = /* @__PURE__ */ new Set();
		ctx.isFetchDedupeActive = true;
		ctx.currentFetchDedupeEntries = /* @__PURE__ */ new Map();
		ctx.nextFetchId = 1;
		ctx.isOnDemandRevalidate = false;
		ctx.requestCache = /* @__PURE__ */ new WeakMap();
		ctx._privateCache = /* @__PURE__ */ new Map();
		ctx.headersContext = {
			headers: new Headers(),
			cookies: /* @__PURE__ */ new Map(),
			staticParamsRoute: pattern,
			accessError: /* @__PURE__ */ new Error(`Route ${pattern} used a request API such as \`headers()\`, \`cookies()\`, \`connection()\` or \`draftMode()\` inside \`generateStaticParams\`. This is not supported because \`generateStaticParams\` runs at build time without an HTTP request. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context`)
		};
		ctx.dynamicUsageDetected = false;
		ctx.renderDynamicLatch = {
			dynamic: false,
			listeners: /* @__PURE__ */ new Set()
		};
		ctx.renderRequestApiUsage = /* @__PURE__ */ new Set();
		ctx.currentFetchCacheMode = resolveAppRouteHandlerFetchCacheMode(handler);
		ctx.currentFetchRevalidate = null;
		ctx.currentForceDynamicFetchDefault = false;
	}, generate);
}
/**
* Whether a route handler rejects these params under `dynamicParams = false`,
* where Next.js throws `NoFallbackError` and resumes routing. Draft mode skips
* the check, so the caller decides whether to run it.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/templates/app-route.ts
*/
async function isAppRouteHandlerParamsMiss(options) {
	const { handler } = options;
	if (resolveAppRouteHandlerStaticParamsEnforcement(handler, options.isProduction) === "skip") return false;
	const patternParts = options.pattern.split("/");
	const { routePatternOptionalCatchAllParamNames, routePatternParamNames, validateAppPageDynamicParams } = await import("./app-page-request.js");
	return await runStaticParamsGeneration(handler, options.pattern, options.routeSegments, () => validateAppPageDynamicParams({
		enforceStaticParamsOnly: true,
		generateStaticParams: handler.generateStaticParams,
		isDynamicRoute: true,
		optionalCatchAllParamNames: routePatternOptionalCatchAllParamNames(patternParts),
		params: encodeAppRouteParams(options.params),
		requiredParamNames: routePatternParamNames(patternParts)
	})) !== null;
}
function buildRouteHandlerPageCacheTags(pathname, extraTags, routeSegments) {
	return buildPageCacheTags(pathname, extraTags, routeSegments, "route");
}
async function runInRouteHandlerRevalidationContext(options, renderFn) {
	const headersContext = createStaticGenerationHeadersContext({
		draftModeEnabled: false,
		draftModeSecret: options.draftModeSecret,
		dynamicConfig: options.dynamicConfig,
		routeKind: "route",
		routePattern: options.routePattern
	});
	const requestContext = createRequestContext({
		headersContext,
		executionContext: getRequestExecutionContext(),
		phase: "route-handler",
		unstableCacheRevalidation: "foreground"
	});
	const revalidation = runWithRequestContext(requestContext, () => runInWorkStoreScope(async () => {
		ensureFetchPatch();
		setCurrentFetchSoftTags(buildRouteHandlerPageCacheTags(options.cleanPathname, [], options.routeSegments));
		setCurrentFetchCacheMode(options.fetchCacheMode);
		setCurrentFetchRevalidate(options.revalidateSeconds);
		setCurrentForceDynamicFetchDefault(options.dynamicConfig === "force-dynamic");
		try {
			await renderFn();
		} finally {
			await _drainPendingRevalidations();
		}
	}));
	try {
		await revalidation;
	} finally {
		await closeAfterResponse(requestContext);
	}
}
async function dispatchAppRouteHandler(options) {
	return traceResponseStart(await dispatchAppRouteHandlerImpl(options));
}
async function dispatchAppRouteHandlerImpl(options) {
	const { route } = options;
	const handler = route.routeHandler;
	const method = options.request.method.toUpperCase();
	if (method === "GET" || method === "HEAD") beginRouteCacheability("app-route", route.pattern);
	const configuredRevalidateSeconds = getAppRouteHandlerRevalidateSeconds(handler);
	const revalidateSeconds = hasNonStaticAppRouteHandlerMethods(handler) ? null : configuredRevalidateSeconds;
	const isDevelopment = options.isDevelopment ?? process.env.NODE_ENV === "development";
	const isProduction = options.isProduction ?? process.env.NODE_ENV === "production";
	const appendResponseLink = handler.runtime === "edge" || handler.runtime === "experimental-edge";
	const isDraftMode = getActiveDraftModeState() ?? isDraftModeRequest(options.request, options.draftModeSecret);
	const initialDraftModeCookie = getDraftModeCookieHeader();
	const hasDraftModeTransition = initialDraftModeCookie != null;
	const finalizeFrameworkResponse = (response, isHead = false) => {
		const finalized = finalizeRouteHandlerResponse(response, {
			pendingCookies: getAndClearPendingCookies(),
			draftCookie: initialDraftModeCookie,
			isHead
		});
		options.clearRequestContext();
		return applyCdnResponseBuildIdentityHeaders(applyDraftModeCachePolicy(applyRouteHandlerMiddlewareContext(finalized, options.middlewareContext, { appendResponseLink }), isDraftMode || hasDraftModeTransition));
	};
	const rejectUnlistedParams = async () => {
		const params = options.params;
		if (params === null || isDraftMode) return null;
		if (!await isAppRouteHandlerParamsMiss({
			handler,
			isProduction,
			params,
			pattern: route.pattern,
			routeSegments: route.routeSegments
		})) return null;
		setCurrentFetchSoftTags([]);
		setCurrentFetchCacheMode(null);
		setCurrentFetchRevalidate(null);
		setCurrentForceDynamicFetchDefault(false);
		if (options.resumeRoutingAfterMiss?.()) {
			if (initialDraftModeCookie) restoreDraftModeCookieHeader(initialDraftModeCookie);
			return new Response(null, { status: 404 });
		}
		if (!options.renderNotFound) return markRouteMissResponse(finalizeFrameworkResponse(notFoundResponse()));
		const miss = markRouteMissResponse(await options.renderNotFound());
		if (initialDraftModeCookie) miss.headers.append("Set-Cookie", initialDraftModeCookie);
		return miss;
	};
	if (hasAppRouteHandlerDefaultExport(handler) && isDevelopment) console.error("[vinext] Detected default export in route handler " + route.pattern + ". Export a named export for each HTTP method instead.");
	const fetchCacheMode = resolveAppRouteHandlerFetchCacheMode(handler);
	setCurrentFetchCacheMode(fetchCacheMode);
	setCurrentFetchRevalidate(configuredRevalidateSeconds);
	setCurrentForceDynamicFetchDefault(handler.dynamic === "force-dynamic");
	if (!isValidHTTPMethod(method)) return await rejectUnlistedParams() ?? finalizeFrameworkResponse(new Response(null, { status: 400 }));
	const { allowHeaderForOptions, handlerFn, isAutoHead, shouldAutoRespondToOptions } = resolveAppRouteHandlerMethod(handler, method);
	if (shouldAutoRespondToOptions) return await rejectUnlistedParams() ?? finalizeFrameworkResponse(new Response(null, {
		status: 204,
		headers: { Allow: allowHeaderForOptions }
	}));
	const resolvedHandlerFn = isAppRouteHandlerFunction(handlerFn) ? handlerFn : void 0;
	const isOnDemandRevalidate = isOnDemandRevalidateRequest(options.request.headers.get(PRERENDER_REVALIDATE_HEADER));
	const isStoredRoute = options.bypassSharedCache !== true && revalidateSeconds !== null && !getRouteCacheabilityDynamicReason() && shouldReadAppRouteHandlerCache({
		dynamicConfig: handler.dynamic,
		handlerFn: resolvedHandlerFn,
		isAutoHead,
		isKnownDynamic: isKnownDynamicAppRoute(route.pattern),
		isDraftMode: isDraftMode || hasDraftModeTransition,
		isProduction,
		method,
		revalidateSeconds
	});
	const shouldReadRouteCache = isStoredRoute && !isOnDemandRevalidate;
	const revalidateReason = isOnDemandRevalidate ? "on-demand" : shouldReadRouteCache && revalidateSeconds !== Infinity ? "stale" : void 0;
	let isRevalidation = isStoredRoute && isOnDemandRevalidate;
	if (shouldReadRouteCache && resolvedHandlerFn) {
		const cachedRouteResponse = await readAppRouteHandlerCacheResponse({
			basePath: options.basePath,
			buildPageCacheTags(pathname, extraTags) {
				return buildRouteHandlerPageCacheTags(pathname, extraTags, route.routeSegments);
			},
			cleanPathname: options.cleanPathname,
			clearRequestContext: options.clearRequestContext,
			consumeDynamicUsage,
			dynamicConfig: handler.dynamic,
			getCollectedFetchTags,
			handlerFn: resolvedHandlerFn,
			i18n: options.i18n,
			trailingSlash: options.trailingSlash,
			skipTrailingSlashRedirect: options.skipTrailingSlashRedirect,
			isAutoHead,
			appendResponseLink,
			isrDebug: options.isrDebug,
			async isrGet(key) {
				const entry = await options.isrGet(key);
				isRevalidation = entry?.value.value?.kind === "APP_ROUTE";
				return entry;
			},
			isrRouteKey: options.isrRouteKey,
			isrSet: options.isrSet,
			markDynamicUsage,
			middlewareContext: options.middlewareContext,
			params: options.params,
			requestUrl: options.request.url,
			revalidateSearchParams: options.searchParams,
			expireSeconds: options.expireSeconds,
			revalidateSeconds,
			routePattern: route.pattern,
			runInRevalidationContext(renderFn) {
				return runInRouteHandlerRevalidationContext({
					cleanPathname: options.cleanPathname,
					draftModeSecret: options.draftModeSecret,
					dynamicConfig: handler.dynamic,
					fetchCacheMode,
					revalidateSeconds,
					routePattern: route.pattern,
					routeSegments: route.routeSegments
				}, renderFn);
			},
			scheduleBackgroundRegeneration(key, renderFn) {
				options.scheduleBackgroundRegeneration(key, renderFn, {
					routerKind: "App Router",
					routePath: route.pattern,
					routeType: "route"
				});
			},
			setHeadersAccessPhase,
			setNavigationContext
		});
		if (cachedRouteResponse) return applyCdnResponseBuildIdentityHeaders(cachedRouteResponse);
	}
	const unlistedParamsResponse = await rejectUnlistedParams();
	if (unlistedParamsResponse) return unlistedParamsResponse;
	if (resolvedHandlerFn) {
		const handlerOptions = {
			isRevalidation,
			basePath: options.basePath,
			bypassSharedCache: options.bypassSharedCache,
			buildPageCacheTags(pathname, extraTags) {
				return buildRouteHandlerPageCacheTags(pathname, extraTags, route.routeSegments);
			},
			cleanPathname: options.cleanPathname,
			clearRequestContext: options.clearRequestContext,
			consumeDynamicUsage,
			draftModeSecret: options.draftModeSecret,
			executionContext: getRequestExecutionContext(),
			getAndClearPendingCookies,
			getCollectedFetchTags,
			getActiveDraftModeState,
			getDraftModeCookieHeader,
			handler,
			handlerFn: resolvedHandlerFn,
			i18n: options.i18n,
			trailingSlash: options.trailingSlash,
			skipTrailingSlashRedirect: options.skipTrailingSlashRedirect,
			isAutoHead,
			initialDraftModeCookie,
			isDraftMode,
			isProduction,
			isrDebug: options.isrDebug,
			isrRouteKey: options.isrRouteKey,
			isrSet: options.isrSet,
			markDynamicUsage,
			method,
			middlewareContext: options.middlewareContext,
			middlewareRequestHeaders: options.middlewareRequestHeaders,
			params: options.params === null ? null : makeThenableParams(options.params),
			reportRequestError(error, request, context) {
				return reportRequestError(error, request, context);
			},
			request: options.request,
			requestSignal: getRequestContext().requestSignal ?? void 0,
			expireSeconds: options.expireSeconds,
			revalidateSeconds,
			revalidateReason,
			routePattern: route.pattern,
			setHeadersAccessPhase
		};
		const runHandler = async () => applyCdnResponseBuildIdentityHeaders(await executeAppRouteHandler(handlerOptions));
		if (isOnDemandRevalidate && isStoredRoute) return coalesceOnDemandResponse(`${method}:${options.isrRouteKey(options.cleanPathname)}`, method, runHandler);
		return runHandler();
	}
	return finalizeFrameworkResponse(new Response(null, { status: 405 }));
}
//#endregion
export { dispatchAppRouteHandler };
