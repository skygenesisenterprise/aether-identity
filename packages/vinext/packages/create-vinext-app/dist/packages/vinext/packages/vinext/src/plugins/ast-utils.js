import { parseSync } from "vite";
//#region ../vinext/src/plugins/ast-utils.ts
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
/**
* One whitespace character or comment. Each alternative can only match one
* way (a block comment stops at the first `*\/`, a line comment runs to the
* line end), so repeating it cannot backtrack exponentially.
*/
const TRIVIA_PATTERN = String.raw`(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n\r\u2028\u2029]*(?![^\n\r\u2028\u2029]))`;
new RegExp(`^${TRIVIA_PATTERN}*`);
new RegExp(String.raw`^import${TRIVIA_PATTERN}*type${TRIVIA_PATTERN}*\{`);
/** Remove syntax-only wrappers while preserving the underlying expression. */
function unwrapExpression(node) {
	if (!node) return null;
	if (node.type === "ChainExpression" || node.type === "ParenthesizedExpression" || node.type === "TSAsExpression" || node.type === "TSInstantiationExpression" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSTypeAssertion") return unwrapExpression(node.expression);
	return node;
}
//#endregion
export { TRIVIA_PATTERN, parseProgram, unwrapExpression };
