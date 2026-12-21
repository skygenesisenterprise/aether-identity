import { detectDomainLocale, normalizeDomainHostname } from "../utils/domain-locale.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { VINEXT_CACHE_IDENTITY_ORIGIN } from "./multi-stage.js";
//#region src/server/shared-cache-identity.ts
/** The core cache identity the configured adapter keys shared dispatches by, if any. */
function adapterSharedCacheIdentity() {
	const adapter = getCdnCacheAdapter();
	if (adapter.requiresCompletedResponseAdmission !== true) return null;
	return adapter.responseStageCacheIdentity ?? null;
}
/** Whether the configured adapter keys shared dispatches by a core cache identity. */
function adapterUsesSharedCacheIdentity() {
	return adapterSharedCacheIdentity() !== null;
}
/**
* Whether a Pages page's response is one for every host, as Next.js serves a
* getStaticProps page and an automatically static page. A page without data
* functions is rendered per request when its getInitialProps or a custom
* _app's runs, and may read the host, so it keeps the host in its key.
*/
function pagesPageSharesAcrossHosts(route) {
	if (route?.dataKind === "static") return true;
	return route?.dataKind === "none" && route.runsInitialProps !== true;
}
/**
* The origin a shared Pages page identity names. A static Pages render reads
* the host only to select a configured i18n domain, so the identity keeps that
* domain, as vinext's Pages ISR key does, and every other host shares one entry.
*/
function pagesCacheIdentityOrigin(requestUrl, i18nConfig) {
	const domainLocale = detectDomainLocale(i18nConfig?.domains, new URL(requestUrl).hostname);
	if (!domainLocale) return VINEXT_CACHE_IDENTITY_ORIGIN;
	return `${domainLocale.http ? "http" : "https"}://${normalizeDomainHostname(domainLocale.domain)}`;
}
//#endregion
export { adapterSharedCacheIdentity, adapterUsesSharedCacheIdentity, pagesCacheIdentityOrigin, pagesPageSharesAcrossHosts };
