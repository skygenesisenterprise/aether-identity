import { formatRscRequestPath, stripRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { peekPrefetchResponseForNavigation } from "../shims/app-router-navigation.js";
//#region src/server/app-browser-prefetch-response.ts
function peekSettledPrefetchResponseForNavigation(options) {
	if (options.navigationKind !== "navigate" || options.bypassNavigationCache) return null;
	return (options.peek ?? peekPrefetchResponseForNavigation)(options.targetPathAndSearch, options.interceptionContext, options.mountedSlotsHeader, { additionalRscUrls: options.additionalRscUrls });
}
function normalizeBrowserRscUrlForReuse(url, origin) {
	if (!url) return null;
	try {
		const parsed = new URL(url, origin);
		stripRscCacheBustingSearchParam(parsed);
		return `${parsed.pathname}${parsed.search}`;
	} catch {
		return null;
	}
}
function isSameOriginBrowserRscUrl(url, origin) {
	try {
		return new URL(url, origin).origin === new URL(origin).origin;
	} catch {
		return false;
	}
}
function canonicalizeBrowserRscResponseUrl(responseUrl, origin) {
	try {
		const parsed = new URL(responseUrl, origin);
		if (parsed.origin === new URL(origin).origin) return formatRscRequestPath(parsed);
	} catch {}
	return responseUrl;
}
function resolvePrefetchNavigationResponseUrl(options) {
	const normalizedResponseUrl = normalizeBrowserRscUrlForReuse(options.responseUrl, options.origin);
	return normalizedResponseUrl !== null && isSameOriginBrowserRscUrl(options.responseUrl, options.origin) && options.additionalRscUrls.some((additionalRscUrl) => normalizeBrowserRscUrlForReuse(additionalRscUrl, options.origin) === normalizedResponseUrl) ? options.visibleRscUrl : canonicalizeBrowserRscResponseUrl(options.responseUrl, options.origin);
}
function prepareConsumedPrefetchResponseForPublication(response, responseUrl) {
	const { expiresAt, preparedElements, ...snapshot } = response;
	return {
		expiresAt,
		preparedElements,
		snapshot: {
			...snapshot,
			url: responseUrl
		}
	};
}
function preserveCommittedPrefetchExpiry(snapshot, expiresAt) {
	return expiresAt === void 0 ? snapshot : {
		...snapshot,
		expiresAt
	};
}
//#endregion
export { peekSettledPrefetchResponseForNavigation, prepareConsumedPrefetchResponseForPublication, preserveCommittedPrefetchExpiry, resolvePrefetchNavigationResponseUrl };
