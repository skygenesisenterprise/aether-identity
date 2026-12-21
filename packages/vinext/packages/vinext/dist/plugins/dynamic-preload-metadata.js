import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { collectBindingNames, forEachAstChild, parseProgram, stringLiteralValue, walkAst } from "./ast-utils.js";
import { hasTrailingComma } from "../utils/has-trailing-comma.js";
import { magicStringTransformResult } from "./transform-result.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { isForeignNodeModule } from "../utils/package-name.js";
import { relativeToRoot, relativeWithinRoot, tryRealpathSync } from "../build/ssr-manifest.js";
import MagicString from "magic-string";
//#region src/plugins/dynamic-preload-metadata.ts
function isNextDynamicSource(source) {
	return source === "next/dynamic" || source === "next/dynamic.js";
}
function collectDynamicImportLocals(ast) {
	const locals = /* @__PURE__ */ new Set();
	for (const node of ast.body) {
		if (node.type !== "ImportDeclaration") continue;
		if (!isNextDynamicSource(stringLiteralValue(node.source))) continue;
		for (const specifier of node.specifiers) if (specifier.type === "ImportDefaultSpecifier") locals.add(specifier.local.name);
	}
	return locals;
}
function isIdentifierNameInSet(node, names) {
	return node.type === "Identifier" && names.has(node.name);
}
function isDynamicCall(node, dynamicLocals) {
	return node.type === "CallExpression" && isIdentifierNameInSet(node.callee, dynamicLocals);
}
function addBindingName(pattern, names) {
	collectBindingNames(pattern, names);
}
function addVariableDeclarationBindingNames(node, names) {
	if (node?.type !== "VariableDeclaration") return;
	for (const declaration of node.declarations) addBindingName(declaration.id, names);
}
function collectBlockScopedBindingNames(body) {
	const names = /* @__PURE__ */ new Set();
	for (const statement of body) {
		if (statement.type === "VariableDeclaration") {
			if (statement.kind !== "var") addVariableDeclarationBindingNames(statement, names);
			continue;
		}
		if ((statement.type === "FunctionDeclaration" || statement.type === "ClassDeclaration") && statement.id) names.add(statement.id.name);
	}
	return names;
}
function collectSwitchScopedBindingNames(node) {
	const names = /* @__PURE__ */ new Set();
	for (const switchCase of node.cases) for (const statement of switchCase.consequent) for (const name of collectBlockScopedBindingNames([statement])) names.add(name);
	return names;
}
function collectVarBindingNames(value, names) {
	if (!value) return;
	const type = value.type;
	if (type === "FunctionDeclaration" || type === "FunctionExpression" || type === "ArrowFunctionExpression") return;
	if (type === "VariableDeclaration" && value.kind === "var") addVariableDeclarationBindingNames(value, names);
	forEachAstChild(value, (child) => collectVarBindingNames(child, names));
}
function collectFunctionScopeBindingNames(node) {
	const names = /* @__PURE__ */ new Set();
	if (node.type === "FunctionExpression" && node.id) names.add(node.id.name);
	for (const param of node.params) addBindingName(param, names);
	collectVarBindingNames(node.body, names);
	return names;
}
function collectForBindingNames(node) {
	const names = /* @__PURE__ */ new Set();
	addVariableDeclarationBindingNames(node.type === "ForStatement" ? node.init : node.left, names);
	return names;
}
function withoutBindings(activeNames, localNames) {
	if (activeNames.size === 0 || localNames.size === 0) return activeNames;
	let scoped = null;
	for (const name of localNames) {
		if (!activeNames.has(name)) continue;
		scoped ??= new Set(activeNames);
		scoped.delete(name);
	}
	return scoped ?? activeNames;
}
function visitChildren(node, dynamicLocals, visitor) {
	forEachAstChild(node, (child) => visitDynamicCalls(child, dynamicLocals, visitor));
}
function visitDynamicCalls(value, dynamicLocals, visitor) {
	if (dynamicLocals.size === 0) return;
	const type = value.type;
	if (type === "Program") {
		const scoped = withoutBindings(dynamicLocals, collectBlockScopedBindingNames(value.body));
		for (const statement of value.body) visitDynamicCalls(statement, scoped, visitor);
		return;
	}
	if (type === "BlockStatement") {
		const scoped = withoutBindings(dynamicLocals, collectBlockScopedBindingNames(value.body));
		for (const statement of value.body) visitDynamicCalls(statement, scoped, visitor);
		return;
	}
	if (type === "SwitchStatement") {
		visitDynamicCalls(value.discriminant, dynamicLocals, visitor);
		const scoped = withoutBindings(dynamicLocals, collectSwitchScopedBindingNames(value));
		for (const switchCase of value.cases) visitDynamicCalls(switchCase, scoped, visitor);
		return;
	}
	if (type === "FunctionDeclaration" || type === "FunctionExpression" || type === "ArrowFunctionExpression") {
		visitChildren(value, withoutBindings(dynamicLocals, collectFunctionScopeBindingNames(value)), visitor);
		return;
	}
	if (type === "ClassDeclaration" || type === "ClassExpression") {
		const names = /* @__PURE__ */ new Set();
		if (value.id) names.add(value.id.name);
		visitChildren(value, withoutBindings(dynamicLocals, names), visitor);
		return;
	}
	if (type === "ForStatement" || type === "ForInStatement" || type === "ForOfStatement") {
		visitChildren(value, withoutBindings(dynamicLocals, collectForBindingNames(value)), visitor);
		return;
	}
	if (type === "CatchClause") {
		const names = /* @__PURE__ */ new Set();
		addBindingName(value.param, names);
		visitChildren(value, withoutBindings(dynamicLocals, names), visitor);
		return;
	}
	if (isDynamicCall(value, dynamicLocals)) visitor(value);
	visitChildren(value, dynamicLocals, visitor);
}
function collectImportSpecifiers(node) {
	const specifiers = [];
	const seen = /* @__PURE__ */ new Set();
	if (!node) return specifiers;
	walkAst(node, (item) => {
		if (item.type === "ImportExpression") {
			const specifier = stringLiteralValue(item.source);
			if (specifier && !seen.has(specifier)) {
				seen.add(specifier);
				specifiers.push(specifier);
			}
			return;
		}
	});
	return specifiers;
}
function propertyKeyName(property) {
	if (property.computed) return null;
	const key = property.key;
	if (key.type === "Identifier") return key.name;
	return stringLiteralValue(key);
}
function objectProperties(node) {
	if (node?.type !== "ObjectExpression") return [];
	return node.properties.filter((property) => property.type === "Property");
}
function hasObjectProperty(node, name) {
	return objectProperties(node).some((property) => propertyKeyName(property) === name);
}
function findObjectProperty(node, name) {
	return objectProperties(node).find((property) => propertyKeyName(property) === name) ?? null;
}
function dynamicLoaderNode(firstArg) {
	if (firstArg?.type !== "ObjectExpression") return firstArg;
	return (findObjectProperty(firstArg, "loader") ?? findObjectProperty(firstArg, "modules"))?.value;
}
function findLastObjectMember(node) {
	return node.properties.at(-1) ?? null;
}
function appendObjectProperty(output, objectNode, property) {
	const lastMember = findLastObjectMember(objectNode);
	if (!lastMember) {
		output.appendLeft(objectNode.start + 1, property);
		return true;
	}
	output.appendLeft(lastMember.end, `, ${property}`);
	return true;
}
function insertSecondOptionsArgument(output, code, callNode, firstArg, optionsLiteral) {
	const closeParen = callNode.end - 1;
	const separator = hasTrailingComma(code.slice(firstArg.end, closeParen)) ? " " : ", ";
	output.appendLeft(closeParen, `${separator}${optionsLiteral}`);
	return true;
}
function cleanResolvedId(id) {
	let start = 0;
	while (start < id.length && id.charCodeAt(start) === 0) start += 1;
	return toSlash(stripViteModuleQuery(id.slice(start).replace(/^\/@fs\//, "/")));
}
const rootRealpathCache = /* @__PURE__ */ new Map();
function cachedRootRealpath(root) {
	if (!rootRealpathCache.has(root)) rootRealpathCache.set(root, tryRealpathSync(root));
	return rootRealpathCache.get(root) ?? null;
}
/** `code` offset -> human `:line:column` (1-based), for build error messages. */
function formatNodeLocation(code, node) {
	const before = code.slice(0, node.start);
	return `:${before.split("\n").length}:${node.start - before.lastIndexOf("\n")}`;
}
function toManifestModuleId(root, resolvedId) {
	const cleaned = cleanResolvedId(resolvedId);
	if (!path.isAbsolute(cleaned)) return cleaned.replace(/^\/+/, "");
	const rootCandidates = /* @__PURE__ */ new Set([root]);
	const realRoot = cachedRootRealpath(root);
	if (realRoot) rootCandidates.add(toSlash(realRoot));
	const moduleCandidates = /* @__PURE__ */ new Set([cleaned]);
	const realCleaned = tryRealpathSync(cleaned);
	if (realCleaned) moduleCandidates.add(toSlash(realCleaned));
	for (const rootCandidate of rootCandidates) for (const moduleCandidate of moduleCandidates) {
		const relative = relativeWithinRoot(rootCandidate, moduleCandidate);
		if (relative) return relative;
	}
	return relativeToRoot(root, cleaned) || null;
}
async function resolveManifestModuleIds(specifiers, importer, root, resolveDynamicImport) {
	const resolvedIds = [];
	const seen = /* @__PURE__ */ new Set();
	for (const specifier of specifiers) {
		const resolved = await resolveDynamicImport(specifier, importer);
		const moduleId = resolved ? toManifestModuleId(root, resolved) : null;
		if (!moduleId || seen.has(moduleId)) continue;
		seen.add(moduleId);
		resolvedIds.push(moduleId);
	}
	return resolvedIds;
}
function shouldSkipCall(firstArg, secondArg) {
	if (hasObjectProperty(firstArg, "loadableGenerated")) return true;
	return hasObjectProperty(secondArg, "loadableGenerated");
}
function applyLoadableGenerated(output, code, callNode, moduleIds) {
	const args = callNode.arguments;
	const firstArg = args[0];
	const secondArg = args[1];
	if (!firstArg) return false;
	if (shouldSkipCall(firstArg, secondArg)) return false;
	const property = `loadableGenerated: { modules: ${JSON.stringify(moduleIds)} }`;
	if (firstArg.type === "ObjectExpression") return appendObjectProperty(output, firstArg, property);
	if (secondArg === void 0) return insertSecondOptionsArgument(output, code, callNode, firstArg, `{ ${property} }`);
	if (secondArg?.type === "ObjectExpression") return appendObjectProperty(output, secondArg, property);
	return false;
}
async function transformNextDynamicPreloadMetadata(code, id, root, resolveDynamicImport) {
	if (!code.includes("next/dynamic")) return null;
	let ast;
	try {
		ast = parseProgram(code);
	} catch (error) {
		if (typeof process !== "undefined" && process.env?.DEBUG?.includes("vinext")) console.debug(`[vinext] dynamic-preload-metadata: failed to parse ${id}:`, error);
		return null;
	}
	const dynamicLocals = collectDynamicImportLocals(ast);
	if (dynamicLocals.size === 0) return null;
	const output = new MagicString(code);
	let changed = false;
	const pending = [];
	visitDynamicCalls(ast, dynamicLocals, (node) => {
		const args = node.arguments;
		if (args.length > 2) throw new Error(`next/dynamic only accepts 2 arguments (${id}${formatNodeLocation(code, node)})`);
		const specifiers = collectImportSpecifiers(dynamicLoaderNode(args[0]));
		if (specifiers.length === 0) return;
		pending.push(resolveManifestModuleIds(specifiers, id, root, resolveDynamicImport).then((moduleIds) => {
			if (moduleIds.length === 0) return;
			if (applyLoadableGenerated(output, code, node, moduleIds)) changed = true;
		}));
	});
	await Promise.all(pending);
	if (!changed) return null;
	return magicStringTransformResult(output);
}
function createDynamicPreloadMetadataPlugin(getTranspiledPackages) {
	let root = toSlash(process.cwd());
	let isBuild = false;
	return {
		name: "vinext:dynamic-preload-metadata",
		configResolved(config) {
			root = config.root;
			isBuild = config.command === "build";
		},
		transform: {
			filter: {
				id: /\.(tsx?|jsx?|mjs)$/,
				code: "next/dynamic"
			},
			async handler(code, id) {
				if (id.startsWith("\0")) return null;
				if (!/\.(tsx?|jsx?|mjs)$/.test(id)) return null;
				if (id.includes("node_modules") && (!isBuild || isForeignNodeModule(id, getTranspiledPackages()))) return null;
				const result = await transformNextDynamicPreloadMetadata(code, id, root, async (specifier, importer) => {
					return (await this.resolve(specifier, importer, { skipSelf: true }))?.id ?? null;
				});
				if (!result) return null;
				return result;
			}
		}
	};
}
//#endregion
export { createDynamicPreloadMetadataPlugin, toManifestModuleId, transformNextDynamicPreloadMetadata };
