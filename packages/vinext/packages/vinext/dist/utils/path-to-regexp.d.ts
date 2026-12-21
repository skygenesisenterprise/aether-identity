//#region src/utils/path-to-regexp.d.ts
export type PathToken = string | PathKey;
export type PathKey = {
  name: string | number;
  prefix: string;
  suffix: string;
  pattern: string;
  modifier: string;
};
export type ParsePathPatternOptions = {
  /** Characters a default param cannot contain. path-to-regexp defaults to `/#?`. */
  delimiter?: string;
};
export declare function parsePathPattern(value: string, options?: ParsePathPatternOptions): PathToken[];
export declare function normalizePathTokens(tokens: PathToken[]): PathToken[];
/**
 * path-to-regexp's `tokensToRegexp` with `strict: true`, without the closing
 * `$`. Callers append the ending their Next.js matcher uses.
 */
export declare function pathTokensToRegExpSource(tokens: PathToken[]): string;
//#endregion