import { deriveCachePolicy, edgeCacheControl, representationAge } from "./cache-policy.js";
import { IsolateNegativeCache } from "./isolate-negative-cache.js";
import { WorkerEntrypoint } from "cloudflare:workers";
//#region src/binding.ts
var R2PublicationError = class extends Error {
	constructor(cause) {
		super("R2 response publication failed", { cause });
	}
};
const RESPONSE_STORE_LOCATION_HINTS = {
	afr: true,
	apac: true,
	"apac-ne": true,
	"apac-se": true,
	eeur: true,
	enam: true,
	me: true,
	oc: true,
	sam: true,
	weur: true,
	wnam: true
};
function validateResponseStoreLocationHint(locationHint) {
	if (locationHint !== void 0 && (typeof locationHint !== "string" || !Object.hasOwn(RESPONSE_STORE_LOCATION_HINTS, locationHint))) throw new TypeError("Workers Response Store locationHint is not supported by Cloudflare");
	return locationHint;
}
function getWorkersResponseStore(ctx, props = {}) {
	const binding = Reflect.get(ctx.exports, "ResponseStoreBinding");
	if (typeof binding !== "function") throw new Error("The ResponseStoreBinding entrypoint is not exported");
	return binding({ props });
}
var ResponseStoreService = class extends WorkerEntrypoint {
	getStore(invocation) {
		return getWorkersResponseStore(this.ctx, {
			...this.ctx.props,
			...invocation
		});
	}
	read(request, invocation) {
		return this.getStore(invocation).fetch(request);
	}
	getTagExpiration(tags, invocation) {
		return this.getStore(invocation).getTagExpiration(tags);
	}
	put(request, response, options, invocation) {
		return this.getStore(invocation).put(request, response, options);
	}
	refresh(options, invocation) {
		return this.getStore(invocation).refresh(options);
	}
	invalidate(options, invocation) {
		return this.getStore(invocation).invalidate(options);
	}
	purge(options, invocation) {
		return this.getStore(invocation).purge(options);
	}
};
const MISS_HEADERS = {
	"Cache-Control": "no-store",
	"Content-Type": "text/plain; charset=utf-8",
	"X-Workers-Response-Store": "MISS"
};
const BACKGROUND_REVALIDATION_LEASE_MS = 3e4;
const CACHE_PURGE_BATCH_SIZE = 100;
const PURGE_TOMBSTONE_BATCH_SIZE = 400;
const REFRESH_CONCURRENCY = 6;
const ISOLATE_MISS_CACHE_CAPACITY = 1024;
const ISOLATE_MISS_CACHE_TTL_MS = 1e3;
const MAX_R2_CAS_ATTEMPTS = 3;
const MAX_CACHE_TAG_HEADER_BYTES = 16384;
const R2_CUSTOM_METADATA_SAFE_BYTES = 7168;
const NULL_BODY_STATUSES = /* @__PURE__ */ new Set([
	204,
	205,
	304
]);
const AGE_BASIS_HEADER = "X-Workers-Response-Store-Age-Basis";
/**
* @internal When a response's generation started (ms since epoch), on a put or a
* revalidator's response. Like Next.js "use cache", the entry is published stale if its
* tags were invalidated after that, and expired if they were purged, or an `expire` deadline
* passed, after it. Its freshness and stale-while-revalidate windows also count from then.
* A value that isn't a positive finite number is ignored, a fractional one is rounded down,
* and one in the future, e.g. from a skewed clock, counts as when the Store received it. It
* isn't stored.
*/
const GENERATED_AT_HEADER = "X-Workers-Response-Store-Generated-At";
function generatedAtFromResponse(response) {
	const value = Math.floor(Number(response.headers.get(GENERATED_AT_HEADER) ?? void 0));
	return Number.isSafeInteger(value) && value > 0 ? Math.min(value, Date.now()) : void 0;
}
const STORAGE_LAYOUT_VERSION = "r2-v2";
const pendingPuts = /* @__PURE__ */ new Map();
const pendingR2Reads = /* @__PURE__ */ new Map();
const entryReads = new IsolateNegativeCache(ISOLATE_MISS_CACHE_CAPACITY, ISOLATE_MISS_CACHE_TTL_MS);
function validateResponseStoreShards(shards) {
	if (shards !== void 0 && (!Number.isSafeInteger(shards) || shards <= 1)) throw new TypeError("Workers Response Store shards must be an integer greater than 1");
	return shards;
}
function* batches(values, size) {
	for (let offset = 0; offset < values.length; offset += size) yield values.slice(offset, offset + size);
}
async function settleWithConcurrency(values, concurrency, operation) {
	const results = Array.from({ length: values.length });
	let nextIndex = 0;
	async function worker() {
		while (nextIndex < values.length) {
			const index = nextIndex++;
			try {
				results[index] = {
					status: "fulfilled",
					value: await operation(values[index])
				};
			} catch (reason) {
				results[index] = {
					status: "rejected",
					reason
				};
			}
		}
	}
	await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
	return results;
}
function metadataInteger(value) {
	if (!value || !/^\d+$/.test(value)) return;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) ? parsed : void 0;
}
function metadataJson(value) {
	if (value === void 0) return void 0;
	try {
		return JSON.parse(value);
	} catch {
		return;
	}
}
function isHeaderEntries(value) {
	return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2 && entry.every((item) => typeof item === "string"));
}
function customMetadataSize(metadata) {
	const encoder = new TextEncoder();
	return Object.entries(metadata).reduce((size, [key, value]) => size + encoder.encode(key).byteLength + encoder.encode(value).byteLength, 0);
}
async function readBodyPrefix(body, prefixLength) {
	const reader = body.getReader();
	const chunks = [];
	let length = 0;
	try {
		while (length < prefixLength) {
			const { done, value } = await reader.read();
			if (done) throw new Error("R2 response metadata prefix is incomplete");
			chunks.push(value);
			length += value.byteLength;
		}
	} catch (error) {
		await reader.cancel(error).catch(() => {});
		throw error;
	}
	const buffered = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		buffered.set(chunk, offset);
		offset += chunk.byteLength;
	}
	const leftover = buffered.subarray(prefixLength);
	return {
		prefix: buffered.subarray(0, prefixLength),
		remainder: new ReadableStream({
			start(controller) {
				if (leftover.byteLength) controller.enqueue(leftover);
			},
			async pull(controller) {
				const { done, value } = await reader.read();
				if (done) controller.close();
				else controller.enqueue(value);
			},
			cancel(reason) {
				return reader.cancel(reason);
			}
		})
	};
}
function hasRevalidator(entry) {
	return entry.hasRevalidator ?? entry.revalidator !== null;
}
function purgeTagForEntry(entry) {
	return `runtime-cache-${entry.keyHash}`;
}
function cacheTagHeader(entry) {
	const requiredTag = purgeTagForEntry(entry);
	const tags = [requiredTag];
	const seen = /* @__PURE__ */ new Set([requiredTag.toLowerCase()]);
	let headerLength = requiredTag.length;
	for (const tag of entry.cacheTags) {
		const normalized = tag.toLowerCase();
		if (!/^[!-~]+$/.test(tag) || tag.includes(",") || seen.has(normalized)) continue;
		const addedLength = tag.length + 1;
		if (headerLength + addedLength > MAX_CACHE_TAG_HEADER_BYTES) continue;
		tags.push(tag);
		seen.add(normalized);
		headerLength += addedLength;
	}
	return tags.join(",");
}
function cacheTagsFromResponse(response) {
	return [...new Set((response.headers.get("Cache-Tag") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean))];
}
var ResponseStoreBinding = class extends WorkerEntrypoint {
	shardCount = validateResponseStoreShards(this.ctx.props?.shards) ?? 1;
	getVersionId() {
		const versionId = this.ctx.props?.versionId ?? this.env.CF_VERSION_METADATA?.id;
		if (!versionId) throw new Error("Workers Response Store requires a version_metadata binding");
		return versionId;
	}
	getMetadataShard(index) {
		const locationHint = this.ctx.props?.locationHint;
		const shards = this.shardCount;
		const layoutName = `${this.getVersionId()}:${STORAGE_LAYOUT_VERSION}`;
		const name = shards === 1 ? layoutName : `${layoutName}:metadata-shard:${index}-of-${shards}`;
		return this.env.CACHE_METADATA.getByName(name, locationHint ? { locationHint } : void 0);
	}
	getMetadata(keyHash) {
		const shards = this.shardCount;
		const index = shards === 1 ? 0 : Number.parseInt(keyHash.slice(0, 8), 16) % shards;
		return this.getMetadataShard(index);
	}
	getMetadataShards() {
		return Array.from({ length: this.shardCount }, (_, index) => this.getMetadataShard(index));
	}
	entryReadKey(keyHash) {
		return `${this.getVersionId()}:${this.shardCount}:${keyHash}`;
	}
	invalidateEntryRead(keyHash) {
		const key = this.entryReadKey(keyHash);
		entryReads.delete(key);
		pendingR2Reads.delete(key);
	}
	getTagMetadata(tags) {
		const shards = this.shardCount;
		if (shards === 1) return this.getMetadataShard(0);
		let hash = 2166136261;
		const normalized = [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))].sort().join("\0");
		for (let index = 0; index < normalized.length; index++) hash = Math.imul(hash ^ normalized.charCodeAt(index), 16777619);
		return this.getMetadataShard((hash >>> 0) % shards);
	}
	async deriveCacheKey(request) {
		if (request.method !== "GET") throw new TypeError("Workers Response Store keys must be GET requests");
		const url = new URL(request.url);
		const cacheKey = `${url.pathname}${url.search}`;
		const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cacheKey));
		return {
			cacheKey,
			keyHash: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
		};
	}
	/**
	* `purge` deletes matching edge responses. `invalidate` marks them stale so
	* Workers Cache keeps serving them while it refetches from this binding in
	* the background.
	*/
	async updateEdgeCache(options, operation = "purge") {
		if (this.env.WORKERS_RESPONSE_STORE_E2E_EDGE_PURGE_MODE === "disabled") return false;
		const cache = this.ctx.cache;
		if (!cache) {
			console.error(JSON.stringify({
				message: `Workers Response Store cache ${operation} is unavailable`,
				reason: "ctx.cache is absent"
			}));
			return false;
		}
		try {
			const result = operation === "invalidate" && typeof cache.invalidate === "function" ? await cache.invalidate(options) : await cache.purge(options);
			if (!result.success) throw new Error(result.errors.map(({ code, message }) => `${code}: ${message}`).join(", ") || `Workers Response Store cache ${operation} was rejected`);
			return true;
		} catch (error) {
			console.error(JSON.stringify({
				message: `Workers Response Store cache ${operation} failed`,
				error: error instanceof Error ? error.message : String(error)
			}));
			return false;
		}
	}
	async updateEdgeCacheByTags(tags, operation = "purge") {
		let accepted = true;
		for (const batch of batches(tags, CACHE_PURGE_BATCH_SIZE)) if (!await this.updateEdgeCache({ tags: batch }, operation)) accepted = false;
		return accepted;
	}
	/**
	* Update drained entries' edge responses. Stale entries with a revalidator
	* are invalidated, so Workers Cache keeps serving them while it refetches.
	* Tombstones are purged, as are stale entries the Store cannot regenerate,
	* so their next read reaches R2 and sees `BLOB-STALE`.
	*/
	async purgeR2TombstoneEdges(entries) {
		const invalidated = entries.filter((entry) => entry.edgeInvalidate);
		const purged = entries.filter((entry) => !entry.edgeInvalidate);
		return (await Promise.all([!purged.length || this.updateEdgeCacheByTags(purged.map(purgeTagForEntry)), !invalidated.length || this.updateEdgeCacheByTags(invalidated.map(purgeTagForEntry), "invalidate")])).every(Boolean);
	}
	async purgePendingEdgeEntries(metadata, tombstoneSequence) {
		for (;;) {
			const entries = await metadata.listPendingEdgePurges(PURGE_TOMBSTONE_BATCH_SIZE, tombstoneSequence);
			if (!entries.length) return true;
			if (!await this.purgeR2TombstoneEdges(entries)) return false;
			await metadata.markTombstonesEdgePurged(entries);
		}
	}
	objectKeyRoot() {
		const shards = this.shardCount;
		return [
			"runtime-cache",
			this.getVersionId(),
			STORAGE_LAYOUT_VERSION,
			...shards === 1 ? [] : [`shards-${shards}`]
		].join("/");
	}
	objectKeyPrefix(keyHash) {
		return `${this.objectKeyRoot()}/${keyHash}`;
	}
	r2ObjectKey(keyHash) {
		return `${this.objectKeyPrefix(keyHash)}/active`;
	}
	entryFromR2Metadata(keyHash, cacheKey, object) {
		const metadata = object?.customMetadata;
		if (!metadata || metadata.tombstoned === "1") return null;
		const latestRevision = metadataInteger(metadata.latestRevision);
		const freshUntil = metadataInteger(metadata.freshUntil);
		const swrUntil = metadataInteger(metadata.swrUntil);
		const responseMetadataBytes = metadataInteger(metadata.responseMetadataBytes);
		const responseHeaders = metadataJson(metadata.responseHeaders);
		const hasResponseMetadataPrefix = responseMetadataBytes !== void 0 && responseMetadataBytes > 0 && responseMetadataBytes <= object.size;
		if (latestRevision === void 0 || freshUntil === void 0 || swrUntil === void 0 || !hasResponseMetadataPrefix && (typeof metadata.statusText !== "string" || !isHeaderEntries(responseHeaders))) return null;
		return {
			keyHash,
			cacheKey,
			objectKey: this.r2ObjectKey(keyHash),
			statusText: hasResponseMetadataPrefix ? "" : metadata.statusText,
			responseHeaders: hasResponseMetadataPrefix ? [] : responseHeaders,
			freshUntil,
			swrUntil,
			revalidator: null,
			hasRevalidator: metadata.noRevalidator !== "1",
			expiryBehavior: metadata.expiryBehavior === "miss" ? "miss" : "regenerate",
			cacheTags: [],
			activeRevision: latestRevision,
			latestRevision
		};
	}
	async readR2Metadata(cacheKey) {
		const object = await this.env.CACHE_BODIES.get(this.r2ObjectKey(cacheKey.keyHash));
		const entry = this.entryFromR2Metadata(cacheKey.keyHash, cacheKey.cacheKey, object);
		if (!entry && object) await object.body.cancel();
		return {
			entry,
			...entry && object ? { object } : {}
		};
	}
	async readR2MetadataCached(cacheKey) {
		const readKey = this.entryReadKey(cacheKey.keyHash);
		if (entryReads.has(readKey)) return { entry: null };
		const existing = pendingR2Reads.get(readKey);
		if (existing && !await existing) return { entry: null };
		const read = this.readR2Metadata(cacheKey);
		if (existing) return read;
		let pending;
		pending = read.then(({ entry }) => {
			if (!entry && pendingR2Reads.get(readKey) === pending) entryReads.add(readKey);
			return entry !== null;
		}, () => true);
		pendingR2Reads.set(readKey, pending);
		let cleared;
		this.ctx.waitUntil(new Promise((resolve) => {
			cleared = resolve;
		}));
		try {
			return await read;
		} finally {
			if (pendingR2Reads.get(readKey) === pending) pendingR2Reads.delete(readKey);
			cleared();
		}
	}
	async writeR2Revision(objectKey, revision, body, customMetadata, expectedEtag) {
		let etag = expectedEtag;
		for (let attempt = 0; attempt < MAX_R2_CAS_ATTEMPTS; attempt++) {
			if (etag === void 0) {
				const current = await this.env.CACHE_BODIES.head(objectKey);
				const currentRevision = metadataInteger(current?.customMetadata?.latestRevision);
				if (currentRevision !== void 0 && currentRevision >= revision) return false;
				etag = current?.etag ?? null;
			}
			if (await this.env.CACHE_BODIES.put(objectKey, body, {
				onlyIf: etag === null ? { etagDoesNotMatch: "*" } : { etagMatches: etag },
				customMetadata
			})) return true;
			etag = void 0;
		}
		const currentRevision = metadataInteger((await this.env.CACHE_BODIES.head(objectKey))?.customMetadata?.latestRevision);
		if (currentRevision !== void 0 && currentRevision >= revision) return false;
		throw new Error(`R2 revision ${revision} could not be published after concurrent writes`);
	}
	async writeR2Response(entry, body, status, createdAt, initialAge, expectedEtag) {
		this.invalidateEntryRead(entry.keyHash);
		try {
			const responseHeaders = JSON.stringify(entry.responseHeaders);
			let storedBody = body;
			let customMetadata = {
				status: String(status),
				createdAt: String(createdAt),
				initialAge: String(initialAge),
				statusText: entry.statusText,
				responseHeaders,
				freshUntil: String(entry.freshUntil),
				swrUntil: String(entry.swrUntil),
				latestRevision: String(entry.activeRevision),
				...entry.expiryBehavior === "miss" ? { expiryBehavior: "miss" } : {},
				...hasRevalidator(entry) ? {} : { noRevalidator: "1" }
			};
			if (customMetadataSize(customMetadata) > R2_CUSTOM_METADATA_SAFE_BYTES) {
				const responseMetadata = new TextEncoder().encode(JSON.stringify({
					statusText: entry.statusText,
					responseHeaders: entry.responseHeaders
				}));
				storedBody = new Blob([responseMetadata, body]);
				customMetadata = {
					status: String(status),
					createdAt: String(createdAt),
					initialAge: String(initialAge),
					responseMetadataBytes: String(responseMetadata.byteLength),
					freshUntil: String(entry.freshUntil),
					swrUntil: String(entry.swrUntil),
					latestRevision: String(entry.activeRevision),
					...entry.expiryBehavior === "miss" ? { expiryBehavior: "miss" } : {},
					...hasRevalidator(entry) ? {} : { noRevalidator: "1" }
				};
			}
			return await this.writeR2Revision(this.r2ObjectKey(entry.keyHash), entry.activeRevision, storedBody, customMetadata, expectedEtag);
		} finally {
			this.invalidateEntryRead(entry.keyHash);
		}
	}
	readableEntry(entry) {
		return entry ? {
			...entry,
			cacheTags: [],
			objectKey: this.r2ObjectKey(entry.keyHash)
		} : entry;
	}
	async reserveWrite(metadata, cacheKey, cacheTags) {
		const reservation = await metadata.reserveWrite(cacheKey.keyHash, cacheKey.cacheKey, this.objectKeyPrefix(cacheKey.keyHash), Date.now());
		return {
			...cacheKey,
			fenceTags: cacheTags,
			...reservation
		};
	}
	logCleanupFailure(objectKey, error) {
		console.error(JSON.stringify({
			message: "Workers Response Store R2 cleanup failed",
			objectKey,
			error: error instanceof Error ? error.message : String(error)
		}));
	}
	async releaseFailedWrite(metadata, write) {
		await metadata.releaseWrite(write.keyHash, write.objectKey, write.claimId).catch((error) => this.logCleanupFailure(write.objectKey, error));
	}
	createStoredResponse(entry, body, status, createdAt, initialAge, now = Date.now()) {
		const headers = new Headers(entry.responseHeaders);
		if (!headers.has("ETag")) headers.set("ETag", `W/"${encodeURIComponent(entry.objectKey)}:${entry.activeRevision}"`);
		headers.set(AGE_BASIS_HEADER, `${createdAt}:${initialAge}`);
		headers.set("Age", String(representationAge(createdAt, initialAge, now)));
		headers.set("Cloudflare-CDN-Cache-Control", edgeCacheControl(entry.freshUntil, entry.swrUntil, now, hasRevalidator(entry)));
		headers.set("Cache-Tag", cacheTagHeader(entry));
		headers.set("X-Workers-Response-Store", now < entry.freshUntil ? "BLOB-FRESH" : "BLOB-STALE");
		headers.set("X-Workers-Response-Store-Revision", String(entry.activeRevision));
		headers.set("X-Workers-Response-Store-Binding-Invocation", crypto.randomUUID());
		return new Response(body, {
			status,
			statusText: entry.statusText,
			headers
		});
	}
	async readStoredResponse(entry, now = Date.now(), prefetchedObject) {
		const object = prefetchedObject ?? await this.env.CACHE_BODIES.get(entry.objectKey);
		if (!object) return null;
		const status = metadataInteger(object.customMetadata?.status);
		const createdAt = metadataInteger(object.customMetadata?.createdAt);
		const initialAge = metadataInteger(object.customMetadata?.initialAge);
		if (status === void 0 || status < 200 || status > 599 || createdAt === void 0 || initialAge === void 0) {
			await object.body.cancel();
			return null;
		}
		let storedEntry = entry;
		let storedBody = object.body;
		const responseMetadataBytes = metadataInteger(object.customMetadata?.responseMetadataBytes);
		if (responseMetadataBytes !== void 0) try {
			const { prefix, remainder } = await readBodyPrefix(storedBody, responseMetadataBytes);
			const responseMetadata = metadataJson(new TextDecoder().decode(prefix));
			if (typeof responseMetadata !== "object" || responseMetadata === null || !("statusText" in responseMetadata) || typeof responseMetadata.statusText !== "string" || !("responseHeaders" in responseMetadata) || !isHeaderEntries(responseMetadata.responseHeaders)) {
				await remainder.cancel();
				return null;
			}
			storedEntry = {
				...entry,
				statusText: responseMetadata.statusText,
				responseHeaders: responseMetadata.responseHeaders
			};
			storedBody = remainder;
		} catch {
			await storedBody.cancel().catch(() => {});
			return null;
		}
		const body = NULL_BODY_STATUSES.has(status) ? null : storedBody;
		if (!body) await storedBody.cancel();
		return this.createStoredResponse(storedEntry, body, status, createdAt, initialAge, now);
	}
	async storeResponse(metadata, request, response, revalidator, expiryBehavior, reservation, cacheTags = cacheTagsFromResponse(response), expectedR2Etag, replaces, generatedAt = generatedAtFromResponse(response)) {
		const cacheKey = reservation ?? await this.deriveCacheKey(request);
		const write = reservation ?? await this.reserveWrite(metadata, cacheKey, cacheTags);
		const { keyHash, objectKey: reservationObjectKey, revision } = write;
		let publication;
		let publishedAt;
		let body;
		let policy;
		try {
			const now = Date.now();
			policy = deriveCachePolicy(response.headers, now, generatedAt);
			const responseHeaders = [...response.headers].filter(([name]) => {
				const lower = name.toLowerCase();
				return lower !== "age" && lower !== "cache-tag" && lower !== "cf-cache-status" && lower !== "content-length" && lower !== GENERATED_AT_HEADER.toLowerCase();
			});
			const candidate = {
				fenceTags: [.../* @__PURE__ */ new Set([...write.fenceTags, ...cacheTags])],
				objectKey: this.r2ObjectKey(keyHash),
				statusText: response.statusText,
				responseHeaders,
				freshUntil: policy.freshUntil,
				swrUntil: policy.swrUntil,
				revalidator: revalidator ?? null,
				expiryBehavior,
				cacheTags,
				...generatedAt !== void 0 ? { generatedAt } : {}
			};
			body = response.body ? await response.arrayBuffer() : /* @__PURE__ */ new ArrayBuffer(0);
			publication = await metadata.publish(keyHash, revision, candidate, write.claimId, reservationObjectKey, replaces);
			publishedAt = Date.now();
		} catch (error) {
			await this.releaseFailedWrite(metadata, write);
			throw error;
		}
		if (!publication.published) return {
			edgePurgeRequired: false,
			published: false,
			entry: this.readableEntry(publication.entry)
		};
		let stored = false;
		if (publication.entry) try {
			stored = await this.writeR2Response(publication.entry, body, response.status, policy.createdAt, policy.initialAge, expectedR2Etag !== void 0 ? expectedR2Etag : write.r2ObjectAbsent ? null : void 0);
		} catch (error) {
			const reconciliation = await metadata.invalidatePublishedRevision(publication.entry.keyHash, publication.entry.activeRevision).catch((reconciliationError) => ({
				failures: [reconciliationError instanceof Error ? reconciliationError.message : String(reconciliationError)],
				pending: [],
				purged: []
			}));
			const reconciliationFailures = reconciliation.failures.map((failure) => new Error(failure));
			if (reconciliation.purged.length) try {
				if (await this.updateEdgeCacheByTags(reconciliation.purged.map(purgeTagForEntry))) await metadata.markTombstonesEdgePurged(reconciliation.purged);
			} catch (reconciliationError) {
				reconciliationFailures.push(reconciliationError instanceof Error ? reconciliationError : new Error(String(reconciliationError)));
			}
			if (reconciliationFailures.length) {
				const failure = new AggregateError([error, ...reconciliationFailures], "R2 response publication and reconciliation failed");
				if (reconciliation.pending.length) throw new R2PublicationError(failure);
				throw failure;
			}
			if (reconciliation.pending.length) throw new R2PublicationError(error);
			throw error;
		}
		const entry = this.readableEntry(publication.entry);
		return {
			edgePurgeRequired: publication.edgePurgeRequired,
			published: true,
			entry,
			...replaces ? { replacedRevision: replaces.revision } : {},
			...generatedAt !== void 0 ? { generatedAt } : {},
			publishedAt,
			...publication.publishedStale ? { publishedStale: true } : {},
			policyFreshUntil: policy.freshUntil,
			...stored && entry ? { response: this.createStoredResponse(entry, NULL_BODY_STATUSES.has(response.status) ? null : body, response.status, policy.createdAt, policy.initialAge) } : {}
		};
	}
	async regenerateEntry(metadata, entry, reason, reservation, expectedR2Etag) {
		if (!entry.revalidator) throw new Error("Cache entry has no configured revalidator");
		const cacheRequest = new Request(`https://runtime-cache.invalid${entry.cacheKey}`);
		const writeReservation = reservation ?? await this.reserveWrite(metadata, {
			cacheKey: entry.cacheKey,
			keyHash: entry.keyHash
		}, entry.cacheTags);
		let response;
		try {
			const origin = this.ctx.props?.revalidator ?? Reflect.get(this.ctx.exports, "ResponseStoreRevalidator");
			if (typeof origin?.regenerate !== "function") throw new Error("The ResponseStoreRevalidator entrypoint is unavailable");
			response = await origin.regenerate({
				request: cacheRequest,
				id: entry.revalidator.id,
				args: entry.revalidator.args,
				reason
			});
		} catch (error) {
			await this.releaseFailedWrite(metadata, writeReservation);
			throw error;
		}
		return this.storeResponse(metadata, cacheRequest, response, entry.revalidator, entry.expiryBehavior, writeReservation, void 0, expectedR2Etag);
	}
	async revalidateEntry(metadata, entry, expectedR2Etag) {
		const claim = await metadata.claimRevalidation(entry.keyHash, entry.activeRevision, entry.cacheKey, this.objectKeyPrefix(entry.keyHash), Date.now(), BACKGROUND_REVALIDATION_LEASE_MS);
		if (!claim) return null;
		return this.regenerateEntry(metadata, claim.entry, "swr", {
			cacheKey: claim.entry.cacheKey,
			claimId: claim.claimId,
			fenceTags: claim.entry.cacheTags,
			keyHash: claim.entry.keyHash,
			objectKey: claim.objectKey,
			revision: claim.revision
		}, expectedR2Etag);
	}
	async revalidateEntryInBackground(metadata, entry, expectedR2Etag) {
		try {
			await this.revalidateEntry(metadata, entry, expectedR2Etag);
		} catch (error) {
			console.error(JSON.stringify({
				message: "Workers Response Store SWR regeneration failed",
				cacheKey: entry.cacheKey,
				error: error instanceof Error ? error.message : String(error)
			}));
		}
	}
	async fetch(request) {
		const cacheKey = await this.deriveCacheKey(request);
		const { keyHash } = cacheKey;
		const r2Read = await this.readR2MetadataCached(cacheKey);
		const entry = r2Read.entry;
		const expectedR2Etag = r2Read.object?.etag;
		if (!entry) return new Response("Workers Response Store miss", {
			status: 404,
			headers: MISS_HEADERS
		});
		const now = Date.now();
		const revalidateStale = hasRevalidator(entry) && now >= entry.freshUntil && (request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since"));
		if (now < entry.swrUntil && !revalidateStale) {
			const stored = await this.readStoredResponse(entry, now, r2Read?.object);
			if (stored) {
				if (now < entry.freshUntil || !hasRevalidator(entry)) return stored;
				this.ctx.waitUntil(Promise.resolve().then(async () => {
					const metadata = this.getMetadata(keyHash);
					await this.revalidateEntryInBackground(metadata, entry, expectedR2Etag);
				}));
				return stored;
			}
		}
		await r2Read?.object?.body.cancel().catch(() => {});
		if (now >= entry.swrUntil && entry.expiryBehavior === "miss") return new Response("Workers Response Store miss", {
			status: 404,
			headers: MISS_HEADERS
		});
		const metadata = this.getMetadata(keyHash);
		let regenerated;
		if (revalidateStale && now < entry.swrUntil) {
			const result = await this.revalidateEntry(metadata, entry, expectedR2Etag);
			if (!result?.published) throw new Error("Cache entry revalidation is already in progress or was superseded");
			regenerated = result;
		} else {
			const regeneration = await metadata.reserveRegeneration(keyHash, cacheKey.cacheKey, this.objectKeyPrefix(keyHash), now);
			if (!regeneration) return new Response("Workers Response Store miss", {
				status: 404,
				headers: MISS_HEADERS
			});
			regenerated = await this.regenerateEntry(metadata, regeneration.entry, now >= entry.swrUntil ? "expired" : "missing", regeneration.reservation ? {
				...cacheKey,
				fenceTags: regeneration.entry.cacheTags,
				...regeneration.reservation
			} : void 0, expectedR2Etag);
		}
		if (!regenerated.entry) throw new Error("Regeneration was superseded and no active entry remains");
		let response = regenerated.response;
		if (!response) {
			const winner = await this.readR2Metadata(cacheKey);
			if (winner.entry) response = await this.readStoredResponse(winner.entry, Date.now(), winner.object) ?? void 0;
		}
		if (!response) throw new Error("The committed cache body is unavailable");
		return response;
	}
	getTagExpiration(tags) {
		return this.getTagMetadata(tags).getTagExpiration(tags);
	}
	async put(request, response, options = {}) {
		const generatedAt = generatedAtFromResponse(response);
		const cacheKey = await this.deriveCacheKey(request);
		const { keyHash } = cacheKey;
		const metadata = this.getMetadata(keyHash);
		const cacheTags = cacheTagsFromResponse(response);
		const pendingPutKey = `${this.getVersionId()}:${this.shardCount}:${keyHash}:${Boolean(options.purgeExisting)}`;
		const tagExpiration = options.replacesTagExpiration;
		const validTagExpiration = tagExpiration === void 0 || Array.isArray(tagExpiration?.tags) && tagExpiration.tags.every((tag) => typeof tag === "string") && Number.isFinite(tagExpiration.expiration);
		const replacesRevision = Number.isSafeInteger(options.replacesRevision) && options.replacesRevision > 0 && validTagExpiration ? options.replacesRevision : void 0;
		const replaces = replacesRevision === void 0 ? void 0 : {
			revision: replacesRevision,
			...tagExpiration ? {
				tags: tagExpiration.tags,
				tagExpiration: tagExpiration.expiration
			} : {}
		};
		let reservation;
		if (options.coalesce) for (;;) {
			const pending = pendingPuts.get(pendingPutKey);
			if (!pending) break;
			reservation ??= await this.reserveWrite(metadata, cacheKey, cacheTags);
			let result;
			try {
				result = await pending;
			} catch (error) {
				if (error instanceof R2PublicationError && reservation) {
					const replacement = await metadata.replaceFailedWrite(keyHash, cacheKey.cacheKey, this.objectKeyPrefix(keyHash), reservation.objectKey, cacheTags, Date.now());
					reservation = replacement ? {
						...cacheKey,
						fenceTags: cacheTags,
						...replacement
					} : void 0;
				}
				if (pendingPuts.get(pendingPutKey) === pending) pendingPuts.delete(pendingPutKey);
				if (error instanceof R2PublicationError && !reservation) {
					response.body?.cancel().catch(() => {});
					return {
						backingStoreUpdated: false,
						edgePurgeAccepted: false
					};
				}
				continue;
			}
			if (result?.published && result.entry) {
				if (replaces !== void 0 && (result.entry.activeRevision <= replaces.revision || result.replacedRevision === replaces.revision)) break;
				if ((result.publishedStale || (result.policyFreshUntil ?? Number.POSITIVE_INFINITY) <= Date.now()) && (generatedAt !== void 0 || result.generatedAt !== void 0) && (generatedAt ?? Number.POSITIVE_INFINITY) > (result.generatedAt ?? result.publishedAt ?? Number.POSITIVE_INFINITY)) break;
				const objectKey = reservation.objectKey;
				await metadata.finishPendingObjects([objectKey]).catch((error) => this.logCleanupFailure(objectKey, error));
				response.body?.cancel().catch(() => {});
				return {
					backingStoreUpdated: true,
					edgePurgeAccepted: options.purgeExisting && result.edgePurgeRequired ? await this.updateEdgeCacheByTags([purgeTagForEntry(result.entry)]) : true
				};
			}
			if (pendingPuts.get(pendingPutKey) === pending) pendingPuts.delete(pendingPutKey);
		}
		const write = (async () => {
			reservation ??= await this.reserveWrite(metadata, cacheKey, cacheTags);
			return this.storeResponse(metadata, request, response, options.revalidator, options.expiryBehavior === "miss" ? "miss" : "regenerate", reservation, cacheTags, void 0, replaces, generatedAt);
		})();
		let cleared = () => {};
		if (options.coalesce) {
			pendingPuts.set(pendingPutKey, write);
			this.ctx.waitUntil(new Promise((resolve) => {
				cleared = resolve;
			}));
		}
		try {
			const result = await write;
			if (!result.published || !result.entry) return {
				backingStoreUpdated: false,
				edgePurgeAccepted: false
			};
			return {
				backingStoreUpdated: true,
				edgePurgeAccepted: options.purgeExisting && result.edgePurgeRequired ? await this.updateEdgeCacheByTags([purgeTagForEntry(result.entry)]) : true
			};
		} finally {
			if (options.coalesce && pendingPuts.get(pendingPutKey) === write) pendingPuts.delete(pendingPutKey);
			cleared();
		}
	}
	async refresh(options) {
		if (!options.tags?.length && !options.pathPrefixes?.length) throw new TypeError("refresh() requires tags or pathPrefixes");
		const reserved = await Promise.allSettled(this.getMetadataShards().map(async (metadata) => ({
			candidates: await metadata.findRefreshCandidates(options, "reservation"),
			metadata
		})));
		const failures = reserved.flatMap((result) => result.status === "rejected" ? [result.reason] : []);
		const candidates = reserved.flatMap((result) => result.status === "fulfilled" ? [result.value] : []).flatMap(({ candidates, metadata }) => candidates.map((entry) => ({
			entry,
			metadata
		})));
		if (candidates.length === 0) {
			if (failures.length) throw new AggregateError(failures, "One or more cache entries failed to refresh");
			return {
				backingStoreUpdated: false,
				edgePurgeAccepted: false
			};
		}
		const settled = await settleWithConcurrency(candidates, REFRESH_CONCURRENCY, async ({ entry, metadata }) => {
			if (!("hasRevalidator" in entry ? entry.hasRevalidator : entry.revalidator !== null)) throw new Error("Cache entry has no configured revalidator");
			const regeneration = await metadata.reserveRegeneration(entry.keyHash, entry.cacheKey, this.objectKeyPrefix(entry.keyHash), Date.now(), entry.activeRevision, entry.latestRevision);
			if (!regeneration?.reservation) return null;
			const result = await this.regenerateEntry(metadata, regeneration.entry, "manual", {
				cacheKey: regeneration.entry.cacheKey,
				fenceTags: regeneration.entry.cacheTags,
				keyHash: regeneration.entry.keyHash,
				...regeneration.reservation
			});
			return result.published ? result.entry : null;
		});
		const refreshed = [];
		for (const result of settled) if (result.status === "rejected") failures.push(result.reason);
		else if (result.value) refreshed.push(result.value);
		const edgePurgeAccepted = refreshed.length ? await this.updateEdgeCacheByTags(refreshed.map((entry) => purgeTagForEntry(entry)), "invalidate") : false;
		if (failures.length) throw new AggregateError(failures, "One or more cache entries failed to refresh");
		return {
			backingStoreUpdated: refreshed.length === candidates.length,
			edgePurgeAccepted
		};
	}
	/**
	* Marks matching entries stale. Reads keep serving them within their
	* stale-while-revalidate window (capped by `expire`) while the next read
	* regenerates them, instead of `refresh()` regenerating every match now.
	*/
	async invalidate(options) {
		if (!options.tags?.length && !options.pathPrefixes?.length) throw new TypeError("invalidate() requires tags or pathPrefixes");
		if (options.expire !== void 0 && !(typeof options.expire === "number" && options.expire >= 0)) throw new TypeError("invalidate() expire must be a non-negative number of seconds");
		const invalidatedAt = Date.now();
		const expiresAt = options.expire === void 0 || !Number.isFinite(options.expire) ? void 0 : invalidatedAt + Math.ceil(options.expire * 1e3);
		const selectors = {
			tags: options.tags,
			pathPrefixes: options.pathPrefixes
		};
		const { failures, reservations } = await this.drainReservations(await Promise.allSettled(this.getMetadataShards().map((metadata) => metadata.invalidateMatching(selectors, invalidatedAt, expiresAt))));
		const edgePurgeAccepted = await this.updatePendingEdges(reservations, failures);
		if (failures.length) throw new AggregateError(failures, "One or more metadata shards failed to invalidate");
		return {
			backingStoreUpdated: reservations.some(({ reservation }) => reservation.backingStoreUpdated),
			edgePurgeAccepted
		};
	}
	/** Write each shard's queued R2 tombstones and stale rewrites in bounded batches. */
	async drainReservations(settled) {
		const failures = settled.flatMap((result) => result.status === "rejected" ? [result.reason] : []);
		const reservations = settled.flatMap((result, index) => result.status === "fulfilled" ? [{
			metadata: this.getMetadataShard(index),
			reservation: result.value
		}] : []);
		for (const { metadata, reservation } of reservations) {
			const batchCount = Math.ceil(reservation.pendingTombstones / PURGE_TOMBSTONE_BATCH_SIZE);
			let cursor;
			for (let batch = 0; batch < batchCount; batch++) try {
				const drained = await metadata.drainPendingTombstones(PURGE_TOMBSTONE_BATCH_SIZE, void 0, cursor, reservation.tombstoneSequence);
				cursor = drained.cursor;
				failures.push(...drained.failures.map((failure) => new Error(failure)));
			} catch (error) {
				failures.push(error);
			}
		}
		return {
			failures,
			reservations
		};
	}
	/** Update the edge responses of drained entries, collecting failures. */
	async updatePendingEdges(reservations, failures) {
		let edgePurgeAccepted = true;
		const acknowledged = await Promise.allSettled(reservations.filter(({ reservation }) => reservation.pendingTombstones > 0).map(({ metadata, reservation }) => this.purgePendingEdgeEntries(metadata, reservation.tombstoneSequence)));
		for (const result of acknowledged) if (result.status === "rejected") failures.push(result.reason);
		else if (!result.value) edgePurgeAccepted = false;
		return edgePurgeAccepted;
	}
	async purge(options) {
		if (!options.purgeEverything && !options.tags?.length && !options.pathPrefixes?.length) throw new TypeError("purge() requires tags, pathPrefixes, or purgeEverything");
		const invalidatedAt = Date.now();
		const { failures, reservations } = await this.drainReservations(await Promise.allSettled(this.getMetadataShards().map((metadata) => metadata.purgeMatching(options, invalidatedAt))));
		let edgePurgeAccepted = true;
		if (options.purgeEverything && failures.length === 0) try {
			edgePurgeAccepted = await this.updateEdgeCache({ purgeEverything: true });
			if (edgePurgeAccepted) {
				const acknowledged = await Promise.allSettled(reservations.map(({ metadata, reservation }) => metadata.markTombstonesEdgePurgedThrough(reservation.tombstoneSequence)));
				for (const result of acknowledged) if (result.status === "rejected") failures.push(result.reason);
			}
		} catch (error) {
			edgePurgeAccepted = false;
			failures.push(error);
		}
		else edgePurgeAccepted = await this.updatePendingEdges(reservations, failures) && !options.purgeEverything;
		if (failures.length) throw new AggregateError(failures, "One or more metadata shards failed to purge");
		return {
			backingStoreUpdated: reservations.some(({ reservation }) => reservation.backingStoreUpdated || reservation.pendingTombstones > 0),
			edgePurgeAccepted
		};
	}
};
//#endregion
export { ResponseStoreBinding, ResponseStoreService, getWorkersResponseStore, validateResponseStoreLocationHint, validateResponseStoreShards };
