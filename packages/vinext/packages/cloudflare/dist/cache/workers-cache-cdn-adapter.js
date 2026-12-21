import { finalizeCdnAdapterBuildOutput } from "./cdn-adapter-config.js";
import { fileURLToPath } from "node:url";
//#region src/cache/workers-cache-cdn-adapter.ts
const DEFAULT_CDN_VERSION_METADATA_BINDING = "CF_VERSION_METADATA";
const CLOUDFLARE_WORKER_ENTRY_ID = "virtual:cloudflare/worker-entry";
/**
* Cloudflare CDN cache adapter - edge-managed page-level ISR backed by the
* Cloudflare Workers Cache.
*
* Unlike the data adapter (which stores cache entries in a durable store and
* serves HIT/STALE itself), this adapter delegates serving to Workers Cache on
* a named Worker entrypoint. The default entrypoint always runs middleware and
* request-time routing, then renders bypass requests inline or dispatches shared
* requests to the cached response-stage entrypoint.
*
* The deployment configuration enables Workers Cache only for that response-stage
* export, so cache hits do not start the application stage. Legacy Cloudflare
* builds receive this policy in their generated Wrangler config. Cloudflare Vite
* plugin v2 builds declare the same entrypoint policy in `cloudflare.config.ts`.
* Deployment readiness probes still use the uncached response entrypoint to
* verify that named response entrypoints are available.
*
* The adapter adds a transport-only URL digest so distinct response-stage
* identities cannot collide. Workers Cache owns this key independently of
* zone Cache Rules.
*/
function workersCacheCdnAdapter(options) {
	if (options?.versionMetadataBinding !== void 0 && (typeof options.versionMetadataBinding !== "string" || options.versionMetadataBinding.length === 0)) throw new TypeError("[vinext] workersCacheCdnAdapter({ versionMetadataBinding }) must be a non-empty string binding name.");
	const versionMetadataBinding = options?.versionMetadataBinding ?? "CF_VERSION_METADATA";
	const bindingIsExplicit = options?.versionMetadataBinding !== void 0;
	const workerEntry = fileURLToPath(import.meta.resolve("./cdn-adapter.worker.js"));
	return {
		adapter: fileURLToPath(import.meta.resolve("./cdn-adapter.runtime.js")),
		options,
		output: {
			entry: workerEntry,
			matchesBuild({ plugins }) {
				return plugins.some(({ name }) => name === "vite-plugin-cloudflare" || name?.startsWith("vite-plugin-cloudflare:"));
			},
			transformHostEntry({ code, id }) {
				if ((id.charCodeAt(0) === 0 ? id.slice(1) : id) !== CLOUDFLARE_WORKER_ENTRY_ID) return null;
				return `${code}\nexport { VinextCachedResponse, VinextUncachedResponse } from ${JSON.stringify(workerEntry)};\n`;
			},
			finalizeBuildOutput({ root, outDir, isPrimaryServerOutput }) {
				return finalizeCdnAdapterBuildOutput({
					root,
					outDir,
					isPrimaryServerOutput,
					binding: versionMetadataBinding,
					bindingIsExplicit
				});
			},
			type: "multi-stage"
		},
		capabilities: {
			buildIdentity: "response-header",
			isResponsePolicyHeader: (name) => name.toLowerCase() === "cdn-cache-control" || name.toLowerCase() === "cloudflare-cdn-cache-control",
			requestRouting: "uncached-stage",
			responseVary: "verbatim",
			routeCacheability: "probe-manifest"
		}
	};
}
//#endregion
export { DEFAULT_CDN_VERSION_METADATA_BINDING, workersCacheCdnAdapter };
