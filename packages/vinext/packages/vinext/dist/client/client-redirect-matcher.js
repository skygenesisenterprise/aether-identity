import { matchRedirect } from "../config/config-matchers.js";
//#region src/client/client-redirect-matcher.ts
const matcherRules = /* @__PURE__ */ new WeakMap();
function getMatcherRule(redirect) {
	let rule = matcherRules.get(redirect);
	if (!rule) {
		rule = [{
			source: redirect.source,
			destination: redirect.destination ?? "/",
			permanent: redirect.permanent ?? false,
			has: redirect.has,
			missing: redirect.missing,
			locale: redirect.locale,
			basePath: redirect.basePath,
			defaultLocaleVariant: redirect.defaultLocaleVariant
		}];
		matcherRules.set(redirect, rule);
	}
	return rule;
}
/**
* Resolve the first matching client-safe redirect. A matching server-owned
* rule stops client evaluation and returns null so a later client-safe rule
* cannot take its place. The navigation then continues as it does in Next.js,
* which never resolves config redirects in the browser: a document request (or
* a data request that falls back to one) reaches the server rule, while a page
* without data fetching renders without it.
*/
function matchClientRedirect(pathname, redirects, context, basePathState) {
	for (const redirect of redirects) {
		const match = matchRedirect(pathname, getMatcherRule(redirect), context, basePathState);
		if (match === null) continue;
		return redirect.requiresServerEvaluation ? null : match;
	}
	return null;
}
//#endregion
export { matchClientRedirect };
