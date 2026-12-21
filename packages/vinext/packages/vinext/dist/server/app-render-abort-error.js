//#region src/server/app-render-abort-error.ts
function isAppRenderAbortError(error) {
	if (!error || typeof error !== "object") return false;
	const name = Reflect.get(error, "name");
	return name === "AbortError" || name === "ResponseAborted";
}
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
function createRenderStreamCancellation() {
	let cancelled = false;
	let cancelReason;
	return {
		record: (reason) => {
			if (cancelled) return;
			cancelled = true;
			cancelReason = reason;
		},
		isReason: (error) => {
			if (!cancelled) return false;
			if (Object.is(error, cancelReason)) return true;
			if (!(error instanceof Error)) return false;
			if (cancelReason === void 0) return error.message === "The render was aborted by the server without a reason.";
			return typeof cancelReason === "object" && cancelReason !== null && error.message === "The render was aborted by the server with a promise.";
		}
	};
}
//#endregion
export { createRenderStreamCancellation, isAppRenderAbortError };
