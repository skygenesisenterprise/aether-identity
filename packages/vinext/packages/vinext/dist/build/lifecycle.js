import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { flattenPluginOptions } from "../utils/plugin-options.js";
import { finalizeCacheAdapterPrerenderOutput, hasBuildIdentityResponseHeader, hasUncachedRequestRouting, hasVerbatimResponseVary, isConfiguredCdnResponsePolicyHeader } from "../cache/cache-adapters-virtual.js";
import { formatVinextPrerenderLabel, resolveVinextPrerenderDecision } from "../config/prerender.js";
import { resolveVinextPackageRoot } from "../utils/vinext-root.js";
import { cleanBuildOutput } from "./clean-output.js";
import { PAGES_CLIENT_ASSETS_MODULE } from "./pages-client-assets-module.js";
import { runWithPreviewBuildCredentials } from "./preview-credentials.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
//#region src/build/lifecycle.ts
const VINEXT_BUILD_LIFECYCLE_CONFIG = "__vinextBuildLifecycle";
async function loadProjectViteApi(root) {
	let vitePath;
	try {
		vitePath = createRequire(path.join(root, "package.json")).resolve("vite");
	} catch {
		vitePath = "vite";
	}
	return await (vitePath === "vite" ? import(vitePath) : import(pathToFileURL(vitePath).href));
}
function restoreEnvironment(previous) {
	for (const [key, value] of previous) if (value === void 0) delete process.env[key];
	else process.env[key] = value;
}
async function withEnvironment(values, callback) {
	const previous = /* @__PURE__ */ new Map();
	for (const [key, value] of Object.entries(values)) {
		previous.set(key, process.env[key]);
		if (value === void 0) delete process.env[key];
		else process.env[key] = value;
	}
	try {
		return await callback();
	} finally {
		restoreEnvironment(previous);
	}
}
function isInternalBuildPlugin(plugin) {
	return plugin.name.startsWith("vinext:") || plugin.name.startsWith("vite:react") || plugin.name === "rsc" || plugin.name.startsWith("rsc:") || plugin.name === "vite-rsc-load-module-dev-proxy" || plugin.name.startsWith("vite-plugin-cloudflare");
}
async function loadHybridUserConfig(root, mode, configFile, configNodeEnv) {
	if (!configFile) return {};
	const vite = await loadProjectViteApi(root);
	const load = () => vite.loadConfigFromFile({
		command: "build",
		mode,
		isSsrBuild: true
	}, configFile, root);
	const loaded = configNodeEnv ? await withEnvironment({ NODE_ENV: configNodeEnv }, load) : await load();
	if (!loaded) return {};
	const plugins = await flattenPluginOptions(loaded.config.plugins);
	return {
		...loaded.config,
		plugins: plugins.filter((plugin) => Boolean(plugin) && typeof plugin.name === "string" && !isInternalBuildPlugin(plugin)).map((plugin) => ({
			...plugin,
			buildApp: void 0
		}))
	};
}
async function buildHybridPagesBundle(builder, context) {
	const vite = await loadProjectViteApi(context.root);
	const userConfig = await loadHybridUserConfig(context.root, builder.config.mode, builder.config.configFile, context.configNodeEnv);
	if (builder.config.logLevel !== "silent") console.log("  Building Pages Router server (hybrid)...");
	const userSsrEnvironment = userConfig.environments?.ssr;
	const { build: _userSsrBuild, ...pagesEnvironment } = userSsrEnvironment ?? {};
	const mergedBuild = vite.mergeConfig(userConfig.build ?? {}, userSsrEnvironment?.build ?? {});
	const userOutput = mergedBuild.rolldownOptions?.output;
	const appAssetsPath = path.resolve(context.root, builder.environments.rsc?.config.build.outDir ?? "dist/server", PAGES_CLIENT_ASSETS_MODULE);
	const pagesClientAssetsModule = fs.existsSync(appAssetsPath) ? fs.readFileSync(appAssetsPath, "utf8") : null;
	const pagesBuild = {
		...mergedBuild,
		outDir: "dist/server",
		emptyOutDir: false,
		manifest: false,
		ssr: "virtual:vinext-server-entry",
		rolldownOptions: {
			...mergedBuild.rolldownOptions,
			output: Array.isArray(userOutput) ? userOutput.map((output) => ({
				...output,
				entryFileNames: "entry.js"
			})) : {
				...userOutput,
				entryFileNames: "entry.js"
			}
		}
	};
	const pagesConfig = {
		...userConfig,
		root: context.root,
		mode: builder.config.mode,
		configFile: false,
		plugins: [...userConfig.plugins ?? [], ...context.createPagesOnlyPlugins(pagesClientAssetsModule)],
		builder: {
			...userConfig.builder,
			buildApp: async (pagesBuilder) => {
				await pagesBuilder.build(pagesBuilder.environments.ssr);
			}
		},
		environments: { ssr: {
			...pagesEnvironment,
			consumer: "server"
		} },
		resolve: {
			...userConfig.resolve,
			dedupe: [
				...userConfig.resolve?.dedupe ?? [],
				"react",
				"react-dom",
				"react/jsx-runtime",
				"react/jsx-dev-runtime"
			]
		},
		customLogger: builder.config.logger,
		build: pagesBuild
	};
	const createPagesBuilder = () => vite.createBuilder(pagesConfig);
	await (context.configNodeEnv ? await withEnvironment({ NODE_ENV: context.configNodeEnv }, createPagesBuilder) : await createPagesBuilder()).buildApp();
}
function checkStandaloneBuildPrerequisite(context) {
	if (!context.deferPostBuild && context.nextConfig.output === "standalone") {
		const vinextDistDir = path.join(resolveVinextPackageRoot(), "dist");
		if (!fs.existsSync(vinextDistDir)) throw new Error(`vinext dist/ not found at ${vinextDistDir}. Build the vinext package before creating standalone output.`);
	}
}
function prepareBuildOutput(context, emptyOutDir = context.emptyOutDir) {
	checkStandaloneBuildPrerequisite(context);
	cleanBuildOutput({
		root: context.root,
		outDir: path.resolve(context.root, "dist"),
		emptyOutDir
	});
}
async function finalizeBuild(builder, context) {
	if (context.hasAppDir && context.hasPagesDir && !context.skipHybridPagesBundle) await withEnvironment({
		__VINEXT_SHARED_BUILD_ID: context.nextConfig.buildId,
		__VINEXT_SHARED_PRERENDER_SECRET: context.prerenderSecret,
		__VINEXT_SHARED_REVALIDATE_SECRET: context.revalidateSecret,
		__VINEXT_SHARED_RSC_BUILD_IDENTITY: context.rscBuildIdentity,
		__VINEXT_SHARED_RSC_COMPATIBILITY_ID: context.rscCompatibilityId
	}, () => runWithPreviewBuildCredentials(() => buildHybridPagesBundle(builder, context), context.previewBuildCredentials));
	if (context.deferPostBuild) return;
	const prerenderDecision = resolveVinextPrerenderDecision({
		prerenderAllFlag: context.prerenderAll,
		vinextPrerenderConfig: context.prerenderConfig,
		nextOutput: context.nextConfig.output
	});
	const buildOutput = {
		...context.routeRootConfig,
		rscOutDir: builder.environments.rsc?.config.build.outDir ?? context.routeRootConfig?.rscOutDir,
		ssrOutDir: builder.environments.ssr?.config.build.outDir ?? context.routeRootConfig?.ssrOutDir,
		clientOutDir: builder.environments.client?.config.build.outDir ?? context.routeRootConfig?.clientOutDir
	};
	let prerenderResult;
	if (prerenderDecision) {
		if (context.nextConfig.enablePrerenderSourceMaps) {
			process.setSourceMapsEnabled(true);
			Error.stackTraceLimit = Math.max(Error.stackTraceLimit, 50);
		}
		console.log(`  ${formatVinextPrerenderLabel(prerenderDecision)}`);
		const [{ emitPrerenderPathManifest }, { runPrerender }] = await Promise.all([import("./prerender-paths.js"), import("./run-prerender.js")]);
		prerenderResult = await runPrerender({
			root: context.root,
			concurrency: context.prerenderConcurrency,
			nextConfig: context.nextConfig,
			routeRootConfig: buildOutput
		});
		if (context.nextConfig.output !== "export") await finalizeCacheAdapterPrerenderOutput(context.cacheConfig, context.root, { clientOutDir: buildOutput.clientOutDir });
		await emitPrerenderPathManifest({
			root: context.root,
			nextConfig: context.nextConfig,
			buildIdentity: hasBuildIdentityResponseHeader(context.cacheConfig) ? "response-header" : void 0,
			responseVary: hasVerbatimResponseVary(context.cacheConfig) ? "verbatim" : void 0,
			requestRouting: hasUncachedRequestRouting(context.cacheConfig) ? "uncached-stage" : void 0,
			isResponsePolicyHeader: (name) => isConfiguredCdnResponsePolicyHeader(context.cacheConfig, name),
			routeRootConfig: buildOutput
		});
	}
	if (context.nextConfig.output === "standalone") {
		const { emitStandaloneOutput } = await import("./standalone.js");
		const standalone = emitStandaloneOutput({
			root: context.root,
			outDir: path.resolve(context.root, "dist")
		});
		console.log(`  Generated standalone output in ${path.relative(context.root, standalone.standaloneDir)}/`);
		console.log("  Start it with: node dist/standalone/server.js\n");
		return;
	}
	const { printBuildReport } = await import("./report.js");
	await printBuildReport({
		root: context.root,
		pageExtensions: context.nextConfig.pageExtensions,
		prerenderResult: prerenderResult ?? void 0
	});
	console.log("\n  Build complete.\n");
}
function createBuildLifecyclePlugins(options) {
	let outputPrepared = false;
	const createContext = () => ({
		...options.createContext(),
		deferPostBuild: options.shouldDeferPostBuild?.()
	});
	const finalizePlugin = {
		name: "vinext:build-lifecycle-finalize",
		apply: "build",
		enforce: "post",
		configResolved: {
			order: "post",
			handler(config) {
				const plugins = config.plugins;
				const index = plugins.indexOf(finalizePlugin);
				if (index !== -1 && index !== plugins.length - 1) plugins.push(...plugins.splice(index, 1));
			}
		},
		buildApp: {
			order: "post",
			async handler(builder) {
				if (!options.isEnabled(builder)) return;
				await finalizeBuild(builder, createContext());
				options.onComplete?.();
			}
		}
	};
	return [{
		name: "vinext:build-lifecycle-prepare",
		apply: "build",
		configResolved: {
			order: "pre",
			handler(config) {
				if (outputPrepared || !options.shouldPrepare(config)) return;
				const context = createContext();
				if (config.build.emptyOutDir === false) context.emptyOutDir = false;
				checkStandaloneBuildPrerequisite(context);
				options.onPrepare?.();
				prepareBuildOutput(context);
				outputPrepared = true;
			}
		},
		buildApp: {
			order: "pre",
			async handler(builder) {
				if (!options.isEnabled(builder) || !options.shouldBuildPlainPages()) return;
				for (const name of ["client", "ssr"]) {
					const environment = builder.environments[name];
					if (environment && !environment.isBuilt) await builder.build(environment);
				}
			}
		}
	}, finalizePlugin];
}
//#endregion
export { VINEXT_BUILD_LIFECYCLE_CONFIG, createBuildLifecyclePlugins, prepareBuildOutput };
