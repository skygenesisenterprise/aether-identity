import { matchRoutePattern } from "../routing/route-pattern.js";
import "./app-rsc-route-matching.js";
//#region src/server/app-page-navigation-params.ts
function resolveSlotParamOverrides(route, routePath) {
	const overrides = {};
	const slots = route.slots;
	if (slots) {
		let urlParts = null;
		const routeParamSet = collectParamNameSet(route.params);
		for (const [slotKey, slot] of Object.entries(slots)) {
			const patternParts = slot.slotPatternParts;
			const paramNames = slot.slotParamNames;
			if (!patternParts || patternParts.length === 0) continue;
			if (paramNames && paramNames.every((name) => routeParamSet.has(name))) continue;
			if (urlParts === null) urlParts = routePath.split("/").filter(Boolean);
			const matched = matchRoutePattern(urlParts, patternParts);
			if (!matched) continue;
			overrides[slotKey] = matched;
		}
	}
	return Object.keys(overrides).length > 0 ? overrides : null;
}
function mergeAppPageParams(target, source) {
	for (const [key, value] of Object.entries(source)) target[key] = value;
}
function isDefaultExportModule(module) {
	return typeof module === "object" && module !== null;
}
function hasDefaultExport(module) {
	if (!isDefaultExportModule(module)) return false;
	return module?.default !== null && module?.default !== void 0;
}
function resolveAppPageNavigationParams(route, routeParams, routePath, opts) {
	const navigationParams = { ...routeParams };
	const slotParamOverrides = resolveSlotParamOverrides(route, routePath);
	for (const [slotKey, slot] of Object.entries(route.slots ?? {})) {
		const isInterceptedSlot = opts?.interceptSlotKey === slotKey && opts.interceptSlotKey !== "__vinext_page_intercept" && hasDefaultExport(opts.interceptPage);
		if (!isInterceptedSlot && !hasDefaultExport(slot.page) && !hasDefaultExport(slot.default) && !slot.__loadPage && !slot.__loadDefault) continue;
		mergeAppPageParams(navigationParams, isInterceptedSlot ? opts?.interceptParams ?? routeParams : slotParamOverrides?.[slotKey] ?? routeParams);
	}
	return navigationParams;
}
function collectParamNameSet(params) {
	const set = /* @__PURE__ */ new Set();
	if (params) for (const name of params) set.add(name);
	return set;
}
//#endregion
export { resolveAppPageNavigationParams, resolveSlotParamOverrides };
