import { parse, parseSync } from "vite";
//#region src/plugins/ast-utils.ts
const SCRIPT_MODULE_EXTENSION_RE = /^\.(?:[cm]?[jt]s|[jt]sx)$/i;
const SCRIPT_MODULE_ID_RE = /\.(?:[cm]?[jt]s|[jt]sx)(?:[?#].*)?$/i;
/**
* Cheap pre-parse gate for plugins that only transform *dynamic* `import(...)`.
*
* Static imports — `import x from "..."`, `import { ... } from "..."`,
* `import "..."` — never place a `(` (nor a comment leading to one) immediately
* after the `import` keyword. Plugins that act only on dynamic `import(...)` use
* this to skip parsing for the overwhelming majority of modules in a large
* app: at ~5k routes, where almost every module is a static-import-only page,
* it removes most of the build's AST-parse/GC cost. This is a deliberate,
* measured performance filter — keep it a regex, never a parse.
*
* It intentionally errs toward over-matching: a false positive costs one
* redundant parse, whereas a false negative would silently skip a real dynamic
* import (a correctness bug). `\s*[(/]` therefore tolerates whitespace and
* block/line comments between the `import` keyword and its parenthesis.
*
* Usable directly as a Rolldown `transform.filter.code` regex, or via
* {@link mayContainDynamicImport} for an in-handler prescan.
*/
const DYNAMIC_IMPORT_PRESCAN = /\bimport\s*[(/]/;
/**
* Whether `code` might contain a dynamic `import(...)` call. See
* {@link DYNAMIC_IMPORT_PRESCAN} — a cheap, deliberately over-inclusive regex
* gate used to avoid parsing static-import-only modules.
*/
function mayContainDynamicImport(code) {
	return DYNAMIC_IMPORT_PRESCAN.test(code);
}
/**
* Select the OXC parser mode for a JavaScript/TypeScript module id.
*
* JavaScript-family files intentionally use the JSX parser. Next.js accepts
* JSX in `.js` files, and every caller using this helper runs before JSX has
* necessarily been lowered.
*/
function scriptParserLanguage(id) {
	const cleanId = id.split(/[?#]/, 1)[0];
	const extensionIndex = cleanId.lastIndexOf(".");
	if (extensionIndex === -1) return null;
	const extension = cleanId.slice(extensionIndex).toLowerCase();
	if (!SCRIPT_MODULE_EXTENSION_RE.test(extension)) return null;
	if (extension === ".ts" || extension === ".mts" || extension === ".cts") return "ts";
	if (extension === ".tsx") return "tsx";
	return "jsx";
}
const PROGRAM_PARSER_DEFAULTS = {
	lang: "js",
	preserveParens: false
};
const PARSE_FILENAME = "file.js";
function programOrThrow(result) {
	if (result.errors.length > 0) {
		const frames = result.errors.slice(0, 5).map((error) => error.codeframe ?? error.message);
		throw new SyntaxError(`Parse failed with ${result.errors.length} error${result.errors.length === 1 ? "" : "s"}:\n${frames.join("\n")}`);
	}
	return result.program;
}
/**
* Parse `code` into an ESTree program, throwing on syntax errors.
*
* Replaces Vite's deprecated `parseAst` with the same defaults and contract.
* Callers that only need import/export declarations should use
* {@link parseModuleRecord}, which skips building the JS AST.
*/
function parseProgram(code, options) {
	return programOrThrow(parseSync(PARSE_FILENAME, code, {
		...PROGRAM_PARSER_DEFAULTS,
		...options
	}));
}
/** Async {@link parseProgram}; replaces Vite's deprecated `parseAstAsync`. */
async function parseProgramAsync(code, options) {
	return programOrThrow(await parse(PARSE_FILENAME, code, {
		...PROGRAM_PARSER_DEFAULTS,
		...options
	}));
}
/**
* Parse `code` and return only its static import/export and dynamic import
* record, or `null` when it has syntax errors.
*
* Reading the record never deserializes the JS AST, which is most of the cost
* of a parse (about 4x cheaper than {@link parseProgram} on large modules).
* The record omits import attributes; see {@link hasImportAttributes}.
*/
function parseModuleRecord(code, lang) {
	const result = parseSync(PARSE_FILENAME, code, { lang });
	return result.errors.length > 0 ? null : result.module;
}
/**
* One whitespace character or comment. Each alternative can only match one
* way (a block comment stops at the first `*\/`, a line comment runs to the
* line end), so repeating it cannot backtrack exponentially.
*/
const TRIVIA_PATTERN = String.raw`(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n\r\u2028\u2029]*(?![^\n\r\u2028\u2029]))`;
/** Leading whitespace and comments. */
const LEADING_TRIVIA_RE = new RegExp(`^${TRIVIA_PATTERN}*`);
/**
* Whether the static import/export statement ending at `statementEnd` has
* `with { ... }` (or legacy `assert { ... }`) attributes after its source
* string, which ends at `sourceEnd`. The module record does not report
* attributes.
*/
function hasImportAttributes(code, sourceEnd, statementEnd) {
	const afterSource = code.slice(sourceEnd, statementEnd);
	const triviaLength = LEADING_TRIVIA_RE.exec(afterSource)?.[0].length ?? 0;
	return /^(?:with|assert)\b/.test(afterSource.slice(triviaLength));
}
const EMPTY_TYPE_IMPORT_RE = new RegExp(String.raw`^import${TRIVIA_PATTERN}*type${TRIVIA_PATTERN}*\{`);
/**
* Whether a static import is erased by TypeScript: every binding is
* type-only, or it is `import type {} from "x"`, which the module record
* reports with no entries (like a runtime `import {} from "x"`).
*/
function isTypeOnlyImport(code, statement) {
	if (statement.entries.length > 0) return statement.entries.every((entry) => entry.isType);
	return EMPTY_TYPE_IMPORT_RE.test(code.slice(statement.start, statement.moduleRequest.start));
}
/**
* The value of the string literal or expression-free template literal spanning
* `span`, or `null` for any other expression. The module record gives only the
* span of a dynamic import's source.
*/
function quotedStringAt(code, span) {
	const text = code.slice(span.start, span.end);
	const match = /^(?:"([^"\\\r\n]*)"|'([^'\\\r\n]*)'|`([^`\\$]*)`)$/.exec(text);
	if (match) return match[1] ?? match[2] ?? match[3];
	if (!/^["'`]/.test(text)) return null;
	const result = parseSync(PARSE_FILENAME, `(${text})`, PROGRAM_PARSER_DEFAULTS);
	const statement = result.errors.length > 0 ? void 0 : result.program.body[0];
	return statement?.type === "ExpressionStatement" ? staticStringValue(statement.expression) : null;
}
const SKIP_CHILD_KEYS = /* @__PURE__ */ new Set([
	"type",
	"parent",
	"loc",
	"start",
	"end"
]);
function isIdentifierNamed(value, name) {
	return value?.type === "Identifier" && value.name === name;
}
function getAstName(node) {
	if (node?.type === "Identifier") return node.name;
	if (node?.type === "Literal" && typeof node.value === "string") return node.value;
	return null;
}
/** Remove syntax-only wrappers while preserving the underlying expression. */
function unwrapExpression(node) {
	if (!node) return null;
	if (node.type === "ChainExpression" || node.type === "ParenthesizedExpression" || node.type === "TSAsExpression" || node.type === "TSInstantiationExpression" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSTypeAssertion") return unwrapExpression(node.expression);
	return node;
}
/** Return the value of a string literal node, without evaluating expressions. */
function stringLiteralValue(node) {
	if (node?.type === "Literal" && typeof node.value === "string") return node.value;
	return null;
}
/** Return the value of a boolean literal node, without evaluating expressions. */
function booleanLiteralValue(node) {
	return node?.type === "Literal" && typeof node.value === "boolean" ? node.value : null;
}
/**
* Return a statically known string literal, including an interpolation-free
* template literal. This deliberately does not fold concatenations or other
* expressions.
*/
function staticStringValue(node) {
	if (!node) return null;
	const literal = stringLiteralValue(node);
	if (literal !== null) return literal;
	if (node.type !== "TemplateLiteral" || node.expressions.length !== 0) return null;
	const quasi = node.quasis[0];
	if (!quasi || node.quasis.length !== 1) return null;
	const { cooked, raw } = quasi.value;
	return typeof cooked === "string" ? cooked : typeof raw === "string" ? raw : null;
}
function forEachAstChild(node, callback) {
	for (const [key, value] of Object.entries(node)) {
		if (SKIP_CHILD_KEYS.has(key)) continue;
		if (Array.isArray(value)) {
			for (const item of value) if (typeof item === "object" && item !== null && "type" in item) callback(item);
		} else if (typeof value === "object" && value !== null && "type" in value) callback(value);
	}
}
/**
* Visit an AST in depth-first order. Returning `false` prunes the current
* node's subtree, which is useful once a transform has claimed a complete
* expression. Parent links and source-location metadata are skipped by
* {@link forEachAstChild}, so OXC's cyclic `parent` references are safe.
*/
function walkAst(node, visitor) {
	if (visitor(node) === false) return;
	forEachAstChild(node, (child) => walkAst(child, visitor));
}
function collectBindingNames(node, target) {
	if (!node) return;
	switch (node.type) {
		case "Identifier":
			target.add(node.name);
			return;
		case "RestElement":
			collectBindingNames(node.argument, target);
			return;
		case "AssignmentPattern":
			collectBindingNames(node.left, target);
			return;
		case "TSParameterProperty":
			collectBindingNames(node.parameter, target);
			return;
		case "ArrayPattern":
			for (const element of node.elements) collectBindingNames(element, target);
			return;
		case "ObjectPattern":
			for (const property of node.properties) collectBindingNames(property.type === "Property" ? property.value : property.argument, target);
			return;
		case "Property":
			collectBindingNames(node.value, target);
			return;
		default: return;
	}
}
//#endregion
export { DYNAMIC_IMPORT_PRESCAN, LEADING_TRIVIA_RE, SCRIPT_MODULE_ID_RE, TRIVIA_PATTERN, booleanLiteralValue, collectBindingNames, forEachAstChild, getAstName, hasImportAttributes, isIdentifierNamed, isTypeOnlyImport, mayContainDynamicImport, parseModuleRecord, parseProgram, parseProgramAsync, quotedStringAt, scriptParserLanguage, staticStringValue, stringLiteralValue, unwrapExpression, walkAst };
