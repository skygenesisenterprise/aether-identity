import { NextI18nConfig } from "../config/next-config.js";
//#region src/server/shared-cache-identity.d.ts
/** The core cache identity the configured adapter keys shared dispatches by, if any. */
export declare function adapterSharedCacheIdentity(): "host-free" | "query-free" | null;
/** Whether the configured adapter keys shared dispatches by a core cache identity. */
export declare function adapterUsesSharedCacheIdentity(): boolean;
/**
 * Whether a Pages page's response is one for every host, as Next.js serves a
 * getStaticProps page and an automatically static page. A page without data
 * functions is rendered per request when its getInitialProps or a custom
 * _app's runs, and may read the host, so it keeps the host in its key.
 */
export declare function pagesPageSharesAcrossHosts(route: {
  dataKind?: string;
  runsInitialProps?: boolean;
} | null | undefined): boolean;
/**
 * The origin a shared Pages page identity names. A static Pages render reads
 * the host only to select a configured i18n domain, so the identity keeps that
 * domain, as vinext's Pages ISR key does, and every other host shares one entry.
 */
export declare function pagesCacheIdentityOrigin(requestUrl: string, i18nConfig: NextI18nConfig | null | undefined): string;
//#endregion