import { notFoundStaticAssetResponse } from "./http-error-responses.js";
import { readStaticFileSignal, readStaticFileSignalRequestHeaders } from "./static-file-signal.js";
//#region src/server/worker-utils.ts
/**
* Shared utilities for Cloudflare Worker entries.
*
* Used by hand-written example worker entries and by the generated Pages
* Router worker entry through "vinext/server/worker-utils".
*/
/**
* Merge middleware/config headers into a response.
* Response headers take precedence over middleware headers for all headers
* except Set-Cookie, which is additive (both middleware and response cookies
* are preserved). Uses getSetCookie() to preserve multiple Set-Cookie values.
* Keep this in sync with prod-server.ts.
*/
const NO_BODY_RESPONSE_STATUSES = /* @__PURE__ */ new Set([
	204,
	205,
	304
]);
function isVinextStreamedHtmlResponse(response) {
	return response.__vinextStreamedHtmlResponse === true;
}
function isContentLengthHeader(name) {
	return name.toLowerCase() === "content-length";
}
function cancelResponseBody(response) {
	const body = response.body;
	if (!body || body.locked) return;
	body.cancel().catch(() => {});
}
function finalizeMissingStaticAssetResponse(response, missingBuildAsset) {
	if (!missingBuildAsset || response.status !== 404) return response;
	cancelResponseBody(response);
	return notFoundStaticAssetResponse(response.headers);
}
function buildHeaderRecord(response, omitNames = []) {
	const omitted = new Set(omitNames.map((name) => name.toLowerCase()));
	const headers = {};
	response.headers.forEach((value, key) => {
		if (omitted.has(key.toLowerCase()) || key === "set-cookie") return;
		headers[key] = value;
	});
	const cookies = response.headers.getSetCookie?.() ?? [];
	if (cookies.length > 0) headers["set-cookie"] = cookies;
	return headers;
}
function mergeHeaders(response, extraHeaders, statusOverride) {
	const status = response.status === 304 ? 304 : statusOverride ?? response.status;
	const merged = new Headers();
	for (const [k, v] of Object.entries(extraHeaders)) {
		if (isContentLengthHeader(k)) continue;
		if (Array.isArray(v)) for (const item of v) merged.append(k, item);
		else merged.set(k, v);
	}
	response.headers.forEach((v, k) => {
		if (k === "set-cookie") return;
		merged.set(k, v);
	});
	const responseCookies = response.headers.getSetCookie?.() ?? [];
	for (const cookie of responseCookies) merged.append("set-cookie", cookie);
	const shouldDropBody = NO_BODY_RESPONSE_STATUSES.has(status);
	const shouldStripStreamLength = isVinextStreamedHtmlResponse(response) && merged.has("content-length");
	if (!Object.keys(extraHeaders).some((key) => !isContentLengthHeader(key)) && statusOverride === void 0 && !shouldDropBody && !shouldStripStreamLength) return response;
	if (shouldDropBody) {
		cancelResponseBody(response);
		merged.delete("content-encoding");
		merged.delete("content-length");
		merged.delete("content-type");
		merged.delete("transfer-encoding");
		return new Response(null, {
			status,
			statusText: status === response.status ? response.statusText : void 0,
			headers: merged
		});
	}
	if (shouldStripStreamLength) merged.delete("content-length");
	return new Response(response.body, {
		status,
		statusText: status === response.status ? response.statusText : void 0,
		headers: merged
	});
}
/**
* Merge middleware/config headers into a file served from the asset layer.
* Its Cache-Control is only the layer's default (Workers Static Assets sends
* `public, max-age=0, must-revalidate` with every file), so one set by
* middleware or `headers()` wins, as Next.js's static file server sets its
* own only when the response has none.
*/
function mergeStaticFileHeaders(response, extraHeaders, statusOverride) {
	const merged = mergeHeaders(response, extraHeaders, statusOverride);
	for (const [name, value] of Object.entries(extraHeaders)) {
		if (name.toLowerCase() !== "cache-control") continue;
		const cacheControl = (Array.isArray(value) ? value.join(", ") : value).trim();
		if (!cacheControl) continue;
		merged.headers.set(name, cacheControl);
	}
	return merged;
}
async function resolveStaticAssetSignal(signalResponse, options) {
	const signal = readStaticFileSignal(signalResponse);
	if (!signal) return null;
	let assetPath = "/";
	try {
		assetPath = decodeURIComponent(signal);
	} catch {
		assetPath = signal;
	}
	const extraHeaders = buildHeaderRecord(signalResponse, [
		"content-encoding",
		"content-length",
		"content-type",
		"transfer-encoding"
	]);
	const requestHeaders = readStaticFileSignalRequestHeaders(signalResponse);
	cancelResponseBody(signalResponse);
	const assetResponse = await options.fetchAsset(assetPath, requestHeaders);
	return mergeStaticFileHeaders(assetResponse, extraHeaders, assetResponse.ok && assetResponse.status !== 206 && signalResponse.status !== 200 ? signalResponse.status : void 0);
}
/**
* Retarget a Worker asset request without dropping its conditional/range
* fields. `headers` replaces the source request's headers with middleware's
* overrides, so a removed `Range` or replaced validator reaches the asset fetch.
*/
function createStaticAssetRequest(assetPath, sourceRequest, headers = null) {
	const assetUrl = new URL(assetPath.replace(/[?#]/g, (character) => encodeURIComponent(character)), sourceRequest.url);
	if (sourceRequest.method === "GET" || sourceRequest.method === "HEAD") return headers ? new Request(new Request(assetUrl, sourceRequest), { headers }) : new Request(assetUrl, sourceRequest);
	return new Request(assetUrl, {
		method: sourceRequest.method,
		headers: headers ?? sourceRequest.headers
	});
}
//#endregion
export { createStaticAssetRequest, finalizeMissingStaticAssetResponse, mergeHeaders, mergeStaticFileHeaders, resolveStaticAssetSignal };
