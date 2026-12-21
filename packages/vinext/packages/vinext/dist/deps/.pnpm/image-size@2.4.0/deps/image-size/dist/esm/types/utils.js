//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/utils.js
const BOX_HEADER_SIZE = 8;
const EXTENDED_BOX_HEADER_SIZE = 16;
const fourCC = (text) => text.charCodeAt(0) << 24 | text.charCodeAt(1) << 16 | text.charCodeAt(2) << 8 | text.charCodeAt(3);
function readBox(view, offset, boxCode) {
	const remaining = view.byteLength - offset;
	if (remaining < BOX_HEADER_SIZE) return void 0;
	const sizeField = view.u32be(offset);
	let boxSize;
	if (sizeField === 1) {
		if (remaining < EXTENDED_BOX_HEADER_SIZE) return void 0;
		const largeSize = view.u64be(offset + 8);
		if (largeSize < BigInt(EXTENDED_BOX_HEADER_SIZE) || largeSize > BigInt(remaining)) return;
		boxSize = Number(largeSize);
	} else if (sizeField === 0) boxSize = remaining;
	else boxSize = sizeField;
	if (remaining < boxSize) return void 0;
	return {
		offset,
		size: boxSize,
		matches: view.u32be(offset + 4) === boxCode
	};
}
function findBox(view, boxName, startOffset) {
	const boxCode = fourCC(boxName);
	let currentOffset = startOffset;
	while (currentOffset < view.byteLength) {
		if (view.byteLength - currentOffset < BOX_HEADER_SIZE) break;
		const box = readBox(view, currentOffset, boxCode);
		if (!box) break;
		if (box.matches) return {
			name: boxName,
			offset: box.offset,
			size: box.size
		};
		currentOffset += Math.max(box.size, BOX_HEADER_SIZE);
	}
}
//#endregion
export { findBox, fourCC };
