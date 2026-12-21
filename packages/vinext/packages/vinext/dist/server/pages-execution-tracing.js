import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { frameworkTracer } from "./tracer.js";
//#region src/server/pages-execution-tracing.ts
function createPagesDataSpanDescriptor(method, routePattern) {
	const route = patternToNextFormat(routePattern);
	return {
		attributes: { "next.route": route },
		name: `${method} ${route}`,
		type: `Render.${method}`
	};
}
function tracePagesData(method, routePattern, callback) {
	return frameworkTracer.trace(createPagesDataSpanDescriptor(method, routePattern), callback);
}
function createPagesDocumentSpanDescriptor(routePattern) {
	const route = patternToNextFormat(routePattern);
	return {
		attributes: { "next.route": route },
		name: `render route (pages) ${route}`,
		type: "Render.renderDocument"
	};
}
function tracePagesDocument(routePattern, callback) {
	return frameworkTracer.trace(createPagesDocumentSpanDescriptor(routePattern), callback);
}
/** Return at shell readiness while keeping the span open through body rendering. */
function tracePagesDocumentStream(routePattern, callback) {
	return new Promise((resolve, reject) => {
		tracePagesDocument(routePattern, async () => {
			try {
				let result = await callback();
				if (!result.waitForBody || !result.bodyStream) {
					resolve(result);
					return result;
				}
				let finish;
				let fail;
				const completion = new Promise((resolveCompletion, rejectCompletion) => {
					finish = resolveCompletion;
					fail = rejectCompletion;
				});
				result = {
					...result,
					bodyStream: deferUntilStreamConsumed(result.bodyStream, finish, fail)
				};
				resolve(result);
				await completion;
				return result;
			} catch (error) {
				reject(error);
				throw error;
			}
		}).catch(() => {});
	});
}
function createPagesApiHandlerSpanDescriptor(routePattern) {
	return {
		name: `executing api route (pages) ${patternToNextFormat(routePattern)}`,
		type: "Node.runHandler"
	};
}
function tracePagesApiHandler(routePattern, callback, options = {}) {
	return frameworkTracer.trace({
		...createPagesApiHandlerSpanDescriptor(routePattern),
		recordErrors: options.recordErrors
	}, callback);
}
function createFindPageComponentsSpanDescriptor(routePattern) {
	return {
		attributes: { "next.route": patternToNextFormat(routePattern) },
		name: "resolve page components",
		type: "NextNodeServer.findPageComponents"
	};
}
function traceFindPageComponents(routePattern, callback) {
	return frameworkTracer.trace(createFindPageComponentsSpanDescriptor(routePattern), callback);
}
//#endregion
export { createFindPageComponentsSpanDescriptor, createPagesApiHandlerSpanDescriptor, createPagesDataSpanDescriptor, createPagesDocumentSpanDescriptor, traceFindPageComponents, tracePagesApiHandler, tracePagesData, tracePagesDocument, tracePagesDocumentStream };
