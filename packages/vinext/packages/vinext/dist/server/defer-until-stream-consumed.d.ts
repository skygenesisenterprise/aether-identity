//#region src/server/defer-until-stream-consumed.d.ts
export type StreamConsumptionCallbacks = {
  /** Runs once when the consumer reads the first chunk. */
  onStart?: () => void;
  /** Runs once when the stream ends, errors or is cancelled. */
  onFlush?: () => void;
  onError?: (error: unknown) => void;
  onCancel?: (reason: unknown) => void;
};
/**
 * Defers cleanup until the downstream consumer drains or cancels the stream.
 * `onCancel` runs before the cancellation reaches the source stream.
 */
export declare function deferUntilStreamConsumed(stream: ReadableStream<Uint8Array>, onFlush: () => void, onError?: (error: unknown) => void, onCancel?: (reason: unknown) => void): ReadableStream<Uint8Array>;
/**
 * Runs the callbacks as the downstream consumer reads the stream: `onStart`
 * when it reads the first chunk, the others when the stream ends, errors or
 * is cancelled.
 *
 * The wrapper reads the source directly instead of piping it through an
 * identity `TransformStream`, and a wrapper that is wrapped again before
 * anything reads it takes on the new callbacks instead of adding a layer.
 * Every streamed response passes through several of these, and each layer
 * cost a pipe, two more streams and their promise hops per chunk. Nothing is
 * read ahead of the consumer, so an unread wrapper is still untouched.
 *
 * The callbacks run as separate layers would run them. Start, flush and error
 * callbacks run innermost first, and a layer sees the error an inner layer's
 * callback threw as its stream error, or the error its own flush callback
 * threw. Cancel callbacks run outermost first. A layer whose error or cancel
 * callback throws doesn't run its flush callback. When a start callback
 * throws, that layer and the layers outside it see the error, and the layers
 * inside it are cancelled with it. As with the pipe, each layer's callbacks
 * run in the async context that added them, and the source is read and
 * cancelled in the context of the first layer. Cleanup reads and clears
 * request-scoped state, and spans the source starts while producing chunks
 * need their request parent, but the consumer (the runtime sending the body)
 * reads from outside that scope.
 */
export declare function observeStreamConsumption(stream: ReadableStream<Uint8Array>, callbacks: StreamConsumptionCallbacks): ReadableStream<Uint8Array>;
//#endregion