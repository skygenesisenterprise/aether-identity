import { UserAgent, userAgent, userAgentFromString } from "./user-agent.js";
//#region src/shims/server.d.ts
/**
 * next/server shim
 *
 * Provides NextRequest, NextResponse, and related types that work with
 * standard Web APIs (Request/Response). This means they work on Node,
 * Cloudflare Workers, Deno, and any WinterCG-compatible runtime.
 *
 * This is a pragmatic subset — we implement the most commonly used APIs
 * rather than bug-for-bug parity with Next.js internals.
 */
/** @deprecated Import ImageResponse from `next/og` instead. */
export declare function ImageResponse(): never;
export type RequestInit = globalThis.RequestInit & {
  nextConfig?: {
    basePath?: string;
    i18n?: {
      locales: readonly string[];
      defaultLocale: string;
      domains?: ReadonlyArray<{
        domain: string;
        defaultLocale: string;
        locales?: readonly string[];
        http?: true;
      }>;
    } | null;
    trailingSlash?: boolean;
    skipTrailingSlashRedirect?: boolean;
  };
  /**
   * vinext-internal: the host the request was made to, when the URL carries
   * the server's own origin instead. It picks the i18n domain locale.
   */
  requestHost?: string;
  signal?: AbortSignal;
  duplex?: "half";
};
export declare class NextRequest extends Request {
  private _nextUrl;
  private _url;
  private _cookies;
  constructor(input: URL | RequestInfo, init?: RequestInit);
  get nextUrl(): NextURL;
  get url(): string;
  get cookies(): RequestCookies;
  get page(): void;
  get ua(): void;
  /**
   * Client IP address. Next.js removed `ip` in v15; vinext keeps it as an
   * extension. Returns undefined unless the value comes from a trusted source.
   *
   * On Cloudflare Workers (the request carries `cf` metadata), Cloudflare's
   * edge sets `CF-Connecting-IP`. Elsewhere these headers are client-supplied
   * and are only honored behind a trusted proxy (`VINEXT_TRUST_PROXY` /
   * `VINEXT_TRUSTED_HOSTS`), matching the `X-Forwarded-*` policy.
   */
  get ip(): string | undefined;
  /**
   * Geolocation data. Next.js removed `geo` in v15; vinext keeps it as an
   * extension. Read from Cloudflare's `request.cf` metadata on Workers, or
   * from platform geo headers behind a trusted proxy. Returns undefined
   * otherwise, because any client can send these headers.
   */
  get geo(): {
    city?: string;
    country?: string;
    region?: string;
    latitude?: string;
    longitude?: string;
  } | undefined;
  /**
   * The build ID of the Next.js application.
   * Delegates to `nextUrl.buildId` to match Next.js API surface.
   * Can be used in middleware to detect deployment skew between client and server.
   */
  get buildId(): string | undefined;
}
export declare class NextResponse<_Body = unknown> extends Response {
  private _cookies;
  constructor(body?: BodyInit | null, init?: ResponseInit);
  get cookies(): ResponseCookies;
  /**
   * Create a JSON response.
   */
  static json<JsonBody>(body: JsonBody, init?: ResponseInit): NextResponse<JsonBody>;
  /**
   * Create a redirect response.
   */
  static redirect(url: string | URL | {
    toString(): string;
  }, init?: number | ResponseInit): NextResponse;
  /**
   * Create a rewrite response (middleware pattern).
   * Sets the x-middleware-rewrite header.
   */
  static rewrite(destination: string | URL | {
    toString(): string;
  }, init?: MiddlewareResponseInit): NextResponse;
  /**
   * Continue to the next handler (middleware pattern).
   * Sets the x-middleware-next header.
   */
  static next(init?: MiddlewareResponseInit): NextResponse;
}
export type NextURLConfig = {
  basePath?: string;
  /**
   * Request headers. As in Next.js's `getHostname`, a Host header decides the
   * domain locale before the URL's own hostname.
   */
  headers?: Record<string, string | string[] | undefined>;
  nextConfig?: {
    i18n?: {
      locales: string[];
      defaultLocale: string;
      domains?: Array<{
        domain: string;
        defaultLocale: string;
        locales?: string[];
      }>;
    };
    /**
     * When true, `href`/`toString()` formats non-root, non-file-like pathnames
     * with a trailing slash. Matches Next.js's `formatNextPathnameInfo` so that
     * `NextResponse.redirect(request.nextUrl)` and `NextResponse.rewrite(url)`
     * honour the user's `trailingSlash` config.
     */
    trailingSlash?: boolean;
    /**
     * When true, the trailing slash follows the parsed URL instead, and
     * `trailingSlash` only decides the root, like Next.js's
     * getNextPathnameInfo. Without the trailing-slash redirect, requests
     * arrive in either form, so the config can no longer be applied as a
     * policy.
     */
    skipTrailingSlashRedirect?: boolean;
  };
};
export declare class NextURL {
  /** Internal URL stores the pathname WITHOUT basePath or locale prefix. */
  private _url;
  /**
   * The configured basePath (from nextConfig). May differ from the active
   * `_basePath`: parsing only activates basePath when the URL's pathname
   * actually carries the configured prefix.
   */
  private _configBasePath;
  private _basePath;
  private _configTrailingSlash;
  private _manualTrailingSlash;
  private _trailingSlash;
  private _locale;
  private _configDefaultLocale;
  private _defaultLocale;
  private _locales;
  private _domains;
  private _domainLocale;
  private _headers;
  private _buildId;
  /** First page segment of a raw data pathname, where its locale sits. */
  private _dataPathSegment;
  /** The locale parsed from that segment, if it is one. */
  private _dataPathLocale;
  constructor(input: string | URL, base?: string | URL, config?: NextURLConfig);
  /**
   * With `skipTrailingSlashRedirect`, take the slash from the parsed pathname
   * (before basePath and locale are stripped), as getNextPathnameInfo does.
   */
  private _analyzeTrailingSlash;
  /** Strip basePath prefix from the internal pathname.
   * Mirrors Next.js's getNextPathnameInfo (re-run by NextURL.analyze() on
   * every parse, including `href` reassignment): basePath is only considered
   * active when the URL's pathname actually starts with the configured
   * basePath prefix. If the pathname is outside the basePath, the active
   * basePath is cleared to "" so that request.nextUrl.basePath reflects the
   * actual URL rather than the config value; if a later `href` assignment
   * moves the URL back inside the basePath, it is re-activated from the
   * configured value. This matches the Next.js behavior tested by
   * middleware-base-path's "should execute from absolute paths" case.
   */
  private _stripBasePath;
  /**
   * Take the build ID from a raw `/_next/data/<buildId>/….json` pathname, as
   * getNextPathnameInfo does. Middleware only sees one when proxy URL
   * normalization is skipped; the pathname is left as is.
   */
  private _parseBuildId;
  /** Extract locale from pathname, stripping it from the internal URL. */
  private _detectPathnameLocale;
  private _analyzeI18n;
  /**
   * A raw data pathname keeps its locale segment, replaced by the current
   * locale once it has been changed.
   */
  private _formatDataPathLocale;
  /**
   * Reconstruct the full pathname with basePath + locale prefix and apply
   * the configured trailingSlash policy.
   * Mirrors Next.js's internal formatNextPathnameInfo().
   */
  private _formatPathname;
  /**
   * Apply the configured trailingSlash policy to a composed pathname. Matches
   * Next.js's `formatNextPathnameInfo`: when `trailingSlash` is true, add a
   * trailing slash unless the path is empty/root; when false, strip a trailing
   * slash unless the path is empty/root.
   */
  private _applyTrailingSlash;
  get href(): string;
  set href(value: string);
  get origin(): string;
  get protocol(): string;
  set protocol(value: string);
  get username(): string;
  set username(value: string);
  get password(): string;
  set password(value: string);
  get host(): string;
  set host(value: string);
  get hostname(): string;
  set hostname(value: string);
  get port(): string;
  set port(value: string);
  /** Returns the pathname WITHOUT basePath or locale prefix. */
  get pathname(): string;
  set pathname(value: string);
  get search(): string;
  set search(value: string);
  get searchParams(): URLSearchParams;
  get hash(): string;
  set hash(value: string);
  get basePath(): string;
  set basePath(value: string);
  get locale(): string;
  set locale(value: string | undefined);
  get defaultLocale(): string | undefined;
  get domainLocale(): typeof this._domainLocale;
  get locales(): string[] | undefined;
  clone(): NextURL;
  toString(): string;
  toJSON(): string;
  /**
   * Matches the Next.js API: `request.nextUrl.buildId`. Next.js derives it
   * from the URL (only `/_next/data/<buildId>/…` paths carry one) and never
   * from the deployment, so a Client Component reads the same value on the
   * server and in the browser.
   */
  get buildId(): string | undefined;
}
type CookieEntry = {
  name: string;
  value: string;
};
export declare class RequestCookies {
  private _headers;
  private _parsed;
  constructor(headers: Headers);
  get(name: string): CookieEntry | undefined;
  getAll(nameOrOptions?: string | CookieEntry): CookieEntry[];
  has(name: string): boolean;
  set(nameOrOptions: string | CookieEntry, value?: string): this;
  delete(names: string | string[]): boolean | boolean[];
  clear(): this;
  get size(): number;
  toString(): string;
  private _serialize;
  private _syncHeader;
  [Symbol.iterator](): MapIterator<[string, CookieEntry]>;
}
export declare function sealRequestHeaders(headers: Headers): Headers;
export declare function sealRequestCookies(cookies: RequestCookies): RequestCookies;
export declare class ResponseCookies {
  private _headers;
  /** Internal map keyed by cookie name — single source of truth. */
  private _parsed;
  constructor(headers: Headers);
  set(...args: [name: string, value: string, options?: CookieOptions] | [options: CookieOptions & {
    name: string;
    value: string;
  }]): this;
  get(...args: [name: string] | [options: {
    name: string;
  }]): ResponseCookieEntry | undefined;
  has(name: string): boolean;
  getAll(...args: [name: string] | [options: {
    name: string;
  }] | []): ResponseCookieEntry[];
  delete(...args: [name: string] | [options: Omit<CookieOptions & {
    name: string;
  }, "maxAge" | "expires">]): this;
  [Symbol.iterator](): MapIterator<[string, ResponseCookieEntry]>;
  toString(): string;
  /** Delete all Set-Cookie headers and re-append from the internal map. */
  private _syncHeaders;
}
type CookieOptions = {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date | number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: true | false | "strict" | "lax" | "none";
  partitioned?: boolean;
  priority?: "low" | "medium" | "high";
};
type ResponseCookieEntry = CookieEntry & CookieOptions;
export type MiddlewareResponseInit = {
  request?: {
    headers?: Headers;
  };
} & ResponseInit;
export type NextMiddlewareResult = NextResponse | Response | null | undefined | void;
export type NextMiddleware = (request: NextRequest, event: NextFetchEvent) => NextMiddlewareResult | Promise<NextMiddlewareResult>;
/**
 * Minimal NextFetchEvent — extends FetchEvent where available,
 * otherwise provides the waitUntil pattern standalone.
 */
