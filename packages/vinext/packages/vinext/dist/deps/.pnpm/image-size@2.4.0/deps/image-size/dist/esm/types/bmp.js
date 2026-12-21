//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/bmp.js
const BMP = {
	validate: (view) => view.is(0, "BM"),
	calculate: (view) => ({
		height: Math.abs(view.i32le(22)),
		width: view.u32le(18)
	})
};
//#endregion
export { BMP };
