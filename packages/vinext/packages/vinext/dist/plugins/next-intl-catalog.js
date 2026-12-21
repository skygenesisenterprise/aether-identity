import path, { toSlash } from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { escapeRegExp } from "../utils/regex.js";
import { canonicalizeFilePath, stripViteModuleQuery } from "../utils/path.js";
import { createRequire } from "node:module";
import fsp from "node:fs/promises";
import { pathToFileURL } from "node:url";
//#region src/plugins/next-intl-catalog.ts
const SPECIAL_QUERY_RE = /[?&](?:worker|sharedworker|raw|url)\b/;
/**
* Runs next-intl's catalog loader on its `experimental.messages` catalogs, as
* Next.js does through the webpack/Turbopack rule `createNextIntlPlugin` adds.
* With `precompile: true` the plugin also aliases use-intl's formatter to one
* that only formats precompiled messages, so raw catalogs would render their
* ICU placeholders literally.
*/
function createNextIntlCatalogPlugin(getRoot, getCatalogLoader) {
	return {
		name: "vinext:next-intl-catalog",
		enforce: "pre",
		applyToEnvironment() {
			const catalogLoader = getCatalogLoader();
			if (!catalogLoader) return false;
			return createCatalogLoadPlugin(getRoot(), catalogLoader);
		}
	};
}
function createCatalogLoadPlugin(root, catalogLoader) {
	const catalogDirs = [...new Set(catalogLoader.include.flatMap((dir) => [toSlash(dir), canonicalizeFilePath(dir)]))].map((dir) => `${escapeRegExp(dir)}/`);
	let loaderPromise;
	return {
		name: "vinext:next-intl-catalog",
		load: {
			filter: { id: new RegExp(`^(?:${catalogDirs.join("|")})`) },
			async handler(id) {
				if (SPECIAL_QUERY_RE.test(id)) return null;
				const file = stripViteModuleQuery(id);
				catalogLoader.test.lastIndex = 0;
				if (!catalogLoader.test.test(file)) return null;
				loaderPromise ??= importCatalogLoader(root, catalogLoader.options);
				return {
					code: await runLoader(await loaderPromise, await fsp.readFile(file, "utf8"), {
						resourcePath: file,
						rootContext: root,
						options: catalogLoader.options
					}),
					moduleType: "js"
				};
			}
		}
	};
}
async function importCatalogLoader(root, options) {
	const loaderPath = createRequire(path.join(root, "package.json")).resolve("next-intl/extractor/catalogLoader");
	const url = pathToFileURL(loaderPath);
	url.searchParams.set("vinext-config", JSON.stringify([root, options]));
	const loaderModule = await import(url.href);
	if (typeof loaderModule.default !== "function") throw new Error(`[vinext] ${loaderPath} does not export a webpack loader`);
	return loaderModule.default;
}
function runLoader(loader, source, context) {
	return new Promise((resolve, reject) => {
		let isAsync = false;
		const callback = (error, result) => {
			if (error) reject(error);
			else resolve(String(result));
		};
		try {
			const result = loader.call({
				resourcePath: context.resourcePath,
				rootContext: context.rootContext,
				getOptions: () => context.options,
				async: () => {
					isAsync = true;
					return callback;
				},
				callback
			}, source);
			if (!isAsync) callback(null, result);
		} catch (error) {
			reject(error);
		}
	});
}
//#endregion
export { createNextIntlCatalogPlugin };
