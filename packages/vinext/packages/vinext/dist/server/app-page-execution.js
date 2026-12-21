import { VINEXT_RSC_REDIRECT_HEADER, VINEXT_RSC_REDIRECT_TYPE_HEADER } from "./headers.js";
import { copyLinkHeaderProvenance, getFrameworkLinkHeader, markFrameworkLinkHeaders } from "./app-response-header-provenance.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CONTENT_TYPE, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader, createRscRedirectLocation, toPathAbsolutePathname } from "./app-rsc-cache-busting.js";
import { isHTTPAccessFallbackError, isThrownNavigationError } from "../shims/navigation-errors.js";
import { applyEdgeRuntimeHeader } from "./app-page-response.js";
import { parseNextHttpErrorDigest, parseNextRedirectDigest } from "./next-error-digest.js";
import { renderSsrErrorMetaTags } from "./app-ssr-error-meta.js";
import { formatNextRedirectDigest } from "./app-rsc-redirect-flight.js";
//#region src/server/app-page-execution.ts
/**
* Marker we tag onto a thrown redirect/notFound error when it originates from
* `generateMetadata()` (vs. a server component itself). Metadata resolution is
* suspended/streamed in Next.js, so a redirect from metadata is not emitted as
* a plain HTTP-level 307. Instead the transport depends on the request:
*   - RSC navigation requests (`Rsc: 1`) ride inside the flight payload with a
*     200 status; the client router decodes the redirect digest.
*   - Streaming-capable document requests get a 200 HTML response carrying a
*     refresh meta tag (the streamed document can't switch to a 307 after the
*     head has flushed).
*   - html-limited bots (which Next.js serves a blocking, non-streamed
*     response) get the HTTP-level 307.
* Page-level redirect()s, by contrast, still produce a 307 for SSR document
* requests.
*
* See Next.js test:
*   test/e2e/app-dir/metadata-streaming/metadata-streaming.test.ts
*/
const APP_PAGE_METADATA_ERROR_MARKER = Symbol.for("vinext.appPage.metadataError");
function tagAppPageMetadataError(error) {
	if (error && typeof error === "object") try {
		Object.defineProperty(error, APP_PAGE_METADATA_ERROR_MARKER, {
			value: true,
			enumerable: false,
			configurable: true,
			writable: false
		});
	} catch {}
	return error;
}
/**
* Marker we tag onto an error a parallel slot's page or default component
* threw, holding the index of the layout that renders the slot. Next.js
* attaches HTTP access fallback boundaries only to each segment's `children`,
* so a slot's `notFound()` is caught by the boundary above that layout, not
* by the route's deepest boundary as the page's is.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx
*/
const APP_PAGE_SLOT_ERROR_LAYOUT_INDEX = Symbol.for("vinext.appPage.slotErrorLayoutIndex");
/**
* Marker holding the id of the slot's own not-found boundary that catches the
* slot's `notFound()` on the client, when one does. The document then renders
* that boundary caught (see `resolveAppPageCaughtNotFoundBoundaries`).
*/
const APP_PAGE_SLOT_ERROR_NOT_FOUND_BOUNDARY = Symbol.for("vinext.appPage.slotErrorNotFoundBoundary");
/**
* Marker we tag onto an error the route's page component threw, so that the
* document's fallback can tell it from one a layout or a template threw,
* which no slot tag marks either.
*/
const APP_PAGE_PAGE_ERROR = Symbol.for("vinext.appPage.pageError");
/**
* Marker we tag onto an error a route layout's own component threw, holding
* that layout's index. Its boundaries wrap only its `children`, so the
* boundary above the layout catches it, as for a slot the layout renders.
*/
const APP_PAGE_LAYOUT_ERROR_LAYOUT_INDEX = Symbol.for("vinext.appPage.layoutErrorLayoutIndex");
function tagAppPageHttpAccessFallbackError(error, tags) {
	if (!isHTTPAccessFallbackError(error)) return error;
	const source = error;
	const tagged = Object.setPrototypeOf(new Error(String(Reflect.get(source, "message"))), Object.getPrototypeOf(source));
	Object.defineProperties(tagged, {
		...Object.getOwnPropertyDescriptors(source),
		stack: {
			value: Reflect.get(source, "stack"),
			configurable: true,
			writable: true
		},
		...tags
	});
	return tagged;
}
function tagAppPageSlotError(error, layoutIndex, notFoundBoundary) {
	return tagAppPageHttpAccessFallbackError(error, {
		[APP_PAGE_SLOT_ERROR_LAYOUT_INDEX]: { value: layoutIndex },
		[APP_PAGE_SLOT_ERROR_NOT_FOUND_BOUNDARY]: { value: notFoundBoundary }
	});
}
function tagAppPagePageError(error) {
	return tagAppPageHttpAccessFallbackError(error, { [APP_PAGE_PAGE_ERROR]: { value: true } });
}
function tagAppPageLayoutError(error, layoutIndex) {
	return tagAppPageHttpAccessFallbackError(error, { [APP_PAGE_LAYOUT_ERROR_LAYOUT_INDEX]: { value: layoutIndex } });
}
function isAppPagePageError(error) {
	return !!error && typeof error === "object" && Reflect.get(error, APP_PAGE_PAGE_ERROR) === true;
}
function getAppPageLayoutErrorLayoutIndex(error) {
	if (!error || typeof error !== "object") return null;
	const layoutIndex = Reflect.get(error, APP_PAGE_LAYOUT_ERROR_LAYOUT_INDEX);
	return typeof layoutIndex === "number" ? layoutIndex : null;
}
function getAppPageSlotErrorLayoutIndex(error) {
	if (!error || typeof error !== "object") return null;
	const layoutIndex = Reflect.get(error, APP_PAGE_SLOT_ERROR_LAYOUT_INDEX);
	return typeof layoutIndex === "number" ? layoutIndex : null;
}
/**
* The id of the not-found boundary that catches the route page's notFound():
* the page-level boundary, or the segment one it passes the signal up to.
*/
const APP_PAGE_NOT_FOUND_BOUNDARY_ID = "page";
function getAppPageSlotErrorNotFoundBoundary(error) {
	if (!error || typeof error !== "object") return null;
	const boundary = Reflect.get(error, APP_PAGE_SLOT_ERROR_NOT_FOUND_BOUNDARY);
	return typeof boundary === "string" ? boundary : null;
}
function getAppPageStatusText(statusCode) {
	return statusCode === 403 ? "Forbidden" : statusCode === 401 ? "Unauthorized" : "Not Found";
}
function mergeAppPageSpecialErrorHeaders(response, middlewareContext) {
	const frameworkLink = getFrameworkLinkHeader(response.headers);
	const headers = new Headers(response.headers);
	if (frameworkLink) headers.delete("link");
	mergeMiddlewareResponseHeaders(headers, middlewareContext?.headers ?? null);
	if (frameworkLink) headers.append("link", frameworkLink);
	const result = new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
	markFrameworkLinkHeaders(result.headers, frameworkLink);
	return result;
}
function resolveAppPageSpecialError(error) {
	if (!(error && typeof error === "object" && "digest" in error)) return null;
	const digest = String(error.digest);
	const fromMetadata = Reflect.get(error, APP_PAGE_METADATA_ERROR_MARKER) === true;
	const redirect = parseNextRedirectDigest(digest);
	if (redirect) return {
		kind: "redirect",
		location: redirect.url,
		statusCode: redirect.status,
		type: redirect.type === "push" ? "push" : "replace",
		...fromMetadata ? { fromMetadata: true } : {}
	};
	const httpError = parseNextHttpErrorDigest(digest);
	if (httpError) return {
		kind: "http-access-fallback",
		statusCode: httpError.status,
		...fromMetadata ? { fromMetadata: true } : {}
	};
	return null;
}
/**
* Resolve the special error that rejected an SSR shell. An error from the RSC
* render reaches the shell decoded from its Flight digest, so whether
* generateMetadata() threw it comes from the errors the RSC render threw with
* that digest. When the page threw one too, the page's decides. An error a
* client component threw during SSR is the page's, since generateMetadata()
* runs only in the RSC render. A notFound() / forbidden() / unauthorized()
* a parallel slot's page threw is caught above the layout rendering it,
* unless the slot's own not-found catches its notFound() and every other copy
* is the page's or another slot's. One a route layout threw is caught above
* that layout, and the outermost such layout wins. A copy nothing tagged,
* such as a template's or one from a component a layout or the page renders,
* marks the error unattributed.
*/
function resolveAppPageShellSpecialError(error, renderedSpecialErrors) {
	const specialError = resolveAppPageSpecialError(error);
	if (!specialError || specialError.fromMetadata === true) return specialError;
	if (isThrownNavigationError(error)) return specialError;
	if (renderedSpecialErrors.length > 0 && renderedSpecialErrors.every((rendered) => resolveAppPageSpecialError(rendered)?.fromMetadata === true)) return {
		...specialError,
		fromMetadata: true
	};
	if (specialError.kind !== "http-access-fallback") return specialError;
	const skipsSlotCaughtNotFound = specialError.statusCode === 404 && renderedSpecialErrors.every((rendered) => isAppPagePageError(rendered) || getAppPageSlotErrorLayoutIndex(rendered) !== null);
	let slotLayoutIndex = null;
	let layoutIndex = null;
	let unattributed = false;
	for (const rendered of renderedSpecialErrors) {
		const throwingLayoutIndex = getAppPageLayoutErrorLayoutIndex(rendered);
		if (throwingLayoutIndex !== null) {
			if (layoutIndex === null || throwingLayoutIndex < layoutIndex) layoutIndex = throwingLayoutIndex;
			continue;
		}
		if (skipsSlotCaughtNotFound && getAppPageSlotErrorNotFoundBoundary(rendered) !== null) continue;
		const slotOwnerIndex = getAppPageSlotErrorLayoutIndex(rendered);
		if (slotOwnerIndex !== null) {
			if (slotLayoutIndex === null || slotOwnerIndex < slotLayoutIndex) slotLayoutIndex = slotOwnerIndex;
			continue;
		}
		if (!isAppPagePageError(rendered) && resolveAppPageSpecialError(rendered)?.fromMetadata !== true) unattributed = true;
	}
	if (layoutIndex !== null && slotLayoutIndex !== null) {
		if (layoutIndex <= slotLayoutIndex) slotLayoutIndex = null;
		else layoutIndex = null;
	}
	if (slotLayoutIndex === null && layoutIndex === null && !unattributed) return specialError;
	return {
		...specialError,
		...slotLayoutIndex !== null ? { slotLayoutIndex } : {},
		...layoutIndex !== null ? { layoutIndex } : {},
		...unattributed ? { unattributed: true } : {}
	};
}
/**
* The parallel slot not-found boundaries that catch the `notFound()` that
* rejected an SSR shell, or null when any copy the RSC render threw isn't
* caught inside its slot. On the client, each slot's own not-found boundary
* catches its signal while the rest of the route renders, as in Next.js,
* which sends an empty error shell and renders them in the browser. A copy
* no slot threw is caught by the page's boundary beside them when the page
* threw it, including from a component the page renders, which nothing tags.
* One a layout or a template threw renders outside the caught boundaries, so
* the document's render from the same payload throws it again and takes the
* fallback, which keeps it above the slot's layout (see
* `resolveAppPageShellSpecialError`). Without a slot's, that fallback renders.
*/
function resolveAppPageCaughtNotFoundBoundaries(error, renderedSpecialErrors) {
	const specialError = resolveAppPageSpecialError(error);
	if (specialError?.kind !== "http-access-fallback" || specialError.statusCode !== 404) return null;
	if (isThrownNavigationError(error) || renderedSpecialErrors.length === 0) return null;
	const boundaries = /* @__PURE__ */ new Set();
	let caughtInSlot = false;
	for (const rendered of renderedSpecialErrors) {
		if (resolveAppPageSpecialError(rendered)?.fromMetadata === true) return null;
		if (getAppPageLayoutErrorLayoutIndex(rendered) !== null) return null;
		const boundary = getAppPageSlotErrorNotFoundBoundary(rendered);
		if (boundary !== null) {
			caughtInSlot = true;
			boundaries.add(boundary);
		} else if (getAppPageSlotErrorLayoutIndex(rendered) === null) boundaries.add(APP_PAGE_NOT_FOUND_BOUNDARY_ID);
		else return null;
	}
	return caughtInSlot ? Array.from(boundaries) : null;
}
/**
* Resolves a redirect() target against the request URL and prepends the
* configured basePath when the target is an app-internal absolute path.
*
* Mirrors Next.js's `addPathPrefix(getURLFromRedirectError(err), basePath)`
* in `app-render.tsx`: a `redirect("/about")` call from a page mounted at
* `/blog` (basePath) produces `Location: /blog/about`.
*
* Skips prefixing only when basePath is unset or the raw target does not start
* with `/`, matching Next.js's literal `addPathPrefix()` contract.
*/
function applyAppPageRedirectBasePath(location, basePath) {
	if (!basePath || !location.startsWith("/")) return location;
	const queryIndex = location.indexOf("?");
	const hashIndex = location.indexOf("#");
	const suffixIndex = queryIndex === -1 ? hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
	return `${basePath}${suffixIndex === -1 ? location : location.slice(0, suffixIndex)}${suffixIndex === -1 ? "" : location.slice(suffixIndex)}`;
}
/**
* The response headers stored with a page's special-error entries: a
* redirect's own `location`, not the response's, which middleware may have
* replaced for this request.
*/
function resolveAppPageSpecialErrorStoredHeaders(specialError, basePath) {
	if (specialError.kind !== "redirect") return void 0;
	return { location: applyAppPageRedirectBasePath(specialError.location, basePath) };
}
const REDIRECT_BASES = [{
	host: "a.redirect-base.vinext.invalid",
	protocol: "https:"
}, {
	host: "b.redirect-base.vinext.invalid",
	protocol: "http:"
}];
function resolveAgainstPlaceholder(location, requestUrl, placeholder) {
	const base = new URL(requestUrl);
	base.protocol = placeholder.protocol;
	base.host = placeholder.host;
	base.port = "";
	const resolved = new URL(location, base);
	return {
		relative: resolved.origin === base.origin,
		resolved
	};
}
/**
* A URL reference as the URL parser reads it, with every byte a header value
* cannot carry percent-encoded. The parser trims C0 controls and spaces and
* drops tabs and newlines; percent-decoding reverses the rest, including in a
* host, so the client resolves it as it would the raw target.
*/
function toHeaderSafeUrlReference(location) {
	return location.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").replace(/[\t\n\r]/g, "").replace(/[^\u0021-\u007e]+/g, (chars) => Array.from(new TextEncoder().encode(chars), (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`).join(""));
}
/**
* The redirect target embedded in the flight digest and its streamed
* side-channel header. An absolute target stays in the digest as `redirect()`
* received it, as in Next.js's digest, so every host that shares the cache
* entry is sent to the same place; the header carries the same reference made
* header-safe, so a protocol-relative or scheme-relative target still resolves
* against the page each client fetched. A relative target resolves against the
* request's path to a path-only form, which the client resolves against its
* own origin; a resolved pathname that begins with "//" keeps a "/." prefix
* so that form stays a path rather than naming another host. Resolving
* against two placeholder origins tells these apart the way the URL parser
* does, never depends on the request's origin, and cannot mistake an absolute
* target naming one placeholder for a relative one.
*/
function resolveRedirectTargets(location, requestUrl) {
	try {
		const [first, second] = REDIRECT_BASES.map((placeholder) => resolveAgainstPlaceholder(location, requestUrl, placeholder));
		if (!first.relative || !second.relative) return {
			digestUrl: location,
			headerUrl: toHeaderSafeUrlReference(location)
		};
		const { pathname, search, hash } = first.resolved;
		const target = `${toPathAbsolutePathname(pathname)}${search}${hash}`;
		return {
			digestUrl: target,
			headerUrl: target
		};
	} catch {
		return {
			digestUrl: location,
			headerUrl: toHeaderSafeUrlReference(location)
		};
	}
}
function buildMetadataRedirectHtmlResponse(options) {
	const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	mergeMiddlewareResponseHeaders(headers, options.middlewareContext?.headers ?? null);
	const pendingCookies = options.getAndClearPendingCookies?.() ?? [];
	for (const cookie of pendingCookies) headers.append("Set-Cookie", cookie);
	const errorMetaTags = renderSsrErrorMetaTags([{ digest: options.digest }]);
	return new Response(`<!DOCTYPE html><html><head>${errorMetaTags}</head><body></body></html>`, {
		headers,
		status: 200
	});
}
async function buildAppPageSpecialErrorResponse(options) {
	if (options.specialError.kind === "redirect") {
		options.clearRequestContext();
		const prefixedLocation = applyAppPageRedirectBasePath(options.specialError.location, options.basePath);
		const { digestUrl, headerUrl } = resolveRedirectTargets(prefixedLocation, options.request.url);
		const digest = formatNextRedirectDigest({
			type: options.specialError.type ?? "replace",
			url: digestUrl,
			statusCode: options.specialError.statusCode
		});
		if (options.specialError.fromMetadata === true && !options.isRscRequest && options.serveStreamingMetadata !== false) return buildMetadataRedirectHtmlResponse({
			digest,
			getAndClearPendingCookies: options.getAndClearPendingCookies,
			isEdgeRuntime: options.isEdgeRuntime,
			middlewareContext: options.middlewareContext
		});
		if (Boolean(options.buildRscRedirectFlightStream) && options.isRscRequest && options.buildRscRedirectFlightStream) {
			const stream = options.buildRscRedirectFlightStream({ digest });
			const headers = new Headers({ "Content-Type": VINEXT_RSC_CONTENT_TYPE });
			applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
			mergeMiddlewareResponseHeaders(headers, options.middlewareContext?.headers ?? null);
			applyRscCompatibilityIdHeader(headers);
			applyRscDeploymentIdHeader(headers);
			headers.set(VINEXT_RSC_REDIRECT_HEADER, headerUrl);
			headers.set(VINEXT_RSC_REDIRECT_TYPE_HEADER, options.specialError.type ?? "replace");
			const pendingCookies = options.getAndClearPendingCookies?.() ?? [];
			for (const cookie of pendingCookies) headers.append("Set-Cookie", cookie);
			return new Response(stream, {
				headers,
				status: 200
			});
		}
		const location = options.isRscRequest ? await createRscRedirectLocation(prefixedLocation, options.request) : prefixedLocation;
		const headers = new Headers({ Location: location });
		mergeMiddlewareResponseHeaders(headers, options.middlewareContext?.headers ?? null);
		const pendingCookies = options.getAndClearPendingCookies?.() ?? [];
		for (const cookie of pendingCookies) headers.append("Set-Cookie", cookie);
		return new Response(null, {
			headers,
			status: options.specialError.statusCode
		});
	}
	if (options.renderFallbackPage) {
		const fallbackResponse = await options.renderFallbackPage(options.specialError.statusCode);
		if (fallbackResponse) {
			let responseToMerge = fallbackResponse;
			if (options.specialError.fromMetadata === true && options.serveStreamingMetadata !== false) {
				responseToMerge = new Response(fallbackResponse.body, {
					headers: fallbackResponse.headers,
					status: 200,
					statusText: fallbackResponse.statusText
				});
				copyLinkHeaderProvenance(fallbackResponse.headers, responseToMerge.headers);
			}
			return mergeAppPageSpecialErrorHeaders(responseToMerge, options.middlewareContext);
		}
	}
	options.clearRequestContext();
	const responseStatus = options.specialError.fromMetadata === true && options.serveStreamingMetadata !== false ? 200 : options.specialError.statusCode;
	return mergeAppPageSpecialErrorHeaders(new Response(getAppPageStatusText(options.specialError.statusCode), { status: responseStatus }), options.middlewareContext);
}
async function readAppPageBinaryStream(stream) {
	const reader = stream.getReader();
	const chunks = [];
	let totalLength = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		totalLength += value.byteLength;
	}
	const buffer = new Uint8Array(totalLength);
	let offset = 0;
	for (const chunk of chunks) {
		buffer.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return buffer.buffer;
}
async function bufferAppPageBinaryStream(stream) {
	const reader = stream.getReader();
	const chunks = [];
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
	}
	return new ReadableStream({ start(controller) {
		for (const chunk of chunks) controller.enqueue(chunk);
		controller.close();
	} });
}
function teeAppPageRscStreamForCapture(stream, shouldCapture) {
	if (!shouldCapture) return { ssrStream: stream };
	const [ssrStream, sideStream] = stream.tee();
	return {
		ssrStream,
		sideStream
	};
}
function buildAppPageFontLinkHeader(preloads) {
	if (!preloads || preloads.length === 0) return "";
	return preloads.map((preload) => `<${preload.href}>; rel=preload; as=font; type=${preload.type}; crossorigin`).join(", ");
}
//#endregion
export { APP_PAGE_NOT_FOUND_BOUNDARY_ID, bufferAppPageBinaryStream, buildAppPageFontLinkHeader, buildAppPageSpecialErrorResponse, readAppPageBinaryStream, resolveAppPageCaughtNotFoundBoundaries, resolveAppPageShellSpecialError, resolveAppPageSpecialError, resolveAppPageSpecialErrorStoredHeaders, tagAppPageLayoutError, tagAppPageMetadataError, tagAppPagePageError, tagAppPageSlotError, teeAppPageRscStreamForCapture };
