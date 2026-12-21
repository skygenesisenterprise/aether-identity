//#region src/cache/config.ts
const RESPONSE_STORE_BINDING = "RESPONSE_STORE";
const RESPONSE_STORE_ENTRYPOINT = "ResponseStoreService";
const DEFAULT_VERSION_METADATA_BINDING = "CF_VERSION_METADATA";
const CACHE_BODIES_BINDING = "CACHE_BODIES";
const CACHE_METADATA_BINDING = "CACHE_METADATA";
const CACHE_METADATA_CLASS = "CacheMetadata";
const RESPONSE_STORE_CACHE_ENTRYPOINT = "ResponseStoreBinding";
const RESPONSE_STORE_SERVICE_ENTRYPOINT = "@cloudflare/workers-response-store/service";
async function createResponseStoreWorkerConfig(options) {
	const { bindings, exports } = await import("cf/config");
	return {
		cache: { enabled: false },
		exports: {
			[CACHE_METADATA_CLASS]: {
				...exports.durableObject({ storage: "sqlite" }),
				storage: "sqlite",
				container: void 0
			},
			[RESPONSE_STORE_CACHE_ENTRYPOINT]: exports.worker({ cache: { enabled: true } })
		},
		env: {
			[CACHE_BODIES_BINDING]: bindings.r2({ name: options.bucket }),
			[CACHE_METADATA_BINDING]: {
				...bindings.durableObject({
					worker: options.worker,
					exportName: CACHE_METADATA_CLASS
				}),
				worker: options.worker,
				exportName: CACHE_METADATA_CLASS
			}
		}
	};
}
async function createWorkersResponseStoreSelfContainedConfig(options) {
	const { bindings } = await import("cf/config");
	const storage = await createResponseStoreWorkerConfig(options);
	return {
		...storage,
		env: {
			...storage.env,
			[DEFAULT_VERSION_METADATA_BINDING]: bindings.versionMetadata()
		}
	};
}
async function createWorkersResponseStoreServiceBindingConfig(options) {
	const { bindings } = await import("cf/config");
	const storage = await createResponseStoreWorkerConfig({
		worker: options.worker.name,
		bucket: options.bucket
	});
	const serviceBindingWorker = {
		...options.worker,
		entrypoint: RESPONSE_STORE_SERVICE_ENTRYPOINT,
		workersDev: false,
		previewUrls: false,
		...storage
	};
	return {
		accountId: options.accountId,
		serviceBindingWorker,
		applicationWorker: {
			cache: { enabled: false },
			env: {
				[RESPONSE_STORE_BINDING]: bindings.worker({
					worker: serviceBindingWorker,
					exportName: RESPONSE_STORE_ENTRYPOINT
				}),
				[DEFAULT_VERSION_METADATA_BINDING]: bindings.versionMetadata()
			}
		}
	};
}
async function createWorkersCacheConfig({ versionMetadataBinding = DEFAULT_VERSION_METADATA_BINDING } = {}) {
	if (versionMetadataBinding.length === 0) throw new TypeError("versionMetadataBinding must be a non-empty string");
	const { bindings, exports } = await import("cf/config");
	return {
		cache: { enabled: false },
		env: { [versionMetadataBinding]: bindings.versionMetadata() },
		exports: {
			VinextCachedResponse: exports.worker({ cache: { enabled: true } }),
			VinextUncachedResponse: exports.worker({ cache: { enabled: false } })
		}
	};
}
//#endregion
export { createWorkersCacheConfig, createWorkersResponseStoreSelfContainedConfig, createWorkersResponseStoreServiceBindingConfig };
