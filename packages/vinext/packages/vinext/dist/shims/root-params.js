import { getOrCreateAls } from "./internal/als-registry.js";
import { getRequestContext, isInsideUnifiedScope, runWithUnifiedStateMutation } from "./unified-request-context.js";
import { _recordUseCacheRootParamRead, getRegisteredCacheContext } from "./internal/cache-context-accessor.js";
//#region src/shims/root-params.ts
function createRootParamsUsageError(message) {
	return new Error(message);
}
const _FALLBACK_KEY = Symbol.for("vinext.rootParams.fallback");
const _g = globalThis;
const _als = getOrCreateAls("vinext.rootParams.als");
const _usageAls = getOrCreateAls("vinext.rootParams.usage.als");
const _unstableCacheCallbackAls = getOrCreateAls("vinext.unstableCache.callbackAls");
const _fallbackState = _g[_FALLBACK_KEY] ??= { rootParams: null };
function getState() {
	if (isInsideUnifiedScope()) return getRequestContext();
	return _als.getStore() ?? _fallbackState;
}
function pickRootParams(params, rootParamNames) {
	const picked = {};
	for (const name of rootParamNames ?? []) picked[name] = params[name];
	return picked;
}
/**
* Like Next.js's `unstable-cache` work unit, an unstable_cache() callback has
* no root params, and neither does a "use cache" scope entered from it: the
* callback's entry is keyed by its source and arguments alone.
*/
function getUnstableCacheScope() {
	const callback = _unstableCacheCallbackAls.getStore();
	if (!callback) return null;
	return (callback.useCacheContext ?? null) === getRegisteredCacheContext() ? "callback" : "use-cache";
}
function setRootParams(params) {
	getState().rootParams = params;
}
function getRootParam(name) {
	const usage = _usageAls.getStore();
	if (usage?.kind === "server-action" && usage.phase === "active") throw createRootParamsUsageError(`\`import('next/root-params').${name}()\` was used inside a Server Action. This is not supported. Functions from 'next/root-params' can only be called in the context of a route.`);
	if (usage?.kind === "route-handler" && usage.phase === "active") throw createRootParamsUsageError(`Route ${usage.routePattern} used \`import('next/root-params').${name}()\` inside a Route Handler. Support for this API in Route Handlers is planned for a future version of Next.js.`);
	const unstableCacheScope = getUnstableCacheScope();
	if (unstableCacheScope === "callback") throw createRootParamsUsageError(`\`import('next/root-params').${name}()\` was used inside \`unstable_cache\`. This is not supported. Use \`"use cache"\` instead.`);
	if (unstableCacheScope === "use-cache") throw createRootParamsUsageError(`\`import('next/root-params').${name}()\` was used inside \`"use cache"\` nested within \`unstable_cache\`. Root params are not available in this context.`);
	_recordUseCacheRootParamRead(name);
	return Promise.resolve(getState().rootParams?.[name]);
}
/** @internal Current route root params for `"use cache"` key derivation. */
function getCurrentRootParams() {
	return getUnstableCacheScope() ? null : getState().rootParams;
}
function runWithRootParamsUsage(usage, fn, controller) {
	const state = {
		...usage,
		phase: "active"
	};
	if (controller) controller.transitionToRender = () => {
		if (usage.kind === "server-action") state.phase = "render";
	};
	return _usageAls.run(state, fn);
}
function createRootParamsUsageController() {
	return { transitionToRender() {} };
}
function runWithRootParamsScope(params, fn) {
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((ctx) => {
		ctx.rootParams = params;
	}, fn);
	else return _als.run({ rootParams: params }, fn);
}
//#endregion
export { createRootParamsUsageController, getCurrentRootParams, getRootParam, pickRootParams, runWithRootParamsScope, runWithRootParamsUsage, setRootParams };
