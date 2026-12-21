import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { appIsrCacheKey, appIsrFallbackShellKey, isrSet, isrSetPrerenderedAppPage } from "./isr-cache.js";
import { addPregeneratedConcretePath, addPregeneratedRoute, clearPregeneratedConcretePaths, normalizePregeneratedPathname } from "./pregenerated-concrete-paths.js";
import { getRenderedAppRoutes, getRenderedMetadataRoutes, isFallbackShellArtifactPath, readPrerenderManifest } from "./prerender-manifest.js";
import { getAppRouteOutputPath, getOutputPath, getRscOutputPath } from "../utils/prerender-output-paths.js";
import { buildAppPageCacheTags, buildAppRouteCacheTags } from "./app-page-cache.js";
import fs from "node:fs";
//#region src/server/seed-cache.ts
/**
* Seed the memory cache from pre-rendered build output.
*
* Reads `vinext-prerender.json` and the corresponding HTML/RSC files from
* `dist/server/prerendered-routes/`, then populates the active CacheHandler
* so pre-rendered pages are served as cache HITs on the very first request
* instead of triggering a full re-render.
*
* This is only useful for the MemoryCacheHandler (the default for Node.js
* production). Persistent backends like KV already retain entries across
* deploys and can be pre-populated from prerendered artifacts.
*
* Consistency model:
* - The manifest is authoritative for which routes were pre-rendered and their
*   revalidation config. The HTML/RSC files on disk are the source of truth
*   for content. Both are produced by the same build and are immutable after
*   the build completes.
* - Cache keys include the buildId, so entries from a previous build are never
*   matched by a new server process (new build = new buildId = new keys).
* - Seeded entries are indistinguishable from entries created by the ISR
*   render path: same cache value shape, same revalidate duration tracking,
*   same cache key construction. The serving path does not know or care
*   whether an entry was seeded or rendered.
*
* Concurrency model:
* - This function runs at startup before the HTTP server begins accepting
*   requests, so there are no concurrent readers during seeding. All I/O is
*   synchronous (readFileSync) which is appropriate for a startup-only path
*   that runs once before the event loop serves traffic.
*/
/**
* Read pre-rendered routes from disk and seed the active CacheHandler.
*
* Call this during production server startup, before any requests are served.
* If the manifest doesn't exist (no prerender phase was run), this is a no-op.
*
* @param serverDir - Path to `dist/server/` (where vinext-prerender.json lives)
* @returns The number of routes seeded (0 if no manifest or no renderable routes).
*/
async function seedMemoryCacheFromPrerender(serverDir, options) {
	clearPregeneratedConcretePaths();
	const manifestPath = path.join(serverDir, "vinext-prerender.json");
	const manifest = readPrerenderManifest(manifestPath);
	if (!manifest) return 0;
	const { buildId, routes } = manifest;
	if (!buildId || !Array.isArray(routes)) return 0;
	const trailingSlash = manifest.trailingSlash ?? false;
	const prerenderDir = path.join(serverDir, "prerendered-routes");
	const writeAppPageEntry = options?.writeAppPageEntry ?? createDefaultAppPageEntryWriter();
	const writeAppRouteEntry = options?.writeAppRouteEntry ?? isrSet;
	let seeded = 0;
	for (const route of routes) if (route.status === "skipped" && route.reason === "empty-static-params") addPregeneratedRoute(route.route);
	const appRoutes = getRenderedAppRoutes(routes);
	for (const route of appRoutes) {
		const concretePathname = route.path ?? route.route;
		const isFallbackShell = isFallbackShellArtifactPath(concretePathname, route);
		if (!isFallbackShell) addPregeneratedConcretePath(route.route, concretePathname);
		const artifactPathname = route.path ?? route.route;
		const cachePathname = normalizePregeneratedPathname(artifactPathname);
		const htmlKey = isFallbackShell ? options?.buildAppPageFallbackShellKey?.(cachePathname, "html") ?? appIsrFallbackShellKey(cachePathname, "html", buildId) : options?.buildAppPageHtmlKey?.(cachePathname) ?? appIsrCacheKey(cachePathname, "html", buildId);
		const rscKey = isFallbackShell ? options?.buildAppPageFallbackShellKey?.(cachePathname, "rsc") ?? appIsrFallbackShellKey(cachePathname, "rsc", buildId) : options?.buildAppPageRscKey?.(cachePathname) ?? appIsrCacheKey(cachePathname, "rsc", buildId);
		const revalidateSeconds = typeof route.revalidate === "number" ? route.revalidate : void 0;
		const expireSeconds = typeof route.expire === "number" ? route.expire : void 0;
		const staleSeconds = typeof route.stale === "number" && route.stale >= 0 ? route.stale : void 0;
		const tags = buildAppPageCacheTags(cachePathname, route.tags ?? []);
		const status = route.responseStatus;
		const location = route.headers?.location;
		const rscHeaders = status !== void 0 && location !== void 0 ? { location } : void 0;
		if (await seedHtml(writeAppPageEntry, prerenderDir, htmlKey, artifactPathname, trailingSlash, route.headers, status, revalidateSeconds, expireSeconds, staleSeconds, tags)) {
			await seedRsc(writeAppPageEntry, prerenderDir, rscKey, artifactPathname, rscHeaders, status, revalidateSeconds, expireSeconds, staleSeconds, tags);
			seeded++;
		}
	}
	for (const route of getRenderedMetadataRoutes(routes)) {
		const artifactPathname = route.path ?? route.route;
		const cachePathname = normalizePregeneratedPathname(artifactPathname);
		const artifactPath = path.join(prerenderDir, getAppRouteOutputPath(artifactPathname));
		if (!fs.existsSync(artifactPath)) continue;
		if (typeof route.revalidate === "number" && route.revalidate <= 0) continue;
		const body = fs.readFileSync(artifactPath);
		const data = {
			kind: "APP_ROUTE",
			body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
			headers: route.headers ?? {},
			status: route.responseStatus ?? 200
		};
		await writeAppRouteEntry(options?.buildAppRouteKey?.(cachePathname) ?? appIsrCacheKey(cachePathname, "route", buildId), data, {
			cacheControl: {
				revalidate: typeof route.revalidate === "number" ? route.revalidate : false,
				...typeof route.expire === "number" ? { expire: route.expire } : {},
				...typeof route.stale === "number" && Number.isFinite(route.stale) && route.stale >= 0 ? { stale: route.stale } : {}
			},
			tags: buildAppRouteCacheTags(cachePathname, route.tags ?? [], route.routeSegments ?? [])
		});
		seeded++;
	}
	return seeded;
}
function createDefaultAppPageEntryWriter() {
	return (key, data, metadata) => isrSetPrerenderedAppPage(key, data, metadata);
}
/**
* Seed the HTML cache entry for a single route.
* Returns true if the file existed and was seeded.
*/
async function seedHtml(writeAppPageEntry, prerenderDir, key, pathname, trailingSlash, headers, status, revalidateSeconds, expireSeconds, staleSeconds, tags) {
	const relPath = getOutputPath(pathname, trailingSlash);
	const fullPath = path.join(prerenderDir, relPath);
	if (!fs.existsSync(fullPath)) return false;
	await writeAppPageEntry(key, {
		kind: "APP_PAGE",
		html: fs.readFileSync(fullPath, "utf-8"),
		rscData: void 0,
		headers,
		postponed: void 0,
		status
	}, {
		expireSeconds,
		revalidateSeconds,
		staleSeconds,
		tags
	});
	return true;
}
/**
* Seed the RSC cache entry for a single route.
* No-op if the .rsc file doesn't exist on disk.
*/
async function seedRsc(writeAppPageEntry, prerenderDir, key, pathname, headers, status, revalidateSeconds, expireSeconds, staleSeconds, tags) {
	const relPath = getRscOutputPath(pathname);
	const fullPath = path.join(prerenderDir, relPath);
	if (!fs.existsSync(fullPath)) return;
	const rscBuffer = fs.readFileSync(fullPath);
	await writeAppPageEntry(key, {
		kind: "APP_PAGE",
		html: "",
		rscData: rscBuffer.buffer.slice(rscBuffer.byteOffset, rscBuffer.byteOffset + rscBuffer.byteLength),
		headers,
		postponed: void 0,
		status
	}, {
		expireSeconds,
		revalidateSeconds,
		staleSeconds,
		tags
	});
}
//#endregion
export { seedMemoryCacheFromPrerender };
