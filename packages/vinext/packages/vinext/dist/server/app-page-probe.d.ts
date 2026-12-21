//#region src/server/app-page-probe.d.ts
type ProbeReactServerSubtreeOptions = Readonly<{
  maxDepth?: number;
  maxNodes?: number;
}>;
/**
 * Invokes the server components a layout renders, so the error-path layout
 * probe sees an HTTP access fallback thrown below the layout's own function
 * body. The real RSC render remains authoritative.
 */
export declare function probeReactServerSubtree(node: unknown, options?: ProbeReactServerSubtreeOptions): Promise<void>;
//#endregion