import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import "../shims/unified-request-context.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import { beginRouteCacheability, markRouteCacheabilityDynamic } from "../shims/cacheability-classification.js";
import { validateCdnRequest } from "./cache-control.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderReadinessResponse } from "./worker-prerender-discovery.js";
import { withResponseStageCacheability } from "./response-stage-cacheability.js";
import { PAGES_RESPONSE_STAGE_POLICY_OWNER_HEADER, isPagesResponseStageProps } from "./worker-stages.js";
import { applyResponseStagePolicyHeaders, stripInheritedResponseStageCookies } from "./response-stage-policy.js";
import { registerConfiguredImageOptimizer } from "virtual:vinext-image-adapters";
import { registerConfiguredCacheAdapters } from "virtual:vinext-cache-adapters";
import * as pagesEntry from "virtual:vinext-pages-response-entry";
import __cacheabilityManifest from "virtual:vinext-cacheability-manifest";
//#region src/server/pages-response-stage-entry.ts
/** Cacheable Pages render/API stage. This is the only Pages Worker stage that imports user pages. */
/** Remove a body length inherited from response staging before transport drops the stream tag. */
function stripStreamedHtmlContentLength(response) {
	if (response.__vinextStreamedHtmlResponse !== true || !response.headers.has("Content-Length")) return response;
	try {
		response.headers.delete("Content-Length");
		return response;
	} catch {
		const headers = new Headers(response.headers);
		headers.delete("Content-Length");
		const stripped = preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		}));
		stripped.__vinextStreamedHtmlResponse = true;
		return stripped;
	}
}
async function renderPagesResponse(request, env, platformCtx, props, stagedHeaders, dispatchRequestStage, dispatchOptions = { cache: "bypass" }) {
	if (!isPagesResponseStageProps(props)) return new Response("Invalid vinext Pages response stage", { status: 400 });
	if (props.buildId !== pagesEntry.buildId) return new Response("Vinext Pages response stage deployment mismatch", { status: 409 });
	if (props.requestHost !== new URL(request.url).host) return new Response("Invalid vinext Pages response stage", { status: 400 });
	await pagesEntry.__ensureInstrumentation?.(platformCtx);
	registerConfiguredImageOptimizer(env);
	const renderHeaders = new Headers(stagedHeaders ?? props.stagedHeaders ?? []);
	renderHeaders.delete("Content-Length");
	const initialResponseHeaders = new Headers(renderHeaders);
	if (props.stagedHeaders === null && stagedHeaders === void 0) {
		applyResponseStagePolicyHeaders(initialResponseHeaders, props.cacheability.policyHeaders);
		applyResponseStagePolicyHeaders(renderHeaders, props.cacheability.policyHeaders);
	}
	let ctx = createWorkerRevalidationContext(platformCtx, (internalRequest) => {
		if (!dispatchRequestStage) throw new Error("Pages response stage requires a request-stage dispatcher");
		return dispatchRequestStage(internalRequest);
	}, "node");
	if (props.kind === "pages-prerender-discovery") ctx = {
		...ctx,
		isPrerenderPathDiscovery: true
	};
	else if (props.kind === "pages-page" && dispatchOptions.regeneratesStoredEntry === true) ctx = {
		...ctx,
		isStoredEntryRegeneration: true
	};
	let runtimeDataKind;
	const runtimeDataKindIsRequestTime = () => {
		if (props.kind !== "pages-page") return false;
		runtimeDataKind ??= pagesEntry.getRuntimePageDataKind(props.resolvedUrl, request);
		return runtimeDataKind === "server" || runtimeDataKind === "initial";
	};
	const render = async (cacheabilityContext) => {
		if (props.kind === "pages-prerender-discovery") {
			const readinessResponse = createWorkerPrerenderReadinessResponse(cacheabilityContext, request);
			if (readinessResponse) return await validateCdnRequest(request) ?? readinessResponse;
			const { handleAppPrerenderEndpoint } = await import("./app-prerender-endpoints.js");
			return await runWithExecutionContext(cacheabilityContext, () => handleAppPrerenderEndpoint(request, {
				isPrerenderEnabled: () => true,
				loadPagesRoutes: async () => pagesEntry.pageRoutes,
				pathname: new URL(request.url).pathname,
				staticParamsMap: {}
			})) ?? new Response("This page could not be found", { status: 404 });
		}
		if (props.kind === "pages-api") {
			if (typeof pagesEntry.handleApiRoute !== "function") return new Response("This page could not be found", { status: 404 });
			return runWithExecutionContext(cacheabilityContext, () => {
				beginRouteCacheability("pages-api", props.cacheability.resolvedRoutePathname);
				return pagesEntry.handleApiRoute(request, props.apiUrl, cacheabilityContext, new URL(request.url).origin, cacheabilityContext.hostRuntime ?? "node", initialResponseHeaders);
			});
		}
		if (typeof pagesEntry.renderPage !== "function") return new Response("This page could not be found", { status: 404 });
		if (props.sharedAcrossHosts && runtimeDataKindIsRequestTime()) runWithExecutionContext(cacheabilityContext, () => markRouteCacheabilityDynamic("getInitialProps render shares a cache entry across hosts"));
		return stripStreamedHtmlContentLength(await pagesEntry.renderPage(request, props.resolvedUrl, null, cacheabilityContext, renderHeaders, props.renderOptions ?? void 0, initialResponseHeaders));
	};
	const handle = async (cacheabilityContext) => stripInheritedResponseStageCookies(await render(cacheabilityContext), renderHeaders);
	const response = await withResponseStageCacheability({
		buildId: pagesEntry.buildId,
		cache: props.kind === "pages-prerender-discovery" ? "bypass" : dispatchOptions.cache,
		context: ctx,
		policyHeaders: props.cacheability.policyHeaders,
		policyHeadersAppliedBeforeRender: true,
		probeMode: props.cacheability.probeMode,
		rawManifest: __cacheabilityManifest,
		registerCacheAdapters: () => registerConfiguredCacheAdapters(env),
		request,
		representation: props.cacheability.representation,
		resolvedRoutePathname: props.cacheability.resolvedRoutePathname
	}, handle);
	if (props.kind !== "pages-page") return response;
	const headers = new Headers(response.headers);
	headers.set(PAGES_RESPONSE_STAGE_POLICY_OWNER_HEADER, runtimeDataKindIsRequestTime() ? "request-time" : "static");
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
}
function handleResponseStage(request, env, ctx, props, dispatchRequestStage, options) {
	return renderPagesResponse(request, env, ctx, props, void 0, dispatchRequestStage, options);
}
//#endregion
export { handleResponseStage, renderPagesResponse };
