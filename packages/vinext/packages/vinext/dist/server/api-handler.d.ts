import { NextI18nConfig } from "../config/next-config.js";
import { Route } from "../routing/pages-router.js";
import { ModuleImporter } from "./instrumentation.js";
import { IncomingMessage, ServerResponse } from "node:http";
//#region src/server/api-handler.d.ts
/**
 * Handle an API route request.
 * Returns true if the request was handled, false if no API route matched.
 */
export declare function handleApiRoute(runner: ModuleImporter, req: IncomingMessage, res: ServerResponse, url: string, apiRoutes: Route[], nextConfig?: {
  basePath?: string;
  i18n?: NextI18nConfig | null;
  trustedRevalidateOrigin?: string;
  allowedRevalidateHeaderKeys?: readonly string[];
  trailingSlash?: boolean;
  skipTrailingSlashRedirect?: boolean;
  /** Edge API request pathname, with any basePath the dev server stripped restored. */
  requestPathname?: string;
}): Promise<boolean>;
//#endregion