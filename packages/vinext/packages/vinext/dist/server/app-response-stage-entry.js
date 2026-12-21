import { createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { serializeStaticFileSignalForTransport } from "./static-file-signal.js";
import { attachRequestCfMetadata } from "./request-pipeline.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { validateCdnRequest } from "./cache-control.js";
import { ensureFetchPatch } from "../shims/fetch-cache.js";
import { serializeImageOptimizationSignalForTransport } from "./image-optimization.js";
import { serializeResponseStageLinkProvenance } from "./app-response-header-provenance.js";
import { attachFrameworkRequestError, attachFrameworkRequestRoute, captureFrameworkRequestRoute, clearFrameworkRequestError } from "./request-tracing.js";
import { isAppWorkerResponseStageProps } from "./app-worker-stages.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderReadinessResponse } from "./worker-prerender-discovery.js";
import { withResponseStageCacheability } from "./response-stage-cacheability.js";
import { registerConfiguredImageOptimizer } from "virtual:vinext-image-adapters";
import rscHandler, { __cacheabilityManifest, __ensureHybridPagesApplication, __ensureInstrumentation } from "virtual:vinext-app-response-entry";
import { registerConfiguredCacheAdapters } from "virtual:vinext-cache-adapters";
//#region src/server/app-response-stage-entry.ts
/** Cacheable App response stage. This is the only multi-stage App entry that imports user routes. */
/** Invoke one transformed public cache function without rendering its owning route. */
async function invokeCacheFunction(invocation, env, platformCtx, dispatchRequestStage) {
	await __ensureInstrumentation(platformCtx);
	const [{ loadServerAction }, { invokeCacheFunction: invokeRegisteredCacheFunction }] = await Promise.all([import("@vitejs/plugin-rsc/core/rsc"), import("../shims/cache-callable-runtime.js")]);
	registerConfiguredCacheAdapters(env);
	ensureFetchPatch();
	const executionContext = createWorkerRevalidationContext(platformCtx, (request) => dispatchRequestStage(request), "node");
	const context = createRequestContext({
		currentFetchSoftTags: invocation.softTags,
		executionContext,
		rootParams: invocation.rootParams
	});
	await runWithRequestContext(context, () => runInWorkStoreScope(() => invokeRegisteredCacheFunction(invocation, loadServerAction)));
}
async function handleResponseStage(request, env, platformCtx, props, dispatchRequestStage, options = { cache: "bypass" }) {
	if (!isAppWorkerResponseStageProps(props)) return new Response("Invalid vinext App response stage", { status: 400 });
	if (props.kind === "app-full-request" && props.headRequest) request = attachRequestCfMetadata(new Request(request, { method: "HEAD" }), request);
	if (props.requestOrigin !== new URL(request.url).origin) return new Response("Invalid vinext App response stage", { status: 400 });
	const currentBuildId = process.env.__VINEXT_BUILD_ID ?? null;
	if (props.buildId !== currentBuildId) return new Response("Incompatible vinext App response stage", { status: 409 });
	await __ensureInstrumentation(platformCtx);
	if (props.kind === "app-full-request" && props.prerenderDiscovery) await __ensureHybridPagesApplication(platformCtx);
	registerConfiguredImageOptimizer(env);
	let ctx = createWorkerRevalidationContext(platformCtx, (internalRequest) => dispatchRequestStage(internalRequest), "node");
	if (props.kind === "app-full-request" && props.prerenderDiscovery) ctx = {
		...ctx,
		isPrerenderPathDiscovery: true
	};
	else if (props.kind === "hybrid-pages" && options.regeneratesStoredEntry === true) ctx = {
		...ctx,
		isStoredEntryRegeneration: true
	};
	return withResponseStageCacheability({
		buildId: process.env.__VINEXT_BUILD_ID,
		cache: options.cache,
		context: ctx,
		forceDynamic: (props.kind === "app-page" || props.kind === "app-route-handler") && props.forceDynamic === true,
		policyHeaders: props.cacheability.policyHeaders,
		probeMode: props.cacheability.probeMode,
		rawManifest: __cacheabilityManifest,
		recomposesRequestScopedHeaders: props.kind === "app-page" && props.isRscRequest,
		keepsParamsHeader: props.kind === "app-page" && props.interceptionContext !== null,
		registerCacheAdapters: () => registerConfiguredCacheAdapters(env),
		request,
		representation: props.cacheability.representation,
		resolvedRoutePathname: props.cacheability.resolvedRoutePathname
	}, async (cacheabilityContext) => {
		if (props.kind === "app-full-request") {
			if (props.prerenderDiscovery) {
				const readinessResponse = createWorkerPrerenderReadinessResponse(cacheabilityContext, request);
				if (readinessResponse) return await validateCdnRequest(request) ?? readinessResponse;
			}
			const fullEntry = await import("virtual:vinext-rsc-entry");
			const render = () => fullEntry.default(request, cacheabilityContext, false, void 0, null, props.trustedPrerenderState);
			let route;
			let result;
			let failure;
			let failed = false;
			try {
				({result, route} = await captureFrameworkRequestRoute(() => runWithExecutionContext(cacheabilityContext, render), (matchedRoute) => {
					route = matchedRoute;
				}));
			} catch (error) {
				console.error("[vinext] App response stage error:", error);
				failed = true;
				failure = error;
				result = new Response("Internal Server Error", { status: 500 });
			}
			const serialized = serializeImageOptimizationSignalForTransport(serializeStaticFileSignalForTransport(result, props.staticFileSignalToken), props.staticFileSignalToken);
			return attachFrameworkRequestRoute(failed ? attachFrameworkRequestError(serialized, failure) : clearFrameworkRequestError(serialized), route);
		}
		const render = () => rscHandler.handleResponseStage(request, cacheabilityContext, props, options);
		return serializeResponseStageLinkProvenance(await runWithExecutionContext(cacheabilityContext, render));
	});
}
//#endregion
export { handleResponseStage, invokeCacheFunction };
