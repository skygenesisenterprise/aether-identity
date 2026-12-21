import { writeCacheabilityManifestArtifact } from "./cacheability-artifact.js";
import { DEFAULT_CACHEABILITY_PROBE_RETRY_DELAY_MS, probeStagedWorkerCacheability, readPrerenderSecret } from "./cacheability-probe.js";
import { CdnOperationProgress, createCdnWarmTargets, createPrerenderWarmPlan, waitForCdnWarmTargetReadiness, warmCdnCache } from "./cdn-warm.js";
import { parseWranglerConfig } from "./wrangler-config.js";
import { resolveTPRRoutes, selectRoutes } from "./tpr.js";
import { VINEXT_EXPECTED_WORKER_VERSION_HEADER } from "./version-headers.js";
import { formatImageOptimizationHint, formatMissingCacheAdapterError, resolveCdnAdapterConfig, viteConfigHasCacheAdapter, viteConfigHasCloudflarePlugin, viteConfigHasImageAdapter, workerEntryHasCacheHandler } from "./deploy-config.js";
import { assertCdnVersionMetadataConfig } from "./wrangler-version-metadata.js";
import { parseWorkerDeploymentUrl } from "./worker-deployment-url.js";
import { readBuildOutputWorkerName, runCfDeploymentStatus, runCfTriggersDeploy, runCfVersionDeploy, runCfVersionUpload, runWranglerDeploymentStatus, runWranglerTriggersDeploy, runWranglerVersionDeploy, runWranglerVersionUpload } from "./version-deploy.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { cacheabilityRoutePathname } from "vinext/internal/server/cacheability-manifest";
import { setTimeout } from "node:timers/promises";
import { DEFAULT_REMOTE_PATH_DISCOVERY_PHASE_TIMEOUT_MS, DEFAULT_REMOTE_PATH_DISCOVERY_RETRY_DELAY_MS, discoverPrerenderPathManifest, emitPrerenderPathManifest } from "vinext/internal/build/prerender-paths";
import { normalizePathTrailingSlash } from "vinext/shims/url-utils";
import { spawn } from "node:child_process";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { pathToFileURL } from "node:url";
import { VINEXT_BUILD_LIFECYCLE_CONFIG } from "vinext/internal/build/lifecycle";
import { runPrerender } from "vinext/internal/build/run-prerender";
import { printBuildReport } from "vinext/internal/build/report";
import { loadDotenv } from "vinext/internal/config/dotenv";
import { findVinextNextConfigInPlugins, loadNextConfig, resolveNextConfig, resolveNextConfigInput } from "vinext/internal/config/next-config";
import { cacheWarmupStatusSource, finalizeCacheAdapterPrerenderOutput, findVinextCacheConfigInPlugins, findVinextPrerenderConfigInPlugins, findVinextRouteRootConfigInPlugins, formatVinextPrerenderLabel, hasBuildIdentityResponseHeader, hasCacheAdapterPrerenderOutput, hasUncachedRequestRouting, hasVerbatimResponseVary, isConfiguredCdnResponsePolicyHeader, requiresRouteCacheabilityProbeManifest, resolveVinextPrerenderDecision, supportsCanonicalRscWarmup } from "vinext/internal/config/prerender";
import { detectProject, findInNodeModules, formatMissingCloudflarePluginError, getMissingDeps } from "vinext/internal/utils/project";
import { PHASE_PRODUCTION_BUILD } from "vinext/shims/constants";
//#region src/deploy.ts
/**
* vinext-cloudflare deploy — one-command Cloudflare Workers deployment.
*
* Takes any Next.js app and deploys it to Cloudflare Workers:
*
*   1. Validates the project was prepared by `vinext init --platform=cloudflare`
*   2. Runs the Vite build
*   3. Deploys to Cloudflare Workers via Wrangler
*/
const DEFAULT_CDN_WARM_PROMOTION_DELAY_MS = 15e3;
/** The typed cf Vite plugin emits Worker and asset bundles into Build Output. */
function resolvePrerenderOutputDirs(root, deploymentTool, configured) {
	if (deploymentTool !== "cf") return configured;
	const workerDir = path.join(root, ".cloudflare", "output", "v0", "workers", "default");
	if (!fs.existsSync(path.join(workerDir, "worker.config.json"))) return configured;
	return {
		...configured,
		rscOutDir: path.join(workerDir, "bundle"),
		clientOutDir: path.join(workerDir, "assets")
	};
}
function parsePositiveIntegerArg(raw, flag) {
	if (raw === "") throw new Error(`${flag} requires a value, but none was provided.`);
	const parsed = Number(raw);
	if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${flag} expects a positive integer, but got "${raw}".`);
	return parsed;
}
function parseNonNegativeIntegerArg(raw, flag) {
	if (raw === "") throw new Error(`${flag} requires a value, but none was provided.`);
	const parsed = Number(raw);
	if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${flag} expects a non-negative integer, but got "${raw}".`);
	return parsed;
}
const MAX_NODE_TIMER_DELAY_MS = 2147483647;
function validateTimerDelay(value, flag, raw = String(value)) {
	if (!Number.isInteger(value) || value < 0) throw new Error(`${flag} expects a non-negative integer, but got "${raw}".`);
	if (value > MAX_NODE_TIMER_DELAY_MS) throw new Error(`${flag} must not exceed ${MAX_NODE_TIMER_DELAY_MS} milliseconds, but got "${raw}".`);
	return value;
}
function validatePromotionDelay(value, raw = String(value)) {
	return validateTimerDelay(value, "--warm-cache-promotion-delay", raw);
}
function validateCdnWarmTarget(raw) {
	const value = raw.trim();
	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`--warm-cache-target expects an HTTPS origin, but got "${raw}".`);
	}
	if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "" || url.pathname !== "/" || url.search !== "" || url.hash !== "") throw new Error(`--warm-cache-target expects an HTTPS origin without a path, query, credentials, or port, but got "${raw}".`);
	return url.origin;
}
function formatUnknownError(error) {
	if (error instanceof Error && error.message) return error.message;
	return String(error);
}
var StagedWarmupError = class extends Error {};
/** Deploy command flag definitions for util.parseArgs. */
const deployArgOptions = {
	help: {
		type: "boolean",
		short: "h",
		default: false
	},
	preview: {
		type: "boolean",
		default: false
	},
	env: { type: "string" },
	name: { type: "string" },
	config: { type: "string" },
	"vite-config": { type: "string" },
	"skip-build": {
		type: "boolean",
		default: false
	},
	"dry-run": {
		type: "boolean",
		default: false
	},
	verbose: {
		type: "boolean",
		default: false
	},
	"prerender-all": {
		type: "boolean",
		default: false
	},
	"prerender-concurrency": { type: "string" },
	"warm-cache": {
		type: "boolean",
		default: false
	},
	"warm-cache-target": { type: "string" },
	"warm-cache-concurrency": { type: "string" },
	"warm-cache-timeout": { type: "string" },
	"warm-cache-retries": { type: "string" },
	"warm-cache-discovery-timeout": { type: "string" },
	"warm-cache-discovery-retries": { type: "string" },
	"warm-cache-probe-timeout": { type: "string" },
	"warm-cache-probe-retries": { type: "string" },
	"warm-cache-certify": {
		type: "boolean",
		default: false
	},
	"warm-cache-readiness-timeout": { type: "string" },
	"warm-cache-readiness-retries": { type: "string" },
	"warm-cache-readiness-probes": { type: "string" },
	"warm-cache-readiness-probe-delay": { type: "string" },
	"dangerously-promote-on-warm-cache-error": {
		type: "boolean",
		default: false
	},
	"no-promote": {
		type: "boolean",
		default: false
	},
	"warm-cache-no-promote": {
		type: "boolean",
		default: false
	},
	"warm-cache-promotion-delay": { type: "string" },
	"warm-cache-include-fallbacks": {
		type: "boolean",
		default: false
	},
	"traffic-aware-warm-cache": {
		type: "boolean",
		default: false
	},
	"traffic-aware-coverage": { type: "string" },
	"traffic-aware-limit": { type: "string" },
	"traffic-aware-window": { type: "string" },
	"dangerously-promote-on-cdn-warm-error": {
		type: "boolean",
		default: false
	},
	"experimental-warm-cdn-cache": {
		type: "boolean",
		default: false
	},
	"warm-cdn-target": { type: "string" },
	"warm-cdn-concurrency": { type: "string" },
	"warm-cdn-timeout": { type: "string" },
	"warm-cdn-retries": { type: "string" },
	"warm-cdn-discovery-timeout": { type: "string" },
	"warm-cdn-discovery-retries": { type: "string" },
	"warm-cdn-probe-timeout": { type: "string" },
	"warm-cdn-probe-retries": { type: "string" },
	"warm-cdn-certify": {
		type: "boolean",
		default: false
	},
	"warm-cdn-readiness-timeout": { type: "string" },
	"warm-cdn-readiness-retries": { type: "string" },
	"warm-cdn-readiness-probes": { type: "string" },
	"warm-cdn-readiness-probe-delay": { type: "string" },
	"warm-cdn-no-promote": {
		type: "boolean",
		default: false
	},
	"warm-cdn-promotion-delay": { type: "string" },
	"warm-cdn-include-fallbacks": {
		type: "boolean",
		default: false
	},
	"experimental-traffic-aware-warm-cache": {
		type: "boolean",
		default: false
	},
	"experimental-tpr": {
		type: "boolean",
		default: false
	},
	"tpr-coverage": { type: "string" },
	"tpr-limit": { type: "string" },
	"tpr-window": { type: "string" }
};
function parseDeployArgs(args) {
	const { values } = parseArgs({
		args,
		options: deployArgOptions,
		strict: true
	});
	values["dangerously-promote-on-warm-cache-error"] ||= values["dangerously-promote-on-cdn-warm-error"];
	values["warm-cache"] ||= values["experimental-warm-cdn-cache"];
	values["warm-cache-target"] ??= values["warm-cdn-target"];
	values["warm-cache-concurrency"] ??= values["warm-cdn-concurrency"];
	values["warm-cache-timeout"] ??= values["warm-cdn-timeout"];
	values["warm-cache-retries"] ??= values["warm-cdn-retries"];
	values["warm-cache-discovery-timeout"] ??= values["warm-cdn-discovery-timeout"];
	values["warm-cache-discovery-retries"] ??= values["warm-cdn-discovery-retries"];
	values["warm-cache-probe-timeout"] ??= values["warm-cdn-probe-timeout"];
	values["warm-cache-probe-retries"] ??= values["warm-cdn-probe-retries"];
	values["warm-cache-certify"] ||= values["warm-cdn-certify"];
	values["warm-cache-readiness-timeout"] ??= values["warm-cdn-readiness-timeout"];
	values["warm-cache-readiness-retries"] ??= values["warm-cdn-readiness-retries"];
	values["warm-cache-readiness-probes"] ??= values["warm-cdn-readiness-probes"];
	values["warm-cache-readiness-probe-delay"] ??= values["warm-cdn-readiness-probe-delay"];
	values["warm-cache-no-promote"] ||= values["warm-cdn-no-promote"];
	values["warm-cache-promotion-delay"] ??= values["warm-cdn-promotion-delay"];
	if (values["warm-cache-include-fallbacks"] || values["warm-cdn-include-fallbacks"]) console.warn("[vinext] --warm-cache-include-fallbacks is deprecated and has no effect.");
	values["traffic-aware-warm-cache"] ||= values["experimental-traffic-aware-warm-cache"];
	const trafficAwareWarmCache = values["traffic-aware-warm-cache"] || values["experimental-tpr"];
	const warming = values["warm-cache"] || trafficAwareWarmCache;
	if (values["warm-cache-certify"] && !warming) throw new Error("--warm-cache-certify requires --warm-cache or --traffic-aware-warm-cache.");
	if (values["warm-cache-target"] && !warming) throw new Error("--warm-cache-target requires --warm-cache or --traffic-aware-warm-cache.");
	function parseIntArg(name, raw) {
		if (!raw) return void 0;
		const n = parseInt(raw, 10);
		if (isNaN(n)) {
			console.error(`  --${name} must be a number (got: ${raw})`);
			process.exit(1);
		}
		return n;
	}
	return {
		help: values.help,
		preview: values.preview,
		env: values.env?.trim() || void 0,
		name: values.name?.trim() || void 0,
		config: values.config?.trim() || void 0,
		viteConfig: values["vite-config"]?.trim() || void 0,
		skipBuild: values["skip-build"],
		dryRun: values["dry-run"],
		verbose: values.verbose,
		prerenderAll: values["prerender-all"],
		prerenderConcurrency: values["prerender-concurrency"] === void 0 ? void 0 : parsePositiveIntegerArg(values["prerender-concurrency"], "--prerender-concurrency"),
		warmCdnCache: values["warm-cache"],
		warmCdnTarget: values["warm-cache-target"] === void 0 ? void 0 : validateCdnWarmTarget(values["warm-cache-target"]),
		warmCdnConcurrency: values["warm-cache-concurrency"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-concurrency"], "--warm-cache-concurrency"),
		warmCdnTimeout: values["warm-cache-timeout"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-timeout"], "--warm-cache-timeout"),
		warmCdnRetries: values["warm-cache-retries"] === void 0 ? void 0 : parseNonNegativeIntegerArg(values["warm-cache-retries"], "--warm-cache-retries"),
		warmCdnDiscoveryTimeout: values["warm-cache-discovery-timeout"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-discovery-timeout"], "--warm-cache-discovery-timeout"),
		warmCdnDiscoveryRetries: values["warm-cache-discovery-retries"] === void 0 ? void 0 : parseNonNegativeIntegerArg(values["warm-cache-discovery-retries"], "--warm-cache-discovery-retries"),
		warmCdnProbeTimeout: values["warm-cache-probe-timeout"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-probe-timeout"], "--warm-cache-probe-timeout"),
		warmCdnProbeRetries: values["warm-cache-probe-retries"] === void 0 ? void 0 : parseNonNegativeIntegerArg(values["warm-cache-probe-retries"], "--warm-cache-probe-retries"),
		warmCdnCertify: values["warm-cache-certify"],
		warmCdnReadinessTimeout: values["warm-cache-readiness-timeout"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-readiness-timeout"], "--warm-cache-readiness-timeout"),
		warmCdnReadinessRetries: values["warm-cache-readiness-retries"] === void 0 ? void 0 : parseNonNegativeIntegerArg(values["warm-cache-readiness-retries"], "--warm-cache-readiness-retries"),
		warmCdnReadinessProbes: values["warm-cache-readiness-probes"] === void 0 ? void 0 : parsePositiveIntegerArg(values["warm-cache-readiness-probes"], "--warm-cache-readiness-probes"),
		warmCdnReadinessProbeDelay: values["warm-cache-readiness-probe-delay"] === void 0 ? void 0 : validateTimerDelay(parseNonNegativeIntegerArg(values["warm-cache-readiness-probe-delay"], "--warm-cache-readiness-probe-delay"), "--warm-cache-readiness-probe-delay", values["warm-cache-readiness-probe-delay"]),
		dangerouslyPromoteOnCdnWarmError: values["dangerously-promote-on-warm-cache-error"],
		warmCdnPromote: !values["no-promote"] && !values["warm-cache-no-promote"],
		warmCdnPromotionDelay: values["warm-cache-promotion-delay"] === void 0 ? void 0 : validatePromotionDelay(parseNonNegativeIntegerArg(values["warm-cache-promotion-delay"], "--warm-cache-promotion-delay"), values["warm-cache-promotion-delay"]),
		experimentalTPR: trafficAwareWarmCache,
		tprCoverage: parseIntArg("traffic-aware-coverage", values["traffic-aware-coverage"] ?? values["tpr-coverage"]),
		tprLimit: parseIntArg("traffic-aware-limit", values["traffic-aware-limit"] ?? values["tpr-limit"]),
		tprWindow: parseIntArg("traffic-aware-window", values["traffic-aware-window"] ?? values["tpr-window"])
	};
}
/**
* Run a function with `process.env.CLOUDFLARE_ENV` set to the given value,
* restoring the previous state (whether set or absent) after the function
* resolves or throws.
*
* The `@cloudflare/vite-plugin` reads `CLOUDFLARE_ENV` from `process.env` to
* drive the multi-environment merge applied to the emitted `wrangler.json`.
* Without this propagation the `--env <name>` CLI flag is silently ignored at
* build time and the top-level config is emitted regardless. See issue #1210.
*
* Passing `undefined` is a no-op; the callback runs with `process.env` untouched.
*/
async function withCloudflareEnv(env, fn) {
	if (env === void 0 || env === "") return fn();
	const hadPrev = "CLOUDFLARE_ENV" in process.env;
	const prev = process.env.CLOUDFLARE_ENV;
	process.env.CLOUDFLARE_ENV = env;
	try {
		return await fn();
	} finally {
		if (hadPrev) process.env.CLOUDFLARE_ENV = prev;
		else delete process.env.CLOUDFLARE_ENV;
	}
}
/** Cloudflare Vite Plugin reads this flag when evaluating the typed config and emitting Build Output. */
async function withCloudflarePreviewBuild(fn) {
	const hadPrevious = "CLOUDFLARE_PREVIEW_BUILD" in process.env;
	const previous = process.env.CLOUDFLARE_PREVIEW_BUILD;
	process.env.CLOUDFLARE_PREVIEW_BUILD = "true";
	try {
		return await fn();
	} finally {
		if (hadPrevious) process.env.CLOUDFLARE_PREVIEW_BUILD = previous;
		else delete process.env.CLOUDFLARE_PREVIEW_BUILD;
	}
}
async function loadProjectViteApi(root) {
	let vitePath;
	try {
		vitePath = createRequire(path.join(root, "package.json")).resolve("vite");
	} catch {
		vitePath = "vite";
	}
	return await (vitePath === "vite" ? import(vitePath) : import(pathToFileURL(vitePath).href));
}
async function loadProjectWranglerApi(root) {
	const req = createRequire(path.join(root, "package.json"));
	let wranglerPath;
	try {
		wranglerPath = req.resolve("wrangler");
	} catch {
		const cloudflarePluginPath = req.resolve("@cloudflare/vite-plugin");
		wranglerPath = createRequire(cloudflarePluginPath).resolve("wrangler");
	}
	return await import(
		/* @vite-ignore */
		pathToFileURL(wranglerPath).href
);
}
function resolveViteBuildMode(deploymentTool, env) {
	return deploymentTool === "cf" ? env ?? "production" : "production";
}
async function loadDeployViteConfigMetadata(root, mode, configFile) {
	const plugins = (await (await loadProjectViteApi(root)).loadConfigFromFile({
		command: "build",
		mode
	}, configFile, root))?.config.plugins;
	return {
		cacheConfig: await findVinextCacheConfigInPlugins(plugins),
		nextConfig: await findVinextNextConfigInPlugins(plugins),
		prerenderConfig: await findVinextPrerenderConfigInPlugins(plugins),
		routeRootConfig: await findVinextRouteRootConfigInPlugins(plugins)
	};
}
async function runBuild(info, env, mode, configFile) {
	console.log("\n  Building for Cloudflare Workers...\n");
	const { createBuilder } = await loadProjectViteApi(info.root);
	let completed = false;
	await withCloudflareEnv(env, async () => {
		const invocation = { onComplete() {
			completed = true;
		} };
		await (await createBuilder({
			root: info.root,
			mode,
			configFile,
			[VINEXT_BUILD_LIFECYCLE_CONFIG]: invocation
		})).buildApp();
	});
	if (!completed) throw new Error("[vinext] The Cloudflare build lifecycle did not complete.");
}
function validateWranglerEnvName(env) {
	if (env.includes("\0")) throw new Error("Wrangler environment names cannot contain null bytes.");
	return env;
}
function buildWranglerDeployArgs(options) {
	const args = ["deploy"];
	const env = options.env || (options.preview ? "preview" : void 0);
	if (options.config) args.push("--config", options.config);
	if (options.name) args.push("--name", options.name);
	if (env) args.push("--env", validateWranglerEnvName(env));
	return {
		args,
		env
	};
}
function resolveDeploymentTool(root) {
	return fs.existsSync(path.join(root, "cloudflare.config.ts")) ? "cf" : "wrangler";
}
function isCfCliInstalled(root, resolvePackageJson = (projectRoot) => {
	try {
		return createRequire(path.join(projectRoot, "package.json")).resolve("cf/package.json");
	} catch {
		return findInNodeModules(projectRoot, "cf/package.json");
	}
}) {
	return resolvePackageJson(root) !== null;
}
function buildCfDeployArgs(options) {
	const mode = options.env || (options.preview ? "preview" : void 0);
	const isPreviewDeploy = options.target?.type === "preview";
	const args = isPreviewDeploy ? ["previews", "deploy"] : ["deploy"];
	if (isPreviewDeploy && options.target?.name) args.push(options.target.name);
	args.push("--prebuilt");
	if (mode) args.push("--mode", validateWranglerEnvName(mode));
	return {
		args,
		mode
	};
}
/**
* Resolve Wrangler's JavaScript CLI entrypoint in node_modules.
*
* Invoking the JavaScript file through `process.execPath` avoids the `.cmd`
* shim and command shell that package managers create on Windows.
*/
function resolveWranglerBin(root, resolvePackageJson = (projectRoot) => {
	try {
		return createRequire(path.join(projectRoot, "package.json")).resolve("wrangler/package.json");
	} catch {
		return findInNodeModules(projectRoot, "wrangler/package.json");
	}
}) {
	const packageJsonPath = resolvePackageJson(root);
	if (packageJsonPath) {
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
		const bin = typeof packageJson.bin === "string" ? packageJson.bin : packageJson.bin?.wrangler;
		if (bin) return path.resolve(path.dirname(packageJsonPath), bin);
	}
	return path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
}
function resolveCfBin(root, resolvePackageJson = (projectRoot) => {
	try {
		return createRequire(path.join(projectRoot, "package.json")).resolve("cf/package.json");
	} catch {
		return findInNodeModules(projectRoot, "cf/package.json");
	}
}) {
	const packageJsonPath = resolvePackageJson(root);
	if (packageJsonPath) {
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
		const bin = typeof packageJson.bin === "string" ? packageJson.bin : packageJson.bin?.cf;
		if (bin) return path.resolve(path.dirname(packageJsonPath), bin);
	}
	return path.join(root, "node_modules", "cf", "bin", "cf");
}
function buildNodeCliInvocation(scriptPath, args, nodeExecutable = process.execPath) {
	return {
		file: nodeExecutable,
		args: [scriptPath, ...args]
	};
}
function buildWranglerInvocation(root, options, nodeExecutable = process.execPath) {
	const wranglerBin = resolveWranglerBin(root);
	const { args, env } = buildWranglerDeployArgs(options);
	return {
		...buildNodeCliInvocation(wranglerBin, args, nodeExecutable),
		env
	};
}
async function runWranglerDeploy(root, options, execute = spawn) {
	if (options.promote === false) return runWranglerVersionUpload(root, options).previewUrl ?? "(Preview URL not detected in wrangler output)";
	const spawnOptions = {
		cwd: root,
		stdio: [
			"inherit",
			"pipe",
			"pipe"
		],
		shell: false
	};
	const { file, args, env } = buildWranglerInvocation(root, options);
	if (env) console.log(`\n  Deploying to env: ${env}...`);
	else console.log("\n  Deploying to production...");
	const child = execute(file, args, spawnOptions);
	let output = "";
	child.stdout?.on("data", (chunk) => {
		const text = chunk.toString();
		output += text;
		process.stdout.write(text);
	});
	child.stderr?.on("data", (chunk) => {
		const text = chunk.toString();
		output += text;
		process.stderr.write(text);
	});
	await new Promise((resolve, reject) => {
		child.once("error", reject);
		child.once("close", (code, signal) => {
			if (code === 0) {
				resolve();
				return;
			}
			const exitReason = signal ? `signal ${signal}` : `exit code ${code ?? "unknown"}`;
			reject(/* @__PURE__ */ new Error(`Wrangler deploy failed with ${exitReason}.`));
		});
	});
	return parseWorkerDeploymentUrl(output) ?? "(URL not detected in wrangler output)";
}
async function runCfDeploy(root, options, execute = spawn) {
	const { args, mode } = buildCfDeployArgs(options);
	const isPreview = options.target?.type === "preview";
	console.log(mode ? `\n  Deploying ${isPreview ? "Preview " : ""}Build Output in mode: ${mode}...` : "\n  Deploying Build Output...");
	const child = execute(process.execPath, [resolveCfBin(root), ...args], {
		cwd: root,
		stdio: [
			"inherit",
			"pipe",
			"pipe"
		],
		shell: false
	});
	let output = "";
	let stdout = "";
	child.stdout?.on("data", (chunk) => {
		const text = chunk.toString();
		output += text;
		stdout += text;
		process.stdout.write(text);
	});
	child.stderr?.on("data", (chunk) => {
		const text = chunk.toString();
		output += text;
		process.stderr.write(text);
	});
	await new Promise((resolve, reject) => {
		child.once("error", reject);
		child.once("close", (code, signal) => {
			if (code === 0) resolve();
			else reject(/* @__PURE__ */ new Error(`cf ${isPreview ? "previews deploy" : "deploy"} failed with ${signal ? `signal ${signal}` : `exit code ${code ?? "unknown"}`}.`));
		});
	});
	if (isPreview) return parseCfPreviewUrl(stdout) ?? parseWorkerDeploymentUrl(output) ?? "(Preview URL not detected in cf output)";
	return parseWorkerDeploymentUrl(output) ?? "(URL not detected in cf output)";
}
/** `cf previews deploy` prints a JSON result; prefer the named Preview URL over the deployment URL. */
function parseCfPreviewUrl(stdout) {
	const text = stripVTControlCharacters(stdout);
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start === -1 || end < start) return null;
	let result;
	try {
		result = JSON.parse(text.slice(start, end + 1));
	} catch {
		return null;
	}
	for (const urls of [result.preview_urls, result.deployment_urls]) if (Array.isArray(urls) && typeof urls[0] === "string") return urls[0];
	return null;
}
function hasCdnWarmRequests(plan) {
	return plan.paths.length + (plan.pagesDataPaths?.length ?? 0) + (plan.routeHandlerPaths?.length ?? 0) + plan.rscPaths.length + plan.loadingShellPaths.length > 0;
}
function selectTPRWarmPlan(plan, traffic, coverage, limit) {
	const canonical = (pathname) => normalizePathTrailingSlash(pathname, false);
	const resolved = new Set(Object.entries(plan.routePatterns ?? {}).map(([pathname, route]) => canonical(route.cacheabilityProbe?.concretePathname ?? pathname)));
	const requestsByPath = /* @__PURE__ */ new Map();
	for (const { path, requests } of traffic) {
		const pathname = canonical(path);
		if (!resolved.has(pathname)) continue;
		requestsByPath.set(pathname, (requestsByPath.get(pathname) ?? 0) + requests);
	}
	const selected = new Set(selectRoutes(Array.from(requestsByPath, ([path, requests]) => ({
		path,
		requests
	})).sort((a, b) => b.requests - a.requests), coverage, limit).routes.map(({ path }) => path));
	const includes = (pathname) => selected.has(canonical(plan.routePatterns?.[pathname]?.cacheabilityProbe?.concretePathname ?? pathname));
	const filter = (pathnames) => pathnames?.filter(includes);
	return {
		...plan,
		appPaths: filter(plan.appPaths),
		loadingShellPaths: filter(plan.loadingShellPaths) ?? [],
		pagesDataPaths: filter(plan.pagesDataPaths),
		pagesPaths: filter(plan.pagesPaths),
		paths: filter(plan.paths) ?? [],
		routeHandlerPaths: filter(plan.routeHandlerPaths),
		routePatterns: plan.routePatterns ? Object.fromEntries(Object.entries(plan.routePatterns).filter(([pathname]) => includes(pathname))) : void 0,
		rscPaths: filter(plan.rscPaths) ?? []
	};
}
function projectRequiresRouteCacheabilityProbeManifest(project, cacheConfig) {
	return (project.isAppRouter || project.isPagesRouter) && requiresRouteCacheabilityProbeManifest(cacheConfig);
}
function deploymentWorkerName(options) {
	if (!options.name) throw new Error("Could not detect the Worker name for its deployment.");
	return options.name;
}
function runDeploymentStatus(root, options) {
	return options.deploymentTool === "cf" ? runCfDeploymentStatus(root, {
		name: deploymentWorkerName(options),
		env: options.env,
		verbose: options.verbose
	}) : runWranglerDeploymentStatus(root, options);
}
function runVersionDeploy(root, traffic, options, phase) {
	return options.deploymentTool === "cf" ? runCfVersionDeploy(root, traffic, {
		name: deploymentWorkerName(options),
		env: options.env,
		verbose: options.verbose
	}, phase) : runWranglerVersionDeploy(root, traffic, options, phase);
}
function runTriggersDeploy(root, options) {
	return options.deploymentTool === "cf" ? runCfTriggersDeploy(root, options) : runWranglerTriggersDeploy(root, options);
}
function runVersionUpload(root, options) {
	return options.deploymentTool === "cf" ? runCfVersionUpload(root, options) : runWranglerVersionUpload(root, options);
}
function cdnWarmTargetKey(target) {
	return `${target.kind}\0${target.sourcePathname}`;
}
function requiredCdnWarmTargetKeys(plan, optionalTargetKeys) {
	const keys = /* @__PURE__ */ new Set([
		...plan.paths.map((pathname) => `html\0${pathname}`),
		...plan.pagesDataPaths.map((pathname) => `pages-data\0${pathname}`),
		...(plan.routeHandlerPaths ?? []).map((pathname) => `app-route\0${pathname}`),
		...plan.rscPaths.map((pathname) => `rsc-full\0${pathname}`),
		...plan.loadingShellPaths.map((pathname) => `rsc-loading-shell\0${pathname}`)
	]);
	if (optionalTargetKeys) for (const key of optionalTargetKeys) keys.delete(key);
	return keys;
}
async function deployWithCdnWarmup(root, paths, options) {
	if (options.warmCdnTarget !== void 0) options = {
		...options,
		warmCdnTarget: validateCdnWarmTarget(options.warmCdnTarget)
	};
	if (options.warmCdnDiscoveryTimeout !== void 0) parsePositiveIntegerArg(String(options.warmCdnDiscoveryTimeout), "--warm-cache-discovery-timeout");
	if (options.warmCdnDiscoveryRetries !== void 0) parseNonNegativeIntegerArg(String(options.warmCdnDiscoveryRetries), "--warm-cache-discovery-retries");
	if (options.warmCdnProbeTimeout !== void 0) parsePositiveIntegerArg(String(options.warmCdnProbeTimeout), "--warm-cache-probe-timeout");
	if (options.warmCdnProbeRetries !== void 0) parseNonNegativeIntegerArg(String(options.warmCdnProbeRetries), "--warm-cache-probe-retries");
	if (options.warmCdnReadinessTimeout !== void 0) parsePositiveIntegerArg(String(options.warmCdnReadinessTimeout), "--warm-cache-readiness-timeout");
	if (options.warmCdnReadinessRetries !== void 0) parseNonNegativeIntegerArg(String(options.warmCdnReadinessRetries), "--warm-cache-readiness-retries");
	if (options.warmCdnReadinessProbes !== void 0) parsePositiveIntegerArg(String(options.warmCdnReadinessProbes), "--warm-cache-readiness-probes");
	if (options.warmCdnReadinessProbeDelay !== void 0) validateTimerDelay(options.warmCdnReadinessProbeDelay, "--warm-cache-readiness-probe-delay");
	if (options.warmCdnPromotionDelay !== void 0) validatePromotionDelay(options.warmCdnPromotionDelay);
	if (options.cacheabilityProbe) return deployWithCacheabilityProbe(root, options);
	return deployUploadedVersionWithCdnWarmup(root, paths, options);
}
async function deployUploadedVersionWithCdnWarmup(root, paths, options) {
	const allowUnverifiedPromotion = options.dangerouslyPromoteOnCdnWarmError === true && options.warmCdnCertify !== true;
	let deploymentId = options.deploymentId;
	let expectedBuildId = options.expectedBuildId;
	let expectedRscBuildId = options.expectedRscBuildId;
	const hasPreparedWarmPlan = options.uploadedVersion !== void 0;
	let warmPlanDiscovered = hasPreparedWarmPlan || options.discoverWarmPlan === void 0;
	let remainingWarmPlan = {
		loadingShellPaths: [...options.loadingShellPaths ?? []],
		pagesDataPaths: [...options.pagesDataPaths ?? []],
		paths: [...paths],
		routeHandlerPaths: [...options.routeHandlerPaths ?? []],
		routePatterns: options.routePatterns ? { ...options.routePatterns } : void 0,
		rscPaths: [...options.rscPaths ?? []]
	};
	let discoveredWarmRequests = remainingWarmPlan.paths.length + remainingWarmPlan.pagesDataPaths.length + (remainingWarmPlan.routeHandlerPaths?.length ?? 0) + remainingWarmPlan.rscPaths.length + remainingWarmPlan.loadingShellPaths.length;
	const prepareWarmPlan = (plan) => {
		if (plan.paths.length === 0 && plan.pagesDataPaths.length === 0 && (plan.routeHandlerPaths?.length ?? 0) === 0 || expectedBuildId !== void 0) return plan;
		if (!allowUnverifiedPromotion) {
			const warmupKind = plan.paths.length > 0 ? "CDN HTML warmup" : plan.pagesDataPaths.length > 0 ? "CDN Pages data warmup" : "CDN Route Handler warmup";
			throw new Error(`${warmupKind} requires a CDN adapter that declares build-identity response headers. Configure that adapter capability or deploy without --warm-cache.`);
		}
		console.warn(`  CDN warmup: skipping ${plan.paths.length} HTML, ${plan.pagesDataPaths.length} Pages data, and ${plan.routeHandlerPaths?.length ?? 0} Route Handler request(s) because the CDN adapter does not declare build-identity response headers.`);
		return {
			...plan,
			pagesDataPaths: [],
			paths: [],
			routeHandlerPaths: []
		};
	};
	const discoverWarmPlan = async (targetUrl, headers) => {
		if (!options.discoverWarmPlan) return;
		const discovered = await options.discoverWarmPlan({
			headers,
			targetUrl
		});
		const plan = options.selectWarmPlan?.(discovered) ?? discovered;
		deploymentId = plan.deploymentId;
		expectedBuildId = plan.buildIdentity;
		expectedRscBuildId = plan.rscBuildId;
		remainingWarmPlan = {
			loadingShellPaths: [...plan.loadingShellPaths],
			pagesDataPaths: [...plan.pagesDataPaths ?? []],
			paths: [...plan.paths],
			routeHandlerPaths: [...plan.routeHandlerPaths ?? []],
			routePatterns: plan.routePatterns ? { ...plan.routePatterns } : void 0,
			rscPaths: [...plan.rscPaths]
		};
		discoveredWarmRequests = remainingWarmPlan.paths.length + remainingWarmPlan.pagesDataPaths.length + (remainingWarmPlan.routeHandlerPaths?.length ?? 0) + remainingWarmPlan.rscPaths.length + remainingWarmPlan.loadingShellPaths.length;
		warmPlanDiscovered = true;
	};
	if (!options.discoverWarmPlan || hasPreparedWarmPlan) remainingWarmPlan = prepareWarmPlan(remainingWarmPlan);
	const upload = options.uploadedVersion ?? runVersionUpload(root, options);
	const wranglerOptions = resolveDeploymentControlPlaneOptions(options, upload);
	const warmUploadedVersion = (targetUrl, headers, propagatingTarget = false, plan = {
		loadingShellPaths: remainingWarmPlan.loadingShellPaths,
		pagesDataPaths: remainingWarmPlan.pagesDataPaths,
		paths: remainingWarmPlan.paths,
		routeHandlerPaths: remainingWarmPlan.routeHandlerPaths,
		routePatterns: remainingWarmPlan.routePatterns,
		rscPaths: remainingWarmPlan.rscPaths
	}, requireCacheHit = false) => warmCdnCache({
		targetUrl,
		paths: plan.paths,
		headers,
		propagatingTarget,
		deploymentId,
		expectedBuildId,
		expectedRscBuildId,
		loadingShellPaths: plan.loadingShellPaths,
		pagesDataPaths: plan.pagesDataPaths,
		routeHandlerPaths: plan.routeHandlerPaths,
		routePatterns: plan.routePatterns,
		rscPaths: plan.rscPaths,
		concurrency: options.warmCdnConcurrency,
		timeoutMs: options.warmCdnTimeout,
		retries: options.warmCdnRetries,
		retrySkippedTargetKeys: propagatingTarget && hasPreparedWarmPlan ? requiredCdnWarmTargetKeys(plan, options.optionalWarmTargetKeys) : void 0,
		requireCacheHit,
		strict: requireCacheHit || !allowUnverifiedPromotion,
		statusSource: options.statusSource
	});
	const wranglerConfig = options.deploymentTool === "cf" ? null : parseWranglerConfig(root, options.config);
	let deploymentStatus;
	try {
		deploymentStatus = runDeploymentStatus(root, wranglerOptions);
	} catch (error) {
		if (!hasPreparedWarmPlan) throw error;
		throw new StagedWarmupError(formatUnknownError(error), { cause: error });
	}
	if (options.expectedDeploymentState && !deploymentStateEquals(deploymentStatus, options.expectedDeploymentState)) throw new StagedWarmupError("Two-stage CDN warming stopped because Worker deployment traffic or deployment identity changed before the final version could be staged. No final version was promoted.");
	const stagingTraffic = getZeroPercentStagingTraffic(deploymentStatus, upload.versionId);
	if (hasPreparedWarmPlan && !stagingTraffic) throw new StagedWarmupError("Two-stage CDN warming stopped because Worker deployment traffic changed before the final version could be staged. No final version was promoted.");
	let staged = null;
	let triggersDeployedUrl = options.triggersDeployedUrl ?? null;
	let stagedCacheFilled = false;
	let stagedDeploymentState = null;
	const initialWarmRequests = options.discoverWarmPlan === void 0 || hasPreparedWarmPlan ? remainingWarmPlan.paths.length + remainingWarmPlan.pagesDataPaths.length + (remainingWarmPlan.routeHandlerPaths?.length ?? 0) + remainingWarmPlan.rscPaths.length + remainingWarmPlan.loadingShellPaths.length : 1;
	let triggersApplied = options.triggersAlreadyApplied === true;
	function applyTriggers() {
		if (triggersApplied) return;
		triggersDeployedUrl = runTriggersDeploy(root, wranglerOptions).deployedUrl;
		triggersApplied = true;
	}
	if (stagingTraffic) {
		try {
			staged = runVersionDeploy(root, stagingTraffic, wranglerOptions, "stage");
		} catch (error) {
			throw reconcileVersionDeployFailure(root, wranglerOptions, error, {
				desiredTraffic: stagingTraffic,
				desiredDescription: "The uploaded version is staged at 0% with the previous version still serving 100% traffic; Worker triggers/routes were not changed.",
				priorState: deploymentStatus,
				priorDescription: "Worker deployment traffic was not changed and Worker triggers/routes were not changed."
			});
		}
		try {
			if (hasPreparedWarmPlan) {
				stagedDeploymentState = runDeploymentStatus(root, wranglerOptions);
				if (!deploymentTrafficEquals(stagedDeploymentState.versions, stagingTraffic)) throw new Error("Two-stage CDN warming stopped because Worker deployment traffic changed before production triggers could be applied. No final version was promoted.");
			}
			applyTriggers();
		} catch (error) {
			throw withStagedVersionCleanupNote(error);
		}
		const targetUrl = resolveCdnWarmupTargetUrl(root, triggersDeployedUrl, options) ?? staged.deployedUrl;
		const headers = buildVersionOverrideHeaders(options.name ?? upload.workerName ?? resolveWorkerNameForVersionOverride(wranglerConfig, wranglerOptions), upload.versionId);
		if (targetUrl && headers) try {
			if (!warmPlanDiscovered) {
				console.log("  CDN warmup: discovering paths from the staged Worker version...");
				await discoverWarmPlan(targetUrl, headers);
				remainingWarmPlan = prepareWarmPlan(remainingWarmPlan);
				console.log(`  CDN warmup: discovered ${remainingWarmPlan.paths.length} HTML, ${remainingWarmPlan.pagesDataPaths.length} Pages data, ${remainingWarmPlan.routeHandlerPaths?.length ?? 0} Route Handler, ${remainingWarmPlan.rscPaths.length} RSC, and ${remainingWarmPlan.loadingShellPaths.length} loading-shell request(s).`);
			}
			const stagedWarmPlan = {
				loadingShellPaths: remainingWarmPlan.loadingShellPaths,
				pagesDataPaths: remainingWarmPlan.pagesDataPaths,
				paths: remainingWarmPlan.paths,
				routeHandlerPaths: remainingWarmPlan.routeHandlerPaths,
				routePatterns: remainingWarmPlan.routePatterns,
				rscPaths: remainingWarmPlan.rscPaths
			};
			const stagedWarmRequests = stagedWarmPlan.paths.length + stagedWarmPlan.pagesDataPaths.length + (stagedWarmPlan.routeHandlerPaths?.length ?? 0) + stagedWarmPlan.rscPaths.length + stagedWarmPlan.loadingShellPaths.length;
			if (stagedWarmRequests > 0) {
				console.log("  CDN warmup: waiting for the staged Worker version to become stable...");
				const readiness = await waitForCdnWarmTargetReadiness({
					targetUrl,
					headers,
					plan: stagedWarmPlan,
					prerenderSecret: options.prerenderSecret,
					deploymentId,
					expectedBuildId,
					expectedRscBuildId,
					phaseTimeoutMs: options.warmCdnReadinessTimeout,
					probeIntervalMs: options.warmCdnReadinessProbeDelay,
					requiredConsecutiveSuccesses: options.warmCdnReadinessProbes,
					retries: options.warmCdnReadinessRetries ?? options.warmCdnRetries,
					timeoutMs: options.warmCdnTimeout
				});
				if (!readiness.ready) {
					const message = `CDN warmup could not verify staged Worker readiness: ${readiness.error}.`;
					const noPromoteNote = options.warmCdnPromote === false ? " CDN warmup cannot continue because promotion is disabled and the staged version was not warmed." : "";
					if (!allowUnverifiedPromotion || options.warmCdnPromote === false) throw new Error(`${message}${noPromoteNote}`);
					console.warn(`  ${message} Promoting because the dangerous override is enabled.`);
				} else {
					console.log("  CDN warmup: staged Worker version is stable.");
					const warmResult = await warmUploadedVersion(targetUrl, headers, true, stagedWarmPlan);
					const optionalSkipped = options.optionalWarmTargetKeys ? warmResult.skippedTargets.filter((target) => options.optionalWarmTargetKeys.has(cdnWarmTargetKey(target))).length : 0;
					if ((hasPreparedWarmPlan || options.selectWarmPlan) && options.warmCdnCertify) {
						if (warmResult.warmed + optionalSkipped !== stagedWarmRequests) throw new Error(`CDN warmup cannot certify the staged cache because only ${warmResult.warmed}/${stagedWarmRequests - optionalSkipped} cacheable entries completed their initial fill.`);
					}
					const requiredSkipped = warmResult.skipped - optionalSkipped;
					if (hasPreparedWarmPlan && requiredSkipped > 0) {
						const message = `Two-stage CDN warming could not fill ${requiredSkipped}/${warmResult.total} planned cache entries because Cloudflare refused cache admission.`;
						if (!allowUnverifiedPromotion) throw new Error(message);
						console.warn(`  ${message} Promoting because the dangerous override is enabled.`);
					}
					if (optionalSkipped > 0) console.log(`  CDN warmup: ${optionalSkipped} paired representation${optionalSkipped === 1 ? " remained" : "s remained"} private after ${optionalSkipped === 1 ? "its" : "their"} final render and will not be cached.`);
					remainingWarmPlan = {
						loadingShellPaths: warmResult.retryPlan.loadingShellPaths,
						pagesDataPaths: warmResult.retryPlan.pagesDataPaths,
						paths: warmResult.retryPlan.paths,
						routeHandlerPaths: warmResult.retryPlan.routeHandlerPaths,
						rscPaths: warmResult.retryPlan.rscPaths
					};
					if (options.warmCdnCertify && warmResult.warmed > 0) {
						console.log(`  CDN warmup: certifying ${warmResult.warmed} staged cache entr${warmResult.warmed === 1 ? "y" : "ies"} before promotion...`);
						const certification = await warmUploadedVersion(targetUrl, headers, true, warmResult.warmedPlan, true);
						if (certification.warmed !== warmResult.warmed) throw new Error(`CDN warmup certified ${certification.warmed}/${warmResult.warmed} staged cache entries as reusable.`);
						stagedCacheFilled = true;
					} else stagedCacheFilled = warmResult.warmed > 0;
				}
			}
		} catch (error) {
			throw withStagedVersionCleanupNote(error);
		}
		else if (initialWarmRequests > 0) {
			const message = "CDN warmup failed: pre-traffic warmup needs a production URL and Worker name for version overrides. Configure a route/custom domain and Worker name, or deploy without --warm-cache.";
			if (!allowUnverifiedPromotion) throw new StagedWarmupError(`${message} ${getStagedVersionCleanupNote()}`);
			console.warn(`  ${message} Promoting because the dangerous override is enabled.`);
		}
	} else {
		if (initialWarmRequests > 0) {
			const message = "CDN warmup cannot stage the uploaded Worker at 0% because the current deployment is not exactly one version serving 100% traffic.";
			if (!allowUnverifiedPromotion) throw new Error(`${message} No traffic or triggers were changed.`);
			console.warn(`  ${message} Promoting because the dangerous override is enabled.`);
		}
		console.warn("  CDN warmup: pre-traffic version override skipped because the current deployment is not one version serving 100% traffic.");
	}
	if (options.selectWarmPlan && options.warmCdnCertify && !stagedCacheFilled) {
		const error = /* @__PURE__ */ new Error("CDN warmup cannot succeed because no cache entries were certified.");
		throw staged ? withStagedVersionCleanupNote(error) : error;
	}
	const countRemainingWarmRequests = () => remainingWarmPlan.paths.length + remainingWarmPlan.pagesDataPaths.length + (remainingWarmPlan.routeHandlerPaths?.length ?? 0) + remainingWarmPlan.rscPaths.length + remainingWarmPlan.loadingShellPaths.length;
	if (options.warmCdnPromote === false) {
		if (!staged) throw new Error("CDN warmup cannot skip promotion because the uploaded Worker version could not be staged at 0% traffic. The current deployment must have exactly one version serving 100% traffic.");
		const remainingWarmRequests = countRemainingWarmRequests();
		if (!options.allowEmptyWarmPlan && !hasPreparedWarmPlan && options.discoverWarmPlan && discoveredWarmRequests === 0) throw withStagedVersionCleanupNote(/* @__PURE__ */ new Error("CDN warmup cannot skip promotion because no build-discovered requests were found to warm."));
		if (remainingWarmRequests > 0) throw withStagedVersionCleanupNote(/* @__PURE__ */ new Error(`CDN warmup cannot skip promotion because ${remainingWarmRequests} request(s) remain unwarmed.`));
		if (hasPreparedWarmPlan && stagedDeploymentState) {
			let currentDeployment;
			try {
				currentDeployment = runDeploymentStatus(root, wranglerOptions);
			} catch (error) {
				throw new StagedWarmupError(`${error instanceof Error ? error.message : String(error)} CDN warmup cannot confirm that the uploaded Worker remains staged at 0% traffic; production Worker triggers/routes remain applied. Inspect the active Worker deployment before continuing.`, { cause: error });
			}
			if (!deploymentStateEquals(currentDeployment, stagedDeploymentState)) throw new StagedWarmupError("Two-stage CDN warming stopped because Worker deployment traffic or deployment identity changed before the no-promote handoff. The uploaded Worker is not confirmed staged at 0% traffic; production Worker triggers/routes remain applied.");
		}
		console.log(`  CDN warmup: promotion disabled; uploaded Worker version ${upload.versionId} remains staged at 0% traffic and production Worker triggers/routes remain applied.`);
		return staged.deployedUrl ?? triggersDeployedUrl ?? upload.previewUrl ?? "(URL not detected in wrangler output)";
	}
	let deployed;
	let prePromotionState = null;
	const promotionTraffic = [{
		versionId: upload.versionId,
		percentage: 100
	}];
	let promotionAttempted = false;
	try {
		if (stagedCacheFilled && options.statusSource !== "vinext") {
			const promotionDelay = options.warmCdnPromotionDelay ?? 15e3;
			if (promotionDelay > 0) {
				console.log(`  CDN warmup: waiting ${promotionDelay / 1e3} seconds for cache propagation before promotion...`);
				await setTimeout(promotionDelay);
			}
		}
		if (hasPreparedWarmPlan && stagingTraffic) {
			prePromotionState = runDeploymentStatus(root, wranglerOptions);
			if (!deploymentTrafficEquals(prePromotionState.versions, stagingTraffic) || stagedDeploymentState && !deploymentStateEquals(prePromotionState, stagedDeploymentState)) throw new Error("Two-stage CDN warming stopped because Worker deployment traffic or deployment identity changed before the final version could be promoted. No final version was promoted.");
		}
		promotionAttempted = true;
		deployed = runVersionDeploy(root, promotionTraffic, wranglerOptions, stagedCacheFilled ? "promote-warmed" : "promote-uploaded");
	} catch (error) {
		if (promotionAttempted) throw reconcileVersionDeployFailure(root, wranglerOptions, error, {
			desiredTraffic: promotionTraffic,
			desiredDescription: "The uploaded version is already promoted to 100%; Worker triggers/routes may already have changed.",
			priorState: prePromotionState ?? (stagingTraffic ? {
				deploymentId: null,
				output: "",
				versions: stagingTraffic
			} : deploymentStatus),
			priorDescription: "The uploaded version remains staged at 0% with the previous version still serving 100% traffic; Worker triggers/routes may already have changed."
		});
		throw staged ? withStagedVersionCleanupNote(error) : error;
	}
	try {
		applyTriggers();
	} catch (error) {
		throw withPromotedVersionTriggerNote(error);
	}
	let postPromotionTargetUrl = resolveCdnWarmupTargetUrl(root, triggersDeployedUrl, options) ?? deployed.deployedUrl;
	if (!warmPlanDiscovered && postPromotionTargetUrl) try {
		console.log("  CDN warmup: discovering paths from the promoted Worker version...");
		await discoverWarmPlan(postPromotionTargetUrl);
		remainingWarmPlan = prepareWarmPlan(remainingWarmPlan);
	} catch (error) {
		throw withPromotedVersionWarmupNote(error);
	}
	if (countRemainingWarmRequests() > 0) {
		const targetUrl = postPromotionTargetUrl;
		if (targetUrl) try {
			await warmUploadedVersion(targetUrl, void 0, true, remainingWarmPlan);
		} catch (error) {
			throw withPromotedVersionWarmupNote(error);
		}
		else if (!allowUnverifiedPromotion) throw withPromotedVersionWarmupNote(/* @__PURE__ */ new Error("CDN warmup failed: no production URL could be inferred from wrangler config or output. Configure a route/custom domain, ensure Wrangler prints a workers.dev URL, or deploy without --warm-cache."));
		else console.warn("  CDN warmup skipped: no production URL could be inferred after promotion; the dangerous override was enabled.");
	}
	return deployed.deployedUrl ?? triggersDeployedUrl ?? staged?.deployedUrl ?? upload.previewUrl ?? "(URL not detected in wrangler output)";
}
function deploymentTrafficEquals(actual, expected) {
	const normalize = (traffic) => [...traffic].sort((a, b) => a.versionId.localeCompare(b.versionId));
	const normalizedActual = normalize(actual);
	const normalizedExpected = normalize(expected);
	return normalizedActual.length === normalizedExpected.length && normalizedActual.every((version, index) => version.versionId === normalizedExpected[index]?.versionId && version.percentage === normalizedExpected[index]?.percentage);
}
function deploymentStateEquals(actual, expected) {
	if (expected.deploymentId !== null && actual.deploymentId !== expected.deploymentId) return false;
	return deploymentTrafficEquals(actual.versions, expected.versions);
}
function reconcileVersionDeployFailure(root, options, error, expected) {
	const message = error instanceof Error ? error.message : String(error);
	let reconciliation;
	let mayNeedCleanup = true;
	try {
		const current = runDeploymentStatus(root, options);
		if (deploymentTrafficEquals(current.versions, expected.desiredTraffic)) reconciliation = expected.desiredDescription;
		else if (deploymentStateEquals(current, expected.priorState)) {
			reconciliation = expected.priorDescription;
			mayNeedCleanup = false;
		} else reconciliation = "Worker deployment state differs from both the requested and prior state, so the deployment outcome is unknown or another deployment changed it.";
	} catch (reconciliationError) {
		reconciliation = `Worker deployment status could not be read after the command failed, so the deployment outcome is unknown (${reconciliationError instanceof Error ? reconciliationError.message : String(reconciliationError)}).`;
	}
	const detail = `${message} ${reconciliation}`;
	return mayNeedCleanup ? new StagedWarmupError(detail, { cause: error }) : new Error(detail, { cause: error });
}
function assertDeploymentStateUnchanged(root, options, expected, message) {
	if (!deploymentStateEquals(runDeploymentStatus(root, options), expected)) throw new Error(message);
}
async function deployWithCacheabilityProbe(root, options) {
	if (!options.discoverWarmPlan) throw new Error("Two-stage CDN warming requires staged Worker route discovery before cacheability probing.");
	const prerenderSecret = readPrerenderSecret(root);
	const probeUpload = runVersionUpload(root, options);
	const wranglerOptions = resolveDeploymentControlPlaneOptions(options, probeUpload);
	const initialDeployment = runDeploymentStatus(root, wranglerOptions);
	const probeTraffic = getZeroPercentStagingTraffic(initialDeployment, probeUpload.versionId);
	if (!probeTraffic) throw new Error("Two-stage CDN warming cannot stage the probe Worker at 0% because the current deployment is not exactly one version serving 100% traffic. No traffic or triggers were changed.");
	let stagedProbe;
	try {
		stagedProbe = runVersionDeploy(root, probeTraffic, wranglerOptions, "stage");
	} catch (error) {
		throw reconcileVersionDeployFailure(root, wranglerOptions, error, {
			desiredTraffic: probeTraffic,
			desiredDescription: "The probe version is staged at 0% with the previous version still serving 100% traffic; production Worker triggers/routes were not changed.",
			priorState: initialDeployment,
			priorDescription: "Worker deployment traffic was not changed and production Worker triggers/routes were not changed."
		});
	}
	let stagedProbeDeployment;
	try {
		stagedProbeDeployment = runDeploymentStatus(root, wranglerOptions);
		if (!deploymentTrafficEquals(stagedProbeDeployment.versions, probeTraffic)) throw new Error("Two-stage CDN warming stopped because Worker deployment traffic changed immediately after the probe version was staged.");
	} catch (error) {
		throw new StagedWarmupError(`${error instanceof Error ? error.message : String(error)} The probe staging command completed, but its current deployment state could not be confirmed; production Worker triggers/routes were not changed. Inspect the active Worker deployment and remove the staged probe version if necessary.`, { cause: error });
	}
	let prepared;
	try {
		const targetUrl = resolveCdnWarmupTargetUrl(root, stagedProbe.deployedUrl ?? probeUpload.previewUrl, options);
		const wranglerConfig = options.deploymentTool === "cf" ? null : parseWranglerConfig(root, wranglerOptions.config);
		const headers = buildVersionOverrideHeaders(options.name ?? probeUpload.workerName ?? resolveWorkerNameForVersionOverride(wranglerConfig, wranglerOptions), probeUpload.versionId);
		if (!targetUrl || !headers) throw new Error("Two-stage CDN warming needs a production URL and Worker name for version-overridden cacheability probes.");
		console.log("  CDN warmup: discovering paths from the staged probe Worker...");
		const discovered = await options.discoverWarmPlan({
			headers,
			targetUrl
		});
		if (!discovered.buildId) throw new Error("Two-stage CDN warming requires the staged discovery result to match dist/server/BUILD_ID.");
		if (!discovered.buildIdentity) throw new Error("Two-stage CDN warming requires a CDN adapter that exposes the application build identity.");
		const plan = {
			...discovered,
			appPaths: discovered.appPaths ? [...discovered.appPaths] : void 0,
			fallbackRoutePatterns: discovered.fallbackRoutePatterns ? [...discovered.fallbackRoutePatterns] : void 0,
			loadingShellPaths: [...discovered.loadingShellPaths],
			pagesDataPaths: [...discovered.pagesDataPaths ?? []],
			pagesPaths: discovered.pagesPaths ? [...discovered.pagesPaths] : void 0,
			paths: [...discovered.paths],
			routeHandlerPaths: [...discovered.routeHandlerPaths ?? []],
			routePatterns: discovered.routePatterns ? { ...discovered.routePatterns } : void 0,
			rscPaths: [...discovered.rscPaths]
		};
		if (!plan.appPaths && !plan.pagesPaths) throw new Error("Two-stage CDN warming requires staged discovery to report App or Pages route ownership.");
		const ownedHtmlPaths = /* @__PURE__ */ new Set([...plan.appPaths ?? [], ...plan.pagesPaths ?? []]);
		plan.paths = plan.paths.filter((pathname) => ownedHtmlPaths.has(pathname));
		const targets = await createCdnWarmTargets({
			deploymentId: plan.deploymentId,
			headers,
			loadingShellPaths: plan.loadingShellPaths,
			pagesDataPaths: plan.pagesDataPaths,
			paths: plan.paths,
			routeHandlerPaths: plan.routeHandlerPaths,
			routePatterns: plan.routePatterns,
			rscPaths: plan.rscPaths
		});
		const routePatternCount = new Set(targets.flatMap((target) => target.route ? [`${target.route.kind}\0${target.route.pattern}`] : [])).size;
		const concreteRoutePathCount = new Set(targets.flatMap((target) => target.route ? [`${target.route.kind}\0${target.route.pattern}\0${target.route.cacheabilityProbe?.concretePathname ?? cacheabilityRoutePathname(target.pathname, target.kind)}`] : [])).size;
		if (targets.length > 0) {
			console.log("  CDN warmup: waiting for the staged probe Worker to become stable...");
			const readiness = await waitForCdnWarmTargetReadiness({
				targetUrl,
				headers,
				plan,
				prerenderSecret,
				deploymentId: plan.deploymentId,
				expectedBuildId: plan.buildIdentity,
				expectedRscBuildId: plan.rscBuildId,
				phaseTimeoutMs: options.warmCdnReadinessTimeout,
				probeIntervalMs: options.warmCdnReadinessProbeDelay,
				requiredConsecutiveSuccesses: options.warmCdnReadinessProbes,
				retries: options.warmCdnReadinessRetries ?? options.warmCdnRetries,
				timeoutMs: options.warmCdnTimeout
			});
			if (!readiness.ready) throw new Error(`Two-stage CDN warming could not verify staged probe Worker readiness: ${readiness.error}.`);
			console.log(`  CDN warmup: probing ${concreteRoutePathCount} concrete route path${concreteRoutePathCount === 1 ? "" : "s"} once across ${routePatternCount} pattern${routePatternCount === 1 ? "" : "s"}; filtering ${targets.length} candidate warm request identit${targets.length === 1 ? "y" : "ies"}...`);
		} else {
			const fallbackPatternCount = plan.fallbackRoutePatterns?.length ?? 0;
			console.log(fallbackPatternCount > 0 ? `  CDN warmup: embedding ${fallbackPatternCount} on-demand static route pattern${fallbackPatternCount === 1 ? "" : "s"} without a speculative render.` : "  CDN warmup: no page request identities were discovered; embedding an empty fail-closed cacheability manifest.");
		}
		const probeProgress = new CdnOperationProgress();
		let probe;
		try {
			probe = await probeStagedWorkerCacheability({
				buildId: discovered.buildId,
				concurrency: options.warmCdnConcurrency,
				expectedResponseBuildId: plan.buildIdentity,
				fallbackRoutePatterns: plan.fallbackRoutePatterns,
				loadingBoundaryRoutePatterns: plan.loadingBoundaryRoutePatterns,
				phaseTimeoutMs: options.warmCdnProbeTimeout ?? 12e4,
				retries: options.warmCdnProbeRetries ?? options.warmCdnRetries ?? 2,
				retryDelayMs: DEFAULT_CACHEABILITY_PROBE_RETRY_DELAY_MS,
				root,
				targets,
				targetUrl,
				timeoutMs: options.warmCdnTimeout,
				onProgress(progress) {
					probeProgress.update(progress.completed, progress.total, `${progress.static} static, ${progress.dynamic} dynamic, ${progress.skipped} skipped`, "Probing route cacheability");
				}
			});
		} finally {
			probeProgress.finish();
		}
		console.log(`  CDN warmup: classified ${probe.classified} route pattern${probe.classified === 1 ? "" : "s"} with ${probe.probed} render probe${probe.probed === 1 ? "" : "s"}; ${probe.dynamic} observed dynamic and ${probe.skipped} excluded by pattern-wide proof.`);
		if (probe.failures.length > 0) throw new Error(`Two-stage CDN warming failed to classify ${probe.failures.length}/${concreteRoutePathCount} concrete route paths after ${probe.probed} render probe(s). First failure: ${probe.failures[0]}`);
		const finalPlan = {
			...plan,
			loadingShellPaths: probe.cacheableTargets.filter((target) => target.kind === "rsc-loading-shell").map((target) => target.sourcePathname),
			pagesDataPaths: probe.cacheableTargets.filter((target) => target.kind === "pages-data").map((target) => target.sourcePathname),
			paths: probe.cacheableTargets.filter((target) => target.kind === "html").map((target) => target.sourcePathname),
			routeHandlerPaths: probe.cacheableTargets.filter((target) => target.kind === "app-route").map((target) => target.sourcePathname),
			rscPaths: probe.cacheableTargets.filter((target) => target.kind === "rsc-full").map((target) => target.sourcePathname)
		};
		const selectedFinalPlan = options.selectWarmPlan?.(finalPlan) ?? finalPlan;
		assertDeploymentStateUnchanged(root, wranglerOptions, stagedProbeDeployment, "Two-stage CDN warming stopped because Worker deployment traffic or deployment identity changed while cacheability was being probed. No final version was promoted.");
		const finalConfig = writeCacheabilityManifestArtifact(root, options.config, probe.manifest, options.deploymentTool);
		const finalUpload = runVersionUpload(root, {
			...options,
			config: options.deploymentTool === "cf" ? options.config : finalConfig
		});
		prepared = {
			optionalWarmTargetKeys: new Set(probe.speculativeTargets.map(cdnWarmTargetKey)),
			prerenderSecret,
			plan: selectedFinalPlan,
			upload: finalUpload
		};
	} catch (error) {
		throw withStagedProbeVersionCleanupNote(error);
	}
	return deployUploadedVersionWithCdnWarmup(root, prepared.plan.paths, {
		...options,
		deploymentId: prepared.plan.deploymentId,
		expectedBuildId: prepared.plan.buildIdentity,
		expectedRscBuildId: prepared.plan.rscBuildId,
		expectedDeploymentState: stagedProbeDeployment,
		loadingShellPaths: prepared.plan.loadingShellPaths,
		optionalWarmTargetKeys: prepared.optionalWarmTargetKeys,
		pagesDataPaths: prepared.plan.pagesDataPaths,
		prerenderSecret: prepared.prerenderSecret,
		routeHandlerPaths: prepared.plan.routeHandlerPaths,
		routePatterns: prepared.plan.routePatterns,
		rscPaths: prepared.plan.rscPaths,
		uploadedVersion: prepared.upload
	});
}
function resolveCdnWarmupTargetUrl(_root, deployedUrl, options) {
	return options?.warmCdnTarget ?? deployedUrl;
}
function getZeroPercentStagingTraffic(deployment, versionId) {
	const serving = (deployment?.versions ?? []).filter((version) => version.percentage > 0);
	if (serving.length !== 1 || serving[0].percentage !== 100) return null;
	if (serving[0].versionId === versionId) return null;
	return [serving[0], {
		versionId,
		percentage: 0
	}];
}
function getWranglerTargetEnv(options) {
	return options.env || (options.preview ? "preview" : void 0);
}
function resolveDeploymentControlPlaneOptions(options, upload) {
	if (options.deploymentTool !== "cf") return options;
	const name = upload.workerName ?? options.name;
	if (!name) throw new Error("Could not detect the uploaded Worker name needed for staged CDN warming.");
	return {
		...options,
		name
	};
}
function resolveWorkerNameForVersionOverride(config, options) {
	if (options.name) return options.name;
	const env = getWranglerTargetEnv(options);
	if (!env) return config?.name;
	if (config?.legacyEnv === false) return config.name;
	return config?.env?.[env]?.name ?? (config?.name ? `${config.name}-${env}` : void 0);
}
function quoteStructuredHeaderString(value) {
	return `"${value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
}
function buildVersionOverrideHeaders(workerName, versionId) {
	if (!workerName) return void 0;
	return {
		"Cloudflare-Workers-Version-Overrides": `${workerName}=${quoteStructuredHeaderString(versionId)}`,
		[VINEXT_EXPECTED_WORKER_VERSION_HEADER]: versionId
	};
}
function withStagedVersionCleanupNote(error) {
	return new StagedWarmupError(`${error instanceof Error ? error.message : String(error)} ${getStagedVersionCleanupNote()}`, { cause: error });
}
function withStagedProbeVersionCleanupNote(error) {
	return new StagedWarmupError(`${error instanceof Error ? error.message : String(error)} The probe version may remain staged at 0% with the previous version still serving 100% traffic; production Worker triggers/routes were not changed.`, { cause: error });
}
function getStagedVersionCleanupNote() {
	return "The uploaded version may remain staged at 0% with the previous version still serving 100% traffic; Worker triggers/routes may also have changed because trigger deployment runs before warming. Rerun deploy to promote it or create a deployment with the desired version split.";
}
function withPromotedVersionTriggerNote(error) {
	const message = error instanceof Error ? error.message : String(error);
	return new Error(`${message} The uploaded version may already be promoted to 100%, but Worker triggers/routes may not be updated; rerun deploy or apply the Worker triggers after fixing the trigger error.`, { cause: error });
}
function withPromotedVersionWarmupNote(error) {
	const message = error instanceof Error ? error.message : String(error);
	return new Error(`${message} The uploaded version is already promoted to 100% and its Worker triggers/routes were updated; rerun deploy to retry cache warming or create a deployment for the previous version.`, { cause: error });
}
/** Worker Previews skip production-only steps, so reject options that would otherwise be ignored. */
function assertPreviewDeployOptions(options) {
	const unsupported = Object.entries({
		preview: options.preview,
		name: options.name !== void 0,
		config: options.config !== void 0,
		warmCdnCache: options.warmCdnCache,
		warmCdnTarget: options.warmCdnTarget !== void 0,
		warmCdnCertify: options.warmCdnCertify,
		warmCdnPromote: options.warmCdnPromote === false,
		experimentalTPR: options.experimentalTPR
	}).filter(([, isSet]) => isSet).map(([option]) => option);
	if (unsupported.length > 0) throw new Error(`Worker Preview deployments do not support: ${unsupported.join(", ")}.`);
}
async function deploy(options) {
	const isPreview = options.target?.type === "preview";
	if (isPreview) assertPreviewDeployOptions(options);
	if (options.warmCdnTarget !== void 0 && !options.warmCdnCache && !options.experimentalTPR) throw new Error("--warm-cache-target requires --warm-cache or --traffic-aware-warm-cache.");
	const warmCdnTarget = options.warmCdnTarget === void 0 ? void 0 : validateCdnWarmTarget(options.warmCdnTarget);
	const deployEnv = options.env || (options.preview ? "preview" : void 0);
	if (deployEnv) validateWranglerEnvName(deployEnv);
	const root = path.resolve(options.root);
	const deploymentTool = resolveDeploymentTool(root);
	if (isPreview && deploymentTool !== "cf") throw new Error("Worker Previews require a cloudflare.config.ts project and the cf CLI.");
	if (deploymentTool === "cf" && options.name) throw new Error("--name is not supported for cloudflare.config.ts projects. Set `name` in cloudflare.config.ts instead.");
	if (deploymentTool === "cf" && options.config) throw new Error("--config is not supported for cloudflare.config.ts projects. cf always uses cloudflare.config.ts in the project root; select a mode with --env instead.");
	const viteMode = resolveViteBuildMode(deploymentTool, deployEnv);
	const viteConfigFile = options.viteConfig ? path.resolve(root, options.viteConfig) : void 0;
	const wranglerFallbackEnv = deploymentTool === "cf" ? void 0 : deployEnv;
	if (!process.env.NODE_ENV) Reflect.set(process.env, "NODE_ENV", "production");
	loadDotenv({
		root,
		mode: viteMode
	});
	const cloudflareEnv = isPreview ? void 0 : deployEnv;
	const withBuildContext = (fn) => withCloudflareEnv(cloudflareEnv, () => isPreview ? withCloudflarePreviewBuild(fn) : fn());
	console.log(isPreview ? "\n  vinext-cloudflare previews deploy\n" : "\n  vinext-cloudflare deploy\n");
	const info = detectProject(root);
	if (!info.isAppRouter && !info.isPagesRouter) {
		console.error("  Error: No app/ or pages/ directory found.");
		console.error("  vinext-cloudflare deploy requires a Next.js project with an app/ or pages/ directory");
		console.error("  (also checks src/app/ and src/pages/).\n");
		process.exit(1);
	}
	if (options.name) info.projectName = options.name;
	console.log(`  Project: ${info.projectName}`);
	console.log(`  Router:  ${info.isAppRouter ? "App Router" : "Pages Router"}`);
	console.log(`  ISR:     ${info.hasISR ? "detected" : "none"}`);
	if (viteConfigFile && !fs.existsSync(viteConfigFile)) throw new Error(`Vite config file not found: ${viteConfigFile}`);
	const hasViteConfig = Boolean(viteConfigFile) || info.hasViteConfig;
	const missingScaffolding = [!hasViteConfig && "Vite config", !info.hasWranglerConfig && "Wrangler config"].filter((value) => Boolean(value));
	if (missingScaffolding.length > 0) throw new Error(`Missing Cloudflare deployment setup: ${missingScaffolding.join(", ")}. Run \`vinext init --platform=cloudflare\` first.`);
	const missingDeps = getMissingDeps(info);
	if (missingDeps.length > 0) throw new Error(`Missing deployment dependencies: ${missingDeps.map((dependency) => dependency.name).join(", ")}. Run \`vinext init --platform=cloudflare\` first.`);
	if (deploymentTool === "cf" && !isCfCliInstalled(root)) throw new Error("Missing deployment dependencies: cf. Run `vinext init --platform=cloudflare` first.");
	if (hasViteConfig && !viteConfigHasCloudflarePlugin(root, viteConfigFile)) throw new Error(formatMissingCloudflarePluginError({
		isAppRouter: info.isAppRouter,
		configFile: viteConfigFile,
		initUpdatesConfig: !viteConfigFile
	}));
	if (info.hasISR && !viteConfigHasCacheAdapter(root, viteConfigFile) && !workerEntryHasCacheHandler(root)) throw new Error(formatMissingCacheAdapterError({
		configFile: viteConfigFile,
		typedConfig: deploymentTool === "cf"
	}));
	if (!viteConfigHasImageAdapter(root, viteConfigFile)) {
		console.log();
		console.log(formatImageOptimizationHint(deploymentTool === "cf", viteConfigFile));
	}
	if (options.dryRun) {
		console.log("\n  Dry run complete. No build or deploy performed.\n");
		return;
	}
	if (isPreview && options.skipBuild) {
		console.log("\n  Skipping build (--skip-build)");
		printDeployUrl("Preview URL", await runCfDeploy(root, {
			env: viteMode,
			target: options.target
		}));
		return;
	}
	const viteConfigMetadata = await withBuildContext(() => loadDeployViteConfigMetadata(info.root, viteMode, viteConfigFile));
	const cdnAdapterConfig = resolveCdnAdapterConfig(viteConfigMetadata.cacheConfig);
	const nextConfig = await withBuildContext(async () => {
		const inlineNextConfig = viteConfigMetadata.nextConfig;
		const rawNextConfig = inlineNextConfig ? await resolveNextConfigInput(inlineNextConfig, PHASE_PRODUCTION_BUILD) : await loadNextConfig(info.root, PHASE_PRODUCTION_BUILD);
		return resolveNextConfig(rawNextConfig, info.root);
	});
	const vinextPrerenderConfig = !options.prerenderAll && nextConfig.output !== "export" ? viteConfigMetadata.prerenderConfig : null;
	const prerenderDecision = resolveVinextPrerenderDecision({
		prerenderAllFlag: options.prerenderAll,
		vinextPrerenderConfig,
		nextOutput: nextConfig.output
	});
	const shouldPrerenderLocally = Boolean(prerenderDecision && (nextConfig.output === "export" || hasCacheAdapterPrerenderOutput(viteConfigMetadata.cacheConfig)));
	const hasStrictResponseVary = hasVerbatimResponseVary(viteConfigMetadata.cacheConfig);
	const warmupStatusSource = cacheWarmupStatusSource(viteConfigMetadata.cacheConfig);
	const hasStagedRequestRouting = hasUncachedRequestRouting(viteConfigMetadata.cacheConfig) || warmupStatusSource === "data-cache";
	const hasBuildIdentityHeader = hasBuildIdentityResponseHeader(viteConfigMetadata.cacheConfig);
	const hasCanonicalRscWarmup = supportsCanonicalRscWarmup(viteConfigMetadata.cacheConfig);
	const needsCacheabilityProbeManifest = projectRequiresRouteCacheabilityProbeManifest(info, viteConfigMetadata.cacheConfig);
	const shouldEmitPrerenderPathManifest = !options.skipBuild && shouldPrerenderLocally;
	if (prerenderDecision && !shouldPrerenderLocally) {
		const trigger = prerenderDecision.reason === "flag" ? "--prerender-all" : "vinext prerender config";
		const replacement = isPreview ? "Preview deployments render these routes on request." : options.warmCdnCache ? "Routes will be rendered and warmed through the staged Worker instead." : "Use --warm-cache to render and warm routes through the deployed Worker instead.";
		console.warn(`\n  Warning: ${trigger} is ignored by Cloudflare deploy. ${replacement}`);
	}
	if (!options.skipBuild) await withBuildContext(() => runBuild(info, cloudflareEnv, viteMode, viteConfigFile));
	else console.log("\n  Skipping build (--skip-build)");
	const prerenderOutputDirs = resolvePrerenderOutputDirs(info.root, deploymentTool, viteConfigMetadata.routeRootConfig);
	const canWarmTpr = options.experimentalTPR && !shouldPrerenderLocally && hasBuildIdentityHeader;
	if (options.experimentalTPR && shouldPrerenderLocally) console.log("  TPR: Skipping route selection (all-route prerendering configured)");
	else if (options.experimentalTPR && !hasBuildIdentityHeader) console.log(workerEntryHasCacheHandler(root) ? "  TPR: Skipping pre-warm (legacy imperative cache handlers must migrate to declarative vinext({ cache }) for standard warming)" : "  TPR: Skipping pre-warm (configured cache does not expose build identity)");
	const tpr = canWarmTpr ? await resolveTPRRoutes({
		root,
		config: options.config,
		env: wranglerFallbackEnv,
		hostname: warmCdnTarget ? new URL(warmCdnTarget).hostname : void 0,
		typedConfig: deploymentTool === "cf",
		window: Math.max(1, options.tprWindow ?? 24),
		assetsDir: path.resolve(info.root, prerenderOutputDirs?.clientOutDir ?? "dist/client"),
		basePath: nextConfig.basePath
	}) : null;
	if (tpr?.skipped) console.log(`  TPR: Skipped (${tpr.skipped})`);
	const tprRoutes = tpr?.routes ?? [];
	const wranglerOptions = {
		env: deploymentTool === "cf" ? viteMode : deployEnv,
		name: deploymentTool === "cf" ? readBuildOutputWorkerName(root) : options.name,
		config: options.config,
		verbose: options.verbose,
		deploymentTool
	};
	let shouldWarmTpr = tprRoutes.length > 0;
	if (shouldWarmTpr && !options.warmCdnCache) {
		try {
			shouldWarmTpr = getZeroPercentStagingTraffic(runDeploymentStatus(root, wranglerOptions), "tpr-preflight") !== null;
		} catch {
			shouldWarmTpr = false;
		}
		if (!shouldWarmTpr) console.log("  TPR: Skipping pre-warm (current deployment cannot be staged safely)");
	}
	const shouldWarmCdnCache = options.warmCdnCache || shouldWarmTpr;
	if (options.warmCdnCertify && !shouldWarmCdnCache) throw new Error("Cannot certify traffic-aware warming because pre-warming was skipped.");
	const shouldSelectTpr = shouldWarmTpr && !options.warmCdnCache;
	const candidatePathsOnly = shouldSelectTpr && !needsCacheabilityProbeManifest;
	if (shouldWarmCdnCache && cdnAdapterConfig) {
		if (deploymentTool === "cf") {
			const configPath = path.join(root, ".cloudflare/output/v0/workers/default/worker.config.json");
			const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
			const binding = cdnAdapterConfig.versionMetadataBinding;
			if (config.env?.[binding]?.type !== "version-metadata") throw new Error(`[vinext] Cloudflare CDN warmup requires version metadata binding ${JSON.stringify(binding)} in the generated Build Output Worker config ${configPath}.`);
		} else {
			const wrangler = await loadProjectWranglerApi(info.root);
			const previousCwd = process.cwd();
			try {
				process.chdir(info.root);
				const config = wrangler.unstable_readConfig({
					config: options.config,
					env: wranglerFallbackEnv
				}, {
					hideWarnings: true,
					preserveOriginalMain: true,
					useRedirectIfAvailable: true
				});
				assertCdnVersionMetadataConfig({
					binding: cdnAdapterConfig.versionMetadataBinding,
					configuredBinding: config.version_metadata?.binding,
					configPath: config.configPath
				});
			} finally {
				process.chdir(previousCwd);
			}
		}
	}
	if (shouldEmitPrerenderPathManifest) await emitPrerenderPathManifest({
		root: info.root,
		nextConfig,
		buildIdentity: hasBuildIdentityHeader ? "response-header" : void 0,
		requestRouting: hasStagedRequestRouting ? "uncached-stage" : void 0,
		responseVary: hasStrictResponseVary ? "verbatim" : void 0,
		isResponsePolicyHeader: (name) => isConfiguredCdnResponsePolicyHeader(viteConfigMetadata.cacheConfig, name),
		routeRootConfig: prerenderOutputDirs
	});
	let prerenderResult = void 0;
	if (shouldPrerenderLocally && prerenderDecision) {
		console.log(`\n  ${formatVinextPrerenderLabel(prerenderDecision)}`);
		if (nextConfig.enablePrerenderSourceMaps) {
			process.setSourceMapsEnabled(true);
			Error.stackTraceLimit = Math.max(Error.stackTraceLimit, 50);
		}
		prerenderResult = await runPrerender({
			root: info.root,
			concurrency: options.prerenderConcurrency ?? viteConfigMetadata.prerenderConfig?.concurrency,
			nextConfig,
			routeRootConfig: prerenderOutputDirs
		});
		if (nextConfig.output !== "export") await finalizeCacheAdapterPrerenderOutput(viteConfigMetadata.cacheConfig, info.root, { clientOutDir: prerenderOutputDirs?.clientOutDir });
	}
	if (!options.skipBuild) {
		await printBuildReport({
			root: info.root,
			pageExtensions: nextConfig.pageExtensions,
			prerenderResult: prerenderResult ?? void 0
		});
		console.log("\n  Build complete.\n");
	}
	let url;
	if (shouldWarmCdnCache) try {
		url = await deployWithCdnWarmup(root, [], {
			...wranglerOptions,
			allowEmptyWarmPlan: tprRoutes.length > 0 && !options.warmCdnCache,
			cacheabilityProbe: needsCacheabilityProbeManifest,
			discoverWarmPlan: async ({ headers, targetUrl }) => {
				const discovery = await discoverPrerenderPathManifest({
					root: info.root,
					candidatePaths: tprRoutes.map(({ path }) => path),
					candidatePathsOnly,
					nextConfig,
					buildIdentity: hasBuildIdentityHeader ? "response-header" : void 0,
					includeCanonicalRsc: hasCanonicalRscWarmup,
					requestRouting: hasStagedRequestRouting ? "uncached-stage" : void 0,
					responseVary: hasStrictResponseVary ? "verbatim" : void 0,
					isResponsePolicyHeader: (name) => isConfiguredCdnResponsePolicyHeader(viteConfigMetadata.cacheConfig, name),
					routeRootConfig: viteConfigMetadata.routeRootConfig,
					pathDiscoveryTarget: {
						baseUrl: targetUrl,
						headers,
						phaseTimeoutMs: options.warmCdnDiscoveryTimeout ?? DEFAULT_REMOTE_PATH_DISCOVERY_PHASE_TIMEOUT_MS,
						retries: options.warmCdnDiscoveryRetries,
						retryDelayMs: DEFAULT_REMOTE_PATH_DISCOVERY_RETRY_DELAY_MS
					}
				});
				if (!discovery) return {
					loadingShellPaths: [],
					paths: [],
					rscPaths: []
				};
				return createPrerenderWarmPlan(root, discovery, {
					includeCanonicalRsc: hasCanonicalRscWarmup,
					strict: options.warmCdnCertify === true || !options.dangerouslyPromoteOnCdnWarmError
				});
			},
			selectWarmPlan: shouldSelectTpr ? (plan) => selectTPRWarmPlan(plan, tprRoutes, Math.max(1, Math.min(100, options.tprCoverage ?? 90)), Math.max(1, options.tprLimit ?? 1e3)) : void 0,
			statusSource: warmupStatusSource,
			warmCdnConcurrency: options.warmCdnConcurrency,
			warmCdnTarget: warmCdnTarget ?? tpr?.targetUrl,
			warmCdnTimeout: options.warmCdnTimeout,
			warmCdnRetries: options.warmCdnRetries,
			warmCdnDiscoveryTimeout: options.warmCdnDiscoveryTimeout,
			warmCdnDiscoveryRetries: options.warmCdnDiscoveryRetries,
			warmCdnProbeTimeout: options.warmCdnProbeTimeout,
			warmCdnProbeRetries: options.warmCdnProbeRetries,
			warmCdnCertify: options.warmCdnCertify,
			warmCdnReadinessTimeout: options.warmCdnReadinessTimeout,
			warmCdnReadinessRetries: options.warmCdnReadinessRetries,
			warmCdnReadinessProbes: options.warmCdnReadinessProbes,
			warmCdnReadinessProbeDelay: options.warmCdnReadinessProbeDelay,
			dangerouslyPromoteOnCdnWarmError: options.dangerouslyPromoteOnCdnWarmError,
			warmCdnPromote: options.warmCdnPromote,
			warmCdnPromotionDelay: options.warmCdnPromotionDelay
		});
	} catch (error) {
		if (options.warmCdnCache || options.warmCdnCertify || options.warmCdnPromote === false && error instanceof StagedWarmupError) throw error;
		console.log(`  TPR: Skipping pre-warm (${formatUnknownError(error)}). Continuing with deploy.`);
	}
	if (url === void 0) {
		if (deploymentTool === "cf" && options.warmCdnPromote === false) url = runCfVersionUpload(root, wranglerOptions).previewUrl ?? "(Preview URL not detected in cf output)";
		else if (deploymentTool === "cf") url = await runCfDeploy(root, {
			...wranglerOptions,
			target: options.target
		});
		else url = await runWranglerDeploy(root, {
			...wranglerOptions,
			promote: options.warmCdnPromote
		});
	}
	printDeployUrl(isPreview ? "Preview URL" : options.warmCdnPromote === false ? "Version URL" : "Deployed to", url);
}
function printDeployUrl(label, url) {
	console.log("\n  ─────────────────────────────────────────");
	console.log(`  ${label}: ${url}`);
	console.log("  ─────────────────────────────────────────\n");
}
//#endregion
export { DEFAULT_CDN_WARM_PROMOTION_DELAY_MS, buildCfDeployArgs, buildNodeCliInvocation, buildVersionOverrideHeaders, buildWranglerDeployArgs, buildWranglerInvocation, deploy, deployWithCdnWarmup, getZeroPercentStagingTraffic, hasCdnWarmRequests, isCfCliInstalled, parseDeployArgs, projectRequiresRouteCacheabilityProbeManifest, resolveCdnWarmupTargetUrl, resolveCfBin, resolveDeploymentControlPlaneOptions, resolveDeploymentTool, resolvePrerenderOutputDirs, resolveViteBuildMode, resolveWorkerNameForVersionOverride, resolveWranglerBin, runCfDeploy, runWranglerDeploy, selectTPRWarmPlan, validateWranglerEnvName, withCloudflareEnv, withCloudflarePreviewBuild };
