import { readExifOrientation } from "./exif.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/png.js
const pngSignature = "PNG\r\n\n";
const pngImageHeaderChunkName = "IHDR";
const pngExifChunkName = "eXIf";
const pngFriedChunkName = "CgBI";
function findExifChunk(view) {
	let offset = 8;
	while (offset + 8 < view.byteLength) {
		const length = view.u32be(offset);
		if (view.is(offset + 4, pngExifChunkName)) return offset + 8;
		if (view.is(offset + 4, "IDAT") || view.is(offset + 4, "IEND")) return;
		offset += 12 + length;
	}
}
const PNG = {
	validate(view) {
		if (view.is(1, pngSignature)) {
			if (!(view.is(12, pngFriedChunkName) ? view.is(28, pngImageHeaderChunkName) : view.is(12, pngImageHeaderChunkName))) throw new TypeError("Invalid PNG");
			return true;
		}
		return false;
	},
	calculate(view) {
		if (view.is(12, pngFriedChunkName)) return {
			height: view.u32be(36),
			width: view.u32be(32)
		};
		const exifChunkOffset = findExifChunk(view);
		const orientation = exifChunkOffset ? readExifOrientation(view, exifChunkOffset) : void 0;
		return {
			height: view.u32be(20),
			...orientation ? { orientation } : {},
			width: view.u32be(16)
		};
	}
};
//#endregion
export { PNG };
