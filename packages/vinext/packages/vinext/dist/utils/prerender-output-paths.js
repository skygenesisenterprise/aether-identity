import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
//#region src/utils/prerender-output-paths.ts
/**
* A prerendered URL with a `.` or `..` segment, which `posix.normalize` would
* resolve to another path; a `..` segment can climb out of the output
* directory. Next.js's `normalizePagePath` throws the same message, which
* fails `next build` in every output mode.
*/
var PagePathMismatchError = class extends Error {};
/**
* Map a prerendered URL to the file path its artifacts are written under, as
* Next.js's `normalizePagePath` does. `/index` becomes `/index/index` (and
* `/index/foo` becomes `/index/index/foo`) so it never shares `/`'s files.
* Unlike Next.js, dynamic fallback-shell paths such as `/index/[slug]` are
* also prefixed; build and seed both use this mapping, so they stay in step.
* Throws a {@link PagePathMismatchError} for a path with a dot segment.
* Source: https://github.com/vercel/next.js/blob/canary/packages/next/src/shared/lib/page-path/normalize-page-path.ts
*/
function toOutputUrlPath(urlPath) {
	const outputUrlPath = /^\/index(?:\/|$)/.test(urlPath) ? `/index${urlPath}` : urlPath;
	if (outputUrlPath.split("/").some((segment) => segment === "." || segment === "..")) throw new PagePathMismatchError(`Requested and resolved page mismatch: ${outputUrlPath} ${path.posix.normalize(outputUrlPath)}`);
	return outputUrlPath;
}
/** Throw a {@link PagePathMismatchError} when `urlPath` has a dot segment. */
function assertNormalizedPagePath(urlPath) {
	toOutputUrlPath(urlPath);
}
/**
* Determine the HTML output file path for a prerendered URL.
* Respects trailingSlash config.
*/
function getOutputPath(urlPath, trailingSlash, basePath = "") {
	if (urlPath === "/" && basePath === "") return "index.html";
	const clean = (basePath === "" ? toOutputUrlPath(urlPath) : urlPath === "/" ? trailingSlash ? `${basePath}/` : basePath : `${basePath}${toOutputUrlPath(urlPath)}`).replace(/^\//, "").replace(/\/$/, "");
	if (trailingSlash) return `${clean}/index.html`;
	return `${clean}.html`;
}
/** Determine the Flight payload path for a prerendered App Router URL. */
function getRscOutputPath(urlPath, options = {
	mode: "default",
	trailingSlash: false
}) {
	if (options.mode === "export") {
		if (urlPath === "/") {
			const cleanBasePath = options.basePath?.replace(/^\//, "");
			return cleanBasePath ? `${cleanBasePath}/index.txt` : "index.txt";
		}
		const clean = `${options.basePath ?? ""}${toOutputUrlPath(urlPath)}`.replace(/^\//, "").replace(/\/$/, "");
		return options.trailingSlash ? `${clean}/index.txt` : `${clean}.txt`;
	}
	if (urlPath === "/") return "index.rsc";
	return toOutputUrlPath(urlPath).replace(/^\//, "") + ".rsc";
}
/** Determine the binary artifact path for a prerendered App Route response. */
function getAppRouteOutputPath(urlPath) {
	if (urlPath === "/") return "index.route";
	return toOutputUrlPath(urlPath).replace(/^\//, "") + ".route";
}
//#endregion
export { PagePathMismatchError, assertNormalizedPagePath, getAppRouteOutputPath, getOutputPath, getRscOutputPath };
