//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/ktx.js
const KTX = {
	validate: (view) => view.is(1, "KTX 11") || view.is(1, "KTX 20"),
	calculate: (view) => {
		const type = view.u8(5) === 49 ? "ktx" : "ktx2";
		const offset = type === "ktx" ? 36 : 20;
		return {
			height: view.u32le(offset + 4),
			width: view.u32le(offset),
			type
		};
	}
};
//#endregion
export { KTX };
