import { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import { VINEXT_REVALIDATED_CACHE_TAG_HEADER } from "./headers.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { resolveRequestHost, resolveRequestProtocol } from "./proxy-trust.js";
import { normalizeDomainHostname } from "../utils/domain-locale.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { getRevalidateSecret, isOnDemandRevalidateRequest } from "./revalidation-request.js";
import "./isr-cache.js";
//#region src/server/pages-revalidate.ts
async function performOnDemandRevalidate(source, urlPath, opts = {}, trustedOrigin, allowedRevalidateHeaderKeys = [], dev = false) {
	if (typeof urlPath !== "string" || !urlPath.startsWith("/")) throw new Error(`Invalid urlPath provided to revalidate(), must be a path e.g. /blog/post-1, received ${urlPath}`);
	if (isSourceRevalidationRequest(source)) throw new Error(`Cannot revalidate ${urlPath} from an internal revalidation request`);
	const executionContext = getRequestExecutionContext();
	const dispatchRevalidate = executionContext?.dispatchPagesRevalidate;
	if (!dispatchRevalidate && !trustedOrigin) throw new Error(`Cannot revalidate ${urlPath}: no in-process dispatcher or server-owned origin is available`);
	const target = createRevalidateTarget(source, urlPath, trustedOrigin);
	const headers = { [PRERENDER_REVALIDATE_HEADER]: getRevalidateSecret() };
	if (trustedOrigin && !dispatchRevalidate) {
		const logicalHostname = normalizeDomainHostname(resolveRequestHost(source, "localhost"));
		if (logicalHostname) headers[VINEXT_REVALIDATE_HOST_HEADER] = logicalHostname;
	}
	if (opts.unstable_onlyGenerated) headers[PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER] = "1";
	const allowedHeaders = new Set(allowedRevalidateHeaderKeys.map((key) => key.toLowerCase()));
	if (dev) allowedHeaders.add("cookie");
	for (const key of allowedHeaders) {
		const value = readSourceHeader(source, key);
		if (value !== void 0) headers[key] = value;
	}
	if (dispatchRevalidate && executionContext.isInternalPagesRevalidation) throw new Error(`Cannot revalidate ${urlPath} from an internal revalidation request`);
	const res = await fetchRevalidateTarget(target, headers, dispatchRevalidate);
	if (!((res.headers.get("x-vercel-cache") ?? res.headers.get("x-nextjs-cache"))?.toUpperCase() === "REVALIDATED" || res.status === 200 || res.status === 404 && opts.unstable_onlyGenerated === true)) throw new Error(`Failed to revalidate ${urlPath}: ${res.status}`);
	const regeneratedTag = res.headers.get(VINEXT_REVALIDATED_CACHE_TAG_HEADER);
	if (regeneratedTag) await getCdnCacheAdapter().revalidateTag(decodeURIComponent(regeneratedTag));
}
function readSourceHeader(source, key) {
	if (isWebHeaders(source)) return source.get(key) ?? void 0;
	const value = source.headers[key];
	return Array.isArray(value) ? value.join(", ") : value;
}
function isSourceRevalidationRequest(source) {
	const headerValue = isWebHeaders(source) ? source.get(PRERENDER_REVALIDATE_HEADER) : source.headers[PRERENDER_REVALIDATE_HEADER];
	return isOnDemandRevalidateRequest(headerValue);
}
function isWebHeaders(source) {
	return typeof source.get === "function";
}
async function fetchRevalidateTarget(initialTarget, headers, dispatchRevalidate) {
	const request = new Request(initialTarget, {
		method: "HEAD",
		headers,
		redirect: "manual"
	});
	return dispatchRevalidate ? await dispatchRevalidate(request) : await fetch(request);
}
function createRevalidateTarget(source, urlPath, trustedOrigin) {
	const origin = resolveRevalidateOrigin(source, trustedOrigin);
	const target = new URL(`${origin}${urlPath}`);
	if (target.origin !== origin) throw new Error(`Invalid urlPath provided to revalidate(), resolved outside application origin`);
	return target;
}
function resolveRevalidateOrigin(source, trustedOrigin) {
	if (trustedOrigin) return normalizeRevalidateOrigin(trustedOrigin);
	return normalizeRevalidateOrigin(`${resolveRequestProtocol(source)}://${resolveRequestHost(source, "localhost")}`);
}
function normalizeRevalidateOrigin(origin) {
	const parsed = new URL(origin);
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`Invalid revalidate origin protocol: ${parsed.protocol}`);
	return parsed.origin;
}
//#endregion
export { performOnDemandRevalidate };