export declare class NextFetchEvent {
  sourcePage: string;
  private _waitUntilPromises;
  constructor(params: {
    request?: Request;
    page: string;
    context?: {
      waitUntil(promise: Promise<unknown>): void;
    };
  });
  private _externalWaitUntil?;
  get request(): void;
  respondWith(): void;
  passThroughOnException(): void;
  waitUntil(promise: Promise<unknown>): void;
  get waitUntilPromises(): Promise<unknown>[];
  /** Drain all waitUntil promises. Returns a single promise that settles when all are done. */
  drainWaitUntil(): Promise<PromiseSettledResult<unknown>[]>;
}
/**
 * after() — schedule work after the response is sent.
 *
 * Uses the platform's `waitUntil` (via the per-request ExecutionContext) when
 * available so the task survives past the response on Cloudflare Workers.
 * Node.js dev drains callbacks from its response finish/close lifecycle.
 *
 * Throws when called inside a cached scope — request-specific
 * side-effects must not leak into cached results.
 */
export declare function after<T>(task: Promise<T> | (() => T | Promise<T>)): void;
/**
 * connection() — signals that the response requires a live connection
 * (not a static/cached response). Opts the page out of ISR caching
 * and sets Cache-Control: no-store on the response.
 */
export declare function connection(): Promise<void>;
/**
 * URLPattern re-export — used in middleware for route matching.
 * Available natively in Node 20+, Cloudflare Workers, Deno.
 * Falls back to urlpattern-polyfill if the global is not available.
 */
export declare const URLPattern: typeof globalThis.URLPattern;
//#endregion
export { type UserAgent, userAgent, userAgentFromString };