//#region src/shims/cache-flight-arguments.d.ts
/** The persisted argument transport. React owns the object graph and wire protocol. */
export type CacheFlightArguments = {
  version: 1;
  reply: string | ([string, string] | [string, string, string, number, string])[];
  pagePropsIndex?: number;
  layoutPropsIndex?: number;
};
/** Snapshot only the multipart transport, never traverse user arguments. */
export declare function snapshotFlightReply(reply: string | FormData, pagePropsIndex?: number): Promise<CacheFlightArguments>;
export declare function restoreFlightReply(args: CacheFlightArguments): string | FormData;
/**
 * Like Next.js (use-cache-wrapper.ts, `encodeFormData`), a binary entry is keyed
 * by its bytes alone. Its name, type, and timestamp are replayed but not keyed:
 * native FormData gives each Blob wrapper a wall-clock timestamp.
 *
 * Hashed synchronously, as Next.js derives its key without leaving the task: a
 * cache hit must resolve before React flushes the shell, and an async digest
 * waits for a later event-loop turn.
 */
export declare function flightArgumentsKey(args: CacheFlightArguments): string;
//#endregion