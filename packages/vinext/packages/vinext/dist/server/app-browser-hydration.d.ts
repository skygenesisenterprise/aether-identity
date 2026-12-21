import { RSC_FORM_STATE_GLOBAL } from "../client/browser-globals.js";
import { ReactFormState, hydrateRoot } from "react-dom/client";
//#region src/server/app-browser-hydration.d.ts
type HydrateRootOptions = NonNullable<Parameters<typeof hydrateRoot>[2]>;
type HydrateRoot = typeof hydrateRoot;
type HydrateRootContainer = Parameters<HydrateRoot>[0];
type HydrateRootChildren = Parameters<HydrateRoot>[1];
type HydrateRootReturn = ReturnType<HydrateRoot>;
type HydrateRootCaughtErrorHandler = NonNullable<HydrateRootOptions["onCaughtError"]>;
type HydrateRootUncaughtErrorHandler = NonNullable<HydrateRootOptions["onUncaughtError"]>;
type HydrateRootRecoverableErrorHandler = NonNullable<HydrateRootOptions["onRecoverableError"]>;
type StartTransition = (action: () => void) => void;
type FormStateGlobal = {
  [RSC_FORM_STATE_GLOBAL]?: ReactFormState;
};
export declare function consumeInitialFormState(global: FormStateGlobal): ReactFormState | null;
export declare function createVinextHydrateRootOptions(options: {
  formState: ReactFormState | null;
  onCaughtError?: HydrateRootCaughtErrorHandler;
  onRecoverableError?: HydrateRootRecoverableErrorHandler;
  onUncaughtError: HydrateRootUncaughtErrorHandler;
}): HydrateRootOptions;
export declare function hydrateRootInTransition(options: {
  children: HydrateRootChildren;
  container: HydrateRootContainer;
  hydrateRoot: HydrateRoot;
  options: HydrateRootOptions;
  startTransition: StartTransition;
}): HydrateRootReturn;
/**
 * The pathname and query to hydrate with when the initial Flight payload is
 * fetched instead of embedded, matching what SSR rendered: the query the
 * server rendered (`X-Vinext-Rendered-Path-And-Search`), which a rewrite may
 * have changed, under the public pathname `usePathname()` exposes. The
 * header's path is the rewrite target, so it is never the pathname.
 */
export declare function resolveFetchedHydrationLocation(renderedPathAndSearch: string | null, location: Pick<Location, "origin" | "pathname" | "search">): {
  pathname: string;
  search: string;
};
//#endregion