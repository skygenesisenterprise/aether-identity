import { parseWranglerConfig } from "./wrangler-config.js";
import fs from "node:fs";
import path from "node:path";
//#region src/tpr.ts
/**
* TPR: traffic-aware pre-warm route selection
*
* Uses Cloudflare zone analytics to determine which routes should be fed into
* the standard CDN pre-warming flow.
*
* Flow:
*   1. Find the custom domain in the generated Worker or Wrangler config
*   2. Resolve the Cloudflare zone for the custom domain
*   3. Query zone analytics (GraphQL) for top pages by request count
*   4. Return the ranked candidates for standard route resolution and selection
*
* TPR is enabled via
* --traffic-aware-warm-cache. It gracefully skips when no custom
* domain, API token, or traffic data exists.
*/
/**
* Generate zone lookup candidates from shortest (2-part) to longest.
* Tries the most common case first (e.g., "example.com") and progressively
* adds labels for multi-part TLDs (e.g., "co.uk" → "example.co.uk").
*
* "shop.example.com"    → ["example.com", "shop.example.com"]
* "shop.example.co.uk"  → ["co.uk", "example.co.uk", "shop.example.co.uk"]
* "example.com"         → ["example.com"]
*/
function domainCandidates(domain) {
	const parts = domain.split(".");
	const candidates = [];
	for (let i = parts.length - 2; i >= 0; i--) candidates.push(parts.slice(i).join("."));
	return candidates;
}
/** Resolve zone ID from a domain name via the Cloudflare API. */
async function resolveZoneId(domain, apiToken) {
	for (const candidate of domainCandidates(domain)) {
		const response = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(candidate)}`, { headers: {
			Authorization: `Bearer ${apiToken}`,
			"Content-Type": "application/json"
		} });
		if (!response.ok) continue;
		const data = await response.json();
		if (data.success && data.result?.length) return data.result[0].id;
	}
	return null;
}
/**
* Query Cloudflare zone analytics for top page paths by request count
* over the given time window.
*/
async function queryTraffic(zoneTag, apiToken, windowHours) {
	const now = /* @__PURE__ */ new Date();
	const start = /* @__PURE__ */ new Date(now.getTime() - windowHours * 60 * 60 * 1e3);
	const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${apiToken}`,
			"Content-Type": "application/json"
		},
		body: JSON.stringify({
			query: `query($zoneTag: string!, $start: Time!, $end: Time!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        httpRequestsAdaptiveGroups(
          limit: 10000
          orderBy: [count_DESC]
          filter: {
            datetime_geq: $start
            datetime_lt: $end
            requestSource: "eyeball"
          }
        ) {
          count
          dimensions { clientRequestPath }
        }
      }
    }
  }`,
			variables: {
				zoneTag,
				start: start.toISOString(),
				end: now.toISOString()
			}
		})
	});
	if (!response.ok) throw new Error(`Zone analytics query failed: ${response.status} ${response.statusText}`);
	const data = await response.json();
	if (data.errors?.length) throw new Error(`Zone analytics error: ${data.errors[0].message}`);
	const groups = data.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
	if (!groups || groups.length === 0) return [];
	return groups.map((g) => ({
		path: g.dimensions.clientRequestPath,
		requests: g.count
	}));
}
/** URL pathnames of every file in the built static assets directory. */
function readStaticAssetPaths(assetsDir) {
	if (!fs.existsSync(assetsDir)) return /* @__PURE__ */ new Set();
	return new Set(fs.readdirSync(assetsDir, {
		recursive: true,
		withFileTypes: true
	}).filter((entry) => entry.isFile()).map((entry) => `/${path.relative(assetsDir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")}`));
}
/** Whether a request path names a built asset file, with or without basePath. */
function isStaticAssetPath(assetPaths, pathname, basePath = "") {
	let decoded;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		return false;
	}
	return assetPaths.has(decoded) || Boolean(basePath) && decoded.startsWith(`${basePath}/`) && assetPaths.has(decoded.slice(basePath.length));
}
/** Filter out non-page requests (static assets, API routes, internal routes). */
function filterTrafficPaths(entries, options = {}) {
	const assetPaths = options.assetsDir ? readStaticAssetPaths(options.assetsDir) : void 0;
	return entries.filter((e) => {
		if (!e.path.startsWith("/")) return false;
		if (e.path.startsWith("/cdn-cgi/")) return false;
		if (/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|webp|avif)$/i.test(e.path)) return false;
		if (assetPaths && isStaticAssetPath(assetPaths, e.path, options.basePath)) return false;
		if (e.path.startsWith("/api/")) return false;
		if (e.path.startsWith("/_next/") || e.path.startsWith("/__vinext/")) return false;
		return true;
	});
}
/**
* Walk the ranked traffic list, accumulating request counts until the
* coverage target is met or the hard cap is reached.
*/
function selectRoutes(traffic, coverageTarget, limit) {
	const totalRequests = traffic.reduce((sum, e) => sum + e.requests, 0);
	if (totalRequests === 0) return {
		routes: [],
		totalRequests: 0,
		coveredRequests: 0,
		coveragePercent: 0
	};
	const target = totalRequests * (coverageTarget / 100);
	const selected = [];
	let accumulated = 0;
	for (const entry of traffic) {
		if (accumulated >= target || selected.length >= limit) break;
		selected.push(entry);
		accumulated += entry.requests;
	}
	return {
		routes: selected,
		totalRequests,
		coveredRequests: accumulated,
		coveragePercent: accumulated / totalRequests * 100
	};
}
/**
* Resolve ranked traffic paths. The standard CDN pre-warming flow owns route
* matching, coverage selection, rendering, and cache admission.
*/
async function resolveTPRRoutes(options) {
	const { root, config, window: windowHours } = options;
	const wranglerConfig = options.hostname || options.typedConfig ? null : parseWranglerConfig(root, config);
	const buildOutputConfigPath = path.join(root, ".cloudflare/output/v0/workers/default/worker.config.json");
	const typedDomains = options.typedConfig && !options.hostname && fs.existsSync(buildOutputConfigPath) ? JSON.parse(fs.readFileSync(buildOutputConfigPath, "utf8")).domains : void 0;
	const hostname = options.hostname ?? (Array.isArray(typedDomains) ? typedDomains.find((domain) => typeof domain === "string" && domain.length > 0) : void 0) ?? wranglerConfig?.env?.[options.env ?? ""]?.customDomain ?? wranglerConfig?.customDomain;
	const targetUrl = options.typedConfig && hostname ? `https://${hostname}` : void 0;
	const skip = (reason) => ({
		routes: [],
		targetUrl,
		skipped: reason
	});
	const apiToken = process.env.CLOUDFLARE_API_TOKEN;
	if (!apiToken) return skip("no CLOUDFLARE_API_TOKEN set");
	if (!wranglerConfig && !options.hostname && !options.typedConfig) return skip("could not parse wrangler config");
	if (!hostname) return skip("no custom domain — zone analytics unavailable");
	console.log(`  TPR: Analyzing zone traffic for ${hostname} (last ${windowHours}h)`);
	const zoneId = await resolveZoneId(hostname, apiToken);
	if (!zoneId) return skip(`could not resolve zone for ${hostname}`);
	let traffic;
	try {
		traffic = await queryTraffic(zoneId, apiToken, windowHours);
	} catch (error) {
		return skip(`analytics query failed: ${error instanceof Error ? error.message : String(error)}`);
	}
	traffic = filterTrafficPaths(traffic, {
		assetsDir: options.assetsDir,
		basePath: options.basePath
	});
	if (traffic.length === 0) return skip("no traffic data available (first deploy?)");
	return {
		routes: traffic,
		targetUrl
	};
}
//#endregion
export { domainCandidates, filterTrafficPaths, parseWranglerConfig, resolveTPRRoutes, selectRoutes };
