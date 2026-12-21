import "./app-bfcache-id.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { isNestedBfcacheSlotSegmentIdFor } from "./bfcache-identity.js";
//#region src/server/app-bfcache-identity.ts
function isBfcacheSegmentId(id) {
	const parsed = AppElementsWire.parseElementKey(id);
	return parsed?.kind === "layout" || parsed?.kind === "page" || parsed?.kind === "slot" || parsed?.kind === "template";
}
let nextBfcacheId = 0;
function rememberBfcacheId(value) {
	const match = /^_b_(\d+)_$/.exec(value);
	if (!match) return;
	nextBfcacheId = Math.max(nextBfcacheId, Number(match[1]));
}
function mintBfcacheId() {
	nextBfcacheId += 1;
	return `_b_${nextBfcacheId}_`;
}
function readAppElementsMetadata(elements) {
	try {
		return AppElementsWire.readMetadata(elements);
	} catch {
		return null;
	}
}
function collectBfcacheSegmentIds(elements, metadata) {
	const ids = new Set(Object.keys(elements));
	const parsedMetadata = metadata === void 0 ? readAppElementsMetadata(elements) : metadata;
	for (const layoutId of parsedMetadata?.layoutIds ?? []) ids.add(layoutId);
	for (const identityId of Object.keys(parsedMetadata?.bfcacheSegmentIdentities ?? {})) ids.add(identityId);
	return Array.from(ids).filter(isBfcacheSegmentId);
}
function createInitialBfcacheIdMap(elements) {
	const bfcacheIds = {};
	for (const id of collectBfcacheSegmentIds(elements)) bfcacheIds[id] = "0";
	return bfcacheIds;
}
function createBfcacheSegmentIdentityMap(options) {
	return readAppElementsMetadata(options.elements)?.bfcacheSegmentIdentities ?? {};
}
function createInitialBfcacheMaps(options) {
	const metadata = options.metadata;
	const bfcacheIds = {};
	for (const id of collectBfcacheSegmentIds(options.elements, metadata)) bfcacheIds[id] = "0";
	return {
		bfcacheIds,
		identities: metadata.bfcacheSegmentIdentities
	};
}
function createNextBfcacheIdMap(options) {
	const current = options.reuseCurrent === false ? {} : options.current;
	for (const value of Object.values(current)) rememberBfcacheId(value);
	for (const value of Object.values(options.restored ?? {})) rememberBfcacheId(value);
	const currentMetadata = readAppElementsMetadata(options.currentElements);
	const nextMetadata = readAppElementsMetadata(options.elements);
	const ids = {};
	for (const id of collectBfcacheSegmentIds(options.elements, nextMetadata)) {
		const currentIdentity = currentMetadata?.bfcacheSegmentIdentities[id];
		const nextIdentity = nextMetadata?.bfcacheSegmentIdentities[id];
		const currentValue = currentIdentity !== void 0 && currentIdentity === nextIdentity ? current[id] : void 0;
		const value = (nextIdentity === void 0 ? void 0 : options.restored?.[id]) ?? currentValue ?? mintBfcacheId();
		ids[id] = value;
		rememberBfcacheId(value);
	}
	return ids;
}
function preserveBfcacheIdsForMergedElements(options) {
	const ids = {};
	const preservePreviousIds = new Set(options.preservePreviousIds ?? []);
	const preservedElementIds = new Set(options.preservedElementIds ?? []);
	const preservedParentIds = [...preservedElementIds];
	const identities = createBfcacheSegmentIdentityMap({ elements: options.elements });
	for (const id of collectBfcacheSegmentIds(options.elements)) {
		const isPreservedNestedSegment = preservedParentIds.some((parentId) => isNestedBfcacheSlotSegmentIdFor(id, parentId));
		const value = (preservedElementIds.has(id) || isPreservedNestedSegment) && identities[id] === void 0 ? mintBfcacheId() : preservePreviousIds.has(id) || isPreservedNestedSegment ? options.previous[id] ?? options.next[id] : options.next[id] ?? options.previous[id];
		if (value === void 0) continue;
		ids[id] = value;
		rememberBfcacheId(value);
	}
	return ids;
}
//#endregion
export { createBfcacheSegmentIdentityMap, createInitialBfcacheIdMap, createInitialBfcacheMaps, createNextBfcacheIdMap, isBfcacheSegmentId, preserveBfcacheIdsForMergedElements };
