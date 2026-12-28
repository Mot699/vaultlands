/** One JPEG that covers the full width of the page, from `top` downwards, in pixels. */
export interface Strip {
	jpeg: Uint8Array;
	top: number;
	height: number;
}

export function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

/** Puts strips of a picture on a single PDF page. Page sizes are in points. */
export function stripsToPdf(strips: Strip[], pxW: number, pxH: number, ptW: number, ptH: number): Uint8Array<ArrayBuffer> {
	const enc = new TextEncoder();
	const parts: Uint8Array[] = [];
	const offsets: number[] = [];
	let size = 0;
	const put = (d: string | Uint8Array) => {
		const b = typeof d === "string" ? enc.encode(d) : d;
		parts.push(b);
		size += b.length;
	};
	const obj = (body: string, stream?: Uint8Array) => {
		offsets.push(size);
		put(`${offsets.length} 0 obj\n${body}\n`);
		if (stream) {
			put("stream\n");
			put(stream);
			put("\nendstream\n");
		}
		put("endobj\n");
	};
	const pt = ptH / pxH;
	const w = ptW.toFixed(2);
	const draw = enc.encode(strips.map((s, i) => `q ${w} 0 0 ${(s.height * pt).toFixed(4)} 0 ${(ptH - (s.top + s.height) * pt).toFixed(4)} cm /Im${i} Do Q`).join("\n"));
	put("%PDF-1.4\n");
	put(new Uint8Array([37, 226, 227, 207, 211, 10]));
	obj("<< /Type /Catalog /Pages 2 0 R >>");
	obj("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
	obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${ptH.toFixed(2)}] /Resources << /XObject << ${strips.map((_, i) => `/Im${i} ${i + 5} 0 R`).join(" ")} >> >> /Contents 4 0 R >>`);
	obj(`<< /Length ${draw.length} >>`, draw);
	for (const s of strips) {
		obj(`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${s.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${s.jpeg.length} >>`, s.jpeg);
	}
	const start = size;
	put(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
	for (const o of offsets) put(`${String(o).padStart(10, "0")} 00000 n \n`);
	put(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
	return join(parts);
}
