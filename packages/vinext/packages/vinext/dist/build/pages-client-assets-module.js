import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import "../utils/asset-prefix.js";
import { getSharedChunkFiles } from "../server/pages-asset-tags.js";
import "../utils/client-entry-manifest.js";
import fs from "node:fs";
//#region src/build/pages-client-assets-module.ts
const PAGES_CLIENT_ASSETS_MODULE = "vinext-client-assets.js";
function buildPagesClientAssetsModule(assets) {
	const prepared = assets.ssrManifest && !assets.sharedChunks ? {
		...assets,
		sharedChunks: getSharedChunkFiles(assets.ssrManifest)
	} : assets;
	return `export default ${JSON.stringify(prepared)};\n`;
}
/**
* Select the client bundle files that live outside `_next/static`, as URL
* pathnames. Plugins emit these at the output root, for example a Module
* Federation host's `remoteEntry.js`. Public directory files are copied
* outside the bundle, and build metadata (vinext's and Cloudflare's
* `.assetsignore`) is excluded.
*/
function collectClientBuildFiles(fileNames) {
	const files = [];
	for (const fileName of fileNames) {
		const pathname = `/${fileName}`;
		if (pathname.includes(`/_next/static/`)) continue;
		if (pathname.startsWith("/.vite/") || fileName === "vinext-client-entry-manifest.json") continue;
		if (fileName === ".assetsignore") continue;
		files.push(pathname);
	}
	return files.sort();
}
function writePagesClientAssetsModuleIfMissing(outputDir, moduleSource) {
	const outputPath = path.join(outputDir, PAGES_CLIENT_ASSETS_MODULE);
	if (fs.existsSync(outputPath)) return;
	fs.mkdirSync(outputDir, { recursive: true });
	fs.writeFileSync(outputPath, moduleSource);
}
//#endregion
export { PAGES_CLIENT_ASSETS_MODULE, buildPagesClientAssetsModule, collectClientBuildFiles, writePagesClientAssetsModuleIfMissing };
