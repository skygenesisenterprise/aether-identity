import { VinextCacheFunctionInvocation } from "../server/multi-stage.js";
import { RegisterCachedFunctionOptions } from "./cache-runtime.js";
//#region src/shims/cache-callable-runtime.d.ts
declare const CACHE_CAPTURE_TYPE = "use-cache-captures";
type CacheCaptureEnvelope = {
  type: typeof CACHE_CAPTURE_TYPE;
  encrypted: Promise<string>;
};
export declare function encryptCacheCaptures(referenceId: string, captures: unknown[]): CacheCaptureEnvelope;
export declare function registerCachedFunction<TArgs extends unknown[], TResult>(fn: (...args: TArgs) => Promise<TResult>, id: string, variant: string, { captureCount, ...options }: RegisterCachedFunctionOptions & {
  captureCount?: number;
}): (...args: TArgs) => Promise<TResult>;
/** Replay the persisted payload without re-reading or re-encoding caller objects. */
export declare function invokeCacheFunction(invocation: VinextCacheFunctionInvocation, loadServerAction: (id: string) => Promise<unknown>): Promise<void>;
//#endregion