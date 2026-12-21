import { fnv1a64 } from "../utils/hash.js";
//#region src/server/cache-proof.ts
const CACHE_PROOF_MODEL_SCHEMA_VERSION = 1;
const ALL_RENDER_REQUEST_API_KINDS = [
	"connection",
	"cookies",
	"draftMode",
	"headers",
	"params",
	"searchParams"
];
function buildBreakerFallback(code, fields = {}, mode = "renderFresh", scope = "affectedOutput") {
	return {
		kind: "breakerFallback",
		code,
		mode,
		scope,
		fields
	};
}
function sortedUnique(values) {
	return [...new Set(values)].sort();
}
function redactValue(value) {
	return `h:${fnv1a64(value)}`;
}
function sortedUniqueRedacted(values) {
	return sortedUnique(sortedUnique(values).map(redactValue));
}
function assertNever(value) {
	throw new Error(`Unhandled cache proof variant: ${String(value)}`);
}
function requestApiStatusRank(status) {
	switch (status) {
		case "notObserved": return 0;
		case "unknown": return 1;
		case "observed": return 2;
		default: return assertNever(status);
	}
}
function normalizeRequestApiObservations(observations) {
	const byKind = /* @__PURE__ */ new Map();
	for (const observation of observations) {
		const current = byKind.get(observation.kind);
		if (current === void 0 || requestApiStatusRank(observation.status) > requestApiStatusRank(current)) byKind.set(observation.kind, observation.status);
	}
	return [...byKind.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([kind, status]) => ({
		kind,
		status
	}));
}
function cacheProofDowngradeTargetRank(target) {
	switch (target) {
		case "public": return 0;
		case "publicVariant": return 1;
		case "private": return 2;
		case "privateUncacheable": return 3;
		case "freshRender": return 4;
		default: return assertNever(target);
	}
}
function maxCacheProofDowngradeTarget(current, candidate) {
	return cacheProofDowngradeTargetRank(candidate) > cacheProofDowngradeTargetRank(current) ? candidate : current;
}
function createDowngradeFallback(target, reasons) {
	switch (target) {
		case "public":
		case "publicVariant":
		case "private": return null;
		case "privateUncacheable": return buildBreakerFallback("CP_PRIVATE_DYNAMIC_DOWNGRADE", {
			reasonCodes: reasons.map((reason) => reason.code),
			target
		}, "privateUncacheable");
		case "freshRender": return buildBreakerFallback("CP_PRIVATE_DYNAMIC_DOWNGRADE", {
			reasonCodes: reasons.map((reason) => reason.code),
			target
		});
		default: return assertNever(target);
	}
}
function classifyObservedRequestApiDowngrade(kind) {
	switch (kind) {
		case "connection": return {
			code: "CP_DOWNGRADE_DYNAMIC_REQUEST_API",
			requestApi: "connection",
			target: "freshRender"
		};
		case "cookies": return {
			code: "CP_DOWNGRADE_PRIVATE_REQUEST_API",
			requestApi: "cookies",
			target: "private"
		};
		case "draftMode": return {
			code: "CP_DOWNGRADE_DRAFT_MODE",
			requestApi: "draftMode",
			target: "privateUncacheable"
		};
		case "headers": return {
			code: "CP_DOWNGRADE_PRIVATE_REQUEST_API",
			requestApi: "headers",
			target: "private"
		};
		case "params": return {
			code: "CP_DOWNGRADE_PUBLIC_REQUEST_API",
			requestApi: "params",
			target: "publicVariant"
		};
		case "searchParams": return {
			code: "CP_DOWNGRADE_PUBLIC_REQUEST_API",
			requestApi: "searchParams",
			target: "publicVariant"
		};
		default: return assertNever(kind);
	}
}
function classifyRenderObservationDowngrade(input) {
	const reasons = [];
	let target = "public";
	switch (input.cacheability) {
		case "public": break;
		case "private": {
			const reason = {
				code: "CP_DOWNGRADE_CACHEABILITY_PRIVATE",
				target: "private"
			};
			reasons.push(reason);
			target = maxCacheProofDowngradeTarget(target, reason.target);
			break;
		}
		case "uncacheable": {
			const reason = {
				code: "CP_DOWNGRADE_CACHEABILITY_UNCACHEABLE",
				target: "privateUncacheable"
			};
			reasons.push(reason);
			target = maxCacheProofDowngradeTarget(target, reason.target);
			break;
		}
		case "unknown": {
			const reason = {
				code: "CP_DOWNGRADE_CACHEABILITY_UNKNOWN",
				target: "freshRender"
			};
			reasons.push(reason);
			target = maxCacheProofDowngradeTarget(target, reason.target);
			break;
		}
		default: assertNever(input.cacheability);
	}
	if (input.completeness !== "complete") {
		const reason = {
			code: "CP_DOWNGRADE_INCOMPLETE_OBSERVATION",
			completeness: input.completeness,
			target: "freshRender"
		};
		reasons.push(reason);
		target = maxCacheProofDowngradeTarget(target, reason.target);
	}
	if (input.dynamicFetches.length > 0) {
		const reason = {
			code: "CP_DOWNGRADE_DYNAMIC_FETCH",
			dynamicFetchCount: input.dynamicFetches.length,
			target: "freshRender"
		};
		reasons.push(reason);
		target = maxCacheProofDowngradeTarget(target, reason.target);
	}
	const requestApis = normalizeRequestApiObservations(input.requestApis);
	for (const requestApi of requestApis) {
		if (requestApi.status === "notObserved") continue;
		const reason = requestApi.status === "unknown" ? {
			code: "CP_DOWNGRADE_UNKNOWN_REQUEST_API",
			requestApi: requestApi.kind,
			target: "freshRender"
		} : classifyObservedRequestApiDowngrade(requestApi.kind);
		reasons.push(reason);
		target = maxCacheProofDowngradeTarget(target, reason.target);
	}
	return {
		target,
		reasons,
		fallback: createDowngradeFallback(target, reasons),
		isPublicCacheCandidate: target === "public" || target === "publicVariant"
	};
}
function buildRenderRequestApiObservations(input) {
	const observedKinds = new Set(input.observed);
	const absentStatus = input.completeness === "complete" ? "notObserved" : "unknown";
	return ALL_RENDER_REQUEST_API_KINDS.map((kind) => ({
		kind,
		status: observedKinds.has(kind) ? "observed" : absentStatus
	}));
}
function buildRenderObservation(input) {
	const requestApis = normalizeRequestApiObservations(input.requestApis);
	const dynamicFetches = sortedUniqueRedacted(input.dynamicFetches);
	return {
		schemaVersion: 1,
		output: input.output,
		completeness: input.completeness,
		boundaryOutcome: input.boundaryOutcome,
		requestApis,
		dynamicFetches,
		cacheTags: sortedUnique(input.cacheTags),
		pathTags: sortedUnique(input.pathTags),
		cacheability: input.cacheability,
		downgrade: classifyRenderObservationDowngrade({
			cacheability: input.cacheability,
			completeness: input.completeness,
			dynamicFetches,
			requestApis
		})
	};
}
function hasCompleteNegativeRequestApiProof(observation, requiredApis) {
	if (observation.completeness !== "complete") return false;
	const statuses = /* @__PURE__ */ new Map();
	for (const requestApi of normalizeRequestApiObservations(observation.requestApis)) statuses.set(requestApi.kind, requestApi.status);
	for (const api of requiredApis) if (statuses.get(api) !== "notObserved") return false;
	return true;
}
/**
* Whether a stored App page's render is proven not to have read the request's
* query, so one entry may serve every query. Core only writes and reads
* entries with this proof.
*/
function hasQueryInvariantRenderProof(observation) {
	return observation !== void 0 && hasCompleteNegativeRequestApiProof(observation, ["searchParams"]);
}
function createCacheEntryReuseProof(decision) {
	if (decision === null) return {
		kind: "runtime-cache-entry",
		decision: null
	};
	switch (decision.kind) {
		case "reuse": return {
			kind: "runtime-cache-entry",
			decision: {
				canReuse: true,
				code: decision.proof.code,
				kind: "reuse",
				reuseClass: decision.proof.reuseClass
			}
		};
		case "fallback": return {
			kind: "runtime-cache-entry",
			decision: {
				canReuse: false,
				code: decision.fallback.code,
				kind: "reject",
				mode: decision.fallback.mode,
				scope: decision.fallback.scope
			}
		};
		default: return assertNever(decision);
	}
}
//#endregion
export { ALL_RENDER_REQUEST_API_KINDS, CACHE_PROOF_MODEL_SCHEMA_VERSION, buildRenderObservation, buildRenderRequestApiObservations, classifyRenderObservationDowngrade, createCacheEntryReuseProof, hasCompleteNegativeRequestApiProof, hasQueryInvariantRenderProof };
