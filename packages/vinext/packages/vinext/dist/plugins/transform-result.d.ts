import MagicString from "magic-string";
//#region src/plugins/transform-result.d.ts
export type MagicStringTransformResult<TMap = ReturnType<MagicString["generateMap"]>> = {
  code: string;
  map: TMap;
};
type MagicStringOutput<TMap> = {
  toString(): string;
  generateMap(options: Parameters<MagicString["generateMap"]>[0]): TMap;
};
type SourcemapEnvironment = {
  mode?: string;
  config?: {
    build?: {
      sourcemap?: boolean | "inline" | "hidden";
    };
  };
};
/** Build the standard code + sourcemap result returned by source transforms. */
export declare function magicStringTransformResult<TMap = ReturnType<MagicString["generateMap"]>>(output: MagicStringOutput<TMap>, options?: Parameters<MagicString["generateMap"]>[0]): MagicStringTransformResult<TMap>;
/**
 * Build the result of a transform that replaces a module with Server Function
 * reference proxies. Like @vitejs/plugin-rsc's `rsc:use-server`, builds return
 * an empty map so the replaced module's source doesn't ship in sourcemaps.
 * Rolldown < 1.2.18 (Vite < 8.3.7) refills empty maps with the module's
 * original code, so this needs Rolldown >= 1.2.18 to take effect.
 */
export declare function serverReferenceProxyResult<TMap = ReturnType<MagicString["generateMap"]>>(environment: {
  mode: string;
}, output: MagicStringOutput<TMap>, options?: Parameters<MagicString["generateMap"]>[0]): MagicStringTransformResult<TMap | {
  mappings: "";
}>;
/**
 * Drop the sourcemap from a transform result when the build environment
 * discards it, mirroring Vite's own transforms
 * (`config.build.sourcemap ? s.generateMap(...) : null`). Dev and builds with
 * sourcemaps enabled keep the result unchanged.
 */
export declare function omitUnusedBuildSourcemap<TMap = ReturnType<MagicString["generateMap"]>>(environment: SourcemapEnvironment | undefined, result: MagicStringTransformResult<TMap> | null): {
  code: string;
  map: TMap | null;
} | null;
//#endregion