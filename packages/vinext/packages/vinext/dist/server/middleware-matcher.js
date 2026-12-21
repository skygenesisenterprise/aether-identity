import { requestContextFromRequest } from "../config/request-context.js";
import { checkHasConditions } from "../config/config-matchers.js";
import { compileMiddlewareMatcherPattern, isValidMiddlewareMatcherObjectConfig } from "./middleware-matcher-pattern.js";
//#region src/server/middleware-matcher.ts
const EMPTY_MIDDLEWARE_REQUEST_CONTEXT = {
	headers: new Headers(),
	cookies: {},
	query: new URLSearchParams(),
	host: ""
};
const INVALID_MATCHER_PATTERN = Symbol("invalid matcher pattern");
const _mwPatternCache = /* @__PURE__ */ new Map();
function matchesMiddleware(pathname, matcher, request, i18nConfig, localeContext) {
	if (!matcher) return true;
	if (typeof matcher === "string") return matchMatcherPattern(pathname, matcher, i18nConfig, localeContext);
	if (!Array.isArray(matcher)) return true;
	const requestContext = request ? requestContextFromRequest(request) : EMPTY_MIDDLEWARE_REQUEST_CONTEXT;
	for (const m of matcher) {
		if (typeof m === "string") {
			if (matchMatcherPattern(pathname, m, i18nConfig, localeContext)) return true;
			continue;
		}
		if (!isValidMiddlewareMatcherObjectConfig(m)) return true;
		if (!matchObjectMatcher(pathname, m, i18nConfig, localeContext)) continue;
		if (!checkHasConditions(m.has, m.missing, requestContext)) continue;
		return true;
	}
	return false;
}
/**
* Whether a pathname can reach middleware, ignoring request-specific
* `has`/`missing` conditions. This is deliberately separate from
* `matchesMiddleware`: ordinary middleware execution must still evaluate the
* full request, while cacheability certification needs a stable answer for
* every request that can share the pathname's cache entry.
*/
function matchesMiddlewarePathname(pathname, matcher, i18nConfig, localeContext) {
	if (!matcher) return true;
	if (typeof matcher === "string") return matchMatcherPattern(pathname, matcher, i18nConfig, localeContext);
	if (!Array.isArray(matcher)) return true;
	for (const item of matcher) {
		if (typeof item === "string") {
			if (matchMatcherPattern(pathname, item, i18nConfig, localeContext)) return true;
			continue;
		}
		if (!isValidMiddlewareMatcherObjectConfig(item)) return true;
		if (matchObjectMatcher(pathname, item, i18nConfig, localeContext)) return true;
	}
	return false;
}
function matchMatcherPattern(pathname, pattern, i18nConfig, localeContext) {
	if (localeContext?.kind === "next-data") return matchNextDataPattern(pathname, pattern, i18nConfig, true);
	if (!i18nConfig) return matchRequestPattern(pathname, pattern);
	if (localeContext) {
		if (localeContext.kind === "internal") return false;
		return matchRequestPattern(localeContext.kind === "literal" ? stripFirstPathSegment(pathname) : pathname, pattern);
	}
	return matchRequestPattern(stripLocalePrefix(pathname, i18nConfig) ?? pathname, pattern);
}
function matchObjectMatcher(pathname, matcher, i18nConfig, localeContext) {
	if (localeContext?.kind === "next-data") return matchNextDataPattern(pathname, matcher.source, i18nConfig, matcher.locale !== false);
	if (matcher.locale !== false) return matchMatcherPattern(pathname, matcher.source, i18nConfig, localeContext);
	return matchRequestPattern(localeContext?.kind === "defaulted" ? `/${localeContext.defaultLocale}${pathname !== "/" ? pathname : localeContext.restoreRootTrailingSlash ? "/" : ""}` : pathname, matcher.source);
}
const APP_ROUTE_TRANSPORT_SUFFIX = "\\.rsc|\\.segments/.+\\.segment\\.rsc";
const APP_ROUTE_TRANSPORT_SUFFIX_RE = /(?:\.rsc|\.segments\/.+\.segment\.rsc)$/;
/**
* Next.js compiles every matcher with optional App Router transport suffixes,
* so a matcher for `/about` runs middleware for `/about.rsc` too. Middleware
* still sees the path as requested.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/analysis/get-page-static-info.ts
*/
function matchRequestPattern(pathname, source) {
	if (matchPattern(pathname, source)) return true;
	if (!APP_ROUTE_TRANSPORT_SUFFIX_RE.test(pathname)) return false;
	return matchPattern(pathname, source === "/" ? `/(/?index(?:${APP_ROUTE_TRANSPORT_SUFFIX}))?` : `${source}{(${APP_ROUTE_TRANSPORT_SUFFIX})}?`);
}
function matchNextDataPattern(pathname, source, i18nConfig, localized) {
	if (compiledPattern(source) === INVALID_MATCHER_PATTERN) return true;
	return matchPattern(pathname, nextDataMatcherSource(source, i18nConfig, localized));
}
/**
* The source Next.js compiles for a matcher: an optional `_next/data/<buildId>`
* prefix, an internal locale segment under i18n, and an optional data suffix.
* Its App Router transport suffixes end in `.rsc`, so they can never match a
* `.json` data URL.
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/analysis/get-page-static-info.ts
*/
function nextDataMatcherSource(source, i18nConfig, localized) {
	const isRoot = source === "/";
	return `/:nextData(_next/data/[^/]{1,})?${i18nConfig && localized ? `/:nextInternalLocale((?!_next/)[^/.]{1,})${isRoot ? "" : source}` : source}${isRoot ? `(${i18nConfig ? "|\\.json|" : ""}/?index|/?index\\.json)?` : "{(\\.json)}?"}`;
}
function stripLocalePrefix(pathname, i18nConfig) {
	if (pathname === "/") return null;
	const lowerFirstSegment = pathname.split("/")[1]?.toLowerCase();
	if (!lowerFirstSegment || !i18nConfig.locales.some((locale) => locale.toLowerCase() === lowerFirstSegment)) return null;
	return stripFirstPathSegment(pathname);
}
function stripFirstPathSegment(pathname) {
	return "/" + pathname.split("/").slice(2).join("/");
}
function matchPattern(pathname, pattern) {
	if (pattern === "/" && (pathname === "//" || pathname === "/?" || pathname === "/#")) return false;
	const compiled = compiledPattern(pattern);
	if (compiled === INVALID_MATCHER_PATTERN) return true;
	return compiled.test(pathname);
}
function compiledPattern(pattern) {
	let cached = _mwPatternCache.get(pattern);
	if (cached === void 0) {
		cached = compileMatcherPattern(pattern);
		_mwPatternCache.set(pattern, cached);
	}
	return cached;
}
function compileMatcherPattern(pattern) {
	const result = compileMiddlewareMatcherPattern(pattern);
	if (result.regexp) return result.regexp;
	console.warn(`[vinext] Rejecting invalid middleware matcher: ${pattern}\n  ${result.error}.\n  Middleware will run for all paths to avoid bypassing request guards.`);
	return INVALID_MATCHER_PATTERN;
}
//#endregion
export { matchPattern, matchesMiddleware, matchesMiddlewarePathname };
