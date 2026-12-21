import path from "../deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
//#region src/build/server-actions-encryption-key.ts
/**
* Ported from Next.js: packages/next/src/server/app-render/encryption-utils-server.ts
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/encryption-utils-server.ts
*
* Next salts server-reference IDs with this key, so keeping it stable keeps
* client chunk names stable across rebuilds of identical source. Next caches
* a generated key under `<distDir>/cache` for builds and `<distDir>/dev/cache`
* for dev; vinext uses `<root>/.vinext/cache` and `<root>/.vinext/dev/cache`
* because `dist/` is wiped by every build.
*/
const CONFIG_FILE = ".rscinfo";
const ENCRYPTION_KEY = "encryption.key";
const ENCRYPTION_EXPIRE_AT = "encryption.expire_at";
const EXPIRATION = 12096e5;
const VITE_DEFAULT_FS_DENY = [
	".env",
	".env.*",
	"*.{crt,pem,key,p12,pfx,cer,der}",
	".npmrc",
	".yarnrc.yml",
	"**/.git/**"
];
const KEY_CACHE_FS_DENY = `**/.vinext/**/${CONFIG_FILE}`;
let isDockerResult;
function isDocker() {
	if (isDockerResult === void 0) {
		let hasDockerEnv = false;
		try {
			fs.statSync("/.dockerenv");
			hasDockerEnv = true;
		} catch {}
		let hasDockerCGroup = false;
		if (!hasDockerEnv) try {
			hasDockerCGroup = fs.readFileSync("/proc/self/cgroup", "utf8").includes("docker");
		} catch {}
		isDockerResult = hasDockerEnv || hasDockerCGroup;
	}
	return isDockerResult;
}
function readCachedKey(configPath, isBuild, providedKey, now) {
	if (!fs.existsSync(configPath)) return void 0;
	try {
		const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
		if (typeof config !== "object" || config === null) return void 0;
		const cachedKey = config[ENCRYPTION_KEY];
		const expireAt = config[ENCRYPTION_EXPIRE_AT];
		if (typeof cachedKey !== "string" || typeof expireAt !== "number") return void 0;
		if (isBuild && expireAt < now) return void 0;
		if (cachedKey && providedKey && cachedKey !== providedKey) return void 0;
		return cachedKey;
	} catch {
		return;
	}
}
/**
* Return NEXT_SERVER_ACTIONS_ENCRYPTION_KEY when set, otherwise a generated
* key that is cached in `.vinext/cache` for 14 days.
*/
function loadOrGenerateServerActionsEncryptionKey(options) {
	const providedKey = "providedKey" in options ? options.providedKey : process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY;
	const generateKey = () => providedKey || randomBytes(32).toString("base64");
	if (!(options.hasPersistentStorage ?? !isDocker())) return generateKey();
	const now = options.now ?? Date.now();
	const cacheDir = options.isBuild ? path.join(options.root, ".vinext", "cache") : path.join(options.root, ".vinext", "dev", "cache");
	const configPath = path.join(cacheDir, CONFIG_FILE);
	const cachedKey = readCachedKey(configPath, options.isBuild, providedKey, now);
	if (cachedKey !== void 0) {
		restrictKeyCacheMode(configPath);
		return cachedKey;
	}
	const key = generateKey();
	try {
		fs.mkdirSync(cacheDir, { recursive: true });
		fs.writeFileSync(configPath, JSON.stringify({
			[ENCRYPTION_KEY]: key,
			[ENCRYPTION_EXPIRE_AT]: now + EXPIRATION
		}), { mode: 384 });
		restrictKeyCacheMode(configPath);
	} catch {}
	return key;
}
function restrictKeyCacheMode(configPath) {
	try {
		fs.chmodSync(configPath, 384);
	} catch {}
}
/**
* The cached key lives inside the project root, which the dev server serves.
* Return the `server.fs.deny` entries that keep it private, preserving Vite's
* defaults and any configured entries. Like `.env` files, it is only exposed
* when `server.fs.strict` is false, which turns off Vite's file restrictions.
*/
function getServerActionsKeyCacheFsDeny(configuredDeny) {
	return configuredDeny ? [KEY_CACHE_FS_DENY] : [...VITE_DEFAULT_FS_DENY, KEY_CACHE_FS_DENY];
}
//#endregion
export { getServerActionsKeyCacheFsDeny, loadOrGenerateServerActionsEncryptionKey };
