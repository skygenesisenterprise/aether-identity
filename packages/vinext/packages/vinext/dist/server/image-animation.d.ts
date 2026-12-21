import { ImageSourceReader } from "./image-source-reader.js";
//#region src/server/image-animation.d.ts
/**
 * Whether a source is an animated GIF, PNG or WebP, judged by its signature.
 * The source is parsed as it streams in, so only the bytes a format's check
 * needs are read, and none are kept beyond what the reader holds to replay.
 */
export declare function isAnimatedImage(source: ImageSourceReader): Promise<boolean>;
//#endregion