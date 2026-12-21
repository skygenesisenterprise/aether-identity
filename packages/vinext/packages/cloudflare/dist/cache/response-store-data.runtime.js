import { isStaleTagInvalidation } from "./workers-cache-invalidation.js";
import { encodeCloudflareCacheTag } from "./cdn-adapter.runtime.js";
import { readCacheTimestamp } from "../utils/cache-control-metadata.js";
import { Buffer } from "node:buffer";
import { AsyncLocalStorage } from "node:async_hooks";
import { cacheForRequest } from "vinext/cache";
//#region src/cache/response-store-data.runtime.ts
const ARRAY_BUFFER_MARKER = "$vinextArrayBuffer";
const CACHE_MAX_AGE_SECONDS = 31536e4;
const DATA_ENTRY_PATH = "__vinext_data";
const REPLAYABLE_HEADER = "X-Vinext-Response-Store-Replayable";
/** The Store's internal header for when a response's generation started. */
const GENERATED_AT_HEADER = "X-Workers-Response-Store-Generated-At";
const MAX_CACHE_TAG_HEADER_BYTES = 16384;
/** How long past its revalidate a current Store's hit can still be marked fresh: write latency. */
const STALE_FRESH_HIT_GRACE_MS = 5e3;
const DATA_REVALIDATOR_ID = "vinext:data";
const CACHE_FUNCTION_REVALIDATOR_ID = "vinext:cache-function";
const invocationStorage = new AsyncLocalStorage();
const regenerationStorage = new AsyncLocalStorage();
let responseStore;
/** Connect the generated Cloudflare worker entry to the configured data adapter. */
function setResponseStore(store) {
	responseStore = store;
}
/** Associate data-cache writes with the response-stage invocation that produced them. */
function runWithResponseStoreInvocation(serialized, replayable, callback, capture) {
	return invocationStorage.run({
		capture,
		replayable,
		serialized
	}, callback);
}
/** Retain the RSC side stream only when the outer response-store invocation requested it. */
function captureResponseStoreRscData(rscData) {
	const capture = invocationStorage.getStore()?.capture;
	if (capture?.captureRscData) capture.rscData = rscData;
	else rscData.catch(() => {});
}
/**
* Retain the page's document only when the outer response-store invocation
* requested it. Admission settles it before it completes the response.
*/
function captureResponseStoreAppPageDocument() {
	const capture = invocationStorage.getStore()?.capture;
	if (!capture?.captureDocument) return void 0;
	return (document) => {
		capture.document = document ?? void 0;
	};
}
/** A shared invocation stores the page, so its adapter sends the page's 304. */
function deferResponseStoreNotModified() {
	const capture = invocationStorage.getStore()?.capture;
	if (!capture) return false;
	capture.notModified = true;
	return true;
}
/** Stream the foreground body while retaining an independent admission branch. */
function deferResponseStoreAdmission(response, complete) {
	const capture = invocationStorage.getStore()?.capture;
	if (!capture?.streamResponse || !response.body) return null;
	const source = response.body.getReader();
	const admission = new TransformStream(void 0, { highWaterMark: 0 }, { highWaterMark: 0 });
	const writer = admission.writable.getWriter();
	let admissionOpen = true;
	let foregroundCancelled = false;
	let foregroundCancelReason;
	let writerReleased = false;
	const releaseSource = () => {
		try {
			source.releaseLock();
		} catch {}
	};
	const releaseWriter = () => {
		if (writerReleased) return;
		writerReleased = true;
		try {
			writer.releaseLock();
		} catch {}
	};
	const cancelSource = (reason) => {
		try {
			const cancellation = source.cancel(reason);
			releaseSource();
			cancellation.catch(() => {}).finally(releaseSource);
		} catch {
			releaseSource();
		}
	};
	const finishAdmission = async (failure) => {
		if (!admissionOpen) return;
		admissionOpen = false;
		if (failure && foregroundCancelled) cancelSource(foregroundCancelReason);
		try {
			if (failure) await writer.abort(failure.reason);
			else await writer.close();
		} catch {} finally {
			releaseWriter();
		}
	};
	const writeAdmission = async (chunk) => {
		if (!admissionOpen) return;
		try {
			await writer.write(chunk);
		} catch {
			admissionOpen = false;
			releaseWriter();
		}
	};
	const foreground = new ReadableStream({
		async pull(controller) {
			try {
				const result = await source.read();
				if (result.done) {
					releaseSource();
					controller.close();
					await finishAdmission();
					return;
				}
				controller.enqueue(result.value);
				await writeAdmission(result.value);
			} catch (error) {
				releaseSource();
				controller.error(error);
				await finishAdmission({ reason: error });
			}
		},
		cancel(reason) {
			foregroundCancelled = true;
			foregroundCancelReason = reason;
			if (!admissionOpen) {
				cancelSource(reason);
				return;
			}
			(async () => {
				try {
					while (true) {
						const result = await source.read();
						if (result.done) break;
						await writeAdmission(result.value);
						if (!admissionOpen) {
							cancelSource(reason);
							break;
						}
					}
					releaseSource();
					await finishAdmission();
				} catch (error) {
					releaseSource();
					await finishAdmission({ reason: error });
				}
			})();
		}
	}, { highWaterMark: 0 });
	capture.admittedResponse = complete(new Response(admission.readable, response));
	capture.admittedResponse.catch((error) => finishAdmission({ reason: error }));
	writer.closed.catch((error) => finishAdmission({ reason: error }));
	return new Response(foreground, response);
}
/** Keeps work a regeneration hands to waitUntil inside the regeneration. */
function trackResponseStoreRegenerationWork(work) {
	regenerationStorage.getStore()?.sideWrites.push(work.then(() => void 0, () => void 0));
}
/** Re-render an invocation and return the exact rewritten data-cache entry. */
async function captureResponseStoreDataRegeneration(key, callback) {
	const scope = {
		sideWrites: [],
		targetKey: key
	};
	try {
		await regenerationStorage.run(scope, callback);
	} finally {
		while (scope.sideWrites.length) await Promise.allSettled(scope.sideWrites.splice(0));
	}
	if (!scope.captured) throw new Error(`vinext response-store regeneration did not rewrite data key ${key}`);
	return scope.captured;
}
function readCacheControlField(context, field) {
	const cacheControl = context?.cacheControl;
	const value = cacheControl && typeof cacheControl === "object" ? Reflect.get(cacheControl, field) : context?.[field];
	return typeof value === "number" || field === "revalidate" && value === false ? value : void 0;
}
async function digest(value) {
	const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return Buffer.from(bytes).toString("hex");
}
async function cacheRequest(key, path = DATA_ENTRY_PATH) {
	return new Request(`https://vinext-data-cache.invalid/${path}/${await digest(key)}`);
}
function readStringArrayField(context, field) {
	const value = context?.[field];
	return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}
