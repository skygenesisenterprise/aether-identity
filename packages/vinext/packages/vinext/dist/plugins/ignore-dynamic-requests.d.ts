import { MagicStringTransformResult } from "./transform-result.js";
import { Plugin } from "vite";
//#region src/plugins/ignore-dynamic-requests.d.ts
/**
 * Cheap, conservative check run before parsing: whether any `require` or
 * `import` occurrence could be a request this transform rewrites. Occurrences
 * that are part of a longer identifier, member properties, static imports,
 * non-callee positions (`typeof require`, `require,`), and calls with a
 * single-line string literal argument other than "/" are left unchanged, so a
 * module containing only those is skipped. Anything else, including escaped
 * identifiers, falls through to the AST pass.
 */
declare function mayContainVeryDynamicRequest(code: string): boolean;
declare function transformVeryDynamicRequests(code: string, id: string): MagicStringTransformResult<import("magic-string").SourceMap> | null;
export declare function createIgnoreDynamicRequestsPlugin(getTranspiledPackages?: () => readonly string[]): Plugin;
export declare const _transformVeryDynamicRequests: typeof transformVeryDynamicRequests;
export declare const _mayContainVeryDynamicRequest: typeof mayContainVeryDynamicRequest;
//#endregion