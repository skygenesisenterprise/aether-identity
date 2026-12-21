//#region ../vinext/src/utils/asset-prefix.ts
/**
* Shared helpers for next.config `assetPrefix`.
*
* Mirrors Next.js semantics: `assetPrefix` is prepended to every JS/CSS/image/
* static asset URL emitted in the page. It is distinct from `basePath`, which
* affects route URLs.
*
*  - A `assetPrefix` of `""` (empty) means "no prefix". URLs are emitted as
*    `/_next/static/...` (Next.js's canonical convention) and assets are
*    written to `dist/client/_next/static/...` so the on-disk layout matches.
*  - A path prefix like `"/custom-asset-prefix"` is applied as a URL prefix
*    relative to the deployment origin. The prod server must also serve assets
*    under that prefix.
*  - An absolute URL like `"https://cdn.example.com"` makes asset URLs fully
*    qualified. Runtime serving on the deployment origin is a no-op — the CDN
*    serves the assets directly.
*
* The path component of the asset URL after the prefix is always
* `/_next/static/<filename>` to match Next.js's convention. This is the
* convention upstream test suites assert against.
*
* @see https://nextjs.org/docs/app/api-reference/config/next-config-js/assetPrefix
*/
/**
* Suffix appended to the assetPrefix (or used standalone when no prefix is
* configured) to form the leading portion of every emitted asset URL.
* Matches Next.js: assets always live under `/_next/static/`.
*/
const ASSET_PREFIX_URL_DIR = "_next/static";
//#endregion
export { ASSET_PREFIX_URL_DIR };
