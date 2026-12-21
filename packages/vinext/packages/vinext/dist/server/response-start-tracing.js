import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { observeStreamConsumption } from "./defer-until-stream-consumed.js";
import { frameworkTracer } from "./tracer.js";
import { copyLinkHeaderProvenance } from "./app-response-header-provenance.js";
//#region src/server/response-start-tracing.ts
const tracedResponses = /* @__PURE__ */ new WeakMap();
function getResponseStartCompletion(response) {
	return tracedResponses.get(response);
}
function createResponseStartSpanDescriptor() {
	return {
		name: "start response",
		type: "NextNodeServer.startResponse"
	};
}
function traceResponseStartStream(stream, onSettled) {
	const runInTraceContext = frameworkTracer.captureActiveContext();
	return observeStreamConsumption(stream, {
		onStart() {
			runInTraceContext(() => frameworkTracer.trace(createResponseStartSpanDescriptor(), () => void 0));
			onSettled();
		},
		onFlush: onSettled
	});
}
function traceResponseStartWithCompletion(response) {
	const existing = tracedResponses.get(response);
	if (existing) return {
		response,
		started: existing
	};
	if (!response.body) return {
		response,
		started: Promise.resolve()
	};
	let onSettled;
	const started = new Promise((resolve) => {
		onSettled = resolve;
	});
	const traced = preserveFullyBufferedBodyMetadata(response, new Response(traceResponseStartStream(response.body, onSettled), response));
	copyLinkHeaderProvenance(response.headers, traced.headers);
	tracedResponses.set(traced, started);
	return {
		response: traced,
		started
	};
}
function traceResponseStart(response) {
	return traceResponseStartWithCompletion(response).response;
}
/** Trace a response replayed by a cache above the framework renderer. */
function traceCachedResponseStart(response, cacheStatus, responseStageProps) {
	const props = responseStageProps && typeof responseStageProps === "object" ? responseStageProps : null;
	const kind = props ? Reflect.get(props, "kind") : void 0;
	return (kind === "app-route-handler" || kind === "app-page" && props !== null && Reflect.get(props, "isRscRequest") === false) && (cacheStatus === "HIT" || cacheStatus === "STALE" || cacheStatus === "REVALIDATED" || cacheStatus === "UPDATING") ? traceResponseStart(response) : response;
}
//#endregion
export { createResponseStartSpanDescriptor, getResponseStartCompletion, traceCachedResponseStart, traceResponseStart, traceResponseStartWithCompletion };
