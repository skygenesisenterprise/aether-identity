//#region src/server/prod-server-shutdown.ts
const servers = /* @__PURE__ */ new Set();
const backgroundWork = /* @__PURE__ */ new Set();
let shutdownStarted = false;
/** Keep the process alive for `promise` during a graceful shutdown. */
function trackBackgroundWork(promise) {
	const settled = Promise.resolve(promise).then(() => {}, (error) => console.error(error));
	backgroundWork.add(settled);
	settled.then(() => backgroundWork.delete(settled));
}
/** Close `server` gracefully when the process receives SIGINT or SIGTERM. */
function closeServerOnTerminationSignals(server) {
	if (process.env.NEXT_MANUAL_SIG_HANDLE) return;
	if (servers.size === 0 && !shutdownStarted) {
		process.on("SIGINT", onTerminationSignal);
		process.on("SIGTERM", onTerminationSignal);
	}
	servers.add(server);
	server.once("close", () => {
		servers.delete(server);
		if (servers.size === 0 && !shutdownStarted) {
			process.off("SIGINT", onTerminationSignal);
			process.off("SIGTERM", onTerminationSignal);
		}
	});
}
function onTerminationSignal(signal) {
	if (shutdownStarted) return;
	shutdownStarted = true;
	shutDown(signal);
}
async function shutDown(signal) {
	const keepAlive = setInterval(() => {}, 6e4);
	do {
		await Promise.all([...servers].map(closeServer));
		await Promise.all(backgroundWork);
	} while (servers.size > 0 || backgroundWork.size > 0);
	clearInterval(keepAlive);
	process.exit(signal === "SIGINT" ? 130 : 143);
}
function closeServer(server) {
	return new Promise((resolve) => {
		server.once("close", () => resolve());
		if (server.listening) server.close();
	});
}
//#endregion
export { closeServerOnTerminationSignals, trackBackgroundWork };
