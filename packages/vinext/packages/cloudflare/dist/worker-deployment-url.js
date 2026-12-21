import { parseWorkersDevUrl } from "./workers-dev-url.js";
import { stripVTControlCharacters } from "node:util";
//#region src/worker-deployment-url.ts
function parseWorkerDeploymentUrl(output) {
	return parseWorkersDevUrl(output) ?? parseCustomDomainUrl(output);
}
/**
* Parse the concrete hostname that Wrangler reports after applying Worker
* triggers. Catch-all routes are valid warmup targets even though they are not
* canonical deployment URLs for general CLI reporting. Warmup requests carry the
* prerender secret, so an `http://`-only route (which Cloudflare does not match
* for HTTPS requests) is never used as a target.
*/
function parseCdnWarmupDeploymentUrl(output) {
	return parseCustomDomainUrl(output) ?? parseCatchAllWorkerRouteOrigin(output) ?? parseWorkersDevUrl(output);
}
/** Output lines without color or the `│` gutter cf prints before each line of its log. */
function outputLines(output) {
	return stripVTControlCharacters(output).split(/\r?\n/).map((line) => line.replace(/^\s*[│|](?=\s)/, ""));
}
function parseCatchAllWorkerRouteOrigin(output) {
	for (const line of outputLines(output)) {
		const route = line.trim().split(/\s+/, 1)[0];
		if (!route || !route.endsWith("/*")) continue;
		try {
			const url = new URL(route.includes("://") ? route : `https://${route}`);
			if (url.protocol !== "https:" || url.hostname.includes("*") || url.username !== "" || url.password !== "" || url.port !== "" || url.pathname !== "/*" || url.search !== "" || url.hash !== "") continue;
			return url.origin;
		} catch {
			continue;
		}
	}
	return null;
}
function parseCustomDomainUrl(output) {
	for (const line of outputLines(output)) {
		const match = /^\s*(\S+)\s+\(custom domain(?: - zone (?:id|name): [^)]+)?\)(?: \[([^\]\r\n]+)\])?\s*$/.exec(line);
		const hostname = match?.[1];
		if (!hostname) continue;
		if (match[2]?.split(",").some((flag) => ["disabled", "production: disabled"].includes(flag.trim()))) continue;
		try {
			const url = new URL(`https://${hostname}`);
			if (url.username !== "" || url.password !== "" || url.port !== "" || url.pathname !== "/" || url.search !== "" || url.hash !== "") continue;
			return url.origin;
		} catch {
			continue;
		}
	}
	return null;
}
//#endregion
export { parseCdnWarmupDeploymentUrl, parseWorkerDeploymentUrl };
