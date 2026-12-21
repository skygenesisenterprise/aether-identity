import { getExplicitCdnCacheAdapter, setCdnCacheAdapter } from "./cdn-cache-state.js";
//#region src/shims/cdn-cache.ts
/** Split Cache-Control directives without treating quoted commas as separators. */
function splitCacheControlDirectives(cacheControl) {
	const directives = [];
	let start = 0;
	let quoted = false;
	let escaped = false;
	for (let index = 0; index <= cacheControl.length; index++) {
		const char = cacheControl[index];
		if (index === cacheControl.length || char === "," && !quoted) {
			const directive = cacheControl.slice(start, index).trim();
			if (directive) directives.push(directive);
			start = index + 1;
			continue;
		}
		if (quoted && char === "\\" && !escaped) {
			escaped = true;
			continue;
		}
		if (char === "\"" && !escaped) quoted = !quoted;
		escaped = false;
	}
	return directives;
}
/** Whether a Cache-Control value contains an exact non-cacheable directive. */
function isNonCacheableCacheControl(cacheControl, scope = "shared") {
	return splitCacheControlDirectives(cacheControl).some((directive) => {
		const equals = directive.indexOf("=");
		const name = (equals === -1 ? directive : directive.slice(0, equals)).trim().toLowerCase();
		return name === "no-store" || equals === -1 && (name === "no-cache" || scope === "shared" && name === "private");
	});
}
/**
* Request headers that identify the caller. A shared response cache never
* admits a Route Handler or API response's own policy for a request carrying
* them, and never replays such a render to refill its data entries.
* `x-api-key` matches the fetch cache's credential headers.
*/
const SHARED_CACHE_CREDENTIAL_HEADERS = [
	"authorization",
	"cookie",
	"proxy-authorization",
	"x-api-key"
];
/** Whether a request carries credentials a shared response cache must not capture. */
function hasSharedCacheCredentials(headers) {
	return SHARED_CACHE_CREDENTIAL_HEADERS.some((name) => headers.has(name));
}
const PENDING_DYNAMIC_CACHE_CONTROL = "no-store, must-revalidate";
/**
* Default origin-managed ISR strategy: store page artifacts in the data cache,
* serve HIT/STALE from it, run in-process background regeneration, and emit the
* framework's standard `Cache-Control` headers. It deliberately leaves unknown
* response headers alone. Deployments where provider headers carry cache
* semantics must configure the adapter that owns those headers.
*/
var DefaultCdnCacheAdapter = class {
	buildIdentity;
	ownsBackgroundRevalidation = true;
	constructor(buildIdentity) {
		this.buildIdentity = buildIdentity;
	}
	async get(key, ctx) {
		const { getDataCacheHandler } = await import("./cache-handler.js");
		return getDataCacheHandler().get(key, ctx);
	}
	async set(key, data, ctx) {
		const { getDataCacheHandler } = await import("./cache-handler.js");
		await getDataCacheHandler().set(key, data, ctx);
	}
	buildResponseHeaders(input) {
		if (input.pendingDynamicCheck) return { "Cache-Control": PENDING_DYNAMIC_CACHE_CONTROL };
		return { "Cache-Control": input.browserCacheControl ?? input.cacheControl };
	}
	buildResponseIdentityHeaders() {
		return this.buildIdentity ? { "X-Vinext-Build-Id": this.buildIdentity } : {};
	}
	async revalidateTag(_tags, _durations) {}
};
let _defaultAdapter = null;
/**
* Set a custom CDN cache adapter to delegate page-level ISR to a CDN edge. An
* explicit adapter always wins over the built-in request-context / default
* selection.
*
* @deprecated Don't wire up the CDN cache adapter imperatively. Configure it
* declaratively via the `cache.cdn` option on the `vinext()` plugin in your
* `vite.config.ts`, using a config-time adapter builder. On Cloudflare Workers:
*
* ```ts
* import { vinext } from "vinext";
* import { workersCacheCdnAdapter } from "@vinext/cloudflare/cache/workers-cache-cdn-adapter";
*
* export default defineConfig({
*   plugins: [vinext({ cache: { cdn: workersCacheCdnAdapter() } })],
* });
* ```
*
* The plugin registers the adapter across every runtime/router entry, so you
* don't have to call this from a worker entry. This setter remains for
* backwards compatibility, but is not the recommended consumer API.
*/
/**
* Get the active CDN cache adapter. An explicitly configured adapter wins;
* otherwise the origin-managed {@link DefaultCdnCacheAdapter} is used.
*/
function getCdnCacheAdapter() {
	const active = getExplicitCdnCacheAdapter();
	if (active) return active;
	return _defaultAdapter ??= new DefaultCdnCacheAdapter();
}
//#endregion
export { DefaultCdnCacheAdapter, getCdnCacheAdapter, hasSharedCacheCredentials, isNonCacheableCacheControl, setCdnCacheAdapter, splitCacheControlDirectives };
