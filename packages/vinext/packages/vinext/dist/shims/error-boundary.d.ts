import React from "react";
//#region src/shims/error-boundary.d.ts
export type ErrorBoundaryProps = {
  fallback: React.ComponentType<{
    error: unknown;
    reset: () => void;
  }>;
  children: React.ReactNode;
  /** Whether this boundary renders global-error, at the root of the page. */
  isGlobalErrorBoundary?: boolean;
  resetKey?: string | null;
};
export type SerializedBoundaryError = {
  digest?: string;
  message: string;
  name?: string;
  stack?: string;
};
export declare function SerializedErrorBoundary({ fallback: Fallback, error }: {
  fallback: React.ComponentType<{
    error: Error & {
      digest?: string;
    };
    reset: () => void;
  }>;
  error: SerializedBoundaryError;
}): import("react/jsx-runtime").JSX.Element;
type CapturedError = {
  thrownValue: unknown;
};
type RedirectBoundaryState = {
  redirect: string | null;
  redirectType: "push" | "replace" | null;
  previousResetKey: string | null;
};
type RedirectBoundaryProps = {
  children?: React.ReactNode;
  resetKey?: string | null;
};
type ErrorBoundaryInnerProps = {
  isImplicitRootErrorBoundary?: boolean;
  pathname: string | null;
  wrapsGlobalErrorBoundary?: boolean;
} & ErrorBoundaryProps;
export type ErrorBoundaryState = {
  error: CapturedError | null;
  previousPathname: string | null;
  previousResetKey: string | null;
};
export declare class RedirectErrorBoundary extends React.Component<RedirectBoundaryProps, RedirectBoundaryState> {
  constructor(props: RedirectBoundaryProps);
  static getDerivedStateFromProps(props: RedirectBoundaryProps, state: RedirectBoundaryState): RedirectBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Omit<RedirectBoundaryState, "previousResetKey">;
  render(): string | number | bigint | boolean | import("react/jsx-runtime").JSX.Element | Iterable<React.ReactNode> | Promise<React.AwaitedReactNode> | null | undefined;
}
export declare function RedirectBoundary({ children, resetKey }: RedirectBoundaryProps): import("react/jsx-runtime").JSX.Element;
/**
 * Generic ErrorBoundary used to wrap route segments with error.tsx.
 * This must be a client component since error boundaries use
 * componentDidCatch / getDerivedStateFromError.
 */
export declare class ErrorBoundaryInner extends React.Component<ErrorBoundaryInnerProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryInnerProps);
  static getDerivedStateFromProps(props: ErrorBoundaryInnerProps, state: ErrorBoundaryState): ErrorBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState>;
  handleDevErrorRecovery: () => void;
  componentDidMount(): void;
  componentWillUnmount(): void;
  reset: () => void;
  render(): string | number | bigint | boolean | import("react/jsx-runtime").JSX.Element | Iterable<React.ReactNode> | Promise<React.AwaitedReactNode> | null | undefined;
}
export declare function ErrorBoundary({ fallback, children, isGlobalErrorBoundary, resetKey }: ErrorBoundaryProps): import("react/jsx-runtime").JSX.Element;
export declare function GlobalErrorBoundary({ fallback, children, wrapsGlobalErrorBoundary }: {
  fallback: React.ComponentType<{
    error: unknown;
    reset: () => void;
  }>;
  children: React.ReactNode;
  wrapsGlobalErrorBoundary?: boolean;
}): import("react/jsx-runtime").JSX.Element;
type NotFoundBoundaryProps = {
  fallback: React.ReactNode;
  children: React.ReactNode;
  resetKey?: string | null;
  /** A parallel slot boundary's id, which the document may render caught. */
  caughtId?: string;
};
type NotFoundBoundaryInnerProps = {
  pathname: string | null;
  initiallyNotFound?: boolean;
} & NotFoundBoundaryProps;
type NotFoundBoundaryState = {
  notFound: boolean;
  previousPathname: string | null;
  previousResetKey: string | null;
};
/**
 * Inner class component that catches notFound() errors and renders the
 * not-found.tsx fallback. Resets when the pathname or the caller's segment
 * reset key changes.
 *
 * The ErrorBoundary above re-throws notFound errors so they propagate up to this
 * boundary. This must be placed above the ErrorBoundary in the component tree.
 */
