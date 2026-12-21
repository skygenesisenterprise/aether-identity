//#region src/config/destination-params.ts
/**
* Destination param substitution for next.config.js redirects and rewrites.
*
* Kept free of server-only imports so the Pages Router client can apply simple
* beforeFiles rewrites with exactly the same substitution as the server.
*/
/**
* Cache for destination substitution regexes in substituteDestinationParams.
*
* The regex depends only on the set of param keys captured from the matched
* source pattern. Caching by sorted key list avoids recompiling a new RegExp
* for repeated redirect/rewrite calls that use the same param shape.
*/
const _compiledDestinationParamCache = /* @__PURE__ */ new Map();
/**
* Substitute all matched route params into a redirect/rewrite destination.
*
* Handles repeated params (e.g. `/api/:id/:id`) and catch-all suffix forms
* (`:path*`, `:path+`) in a single pass. Unknown params are left intact.
*
* Query substitution follows how Next.js consumes each destination kind:
*
* - A rewrite's query is parsed into an object before substitution, so the
*   target sees each param verbatim as one value. vinext encodes the whole
*   value so it round-trips back to that verbatim string.
* - A redirect's query is emitted as Location text with params inserted
*   verbatim, so an already percent-encoded capture is decoded once by the
*   client. vinext inserts redirect params verbatim too.
*
* A rewrite's absolute destination is proxied server-side, so params in its
* authority (`https://:tenant.example.com/`) are percent-encoded, keeping the
* `%XX` escapes a raw path capture already carries. A decoded `has` capture
* carrying `#`, `/`, `?`, `@` or `:` then makes the host invalid instead of
* moving the proxy to another host. Next.js substitutes the hostname verbatim
* and can be retargeted this way; vinext is stricter. Params in a rewrite's
* path follow substituteRewritePath.
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/server-route-utils.ts
*/
function substituteDestinationParams(destination, params, kind) {
	const paramRe = getDestinationParamRegex(params);
	if (!paramRe) return destination;
	const replaceParams = (value, encodeParam) => value.replace(paramRe, (_token, key) => encodeParam(params[key]));
	if (kind === "redirect") return replaceParams(destination, (value) => value);
	const hashIndex = destination.indexOf("#");
	const beforeHash = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
	const hash = hashIndex === -1 ? "" : destination.slice(hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	const beforeQuery = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
	const authorityEnd = getAbsoluteUrlAuthorityEnd(beforeQuery.replace(paramRe, (token) => "x".repeat(token.length)));
	const [path, pathHash] = substituteRewritePath(beforeQuery.slice(authorityEnd), paramRe, params, authorityEnd > 0);
	const query = queryIndex === -1 ? "" : `?${replaceParams(beforeHash.slice(queryIndex + 1), encodeRewriteQueryParamValue)}`;
	return `${replaceParams(beforeQuery.slice(0, authorityEnd), encodeAuthorityParam)}${path}${query}${pathHash ?? replaceParams(hash, (value) => value)}`;
}
/**
* Substitute params into a rewrite destination's path, returning the path and,
* when a param carried a `#`, the hash it starts.
*
* Next.js inserts path params verbatim, splits the result at the first `#`
* and escapes a `?` when it formats the URL. A decoded `has` capture can end
* the path with `#`, but neither `?` nor `#` can displace the destination's
* own query.
*
* An absolute destination is proxied with the URL parser, which removes tab
* and newlines, trims trailing control characters and spaces, and resolves
* `.`/`..` segments against the destination's literal path. Next.js sends a
* param's control characters and spaces percent-encoded, as vinext does, and
* its dot segments as written. A parsed URL cannot carry a `..` segment, so a
* dot segment that a param is in or next to is escaped once more (`.` as
* `%252E`, `%2e` as `%252e`) and stays inside the destination's path. The
* destination's own dot segments still resolve.
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/format-url.ts
*/
function substituteRewritePath(template, paramRe, params, absolute) {
	const encodeParam = absolute ? encodeAbsoluteUrlPathParam : encodePathQueryDelimiter;
	const paramRanges = [];
	let substituted = "";
	let templateIndex = 0;
	for (const match of template.matchAll(paramRe)) {
		substituted += template.slice(templateIndex, match.index);
		const value = encodeParam(params[match[1]]);
		paramRanges.push([substituted.length, substituted.length + value.length]);
		substituted += value;
		templateIndex = match.index + match[0].length;
	}
	substituted += template.slice(templateIndex);
	const [path, hash] = substituted.split("#", 2);
	const pathHash = hash === void 0 ? void 0 : hash ? `#${hash}` : "";
	if (!absolute) return [path, pathHash];
	return [path.replace(DOT_SEGMENT_RE, (_match, separator, segment, offset) => {
		const start = offset + separator.length;
		return paramRanges.some(([paramStart, end]) => paramStart <= start + segment.length && end >= start) ? separator + segment.replace(/\.|%(?=2e)/gi, (char) => char === "." ? "%252E" : "%25") : separator + segment;
	}), pathHash];
}
const DOT_SEGMENT_RE = /(^|[/\\])((?:\.|%2e){1,2})(?=[/\\]|$)/gi;
function encodePathQueryDelimiter(value) {
	return value.replaceAll("?", "%3F");
}
const ABSOLUTE_URL_PATH_PARAM_UNSAFE_RE = /[?\u0000- ]/g;
function encodeAbsoluteUrlPathParam(value) {
	return value.replace(ABSOLUTE_URL_PATH_PARAM_UNSAFE_RE, encodeURIComponent);
}
function getAbsoluteUrlAuthorityEnd(value) {
	const scheme = /^[a-z][a-z0-9+.-]*:[/\\\t\n\r]*/i.exec(value);
	if (!scheme && /^[/\\]/.test(value)) return 0;
	const start = scheme ? scheme[0].length : 0;
	const pathStart = value.slice(start).search(/[/\\]/);
	return pathStart === -1 ? value.length : start + pathStart;
}
/**
* Split a redirect destination's query into parts before substituting params,
* as Next.js's prepareDestination parses the template query first. Each part
* is `[key, keyText, valueText]`: the texts are the part's template text with
* params substituted verbatim (`valueText` is `null` without an `=`), and
* `key` is the decoded key, used only to match request params. Keeping these
* boundaries means a param containing `&` stays one value when the request
* query is merged in.
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
*/
function substituteRedirectDestinationQuery(destination, params) {
	const hashIndex = destination.indexOf("#");
	const beforeHash = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	if (queryIndex === -1) return [];
	const paramRe = getDestinationParamRegex(params);
	const substitute = (value) => paramRe ? value.replace(paramRe, (_token, key) => params[key]) : value;
	return beforeHash.slice(queryIndex + 1).split("&").filter(Boolean).map((part) => {
		const equalsIndex = part.indexOf("=");
		const keyText = substitute(equalsIndex === -1 ? part : part.slice(0, equalsIndex));
		const valueText = equalsIndex === -1 ? null : substitute(part.slice(equalsIndex + 1));
		return [
			decodeQueryKey(keyText),
			keyText,
			valueText
		];
	});
}
function decodeQueryKey(keyText) {
	const [entry] = new URLSearchParams(keyText.replace(/[&=]/g, (char) => encodeURIComponent(char)));
	return entry?.[0] ?? "";
}
function getDestinationParamRegex(params) {
	const keys = Object.keys(params);
	if (keys.length === 0) return null;
	const sortedKeys = [...keys].sort((a, b) => b.length - a.length);
	const cacheKey = sortedKeys.join("\0");
	let paramRe = _compiledDestinationParamCache.get(cacheKey);
	if (!paramRe) {
		const paramAlternation = sortedKeys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
		paramRe = new RegExp(`:(${paramAlternation})([+*])?(?![A-Za-z0-9_])`, "g");
		_compiledDestinationParamCache.set(cacheKey, paramRe);
	}
	return paramRe;
}
function encodeAuthorityParam(value) {
	return value.replace(/%(?![0-9a-f]{2})|[^A-Za-z0-9._~%-]/giu, encodeURIComponent);
}
function encodeRewriteQueryParamValue(value) {
	const params = new URLSearchParams();
	params.set("", value);
	return params.toString().slice(1);
}
//#endregion
export { substituteDestinationParams, substituteRedirectDestinationQuery };
