import "../utils/protocol-headers.js";
import { isVinextRscVaryField } from "./app-rsc-vary.js";
import { NEXT_ROUTER_STALE_TIME_HEADER, VINEXT_CACHEABILITY_PROBE_HEADER, VINEXT_CACHEABILITY_PROBE_ROUTE_HEADER, VINEXT_SPECIAL_ERROR_STATUS_HEADER, VINEXT_STALE_TIME_PENDING_HEADER } from "./headers.js";
import { hasSharedCacheCredentials, isNonCacheableCacheControl } from "../shims/cdn-cache.js";
import { CACHEABILITY_REQUEST_STATE, recordConfigCdnCachePolicyHeader } from "../shims/cacheability-classification.js";
import { NO_STORE_CACHE_CONTROL, applyCdnResponseBuildIdentityHeaders, applyCdnResponseHeaders, hasExplicitNonCacheableResponsePolicy, isCdnResponsePolicyHeader, readCdnResponseCacheControl, readCdnResponsePolicyHeaderName } from "./cache-control.js";
import { cacheabilityManifestPageState, cacheabilityManifestRouteState, cacheabilityRepresentationMatchesPageRoute, cacheabilityRequestIdentity, cacheabilityRoutePathname, findCacheabilityManifestRoute, parseCacheabilityManifest, resolveCacheabilityRepresentation } from "./cacheability-manifest.js";
import { workerCapabilityMatches } from "./worker-prerender-discovery.js";
import { CACHEABILITY_ADMISSION_ISOLATE_BODY_LIMIT, CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT, CACHEABILITY_PROBE_TIMEOUT_MS } from "./cacheability-limits.js";
import { applyResponseStagePolicyHeaders } from "./response-stage-policy.js";
//#region src/server/cacheability-request.ts
function cacheabilityVaryRejectionReason(headers, state) {
	const fields = (headers.get("Vary") ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
	if (fields.includes("*")) return "response uses Vary: *";
	if (state.responseVary === "verbatim") return null;
	return fields.some((name) => !isVinextRscVaryField(name)) ? "response cache does not support custom Vary fields" : null;
}
/** Encode the trusted route identity carried by a staged probe request. */
function serializeWorkerCacheabilityProbeRoute(route) {
	return encodeURIComponent(JSON.stringify([route.kind, route.pattern]));
}
/** Read route identity only after the surrounding probe request is authenticated. */
function readWorkerCacheabilityProbeRoute(request) {
	const raw = request.headers.get(VINEXT_CACHEABILITY_PROBE_ROUTE_HEADER);
	if (!raw) return null;
	try {
		const value = JSON.parse(decodeURIComponent(raw));
		if (!Array.isArray(value) || value.length !== 2) return null;
		const [kind, pattern] = value;
		if (kind !== "app-page" && kind !== "app-route" && kind !== "pages-page" || typeof pattern !== "string" || !pattern.startsWith("/")) return null;
		return {
			kind,
			pattern
		};
	} catch {
		return null;
	}
}
/** Authenticate and read the cacheability probe mode before internal headers are filtered. */
function readWorkerCacheabilityProbeMode(request, expectedSecret) {
	const requestedMode = request.headers.get(VINEXT_CACHEABILITY_PROBE_HEADER);
	if (requestedMode !== "1" && requestedMode !== "identity") return null;
	if (!expectedSecret || !workerCapabilityMatches(request.headers.get("x-vinext-prerender-secret") ?? "", expectedSecret)) return null;
	return requestedMode === "identity" ? "identity" : "probe";
}
/** Create probe state from a mode that was authenticated at the request boundary. */
function createWorkerCacheabilityProbeContext(base, mode, responseVary, resolvedRoutePathname) {
	const state = {
		captureDeadlineAt: Date.now() + CACHEABILITY_PROBE_TIMEOUT_MS,
		mode,
		responseVary,
		resolvedRoutePathname
	};
	return Object.assign(Object.create(Object.getPrototypeOf(base)), base, { [CACHEABILITY_REQUEST_STATE]: state });
}
function createWorkerCacheabilityContext(base, request, expectedSecret, responseVary) {
	const mode = readWorkerCacheabilityProbeMode(request, expectedSecret);
	return mode ? createWorkerCacheabilityProbeContext(base, mode, responseVary) : base;
}
let cachedManifest;
function readBoundManifest(raw, buildId) {
	if (cachedManifest?.raw === raw && cachedManifest.buildId === buildId) return cachedManifest.manifest;
	const manifest = parseCacheabilityManifest(raw, buildId);
	cachedManifest = {
		buildId,
		manifest,
		raw
	};
	return manifest;
}
function createWorkerCacheabilityAdmissionContext(base, request, rawManifest, buildId, requiresCompletedResponseAdmission = rawManifest != null, responseVary, resolvedRoutePathname, trustedRepresentation, options) {
	const identity = cacheabilityRequestIdentity(request, trustedRepresentation);
	const credentialedRequest = hasSharedCacheCredentials(request.headers);
	const routePathname = identity ? cacheabilityRoutePathname(resolvedRoutePathname ?? new URL(request.url).pathname, identity.representation) : void 0;
	if (!rawManifest) {
		if (!requiresCompletedResponseAdmission) return base;
		const state = {
			admission: identity ? {
				policy: "runtime",
				...identity,
				routePathname
			} : { policy: "deny" },
			captureDeadlineAt: Date.now() + CACHEABILITY_PROBE_TIMEOUT_MS,
			credentialedRequest,
			mode: "admit",
			applyCompletedResponsePolicy: options?.applyCompletedResponsePolicy,
			responseVary
		};
		return Object.assign(Object.create(Object.getPrototypeOf(base)), base, { [CACHEABILITY_REQUEST_STATE]: state });
	}
	const manifest = buildId ? readBoundManifest(rawManifest, buildId) : null;
	const state = {
		admission: manifest && identity ? {
			manifest,
			policy: "manifest",
			...identity,
			routePathname
		} : { policy: "deny" },
		captureDeadlineAt: Date.now() + CACHEABILITY_PROBE_TIMEOUT_MS,
		credentialedRequest,
		mode: "admit",
		applyCompletedResponsePolicy: options?.applyCompletedResponsePolicy,
		responseVary
	};
	return Object.assign(Object.create(Object.getPrototypeOf(base)), base, { [CACHEABILITY_REQUEST_STATE]: state });
}
function readState(ctx) {
	return Reflect.get(ctx, CACHEABILITY_REQUEST_STATE) ?? null;
}
/** Apply request-stage-vetted positive config policy inside the admission boundary. */
function applyResponseStageCachePolicy(response, ctx, policyHeaders) {
	if (!policyHeaders?.length) return response;
	recordConfigCachePolicy(readState(ctx), policyHeaders);
	try {
		applyResponseStagePolicyHeaders(response.headers, policyHeaders);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		applyResponseStagePolicyHeaders(headers, policyHeaders);
		return new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
	}
}
/** Record policy that a renderer applied before producing its response. */
function recordResponseStageCachePolicy(ctx, policyHeaders) {
	if (!policyHeaders?.length) return;
	recordConfigCachePolicy(readState(ctx), policyHeaders);
}
function recordConfigCachePolicy(state, policyHeaders) {
	if (!state) return;
	state.explicitConfigCachePolicy = true;
	for (const [name, value] of policyHeaders) if (isCdnResponsePolicyHeader(name)) recordConfigCdnCachePolicyHeader(state, name, value);
}
function probeResponse(state, routeState, outcome, status, renderer) {
	const dynamicUsage = renderer?.dynamicUsage === true || outcome.dynamicUsage === true || state.patternDynamicReason !== void 0;
	const body = {
		cacheControl: outcome.cacheControl,
		...dynamicUsage ? { dynamicUsage: true } : {},
		...state.explicitConfigCachePolicy ? { explicitConfigCachePolicy: true } : {},
		kind: state.route?.kind,
		pattern: state.route?.pattern,
		reason: outcome.reason,
		...renderer ? { rendererStatic: renderer.static } : {},
		...outcome.retryable ? { retryable: true } : {},
		...state.resolvedRoutePathname ? { routePathname: state.resolvedRoutePathname } : {},
		...routeState === "dynamic" ? { scope: state.patternDynamicReason ? "pattern" : "identity" } : {},
		state: routeState,
		status,
		version: 1
	};
	return applyCdnResponseBuildIdentityHeaders(Response.json(body, { headers: { "Cache-Control": NO_STORE_CACHE_CONTROL } }));
}
/**
* Convert an authenticated probe that terminated in request routing into a
* valid identity-scoped dynamic result. Middleware redirects, custom responses,
* and external rewrites never reach the reusable response stage.
*/
function finalizeRequestStageCacheabilityProbe(response, options) {
	if (!options.mode || options.responseStageDispatched || !options.route) return response;
	response.body?.cancel().catch(() => {});
	const body = {
		kind: options.route.kind,
		pattern: options.route.pattern,
		reason: "request routing completed without response-stage rendering",
		scope: "identity",
		state: "dynamic",
		status: response.status,
		terminal: true,
		version: 1
	};
	return applyCdnResponseBuildIdentityHeaders(Response.json(body, { headers: { "Cache-Control": NO_STORE_CACHE_CONTROL } }));
}
async function drainProbeBody(response, deadlineAt) {
	if (!response.body) return null;
	const reader = response.body.getReader();
	let timeout;
	try {
		while (true) {
			const remaining = deadlineAt - Date.now();
			if (remaining <= 0) return "response body did not complete before the probe deadline";
			const result = await Promise.race([reader.read(), new Promise((_, reject) => {
				timeout = setTimeout(() => reject(/* @__PURE__ */ new Error("response body did not complete before the probe deadline")), remaining);
			})]);
			if (timeout !== void 0) {
				clearTimeout(timeout);
				timeout = void 0;
			}
			if (result.done) return null;
		}
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	} finally {
		if (timeout !== void 0) clearTimeout(timeout);
		reader.cancel().catch(() => {});
		try {
			reader.releaseLock();
		} catch {}
	}
}
const isolateCaptureBudget = {
	maxBytes: CACHEABILITY_ADMISSION_ISOLATE_BODY_LIMIT,
	reservedBytes: 0
};
function createCacheabilityAdmissionCaptureBudget(maxBytes) {
	return {
		maxBytes,
		reservedBytes: 0
	};
}
function reserveChunk(budget, byteLength) {
	if (byteLength > budget.maxBytes - budget.reservedBytes) return false;
	budget.reservedBytes += byteLength;
	return true;
}
function releaseChunk(budget, chunk) {
	if (!chunk.reserved) return;
	chunk.reserved = false;
	budget.reservedBytes -= chunk.value.byteLength;
}
function releaseChunks(budget, chunks, start = 0) {
	for (let index = start; index < chunks.length; index++) releaseChunk(budget, chunks[index]);
}
async function readBeforeDeadline(promise, deadlineAt) {
	const remaining = deadlineAt - Date.now();
	if (remaining <= 0) return { kind: "timeout" };
	let timeout;
	try {
		return await Promise.race([promise.then((value) => ({
			kind: "value",
			value
		})), new Promise((resolve) => {
			timeout = setTimeout(() => resolve({ kind: "timeout" }), remaining);
		})]);
	} finally {
		if (timeout !== void 0) clearTimeout(timeout);
	}
}
function continueCapturedBody(reader, captured, budget, pendingRead) {
	let index = 0;
	let released = false;
	const release = () => {
		if (released) return;
		released = true;
		try {
			reader.releaseLock();
		} catch {}
	};
	return new ReadableStream({
		async pull(controller) {
			if (index < captured.length) {
				const chunk = captured[index++];
				controller.enqueue(chunk.value);
				releaseChunk(budget, chunk);
				return;
			}
			try {
				const result = await (pendingRead ?? reader.read());
				pendingRead = void 0;
				if (result.done) {
					release();
					controller.close();
				} else controller.enqueue(result.value);
			} catch (error) {
				release();
				controller.error(error);
			}
		},
		cancel(reason) {
			releaseChunks(budget, captured, index);
			try {
				reader.cancel(reason).catch(() => {}).finally(release);
			} catch {
				release();
			}
		}
	}, { highWaterMark: 0 });
}
function replayCapturedBody(captured, budget) {
	let index = 0;
	return new ReadableStream({
		pull(controller) {
			if (index >= captured.length) {
				controller.close();
				return;
			}
			const chunk = captured[index++];
			controller.enqueue(chunk.value);
			releaseChunk(budget, chunk);
		},
		cancel() {
			releaseChunks(budget, captured, index);
		}
	}, { highWaterMark: 0 });
}
async function captureCacheabilityAdmissionBody(body, deadlineAt, limit = CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT, budget = isolateCaptureBudget) {
	if (!body) return {
		body: null,
		kind: "captured"
	};
	const reader = body.getReader();
	const chunks = [];
	let total = 0;
	try {
		while (true) {
			const pendingRead = reader.read();
			const deadlineResult = await readBeforeDeadline(pendingRead, deadlineAt);
			if (deadlineResult.kind === "timeout") return {
				body: continueCapturedBody(reader, chunks, budget, pendingRead),
				kind: "fallback"
			};
			const result = deadlineResult.value;
			if (result.done) {
				reader.releaseLock();
				return {
					body: replayCapturedBody(chunks, budget),
					kind: "captured"
				};
			}
			const nextTotal = total + result.value.byteLength;
			const reserved = nextTotal <= limit && reserveChunk(budget, result.value.byteLength);
			chunks.push({
				reserved,
				value: result.value
			});
			total = nextTotal;
			if (!reserved) return {
				body: continueCapturedBody(reader, chunks, budget),
				kind: "fallback"
			};
		}
	} catch (error) {
		releaseChunks(budget, chunks);
		const release = () => {
			try {
				reader.releaseLock();
			} catch {}
		};
		try {
			const cancellation = reader.cancel(error);
			release();
			cancellation.catch(() => {}).finally(release);
		} catch {
			release();
		}
		throw error;
	}
}
function responseWithCachePolicy(response, body, outcome, browserCacheControl, completedRender) {
	const headers = new Headers(response.headers);
	if (typeof body === "string") headers.delete("Content-Length");
	for (const [name, value] of Object.entries(completedRender?.headers ?? {})) if (!headers.has(name)) headers.set(name, value);
	const cacheControl = outcome?.cacheable === true ? outcome.cacheControl : void 0;
	applyCdnResponseHeaders(headers, cacheControl ? {
		cacheControl,
		tags: outcome?.tags,
		browserCacheControl
	} : {
		cacheControl: NO_STORE_CACHE_CONTROL,
		browserCacheControl
	});
	if (cacheControl && completedRender) {
		headers.delete(VINEXT_STALE_TIME_PENDING_HEADER);
		if (completedRender.staleTimeSeconds !== void 0 && !headers.has("x-nextjs-stale-time")) headers.set(NEXT_ROUTER_STALE_TIME_HEADER, String(Math.floor(completedRender.staleTimeSeconds)));
	}
	const status = completedRender?.status ?? response.status;
	const completed = completedRender?.status;
	if (completed === 401 || completed === 403 || completed === 404) headers.set(VINEXT_SPECIAL_ERROR_STATUS_HEADER, String(completed));
	return new Response(body, {
		headers,
		status,
		statusText: status === response.status ? response.statusText : ""
	});
}
async function stripSharedHtmlClientTraceMetadata(body, marker) {
	if (!body) return null;
	const html = await new Response(body).text();
	const { stripClientTraceMetadataBlock } = await import("./client-trace-metadata.js");
	return stripClientTraceMetadataBlock(html, marker);
}
/** Only an explicitly authored provider policy may override framework storage. */
function explicitProviderOutcome(response, state) {
	const name = readCdnResponsePolicyHeaderName(response.headers);
	if (!name || name === "cache-control") return null;
	const value = response.headers.get(name);
	if (!(state.explicitResponseCachePolicy || state.configCdnCachePolicy?.get(name) === value || state.frameworkResponseCachePolicy && state.frameworkResponseCachePolicy.get(name) !== value) || !value) return null;
	const cacheControl = readCdnResponseCacheControl(response.headers);
	if (!cacheControl) return null;
	return isNonCacheableCacheControl(cacheControl) ? { cacheable: false } : {
		cacheable: true,
		cacheControl,
		...state.cdnCacheTags ? { tags: state.cdnCacheTags } : {}
	};
}
function completedRouteOutcome(response, state, rendererOutcome = state.outcome ?? null) {
	if (state.forcedDynamicReason) return {
		cacheable: false,
		reason: state.forcedDynamicReason
	};
	const varyRejectionReason = cacheabilityVaryRejectionReason(response.headers, state);
	if (varyRejectionReason) return {
		cacheable: false,
		reason: varyRejectionReason
	};
	if (response.headers.has("set-cookie")) return {
		cacheable: false,
		reason: "response sets a cookie"
	};
	if (rendererOutcome?.dynamicUsage) return rendererOutcome;
	const outcome = explicitProviderOutcome(response, state) ?? rendererOutcome;
	const tags = outcome?.tags ?? rendererOutcome?.tags ?? state.cdnCacheTags;
	return outcome && tags && outcome.tags !== tags ? {
		...outcome,
		tags
	} : outcome;
}
function staticToDynamicResponse(route) {
	const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
	applyCdnResponseHeaders(headers, { cacheControl: NO_STORE_CACHE_CONTROL });
	return new Response(`[vinext] Route ${route.pattern} changed from static to dynamic after deployment.`, {
		headers,
		status: 500
	});
}
function cacheabilityEvaluationFailureResponse(pattern) {
	const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
	applyCdnResponseHeaders(headers, { cacheControl: NO_STORE_CACHE_CONTROL });
	return new Response(`[vinext] Route ${pattern} failed during cacheability evaluation.`, {
		headers,
		status: 500
	});
}
function hasStrictFinalResponseVeto(response, state) {
	const providerHeaders = new Headers(response.headers);
	providerHeaders.delete("Cache-Control");
	return Boolean(state.finalResponseVetoReason || response.headers.has("set-cookie") || hasExplicitNonCacheableResponsePolicy(providerHeaders, state.frameworkResponseCachePolicy));
}
async function finalizeWorkerCacheabilityAdmission(response, state) {
	if (state.preserveResponseCachePolicy) return response;
	const browserCacheControl = state.explicitResponseCachePolicy || state.configCdnCachePolicy?.has("cache-control") || state.route?.kind === "pages-api" || state.route?.kind === "pages-page" && state.outcome?.cacheable !== true ? response.headers.get("Cache-Control") ?? void 0 : void 0;
	const admission = state.admission;
	if (state.route?.kind === "app-route" || state.route?.kind === "pages-api") {
		let manifestRoute = null;
		const responseOutcome = completedRouteOutcome(response, state);
		const representation = admission?.representation ? resolveCacheabilityRepresentation(admission.representation, state.route.kind) : null;
		const hasExplicitRuntimePolicy = responseOutcome?.cacheable === true;
		if (!admission || admission.policy === "deny" || !representation || !admission.requestKey) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
		if (admission.policy === "manifest" && state.route.kind === "app-route") {
			const manifest = admission.manifest;
			manifestRoute = findCacheabilityManifestRoute(manifest, state.route.kind, state.route.pattern);
		}
		const isManifestAuthorized = manifestRoute !== null && admission.routePathname !== void 0 && cacheabilityManifestRouteState(manifestRoute, admission.routePathname, representation) !== null;
		const canUseBoundedRuntimeAdmission = hasExplicitRuntimePolicy && (admission.policy === "runtime" || admission.policy === "manifest" && !isManifestAuthorized);
		if (!isManifestAuthorized && !canUseBoundedRuntimeAdmission || response.status >= 500 || state.credentialedRequest || state.forcedDynamicReason || hasStrictFinalResponseVeto(response, state) || cacheabilityVaryRejectionReason(response.headers, state) !== null) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
		const outcome = responseOutcome;
		if (state.completedResponseBody) {
			if (!outcome?.cacheable || !outcome.cacheControl) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
			if (!state.applyCompletedResponsePolicy) return response;
			return responseWithCachePolicy(response, response.body, outcome, browserCacheControl);
		}
		let captured;
		try {
			captured = await captureCacheabilityAdmissionBody(response.body, state.captureDeadlineAt, CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT, state.captureBudget ?? isolateCaptureBudget);
		} catch {
			return cacheabilityEvaluationFailureResponse(state.route.pattern);
		}
		if (captured.kind === "fallback") return responseWithCachePolicy(response, captured.body, null, browserCacheControl);
		return responseWithCachePolicy(response, captured.body, outcome, browserCacheControl);
	}
	if (!admission || admission.policy === "deny" || !admission.representation || !admission.requestKey || !state.route || response.status >= 500) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	const pageRoute = {
		kind: state.route.kind,
		pattern: state.route.pattern
	};
	const requestRepresentation = admission.representation;
	const representation = resolveCacheabilityRepresentation(requestRepresentation, pageRoute.kind);
	if (!cacheabilityRepresentationMatchesPageRoute(pageRoute.kind, representation)) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	let manifestRoute = null;
	let manifestRouteState = null;
	if (admission.policy === "manifest") {
		const manifest = admission.manifest;
		manifestRoute = findCacheabilityManifestRoute(manifest, pageRoute.kind, pageRoute.pattern);
		manifestRouteState = admission.routePathname ? cacheabilityManifestPageState(manifest, pageRoute, requestRepresentation, admission.routePathname) : null;
		if (!manifestRoute || !manifestRouteState) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	}
	if (state.forcedDynamicReason) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	if (hasStrictFinalResponseVeto(response, state)) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	if (cacheabilityVaryRejectionReason(response.headers, state) !== null) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	if (state.route.kind === "pages-page" && !state.completion && completedRouteOutcome(response, state)?.cacheable !== true) return responseWithCachePolicy(response, response.body, null, browserCacheControl);
	let captured;
	try {
		captured = await captureCacheabilityAdmissionBody(response.body, state.captureDeadlineAt, CACHEABILITY_ADMISSION_RESPONSE_BODY_LIMIT, state.captureBudget ?? isolateCaptureBudget);
	} catch {
		return cacheabilityEvaluationFailureResponse(state.route.pattern);
	}
	if (captured.kind === "fallback") return responseWithCachePolicy(response, captured.body, null, browserCacheControl);
	const rendererOutcome = state.completion ? await state.completion : state.outcome ?? null;
	const outcome = completedRouteOutcome(response, state, rendererOutcome);
	if (outcome?.cacheable !== true || !outcome.cacheControl) {
		if (manifestRoute && manifestRouteState === "static-candidate" && outcome?.dynamicUsage === true) {
			await captured.body?.cancel().catch(() => {});
			return staticToDynamicResponse(manifestRoute);
		}
		return responseWithCachePolicy(response, captured.body, null, browserCacheControl);
	}
	const effectivePolicyHeader = readCdnResponsePolicyHeaderName(response.headers);
	const replacesRendererPolicy = outcome !== rendererOutcome && effectivePolicyHeader !== null && state.configCdnCachePolicy?.get(effectivePolicyHeader) === response.headers.get(effectivePolicyHeader);
	if (state.route.kind === "app-page" && !replacesRendererPolicy && rendererOutcome?.searchParamsUnread !== true) return responseWithCachePolicy(response, captured.body, null, browserCacheControl);
	return responseWithCachePolicy(response, representation === "html" && state.clientTraceMetadataMarker ? await stripSharedHtmlClientTraceMetadata(captured.body, state.clientTraceMetadataMarker) : captured.body, outcome, browserCacheControl, rendererOutcome ?? void 0);
}
async function finalizeWorkerCacheabilityResponse(response, ctx) {
	const state = readState(ctx);
	if (!state) return response;
	if (state.mode === "admit") return finalizeWorkerCacheabilityAdmission(response, state);
	if (state.mode === "identity") {
		await response.body?.cancel().catch(() => {});
		return probeResponse(state, state.route ? "runtime-check" : "probe-failed", state.route ? { cacheable: false } : {
			cacheable: false,
			reason: "request did not resolve to a probeable page route"
		}, response.status);
	}
	if (!state.route) {
		await response.body?.cancel().catch(() => {});
		return probeResponse(state, "probe-failed", {
			cacheable: false,
			reason: "request did not resolve to a probeable page route"
		}, response.status);
	}
	if (state.probeBailout?.kind === "private-cache") {
		await response.body?.cancel().catch(() => {});
		return probeResponse(state, "dynamic", state.probeBailout.outcome, response.status);
	}
	if (response.status >= 500) {
		await response.body?.cancel().catch(() => {});
		return probeResponse(state, "probe-failed", {
			cacheable: false,
			reason: `route returned HTTP ${response.status}`
		}, response.status);
	}
	if (state.patternDynamicReason && !state.explicitConfigCachePolicy) {
		await response.body?.cancel().catch(() => {});
		return probeResponse(state, "dynamic", {
			cacheable: false,
			reason: state.patternDynamicReason
		}, response.status);
	}
	const drainFailure = await drainProbeBody(response, state.captureDeadlineAt);
	if (drainFailure) return probeResponse(state, "probe-failed", {
		cacheable: false,
		classificationFailure: true,
		reason: drainFailure,
		retryable: true
	}, response.status);
	const rendererOutcome = state.completion ? await state.completion : state.outcome ?? null;
	const outcome = completedRouteOutcome(response, state, rendererOutcome);
	if (!outcome) return probeResponse(state, "dynamic", {
		cacheable: false,
		reason: "completed render did not produce a reusable cache policy"
	}, response.status);
	return probeResponse(state, outcome.cacheable ? "static-candidate" : outcome.classificationFailure ? "probe-failed" : "dynamic", outcome, response.status, {
		dynamicUsage: rendererOutcome?.dynamicUsage === true,
		static: rendererOutcome?.cacheable === true && rendererOutcome.dynamicUsage !== true
	});
}
//#endregion
export { applyResponseStageCachePolicy, captureCacheabilityAdmissionBody, createCacheabilityAdmissionCaptureBudget, createWorkerCacheabilityAdmissionContext, createWorkerCacheabilityContext, createWorkerCacheabilityProbeContext, finalizeRequestStageCacheabilityProbe, finalizeWorkerCacheabilityResponse, readWorkerCacheabilityProbeMode, readWorkerCacheabilityProbeRoute, recordResponseStageCachePolicy, serializeWorkerCacheabilityProbeRoute };
