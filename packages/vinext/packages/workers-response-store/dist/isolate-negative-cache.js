//#region src/isolate-negative-cache.ts
var IsolateNegativeCache = class {
	capacity;
	ttlMs;
	misses = /* @__PURE__ */ new Map();
	constructor(capacity, ttlMs) {
		this.capacity = capacity;
		this.ttlMs = ttlMs;
	}
	has(key) {
		const expiresAt = this.misses.get(key);
		if (expiresAt === void 0) return false;
		if (expiresAt <= Date.now()) {
			this.misses.delete(key);
			return false;
		}
		this.misses.delete(key);
		this.misses.set(key, expiresAt);
		return true;
	}
	add(key) {
		this.misses.delete(key);
		this.misses.set(key, Date.now() + this.ttlMs);
		if (this.misses.size > this.capacity) {
			const oldest = this.misses.keys().next();
			if (!oldest.done) this.misses.delete(oldest.value);
		}
	}
	delete(key) {
		this.misses.delete(key);
	}
};
//#endregion
export { IsolateNegativeCache };
