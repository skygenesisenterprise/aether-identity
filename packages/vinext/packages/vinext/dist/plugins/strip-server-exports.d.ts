import MagicString from "magic-string";
//#region src/plugins/strip-server-exports.d.ts
export declare function hasServerExportCandidate(code: string): boolean;
/** Transform prefilter; must admit every module `hasExportAllCandidate` accepts */
export declare const EXPORT_ALL_CANDIDATE_FILTER: RegExp;
export declare function hasExportAllCandidate(code: string): boolean;
export declare function validatePageExports(code: string): void;
type StripServerExportsResult = {
  code: string;
  map: ReturnType<MagicString["generateMap"]>;
};
/**
 * Strip server-only Pages Router data-fetching exports and their unique
 * dependency graph from browser bundles.
 *
 * Ported from Next.js:
 * - test/unit/babel-plugin-next-ssg-transform.test.ts
 * - crates/next-custom-transforms/src/transforms/strip_page_exports.rs
 */
export declare function stripServerExports(code: string): StripServerExportsResult | null;
//#endregion