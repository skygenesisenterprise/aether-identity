//#region ../vinext/src/shims/constants.ts
const COMPILER_NAMES = {
	client: "client",
	server: "server",
	edgeServer: "edge-server"
};
COMPILER_NAMES.client, COMPILER_NAMES.server, COMPILER_NAMES.edgeServer;
const UNDERSCORE_NOT_FOUND_ROUTE = "/_not-found";
const UNDERSCORE_GLOBAL_ERROR_ROUTE = "/_global-error";
const PHASE_PRODUCTION_BUILD = "phase-production-build";
const PHASE_DEVELOPMENT_SERVER = "phase-development-server";
[...typeof process !== "undefined" && process.features?.typescript ? ["next.config.mts"] : []];
const CLIENT_STATIC_FILES_RUNTIME_MAIN = `main`;
`${CLIENT_STATIC_FILES_RUNTIME_MAIN}`;
const CLIENT_STATIC_FILES_RUNTIME_POLYFILLS = "polyfills";
//#endregion
export { CLIENT_STATIC_FILES_RUNTIME_MAIN, CLIENT_STATIC_FILES_RUNTIME_POLYFILLS, COMPILER_NAMES, PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, UNDERSCORE_GLOBAL_ERROR_ROUTE, UNDERSCORE_NOT_FOUND_ROUTE };
