import path from "../../../../../../node_modules/.pnpm/pathslash@0.1.0/node_modules/pathslash/dist/index.js";
import { findPackageVersion, isVersionBelow } from "./react-version.js";
import { createRequire } from "node:module";
import fs from "node:fs";
//#region ../vinext/src/utils/plugin-react-version.ts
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
export { getPluginReactUpgradeDeps };
