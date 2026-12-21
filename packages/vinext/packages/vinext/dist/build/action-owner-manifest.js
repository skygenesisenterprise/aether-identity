//#region src/build/action-owner-manifest.ts
function actionOwnerRouteEntryIds(route) {
	return [
		route.pagePath,
		...route.layouts,
		...route.templates,
		route.loadingPath,
		...route.loadingPaths ?? [],
		route.errorPath,
		...route.layoutErrorPaths ?? [],
		...route.errorPaths ?? [],
		route.notFoundPath,
		...route.notFoundPaths ?? [],
		route.forbiddenPath,
		...route.forbiddenPaths ?? [],
		route.unauthorizedPath,
		...route.unauthorizedPaths ?? [],
		...route.segmentNotFoundPaths ?? [],
		...route.segmentForbiddenPaths ?? [],
		...route.segmentUnauthorizedPaths ?? [],
		...route.parallelSlots.flatMap((slot) => [
			slot.pagePath,
			slot.defaultPath,
			slot.layoutPath,
			...slot.configLayoutPaths ?? [],
			slot.loadingPath,
			...slot.loadingPaths ?? [],
			slot.errorPath,
			...slot.errorPaths ?? [],
			slot.notFoundPath,
			...slot.notFoundPaths ?? [],
			...slot.interceptingRoutes.flatMap((intercept) => [
				intercept.pagePath,
				...intercept.layoutPaths,
				...intercept.loadingPaths ?? [],
				intercept.notFoundPath,
				intercept.forbiddenPath,
				intercept.unauthorizedPath,
				...intercept.notFoundPaths ?? [],
				...intercept.forbiddenPaths ?? [],
				...intercept.unauthorizedPaths ?? [],
				...intercept.errorPaths ?? []
			])
		]),
		...route.siblingIntercepts.flatMap((intercept) => [
			intercept.pagePath,
			...intercept.layoutPaths,
			...intercept.loadingPaths ?? [],
			intercept.notFoundPath,
			intercept.forbiddenPath,
			intercept.unauthorizedPath,
			...intercept.notFoundPaths ?? [],
			...intercept.forbiddenPaths ?? [],
			...intercept.unauthorizedPaths ?? [],
			...intercept.errorPaths ?? []
		])
	].filter((value) => typeof value === "string");
}
function memoizeModuleInfo(getModuleInfo) {
	const cache = /* @__PURE__ */ new Map();
	return (id) => {
		let info = cache.get(id);
		if (info === void 0) {
			info = getModuleInfo(id);
			cache.set(id, info);
		}
		return info;
	};
}
function collectReachableActionReferences(options) {
	const canonicalizeModuleId = options.canonicalizeModuleId ?? ((id) => id);
	const clientReferenceImportIds = /* @__PURE__ */ new Set();
	const serverReferenceIds = /* @__PURE__ */ new Set();
	const visited = /* @__PURE__ */ new Set();
	const queue = options.roots.map(canonicalizeModuleId);
	for (let index = 0; index < queue.length; index++) {
		const id = queue[index];
		if (visited.has(id)) continue;
		visited.add(id);
		const clientReference = options.clientReferenceMetaMap[id];
		if (clientReference) clientReferenceImportIds.add(clientReference.importId);
		const serverReference = options.serverReferenceMetaMap.get(id);
		if (serverReference) for (const exportName of serverReference.exportNames) serverReferenceIds.add(`${serverReference.referenceKey}#${exportName}`);
		const info = options.getModuleInfo(id);
		for (const importedId of [...info?.importedIds ?? [], ...info?.dynamicallyImportedIds ?? []]) if (!visited.has(importedId)) queue.push(importedId);
	}
	return {
		clientReferenceImportIds,
		serverReferenceIds
	};
}
function collectRscActionReachability(options) {
	const getModuleInfo = memoizeModuleInfo(options.getModuleInfo);
	const routeReachability = new Map(options.routes.map((route) => [route.pattern, collectReachableActionReferences({
		canonicalizeModuleId: options.canonicalizeModuleId,
		clientReferenceMetaMap: options.clientReferenceMetaMap,
		getModuleInfo,
		roots: actionOwnerRouteEntryIds(route),
		serverReferenceMetaMap: options.serverReferenceMetaMap
	})]));
	if (options.sharedRoots?.length) routeReachability.set("*", collectReachableActionReferences({
		canonicalizeModuleId: options.canonicalizeModuleId,
		clientReferenceMetaMap: options.clientReferenceMetaMap,
		getModuleInfo,
		roots: options.sharedRoots,
		serverReferenceMetaMap: options.serverReferenceMetaMap
	}));
	return routeReachability;
}
async function resolveClientReferenceImportIds(options) {
	const canonicalizeModuleId = options.canonicalizeModuleId ?? ((id) => id);
	const resolvedIdsByImportId = /* @__PURE__ */ new Map();
	for (const reachability of options.routeReachability.values()) {
		const resolvedImportIds = /* @__PURE__ */ new Set();
		for (const importId of reachability.clientReferenceImportIds) {
			let resolvedId = resolvedIdsByImportId.get(importId);
			if (resolvedId === void 0) {
				resolvedId = canonicalizeModuleId(await options.resolveId(importId) ?? importId);
				resolvedIdsByImportId.set(importId, resolvedId);
			}
			resolvedImportIds.add(resolvedId);
		}
		reachability.clientReferenceImportIds = resolvedImportIds;
	}
}
function addClientActionReachability(options) {
	const getModuleInfo = memoizeModuleInfo(options.getModuleInfo);
	for (const reachability of options.routeReachability.values()) {
		const clientReachability = collectReachableActionReferences({
			canonicalizeModuleId: options.canonicalizeModuleId,
			clientReferenceMetaMap: options.clientReferenceMetaMap,
			getModuleInfo,
			roots: [...reachability.clientReferenceImportIds],
			serverReferenceMetaMap: options.serverReferenceMetaMap
		});
		for (const actionId of clientReachability.serverReferenceIds) reachability.serverReferenceIds.add(actionId);
	}
}
function buildActionOwnerManifest(routeReachability) {
	const manifest = {};
	for (const [pattern, reachability] of routeReachability) for (const actionId of reachability.serverReferenceIds) (manifest[actionId] ??= []).push(pattern);
	return manifest;
}
//#endregion
export { actionOwnerRouteEntryIds, addClientActionReachability, buildActionOwnerManifest, collectReachableActionReferences, collectRscActionReachability, resolveClientReferenceImportIds };
