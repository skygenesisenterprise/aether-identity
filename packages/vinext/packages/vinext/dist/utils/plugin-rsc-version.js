import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { MINIMUM_REACT_VERSION, findPackageVersion, isVersionBelow } from "./react-version.js";
import { createRequire } from "node:module";
import fs from "node:fs";
//#region src/utils/plugin-rsc-version.ts
const MINIMUM_PLUGIN_RSC_VERSION = [
	0,
	5,
	37
];
/** Return the installed @vitejs/plugin-rsc version, or throw if it is unsupported. */
function assertPluginRscVersion(resolvedRscPath) {
	const version = findPackageVersion(resolvedRscPath, "@vitejs/plugin-rsc");
	if (!version || isVersionBelow(version, MINIMUM_PLUGIN_RSC_VERSION)) throw new Error(`vinext: App Router requires @vitejs/plugin-rsc ${MINIMUM_PLUGIN_RSC_VERSION.join(".")} or newer (found ${version ?? "an unknown version"}). Upgrade @vitejs/plugin-rsc.`);
	return version;
}
const FIRST_PLUGIN_RSC_WITH_SUPPORTED_RSDW = [
	0,
	5,
	38
];
/** Whether the package owning `dir` must install its own react-server-dom-webpack. */
function needsAppReactServerDom(dir, pluginRscVersion) {
	if (!isVersionBelow(pluginRscVersion, FIRST_PLUGIN_RSC_WITH_SUPPORTED_RSDW)) return false;
	let manifest = path.join(dir, "package.json");
	while (!fs.existsSync(manifest)) {
		const parent = path.dirname(path.dirname(manifest));
		if (parent === path.dirname(manifest)) return true;
		manifest = path.join(parent, "package.json");
	}
	try {
		const pkg = JSON.parse(fs.readFileSync(manifest, "utf-8"));
		if (!pkg.dependencies?.["react-server-dom-webpack"] && !pkg.devDependencies?.["react-server-dom-webpack"]) return true;
		const version = findPackageVersion(createRequire(manifest).resolve("react-server-dom-webpack"), "react-server-dom-webpack");
		return !version || isVersionBelow(version, MINIMUM_REACT_VERSION);
	} catch {
		return true;
	}
}
//#endregion
export { assertPluginRscVersion, needsAppReactServerDom };
