import { toSlash } from "./deps/.pnpm/pathslash@0.1.0/deps/pathslash/dist/index.js";
import { formatAlreadyRunningError, tryAcquireLockfile } from "./server/dev-lockfile.js";
import { isViteCliInvocation } from "./utils/vite-cli-invocation.js";
import fs from "node:fs";
//#region src/cli-dev-config.ts
const activeDevServerLocks = /* @__PURE__ */ new Map();
let devInvocationRoot;
let devInvocationReserved = false;
const VINEXT_DEV_RESTART_CONFIG = "__vinextDevRestart";
const VINEXT_DEV_CLI_LIFECYCLE = "__vinextDevCliLifecycle";
function normalizeDevLifecycleRoot(root) {
	try {
		return toSlash(fs.realpathSync.native(root));
	} catch {
		return root;
	}
}
function reserveViteCliDevInvocation() {
	if (!isViteCliInvocation("dev") || devInvocationReserved) return false;
	devInvocationReserved = true;
	return true;
}
function claimViteCliDevInvocation(root, isRestart = false, isReserved = false) {
	root = normalizeDevLifecycleRoot(root);
	if (!isViteCliInvocation("dev")) return false;
	if (!isRestart && (!isReserved || devInvocationRoot !== void 0)) return false;
	devInvocationRoot = root;
	return true;
}
function applyDevServerDefaults(server, options) {
	if (options.port !== void 0) server.port = options.port;
	server.host = options.hostname ?? server.host ?? "localhost";
}
function createDevServerLifecyclePlugin(options, isEnabled) {
	return {
		name: "vinext:dev-server-lifecycle",
		enforce: "post",
		config: {
			order: "post",
			handler(config) {
				if (!isEnabled(config) || config.server?.middlewareMode) return;
				applyDevServerDefaults(config.server ??= {}, options);
			}
		},
		configureServer: {
			order: "post",
			handler(server) {
				if (!isEnabled(server.config)) return;
				if (!server.config.server.middlewareMode) {
					if (options.port !== void 0) server.config.server.port = options.port;
					if (options.hostname !== void 0) server.config.server.host = options.hostname;
				}
				configureDevServerLifecycle(server);
			}
		}
	};
}
function normalizeDevServerHostname(host) {
	if (typeof host === "string") return host;
	return host === true ? "0.0.0.0" : "localhost";
}
function configureDevServerLifecycle(server) {
	const root = normalizeDevLifecycleRoot(server.config.root);
	let activeLock;
	const releaseLock = () => {
		if (!activeLock) return;
		const lock = activeLock;
		activeLock = void 0;
		lock.servers--;
		if (lock.servers > 0 || lock.restarting) return;
		lock.lockfile.release();
		if (activeDevServerLocks.get(root) === lock) activeDevServerLocks.delete(root);
	};
	const releaseLifecycle = () => {
		releaseLock();
		if (!activeDevServerLocks.get(root)?.restarting && devInvocationRoot === root) {
			devInvocationRoot = void 0;
			devInvocationReserved = false;
		}
	};
	const closeServer = server.close.bind(server);
	server.close = async () => {
		try {
			await closeServer();
		} finally {
			releaseLifecycle();
		}
	};
	const restartServer = server.restart.bind(server);
	server.restart = async (forceOptimize) => {
		const restartingLock = activeDevServerLocks.get(root);
		if (restartingLock) restartingLock.restarting = true;
		const inlineConfig = server.config.inlineConfig;
		inlineConfig[VINEXT_DEV_RESTART_CONFIG] = true;
		try {
			await restartServer(forceOptimize);
		} finally {
			delete inlineConfig[VINEXT_DEV_RESTART_CONFIG];
			delete server.config.inlineConfig[VINEXT_DEV_RESTART_CONFIG];
			if (server.config["__vinextDevCliLifecycle"]) devInvocationRoot = normalizeDevLifecycleRoot(server.config.root);
			else {
				devInvocationRoot = void 0;
				devInvocationReserved = false;
			}
			if (restartingLock) {
				restartingLock.restarting = false;
				if (restartingLock.servers === 0) {
					restartingLock.lockfile.release();
					if (activeDevServerLocks.get(root) === restartingLock) activeDevServerLocks.delete(root);
				}
			}
		}
	};
	const listenServer = server.listen.bind(server);
	server.listen = async (port, isRestart) => {
		if (server.config.server.middlewareMode || process.env.VINEXT_NO_DEV_LOCK === "1") return listenServer(port, isRestart);
		const configuredPort = port ?? server.config.server.port;
		const hostname = normalizeDevServerHostname(server.config.server.host);
		const displayHostname = hostname === "0.0.0.0" ? "localhost" : hostname;
		const restartingLock = activeDevServerLocks.get(root);
		if (restartingLock?.restarting) activeLock = restartingLock;
		else {
			const startedAt = Date.now();
			const acquired = tryAcquireLockfile({
				root,
				info: {
					pid: process.pid,
					port: configuredPort,
					hostname,
					appUrl: `http://${displayHostname}:${configuredPort}`,
					startedAt,
					cwd: root
				}
			});
			if (!acquired.ok) throw new Error(formatAlreadyRunningError({
				existing: acquired.existing,
				cwd: root,
				lockfilePath: acquired.lockfilePath
			}));
			activeLock = {
				lockfile: acquired.lockfile,
				restarting: false,
				servers: 0,
				startedAt
			};
			activeDevServerLocks.set(root, activeLock);
		}
		activeLock.servers++;
		try {
			return await listenServer(port, isRestart);
		} catch (error) {
			releaseLock();
			throw error;
		}
	};
	server.httpServer?.on("listening", () => {
		if (!activeLock) return;
		const port = server.config.server.port;
		const hostname = normalizeDevServerHostname(server.config.server.host);
		const displayHostname = hostname === "0.0.0.0" ? "localhost" : hostname;
		const lock = activeLock;
		setImmediate(() => {
			if (activeLock !== lock) return;
			const address = server.httpServer?.address();
			const actualPort = typeof address === "object" && address ? address.port : port;
			const appUrl = server.resolvedUrls?.local[0]?.replace(/\/$/, "") ?? `http://${displayHostname}:${actualPort}`;
			lock.lockfile.update({
				pid: process.pid,
				port: actualPort,
				hostname,
				appUrl,
				startedAt: lock.startedAt,
				cwd: root
			});
		});
	});
	server.httpServer?.on("close", releaseLock);
}
//#endregion
export { VINEXT_DEV_CLI_LIFECYCLE, VINEXT_DEV_RESTART_CONFIG, applyDevServerDefaults, claimViteCliDevInvocation, createDevServerLifecyclePlugin, normalizeDevServerHostname, reserveViteCliDevInvocation };
