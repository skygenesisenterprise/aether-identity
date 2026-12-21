import path, { toSlash } from "./deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { detectPackageManager, formatMissingCloudflarePluginError, hasWranglerConfig } from "./utils/project.js";
import { escapeRegExp } from "./utils/regex.js";
import { buildViteResolveExtensions, createValidFileMatcher, findFileWithExts, normalizeViteResolveExtensions } from "./routing/file-matcher.js";
import { resolvePostcssStringPlugins } from "./plugins/postcss.js";
import { TRIVIA_PATTERN, hasImportAttributes, isTypeOnlyImport, parseModuleRecord, parseProgram } from "./plugins/ast-utils.js";
import { claimViteCliBuildInvocation, getViteCliInvocation, isViteCliConfigFile } from "./utils/vite-cli-invocation.js";
import { VINEXT_DEV_CLI_LIFECYCLE, applyDevServerDefaults, claimViteCliDevInvocation, createDevServerLifecyclePlugin, reserveViteCliDevInvocation } from "./cli-dev-config.js";
import { isUnknownRecord } from "./utils/record.js";
import { getReactUpgradeDeps, reactUpgradeRequiredMessage } from "./utils/react-version.js";
import { resolvePluginReactPath } from "./utils/plugin-react-version.js";
import { loadDotenv } from "./config/dotenv.js";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "./shims/constants.js";
import { serializeCacheLifeProfiles } from "./utils/cache-life-profiles.js";
import { VINEXT_MW_CTX_HEADER } from "./utils/protocol-headers.js";
import { encodeMiddlewareRequestHeaders } from "./utils/middleware-request-headers.js";
import { hasBasePath, restoreBasePath, stripBasePath } from "./utils/base-path.js";
import { INTERNAL_HEADERS, NEXTJS_DEPLOYMENT_ID_HEADER, VINEXT_INTERNAL_HEADERS, VINEXT_TIMING_HEADER } from "./server/headers.js";
import { methodNotAllowedResponse, notFoundStaticAssetResponse } from "./server/http-error-responses.js";
import { isOpenRedirectShaped, sendRepeatedSlashRedirect } from "./server/open-redirect.js";
import { canonicalizeRequestUrlPathname, normalizeTrailingSlash } from "./server/request-pipeline.js";
import { proxyExternalRequest } from "./config/config-matchers.js";
import { omitUnusedBuildSourcemap } from "./plugins/transform-result.js";
import { assetPrefixPathname, isNextStaticPath, resolveAssetsDir } from "./utils/asset-prefix.js";
import { RESOLVED_VIRTUAL_GOOGLE_FONTS, VIRTUAL_GOOGLE_FONTS, createGoogleFontsPlugin, createLocalFontsPlugin, generateGoogleFontsVirtualModule, parseStaticObjectLiteral } from "./plugins/fonts.js";
import { VINEXT_NEXT_CONFIG_PLUGIN_PROPERTY, createRscCompatibilityId, findNextConfigPath, lightningCssFeatureNamesToMask, loadNextConfig, resolveNextConfig, resolveNextConfigInput } from "./config/next-config.js";
import { normalizePathnameForRouteMatch, normalizePathnameForRouteMatchStrict } from "./routing/utils.js";
import { appRouteGraph, appRouter, invalidateAppRouteCache, matchAppRoute } from "./routing/app-router.js";
import { generateRouteTypes } from "./typegen.js";
import { apiRouter, invalidateRouteCache, matchRoute, pagesRouter } from "./routing/pages-router.js";
import { resolveRuntimeEntryModule } from "./entries/runtime-entry-module.js";
import { normalizePath as normalizePath$1 } from "./server/normalize-path.js";
import { validateMiddlewareMatcherPatterns } from "./server/middleware-matcher-pattern.js";
import { resolvePagesI18nRequest, shouldRestoreLocaleRootTrailingSlash } from "./server/pages-i18n.js";
import { encodeUrlParserIgnoredCharacters, isNextDataPathname, normalizeNextDataPagePathname, parseNextDataPathname, shouldAddTrailingSlashToPagesDataPath, urlParserCreatesPagesDataPath } from "./server/pages-data-route.js";
import { findInstrumentationClientFile, findInstrumentationFile, runInstrumentation } from "./server/instrumentation.js";
import { findMiddlewareFile, isProxyFile, runMiddleware } from "./server/middleware.js";
import { extractMiddlewareMatcherConfig, extractMiddlewareMatcherConfigValue, hasExportedName } from "./build/report.js";
import { generatePagesRequestEntry, generatePagesResponseEntry, generateServerEntry } from "./entries/pages-server-entry.js";
import { compileClientMiddlewareMatchers, generateClientEntry } from "./entries/pages-client-entry.js";
import { canonicalizeFilePath, isPathInside, isPathInsideOrEqual, stripJsExtension, stripViteModuleQuery } from "./utils/path.js";
import { logRequest, now } from "./server/request-log.js";
import { getPagesPreviewModeId } from "./server/pages-preview.js";
import { createSSRHandler } from "./server/dev-server.js";
import { signalFromNodeResponse } from "./server/node-response-signal.js";
import { handleApiRoute } from "./server/api-handler.js";
import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, isImageOptimizationPath, resolveDevImageRedirect } from "./server/image-optimization.js";
import { CACHEABILITY_MANIFEST_MODULE, CACHEABILITY_REQUEST_PROJECTION_MODULE } from "./server/cacheability-manifest.js";
import { PREGENERATED_CONCRETE_PATHS_MODULE } from "./server/pregenerated-concrete-paths.js";
import { isAppInterceptRenderedDynamically, isAppPageRouteRenderedDynamically } from "./build/app-page-static-eligibility.js";
import { rewriteOutputRootExternals } from "./build/output-root-externals.js";
import { installSocketErrorBackstop } from "./server/socket-error-backstop.js";
import { invalidateMetadataFileCache, scanMetadataFiles } from "./server/metadata-routes.js";
import { shouldInvalidateAppRouteFile } from "./server/dev-route-files.js";
import { createDirectRunner } from "./server/dev-module-runner.js";
import { appDirectoryNotFoundPath, rootBoundaryFiles, rootBoundaryRouteFiles } from "./entries/app-rsc-manifest.js";
import { validateDevRequest } from "./server/dev-origin-check.js";
import { createActionOwnerManifestPlugin } from "./plugins/action-owner-manifest.js";
import { generateAppRequestRscEntry, generateAppResponseRscEntry, generateRscEntry } from "./entries/app-rsc-entry.js";
import { generateSsrEntry } from "./entries/app-ssr-entry.js";
import { VINEXT_CACHE_CONFIG_PLUGIN_PROPERTY, VIRTUAL_CACHE_ADAPTERS, VIRTUAL_CDN_CACHE_ADAPTER, generateCacheAdaptersModule, generateCdnCacheAdapterModule } from "./cache/cache-adapters-virtual.js";
import { VIRTUAL_IMAGE_ADAPTERS, generateImageAdaptersModule } from "./image/image-adapters-virtual.js";
import { generateBrowserEntry, generateBrowserRouteManifestModule, toHashedRouteHandlerRoutes, toLinkPrefetchRoutes } from "./entries/app-browser-entry.js";
import { createRscScanGlobImportsPlugin, isRscScanGlobImportsAffected } from "./plugins/rsc-scan-glob-imports.js";
import { loadOrGenerateServerActionsEncryptionKey } from "./build/server-actions-encryption-key.js";
import { findOpenTelemetryPackages, mergeServerExternalPackages } from "./config/server-external-packages.js";
import { removeRequestHeaders } from "./server/remove-request-headers.js";
import { precompressAssets } from "./build/precompress.js";
import { VINEXT_PRERENDER_CONFIG_PLUGIN_PROPERTY, VINEXT_ROUTE_ROOT_CONFIG_PLUGIN_PROPERTY, normalizeVinextPrerenderConfig } from "./config/prerender.js";
import { VINEXT_CLIENT_ENTRY_MANIFEST, VINEXT_CLIENT_REFERENCE_SOURCES } from "./utils/client-entry-manifest.js";
import { PAGES_CLIENT_ASSETS_MODULE, buildPagesClientAssetsModule, collectClientBuildFiles, writePagesClientAssetsModuleIfMissing } from "./build/pages-client-assets-module.js";
import { createPreviewBuildCredentials, getPreviewBuildCredentials } from "./build/preview-credentials.js";
import { VINEXT_BUILD_LIFECYCLE_CONFIG, createBuildLifecyclePlugins } from "./build/lifecycle.js";
import { ensureAssetsIgnore } from "./build/assets-ignore.js";
import { registerNitroPublicFiles } from "./build/nitro-public-files.js";
import { emitNextClientRuntimeManifests, getPagesManifestPage } from "./build/next-client-runtime-manifests.js";
import { collectInlineCssManifest, injectInlineCssManifestGlobal } from "./build/inline-css.js";
import { readTrustedRevalidationHostname } from "./server/revalidation-host.js";
import { sealForwardedMiddlewareContext } from "./server/forwarded-middleware-context.js";
import { installDevStackSourcemapMiddleware } from "./server/dev-stack-sourcemap.js";
import { traceFrameworkRequest } from "./server/request-tracing.js";
import { publicFileRouteKey } from "./utils/public-file-path.js";
import { runPagesRequest } from "./server/pages-request-pipeline.js";
import { pagesRouteHasPriorityOverAppRoute, validateHybridRouteConflicts } from "./server/hybrid-route-priority.js";
import { hasReactCompilerPlugin, isReactCompilerPlugin, isReactCompilerRequested, reactCompilerUnsupportedMessage } from "./utils/react-compiler-support.js";
import { VIRTUAL_MODULE_ID_RE } from "./utils/virtual-module.js";
import { assertNoPublicDirAssetConflict, assertNoPublicNextRequestConflict } from "./build/public-dir-conflict.js";
import { renderVinextBuiltUrl } from "./utils/built-asset-url.js";
import { asyncHooksStubPlugin } from "./plugins/async-hooks-stub.js";
import { createNitroDevDepsOptimizerGatePlugin } from "./plugins/nitro-dev-deps-optimizer-gate.js";
import { createClientCompileHintsPlugin } from "./plugins/client-compile-hints.js";
import { clientReferenceDedupPlugin } from "./plugins/client-reference-dedup.js";
import { dataUrlCssPlugin } from "./plugins/css-data-url.js";
import { createCssModuleImportCompatibilityPlugin } from "./plugins/css-module-imports.js";
import { createCssTargetPlugin } from "./plugins/css-target.js";
import { createWorkerImageImportsPlugin } from "./plugins/worker-image-imports.js";
import { assertClientOutDirIsSeparate, createClientAssetFileNames, createClientCodeSplittingConfig, createClientManualChunks, createClientOutputFileNameDefaults, createMultiStageChunkFileNames, createMultiStageCodeSplittingConfig, createRscFrameworkChunkOutputConfig, createWorkerFileNames, findUnsupportedClientOutputFileNames, getBuildBundlerOptions, getClientTreeshakeConfig, getOutputFileNames, withBuildBundlerOptions } from "./build/client-build-config.js";
import { createRouteClientReferencesFallbackPlugin, createRscClientReferenceLoadersPlugin } from "./plugins/rsc-client-reference-loaders.js";
import { createRscReferenceValidationNormalizerPlugin } from "./plugins/rsc-reference-validation-normalizer.js";
import { createScanBuildCssPlugin } from "./plugins/scan-build-css.js";
import { createInstrumentationClientTransformPlugin, createInstrumentationServerTransformPlugin } from "./plugins/instrumentation-client.js";
import { createNextIntlCatalogPlugin } from "./plugins/next-intl-catalog.js";
import { createStyledJsxPlugin } from "./plugins/styled-jsx.js";
import { INSTRUMENTATION_CLIENT_EMPTY_MODULE, generateInstrumentationClientInjectModule } from "./client/instrumentation-client-inject.js";
import { isServerEnvironment } from "./plugins/environment.js";
import { createMiddlewareServerOnlyPlugin } from "./plugins/middleware-server-only.js";
import { createPagesNodeExternalsPlugin } from "./plugins/pages-node-externals.js";
import { createCloudflareDevModuleUrlsPlugin } from "./plugins/cloudflare-dev-module-urls.js";
import { validateMiddlewareModuleExports } from "./plugins/middleware-export-validation.js";
import { createOptimizeImportsPlugin } from "./plugins/optimize-imports.js";
import { augmentSsrManifestFromBundle, relativeWithinRoot, tryRealpathSync } from "./build/ssr-manifest.js";
import { createDynamicPreloadMetadataPlugin } from "./plugins/dynamic-preload-metadata.js";
import { createTransformCache } from "./plugins/transform-cache.js";
import { createOgHarfbuzzPlugin } from "./plugins/og-harfbuzz.js";
import { createOgAssetsPlugin, createOgInlineFetchAssetsPlugin } from "./plugins/og-assets.js";
import { createUseCacheCallablePlugin } from "./plugins/use-cache-callable.js";
import { SSR_EXTERNAL_REACT_ENTRIES, VINEXT_OPTIMIZE_DEPS_EXCLUDE, mergeOptimizeDepsExclude } from "./plugins/rsc-client-shim-excludes.js";
import { createServerExternalsManifestPlugin } from "./plugins/server-externals-manifest.js";
import { createTransitiveExternalsPlugin } from "./plugins/transitive-externals.js";
import public_shim_map_default from "./shims/public-shim-map.json.js";
import { computeClientRuntimeMetadata } from "./utils/client-runtime-metadata.js";
import { readPrerenderSecret, readServerRuntimeOutputDirs } from "./build/server-manifest.js";
import { ModuleDependencyStore, createModuleDependencyCache } from "./build/module-dependency-cache.js";
import { markCssUrlAssetReferences, restoreDedupedCssAssetReferences } from "./build/css-url-assets.js";
import { buildSassPreprocessorOptions, createSassAwareFileSystemLoader, createSassCssUrlAssetImporter, createSassTildeImporter, createSassTsconfigPathImporters } from "./plugins/sass.js";
import { collectClientReferenceChunks, collectClientReferenceSources } from "./build/client-reference-chunks.js";
import { EXPORT_ALL_CANDIDATE_FILTER, hasExportAllCandidate, stripServerExports, validatePageExports } from "./plugins/strip-server-exports.js";
import { removeConsoleCalls } from "./plugins/remove-console.js";
import { createImportMetaUrlPlugin } from "./plugins/import-meta-url.js";
import { SERVER_ONLY_SPECIFIER_RE, createWorkerServerOnlyImportsPlugin } from "./plugins/worker-server-only-imports.js";
import { createWorkerUseServerPlugins } from "./plugins/worker-use-server.js";
import { createRequireContextPlugin } from "./plugins/require-context.js";
import { commonJsEsmFacadeOptimizeDepsPlugin, stripEsmCommonJsExportFacade } from "./plugins/commonjs-esm-facade.js";
import { COMMONJS_SYNTAX_CODE_FILTER } from "./plugins/commonjs-syntax.js";
import { createRequireConditionResolutionPlugin, isConditionalRequireScriptModuleId } from "./plugins/require-condition-resolution.js";
import { createExtensionlessDynamicImportPlugin } from "./plugins/extensionless-dynamic-import.js";
import { createWasmModuleImportPlugin } from "./plugins/wasm-module-import.js";
import { consumerEnvironmentConditionFilter, getTypeofWindowReplacement, mayFoldChangeScannedImports, replaceConsumerEnvironmentConditions } from "./plugins/typeof-window.js";
import { hasMdxFiles, loadMdxEsmReader, pageExtensionsIncludeMdx } from "./utils/mdx-scan.js";
import { scanPublicFileRoutes, scanPublicFiles } from "./utils/public-routes.js";
import { createIgnoreDynamicRequestsPlugin } from "./plugins/ignore-dynamic-requests.js";
import { assertPluginRscVersion, needsAppReactServerDom } from "./utils/plugin-rsc-version.js";
import { assertSupportedViteVersion, getDepOptimizeNodeEnvOptions, serializeViteDefine } from "./utils/vite-version.js";
import { staticExportApp, staticExportPages } from "./build/static-export.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { createIdResolver, createLogger, esmExternalRequirePlugin, isRunnableDevEnvironment, transformWithOxc } from "vite";
import { createHash, randomBytes } from "node:crypto";
import MagicString from "magic-string";
import commonjs from "vite-plugin-commonjs";
//#region src/index.ts
const PAGES_CLOUDFLARE_WORKER_OPTIMIZE_DEPS_EXCLUDE = Object.freeze(["vinext/server/fetch-handler", "vinext/server/pages-router-entry"]);
const PAGES_CLOUDFLARE_WORKER_OPTIMIZE_DEPS_INCLUDE = Object.freeze([
	"react",
	"react-dom",
	"react-dom/server.edge",
	"react/jsx-runtime",
	"react/jsx-dev-runtime"
]);
const PAGES_CLOUDFLARE_WORKER_OPTIONAL_OPTIMIZE_DEPS_INCLUDE = Object.freeze([
	"use-sync-external-store/with-selector",
	"vinext > @vitejs/plugin-rsc/react/rsc",
	"vinext > @unpic/react",
	"vinext > ipaddr.js"
]);
const APP_CLIENT_OPTIONAL_OPTIMIZE_DEPS_INCLUDE = Object.freeze([
	"use-sync-external-store/shim",
	"use-sync-external-store/shim/index.js",
	"use-sync-external-store/shim/with-selector",
	"use-sync-external-store/shim/with-selector.js",
	"use-sync-external-store/with-selector",
	"use-sync-external-store/with-selector.js"
]);
const CLIENT_OPTIONAL_OPTIMIZE_DEPS_INCLUDE = Object.freeze([
	"vinext > @unpic/react",
	"vinext > ipaddr.js",
	"vinext > web-vitals"
]);
const ANSI_ESCAPE_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const RSC_ENVIRONMENTS = /* @__PURE__ */ new Set([
	"rsc",
	"ssr",
	"client"
]);
const VINEXT_GENERATED_DIR_RE = /(?:^|[/\\])\.vinext(?:[/\\]|$)/;
const FORWARDED_MIDDLEWARE_CONTEXT_HEADERS = /* @__PURE__ */ new Set([VINEXT_MW_CTX_HEADER]);
const STRIPPED_INTERNAL_REQUEST_HEADERS = /* @__PURE__ */ new Set([...INTERNAL_HEADERS, ...VINEXT_INTERNAL_HEADERS]);
function removeForwardedMiddlewareContext(req) {
	removeRequestHeaders(req, FORWARDED_MIDDLEWARE_CONTEXT_HEADERS);
}
function setForwardedMiddlewareContext(req, key, context) {
	removeForwardedMiddlewareContext(req);
	const value = sealForwardedMiddlewareContext(key, context);
	req.headers[VINEXT_MW_CTX_HEADER] = value;
	req.rawHeaders.push(VINEXT_MW_CTX_HEADER, value);
}
function scopeRscPlugin(plugin) {
	const applyToEnvironment = plugin.applyToEnvironment;
	return {
		...plugin,
		applyToEnvironment(environment) {
			if (!RSC_ENVIRONMENTS.has(environment.name)) return false;
			return applyToEnvironment?.(environment) ?? true;
		}
	};
}
const earlyViteCliInvocation = getViteCliInvocation();
let earlyDotenv;
const viteCliBuildConfigNodeEnv = earlyViteCliInvocation?.command === "build" && process.env.NODE_ENV === "test" ? "test" : void 0;
if (earlyViteCliInvocation) {
	if (!process.env.NODE_ENV) Reflect.set(process.env, "NODE_ENV", earlyViteCliInvocation.command === "build" ? viteCliBuildConfigNodeEnv ?? "production" : earlyViteCliInvocation.mode === "test" ? "test" : "development");
	earlyDotenv = {
		dir: path.resolve(earlyViteCliInvocation.root),
		env: loadDotenv({
			root: earlyViteCliInvocation.root,
			mode: earlyViteCliInvocation.mode
		}).loadedEnv
	};
}
installSocketErrorBackstop();
const INVALID_SERVER_ONLY_ID_PREFIX = "\0vinext:invalid-server-only:";
const INVALID_SERVER_ONLY_ID_RE = /^\0vinext:invalid-server-only:/;
function createServerOnlyClientImportError(importer) {
	return /* @__PURE__ */ new Error(`You're importing a module that depends on "server-only". This API is only available in Server Components in the App Router, but ${importer || "this module"} is reachable from a client bundle.`);
}
function hasServerOnlyMarkerImport(code) {
	if (!code.includes("server-only")) return false;
	const record = parseModuleRecord(code, "js");
	if (!record) return false;
	if (record.staticImports.some((statement) => statement.moduleRequest.value === "server-only")) return true;
	if (!code.includes("require")) return false;
	let ast;
	try {
		ast = parseProgram(code);
	} catch {
		return false;
	}
	function walk(node) {
		if (!node) return false;
		if (Array.isArray(node)) return node.some((child) => walk(child));
		if (typeof node !== "object") return false;
		if (node.type === "CallExpression") {
			const call = node;
			if (call.callee?.type === "Identifier" && call.callee.name === "require" && call.arguments?.[0]?.type === "Literal" && call.arguments[0].value === "server-only") return true;
		}
		for (const key of Object.keys(node)) {
			if (key === "type" || key === "start" || key === "end" || key === "loc" || key === "parent") continue;
			const value = node[key];
			if (Array.isArray(value)) {
				if (value.some((child) => child && typeof child === "object" && walk(child))) return true;
			} else if (value && typeof value === "object" && "type" in value) {
				if (walk(value)) return true;
			}
		}
		return false;
	}
	return walk(ast.body);
}
const __dirname = import.meta.dirname;
function resolveOptionalDependency(projectRoot, specifier) {
	try {
		return createRequire(path.join(projectRoot, "package.json")).resolve(specifier);
	} catch {}
	try {
		return createRequire(import.meta.url).resolve(specifier);
	} catch {}
	return null;
}
function resolveShimModulePath(shimsDir, moduleName) {
	for (const ext of [
		".ts",
		".tsx",
		".js"
	]) {
		const candidate = path.join(shimsDir, `${moduleName}${ext}`);
		if (fs.existsSync(candidate)) return candidate;
	}
	return path.join(shimsDir, `${moduleName}.js`);
}
const PATCHED_SERVER_PACKAGES = ["@vercel/og"];
function isVercelOgImport(id) {
	return id === "@vercel/og" || id === "@vercel/og.js";
}
function isVinextOgShimImporter(importer) {
	if (!importer) return false;
	const cleanImporter = (importer.startsWith("\0") ? importer.slice(1) : importer).split("?")[0];
	const normalizedImporter = toSlash(cleanImporter);
	return normalizedImporter.endsWith("/shims/og.tsx") || normalizedImporter.endsWith("/shims/og.js") || normalizedImporter.endsWith("/dist/shims/og.js");
}
function toRelativeFileEntry(root, absPath) {
	return path.relative(root, absPath);
}
const DEV_PAGES_CLIENT_ENTRY = "/@id/__x00__virtual:vinext-client-entry";
const STYLESHEET_IMPORT_RE = /\.(?:css|scss|sass)$/i;
const STYLESHEET_FILE_RE = /\.(?:css|scss|sass)$/i;
const SCRIPT_IMPORT_RE = /\.(?:[cm]?[jt]sx?)$/i;
const GLOBAL_NOT_FOUND_CSS_QUERY = "?vinext-global-not-found-css";
function toMagicStringTransformResult(output) {
	return {
		code: output.toString(),
		map: output.generateMap({ hires: "boundary" })
	};
}
function parserLanguageForScript(id) {
	const cleanId = stripViteModuleQuery(id).toLowerCase();
	return cleanId.endsWith(".ts") || cleanId.endsWith(".mts") || cleanId.endsWith(".cts") ? "ts" : "tsx";
}
function isStylesheetSpecifier(specifier) {
	if (specifier.includes("?") || specifier.includes("#")) return false;
	return STYLESHEET_IMPORT_RE.test(specifier.toLowerCase());
}
function isMdxModuleId(id) {
	return stripViteModuleQuery(id).toLowerCase().endsWith(".mdx");
}
function isolateMdxStylesheetImports(code) {
	const importRe = /(^|[;\n])(\s*import\s*)(["'])([^"'\n;]+)(\3)/g;
	let output = null;
	for (const match of code.matchAll(importRe)) {
		const specifier = match[4];
		if (!isStylesheetSpecifier(specifier)) continue;
		const specifierStart = match.index + match[1].length + match[2].length + match[3].length;
		const specifierEnd = specifierStart + specifier.length;
		output ??= new MagicString(code);
		output.overwrite(specifierStart, specifierEnd, specifier + GLOBAL_NOT_FOUND_CSS_QUERY);
	}
	return output ? toMagicStringTransformResult(output) : null;
}
function isolateGlobalNotFoundStylesheetImports(code, id) {
	if (isMdxModuleId(id)) return isolateMdxStylesheetImports(code);
	const record = parseModuleRecord(code, parserLanguageForScript(id));
	if (!record) return null;
	let output = null;
	for (const statement of record.staticImports) {
		if (statement.entries.length > 0 || isTypeOnlyImport(code, statement)) continue;
		const source = statement.moduleRequest;
		if (hasImportAttributes(code, source.end, statement.end)) continue;
		if (!isStylesheetSpecifier(source.value)) continue;
		output ??= new MagicString(code);
		output.overwrite(source.start, source.end, JSON.stringify(source.value + GLOBAL_NOT_FOUND_CSS_QUERY));
	}
	return output ? toMagicStringTransformResult(output) : null;
}
function isScriptModuleId(id) {
	return SCRIPT_IMPORT_RE.test(stripViteModuleQuery(id).toLowerCase());
}
function commonjsTransformFilter(id, transformProjectLocalCommonJs = false, transformBundledDependencies = false, isBundledCommonJsDependency = () => false) {
	const cleanId = toSlash(stripViteModuleQuery(id));
	if (isConditionalRequireScriptModuleId(cleanId)) return true;
	if (transformBundledDependencies && isBundledCommonJsDependency(cleanId)) return true;
	if (/\.c[jt]s$/i.test(cleanId) && !cleanId.includes("node_modules")) return transformProjectLocalCommonJs;
}
const EMPTY_EXPORT_PRESCAN = new RegExp(String.raw`\bexport${TRIVIA_PATTERN}*\{${TRIVIA_PATTERN}*\}`);
/**
* Sources of a module's static imports and re-exports, in source order.
* Type-only declarations and declarations with import attributes are skipped.
*/
function runtimeStaticDependencySpecifiers(code, record, lang) {
	const dependencies = [];
	for (const statement of record.staticImports) {
		if (isTypeOnlyImport(code, statement)) continue;
		if (hasImportAttributes(code, statement.moduleRequest.end, statement.end)) continue;
		dependencies.push({
			start: statement.start,
			specifier: statement.moduleRequest.value
		});
	}
	for (const statement of record.staticExports) {
		const source = statement.entries[0]?.moduleRequest;
		if (!source || statement.entries.every((entry) => entry.isType)) continue;
		if (hasImportAttributes(code, source.end, statement.end)) continue;
		dependencies.push({
			start: statement.start,
			specifier: source.value
		});
	}
	if (EMPTY_EXPORT_PRESCAN.test(code)) {
		let program = null;
		try {
			program = parseProgram(code, { lang });
		} catch {}
		for (const statement of program?.body ?? []) {
			if (statement.type !== "ExportNamedDeclaration" || !statement.source) continue;
			if (statement.specifiers.length > 0 || statement.exportKind === "type") continue;
			if (statement.attributes.length > 0) continue;
			dependencies.push({
				start: statement.start,
				specifier: statement.source.value
			});
		}
	}
	return dependencies.sort((a, b) => a.start - b.start).map(({ specifier }) => specifier);
}
function resolvedStylesheetToDevManifestAsset(root, resolvedId) {
	const cleanId = stripViteModuleQuery(resolvedId);
	if (!path.isAbsolute(cleanId)) return null;
	const rootForRelative = tryRealpathSync(root) ?? root;
	const fileForRelative = tryRealpathSync(cleanId) ?? cleanId;
	const relativePath = path.relative(rootForRelative, fileForRelative);
	if (relativePath !== "" && !relativePath.startsWith("..") && !path.isAbsolute(relativePath)) return relativePath;
	return `@fs/${toSlash(cleanId).replace(/^\/+/, "")}`;
}
async function collectDevPagesAppStylesheetAssets(appFilePath, getModuleDependencies) {
	const stylesheetAssets = [];
	const seenAssets = /* @__PURE__ */ new Set();
	const seenModules = /* @__PURE__ */ new Set();
	async function visitModule(modulePath) {
		if (seenModules.has(modulePath)) return;
		seenModules.add(modulePath);
		for (const dependency of await getModuleDependencies(modulePath)) if (dependency.type === "stylesheet") {
			if (seenAssets.has(dependency.asset)) continue;
			seenAssets.add(dependency.asset);
			stylesheetAssets.push(dependency.asset);
		} else await visitModule(dependency.id);
	}
	await visitModule(appFilePath);
	return stylesheetAssets;
}
function createDevPagesModuleDependencyReader(root, resolve, store) {
	return createModuleDependencyCache((modulePath) => store.read(modulePath, collectModuleDependencies));
	async function collectModuleDependencies(modulePath) {
		const dependencies = [];
		const entry = {
			dependencies,
			resolvedFiles: [],
			cacheable: true
		};
		const cleanModulePath = stripViteModuleQuery(modulePath);
		if (!path.isAbsolute(cleanModulePath) || !fs.existsSync(cleanModulePath)) return entry;
		let code;
		try {
			code = fs.readFileSync(cleanModulePath, "utf-8");
		} catch {
			return {
				...entry,
				cacheable: false
			};
		}
		const record = parseModuleRecord(code, parserLanguageForScript(cleanModulePath));
		if (!record) return entry;
		for (const specifier of runtimeStaticDependencySpecifiers(code, record, parserLanguageForScript(cleanModulePath))) {
			const resolved = await resolve(specifier, cleanModulePath, { skipSelf: false });
			if (!resolved?.id) {
				entry.cacheable = false;
				continue;
			}
			entry.resolvedFiles.push(stripViteModuleQuery(resolved.id));
			if (isStylesheetSpecifier(specifier) || isStylesheetSpecifier(resolved.id)) {
				const asset = resolvedStylesheetToDevManifestAsset(root, resolved.id);
				if (asset) dependencies.push({
					type: "stylesheet",
					asset
				});
			} else if (!specifier.includes("?") && !specifier.includes("#") && isScriptModuleId(resolved.id)) dependencies.push({
				type: "script",
				id: resolved.id
			});
		}
		return entry;
	}
}
const TSCONFIG_FILES = ["tsconfig.json", "jsconfig.json"];
function resolveTsconfigPathCandidate(candidate) {
	const candidates = candidate.endsWith(".json") ? [candidate] : [
		candidate,
		`${candidate}.json`,
		path.join(candidate, "tsconfig.json")
	];
	for (const item of candidates) if (fs.existsSync(item) && fs.statSync(item).isFile()) return item;
	return null;
}
/**
* Normalize a tsconfig `extends` field into a list of specifier strings.
*
* TypeScript 5.0+ allows `extends` to be either a string or an array of
* strings. Matches Next.js's handling in
* packages/next/src/build/next-config-ts/transpile-config.ts, where parents
* are iterated in order and later entries override earlier ones.
*/
function normalizeTsconfigExtends(extendsField) {
	if (typeof extendsField === "string") return [extendsField];
	if (Array.isArray(extendsField)) return extendsField.filter((value) => typeof value === "string");
	return [];
}
function resolveTsconfigExtends(configPath, specifier) {
	const fromDir = path.dirname(configPath);
	if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("\\")) return resolveTsconfigPathCandidate(path.resolve(fromDir, specifier));
	const requireFromConfig = createRequire(configPath);
	const candidates = [
		specifier,
		`${specifier}.json`,
		path.join(specifier, "tsconfig.json")
	];
	for (const item of candidates) try {
		return requireFromConfig.resolve(item);
	} catch {}
	return null;
}
function mergeSassTsconfigPathAliases(...groups) {
	const merged = /* @__PURE__ */ new Map();
	for (const group of groups) for (const alias of group) merged.set(alias.find, alias);
	return [...merged.values()];
}
function hasZeroOrOneAsterisk(value) {
	const first = value.indexOf("*");
	return first < 0 || first === value.lastIndexOf("*");
}
function materializeTsconfigPathAliases(pathsConfig, baseUrl, projectRoot) {
	const vite = {};
	const viteExact = {};
	const sass = [];
	for (const [find, rawTargets] of Object.entries(pathsConfig)) {
		const targets = Array.isArray(rawTargets) ? rawTargets.filter((value) => typeof value === "string") : typeof rawTargets === "string" ? [rawTargets] : [];
		if (targets.length === 0) continue;
		if (find.length > 0 && hasZeroOrOneAsterisk(find)) {
			const findHasStar = find.includes("*");
			const replacements = targets.filter((target) => target.length > 0 && hasZeroOrOneAsterisk(target) && (findHasStar || !target.includes("*"))).map((target) => path.resolve(baseUrl, target));
			if (replacements.length > 0) sass.push({
				find,
				replacements
			});
		}
		const target = targets[0];
		if (find.includes("*") || target.includes("*")) {
			if (!find.endsWith("/*") || !target.endsWith("/*")) continue;
			if (find.indexOf("*") !== find.length - 1 || target.indexOf("*") !== target.length - 1) continue;
			const aliasKey = find.slice(0, -2);
			const targetDir = target.slice(0, -2);
			if (!aliasKey || !targetDir) continue;
			vite[aliasKey] = toViteAliasReplacement(path.resolve(baseUrl, targetDir), projectRoot);
			continue;
		}
		viteExact[find] = toViteAliasReplacement(path.resolve(baseUrl, target), projectRoot);
	}
	return {
		vite,
		viteExact,
		sass
	};
}
function toViteAliasReplacement(absolutePath, projectRoot) {
	const normalizedPath = toSlash(absolutePath);
	const rootCandidates = /* @__PURE__ */ new Set([projectRoot]);
	const realRoot = tryRealpathSync(projectRoot);
	if (realRoot) rootCandidates.add(realRoot);
	const pathCandidates = /* @__PURE__ */ new Set([absolutePath]);
	const realPath = tryRealpathSync(absolutePath);
	if (realPath) pathCandidates.add(realPath);
	for (const rootCandidate of rootCandidates) for (const pathCandidate of pathCandidates) {
		if (pathCandidate === rootCandidate) return normalizedPath;
		const relativeId = relativeWithinRoot(rootCandidate, pathCandidate);
		if (relativeId) return "/" + relativeId;
	}
	return normalizedPath;
}
function resolveSwcHelpersAlias(root) {
	const rootRequire = createRequire(path.join(root, "package.json"));
	const resolvers = [];
	try {
		const nextPackageJson = rootRequire.resolve("next/package.json");
		const realNextPackageJson = tryRealpathSync(nextPackageJson) ?? nextPackageJson;
		resolvers.push(createRequire(realNextPackageJson));
	} catch {}
	resolvers.push(rootRequire, createRequire(import.meta.url));
	for (const resolver of resolvers) try {
		const packageJsonPath = resolver.resolve("@swc/helpers/package.json");
		return path.join(path.dirname(packageJsonPath), "_");
	} catch {}
}
function loadTsconfigPathAliases(configPath, projectRoot, seen = /* @__PURE__ */ new Set()) {
	const normalizedPath = tryRealpathSync(configPath) ?? configPath;
	if (seen.has(normalizedPath)) return {
		vite: {},
		viteExact: {},
		sass: []
	};
	seen.add(normalizedPath);
	let parsed = null;
	try {
		parsed = parseStaticObjectLiteral(fs.readFileSync(normalizedPath, "utf-8"));
	} catch {
		return {
			vite: {},
			viteExact: {},
			sass: []
		};
	}
	if (!parsed) return {
		vite: {},
		viteExact: {},
		sass: []
	};
	let aliases = {
		vite: {},
		viteExact: {},
		sass: []
	};
	for (const extendsSpecifier of normalizeTsconfigExtends(parsed.extends)) {
		const extendedPath = resolveTsconfigExtends(normalizedPath, extendsSpecifier);
		if (extendedPath) {
			const parent = loadTsconfigPathAliases(extendedPath, projectRoot, seen);
			aliases = {
				vite: {
					...aliases.vite,
					...parent.vite
				},
				viteExact: {
					...aliases.viteExact,
					...parent.viteExact
				},
				sass: mergeSassTsconfigPathAliases(aliases.sass, parent.sass)
			};
		}
	}
	const compilerOptions = isUnknownRecord(parsed.compilerOptions) ? parsed.compilerOptions : null;
	const pathsConfig = compilerOptions && isUnknownRecord(compilerOptions.paths) ? compilerOptions.paths : null;
	if (!pathsConfig) return aliases;
	const baseUrl = compilerOptions && typeof compilerOptions.baseUrl === "string" ? compilerOptions.baseUrl : ".";
	const own = materializeTsconfigPathAliases(pathsConfig, path.resolve(path.dirname(normalizedPath), baseUrl), projectRoot);
	return {
		vite: {
			...aliases.vite,
			...own.vite
		},
		viteExact: {
			...aliases.viteExact,
			...own.viteExact
		},
		sass: mergeSassTsconfigPathAliases(aliases.sass, own.sass)
	};
}
/**
* Read the vinext package version once at plugin load. Surfaced via
* `process.env.__NEXT_VERSION` define so `window.next.version` lands a
* real string instead of the `"vinext"` fallback. Resolved relative to
* this module's own `package.json`, not the project root.
*
* Defaults to `"vinext"` on read failure so a malformed install never
* breaks the build — only the diagnostic global loses fidelity.
*/
let _vinextVersionCache = null;
function getVinextVersion() {
	if (_vinextVersionCache !== null) return _vinextVersionCache;
	try {
		const pkgUrl = new URL("../package.json", import.meta.url);
		const pkg = JSON.parse(fs.readFileSync(pkgUrl, "utf-8"));
		_vinextVersionCache = typeof pkg.version === "string" ? pkg.version : "vinext";
	} catch {
		_vinextVersionCache = "vinext";
	}
	return _vinextVersionCache;
}
function mergeStringArrayValues(value, additions) {
	return [.../* @__PURE__ */ new Set([...value === void 0 ? [] : Array.isArray(value) ? value : [value], ...additions])];
}
function stripAnsi(value) {
	return value.replace(ANSI_ESCAPE_RE, "");
}
function createOptionalOptimizeDepsLogger(logger, warnings) {
	if (warnings.size === 0) return logger;
	return {
		get hasWarned() {
			return logger.hasWarned;
		},
		set hasWarned(value) {
			logger.hasWarned = value;
		},
		info: logger.info.bind(logger),
		warn(msg, options) {
			if (!warnings.has(stripAnsi(msg))) logger.warn(msg, options);
		},
		warnOnce: logger.warnOnce.bind(logger),
		error: logger.error.bind(logger),
		clearScreen: logger.clearScreen.bind(logger),
		hasErrorLogged: logger.hasErrorLogged.bind(logger)
	};
}
const _tsconfigAliasCache = /* @__PURE__ */ new Map();
/**
* Order materialized tsconfig path aliases by descending prefix length.
*
* TypeScript (and Next.js) match `paths` patterns by longest matched prefix,
* regardless of declaration order, while Vite's alias plugin picks the first
* matching entry. Overlapping patterns like `@/*` + `@/public/*` must
* therefore be materialized longest-first or the general pattern shadows the
* specific one (`@/public/foo.svg` would resolve into `src/public/`).
*/
function sortTsconfigAliasesBySpecificity(aliases) {
	return Object.fromEntries(Object.entries(aliases).sort((a, b) => b[0].length - a[0].length));
}
function resolveTsconfigAliases(projectRoot, configuredPath) {
	const configPath = configuredPath ? path.resolve(projectRoot, configuredPath) : void 0;
	const cacheKey = configPath ?? projectRoot;
	if (_tsconfigAliasCache.has(cacheKey)) return _tsconfigAliasCache.get(cacheKey);
	let aliases = {
		vite: {},
		viteExact: {},
		sass: []
	};
	for (const candidate of configPath ? [configPath] : TSCONFIG_FILES.map((name) => path.join(projectRoot, name))) {
		if (!fs.existsSync(candidate)) continue;
		const materialized = loadTsconfigPathAliases(candidate, projectRoot);
		aliases = {
			...materialized,
			vite: sortTsconfigAliasesBySpecificity(materialized.vite)
		};
		break;
	}
	aliases.vite = Object.fromEntries(Object.entries(aliases.vite).filter(([find]) => !_reactServerShims.has(find)));
	aliases.viteExact = Object.fromEntries(Object.entries(aliases.viteExact).filter(([find]) => !_reactServerShims.has(find)));
	_tsconfigAliasCache.set(cacheKey, aliases);
	return aliases;
}
/**
* Stylesheet importer contexts as seen by Vite's internal CSS resolvers.
*
* Vite resolves CSS `@import`/`composes`/`url()` specifiers through a
* dedicated resolver container that only runs the alias plugin plus Vite's
* own resolver — user plugins never participate. The importer is either the
* stylesheet's own path (sass, CSS modules `composes`, url() rewriting) or a
* synthetic `<basedir>/*` (postcss-import, less).
*/
const STYLESHEET_IMPORTER_RE = /\.(?:css|scss|sass|less|styl|stylus|pcss|sss)$/i;
function isStylesheetImporter(importer) {
	if (!importer) return false;
	if (importer.endsWith("/*") || importer.endsWith("\\*")) return true;
	return STYLESHEET_IMPORTER_RE.test(stripViteModuleQuery(importer));
}
/**
* Alias resolver for tsconfig-derived path aliases that keeps them out of
* stylesheet resolution.
*
* TypeScript `paths` never apply to CSS in Next.js — `@import` specifiers in
* stylesheets use standard bundler resolution, including package.json
* `exports` maps. A blind prefix-replacement alias breaks that: with
* `"@scope/ui/*": ["../../packages/ui/src/*"]` in tsconfig, an
* `@import "@scope/ui/globals.css"` whose real target is `exports`-mapped
* gets rewritten to a nonexistent source path and fails with ENOENT.
*
* Returning `null` for stylesheet importers makes the alias plugin fall
* through, so Vite's own resolver handles the original specifier. JS/TS
* importers keep the default alias behavior (Next.js applies `paths` there,
* including for `import "@/styles/globals.css"` from a layout), and Vite's
* glob/dynamic-import transforms — which require blind prefix replacement
* because their patterns never exist on disk — keep working.
*/
const tsconfigAliasCustomResolver = async function(updatedId, importer, options) {
	if (isStylesheetImporter(importer)) return null;
	return await this.resolve(updatedId, importer, {
		...options,
		skipSelf: true
	}) ?? { id: updatedId };
};
function aliasFindMatches(find, id) {
	if (typeof find === "string") return id === find || id.startsWith(`${find}/`);
	const { lastIndex } = find;
	find.lastIndex = 0;
	const matches = find.test(id);
	find.lastIndex = lastIndex;
	return matches;
}
/**
* Convert the merged alias map into Vite alias entries, attaching the
* stylesheet-scoping resolver to entries that came from tsconfig `paths`.
* Array order preserves the map's first-match ordering.
*
* Exact tsconfig keys come first as anchored RegExps: a string `find` would
* also match paths below the key, so `"@acme/pkg": ["./src/index.ts"]` would
* rewrite `@acme/pkg/runtime` to `./src/index.ts/runtime`. TypeScript and
* Next.js match such keys only against the exact specifier and prefer them over
* `*` patterns.
*/
function buildResolveAliasEntries(aliasMap, tsconfigPathAliases, tsconfigExactPathAliases, explicitAliases) {
	return [...Object.entries(tsconfigExactPathAliases).filter(([find]) => !Object.hasOwn(explicitAliases, find)).map(([find, replacement]) => ({
		find: new RegExp(`^${escapeRegExp(find)}$`),
		replacement,
		customResolver: tsconfigAliasCustomResolver
	})), ...Object.entries(aliasMap).map(([find, replacement]) => Object.hasOwn(tsconfigPathAliases, find) && !Object.hasOwn(explicitAliases, find) ? {
		find,
		replacement,
		customResolver: tsconfigAliasCustomResolver
	} : {
		find,
		replacement
	})];
}
const ALIAS_CUSTOM_RESOLVER_DEPRECATION_RE = /`resolve\.alias` contains an alias with `customResolver` option/;
const VINEXT_FILTERED_ALIAS_DEPRECATION_WARN = Symbol.for("vinext.filteredAliasDeprecationWarn");
function suppressAliasCustomResolverDeprecationWarning(logger) {
	const marker = logger;
	if (marker[VINEXT_FILTERED_ALIAS_DEPRECATION_WARN]) return logger;
	const warn = logger.warn.bind(logger);
	logger.warn = (msg, warnOptions) => {
		if (ALIAS_CUSTOM_RESOLVER_DEPRECATION_RE.test(stripAnsi(msg))) return;
		warn(msg, warnOptions);
	};
	marker[VINEXT_FILTERED_ALIAS_DEPRECATION_WARN] = true;
	return logger;
}
const VIRTUAL_WORKER_ENTRY = "virtual:vinext-worker-entry";
const RESOLVED_WORKER_ENTRY = "\0" + VIRTUAL_WORKER_ENTRY;
const VIRTUAL_REQUEST_STAGE = "virtual:vinext-request-stage";
const RESOLVED_REQUEST_STAGE = "\0" + VIRTUAL_REQUEST_STAGE;
const VIRTUAL_RESPONSE_STAGE = "virtual:vinext-response-stage";
const RESOLVED_RESPONSE_STAGE = "\0" + VIRTUAL_RESPONSE_STAGE;
const VIRTUAL_SERVER_ENTRY = "virtual:vinext-server-entry";
const RESOLVED_SERVER_ENTRY = "\0" + VIRTUAL_SERVER_ENTRY;
const VIRTUAL_PAGES_REQUEST_ENTRY = "virtual:vinext-pages-request-entry";
const RESOLVED_PAGES_REQUEST_ENTRY = "\0" + VIRTUAL_PAGES_REQUEST_ENTRY;
const VIRTUAL_PAGES_RESPONSE_ENTRY = "virtual:vinext-pages-response-entry";
const RESOLVED_PAGES_RESPONSE_ENTRY = "\0" + VIRTUAL_PAGES_RESPONSE_ENTRY;
const VIRTUAL_CLIENT_ENTRY = "virtual:vinext-client-entry";
const RESOLVED_CLIENT_ENTRY = "\0" + VIRTUAL_CLIENT_ENTRY;
const VIRTUAL_PAGES_CLIENT_ASSETS = "virtual:vinext-pages-client-assets";
const RESOLVED_PAGES_CLIENT_ASSETS = "\0" + VIRTUAL_PAGES_CLIENT_ASSETS;
const VIRTUAL_RSC_ENTRY = "virtual:vinext-rsc-entry";
const RESOLVED_RSC_ENTRY = "\0" + VIRTUAL_RSC_ENTRY;
const VIRTUAL_CACHEABILITY_MANIFEST = "virtual:vinext-cacheability-manifest";
const RESOLVED_CACHEABILITY_MANIFEST = "\0" + VIRTUAL_CACHEABILITY_MANIFEST;
const VIRTUAL_CACHEABILITY_REQUEST_PROJECTION = "virtual:vinext-cacheability-request-projection";
const RESOLVED_CACHEABILITY_REQUEST_PROJECTION = "\0" + VIRTUAL_CACHEABILITY_REQUEST_PROJECTION;
const VIRTUAL_PREGENERATED_CONCRETE_PATHS = "virtual:vinext-pregenerated-concrete-paths";
const RESOLVED_PREGENERATED_CONCRETE_PATHS = "\0" + VIRTUAL_PREGENERATED_CONCRETE_PATHS;
const OUTPUT_ROOT_SERVER_EXTERNALS = /* @__PURE__ */ new Map([
	[VIRTUAL_CACHEABILITY_MANIFEST, CACHEABILITY_MANIFEST_MODULE],
	[VIRTUAL_CACHEABILITY_REQUEST_PROJECTION, CACHEABILITY_REQUEST_PROJECTION_MODULE],
	[VIRTUAL_PREGENERATED_CONCRETE_PATHS, PREGENERATED_CONCRETE_PATHS_MODULE]
]);
const VIRTUAL_APP_REQUEST_ENTRY = "virtual:vinext-app-request-entry";
const RESOLVED_APP_REQUEST_ENTRY = "\0" + VIRTUAL_APP_REQUEST_ENTRY;
const VIRTUAL_APP_RESPONSE_ENTRY = "virtual:vinext-app-response-entry";
const RESOLVED_APP_RESPONSE_ENTRY = "\0" + VIRTUAL_APP_RESPONSE_ENTRY;
const VIRTUAL_APP_SSR_ENTRY = "virtual:vinext-app-ssr-entry";
const RESOLVED_APP_SSR_ENTRY = "\0" + VIRTUAL_APP_SSR_ENTRY;
const VIRTUAL_APP_BROWSER_ENTRY = "virtual:vinext-app-browser-entry";
const RESOLVED_APP_BROWSER_ENTRY = "\0" + VIRTUAL_APP_BROWSER_ENTRY;
const VIRTUAL_APP_ROUTE_MANIFEST = "virtual:vinext-app-route-manifest";
const RESOLVED_APP_ROUTE_MANIFEST = "\0" + VIRTUAL_APP_ROUTE_MANIFEST;
const VIRTUAL_APP_CAPABILITIES = "virtual:vinext-app-capabilities";
const RESOLVED_APP_CAPABILITIES = "\0" + VIRTUAL_APP_CAPABILITIES;
const RESOLVED_ROOT_PARAMS = "\0virtual:vinext-root-params";
const RESOLVED_NEXT_IMAGE_RSC = "\0virtual:vinext-next-image-rsc";
const APP_REQUEST_STAGE_ENTRY = resolveRuntimeEntryModule("app-request-stage-independent-entry");
const APP_RESPONSE_STAGE_ENTRY = resolveRuntimeEntryModule("app-response-stage-entry");
const PAGES_REQUEST_STAGE_ENTRY = resolveRuntimeEntryModule("pages-request-stage-entry");
const PAGES_RESPONSE_STAGE_ENTRY = resolveRuntimeEntryModule("pages-response-stage-entry");
const NITRO_PUBLIC_FILES_ENTRY = resolveRuntimeEntryModule("nitro-public-files");
const NITRO_PUBLIC_FILES_PLUGIN = resolveRuntimeEntryModule("nitro-public-files-plugin");
const SRVX_MIDDLEWARE_ORIGIN_ENTRY = resolveRuntimeEntryModule("srvx-middleware-origin");
const WORKER_ROUTER_ENTRIES = /* @__PURE__ */ new Set([resolveRuntimeEntryModule("app-router-entry"), resolveRuntimeEntryModule("pages-router-entry")]);
/** Virtual module that registers config-driven cache adapters (see VinextOptions.cache). */
const RESOLVED_CACHE_ADAPTERS = "\0" + VIRTUAL_CACHE_ADAPTERS;
/** CDN-only registrar kept out of the data-cache response graph. */
const RESOLVED_CDN_CACHE_ADAPTER = "\0" + VIRTUAL_CDN_CACHE_ADAPTER;
/** Virtual module that registers the config-driven image optimizer (see VinextOptions.images). */
const RESOLVED_IMAGE_ADAPTERS = "\0" + VIRTUAL_IMAGE_ADAPTERS;
/** Virtual module for composed instrumentation-client bootstrap. */
const VIRTUAL_INSTRUMENTATION_CLIENT = "private-next-instrumentation-client";
const RESOLVED_INSTRUMENTATION_CLIENT = ` ${VIRTUAL_INSTRUMENTATION_CLIENT}.mjs`;
/** Image file extensions handled by the vinext:image-imports plugin.
*  Shared between the Rolldown hook filter and the transform handler regex. */
const IMAGE_EXTS = "png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?";
/** Matches a trailing image extension on an import path. Built once: `IMAGE_EXTS`
*  is constant, so there is no need to recompile this per transform invocation. */
const IMAGE_EXT_RE = new RegExp(`\\.(${IMAGE_EXTS})$`);
function createStaticImageAsset(imagePath) {
	const source = fs.readFileSync(imagePath);
	const extension = path.extname(imagePath);
	return {
		fileName: `media/${path.basename(imagePath, extension)}.${createHash("sha256").update(source).digest("hex").slice(0, 8)}${extension}`,
		source
	};
}
/**
* Absolute path to vinext's shims directory, with a trailing slash. Forward
* slashes are guaranteed by pathslash's `path.resolve`, matching the Vite
* module ids (always forward-slash) that the `id.startsWith(_shimsDir)`
* prefix checks in the font plugins and clientManualChunks compare against.
* The trailing "/" keeps those prefix checks directory-exact.
*/
const _shimsDir = path.resolve(__dirname, "shims") + "/";
const _serverDir = path.resolve(__dirname, "server");
const _fontGoogleShimPath = resolveShimModulePath(_shimsDir, "font-google");
const _appBrowserServerActionClientPath = resolveShimModulePath(_serverDir, "app-browser-server-action-client");
const _appRscCombinedHandlerPath = resolveShimModulePath(_serverDir, "app-rsc-combined-handler");
const _appRscHandlerPath = resolveShimModulePath(_serverDir, "app-rsc-handler");
const _pagesClientAssetsPath = resolveShimModulePath(_serverDir, "pages-client-assets");
const _canExternalizeAppRscHandler = _appRscHandlerPath.endsWith(".js") && _appRscCombinedHandlerPath.endsWith(".js");
function isValidExportIdentifier(name) {
	return /^[$A-Z_a-z][$\w]*$/.test(name);
}
function isVirtualEntryFacade(id, virtualId) {
	if (!id) return false;
	const cleanId = toSlash(id.startsWith("\0") ? id.slice(1) : id);
	return cleanId === virtualId || cleanId.endsWith("/" + virtualId);
}
/**
* Returns the leading React `"use client"` or `"use server"` directive after
* stripping leading comments, hashbang, and whitespace.
*
* Used by `vinext:jsx-in-js` to opt `.js` files inside `node_modules` into the
* JSX transform. We mirror `@vitejs/plugin-rsc`'s detection by looking at the
* directive prologue rather than scanning the whole file — `code.includes`
* alone would match incidental occurrences in template literals or comments.
*/
function getLeadingReactDirective(code) {
	let i = 0;
	const len = code.length;
	if (code.charCodeAt(0) === 65279) i = 1;
	if (code[i] === "#" && code[i + 1] === "!") {
		const nl = code.indexOf("\n", i);
		if (nl === -1) return null;
		i = nl + 1;
	}
	while (i < len) {
		while (i < len && /\s/.test(code[i] ?? "")) i++;
		if (i >= len) return null;
		if (code[i] === "/" && code[i + 1] === "/") {
			const nl = code.indexOf("\n", i + 2);
			if (nl === -1) return null;
			i = nl + 1;
			continue;
		}
		if (code[i] === "/" && code[i + 1] === "*") {
			const end = code.indexOf("*/", i + 2);
			if (end === -1) return null;
			i = end + 2;
			continue;
		}
		const quote = code[i];
		if (quote !== "\"" && quote !== "'") return null;
		const closing = code.indexOf(quote, i + 1);
		if (closing === -1) return null;
		const directive = code.slice(i + 1, closing);
		if (directive === "use client" || directive === "use server") return directive;
		i = closing + 1;
		while (i < len && (code[i] === ";" || code[i] === " " || code[i] === "	")) i++;
		if (code[i] === "\n") i++;
	}
	return null;
}
function hasReactDirective(code) {
	return getLeadingReactDirective(code) !== null;
}
/**
* Resolve a project directory through symlinks the way Vite resolves
* `config.root` (and Next.js its project dir), so route files, `server.config.root`
* and module ids all share one path. Windows uses the JS realpath, as Vite
* does, to keep mapped network drives.
*/
function resolveProjectDir(dir, preserveSymlinks) {
	if (preserveSymlinks) return toSlash(dir);
	try {
		return toSlash(process.platform === "win32" ? fs.realpathSync(dir) : fs.realpathSync.native(dir));
	} catch {
		return toSlash(dir);
	}
}
function generateRootParamsModule(rootParamNames) {
	const names = Array.from(new Set(rootParamNames)).filter(isValidExportIdentifier).sort();
	if (names.length === 0) return "export {};\n";
	const rootParamsShimPath = resolveShimModulePath(_shimsDir, "root-params");
	const exports = names.map((name) => `export function ${name}() { return getRootParam(${JSON.stringify(name)}); }`).join("\n");
	return `import { getRootParam } from ${JSON.stringify(rootParamsShimPath)};\n${exports}\n`;
}
const _publicNextShimMap = public_shim_map_default;
const _reactServerShims = /* @__PURE__ */ new Map();
for (const [specifier, definition] of Object.entries(_publicNextShimMap)) {
	if (!definition.reactServer) continue;
	_reactServerShims.set(specifier, definition.shim);
	_reactServerShims.set(`${specifier}.js`, definition.shim);
}
_reactServerShims.set("next/dist/client/components/navigation", "navigation");
const clientManualChunks = createClientManualChunks(_shimsDir);
const clientCodeSplittingConfig = createClientCodeSplittingConfig(clientManualChunks);
const appClientManualChunks = createClientManualChunks(_shimsDir, true);
const appClientCodeSplittingConfig = createClientCodeSplittingConfig(appClientManualChunks);
const appOnlyClientManualChunks = createClientManualChunks(_shimsDir, true, false);
const appOnlyClientCodeSplittingConfig = createClientCodeSplittingConfig(appOnlyClientManualChunks);
function getClientOutputConfig(preserveAppRouteBoundaries = false, hasPagesRouter = true) {
	return { codeSplitting: !preserveAppRouteBoundaries ? clientCodeSplittingConfig : hasPagesRouter ? appClientCodeSplittingConfig : appOnlyClientCodeSplittingConfig };
}
function createServerEnvironmentFileNameResolver(config, outputRoot) {
	const resolvedOutputRoot = path.resolve(config.root, outputRoot);
	const outputPrefixes = new Map(["rsc", "ssr"].map((name) => {
		const outDir = config.environments[name]?.build.outDir;
		if (!outDir) return [name, ""];
		const resolvedOutDir = path.resolve(config.root, outDir);
		if (!isPathInsideOrEqual(resolvedOutputRoot, resolvedOutDir)) return [name, ""];
		const relative = path.relative(resolvedOutputRoot, resolvedOutDir);
		return [name, relative === "." ? "" : relative];
	}));
	return (environmentName, fileName) => {
		const prefix = environmentName ? outputPrefixes.get(environmentName) : void 0;
		return prefix ? path.join(prefix, fileName) : fileName;
	};
}
function vinext(options = {}) {
	const internalOptions = options;
	const { supportsNativeTypeofWindowFolding: useNativeTypeofWindowFolding } = assertSupportedViteVersion();
	const reservedDevCliInvocation = reserveViteCliDevInvocation();
	const prerenderConfig = normalizeVinextPrerenderConfig(options.prerender);
	const cacheAdapterBuildOutputs = [options.cache?.data?.output, options.cache?.cdn?.output].filter((output) => output !== void 0);
	let root;
	let pagesDir;
	let canonicalPagesDir;
	let appDir;
	let hasAppDir = false;
	let hasPagesDir = false;
	let nextConfig;
	let nitroBuildDir;
	let fileMatcher;
	let middlewarePath = null;
	let canonicalMiddlewarePath = null;
	let instrumentationPath = null;
	let instrumentationClientPath = null;
	let clientInjectModule = null;
	let globalNotFoundCssIsolationPath = null;
	let clientAssetsInlineLimit = 0;
	let clientOutputFileNamesAssetsDir = null;
	let plainPagesSsrFileNamesAssetsDir = null;
	let topLevelFileNames = {};
	let environmentFileNames = {};
	let hasCloudflarePlugin = false;
	let matchedMultiStageOutput;
	let selectedMultiStageOutput;
	const isMultiStageServerEnvironment = (environment) => isServerEnvironment(environment) && (!hasAppDir || environment.name === "rsc");
	let warnedInlineNextConfigOverride = false;
	let hasNitroPlugin = false;
	let nitroHostRuntime = "node";
	let nitroPublicFiles = false;
	let nitroPublicDir = "public";
	let resolvedServerExternalPackages = [];
	let registerNodeOpenTelemetryLoader = false;
	let pagesTsconfigAliases = {};
	let pagesTsconfigExactAliases = {};
	let pagesBundledPackages = /* @__PURE__ */ new Set();
	let isServeCommand = false;
	let buildEmptyOutDir;
	let buildLifecycleEnabled = false;
	let hasPlainPagesBuildEnvironments = false;
	let originalPlainPagesEnvironments;
	let buildLifecycleInvocation;
	let reactVersionChecked = false;
	let pagesOptimizeEntries = [];
	const importMetaUrlCapability = createImportMetaUrlPlugin({
		getRoot: () => root,
		createEmittedModuleFileNameResolver(config) {
			if (!hasCloudflarePlugin || !hasAppDir) return void 0;
			return createServerEnvironmentFileNameResolver(config, config.environments.rsc?.build.outDir ?? options.rscOutDir ?? "dist/server");
		}
	});
	const pagesClientAssetsOutputDirs = /* @__PURE__ */ new Set();
	const pagesClientAssetsExternalTargets = /* @__PURE__ */ new Map();
	const devPagesModuleDependencyStores = /* @__PURE__ */ new Map();
	const resolvePagesClientAssetsOutputDir = (environmentName, outputDir) => !selectedMultiStageOutput && !hasAppDir && !hasCloudflarePlugin && environmentName === "ssr" ? path.dirname(outputDir) : outputDir;
	let pagesClientAssetsModule = internalOptions.__pagesClientAssetsModule ?? null;
	let clientBuildFiles = [];
	let devPublicFileRoutes = null;
	let publicDirConflictOptions = null;
	let copyPublicDirIntoStaticExportBasePath = false;
	let rscBuildIdentity;
	let rscCompatibilityId;
	let draftModeSecret = getPagesPreviewModeId();
	const prerenderSecret = process.env.__VINEXT_SHARED_PRERENDER_SECRET ?? randomBytes(32).toString("hex");
	let revalidateSecret = process.env.__VINEXT_SHARED_REVALIDATE_SECRET;
	const devForwardedMiddlewareContextKey = randomBytes(32).toString("hex");
	let previewBuildCredentials;
	const sassComposesLoader = createSassAwareFileSystemLoader();
	let rscActionOwnerRoutes = null;
	let rscActionOwnerSharedRoots = [];
	let clientReferenceRoutes = null;
	let clientReferenceModules = null;
	let clientReferenceAlwaysRenderedFiles = [];
	let clientReferenceRoutelessFiles = [];
	const serverEntryKindsByEnvironment = /* @__PURE__ */ new Map();
	const serverRuntimeOutputDirs = /* @__PURE__ */ new Set();
	function recordServerEntryLoad(environmentName, id) {
		if (!environmentName) return;
		let entries = serverEntryKindsByEnvironment.get(environmentName);
		if (!entries) {
			entries = /* @__PURE__ */ new Set();
			serverEntryKindsByEnvironment.set(environmentName, entries);
		}
		entries.add(id);
	}
	const shimsDir = path.resolve(__dirname, "shims");
	const nextImageAliasTarget = toSlash(path.join(shimsDir, "image"));
	const nextImageAliasTargetRE = new RegExp(`^${nextImageAliasTarget.split("/").map(escapeRegExp).join("[\\\\/]")}$`);
	let nextImageAliasedByUser = false;
	const canonicalize = (p) => toSlash(tryRealpathSync(p) ?? p);
	const pageTransformCanonicalPaths = /* @__PURE__ */ new Map();
	const canonicalizePageTransformPath = (modulePath) => {
		const cached = pageTransformCanonicalPaths.get(modulePath);
		if (cached) return cached;
		const canonicalPath = canonicalize(modulePath);
		pageTransformCanonicalPaths.set(modulePath, canonicalPath);
		return canonicalPath;
	};
	const isWithinPagesDirectory = (modulePath) => modulePath === pagesDir || modulePath.startsWith(`${pagesDir}/`) || modulePath === canonicalPagesDir || modulePath.startsWith(`${canonicalPagesDir}/`);
	const isApiPage = (canonicalId) => {
		const relativePath = fileMatcher.stripExtension(canonicalId.slice(canonicalPagesDir.length));
		return relativePath === "/api" || relativePath.startsWith("/api/");
	};
	let nextShimMap = {};
	let shimOptimizeDepsExclude = VINEXT_OPTIMIZE_DEPS_EXCLUDE;
	const createShimRequirePlugin = () => esmExternalRequirePlugin({ external: [...shimOptimizeDepsExclude] });
	/**
	* Generate the virtual SSR server entry module.
	* This is the entry point for `vite build --ssr`.
	*/
	async function generateServerEntry$1(configuredPublicDir) {
		const publicFiles = isServeCommand && devPublicFileRoutes ? [...devPublicFileRoutes].sort() : scanPublicFileRoutes(root, configuredPublicDir === "" ? false : configuredPublicDir);
		return generateServerEntry(pagesDir, nextConfig, fileMatcher, middlewarePath, instrumentationPath, publicFiles, {
			nodeOpenTelemetryLoader: registerNodeOpenTelemetryLoader,
			prerenderSecret
		});
	}
	async function generatePagesRequestEntry$1(configuredPublicDir) {
		const publicFiles = isServeCommand && devPublicFileRoutes ? [...devPublicFileRoutes].sort() : scanPublicFileRoutes(root, configuredPublicDir === "" ? false : configuredPublicDir);
		return generatePagesRequestEntry(pagesDir, nextConfig, fileMatcher, middlewarePath, instrumentationPath, publicFiles, prerenderSecret);
	}
	function generatePagesResponseEntry$1() {
		return generatePagesResponseEntry(pagesDir, nextConfig, fileMatcher, middlewarePath, instrumentationPath, prerenderSecret);
	}
	/**
	* Generate the virtual client hydration entry module.
	* This is the entry point for `vite build` (client bundle).
	*
	* It maps route patterns to dynamic imports of page modules so Vite
	* code-splits each page into its own chunk. At runtime it reads
	* __NEXT_DATA__ to determine which page to hydrate.
	*/
	async function generateClientEntry$1() {
		const appRoutes = hasAppDir ? await appRouter(appDir, nextConfig?.pageExtensions, fileMatcher) : [];
		return generateClientEntry(pagesDir, nextConfig, fileMatcher, {
			appPrefetchRoutes: toLinkPrefetchRoutes(appRoutes),
			appRouteHandlers: toHashedRouteHandlerRoutes(appRoutes),
			instrumentationClientPath,
			middlewareMatcher: middlewarePath ? extractMiddlewareMatcherConfig(middlewarePath) : void 0,
			reactPreamble: options.react !== false
		});
	}
	async function writeRouteTypes() {
		await generateRouteTypes({
			root,
			appDir: hasAppDir ? appDir : null,
			pageExtensions: nextConfig.pageExtensions
		});
	}
	const autoRsc = options.rsc !== false;
	const earlyRoot = earlyViteCliInvocation?.root ?? process.cwd();
	const earlyBaseDir = path.resolve(earlyRoot, options.appDir ?? ".");
	const earlyAppDirExists = !options.disableAppRouter && (fs.existsSync(path.join(earlyBaseDir, "app")) || fs.existsSync(path.join(earlyBaseDir, "src", "app")));
	let resolvedRscPath = null;
	let rscPluginModulePromise = null;
	resolvedRscPath = resolveOptionalDependency(earlyBaseDir, "@vitejs/plugin-rsc");
	const rscVersion = earlyAppDirExists && resolvedRscPath ? assertPluginRscVersion(resolvedRscPath) : null;
	let rscPluginPromise = null;
	let manualUseCachePluginPromise = null;
	const rscPluginOptions = { entries: {
		rsc: VIRTUAL_RSC_ENTRY,
		ssr: VIRTUAL_APP_SSR_ENTRY,
		client: VIRTUAL_APP_BROWSER_ENTRY
	} };
	let serverActionsEncryptionKey;
	if (earlyAppDirExists && autoRsc) {
		if (!resolvedRscPath) throw new Error("vinext: App Router detected but @vitejs/plugin-rsc is not installed.\nRun: " + detectPackageManager(process.cwd()) + " @vitejs/plugin-rsc");
		const rscImport = import(pathToFileURL(resolvedRscPath).href);
		rscPluginModulePromise = rscImport;
		rscPluginPromise = rscImport.then(async (mod) => {
			const rsc = mod.default;
			const plugins = rsc(rscPluginOptions);
			const useCachePlugins = await createUseCacheCallablePlugin({
				projectRoot: earlyBaseDir,
				cacheRuntime: pathToFileURL(resolveShimModulePath(shimsDir, "cache-callable-runtime")).href,
				getEncryptionKey: () => serverActionsEncryptionKey
			});
			const useServerIndex = plugins.findIndex((plugin) => plugin.name === "rsc:use-server");
			if (useServerIndex === -1) throw new Error("vinext: Failed to locate @vitejs/plugin-rsc use-server plugin.");
			plugins.splice(useServerIndex, 0, ...useCachePlugins);
			return plugins.map(scopeRscPlugin);
		}).catch((cause) => {
			throw new Error("vinext: Failed to load @vitejs/plugin-rsc.", { cause });
		});
	} else if (earlyAppDirExists && resolvedRscPath) {
		rscPluginModulePromise = import(pathToFileURL(resolvedRscPath).href);
		manualUseCachePluginPromise = createUseCacheCallablePlugin({
			projectRoot: earlyBaseDir,
			cacheRuntime: pathToFileURL(resolveShimModulePath(shimsDir, "cache-callable-runtime")).href,
			allowMissingRsc: true
		});
	}
	async function resolveHasServerActions(config) {
		if (config.command !== "build" || !rscPluginModulePromise) return true;
		const { getPluginApi } = await rscPluginModulePromise;
		const pluginApi = getPluginApi(config);
		if (!pluginApi || pluginApi.manager.isScanBuild) return true;
		return pluginApi.manager.serverReferences.metaMap.size > 0;
	}
	const configuredReactOptions = options.react && options.react !== true ? options.react : void 0;
	const reactOptions = configuredReactOptions;
	let reactPluginPromise = null;
	let reactCompilerPluginPromise = null;
	if (options.react !== false) {
		const resolvedReactPath = resolvePluginReactPath(earlyBaseDir);
		if (!resolvedReactPath) throw new Error("vinext: @vitejs/plugin-react is not installed.\nRun: " + detectPackageManager(process.cwd()) + " @vitejs/plugin-react");
		const allReactPlugins = import(pathToFileURL(resolvedReactPath).href).catch((cause) => {
			throw new Error("vinext: Failed to load @vitejs/plugin-react.", { cause });
		}).then((mod) => {
			const react = mod.default;
			const limitToCommand = (plugin, command) => {
				const originalApply = plugin.apply;
				return {
					...plugin,
					apply(config, env) {
						if (env.command !== command) return false;
						if (!originalApply) return true;
						if (typeof originalApply === "function") return originalApply(config, env);
						return originalApply === env.command;
					}
				};
			};
			const resolvedBuildPlugins = react(reactOptions);
			if (isReactCompilerRequested(configuredReactOptions) && !hasReactCompilerPlugin(resolvedBuildPlugins)) throw new Error(reactCompilerUnsupportedMessage(detectPackageManager(process.cwd())));
			const buildPlugins = resolvedBuildPlugins.map((plugin) => limitToCommand(plugin, "build"));
			const servePlugins = react(configuredReactOptions !== void 0 && Object.prototype.hasOwnProperty.call(configuredReactOptions, "include") ? reactOptions : {
				...reactOptions,
				include: /\.(?:[tj]sx?|mdx)$/i
			}).map((plugin) => limitToCommand(plugin, "serve"));
			return [...buildPlugins, ...servePlugins];
		});
		reactPluginPromise = allReactPlugins.then((plugins) => plugins.filter((plugin) => !isReactCompilerPlugin(plugin)));
		reactCompilerPluginPromise = allReactPlugins.then((plugins) => plugins.filter(isReactCompilerPlugin));
	}
	const imageImportDimCache = /* @__PURE__ */ new Map();
	const staticImageAssets = /* @__PURE__ */ new Map();
	const staticImageImportsByModule = /* @__PURE__ */ new Map();
	const writtenStaticImageFiles = /* @__PURE__ */ new Set();
	let mdxDelegate = null;
	let mdxDelegatePromise = null;
	let hasUserMdxPlugin = false;
	let warnedMissingMdxPlugin = false;
	async function ensureMdxDelegate(reason) {
		if (mdxDelegate || hasUserMdxPlugin) return mdxDelegate;
		if (!mdxDelegatePromise) mdxDelegatePromise = (async () => {
			try {
				const mdxRollup = await import("@mdx-js/rollup");
				const mdxFactory = mdxRollup.default ?? mdxRollup;
				const mdxOpts = {};
				if (nextConfig.mdx) {
					if (nextConfig.mdx.remarkPlugins) mdxOpts.remarkPlugins = nextConfig.mdx.remarkPlugins;
					if (nextConfig.mdx.rehypePlugins) mdxOpts.rehypePlugins = nextConfig.mdx.rehypePlugins;
					if (nextConfig.mdx.recmaPlugins) mdxOpts.recmaPlugins = nextConfig.mdx.recmaPlugins;
				}
				const delegate = mdxFactory(mdxOpts);
				mdxDelegate = delegate;
				if (reason === "detected") {
					if (nextConfig.mdx) console.log("[vinext] Auto-injected @mdx-js/rollup with remark/rehype plugins from next.config");
					else console.log("[vinext] Auto-injected @mdx-js/rollup for MDX support");
				} else console.log("[vinext] Auto-injected @mdx-js/rollup for on-demand MDX support");
				return delegate;
			} catch {
				if (reason === "detected" && !warnedMissingMdxPlugin) {
					warnedMissingMdxPlugin = true;
					console.warn("[vinext] MDX files detected but @mdx-js/rollup is not installed. Install it with: " + detectPackageManager(process.cwd()) + " @mdx-js/rollup");
				}
				return null;
			}
		})();
		return mdxDelegatePromise;
	}
	const mdxProxyPlugin = {
		name: "vinext:mdx",
		enforce: "pre",
		transform: {
			filter: { id: {
				include: /\.mdx$/i,
				exclude: /\?/
			} },
			async handler(code, id, options) {
				const delegate = mdxDelegate ?? await ensureMdxDelegate("on-demand");
				if (delegate?.transform) {
					const hook = delegate.transform;
					return (typeof hook === "function" ? hook : hook.handler).call(this, code, id, options);
				}
				if (!hasUserMdxPlugin) throw new Error(`[vinext] Encountered MDX module ${id} but no MDX plugin is configured. Install @mdx-js/rollup or register an MDX plugin manually.`);
			}
		}
	};
	const mdxConfigProxyPlugin = {
		name: "vinext:mdx-config",
		enforce: "pre",
		config(config, env) {
			if (!mdxDelegate?.config) return;
			const hook = mdxDelegate.config;
			return (typeof hook === "function" ? hook : hook.handler).call(this, config, env);
		}
	};
	const cachedConsumerConditionTransform = createTransformCache();
	const cachedJsxInJsTransform = createTransformCache();
	let transformProjectLocalCommonJs = false;
	let transformBundledCommonJsDependencies = false;
	const commonJsPlugin = commonjs({ filter(id) {
		if (isPathInside(__dirname, toSlash(stripViteModuleQuery(id)))) return false;
		return commonjsTransformFilter(id, transformProjectLocalCommonJs, transformBundledCommonJsDependencies, importMetaUrlCapability.isBundledCommonJsDependencyId);
	} });
	const commonJsTransform = commonJsPlugin.transform;
	if (typeof commonJsTransform === "function") {
		const environmentAwareCommonJsTransform = function(code, id, ...args) {
			const normalizedId = toSlash(stripViteModuleQuery(id));
			const nitroServicePath = this.environment.name === "nitro" && nitroBuildDir && normalizedId.endsWith("/entry.js") ? path.relative(path.join(canonicalize(nitroBuildDir), "vite/services"), normalizedId) : "";
			if (/^[^/]+\/entry\.js$/.test(nitroServicePath)) return null;
			if (isPathInside(__dirname, toSlash(stripViteModuleQuery(id)))) return null;
			if (this.environment.mode === "dev" && this.environment.depsOptimizer?.isOptimizedDepFile(id)) return null;
			const isDev = this.environment.mode === "dev";
			const isServer = this.environment.config.consumer === "server";
			const bundledDependency = isDev && isServer && (code.includes("__filename") || code.includes("__dirname")) && importMetaUrlCapability.isBundledCommonJsDependencyId(id);
			const projectLocal = !bundledDependency && !id.includes("/node_modules/") && !id.includes("\\node_modules\\");
			const userCondition = commonjsTransformFilter(id, projectLocal && isDev, bundledDependency, importMetaUrlCapability.isBundledCommonJsDependencyId);
			if (userCondition === false) return null;
			if (userCondition !== true && id.includes("node_modules")) return null;
			const previousProjectLocal = transformProjectLocalCommonJs;
			const previous = transformBundledCommonJsDependencies;
			transformProjectLocalCommonJs = projectLocal && isDev;
			transformBundledCommonJsDependencies = bundledDependency;
			let result;
			try {
				result = commonJsTransform.call(this, code, id, ...args);
			} finally {
				transformProjectLocalCommonJs = previousProjectLocal;
				transformBundledCommonJsDependencies = previous;
			}
			return Promise.resolve(result).then((transformed) => {
				if (typeof transformed !== "object" || typeof transformed?.code !== "string") return transformed;
				const stripped = stripEsmCommonJsExportFacade(transformed.code);
				return stripped === void 0 ? transformed : {
					...transformed,
					code: stripped
				};
			});
		};
		commonJsPlugin.transform = {
			filter: { code: { include: COMMONJS_SYNTAX_CODE_FILTER } },
			handler: environmentAwareCommonJsTransform
		};
	}
	const buildLifecyclePlugins = createBuildLifecyclePlugins({
		isEnabled: (builder) => buildLifecycleEnabled && builder.config.build.write !== false && !builder.config.build.lib && (buildLifecycleInvocation !== void 0 || !builder.config.build.watch && !builder.config.build.ssr && getBuildBundlerOptions(builder.config.build)?.input === void 0),
		onComplete: () => buildLifecycleInvocation?.onComplete?.(),
		shouldDeferPostBuild: () => buildLifecycleInvocation !== void 0,
		shouldPrepare: (config) => buildLifecycleEnabled && config.build?.write !== false && !config.build?.lib && (buildLifecycleInvocation !== void 0 || !config.build?.watch && !config.build?.ssr && getBuildBundlerOptions(config.build)?.input === void 0),
		onPrepare: () => {
			if (!hasAppDir || reactVersionChecked) return;
			reactVersionChecked = true;
			const reactUpgrade = getReactUpgradeDeps(root);
			const needsAppRsdw = rscVersion !== null && needsAppReactServerDom(process.cwd(), rscVersion);
			if (needsAppRsdw && !reactUpgrade.includes("react-server-dom-webpack@latest")) reactUpgrade.push("react-server-dom-webpack@latest");
			if (reactUpgrade.length === 0) return;
			throw new Error(reactUpgradeRequiredMessage(detectPackageManager(root).replace(/ -D$/, ""), reactUpgrade, needsAppRsdw ? rscVersion : void 0));
		},
		shouldBuildPlainPages: () => !hasAppDir && !hasCloudflarePlugin && !hasNitroPlugin,
		createContext: () => ({
			cacheConfig: options.cache ?? null,
			configNodeEnv: viteCliBuildConfigNodeEnv,
			createPagesOnlyPlugins: (pagesClientAssetsModule) => vinext({
				...options,
				disableAppRouter: true,
				precompress: false,
				prerender: void 0,
				__skipBuildLifecycle: true,
				__pagesClientAssetsModule: pagesClientAssetsModule
			}),
			emptyOutDir: buildEmptyOutDir,
			hasAppDir,
			hasPagesDir,
			nextConfig,
			prerenderConfig,
			prerenderConcurrency: prerenderConfig?.concurrency,
			prerenderSecret,
			previewBuildCredentials,
			revalidateSecret,
			root,
			routeRootConfig: {
				appDir: options.appDir,
				disableAppRouter: options.disableAppRouter,
				rscOutDir: options.rscOutDir,
				ssrOutDir: options.ssrOutDir
			},
			rscBuildIdentity,
			rscCompatibilityId,
			skipHybridPagesBundle: hasCloudflarePlugin
		})
	});
	const plugins = [
		buildLifecyclePlugins[0],
		{
			name: "vinext:dev-origin-check",
			apply: "serve",
			enforce: "pre",
			configureServer(server) {
				server.middlewares.use((req, res, next) => {
					const blockReason = validateDevRequest({
						origin: req.headers.origin,
						host: req.headers.host,
						"x-forwarded-host": req.headers["x-forwarded-host"],
						"sec-fetch-site": req.headers["sec-fetch-site"],
						"sec-fetch-mode": req.headers["sec-fetch-mode"]
					}, nextConfig?.allowedDevOrigins);
					if (blockReason) {
						console.warn(`[vinext] Blocked dev request: ${blockReason} (${req.url})`);
						res.writeHead(403, { "Content-Type": "text/plain" });
						res.end("Forbidden");
						return;
					}
					next();
				});
			}
		},
		createNitroDevDepsOptimizerGatePlugin(() => hasNitroPlugin),
		createStyledJsxPlugin(earlyBaseDir),
		mdxProxyPlugin,
		reactPluginPromise,
		createIgnoreDynamicRequestsPlugin(() => nextConfig?.turbopackTranspilePackages ?? []),
		createRequireConditionResolutionPlugin(createIdResolver, commonjsTransformFilter),
		commonJsPlugin,
		{
			name: "vinext:global-not-found-css-isolation",
			apply: "build",
			enforce: "pre",
			transform: {
				filter: {
					id: /(?:^|[/\\])global-not-found(?:\.[^./?\\]+)+(?:\?.*)?$/,
					code: /\.(?:css|scss|sass)['"]/
				},
				handler(code, id) {
					const cleanId = toSlash(stripViteModuleQuery(id));
					if (!globalNotFoundCssIsolationPath || canonicalize(cleanId) !== canonicalize(globalNotFoundCssIsolationPath)) return null;
					return isolateGlobalNotFoundStylesheetImports(code, cleanId);
				}
			}
		},
		{
			name: "vinext:jsx-in-js",
			enforce: "pre",
			transform: {
				filter: { id: /\.m?js(?:\?.*)?$/ },
				async handler(code, id) {
					const cleanId = toSlash(stripViteModuleQuery(id));
					if (isPathInside(__dirname, cleanId)) return;
					if (cleanId.includes("/node_modules/")) {
						if (!code.includes("use client") && !code.includes("use server")) return;
						if (!hasReactDirective(code)) return;
					}
					return cachedJsxInJsTransform(id, code, void 0, async () => {
						const result = await transformWithOxc(code, id, {
							lang: "jsx",
							jsx: { runtime: "automatic" },
							sourcemap: true
						});
						return {
							code: result.code,
							map: result.map
						};
					});
				}
			}
		},
		reactCompilerPluginPromise,
		createMiddlewareServerOnlyPlugin({
			getMiddlewarePath: () => middlewarePath,
			getCanonicalMiddlewarePath: () => middlewarePath ? tryRealpathSync(middlewarePath) ?? middlewarePath : null,
			isNeutralServerModule: (id) => {
				const canonicalId = canonicalizePageTransformPath(id);
				return isWithinPagesDirectory(canonicalId) && isApiPage(canonicalId);
			},
			serverOnlyShimPath: resolveShimModulePath(shimsDir, "server-only")
		}),
		createPagesNodeExternalsPlugin({
			getRoot: () => root,
			getPagesDir: () => hasPagesDir ? pagesDir : null,
			getAliases: () => nextConfig?.aliases ?? {},
			getTsconfigAliases: () => pagesTsconfigAliases,
			getTsconfigExactAliases: () => pagesTsconfigExactAliases,
			getBundledPackages: () => pagesBundledPackages,
			isEnabled: () => !hasCloudflarePlugin && !hasNitroPlugin
		}),
		dataUrlCssPlugin(),
		createCssModuleImportCompatibilityPlugin(),
		createCssTargetPlugin(),
		createDevServerLifecyclePlugin({}, (config) => config[VINEXT_DEV_CLI_LIFECYCLE] === true),
		{
			name: "vinext:config",
			enforce: "pre",
			[VINEXT_PRERENDER_CONFIG_PLUGIN_PROPERTY]: prerenderConfig,
			[VINEXT_NEXT_CONFIG_PLUGIN_PROPERTY]: options.nextConfig ?? null,
			[VINEXT_ROUTE_ROOT_CONFIG_PLUGIN_PROPERTY]: {
				appDir: options.appDir,
				clientOutDir: options.clientOutDir,
				disableAppRouter: options.disableAppRouter,
				rscOutDir: options.rscOutDir,
				ssrOutDir: options.ssrOutDir
			},
			[VINEXT_CACHE_CONFIG_PLUGIN_PROPERTY]: options.cache ?? null,
			async config(config, env) {
				hasPlainPagesBuildEnvironments = false;
				originalPlainPagesEnvironments = void 0;
				buildEmptyOutDir = typeof config.build?.emptyOutDir === "boolean" ? config.build.emptyOutDir : void 0;
				isServeCommand = env.command === "serve";
				const ipaddrSsrExternal = env.command === "serve" ? ["ipaddr.js"] : [];
				root = resolveProjectDir(path.resolve(toSlash(process.cwd()), config.root ?? "."), config.resolve?.preserveSymlinks);
				if (env.command === "build") assertClientOutDirIsSeparate(root, options);
				const devCliLifecycleEnabled = env.command === "serve" && env.isPreview !== true && claimViteCliDevInvocation(root, config["__vinextDevRestart"] === true, reservedDevCliInvocation && config.configFile === false);
				buildLifecycleInvocation = config[VINEXT_BUILD_LIFECYCLE_CONFIG];
				buildLifecycleEnabled = env.command === "build" && !internalOptions.__skipBuildLifecycle && (buildLifecycleInvocation !== void 0 || claimViteCliBuildInvocation());
				const userResolve = config.resolve;
				let tsconfigPathAliases = {};
				let tsconfigExactPathAliases = {};
				let sassTsconfigPathAliases = [];
				const swcHelpersAlias = resolveSwcHelpersAlias(root);
				const mode = env?.mode ?? "development";
				const envDir = config.envDir === false ? void 0 : config.envDir ? path.resolve(root, config.envDir) : root;
				if (earlyDotenv && (envDir === void 0 || resolveProjectDir(envDir, config.resolve?.preserveSymlinks) !== resolveProjectDir(earlyDotenv.dir, config.resolve?.preserveSymlinks))) {
					for (const [key, value] of Object.entries(earlyDotenv.env)) if (process.env[key] === value) Reflect.deleteProperty(process.env, key);
					earlyDotenv = void 0;
				}
				if (envDir) loadDotenv({
					root: envDir,
					mode
				});
				let resolvedNodeEnv;
				if (env?.command === "build" || env?.isPreview === true) resolvedNodeEnv = "production";
				else if (mode === "test") resolvedNodeEnv = "test";
				else resolvedNodeEnv = "development";
				if (!(process.env.NODE_ENV === "test" && viteCliBuildConfigNodeEnv === "test") && process.env.NODE_ENV !== resolvedNodeEnv) Reflect.set(process.env, "NODE_ENV", resolvedNodeEnv);
				if (env?.command === "build") {
					previewBuildCredentials = getPreviewBuildCredentials() ?? createPreviewBuildCredentials();
					if (buildLifecycleEnabled) revalidateSecret ??= randomBytes(32).toString("hex");
				}
				draftModeSecret = previewBuildCredentials?.id ?? getPagesPreviewModeId();
				let baseDir;
				if (options.appDir) baseDir = resolveProjectDir(path.isAbsolute(options.appDir) ? options.appDir : path.resolve(root, options.appDir), config.resolve?.preserveSymlinks);
				else {
					const hasRootApp = fs.existsSync(path.join(root, "app"));
					const hasRootPages = fs.existsSync(path.join(root, "pages"));
					const hasSrcApp = fs.existsSync(path.join(root, "src", "app"));
					const hasSrcPages = fs.existsSync(path.join(root, "src", "pages"));
					if (hasRootApp || hasRootPages) baseDir = root;
					else if (hasSrcApp || hasSrcPages) baseDir = path.join(root, "src");
					else baseDir = root;
				}
				pagesDir = path.join(baseDir, "pages");
				canonicalPagesDir = canonicalize(pagesDir);
				appDir = path.join(baseDir, "app");
				hasPagesDir = fs.existsSync(pagesDir);
				hasAppDir = !options.disableAppRouter && fs.existsSync(appDir);
				invalidateRouteCache(pagesDir);
				invalidateAppRouteCache();
				if (!nextConfig) {
					const phase = env?.command === "build" ? PHASE_PRODUCTION_BUILD : PHASE_DEVELOPMENT_SERVER;
					let rawConfig;
					if (options.nextConfig) {
						const diskConfigPath = findNextConfigPath(root);
						if (diskConfigPath && !warnedInlineNextConfigOverride) {
							warnedInlineNextConfigOverride = true;
							console.warn(`[vinext] vinext({ nextConfig }) overrides ${path.basename(diskConfigPath)}. Remove one of the config sources to avoid drift.`);
						}
						rawConfig = await resolveNextConfigInput(options.nextConfig, phase);
					} else rawConfig = await loadNextConfig(root, phase);
					nextConfig = await resolveNextConfig(rawConfig, root, { dev: env?.command === "serve" && env?.isPreview !== true });
					const sharedBuildId = process.env.__VINEXT_SHARED_BUILD_ID;
					if (sharedBuildId && sharedBuildId.length > 0) nextConfig = {
						...nextConfig,
						buildId: sharedBuildId
					};
				}
				if (rscPluginPromise) {
					serverActionsEncryptionKey = loadOrGenerateServerActionsEncryptionKey({
						root,
						isBuild: env.command === "build"
					});
					rscPluginOptions.defineEncryptionKey = `process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY || ${JSON.stringify(serverActionsEncryptionKey)}`;
				}
				if (env?.command === "build" && earlyViteCliInvocation?.command === "build") Reflect.set(process.env, "NODE_ENV", "production");
				const configuredTsconfigPath = isUnknownRecord(nextConfig.typescript) ? typeof nextConfig.typescript.tsconfigPath === "string" ? nextConfig.typescript.tsconfigPath : void 0 : void 0;
				const resolvedTsconfigAliases = resolveTsconfigAliases(root, configuredTsconfigPath);
				tsconfigPathAliases = resolvedTsconfigAliases.vite;
				tsconfigExactPathAliases = resolvedTsconfigAliases.viteExact;
				pagesTsconfigAliases = tsconfigPathAliases;
				pagesTsconfigExactAliases = tsconfigExactPathAliases;
				sassTsconfigPathAliases = resolvedTsconfigAliases.sass;
				const shouldAutoEnableNativeTsconfigPaths = userResolve?.tsconfigPaths === void 0 && configuredTsconfigPath === void 0;
				if (Object.keys(tsconfigPathAliases).length > 0 || Object.keys(tsconfigExactPathAliases).length > 0) config.customLogger = suppressAliasCustomResolverDeprecationWarning(config.customLogger ?? createLogger(config.logLevel, { allowClearScreen: config.clearScreen }));
				if (rscCompatibilityId === void 0) {
					const sharedRscCompatibilityId = process.env.__VINEXT_SHARED_RSC_COMPATIBILITY_ID;
					rscCompatibilityId = sharedRscCompatibilityId && sharedRscCompatibilityId.length > 0 ? sharedRscCompatibilityId : createRscCompatibilityId(nextConfig);
				}
				if (env?.command === "build" && rscBuildIdentity === void 0) {
					const sharedRscBuildIdentity = process.env.__VINEXT_SHARED_RSC_BUILD_IDENTITY;
					rscBuildIdentity = sharedRscBuildIdentity && sharedRscBuildIdentity.length > 0 ? sharedRscBuildIdentity : randomBytes(16).toString("hex");
				}
				fileMatcher = createValidFileMatcher(nextConfig.pageExtensions);
				globalNotFoundCssIsolationPath = env?.command === "build" && nextConfig.globalNotFound ? findFileWithExts(appDir, "global-not-found", fileMatcher) : null;
				instrumentationPath = findInstrumentationFile(root, fileMatcher);
				instrumentationClientPath = findInstrumentationClientFile(root, fileMatcher);
				const middlewareConventionDir = canonicalize(baseDir) === canonicalize(path.join(root, "src")) ? path.join(root, "src") : root;
				middlewarePath = findMiddlewareFile(root, fileMatcher, middlewareConventionDir);
				pageTransformCanonicalPaths.clear();
				canonicalMiddlewarePath = middlewarePath ? canonicalize(middlewarePath) : null;
				if (middlewarePath) {
					const staticMatcher = extractMiddlewareMatcherConfigValue(middlewarePath);
					if (staticMatcher !== void 0) validateMiddlewareMatcherPatterns(staticMatcher);
				}
				const instrumentationClientInjects = nextConfig.instrumentationClientInject.map((spec) => spec.startsWith("./") || spec.startsWith("../") ? path.resolve(root, spec) : spec);
				clientInjectModule = instrumentationClientInjects.length ? generateInstrumentationClientInjectModule(instrumentationClientInjects, instrumentationClientPath, INSTRUMENTATION_CLIENT_EMPTY_MODULE) : null;
				if (env?.command === "build") await writeRouteTypes();
				const defines = getNextPublicEnvDefines();
				const userNodeEnvDefine = config.define?.["process.env.NODE_ENV"];
				const hasUserNodeEnvDefine = Object.hasOwn(config.define ?? {}, "process.env.NODE_ENV");
				const nodeEnvDefine = hasUserNodeEnvDefine ? serializeViteDefine(userNodeEnvDefine) : JSON.stringify(resolvedNodeEnv);
				if (!hasUserNodeEnvDefine) defines["process.env.NODE_ENV"] = nodeEnvDefine;
				for (const [key, value] of Object.entries(nextConfig.env)) {
					if (key === "NODE_ENV") continue;
					defines[`process.env.${key}`] = JSON.stringify(value);
				}
				defines["process.env.__NEXT_ROUTER_BASEPATH"] = JSON.stringify(nextConfig.basePath);
				defines["process.env.__VINEXT_HAS_PAGES_ROUTER"] = JSON.stringify(String(hasPagesDir));
				defines["process.env.__VINEXT_HAS_CLIENT_REWRITES"] = JSON.stringify(String(nextConfig.rewrites.beforeFiles.length > 0 || nextConfig.rewrites.afterFiles.length > 0 || nextConfig.rewrites.fallback.length > 0));
				defines["process.env.__VINEXT_HAS_CONFIG_HEADERS"] = JSON.stringify(String(nextConfig.headers.length > 0));
				defines["process.env.__VINEXT_HAS_CONFIG_REDIRECTS"] = JSON.stringify(String(nextConfig.redirects.length > 0));
				defines["process.env.__VINEXT_HAS_CONFIG_REWRITES"] = JSON.stringify(String(nextConfig.rewrites.beforeFiles.length > 0 || nextConfig.rewrites.afterFiles.length > 0 || nextConfig.rewrites.fallback.length > 0));
				defines["process.env.__NEXT_CLIENT_ROUTER_DYNAMIC_STALETIME"] = JSON.stringify(String(nextConfig.staleTimes.dynamic));
				defines["process.env.__NEXT_CLIENT_ROUTER_STATIC_STALETIME"] = JSON.stringify(String(nextConfig.staleTimes.static));
				defines["process.env.__VINEXT_PREFETCH_INLINING"] = JSON.stringify(nextConfig.prefetchInlining ? "true" : "false");
				defines["process.env.__NEXT_GESTURE_TRANSITION"] = JSON.stringify(nextConfig.gestureTransition);
				defines["process.env.__NEXT_APP_NAV_FAIL_HANDLING"] = JSON.stringify(nextConfig.appNavFailHandling);
				defines["process.env.__NEXT_TEST_MODE"] = JSON.stringify(process.env.__NEXT_TEST_MODE ?? false);
				defines["process.env.__NEXT_SCROLL_RESTORATION"] = JSON.stringify(nextConfig.scrollRestoration ? "true" : "false");
				defines["process.env.__VINEXT_TRAILING_SLASH"] = JSON.stringify(nextConfig.trailingSlash ? "true" : "false");
				defines["process.env.__VINEXT_MANUAL_TRAILING_SLASH"] = JSON.stringify(nextConfig.skipTrailingSlashRedirect ? "true" : "false");
				defines["process.env.__NEXT_CONFIG_OUTPUT"] = JSON.stringify(nextConfig.output ?? "");
				defines["process.env.__VINEXT_CACHE_LIFE_PROFILES"] = JSON.stringify(serializeCacheLifeProfiles(nextConfig.cacheLife));
				defines["process.env.__VINEXT_IMAGE_REMOTE_PATTERNS"] = JSON.stringify(JSON.stringify(nextConfig.images?.remotePatterns ?? []));
				defines["process.env.__VINEXT_IMAGE_DOMAINS"] = JSON.stringify(JSON.stringify(nextConfig.images?.domains ?? []));
				{
					const deviceSizes = nextConfig.images?.deviceSizes ?? [
						640,
						750,
						828,
						1080,
						1200,
						1920,
						2048,
						3840
					];
					const imageSizes = nextConfig.images?.imageSizes ?? DEFAULT_IMAGE_SIZES;
					defines["process.env.__VINEXT_IMAGE_DEVICE_SIZES"] = JSON.stringify(JSON.stringify(deviceSizes));
					defines["process.env.__VINEXT_IMAGE_SIZES"] = JSON.stringify(JSON.stringify(imageSizes));
					defines["process.env.__VINEXT_IMAGE_QUALITIES"] = JSON.stringify(JSON.stringify(nextConfig.images?.qualities ?? null));
				}
				defines["process.env.__VINEXT_IMAGE_DANGEROUSLY_ALLOW_SVG"] = JSON.stringify(String(nextConfig.images?.dangerouslyAllowSVG ?? false));
				defines["process.env.__VINEXT_IMAGE_DANGEROUSLY_ALLOW_LOCAL_IP"] = JSON.stringify(String(nextConfig.images?.dangerouslyAllowLocalIP ?? false));
				defines["process.env.__VINEXT_IMAGE_UNOPTIMIZED"] = JSON.stringify(String(nextConfig.images?.unoptimized === true));
				defines["process.env.__VINEXT_BUILD_ID"] = "undefined";
				defines["process.env.__VINEXT_RSC_COMPATIBILITY_ID"] = JSON.stringify("");
				defines["process.env.__VINEXT_RSC_BUILD_IDENTITY"] = JSON.stringify("");
				defines["process.env.__VINEXT_DEPLOYMENT_ID"] = JSON.stringify(nextConfig.deploymentId ?? "");
				defines["process.env.NEXT_DEPLOYMENT_ID"] = nextConfig.deploymentId ? JSON.stringify(nextConfig.deploymentId) : "false";
				defines["process.env.NEXT_RUNTIME"] = "\"\"";
				defines["process.env.__NEXT_VERSION"] = JSON.stringify(getVinextVersion());
				defines["process.env.__NEXT_APP_SHELLS"] = JSON.stringify(nextConfig.appShells);
				defines["process.env.__NEXT_CACHE_COMPONENTS"] = JSON.stringify(nextConfig.cacheComponents ?? false);
				defines["process.env.__NEXT_EXPERIMENTAL_CACHED_NAVIGATIONS"] = JSON.stringify(nextConfig.cachedNavigations);
				for (const [key, value] of Object.entries(nextConfig.compilerDefine)) {
					if (key in defines || key === "process.browser") throw new Error(`The \`compiler.define\` option is configured to replace the \`${key}\` variable. This variable is either part of a built-in or is already configured.`);
					defines[key] = value;
				}
				for (const key of Object.keys(nextConfig.compilerDefineServer)) if (key in defines || key === "process.browser") throw new Error(`The \`compiler.defineServer\` option is configured to replace the \`${key}\` variable. This variable is either part of a built-in or is already configured.`);
				nextShimMap = Object.fromEntries(Object.entries({
					...Object.fromEntries(Object.entries(_publicNextShimMap).filter(([, definition]) => !definition.reactServer).map(([specifier, definition]) => [specifier, path.join(shimsDir, definition.shim)])),
					"next/dist/shared/lib/app-router-context.shared-runtime": path.join(shimsDir, "internal", "app-router-context"),
					"next/dist/shared/lib/app-router-context": path.join(shimsDir, "internal", "app-router-context"),
					"next/dist/shared/lib/router-context.shared-runtime": path.join(shimsDir, "internal", "router-context"),
					"next/dist/shared/lib/utils": path.join(shimsDir, "internal", "utils"),
					"next/dist/server/api-utils": path.join(shimsDir, "internal", "api-utils"),
					"next/dist/server/web/spec-extension/cookies": path.join(shimsDir, "internal", "cookies"),
					"next/dist/compiled/@edge-runtime/cookies": path.join(shimsDir, "internal", "cookies"),
					"next/dist/server/app-render/work-unit-async-storage.external": path.join(shimsDir, "internal", "work-unit-async-storage"),
					"next/dist/client/components/work-unit-async-storage.external": path.join(shimsDir, "internal", "work-unit-async-storage"),
					"next/dist/client/components/request-async-storage.external": path.join(shimsDir, "internal", "work-unit-async-storage"),
					"next/dist/client/components/request-async-storage": path.join(shimsDir, "internal", "work-unit-async-storage"),
					"next/dist/server/request/root-params": path.join(shimsDir, "root-params"),
					"next/dist/server/config-shared": path.join(shimsDir, "internal", "utils"),
					"server-only": path.join(shimsDir, "server-only"),
					"client-only": path.join(shimsDir, "client-only"),
					"vinext/error-boundary": path.join(shimsDir, "error-boundary"),
					"vinext/layout-segment-context": path.join(shimsDir, "layout-segment-context"),
					"vinext/metadata": path.join(shimsDir, "metadata"),
					"vinext/fetch-cache": path.join(shimsDir, "fetch-cache"),
					"vinext/cache-runtime": path.join(shimsDir, "cache-runtime"),
					"vinext/navigation-state": path.join(shimsDir, "navigation-state"),
					"vinext/unified-request-context": path.join(shimsDir, "unified-request-context"),
					"vinext/pages-router-runtime": path.join(shimsDir, "pages-router-runtime"),
					"vinext/router-state": path.join(shimsDir, "router-state"),
					"vinext/head-state": path.join(shimsDir, "head-state"),
					"vinext/i18n-state": path.join(shimsDir, "i18n-state"),
					"vinext/i18n-context": path.join(shimsDir, "i18n-context"),
					"vinext/document-placeholders": path.join(shimsDir, "document-placeholders"),
					"vinext/client": path.resolve(__dirname, "client", "index"),
					"vinext/cache": path.resolve(__dirname, "cache"),
					"vinext/instrumentation": path.resolve(__dirname, "server", "instrumentation"),
					"vinext/instrumentation-client": path.resolve(__dirname, "client", "instrumentation-client"),
					"vinext/dev-error-overlay": path.resolve(__dirname, "client", "dev-error-overlay"),
					"vinext/html": path.resolve(__dirname, "server", "html"),
					...clientInjectModule === null ? { "private-next-instrumentation-client": instrumentationClientPath ?? INSTRUMENTATION_CLIENT_EMPTY_MODULE } : {}
				}).flatMap(([k, v]) => k.startsWith("next/") ? [[k, v], [`${k}.js`, v]] : [[k, v]]));
				shimOptimizeDepsExclude = mergeOptimizeDepsExclude(VINEXT_OPTIMIZE_DEPS_EXCLUDE, Object.keys(nextShimMap), [..._reactServerShims.keys()]);
				const pluginsFlat = [];
				function flattenPlugins(arr) {
					for (const p of arr) if (Array.isArray(p)) flattenPlugins(p);
					else if (p) pluginsFlat.push(p);
				}
				flattenPlugins(config.plugins ?? []);
				hasCloudflarePlugin = pluginsFlat.some((p) => p && typeof p === "object" && "name" in p && typeof p.name === "string" && (p.name === "vite-plugin-cloudflare" || p.name.startsWith("vite-plugin-cloudflare:")));
				const configuredMultiStageOutput = options.cache?.cdn?.output;
				matchedMultiStageOutput = configuredMultiStageOutput?.type === "multi-stage" && (configuredMultiStageOutput.matchesBuild?.({ plugins: pluginsFlat }) ?? true) ? configuredMultiStageOutput : void 0;
				selectedMultiStageOutput = isServeCommand ? void 0 : matchedMultiStageOutput;
				hasNitroPlugin = pluginsFlat.some((p) => p && typeof p === "object" && "name" in p && typeof p.name === "string" && (p.name === "nitro" || p.name.startsWith("nitro:")));
				let postcssOverride;
				if (!config.css?.postcss || typeof config.css.postcss === "string") postcssOverride = await resolvePostcssStringPlugins(root);
				const sassPreprocessorOptions = buildSassPreprocessorOptions(nextConfig.sassOptions);
				hasUserMdxPlugin = pluginsFlat.some((p) => p && typeof p === "object" && "name" in p && typeof p.name === "string" && (p.name === "@mdx-js/rollup" || p.name === "mdx"));
				if (!hasUserMdxPlugin && hasMdxFiles(root, hasAppDir ? appDir : null, hasPagesDir ? pagesDir : null)) await ensureMdxDelegate("detected");
				const isSSR = !!config.build?.ssr;
				const serverTranspilePackages = [...nextConfig?.turbopackTranspilePackages ?? [], ...nextConfig?.optimizePackageImports ?? []];
				pagesBundledPackages = new Set(serverTranspilePackages);
				const openTelemetryPackages = findOpenTelemetryPackages(root);
				registerNodeOpenTelemetryLoader = env.command === "build" && !hasCloudflarePlugin && !hasNitroPlugin && instrumentationPath !== null && openTelemetryPackages.includes("@opentelemetry/instrumentation") && !serverTranspilePackages.includes("@opentelemetry/instrumentation") && (() => {
					try {
						createRequire(path.join(root, "package.json")).resolve("@opentelemetry/instrumentation/hook.mjs");
						return true;
					} catch {
						return false;
					}
				})();
				const nextServerExternal = mergeServerExternalPackages(nextConfig?.serverExternalPackages, serverTranspilePackages, openTelemetryPackages);
				resolvedServerExternalPackages = nextServerExternal;
				const isMultiEnv = hasAppDir || hasCloudflarePlugin || hasNitroPlugin;
				const hasBuildInput = getBuildBundlerOptions(config.build)?.input !== void 0;
				const shouldInjectPlainPagesEnvironments = !hasAppDir && !hasCloudflarePlugin && !isSSR && !hasBuildInput && !config.build?.lib;
				const hasClientBuildEnvironment = hasAppDir || hasCloudflarePlugin || hasNitroPlugin || shouldInjectPlainPagesEnvironments;
				const clientAssetsDir = resolveAssetsDir(nextConfig.assetPrefix ?? "");
				clientAssetsInlineLimit = config.build?.assetsInlineLimit ?? 0;
				clientOutputFileNamesAssetsDir = !isSSR && !isMultiEnv || hasAppDir || hasCloudflarePlugin || shouldInjectPlainPagesEnvironments ? clientAssetsDir : null;
				plainPagesSsrFileNamesAssetsDir = !isMultiEnv && shouldInjectPlainPagesEnvironments ? clientAssetsDir : null;
				topLevelFileNames = getOutputFileNames(getBuildBundlerOptions(config.build)?.output);
				environmentFileNames = Object.fromEntries(Object.entries(config.environments ?? {}).map(([environmentName, environment]) => [environmentName, getOutputFileNames(getBuildBundlerOptions(environment?.build)?.output)]));
				const devHmrConfig = config.server?.hmr === false ? false : {
					...typeof config.server?.hmr === "object" ? config.server.hmr : {},
					overlay: false
				};
				const cssModulesOverride = config.css?.modules === false || typeof config.css?.modules === "object" && "Loader" in config.css.modules ? {} : { modules: { Loader: sassComposesLoader.Loader } };
				const explicitViteAliases = config.resolve?.alias;
				const userAliasEntries = Array.isArray(explicitViteAliases) ? explicitViteAliases : Object.entries(explicitViteAliases ?? {}).map(([find, replacement]) => ({
					find,
					replacement
				}));
				const tsconfigOverridingAliases = {
					...nextConfig.aliases,
					...nextShimMap,
					"vinext/server/pages-client-assets": _pagesClientAssetsPath
				};
				if (config.resolve) {
					config.resolve = { ...config.resolve };
					delete config.resolve.alias;
				}
				const viteConfig = {
					root,
					appType: "custom",
					...devCliLifecycleEnabled ? { [VINEXT_DEV_CLI_LIFECYCLE]: true } : {},
					...hasAppDir && hasNitroPlugin ? { rsc: { serverHandler: false } } : {},
					...!hasAppDir && hasCloudflarePlugin ? { builder: {
						...config.builder,
						sharedConfigBuild: true
					} } : {},
					build: {
						ssrEmitAssets: true,
						assetsDir: clientAssetsDir,
						...!isSSR && !hasClientBuildEnvironment ? { assetsInlineLimit: clientAssetsInlineLimit } : {},
						...withBuildBundlerOptions({
							onwarn: (() => {
								const userOnwarn = getBuildBundlerOptions(config.build)?.onwarn;
								return (warning, defaultHandler) => {
									if (warning.code === "MODULE_LEVEL_DIRECTIVE" && (warning.message?.includes("\"use client\"") || warning.message?.includes("\"use server\""))) return;
									if (warning.code === "IMPORT_IS_UNDEFINED" && warning.message?.includes("generateStaticParams")) return;
									if (warning.code === "IMPORT_IS_UNDEFINED" && /Import `(?:default|proxy|middleware)` will always be undefined/.test(warning.message ?? "") && /\b(?:proxy|middleware)\.\w+\b/.test(warning.message ?? "") && (warning.message?.includes("virtual:vinext-rsc-entry") || warning.message?.includes("virtual:vinext-server-entry"))) return;
									if (userOnwarn) userOnwarn(warning, defaultHandler);
									else defaultHandler(warning);
								};
							})(),
							...!isSSR && !isMultiEnv ? { treeshake: getClientTreeshakeConfig() } : {},
							...!isSSR && !isMultiEnv ? { output: getClientOutputConfig() } : {}
						})
					},
					worker: { plugins: () => [
						createWorkerImageImportsPlugin({ deploymentId: nextConfig.deploymentId }),
						createWorkerServerOnlyImportsPlugin(),
						...rscPluginModulePromise && resolvedRscPath ? [createWorkerUseServerPlugins({
							rscPluginModule: rscPluginModulePromise,
							rscPluginPath: resolvedRscPath
						})] : []
					] },
					server: {
						watch: config.server?.watch === null ? null : {
							ignored: [VINEXT_GENERATED_DIR_RE],
							exclude: [VINEXT_GENERATED_DIR_RE]
						},
						cors: {
							preflightContinue: true,
							origin: /^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/
						},
						hmr: devHmrConfig
					},
					...hasCloudflarePlugin || hasNitroPlugin ? {} : config.ssr?.external === true ? { ssr: {
						external: true,
						noExternal: [...PATCHED_SERVER_PACKAGES]
					} } : { ssr: {
						external: [
							"react",
							"react-dom",
							"react-dom/server",
							...ipaddrSsrExternal,
							...Array.isArray(config.ssr?.external) ? config.ssr.external : [],
							...nextServerExternal
						],
						noExternal: true
					} },
					resolve: {
						alias: [...userAliasEntries, ...buildResolveAliasEntries({
							...swcHelpersAlias ? { "@swc/helpers/_": swcHelpersAlias } : {},
							...tsconfigPathAliases,
							...tsconfigOverridingAliases
						}, tsconfigPathAliases, tsconfigExactPathAliases, tsconfigOverridingAliases)],
						dedupe: [
							"react",
							"react-dom",
							"react/jsx-runtime",
							"react/jsx-dev-runtime"
						],
						...shouldAutoEnableNativeTsconfigPaths ? { tsconfigPaths: true } : {}
					},
					oxc: {
						jsx: { runtime: "automatic" },
						typescript: { onlyRemoveTypeImports: false }
					},
					define: defines,
					...nextConfig.basePath ? { base: nextConfig.basePath + "/" } : {},
					...nextConfig.assetPrefix || nextConfig.deploymentId ? { experimental: { renderBuiltUrl: (filename, context) => renderVinextBuiltUrl(filename, nextConfig.assetPrefix, nextConfig.deploymentId, context.hostType, context.hostId) } } : {},
					css: {
						...nextConfig.useLightningcss ? {
							transformer: "lightningcss",
							lightningcss: {
								...nextConfig.lightningCssFeatures.include ? { include: nextConfig.lightningCssFeatures.include } : {},
								...nextConfig.lightningCssFeatures.exclude ? { exclude: nextConfig.lightningCssFeatures.exclude } : {},
								...(nextConfig.lightningCssFeatures.include & ~nextConfig.lightningCssFeatures.exclude & lightningCssFeatureNamesToMask(["custom-media-queries"])) !== 0 ? { drafts: { customMedia: true } } : {}
							}
						} : {},
						...postcssOverride ? { postcss: postcssOverride } : {},
						preprocessorOptions: (() => {
							const tildeImporter = createSassTildeImporter(root);
							const tsconfigPathImporters = createSassTsconfigPathImporters(sassTsconfigPathAliases);
							const cssUrlAssetImporter = env.command === "build" ? createSassCssUrlAssetImporter() : null;
							const userAdditionalData = sassPreprocessorOptions?.additionalData;
							const rawUserImporters = sassPreprocessorOptions?.importers;
							const userImporters = Array.isArray(rawUserImporters) ? rawUserImporters : rawUserImporters == null ? [] : [rawUserImporters];
							const baseOpts = {
								...sassPreprocessorOptions,
								...cssUrlAssetImporter ? { additionalData: async (source, filename) => {
									const withUserData = typeof userAdditionalData === "function" ? await userAdditionalData(source, filename) : typeof userAdditionalData === "string" ? `${userAdditionalData}${source}` : source;
									return cssUrlAssetImporter.rewriteImports(withUserData, filename);
								} } : {},
								importers: [
									tildeImporter,
									...cssUrlAssetImporter ? [cssUrlAssetImporter] : [],
									...userImporters,
									...tsconfigPathImporters
								]
							};
							return {
								scss: baseOpts,
								sass: baseOpts
							};
						})(),
						...cssModulesOverride
					}
				};
				const userSsrExternal = Array.isArray(config.ssr?.external) ? [...config.ssr.external, ...nextServerExternal] : config.ssr?.external === true ? true : nextServerExternal;
				const externalizeSsrReactInDev = env.command === "serve" && !hasCloudflarePlugin && !hasNitroPlugin;
				const incomingExclude = config.optimizeDeps?.exclude ?? [];
				const incomingInclude = config.optimizeDeps?.include ?? [];
				const depOptimizeAliasPlugin = {
					name: "vinext:dep-optimize-alias",
					resolveId(id) {
						const shimBase = _reactServerShims.get(id);
						if (shimBase !== void 0) return resolveShimModulePath(shimsDir, shimBase);
					}
				};
				const depOptimizeNodeEnvOptions = getDepOptimizeNodeEnvOptions(nodeEnvDefine);
				viteConfig.optimizeDeps = {
					exclude: mergeOptimizeDepsExclude(incomingExclude, hasAppDir ? shimOptimizeDepsExclude : VINEXT_OPTIMIZE_DEPS_EXCLUDE, ["@tailwindcss/oxide"]),
					...incomingInclude.length > 0 ? { include: incomingInclude } : {},
					...depOptimizeNodeEnvOptions,
					rolldownOptions: {
						...depOptimizeNodeEnvOptions.rolldownOptions,
						plugins: hasAppDir ? [commonJsEsmFacadeOptimizeDepsPlugin] : [depOptimizeAliasPlugin, commonJsEsmFacadeOptimizeDepsPlugin]
					}
				};
				pagesOptimizeEntries = !hasAppDir ? [...hasPagesDir ? [toRelativeFileEntry(root, pagesDir) + "/**/*.{tsx,ts,jsx,js}"] : [], ...[instrumentationPath, instrumentationClientPath].flatMap((entry) => entry ? [toRelativeFileEntry(root, entry)] : [])] : [];
				if (env.command === "serve" && !hasAppDir && !hasCloudflarePlugin && !shouldInjectPlainPagesEnvironments) viteConfig.optimizeDeps.include = [.../* @__PURE__ */ new Set([...incomingInclude, "react-dom/client"])];
				if (hasAppDir) {
					const appEntries = [`${path.relative(root, appDir)}/**/*.{tsx,ts,jsx,js}`];
					const explicitInstrumentationEntries = [instrumentationPath, instrumentationClientPath].flatMap((entry) => entry ? [toRelativeFileEntry(root, entry)] : []);
					const optimizeEntries = [.../* @__PURE__ */ new Set([...appEntries, ...explicitInstrumentationEntries])];
					const ssrAndClientOptimizeEntries = hasPagesDir ? [...optimizeEntries, toRelativeFileEntry(root, pagesDir) + "/**/*.{tsx,ts,jsx,js}"] : optimizeEntries;
					const additionalRscOptimizeIncludes = [];
					if (env.command === "serve" && hasCloudflarePlugin && nextConfig?.aliases["next-intl/config"] && !(config.environments?.rsc?.optimizeDeps?.noDiscovery ?? config.optimizeDeps?.noDiscovery)) {
						const projectRequire = createRequire(path.join(root, "package.json"));
						const excluded = [...incomingExclude, ...config.environments?.rsc?.optimizeDeps?.exclude ?? []];
						for (const id of [
							"@formatjs/intl-localematcher",
							"negotiator",
							"@formatjs/fast-memoize",
							"intl-messageformat"
						]) {
							if (excluded.includes(id)) continue;
							try {
								projectRequire.resolve(id);
								additionalRscOptimizeIncludes.push(id);
							} catch {}
						}
					}
					const additionalClientOptimizeIncludes = [];
					let hasNextIntl = Boolean(nextConfig?.aliases["next-intl/config"]);
					if (env.command === "serve" && !hasNextIntl) try {
						const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
						hasNextIntl = [
							"dependencies",
							"devDependencies",
							"optionalDependencies",
							"peerDependencies"
						].some((field) => Object.hasOwn(pkg[field] ?? {}, "next-intl"));
					} catch {}
					if (env.command === "serve" && hasNextIntl && !(config.environments?.client?.optimizeDeps?.noDiscovery ?? config.optimizeDeps?.noDiscovery)) {
						const excluded = [...incomingExclude, ...config.environments?.client?.optimizeDeps?.exclude ?? []];
						try {
							const projectRequire = createRequire(path.join(root, "package.json"));
							const packageRequire = createRequire(projectRequire.resolve("next-intl"));
							for (const id of [
								"use-intl",
								"use-intl/react",
								"use-intl/_IntlProvider",
								"use-intl/_useLocale"
							]) {
								const include = `next-intl > ${id}`;
								if (excluded.includes("use-intl") || excluded.includes(id) || excluded.includes(include)) continue;
								try {
									packageRequire.resolve(id);
									additionalClientOptimizeIncludes.push(include);
								} catch {}
							}
						} catch {}
					}
					const appClientInput = { index: VIRTUAL_APP_BROWSER_ENTRY };
					if (hasPagesDir) appClientInput["vinext-client-entry"] = VIRTUAL_CLIENT_ENTRY;
					const nitroDevEnvironmentResolve = hasNitroPlugin && env?.command === "serve" ? { resolve: { noExternal: ["next"] } } : {};
					viteConfig.environments = {
						rsc: {
							...nitroDevEnvironmentResolve,
							...hasCloudflarePlugin || hasNitroPlugin ? {} : { resolve: {
								external: userSsrExternal === true ? true : [
									"satori",
									"@resvg/resvg-js",
									"yoga-wasm-web",
									...env?.command === "serve" && _canExternalizeAppRscHandler ? ["vinext/server/app-rsc-combined-handler", "vinext/server/app-rsc-handler"] : [],
									...userSsrExternal
								],
								noExternal: userSsrExternal === true ? [...PATCHED_SERVER_PACKAGES] : true
							} },
							optimizeDeps: {
								exclude: mergeOptimizeDepsExclude(incomingExclude, shimOptimizeDepsExclude),
								entries: optimizeEntries,
								include: [.../* @__PURE__ */ new Set([...incomingInclude, ...additionalRscOptimizeIncludes])],
								...depOptimizeNodeEnvOptions
							},
							build: {
								outDir: options.rscOutDir ?? "dist/server",
								...withBuildBundlerOptions({
									input: { index: VIRTUAL_RSC_ENTRY },
									output: createRscFrameworkChunkOutputConfig()
								})
							}
						},
						ssr: {
							...nitroDevEnvironmentResolve,
							...hasCloudflarePlugin || hasNitroPlugin ? {} : { resolve: {
								external: userSsrExternal === true ? true : [
									...userSsrExternal,
									...ipaddrSsrExternal,
									...externalizeSsrReactInDev ? SSR_EXTERNAL_REACT_ENTRIES : []
								],
								noExternal: userSsrExternal === true ? [...PATCHED_SERVER_PACKAGES] : true
							} },
							optimizeDeps: {
								exclude: mergeOptimizeDepsExclude(incomingExclude, shimOptimizeDepsExclude, ["ipaddr.js"], userSsrExternal === true || externalizeSsrReactInDev ? SSR_EXTERNAL_REACT_ENTRIES : []),
								...userSsrExternal === true || externalizeSsrReactInDev || hasCloudflarePlugin ? {} : { include: ["react-dom/server", "react-dom/static"] },
								entries: ssrAndClientOptimizeEntries,
								...depOptimizeNodeEnvOptions
							},
							build: {
								outDir: options.ssrOutDir ?? "dist/server/ssr",
								...withBuildBundlerOptions({ input: { index: VIRTUAL_APP_SSR_ENTRY } })
							}
						},
						client: {
							consumer: "client",
							optimizeDeps: {
								exclude: mergeOptimizeDepsExclude(incomingExclude, shimOptimizeDepsExclude, nextServerExternal),
								entries: ssrAndClientOptimizeEntries,
								include: [.../* @__PURE__ */ new Set([
									...incomingInclude,
									...additionalClientOptimizeIncludes,
									"react",
									"react-dom",
									"react-dom/client",
									"react/jsx-runtime",
									"react/jsx-dev-runtime"
								])],
								...depOptimizeNodeEnvOptions
							},
							build: {
								...options.clientOutDir ? { outDir: options.clientOutDir } : {},
								manifest: true,
								...hasPagesDir ? { ssrManifest: true } : {},
								assetsInlineLimit: clientAssetsInlineLimit,
								...withBuildBundlerOptions({
									input: appClientInput,
									output: getClientOutputConfig(true, hasPagesDir),
									treeshake: getClientTreeshakeConfig()
								})
							}
						}
					};
				} else if (hasCloudflarePlugin) viteConfig.environments = { client: {
					consumer: "client",
					optimizeDeps: {
						include: ["react-dom/client"],
						...pagesOptimizeEntries.length > 0 ? { entries: pagesOptimizeEntries } : {},
						...depOptimizeNodeEnvOptions
					},
					build: {
						...options.clientOutDir ? { outDir: options.clientOutDir } : {},
						manifest: true,
						ssrManifest: true,
						assetsInlineLimit: clientAssetsInlineLimit,
						...withBuildBundlerOptions({
							input: { index: VIRTUAL_CLIENT_ENTRY },
							output: getClientOutputConfig(),
							treeshake: getClientTreeshakeConfig()
						})
					}
				} };
				else if (shouldInjectPlainPagesEnvironments) {
					const plainPagesEnvironments = {
						client: {
							consumer: "client",
							optimizeDeps: {
								include: ["react-dom/client"],
								...pagesOptimizeEntries.length > 0 ? { entries: pagesOptimizeEntries } : {},
								...depOptimizeNodeEnvOptions
							},
							build: {
								outDir: options.clientOutDir ?? "dist/client",
								manifest: true,
								ssrManifest: true,
								assetsInlineLimit: clientAssetsInlineLimit,
								...withBuildBundlerOptions({
									input: { index: VIRTUAL_CLIENT_ENTRY },
									output: getClientOutputConfig(),
									treeshake: getClientTreeshakeConfig()
								})
							}
						},
						ssr: {
							resolve: {
								external: [
									"react",
									"react-dom",
									"react-dom/server",
									...ipaddrSsrExternal,
									...nextServerExternal
								],
								noExternal: true
							},
							optimizeDeps: {
								exclude: mergeOptimizeDepsExclude(incomingExclude, shimOptimizeDepsExclude, ["ipaddr.js"]),
								...depOptimizeNodeEnvOptions
							},
							build: {
								outDir: "dist/server",
								...withBuildBundlerOptions({
									input: { index: hasNitroPlugin ? VIRTUAL_WORKER_ENTRY : VIRTUAL_SERVER_ENTRY },
									output: { entryFileNames: "entry.js" }
								})
							}
						}
					};
					originalPlainPagesEnvironments = config.environments;
					viteConfig.environments = plainPagesEnvironments;
					hasPlainPagesBuildEnvironments = env.command === "build";
				}
				if (pagesOptimizeEntries.length > 0 && !hasCloudflarePlugin) viteConfig.optimizeDeps = {
					...viteConfig.optimizeDeps,
					entries: pagesOptimizeEntries
				};
				return viteConfig;
			},
			configEnvironment(name, config) {
				if (name === "client" && nextConfig.output === "export" && nextConfig.basePath) {
					config.build ??= {};
					copyPublicDirIntoStaticExportBasePath = config.build.copyPublicDir !== false;
					config.build.copyPublicDir = false;
				}
				const isClientConsumer = name === "client" || config.consumer === "client";
				if (isClientConsumer && hasAppDir) {
					config.optimizeDeps ??= {};
					config.optimizeDeps.exclude = mergeOptimizeDepsExclude(config.optimizeDeps.exclude ?? [], shimOptimizeDepsExclude);
				}
				if (!isClientConsumer) {
					config.optimizeDeps ??= {};
					config.optimizeDeps.rolldownOptions ??= {};
					const configuredPlugins = config.optimizeDeps.rolldownOptions.plugins;
					config.optimizeDeps.rolldownOptions.plugins = [
						...Array.isArray(configuredPlugins) ? configuredPlugins : configuredPlugins ? [configuredPlugins] : [],
						importMetaUrlCapability.optimizeDepsPlugin,
						createShimRequirePlugin()
					];
					config.optimizeDeps.exclude = mergeOptimizeDepsExclude(config.optimizeDeps.exclude ?? [], shimOptimizeDepsExclude);
				}
				if (isServeCommand && hasCloudflarePlugin && hasPagesDir && !hasAppDir && name !== "client") {
					config.optimizeDeps ??= {};
					config.optimizeDeps.entries = mergeStringArrayValues(config.optimizeDeps.entries, pagesOptimizeEntries);
					config.optimizeDeps.include = mergeStringArrayValues(config.optimizeDeps.include, PAGES_CLOUDFLARE_WORKER_OPTIMIZE_DEPS_INCLUDE);
					config.optimizeDeps.exclude = mergeOptimizeDepsExclude(config.optimizeDeps.exclude ?? [], PAGES_CLOUDFLARE_WORKER_OPTIMIZE_DEPS_EXCLUDE);
				}
				const configuredExtensions = name === "client" ? nextConfig.resolveExtensions : nextConfig.serverResolveExtensions;
				const extensions = configuredExtensions === null ? buildViteResolveExtensions(config.resolve?.extensions) : normalizeViteResolveExtensions(configuredExtensions);
				config.resolve ??= {};
				config.resolve.extensions = extensions;
				return null;
			},
			async configResolved(config) {
				if (isServeCommand && !config["__vinextDevCliLifecycle"] && config.configFile && isViteCliConfigFile(config.configFile, config.inlineConfig)) {
					if (claimViteCliDevInvocation(config.root, false, true)) {
						config[VINEXT_DEV_CLI_LIFECYCLE] = true;
						if (!config.server.middlewareMode) applyDevServerDefaults(config.server, {});
					}
				}
				if (isServeCommand) {
					const optionalWarnings = /* @__PURE__ */ new Set();
					const isExcludedShim = (depId) => shimOptimizeDepsExclude.some((excluded) => {
						if (depId === excluded || depId.startsWith(`${excluded}/`)) return true;
						if (!/[*?[\]{}()!]/.test(depId)) return false;
						const pkgName = depId.split("/").slice(0, depId.startsWith("@") ? 2 : 1).join("/");
						if (excluded !== pkgName && !excluded.startsWith(`${pkgName}/`)) return false;
						return typeof path.matchesGlob !== "function" || path.matchesGlob(excluded, depId);
					});
					for (const [name, environment] of Object.entries(config.environments)) {
						const optimizer = environment.optimizeDeps;
						const isClient = (environment.consumer ?? name) === "client";
						const optimizerActive = !optimizer.noDiscovery || !!optimizer.include?.length;
						if (optimizer.include && (!isClient || hasAppDir)) optimizer.include = optimizer.include.filter((id) => !isExcludedShim(id.slice(id.lastIndexOf(">") + 1).trim()));
						const optionalIncludes = isClient ? hasAppDir && optimizerActive ? [...optimizer.noDiscovery ? [] : APP_CLIENT_OPTIONAL_OPTIMIZE_DEPS_INCLUDE, ...CLIENT_OPTIONAL_OPTIMIZE_DEPS_INCLUDE] : [] : !hasAppDir && hasCloudflarePlugin && hasPagesDir ? PAGES_CLOUDFLARE_WORKER_OPTIONAL_OPTIMIZE_DEPS_INCLUDE : [];
						for (const id of optionalIncludes) {
							const depId = id.slice(id.lastIndexOf(">") + 1).trim();
							if (optimizer.include?.includes(id) || optimizer.include?.includes(depId) || optimizer.exclude?.some((excluded) => depId === excluded || depId.startsWith(`${excluded}/`))) continue;
							(optimizer.include ??= []).push(id);
							optionalWarnings.add(`Failed to resolve dependency: ${id}, present in ${name} 'optimizeDeps.include'`);
						}
					}
					Object.assign(config, { logger: createOptionalOptimizeDepsLogger(config.logger, optionalWarnings) });
				}
				if (config.worker?.rolldownOptions) {
					const workerFileNames = createWorkerFileNames(resolveAssetsDir(nextConfig.assetPrefix ?? ""), config.root);
					const workerOutputs = config.worker.rolldownOptions.output;
					config.worker.rolldownOptions.output = Array.isArray(workerOutputs) ? (workerOutputs.length > 0 ? workerOutputs : [{}]).map((output) => ({
						...output,
						...workerFileNames
					})) : {
						...workerOutputs,
						...workerFileNames
					};
				}
				sassComposesLoader.setResolvedConfig(config);
				const nextImageAlias = config.resolve?.alias?.find(({ find }) => aliasFindMatches(find, "next/image"));
				nextImageAliasedByUser = nextImageAlias !== void 0 && (nextImageAlias.customResolver !== void 0 || toSlash(nextImageAlias.replacement) !== nextImageAliasTarget);
				if (config.command === "build" && hasAppDir && hasPagesDir) {
					const [appRoutes, pageRoutes, apiRoutes] = await Promise.all([
						appRouter(appDir, nextConfig?.pageExtensions, fileMatcher),
						pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher),
						apiRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher)
					]);
					validateHybridRouteConflicts([...pageRoutes, ...apiRoutes].map((route) => ({
						...route,
						sourcePath: path.relative(root, route.filePath)
					})), appRoutes.filter((route) => route.pagePath !== null || route.routePath !== null).map((route) => ({
						...route,
						sourcePath: path.relative(root, route.pagePath ?? route.routePath)
					})));
				}
				if (config.command === "build") {
					publicDirConflictOptions = {
						root: config.root,
						publicDir: config.publicDir === "" ? null : config.publicDir,
						assetsDir: config.environments?.client?.build?.assetsDir ?? config.build?.assetsDir ?? resolveAssetsDir(nextConfig.assetPrefix ?? "")
					};
					assertNoPublicDirAssetConflict(publicDirConflictOptions);
				}
				if (hasAppDir) {
					const ssrEnv = config.environments?.ssr;
					if (ssrEnv?.resolve?.external === true && Array.isArray(ssrEnv.resolve.noExternal)) ssrEnv.resolve.noExternal = ssrEnv.resolve.noExternal.filter((entry) => typeof entry !== "string" || !SSR_EXTERNAL_REACT_ENTRIES.includes(entry));
				}
				// @vitejs/plugin-react AND the user also registers it manually, the
				if (reactPluginPromise) {
					const reactRootPlugins = config.plugins.filter((p) => p && typeof p === "object" && "name" in p && typeof p.name === "string" && p.name.startsWith("vite:react"));
					const counts = /* @__PURE__ */ new Map();
					for (const plugin of reactRootPlugins) counts.set(plugin.name, (counts.get(plugin.name) ?? 0) + 1);
					if ([...counts.values()].some((count) => count > 1)) throw new Error("[vinext] Duplicate @vitejs/plugin-react detected.\n         vinext auto-registers @vitejs/plugin-react by default.\n         Your config also registers it manually, which duplicates React transforms.\n\n         Fix: remove the explicit react() call from your plugins array.\n         Or: pass react: false to vinext() if you want to configure react() yourself.");
				}
				// @vitejs/plugin-rsc AND the user also registers it manually, the
				if (rscPluginPromise) {
					if (config.plugins.filter((p) => p && typeof p === "object" && "name" in p && p.name === "rsc").length > 1) throw new Error("[vinext] Duplicate @vitejs/plugin-rsc detected.\n         vinext auto-registers @vitejs/plugin-rsc when app/ is detected.\n         Your config also registers it manually, which doubles build time.\n\n         Fix: remove the explicit rsc() call from your plugins array.\n         Or: pass rsc: false to vinext() if you want to configure rsc() yourself.");
				}
				if (config.command === "build" && !hasCloudflarePlugin && !hasNitroPlugin && hasWranglerConfig(root) && !options.disableAppRouter) throw new Error(formatMissingCloudflarePluginError({
					isAppRouter: hasAppDir,
					configFile: config.configFile
				}));
			},
			renderStart: {
				order: "pre",
				handler() {
					if (this.environment?.name !== "client" || !publicDirConflictOptions) return;
					assertNoPublicDirAssetConflict(publicDirConflictOptions);
				}
			},
			writeBundle: {
				sequential: true,
				order: "post",
				handler(outputOptions) {
					if (this.environment?.name !== "client" || nextConfig.output !== "export" || !nextConfig.basePath || !copyPublicDirIntoStaticExportBasePath) return;
					const envConfig = this.environment.config;
					const publicDir = envConfig.publicDir;
					if (!publicDir || !fs.existsSync(publicDir)) return;
					if (publicDirConflictOptions) assertNoPublicDirAssetConflict(publicDirConflictOptions);
					const buildRoot = envConfig.root ?? process.cwd();
					const clientOutDir = outputOptions.dir ? path.resolve(buildRoot, outputOptions.dir) : path.resolve(buildRoot, envConfig.build.outDir);
					const basePathDir = path.join(clientOutDir, nextConfig.basePath.slice(1));
					fs.mkdirSync(basePathDir, { recursive: true });
					fs.cpSync(publicDir, basePathDir, {
						recursive: true,
						dereference: true,
						force: true
					});
				}
			},
			resolveId: {
				filter: { id: new RegExp(`${/(?:next\/|vinext\/(?:shims\/|server\/(?:app-rsc-(?:combined-)?handler|app-router-entry|pages-router-entry))|virtual:vinext-|@vercel\/og(?:\.js)?$)/.source}|${nextImageAliasTargetRE.source}`) },
				handler(id, importer, options) {
					if (nextImageAliasTargetRE.test(id)) return this.environment?.name === "rsc" ? RESOLVED_NEXT_IMAGE_RSC : void 0;
					const cleanId = toSlash(id.startsWith("\0") ? id.slice(1) : id);
					if (cleanId === "vinext/server/app-rsc-combined-handler") {
						if (_canExternalizeAppRscHandler && this.environment?.name === "rsc" && this.environment.config?.command === "serve") return {
							id: _appRscCombinedHandlerPath,
							external: true
						};
						return _appRscCombinedHandlerPath;
					}
					if (cleanId === "vinext/server/app-rsc-handler") {
						if (_canExternalizeAppRscHandler && this.environment?.name === "rsc" && this.environment.config?.command === "serve") return {
							id: _appRscHandlerPath,
							external: true
						};
						return _appRscHandlerPath;
					}
					if (isVercelOgImport(cleanId) && !isVinextOgShimImporter(importer)) return resolveShimModulePath(_shimsDir, "og");
					if (cleanId === "vinext/shims/image" && this.environment?.name !== "rsc" && !nextImageAliasedByUser) return this.resolve("next/image", importer, { skipSelf: true });
					if (cleanId.startsWith("vinext/shims/")) {
						const shimPath = resolveShimModulePath(_shimsDir, stripJsExtension(stripViteModuleQuery(cleanId.slice(13))));
						return this.resolve(shimPath, importer, {
							...options,
							skipSelf: true
						});
					}
					if (cleanId === VIRTUAL_WORKER_ENTRY) return RESOLVED_WORKER_ENTRY;
					if (selectedMultiStageOutput && (cleanId === "vinext/server/app-router-entry" || cleanId === "vinext/server/pages-router-entry")) return RESOLVED_WORKER_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_WORKER_ENTRY)) return RESOLVED_WORKER_ENTRY;
					if (cleanId === VIRTUAL_REQUEST_STAGE) return RESOLVED_REQUEST_STAGE;
					if (cleanId.endsWith("/" + VIRTUAL_REQUEST_STAGE)) return RESOLVED_REQUEST_STAGE;
					if (cleanId === VIRTUAL_RESPONSE_STAGE) return RESOLVED_RESPONSE_STAGE;
					if (cleanId.endsWith("/" + VIRTUAL_RESPONSE_STAGE)) return RESOLVED_RESPONSE_STAGE;
					if (cleanId === VIRTUAL_SERVER_ENTRY) return RESOLVED_SERVER_ENTRY;
					if (cleanId === VIRTUAL_PAGES_REQUEST_ENTRY) return RESOLVED_PAGES_REQUEST_ENTRY;
					if (cleanId === VIRTUAL_PAGES_RESPONSE_ENTRY) return RESOLVED_PAGES_RESPONSE_ENTRY;
					if (cleanId === VIRTUAL_CLIENT_ENTRY) return RESOLVED_CLIENT_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_SERVER_ENTRY)) return RESOLVED_SERVER_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_PAGES_REQUEST_ENTRY)) return RESOLVED_PAGES_REQUEST_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_PAGES_RESPONSE_ENTRY)) return RESOLVED_PAGES_RESPONSE_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_CLIENT_ENTRY)) return RESOLVED_CLIENT_ENTRY;
					if (cleanId === VIRTUAL_RSC_ENTRY) return RESOLVED_RSC_ENTRY;
					if (cleanId === VIRTUAL_CACHEABILITY_MANIFEST) {
						if ((hasAppDir ? this.environment?.name === "rsc" : this.environment !== void 0 && isServerEnvironment(this.environment)) && this.environment.config?.command === "build") return {
							id: VIRTUAL_CACHEABILITY_MANIFEST,
							external: true
						};
						return RESOLVED_CACHEABILITY_MANIFEST;
					}
					if (cleanId === VIRTUAL_CACHEABILITY_REQUEST_PROJECTION) {
						if (hasAppDir && this.environment?.name === "rsc" && this.environment.config?.command === "build") return {
							id: VIRTUAL_CACHEABILITY_REQUEST_PROJECTION,
							external: true
						};
						return RESOLVED_CACHEABILITY_REQUEST_PROJECTION;
					}
					if (cleanId === VIRTUAL_PREGENERATED_CONCRETE_PATHS) {
						if ((hasAppDir ? this.environment?.name === "rsc" : this.environment !== void 0 && isServerEnvironment(this.environment)) && this.environment.config?.command === "build") return {
							id: VIRTUAL_PREGENERATED_CONCRETE_PATHS,
							external: true
						};
						return RESOLVED_PREGENERATED_CONCRETE_PATHS;
					}
					if (cleanId === VIRTUAL_APP_REQUEST_ENTRY) return RESOLVED_APP_REQUEST_ENTRY;
					if (cleanId === VIRTUAL_APP_RESPONSE_ENTRY) return RESOLVED_APP_RESPONSE_ENTRY;
					if (cleanId === VIRTUAL_APP_SSR_ENTRY) return RESOLVED_APP_SSR_ENTRY;
					if (cleanId === VIRTUAL_APP_BROWSER_ENTRY) return RESOLVED_APP_BROWSER_ENTRY;
					if (cleanId === VIRTUAL_APP_ROUTE_MANIFEST) return RESOLVED_APP_ROUTE_MANIFEST;
					if (cleanId === VIRTUAL_APP_CAPABILITIES) return RESOLVED_APP_CAPABILITIES;
					if (cleanId === "next/root-params" || cleanId === "next/root-params.js") return RESOLVED_ROOT_PARAMS;
					if (cleanId === "virtual:vinext-cache-adapters" || cleanId.endsWith("/virtual:vinext-cache-adapters")) return RESOLVED_CACHE_ADAPTERS;
					if (cleanId === "virtual:vinext-cdn-cache-adapter" || cleanId.endsWith("/virtual:vinext-cdn-cache-adapter")) return RESOLVED_CDN_CACHE_ADAPTER;
					if (cleanId === "virtual:vinext-image-adapters" || cleanId.endsWith("/virtual:vinext-image-adapters")) return RESOLVED_IMAGE_ADAPTERS;
					if (cleanId.startsWith("virtual:vinext-google-fonts?")) return RESOLVED_VIRTUAL_GOOGLE_FONTS + cleanId.slice(VIRTUAL_GOOGLE_FONTS.length);
					if (cleanId.endsWith("/" + VIRTUAL_RSC_ENTRY)) return RESOLVED_RSC_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_APP_REQUEST_ENTRY)) return RESOLVED_APP_REQUEST_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_APP_RESPONSE_ENTRY)) return RESOLVED_APP_RESPONSE_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_APP_SSR_ENTRY)) return RESOLVED_APP_SSR_ENTRY;
					if (cleanId.endsWith("/" + VIRTUAL_APP_BROWSER_ENTRY)) return RESOLVED_APP_BROWSER_ENTRY;
					if (cleanId.includes("/virtual:vinext-google-fonts?")) {
						const queryIndex = cleanId.indexOf(VIRTUAL_GOOGLE_FONTS + "?");
						return RESOLVED_VIRTUAL_GOOGLE_FONTS + cleanId.slice(queryIndex + VIRTUAL_GOOGLE_FONTS.length);
					}
					const reactServerShim = _reactServerShims.get(cleanId);
					if (reactServerShim !== void 0) {
						const shimName = this.environment?.name === "rsc" ? `${reactServerShim}.react-server` : reactServerShim;
						return this.resolve(resolveShimModulePath(_shimsDir, shimName), importer, {
							...options,
							skipSelf: true
						});
					}
				}
			},
			load: {
				filter: { id: /virtual:vinext-/ },
				async handler(id) {
					if (id === RESOLVED_WORKER_ENTRY) {
						if (selectedMultiStageOutput?.type === "multi-stage") return [
							`export { default } from ${JSON.stringify(selectedMultiStageOutput.entry)};`,
							`export * from ${JSON.stringify(selectedMultiStageOutput.entry)};`,
							""
						].join("\n");
						const entry = hasAppDir ? "vinext/server/app-router-entry" : "vinext/server/pages-router-entry";
						if (!hasAppDir && hasNitroPlugin) return [
							`import pagesWorker from ${JSON.stringify(entry)};`,
							`import { resolveSrvxMiddlewareOrigin } from ${JSON.stringify(SRVX_MIDDLEWARE_ORIGIN_ENTRY)};`,
							...nitroPublicFiles ? [`import { withNitroPagesPublicFiles } from ${JSON.stringify(NITRO_PUBLIC_FILES_ENTRY)};`, "const worker = withNitroPagesPublicFiles(pagesWorker);"] : ["const worker = pagesWorker;"],
							"export default { fetch(request, env, ctx) {",
							"  return worker.fetch(request, env, {",
							"    ...ctx,",
							`    hostRuntime: ${JSON.stringify(nitroHostRuntime)},`,
							"    middlewareOrigin: resolveSrvxMiddlewareOrigin(request),",
							"  });",
							"} };"
						].join("\n");
						return `export { default } from ${JSON.stringify(entry)};`;
					}
					if (id === RESOLVED_REQUEST_STAGE) return `export { handleRequestStage } from ${JSON.stringify(hasAppDir ? APP_REQUEST_STAGE_ENTRY : PAGES_REQUEST_STAGE_ENTRY)};\n`;
					if (id === RESOLVED_RESPONSE_STAGE) return `export * from ${JSON.stringify(hasAppDir ? APP_RESPONSE_STAGE_ENTRY : PAGES_RESPONSE_STAGE_ENTRY)};\n`;
					if (id === RESOLVED_SERVER_ENTRY) {
						recordServerEntryLoad(this.environment?.name, id);
						return await generateServerEntry$1(this.environment.config.publicDir === "" ? false : this.environment.config.publicDir);
					}
					if (id === RESOLVED_PAGES_REQUEST_ENTRY) {
						recordServerEntryLoad(this.environment?.name, id);
						return await generatePagesRequestEntry$1(this.environment.config.publicDir === "" ? false : this.environment.config.publicDir);
					}
					if (id === RESOLVED_PAGES_RESPONSE_ENTRY) {
						recordServerEntryLoad(this.environment?.name, id);
						return await generatePagesResponseEntry$1();
					}
					if (id === RESOLVED_CLIENT_ENTRY) return await generateClientEntry$1();
					if (id === RESOLVED_PAGES_CLIENT_ASSETS) {
						const metadata = {
							clientEntry: DEV_PAGES_CLIENT_ENTRY,
							crossOrigin: nextConfig?.crossOrigin ?? ""
						};
						const ssrManifest = {};
						const appFilePath = findFileWithExts(pagesDir, "_app", fileMatcher);
						const pagesRoutes = await pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher);
						const moduleFilePaths = [...appFilePath ? [appFilePath] : [], ...pagesRoutes.map((route) => route.filePath)];
						let dependencyStore = devPagesModuleDependencyStores.get(this.environment.name);
						if (!dependencyStore) {
							dependencyStore = new ModuleDependencyStore();
							devPagesModuleDependencyStores.set(this.environment.name, dependencyStore);
						}
						const getModuleDependencies = createDevPagesModuleDependencyReader(root, this.resolve.bind(this), dependencyStore);
						for (const moduleFilePath of moduleFilePaths) {
							const stylesheetAssets = await collectDevPagesAppStylesheetAssets(moduleFilePath, getModuleDependencies);
							if (stylesheetAssets.length > 0) ssrManifest[toSlash(moduleFilePath)] = stylesheetAssets;
						}
						if (Object.keys(ssrManifest).length > 0) metadata.ssrManifest = ssrManifest;
						return `export default ${JSON.stringify(metadata)};`;
					}
					if (id === RESOLVED_CACHEABILITY_MANIFEST || id === RESOLVED_CACHEABILITY_REQUEST_PROJECTION) return "export default null;";
					if (id === RESOLVED_PREGENERATED_CONCRETE_PATHS) return "export {};";
					if ((id === RESOLVED_RSC_ENTRY || id === RESOLVED_APP_REQUEST_ENTRY || id === RESOLVED_APP_RESPONSE_ENTRY) && hasAppDir) {
						recordServerEntryLoad(this.environment?.name, id);
						const routes = await appRouter(appDir, nextConfig?.pageExtensions, fileMatcher);
						const metaRoutes = scanMetadataFiles(appDir);
						const hasServerActions = await resolveHasServerActions(this.environment.config);
						const globalErrorPath = findFileWithExts(appDir, "global-error", fileMatcher);
						const globalNotFoundPath = nextConfig?.globalNotFound ? findFileWithExts(appDir, "global-not-found", fileMatcher) : null;
						const appNotFoundPath = findFileWithExts(appDir, "not-found", fileMatcher);
						if (id !== RESOLVED_APP_REQUEST_ENTRY) {
							rscActionOwnerRoutes = this.environment.config.command === "build" && hasServerActions ? routes : null;
							rscActionOwnerSharedRoots = [
								globalErrorPath,
								globalNotFoundPath,
								appDirectoryNotFoundPath(routes, appNotFoundPath)
							].filter((path) => path !== null);
							clientReferenceRoutes = this.environment.config.command === "build" ? routes : null;
							clientReferenceAlwaysRenderedFiles = [...globalErrorPath ? [globalErrorPath] : [], ...rootBoundaryFiles(routes)];
							clientReferenceRoutelessFiles = [...rootBoundaryRouteFiles(routes, appNotFoundPath), ...globalNotFoundPath ? [globalNotFoundPath] : []];
						}
						return (id === RESOLVED_APP_REQUEST_ENTRY ? generateAppRequestRscEntry : id === RESOLVED_APP_RESPONSE_ENTRY ? generateAppResponseRscEntry : generateRscEntry)(appDir, routes, middlewarePath, metaRoutes, globalErrorPath, nextConfig?.basePath, nextConfig?.trailingSlash, {
							redirects: nextConfig?.redirects,
							rewrites: nextConfig?.rewrites,
							headers: nextConfig?.headers,
							allowedOrigins: nextConfig?.serverActionsAllowedOrigins,
							allowedDevOrigins: nextConfig?.allowedDevOrigins,
							bodySizeLimit: nextConfig?.serverActionsBodySizeLimit,
							bodySizeLimitLabel: nextConfig?.serverActionsBodySizeLimitLabel,
							htmlLimitedBots: nextConfig?.htmlLimitedBots,
							clientTraceMetadata: nextConfig?.clientTraceMetadata,
							nodeOpenTelemetryLoader: registerNodeOpenTelemetryLoader,
							assetPrefix: nextConfig?.assetPrefix,
							crossOrigin: nextConfig?.crossOrigin,
							skipProxyUrlNormalize: nextConfig?.skipProxyUrlNormalize,
							skipTrailingSlashRedirect: nextConfig?.skipTrailingSlashRedirect,
							expireTime: nextConfig?.expireTime,
							reactMaxHeadersLength: nextConfig?.reactMaxHeadersLength,
							cacheMaxMemorySize: nextConfig?.cacheMaxMemorySize,
							inlineCss: nextConfig?.inlineCss,
							globalNotFound: nextConfig?.globalNotFound,
							cacheComponents: nextConfig?.cacheComponents,
							readMdxEsm: !nextConfig?.cacheComponents && pageExtensionsIncludeMdx(nextConfig?.pageExtensions ?? []) ? await loadMdxEsmReader(root) : null,
							prefetchInlining: nextConfig?.prefetchInlining,
							hasServerActions,
							actionOwners: this.environment.config.command === "build" ? void 0 : null,
							i18n: nextConfig?.i18n,
							imageConfig: {
								deviceSizes: nextConfig?.images?.deviceSizes,
								imageSizes: nextConfig?.images?.imageSizes,
								qualities: nextConfig?.images?.qualities,
								localPatterns: nextConfig?.images?.localPatterns,
								dangerouslyAllowSVG: nextConfig?.images?.dangerouslyAllowSVG,
								dangerouslyAllowLocalIP: nextConfig?.images?.dangerouslyAllowLocalIP,
								contentDispositionType: nextConfig?.images?.contentDispositionType,
								contentSecurityPolicy: nextConfig?.images?.contentSecurityPolicy,
								minimumCacheTTL: nextConfig?.images?.minimumCacheTTL,
								maximumResponseBody: nextConfig?.images?.maximumResponseBody
							},
							hasPagesDir,
							publicFiles: isServeCommand && devPublicFileRoutes ? [...devPublicFileRoutes].sort() : scanPublicFileRoutes(root, this.environment.config.publicDir === "" ? false : this.environment.config.publicDir),
							globalNotFoundPath,
							appNotFoundPath,
							draftModeSecret,
							prerenderSecret,
							devForwardedMiddlewareContextKey: isServeCommand && this.environment.config.consumer === "server" ? devForwardedMiddlewareContextKey : void 0
						}, instrumentationPath);
					}
					if (id === RESOLVED_NEXT_IMAGE_RSC) return [
						`export { getImageProps, imageOptimizationUrl } from "vinext/shims/image-props";`,
						`export { default } from "vinext/shims/image";`,
						""
					].join("\n");
					if (id === RESOLVED_ROOT_PARAMS) return generateRootParamsModule((hasAppDir ? await appRouter(appDir, nextConfig?.pageExtensions, fileMatcher) : []).flatMap((route) => route.rootParamNames ?? []));
					if (id === RESOLVED_CACHE_ADAPTERS) return generateCacheAdaptersModule(options.cache);
					if (id === RESOLVED_CDN_CACHE_ADAPTER) return generateCdnCacheAdapterModule(options.cache);
					if (id === RESOLVED_IMAGE_ADAPTERS) return generateImageAdaptersModule(options.images);
					if (id === RESOLVED_APP_SSR_ENTRY && hasAppDir) {
						recordServerEntryLoad(this.environment?.name, id);
						return generateSsrEntry(hasPagesDir, nitroPublicFiles ? NITRO_PUBLIC_FILES_ENTRY : null);
					}
					if (id === RESOLVED_APP_BROWSER_ENTRY && hasAppDir) {
						const graph = await appRouteGraph(appDir, nextConfig?.pageExtensions, fileMatcher);
						const pagesPrefetchRoutes = hasPagesDir ? (await pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher)).map((route) => ({
							canPrefetchLoadingShell: false,
							isDynamic: route.isDynamic,
							patternParts: [...route.patternParts]
						})) : [];
						const classifyDynamicRoutes = this.environment.config.command === "build" && !nextConfig?.cacheComponents;
						const readMdxEsm = classifyDynamicRoutes && pageExtensionsIncludeMdx(nextConfig?.pageExtensions ?? []) ? await loadMdxEsmReader(root) : null;
						return generateBrowserEntry(graph.routes, pagesPrefetchRoutes, nextConfig.rewrites, nextConfig.i18n?.locales, classifyDynamicRoutes ? {
							route: (route) => isAppPageRouteRenderedDynamically(route, readMdxEsm),
							intercept: (intercept, layoutPaths) => isAppInterceptRenderedDynamically(intercept, layoutPaths, readMdxEsm)
						} : void 0);
					}
					if (id === RESOLVED_APP_ROUTE_MANIFEST && hasAppDir) {
						const graph = await appRouteGraph(appDir, nextConfig?.pageExtensions, fileMatcher);
						return generateBrowserRouteManifestModule(graph.routeManifest);
					}
					if (id === RESOLVED_APP_CAPABILITIES && hasAppDir) {
						const hasServerActions = await resolveHasServerActions(this.environment.config);
						return `
export const hasServerActions = ${JSON.stringify(hasServerActions)};
export const loadServerActionClient = ${hasServerActions ? `() => import(${JSON.stringify(_appBrowserServerActionClientPath)})` : "null"};
`;
					}
					if (id.startsWith("\0virtual:vinext-google-fonts?")) return generateGoogleFontsVirtualModule(id, _fontGoogleShimPath);
				}
			}
		},
		{
			name: "vinext:cloudflare-react-dom-edge",
			enforce: "pre",
			resolveId: {
				filter: { id: /^react-dom\/(?:server|static)$/ },
				handler(id, importer, options) {
					if (!hasCloudflarePlugin || this.environment?.config.consumer !== "server" || this.environment.name === "rsc") return;
					return this.resolve(`${id}.edge`, importer, {
						...options,
						skipSelf: true
					});
				}
			}
		},
		{
			name: "vinext:cloudflare-framework-tracing",
			transform: {
				filter: { id: /(?:app|pages)-router-entry\.[cm]?[jt]s(?:\?|$)/ },
				handler(code, id) {
					if (!hasCloudflarePlugin) return null;
					const cleanId = toSlash(stripViteModuleQuery(id));
					if (!WORKER_ROUTER_ENTRIES.has(cleanId)) return null;
					return {
						code: `import "vinext/internal/server/cloudflare-workers-tracing";\n${code}`,
						map: null
					};
				}
			}
		},
		{
			name: "vinext:pages-client-assets-resolver",
			sharedDuringBuild: true,
			resolveId: {
				filter: { id: /virtual:vinext-pages-client-assets$/ },
				handler(id) {
					const cleanId = toSlash(id.startsWith("\0") ? id.slice(1) : id);
					if (cleanId !== VIRTUAL_PAGES_CLIENT_ASSETS && !cleanId.endsWith("/" + VIRTUAL_PAGES_CLIENT_ASSETS)) return;
					if (this.environment?.config.command !== "build") return RESOLVED_PAGES_CLIENT_ASSETS;
					const buildRoot = this.environment.config.root ?? process.cwd();
					const environmentOutDir = path.resolve(buildRoot, this.environment.config.build.outDir);
					const sidecarDir = resolvePagesClientAssetsOutputDir(this.environment.name, environmentOutDir);
					pagesClientAssetsExternalTargets.set(this.environment.name, /* @__PURE__ */ new Map([[VIRTUAL_PAGES_CLIENT_ASSETS, path.relative(environmentOutDir, path.join(sidecarDir, PAGES_CLIENT_ASSETS_MODULE))]]));
					pagesClientAssetsOutputDirs.add(sidecarDir);
					return {
						id: VIRTUAL_PAGES_CLIENT_ASSETS,
						external: true
					};
				}
			},
			renderChunk(code, chunk) {
				const targets = pagesClientAssetsExternalTargets.get(this.environment.name);
				if (!targets) return null;
				return rewriteOutputRootExternals(code, chunk.fileName, targets);
			},
			outputOptions(output) {
				const environment = this.environment;
				if (!selectedMultiStageOutput || !environment || !isMultiStageServerEnvironment(environment)) return;
				const buildRoot = environment.config.root ?? process.cwd();
				const outputDir = path.resolve(buildRoot, output.dir ?? environment.config.build.outDir);
				pagesClientAssetsOutputDirs.add(resolvePagesClientAssetsOutputDir(environment.name, outputDir));
			}
		},
		{
			name: "vinext:css-url-assets-mark",
			enforce: "pre",
			apply: "build",
			transform: {
				filter: {
					id: /\.(?:css|scss|sass|less|styl|stylus)(?:\?|$)/i,
					code: "url("
				},
				handler(code, id) {
					const marked = markCssUrlAssetReferences(code, id);
					if (marked === null) return null;
					return {
						code: marked,
						map: null
					};
				}
			}
		},
		{
			name: "vinext:multi-stage-host-entry",
			transform: {
				filter: { id: /virtual:|\.[cm]?[jt]sx?(?:\?|$)/ },
				handler(code, id) {
					const environment = this.environment;
					if (!isServeCommand && (!environment || !isMultiStageServerEnvironment(environment))) return null;
					const transformed = matchedMultiStageOutput?.transformHostEntry?.({
						code,
						id
					});
					return transformed == null ? null : {
						code: transformed,
						map: null
					};
				}
			}
		},
		{
			name: "vinext:multi-stage-server-output",
			apply: "build",
			buildStart() {
				const entries = selectedMultiStageOutput?.entries;
				const environment = this.environment;
				if (!entries || !environment || !isMultiStageServerEnvironment(environment)) return;
				for (const [name, id] of [["vinext-request-stage", entries.request], ["vinext-response-stage", entries.response]]) this.emitFile({
					id,
					name,
					preserveSignature: "strict",
					type: "chunk"
				});
			},
			outputOptions(output) {
				const environment = this.environment;
				if (!selectedMultiStageOutput || !environment || !isMultiStageServerEnvironment(environment)) return;
				if (output.format !== void 0 && output.format !== "es" && output.format !== "esm" && output.format !== "module") throw new Error(`[vinext] Multi-stage output requires an ES module format; ${JSON.stringify(output.format)} cannot represent independently deployable request and response entries.`);
				return {
					...output,
					chunkFileNames: createMultiStageChunkFileNames(resolveAssetsDir(nextConfig.assetPrefix ?? ""), output.chunkFileNames),
					codeSplitting: createMultiStageCodeSplittingConfig(output.codeSplitting)
				};
			}
		},
		{
			name: "vinext:css-url-assets-defaults",
			apply: "build",
			configEnvironment(name, config) {
				if (name === "client") {
					const output = getBuildBundlerOptions(config.build)?.output;
					const fileNameDefaults = clientOutputFileNamesAssetsDir ? createClientOutputFileNameDefaults(output, clientOutputFileNamesAssetsDir) : null;
					if (clientOutputFileNamesAssetsDir) {
						const unsupported = findUnsupportedClientOutputFileNames(output, clientOutputFileNamesAssetsDir);
						if (unsupported.length > 0) console.warn(`[vinext] Client output file names should stay under "${clientOutputFileNamesAssetsDir}/", include [hash], emit ".js" chunks and start asset basenames with "[name]." or "[name]-" and end them with [extname] so asset URLs, immutable caching, content types, CSS url() assets and script tags keep working: ` + unsupported.join("; "));
					}
					return { build: {
						assetsInlineLimit: clientAssetsInlineLimit,
						...fileNameDefaults && Object.keys(fileNameDefaults).length > 0 ? withBuildBundlerOptions({ output: fileNameDefaults }) : {}
					} };
				}
				const plainPagesSsrAssetsDir = name === "ssr" ? plainPagesSsrFileNamesAssetsDir : null;
				const isCloudflarePagesServer = hasCloudflarePlugin && !hasAppDir;
				if (!(hasAppDir && (name === "rsc" || name === "ssr")) && !plainPagesSsrAssetsDir && !isCloudflarePagesServer) return null;
				const output = getBuildBundlerOptions(config.build)?.output;
				if (Array.isArray(output)) return null;
				const ownFileNames = environmentFileNames[name] ?? {};
				const inheritsTopLevel = (key) => ownFileNames[key] === void 0 && topLevelFileNames[key] !== void 0 && output?.[key] === topLevelFileNames[key];
				const clientAssetFileNames = environmentFileNames.client?.assetFileNames;
				const serverAssetFileNames = ownFileNames.assetFileNames === void 0 && clientAssetFileNames !== void 0 ? clientAssetFileNames : output?.assetFileNames === void 0 ? createClientAssetFileNames(resolveAssetsDir(nextConfig.assetPrefix ?? "")) : void 0;
				if (isCloudflarePagesServer) return serverAssetFileNames === void 0 ? null : { build: withBuildBundlerOptions({ output: { assetFileNames: serverAssetFileNames } }) };
				const serverChunkFileNames = output?.chunkFileNames === void 0 || inheritsTopLevel("chunkFileNames") ? plainPagesSsrAssetsDir ? `${plainPagesSsrAssetsDir}/chunks/[name]-[hash].js` : output?.chunkFileNames === void 0 ? void 0 : `${config.build?.assetsDir ?? "assets"}/[name]-[hash].js` : void 0;
				const serverFileNameDefaults = {
					...serverAssetFileNames !== void 0 ? { assetFileNames: serverAssetFileNames } : {},
					...serverChunkFileNames !== void 0 ? { chunkFileNames: serverChunkFileNames } : {},
					...inheritsTopLevel("entryFileNames") ? { entryFileNames: "[name].js" } : {}
				};
				if (Object.keys(serverFileNameDefaults).length === 0) return null;
				return { build: { ...withBuildBundlerOptions({ output: serverFileNameDefaults }) } };
			}
		},
		{
			name: "vinext:server-minify-defaults",
			apply: "build",
			configEnvironment(name, config) {
				if (name === "client") return null;
				if (config.build?.minify !== void 0) return null;
				return { build: { minify: true } };
			}
		},
		{
			name: "vinext:server-conditions",
			enforce: "post",
			configEnvironment(name, config) {
				if (name !== "rsc" && name !== "ssr") return null;
				if (config.resolve?.conditions?.includes("browser")) config.resolve.conditions = config.resolve.conditions.filter((condition) => condition !== "browser");
				const optimizerConditions = config.optimizeDeps?.rolldownOptions?.resolve?.conditionNames;
				if (optimizerConditions?.includes("browser")) config.optimizeDeps.rolldownOptions.resolve.conditionNames = optimizerConditions.filter((condition) => condition !== "browser");
				return null;
			}
		},
		{
			name: "vinext:cacheability-manifest-asset",
			apply: "build",
			renderChunk(code, chunk) {
				return rewriteOutputRootExternals(code, chunk.fileName, OUTPUT_ROOT_SERVER_EXTERNALS);
			},
			generateBundle() {
				if (!(hasAppDir ? this.environment?.name === "rsc" : this.environment !== void 0 && isServerEnvironment(this.environment))) return;
				this.emitFile({
					type: "asset",
					fileName: CACHEABILITY_MANIFEST_MODULE,
					source: "export default null;\n"
				});
				if (hasAppDir) {
					this.emitFile({
						type: "asset",
						fileName: CACHEABILITY_REQUEST_PROJECTION_MODULE,
						source: "export default null;\n"
					});
					this.emitFile({
						type: "asset",
						fileName: PREGENERATED_CONCRETE_PATHS_MODULE,
						source: "delete globalThis.__VINEXT_PREGENERATED_CONCRETE_PATHS;\n"
					});
				}
			}
		},
		{
			name: "vinext:css-url-assets-restore",
			enforce: "post",
			apply: "build",
			generateBundle(_options, bundle) {
				restoreDedupedCssAssetReferences(bundle, (asset) => {
					this.emitFile({
						type: "asset",
						fileName: asset.fileName,
						source: asset.source
					});
				});
			}
		},
		{
			name: "vinext:client-entry-manifest",
			apply: "build",
			generateBundle: {
				order: "post",
				handler(_options, bundle) {
					if (this.environment?.name !== "client") return;
					const manifest = {};
					const appBrowserRuntimeModule = toSlash(resolveRuntimeEntryModule("app-browser-entry"));
					for (const chunk of Object.values(bundle)) {
						if (chunk.type !== "chunk") continue;
						if (chunk.isDynamicEntry && isVirtualEntryFacade(chunk.facadeModuleId, VIRTUAL_APP_ROUTE_MANIFEST)) manifest.appRouteManifest = chunk.fileName;
						if (chunk.moduleIds.some((id) => toSlash(id) === appBrowserRuntimeModule)) manifest.appBrowserRuntime = chunk.fileName;
						if (!chunk.isEntry) continue;
						if (isVirtualEntryFacade(chunk.facadeModuleId, VIRTUAL_CLIENT_ENTRY)) manifest.pagesClientEntry = chunk.fileName;
						else if (isVirtualEntryFacade(chunk.facadeModuleId, VIRTUAL_APP_BROWSER_ENTRY)) manifest.appBrowserEntry = chunk.fileName;
					}
					if (clientReferenceModules) {
						const appBrowserEntry = manifest.appBrowserEntry ? bundle[manifest.appBrowserEntry] : void 0;
						manifest.appClientReferenceChunks = collectClientReferenceChunks(bundle, clientReferenceModules, appBrowserEntry?.type === "chunk" ? appBrowserEntry : void 0, this.environment.config.build.modulePreload);
						const sources = collectClientReferenceSources(bundle, (moduleId) => this.getModuleInfo(moduleId)?.importedIds, this.environment.config.root);
						if (sources) this.emitFile({
							type: "asset",
							fileName: VINEXT_CLIENT_REFERENCE_SOURCES,
							source: JSON.stringify(sources, null, 2) + "\n"
						});
					}
					if (!manifest.pagesClientEntry && !manifest.appBrowserEntry) return;
					this.emitFile({
						type: "asset",
						fileName: VINEXT_CLIENT_ENTRY_MANIFEST,
						source: JSON.stringify(manifest, null, 2) + "\n"
					});
				}
			}
		},
		createClientCompileHintsPlugin((id) => isVirtualEntryFacade(id, VIRTUAL_APP_BROWSER_ENTRY) || isVirtualEntryFacade(id, VIRTUAL_CLIENT_ENTRY)),
		asyncHooksStubPlugin,
		createInstrumentationClientTransformPlugin(() => instrumentationClientPath, () => nextConfig.instrumentationClientRouteManifest),
		createInstrumentationServerTransformPlugin(() => instrumentationPath, () => nextConfig.instrumentationServerValueInjections),
		createNextIntlCatalogPlugin(() => root, () => nextConfig.nextIntlCatalogLoader),
		{
			name: "vinext:instrumentation-client-inject",
			enforce: "pre",
			resolveId: {
				filter: { id: /^private-next-instrumentation-client$/ },
				handler(id) {
					if (id !== VIRTUAL_INSTRUMENTATION_CLIENT) return null;
					return clientInjectModule !== null ? RESOLVED_INSTRUMENTATION_CLIENT : null;
				}
			},
			load: {
				filter: { id: /private-next-instrumentation-client\.mjs$/ },
				handler(id) {
					if (id !== RESOLVED_INSTRUMENTATION_CLIENT) return null;
					return clientInjectModule;
				}
			}
		},
		...options.experimental?.clientReferenceDedup ? [clientReferenceDedupPlugin()] : [],
		mdxConfigProxyPlugin,
		createCssModuleImportCompatibilityPlugin({ compiledMdx: true }),
		{
			name: "vinext:react-canary",
			enforce: "pre",
			resolveId: {
				filter: { id: /^virtual:vinext-react-canary$/ },
				handler(id) {
					if (id === "virtual:vinext-react-canary") return "\0virtual:vinext-react-canary";
				}
			},
			load: {
				filter: { id: /^\u0000virtual:vinext-react-canary$/ },
				handler(id) {
					if (id === "\0virtual:vinext-react-canary") return [
						`export * from "react";`,
						`export { default } from "react";`,
						`import * as _React from "react";`,
						`export const ViewTransition = _React.ViewTransition || function ViewTransition({ children }) { return children; };`,
						`export const addTransitionType = _React.addTransitionType || function addTransitionType() {};`
					].join("\n");
				}
			},
			transform: {
				filter: {
					id: {
						include: /\.(tsx?|jsx?|mjs)$/,
						exclude: [/node_modules/, VIRTUAL_MODULE_ID_RE]
					},
					code: /import\s*\{[^}]*(ViewTransition|addTransitionType)[^}]*\}\s*from\s*['"]react['"]/
				},
				handler(code) {
					return {
						code: code.replace(/from\s*['"]react['"]/g, "from \"virtual:vinext-react-canary\""),
						map: null
					};
				}
			}
		},
		{
			name: "vinext:pages-router",
			// @vitejs/plugin-react to handle normal module updates. Next.js preserves
			hotUpdate: {
				order: "post",
				handler(options) {
					if (!hasPagesDir) return;
					const isPagesAppFile = (filePath) => {
						const relativePath = path.relative(pagesDir, filePath);
						return !relativePath.includes("/") && relativePath.startsWith("_app.") && fileMatcher.extensionRegex.test(filePath);
					};
					const isPotentialPagesAssetGraphScript = (filePath) => {
						const cleanPath = stripViteModuleQuery(filePath);
						if (!path.isAbsolute(cleanPath)) return false;
						if (!isScriptModuleId(cleanPath) || cleanPath.endsWith(".d.ts")) return false;
						const relativeRootPath = path.relative(root, cleanPath);
						if (relativeRootPath.startsWith("..") || path.isAbsolute(relativeRootPath)) return false;
						if (relativeRootPath.includes("/node_modules/") || relativeRootPath.startsWith("node_modules/")) return false;
						const relativeAppPath = path.relative(appDir, cleanPath);
						return relativeAppPath.startsWith("..") || path.isAbsolute(relativeAppPath);
					};
					const pagesAppChanged = isPagesAppFile(options.file);
					const pagesAssetGraphScriptChanged = isPotentialPagesAssetGraphScript(options.file);
					if (pagesAppChanged || STYLESHEET_FILE_RE.test(options.file) || pagesAssetGraphScriptChanged) for (const env of Object.values(options.server.environments)) {
						const mod = env.moduleGraph.getModuleById(RESOLVED_PAGES_CLIENT_ASSETS);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
					if (this.environment?.name === "ssr" && pagesAssetGraphScriptChanged) {
						for (const mod of options.modules) this.environment.moduleGraph.invalidateModule(mod, /* @__PURE__ */ new Set(), options.timestamp, true);
						return [];
					}
				}
			},
			configureServer(server) {
				installSocketErrorBackstop({ runningServer: true });
				devPagesModuleDependencyStores.clear();
				const devBuildId = nextConfig?.buildId ?? process.env.__VINEXT_BUILD_ID ?? "development";
				server.middlewares.use((req, _res, next) => {
					req.__vinextOriginalEncodedUrl ??= req.url;
					removeForwardedMiddlewareContext(req);
					next();
				});
				const pageExtensions = fileMatcher.extensionRegex;
				let pagesRunner = null;
				const getTrustedDevRevalidateOrigin = () => {
					const resolved = server.resolvedUrls?.local[0];
					if (resolved) try {
						return new URL(resolved).origin;
					} catch {}
					const address = server.httpServer?.address();
					return `http://localhost:${typeof address === "object" && address ? address.port : server.config.server.port}`;
				};
				let cachedSSRHandler = null;
				const devPageRouteDataKinds = /* @__PURE__ */ new Map();
				function classifyDevPageFile(filePath) {
					const cached = devPageRouteDataKinds.get(filePath);
					if (cached) return cached;
					let dataKind = "none";
					try {
						const source = fs.readFileSync(filePath, "utf8");
						dataKind = hasExportedName(source, "getStaticProps") ? "static" : hasExportedName(source, "getServerSideProps") ? "server" : "none";
					} catch {}
					devPageRouteDataKinds.set(filePath, dataKind);
					return dataKind;
				}
				function getPagesRunner() {
					if (!pagesRunner) {
						const env = server.environments["ssr"] ?? Object.values(server.environments).find((e) => e !== server.environments["rsc"]) ?? Object.values(server.environments)[0];
						pagesRunner = createDirectRunner(env);
					}
					return pagesRunner;
				}
				/**
				* Invalidate the virtual RSC entry module in Vite's module graph.
				*
				* The App Router route table is baked into the virtual RSC entry
				* at generation time. When routes are added or removed, clearing
				* the route cache alone is not enough: the virtual module must
				* also be invalidated so Vite re-calls the load() hook to
				* regenerate the entry with the updated route table.
				*/
				function invalidateRscEntryModule() {
					const rscEnv = server.environments["rsc"];
					if (!rscEnv) return;
					const mod = rscEnv.moduleGraph.getModuleById(RESOLVED_RSC_ENTRY);
					if (mod) {
						rscEnv.moduleGraph.invalidateModule(mod);
						rscEnv.hot.send({ type: "full-reload" });
					}
				}
				function invalidateRootParamsModule() {
					for (const env of Object.values(server.environments)) {
						const mod = env.moduleGraph.getModuleById(RESOLVED_ROOT_PARAMS);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
				}
				function invalidateHybridClientEntries() {
					if (!hasAppDir || !hasPagesDir) return;
					for (const env of Object.values(server.environments)) for (const id of [RESOLVED_CLIENT_ENTRY, RESOLVED_APP_BROWSER_ENTRY]) {
						const mod = env.moduleGraph.getModuleById(id);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
					server.ws.send({ type: "full-reload" });
				}
				function invalidatePagesServerEntry() {
					for (const env of Object.values(server.environments)) {
						const mod = env.moduleGraph.getModuleById(RESOLVED_SERVER_ENTRY);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
					pagesRunner?.clearCache();
				}
				function invalidatePagesModuleDependencies(filePath, event) {
					if (devPagesModuleDependencyStores.size === 0) return;
					if (path.basename(filePath) === "tsconfig.json") {
						devPagesModuleDependencyStores.clear();
						return;
					}
					const files = /* @__PURE__ */ new Set([
						toSlash(filePath),
						canonicalizeFilePath(filePath),
						path.join(canonicalizeFilePath(path.dirname(filePath)), path.basename(filePath))
					]);
					const unmappedDelete = event === "delete" && (isScriptModuleId(filePath) || isStylesheetSpecifier(filePath));
					for (const store of devPagesModuleDependencyStores.values()) if (!store.invalidate([...files], event) && unmappedDelete) store.clear();
				}
				function invalidatePagesClientAssetsModule() {
					for (const env of Object.values(server.environments)) {
						const mod = env.moduleGraph.getModuleById(RESOLVED_PAGES_CLIENT_ASSETS);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
					pagesRunner?.clearCache();
				}
				function invalidatePagesHydrationProxies() {
					const graph = server.environments.client?.moduleGraph;
					if (!graph) return;
					for (const mod of graph.idToModuleMap.values()) if (mod.id?.includes("?html-proxy&index=")) graph.invalidateModule(mod);
				}
				function invalidateAppRouteManifestModule() {
					for (const env of Object.values(server.environments)) {
						const mod = env.moduleGraph.getModuleById(RESOLVED_APP_ROUTE_MANIFEST);
						if (mod) env.moduleGraph.invalidateModule(mod);
					}
				}
				function invalidateAppRoutingModules() {
					invalidateAppRouteCache();
					invalidateMetadataFileCache();
					invalidateRscEntryModule();
					invalidateRootParamsModule();
					invalidateAppRouteManifestModule();
				}
				let hybridRouteValidation = Promise.resolve();
				let hybridRouteValidationError = null;
				function sendHybridRouteValidationError(error) {
					server.ws.send({
						type: "error",
						err: {
							message: error.message,
							stack: error.stack ?? error.message
						}
					});
				}
				server.ws.on("connection", () => {
					if (hybridRouteValidationError) sendHybridRouteValidationError(hybridRouteValidationError);
				});
				function revalidateHybridRoutes() {
					if (!hasAppDir || !hasPagesDir) return;
					hybridRouteValidation = hybridRouteValidation.catch(() => {}).then(async () => {
						const [appRoutes, pageRoutes, apiRoutes] = await Promise.all([
							appRouter(appDir, nextConfig?.pageExtensions, fileMatcher),
							pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher),
							apiRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher)
						]);
						validateHybridRouteConflicts([...pageRoutes, ...apiRoutes].map((route) => ({
							...route,
							sourcePath: path.relative(root, route.filePath)
						})), appRoutes.filter((route) => route.pagePath !== null || route.routePath !== null).map((route) => ({
							...route,
							sourcePath: path.relative(root, route.pagePath ?? route.routePath)
						})));
						if (hybridRouteValidationError) {
							hybridRouteValidationError = null;
							server.ws.send({ type: "full-reload" });
						}
					}).catch((error) => {
						const err = error instanceof Error ? error : new Error(String(error));
						hybridRouteValidationError = err;
						sendHybridRouteValidationError(err);
					});
				}
				let appRouteTypeGeneration = null;
				let appRouteTypeGenerationPending = false;
				function isPagesAppFile(filePath) {
					const relativePath = path.relative(pagesDir, filePath);
					return !relativePath.includes("/") && relativePath.startsWith("_app.") && fileMatcher.extensionRegex.test(filePath);
				}
				function isPotentialPagesAssetGraphScript(filePath) {
					const cleanPath = stripViteModuleQuery(filePath);
					if (!path.isAbsolute(cleanPath)) return false;
					if (!isScriptModuleId(cleanPath) || cleanPath.endsWith(".d.ts")) return false;
					const relativeRootPath = path.relative(root, cleanPath);
					if (relativeRootPath.startsWith("..") || path.isAbsolute(relativeRootPath)) return false;
					if (relativeRootPath.includes("/node_modules/") || relativeRootPath.startsWith("node_modules/")) return false;
					const relativeAppPath = path.relative(appDir, cleanPath);
					return relativeAppPath.startsWith("..") || path.isAbsolute(relativeAppPath);
				}
				function warnRouteTypeGenerationFailure(error) {
					server.config.logger.warn(`[vinext] Failed to regenerate route types: ${error instanceof Error ? error.message : String(error)}`);
				}
				async function drainAppRouteTypeGeneration() {
					while (appRouteTypeGenerationPending) {
						appRouteTypeGenerationPending = false;
						try {
							await writeRouteTypes();
						} catch (error) {
							warnRouteTypeGenerationFailure(error);
						}
					}
				}
				function regenerateAppRouteTypes() {
					appRouteTypeGenerationPending = true;
					if (appRouteTypeGeneration) return;
					appRouteTypeGeneration = drainAppRouteTypeGeneration().finally(() => {
						appRouteTypeGeneration = null;
						if (appRouteTypeGenerationPending) regenerateAppRouteTypes();
					});
				}
				regenerateAppRouteTypes();
				revalidateHybridRoutes();
				server.httpServer?.on("connection", (socket) => {
					socket.on("error", () => {});
				});
				const configuredPublicDir = server.config.publicDir === "" ? false : server.config.publicDir;
				const devPublicDir = configuredPublicDir === false ? null : path.resolve(toSlash(server.config.root), toSlash(configuredPublicDir));
				devPublicFileRoutes = new Set(scanPublicFileRoutes(root, configuredPublicDir));
				const publicRoutesForFile = (filePath) => {
					if (devPublicDir === null) return null;
					const cleanPath = toSlash(stripViteModuleQuery(filePath));
					const relativePath = path.relative(devPublicDir, cleanPath);
					if (relativePath === "" || relativePath.startsWith("../") || path.isAbsolute(relativePath)) return null;
					return [publicFileRouteKey(`/${relativePath}`)];
				};
				const updatePublicFileRoute = (filePath, present) => {
					const routes = publicRoutesForFile(filePath);
					if (routes === null || devPublicFileRoutes === null) return;
					let changed = false;
					for (const route of routes) {
						if (!(present ? !devPublicFileRoutes.has(route) : devPublicFileRoutes.has(route))) continue;
						changed = true;
						if (present) devPublicFileRoutes.add(route);
						else devPublicFileRoutes.delete(route);
					}
					if (!changed) return;
					if (hasAppDir) invalidateRscEntryModule();
					if (hasCloudflarePlugin && hasPagesDir && !hasAppDir) invalidatePagesServerEntry();
				};
				function invalidatePagesMiddlewareMatcher(filePath) {
					if (!hasPagesDir || !middlewarePath || toSlash(filePath) !== middlewarePath) return;
					cachedSSRHandler = null;
					server.ws.send({ type: "full-reload" });
				}
				server.watcher.on("add", (filePath) => {
					invalidatePagesModuleDependencies(filePath, "create");
					invalidatePagesMiddlewareMatcher(filePath);
					updatePublicFileRoute(filePath, true);
					let routeChanged = false;
					const pagesAppChanged = isPagesAppFile(filePath);
					const pagesAssetGraphScriptChanged = isPotentialPagesAssetGraphScript(filePath);
					if (hasPagesDir && (pagesAppChanged || STYLESHEET_FILE_RE.test(filePath) || pagesAssetGraphScriptChanged)) invalidatePagesClientAssetsModule();
					if (hasPagesDir && toSlash(filePath).startsWith(pagesDir) && pageExtensions.test(filePath)) {
						devPageRouteDataKinds.delete(toSlash(filePath));
						invalidateRouteCache(pagesDir);
						routeChanged = true;
					}
					if (hasAppDir && shouldInvalidateAppRouteFile(appDir, filePath, fileMatcher)) {
						invalidateAppRoutingModules();
						regenerateAppRouteTypes();
						routeChanged = true;
					}
					if (routeChanged) {
						invalidatePagesServerEntry();
						if (hasPagesDir) invalidatePagesHydrationProxies();
						if (!hasAppDir) server.ws.send({ type: "full-reload" });
						invalidateHybridClientEntries();
						revalidateHybridRoutes();
					}
				});
				server.watcher.on("change", (filePath) => {
					invalidatePagesModuleDependencies(filePath, "update");
					invalidatePagesMiddlewareMatcher(filePath);
					if (hasPagesDir && toSlash(filePath).startsWith(pagesDir) && pageExtensions.test(filePath)) {
						const pageFile = toSlash(filePath);
						const previousKind = devPageRouteDataKinds.get(pageFile);
						devPageRouteDataKinds.delete(pageFile);
						if (previousKind !== void 0 && previousKind !== classifyDevPageFile(pageFile)) {
							cachedSSRHandler = null;
							invalidatePagesHydrationProxies();
							server.ws.send({ type: "full-reload" });
						}
					}
					const pagesAppChanged = isPagesAppFile(filePath);
					const pagesAssetGraphScriptChanged = isPotentialPagesAssetGraphScript(filePath);
					if (hasPagesDir && (pagesAppChanged || STYLESHEET_FILE_RE.test(filePath) || pagesAssetGraphScriptChanged)) invalidatePagesClientAssetsModule();
				});
				server.watcher.on("unlink", (filePath) => {
					invalidatePagesModuleDependencies(filePath, "delete");
					invalidatePagesMiddlewareMatcher(filePath);
					updatePublicFileRoute(filePath, false);
					let routeChanged = false;
					const pagesAppChanged = isPagesAppFile(filePath);
					const pagesAssetGraphScriptChanged = isPotentialPagesAssetGraphScript(filePath);
					if (hasPagesDir && (pagesAppChanged || STYLESHEET_FILE_RE.test(filePath) || pagesAssetGraphScriptChanged)) invalidatePagesClientAssetsModule();
					if (hasPagesDir && toSlash(filePath).startsWith(pagesDir) && pageExtensions.test(filePath)) {
						devPageRouteDataKinds.delete(toSlash(filePath));
						invalidateRouteCache(pagesDir);
						routeChanged = true;
					}
					if (hasAppDir && shouldInvalidateAppRouteFile(appDir, filePath, fileMatcher)) {
						invalidateAppRoutingModules();
						regenerateAppRouteTypes();
						routeChanged = true;
					}
					if (routeChanged) {
						invalidatePagesServerEntry();
						if (hasPagesDir) invalidatePagesHydrationProxies();
						if (!hasAppDir) server.ws.send({ type: "full-reload" });
						invalidateHybridClientEntries();
						revalidateHybridRoutes();
					}
				});
				let handlePagesMiddleware = null;
				const isExistingDevPublicFile = (requestPathname) => devPublicFileRoutes?.has(requestPathname) === true;
				const isUnsupportedDevPublicRequest = (req, pathnameState = "pre-base") => {
					if (req.method === "GET" || req.method === "HEAD") return false;
					let pathname;
					try {
						pathname = normalizePathnameForRouteMatchStrict(new URL(req.url ?? "/", "http://vinext.invalid").pathname);
					} catch {
						return false;
					}
					const basePath = nextConfig?.basePath ?? "";
					if (pathnameState === "pre-base" && basePath) {
						if (!hasBasePath(pathname, basePath)) return false;
						pathname = stripBasePath(pathname, basePath);
					}
					return isExistingDevPublicFile(pathname);
				};
				server.middlewares.use((req, res, next) => {
					if (!sendRepeatedSlashRedirect(req.url ?? "/", res)) next();
				});
				server.middlewares.use((req, _res, next) => {
					try {
						assertNoPublicNextRequestConflict({
							root: server.config.root,
							publicDir: server.config.publicDir === "" ? null : server.config.publicDir,
							basePath: nextConfig.basePath ?? "",
							requestUrl: req.url ?? "/"
						});
						next();
					} catch (error) {
						next(error);
					}
				});
				server.middlewares.use((req, res, next) => {
					if (!hasPagesDir || !handlePagesMiddleware || !isUnsupportedDevPublicRequest(req)) return next();
					handlePagesMiddleware(req, res, next).catch(next);
				});
				installDevStackSourcemapMiddleware(server);
				return () => {
					const viteFilesystemMiddlewares = server.middlewares.stack.filter(({ handle }) => {
						const name = typeof handle === "function" ? handle.name : "";
						return name === "viteServePublicMiddleware" || name === "viteServeStaticMiddleware";
					}).map(({ handle }) => handle).filter((handle) => typeof handle === "function");
					if (hasAppDir && !hasPagesDir || hasCloudflarePlugin) {
						const publicMiddlewareEntry = server.middlewares.stack.find(({ handle }) => typeof handle === "function" && handle.name === "viteServePublicMiddleware");
						const viteServePublic = publicMiddlewareEntry?.handle;
						if (publicMiddlewareEntry && viteServePublic) {
							const vinextServePublicMiddleware = (req, res, next) => {
								if (isUnsupportedDevPublicRequest(req, "post-base")) return next();
								return viteServePublic(req, res, next);
							};
							publicMiddlewareEntry.handle = vinextServePublicMiddleware;
						}
					}
					const serveRewrittenViteFilesystemRoute = async (req, res, requestPathname, stagedHeaders) => {
						const originalUrl = req.url;
						const originalStatusCode = res.statusCode;
						const originalStatusMessage = res.statusMessage;
						const originalHeaders = res.getHeaders();
						req.url = requestPathname;
						for (const [key, value] of Object.entries(stagedHeaders)) res.setHeader(key, value);
						const restore = () => {
							req.url = originalUrl;
							res.statusCode = originalStatusCode;
							res.statusMessage = originalStatusMessage;
							for (const key of Object.keys(res.getHeaders())) res.removeHeader(key);
							for (const [key, value] of Object.entries(originalHeaders)) if (value !== void 0) res.setHeader(key, value);
						};
						try {
							for (const middleware of viteFilesystemMiddlewares) if (await new Promise((resolve, reject) => {
								let settled = false;
								const settle = (value, error) => {
									if (settled) return;
									settled = true;
									res.off("finish", onServed);
									res.off("close", onServed);
									if (error) reject(error);
									else resolve(value);
								};
								const onServed = () => settle("served");
								res.once("finish", onServed);
								res.once("close", onServed);
								middleware(req, res, (error) => settle("next", error));
								if (res.writableEnded) settle("served");
							}) === "served") {
								req.url = originalUrl;
								return true;
							}
						} catch (error) {
							restore();
							throw error;
						}
						restore();
						return false;
					};
					const pagesInstrumentationReady = (async () => {
						if (!instrumentationPath || hasAppDir && hasCloudflarePlugin) return;
						if (hasAppDir) {
							const environment = server.environments["rsc"];
							if (!isRunnableDevEnvironment(environment)) return;
							return runInstrumentation(environment.runner, instrumentationPath);
						} else return runInstrumentation(getPagesRunner(), instrumentationPath);
					})();
					pagesInstrumentationReady.catch(() => {});
					if (hasAppDir) server.middlewares.use((req, res, next) => {
						const url = req.url ?? "/";
						const [pathname] = url.split("?");
						if (url.startsWith("/@") || url.startsWith("/__vite") || url.startsWith("/node_modules") || url.includes(".") && !pathname.endsWith(".html")) return next();
						const _reqStart = now();
						const _reqWallStart = Date.now();
						let _compileMs;
						let _renderMs;
						function _parseTiming(raw) {
							const [handlerStart, inHandlerCompileMs, renderMs] = String(raw).split(",").map((v) => Number(v));
							if (!Number.isNaN(handlerStart) && !Number.isNaN(inHandlerCompileMs) && inHandlerCompileMs !== -1) _compileMs = Math.max(0, Math.round(handlerStart - _reqWallStart)) + inHandlerCompileMs;
							if (!Number.isNaN(renderMs) && renderMs !== -1) _renderMs = renderMs;
						}
						const _origSetHeader = res.setHeader.bind(res);
						res.setHeader = function(name, value) {
							if (name.toLowerCase() === "x-vinext-timing") {
								_parseTiming(value);
								return res;
							}
							return _origSetHeader(name, value);
						};
						const _origWriteHead = res.writeHead.bind(res);
						res.writeHead = function(statusCode, ...args) {
							let headers;
							const [reasonOrHeaders, maybeHeaders] = args;
							if (typeof reasonOrHeaders === "string") headers = maybeHeaders;
							else headers = reasonOrHeaders;
							if (headers && typeof headers === "object" && !Array.isArray(headers)) {
								const timingKey = Object.keys(headers).find((k) => k.toLowerCase() === VINEXT_TIMING_HEADER);
								if (timingKey) {
									_parseTiming(headers[timingKey]);
									delete headers[timingKey];
								}
							}
							return _origWriteHead(statusCode, ...args);
						};
						res.on("finish", () => {
							const totalMs = now() - _reqStart;
							const resolvedRenderMs = _renderMs !== void 0 ? _renderMs : _compileMs !== void 0 ? Math.max(0, Math.round(totalMs - _compileMs)) : void 0;
							logRequest({
								method: req.method ?? "GET",
								url,
								status: res.statusCode,
								totalMs,
								compileMs: _compileMs,
								renderMs: resolvedRenderMs
							});
						});
						next();
					});
					const handlePagesRequest = async (req, res, next) => {
						try {
							let url = req.url ?? "/";
							const originalRequestUrl = url;
							const blockReason = validateDevRequest({
								origin: req.headers.origin,
								host: req.headers.host,
								"x-forwarded-host": req.headers["x-forwarded-host"],
								"sec-fetch-site": req.headers["sec-fetch-site"],
								"sec-fetch-mode": req.headers["sec-fetch-mode"]
							}, nextConfig?.allowedDevOrigins);
							if (blockReason) {
								console.warn(`[vinext] Blocked dev request: ${blockReason} (${url})`);
								res.writeHead(403, { "Content-Type": "text/plain" });
								res.end("Forbidden");
								return;
							}
							let revalidationHostname = null;
							if (req.headers["x-vinext-revalidate-host"] !== void 0) {
								const revalidationHeaders = new Headers();
								for (const [name, value] of Object.entries(req.headers)) {
									if (value === void 0 || name.startsWith(":")) continue;
									revalidationHeaders.set(name, Array.isArray(value) ? value.join(", ") : value);
								}
								revalidationHostname = readTrustedRevalidationHostname(revalidationHeaders, nextConfig?.i18n);
							}
							removeRequestHeaders(req, STRIPPED_INTERNAL_REQUEST_HEADERS);
							const requestHost = revalidationHostname ?? ((Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host) || "localhost");
							const requestOrigin = `http://${requestHost}`;
							const getUrlHostname = (requestUrl) => new URL(requestUrl).hostname;
							const originalEncodedUrl = req.__vinextOriginalEncodedUrl ?? url;
							const originalEncodedPathname = originalEncodedUrl.split("?")[0];
							if (isOpenRedirectShaped(originalEncodedPathname)) {
								res.writeHead(404);
								res.end("This page could not be found");
								return;
							}
							const canonicalOriginalUrl = canonicalizeRequestUrlPathname(originalEncodedUrl);
							url = canonicalizeRequestUrlPathname(url);
							let middlewareUrl = canonicalOriginalUrl;
							let routeUrl = middlewareUrl;
							let pathname = url.split("?")[0];
							if (isOpenRedirectShaped(pathname)) {
								res.writeHead(404);
								res.end("This page could not be found");
								return;
							}
							pathname = pathname.replaceAll("\\", "/");
							try {
								pathname = normalizePath$1(normalizePathnameForRouteMatchStrict(pathname));
							} catch {
								res.writeHead(400);
								res.end("Bad Request");
								return;
							}
							if (urlParserCreatesPagesDataPath(pathname)) {
								res.writeHead(404);
								res.end("This page could not be found");
								return;
							}
							pathname = encodeUrlParserIgnoredCharacters(pathname);
							{
								const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
								url = pathname + qs;
							}
							const capturedMiddlewarePath = middlewarePath;
							const bp = nextConfig?.basePath ?? "";
							const viteBase = server.config.base;
							const viteBasePath = viteBase.startsWith("/") && viteBase !== "/" ? viteBase.replace(/\/+$/, "") : "";
							const routingBasePath = bp || viteBasePath;
							const viteStrippedBasePath = originalRequestUrl !== originalEncodedUrl;
							let originalUrlHadBasePath = false;
							if (routingBasePath) {
								if (!viteStrippedBasePath && hasBasePath(pathname, routingBasePath)) {
									const stripped = stripBasePath(pathname, routingBasePath);
									url = stripped + (url.includes("?") ? url.slice(url.indexOf("?")) : "");
									pathname = stripped;
								}
								const middlewarePathname = middlewareUrl.split("?")[0];
								if (hasBasePath(middlewarePathname, routingBasePath)) {
									originalUrlHadBasePath = true;
									const middlewareQs = middlewareUrl.includes("?") ? middlewareUrl.slice(middlewareUrl.indexOf("?")) : "";
									middlewareUrl = stripBasePath(middlewarePathname, routingBasePath) + middlewareQs;
								}
								const routePathname = routeUrl.split("?")[0];
								if (hasBasePath(routePathname, routingBasePath)) {
									const routeQs = routeUrl.includes("?") ? routeUrl.slice(routeUrl.indexOf("?")) : "";
									routeUrl = stripBasePath(routePathname, routingBasePath) + routeQs;
								}
							}
							let configMatchPathname = middlewareUrl.split("?")[0];
							if (nextConfig && !nextConfig.skipTrailingSlashRedirect) {
								const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
								const trailingSlashRedirect = normalizeTrailingSlash(routeUrl.split("?")[0], bp, nextConfig.trailingSlash, qs);
								if (trailingSlashRedirect) {
									const location = trailingSlashRedirect.headers.get("Location");
									res.writeHead(trailingSlashRedirect.status, location ? { Location: location } : void 0);
									res.end();
									return;
								}
							}
							if (hasCloudflarePlugin) return next();
							let isDataReq = false;
							let dataNotFoundResponse = null;
							const rawRoutePathname = routeUrl.split("?")[0];
							if (isNextDataPathname(rawRoutePathname)) {
								const rawDataMatch = parseNextDataPathname(rawRoutePathname, devBuildId);
								const dataMatch = rawDataMatch ? parseNextDataPathname(pathname, devBuildId, true) : null;
								if (dataMatch && rawDataMatch) {
									isDataReq = true;
									const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
									const addTrailingSlash = shouldAddTrailingSlashToPagesDataPath(capturedMiddlewarePath !== null, nextConfig?.trailingSlash === true, nextConfig?.skipProxyUrlNormalize === true);
									const pagePathname = normalizeNextDataPagePathname(dataMatch.pagePathname, addTrailingSlash);
									const rawPagePathname = normalizeNextDataPagePathname(rawDataMatch.pagePathname, addTrailingSlash);
									url = pagePathname + qs;
									routeUrl = rawPagePathname + qs;
									if (!nextConfig?.skipProxyUrlNormalize) middlewareUrl = routeUrl;
									pathname = pagePathname;
									configMatchPathname = rawPagePathname;
									req.url = routeUrl;
								} else {
									const deploymentId = process.env.__VINEXT_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
									const notFoundHeaders = { "Content-Type": "application/json" };
									if (deploymentId) notFoundHeaders[NEXTJS_DEPLOYMENT_ID_HEADER] = deploymentId;
									if (!nextConfig?.skipProxyUrlNormalize) {
										res.writeHead(404, notFoundHeaders);
										res.end("{}");
										return;
									}
									isDataReq = true;
									dataNotFoundResponse = new Response("{}", {
										status: 404,
										headers: notFoundHeaders
									});
								}
							}
							const nodeRequestHeaders = new Headers(Object.fromEntries(Object.entries(req.headers).filter(([k, v]) => v !== void 0 && !k.startsWith(":")).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v)])));
							const isDataRequest = isDataReq;
							if (revalidationHostname) nodeRequestHeaders.set("host", revalidationHostname);
							const method = req.method ?? "GET";
							const webRequest = new Request(new URL(routeUrl, requestOrigin), {
								method,
								headers: nodeRequestHeaders,
								signal: signalFromNodeResponse(res)
							});
							const applyRequestHeadersToNodeRequest = (nextRequestHeaders) => {
								removeForwardedMiddlewareContext(req);
								for (const key of Object.keys(req.headers)) delete req.headers[key];
								for (const [key, value] of nextRequestHeaders) req.headers[key] = value;
								const setCookies = nextRequestHeaders.getSetCookie();
								if (setCookies.length > 1) req.headers["set-cookie"] = setCookies;
							};
							const devRunMiddlewareAdapter = capturedMiddlewarePath ? async (_request, _ctx, opts) => {
								const rawProto = process.env.VINEXT_TRUST_PROXY === "1" || (process.env.VINEXT_TRUSTED_HOSTS ?? "").split(",").some((h) => h.trim()) ? String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() : "";
								const mwOrigin = `${rawProto === "https" || rawProto === "http" ? rawProto : "http"}://${requestHost}`;
								const middlewareRequestUrl = new URL(middlewareUrl, mwOrigin);
								if (originalUrlHadBasePath) middlewareRequestUrl.pathname = restoreBasePath(middlewareRequestUrl.pathname, bp);
								const middlewareRequest = new Request(middlewareRequestUrl, {
									method: req.method,
									headers: nodeRequestHeaders,
									signal: webRequest.signal
								});
								const result = await runMiddleware(getPagesRunner(), capturedMiddlewarePath, middlewareRequest, nextConfig?.i18n, nextConfig?.basePath, nextConfig?.trailingSlash, opts.isDataRequest, pathname, opts.isStaleDataRequest, nextConfig?.skipTrailingSlashRedirect, opts.restoreLocaleRootTrailingSlash);
								if (hasAppDir && result.continue) {
									const mwCtxEntries = [];
									if (result.responseHeaders) {
										for (const [key, value] of result.responseHeaders) if (key !== "x-middleware-next" && key !== "x-middleware-rewrite") mwCtxEntries.push([key, value]);
									}
									const mwStatus = result.status ?? result.rewriteStatus;
									setForwardedMiddlewareContext(req, devForwardedMiddlewareContextKey, JSON.stringify({
										h: mwCtxEntries,
										s: mwStatus ?? null,
										r: result.rewriteUrl ?? null,
										b: result.rewriteHadBasePath ?? null
									}));
								}
								return result;
							} : null;
							const devPageRoutes = await pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher);
							let devApiRoutesPromise = null;
							const getDevApiRoutes = () => devApiRoutesPromise ??= apiRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher);
							let devAppRoutesPromise = null;
							const getDevAppRoutes = () => devAppRoutesPromise ??= hasAppDir && appDir ? appRouter(appDir, nextConfig?.pageExtensions, fileMatcher) : Promise.resolve([]);
							const classifyDevPageRoute = (route) => classifyDevPageFile(route.filePath);
							const pipelineDeps = {
								assetPrefix: nextConfig?.assetPrefix,
								basePath: bp,
								trailingSlash: nextConfig?.trailingSlash ?? false,
								skipTrailingSlashRedirect: nextConfig?.skipTrailingSlashRedirect ?? false,
								i18nConfig: nextConfig?.i18n ?? null,
								configRedirects: nextConfig?.redirects ?? [],
								configRewrites: nextConfig?.rewrites ?? {
									beforeFiles: [],
									afterFiles: [],
									fallback: []
								},
								configHeaders: nextConfig?.headers ?? [],
								hadBasePath: true,
								isDataReq,
								isDataRequest,
								hasMiddleware: capturedMiddlewarePath !== null,
								dataNotFoundResponse,
								rawSearch: url.includes("?") ? url.slice(url.indexOf("?")) : "",
								configMatchPathname,
								restoreLocaleRootTrailingSlash: shouldRestoreLocaleRootTrailingSlash(canonicalOriginalUrl.split("?")[0], nextConfig ?? {}),
								runMiddleware: devRunMiddlewareAdapter,
								matchApiRoute: async (apiUrl) => {
									const devApiRoutes = await getDevApiRoutes();
									const pagesMatch = matchRoute(apiUrl, devApiRoutes);
									if (pagesMatch) return pagesMatch;
									const devAppRoutes = await getDevAppRoutes();
									return matchAppRoute(apiUrl, devAppRoutes);
								},
								matchPageRoute: (resolvedPathname, request) => {
									const routeUrl = nextConfig?.i18n ? resolvePagesI18nRequest(resolvedPathname, nextConfig.i18n, request.headers, getUrlHostname(request.url), bp, nextConfig.trailingSlash ?? false).url : resolvedPathname;
									const m = matchRoute(routeUrl, devPageRoutes);
									return m ? { route: {
										dataKind: classifyDevPageRoute(m.route),
										isDynamic: m.route.isDynamic,
										pattern: m.route.pattern
									} } : null;
								},
								proxyExternal: async (currentRequest, externalUrl) => {
									const externalMethod = req.method ?? "GET";
									const hasBody = externalMethod !== "GET" && externalMethod !== "HEAD";
									const externalInit = {
										method: externalMethod,
										headers: currentRequest.headers,
										signal: currentRequest.signal
									};
									if (hasBody) {
										const { Readable } = await import("node:stream");
										externalInit.body = Readable.toWeb(req);
										externalInit.duplex = "half";
									}
									const reqWithBody = new Request(new URL(url, requestOrigin), externalInit);
									return proxyExternalRequest(reqWithBody, externalUrl);
								},
								serveFilesystemRoute: async (requestPathname, stagedHeaders, phase, resolvedUrl, _request, resolvedPathnameHasBasePath) => {
									if (resolvedPathnameHasBasePath && isImageOptimizationPath(requestPathname)) {
										const imageRequestUrl = new URL(resolvedUrl, requestOrigin);
										const allowedWidths = [...nextConfig.images?.deviceSizes ?? DEFAULT_DEVICE_SIZES, ...nextConfig.images?.imageSizes ?? DEFAULT_IMAGE_SIZES];
										const encodedLocation = resolveDevImageRedirect(imageRequestUrl, allowedWidths, nextConfig.images?.qualities);
										return encodedLocation ? new Response(null, {
											status: 302,
											headers: { Location: encodedLocation }
										}) : new Response("Invalid image optimization parameters", { status: 400 });
									}
									const isRetrievalMethod = req.method === "GET" || req.method === "HEAD";
									if (!resolvedPathnameHasBasePath || phase === "direct" && isRetrievalMethod || requestPathname === "/" || requestPathname === "/api" || requestPathname.startsWith("/api/")) return false;
									if (!isRetrievalMethod) return isExistingDevPublicFile(normalizePathnameForRouteMatch(requestPathname)) ? methodNotAllowedResponse("GET, HEAD") : false;
									return serveRewrittenViteFilesystemRoute(req, res, requestPathname, stagedHeaders);
								}
							};
							const pipelineResult = await runPagesRequest(webRequest, pipelineDeps);
							if (pipelineResult.type === "response") {
								await writeWebResponseToNodeRes(res, pipelineResult.response);
								return;
							}
							if (pipelineResult.type === "next") return next();
							if (pipelineResult.type === "handled") return;
							const forEachStagedHeader = (visit) => {
								for (const [key, value] of Object.entries(pipelineResult.stagedHeaders)) if (Array.isArray(value)) for (const item of value) visit(key, item);
								else visit(key, value);
							};
							const flushStagedHeaders = () => {
								forEachStagedHeader((key, value) => res.appendHeader(key, value));
							};
							const flushRequestHeaders = () => {
								applyRequestHeadersToNodeRequest(pipelineResult.requestHeaders);
							};
							const forwardInternalApiRewriteToApp = (apiUrl) => {
								const responseHeaders = [];
								forEachStagedHeader((key, value) => responseHeaders.push([key, value]));
								const requestHeaders = new Headers();
								encodeMiddlewareRequestHeaders(requestHeaders, pipelineResult.requestHeaders);
								flushRequestHeaders();
								setForwardedMiddlewareContext(req, devForwardedMiddlewareContextKey, JSON.stringify({
									h: responseHeaders,
									q: [...requestHeaders],
									s: pipelineResult.middlewareStatus ?? null,
									r: apiUrl
								}));
							};
							if (pipelineResult.type === "api") {
								const devApiRoutes = await getDevApiRoutes();
								const apiMatch = matchRoute(pipelineResult.apiUrl, devApiRoutes);
								if (apiMatch && hasAppDir && appDir) {
									const devAppRoutes = await getDevAppRoutes();
									const appMatch = matchAppRoute(pipelineResult.apiUrl, devAppRoutes);
									if (appMatch && !pagesRouteHasPriorityOverAppRoute(apiMatch.route, appMatch.route)) return next();
								}
								if (apiMatch) {
									flushStagedHeaders();
									flushRequestHeaders();
									if (pipelineResult.middlewareStatus !== void 0) req.__vinextMiddlewareStatus = pipelineResult.middlewareStatus;
								}
								if (await handleApiRoute(getPagesRunner(), req, res, pipelineResult.apiUrl, devApiRoutes, {
									basePath: nextConfig?.basePath,
									i18n: nextConfig?.i18n,
									trustedRevalidateOrigin: getTrustedDevRevalidateOrigin(),
									allowedRevalidateHeaderKeys: nextConfig?.allowedRevalidateHeaderKeys,
									trailingSlash: nextConfig?.trailingSlash,
									skipTrailingSlashRedirect: nextConfig?.skipTrailingSlashRedirect,
									requestPathname: originalUrlHadBasePath ? restoreBasePath(routeUrl.split("?")[0], bp) : routeUrl.split("?")[0]
								})) return;
								if (hasAppDir) {
									if (pipelineResult.configRewriteFired) forwardInternalApiRewriteToApp(pipelineResult.apiUrl);
									return next();
								}
								res.statusCode = 404;
								res.end("404 - API route not found");
								return;
							}
							{
								const routes = await pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher);
								const resolvedPathname = pipelineResult.resolvedUrl.split("#", 1)[0].split("?", 1)[0];
								const renderMatch = matchRoute(resolvedPathname, routes);
								if (hasAppDir && appDir) {
									if (!renderMatch) return next();
									const appRoutes = await appRouter(appDir, nextConfig?.pageExtensions, fileMatcher);
									const appMatch = matchAppRoute(resolvedPathname, appRoutes);
									if (appMatch && !pagesRouteHasPriorityOverAppRoute(renderMatch.route, appMatch.route)) return next();
								}
								if (!renderMatch && isNextStaticPath(resolvedPathname, "", assetPrefixPathname(nextConfig?.assetPrefix ?? ""))) {
									const headers = new Headers();
									forEachStagedHeader((key, value) => headers.append(key, value));
									await writeWebResponseToNodeRes(res, notFoundStaticAssetResponse(headers));
									return;
								}
								if (!cachedSSRHandler || cachedSSRHandler.routes !== routes) cachedSSRHandler = {
									routes,
									handler: createSSRHandler(server, getPagesRunner(), routes, pagesDir, nextConfig?.i18n, fileMatcher, nextConfig?.basePath ?? "", nextConfig?.trailingSlash ?? false, middlewarePath !== null, (nextConfig?.rewrites.beforeFiles.length ?? 0) > 0 || (nextConfig?.rewrites.afterFiles.length ?? 0) > 0 || (nextConfig?.rewrites.fallback.length ?? 0) > 0, nextConfig?.clientTraceMetadata, nextConfig?.htmlLimitedBots, nextConfig?.reactStrictMode === true, nextConfig?.expireTime, nextConfig?.crossOrigin, devBuildId, middlewarePath ? compileClientMiddlewareMatchers(extractMiddlewareMatcherConfig(middlewarePath)) : void 0, classifyDevPageRoute)
								};
								flushStagedHeaders();
								flushRequestHeaders();
								if (pipelineResult.middlewareStatus !== void 0) req.__vinextMiddlewareStatus = pipelineResult.middlewareStatus;
								req.url = pipelineResult.resolvedUrl;
								await cachedSSRHandler.handler(req, res, pipelineResult.resolvedUrl, req.__vinextMiddlewareStatus, pipelineResult.isDataReq, originalRequestUrl);
							}
						} catch (e) {
							return next(e);
						}
					};
					handlePagesMiddleware = async (req, res, next) => {
						const url = req.url ?? "/";
						if (!hasPagesDir) return next();
						if (url.startsWith("/@") || url.startsWith("/__vite") || url.startsWith("/node_modules")) return next();
						if (hasCloudflarePlugin) return next();
						await pagesInstrumentationReady;
						const traceHeaders = new Headers();
						for (const [name, value] of Object.entries(req.headers)) {
							if (value === void 0 || name.startsWith(":")) continue;
							traceHeaders.set(name, Array.isArray(value) ? value.join(", ") : value);
						}
						const continueRequest = (error) => new Promise((resolve, reject) => {
							const finish = () => {
								res.off("finish", finish);
								res.off("close", finish);
								res.off("error", fail);
								resolve();
							};
							const fail = (responseError) => {
								res.off("finish", finish);
								res.off("close", finish);
								res.off("error", fail);
								reject(responseError);
							};
							res.once("finish", finish);
							res.once("close", finish);
							res.once("error", fail);
							try {
								next(error);
								if (res.writableFinished || res.destroyed) finish();
							} catch (nextError) {
								fail(nextError);
							}
						});
						return traceFrameworkRequest({
							callback: () => handlePagesRequest(req, res, continueRequest),
							getStatus: () => res.statusCode,
							headers: traceHeaders,
							method: req.method ?? "GET",
							target: url
						});
					};
					server.middlewares.use((req, res, next) => {
						handlePagesMiddleware(req, res, next).catch(next);
					});
				};
			}
		},
		{
			name: "vinext:validate-middleware-exports",
			enforce: "pre",
			transform: {
				filter: { id: { exclude: VIRTUAL_MODULE_ID_RE } },
				handler(code, id) {
					if (!middlewarePath) return null;
					const modulePath = stripViteModuleQuery(id);
					if (canonicalizePageTransformPath(modulePath) !== canonicalMiddlewarePath) return null;
					validateMiddlewareModuleExports(code, modulePath, middlewarePath, isProxyFile(middlewarePath));
					return null;
				}
			}
		},
		{
			name: "vinext:validate-page-exports",
			transform: {
				filter: {
					id: { exclude: VIRTUAL_MODULE_ID_RE },
					code: EXPORT_ALL_CANDIDATE_FILTER
				},
				handler(code, id) {
					if (this.environment?.name !== "client") return null;
					if (!hasPagesDir || !hasExportAllCandidate(code)) return null;
					const modulePath = stripViteModuleQuery(id);
					if (!isWithinPagesDirectory(modulePath)) return null;
					const canonicalId = canonicalizePageTransformPath(modulePath);
					if (!isWithinPagesDirectory(canonicalId)) return null;
					if (!fileMatcher.isPageFile(canonicalId)) return null;
					if (isApiPage(canonicalId)) return null;
					validatePageExports(code);
					return null;
				}
			}
		},
		{
			name: "vinext:strip-server-exports",
			transform: {
				filter: {
					id: { exclude: VIRTUAL_MODULE_ID_RE },
					code: /getServerSideProps|getStaticProps|getStaticPaths|unstable_getServerProps|unstable_getServerSideProps|unstable_getStaticProps|unstable_getStaticPaths/
				},
				handler(code, id) {
					if (this.environment?.name !== "client") return null;
					if (!hasPagesDir) return null;
					const modulePath = stripViteModuleQuery(id);
					if (!isWithinPagesDirectory(modulePath)) return null;
					const canonicalId = canonicalizePageTransformPath(modulePath);
					if (!isWithinPagesDirectory(canonicalId)) return null;
					if (!fileMatcher.isPageFile(canonicalId)) return null;
					const relativePath = canonicalId.slice(canonicalPagesDir.length);
					if (isApiPage(canonicalId)) return null;
					if (/^\/(?:_app|_document|_error)(?:\.[^/]*)?$/.test(relativePath)) return null;
					return stripServerExports(code);
				}
			}
		},
		{
			name: "vinext:validate-server-only-client-imports",
			resolveId: {
				order: "pre",
				filter: { id: SERVER_ONLY_SPECIFIER_RE },
				handler(_source, importer) {
					const environment = this.environment;
					if (environment?.name !== "client" || hasAppDir) return null;
					if (environment.mode === "dev" && !(importer && environment.moduleGraph.getModuleById(importer))) return {
						id: INVALID_SERVER_ONLY_ID_PREFIX + (importer ?? ""),
						moduleSideEffects: true
					};
					throw createServerOnlyClientImportError(importer);
				}
			},
			load: {
				filter: { id: INVALID_SERVER_ONLY_ID_RE },
				handler(id) {
					throw createServerOnlyClientImportError(id.slice(28));
				}
			},
			transform: {
				filter: {
					id: {
						include: /\.(tsx?|jsx?|mjs)$/,
						exclude: VIRTUAL_MODULE_ID_RE
					},
					code: "server-only"
				},
				handler(code) {
					if (this.environment?.name !== "client" || !hasAppDir) return null;
					// @vitejs/plugin-rsc replaces a "use server" module in the client
					if (getLeadingReactDirective(code) === "use server") return null;
					if (!hasServerOnlyMarkerImport(code)) return null;
					throw new Error(`You're importing a module that depends on "server-only". This API is only available in Server Components in the App Router, but this module is reachable from a client bundle.`);
				}
			}
		},
		{
			name: "vinext:remove-console",
			apply: "build",
			transform: {
				filter: {
					id: {
						include: /\.(tsx?|jsx?|mjs)$/,
						exclude: /\/node_modules\//
					},
					code: /\bconsole\b/
				},
				handler(code) {
					if (this.environment?.name !== "client") return null;
					if (!nextConfig.removeConsole) return null;
					return removeConsoleCalls(code, nextConfig.removeConsole);
				}
			}
		},
		{
			name: "vinext:typeof-window",
			configEnvironment(_name, environment) {
				const isClient = environment.consumer === "client";
				const processBrowser = isClient ? "true" : "false";
				const define = { "process.browser": processBrowser };
				if (useNativeTypeofWindowFolding) define["typeof window"] = isClient ? "\"object\"" : "\"undefined\"";
				return {
					define,
					optimizeDeps: { rolldownOptions: { transform: { define: { "process.browser": processBrowser } } } }
				};
			}
		},
		{
			name: "vinext:typeof-window-scan",
			apply(_config, environment) {
				return !useNativeTypeofWindowFolding || environment.command === "build";
			},
			enforce: "post",
			transform: {
				filter: { code: consumerEnvironmentConditionFilter },
				handler(code, id) {
					const scansImports = this.environment.config.build.write === false;
					const skipsUnobservableFold = scansImports && useNativeTypeofWindowFolding && this.environment.config.isBundled;
					if (skipsUnobservableFold && !mayFoldChangeScannedImports(code)) return null;
					const replaceTypeofWindow = !useNativeTypeofWindowFolding || scansImports;
					const replaceProcessBrowser = scansImports;
					if (!replaceTypeofWindow && !replaceProcessBrowser) return null;
					const cacheDir = `${toSlash(this.environment.config.cacheDir).replace(/\/$/, "")}/`;
					if (toSlash(id).startsWith(cacheDir)) return null;
					const typeofWindow = getTypeofWindowReplacement(this.environment);
					const processBrowser = this.environment.config.consumer === "client";
					const variant = `${replaceTypeofWindow ? typeofWindow : "-"}:${replaceProcessBrowser ? processBrowser : "-"}:${skipsUnobservableFold ? "gated" : "full"}`;
					return omitUnusedBuildSourcemap(this.environment, cachedConsumerConditionTransform(id, code, variant, () => replaceConsumerEnvironmentConditions(code, {
						...replaceTypeofWindow ? { typeofWindow } : {},
						...replaceProcessBrowser ? { processBrowser } : {},
						pruneUnreachableImports: scansImports,
						onlyIfScannedImportsChange: skipsUnobservableFold
					}, id)));
				}
			}
		},
		{
			name: "vinext:compiler-define-server",
			configEnvironment(name, config) {
				if (name === "client" || config.consumer === "client") return null;
				const serverDefines = { ...nextConfig.compilerDefineServer };
				serverDefines["process.env.NEXT_RUNTIME"] = JSON.stringify("nodejs");
				serverDefines["process.env.NEXT_PHASE"] = "globalThis.__VINEXT_NEXT_PHASE";
				if (revalidateSecret) serverDefines["process.env.__VINEXT_REVALIDATE_SECRET"] = JSON.stringify(revalidateSecret);
				serverDefines["process.env.__VINEXT_BUILD_ID"] = JSON.stringify(nextConfig.buildId);
				if (rscCompatibilityId) serverDefines["process.env.__VINEXT_RSC_COMPATIBILITY_ID"] = JSON.stringify(rscCompatibilityId);
				if (rscBuildIdentity) serverDefines["process.env.__VINEXT_RSC_BUILD_IDENTITY"] = JSON.stringify(rscBuildIdentity);
				if (previewBuildCredentials) {
					serverDefines["process.env.__VINEXT_PREVIEW_MODE_ID"] = JSON.stringify(previewBuildCredentials.id);
					serverDefines["process.env.__VINEXT_PREVIEW_MODE_SIGNING_KEY"] = JSON.stringify(previewBuildCredentials.signingKey);
					serverDefines["process.env.__VINEXT_PREVIEW_MODE_ENCRYPTION_KEY"] = JSON.stringify(previewBuildCredentials.encryptionKey);
				}
				return { define: serverDefines };
			}
		},
		{
			name: "vinext:client-global-define",
			configEnvironment(name) {
				if (name !== "client") return null;
				if (Object.hasOwn(nextConfig.compilerDefine, "global")) return null;
				const define = { global: "globalThis" };
				return {
					define,
					optimizeDeps: { rolldownOptions: { transform: { define } } }
				};
			}
		},
		{
			name: "vinext:image-imports",
			enforce: "pre",
			_dimCache: imageImportDimCache,
			buildStart() {
				imageImportDimCache.clear();
				staticImageAssets.clear();
			},
			watchChange(id) {
				const key = toSlash(id);
				imageImportDimCache.delete(key);
				staticImageAssets.delete(key);
				staticImageImportsByModule.delete(key);
			},
			resolveId: {
				filter: { id: /\?vinext-(?:image-url|meta)$/ },
				handler(source, _importer) {
					if (source.endsWith("?vinext-image-url")) return `\0vinext-image-url:${source.slice(0, -17)}`;
					if (source.endsWith("?vinext-meta")) return `\0vinext-image-meta:${source.slice(0, -12)}`;
					return null;
				}
			},
			async load(id) {
				if (id.startsWith("\0vinext-image-url:")) {
					const imagePath = id.replace("\0vinext-image-url:", "");
					this.addWatchFile(imagePath);
					if (this.environment.config.command === "serve") return `import url from ${JSON.stringify(imagePath + "?url")}; export default url;`;
					const asset = createStaticImageAsset(imagePath);
					staticImageAssets.set(imagePath, asset);
					const builtFileName = `${resolveAssetsDir(nextConfig.assetPrefix)}/${asset.fileName}`;
					return `export default ${JSON.stringify(renderVinextBuiltUrl(builtFileName, nextConfig.assetPrefix, nextConfig.deploymentId))};`;
				}
				if (!id.startsWith("\0vinext-image-meta:")) return null;
				const imagePath = id.replace("\0vinext-image-meta:", "");
				this.addWatchFile(imagePath);
				const cache = imageImportDimCache;
				let dims = cache.get(imagePath);
				if (!dims) try {
					const { imageSize } = await import("./deps/.pnpm/image-size@2.4.0/deps/image-size/dist/esm/index.js");
					const result = imageSize(fs.readFileSync(imagePath));
					dims = {
						width: result.width ?? 0,
						height: result.height ?? 0
					};
					cache.set(imagePath, dims);
				} catch {
					dims = {
						width: 0,
						height: 0
					};
				}
				return `export default ${JSON.stringify(dims)};`;
			},
			transform: {
				filter: {
					id: {
						include: /\.(tsx?|jsx?|mjs)$/,
						exclude: [/node_modules/, VIRTUAL_MODULE_ID_RE]
					},
					code: new RegExp(`import\\s+\\w+\\s+from\\s+['"][^'"]+\\.(${IMAGE_EXTS})['"]`)
				},
				async handler(code, id) {
					const lang = id.endsWith(".ts") ? "ts" : "tsx";
					const record = parseModuleRecord(code, lang);
					if (!record) return null;
					const s = new MagicString(code);
					let hasChanges = false;
					const imageImports = /* @__PURE__ */ new Set();
					for (const importNode of record.staticImports) {
						const importPath = importNode.moduleRequest.value;
						if (!IMAGE_EXT_RE.test(importPath)) continue;
						if (importNode.entries.length !== 1) continue;
						const [entry] = importNode.entries;
						if (entry.importName.kind !== "Default") continue;
						const varName = entry.localName.value;
						const dir = path.dirname(id);
						const resolvedImage = importPath.startsWith(".") ? path.resolve(dir, importPath) : (await this.resolve(importPath, id, { skipSelf: true }))?.id;
						if (!resolvedImage) continue;
						const absImagePath = toSlash(resolvedImage.split("?", 1)[0]);
						if (!fs.existsSync(absImagePath)) continue;
						imageImports.add(absImagePath);
						const urlVar = `__vinext_img_url_${varName}`;
						const metaVar = `__vinext_img_meta_${varName}`;
						const replacement = `import ${urlVar} from ${JSON.stringify(absImagePath + "?vinext-image-url")};\nimport ${metaVar} from ${JSON.stringify(absImagePath + "?vinext-meta")};\nvar ${varName} = { src: ${urlVar}, width: ${metaVar}.width, height: ${metaVar}.height };`;
						s.overwrite(importNode.start, importNode.end, replacement);
						hasChanges = true;
					}
					if (!hasChanges) {
						staticImageImportsByModule.delete(id);
						return null;
					}
					staticImageImportsByModule.set(id, imageImports);
					return {
						code: s.toString(),
						map: s.generateMap({ hires: "boundary" })
					};
				}
			},
			writeBundle: {
				sequential: true,
				order: "post",
				handler(outputOptions) {
					if (this.environment?.name !== "client") return;
					const clientOutDir = outputOptions.dir ? path.resolve(root, outputOptions.dir) : path.resolve(root, options.clientOutDir ?? "dist/client");
					const assetsDir = resolveAssetsDir(nextConfig.assetPrefix);
					const activeImagePaths = new Set(Array.from(staticImageImportsByModule.values()).flatMap((imports) => [...imports]));
					const nextWrittenFiles = /* @__PURE__ */ new Set();
					for (const imagePath of activeImagePaths) {
						if (!fs.existsSync(imagePath)) continue;
						const asset = staticImageAssets.get(imagePath) ?? createStaticImageAsset(imagePath);
						const outputPath = path.join(clientOutDir, assetsDir, asset.fileName);
						fs.mkdirSync(path.dirname(outputPath), { recursive: true });
						fs.writeFileSync(outputPath, asset.source);
						nextWrittenFiles.add(outputPath);
					}
					for (const outputPath of writtenStaticImageFiles) if (!nextWrittenFiles.has(outputPath)) fs.rmSync(outputPath, { force: true });
					writtenStaticImageFiles.clear();
					for (const outputPath of nextWrittenFiles) writtenStaticImageFiles.add(outputPath);
				}
			}
		},
		createGoogleFontsPlugin(_fontGoogleShimPath, _shimsDir),
		createLocalFontsPlugin(_shimsDir),
		createOptimizeImportsPlugin(() => nextConfig, () => root),
		createDynamicPreloadMetadataPlugin(() => nextConfig?.turbopackTranspilePackages ?? []),
		importMetaUrlCapability.vitePlugin,
		createExtensionlessDynamicImportPlugin(),
		createRequireContextPlugin(),
		createOgInlineFetchAssetsPlugin(),
		createOgAssetsPlugin(),
		createServerExternalsManifestPlugin(),
		createTransitiveExternalsPlugin({
			getRoot: () => root,
			getExternalPackages: () => resolvedServerExternalPackages
		}),
		(() => {
			let buildIdWritten = false;
			return {
				name: "vinext:build-id",
				apply: "build",
				enforce: "post",
				writeBundle: {
					sequential: true,
					order: "post",
					handler() {
						if (buildIdWritten || !isServerEnvironment(this.environment)) return;
						buildIdWritten = true;
						const outDir = path.join(root, "dist", "server");
						fs.mkdirSync(outDir, { recursive: true });
						fs.writeFileSync(path.join(outDir, "BUILD_ID"), nextConfig.buildId);
						if (rscBuildIdentity) fs.writeFileSync(path.join(outDir, "RSC_BUILD_ID"), rscBuildIdentity);
					}
				}
			};
		})(),
		{
			name: "vinext:hash-salt",
			apply: "build",
			augmentChunkHash() {
				if (this.environment?.name !== "client") return;
				const salt = nextConfig?.hashSalt;
				if (salt) return salt;
			}
		},
		{
			name: "vinext:server-manifest",
			apply: "build",
			enforce: "post",
			writeBundle: {
				sequential: true,
				order: "post",
				handler(options) {
					const environment = this.environment;
					if (!environment || (hasAppDir ? environment.name !== "rsc" : !isServerEnvironment(environment))) return;
					const outDir = options.dir;
					if (!outDir) return;
					const canonicalServerDir = path.join(root, "dist", "server");
					if (selectedMultiStageOutput) {
						if (readPrerenderSecret(canonicalServerDir) === prerenderSecret) for (const runtimeOutputDir of readServerRuntimeOutputDirs(canonicalServerDir, root)) serverRuntimeOutputDirs.add(runtimeOutputDir);
						serverRuntimeOutputDirs.add(path.resolve(outDir));
					}
					const manifest = {
						prerenderSecret,
						compress: nextConfig?.compress !== false,
						...serverRuntimeOutputDirs.size === 0 ? {} : { runtimeOutputDirs: [...serverRuntimeOutputDirs].map((runtimeOutputDir) => path.relative(root, runtimeOutputDir) || ".").sort() }
					};
					const source = JSON.stringify(manifest);
					fs.writeFileSync(path.join(outDir, "vinext-server.json"), source);
					if (path.resolve(outDir) !== canonicalServerDir) {
						fs.mkdirSync(canonicalServerDir, { recursive: true });
						fs.writeFileSync(path.join(canonicalServerDir, "vinext-server.json"), source);
					}
				}
			}
		},
		{
			name: "vinext:nitro-setup",
			configResolved(config) {
				nitroPublicDir = config.publicDir;
			},
			buildStart() {
				if (this.environment?.name !== "nitro" || this.environment.mode !== "build") return;
				const config = this.environment.getTopLevelConfig();
				const clientOutDir = config.environments.client?.build.outDir;
				if (!clientOutDir) return;
				fs.rmSync(path.resolve(config.root, clientOutDir, ".vite"), {
					recursive: true,
					force: true
				});
			},
			nitro: { setup: (nitro) => {
				nitroBuildDir = nitro.options.buildDir ? path.resolve(root, nitro.options.buildDir) : void 0;
				nitroHostRuntime = nitro.options.exportConditions?.includes("workerd") ? "worker" : "node";
				if (!nextConfig) return;
				if (!hasAppDir && !hasPagesDir) return;
				if (!nitro.options.dev) {
					const requestTargetPlugin = resolveRuntimeEntryModule("nitro-request-target-plugin");
					nitro.options.plugins ??= [];
					if (!nitro.options.plugins.includes(requestTargetPlugin)) nitro.options.plugins.push(requestTargetPlugin);
				}
				nitroPublicFiles = registerNitroPublicFiles(nitro.options, NITRO_PUBLIC_FILES_PLUGIN, () => scanPublicFiles(root, nitroPublicDir));
				if (resolvedServerExternalPackages.length > 0) nitro.options.traceDeps = [.../* @__PURE__ */ new Set([...nitro.options.traceDeps ?? [], ...resolvedServerExternalPackages])];
			} }
		},
		{
			name: "vinext:ssr-manifest-backfill",
			apply: "build",
			enforce: "post",
			writeBundle: {
				sequential: true,
				order: "post",
				handler(options, bundle) {
					const outDir = options.dir;
					if (!outDir) return;
					const viteDir = path.join(outDir, ".vite");
					const ssrManifestPath = path.join(viteDir, "ssr-manifest.json");
					if (!fs.existsSync(ssrManifestPath)) return;
					try {
						const ssrManifest = JSON.parse(fs.readFileSync(ssrManifestPath, "utf-8"));
						const buildRoot = this.environment?.config.root ?? process.cwd();
						const buildBase = this.environment?.config.base ?? "/";
						const augmentedManifest = augmentSsrManifestFromBundle(ssrManifest, bundle, buildRoot, buildBase);
						fs.writeFileSync(ssrManifestPath, JSON.stringify(augmentedManifest, null, 2));
					} catch (err) {
						console.warn("[vinext] Failed to augment SSR manifest:", err);
					}
				}
			}
		},
		{
			name: "vinext:next-client-runtime-manifests",
			apply: "build",
			enforce: "post",
			writeBundle: {
				sequential: true,
				order: "post",
				async handler(outputOptions) {
					const clientDir = outputOptions.dir;
					if (!clientDir) return;
					if (!(this.environment?.name === "client")) return;
					const pageRoutes = hasPagesDir ? (await Promise.all([pagesRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher), apiRouter(pagesDir, nextConfig?.pageExtensions, fileMatcher)])).flat() : [];
					emitNextClientRuntimeManifests({
						clientDir,
						assetsSubdir: resolveAssetsDir(nextConfig.assetPrefix),
						buildId: nextConfig.buildId,
						rewrites: nextConfig.rewrites,
						pages: pageRoutes.map((route) => getPagesManifestPage(pagesDir, route.filePath, fileMatcher))
					});
				}
			}
		},
		(() => {
			let pendingPrecompress = null;
			let pendingPrecompressError = null;
			return {
				name: "vinext:precompress",
				apply: "build",
				enforce: "post",
				writeBundle: {
					sequential: true,
					order: "post",
					handler(outputOptions) {
						if (this.environment?.name !== "client") return;
						if (!options.precompress && process.env.VINEXT_PRECOMPRESS !== "1") return;
						const outDir = outputOptions.dir;
						if (!outDir) return;
						const assetsSubdir = resolveAssetsDir(nextConfig.assetPrefix);
						const assetsDir = path.join(outDir, assetsSubdir);
						if (!fs.existsSync(assetsDir)) return;
						const isTTY = process.stderr.isTTY;
						let lastLineLen = 0;
						pendingPrecompressError = null;
						pendingPrecompress = (async () => {
							const result = await precompressAssets(outDir, {
								assetsDir: assetsSubdir,
								onProgress: (completed, total, file) => {
									if (!isTTY) return;
									const pct = total > 0 ? Math.floor(completed / total * 100) : 0;
									const bar = `[${"█".repeat(Math.floor(pct / 5))}${" ".repeat(20 - Math.floor(pct / 5))}]`;
									const fileLabel = file.length > 30 ? "…" + file.slice(-29) : file;
									const line = `Compressing assets... ${bar} ${String(completed).padStart(String(total).length)}/${total} ${fileLabel}`;
									const padded = line.padEnd(lastLineLen);
									lastLineLen = line.length;
									process.stderr.write(`\r${padded}`);
								}
							});
							if (isTTY) process.stderr.write(`\r${" ".repeat(lastLineLen)}\r`);
							if (result.filesCompressed > 0) {
								const ratio = ((1 - result.totalBrotliBytes / result.totalOriginalBytes) * 100).toFixed(1);
								console.log(`  Precompressed ${result.filesCompressed} assets (${ratio}% smaller with brotli)`);
							}
						})().catch((error) => {
							pendingPrecompressError = error;
							console.error("[vinext] Precompression failed:", error);
						});
					}
				},
				closeBundle: {
					sequential: true,
					order: "post",
					async handler() {
						if (this.environment?.name !== "ssr") return;
						if (!pendingPrecompress) return;
						const task = pendingPrecompress;
						pendingPrecompress = null;
						await task;
						if (pendingPrecompressError) {
							const error = pendingPrecompressError;
							pendingPrecompressError = null;
							throw error;
						}
					}
				}
			};
		})(),
		{
			name: "vinext:pages-client-assets",
			apply: "build",
			enforce: "post",
			sharedDuringBuild: true,
			writeBundle(_options, bundle) {
				if (this.environment.name !== "client") return;
				clientBuildFiles = collectClientBuildFiles(Object.keys(bundle));
			},
			closeBundle: {
				sequential: true,
				order: "post",
				handler() {
					const envConfig = this.environment.config;
					if (this.environment.name === "client") {
						const buildRoot = envConfig.root ?? process.cwd();
						const clientDir = path.resolve(buildRoot, envConfig.build.outDir);
						const runtimeMetadata = computeClientRuntimeMetadata({
							clientDir,
							assetBase: envConfig.base ?? "/",
							assetPrefix: nextConfig.assetPrefix,
							includeClientEntry: !hasAppDir ? true : hasPagesDir ? "pages-client-entry" : false
						});
						let ssrManifest;
						const ssrManifestPath = path.join(clientDir, ".vite", "ssr-manifest.json");
						if (fs.existsSync(ssrManifestPath)) try {
							ssrManifest = JSON.parse(fs.readFileSync(ssrManifestPath, "utf-8"));
						} catch {}
						pagesClientAssetsModule = buildPagesClientAssetsModule({
							clientEntry: runtimeMetadata.clientEntryFile ?? void 0,
							appBootstrapPreinitModules: runtimeMetadata.appBootstrapPreinitModules,
							appBootstrapPreloadModules: runtimeMetadata.appBootstrapPreloadModules,
							appRouteManifestModule: runtimeMetadata.appRouteManifestModule,
							appClientReferenceChunks: runtimeMetadata.appClientReferenceChunks,
							ssrManifest,
							cssGraph: runtimeMetadata.cssGraph,
							sharedChunks: runtimeMetadata.sharedChunks,
							lazyChunks: runtimeMetadata.lazyChunks ?? void 0,
							dynamicPreloads: runtimeMetadata.dynamicPreloads ?? void 0,
							crossOrigin: nextConfig.crossOrigin ?? "",
							clientBuildFiles: clientBuildFiles.length > 0 ? clientBuildFiles : void 0
						});
					}
					if (pagesClientAssetsModule === null && pagesClientAssetsOutputDirs.size === 0) return;
					if (pagesClientAssetsModule === null) {
						const emptyModule = buildPagesClientAssetsModule({});
						for (const outputDir of pagesClientAssetsOutputDirs) writePagesClientAssetsModuleIfMissing(outputDir, emptyModule);
						return;
					}
					for (const outputDir of pagesClientAssetsOutputDirs) {
						fs.mkdirSync(outputDir, { recursive: true });
						fs.writeFileSync(path.join(outputDir, PAGES_CLIENT_ASSETS_MODULE), pagesClientAssetsModule);
					}
				}
			},
			buildApp() {
				if (pagesClientAssetsModule === null) return Promise.resolve();
				for (const outputDir of pagesClientAssetsOutputDirs) {
					fs.mkdirSync(outputDir, { recursive: true });
					fs.writeFileSync(path.join(outputDir, PAGES_CLIENT_ASSETS_MODULE), pagesClientAssetsModule);
				}
				return Promise.resolve();
			}
		},
		{
			name: "vinext:inline-css-manifest",
			apply: "build",
			enforce: "post",
			closeBundle: {
				sequential: true,
				order: "post",
				handler() {
					if (this.environment?.name !== "client") return;
					if (!hasAppDir || nextConfig?.inlineCss !== true) return;
					const envConfig = this.environment?.config;
					if (!envConfig) return;
					const buildRoot = envConfig.root ?? process.cwd();
					const clientDir = path.resolve(buildRoot, envConfig.build.outDir);
					const manifest = collectInlineCssManifest(clientDir, nextConfig.assetPrefix);
					const rscOutDir = path.resolve(buildRoot, options.rscOutDir ?? path.join("dist", "server"));
					for (const entryFile of ["index.js", "index.mjs"]) if (injectInlineCssManifestGlobal(path.join(rscOutDir, entryFile), manifest)) break;
				}
			}
		},
		(
		// @vitejs/plugin-rsc's preview handler, and Cloudflare and Nitro builds
		{
			name: "vinext:preview-server",
			async configurePreviewServer(server) {
				if (hasAppDir || hasCloudflarePlugin || hasNitroPlugin) return;
				if (nextConfig?.output === "export") return;
				const { createPagesPreviewHandler } = await import("./server/prod-server.js");
				const { environments, preview, root } = server.config;
				const handler = await createPagesPreviewHandler({
					clientDir: path.resolve(root, environments.client?.build.outDir ?? "dist/client"),
					serverDir: path.resolve(root, environments.ssr?.build.outDir ?? "dist/server"),
					host: typeof preview.host === "string" ? preview.host : "localhost",
					port: preview.port ?? 4173
				});
				if (!handler) return;
				return () => {
					server.middlewares.use((req, res) => {
						if (nextConfig?.basePath) req.url = nextConfig.basePath + (req.url ?? "/");
						handler(req, res);
					});
				};
			}
		}),
		{
			name: "vinext:cloudflare-build",
			apply: "build",
			enforce: "post",
			closeBundle: {
				sequential: true,
				order: "post",
				async handler() {
					const envName = this.environment?.name;
					if (!envName || !hasCloudflarePlugin) return;
					if (envName !== "client") return;
					const envConfig = this.environment?.config;
					if (!envConfig) return;
					const buildRoot = envConfig.root ?? process.cwd();
					const clientDir = path.resolve(buildRoot, envConfig.build.outDir);
					const headersPath = path.join(clientDir, "_headers");
					if (!fs.existsSync(headersPath)) {
						const headersContent = [
							"# Cache content-hashed assets immutably (generated by vinext)",
							`/${envConfig.build?.assetsDir ?? "_next/static"}/*`,
							"  Cache-Control: public, max-age=31536000, immutable",
							""
						].join("\n");
						fs.mkdirSync(clientDir, { recursive: true });
						fs.writeFileSync(headersPath, headersContent);
					}
					ensureAssetsIgnore(clientDir);
				}
			}
		},
		createWasmModuleImportPlugin(),
		createOgHarfbuzzPlugin(),
		{
			name: "vinext:og-font-patch",
			enforce: "pre",
			transform: {
				filter: { id: /@vercel\/og.*index\.edge\.js/ },
				handler(code, id) {
					let result = code;
					const yogaMatch = /H = "data:application\/octet-stream;base64,([A-Za-z0-9+/]+=*)";/.exec(result);
					if (yogaMatch) {
						const yogaBase64 = yogaMatch[1];
						const distDir = path.dirname(id);
						const yogaWasmPath = path.join(distDir, "yoga.wasm");
						if (!fs.existsSync(yogaWasmPath)) fs.writeFileSync(yogaWasmPath, Buffer.from(yogaBase64, "base64"));
						result = result.replace(yogaMatch[0], `H = "";`);
						const YOGA_CALL = `yoga_wasm_base64_esm_default()`;
						const YOGA_CALL_PATCHED = [
							`yoga_wasm_base64_esm_default({ instantiateWasm: function(imports, callback) {`,
							`  __vi_yoga_mod.then(function(mod) {`,
							`    if (mod) {`,
							`      WebAssembly.instantiate(mod, imports).then(function(inst) { callback(inst); });`,
							`    } else {`,
							`      Promise.all([import("node:fs"), import("node:url")]).then(function(mods) {`,
							`        var p = mods[1].fileURLToPath(new URL("./yoga.wasm", import.meta.url));`,
							`        return mods[0].promises.readFile(p).then(function(bytes) {`,
							`          return WebAssembly.instantiate(bytes, imports).then(function(r) { callback(r.instance); });`,
							`        });`,
							`      });`,
							`    }`,
							`  });`,
							`  return {};`,
							`} })`
						].join("\n");
						result = result.replace(YOGA_CALL, YOGA_CALL_PATCHED);
						result = [`var __vi_yoga_mod = import("./yoga.wasm?module").then(function(m) { return m.default; }).catch(function() { return null; });`].join("\n") + "\n" + result;
					}
					const resvgMatch = /import\s+resvg_wasm\s+from\s+["']\.\/resvg\.wasm\?module["']\s*;?/.exec(result);
					if (resvgMatch) {
						const resvgLoader = [
							`var resvg_wasm = import("./resvg.wasm?module").then(function(m) { return m.default; }).catch(function() {`,
							`  return Promise.all([import("node:fs"), import("node:url")]).then(function(mods) {`,
							`    var p = mods[1].fileURLToPath(new URL("./resvg.wasm", import.meta.url));`,
							`    return mods[0].promises.readFile(p).then(function(buf) { return WebAssembly.compile(buf); });`,
							`  });`,
							`});`
						].join("\n");
						result = result.replace(resvgMatch[0], resvgLoader);
					}
					if (result === code) return null;
					return {
						code: result,
						map: null
					};
				}
			}
		}
	];
	if (cacheAdapterBuildOutputs.length > 0) plugins.push({
		name: "vinext:cache-adapter-build-output",
		apply: "build",
		enforce: "post",
		writeBundle: {
			sequential: true,
			order: "post",
			async handler(outputOptions) {
				if (!outputOptions.dir) return;
				const config = this.environment?.config;
				if (!config) return;
				const build = { plugins: config.plugins };
				const buildRoot = config.root ?? process.cwd();
				const outDir = path.resolve(buildRoot, outputOptions.dir);
				const loadedEntries = serverEntryKindsByEnvironment.get(this.environment?.name ?? "");
				const isPrimaryServerOutput = Boolean(loadedEntries?.has(RESOLVED_RSC_ENTRY) || loadedEntries?.has(RESOLVED_APP_REQUEST_ENTRY) || loadedEntries?.has(RESOLVED_APP_RESPONSE_ENTRY) || loadedEntries?.has(RESOLVED_PAGES_REQUEST_ENTRY) || loadedEntries?.has(RESOLVED_PAGES_RESPONSE_ENTRY) || loadedEntries?.has(RESOLVED_SERVER_ENTRY) && !loadedEntries.has(RESOLVED_APP_SSR_ENTRY));
				for (const output of cacheAdapterBuildOutputs) {
					if (output.matchesBuild && !output.matchesBuild(build)) continue;
					await output.finalizeBuildOutput?.({
						root: buildRoot,
						outDir,
						isPrimaryServerOutput
					});
				}
			}
		}
	});
	if (rscPluginPromise) plugins.push(rscPluginPromise);
	if (rscVersion && isRscScanGlobImportsAffected(rscVersion)) plugins.push(createRscScanGlobImportsPlugin({ async getManager(config) {
		return (await rscPluginModulePromise)?.getPluginApi(config)?.manager;
	} }));
	if (earlyAppDirExists) {
		plugins.push(createActionOwnerManifestPlugin({
			canonicalizeModuleId: canonicalize,
			async getManager(config) {
				return (await rscPluginModulePromise)?.getPluginApi(config)?.manager;
			},
			getRoutes: () => rscActionOwnerRoutes ?? [],
			getSharedRoots: () => rscActionOwnerSharedRoots,
			onComplete() {
				rscActionOwnerRoutes = null;
				rscActionOwnerSharedRoots = [];
				clientReferenceRoutes = null;
				clientReferenceAlwaysRenderedFiles = [];
				clientReferenceRoutelessFiles = [];
			}
		}));
		plugins.push(createScanBuildCssPlugin());
	}
	if (rscPluginPromise) {
		plugins.push(createRscReferenceValidationNormalizerPlugin());
		plugins.push(createRscClientReferenceLoadersPlugin({
			onClientReferenceModules(modules) {
				clientReferenceModules = modules;
			},
			routes: {
				canonicalizeModuleId: canonicalize,
				getAlwaysRenderedFiles: () => clientReferenceAlwaysRenderedFiles,
				getRoutelessFiles: () => clientReferenceRoutelessFiles,
				getRoutes: () => clientReferenceRoutes,
				getSharedRoots: () => rscActionOwnerSharedRoots
			},
			grouping: options.disableNextLikeChunking ? void 0 : {
				isAlwaysLoadedClientModule(id) {
					const chunkName = appClientManualChunks(id);
					return chunkName === "framework" || chunkName === "vinext" || chunkName === "vinext-app-router";
				},
				ownClientChunkGroups: /* @__PURE__ */ new Set([
					...appClientCodeSplittingConfig.groups,
					...appOnlyClientCodeSplittingConfig.groups,
					...clientCodeSplittingConfig.groups
				])
			}
		}));
	} else {
		plugins.push(createRouteClientReferencesFallbackPlugin());
		if (manualUseCachePluginPromise) plugins.push(manualUseCachePluginPromise);
	}
	plugins.push({
		name: "vinext:plain-pages-build-config",
		apply: "build",
		enforce: "post",
		config: {
			order: "post",
			handler(config) {
				if (!hasPlainPagesBuildEnvironments) return;
				if (config.build?.watch || config.build?.ssr || config.build?.lib || getBuildBundlerOptions(config.build)?.input !== void 0) {
					for (const name of ["client", "ssr"]) if (originalPlainPagesEnvironments?.[name]) config.environments[name] = originalPlainPagesEnvironments[name];
					else delete config.environments?.[name];
					return;
				}
				return { builder: {
					...config.builder,
					sharedConfigBuild: true
				} };
			}
		}
	});
	plugins.push(createCloudflareDevModuleUrlsPlugin({ isEnabled: () => hasCloudflarePlugin }));
	plugins.push(buildLifecyclePlugins[1]);
	return plugins;
}
/**
* Collect all NEXT_PUBLIC_* env vars and create Vite define entries
* so they get inlined into the client bundle.
*/
function getNextPublicEnvDefines() {
	const defines = {};
	for (const [key, value] of Object.entries(process.env)) if (key.startsWith("NEXT_PUBLIC_") && value !== void 0) defines[`process.env.${key}`] = JSON.stringify(value);
	return defines;
}
/**
* Write a Web API Response to a Node.js ServerResponse.
* Handles multi-value headers (Set-Cookie) correctly.
*/
async function writeWebResponseToNodeRes(res, response) {
	if (res.destroyed) {
		response.body?.cancel().catch(() => {});
		return;
	}
	const nodeHeaders = {};
	response.headers.forEach((value, key) => {
		if (key === "set-cookie") return;
		const existing = nodeHeaders[key];
		if (existing !== void 0) nodeHeaders[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
		else nodeHeaders[key] = value;
	});
	const cookies = response.headers.getSetCookie?.() ?? [];
	if (cookies.length > 0) nodeHeaders["set-cookie"] = cookies;
	if (response.statusText) res.writeHead(response.status, response.statusText, nodeHeaders);
	else res.writeHead(response.status, nodeHeaders);
	if (response.body) {
		const { Readable, pipeline } = await import("node:stream");
		const nodeStream = Readable.fromWeb(response.body);
		let clientDisconnected = false;
		res.once("close", () => {
			clientDisconnected = !res.writableFinished && !nodeStream.errored;
		});
		await new Promise((resolve, reject) => {
			pipeline(nodeStream, res, (error) => {
				if (error && !(clientDisconnected && error.code === "ERR_STREAM_PREMATURE_CLOSE")) reject(error);
				else resolve();
			});
		});
	} else res.end();
}
//#endregion
export { vinext as default, staticExportApp, staticExportPages };
