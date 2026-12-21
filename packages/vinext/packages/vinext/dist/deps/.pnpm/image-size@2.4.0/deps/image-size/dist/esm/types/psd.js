//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/psd.js
const PSD = {
	validate: (view) => view.is(0, "8BPS"),
	calculate: (view) => ({
		height: view.u32be(14),
		width: view.u32be(18)
	})
};
//#endregion
export { PSD };
