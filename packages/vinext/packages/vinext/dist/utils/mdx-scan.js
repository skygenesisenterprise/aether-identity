import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
//#region src/utils/mdx-scan.ts
/** Module-level cache for hasMdxFiles — avoids re-scanning per Vite environment. */
const mdxScanCache = /* @__PURE__ */ new Map();
/**
* Check if the project has .mdx files in app/ or pages/ directories.
*/
function hasMdxFiles(root, appDir, pagesDir) {
	const cacheKey = `${root}\0${appDir ?? ""}\0${pagesDir ?? ""}`;
	if (mdxScanCache.has(cacheKey)) return mdxScanCache.get(cacheKey);
	const dirs = [appDir, pagesDir].filter(Boolean);
	for (const dir of dirs) if (fs.existsSync(dir) && scanDirForMdx(dir)) {
		mdxScanCache.set(cacheKey, true);
		return true;
	}
	mdxScanCache.set(cacheKey, false);
	return false;
}
function scanDirForMdx(dir) {
	try {
		const entries = fs.readdirSync(dir, { withFileTypes: true });
		for (const entry of entries) {
			if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (scanDirForMdx(full)) return true;
			} else if (entry.isFile() && entry.name.toLowerCase().endsWith(".mdx")) return true;
		}
	} catch {}
	return false;
}
/**
* Whether page extensions discover MDX sources, including compound extensions
* such as `page.mdx`.
*/
function pageExtensionsIncludeMdx(pageExtensions) {
	return pageExtensions.some((extension) => extension.toLowerCase().split(".").at(-1) === "mdx");
}
/**
* Load a reader that keeps only the ESM of an MDX module, so the JavaScript
* export helpers can read it. It takes the ESM nodes from the MDX parser that
* `@mdx-js/rollup` compiles with, resolved beside the plugin vinext
* auto-injects or one the app installs, or from the app itself. Returns null
* when that parser isn't installed.
*/
async function loadMdxEsmReader(root) {
	const fromVinext = createRequire(import.meta.url);
	const fromRoot = createRequire(path.join(root, "package.json"));
	const candidates = [
		() => createRequire(fromVinext.resolve("@mdx-js/rollup")).resolve("@mdx-js/mdx"),
		() => createRequire(fromRoot.resolve("@mdx-js/rollup")).resolve("@mdx-js/mdx"),
		() => fromRoot.resolve("@mdx-js/mdx")
	];
	let mdx = null;
	for (const resolveEntry of candidates) try {
		mdx = await import(pathToFileURL(resolveEntry()).href);
		break;
	} catch {}
	if (!mdx) return null;
	const processor = mdx.createProcessor();
	return (source) => processor.parse(source).children.flatMap((node) => node.type === "mdxjsEsm" && typeof node.value === "string" ? [node.value] : []).join("\n\n");
}
//#endregion
export { hasMdxFiles, loadMdxEsmReader, mdxScanCache, pageExtensionsIncludeMdx };
