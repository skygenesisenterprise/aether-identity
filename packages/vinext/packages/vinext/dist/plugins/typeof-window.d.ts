import { MagicStringTransformResult } from "./transform-result.js";
//#region src/plugins/typeof-window.d.ts
type WindowType = "object" | "undefined";
export declare const consumerEnvironmentConditionFilter: RegExp;
export type ConsumerEnvironmentReplacements = {
  typeofWindow?: WindowType;
  processBrowser?: boolean;
  pruneUnreachableImports?: boolean;
  /**
   * Return null without walking the AST when folding cannot change the module's
   * scanned imports. Only valid for import-scan builds.
   */
  onlyIfScannedImportsChange?: boolean;
};
type EnvironmentLike = {
  config: {
    consumer: "client" | "server";
  };
};
export declare function getTypeofWindowReplacement(environment: EnvironmentLike): WindowType;
/**
 * Cheap pre-parse gate for import-scan builds. Over-inclusive by design; the
 * parser's module record in {@link moduleRecordHasScannedFoldTargets} is exact.
 */
export declare function mayFoldChangeScannedImports(code: string): boolean;
export declare function replaceTypeofWindow(code: string, replacement: WindowType, id?: string): MagicStringTransformResult<import("magic-string").SourceMap> | null;
export declare function replaceConsumerEnvironmentConditions(code: string, replacements: ConsumerEnvironmentReplacements, id?: string): MagicStringTransformResult<import("magic-string").SourceMap> | null;
//#endregion