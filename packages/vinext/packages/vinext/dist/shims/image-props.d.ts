import React from "react";
import { ImageProps, ImgProps, StaticImport } from "@vinext/types/next/upstream/dist/shared/lib/get-img-props";
//#region src/shims/image-props.d.ts
export declare const __isDev: boolean;
/**
 * Whether dangerouslyAllowSVG is enabled in next.config.js.
 * When false (default), .svg sources auto-skip the optimization endpoint
 * and are served directly, matching Next.js behavior.
 * When true, .svg sources are routed through the optimizer (served as-is
 * with security headers).
 */
export declare const __dangerouslyAllowSVG: boolean;
export declare const __globallyUnoptimized: boolean;
/**
 * Validate that a remote URL is allowed by the configured remote patterns.
 * Returns true if the URL is allowed, false otherwise.
 *
 * When no remotePatterns/domains are configured, all remote URLs are allowed
 * (backwards-compatible — user hasn't opted into restriction).
 *
 * When patterns ARE configured, only matching URLs are allowed.
 * In development, non-matching URLs produce a console warning.
 * In production, non-matching URLs are blocked (src replaced with empty string).
 *
 * Private-IP hostnames are additionally rejected unless dangerouslyAllowLocalIP
 * is set, mirroring Next.js's fetchExternalImage guard.
 */
export declare function validateRemoteUrl(src: string): {
  allowed: boolean;
  reason?: string;
};
/**
 * Sanitize a blurDataURL to prevent CSS injection.
 *
 * A crafted data URL containing `)` can break out of the `url()` CSS function,
 * allowing injection of arbitrary CSS properties or rules. Characters like `{`,
 * `}`, and `\` can also assist in crafting injection payloads.
 *
 * This validates the URL starts with `data:image/` and rejects characters that
 * could escape the `url()` context. Semicolons are allowed since they're part
 * of valid data URLs (`data:image/png;base64,...`) and harmless inside `url()`.
 *
 * Returns undefined for invalid URLs, which causes the blur placeholder to be
 * skipped gracefully.
 */
export declare function sanitizeBlurDataURL(url: string): string | undefined;
/**
 * Determine if a src is a remote URL (CDN-optimizable) or local.
 */
export declare function isRemoteUrl(src: string): boolean;
export declare function isSvgUrl(src: string): boolean;
export declare function getFillStyle(style?: React.CSSProperties, backgroundStyle?: React.CSSProperties): React.CSSProperties;
/**
 * Resolve src, width, height, blurDataURL from Image props (string or StaticImageData).
 * Shared by the Image component and getImageProps to keep behavior in sync.
 */
export declare function resolveImageSource(v: {
  src: string | StaticImport;
  width?: number | `${number}`;
  height?: number | `${number}`;
  blurDataURL?: string;
}): {
  src: string;
  width?: number;
  height?: number;
  blurDataURL?: string;
};
/**
 * Responsive image widths matching Next.js's device sizes config.
 * These are the breakpoints used for srcSet generation.
 * Configurable via `images.deviceSizes` in next.config.js.
 */
export declare const RESPONSIVE_WIDTHS: number[];
/**
 * Parse a `quality` prop like Next.js's `getInt` (shared/lib/get-img-props.ts):
 * finite numbers and digit-only strings pass, anything else becomes NaN, which
 * the default loader treats as 75.
 */
export declare function parseImageQuality(quality: unknown): number | undefined;
/**
 * Build a `/_next/image` optimization URL.
 *
 * In production (Cloudflare Workers), the worker intercepts this path and uses
 * the Images binding to resize/transcode on the fly. In dev, the Vite dev
 * server handles it as a passthrough (serves the original file).
 */
export declare function imageOptimizationUrl(src: string, width: number, quality?: number): string;
export declare function generateImageAttributes(src: string, width: number, quality?: number, sizes?: string): {
  src: string;
  srcSet: string;
};
/**
 * getImageProps — for advanced use cases (picture elements, background images).
 * Returns the props that would be passed to the underlying <img> element.
 */
export declare function getImageProps(props: ImageProps): {
  props: ImgProps;
};
//#endregion