//#region src/server/node-response-signal.ts
const ResponseAbortedName = "ResponseAborted";
var ResponseAborted = class extends Error {
	name = ResponseAbortedName;
};
/**
* Creates an AbortSignal tied to the closing of a ServerResponse.
*
* The incoming request cannot be used: once its body has been fully read the
* readable side is done, so a later client disconnect fires nothing on it
* (and its `close` event also fires on normal requests). If `finish` fires
* first, `res.end()` completed and the following `close` is our own teardown;
* if `close` fires first, the client disconnected before we finished.
*/
function signalFromNodeResponse(response) {
	const { errored, destroyed } = response;
	if (errored || destroyed) return AbortSignal.abort(errored ?? new ResponseAborted());
	const controller = new AbortController();
	response.once("close", () => {
		if (response.writableFinished) return;
		controller.abort(new ResponseAborted());
	});
	return controller.signal;
}
//#endregion
export { ResponseAborted, signalFromNodeResponse };
