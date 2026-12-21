//#region src/build/server-manifest.d.ts
/**
 * Shared utilities for reading/writing vinext-server.json.
 *
 * Kept in a separate file so both build-time code (prerender.ts) and
 * runtime code (prod-server.ts) can import it without creating a circular
 * dependency.
 */
/**
 * Read the prerender secret from `vinext-server.json` in `serverDir`.
 *
 * Returns `undefined` if the file does not exist or cannot be parsed.
 * Callers that require a secret (i.e. the prerender phase itself) should
 * warn when this returns `undefined`.
 */
export declare function readPrerenderSecret(serverDir: string): string | undefined;
/**
 * Read next.config `compress` from `vinext-server.json` in `serverDir`.
 *
 * Like `next start`, compression stays on unless the build recorded an
 * explicit `compress: false`, so builds without the field keep compressing.
 */
export declare function readServerCompress(serverDir: string): boolean;
/**
 * Read every server output root that contains a deployable response-stage
 * graph. Paths are stored relative to the project root so build artifacts stay
 * relocatable, then resolved for post-build sidecar updates.
 */
export declare function readServerRuntimeOutputDirs(serverDir: string, root: string): string[];
//#endregion