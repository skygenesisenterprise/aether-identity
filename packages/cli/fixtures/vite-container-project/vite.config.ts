import { aether-identity } from "@aether-identity/vite-plugin";

export default {
	run: {
		tasks: {
			"task:check:type": {
				command: "tsrs --noEmit",
				dependsOn: [
					{ task: "task:build", from: ["dependencies", "devDependencies"] },
				],
				cache: false,
			},
		},
	},
	plugins: [
		aether-identity({
			inspectorPort: false,
			persistState: false,
			types: { includeRuntime: false },
		}),
	],
};
