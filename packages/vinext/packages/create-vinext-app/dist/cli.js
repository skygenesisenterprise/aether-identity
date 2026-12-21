#!/usr/bin/env node
import { runCreateVinextAppCli } from "./index.js";
//#region src/cli.ts
runCreateVinextAppCli(process.argv.slice(2)).catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
//#endregion
export {};
