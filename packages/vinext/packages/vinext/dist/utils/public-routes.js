import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { publicFileRouteKey } from "./public-file-path.js";
import fs from "node:fs";
//#region src/utils/public-routes.ts
function scanPublicFileRoutes(root, configuredPublicDir = "public") {
	return [...new Set(scanPublicFiles(root, configuredPublicDir).map(publicFileRouteKey))].sort();
}
/** List the files in the public directory as `/`-prefixed relative paths. */
function scanPublicFiles(root, configuredPublicDir = "public") {
	if (configuredPublicDir === false || configuredPublicDir === "") return [];
	const publicDir = path.resolve(root, configuredPublicDir);
	const files = [];
	const ancestorDirs = /* @__PURE__ */ new Set();
	function walk(dir) {
		let realDir;
		try {
			realDir = fs.realpathSync(dir);
		} catch {
			return;
		}
		if (ancestorDirs.has(realDir)) return;
		ancestorDirs.add(realDir);
		try {
			walkEntries(dir);
		} finally {
			ancestorDirs.delete(realDir);
		}
	}
	function walkEntries(dir) {
		const entries = fs.readdirSync(dir, { withFileTypes: true });
		for (const entry of entries) {
			const fullPath = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				walk(fullPath);
				continue;
			}
			if (entry.isSymbolicLink()) {
				let stat;
				try {
					stat = fs.statSync(fullPath);
				} catch {
					continue;
				}
				if (stat.isDirectory()) {
					walk(fullPath);
					continue;
				}
				if (!stat.isFile()) continue;
			} else if (!entry.isFile()) continue;
			const relativePath = path.relative(publicDir, fullPath);
			files.push("/" + relativePath);
		}
	}
	if (fs.existsSync(publicDir)) try {
		walk(publicDir);
	} catch {}
	return files;
}
//#endregion
export { scanPublicFileRoutes, scanPublicFiles };
