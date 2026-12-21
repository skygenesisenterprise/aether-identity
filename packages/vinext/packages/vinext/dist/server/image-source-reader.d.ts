//#region src/server/image-source-reader.d.ts
/**
 * Streamed reads of an image source for the image optimization endpoint.
 *
 * Animation detection parses a GIF, PNG or WebP source as it streams in rather
 * than buffering it, so a large source cannot exhaust a Worker isolate's
 * memory. Only the source's first bytes are kept, to replay without a refetch.
 */
/** Thrown once a source grows past `images.maximumResponseBody`. */
export declare class ImageSourceTooLargeError extends Error {
  constructor();
}
export declare class ImageSourceReader {
  #private;
  constructor(body: ReadableStream<Uint8Array>, limit: number);
  /** Whether the source has grown past the limit. */
  get tooLarge(): boolean;
  /** The source's length once it has all been read and held, else null. */
  get completeLength(): number | null;
  /** Stop reading the source without waiting on its cancellation. */
  cancel(): void;
  /** Up to `length` bytes at `offset`, fewer where the source ends. */
  bytes(offset: number, length: number): Promise<Uint8Array>;
  /** The byte at `offset`, or undefined past the source's end. */
  byte(offset: number): Promise<number | undefined>;
  /**
   * The whole source as a stream, replaying the bytes already read, or null
   * once they are no longer all held. An incompletely read source replays
   * once; the rest streams from the source, still within the limit, and is
   * held too while the whole source fits.
   */
  body(): ReadableStream<Uint8Array> | null;
}
//#endregion