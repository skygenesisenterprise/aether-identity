"use client";
import { useMergedRef } from "./use-merged-ref.js";
import { RESPONSIVE_WIDTHS, __dangerouslyAllowSVG, __globallyUnoptimized, __isDev, generateImageAttributes, getFillStyle, getImageProps, imageOptimizationUrl, isRemoteUrl, isSvgUrl, parseImageQuality, resolveImageSource, sanitizeBlurDataURL, validateRemoteUrl } from "./image-props.js";
import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { jsx } from "react/jsx-runtime";
import * as ReactDOM from "react-dom";
import { Image as Image$1 } from "@unpic/react";
//#region src/shims/image.tsx
/**
* next/image shim
*
* Translates Next.js Image props to @unpic/react Image component.
* @unpic/react auto-detects CDN from URL and uses native transforms.
* For local images (relative paths), routes through `/_next/image`
* for server-side optimization (resize, format negotiation, quality).
*
* Remote images are validated against `images.remotePatterns` and
* `images.domains` from next.config.js. Unmatched URLs are blocked
* in production and warn in development, matching Next.js behavior.
*
* Prop building lives in the server-safe `image-props.ts`. In the RSC
* environment, next/image resolves to a server entry that exports
* `getImageProps` from there and this module's Image as a client reference.
*/
/**
* A version of useLayoutEffect that doesn't warn during SSR.
* Do not rename this to "isomorphic layout effect". There is no such thing as
* an isomorphic Layout Effect since there is no Layout on the server.
* Ported from Next.js: https://github.com/vercel/next.js/pull/93209
*/
const useNonWarningLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
/**
* Create a synthetic React load event for replaying onLoad/onLoadingComplete
* during hydration when the image already completed loading.
*
* This function creates a native Event("load") via the DOM Event constructor
* and must only be called in a browser context (client-side layout effect).
* It mirrors the pattern used in Next.js `handleLoading`.
*/
function createSyntheticLoadEvent(img) {
	const nativeEvent = new Event("load");
	Object.defineProperty(nativeEvent, "target", {
		writable: false,
		value: img
	});
	let prevented = false;
	let stopped = false;
	return {
		bubbles: nativeEvent.bubbles,
		cancelable: nativeEvent.cancelable,
		currentTarget: img,
		defaultPrevented: false,
		eventPhase: nativeEvent.eventPhase,
		isTrusted: false,
		nativeEvent,
		target: img,
		timeStamp: nativeEvent.timeStamp,
		type: "load",
		isDefaultPrevented: () => prevented,
		isPropagationStopped: () => stopped,
		persist: () => {},
		preventDefault: () => {
			prevented = true;
			nativeEvent.preventDefault();
		},
		stopPropagation: () => {
			stopped = true;
			nativeEvent.stopPropagation();
		}
	};
}
function preloadImageResource(input) {
	if (!input.shouldPreload) return;
	if (typeof ReactDOM.preload !== "function") return;
	ReactDOM.preload(input.src, {
		as: "image",
		imageSrcSet: input.srcSet,
		imageSizes: input.sizes,
		fetchPriority: input.fetchPriority
	});
}
const Image = forwardRef(function Image({ src: srcProp, alt, width, height, fill, preload, priority, quality, placeholder, blurDataURL, loader, sizes, className, style, onLoad, onLoadingComplete, onError, unoptimized: _unoptimized, overrideSrc, loading, ...rest }, ref) {
	const lastLoadedSrcRef = useRef(void 0);
	const lastErrorSrcRef = useRef(void 0);
	const didInsertRef = useRef(false);
	const imgElementRef = useRef(null);
	const mergedRef = useMergedRef(ref, imgElementRef);
	const onLoadRef = useRef(onLoad);
	useEffect(() => {
		onLoadRef.current = onLoad;
	}, [onLoad]);
	const onErrorRef = useRef(onError);
	useEffect(() => {
		onErrorRef.current = onError;
	}, [onError]);
	const onLoadingCompleteRef = useRef(onLoadingComplete);
	useEffect(() => {
		onLoadingCompleteRef.current = onLoadingComplete;
	}, [onLoadingComplete]);
	const { src, width: imgWidth, height: imgHeight, blurDataURL: imgBlurDataURL } = resolveImageSource({
		src: srcProp,
		width,
		height,
		blurDataURL
	});
	const shouldPreload = preload === true || priority === true;
	const priorityFetchPriority = priority ? "high" : void 0;
	const imageLoading = priority ? "eager" : shouldPreload ? loading : loading ?? "lazy";
	const [completedBlurSrc, setCompletedBlurSrc] = useState(void 0);
	const blurComplete = completedBlurSrc === src;
	const markBlurComplete = () => {
		if (placeholder !== "blur") return;
		setCompletedBlurSrc((current) => current === src ? current : src);
	};
	useNonWarningLayoutEffect(() => {
		if (!didInsertRef.current && imgElementRef.current !== null) {
			const img = imgElementRef.current;
			if (onErrorRef.current) img.src = img.src;
			if (img.complete && img.naturalWidth > 0) {
				markBlurComplete();
				const currentOnLoad = onLoadRef.current;
				const currentOnLoadingComplete = onLoadingCompleteRef.current;
				if (currentOnLoad || currentOnLoadingComplete) {
					if (lastLoadedSrcRef.current !== src) {
						lastLoadedSrcRef.current = src;
						const syntheticEvent = createSyntheticLoadEvent(img);
						currentOnLoad?.(syntheticEvent);
						currentOnLoadingComplete?.(img);
					}
				}
			}
			didInsertRef.current = true;
		}
	}, [
		placeholder,
		sizes,
		_unoptimized
	]);
	const handleLoad = onLoadingComplete ? (e) => {
		if (lastLoadedSrcRef.current === src) return;
		lastLoadedSrcRef.current = src;
		markBlurComplete();
		onLoad?.(e);
		onLoadingComplete(e.currentTarget);
	} : onLoad ? (e) => {
		if (lastLoadedSrcRef.current === src) return;
		lastLoadedSrcRef.current = src;
		markBlurComplete();
		onLoad(e);
	} : placeholder === "blur" ? () => {
		if (lastLoadedSrcRef.current === src) return;
		lastLoadedSrcRef.current = src;
		markBlurComplete();
	} : void 0;
	const handleError = onError ? (e) => {
		if (lastErrorSrcRef.current === src) return;
		lastErrorSrcRef.current = src;
		markBlurComplete();
		onError(e);
	} : placeholder === "blur" ? () => {
		if (lastErrorSrcRef.current === src) return;
		lastErrorSrcRef.current = src;
		markBlurComplete();
	} : void 0;
	if (_unoptimized === true || __globallyUnoptimized) {
		const renderedSrc = overrideSrc || src;
		const sanitizedBlur = imgBlurDataURL ? sanitizeBlurDataURL(imgBlurDataURL) : void 0;
		const blurStyle = !blurComplete && placeholder === "blur" && sanitizedBlur ? {
			backgroundImage: `url(${sanitizedBlur})`,
			backgroundSize: "cover",
			backgroundRepeat: "no-repeat",
			backgroundPosition: "center"
		} : void 0;
		preloadImageResource({
			shouldPreload,
			src: renderedSrc,
			fetchPriority: priorityFetchPriority
		});
		return /* @__PURE__ */ jsx("img", {
			ref: mergedRef,
			src: renderedSrc,
			alt,
			width: fill ? void 0 : imgWidth,
			height: fill ? void 0 : imgHeight,
			loading: imageLoading,
			fetchPriority: priorityFetchPriority,
			decoding: "async",
			className,
			"data-nimg": fill ? "fill" : "1",
			onLoad: handleLoad,
			onError: handleError,
			style: fill ? getFillStyle(style, blurStyle) : {
				...blurStyle,
				...style
			},
			...rest
		});
	}
	if (loader) {
		const resolvedQuality = parseImageQuality(quality) ?? 75;
		const resolvedSrc = loader({
			src,
			width: imgWidth ?? 0,
			quality: resolvedQuality
		});
		preloadImageResource({
			shouldPreload,
			src: resolvedSrc,
			sizes,
			fetchPriority: priorityFetchPriority
		});
		return /* @__PURE__ */ jsx("img", {
			ref: mergedRef,
			src: resolvedSrc,
			alt,
			width: fill ? void 0 : imgWidth,
			height: fill ? void 0 : imgHeight,
			loading: imageLoading,
			decoding: "async",
			sizes,
			className,
			onLoad: handleLoad,
			onError: handleError,
			style: fill ? getFillStyle(style) : style,
			...rest
		});
	}
	if (isRemoteUrl(src)) {
		const validation = validateRemoteUrl(src);
		if (!validation.allowed) {
			if (__isDev) console.warn(`[next/image] ${validation.reason}`);
			else {
				console.error(`[next/image] ${validation.reason}`);
				return null;
			}
		}
		const sanitizedBlur = imgBlurDataURL ? sanitizeBlurDataURL(imgBlurDataURL) : void 0;
		const showBlur = !blurComplete && placeholder === "blur" && sanitizedBlur;
		const blurStyle = showBlur ? {
			backgroundImage: `url(${sanitizedBlur})`,
			backgroundSize: "cover",
			backgroundRepeat: "no-repeat",
			backgroundPosition: "center"
		} : void 0;
		const bg = showBlur ? `url(${sanitizedBlur})` : void 0;
		if (fill) {
			const imageSizes = sizes ?? "100vw";
			preloadImageResource({
				shouldPreload,
				src,
				sizes: imageSizes,
				fetchPriority: priorityFetchPriority
			});
			return /* @__PURE__ */ jsx("img", {
				ref: mergedRef,
				src,
				alt,
				loading: imageLoading,
				fetchPriority: priorityFetchPriority,
				decoding: "async",
				sizes: imageSizes,
				className,
				"data-nimg": "fill",
				onLoad: handleLoad,
				onError: handleError,
				style: getFillStyle(style, blurStyle),
				...rest
			});
		}
		if (imgWidth && imgHeight) {
			const unpicRuntimeStyleProps = { style };
			preloadImageResource({
				shouldPreload,
				src,
				sizes,
				fetchPriority: priorityFetchPriority
			});
			return /* @__PURE__ */ jsx(Image$1, {
				src,
				alt,
				width: imgWidth,
				height: imgHeight,
				layout: "constrained",
				loading: imageLoading,
				fetchPriority: priorityFetchPriority,
				sizes,
				className,
				...unpicRuntimeStyleProps,
				background: bg,
				onLoad: handleLoad,
				onError: handleError,
				ref: mergedRef
			});
		}
	}
	const imgQuality = parseImageQuality(quality) ?? 75;
	const skipOptimization = isSvgUrl(src) && !__dangerouslyAllowSVG;
	const optimizedAttributes = imgWidth && !fill && !skipOptimization ? generateImageAttributes(src, imgWidth, imgQuality, sizes) : void 0;
	const srcSet = optimizedAttributes ? optimizedAttributes.srcSet : imgWidth && !fill ? RESPONSIVE_WIDTHS.filter((w) => w <= imgWidth * 2).map((w) => `${src} ${w}w`).join(", ") || `${src} ${imgWidth}w` : void 0;
	const optimizedSrc = skipOptimization ? src : optimizedAttributes ? optimizedAttributes.src : imageOptimizationUrl(src, RESPONSIVE_WIDTHS[0], imgQuality);
	const sanitizedLocalBlur = imgBlurDataURL ? sanitizeBlurDataURL(imgBlurDataURL) : void 0;
	const blurStyle = !blurComplete && placeholder === "blur" && sanitizedLocalBlur ? {
		backgroundImage: `url(${sanitizedLocalBlur})`,
		backgroundSize: "cover",
		backgroundRepeat: "no-repeat",
		backgroundPosition: "center"
	} : void 0;
	const imageSizes = sizes ?? (fill ? "100vw" : void 0);
	preloadImageResource({
		shouldPreload,
		src: optimizedSrc,
		srcSet,
		sizes: imageSizes,
		fetchPriority: priorityFetchPriority
	});
	return /* @__PURE__ */ jsx("img", {
		ref: mergedRef,
		src: optimizedSrc,
		alt,
		width: fill ? void 0 : imgWidth,
		height: fill ? void 0 : imgHeight,
		loading: imageLoading,
		fetchPriority: priorityFetchPriority,
		decoding: "async",
		srcSet,
		sizes: imageSizes,
		className,
		"data-nimg": fill ? "fill" : "1",
		onLoad: handleLoad,
		onError: handleError,
		style: fill ? getFillStyle(style, blurStyle) : {
			...blurStyle,
			...style
		},
		...rest
	});
});
//#endregion
export { Image as default, getImageProps, imageOptimizationUrl };
