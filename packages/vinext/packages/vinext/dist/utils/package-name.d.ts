//#region src/utils/package-name.d.ts
export declare const BARE_PACKAGE_SPECIFIER_RE: RegExp;
/**
 * Extract the npm package name from a bare package specifier.
 *
 * Relative and absolute paths, package imports, URL/virtual schemes, malformed
 * scoped names, and Node builtins are not npm package references.
 */
export declare function packageNameFromSpecifier(specifier: string): string | null;
/**
 * Turbopack's "foreign code" condition: a module under node_modules whose
 * package is not in the (Turbopack) transpile list. Next.js skips its
 * app-code transforms, such as next/dynamic, for foreign code.
 */
export declare function isForeignNodeModule(id: string, transpiledPackages: readonly string[]): boolean;
//#endregion