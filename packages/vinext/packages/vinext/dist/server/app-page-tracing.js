import { patternToNextFormat } from "../routing/route-validation.js";
import { recordFrameworkSpanError } from "./framework-tracer.js";
import { frameworkTracer } from "./tracer.js";
import { isAppRenderAbortError } from "./app-render-abort-error.js";
import { getDigestForWellKnownError } from "./app-rsc-errors.js";
//#region src/server/app-page-tracing.ts
function traceAppPageRender(routePattern, operation, callback) {
	return frameworkTracer.trace(createAppPageRenderSpanDescriptor(routePattern, operation), callback);
}
function createAppPageRenderSpanDescriptor(routePattern, operation) {
	const route = patternToNextFormat(routePattern);
	return {
		attributes: { "next.route": route },
		name: `${operation} route (app) ${route}`,
		type: "AppRender.getBodyResult"
	};
}
function createGetLayoutOrPageModuleSpanDescriptor(segment) {
	return {
		attributes: { "next.segment": segment },
		name: "resolve segment modules",
		type: "NextNodeServer.getLayoutOrPageModule"
	};
}
function createComponentTreeSpanDescriptor() {
	return {
		name: "build component tree",
		type: "NextNodeServer.createComponentTree"
	};
}
function traceCreateComponentTree(callback) {
	return frameworkTracer.trace(createComponentTreeSpanDescriptor(), callback);
}
function traceGetLayoutOrPageModule(segment, callback) {
	return frameworkTracer.trace(createGetLayoutOrPageModuleSpanDescriptor(segment), callback);
}
function resolveAppPageModuleTraceSegment(routeSegments, treePosition) {
	return treePosition === 0 ? "" : routeSegments[treePosition - 1] ?? "";
}
function recordAppPageRenderError(span, error) {
	if (isAppRenderAbortError(error) || getDigestForWellKnownError(error) !== void 0) return;
	recordFrameworkSpanError(span, error);
}
function resolveAppPageTraceOperation(options) {
	if (options.isPrerender || options.isForceStatic || options.isDynamicError) return "prerender";
	if (options.hasRequestSearchParams) return "render";
	return options.isKnownPrerenderedRoute ? "prerender" : "render";
}
//#endregion
export { createAppPageRenderSpanDescriptor, createComponentTreeSpanDescriptor, createGetLayoutOrPageModuleSpanDescriptor, recordAppPageRenderError, resolveAppPageModuleTraceSegment, resolveAppPageTraceOperation, traceAppPageRender, traceCreateComponentTree, traceGetLayoutOrPageModule };
