import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { createNestedBfcacheSlotSegmentId, deriveBfcacheSegmentIdentity } from "./bfcache-identity.js";
import { APP_PAGE_DEFAULT_SEGMENT_KEY, APP_PAGE_SEGMENT_KEY, resolveAppPageRouteStateKey, resolveAppPageSemanticSegmentStateKey, resolveAppPageTemplateStateKey } from "./app-page-segment-state.js";
//#region src/server/app-page-segment-plan.ts
function requireGraphSequenceId(ids, index, kind) {
	const id = ids[index];
	if (id === void 0) throw new Error(`[vinext] Missing App Router graph ${kind} id at index ${index}`);
	return id;
}
/**
* Serialise the resolved route/render model into the BFCache identities and
* per-slot reset keys the browser treats as opaque. Route matching owns the
* semantics — which segment intercepts, which params bind it — so this layer
* only binds keys and derives identities from graph ids.
*/
function createAppPageSegmentPlan(options) {
	const identities = {};
	const graphIds = options.route.ids;
	const rootBoundaryId = graphIds ? graphIds.rootBoundary : options.rootLayoutTreePath;
	const routeResetKey = resolveAppPageRouteStateKey(options.routeSegments, options.matchedParams);
	const routePrefixStateKeys = /* @__PURE__ */ new Map();
	const resolveRoutePrefixStateKey = (treePosition) => {
		const cached = routePrefixStateKeys.get(treePosition);
		if (cached !== void 0) return cached;
		const stateKey = resolveAppPageRouteStateKey(options.routeSegments.slice(0, treePosition), options.matchedParams);
		routePrefixStateKeys.set(treePosition, stateKey);
		return stateKey;
	};
	for (const [index, layoutEntry] of options.layoutEntries.entries()) identities[layoutEntry.id] = deriveBfcacheSegmentIdentity({
		boundSegmentKey: resolveRoutePrefixStateKey(layoutEntry.treePosition),
		graphId: graphIds ? requireGraphSequenceId(graphIds.layouts, index, "layout") : layoutEntry.id,
		kind: "layout",
		rootBoundaryId
	});
	for (const [index, templateEntry] of options.templateEntries.entries()) identities[templateEntry.id] = deriveBfcacheSegmentIdentity({
		boundSegmentKey: resolveAppPageTemplateStateKey(options.routeSegments, templateEntry.treePosition, options.matchedParams),
		graphId: graphIds ? requireGraphSequenceId(graphIds.templates, index, "template") : templateEntry.id,
		kind: "template",
		rootBoundaryId
	});
	const slotBindingsById = new Map(options.slotBindings.map((binding) => [binding.slotId, binding]));
	const layoutIndicesById = new Map(options.layoutEntries.map((layoutEntry, index) => [layoutEntry.id, index]));
	const resolveOwnerLayoutGraphId = (ownerLayoutId) => {
		if (ownerLayoutId === null || !graphIds) return ownerLayoutId;
		const ownerLayoutIndex = layoutIndicesById.get(ownerLayoutId);
		if (ownerLayoutIndex === void 0) throw new Error(`[vinext] Missing App Router owner layout for ${ownerLayoutId}`);
		return requireGraphSequenceId(graphIds.layouts, ownerLayoutIndex, "layout");
	};
	const deriveSlotIdentity = (slotGraphId, slotId, slotBinding, boundSegmentKey, includeInterceptionTarget = true) => {
		const isIntercepted = includeInterceptionTarget && options.interception?.slotId === slotId;
		const interceptionTargetRouteGraphId = isIntercepted ? graphIds ? options.semanticInterceptionTargetRouteId : slotBinding.activeRouteId ?? options.interception?.targetRouteId ?? null : null;
		if (isIntercepted && graphIds && interceptionTargetRouteGraphId === null) return null;
		return deriveBfcacheSegmentIdentity({
			activeRouteGraphId: slotBinding.state !== "active" ? null : isIntercepted ? interceptionTargetRouteGraphId : null,
			boundSegmentKey,
			interceptionTargetRouteGraphId,
			kind: "slot",
			ownerLayoutGraphId: resolveOwnerLayoutGraphId(slotBinding.ownerLayoutId),
			slotGraphId,
			state: slotBinding.state
		});
	};
	const pageBinding = options.route.childrenSlot ? slotBindingsById.get(options.pageElementId) : void 0;
	if (options.route.childrenSlot && !pageBinding) throw new Error(`[vinext] Missing App Router slot binding for ${options.pageElementId}`);
	if (options.semanticPageIdentity !== void 0) {
		if (options.semanticPageIdentity !== null) identities[options.pageElementId] = deriveBfcacheSegmentIdentity({
			boundSegmentKey: options.semanticPageIdentity.boundSegmentKey,
			interceptionGraphId: options.semanticPageIdentity.interceptionGraphId,
			kind: "sibling-interception",
			rootBoundaryId,
			sourceBoundSegmentKey: options.semanticPageIdentity.sourceBoundSegmentKey,
			sourceRouteGraphId: options.semanticPageIdentity.sourceRouteGraphId
		});
	} else if (pageBinding) {
		const identity = deriveSlotIdentity(options.route.childrenSlot.id, options.pageElementId, pageBinding, routeResetKey);
		if (identity !== null) identities[options.pageElementId] = identity;
	} else {
		const pageGraphId = graphIds ? graphIds.page ?? graphIds.route : options.pageElementId;
		identities[options.pageElementId] = deriveBfcacheSegmentIdentity({
			boundSegmentKey: routeResetKey,
			graphId: pageGraphId,
			kind: "page",
			rootBoundaryId
		});
	}
	const slots = Object.entries(options.route.slots ?? {}).map(([slotKey, slot]) => {
		const targetIndex = slot.layoutIndex >= 0 ? slot.layoutIndex : options.layoutEntries.length - 1;
		const targetTreePosition = options.layoutEntries[targetIndex]?.treePosition ?? 0;
		const ownerTreePosition = slot.ownerTreePosition ?? targetTreePosition;
		const treePath = options.layoutEntries[targetIndex]?.treePath ?? "/";
		const slotId = AppElementsWire.encodeSlotId(slot.name, treePath);
		const slotBinding = slotBindingsById.get(slotId);
		if (!slotBinding) throw new Error(`[vinext] Missing App Router slot binding for ${slotId}`);
		const slotOverride = options.resolveSlotOverride(slotKey, slot.name);
		const params = slotOverride?.params ?? options.matchedParams;
		const routeSegments = slotOverride?.routeSegments ?? slot.routeSegments ?? [];
		const branchSegments = slotOverride?.branchSegments ?? routeSegments;
		const resetKey = resolveAppPageRouteStateKey(routeSegments, params);
		const ownerStateKey = resolveRoutePrefixStateKey(ownerTreePosition);
		const bindOwnerState = (segmentKey) => ownerStateKey ? JSON.stringify([ownerStateKey, segmentKey]) : segmentKey;
		const branchSegmentPositions = branchSegments.flatMap((segment, treePosition) => segment.startsWith("@") ? [] : [treePosition]);
		const overrideIdentitySegments = slotOverride?.identitySegments ?? null;
		const identitySegmentsAlignWithBranch = overrideIdentitySegments === null || overrideIdentitySegments.length === branchSegmentPositions.length;
		const semanticSegments = [];
		if (identitySegmentsAlignWithBranch) {
			const boundSegmentKeys = [];
			for (const [index, treePosition] of branchSegmentPositions.entries()) {
				const semanticSegment = overrideIdentitySegments?.[index] ?? {
					marker: null,
					paramSource: "slot",
					segment: branchSegments[treePosition]
				};
				boundSegmentKeys.push(resolveAppPageSemanticSegmentStateKey(semanticSegment, semanticSegment.paramSource === "route" ? options.matchedParams : params));
				semanticSegments.push({
					identityKey: JSON.stringify(boundSegmentKeys),
					stateKey: boundSegmentKeys[index],
					treePosition
				});
			}
			if (semanticSegments.length > 0) {
				const leafKey = slotBinding.state === "default" ? APP_PAGE_DEFAULT_SEGMENT_KEY : APP_PAGE_SEGMENT_KEY;
				semanticSegments.push({
					identityKey: JSON.stringify([...boundSegmentKeys, leafKey]),
					stateKey: leafKey,
					treePosition: branchSegments.length
				});
			}
		}
		const includedInPayload = options.includeSlot(ownerTreePosition, targetTreePosition);
		const graphId = graphIds ? graphIds.slots[slotKey] : slot.id ?? slotId;
		if (graphId === void 0) throw new Error(`[vinext] Missing App Router graph slot id for ${slotKey}`);
		const nestedBfcacheSegmentCandidates = !identitySegmentsAlignWithBranch ? [{
			identityKey: resetKey,
			stateKey: resetKey || slotBinding.state,
			treePosition: null
		}] : semanticSegments.length > 0 ? semanticSegments : [{
			identityKey: "",
			stateKey: slotBinding.state,
			treePosition: 0
		}];
		const nestedBfcacheSegments = [];
		if (includedInPayload) {
			if (identitySegmentsAlignWithBranch) identities[slotId] = deriveBfcacheSegmentIdentity({
				boundOwnerSegmentKey: ownerStateKey,
				kind: "slot-shell",
				ownerLayoutGraphId: resolveOwnerLayoutGraphId(slotBinding.ownerLayoutId),
				slotGraphId: graphId
			});
			for (const [level, segment] of nestedBfcacheSegmentCandidates.entries()) {
				const id = createNestedBfcacheSlotSegmentId(slotId, level + 1);
				if (identitySegmentsAlignWithBranch) {
					const nestedIdentity = deriveSlotIdentity(graphId, slotId, slotBinding, bindOwnerState(segment.identityKey), false);
					if (nestedIdentity !== null) identities[id] = nestedIdentity;
				}
				nestedBfcacheSegments.push({
					id,
					stateKey: segment.stateKey,
					treePosition: segment.treePosition
				});
			}
		}
		return Object.freeze({
			branchSegments,
			includedInPayload,
			key: slotKey,
			nestedBfcacheSegments: Object.freeze(nestedBfcacheSegments),
			ownerTreePosition,
			params,
			resetKey,
			routeSegments,
			slot,
			slotId,
			slotOverride,
			targetIndex
		});
	});
	return Object.freeze({
		bfcacheSegmentIdentities: Object.freeze(identities),
		routeResetKey,
		slots: Object.freeze(slots)
	});
}
//#endregion
export { createAppPageSegmentPlan };
