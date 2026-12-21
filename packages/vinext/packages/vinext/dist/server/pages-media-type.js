import { __toESM } from "../_virtual/_rolldown/runtime.js";
import { Buffer } from "node:buffer";
//#region src/server/pages-media-type.ts
/**
* Shared media-type helpers and body-parse error for Pages API routes.
*
* Used by both api-handler.ts (Pages Router dev/prod with Node.js req/res) and
* pages-node-compat.ts (Pages Router fetch-based facade for Cloudflare Workers).
*/
var PagesBodyParseError = class extends Error {
	statusCode;
	constructor(message, statusCode) {
		super(message);
		this.statusCode = statusCode;
		this.name = "PagesBodyParseError";
	}
};
function isJsonMediaType(mediaType) {
	return mediaType === "application/json" || mediaType === "application/ld+json";
}
const TYPE_REGEXP = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+\/[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const PARAM_REGEXP = /; *([!#$%&'*+.^_`|~0-9A-Za-z-]+) *= *("(?:[\u000b\u0020\u0021\u0023-\u005b\u005d-\u007e\u0080-\u00ff]|\\[\u000b\u0020-\u00ff])*"|[!#$%&'*+.^_`|~0-9A-Za-z-]+) */g;
const QESC_REGEXP = /\\([\u000b\u0020-\u00ff])/g;
function parseContentType(header) {
	let index = header.indexOf(";");
	const type = (index === -1 ? header : header.slice(0, index)).trim();
	if (!TYPE_REGEXP.test(type)) return null;
	let charset;
	if (index !== -1) {
		const paramRegexp = new RegExp(PARAM_REGEXP);
		paramRegexp.lastIndex = index;
		let match;
		while (match = paramRegexp.exec(header)) {
			if (match.index !== index) return null;
			index += match[0].length;
			if (match[1].toLowerCase() !== "charset") continue;
			const value = match[2];
			charset = value.startsWith("\"") ? value.slice(1, -1).replace(QESC_REGEXP, "$1") : value;
		}
		if (index !== header.length) return null;
	}
	return {
		mediaType: type.toLowerCase(),
		charset
	};
}
function iconvBodyDecoder(decoder) {
	return { decode(input, options) {
		let text = input ? decoder.write(Buffer.from(input.buffer, input.byteOffset, input.byteLength)) : "";
		if (!options?.stream) text += decoder.end() || "";
		return text;
	} };
}
/**
* Resolve the media type and body decoder for a Pages API request, matching
* Next.js `parseBody()`: a malformed Content-Type is treated as `text/plain`,
* the body is decoded with its `charset` (UTF-8 by default), and a charset that
* can't be decoded is rejected with `400 Invalid body`.
*
* Next.js decodes through raw-body with iconv-lite 0.4, which vinext bundles
* at the same version. It is loaded only for non-UTF-8 charsets: `TextDecoder`
* decodes UTF-8 identically, BOM stripping included, and keeps iconv-lite's
* encoding tables out of the startup path.
*/
async function createPagesBodyDecoder(contentType) {
	const parsed = contentType && parseContentType(contentType) || {
		mediaType: "text/plain",
		charset: void 0
	};
	const charset = parsed.charset || "utf-8";
	if (charset.toLowerCase().replace(/:\d{4}$|[^0-9a-z]/g, "") === "utf8") return {
		mediaType: parsed.mediaType,
		decoder: new TextDecoder()
	};
	const iconv = (await import("../deps/.pnpm/iconv-lite@0.7.3/deps/iconv-lite/lib/index.js").then((m) => /* @__PURE__ */ __toESM(m.default, 1))).default;
	let decoder;
	try {
		decoder = iconv.getDecoder(charset);
	} catch {
		throw new PagesBodyParseError("Invalid body", 400);
	}
	return {
		mediaType: parsed.mediaType,
		decoder: iconvBodyDecoder(decoder)
	};
}
//#endregion
export { PagesBodyParseError, createPagesBodyDecoder, isJsonMediaType };
