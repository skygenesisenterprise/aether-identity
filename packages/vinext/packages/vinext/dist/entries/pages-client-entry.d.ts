import { createValidFileMatcher } from "../routing/file-matcher.js";
import { ResolvedNextConfig } from "../config/next-config.js";
import { StaticMiddlewareMatcher } from "../build/report.js";
import { VinextLinkPrefetchRoute } from "../client/vinext-next-data.js";
//#region src/entries/pages-client-entry.d.ts
export declare function compileClientMiddlewareMatchers(matcher: StaticMiddlewareMatcher | undefined): unknown[] | undefined;
export declare function generateClientEntry(pagesDir: string, nextConfig: ResolvedNextConfig, fileMatcher: ReturnType<typeof createValidFileMatcher>, options?: {
  appPrefetchRoutes?: readonly VinextLinkPrefetchRoute[];
  appRouteHandlers?: readonly VinextLinkPrefetchRoute[];
  instrumentationClientPath?: string | null;
  middlewareMatcher?: StaticMiddlewareMatcher | undefined;
  reactPreamble?: boolean;
}): Promise<string>;
//#endregion