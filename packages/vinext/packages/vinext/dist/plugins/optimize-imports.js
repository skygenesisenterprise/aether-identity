import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { escapeRegExp } from "../utils/regex.js";
import { collectBindingNames, getAstName, parseProgram } from "./ast-utils.js";
import { magicStringTransformResult } from "./transform-result.js";
import { VIRTUAL_MODULE_ID_RE } from "../utils/virtual-module.js";
import { createRequire } from "node:module";
import fsp from "node:fs/promises";
import MagicString from "magic-string";
//#region src/plugins/optimize-imports.ts
/**
* Read a file's contents, returning null on any error.
* Module-level so a single function instance is shared across all transform calls.
*/
async function readFileSafe(filepath) {
	try {
		return await fsp.readFile(filepath, "utf-8");
	} catch {
		return null;
	}
}
/**
* Packages whose barrel imports are automatically optimized.
* Matches Next.js's built-in optimizePackageImports defaults plus vinext-specific
* compatibility entries for radix-ui, @chakra-ui/react, and @heroui/react.
* @see https://github.com/vercel/next.js/blob/9c31bbdaa/packages/next/src/server/config.ts#L1301
*/
const DEFAULT_OPTIMIZE_PACKAGES = [
	"lucide-react",
	"date-fns",
	"lodash-es",
	"ramda",
	"antd",
	"react-bootstrap",
	"ahooks",
	"@ant-design/icons",
	"@headlessui/react",
	"@headlessui-float/react",
	"@heroicons/react/20/solid",
	"@heroicons/react/24/solid",
	"@heroicons/react/24/outline",
	"@visx/visx",
	"@tremor/react",
	"rxjs",
	"@mui/material",
	"@mui/icons-material",
	"@chakra-ui/react",
	"recharts",
	"react-use",
	"effect",
	"@effect/schema",
	"@effect/platform",
	"@effect/platform-node",
	"@effect/platform-browser",
	"@effect/platform-bun",
	"@effect/sql",
	"@effect/sql-mssql",
	"@effect/sql-mysql2",
	"@effect/sql-pg",
	"@effect/sql-sqlite-node",
	"@effect/sql-sqlite-bun",
	"@effect/sql-sqlite-wasm",
	"@effect/sql-sqlite-react-native",
	"@effect/rpc",
	"@effect/rpc-http",
	"@effect/typeclass",
	"@effect/experimental",
	"@effect/opentelemetry",
	"@material-ui/core",
	"@material-ui/icons",
	"@tabler/icons-react",
	"mui-core",
	"react-icons/ai",
	"react-icons/bi",
	"react-icons/bs",
	"react-icons/cg",
	"react-icons/ci",
	"react-icons/di",
	"react-icons/fa",
	"react-icons/fa6",
	"react-icons/fc",
	"react-icons/fi",
	"react-icons/gi",
	"react-icons/go",
	"react-icons/gr",
	"react-icons/hi",
	"react-icons/hi2",
	"react-icons/im",
	"react-icons/io",
	"react-icons/io5",
	"react-icons/lia",
	"react-icons/lib",
	"react-icons/lu",
	"react-icons/md",
	"react-icons/pi",
	"react-icons/ri",
	"react-icons/rx",
	"react-icons/si",
	"react-icons/sl",
	"react-icons/tb",
	"react-icons/tfi",
	"react-icons/ti",
	"react-icons/vsc",
	"react-icons/wi",
	"radix-ui",
	"@heroui/react"
];
/**
* Packages whose subpath imports (`pkg/Sub`) are also optimized, in the RSC
* environment only. Their subpath entries are themselves barrels: heroui's
* Toast imports `UNSTABLE_ToastQueue` from "react-aria-components/Toast", whose
* other exports call createContext() at module scope and import "client-only"
* (https://github.com/cloudflare/vinext/issues/4007). Like Next.js's default
* Turbopack build, this drops the side-effect-free entry's "client-only"
* import: server-safe exports work, and client components still fail when
* their own modules are evaluated. SSR and the client keep the package's own
* module graph, so context modules are never instantiated twice there.
*/
const SUBPATH_OPTIMIZE_PACKAGES = ["react-aria-components"];
function isOptimizedSubpath(source, subpathPackages) {
	for (const pkg of subpathPackages) if (source.length > pkg.length + 1 && source.startsWith(`${pkg}/`)) return true;
	return false;
}
/**
* Return the directive that marks a module as an RSC boundary, if any.
* Re-exports must not be followed through such a module: importing its leaves
* directly would bypass the client reference, server reference, or cache wrapper.
*/
function findBoundaryDirective(ast) {
	for (const statement of ast.body) {
		if (statement.type !== "ExpressionStatement" || typeof statement.directive !== "string") return null;
		const directive = statement.directive;
		if (directive === "use client" || directive === "use server" || directive.startsWith("use cache")) return directive;
	}
	return null;
}
function createOptimizedImportSourceMatcher(packages, subpathPackages = []) {
	const pattern = [...[...packages].map(escapeRegExp), ...[...subpathPackages].map((pkg) => String.raw`${escapeRegExp(pkg)}/[^"'\s]+`)].join("|");
	if (!pattern) return () => false;
	const importFromPattern = new RegExp(String.raw`(?:^|[;}\n\r])\s*import(?!\s*\()(?:(?!\bfrom\b)[\s\S])*?\bfrom\s*["'](?:${pattern})["']`, "m");
	const quotedSourcePattern = new RegExp(String.raw`["'](?:${pattern})["']`);
	return (code) => code.includes("import") && code.includes("from") && quotedSourcePattern.test(code) && importFromPattern.test(code);
}
/**
* Resolve a package.json exports value to a string entry path.
* Prefers node → import → module → default conditions, recursing into nested objects.
* When `preferReactServer` is true (RSC environment), "react-server" is checked first
* so that packages like `react` and `react-dom` resolve their RSC-compatible entry points.
*/
function resolveExportsValue(value, preferReactServer) {
	if (typeof value === "string") return value;
	if (typeof value === "object" && value !== null) {
		const conditions = preferReactServer ? [
			"react-server",
			"node",
			"import",
			"module",
			"default"
		] : [
			"node",
			"import",
			"module",
			"default"
		];
		for (const key of conditions) {
			const nested = value[key];
			if (nested !== void 0) {
				const resolved = resolveExportsValue(nested, preferReactServer);
				if (resolved) return resolved;
			}
		}
	}
	return null;
}
/**
* Resolve a package name to its directory and parsed package.json.
* Handles packages with strict `exports` fields that don't expose `./package.json`
* by first resolving the main entry, then walking up to find the package root.
*/
async function resolvePackageInfo(packageName, projectRoot) {
	try {
		const req = createRequire(path.join(projectRoot, "package.json"));
		try {
			const pkgJsonPath = req.resolve(`${packageName}/package.json`);
			return {
				pkgDir: path.dirname(pkgJsonPath),
				pkgJson: JSON.parse(await fsp.readFile(pkgJsonPath, "utf-8"))
			};
		} catch {
			try {
				const mainEntry = req.resolve(packageName);
				let dir = path.dirname(mainEntry);
				for (let i = 0; i < 10; i++) {
					const candidate = path.join(dir, "package.json");
					try {
						const parsed = JSON.parse(await fsp.readFile(candidate, "utf-8"));
						if (parsed.name === packageName) return {
							pkgDir: dir,
							pkgJson: parsed
						};
					} catch {}
					const parent = path.dirname(dir);
					if (parent === dir) break;
					dir = parent;
				}
			} catch {
				return null;
			}
		}
		return null;
	} catch {
		return null;
	}
}
/**
* Resolve a package name to its ESM entry file path.
* Checks `exports["."]` → `module` → `main`, then falls back to require.resolve.
* Pass `preferReactServer: true` in the RSC environment to prefer the "react-server"
* export condition over "node"/"import" when resolving the barrel entry.
*/
async function resolvePackageEntry(packageName, projectRoot, preferReactServer) {
	try {
		const info = await resolvePackageInfo(packageName, projectRoot);
		if (!info) return null;
		const { pkgDir, pkgJson } = info;
		if (pkgJson.exports) {
			const dotExport = pkgJson.exports["."];
			if (dotExport) {
				const entryPath = resolveExportsValue(dotExport, preferReactServer);
				if (entryPath) return path.resolve(pkgDir, entryPath);
			}
		}
		const entryField = pkgJson.module ?? pkgJson.main;
		if (typeof entryField === "string") return path.resolve(pkgDir, entryField);
		const req = createRequire(path.join(projectRoot, "package.json"));
		return toSlash(req.resolve(packageName));
	} catch {
		return null;
	}
}
/**
* Build a map of exported names → source sub-module for a barrel file.
*
* Internal recursive helper used by buildBarrelExportMap. Parses a single file's
* AST and populates `exportMap` with resolved entries. Handles:
*   - `export * as Name from "sub-pkg"` — namespace re-export
*   - `export { A, B } from "sub-pkg"` — named re-export
*   - `import * as X; export { X }` — indirect namespace re-export
*   - `export * from "./sub"` — wildcard: recursively parse sub-module and merge exports
*
* Returns an empty map when the file cannot be read or has a parse error, so that
* recursive wildcard calls degrade gracefully without aborting the whole barrel walk.
*
* @param initialContent - Pre-read file content for `filePath`. If provided, skips the
*   `readFile` call for the entry file — avoids a redundant read when the caller
*   already has the content in hand.
*/
async function buildExportMapFromFile(filePath, readFile, cache, visited, initialContent) {
	if (visited.has(filePath)) return /* @__PURE__ */ new Map();
	visited.add(filePath);
	const cached = cache.get(filePath);
	if (cached) return cached;
	const content = initialContent ?? await readFile(filePath);
	if (!content) return /* @__PURE__ */ new Map();
	let ast;
	try {
		ast = parseProgram(content);
	} catch {
		return /* @__PURE__ */ new Map();
	}
	const exportMap = /* @__PURE__ */ new Map();
	const boundaryDirective = findBoundaryDirective(ast);
	const importBindings = /* @__PURE__ */ new Map();
	const localDeclarations = /* @__PURE__ */ new Set();
	const fileDir = path.dirname(filePath);
	/**
	* Normalize a source specifier: resolve relative paths to absolute so that
	* entries in the export map always store absolute paths for file references.
	* Bare package specifiers (e.g. "@radix-ui/react-slot") are returned unchanged.
	*/
	function normalizeSource(source) {
		return source.startsWith(".") ? path.join(fileDir, source) : source;
	}
	function declarationNames(node) {
		const names = /* @__PURE__ */ new Set();
		if (!node) return names;
		if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") collectBindingNames(node.id, names);
		else if (node.type === "VariableDeclaration") for (const declaration of node.declarations) collectBindingNames(declaration.id, names);
		return names;
	}
	function recordLocalDeclaration(node) {
		for (const name of declarationNames(node)) localDeclarations.add(name);
	}
	for (const node of ast.body) switch (node.type) {
		case "ImportDeclaration": {
			const rawSource = typeof node.source?.value === "string" ? node.source.value : null;
			if (!rawSource) break;
			const source = normalizeSource(rawSource);
			for (const spec of node.specifiers) switch (spec.type) {
				case "ImportNamespaceSpecifier":
					importBindings.set(spec.local.name, {
						source,
						isNamespace: true
					});
					break;
				case "ImportSpecifier":
					{
						const name = getAstName(spec.imported);
						if (name === null) break;
						importBindings.set(spec.local.name, {
							source,
							isNamespace: false,
							originalName: name
						});
					}
					break;
				case "ImportDefaultSpecifier": importBindings.set(spec.local.name, {
					source,
					isNamespace: false,
					originalName: "default"
				});
			}
			break;
		}
		case "FunctionDeclaration":
		case "ClassDeclaration":
		case "VariableDeclaration":
			recordLocalDeclaration(node);
			break;
		case "ExportNamedDeclaration": recordLocalDeclaration(node.declaration);
	}
	for (const node of ast.body) switch (node.type) {
		case "ExportAllDeclaration": {
			const rawSource = typeof node.source?.value === "string" ? node.source.value : null;
			if (!rawSource) break;
			if (node.exported) {
				const name = getAstName(node.exported);
				if (name !== null) exportMap.set(name, {
					source: normalizeSource(rawSource),
					isNamespace: true
				});
			} else if (rawSource.startsWith(".")) {
				const subPath = path.join(fileDir, rawSource);
				const candidates = [
					subPath,
					`${subPath}.js`,
					`${subPath}.mjs`,
					`${subPath}.cjs`,
					`${subPath}.ts`,
					`${subPath}.tsx`,
					`${subPath}.jsx`,
					`${subPath}.mts`,
					`${subPath}.cts`,
					`${subPath}/index.js`,
					`${subPath}/index.mjs`,
					`${subPath}/index.cjs`,
					`${subPath}/index.ts`,
					`${subPath}/index.tsx`,
					`${subPath}/index.jsx`,
					`${subPath}/index.mts`,
					`${subPath}/index.cts`
				];
				for (const candidate of candidates) {
					const candidateContent = await readFile(candidate);
					if (candidateContent !== null) {
						const subMap = await buildExportMapFromFile(candidate, readFile, cache, visited, candidateContent);
						for (const [name, entry] of subMap) if (!exportMap.has(name)) exportMap.set(name, entry);
						break;
					}
				}
			}
			break;
		}
		case "ExportNamedDeclaration": {
			const rawSource = typeof node.source?.value === "string" ? node.source.value : null;
			if (rawSource) {
				const source = normalizeSource(rawSource);
				for (const spec of node.specifiers) {
					const exported = getAstName(spec.exported);
					const local = getAstName(spec.local);
					if (exported !== null) exportMap.set(exported, {
						source,
						isNamespace: false,
						originalName: local ?? void 0
					});
				}
			} else if (node.specifiers.length > 0) for (const spec of node.specifiers) {
				const exported = getAstName(spec.exported);
				const local = getAstName(spec.local);
				if (exported === null || local === null) continue;
				const binding = importBindings.get(local);
				if (binding) exportMap.set(exported, {
					source: binding.source,
					isNamespace: binding.isNamespace,
					originalName: binding.isNamespace ? void 0 : binding.originalName
				});
				else if (localDeclarations.has(local)) exportMap.set(exported, {
					source: filePath,
					isNamespace: false,
					originalName: exported
				});
			}
			else if (node.declaration) {
				const decl = node.declaration;
				for (const name of declarationNames(decl)) exportMap.set(name, {
					source: filePath,
					isNamespace: false,
					originalName: name
				});
			}
			break;
		}
	}
	if (boundaryDirective) {
		const isSsrBoundary = boundaryDirective !== "use client";
		for (const [name, entry] of exportMap) exportMap.set(name, {
			...entry,
			rscBoundary: filePath,
			ssrBoundary: isSsrBoundary ? filePath : entry.ssrBoundary
		});
	}
	cache.set(filePath, exportMap);
	return exportMap;
}
/**
* Build a map of exported names → source sub-module for a barrel package.
*
* Parses the barrel entry file AST and extracts the export map.
* Handles: `export * as X from`, `export { A } from`, `import * as X; export { X }`,
* and `export * from "./sub"` (recursively resolves wildcard re-exports).
*
* Returns null if `entryPath` is empty, the file cannot be read, or the file
* has a parse error. Returns an empty map if the file is valid but exports
* nothing.
*
* @param entryPath - Pre-resolved absolute path to the barrel entry file (the
*   caller owns entry resolution + its caching), or null when it could not be
*   resolved.
*/
async function buildBarrelExportMap(entryPath, readFile, cache) {
	if (!entryPath) return null;
	const exportMapCache = cache ?? /* @__PURE__ */ new Map();
	const cached = exportMapCache.get(entryPath);
	if (cached) return cached;
	const content = await readFile(entryPath);
	if (!content) return null;
	return await buildExportMapFromFile(entryPath, readFile, exportMapCache, /* @__PURE__ */ new Set(), content);
}
/**
* Resolve a specifier with Vite's resolver, returning the id only when it is a
* file in the module graph (not external or virtual).
*/
async function resolveFileId(ctx, source, importer) {
	const resolved = await ctx.resolve(source, importer, { skipSelf: true });
	if (!resolved || resolved.external || !path.isAbsolute(resolved.id)) return null;
	return resolved.id;
}
/**
* Creates the vinext:optimize-imports Vite plugin.
*
* @param nextConfig - Resolved Next.js config (may be undefined before config hook runs).
* @param getRoot - Returns the current project root (set by the vinext:config hook).
*/
function createOptimizeImportsPlugin(getNextConfig, getRoot) {
	const barrelCaches = {
		exportMapCache: /* @__PURE__ */ new Map(),
		subpkgOrigin: /* @__PURE__ */ new Map()
	};
	const entryPathCache = /* @__PURE__ */ new Map();
	let optimizedPackages = /* @__PURE__ */ new Set();
	let hasOptimizedImportSource = () => false;
	let hasOptimizedRscImportSource = () => false;
	const registeredBarrels = /* @__PURE__ */ new Set();
	return {
		name: "vinext:optimize-imports",
		buildStart() {
			const nextConfig = getNextConfig();
			optimizedPackages = /* @__PURE__ */ new Set([...DEFAULT_OPTIMIZE_PACKAGES, ...nextConfig?.optimizePackageImports ?? []]);
			hasOptimizedImportSource = createOptimizedImportSourceMatcher(optimizedPackages);
			hasOptimizedRscImportSource = createOptimizedImportSourceMatcher(optimizedPackages, SUBPATH_OPTIMIZE_PACKAGES);
			entryPathCache.clear();
			barrelCaches.exportMapCache.clear();
			barrelCaches.subpkgOrigin.clear();
			registeredBarrels.clear();
		},
		async resolveId(source) {
			if (this.environment?.name === "client") return;
			const envKey = this.environment?.name === "rsc" ? "rsc" : "ssr";
			const barrelEntry = barrelCaches.subpkgOrigin.get(envKey)?.get(source);
			if (!barrelEntry) return;
			return await this.resolve(source, barrelEntry, { skipSelf: true }) ?? void 0;
		},
		transform: {
			filter: {
				id: {
					include: /\.(tsx?|jsx?|mjs)(?:\?v=\w+)?$/,
					exclude: VIRTUAL_MODULE_ID_RE
				},
				code: /\bimport\b[\s\S]*\bfrom\b/
			},
			async handler(code, id) {
				const env = this.environment;
				if (env?.name === "client") return null;
				const preferReactServer = env?.name === "rsc";
				const packages = optimizedPackages;
				if (!(preferReactServer ? hasOptimizedRscImportSource : hasOptimizedImportSource)(code)) return null;
				let ast;
				try {
					ast = parseProgram(code);
				} catch {
					return null;
				}
				if (preferReactServer && findBoundaryDirective(ast) === "use client") return null;
				const s = new MagicString(code);
				let hasChanges = false;
				const root = getRoot();
				for (const node of ast.body) {
					if (node.type !== "ImportDeclaration") continue;
					const importSource = typeof node.source?.value === "string" ? node.source.value : null;
					if (!importSource) continue;
					const isSubpath = !packages.has(importSource) && preferReactServer && isOptimizedSubpath(importSource, SUBPATH_OPTIMIZE_PACKAGES);
					if (!isSubpath && !packages.has(importSource)) continue;
					let barrelEntry;
					if (isSubpath) {
						barrelEntry = await resolveFileId(this, importSource, id);
						if (barrelEntry) barrelEntry = barrelEntry.replace(/\?.*$/, "");
					} else {
						const cacheKey = `${preferReactServer ? "rsc" : "ssr"}:${importSource}`;
						barrelEntry = entryPathCache.get(cacheKey);
						if (barrelEntry === void 0) {
							barrelEntry = await resolvePackageEntry(importSource, root, preferReactServer);
							entryPathCache.set(cacheKey, barrelEntry ?? null);
						}
					}
					const exportMap = await buildBarrelExportMap(barrelEntry, readFileSafe, barrelCaches.exportMapCache);
					if (!exportMap || !barrelEntry) continue;
					const getEntry = (name) => {
						const entry = exportMap.get(name);
						const boundary = preferReactServer ? entry?.rscBoundary : entry?.ssrBoundary;
						return boundary ? {
							source: boundary,
							isNamespace: false,
							originalName: name
						} : entry;
					};
					const envKey = preferReactServer ? "rsc" : "ssr";
					const registeredKey = `${envKey}:${barrelEntry}`;
					if (!isSubpath && !registeredBarrels.has(registeredKey)) {
						registeredBarrels.add(registeredKey);
						let envOriginMap = barrelCaches.subpkgOrigin.get(envKey);
						if (!envOriginMap) {
							envOriginMap = /* @__PURE__ */ new Map();
							barrelCaches.subpkgOrigin.set(envKey, envOriginMap);
						}
						for (const name of exportMap.keys()) {
							const source = getEntry(name).source;
							if (!source.startsWith("/") && !source.startsWith(".") && !envOriginMap.has(source)) envOriginMap.set(source, barrelEntry);
						}
					}
					const specifiers = [];
					let allResolved = true;
					for (const spec of node.specifiers) {
						switch (spec.type) {
							case "ImportSpecifier": {
								const imported = getAstName(spec.imported);
								if (imported === null) {
									allResolved = false;
									break;
								}
								specifiers.push({
									local: spec.local.name,
									imported
								});
								if (!exportMap.has(imported)) allResolved = false;
								break;
							}
							case "ImportDefaultSpecifier":
								specifiers.push({
									local: spec.local.name,
									imported: "default"
								});
								if (!exportMap.has("default")) allResolved = false;
								break;
							case "ImportNamespaceSpecifier": allResolved = false;
						}
						if (!allResolved) break;
					}
					if (!allResolved || specifiers.length === 0) {
						if (allResolved === false) {
							for (const spec of node.specifiers) if (spec.type === "ImportSpecifier") {
								const imported = getAstName(spec.imported);
								if (imported !== null && !exportMap.has(imported)) {
									console.debug(`[vinext:optimize-imports] skipping "${importSource}": could not resolve specifier "${imported}" in barrel export map`);
									break;
								}
							} else if (spec.type === "ImportDefaultSpecifier" && !exportMap.has("default")) {
								console.debug(`[vinext:optimize-imports] skipping "${importSource}": default export not found in barrel export map`);
								break;
							} else if (spec.type === "ImportNamespaceSpecifier") break;
						}
						continue;
					}
					if (isSubpath && specifiers.every(({ imported }) => getEntry(imported)?.source === barrelEntry)) continue;
					const resolvedPackageSources = /* @__PURE__ */ new Map();
					if (isSubpath) {
						for (const { imported } of specifiers) {
							const source = getEntry(imported)?.source;
							if (!source || path.isAbsolute(source) || resolvedPackageSources.has(source)) continue;
							const resolvedId = await resolveFileId(this, source, barrelEntry);
							if (!resolvedId) {
								allResolved = false;
								break;
							}
							resolvedPackageSources.set(source, resolvedId);
						}
						if (!allResolved) continue;
					}
					const bySource = /* @__PURE__ */ new Map();
					for (const { local, imported } of specifiers) {
						const entry = getEntry(imported);
						if (!entry) continue;
						const resolvedSource = resolvedPackageSources.get(entry.source) ?? entry.source;
						const key = `${resolvedSource}::${entry.isNamespace}`;
						let group = bySource.get(key);
						if (!group) {
							group = {
								source: resolvedSource,
								locals: [],
								isNamespace: entry.isNamespace
							};
							bySource.set(key, group);
						}
						group.locals.push({
							local,
							originalName: entry.isNamespace ? void 0 : entry.originalName
						});
					}
					const replacements = [];
					for (const { source, locals, isNamespace } of bySource.values()) if (isNamespace) for (const { local } of locals) replacements.push(`import * as ${local} from ${JSON.stringify(source)}`);
					else {
						const defaultLocals = [];
						const namedSpecs = [];
						for (const { local, originalName } of locals) if (originalName === "default") defaultLocals.push(local);
						else if (originalName !== void 0 && originalName !== local) namedSpecs.push(`${originalName} as ${local}`);
						else namedSpecs.push(local);
						for (const local of defaultLocals) replacements.push(`import ${local} from ${JSON.stringify(source)}`);
						if (namedSpecs.length > 0) replacements.push(`import { ${namedSpecs.join(", ")} } from ${JSON.stringify(source)}`);
					}
					s.overwrite(node.start, node.end, replacements.join(";\n") + ";");
					hasChanges = true;
				}
				if (!hasChanges) return null;
				return magicStringTransformResult(s);
			}
		}
	};
}
//#endregion
export { DEFAULT_OPTIMIZE_PACKAGES, SUBPATH_OPTIMIZE_PACKAGES, buildBarrelExportMap, createOptimizeImportsPlugin, createOptimizedImportSourceMatcher };
