import { createHash } from "node:crypto";
import { fnv1a64 } from "vinext/internal/utils/hash";
//#region src/cache/kv-key.ts
/** Key prefix for tag invalidation timestamps. */
const TAG_PREFIX = "__tag:";
/** Key prefix for cache entries. */
const ENTRY_PREFIX = "cache:";
/** Cloudflare KV's maximum UTF-8 encoded key length. */
const KV_KEY_MAX_BYTES = 512;
/** Marker for logical keys that must be hashed to fit in KV. */
const HASHED_KEY_PREFIX = "__hash:";
const KV_KEY_ENCODER = new TextEncoder();
/** KV rejects an expiration TTL below 60 seconds. */
const MIN_KV_EXPIRATION_TTL_SECONDS = 60;
/** The Workers KV binding types `expirationTtl` as a signed 32-bit integer. */
const MAX_KV_EXPIRATION_TTL_SECONDS = 2147483647;
/** Default KV TTL for cache entries. */
const DEFAULT_KV_EXPIRATION_TTL_SECONDS = 2592e3;
/**
* The KV TTL for a configured `ttlSeconds`. A missing, non-finite or
* nonpositive value falls back to 30 days. Any other value is truncated to
* whole seconds, as the binding does, and kept within the range KV accepts.
*/
function resolveKvExpirationTtlSeconds(ttlSeconds) {
	return Math.min(MAX_KV_EXPIRATION_TTL_SECONDS, Math.max(MIN_KV_EXPIRATION_TTL_SECONDS, Math.trunc(typeof ttlSeconds === "number" && Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds : DEFAULT_KV_EXPIRATION_TTL_SECONDS)));
}
function kvKeyByteLength(key) {
	return KV_KEY_ENCODER.encode(key).length;
}
/**
* Digest an entry key that is too long to store verbatim. Logical keys can
* carry request input, so the digest must be collision resistant: two keys
* sharing a digest would share an entry.
*/
function digestEntryKey(key) {
	return createHash("sha256").update(key).digest("hex");
}
/**
* Digest a tag that is too long or unsafe to store verbatim. Tags sharing a
* digest share one invalidation marker, which can only invalidate extra
* entries. Markers are permanent, so a new digest would drop the
* invalidations already recorded for entries still in KV.
*/
function digestTag(tag) {
	return fnv1a64(tag);
}
/**
* Keep short app prefixes readable, but bound the namespace portion so a
* hashed entry or tag key is always able to fit within Cloudflare KV's limit.
*/
function normalizeAppPrefix(appPrefix) {
	if (!appPrefix) return "";
	const prefix = `${appPrefix}:`;
	if (kvKeyByteLength(`${prefix}cache:${HASHED_KEY_PREFIX}${digestEntryKey("")}`) <= KV_KEY_MAX_BYTES) return prefix;
	return `__app:${fnv1a64(appPrefix)}:`;
}
function buildStorageKey(prefix, categoryPrefix, logicalKey) {
	const key = `${prefix}${categoryPrefix}${logicalKey}`;
	if (!(categoryPrefix === TAG_PREFIX && logicalKey.includes(":")) && kvKeyByteLength(key) <= KV_KEY_MAX_BYTES) return key;
	const digest = categoryPrefix === TAG_PREFIX ? digestTag(logicalKey) : digestEntryKey(logicalKey);
	return `${prefix}${categoryPrefix}${HASHED_KEY_PREFIX}${digest}`;
}
/** Create the deterministic key namespace for runtime cache operations. */
function createKvKeySpace(appPrefix) {
	const prefix = normalizeAppPrefix(appPrefix);
	return {
		entryPrefix: `${prefix}${ENTRY_PREFIX}`,
		entryKey: (logicalKey) => buildStorageKey(prefix, ENTRY_PREFIX, logicalKey),
		tagKey: (tag) => buildStorageKey(prefix, TAG_PREFIX, tag)
	};
}
//#endregion
export { ENTRY_PREFIX, createKvKeySpace, resolveKvExpirationTtlSeconds };
