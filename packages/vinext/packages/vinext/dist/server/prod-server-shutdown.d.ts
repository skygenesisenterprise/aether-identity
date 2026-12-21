import { Server } from "node:http";
//#region src/server/prod-server-shutdown.d.ts
/** Keep the process alive for `promise` during a graceful shutdown. */
export declare function trackBackgroundWork(promise: Promise<unknown>): void;
/** Close `server` gracefully when the process receives SIGINT or SIGTERM. */
export declare function closeServerOnTerminationSignals(server: Server): void;
//#endregion