import { isrCacheControl, resolveRouteExpireSeconds } from "./isr-cache.js";
import { applyRouteHandlerMiddlewareContext, assertSupportedAppRouteHandlerResponse, buildAppRouteCacheValue, buildRouteHandlerCachedResponse, stripAppRouteHandlerRouteMissMarker } from "./app-route-handler-response.js";
import { makeThenableParams } from "../shims/thenable-params.js";
import { markKnownDynamicAppRoute } from "./app-route-handler-runtime.js";
import { resolveAppRouteHandlerSpecialError } from "./app-route-handler-policy.js";
import { completeAppRouteHandlerResponse, runAppRouteHandler, traceAppRouteHandlerExecution } from "./app-route-handler-execution.js";
//#region src/server/app-route-handler-cache.ts
const EMPTY_PARAMS = Object.freeze({});
function getCachedAppRouteValue(entry) {
	return entry?.value.value && entry.value.value.kind === "APP_ROUTE" ? entry.value.value : null;
}
async function readAppRouteHandlerCacheResponse(options) {
	const routeKey = options.isrRouteKey(options.cleanPathname);
	try {
		const cached = await options.isrGet(routeKey);
		const cachedValue = getCachedAppRouteValue(cached);
		if (cached?.isExpired) {
			options.isrDebug?.("MISS (expired route)", options.cleanPathname);
			return null;
		}
		if (cachedValue && !cached?.isStale) {
			options.isrDebug?.("HIT (route)", options.cleanPathname);
			options.clearRequestContext();
			return applyRouteHandlerMiddlewareContext(buildRouteHandlerCachedResponse(cachedValue, {
				cacheState: "HIT",
				cacheControl: cached?.value.cacheControl,
				expireSeconds: options.expireSeconds,
				isHead: options.isAutoHead,
				revalidateSeconds: options.revalidateSeconds
			}), options.middlewareContext, { appendResponseLink: options.appendResponseLink });
		}
		if (cached?.isStale && cachedValue) {
			const staleValue = cachedValue;
			const revalidateSearchParams = new URLSearchParams(options.revalidateSearchParams);
			options.scheduleBackgroundRegeneration(routeKey, () => options.runInRevalidationContext(async () => {
				options.setNavigationContext({
					pathname: options.cleanPathname,
					searchParams: revalidateSearchParams,
					params: options.params ?? EMPTY_PARAMS
				});
				let tracedResult;
				try {
					tracedResult = await traceAppRouteHandlerExecution(options.routePattern, async () => {
						try {
							return { handlerResult: await runAppRouteHandler({
								basePath: options.basePath,
								consumeDynamicUsage: options.consumeDynamicUsage,
								dynamicConfig: options.dynamicConfig,
								handlerFn: options.handlerFn,
								i18n: options.i18n,
								trailingSlash: options.trailingSlash,
								skipTrailingSlashRedirect: options.skipTrailingSlashRedirect,
								markDynamicUsage: options.markDynamicUsage,
								params: options.params === null ? null : makeThenableParams(options.params),
								request: new Request(options.requestUrl, { method: "GET" }),
								routePattern: options.routePattern,
								setHeadersAccessPhase: options.setHeadersAccessPhase
							}) };
						} catch (error) {
							if (resolveAppRouteHandlerSpecialError(error)) return { specialError: error };
							throw error;
						}
					});
				} finally {
					options.setNavigationContext(null);
				}
				if ("specialError" in tracedResult) return;
				const { dynamicUsedInHandler, response, didAccessDynamicRequest } = tracedResult.handlerResult;
				assertSupportedAppRouteHandlerResponse(response);
				const completed = await completeAppRouteHandlerResponse(response);
				const lateDynamicUsage = options.consumeDynamicUsage();
				const becameDynamic = dynamicUsedInHandler || lateDynamicUsage || didAccessDynamicRequest();
				if (!completed.completed || becameDynamic || response.headers.has("set-cookie")) {
					completed.response.body?.cancel().catch(() => {});
					if (becameDynamic) markKnownDynamicAppRoute(options.routePattern);
					options.isrDebug?.("route regen skipped (dynamic usage)", options.cleanPathname);
					return;
				}
				const routeTags = options.buildPageCacheTags(options.cleanPathname, options.getCollectedFetchTags());
				const routeCacheValue = await buildAppRouteCacheValue(stripAppRouteHandlerRouteMissMarker(completed.response), response.headers.get("Cache-Control") ?? void 0);
				await options.isrSet(routeKey, routeCacheValue, {
					cacheControl: isrCacheControl(options.revalidateSeconds === Infinity ? false : options.revalidateSeconds, { expireSeconds: resolveRouteExpireSeconds(options.revalidateSeconds, options.expireSeconds) }),
					tags: routeTags
				});
				options.isrDebug?.("route regen complete", routeKey);
			}));
			options.isrDebug?.("STALE (route)", options.cleanPathname);
			options.clearRequestContext();
			return applyRouteHandlerMiddlewareContext(buildRouteHandlerCachedResponse(staleValue, {
				cacheState: "STALE",
				cacheControl: cached.value.cacheControl,
				expireSeconds: options.expireSeconds,
				isHead: options.isAutoHead,
				revalidateSeconds: options.revalidateSeconds
			}), options.middlewareContext, { appendResponseLink: options.appendResponseLink });
		}
	} catch (routeCacheError) {
		console.error("[vinext] ISR route cache read error:", routeCacheError);
	}
	return null;
}
//#endregion
export { readAppRouteHandlerCacheResponse };
