import React from "react";
//#region src/shims/caught-not-found-boundaries.d.ts
export declare const CAUGHT_NOT_FOUND_BOUNDARIES_GLOBAL = "__VINEXT_CAUGHT_NOT_FOUND__";
/** The boundaries that caught, and those of them the document rendered. */
export type CaughtNotFoundBoundaries = {
  ids: ReadonlySet<string>;
  rendered: Set<string>;
};
export declare const CaughtNotFoundBoundariesContext: React.Context<CaughtNotFoundBoundaries | null> | null;
export declare function withCaughtNotFoundBoundaries(boundaries: CaughtNotFoundBoundaries, children: React.ReactElement): React.ReactElement;
/** Whether the boundary with this id caught a notFound() in the document. */
export declare function useCaughtNotFoundBoundary(id: string | undefined): boolean;
/** A hydrated boundary consumes its id, so a later mount renders its children. */
export declare function consumeCaughtNotFoundBoundary(id: string | undefined): void;
//#endregion