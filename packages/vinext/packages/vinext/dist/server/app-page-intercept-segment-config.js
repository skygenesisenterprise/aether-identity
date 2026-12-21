import { collectAppPageStaticGenerationRuntimes, collectAppPageStaticParamsWalkSegments, hasAppPageGenerateStaticParamsAtLastDynamicSegment, isAppPageStaticEligible, isEdgeRuntime, resolveAppPageSegmentConfig, resolveAppPageStaticGenerationRuntime } from "./app-segment-config.js";
import { SIBLING_PAGE_INTERCEPT_SLOT_KEY } from "./app-rsc-route-matching.js";
//#region src/server/app-page-intercept-segment-config.ts
/**
* Next.js renders an interception as its own route, whose loader tree holds
* the owner's layouts and the intercepting page, never the source's page, so
* its segment config comes from those modules alone. A sibling intercept's
* branch takes the children position below its owner folder; a slot
* intercept's branch takes its slot, beside the other slots of the owner's
* layouts, and children renders the owner's default.
*/
function resolveAppPageInterceptSegmentConfig(route, interceptOpts) {
	const routeLayouts = route.layouts ?? [];
	const routeSegments = route.routeSegments ?? [];
	const isSiblingIntercept = interceptOpts.interceptSlotKey === SIBLING_PAGE_INTERCEPT_SLOT_KEY;
	const interceptedSlot = isSiblingIntercept ? void 0 : route.slots?.[interceptOpts.interceptSlotKey];
	const branchSegments = interceptOpts.interceptBranchSegments ?? [];
	const interceptLayouts = interceptOpts.interceptLayouts ?? [];
	const interceptLayoutPositions = (interceptOpts.interceptLayoutSegments ?? []).map((segments) => segments.length);
	const ownerPosition = isSiblingIntercept ? interceptOpts.interceptSourcePageSegments ? interceptOpts.interceptSourcePageSegments.length - branchSegments.length : routeSegments.length : interceptedSlot?.ownerTreePosition ?? route.layoutTreePositions?.[interceptedSlot?.layoutIndex ?? -1] ?? routeSegments.length;
	const ownerLayoutIndexes = routeLayouts.flatMap((_, index) => (route.layoutTreePositions?.[index] ?? 0) <= ownerPosition ? [index] : []);
	const ownerLayouts = ownerLayoutIndexes.map((index) => routeLayouts[index]);
	const ownerLayoutPositions = ownerLayoutIndexes.map((index) => route.layoutTreePositions?.[index] ?? 0);
	const ownerSegments = routeSegments.slice(0, ownerPosition);
	const page = interceptOpts.interceptPage;
	const retainedBranches = Object.entries(route.slots ?? {}).flatMap(([slotKey, slot]) => slotKey !== interceptOpts.interceptSlotKey && (slot.ownerTreePosition ?? route.layoutTreePositions?.[slot.layoutIndex ?? 0] ?? 0) <= ownerPosition ? [{
		configLayouts: slot.page ? slot.configLayouts : null,
		configLayoutTreePositions: slot.page ? slot.configLayoutTreePositions : null,
		isDefault: !slot.page,
		layout: slot.page ? slot.layout : null,
		name: slot.name,
		ownerTreePosition: slot.ownerTreePosition,
		page: slot.page ?? slot.default,
		routeSegments: slot.routeSegments
	}] : []);
	const tree = isSiblingIntercept ? {
		layouts: [...ownerLayouts, ...interceptLayouts],
		layoutTreePositions: [...ownerLayoutPositions, ...interceptLayoutPositions.map((position) => ownerPosition + position)],
		page,
		parallelBranches: retainedBranches,
		routeSegments: [...ownerSegments, ...branchSegments]
	} : {
		layouts: ownerLayouts,
		layoutTreePositions: ownerLayoutPositions,
		page: null,
		parallelBranches: [...retainedBranches, {
			configLayouts: interceptLayouts,
			configLayoutTreePositions: interceptLayoutPositions,
			layout: interceptedSlot?.layout,
			name: interceptedSlot?.name,
			ownerTreePosition: ownerPosition,
			page,
			routeSegments: branchSegments
		}],
		routeSegments: ownerSegments
	};
	const config = resolveAppPageSegmentConfig({
		layouts: [
			...ownerLayouts,
			...isSiblingIntercept ? [] : [interceptedSlot?.layout],
			...interceptLayouts
		],
		page,
		parallelBranches: retainedBranches,
		parallelPages: retainedBranches.map((branch) => branch.page)
	});
	const walkSegments = collectAppPageStaticParamsWalkSegments(tree);
	const hasGenerateStaticParams = hasAppPageGenerateStaticParamsAtLastDynamicSegment(tree);
	const isDynamicRoute = walkSegments.some((segment) => segment.dynamic);
	const isStaticGenerationEdgeRuntime = isEdgeRuntime(resolveAppPageStaticGenerationRuntime(collectAppPageStaticGenerationRuntimes(tree)));
	return {
		dynamicConfig: config.dynamicConfig,
		dynamicStaleTimeSeconds: config.dynamicStaleTimeSeconds,
		fetchCacheMode: config.fetchCache ?? null,
		hasAnyGenerateStaticParams: walkSegments.some((segment) => segment.generateStaticParams),
		hasGenerateStaticParams,
		isEdgeRuntime: isEdgeRuntime(config.runtime),
		isStaticEligible: isAppPageStaticEligible({
			dynamicConfig: config.dynamicConfig,
			hasGenerateStaticParams,
			isDynamicRoute,
			isStaticGenerationEdgeRuntime,
			revalidateSeconds: config.revalidateSeconds
		}),
		isStaticGenerationEdgeRuntime,
		revalidateSeconds: config.revalidateSeconds
	};
}
//#endregion
export { resolveAppPageInterceptSegmentConfig };
