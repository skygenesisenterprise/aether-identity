//#region src/shims/cache-adapter-instantiate.ts
const REQUIREMENTS = {
	data: {
		methods: [
			"get",
			"set",
			"revalidateTag"
		],
		booleans: [],
		description: "A data cache adapter implements get, set and revalidateTag."
	},
	cdn: {
		methods: [
			"get",
			"set",
			"revalidateTag",
			"buildResponseHeaders"
		],
		booleans: ["ownsBackgroundRevalidation"],
		description: "A CDN cache adapter implements get, set, revalidateTag and buildResponseHeaders, and sets ownsBackgroundRevalidation to a boolean."
	}
};
/**
* Whether `value` has a [[Construct]] internal method. A Proxy is
* constructible exactly when its target is; its no-op `construct` trap
* answers without running the export or reading any of its properties.
*/
function isConstructor(value) {
	if (typeof value !== "function") return false;
	try {
		new new Proxy(value, { construct: () => ({}) })();
		return true;
	} catch {
		return false;
	}
}
const CLASS_SOURCE = /^class\b/;
/**
* Whether an export is class syntax and must be invoked with `new`. The
* [[Construct]] check excludes methods named `class`, whose source text
* also starts with that word.
*/
function isClassExport(value) {
	if (!isConstructor(value)) return false;
	try {
		return CLASS_SOURCE.test(Function.prototype.toString.call(value));
	} catch {
		return false;
	}
}
function describeValue(value) {
	if (value === null) return "null";
	if (Array.isArray(value)) return "an array";
	if (typeof value === "object") return "an object";
	return typeof value === "undefined" ? "undefined" : `a ${typeof value}`;
}
const ignore = () => {};
/**
* Attach a no-op rejection handler with the intrinsic `Promise.prototype.then`,
* which throws on a non-Promise before reading anything from it. Returns the
* derived promise, which a Promise subclass's species constructor chooses.
*/
function handleRejection(promise) {
	return Promise.prototype.then.call(promise, void 0, ignore);
}
/**
* Whether `value` is a Promise, judged by its internal slot or this realm's
* Promise prototype chain, never by a `then` member: adapter contracts are
* structural and do not reserve `then`, so an adapter's own `then` method is
* never read or invoked.
*
* A Promise from any realm passes the intrinsic `then`'s brand check, which
* also attaches a no-op rejection handler, so the discarded result cannot
* become an unhandled rejection. The derived promise that call returns is
* handled too, since a subclass's species constructor may return a rejected
* one.
*
* Known limitation: when a Promise subclass's `constructor` or
* `Symbol.species` lookup throws, that call fails after the brand check, and
* no handler can be attached (every way of observing a Promise goes through
* that lookup or its `then`). Such a Promise is still rejected when it comes
* from this realm, the one adapter modules are evaluated in; one from another
* realm is judged by its members like any other value.
*/
function markHandledIfPromise(value) {
	let derived;
	try {
		derived = handleRejection(value);
	} catch {
		try {
			return value instanceof Promise;
		} catch {
			return false;
		}
	}
	try {
		handleRejection(derived);
	} catch {}
	return true;
}
function instantiateCacheAdapter(exported, args, slot) {
	const label = `cache.${slot} adapter`;
	const requirements = REQUIREMENTS[slot];
	if (typeof exported !== "function") {
		const hint = exported !== null && typeof exported === "object" ? " To use an adapter object directly, export a factory that returns it: `export default () => adapter`." : exported === void 0 ? " Check that the module has a default export." : "";
		throw new TypeError(`${label}: the module's default export must be a factory function or a class that receives { env, options }, got ${describeValue(exported)}.${hint}`);
	}
	const adapter = isClassExport(exported) ? new exported(args) : exported(args);
	const isObjectLike = adapter !== null && typeof adapter === "object" || typeof adapter === "function";
	if (isObjectLike && markHandledIfPromise(adapter)) throw new TypeError(`${label}: the default export returned a Promise. Adapter factories must return the adapter synchronously; defer async setup to the adapter's methods.`);
	if (!isObjectLike) throw new TypeError(`${label}: the default export must produce an adapter object, got ${describeValue(adapter)}. ${requirements.description}`);
	const record = adapter;
	const problems = [...requirements.methods.filter((method) => typeof record[method] !== "function").map((method) => `method ${method}`), ...requirements.booleans.filter((property) => typeof record[property] !== "boolean").map((property) => `boolean ${property}`)];
	if (problems.length > 0) throw new TypeError(`${label}: the adapter produced by the default export is missing ${problems.join(", ")}. ${requirements.description}`);
	return adapter;
}
//#endregion
export { instantiateCacheAdapter, isClassExport, isConstructor };
