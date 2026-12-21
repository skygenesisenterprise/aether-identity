//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/webp.js
function calculateExtended(view) {
	return {
		height: 1 + view.u24le(27),
		width: 1 + view.u24le(24)
	};
}
function calculateLossless(view) {
	return {
		height: 1 + ((view.u8(24) & 15) << 10 | view.u8(23) << 2 | (view.u8(22) & 192) >> 6),
		width: 1 + ((view.u8(22) & 63) << 8 | view.u8(21))
	};
}
function calculateLossy(view) {
	return {
		height: view.i16le(28) & 16383,
		width: view.i16le(26) & 16383
	};
}
const WEBP = {
	validate(view) {
		return view.is(0, "RIFF") && view.is(8, "WEBP") && view.is(12, "VP8");
	},
	calculate(view) {
		if (view.is(12, "VP8X")) {
			const extendedHeader = view.u8(20);
			const validStart = (extendedHeader & 192) === 0;
			const validEnd = (extendedHeader & 1) === 0;
			if (validStart && validEnd) return calculateExtended(view);
			throw new TypeError("Invalid WebP");
		}
		if (view.is(12, "VP8 ") && view.u8(20) !== 47) return calculateLossy(view);
		const signature = view.u8(23) !== 157 || view.u8(24) !== 1 || view.u8(25) !== 42;
		if (view.is(12, "VP8L") && signature) return calculateLossless(view);
		throw new TypeError("Invalid WebP");
	}
};
//#endregion
export { WEBP };
