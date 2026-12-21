import { splitPathnameForRouteMatch } from "./utils.js";
import { fnv1a64 } from "../utils/hash.js";
//#region src/routing/hashed-route-patterns.ts
/**
* Hybrid App/Pages clients need App route handler patterns only to decide
* route ownership, so they receive them with every static segment hashed and
* never see the handlers' paths in plain text (issue #3624). Dynamic parts
* stay as they are, so a hashed pattern matches a hashed URL with the usual
* route trie. A collision can only add a false handler match, which sends the
* navigation to the document.
*/
function hashRouteSegment(segment) {
	return fnv1a64(segment).slice(0, 8);
}
function hashRoutePatternParts(patternParts) {
	return patternParts.map((part) => part.startsWith(":") ? part : hashRouteSegment(part));
}
function hashRoutePathname(pathname) {
	return "/" + splitPathnameForRouteMatch(pathname).map(hashRouteSegment).join("/");
}
//#endregion
export { hashRoutePathname, hashRoutePatternParts };
