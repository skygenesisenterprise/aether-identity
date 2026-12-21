import { removeTrailingSlash, restoreBasePath, stripBasePath } from "../utils/base-path.js";
import { normalizePathnameForRouteMatch, splitPathnameForRouteMatch } from "../routing/utils.js";
import { normalizePath } from "./normalize-path.js";
import { matchRoutePattern } from "../routing/route-pattern.js";
import { APP_BFCACHE_SEGMENT_IDENTITIES_KEY, APP_INTERCEPTION_CONTEXT_KEY, APP_INTERCEPTION_KEY, APP_SLOT_BINDINGS_KEY, AppElementsWire, normalizeAppElementsSlotBindings } from "./app-elements-wire.js";
import "./app-elements.js";
import { isNestedBfcacheSlotSegmentIdFor } from "./bfcache-identity.js";
//#region src/server/app-browser-supplemental-refresh.ts
const SUPPLEMENTAL_REFRESH_TIMEOUT_MS = 1e4;
var SupplementalRefreshError = class extends Error {
	reason;
	constructor(reason) {
		super(`[vinext] Supplemental parallel-route refresh ${reason}`);
		this.name = "SupplementalRefreshError";
		this.reason = reason;
	}
};
function requireCompleteSupplementalRefresh(result) {
	if (result.degraded) throw new SupplementalRefreshError(result.reason);
	return result.value;
}
function resolveServerActionSupplementalRefresh(result, currentValue) {
	return result.degraded ? {
		retry: result.reason !== "aborted",
		value: currentValue
	} : {
		retry: false,
		value: result.value
	};
}
function mergeRefreshedParallelSlot(currentElements, refreshedElements) {
	const refreshedMetadata = AppElementsWire.readMetadata(refreshedElements);
	const interception = refreshedMetadata.interception;
	if (interception === null) {
		const refreshedBindings = refreshedMetadata.slotBindings.filter((binding) => binding.state === "active" && Object.hasOwn(refreshedElements, binding.slotId));
		if (refreshedBindings.length === 0) return currentElements;
		const currentMetadata = AppElementsWire.readMetadata(currentElements);
		if (refreshedBindings.some((binding) => {
			const parsedSlot = AppElementsWire.parseElementKey(binding.slotId);
			return parsedSlot?.kind === "slot" && parsedSlot.name === "children";
		})) {
			const refreshedSlotIds = new Set(refreshedBindings.map((binding) => binding.slotId));
			const refreshedChildrenBindings = refreshedBindings.filter((binding) => {
				const parsedSlot = AppElementsWire.parseElementKey(binding.slotId);
				return parsedSlot?.kind === "slot" && parsedSlot.name === "children";
			});
			const retainedBindings = currentMetadata.slotBindings.filter((binding) => {
				const parsedSlot = AppElementsWire.parseElementKey(binding.slotId);
				return binding.state === "active" && parsedSlot?.kind === "slot" && !refreshedSlotIds.has(binding.slotId) && Object.hasOwn(currentElements, binding.slotId);
			});
			const promotableChildrenBindings = currentMetadata.slotBindings.filter((binding) => {
				const parsedSlot = AppElementsWire.parseElementKey(binding.slotId);
				return binding.state === "unmatched" && parsedSlot?.kind === "slot" && parsedSlot.name === "children" && !refreshedSlotIds.has(binding.slotId);
			});
			const promotedBindings = refreshedChildrenBindings.length === 1 && promotableChildrenBindings.length === 1 ? [{
				...promotableChildrenBindings[0],
				activeRouteId: refreshedChildrenBindings[0].activeRouteId,
				state: "active"
			}] : [];
			const retainedSlotIds = new Set([...retainedBindings, ...promotedBindings].map((binding) => binding.slotId));
			const slotBindings = refreshedMetadata.slotBindings.filter((binding) => !retainedSlotIds.has(binding.slotId));
			slotBindings.push(...retainedBindings, ...promotedBindings);
			const merged = {
				...refreshedElements,
				...currentMetadata.interception === null ? {} : {
					[APP_INTERCEPTION_KEY]: currentMetadata.interception,
					[APP_INTERCEPTION_CONTEXT_KEY]: currentMetadata.interceptionContext
				},
				[APP_SLOT_BINDINGS_KEY]: normalizeAppElementsSlotBindings(slotBindings, { layoutIds: refreshedMetadata.layoutIds })
			};
			for (const binding of retainedBindings) merged[binding.slotId] = currentElements[binding.slotId];
			copySlotIdentities(merged, refreshedElements, currentElements, retainedBindings.map((binding) => binding.slotId));
			if (promotedBindings.length === 1) merged[promotedBindings[0].slotId] = refreshedElements[refreshedChildrenBindings[0].slotId];
			copyRefreshedBranchElements(merged, currentElements, { overwrite: false });
			return merged;
		}
		const refreshedSlotIds = new Set(refreshedBindings.map((binding) => binding.slotId));
		const slotBindings = currentMetadata.slotBindings.filter((binding) => !refreshedSlotIds.has(binding.slotId));
		slotBindings.push(...refreshedBindings);
		const merged = {
			...currentElements,
			[APP_SLOT_BINDINGS_KEY]: normalizeAppElementsSlotBindings(slotBindings, { layoutIds: currentMetadata.layoutIds })
		};
		for (const binding of refreshedBindings) merged[binding.slotId] = refreshedElements[binding.slotId];
		copySlotIdentities(merged, currentElements, refreshedElements, refreshedBindings.map((binding) => binding.slotId));
		copyRefreshedBranchElements(merged, refreshedElements);
		return merged;
	}
	const refreshedSlot = refreshedElements[interception.slotId];
	if (refreshedSlot === void 0) return currentElements;
	const currentMetadata = AppElementsWire.readMetadata(currentElements);
	const refreshedBinding = refreshedMetadata.slotBindings.find((binding) => binding.slotId === interception.slotId);
	const slotBindings = currentMetadata.slotBindings.filter((binding) => binding.slotId !== interception.slotId);
	if (refreshedBinding) slotBindings.push(refreshedBinding);
	const merged = {
		...currentElements,
		[interception.slotId]: refreshedSlot,
		[APP_SLOT_BINDINGS_KEY]: normalizeAppElementsSlotBindings(slotBindings, { layoutIds: currentMetadata.layoutIds })
	};
	copySlotIdentities(merged, currentElements, refreshedElements, [interception.slotId]);
	copyRefreshedBranchElements(merged, refreshedElements);
	return merged;
}
function copySlotIdentities(target, baseElements, slotElements, slotIds) {
	const isSlotSegment = (id) => slotIds.some((slotId) => id === slotId || isNestedBfcacheSlotSegmentIdFor(id, slotId));
	const isNestedSegment = (id) => !slotIds.includes(id) && isSlotSegment(id);
	for (const id of Object.keys(baseElements)) if (isNestedSegment(id)) delete target[id];
	for (const [id, element] of Object.entries(slotElements)) if (isNestedSegment(id)) target[id] = element;
	const identities = {};
	for (const [id, identity] of Object.entries(AppElementsWire.readMetadata(baseElements).bfcacheSegmentIdentities)) if (!isSlotSegment(id)) identities[id] = identity;
	for (const [id, identity] of Object.entries(AppElementsWire.readMetadata(slotElements).bfcacheSegmentIdentities)) if (isSlotSegment(id)) identities[id] = identity;
	if (Object.keys(identities).length > 0) target[APP_BFCACHE_SEGMENT_IDENTITIES_KEY] = identities;
	else delete target[APP_BFCACHE_SEGMENT_IDENTITIES_KEY];
}
function copyRefreshedBranchElements(target, refreshedElements, options = {}) {
	for (const [elementId, element] of Object.entries(refreshedElements)) {
		const parsed = AppElementsWire.parseElementKey(elementId);
		if ((parsed?.kind === "page" || parsed?.kind === "route") && (options.overwrite !== false || !Object.hasOwn(target, elementId))) target[elementId] = element;
	}
}
function resolvePersistedSourcePageRefreshes(options) {
	const sourceUrlsByPathname = /* @__PURE__ */ new Map();
	const refreshRoutePathname = removeTrailingSlash(normalizePath(normalizePathnameForRouteMatch(stripBasePath(options.refreshUrl.pathname, options.basePath))));
	if (options.state.previousNextUrl !== null) {
		const sourceUrl = new URL(options.state.previousNextUrl, options.refreshUrl);
		sourceUrlsByPathname.set(sourceUrl.pathname, sourceUrl);
	}
	const activeRoutePaths = options.activeRoutePaths ?? options.state.slotBindings.flatMap((binding) => {
		if (binding.state !== "active" || binding.activeRouteId == null) return [];
		const activeRoute = AppElementsWire.parseElementKey(binding.activeRouteId);
		return activeRoute?.kind === "route" && activeRoute.interceptionContext === null ? [activeRoute.path] : [];
	});
	for (const activeRoutePath of activeRoutePaths) {
		if (activeRoutePath !== refreshRoutePathname && (refreshRoutePathname === "/" || activeRoutePath.startsWith(refreshRoutePathname + "/"))) continue;
		const pathname = restoreBasePath(activeRoutePath, options.basePath);
		if (sourceUrlsByPathname.has(pathname)) continue;
		const sourceUrl = new URL(pathname, options.refreshUrl);
		sourceUrl.search = options.refreshUrl.search;
		sourceUrlsByPathname.set(pathname, sourceUrl);
	}
	const refreshPathAndSearch = `${options.refreshUrl.pathname}${options.refreshUrl.search}`;
	const resolved = [];
	for (const sourceUrl of sourceUrlsByPathname.values()) {
		const pathAndSearch = `${sourceUrl.pathname}${sourceUrl.search}`;
		if (pathAndSearch !== refreshPathAndSearch) resolved.push(pathAndSearch);
	}
	return resolved;
}
function getMatchedUrlPathname(matchedUrl) {
	return new URL(matchedUrl, "https://vinext.local").pathname;
}
function resolvePersistedRefreshInterceptions(options) {
	const { basePath, refreshUrl, requestInterceptionContext, routeManifest, state } = options;
	if (routeManifest === null) return [];
	const refreshPathname = stripBasePath(refreshUrl.pathname, basePath);
	const refreshPathParts = splitPathnameForRouteMatch(refreshPathname);
	const resolved = [];
	for (const binding of state.slotBindings) {
		if (binding.state !== "active" || !binding.activeRouteId) continue;
		if (!binding.interceptionId || !binding.interceptionSourceMatchedUrl) continue;
		const activeRoute = AppElementsWire.parseElementKey(binding.activeRouteId);
		if (activeRoute?.kind !== "route") continue;
		const match = routeManifest.segmentGraph.interceptions.get(binding.interceptionId);
		if (!match) continue;
		const retainedInterception = state.interception?.slotId === binding.slotId && matchRoutePattern(splitPathnameForRouteMatch(getMatchedUrlPathname(state.interception.targetMatchedUrl)), match.targetPatternParts) !== null ? state.interception : null;
		const targetPathname = retainedInterception?.targetMatchedUrl ?? activeRoute.path;
		const targetParts = splitPathnameForRouteMatch(getMatchedUrlPathname(targetPathname));
		if (requestInterceptionContext !== null && state.interception?.slotId === binding.slotId && matchRoutePattern(refreshPathParts, match.targetPatternParts) !== null && matchRoutePattern(targetParts, match.targetPatternParts) !== null) continue;
		const targetUrl = new URL(targetPathname, refreshUrl);
		targetUrl.pathname = restoreBasePath(targetUrl.pathname, basePath);
		targetUrl.search = refreshUrl.search;
		resolved.push({
			interception: match,
			interceptionContext: retainedInterception?.sourceMatchedUrl ?? binding.interceptionSourceMatchedUrl,
			targetPathname: `${targetUrl.pathname}${targetUrl.search}`
		});
	}
	return resolved;
}
function createSupplementalRefreshCoordinator() {
	const controllers = /* @__PURE__ */ new Set();
	return {
		abortAll() {
			for (const controller of controllers) controller.abort();
		},
		begin(options) {
			const controller = new AbortController();
			controllers.add(controller);
			if (options.activeNavigationId !== options.startedNavigationId) controller.abort();
			return {
				finish() {
					controllers.delete(controller);
				},
				signal: controller.signal
			};
		}
	};
}
async function resolveSupplementalRefreshes(options) {
	if (options.supplemental.length === 0) return {
		degraded: false,
		value: await options.primary
	};
	const controller = new AbortController();
	const abort = () => controller.abort(options.signal.reason);
	if (options.signal.aborted) abort();
	else options.signal.addEventListener("abort", abort, { once: true });
	const timeout = setTimeout(() => controller.abort(new DOMException("Supplemental refresh timed out", "TimeoutError")), options.timeoutMs ?? SUPPLEMENTAL_REFRESH_TIMEOUT_MS);
	try {
		if (controller.signal.aborted) return {
			degraded: true,
			reason: "aborted",
			value: await options.primary
		};
		const supplemental = options.supplemental.map((load) => load(controller.signal));
		const [primary, supplementalValues] = await Promise.all([options.primary, Promise.all(supplemental)]);
		let value = primary;
		for (const supplementalValue of supplementalValues) value = options.merge(value, supplementalValue);
		return {
			degraded: false,
			value
		};
	} catch {
		const reason = options.signal.aborted ? "aborted" : controller.signal.reason instanceof DOMException && controller.signal.reason.name === "TimeoutError" ? "timeout" : "failed";
		controller.abort();
		return {
			degraded: true,
			reason,
			value: await options.primary
		};
	} finally {
		clearTimeout(timeout);
		options.signal.removeEventListener("abort", abort);
	}
}
//#endregion
export { SupplementalRefreshError, createSupplementalRefreshCoordinator, mergeRefreshedParallelSlot, requireCompleteSupplementalRefresh, resolvePersistedRefreshInterceptions, resolvePersistedSourcePageRefreshes, resolveServerActionSupplementalRefresh, resolveSupplementalRefreshes };
