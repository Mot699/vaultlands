import { MAP_H, MAP_W, Town, World, rng } from "./world";

export interface Style {
	id: string;
	name: string;
	pro: boolean;
	sea: string;
	seaDeep: string;
	land: string;
	ink: string;
	soft: string;
	label: string;
	halo: string;
	accent: string;
	road: string;
	river: string;
	tints: string[];
	tint: number;
	grain: number;
	roof: string;
	wall: string;
	tree: string;
}

export const STYLES: Style[] = [
	{
		id: "parchment", name: "Parchment", pro: false,
		sea: "#dfcba0", seaDeep: "#cdb381", land: "#f3e6c6", ink: "#3d2a1a", soft: "#7d6144", label: "#33210f", halo: "#f6ebcf",
		accent: "#9c2f1f", road: "#8a4b2a", river: "#6c8a90",
		tints: ["#b5543a", "#6f8450", "#c08a2e", "#5b7f8c", "#8c5a7a", "#8f6b3c", "#4f7a68", "#b06a4f", "#6b6f9c", "#a3903f", "#7a4b4b", "#5c8a4a"],
		tint: 0.3, grain: 0.5, roof: "#b5543a", wall: "#fbf3dc", tree: "#8a9a62",
	},
	{
		id: "copperplate", name: "Copperplate", pro: true,
		sea: "#f4f3ef", seaDeep: "#e6e4dd", land: "#fffefb", ink: "#1c1c1c", soft: "#6d6d6d", label: "#101010", halo: "#fffefb",
		accent: "#1c1c1c", road: "#444444", river: "#8c8c8c",
		tints: ["#8a8a8a", "#b5b5b5", "#6f6f6f", "#a0a0a0"], tint: 0.16, grain: 0.12, roof: "#3a3a3a", wall: "#ffffff", tree: "#dddddd",
	},
	{
		id: "midnight", name: "Midnight", pro: true,
		sea: "#0f1a2e", seaDeep: "#0a1222", land: "#1c2b45", ink: "#e2c98f", soft: "#9c8c69", label: "#f6e7c1", halo: "#14213a",
		accent: "#f08a5d", road: "#d9a55b", river: "#5d8fb8",
		tints: ["#c07a4a", "#4f8a8b", "#8a6fb0", "#b0a14f", "#4f79b0", "#b05a72", "#5fa06a"], tint: 0.3, grain: 0.18, roof: "#d08a4d", wall: "#24375a", tree: "#2f5a58",
	},
	{
		id: "verdant", name: "Verdant", pro: true,
		sea: "#a9ced6", seaDeep: "#86b6c4", land: "#eef0cf", ink: "#2c3a36", soft: "#62756b", label: "#1d2a27", halo: "#f5f6de",
		accent: "#c2452d", road: "#a5673a", river: "#4f93ad",
		tints: ["#e0914f", "#7fb069", "#e6c34a", "#5fa8a0", "#c77d95", "#9a8fc7", "#d9736a", "#8fbf4f"], tint: 0.42, grain: 0.22, roof: "#d0593b", wall: "#ffffff", tree: "#7faa5b",
	},
];

export interface DrawOptions {
	style: Style;
	/** Pixels for each map unit. */
	scale: number;
	/** Map position of the top left corner of the canvas. */
	ox: number;
	oy: number;
	/** How far in the reader has zoomed; symbols and names grow more slowly than the land. */
	zoom: number;
	labels: boolean;
	title: string;
	subtitle: string;
	credit: string;
	/** Set when the canvas holds only a strip of a tall page, in pixels. The whole page is still laid out, so strips join. */
	band?: { top: number; pageHeight: number };
	frame: boolean;
}

export const LABEL_FONT = '"Vaultlands Roman", "Palatino Linotype", "Songti SC", "Noto Serif", serif';
export const CAPS_FONT = '"Vaultlands Caps", "Palatino Linotype", "Songti SC", "Noto Serif", serif';

type Ctx = CanvasRenderingContext2D;

function trace(ctx: Ctx, pts: number[], close: boolean): void {
	ctx.moveTo(pts[0], pts[1]);
	for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
	if (close) ctx.closePath();
}

