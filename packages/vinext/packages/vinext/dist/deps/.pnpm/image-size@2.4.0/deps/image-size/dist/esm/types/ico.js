//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/ico.js
const TYPE_ICON = 1;
const SIZE_HEADER = 6;
const SIZE_IMAGE_ENTRY = 16;
function getSizeFromOffset(view, offset) {
	const value = view.u8(offset);
	return value === 0 ? 256 : value;
}
function getImageSize(view, imageIndex) {
	const offset = SIZE_HEADER + imageIndex * SIZE_IMAGE_ENTRY;
	return {
		height: getSizeFromOffset(view, offset + 1),
		width: getSizeFromOffset(view, offset)
	};
}
const ICO = {
	validate(view) {
		const reserved = view.u16le(0);
		const imageCount = view.u16le(4);
		if (reserved !== 0 || imageCount === 0) return false;
		return view.u16le(2) === TYPE_ICON;
	},
	calculate(view) {
		const nbImages = view.u16le(4);
		if (SIZE_HEADER + nbImages * SIZE_IMAGE_ENTRY > view.byteLength) throw new TypeError("Invalid ICO");
		const imageSize = getImageSize(view, 0);
		if (nbImages === 1) return imageSize;
		const images = [];
		for (let imageIndex = 0; imageIndex < nbImages; imageIndex += 1) images.push(getImageSize(view, imageIndex));
		return {
			width: imageSize.width,
			height: imageSize.height,
			images
		};
	}
};
//#endregion
export { ICO };
