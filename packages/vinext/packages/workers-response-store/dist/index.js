import { ResponseStoreBinding, getWorkersResponseStore, validateResponseStoreLocationHint, validateResponseStoreShards } from "./binding.js";
import { CacheMetadata } from "./metadata-do.js";
import { WorkerEntrypoint, exports } from "cloudflare:workers";
//#region src/index.ts
function createRevalidatorEntrypoint(options) {
	return class ResponseStoreRevalidator extends WorkerEntrypoint {
		async regenerate(input) {
			return options.regenerate(input, {
				env: this.env,
				ctx: this.ctx
			});
		}
	};
}
function createStoreFacade(getStore) {
	return {
		fetch: (request) => getStore().fetch(request),
		getTagExpiration: (tags) => getStore().getTagExpiration(tags),
		put: (request, response, options) => getStore().put(request, response, options),
		refresh: (options) => getStore().refresh(options),
		invalidate: (options) => getStore().invalidate(options),
		purge: (options) => getStore().purge(options)
	};
}
function createWorkersResponseStore(options) {
	const locationHint = validateResponseStoreLocationHint(options.locationHint);
	const shards = validateResponseStoreShards(options.shards);
	const ResponseStoreRevalidator = createRevalidatorEntrypoint(options);
	const getStore = () => getWorkersResponseStore({ exports }, {
		locationHint,
		shards
	});
	return {
		entrypoints: {
			CacheMetadata,
			ResponseStoreRevalidator,
			ResponseStoreBinding
		},
		...createStoreFacade(getStore)
	};
}
function createWorkersResponseStoreClient(options) {
	const locationHint = validateResponseStoreLocationHint(options.locationHint);
	const shards = validateResponseStoreShards(options.shards);
	const ResponseStoreRevalidator = createRevalidatorEntrypoint(options);
	class ResponseStoreClient extends WorkerEntrypoint {
		get service() {
			return this.env.RESPONSE_STORE;
		}
		getInvocation() {
			const factory = Reflect.get(this.ctx.exports, "ResponseStoreRevalidator");
			if (typeof factory !== "function") throw new Error("The ResponseStoreRevalidator entrypoint is not exported");
			const versionId = this.env.CF_VERSION_METADATA.id;
			if (!versionId) throw new Error("Workers Response Store requires the user Worker version ID");
			return {
				versionId,
				revalidator: factory({ props: {} }),
				...locationHint === void 0 ? {} : { locationHint },
				...shards === void 0 ? {} : { shards }
			};
		}
		fetch(request) {
			return this.service.read(request, this.getInvocation());
		}
		getTagExpiration(tags) {
			return this.service.getTagExpiration(tags, this.getInvocation());
		}
		put(request, response, putOptions = {}) {
			return this.service.put(request, response, putOptions, this.getInvocation());
		}
		refresh(refreshOptions) {
			return this.service.refresh(refreshOptions, this.getInvocation());
		}
		invalidate(invalidateOptions) {
			return this.service.invalidate(invalidateOptions, this.getInvocation());
		}
		purge(purgeOptions) {
			return this.service.purge(purgeOptions, this.getInvocation());
		}
	}
	const getClient = () => {
		const factory = Reflect.get(exports, "ResponseStoreClient");
		if (typeof factory !== "function") throw new Error("The ResponseStoreClient entrypoint is not exported");
		return factory({ props: {} });
	};
	return {
		entrypoints: {
			ResponseStoreRevalidator,
			ResponseStoreClient
		},
		...createStoreFacade(getClient)
	};
}
//#endregion
export { createWorkersResponseStore, createWorkersResponseStoreClient };
