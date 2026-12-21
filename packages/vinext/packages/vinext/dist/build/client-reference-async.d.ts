//#region src/build/client-reference-async.d.ts
type AsyncModuleGraphInfo = {
  code: string | null;
  importedIds: readonly string[];
};
/** A chunk of the emitted output, as `renderChunk`'s `meta.chunks` lists it. */
export type EmittedChunk = {
  fileName: string;
  /** The chunks it imports statically, by file name, and its externals. */
  imports: readonly string[];
  /** Its modules, with their code after tree-shaking. */
  modules: Readonly<Record<string, {
    code: string | null;
    renderedLength: number;
  }>>;
};
/**
 * Whether `code` awaits at the top level of the module: an `await`, a
 * `for await` or an `await using` outside any function. Code that fails to
 * parse counts as synchronous.
 */
export declare function hasTopLevelAwait(code: string): boolean;
/**
 * The `roots` whose evaluation is asynchronous in the emitted output: the
 * module, or a module it imports at any depth, awaits at its top level. Webpack
 * calls these async modules, and React's Flight client suspends on them as they
 * load. Only what the output keeps counts: modules tree-shaking dropped don't
 * make a module async. Neither do imports of a module in a chunk the
 * importer's chunks never load, nor of one `declaresSideEffects` reports, which
 * the output drops when unused. Other imports stay: the imported module's side
 * effects, its await included, run before the importer.
 */
export declare function collectAsyncModules(options: {
  roots: readonly string[];
  getModuleInfo: (id: string) => AsyncModuleGraphInfo | null;
  chunks: readonly EmittedChunk[];
  declaresSideEffects?: (id: string) => boolean;
}): Set<string>;
/**
 * Whether a module's package declares which of its modules have side effects
 * (`sideEffects` other than `true` in the nearest package.json naming a
 * package or declaring it). A bundler drops an unused import of a module the
 * declaration marks side-effect-free, which Rolldown's module info doesn't
 * report, so an import into such a package may not survive.
 */
export declare function createSideEffectsDeclarationCheck(): (id: string) => boolean;
//#endregion