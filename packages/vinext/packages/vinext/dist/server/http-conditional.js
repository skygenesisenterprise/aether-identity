import { parseHttpDate } from "./http-date.js";
//#region src/server/http-conditional.ts
/**
* Test an If-None-Match field value against a current entity tag.
*
* RFC 9110 requires weak comparison for If-None-Match: a weak and strong
* validator with the same opaque tag compare equal.
*/
function matchesIfNoneMatch(ifNoneMatch, etag) {
	if (!ifNoneMatch) return false;
	const current = parseEntityTag(etag, 0);
	if (!current || current.end !== etag.length) return false;
	const currentOpaqueTag = etag.slice(current.opaqueStart, current.opaqueEnd);
	let index = skipOptionalWhitespace(ifNoneMatch, 0);
	if (ifNoneMatch[index] === "*") return skipOptionalWhitespace(ifNoneMatch, index + 1) === ifNoneMatch.length;
	let matched = false;
	let sawTag = false;
	while (index < ifNoneMatch.length) {
		if (ifNoneMatch[index] === ",") {
			index = skipOptionalWhitespace(ifNoneMatch, index + 1);
			continue;
		}
		const candidate = parseEntityTag(ifNoneMatch, index);
		if (!candidate) return false;
		sawTag = true;
		matched ||= ifNoneMatch.slice(candidate.opaqueStart, candidate.opaqueEnd) === currentOpaqueTag;
		index = skipOptionalWhitespace(ifNoneMatch, candidate.end);
		if (index === ifNoneMatch.length) break;
		if (ifNoneMatch[index] !== ",") return false;
		index = skipOptionalWhitespace(ifNoneMatch, index + 1);
	}
	return sawTag && matched;
}
/**
* Whether a page answers its request with a 304, as Next.js's
* `sendEtagResponse` does with `fresh(req.headers, { etag })`. Next.js gives a
* page no Last-Modified, so a request with If-Modified-Since gets the page, and
* a request `Cache-Control: no-cache` always does.
*/
function isPageNotModified(request, etag) {
	return !request.ifModifiedSince && !/(?:^|,)\s*no-cache\s*(?:,|$)/.test(request.cacheControl ?? "") && matchesIfNoneMatch(request.ifNoneMatch, etag);
}
/** Test an If-Match field using Next.js's weak/strong-equivalent comparison. */
function matchesIfMatch(ifMatch, etag) {
	if (!ifMatch) return false;
	let index = skipOptionalWhitespace(ifMatch, 0);
	if (ifMatch[index] === "*") return skipOptionalWhitespace(ifMatch, index + 1) === ifMatch.length;
	if (!etag) return false;
	const current = parseEntityTag(etag, 0);
	if (!current || current.end !== etag.length) return false;
	const currentOpaqueTag = etag.slice(current.opaqueStart, current.opaqueEnd);
	let matched = false;
	let sawTag = false;
	while (index < ifMatch.length) {
		if (ifMatch[index] === ",") {
			index = skipOptionalWhitespace(ifMatch, index + 1);
			continue;
		}
		const candidate = parseEntityTag(ifMatch, index);
		if (!candidate) return false;
		sawTag = true;
		matched ||= ifMatch.slice(candidate.opaqueStart, candidate.opaqueEnd) === currentOpaqueTag;
		index = skipOptionalWhitespace(ifMatch, candidate.end);
		if (index === ifMatch.length) break;
		if (ifMatch[index] !== ",") return false;
		index = skipOptionalWhitespace(ifMatch, index + 1);
	}
	return sawTag && matched;
}
function parseEntityTag(value, start) {
	let index = start;
	const weak = value.startsWith("W/", index);
	if (weak) index += 2;
	if (value[index] !== "\"") return null;
	const opaqueStart = ++index;
	while (index < value.length && value[index] !== "\"") {
		const code = value.charCodeAt(index);
		if (!(code === 33 || code >= 35 && code <= 126 || code >= 128 && code <= 255)) return null;
		index++;
	}
	if (value[index] !== "\"") return null;
	return {
		weak,
		opaqueStart,
		opaqueEnd: index,
		end: index + 1
	};
}
function skipOptionalWhitespace(value, start) {
	let index = start;
	while (value[index] === " " || value[index] === "	") index++;
	return index;
}
/** Evaluate static representation preconditions in RFC 9110 section 13.2.2 order. */
function evaluateStaticPreconditions(headers, method, etag, mtimeMs) {
	const ifMatch = joinHeader(headers.ifMatch);
	if (ifMatch !== void 0) {
		if (!matchesIfMatch(ifMatch, etag)) return "precondition-failed";
	} else {
		const ifUnmodifiedSince = joinHeader(headers.ifUnmodifiedSince);
		if (ifUnmodifiedSince) {
			const unmodifiedSinceMs = parseHttpDate(ifUnmodifiedSince);
			if (Number.isFinite(unmodifiedSinceMs) && Number.isFinite(mtimeMs) && Math.floor(mtimeMs / 1e3) > Math.floor(unmodifiedSinceMs / 1e3)) return "precondition-failed";
		}
	}
	const ifNoneMatch = joinHeader(headers.ifNoneMatch);
	if (ifNoneMatch !== void 0) {
		if (!(ifNoneMatch.trim() === "*" || etag !== void 0 && matchesIfNoneMatch(ifNoneMatch, etag))) return "proceed";
		if (method !== "GET" && method !== "HEAD") return "precondition-failed";
		const cacheControl = joinHeader(headers.cacheControl);
		return cacheControl && /(?:^|,)\s*no-cache\s*(?:,|$)/i.test(cacheControl) ? "proceed" : "not-modified";
	}
	if (method !== "GET" && method !== "HEAD") return "proceed";
	const cacheControl = joinHeader(headers.cacheControl);
	if (cacheControl && /(?:^|,)\s*no-cache\s*(?:,|$)/i.test(cacheControl)) return "proceed";
	const ifModifiedSince = joinHeader(headers.ifModifiedSince);
	if (!ifModifiedSince) return "proceed";
	const modifiedSinceMs = parseHttpDate(ifModifiedSince);
	if (!Number.isFinite(modifiedSinceMs)) return "proceed";
	return Number.isFinite(mtimeMs) && Math.floor(mtimeMs / 1e3) <= Math.floor(modifiedSinceMs / 1e3) ? "not-modified" : "proceed";
}
function joinHeader(value) {
	return Array.isArray(value) ? value.join(", ") : value;
}
//#endregion
export { evaluateStaticPreconditions, isPageNotModified, matchesIfMatch, matchesIfNoneMatch };
