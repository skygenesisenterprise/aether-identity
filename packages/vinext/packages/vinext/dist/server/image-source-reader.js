//#region src/server/image-source-reader.ts
/**
* Streamed reads of an image source for the image optimization endpoint.
*
* Animation detection parses a GIF, PNG or WebP source as it streams in rather
* than buffering it, so a large source cannot exhaust a Worker isolate's
* memory. Only the source's first bytes are kept, to replay without a refetch.
*/
/** Most bytes of a source kept to replay it after animation detection. */
const HELD_SOURCE_LIMIT = 1048576;
/** Thrown once a source grows past `images.maximumResponseBody`. */
var ImageSourceTooLargeError = class extends Error {
	constructor() {
		super("Image source exceeds images.maximumResponseBody");
	}
};
var ImageSourceReader = class {
	#reader;
	#limit;
	#read = 0;
	#done = false;
	#tooLarge = false;
	#window = [];
	#windowStart = 0;
	#windowEnd = 0;
	#held = [];
	#replayed = false;
	constructor(body, limit) {
		this.#reader = body.getReader();
		this.#limit = limit;
	}
	/** Whether the source has grown past the limit. */
	get tooLarge() {
		return this.#tooLarge;
	}
	/** The source's length once it has all been read and held, else null. */
	get completeLength() {
		return this.#done && this.#held ? this.#read : null;
	}
	/** Stop reading the source without waiting on its cancellation. */
	cancel() {
		this.#reader.cancel().catch(() => {});
	}
	/** Up to `length` bytes at `offset`, fewer where the source ends. */
	async bytes(offset, length) {
		const end = offset + length;
		await this.#reach(offset, end);
		const available = Math.min(end, this.#windowEnd);
		const bytes = new Uint8Array(Math.max(0, available - offset));
		let start = this.#windowStart;
		for (const chunk of this.#window) {
			if (start >= available) break;
			const from = Math.max(offset - start, 0);
			const to = Math.min(available - start, chunk.byteLength);
			if (from < to) bytes.set(chunk.subarray(from, to), start + from - offset);
			start += chunk.byteLength;
		}
		return bytes;
	}
	/** The byte at `offset`, or undefined past the source's end. */
	async byte(offset) {
		return (await this.bytes(offset, 1))[0];
	}
	/**
	* The whole source as a stream, replaying the bytes already read, or null
	* once they are no longer all held. An incompletely read source replays
	* once; the rest streams from the source, still within the limit, and is
	* held too while the whole source fits.
	*/
	body() {
		const held = this.#held;
		if (held === null || this.#replayed && !this.#done) return null;
		this.#replayed = true;
		this.#window = [];
		let index = 0;
		return new ReadableStream({
			pull: async (controller) => {
				if (index < held.length) {
					controller.enqueue(held[index++]);
					return;
				}
				const chunk = await this.#next();
				if (!chunk) return controller.close();
				this.#hold(chunk);
				index = held.length;
				controller.enqueue(chunk);
			},
			cancel: (reason) => this.#reader.cancel(reason)
		});
	}
	async #next() {
		if (this.#done) return void 0;
		const { done, value } = await this.#reader.read();
		if (done) {
			this.#done = true;
			return;
		}
		this.#read += value.byteLength;
		if (this.#read > this.#limit) {
			this.#tooLarge = true;
			this.cancel();
			throw new ImageSourceTooLargeError();
		}
		return value;
	}
	#hold(chunk) {
		if (!this.#held) return;
		if (this.#read <= HELD_SOURCE_LIMIT) this.#held.push(chunk);
		else this.#held = null;
	}
	/** Read until `end` is in the window, dropping chunks wholly before `offset`. */
	async #reach(offset, end) {
		if (offset < this.#windowStart) throw new Error("Image source reads must not move backwards");
		for (;;) {
			while (this.#window.length > 0 && this.#windowStart + this.#window[0].byteLength <= offset) this.#windowStart += this.#window.shift().byteLength;
			if (this.#windowEnd >= end) return;
			const chunk = await this.#next();
			if (!chunk) return;
			this.#hold(chunk);
			this.#window.push(chunk);
			this.#windowEnd += chunk.byteLength;
		}
	}
};
//#endregion
export { ImageSourceReader, ImageSourceTooLargeError };
