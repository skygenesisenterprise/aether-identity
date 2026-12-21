//#region src/server/app-render-abort-error.d.ts
export declare function isAppRenderAbortError(error: unknown): boolean;
export type RenderStreamCancellation = {
  /** Records the reason the render's output stream ended early with. */
  record: (reason: unknown) => void;
  /** Whether React is reporting that recorded cancellation as an error. */
  isReason: (error: unknown) => boolean;
};
/**
 * Tracks the cancellation of a React render's output stream.
 *
 * React aborts the render with the cancel reason and passes it to `onError`
 * as though the render had failed. Next.js cancels with its own
 * `ResponseAborted`, which `isAppRenderAbortError` skips, but the reason is
 * whatever the consumer chose: Workers runtimes cancel a disconnected
 * response's body with their own (workerd's is `Error("Network connection
 * lost.")`) and a tee picks its own reason for its source (Node passes both
 * branches' reasons). So recognize the cancellation itself rather than the
 * reason's shape.
 */
export declare function createRenderStreamCancellation(): RenderStreamCancellation;
//#endregion