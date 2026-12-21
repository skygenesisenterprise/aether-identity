import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { NEXTJS_CACHE_HEADER, VINEXT_CACHE_HEADER } from "./headers.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { captureRouteCacheabilityResponsePolicy, deferRouteCacheability, isRouteCacheabilityEvaluation } from "../shims/cacheability-classification.js";
import { NO_STORE_CACHE_CONTROL, STATIC_CACHE_CONTROL, applyCdnResponseHeaders, buildRevalidateCacheControl, captureCdnResponsePolicyHeaders, hasExplicitNonCacheableResponsePolicy } from "./cache-control.js";
import { buildAppPageCacheValue, isrCacheControl, resolveRouteExpireSeconds } from "./isr-cache.js";
import { resolveClientStaleTimeSeconds } from "../utils/cache-control-metadata.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { readStreamAsText } from "../utils/text-stream.js";
import { markFrameworkLinkHeaders } from "./app-response-header-provenance.js";
import { hasQueryInvariantRenderProof } from "./cache-proof.js";
import { createEmptyAppPageRenderObservationState } from "./app-page-render-observation.js";
import { resolveAppPageRscResponseStatus } from "./app-page-rsc-render-status.js";
//#region src/server/app-page-cache-finalizer.ts
function applyPendingDynamicCdnHeaders(headers, tags, options = {}) {
	const cacheable = headers.get("Cache-Control") ?? "";
	applyCdnResponseHeaders(headers, {
		cacheControl: cacheable,
		pendingDynamicCheck: true,
		tags
	});
	finalizePendingCacheStateHeaders(headers, options);
}
function applyUncacheableVariantNoStoreHeaders(headers, options = {}) {
	applyCdnResponseHeaders(headers, { cacheControl: NO_STORE_CACHE_CONTROL });
	finalizePendingCacheStateHeaders(headers, {
		...options,
		preserveMissingCacheState: true
	});
}
function finalizePendingCacheStateHeaders(headers, options = {}) {
	const hadCacheState = headers.has("X-Vinext-Cache") || headers.has("x-nextjs-cache");
	if (options.omitCacheState === true || options.preserveMissingCacheState === true && !hadCacheState) {
		headers.delete(VINEXT_CACHE_HEADER);
		headers.delete(NEXTJS_CACHE_HEADER);
		return;
	}
	setCacheStateHeaders(headers, "MISS");
}
function resolveAppPageCacheControl(options) {
	let revalidateSeconds = options.revalidateSeconds;
	const requestCacheLife = options.requestCacheLife;
	if (requestCacheLife?.revalidate !== void 0) revalidateSeconds = revalidateSeconds === null ? requestCacheLife.revalidate : Math.min(revalidateSeconds, requestCacheLife.revalidate);
	const expireSeconds = requestCacheLife?.expire ?? resolveRouteExpireSeconds(revalidateSeconds, options.expireSeconds);
	if (revalidateSeconds === null || Number.isNaN(revalidateSeconds) || revalidateSeconds <= 0) return null;
	return isrCacheControl(revalidateSeconds, {
		expireSeconds,
		staleSeconds: resolveClientStaleTimeSeconds(requestCacheLife)
	});
}
function appPageCacheControlHeader(cacheControl) {
	return cacheControl.revalidate === Infinity ? STATIC_CACHE_CONTROL : buildRevalidateCacheControl(cacheControl.revalidate, cacheControl.expire);
}
/**
* The completed response replaces a streamed 200 with the status Next.js sends
* for the render's special error, and stores that.
*/
function applyRscRenderStatus(outcome, renderStatus) {
	if (renderStatus.kind === "page") return outcome;
	if (renderStatus.kind === "unstorable") return {
		cacheable: false,
		reason: "render ended in a special error Next.js doesn't store"
	};
	return {
		...outcome,
		status: resolveAppPageRscResponseStatus(renderStatus.status),
		...renderStatus.headers ? { headers: renderStatus.headers } : {}
	};
}
/** Hand an adapter the document; its failure never holds back admission. */
function settleAdmittedDocument(capture, document) {
	try {
		capture?.(document);
	} catch (error) {
		console.error("[vinext] CDN adapter document capture error:", error);
	}
}
function finalizeEvaluatedAppPageResponse(response, options) {
	if (!isRouteCacheabilityEvaluation()) return null;
	const complete = deferRouteCacheability();
	if (!complete) {
		settleAdmittedDocument(options.captureAdmittedDocument, null);
		return response;
	}
	captureRouteCacheabilityResponsePolicy(captureCdnResponsePolicyHeaders(response.headers));
	const admit = (renderStatus) => {
		const observationState = options.consumeRenderObservationState?.();
		const cacheControl = resolveAppPageCacheControl({
			expireSeconds: options.expireSeconds,
			requestCacheLife: options.getRequestCacheLife?.(),
			revalidateSeconds: options.revalidateSeconds
		});
		const outcome = cacheControl ? {
			cacheable: true,
			cacheControl: appPageCacheControlHeader(cacheControl),
			...observationState && !observationState.requestApis.includes("searchParams") ? { searchParamsUnread: true } : {},
			...cacheControl.stale !== void 0 ? { staleTimeSeconds: cacheControl.stale } : {},
			tags: options.getPageTags()
		} : {
			cacheable: false,
			reason: "render did not produce a cache policy"
		};
		const admitted = renderStatus ? applyRscRenderStatus(outcome, renderStatus) : outcome;
		settleAdmittedDocument(options.captureAdmittedDocument, admitted.cacheable && admitted.searchParamsUnread === true && renderStatus?.kind === "page" ? renderStatus.document ?? null : null);
		complete(admitted);
	};
	let completed = false;
	const finish = () => {
		if (completed) return;
		completed = true;
		let ineligible;
		if (options.capturedDynamicUsageBeforeContextCleanup?.() === true || options.consumeDynamicUsage()) ineligible = {
			cacheable: false,
			dynamicUsage: true,
			reason: "dynamic API used during render"
		};
		else if (options.isStaticEligible === false) ineligible = {
			cacheable: false,
			reason: "route is not statically generated"
		};
		else if (response.headers.has("set-cookie") || hasExplicitNonCacheableResponsePolicy(response.headers)) ineligible = {
			cacheable: false,
			reason: "response explicitly opts out of shared caching"
		};
		if (ineligible) {
			options.consumeRenderObservationState?.();
			settleAdmittedDocument(options.captureAdmittedDocument, null);
			complete(ineligible);
			return;
		}
		if (!options.resolveRscRenderStatus) {
			admit();
			return;
		}
		options.resolveRscRenderStatus().then(admit, () => {
			options.consumeRenderObservationState?.();
			settleAdmittedDocument(options.captureAdmittedDocument, null);
			complete({
				cacheable: false,
				reason: "render status could not be resolved"
			});
		});
	};
	if (!response.body) {
		finish();
		return response;
	}
	return new Response(deferUntilStreamConsumed(response.body, finish), {
		headers: response.headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* Complete probe/admission classification for an App Page response that does
* not enter the ISR cache-write path. Ordinary requests pass through unchanged.
*/
function finalizeAppPageCacheabilityEvaluationResponse(response, options) {
	return finalizeEvaluatedAppPageResponse(response, options) ?? response;
}
function finalizeAppPageHtmlCacheResponse(response, options) {
	const probeResponse = finalizeEvaluatedAppPageResponse(response, options);
	if (probeResponse) {
		if (options.capturedRscDataPromise) {
			const adapter = getCdnCacheAdapter();
			if (adapter.captureAppPageRscData) adapter.captureAppPageRscData(options.capturedRscDataPromise);
			else options.capturedRscDataPromise.catch(() => {});
		}
		return probeResponse;
	}
	if (options.bypassInterceptionContextCache === true) {
		options.capturedRscDataPromise?.catch(() => {});
		const headers = new Headers(response.headers);
		applyUncacheableVariantNoStoreHeaders(headers, { omitCacheState: options.omitPendingDynamicCacheState === true });
		const clientResponse = new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers
		});
		markFrameworkLinkHeaders(clientResponse.headers, options.linkHeader);
		return clientResponse;
	}
	const [streamForClient, streamForCache] = response.body ? response.body.tee() : [null, null];
	const htmlKey = options.isrHtmlKey(options.cleanPathname);
	const rscKey = options.isrRscKey(options.cleanPathname, null, void 0, options.interceptionContext, options.interceptionId);
	const clientHeaders = new Headers(response.headers);
	if (options.preserveClientResponseHeaders !== true) applyPendingDynamicCdnHeaders(clientHeaders, options.getPageTags(), { omitCacheState: options.omitPendingDynamicCacheState === true });
	const cachePromise = (async () => {
		try {
			let cachedHtml = streamForCache ? await readStreamAsText(streamForCache) : "";
			const rscData = options.capturedRscDataPromise ? await options.capturedRscDataPromise : void 0;
			if (options.capturedDynamicUsageBeforeContextCleanup?.() === true || options.consumeDynamicUsage()) {
				options.isrDebug?.("HTML cache write skipped (dynamic usage during render)", htmlKey);
				return;
			}
			const cacheControl = resolveAppPageCacheControl({
				expireSeconds: options.expireSeconds,
				requestCacheLife: options.getRequestCacheLife?.(),
				revalidateSeconds: options.revalidateSeconds
			});
			if (!cacheControl) {
				options.isrDebug?.("HTML cache write skipped (no cache policy)", htmlKey);
				return;
			}
			if (options.clientTraceMetadataMarker) {
				const { stripClientTraceMetadataBlock } = await import("./client-trace-metadata.js");
				cachedHtml = stripClientTraceMetadataBlock(cachedHtml, options.clientTraceMetadataMarker);
			}
			const pageTags = options.getPageTags();
			const observationState = options.consumeRenderObservationState?.() ?? createEmptyAppPageRenderObservationState();
			const htmlRenderObservation = options.createHtmlRenderObservation({
				cacheTags: pageTags,
				state: observationState
			});
			const rscRenderObservation = options.createRscRenderObservation({
				cacheTags: pageTags,
				state: observationState
			});
			const linkHeader = options.linkHeader;
			const status = options.status ?? 200;
			if (!hasQueryInvariantRenderProof(htmlRenderObservation) || !hasQueryInvariantRenderProof(rscRenderObservation)) {
				options.isrDebug?.("HTML cache write skipped (searchParams not proven unread)", htmlKey);
				return;
			}
			const writes = [options.isrSet(htmlKey, buildAppPageCacheValue(cachedHtml, void 0, status, htmlRenderObservation, linkHeader ? {
				...options.headers,
				link: linkHeader
			} : options.headers), {
				cacheControl,
				tags: pageTags
			})];
			if (rscData) writes.push(options.isrSet(rscKey, buildAppPageCacheValue("", rscData, status, rscRenderObservation, options.headers), {
				cacheControl,
				tags: pageTags
			}));
			await Promise.all(writes);
			options.isrDebug?.("HTML cache written", htmlKey);
		} catch (cacheError) {
			console.error("[vinext] ISR cache write error:", cacheError);
		}
	})();
	options.waitUntil?.(cachePromise);
	const clientResponse = new Response(streamForClient, {
		status: response.status,
		statusText: response.statusText,
		headers: clientHeaders
	});
	markFrameworkLinkHeaders(clientResponse.headers, options.linkHeader);
	return clientResponse;
}
function finalizeAppPageRscCacheResponse(response, options) {
	const probeResponse = finalizeEvaluatedAppPageResponse(response, options);
	if (probeResponse) {
		options.capturedRscDataPromise?.catch(() => {});
		return probeResponse;
	}
	settleAdmittedDocument(options.captureAdmittedDocument, null);
	scheduleAppPageRscCacheWrite(options);
	const isUncacheableVariant = Boolean(options.mountedSlotsHeader) || options.bypassInterceptionContextCache === true;
	if (options.preserveClientResponseHeaders === true && !isUncacheableVariant) return response;
	const clientHeaders = new Headers(response.headers);
	if (isUncacheableVariant) applyUncacheableVariantNoStoreHeaders(clientHeaders, { omitCacheState: options.omitPendingDynamicCacheState === true });
	else applyPendingDynamicCdnHeaders(clientHeaders, options.getPageTags(), { omitCacheState: options.omitPendingDynamicCacheState === true });
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: clientHeaders
	});
}
function scheduleAppPageRscCacheWrite(options) {
	const capturedRscDataPromise = options.capturedRscDataPromise;
	if (!capturedRscDataPromise || options.dynamicUsedDuringBuild || options.mountedSlotsHeader || options.bypassInterceptionContextCache === true) return false;
	const rscKey = options.isrRscKey(options.cleanPathname, null, options.renderMode, options.interceptionContext, options.interceptionId);
	const cachePromise = (async () => {
		try {
			const rscData = await capturedRscDataPromise;
			if (options.consumeDynamicUsage()) {
				options.isrDebug?.("RSC cache write skipped (dynamic usage during render)", rscKey);
				return;
			}
			const renderStatus = await options.resolveRscRenderStatus?.() ?? { kind: "page" };
			const cacheControl = resolveAppPageCacheControl({
				expireSeconds: options.expireSeconds,
				requestCacheLife: options.getRequestCacheLife?.(),
				revalidateSeconds: options.revalidateSeconds
			});
			if (!cacheControl) {
				options.isrDebug?.("RSC cache write skipped (no cache policy)", rscKey);
				return;
			}
			const pageTags = options.getPageTags();
			const observationState = options.consumeRenderObservationState?.() ?? createEmptyAppPageRenderObservationState();
			const rscRenderObservation = options.createRscRenderObservation({
				cacheTags: pageTags,
				state: observationState
			});
			if (!hasQueryInvariantRenderProof(rscRenderObservation)) {
				options.isrDebug?.("RSC cache write skipped (searchParams not proven unread)", rscKey);
				return;
			}
			if (renderStatus.kind === "unstorable") {
				options.isrDebug?.("RSC cache write skipped (unstorable special error)", rscKey);
				return;
			}
			await options.isrSet(rscKey, renderStatus.kind === "special-error" ? buildAppPageCacheValue("", rscData, renderStatus.status, rscRenderObservation, renderStatus.headers) : buildAppPageCacheValue("", rscData, 200, rscRenderObservation), {
				cacheControl,
				tags: pageTags
			});
			options.isrDebug?.("RSC cache written", rscKey);
			const document = renderStatus.kind === "page" ? renderStatus.document : void 0;
			if (!document || !options.isrHtmlKey || !options.createHtmlRenderObservation) return;
			const htmlKey = options.isrHtmlKey(options.cleanPathname);
			const htmlRenderObservation = options.createHtmlRenderObservation({
				cacheTags: pageTags,
				state: observationState
			});
			if (!hasQueryInvariantRenderProof(htmlRenderObservation)) {
				options.isrDebug?.("HTML cache write skipped (searchParams not proven unread)", htmlKey);
				return;
			}
			await options.isrSet(htmlKey, buildAppPageCacheValue(document.html, void 0, 200, htmlRenderObservation, document.linkHeader ? { link: document.linkHeader } : void 0), {
				cacheControl,
				tags: pageTags
			});
			options.isrDebug?.("HTML cache written", htmlKey);
		} catch (cacheError) {
			console.error("[vinext] ISR RSC cache write error:", cacheError);
		}
	})();
	options.waitUntil?.(cachePromise);
	return true;
}
//#endregion
export { finalizeAppPageCacheabilityEvaluationResponse, finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse, scheduleAppPageRscCacheWrite };
