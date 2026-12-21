//#region src/utils/regex.d.ts
export declare function escapeRegExp(value: string): string;
/**
 * Return the literal a RegExp matches when it is just `^literal$` (as built
 * from `escapeRegExp`), or null for any other pattern.
 */
export declare function exactRegExpLiteral(pattern: RegExp): string | null;
//#endregion