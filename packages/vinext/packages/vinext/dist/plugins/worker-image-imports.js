import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { parseModuleRecord, quotedStringAt } from "./ast-utils.js";
import { magicStringTransformResult } from "./transform-result.js";
import { appendDeploymentIdQuery } from "../utils/deployment-id.js";
import { NODE_MODULES_PATH_RE, stripViteModuleQuery } from "../utils/path.js";
import fs from "node:fs";
import MagicString from "magic-string";
//#region src/plugins/worker-image-imports.ts
const WORKER_IMAGE_METADATA_PREFIX = "\0vinext-worker-image-meta:";
const WORKER_IMAGE_METADATA_RE = /^\0vinext-worker-image-meta:/;
const WORKER_SCRIPT_RE = /\.(?:[cm]?[jt]sx?)$/;
const WORKER_IMAGE_DYNAMIC_IMPORT_RE = /import\(\s*["'][^"']+\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)["']\s*\)/;
const WORKER_IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)$/;
function workerChunkSpecifier(hostFileName, targetFileName) {
	const relative = path.relative(path.dirname(hostFileName), targetFileName);
	return relative.startsWith(".") ? relative : `./${relative}`;
}
/**
* Preserve Next.js's StaticImageData shape for dynamic image imports inside
* Vite worker graphs. Worker builds use their own plugin container, so the
* top-level vinext:image-imports plugin cannot perform this transform.
*/
function createWorkerImageImportsPlugin(options = {}) {
	const dimensionCache = /* @__PURE__ */ new Map();
	return {
		name: "vinext:worker-image-imports",
		enforce: "pre",
		watchChange(id) {
			dimensionCache.delete(toSlash(id));
		},
		resolveId: {
			filter: { id: WORKER_IMAGE_METADATA_RE },
			handler(source) {
				return source;
			}
		},
		load: {
			filter: { id: WORKER_IMAGE_METADATA_RE },
			async handler(id) {
				const imagePath = id.slice(26);
				this.addWatchFile(imagePath);
				let dimensions = dimensionCache.get(imagePath);
				if (!dimensions) {
					try {
						const { imageSize } = await import("../deps/.pnpm/image-size@2.4.0/deps/image-size/dist/esm/index.js");
						const result = imageSize(fs.readFileSync(imagePath));
						dimensions = {
							width: result.width ?? 0,
							height: result.height ?? 0
						};
					} catch {
						dimensions = {
							width: 0,
							height: 0
						};
					}
					dimensionCache.set(imagePath, dimensions);
				}
				return `export default ${JSON.stringify(dimensions)};`;
			}
		},
		transform: {
			filter: {
				id: {
					include: WORKER_SCRIPT_RE,
					exclude: NODE_MODULES_PATH_RE
				},
				code: WORKER_IMAGE_DYNAMIC_IMPORT_RE
			},
			async handler(code, id) {
				const sourceId = toSlash(stripViteModuleQuery(id));
				const record = parseModuleRecord(code, /\.(?:[cm]?ts)$/.test(sourceId) ? "ts" : "tsx");
				if (!record) return null;
				const output = new MagicString(code);
				const imageImports = [];
				for (const dynamicImport of record.dynamicImports) {
					const importPath = quotedStringAt(code, dynamicImport.moduleRequest);
					if (importPath === null || !WORKER_IMAGE_EXTENSION_RE.test(importPath)) continue;
					imageImports.push({
						end: dynamicImport.end,
						importPath,
						start: dynamicImport.start
					});
				}
				let changed = false;
				for (const imageImport of imageImports) {
					const resolved = await this.resolve(imageImport.importPath, sourceId, { skipSelf: true });
					const resolvedId = resolved ? stripViteModuleQuery(resolved.id) : void 0;
					const imagePath = resolvedId ? toSlash(resolvedId) : imageImport.importPath.startsWith(".") ? path.resolve(path.dirname(sourceId), imageImport.importPath) : null;
					if (!imagePath || !fs.existsSync(imagePath)) continue;
					output.overwrite(imageImport.start, imageImport.end, `Promise.all([import(${JSON.stringify(imageImport.importPath)}), import(${JSON.stringify(WORKER_IMAGE_METADATA_PREFIX + imagePath)})]).then(([url, metadata]) => ({ default: { src: url.default, width: metadata.default.width, height: metadata.default.height } }))`);
					changed = true;
				}
				if (!changed) return null;
				return magicStringTransformResult(output);
			}
		},
		renderChunk: {
			order: "pre",
			handler(code, chunk) {
				if (!options.deploymentId) return null;
				const chunkSpecifiers = new Set([...chunk.imports, ...chunk.dynamicImports].map((target) => workerChunkSpecifier(chunk.fileName, target)));
				if (chunkSpecifiers.size === 0) return null;
				const record = parseModuleRecord(code, "js");
				if (!record) return null;
				const sources = [
					...record.staticImports.map((statement) => statement.moduleRequest),
					...record.staticExports.flatMap((statement) => statement.entries[0]?.moduleRequest ?? []),
					...record.dynamicImports.map((dynamicImport) => {
						const value = quotedStringAt(code, dynamicImport.moduleRequest);
						return value === null ? [] : {
							...dynamicImport.moduleRequest,
							value
						};
					})
				].flat();
				const output = new MagicString(code);
				let changed = false;
				for (const source of sources) {
					if (!chunkSpecifiers.has(source.value)) continue;
					output.overwrite(source.start, source.end, JSON.stringify(appendDeploymentIdQuery(source.value, options.deploymentId)));
					changed = true;
				}
				if (!changed) return null;
				return magicStringTransformResult(output);
			}
		}
	};
}
//#endregion
export { WORKER_IMAGE_METADATA_PREFIX, createWorkerImageImportsPlugin };
