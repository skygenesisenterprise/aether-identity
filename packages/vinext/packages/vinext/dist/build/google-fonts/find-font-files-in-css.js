//#region src/build/google-fonts/find-font-files-in-css.ts
const formatToExtension = /* @__PURE__ */ new Map([
	["woff", "woff"],
	["woff2", "woff2"],
	["truetype", "ttf"],
	["opentype", "otf"],
	["embedded-opentype", "eot"]
]);
/**
* Find all font files in the CSS response and determine which files should be preloaded.
* In Google Fonts responses, the @font-face's subset is above it in a comment.
* Walk through the CSS from top to bottom, keeping track of the current subset.
*
* Ported from Next.js:
* packages/font/src/google/find-font-files-in-css.ts
* https://github.com/vercel/next.js/blob/canary/packages/font/src/google/find-font-files-in-css.ts
*/
function findFontFilesInCss(css, subsetsToPreload) {
	const fontFiles = [];
	let currentSubset = "";
	for (const line of css.split("\n")) {
		const newSubset = /\/\* (.+?) \*\//.exec(line)?.[1];
		if (newSubset) currentSubset = newSubset;
		else {
			const googleFontFileUrl = /src: url\((.+?)\)/.exec(line)?.[1];
			if (googleFontFileUrl && !fontFiles.some((foundFile) => foundFile.googleFontFileUrl === googleFontFileUrl)) {
				const pathname = googleFontFileUrl.split(/[?#]/, 1)[0];
				const format = /format\(['"](.+?)['"]\)/.exec(line)?.[1];
				const ext = /\.(woff|woff2|eot|ttf|otf)$/.exec(pathname)?.[1] ?? formatToExtension.get(format ?? "") ?? "woff2";
				fontFiles.push({
					googleFontFileUrl,
					preloadFontFile: !!subsetsToPreload?.includes(currentSubset),
					ext
				});
			}
		}
	}
	return fontFiles;
}
//#endregion
export { findFontFilesInCss };
