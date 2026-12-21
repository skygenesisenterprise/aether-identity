import { typeHandlers, types } from "./types/index.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/detector.js
const firstBytes = /* @__PURE__ */ new Map([
	[0, [
		"cur",
		"heif",
		"ico",
		"jp2",
		"jxl",
		"tga"
	]],
	[56, ["psd"]],
	[60, ["svg"]],
	[66, ["bmp"]],
	[68, ["dds"]],
	[71, ["gif"]],
	[73, ["tiff", "jxr"]],
	[77, ["tiff"]],
	[80, ["pnm"]],
	[82, ["webp"]],
	[105, ["icns"]],
	[137, ["png"]],
	[171, ["ktx"]],
	[255, [
		"j2c",
		"jpg",
		"jxl-stream"
	]]
]);
function detector(view) {
	const byte = view.byteLength > 0 ? view.u8(0) : -1;
	const candidates = firstBytes.get(byte);
	const predicate = (type) => {
		try {
			return !!typeHandlers.get(type)?.validate(view);
		} catch (err) {
			if (err instanceof RangeError) return false;
			throw err;
		}
	};
	return candidates?.find(predicate) || types.find(predicate);
}
//#endregion
export { detector };
