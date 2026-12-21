import React from "react";
import { IncomingMessage, ServerResponse } from "node:http";
import { ErrorInfo, catchError as catchError$1, unstable_catchError as unstable_catchError$1 } from "@vinext/types/next/vinext/error";
//#region src/shims/error.d.ts
export type ErrorProps = {
  statusCode: number;
  hostname?: string;
  title?: string;
  withDarkMode?: boolean;
};
type ErrorPageContext = {
  err?: (Error & {
    statusCode?: number;
  }) | null;
  req?: IncomingMessage;
  res?: ServerResponse;
};
declare function getErrorInitialProps({ err, req, res }: ErrorPageContext): ErrorProps;
declare class ErrorComponent<P = {}> extends React.Component<P & ErrorProps> {
  static displayName: string;
  static getInitialProps: typeof getErrorInitialProps;
  static origGetInitialProps: typeof getErrorInitialProps;
  render(): React.ReactElement;
}
export declare const catchError: typeof catchError$1;
export declare const unstable_catchError: typeof unstable_catchError$1;
//#endregion
export { type ErrorInfo, ErrorComponent as default };