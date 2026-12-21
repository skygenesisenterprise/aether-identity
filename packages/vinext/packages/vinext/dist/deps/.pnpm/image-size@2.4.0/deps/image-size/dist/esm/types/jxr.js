//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/jxr.js
const TAG = {
	WIDTH: 48256,
	HEIGHT: 48257
};
const IFD_ENTRY_SIZE = 12;
const JXR = {
	validate: (view) => view.u32be(0) === 1229569025,
	calculate(view) {
		const ifdOffset = view.u32le(4);
		const entryCount = view.u16le(ifdOffset);
		let width = 0;
		let height = 0;
		for (let i = 0; i < entryCount; i++) {
			const entry = ifdOffset + 2 + i * IFD_ENTRY_SIZE;
			const tag = view.u16le(entry);
			if (tag === TAG.WIDTH) width = view.u32le(entry + 8);
			else if (tag === TAG.HEIGHT) height = view.u32le(entry + 8);
		}
		return {
			width,
			height
		};
	}
};
//#endregion
export { JXR };
