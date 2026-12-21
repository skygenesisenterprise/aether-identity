import { isStaleTagInvalidation } from "./workers-cache-invalidation.js";
import { isUnknownRecord, readCacheControlNumberField, readCacheTimestamp } from "../utils/cache-control-metadata.js";
import { ENTRY_PREFIX, createKvKeySpace, resolveKvExpirationTtlSeconds } from "./kv-key.js";
import { Buffer } from "node:buffer";
import { getRequestExecutionContext } from "vinext/shims/request-context";
//#region src/cache/kv-data-adapter.runtime.ts
/**
* Cloudflare KV data cache — implementation + runtime factory.
*
* `KVCacheHandler` provides persistent ISR caching on Cloudflare Workers using
* KV as the storage backend (time-based expiry / stale-while-revalidate and
* tag-based invalidation). The default export is the adapter factory the
* generated `virtual:vinext-cache-adapters` registration imports: it reads the
* KV namespace from `env[binding]` at request time and constructs the handler.
*
* Configure it from vite.config via the {@link kvDataAdapter} builder in
* `./kv-data-adapter.ts` (which `require.resolve`s this file). The legacy
* imperative path (constructing `KVCacheHandler` and calling
* `setDataCacheHandler` from a worker entry) is deprecated — prefer the
* `cache.data` plugin option.
*
* Wrangler config (wrangler.jsonc):
*
*   { "kv_namespaces": [{ "binding": "VINEXT_KV_CACHE" }] }
*/
/** Default KV namespace binding name read from the Worker `env`. */
const DEFAULT_BINDING = "VINEXT_KV_CACHE";
function toStoredLifetime(seconds) {
	if (seconds === Infinity) return "Infinity";
	if (seconds === -Infinity) return "-Infinity";
	return seconds;
}
function isStoredLifetime(value) {
	return typeof value === "number" || value === "Infinity" || value === "-Infinity";
}
function parseTagMarker(raw) {
	if (raw === null || raw === void 0) return {};
	if (!raw.startsWith("{")) return { expired: /^\d+$/.test(raw) ? Number(raw) : NaN };
	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return { expired: NaN };
	}
	if (!isUnknownRecord(parsed)) return { expired: NaN };
	const { stale, expired } = parsed;
	if (stale === void 0 && expired === void 0 || stale !== void 0 && typeof stale !== "number" || expired !== void 0 && typeof expired !== "number") return { expired: NaN };
	return {
		...stale === void 0 ? {} : { stale },
		...expired === void 0 ? {} : { expired }
	};
}
/** Prefix used by revalidatePath for path-based tags. */
const PATH_TAG_PREFIX = "_N_T_";
/** The runtime rejects a lower `cacheTtl` with "Cache TTL must be at least 30". */
const MIN_KV_CACHE_TTL_SECONDS = 30;
/** Cloudflare caps a bulk `get()` at 100 keys per call. */
const KV_BULK_GET_LIMIT = 100;
/** Matches a valid base64 string (standard alphabet with optional padding). */
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
/**
* Validate a cache tag. Returns null if invalid.
* Tags may already be header-encoded, so their length is not the raw API tag
* length. The key builder bounds KV keys and safely handles colon tags.
*/
function validateTag(tag) {
	if (typeof tag !== "string" || tag.length === 0) return null;
	if (/[\x00-\x1f\\]/.test(tag)) return null;
	return tag;
}
function readStringArrayField(ctx, field) {
	const value = ctx?.[field];
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === "string");
}
function readPositiveNumberField(ctx, field) {
	const value = ctx?.[field];
	return typeof value === "number" && value > 0 ? value : void 0;
}
function validUniqueTags(tags) {
	const result = [];
	const seen = /* @__PURE__ */ new Set();
	for (const tag of tags) {
		const validTag = validateTag(tag);
		if (!validTag || seen.has(validTag)) continue;
		seen.add(validTag);
		result.push(validTag);
	}
	return result;
}
/**
* Segment-aware path prefix check. Returns true if `path` is equal to
* `prefix` or is a child route (next char after prefix is `/`).
* Prevents `/dashboard` from matching `/dashboard-admin`.
*/
function isPathChildOf(path, prefix) {
	if (prefix === "/") return path.startsWith("/");
	if (path === prefix) return true;
	return path.startsWith(prefix + "/");
}
/**
* Cloudflare KV data cache handler.
*
* @deprecated Consumers should not instantiate or register this handler by
* hand. Configure it declaratively via the `cache.data` option on the
* `vinext()` plugin, using the {@link kvDataAdapter} builder:
*
* ```ts
* import { vinext } from "vinext";
* import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
*
* export default defineConfig({
*   plugins: [vinext({ cache: { data: kvDataAdapter({ binding: "VINEXT_KV_CACHE" }) } })],
* });
* ```
*
* `kvDataAdapter()` is safe to call from `vite.config.ts` — it never touches
* the Workers runtime — and the plugin defers instantiation of this handler to
* the first request. This class stays exported for the runtime factory and for
* backwards compatibility, but is not the recommended consumer API.
*/
var KVCacheHandler = class {
	kv;
	keySpace;
	ctx;
	ttlSeconds;
	/** Local in-memory cache for tag invalidation markers. Avoids redundant KV reads. */
	_tagCache = /* @__PURE__ */ new Map();
	/** Monotonic ordering for concurrent tag-cache fills and local invalidations. */
	_tagCacheOrder = 0;
	/** TTL (ms) for local tag cache entries. After this, re-fetch from KV. */
	_tagCacheTtl;
	/** Read options for entry keys only. `undefined` keeps the KV default cacheTtl. */
	_entryReadOptions;
	constructor(kvNamespace, options) {
		this.kv = kvNamespace;
		this.keySpace = createKvKeySpace(options?.appPrefix);
		this.ctx = options?.ctx;
		this.ttlSeconds = resolveKvExpirationTtlSeconds(options?.ttlSeconds);
		this._tagCacheTtl = options?.tagCacheTtlMs ?? 5e3;
		const entryCacheTtl = options?.entryCacheTtlSeconds;
		this._entryReadOptions = typeof entryCacheTtl === "number" && Number.isFinite(entryCacheTtl) ? { cacheTtl: Math.max(MIN_KV_CACHE_TTL_SECONDS, Math.floor(entryCacheTtl)) } : void 0;
	}
	_entryKey(key) {
		return this.keySpace.entryKey(key);
	}
	_tagKey(tag) {
		return this.keySpace.tagKey(tag);
	}
	async get(key, _ctx) {
		const kvKey = this._entryKey(key);
		const softTags = validUniqueTags(readStringArrayField(_ctx, "softTags"));
		const entryRead = this._entryReadOptions ? this.kv.get(kvKey, this._entryReadOptions) : this.kv.get(kvKey);
		let softTagCache = this._tagCache;
		const softTagPrime = this._primeTagCache(softTags);
		if (softTags.length > 0) {
			const backgroundPrime = softTagPrime.catch(() => {});
			const ctx = getRequestExecutionContext() ?? this.ctx;
			if (ctx) ctx.waitUntil(backgroundPrime);
		}
		const raw = await entryRead;
		if (!raw) return null;
		let parsed;
		try {
			parsed = JSON.parse(raw);
		} catch {
			this._deleteEntryReadInBackground(kvKey);
			return null;
		}
		const entry = validateCacheEntry(parsed);
		if (!entry) {
			console.error("[vinext] Invalid cache entry shape for key:", key);
			this._deleteEntryReadInBackground(kvKey);
			return null;
		}
		let restoredValue = null;
		if (entry.value) {
			restoredValue = restoreArrayBuffers(entry.value);
			if (!restoredValue) {
				this._deleteEntryReadInBackground(kvKey);
				return null;
			}
		}
		const entryTags = validUniqueTags(entry.tags);
		if (this._hasRevalidatedTag(entryTags, entry.lastModified, true)) {
			this._deleteEntryReadInBackground(kvKey);
			return null;
		}
		await softTagPrime;
		while (softTagCache !== this._tagCache) {
			softTagCache = this._tagCache;
			await this._primeTagCache(softTags);
		}
		let invalidated = this._hasRevalidatedTag(entryTags, entry.lastModified, true);
		if (!invalidated) {
			await this._primeTagCache(entryTags);
			while (softTagCache !== this._tagCache) {
				softTagCache = this._tagCache;
				await this._primeTagCache([.../* @__PURE__ */ new Set([...softTags, ...entryTags])]);
			}
			invalidated = this._hasRevalidatedTag(entryTags, entry.lastModified);
		}
		if (invalidated) {
			this._deleteEntryReadInBackground(kvKey);
			return null;
		}
		if (this._hasRevalidatedTag(softTags, entry.lastModified)) return null;
		const hasStaleTag = this._hasStaleTag([...entryTags, ...softTags], entry.lastModified);
		if (entry.expireAt !== void 0 && entry.expireAt !== null && Date.now() > entry.expireAt) {
			this._deleteEntryReadInBackground(kvKey);
			return null;
		}
		const now = Date.now();
		const requestedRevalidate = readPositiveNumberField(_ctx, "revalidate");
		const requestedRevalidateAt = requestedRevalidate === void 0 ? null : entry.lastModified + requestedRevalidate * 1e3;
		if (hasStaleTag || entry.revalidateAt !== null && now > entry.revalidateAt || requestedRevalidateAt !== null && now > requestedRevalidateAt) return {
			lastModified: entry.lastModified,
			value: restoredValue,
			cacheState: "stale",
			cacheControl: entry.cacheControl
		};
		return {
			lastModified: entry.lastModified,
			value: restoredValue,
			cacheControl: entry.cacheControl
		};
	}
	/**
	* Load the invalidation markers these tags still need into the local cache.
	* Tags a recent read already cached cost nothing, so the entry-tag batch only
	* pays for what the soft-tag batch did not already fetch.
	*/
	async _primeTagCache(tags) {
		if (tags.length === 0) return;
		const tagCache = this._tagCache;
		const now = Date.now();
		const missing = tags.filter((tag) => {
			const cached = tagCache.get(tag);
			if (cached && now - cached.fetchedAt < this._tagCacheTtl) return false;
			if (cached) tagCache.delete(tag);
			return true;
		});
		if (missing.length === 0) return;
		const order = ++this._tagCacheOrder;
		const markers = await this._readTagMarkers(missing.map((tag) => this._tagKey(tag)));
		for (const tag of missing) {
			const current = tagCache.get(tag);
			if (current && current.order >= order) continue;
			const marker = markers.get(this._tagKey(tag));
			tagCache.set(tag, {
				marker: parseTagMarker(marker),
				fetchedAt: now,
				order
			});
		}
	}
	/**
	* Read every marker key, one round trip per 100-key chunk.
	*
	* Markers never take the entry `cacheTtl`: `revalidateTag()` writes them, so
	* a longer colo cache would hide a publish from that colo for its span. They
	* keep KV's own default cacheTtl of 60 s.
	*/
	async _readTagMarkers(keys) {
		if (keys.length === 1) return /* @__PURE__ */ new Map([[keys[0], await this.kv.get(keys[0])]]);
		const chunks = [];
		for (let i = 0; i < keys.length; i += KV_BULK_GET_LIMIT) chunks.push(keys.slice(i, i + KV_BULK_GET_LIMIT));
		const results = await Promise.all(chunks.map((chunk) => this.kv.get(chunk)));
		const markers = /* @__PURE__ */ new Map();
		for (const result of results) for (const [key, value] of result) markers.set(key, value);
		return markers;
	}
	/**
	* Report whether any tag expired an entry last modified at `lastModified`:
	* its marker's expire time is at or after `lastModified` and, for a cacheLife
	* profile's marker, has passed.
	* Call `_primeTagCache` for the same tags first — a tag with no cache entry
	* counts as never invalidated. Pass `requireFresh` to call it before a prime,
	* so an entry past `tagCacheTtlMs` does not answer for a tag it never re-read.
	*/
	_hasRevalidatedTag(tags, lastModified, requireFresh = false) {
		const now = Date.now();
		for (const tag of tags) {
			const cached = this._tagCache.get(tag);
			if (cached?.marker.expired === void 0) continue;
			if (requireFresh && now - cached.fetchedAt >= this._tagCacheTtl) continue;
			const { stale, expired } = cached.marker;
			const pending = stale !== void 0 && expired > now;
			if (Number.isNaN(expired) || expired >= lastModified && !pending) return true;
		}
		return false;
	}
	/** Report whether any primed tag was marked stale after `lastModified`. */
	_hasStaleTag(tags, lastModified) {
		for (const tag of tags) {
			const stale = this._tagCache.get(tag)?.marker.stale;
			if (stale !== void 0 && stale > lastModified) return true;
		}
		return false;
	}
	set(key, data, ctx) {
		const tagSet = /* @__PURE__ */ new Set();
		if (data && "tags" in data && Array.isArray(data.tags)) for (const t of data.tags) {
			const validated = validateTag(t);
			if (validated) tagSet.add(validated);
		}
		if (ctx && "tags" in ctx && Array.isArray(ctx.tags)) for (const t of ctx.tags) {
			const validated = validateTag(t);
			if (validated) tagSet.add(validated);
		}
		const tags = [...tagSet];
		let effectiveRevalidate;
		let effectiveExpire;
		effectiveRevalidate = readCacheControlNumberField(ctx, "revalidate");
		effectiveExpire = readCacheControlNumberField(ctx, "expire");
		const effectiveStale = readCacheControlNumberField(ctx, "stale");
		if (data && "revalidate" in data && typeof data.revalidate === "number") effectiveRevalidate = data.revalidate;
		if (effectiveRevalidate === 0) return Promise.resolve();
		const now = readCacheTimestamp(ctx, Date.now());
		const revalidateAt = typeof effectiveRevalidate === "number" && effectiveRevalidate > 0 && Number.isFinite(effectiveRevalidate) ? now + effectiveRevalidate * 1e3 : null;
		const expireAt = typeof effectiveExpire === "number" && effectiveExpire > 0 ? now + effectiveExpire * 1e3 : null;
		const cacheControl = typeof effectiveRevalidate === "number" ? {
			revalidate: Number.isFinite(effectiveRevalidate) ? effectiveRevalidate : false,
			...effectiveExpire === void 0 ? {} : { expire: toStoredLifetime(effectiveExpire) },
			...effectiveStale === void 0 ? {} : { stale: toStoredLifetime(effectiveStale) }
		} : void 0;
		const entry = {
			value: data ? serializeForJSON(data) : null,
			tags,
			lastModified: now,
			revalidateAt,
			expireAt,
			cacheControl
		};
		const expirationTtl = typeof effectiveExpire === "number" && Number.isFinite(effectiveExpire) && effectiveExpire > this.ttlSeconds ? resolveKvExpirationTtlSeconds(Math.ceil(effectiveExpire)) : this.ttlSeconds;
		const metadata = JSON.stringify({ tags }).length <= 1024 ? { tags } : void 0;
		return this._put(this._entryKey(key), JSON.stringify(entry), {
			expirationTtl,
			metadata
		});
	}
	async revalidateTag(tags, durations) {
		const tagList = Array.isArray(tags) ? tags : [tags];
		const now = Date.now();
		const validTags = tagList.filter((t) => validateTag(t) !== null);
		const markers = await Promise.all(validTags.map(async (tag) => {
			const tagKey = this._tagKey(tag);
			if (!isStaleTagInvalidation(durations)) {
				await this.kv.put(tagKey, String(now));
				return { expired: now };
			}
			const expire = durations?.expire;
			const expired = expire === void 0 ? parseTagMarker(await this.kv.get(tagKey)).expired : now + expire * 1e3;
			const marker = {
				stale: now,
				...expired !== void 0 && Number.isFinite(expired) ? { expired } : {}
			};
			await this.kv.put(tagKey, JSON.stringify(marker));
			return marker;
		}));
		const order = ++this._tagCacheOrder;
		validTags.forEach((tag, index) => {
			this._tagCache.set(tag, {
				marker: markers[index],
				fetchedAt: now,
				order
			});
		});
	}
	/**
	* Invalidate all cache entries whose path tags fall under `pathPrefix`.
	*
	* Uses KV list metadata to discover tags without fetching entry values —
	* entries written by `set()` store their tags in KV metadata, so
	* `kv.list()` returns them inline with each key. This makes prefix
	* invalidation O(list_pages) instead of O(entries × get).
	*
	* Entries written before metadata was added (no metadata.tags) are
	* gracefully skipped — they'll be picked up on next `set()` which
	* writes metadata.
	*
	* When present, this method fully replaces the `revalidateTag` call
	* path in `revalidatePath()` — implementors own all path-based tag
	* handling.
	*/
	async revalidateByPathPrefix(pathPrefix) {
		const tagsToInvalidate = /* @__PURE__ */ new Set();
		let cursor;
		const listPrefix = this.keySpace.entryPrefix;
		do {
			const page = await this.kv.list({
				prefix: listPrefix,
				cursor
			});
			for (const key of page.keys) {
				const tags = key.metadata?.tags;
				if (!Array.isArray(tags)) continue;
				for (const tag of tags) {
					if (typeof tag !== "string") continue;
					const rawPath = tag.startsWith(PATH_TAG_PREFIX) ? tag.slice(5) : tag;
					if (rawPath.startsWith("/") && isPathChildOf(rawPath, pathPrefix)) tagsToInvalidate.add(tag);
				}
			}
			cursor = page.list_complete ? void 0 : page.cursor;
		} while (cursor);
		if (tagsToInvalidate.size > 0) await this.revalidateTag([...tagsToInvalidate]);
	}
	/**
	* Clear the in-memory tag cache for this KVCacheHandler instance.
	*
	* Note: KVCacheHandler instances are typically reused across multiple
	* requests in a Cloudflare Worker. The `_tagCache` is intentionally
	* cross-request — it reduces redundant KV reads for recently-seen tags
	* across all requests hitting the same isolate, bounded by `tagCacheTtlMs`
	* (default 5s). vinext does NOT call this method per request.
	*
	* This is an opt-in escape hatch for callers that need stricter isolation
	* (e.g., tests, or environments with custom lifecycle management).
	* Callers that require per-request isolation should either construct a
	* fresh KVCacheHandler per request or invoke this method explicitly.
	*/
	resetRequestCache() {
		this._tagCache = /* @__PURE__ */ new Map();
	}
	/**
	* Clean up a bad entry only when this read cannot be an explicitly cached
	* older version of the shared KV value. KV has no conditional delete, so a
	* cached read must remain a non-destructive miss.
	*/
	_deleteEntryReadInBackground(kvKey) {
		if (!this._entryReadOptions) this._deleteInBackground(kvKey);
	}
	/**
	* Fire a KV delete in the background.
	* Prefers the per-request ExecutionContext from ALS (set by
	* runWithExecutionContext in the worker entry) so that background KV
	* operations are registered with the correct request's waitUntil().
	* Falls back to the constructor-provided ctx for callers that set it
	* explicitly, and to fire-and-forget when neither is available (Node.js dev).
	*/
	_deleteInBackground(kvKey) {
		const promise = this.kv.delete(kvKey);
		const ctx = getRequestExecutionContext() ?? this.ctx;
		if (ctx) ctx.waitUntil(promise);
	}
	/**
	* Execute a KV put and return the promise so callers can await completion.
	* Also registers with ctx.waitUntil() so the Workers runtime keeps the
	* isolate alive even if the caller does not await the returned promise.
	*/
	_put(kvKey, value, options) {
		const promise = this.kv.put(kvKey, value, options);
		const ctx = getRequestExecutionContext() ?? this.ctx;
		if (ctx) ctx.waitUntil(promise);
		return promise;
	}
};
const VALID_KINDS = /* @__PURE__ */ new Set([
	"FETCH",
	"APP_PAGE",
	"PAGES",
	"APP_ROUTE",
	"REDIRECT",
	"IMAGE"
]);
/**
* Validate that a parsed JSON value has the expected KVCacheEntry shape.
* Returns the validated entry or null if the shape is invalid.
*/
function validateCacheEntry(raw) {
	if (!raw || typeof raw !== "object") return null;
	const obj = raw;
	if (typeof obj.lastModified !== "number") return null;
	if (!Array.isArray(obj.tags)) return null;
	if (obj.revalidateAt !== null && typeof obj.revalidateAt !== "number") return null;
	if (obj.expireAt !== void 0 && obj.expireAt !== null && typeof obj.expireAt !== "number") return null;
	if (obj.cacheControl !== void 0) {
		if (!isUnknownRecord(obj.cacheControl)) return null;
		if (typeof obj.cacheControl.revalidate !== "number" && obj.cacheControl.revalidate !== false) return null;
		for (const field of ["expire", "stale"]) {
			const seconds = obj.cacheControl[field];
			if (seconds !== void 0 && !isStoredLifetime(seconds)) return null;
		}
	}
	if (obj.value !== null) {
		if (!obj.value || typeof obj.value !== "object") return null;
		const value = obj.value;
		if (typeof value.kind !== "string" || !VALID_KINDS.has(value.kind)) return null;
	}
	if (obj.cacheControl !== void 0) {
		const { revalidate, expire, stale } = obj.cacheControl;
		obj.cacheControl = {
			revalidate: revalidate === false ? Infinity : revalidate,
			...expire === void 0 ? {} : { expire: Number(expire) },
			...stale === void 0 ? {} : { stale: Number(stale) }
		};
	}
	return raw;
}
/**
* Deep-clone a cache value, converting ArrayBuffer fields to base64 strings
* so the entire structure can be JSON.stringify'd for KV storage.
*/
function serializeForJSON(value) {
	if (value.kind === "APP_PAGE") return {
		...value,
		rscData: value.rscData ? arrayBufferToBase64(value.rscData) : void 0
	};
	if (value.kind === "APP_ROUTE") return {
		...value,
		body: arrayBufferToBase64(value.body)
	};
	if (value.kind === "IMAGE") return {
		...value,
		buffer: arrayBufferToBase64(value.buffer)
	};
	return value;
}
/**
* Restore base64 strings back to ArrayBuffers after JSON.parse.
* Returns the restored `IncrementalCacheValue`, or `null` if any base64
* decode fails (corrupted entry).
*/
function restoreArrayBuffers(value) {
	if (value.kind === "APP_PAGE") {
		if (typeof value.rscData === "string") {
			const decoded = safeBase64ToArrayBuffer(value.rscData);
			if (!decoded) return null;
			return {
				...value,
				rscData: decoded
			};
		}
		return value;
	}
	if (value.kind === "APP_ROUTE") {
		if (typeof value.body === "string") {
			const decoded = safeBase64ToArrayBuffer(value.body);
			if (!decoded) return null;
			return {
				...value,
				body: decoded
			};
		}
		return value;
	}
	if (value.kind === "IMAGE") {
		if (typeof value.buffer === "string") {
			const decoded = safeBase64ToArrayBuffer(value.buffer);
			if (!decoded) return null;
			return {
				...value,
				buffer: decoded
			};
		}
		return value;
	}
	return value;
}
function arrayBufferToBase64(buffer) {
	return Buffer.from(buffer).toString("base64");
}
/**
* Decode a base64 string to an ArrayBuffer.
* Validates the input against the base64 alphabet before decoding,
* since Buffer.from(str, "base64") silently ignores invalid characters.
*/
function base64ToArrayBuffer(base64) {
	if (!BASE64_RE.test(base64) || base64.length % 4 !== 0) throw new Error("Invalid base64 string");
	const buf = Buffer.from(base64, "base64");
	return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
/**
* Safely decode base64 to ArrayBuffer. Returns null on invalid input
* instead of throwing.
*/
function safeBase64ToArrayBuffer(base64) {
	try {
		return base64ToArrayBuffer(base64);
	} catch {
		console.error("[vinext] Invalid base64 in cache entry");
		return null;
	}
}
const createKvDataCacheAdapter = ({ env, options }) => {
	const binding = options?.binding ?? DEFAULT_BINDING;
	const namespace = env?.[binding];
	if (!namespace) throw new Error(`[vinext] The KV data cache adapter requires a \`${binding}\` KV namespace binding.\n  Add it to wrangler.jsonc:\n    "kv_namespaces": [{ "binding": "${binding}" }]`);
	return new KVCacheHandler(namespace, {
		appPrefix: options?.appPrefix,
		ttlSeconds: options?.ttlSeconds,
		tagCacheTtlMs: options?.tagCacheTtlMs,
		entryCacheTtlSeconds: options?.entryCacheTtlSeconds
	});
};
//#endregion
export { ENTRY_PREFIX, KVCacheHandler, createKvDataCacheAdapter as default };
