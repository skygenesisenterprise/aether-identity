//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/dds.js
const DDS = {
	validate: (view) => view.u32le(0) === 542327876,
	calculate: (view) => ({
		height: view.u32le(12),
		width: view.u32le(16)
	})
};
//#endregion
export { DDS };
