import { shareIsolatePromise } from "./isolate-shared-promise.js";
//#region src/server/app-client-reference-preloader.ts
const resolvedPreload = Promise.resolve();
/**
* The client references a render of `routePattern` preloads, or of no route
* when it is null, and those it streams.
* Undefined, meaning every reference, without a plan or a route to look up,
* or for a pattern the plan doesn't know.
*/
function resolveRouteClientReferences(plan, routePattern) {
	if (!plan || routePattern === void 0) return void 0;
	let files;
	if (routePattern === null) files = plan.routeless;
	else if (Object.hasOwn(plan.routes, routePattern)) files = plan.routes[routePattern];
	else return;
	const indices = new Set(plan.always);
	for (const file of files) for (const index of plan.files[file]) indices.add(index);
	const asyncIndices = new Set(plan.async);
	const references = [];
	const streamed = [];
	for (const index of indices) {
		const id = plan.references[index];
		references.push(id);
		if (asyncIndices.has(index)) streamed.push(id);
	}
	return {
		references,
		streamed
	};
}
function createClientReferencePreloader(options) {
	let allReferencesPreloaded = false;
	let allReferencesPreloadPromise = null;
	const preloadedReferences = /* @__PURE__ */ new Set();
	const referencePreloadPromises = /* @__PURE__ */ new Map();
	function preloadReference(id, clientRequire) {
		const existing = referencePreloadPromises.get(id);
		if (existing) return existing;
		const loading = clientRequire(id);
		const preloadPromise = shareIsolatePromise(loading.then((value) => {
			loading.status = "fulfilled";
			loading.value = value;
		}, (error) => {
			loading.status = "rejected";
			loading.reason = error;
			throw error;
		}).catch((error) => {
			options.onPreloadError?.(id, error);
		}).then(() => {
			preloadedReferences.add(id);
		}).finally(() => {
			referencePreloadPromises.delete(id);
		}));
		referencePreloadPromises.set(id, preloadPromise);
		return preloadPromise;
	}
	function preloadReferenceSet(referenceIds, refs, clientRequire, streamedIds) {
		const pending = [];
		for (const id of referenceIds) if (Object.hasOwn(refs, id) && !preloadedReferences.has(id)) {
			const loading = preloadReference(id, clientRequire);
			if (!streamedIds?.has(id)) pending.push(loading);
		}
		if (pending.length === 0) return resolvedPreload;
		return Promise.all(pending).then(() => {});
	}
	return { preload(referenceIds, streamedIds) {
		const refs = options.getReferences();
		const clientRequire = options.getClientRequire();
		if (!refs || !clientRequire) return resolvedPreload;
		if (referenceIds) return preloadReferenceSet(referenceIds, refs, clientRequire, streamedIds);
		if (allReferencesPreloaded) return resolvedPreload;
		if (allReferencesPreloadPromise) return allReferencesPreloadPromise;
		allReferencesPreloadPromise = shareIsolatePromise(preloadReferenceSet(Object.keys(refs), refs, clientRequire).then(() => {
			allReferencesPreloaded = true;
		}).finally(() => {
			allReferencesPreloadPromise = null;
		}));
		return allReferencesPreloadPromise;
	} };
}
//#endregion
export { createClientReferencePreloader, resolveRouteClientReferences };
