import { normalizePathTokens, parsePathPattern, pathTokensToRegExpSource } from "../utils/path-to-regexp.js";
//#region ../vinext/src/config/config-source.ts
/**
* Compiles and matches next.config.js redirect, rewrite and header sources.
*
* Kept apart from config-matchers so the Pages router can match sources
* synchronously with the same code as the server, without bundling the rest
* of config-matchers.
*/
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
//#endregion
export { configSourceError };
