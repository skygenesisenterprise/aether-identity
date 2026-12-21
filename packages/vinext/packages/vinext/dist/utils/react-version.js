import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { createRequire } from "node:module";
import fs from "node:fs";
//#region src/utils/react-version.ts
function getDependencyUpgradeDeps(root, recommendations) {
	const req = createRequire(path.join(root, "package.json"));
	for (const [dependency, recommendation] of Object.entries(recommendations)) try {
		const version = findPackageVersion(req.resolve(dependency), dependency);
		if (version && isVersionBelow(version, recommendation.minimumVersion)) return recommendation.upgrades;
	} catch {
		continue;
	}
	return [];
}
/**
* Lowest React accepted for App Router builds. react-server-dom-webpack 19.3.0
* shares typed-array buffers across Flight chunks, fixed in 19.3.1.
*/
const MINIMUM_REACT_VERSION = [
	19,
	3,
	1
];
function getReactUpgradeDeps(root, options = {}) {
	if (options.fromManifest) {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
		for (const name of [
			"react",
			"react-dom",
			"react-server-dom-webpack"
		]) {
			const declared = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
			const version = (options.installing ? /^([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)$/ : /^[~^]?([0-9]+(?:\.[0-9]+){0,2}(?:-[0-9A-Za-z.*-]+)?)(?:\.[x*])?$/).exec(declared ?? "")?.[1];
			const canary = !options.installing && version?.includes("-");
			if (version && (canary || isVersionBelow(version, MINIMUM_REACT_VERSION))) {
				const upgrades = ["react@latest", "react-dom@latest"];
				const rsdw = pkg.dependencies?.["react-server-dom-webpack"] ?? pkg.devDependencies?.["react-server-dom-webpack"];
				if (rsdw && rsdw !== "latest") upgrades.push("react-server-dom-webpack@latest");
				return upgrades;
			}
		}
		return [];
	}
	return getDependencyUpgradeDeps(root, {
		"react-server-dom-webpack": {
			minimumVersion: MINIMUM_REACT_VERSION,
			upgrades: [
				"react@latest",
				"react-dom@latest",
				"react-server-dom-webpack@latest"
			]
		},
		react: {
			minimumVersion: MINIMUM_REACT_VERSION,
			upgrades: ["react@latest", "react-dom@latest"]
		},
		"react-dom": {
			minimumVersion: MINIMUM_REACT_VERSION,
			upgrades: ["react@latest", "react-dom@latest"]
		}
	});
}
function reactUpgradeRequiredMessage(installCommand, upgrades, pluginRscVersion) {
	return `vinext: App Router requires react, react-dom, and react-server-dom-webpack ${MINIMUM_REACT_VERSION.join(".")} or later.\n` + (pluginRscVersion ? `@vitejs/plugin-rsc ${pluginRscVersion} bundles an older react-server-dom-webpack, so install the latest in your app.\n` : "") + `Run: ${installCommand} ${upgrades.join(" ")}`;
}
function isVersionBelow(version, minimum) {
	const current = version.split(".").map((part) => parseInt(part, 10));
	for (let index = 0; index < minimum.length; index++) if ((current[index] ?? 0) !== minimum[index]) return (current[index] ?? 0) < minimum[index];
	return false;
}
/** Walk up from a resolved module entry to find its package version. */
function findPackageVersion(resolvedEntry, packageName) {
	let dir = path.dirname(resolvedEntry);
	while (dir !== path.dirname(dir)) {
		const candidate = path.join(dir, "package.json");
		try {
			const pkg = JSON.parse(fs.readFileSync(candidate, "utf-8"));
			if (pkg.name === packageName) return pkg.version ?? null;
		} catch {}
		dir = path.dirname(dir);
	}
	return null;
}
//#endregion
export { MINIMUM_REACT_VERSION, findPackageVersion, getReactUpgradeDeps, isVersionBelow, reactUpgradeRequiredMessage };