function serialize(entry) {
	return JSON.stringify(entry, (_key, value) => value instanceof ArrayBuffer ? { [ARRAY_BUFFER_MARKER]: Buffer.from(value).toString("base64") } : value);
}
function deserialize(value) {
	let entry;
	try {
		entry = JSON.parse(value, (_key, item) => {
			if (item && typeof item === "object" && typeof Reflect.get(item, ARRAY_BUFFER_MARKER) === "string") {
				const bytes = Buffer.from(Reflect.get(item, ARRAY_BUFFER_MARKER), "base64");
				return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
			}
			return item;
		});
	} catch {
		return null;
	}
	if (!entry || typeof entry !== "object" || typeof Reflect.get(entry, "lastModified") !== "number") return null;
	const cachedValue = Reflect.get(entry, "value");
	if (cachedValue !== null && (!cachedValue || typeof cachedValue !== "object" || typeof Reflect.get(cachedValue, "kind") !== "string")) return null;
	return entry;
}
function cachePolicy(revalidate, expire) {
	if (revalidate === false || revalidate === void 0) return `public, max-age=${expire === void 0 ? CACHE_MAX_AGE_SECONDS : Math.max(1, Math.ceil(expire))}`;
	const maxAge = revalidate > 0 ? Math.max(1, Math.floor(revalidate)) : 0;
	return `public, max-age=${maxAge}, stale-while-revalidate=${expire === void 0 ? CACHE_MAX_AGE_SECONDS : Math.max(0, Math.ceil(expire) - maxAge)}`;
}
var WorkersResponseStoreCacheHandler = class {
	store;
	tagExpirations = cacheForRequest(() => /* @__PURE__ */ new Map());
	/** The revision behind each entry returned stale by the Store, for the write refreshing it. */
	staleRevisions = /* @__PURE__ */ new WeakMap();
	constructor(store = responseStore) {
		this.store = store;
		if (!store) throw new Error("[vinext] The Workers Response Store adapter must run through its generated Cloudflare worker entry.");
	}
	async get(key, context) {
		if (regenerationStorage.getStore()?.targetKey === key) return null;
		const request = await cacheRequest(key);
		try {
			const response = await this.store.fetch(request);
			if (!response.ok) {
				response.body?.cancel().catch(() => {});
				if (response.status === 404 && response.headers.get("X-Workers-Response-Store") === "MISS") return null;
				throw new Error(`Workers Response Store returned ${response.status}`);
			}
			const softTags = [...new Set(readStringArrayField(context, "softTags").map(encodeCloudflareCacheTag))].sort();
			const getTagExpiration = () => {
				const key = softTags.join(",");
				const expirations = this.tagExpirations();
				let expiration = expirations.get(key);
				if (!expiration) {
					expiration = Promise.resolve().then(() => this.store.getTagExpiration(softTags));
					expirations.set(key, expiration);
					expiration.catch(() => {
						if (expirations.get(key) === expiration) expirations.delete(key);
					});
				}
				return expiration;
			};
			const storeStatus = response.headers.get("X-Workers-Response-Store");
			const body = response.text();
			const eagerExpiration = softTags.length && (storeStatus === "BLOB-FRESH" || storeStatus === "BLOB-STALE") ? getTagExpiration().then((value) => ({ value }), (error) => ({ error })) : void 0;
			const entry = deserialize(await body);
			if (!entry) {
				await this.store.purge({ pathPrefixes: [new URL(request.url).pathname] });
				return null;
			}
			let tagExpiration;
			if (softTags.length) {
				const expiration = eagerExpiration ? await eagerExpiration : { value: await getTagExpiration() };
				if ("error" in expiration) throw expiration.error;
				if (expiration.value >= entry.lastModified) return null;
				tagExpiration = {
					tags: softTags,
					expiration: expiration.value
				};
			}
			const age = Date.now() - entry.lastModified;
			const requestedRevalidate = readCacheControlField(context, "revalidate");
			const storedRevalidate = entry.cacheControl?.revalidate;
			const requestedStale = typeof requestedRevalidate === "number" && requestedRevalidate > 0 && age > requestedRevalidate * 1e3;
			let cacheState;
			if (response.headers.get(REPLAYABLE_HEADER) === "1") {
				if (requestedStale && storeStatus !== "BLOB-STALE") cacheState = "stale";
			} else if (typeof entry.cacheControl?.expire === "number" && age > entry.cacheControl.expire * 1e3) cacheState = "expired";
			else if (storeStatus === "BLOB-STALE" || requestedStale && typeof requestedRevalidate === "number" && (typeof storedRevalidate !== "number" || requestedRevalidate < storedRevalidate) || typeof storedRevalidate === "number" && storedRevalidate > 0 && age > storedRevalidate * 1e3 + STALE_FRESH_HIT_GRACE_MS) cacheState = "stale";
			const value = {
				lastModified: entry.lastModified,
				value: entry.value,
				...cacheState ? { cacheState } : {},
				...entry.cacheControl ? { cacheControl: entry.cacheControl } : {}
			};
			const revision = Number(response.headers.get("X-Workers-Response-Store-Revision"));
			if (cacheState && storeStatus === "BLOB-STALE" && Number.isSafeInteger(revision) && revision > 0) this.staleRevisions.set(value, {
				revision,
				...tagExpiration ? { tagExpiration } : {}
			});
			return value;
		} catch (error) {
			console.error(JSON.stringify({
				message: "Vinext response-store data lookup failed; treating as a cache miss",
				error: error instanceof Error ? error.message : String(error)
			}));
			return null;
		}
	}
	set(key, value, context) {
		const write = this.write(key, value, context);
		regenerationStorage.getStore()?.sideWrites.push(write);
		return write;
	}
	async write(key, value, context) {
		let revalidate = readCacheControlField(context, "revalidate");
		if (value && "revalidate" in value) revalidate = value.revalidate;
		if (revalidate === 0) return;
		if (typeof revalidate === "number" && !Number.isFinite(revalidate)) revalidate = false;
		const rawExpire = readCacheControlField(context, "expire");
		const expire = typeof rawExpire === "number" && Number.isFinite(rawExpire) ? rawExpire : void 0;
		const rawStale = readCacheControlField(context, "stale");
		const stale = typeof rawStale === "number" && Number.isFinite(rawStale) ? rawStale : void 0;
		const cacheControl = typeof revalidate === "number" || revalidate === false ? {
			revalidate,
			...typeof expire === "number" ? { expire } : {},
			...typeof stale === "number" ? { stale } : {}
		} : void 0;
		const tags = /* @__PURE__ */ new Set();
		if (value && "tags" in value && Array.isArray(value.tags)) for (const tag of value.tags) tags.add(tag);
		if (Array.isArray(context?.tags)) {
			for (const tag of context.tags) if (typeof tag === "string") tags.add(tag);
		}
		const tagHeader = [...tags].map(encodeCloudflareCacheTag).join(",");
		if (tagHeader.length > MAX_CACHE_TAG_HEADER_BYTES) throw new Error("Workers Response Store cache tags exceed the Workers Cache header limit");
		const invocation = invocationStorage.getStore();
		const cacheFunctionInvocation = context?.cacheFunctionInvocation;
		const revalidator = cacheFunctionInvocation && typeof cacheFunctionInvocation === "object" && typeof Reflect.get(cacheFunctionInvocation, "referenceId") === "string" && typeof Reflect.get(cacheFunctionInvocation, "encryptedArgs") === "string" ? {
			id: CACHE_FUNCTION_REVALIDATOR_ID,
			args: [key, JSON.stringify(cacheFunctionInvocation)]
		} : invocation?.replayable ? {
			id: DATA_REVALIDATOR_ID,
			args: [key, invocation.serialized]
		} : void 0;
		const lastModified = readCacheTimestamp(context, Date.now());
		const response = new Response(serialize({
			...cacheControl ? { cacheControl } : {},
			lastModified,
			value
		}), { headers: {
			...lastModified === context?.timestamp ? { [GENERATED_AT_HEADER]: String(lastModified) } : {},
			"Cache-Control": cachePolicy(revalidate, expire),
			...tagHeader ? { "Cache-Tag": tagHeader } : {},
			"Content-Type": "application/json",
			...revalidator ? { [REPLAYABLE_HEADER]: "1" } : {}
		} });
		const regeneration = regenerationStorage.getStore();
		if (regeneration?.targetKey === key) {
			regeneration.captured = response;
			return;
		}
		if (regeneration && !revalidator) return;
		const staleEntry = context?.staleEntry;
		const replaces = staleEntry && typeof staleEntry === "object" ? this.staleRevisions.get(staleEntry) : void 0;
		await this.store.put(await cacheRequest(key), response, {
			...revalidator ? { revalidator } : {},
			...revalidator?.id !== "vinext:cache-function" ? { expiryBehavior: "miss" } : {},
			coalesce: true,
			purgeExisting: true,
			...replaces ? {
				replacesRevision: replaces.revision,
				...replaces.tagExpiration ? { replacesTagExpiration: replaces.tagExpiration } : {}
			} : {}
		});
	}
	async revalidateTag(tags, durations) {
		const encodedTags = (Array.isArray(tags) ? tags : [tags]).map(encodeCloudflareCacheTag);
		if (!encodedTags.length) return;
		if (isStaleTagInvalidation(durations)) await this.store.invalidate({
			tags: encodedTags,
			...durations?.expire === void 0 ? {} : { expire: durations.expire }
		});
		else await this.store.purge({ tags: encodedTags });
	}
};
function createResponseStoreDataCacheAdapter() {
	return new WorkersResponseStoreCacheHandler();
}
//#endregion
export { CACHE_FUNCTION_REVALIDATOR_ID, DATA_REVALIDATOR_ID, WorkersResponseStoreCacheHandler, captureResponseStoreAppPageDocument, captureResponseStoreDataRegeneration, captureResponseStoreRscData, createResponseStoreDataCacheAdapter as default, deferResponseStoreAdmission, deferResponseStoreNotModified, runWithResponseStoreInvocation, setResponseStore, trackResponseStoreRegenerationWork };
