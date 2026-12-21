import { patternsStructurallyEquivalent } from "../routing/app-route-graph.js";
import { resolveClientRuntimeModule, resolveRuntimeEntryModule } from "./runtime-entry-module.js";
import { toClientRewrites } from "../client/client-rewrites.js";
import { hashRoutePatternParts } from "../routing/hashed-route-patterns.js";
import { toBrowserRouteManifestWire } from "../routing/browser-route-manifest.js";
//#region src/entries/app-browser-entry.ts
/**
* Generate the virtual browser entry module.
*
* This runs in the client (browser). It hydrates the page from the
* embedded RSC payload and handles client-side navigation by re-fetching
* RSC streams.
*/
function generateBrowserEntry(routes = [], pagesPrefetchRoutes = [], rewrites = {
	afterFiles: [],
	beforeFiles: [],
	fallback: []
}, locales = [], classifier) {
	const entryPath = resolveRuntimeEntryModule("app-browser-entry");
	const reactInstanceBootstrapPath = resolveClientRuntimeModule("react-instance-bootstrap");
	const prefetchRoutes = toLinkPrefetchRoutes(routes, classifier);
	const routeHandlers = pagesPrefetchRoutes.length > 0 ? toHashedRouteHandlerRoutes(routes) : [];
	const clientRewrites = toClientRewrites(rewrites);
	return `import ${JSON.stringify(reactInstanceBootstrapPath)};

window.__VINEXT_LINK_PREFETCH_ROUTES__ = ${JSON.stringify(prefetchRoutes)};
window.__VINEXT_APP_ROUTE_HANDLERS__ = ${JSON.stringify(routeHandlers)};
// Pages route manifest for hybrid ownership decisions. In a hybrid
// app+pages build the user can land on an App page, so the App browser
// entry must also expose the Pages manifest (the Pages client entry does
// the same — whichever entry runs first emits both globals).
window.__VINEXT_PAGES_LINK_PREFETCH_ROUTES__ = ${JSON.stringify(pagesPrefetchRoutes)};
window.__VINEXT_CLIENT_REWRITES__ = ${JSON.stringify(clientRewrites)};
window.__VINEXT_LOCALES__ = ${JSON.stringify(locales)};
import ${JSON.stringify(entryPath)};`;
}
/**
* Filter for routes that should appear in the `__VINEXT_LINK_PREFETCH_ROUTES__`
* manifest. Exported so the Pages Router client entry can reuse it when
* emitting the same manifest for hybrid builds — see issue #1526 and
* `pages-client-entry.ts`.
*/
function isLinkPrefetchRoute(route) {
	if (route.pagePath !== null) return true;
	return route.routePath === null && route.layouts.length > 0;
}
/**
* App route handlers for hybrid App/Pages ownership, with their static
* segments hashed so the client never receives their paths in plain text.
*/
function toHashedRouteHandlerRoutes(routes) {
	return routes.flatMap((route) => isLinkPrefetchRoute(route) ? [] : [{
		canPrefetchLoadingShell: false,
		documentOnly: true,
		isDynamic: route.isDynamic,
		patternParts: hashRoutePatternParts(route.patternParts)
	}]);
}
function requiresDynamicNavigationRequest(route) {
	return route.isDynamic && route.parallelSlots.length > 0;
}
function splitPatternParts(pattern) {
	return pattern.split("/").filter(Boolean);
}
function interceptTargetsRoute(interceptTargetPattern, route) {
	return patternsStructurallyEquivalent(splitPatternParts(interceptTargetPattern), route.patternParts);
}
function hasLoadingBoundary(route, hasSiblingInterceptLoading) {
	return route.loadingPath !== null || (route.loadingPaths?.some((_, index) => (route.loadingTreePositions?.[index] ?? 0) > 0) ?? false) || route.parallelSlots.some((slot) => slot.loadingPath !== null || (slot.loadingPaths?.length ?? 0) > 0 || slot.interceptingRoutes.some((intercept) => interceptTargetsRoute(intercept.targetPattern, route) && (intercept.loadingPaths?.length ?? 0) > 0)) || hasSiblingInterceptLoading;
}
/** Project an `AppRoute` down to the public `VinextLinkPrefetchRoute` shape. */
function toLinkPrefetchRoute(route, hasSiblingInterceptLoading = route.siblingIntercepts.some((intercept) => interceptTargetsRoute(intercept.targetPattern, route) && (intercept.loadingPaths?.length ?? 0) > 0), rendersDynamically = false) {
	return {
		canPrefetchLoadingShell: hasLoadingBoundary(route, hasSiblingInterceptLoading),
		patternParts: [...route.patternParts],
		isDynamic: route.isDynamic,
		...rendersDynamically ? { rendersDynamically: true } : {},
		...requiresDynamicNavigationRequest(route) ? { requiresDynamicNavigationRequest: true } : {},
		...(route.rootParamNames?.length ?? 0) > 0 ? { hasRootParams: true } : {}
	};
}
/**
* Project App routes together so sibling-intercept loading is applied to its
* target route. `classifier` reads each route's segment config, and each
* intercepting page's, which applies to its target route.
*/
function toLinkPrefetchRoutes(routes, classifier) {
	const siblingInterceptLoadingTargets = [];
	for (const route of routes) for (const intercept of route.siblingIntercepts) if ((intercept.loadingPaths?.length ?? 0) > 0) siblingInterceptLoadingTargets.push(splitPatternParts(intercept.targetPattern));
	const intercepts = classifier ? collectClassifiedIntercepts(routes, classifier) : [];
	return routes.filter(isLinkPrefetchRoute).map((route) => {
		const prefetchRoute = toLinkPrefetchRoute(route, siblingInterceptLoadingTargets.some((targetParts) => patternsStructurallyEquivalent(targetParts, route.patternParts)), classifier?.route(route) ?? false);
		const routeIntercepts = intercepts.filter(({ targetPatternParts }) => interceptTargetMayMatchRoute(targetPatternParts, route.patternParts)).map(({ intercept }) => intercept);
		return routeIntercepts.length > 0 ? {
			...prefetchRoute,
			intercepts: routeIntercepts
		} : prefetchRoute;
	});
}
/**
* Whether some URL matches both the intercept's target and the route:
* `/foo/:id` also intercepts a static `/foo/static` route, and `/:name/static`
* crosses `/foo/:id` at `/foo/static`. A catch-all counts as overlapping; the
* client checks the URL against the intercept's own target pattern anyway.
*/
function interceptTargetMayMatchRoute(targetPatternParts, routePatternParts) {
	const isParam = (part) => part.startsWith(":");
	const isCatchAll = (part) => isParam(part) && (part.endsWith("+") || part.endsWith("*"));
	for (let index = 0;; index++) {
		const target = targetPatternParts[index];
		const route = routePatternParts[index];
		if (target === void 0 || route === void 0) {
			const rest = target ?? route;
			return rest === void 0 || isCatchAll(rest) && rest.endsWith("*");
		}
		if (isCatchAll(target) || isCatchAll(route)) return true;
		if (!isParam(target) && !isParam(route) && target !== route) return false;
	}
}
/**
* Every intercepting page once, with its classification. A slot's intercepts
* are listed on each route that shares the slot. The intercepted response also
* renders branches of its source route that the intercepting page's tree
* doesn't cover, such as other slots, so a source route that renders
* dynamically makes the intercept dynamic too. The client also counts the
* descendant route an interception context resolves to.
*/
function collectClassifiedIntercepts(routes, classifier) {
	const sources = /* @__PURE__ */ new Map();
	const add = (intercept, layoutPaths, route) => {
		const key = `${intercept.sourceMatchPattern}\0${intercept.pagePath}`;
		const seen = sources.get(key);
		if (seen && (seen.route.pattern === intercept.sourceMatchPattern || route.pattern !== intercept.sourceMatchPattern)) return;
		sources.set(key, {
			intercept,
			layoutPaths,
			route
		});
	};
	for (const route of routes) {
		for (const slot of route.parallelSlots) {
			const slotLayoutPaths = slot.layoutPath ? [...route.layouts, slot.layoutPath] : route.layouts;
			for (const intercept of slot.interceptingRoutes) add(intercept, slotLayoutPaths, route);
		}
		for (const intercept of route.siblingIntercepts) add(intercept, route.layouts, route);
	}
	return [...sources.values()].map(({ intercept, layoutPaths, route }) => {
		const rendersDynamically = classifier.intercept(intercept, [...layoutPaths, ...intercept.layoutPaths]) || classifier.route(route);
		const targetPatternParts = splitPatternParts(intercept.targetPattern);
		return {
			intercept: {
				sourcePatternParts: splitPatternParts(intercept.sourceMatchPattern),
				targetPatternParts,
				...rendersDynamically ? { rendersDynamically: true } : {}
			},
			targetPatternParts
		};
	});
}
/**
* Generate the virtual module that holds the browser RouteManifest.
*
* The App browser runtime imports it dynamically when hydration starts, so the
* manifest, which grows with every route, stays out of the entry chunk. The
* JSON string keeps the parse on V8's fast JSON path.
*/
function generateBrowserRouteManifestModule(routeManifest) {
	if (routeManifest === null) return "export default null;";
	return `export default JSON.parse(${JSON.stringify(JSON.stringify(toBrowserRouteManifestWire(routeManifest)))});`;
}
//#endregion
export { generateBrowserEntry, generateBrowserRouteManifestModule, toHashedRouteHandlerRoutes, toLinkPrefetchRoute, toLinkPrefetchRoutes };
