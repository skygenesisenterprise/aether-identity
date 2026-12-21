import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import "../shims/unified-request-context.js";
//#region src/server/app-response-header-provenance.ts
const frameworkLinkHeaders = /* @__PURE__ */ new WeakMap();
const edgeRouteHandlerLinkHeaders = /* @__PURE__ */ new WeakSet();
const APP_RESPONSE_STAGE_LINK_PROVENANCE_HEADER = "x-vinext-app-stage-post-config-link";
/** Mark response headers whose Link value was emitted by the App page renderer. */
function markFrameworkLinkHeaders(headers, linkHeader) {
	const value = Array.isArray(linkHeader) ? linkHeader.join(", ") : linkHeader;
	if (value) frameworkLinkHeaders.set(headers, value);
}
/** Whether the response carries renderer-owned Link values that config may prepend to. */
function hasFrameworkLinkHeaders(headers) {
	return frameworkLinkHeaders.has(headers);
}
/** The renderer-owned part of the response's Link header, without middleware's. */
function getFrameworkLinkHeader(headers) {
	return frameworkLinkHeaders.get(headers) ?? null;
}
/** Mark Link values returned by an Edge route handler after config and middleware. */
function markEdgeRouteHandlerLinkHeaders(headers, linkHeader) {
	if (linkHeader) edgeRouteHandlerLinkHeaders.add(headers);
}
/** Whether config must precede a later framework or Edge-handler Link value. */
function hasPostConfigLinkHeaders(headers) {
	return frameworkLinkHeaders.has(headers) || edgeRouteHandlerLinkHeaders.has(headers);
}
/** Preserve Link provenance when a response wrapper reconstructs a Response. */
function copyLinkHeaderProvenance(source, target) {
	const frameworkLink = frameworkLinkHeaders.get(source);
	if (frameworkLink !== void 0) frameworkLinkHeaders.set(target, frameworkLink);
	if (edgeRouteHandlerLinkHeaders.has(source)) edgeRouteHandlerLinkHeaders.add(target);
}
/** Serialize otherwise process-local Link provenance across a response-stage transport. */
function serializeResponseStageLinkProvenance(response) {
	if (!hasPostConfigLinkHeaders(response.headers)) return response;
	const headers = new Headers(response.headers);
	headers.set(APP_RESPONSE_STAGE_LINK_PROVENANCE_HEADER, "1");
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
}
/** Consume transported Link provenance before applying outer config and middleware. */
function consumeResponseStageLinkProvenance(response) {
	if (response.headers.get(APP_RESPONSE_STAGE_LINK_PROVENANCE_HEADER) !== "1") return {
		appendToPostConfigLink: false,
		response
	};
	const headers = new Headers(response.headers);
	headers.delete(APP_RESPONSE_STAGE_LINK_PROVENANCE_HEADER);
	const transported = preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
	markFrameworkLinkHeaders(transported.headers, transported.headers.get("link"));
	return {
		appendToPostConfigLink: true,
		response: transported
	};
}
//#endregion
export { consumeResponseStageLinkProvenance, copyLinkHeaderProvenance, getFrameworkLinkHeader, hasFrameworkLinkHeaders, hasPostConfigLinkHeaders, markEdgeRouteHandlerLinkHeaders, markFrameworkLinkHeaders, serializeResponseStageLinkProvenance };
