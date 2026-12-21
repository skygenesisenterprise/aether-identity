//#region src/shims/cache-adapter-instantiate.d.ts
/**
 * Instantiate a declaratively configured cache adapter from its module's
 * default export. The generated `virtual:vinext-cache-adapters` module calls
 * this for both the `cache.data` and `cache.cdn` slots, so every router and
 * runtime (Node.js dev/prod server and Cloudflare Workers) uses the same rule.
 *
 * Contract: the default export must be a function, and it receives one
 * `{ env, options }` argument.
 *
 * - A `class` (class syntax, as Vite and every current toolchain emit it) is
 *   invoked with `new`. It is recognised by the source text that
 *   `Function.prototype.toString` must return for class syntax, which starts
 *   with `class`, on a function that has [[Construct]].
 * - Any other function is called as a factory, with plain-call semantics
 *   (`this`, `new.target` and bound receivers are what a call gives them).
 *   Existing factories therefore behave exactly as before, whatever their
 *   `prototype` looks like (frozen, decorated, or inherited).
 * - A constructor that is not class syntax (an ES5-compiled class, or a
 *   bound or Proxy-wrapped class, whose source text is not observable) is
 *   structurally indistinguishable from a factory without invoking it, so the
 *   module states it explicitly by exporting a factory that constructs it:
 *   `export default (args) => new Adapter(args)`.
 *
 * Classification never invokes the export, matches no error messages and
 * never retries, so the export runs exactly once.
 *
 * The produced value must be an adapter (an object or a function, not a
 * Promise) with the slot's required members; anything else throws an error
 * naming what is wrong.
 */
export type CacheAdapterFactoryArgs = {
  env: unknown;
  options: unknown;
};
export type CacheAdapterSlot = "data" | "cdn";
/**
 * Whether `value` has a [[Construct]] internal method. A Proxy is
 * constructible exactly when its target is; its no-op `construct` trap
 * answers without running the export or reading any of its properties.
 */
export declare function isConstructor(value: unknown): boolean;
/**
 * Whether an export is class syntax and must be invoked with `new`. The
 * [[Construct]] check excludes methods named `class`, whose source text
 * also starts with that word.
 */
export declare function isClassExport(value: unknown): boolean;
export declare function instantiateCacheAdapter<T>(exported: unknown, args: CacheAdapterFactoryArgs, slot: CacheAdapterSlot): T;
//#endregion