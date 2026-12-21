import { stripBasePath } from "../../utils/base-path.js";
import { compareHybridRoutePatterns } from "../../routing/utils.js";
import { createRouteTrieCache, matchRouteWithTrie } from "../../routing/route-matching.js";
import { getLocalePathPrefix } from "../../utils/domain-locale.js";
import { hashRoutePathname } from "../../routing/hashed-route-patterns.js";
//#region src/shims/internal/hybrid-client-route-owner-direct.ts
const appRouteTrieCache = createRouteTrieCache();
const appRouteHandlerTrieCache = createRouteTrieCache();
const pagesRouteTrieCache = createRouteTrieCache();
function patternFromParts(parts) {
	return "/" + parts.join("/");
}
function resolveSameOriginPathnames(href, basePath) {
	if (typeof window === "undefined") return null;
	let url;
	try {
		url = new URL(href, window.location.href);
	} catch {
		return null;
	}
	if (url.origin !== window.location.origin) return null;
	const appPathname = stripBasePath(url.pathname, basePath);
	const locale = getLocalePathPrefix(appPathname, window.__VINEXT_LOCALES__);
	const localePrefixLength = locale ? locale.length + 1 : 0;
	const pagesPathname = !locale ? appPathname : appPathname.length === localePrefixLength ? "/" : appPathname.slice(localePrefixLength);
	return {
		appPathname,
		pagesApiRequest: appPathname === "/api" || appPathname.startsWith("/api/"),
		pagesPathname
	};
}
function resolveSameOriginAppPathname(href, basePath) {
	return resolveSameOriginPathnames(href, basePath)?.appPathname ?? null;
}
function patternPartRank(part) {
	if (part === void 0) return 0;
	if (!part.startsWith(":")) return 1;
	if (part.endsWith("+")) return 3;
	if (part.endsWith("*")) return 4;
	return 2;
}
/**
* The route the App router picks when both match the same URL: the first part
* whose kind differs decides, static > dynamic > catch-all > optional
* catch-all, as in `routing/route-trie.ts`.
*/
function preferredAppRoute(page, handler) {
	if (page === null || handler === null) return page ?? handler;
	const length = Math.max(page.patternParts.length, handler.patternParts.length);
	for (let index = 0; index < length; index++) {
		const pageRank = patternPartRank(page.patternParts[index]);
		const handlerRank = patternPartRank(handler.patternParts[index]);
		if (pageRank !== handlerRank) return pageRank < handlerRank ? page : handler;
	}
	return page;
}
function matchDirectHybridClientRoutes(href, basePath) {
	const pathnames = resolveSameOriginPathnames(href, basePath);
	if (pathnames === null) return {
		appMatch: null,
		pagesApiRequest: false,
		pagesMatch: null
	};
	const appRoutes = window.__VINEXT_LINK_PREFETCH_ROUTES__;
	const appRouteHandlers = window.__VINEXT_APP_ROUTE_HANDLERS__;
	const pagesRoutes = window.__VINEXT_PAGES_LINK_PREFETCH_ROUTES__;
	return {
		appMatch: preferredAppRoute(appRoutes ? matchRouteWithTrie(pathnames.appPathname, appRoutes, appRouteTrieCache)?.route ?? null : null, appRouteHandlers?.length ? matchRouteWithTrie(hashRoutePathname(pathnames.appPathname), appRouteHandlers, appRouteHandlerTrieCache)?.route ?? null : null),
		pagesApiRequest: pathnames.pagesApiRequest,
		pagesMatch: pagesRoutes && !pathnames.pagesApiRequest ? matchRouteWithTrie(pathnames.pagesPathname, pagesRoutes, pagesRouteTrieCache)?.route ?? null : null
	};
}
function resolveMatchedHybridClientRouteOwner({ appMatch, pagesApiRequest, pagesMatch }) {
	if (pagesApiRequest) return appMatch?.isDynamic === false && !appMatch.documentOnly ? "app" : "document";
	if (appMatch === null && pagesMatch === null) return null;
	if (pagesMatch === null) return appMatch.documentOnly ? "document" : "app";
	if (appMatch === null) return "pages";
	const owner = compareHybridRoutePatterns(patternFromParts(pagesMatch.patternParts), pagesMatch.isDynamic, patternFromParts(appMatch.patternParts), appMatch.isDynamic);
	return owner === "app" && appMatch.documentOnly ? "document" : owner;
}
function resolveDirectHybridClientRouteOwner(href, basePath) {
	if (typeof window === "undefined") return null;
	return resolveMatchedHybridClientRouteOwner(matchDirectHybridClientRoutes(href, basePath));
}
//#endregion
export { matchDirectHybridClientRoutes, resolveDirectHybridClientRouteOwner, resolveMatchedHybridClientRouteOwner, resolveSameOriginAppPathname };
