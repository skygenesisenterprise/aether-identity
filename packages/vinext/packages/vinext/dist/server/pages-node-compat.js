import { parseCookieHeader } from "../utils/parse-cookie.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { readStreamAsTextWithLimit } from "../utils/text-stream.js";
import { DEFAULT_PAGES_API_BODY_SIZE_LIMIT } from "./pages-body-parser-config.js";
import { PagesBodyParseError, createPagesBodyDecoder, isJsonMediaType } from "./pages-media-type.js";
import { performOnDemandRevalidate } from "./pages-revalidate.js";
import { clearPagesPreviewData, getPagesPreviewState, setPagesDraftMode, setPagesPreviewData } from "./pages-preview.js";
import { decode } from "node:querystring";
import { Readable, Stream, Writable } from "node:stream";
//#region src/server/pages-node-compat.ts
const MAX_PAGES_API_BODY_SIZE = DEFAULT_PAGES_API_BODY_SIZE_LIMIT;
const NO_BODY_RESPONSE_STATUSES = /* @__PURE__ */ new Set([
	204,
	205,
	304
]);
const HTTP_TOKEN_PATTERN = /^[\^_`a-zA-Z\-0-9!#$%&'*+.|~]+$/;
const INVALID_HEADER_VALUE_CHAR_PATTERN = /[^\t\x20-\x7e\x80-\xff]/;
function createNodeTypeError(code, message) {
	return Object.assign(new TypeError(message), { code });
}
function validateAppendedHeader(name, value) {
	if (typeof name !== "string" || !name || !HTTP_TOKEN_PATTERN.test(name)) throw createNodeTypeError("ERR_INVALID_HTTP_TOKEN", `Header name must be a valid HTTP token ["${String(name)}"]`);
	for (const item of Array.isArray(value) ? value : [value]) {
		if (item === void 0) throw createNodeTypeError("ERR_HTTP_INVALID_HEADER_VALUE", `Invalid value "undefined" for header "${name}"`);
		if (INVALID_HEADER_VALUE_CHAR_PATTERN.test(String(item))) throw createNodeTypeError("ERR_INVALID_CHAR", `Invalid character in header content ["${name}"]`);
	}
}
/** The decoded body, or undefined when the request carried no body bytes. */
async function readPagesRequestBodyWithLimit(request, maxBytes, decoder) {
	if (!request.body) return;
	let byteLength = 0;
	const text = await readStreamAsTextWithLimit(request.body, maxBytes, () => {
		throw new PagesBodyParseError("Request body too large", 413);
	}, { decode(input, options) {
		byteLength += input?.byteLength ?? 0;
		return decoder.decode(input, options);
	} });
	return byteLength > 0 ? text : void 0;
}
/**
* Read and parse a Pages Router API request body for the Workers/prod path.
*
* `maxBytes` defaults to the 1 MB Next.js default but may be overridden by
* `export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }` on
* the route module. Handlers that opt out entirely (`bodyParser: false`)
* MUST skip this function so the body stream stays intact for user code.
*
* @see https://nextjs.org/docs/pages/building-your-application/routing/api-routes#custom-config
*/
async function parsePagesApiBody(request, maxBytes = MAX_PAGES_API_BODY_SIZE) {
	const { mediaType, decoder } = await createPagesBodyDecoder(request.headers.get("content-type"));
	if (Number.parseInt(request.headers.get("content-length") || "0", 10) > maxBytes) throw new PagesBodyParseError("Request body too large", 413);
	let rawBody;
	try {
		rawBody = await readPagesRequestBodyWithLimit(request, maxBytes, decoder);
	} catch (err) {
		if (err instanceof PagesBodyParseError) throw err;
		throw new PagesBodyParseError("Request body too large", 413);
	}
	if (!rawBody) return isJsonMediaType(mediaType) ? {} : mediaType === "application/x-www-form-urlencoded" ? decode("") : rawBody;
	if (isJsonMediaType(mediaType)) try {
		return JSON.parse(rawBody);
	} catch {
		throw new PagesBodyParseError("Invalid JSON", 400);
	}
	if (mediaType === "application/x-www-form-urlencoded") return decode(rawBody);
	return rawBody;
}
function createRequestReadable(request) {
	const body = request.bodyUsed ? null : request.body;
	let reader;
	return new Readable({
		read() {
			if (!body) {
				this.push(null);
				return;
			}
			reader ??= body.getReader();
			reader.read().then(({ value, done }) => {
				if (this.destroyed) return;
				if (done) {
					this.push(null);
					return;
				}
				this.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
			}, (error) => this.destroy(error));
		},
		destroy(error, callback) {
			const cancelled = reader ? reader.cancel(error ?? void 0) : body?.cancel(error ?? void 0);
			if (!cancelled) {
				callback(error);
				return;
			}
			cancelled.then(() => callback(error), () => callback(error));
		}
	});
}
function parsePagesRequestCookies(cookieHeader) {
	return parseCookieHeader(Array.isArray(cookieHeader) ? cookieHeader.join("; ") : cookieHeader);
}
function attachPagesRequestCookies(req) {
	if (Object.hasOwn(req, "cookies")) return;
	Object.defineProperty(req, "cookies", {
		configurable: true,
		enumerable: true,
		get() {
			const cookies = parsePagesRequestCookies(req.headers.cookie);
			Object.defineProperty(req, "cookies", {
				configurable: true,
				enumerable: true,
				value: cookies,
				writable: true
			});
			return cookies;
		},
		set(value) {
			Object.defineProperty(req, "cookies", {
				configurable: true,
				enumerable: true,
				value,
				writable: true
			});
		}
	});
}
function attachPagesPreviewApi(req, res) {
	const preview = getPagesPreviewState(req.headers.cookie);
	req.previewData = preview.data;
	if (preview.data !== false) {
		req.preview = true;
		req.draftMode = true;
	}
	res.setPreviewData = (data, options = {}) => {
		setPagesPreviewData(res, data, options);
		return res;
	};
	res.clearPreviewData = (options = {}) => {
		clearPagesPreviewData(res, options);
		return res;
	};
	res.setDraftMode = (options = { enable: true }) => {
		setPagesDraftMode(res, options.enable !== false);
		return res;
	};
	if (preview.shouldClear) clearPagesPreviewData(res);
}
var PagesResponseStream = class extends Writable {
	resolveResponse;
	rejectResponse;
	resStatusCode = 200;
	resHeaders = Object.create(null);
	resolved = false;
	headWritten = false;
	controller = null;
	bufferedChunks = [];
	streamEnded = false;
	pendingWrite = null;
	discardBody = false;
	constructor(resolveResponse, rejectResponse) {
		super();
		this.resolveResponse = resolveResponse;
		this.rejectResponse = rejectResponse;
		this.once("error", (err) => {
			if (!this.resolved) {
				this.resolved = true;
				this.rejectResponse(err);
			}
		});
	}
	get statusCode() {
		return this.resStatusCode;
	}
	set statusCode(code) {
		this.resStatusCode = code;
	}
	get headersSent() {
		return this.writableEnded || this.resolved;
	}
	writeHead(code, headers) {
		this.resStatusCode = code;
		if (headers) for (const [key, value] of Object.entries(headers)) this.setHeaderValue(key, value, { append: false });
		this.headWritten = true;
		return this;
	}
	setHeader(name, value) {
		this.setHeaderValue(name, value, { append: false });
		return this;
	}
	appendHeader(name, value) {
		if (this.headWritten || this.headersSent) throw Object.assign(/* @__PURE__ */ new Error("Cannot append headers after they are sent to the client"), { code: "ERR_HTTP_HEADERS_SENT" });
		validateAppendedHeader(name, value);
		this.setHeaderValue(name, value, { append: true });
		return this;
	}
	getHeader(name) {
		return this.resHeaders[name.toLowerCase()];
	}
	status(code) {
		this.resStatusCode = code;
		return this;
	}
	json(data) {
		this.resHeaders["content-type"] = "application/json; charset=utf-8";
		this.end(JSON.stringify(data));
	}
	send(data) {
		if (data === null || data === void 0) {
			this.end();
			return;
		}
		if (NO_BODY_RESPONSE_STATUSES.has(this.resStatusCode)) {
			this.end();
			return;
		}
		if (data instanceof Stream) {
			if (!this.resHeaders["content-type"]) this.resHeaders["content-type"] = "application/octet-stream";
			data.pipe(this);
			return;
		}
		if (Buffer.isBuffer(data)) {
			if (!this.resHeaders["content-type"]) this.resHeaders["content-type"] = "application/octet-stream";
			this.resHeaders["content-length"] = String(data.length);
			this.end(data);
			return;
		}
		if (typeof data === "object" || typeof data === "number" || typeof data === "boolean") {
			this.resHeaders["content-type"] = "application/json; charset=utf-8";
			this.end(JSON.stringify(data));
			return;
		}
		if (!this.resHeaders["content-type"]) this.resHeaders["content-type"] = "text/plain";
		this.end(String(data));
	}
	redirect(statusOrUrl, url) {
		if (typeof statusOrUrl === "string") {
			url = statusOrUrl;
			statusOrUrl = 307;
		}
		if (typeof statusOrUrl !== "number" || typeof url !== "string") throw new Error("Invalid redirect arguments. Please use a single argument URL, e.g. res.redirect('/destination') or use a status code and URL, e.g. res.redirect(307, '/destination').");
		this.writeHead(statusOrUrl, { Location: url });
		this.write(url);
		this.end();
		return this;
	}
	getHeaders() {
		return { ...this.resHeaders };
	}
	setPreviewData(data, options = {}) {
		setPagesPreviewData(this, data, options);
		return this;
	}
	clearPreviewData(options = {}) {
		clearPagesPreviewData(this, options);
		return this;
	}
	setDraftMode(options = { enable: true }) {
		setPagesDraftMode(this, options.enable !== false);
		return this;
	}
	_write(chunk, encoding, callback) {
		if (this.discardBody) {
			callback();
			return;
		}
		const buffer = typeof chunk === "string" ? Buffer.from(chunk, encoding) : Buffer.from(chunk);
		if (this.controller && !this.streamEnded) try {
			this.controller.enqueue(buffer);
		} catch {}
		else this.bufferedChunks.push(buffer);
		this.resolveOnce();
		if (this.controller && !this.streamEnded && !this.writableEnded && (this.controller.desiredSize ?? 1) <= 0) this.pendingWrite = callback;
		else callback();
	}
	_final(callback) {
		this.streamEnded = true;
		if (this.controller) try {
			this.controller.close();
		} catch {}
		this.resolveOnce();
		callback();
	}
	_destroy(error, callback) {
		this.streamEnded = true;
		this.releasePendingWrite(error);
		if (!this.resolved) {
			if (error) {
				this.resolved = true;
				this.rejectResponse(error);
			} else this.resolveOnce();
		}
		if (this.controller) try {
			if (error) this.controller.error(error);
			else this.controller.close();
		} catch {}
		callback(error);
	}
	setHeaderValue(name, value, options) {
		const key = name.toLowerCase();
		const existing = this.resHeaders[key];
		if (!options.append || existing === void 0) {
			this.resHeaders[key] = value;
			return;
		}
		const values = Array.isArray(existing) ? existing : [existing];
		values.push(...Array.isArray(value) ? value : [value]);
		this.resHeaders[key] = values;
	}
	releasePendingWrite(error) {
		const callback = this.pendingWrite;
		this.pendingWrite = null;
		callback?.(error);
	}
	resolveOnce() {
		if (this.resolved) return;
		this.resolved = true;
		const headers = new Headers();
		for (const [key, value] of Object.entries(this.resHeaders)) if (Array.isArray(value)) for (const item of value) headers.append(key, String(item));
		else headers.set(key, String(value));
		if (NO_BODY_RESPONSE_STATUSES.has(this.resStatusCode)) {
			this.discardBody = true;
			this.bufferedChunks.length = 0;
			headers.delete("content-length");
			headers.delete("content-type");
			headers.delete("transfer-encoding");
			this.resolveResponse(new Response(null, {
				status: this.resStatusCode,
				headers
			}));
			return;
		}
		const stream = new ReadableStream({
			start: (controller) => {
				this.controller = controller;
				for (const buffer of this.bufferedChunks) try {
					controller.enqueue(buffer);
				} catch {}
				this.bufferedChunks.length = 0;
				if (this.streamEnded) try {
					controller.close();
				} catch {}
			},
			pull: () => {
				this.releasePendingWrite();
			},
			cancel: (reason) => {
				this.bufferedChunks.length = 0;
				this.destroy(reason instanceof Error ? reason : /* @__PURE__ */ new Error("Response body cancelled"));
			}
		});
		this.resolveResponse(new Response(stream, {
			status: this.resStatusCode,
			headers
		}));
	}
};
/**
* Marks a Pages API Response whose body was still being written when the
* handler settled (streaming/piping), so Node adapters forward it as a stream.
* Buffering a live stream would defer delivery until the source closes and
* hold the whole body in memory. Complete bodies (`res.json`, `res.send`,
* `res.end(data)`) are not marked and keep the buffered path, which preserves
* Content-Length.
*/
function markVinextStreamedApiResponse(response) {
	response.__vinextStreamedApiResponse = true;
}
function isVinextStreamedApiResponse(response) {
	return response.__vinextStreamedApiResponse === true;
}
function createPagesReqRes(options) {
	const headersObj = {};
	for (const [key, value] of options.request.headers) headersObj[key.toLowerCase()] = value;
	const setCookies = options.request.headers.getSetCookie();
	if (setCookies.length > 1) headersObj["set-cookie"] = setCookies;
	const req = Object.assign(createRequestReadable(options.request), {
		method: options.request.method,
		url: options.url,
		headers: headersObj,
		query: options.query,
		body: options.body
	});
	attachPagesRequestCookies(req);
	let resolveResponse;
	let rejectResponse;
	const responsePromise = new Promise((resolve, reject) => {
		resolveResponse = resolve;
		rejectResponse = reject;
	});
	const res = new PagesResponseStream(resolveResponse, rejectResponse);
	for (const [name, value] of options.initialResponseHeaders ?? []) {
		if (name.toLowerCase() === "set-cookie") continue;
		res.setHeader(name, value);
	}
	const initialCookies = options.initialResponseHeaders?.getSetCookie() ?? [];
	if (initialCookies.length > 0) res.setHeader("Set-Cookie", initialCookies);
	attachPagesPreviewApi(req, res);
	return {
		req,
		res,
		responsePromise
	};
}
/**
* Create the req/res pair for a Pages API route. Only API responses get
* `res.revalidate()`: Next.js attaches it in apiResolver
* (`packages/next/src/server/api-utils/node/api-resolver.ts`), so a page's
* getServerSideProps `res` never carries the revalidation secret.
*/
function createPagesApiReqRes(options) {
	const { req, res, responsePromise } = createPagesReqRes(options);
	return {
		req,
		res: Object.assign(res, { async revalidate(urlPath, opts) {
			const trustedRevalidateOrigin = options.trustedRevalidateOrigin ?? (getRequestExecutionContext()?.dispatchPagesRevalidate ? new URL(options.request.url).origin : void 0);
			await performOnDemandRevalidate(options.request.headers, urlPath, opts, trustedRevalidateOrigin, options.allowedRevalidateHeaderKeys);
		} }),
		responsePromise
	};
}
//#endregion
export { PagesBodyParseError as PagesApiBodyParseError, attachPagesPreviewApi, attachPagesRequestCookies, createPagesApiReqRes, createPagesReqRes, isVinextStreamedApiResponse, markVinextStreamedApiResponse, parsePagesApiBody };
