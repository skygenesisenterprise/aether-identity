"use client";
import { notFound } from "./navigation-errors.js";
import { getBfcacheIdMapContext, getBfcacheSegmentIdContext } from "./navigation-context-state.js";
import { APP_BFCACHE_SEGMENT_IDENTITIES_KEY, AppElementsWire, UNMATCHED_SLOT } from "../server/app-elements-wire.js";
import { readOptimisticStateKeyRebinder } from "../server/app-elements.js";
import { isNestedBfcacheSlotSegmentId, isNestedBfcacheSlotSegmentIdFor } from "../server/bfcache-identity.js";
import "./navigation-server.js";
import * as React$1 from "react";
import { Fragment as Fragment$1, jsx } from "react/jsx-runtime";
//#region src/shims/slot.tsx
const EMPTY_ELEMENTS = Object.freeze({});
const warnedMissingEntryIds = /* @__PURE__ */ new Set();
const warnedTransportMetadataEntryIds = /* @__PURE__ */ new Set();
/**
* Holds resolved AppElements (not a Promise). React 19's use(Promise) during
* hydration triggers "async Client Component" for native Promises that lack
* React's internal .status property. Storing resolved values sidesteps this.
*/
const ElementsContext = React$1.createContext(EMPTY_ELEMENTS);
const ChildrenContext = React$1.createContext(null);
const ParallelSlotsContext = React$1.createContext(null);
/**
* The query the server rendered a Slot's element with. Client pages read it
* (see `client-page-root.tsx`), so a page that first renders under a later
* navigation (a kept branch a refresh fetched from its own URL, or one still
* streaming when an intercepted navigation keeps it) reads its own response's
* query.
*/
const RenderedSearchContext = React$1.createContext(void 0);
const renderedSearchByElement = /* @__PURE__ */ new WeakMap();
/** Record the query the server rendered these elements with. */
function setAppElementsRenderedSearch(elements, search) {
	for (const element of Object.values(elements)) if (typeof element === "object" && element !== null) renderedSearchByElement.set(element, search);
}
/**
* Bind a payload's elements to the snapshot of the navigation that delivers
* them, unless they already carry a query (a merged supplemental refresh, or
* an element an earlier payload delivered). Read at render time, so a query
* that arrives after the head (initial hydration) is still seen.
*/
function bindAppElementsRenderedSearch(elements, snapshot) {
	for (const element of Object.values(elements)) if (typeof element === "object" && element !== null && !renderedSearchByElement.has(element)) renderedSearchByElement.set(element, snapshot);
}
function getElementRenderedSearch(element) {
	if (typeof element !== "object" || element === null) return void 0;
	const source = renderedSearchByElement.get(element);
	return typeof source === "object" ? source.renderedSearch ?? source.search : source;
}
const BfcacheIdMapContext = getBfcacheIdMapContext();
const BfcacheSegmentIdContext = getBfcacheSegmentIdContext();
const EMPTY_BFCACHE_STATE_KEYS = Object.freeze({});
const MAX_BFCACHE_SLOT_ENTRIES_WITH_CACHE_COMPONENTS = 3;
const MAX_BFCACHE_SLOT_ENTRIES_WITHOUT_CACHE_COMPONENTS = 1;
const rootBfcacheRetainedKeysReports = /* @__PURE__ */ new Map();
function isBfcacheIdentityRetained(identity) {
	return hasBfcacheRetainedKey(rootBfcacheRetainedKeysReports, identity);
}
function hasBfcacheRetainedKey(reports, identity) {
	for (const report of reports.values()) {
		if (report.keys.includes(identity) || report.hiddenKeys.includes(identity)) return true;
		if (hasBfcacheRetainedKey(report.activeReports, identity)) return true;
	}
	return false;
}
const BfcacheRetainedKeysContext = React$1.createContext(rootBfcacheRetainedKeysReports);
function collectBfcacheRetainedKeys(reports, keys) {
	for (const report of reports.values()) {
		for (const key of report.keys) keys.add(key);
		for (const key of report.hiddenKeys) keys.add(key);
		collectBfcacheRetainedKeys(report.activeReports, keys);
	}
}
const BfcacheIdentityMapContext = React$1.createContext(EMPTY_BFCACHE_STATE_KEYS);
function isCacheComponentsEnabled() {
	return String(process.env.__NEXT_CACHE_COMPONENTS) === "true";
}
function getBfcacheSlotEntryLimit() {
	return isCacheComponentsEnabled() ? MAX_BFCACHE_SLOT_ENTRIES_WITH_CACHE_COMPONENTS : MAX_BFCACHE_SLOT_ENTRIES_WITHOUT_CACHE_COMPONENTS;
}
function normalizeBfcacheSlotEntryLimit(maxEntries) {
	if (!Number.isFinite(maxEntries)) return 1;
	return Math.max(1, Math.trunc(maxEntries));
}
function updateBfcacheSlotEntryOrder(previousOrder, activeStateKey, maxEntries = getBfcacheSlotEntryLimit()) {
	const entryLimit = normalizeBfcacheSlotEntryLimit(maxEntries);
	const nextOrder = [activeStateKey];
	for (const stateKey of previousOrder) {
		if (nextOrder.length >= entryLimit) break;
		if (stateKey === activeStateKey) continue;
		nextOrder.push(stateKey);
	}
	return nextOrder;
}
function pruneBfcacheSlotEntrySnapshots(snapshotsByStateKey, retainedOrder) {
	const retainedKeys = new Set(retainedOrder);
	for (const stateKey of snapshotsByStateKey.keys()) if (!retainedKeys.has(stateKey)) snapshotsByStateKey.delete(stateKey);
}
function haveSameBfcacheSlotEntryOrder(left, right) {
	if (left.length !== right.length) return false;
	for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return false;
	return true;
}
function stageBfcacheSlotEntryForRender(committedSnapshots, committedOrder, activeEntry, maxEntries = getBfcacheSlotEntryLimit()) {
	const snapshots = new Map(committedSnapshots);
	snapshots.set(activeEntry.stateKey, activeEntry);
	const order = updateBfcacheSlotEntryOrder(committedOrder, activeEntry.stateKey, maxEntries);
	pruneBfcacheSlotEntrySnapshots(snapshots, order);
	return {
		entries: order.map((stateKey) => snapshots.get(stateKey)).filter((entry) => entry !== void 0),
		order,
		snapshots
	};
}
function isArtifactCompatibilityEnvelopeValue(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return "schemaVersion" in value && "appElementsSchemaVersion" in value && "rscPayloadSchemaVersion" in value && "graphVersion" in value && "deploymentVersion" in value && "rootBoundaryId" in value && "renderEpoch" in value;
}
function isSlotBindingValue(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return "ownerLayoutId" in value && "slotId" in value && "state" in value;
}
function isSlotBindingListValue(value) {
	return Array.isArray(value) && value.length > 0 && value.every(isSlotBindingValue);
}
function isSkippedLayoutIdsMetadataValue(id, value) {
	return id === "__skippedLayoutIds" && Array.isArray(value) && value.every((entry) => typeof entry === "string");
}
function isBfcacheSegmentIdentitiesMetadataValue(id, value) {
	if (id !== "__bfcacheSegmentIdentities" || typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return Object.entries(value).every(([elementId, identity]) => {
		const parsed = AppElementsWire.parseElementKey(elementId);
		return parsed !== null && parsed.kind !== "route" && typeof identity === "string";
	});
}
function isInterceptionMetadataValue(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return "sourceMatchedUrl" in value && typeof value.sourceMatchedUrl === "string" && "sourceRouteId" in value && typeof value.sourceRouteId === "string" && "slotId" in value && typeof value.slotId === "string" && "targetMatchedUrl" in value && typeof value.targetMatchedUrl === "string" && "targetRouteId" in value && typeof value.targetRouteId === "string";
}
function isCacheEntryReuseProofValue(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return "kind" in value && value.kind === "runtime-cache-entry" && "decision" in value;
}
function isTransportMetadataValue(id, value) {
	return isBfcacheSegmentIdentitiesMetadataValue(id, value) || isArtifactCompatibilityEnvelopeValue(value) || isCacheEntryReuseProofValue(value) || isInterceptionMetadataValue(value) || isSkippedLayoutIdsMetadataValue(id, value) || isSlotBindingListValue(value);
}
function warnTransportMetadataEntry(id) {
	if (process.env.NODE_ENV === "production") return;
	if (warnedTransportMetadataEntryIds.has(id)) return;
	warnedTransportMetadataEntryIds.add(id);
	console.warn("[vinext] Transport metadata value found under App Router render entry: " + id);
}
/**
* Provider stack for Activity-retained BFCache entries. Each retained entry
* re-provides the elements, state-key map, and segment id it was captured with,
* falling back to the live boundary values for entries that predate per-entry
* capture.
*/
function BfcacheEntryProviders({ entry, fallbackElements, fallbackSegmentId, fallbackStateKeyMap, retainedKeysReports, SegmentContext }) {
	return /* @__PURE__ */ jsx(BfcacheIdentityMapContext.Provider, {
		value: entry.stateKeyMap ?? fallbackStateKeyMap,
		children: /* @__PURE__ */ jsx(ElementsContext.Provider, {
			value: entry.elements ?? fallbackElements,
			children: /* @__PURE__ */ jsx(SegmentContext.Provider, {
				value: entry.segmentId ?? fallbackSegmentId,
				children: /* @__PURE__ */ jsx(BfcacheRetainedKeysContext.Provider, {
					value: retainedKeysReports,
					children: entry.content
				})
			})
		})
	});
}
function useBfcacheSlotEntries(listId, activeEntry) {
	const snapshotsByStateKey = React$1.useRef(/* @__PURE__ */ new Map());
	const [entryOrder, setEntryOrder] = React$1.useState(() => [activeEntry.stateKey]);
	const [retainedKeysReportsByStateKey] = React$1.useState(() => /* @__PURE__ */ new Map());
	const getRetainedKeysReports = (stateKey) => {
		let reports = retainedKeysReportsByStateKey.get(stateKey);
		if (!reports) {
			reports = /* @__PURE__ */ new Map();
			retainedKeysReportsByStateKey.set(stateKey, reports);
		}
		return reports;
	};
	const committedSnapshots = snapshotsByStateKey.current;
	const staged = stageBfcacheSlotEntryForRender(committedSnapshots, entryOrder, activeEntry);
	for (const [index, entry] of staged.entries.entries()) {
		if (entry.stateKey === activeEntry.stateKey || entry.retainedKeys) continue;
		const retainedKeys = /* @__PURE__ */ new Set([entry.stateKey]);
		collectBfcacheRetainedKeys(getRetainedKeysReports(entry.stateKey), retainedKeys);
		const hiddenEntry = {
			...entry,
			retainedKeys: [...retainedKeys]
		};
		staged.entries[index] = hiddenEntry;
		staged.snapshots.set(entry.stateKey, hiddenEntry);
	}
	const nextOrder = staged.order;
	const orderChanged = !haveSameBfcacheSlotEntryOrder(entryOrder, nextOrder);
	React$1.useLayoutEffect(() => {
		snapshotsByStateKey.current = staged.snapshots;
		for (const stateKey of retainedKeysReportsByStateKey.keys()) if (!staged.snapshots.has(stateKey)) retainedKeysReportsByStateKey.delete(stateKey);
	}, [retainedKeysReportsByStateKey, staged.snapshots]);
	const hiddenKeys = [...new Set(staged.entries.flatMap((entry) => entry.retainedKeys ?? []))];
	const enclosingReports = React$1.useContext(BfcacheRetainedKeysContext);
	const report = {
		activeReports: getRetainedKeysReports(activeEntry.stateKey),
		hiddenKeys,
		keys: staged.entries.map((entry) => entry.stateKey)
	};
	React$1.useLayoutEffect(() => {
		enclosingReports.set(listId, report);
	});
	if (process.env.NODE_ENV !== "production" && !staged.snapshots.has(activeEntry.stateKey)) throw new Error("BFCache Activity slot is missing the active entry snapshot");
	if (orderChanged) setEntryOrder(nextOrder);
	return {
		entries: staged.entries,
		getRetainedKeysReports
	};
}
function BfcacheActivitySlotBoundary({ activeStateKey, content, elements, id, SegmentContext, stateKeyMap }) {
	const { entries: renderEntries, getRetainedKeysReports } = useBfcacheSlotEntries(id, {
		content,
		elements,
		segmentId: id,
		stateKey: activeStateKey,
		stateKeyMap
	});
	return /* @__PURE__ */ jsx(Fragment$1, { children: renderEntries.map((entry) => /* @__PURE__ */ jsx(React$1.Activity, {
		mode: entry.stateKey === activeStateKey ? "visible" : "hidden",
		children: /* @__PURE__ */ jsx(BfcacheEntryProviders, {
			entry,
			fallbackElements: elements,
			fallbackSegmentId: id,
			fallbackStateKeyMap: stateKeyMap,
			retainedKeysReports: getRetainedKeysReports(entry.stateKey),
			SegmentContext
		})
	}, entry.stateKey)) });
}
/**
* Adds a nested segment-owned Activity cache inside a flattened AppElements
* entry. Named parallel routes are transported as one slot value, but Next.js
* retains each descendant segment independently. This boundary recreates that
* ownership without requiring a separate wire entry for every nested segment.
*/
function BfcacheSegmentBoundary({ children, id, stateKey }) {
	const elements = React$1.useContext(ElementsContext);
	const identityMap = React$1.useContext(BfcacheIdentityMapContext);
	const activeStateKey = resolveBfcacheSegmentStateKey(id, identityMap, React$1.useContext(BfcacheIdMapContext));
	if (!BfcacheSegmentIdContext || activeStateKey === void 0) return /* @__PURE__ */ jsx(React$1.Fragment, { children }, stateKey);
	if (!isCacheComponentsEnabled()) return /* @__PURE__ */ jsx(BfcacheSegmentIdContext.Provider, {
		value: id,
		children
	}, activeStateKey);
	return /* @__PURE__ */ jsx(BfcacheActivitySlotBoundary, {
		activeStateKey,
		content: children,
		elements,
		id,
		SegmentContext: BfcacheSegmentIdContext,
		stateKeyMap: identityMap
	});
}
/**
* Retains a layout's children across navigations that change which segment
* they render. Each child keeps its own wrappers, so a page and a nested layout
* give the layout's children different element shapes, and a retention list
* inside the child would remount with them. Next.js keeps this Activity list in
* the parent's layout router, above the child's boundaries, so a page left for a
* sibling with its own layout keeps its state when navigating back.
*/
function BfcacheChildrenBoundary({ children, id, stateKey }) {
	if (!BfcacheIdMapContext || !BfcacheSegmentIdContext || !isCacheComponentsEnabled()) return /* @__PURE__ */ jsx(Fragment$1, { children });
	return /* @__PURE__ */ jsx(BfcacheChildrenActivityBoundary, {
		id,
		IdMapContext: BfcacheIdMapContext,
		SegmentContext: BfcacheSegmentIdContext,
		stateKey,
		children
	});
}
function BfcacheChildrenActivityBoundary({ children, id, IdMapContext, SegmentContext, stateKey }) {
	const elements = React$1.useContext(ElementsContext);
	const identityMap = React$1.useContext(BfcacheIdentityMapContext);
	const bfcacheIdMap = React$1.useContext(IdMapContext);
	const segmentId = React$1.useContext(SegmentContext);
	const rebindStateKey = readOptimisticStateKeyRebinder(elements);
	const activeStateKey = stateKey !== void 0 ? rebindStateKey?.(stateKey) ?? stateKey : id === void 0 ? void 0 : resolveBfcacheSegmentStateKey(id, identityMap, bfcacheIdMap);
	if (segmentId === null || activeStateKey === void 0) return /* @__PURE__ */ jsx(Fragment$1, { children });
	return /* @__PURE__ */ jsx(BfcacheActivitySlotBoundary, {
		activeStateKey,
		content: children,
		elements,
		id: segmentId,
		SegmentContext,
		stateKeyMap: identityMap
	});
}
function getNonCacheComponentsSegmentKey(id, activeStateKey) {
	const parsed = AppElementsWire.parseElementKey(id);
	return parsed !== null && parsed.kind !== "route" ? activeStateKey : void 0;
}
function resolveBfcacheSegmentStateKey(id, identityMap, bfcacheIdMap) {
	return identityMap[id] ?? bfcacheIdMap?.[id];
}
function BfcacheSlotBoundary({ content, id }) {
	const SegmentContext = BfcacheSegmentIdContext;
	const elements = React$1.useContext(ElementsContext);
	const identityMap = React$1.useContext(BfcacheIdentityMapContext);
	const activeStateKey = resolveBfcacheSegmentStateKey(id, identityMap, React$1.useContext(BfcacheIdMapContext));
	if (!SegmentContext) return /* @__PURE__ */ jsx(Fragment$1, { children: content });
	if (activeStateKey === void 0) return /* @__PURE__ */ jsx(SegmentContext.Provider, {
		value: id,
		children: content
	});
	if (!isCacheComponentsEnabled()) return /* @__PURE__ */ jsx(SegmentContext.Provider, {
		value: id,
		children: content
	}, getNonCacheComponentsSegmentKey(id, activeStateKey));
	return /* @__PURE__ */ jsx(BfcacheActivitySlotBoundary, {
		activeStateKey,
		content,
		elements,
		id,
		SegmentContext,
		stateKeyMap: identityMap
	});
}
function mergeElements(prev, next, options = {}) {
	const clearAbsentSlots = typeof options === "boolean" ? options : options.clearAbsentSlots ?? false;
	const preserveAbsentSlots = typeof options === "boolean" ? !options : options.preserveAbsentSlots ?? true;
	const preserveElementIds = typeof options === "boolean" ? [] : options.preserveElementIds ?? [];
	const preserveElementSeedIds = typeof options === "boolean" ? [] : options.preserveElementSeedIds ?? [];
	const preservePreviousSlotIds = typeof options === "boolean" ? [] : options.preservePreviousSlotIds ?? [];
	const merged = { ...next };
	const preservedIdentityIds = /* @__PURE__ */ new Set();
	for (const id of preserveElementIds) if (Object.hasOwn(prev, id)) {
		const value = prev[id];
		if (value !== void 0) {
			merged[id] = value;
			preservedIdentityIds.add(id);
		}
	}
	for (const id of preserveElementSeedIds) {
		if (preservedIdentityIds.has(id) || !Object.hasOwn(prev, id)) continue;
		const value = prev[id];
		if (value !== void 0) merged[id] = value;
	}
	const slotKeys = new Set([...Object.keys(prev), ...Object.keys(next)].filter((key) => AppElementsWire.isSlotId(key) && !isNestedBfcacheSlotSegmentId(key)));
	if (clearAbsentSlots) {
		for (const key of slotKeys) if (!Object.hasOwn(next, key)) delete merged[key];
	} else if (preserveAbsentSlots) {
		for (const key of slotKeys) if (!Object.hasOwn(merged, key) && Object.hasOwn(prev, key)) {
			const value = prev[key];
			if (value !== void 0) {
				merged[key] = value;
				preservedIdentityIds.add(key);
			}
		}
	}
	for (const id of preservePreviousSlotIds) {
		if (!AppElementsWire.isSlotId(id)) continue;
		if (!Object.hasOwn(prev, id)) continue;
		const value = prev[id];
		if (value !== void 0 && value !== UNMATCHED_SLOT) {
			merged[id] = value;
			preservedIdentityIds.add(id);
			for (const nestedId of Object.keys(prev)) {
				if (!isNestedBfcacheSlotSegmentIdFor(nestedId, id)) continue;
				const nestedValue = prev[nestedId];
				if (nestedValue !== void 0) merged[nestedId] = nestedValue;
				preservedIdentityIds.add(nestedId);
			}
		}
	}
	if (preservedIdentityIds.size > 0) {
		const previousIdentityValue = prev[APP_BFCACHE_SEGMENT_IDENTITIES_KEY];
		const nextIdentityValue = next[APP_BFCACHE_SEGMENT_IDENTITIES_KEY];
		const hasPreviousIdentities = isBfcacheSegmentIdentitiesMetadataValue(APP_BFCACHE_SEGMENT_IDENTITIES_KEY, previousIdentityValue);
		const hasNextIdentities = isBfcacheSegmentIdentitiesMetadataValue(APP_BFCACHE_SEGMENT_IDENTITIES_KEY, nextIdentityValue);
		const previousIdentities = hasPreviousIdentities ? { ...previousIdentityValue } : {};
		const mergedIdentities = hasNextIdentities ? { ...nextIdentityValue } : {};
		const identityIds = /* @__PURE__ */ new Set([...Object.keys(previousIdentities), ...Object.keys(mergedIdentities)]);
		const preservedParentIds = new Set(preservedIdentityIds);
		for (const parentId of preservedParentIds) for (const identityId of identityIds) if (isNestedBfcacheSlotSegmentIdFor(identityId, parentId)) preservedIdentityIds.add(identityId);
		for (const id of preservedIdentityIds) {
			const previousIdentity = previousIdentities[id];
			if (previousIdentity === void 0) delete mergedIdentities[id];
			else mergedIdentities[id] = previousIdentity;
		}
		if (hasPreviousIdentities || hasNextIdentities) merged[APP_BFCACHE_SEGMENT_IDENTITIES_KEY] = mergedIdentities;
	}
	return merged;
}
function Slot({ id, children, parallelSlots }) {
	const elements = React$1.useContext(ElementsContext);
	if (!Object.hasOwn(elements, id)) {
		if (process.env.NODE_ENV !== "production" && !AppElementsWire.isSlotId(id)) {
			if (!warnedMissingEntryIds.has(id)) {
				warnedMissingEntryIds.add(id);
				console.warn("[vinext] Missing App Router element entry during render: " + id);
			}
		}
		return null;
	}
	const element = elements[id];
	if (isTransportMetadataValue(id, element)) {
		warnTransportMetadataEntry(id);
		return null;
	}
	if (element === UNMATCHED_SLOT) notFound();
	if (element === null) return null;
	const content = /* @__PURE__ */ jsx(RenderedSearchContext.Provider, {
		value: getElementRenderedSearch(element),
		children: /* @__PURE__ */ jsx(ParallelSlotsContext.Provider, {
			value: parallelSlots ?? null,
			children: /* @__PURE__ */ jsx(ChildrenContext.Provider, {
				value: children ?? null,
				children: element
			})
		})
	});
	return BfcacheIdMapContext && BfcacheSegmentIdContext ? /* @__PURE__ */ jsx(BfcacheSlotBoundary, {
		id,
		content
	}) : content;
}
function Children() {
	return React$1.useContext(ChildrenContext);
}
function ParallelSlot({ name }) {
	return React$1.useContext(ParallelSlotsContext)?.[name] ?? null;
}
//#endregion
export { BfcacheChildrenBoundary, BfcacheIdentityMapContext, BfcacheSegmentBoundary, Children, ChildrenContext, ElementsContext, ParallelSlot, ParallelSlotsContext, RenderedSearchContext, Slot, UNMATCHED_SLOT, bindAppElementsRenderedSearch, getNonCacheComponentsSegmentKey, isBfcacheIdentityRetained, mergeElements, resolveBfcacheSegmentStateKey, setAppElementsRenderedSearch, stageBfcacheSlotEntryForRender, updateBfcacheSlotEntryOrder };
