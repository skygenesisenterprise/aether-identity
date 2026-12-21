import { finalizeStaticAssetsPrerenderOutput } from "./static-assets-adapter.build.js";
import { fileURLToPath } from "node:url";
//#region src/cache/static-assets-adapter.ts
/**
* Read-only page cache backed by Workers Static Assets.
*
* Locally prerendered Pages HTML/data and App HTML, RSC, and metadata are copied
* into `dist/client` after the build. Runtime cache writes and invalidations are
* intentionally no-ops; a new deployment replaces the cache contents.
*/
function staticAssetsAdapter(options) {
	if (options?.binding !== void 0 && (typeof options.binding !== "string" || options.binding.length === 0)) throw new TypeError("[vinext] staticAssetsAdapter({ binding }) must be a non-empty string binding name.");
	return {
		adapter: fileURLToPath(import.meta.resolve("./static-assets-adapter.runtime.js")),
		options,
		output: { finalizePrerenderOutput({ root, clientOutDir }) {
			finalizeStaticAssetsPrerenderOutput(root, { clientOutDir });
		} },
		capabilities: {
			buildIdentity: "response-header",
			warmup: "data-cache"
		}
	};
}
//#endregion
export { staticAssetsAdapter };
