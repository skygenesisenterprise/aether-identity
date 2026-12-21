import { ESTree, ParseResult, ParserOptions } from "vite";
//#region src/plugins/ast-utils.d.ts
export type ScriptParserLanguage = "js" | "jsx" | "ts" | "tsx";
export declare const SCRIPT_MODULE_ID_RE: RegExp;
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
export declare const DYNAMIC_IMPORT_PRESCAN: RegExp;
/**
 * Whether `code` might contain a dynamic `import(...)` call. See
 * {@link DYNAMIC_IMPORT_PRESCAN} — a cheap, deliberately over-inclusive regex
 * gate used to avoid parsing static-import-only modules.
 */
export declare function mayContainDynamicImport(code: string): boolean;
/**
 * Select the OXC parser mode for a JavaScript/TypeScript module id.
 *
 * JavaScript-family files intentionally use the JSX parser. Next.js accepts
 * JSX in `.js` files, and every caller using this helper runs before JSX has
 * necessarily been lowered.
 */
export declare function scriptParserLanguage(id: string): ScriptParserLanguage | null;
/** The import/export record oxc builds alongside the AST. */
export type ModuleRecord = ParseResult["module"];
/**
 * Parse `code` into an ESTree program, throwing on syntax errors.
 *
 * Replaces Vite's deprecated `parseAst` with the same defaults and contract.
 * Callers that only need import/export declarations should use
 * {@link parseModuleRecord}, which skips building the JS AST.
 */
export declare function parseProgram(code: string, options?: ParserOptions): ESTree.Program;
/** Async {@link parseProgram}; replaces Vite's deprecated `parseAstAsync`. */
export declare function parseProgramAsync(code: string, options?: ParserOptions): Promise<ESTree.Program>;
/**
 * Parse `code` and return only its static import/export and dynamic import
 * record, or `null` when it has syntax errors.
 *
 * Reading the record never deserializes the JS AST, which is most of the cost
 * of a parse (about 4x cheaper than {@link parseProgram} on large modules).
 * The record omits import attributes; see {@link hasImportAttributes}.
 */
export declare function parseModuleRecord(code: string, lang: ParserOptions["lang"]): ModuleRecord | null;
/**
 * One whitespace character or comment. Each alternative can only match one
 * way (a block comment stops at the first `*\/`, a line comment runs to the
 * line end), so repeating it cannot backtrack exponentially.
 */
export declare const TRIVIA_PATTERN: string;
/** Leading whitespace and comments. */
export declare const LEADING_TRIVIA_RE: RegExp;
/**
 * Whether the static import/export statement ending at `statementEnd` has
 * `with { ... }` (or legacy `assert { ... }`) attributes after its source
 * string, which ends at `sourceEnd`. The module record does not report
 * attributes.
 */
export declare function hasImportAttributes(code: string, sourceEnd: number, statementEnd: number): boolean;
/**
 * Whether a static import is erased by TypeScript: every binding is
 * type-only, or it is `import type {} from "x"`, which the module record
 * reports with no entries (like a runtime `import {} from "x"`).
 */
export declare function isTypeOnlyImport(code: string, statement: ModuleRecord["staticImports"][number]): boolean;
/**
 * The value of the string literal or expression-free template literal spanning
 * `span`, or `null` for any other expression. The module record gives only the
 * span of a dynamic import's source.
 */
export declare function quotedStringAt(code: string, span: {
  start: number;
  end: number;
}): string | null;
export declare function isIdentifierNamed(value: ESTree.Node | null | undefined, name: string): boolean;
export declare function getAstName(node: ESTree.Node | null | undefined): string | null;
/** Remove syntax-only wrappers while preserving the underlying expression. */
export declare function unwrapExpression(node: ESTree.Node | null | undefined): ESTree.Node | null;
/** Return the value of a string literal node, without evaluating expressions. */
export declare function stringLiteralValue(node: ESTree.Node | null | undefined): string | null;
/** Return the value of a boolean literal node, without evaluating expressions. */
export declare function booleanLiteralValue(node: ESTree.Node | null | undefined): boolean | null;
/**
 * Return a statically known string literal, including an interpolation-free
 * template literal. This deliberately does not fold concatenations or other
 * expressions.
 */
export declare function staticStringValue(node: ESTree.Node | null | undefined): string | null;
export declare function forEachAstChild(node: ESTree.Node, callback: (child: ESTree.Node) => void): void;
/**
 * Visit an AST in depth-first order. Returning `false` prunes the current
 * node's subtree, which is useful once a transform has claimed a complete
 * expression. Parent links and source-location metadata are skipped by
 * {@link forEachAstChild}, so OXC's cyclic `parent` references are safe.
 */
export declare function walkAst(node: ESTree.Node, visitor: (node: ESTree.Node) => boolean | void): void;
export declare function collectBindingNames(node: ESTree.Node | null | undefined, target: Set<string>): void;
//#endregion