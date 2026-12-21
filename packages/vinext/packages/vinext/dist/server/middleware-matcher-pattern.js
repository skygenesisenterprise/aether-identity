import { normalizePathTokens, parsePathPattern, pathTokensToRegExpSource } from "../utils/path-to-regexp.js";
//#region src/server/middleware-matcher-pattern.ts
const MATCHER_OBJECT_KEYS = /* @__PURE__ */ new Set([
	"source",
	"locale",
	"has",
	"missing"
]);
const CONDITION_TYPES_WITH_KEY = /* @__PURE__ */ new Set([
	"header",
	"query",
	"cookie"
]);
function invalidConditionReason(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return "has and missing entries must be objects";
	const condition = value;
	const type = condition.type;
	if (typeof type === "string" && CONDITION_TYPES_WITH_KEY.has(type)) {
		for (const key of Object.keys(condition)) if (key !== "type" && key !== "key" && key !== "value") return `condition contains unsupported field "${key}"`;
		if (typeof condition.key !== "string") return `condition type "${type}" requires a string key`;
		if (condition.value !== void 0 && typeof condition.value !== "string") return `condition type "${type}" requires value to be a string`;
		return null;
	}
	if (type === "host") {
		for (const key of Object.keys(condition)) if (key !== "type" && key !== "value") return `host condition contains unsupported field "${key}"`;
		return typeof condition.value === "string" ? null : "host condition requires a string value";
	}
	return "condition type must be header, query, cookie, or host";
}
function invalidConditionsReason(value, field) {
	if (value === void 0) return null;
	if (!Array.isArray(value)) return `${field} must be an array`;
	for (const condition of value) {
		const reason = invalidConditionReason(condition);
		if (reason) return `${field} ${reason}`;
	}
	return null;
}
function matcherObjectSource(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "matcher entries must be strings or objects" };
	const matcher = value;
	for (const key of Object.keys(matcher)) if (!MATCHER_OBJECT_KEYS.has(key)) return { error: `matcher object contains unsupported field "${key}"` };
	if (typeof matcher.source !== "string") return { error: "matcher object requires a string source" };
	if (matcher.locale !== void 0 && matcher.locale !== false) return { error: "matcher object locale must be false when provided" };
	const invalidHas = invalidConditionsReason(matcher.has, "has");
	if (invalidHas) return { error: invalidHas };
	const invalidMissing = invalidConditionsReason(matcher.missing, "missing");
	if (invalidMissing) return { error: invalidMissing };
	return { source: matcher.source };
}
function isValidMiddlewareMatcherObjectConfig(value) {
	return matcherObjectSource(value).error === void 0;
}
function middlewareRegExp(tokens) {
	return new RegExp(`${pathTokensToRegExpSource(tokens)}[\\/#\\?]?$`);
}
function compileMiddlewareMatcherPattern(source) {
	if (!source.startsWith("/")) return { error: "source must start with /" };
	if (source.length > 4096) return { error: "source exceeds max built length of 4096" };
	let tokens;
	try {
		tokens = parsePathPattern(source);
	} catch (error) {
		return { error: error instanceof Error ? error.message : "matcher could not be parsed" };
	}
	try {
		return { regexp: middlewareRegExp(tokens) };
	} catch {
		const normalizedTokens = normalizePathTokens(tokens);
		try {
			return { regexp: middlewareRegExp(normalizedTokens) };
		} catch (error) {
			return { error: error instanceof Error ? error.message : "matcher could not be compiled" };
		}
	}
}
function validateMiddlewareMatcherPatterns(value) {
	const sources = [];
	if (typeof value === "string") sources.push(value);
	else if (Array.isArray(value)) for (const matcher of value) if (typeof matcher === "string") sources.push(matcher);
	else {
		const result = matcherObjectSource(matcher);
		if (result.error) throw new Error(`Invalid middleware matcher config: ${result.error}.`);
		sources.push(result.source);
	}
	else throw new Error("Invalid middleware matcher config: matcher must be a string or an array of strings or objects.");
	for (const source of sources) {
		const result = compileMiddlewareMatcherPattern(source);
		if (result.regexp) continue;
		throw new Error(`Invalid middleware matcher "${source}": ${result.error}.`);
	}
}
//#endregion
export { compileMiddlewareMatcherPattern, isValidMiddlewareMatcherObjectConfig, validateMiddlewareMatcherPatterns };
