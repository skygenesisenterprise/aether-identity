//#region src/images/images-optimizer.d.ts
/** Options accepted by {@link imagesOptimizer}, forwarded to the runtime factory. */
export type ImagesOptimizerOptions = {
  /** Cloudflare Images binding name on the Worker `env`. @default "IMAGES" */
  binding?: string;
};
/**
 * Config-time builder: returns a serializable descriptor whose `adapter` is the
 * absolute path to the runtime factory. Safe to call from vite.config — it
 * never instantiates the optimizer or reads a binding.
 *
 * Wires `next/image` optimization (`/_next/image`) to the Cloudflare Images
 * binding for on-the-fly resize, format negotiation (AVIF/WebP), and quality
 * transforms at the edge — no custom worker entry required.
 *
 * @example
 * import { vinext } from "vinext";
 * import { imagesOptimizer } from "@vinext/cloudflare/images/images-optimizer";
 *
 * export default defineConfig({
 *   plugins: [vinext({ images: { optimizer: imagesOptimizer() } })],
 * });
 */
export declare function imagesOptimizer(options?: ImagesOptimizerOptions): {
  adapter: string;
  options: ImagesOptimizerOptions | undefined;
};
//#endregion