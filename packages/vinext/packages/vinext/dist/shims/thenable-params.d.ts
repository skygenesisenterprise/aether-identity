import { WellKnownProperty } from "./internal/thenable-well-known-properties.js";
//#region src/shims/thenable-params.d.ts
export type ThenableParams<T extends Record<string, unknown>> = Promise<T> & Omit<T, WellKnownProperty>;
export type ThenableParamsObserver = Readonly<{
  observeParamAccess: (keys: readonly string[]) => void;
  /**
   * Runs when `then` is read, and when `catch` or `finally` is called (they
   * read `then` on a native promise). Throwing here fails the read itself
   * before React counts any pending work, as Next.js does.
   */
  observeThenRead?: () => void;
}>;
/** Serialize backing values without reading a framework fallback-key proxy. */
export declare function getFallbackParamsSnapshot(value: unknown): Promise<Record<string, unknown>> | undefined;
/** Reattach only framework metadata; argument values always come from the decoder. */
export declare function restoreThenableParams<T extends Record<string, unknown>>(decoded: T, original: unknown): ThenableParams<T>;
export declare function makeThenableParams<T extends Record<string, unknown>>(obj: T, observer?: ThenableParamsObserver): ThenableParams<T>;
//#endregion