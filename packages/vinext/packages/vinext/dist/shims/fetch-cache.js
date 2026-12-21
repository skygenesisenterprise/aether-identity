import { isInsideUnifiedScope, runWithUnifiedStateMutation } from "./unified-request-context.js";
import { getRequestExecutionContext } from "./request-context.js";
import { getDataCacheHandler } from "./cache-handler.js";
import { encodeCacheTags } from "../utils/encode-cache-tag.js";
import { sha256Hex } from "../utils/hash.js";
import { traceAppFetch } from "../server/app-fetch-tracing.js";
import { addCollectedRequestTags, fallbackFetchCacheState, fetchCacheAls, getCurrentFetchSoftTags, getFetchCacheState, resetFallbackFetchCacheState, runWithDetachedFetchObservations } from "./fetch-cache-state.js";
import { isInsideAnyCacheScope, markDynamicUsage } from "./internal/headers-state.js";
import { getHeadersContext, isDraftModeEnabled } from "./headers.js";
import { _hasPendingRevalidatedTag, _isOnDemandRevalidate, _setRequestScopedCacheLife } from "./cache-request-state.js";
import { Buffer } from "node:buffer";
//#region src/shims/fetch-cache.ts
/**
* Extended fetch() with Next.js caching semantics.
*
* Patches `globalThis.fetch` during server rendering to support:
*
*   fetch(url, { next: { revalidate: 60, tags: ['posts'] } })
*   fetch(url, { cache: 'force-cache' })
*   fetch(url, { cache: 'no-store' })
*
* Cached responses are stored via the pluggable CacheHandler, so
* revalidateTag() and revalidatePath() invalidate fetch-level caches.
*
* Usage (in server entry):
*   import { withFetchCache, cleanupFetchCache } from './fetch-cache';
*   const cleanup = withFetchCache();
*   try { ... render ... } finally { cleanup(); }
*
* Or use the async helper:
*   await runWithFetchCache(async () => { ... render ... });
*/
/**
* Headers excluded from the cache key. These are W3C trace context headers
* that can break request caching and deduplication.
* All other headers ARE included in the cache key, matching Next.js behavior.
*/
const HEADER_BLOCKLIST = ["traceparent", "tracestate"];
const CACHE_KEY_PREFIX = "v8";
const MAX_CACHE_KEY_BODY_BYTES = 1048576;
const ONE_YEAR_SECONDS = 31536e3;
var BodyTooLargeForCacheKeyError = class extends Error {
	constructor() {
		super("Fetch body too large for cache key generation");
	}
};
var SkipCacheKeyGenerationError = class extends Error {
	constructor() {
		super("Fetch body could not be serialized for cache key generation");
	}
};
/**
* Collect all headers from the request, excluding the blocklist.
* RequestInit headers replace a Request input's headers rather than merging
* with them, matching the Request constructor's normalization behavior.
*/
function collectHeaders(input, init) {
	const headers = getEffectiveRequestHeaders(input, init);
	const collected = Object.fromEntries(headers.entries());
	for (const blocked of HEADER_BLOCKLIST) delete collected[blocked];
	return collected;
}
function getEffectiveRequestHeaders(input, init) {
	return init?.headers !== void 0 ? new Headers(init.headers) : input instanceof Request ? input.headers : new Headers();
}
/**
* Check whether a fetch request carries any per-user auth headers.
* Used for the safety bypass (skip caching when auth headers are present
* without an explicit cache opt-in).
*/
const AUTH_HEADERS = [
	"authorization",
	"cookie",
	"x-api-key"
];
function hasAuthHeaders(input, init) {
	const headers = collectHeaders(input, init);
	return AUTH_HEADERS.some((name) => name in headers);
}
/**
* Workers' `cf.resolveOverride` sends the request to a different origin
* without changing the URL or headers, so it must be part of the fetch cache
* and dedupe keys. Other `cf` properties only tune Cloudflare's edge cache or
* optimize the same resource, so they stay out of the keys. Next.js has no
* equivalent because it never runs on Workers.
*/
function getResolveOverride(input, init) {
	const initCf = init?.cf;
	return (initCf !== void 0 ? initCf : input instanceof Request ? input.cf : void 0)?.resolveOverride ?? null;
}
const BYTE_HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, "0"));
function encodeBodyBytes(bytes) {
	let encoded = "bytes:";
	for (const byte of bytes) encoded += BYTE_HEX[byte];
	return encoded;
}
function concatBodyBytes(chunks) {
	const length = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
	const bytes = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}
