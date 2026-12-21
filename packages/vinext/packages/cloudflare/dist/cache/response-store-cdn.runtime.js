import createCloudflareCdnCacheAdapter from "./cdn-adapter.runtime.js";
import { captureResponseStoreAppPageDocument, captureResponseStoreRscData, deferResponseStoreAdmission, deferResponseStoreNotModified } from "./response-store-data.runtime.js";
//#region src/cache/response-store-cdn.runtime.ts
/** Response Store owns page serving and SWR; vinext only emits admitted response policy. */
var ResponseStoreCdnCacheAdapter = class {
	headers;
	ownsBackgroundRevalidation = false;
	requiresCompletedResponseAdmission = true;
	responseStageCacheIdentity = "query-free";
	responsePolicy;
	constructor(headers) {
		this.headers = headers;
		this.responsePolicy = headers.responsePolicy;
	}
	get(...args) {
		return this.headers.get(...args);
	}
	set(...args) {
		return this.headers.set(...args);
	}
	validateRequest(request) {
		return this.headers.validateRequest?.(request) ?? null;
	}
	buildResponseIdentityHeaders() {
		return this.headers.buildResponseIdentityHeaders?.() ?? {};
	}
	buildResponseHeaders(input) {
		return this.headers.buildResponseHeaders(input);
	}
	deferCompletedPageResponseAdmission(response, complete) {
		return deferResponseStoreAdmission(response, complete);
	}
	captureAppPageRscData(rscData) {
		captureResponseStoreRscData(rscData);
	}
	captureAppPageDocument() {
		return captureResponseStoreAppPageDocument();
	}
	deferNotModifiedResponse() {
		return deferResponseStoreNotModified();
	}
	async revalidateTag() {}
};
function createResponseStoreCdnCacheAdapter(context) {
	return new ResponseStoreCdnCacheAdapter(createCloudflareCdnCacheAdapter(context));
}
//#endregion
export { createResponseStoreCdnCacheAdapter as default };