export declare class NotFoundBoundaryInner extends React.Component<NotFoundBoundaryInnerProps, NotFoundBoundaryState> {
  constructor(props: NotFoundBoundaryInnerProps);
  componentDidMount(): void;
  static getDerivedStateFromProps(props: NotFoundBoundaryInnerProps, state: NotFoundBoundaryState): NotFoundBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Partial<NotFoundBoundaryState>;
  render(): string | number | bigint | boolean | import("react/jsx-runtime").JSX.Element | Iterable<React.ReactNode> | Promise<React.AwaitedReactNode> | null | undefined;
}
/**
 * Fallback for a page-level access boundary whose file belongs to an ancestor
 * layout. Rethrowing from the fallback hands the signal to the next boundary
 * up, so that layout's copy renders in place of the layouts below it while the
 * page-level boundary keeps the element shape sibling routes share.
 */
export declare function HttpAccessFallbackPassthrough({ status }: {
  status: 401 | 403 | 404;
}): never;
/**
 * Wrapper that reads the current pathname and passes it to the inner class
 * component.
 */
export declare function NotFoundBoundary({ fallback, children, resetKey, caughtId }: NotFoundBoundaryProps): import("react/jsx-runtime").JSX.Element;
type ForbiddenBoundaryProps = {
  fallback: React.ReactNode;
  children: React.ReactNode;
  resetKey?: string | null;
};
type ForbiddenBoundaryInnerProps = {
  pathname: string | null;
} & ForbiddenBoundaryProps;
type ForbiddenBoundaryState = {
  forbidden: boolean;
  previousPathname: string | null;
  previousResetKey: string | null;
};
export declare class ForbiddenBoundaryInner extends React.Component<ForbiddenBoundaryInnerProps, ForbiddenBoundaryState> {
  constructor(props: ForbiddenBoundaryInnerProps);
  static getDerivedStateFromProps(props: ForbiddenBoundaryInnerProps, state: ForbiddenBoundaryState): ForbiddenBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Partial<ForbiddenBoundaryState>;
  render(): string | number | bigint | boolean | import("react/jsx-runtime").JSX.Element | Iterable<React.ReactNode> | Promise<React.AwaitedReactNode> | null | undefined;
}
export declare function ForbiddenBoundary({ fallback, children, resetKey }: ForbiddenBoundaryProps): import("react/jsx-runtime").JSX.Element;
type UnauthorizedBoundaryProps = {
  fallback: React.ReactNode;
  children: React.ReactNode;
  resetKey?: string | null;
};
type UnauthorizedBoundaryInnerProps = {
  pathname: string | null;
} & UnauthorizedBoundaryProps;
type UnauthorizedBoundaryState = {
  unauthorized: boolean;
  previousPathname: string | null;
  previousResetKey: string | null;
};
export declare class UnauthorizedBoundaryInner extends React.Component<UnauthorizedBoundaryInnerProps, UnauthorizedBoundaryState> {
  constructor(props: UnauthorizedBoundaryInnerProps);
  static getDerivedStateFromProps(props: UnauthorizedBoundaryInnerProps, state: UnauthorizedBoundaryState): UnauthorizedBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Partial<UnauthorizedBoundaryState>;
  render(): string | number | bigint | boolean | import("react/jsx-runtime").JSX.Element | Iterable<React.ReactNode> | Promise<React.AwaitedReactNode> | null | undefined;
}
export declare function UnauthorizedBoundary({ fallback, children, resetKey }: UnauthorizedBoundaryProps): import("react/jsx-runtime").JSX.Element;
export type DevRecoveryBoundaryProps = {
  isImplicitRootErrorBoundary?: boolean;
  resetKey: number;
  onCatch?: (resetKey: number) => void;
  children?: React.ReactNode;
};
type DevRecoveryBoundaryState = {
  error: CapturedError | null;
  previousResetKey: number;
};
export declare class DevRecoveryBoundary extends React.Component<DevRecoveryBoundaryProps, DevRecoveryBoundaryState> {
  constructor(props: DevRecoveryBoundaryProps);
  static getDerivedStateFromProps(props: DevRecoveryBoundaryProps, state: DevRecoveryBoundaryState): DevRecoveryBoundaryState | null;
  static getDerivedStateFromError(error: unknown): Partial<DevRecoveryBoundaryState>;
  handleDevErrorRecovery: () => void;
  componentDidMount(): void;
  componentWillUnmount(): void;
  componentDidCatch(): void;
  render(): React.ReactNode;
}
//#endregion