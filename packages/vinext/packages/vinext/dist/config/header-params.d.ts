//#region src/config/header-params.d.ts
/**
 * Param substitution for next.config.js `headers()` keys and values.
 *
 * Next.js compiles each header key and value with `compileNonPath`: only
 * `:name` markers for captured params are substituted, every other
 * path-to-regexp metacharacter stays literal, repeated params are joined with
 * their template prefix and suffix, and params are inserted verbatim (no
 * encoding or validation).
 *
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/shared/lib/router/utils/prepare-destination.ts
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/shared/lib/router/utils/route-match-utils.ts
 */
/**
 * Params captured by a header rule: path-to-regexp source params (`*`/`+`
 * params are arrays) merged with Next.js `matchHas` captures. A has capture
 * can be `undefined` when its named group did not participate in the match.
 */
export type HeaderParams = Record<string, string | string[] | undefined>;
/**
 * Substitute `params` into a header key or value like Next.js's
 * `compileNonPath`. Throws where Next.js throws: a repeated param referenced
 * without `*`/`+`, an `undefined` has capture, or a template path-to-regexp
 * cannot parse.
 */
export declare function compileHeaderParamTemplate(value: string, params: HeaderParams): string;
/** Whether a substituted header pair can be sent as a response header. */
export declare function isValidHeaderPair(key: string, value: string): boolean;
//#endregion