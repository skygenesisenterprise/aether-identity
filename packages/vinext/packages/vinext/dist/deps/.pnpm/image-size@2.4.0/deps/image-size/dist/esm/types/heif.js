import { findBox, fourCC } from "./utils.js";
//#region ../../../../node_modules/.pnpm/image-size@2.4.0/node_modules/image-size/dist/esm/types/heif.js
const BRAND_CODES = new Map(Object.keys({
	avif: "avif",
	avis: "avif",
	mif1: "heif",
	msf1: "heif",
	heic: "heic",
	heix: "heic",
	hevc: "heic",
	hevx: "heic"
}).map((brand) => [fourCC(brand), brand]));
const applyClap = (view, clapBox, maxWidth, maxHeight) => {
	if (clapBox.size < 40) return void 0;
	const widthN = view.u32be(clapBox.offset + 8);
	const widthD = view.u32be(clapBox.offset + 12);
	const heightN = view.u32be(clapBox.offset + 16);
	const heightD = view.u32be(clapBox.offset + 20);
	if (widthD === 0 || heightD === 0) return void 0;
	const width = Math.round(widthN / widthD);
	const height = Math.round(heightN / heightD);
	if (width <= 0 || height <= 0) return void 0;
	if (width > maxWidth || height > maxHeight) return void 0;
	return {
		width,
		height
	};
};
const toOrientation = (irot, imir) => {
	const rotation = irot ?? 0;
	if (imir === void 0) return [
		1,
		8,
		3,
		6
	][rotation];
	if (imir === 0) return [
		2,
		5,
		4,
		7
	][rotation];
	return [
		4,
		7,
		2,
		5
	][rotation];
};
const findAssociated = (associations, byIndex) => {
	if (!byIndex) return void 0;
	for (const index of associations) {
		const value = byIndex.get(index);
		if (value !== void 0) return value;
	}
};
const readItemAssociations = (view, metaBox, iprpBox, ipcoBox) => {
	if (!metaBox || !iprpBox) return void 0;
	const ipmaBox = findBox(view, "ipma", ipcoBox.offset + ipcoBox.size);
	if (!ipmaBox) return void 0;
	if (ipmaBox.offset + ipmaBox.size > iprpBox.offset + iprpBox.size) return;
	const flags = view.u8(ipmaBox.offset + 11);
	const entries = view.u32be(ipmaBox.offset + 12);
	let offset = ipmaBox.offset + 16;
	const byItem = /* @__PURE__ */ new Map();
	for (let i = 0; i < entries && offset < view.byteLength; i++) {
		if (offset + 2 > view.byteLength) return void 0;
		const id = flags & 1 ? view.u32be(offset) : view.u16be(offset);
		offset += flags & 1 ? 4 : 2;
		if (offset + 1 > view.byteLength) return void 0;
		const count = view.u8(offset);
		offset += 1;
		const associations = [];
		for (let j = 0; j < count && offset < view.byteLength; j++) if (flags & 1) {
			if (offset + 2 > view.byteLength) return void 0;
			associations.push(view.u16be(offset) & 32767);
			offset += 2;
		} else {
			associations.push(view.u8(offset) & 127);
			offset += 1;
		}
		byItem.set(id, associations);
	}
	return byItem;
};
const findAssociationsForProperty = (byItem) => {
	const byProperty = /* @__PURE__ */ new Map();
	if (byItem) {
		for (const associations of byItem.values()) for (const index of associations) if (!byProperty.has(index)) byProperty.set(index, associations);
	}
	return (propertyIndex) => byProperty.get(propertyIndex);
};
const recordSequentialClap = (ispeClaps, clapBox) => {
	if (ispeClaps.length > 0 && !ispeClaps[ispeClaps.length - 1]) ispeClaps[ispeClaps.length - 1] = clapBox;
};
const HEIF = {
	validate(view) {
		if (!view.is(4, "ftyp")) return false;
		const ftypBox = findBox(view, "ftyp", 0);
		if (!ftypBox) return false;
		return BRAND_CODES.has(view.u32be(ftypBox.offset + 8));
	},
	calculate(view) {
		const metaBox = findBox(view, "meta", 0);
		const iprpBox = metaBox && findBox(view, "iprp", metaBox.offset + 12);
		const ipcoBox = iprpBox && findBox(view, "ipco", iprpBox.offset + 8);
		if (!ipcoBox) throw new TypeError("Invalid HEIF, no ipco box found");
		const type = BRAND_CODES.get(view.u32be(8));
		const images = [];
		const rawSizes = [];
		const ispeIndices = [];
		const ispeClaps = [];
		const clapByIndex = /* @__PURE__ */ new Map();
		let orientation = 1;
		let offset = ipcoBox.offset + 8;
		const end = ipcoBox.offset + ipcoBox.size;
		let pendingIrot;
		let pendingImir;
		let irotByIndex;
		let imirByIndex;
		let propertyIndex = 1;
		while (offset + 8 <= end) {
			const size = view.u32be(offset);
			if (size < 8 || offset + size > end) break;
			if (view.is(offset + 4, "ispe")) {
				if (size < 20) throw new TypeError("Invalid HEIF");
				const rawWidth = view.u32be(offset + 12);
				const rawHeight = view.u32be(offset + 16);
				orientation = toOrientation(pendingIrot, pendingImir);
				const raw = {
					height: rawHeight,
					width: rawWidth
				};
				images.push(raw);
				rawSizes.push(raw);
				ispeClaps.push(void 0);
				ispeIndices.push(propertyIndex);
				pendingIrot = void 0;
				pendingImir = void 0;
			} else if (view.is(offset + 4, "clap")) {
				const clapBox = {
					offset,
					size
				};
				clapByIndex.set(propertyIndex, clapBox);
				recordSequentialClap(ispeClaps, clapBox);
			} else if (view.is(offset + 4, "irot")) {
				const angle = view.u8(offset + 8) & 3;
				pendingIrot = angle;
				if (!irotByIndex) irotByIndex = /* @__PURE__ */ new Map();
				irotByIndex.set(propertyIndex, angle);
			} else if (view.is(offset + 4, "imir")) {
				const axis = view.u8(offset + 8) & 1;
				pendingImir = axis;
				if (!imirByIndex) imirByIndex = /* @__PURE__ */ new Map();
				imirByIndex.set(propertyIndex, axis);
			}
			propertyIndex++;
			offset += size;
		}
		const itemAssociations = readItemAssociations(view, metaBox, iprpBox, ipcoBox);
		const associationsForProperty = findAssociationsForProperty(itemAssociations);
		const pitmBox = metaBox && findBox(view, "pitm", metaBox.offset + 12);
		const primaryItemId = pitmBox ? view.u8(pitmBox.offset + 8) === 0 ? view.u16be(pitmBox.offset + 12) : view.u32be(pitmBox.offset + 12) : void 0;
		const primaryAssociations = primaryItemId !== void 0 ? itemAssociations?.get(primaryItemId) : void 0;
		for (let i = 0; i < images.length; i++) {
			const associations = associationsForProperty(ispeIndices[i]);
			const clapBox = associations ? findAssociated(associations, clapByIndex) : ispeClaps[i];
			const raw = rawSizes[i];
			images[i] = clapBox ? applyClap(view, clapBox, raw.width, raw.height) ?? raw : raw;
		}
		if (primaryAssociations) {
			const irot = findAssociated(primaryAssociations, irotByIndex);
			const imir = findAssociated(primaryAssociations, imirByIndex);
			if (irot !== void 0 || imir !== void 0) orientation = toOrientation(irot, imir);
		}
		if (images.length === 0) throw new TypeError("Invalid HEIF, no sizes found");
		return {
			width: images[0].width,
			height: images[0].height,
			orientation,
			type,
			...images.length > 1 ? { images } : {}
		};
	}
};
//#endregion
export { HEIF };
