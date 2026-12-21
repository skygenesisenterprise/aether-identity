import { isRenderDynamicLatched, markDynamicUsage, onRenderDynamicLatched } from "../shims/internal/headers-state.js";
import { createSearchParamsGate } from "../shims/search-params-gate.js";
//#region src/server/app-ssr-search-params-gate.ts
/**
* Start the SSR `useSearchParams()` gate of a cache-candidate render.
*
* The gate opens with real values as soon as the render uses a dynamic API,
* including before this call. Otherwise it bails out when the render settles:
* the RSC stream has ended and SSR has read the whole Flight response, so no
* server component can mark the render dynamic any more.
*/
function startCandidateSearchParamsGate() {
	const controller = createSearchParamsGate({ onOpen: markDynamicUsage });
	const unsubscribe = onRenderDynamicLatched(() => controller.open());
	if (isRenderDynamicLatched()) controller.open();
	let finished = false;
	const finish = (endedNormally) => {
		if (finished) return;
		finished = true;
		unsubscribe();
		if (endedNormally) controller.settle();
		else controller.open();
	};
	return {
		gate: controller.gate,
		settleWhenConsumed: (flightStream) => {
			const reader = flightStream.getReader();
			return new ReadableStream({
				async pull(streamController) {
					let result;
					try {
						result = await reader.read();
					} catch (error) {
						finish(false);
						streamController.error(error);
						return;
					}
					if (result.done) {
						streamController.close();
						finish(true);
						return;
					}
					streamController.enqueue(result.value);
				},
				cancel(reason) {
					finish(false);
					return reader.cancel(reason);
				}
			});
		}
	};
}
//#endregion
export { startCandidateSearchParamsGate };
