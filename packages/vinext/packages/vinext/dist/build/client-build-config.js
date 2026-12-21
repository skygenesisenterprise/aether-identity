import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { WORKER_IMAGE_METADATA_PREFIX } from "../plugins/worker-image-imports.js";
import { createHash } from "node:crypto";
//#region src/build/client-build-config.ts
const ROUTE_OWNED_CLIENT_SHIMS = /* @__PURE__ */ new Set([
	"app-router-tree-context",
	"compat-router",
	"dynamic",
	"dynamic-preload-chunks",
	"form",
	"image",
	"image-config",
	"image-props",
	"internal/hybrid-client-route-owner",
	"layout-segment-context",
	"legacy-image",
	"link",
	"offline",
	"router",
	"script",
	"web-vitals"
]);
const PAGE_OWNED_CLIENT_SHIMS = /* @__PURE__ */ new Set([
	"dynamic",
	"dynamic-preload-chunks",
	"form",
	"image",
	"image-config",
	"image-props",
	"legacy-image",
	"offline",
	"script",
	"web-vitals",
	"error"
]);
const APP_ROUTER_RUNTIME_SHIMS = /* @__PURE__ */ new Set([
	"app-router-navigation",
	"app-router-scroll-state",
	"internal/app-prefetch-rsc-request"
]);
const APP_ROUTER_RUNTIME_SHARED_MODULES = /* @__PURE__ */ new Set([
	"client/navigation-runtime",
	"server/headers",
	"utils/external-url",
	"utils/html-limited-bots"
]);
const PAGES_NAVIGATION_SHIMS = /* @__PURE__ */ new Set([
	"internal/navigation-untracked",
	"internal/pages-router-accessor",
	"navigation",
	"navigation-context-state",
	"navigation-errors",
	"ppr-fallback-shell",
	"readonly-url-search-params",
	"unrecognized-action-error"
]);
const NEXT_CLIENT_CSS_ASSET_FILE_NAMES = "css/[hash][extname]";
const NEXT_CLIENT_STATIC_MEDIA_FILE_NAMES = "media/[name].[hash:8][extname]";
function joinAssetFileNamePattern(assetsDir, pattern) {
	let end = assetsDir.length;
	while (end > 0 && assetsDir[end - 1] === "/") end -= 1;
	const normalized = assetsDir.slice(0, end);
	return normalized ? `${normalized}/${pattern}` : pattern;
}
/**
* Routes client assets into Next-compatible subtrees: `.css` sources go to
* `<assetsDir>/css/`, everything else to `<assetsDir>/media/`. Returned as a
* function so it can inspect every source-name candidate Rolldown records for
* an asset (a single output asset can carry several `originalFileNames`).
*/
function createClientAssetFileNames(assetsDir) {
	const cssAssetFileNames = joinAssetFileNamePattern(assetsDir, NEXT_CLIENT_CSS_ASSET_FILE_NAMES);
	const mediaAssetFileNames = joinAssetFileNamePattern(assetsDir, NEXT_CLIENT_STATIC_MEDIA_FILE_NAMES);
	return function getClientAssetFileNames(assetInfo) {
		return [
			...assetInfo.names ?? [],
			assetInfo.name,
			...assetInfo.originalFileNames ?? [],
			assetInfo.originalFileName
		].some((name) => name?.toLowerCase().endsWith(".css")) ? cssAssetFileNames : mediaAssetFileNames;
	};
}
/**
* Extract the npm package name from a module ID (file path).
* Returns null if not in node_modules.
*
* Handles scoped packages (@org/pkg) and pnpm-style paths
* (node_modules/.pnpm/pkg@ver/node_modules/pkg).
*/
function getPackageName(id) {
	const normalizedId = toSlash(id);
	const nmIdx = normalizedId.lastIndexOf("node_modules/");
	if (nmIdx === -1) return null;
	const rest = normalizedId.slice(nmIdx + 13);
	if (rest.startsWith("@")) {
		const parts = rest.split("/");
		return parts.length >= 2 ? parts[0] + "/" + parts[1] : null;
	}
	return rest.split("/")[0] || null;
}
/**
* The App Router client build module that registers the client references
* whose modules are in the "vinext" chunk (see
* plugins/rsc-client-reference-loaders.ts). It joins that chunk, so it loads
* with the browser entry without adding to the entry's own chunk.
*/
const RESOLVED_EAGER_CLIENT_REFERENCES_ID = "\0virtual:vinext-client-reference-eager";
/**
* Create a manualChunks function for client builds.
*
* Splits the client bundle into:
* - "framework" — React, ReactDOM, and scheduler (loaded on every page)
* - "vinext"    — shared vinext runtime shims
* - "vinext-navigation" — the next/navigation hooks, in Pages Router builds
* - "vinext-app-router" — the App Router navigation runtime, in builds with
*   Pages Router pages
*
* Route-owned (App Router) or page-owned (Pages Router) client shims and all
* other vendor code are left to the bundler's graph-based chunking so they
* load only where they're used.
*
* Why not split every npm package into its own chunk?
* - Per-package splitting (`vendor-X`) creates 50-200+ chunks for a
*   typical app, far exceeding the ~25-request sweet spot for HTTP/2.
* - gzip/brotli compress small files poorly — each file restarts with
*   an empty dictionary, losing ~5-15% total compressed size vs fewer
*   larger chunks (Khan Academy measured +2.5% wire size with 10x
*   more files containing less raw code).
* - ES module evaluation has per-module overhead that compounds on
*   mobile devices.
* - No major Vite-based framework (Remix, SvelteKit, Astro, TanStack)
*   uses per-package splitting. Next.js only isolates packages >160KB.
* - The bundler's graph-based splitting already handles the common case
*   well: shared dependencies between routes get their own chunks,
*   and route-specific code stays in route chunks.
*/
function createClientManualChunks(shimsDir, preserveRouteBoundaries = false, splitAppRouterRuntime = true) {
	const instrumentationStatePrefix = path.join(shimsDir, "../client/instrumentation-client-state.");
	const sourceDir = toSlash(path.join(shimsDir, "../"));
	return function clientManualChunks(id) {
		if (id === "\0virtual:vinext-client-reference-eager") return "vinext";
		const slashedId = toSlash(id);
		if (slashedId.startsWith(shimsDir)) {
			const relativeId = slashedId.slice(shimsDir.length).split("?", 1)[0] ?? "";
			const extensionIndex = relativeId.lastIndexOf(".");
			const shimName = extensionIndex === -1 ? relativeId : relativeId.slice(0, extensionIndex);
			if ((preserveRouteBoundaries ? ROUTE_OWNED_CLIENT_SHIMS : PAGE_OWNED_CLIENT_SHIMS).has(shimName)) return void 0;
			if (splitAppRouterRuntime && APP_ROUTER_RUNTIME_SHIMS.has(shimName)) return "vinext-app-router";
			if (!preserveRouteBoundaries && PAGES_NAVIGATION_SHIMS.has(shimName)) return "vinext-navigation";
			return "vinext";
		}
		if (slashedId.startsWith(instrumentationStatePrefix)) return "vinext";
		if (slashedId.startsWith(sourceDir)) {
			const relativeId = slashedId.slice(sourceDir.length).split("?", 1)[0] ?? "";
			const extensionIndex = relativeId.lastIndexOf(".");
			const moduleName = extensionIndex === -1 ? relativeId : relativeId.slice(0, extensionIndex);
			if (APP_ROUTER_RUNTIME_SHARED_MODULES.has(moduleName)) return "vinext";
		}
		if (id.includes("node_modules")) {
			const pkg = getPackageName(id);
			if (!pkg) return void 0;
			if (pkg === "react-dom") {
				const sub = slashedId.slice(slashedId.lastIndexOf("react-dom/") + 10);
				if (sub.startsWith("server.") || sub.startsWith("static.") || sub.startsWith("cjs/react-dom-server")) return "react-dom-server";
				return "framework";
			}
			if (pkg === "react" || pkg === "scheduler") return "framework";
			return;
		}
	};
}
/**
* Client JS is emitted as hash-only `<assetsDir>/chunks/[hash].js`. Rolldown
* names a chunk after its first module, so `[name]` would publish component
* and source file names in public asset URLs. Next.js doesn't put component
* names in production chunk URLs either: webpack names split chunks by
* deterministic numeric id. Users can opt back into `[name]` through their own
* Vite config; see createClientOutputFileNameDefaults.
*/
function createClientFileNameConfig(assetsDir) {
	const chunksDir = `${assetsDir}/chunks`;
	return {
		entryFileNames: `${chunksDir}/[hash].js`,
		chunkFileNames: `${chunksDir}/[hash].js`
	};
}
/**
* Web Worker output names. Workers are hash-only like client chunks, so their
* URLs don't publish source file names. Vite bundles each worker separately
* and stores the outputs by file name, so two workers' entries or chunks with
* identical code would share `[hash].js` and one's source map would overwrite
* the other's. Each name therefore also carries an opaque id derived from the
* chunk's module ids (root-relative for files).
*/
function createWorkerFileNames(assetsDir, root) {
	const workersDir = `${assetsDir}/workers`;
	const fileName = (chunk) => {
		const ids = chunk.facadeModuleId ? [chunk.facadeModuleId] : chunk.moduleIds ?? [];
		const chunkId = JSON.stringify(ids.map((id) => {
			const file = stripViteModuleQuery(id);
			if (path.isAbsolute(file)) return ["file", toSlash(path.relative(root, file)) + id.slice(file.length)];
			const imagePath = id.startsWith("\0vinext-worker-image-meta:") ? id.slice(WORKER_IMAGE_METADATA_PREFIX.length) : void 0;
			if (imagePath !== void 0 && path.isAbsolute(imagePath)) return ["image-meta", toSlash(path.relative(root, imagePath))];
			return ["id", id];
		}));
		const idHash = createHash("sha256").update(chunkId).digest("hex").slice(0, 8);
		return `${workersDir}/${idHash}-[hash].js`;
	};
	return {
		entryFileNames: fileName,
		chunkFileNames: fileName
	};
}
/**
* vinext's client output file names, limited to the ones the incoming client
* environment config leaves unset. Vite merges `config` hook results over the
* user's config, so vinext applies these from `configEnvironment` instead: by
* then the user's top-level `build` and `environments.client.build` are merged
* into the client environment, and a user-provided pattern wins.
*
* Returns null for array-shaped output, which cannot be augmented without Vite
* concatenating a second output entry. Array-shaped client output is advanced
* config vinext doesn't support: Vite also appends vinext's own client output
* object (code splitting) to the user's array, producing an extra bundle.
*/
function createClientOutputFileNameDefaults(output, assetsDir) {
	if (Array.isArray(output)) return null;
	const configured = output ?? {};
	const { entryFileNames, chunkFileNames } = createClientFileNameConfig(assetsDir);
	return {
		...configured.entryFileNames === void 0 ? { entryFileNames } : {},
		...configured.chunkFileNames === void 0 ? { chunkFileNames } : {},
		...configured.assetFileNames === void 0 ? { assetFileNames: createClientAssetFileNames(assetsDir) } : {}
	};
}
/** Entry, chunk and asset file names from a (non-array) bundler output config. */
function getOutputFileNames(output) {
	if (!output || Array.isArray(output)) return {};
	const { entryFileNames, chunkFileNames, assetFileNames } = output;
	return {
		entryFileNames,
		chunkFileNames,
		assetFileNames
	};
}
/**
* User-provided client file name patterns vinext cannot serve correctly:
* - outside `assetsDir`: built-asset URLs, immutable caching and
*   precompression all assume client output lives there;
* - without `[hash]`: everything under `assetsDir` is served
*   `immutable`, so an unhashed URL would pin stale code for a year;
* - JS not ending in `.js`: client metadata and Pages Router script
*   tags only recognize `.js` chunks;
* - assets not ending in `[extname]` (or `.[ext]`): CSS without its real
*   extension is served as `application/octet-stream` and rejected by browsers.
* - asset basenames not starting with `[name].` or `[name]-`: restoring CSS
*   `url()` assets deduplicated across builds swaps the source stem at the
*   start of the emitted basename (see css-url-assets.ts), so any other
*   placement or delimiter drops the hash from the restored sibling.
* This is a guard against common mistakes, not full validation: function
* patterns and array-shaped output are advanced config left to the user to
* keep within these rules.
*/
function findUnsupportedClientOutputFileNames(output, assetsDir) {
	if (!output || Array.isArray(output)) return [];
	const unsupported = [];
	for (const key of [
		"entryFileNames",
		"chunkFileNames",
		"assetFileNames"
	]) {
		const value = output[key];
		if (typeof value !== "string") continue;
		const problems = [
			!value.startsWith(`${assetsDir}/`) && `outside "${assetsDir}/"`,
			!value.includes("[hash") && "no [hash]",
			key !== "assetFileNames" && !value.endsWith(".js") && "not \".js\"",
			key === "assetFileNames" && !value.endsWith("[extname]") && !value.endsWith(".[ext]") && "not ending in [extname]",
			key === "assetFileNames" && !/^\[name\][.-]/.test(value.slice(value.lastIndexOf("/") + 1)) && "basename not starting with \"[name].\" or \"[name]-\""
		].filter(Boolean);
		if (problems.length > 0) unsupported.push(`${key}: ${JSON.stringify(value)} (${problems.join(", ")})`);
	}
	return unsupported;
}
function createClientCodeSplittingConfig(clientManualChunks) {
	const chunkGroup = (chunkName) => ({ name(moduleId) {
		return clientManualChunks(moduleId) === chunkName ? chunkName : null;
	} });
	return {
		minSize: 1e4,
		groups: [
			{ name(moduleId) {
				const chunkName = clientManualChunks(moduleId);
				return chunkName === "vinext-navigation" || chunkName === "vinext-app-router" ? null : chunkName ?? null;
			} },
			{
				...chunkGroup("vinext-navigation"),
				minSize: 0
			},
			chunkGroup("vinext-app-router")
		]
	};
}
/**
* Matches React framework packages (and the RSC flight runtime) inside
* `node_modules`. Used to split them into a dedicated "framework" chunk in the
* RSC server build.
*
* Why the RSC build needs this: without an explicit framework chunk, the
* bundler colocates React into whichever chunk first reaches it — typically the
* RSC entry chunk, which also carries the root layout's CSS. Modules that only
* import React for runtime helpers (notably `app/global-not-found.tsx`, which
* replaces the root layout for route-miss 404s) then import that entry chunk
* and inherit the root layout's CSS in their `serverResources` metadata. The
* 404 document ends up linking the layout's stylesheet last, so the layout's
* rules win the cascade over global-not-found's — the bug tracked in
* https://github.com/cloudflare/vinext/issues/1549.
*
* Splitting React into its own (CSS-free) chunk means global-not-found imports
* the framework chunk instead of the layout-bearing entry chunk, so it no
* longer inherits the root layout's CSS. The match list mirrors the client
* build's `framework` chunk, plus `react-server-dom-webpack` for the RSC flight
* runtime that the server environment bundles.
*
* Uses `[\\/]` rather than `/` for the path separator so it matches on Windows
* too, per the rolldown `codeSplitting` docs.
*/
const FRAMEWORK_PACKAGES = [
	"react",
	"react-dom",
	"scheduler",
	"react-server-dom-webpack"
];
/**
* Regex matching any {@link FRAMEWORK_PACKAGES} package inside `node_modules`.
* Derived from the package list so the regex and {@link isRscFrameworkModule}
* predicate can't drift.
*/
const RSC_FRAMEWORK_CHUNK_TEST = new RegExp(`[\\\\/]node_modules[\\\\/](${FRAMEWORK_PACKAGES.join("|")})[\\\\/]`);
function isRscFrameworkModule(id) {
	if (!id.includes("node_modules")) return false;
	const pkg = getPackageName(id);
	return pkg !== null && FRAMEWORK_PACKAGES.includes(pkg);
}
/**
* Keep virtual entry ids out of emitted RSC chunk filenames.
*
* Rolldown's entries-aware chunk names can contain the `\\0` virtual-id marker,
* which is not a portable module-specifier or filesystem name. Preserve every
* other character and remove both the printable and actual-NUL forms.
*/
function sanitizeRscChunkFileName(name) {
	const withoutVirtualMarkers = name.replaceAll("\\0", "");
	const invalid = /* @__PURE__ */ new Set([
		"<",
		">",
		":",
		"\"",
		"/",
		"\\",
		"|",
		"?",
		"*"
	]);
	let sanitized = "";
	for (const character of withoutVirtualMarkers) sanitized += character.charCodeAt(0) <= 31 || invalid.has(character) ? "_" : character;
	return sanitized;
}
/**
* Output config that isolates React (and the RSC flight runtime) into a
* dedicated "framework" chunk in the RSC server build. See
* {@link RSC_FRAMEWORK_CHUNK_TEST} for the motivation (issue #1549). Framework
* modules that are only reachable through dynamic imports must stay out of the
* eager framework chunk (issue #2073).
*/
function createRscFrameworkChunkOutputConfig() {
	return {
		sanitizeFileName: sanitizeRscChunkFileName,
		codeSplitting: { groups: [{
			name: "framework",
			test: RSC_FRAMEWORK_CHUNK_TEST,
			entriesAware: true
		}] }
	};
}
/**
* Returns Rolldown treeshake configuration for production client builds.
*
* The key optimization is moduleSideEffects: "no-external", which is supported
* by Rolldown and provides the DCE benefits for barrel-exporting libraries. It
* treats node_modules as side-effect-free while preserving side effects in
* local code.
*/
function getClientTreeshakeConfig() {
	return { moduleSideEffects: "no-external" };
}
function getBuildBundlerOptions(build) {
	return build?.rolldownOptions;
}
function withBuildBundlerOptions(bundlerOptions) {
	return { rolldownOptions: bundlerOptions };
}
/**
* Keep vinext modules partitioned by the stage entries that actually use them.
* Without an entry-aware catch-all, Rolldown may merge a small helper shared by
* request/response entries into a response-heavy chunk; importing that helper
* then evaluates React and renderer code on a request-stage cache hit.
*/
function createMultiStageCodeSplittingConfig(existing) {
	const base = existing && typeof existing === "object" ? existing : {};
	return {
		...base,
		groups: [{
			name: "vinext-stage-runtime",
			test: /(?:^|[/\\])(?:packages[/\\]vinext[/\\]src|(?:packages[/\\]vinext|node_modules[/\\](?:\.pnpm[/\\][^/\\]+[/\\]node_modules[/\\])?vinext)[/\\]dist)[/\\]/,
			entriesAware: true
		}, ...base.groups ?? []]
	};
}
/**
* Keep router stage chunks beside the server entry so their generated
* `./vinext-client-assets.js` and deploy-filled cacheability externals continue
* to resolve. Other chunks keep
* the host's existing output pattern (or vinext's server-assets default).
*/
function createMultiStageChunkFileNames(assetsDir, existing) {
	return (chunk) => {
		const name = sanitizeRscChunkFileName(chunk.name);
		if (chunk.moduleIds?.some((id) => /\/server\/app-ssr-entry\.[cm]?[jt]sx?$/.test(toSlash(id.split("?", 1)[0] ?? ""))) || [
			"app-router-entry",
			"pages-router-entry",
			"app-response-stage-entry",
			"pages-request-stage-entry",
			"pages-response-stage-entry",
			"virtual_vinext-rsc-entry",
			"virtual_vinext-request-stage",
			"virtual_vinext-response-stage"
		].some((entryName) => name.includes(entryName))) return `${name}-[hash].js`;
		if (typeof existing === "function") return existing({
			...chunk,
			name
		});
		return (existing ?? joinAssetFileNamePattern(assetsDir, "[name]-[hash].js")).replaceAll("[name]", name);
	};
}
/**
* The client environment builds after RSC and SSR, and Vite empties its
* output directory first. A client output directory that is, or contains, a
* server output directory would therefore delete the server build.
*/
function assertClientOutDirIsSeparate(root, dirs) {
	if (!dirs.clientOutDir) return;
	const clientOutDir = path.resolve(root, dirs.clientOutDir);
	const serverOutDirs = [["rscOutDir", dirs.rscOutDir ?? "dist/server"], ["ssrOutDir", dirs.ssrOutDir ?? "dist/server/ssr"]];
	for (const [name, dir] of serverOutDirs) {
		const relative = path.relative(clientOutDir, path.resolve(root, dir));
		if (relative === ".." || relative.startsWith("../") || path.isAbsolute(relative)) continue;
		throw new Error(`[vinext] clientOutDir "${dirs.clientOutDir}" contains ${name} "${dir}". The client build runs last and empties its output directory, which would delete the server build. Use separate output directories.`);
	}
}
function hasChunkGroups(output, ownGroups) {
	if (!output || typeof output !== "object") return false;
	const { advancedChunks, codeSplitting, manualChunks } = output;
	if (manualChunks !== void 0) return true;
	return [...advancedChunks?.groups ?? [], ...(codeSplitting && typeof codeSplitting === "object" ? codeSplitting.groups : void 0) ?? []].some((group) => !ownGroups.has(group));
}
/**
* Whether client output options have chunk groups (`codeSplitting.groups`,
* `advancedChunks.groups` or `manualChunks`) other than vinext's own
* `ownGroups`, whether they came from the user or another plugin. vinext's
* client-reference route grouping is disabled in that case: a manual group can
* move modules out of a route group's chunk, and that combination has been
* seen to evaluate modules out of order and break hydration.
*/
function hasUserClientChunkGroups(output, ownGroups) {
	return Array.isArray(output) ? output.some((entry) => hasChunkGroups(entry, ownGroups)) : hasChunkGroups(output, ownGroups);
}
//#endregion
export { RESOLVED_EAGER_CLIENT_REFERENCES_ID, RSC_FRAMEWORK_CHUNK_TEST, assertClientOutDirIsSeparate, createClientAssetFileNames, createClientCodeSplittingConfig, createClientManualChunks, createClientOutputFileNameDefaults, createMultiStageChunkFileNames, createMultiStageCodeSplittingConfig, createRscFrameworkChunkOutputConfig, createWorkerFileNames, findUnsupportedClientOutputFileNames, getBuildBundlerOptions, getClientTreeshakeConfig, getOutputFileNames, hasUserClientChunkGroups, isRscFrameworkModule, sanitizeRscChunkFileName, withBuildBundlerOptions };
