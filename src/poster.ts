import { Style, drawWorld } from "./draw";
import { Strip, stripsToPdf } from "./pdf";
import { PngWriter } from "./png";
import { MAP_H, MAP_W, World } from "./world";

const STRIP = 1024;

export interface FileOptions {
	/** Long and short side of the paper in millimetres; null for the free picture. */
	mm: [number, number] | null;
	format: "png" | "pdf";
	style: Style;
	title: string;
	subtitle: string;
	credit: string;
}

function toBytes(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Uint8Array<ArrayBuffer>> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (!blob) reject(new Error("The picture is too large for this device."));
				else blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
			},
			type,
			quality,
		);
	});
}

/** Draws the whole map as a file. Paper sizes are at 300 dots per inch. */
export async function drawFile(doc: Document, world: World, o: FileOptions): Promise<{ bytes: Uint8Array<ArrayBuffer>; ext: string }> {
	let w = 2400;
	let h = Math.round((2400 * MAP_H) / MAP_W);
	if (o.mm) {
		w = Math.round((o.mm[0] / 25.4) * 300);
		h = Math.round((o.mm[1] / 25.4) * 300);
	}
	// Keep the whole map on the page; paper that is not A-shaped gets a wider margin
	const scale = Math.min(w / MAP_W, h / MAP_H);
	// Phones refuse a canvas the size of a poster, so a print file is drawn in strips
	const step = o.mm ? STRIP : h;
	const canvas = doc.createElement("canvas");
	const ctx = canvas.getContext("2d", { willReadFrequently: o.mm !== null && o.format === "png" });
	if (!ctx) throw new Error("This device has no room for a picture of that size.");
	const paint = (top: number, height: number) => {
		canvas.width = w;
		canvas.height = height;
		drawWorld(ctx, world, {
			style: o.style,
			scale,
			ox: (MAP_W - w / scale) / 2,
			oy: (MAP_H - h / scale) / 2,
			zoom: 1,
			labels: true,
			title: o.title,
			subtitle: o.subtitle,
			credit: o.credit,
			frame: true,
			band: { top, pageHeight: h },
		});
	};
	let bytes: Uint8Array<ArrayBuffer>;
	let ext = "png";
	if (!o.mm) {
		paint(0, h);
		bytes = await toBytes(canvas, "image/png");
	} else if (o.format === "pdf") {
		ext = "pdf";
		const strips: Strip[] = [];
		for (let top = 0; top < h; top += step) {
			// Two rows more than needed, so that no gap shows between strips
			const height = Math.min(step + 2, h - top);
			paint(top, height);
			strips.push({ jpeg: await toBytes(canvas, "image/jpeg", 0.93), top, height });
		}
		bytes = stripsToPdf(strips, w, h, (o.mm[0] / 25.4) * 72, (o.mm[1] / 25.4) * 72);
	} else {
		const png = new PngWriter(w, h, 300);
		for (let top = 0; top < h; top += step) {
			const height = Math.min(step, h - top);
			paint(top, height);
			await png.add(ctx.getImageData(0, 0, w, height).data);
		}
		bytes = await png.finish();
	}
	canvas.width = 0;
	return { bytes, ext };
}
