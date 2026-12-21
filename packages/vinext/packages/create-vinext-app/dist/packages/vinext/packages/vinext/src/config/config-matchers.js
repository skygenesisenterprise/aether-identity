import { configSourceError } from "./config-source.js";
import { isExternalUrl } from "../utils/external-url.js";
import "../server/request-pipeline.js";
//#region ../vinext/src/config/config-matchers.ts
/**
* Escape a string for inclusion in a regex character class / alternation.
* Mirrors `escape-string-regexp` semantics used by Next.js's processRoutes.
*/
function _escapeRegexString(value) {
	return value.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&");
}
/**
* Apply Next.js i18n locale-prefix transformation to a set of redirect,
* rewrite, or header rules. Mirrors the relevant slice of Next.js's `processRoutes`
* (load-custom-routes.ts) with one deliberate divergence noted below.
*
* For each rule:
*   - If `locale === false` or no i18n is configured, the rule is emitted
*     untouched. This is the core of issue #1336 item 1: with `locale: false`
*     the user-supplied source is matched against the raw locale-prefixed
*     URL so a `:locale` segment in the source captures the prefix itself.
*   - Otherwise an internal locale-capture variant is produced whose source
*     starts with `/:nextInternalLocale(en|sv|nl)` so that locale-prefixed
*     URLs match. For redirects only, a second variant prefixed with
*     `/${defaultLocale}` is also emitted, matching Next.js exactly.
*   - Headers get only that variant, exactly like Next.js. Every header
*     matcher caller splices the (domain-aware) default locale into
*     unprefixed request paths first (`normalizeDefaultLocalePathname`,
*     mirroring `resolve-routes.ts`), so `/about` is matched as `/en/about`.
*     `/_next/*` paths are left unprefixed and therefore only match
*     `locale: false` rules, as in Next.js.
*   - **Vinext divergence (redirects/rewrites only)**: we ALSO retain the
*     original (unprefixed) source, appended LAST so the locale-aware
*     variants win when both forms could match. Their callers normalise
*     default-locale paths too, so this is a legacy fallback. Headers never
*     get it: it would apply rules Next.js skips (`/((?!api).*)` would match
*     `/fr/api/x` as `fr/api/x`), and default-locale requests would match
*     both variants, appending additive headers such as `Set-Cookie` twice.
*
* Destinations that are local (start with `/`) are similarly rewritten with
* `/:nextInternalLocale` for the locale-capture variant so the locale
* survives the rewrite/redirect target.
*
* Mirrors the Next.js reference in
* packages/next/src/lib/load-custom-routes.ts — see `processRoutes`.
*/
function applyLocaleToRoutes(routes, i18n, type, options = {}) {
	if (!i18n || routes.length === 0) return routes;
	const trailingSlash = options.trailingSlash ?? false;
	const internalLocale = `/:nextInternalLocale(${i18n.locales.map(_escapeRegexString).join("|")})`;
	const suffixFor = (source) => source === "/" && !trailingSlash ? "" : source;
	const defaultLocales = type === "redirect" ? [i18n.defaultLocale] : [];
	const out = [];
	for (const r of routes) {
		if (r.locale === false) {
			out.push(r);
			continue;
		}
		const destination = "destination" in r ? r.destination : void 0;
		const isExternal = !!destination && !destination.startsWith("/");
		if (!isExternal) for (const locale of defaultLocales) {
			const localizedSource = `/${locale}${suffixFor(r.source)}`;
			out.push({
				...r,
				source: localizedSource,
				...type === "redirect" ? { defaultLocaleVariant: true } : {}
			});
		}
		const internalSource = `${internalLocale}${suffixFor(r.source)}`;
		let internalDestination = destination;
		if (internalDestination && internalDestination.startsWith("/") && !isExternal) internalDestination = `/:nextInternalLocale${internalDestination === "/" && !trailingSlash ? "" : internalDestination}`;
		const internalRoute = {
			...r,
			source: internalSource
		};
		if ("destination" in internalRoute && internalDestination !== void 0) internalRoute.destination = internalDestination;
		out.push(internalRoute);
		if (type !== "header") out.push(r);
	}
	return out;
}
//#endregion
export { applyLocaleToRoutes, configSourceError, isExternalUrl };
