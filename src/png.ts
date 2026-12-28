import { join } from "./pdf";

const TABLE = new Uint32Array(256).map((_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function chunk(name: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(data.length + 12);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
	out.set(data, 8);
	let crc = 0xffffffff;
	for (let i = 4; i < data.length + 8; i++) crc = TABLE[(crc ^ out[i]) & 255] ^ (crc >>> 8);
	view.setUint32(data.length + 8, (crc ^ 0xffffffff) >>> 0);
	return out;
}

/** Writes a PNG strip by strip, because phones refuse a canvas the size of a poster. */
export class PngWriter {
	private readonly stream = new CompressionStream("deflate");
	private readonly writer = this.stream.writable.getWriter();
	private readonly packed = this.collect();
	private above: Uint8Array;

	constructor(private width: number, private height: number, private dpi: number) {
		this.above = new Uint8Array(width * 3);
	}

	private async collect(): Promise<Uint8Array[]> {
		const reader = this.stream.readable.getReader();
		const parts: Uint8Array[] = [];
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return parts;
			parts.push(value);
		}
	}

	/** Adds the next rows. The pixels are RGBA and opaque. */
	async add(rgba: Uint8ClampedArray): Promise<void> {
		const row = this.width * 3;
		const rows = rgba.length / (this.width * 4);
		const out = new Uint8Array(rows * (row + 1));
		let from = 0;
		let to = 0;
		for (let y = 0; y < rows; y++) {
			const line = new Uint8Array(row);
			for (let x = 0; x < row; x += 3, from += 4) {
				line[x] = rgba[from];
				line[x + 1] = rgba[from + 1];
				line[x + 2] = rgba[from + 2];
			}
			// Each row is stored as the difference from the row above
			out[to++] = 2;
			for (let x = 0; x < row; x++) out[to++] = line[x] - this.above[x];
			this.above = line;
		}
		await this.writer.write(out);
	}

	async finish(): Promise<Uint8Array<ArrayBuffer>> {
		await this.writer.close();
		const head = new Uint8Array(13);
		const view = new DataView(head.buffer);
		view.setUint32(0, this.width);
		view.setUint32(4, this.height);
		head.set([8, 2, 0, 0, 0], 8);
		const size = new Uint8Array(9);
		const perMetre = Math.round(this.dpi / 0.0254);
		new DataView(size.buffer).setUint32(0, perMetre);
		new DataView(size.buffer).setUint32(4, perMetre);
		size[8] = 1;
		return join([
			new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
			chunk("IHDR", head),
			chunk("pHYs", size),
			...(await this.packed).map((p) => chunk("IDAT", p)),
			chunk("IEND", new Uint8Array(0)),
		]);
	}
}
