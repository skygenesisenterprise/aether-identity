import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { isAbsoluteAssetPrefix, resolveAssetsDir } from "./asset-prefix.js";
import { isSharedClientChunkName, manifestFileWithAssetPrefix, manifestFileWithBase } from "./manifest-paths.js";
import { findClientEntryFileFromVinextManifest, findPagesClientEntryFileFromVinextManifest, readClientEntryManifest, readClientReferenceSources } from "./client-entry-manifest.js";
import { findClientEntryFile, findPagesClientEntryFile, isPagesClientEntryChunk, readClientBuildManifest } from "./client-build-manifest.js";
import { addDynamicImportPreloadAliases, computeDynamicImportPreloads, computeLazyChunks, dynamicImportPreloadsWithBase } from "./lazy-chunks.js";
//#region src/utils/client-runtime-metadata.ts
/**
* Shared Pages Router chunk files, keyed on Rolldown chunk names rather than
* emitted file names so user-configured `chunkFileNames` (e.g. hash-only
* patterns) keep their modulepreload/script tags.
*/
function collectSharedChunkFiles(buildManifest, applyBase) {
	const files = /* @__PURE__ */ new Set();
	const visitedKeys = /* @__PURE__ */ new Set();
	const addStaticImports = (key) => {
		for (const importedKey of buildManifest[key]?.imports ?? []) {
			if (visitedKeys.has(importedKey)) continue;
			visitedKeys.add(importedKey);
			const importedFile = buildManifest[importedKey]?.file;
			if (importedFile?.endsWith(".js")) files.add(applyBase(importedFile));
			addStaticImports(importedKey);
		}
	};
	for (const [key, chunk] of Object.entries(buildManifest)) {
		if (chunk.file.endsWith(".js") && isSharedClientChunkName(chunk.name)) files.add(applyBase(chunk.file));
		if (isPagesClientEntryChunk(key, chunk)) addStaticImports(key);
	}
	return files.size > 0 ? [...files] : void 0;
}
function collectCssGraph(buildManifest, applyBase) {
	const cssGraph = {};
	for (const [key, chunk] of Object.entries(buildManifest)) {
		const imports = chunk.imports ?? [];
		const css = (chunk.css ?? []).map(applyBase);
		if (imports.length === 0 && css.length === 0) continue;
		cssGraph[key] = {
			...imports.length > 0 ? { imports } : {},
			...css.length > 0 ? { css } : {}
		};
	}
	return Object.keys(cssGraph).length > 0 ? cssGraph : void 0;
}
/**
* The chunks the App Router browser entry statically imports, split by whether
* they can run ahead of the shell. A preinitialized module evaluates as soon as
* it loads, which on a reload can be before `<body>` has streamed. Evaluating
* the browser runtime starts hydration, so a chunk that holds or imports it is
* only preloaded, and runs when React's bootstrap script does. A user chunk
* group can put the runtime in one of these chunks.
*/
function collectAppBootstrapModules(buildManifest, appBrowserEntry, appBrowserRuntime, applyBase) {
	if (!appBrowserEntry) return {};
	const entryKey = Object.keys(buildManifest).find((key) => buildManifest[key].file === appBrowserEntry);
	if (!entryKey) return {};
	function evaluatesRuntime(key, seen = /* @__PURE__ */ new Set()) {
		if (seen.has(key)) return false;
		seen.add(key);
		const chunk = buildManifest[key];
		if (!chunk) return false;
		if (chunk.file === appBrowserRuntime) return true;
		return (chunk.imports ?? []).some((importedKey) => evaluatesRuntime(importedKey, seen));
	}
	const preinit = [];
	const preload = [];
	const seenFiles = /* @__PURE__ */ new Set();
	const visitedChunks = /* @__PURE__ */ new Set();
	function visit(key) {
		if (visitedChunks.has(key)) return;
		visitedChunks.add(key);
		const chunk = buildManifest[key];
		if (!chunk) return;
		for (const importedKey of chunk.imports ?? []) {
			const importedChunk = buildManifest[importedKey];
			if (importedChunk?.file.endsWith(".js") && !seenFiles.has(importedChunk.file)) {
				seenFiles.add(importedChunk.file);
				(evaluatesRuntime(importedKey) ? preload : preinit).push(applyBase(importedChunk.file));
			}
			visit(importedKey);
		}
	}
	visit(entryKey);
	return {
		...preinit.length > 0 ? { preinit } : {},
		...preload.length > 0 ? { preload } : {}
	};
}
/**
* Read the client build manifest and compute runtime metadata used by
* Cloudflare worker entry injection and Node production server startup.
*
* - `appBootstrapPreinitModules` — chunks the App Router browser entry imports,
*   preinitialized during SSR.
* - `appBootstrapPreloadModules` — those of them that would start hydration if
*   evaluated ahead of the shell, preloaded during SSR instead.
* - `appRouteManifestModule` — the App Router RouteManifest chunk, which the
*   browser entry imports as it boots, preloaded during SSR.
* - `appClientReferenceChunks` — what each App Router client reference loads
*   in the browser, which the RSC render names in its Flight row.
* - `lazyChunks` — chunks only reachable through dynamic `import()`, excluded
*   from modulepreload hints.
* - `dynamicPreloads` — per-module JS/CSS files for rendered `next/dynamic()`
*   boundaries, injected as preload links during SSR.
* - `cssGraph` — static chunk imports and stylesheets used to preserve Pages
*   Router module-graph order in the initial HTML.
* - `clientEntryFile` — the client entry chunk filename (optional, only
*   needed for Pages Router).
*
* All file paths are normalised with the configured `assetBase` (basePath)
* and `assetPrefix`.
*/
function computeClientRuntimeMetadata(opts) {
	const buildManifestPath = path.join(opts.clientDir, ".vite", "manifest.json");
	const buildManifest = readClientBuildManifest(buildManifestPath);
	const clientEntryManifest = readClientEntryManifest(opts.clientDir);
	const metadata = {};
	if (opts.includeClientEntry) {
		const entryOptions = {
			buildManifest,
			clientDir: opts.clientDir,
			assetsSubdir: resolveAssetsDir(opts.assetPrefix),
			assetBase: opts.assetBase
		};
		const entry = opts.includeClientEntry === "pages-client-entry" ? findPagesClientEntryFileFromVinextManifest(clientEntryManifest, opts.assetBase) ?? findPagesClientEntryFile(entryOptions) : findClientEntryFileFromVinextManifest(clientEntryManifest, opts.assetBase) ?? findClientEntryFile(entryOptions);
		if (entry) metadata.clientEntryFile = entry;
	}
	const appAssetUrl = (file) => {
		const url = manifestFileWithAssetPrefix(file, opts.assetBase, opts.assetPrefix);
		return isAbsoluteAssetPrefix(opts.assetPrefix) ? url : "/" + url;
	};
	const referenceChunks = clientEntryManifest?.appClientReferenceChunks;
	if (referenceChunks) metadata.appClientReferenceChunks = {
		references: referenceChunks.references,
		modules: referenceChunks.modules.map((module) => ({
			file: appAssetUrl(module.file),
			imports: module.imports.map(appAssetUrl),
			css: module.css.map(appAssetUrl)
		}))
	};
	if (!buildManifest) return metadata;
	if (opts.includeClientEntry) {
		metadata.cssGraph = collectCssGraph(buildManifest, (file) => manifestFileWithBase(file, opts.assetBase));
		metadata.sharedChunks = collectSharedChunkFiles(buildManifest, (file) => manifestFileWithBase(file, opts.assetBase));
	}
	const appBootstrapModules = collectAppBootstrapModules(buildManifest, clientEntryManifest?.appBrowserEntry, clientEntryManifest?.appBrowserRuntime, appAssetUrl);
	metadata.appBootstrapPreinitModules = appBootstrapModules.preinit;
	metadata.appBootstrapPreloadModules = appBootstrapModules.preload;
	if (clientEntryManifest?.appRouteManifest) metadata.appRouteManifestModule = appAssetUrl(clientEntryManifest.appRouteManifest);
	const lazyChunks = computeLazyChunks(buildManifest).map((file) => manifestFileWithBase(file, opts.assetBase));
	if (lazyChunks.length > 0) metadata.lazyChunks = lazyChunks;
	const dynamicImportPreloads = computeDynamicImportPreloads(buildManifest);
	const clientReferenceSources = readClientReferenceSources(opts.clientDir);
	if (clientReferenceSources) addDynamicImportPreloadAliases(dynamicImportPreloads, buildManifest, clientReferenceSources);
	const dynamicPreloads = dynamicImportPreloadsWithBase(dynamicImportPreloads, (file) => manifestFileWithAssetPrefix(file, opts.assetBase, opts.assetPrefix));
	if (Object.keys(dynamicPreloads).length > 0) metadata.dynamicPreloads = dynamicPreloads;
	return metadata;
}
//#endregion
export { computeClientRuntimeMetadata };
