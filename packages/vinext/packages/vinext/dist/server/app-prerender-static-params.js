import { isUnknownRecord } from "../utils/record.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
import { pickRootParams, runWithRootParamsScope } from "../shims/root-params.js";
//#region src/server/app-prerender-static-params.ts
/**
* Next.js rejects malformed generateStaticParams output in every mode
* (build/static-paths/app.ts callGenerateStaticParams), so it must never read
* as an empty result that later providers continue from.
*/
function invalidGenerateStaticParamsResult(message) {
	throw new Error(message);
}
function isGenerateStaticParamsFunction(value) {
	return typeof value === "function";
}
function isLazyStaticParamsSource(value) {
	return typeof value === "object" && value !== null && "load" in value && typeof value.load === "function";
}
function isRootParams(value) {
	if (!isUnknownRecord(value)) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}
/**
* Build a prerender `generateStaticParams` resolver for one route pattern.
*
* `sources` may mix eager functions (layout `generateStaticParams`, which stay
* eagerly imported) and lazy `{ load }` page sources (code-split page modules).
* Lazy sources are imported once on first invocation. The returned resolver:
*
*  - returns `null` when, after resolving every source, no `generateStaticParams`
*    export exists for the pattern — the sentinel the prerender driver uses to
*    skip the route (or error under `output: export`);
*  - otherwise composes all sources into the cartesian set of param objects.
*
* Returns `null` (no resolver) only when the pattern has zero sources at all.
*/
function createAppPrerenderStaticParamsResolver(sources, rootParamNames) {
	const usableSources = sources.filter((source) => isGenerateStaticParamsFunction(source) || isLazyStaticParamsSource(source));
	if (usableSources.length === 0) return null;
	const filterRootParams = (params) => pickRootParams(params, rootParamNames ?? []);
	let resolvedFns = null;
	let resolvePromise = null;
	const resolveFns = () => {
		if (resolvedFns) return Promise.resolve(resolvedFns);
		if (!resolvePromise) resolvePromise = shareIsolatePromise((async () => {
			resolvedFns = (await Promise.all(usableSources.map(async (source) => {
				if (isGenerateStaticParamsFunction(source)) return source;
				const mod = await source.load();
				const fn = mod && typeof mod === "object" ? mod.generateStaticParams : void 0;
				return isGenerateStaticParamsFunction(fn) ? fn : null;
			}))).filter((fn) => fn !== null);
			return resolvedFns;
		})());
		return resolvePromise;
	};
	return async (input) => {
		const fns = await resolveFns();
		if (fns.length === 0) return null;
		if (fns.length === 1) {
			const single = fns[0];
			const picked = filterRootParams(input.params);
			return runWithRootParamsScope(picked, async () => {
				const result = await single({ params: input.params });
				if (!Array.isArray(result)) return invalidGenerateStaticParamsResult("generateStaticParams must return an array");
				for (const item of result) if (!isRootParams(item)) return invalidGenerateStaticParamsResult("generateStaticParams must return an array of objects");
				return result;
			});
		}
		let paramSets = Object.keys(input.params).length > 0 ? [input.params] : [];
		for (const generateStaticParams of fns) {
			const nextParamSets = [];
			const hasParentSets = paramSets.length > 0;
			for (const parentParams of hasParentSets ? paramSets : [{}]) {
				const rootScope = filterRootParams(parentParams);
				const result = await runWithRootParamsScope(rootScope, async () => generateStaticParams({ params: parentParams }));
				if (!Array.isArray(result)) return invalidGenerateStaticParamsResult("generateStaticParams must return an array");
				if (result.length === 0) {
					if (input.rejectEmptyResults) return [];
					if (hasParentSets) nextParamSets.push(parentParams);
					continue;
				}
				for (const item of result) {
					if (!isRootParams(item)) return invalidGenerateStaticParamsResult("generateStaticParams must return an array of objects");
					nextParamSets.push({
						...parentParams,
						...item
					});
				}
			}
			paramSets = nextParamSets;
		}
		return paramSets;
	};
}
async function callAppPrerenderStaticParams(options) {
	const picked = pickRootParams(options.params, options.rootParamNamesByPattern[options.pattern]);
	return runWithRootParamsScope(picked, () => options.fn(options.rejectEmptyResults ? {
		params: options.params,
		rejectEmptyResults: true
	} : { params: options.params }));
}
//#endregion
export { callAppPrerenderStaticParams, createAppPrerenderStaticParamsResolver };
