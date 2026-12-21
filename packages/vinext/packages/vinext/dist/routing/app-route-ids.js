//#region src/routing/app-route-ids.ts
function createAppRouteGraphInterceptionId(slotId, sourcePattern, targetPattern) {
	return `interception:${slotId}:${sourcePattern}->${targetPattern}`;
}
//#endregion
export { createAppRouteGraphInterceptionId };
