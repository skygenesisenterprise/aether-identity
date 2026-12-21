import { STATIC_ASSET_CACHE_PATH } from "./static-assets-adapter.shared.js";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isFallbackShellArtifactPath, readPrerenderManifest } from "vinext/internal/server/prerender-manifest";
import { appIsrCacheKey, appIsrFallbackShellKey, pagesIsrCacheKey } from "vinext/internal/server/isr-cache";
import { extractVinextNextDataJson } from "vinext/internal/client/vinext-next-data";
import { normalizePregeneratedPathname } from "vinext/internal/server/pregenerated-concrete-paths";
import { getAppRouteOutputPath, getOutputPath, getRscOutputPath } from "vinext/internal/utils/prerender-output-paths";
//#region src/cache/static-assets-adapter.build.ts
function cacheAssetId(key) {
	return createHash("sha256").update(key).digest("hex");
}
function pagesCacheKey(pathname, locale, buildId) {
	let pagesPathname = new URL(`https://vinext.invalid${pathname}`).pathname;
	if (locale) {
		const prefix = `/${locale}`;
		if (pagesPathname === prefix) pagesPathname = "/";
		else if (pagesPathname.startsWith(`${prefix}/`)) pagesPathname = pagesPathname.slice(prefix.length);
	}
	return pagesIsrCacheKey(pagesPathname, buildId, locale ? `locale:${locale}` : void 0);
}
function cacheControl(route) {
	if (route.revalidate === void 0) return void 0;
	return {
		revalidate: route.revalidate,
		...route.expire === void 0 ? {} : { expire: route.expire },
		...route.stale === void 0 ? {} : { stale: route.stale }
	};
}
function writeCacheAsset(outputDir, index, key, kind, sourcePath, route, contents) {
	if (!fs.existsSync(sourcePath)) return false;
	const id = cacheAssetId(key);
	const extension = kind;
	const policy = cacheControl(route);
	const headers = kind !== "rsc" ? route.headers : route.responseStatus !== void 0 && route.headers?.location !== void 0 ? { location: route.headers.location } : void 0;
	const metadata = {
		kind,
		lastModified: fs.statSync(sourcePath).mtimeMs,
		...policy ? { cacheControl: policy } : {},
		...headers ? { headers } : {},
		...route.responseStatus !== void 0 ? { status: route.responseStatus } : {}
	};
	fs.mkdirSync(outputDir, { recursive: true });
	const outputPath = path.join(outputDir, `${id}.${extension}`);
	if (contents === void 0) fs.copyFileSync(sourcePath, outputPath);
	else fs.writeFileSync(outputPath, contents);
	index[id] = metadata;
	return true;
}
/** Package prerender output from both routers as immutable Workers Static Assets. */
function finalizeStaticAssetsPrerenderOutput(root, options = {}) {
	const serverDir = path.join(root, "dist", "server");
	const prerenderDir = path.join(serverDir, "prerendered-routes");
	const outputDir = path.join(options.clientOutDir ?? path.join(root, "dist", "client"), STATIC_ASSET_CACHE_PATH.replace(/^\//, ""));
	fs.rmSync(outputDir, {
		recursive: true,
		force: true
	});
	const manifest = readPrerenderManifest(path.join(serverDir, "vinext-prerender.json"));
	if (!manifest?.buildId || !manifest.routes || !fs.existsSync(prerenderDir)) return 0;
	const index = {};
	let count = 0;
	for (const route of manifest.routes) {
		if (route.status !== "rendered") continue;
		if (typeof route.revalidate === "number" && route.revalidate <= 0) continue;
		const pathname = route.path ?? route.route;
		const cachePathname = normalizePregeneratedPathname(pathname);
		if (route.router === "app") {
			const appKey = isFallbackShellArtifactPath(pathname, route) ? appIsrFallbackShellKey : appIsrCacheKey;
			count += Number(writeCacheAsset(outputDir, index, appKey(cachePathname, "html", manifest.buildId), "html", path.join(prerenderDir, getOutputPath(pathname, manifest.trailingSlash ?? false)), route));
			count += Number(writeCacheAsset(outputDir, index, appKey(cachePathname, "rsc", manifest.buildId), "rsc", path.join(prerenderDir, getRscOutputPath(pathname)), route));
		} else if (route.router === "pages") {
			const sourcePath = path.join(prerenderDir, getOutputPath(pathname, manifest.trailingSlash ?? false));
			if (!fs.existsSync(sourcePath)) continue;
			const html = fs.readFileSync(sourcePath, "utf8");
			const key = pagesCacheKey(pathname, route.locale, manifest.buildId);
			if (route.notFound) {
				count += Number(writeCacheAsset(outputDir, index, key, "not-found", sourcePath, route, "null"));
				continue;
			}
			if (route.redirectProps) {
				count += Number(writeCacheAsset(outputDir, index, key, "redirect", sourcePath, route, JSON.stringify(route.redirectProps)));
				continue;
			}
			const json = extractVinextNextDataJson(html);
			if (json === null) continue;
			const nextData = JSON.parse(json);
			if (nextData.gsp !== true && nextData.autoExport !== true) continue;
			if (!nextData.props || typeof nextData.props !== "object") throw new Error(`[vinext] Missing prerendered Pages props for ${pathname}`);
			count += Number(writeCacheAsset(outputDir, index, pagesCacheKey(pathname, nextData.locale ?? route.locale, manifest.buildId), "pages", sourcePath, {
				...route,
				responseStatus: route.route === "/404" ? 404 : route.route === "/500" ? 500 : route.responseStatus ?? 200
			}, JSON.stringify({
				html,
				pageData: nextData.props
			})));
		} else if (route.router === "metadata") count += Number(writeCacheAsset(outputDir, index, appIsrCacheKey(cachePathname, "route", manifest.buildId), "route", path.join(prerenderDir, getAppRouteOutputPath(pathname)), route));
	}
	if (count > 0) fs.writeFileSync(path.join(outputDir, "index.json"), JSON.stringify(index));
	return count;
}
//#endregion
export { finalizeStaticAssetsPrerenderOutput };
