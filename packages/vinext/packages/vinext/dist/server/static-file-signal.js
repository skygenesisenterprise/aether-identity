//#region src/server/static-file-signal.ts
const STATIC_FILE_SIGNAL = Symbol.for("vinext.static-file-signal");
const STATIC_FILE_REQUEST_HEADERS = Symbol.for("vinext.static-file-request-headers");
const STATIC_FILE_SIGNAL_TRANSPORT_HEADER = "x-vinext-stage-static-file";
const STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER = "x-vinext-stage-static-file-request-headers";
const STATIC_FILE_REPRESENTATION_HEADERS = [
	"content-encoding",
	"content-length",
	"content-type",
	"transfer-encoding"
];
/**
* Mark a response created by vinext's public-file router.
*
* The symbol carries the encoded pathname across the built RSC module boundary
* before the host runtime can fetch the asset. Application response headers
* remain ordinary metadata and cannot alter framework control flow.
*/
function markStaticFileSignal(response, pathname, requestHeaders) {
	return markEncodedStaticFileSignal(response, encodeURIComponent(pathname), requestHeaders);
}
function markEncodedStaticFileSignal(response, encodedPathname, requestHeaders) {
	Object.defineProperty(response, STATIC_FILE_SIGNAL, { value: encodedPathname });
	if (requestHeaders) Object.defineProperty(response, STATIC_FILE_REQUEST_HEADERS, { value: requestHeaders });
	return response;
}
function withoutTransportHeader(response) {
	if (!response.headers.has(STATIC_FILE_SIGNAL_TRANSPORT_HEADER) && !response.headers.has(STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER)) return response;
	const headers = new Headers(response.headers);
	headers.delete(STATIC_FILE_SIGNAL_TRANSPORT_HEADER);
	headers.delete(STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER);
	if (response.status < 200 || response.status > 599) return response;
	const body = response.status === 204 || response.status === 205 || response.status === 304 ? null : response.body;
	return new Response(body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* Create the only response shape that host runtimes may resolve as an asset.
* `requestHeaders` are the request headers after middleware's overrides, which
* the asset fetch uses in place of the original request's headers.
*/
function createStaticFileSignal(pathname, context, requestHeaders = null) {
	const headers = new Headers();
	if (context.headers) for (const [key, value] of context.headers) headers.append(key, value);
	return markStaticFileSignal(new Response(null, {
		status: context.status ?? 200,
		headers
	}), pathname, requestHeaders);
}
/** Whether this response was created by vinext's public-file router. */
function isStaticFileSignal(response) {
	return typeof Reflect.get(response, STATIC_FILE_SIGNAL) === "string";
}
/** Return the encoded asset pathname only for a framework-created signal. */
function readStaticFileSignal(response) {
	const signal = Reflect.get(response, STATIC_FILE_SIGNAL);
	return typeof signal === "string" ? signal : null;
}
/** Return the post-middleware request headers a framework-created signal carries. */
function readStaticFileSignalRequestHeaders(response) {
	const headers = Reflect.get(response, STATIC_FILE_REQUEST_HEADERS);
	return headers instanceof Headers ? headers : null;
}
function isHeaderEntries(value) {
	return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string");
}
/**
* Encode a framework-authenticated signal for a standards-only stage transport.
* Post-middleware request headers travel in the body, which has no platform
* size limit, rather than in a response header. Their marker header carries
* the real status, since the body needs a status that allows one.
*/
function serializeStaticFileSignalForTransport(response, token) {
	const signal = readStaticFileSignal(response);
	if (signal === null) return response;
	const headers = new Headers(response.headers);
	for (const name of STATIC_FILE_REPRESENTATION_HEADERS) headers.delete(name);
	headers.delete(STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER);
	headers.set(STATIC_FILE_SIGNAL_TRANSPORT_HEADER, `${token}:${signal}`);
	const requestHeaders = readStaticFileSignalRequestHeaders(response);
	if (!requestHeaders) return new Response(null, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
	headers.set(STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER, `${token}:${response.status}`);
	return new Response(JSON.stringify([...requestHeaders]), { headers });
}
/** Restore and consume a signal returned by the trusted response-stage wrapper. */
async function restoreStaticFileSignalFromTransport(response, token) {
	const transported = response.headers.get(STATIC_FILE_SIGNAL_TRANSPORT_HEADER);
	const requestHeadersMarker = response.headers.get(STATIC_FILE_REQUEST_HEADERS_TRANSPORT_HEADER);
	const cleaned = withoutTransportHeader(response);
	const prefix = `${token}:`;
	if (transported === null || !transported.startsWith(prefix)) return cleaned;
	const encodedPathname = transported.slice(prefix.length);
	try {
		if (!decodeURIComponent(encodedPathname).startsWith("/")) return cleaned;
	} catch {
		return cleaned;
	}
	if (requestHeadersMarker === null) return markEncodedStaticFileSignal(cleaned, encodedPathname, null);
	const status = Number(requestHeadersMarker.startsWith(prefix) ? requestHeadersMarker.slice(prefix.length) : NaN);
	if (!Number.isInteger(status) || status < 200 || status > 599) return cleaned;
	const entries = JSON.parse(await cleaned.text());
	if (!isHeaderEntries(entries)) throw new Error("Invalid static-file request headers from the response stage");
	return markEncodedStaticFileSignal(new Response(null, {
		headers: cleaned.headers,
		status
	}), encodedPathname, new Headers(entries));
}
//#endregion
export { createStaticFileSignal, isStaticFileSignal, readStaticFileSignal, readStaticFileSignalRequestHeaders, restoreStaticFileSignalFromTransport, serializeStaticFileSignalForTransport };
