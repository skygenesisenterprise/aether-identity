import { hasBasePath, stripBasePath } from "../utils/base-path.js";
//#region src/shims/url-utils.ts
/**
* Shared URL utilities for same-origin detection.
*
* Used by link.tsx, app-router-navigation.ts, and router.ts to normalize
* same-origin absolute URLs to local paths for client-side navigation.
*/
const ABSOLUTE_URL_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*?:/;
function isAbsoluteUrl(url) {
	const firstChar = url.charCodeAt(0);
	return (firstChar >= 65 && firstChar <= 90 || firstChar >= 97 && firstChar <= 122) && ABSOLUTE_URL_REGEX.test(url);
}
function isAbsoluteOrProtocolRelativeUrl(url) {
	return isAbsoluteUrl(url) || url.startsWith("//");
}
function getWindowOrigin() {
	if (typeof window === "undefined") return null;
	const { origin, href } = window.location;
	if (origin) return origin;
	try {
		return new URL(href).origin;
	} catch {
		return null;
	}
}
/**
* A same-origin pathname can start with "//" (e.g. `https://app.com//evil.com`),
* and as a local path that is a protocol-relative reference to another host.
* Collapse the leading slashes: Next.js does the same for these URLs, on the
* client (`resolveHref`) or with its server's repeated-slash 308.
*/
function collapseLeadingSlashes(pathname) {
	return pathname.replace(/^\/{2,}/, "/");
}
/**
* If `url` is an absolute same-origin URL, return the local path
* (pathname + search + hash). Returns null for truly external URLs
* or on the server (where origin is unknown).
*/
function toSameOriginPath(url) {
	const origin = getWindowOrigin();
	if (!origin) return null;
	try {
		const parsed = url.startsWith("//") ? new URL(url, origin) : new URL(url);
		if (parsed.origin === origin) return collapseLeadingSlashes(parsed.pathname) + parsed.search + parsed.hash;
	} catch {}
	return null;
}
/**
* If `url` is an absolute same-origin URL, return the app-relative path
* (basePath stripped from the pathname, if configured). Returns null for
* truly external URLs or on the server.
*/
function toSameOriginAppPath(url, basePath) {
	const localPath = toSameOriginPath(url);
	if (localPath == null || !basePath) return localPath;
	try {
		const parsed = new URL(localPath, "http://vinext.local");
		if (!hasBasePath(parsed.pathname, basePath)) return null;
		return collapseLeadingSlashes(stripBasePath(parsed.pathname, basePath)) + parsed.search + parsed.hash;
	} catch {
		return localPath;
	}
}
/**
* Split a path string into pathname, query, and hash without depending on
* the URL constructor (which would resolve relative paths against an origin).
*
* Ported from Next.js: packages/next/src/shared/lib/router/utils/parse-path.ts
*/
function parsePath(path) {
	const hashIndex = path.indexOf("#");
	const queryIndex = path.indexOf("?");
	const hasQuery = queryIndex > -1 && (hashIndex < 0 || queryIndex < hashIndex);
	if (hasQuery || hashIndex > -1) return {
		pathname: path.substring(0, hasQuery ? queryIndex : hashIndex),
		query: hasQuery ? path.substring(queryIndex, hashIndex > -1 ? hashIndex : void 0) : "",
		hash: hashIndex > -1 ? path.slice(hashIndex) : ""
	};
	return {
		pathname: path,
		query: "",
		hash: ""
	};
}
/**
* Drop trailing slashes from a route while preserving the bare root.
*
* Ported from Next.js: packages/next/src/shared/lib/router/utils/remove-trailing-slash.ts
*/
function removeRouteTrailingSlash(route) {
	return route.replace(/\/$/, "") || "/";
}
/**
* Normalise the trailing slash of a local URL according to the
* `trailingSlash` config option in `next.config.js`. Used by the `<Link>`
* shim so that rendered `href` attributes match the canonical URL form
* (which is what the server-side redirect would otherwise enforce).
*
* Behaviour matches Next.js's client-side `normalizePathTrailingSlash`:
* packages/next/src/client/normalize-trailing-slash.ts
*
* - Absolute URLs (`http://`, `https://`, `//`) and non-local strings are
*   returned unchanged.
* - Paths whose final segment looks like a filename (`...\.ext`) have any
*   trailing slash stripped even when `trailingSlash: true`, mirroring the
*   `.well-known`-aware redirect rule shipped in `routes-manifest.json`.
* - Query strings and hash fragments are preserved verbatim.
* - Idempotent: already-canonical paths round-trip unchanged.
* - With `skipTrailingSlashRedirect`, every path is returned as written, like
*   Next.js's `__NEXT_MANUAL_TRAILING_SLASH` short-circuit.
*/
function normalizePathTrailingSlash(path, trailingSlash) {
	if (!path.startsWith("/") || path.startsWith("//") || process.env.__VINEXT_MANUAL_TRAILING_SLASH === "true") return path;
	const { pathname, query, hash } = parsePath(path);
	if (trailingSlash) {
		if (hasFileLikeLastSegment(pathname)) return `${removeRouteTrailingSlash(pathname)}${query}${hash}`;
		if (pathname.endsWith("/")) return `${pathname}${query}${hash}`;
		return `${pathname}/${query}${hash}`;
	}
	return `${removeRouteTrailingSlash(pathname)}${query}${hash}`;
}
function hasFileLikeLastSegment(pathname) {
	const end = pathname.endsWith("/") ? pathname.length - 1 : pathname.length;
	const dot = pathname.indexOf(".", pathname.lastIndexOf("/", end - 1) + 1);
	return dot !== -1 && dot < end - 1;
}
/**
* Prepend basePath to a local path for browser URLs / fetches.
*/
function withBasePath(path, basePath) {
	if (!basePath || !path.startsWith("/") || isAbsoluteOrProtocolRelativeUrl(path)) return path;
	return basePath + path;
}
/**
* Resolve a potentially relative href against the current URL.
* Handles: "#hash", "?query", "?query#hash", and relative paths.
*/
function resolveRelativeHref(href, currentUrl, basePath = "") {
	const base = currentUrl ?? (typeof window !== "undefined" ? window.location.href : void 0);
	if (!base) return href;
	if (href.startsWith("/") || isAbsoluteOrProtocolRelativeUrl(href)) return href;
	try {
		const resolved = new URL(href, base);
		return (basePath && resolved.pathname === basePath ? "" : basePath ? stripBasePath(resolved.pathname, basePath) : resolved.pathname) + resolved.search + resolved.hash;
	} catch {
		return href;
	}
}
/**
* Convert a local navigation target into the browser URL that should be used
* for history entries, fetches, and onNavigate callbacks.
*/
function toBrowserNavigationHref(href, currentUrl, basePath = "") {
	const resolved = resolveRelativeHref(href, currentUrl, basePath);
	if (!basePath) return withBasePath(resolved, basePath);
	if (resolved === "") return basePath;
	if (resolved.startsWith("?") || resolved.startsWith("#")) return basePath + resolved;
	return withBasePath(resolved, basePath);
}
/**
* Resolve an App Router target into the canonical browser pathname used by
* both document URLs and RSC fetches. The trailing-slash pass must happen
* after adding basePath so the base-path root (`/` -> `/docs/`) is normalized
* consistently with deploy-time CDN warmup.
*/
function toCanonicalBrowserNavigationHref(href, currentUrl, basePath, trailingSlash) {
	return normalizePathTrailingSlash(toBrowserNavigationHref(href, currentUrl, basePath), trailingSlash);
}
function isHashOnlyBrowserUrlChange(href, currentHref, basePath = "") {
	try {
		const current = new URL(currentHref);
		const next = new URL(href, currentHref);
		return stripBasePath(current.pathname, basePath) === stripBasePath(next.pathname, basePath) && current.search === next.search && next.hash !== "";
	} catch {
		return false;
	}
}
//#endregion
export { collapseLeadingSlashes, getWindowOrigin, isAbsoluteOrProtocolRelativeUrl, isAbsoluteUrl, isHashOnlyBrowserUrlChange, normalizePathTrailingSlash, resolveRelativeHref, toBrowserNavigationHref, toCanonicalBrowserNavigationHref, toSameOriginAppPath, toSameOriginPath, withBasePath };
