import { isRenderDynamicLatched } from "../shims/internal/headers-state.js";
import "../shims/headers.js";
import { readStreamAsText } from "../utils/text-stream.js";
import { buildAppPageFontLinkHeader, resolveAppPageShellSpecialError, resolveAppPageSpecialErrorStoredHeaders } from "./app-page-execution.js";
import { buildAppPageLinkHeader, isAppSsrRenderResult } from "./app-page-stream.js";
//#region src/server/app-page-rsc-render-status.ts
const PAGE_STATUS = { kind: "page" };
/**
* Resolve an RSC-only render's status once its Flight payload is complete.
* Flight can't tell whether a special error sits inside a Suspense boundary, so
* a render that threw one renders the document's shell from the same payload,
* as Next.js's static generation renders HTML beside RSC. Its server
* components don't run again. A render without a special error is a 200.
*
* With `document`, every render renders its document from the payload, as
* Next.js keeps a page's document and RSC payload in one entry.
*/
function createAppPageRscRenderStatusResolver(options) {
	let status;
	return () => status ??= resolveAppPageRscRenderStatus(options);
}
async function resolveAppPageRscRenderStatus(options) {
	const deadlineAt = options.document?.deadlineAt;
	if (deadlineAt === void 0) return renderAppPageRscRenderStatus(options);
	const expired = new AbortController();
	const remaining = deadlineAt - Date.now();
	const timer = remaining > 0 ? setTimeout(() => expired.abort(), remaining) : void 0;
	if (timer === void 0) expired.abort();
	try {
		return await unlessExpired(renderAppPageRscRenderStatus(options, expired.signal), expired.signal, () => {}) ?? expiredDocumentStatus(options);
	} finally {
		clearTimeout(timer);
	}
}
/** Settle with `promise`, or with `null` once `signal` aborts. */
function unlessExpired(promise, signal, discard) {
	if (!signal) return promise;
	if (signal.aborted) {
		promise.then(discard, () => {});
		return Promise.resolve(null);
	}
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			promise.then(discard, () => {});
			resolve(null);
		};
		signal.addEventListener("abort", onAbort, { once: true });
		promise.then((value) => {
			signal.removeEventListener("abort", onAbort);
			if (signal.aborted) discard(value);
			else resolve(value);
		}, (error) => {
			signal.removeEventListener("abort", onAbort);
			reject(error);
		});
	});
}
/** Read the document, or cancel it and settle with `null` once `signal` aborts. */
async function readDocumentHtml(stream, signal) {
	if (!signal) return readStreamAsText(stream);
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	const chunks = [];
	for (;;) {
		const result = await unlessExpired(reader.read(), signal, () => {});
		if (result === null) {
			reader.cancel().catch(() => {});
			return null;
		}
		if (result.done) break;
		chunks.push(decoder.decode(result.value, { stream: true }));
	}
	chunks.push(decoder.decode());
	return chunks.join("");
}
/**
* A document given up at its deadline isn't stored. A render without a
* special error is still a 200, but one with a special error needs its shell.
*/
function expiredDocumentStatus(options) {
	return options.getCapturedSpecialError() === null ? PAGE_STATUS : { kind: "unstorable" };
}
async function renderAppPageRscRenderStatus(options, signal) {
	const rscData = await options.capturedRscData;
	const documentOptions = options.document;
	if (!documentOptions && options.getCapturedSpecialError() === null) return PAGE_STATUS;
	const ssrHandler = await options.loadSsrHandler();
	if (signal?.aborted) return expiredDocumentStatus(options);
	const fontData = documentOptions?.getFontData() ?? {
		links: [],
		preloads: [],
		styles: []
	};
	const clientTraceMetadataMarker = documentOptions?.clientTraceMetadata && documentOptions.clientTraceMetadata.length > 0 ? crypto.randomUUID() : void 0;
	let rendered;
	try {
		rendered = await unlessExpired(ssrHandler.handleSsr(new Response(rscData).body, options.navigationContext, fontData, {
			basePath: options.basePath,
			isForceStatic: options.isForceStatic,
			preloadRoutePattern: options.routePattern,
			rootParams: options.rootParams,
			...documentOptions ? {
				clientTraceMetadata: documentOptions.clientTraceMetadata,
				clientTraceMetadataMarker,
				getInitialNavigationCacheMetadata: documentOptions.getInitialNavigationCacheMetadata,
				isCacheCandidate: true,
				mirrorNextFlight: documentOptions.mirrorNextFlight,
				onSsrError: documentOptions.onSsrError,
				reactMaxHeadersLength: documentOptions.reactMaxHeadersLength,
				signal
			} : {
				isStaticGeneration: true,
				onSsrError: () => void 0
			}
		}), signal, (late) => {
			(isAppSsrRenderResult(late) ? late.htmlStream : late).cancel().catch(() => {});
		});
	} catch (error) {
		const specialError = resolveAppPageShellSpecialError(error, options.getCapturedSpecialErrors(error));
		if (!specialError || specialError.fromMetadata === true) return { kind: "unstorable" };
		const headers = resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath);
		return {
			kind: "special-error",
			status: specialError.statusCode,
			...headers ? { headers } : {}
		};
	}
	if (rendered === null) return expiredDocumentStatus(options);
	const htmlStream = isAppSsrRenderResult(rendered) ? rendered.htmlStream : rendered;
	if (!documentOptions) {
		htmlStream.cancel().catch(() => {});
		return PAGE_STATUS;
	}
	let html;
	try {
		html = await readDocumentHtml(htmlStream, signal);
	} catch {
		return PAGE_STATUS;
	}
	if (html === null) return expiredDocumentStatus(options);
	if (isRenderDynamicLatched()) return PAGE_STATUS;
	const linkHeader = buildAppPageLinkHeader(isAppSsrRenderResult(rendered) ? rendered.linkHeader : void 0, buildAppPageFontLinkHeader(fontData.preloads), documentOptions.reactMaxHeadersLength);
	if (clientTraceMetadataMarker) {
		const { stripClientTraceMetadataBlock } = await import("./client-trace-metadata.js");
		html = stripClientTraceMetadataBlock(html, clientTraceMetadataMarker);
	}
	return {
		kind: "page",
		document: {
			html,
			...linkHeader ? { linkHeader } : {}
		}
	};
}
/**
* The status Next.js sends an RSC request for a render with this status. Its
* payload carries a redirect, so a redirect is a 200 with its `location`.
*/
function resolveAppPageRscResponseStatus(status) {
	return status >= 300 && status < 400 ? 200 : status;
}
//#endregion
export { createAppPageRscRenderStatusResolver, resolveAppPageRscResponseStatus };
