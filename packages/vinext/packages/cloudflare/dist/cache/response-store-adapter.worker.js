import { isCanonicalAppPage } from "./app-page-parts.js";
import { SHARED_RESPONSE_STAGE_HEADER, finalizeGatewayResponse } from "./browser-cache-policy.js";
import { captureResponseStoreDataRegeneration, runWithResponseStoreInvocation, setResponseStore, trackResponseStoreRegenerationWork } from "./response-store-data.runtime.js";
import { NEXTJS_DEPLOYMENT_ID_HEADER, VINEXT_PARAMS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, VINEXT_RSC_COMPLETION_METADATA_HEADER, VINEXT_SPECIAL_ERROR_STATUS_HEADER, VINEXT_STALE_TIME_PENDING_HEADER } from "vinext/internal/server/headers";
import { VINEXT_RSC_BUILD_ID_HEADER, VINEXT_RSC_COMPATIBILITY_ID_HEADER, VINEXT_RSC_CONTENT_TYPE, VINEXT_RSC_VARY_HEADER as VINEXT_RSC_VARY_HEADER$1, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader, createCanonicalRscRequestHeaders, createCanonicalRscRequestUrl, stripRscCacheBustingSearchParam } from "vinext/internal/server/app-rsc-cache-busting";
import { hasSharedCacheCredentials, isNonCacheableCacheControl } from "vinext/shims/cdn-cache";
import { loadVinextRequestStage } from "vinext/server/request-stage";
import { loadVinextResponseStage } from "vinext/server/response-stage";
import { traceCachedResponseStart } from "vinext/internal/server/response-start-tracing";
import { isPageNotModified } from "vinext/internal/server/http-conditional";
//#region src/cache/response-store-adapter.worker.ts
const ROUTE_REVALIDATOR_ID = "vinext:response";
/** Leads the revalidator args of a page part whose render stores both parts. */
const PAGE_PARTS_REVALIDATOR_ARG = "vinext:page-parts";
const RESPONSE_STORE_KEY_PARAM = "__workers_response_store";
const AGE_BASIS_HEADER = "X-Workers-Response-Store-Age-Basis";
const WARMUP_USER_AGENT = "vinext-cloudflare-cdn-warm";
const REPLAY_REQUEST_HEADERS = VINEXT_RSC_VARY_HEADER$1.split(",").map((name) => name.trim().toLowerCase());
const CACHE_REQUEST_VARY_HEADERS = REPLAY_REQUEST_HEADERS.map((name) => [name, "vinext-keyed"]);
function stageContext(ctx, env) {
	const assets = Reflect.get(env, "ASSETS");
	return Object.assign(Object.create(Object.getPrototypeOf(ctx)), ctx, {
		...assets && typeof assets === "object" && typeof Reflect.get(assets, "fetch") === "function" ? { assets } : {},
		...ctx.exports ? { exports: ctx.exports } : {},
		hostRuntime: "worker",
		passThroughOnException: () => ctx.passThroughOnException(),
		...ctx.props === void 0 ? {} : { props: ctx.props },
		waitUntil: (promise) => {
			trackResponseStoreRegenerationWork(promise);
			ctx.waitUntil(promise);
		}
	});
}
function safeProps(props) {
	const copy = JSON.parse(JSON.stringify(props));
	if (copy && typeof copy === "object") {
		if ("draftModeCookie" in copy) copy.draftModeCookie = null;
		if ("middlewareCookieOverlay" in copy) copy.middlewareCookieOverlay = null;
	}
	return copy;
}
function replayHeaders(request) {
	return REPLAY_REQUEST_HEADERS.flatMap((name) => {
		const value = request.headers.get(name);
		return value === null ? [] : [[name, value]];
	});
}
function isReplayableInvocation(request, props) {
	const method = request.method.toUpperCase();
	if (method !== "GET" && method !== "HEAD") return false;
	if (hasSharedCacheCredentials(request.headers)) return false;
	return !(props && typeof props === "object" && ["draftModeCookie", "middlewareCookieOverlay"].some((name) => name in props && Reflect.get(props, name) !== null));
}
function prepareInvocation(request, props) {
	return {
		props: safeProps(props),
		request: {
			headers: replayHeaders(request),
			method: request.method,
			url: request.url
		}
	};
}
function serializeInvocation(request, props) {
	return JSON.stringify(prepareInvocation(request, props));
}
function serializeDispatchInvocation(invocation) {
	return JSON.stringify({
		...invocation,
		request: {
			...invocation.request,
			headers: [...invocation.request.headers, ["host", new URL(invocation.request.url).host]]
		}
	});
}
function parseInvocation(value) {
	if (typeof value !== "string") throw new TypeError("Invalid vinext response-store invocation");
	const invocation = JSON.parse(value);
	if (!invocation || typeof invocation !== "object" || !invocation.request || typeof invocation.request.url !== "string" || typeof invocation.request.method !== "string" || !Array.isArray(invocation.request.headers)) throw new TypeError("Invalid vinext response-store invocation");
	return invocation;
}
function restoreRequest(invocation) {
	return new Request(invocation.request.url, {
		headers: invocation.request.headers,
		method: invocation.request.method
	});
}
async function invokeRequestStage(request, env, ctx) {
	const { handleRequestStage } = await loadVinextRequestStage();
	return handleRequestStage(request, env, stageContext(ctx, env), (request, props, options) => invokeResponseStage(request, props, env, ctx, { cache: options.cache }));
}
async function invokeResponseStage(request, props, env, ctx, stageOptions, capture, invocation) {
	const context = stageContext(ctx, env);
	const dispatchRequestStage = (request) => invokeRequestStage(request, env, ctx);
	const { handleResponseStage } = await loadVinextResponseStage();
	const storedInvocation = invocation ?? {
		replayable: isReplayableInvocation(request, props),
		serialized: serializeInvocation(request, props)
	};
	return runWithResponseStoreInvocation(storedInvocation.serialized, storedInvocation.replayable, () => handleResponseStage(request, env, context, props, dispatchRequestStage, stageOptions), capture);
}
function createVinextResponseStoreOptions(configuration) {
	const locationHint = configuration?.locationHint;
	if (locationHint !== void 0 && typeof locationHint !== "string") throw new TypeError("Workers Response Store locationHint must be a string");
	const shards = configuration?.shards;
	if (shards !== void 0 && typeof shards !== "number") throw new TypeError("Workers Response Store shards must be a number");
	return {
		...locationHint === void 0 ? {} : { locationHint },
		...shards === void 0 ? {} : { shards },
		async regenerate(input, { env, ctx }) {
			if (input.id === ROUTE_REVALIDATOR_ID) {
				const invocation = parseInvocation(input.args.at(-1));
				const request = restoreRequest(invocation);
				const otherPart = input.args.length > 1 && input.args[0] === PAGE_PARTS_REVALIDATOR_ARG ? otherPagePart(request, invocation.props) : void 0;
				const capture = otherPagePartCapture(otherPart);
				const response = await invokeResponseStage(request, invocation.props, env, ctx, {
					cache: "shared",
					regeneratesStoredEntry: true,
					renderWholeDocument: true
				}, capture);
				if (!isCacheable(response, request)) {
					await response.body?.cancel().catch(() => {});
					capture.rscData?.catch(() => {});
					throw new Error("Vinext response-stage regeneration was not cacheable");
				}
				const stored = withoutRequestScopedHeaders(response, invocation.props);
				try {
					await putOtherPagePart(otherPart, capture, stored);
				} catch (error) {
					console.error(JSON.stringify({
						message: "Vinext response-store regeneration failed to store the page's other part",
						error: error instanceof Error ? error.message : String(error)
					}));
				}
				return stored;
			}
			if (input.id === "vinext:cache-function" && typeof input.args[0] === "string" && typeof input.args[1] === "string") {
				const invocation = JSON.parse(input.args[1]);
				if (!invocation || typeof invocation.referenceId !== "string" || typeof invocation.encryptedArgs !== "string" || !invocation.rootParams || typeof invocation.rootParams !== "object" || !Array.isArray(invocation.softTags)) throw new TypeError("Invalid vinext cache function invocation");
				return captureResponseStoreDataRegeneration(input.args[0], async () => {
					const responseStage = await loadVinextResponseStage();
					if (!responseStage.invokeCacheFunction) throw new Error("The vinext response stage cannot invoke cache functions");
					await responseStage.invokeCacheFunction(invocation, env, stageContext(ctx, env), (request) => invokeRequestStage(request, env, ctx));
				});
			}
			if (input.id === "vinext:data" && typeof input.args[0] === "string") {
				const invocation = parseInvocation(input.args.at(-1));
				return captureResponseStoreDataRegeneration(input.args[0], async () => {
					await (await invokeResponseStage(restoreRequest(invocation), invocation.props, env, ctx, { cache: "bypass" })).body?.pipeTo(new WritableStream());
				});
			}
			throw new Error(`Unknown vinext response-store revalidator ${input.id}`);
		}
	};
}
async function cacheRequest(invocation) {
	const identity = JSON.stringify([
		invocation.request.method,
		invocation.request.url,
		invocation.props,
		invocation.request.headers
	]);
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
	const url = new URL(invocation.request.url);
	url.searchParams.set(RESPONSE_STORE_KEY_PARAM, `v1.${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`);
	return new Request(url, {
		headers: CACHE_REQUEST_VARY_HEADERS,
		method: "GET",
		redirect: "manual"
	});
}
/**
* The request stage recomposes the routed params and path on every App page
* RSC response, HITs included, so such an entry shared across queries must not
* carry the values of the request that filled it. Every other response kind
* (route handlers, metadata routes, HTML, Pages) keeps its headers as rendered.
* Under an interception context the params stay: an intercepted response's
* include its target's, which the request stage doesn't match, and the key
* holds the context.
*/
function withoutRequestScopedHeaders(response, responseStageProps) {
	if (responseStageProps === null || typeof responseStageProps !== "object" || Reflect.get(responseStageProps, "kind") !== "app-page" || Reflect.get(responseStageProps, "isRscRequest") !== true) return response;
	const headers = new Headers(response.headers);
	if (Reflect.get(responseStageProps, "interceptionContext") == null) headers.delete(VINEXT_PARAMS_HEADER);
	headers.delete(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER);
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* The revalidator of a page part. One whose render stores the page's other
* part says so, as a public config policy's full-URL entry stores its own.
*/
function routeRevalidator(serializedInvocation, storesOtherPart) {
	return {
		id: ROUTE_REVALIDATOR_ID,
		args: storesOtherPart ? [PAGE_PARTS_REVALIDATOR_ARG, serializedInvocation] : [serializedInvocation]
	};
}
/** The invocation an RSC navigation to an HTML invocation's page stores under. */
function rscPartInvocation(htmlRequest, htmlProps) {
	return prepareInvocation(new Request(new URL(createCanonicalRscRequestUrl(htmlRequest.url), htmlRequest.url), { headers: createCanonicalRscRequestHeaders() }), {
		...htmlProps,
		isRscRequest: true,
		renderMode: "navigation"
	});
}
/** The invocation an HTML request for an RSC invocation's page stores under. */
function documentPartInvocation(rscRequest, rscProps) {
	const url = new URL(rscRequest.url);
	stripRscCacheBustingSearchParam(url);
	return prepareInvocation(new Request(url), {
		...rscProps,
		isRscRequest: false
	});
}
/**
* The page's RSC payload an HTML render produced, with its document's headers
* and status.
*/
function rscPartResponse(htmlResponse, rscData) {
	const headers = new Headers(htmlResponse.headers);
	headers.delete("Content-Length");
	headers.delete("Link");
	headers.delete("X-Vinext-Response-Store-Replayable");
	headers.delete(VINEXT_PARAMS_HEADER);
	headers.delete(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER);
	headers.set("Content-Type", VINEXT_RSC_CONTENT_TYPE);
	headers.set("Vary", VINEXT_RSC_VARY_HEADER$1);
	applyRscCompatibilityIdHeader(headers);
	applyRscDeploymentIdHeader(headers);
	if (isStoredErrorStatus(htmlResponse.status)) headers.set(VINEXT_SPECIAL_ERROR_STATUS_HEADER, String(htmlResponse.status));
	return new Response(rscData, {
		headers,
		status: htmlResponse.status >= 300 && htmlResponse.status < 400 ? 200 : htmlResponse.status
	});
}
/**
* The page's document an RSC render produced, with the headers an HTML request
* for the page stores: the RSC response's, without the payload's own.
*/
function documentPartResponse(rscResponse, document) {
	const headers = new Headers(rscResponse.headers);
	for (const name of [
		"Content-Length",
		NEXTJS_DEPLOYMENT_ID_HEADER,
		VINEXT_RSC_BUILD_ID_HEADER,
		VINEXT_RSC_COMPATIBILITY_ID_HEADER,
		VINEXT_RSC_COMPLETION_METADATA_HEADER,
		VINEXT_STALE_TIME_PENDING_HEADER
	]) headers.delete(name);
	headers.set("Content-Type", "text/html; charset=utf-8");
	if (document.linkHeader) headers.append("Link", document.linkHeader);
	return new Response(document.html, {
		headers,
		status: rscResponse.status
	});
}
/**
* The other part of the page a canonical App page render stores. Next.js
* keeps a page's document and RSC payload in one entry, so a render that
* stores one part also stores the other, under the key a request for that
* part reads. A variant has no other part.
*/
function otherPagePart(identityRequest, identityProps) {
	if (isCanonicalAppPage(identityProps, false)) return {
		invocation: rscPartInvocation(identityRequest, identityProps),
		kind: "rsc"
	};
	if (isCanonicalAppPage(identityProps, true)) return {
		invocation: documentPartInvocation(identityRequest, identityProps),
		kind: "document"
	};
}
/** What a render captures for the other part of its page. */
function otherPagePartCapture(part) {
	if (part?.kind === "rsc") return { captureRscData: true };
	if (part?.kind === "document") return { captureDocument: true };
	return {};
}
/**
* Store the other part of the page from the render that stores this one.
* Admission settles the document before it completes the response. A miss
* stores it first, so a failed write leaves the render's own part missing too
* and the next miss retries both. A regeneration's other part stays stale
* when it fails, so the next read of that part regenerates it. Concurrent
* misses coalesce each key on its own, so their parts can come from different
* renders of the page.
*/
async function putOtherPagePart(part, capture, stored) {
	let response;
	if (part?.kind === "rsc" && capture.rscData) response = rscPartResponse(stored, await capture.rscData);
	else if (part?.kind === "document" && capture.document) response = documentPartResponse(stored, capture.document);
	else return;
	if (!(await responseStore.put(await cacheRequest(part.invocation), response, {
		coalesce: true,
		revalidator: routeRevalidator(JSON.stringify(part.invocation), true)
	})).backingStoreUpdated) throw new Error(`Vinext response-store did not publish the App page ${part.kind} part`);
}
function isStoredErrorStatus(status) {
	return status === 401 || status === 403 || status === 404;
}
function isCacheable(response, request) {
	const policy = response.headers.get("Cloudflare-CDN-Cache-Control") ?? response.headers.get("CDN-Cache-Control") ?? response.headers.get("Cache-Control");
	return response.status >= 200 && response.status !== 304 && !(response.status === 206 && request.headers.has("Range")) && (response.status < 400 || isStoredErrorStatus(response.status)) && policy !== null && !isNonCacheableCacheControl(policy);
}
/**
* A page's 304 headers. Next.js sends the 304 before it sets the payload's
* headers, so it carries no representation or body framing headers.
*/
function notModifiedHeaders(source) {
	const headers = new Headers(source);
	for (const name of [
		"Content-Encoding",
		"Content-Length",
		"Content-Type",
		"Transfer-Encoding"
	]) headers.delete(name);
	return headers;
}
/** Send the 304 for a page whose ETag matched the request's If-None-Match. */
function notModifiedResponse(response) {
	response.body?.cancel().catch(() => {});
	return new Response(null, {
		headers: notModifiedHeaders(response.headers),
		status: 304
	});
}
/**
* Whether Next.js sends this stored response through `sendRenderResult`, which
* answers a conditional request by the page's ETag. It sends every App page
* that way. A Pages redirect, and a Pages data request's notFound, are sent
* without an ETag, as is a route handler's response. A Pages API response is
* never stored.
*/
function answersConditionalRequest(responseStageProps, status) {
	if (responseStageProps === null || typeof responseStageProps !== "object") return false;
	const kind = Reflect.get(responseStageProps, "kind");
	if (kind === "app-page" || kind === "app-not-found") return true;
	let isDataRequest;
	if (kind === "hybrid-pages") {
		if (Reflect.get(responseStageProps, "resourceKind") !== "page") return false;
		isDataRequest = Reflect.get(responseStageProps, "isDataRequest") === true;
	} else if (kind === "pages-page") {
		const renderOptions = Reflect.get(responseStageProps, "renderOptions");
		isDataRequest = renderOptions !== null && typeof renderOptions === "object" && Reflect.get(renderOptions, "isDataReq") === true;
	} else return false;
	return status >= 200 && status < 300 || status === 404 && !isDataRequest;
}
/** Answer a stored page's conditional request as Next.js does for a cached page. */
function storedForRequest(stored, request, responseStageProps) {
	const etag = stored.headers.get("ETag");
	return etag && answersConditionalRequest(responseStageProps, stored.status) && isPageNotModified({
		cacheControl: request.headers.get("Cache-Control") ?? void 0,
		ifModifiedSince: request.headers.get("If-Modified-Since") ?? void 0,
		ifNoneMatch: request.headers.get("If-None-Match") ?? void 0
	}, etag) ? notModifiedResponse(stored) : stored;
}
async function readStoredResponse(key) {
	try {
		const response = await responseStore.fetch(key);
		const storeStatus = response.headers.get("X-Workers-Response-Store");
		if (response.status >= 200 && response.status < 400 || isStoredErrorStatus(response.status) && (storeStatus === "BLOB-FRESH" || storeStatus === "BLOB-STALE")) return response;
		response.body?.cancel().catch(() => {});
		if (response.status === 404 && storeStatus === "MISS") return null;
		throw new Error(`Workers Response Store returned ${response.status}`);
	} catch (error) {
		console.error(JSON.stringify({
			message: "Vinext response-store response lookup failed; treating as a cache miss",
			error: error instanceof Error ? error.message : String(error)
		}));
		return null;
	}
}
function publicResponse(response, cacheStatus, responseStageProps, pendingAdmission = false) {
	const headers = new Headers(response.headers);
	const publicCacheStatus = cacheStatus === "HIT" && headers.get("CF-Cache-Status") === "UPDATING" ? "UPDATING" : cacheStatus;
	const ageBasis = /^(\d+):(\d+)$/.exec(headers.get(AGE_BASIS_HEADER) ?? "");
	if (cacheStatus === "HIT" && ageBasis) {
		const elapsed = (BigInt(Date.now()) - BigInt(ageBasis[1])) / 1000n;
		headers.set("Age", String(BigInt(ageBasis[2]) + (elapsed > 0n ? elapsed : 0n)));
	}
	for (const name of [
		"Cache-Tag",
		"CDN-Cache-Control",
		"CF-Cache-Status",
		"Cloudflare-CDN-Cache-Control",
		"X-Workers-Response-Store",
		AGE_BASIS_HEADER,
		"X-Workers-Response-Store-Binding-Invocation",
		"X-Workers-Response-Store-Revision"
	]) headers.delete(name);
	if (publicCacheStatus) {
		headers.set("X-Nextjs-Cache", publicCacheStatus);
		headers.set("X-Vinext-Cache", publicCacheStatus);
	}
	const cacheControl = headers.get("Cache-Control");
	if (pendingAdmission && (!cacheControl || !isNonCacheableCacheControl(cacheControl, "browser"))) headers.set("Cache-Control", "no-store, must-revalidate");
	return traceCachedResponseStart(new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}), publicCacheStatus ?? null, responseStageProps);
}
let responseStore;
function createVinextResponseStoreHandler(store) {
	responseStore = store;
	setResponseStore(store);
	return handler;
}
const handler = { async fetch(request, env, ctx) {
	const context = stageContext(ctx, env);
	const dispatchResponseStage = async (stageRequest, props, options) => {
		if (options.cache === "bypass" || stageRequest.method !== "GET" && stageRequest.method !== "HEAD") return publicResponse(await invokeResponseStage(stageRequest, props, env, ctx, { cache: "bypass" }), "BYPASS", props);
		const identityRequest = options.cacheIdentity?.request ?? stageRequest;
		const identityProps = options.cacheIdentity?.props ?? props;
		const isWarmup = request.headers.get("user-agent") === WARMUP_USER_AGENT;
		const otherPart = isWarmup || options.cacheIdentity?.queryFree ? otherPagePart(identityRequest, identityProps) : void 0;
		const rscKey = isWarmup && otherPart?.kind === "rsc" ? await cacheRequest(otherPart.invocation) : void 0;
		const invocation = prepareInvocation(identityRequest, identityProps);
		const key = await cacheRequest(invocation);
		const stored = await readStoredResponse(key);
		if (stored) {
			if (!rscKey) return publicResponse(storedForRequest(stored, stageRequest, props), "HIT", props);
			const storedRsc = await readStoredResponse(rscKey);
			if (storedRsc) {
				storedRsc.body?.cancel().catch(() => {});
				return publicResponse(storedForRequest(stored, stageRequest, props), "HIT", props);
			}
			stored.body?.cancel().catch(() => {});
		}
		const capture = {
			...isWarmup ? {} : { streamResponse: true },
			...otherPagePartCapture(otherPart)
		};
		const serializedInvocation = JSON.stringify(invocation);
		const revalidatorInvocation = !options.cacheIdentity ? serializeDispatchInvocation(invocation) : options.cacheIdentity.regenerateFromDispatch ? serializeDispatchInvocation(prepareInvocation(stageRequest, props)) : serializedInvocation;
		const rendered = await invokeResponseStage(stageRequest, props, env, ctx, isWarmup ? {
			cache: "shared",
			renderWholeDocument: true
		} : { cache: "shared" }, capture, {
			replayable: isReplayableInvocation(stageRequest, props),
			serialized: options.cacheIdentity ? serializeInvocation(stageRequest, props) : serializedInvocation
		});
		const foreground = (response) => capture.notModified ? notModifiedResponse(response) : response;
		if (capture.admittedResponse) {
			ctx.waitUntil(capture.admittedResponse.then(async (admitted) => {
				if (!isCacheable(admitted, stageRequest)) {
					await admitted.body?.cancel().catch(() => {});
					capture.rscData?.catch(() => {});
					return;
				}
				const stored = withoutRequestScopedHeaders(admitted, props);
				try {
					await putOtherPagePart(otherPart, capture, stored);
				} catch (error) {
					await stored.body?.cancel().catch(() => {});
					throw error;
				}
				await responseStore.put(key, stored, {
					coalesce: true,
					revalidator: routeRevalidator(revalidatorInvocation, otherPart !== void 0)
				});
			}).catch((error) => {
				console.error(JSON.stringify({
					message: "Vinext response-store admission failed",
					error: error instanceof Error ? error.message : String(error)
				}));
			}));
			if (!capture.notModified) return publicResponse(rendered, "MISS", props, true);
			const notModified = notModifiedResponse(rendered);
			const admitted = await capture.admittedResponse.catch(() => null);
			return admitted ? publicResponse(new Response(null, {
				headers: notModifiedHeaders(admitted.headers),
				status: 304
			}), "MISS", props) : publicResponse(notModified, "MISS", props, true);
		}
		if (!isCacheable(rendered, stageRequest)) {
			capture.rscData?.catch(() => {});
			return publicResponse(foreground(rendered), "BYPASS", props);
		}
		if (rscKey && !capture.rscData) {
			await rendered.body?.cancel();
			throw new Error("Vinext response-store warmup did not capture the App page RSC payload");
		}
		const [foregroundBody, cacheBody] = rendered.body ? rendered.body.tee() : [null, null];
		const cacheResponse = withoutRequestScopedHeaders(new Response(cacheBody, rendered), props);
		try {
			await putOtherPagePart(otherPart, capture, cacheResponse);
			await responseStore.put(key, cacheResponse, {
				coalesce: true,
				revalidator: routeRevalidator(revalidatorInvocation, otherPart !== void 0)
			});
		} catch (error) {
			if (isWarmup) throw error;
			cacheResponse.body?.cancel().catch(() => {});
			console.error(JSON.stringify({
				message: "Vinext response-store response fill failed; serving the rendered response",
				error: error instanceof Error ? error.message : String(error)
			}));
		}
		return publicResponse(foreground(new Response(foregroundBody, rendered)), "MISS", props);
	};
	const { handleRequestStage } = await loadVinextRequestStage();
	const sharedResponses = /* @__PURE__ */ new Map();
	const dispatch = async (stageRequest, props, options) => {
		const response = await dispatchResponseStage(stageRequest, props, options);
		if (options.cache !== "shared") return response;
		const headers = new Headers(response.headers);
		const token = crypto.randomUUID();
		headers.set(SHARED_RESPONSE_STAGE_HEADER, token);
		sharedResponses.set(token, { headers: new Headers(headers) });
		return new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
	};
	return finalizeGatewayResponse(await handleRequestStage(request, env, context, dispatch), sharedResponses, "X-Vinext-Cache");
} };
//#endregion
export { createVinextResponseStoreHandler, createVinextResponseStoreOptions };
