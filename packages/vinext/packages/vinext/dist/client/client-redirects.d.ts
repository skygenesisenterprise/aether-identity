import { NextRedirect, ResolvedNextConfig } from "../config/next-config.js";
import { ClientHasCondition } from "./client-rewrites.js";
//#region src/client/client-redirects.d.ts
type ClientRedirectFields = Pick<NextRedirect, "basePath" | "defaultLocaleVariant" | "locale" | "source"> & {
  has?: ClientHasCondition[];
  missing?: ClientHasCondition[];
};
/**
 * Redirect data that is safe to publish in a browser bundle.
 *
 * Next.js keeps redirects in the server routes manifest only. Vinext resolves
 * browser-authoritative redirects during Pages Router navigation, but rules
 * with header or cookie conditions are server-owned: their condition values
 * can be private, so the rule keeps only its source and client-safe
 * conditions to preserve first-match ordering, and drops its destination.
 */
export type ClientRedirect = (ClientRedirectFields & {
  destination: string;
  permanent?: boolean;
  requiresServerEvaluation?: never;
}) | (ClientRedirectFields & {
  destination?: never;
  permanent?: never;
  requiresServerEvaluation: true;
});
export declare function toClientRedirects(redirects: ResolvedNextConfig["redirects"]): ClientRedirect[];
//#endregion