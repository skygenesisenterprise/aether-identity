import { findBox } from "./utils.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/jp2.js
const JP2 = {
	validate(view) {
		if (!view.is(4, "jP  ")) return false;
		const ftypBox = findBox(view, "ftyp", 0);
		if (!ftypBox) return false;
		return view.is(ftypBox.offset + 8, "jp2 ");
	},
	calculate(view) {
		const jp2hBox = findBox(view, "jp2h", 0);
		const ihdrBox = jp2hBox && findBox(view, "ihdr", jp2hBox.offset + 8);
		if (ihdrBox) return {
			height: view.u32be(ihdrBox.offset + 8),
			width: view.u32be(ihdrBox.offset + 12)
		};
		throw new TypeError("Unsupported JPEG 2000 format");
	}
};
//#endregion
export { JP2 };
