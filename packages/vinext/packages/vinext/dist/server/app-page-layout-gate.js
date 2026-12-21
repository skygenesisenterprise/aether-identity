//#region src/server/app-page-layout-gate.ts
function createAppPageLayoutGate() {
	const held = /* @__PURE__ */ new Map();
	const settled = /* @__PURE__ */ new Set();
	let failure = null;
	let ended = false;
	let check = null;
	return {
		hold(layoutId, layoutIndex) {
			held.set(layoutId, layoutIndex);
		},
		settle(layoutId, layoutFailure) {
			const layoutIndex = held.get(layoutId);
			if (layoutIndex === void 0 || settled.has(layoutId)) return;
			settled.add(layoutId);
			if (layoutFailure) {
				if (failure === null || layoutIndex < failure.layoutIndex) failure = {
					error: layoutFailure.error,
					layoutIndex
				};
			}
			check?.();
		},
		wait(isRendered, renderEnded) {
			return new Promise((resolve) => {
				check = () => {
					for (const layoutId of held.keys()) if (!ended && !settled.has(layoutId) && isRendered(layoutId)) return;
					check = null;
					resolve(failure);
				};
				const end = () => {
					ended = true;
					check?.();
				};
				renderEnded.then(end, end);
				check();
			});
		}
	};
}
const appPageLayoutGates = /* @__PURE__ */ new WeakMap();
function registerAppPageLayoutGate(elements, gate) {
	appPageLayoutGates.set(elements, gate);
}
/** The gate of the layouts in `element`, an App Router elements record. */
function getAppPageLayoutGate(element) {
	return typeof element === "object" && element !== null ? appPageLayoutGates.get(element) ?? null : null;
}
//#endregion
export { createAppPageLayoutGate, getAppPageLayoutGate, registerAppPageLayoutGate };
