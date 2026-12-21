import { getOrCreateAls } from "./internal/als-registry.js";
import { isFullyBufferedBody, markFullyBufferedBody, preserveFullyBufferedBodyMetadata } from "../server/fully-buffered-response.js";
import { deferUntilStreamConsumed } from "../server/defer-until-stream-consumed.js";
//#region src/shims/unified-request-context.ts
const _REQUEST_CONTEXT_ALS_KEY = Symbol.for("vinext.requestContext.als");
const _g = globalThis;
const _als = getOrCreateAls("vinext.unifiedRequestContext.als");
function _getInheritedExecutionContext() {
	const unifiedStore = _als.getStore();
	if (unifiedStore) return unifiedStore.executionContext;
	return _g[_REQUEST_CONTEXT_ALS_KEY]?.getStore() ?? null;
}
/**
* Create a fresh `UnifiedRequestContext` with defaults for all fields.
* Pass partial overrides for the fields you need to pre-populate.
*/
function createRequestContext(opts) {
	return {
		headersContext: null,
		actionRevalidationKind: 0,
		isOnDemandRevalidate: false,
		pendingCdnTagInvalidations: [],
		pendingRevalidatedTags: /* @__PURE__ */ new Set(),
		pendingRevalidations: /* @__PURE__ */ new Set(),
		dynamicUsageDetected: false,
		renderDynamicLatch: {
			dynamic: opts?.dynamicUsageDetected === true,
			listeners: /* @__PURE__ */ new Set()
		},
		renderRequestApiUsage: /* @__PURE__ */ new Set(),
		connectionProbe: null,
		invalidDynamicUsageError: null,
		pendingSetCookies: [],
		draftModeCookieHeader: null,
		phase: "render",
		i18nContext: null,
		serverContext: null,
		serverInsertedHTMLCallbacks: [],
		requestScopedCacheLife: null,
		unstableCacheRevalidation: "foreground",
		_privateCache: null,
		currentRequestTags: [],
		currentFetchSoftTags: [],
		currentFetchCacheMode: null,
		currentFetchRevalidate: null,
		currentForceDynamicFetchDefault: false,
		isDraftMode: false,
		dynamicFetchUrls: /* @__PURE__ */ new Set(),
		refreshStaleFetchesInForeground: false,
		isFetchDedupeActive: false,
		currentFetchDedupeEntries: /* @__PURE__ */ new Map(),
		nextFetchId: 1,
		executionContext: _getInheritedExecutionContext(),
		requestSignal: null,
		requestCache: /* @__PURE__ */ new WeakMap(),
		draftModeAtHeadersClear: false,
		afterContext: {
			callbacks: [],
			responseClosed: false,
			pendingCallbacks: 0,
			pendingPromises: 0,
			completion: null,
			resolveCompletion: null
		},
		ssrContext: null,
		ssrHeadChildren: [],
		documentInitialHead: [],
		rootParams: null,
		...opts
	};
}
function ensureAfterCompletion(ctx) {
	const state = ctx.afterContext;
	if (state.resolveCompletion && state.completion) return;
	let resolveCompletion;
	const completion = new Promise((resolve) => {
		resolveCompletion = resolve;
	});
	state.completion = completion;
	state.resolveCompletion = resolveCompletion;
	ctx.executionContext?.waitUntil(completion);
}
function finishAfterCallbacksIfIdle(ctx) {
	const state = ctx.afterContext;
	if (!state.responseClosed || state.pendingCallbacks !== 0 || state.callbacks.length !== 0 || !state.resolveCompletion) return;
	const resolveCompletion = state.resolveCompletion;
	state.resolveCompletion = null;
	resolveCompletion();
}
function startAfterCallback(ctx, callback) {
	const state = ctx.afterContext;
	ensureAfterCompletion(ctx);
	state.pendingCallbacks += 1;
	Promise.resolve().then(callback).catch((error) => {
		console.error("[vinext] after() task failed:", error);
		state.onTaskError?.(error);
	}).finally(() => {
		state.pendingCallbacks -= 1;
		finishAfterCallbacksIfIdle(ctx);
	});
}
/** Queue a callback until response close, or start it immediately once closed. */
function queueAfterCallback(ctx, callback) {
	if (ctx.afterContext.cancelled) return;
	ensureAfterCompletion(ctx);
	if (ctx.afterContext.responseClosed) startAfterCallback(ctx, callback);
	else ctx.afterContext.callbacks.push(callback);
}
/** Track promise-form after() work that can register a callback before settling. */
function trackAfterPromise(ctx, promise) {
	ctx.afterContext.pendingPromises += 1;
	return promise.finally(() => {
		ctx.afterContext.pendingPromises -= 1;
	});
}
/** Bind a callback to every AsyncLocalStorage context active at registration. */
function bindRequestContextSnapshot(ctx, callback) {
	const constructor = _als.constructor;
	try {
		const runInSnapshot = constructor.snapshot?.();
		if (runInSnapshot) return () => runInSnapshot(callback);
	} catch {}
	return () => _als.run(ctx, callback);
}
/**
* Release function-form `after()` work once the response body has closed.
* All queued callbacks start together, matching Next.js' unbounded PromiseQueue.
*/
async function closeAfterResponse(ctx) {
	const state = ctx.afterContext;
	if (!state.responseClosed) {
		state.responseClosed = true;
		const callbacks = state.callbacks.splice(0);
		for (const callback of callbacks) startAfterCallback(ctx, callback);
		finishAfterCallbacksIfIdle(ctx);
	}
	return state.completion ?? Promise.resolve();
}
/**
* Whether this request has function-form `after()` work that still needs to
* observe the response body closing.
*
* Promise-form `after(promise)` is included because its continuation can
* register a function-form `after()` before the promise settles. Function-form
* work needs the body's close observed because its contract is "run once the
* response has been sent". `resolveCompletion` stays non-null for as long as
* any callback is queued or in flight, so checking it alongside the explicit
* counters keeps this correct on re-entry after callbacks have started.
*/
function requiresResponseCloseTracking(ctx) {
	const state = ctx.afterContext;
	return state.callbacks.length > 0 || state.pendingCallbacks > 0 || state.pendingPromises > 0 || state.resolveCompletion !== null;
}
/**
* Wrap a response so deferred `after()` callbacks start on stream completion
* or cancellation. Skipped only when the body is marked fully buffered (see
* `markFullyBufferedBody`) and nothing is currently registered — that lets
* the runtime send it with an accurate `Content-Length` instead of chunked
* transfer encoding.
*/
function closeAfterResponseWithBody(response, ctx) {
	if (!response.body) {
		queueMicrotask(() => void closeAfterResponse(ctx));
		return response;
	}
	if (isFullyBufferedBody(response) && !requiresResponseCloseTracking(ctx)) return response;
	const body = deferUntilStreamConsumed(response.body, () => void closeAfterResponse(ctx));
	const wrapped = new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers
	});
	wrapped.__vinextStreamedHtmlResponse = response.__vinextStreamedHtmlResponse;
	wrapped.__vinextStreamedApiResponse = response.__vinextStreamedApiResponse;
	return wrapped;
}
function runWithRequestContext(ctx, fn) {
	return _als.run(ctx, fn);
}
/**
* Return the state's render dynamic latch. A state created before an HMR update
* (a unified context, or the headers shim's fallback state, which persists on
* globalThis) may predate the latch, so create it on first access, starting it
* latched if the state has already recorded dynamic usage so that usage isn't
* lost. Scopes cloned from a state must call this on the parent first so the
* child shares the latch.
*
* @internal
*/
function ensureRenderDynamicLatch(state) {
	return state.renderDynamicLatch ??= {
		dynamic: state.dynamicUsageDetected,
		listeners: /* @__PURE__ */ new Set()
	};
}
function runWithUnifiedStateMutation(mutate, fn) {
	const parentCtx = _als.getStore();
	if (!parentCtx) return fn();
	ensureRenderDynamicLatch(parentCtx);
	const childCtx = { ...parentCtx };
	mutate(childCtx);
	return _als.run(childCtx, fn);
}
/**
* Bind `fn` to the current request context, so it reads this request's state
* even when it's called from another async context, such as a response
* stream's pull.
*/
function bindRequestContext(fn) {
	const ctx = _als.getStore();
	if (!ctx) return fn;
	return () => _als.run(ctx, fn);
}
/**
* Get the current unified request context.
* Returns the ALS store when inside a `runWithRequestContext()` scope,
* or a fresh detached context otherwise. Unlike the legacy per-shim fallback
* singletons, this detached value is ephemeral — mutations do not persist
* across calls. This is intentional to prevent state leakage outside request
* scopes.
*
* Only direct callers observe this detached fallback. Shim `_getState()`
* helpers should continue to gate on `isInsideUnifiedScope()` and fall back
* to their standalone ALS/fallback singletons outside the unified scope.
* If called inside a standalone `runWithExecutionContext()` scope, the
* detached context still reflects that inherited `executionContext`.
*/
function getRequestContext() {
	return _als.getStore() ?? createRequestContext();
}
/**
* Check whether the current execution is inside a `runWithRequestContext()` scope.
* Shim modules use this to decide whether to read from the unified store
* or fall back to their own standalone ALS.
*/
function isInsideUnifiedScope() {
	return _als.getStore() != null;
}
//#endregion
export { bindRequestContext, bindRequestContextSnapshot, closeAfterResponse, closeAfterResponseWithBody, createRequestContext, ensureRenderDynamicLatch, getRequestContext, isInsideUnifiedScope, markFullyBufferedBody, preserveFullyBufferedBodyMetadata, queueAfterCallback, requiresResponseCloseTracking, runWithRequestContext, runWithUnifiedStateMutation, trackAfterPromise };
