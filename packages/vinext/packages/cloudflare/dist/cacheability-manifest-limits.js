//#region src/cacheability-manifest-limits.ts
const MAX_CACHEABILITY_MANIFEST_BYTES = 2097152;
function cacheabilityManifestByteLimitError(manifestBytes, limit = MAX_CACHEABILITY_MANIFEST_BYTES) {
	return /* @__PURE__ */ new Error(`Two-stage CDN warming produced a ${manifestBytes}-byte route-pattern cacheability manifest; the limit is ${limit} bytes. Reduce the number or length of route patterns, or split the deployment before retrying.`);
}
//#endregion
export { MAX_CACHEABILITY_MANIFEST_BYTES, cacheabilityManifestByteLimitError };
