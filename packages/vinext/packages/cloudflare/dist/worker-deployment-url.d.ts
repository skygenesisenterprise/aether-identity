//#region src/worker-deployment-url.d.ts
export declare function parseWorkerDeploymentUrl(output: string): string | null;
/**
 * Parse the concrete hostname that Wrangler reports after applying Worker
 * triggers. Catch-all routes are valid warmup targets even though they are not
 * canonical deployment URLs for general CLI reporting. Warmup requests carry the
 * prerender secret, so an `http://`-only route (which Cloudflare does not match
 * for HTTPS requests) is never used as a target.
 */
export declare function parseCdnWarmupDeploymentUrl(output: string): string | null;
//#endregion