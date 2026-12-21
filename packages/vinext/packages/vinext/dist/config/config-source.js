import { normalizePathTokens, parsePathPattern, pathTokensToRegExpSource } from "../utils/path-to-regexp.js";
//#region src/config/config-source.ts
/**
* Compiles and matches next.config.js redirect, rewrite and header sources.
*
* Kept apart from config-matchers so the Pages router can match sources
* synchronously with the same code as the server, without bundling the rest
* of config-matchers.
*/
/**
* Cache for compiled redirect/rewrite/header sources.
*
* Sources come from next.config.js and never change at runtime. Without
* caching, every request re-parses and recompiles every rule. On apps with
* many locale-prefixed rules this dominated profiling at ~2.4 seconds of CPU
* self-time.
*
* Value is `null` when the source is invalid, so we skip it on subsequent
* requests too without re-parsing it.
*/
const _compiledSourceCache = /* @__PURE__ */ new Map();
/**
* Compile a redirect/rewrite/header source the way Next.js does at runtime:
* path-to-regexp 6 with `strict: true`, `delimiter: "/"` and case-insensitive
* matching, then `modifyRouteRegex` appends an optional trailing slash.
*
* Returns an error for sources path-to-regexp rejects. Like Next.js, custom
* param patterns are not checked for catastrophic backtracking.
*
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/server/lib/router-utils/filesystem.ts
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/shared/lib/router/utils/path-match.ts
*/
function compileConfigSourceUncached(source) {
	const parsed = parseConfigSource(source);
	if ("kind" in parsed) return parsed;
	const { tokens, re } = parsed;
	return {
		re,
		keys: tokens.filter((token) => typeof token !== "string" && !!token.pattern)
	};
}
function parseConfigSource(source) {
	try {
		const tokens = parsePathPattern(source, { delimiter: "/" });
		return {
			tokens,
			re: new RegExp(`${pathTokensToRegExpSource(tokens)}(?:\\/)?$`, "i")
		};
	} catch (error) {
		return {
			kind: "invalid",
			error: error instanceof Error ? error.message : String(error)
		};
	}
}
/**
* Length of the RegExp Next.js builds when validating a source
* (tryToParsePath: path-to-regexp defaults, retried with normalized repeat
* tokens), or null when it cannot be built.
*/
function validationRegExpLength(source) {
	try {
		const tokens = parsePathPattern(source);
		const build = (value) => new RegExp(`${pathTokensToRegExpSource(value)}[\\/#\\?]?$`).source.length;
		try {
			return build(tokens);
		} catch {
			return build(normalizePathTokens(tokens));
		}
	} catch {
		return null;
	}
}
/**
* Why `source` is not a valid redirects/rewrites/headers source, or null.
* Mirrors the source checks in Next.js's checkCustomRoutes, which fail the
* build; config loading calls this to do the same.
*
* https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/lib/load-custom-routes.ts
*/
function configSourceError(source) {
	if (!source) return "`source` is missing";
	if (typeof source !== "string") return "`source` is not a string";
	if (!source.startsWith("/")) return "`source` does not start with /";
	const parsed = parseConfigSource(source);
	if ("kind" in parsed) return parsed.error;
	const length = validationRegExpLength(source);
	if (length !== null && length > 4096) return "`source` exceeds max built length of 4096";
	return null;
}
function compileConfigSource(source) {
	let compiled = _compiledSourceCache.get(source);
	if (compiled !== void 0) return compiled;
	const result = compileConfigSourceUncached(source);
	if ("kind" in result) {
		console.warn(`[vinext] Ignoring invalid next.config.js source "${source}": ${result.error}`);
		compiled = null;
	} else compiled = result;
	_compiledSourceCache.set(source, compiled);
	return compiled;
}
/**
* Match a Next.js config source (from redirects/rewrites/headers) against a
* pathname. Returns the named params or null.
*
* Unnamed groups are dropped, as Next.js does with `removeUnnamedParams`.
* Repeated params (`:path*`, `:path+`) keep the captured string (`a/b`), and
* an optional param that did not match is `""`.
*/
function matchConfigPattern(pathname, pattern) {
	return execConfigSource(pathname, pattern)?.params ?? null;
}
/**
* matchConfigPattern, also reporting the optional params that did not match.
* Next.js leaves those out of its params entirely.
*/
function execConfigSource(pathname, source) {
	const compiled = compileConfigSource(source);
	if (!compiled) return null;
	const match = compiled.re.exec(pathname);
	if (!match) return null;
	const params = Object.create(null);
	const matched = /* @__PURE__ */ new Set();
	for (let i = 0; i < compiled.keys.length; i++) {
		const key = compiled.keys[i].name;
		if (typeof key !== "string") continue;
		const value = match[i + 1];
		if (value === void 0) {
			if (!matched.has(key)) params[key] = "";
			continue;
		}
		matched.add(key);
		params[key] = value;
	}
	return {
		params,
		unmatched: Object.keys(params).filter((key) => !matched.has(key))
	};
}
//#endregion
export { compileConfigSource, configSourceError, execConfigSource, matchConfigPattern };
