import { restoreFlightReply, snapshotFlightReply } from "./cache-flight-arguments.js";
import { isUseCacheFunction, memoizeInCacheScope, registerCachedFunction as registerCachedFunction$1, replayCachedFunction } from "./cache-runtime.js";
import { decryptActionBoundArgs, encryptActionBoundArgs } from "@vitejs/plugin-rsc/utils/encryption-runtime";
import { createFromReadableStream, renderToReadableStream } from "@vitejs/plugin-rsc/react/rsc";
//#region src/shims/cache-callable-runtime.ts
const CACHE_CAPTURE_TYPE = "use-cache-captures";
async function encryptArguments(value) {
	return encryptActionBoundArgs(JSON.stringify(value));
}
async function decryptArguments(encrypted) {
	const serialized = await decryptActionBoundArgs(Promise.resolve(encrypted));
	if (typeof serialized !== "string") throw new Error("Invalid cache function arguments");
	const value = JSON.parse(serialized);
	if (value?.version !== 1) throw new Error("Invalid cache function arguments");
	return value;
}
function encryptCacheCaptures(referenceId, captures) {
	return memoizedCaptureEnvelope(referenceId, ...captures);
}
const memoizedCaptureEnvelope = memoizeInCacheScope((referenceId, ...captures) => ({
	type: CACHE_CAPTURE_TYPE,
	encrypted: encryptCaptures(referenceId, captures)
}));
async function encryptCaptures(referenceId, captures) {
	const files = new FormData();
	let nextFileId = 0;
	const temporaryReferences = new class extends WeakMap {
		get(value) {
			let id = super.get(value);
			if (id === void 0 && value instanceof File) {
				id = String(nextFileId++);
				super.set(value, id);
				files.append(id, value);
			}
			return id;
		}
	}();
	const stream = renderToReadableStream(captures, { temporaryReferences });
	const bytes = await new Response(stream).arrayBuffer();
	return encryptActionBoundArgs(JSON.stringify({
		version: 1,
		referenceId,
		result: Buffer.from(bytes).toString("base64"),
		files: await snapshotFlightReply(files)
	}));
}
async function decryptCacheCaptures(value, referenceId, captureCount) {
	if (typeof value !== "object" || value === null || !("type" in value) || value.type !== CACHE_CAPTURE_TYPE || !("encrypted" in value)) throw new Error("Invalid cache capture arguments");
	const encrypted = value.encrypted;
	if (typeof encrypted !== "string" && !(typeof encrypted === "object" && encrypted !== null && "then" in encrypted && typeof encrypted.then === "function")) throw new Error("Invalid cache capture arguments");
	const serialized = await decryptActionBoundArgs(Promise.resolve(encrypted));
	if (typeof serialized !== "string") throw new Error("Invalid cache capture arguments");
	const payload = JSON.parse(serialized);
	if (payload.version !== 1 || payload.referenceId !== referenceId) throw new Error("Invalid cache capture arguments");
	const files = restoreFlightReply(payload.files);
	if (typeof files === "string") throw new Error("Invalid cache capture files");
	const captures = await createFromReadableStream(new Response(Buffer.from(payload.result, "base64")).body, { temporaryReferences: new Map([...files].map(([id, file]) => [`$${id}`, file])) }, { preserveServerReferences: true });
	if (!Array.isArray(captures) || captures.length !== captureCount) throw new Error("Invalid cache capture arguments");
	return captures;
}
function registerCachedFunction(fn, id, variant, { captureCount, ...options }) {
	let decryptCaptures;
	if (captureCount !== void 0) {
		const referenceId = options.serverReferenceId;
		if (referenceId === void 0) throw new Error(`Cache function ${id} has captures but no server reference`);
		decryptCaptures = (value) => decryptCacheCaptures(value, referenceId, captureCount);
	}
	return registerCachedFunction$1(fn, id, variant, {
		...options,
		...decryptCaptures ? { decryptCaptures } : {},
		encodeInvocation: encryptArguments
	});
}
/** Replay the persisted payload without re-reading or re-encoding caller objects. */
async function invokeCacheFunction(invocation, loadServerAction) {
	const fn = await loadServerAction(invocation.referenceId);
	if (!isUseCacheFunction(fn)) throw new Error(`Server reference ${invocation.referenceId} is not a cache function`);
	await replayCachedFunction(fn, await decryptArguments(invocation.encryptedArgs));
}
//#endregion
export { encryptCacheCaptures, invokeCacheFunction, registerCachedFunction };
