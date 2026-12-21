//#region src/r2-concurrency.d.ts
export declare function mapSettledWithR2Concurrency<T, R>(values: readonly T[], callback: (value: T) => Promise<R>): Promise<PromiseSettledResult<R>[]>;
//#endregion