function alpha(hex: string, a: number): string {
	const n = parseInt(hex.slice(1), 16);
	return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Symbols shrink a little, relative to the land, as the reader zooms in, and are larger when the map has few notes. */
export function symbolScale(zoom: number, notes: number): number {
	return Math.pow(zoom, -0.5) * Math.min(1.45, Math.max(1, Math.pow(110 / Math.max(1, notes), 0.28)));
}

export function townSize(t: Town): number {
	switch (t.kind) {
		case "capital":
			return 1.5;
		case "city":
			return 1.15;
		case "town":
			return 0.92;
		default:
			return 0.8;
	}
}

function house(ctx: Ctx, x: number, y: number, w: number, h: number, s: Style): void {
	ctx.fillStyle = s.wall;
	ctx.beginPath();
	ctx.rect(x - w / 2, y - h, w, h);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = s.roof;
	ctx.beginPath();
	ctx.moveTo(x - w / 2 - 0.7, y - h);
	ctx.lineTo(x, y - h - w * 0.62);
	ctx.lineTo(x + w / 2 + 0.7, y - h);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
}

function tower(ctx: Ctx, x: number, y: number, w: number, h: number, s: Style, spire: boolean): void {
	ctx.fillStyle = s.wall;
	ctx.beginPath();
	ctx.rect(x - w / 2, y - h, w, h);
	ctx.fill();
	ctx.stroke();
	if (spire) {
		ctx.fillStyle = s.roof;
		ctx.beginPath();
		ctx.moveTo(x - w / 2 - 0.6, y - h);
		ctx.lineTo(x, y - h - w * 1.35);
		ctx.lineTo(x + w / 2 + 0.6, y - h);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	} else {
		ctx.fillStyle = s.wall;
		ctx.beginPath();
		const t = w / 3;
		ctx.moveTo(x - w / 2 - 0.5, y - h);
		ctx.lineTo(x - w / 2 - 0.5, y - h - 1.8);
		ctx.lineTo(x - w / 2 + t - 0.3, y - h - 1.8);
		ctx.lineTo(x - w / 2 + t - 0.3, y - h - 0.7);
		ctx.lineTo(x + w / 2 - t + 0.3, y - h - 0.7);
		ctx.lineTo(x + w / 2 - t + 0.3, y - h - 1.8);
		ctx.lineTo(x + w / 2 + 0.5, y - h - 1.8);
		ctx.lineTo(x + w / 2 + 0.5, y - h);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
}

export function drawTown(ctx: Ctx, t: Pick<Town, "kind" | "fresh">, x: number, y: number, k: number, s: Style): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(k, k);
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 0.75;
	ctx.lineJoin = "round";
	let top = 9;
	if (t.kind === "capital") {
		house(ctx, -10, 2.5, 5, 3.4, s);
		house(ctx, 10, 2.5, 5, 3.4, s);
		tower(ctx, 0, 0, 7, 11, s, true);
		tower(ctx, -6, 1.5, 4.2, 8, s, true);
		tower(ctx, 6, 1.5, 4.2, 8, s, true);
		ctx.fillStyle = s.wall;
		ctx.beginPath();
		ctx.rect(-8.5, -1.5, 17, 4.5);
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = s.ink;
		ctx.beginPath();
		ctx.arc(0, 1.6, 1.5, Math.PI, 0);
		ctx.lineTo(1.5, 3);
		ctx.lineTo(-1.5, 3);
		ctx.closePath();
		ctx.fill();
		top = 21;
	} else if (t.kind === "city") {
		tower(ctx, 0, -1, 4.6, 9, s, true);
		house(ctx, -5.4, 1, 5, 3.6, s);
		house(ctx, 5.4, 1, 5, 3.6, s);
		house(ctx, 0, 2.6, 5.4, 3.6, s);
		top = 16;
	} else if (t.kind === "town") {
		house(ctx, -3.2, -0.6, 4.8, 3.4, s);
		house(ctx, 3, 0.4, 5, 3.6, s);
		top = 8;
	} else if (t.kind === "village") {
		house(ctx, 0, 0.8, 5, 3.4, s);
		top = 7;
	} else if (t.kind === "hut") {
		ctx.fillStyle = s.wall;
		ctx.beginPath();
		ctx.moveTo(-3.6, 1);
		ctx.lineTo(0, -5);
		ctx.lineTo(3.6, 1);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(-0.9, 1);
		ctx.lineTo(0, -2);
		ctx.lineTo(0.9, 1);
		ctx.stroke();
		top = 6;
	} else {
		ctx.fillStyle = s.wall;
		ctx.beginPath();
		ctx.moveTo(-4.6, 1);
		ctx.lineTo(-4.6, -4.6);
		ctx.lineTo(-3.4, -3.4);
		ctx.lineTo(-2.6, -5.2);
		ctx.lineTo(-2.4, 1);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(0.6, 1);
		ctx.lineTo(0.8, -2.6);
		ctx.lineTo(1.8, -1.6);
		ctx.lineTo(2.6, -3);
		ctx.lineTo(2.8, 1);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(-1.6, 1);
		ctx.lineTo(0, 1);
		ctx.moveTo(3.8, 1);
		ctx.lineTo(5.4, 1);
		ctx.stroke();
		top = 5;
	}
	if (t.fresh) {
		ctx.beginPath();
		ctx.moveTo(0, -top + 1);
		ctx.lineTo(0, -top - 6);
		ctx.stroke();
		ctx.fillStyle = s.accent;
		ctx.beginPath();
		ctx.moveTo(0, -top - 6);
		ctx.lineTo(5, -top - 4.4);
		ctx.lineTo(0, -top - 2.6);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();
}

function peak(ctx: Ctx, x: number, y: number, k: number, v: number, s: Style): void {
	const h = 13 * k * (0.85 + v * 0.35);
	const w = 9.5 * k;
	const lean = (v - 0.5) * 3 * k;
	ctx.beginPath();
	ctx.moveTo(x - w, y);
	ctx.quadraticCurveTo(x - w * 0.45, y - h * 0.45, x + lean, y - h);
	ctx.quadraticCurveTo(x + w * 0.4, y - h * 0.55, x + w, y);
	ctx.fillStyle = s.land;
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(x + lean, y - h);
	ctx.quadraticCurveTo(x + w * 0.4, y - h * 0.55, x + w, y);
	ctx.lineTo(x + w * 0.25, y);
	ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.4, x + lean, y - h);
	ctx.fillStyle = alpha(s.soft, 0.34);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(x - w, y);
	ctx.quadraticCurveTo(x - w * 0.45, y - h * 0.45, x + lean, y - h);
	ctx.quadraticCurveTo(x + w * 0.4, y - h * 0.55, x + w, y);
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 0.95;
	ctx.stroke();
	ctx.beginPath();
	for (const q of [0.34, 0.56, 0.78]) {
		ctx.moveTo(x + lean + w * q * 0.55, y - h * (1 - q) - 0.4);
		ctx.lineTo(x + lean + w * q * 0.42 + 0.6, y - h * (1 - q) + h * 0.2);
	}
	ctx.lineWidth = 0.55;
	ctx.stroke();
}

function tree(ctx: Ctx, x: number, y: number, k: number, s: Style): void {
	ctx.beginPath();
	ctx.moveTo(x, y + 1.6 * k);
	ctx.lineTo(x, y - 1 * k);
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 0.55;
	ctx.stroke();
	ctx.beginPath();
	ctx.ellipse(x, y - 3 * k, 2.4 * k, 3 * k, 0, 0, Math.PI * 2);
	ctx.fillStyle = s.tree;
	ctx.fill();
	ctx.stroke();
}

function wave(ctx: Ctx, x: number, y: number, w: number): void {
	ctx.moveTo(x - w, y);
	ctx.quadraticCurveTo(x - w / 2, y - w * 0.45, x, y);
	ctx.quadraticCurveTo(x + w / 2, y + w * 0.45, x + w, y);
}

function compass(ctx: Ctx, x: number, y: number, r: number, s: Style): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 0.8;
	for (const q of [0.62, 0.68]) {
		ctx.beginPath();
		ctx.arc(0, 0, r * q, 0, Math.PI * 2);
		ctx.stroke();
	}
	for (let ring = 0; ring < 2; ring++) {
		for (let i = 0; i < 4; i++) {
			ctx.save();
			ctx.rotate((i * Math.PI) / 2 + (ring === 0 ? Math.PI / 4 : 0));
			const len = ring === 0 ? r * 0.6 : r;
			const w = ring === 0 ? r * 0.12 : r * 0.17;
			for (const side of [-1, 1]) {
				ctx.beginPath();
				ctx.moveTo(0, -len);
				ctx.lineTo(side * w, -w);
				ctx.lineTo(0, 0);
				ctx.closePath();
				ctx.fillStyle = side < 0 ? s.ink : s.land;
				ctx.fill();
				ctx.stroke();
			}
			ctx.restore();
		}
	}
	ctx.fillStyle = s.label;
	ctx.font = `${r * 0.36}px ${CAPS_FONT}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	ctx.fillText("N", 0, -r * 1.08);
	ctx.restore();
}

function ship(ctx: Ctx, x: number, y: number, k: number, s: Style): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(k, k);
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 0.9;
	ctx.fillStyle = s.land;
	ctx.beginPath();
	ctx.moveTo(-13, -3);
	ctx.quadraticCurveTo(-9, 6, 0, 6);
	ctx.quadraticCurveTo(10, 6, 14, -5);
	ctx.quadraticCurveTo(4, -1, -13, -3);
	ctx.fill();
	ctx.stroke();
	for (const [mx, h, w] of [[-5, 16, 8], [4, 20, 10]]) {
		ctx.beginPath();
		ctx.moveTo(mx, -2);
		ctx.lineTo(mx, -2 - h);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(mx - w * 0.5, -h + 1);
		ctx.quadraticCurveTo(mx + w * 0.75, -h * 0.55, mx - w * 0.6, -5);
		ctx.lineTo(mx + w * 0.55, -5);
		ctx.quadraticCurveTo(mx + w * 1.35, -h * 0.55, mx + w * 0.5, -h + 1);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
	ctx.restore();
}

function serpent(ctx: Ctx, x: number, y: number, k: number, s: Style): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(k, k);
	ctx.strokeStyle = s.ink;
	ctx.fillStyle = s.land;
	ctx.lineWidth = 0.9;
	for (const [cx, r] of [[0, 8], [17, 6.4], [31, 4.6]]) {
		ctx.beginPath();
		ctx.arc(cx, 0, r, Math.PI, 0);
		ctx.lineTo(cx + r - 3.4, 0);
		ctx.arc(cx, 0, r - 3.4, 0, Math.PI, true);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
	ctx.beginPath();
	ctx.moveTo(-19, 0);
	ctx.quadraticCurveTo(-20, -9, -16, -13);
	ctx.quadraticCurveTo(-24, -12, -27, -10);
	ctx.quadraticCurveTo(-25, -17, -16, -18);
	ctx.quadraticCurveTo(-11, -17, -13, -9);
	ctx.quadraticCurveTo(-15, -4, -14, 0);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = s.ink;
	ctx.beginPath();
	ctx.arc(-18, -15.4, 0.9, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	for (const wx of [-24, -9, 9, 25, 38]) wave(ctx, wx, 2.4, 4);
	ctx.lineWidth = 0.7;
	ctx.stroke();
	ctx.restore();
}

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

const hit = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

class Boxes {
	private bins = new Map<number, Box[]>();
	private each(b: Box, fn: (key: number) => boolean): boolean {
		for (let y = Math.floor(b.y / 60); y <= Math.floor((b.y + b.h) / 60); y++) for (let x = Math.floor(b.x / 60); x <= Math.floor((b.x + b.w) / 60); x++) if (fn(y * 1000 + x)) return true;
		return false;
	}
	hits(b: Box): boolean {
		return this.each(b, (k) => (this.bins.get(k) ?? []).some((o) => hit(o, b)));
	}
	add(b: Box): void {
		this.each(b, (k) => {
			const list = this.bins.get(k);
			if (list) list.push(b);
			else this.bins.set(k, [b]);
			return false;
		});
	}
}

/** Finds an empty stretch of sea for the title, the legend and the ornaments. */
function seaSpot(world: World, w: number, h: number, taken: Box[], prefer: (x: number, y: number) => number): Box & { land: number } {
	let best: Box & { land: number } = { x: 40, y: 40, w, h, land: 1e9 };
	let bestS = 1e18;
	const gw = Math.floor(world.width / 4);
	for (let y = 36; y <= world.height - 36 - h; y += 12) {
		for (let x = 36; x <= world.width - 36 - w; x += 12) {
			const box = { x, y, w, h };
			if (taken.some((t) => hit(t, box))) continue;
			let land = 0;
			for (let yy = y; yy <= y + h; yy += 10) for (let xx = x; xx <= x + w; xx += 10) if (world.owner[Math.floor(yy / 4) * gw + Math.floor(xx / 4)] >= 0) land++;
			const s = land * 40 + prefer(x + w / 2, y + h / 2);
			if (s < bestS) {
				bestS = s;
				best = { ...box, land };
			}
		}
	}
	return best;
}

export function shorten(text: string, max: number): string {
	const chars = [...text];
	return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : text;
}

function wrapName(name: string): string[] {
	const text = shorten(name, 34);
	if ([...text].length <= 13 || !text.includes(" ")) return [text];
	const words = text.split(" ");
	let best = [text];
	let bestLen = 1e9;
	for (let i = 1; i < words.length; i++) {
		const a = words.slice(0, i).join(" ");
		const b = words.slice(i).join(" ");
		if (Math.max(a.length, b.length) < bestLen) {
			bestLen = Math.max(a.length, b.length);
			best = [a, b];
		}
	}
	return best;
}

function spaced(ctx: Ctx, text: string, x: number, y: number, gap: number, stroke: boolean): number {
	const chars = [...text];
	const widths = chars.map((c) => ctx.measureText(c).width);
	const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
	let at = x - total / 2;
	ctx.textAlign = "left";
	chars.forEach((c, i) => {
		if (stroke) ctx.strokeText(c, at, y);
		else ctx.fillText(c, at, y);
		at += widths[i] + gap;
	});
	return total;
}

const grainCache = new Map<string, HTMLCanvasElement>();

/** Mottled paper, made once for each style. */
function paper(ctx: Ctx, s: Style): HTMLCanvasElement {
	const have = grainCache.get(s.id);
	if (have) return have;
	const c = ctx.canvas.ownerDocument.createElement("canvas");
	c.width = 512;
	c.height = 512;
	const g = c.getContext("2d");
	if (g) {
		const pick = rng(77);
		for (let i = 0; i < 150; i++) {
			const x = pick() * 512;
			const y = pick() * 512;
			const r = 20 + pick() * 90;
			const dark = pick() > 0.45;
			// Drawn nine times so that the tile has no seam
			for (const dx of [-512, 0, 512]) {
				for (const dy of [-512, 0, 512]) {
					if (x + dx + r < 0 || x + dx - r > 512 || y + dy + r < 0 || y + dy - r > 512) continue;
					const f = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
					f.addColorStop(0, dark ? alpha(s.soft, 0.075) : "rgba(255,255,255,0.05)");
					f.addColorStop(1, "rgba(0,0,0,0)");
					g.fillStyle = f;
					g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
				}
			}
		}
		for (let i = 0; i < 5200; i++) {
			g.fillStyle = alpha(s.ink, 0.03 + pick() * 0.06);
			g.fillRect(pick() * 512, pick() * 512, 1, 1);
		}
	}
	grainCache.set(s.id, c);
	return c;
}

export function drawWorld(ctx: Ctx, world: World, o: DrawOptions): void {
	const s = o.style;
	const cw = ctx.canvas.width;
	const top = o.band?.top ?? 0;
	const ch = o.band?.pageHeight ?? ctx.canvas.height;
	const k = symbolScale(o.zoom, world.towns.length);
	const view = { x: o.ox, y: o.oy, w: cw / o.scale, h: ch / o.scale };
	const inView = (x: number, y: number, pad: number) => x > view.x - pad && y > view.y - pad && x < view.x + view.w + pad && y < view.y + view.h + pad;

	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.fillStyle = s.seaDeep;
	ctx.fillRect(0, 0, cw, ctx.canvas.height);
	ctx.setTransform(o.scale, 0, 0, o.scale, -o.ox * o.scale, -o.oy * o.scale - top);
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, 0, MAP_W, MAP_H);
	ctx.clip();
	ctx.fillStyle = s.sea;
	ctx.fillRect(0, 0, MAP_W, MAP_H);
	ctx.lineJoin = "round";
	ctx.lineCap = "round";

	const land = new Path2D();
	for (const line of world.coast) {
		land.moveTo(line[0], line[1]);
		for (let i = 2; i < line.length; i += 2) land.lineTo(line[i], line[i + 1]);
		land.closePath();
	}

	// Water lines that follow the shore
	for (const [w, a] of [[46, 0.13], [38, 0.18], [30, 0.24], [22, 0.32], [14, 0.42]]) {
		ctx.strokeStyle = s.sea;
		ctx.lineWidth = w + 1.3;
		ctx.strokeStyle = alpha(s.soft, a);
		ctx.stroke(land);
		ctx.lineWidth = w;
		ctx.strokeStyle = s.sea;
		ctx.stroke(land);
	}

	// Sea ornaments
	const seaPick = rng(world.seed + 4);
	ctx.beginPath();
	for (let i = 0; i < 90; i++) {
		const x = 40 + seaPick() * (MAP_W - 80);
		const y = 40 + seaPick() * (MAP_H - 80);
		const d = world.coastDist[Math.floor(y / 4) * 400 + Math.floor(x / 4)];
		if (d < -11) {
			wave(ctx, x, y, 6);
			wave(ctx, x + 9, y + 5, 5);
		}
	}
	ctx.strokeStyle = alpha(s.soft, 0.55);
	ctx.lineWidth = 0.8;
	ctx.stroke();

	// Land
	ctx.save();
	ctx.shadowColor = alpha(s.ink, 0.35);
	ctx.shadowBlur = 5 * o.scale;
	ctx.fillStyle = s.land;
	ctx.fill(land, "evenodd");
	ctx.restore();

	// A wash of colour along the inside of every border
	ctx.save();
	ctx.clip(land, "evenodd");
	world.regions.forEach((r, i) => {
		const area = realmPath(world, i);
		ctx.save();
		ctx.clip(area);
		const c = s.tints[i % s.tints.length];
		ctx.fillStyle = alpha(c, s.tint * 0.42);
		ctx.fill(area);
		for (const [w, a] of [[34, 0.16], [22, 0.22], [11, 0.32]]) {
			ctx.strokeStyle = alpha(c, s.tint * a * 1.7);
			ctx.lineWidth = w;
			ctx.stroke(area);
		}
		ctx.restore();
	});
	ctx.restore();

	// Rivers
	ctx.strokeStyle = s.river;
	for (const r of world.rivers) {
		const n = r.pts.length / 2;
		const parts = Math.min(8, Math.max(1, Math.floor(n / 6)));
		for (let p = 0; p < parts; p++) {
			const from = Math.floor((p * (n - 1)) / parts);
			const to = Math.floor(((p + 1) * (n - 1)) / parts);
			ctx.beginPath();
			trace(ctx, r.pts.slice(from * 2, to * 2 + 2), false);
			ctx.lineWidth = 0.7 + (r.width * (p + 1)) / parts;
			ctx.stroke();
		}
	}

	// Coast and borders
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 1.7;
	ctx.stroke(land);
	ctx.lineWidth = 1.1;
	ctx.strokeStyle = alpha(s.accent, 0.75);
	ctx.setLineDash([5, 3, 1, 3]);
	ctx.beginPath();
	for (const b of world.borders) trace(ctx, b.pts, false);
	ctx.stroke();

	// Roads and ferries
	for (const sea of [false, true]) {
		for (const main of [false, true]) {
			ctx.beginPath();
			for (const r of world.roads) if ((r.sea ?? false) === sea && r.width > 1.2 === main) trace(ctx, r.pts, false);
			ctx.strokeStyle = sea ? alpha(s.soft, 0.9) : s.road;
			ctx.lineWidth = (main ? 1.7 : 1.05) * Math.max(0.6, k);
			ctx.setLineDash(sea ? [1.5, 4.5] : main ? [] : [4, 2.6]);
			ctx.stroke();
		}
	}
	ctx.setLineDash([]);

	// Scenery and towns, back to front
	const items: { y: number; run: () => void }[] = [];
	for (const p of world.peaks) if (inView(p.x, p.y, 24)) items.push({ y: p.y, run: () => peak(ctx, p.x, p.y, p.s, p.v, s) });
	for (const t of world.trees) if (inView(t.x, t.y, 12)) items.push({ y: t.y, run: () => tree(ctx, t.x, t.y, t.s, s) });
	const crowd = Math.min(1, Math.max(0.42, 26 / Math.sqrt(world.towns.length)) * Math.sqrt(o.zoom));
	for (const t of world.towns) {
		if (!inView(t.x, t.y, 30)) continue;
		const big = t.kind === "capital" || t.kind === "city";
		items.push({ y: t.y + (big ? 0.5 : 0), run: () => drawTown(ctx, t, t.x, t.y, townSize(t) * k * (big ? 1 : crowd), s) });
	}
	items.sort((a, b) => a.y - b.y);
	for (const it of items) it.run();

	// Furniture
	const taken: Box[] = [];
	if (o.frame) {
		if (o.credit) taken.push({ x: MAP_W - 280, y: MAP_H - 50, w: 280, h: 50 });
		const title = shorten(o.title, 34);
		ctx.font = `44px ${CAPS_FONT}`;
		const tw = Math.max(ctx.measureText(title).width, 200) + 76;
		const box = seaSpot(world, tw, 104, taken, (x, y) => Math.min(y, MAP_H - y) * 0.09 + Math.min(Math.abs(x - 300), Math.abs(x - 1300)) * 0.02);
		taken.push(box);
		const leg = seaSpot(world, 188, 146, taken, (x, y) => (MAP_H - y) * 0.09 + Math.min(x, MAP_W - x) * 0.05);
		taken.push(leg);
		const rose = seaSpot(world, 118, 128, taken, (x, y) => Math.min(x, MAP_W - x) * 0.06 + Math.min(y, MAP_H - y) * 0.03);
		if (rose.land <= 2) {
			taken.push(rose);
			compass(ctx, rose.x + rose.w / 2, rose.y + rose.h / 2 + 6, 46, s);
		}
		const beast = seaSpot(world, 96, 58, taken, (x, y) => Math.abs(x - MAP_W * 0.72) * 0.05 + Math.abs(y - MAP_H * 0.8) * 0.03);
		if (beast.land === 0) {
			taken.push(beast);
			serpent(ctx, beast.x + 38, beast.y + 40, 1.25, s);
		}
		const boat = seaSpot(world, 74, 66, taken, (x, y) => Math.abs(x - MAP_W * 0.2) * 0.05 + Math.abs(y - MAP_H * 0.45) * 0.03);
		if (boat.land === 0) {
			taken.push(boat);
			ship(ctx, boat.x + 36, boat.y + 44, 1.25, s);
		}
		drawTitle(ctx, box, title, o.subtitle, s);
		drawLegend(ctx, leg, world, s);
	}

	if (o.labels) drawLabels(ctx, world, o, k, taken, inView, crowd);

	// Paper
	ctx.save();
	ctx.globalAlpha = s.grain;
	const pat = ctx.createPattern(paper(ctx, s), "repeat");
	if (pat) {
		ctx.fillStyle = pat;
		ctx.fillRect(0, 0, MAP_W, MAP_H);
	}
	const edge = ctx.createRadialGradient(MAP_W / 2, MAP_H / 2, MAP_H * 0.45, MAP_W / 2, MAP_H / 2, MAP_W * 0.64);
	edge.addColorStop(0, "rgba(0,0,0,0)");
	edge.addColorStop(1, alpha(s.id === "midnight" ? "#000000" : s.soft, 0.55));
	ctx.fillStyle = edge;
	ctx.fillRect(0, 0, MAP_W, MAP_H);
	ctx.restore();

	drawBorder(ctx, s, o.credit);
	ctx.restore();
}

const realmCache = new WeakMap<World, Path2D[]>();

function realmPath(world: World, id: number): Path2D {
	let list = realmCache.get(world);
	if (!list) {
		list = [];
		realmCache.set(world, list);
	}
	if (!list[id]) list[id] = outline(world, id);
	return list[id];
}

/** Traces one realm from the grid, with the corners rounded off. */
function outline(world: World, id: number): Path2D {
	const GW = 400;
	const GH = Math.floor(MAP_H / 4);
	const W = GW + 1;
	const next = new Map<number, number[]>();
	const own = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && world.owner[y * GW + x] === id;
	const edge = (a: number, b: number) => {
		const l = next.get(a);
		if (l) l.push(b);
		else next.set(a, [b]);
	};
	for (let y = 0; y < GH; y++) {
		for (let x = 0; x < GW; x++) {
			if (!own(x, y)) continue;
			if (!own(x, y - 1)) edge(y * W + x, y * W + x + 1);
			if (!own(x + 1, y)) edge(y * W + x + 1, (y + 1) * W + x + 1);
			if (!own(x, y + 1)) edge((y + 1) * W + x + 1, (y + 1) * W + x);
			if (!own(x - 1, y)) edge((y + 1) * W + x, y * W + x);
		}
	}
	const path = new Path2D();
	for (const [start, list] of next) {
		while (list.length > 0) {
			const pts: number[] = [];
			let at = start;
			do {
				pts.push((at % W) * 4, Math.floor(at / W) * 4);
				const to = next.get(at)?.pop();
				if (to === undefined) break;
				at = to;
			} while (at !== start);
			const n = pts.length / 2;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				const mx = (pts[2 * i] + pts[2 * j]) / 2;
				const my = (pts[2 * i + 1] + pts[2 * j + 1]) / 2;
				if (i === 0) path.moveTo(mx, my);
				else path.quadraticCurveTo(pts[2 * i], pts[2 * i + 1], mx, my);
			}
			path.closePath();
		}
	}
	return path;
}

function plate(ctx: Ctx, b: Box, s: Style): void {
	ctx.save();
	ctx.shadowColor = alpha(s.ink, 0.35);
	ctx.shadowBlur = 8;
	ctx.fillStyle = s.halo;
	ctx.beginPath();
	const c = 12;
	ctx.moveTo(b.x + c, b.y);
	ctx.lineTo(b.x + b.w - c, b.y);
	ctx.quadraticCurveTo(b.x + b.w - c, b.y + c, b.x + b.w, b.y + c);
	ctx.lineTo(b.x + b.w, b.y + b.h - c);
	ctx.quadraticCurveTo(b.x + b.w - c, b.y + b.h - c, b.x + b.w - c, b.y + b.h);
	ctx.lineTo(b.x + c, b.y + b.h);
	ctx.quadraticCurveTo(b.x + c, b.y + b.h - c, b.x, b.y + b.h - c);
	ctx.lineTo(b.x, b.y + c);
	ctx.quadraticCurveTo(b.x + c, b.y + c, b.x + c, b.y);
	ctx.closePath();
	ctx.fill();
	ctx.shadowBlur = 0;
	ctx.shadowColor = "rgba(0,0,0,0)";
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 1.6;
	ctx.stroke();
	ctx.lineWidth = 0.7;
	ctx.strokeRect(b.x + 15, b.y + 6, b.w - 30, b.h - 12);
	ctx.restore();
}

function drawTitle(ctx: Ctx, b: Box, title: string, subtitle: string, s: Style): void {
	plate(ctx, b, s);
	ctx.fillStyle = s.label;
	ctx.textBaseline = "alphabetic";
	ctx.textAlign = "center";
	ctx.font = `44px ${CAPS_FONT}`;
	ctx.fillText(title, b.x + b.w / 2, b.y + 55);
	ctx.strokeStyle = s.accent;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(b.x + b.w / 2 - 60, b.y + 66);
	ctx.lineTo(b.x + b.w / 2 + 60, b.y + 66);
	ctx.stroke();
	ctx.fillStyle = s.soft;
	ctx.font = `15px ${LABEL_FONT}`;
	ctx.fillText(subtitle, b.x + b.w / 2, b.y + 85, b.w - 40);
}

function drawLegend(ctx: Ctx, b: Box, world: World, s: Style): void {
	plate(ctx, b, s);
	const rows: [Pick<Town, "kind" | "fresh">, string][] = [
		[{ kind: "capital", fresh: false }, "Most linked note"],
		[{ kind: "town", fresh: false }, "Linked notes"],
		[{ kind: "hut", fresh: false }, `No links yet (${world.stats.huts})`],
		[{ kind: "ruin", fresh: false }, `Long untouched (${world.stats.ruins})`],
		[{ kind: "village", fresh: true }, `Edited lately (${world.stats.fresh})`],
	];
	rows.forEach(([t, text], i) => {
		const y = b.y + 32 + i * 24;
		drawTown(ctx, t, b.x + 38, y, t.kind === "capital" ? 0.8 : 1.05, s);
		ctx.fillStyle = s.label;
		ctx.font = `14px ${LABEL_FONT}`;
		ctx.textAlign = "left";
		ctx.textBaseline = "alphabetic";
		ctx.fillText(text, b.x + 60, y + 2, b.w - 78);
	});
}

function drawBorder(ctx: Ctx, s: Style, credit: string): void {
	ctx.strokeStyle = s.ink;
	ctx.lineWidth = 2.4;
	ctx.strokeRect(13, 13, MAP_W - 26, MAP_H - 26);
	ctx.lineWidth = 0.8;
	ctx.strokeRect(24, 24, MAP_W - 48, MAP_H - 48);
	ctx.fillStyle = s.ink;
	const step = 48;
	for (let x = 24, i = 0; x < MAP_W - 24; x += step, i++) if (i % 2 === 0) for (const y of [16.5, MAP_H - 21.5]) ctx.fillRect(x, y, Math.min(step, MAP_W - 24 - x), 5);
	for (let y = 24, i = 0; y < MAP_H - 24; y += step, i++) if (i % 2 === 0) for (const x of [16.5, MAP_W - 21.5]) ctx.fillRect(x, y, 5, Math.min(step, MAP_H - 24 - y));
	if (credit) {
		ctx.font = `12px ${LABEL_FONT}`;
		ctx.textAlign = "right";
		ctx.textBaseline = "alphabetic";
		ctx.lineWidth = 3;
		ctx.strokeStyle = s.halo;
		ctx.strokeText(credit, MAP_W - 34, MAP_H - 32);
		ctx.fillStyle = s.label;
		ctx.fillText(credit, MAP_W - 34, MAP_H - 32);
	}
}

function drawLabels(ctx: Ctx, world: World, o: DrawOptions, k: number, taken: Box[], inView: (x: number, y: number, pad: number) => boolean, crowd: number): void {
	const s = o.style;
	const boxes = new Boxes();
	for (const b of taken) boxes.add(b);
	ctx.lineJoin = "round";
	ctx.textBaseline = "alphabetic";

	// Realm names
	const fade = o.zoom > 3 ? Math.max(0.25, 1 - (o.zoom - 3) * 0.25) : 1;
	for (const r of world.regions) {
		const lines = wrapName(r.name);
		let size = Math.min(40, 15 + r.r * 0.13);
		ctx.font = `${size}px ${CAPS_FONT}`;
		const longest = Math.max(...lines.map((l) => ctx.measureText(l).width + size * 0.2 * ([...l].length - 1)));
		const room = Math.max(r.labelW * 1.02, 96);
		if (longest > room) size = Math.max(14, (size * room) / longest);
		size *= Math.max(0.55, k);
		ctx.font = `${size}px ${CAPS_FONT}`;
		const x = Math.min(MAP_W - 90, Math.max(90, r.labelX));
		ctx.save();
		ctx.globalAlpha = fade;
		lines.forEach((l, i) => {
			const y = r.labelY + (i - (lines.length - 1) / 2) * size * 1.02 + size * 0.3;
			ctx.lineWidth = size * 0.24;
			ctx.strokeStyle = alpha(s.halo, 0.85);
			const w = spaced(ctx, l, x, y, size * 0.2, true);
			ctx.fillStyle = s.accent;
			spaced(ctx, l, x, y, size * 0.2, false);
			boxes.add({ x: x - w / 2 - 2, y: y - size * 0.8, w: w + 4, h: size });
		});
		ctx.restore();
	}

	// Town names, the most linked first
	const order = world.towns.map((_, i) => i).sort((a, b) => rankOf(world.towns[a]) - rankOf(world.towns[b]));
	const limit = Math.round(90 * Math.pow(o.zoom, 1.15));
	let drawn = 0;
	for (const i of order) {
		if (drawn >= limit) break;
		const t = world.towns[i];
		if (!inView(t.x, t.y, 60)) continue;
		const big = t.kind === "capital" ? 2 : t.kind === "city" ? 1 : 0;
		const size = (big === 2 ? 17 : big === 1 ? 14.5 : 12.5) * k;
		ctx.font = `${size}px ${big > 0 ? CAPS_FONT : LABEL_FONT}`;
		const text = shorten(t.note.title, big === 2 ? 30 : 26);
		const w = ctx.measureText(text).width;
		const icon = townSize(t) * k * (big > 0 ? 1 : crowd);
		const side = (big === 2 ? 14 : big === 1 ? 9 : 6) * icon + 2 * k;
		const spots: [number, number][] = [
			[t.x - w / 2, t.y + size * 0.95 + 2 * icon],
			[t.x + side, t.y + size * 0.1],
			[t.x - side - w, t.y + size * 0.1],
			[t.x - w / 2, t.y - (big === 2 ? 23 : big === 1 ? 17 : 9) * icon],
		];
		for (const [x, y] of spots) {
			const b = { x: x - 1, y: y - size * 0.75, w: w + 2, h: size * 0.98 };
			if (b.x < 28 || b.x + b.w > MAP_W - 28 || b.y < 28 || b.y + b.h > MAP_H - 28 || boxes.hits(b)) continue;
			boxes.add(b);
			ctx.textAlign = "left";
			ctx.lineWidth = size * 0.26;
			ctx.strokeStyle = alpha(s.halo, 0.9);
			ctx.strokeText(text, x, y);
			ctx.fillStyle = s.label;
			ctx.fillText(text, x, y);
			drawn++;
			break;
		}
	}
}

function rankOf(t: Town): number {
	return t.kind === "capital" ? t.rank - 1e6 : t.kind === "city" ? t.rank - 1e5 : t.rank;
}
