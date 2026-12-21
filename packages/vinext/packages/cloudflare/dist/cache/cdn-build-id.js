//#region src/cache/cdn-build-id.ts
/** Build identity stamped by the Cloudflare CDN adapter on page responses. */
const VINEXT_CDN_BUILD_ID_HEADER = "X-Vinext-Build-Id";
/** Opaque identity shared by every server entry emitted by one vite build. */
function getVinextCdnBuildIdentity() {
	return process.env.__VINEXT_RSC_BUILD_IDENTITY || process.env.__VINEXT_BUILD_ID || null;
}
//#endregion
export { VINEXT_CDN_BUILD_ID_HEADER, getVinextCdnBuildIdentity };
