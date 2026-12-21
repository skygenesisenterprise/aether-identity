import { isStaticGenerationAccessError } from "../shims/internal/headers-state.js";
import { mergeViewport, resolveModuleViewport } from "../shims/metadata.js";
import { resolveAppPageSpecialError } from "./app-page-execution.js";
import { createAppMetadataModuleRoute } from "./app-metadata-tracing.js";
import { resolveAppPageBranchParams, resolveAppPageSegmentParams } from "./app-page-params.js";
import { resolveOrderedAppPageMetadata } from "./app-page-head.js";
import { resolveAppPageParentHttpAccessBoundary } from "./app-page-boundary.js";
//#region src/server/app-page-http-access-fallback-metadata.ts
function isPresent(value) {
	return value !== null && value !== void 0;
}
/**
* Translate HTTP-access boundary semantics into the exact metadata source
* order used by Next.js's loader-tree walk.
*
* The not-found convention is appended at every active leaf. A sibling
* intercept is the primary leaf and therefore precedes the ordinary slot
* branches; otherwise the convention also represents the primary page leaf.
*/
function createHttpAccessFallbackPlan(options, fallbackLeafMode) {
	const routeSegments = options.routeSegments ?? [];
	const plan = [];
	for (const [index, layoutModule] of options.layoutModules.entries()) {
		if (!isPresent(layoutModule)) continue;
		const treePosition = options.layoutTreePositions?.[index] ?? 0;
		plan.push({
			kind: "source",
			source: {
				includeWhenEmpty: true,
				module: layoutModule,
				moduleRoute: createAppMetadataModuleRoute(routeSegments.slice(0, treePosition), options.errorConvention),
				params: resolveAppPageSegmentParams(routeSegments, treePosition, options.params),
				routeSegments: routeSegments.slice(0, treePosition)
			}
		});
	}
	let activeBoundaryModule = options.boundaryModule;
	let activeBoundaryParams = options.boundaryParams;
	let activeBoundaryRouteSegments = options.boundaryRouteSegments ?? [];
	const appendFallbackLeaf = () => {
		if (fallbackLeafMode === "final") {
			plan.push({ kind: "fallback-leaf" });
			return;
		}
		if (!activeBoundaryModule) return;
		plan.push({
			kind: "source",
			source: {
				includeWhenEmpty: true,
				module: activeBoundaryModule,
				moduleRoute: createAppMetadataModuleRoute(activeBoundaryRouteSegments, options.errorConvention),
				params: activeBoundaryParams,
				routeSegments: activeBoundaryRouteSegments
			}
		});
	};
	if (!options.primaryParallelBranch) appendFallbackLeaf();
	const parallelBranches = [...options.primaryParallelBranch ? [options.primaryParallelBranch] : [], ...[...options.parallelBranches ?? []].sort((left, right) => right.ownerTreePosition - left.ownerTreePosition)];
	for (const branch of parallelBranches) {
		const parallelRoute = branch.head;
		const parallelParams = parallelRoute.params ?? options.params;
		const parallelRouteSegments = parallelRoute.routeSegments ?? routeSegments;
		const parallelModuleRoutePrefix = parallelRoute.moduleRoutePrefixSegments ?? [];
		const parallelModuleRouteSegments = parallelRoute.moduleRouteSegments ?? parallelRouteSegments;
		const layoutModules = [...parallelRoute.layoutModules ?? [], parallelRoute.layoutModule].filter(isPresent);
		const layoutTreePositions = parallelRoute.layoutTreePositions ?? [];
		const layoutParams = parallelRoute.layoutParams ?? [];
		for (const [index, layoutModule] of layoutModules.entries()) plan.push({
			kind: "source",
			source: {
				includeWhenEmpty: true,
				module: layoutModule,
				moduleRoute: createAppMetadataModuleRoute([...parallelModuleRoutePrefix, ...parallelModuleRouteSegments.slice(0, layoutTreePositions[index] ?? 0)], options.errorConvention),
				params: layoutParams[index] ?? resolveAppPageBranchParams(parallelRouteSegments, layoutTreePositions[index] ?? 0, parallelParams),
				routeSegments: parallelRouteSegments
			}
		});
		if (options.branchNotFoundConventions !== false && branch.notFoundModule) {
			activeBoundaryModule = branch.notFoundModule;
			activeBoundaryParams = branch.notFoundParams ?? parallelParams;
			activeBoundaryRouteSegments = branch.notFoundModuleRouteSegments ?? [...parallelModuleRoutePrefix, ...parallelModuleRouteSegments];
		}
		appendFallbackLeaf();
	}
	return plan.flatMap((item) => {
		if (item.kind === "source") return [item.source];
		if (!activeBoundaryModule) return [];
		return [{
			includeWhenEmpty: true,
			module: activeBoundaryModule,
			moduleRoute: createAppMetadataModuleRoute(activeBoundaryRouteSegments, options.errorConvention),
			params: activeBoundaryParams,
			routeSegments: activeBoundaryRouteSegments
		}];
	});
}
function createHttpAccessFallbackMetadataPlan(options) {
	return createHttpAccessFallbackPlan(options, "final");
}
function resolveHttpAccessFallbackMetadata(options) {
	return resolveOrderedAppPageMetadata({
		applyFileBasedMetadata: options.applyFileBasedMetadata,
		basePath: options.basePath,
		fallbackOnFileMetadataError: options.fallbackOnFileMetadataError,
		metadataRoutes: options.metadataRoutes,
		params: options.params,
		routePath: options.routePath,
		routeSegments: options.routeSegments,
		sources: createHttpAccessFallbackMetadataPlan(options)
	});
}
/**
* The not-found head a route's own head falls back to. Like Next.js's
* metadata tree, every HTTP access signal from generateMetadata() or
* generateViewport() resolves through the not-found convention, whichever
* signal the route's render threw.
*/
function createRouteNotFoundHeadPlanOptions(options) {
	const { route } = options;
	const routeSegments = route.routeSegments ?? [];
	const layoutModules = route.layouts ?? [];
	let boundaryModule = route.notFound ?? null;
	let boundaryTreePosition = boundaryModule ? route.notFoundTreePosition : null;
	if (!boundaryModule) {
		const parentBoundary = resolveAppPageParentHttpAccessBoundary({
			layoutIndex: layoutModules.length,
			rootNotFoundModule: route.segmentNotFoundTreePositions ? null : options.rootNotFoundModule,
			routeNotFoundModules: route.notFounds,
			statusCode: 404
		});
		boundaryModule = parentBoundary.module;
		boundaryTreePosition = parentBoundary.layoutIndex === null ? null : route.layoutTreePositions?.[parentBoundary.layoutIndex];
	}
	return {
		boundaryModule,
		boundaryParams: boundaryModule && boundaryTreePosition != null ? resolveAppPageSegmentParams(routeSegments, boundaryTreePosition, options.params) : {},
		boundaryRouteSegments: routeSegments.slice(0, boundaryTreePosition ?? 0),
		errorConvention: "not-found",
		layoutModules,
		layoutTreePositions: route.layoutTreePositions,
		parallelBranches: options.parallelBranches,
		params: options.params,
		primaryParallelBranch: options.primaryParallelBranch,
		routeSegments: route.routeSegments ?? null
	};
}
/**
* Settle each branch of a route's head on its own, as Next.js's MetadataTree
* and ViewportTree do: an HTTP access signal from generateMetadata() keeps the
* resolved viewport and resolves the metadata through the not-found
* convention, and the same holds the other way round. Any other error leaves
* that branch empty; the route's render reports it where it renders.
*
* A `dynamic = "error"` access error leaves its branch empty too, but
* `accessError` keeps it, whether the route's head or the not-found head it
* recovers through threw it: Next.js fails such a render even where its
* metadata trees drop the error, so a fallback without the route's outlet
* rethrows it.
*/
function recoverAppPageRouteHead(head, options) {
	const { resolvePlanOptions, ...metadataOptions } = options;
	const settleEmpty = (error, empty) => ({
		accessError: isStaticGenerationAccessError(error) ? error : null,
		value: empty
	});
	const recover = (branch, recoverBranch, empty) => branch.then((value) => ({
		accessError: null,
		value
	}), (error) => resolveAppPageSpecialError(error)?.kind === "http-access-fallback" ? recoverBranch().then((value) => ({
		accessError: null,
		value
	}), (recoveryError) => settleEmpty(recoveryError, empty)) : settleEmpty(error, empty));
	const metadata = recover(head.metadata, () => resolveHttpAccessFallbackMetadata({
		...metadataOptions,
		...resolvePlanOptions()
	}), null);
	const viewport = recover(head.viewport, () => resolveHttpAccessFallbackViewport(resolvePlanOptions()), null);
	return {
		accessError: Promise.all([metadata, viewport]).then(([metadataResult, viewportResult]) => metadataResult.accessError ?? viewportResult.accessError),
		metadata: metadata.then((result) => result.value),
		viewport: viewport.then((result) => result.value)
	};
}
async function resolveHttpAccessFallbackViewport(options) {
	let accumulatedViewport = Promise.resolve(mergeViewport([]));
	for (const source of createHttpAccessFallbackPlan(options, "snapshot")) {
		const parentForSource = accumulatedViewport;
		const viewportPromise = resolveModuleViewport(source.module, source.params, void 0, parentForSource);
		viewportPromise.catch(() => null);
		accumulatedViewport = Promise.all([parentForSource, viewportPromise]).then(([parent, viewport]) => viewport ? mergeViewport([parent, viewport]) : parent);
		accumulatedViewport.catch(() => null);
	}
	return accumulatedViewport;
}
//#endregion
export { createHttpAccessFallbackMetadataPlan, createRouteNotFoundHeadPlanOptions, recoverAppPageRouteHead, resolveHttpAccessFallbackMetadata, resolveHttpAccessFallbackViewport };
