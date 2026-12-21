import "./headers.js";
import { matchHeaders } from "../config/config-matchers.js";
import { markRouteCacheabilityConfigCdnCachePolicy, markRouteCacheabilityDynamic, markRouteCacheabilityFinalResponseUncacheable } from "../shims/cacheability-classification.js";
import { isCdnResponsePolicyHeader, isNonCacheableCdnResponsePolicy } from "./cache-control.js";
import { mergeVaryHeader } from "./middleware-response-headers.js";
//#region src/server/config-headers.ts
const ADDITIVE_CONFIG_HEADER_NAMES = /* @__PURE__ */ new Set(["set-cookie", "vary"]);
const ROUTE_HANDLER_APPENDED_HEADER_NAMES = /* @__PURE__ */ new Set(["www-authenticate", "proxy-authenticate"]);
/**
* Next.js sets x-nextjs-cache over config only on the responses its cache
* manages, which vinext marks with x-vinext-cache too. A Route Handler's own
* x-nextjs-cache meets config like any other header.
*/
function isFrameworkCacheStateHeader(headers, lowerName) {
	return lowerName === "X-Vinext-Cache".toLowerCase() || lowerName === "x-nextjs-cache" && headers.has("X-Vinext-Cache");
}
/**
* Resolve positive config cache policy that must accompany an inner artifact.
* The request stage evaluates every condition. Shared stage transports must key
* the complete serialized props, so the matched policy partitions the artifact
* without exposing request-only header, cookie, or host values to the renderer.
*/
function resolveResponseStageCachePolicy({ basePathState, configHeaders, pathname, requestContext }) {
	const policy = retainLastSingularConfigValues(matchHeaders(pathname, configHeaders, requestContext, basePathState)).filter((header) => {
		const name = header.key.toLowerCase();
		return name === "vary" || isCdnResponsePolicyHeader(name) && !isNonCacheableCdnResponsePolicy(name, header.value);
	}).map((header) => [header.key, header.value]);
	return policy.length > 0 ? policy : null;
}
function markConditionalConfigHeaderCacheability(rule) {
	if ([...rule.has ?? [], ...rule.missing ?? []].some((condition) => condition.type === "header" || condition.type === "cookie" || condition.type === "host")) markRouteCacheabilityDynamic("next.config headers depend on request headers, cookies, or hostnames");
}
function markExplicitConfigResponseVeto(matched) {
	for (const header of matched) {
		const name = header.key.toLowerCase();
		if (name === "set-cookie") {
			markRouteCacheabilityFinalResponseUncacheable("next.config headers set a cookie");
			continue;
		}
		if (isCdnResponsePolicyHeader(name)) markRouteCacheabilityConfigCdnCachePolicy(name, header.value);
		if (name !== "cache-control" && isCdnResponsePolicyHeader(name) && isNonCacheableCdnResponsePolicy(name, header.value)) markRouteCacheabilityFinalResponseUncacheable(`next.config headers set a non-cacheable ${header.key} policy`);
	}
}
function retainLastSingularConfigValues(matched) {
	const lastIndexByName = /* @__PURE__ */ new Map();
	for (const [index, header] of matched.entries()) {
		const lowerName = header.key.toLowerCase();
		if (!ADDITIVE_CONFIG_HEADER_NAMES.has(lowerName)) lastIndexByName.set(lowerName, index);
	}
	return matched.filter((header, index) => {
		const lowerName = header.key.toLowerCase();
		return ADDITIVE_CONFIG_HEADER_NAMES.has(lowerName) || lastIndexByName.get(lowerName) === index;
	});
}
function findHeaderRecordKey(headers, lowerName) {
	for (const key of Object.keys(headers)) if (key.toLowerCase() === lowerName) return key;
}
function appendHeaderRecord(headers, lowerName, value) {
	const key = findHeaderRecordKey(headers, lowerName) ?? lowerName;
	const existing = headers[key];
	if (existing === void 0) {
		headers[key] = value;
		return;
	}
	if (Array.isArray(existing)) {
		existing.push(value);
		return;
	}
	headers[key] = [existing, value];
}
function appendVaryHeaderRecord(headers, value) {
	const key = findHeaderRecordKey(headers, "vary") ?? "vary";
	const existing = headers[key];
	if (existing === void 0) {
		headers[key] = value;
		return;
	}
	if (Array.isArray(existing)) {
		existing.push(value);
		return;
	}
	headers[key] = existing + ", " + value;
}
/** Apply matched next.config.js headers to a Web Headers object. */
function applyConfigHeadersToResponse(responseHeaders, options) {
	const matched = retainLastSingularConfigValues(matchHeaders(options.pathname, options.configHeaders, options.requestContext, options.basePathState, options.recordCacheability === false ? void 0 : markConditionalConfigHeaderCacheability));
	if (options.recordCacheability !== false) markExplicitConfigResponseVeto(matched);
	const configCookies = [];
	const configVary = [];
	for (const header of matched) {
		const lowerName = header.key.toLowerCase();
		if (lowerName === "x-vinext-special-error-status" || lowerName === "x-vinext-route-miss") continue;
		if (lowerName === "set-cookie") configCookies.push(header.value);
		else if (lowerName === "link") {
			if (options.middlewareHeaders?.get(lowerName)) continue;
			const postConfigLink = options.appendToPostConfigLink ? responseHeaders.get(lowerName) : null;
			responseHeaders.set(header.key, postConfigLink ? `${header.value}, ${postConfigLink}` : header.value);
		} else if (!ADDITIVE_CONFIG_HEADER_NAMES.has(lowerName) && options.middlewareHeaders?.has(lowerName)) continue;
		else if (lowerName === "vary") configVary.push(header.value);
		else if (ADDITIVE_CONFIG_HEADER_NAMES.has(lowerName)) responseHeaders.append(header.key, header.value);
		else if ((typeof options.overwriteExisting === "function" ? options.overwriteExisting(lowerName) : options.overwriteExisting?.has(lowerName)) || !responseHeaders.has(lowerName)) responseHeaders.set(header.key, header.value);
		else if (options.routeHandlerRuntime && !isFrameworkCacheStateHeader(responseHeaders, lowerName) && !isCdnResponsePolicyHeader(lowerName)) {
			const handlerValue = responseHeaders.get(lowerName);
			responseHeaders.set(header.key, handlerValue !== header.value && (options.routeHandlerRuntime === "edge" || ROUTE_HANDLER_APPENDED_HEADER_NAMES.has(lowerName)) ? `${header.value}, ${handlerValue}` : header.value);
		}
	}
	if (configVary.length > 0) {
		const routeHandlerVary = options.routeHandlerRuntime ? responseHeaders.get("vary") : null;
		if (routeHandlerVary) responseHeaders.delete("vary");
		for (const value of [...configVary, ...routeHandlerVary ? [routeHandlerVary] : []]) mergeVaryHeader(responseHeaders, value);
	}
	if (configCookies.length > 0 && !options.middlewareHeaders?.get("set-cookie")) {
		const responseCookies = responseHeaders.getSetCookie();
		responseHeaders.delete("set-cookie");
		for (const cookie of [...configCookies, ...responseCookies]) responseHeaders.append("set-cookie", cookie);
	}
}
/** Apply matched next.config.js headers to an early response header record. */
function applyConfigHeadersToHeaderRecord(headers, options) {
	const matched = retainLastSingularConfigValues(matchHeaders(options.pathname, options.configHeaders, options.requestContext, options.basePathState, options.recordCacheability === false ? void 0 : markConditionalConfigHeaderCacheability));
	if (options.recordCacheability !== false) markExplicitConfigResponseVeto(matched);
	const middlewareSetsCookie = Boolean(options.middlewareHeaders?.get("set-cookie")) || findHeaderRecordKey(headers, "set-cookie") !== void 0;
	for (const header of matched) {
		const lowerName = header.key.toLowerCase();
		if (lowerName === "set-cookie") {
			if (!middlewareSetsCookie) appendHeaderRecord(headers, lowerName, header.value);
		} else if (lowerName === "vary") appendVaryHeaderRecord(headers, header.value);
		else if (findHeaderRecordKey(headers, lowerName) === void 0) headers[lowerName] = header.value;
	}
}
//#endregion
export { applyConfigHeadersToHeaderRecord, applyConfigHeadersToResponse, resolveResponseStageCachePolicy };
