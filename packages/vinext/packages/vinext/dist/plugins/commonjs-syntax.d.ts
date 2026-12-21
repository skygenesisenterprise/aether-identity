//#region src/plugins/commonjs-syntax.d.ts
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
export declare const COMMONJS_SYNTAX_CODE_FILTER: (string | RegExp)[];
/** Whether `code` passes {@link COMMONJS_SYNTAX_CODE_FILTER}. */
export declare function mayContainCommonJsSyntax(code: string): boolean;
//#endregion