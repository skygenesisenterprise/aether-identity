import { isFullyBufferedBody } from "./fully-buffered-response.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { frameworkTracer } from "./tracer.js";
import { logRequestError } from "./request-error-log.js";
import { getRouteCacheabilityCaptureOptions, getRouteCacheabilityDynamicReason, isRouteCacheabilityEvaluation, markRouteCacheabilityExplicitResponsePolicy, markRouteCacheabilityResponseBodyComplete, recordRouteCacheability } from "../shims/cacheability-classification.js";
import { NEVER_CACHE_CONTROL, applyCdnResponseHeaders, hasCdnResponsePolicy, hasExplicitNonCacheableResponsePolicy } from "./cache-control.js";
import { buildAppRouteMissIsrCacheControl } from "./isr-decision.js";
import { isrCacheControl, resolveRouteExpireSeconds } from "./isr-cache.js";
import { isDraftModeRequest, setHeadersContext } from "../shims/headers.js";
import { _drainPendingRevalidations } from "../shims/cache-request-state.js";
import { copyLinkHeaderProvenance } from "./app-response-header-provenance.js";
import { applyRouteHandlerMiddlewareContext, applyRouteHandlerRevalidateHeader, assertSupportedAppRouteHandlerResponse, buildAppRouteCacheValue, finalizeRouteHandlerResponse, markRouteHandlerCacheMiss, stripAppRouteHandlerRouteMissMarker } from "./app-route-handler-response.js";
import { runWithRootParamsUsage } from "../shims/root-params.js";
import { isPossibleAppRouteActionRequest } from "./app-action-request.js";
import { createTrackedAppRouteRequest, markKnownDynamicAppRoute } from "./app-route-handler-runtime.js";
import { resolveAppRouteHandlerSpecialError, shouldApplyAppRouteHandlerRevalidateHeader, shouldCompleteAppRouteHandlerResponse, shouldWriteAppRouteHandlerCache } from "./app-route-handler-policy.js";
import { createStaticGenerationHeadersContext, getAppRouteStaticGenerationErrorMessage } from "./app-static-generation.js";
import { CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT } from "./cacheability-limits.js";
//#region src/server/app-route-handler-execution.ts
function hasExplicitCacheableResponsePolicy(headers) {
	return !hasExplicitNonCacheableResponsePolicy(headers) && hasCdnResponsePolicy(headers);
}
async function completeAppRouteHandlerResponse(response) {
	if (isFullyBufferedBody(response)) return {
		completed: true,
		response
	};
	const { captureCacheabilityAdmissionBody } = await import("./cacheability-request.js");
	const captureOptions = getRouteCacheabilityCaptureOptions();
	const captured = await captureCacheabilityAdmissionBody(response.body, captureOptions?.captureDeadlineAt ?? Date.now() + 2e4, CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT, captureOptions?.captureBudget);
	const completed = new Response(captured.body, {
		headers: response.headers,
		status: response.status,
		statusText: response.statusText
	});
	copyLinkHeaderProvenance(response.headers, completed.headers);
	return {
		completed: captured.kind === "captured",
		response: completed
	};
}
function deferAppRouteHandlerCleanup(response, cleanup) {
	if (!response.body) {
		cleanup();
		return response;
	}
	const reader = response.body.getReader();
	let cleaned = false;
	const cleanOnce = async () => {
		if (cleaned) return;
		cleaned = true;
		reader.releaseLock();
		await cleanup();
	};
	const body = new ReadableStream({
		async pull(controller) {
			try {
				const result = await reader.read();
				if (result.done) {
					await cleanOnce();
					controller.close();
				} else controller.enqueue(result.value);
			} catch (error) {
				await cleanOnce();
				controller.error(error);
			}
		},
		async cancel(reason) {
			try {
				await reader.cancel(reason);
			} finally {
				await cleanOnce();
			}
		}
	}, { highWaterMark: 0 });
	const deferred = new Response(body, {
		headers: response.headers,
		status: response.status,
		statusText: response.statusText
	});
	copyLinkHeaderProvenance(response.headers, deferred.headers);
	return deferred;
}
function applyDraftModeCachePolicy(response, isDraftMode) {
	if (!isDraftMode) return response;
	const headers = new Headers(response.headers);
	applyCdnResponseHeaders(headers, { cacheControl: NEVER_CACHE_CONTROL });
	const result = new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
	copyLinkHeaderProvenance(response.headers, result.headers);
	return result;
}
function configureAppRouteStaticGenerationContext(options) {
	if (options.dynamicConfig === "force-static" || options.dynamicConfig === "error") {
		const isDraftMode = options.isDraftMode ?? (options.draftModeSecret !== void 0 && isDraftModeRequest(options.request, options.draftModeSecret));
		setHeadersContext(createStaticGenerationHeadersContext({
			draftModeEnabled: isDraftMode,
			draftModeSecret: options.draftModeSecret,
			dynamicConfig: options.dynamicConfig,
			routeKind: "route",
			routePattern: options.routePattern
		}));
		options.setHeadersAccessPhase?.("route-handler");
	}
}
async function runAppRouteHandler(options) {
	options.consumeDynamicUsage();
	configureAppRouteStaticGenerationContext(options);
	const trackedRequest = createTrackedAppRouteRequest(options.request, {
		basePath: options.basePath,
		i18n: options.i18n,
		trailingSlash: options.trailingSlash,
		skipTrailingSlashRedirect: options.skipTrailingSlashRedirect,
		middlewareHeaders: options.middlewareRequestHeaders,
		onDynamicAccess() {
			options.markDynamicUsage();
		},
		requestMode: options.dynamicConfig === "force-dynamic" || options.dynamicConfig === "force-static" || options.dynamicConfig === "error" ? options.dynamicConfig : "auto",
		signal: options.requestSignal,
		staticGenerationErrorMessage(expression) {
			return getAppRouteStaticGenerationErrorMessage(options.routePattern, expression);
		}
	});
	const routePattern = options.routePattern ?? new URL(options.request.url).pathname;
	const response = await runWithRootParamsUsage({
		kind: "route-handler",
		routePattern
	}, () => options.handlerFn(trackedRequest.request, { params: options.params }));
	const dynamicUsedInContext = options.consumeDynamicUsage();
	return {
		didAccessDynamicRequest: () => trackedRequest.didAccessDynamicRequest(),
		dynamicUsedInHandler: trackedRequest.didAccessDynamicRequest() || dynamicUsedInContext,
		response
	};
}
async function executeAppRouteHandler(options) {
	return executeAppRouteHandlerImpl(options);
}
function traceAppRouteHandlerExecution(routePattern, callback) {
	const route = patternToNextFormat(routePattern);
	return frameworkTracer.trace({
		attributes: { "next.route": route },
		name: `executing api route (app) ${route}`,
		type: "AppRouteRouteHandlers.runHandler"
	}, callback);
}
async function executeAppRouteHandlerImpl(options) {
	const previousHeadersPhase = options.setHeadersAccessPhase("route-handler");
	let cleanupDeferredToBody = false;
	const middlewareMergeOptions = { appendResponseLink: options.handler.runtime === "edge" || options.handler.runtime === "experimental-edge" };
	try {
		let tracedResult;
		let traceError;
		let traceFailed = false;
		let pendingRevalidations = Promise.resolve();
		try {
			tracedResult = await traceAppRouteHandlerExecution(options.routePattern, async () => {
				try {
					try {
						return {
							kind: "handler",
							handlerResult: await runAppRouteHandler({
								...options,
								dynamicConfig: options.handler.dynamic
							})
						};
					} catch (error) {
						if (resolveAppRouteHandlerSpecialError(error, { isAction: isPossibleAppRouteActionRequest(options.request) })) return {
							kind: "special",
							error
						};
						throw error;
					}
				} finally {
					pendingRevalidations = _drainPendingRevalidations();
					pendingRevalidations.catch(() => {});
				}
			});
		} catch (error) {
			traceFailed = true;
			traceError = error;
		}
		let revalidationError;
		let revalidationFailed = false;
		try {
			await pendingRevalidations;
		} catch (error) {
			revalidationFailed = true;
			revalidationError = error;
		}
		if (traceFailed) throw traceError;
		if (revalidationFailed) throw revalidationError;
		if (!tracedResult) throw new Error("App Route Handler tracing completed without a result");
		if (tracedResult.kind === "special") throw tracedResult.error;
		const handlerResult = tracedResult.handlerResult;
		let { dynamicUsedInHandler, response } = handlerResult;
		assertSupportedAppRouteHandlerResponse(response);
		const draftModeBeforeCompletion = options.getActiveDraftModeState?.() ?? options.isDraftMode === true;
		const handlerDraftCookieBeforeCompletion = options.getDraftModeCookieHeader() ?? options.initialDraftModeCookie;
		if (shouldCompleteAppRouteHandlerResponse({
			dynamicConfig: options.handler.dynamic,
			dynamicUsedInHandler,
			hasExplicitCacheablePolicy: hasExplicitCacheableResponsePolicy(response.headers),
			handlerSetCachePolicy: hasCdnResponsePolicy(response.headers),
			isAutoHead: options.isAutoHead,
			isDraftMode: draftModeBeforeCompletion || handlerDraftCookieBeforeCompletion != null,
			isProduction: options.isProduction,
			method: options.method,
			revalidateSeconds: options.revalidateSeconds,
			requiresCompletedResponseAdmission: isRouteCacheabilityEvaluation()
		})) {
			const completed = await completeAppRouteHandlerResponse(response).catch(async (error) => {
				await _drainPendingRevalidations().catch(() => {});
				throw error;
			});
			response = completed.response;
			cleanupDeferredToBody = !completed.completed;
			if (completed.completed) {
				markRouteCacheabilityResponseBodyComplete();
				await _drainPendingRevalidations();
			}
			const dynamicUsedDuringCompletion = options.consumeDynamicUsage();
			dynamicUsedInHandler = handlerResult.didAccessDynamicRequest() || dynamicUsedDuringCompletion || dynamicUsedInHandler;
		}
		response = stripAppRouteHandlerRouteMissMarker(response);
		const browserCacheControl = response.headers.get("Cache-Control") ?? void 0;
		const handlerSetCachePolicy = hasCdnResponsePolicy(response.headers);
		if (handlerSetCachePolicy) markRouteCacheabilityExplicitResponsePolicy();
		const requestCacheabilityVeto = getRouteCacheabilityDynamicReason();
		const responseMustStayPrivate = Boolean(options.bypassSharedCache === true || options.handler.dynamic === "force-dynamic" || dynamicUsedInHandler || requestCacheabilityVeto || cleanupDeferredToBody);
		if (dynamicUsedInHandler) markKnownDynamicAppRoute(options.routePattern);
		const pendingCookies = options.getAndClearPendingCookies();
		const handlerDraftCookie = options.getDraftModeCookieHeader() ?? handlerDraftCookieBeforeCompletion;
		const draftCookie = handlerDraftCookie ?? options.initialDraftModeCookie;
		const shouldApplyDraftPolicy = (options.getActiveDraftModeState?.() ?? options.isDraftMode === true) || draftCookie != null;
		if (handlerDraftCookie != null) markKnownDynamicAppRoute(options.routePattern);
		const routeTags = options.buildPageCacheTags(options.cleanPathname, options.getCollectedFetchTags());
		const frameworkCacheable = (options.isRevalidation === true || response.status < 400 || response.status === 404) && options.revalidateSeconds !== null && options.revalidateSeconds > 0 && !responseMustStayPrivate && !shouldApplyDraftPolicy && pendingCookies.length === 0 && !response.headers.has("set-cookie") && (options.method === "GET" || options.isAutoHead);
		recordRouteCacheability(frameworkCacheable ? {
			cacheable: true,
			cacheControl: buildAppRouteMissIsrCacheControl(options.revalidateSeconds, options.expireSeconds),
			tags: routeTags
		} : {
			cacheable: false,
			dynamicUsage: responseMustStayPrivate || shouldApplyDraftPolicy || options.revalidateSeconds === 0
		});
		if (shouldApplyAppRouteHandlerRevalidateHeader({
			dynamicUsedInHandler: responseMustStayPrivate,
			handlerSetCachePolicy,
			isAutoHead: options.isAutoHead,
			isDraftMode: shouldApplyDraftPolicy,
			method: options.method,
			revalidateSeconds: options.revalidateSeconds
		})) {
			const revalidateSeconds = options.revalidateSeconds;
			if (revalidateSeconds == null) throw new Error("Expected route handler revalidate seconds");
			applyRouteHandlerRevalidateHeader(response, revalidateSeconds, options.expireSeconds, routeTags);
		}
		if (frameworkCacheable && shouldWriteAppRouteHandlerCache({
			dynamicConfig: options.handler.dynamic,
			dynamicUsedInHandler: responseMustStayPrivate || pendingCookies.length > 0 || response.headers.has("set-cookie"),
			handlerSetCachePolicy,
			isAutoHead: options.isAutoHead,
			isDraftMode: shouldApplyDraftPolicy,
			isProduction: options.isProduction,
			method: options.method,
			revalidateSeconds: options.revalidateSeconds
		})) {
			markRouteHandlerCacheMiss(response);
			const routeClone = response.clone();
			const routeKey = options.isrRouteKey(options.cleanPathname);
			const revalidateSeconds = options.revalidateSeconds;
			if (revalidateSeconds == null) throw new Error("Expected route handler cache revalidate seconds");
			const routeWritePromise = (async () => {
				try {
					const routeCacheValue = await buildAppRouteCacheValue(routeClone, browserCacheControl);
					await options.isrSet(routeKey, routeCacheValue, {
						cacheControl: isrCacheControl(revalidateSeconds === Infinity ? false : revalidateSeconds, { expireSeconds: resolveRouteExpireSeconds(options.revalidateSeconds, options.expireSeconds) }),
						tags: routeTags
					});
					options.isrDebug?.("route cache written", routeKey);
				} catch (cacheErr) {
					console.error("[vinext] ISR route cache write error:", cacheErr);
				}
			})();
			if (options.revalidateReason === "on-demand") await routeWritePromise;
			else options.executionContext?.waitUntil(routeWritePromise);
		}
		let finalized = applyDraftModeCachePolicy(applyRouteHandlerMiddlewareContext(finalizeRouteHandlerResponse(response, {
			pendingCookies,
			draftCookie,
			isHead: options.isAutoHead
		}), options.middlewareContext, middlewareMergeOptions), shouldApplyDraftPolicy);
		const preserveHandlerPolicy = handlerSetCachePolicy;
		if (options.bypassSharedCache === true || responseMustStayPrivate && !preserveHandlerPolicy) {
			const headers = new Headers(finalized.headers);
			applyCdnResponseHeaders(headers, { cacheControl: NEVER_CACHE_CONTROL });
			finalized = new Response(finalized.body, {
				headers,
				status: finalized.status,
				statusText: finalized.statusText
			});
			copyLinkHeaderProvenance(response.headers, finalized.headers);
		}
		if (!cleanupDeferredToBody) {
			options.clearRequestContext();
			return finalized;
		}
		return deferAppRouteHandlerCleanup(finalized, async () => {
			try {
				await _drainPendingRevalidations();
				options.consumeDynamicUsage();
			} finally {
				options.clearRequestContext();
				options.setHeadersAccessPhase(previousHeadersPhase);
			}
		});
	} catch (error) {
		const pendingCookies = options.getAndClearPendingCookies();
		const handlerDraftCookie = options.getDraftModeCookieHeader();
		const draftCookie = handlerDraftCookie ?? options.initialDraftModeCookie;
		const shouldApplyDraftPolicy = (options.getActiveDraftModeState?.() ?? options.isDraftMode === true) || draftCookie != null;
		if (handlerDraftCookie != null) markKnownDynamicAppRoute(options.routePattern);
		const specialError = resolveAppRouteHandlerSpecialError(error, { isAction: isPossibleAppRouteActionRequest(options.request) });
		if (specialError && options.consumeDynamicUsage()) recordRouteCacheability({
			cacheable: false,
			dynamicUsage: true
		});
		options.clearRequestContext();
		if (specialError) {
			if (specialError.kind === "redirect") return applyDraftModeCachePolicy(applyRouteHandlerMiddlewareContext(finalizeRouteHandlerResponse(new Response(null, {
				status: specialError.statusCode,
				headers: { Location: specialError.location }
			}), {
				pendingCookies,
				draftCookie,
				isHead: options.isAutoHead
			}), options.middlewareContext, middlewareMergeOptions), shouldApplyDraftPolicy);
			return applyDraftModeCachePolicy(applyRouteHandlerMiddlewareContext(new Response(null, { status: specialError.statusCode }), options.middlewareContext, middlewareMergeOptions), shouldApplyDraftPolicy);
		}
		logRequestError("[vinext] Route handler error:", error);
		await options.reportRequestError(error, {
			path: options.cleanPathname,
			method: options.request.method,
			headers: Object.fromEntries(options.request.headers.entries())
		}, {
			routerKind: "App Router",
			routePath: options.routePattern,
			routeType: "route",
			revalidateReason: options.revalidateReason
		});
		return applyDraftModeCachePolicy(applyRouteHandlerMiddlewareContext(new Response(null, { status: 500 }), options.middlewareContext, middlewareMergeOptions), shouldApplyDraftPolicy);
	} finally {
		if (!cleanupDeferredToBody) options.setHeadersAccessPhase(previousHeadersPhase);
	}
}
//#endregion
export { applyDraftModeCachePolicy, completeAppRouteHandlerResponse, executeAppRouteHandler, runAppRouteHandler, traceAppRouteHandlerExecution };
