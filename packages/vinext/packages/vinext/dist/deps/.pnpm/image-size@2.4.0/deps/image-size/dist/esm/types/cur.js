import { ICO } from "./ico.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/cur.js
const TYPE_CURSOR = 2;
const CUR = {
	validate(view) {
		const reserved = view.u16le(0);
		const imageCount = view.u16le(4);
		if (reserved !== 0 || imageCount === 0) return false;
		return view.u16le(2) === TYPE_CURSOR;
	},
	calculate: (view) => ICO.calculate(view)
};
//#endregion
export { CUR };
