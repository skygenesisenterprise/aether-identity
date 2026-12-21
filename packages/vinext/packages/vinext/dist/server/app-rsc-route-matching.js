import { decodeMatchedParams, decodeRouteSegment, splitPathSegments } from "../routing/utils.js";
import { createAppRouteGraphInterceptionId } from "../routing/app-route-ids.js";
import { buildRouteTrie, trieMatchRaw } from "../routing/route-trie.js";
import { extractRawRoutePatternParams, matchRoutePatternPrefix, matchRoutePatternRaw } from "../routing/route-pattern.js";
import { getRenderedConcreteUrlPathsForRoute } from "./pregenerated-concrete-paths.js";
import { canonicalizeAppPageParams } from "./app-page-segment-state.js";
//#region src/server/app-rsc-route-matching.ts
/**
* Sentinel slot key used for sibling-style interception entries.
* When a matched intercept carries this key, the render layer replaces the
* route's main page element instead of a parallel slot.
*/
const SIBLING_PAGE_INTERCEPT_SLOT_KEY = "__vinext_page_intercept";
function createRouteParams() {
	return Object.create(null);
}
/**
* Whether each encoded raw segment is exactly the spelling the URL parser, as
* a browser runs it, gives its decoded form: `caf%C3%A9` for `café`, but `q&a`
* for `q&a`. `%61dmin`, `caf%c3%a9`, `%63af%C3%A9` and `q%26a` are other
* spellings of a page, which middleware never compared as its pathname.
*/
function isCanonicalPathEncoding(rawParts, decodedParts) {
	return rawParts.every((rawPart, index) => !rawPart.includes("%") || rawPart === new URL(`/${decodedParts[index]}`, "http://n").pathname.slice(1));
}
function appRscPathnameParts(pathname) {
	const pathOnly = pathname.split("?")[0];
	const normalizedPathname = pathOnly === "/" ? "/" : pathOnly.replace(/\/$/, "");
	return splitPathSegments(normalizedPathname);
}
function isAppRouteHandlerRoute(route) {
	return route.routeHandler != null || typeof route.__loadRouteHandler === "function";
}
function normalizeMatchedParamsForRoute(result) {
	if (isAppRouteHandlerRoute(result.route)) decodeMatchedParams(result.params);
	else canonicalizeAppPageParams(result.params);
}
/**
* @param decodedPathnamePatterns Static page patterns that answer their
*   segment-decoded pathname (built by `buildAppDecodedPathnamePatterns`).
*/
function createAppRscRouteMatcher(routes, decodedPathnamePatterns = []) {
	const routeTrie = buildRouteTrie(routes);
	const interceptLookup = createInterceptLookup(routes);
	const interceptionIds = new Set(interceptLookup.flatMap((entry) => entry.interceptionId === null ? [] : [entry.interceptionId]));
	const routeIndexes = new Map(routes.map((route, index) => [route, index]));
	const decodedPathnamePatternSet = new Set(decodedPathnamePatterns);
	const decodedPathnameRoutes = /* @__PURE__ */ new Map();
	for (const route of routes) {
		const key = route.patternParts.join("/");
		if (decodedPathnamePatternSet.has(route.pattern) && !decodedPathnameRoutes.has(key)) decodedPathnameRoutes.set(key, route);
	}
	function matchRawRequestParts(rawParts) {
		const result = trieMatchRaw(routeTrie, rawParts);
		if (result) normalizeMatchedParamsForRoute(result);
		return result;
	}
	function matchRequestParts(rawParts) {
		const result = matchRawRequestParts(rawParts);
		if (!result) return null;
		if (decodedPathnameRoutes.size > 0 && result.route.patternParts.some((part) => part.startsWith(":")) && !isAppRouteHandlerRoute(result.route) && rawParts.some((part) => part.includes("%"))) {
			const decodedParts = rawParts.map(decodeRouteSegment);
			const decodedPathname = decodedParts.join("/");
			const route = decodedPathnameRoutes.get(decodedPathname);
			if (route && route !== result.route && (isCanonicalPathEncoding(rawParts, decodedParts) || getRenderedConcreteUrlPathsForRoute(route.pattern)?.has(`/${decodedPathname}`) === true)) return {
				route,
				params: createRouteParams()
			};
		}
		return result;
	}
	return {
		hasInterceptionId(interceptionId) {
			return interceptionIds.has(interceptionId);
		},
		matchRoute(url) {
			return matchRequestParts(appRscPathnameParts(url));
		},
		matchRequestRoute(url) {
			return matchRequestParts(appRscPathnameParts(url));
		},
		matchRawRequestRoute(url) {
			return matchRawRequestParts(appRscPathnameParts(url));
		},
		findIntercept(pathname, sourcePathname = null, interceptionId = null) {
			if (sourcePathname === null) return null;
			const urlParts = appRscPathnameParts(pathname);
			const sourceParts = appRscPathnameParts(sourcePathname);
			const matchedSourceRoute = matchRawRequestParts(sourceParts);
			for (const entry of interceptLookup) {
				if (interceptionId !== null && entry.interceptionId !== interceptionId) continue;
				if (!matchInterceptSource(sourceParts, entry)) continue;
				const params = matchRoutePatternRaw(urlParts, entry.targetPatternParts);
				if (params === null) continue;
				canonicalizeAppPageParams(params);
				const concreteSourceRoute = matchedSourceRoute && entry.sourceMatchPatternParts !== null && !isAppRouteHandlerRoute(matchedSourceRoute.route) ? matchedSourceRoute : null;
				const concreteSourceRouteIndex = concreteSourceRoute ? routeIndexes.get(concreteSourceRoute.route) ?? entry.sourceRouteIndex : entry.sourceRouteIndex;
				const sourceRoute = routes[concreteSourceRouteIndex];
				if (sourceRoute && isAppRouteHandlerRoute(sourceRoute)) continue;
				const matchedSourceParams = concreteSourceRoute ? concreteSourceRoute.params : sourceRoute ? matchSlotOwnerSourceParams(sourceParts, sourceRoute.patternParts, entry.sourceMatchPatternParts !== null) : null;
				if (!concreteSourceRoute && matchedSourceParams) canonicalizeAppPageParams(matchedSourceParams);
				const ownerRoute = routes[entry.sourceRouteIndex];
				const rendersOwnerRoute = entry.ownerIsInterceptingRoute && concreteSourceRouteIndex !== entry.sourceRouteIndex && ownerRoute !== void 0;
				const renderedSourceParams = rendersOwnerRoute ? matchSlotOwnerSourceParams(sourceParts, ownerRoute.patternParts, true) : matchedSourceParams;
				if (rendersOwnerRoute && renderedSourceParams) canonicalizeAppPageParams(renderedSourceParams);
				if (matchedSourceParams === null && entry.sourceMatchPatternParts === null) continue;
				const sourceParams = renderedSourceParams && entry.sourceMatchPatternParts !== null ? pickPatternParams(renderedSourceParams, entry.sourceMatchPatternParts) : renderedSourceParams ?? createRouteParams();
				return {
					...entry,
					page: entry.__loadState.page,
					sourceRouteIsConcrete: concreteSourceRoute !== null,
					sourceRouteIndex: rendersOwnerRoute ? entry.sourceRouteIndex : concreteSourceRouteIndex,
					matchedParams: mergeMatchedParams(sourceParams, params),
					sourceMatchedParams: renderedSourceParams ?? createRouteParams(),
					authorizationSourceRouteIndex: concreteSourceRouteIndex,
					authorizationSourceParams: matchedSourceParams ?? createRouteParams()
				};
			}
			return null;
		}
	};
}
/**
* Whether a sibling intercept's owner route is the intercepting route: its
* page lives in the directory that holds the interception marker. An owner
* found elsewhere stands in for a marker directory without a page.
*/
function isInterceptingRoute(routeSegments, sourcePageSegments) {
	if (!routeSegments || !sourcePageSegments) return false;
	return sourcePageSegments.findIndex((segment) => /^\(\.+\)/.test(segment)) === routeSegments.length && routeSegments.every((segment, index) => segment === sourcePageSegments[index]);
}
/**
* Params for the slot owner when interception falls back to it instead of a
* concrete descendant source route. The owner is what renders, and
* `matchInterceptRoute` reads the promoted route's params solely from these,
* so dropping them would render a dynamic owner without its segments.
*
* An exact match covers a source that names the owner itself. It cannot
* succeed when the source names a deeper descendant — a rejected Route
* Handler, or a path with no concrete route — so once the descendants-allowed
* gate has approved the source, take the owner's params from that prefix.
*/
function matchSlotOwnerSourceParams(sourceParts, patternParts, descendantsAllowed) {
	const exact = matchRoutePatternRaw(sourceParts, patternParts);
	if (exact !== null) return exact;
	if (!descendantsAllowed || !matchRoutePatternPrefix(sourceParts, patternParts)) return null;
	return extractRawRoutePatternParams(patternParts, sourceParts);
}
/**
* Check whether the request's source pathname (Next-URL / interception
* context) satisfies the intercept entry's intercepting-route pattern, with
* descendants allowed. Mirrors the header regex shape Next.js emits for the
* generated interception rewrite: `^<pattern>(?:/.*)?$`.
*
* When the entry has no declared `sourceMatchPatternParts`, fall back to the
* legacy behavior of accepting any source (we still require the source to be
* non-null at the caller — see `findIntercept`).
*/
function matchInterceptSource(sourceParts, entry) {
	const patternParts = entry.sourceMatchPatternParts;
	if (!patternParts) return true;
	if (patternParts.length === 0) return true;
	return matchRoutePatternPrefix(sourceParts, patternParts);
}
function interceptSegmentPrecedence(segment) {
	if (!segment.startsWith(":")) return 0;
	if (segment.endsWith("*")) return 3;
	if (segment.endsWith("+")) return 2;
	return 1;
}
function compareInterceptTargetPatterns(a, b) {
	const sharedLength = Math.min(a.targetPatternParts.length, b.targetPatternParts.length);
	for (let index = 0; index < sharedLength; index++) {
		const aSegment = a.targetPatternParts[index];
		const bSegment = b.targetPatternParts[index];
		const precedence = interceptSegmentPrecedence(aSegment) - interceptSegmentPrecedence(bSegment);
		if (precedence !== 0) return precedence;
		if (aSegment !== bSegment) return aSegment.localeCompare(bSegment);
	}
	const lengthDifference = a.targetPatternParts.length - b.targetPatternParts.length;
	return lengthDifference !== 0 ? lengthDifference : a.targetPattern.localeCompare(b.targetPattern);
}
function createRoutePatternStructureKey(patternParts) {
	return JSON.stringify(patternParts.map((part) => {
		if (!part.startsWith(":")) return ["static", part];
		if (part.endsWith("*")) return ["optional-catch-all"];
		if (part.endsWith("+")) return ["catch-all"];
		return ["dynamic"];
	}));
}
function createPatternStructureToRouteGraphId(routes) {
	const routeGraphIds = /* @__PURE__ */ new Map();
	for (const route of routes) {
		const routeGraphId = route.ids?.route;
		if (typeof routeGraphId !== "string") continue;
		const key = createRoutePatternStructureKey(route.patternParts);
		const previous = routeGraphIds.get(key);
		if (previous === void 0) routeGraphIds.set(key, routeGraphId);
		else if (previous !== routeGraphId) routeGraphIds.set(key, null);
	}
	return routeGraphIds;
}
function createInterceptLookup(routes) {
	const patternToIndex = new Map(routes.map((r, i) => [r.pattern, i]));
	const patternStructureToRouteGraphId = createPatternStructureToRouteGraphId(routes);
	const resolveTargetRouteGraphId = (targetPattern) => patternStructureToRouteGraphId.get(createRoutePatternStructureKey(targetPattern.split("/").filter(Boolean))) ?? null;
	const interceptLookup = [];
	for (let routeIndex = 0; routeIndex < routes.length; routeIndex++) {
		const route = routes[routeIndex];
		if (route.slots) for (const [slotKey, slotModule] of Object.entries(route.slots)) {
			if (!slotModule.intercepts) continue;
			for (const intercept of slotModule.intercepts) {
				const sourceMatchPattern = intercept.sourceMatchPattern ?? null;
				const sourceMatchPatternParts = sourceMatchPattern ? sourceMatchPattern.split("/").filter(Boolean) : null;
				const ownerRouteIndex = sourceMatchPattern !== null ? patternToIndex.get(sourceMatchPattern) ?? routeIndex : routeIndex;
				interceptLookup.push({
					interceptionId: typeof slotModule.id === "string" && sourceMatchPattern !== null ? createAppRouteGraphInterceptionId(slotModule.id, sourceMatchPattern, intercept.targetPattern) : null,
					interceptionGraphId: null,
					sourceRouteIndex: ownerRouteIndex,
					ownerIsInterceptingRoute: false,
					slotKey,
					slotId: typeof slotModule.id === "string" ? slotModule.id : null,
					targetRouteGraphId: resolveTargetRouteGraphId(intercept.targetPattern),
					targetPattern: intercept.targetPattern,
					targetPatternParts: intercept.targetPattern.split("/").filter(Boolean),
					sourceMatchPattern,
					sourceMatchPatternParts,
					sourcePageSegments: intercept.sourcePageSegments ?? null,
					interceptLayouts: intercept.interceptLayouts,
					interceptLayoutSegments: intercept.interceptLayoutSegments,
					interceptBranchSegments: intercept.interceptBranchSegments,
					interceptLoadings: intercept.interceptLoadings,
					interceptLoadingTreePositions: intercept.interceptLoadingTreePositions,
					interceptNotFoundBranchSegments: intercept.interceptNotFoundBranchSegments,
					interceptNotFounds: intercept.interceptNotFounds,
					interceptNotFoundTreePositions: intercept.interceptNotFoundTreePositions,
					__loadInterceptNotFounds: intercept.__loadInterceptNotFounds,
					__loadInterceptLayouts: intercept.__loadInterceptLayouts,
					__loadInterceptLoadings: intercept.__loadInterceptLoadings,
					page: intercept.page,
					__pageLoader: intercept.__pageLoader,
					notFound: intercept.notFound,
					__loadNotFound: intercept.__loadNotFound,
					notFoundTreePosition: intercept.notFoundTreePosition,
					interceptForbiddens: intercept.interceptForbiddens,
					interceptForbiddenTreePositions: intercept.interceptForbiddenTreePositions,
					__loadInterceptForbiddens: intercept.__loadInterceptForbiddens,
					interceptUnauthorizeds: intercept.interceptUnauthorizeds,
					interceptUnauthorizedTreePositions: intercept.interceptUnauthorizedTreePositions,
					__loadInterceptUnauthorizeds: intercept.__loadInterceptUnauthorizeds,
					interceptErrors: intercept.interceptErrors,
					interceptErrorTreePositions: intercept.interceptErrorTreePositions,
					__loadInterceptErrors: intercept.__loadInterceptErrors,
					__loadState: {
						page: intercept.page,
						pageLoading: null,
						notFound: intercept.notFound,
						notFoundLoading: null,
						interceptLayoutsLoading: null
					},
					params: intercept.params
				});
			}
		}
		if (route.siblingIntercepts) for (const intercept of route.siblingIntercepts) {
			const sourceMatchPattern = intercept.sourceMatchPattern ?? null;
			const sourceMatchPatternParts = sourceMatchPattern ? sourceMatchPattern.split("/").filter(Boolean) : null;
			interceptLookup.push({
				interceptionId: typeof intercept.id === "string" ? intercept.id : null,
				interceptionGraphId: typeof intercept.id === "string" ? intercept.id : null,
				sourceRouteIndex: routeIndex,
				ownerIsInterceptingRoute: !isAppRouteHandlerRoute(route) && isInterceptingRoute(route.routeSegments, intercept.sourcePageSegments),
				slotKey: SIBLING_PAGE_INTERCEPT_SLOT_KEY,
				slotId: typeof intercept.slotId === "string" ? intercept.slotId : null,
				targetRouteGraphId: resolveTargetRouteGraphId(intercept.targetPattern),
				targetPattern: intercept.targetPattern,
				targetPatternParts: intercept.targetPattern.split("/").filter(Boolean),
				sourceMatchPattern,
				sourceMatchPatternParts,
				sourcePageSegments: intercept.sourcePageSegments ?? null,
				interceptLayouts: intercept.interceptLayouts,
				interceptLayoutSegments: intercept.interceptLayoutSegments,
				interceptBranchSegments: intercept.interceptBranchSegments,
				interceptLoadings: intercept.interceptLoadings,
				interceptLoadingTreePositions: intercept.interceptLoadingTreePositions,
				interceptNotFoundBranchSegments: intercept.interceptNotFoundBranchSegments,
				interceptNotFounds: intercept.interceptNotFounds,
				interceptNotFoundTreePositions: intercept.interceptNotFoundTreePositions,
				__loadInterceptNotFounds: intercept.__loadInterceptNotFounds,
				__loadInterceptLayouts: intercept.__loadInterceptLayouts,
				__loadInterceptLoadings: intercept.__loadInterceptLoadings,
				page: intercept.page,
				__pageLoader: intercept.__pageLoader,
				notFound: intercept.notFound,
				__loadNotFound: intercept.__loadNotFound,
				notFoundTreePosition: intercept.notFoundTreePosition,
				interceptForbiddens: intercept.interceptForbiddens,
				interceptForbiddenTreePositions: intercept.interceptForbiddenTreePositions,
				__loadInterceptForbiddens: intercept.__loadInterceptForbiddens,
				interceptUnauthorizeds: intercept.interceptUnauthorizeds,
				interceptUnauthorizedTreePositions: intercept.interceptUnauthorizedTreePositions,
				__loadInterceptUnauthorizeds: intercept.__loadInterceptUnauthorizeds,
				interceptErrors: intercept.interceptErrors,
				interceptErrorTreePositions: intercept.interceptErrorTreePositions,
				__loadInterceptErrors: intercept.__loadInterceptErrors,
				__loadState: {
					page: intercept.page,
					pageLoading: null,
					notFound: intercept.notFound,
					notFoundLoading: null,
					interceptLayoutsLoading: null
				},
				params: intercept.params
			});
		}
	}
	return interceptLookup.sort(compareInterceptTargetPatterns);
}
function mergeMatchedParams(sourceParams, targetParams) {
	return Object.assign(createRouteParams(), sourceParams, targetParams);
}
function pickPatternParams(params, patternParts) {
	const picked = createRouteParams();
	for (const patternPart of patternParts) {
		if (!patternPart.startsWith(":")) continue;
		const paramName = patternPart.endsWith("+") || patternPart.endsWith("*") ? patternPart.slice(1, -1) : patternPart.slice(1);
		const value = params[paramName];
		if (value !== void 0) picked[paramName] = value;
	}
	return picked;
}
//#endregion
export { SIBLING_PAGE_INTERCEPT_SLOT_KEY, createAppRscRouteMatcher, isAppRouteHandlerRoute };
