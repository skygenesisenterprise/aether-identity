import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import fs from "node:fs";
//#region src/build/nitro-public-files.ts
const NITRO_PUBLIC_FILES_PLUGIN = "#vinext/nitro-public-files";
const CDN_STATIC_PRESETS = /* @__PURE__ */ new Set(["aws-amplify"]);
const COMPRESSED_EXTENSIONS = [
	".br",
	".gz",
	".zst"
];
function toNitroAssetId(relativePath) {
	let decoded = relativePath;
	try {
		decoded = decodeURIComponent(relativePath);
	} catch {}
	return "/" + decoded.replace(/^\.?\//, "");
}
/**
* List the static files Nitro serves for the files in `public/`, keyed as
* Nitro's static handler keys them: each file that Nitro copied to its output
* directory, and the compressed copies of it that Nitro wrote there.
*/
function listNitroPublicAssets(publicFiles, outputPublicDir) {
	if (!outputPublicDir) return [];
	const assets = [];
	for (const file of publicFiles) {
		const relativePath = file.slice(1);
		for (const extension of ["", ...COMPRESSED_EXTENSIONS]) if (fs.statSync(path.join(outputPublicDir, relativePath + extension), { throwIfNoEntry: false })?.isFile()) assets.push(toNitroAssetId(relativePath + extension));
	}
	return [...new Set(assets)].sort();
}
/**
* Register vinext's Nitro runtime plugin on presets whose server serves the
* static output, so requests for public files run through vinext, including
* its middleware, and vinext can serve the public files its router resolves.
*
* Nitro serves the static output from its root, so this applies only when
* Nitro's `baseURL` is the root; vinext applies its own `basePath`. Returns
* whether the plugin is registered.
*/
function registerNitroPublicFiles(options, pluginModule, getPublicFiles) {
	if (options.dev || !options.serveStatic) return false;
	if (options.preset && CDN_STATIC_PRESETS.has(options.preset.replaceAll("_", "-"))) return false;
	if ((options.baseURL ?? "/") !== "/") return false;
	options.virtual ??= {};
	options.virtual[NITRO_PUBLIC_FILES_PLUGIN] = () => [
		"import { fetchViteEnv } from \"nitro/vite/runtime\";",
		`import { createNitroPublicFilesPlugin } from ${JSON.stringify(pluginModule)};`,
		"export default createNitroPublicFilesPlugin({",
		`  publicAssets: ${JSON.stringify(listNitroPublicAssets(getPublicFiles(), options.output?.publicDir))},`,
		"  fetchApp: (request) => fetchViteEnv(\"ssr\", request),",
		"});",
		""
	].join("\n");
	options.plugins ??= [];
	if (!options.plugins.includes(NITRO_PUBLIC_FILES_PLUGIN)) options.plugins.push(NITRO_PUBLIC_FILES_PLUGIN);
	return true;
}
//#endregion
export { registerNitroPublicFiles };
