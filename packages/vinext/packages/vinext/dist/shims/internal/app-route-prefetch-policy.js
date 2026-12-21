import { stripBasePath } from "../../utils/base-path.js";
import { splitPathSegments } from "../../routing/utils.js";
import { createRouteTrieCache, matchRouteWithTrie, matchRouteWithTrieRawPathname } from "../../routing/route-matching.js";
import { matchRoutePatternPrefix, matchRoutePatternRaw } from "../../routing/route-pattern.js";
//#region src/shims/internal/app-route-prefetch-policy.ts
/** basePath from next.config.js, injected by the plugin at build time */
const __basePath = process.env.__NEXT_ROUTER_BASEPATH ?? "";
const linkPrefetchRouteTrieCache = createRouteTrieCache();
const ENCODED_PATH_DELIMITER_RE = /%(?:2f|5c)/i;
function toSameOriginRouteHref(href) {
	if (typeof window === "undefined") return null;
	let url;
	try {
		url = new URL(href, window.location.href);
	} catch {
		return null;
	}
	if (url.origin !== window.location.origin) return null;
	return `${stripBasePath(url.pathname, __basePath)}${url.search}`;
}
/** Href the manifest does not cover: no request, nothing reusable. */
const NO_APP_ROUTE_PREFETCH = {
	cacheForNavigation: false,
	dynamicStaleTime: "verbatim",
	fallbackTtl: "static",
	prefetchShellFirst: false,
	shouldPrefetch: false
};
function canAutoPrefetchFullAppRoute(href) {
	return resolveAutoAppRoutePrefetch(href).cacheForNavigation;
}
/**
* Whether the page the href renders is dynamic. Under an interception context
* that one of the route's intercepting pages matches, that page renders
* instead, and Next.js classifies it as its own route. When several match,
* any dynamic one counts. The intercepted response also renders the route the
* context resolves to, which can be a dynamic descendant of the intercept's
* source, so that route counts too.
*/
function resolveRendersDynamically(routes, route, interceptionContext, pathname) {
	if (interceptionContext !== null && route.intercepts) {
		const pathParts = splitPathSegments(pathname);
		const contextParts = splitPathSegments(interceptionContext);
		const matching = route.intercepts.filter((intercept) => matchRoutePatternRaw(pathParts, intercept.targetPatternParts) !== null && matchRoutePatternPrefix(contextParts, intercept.sourcePatternParts));
		if (matching.length > 0) return matching.some((intercept) => intercept.rendersDynamically === true) || matchRouteWithTrieRawPathname(interceptionContext, routes, linkPrefetchRouteTrieCache)?.route.rendersDynamically === true;
	}
	return route.rendersDynamically === true;
}
/**
* `interceptionContext` is the prefetch's interception context
* (`getPrefetchInterceptionContext`).
*/
function resolveAutoAppRoutePrefetch(href, interceptionContext = null) {
	if (typeof window === "undefined") return NO_APP_ROUTE_PREFETCH;
	const routes = window.__VINEXT_LINK_PREFETCH_ROUTES__;
	if (!routes) return NO_APP_ROUTE_PREFETCH;
	const routeHref = toSameOriginRouteHref(href);
	if (routeHref === null) return NO_APP_ROUTE_PREFETCH;
	const match = matchRouteWithTrie(routeHref, routes, linkPrefetchRouteTrieCache);
	if (!match) return NO_APP_ROUTE_PREFETCH;
	if (process.env.NODE_ENV === "production" && process.env.__NEXT_CONFIG_OUTPUT === "export") return resolveFullAppRoutePrefetch();
	const route = match.route;
	const requiresRouteTreePrefetch = String(process.env.__NEXT_CACHE_COMPONENTS) === "true" && route.hasRootParams === true;
	const routeUrl = new URL(routeHref, "http://vinext.local");
	const hasSearchParams = routeUrl.search !== "";
	const isFullyDynamicRootRoute = route.patternParts.length === 1 && route.patternParts[0]?.startsWith(":");
	const hasCacheComponentsLearningOnlyDynamicPath = route.isDynamic && String(process.env.__NEXT_CACHE_COMPONENTS) === "true" && (ENCODED_PATH_DELIMITER_RE.test(routeUrl.pathname) || isFullyDynamicRootRoute && !requiresRouteTreePrefetch);
	const rendersDynamically = resolveRendersDynamically(routes, route, interceptionContext, routeUrl.pathname);
	const cacheForNavigation = !hasSearchParams && !hasCacheComponentsLearningOnlyDynamicPath && (requiresRouteTreePrefetch || !route.canPrefetchLoadingShell && route.requiresDynamicNavigationRequest !== true && !rendersDynamically);
	return {
		cacheForNavigation,
		dynamicStaleTime: !cacheForNavigation ? "ignore" : String(process.env.__NEXT_CACHE_COMPONENTS) === "true" ? "verbatim" : "learning-only",
		fallbackTtl: "static",
		prefetchShellFirst: requiresRouteTreePrefetch || hasSearchParams || !route.isDynamic,
		...rendersDynamically ? { rendersDynamically: true } : {},
		...requiresRouteTreePrefetch ? { requiresRouteTreePrefetch: true } : {},
		shouldPrefetch: true
	};
}
function resolveFullAppRoutePrefetch() {
	return {
		cacheForNavigation: true,
		dynamicStaleTime: "full-prefetch",
		fallbackTtl: "static",
		prefetchShellFirst: true,
		shouldPrefetch: true
	};
}
//#endregion
export { canAutoPrefetchFullAppRoute, resolveAutoAppRoutePrefetch, resolveFullAppRoutePrefetch };
