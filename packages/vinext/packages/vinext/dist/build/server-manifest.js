import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { readJsonFile } from "../utils/safe-json-file.js";
//#region src/build/server-manifest.ts
/**
* Shared utilities for reading/writing vinext-server.json.
*
* Kept in a separate file so both build-time code (prerender.ts) and
* runtime code (prod-server.ts) can import it without creating a circular
* dependency.
*/
/**
* Read the prerender secret from `vinext-server.json` in `serverDir`.
*
* Returns `undefined` if the file does not exist or cannot be parsed.
* Callers that require a secret (i.e. the prerender phase itself) should
* warn when this returns `undefined`.
*/
function readPrerenderSecret(serverDir) {
	const manifestPath = path.join(serverDir, "vinext-server.json");
	return readJsonFile(manifestPath)?.prerenderSecret;
}
/**
* Read next.config `compress` from `vinext-server.json` in `serverDir`.
*
* Like `next start`, compression stays on unless the build recorded an
* explicit `compress: false`, so builds without the field keep compressing.
*/
function readServerCompress(serverDir) {
	const manifestPath = path.join(serverDir, "vinext-server.json");
	return readJsonFile(manifestPath)?.compress !== false;
}
/**
* Read every server output root that contains a deployable response-stage
* graph. Paths are stored relative to the project root so build artifacts stay
* relocatable, then resolved for post-build sidecar updates.
*/
function readServerRuntimeOutputDirs(serverDir, root) {
	const manifestPath = path.join(serverDir, "vinext-server.json");
	const manifest = readJsonFile(manifestPath);
	if (!Array.isArray(manifest?.runtimeOutputDirs)) return [];
	return manifest.runtimeOutputDirs.filter((outputDir) => typeof outputDir === "string").map((outputDir) => path.resolve(root, outputDir));
}
//#endregion
export { readPrerenderSecret, readServerCompress, readServerRuntimeOutputDirs };
