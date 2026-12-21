import * as React$1 from "react";
//#region src/shims/app-router-scroll.d.ts
export declare class AppRouterScrollTargetInner extends React$1.Component<{
  children: React$1.ReactNode;
  commitId: number | null;
}> {
  scheduledCommitId: number | null;
  schedulePotentialScroll: () => void;
  handlePotentialScroll: () => void;
  componentDidMount(): void;
  componentDidUpdate(): void;
  componentWillUnmount(): void;
  render(): React$1.ReactNode;
}
export declare function AppRouterScrollCommitProvider({ children, commitId }: {
  children?: React$1.ReactNode;
  commitId: number | null;
}): import("react/jsx-runtime").JSX.Element;
export declare function AppRouterScrollTarget({ children }: {
  children: React$1.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
//#endregion