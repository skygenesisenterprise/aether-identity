import { isCatchAllSegment, isOptionalCatchAllSegment } from "../routing/utils.js";
//#region src/server/app-page-segment-state.ts
const APP_PAGE_SEGMENT_KEY = "__PAGE__";
const APP_PAGE_DEFAULT_SEGMENT_KEY = "__DEFAULT__";
function isDynamicSegment(segment) {
	return segment.startsWith("[") && segment.endsWith("]") && !segment.includes(".");
}
function isAppPageRouteGroupSegment(segment) {
	return segment.startsWith("(") && segment.endsWith(")");
}
function canonicalizeAppPageParam(value) {
	try {
		return encodeURIComponent(decodeURIComponent(value));
	} catch {
		return value;
	}
}
function canonicalizeAppPageParams(params) {
	for (const key of Object.keys(params)) {
		const value = params[key];
		params[key] = Array.isArray(value) ? value.map(canonicalizeAppPageParam) : canonicalizeAppPageParam(value);
	}
}
function formatParamSegmentValue(value) {
	if (Array.isArray(value)) return value.join("/");
	return value;
}
function readSegmentParam(segment) {
	if (isOptionalCatchAllSegment(segment)) return {
		name: segment.slice(5, -2),
		type: "oc"
	};
	if (isCatchAllSegment(segment)) return {
		name: segment.slice(4, -1),
		type: "c"
	};
	if (isDynamicSegment(segment)) return {
		name: segment.slice(1, -1),
		type: "d"
	};
	return null;
}
function formatSegmentStateParamValue(param, params, fallbackSegment) {
	const value = params[param.name];
	if (param.type === "oc" && (value === void 0 || Array.isArray(value) && value.length === 0)) return "";
	return formatParamSegmentValue(value) ?? fallbackSegment;
}
function resolveSingleSegmentStateKey(segment, params) {
	const param = readSegmentParam(segment);
	if (!param) return segment;
	return `${param.name}|${formatSegmentStateParamValue(param, params, segment)}|${param.type}`;
}
const SEGMENT_PARAM_TYPES = [
	"d",
	"c",
	"oc"
];
function formatSegmentParamPattern(param) {
	if (param.type === "oc") return `[[...${param.name}]]`;
	if (param.type === "c") return `[...${param.name}]`;
	return `[${param.name}]`;
}
/**
* Rebinds segment state keys and BFCache identities resolved with one set of
* params to another. Keys are JSON arrays of segment keys, nested to any
* depth, so each whole segment key is compared with the param tokens
* `resolveSingleSegmentStateKey` produced for the learned params; only those
* whose value differs are replaced. Returns null when no token changes.
*/
function createAppPageSegmentStateKeyRebinder(fromParams, toParams) {
	const tokens = /* @__PURE__ */ new Map();
	for (const name of /* @__PURE__ */ new Set([...Object.keys(fromParams), ...Object.keys(toParams)])) for (const type of SEGMENT_PARAM_TYPES) {
		const param = {
			name,
			type
		};
		const fallbackSegment = formatSegmentParamPattern(param);
		const from = formatSegmentStateParamValue(param, fromParams, fallbackSegment);
		const to = formatSegmentStateParamValue(param, toParams, fallbackSegment);
		if (from !== to) tokens.set(`${name}|${from}|${type}`, `${name}|${to}|${type}`);
	}
	if (tokens.size === 0) return null;
	const rebind = (stateKey) => {
		const token = tokens.get(stateKey);
		if (token !== void 0) return token;
		if (!stateKey.startsWith("[")) return stateKey;
		let parts;
		try {
			parts = JSON.parse(stateKey);
		} catch {
			return stateKey;
		}
		if (!Array.isArray(parts)) return stateKey;
		let changed = false;
		const rebound = parts.map((part) => {
			if (typeof part !== "string") return part;
			const next = rebind(part);
			if (next !== part) changed = true;
			return next;
		});
		return changed ? JSON.stringify(rebound) : stateKey;
	};
	return rebind;
}
function resolveAppPageChildSegments(routeSegments, treePosition, params) {
	const rawSegments = routeSegments.slice(treePosition);
	const resolvedSegments = [];
	for (const segment of rawSegments) {
		if (isOptionalCatchAllSegment(segment)) {
			const paramValue = params[segment.slice(5, -2)];
			if (Array.isArray(paramValue) && paramValue.length === 0) continue;
			const resolvedValue = formatParamSegmentValue(paramValue);
			if (resolvedValue !== void 0) resolvedSegments.push(resolvedValue);
			continue;
		}
		if (isCatchAllSegment(segment)) {
			const paramName = segment.slice(4, -1);
			resolvedSegments.push(formatParamSegmentValue(params[paramName]) ?? segment);
			continue;
		}
		if (isDynamicSegment(segment)) {
			const paramName = segment.slice(1, -1);
			resolvedSegments.push(formatParamSegmentValue(params[paramName]) ?? segment);
			continue;
		}
		resolvedSegments.push(segment);
	}
	resolvedSegments.push(APP_PAGE_SEGMENT_KEY);
	return resolvedSegments;
}
function resolveAppPageSegmentStateKey(routeSegments, treePosition, params) {
	for (const segment of routeSegments.slice(treePosition)) if (!isAppPageRouteGroupSegment(segment)) return resolveSingleSegmentStateKey(segment, params);
	return "";
}
function resolveAppPageSemanticSegmentStateKey(semanticSegment, params) {
	const { marker, segment } = semanticSegment;
	if (isAppPageRouteGroupSegment(segment)) return segment;
	const stateKey = resolveSingleSegmentStateKey(segment, params);
	return marker ? JSON.stringify([marker, stateKey]) : stateKey;
}
function resolveAppPageRouteStateKey(routeSegments, params) {
	const statePath = [];
	for (const segment of routeSegments) if (!isAppPageRouteGroupSegment(segment)) statePath.push(resolveSingleSegmentStateKey(segment, params));
	return statePath.length > 0 ? JSON.stringify(statePath) : "";
}
function resolveAppPagePatternStateKey(patternParts, params) {
	return resolveAppPageRouteStateKey(patternParts.map((part) => {
		if (!part.startsWith(":")) return part;
		if (part.endsWith("*")) return `[[...${part.slice(1, -1)}]]`;
		if (part.endsWith("+")) return `[...${part.slice(1, -1)}]`;
		return `[${part.slice(1)}]`;
	}), params);
}
function resolveAppPageTemplateStateKey(routeSegments, treePosition, params) {
	const end = treePosition < routeSegments.length ? treePosition + 1 : routeSegments.length;
	const statePath = routeSegments.slice(0, end).map((segment) => resolveSingleSegmentStateKey(segment, params));
	return statePath.length > 0 ? JSON.stringify(statePath) : "";
}
//#endregion
export { APP_PAGE_DEFAULT_SEGMENT_KEY, APP_PAGE_SEGMENT_KEY, canonicalizeAppPageParams, createAppPageSegmentStateKeyRebinder, isAppPageRouteGroupSegment, resolveAppPageChildSegments, resolveAppPagePatternStateKey, resolveAppPageRouteStateKey, resolveAppPageSegmentStateKey, resolveAppPageSemanticSegmentStateKey, resolveAppPageTemplateStateKey };
