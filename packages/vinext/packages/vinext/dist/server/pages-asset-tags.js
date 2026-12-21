import { appendDeploymentIdQuery } from "../utils/deployment-id.js";
import { createNonceAttribute } from "./html.js";
import { SSR_MANIFEST_SHARED_CHUNKS_KEY, assetServingUrlFromBaseAnchored } from "../utils/manifest-paths.js";
import { getPagesClientAssets } from "./pages-client-assets.js";
//#region src/server/pages-asset-tags.ts
/**
* Pages Router SSR asset-tag helpers.
*
* Builds the `<link rel="modulepreload">`, `<link rel="stylesheet">`, and
* `<script type="module">` tags injected into the SSR HTML response.
*
* Extracted from `entries/pages-server-entry.ts` so the logic is
* unit-testable and lives in a normal typed module rather than a codegen
* template string.
*/
const nonEmptyManifests = /* @__PURE__ */ new WeakMap();
const moduleKeyOrder = /* @__PURE__ */ new WeakMap();
const sharedChunkFiles = /* @__PURE__ */ new WeakMap();
const lazyChunkSets = /* @__PURE__ */ new WeakMap();
function findModuleKey(manifest, moduleId) {
	if (manifest[moduleId]) return moduleId;
	let uniqueKey = null;
	let candidate = moduleId;
	while (true) {
		if (Object.prototype.propertyIsEnumerable.call(manifest, candidate)) {
			if (uniqueKey !== null) {
				uniqueKey = null;
				break;
			}
			uniqueKey = candidate;
		}
		const slash = candidate.indexOf("/");
		if (slash === -1) break;
		candidate = candidate.slice(slash + 1);
	}
	if (uniqueKey !== null) return uniqueKey;
	let keyOrder = moduleKeyOrder.get(manifest);
	if (!keyOrder) {
		keyOrder = /* @__PURE__ */ new Map();
		for (const key in manifest) keyOrder.set(key, keyOrder.size);
		moduleKeyOrder.set(manifest, keyOrder);
	}
	let matchedKey = null;
	let matchedOrder = Infinity;
	let suffix = moduleId;
	while (true) {
		const order = keyOrder.get(suffix);
		if (order !== void 0 && order < matchedOrder) {
			matchedKey = suffix;
			matchedOrder = order;
		}
		const slash = suffix.indexOf("/");
		if (slash === -1) break;
		suffix = suffix.slice(slash + 1);
	}
	return matchedKey;
}
/**
* Fallback for when no build-time `sharedChunks` list is registered. Prefers
* the chunk-name based list the build writes into the SSR manifest; the file
* name scan only matches `[name]-[hash]` names, not hash-only ones.
*/
function getSharedChunkFiles(manifest) {
	const recorded = manifest[SSR_MANIFEST_SHARED_CHUNKS_KEY];
	if (recorded) return recorded;
	const cached = sharedChunkFiles.get(manifest);
	if (cached) return cached;
	const files = /* @__PURE__ */ new Set();
	for (const key in manifest) for (const file of manifest[key] ?? []) {
		const basename = file.slice(file.lastIndexOf("/") + 1);
		if (basename.startsWith("framework-") || basename.startsWith("vinext-") || basename.includes("vinext-client-entry") || basename.includes("vinext-app-browser-entry")) files.add(file);
	}
	const result = [...files];
	sharedChunkFiles.set(manifest, result);
	return result;
}
/**
* Resolve the effective SSR manifest: prefer the caller-supplied object and
* fall back to the registered client build metadata.
*/
function resolveSsrManifest(manifest) {
	if (manifest) {
		let nonEmpty = nonEmptyManifests.get(manifest);
		if (nonEmpty === void 0) {
			nonEmpty = Object.keys(manifest).length > 0;
			nonEmptyManifests.set(manifest, nonEmpty);
		}
		if (nonEmpty) return manifest;
	}
	return getPagesClientAssets().ssrManifest ?? null;
}
/**
* Look up the asset-file list for a module ID in the SSR manifest.
*
* The manifest keys may use relative paths while callers supply absolute
* paths, so a suffix-match fallback is used when an exact-key lookup fails.
*/
function getManifestFilesForModule(manifest, moduleId) {
	if (!manifest || !moduleId) return null;
	const key = findModuleKey(manifest, moduleId);
	return key === null ? null : manifest[key];
}
function collectGraphOrderedCss(graph, moduleIds) {
	const ordered = [];
	const emitted = /* @__PURE__ */ new Set();
	const visited = /* @__PURE__ */ new Set();
	function visit(key) {
		if (!key || visited.has(key)) return;
		visited.add(key);
		const chunk = graph[key];
		if (!chunk) return;
		for (const importedKey of chunk.imports ?? []) visit(importedKey);
		for (const file of chunk.css ?? []) {
			if (emitted.has(file)) continue;
			emitted.add(file);
			ordered.push(file);
		}
	}
	for (const moduleId of moduleIds) if (moduleId) visit(findModuleKey(graph, moduleId));
	return ordered;
}
/**
* Find the first `.js` file in the manifest for `moduleId` and return the URL it
* is actually SERVED from. Used to resolve the client-navigation / hydration URL
* for the matched page or the `_app` module (it is `import()`ed on the client),
* so it must point at the served location: `assetPrefix` replaces `basePath` for
* asset URLs. SSR-manifest values are base-anchored; re-anchor under any
* configured `assetPrefix` (default `""` keeps the legacy `"/" + file`).
*/
function resolveClientModuleUrl(manifest, moduleId, basePath = "", assetPrefix = "", _deploymentId) {
	const files = getManifestFilesForModule(resolveSsrManifest(manifest), moduleId);
	if (!files) return void 0;
	for (let i = 0; i < files.length; i++) {
		const file = files[i];
		if (!file || !file.endsWith(".js")) continue;
		return assetServingUrlFromBaseAnchored(file, basePath, assetPrefix);
	}
}
/**
* Build the HTML `<link>` and `<script>` tag string for the SSR response.
*
* Mirrors Next.js `_document` behaviour:
* - CSS files → `<link rel="stylesheet">`.
* - JS files → `<link rel="modulepreload">` + `<script type="module" defer>`.
* - Lazy chunks (behind `React.lazy` / `next/dynamic`) are skipped.
* - The registered client-entry bootstrap is injected first.
* - Shared framework / vinext runtime chunks are always included alongside
*   page-specific chunks.
*
* Extracted from `entries/pages-server-entry.ts`.
*/
function collectAssetTags(options) {
	const m = resolveSsrManifest(options.manifest);
	const tags = [];
	const seen = /* @__PURE__ */ new Set();
	const nonceAttr = createNonceAttribute(options.scriptNonce);
	const deferAttr = options.disableOptimizedLoading ? "" : " defer";
	const scriptCrossOriginAttr = options.crossOrigin ? ` crossorigin="${options.crossOrigin}"` : " crossorigin";
	const preloadCrossOriginAttr = options.crossOrigin ? ` crossorigin="${options.crossOrigin}"` : "";
	const basePath = options.basePath ?? "";
	const assetPrefix = options.assetPrefix ?? "";
	const href = (value) => {
		const url = assetServingUrlFromBaseAnchored(value, basePath, assetPrefix);
		return value.endsWith(".js") ? url : appendDeploymentIdQuery(url, options.deploymentId);
	};
	const runtimeAssets = getPagesClientAssets();
	const lazyChunks = runtimeAssets.lazyChunks ?? null;
	let lazySet = lazyChunks ? lazyChunkSets.get(lazyChunks) : void 0;
	if (lazyChunks && !lazySet) {
		lazySet = new Set(lazyChunks);
		lazyChunkSets.set(lazyChunks, lazySet);
	}
	const clientEntry = runtimeAssets.clientEntry;
	if (clientEntry) {
		seen.add(clientEntry);
		tags.push("<link rel=\"modulepreload\"" + nonceAttr + " href=\"" + href(clientEntry) + "\"" + preloadCrossOriginAttr + " />");
		tags.push("<script type=\"module\"" + deferAttr + nonceAttr + " src=\"" + href(clientEntry) + "\"" + scriptCrossOriginAttr + "><\/script>");
	}
	if (runtimeAssets.cssGraph) for (let file of collectGraphOrderedCss(runtimeAssets.cssGraph, options.moduleIds)) {
		if (file.charAt(0) === "/") file = file.slice(1);
		if (seen.has(file)) continue;
		seen.add(file);
		const stylesheetHref = href(file);
		options.initialStylesheetHrefs?.add(stylesheetHref);
		tags.push("<link rel=\"stylesheet\"" + nonceAttr + " href=\"" + stylesheetHref + "\" />");
	}
	if (m) {
		const allFiles = [];
		const moduleIds = options.moduleIds;
		if (moduleIds && moduleIds.length > 0) {
			for (let mi = 0; mi < moduleIds.length; mi++) {
				const id = moduleIds[mi];
				const files = getManifestFilesForModule(m, id);
				if (files) for (let fi = 0; fi < files.length; fi++) allFiles.push(files[fi]);
			}
			const sharedFiles = runtimeAssets.sharedChunks ?? getSharedChunkFiles(m);
			for (const file of sharedFiles) allFiles.push(file);
		} else for (const akey in m) {
			const avals = m[akey];
			if (avals) for (let ai = 0; ai < avals.length; ai++) allFiles.push(avals[ai]);
		}
		for (let ti = 0; ti < allFiles.length; ti++) {
			let tf = allFiles[ti];
			if (tf.charAt(0) === "/") tf = tf.slice(1);
			if (seen.has(tf)) continue;
			seen.add(tf);
			if (tf.endsWith(".css")) {
				const stylesheetHref = href(tf);
				options.initialStylesheetHrefs?.add(stylesheetHref);
				tags.push("<link rel=\"stylesheet\"" + nonceAttr + " href=\"" + stylesheetHref + "\" />");
			} else if (tf.endsWith(".js")) {
				if (lazySet && lazySet.has(tf)) continue;
				tags.push("<link rel=\"modulepreload\"" + nonceAttr + " href=\"" + href(tf) + "\"" + preloadCrossOriginAttr + " />");
				tags.push("<script type=\"module\"" + deferAttr + nonceAttr + " src=\"" + href(tf) + "\"" + scriptCrossOriginAttr + "><\/script>");
			}
		}
	}
	return tags.join("\n  ");
}
//#endregion
export { collectAssetTags, getManifestFilesForModule, getSharedChunkFiles, resolveClientModuleUrl, resolveSsrManifest };
