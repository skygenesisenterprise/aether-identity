import { View } from "./types/view.js";
import { typeHandlers } from "./types/index.js";
import { detector } from "./detector.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/lookup.js
const globalOptions = { disabledTypes: [] };
function imageSize(input) {
	const view = View.from(input);
	const type = detector(view);
	if (typeof type !== "undefined") {
		if (globalOptions.disabledTypes.indexOf(type) > -1) throw new TypeError(`disabled file type: ${type}`);
		let size;
		try {
			size = typeHandlers.get(type)?.calculate(view);
		} catch (err) {
			if (!(err instanceof RangeError)) throw err;
			throw new TypeError(`Invalid ${type}, input is truncated`);
		}
		if (size !== void 0) {
			size.type = size.type ?? type;
			if (size.images && size.images.length > 1) {
				const largestImage = size.images.reduce((largest, current) => {
					return current.width * current.height > largest.width * largest.height ? current : largest;
				}, size.images[0]);
				size.width = largestImage.width;
				size.height = largestImage.height;
			}
			return size;
		}
	}
	throw new TypeError(`unsupported file type: ${type}`);
}
//#endregion
export { imageSize };
