import { Plugin } from "vite";
//#region src/plugins/pages-node-externals.d.ts
type PagesNodeExternalsOptions = {
  getRoot: () => string;
  getPagesDir: () => string | null;
  getAliases: () => Readonly<Record<string, string>>;
  getTsconfigAliases: () => Readonly<Record<string, string>>;
  getTsconfigExactAliases: () => Readonly<Record<string, string>>;
  getBundledPackages: () => ReadonlySet<string>;
  isEnabled: () => boolean;
};
/**
 * Externalize native ESM dependencies reached from Pages Router files.
 *
 * Next.js and Vite both resolve ESM imports through the package's `import`
 * condition. Keeping a native ESM entry external preserves that condition at
 * runtime and avoids traversing implementation-only dynamic imports during the
 * server build. A `.js` entry in a CommonJS package is deliberately left in
 * Vite's graph: Node cannot import it as ESM, while Rolldown can bundle the
 * selected `import` export just like Turbopack.
 */
export declare function createPagesNodeExternalsPlugin(options: PagesNodeExternalsOptions): Plugin;
//#endregion