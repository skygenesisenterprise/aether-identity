export declare const KUMO_AETHER_IDENTITY_LOGO_VARIANTS: {
    readonly variant: {
        readonly glyph: {
            readonly description: "Cloud glyph only (logomark)";
        };
        readonly full: {
            readonly description: "Full logo with cloud glyph and wordmark stacked";
        };
    };
    readonly color: {
        readonly color: {
            readonly description: "Brand colors (orange/yellow gradient cloud, dark gray text)";
        };
        readonly black: {
            readonly description: "Solid black logo";
        };
        readonly white: {
            readonly description: "Solid white logo (for dark backgrounds)";
        };
    };
};
export declare const KUMO_AETHER_IDENTITY_LOGO_DEFAULT_VARIANTS: {
    readonly variant: "full";
    readonly color: "color";
};
export type AetherIdentityLogoVariant = keyof typeof KUMO_AETHER_IDENTITY_LOGO_VARIANTS.variant;
export type AetherIdentityLogoColor = keyof typeof KUMO_AETHER_IDENTITY_LOGO_VARIANTS.color;
export interface AetherIdentityLogoProps extends React.SVGAttributes<SVGSVGElement> {
    /**
     * Logo variant
     * - `glyph`: Cloud icon only
     * - `full`: Cloud icon with "AETHER_IDENTITY" wordmark below
     * @default "full"
     */
    variant?: AetherIdentityLogoVariant;
    /**
     * Color scheme
     * - `color`: Brand colors (orange/yellow cloud, dark gray wordmark)
     * - `black`: Solid black
     * - `white`: Solid white (for dark backgrounds)
     * @default "color"
     */
    color?: AetherIdentityLogoColor;
}
/**
 * AetherIdentity logo component.
 *
 * @example Glyph only (cloud icon)
 * ```tsx
 * <AetherIdentityLogo variant="glyph" className="w-12" />
 * ```
 *
 * @example Full logo with wordmark
 * ```tsx
 * <AetherIdentityLogo variant="full" className="w-40" />
 * ```
 *
 * @example White logo for dark backgrounds
 * ```tsx
 * <AetherIdentityLogo color="white" className="w-32" />
 * ```
 *
 * @example Black logo
 * ```tsx
 * <AetherIdentityLogo color="black" className="w-32" />
 * ```
 */
export declare const AetherIdentityLogo: import("react").ForwardRefExoticComponent<AetherIdentityLogoProps & import("react").RefAttributes<SVGSVGElement>>;
export interface PoweredByAetherIdentityProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
    /**
     * Color scheme for the logo and text
     * @default "color"
     */
    color?: AetherIdentityLogoColor;
}
/**
 * "Powered by AetherIdentity" badge component.
 *
 * Renders a link to aether-identity.com with the AetherIdentity glyph and "Powered by AetherIdentity" text.
 *
 * @example Basic usage
 * ```tsx
 * <PoweredByAetherIdentity />
 * ```
 *
 * @example White variant for dark backgrounds
 * ```tsx
 * <PoweredByAetherIdentity color="white" />
 * ```
 *
 * @example Custom link
 * ```tsx
 * <PoweredByAetherIdentity href="https://github.com/skygenesisenterprise/aether-identity" />
 * ```
 */
export declare const PoweredByAetherIdentity: import("react").ForwardRefExoticComponent<PoweredByAetherIdentityProps & import("react").RefAttributes<HTMLAnchorElement>>;
export type AetherIdentityLogoSvgVariant = "glyph" | "full";
export type AetherIdentityLogoSvgColor = "color" | "black" | "white";
export interface GenerateAetherIdentityLogoSvgOptions {
    /**
     * Logo variant
     * - `glyph`: Cloud icon only
     * - `full`: Cloud icon with "AETHER_IDENTITY" wordmark
     * @default "full"
     */
    variant?: AetherIdentityLogoSvgVariant;
    /**
     * Color scheme
     * - `color`: Brand colors (orange/yellow cloud, dark gray wordmark)
     * - `black`: Solid black
     * - `white`: Solid white
     * @default "color"
     */
    color?: AetherIdentityLogoSvgColor;
}
/**
 * Generates SVG markup string for the AetherIdentity logo.
 *
 * Useful for copying to clipboard or embedding in non-React contexts.
 *
 * @example Copy glyph SVG to clipboard
 * ```tsx
 * const svg = generateAetherIdentityLogoSvg({ variant: "glyph" });
 * await navigator.clipboard.writeText(svg);
 * ```
 *
 * @example Generate full logo in black
 * ```tsx
 * const svg = generateAetherIdentityLogoSvg({ variant: "full", color: "black" });
 * ```
 */
export declare function generateAetherIdentityLogoSvg(options?: GenerateAetherIdentityLogoSvgOptions): string;
