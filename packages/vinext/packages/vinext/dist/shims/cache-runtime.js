import { getOrCreateAls } from "./internal/als-registry.js";
import { getRequestContext, isInsideUnifiedScope, runWithUnifiedStateMutation } from "./unified-request-context.js";
import { VINEXT_RSC_MARKER_HEADER } from "../server/headers.js";
import { isInsideWorkStoreScope } from "./internal/work-store-scope.js";
import { workUnitAsyncStorage } from "./internal/work-unit-async-storage.js";
import { isRouteCacheabilityProbe, recordRouteCacheabilityProbeBailout } from "./cacheability-classification.js";
import { shareIsolatePromise } from "../server/isolate-shared-promise.js";
import { getDataCacheHandler } from "./cache-handler.js";
import { addCollectedRequestTags, getCurrentFetchSoftTags, runWithDetachedFetchObservations } from "./fetch-cache-state.js";
import { suppressHangingPromiseAbortRejections } from "./internal/make-hanging-promise.js";
import { createPprFallbackShellSuspensePromise, trackPprFallbackShellCacheTask } from "./ppr-fallback-shell.js";
import { createUseCacheAccessError, markDynamicUsage, recordInvalidDynamicUsageError } from "./internal/headers-state.js";
import { isDraftModeEnabled } from "./headers.js";
import { _registerCacheContextAccessor } from "./internal/cache-context-accessor.js";
import { _hasPendingRevalidatedTag, _isOnDemandRevalidate, _setRequestScopedCacheLife, cacheLifeProfiles, runWithDetachedCacheObservations, shouldServeStaleUnstableCacheEntry } from "./cache-request-state.js";
import "./fetch-cache.js";
import { isWellKnownProperty } from "./internal/thenable-well-known-properties.js";
import { getFallbackParamsSnapshot, restoreThenableParams } from "./thenable-params.js";
import { hasUseCacheLayoutMarker, hasUseCachePageMarker, isUseCacheFunctionReference, withoutUseCacheSegmentMarker } from "./internal/app-page-props-cache-key.js";
import { getCurrentRootParams } from "./root-params.js";
import { flightArgumentsKey, restoreFlightReply, snapshotFlightReply } from "./cache-flight-arguments.js";
import { cache } from "react";
//#region src/shims/cache-runtime.ts
/**
* "use cache" runtime
*
* This module provides the runtime for "use cache" directive support.
* Functions marked with "use cache" are transformed by the vinext:use-cache
* Vite plugin to wrap them with `registerCachedFunction()`.
*
* The runtime:
* 1. Generates a cache key from deployment/build ID + function identity + serialized arguments
* 2. Checks the CacheHandler for a cached value
* 3. On HIT: returns the cached value (deserialized via RSC stream)
* 4. On MISS: creates an AsyncLocalStorage context for cacheLife/cacheTag,
*    calls the original function, serializes the result via RSC stream,
*    collects metadata, stores the result
*
* Serialization uses the RSC protocol (renderToReadableStream /
* createFromReadableStream / encodeReply) from @vitejs/plugin-rsc.
* This correctly handles React elements, client references, Promises,
* and all RSC-serializable types — unlike JSON.stringify which silently
* drops $$typeof Symbols and function values.
*
* Cache variants:
* - "use cache"           — shared cache (default profile)
* - "use cache: remote"   — shared cache (explicit)
* - "use cache: private"  — per-request cache (not shared across requests)
*/
const replayableFunctions = /* @__PURE__ */ new WeakMap();
function replayCachedFunction(fn, args) {
	const replay = replayableFunctions.get(fn);
	if (!replay || args.version !== 1) throw new Error("Invalid cache function arguments");
	return replay(args);
}
/** Threshold below which expire is considered "dynamic" (5 minutes in seconds). */
const DYNAMIC_EXPIRE = 300;
/**
* Used purely as `cause` for the nested-dynamic cache error: its captured stack
* points at the inner "use cache" invocation that propagated a dynamic cache
* life up to the outer cache. Constructed eagerly while the caller is still on
* the synchronous stack.
*/
var NestedDynamicUseCacheError = class extends Error {
	constructor() {
		super("This \"use cache\" has a dynamic cache life that was propagated to its parent.");
		this.name = "Nested dynamic \"use cache\"";
	}
};
/**
* Returns the human-readable phrase describing the current context for use in
* nested-dynamic error messages. The throw is gated to fire only during the
* build's prerender phase (`VINEXT_PRERENDER=1`) or development; this phrase
* tells the user which one they're in so the message isn't misleading.
*
* `VINEXT_PRERENDER` takes priority over `NODE_ENV=development`: if the
* prerender flag is set, the user really is prerendering regardless of
* NODE_ENV (this matters for scenarios like a dev-config prerender). Defaults
* to "during prerendering" to match Next.js wording when called from a
* context we don't recognize (the throw also wouldn't fire in that case).
*/
function nestedCacheContextPhrase() {
	if (typeof process === "undefined") return "during prerendering";
	if (process.env.VINEXT_PRERENDER === "1") return "during prerendering";
	if (process.env.NODE_ENV === "development") return "in development";
	return "during prerendering";
}
function getNestedCacheZeroRevalidateErrorMessage() {
	return `A "use cache" with zero \`revalidate\` is nested inside another "use cache" that has no explicit \`cacheLife\`, which is not allowed ${nestedCacheContextPhrase()}. Add \`cacheLife()\` to the outer "use cache" to choose whether it should be prerendered (with non-zero \`revalidate\`) or remain dynamic (with zero \`revalidate\`). Read more: https://nextjs.org/docs/messages/nested-use-cache-no-explicit-cachelife`;
}
function getNestedCacheShortExpireErrorMessage() {
	return `A "use cache" with short \`expire\` (under 5 minutes) is nested inside another "use cache" that has no explicit \`cacheLife\`, which is not allowed ${nestedCacheContextPhrase()}. Add \`cacheLife()\` to the outer "use cache" to choose whether it should be prerendered (with longer \`expire\`) or remain dynamic (with short \`expire\`). Read more: https://nextjs.org/docs/messages/nested-use-cache-no-explicit-cachelife`;
}
const cacheContextStorage = getOrCreateAls("vinext.cacheRuntime.contextAls");
const unstableCacheContextStorage = getOrCreateAls("vinext.unstableCache.als");
_registerCacheContextAccessor(() => cacheContextStorage.getStore() ?? null);
/**
* Get the current cache context. Returns null if not inside a "use cache" function.
*/
function getCacheContext() {
	return cacheContextStorage.getStore() ?? null;
}
function getUseCacheDeploymentIdDefine() {
	try {
		return process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
	} catch (error) {
		if (error instanceof ReferenceError) return void 0;
		throw error;
	}
}
function getUseCacheBuildIdDefine() {
	try {
		return process.env.__VINEXT_BUILD_ID;
	} catch (error) {
		if (error instanceof ReferenceError) return void 0;
		throw error;
	}
}
function getUseCacheKeySeed() {
	return getUseCacheDeploymentIdDefine() || getUseCacheBuildIdDefine();
}
/**
* Build the shared-cache key for a "use cache" function from its build-scoped
* identity and serialized arguments.
*
* This is a logical handler key, not a storage key. Backend-specific adapters
* are responsible for mapping it to their physical key constraints after
* applying any storage prefixes.
*
* Exported for testing.
*/
function buildUseCacheKey(id, keySeed, argsKey) {
	const scopedId = keySeed ? `build:${encodeURIComponent(keySeed)}:${id}` : id;
	return argsKey === void 0 ? `use-cache:${scopedId}` : `use-cache:${scopedId}:${argsKey}`;
}
let _rscModule;
function getRscModule() {
	return _rscModule ??= shareIsolatePromise(import("@vitejs/plugin-rsc/react/rsc"));
}
/** Collect a ReadableStream<Uint8Array> into a single Uint8Array. */
async function collectStream(stream) {
	const reader = stream.getReader();
	const chunks = [];
	let totalLength = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		totalLength += value.length;
	}
	if (chunks.length === 1) return chunks[0];
	const result = new Uint8Array(totalLength);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.length;
	}
	return result;
}
/** Encode a Uint8Array as a base64 string for storage. Uses Node Buffer. */
function uint8ToBase64(bytes) {
	return Buffer.from(bytes).toString("base64");
}
/** Decode a base64 string back to Uint8Array. Uses Node Buffer. */
function base64ToUint8(base64) {
	return new Uint8Array(Buffer.from(base64, "base64"));
}
/** Create a ReadableStream from a Uint8Array. */
function uint8ToStream(bytes) {
	return new ReadableStream({ start(controller) {
		controller.enqueue(bytes);
		controller.close();
	} });
}
async function serializeCacheResult(result, rsc) {
	let serializationError;
	const [returnStream, savedStream] = rsc.renderToReadableStream(result, { onError(error) {
		serializationError ??= { value: error };
	} }).tee();
	try {
		const [deserializedResult, bytes] = await Promise.all([rsc.createFromReadableStream(returnStream, {}, { preserveServerReferences: true }), collectStream(savedStream)]);
		return {
			result: deserializedResult,
			cacheEntry: serializationError ? null : {
				body: uint8ToBase64(bytes),
				headers: { [VINEXT_RSC_MARKER_HEADER]: "1" }
			}
		};
	} catch (error) {
		throw serializationError?.value ?? error;
	}
}
const CACHE_LIFE_FIELDS = [
	"stale",
	"revalidate",
	"expire"
];
/** Per field, the smallest value any config sets. */
function minimumCacheLife(configs) {
	const result = {};
	for (const config of configs) for (const field of CACHE_LIFE_FIELDS) {
		const value = config[field];
		const current = result[field];
		if (value !== void 0 && (current === void 0 || value < current)) result[field] = value;
	}
	return result;
}
/**
* Resolve a cache scope's effective life, like Next.js's `collectResult`
* (use-cache-wrapper.ts). A field set by `cacheLife()` takes the minimum
* across those calls and wins over nested caches. Any other field takes the
* minimum of the default profile and the nested caches' lives.
*/
function resolveCacheLife(ctx) {
	const explicit = minimumCacheLife(ctx.lifeConfigs);
	const collected = minimumCacheLife([cacheLifeProfiles.default, ...ctx.nestedLifeConfigs]);
	const result = {};
	for (const field of CACHE_LIFE_FIELDS) {
		const value = explicit[field] ?? collected[field];
		if (value !== void 0) result[field] = value;
	}
	return result;
}
/**
* Hand a finished cache scope's life to what encloses it, like Next.js's
* `propagateCacheEntryMetadata`: an enclosing cache collects it as a nested
* life, and only an outermost cache reaches the request.
*/
function propagateCacheLife(parentCtx, life) {
	if (parentCtx) parentCtx.nestedLifeConfigs.push(life);
	else _setRequestScopedCacheLife(life);
}
const _PRIVATE_FALLBACK_KEY = Symbol.for("vinext.cacheRuntime.privateFallback");
const _g = globalThis;
const _privateAls = getOrCreateAls("vinext.cacheRuntime.privateAls");
const _privateFallbackState = _g[_PRIVATE_FALLBACK_KEY] ??= { _privateCache: /* @__PURE__ */ new Map() };
function _getPrivateState() {
	if (isInsideUnifiedScope()) {
		const ctx = getRequestContext();
		if (ctx._privateCache === null) ctx._privateCache = /* @__PURE__ */ new Map();
		return ctx;
	}
	return _privateAls.getStore() ?? _privateFallbackState;
}
function runWithPrivateCache(fn) {
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((uCtx) => {
		uCtx._privateCache = /* @__PURE__ */ new Map();
	}, fn);
	const state = { _privateCache: /* @__PURE__ */ new Map() };
	return _privateAls.run(state, fn);
}
/**
* Clear the private per-request cache. Should be called at the start of each request.
* Only needed when not using runWithPrivateCache() (legacy path).
*/
function clearPrivateCache() {
	if (isInsideUnifiedScope()) {
		getRequestContext()._privateCache = /* @__PURE__ */ new Map();
		return;
	}
	const state = _privateAls.getStore();
	if (state) state._privateCache = /* @__PURE__ */ new Map();
	else _privateFallbackState._privateCache = /* @__PURE__ */ new Map();
}
const ROOT_PARAM_REDIRECT_HEADER = "x-vinext-use-cache-root-params";
const ROOT_PARAM_TAG_PREFIX = "__vinext_use_cache_root_param__:";
const _KNOWN_ROOT_PARAMS_KEY = Symbol.for("vinext.cacheRuntime.knownRootParamsByFunctionId");
const knownRootParamsByFunctionId = _g[_KNOWN_ROOT_PARAMS_KEY] ??= /* @__PURE__ */ new Map();
function addKnownRootParamNames(id, names) {
	const known = knownRootParamsByFunctionId.get(id);
	if (known) {
		for (const name of names) known.add(name);
		return known;
	}
	const created = new Set(names);
	knownRootParamsByFunctionId.set(id, created);
	return created;
}
function computeRootParamsCacheKeySuffix(rootParams, paramNames) {
	if (paramNames.size === 0) return "";
	return `:root-params:${JSON.stringify([...paramNames].sort().map((name) => [name, rootParams[name]]))}`;
}
function rootParamNamesFromTags(tags) {
	const names = /* @__PURE__ */ new Set();
	for (const tag of tags ?? []) if (tag.startsWith(ROOT_PARAM_TAG_PREFIX)) names.add(tag.slice(32));
	return names;
}
function isRootParamRedirect(entry) {
	return entry?.value?.kind === "FETCH" && entry.value.data.headers[ROOT_PARAM_REDIRECT_HEADER] === "1";
}
function propagateRootParamNamesToParent(names) {
	if (!names || names.size === 0) return;
	const parent = cacheContextStorage.getStore();
	if (!parent || parent.variant === "private") return;
	for (const name of names) parent.readRootParamNames?.add(name);
}
function isServableCacheState(cacheState) {
	if (cacheState === "expired") return false;
	if (cacheState !== "stale") return true;
	return shouldServeStaleUnstableCacheEntry() && process.env.VINEXT_PRERENDER !== "1" && !isRouteCacheabilityProbe();
}
function regenerateInBackground(id, regenerate) {
	const regeneration = runWithDetachedCacheObservations(() => runWithDetachedFetchObservations(() => cacheContextStorage.exit(regenerate))).then(() => void 0, (error) => {
		console.error(`[vinext] use cache: background regeneration failed for ${id}:`, error);
	});
	if (isInsideUnifiedScope()) getRequestContext().executionContext?.waitUntil(regeneration);
}
/**
* Register a function as a cached function. This is called by the Vite
* transform for each "use cache" function.
*
* @param fn - The original async function
* @param id - A stable identifier for the function (module path + export name)
* @param variant - Cache variant: "" (default/shared), "remote", "private"
* @returns A wrapper function that checks cache before calling the original
*/
function registerCachedFunction(fn, id, variant, options = {}) {
	const cacheVariant = variant ?? "";
	const omitAppPageSearchParams = cacheVariant !== "private";
	const cacheFunctionId = options.serverReferenceId ? JSON.stringify([id, options.serverReferenceId]) : id;
	const isDev = typeof process !== "undefined" && process.env.NODE_ENV === "development";
	const invoke = (args, replay) => {
		if (cacheVariant === "private") {
			const parentCtx = cacheContextStorage.getStore();
			if (parentCtx && parentCtx.variant !== "private") throwPrivateUseCacheInsidePublicUseCacheError();
			if (unstableCacheContextStorage.getStore() === true) throwPrivateUseCacheInsideUnstableCacheError();
			if (workUnitAsyncStorage.getStore()?.type === "generate-static-params") throwPrivateUseCacheOutsideRequestError();
			markDynamicUsage();
			const expression = "\"use cache: private\"";
			const workUnit = workUnitAsyncStorage.getStore();
			if (workUnit?.type === "prerender" || workUnit?.type === "prerender-client" || workUnit?.type === "prerender-runtime") {
				if (isRouteCacheabilityProbe()) recordRouteCacheabilityProbeBailout("private-cache", {
					cacheable: false,
					dynamicUsage: true,
					reason: `${expression} requires request-time execution`
				});
				suppressHangingPromiseAbortRejections(workUnit.renderSignal);
				workUnit.signalPrerenderBailout?.(expression);
				return new Promise(() => {});
			}
			const fallbackShellPromise = createPprFallbackShellSuspensePromise(expression);
			if (fallbackShellPromise) return fallbackShellPromise;
			if (isRouteCacheabilityProbe()) {
				recordRouteCacheabilityProbeBailout("private-cache", {
					cacheable: false,
					dynamicUsage: true,
					classificationFailure: true,
					reason: `${expression} probe was not running in a prerender work unit`
				});
				return new Promise(() => {});
			}
		}
		return trackPprFallbackShellCacheTask(async () => {
			const codec = await getRscModule();
			const clientReferences = codec.createClientTemporaryReferenceSet();
			const serverReferences = codec.createTemporaryReferenceSet();
			const rsc = {
				...codec,
				renderToReadableStream: (value, options) => codec.renderToReadableStream(value, {
					...options,
					temporaryReferences: serverReferences
				}),
				createFromReadableStream: (stream, options, context) => codec.createFromReadableStream(stream, {
					...options,
					temporaryReferences: clientReferences
				}, context)
			};
			const keySeed = getUseCacheKeySeed();
			const captures = !replay && options.decryptCaptures ? await options.decryptCaptures(args[0]) : void 0;
			const hasCaptureEnvelope = captures !== void 0;
			const limitedArgs = options.argumentCount === void 0 ? args : hasCaptureEnvelope ? [args[0], ...args.slice(1, 1 + options.argumentCount)] : args.slice(0, options.argumentCount);
			const pagePropsArgIndex = replay?.pagePropsIndex ?? limitedArgs.findIndex(hasUseCachePageMarker);
			const layoutPropsArgIndex = replay?.layoutPropsIndex ?? limitedArgs.findIndex(hasUseCacheLayoutMarker);
			const isPageInvocation = pagePropsArgIndex !== -1;
			const segmentPropsIndex = isPageInvocation ? pagePropsArgIndex : layoutPropsArgIndex;
			const admittedArgs = segmentPropsIndex !== -1 && !replay ? replaceArgument(limitedArgs, segmentPropsIndex, withoutUseCacheSegmentMarker(limitedArgs[segmentPropsIndex], isPageInvocation)) : limitedArgs;
			const executionArgs = hasCaptureEnvelope ? [captures, ...admittedArgs.slice(1)] : admittedArgs;
			const outerParams = !replay && segmentPropsIndex !== -1 ? executionArgs[segmentPropsIndex].params : void 0;
			const fallbackParams = getFallbackParamsSnapshot(outerParams);
			const serializationArgs = fallbackParams ? replaceArgument(executionArgs, segmentPropsIndex, {
				...executionArgs[segmentPropsIndex],
				params: fallbackParams
			}) : executionArgs;
			const pagePropsIndex = omitAppPageSearchParams && isPageInvocation ? pagePropsArgIndex : void 0;
			const keyArgs = pagePropsIndex === void 0 ? serializationArgs : toReplayablePageArgs(serializationArgs, pagePropsIndex);
			const flightArguments = replay ?? await snapshotFlightReply(await rsc.encodeReply(keyArgs, { temporaryReferences: clientReferences }), isPageInvocation ? pagePropsArgIndex : void 0);
			if (!replay && layoutPropsArgIndex !== -1) flightArguments.layoutPropsIndex = layoutPropsArgIndex;
			let cacheKey = buildUseCacheKey(cacheFunctionId, keySeed, flightArgumentsKey(flightArguments));
			let callArgs = await rsc.decodeReply(restoreFlightReply(flightArguments), { temporaryReferences: serverReferences });
			if (segmentPropsIndex !== -1) {
				const props = callArgs[segmentPropsIndex];
				callArgs = replaceArgument(callArgs, segmentPropsIndex, {
					...props,
					params: restoreThenableParams(await props.params, outerParams)
				});
			}
			const callFn = segmentPropsIndex !== -1 && pagePropsIndex !== void 0 ? withErroringPageSearchParams(fn, pagePropsIndex) : fn;
			if (fallbackParams) return (await executeWithContext(callFn, callArgs, cacheVariant, rsc)).result;
			if (cacheVariant === "private") {
				const privateCache = _getPrivateState()._privateCache;
				const privateHit = privateCache.get(cacheKey);
				if (privateHit !== void 0) {
					if (privateHit.serialized) return rsc.createFromReadableStream(uint8ToStream(base64ToUint8(privateHit.serialized.body)), {}, { preserveServerReferences: true });
					return privateHit.result;
				}
				const execution = await executeWithContext(callFn, callArgs, cacheVariant, rsc);
				if (execution.cacheable) privateCache.set(cacheKey, execution);
				return execution.result;
			}
			if (isDev || isDraftModeEnabled()) return (await executeWithContext(callFn, callArgs, cacheVariant, rsc)).result;
			const handler = getDataCacheHandler();
			const rootParams = getCurrentRootParams();
			const knownRootParamNames = knownRootParamsByFunctionId.get(id);
			const coarseCacheKey = cacheKey;
			if (knownRootParamNames && rootParams) cacheKey += computeRootParamsCacheKeySuffix(rootParams, knownRootParamNames);
			const softTags = getCurrentFetchSoftTags();
			let existing = null;
			if (!_hasPendingRevalidatedTag(softTags) && !_isOnDemandRevalidate()) try {
				existing = await handler.get(cacheKey, {
					kind: "FETCH",
					softTags
				});
			} catch (error) {
				console.error("[vinext] use cache: handler.get failed; treating as a cache miss:", error);
			}
			const redirectValue = existing?.value;
			let staleRedirect;
			if (isRootParamRedirect(existing) && isServableCacheState(existing?.cacheState) && rootParams && redirectValue?.kind === "FETCH" && !_hasPendingRevalidatedTag([...redirectValue.tags ?? [], ...softTags])) {
				cacheKey = coarseCacheKey + computeRootParamsCacheKeySuffix(rootParams, addKnownRootParamNames(id, rootParamNamesFromTags(redirectValue.tags)));
				if (existing?.cacheState) staleRedirect = existing;
				try {
					existing = await handler.get(cacheKey, {
						kind: "FETCH",
						softTags
					});
				} catch (error) {
					console.error("[vinext] use cache: handler.get failed; treating as a cache miss:", error);
					existing = null;
				}
			}
			const generate = async (propagate, staleEntry) => {
				const timestamp = Date.now();
				const { result, ctx, effectiveLife, collectedResult } = await runCachedFunctionWithContext(callFn, callArgs, cacheVariant, (value) => serializeCacheResult(value, rsc));
				const rootParamNames = ctx.readRootParamNames && ctx.readRootParamNames.size > 0 ? addKnownRootParamNames(id, ctx.readRootParamNames) : knownRootParamsByFunctionId.get(id);
				if (propagate) propagateCacheTagsToRequest(ctx.tags);
				const revalidateSeconds = effectiveLife.revalidate ?? cacheLifeProfiles.default.revalidate ?? 900;
				if (collectedResult?.cacheEntry) try {
					let cacheFunctionInvocation;
					if (options.serverReferenceId && options.encodeInvocation) try {
						cacheFunctionInvocation = {
							encryptedArgs: await options.encodeInvocation(flightArguments),
							referenceId: options.serverReferenceId,
							rootParams: Object.fromEntries(Object.entries(rootParams ?? {}).filter((entry) => entry[1] !== void 0)),
							softTags
						};
					} catch {}
					const serialized = collectedResult.cacheEntry;
					const cacheValue = {
						kind: "FETCH",
						data: {
							headers: serialized.headers,
							body: serialized.body,
							url: cacheKey
						},
						tags: ctx.tags,
						revalidate: revalidateSeconds
					};
					const cacheContext = {
						fetchCache: true,
						tags: ctx.tags,
						timestamp,
						...cacheFunctionInvocation ? { cacheFunctionInvocation } : {},
						cacheControl: {
							revalidate: revalidateSeconds,
							expire: effectiveLife.expire,
							stale: effectiveLife.stale
						}
					};
					let write;
					if (rootParamNames && rootParamNames.size > 0 && rootParams) {
						const specificCacheKey = coarseCacheKey + computeRootParamsCacheKeySuffix(rootParams, rootParamNames);
						const redirectTags = [...ctx.tags, ...[...rootParamNames].map((name) => ROOT_PARAM_TAG_PREFIX + name)];
						try {
							await handler.set(coarseCacheKey, {
								kind: "FETCH",
								data: {
									headers: { [ROOT_PARAM_REDIRECT_HEADER]: "1" },
									body: "",
									url: coarseCacheKey
								},
								tags: redirectTags,
								revalidate: revalidateSeconds
							}, {
								...cacheContext,
								tags: redirectTags,
								...coarseCacheKey === cacheKey ? staleEntry && { staleEntry } : staleRedirect && { staleEntry: staleRedirect }
							});
						} catch {}
						cacheValue.data.url = specificCacheKey;
						write = handler.set(specificCacheKey, cacheValue, {
							...cacheContext,
							...staleEntry && specificCacheKey === cacheKey ? { staleEntry } : {}
						});
					} else write = handler.set(cacheKey, cacheValue, {
						...cacheContext,
						...staleEntry ? { staleEntry } : {}
					});
					const stored = write.then(() => void 0, () => {});
					if (propagate && isInsideWorkStoreScope()) {
						if (isInsideUnifiedScope()) getRequestContext().executionContext?.waitUntil(stored);
					} else await stored;
				} catch {}
				return collectedResult ? collectedResult.result : result;
			};
			if (existing?.value && existing.value.kind === "FETCH" && existing.value.data.headers["x-vinext-rsc"] === "1" && isServableCacheState(existing.cacheState) && !_hasPendingRevalidatedTag([...existing.value.tags ?? [], ...softTags])) try {
				propagateRootParamNamesToParent(knownRootParamsByFunctionId.get(id));
				propagateCacheTagsToRequest(existing.value.tags);
				const result = await rsc.createFromReadableStream(uint8ToStream(base64ToUint8(existing.value.data.body)), {}, { preserveServerReferences: true });
				recordRequestScopedCacheControl(existing.cacheControl);
				if (existing.cacheState === "stale") {
					const staleEntry = existing;
					regenerateInBackground(id, () => generate(false, staleEntry));
				}
				return result;
			} catch {}
			return generate(true, existing?.cacheState ? existing : void 0);
		}, cacheVariant);
	};
	const cachedFn = memoizeInCacheScope((...args) => invoke(args));
	replayableFunctions.set(cachedFn, (data) => invoke([], data));
	Object.defineProperty(cachedFn, "length", {
		value: fn.length,
		configurable: true
	});
	cachedFn[USE_CACHE_FUNCTION_SYMBOL] = true;
	if (options.acceptsSecondArgument !== void 0) Reflect.set(cachedFn, USE_CACHE_ACCEPTS_SECOND_ARGUMENT_SYMBOL, options.acceptsSecondArgument);
	return cachedFn;
}
/** Memoize in one React render without skipping cache guards or scoped serialization. */
function memoizeInCacheScope(fn) {
	const memoized = cache((_parent, _workUnit, _unstable, ...args) => fn(...args));
	return (...args) => memoized(cacheContextStorage.getStore(), workUnitAsyncStorage.getStore(), unstableCacheContextStorage.getStore() === true, ...args);
}
/** @internal Symbol used to identify "use cache" wrapper functions. */
const USE_CACHE_FUNCTION_SYMBOL = Symbol.for("vinext.useCacheFunction");
/** @internal Symbol carrying transform-derived cached function argument metadata. */
const USE_CACHE_ACCEPTS_SECOND_ARGUMENT_SYMBOL = Symbol.for("vinext.useCacheAcceptsSecondArgument");
/** Whether a loaded server reference is a transformed `"use cache"` function. */
function isUseCacheFunction(value) {
	return isUseCacheFunctionReference(value);
}
function throwPrivateUseCacheInsidePublicUseCacheError() {
	const error = /* @__PURE__ */ new Error("\"use cache: private\" must not be used within \"use cache\". It can only be nested inside of another \"use cache: private\".");
	const ctx = getRequestContext();
	if (ctx) ctx.invalidDynamicUsageError = error;
	throw error;
}
function throwPrivateUseCacheInsideUnstableCacheError() {
	const error = /* @__PURE__ */ new Error("\"use cache: private\" must not be used within `unstable_cache()`.");
	const ctx = getRequestContext();
	if (ctx) ctx.invalidDynamicUsageError = error;
	throw error;
}
function throwPrivateUseCacheOutsideRequestError() {
	const error = /* @__PURE__ */ new Error("\"use cache: private\" cannot be used outside of a request context.");
	const ctx = getRequestContext();
	if (ctx) ctx.invalidDynamicUsageError = error;
	throw error;
}
function recordRequestScopedCacheControl(cacheControl) {
	if (cacheControl === void 0) return;
	const life = {
		revalidate: cacheControl.revalidate === false ? void 0 : cacheControl.revalidate,
		expire: cacheControl.expire,
		stale: cacheControl.stale
	};
	const parentCtx = cacheContextStorage.getStore();
	propagateCacheLife(parentCtx, life);
	if (parentCtx && parentCtx.variant !== "private" && (cacheControl.revalidate === 0 || cacheControl.expire !== void 0 && cacheControl.expire < DYNAMIC_EXPIRE)) {
		const error = new NestedDynamicUseCacheError();
		if (typeof Error.captureStackTrace === "function") Error.captureStackTrace(error, recordRequestScopedCacheControl);
		parentCtx.dynamicNestedCacheError ??= error;
	}
}
/**
* Bubble a `"use cache"` scope's tags toward where they can drive invalidation.
*
* When this cache is nested inside another (`parentCtx` present), the tags flow
* into the parent scope so they end up on the outer cache entry — mirroring
* Next.js's `propagateCacheLifeAndTagsToRevalidateStore`. The outermost scope
* (no parent) instead records onto the surrounding request's collected tags, so
* the enclosing page / route-handler ISR entry carries them and `revalidateTag`
* can evict the rendered output (issue #1453).
*
* Used by both the data cache HIT and MISS paths. On MISS the parent-bubble for
* the *executed* scope also happens in `runCachedFunctionWithContext`; this keeps
* the HIT path (where that function never runs) correct without dropping a nested
* inner entry's stored tags. Deduped to keep tag lists tidy.
*/
function propagateCacheTagsToRequest(tags) {
	if (!tags || tags.length === 0) return;
	const parentCtx = cacheContextStorage.getStore();
	if (parentCtx) {
		for (const tag of tags) if (!parentCtx.tags.includes(tag)) parentCtx.tags.push(tag);
		return;
	}
	addCollectedRequestTags(tags);
}
async function executeWithContext(fn, args, variant, rsc) {
	const { result, collectedResult } = await runCachedFunctionWithContext(fn, args, variant, (value) => serializeCacheResult(value, rsc));
	return {
		result: collectedResult ? collectedResult.result : result,
		cacheable: collectedResult?.cacheEntry !== null,
		serialized: collectedResult?.cacheEntry
	};
}
async function runCachedFunctionWithContext(fn, args, variant, collectResult) {
	const parentCtx = cacheContextStorage.getStore();
	let eagerError;
	if (parentCtx && parentCtx.variant !== "private") {
		eagerError = new NestedDynamicUseCacheError();
		if (typeof Error.captureStackTrace === "function") Error.captureStackTrace(eagerError, runCachedFunctionWithContext);
	}
	const ctx = {
		tags: [],
		lifeConfigs: [],
		nestedLifeConfigs: [],
		variant: variant || "default",
		readRootParamNames: /* @__PURE__ */ new Set(),
		hasExplicitRevalidate: false,
		hasExplicitExpire: false,
		dynamicNestedCacheError: void 0,
		invalidDynamicUsageError: void 0
	};
	let collectedResult;
	const workUnitType = variant === "private" ? "private-cache" : "cache";
	let result;
	let effectiveLife;
	try {
		result = await workUnitAsyncStorage.run({ type: workUnitType }, () => cacheContextStorage.run(ctx, async () => {
			if (!collectResult) return await fn(...args);
			let value;
			const lazyValue = { then: (onFulfilled, onRejected) => (value ??= new Promise((resolve) => resolve(fn(...args)))).then(onFulfilled, onRejected) };
			collectedResult = await collectResult(lazyValue, ctx);
			return await lazyValue;
		}));
	} finally {
		effectiveLife = resolveCacheLife(ctx);
		propagateCacheLife(parentCtx, effectiveLife);
		if (parentCtx && eagerError && (effectiveLife.revalidate === 0 || effectiveLife.expire !== void 0 && effectiveLife.expire < DYNAMIC_EXPIRE)) parentCtx.dynamicNestedCacheError ??= eagerError;
	}
	if (ctx.invalidDynamicUsageError) throw ctx.invalidDynamicUsageError;
	if (parentCtx) {
		for (const tag of ctx.tags) if (!parentCtx.tags.includes(tag)) parentCtx.tags.push(tag);
		if (parentCtx.variant !== "private") for (const name of ctx.readRootParamNames ?? []) parentCtx.readRootParamNames?.add(name);
	}
	if (typeof process !== "undefined" && (process.env.VINEXT_PRERENDER === "1" || process.env.NODE_ENV === "development") && ctx.dynamicNestedCacheError) {
		if (effectiveLife.revalidate === 0 && !ctx.hasExplicitRevalidate) throw new Error(getNestedCacheZeroRevalidateErrorMessage(), { cause: ctx.dynamicNestedCacheError });
		if (effectiveLife.expire !== void 0 && effectiveLife.expire < DYNAMIC_EXPIRE && !ctx.hasExplicitExpire) throw new Error(getNestedCacheShortExpireErrorMessage(), { cause: ctx.dynamicNestedCacheError });
	}
	return {
		result,
		ctx,
		effectiveLife,
		collectedResult
	};
}
function isPagePropsObject(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function replaceArgument(args, index, value) {
	const result = [...args];
	result[index] = value;
	return result;
}
/**
* Response Store replay args for a public page cache: drop `searchParams` from
* the page props at `index` (after a capture envelope, if any), as Next.js does
* for the serialized arguments (use-cache-wrapper.ts, `isPageSegmentFunction`).
* The replay regains page semantics from `CacheFlightArguments.pagePropsIndex`.
*/
function toReplayablePageArgs(args, index) {
	const props = args[index];
	if (!isPagePropsObject(props)) return [...args];
	const { searchParams: _searchParams, ...pageProps } = props;
	return replaceArgument(args, index, pageProps);
}
/**
* Run `fn` with an erroring `searchParams` in the page props at `index` when
* they have none (they are omitted from a public page cache's arguments, and
* from a Response Store replay of them), instead of `undefined`.
*/
function withErroringPageSearchParams(fn, index) {
	return (...args) => {
		const props = args[index];
		if (!isPagePropsObject(props) || "searchParams" in props) return fn(...args);
		return fn(...replaceArgument(args, index, {
			...props,
			searchParams: makeErroringPageSearchParams()
		}));
	};
}
function isNextWellKnownProperty(prop) {
	return prop !== "value" && prop !== "error" && isWellKnownProperty(prop);
}
/**
* Ported from Next.js's `makeErroringSearchParamsForUseCache`
* (server/request/search-params.ts): reading `then` or a param throws, and
* everything else reads the underlying promise, with methods bound to it.
*/
function makeErroringPageSearchParams() {
	const cacheContext = cacheContextStorage.getStore() ?? null;
	const requestContext = isInsideUnifiedScope() ? getRequestContext() : null;
	const promise = Promise.resolve({});
	return new Proxy(promise, { get(target, prop, receiver) {
		if (!Object.hasOwn(target, prop) && typeof prop === "string" && (prop === "then" || !isNextWellKnownProperty(prop))) {
			const error = createUseCacheAccessError("searchParams");
			if (cacheContext) cacheContext.invalidDynamicUsageError ??= error;
			const activeCacheContext = cacheContextStorage.getStore();
			if (activeCacheContext && activeCacheContext !== cacheContext) activeCacheContext.invalidDynamicUsageError ??= error;
			if (requestContext) recordInvalidDynamicUsageError(requestContext, error);
			throw error;
		}
		const value = Reflect.get(target, prop, receiver);
		return typeof value === "function" ? value.bind(target) : value;
	} });
}
//#endregion
export { NestedDynamicUseCacheError, buildUseCacheKey, cacheContextStorage, clearPrivateCache, getCacheContext, isUseCacheFunction, memoizeInCacheScope, registerCachedFunction, replayCachedFunction, runWithPrivateCache };
