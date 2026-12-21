import { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER, VINEXT_MW_CTX_HEADER, VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SECRET_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import { buildRequestHeadersFromMiddlewareResponse, getUnconsumedMiddlewareRequestHeaders } from "../utils/middleware-request-headers.js";
import { compileConfigSource, configSourceError, execConfigSource, matchConfigPattern } from "./config-source.js";
import { normalizeHost, parseCookies, requestContextFromRequest } from "./request-context.js";
import { isExternalUrl } from "../utils/external-url.js";
import { attachRequestCfMetadata } from "../server/request-pipeline.js";
import { substituteDestinationParams, substituteRedirectDestinationQuery } from "./destination-params.js";
import { compileHeaderParamTemplate, isValidHeaderPair } from "./header-params.js";
//#region src/config/config-matchers.ts
/**
* Cache for compiled has/missing condition value regexes in checkSingleCondition.
*
* Each has/missing condition may carry a `value` string that is compiled as a
* regex for matching against header/cookie/query/host values. The condition
* objects are static (from next.config.js) so the compiled RegExp never
* changes. Without caching, the value is recompiled on every request for every
* condition on every rule.
*
* Value is `null` when the value is not a valid regex (use exact string
* comparison instead).
*/
const _compiledConditionCache = /* @__PURE__ */ new Map();
/**
* Generic helper for the regex compilation cache above.
*
* The cache stores the compiled artifact (or `null` when the pattern could
* not be compiled) the first time a key is seen, and reuses it forever. The
* `undefined` sentinel distinguishes "not yet seen" from "seen and rejected"
* so we never recompile the same input.
*/
function getCachedRegex(cache, key, compile) {
	let value = cache.get(key);
	if (value === void 0) {
		value = compile();
		cache.set(key, value);
	}
	return value;
}
/**
* Redirect index for O(1) locale-static rule lookup.
*
* Many Next.js apps generate 50-100 redirect rules of the form:
*   /:locale(en|es|fr|...)?/some-static-path  →  /some-destination
*
* The compiled regex for each is like:
*   ^/(en|es|fr|...)?/some-static-path$
*
* When no redirect matches (the common case for ordinary page loads),
* matchRedirect previously ran exec() on every one of those regexes —
* ~2ms per call, ~2992ms total self-time in profiles.
*
* The index splits rules into two buckets:
*
*   localeStatic — rules whose source is exactly /:paramName(alt1|alt2|...)?/suffix
*     where `suffix` is a static path with no further params or regex groups.
*     These are indexed in a Map<suffix, entry[]> for O(1) lookup after a
*     single fast strip of the optional locale prefix.
*
*   linear — all other rules. Matched with the original O(n) loop.
*
* The index is stored in a WeakMap keyed by the redirects array so it is
* computed once per config load and GC'd when the array is no longer live.
*
* ## Ordering invariant
*
* Redirect rules must be evaluated in their original order (first match wins).
* Each locale-static entry stores its `originalIndex` so that, when a
* locale-static fast-path match is found, any linear rules that appear earlier
* in the array are still checked first.
*/
/**
* Matches `/:param(alternation)?/static/suffix` — the locale-static pattern.
*
* The `?` after the capture group is itself optional so that both forms are
* detected:
*   - `/:locale(en|fr)?/foo` (locale segment optional — user-written rules)
*   - `/:nextInternalLocale(en|fr)/foo` (locale segment mandatory — emitted
*      by `applyLocaleToRoutes` for the locale-capture variant)
* Both forms benefit from O(1) suffix lookup; the optionality is recorded
* on the entry so we know whether to try the no-locale-prefix bucket.
*
* The index must match exactly what the compiled source would. So the param
* name follows path-to-regexp's `\w` name lexer, the alternatives are plain
* words, possibly empty (a `.*` alternative could span several segments), and
* the suffix class only admits characters path-to-regexp treats as literals:
* `:` (param), `*` and `+` (modifiers), `(`, `{`, `?` and `\` are excluded.
*/
const _LOCALE_STATIC_RE = /^\/:\w+\(([\w-]*(?:\|[\w-]*)*)\)(\??)\/([a-zA-Z0-9_~.%@!$&',;=/-]+)$/;
/**
* ECMAScript's non-Unicode Canonicalize operation, which a RegExp with `i` and
* without `u` compares characters by: it keeps the original UTF-16 code unit
* when uppercasing expands it or maps a non-ASCII character to ASCII.
*/
function canonicalizeIgnoreCase(character) {
	const upper = character.toUpperCase();
	if (upper.length !== 1) return character;
	if (character.charCodeAt(0) >= 128 && upper.charCodeAt(0) < 128) return character;
	return upper;
}
/**
* Folds case as a RegExp with `i` and without `u` compares characters, as
* the compiled source does: `toLowerCase()` would also read the Kelvin sign
* as `k`.
*/
function foldCase(value) {
	if (!/[^ -~]/.test(value)) return value.toUpperCase();
	let folded = "";
	for (let i = 0; i < value.length; i++) folded += canonicalizeIgnoreCase(value[i]);
	return folded;
}
const _redirectIndexCache = /* @__PURE__ */ new WeakMap();
/**
* Build (or retrieve from cache) the redirect index for a given redirects array.
*
* Called once per config load from matchRedirect. The WeakMap ensures the index
* is recomputed if the config is reloaded (new array reference) and GC'd when
* the array is collected.
*/
function _getRedirectIndex(redirects) {
	let index = _redirectIndexCache.get(redirects);
	if (index !== void 0) return index;
	const localeStatic = /* @__PURE__ */ new Map();
	const linear = [];
	for (let i = 0; i < redirects.length; i++) {
		const redirect = redirects[i];
		const m = _LOCALE_STATIC_RE.exec(redirect.source);
		if (m && m[1] !== "" && !m[3].endsWith("/")) {
			const paramName = redirect.source.slice(2, redirect.source.indexOf("("));
			const alternation = m[1];
			const optional = m[2] === "?";
			const suffix = "/" + m[3];
			const altRe = compileRegExp("^(?:" + alternation + ")$", "i");
			if (!altRe) {
				linear.push([i, redirect]);
				continue;
			}
			const entry = {
				paramName,
				altRe,
				optional,
				redirect,
				originalIndex: i
			};
			const bucketKey = foldCase(suffix);
			const bucket = localeStatic.get(bucketKey);
			if (bucket) bucket.push(entry);
			else localeStatic.set(bucketKey, [entry]);
		} else linear.push([i, redirect]);
	}
	index = {
		localeStatic,
		linear
	};
	_redirectIndexCache.set(redirects, index);
	return index;
}
/** Hop-by-hop headers that should not be forwarded through a proxy. */
const HOP_BY_HOP_HEADERS = /* @__PURE__ */ new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailers",
	"transfer-encoding",
	"upgrade"
]);
/**
* Request hop-by-hop headers to strip before proxying with fetch().
* Intentionally narrower than HOP_BY_HOP_HEADERS: external rewrite proxying
* still forwards proxy auth credentials, while response sanitization strips
* them before returning data to the client.
*/
const REQUEST_HOP_BY_HOP_HEADERS = /* @__PURE__ */ new Set([
	"connection",
	"keep-alive",
	"te",
	"trailers",
	"transfer-encoding",
	"upgrade"
]);
/**
* Strip the fixed request hop-by-hop list. Fields the client nominates in
* `Connection` are forwarded, like Next.js: the headers here already include
* middleware's request overrides, so honouring the client's list would let it
* drop headers middleware set.
*/
function stripHopByHopRequestHeaders(headers) {
	for (const header of REQUEST_HOP_BY_HOP_HEADERS) headers.delete(header);
}
/**
* Compile a regex from next.config, or return null when it is invalid.
*
* Like Next.js, patterns are not checked for catastrophic backtracking: they
* run as written.
*/
function compileRegExp(pattern, flags) {
	try {
		return new RegExp(pattern, flags);
	} catch {
		return null;
	}
}
const _BASEPATH_DEFAULT = {
	basePath: "",
	hadBasePath: true
};
/**
* Decide whether a rule should be evaluated at all given the current
* basePath-gating state.
*
* Encodes the Next.js rules:
*   - basePath: false rule → only when the request was NOT under basePath
*     (i.e. it's the explicit opt-out path). When `basePath` itself is
*     empty, basePath: false rules are still allowed to match — there's
*     just no basePath to gate them.
*   - default rule (basePath !== false) → only when the request WAS under
*     basePath (or no basePath is configured).
*/
function shouldEvaluateRule(ruleBasePath, state) {
	if (!state.basePath) return true;
	return ruleBasePath === false ? !state.hadBasePath : state.hadBasePath;
}
/**
* Unpack `x-middleware-request-*` headers from the collected middleware
* response headers into the actual request, and strip all `x-middleware-*`
* internal signals so they never reach clients.
*
* `middlewareHeaders` is mutated in-place (matching keys are deleted).
* Returns a (possibly cloned) `Request` with the unpacked headers applied,
* and a fresh `RequestContext` built from it — ready for post-middleware
* config rule matching (beforeFiles, afterFiles, fallback).
*
* Works for both Node.js requests (mutable headers) and Workers requests
* (immutable — cloned only when there are headers to apply).
*
* `x-middleware-request-*` values are always plain strings (they carry
* individual header values), so the wider `string | string[]` type of
* `middlewareHeaders` is safe to cast here.
*/
function applyMiddlewareRequestHeaders(middlewareHeaders, request) {
	const nextHeaders = buildRequestHeadersFromMiddlewareResponse(request.headers, middlewareHeaders);
	const unconsumedRequestHeaders = getUnconsumedMiddlewareRequestHeaders(middlewareHeaders);
	for (const key of Object.keys(middlewareHeaders)) if (key.startsWith("x-middleware-") && key !== "x-middleware-cache" && !unconsumedRequestHeaders.has(key)) delete middlewareHeaders[key];
	if (nextHeaders) {
		const source = request;
		request = new Request(request.url, {
			method: request.method,
			headers: nextHeaders,
			body: request.body,
			signal: request.signal,
			duplex: request.body ? "half" : void 0
		});
		attachRequestCfMetadata(request, source);
	}
	return {
		request,
		postMwReqCtx: requestContextFromRequest(request)
	};
}
function _emptyParams() {
	return Object.create(null);
}
function _matchConditionValue(actualValue, expectedValue) {
	if (!expectedValue) return actualValue ? _emptyParams() : null;
	const re = _cachedConditionRegex(expectedValue);
	if (re) {
		const match = re.exec(actualValue);
		if (!match) return null;
		const params = _emptyParams();
		if (match.groups) {
			for (const [key, value] of Object.entries(match.groups)) if (value !== void 0) params[key] = value;
		}
		return params;
	}
	return actualValue === expectedValue ? _emptyParams() : null;
}
/**
* Check a single has/missing condition against request context.
* Returns captured params when the condition is satisfied, or null otherwise.
*/
function matchSingleCondition(condition, ctx) {
	switch (condition.type) {
		case "header": {
			const headerValue = ctx.headers.get(condition.key);
			if (headerValue === null) return null;
			return _matchConditionValue(headerValue, condition.value);
		}
		case "cookie": {
			if (!Object.hasOwn(ctx.cookies, condition.key)) return null;
			const cookieValue = ctx.cookies[condition.key];
			return _matchConditionValue(cookieValue, condition.value);
		}
		case "query": {
			const queryValues = ctx.query.getAll(condition.key);
			if (queryValues.length === 0) return null;
			if (!condition.value && queryValues.length > 1) return _emptyParams();
			return _matchConditionValue(queryValues[queryValues.length - 1], condition.value);
		}
		case "host":
			if (condition.value !== void 0) return _matchConditionValue(ctx.host, condition.value);
			return ctx.host === condition.key ? _emptyParams() : null;
		default: return null;
	}
}
/**
* Return a cached RegExp for a has/missing condition value string, compiling
* on first use. Returns null if the value is not a valid regex (fall back to
* exact string comparison).
*/
function _cachedConditionRegex(value) {
	return getCachedRegex(_compiledConditionCache, value, () => compileRegExp(`^${value}$`));
}
/**
* Check all has/missing conditions for a config rule.
* Returns true if the rule should be applied (all has conditions pass, all missing conditions pass).
*
* - has: every condition must match (the request must have it)
* - missing: every condition must NOT match (the request must not have it)
*/
function collectConditionParams(has, missing, ctx) {
	const params = _emptyParams();
	if (has) for (const condition of has) {
		const conditionParams = matchSingleCondition(condition, ctx);
		if (!conditionParams) return null;
		Object.assign(params, conditionParams);
	}
	if (missing) {
		for (const condition of missing) if (matchSingleCondition(condition, ctx)) return null;
	}
	return params;
}
function checkHasConditions(has, missing, ctx) {
	return collectConditionParams(has, missing, ctx) !== null;
}
/**
* Strip one trailing slash, preserving the root path `"/"`. Compiled sources
* accept an optional trailing slash, so the redirect index looks up the
* slash-free form.
*/
function stripTrailingSlashForConfigMatch(value) {
	return value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value;
}
/**
* Apply redirect rules from next.config.js.
* Returns the redirect info if a redirect was matched, or null.
*
* `ctx` provides the request context (cookies, headers, query, host) used
* to evaluate has/missing conditions. Next.js always has request context
* when evaluating redirects, so this parameter is required.
*
* ## Performance
*
* Rules with a locale-capture-group prefix (the dominant pattern in large
* Next.js apps — e.g. `/:locale(en|es|fr|...)?/some-path`) are handled via
* a pre-built index. Instead of running exec() on each locale regex
* individually, we:
*
*   1. Strip the optional locale prefix from the pathname with one cheap
*      string-slice check (no regex exec on the hot path).
*   2. Look up the stripped suffix in a Map<suffix, entry[]>.
*   3. For each matching entry, validate the captured locale string against
*      a small, anchored alternation regex.
*
* This reduces the per-request cost from O(n × regex) to O(1) map lookup +
* O(matches × tiny-regex), eliminating the ~2992ms self-time reported in
* profiles for apps with 63+ locale-prefixed rules.
*
* Rules that don't fit the locale-static pattern fall back to the original
* linear matchConfigPattern scan.
*
* ## Ordering invariant
*
* First match wins, preserving the original redirect array order. When a
* locale-static fast-path match is found at position N, all linear rules with
* an original index < N are checked via matchConfigPattern first — they are
* few in practice (typically zero) so this is not a hot-path concern.
*/
function matchRedirect(pathname, redirects, ctx, basePathState = _BASEPATH_DEFAULT, onRuleSourceMatch) {
	if (redirects.length === 0) return null;
	const normalizedPathname = stripTrailingSlashForConfigMatch(pathname);
	const index = _getRedirectIndex(redirects);
	let localeMatch = null;
	let localeMatchIndex = Infinity;
	if (index.localeStatic.size > 0) {
		const noLocaleBucket = index.localeStatic.get(foldCase(normalizedPathname));
		if (noLocaleBucket) for (const entry of noLocaleBucket) {
			if (!entry.optional) continue;
			if (entry.originalIndex >= localeMatchIndex) continue;
			const redirect = entry.redirect;
			if (!shouldEvaluateRule(redirect.basePath, basePathState)) continue;
			onRuleSourceMatch?.(redirect);
			const conditionParams = redirect.has || redirect.missing ? collectConditionParams(redirect.has, redirect.missing, ctx) : _emptyParams();
			if (!conditionParams) continue;
			localeMatch = {
				redirect,
				params: {
					[entry.paramName]: "",
					...conditionParams
				}
			};
			localeMatchIndex = entry.originalIndex;
			break;
		}
		const slashTwo = normalizedPathname.indexOf("/", 1);
		if (slashTwo !== -1) {
			const suffix = normalizedPathname.slice(slashTwo);
			const localePart = normalizedPathname.slice(1, slashTwo);
			const localeBucket = index.localeStatic.get(foldCase(suffix));
			if (localeBucket) for (const entry of localeBucket) {
				if (entry.originalIndex >= localeMatchIndex) continue;
				if (!entry.altRe.test(localePart)) continue;
				const redirect = entry.redirect;
				if (!shouldEvaluateRule(redirect.basePath, basePathState)) continue;
				onRuleSourceMatch?.(redirect);
				const conditionParams = redirect.has || redirect.missing ? collectConditionParams(redirect.has, redirect.missing, ctx) : _emptyParams();
				if (!conditionParams) continue;
				localeMatch = {
					redirect,
					params: {
						[entry.paramName]: localePart,
						...conditionParams
					}
				};
				localeMatchIndex = entry.originalIndex;
				break;
			}
		}
	}
	for (const [origIdx, redirect] of index.linear) {
		if (origIdx >= localeMatchIndex) break;
		if (!shouldEvaluateRule(redirect.basePath, basePathState)) continue;
		const params = matchConfigPattern(pathname, redirect.source);
		if (params) {
			onRuleSourceMatch?.(redirect);
			const conditionParams = redirect.has || redirect.missing ? collectConditionParams(redirect.has, redirect.missing, ctx) : _emptyParams();
			if (!conditionParams) continue;
			return resolveRedirectMatch(redirect, {
				...params,
				...conditionParams
			}, basePathState);
		}
	}
	return localeMatch && resolveRedirectMatch(localeMatch.redirect, localeMatch.params, basePathState);
}
/**
* Apply rewrite rules from next.config.js.
* Returns the rewritten URL or null if no rewrite matched.
*
* `ctx` provides the request context (cookies, headers, query, host) used
* to evaluate has/missing conditions. Next.js always has request context
* when evaluating rewrites, so this parameter is required.
*/
function matchRewrite(pathname, rewrites, ctx, basePathState = _BASEPATH_DEFAULT, paramsPathname = pathname, onRuleSourceMatch) {
	for (const rewrite of rewrites) {
		if (!shouldEvaluateRule(rewrite.basePath, basePathState)) continue;
		const matched = execConfigSource(pathname, rewrite.source);
		if (matched) {
			onRuleSourceMatch?.(rewrite);
			const { params, unmatched } = paramsPathname === pathname ? matched : execConfigSource(paramsPathname, rewrite.source) ?? matched;
			const conditionParams = rewrite.has || rewrite.missing ? collectConditionParams(rewrite.has, rewrite.missing, ctx) : _emptyParams();
			if (!conditionParams) continue;
			const rewriteParams = {
				...params,
				...conditionParams
			};
			return substituteAndSanitizeRewriteDestination(serializeRewriteDestinationTemplate(rewrite.destination), rewriteParams, unmatched.filter((key) => !(key in conditionParams)));
		}
	}
	return null;
}
/**
* Next.js prepareDestination URL-parses the destination template before it
* substitutes params, so a literal `é` routes as `%C3%A9` while substituted
* values stay verbatim: a captured `../admin` is never resolved to `/admin`.
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
*/
function serializeRewriteDestinationTemplate(destination) {
	if (!destination.startsWith("/") || destination.startsWith("//")) return destination;
	const parsed = new URL(destination, "http://n");
	return parsed.pathname + parsed.search + parsed.hash;
}
/**
* Check whether a rewrite source can match a pathname without evaluating its
* request-dependent `has` / `missing` conditions.
*
* Dev uses this only as a conservative preflight before middleware runs. The
* conditions may become true after middleware overrides request headers, so
* evaluating them against the original request would incorrectly skip the
* Pages request pipeline for file-looking paths.
*/
function matchesRewriteSource(pathname, rewrite, basePathState = _BASEPATH_DEFAULT) {
	return shouldEvaluateRule(rewrite.basePath, basePathState) && matchConfigPattern(pathname, rewrite.source) !== null;
}
/**
* Substitute params into a redirect/rewrite destination and sanitize the
* result. Used by every redirect/rewrite branch — the substitution can
* introduce protocol-relative URLs (e.g. `//evil.com` from a decoded `%2F`
* in a catch-all param), which sanitizeDestination collapses.
*/
function substituteAndSanitizeDestination(destination, params, kind) {
	return sanitizeDestination(substituteDestinationParams(destination, params, kind));
}
/**
* Prepare a redirect destination template as Next.js does before substituting
* params. processRoutes (load-custom-routes.ts) prefixes a local destination
* with the basePath (a bare `/` becomes the basePath, except on the
* default-locale variant), then parseDestination (prepare-destination.ts) parses it
* with the URL parser, its param tokens escaped so they survive. This trims
* whitespace, resolves dot segments and backslashes, percent-encodes the path
* and hash, punycodes the host, drops an empty query or hash, and throws (a
* 500) on an invalid absolute URL. Captures are substituted afterwards, so the
* parser never sees them. The query text is kept verbatim, as
* preserveRedirectDestinationQuery emits it.
*/
function parseRedirectDestinationTemplate(redirect, params, { basePath, hadBasePath }) {
	let template = redirect.destination;
	const isLocal = template.startsWith("/");
	if (isLocal && basePath && hadBasePath) template = template === "/" && !redirect.defaultLocaleVariant ? basePath : basePath + template;
	template = template.replace(LOCATION_STRIPPED_RE, "");
	let marker = "__ESC_COLON_";
	while (template.toLowerCase().includes(marker.toLowerCase())) marker = `_${marker}`;
	const paramValues = Object.values(params);
	let literalColon = "__ESC_LITERAL_COLON_";
	while (template.includes(literalColon) || paramValues.some((value) => value.includes(literalColon))) literalColon = `_${literalColon}`;
	const keys = Object.keys(params).sort((a, b) => b.length - a.length);
	const keyPattern = keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
	const escaped = keys.length === 0 ? template : template.replace(new RegExp(`\\\\.|:(${keyPattern})(?![A-Za-z0-9_])`, "gs"), (match, key) => key ? `${marker}${key}` : match);
	const consumeEscapes = (value) => value.replace(/\\(.)/gs, (_, char) => char === ":" ? literalColon : char);
	let url;
	try {
		url = isLocal ? new URL(`http://n${escaped}`) : new URL(escaped);
	} catch {
		return {
			template,
			literalColon,
			parsed: false
		};
	}
	const hash = url.hash;
	url.search = "";
	url.hash = "";
	const hashIndex = template.indexOf("#");
	const beforeHash = hashIndex === -1 ? template : template.slice(0, hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	const query = queryIndex === -1 ? "" : beforeHash.slice(queryIndex);
	let base = isLocal ? url.pathname : url.href;
	if (!isLocal && (url.username || url.password)) {
		const auth = url.username ? `${encodeURIComponent(url.password ? `${url.username}:${url.password}` : url.username).replace(/%3A/i, ":")}@` : "";
		url.username = "";
		url.password = "";
		base = url.href.replace("//", `//${auth}`);
	}
	if (!isLocal && !SPECIAL_SCHEME_RE.test(url.protocol)) base = base.slice(0, base.length - url.pathname.length) + consumeEscapes(url.pathname);
	const markerRe = new RegExp(`${marker}(${keyPattern})`, "gi");
	const unescape = (value) => keys.length === 0 ? value : value.replace(markerRe, (_, key) => `:${keys.includes(key) ? key : keys.find((k) => k.toLowerCase() === key.toLowerCase())}`);
	return {
		template: `${unescape(base)}${/^\?&*$/.test(query) ? "" : query}${unescape(consumeEscapes(hash))}`,
		literalColon,
		parsed: true
	};
}
const SPECIAL_SCHEME_RE = /^(?:https?|wss?|ftp|file):$/;
const REDIRECT_ORIGIN_RE = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]*/;
/**
* Next.js resolve-routes.ts runs normalizeRepeatedSlashes on the prepared
* destination's pathname, after params are substituted: backslashes become
* `/` and runs of slashes collapse, so a basePath-prefixed `//target`
* becomes `/docs/target`. `destination` starts at the pathname.
*/
function normalizeRedirectPathnameSlashes(destination) {
	return destination.replace(/^[^?#]*/, (pathname) => pathname.replace(/\\/g, "/").replace(/\/\/+/g, "/"));
}
function resolveRedirectMatch(redirect, params, basePathState) {
	const { template: destination, literalColon, parsed } = parseRedirectDestinationTemplate(redirect, params, basePathState);
	const origin = REDIRECT_ORIGIN_RE.exec(destination)?.[0] ?? "";
	return {
		destination: (!parsed ? substituteAndSanitizeDestination(destination, params, "redirect") : origin ? substituteDestinationParams(origin, params, "redirect") + normalizeRedirectPathnameSlashes(substituteDestinationParams(destination.slice(origin.length), params, "redirect")) : normalizeRedirectPathnameSlashes(substituteAndSanitizeDestination(destination, params, "redirect"))).replaceAll(literalColon, ":"),
		statusCode: redirect.statusCode || (redirect.permanent ? 308 : 307),
		destinationQuery: substituteRedirectDestinationQuery(destination, params)
	};
}
/**
* Match Next.js's rewrite-specific prepareDestination behavior: source params
* that are not consumed by the destination path/host are exposed to the target
* page through query. Optional params that did not match are not params at
* all in Next.js, so they are neither appended nor count as consumed.
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/router/utils/prepare-destination.ts
*/
function substituteAndSanitizeRewriteDestination(destination, params, unmatchedParams) {
	const rewritten = substituteAndSanitizeDestination(destination, params, "rewrite");
	const matchedParams = unmatchedParams.length === 0 ? params : Object.fromEntries(Object.entries(params).filter(([key]) => !unmatchedParams.includes(key)));
	if (!shouldAppendRewriteParamsToQuery(destination, matchedParams)) return rewritten;
	const existingQueryKeys = getDestinationQueryKeys(destination);
	const paramsToAppend = [];
	for (const [key, value] of Object.entries(matchedParams)) {
		if (key === "nextInternalLocale" || existingQueryKeys.has(key)) continue;
		paramsToAppend.push([key, value]);
	}
	if (paramsToAppend.length === 0) return rewritten;
	return appendQueryParams(rewritten, paramsToAppend);
}
function shouldAppendRewriteParamsToQuery(destination, params) {
	const keys = Object.keys(params).filter((key) => key !== "nextInternalLocale");
	if (keys.length === 0) return false;
	return !destinationPathOrHostUsesParam(destination, keys);
}
function destinationPathOrHostUsesParam(destination, keys) {
	const pathAndHost = getDestinationPathAndHost(destination);
	if (!pathAndHost) return false;
	for (const key of keys) {
		const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		if (new RegExp(`:${escapedKey}([+*])?(?![A-Za-z0-9_])`).test(pathAndHost)) return true;
	}
	return false;
}
function getDestinationPathAndHost(destination) {
	const hashIndex = destination.indexOf("#");
	const beforeHash = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
	const hash = hashIndex === -1 ? "" : destination.slice(hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	const beforeQuery = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
	const schemeMatch = /^[a-z][a-z0-9+.-]*:\/\//i.exec(beforeQuery);
	if (!schemeMatch) return `${beforeQuery}${hash}`;
	const withoutScheme = beforeQuery.slice(schemeMatch[0].length);
	const slashIndex = withoutScheme.indexOf("/");
	if (slashIndex === -1) return `${withoutScheme}${hash}`;
	return `${withoutScheme.slice(0, slashIndex)}${withoutScheme.slice(slashIndex)}${hash}`;
}
function getDestinationQueryKeys(destination) {
	const hashIndex = destination.indexOf("#");
	const beforeHash = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	if (queryIndex === -1) return /* @__PURE__ */ new Set();
	const query = beforeHash.slice(queryIndex + 1);
	return new Set(new URLSearchParams(query).keys());
}
function appendQueryParams(url, params) {
	const hashIndex = url.indexOf("#");
	const beforeHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
	const hash = hashIndex === -1 ? "" : url.slice(hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	const base = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
	const query = queryIndex === -1 ? "" : beforeHash.slice(queryIndex + 1);
	const merged = new URLSearchParams(query);
	for (const [key, value] of params) merged.append(key, value);
	const search = merged.toString();
	return `${base}${search ? `?${search}` : ""}${hash}`;
}
/**
* Sanitize a redirect/rewrite destination to collapse protocol-relative URLs.
*
* After parameter substitution, a destination like `/:path*` can become
* `//evil.com` if the catch-all captured a decoded `%2F` (`/evil.com`).
* Browsers interpret `//evil.com` as a protocol-relative URL, redirecting
* users off-site.
*
* This function collapses any leading double (or more) slashes to a single
* slash for non-external (relative) destinations, including tab/newline and
* leading C0 control characters that browsers ignore while parsing.
*/
function sanitizeDestination(dest) {
	if (dest.startsWith("http://") || dest.startsWith("https://")) return dest;
	dest = dest.replace(/^[\u0000-\u0020]*(?:[\\/][\t\n\r]*)+/, "/");
	return dest;
}
/**
* Check if a URL is external (absolute URL or protocol-relative).
* Detects any URL scheme (http:, https:, data:, javascript:, blob:, etc.)
* per RFC 3986, plus protocol-relative URLs (//).
*/
/**
* Merge the original request's query params into a config-redirect
* destination, preserving them on the resulting `Location`.
*
* Next.js carries the original request query across config redirects
* (`prepareDestination({ query: parsedUrl.query })` →
* `stringifyQuery(...)` in resolve-routes.ts). This matters for App Router
* RSC client navigations: the cache-busting `_rsc` query must survive the
* redirect so the browser's auto-followed request to the destination is
* still treated as an RSC fetch. Dropping it breaks RSC fetch semantics
* (issue #1529).
*
* Ported from Next.js's `{ ...requestQuery, ...destinationQuery }` merge and
* `stringifyQuery`: request keys keep their order (integer-like keys first, as
* in a JS object), a destination key overrides the request value in place,
* and destination-only keys follow. Request keys and values are re-encoded;
* destination query text is emitted verbatim, except that, like Next.js,
* destination strings equal to a request key or value are re-encoded too.
* Pass the match's
* `destinationQuery` so substituted params keep their value boundaries;
* without it the destination's own query is split. External destinations are returned untouched (a config redirect to another
* origin should not leak the original request's query).
*
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/server-route-utils.ts
*/
function preserveRedirectDestinationQuery(destination, requestSearch, destinationQuery) {
	if (requestSearch === "" || requestSearch === "?" || isExternalUrl(destination)) return destination;
	const requestParams = new URLSearchParams(requestSearch);
	if ([...requestParams.keys()].length === 0) return destination;
	const hashIndex = destination.indexOf("#");
	const hash = hashIndex === -1 ? "" : destination.slice(hashIndex);
	const beforeHash = hashIndex === -1 ? destination : destination.slice(0, hashIndex);
	const queryIndex = beforeHash.indexOf("?");
	const pathPart = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
	const requestStrings = /* @__PURE__ */ new Set();
	const requestParts = Object.create(null);
	for (const [key, value] of requestParams) {
		requestStrings.add(key);
		requestStrings.add(value);
		(requestParts[key] ??= []).push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
	}
	const encode = (text) => requestStrings.has(text) ? encodeURIComponent(text) : text;
	const destinationParts = Object.create(null);
	for (const [key, keyText, valueText] of destinationQuery ?? substituteRedirectDestinationQuery(destination, {})) (destinationParts[key] ??= []).push(valueText === null ? encode(keyText) : `${encode(keyText)}=${encode(valueText)}`);
	const mergedQuery = Object.values({
		...requestParts,
		...destinationParts
	}).flat().join("&");
	return mergedQuery === "" ? `${pathPart}${hash}` : `${pathPart}?${mergedQuery}${hash}`;
}
const LOCATION_STRIPPED_RE = /^[\u0000- ]+|[\u0000- ]+$|[\t\n\r]/g;
const LOCATION_UNSAFE_RE = /[\u0000-\u0008\u000A-\u001F\u007F]|[^\u0000-\u007F]/gu;
const SURROGATE_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;
/**
* Percent-encode what a config-redirect `Location` header cannot carry.
*
* The destination template was already parsed like a URL by matchRedirect, so
* its literal path, hash and host are encoded as Next.js sends them. Captures
* and the destination query are inserted verbatim, like Next.js, so they can
* still hold control or non-ASCII characters. Next.js writes those raw and its
* Node server answers 500 for a character above U+00FF (the Headers
* constructor throws the same way); vinext percent-encodes them instead.
*/
function encodeRedirectLocation(location) {
	return location.replace(SURROGATE_RE, (surrogate) => surrogate.length === 2 ? surrogate : "�").replace(LOCATION_UNSAFE_RE, encodeURIComponent);
}
function parseExternalRewriteUrl(externalUrl) {
	try {
		return new URL(externalUrl);
	} catch {
		return null;
	}
}
/**
* Proxy an incoming request to an external URL and return the upstream response.
*
* Used for external rewrites (e.g. `/ph/:path*` → `https://us.i.posthog.com/:path*`).
* Next.js handles these as server-side reverse proxies, forwarding the request
* method, headers, and body to the external destination.
*
* Works in all runtimes (Node.js, Cloudflare Workers) via the standard fetch() API.
*/
async function proxyExternalRequest(request, externalUrl) {
	const originalUrl = new URL(request.url);
	const targetUrl = parseExternalRewriteUrl(externalUrl);
	if (!targetUrl) {
		console.error("[vinext] Invalid external rewrite destination:", externalUrl);
		return new Response("Internal Server Error", { status: 500 });
	}
	const destinationKeys = new Set(targetUrl.searchParams.keys());
	for (const [key, value] of originalUrl.searchParams) if (!destinationKeys.has(key)) targetUrl.searchParams.append(key, value);
	const headers = new Headers(request.headers);
	const requestHost = headers.get("host") ?? "";
	headers.set("host", targetUrl.host);
	stripHopByHopRequestHeaders(headers);
	headers.set("x-forwarded-host", requestHost);
	const keysToDelete = [];
	for (const key of headers.keys()) if (key.startsWith("x-middleware-") && !key.startsWith("x-middleware-request-")) keysToDelete.push(key);
	for (const key of keysToDelete) headers.delete(key);
	headers.delete(VINEXT_PRERENDER_SECRET_HEADER);
	headers.delete(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER);
	headers.delete(PRERENDER_REVALIDATE_HEADER);
	headers.delete(PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER);
	headers.delete(VINEXT_REVALIDATE_HOST_HEADER);
	headers.delete(VINEXT_MW_CTX_HEADER);
	const method = request.method;
	const hasBody = method !== "GET" && method !== "HEAD";
	const init = {
		method,
		headers,
		redirect: "manual"
	};
	if (hasBody && request.body) {
		init.body = request.body;
		init.duplex = "half";
	}
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 3e4);
	let upstreamResponse;
	try {
		upstreamResponse = await fetch(targetUrl.href, {
			...init,
			signal: AbortSignal.any([request.signal, controller.signal])
		});
	} catch (e) {
		if (request.signal.aborted && !controller.signal.aborted) return new Response(null, { status: 499 });
		if (e instanceof Error && e.name === "AbortError") {
			console.error("[vinext] External rewrite proxy timeout:", targetUrl.href);
			return new Response("Gateway Timeout", { status: 504 });
		}
		console.error("[vinext] External rewrite proxy error:", e);
		return new Response("Bad Gateway", { status: 502 });
	} finally {
		clearTimeout(timeout);
	}
	const isNodeRuntime = typeof process !== "undefined" && !!process.versions?.node;
	const responseHeaders = new Headers();
	upstreamResponse.headers.forEach((value, key) => {
		const lower = key.toLowerCase();
		if (HOP_BY_HOP_HEADERS.has(lower)) return;
		if (isNodeRuntime && (lower === "content-encoding" || lower === "content-length")) return;
		responseHeaders.append(key, value);
	});
	return new Response(upstreamResponse.body, {
		status: upstreamResponse.status,
		statusText: upstreamResponse.statusText,
		headers: responseHeaders
	});
}
/**
* Apply custom header rules from next.config.js.
* Returns an array of { key, value } pairs to set on the response.
*
* `ctx` provides the request context (cookies, headers, query, host) used
* to evaluate has/missing conditions. Next.js always has request context
* when evaluating headers, so this parameter is required.
*/
function matchHeaders(pathname, headers, ctx, basePathState = _BASEPATH_DEFAULT, onRuleSourceMatch) {
	const result = [];
	for (const rule of headers) {
		if (!shouldEvaluateRule(rule.basePath, basePathState)) continue;
		const compiledSource = compileConfigSource(rule.source);
		const sourceMatch = compiledSource?.re.exec(pathname);
		if (compiledSource && sourceMatch) {
			onRuleSourceMatch?.(rule);
			if (rule.has || rule.missing) {
				if (!checkHasConditions(rule.has, rule.missing, ctx)) continue;
			}
			if (!rule.headers.some((header) => header.key.includes(":") || header.value.includes(":"))) {
				result.push(...rule.headers);
				continue;
			}
			const params = collectHeaderSourceParams(sourceMatch, compiledSource.keys);
			if (rule.has) collectHeaderHasParams(rule.has, ctx, params);
			result.push(...substituteHeaderParams(rule.headers, params));
		}
	}
	return result;
}
/**
* Collect source params like Next.js's `getPathMatch` with
* `removeUnnamedParams`: path-to-regexp's `regexpToFunction` keeps captures
* raw, splits `*`/`+` captures on the key's prefix and suffix, and omits
* groups that did not participate.
*/
function collectHeaderSourceParams(match, keys) {
	const params = _emptyParams();
	for (let index = 1; index < match.length; index++) {
		const capture = match[index];
		const key = keys[index - 1];
		if (capture === void 0 || !key || typeof key.name === "number") continue;
		params[key.name] = key.modifier === "*" || key.modifier === "+" ? capture.split(key.prefix + key.suffix) : capture;
	}
	return params;
}
/**
* Add `has` captures like Next.js's `matchHas`, after checkHasConditions has
* accepted the rule: a condition without a value exposes the matched value
* under its key (letters only), a value regex exposes its named groups, and a
* host regex without named groups exposes the matched host as `host`.
*
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/shared/lib/router/utils/prepare-destination.ts
*/
function collectHeaderHasParams(has, ctx, params) {
	for (const condition of has) {
		let value;
		switch (condition.type) {
			case "header":
				value = ctx.headers.get(condition.key) ?? void 0;
				break;
			case "cookie":
				value = Object.hasOwn(ctx.cookies, condition.key) ? ctx.cookies[condition.key] : void 0;
				break;
			case "query": {
				const values = ctx.query.getAll(condition.key);
				value = values.length > 1 ? values : values[0];
				break;
			}
			case "host": value = ctx.host;
		}
		if (!value) continue;
		if (!condition.value) {
			if (condition.type !== "host") params[condition.key.replace(/[^A-Za-z]/g, "")] = value;
			continue;
		}
		const match = _cachedConditionRegex(condition.value)?.exec(Array.isArray(value) ? value[value.length - 1] : value);
		if (!match) continue;
		if (match.groups) Object.assign(params, match.groups);
		else if (condition.type === "host" && match[0]) params.host = match[0];
	}
}
const _warnedHeaderParamTemplates = /* @__PURE__ */ new WeakSet();
/**
* Substitute params into header keys and values like Next.js's
* `compileNonPath`, with params inserted verbatim. Source captures are the raw
* percent-encoded path text, as in Next.js, but `has` captures from decoded
* cookies or query values can carry characters a header cannot.
*
* Next.js fails the whole request when compiling throws (a repeated param
* used without `*`/`+`, or a has group that did not participate) or when the
* result is not a valid header. Requests can trigger both, so vinext instead
* omits only the affected header and logs once per header template.
*/
function substituteHeaderParams(headers, params) {
	if (Object.keys(params).length === 0) return headers;
	const result = [];
	for (const header of headers) {
		let key;
		let value;
		try {
			key = compileHeaderParamTemplate(header.key, params);
			value = compileHeaderParamTemplate(header.value, params);
		} catch (error) {
			warnHeaderParamTemplate(header, error instanceof Error ? error.message : String(error));
			continue;
		}
		if (key === header.key && value === header.value) result.push(header);
		else if (isValidHeaderPair(key, value)) result.push({
			key,
			value
		});
		else warnHeaderParamTemplate(header, "the substituted header is not a valid HTTP header");
	}
	return result;
}
function warnHeaderParamTemplate(header, reason) {
	if (_warnedHeaderParamTemplates.has(header)) return;
	_warnedHeaderParamTemplates.add(header);
	console.warn(`[vinext] Omitting headers() header "${header.key}: ${header.value}" from a response: ${reason}.`);
}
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
export { applyLocaleToRoutes, applyMiddlewareRequestHeaders, checkHasConditions, configSourceError, encodeRedirectLocation, isExternalUrl, matchConfigPattern, matchHeaders, matchRedirect, matchRewrite, matchesRewriteSource, normalizeHost, parseCookies, preserveRedirectDestinationQuery, proxyExternalRequest, requestContextFromRequest, sanitizeDestination };
