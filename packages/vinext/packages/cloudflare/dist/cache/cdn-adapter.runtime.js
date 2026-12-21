import { VINEXT_CDN_BUILD_ID_HEADER, getVinextCdnBuildIdentity } from "./cdn-build-id.js";
import { VINEXT_EXPECTED_WORKER_VERSION_HEADER } from "../version-headers.js";
import { invalidateOrPurge, isStaleTagInvalidation } from "./workers-cache-invalidation.js";
import { isNonCacheableCacheControl, splitCacheControlDirectives } from "vinext/shims/cdn-cache";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { fnv1a64 } from "vinext/internal/utils/hash";
//#region src/cache/cdn-adapter.runtime.ts
/**
* Cloudflare CDN cache adapter — edge-managed page-level ISR backed by the
* Cloudflare Workers Cache (`ctx.cache`).
*
* Unlike the origin-managed default adapter (which stores rendered artifacts in
* the data cache and serves HIT/STALE itself), this adapter delegates serving
* to Cloudflare's edge:
*
* - The origin never serves from a store — `get` returns `null`, so any
*   request that reaches the Worker renders fresh. The edge absorbs HIT/STALE
*   traffic and revalidates in the background (the `UPDATING` cache status).
* - `set` is a no-op: the platform caches the *response* based on its
*   cache headers, so there is nothing to persist at the origin.
* - `buildResponseHeaders` emits the SWR policy as `Cloudflare-CDN-Cache-Control`
*   (`public, max-age=…, stale-while-revalidate=…`) so the edge caches and
*   revalidates. Explicit endpoint Cache-Control is preserved for clients,
*   independently of shared admission. Framework-managed responses default to
*   `private, max-age=0, must-revalidate`. A `Cache-Tag`
*   header lets entries be purged by tag. Note the edge directive uses `max-age`
*   (not `s-maxage`):
*   the framework computes the policy with `s-maxage` for shared caches, but
*   `Cloudflare-CDN-Cache-Control` is already CDN-scoped so `max-age` is the correct knob
*   for the edge to honor max-age + stale-while-revalidate.
* - `revalidateTag` purges the edge via the request context's `cache.purge({ tags })`.
*   A stale-while-revalidate invalidation (`revalidateTag` with durations
*   other than `expire: 0`) uses `cache.invalidate({ tags })` instead, so the
*   edge keeps serving the stale response while it refetches in the background.
*
* Tags use fixed-size lowercase digests before emission and purge because
* Workers Cache tags are case-insensitive printable ASCII, while Next.js tags
* are case-sensitive arbitrary strings.
*
* The default export is the adapter factory the generated
* `virtual:vinext-cache-adapters` registration imports; configure it from
* vite.config via the {@link workersCacheCdnAdapter} builder in `./workers-cache-cdn-adapter.ts` (which
* `require.resolve`s this file).
*/
const DEFAULT_VERSION_METADATA_BINDING = "CF_VERSION_METADATA";
const WORKER_VERSION_OVERRIDE_HEADER = "Cloudflare-Workers-Version-Overrides";
function versionValidationFailure(message, status = 500) {
	return Response.json({ error: message }, {
		status,
		headers: { "Cache-Control": "no-store" }
	});
}
const CACHEABLE_EDGE_DIRECTIVE_RE = /(?:^|,)\s*(?:s-maxage|max-age)\s*=/i;
const EDGE_POLICY_HEADERS = ["CDN-Cache-Control", "Cloudflare-CDN-Cache-Control"];
function getBuildIdentityResponseHeader() {
	const buildId = getVinextCdnBuildIdentity();
	return buildId ? { [VINEXT_CDN_BUILD_ID_HEADER]: buildId } : {};
}
/** Disable shared caching while preserving an explicit client policy. */
function clearCloudflareCdnResponseHeaders(cacheControl, browserCacheControl) {
	return {
		...getBuildIdentityResponseHeader(),
		"Cache-Control": browserCacheControl ?? cacheControl,
		"CDN-Cache-Control": null,
		"Cloudflare-CDN-Cache-Control": browserCacheControl !== void 0 && !isNonCacheableCacheControl(browserCacheControl) ? "no-store" : null,
		"Cache-Tag": null
	};
}
/** Interpret Cloudflare's edge policy before core applies a replacement policy. */
function hasExplicitCloudflareNonCacheableResponsePolicy(headers) {
	const edgePolicies = EDGE_POLICY_HEADERS.map((name) => headers.get(name));
	if (edgePolicies.some((value) => value && isNonCacheableCacheControl(value))) return true;
	const hasCacheableEdgePolicy = edgePolicies.some((value) => value && CACHEABLE_EDGE_DIRECTIVE_RE.test(value));
	const browserPolicy = headers.get("Cache-Control");
	return Boolean(!hasCacheableEdgePolicy && browserPolicy && isNonCacheableCacheControl(browserPolicy));
}
/** Shared-cache policy headers in the order Cloudflare honors them. */
const RESPONSE_POLICY_PRECEDENCE = [
	"Cloudflare-CDN-Cache-Control",
	"CDN-Cache-Control",
	"Cache-Control"
];
/** Name the highest-precedence policy header Cloudflare honors on a response. */
function readCloudflareResponsePolicyHeaderName(headers) {
	return RESPONSE_POLICY_PRECEDENCE.find((name) => headers.has(name)) ?? null;
}
function readCloudflareResponseCacheControl(headers) {
	const name = readCloudflareResponsePolicyHeaderName(headers);
	return name ? headers.get(name) : null;
}
function getWorkersCache() {
	const cache = getRequestExecutionContext()?.cache;
	if (cache && typeof cache.purge === "function") return cache;
	return null;
}
/** Non-cacheable responses: nobody (edge or browser) stores them. */
const NO_STORE = "no-store";
/**
* Browser-facing policy for cacheable responses. `public` allows shared caches
* to participate, but `max-age=0, must-revalidate` forces every reuse to
* revalidate (against the edge) rather than serving a stored copy — so the user
* always sees edge-fresh content while still permitting conditional 304s.
*/
const BROWSER_REVALIDATE = "private, max-age=0, must-revalidate";
/**
* A concrete stale window (1 year) substituted for a value-less
* `stale-while-revalidate`. The framework emits a bare `stale-while-revalidate`
* (no `=seconds`) to mean an unbounded stale window — a Vercel CDN extension.
* Cloudflare follows RFC 5861, which requires `stale-while-revalidate=<seconds>`,
* and treats the value-less form as a zero-width window (no stale serving →
* hard expiry at `max-age`, so the next request is a MISS instead of UPDATING).
* Stamping a large finite value preserves the "serve stale ~indefinitely while
* revalidating" intent in a form the edge honors.
*/
const UNBOUNDED_SWR_SECONDS = 31536e3;
/**
* Convert the framework's shared-cache policy into a CDN-scoped one:
* `s-maxage=…` → `max-age=…` (the edge honors `max-age` inside
* `Cloudflare-CDN-Cache-Control`), give a value-less `stale-while-revalidate` an explicit
* seconds value (Cloudflare ignores the bare directive), and ensure a leading
* `public`.
*/
function toEdgeCacheControl(cacheControl) {
	const directives = splitCacheControlDirectives(cacheControl);
	const hasSharedMaxAge = directives.some((directive) => /^s-maxage\s*=/i.test(directive));
	const withMaxAge = directives.filter((directive) => !hasSharedMaxAge || !/^max-age\s*=/i.test(directive)).map((directive) => directive.replace(/^s-maxage\s*=/i, "max-age=").replace(/^stale-while-revalidate$/i, `stale-while-revalidate=${UNBOUNDED_SWR_SECONDS}`)).join(", ");
	return directives.some((directive) => /^public$/i.test(directive)) ? withMaxAge : `public, ${withMaxAge}`;
}
/**
* Cloudflare's `Cache-Tag` header budget is 16 KB total. Fixed-size digests let
* the full Next.js tag set fit without dropping valid long or Unicode tags.
*/
const MAX_CACHE_TAG_BYTES = 16384;
const CACHE_TAG_PREFIX = "vinext-";
const MAX_TAGS_PER_PURGE = 100;
/** Encode a case-sensitive Next.js tag into a fixed Workers Cache tag. */
function encodeCloudflareCacheTag(tag) {
	return `${CACHE_TAG_PREFIX}${fnv1a64(`0:${tag}`)}${fnv1a64(`1:${tag}`)}`;
}
/**
* Build a complete `Cache-Tag` header value from canonicalised tags. Returning
* null makes the response uncacheable rather than caching with incomplete
* invalidation metadata.
*/
function formatCacheTag(tags) {
	const value = tags.map(encodeCloudflareCacheTag).join(",");
	return value && value.length <= MAX_CACHE_TAG_BYTES ? value : null;
}
var CloudflareCdnCacheAdapter = class {
	versionMetadata;
	versionMetadataBinding;
	requiresCompletedResponseAdmission = true;
	responseStageCacheIdentity = "host-free";
	responseVary = "verbatim";
	responsePolicy = {
		isHeader(name) {
			const normalized = name.toLowerCase();
			return EDGE_POLICY_HEADERS.some((header) => header.toLowerCase() === normalized);
		},
		readCacheControl(headers) {
			return readCloudflareResponseCacheControl(headers);
		},
		readCacheControlHeaderName(headers) {
			return readCloudflareResponsePolicyHeaderName(headers);
		},
		hasExplicitNonCacheablePolicy(headers, baseline) {
			if (baseline) {
				for (const name of EDGE_POLICY_HEADERS) {
					const value = headers.get(name);
					if (value !== baseline.get(name) && value !== null && isNonCacheableCacheControl(value)) return true;
				}
				const browserPolicy = headers.get("Cache-Control");
				return Boolean(browserPolicy !== baseline.get("Cache-Control") && browserPolicy && isNonCacheableCacheControl(browserPolicy));
			}
			return hasExplicitCloudflareNonCacheableResponsePolicy(headers);
		}
	};
	constructor(versionMetadata, versionMetadataBinding = DEFAULT_VERSION_METADATA_BINDING) {
		this.versionMetadata = versionMetadata;
		this.versionMetadataBinding = versionMetadataBinding;
	}
	validateRequest(request) {
		const expectedVersionId = request.headers.get(VINEXT_EXPECTED_WORKER_VERSION_HEADER);
		if (expectedVersionId === null) return null;
		if (!request.headers.has(WORKER_VERSION_OVERRIDE_HEADER)) return versionValidationFailure(`received ${VINEXT_EXPECTED_WORKER_VERSION_HEADER} without ${WORKER_VERSION_OVERRIDE_HEADER}.`);
		if (!this.versionMetadata) return versionValidationFailure(`Cloudflare CDN prewarming requires the \`${this.versionMetadataBinding}\` version metadata binding. Add "version_metadata": { "binding": "${this.versionMetadataBinding}" } to the active Wrangler environment. Named environments do not inherit this binding from the top level.`);
		if (expectedVersionId !== this.versionMetadata.id) return versionValidationFailure(`Cloudflare invoked Worker version ${this.versionMetadata.id}, but vinext warmup expected ${expectedVersionId}.`, 503);
		return null;
	}
	ownsBackgroundRevalidation = false;
	/**
	* The origin keeps no page store — return null so the request renders fresh.
	* The edge serves cached HIT/STALE responses without reaching the origin.
	*/
	async get() {
		return null;
	}
	/** No-op: the platform caches the response via its headers, not an origin store. */
	async set(_key, _data, _ctx) {}
	buildResponseIdentityHeaders() {
		return getBuildIdentityResponseHeader();
	}
	buildResponseHeaders(input) {
		if (input.pendingDynamicCheck) return clearCloudflareCdnResponseHeaders(NO_STORE);
		if (!input.cacheControl) return clearCloudflareCdnResponseHeaders(NO_STORE);
		if (isNonCacheableCacheControl(input.cacheControl)) return clearCloudflareCdnResponseHeaders(input.cacheControl, input.browserCacheControl);
		const cacheTag = input.tags?.length ? formatCacheTag(input.tags) : null;
		if (input.tags?.length && !cacheTag) return clearCloudflareCdnResponseHeaders(NO_STORE, input.browserCacheControl);
		return {
			...getBuildIdentityResponseHeader(),
			"Cache-Control": input.browserCacheControl ?? BROWSER_REVALIDATE,
			"CDN-Cache-Control": null,
			"Cloudflare-CDN-Cache-Control": toEdgeCacheControl(input.cacheControl),
			"Cache-Tag": cacheTag
		};
	}
	/**
	* Invalidate edge-cached responses by tag via the request context's cache.
	* Stale tags map to `cache.invalidate`, so the edge serves the stale response
	* while it refetches; expired tags map to `cache.purge`.
	*/
	async revalidateTag(tags, durations) {
		const cache = getWorkersCache();
		if (!cache) return;
		const tagList = (Array.isArray(tags) ? tags : [tags]).filter((t) => typeof t === "string");
		if (tagList.length === 0) return;
		const encodedTags = [...new Set(tagList.map(encodeCloudflareCacheTag))];
		const operation = isStaleTagInvalidation(durations) ? "invalidate" : "purge";
		const chunks = [];
		for (let i = 0; i < encodedTags.length; i += MAX_TAGS_PER_PURGE) chunks.push(encodedTags.slice(i, i + MAX_TAGS_PER_PURGE));
		const settled = await Promise.allSettled(chunks.map(async (chunk) => await (operation === "invalidate" ? invalidateOrPurge(cache, { tags: chunk }) : cache.purge({ tags: chunk }))));
		const rejection = settled.find((result) => result.status === "rejected");
		if (rejection) throw rejection.reason;
		const failures = settled.flatMap((result) => result.status === "fulfilled" && result.value?.success === false ? [result.value] : []);
		if (failures.length > 0) {
			const errors = failures.flatMap((result) => result.errors).map(({ code, message }) => `${code}: ${message}`).join(", ");
			throw new Error(`[vinext] Workers Cache ${operation} failed${errors ? `: ${errors}` : ""}`);
		}
	}
};
const createCloudflareCdnCacheAdapter = ({ env, options } = {}) => {
	const binding = options?.versionMetadataBinding ?? DEFAULT_VERSION_METADATA_BINDING;
	const candidate = env?.[binding];
	return new CloudflareCdnCacheAdapter(candidate && typeof candidate === "object" && "id" in candidate && typeof candidate.id === "string" ? { id: candidate.id } : void 0, binding);
};
//#endregion
export { CloudflareCdnCacheAdapter, createCloudflareCdnCacheAdapter as default, encodeCloudflareCacheTag };
