import { toFlightChunks } from "../utils/client-reference-chunks.js";
//#region src/server/app-client-reference-manifest.ts
/**
* Names the chunks each client reference loads in its Flight row, as Next.js
* does, so the browser loads a reference without a registry of every client
* reference in the app (see shims/internal/client-reference-loader.ts). Returns a
* function that wraps @vitejs/plugin-rsc's client manifest, which leaves the
* chunks empty. Without chunk data (development, or `rsc: false`) it returns
* the manifest unchanged.
*/
function createClientReferenceChunksManifest(referenceChunks) {
	if (!referenceChunks) return (manifest) => manifest;
	const flightChunks = referenceChunks.modules.map(toFlightChunks);
	return (manifest) => new Proxy(manifest, { get(target, id, receiver) {
		const entry = Reflect.get(target, id, receiver);
		if (typeof id !== "string" || !entry || typeof entry !== "object") return entry;
		const reference = entry;
		const index = Object.hasOwn(referenceChunks.references, reference.id) ? referenceChunks.references[reference.id] : void 0;
		return index === void 0 ? reference : {
			...reference,
			chunks: flightChunks[index]
		};
	} });
}
/**
* The SSR Flight client's consumer manifest. React's webpack binding loads the
* chunks a client reference's row names before requiring the reference, which
* only the browser can do, so SSR resolves each reference to itself without
* them. A null `moduleLoading` keeps React from preinitializing the chunks as
* classic scripts; SSR preloads them through @vitejs/plugin-rsc instead.
*/
const ssrServerConsumerManifest = {
	moduleMap: new Proxy({}, { get(_target, id) {
		if (typeof id !== "string") return void 0;
		return new Proxy({}, { get(_exports, name) {
			return typeof name === "string" ? {
				id,
				chunks: [],
				name
			} : void 0;
		} });
	} }),
	moduleLoading: null
};
//#endregion
export { createClientReferenceChunksManifest, ssrServerConsumerManifest };
