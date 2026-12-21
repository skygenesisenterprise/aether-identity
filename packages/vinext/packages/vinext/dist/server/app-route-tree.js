import { ElementsContext, Slot } from "../shims/slot.js";
import { Fragment, createElement } from "react";
//#region src/server/app-route-tree.ts
/**
* Builds the App Router route tree after a sibling that the browser uses to
* write navigation history. Insertion effects run in tree order, so that
* sibling's effect runs before React mutates the route tree's DOM, like
* Next.js' HistoryUpdater.
*
* The server and the browser must render this same shape: a second child
* changes the useId values of everything below it, so SSR passes null in the
* sibling's place to keep hydrated ids matching.
*/
function createAppRouteTree(options) {
	return createElement(Fragment, null, options.historyCommit, createElement(ElementsContext.Provider, { value: options.elements }, createElement(Slot, { id: options.routeId })));
}
//#endregion
export { createAppRouteTree };
