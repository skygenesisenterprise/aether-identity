//#region src/server/image-animation.ts
const PNG_SIGNATURE = [
	137,
	80,
	78,
	71,
	13,
	10,
	26,
	10
];
const WEBP_FOURCC = [
	87,
	69,
	66,
	80
];
const WEBP_ANIM_CHUNK = [
	65,
	78,
	73,
	77
];
function bytesAt(bytes, offset, expected) {
	return expected.every((byte, index) => bytes[offset + index] === byte);
}
function ascii(bytes, start, end) {
	return String.fromCharCode(...bytes.subarray(start, end));
}
/** Length of a run of GIF data sub-blocks, including its zero terminator. */
async function gifDataBlocksLength(source, offset) {
	let length = 0;
	for (;;) {
		const size = await source.byte(offset + length) ?? 0;
		if (size === 0) return length + 1;
		length += size + 1;
	}
}
async function isAnimatedGif(source, head) {
	let hasColorTable = head[10] & 128;
	let colorTableSize = head[10] & 7;
	let offset = 13 + (hasColorTable ? 3 * 2 ** (colorTableSize + 1) : 0);
	let frames = 0;
	while (frames < 2) switch (await source.byte(offset) ?? 59) {
		case 44: {
			frames += 1;
			const flags = await source.byte(offset + 9) ?? 0;
			hasColorTable = flags & 128;
			colorTableSize = flags & 7;
			offset += 10 + (hasColorTable ? 3 * 2 ** (colorTableSize + 1) : 0);
			offset += await gifDataBlocksLength(source, offset + 1) + 1;
			break;
		}
		case 33:
			offset += 2;
			offset += await gifDataBlocksLength(source, offset);
			break;
		default: return false;
	}
	return true;
}
/** An APNG has an `acTL` chunk before its first `IDAT`, and `fdAT` frames after. */
async function isAnimatedPng(source) {
	let hasAnimationControl = false;
	let hasImageData = false;
	let hasFrameData = false;
	let previousChunk = null;
	let offset = 8;
	for (;;) {
		const header = await source.bytes(offset, 8);
		if (header.byteLength < 8) break;
		const length = new DataView(header.buffer).getUint32(0);
		const chunk = ascii(header, 4, 8);
		switch (chunk) {
			case "acTL":
				hasAnimationControl = true;
				break;
			case "IDAT":
				if (!hasAnimationControl) return false;
				if (previousChunk !== "fcTL" && previousChunk !== "IDAT") return false;
				hasImageData = true;
				break;
			case "fdAT":
				if (!hasImageData) return false;
				if (previousChunk !== "fcTL" && previousChunk !== "fdAT") return false;
				hasFrameData = true;
		}
		previousChunk = chunk;
		offset += 12 + length;
	}
	return hasAnimationControl && hasImageData && hasFrameData;
}
/** Bytes of a WebP source searched per read. */
const WEBP_SCAN_STEP = 65536;
/** Like is-animated, any `ANIM` in a WebP source marks it animated. */
async function isAnimatedWebp(source) {
	const first = WEBP_ANIM_CHUNK[0];
	const readLength = WEBP_SCAN_STEP + WEBP_ANIM_CHUNK.length - 1;
	for (let start = 0;; start += WEBP_SCAN_STEP) {
		const bytes = await source.bytes(start, readLength);
		for (let offset = 0; offset < bytes.length; offset++) if (bytes[offset] === first && bytesAt(bytes, offset, WEBP_ANIM_CHUNK)) return true;
		if (bytes.length < readLength) return false;
	}
}
/**
* Whether a source is an animated GIF, PNG or WebP, judged by its signature.
* The source is parsed as it streams in, so only the bytes a format's check
* needs are read, and none are kept beyond what the reader holds to replay.
*/
async function isAnimatedImage(source) {
	const head = await source.bytes(0, 12);
	if (ascii(head, 0, 3) === "GIF") return isAnimatedGif(source, head);
	if (bytesAt(head, 0, PNG_SIGNATURE)) return isAnimatedPng(source);
	if (bytesAt(head, 8, WEBP_FOURCC)) return isAnimatedWebp(source);
	return false;
}
//#endregion
export { isAnimatedImage };
