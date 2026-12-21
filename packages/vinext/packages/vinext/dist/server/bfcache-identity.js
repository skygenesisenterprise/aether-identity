//#region src/server/bfcache-identity.ts
const NESTED_BFCACHE_SLOT_SEGMENT_PREFIX = "slot:\0vinext_bfcache_segment_";
function createNestedBfcacheSlotParentPrefix(parentSlotId) {
	const encodedParent = encodeURIComponent(parentSlotId);
	return `${NESTED_BFCACHE_SLOT_SEGMENT_PREFIX}${encodedParent.length}_${encodedParent}_`;
}
function createNestedBfcacheSlotSegmentId(parentSlotId, level) {
	return `${createNestedBfcacheSlotParentPrefix(parentSlotId)}${level}:/`;
}
function isNestedBfcacheSlotSegmentId(id) {
	return id.startsWith(NESTED_BFCACHE_SLOT_SEGMENT_PREFIX);
}
function isNestedBfcacheSlotSegmentIdFor(id, parentSlotId) {
	return isNestedBfcacheSlotSegmentId(id) && id.startsWith(createNestedBfcacheSlotParentPrefix(parentSlotId));
}
/**
* Activity key for a route segment whose directory has no layout of its own.
* Next.js keeps a layout-router Activity list at every segment level, implicit
* layouts included, keyed by the child segment. The tag keeps these keys apart
* from identity strings, whose kinds never use it, and from BFCache ids.
*/
function createBfcacheChildSegmentStateKey(segmentPathKey) {
	return JSON.stringify(["segment", segmentPathKey]);
}
function deriveBfcacheSegmentIdentity(descriptor) {
	switch (descriptor.kind) {
		case "page":
		case "layout":
		case "template": return JSON.stringify([
			descriptor.kind,
			descriptor.graphId,
			descriptor.rootBoundaryId,
			descriptor.boundSegmentKey
		]);
		case "slot-shell": return JSON.stringify([
			"slot-shell",
			descriptor.slotGraphId,
			descriptor.ownerLayoutGraphId,
			descriptor.boundOwnerSegmentKey
		]);
		case "slot": return JSON.stringify([
			"slot",
			descriptor.slotGraphId,
			descriptor.ownerLayoutGraphId,
			descriptor.state,
			descriptor.activeRouteGraphId,
			descriptor.interceptionTargetRouteGraphId,
			descriptor.boundSegmentKey
		]);
		case "sibling-interception": return JSON.stringify([
			"sibling-interception",
			descriptor.sourceRouteGraphId,
			descriptor.interceptionGraphId,
			descriptor.rootBoundaryId,
			descriptor.boundSegmentKey,
			descriptor.sourceBoundSegmentKey
		]);
	}
}
//#endregion
export { createBfcacheChildSegmentStateKey, createNestedBfcacheSlotSegmentId, deriveBfcacheSegmentIdentity, isNestedBfcacheSlotSegmentId, isNestedBfcacheSlotSegmentIdFor };
