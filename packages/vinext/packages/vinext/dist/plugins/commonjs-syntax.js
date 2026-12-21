/**
* Conservative source-level superset of what vite-plugin-commonjs rewrites,
* as a transform `filter.code.include` list (a module matches when any
* pattern does; strings match as substrings).
*
* Its analyzer only acts on calls whose callee is the identifier `require` and
* on assignments to a member of the identifiers `module` / `exports`, and the
* transform returns nothing when neither is present. Text inside strings or
* comments can produce false positives (the module is then analyzed as
* before), and identifiers written with unicode escapes are never ruled out.
*/
const COMMONJS_SYNTAX_CODE_FILTER = [
	/(?<![\w$])require(?![\w$])[\s)]*(?:\/[*/]|\(|\?\.)/,
	"\\u",
	/(?<![\w$]|(?<!\.)\.)(?:module|exports)(?![\w$])[\s)]*(?:\/[*/]|\??\.|\[)/
];
/** Whether `code` passes {@link COMMONJS_SYNTAX_CODE_FILTER}. */
function mayContainCommonJsSyntax(code) {
	return COMMONJS_SYNTAX_CODE_FILTER.some((pattern) => typeof pattern === "string" ? code.includes(pattern) : pattern.test(code));
}
//#endregion
export { COMMONJS_SYNTAX_CODE_FILTER, mayContainCommonJsSyntax };
