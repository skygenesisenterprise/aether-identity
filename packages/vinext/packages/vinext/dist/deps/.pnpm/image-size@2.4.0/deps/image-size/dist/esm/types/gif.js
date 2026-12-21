//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/gif.js
const GIF = {
	validate: (view) => view.is(0, "GIF8") && (view.u8(4) === 55 || view.u8(4) === 57) && view.u8(5) === 97,
	calculate: (view) => ({
		height: view.u16le(8),
		width: view.u16le(6)
	})
};
//#endregion
export { GIF };
