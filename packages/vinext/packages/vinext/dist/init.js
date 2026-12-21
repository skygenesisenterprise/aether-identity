import path, { toSlash } from "./deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { detectPackageManager, detectPackageManagerName, detectProject, ensureESModule, findViteConfigPath, hasViteConfig, renameCJSConfigs } from "./utils/project.js";
import { compactResourceName, cssModulesConfigSource, findConfigKeepingWorkerName, setupCloudflarePlatform, updateViteConfigForCssModules, usesCommonJsViteConfig, validateCloudflarePlatformSetup } from "./init-cloudflare.js";
import { findPackageVersion, getReactUpgradeDeps } from "./utils/react-version.js";
import { getPluginReactUpgradeDeps } from "./utils/plugin-react-version.js";
import { createRequire } from "node:module";
import fs from "node:fs";
import { spawn, spawnSync } from "node:child_process";
//#region src/init.ts
/**
* vinext init — one-command project migration for Next.js apps.
*
* Automates the steps needed to run a Next.js app under vinext:
*
*   1. Run `vinext check` to show compatibility report
*   2. Add "type": "module" to package.json
*   3. Rename CJS config files to .cjs
*   4. Add vinext scripts to package.json
*   5. Generate vite.config.ts and platform files, plus a Tailwind PostCSS
*      config when Tailwind is only set up as a Turbopack loader
*   6. Update .gitignore to include /dist/ and .vinext/
*   7. Install dependencies (vite, @vitejs/plugin-react, and App Router deps)
*   8. Print summary
*
* Non-destructive: does NOT modify next.config, tsconfig, or source files.
* The project should work with both Next.js and vinext simultaneously.
*/
const terminalStyle = {
	bold: (value) => process.stdout.isTTY ? `\x1b[1m${value}\x1b[0m` : value,
	cyan: (value) => process.stdout.isTTY ? `\x1b[36m${value}\x1b[0m` : value,
	green: (value) => process.stdout.isTTY ? `\x1b[32m${value}\x1b[0m` : value,
	yellow: (value) => process.stdout.isTTY ? `\x1b[33m${value}\x1b[0m` : value
};
function formatList(items, indent) {
	return items.map((item) => `${indent}- ${item}`).join("\n");
}
function isApproveBuildsError(error) {
	const details = [
		error instanceof Error ? error.message : String(error),
		typeof error === "object" && error && "output" in error ? String(error.output) : "",
		typeof error === "object" && error && "stdout" in error ? String(error.stdout) : "",
		typeof error === "object" && error && "stderr" in error ? String(error.stderr) : ""
	].join("\n");
	return /approve-builds|ERR_PNPM_.*BUILD/i.test(details) || /pnpm/i.test(details) && /(ignored build scripts|blocked build scripts)/i.test(details);
}
function hasAutomaticallyIgnoredBuilds(output) {
	const automaticallyIgnored = output.match(/Automatically ignored builds during installation:\s*\n([\s\S]*?)(?:\n\s*\n|$)/i)?.[1];
	if (!automaticallyIgnored) return false;
	return automaticallyIgnored.split("\n").map((line) => line.trim()).some((line) => line.length > 0 && !/^none\.?$/i.test(line) && !/^cannot identify\b/i.test(line));
}
function inspectPnpmIgnoredBuilds(root) {
	const result = spawnSync("pnpm", ["ignored-builds"], {
		cwd: root,
		encoding: "utf-8",
		stdio: [
			"ignore",
			"pipe",
			"pipe"
		]
	});
	return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}
