import "./headers.js";
//#region src/server/middleware-response-headers.ts
const ADDITIVE_RESPONSE_HEADER_NAMES = /* @__PURE__ */ new Set(["set-cookie", "vary"]);
function mergeVaryHeader(target, value) {
	const existing = target.get("Vary");
	const tokens = (existing ? `${existing}, ${value}` : value).split(",").map((token) => token.trim()).filter((token) => token.length > 0);
	if (tokens.some((token) => token === "*")) {
		target.set("Vary", "*");
		return;
	}
	const seen = /* @__PURE__ */ new Set();
	const merged = [];
	for (const token of tokens) {
		const normalized = token.toLowerCase();
		if (seen.has(normalized)) continue;
		seen.add(normalized);
		merged.push(token);
	}
	target.set("Vary", merged.join(", "));
}
/**
* Merge middleware response headers into a target Headers object.
*
* Set-Cookie and Vary are accumulated (append) since multiple sources can
* contribute values. All other headers use set() so middleware owns singular
* response headers like Cache-Control.
*/
function mergeMiddlewareResponseHeaders(target, middlewareHeaders) {
	if (!middlewareHeaders) return;
	for (const [key, value] of middlewareHeaders) {
		const lowerName = key.toLowerCase();
		if (lowerName === "x-vinext-special-error-status" || lowerName === "x-vinext-route-miss") continue;
		if (lowerName === "link" && !value) continue;
		if (lowerName === "vary") {
			mergeVaryHeader(target, value);
			continue;
		}
		if (ADDITIVE_RESPONSE_HEADER_NAMES.has(lowerName)) {
			target.append(key, value);
			continue;
		}
		target.set(key, value);
	}
}
const RESPONSE_APPENDED_HEADER_NAMES = [
	"set-cookie",
	"www-authenticate",
	"proxy-authenticate"
];
const RESPONSE_APPENDED_COOKIE_HEADER_NAMES = ["set-cookie"];
/**
* Merge middleware response headers onto an already-built response's headers.
*
* Next.js writes middleware response headers before the handler runs and then
* appends the handler response's Set-Cookie, WWW-Authenticate and
* Proxy-Authenticate values, so middleware values come first and the
* response's own are kept. A handler's cookie for the same name (a logout
* deletion or session rotation) is then the one the browser applies last.
*/
function mergeMiddlewareResponseHeadersOntoResponse(target, middlewareHeaders, options = {}) {
	if (!middlewareHeaders) return;
	const responseValues = [];
	const appendedNames = options.appendResponseChallenges === false ? RESPONSE_APPENDED_COOKIE_HEADER_NAMES : RESPONSE_APPENDED_HEADER_NAMES;
	for (const name of appendedNames) {
		if (!middlewareHeaders.has(name)) continue;
		const value = target.get(name);
		responseValues.push([name, name === "set-cookie" ? target.getSetCookie() : value === null ? [] : [value]]);
		target.delete(name);
	}
	mergeMiddlewareResponseHeaders(target, middlewareHeaders);
	for (const [name, values] of responseValues) {
		if (!middlewareHeaders.get(name)) target.delete(name);
		for (const value of values) target.append(name, value);
	}
}
/**
* Build the response for an external rewrite from the headers routing staged
* before proxying.
*
* Next.js writes the staged config and middleware headers to its outgoing
* response and then proxies, and the proxy sets each upstream header over
* them. Its Set-Cookie patch keeps middleware's cookies ahead of the
* upstream's, so an upstream cookie replaces a staged config cookie while
* middleware's are kept. Without an upstream Set-Cookie the staged cookies
* stay as they are.
*/
function withExternalRewriteResponseHeaders(upstream, staged, middlewareCookies) {
	staged.delete("content-length");
	for (const name of new Set(upstream.headers.keys())) if (name !== "set-cookie") staged.set(name, upstream.headers.get(name) ?? "");
	const upstreamCookies = upstream.headers.getSetCookie();
	if (upstreamCookies.length > 0) {
		staged.delete("set-cookie");
		for (const cookie of /* @__PURE__ */ new Set([...middlewareCookies, ...upstreamCookies])) staged.append("set-cookie", cookie);
	}
	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: staged
	});
}
//#endregion
export { mergeMiddlewareResponseHeaders, mergeMiddlewareResponseHeadersOntoResponse, mergeVaryHeader, withExternalRewriteResponseHeaders };
