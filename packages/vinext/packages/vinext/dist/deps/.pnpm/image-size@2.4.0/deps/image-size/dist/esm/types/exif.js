//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/exif.js
const EXIF_TAG = { ORIENTATION: 274 };
const EXIF_TYPE = {
	BYTE: 1,
	ASCII: 2,
	SHORT: 3,
	LONG: 4,
	RATIONAL: 5
};
const readExif = (view, offset = 0, wanted = Object.values(EXIF_TAG)) => {
	const le = view.is(offset, "II");
	if (!le && !view.is(offset, "MM")) return void 0;
	if (offset + 8 > view.byteLength) return void 0;
	const ifdOffset = view.getUint32(offset + 4, le);
	if (offset + ifdOffset + 2 > view.byteLength) return void 0;
	const entryCount = view.getUint16(offset + ifdOffset, le);
	const firstEntry = offset + ifdOffset + 2;
	if (firstEntry + entryCount * 12 > view.byteLength) return void 0;
	const tags = {};
	for (let i = 0; i < entryCount; i++) {
		const entry = firstEntry + i * 12;
		const tag = view.getUint16(entry, le);
		if (!wanted.includes(tag)) continue;
		const type = view.getUint16(entry + 2, le);
		if (type !== EXIF_TYPE.SHORT && type !== EXIF_TYPE.LONG) continue;
		if (view.getUint32(entry + 4, le) !== 1) continue;
		tags[tag] = type === EXIF_TYPE.SHORT ? view.getUint16(entry + 8, le) : view.getUint32(entry + 8, le);
	}
	return {
		byteOrder: le ? "little-endian" : "big-endian",
		tags
	};
};
const readExifOrientation = (view, offset = 0) => readExif(view, offset)?.tags[EXIF_TAG.ORIENTATION];
//#endregion
export { EXIF_TAG, EXIF_TYPE, readExif, readExifOrientation };
