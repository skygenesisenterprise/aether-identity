import { PRERENDER_REVALIDATE_HEADER } from "../utils/protocol-headers.js";
//#region src/server/revalidation-request.d.ts
export declare function getRevalidateSecret(): string;
export declare function safeEqual(first: string, second: string): boolean;
export declare function isRevalidateSecret(value: string | null | undefined): boolean;
/** Match Next.js: the header value must equal the preview/revalidation secret. */
export declare function isOnDemandRevalidateRequest(headerValue: string | string[] | null | undefined): boolean;
//#endregion
export { PRERENDER_REVALIDATE_HEADER };