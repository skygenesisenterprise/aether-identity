import React from "react";
//#region src/shims/app-router-tree-context.d.ts
export declare const AppRouterTreeContext: React.Context<boolean> | null;
export declare function withAppRouterTree(children: React.ReactElement): React.ReactElement;
/**
 * Whether the calling component renders in an App Router tree. RSC renders the
 * App Router only, and react-server has no context support. On the server,
 * the App Router SSR entry marks its tree; in the browser, App Router
 * documents set `window.next.appDir` before anything renders, which also
 * covers separate client roots (e.g. a modal rendered with createRoot).
 * Everything else (Pages Router pages, `pages/_document`, ad-hoc
 * react-dom/server renders) reads false: there, next/dynamic keeps its
 * boundary (Pages next/dynamic is react-loadable, which never suspends) and
 * next/head manages the document head.
 */
export declare function useIsAppRouterTree(): boolean;
//#endregion