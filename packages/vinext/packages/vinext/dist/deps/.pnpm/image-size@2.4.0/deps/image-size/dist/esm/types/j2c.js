//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/j2c.js
const J2C = {
	validate: (view) => view.u32be(0) === 4283432785,
	calculate: (view) => ({
		height: view.u32be(12),
		width: view.u32be(8)
	})
};
//#endregion
export { J2C };
