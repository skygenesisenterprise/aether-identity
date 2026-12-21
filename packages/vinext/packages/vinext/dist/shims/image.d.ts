import { getImageProps, imageOptimizationUrl } from "./image-props.js";
import React from "react";
import { ImageLoader, ImageProps as ImageProps$1, StaticImageData, StaticRequire } from "@vinext/types/next/upstream/dist/shared/lib/get-img-props";
//#region src/shims/image.d.ts
export type ImageLoaderProps = Parameters<ImageLoader>[0];
export type ImageProps = ImageProps$1;
declare const Image: React.ForwardRefExoticComponent<ImageProps & React.RefAttributes<HTMLImageElement>>;
//#endregion
export { type ImageLoader, type StaticImageData, type StaticRequire, Image as default, getImageProps, imageOptimizationUrl };