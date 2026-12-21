import "node:module";
import "node:fs";
//#region ../vinext/src/plugins/postcss.ts
/**
* PostCSS config file names to search for, in priority order.
* Matches the same search order as postcss-load-config / lilconfig.
*/
const POSTCSS_CONFIG_FILES = [
	"postcss.config.js",
	"postcss.config.cjs",
	"postcss.config.mjs",
	"postcss.config.ts",
	"postcss.config.cts",
	"postcss.config.mts",
	".postcssrc",
	".postcssrc.js",
	".postcssrc.cjs",
	".postcssrc.mjs",
	".postcssrc.ts",
	".postcssrc.cts",
	".postcssrc.mts",
	".postcssrc.json",
	".postcssrc.yaml",
	".postcssrc.yml"
];
//#endregion
export { POSTCSS_CONFIG_FILES };
