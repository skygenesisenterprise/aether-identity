//#region src/server/app-page-layout-gate.d.ts
/**
 * Holds an RSC response until the layouts above the route's first loading
 * boundary have rendered, so that a layout's redirect(), notFound(),
 * forbidden() or unauthorized() still answers the request: a redirect through
 * the `X-Vinext-Rsc-Redirect` side channel, and the others with their
 * boundary's status. The layouts render once, in the render itself. A
 * signal from a component a layout renders streams in the payload, as in
 * Next.js.
 */
export type AppPageLayoutGate = {
  /** Holds the response until the layout with `layoutId` has rendered. */
  hold(layoutId: string, layoutIndex: number): void;
  /** Reports how the layout with `layoutId` rendered. */
  settle(layoutId: string, failure?: {
    error: unknown;
  }): void;
  /**
   * The outermost held layout that threw, once every held layout `isRendered`
   * includes has rendered, or null. An error elsewhere in the render doesn't
   * stop the wait, as Flight goes on to render the other entries, but the
   * render ending does: `ended` settles when its stream closes or errors.
   */
  wait(isRendered: (layoutId: string) => boolean, ended: Promise<unknown>): Promise<AppPageLayoutGateFailure | null>;
};
type AppPageLayoutGateFailure = {
  error: unknown;
  layoutIndex: number;
};
export declare function createAppPageLayoutGate(): AppPageLayoutGate;
export declare function registerAppPageLayoutGate(elements: object, gate: AppPageLayoutGate): void;
/** The gate of the layouts in `element`, an App Router elements record. */
export declare function getAppPageLayoutGate(element: unknown): AppPageLayoutGate | null;
//#endregion