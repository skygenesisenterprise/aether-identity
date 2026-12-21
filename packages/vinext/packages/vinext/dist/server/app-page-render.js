import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { bindRequestContext } from "../shims/unified-request-context.js";
import { VINEXT_DYNAMIC_STALE_TIME_HEADER, VINEXT_RSC_COMPLETION_METADATA_HEADER } from "./headers.js";
import { internalServerErrorResponse } from "./http-error-responses.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { getRouteCacheabilityCaptureOptions, isRouteCacheabilityEvaluation, recordRouteCacheabilityClientTraceMetadataMarker } from "../shims/cacheability-classification.js";
import { NEVER_CACHE_CONTROL, NO_STORE_CACHE_CONTROL, applyCdnResponseHeaders, isCdnResponsePolicyHeader } from "./cache-control.js";
import "./app-rsc-render-mode.js";
import { resolveClientStaleTimeSeconds } from "../utils/cache-control-metadata.js";
import { isRenderDynamicLatched } from "../shims/internal/headers-state.js";
import { peekDynamicUsage } from "../shims/headers.js";
import { runWithFetchDedupe } from "../shims/fetch-cache.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { applyPrerenderCacheLifeHeader, applyPrerenderCacheTagsHeader } from "./prerender-cache-life-header.js";
import { copyLinkHeaderProvenance, getFrameworkLinkHeader } from "./app-response-header-provenance.js";
import { traceResponseStartWithCompletion } from "./response-start-tracing.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { isBailoutToCSRError } from "../shims/navigation-errors.js";
import { createArtifactCompatibilityEnvelope, createArtifactCompatibilityGraphVersion } from "./artifact-compatibility.js";
import { AppElementsWire, isAppElementsRecord } from "./app-elements-wire.js";
import "./app-elements.js";
import { appendRscCompletionMetadata } from "./rsc-completion-metadata.js";
import { applyClientStaleTimeHeader, applyEdgeRuntimeHeader, buildAppPageHtmlResponse, buildAppPageRscResponse, resolveAppPageHtmlResponsePolicy, resolveAppPageRscResponsePolicy, resolveUncacheableCacheControl } from "./app-page-response.js";
import { buildAppPageFontLinkHeader, readAppPageBinaryStream, resolveAppPageCaughtNotFoundBoundaries, resolveAppPageShellSpecialError, resolveAppPageSpecialError, resolveAppPageSpecialErrorStoredHeaders, teeAppPageRscStreamForCapture } from "./app-page-execution.js";
import { buildAppPageHtmlDocumentResponse, buildAppPageLinkHeader, createAppPageFontData, createAppPageRscErrorTracker, createAppPageSsrErrorHandler, renderAppPageHtmlStream, renderAppPageHtmlStreamWithRecovery } from "./app-page-stream.js";
import { getAppPageLayoutGate } from "./app-page-layout-gate.js";
import { hasDigest } from "./app-rsc-errors.js";
import { recordAppPageRenderError, traceAppPageRender } from "./app-page-tracing.js";
import { createAppPageHtmlOutputScope, createAppPageRenderObservation, createAppPageRscOutputScope } from "./app-page-render-observation.js";
import { createAppPageRscRenderStatusResolver } from "./app-page-rsc-render-status.js";
import { finalizeAppPageCacheabilityEvaluationResponse, finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse } from "./app-page-cache-finalizer.js";
//#region src/server/app-page-render.ts
function buildResponseTiming(options) {
	if (options.isProduction) return;
	return {
		compileEnd: options.compileEnd,
		handlerStart: options.handlerStart,
		renderEnd: options.renderEnd,
		responseKind: options.responseKind
	};
}
function readRequestCacheLifeForPrerender(options) {
	if (options.isEdgeRuntime && options.revalidateSeconds === null) return (options.peekRequestCacheLife?.() ?? options.getRequestCacheLife())?.revalidate !== void 0 ? { revalidate: 0 } : null;
	return options.peekRequestCacheLife?.() ?? options.getRequestCacheLife();
}
function resolveConfiguredDynamicStaleTimeSeconds() {
	const seconds = Number(process.env.__NEXT_CLIENT_ROUTER_DYNAMIC_STALETIME);
	return Number.isInteger(seconds) && seconds >= 0 ? seconds : 0;
}
function readRequestCacheLifeForCachePolicy(options) {
	const requestCacheLife = options.getRequestCacheLife();
	if (options.isEdgeRuntime && options.revalidateSeconds === null) return null;
	return requestCacheLife;
}
function applyRequestCacheLife(options) {
	let revalidateSeconds = options.revalidateSeconds;
	let expireSeconds = options.expireSeconds;
	const requestCacheLife = options.requestCacheLife;
	if (requestCacheLife?.revalidate !== void 0) revalidateSeconds = revalidateSeconds === null ? requestCacheLife.revalidate : Math.min(revalidateSeconds, requestCacheLife.revalidate);
	if (requestCacheLife?.expire !== void 0) expireSeconds = requestCacheLife.expire;
	return {
		expireSeconds,
		revalidateSeconds
	};
}
/**
* A render that is known dynamic is never cacheable: a route Next.js can't make
* static, draft mode, `force-dynamic`, `revalidate = 0`, or a dynamic API read
* before the response left the render. Responses that leave the render before
* its response policy, such as error boundaries and special errors, get the
* same header as the normal render. One not yet known dynamic is never stored
* either, and its body can still reach a dynamic API after its headers leave,
* so it is sent like a dynamic render (see resolveUnstoredEarlyResponseCacheControl
* for the responses that aren't).
*/
function applyIneligibleRouteCachePolicy(response, options, requestCacheLife = null) {
	const isRscRedirect = options.isRscRequest && response.headers.has("X-Vinext-Rsc-Redirect");
	const cacheControl = resolveEarlyResponseCacheControl(options) ?? (isRscRedirect ? null : resolveUnstoredEarlyResponseCacheControl(response, options));
	if (!cacheControl) {
		const staleTimeSeconds = isRscRedirect ? resolveClientStaleTimeSeconds(requestCacheLife) : void 0;
		if (staleTimeSeconds === void 0) return response;
		const stamped = cloneForStamping(response);
		applyClientStaleTimeHeader(stamped.headers, staleTimeSeconds);
		return stamped;
	}
	const dynamicStaleTimeSeconds = isRscRedirect ? options.dynamicStaleTimeSeconds ?? resolveConfiguredDynamicStaleTimeSeconds() : void 0;
	const middlewarePolicy = [...options.middlewareContext.headers ?? []].filter(([name, value]) => isCdnResponsePolicyHeader(name) && response.headers.get(name) === value);
	const keepsMiddlewareCacheControl = middlewarePolicy.some(([name]) => name === "cache-control");
	if (keepsMiddlewareCacheControl && dynamicStaleTimeSeconds === void 0) return response;
	const stamped = cloneForStamping(response);
	if (!keepsMiddlewareCacheControl) {
		applyCdnResponseHeaders(stamped.headers, { cacheControl });
		for (const [name, value] of middlewarePolicy) stamped.headers.set(name, value);
	}
	if (dynamicStaleTimeSeconds !== void 0) stamped.headers.set(VINEXT_DYNAMIC_STALE_TIME_HEADER, String(dynamicStaleTimeSeconds));
	return stamped;
}
/** Some early responses have immutable headers, so stamp a copy. */
function cloneForStamping(response) {
	const stamped = preserveFullyBufferedBodyMetadata(response, new Response(response.body, response));
	copyLinkHeaderProvenance(response.headers, stamped.headers);
	return stamped;
}
/** The known-dynamic branches of the RSC and HTML response policies, in their order. */
function resolveEarlyResponseCacheControl(options) {
	const uncacheable = resolveUncacheableCacheControl(options.isProduction);
	if (!options.isStaticEligible || options.isDraftMode || options.isForceDynamic) return uncacheable;
	if (!options.isRscRequest && (options.scriptNonce || options.isProgressiveActionRender)) return NO_STORE_CACHE_CONTROL;
	const ignoresDynamicUsage = (options.isForceStatic || options.isDynamicError) && (options.revalidateSeconds === null || options.revalidateSeconds === Infinity);
	return options.revalidateSeconds === 0 || !ignoresDynamicUsage && (options.peekDynamicUsage?.() ?? peekDynamicUsage()) ? uncacheable : null;
}
/**
* The normal render can still become a cache entry, so it sends its pending
* policy until the stream proves it static. An early response never does, and
* nothing checks it again, so one with a body takes the never-cache header
* unless it already carries a policy, such as middleware's. A force-static or
* dynamic = "error" render can't read the request, and dev and the build's
* prerender, which reads `no-store` as a dynamic render, keep no policy.
*/
function resolveUnstoredEarlyResponseCacheControl(response, options) {
	return options.isProduction && options.isPrerender !== true && !options.isForceStatic && !options.isDynamicError && response.body !== null && !response.headers.has("cache-control") ? NEVER_CACHE_CONTROL : null;
}
function resolveAppPageCacheWriteRevalidateSeconds(options) {
	if (!options.isStaticEligible) return null;
	if (options.revalidateSeconds === null && (options.isForceStatic || options.isDynamicError)) return Infinity;
	return options.revalidateSeconds;
}
function readRootBoundaryId(element) {
	const rootLayoutTreePath = element[AppElementsWire.keys.rootLayout];
	return typeof rootLayoutTreePath === "string" ? rootLayoutTreePath : null;
}
function createAppPageArtifactCompatibility(element, routePattern) {
	if (!isAppElementsRecord(element)) return;
	const rootBoundaryId = readRootBoundaryId(element);
	return createArtifactCompatibilityEnvelope({
		graphVersion: createArtifactCompatibilityGraphVersion({
			routePattern,
			rootBoundaryId
		}),
		deploymentVersion: process.env.__VINEXT_BUILD_ID ?? null,
		rootBoundaryId
	});
}
/**
* Wraps an RSC response body to report invalid dynamic usage errors after the
* stream is fully consumed. In dev mode, errors from cookies()/headers() inside
* "use cache" may be caught by user try/catch and silently swallowed — this
* wrapper waits for the stream to drain and surfaces any recorded error to the
* terminal (and, via HMR, the browser dev overlay).
*
* Dedups against React's Flight error chunk: if the recorded error already
* carries a `digest`, React's serverComponentsErrorHandler has already stamped
* it and emitted it into the RSC stream. Skipping `console.error` prevents
* double-logging. Caught cases (no digest) still surface here.
*
* Ported from Next.js:
*   https://github.com/vercel/next.js/commit/f5e54c06726b571a042fce67417e40a29f6b8689
*   https://github.com/vercel/next.js/pull/93706
*/
function wrapRscResponseForDevErrorReporting(response, consumeInvalidDynamicUsageError) {
	const originalBody = response.body;
	if (!originalBody) return response;
	let consumed = false;
	const onConsumed = () => {
		if (consumed) return;
		consumed = true;
		const error = consumeInvalidDynamicUsageError();
		if (!error) return;
		if (!hasDigest(error)) console.error("[vinext] Invalid dynamic usage:", error);
	};
	const cleanup = new TransformStream({ flush() {
		onConsumed();
	} });
	const reader = originalBody.pipeThrough(cleanup).getReader();
	const wrappedStream = new ReadableStream({
		pull(controller) {
			return reader.read().then(({ done, value }) => {
				if (done) controller.close();
				else controller.enqueue(value);
			}, (streamError) => {
				onConsumed();
				controller.error(streamError);
			});
		},
		cancel(reason) {
			onConsumed();
			return reader.cancel(reason);
		}
	});
	return new Response(wrappedStream, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers
	});
}
async function renderAppPageLifecycle(options) {
	if (options.isRscRequest) {
		const prepared = await prepareAppPageElement(options);
		return prepared instanceof Response ? applyIneligibleRouteCachePolicy(prepared, options) : renderAppPageLifecycleImpl(prepared);
	}
	const operation = options.traceOperation ?? (options.isPrerender ? "prerender" : "render");
	let resolveResponse;
	let rejectResponse;
	let renderCompletion = Promise.resolve();
	const responsePromise = new Promise((resolve, reject) => {
		resolveResponse = resolve;
		rejectResponse = reject;
	});
	traceAppPageRender(options.routePattern, operation, async (renderSpan) => {
		try {
			const prepared = await prepareAppPageElement(options);
			if (prepared instanceof Response) {
				const traced = traceResponseStartWithCompletion(applyIneligibleRouteCachePolicy(prepared, options));
				resolveResponse(traced.response);
				await traced.started;
				return;
			}
			const traced = traceResponseStartWithCompletion(await renderAppPageLifecycleImpl({
				...prepared,
				onRenderComplete(completion) {
					renderCompletion = completion;
					completion.catch(() => {});
					options.onRenderComplete?.(completion);
				}
			}, renderSpan));
			resolveResponse(traced.response);
			await Promise.all([renderCompletion, traced.started]);
		} catch (error) {
			rejectResponse(error);
			throw error;
		}
	}).catch(() => {});
	return responsePromise;
}
async function prepareAppPageElement(options) {
	if (!options.prepareElement) return options;
	const prepared = await options.prepareElement();
	return prepared.response ?? {
		...options,
		element: prepared.element
	};
}
async function renderAppPageLifecycleImpl(options, renderSpan) {
	let dynamicUsageObserved = false;
	const isCacheCandidateHtmlRender = options.isCacheCandidate === true && options.isPrerender !== true && !options.isRscRequest;
	const readsRenderDynamicLatch = isCacheCandidateHtmlRender || !options.isRscRequest && options.pprFallbackShellSignal === void 0 && (options.isPrerender === true || isRouteCacheabilityEvaluation());
	const readDynamicUsage = bindRequestContext(() => options.consumeDynamicUsage() || readsRenderDynamicLatch && isRenderDynamicLatched());
	const consumeRenderObservationState = options.consumeRenderObservationState && bindRequestContext(options.consumeRenderObservationState);
	const peekRenderDynamicUsage = () => (options.peekDynamicUsage?.() ?? peekDynamicUsage()) || readsRenderDynamicLatch && isRenderDynamicLatched();
	const consumeRenderDynamicUsage = () => {
		if (!dynamicUsageObserved) dynamicUsageObserved = readDynamicUsage();
		return dynamicUsageObserved;
	};
	const artifactCompatibility = createAppPageArtifactCompatibility(options.element, options.routePattern);
	const rootBoundaryId = artifactCompatibility?.rootBoundaryId ?? null;
	const renderEpoch = artifactCompatibility?.renderEpoch ?? null;
	const rscOutputScope = createAppPageRscOutputScope({
		element: options.element,
		mountedSlotsHeader: options.mountedSlotsHeader,
		renderEpoch,
		rootBoundaryId,
		routePattern: options.routePattern
	});
	const htmlOutputScope = createAppPageHtmlOutputScope({
		element: options.element,
		renderEpoch,
		rootBoundaryId,
		routePattern: options.routePattern
	});
	const isPartialPayload = options.isRscRequest && isAppElementsRecord(options.element) && Object.hasOwn(options.element, AppElementsWire.keys.skippedLayoutIds);
	const shouldBypassRscCache = options.bypassInterceptionContextCache === true || isPartialPayload;
	const dynamicStaleTimeSeconds = options.dynamicStaleTimeSeconds ?? resolveConfiguredDynamicStaleTimeSeconds();
	const outgoingElement = AppElementsWire.encodeOutgoingPayload({
		element: options.element,
		...dynamicStaleTimeSeconds !== void 0 && options.isPrerender !== true && !options.isForceStatic ? { dynamicStaleTimeSeconds } : {},
		...artifactCompatibility ? { artifactCompatibility } : {}
	});
	const compileEnd = options.isProduction ? void 0 : performance.now();
	const errorContextOverrides = {
		...options.isProgressiveActionRender ? {
			renderSource: "react-server-components-payload",
			routeType: "action"
		} : {},
		...options.isPrerender ? { revalidateReason: "stale" } : {}
	};
	const baseOnError = options.createRscOnErrorHandler(options.cleanPathname, options.routePattern, errorContextOverrides);
	const layoutGate = options.isRscRequest && options.isPrerender !== true && options.pprFallbackShellSignal === void 0 ? getAppPageLayoutGate(options.element) : null;
	const rscErrorTracker = createAppPageRscErrorTracker((error, requestInfo, errorContext) => {
		if (renderSpan) recordAppPageRenderError(renderSpan, error);
		return baseOnError(error, requestInfo, errorContext);
	});
	let rscStream = await runWithFetchDedupe(async () => {
		if (options.pprFallbackShellSignal && options.prerenderToReadableStream) {
			const reactSignal = options.pprFallbackShellReactSignal ?? options.pprFallbackShellSignal;
			const pendingResult = options.prerenderToReadableStream(outgoingElement, {
				onError: rscErrorTracker.onRenderError,
				signal: reactSignal
			});
			if (options.abortPprFallbackShell) setTimeout(options.abortPprFallbackShell, 0);
			return (await pendingResult).prelude;
		}
		return options.renderToReadableStream(outgoingElement, { onError: rscErrorTracker.onRenderError });
	});
	let pprFallbackShellRsc = null;
	if (options.pprFallbackShellSignal) pprFallbackShellRsc = new Uint8Array(await readAppPageBinaryStream(rscStream));
	if (layoutGate) {
		const [heldStream, watchedStream] = rscStream.tee();
		rscStream = heldStream;
		const watchedReader = watchedStream.getReader();
		const renderEnded = (async () => {
			while (!(await watchedReader.read()).done);
		})();
		const layoutFailure = await layoutGate.wait((layoutId) => isAppElementsRecord(outgoingElement) && Object.hasOwn(outgoingElement, layoutId), renderEnded);
		watchedReader.cancel().catch(() => {});
		const layoutSpecialError = layoutFailure ? resolveAppPageSpecialError(layoutFailure.error) : null;
		if (layoutFailure && layoutSpecialError) {
			rscStream.cancel().catch(() => {});
			return applyIneligibleRouteCachePolicy(await options.renderPageSpecialError(layoutSpecialError.kind === "http-access-fallback" ? {
				...layoutSpecialError,
				layoutIndex: layoutFailure.layoutIndex
			} : layoutSpecialError), options, options.peekRequestCacheLife?.() ?? options.getRequestCacheLife());
		}
	}
	let revalidateSeconds = options.revalidateSeconds;
	let expireSeconds = options.expireSeconds;
	const shouldWaitForAllReady = options.isPrerender === true && options.isSpeculativePrerender !== true || options.renderWholeDocument === true;
	const shouldReadRequestCacheLifeForPrerender = options.isPrerender === true;
	const mayResolveCacheLifeAfterHeaders = options.isProgressiveActionRender !== true && (revalidateSeconds === null || revalidateSeconds > 0) && !options.isDraftMode && !options.isForceDynamic && !shouldBypassRscCache;
	const shouldCaptureRscForCacheMetadata = (options.isProduction || options.isPrerender === true) && mayResolveCacheLifeAfterHeaders && options.isStaticEligible;
	const createBufferedRscStream = (close) => new ReadableStream({ start(controller) {
		if (pprFallbackShellRsc) controller.enqueue(pprFallbackShellRsc);
		if (close) controller.close();
	} });
	const rscCapture = pprFallbackShellRsc ? {
		ssrStream: createBufferedRscStream(false),
		...shouldCaptureRscForCacheMetadata ? { sideStream: createBufferedRscStream(true) } : {}
	} : teeAppPageRscStreamForCapture(rscStream, shouldCaptureRscForCacheMetadata);
	const rscForResponse = rscCapture.ssrStream;
	const capturedRscDataRef = { value: null };
	if (rscCapture.sideStream && options.isRscRequest) capturedRscDataRef.value = readAppPageBinaryStream(rscCapture.sideStream);
	const resolveInitialNavigationCacheMetadata = (dynamicUsed, requestCacheLife) => {
		let kind;
		if (options.isForceStatic) kind = "static";
		else if (options.isForceDynamic || dynamicUsed) kind = "dynamic";
		else {
			const observation = options.peekRenderObservationState?.();
			kind = observation && (observation.dynamicFetches.length > 0 || observation.requestApis.length > 0) ? "dynamic" : "static";
		}
		const staleTimeSeconds = resolveClientStaleTimeSeconds(requestCacheLife);
		return {
			kind,
			...kind === "dynamic" && dynamicStaleTimeSeconds !== void 0 && options.isPrerender !== true ? { dynamicStaleTimeSeconds } : {},
			...staleTimeSeconds === void 0 ? {} : { staleTimeSeconds: Math.floor(staleTimeSeconds) }
		};
	};
	if (options.isRscRequest) {
		const capturedRscData = capturedRscDataRef.value;
		const resolvesRscRenderStatus = options.isProduction && shouldCaptureRscForCacheMetadata && capturedRscData !== null && options.isPrerender !== true && options.isRoutePPREnabled !== true;
		const isPageDocumentRender = options.isCacheCandidate === true && !options.scriptNonce && !options.mountedSlotsHeader && !options.interceptionContext && !options.interceptionId && (options.renderMode === void 0 || options.renderMode === "navigation");
		const cdnCacheAdapter = getCdnCacheAdapter();
		const captureAdmittedDocument = resolvesRscRenderStatus && isPageDocumentRender && !cdnCacheAdapter.ownsBackgroundRevalidation ? cdnCacheAdapter.captureAppPageDocument?.() : void 0;
		const rendersDocument = isPageDocumentRender && (cdnCacheAdapter.ownsBackgroundRevalidation || captureAdmittedDocument !== void 0);
		const resolveRscRenderStatus = resolvesRscRenderStatus ? createAppPageRscRenderStatusResolver({
			basePath: options.basePath,
			capturedRscData,
			...rendersDocument ? { document: {
				clientTraceMetadata: options.clientTraceMetadata,
				...captureAdmittedDocument ? { deadlineAt: getRouteCacheabilityCaptureOptions()?.captureDeadlineAt } : {},
				getFontData: () => createAppPageFontData({
					getLinks: options.getFontLinks,
					getPreloads: options.getFontPreloads,
					getStyles: options.getFontStyles
				}),
				getInitialNavigationCacheMetadata: () => resolveInitialNavigationCacheMetadata(peekDynamicUsage(), options.peekRequestCacheLife?.()),
				mirrorNextFlight: () => rscErrorTracker.getCapturedSpecialError() !== null,
				onSsrError: createAppPageSsrErrorHandler(options.createRscOnErrorHandler(options.cleanPathname, options.routePattern, {
					...errorContextOverrides,
					renderSource: "server-rendering"
				}), rscErrorTracker.isCapturedError),
				reactMaxHeadersLength: options.reactMaxHeadersLength
			} } : {},
			getCapturedSpecialError: rscErrorTracker.getCapturedSpecialError,
			getCapturedSpecialErrors: rscErrorTracker.getCapturedSpecialErrors,
			isForceStatic: options.isForceStatic,
			loadSsrHandler: options.loadSsrHandler,
			navigationContext: options.getNavigationContext(),
			rootParams: options.rootParams,
			routePattern: options.routePattern
		}) : void 0;
		let requestCacheLifeForPrerender = null;
		if (shouldWaitForAllReady) await settleCapturedRscRenderForCacheMetadata(capturedRscDataRef.value);
		if (shouldReadRequestCacheLifeForPrerender) {
			requestCacheLifeForPrerender = readRequestCacheLifeForPrerender(options);
			({expireSeconds, revalidateSeconds} = applyRequestCacheLife({
				expireSeconds,
				requestCacheLife: requestCacheLifeForPrerender,
				revalidateSeconds
			}));
		}
		const dynamicUsedDuringBuild = consumeRenderDynamicUsage();
		const rscResponsePolicy = isPartialPayload ? { cacheControl: resolveUncacheableCacheControl(options.isProduction) } : shouldBypassRscCache ? { cacheControl: NO_STORE_CACHE_CONTROL } : resolveAppPageRscResponsePolicy({
			dynamicUsedDuringBuild,
			isDraftMode: options.isDraftMode,
			isDynamicError: options.isDynamicError,
			isForceDynamic: options.isForceDynamic,
			isForceStatic: options.isForceStatic,
			isProduction: options.isProduction,
			isStaticEligible: options.isStaticEligible,
			expireSeconds,
			revalidateSeconds
		});
		if (shouldBypassRscCache) options.isrDebug?.(isPartialPayload ? "RSC cache write skipped (partial payload)" : "RSC cache write skipped (unverified interception context)", options.cleanPathname);
		const shouldEmitDynamicStaleTime = dynamicStaleTimeSeconds !== void 0 && options.isPrerender !== true && !options.isForceStatic && (dynamicUsedDuringBuild || options.isForceDynamic);
		const staleTimePending = options.isPrerender !== true && mayResolveCacheLifeAfterHeaders && !dynamicUsedDuringBuild;
		const rscResponse = buildAppPageRscResponse(rscForResponse, {
			cacheTags: options.isPrerender === true ? options.getPageTags() : void 0,
			staleTimePending,
			dynamicStaleTimeSeconds: shouldEmitDynamicStaleTime ? dynamicStaleTimeSeconds : void 0,
			isEdgeRuntime: options.isEdgeRuntime,
			middlewareContext: options.middlewareContext,
			mountedSlotsHeader: options.mountedSlotsHeader,
			params: options.navigationParams,
			policy: rscResponsePolicy,
			renderedPathAndSearch: options.renderedPathAndSearch,
			requestCacheLife: requestCacheLifeForPrerender,
			timing: buildResponseTiming({
				compileEnd,
				handlerStart: options.handlerStart,
				isProduction: options.isProduction,
				responseKind: "rsc"
			})
		});
		const completionHeaders = new Headers(rscResponse.headers);
		completionHeaders.set(VINEXT_RSC_COMPLETION_METADATA_HEADER, "1");
		const completionResponse = dynamicStaleTimeSeconds !== void 0 && options.isPrerender !== true && !options.isForceStatic && rscResponse.body ? new Response(appendRscCompletionMetadata(rscResponse.body, () => {
			if (!consumeRenderDynamicUsage()) return void 0;
			const completedServerStaleTimeSeconds = resolveClientStaleTimeSeconds(options.peekRequestCacheLife?.());
			if (shouldEmitDynamicStaleTime && completedServerStaleTimeSeconds === void 0) return;
			return {
				dynamicStaleTimeSeconds,
				serverStaleTimeSeconds: completedServerStaleTimeSeconds === void 0 ? null : Math.floor(completedServerStaleTimeSeconds)
			};
		}), {
			status: rscResponse.status,
			statusText: rscResponse.statusText,
			headers: completionHeaders
		}) : rscResponse;
		const devRscResponse = !options.isProduction && completionResponse.body && options.consumeInvalidDynamicUsageError ? wrapRscResponseForDevErrorReporting(completionResponse, options.consumeInvalidDynamicUsageError) : completionResponse;
		return finalizeAppPageRscCacheResponse(devRscResponse, {
			capturedRscDataPromise: options.isProduction && shouldCaptureRscForCacheMetadata ? capturedRscDataRef.value : null,
			bypassInterceptionContextCache: options.bypassInterceptionContextCache,
			captureAdmittedDocument,
			cleanPathname: options.cleanPathname,
			consumeDynamicUsage: consumeRenderDynamicUsage,
			consumeRenderObservationState,
			createHtmlRenderObservation(input) {
				return createAppPageRenderObservation({
					boundaryOutcome: { kind: "success" },
					cacheability: "public",
					cacheTags: input.cacheTags,
					cleanPathname: options.cleanPathname,
					completeness: "complete",
					output: htmlOutputScope,
					params: options.navigationParams,
					state: input.state
				});
			},
			createRscRenderObservation(input) {
				return createAppPageRenderObservation({
					boundaryOutcome: { kind: "success" },
					cacheability: "public",
					cacheTags: input.cacheTags,
					cleanPathname: options.cleanPathname,
					completeness: "complete",
					output: rscOutputScope,
					params: options.navigationParams,
					state: input.state
				});
			},
			dynamicUsedDuringBuild,
			getPageTags() {
				return options.getPageTags();
			},
			getRequestCacheLife() {
				return readRequestCacheLifeForCachePolicy(options);
			},
			isrDebug: options.isrDebug,
			isrHtmlKey: options.isrHtmlKey,
			isrRscKey: options.isrRscKey,
			isrSet: options.isrSet,
			interceptionContext: options.interceptionContext,
			interceptionId: options.interceptionId,
			mountedSlotsHeader: options.mountedSlotsHeader,
			omitPendingDynamicCacheState: options.omitPendingDynamicCacheState,
			renderMode: options.renderMode,
			resolveRscRenderStatus,
			preserveClientResponseHeaders: rscResponsePolicy.cacheState !== "MISS",
			expireSeconds,
			isStaticEligible: options.isStaticEligible,
			revalidateSeconds: resolveAppPageCacheWriteRevalidateSeconds({
				isDynamicError: options.isDynamicError,
				isForceStatic: options.isForceStatic,
				isStaticEligible: options.isStaticEligible,
				revalidateSeconds
			}),
			waitUntil(promise) {
				options.waitUntil?.(promise);
			}
		});
	}
	const fontData = createAppPageFontData({
		getLinks: options.getFontLinks,
		getPreloads: options.getFontPreloads,
		getStyles: options.getFontStyles
	});
	const fontLinkHeader = buildAppPageFontLinkHeader(fontData.preloads);
	const clientTraceMetadataMarker = options.isProduction && options.isPrerender !== true && options.clientTraceMetadata && options.clientTraceMetadata.length > 0 ? crypto.randomUUID() : void 0;
	if (clientTraceMetadataMarker) recordRouteCacheabilityClientTraceMetadataMarker(clientTraceMetadataMarker);
	let requestCacheLifeForPrerender = null;
	let dynamicUsedDuringHtmlRender = false;
	let renderEnd;
	let shellSpecialError = null;
	const resolveHtmlCacheWrite = (dynamicUsedDuringRender) => {
		const htmlResponsePolicy = resolveAppPageHtmlResponsePolicy({
			dynamicUsedDuringRender,
			isProgressiveActionRender: options.isProgressiveActionRender === true,
			hasScriptNonce: Boolean(options.scriptNonce),
			isDraftMode: options.isDraftMode,
			isDynamicError: options.isDynamicError,
			isForceDynamic: options.isForceDynamic,
			isForceStatic: options.isForceStatic,
			isProduction: options.isProduction,
			isStaticEligible: options.isStaticEligible,
			expireSeconds,
			revalidateSeconds
		});
		const shouldSpeculativelyWriteCache = options.isProduction && shouldCaptureRscForCacheMetadata && !options.isEdgeRuntime && revalidateSeconds === null && !options.isDynamicError && !options.isForceStatic && !options.scriptNonce && options.isProgressiveActionRender !== true && !dynamicUsedDuringRender;
		return {
			htmlResponsePolicy,
			shouldWriteHtmlCache: htmlResponsePolicy.shouldWriteToCache || shouldSpeculativelyWriteCache
		};
	};
	const finalizeHtmlCacheWrite = (response, write) => finalizeAppPageHtmlCacheResponse(response, {
		bypassInterceptionContextCache: options.bypassInterceptionContextCache,
		capturedDynamicUsageBeforeContextCleanup: write.capturedDynamicUsageBeforeContextCleanup,
		capturedRscDataPromise: capturedRscDataRef.value,
		cleanPathname: options.cleanPathname,
		clientTraceMetadataMarker,
		consumeDynamicUsage: consumeRenderDynamicUsage,
		consumeRenderObservationState,
		createHtmlRenderObservation(input) {
			return createAppPageRenderObservation({
				boundaryOutcome: { kind: "success" },
				cacheability: "public",
				cacheTags: input.cacheTags,
				cleanPathname: options.cleanPathname,
				completeness: "complete",
				output: htmlOutputScope,
				params: options.navigationParams,
				state: input.state
			});
		},
		createRscRenderObservation(input) {
			return createAppPageRenderObservation({
				boundaryOutcome: { kind: "success" },
				cacheability: "public",
				cacheTags: input.cacheTags,
				cleanPathname: options.cleanPathname,
				completeness: "complete",
				output: rscOutputScope,
				params: options.navigationParams,
				state: input.state
			});
		},
		getPageTags() {
			return options.getPageTags();
		},
		getRequestCacheLife() {
			return readRequestCacheLifeForCachePolicy(options);
		},
		headers: write.headers,
		isrDebug: options.isrDebug,
		isrHtmlKey: options.isrHtmlKey,
		isrRscKey: options.isrRscKey,
		isrSet: options.isrSet,
		interceptionContext: options.interceptionContext,
		interceptionId: options.interceptionId,
		omitPendingDynamicCacheState: options.omitPendingDynamicCacheState,
		preserveClientResponseHeaders: !write.htmlResponsePolicy.shouldWriteToCache,
		expireSeconds,
		isStaticEligible: options.isStaticEligible,
		revalidateSeconds: resolveAppPageCacheWriteRevalidateSeconds({
			isDynamicError: options.isDynamicError,
			isForceStatic: options.isForceStatic,
			isStaticEligible: options.isStaticEligible,
			revalidateSeconds
		}),
		linkHeader: write.linkHeader,
		status: write.status,
		waitUntil(cachePromise) {
			options.waitUntil?.(cachePromise);
		}
	});
	const mayStoreShellSpecialError = () => options.isProduction && shouldCaptureRscForCacheMetadata && options.isPrerender !== true && capturedRscDataRef.value !== null && resolveEarlyResponseCacheControl(options) === null;
	const mayPrerenderShellSpecialError = () => options.isPrerender === true && options.isSpeculativePrerender !== true && options.pprFallbackShellSignal === void 0 && shouldCaptureRscForCacheMetadata && capturedRscDataRef.value !== null && resolveEarlyResponseCacheControl(options) === null;
	const readPrerenderCacheMetadata = () => ({
		cacheTags: options.getPageTags(),
		requestCacheLife: readRequestCacheLifeForPrerender(options)
	});
	let prerenderedSpecialError = null;
	const finalizePrerenderedShellSpecialErrorResponse = async (response, specialError, prerendered) => {
		if (response.status !== specialError.statusCode) return applyIneligibleRouteCachePolicy(response, options);
		const body = await response.arrayBuffer();
		const { cacheTags, requestCacheLife } = prerendered.redirectMetadata ?? readPrerenderCacheMetadata();
		({expireSeconds, revalidateSeconds} = applyRequestCacheLife({
			expireSeconds,
			requestCacheLife,
			revalidateSeconds
		}));
		const { htmlResponsePolicy } = resolveHtmlCacheWrite(prerendered.dynamicUsed || consumeRenderDynamicUsage());
		const headers = new Headers(response.headers);
		if (htmlResponsePolicy.cacheControl && !headers.has("cache-control")) headers.set("Cache-Control", htmlResponsePolicy.cacheControl);
		applyPrerenderCacheLifeHeader(headers, requestCacheLife);
		applyPrerenderCacheTagsHeader(headers, cacheTags);
		getRequestExecutionContext()?.recordPrerenderSpecialError?.({
			headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath) ?? {},
			status: response.status
		});
		const prerenderResponse = new Response(body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
		copyLinkHeaderProvenance(response.headers, prerenderResponse.headers);
		return prerenderResponse;
	};
	const markPrerenderedDynamicShellSpecialError = (response, specialError) => {
		if (options.isPrerender === true && response.status === specialError.statusCode && resolveEarlyResponseCacheControl(options) !== null && response.headers.get("cache-control")?.includes("no-store")) getRequestExecutionContext()?.recordPrerenderSpecialError?.({
			headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath) ?? {},
			status: response.status
		});
	};
	const finalizeShellSpecialErrorResponse = (response, specialError) => {
		if (response.status !== specialError.statusCode) return applyIneligibleRouteCachePolicy(response, options);
		const dynamicUsedDuringRender = consumeRenderDynamicUsage();
		const { htmlResponsePolicy, shouldWriteHtmlCache } = resolveHtmlCacheWrite(dynamicUsedDuringRender);
		const headers = new Headers(response.headers);
		if (htmlResponsePolicy.cacheControl && !headers.has("cache-control")) headers.set("Cache-Control", htmlResponsePolicy.cacheControl);
		if (htmlResponsePolicy.cacheState) setCacheStateHeaders(headers, htmlResponsePolicy.cacheState);
		const policyResponse = new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
		copyLinkHeaderProvenance(response.headers, policyResponse.headers);
		if (!shouldWriteHtmlCache) return policyResponse;
		const clientResponse = finalizeHtmlCacheWrite(policyResponse, {
			capturedDynamicUsageBeforeContextCleanup: () => dynamicUsedDuringRender,
			headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath),
			htmlResponsePolicy,
			linkHeader: getFrameworkLinkHeader(response.headers),
			status: response.status
		});
		copyLinkHeaderProvenance(response.headers, clientResponse.headers);
		return clientResponse;
	};
	const htmlRender = await renderAppPageHtmlStreamWithRecovery({
		onShellRendered() {
			if (!options.isProduction) renderEnd = performance.now();
		},
		renderErrorBoundaryResponse(error) {
			if (isCacheCandidateHtmlRender && isBailoutToCSRError(error)) {
				console.error(`${error.reason} should be wrapped in a suspense boundary at page "${options.routePattern}". Read more: https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout`);
				options.clearRequestContext();
				const headers = new Headers();
				mergeMiddlewareResponseHeaders(headers, options.middlewareContext.headers);
				headers.set("Cache-Control", NEVER_CACHE_CONTROL);
				applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
				const response = internalServerErrorResponse(void 0, { headers });
				applyCdnResponseHeaders(response.headers, { cacheControl: NEVER_CACHE_CONTROL });
				return Promise.resolve(response);
			}
			const capturedRscError = rscErrorTracker.getCapturedError();
			return options.renderErrorBoundaryResponse(capturedRscError ?? error, capturedRscError === null ? "ssr" : "rsc");
		},
		async renderHtmlStream() {
			const ssrHandler = await options.loadSsrHandler();
			const baseOnSsrError = options.createRscOnErrorHandler(options.cleanPathname, options.routePattern, {
				...errorContextOverrides,
				renderSource: "server-rendering"
			});
			const onSsrError = (error, requestInfo, errorContext) => {
				if (renderSpan) recordAppPageRenderError(renderSpan, error);
				return baseOnSsrError(error, requestInfo, errorContext);
			};
			return renderAppPageHtmlStream({
				capturedRscDataRef,
				getInitialNavigationCacheMetadata: () => resolveInitialNavigationCacheMetadata(dynamicUsedDuringHtmlRender || peekDynamicUsage(), options.isPrerender === true ? requestCacheLifeForPrerender ?? options.peekRequestCacheLife?.() : options.peekRequestCacheLife?.()),
				fontData,
				navigationContext: options.getNavigationContext(),
				basePath: options.basePath,
				clientTraceMetadata: options.clientTraceMetadata,
				clientTraceMetadataMarker,
				reactMaxHeadersLength: options.reactMaxHeadersLength,
				rootParams: options.rootParams,
				pprFallbackShellSignal: options.pprFallbackShellSignal,
				preloadRoutePattern: options.routePattern,
				formState: options.formState ?? null,
				rscStream: rscForResponse,
				scriptNonce: options.scriptNonce,
				sideStream: rscCapture.sideStream,
				ssrHandler,
				fallbackToErrorDocumentOnShellError: !(options.isPrerender === true && options.isSpeculativePrerender === true),
				isServerComponentError: rscErrorTracker.isCapturedError,
				waitForAllReady: shouldWaitForAllReady,
				isStaticGeneration: options.isPrerender === true,
				isForceStatic: options.isForceStatic,
				isCacheCandidate: isCacheCandidateHtmlRender,
				onSsrError: createAppPageSsrErrorHandler(onSsrError, rscErrorTracker.isCapturedError),
				mirrorNextFlight: () => rscErrorTracker.getCapturedSpecialError() !== null,
				resolveCaughtNotFoundBoundaries: (error) => resolveAppPageCaughtNotFoundBoundaries(error, rscErrorTracker.getCapturedSpecialErrors(error))
			});
		},
		async renderSpecialErrorResponse(specialError, caughtDocument) {
			shellSpecialError = specialError;
			const mayPrerender = mayPrerenderShellSpecialError();
			if (mayStoreShellSpecialError() || mayPrerender) await settleCapturedRscRenderForCacheMetadata(capturedRscDataRef.value, peekRenderDynamicUsage);
			if (mayPrerender) prerenderedSpecialError = {
				dynamicUsed: consumeRenderDynamicUsage(),
				redirectMetadata: specialError.kind === "redirect" ? readPrerenderCacheMetadata() : null
			};
			return options.renderPageSpecialError(specialError, {
				isCacheCandidate: isCacheCandidateHtmlRender,
				...caughtDocument ? { caughtDocument: buildAppPageHtmlDocumentResponse(caughtDocument.htmlStream, {
					clearRequestContext: options.clearRequestContext,
					fontLinkHeader,
					isEdgeRuntime: options.isEdgeRuntime,
					middlewareHeaders: null,
					reactLinkHeader: caughtDocument.linkHeader,
					reactMaxHeadersLength: options.reactMaxHeadersLength,
					status: specialError.statusCode
				}) } : {}
			});
		},
		resolveSpecialError(error) {
			return resolveAppPageShellSpecialError(error, rscErrorTracker.getCapturedSpecialErrors(error));
		}
	});
	options.onRenderComplete?.(htmlRender.renderComplete);
	if (htmlRender.response) {
		if (shellSpecialError && options.isProduction && options.isPrerender !== true && resolveEarlyResponseCacheControl(options) === null) return finalizeShellSpecialErrorResponse(htmlRender.response, shellSpecialError);
		if (shellSpecialError && prerenderedSpecialError) return finalizePrerenderedShellSpecialErrorResponse(htmlRender.response, shellSpecialError, prerenderedSpecialError);
		const response = applyIneligibleRouteCachePolicy(htmlRender.response, options);
		if (shellSpecialError) markPrerenderedDynamicShellSpecialError(response, shellSpecialError);
		return response;
	}
	let htmlStream = htmlRender.htmlStream;
	if (!htmlStream) throw new Error("[vinext] Expected an HTML stream when no fallback response was returned");
	const linkHeader = buildAppPageLinkHeader(htmlRender.linkHeader, fontLinkHeader, options.reactMaxHeadersLength);
	if (options.isPrerender === true) await htmlRender.metadataReady;
	let dynamicUsedDuringRender = consumeRenderDynamicUsage();
	dynamicUsedDuringHtmlRender = dynamicUsedDuringRender;
	const stopSpeculativeMetadataWaitOnDynamicUsage = options.isSpeculativePrerender === true && shouldReadRequestCacheLifeForPrerender ? () => {
		if (dynamicUsedDuringRender || peekRenderDynamicUsage()) {
			dynamicUsedDuringRender = true;
			dynamicUsedDuringHtmlRender = true;
			return true;
		}
		return false;
	} : void 0;
	if (shouldWaitForAllReady || shouldReadRequestCacheLifeForPrerender) await settleCapturedRscRenderForCacheMetadata(htmlRender.capturedRscData, stopSpeculativeMetadataWaitOnDynamicUsage);
	if (stopSpeculativeMetadataWaitOnDynamicUsage) await waitUnlessDynamic(htmlRender.renderComplete, stopSpeculativeMetadataWaitOnDynamicUsage);
	if (shouldReadRequestCacheLifeForPrerender) {
		requestCacheLifeForPrerender = readRequestCacheLifeForPrerender(options);
		({expireSeconds, revalidateSeconds} = applyRequestCacheLife({
			expireSeconds,
			requestCacheLife: requestCacheLifeForPrerender,
			revalidateSeconds
		}));
	}
	dynamicUsedDuringRender = dynamicUsedDuringRender || consumeRenderDynamicUsage();
	dynamicUsedDuringHtmlRender = dynamicUsedDuringRender;
	const draftCookie = options.getDraftModeCookieHeader();
	let dynamicUsedBeforeContextCleanup = dynamicUsedDuringRender;
	const safeHtmlStream = deferUntilStreamConsumed(htmlStream, () => {
		dynamicUsedBeforeContextCleanup = dynamicUsedBeforeContextCleanup || consumeRenderDynamicUsage();
		dynamicUsedDuringHtmlRender = dynamicUsedBeforeContextCleanup;
		options.clearRequestContext();
	});
	const { htmlResponsePolicy, shouldWriteHtmlCache } = resolveHtmlCacheWrite(dynamicUsedDuringRender);
	const htmlResponseTiming = buildResponseTiming({
		compileEnd,
		handlerStart: options.handlerStart,
		isProduction: options.isProduction,
		renderEnd,
		responseKind: "html"
	});
	if (htmlRender.shellErrorRecovered) {
		const response = buildAppPageHtmlResponse(safeHtmlStream, {
			cacheTags: options.isPrerender === true ? options.getPageTags() : void 0,
			draftCookie,
			linkHeader,
			isEdgeRuntime: options.isEdgeRuntime,
			middlewareContext: {
				headers: options.middlewareContext.headers,
				status: 500
			},
			policy: { cacheControl: NEVER_CACHE_CONTROL },
			requestCacheLife: requestCacheLifeForPrerender,
			timing: htmlResponseTiming
		});
		applyCdnResponseHeaders(response.headers, { cacheControl: NEVER_CACHE_CONTROL });
		return response;
	}
	if (shouldWriteHtmlCache) {
		const isrResponse = buildAppPageHtmlResponse(safeHtmlStream, {
			cacheTags: options.isPrerender === true ? options.getPageTags() : void 0,
			draftCookie,
			linkHeader,
			isEdgeRuntime: options.isEdgeRuntime,
			middlewareContext: options.middlewareContext,
			policy: htmlResponsePolicy,
			requestCacheLife: requestCacheLifeForPrerender,
			timing: htmlResponseTiming
		});
		if (options.isPrerender === true) return isrResponse;
		return finalizeHtmlCacheWrite(isrResponse, {
			capturedDynamicUsageBeforeContextCleanup: () => dynamicUsedBeforeContextCleanup,
			htmlResponsePolicy,
			linkHeader: linkHeader ?? null
		});
	}
	const response = buildAppPageHtmlResponse(safeHtmlStream, {
		cacheTags: options.isPrerender === true ? options.getPageTags() : void 0,
		draftCookie,
		linkHeader,
		isEdgeRuntime: options.isEdgeRuntime,
		middlewareContext: options.middlewareContext,
		policy: htmlResponsePolicy,
		requestCacheLife: requestCacheLifeForPrerender,
		timing: htmlResponseTiming
	});
	return finalizeAppPageCacheabilityEvaluationResponse(response, {
		capturedDynamicUsageBeforeContextCleanup() {
			return dynamicUsedBeforeContextCleanup;
		},
		consumeDynamicUsage: consumeRenderDynamicUsage,
		consumeRenderObservationState,
		getPageTags() {
			return options.getPageTags();
		},
		getRequestCacheLife() {
			return readRequestCacheLifeForCachePolicy(options);
		},
		expireSeconds,
		isStaticEligible: options.isStaticEligible,
		revalidateSeconds: resolveAppPageCacheWriteRevalidateSeconds({
			isDynamicError: options.isDynamicError,
			isForceStatic: options.isForceStatic,
			isStaticEligible: options.isStaticEligible,
			revalidateSeconds
		})
	});
}
async function settleCapturedRscRenderForCacheMetadata(capturedRscDataPromise, shouldStopWaiting) {
	if (!capturedRscDataPromise) return;
	if (!shouldStopWaiting) {
		try {
			await capturedRscDataPromise;
		} catch {}
		return;
	}
	await waitUnlessDynamic(capturedRscDataPromise, shouldStopWaiting);
}
/**
* Wait for `promise` to settle, or until `shouldStopWaiting` reports that the
* render turned dynamic. Rejections are ignored: the response stream and the
* cache-write path own render error propagation.
*/
async function waitUnlessDynamic(promise, shouldStopWaiting) {
	let settled = false;
	const settledPromise = promise.catch(() => {}).then(() => {
		settled = true;
	});
	try {
		while (!settled && !shouldStopWaiting()) await Promise.race([settledPromise, new Promise((resolve) => setTimeout(resolve, 0))]);
	} finally {}
}
//#endregion
export { applyIneligibleRouteCachePolicy, renderAppPageLifecycle };
