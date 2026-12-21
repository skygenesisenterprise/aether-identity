import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { findPackageVersion, isVersionBelow } from "./react-version.js";
import { createRequire } from "node:module";
import fs from "node:fs";
//#region src/utils/plugin-react-version.ts
const MINIMUM_PLUGIN_REACT_VERSION = [
	5,
	1,
	4
];
function resolveFrom(from) {
	try {
		const resolved = createRequire(from).resolve("@vitejs/plugin-react");
		return {
			path: resolved,
			version: findPackageVersion(resolved, "@vitejs/plugin-react")
		};
	} catch {
		return null;
	}
}
function isSupported(plugin) {
	return plugin.version !== null && !isVersionBelow(plugin.version, MINIMUM_PLUGIN_REACT_VERSION);
}
/**
* Resolve @vitejs/plugin-react from the project, falling back to vinext's own
* install when the project has none or reaches an unsupported version.
* Returns null when it is not installed, and throws when every copy found is
* unsupported.
*/
function resolvePluginReactPath(projectRoot, fallbackFrom = import.meta.url) {
	const project = resolveFrom(path.join(projectRoot, "package.json"));
	if (project && isSupported(project)) return project.path;
	const fallback = resolveFrom(fallbackFrom);
	if (fallback && isSupported(fallback)) {
		if (project) console.warn(`[vinext] Ignoring @vitejs/plugin-react ${project.version ?? "(unknown version)"} at ${project.path}: vinext requires ${MINIMUM_PLUGIN_REACT_VERSION.join(".")} or newer. Using ${fallback.version} instead. Add @vitejs/plugin-react to your app's devDependencies to choose the version explicitly.`);
		return fallback.path;
	}
	const found = project ?? fallback;
	if (!found) return null;
	throw new Error(`vinext: @vitejs/plugin-react ${MINIMUM_PLUGIN_REACT_VERSION.join(".")} or newer is required (found ${found.version ?? "an unknown version"} at ${found.path}). Add @vitejs/plugin-react@^6 to your app's devDependencies.`);
}
/**
* The @vitejs/plugin-react upgrade vinext init must install before vinext.
* A declared copy below the floor conflicts with vinext's peer range: npm stops
* with ERESOLVE, and pnpm installs but vinext refuses to start.
*/
function getPluginReactUpgradeDeps(root) {
	const manifest = path.join(root, "package.json");
	let declared;
	try {
		const pkg = JSON.parse(fs.readFileSync(manifest, "utf-8"));
		declared = pkg.dependencies?.["@vitejs/plugin-react"] ?? pkg.devDependencies?.["@vitejs/plugin-react"];
	} catch {
		return [];
	}
	if (typeof declared !== "string") return [];
	const major = /^[~^]?(\d+)(?:\.(?:\d+|[x*])){0,2}$/.exec(declared.trim())?.[1];
	if (major !== void 0 && Number(major) < MINIMUM_PLUGIN_REACT_VERSION[0]) return ["@vitejs/plugin-react@latest"];
	const installed = resolveFrom(manifest);
	return installed && (!isSupported(installed) || installed.version?.includes("-")) ? ["@vitejs/plugin-react@latest"] : [];
}
//#endregion
export { getPluginReactUpgradeDeps, resolvePluginReactPath };
