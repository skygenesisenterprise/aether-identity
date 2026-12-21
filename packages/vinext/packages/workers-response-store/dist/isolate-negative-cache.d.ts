//#region src/isolate-negative-cache.d.ts
export declare class IsolateNegativeCache<K> {
  private readonly capacity;
  private readonly ttlMs;
  private readonly misses;
  constructor(capacity: number, ttlMs: number);
  has(key: K): boolean;
  add(key: K): void;
  delete(key: K): void;
}
//#endregion