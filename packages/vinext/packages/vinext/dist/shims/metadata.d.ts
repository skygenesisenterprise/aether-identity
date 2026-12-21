import { ThenableParamsObserver } from "./thenable-params.js";
import { ResolvedViewport as ResolvedViewport$1, Viewport as Viewport$1 } from "@vinext/types/next/upstream/dist/lib/metadata/types/metadata-interface";
//#region src/shims/metadata.d.ts
export type Viewport = Viewport$1;
export type ResolvedViewport = ResolvedViewport$1;
/**
 * Resolve viewport config from a module. Handles both static `viewport` export
 * and async `generateViewport()` function.
 */
export declare function resolveModuleViewport(mod: Record<string, unknown>, params?: Record<string, string | string[]>, searchParams?: Record<string, string | string[]>, parent?: Promise<ResolvedViewport>, searchParamsObserver?: ThenableParamsObserver): Promise<Viewport | null>;
/**
 * Merge viewport configs from multiple sources (layouts + page).
 * Later entries override earlier ones.
 */
export declare const DEFAULT_VIEWPORT: ResolvedViewport;
export declare function mergeViewport(viewportList: readonly Viewport[]): ResolvedViewport;
/**
 * React component that renders viewport meta tags into <head>.
 */
export declare function ViewportHead({ viewport }: {
  viewport: Viewport;
}): import("react/jsx-runtime").JSX.Element;
type MetadataTitle = string | {
  default?: string;
  template?: string | null;
  absolute?: string;
};
export type Metadata = {
  title?: MetadataTitle;
  description?: string;
  generator?: string;
  applicationName?: string;
  referrer?: string;
  keywords?: string | string[];
  authors?: Array<{
    name?: string;
    url?: string;
  }> | {
    name?: string;
    url?: string;
  };
  creator?: string;
  publisher?: string;
  robots?: string | {
    index?: boolean;
    follow?: boolean;
    googleBot?: string | {
      index?: boolean;
      follow?: boolean;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  openGraph?: {
    title?: MetadataTitle;
    description?: string;
    url?: string | URL;
    siteName?: string;
    images?: string | URL | SocialImageDescriptor | Array<string | URL | SocialImageDescriptor>;
    videos?: OGVideo | OGVideo[];
    audio?: OGAudio | OGAudio[];
    emails?: string | string[];
    phoneNumbers?: string | string[];
    faxNumbers?: string | string[];
    locale?: string;
    alternateLocale?: string | string[];
    type?: string;
    publishedTime?: string;
    modifiedTime?: string;
    authors?: string[];
  } | null;
  twitter?: {
    card?: string;
    site?: string;
    siteId?: string;
    title?: MetadataTitle;
    description?: string;
    images?: string | URL | SocialImageDescriptor | Array<string | URL | SocialImageDescriptor>;
    creator?: string;
    creatorId?: string;
    players?: TwitterPlayerDescriptor | TwitterPlayerDescriptor[];
    app?: TwitterAppDescriptor;
  } | null;
  icons?: IconsMetadata;
  manifest?: string | URL;
  alternates?: {
    canonical?: string | URL;
    languages?: Record<string, string | URL>;
    media?: Record<string, string | URL>;
    types?: Record<string, string | URL>;
  };
  verification?: {
    google?: string;
    yahoo?: string;
    yandex?: string;
    other?: Record<string, string | string[]>;
  };
  metadataBase?: URL | null;
  appleWebApp?: {
    capable?: boolean;
    title?: string;
    statusBarStyle?: string;
    startupImage?: string | Array<{
      url: string;
      media?: string;
    }>;
  };
  formatDetection?: {
    email?: boolean;
    address?: boolean;
    telephone?: boolean;
  };
  category?: string;
  itunes?: {
    appId: string;
    appArgument?: string;
  };
  appLinks?: {
    ios?: AppLinksApple | AppLinksApple[];
    iphone?: AppLinksApple | AppLinksApple[];
    ipad?: AppLinksApple | AppLinksApple[];
    android?: AppLinksAndroid | AppLinksAndroid[];
    windows_phone?: AppLinksWindows | AppLinksWindows[];
    windows?: AppLinksWindows | AppLinksWindows[];
    windows_universal?: AppLinksWindows | AppLinksWindows[];
    web?: AppLinksWeb | AppLinksWeb[];
  };
  other?: Record<string, string | string[]>;
  [key: string]: unknown;
};
type AppLinksApple = {
  url: string | URL;
  app_store_id?: string | number;
  app_name?: string;
};
type AppLinksAndroid = {
  package: string;
  url?: string | URL;
  class?: string;
  app_name?: string;
};
type AppLinksWindows = {
  url: string | URL;
  app_id?: string;
  app_name?: string;
};
type AppLinksWeb = {
  url: string | URL;
  should_fallback?: boolean;
};
type TwitterPlayerDescriptor = {
  playerUrl: string | URL;
  streamUrl: string | URL;
  width: number;
  height: number;
};
type TwitterAppDescriptor = {
  id: {
    iphone?: string | number;
    ipad?: string | number;
    googleplay?: string;
  };
  url?: {
    iphone?: string | URL;
    ipad?: string | URL;
    googleplay?: string | URL;
  };
  name?: string;
};
type OGVideoDescriptor = {
  url: string | URL;
  secureUrl?: string | URL;
  type?: string;
  width?: string | number;
  height?: string | number;
};
type OGVideo = string | URL | OGVideoDescriptor;
type OGAudioDescriptor = {
  url: string | URL;
  secureUrl?: string | URL;
  type?: string;
};
type OGAudio = string | URL | OGAudioDescriptor;
type SocialImageDescriptor = {
  url: string | URL;
  alt?: string;
  width?: number;
  height?: number;
  type?: string;
};
type IconDescriptor = {
  url: string | URL;
  type?: string;
  sizes?: string;
  color?: string;
  rel?: string;
  media?: string;
  fetchPriority?: "high" | "low" | "auto";
};
type IconInput = string | URL | IconDescriptor;
type IconsMap = {
  icon?: IconInput | IconInput[];
  shortcut?: IconInput | IconInput[];
  apple?: IconInput | IconInput[];
  other?: IconDescriptor | IconDescriptor[];
};
type IconsMetadata = IconInput | IconInput[] | IconsMap;
export type MetadataMergeEntry = {
  /** Passes on the title template it received rather than its own. */
  isPage?: boolean;
  metadata: Metadata;
};
/**
 * Merge metadata from multiple sources (layouts + page).
 *
 * The list is ordered [rootLayout, nestedLayout, ..., page], with titles
 * resolved as {@link mergeMetadataEntries} does.
 *
 * Shallow merge: later entries override earlier ones (per Next.js docs).
 */
export declare function mergeMetadata(metadataList: Metadata[]): Metadata;
/**
 * Post-process merged metadata to cross-fill openGraph and Twitter fields.
 *
 * Next.js runs this once after all layouts/pages and file-based metadata
 * have been resolved. When openGraph exists, it auto-fills missing
 * twitter:title/description/images from openGraph (falling back to root
 * metadata title/description). Existing openGraph/twitter objects also inherit
 * missing title/description from root metadata.
 *
 * Ported from Next.js:
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/metadata/resolve-metadata.ts
 */
export declare function postProcessMetadata(merged: Metadata): Metadata;
/**
 * Merge metadata from multiple sources (layouts + page).
 *
 * The list is ordered [rootLayout, nestedLayout, ..., page]. Like Next.js's
 * accumulateMetadata, each title resolves with the template of the title
 * before it: a `title.template` wraps later titles, not its own entry's
 * `title.default`, and a plain-string title, or one without a template,
 * clears it. An `isPage` entry passes on the template it received.
 * `title.absolute` skips all templates.
 *
 * For top-level keys, later entries override earlier ones. `other` custom meta
 * tags are the exception: Next.js merges those across segments.
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/metadata/resolve-metadata.ts (accumulateMetadata)
 */
export declare function mergeMetadataEntries(entries: readonly MetadataMergeEntry[]): Metadata;
/**
 * Merge metadata into the `parent` a later segment's resolver receives. Like
 * {@link mergeMetadataEntries}, except the title stays resolved as Next.js's
 * `{ absolute, template }`, so `(await parent).title?.absolute` reads the
 * title so far. `template` is the last title's own, the one the next title
 * gets, so merging this parent with later entries resolves their titles as
 * the full merge does.
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/lib/metadata/resolvers/resolve-title.ts
 */
export declare function mergeParentMetadataEntries(entries: readonly MetadataMergeEntry[]): Metadata;
/**
 * Resolve metadata from a module. Handles both static `metadata` export
 * and async `generateMetadata()` function.
 *
 * @param parent - A Promise that resolves to the accumulated (merged) metadata
 *   from all ancestor segments. Passed as the second argument to
 *   `generateMetadata()`, matching Next.js's eager-execution-with-serial-
 *   resolution approach. If not provided, defaults to a promise that resolves
 *   to an empty object (so `await parent` never throws).
 */
export declare function resolveModuleMetadata(mod: Record<string, unknown>, params?: Record<string, string | string[]>, searchParams?: Record<string, string | string[]>, parent?: Promise<Metadata>, searchParamsObserver?: ThenableParamsObserver): Promise<Metadata | null>;
type MetadataHeadProps = {
  metadata: Metadata;
  pathname?: string;
  trailingSlash?: boolean;
  streamedIconKey?: string;
};
export declare function renderMetadataToHtml(metadata: Metadata, pathname?: string, options?: {
  trailingSlash?: boolean;
  streamedIconKey?: string;
}): string;
export declare function MetadataHead({ metadata, pathname, trailingSlash, streamedIconKey }: MetadataHeadProps): import("react/jsx-runtime").JSX.Element;
//#endregion