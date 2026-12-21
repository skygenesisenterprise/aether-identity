//#region src/shims/internal/work-store-scope.d.ts
export declare function runInWorkStoreScope<T>(fn: () => T): T;
export declare function runOutsideWorkStoreScope<T>(fn: () => T): T;
export declare function isInsideWorkStoreScope(): boolean;
//#endregion