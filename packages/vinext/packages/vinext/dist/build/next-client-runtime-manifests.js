import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { getSortedRoutes } from "../routing/route-validation.js";
import { toClientRewrites } from "../client/client-rewrites.js";
import fs from "node:fs";
//#region src/build/next-client-runtime-manifests.ts
/**
* Next.js page key for a `pages/` file, e.g. "/posts/[id]". Keeps the raw file
* name (no decoding), so `pages/caf%C3%A9.js` stays "/caf%C3%A9".
* Ported from Next.js: packages/next/src/build/route-discovery.ts (`getPageFromPath`).
*/
function getPagesManifestPage(pagesDir, filePath, matcher) {
	const page = `/${matcher.stripExtension(path.relative(pagesDir, filePath))}`;
	const withoutIndex = page.endsWith("/index") ? page.slice(0, -6) : page;
	return withoutIndex === "" ? "/" : withoutIndex;
}
function buildNextClientBuildManifestContent(rewrites, pages) {
	const manifest = {
		__rewrites: toClientRewrites(rewrites),
		sortedPages: getSortedRoutes([
			...pages,
			"/_app",
			"/_error"
		])
	};
	return `self.__BUILD_MANIFEST = ${JSON.stringify(manifest)};self.__BUILD_MANIFEST_CB && self.__BUILD_MANIFEST_CB()`;
}
function buildNextClientSsgManifestContent() {
	return "self.__SSG_MANIFEST=new Set;self.__SSG_MANIFEST_CB&&self.__SSG_MANIFEST_CB()";
}
function emitNextClientRuntimeManifests(options) {
	const manifestDir = path.join(options.clientDir, options.assetsSubdir, options.buildId);
	fs.mkdirSync(manifestDir, { recursive: true });
	fs.writeFileSync(path.join(manifestDir, "_buildManifest.js"), buildNextClientBuildManifestContent(options.rewrites, options.pages), "utf-8");
	fs.writeFileSync(path.join(manifestDir, "_ssgManifest.js"), buildNextClientSsgManifestContent(), "utf-8");
}
//#endregion
export { buildNextClientBuildManifestContent, buildNextClientSsgManifestContent, emitNextClientRuntimeManifests, getPagesManifestPage };
