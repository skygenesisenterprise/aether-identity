import { HasCondition } from "../config/next-config.js";
//#region src/server/middleware-matcher-pattern.d.ts
export type CompiledMiddlewareMatcherPattern = {
  regexp: RegExp;
  error?: never;
} | {
  regexp?: never;
  error: string;
};
export type MiddlewareMatcherObject = {
  source: string;
  locale?: false;
  has?: HasCondition[];
  missing?: HasCondition[];
};
export declare function isValidMiddlewareMatcherObjectConfig(value: unknown): value is MiddlewareMatcherObject;
export declare function compileMiddlewareMatcherPattern(source: string): CompiledMiddlewareMatcherPattern;
export declare function validateMiddlewareMatcherPatterns(value: unknown): void;
//#endregion