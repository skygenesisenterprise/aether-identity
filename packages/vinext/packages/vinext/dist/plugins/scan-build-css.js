//#region src/plugins/scan-build-css.ts
const CSS_LANGS_RE = /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/;
const SPECIAL_QUERY_RE = /[?&](?:worker|sharedworker|raw|url)\b/;
const VIRTUAL_MODULE_RE = /^\0/;
/**
* @vitejs/plugin-rsc discovers client and server references with two
* write-less scan builds whose output is discarded, and its `rsc:scan-strip`
* plugin reduces every module to its import specifiers. A stylesheet cannot
* contribute a JavaScript import, yet without this plugin every stylesheet in
* the app still ran through PostCSS/Tailwind/Sass in both scans. Empty their
* source during those scans only; real builds and dev are unchanged.
*/
function createScanBuildCssPlugin() {
	let rscApi;
	return {
		name: "vinext:scan-build-css",
		enforce: "pre",
		apply: "build",
		configResolved(config) {
			rscApi = config.plugins.find((plugin) => plugin.name === "rsc:minimal")?.api;
		},
		transform: {
			order: "pre",
			filter: { id: {
				include: CSS_LANGS_RE,
				exclude: [SPECIAL_QUERY_RE, VIRTUAL_MODULE_RE]
			} },
			handler() {
				if (!rscApi?.manager.isScanBuild || this.environment.config.build.write !== false) return null;
				return {
					code: "",
					map: null
				};
			}
		}
	};
}
//#endregion
export { createScanBuildCssPlugin };
