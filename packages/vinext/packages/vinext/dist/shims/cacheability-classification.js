import { getRequestExecutionContext } from "./request-context.js";
//#region src/shims/cacheability-classification.ts
const CACHEABILITY_REQUEST_STATE = Symbol.for("vinext.cacheabilityRequestState");
/** Retain canonical tags across completed-response admission and adapter header shaping. */
function recordRouteCacheabilityCdnTags(tags) {
	if (tags === void 0) return;
	const state = readRouteCacheabilityState();
	if (state?.mode !== "admit") return;
	state.cdnCacheTags = [...tags];
}
/** Retain the exact trace metadata marker for completed shared-response admission. */
function recordRouteCacheabilityClientTraceMetadataMarker(marker) {
	const state = readRouteCacheabilityState();
	if (state?.mode !== "admit") return;
	state.clientTraceMetadataMarker = marker;
}
/** Preserve the existing policy when hybrid routing hands the request to Pages Router. */
function preserveRouteCacheabilityResponsePolicy() {
	const state = readRouteCacheabilityState();
	if (!state || state.mode !== "admit") return;
	if (state.route?.kind === "pages-page") return;
	state.preserveResponseCachePolicy = true;
}
function readRouteCacheabilityState() {
	const context = getRequestExecutionContext();
	if (!context) return null;
	return Reflect.get(context, CACHEABILITY_REQUEST_STATE) ?? null;
}
function beginRouteCacheability(kind, pattern) {
	const state = readRouteCacheabilityState();
	if (!state) return false;
	state.route = {
		kind,
		pattern
	};
	if (kind === "pages-page") state.preserveResponseCachePolicy = false;
	return true;
}
/** Forget the route a dispatch began classifying when routing resumes after rejecting it. */
function resetRouteCacheability() {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.route = void 0;
	state.patternDynamicReason = void 0;
}
/** Prevent shared caching when request processing before route dispatch was request-specific. */
function markRouteCacheabilityDynamic(reason) {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.forcedDynamicReason = reason;
}
/** Mark an effective route configuration that makes the whole pattern dynamic. */
function markRouteCacheabilityPatternDynamic(reason) {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.patternDynamicReason = reason;
}
/** Read a request-specific routing veto without making the route globally dynamic. */
function getRouteCacheabilityDynamicReason() {
	return readRouteCacheabilityState()?.forcedDynamicReason ?? null;
}
/** Reuse the active request's bounded response-capture envelope when available. */
function getRouteCacheabilityCaptureOptions() {
	const state = readRouteCacheabilityState();
	return state ? {
		captureBudget: state.captureBudget,
		captureDeadlineAt: state.captureDeadlineAt
	} : null;
}
/** Keep a completed response private without treating it as static-to-dynamic. */
function markRouteCacheabilityFinalResponseUncacheable(reason) {
	const state = readRouteCacheabilityState();
	if (!state || state.mode !== "admit") return;
	state.finalResponseVetoReason ??= reason;
}
/** Record that next.config explicitly owns the final response cache policy. */
function markRouteCacheabilityExplicitConfigPolicy() {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.explicitConfigCachePolicy = true;
}
/** Record a cache policy header, not just Vary, that a next.config rule set. */
function markRouteCacheabilityConfigCdnCachePolicy(name, value) {
	const state = readRouteCacheabilityState();
	if (!state) return;
	recordConfigCdnCachePolicyHeader(state, name, value);
}
/** Record a next.config cache policy header with the value a response carries. */
function recordConfigCdnCachePolicyHeader(state, name, value) {
	state.explicitConfigCachePolicy = true;
	const applied = new Headers([[name, value]]).get(name) ?? value;
	(state.configCdnCachePolicy ??= /* @__PURE__ */ new Map()).set(name.toLowerCase(), applied);
}
/** Record an explicit cache policy supplied by the Route Handler itself. */
function markRouteCacheabilityExplicitResponsePolicy() {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.explicitResponseCachePolicy = true;
}
/** Record that the response body reached clean EOF and is now a replay stream. */
function markRouteCacheabilityResponseBodyComplete() {
	const state = readRouteCacheabilityState();
	if (!state) return;
	state.completedResponseBody = true;
}
/** Record framework-owned policy so admission can identify policy added later. */
function captureRouteCacheabilityResponsePolicy(headers) {
	const state = readRouteCacheabilityState();
	if (!state || state.mode !== "admit") return;
	state.frameworkResponseCachePolicy = new Headers(headers);
}
/** True only for an authenticated probe that must render the matched App Page. */
function isRouteCacheabilityProbe() {
	return readRouteCacheabilityState()?.mode === "probe";
}
/** True when the outer Worker must decide cache admission after clean EOF. */
function isRouteCacheabilityEvaluation() {
	const mode = readRouteCacheabilityState()?.mode;
	return mode === "probe" || mode === "admit";
}
/** True for the authenticated routing pass that must not evaluate user components. */
function isRouteCacheabilityIdentityProbe() {
	return readRouteCacheabilityState()?.mode === "identity";
}
/** True for every side-effect-free staged Worker observation request. */
function isStagedCacheabilityProbeActive() {
	const mode = readRouteCacheabilityState()?.mode;
	return mode === "probe" || mode === "identity";
}
function deferRouteCacheability() {
	const state = readRouteCacheabilityState();
	if (!state?.route || state.completion) return null;
	state.completion = new Promise((resolve) => {
		state.complete = (outcome) => {
			const resolvedOutcome = state.forcedDynamicReason ? {
				cacheable: false,
				dynamicUsage: true,
				reason: state.forcedDynamicReason
			} : outcome;
			state.outcome = resolvedOutcome;
			resolve(resolvedOutcome);
		};
	});
	return (outcome) => state.complete?.(outcome);
}
function recordRouteCacheability(outcome) {
	const state = readRouteCacheabilityState();
	if (!state?.route) return;
	const resolvedOutcome = state.forcedDynamicReason ? {
		cacheable: false,
		dynamicUsage: true,
		reason: state.forcedDynamicReason
	} : outcome;
	state.outcome = resolvedOutcome;
	state.complete?.(resolvedOutcome);
}
function recordRouteCacheabilityProbeBailout(kind, outcome) {
	const state = readRouteCacheabilityState();
	if (state?.mode !== "probe" || !state.route) return;
	state.probeBailout = {
		kind,
		outcome
	};
	state.outcome = outcome;
	state.complete?.(outcome);
}
//#endregion
export { CACHEABILITY_REQUEST_STATE, beginRouteCacheability, captureRouteCacheabilityResponsePolicy, deferRouteCacheability, getRouteCacheabilityCaptureOptions, getRouteCacheabilityDynamicReason, isRouteCacheabilityEvaluation, isRouteCacheabilityIdentityProbe, isRouteCacheabilityProbe, isStagedCacheabilityProbeActive, markRouteCacheabilityConfigCdnCachePolicy, markRouteCacheabilityDynamic, markRouteCacheabilityExplicitConfigPolicy, markRouteCacheabilityExplicitResponsePolicy, markRouteCacheabilityFinalResponseUncacheable, markRouteCacheabilityPatternDynamic, markRouteCacheabilityResponseBodyComplete, preserveRouteCacheabilityResponsePolicy, readRouteCacheabilityState, recordConfigCdnCachePolicyHeader, recordRouteCacheability, recordRouteCacheabilityCdnTags, recordRouteCacheabilityClientTraceMetadataMarker, recordRouteCacheabilityProbeBailout, resetRouteCacheability };
