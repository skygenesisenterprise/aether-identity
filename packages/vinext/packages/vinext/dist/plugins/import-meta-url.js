import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { SCRIPT_MODULE_ID_RE, collectBindingNames, forEachAstChild, isIdentifierNamed, parseProgram, scriptParserLanguage } from "./ast-utils.js";
import { magicStringTransformResult, omitUnusedBuildSourcemap } from "./transform-result.js";
import { canonicalizeFilePath, isPathInsideOrEqual, stripViteModuleQuery } from "../utils/path.js";
import { VIRTUAL_MODULE_ID_RE } from "../utils/virtual-module.js";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import MagicString from "magic-string";
//#region src/plugins/import-meta-url.ts
const MAX_DEPENDENCY_FORMAT_CACHE_ENTRIES = 512;
const MAX_TRANSFORM_CACHE_ENTRIES = 2048;
const BLOCK_COMMENT_PATTERN = String.raw`\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/`;
const JAVASCRIPT_TRIVIA_PATTERN = String.raw`(?:\s|${BLOCK_COMMENT_PATTERN}|\/\/[^\r\n\u2028\u2029]*)*`;
const UNICODE_IDENTIFIER_ESCAPE_PATTERN = String.raw`\\u(?:[\dA-Fa-f]{4}|\{[\dA-Fa-f]+\})`;
const IMPORT_META_URL_CANDIDATE_PATTERN = String.raw`\bimport${JAVASCRIPT_TRIVIA_PATTERN}\.${JAVASCRIPT_TRIVIA_PATTERN}meta${JAVASCRIPT_TRIVIA_PATTERN}\??\.${JAVASCRIPT_TRIVIA_PATTERN}(?:u|${UNICODE_IDENTIFIER_ESCAPE_PATTERN})(?:r|${UNICODE_IDENTIFIER_ESCAPE_PATTERN})(?:l|${UNICODE_IDENTIFIER_ESCAPE_PATTERN})`;
const IMPORT_META_URL_CANDIDATE_RE = new RegExp(IMPORT_META_URL_CANDIDATE_PATTERN, "u");
const SOURCE_IDENTITY_FILTER_RE = new RegExp(`${IMPORT_META_URL_CANDIDATE_PATTERN}|__filename|__dirname`, "u");
function createImportMetaUrlPlugin(options) {
	let rootPaths;
	let outputDirs = [];
	let resolveEmittedModuleFileName = (_, fileName) => fileName;
	const transformCache = /* @__PURE__ */ new Map();
	const dependencyModuleCache = /* @__PURE__ */ new Map();
	const emittedModuleIdentity = createEmittedModuleIdentity();
	function dependencyModule(id) {
		const cleanId = stripViteModuleQuery(id);
		const paths = getRootPaths();
		const cached = dependencyModuleCache.get(cleanId);
		if (cached && cached.canonicalRoot === paths?.canonicalRoot) return cached.value;
		const dependency = canonicalDependencyModuleId(cleanId, paths);
		const result = dependency === null ? null : {
			canonicalId: dependency.canonicalId,
			isCommonJs: isCommonJsDependency(dependency.canonicalId, dependency.allowUnpackaged)
		};
		setBoundedCacheEntry(dependencyModuleCache, cleanId, {
			canonicalRoot: paths?.canonicalRoot,
			value: result
		}, MAX_DEPENDENCY_FORMAT_CACHE_ENTRIES);
		return result;
	}
	function commonJsDependencyCanonicalId(id) {
		const dependency = dependencyModule(id);
		return dependency?.isCommonJs ? dependency.canonicalId : null;
	}
	function getRootPaths() {
		const root = options.getRoot();
		if (!root) return rootPaths;
		if (!rootPaths || rootPaths.root !== root) rootPaths = createRootPaths(root, { outputDirs });
		return rootPaths;
	}
	return {
		vitePlugin: {
			name: "vinext:import-meta-url",
			enforce: "post",
			configResolved(config) {
				const root = options.getRoot() ?? config.root;
				const environments = Object.entries(config.environments ?? {});
				outputDirs = [config.build.outDir, ...environments.map(([, environment]) => environment.build.outDir)];
				resolveEmittedModuleFileName = options.createEmittedModuleFileNameResolver?.(config) ?? ((_, fileName) => fileName);
				rootPaths = createRootPaths(root, { outputDirs });
			},
			watchChange() {
				dependencyModuleCache.clear();
			},
			transform: {
				filter: {
					id: {
						include: SCRIPT_MODULE_ID_RE,
						exclude: VIRTUAL_MODULE_ID_RE
					},
					code: SOURCE_IDENTITY_FILTER_RE
				},
				handler(code, id) {
					if (!mayContainSourceIdentityToken(code)) return null;
					const cleanId = stripViteModuleQuery(id);
					if (this.environment?.config?.consumer !== "client") {
						const dependency = dependencyModule(cleanId);
						if (dependency) {
							const importMetaUrlReplacement = mayContainImportMetaUrl(code) ? this.environment.mode === "dev" ? JSON.stringify(pathToFileURL(dependency.canonicalId).href) : emittedModuleIdentity.importMetaUrlInitializer : void 0;
							const cjsGlobalInitializers = dependency.isCommonJs && mayContainServerCjsGlobal(code) ? this.environment.mode === "dev" ? sourcePathCjsGlobalInitializers(dependency.canonicalId) : emittedModuleIdentity.cjsGlobalInitializers : void 0;
							if (importMetaUrlReplacement !== void 0 || cjsGlobalInitializers) return omitUnusedBuildSourcemap(this.environment, rewriteModuleIdentity(code, {
								id: dependency.canonicalId,
								importMetaUrlReplacement,
								cjsGlobalInitializers
							}));
						}
					}
					if (isNodeModulesId(cleanId)) return null;
					const paths = getRootPaths();
					if (!paths) return null;
					const canonicalId = transformableModuleCanonicalId(cleanId, paths);
					if (!canonicalId) return null;
					const environment = this.environment?.name === "client" ? "client" : "server";
					const explicitCommonJs = [".cjs", ".cts"].includes(path.extname(canonicalId));
					const transformKind = environment === "client" ? "client" : explicitCommonJs ? this.environment.mode === "dev" ? "server-cjs-dev" : "server-cjs-build" : this.environment.mode === "dev" ? "server-dev" : "server-build";
					let entry = transformCache.get(id);
					if (!entry || entry.source !== code || entry.canonicalRoot !== paths.canonicalRoot || entry.canonicalId !== canonicalId) {
						entry = {
							source: code,
							canonicalRoot: paths.canonicalRoot,
							canonicalId,
							results: /* @__PURE__ */ new Map()
						};
						setBoundedCacheEntry(transformCache, id, entry, MAX_TRANSFORM_CACHE_ENTRIES);
					}
					const cached = entry.results.get(transformKind);
					if (cached) return omitUnusedBuildSourcemap(this.environment, cached.value);
					const value = rewriteCanonicalSourceIdentity(code, canonicalId, paths, environment, this.environment.mode === "build" && mayContainServerCjsGlobal(code) ? emittedModuleIdentity.cjsGlobalInitializers : sourcePathCjsGlobalInitializers(canonicalId));
					entry.results.set(transformKind, { value });
					return omitUnusedBuildSourcemap(this.environment, value);
				}
			},
			renderChunk: {
				order: "post",
				handler(code, chunk, outputOptions) {
					if (this.environment?.config.consumer !== "server" || outputOptions.format !== "es") return null;
					const emittedFileName = resolveEmittedModuleFileName(this.environment?.name, chunk.fileName);
					return omitUnusedBuildSourcemap(this.environment, finalizeEmittedModuleIdentity(code, emittedModuleIdentity.replacements, emittedFileName));
				}
			}
		},
		optimizeDepsPlugin: {
			name: "vinext:import-meta-url:optimize-deps",
			transform: {
				filter: {
					id: /\.(?:[cm]?[jt]s|[jt]sx)(?:\?.*)?$/,
					code: SOURCE_IDENTITY_FILTER_RE
				},
				handler(code, id) {
					if (!mayContainSourceIdentityToken(code)) return null;
					const dependency = dependencyModule(id);
					if (!dependency) return null;
					return rewriteModuleIdentity(code, {
						id: dependency.canonicalId,
						importMetaUrlReplacement: mayContainImportMetaUrl(code) ? emittedModuleIdentity.importMetaUrlInitializer : void 0,
						cjsGlobalInitializers: dependency.isCommonJs && mayContainServerCjsGlobal(code) ? emittedModuleIdentity.cjsGlobalInitializers : void 0
					});
				}
			},
			renderChunk: {
				order: "post",
				handler(code, chunk, outputOptions) {
					if (outputOptions.format !== "es") return null;
					return finalizeEmittedModuleIdentity(code, emittedModuleIdentity.replacements, chunk.fileName);
				}
			}
		},
		isBundledCommonJsDependencyId: (id) => commonJsDependencyCanonicalId(id) !== null
	};
}
function rewriteImportMetaUrl(code, id, root, environment) {
	if (!mayContainImportMetaUrl(code)) return null;
	return rewriteCanonicalSourceIdentity(code, canonicalizeFilePath(id), createRootPaths(root), environment);
}
function rewriteServerCjsGlobals(code, id, root) {
	if (!mayContainServerCjsGlobal(code)) return null;
	const rootPaths = createRootPaths(root);
	const canonicalId = transformableModuleCanonicalId(id, rootPaths);
	if (!canonicalId) return null;
	return rewriteCanonicalSourceIdentity(code, canonicalId, rootPaths, "server");
}
function rewriteCanonicalSourceIdentity(code, canonicalId, rootPaths, environment, cjsGlobalInitializers) {
	return rewriteModuleIdentity(code, {
		id: canonicalId,
		importMetaUrlReplacement: mayContainImportMetaUrl(code) ? JSON.stringify(importMetaUrlValue(canonicalId, rootPaths, environment)) : void 0,
		cjsGlobalInitializers: environment === "server" && mayContainServerCjsGlobal(code) ? cjsGlobalInitializers ?? sourcePathCjsGlobalInitializers(canonicalId) : void 0
	});
}
function createEmittedModuleIdentity() {
	const nonce = randomUUID().replaceAll("-", "");
	const filenameMarker = `__VINEXT_EMITTED_MODULE_FILENAME_${nonce}__`;
	const dirnameMarker = `__VINEXT_EMITTED_MODULE_DIRNAME_${nonce}__`;
	const urlMarker = `__VINEXT_EMITTED_MODULE_URL_${nonce}__`;
	const filenameSentinel = JSON.stringify(filenameMarker);
	const dirnameSentinel = JSON.stringify(dirnameMarker);
	const urlSentinel = JSON.stringify(urlMarker);
	return {
		cjsGlobalInitializers: {
			__filename: emittedModuleIdentityInitializer(filenameSentinel),
			__dirname: emittedModuleIdentityInitializer(dirnameSentinel)
		},
		importMetaUrlInitializer: emittedModuleIdentityInitializer(urlSentinel),
		replacements: /* @__PURE__ */ new Map([
			[filenameSentinel, "__filename"],
			[dirnameSentinel, "__dirname"],
			[urlSentinel, "url"]
		])
	};
}
function emittedModuleIdentityInitializer(sentinel) {
	return `({ get value() { return ${sentinel}; } }).value`;
}
function finalizeEmittedModuleIdentity(code, emittedIdentitySentinels, fileName) {
	if (!code.includes("__VINEXT_EMITTED_MODULE_")) return null;
	const runtimeBindings = new Set(code.match(/\b__vinext_module_(?:process|fs|url|identity)_*\b/g) ?? []);
	function selectRuntimeBinding(base) {
		let binding = base;
		while (runtimeBindings.has(binding)) binding += "_";
		return binding;
	}
	const processNamespaceBinding = selectRuntimeBinding("__vinext_module_process");
	const fsNamespaceBinding = selectRuntimeBinding("__vinext_module_fs");
	const urlNamespaceBinding = selectRuntimeBinding("__vinext_module_url");
	const identityBinding = selectRuntimeBinding("__vinext_module_identity");
	const emittedFileName = toSlash(fileName).replace(/^\.\//, "").replace(/^\/+/, "");
	const processCwd = `(typeof ${processNamespaceBinding}.cwd === "function" ? ${processNamespaceBinding}.cwd() : "")`;
	const emittedPathFallback = emittedFileName ? `(${processCwd}.replace(/[\\\\/]$/, "") + ${JSON.stringify(`/${emittedFileName}`)})` : `(${processCwd} || "/")`;
	const emittedDirName = path.dirname(emittedFileName);
	const emittedDirFallback = emittedDirName === "." ? `(${processCwd} || "/")` : `(${processCwd}.replace(/[\\\\/]$/, "") + ${JSON.stringify(`/${emittedDirName}`)})`;
	const absoluteEmittedPath = JSON.stringify(`/${emittedFileName}`.replace(/\/$/, "") || "/");
	const replacements = {
		__filename: `${identityBinding}.filename`,
		__dirname: `${identityBinding}.dirname`,
		url: `${identityBinding}.url`
	};
	const output = new MagicString(code);
	let changed = false;
	const usedFields = /* @__PURE__ */ new Set();
	for (const [sentinel, field] of emittedIdentitySentinels) {
		let start = code.indexOf(sentinel);
		while (start !== -1) {
			output.overwrite(start, start + sentinel.length, replacements[field]);
			changed = true;
			usedFields.add(field);
			start = code.indexOf(sentinel, start + sentinel.length);
		}
	}
	if (!changed) return null;
	const needsUrl = usedFields.has("url");
	const needsPath = usedFields.has("__filename") || usedFields.has("__dirname");
	const runtimePreamble = [
		...needsPath ? [`import * as ${processNamespaceBinding} from "node:process";`] : [],
		...needsPath ? [`import * as ${fsNamespaceBinding} from "node:fs";`] : [],
		...needsUrl ? [`import * as ${urlNamespaceBinding} from "node:url";`] : [],
		`const ${identityBinding} = (() => {`,
		...needsPath ? [
			`  const filename = import.meta.filename;`,
			`  const native = typeof filename === "string" && ${fsNamespaceBinding}.existsSync(filename);`,
			`  const resolvedFilename = native ? filename : ${emittedPathFallback};`
		] : [`  const runtimeUrl = import.meta.url;`, `  const runtimeFilename = import.meta.filename;`],
		`  return {`,
		...needsPath ? [`    filename: resolvedFilename,`, `    dirname: native ? import.meta.dirname : ${emittedDirFallback},`] : [],
		...needsUrl ? [needsPath ? `    url: ${urlNamespaceBinding}.pathToFileURL(resolvedFilename).href,` : `    url: typeof runtimeUrl === "string" && runtimeUrl.startsWith("file:") ? runtimeUrl : ${urlNamespaceBinding}.pathToFileURL(typeof runtimeFilename === "string" ? runtimeFilename : ${absoluteEmittedPath}).href,`] : [],
		`  };`,
		`})();`,
		""
	].join("\n");
	if (code.startsWith("#!")) output.appendLeft(code.indexOf("\n") + 1, runtimePreamble);
	else output.prepend(runtimePreamble);
	return magicStringTransformResult(output);
}
function rewriteModuleIdentity(code, options) {
	let ast;
	try {
		ast = parseProgram(code, {
			lang: scriptParserLanguage(options.id) ?? "jsx",
			sourceType: options.cjsGlobalInitializers ? "commonjs" : void 0
		});
	} catch {
		if (!options.cjsGlobalInitializers) return null;
		try {
			ast = parseProgram(code, { lang: scriptParserLanguage(options.id) ?? "jsx" });
		} catch {
			return null;
		}
	}
	const output = new MagicString(code);
	let changed = false;
	if (options.importMetaUrlReplacement !== void 0) {
		const importMetaRanges = collectImportMetaUrlRanges(ast);
		if (importMetaRanges.length > 0) for (const range of importMetaRanges) {
			output.overwrite(range.start, range.end, options.importMetaUrlReplacement);
			changed = true;
		}
	}
	if (options.cjsGlobalInitializers) {
		const injected = injectServerCjsGlobals(ast, options.cjsGlobalInitializers);
		if (injected) {
			output.appendLeft(findDirectivePrologueEnd(ast), `\n${injected}`);
			changed = true;
		}
	}
	if (!changed) return null;
	return magicStringTransformResult(output);
}
function isNodeModulesId(id) {
	return id.includes("/node_modules/") || id.includes("\\node_modules\\");
}
function setBoundedCacheEntry(cache, key, value, limit) {
	if (!cache.has(key) && cache.size >= limit) {
		const oldestKey = cache.keys().next().value;
		if (oldestKey !== void 0) cache.delete(oldestKey);
	}
	cache.set(key, value);
}
function canonicalDependencyModuleId(id, rootPaths) {
	const cleanId = stripViteModuleQuery(id);
	if (!cleanId || cleanId.startsWith("\0")) return null;
	let filePath;
	try {
		filePath = cleanId.startsWith("file:") ? toSlash(fileURLToPath(cleanId)) : toSlash(cleanId);
	} catch {
		return null;
	}
	if (!path.isAbsolute(filePath)) return null;
	if (scriptParserLanguage(filePath) === null) return null;
	const canonicalId = canonicalizeFilePath(filePath);
	if (isNodeModulesId(filePath)) return {
		canonicalId,
		allowUnpackaged: true
	};
	if (!rootPaths || isPathInsideOrEqual(rootPaths.canonicalRoot, canonicalId)) return null;
	return {
		canonicalId,
		allowUnpackaged: false
	};
}
function isCommonJsDependency(canonicalId, allowUnpackaged) {
	const extension = path.extname(canonicalId);
	if (extension === ".cjs" || extension === ".cts") return true;
	if (extension === ".mjs" || extension === ".mts") return false;
	let directory = path.dirname(canonicalId);
	for (;;) {
		const packageJsonPath = path.join(directory, "package.json");
		if (fs.existsSync(packageJsonPath)) try {
			return JSON.parse(fs.readFileSync(packageJsonPath, "utf8")).type !== "module";
		} catch {
			return true;
		}
		if (path.basename(directory) === "node_modules") return allowUnpackaged;
		const parent = path.dirname(directory);
		if (parent === directory) return allowUnpackaged;
		directory = parent;
	}
}
function createRootPaths(root, options = {}) {
	const canonicalRoot = canonicalizeFilePath(root);
	return {
		root,
		canonicalRoot,
		excludedRelativePrefixes: excludedRelativePrefixes(canonicalRoot, options)
	};
}
function transformableModuleCanonicalId(id, rootPaths) {
	if (!id || id.startsWith("\0")) return null;
	if (!path.isAbsolute(id)) return null;
	const slashedInputId = toSlash(id);
	if (slashedInputId.includes("/node_modules/")) return null;
	if (scriptParserLanguage(slashedInputId) === null) return null;
	const canonicalId = canonicalizeFilePath(id);
	if (!isPathInsideOrEqual(rootPaths.canonicalRoot, canonicalId)) return null;
	if (isExcludedRelativePath(path.relative(rootPaths.canonicalRoot, canonicalId), rootPaths.excludedRelativePrefixes)) return null;
	return canonicalId;
}
function mayContainImportMetaUrl(code) {
	return IMPORT_META_URL_CANDIDATE_RE.test(code);
}
function mayContainSourceIdentityToken(code) {
	return mayContainImportMetaUrl(code) || mayContainServerCjsGlobal(code);
}
function mayContainServerCjsGlobal(code) {
	return code.includes("__filename") || code.includes("__dirname");
}
function excludedRelativePrefixes(canonicalRoot, options) {
	const prefixes = /* @__PURE__ */ new Set([
		".next",
		".vinext",
		".vinext-local-package",
		"dist",
		"out"
	]);
	for (const outputDir of options.outputDirs ?? []) {
		const absoluteOutputDir = path.isAbsolute(outputDir) ? outputDir : path.resolve(canonicalRoot, outputDir);
		const canonicalOutputDir = canonicalizeFilePath(absoluteOutputDir);
		if (!isPathInsideOrEqual(canonicalRoot, canonicalOutputDir)) continue;
		const relativePath = path.relative(canonicalRoot, canonicalOutputDir);
		if (relativePath && relativePath !== ".") prefixes.add(relativePath);
	}
	return [...prefixes];
}
function isExcludedRelativePath(relativePath, prefixes) {
	return prefixes.some((prefix) => relativePath === prefix || relativePath.startsWith(`${prefix}/`));
}
function importMetaUrlValue(canonicalId, rootPaths, environment) {
	if (environment === "client") return `file:///ROOT/${path.relative(rootPaths.canonicalRoot, canonicalId)}`;
	return pathToFileURL(canonicalId).href;
}
function collectImportMetaUrlRanges(ast) {
	const ranges = [];
	function visit(value) {
		if (isImportMetaUrlNode(value)) {
			ranges.push({
				start: value.start,
				end: value.end
			});
			return;
		}
		if (isChainExpressionWrappingImportMetaUrl(value)) {
			ranges.push({
				start: value.start,
				end: value.end
			});
			return;
		}
		if (isNewUrlExpression(value)) {
			const args = value.arguments;
			for (let index = 0; index < args.length; index += 1) {
				if (index === 1 && isImportMetaUrlBaseNode(args[index])) continue;
				visit(args[index]);
			}
			return;
		}
		forEachAstChild(value, visit);
	}
	visit(ast);
	return ranges;
}
const CJS_GLOBALS = ["__filename", "__dirname"];
function isCjsGlobalName(name) {
	return name === "__filename" || name === "__dirname";
}
function sourcePathCjsGlobalInitializers(canonicalId) {
	return {
		__filename: JSON.stringify(canonicalId),
		__dirname: JSON.stringify(path.dirname(canonicalId))
	};
}
function injectServerCjsGlobals(ast, initializers) {
	const analysis = analyzeServerCjsGlobals(ast);
	const parts = CJS_GLOBALS.filter((name) => analysis.reads.has(name) && !analysis.moduleBindings.has(name)).map((name) => `var ${name} = ${initializers[name]};`);
	return parts.length ? parts.join("") : null;
}
function analyzeServerCjsGlobals(ast) {
	const reads = /* @__PURE__ */ new Set();
	const moduleBindings = /* @__PURE__ */ new Set();
	function recordBinding(pattern) {
		const names = /* @__PURE__ */ new Set();
		collectBindingNames(pattern, names);
		for (const name of names) if (isCjsGlobalName(name)) moduleBindings.add(name);
	}
	function recordDirectTopLevelBindings(statement) {
		switch (statement.type) {
			case "ImportDeclaration":
				if (statement.importKind === "type") return;
				for (const specifier of statement.specifiers) {
					if (specifier.type === "ImportSpecifier" && specifier.importKind === "type") continue;
					recordBinding(specifier.local);
				}
				return;
			case "VariableDeclaration":
				if (statement.kind === "var" || statement.declare === true) return;
				for (const declarator of statement.declarations) recordBinding(declarator.id);
				return;
			case "FunctionDeclaration":
			case "ClassDeclaration":
				if (statement.declare === true) return;
				recordBinding(statement.id);
				return;
			case "ExportNamedDeclaration":
			case "ExportDefaultDeclaration":
				if (statement.declaration) recordDirectTopLevelBindings(statement.declaration);
				return;
		}
	}
	function recordModuleScopedVarBindings(node) {
		if (!node) return;
		switch (node.type) {
			case "Program":
				for (const statement of node.body) {
					recordDirectTopLevelBindings(statement);
					recordModuleScopedVarBindings(statement);
				}
				return;
			case "VariableDeclaration":
				if (node.kind !== "var" || node.declare === true) return;
				for (const declarator of node.declarations) recordBinding(declarator.id);
				return;
			case "FunctionDeclaration":
			case "FunctionExpression":
			case "ArrowFunctionExpression":
			case "ClassDeclaration":
			case "ClassExpression": return;
			default: for (const child of moduleScopeChildren(node)) recordModuleScopedVarBindings(child);
		}
	}
	function moduleScopeChildren(node) {
		switch (node.type) {
			case "BlockStatement": return node.body;
			case "IfStatement": return [node.consequent, node.alternate];
			case "SwitchStatement": return node.cases;
			case "SwitchCase": return node.consequent;
			case "TryStatement": return [
				node.block,
				node.handler,
				node.finalizer
			];
			case "CatchClause": return [node.body];
			case "LabeledStatement": return [node.body];
			case "ForStatement": return [node.init, node.body];
			case "ForInStatement":
			case "ForOfStatement": return [node.left, node.body];
			case "WhileStatement":
			case "DoWhileStatement":
			case "WithStatement": return [node.body];
			case "ExportNamedDeclaration":
			case "ExportDefaultDeclaration": return [node.declaration];
			default: return [];
		}
	}
	function recordReads(value) {
		if (!value) return;
		switch (value.type) {
			case "Identifier":
				if (isCjsGlobalName(value.name)) reads.add(value.name);
				return;
			case "MemberExpression":
				recordReads(value.object);
				if (value.computed) recordReads(value.property);
				return;
			case "Property":
				if (value.computed) recordReads(value.key);
				recordReads(value.value);
				return;
			case "MethodDefinition":
			case "PropertyDefinition":
				if (value.computed) recordReads(value.key);
				recordReads(value.value);
				return;
			case "ImportDeclaration": return;
			case "ExportAllDeclaration": return;
			case "ExportNamedDeclaration":
				if (value.declaration) recordReads(value.declaration);
				else if (!value.source) for (const specifier of value.specifiers) recordReads(specifier.local);
				return;
			default: forEachAstChild(value, recordReads);
		}
	}
	recordModuleScopedVarBindings(ast);
	recordReads(ast);
	return {
		reads,
		moduleBindings
	};
}
function isImportMetaNode(value) {
	return value.type === "MetaProperty" && isIdentifierNamed(value.meta, "import") && isIdentifierNamed(value.property, "meta");
}
function isImportMetaUrlNode(value) {
	return value.type === "MemberExpression" && isImportMetaNode(value.object) && isIdentifierNamed(value.property, "url");
}
function isImportMetaUrlOrChainedNode(value) {
	if (isImportMetaUrlNode(value)) return true;
	return value.type === "ChainExpression" && isImportMetaUrlNode(value.expression);
}
function isImportMetaUrlBaseNode(value) {
	if (isImportMetaUrlOrChainedNode(value)) return true;
	return value.type === "BinaryExpression" && value.operator === "+" && value.left.type === "Literal" && value.left.value === "" && isImportMetaUrlOrChainedNode(value.right);
}
function isChainExpressionWrappingImportMetaUrl(value) {
	return value.type === "ChainExpression" && isImportMetaUrlNode(value.expression);
}
function isNewUrlExpression(value) {
	return value.type === "NewExpression" && isIdentifierNamed(value.callee, "URL");
}
function findDirectivePrologueEnd(ast) {
	let end = ast.hashbang?.end ?? 0;
	for (const statement of ast.body) {
		if (statement.type !== "ExpressionStatement" || statement.expression.type !== "Literal" || typeof statement.expression.value !== "string") break;
		end = statement.end;
	}
	return end;
}
//#endregion
export { createImportMetaUrlPlugin, rewriteImportMetaUrl, rewriteServerCjsGlobals };
