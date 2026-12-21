//#region src/cache-policy.ts
function parseSeconds(value) {
	if (value === void 0) return;
	const match = /^(?:"(\d+)"|(\d+))$/.exec(value);
	if (!match) return;
	const parsed = Number(match[1] ?? match[2]);
	return Number.isSafeInteger(parsed) ? parsed : void 0;
}
/**
* `generatedAt` dates the response from when its generation started: it is at least that old,
* and its stale-while-revalidate window still ends that long after its max-age.
*/
function deriveCachePolicy(headers, now = Date.now(), generatedAt) {
	const cacheControl = headers.get("Cloudflare-CDN-Cache-Control") ?? headers.get("CDN-Cache-Control") ?? headers.get("Cache-Control");
	const directives = /* @__PURE__ */ new Map();
	for (const part of cacheControl?.split(",") ?? []) {
		const [rawName, ...rawValue] = part.trim().split("=");
		if (!rawName) continue;
		directives.set(rawName.toLowerCase(), rawValue.length ? rawValue.join("=").trim() : void 0);
	}
	const cacheStorageForbidden = directives.has("no-store") || directives.has("private");
	const staleServingForbidden = directives.has("s-maxage") || directives.has("must-revalidate") || directives.has("proxy-revalidate");
	const maxAge = cacheStorageForbidden || directives.has("no-cache") ? 0 : parseSeconds(directives.get("s-maxage")) ?? parseSeconds(directives.get("max-age")) ?? 0;
	const ageMs = Math.max((parseSeconds(headers.get("Age") ?? void 0) ?? 0) * 1e3, generatedAt !== void 0 && generatedAt <= now ? now - generatedAt : 0);
	const initialAge = Math.floor(ageMs / 1e3);
	const freshUntil = now + Math.max(0, maxAge * 1e3 - ageMs);
	const staleWhileRevalidate = cacheStorageForbidden || staleServingForbidden ? 0 : parseSeconds(directives.get("stale-while-revalidate")) ?? 0;
	const staleMsUsed = generatedAt === void 0 ? 0 : Math.max(0, ageMs - maxAge * 1e3);
	return {
		createdAt: now,
		initialAge,
		freshUntil,
		swrUntil: freshUntil + Math.max(0, staleWhileRevalidate * 1e3 - staleMsUsed)
	};
}
function representationAge(createdAt, initialAge, now = Date.now()) {
	return initialAge + Math.max(0, Math.floor((now - createdAt) / 1e3));
}
function edgeCacheControl(freshUntil, swrUntil, now = Date.now(), hasRevalidator = true) {
	if (!hasRevalidator) return `max-age=${Math.max(0, Math.floor((freshUntil - now) / 1e3))}, stale-while-revalidate=0, stale-if-error=0`;
	if (now < freshUntil) return `max-age=${Math.max(0, Math.ceil((freshUntil - now) / 1e3))}, stale-while-revalidate=${Math.max(0, Math.ceil((swrUntil - freshUntil) / 1e3))}`;
	return `max-age=0, stale-while-revalidate=${Math.max(0, Math.ceil((swrUntil - now) / 1e3))}`;
}
//#endregion
export { deriveCachePolicy, edgeCacheControl, representationAge };
