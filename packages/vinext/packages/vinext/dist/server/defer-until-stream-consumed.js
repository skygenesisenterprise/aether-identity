import { AsyncLocalStorage } from "node:async_hooks";
//#region src/server/defer-until-stream-consumed.ts
const UNREAD_WRAPPERS_KEY = Symbol.for("vinext.deferUntilStreamConsumed.unreadWrappers");
const unreadWrappers = globalThis[UNREAD_WRAPPERS_KEY] ??= /* @__PURE__ */ new WeakMap();
/**
* Defers cleanup until the downstream consumer drains or cancels the stream.
* `onCancel` runs before the cancellation reaches the source stream.
*/
function deferUntilStreamConsumed(stream, onFlush, onError, onCancel) {
	return observeStreamConsumption(stream, {
		onFlush,
		onError,
		onCancel
	});
}
/**
* Runs the callbacks as the downstream consumer reads the stream: `onStart`
* when it reads the first chunk, the others when the stream ends, errors or
* is cancelled.
*
* The wrapper reads the source directly instead of piping it through an
* identity `TransformStream`, and a wrapper that is wrapped again before
* anything reads it takes on the new callbacks instead of adding a layer.
* Every streamed response passes through several of these, and each layer
* cost a pipe, two more streams and their promise hops per chunk. Nothing is
* read ahead of the consumer, so an unread wrapper is still untouched.
*
* The callbacks run as separate layers would run them. Start, flush and error
* callbacks run innermost first, and a layer sees the error an inner layer's
* callback threw as its stream error, or the error its own flush callback
* threw. Cancel callbacks run outermost first. A layer whose error or cancel
* callback throws doesn't run its flush callback. When a start callback
* throws, that layer and the layers outside it see the error, and the layers
* inside it are cancelled with it. As with the pipe, each layer's callbacks
* run in the async context that added them, and the source is read and
* cancelled in the context of the first layer. Cleanup reads and clears
* request-scoped state, and spans the source starts while producing chunks
* need their request parent, but the consumer (the runtime sending the body)
* reads from outside that scope.
*/
function observeStreamConsumption(stream, callbacks) {
	const layer = {
		...callbacks,
		runInCreationContext: AsyncLocalStorage.snapshot()
	};
	const unread = unreadWrappers.get(stream);
	if (unread && !stream.locked) {
		unread.push(layer);
		return stream;
	}
	const layers = [layer];
	let started = false;
	let settled = false;
	const finish = (sourceFailure, first = 0, end = layers.length) => {
		let failure = sourceFailure;
		for (const current of layers.slice(first, end)) current.runInCreationContext(() => {
			const reportedError = failure !== void 0;
			try {
				if (failure) current.onError?.(failure.error);
			} catch (error) {
				failure = { error };
				return;
			}
			try {
				current.onFlush?.();
			} catch (error) {
				failure = { error };
				if (reportedError) return;
				try {
					current.onError?.(error);
				} catch (callbackError) {
					failure = { error: callbackError };
				}
			}
		});
		return failure;
	};
	const cancelLayers = (reason, end) => {
		let failure;
		for (const current of layers.slice(0, end).reverse()) current.runInCreationContext(() => {
			try {
				current.onCancel?.(reason);
			} catch (error) {
				failure ??= { error };
				return;
			}
			try {
				current.onFlush?.();
			} catch (error) {
				failure ??= { error };
			}
		});
		return failure;
	};
	const start = () => {
		for (const [index, current] of layers.entries()) {
			try {
				current.runInCreationContext(() => current.onStart?.());
			} catch (error) {
				return {
					error,
					index
				};
			}
			if (settled) return void 0;
		}
	};
	const reader = stream.getReader();
	const release = () => {
		try {
			reader.releaseLock();
		} catch {}
	};
	const wrapped = new ReadableStream({
		pull(controller) {
			unreadWrappers.delete(wrapped);
			return layer.runInCreationContext(() => reader.read()).then(({ done, value }) => {
				if (settled) return;
				if (!done) {
					if (!started) {
						started = true;
						const startFailure = start();
						if (settled) return;
						if (startFailure) {
							settled = true;
							const { error, index } = startFailure;
							let failure = finish({ error }, index, index + 1);
							cancelLayers(error, index);
							layer.runInCreationContext(() => reader.cancel(error)).catch(() => {}).finally(release);
							failure = finish(failure, index + 1);
							controller.error(failure?.error);
							return;
						}
					}
					controller.enqueue(value);
					return;
				}
				settled = true;
				release();
				const failure = finish(void 0);
				if (failure) controller.error(failure.error);
				else controller.close();
			}, (error) => {
				if (settled) return;
				settled = true;
				release();
				controller.error(finish({ error })?.error);
			});
		},
		cancel(reason) {
			unreadWrappers.delete(wrapped);
			let failure;
			if (!settled) {
				settled = true;
				failure = cancelLayers(reason, layers.length);
			}
			const cancelled = layer.runInCreationContext(() => reader.cancel(reason)).finally(release);
			if (!failure) return cancelled;
			const { error } = failure;
			const fail = () => {
				throw error;
			};
			return cancelled.then(fail, fail);
		}
	}, { highWaterMark: 0 });
	unreadWrappers.set(wrapped, layers);
	return wrapped;
}
//#endregion
export { deferUntilStreamConsumed, observeStreamConsumption };