async function serializeFormData(formData, pushBodyChunk, getTotalBodyBytes) {
	const encoder = new TextEncoder();
	for (const [key, val] of formData.entries()) {
		if (typeof val === "string") {
			pushBodyChunk(JSON.stringify([key, {
				kind: "string",
				value: val
			}]));
			continue;
		}
		const metadataLowerBound = encoder.encode(key).byteLength + encoder.encode(val.name).byteLength + encoder.encode(val.type).byteLength;
		if (getTotalBodyBytes() + val.size + metadataLowerBound > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		const metadata = JSON.stringify([key, {
			kind: "file",
			name: val.name,
			type: val.type,
			value: "bytes:"
		}]);
		const metadataByteLength = encoder.encode(metadata).byteLength;
		if (getTotalBodyBytes() + val.size + metadataByteLength > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		const bytes = new Uint8Array(await val.arrayBuffer());
		pushBodyChunk(JSON.stringify([key, {
			kind: "file",
			name: val.name,
			type: val.type,
			value: encodeBodyBytes(bytes)
		}]), bytes.byteLength + metadataByteLength);
	}
}
function getParsedFormContentType(contentType) {
	const mediaType = contentType?.split(";")[0]?.trim().toLowerCase();
	if (mediaType === "multipart/form-data" || mediaType === "application/x-www-form-urlencoded") return mediaType;
}
function stripMultipartBoundary(contentType) {
	const [type, ...params] = contentType.split(";");
	const keptParams = params.map((param) => param.trim()).filter(Boolean).filter((param) => !/^boundary\s*=/i.test(param));
	const normalizedType = type.trim().toLowerCase();
	return keptParams.length > 0 ? `${normalizedType}; ${keptParams.join("; ")}` : normalizedType;
}
const NORMALIZED_FETCH_METHODS = /* @__PURE__ */ new Set([
	"DELETE",
	"GET",
	"HEAD",
	"OPTIONS",
	"POST",
	"PUT"
]);
function normalizeFetchMethod(method) {
	const upperMethod = method.toUpperCase();
	return NORMALIZED_FETCH_METHODS.has(upperMethod) ? upperMethod : method;
}
function getIntrinsic(prototype, key) {
	const getter = Object.getOwnPropertyDescriptor(prototype, key)?.get;
	if (!getter) throw new Error(`Missing intrinsic getter: ${String(key)}`);
	return (target) => Reflect.apply(getter, target, []);
}
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const getTypedArrayTag = getIntrinsic(typedArrayPrototype, Symbol.toStringTag);
const getTypedArrayBuffer = getIntrinsic(typedArrayPrototype, "buffer");
const getTypedArrayByteOffset = getIntrinsic(typedArrayPrototype, "byteOffset");
const getTypedArrayByteLength = getIntrinsic(typedArrayPrototype, "byteLength");
const getDataViewBuffer = getIntrinsic(DataView.prototype, "buffer");
const getDataViewByteOffset = getIntrinsic(DataView.prototype, "byteOffset");
const getDataViewByteLength = getIntrinsic(DataView.prototype, "byteLength");
const getArrayBufferByteLength = getIntrinsic(ArrayBuffer.prototype, "byteLength");
function isArrayBuffer(value) {
	if (!(value instanceof ArrayBuffer)) return false;
	try {
		getArrayBufferByteLength(value);
		return true;
	} catch {
		return false;
	}
}
/**
* The bytes sent for a binary body chunk: the bytes an ArrayBuffer holds, or
* those a typed array or DataView covers. Undefined for any other chunk.
*/
function getBinaryChunkBytes(value) {
	if (ArrayBuffer.isView(value)) {
		if (getTypedArrayTag(value) !== void 0) return new Uint8Array(getTypedArrayBuffer(value), getTypedArrayByteOffset(value), getTypedArrayByteLength(value));
		return new Uint8Array(getDataViewBuffer(value), getDataViewByteOffset(value), getDataViewByteLength(value));
	}
	if (isArrayBuffer(value)) return new Uint8Array(value);
}
async function readRequestBodyChunksWithinLimit(request, effectiveHeaders) {
	const contentLengthHeader = effectiveHeaders.get("content-length");
	if (contentLengthHeader) {
		const contentLength = Number(contentLengthHeader);
		if (Number.isFinite(contentLength) && contentLength > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
	}
	const requestClone = request.clone();
	const contentType = effectiveHeaders.get("content-type") ?? void 0;
	const reader = requestClone.body?.getReader();
	if (!reader) return {
		chunks: [],
		contentType
	};
	const chunks = [];
	let totalBodyBytes = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			const bytes = getBinaryChunkBytes(value);
			if (!bytes) throw new SkipCacheKeyGenerationError();
			totalBodyBytes += bytes.byteLength;
			if (totalBodyBytes > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
			chunks.push(bytes);
		}
	} catch (err) {
		reader.cancel().catch(() => {});
		throw err;
	}
	return {
		chunks,
		contentType
	};
}
const builtBodyRequests = /* @__PURE__ */ new WeakSet();
/**
* Whether serializeBody keys this init body type itself. Only genuine
* instances count, so an array (which has keys()) or a Response (which has
* arrayBuffer()) is sent however the runtime sends it.
*/
function isKeyableInitBody(body) {
	return typeof body === "string" || body instanceof ArrayBuffer || ArrayBuffer.isView(body) || body instanceof URLSearchParams || body instanceof ReadableStream || body instanceof FormData || body instanceof Blob;
}
/**
* Copy a cacheable fetch's request when fetch is called, as fetch itself does.
* Its cache key is built, and it is sent, only after awaits. A URL, headers,
* body or `cf` the caller changes in the meantime must reach neither: the
* request would be sent with values its key doesn't hold, and its response
* cached for the values the key does hold. A stream body is read after the
* call, as fetch reads it, and sent as the bytes its key is built from.
*/
function snapshotFetchRequest(input, init) {
	const snapshotInit = { ...init };
	const headers = snapshotInit.headers !== void 0 ? snapshotInit.headers : input instanceof Request ? input.headers : void 0;
	if (headers !== void 0) snapshotInit.headers = new Headers(headers);
	const cf = snapshotInit.cf !== void 0 ? snapshotInit.cf : input instanceof Request ? input.cf : void 0;
	if (cf !== null && typeof cf === "object") snapshotInit.cf = snapshotCf(cf);
	if (snapshotInit.body !== void 0 && snapshotInit.body !== null) snapshotInit.body = snapshotBody(snapshotInit.body);
	return {
		input: input instanceof Request ? input : String(input),
		init: snapshotInit
	};
}
function snapshotCf(cf) {
	try {
		return JSON.parse(JSON.stringify(cf));
	} catch {
		return cf;
	}
}
function snapshotBody(body) {
	const bytes = getBinaryChunkBytes(body);
	if (bytes) return bytes.slice();
	if (body instanceof URLSearchParams) return new URLSearchParams(body);
	if (body instanceof FormData) {
		const formData = new FormData();
		for (const [name, value] of body) formData.append(name, typeof value === "string" ? value : snapshotBlob(value));
		return formData;
	}
	if (body instanceof Blob) return snapshotBlob(body);
	return body;
}
function snapshotBlob(blob) {
	if (blob instanceof File) return new File([blob], blob.name, {
		type: blob.type,
		lastModified: blob.lastModified
	});
	return new Blob([blob], { type: blob.type });
}
/**
* Serialize request body into string chunks for cache key inclusion.
* Handles all body types: string, Uint8Array, ReadableStream, FormData, Blob,
* and Request object bodies.
* Returns the serialized body chunks and optionally stashes the original body
* on init as `_ogBody` so it can still be used after stream consumption.
*/
async function serializeBody(input, init) {
	if (!(init?.body !== void 0 && init.body !== null) && !(input instanceof Request && input.body)) return { bodyChunks: [] };
	const bodyChunks = [];
	const encoder = new TextEncoder();
	let totalBodyBytes = 0;
	let canonicalizedContentType;
	let defaultContentType;
	let bodyMetadata = "body-present";
	const hasEffectiveContentType = getEffectiveRequestHeaders(input, init).has("content-type");
	const pushBodyChunk = (chunk, byteLength = encoder.encode(chunk).byteLength) => {
		totalBodyBytes += byteLength;
		if (totalBodyBytes > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		bodyChunks.push(chunk);
	};
	const pushBodyBytes = (bytes) => {
		pushBodyChunk(encodeBodyBytes(bytes), bytes.byteLength);
	};
	const getTotalBodyBytes = () => totalBodyBytes;
	const directBodyBytes = getBinaryChunkBytes(init?.body);
	if (init?.body && directBodyBytes) {
		const bytes = directBodyBytes;
		if (bytes.byteLength > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		pushBodyBytes(bytes);
		init._ogBody = init.body;
	} else if (init?.body && typeof init.body.getReader === "function") {
		const [bodyForHashing, bodyForFetch] = init.body.tee();
		init._ogBody = bodyForFetch;
		const reader = bodyForHashing.getReader();
		const chunks = [];
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				const bytes = typeof value === "string" ? encoder.encode(value) : getBinaryChunkBytes(value);
				if (!bytes) throw new SkipCacheKeyGenerationError();
				totalBodyBytes += bytes.byteLength;
				if (totalBodyBytes > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
				chunks.push(bytes);
			}
			const bytes = concatBodyBytes(chunks);
			bodyChunks.push(encodeBodyBytes(bytes));
			init._ogBody = bytes;
			bodyForFetch.cancel().catch(() => {});
		} catch (err) {
			reader.cancel().catch(() => {});
			if (err instanceof BodyTooLargeForCacheKeyError) throw err;
			throw new SkipCacheKeyGenerationError();
		}
	} else if (init?.body instanceof URLSearchParams) {
		init._ogBody = init.body;
		pushBodyBytes(encoder.encode(init.body.toString()));
		if (!hasEffectiveContentType) defaultContentType = "application/x-www-form-urlencoded;charset=UTF-8";
	} else if (init?.body && typeof init.body.keys === "function") {
		const formData = init.body;
		init._ogBody = init.body;
		await serializeFormData(formData, pushBodyChunk, getTotalBodyBytes);
		if (!hasEffectiveContentType) {
			defaultContentType = "multipart/form-data";
			bodyMetadata = "body-present;valid-multipart-boundary";
		}
	} else if (init?.body && typeof init.body.arrayBuffer === "function") {
		const blob = init.body;
		if (blob.size > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		const arrayBuffer = await blob.arrayBuffer();
		pushBodyBytes(new Uint8Array(arrayBuffer));
		init._ogBody = new Blob([arrayBuffer], { type: blob.type });
		if (!hasEffectiveContentType) defaultContentType = blob.type || void 0;
	} else if (typeof init?.body === "string") {
		if (init.body.length > MAX_CACHE_KEY_BODY_BYTES) throw new BodyTooLargeForCacheKeyError();
		pushBodyBytes(encoder.encode(init.body));
		init._ogBody = init.body;
		if (!hasEffectiveContentType) defaultContentType = "text/plain;charset=UTF-8";
	} else if (input instanceof Request && input.body) {
		let chunks;
		let contentType;
		try {
			({chunks, contentType} = await readRequestBodyChunksWithinLimit(input, getEffectiveRequestHeaders(input, init)));
		} catch (err) {
			if (err instanceof BodyTooLargeForCacheKeyError) throw err;
			throw new SkipCacheKeyGenerationError();
		}
		if (init) init._ogBody = concatBodyBytes(chunks);
		const formContentType = builtBodyRequests.has(input) ? void 0 : getParsedFormContentType(contentType);
		if (formContentType) try {
			await serializeFormData(await new Request(input.url, {
				method: input.method,
				headers: contentType ? { "content-type": contentType } : void 0,
				body: new Blob(chunks)
			}).formData(), pushBodyChunk, getTotalBodyBytes);
			canonicalizedContentType = formContentType === "multipart/form-data" && contentType ? stripMultipartBoundary(contentType) : void 0;
			bodyMetadata = formContentType === "multipart/form-data" ? "body-present;valid-multipart-boundary" : "body-present";
			return {
				bodyChunks,
				canonicalizedContentType,
				bodyMetadata
			};
		} catch (err) {
			if (err instanceof BodyTooLargeForCacheKeyError) throw err;
			throw new SkipCacheKeyGenerationError();
		}
		pushBodyBytes(concatBodyBytes(chunks));
	}
	return {
		bodyChunks,
		canonicalizedContentType,
		defaultContentType,
		bodyMetadata
	};
}
/**
* Generate a deterministic cache key from a fetch request.
*
* Matches Next.js behavior: the key is a SHA-256 hash of a JSON array
* containing URL, method, all headers (minus blocklist), all RequestInit
* options, and the serialized body.
*/
async function buildFetchCacheKey(input, init) {
	let url;
	const inputRequest = input instanceof Request ? input : void 0;
	if (typeof input === "string") url = new Request(input).url;
	else if (input instanceof URL) url = new Request(input).url;
	else url = input.url;
	const method = normalizeFetchMethod(init?.method ?? inputRequest?.method ?? "GET");
	const headers = collectHeaders(input, init);
	const { bodyChunks, canonicalizedContentType, defaultContentType, bodyMetadata } = await serializeBody(input, init);
	if (canonicalizedContentType) headers["content-type"] = canonicalizedContentType;
	else if (defaultContentType && headers["content-type"] === void 0) headers["content-type"] = defaultContentType;
	const cacheString = JSON.stringify([
		CACHE_KEY_PREFIX,
		url,
		method,
		headers,
		init?.mode ?? inputRequest?.mode ?? "cors",
		init?.redirect ?? inputRequest?.redirect ?? "follow",
		init?.credentials ?? inputRequest?.credentials ?? "same-origin",
		init?.referrer ?? inputRequest?.referrer ?? "about:client",
		init?.referrerPolicy ?? inputRequest?.referrerPolicy ?? "",
		init?.integrity ?? inputRequest?.integrity ?? "",
		init?.cache ?? inputRequest?.cache ?? "default",
		bodyChunks,
		bodyMetadata,
		getResolveOverride(input, init)
	]);
	return sha256Hex(cacheString);
}
const _PENDING_KEY = Symbol.for("vinext.fetchCache.pendingRefetches");
const _gPending = globalThis;
const pendingRefetches = _gPending[_PENDING_KEY] ??= /* @__PURE__ */ new Map();
const DEDUP_TIMEOUT_MS = 6e4;
/** @internal Reset dedup state — exposed for test isolation only. */
function _resetPendingRefetches() {
	pendingRefetches.clear();
}
const _ORIG_FETCH_KEY = Symbol.for("vinext.fetchCache.originalFetch");
const _gFetch = globalThis;
const originalFetch = _gFetch[_ORIG_FETCH_KEY] ??= globalThis.fetch;
const _noop = () => {};
let _responseBodyRegistry;
if (globalThis.FinalizationRegistry) _responseBodyRegistry = new FinalizationRegistry((weakRef) => {
	const stream = weakRef.deref();
	if (stream && !stream.locked) stream.cancel("Response object has been garbage collected").then(_noop, _noop);
});
function getFetchObservationUrl(input) {
	return typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
}
function addDynamicFetchObservation(input) {
	getFetchCacheState().dynamicFetchUrls.add(getFetchObservationUrl(input));
}
function recordDynamicFetchObservation(input) {
	if (isInsideAnyCacheScope()) return;
	addDynamicFetchObservation(input);
}
function markUncachedFetchForPageOutput(input) {
	if (isInsideAnyCacheScope()) return;
	addDynamicFetchObservation(input);
	if (getHeadersContext()?.forceStatic !== true) getFetchCacheState().currentFetchRevalidate = 0;
	markDynamicUsage();
}
function recordFiniteFetchRevalidate(revalidateSeconds) {
	if (Number.isFinite(revalidateSeconds) && revalidateSeconds > 0) _setRequestScopedCacheLife({ revalidate: revalidateSeconds });
}
function lowerCurrentFetchRevalidate(revalidateSeconds) {
	const state = getFetchCacheState();
	if (state.currentFetchRevalidate === null || revalidateSeconds < state.currentFetchRevalidate) state.currentFetchRevalidate = revalidateSeconds;
}
function shouldRefreshStaleFetchInForeground() {
	return getFetchCacheState().refreshStaleFetchesInForeground;
}
async function buildFetchCacheValue(response, tags, revalidateSeconds, options) {
	if (response.status !== 200) return null;
	const responseForCache = options?.cloneForReturn === false ? response : response.clone();
	const body = Buffer.from(await responseForCache.arrayBuffer()).toString("base64");
	const headers = {};
	responseForCache.headers.forEach((v, k) => {
		if (k.toLowerCase() === "set-cookie") return;
		headers[k] = v;
	});
	return {
		kind: "FETCH",
		data: {
			headers,
			body,
			url: response.url,
			status: responseForCache.status
		},
		tags,
		revalidate: revalidateSeconds
	};
}
async function writeFetchCacheResponse(handler, cacheKey, response, tags, revalidateSeconds, options) {
	const cacheValue = await buildFetchCacheValue(response, tags, revalidateSeconds, options);
	if (!cacheValue) return;
	await handler.set(cacheKey, cacheValue, {
		fetchCache: true,
		tags,
		revalidate: revalidateSeconds,
		...options?.staleEntry ? { staleEntry: options.staleEntry } : {}
	});
}
async function lowerFetchCacheRevalidateIfNeeded(handler, cacheKey, cachedValue, tags, revalidateSeconds) {
	if (!Number.isFinite(revalidateSeconds) || revalidateSeconds <= 0 || typeof cachedValue.revalidate !== "number" || cachedValue.revalidate <= revalidateSeconds) return;
	const mergedTags = Array.from(/* @__PURE__ */ new Set([...cachedValue.tags ?? [], ...tags]));
	const updatedValue = {
		...cachedValue,
		tags: mergedTags,
		revalidate: revalidateSeconds
	};
	await handler.set(cacheKey, updatedValue, {
		fetchCache: true,
		tags: mergedTags,
		revalidate: revalidateSeconds
	});
}
function peekDynamicFetchObservations() {
	return [...getFetchCacheState().dynamicFetchUrls].sort();
}
function consumeDynamicFetchObservations() {
	const state = getFetchCacheState();
	const observed = [...state.dynamicFetchUrls].sort();
	state.dynamicFetchUrls = /* @__PURE__ */ new Set();
	return observed;
}
/**
* Get tags collected during the current render pass.
* Useful for associating page-level cache entries with all the
* fetch tags used during rendering.
*/
function getCollectedFetchTags() {
	return [...getFetchCacheState().currentRequestTags];
}
/**
* Set path-derived implicit tags for fetch cache reads in the current render.
*
* These are intentionally not persisted on fetch entries. They mirror Next.js
* `softTags`: `revalidatePath()` should make a fetch miss while rendering the
* affected route, without permanently coupling a shared fetch entry to one path.
*/
function setCurrentFetchSoftTags(tags) {
	getFetchCacheState().currentFetchSoftTags = [...tags];
}
function setCurrentFetchCacheMode(mode) {
	getFetchCacheState().currentFetchCacheMode = mode;
}
function setCurrentFetchRevalidate(revalidate) {
	getFetchCacheState().currentFetchRevalidate = revalidate;
}
function setCurrentForceDynamicFetchDefault(enabled) {
	getFetchCacheState().currentForceDynamicFetchDefault = enabled;
}
/** Mark the current Pages Router render as a preview/draft render. */
function setCurrentFetchDraftMode(enabled) {
	getFetchCacheState().isDraftMode = enabled;
}
function setRefreshStaleFetchesInForeground(enabled) {
	getFetchCacheState().refreshStaleFetchesInForeground = enabled;
}
function isNoStoreFetch(cacheDirective, nextOpts) {
	return cacheDirective === "no-store" || cacheDirective === "no-cache" || nextOpts?.revalidate === 0;
}
function isCacheableFetch(cacheDirective, nextOpts) {
	return cacheDirective === "force-cache" || nextOpts?.revalidate === false || typeof nextOpts?.revalidate === "number" && nextOpts.revalidate > 0;
}
function hasExplicitRevalidateValue(nextOpts) {
	return nextOpts?.revalidate !== void 0;
}
function isFalsyRevalidate(nextOpts) {
	return !nextOpts?.revalidate;
}
function resolveSegmentCacheDirective(cacheDirective, nextOpts, mode, forceDynamicFetchDefault) {
	if (forceDynamicFetchDefault && (!mode || mode === "auto") && (cacheDirective === void 0 || cacheDirective === "default") && isFalsyRevalidate(nextOpts)) return "no-store";
	if (!mode || mode === "auto") return cacheDirective;
	switch (mode) {
		case "force-cache": return "force-cache";
		case "force-no-store": return "no-store";
		case "only-cache":
			if (isNoStoreFetch(cacheDirective, nextOpts)) throw new Error("Route segment config `fetchCache = \"only-cache\"` conflicts with no-store fetch.");
			return cacheDirective ?? "force-cache";
		case "only-no-store":
			if (isCacheableFetch(cacheDirective, nextOpts)) throw new Error("Route segment config `fetchCache = \"only-no-store\"` conflicts with cacheable fetch.");
			return cacheDirective ?? "no-store";
		case "default-cache": return cacheDirective ?? (hasExplicitRevalidateValue(nextOpts) ? void 0 : "force-cache");
		case "default-no-store": return cacheDirective ?? (hasExplicitRevalidateValue(nextOpts) ? void 0 : "no-store");
	}
	return cacheDirective;
}
function getFetchCacheDirective(input, init) {
	if (init?.cache !== void 0) return init.cache;
	if (!(input instanceof Request) || input.cache === "default") return;
	return input.cache;
}
function buildFetchDedupeKey(request, resolveOverride) {
	const filteredHeaders = Array.from(request.headers.entries()).filter(([key]) => !HEADER_BLOCKLIST.includes(key.toLowerCase()));
	return JSON.stringify([
		request.method,
		filteredHeaders,
		request.mode,
		request.redirect,
		request.credentials,
		request.referrer,
		request.referrerPolicy,
		request.integrity,
		resolveOverride
	]);
}
function createFetchDedupeCandidate(input, init) {
	if (init?.signal) return null;
	const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
	if (method !== "GET" && method !== "HEAD") return null;
	if (init?.keepalive) return null;
	const request = input instanceof Request && !init ? input : new Request(input, init);
	if (request.method !== "GET" && request.method !== "HEAD" || request.keepalive) return null;
	return {
		url: request.url,
		key: buildFetchDedupeKey(request, getResolveOverride(input, init))
	};
}
function buildDedupeClone(body, source) {
	const cloned = new Response(body, {
		status: source.status,
		statusText: source.statusText,
		headers: new Headers(source.headers)
	});
	Object.defineProperty(cloned, "url", {
		value: source.url,
		configurable: true,
		enumerable: true,
		writable: false
	});
	if (_responseBodyRegistry && cloned.body) _responseBodyRegistry.register(cloned, new WeakRef(cloned.body));
	return cloned;
}
function cloneDedupeResponse(response) {
	if (!response.body) return [buildDedupeClone(null, response), buildDedupeClone(null, response)];
	const [body1, body2] = response.body.tee();
	return [buildDedupeClone(body1, response), buildDedupeClone(body2, response)];
}
function buildCachedFetchResponse(data, input) {
	const response = new Response(Buffer.from(data.body, "base64"), {
		status: data.status ?? 200,
		headers: data.headers
	});
	Object.defineProperty(response, "url", {
		value: data.url ?? getFetchObservationUrl(input),
		configurable: true,
		enumerable: true,
		writable: false
	});
	if (_responseBodyRegistry && response.body) _responseBodyRegistry.register(response, new WeakRef(response.body));
	return response;
}
function dedupeFetch(input, init) {
	const state = getFetchCacheState();
	if (!state.isFetchDedupeActive) return originalFetch(input, init);
	const candidate = createFetchDedupeCandidate(input, init);
	if (!candidate) return originalFetch(input, init);
	const entriesByUrl = state.currentFetchDedupeEntries;
	let entries = entriesByUrl.get(candidate.url);
	if (!entries) {
		entries = [];
		entriesByUrl.set(candidate.url, entries);
	}
	for (const entry of entries) {
		if (entry.key !== candidate.key) continue;
		return entry.promise.then(() => {
			if (!entry.response) throw new Error("[vinext] Missing deduped fetch response");
			const [responseForCaller, responseForFutureCaller] = cloneDedupeResponse(entry.response);
			entry.response = responseForFutureCaller;
			return responseForCaller;
		});
	}
	const promise = originalFetch(input, init);
	const entry = {
		key: candidate.key,
		promise,
		response: null
	};
	entries.push(entry);
	return promise.then((response) => {
		const [responseForCaller, responseForFutureCaller] = cloneDedupeResponse(response);
		entry.response = responseForFutureCaller;
		return responseForCaller;
	}, (err) => {
		const idx = entries.indexOf(entry);
		if (idx !== -1) entries.splice(idx, 1);
		throw err;
	});
}
/**
* Create a patched fetch function with Next.js caching semantics.
*
* The patched fetch:
* 1. Checks `cache` and `next` options to determine caching behavior
* 2. On cache hit, returns the cached response without hitting the network
* 3. On cache miss, fetches from network, stores in cache, returns response
* 4. Respects `next.revalidate` for TTL-based revalidation
* 5. Respects `next.tags` for tag-based invalidation via revalidateTag()
*/
function createPatchedFetch() {
	const patchedFetch = async function patchedFetch(input, init, span) {
		const state = getFetchCacheState();
		if (state.isDraftMode || isDraftModeEnabled()) {
			recordDynamicFetchObservation(input);
			return dedupeFetch(input, init);
		}
		const nextOpts = init?.next;
		const fetchIdx = isInsideUnifiedScope() || fetchCacheAls.getStore() !== void 0 || fallbackFetchCacheState.isFetchDedupeActive ? (state.nextFetchId ?? 1) + 1 : void 0;
		if (fetchIdx !== void 0) state.nextFetchId = fetchIdx;
		const recordFetchOutcome = (response, cacheStatus, cacheReason) => {
			if (fetchIdx !== void 0) span?.setAttributes({
				"next.fetch.idx": fetchIdx,
				"next.fetch.cache_status": cacheStatus,
				"next.fetch.cache_reason": cacheReason
			});
			return response;
		};
		const fetchCacheMode = state.currentFetchCacheMode;
		const cacheDirective = resolveSegmentCacheDirective(getFetchCacheDirective(input, init), nextOpts, fetchCacheMode, state.currentForceDynamicFetchDefault);
		const skipReason = fetchCacheMode === "force-no-store" || fetchCacheMode === "only-no-store" || fetchCacheMode === "default-no-store" ? `fetchCache = ${fetchCacheMode}` : cacheDirective === "no-store" || cacheDirective === "no-cache" ? `cache: ${cacheDirective}` : nextOpts?.revalidate === 0 ? "revalidate: 0" : "auto no cache";
		if (!nextOpts && !cacheDirective) {
			recordDynamicFetchObservation(input);
			return recordFetchOutcome(await dedupeFetch(input, init), "skip", "auto no cache");
		}
		if (cacheDirective === "no-store" || cacheDirective === "no-cache" || nextOpts?.revalidate === 0) {
			const cleanInit = stripNextFromInit(init, cacheDirective);
			markUncachedFetchForPageOutput(input);
			return recordFetchOutcome(await dedupeFetch(input, cleanInit), "skip", skipReason);
		}
		if (!(cacheDirective === "force-cache" || nextOpts?.revalidate === false || typeof nextOpts?.revalidate === "number" && nextOpts.revalidate > 0) && hasAuthHeaders(input, init)) {
			const cleanInit = stripNextFromInit(init, cacheDirective);
			recordDynamicFetchObservation(input);
			return recordFetchOutcome(await dedupeFetch(input, cleanInit), "skip", "auto no cache");
		}
		const tags = encodeCacheTags(nextOpts?.tags ?? []);
		let revalidateSeconds;
		if (cacheDirective === "force-cache") revalidateSeconds = nextOpts?.revalidate && typeof nextOpts.revalidate === "number" ? nextOpts.revalidate : ONE_YEAR_SECONDS;
		else if (nextOpts?.revalidate === false) revalidateSeconds = ONE_YEAR_SECONDS;
		else if (typeof nextOpts?.revalidate === "number" && nextOpts.revalidate > 0) revalidateSeconds = nextOpts.revalidate;
		else if (tags.length > 0) {
			const routeRevalidate = getFetchCacheState().currentFetchRevalidate;
			if (routeRevalidate === 0) {
				const cleanInit = stripNextFromInit(init, cacheDirective);
				markUncachedFetchForPageOutput(input);
				return recordFetchOutcome(await dedupeFetch(input, cleanInit), "skip", "revalidate: 0");
			}
			revalidateSeconds = routeRevalidate === null || routeRevalidate === Infinity ? ONE_YEAR_SECONDS : routeRevalidate;
		} else {
			const cleanInit = stripNextFromInit(init, cacheDirective);
			recordDynamicFetchObservation(input);
			return recordFetchOutcome(await dedupeFetch(input, cleanInit), "skip", "auto no cache");
		}
		const cacheReason = fetchCacheMode === "force-cache" || fetchCacheMode === "default-cache" ? `fetchCache = ${fetchCacheMode}` : `revalidate: ${nextOpts?.revalidate === false || cacheDirective === "force-cache" ? 4294967294 : revalidateSeconds}`;
		if (typeof nextOpts?.revalidate === "number" && nextOpts.revalidate > 0) {
			lowerCurrentFetchRevalidate(nextOpts.revalidate);
			recordFiniteFetchRevalidate(nextOpts.revalidate);
		}
		const reqTags = getFetchCacheState().currentRequestTags;
		if (tags.length > 0) {
			for (const tag of tags) if (!reqTags.includes(tag)) reqTags.push(tag);
		}
		const softTags = getFetchCacheState().currentFetchSoftTags;
		let fetchInit;
		({input, init: fetchInit} = snapshotFetchRequest(input, stripNextFromInit(init, cacheDirective)));
		const initBody = fetchInit.body;
		if (initBody !== void 0 && initBody !== null && !isKeyableInitBody(initBody)) {
			input = new Request(input, fetchInit);
			builtBodyRequests.add(input);
			fetchInit = {};
		}
		let cacheKey;
		try {
			cacheKey = await buildFetchCacheKey(input, fetchInit);
			fetchInit = stripNextFromInit(fetchInit, cacheDirective);
		} catch (err) {
			if (err instanceof BodyTooLargeForCacheKeyError || err instanceof SkipCacheKeyGenerationError) {
				fetchInit = stripNextFromInit(fetchInit, cacheDirective);
				recordDynamicFetchObservation(input);
				return recordFetchOutcome(await dedupeFetch(input, fetchInit), "miss", cacheReason);
			}
			throw err;
		}
		const handler = getDataCacheHandler();
		let mustBypassPendingRevalidation = _hasPendingRevalidatedTag([...tags, ...softTags]);
		let staleEntry;
		try {
			let cached = mustBypassPendingRevalidation || _isOnDemandRevalidate() ? null : await handler.get(cacheKey, {
				kind: "FETCH",
				tags,
				softTags,
				revalidate: revalidateSeconds
			});
			if (cached?.value?.kind === "FETCH" && _hasPendingRevalidatedTag([
				...cached.value.tags ?? [],
				...tags,
				...softTags
			])) {
				mustBypassPendingRevalidation = true;
				cached = null;
			}
			if (cached?.value && cached.value.kind === "FETCH" && cached.cacheState !== "stale") {
				await lowerFetchCacheRevalidateIfNeeded(handler, cacheKey, cached.value, tags, revalidateSeconds).catch((err) => {
					console.error("[vinext] fetch cache write error:", err);
				});
				const cachedData = cached.value.data;
				return recordFetchOutcome(buildCachedFetchResponse(cachedData, input), "hit", cacheReason);
			}
			if (cached?.value && cached.value.kind === "FETCH" && cached.cacheState === "stale") {
				staleEntry = cached;
				if (shouldRefreshStaleFetchInForeground()) {
					const freshResponse = await dedupeFetch(input, fetchInit);
					await writeFetchCacheResponse(handler, cacheKey, freshResponse, tags, revalidateSeconds, { staleEntry: cached }).catch((err) => {
						console.error("[vinext] fetch cache write error:", err);
					});
					return recordFetchOutcome(freshResponse, "miss", cacheReason);
				}
				const staleData = cached.value.data;
				if (!pendingRefetches.has(cacheKey)) {
					const refetchPromise = originalFetch(input, fetchInit).then(async (freshResp) => {
						await writeFetchCacheResponse(handler, cacheKey, freshResp, tags, revalidateSeconds, {
							cloneForReturn: false,
							staleEntry: cached
						});
					}).catch((err) => {
						const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
						console.error(`[vinext] fetch cache background revalidation failed for ${url} (key=${cacheKey.slice(0, 12)}...):`, err);
					}).finally(() => {
						if (pendingRefetches.get(cacheKey) === refetchPromise) pendingRefetches.delete(cacheKey);
						clearTimeout(timeoutId);
					});
					pendingRefetches.set(cacheKey, refetchPromise);
					const timeoutId = setTimeout(() => {
						if (pendingRefetches.get(cacheKey) === refetchPromise) pendingRefetches.delete(cacheKey);
					}, DEDUP_TIMEOUT_MS);
					getRequestExecutionContext()?.waitUntil(refetchPromise);
				}
				return recordFetchOutcome(buildCachedFetchResponse(staleData, input), "hit", cacheReason);
			}
		} catch (cacheErr) {
			console.error("[vinext] fetch cache read error:", cacheErr);
		}
		const response = await (mustBypassPendingRevalidation ? originalFetch(input, fetchInit) : dedupeFetch(input, fetchInit));
		const cacheValue = await buildFetchCacheValue(response, tags, revalidateSeconds);
		if (cacheValue) {
			const write = handler.set(cacheKey, cacheValue, {
				fetchCache: true,
				tags,
				revalidate: revalidateSeconds,
				...staleEntry ? { staleEntry } : {}
			}).catch((err) => {
				console.error("[vinext] fetch cache write error:", err);
			});
			getRequestExecutionContext()?.waitUntil(write);
		}
		return recordFetchOutcome(response, "miss", cacheReason);
	};
	return ((input, init) => {
		if ((init?.next)?.internal === true) return originalFetch(input, init);
		return traceAppFetch(input, init, (span) => patchedFetch(input, init, span));
	});
}
/**
* Strip the `next` property from RequestInit before passing to real fetch.
* The `next` property is not a standard fetch option and would cause warnings
* in some environments.
*/
function stripNextFromInit(init, cacheOverride) {
	if (!init) return cacheOverride === void 0 ? void 0 : { cache: cacheOverride };
	const { next: _next, _ogBody, ...rest } = init;
	if (cacheOverride !== void 0) rest.cache = cacheOverride;
	if (_ogBody !== void 0) rest.body = _ogBody;
	return Object.keys(rest).length > 0 ? rest : void 0;
}
const _PATCH_KEY = Symbol.for("vinext.fetchCache.patchInstalled");
const _g = globalThis;
function _ensurePatchInstalled() {
	if (_g[_PATCH_KEY]) return;
	_g[_PATCH_KEY] = true;
	globalThis.fetch = createPatchedFetch();
}
/**
* Install the patched fetch and reset per-request tag state.
* Returns a cleanup function that clears tags.
*
* @deprecated Prefer `runWithFetchCache()` which uses `AsyncLocalStorage.run()`
* for proper per-request isolation in concurrent environments.
*
* Usage:
*   const cleanup = withFetchCache();
*   try { await render(); } finally { cleanup(); }
*/
function withFetchCache() {
	_ensurePatchInstalled();
	resetFallbackFetchCacheState(true);
	return () => {
		resetFallbackFetchCacheState(false);
	};
}
/**
* Run an async function with patched fetch caching enabled.
* Uses `AsyncLocalStorage.run()` for proper per-request isolation
* of collected fetch tags in concurrent server environments.
*/
async function runWithFetchCache(fn) {
	_ensurePatchInstalled();
	if (isInsideUnifiedScope()) return await runWithUnifiedStateMutation((uCtx) => {
		uCtx.currentRequestTags = [];
		uCtx.currentFetchSoftTags = [];
		uCtx.dynamicFetchUrls = /* @__PURE__ */ new Set();
		uCtx.refreshStaleFetchesInForeground = false;
		uCtx.isFetchDedupeActive = true;
		uCtx.currentFetchDedupeEntries = /* @__PURE__ */ new Map();
		uCtx.nextFetchId = 1;
	}, fn);
	return fetchCacheAls.run({
		currentRequestTags: [],
		currentFetchSoftTags: [],
		currentFetchCacheMode: null,
		currentFetchRevalidate: null,
		currentForceDynamicFetchDefault: false,
		isDraftMode: false,
		dynamicFetchUrls: /* @__PURE__ */ new Set(),
		refreshStaleFetchesInForeground: false,
		isFetchDedupeActive: true,
		currentFetchDedupeEntries: /* @__PURE__ */ new Map(),
		nextFetchId: 1
	}, fn);
}
function runWithFetchDedupe(fn) {
	_ensurePatchInstalled();
	const state = getFetchCacheState();
	if (state.isFetchDedupeActive) return fn();
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((uCtx) => {
		uCtx.isFetchDedupeActive = true;
		uCtx.currentFetchDedupeEntries = /* @__PURE__ */ new Map();
	}, fn);
	return fetchCacheAls.run({
		...state,
		isFetchDedupeActive: true,
		currentFetchDedupeEntries: /* @__PURE__ */ new Map()
	}, fn);
}
/**
* Install the patched fetch without creating a standalone ALS scope.
*
* `runWithFetchCache()` is the standalone helper: it installs the patch and
* creates an isolated per-request tag store. The unified request context owns
* that isolation itself via `currentRequestTags`, so callers inside
* `runWithRequestContext()` only need the process-global fetch monkey-patch.
*/
function ensureFetchPatch() {
	_ensurePatchInstalled();
}
/**
* Get the original (unpatched) fetch function.
* Useful for internal code that should bypass caching.
*/
function getOriginalFetch() {
	return originalFetch;
}
//#endregion
export { _resetPendingRefetches, addCollectedRequestTags, consumeDynamicFetchObservations, ensureFetchPatch, getCollectedFetchTags, getCurrentFetchSoftTags, getOriginalFetch, peekDynamicFetchObservations, runWithDetachedFetchObservations, runWithFetchCache, runWithFetchDedupe, setCurrentFetchCacheMode, setCurrentFetchDraftMode, setCurrentFetchRevalidate, setCurrentFetchSoftTags, setCurrentForceDynamicFetchDefault, setRefreshStaleFetchesInForeground, withFetchCache };
