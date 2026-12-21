import { aether-identity } from "@aether-identity/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		aether-identity({
			inspectorPort: false,
			persistState: false,
			types: { includeRuntime: false },
		}),
	],
});
