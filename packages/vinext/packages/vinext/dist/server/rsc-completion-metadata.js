import "./headers.js";
//#region src/server/rsc-completion-metadata.ts
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const FRAME_ESCAPE_BYTE = 255;
const FOOTER_TAG_BYTE = 0;
const FOOTER_PREFIX_BYTES = 2;
const FOOTER_LENGTH_BYTES = 4;
const MAX_FOOTER_BYTES = 256;
function isDynamicStaleTimeSeconds(value) {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function encodeFooter(metadata) {
	const payload = encoder.encode(JSON.stringify(metadata));
	const footer = new Uint8Array(payload.byteLength + FOOTER_LENGTH_BYTES + FOOTER_PREFIX_BYTES);
	if (footer.byteLength > MAX_FOOTER_BYTES) throw new Error("RSC completion metadata exceeded its framing limit");
	footer[0] = FRAME_ESCAPE_BYTE;
	footer[1] = FOOTER_TAG_BYTE;
	footer.set(payload, FOOTER_PREFIX_BYTES);
	new DataView(footer.buffer).setUint32(FOOTER_PREFIX_BYTES + payload.byteLength, payload.byteLength);
	return footer;
}
function invalidFooter() {
	throw new Error("Invalid or truncated RSC completion metadata footer");
}
function parseFooterCandidate(candidate) {
	if (candidate.byteLength > MAX_FOOTER_BYTES) throw new Error("RSC completion metadata exceeded its framing limit");
	if (candidate.byteLength < 6 || candidate[0] !== FRAME_ESCAPE_BYTE || candidate[1] !== FOOTER_TAG_BYTE) return invalidFooter();
	const lengthOffset = candidate.byteLength - FOOTER_LENGTH_BYTES;
	if (new DataView(candidate.buffer, candidate.byteOffset + lengthOffset, FOOTER_LENGTH_BYTES).getUint32(0) !== lengthOffset - FOOTER_PREFIX_BYTES) return invalidFooter();
	try {
		const parsed = JSON.parse(decoder.decode(candidate.subarray(FOOTER_PREFIX_BYTES, lengthOffset)));
		if (typeof parsed !== "object" || parsed === null) return invalidFooter();
		const fields = parsed;
		if (!isDynamicStaleTimeSeconds(fields.dynamicStaleTimeSeconds)) return invalidFooter();
		const hasServerStaleTime = Object.hasOwn(fields, "serverStaleTimeSeconds");
		const serverStaleTimeSeconds = fields.serverStaleTimeSeconds;
		if (hasServerStaleTime && serverStaleTimeSeconds !== null && !isDynamicStaleTimeSeconds(serverStaleTimeSeconds)) return invalidFooter();
		return {
			dynamicStaleTimeSeconds: fields.dynamicStaleTimeSeconds,
			...hasServerStaleTime ? { serverStaleTimeSeconds } : {}
		};
	} catch {
		return invalidFooter();
	}
}
function escapeFlightChunk(chunk) {
	const firstEscape = chunk.indexOf(FRAME_ESCAPE_BYTE);
	if (firstEscape === -1) return chunk;
	let escapeCount = 1;
	for (let index = firstEscape + 1; index < chunk.byteLength; index++) if (chunk[index] === FRAME_ESCAPE_BYTE) escapeCount++;
	const escaped = new Uint8Array(chunk.byteLength + escapeCount);
	escaped.set(chunk.subarray(0, firstEscape), 0);
	let output = firstEscape;
	for (let index = firstEscape; index < chunk.byteLength; index++) {
		const byte = chunk[index];
		escaped[output++] = byte;
		if (byte === FRAME_ESCAPE_BYTE) escaped[output++] = FRAME_ESCAPE_BYTE;
	}
	return escaped;
}
function extractRscCompletionMetadata(buffer) {
	const bytes = new Uint8Array(buffer);
	const firstEscape = bytes.indexOf(FRAME_ESCAPE_BYTE);
	if (firstEscape === -1) return { buffer };
	const decoded = new Uint8Array(bytes.byteLength);
	decoded.set(bytes.subarray(0, firstEscape));
	let output = firstEscape;
	for (let index = firstEscape; index < bytes.byteLength; index++) {
		const byte = bytes[index];
		if (byte !== FRAME_ESCAPE_BYTE) {
			decoded[output++] = byte;
			continue;
		}
		const escapedByte = bytes[++index];
		if (escapedByte === void 0) throw new Error("Truncated RSC completion metadata escape sequence");
		if (escapedByte === FRAME_ESCAPE_BYTE) {
			decoded[output++] = FRAME_ESCAPE_BYTE;
			continue;
		}
		if (escapedByte !== FOOTER_TAG_BYTE) throw new Error("Invalid RSC completion metadata escape sequence");
		return {
			buffer: decoded.buffer.slice(0, output),
			metadata: parseFooterCandidate(bytes.subarray(index - 1))
		};
	}
	return { buffer: decoded.buffer.slice(0, output) };
}
function appendRscCompletionMetadata(source, getMetadata) {
	const reader = source.getReader();
	let cancelled = false;
	return new ReadableStream({
		async pull(controller) {
			const next = await reader.read();
			if (cancelled) return;
			if (!next.done) {
				controller.enqueue(escapeFlightChunk(next.value));
				return;
			}
			const metadata = getMetadata();
			if (metadata) controller.enqueue(encodeFooter(metadata));
			controller.close();
		},
		cancel(reason) {
			cancelled = true;
			return reader.cancel(reason);
		}
	});
}
function stripRscCompletionMetadata(source) {
	let escapePending = false;
	let footerCandidate;
	return source.pipeThrough(new TransformStream({
		transform(chunk, controller) {
			const output = [];
			const flushOutput = () => {
				if (output.length === 0) return;
				controller.enqueue(Uint8Array.from(output));
				output.length = 0;
			};
			let offset = 0;
			while (offset < chunk.byteLength) {
				if (footerCandidate) {
					footerCandidate.push(chunk[offset++]);
					if (footerCandidate.length > MAX_FOOTER_BYTES) {
						controller.error(/* @__PURE__ */ new Error("RSC completion metadata exceeded its framing limit"));
						return;
					}
					continue;
				}
				if (escapePending) {
					const escapedByte = chunk[offset++];
					escapePending = false;
					if (escapedByte === FRAME_ESCAPE_BYTE) {
						output.push(FRAME_ESCAPE_BYTE);
						continue;
					}
					if (escapedByte === FOOTER_TAG_BYTE) {
						footerCandidate = [FRAME_ESCAPE_BYTE, FOOTER_TAG_BYTE];
						continue;
					}
					controller.error(/* @__PURE__ */ new Error("Invalid RSC completion metadata escape sequence"));
					return;
				}
				const escapeOffset = chunk.indexOf(FRAME_ESCAPE_BYTE, offset);
				if (escapeOffset === -1) {
					flushOutput();
					controller.enqueue(chunk.subarray(offset));
					return;
				}
				if (escapeOffset > offset) {
					flushOutput();
					controller.enqueue(chunk.subarray(offset, escapeOffset));
				}
				escapePending = true;
				offset = escapeOffset + 1;
			}
			flushOutput();
		},
		flush(controller) {
			if (escapePending) {
				controller.error(/* @__PURE__ */ new Error("Truncated RSC completion metadata escape sequence"));
				return;
			}
			if (footerCandidate) {
				const candidate = Uint8Array.from(footerCandidate);
				try {
					parseFooterCandidate(candidate);
				} catch (error) {
					controller.error(error);
				}
			}
		}
	}));
}
/** Remove vinext's internal completion footer before React reads a Flight response. */
function stripRscCompletionMetadataResponse(response) {
	if (response.headers.get("X-Vinext-Rsc-Completion-Metadata") !== "1" || !response.body) return response;
	return new Response(stripRscCompletionMetadata(response.body), {
		headers: response.headers,
		status: response.status,
		statusText: response.statusText
	});
}
//#endregion
export { appendRscCompletionMetadata, extractRscCompletionMetadata, stripRscCompletionMetadata, stripRscCompletionMetadataResponse };
