import { stripViteModuleQuery } from "../utils/path.js";
//#region src/build/module-dependency-cache.ts
function createModuleDependencyCache(collect) {
	const cache = /* @__PURE__ */ new Map();
	return function getModuleDependencies(moduleId) {
		const cached = cache.get(moduleId);
		if (cached) return cached;
		const pending = collect(moduleId);
		cache.set(moduleId, pending);
		return pending;
	};
}
function isOutdatedBy(moduleId, entry, { files, event }) {
	return files.includes(stripViteModuleQuery(moduleId)) || event === "delete" && entry.resolvedFiles.some((file) => files.includes(file));
}
/**
* Dependency lists of source modules, kept across loads of a dev virtual
* module. An entry is dropped by the file events that make Vite transform the
* module again: an edit, creation or deletion of the module's own file, and
* deletion of a file one of its imports resolved to.
*/
var ModuleDependencyStore = class {
	entries = /* @__PURE__ */ new Map();
	pendingReads = /* @__PURE__ */ new Set();
	async read(moduleId, collect) {
		const cached = this.entries.get(moduleId);
		if (cached) return cached.dependencies;
		const pending = { events: [] };
		this.pendingReads.add(pending);
		let entry;
		try {
			entry = await collect(moduleId);
		} finally {
			this.pendingReads.delete(pending);
		}
		if (entry.cacheable && pending.events && !pending.events.some((event) => isOutdatedBy(moduleId, entry, event))) this.entries.set(moduleId, entry);
		return entry.dependencies;
	}
	/**
	* `files` holds every spelling of one file, such as its symlinked and real
	* path. Returns whether an entry was dropped.
	*/
	invalidate(files, event) {
		const fileEvent = {
			files,
			event
		};
		for (const pending of this.pendingReads) pending.events?.push(fileEvent);
		let dropped = false;
		for (const [moduleId, entry] of this.entries) {
			if (!isOutdatedBy(moduleId, entry, fileEvent)) continue;
			this.entries.delete(moduleId);
			dropped = true;
		}
		return dropped;
	}
	clear() {
		for (const pending of this.pendingReads) pending.events = null;
		this.entries.clear();
	}
};
//#endregion
export { ModuleDependencyStore, createModuleDependencyCache };
