import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { DYNAMIC_IMPORT_PRESCAN, SCRIPT_MODULE_ID_RE, collectBindingNames, forEachAstChild, isIdentifierNamed, mayContainDynamicImport, parseProgram, scriptParserLanguage, stringLiteralValue, unwrapExpression } from "./ast-utils.js";
import { magicStringTransformResult, omitUnusedBuildSourcemap } from "./transform-result.js";
import { stripViteModuleQuery } from "../utils/path.js";
import { isForeignNodeModule } from "../utils/package-name.js";
import { collectDirectScopeBindings, collectLoopScopeBindings, collectSwitchScopeBindings, collectVarScopeBindings, hasAstBinding, isFunctionNode } from "./ast-scope.js";
import { createTransformCache } from "./transform-cache.js";
import { fileURLToPath } from "node:url";
import MagicString from "magic-string";
//#region src/plugins/ignore-dynamic-requests.ts
const DYNAMIC_REQUEST_ERROR = "Cannot find module as expression is too dynamic";
const REQUIRE_PRESCAN = /(?:\brequire\b|(?:r|\\u(?:0072|\{0*72\}))(?:e|\\u(?:0065|\{0*65\}))(?:q|\\u(?:0071|\{0*71\}))(?:u|\\u(?:0075|\{0*75\}))(?:i|\\u(?:0069|\{0*69\}))(?:r|\\u(?:0072|\{0*72\}))(?:e|\\u(?:0065|\{0*65\})))/i;
const DYNAMIC_REQUEST_PRESCAN = new RegExp(String.raw`(?:${REQUIRE_PRESCAN.source}|${DYNAMIC_IMPORT_PRESCAN.source})`, "i");
const MAX_CONSTANT_BINDING_DEPTH = 1500;
const REQUIRE_OR_IMPORT_OCCURRENCE = new RegExp(String.raw`${REQUIRE_PRESCAN.source}|\bimport\b`, "gi");
const IDENTIFIER_CHAR = /[\w$]/;
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;
const WHITESPACE_CHAR = /\s/;
const UNCHANGED_STRING_ARGUMENT = String.raw`\s*\(\s*(?:"(?!\/")[^"\\\r\n]*"|'(?!\/')[^'\\\r\n]*')\s*`;
const UNCHANGED_REQUIRE_CALL = new RegExp(String.raw`${UNCHANGED_STRING_ARGUMENT}\)`, "y");
const UNCHANGED_IMPORT_CALL = new RegExp(String.raw`${UNCHANGED_STRING_ARGUMENT}[,)]`, "y");
const POSSIBLE_REQUIRE_CALLEE_FOLLOWER = /\s*(?:[(/<]|--!?>|\?\.|!(?!=)|as\b|satisfies\b)/y;
const CLOSING_PAREN_FOLLOWER = /\s*\)/y;
const POSSIBLE_IMPORT_EXPRESSION_FOLLOWER = /\s*(?:[(/<]|--!?>|\.(?!\s*meta\b))/y;
const VINEXT_SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_RSC_PATH = /[\\/]node_modules[\\/](?:\.pnpm[\\/][^/\\]+[\\/]node_modules[\\/])?@vitejs[\\/]plugin-rsc[\\/]/;
function stringFromCharCodeValue(value, scope) {
	const node = unwrapExpression(value);
	if (node?.type !== "CallExpression") return null;
	const callee = unwrapExpression(node.callee);
	const object = callee?.type === "MemberExpression" ? unwrapExpression(callee.object) : null;
	const property = callee?.type === "MemberExpression" ? unwrapExpression(callee.property) : null;
	if (callee?.type !== "MemberExpression" || callee.computed === true || !isIdentifierNamed(object, "String") || hasAstBinding(scope, "String") || !isIdentifierNamed(property, "fromCharCode")) return null;
	let resolved = "";
	for (const argument of node.arguments) {
		const argumentNode = unwrapExpression(argument);
		if (argumentNode?.type !== "Literal" || typeof argumentNode.value !== "number" || !Number.isInteger(argumentNode.value) || argumentNode.value < 0 || argumentNode.value > 65535) return null;
		resolved += String.fromCharCode(argumentNode.value);
	}
	return resolved;
}
function isUnboundNumericGlobal(node, scope) {
	return node.type === "Identifier" && !hasAstBinding(scope, node.name) && (isIdentifierNamed(node, "NaN") || isIdentifierNamed(node, "Infinity"));
}
function evaluateStaticString(value, scope, resolution) {
	const node = unwrapExpression(value);
	if (!node) return null;
	const valueString = stringLiteralValue(node);
	if (valueString !== null) return valueString;
	if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
		const { cooked, raw } = node.quasis[0]?.value ?? {};
		return typeof cooked === "string" ? cooked : typeof raw === "string" ? raw : null;
	}
	if (node.type === "BinaryExpression" && node.operator === "+") {
		const left = evaluateStaticString(node.left, scope, resolution);
		const right = evaluateStaticString(node.right, scope, resolution);
		return left === null || right === null ? null : left + right;
	}
	if (node.type === "ConditionalExpression") {
		const truthiness = staticTruthiness(node.test, scope, resolution);
		if (truthiness !== null) return evaluateStaticString(truthiness ? node.consequent : node.alternate, scope, resolution);
		const consequent = evaluateStaticString(node.consequent, scope, resolution);
		const alternate = evaluateStaticString(node.alternate, scope, resolution);
		return consequent !== null && consequent === alternate ? consequent : null;
	}
	if (node.type === "SequenceExpression") return evaluateStaticString(node.expressions.at(-1), scope, resolution);
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, null, evaluateStaticString);
	return null;
}
function hasSignificantPathPart(value) {
	const normalized = value.replaceAll("\\", "/");
	return normalized !== "" && normalized !== "/";
}
function templateElementValue(quasi, raw) {
	const value = quasi?.value;
	if (typeof value !== "object" || value === null) return "";
	const elementValue = Reflect.get(value, raw ? "raw" : "cooked");
	return typeof elementValue === "string" ? elementValue : "";
}
function isUnboundStringRawTag(value, scope) {
	const tag = unwrapExpression(value);
	const object = tag?.type === "MemberExpression" ? unwrapExpression(tag.object) : null;
	const property = tag?.type === "MemberExpression" ? unwrapExpression(tag.property) : null;
	return tag?.type === "MemberExpression" && tag.computed !== true && isIdentifierNamed(object, "String") && !hasAstBinding(scope, "String") && isIdentifierNamed(property, "raw");
}
function hasDynamicRequestIgnoreDirective(code, requestNode, argumentNode) {
	const comments = [];
	const callee = requestNode.type === "CallExpression" ? requestNode.callee : null;
	let index = callee ? callee.end : requestNode.type === "ImportExpression" ? requestNode.start + 6 : requestNode.start;
	while (index < argumentNode.start) {
		if (/\s/.test(code[index])) {
			index++;
			continue;
		}
		if (code.startsWith("/*", index)) {
			const end = code.indexOf("*/", index + 2);
			if (end === -1 || end + 2 > argumentNode.start) return false;
			index = end + 2;
			continue;
		}
		if (code.startsWith("//", index)) {
			while (index < argumentNode.start && code[index] !== "\n" && code[index] !== "\r") index++;
			continue;
		}
		break;
	}
	if (code[index] !== "(") return false;
	index++;
	while (index < argumentNode.start) {
		if (/\s/.test(code[index])) {
			index++;
			continue;
		}
		if (code.startsWith("/*", index)) {
			const end = code.indexOf("*/", index + 2);
			if (end === -1 || end + 2 > argumentNode.start) return false;
			comments.push(code.slice(index + 2, end));
			index = end + 2;
			continue;
		}
		if (code.startsWith("//", index)) {
			let end = index + 2;
			while (end < argumentNode.start && code[end] !== "\n" && code[end] !== "\r") end++;
			comments.push(code.slice(index + 2, end));
			index = end;
			continue;
		}
		return false;
	}
	let ignore;
	for (const comment of comments) {
		const text = comment.trim();
		if (text === "@vite-ignore" && requestNode.type === "ImportExpression") {
			ignore = true;
			continue;
		}
		const separator = text.indexOf(":");
		if (separator === -1) continue;
		const directive = text.slice(0, separator).trim();
		if (directive !== "webpackIgnore" && directive !== "turbopackIgnore") continue;
		const value = text.slice(separator + 1).trim();
		if (value === "true") ignore = true;
		else if (value === "false") ignore = false;
	}
	return ignore === true;
}
function templateHasStaticPart(node, scope, resolution, useRaw = false) {
	const quasis = node.quasis;
	if (node.expressions.length === 0) return templateElementValue(quasis[0], useRaw).replaceAll("\\", "/") !== "/";
	if (quasis.some((quasi) => hasSignificantPathPart(templateElementValue(quasi, useRaw)))) return true;
	return node.expressions.some((expression) => {
		const expressionNode = unwrapExpression(expression);
		if (!expressionNode) return false;
		return requestHasStaticPart(expressionNode, scope, resolution);
	});
}
function stringRawTemplateHasStaticPart(node, scope, resolution) {
	if (node.type !== "TaggedTemplateExpression") return null;
	if (!isUnboundStringRawTag(node.tag, scope)) return null;
	return templateHasStaticPart(node.quasi, scope, resolution, true);
}
function isLiteralExpression(value) {
	return unwrapExpression(value)?.type === "Literal";
}
function isNegativeNumericLiteral(value) {
	const node = unwrapExpression(value);
	if (node?.type !== "UnaryExpression" || node.operator !== "-") return false;
	const argument = unwrapExpression(node.argument);
	return argument?.type === "Literal" && typeof argument.value === "number";
}
function templateTruthiness(node, scope, resolution, useRaw = false) {
	if (node.quasis.some((quasi) => templateElementValue(quasi, useRaw) !== "")) return true;
	let hasUnknownExpression = false;
	for (const expression of node.expressions) {
		const string = evaluateStaticString(expression, scope, resolution);
		if (string !== null) {
			if (string !== "") return true;
			continue;
		}
		const expressionNode = unwrapExpression(expression);
		if (isNegativeNumericLiteral(expressionNode) || staticTruthiness(expressionNode, scope, resolution) !== null) return true;
		hasUnknownExpression = true;
	}
	return hasUnknownExpression ? null : false;
}
function staticTruthiness(value, scope, resolution = createConstantResolution()) {
	const node = unwrapExpression(value);
	if (!node) return null;
	if (node.type === "Literal") return Boolean(node.value);
	if (isUnboundNumericGlobal(node, scope)) return true;
	if (node.type === "TemplateLiteral") return templateTruthiness(node, scope, resolution);
	if (node.type === "TaggedTemplateExpression" && isUnboundStringRawTag(node.tag, scope)) return templateTruthiness(node.quasi, scope, resolution, true);
	if (node.type === "BinaryExpression" && node.operator === "+") {
		const string = evaluateStaticString(node, scope, resolution);
		return string === null ? null : Boolean(string);
	}
	if (isIdentifierNamed(node, "undefined") && !hasAstBinding(scope, "undefined")) return false;
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, null, staticTruthiness);
	if (node.type === "UnaryExpression") {
		if (node.operator === "void") return isLiteralExpression(node.argument) ? false : null;
		if (node.operator === "!") {
			const argumentTruthiness = staticTruthiness(node.argument, scope, resolution);
			return argumentTruthiness === null ? null : !argumentTruthiness;
		}
	}
	if (node.type === "ArrayExpression" || node.type === "ObjectExpression" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression" || node.type === "ClassExpression") return true;
	return null;
}
function staticNullishness(value, scope, resolution = createConstantResolution()) {
	const node = unwrapExpression(value);
	if (!node) return null;
	if (node.type === "Literal") return node.value === null;
	if (isUnboundNumericGlobal(node, scope)) return false;
	if (isIdentifierNamed(node, "undefined") && !hasAstBinding(scope, "undefined")) return true;
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, null, staticNullishness);
	if (node.type === "UnaryExpression") return node.operator === "void" && isLiteralExpression(node.argument) ? true : null;
	if (node.type === "ArrayExpression" || node.type === "ObjectExpression" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression" || node.type === "ClassExpression" || node.type === "TemplateLiteral") return false;
	return null;
}
function findConstantBinding(scope, name) {
	for (let current = scope; current; current = current.parent) {
		if (!current.bindings.has(name)) continue;
		return current.constants.get(name) ?? null;
	}
	return null;
}
function createConstantResolution() {
	return {
		active: /* @__PURE__ */ new Set(),
		steps: 0
	};
}
function resolveConstantBinding(scope, name, resolution, fallback, evaluate) {
	const binding = findConstantBinding(scope, name);
	if (!binding || resolution.steps >= MAX_CONSTANT_BINDING_DEPTH || resolution.active.has(binding)) return fallback;
	resolution.steps++;
	resolution.active.add(binding);
	try {
		return evaluate(binding.initializer, binding.scope, resolution);
	} finally {
		resolution.active.delete(binding);
	}
}
function stringConcatHasStaticPart(node, scope, resolution) {
	if (node.type !== "CallExpression") return null;
	const callee = unwrapExpression(node.callee);
	const property = callee?.type === "MemberExpression" ? unwrapExpression(callee.property) : null;
	if (callee?.type !== "MemberExpression" || (callee.computed === true ? property === null || evaluateStaticString(property, scope, resolution) !== "concat" : !isIdentifierNamed(property, "concat"))) return null;
	const receiver = unwrapExpression(callee.object);
	if (!receiver || !isStaticStringExpression(receiver, scope, resolution)) return null;
	if (requestHasStaticPart(receiver, scope, resolution)) return true;
	return node.arguments.some((argument) => {
		const argumentNode = unwrapExpression(argument);
		return argumentNode ? requestHasStaticPart(argumentNode, scope, resolution) : false;
	});
}
function isStaticStringExpression(value, scope, resolution) {
	const node = unwrapExpression(value);
	if (!node) return false;
	if (stringLiteralValue(node) !== null || node.type === "TemplateLiteral") return true;
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, false, isStaticStringExpression);
	if (node.type === "BinaryExpression" && node.operator === "+") return additionContainsString(node, scope, resolution);
	if (node.type === "ConditionalExpression") return isStaticStringExpression(node.consequent, scope, resolution) && isStaticStringExpression(node.alternate, scope, resolution);
	if (node.type === "SequenceExpression") return isStaticStringExpression(node.expressions.at(-1), scope, resolution);
	if (node.type === "CallExpression") return stringConcatHasStaticPart(node, scope, resolution) !== null;
	return false;
}
function additionContainsString(value, scope, resolution) {
	const node = unwrapExpression(value);
	if (!node) return false;
	if (stringLiteralValue(node) !== null || node.type === "TemplateLiteral") return true;
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, false, additionContainsString);
	if (node.type === "BinaryExpression" && node.operator === "+") return additionContainsString(node.left, scope, resolution) || additionContainsString(node.right, scope, resolution);
	if (node.type === "ConditionalExpression") return additionContainsString(node.consequent, scope, resolution) && additionContainsString(node.alternate, scope, resolution);
	if (node.type === "SequenceExpression") return additionContainsString(node.expressions.at(-1), scope, resolution);
	return stringConcatHasStaticPart(node, scope, resolution) !== null;
}
function requestHasStaticPart(value, scope, resolution = createConstantResolution()) {
	const node = unwrapExpression(value);
	if (!node) return false;
	const constantString = stringLiteralValue(node);
	if (constantString !== null) return constantString.replaceAll("\\", "/") !== "/";
	if (node.type === "Literal") return true;
	if (isUnboundNumericGlobal(node, scope)) return true;
	if (node.type === "TemplateLiteral") return templateHasStaticPart(node, scope, resolution);
	const stringRawHasStaticPart = node.type === "TaggedTemplateExpression" ? stringRawTemplateHasStaticPart(node, scope, resolution) : null;
	if (stringRawHasStaticPart !== null) return stringRawHasStaticPart;
	const concatHasStaticPart = stringConcatHasStaticPart(node, scope, resolution);
	if (concatHasStaticPart !== null) return concatHasStaticPart;
	if (isIdentifierNamed(node, "undefined") && !hasAstBinding(scope, "undefined")) return true;
	if (node.type === "Identifier") return resolveConstantBinding(scope, node.name, resolution, false, requestHasStaticPart);
	if (node.type === "UnaryExpression") {
		if (node.operator === "void") return isLiteralExpression(node.argument);
		if (isNegativeNumericLiteral(node)) return true;
		return staticTruthiness(node, scope, resolution) !== null;
	}
	if (node.type === "BinaryExpression" && node.operator === "+") {
		if (!additionContainsString(node, scope, resolution)) return false;
		const left = unwrapExpression(node.left);
		const right = unwrapExpression(node.right);
		const leftString = left ? stringLiteralValue(left) : null;
		const rightString = right ? stringLiteralValue(right) : null;
		return leftString !== null && hasSignificantPathPart(leftString) || rightString !== null && hasSignificantPathPart(rightString) || leftString === null && requestHasStaticPart(left, scope, resolution) || rightString === null && requestHasStaticPart(right, scope, resolution);
	}
	if (node.type === "ConditionalExpression") {
		const truthiness = staticTruthiness(node.test, scope, resolution);
		return truthiness === null ? requestHasStaticPart(node.consequent, scope, resolution) || requestHasStaticPart(node.alternate, scope, resolution) : requestHasStaticPart(truthiness ? node.consequent : node.alternate, scope, resolution);
	}
	if (node.type === "LogicalExpression") {
		const truthiness = staticTruthiness(node.left, scope, resolution);
		if (node.operator === "&&" && truthiness !== null) return requestHasStaticPart(truthiness ? node.right : node.left, scope, resolution);
		if (node.operator === "||" && truthiness !== null) return requestHasStaticPart(truthiness ? node.left : node.right, scope, resolution);
		if (node.operator === "??") {
			const nullishness = staticNullishness(node.left, scope, resolution);
			if (nullishness !== null) return requestHasStaticPart(nullishness ? node.right : node.left, scope, resolution);
		}
		return requestHasStaticPart(node.left, scope, resolution) || requestHasStaticPart(node.right, scope, resolution);
	}
	if (node.type === "SequenceExpression") {
		const expressions = node.expressions;
		if (expressions.length === 0) return false;
		return expressions.slice(0, -1).every((expression) => !expressionMayHaveSideEffects(expression, scope)) && requestHasStaticPart(expressions.at(-1), scope, resolution);
	}
	return false;
}
function expressionMayHaveSideEffects(value, scope) {
	const node = unwrapExpression(value);
	if (!node) return false;
	if (node.type === "Literal" || node.type === "Identifier" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") return false;
	if (node.type === "TemplateLiteral") return node.expressions.some((expression) => expressionMayHaveSideEffects(expression, scope));
	if (node.type === "UnaryExpression") return node.operator === "delete" || expressionMayHaveSideEffects(node.argument, scope);
	if (node.type === "AwaitExpression") return expressionMayHaveSideEffects(node.argument, scope);
	if (node.type === "BinaryExpression" || node.type === "LogicalExpression") return expressionMayHaveSideEffects(node.left, scope) || expressionMayHaveSideEffects(node.right, scope);
	if (node.type === "ConditionalExpression") return expressionMayHaveSideEffects(node.test, scope) || expressionMayHaveSideEffects(node.consequent, scope) || expressionMayHaveSideEffects(node.alternate, scope);
	if (node.type === "SequenceExpression") return node.expressions.some((expression) => expressionMayHaveSideEffects(expression, scope));
	if (node.type === "ArrayExpression") return node.elements.some((element) => element?.type === "SpreadElement" || expressionMayHaveSideEffects(element, scope));
	if (node.type === "ObjectExpression") return node.properties.some((property) => {
		if (property.type === "SpreadElement") return expressionMayHaveSideEffects(property.argument, scope);
		if (property.type !== "Property" || property.kind !== "init" || property.method === true) return true;
		return expressionMayHaveSideEffects(property.computed ? property.key : null, scope) || expressionMayHaveSideEffects(property.value, scope);
	});
	if (node.type === "MemberExpression") return expressionMayHaveSideEffects(node.object, scope) || expressionMayHaveSideEffects(node.computed ? node.property : null, scope);
	if (node.type === "TaggedTemplateExpression") {
		if (isUnboundStringRawTag(node.tag, scope)) return node.quasi.expressions.some((expression) => expressionMayHaveSideEffects(expression, scope));
		return true;
	}
	if (node.type === "MetaProperty") return false;
	return true;
}
function collectConstantBinding(declaration, declarator, scope) {
	const identifier = declarator.id;
	const initializer = declarator.init;
	if (declaration.kind === "const" && identifier?.type === "Identifier" && initializer) scope.constants.set(identifier.name, {
		initializer,
		scope
	});
}
function collectDirectBindings(node, scope) {
	collectDirectScopeBindings(node, scope, (declaration, declarator) => collectConstantBinding(declaration, declarator, scope));
	if (node.type === "SwitchStatement") collectSwitchScopeBindings(node, scope, (declaration, declarator) => collectConstantBinding(declaration, declarator, scope));
}
function dynamicRequireReplacement() {
	return `(() => { const error = new Error(${JSON.stringify(DYNAMIC_REQUEST_ERROR)}); error.code = "MODULE_NOT_FOUND"; throw error; })()`;
}
function dynamicImportReplacement() {
	return `Promise.resolve().then(() => { const error = new Error(${JSON.stringify(DYNAMIC_REQUEST_ERROR)}); error.code = "MODULE_NOT_FOUND"; throw error; })`;
}
function matchesAt(pattern, code, index) {
	pattern.lastIndex = index;
	return pattern.test(code);
}
function mayBeWrappedCallee(code, start) {
	let index = start - 1;
	while (index >= 0 && WHITESPACE_CHAR.test(code[index])) {
		if (LINE_TERMINATOR.test(code[index])) return true;
		index--;
	}
	return index < 0 || code[index] === "(" || code[index] === ">" || code[index] === "/";
}
/**
* Cheap, conservative check run before parsing: whether any `require` or
* `import` occurrence could be a request this transform rewrites. Occurrences
* that are part of a longer identifier, member properties, static imports,
* non-callee positions (`typeof require`, `require,`), and calls with a
* single-line string literal argument other than "/" are left unchanged, so a
* module containing only those is skipped. Anything else, including escaped
* identifiers, falls through to the AST pass.
*/
function mayContainVeryDynamicRequest(code) {
	REQUIRE_OR_IMPORT_OCCURRENCE.lastIndex = 0;
	for (let match; match = REQUIRE_OR_IMPORT_OCCURRENCE.exec(code);) {
		const text = match[0];
		const start = match.index;
		const end = start + text.length;
		if (text.includes("\\")) return true;
		if (text !== "require" && text !== "import") continue;
		if (IDENTIFIER_CHAR.test(code[start - 1] ?? "") || IDENTIFIER_CHAR.test(code[end] ?? "")) continue;
		if (code[start - 1] === "." && code[start - 2] !== ".") continue;
		if (text === "import") {
			if (matchesAt(POSSIBLE_IMPORT_EXPRESSION_FOLLOWER, code, end) && !matchesAt(UNCHANGED_IMPORT_CALL, code, end)) return true;
		} else if (matchesAt(POSSIBLE_REQUIRE_CALLEE_FOLLOWER, code, end)) {
			if (!matchesAt(UNCHANGED_REQUIRE_CALL, code, end)) return true;
		} else if (matchesAt(CLOSING_PAREN_FOLLOWER, code, end) && mayBeWrappedCallee(code, start)) return true;
	}
	return false;
}
function transformVeryDynamicRequests(code, id) {
	if (!REQUIRE_PRESCAN.test(code) && !mayContainDynamicImport(code)) return null;
	if (!mayContainVeryDynamicRequest(code)) return null;
	const lang = scriptParserLanguage(id) ?? "js";
	let ast;
	try {
		ast = parseProgram(code, { lang });
	} catch {
		return null;
	}
	const output = new MagicString(code);
	let changed = false;
	const root = ast;
	const rootScope = {
		parent: null,
		bindings: /* @__PURE__ */ new Set(),
		constants: /* @__PURE__ */ new Map()
	};
	collectDirectBindings(root, rootScope);
	collectVarScopeBindings(root, rootScope);
	function visit(node, parentScope) {
		let scope = parentScope;
		if (isFunctionNode(node)) {
			const parameterScope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectBindingNames(node.id, parameterScope.bindings);
			for (const parameter of node.params) collectBindingNames(parameter, parameterScope.bindings);
			for (const parameter of node.params) visit(parameter, parameterScope);
			const body = node.body;
			if (body) {
				const bodyScope = {
					parent: parameterScope,
					bindings: /* @__PURE__ */ new Set(),
					constants: /* @__PURE__ */ new Map()
				};
				collectDirectBindings(body, bodyScope);
				collectVarScopeBindings(body, bodyScope);
				if (body.type === "BlockStatement") for (const statement of body.body) visit(statement, bodyScope);
				else visit(body, bodyScope);
			}
			return;
		} else if (node.type === "SwitchStatement") {
			visit(node.discriminant, parentScope);
			const switchScope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectDirectBindings(node, switchScope);
			for (const switchCase of node.cases) visit(switchCase, switchScope);
			return;
		} else if (node.type === "BlockStatement" || node.type === "StaticBlock" || node.type === "TSModuleBlock") {
			scope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectDirectBindings(node, scope);
			if (node.type === "StaticBlock" || node.type === "TSModuleBlock") collectVarScopeBindings(node, scope);
		} else if (node.type === "CatchClause") {
			scope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectBindingNames(node.param, scope.bindings);
		} else if (node.type === "ForStatement" || node.type === "ForInStatement" || node.type === "ForOfStatement") {
			scope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectLoopScopeBindings(node, scope, (declaration, declarator) => collectConstantBinding(declaration, declarator, scope));
		} else if (node.type === "ClassExpression" && node.id) {
			scope = {
				parent: parentScope,
				bindings: /* @__PURE__ */ new Set(),
				constants: /* @__PURE__ */ new Map()
			};
			collectBindingNames(node.id, scope.bindings);
		}
		if (node.type === "CallExpression") {
			const callee = unwrapExpression(node.callee);
			const argumentsList = node.arguments;
			const argument = argumentsList[0];
			if (isIdentifierNamed(callee, "require") && !hasAstBinding(scope, "require") && argumentsList.length === 1 && argument && argument.type !== "SpreadElement" && !hasDynamicRequestIgnoreDirective(code, node, argument)) {
				const resolvedRequest = stringFromCharCodeValue(argument, scope);
				if (resolvedRequest !== null && resolvedRequest.replaceAll("\\", "/") !== "/") {
					output.overwrite(argument.start, argument.end, JSON.stringify(resolvedRequest));
					changed = true;
					return;
				}
				if (!requestHasStaticPart(argument, scope)) {
					output.overwrite(node.start, node.end, dynamicRequireReplacement());
					changed = true;
					return;
				}
			}
		}
		if (node.type === "ImportExpression" && !hasDynamicRequestIgnoreDirective(code, node, node.source) && !requestHasStaticPart(node.source, scope)) {
			output.overwrite(node.start, node.end, dynamicImportReplacement());
			changed = true;
			return;
		}
		forEachAstChild(node, (child) => visit(child, scope));
	}
	for (const statement of root.body) visit(statement, rootScope);
	if (!changed) return null;
	return magicStringTransformResult(output, {
		hires: "boundary",
		source: id
	});
}
function createIgnoreDynamicRequestsPlugin(getTranspiledPackages = () => []) {
	const cached = createTransformCache();
	return {
		name: "vinext:ignore-dynamic-requests",
		enforce: "pre",
		transform: {
			filter: {
				id: { include: SCRIPT_MODULE_ID_RE },
				code: DYNAMIC_REQUEST_PRESCAN
			},
			handler(code, id) {
				const cleanId = stripViteModuleQuery(id);
				if (scriptParserLanguage(cleanId) === null) return null;
				if (!shouldTransformVeryDynamicRequests(this.environment, cleanId, getTranspiledPackages())) return null;
				const absoluteId = path.resolve(cleanId);
				if (absoluteId === VINEXT_SOURCE_ROOT || absoluteId.startsWith(`${VINEXT_SOURCE_ROOT}/`) || PLUGIN_RSC_PATH.test(absoluteId)) return null;
				return omitUnusedBuildSourcemap(this.environment, cached(id, code, void 0, () => transformVeryDynamicRequests(code, id)));
			}
		}
	};
}
function shouldTransformVeryDynamicRequests(environment, id, transpiledPackages) {
	if (environment.config.consumer === "server") return true;
	return isForeignNodeModule(id, transpiledPackages);
}
const _transformVeryDynamicRequests = transformVeryDynamicRequests;
const _mayContainVeryDynamicRequest = mayContainVeryDynamicRequest;
//#endregion
export { _mayContainVeryDynamicRequest, _transformVeryDynamicRequests, createIgnoreDynamicRequestsPlugin };
