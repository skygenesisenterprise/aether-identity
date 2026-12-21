import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { parseProgramAsync } from "./ast-utils.js";
import { magicStringTransformResult, serverReferenceProxyResult } from "./transform-result.js";
import { NODE_MODULES_PATH_RE } from "../utils/path.js";
import { getServerActionsKeyCacheFsDeny, loadOrGenerateServerActionsEncryptionKey } from "../build/server-actions-encryption-key.js";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createHmac } from "node:crypto";
//#region src/plugins/use-cache-callable.ts
const PLUGIN_NAME = "vinext:server-function-directives";
const SOURCE_MODULE_ID_RE = /\.(?:m?[jt]s|[jt]sx)(?:\?.*)?$/;
const NODE_MODULES_SOURCE_MODULE_ID_RE = /[\\/]node_modules[\\/].*\.(?:m?[jt]s|[jt]sx)(?:\?.*)?$/;
const RESOLVED_VIRTUAL_MODULE_ID_RE = new RegExp(`^${String.fromCharCode(0)}`);
const USE_CACHE_DIRECTIVE = /^use cache(?:: ([^\s].*))?$/;
const USE_CACHE_DIRECTIVE_CANDIDATE = /^use cache.*$/;
function resolvePluginRscModule(projectRoot, specifier) {
	try {
		return createRequire(path.join(projectRoot, "package.json")).resolve(specifier);
	} catch {}
	try {
		return createRequire(import.meta.url).resolve(specifier);
	} catch {
		throw new Error(`vinext: Installed @vitejs/plugin-rsc does not expose ${specifier}.`);
	}
}
function matchUseCacheDirective(directive) {
	const match = directive.match(USE_CACHE_DIRECTIVE);
	if (match) return match;
	const cacheKind = directive.includes(":") ? directive.slice(directive.indexOf(":") + 1).trim() : directive.slice(9).trim();
	const expected = cacheKind ? `use cache: ${cacheKind}` : "use cache";
	throw new Error(`Invalid cache directive ${JSON.stringify(directive)}. Did you mean ${JSON.stringify(expected)}?`);
}
function findModuleUseCacheDirective(ast) {
	for (const statement of ast.body) {
		if (statement.type !== "ExpressionStatement" || !("directive" in statement) || typeof statement.directive !== "string") break;
		if (statement.directive.startsWith("use cache")) return matchUseCacheDirective(statement.directive)[0];
	}
}
function getArgumentCount(meta) {
	const node = meta.valueNode;
	if (node?.type !== "FunctionDeclaration" && node?.type !== "FunctionExpression" && node?.type !== "ArrowFunctionExpression") return;
	return node.params.at(-1)?.type === "RestElement" ? void 0 : node.params.length;
}
/**
* `export { fn }` carries no value node, so find the exported binding's
* `const` initializer, which records the function's parameters. Other
* bindings, function declarations included, can be reassigned before the
* module finishes evaluating, so their arity stays unknown.
*/
function getSpecifierExportValueNodes(ast) {
	const locals = /* @__PURE__ */ new Map();
	for (const statement of ast.body) {
		const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
		if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
		for (const declarator of declaration.declarations) if (declarator.id.type === "Identifier" && declarator.init) locals.set(declarator.id.name, declarator.init);
	}
	const values = /* @__PURE__ */ new Map();
	for (const statement of ast.body) {
		if (statement.type !== "ExportNamedDeclaration" || statement.declaration || statement.source) continue;
		for (const specifier of statement.specifiers) {
			if (specifier.local.type !== "Identifier" || specifier.exported.type !== "Identifier") continue;
			const value = locals.get(specifier.local.name);
			if (value) values.set(specifier.exported.name, value);
		}
	}
	return values;
}
function acceptsSecondArgument(meta) {
	const node = meta.valueNode;
	if (node?.type !== "FunctionDeclaration" && node?.type !== "FunctionExpression" && node?.type !== "ArrowFunctionExpression") return true;
	return node.params.length >= 2 || node.params.some((parameter) => parameter.type === "RestElement");
}
function shouldTransformModuleExport(name, id, meta) {
	if (meta.isFunction === false && (name !== "default" && meta.valueNode?.type === "Literal" || meta.valueNode?.type === "ObjectExpression" || meta.valueNode?.type === "ArrayExpression")) return false;
	if (/\/(layout|template)\.(?:m?[jt]s|[jt]sx)$/.test(id) && name === "default") return false;
	return true;
}
function validateModuleExport(transforms, meta) {
	if (!meta.valueNode) return;
	if (meta.isFunction !== false && (meta.valueNode.type === "ObjectExpression" || meta.valueNode.type === "ArrayExpression")) return;
	transforms.validateNonAsyncFunction({ rejectNonAsyncFunction: true }, meta.valueNode);
}
function hasFunctionDirective(meta, directive) {
	const node = meta.valueNode;
	if (node?.type !== "FunctionDeclaration" && node?.type !== "FunctionExpression" && node?.type !== "ArrowFunctionExpression" || node.body.type !== "BlockStatement") return false;
	return node.body.body.some((statement) => statement.type === "ExpressionStatement" && "directive" in statement && statement.directive === directive);
}
function getFunctionDirectiveExportNames(transforms, ast, directive) {
	const names = /* @__PURE__ */ new Set();
	for (const group of transforms.scanModuleExports(ast)) {
		const entries = group.type === "declaration" ? [group.export] : group.type === "variable-declaration" ? group.declarators.flatMap((declarator) => declarator.exports) : group.type === "specifiers" ? group.exports : group.type === "default" ? [{
			exportName: "default",
			meta: group.meta
		}] : [];
		for (const entry of entries) if (hasFunctionDirective(entry.meta, directive)) names.add(entry.exportName);
	}
	return names;
}
function getCacheWrapperOptions(meta) {
	const argumentCount = getArgumentCount(meta);
	const captureCount = "bindVars" in meta ? meta.bindVars.length : 0;
	return {
		acceptsSecondArgument: acceptsSecondArgument(meta),
		...argumentCount === void 0 ? {} : { argumentCount },
		...captureCount === 0 ? {} : { captureCount }
	};
}
/**
* Compile a module for a browser graph: module-level cache functions become
* server references, and inline ones are rejected as in Next.js Client
* Components. Returns undefined when the module is unchanged.
*/
function transformBrowserModule(transforms, code, ast, id, moduleDirective, options) {
	if (!moduleDirective) {
		transforms.transformHoistInlineDirective(code, ast, {
			directive: USE_CACHE_DIRECTIVE_CANDIDATE,
			rejectNonAsyncFunction: true,
			runtime: (_value, _name, meta) => {
				matchUseCacheDirective(meta.directiveMatch[0]);
				throw new Error(`It is not allowed to define inline "use cache" annotated functions in Client Components. Export them from a separate file with a module-level "use cache" or "use server" directive, or pass them down through props from a Server Component. (${options.environmentName}: ${id})`);
			}
		});
		return;
	}
	const useServerExportNames = getFunctionDirectiveExportNames(transforms, ast, "use server");
	const referenceName = (name) => useServerExportNames.has(name) ? name : options.secureExportName(name);
	const result = transforms.transformDirectiveProxyExport(ast, {
		code,
		directive: moduleDirective,
		filter: (name, meta) => {
			if (!shouldTransformModuleExport(name, id, meta)) return false;
			validateModuleExport(transforms, meta);
			return true;
		},
		runtime: (name) => options.createReference(`${options.reference.referenceKey}#${referenceName(name)}`, name)
	});
	if (!result?.output.hasChanged()) return;
	return {
		output: result.output,
		referenceNames: result.exportNames.map(referenceName)
	};
}
/**
* Ported from Next.js: crates/next-custom-transforms/src/transforms/server_actions.rs
* salts server-reference IDs with the encryption key (`serverReferenceHashSalt`
* in packages/next/src/build/webpack-config.ts), so rebuilds of identical
* source emit identical client chunks. See
* loadOrGenerateServerActionsEncryptionKey for where the key comes from. The
* secret is derived under a label rather than used directly so the reference
* names reveal nothing about the key.
*/
function createReferenceSecret(encryptionKey) {
	return createHmac("sha256", encryptionKey).update("vinext use cache reference").digest();
}
async function createUseCacheCallablePlugin(options) {
	const rscModulePath = resolvePluginRscModule(options.projectRoot, "@vitejs/plugin-rsc");
	const transformsPath = resolvePluginRscModule(options.projectRoot, "@vitejs/plugin-rsc/transforms");
	const rscModule = await import(pathToFileURL(rscModulePath).href);
	const transforms = await import(pathToFileURL(transformsPath).href);
	let referenceSecret;
	let manager;
	async function analyzeModule(manager, secret, code, id) {
		const ast = await parseProgramAsync(code);
		const moduleDirective = findModuleUseCacheDirective(ast);
		const useServerBoundary = transforms.hasDirective(ast.body, "use server");
		if (moduleDirective && useServerBoundary) throw new Error(`A module cannot contain both ${JSON.stringify(moduleDirective)} and "use server" directives.`);
		const reference = manager.serverReferences.resolve(id, "rsc");
		const relativeImportId = manager.toRelativeId(reference.importId);
		const secureExportName = (name) => `$$vinext_cache_${createHmac("sha256", secret).update(relativeImportId).update("\0").update(name).digest("hex")}`;
		return {
			ast,
			moduleDirective,
			useServerBoundary,
			reference,
			secureExportName
		};
	}
	async function transformDirectives(code, id) {
		const secret = referenceSecret;
		if (!manager || !secret) return;
		if (!code.includes("use cache")) {
			manager.serverReferences.deleteClaim(PLUGIN_NAME, id);
			return;
		}
		const { ast, moduleDirective, useServerBoundary, reference, secureExportName } = await analyzeModule(manager, secret, code, id);
		if (!(this.environment.name === "rsc")) {
			if (useServerBoundary) {
				manager.serverReferences.deleteClaim(PLUGIN_NAME, id);
				return;
			}
			const result = transformBrowserModule(transforms, code, ast, id, moduleDirective, {
				environmentName: this.environment.name,
				reference,
				secureExportName,
				createReference: (referenceId, name) => `$$ReactClient.createServerReference(${JSON.stringify(referenceId)},$$ReactClient.callServer,undefined,${this.environment.mode === "dev" ? "$$ReactClient.findSourceMapURL" : "undefined"},${JSON.stringify(name)})`
			});
			if (!result) {
				manager.serverReferences.deleteClaim(PLUGIN_NAME, id);
				return;
			}
			manager.serverReferences.replaceClaim(PLUGIN_NAME, id, {
				...reference,
				exportNames: result.referenceNames
			});
			const runtimeEnvironment = this.environment.name === "client" ? "browser" : "ssr";
			result.output.prepend(`import * as $$ReactClient from "@vitejs/plugin-rsc/react/${runtimeEnvironment}";\n`);
			return serverReferenceProxyResult(this.environment, result.output, {
				hires: "boundary",
				source: id
			});
		}
		const secureExports = /* @__PURE__ */ new Set();
		const wrap = (value, name, directiveMatch, meta) => {
			const variant = directiveMatch[1] ?? "";
			const secureName = secureExportName(name);
			secureExports.add(secureName);
			const wrapperOptions = {
				...getCacheWrapperOptions(meta),
				serverReferenceId: `${reference.referenceKey}#${secureName}`
			};
			return `$$cacheRuntime.registerCachedFunction(${value}, ${JSON.stringify(`${id}:${name}`)}, ${JSON.stringify(variant)}, ${JSON.stringify(wrapperOptions)})`;
		};
		let needsReactServer = false;
		const runtime = (value, name, directiveMatch, meta) => {
			const cached = wrap(value, name, directiveMatch, meta);
			const secureName = secureExportName(name);
			needsReactServer = true;
			return `(${secureName} = $$VinextReactServer.registerServerReference(${cached}, ${JSON.stringify(reference.referenceKey)}, ${JSON.stringify(secureName)}))`;
		};
		const specifierValueNodes = moduleDirective ? getSpecifierExportValueNodes(ast) : void 0;
		const result = moduleDirective ? transforms.transformWrapExport(code, ast, {
			filter: (name, meta) => {
				if (hasFunctionDirective(meta, "use server") || !shouldTransformModuleExport(name, id, meta)) return false;
				validateModuleExport(transforms, meta);
				return true;
			},
			runtime: (value, name, meta) => runtime(value, name, matchUseCacheDirective(moduleDirective), {
				...meta,
				valueNode: meta.valueNode ?? specifierValueNodes?.get(name)
			})
		}) : transforms.transformHoistInlineDirective(code, ast, {
			directive: USE_CACHE_DIRECTIVE_CANDIDATE,
			rejectNonAsyncFunction: true,
			hoistRuntime: true,
			noExport: true,
			runtime: (value, name, meta) => runtime(value, name, matchUseCacheDirective(meta.directiveMatch[0]), meta),
			encode: (value, name) => {
				if (name === void 0) throw new Error("vinext: inline \"use cache\" functions require @vitejs/plugin-rsc 0.5.37 or newer.");
				const referenceId = `${reference.referenceKey}#${secureExportName(name)}`;
				return `$$cacheRuntime.encryptCacheCaptures(${JSON.stringify(referenceId)}, ${value})`;
			},
			decode: (value) => value
		});
		if (!result.output.hasChanged()) {
			manager.serverReferences.deleteClaim(PLUGIN_NAME, id);
			return;
		}
		manager.serverReferences.replaceClaim(PLUGIN_NAME, id, {
			...reference,
			exportNames: [...secureExports]
		});
		const importPosition = ast.body.find((node) => !("directive" in node))?.start ?? code.length;
		result.output.prependLeft(importPosition, [
			`import * as $$cacheRuntime from ${JSON.stringify(options.cacheRuntime)};`,
			needsReactServer && `import * as $$VinextReactServer from "@vitejs/plugin-rsc/react/rsc/server";`,
			secureExports.size > 0 && `let ${[...secureExports].join(",")};`
		].filter(Boolean).join("\n") + "\n");
		if (secureExports.size > 0) result.output.append(`\nexport { ${[...secureExports].join(",")} };\n`);
		return magicStringTransformResult(result.output, {
			hires: "boundary",
			source: id
		});
	}
	return [{
		name: PLUGIN_NAME,
		api: { async transformWorkerModule(code, id, createReference) {
			if (!code.includes("use cache")) return;
			const secret = referenceSecret;
			if (!manager || !secret) {
				if (findModuleUseCacheDirective(await parseProgramAsync(code))) throw new Error("vinext: cannot compile a \"use cache\" module in a Web Worker without @vitejs/plugin-rsc.");
				return;
			}
			const { ast, moduleDirective, useServerBoundary, reference, secureExportName } = await analyzeModule(manager, secret, code, id);
			if (useServerBoundary) return;
			return transformBrowserModule(transforms, code, ast, id, moduleDirective, {
				environmentName: "worker",
				reference,
				secureExportName,
				createReference
			})?.output;
		} },
		config(config) {
			return { server: { fs: { deny: getServerActionsKeyCacheFsDeny(config.server?.fs?.deny) } } };
		},
		configResolved(config) {
			const pluginApi = rscModule.getPluginApi(config);
			const hasRscPlugin = config.plugins.some((plugin) => plugin.name === "rsc");
			if (!pluginApi && options.allowMissingRsc && !hasRscPlugin) return;
			referenceSecret ??= createReferenceSecret(options.getEncryptionKey?.() ?? loadOrGenerateServerActionsEncryptionKey({
				root: config.root,
				isBuild: config.command === "build"
			}));
			if (!pluginApi?.manager.serverReferences) throw new Error("vinext: callable use cache requires @vitejs/plugin-rsc 0.5.34 or newer.");
			if (options.allowMissingRsc) {
				const useCacheIndex = config.plugins.findIndex((plugin) => plugin.name === PLUGIN_NAME);
				const useServerIndex = config.plugins.findIndex((plugin) => plugin.name === "rsc:use-server");
				if (useServerIndex !== -1 && useCacheIndex > useServerIndex) throw new Error("vinext: when configuring @vitejs/plugin-rsc manually, vinext({ rsc: false }) must appear before rsc() in the Vite plugins array.");
			}
			manager = pluginApi.manager;
		},
		transform: {
			filter: { id: {
				include: SOURCE_MODULE_ID_RE,
				exclude: [NODE_MODULES_PATH_RE, RESOLVED_VIRTUAL_MODULE_ID_RE]
			} },
			handler: transformDirectives
		}
	}, {
		name: `${PLUGIN_NAME}:node-modules`,
		transform: {
			filter: {
				id: {
					include: NODE_MODULES_SOURCE_MODULE_ID_RE,
					exclude: RESOLVED_VIRTUAL_MODULE_ID_RE
				},
				code: "use cache"
			},
			handler: transformDirectives
		}
	}];
}
//#endregion
export { PLUGIN_NAME as USE_CACHE_PLUGIN_NAME, createUseCacheCallablePlugin };