function generateViteConfig(_isAppRouter, prerender = false, hasCssModules = false) {
	return `import vinext from "vinext";
import { defineConfig } from "vite";${hasCssModules ? "\nimport { createHash } from \"node:crypto\";\nimport path from \"node:path\";\nimport { patchCssModules } from \"vite-css-modules\";" : ""}

export default defineConfig({
  plugins: [${hasCssModules ? "patchCssModules({ exportMode: \"default\" }), " : ""}${prerender ? `vinext({ prerender: { routes: "*" } })` : "vinext()"}],${hasCssModules ? cssModulesConfigSource() : ""}
});
`;
}
const CSS_MODULE_GLOBS = [
	"**/*.module.{css,scss,sass}",
	"**/.*.module.{css,scss,sass}",
	"**/.*/**/*.module.{css,scss,sass}",
	"**/.*/**/.*.module.{css,scss,sass}"
];
const CSS_MODULE_IGNORES = /* @__PURE__ */ new Set([
	"node_modules",
	".git",
	".next",
	".vinext",
	".wrangler",
	".cloudflare"
]);
const CSS_MODULE_ROOT_IGNORES = /* @__PURE__ */ new Set([
	"dist",
	"out",
	"build",
	"coverage"
]);
function scanCssModuleFiles(root) {
	const canonicalRoot = path.resolve(root);
	return fs.globSync(CSS_MODULE_GLOBS, {
		cwd: root,
		withFileTypes: true,
		exclude: (entry) => entry.isDirectory() && (CSS_MODULE_IGNORES.has(entry.name) || toSlash(entry.parentPath) === canonicalRoot && CSS_MODULE_ROOT_IGNORES.has(entry.name))
	}).some((entry) => /\.module\.(css|scss|sass)$/.test(entry.name));
}
const NEXT_CONFIG_FILES = [
	"next.config.ts",
	"next.config.mts",
	"next.config.mjs",
	"next.config.js",
	"next.config.cjs"
];
const TAILWIND_LOADERS = ["@tailwindcss/turbopack", "@tailwindcss/webpack"];
const TAILWIND_POSTCSS_CONFIG = `const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
`;
/**
* Whether the project gets Tailwind from a Turbopack loader (as create-next-app
* 16.4+ sets up in `turbopack.rules`) rather than from PostCSS, which is the
* only way vinext compiles Tailwind. The config is not evaluated: a Next config
* that names the loader, or a declared loader package, is enough.
*/
function usesTailwindTurbopackLoader(root) {
	for (const file of NEXT_CONFIG_FILES) {
		const configPath = path.join(root, file);
		if (!fs.existsSync(configPath)) continue;
		const source = fs.readFileSync(configPath, "utf-8");
		if (TAILWIND_LOADERS.some((loader) => source.includes(loader))) return true;
	}
	return TAILWIND_LOADERS.some((loader) => isDepInstalled(root, loader));
}
const POSTCSS_CONFIG_SEARCH_ORDER = [
	".postcssrc",
	".postcssrc.json",
	".postcssrc.yaml",
	".postcssrc.yml",
	".postcssrc.ts",
	".postcssrc.cts",
	".postcssrc.mts",
	".postcssrc.js",
	".postcssrc.cjs",
	".postcssrc.mjs",
	"postcss.config.ts",
	"postcss.config.cts",
	"postcss.config.mts",
	"postcss.config.js",
	"postcss.config.cjs",
	"postcss.config.mjs"
];
/** The source of the PostCSS config Vite would load, which init never replaces. */
function readPostcssConfig(root) {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
		if (pkg.postcss) return JSON.stringify(pkg.postcss);
	} catch {}
	for (const file of POSTCSS_CONFIG_SEARCH_ORDER) {
		const configPath = path.join(root, file);
		if (!fs.existsSync(configPath)) continue;
		const source = fs.readFileSync(configPath, "utf-8");
		if (source.trim() !== "") return source;
	}
}
function getTailwindPostcssSetup(root, viteConfigPath) {
	if (!usesTailwindTurbopackLoader(root)) return "none";
	const viteConfig = viteConfigPath ? fs.readFileSync(viteConfigPath, "utf-8") : "";
	const config = /postcss|lightningcss|tailwindcss/.test(viteConfig) ? viteConfig : readPostcssConfig(root);
	if (config === void 0) return "generate";
	if (/lightningcss/.test(config) && !config.includes("@tailwindcss/vite")) return "manual";
	if (config.includes("@tailwindcss/postcss")) return "install";
	return config.includes("tailwindcss") ? "none" : "manual";
}
/**
* Add Vite scripts to package.json without overwriting custom scripts.
* Exact scripts generated by older vinext versions are migrated in place.
* Returns the list of script names that were added or migrated.
*/
function addScripts(root, port, platform = "node", options = {}) {
	const pkgPath = path.join(root, "package.json");
	if (!fs.existsSync(pkgPath)) return [];
	try {
		const raw = fs.readFileSync(pkgPath, "utf-8");
		const pkg = JSON.parse(raw);
		if (!pkg.scripts) pkg.scripts = {};
		const added = [];
		const addScript = (name, command, legacyCommands = []) => {
			const scriptName = options.scriptNames === "standard" ? name : `${name}:vinext`;
			const existing = pkg.scripts[scriptName];
			if (existing && !legacyCommands.some((legacy) => typeof legacy === "string" ? existing === legacy : legacy.test(existing))) return;
			if (existing === command) return;
			pkg.scripts[scriptName] = command;
			added.push(scriptName);
		};
		const devScriptName = options.scriptNames === "standard" ? "dev" : "dev:vinext";
		const legacyDevScript = pkg.scripts[devScriptName];
		addScript("dev", port === void 0 && typeof legacyDevScript === "string" && /^vinext dev(?: --port \d+)?$/.test(legacyDevScript) ? legacyDevScript.replace(/^vinext /, "vite ") : port === false ? "vite dev" : `vite dev --port ${port ?? 3001}`, ["vinext dev", /^vinext dev --port \d+$/]);
		addScript("build", "vite build", ["vinext build"]);
		addScript("start", platform === "cloudflare" ? !options.legacyWrangler ? "vite preview" : "wrangler dev --config dist/server/wrangler.json" : "vinext start");
		if (platform === "cloudflare") {
			addScript("deploy", !options.legacyWrangler ? options.warmCdnCache ? "vinext-cloudflare deploy --warm-cache" : "vinext-cloudflare deploy" : options.warmCdnCache ? "vinext-cloudflare deploy --config dist/server/wrangler.json --warm-cache" : "vinext-cloudflare deploy --config dist/server/wrangler.json");
			if (options.deployResponseStore && !pkg.scripts["deploy:response-store"]) {
				pkg.scripts["deploy:response-store"] = !options.legacyWrangler ? `cf deploy --prebuilt --mode production --worker ${compactResourceName(options.workerName ?? detectProject(root).projectName, "-response-store", 63)}` : "wrangler deploy --config wrangler.response-store.jsonc";
				added.push("deploy:response-store");
			}
		}
		if (added.length > 0) fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf-8");
		return added;
	} catch {
		return [];
	}
}
function getInitDependencyGroups(isAppRouter, platform, cloudflare, hasCssModules = false, tailwindPostcss = false) {
	const dependencies = ["vinext"];
	const devDependencies = ["vite", "@vitejs/plugin-react"];
	if (isAppRouter) {
		dependencies.push("react-server-dom-webpack");
		devDependencies.push("@vitejs/plugin-rsc");
	}
	if (platform === "cloudflare") {
		dependencies.push("@vinext/cloudflare");
		if (cloudflare?.cdnCache === "response-store" && (cloudflare.responseStoreMode ?? "service-binding") === "service-binding") dependencies.push("@cloudflare/workers-response-store");
		if (!cloudflare?.legacyWrangler) {
			devDependencies[0] = "vite@8.3.0";
			devDependencies.push("@cloudflare/vite-plugin@beta", "cf@latest");
		} else devDependencies.push("@cloudflare/vite-plugin@1", "wrangler");
	}
	if (hasCssModules) devDependencies.push("vite-css-modules", "postcss");
	if (tailwindPostcss) devDependencies.push("@tailwindcss/postcss");
	return {
		dependencies,
		devDependencies
	};
}
function getInitDeps(isAppRouter, platform, cloudflare, hasCssModules = false) {
	const groups = getInitDependencyGroups(isAppRouter, platform, cloudflare, hasCssModules);
	return [...groups.dependencies, ...groups.devDependencies];
}
function isDepInstalled(root, dep) {
	const pkgPath = path.join(root, "package.json");
	if (!fs.existsSync(pkgPath)) return false;
	try {
		const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
		const allDeps = {
			...pkg.dependencies,
			...pkg.devDependencies,
			...pkg.peerDependencies
		};
		const { name, version, hasExplicitVersion } = parseDependencySpecifier(dep);
		return name in allDeps && (!hasExplicitVersion || allDeps[name] === version);
	} catch {
		return false;
	}
}
function parseDependencySpecifier(specifier) {
	if (specifier.startsWith("@")) {
		const versionSeparator = specifier.indexOf("@", 1);
		if (versionSeparator !== -1) return {
			name: specifier.slice(0, versionSeparator),
			version: specifier.slice(versionSeparator + 1),
			hasExplicitVersion: true
		};
		return {
			name: specifier,
			version: "latest",
			hasExplicitVersion: false
		};
	}
	const versionSeparator = specifier.indexOf("@");
	if (versionSeparator !== -1) return {
		name: specifier.slice(0, versionSeparator),
		version: specifier.slice(versionSeparator + 1),
		hasExplicitVersion: true
	};
	return {
		name: specifier,
		version: "latest",
		hasExplicitVersion: false
	};
}
function addDependencyEntries(root, deps, { dev }) {
	if (deps.length === 0) return [];
	const pkgPath = path.join(root, "package.json");
	if (!fs.existsSync(pkgPath)) return [];
	const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
	const targetKey = dev ? "devDependencies" : "dependencies";
	const target = pkg[targetKey] ??= {};
	const added = [];
	for (const dep of deps) {
		const { name, version, hasExplicitVersion } = parseDependencySpecifier(dep);
		const existingTarget = pkg.dependencies?.[name] !== void 0 ? pkg.dependencies : pkg.devDependencies?.[name] !== void 0 ? pkg.devDependencies : void 0;
		if (existingTarget) {
			if (!hasExplicitVersion || existingTarget[name] === version) continue;
			existingTarget[name] = version;
			added.push(name);
			continue;
		}
		target[name] = version;
		added.push(name);
	}
	if (added.length > 0) fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf-8");
	return added;
}
/** The spec in the manifest sections `isDepInstalled` reads. */
function readDeclaredDependency(root, name) {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
		return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? pkg.peerDependencies?.[name];
	} catch {
		return;
	}
}
/** The declared spec, or the installed version of a package hoisted from elsewhere. */
function readCurrentDependencyVersion(root, name) {
	const declared = readDeclaredDependency(root, name);
	if (declared !== void 0) return declared;
	try {
		const resolved = createRequire(path.join(root, "package.json")).resolve(name);
		return findPackageVersion(resolved, name) ?? void 0;
	} catch {
		return;
	}
}
/**
* Check if react/react-dom need upgrading for react-server-dom-webpack compatibility.
*
* react-server-dom-webpack versions are pinned to match their React version
* (e.g. rsdw@19.3.1 requires react@^19.3.1). When a project has an older
* React (e.g. create-next-app ships react@19.2.3), we need to upgrade
* react/react-dom BEFORE installing rsdw to avoid peer-dep conflicts.
*
* Uses createRequire to resolve react's package.json through Node's module
* resolution, which works correctly across all package managers (npm, pnpm,
* yarn, Yarn PnP) and monorepo layouts with hoisting/symlinking.
*
* Returns ["react@latest", "react-dom@latest"] if upgrade is needed, [] otherwise.
*/
async function installDeps(root, deps, exec, { dev = true } = {}) {
	if (deps.length === 0) return "";
	const baseCmd = detectPackageManager(root);
	return await exec(`${dev ? baseCmd : baseCmd.replace(/ -D$/, "")} ${deps.map((dep) => JSON.stringify(dep)).join(" ")}`, {
		cwd: root,
		stdio: "inherit"
	}) ?? "";
}
/**
* Ensure vinext-generated output directories are listed in .gitignore.
* Creates the file if it doesn't exist. Returns true if the file was modified
* (or created), false if all entries were already present.
*/
function updateGitignore(root, platform = "node", legacyWrangler = false) {
	const gitignorePath = path.join(root, ".gitignore");
	const entries = [
		{
			entry: "/dist/",
			coveredBy: /* @__PURE__ */ new Set([
				"/dist/",
				"/dist",
				"dist/",
				"dist"
			])
		},
		{
			entry: ".vinext/",
			coveredBy: /* @__PURE__ */ new Set([
				"/.vinext/",
				"/.vinext",
				".vinext/",
				".vinext"
			])
		},
		...platform === "cloudflare" && legacyWrangler ? [{
			entry: ".wrangler/",
			coveredBy: /* @__PURE__ */ new Set([
				"/.wrangler/",
				"/.wrangler",
				".wrangler/",
				".wrangler"
			])
		}] : [],
		...platform === "cloudflare" && !legacyWrangler ? [{
			entry: ".cloudflare/",
			coveredBy: /* @__PURE__ */ new Set([
				"/.cloudflare/",
				"/.cloudflare",
				".cloudflare/",
				".cloudflare"
			])
		}] : []
	];
	let content = "";
	let lines = [];
	if (fs.existsSync(gitignorePath)) {
		content = fs.readFileSync(gitignorePath, "utf-8");
		lines = content.split("\n").map((l) => l.trim());
	}
	const missingEntries = entries.filter(({ coveredBy }) => !lines.some((line) => coveredBy.has(line))).map(({ entry }) => entry);
	if (missingEntries.length === 0) return false;
	const separator = content.length > 0 && !content.endsWith("\n") ? "\n" : "";
	fs.writeFileSync(gitignorePath, content + separator + missingEntries.join("\n") + "\n", "utf-8");
	return true;
}
/**
* Read `output` from the Next.js config as `vinext build` does: an inline
* `vinext({ nextConfig })` in the Vite config wins over next.config, and both
* are evaluated with NODE_ENV set to production and `.env.production` loaded as
* the build loads it. The Vite config is read as written, without running
* plugin `config` hooks, so a plugin that changes `root`, `envDir` or `mode` is
* not seen. A config that cannot load here keeps the Worker-first default.
* The loader is imported lazily because it needs Vite, which create-vinext-app
* runs without.
*/
async function resolvesToStaticExport(root, viteConfigPath) {
	let configModule;
	let dotenvModule;
	try {
		[configModule, dotenvModule] = await Promise.all([import("./config/next-config.js"), import("./config/dotenv.js")]);
	} catch {
		return false;
	}
	const { findVinextNextConfigInPlugins, loadNextConfig, PHASE_PRODUCTION_BUILD, resolveNextConfigInput } = configModule;
	const savedEnv = { ...process.env };
	Reflect.set(process.env, "NODE_ENV", "production");
	try {
		dotenvModule.loadDotenv({
			root,
			mode: "production"
		});
		let mode = "production";
		let inline = null;
		let configRoot = root;
		let envDir;
		if (viteConfigPath) try {
			const { loadConfigFromFile } = await import("vite");
			const loaded = await loadConfigFromFile({
				command: "build",
				mode: "production",
				isSsrBuild: false,
				isPreview: false
			}, viteConfigPath, root, "silent");
			if (typeof loaded?.config.mode === "string") mode = loaded.config.mode;
			if (typeof loaded?.config.root === "string") configRoot = path.resolve(root, loaded.config.root);
			const configuredEnvDir = loaded?.config.envDir;
			if (configuredEnvDir === false) envDir = false;
			else if (typeof configuredEnvDir === "string") envDir = path.resolve(root, configuredEnvDir);
			inline = await findVinextNextConfigInPlugins(loaded?.config.plugins);
		} catch {}
		if (envDir !== false) dotenvModule.loadDotenv({
			root: envDir ?? configRoot,
			mode
		});
		Reflect.set(process.env, "NODE_ENV", "production");
		return (inline ? await resolveNextConfigInput(inline, PHASE_PRODUCTION_BUILD) : await loadNextConfig(configRoot, PHASE_PRODUCTION_BUILD))?.output === "export";
	} catch {
		return false;
	} finally {
		for (const key of Object.keys(process.env)) if (!Object.hasOwn(savedEnv, key)) delete process.env[key];
		Object.assign(process.env, savedEnv);
	}
}
function setupNodePlatform(context) {
	if (context.viteConfigExists && !context.force) {
		if (context.hasCssModules && context.existingViteConfigPath) {
			const current = fs.readFileSync(context.existingViteConfigPath, "utf-8");
			const update = updateViteConfigForCssModules(context.existingViteConfigPath, current);
			if (update.code !== current) fs.writeFileSync(context.existingViteConfigPath, update.code);
			return {
				generatedViteConfig: update.code !== current,
				skippedViteConfig: update.code === current,
				generatedPlatformFiles: [],
				nextSteps: [],
				preservedExistingGenerateScopedName: update.preservedExistingGenerateScopedName
			};
		}
		return {
			generatedViteConfig: false,
			skippedViteConfig: true,
			generatedPlatformFiles: [],
			nextSteps: [],
			preservedExistingGenerateScopedName: false
		};
	}
	fs.writeFileSync(context.existingViteConfigPath ?? path.join(context.root, "vite.config.ts"), generateViteConfig(context.isAppRouter, context.prerender, context.hasCssModules), "utf-8");
	return {
		generatedViteConfig: true,
		skippedViteConfig: false,
		generatedPlatformFiles: [],
		nextSteps: [],
		preservedExistingGenerateScopedName: false
	};
}
async function init(options) {
	const root = path.resolve(options.root);
	if (!options.platform) throw new Error("A deployment platform must be selected before running vinext init.");
	const platform = options.platform;
	if (platform === "cloudflare" && !options.cloudflare) throw new Error("Cloudflare init options must be resolved before running vinext init.");
	const cloudflareOptions = platform === "cloudflare" && options.prerender ? {
		...options.cloudflare,
		prerender: true
	} : options.cloudflare;
	const exec = options._exec ?? ((cmd, opts) => new Promise((resolve, reject) => {
		const child = spawn(cmd, {
			cwd: opts.cwd,
			shell: true,
			stdio: [
				"inherit",
				"pipe",
				"pipe"
			]
		});
		let output = "";
		child.stdout.on("data", (chunk) => {
			const text = chunk.toString();
			output += text;
			process.stdout.write(text);
		});
		child.stderr.on("data", (chunk) => {
			const text = chunk.toString();
			output += text;
			process.stderr.write(text);
		});
		child.on("error", (error) => reject(Object.assign(error, { output })));
		child.on("close", (status) => {
			if (status === 0) resolve(output);
			else reject(Object.assign(/* @__PURE__ */ new Error(`Command failed with exit code ${status}: ${cmd}`), {
				status,
				output
			}));
		});
	}));
	const pkgPath = path.join(root, "package.json");
	if (!fs.existsSync(pkgPath)) {
		console.error("  Error: No package.json found in the current directory.");
		console.error("  Run this command from the root of a Next.js project.\n");
		process.exit(1);
	}
	let existingViteConfigPath = findViteConfigPath(root);
	if (existingViteConfigPath?.endsWith("vite.config.js")) {
		const existingConfig = fs.readFileSync(existingViteConfigPath, "utf-8");
		const cjsPath = existingViteConfigPath.replace(/\.js$/, ".cjs");
		if (usesCommonJsViteConfig(existingViteConfigPath, existingConfig) && fs.existsSync(cjsPath)) throw new Error("Cannot rename CommonJS vite.config.js because vite.config.cjs already exists. Remove or consolidate one of the files, then rerun vinext init.");
	}
	const viteConfigExists = hasViteConfig(root);
	const isApp = detectProject(root).isAppRouter;
	const hasCssModules = !options.skipCssModules && scanCssModuleFiles(root);
	const tailwindPostcssSetup = getTailwindPostcssSetup(root, platform === "node" && options.force ? void 0 : existingViteConfigPath);
	const pmName = detectPackageManagerName(root);
	const shouldInstall = options.install ?? true;
	const isStaticExport = platform === "cloudflare" && await resolvesToStaticExport(root, existingViteConfigPath);
	if (platform === "cloudflare") validateCloudflarePlatformSetup({
		root,
		isAppRouter: isApp,
		existingViteConfigPath,
		hasCssModules,
		isStaticExport,
		today: options._today
	}, cloudflareOptions);
	else if (hasCssModules && existingViteConfigPath && !options.force) updateViteConfigForCssModules(existingViteConfigPath, fs.readFileSync(existingViteConfigPath, "utf-8"));
	const configKeepingWorkerName = platform === "cloudflare" ? findConfigKeepingWorkerName(root, cloudflareOptions) : void 0;
	if (!options.skipCheck) {
		console.log("  Running compatibility check...\n");
		const { runCheck, formatReport } = await import("./check.js");
		const checkResult = runCheck(root);
		console.log(formatReport(checkResult, { calledFromInit: true }));
		console.log();
	}
	const renamedConfigs = renameCJSConfigs(root);
	if (existingViteConfigPath?.endsWith("vite.config.js") && usesCommonJsViteConfig(existingViteConfigPath, fs.readFileSync(existingViteConfigPath, "utf-8"))) {
		const renamedPath = existingViteConfigPath.replace(/\.js$/, ".cjs");
		fs.renameSync(existingViteConfigPath, renamedPath);
		renamedConfigs.push([path.basename(existingViteConfigPath), path.basename(renamedPath)]);
		existingViteConfigPath = renamedPath;
	}
	const addedTypeModule = ensureESModule(root);
	const deployResponseStore = platform === "cloudflare" && options.cloudflare?.cdnCache === "response-store" && (options.cloudflare.responseStoreMode ?? "service-binding") === "service-binding";
	const addedScripts = addScripts(root, options.port, platform, {
		deployResponseStore,
		warmCdnCache: options.cloudflare?.warmCdnCache ?? false,
		legacyWrangler: options.cloudflare?.legacyWrangler,
		scriptNames: options.scriptNames,
		workerName: configKeepingWorkerName ? void 0 : options.cloudflare?.name
	});
	const setupContext = {
		root,
		isAppRouter: isApp,
		existingViteConfigPath,
		packageManager: pmName,
		viteConfigExists,
		force: options.force ?? false,
		prerender: options.prerender,
		hasCssModules,
		isStaticExport,
		today: options._today
	};
	const platformSetup = platform === "cloudflare" ? setupCloudflarePlatform(setupContext, cloudflareOptions) : setupNodePlatform(setupContext);
	const { generatedViteConfig, skippedViteConfig, generatedPlatformFiles } = platformSetup;
	if (tailwindPostcssSetup === "generate") fs.writeFileSync(path.join(root, "postcss.config.mjs"), TAILWIND_POSTCSS_CONFIG, "utf-8");
	const updatedGitignore = updateGitignore(root, platform, options.cloudflare?.legacyWrangler);
	const neededDeps = getInitDependencyGroups(isApp, platform, options.cloudflare, hasCssModules, tailwindPostcssSetup === "generate" || tailwindPostcssSetup === "install");
	const missingDependencies = neededDeps.dependencies.filter((dep) => !isDepInstalled(root, dep));
	const missingDevDependencies = neededDeps.devDependencies.filter((dep) => !isDepInstalled(root, dep));
	let dependencyInstallNeedsApproval = false;
	const dependencyEntriesAdded = [];
	const devDependencyEntriesAdded = [];
	const upgradedFrom = /* @__PURE__ */ new Map();
	const recordUpgrades = (deps) => {
		for (const dep of deps) {
			const { name } = parseDependencySpecifier(dep);
			upgradedFrom.set(name, readCurrentDependencyVersion(root, name));
		}
	};
	if (isApp) {
		const reactUpgrade = shouldInstall ? [.../* @__PURE__ */ new Set([...getReactUpgradeDeps(root), ...getReactUpgradeDeps(root, {
			fromManifest: true,
			installing: true
		})])] : getReactUpgradeDeps(root, { fromManifest: true });
		if (reactUpgrade.length > 0) {
			recordUpgrades(reactUpgrade);
			console.log(`  ${terminalStyle.cyan(terminalStyle.bold("Upgrading dependencies:"))}`);
			console.log(formatList(reactUpgrade.map((dep) => dep.replace(/@latest$/, "")), "    "));
			try {
				if (shouldInstall) {
					if (isApproveBuildsError(await installDeps(root, reactUpgrade, exec, { dev: false }))) dependencyInstallNeedsApproval = true;
				} else {
					const added = addDependencyEntries(root, reactUpgrade, { dev: false });
					dependencyEntriesAdded.push(...added);
				}
			} catch (error) {
				if (pmName !== "pnpm" || !isApproveBuildsError(error)) throw error;
				dependencyInstallNeedsApproval = true;
			}
		}
	}
	const pluginReactUpgrade = getPluginReactUpgradeDeps(root);
	if (pluginReactUpgrade.length > 0) {
		recordUpgrades(pluginReactUpgrade);
		console.log(`  ${terminalStyle.cyan(terminalStyle.bold("Upgrading devDependencies:"))}`);
		console.log(formatList(pluginReactUpgrade.map((dep) => dep.replace(/@latest$/, "")), "    "));
		try {
			if (shouldInstall) {
				if (isApproveBuildsError(await installDeps(root, pluginReactUpgrade, exec))) dependencyInstallNeedsApproval = true;
			} else {
				const added = addDependencyEntries(root, pluginReactUpgrade, { dev: true });
				devDependencyEntriesAdded.push(...added);
			}
		} catch (error) {
			if (pmName !== "pnpm" || !isApproveBuildsError(error)) throw error;
			dependencyInstallNeedsApproval = true;
		}
	}
	if (missingDependencies.length > 0) {
		console.log(`  ${terminalStyle.cyan(terminalStyle.bold("Installing dependencies:"))}`);
		console.log(formatList(missingDependencies, "    "));
		try {
			if (shouldInstall) {
				const installOutput = await installDeps(root, missingDependencies, exec, { dev: false });
				dependencyEntriesAdded.push(...missingDependencies);
				if (isApproveBuildsError(installOutput)) dependencyInstallNeedsApproval = true;
			} else {
				const added = addDependencyEntries(root, missingDependencies, { dev: false });
				dependencyEntriesAdded.push(...added);
			}
		} catch (error) {
			if (pmName !== "pnpm" || !isApproveBuildsError(error)) throw error;
			dependencyInstallNeedsApproval = true;
		}
		console.log();
	}
	if (missingDevDependencies.length > 0) {
		console.log(`  ${terminalStyle.cyan(terminalStyle.bold("Installing devDependencies:"))}`);
		console.log(formatList(missingDevDependencies, "    "));
		try {
			if (shouldInstall) {
				const installOutput = await installDeps(root, missingDevDependencies, exec);
				devDependencyEntriesAdded.push(...missingDevDependencies);
				if (isApproveBuildsError(installOutput)) dependencyInstallNeedsApproval = true;
			} else {
				const added = addDependencyEntries(root, missingDevDependencies, { dev: true });
				devDependencyEntriesAdded.push(...added);
			}
		} catch (error) {
			if (pmName !== "pnpm" || !isApproveBuildsError(error)) throw error;
			dependencyInstallNeedsApproval = true;
		}
		console.log();
	}
	if (pmName === "pnpm" && shouldInstall && !dependencyInstallNeedsApproval && !options._exec && hasAutomaticallyIgnoredBuilds(inspectPnpmIgnoredBuilds(root))) dependencyInstallNeedsApproval = true;
	else if (pmName === "pnpm" && shouldInstall && !dependencyInstallNeedsApproval && options._inspectPnpmIgnoredBuilds && hasAutomaticallyIgnoredBuilds(options._inspectPnpmIgnoredBuilds(root))) dependencyInstallNeedsApproval = true;
	console.log(`  ${terminalStyle.green(terminalStyle.bold("vinext init complete!"))}\n`);
	const addedDependencies = dependencyEntriesAdded.filter((name) => !upgradedFrom.has(name));
	const addedDevDependencies = devDependencyEntriesAdded.filter((name) => !upgradedFrom.has(name));
	if (addedDependencies.length > 0) {
		console.log(`    ${terminalStyle.green("✓")} Added dependencies to dependencies:`);
		console.log(formatList(addedDependencies, "      "));
	}
	if (addedDevDependencies.length > 0) {
		console.log(`    ${terminalStyle.green("✓")} Added dependencies to devDependencies:`);
		console.log(formatList(addedDevDependencies, "      "));
	}
	for (const [name, from] of upgradedFrom) {
		const to = readDeclaredDependency(root, name);
		if (to === void 0 || to === from) continue;
		console.log(`    ${terminalStyle.green("✓")} Upgraded ${name} ${from ?? "(not installed)"} \u2192 ${to}`);
	}
	if (dependencyInstallNeedsApproval) console.log(`    ${terminalStyle.yellow("!")} Dependency installation is waiting for build-script approval`);
	if (addedTypeModule) console.log(`    ${terminalStyle.green("✓")} Added "type": "module" to package.json`);
	for (const [oldName, newName] of renamedConfigs) console.log(`    ${terminalStyle.green("✓")} Renamed ${oldName} \u2192 ${newName}`);
	for (const script of addedScripts) console.log(`    ${terminalStyle.green("✓")} Configured ${script} script`);
	if (generatedViteConfig) console.log(`    ${terminalStyle.green("✓")} Generated vite.config.ts`);
	for (const file of generatedPlatformFiles) console.log(`    ${terminalStyle.green("✓")} Generated ${file}`);
	if (skippedViteConfig) console.log(`    ${terminalStyle.yellow("-")} Skipped vite.config.ts (already exists, use --force to overwrite)`);
	if (updatedGitignore) console.log(`    ${terminalStyle.green("✓")} Added vinext output directories to .gitignore`);
	if (hasCssModules) console.log(`    ${terminalStyle.green("✓")} Configured vite-css-modules for CSS Modules`);
	if (tailwindPostcssSetup === "generate") console.log(`    ${terminalStyle.green("✓")} Generated postcss.config.mjs for Tailwind CSS (vinext does not run turbopack.rules loaders)`);
	else if (tailwindPostcssSetup === "manual") console.log(`    ${terminalStyle.yellow("!")} Tailwind CSS is set up as a Turbopack loader, which vinext does not run; set up "@tailwindcss/postcss" or "@tailwindcss/vite" for vinext`);
	if (configKeepingWorkerName) console.log(`    ${terminalStyle.yellow("!")} Kept the Worker name in the existing ${configKeepingWorkerName}; --name was not applied, so update it there if it should be "${cloudflareOptions.name}"`);
	if (platformSetup.preservedExistingGenerateScopedName) console.log(`    ${terminalStyle.yellow("!")} Preserved existing css.modules.generateScopedName; verify it produces identical class names in SSR and client builds`);
	const nextSteps = [...platformSetup.nextSteps];
	if (dependencyInstallNeedsApproval) nextSteps.push("Dependency installation is incomplete because pnpm blocked dependency build scripts:", "1. Review and approve the required build scripts:", "   pnpm approve-builds", "2. Finish installing dependencies:", "   pnpm install");
	const scriptName = (name) => options.scriptNames === "standard" ? name : `${name}:vinext`;
	const deployResponseStoreCommandStep = deployResponseStore ? `    ${pmName} run deploy:response-store  Deploy Workers Response Store before the application\n` : "";
	const deployCommandStep = platform === "cloudflare" ? `    ${pmName} run ${scriptName("deploy")} Deploy to Cloudflare Workers\n` : "";
	const startCommandDescription = platform === "cloudflare" ? !options.cloudflare?.legacyWrangler ? "Preview the built Worker locally" : "Start the built Worker locally with Wrangler" : "Start vinext production server";
	console.log(`
  ${terminalStyle.cyan(terminalStyle.bold("Next steps:"))}
${nextSteps.map((step) => `    ${step}`).join("\n")}${nextSteps.length > 0 ? "\n" : ""}
    ${pmName} run ${scriptName("dev")}    Start the vinext dev server
    ${pmName} run ${scriptName("build")}  Build production output
    ${pmName} run ${scriptName("start")}  ${startCommandDescription}
${deployResponseStoreCommandStep}${deployCommandStep}${options.scriptNames === "standard" ? "" : `    ${pmName} run dev           Start Next.js (still works as before)\n`}
`);
	return {
		installedDeps: [.../* @__PURE__ */ new Set([...dependencyEntriesAdded, ...devDependencyEntriesAdded])],
		addedTypeModule,
		renamedConfigs,
		addedScripts,
		generatedViteConfig,
		skippedViteConfig,
		updatedGitignore,
		platform,
		generatedPlatformFiles
	};
}
//#endregion
export { addScripts, generateViteConfig, getInitDependencyGroups, getInitDeps, getReactUpgradeDeps, init, isDepInstalled, scanCssModuleFiles, updateGitignore };
