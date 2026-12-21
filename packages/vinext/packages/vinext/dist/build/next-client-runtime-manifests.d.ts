import { ValidFileMatcher } from "../routing/file-matcher.js";
import { ResolvedNextConfig } from "../config/next-config.js";
//#region src/build/next-client-runtime-manifests.d.ts
type EmitNextClientRuntimeManifestsOptions = {
  clientDir: string;
  assetsSubdir: string;
  buildId: string;
  rewrites: ResolvedNextConfig["rewrites"];
  /** Next.js-format paths of every `pages/` page and API route, e.g. "/posts/[id]". */
  pages: readonly string[];
};
/**
 * Next.js page key for a `pages/` file, e.g. "/posts/[id]". Keeps the raw file
 * name (no decoding), so `pages/caf%C3%A9.js` stays "/caf%C3%A9".
 * Ported from Next.js: packages/next/src/build/route-discovery.ts (`getPageFromPath`).
 */
export declare function getPagesManifestPage(pagesDir: string, filePath: string, matcher: Pick<ValidFileMatcher, "stripExtension">): string;
export declare function buildNextClientBuildManifestContent(rewrites: ResolvedNextConfig["rewrites"], pages: readonly string[]): string;
export declare function buildNextClientSsgManifestContent(): string;
export declare function emitNextClientRuntimeManifests(options: EmitNextClientRuntimeManifestsOptions): void;
//#endregion