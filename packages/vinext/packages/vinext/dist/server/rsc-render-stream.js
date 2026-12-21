import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { createRenderStreamCancellation } from "./app-render-abort-error.js";
//#region src/server/rsc-render-stream.ts
const noop = () => {};
function createRscRenderer(render) {
	return (model, options) => {
		const cancellation = createRenderStreamCancellation();
		return deferUntilStreamConsumed(render(model, ignoreCancellationErrors(options, cancellation)), noop, void 0, cancellation.record);
	};
}
/** A consumer cancelling the payload is not a render failure. */
function ignoreCancellationErrors(options, cancellation) {
	if (!options || typeof options !== "object") return options;
	const onError = Reflect.get(options, "onError");
	if (typeof onError !== "function") return options;
	return {
		...options,
		onError(error, ...rest) {
			if (cancellation.isReason(error)) return void 0;
			return Reflect.apply(onError, options, [error, ...rest]);
		}
	};
}
//#endregion
export { createRscRenderer };
