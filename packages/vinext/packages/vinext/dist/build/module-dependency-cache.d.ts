//#region src/build/module-dependency-cache.d.ts
export declare function createModuleDependencyCache<T>(collect: (moduleId: string) => Promise<T>): (moduleId: string) => Promise<T>;
export type ModuleDependencyEntry<T> = {
  dependencies: T[];
  /** Files the module's imports resolved to, without Vite queries. */
  resolvedFiles: string[];
  /**
   * False when an import did not resolve. Vite only caches modules that
   * transformed, so it retries those imports on every request. So does the store.
   */
  cacheable: boolean;
};
type FileEvent = {
  files: readonly string[];
  event: "create" | "update" | "delete";
};
/**
 * Dependency lists of source modules, kept across loads of a dev virtual
 * module. An entry is dropped by the file events that make Vite transform the
 * module again: an edit, creation or deletion of the module's own file, and
 * deletion of a file one of its imports resolved to.
 */
export declare class ModuleDependencyStore<T> {
  private readonly entries;
  private readonly pendingReads;
  read(moduleId: string, collect: (moduleId: string) => Promise<ModuleDependencyEntry<T>>): Promise<T[]>;
  /**
   * `files` holds every spelling of one file, such as its symlinked and real
   * path. Returns whether an entry was dropped.
   */
  invalidate(files: readonly string[], event: FileEvent["event"]): boolean;
  clear(): void;
}
//#endregion