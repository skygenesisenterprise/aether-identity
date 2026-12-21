//#region src/utils/client-reference-chunks.ts
/**
* How the browser loads a chunk a Flight row names. React passes the loader
* only the chunk id, so the id is the kind followed by the URL.
*/
const CLIENT_REFERENCE_CHUNK_KIND = {
	/**
	* The chunk that registers the reference, imported once the stylesheets
	* its id lists after its URL have loaded.
	*/
	module: "m",
	/** A JS chunk to modulepreload: the module chunk, or one it imports. */
	preload: "p"
};
/** Separates the URLs in a module chunk's id. A URL can't hold a raw newline. */
const CLIENT_REFERENCE_CHUNK_URL_SEPARATOR = "\n";
/**
* React's webpack Flight binding takes a client reference's chunks as
* `[chunkId, filename, ...]` pairs. Only the id reaches the browser's chunk
* loader, so the filenames are left empty. The module chunk's id lists its
* stylesheets, so the loader can link them before the chunk evaluates, as
* Vite's preload helper does.
*/
function toFlightChunks(module) {
	const chunks = [CLIENT_REFERENCE_CHUNK_KIND.module + [module.file, ...module.css].join("\n"), ""];
	for (const file of module.imports) chunks.push(CLIENT_REFERENCE_CHUNK_KIND.preload + file, "");
	return chunks;
}
//#endregion
export { CLIENT_REFERENCE_CHUNK_KIND, CLIENT_REFERENCE_CHUNK_URL_SEPARATOR, toFlightChunks };
