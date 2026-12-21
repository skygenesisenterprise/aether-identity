import { shareIsolatePromise } from "../server/isolate-shared-promise.js";
//#region src/shims/og.tsx
let vercelOg;
const CACHE_HEADERS = {
	noCache: "no-cache, no-store",
	revalidate: "public, max-age=0, must-revalidate"
};
/**
* next/og shim.
*
* The vinext:og-inline-fetch-assets Vite plugin patches @vercel/og's runtime
* asset fetches so this wrapper can delegate image generation while preserving
* Next.js's public ImageResponse headers and option merging semantics.
*/
var ImageResponse = class extends Response {
	static displayName = "ImageResponse";
	constructor(element, options) {
		let startRendering;
		const constructed = new Promise((resolve) => {
			startRendering = resolve;
		});
		const readable = new ReadableStream({ async start(controller) {
			await constructed;
			if (options === null) throw new TypeError("Cannot read properties of null (reading 'headers')");
			let settleInitialization;
			if (!vercelOg) {
				const loading = import("@vercel/og");
				vercelOg = loading;
				loading.catch(() => {
					if (vercelOg === loading) vercelOg = void 0;
				});
				shareIsolatePromise(new Promise((resolve) => {
					settleInitialization = resolve;
				}));
			}
			try {
				const { ImageResponse: VercelImageResponse } = await vercelOg;
				const imageResponse = new VercelImageResponse(element, options);
				if (!imageResponse.body) {
					controller.close();
					return;
				}
				const reader = imageResponse.body.getReader();
				while (true) {
					const { done, value } = await reader.read();
					settleInitialization?.();
					if (done) {
						controller.close();
						return;
					}
					controller.enqueue(value);
				}
			} finally {
				settleInitialization?.();
			}
		} });
		const headers = new Headers({
			"content-type": "image/png",
			"cache-control": process.env.NODE_ENV === "development" ? CACHE_HEADERS.noCache : CACHE_HEADERS.revalidate
		});
		if (options?.headers) new Headers(options.headers).forEach((value, key) => {
			headers.set(key, value);
		});
		super(readable, {
			headers,
			status: options?.status,
			statusText: options?.statusText
		});
		startRendering();
	}
};
//#endregion
export { ImageResponse };
