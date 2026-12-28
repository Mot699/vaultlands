// Turns a list of notes into a map. No Obsidian or DOM code here, so it can be tested on its own.

export interface NoteInfo {
	path: string;
	title: string;
	folder: string; // "" for the vault root
	mtime: number;
	links: string[]; // paths of linked notes
}

export type TownKind = "capital" | "city" | "town" | "village" | "hut" | "ruin";

export interface Town {
	note: NoteInfo;
	x: number;
	y: number;
	region: number;
	kind: TownKind;
	rank: number; // 0 is the most linked note
	inbound: number;
	neighbours: number[];
	fresh: boolean;
}

export interface Region {
	name: string;
	folder: string;
	count: number;
	x: number;
	y: number;
	r: number;
	cells: number;
	capital: number;
	component: number;
	labelX: number;
	labelY: number;
	labelW: number;
}

export interface Path2 {
	pts: number[]; // x0, y0, x1, y1, ...
	width: number;
	sea?: boolean;
}

export interface World {
	width: number;
	height: number;
	regions: Region[];
	towns: Town[];
	byPath: Map<string, number>;
	owner: Int16Array; // region of each cell, -1 is sea
	coastDist: Float32Array; // cells to the coast, negative at sea
	coast: number[][];
	borders: Path2[];
	rivers: Path2[];
	roads: Path2[];
	peaks: { x: number; y: number; s: number; v: number }[];
	trees: { x: number; y: number; s: number; v: number }[];
	seed: number;
	stats: { notes: number; links: number; ruins: number; huts: number; fresh: number };
}

export interface WorldOptions {
	now: number;
	ruinDays: number;
	freshDays: number;
	rootName: string;
	stripNumbers: boolean;
	scope: string; // folder path, "" for the whole vault
}

export const MAP_W = 1600;
export const MAP_H = 1131;
export const CELL = 4;
export const GW = Math.floor(MAP_W / CELL);
export const GH = Math.floor(MAP_H / CELL);
const MAX_REGIONS = 14;

export function hash(text: string): number {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	h ^= h >>> 15;
	h = Math.imul(h, 2246822507);
	h ^= h >>> 13;
	return h >>> 0;
}

export function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function lattice(ix: number, iy: number, seed: number): number {
	let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seed;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function noise(x: number, y: number, seed: number): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const a = lattice(ix, iy, seed);
	const b = lattice(ix + 1, iy, seed);
	const c = lattice(ix, iy + 1, seed);
	const d = lattice(ix + 1, iy + 1, seed);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, seed: number, octaves: number): number {
	let sum = 0;
	let amp = 0.5;
	let total = 0;
	for (let i = 0; i < octaves; i++) {
		sum += amp * noise(x, y, seed + i * 1013);
		total += amp;
		amp *= 0.5;
		x *= 2.03;
		y *= 2.03;
	}
	return sum / total;
}

export function cleanName(name: string, strip: boolean): string {
	if (!strip) return name;
	const cut = name.replace(/^[\d.]+\s*[-_.)\s]\s*/, "").trim();
	return cut.length > 0 ? cut : name;
}

function childOf(folder: string, parent: string): string | null {
	const rest = parent === "" ? folder : folder.startsWith(parent + "/") ? folder.slice(parent.length + 1) : null;
	if (rest === null || rest === "") return null;
	const cut = rest.indexOf("/");
	const first = cut < 0 ? rest : rest.slice(0, cut);
	return parent === "" ? first : `${parent}/${first}`;
}

/** Chooses which folders become realms: top folders, opening up any folder that holds most of the vault. */
export function chooseFolders(notes: NoteInfo[], scope: string): Map<string, number[]> {
	let groups = new Map<string, number[]>();
	const add = (map: Map<string, number[]>, key: string, i: number) => {
		const list = map.get(key);
		if (list) list.push(i);
		else map.set(key, [i]);
	};
	notes.forEach((n, i) => add(groups, childOf(n.folder, scope) ?? scope, i));
	for (let round = 0; round < 4 && notes.length >= 30; round++) {
		let big = "";
		let size = 0;
		for (const [key, list] of groups) {
			if (key !== scope && list.length > size) {
				big = key;
				size = list.length;
			}
		}
		if (size < notes.length * 0.55 || groups.size > 7) break;
		const split = new Map<string, number[]>();
		for (const i of groups.get(big) ?? []) add(split, childOf(notes[i].folder, big) ?? big, i);
		if (split.size < 2 || split.size > 24) break;
		const next = new Map<string, number[]>();
		for (const [key, list] of groups) if (key !== big) next.set(key, list);
		for (const [key, list] of split) next.set(key, list);
		groups = next;
	}
	const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
	const out = new Map<string, number[]>(sorted.slice(0, MAX_REGIONS));
	const rest = sorted.slice(MAX_REGIONS).flatMap((e) => e[1]);
	if (rest.length > 0) out.set("\u0000outlands", rest);
	return out;
}

class Heap {
	private keys: Float32Array;
	private vals: Int32Array;
	size = 0;
	constructor(cap: number) {
		this.keys = new Float32Array(cap);
		this.vals = new Int32Array(cap);
	}
	push(key: number, val: number): void {
		if (this.size >= this.keys.length) {
			const k = new Float32Array(this.keys.length * 2);
			const v = new Int32Array(this.keys.length * 2);
			k.set(this.keys);
			v.set(this.vals);
			this.keys = k;
			this.vals = v;
		}
		let i = this.size++;
		while (i > 0) {
			const p = (i - 1) >> 1;
			if (this.keys[p] <= key) break;
			this.keys[i] = this.keys[p];
			this.vals[i] = this.vals[p];
			i = p;
		}
		this.keys[i] = key;
		this.vals[i] = val;
	}
	topKey(): number {
		return this.keys[0];
	}
	pop(): number {
		const out = this.vals[0];
		const n = --this.size;
		const key = this.keys[n];
		const val = this.vals[n];
		let i = 0;
		for (;;) {
			let c = 2 * i + 1;
			if (c >= n) break;
			if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++;
			if (this.keys[c] >= key) break;
			this.keys[i] = this.keys[c];
			this.vals[i] = this.vals[c];
			i = c;
		}
		this.keys[i] = key;
		this.vals[i] = val;
		return out;
	}
}

function smooth(pts: number[], rounds: number, closed: boolean): number[] {
	for (let k = 0; k < rounds; k++) {
		const n = pts.length / 2;
		if (n < 3) return pts;
		const out: number[] = [];
		if (!closed) out.push(pts[0], pts[1]);
		const last = closed ? n : n - 1;
		for (let i = 0; i < last; i++) {
			const j = (i + 1) % n;
			const ax = pts[2 * i];
			const ay = pts[2 * i + 1];
			const bx = pts[2 * j];
			const by = pts[2 * j + 1];
			out.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
		}
		if (!closed) out.push(pts[2 * n - 2], pts[2 * n - 1]);
		pts = out;
	}
	return pts;
}

/** Rounds off the staircase that comes from tracing square cells. */
function relax(pts: number[], closed: boolean, rounds: number): number[] {
	const n = pts.length / 2;
	if (n < 6) return pts;
	let a = pts;
	for (let k = 0; k < rounds; k++) {
		const b = a.slice();
		for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
			const p = (i + n - 1) % n;
			const q = (i + 1) % n;
			b[2 * i] = a[2 * i] * 0.4 + (a[2 * p] + a[2 * q]) * 0.3;
			b[2 * i + 1] = a[2 * i + 1] * 0.4 + (a[2 * p + 1] + a[2 * q + 1]) * 0.3;
		}
		a = b;
	}
	return a;
}

/** Adds the small wobble of a pen line. */
function wobble(pts: number[], seed: number, amount: number, closed: boolean): number[] {
	const out = pts.slice();
	for (let i = closed ? 0 : 2; i < pts.length - (closed ? 0 : 2); i += 2) {
		out[i] += (noise(pts[i] / 13, pts[i + 1] / 13, seed) - 0.5) * amount;
		out[i + 1] += (noise(pts[i] / 13, pts[i + 1] / 13, seed + 7) - 0.5) * amount;
	}
	return out;
}

/** Joins cell edges into lines. Each edge runs between grid corners. */
function chain(edges: Map<number, number[]>): { pts: number[]; closed: boolean }[] {
	const W = GW + 1;
	const out: { pts: number[]; closed: boolean }[] = [];
	const take = (from: number): number | null => {
		const list = edges.get(from);
		if (!list || list.length === 0) return null;
		const to = list.pop() as number;
		const back = edges.get(to);
		if (back) {
			const at = back.indexOf(from);
			if (at >= 0) back.splice(at, 1);
		}
		return to;
	};
	const walk = (start: number) => {
		const pts = [(start % W) * CELL, Math.floor(start / W) * CELL];
		let at = start;
		for (;;) {
			const next = take(at);
			if (next === null) break;
			at = next;
			if (at === start) {
				out.push({ pts, closed: true });
				return;
			}
			pts.push((at % W) * CELL, Math.floor(at / W) * CELL);
		}
		if (pts.length > 2) out.push({ pts, closed: false });
	};
	for (const [k, list] of edges) if (list.length % 2 === 1) while (list.length > 0) walk(k);
	for (const [k, list] of edges) while (list.length > 0) walk(k);
	return out;
}

export function buildWorld(notes: NoteInfo[], opt: WorldOptions): World {
	const groups = chooseFolders(notes, opt.scope);
	const seed = hash(`vaultlands:${opt.rootName}:${opt.scope}`);
	const byPath = new Map<string, number>();
	notes.forEach((n, i) => byPath.set(n.path, i));

	// Links
	const near: Set<number>[] = notes.map(() => new Set<number>());
	const inbound = new Int32Array(notes.length);
	let linkCount = 0;
	notes.forEach((n, i) => {
		for (const target of n.links) {
			const j = byPath.get(target);
			if (j === undefined || j === i) continue;
			linkCount++;
			inbound[j]++;
			near[i].add(j);
			near[j].add(i);
		}
	});

	// Realms
	const regionOf = new Int16Array(notes.length);
	const regions: Region[] = [];
	for (const [folder, list] of groups) {
		const id = regions.length;
		for (const i of list) regionOf[i] = id;
		const base = folder.slice(folder.lastIndexOf("/") + 1);
		let name = cleanName(base, opt.stripNumbers);
		if (folder === "\u0000outlands") name = "The Outlands";
		else if (folder === opt.scope) name = opt.scope === "" ? opt.rootName : cleanName(base, opt.stripNumbers);
		regions.push({ name, folder, count: list.length, x: 0, y: 0, r: 0, cells: 0, capital: -1, component: id, labelX: 0, labelY: 0, labelW: 0 });
	}
	const R = regions.length;
	const between = new Float32Array(R * R);
	near.forEach((set, i) => {
		for (const j of set) if (regionOf[i] !== regionOf[j]) between[regionOf[i] * R + regionOf[j]]++;
	});
	const root = (i: number): number => (regions[i].component === i ? i : root(regions[i].component));
	for (let i = 0; i < R; i++) for (let j = 0; j < i; j++) if (between[i * R + j] > 0) regions[root(i)].component = root(j);
	for (let i = 0; i < R; i++) regions[i].component = root(i);

	// Size and place the realms
	const weight = regions.map((r) => Math.pow(r.count, 0.62) + 1.2);
	const total = weight.reduce((a, b) => a + b, 0);
	const landArea = MAP_W * MAP_H * (R === 1 ? 0.3 : 0.4);
	regions.forEach((r, i) => {
		r.r = Math.sqrt((landArea * weight[i]) / total / Math.PI);
		const h = rng(hash(r.folder) ^ seed);
		const angle = h() * Math.PI * 2;
		const dist = i === 0 ? 0 : 120 + h() * 260;
		r.x = MAP_W / 2 + Math.cos(angle) * dist * 1.35;
		r.y = MAP_H / 2 + Math.sin(angle) * dist;
	});
	for (let step = 0; step < 500; step++) {
		const cool = 1 - step / 520;
		for (let i = 0; i < R; i++) {
			const a = regions[i];
			for (let j = 0; j < i; j++) {
				const b = regions[j];
				let dx = b.x - a.x;
				let dy = b.y - a.y;
				const d = Math.hypot(dx, dy) || 0.01;
				dx /= d;
				dy /= d;
				const same = a.component === b.component;
				const want = same ? (a.r + b.r) * 0.92 : (a.r + b.r) * 1.22 + 46;
				let push = 0;
				if (d < want) push = (d - want) * 0.24;
				else if (same) {
					const tie = Math.min(1, between[i * R + j] / 12);
					push = (d - want) * (0.006 + 0.05 * tie) * cool;
				}
				const ma = b.r / (a.r + b.r);
				a.x += dx * push * ma;
				a.y += dy * push * ma;
				b.x -= dx * push * (1 - ma);
				b.y -= dy * push * (1 - ma);
			}
			a.x += (MAP_W / 2 - a.x) * 0.004;
			a.y += (MAP_H / 2 - a.y) * 0.007;
			const mx = 95 + a.r * 0.86;
			const my = 85 + a.r * 0.86;
			a.x = Math.min(MAP_W - mx, Math.max(mx, a.x));
			a.y = Math.min(MAP_H - my, Math.max(my, a.y));
		}
	}

	// Land and sea
	const N = GW * GH;
	const owner = new Int16Array(N).fill(-1);
	const comps = [...new Set(regions.map((r) => r.component))];
	const compAt = new Map(comps.map((c, i) => [c, i]));
	const field = new Float32Array(comps.length);
	const THR = 0.42;
	for (let gy = 0; gy < GH; gy++) {
		for (let gx = 0; gx < GW; gx++) {
			const px = (gx + 0.5) * CELL;
			const py = (gy + 0.5) * CELL;
			const wx = px + (fbm(px / 120, py / 120, seed + 11, 3) - 0.5) * 150 + (fbm(px / 330, py / 330, seed + 41, 2) - 0.5) * 170;
			const wy = py + (fbm(px / 120, py / 120, seed + 29, 3) - 0.5) * 150 + (fbm(px / 330, py / 330, seed + 53, 2) - 0.5) * 170;
			field.fill(0);
			let best = -1;
			let bestD = 1e9;
			for (let i = 0; i < R; i++) {
				const r = regions[i];
				const d = Math.hypot(wx - r.x, wy - r.y) / r.r;
				if (d > 3) continue;
				field[compAt.get(r.component) as number] += Math.exp(-d * d * 0.87);
				if (d < bestD) {
					bestD = d;
					best = i;
				}
			}
			if (best < 0) continue;
			const mine = compAt.get(regions[best].component) as number;
			let other = 0;
			for (let c = 0; c < field.length; c++) if (c !== mine) other = Math.max(other, field[c]);
			const edge = Math.min(px, MAP_W - px, (py * MAP_W) / MAP_H, MAP_W - (py * MAP_W) / MAP_H);
			const reach = 72 + fbm(px / 70, py / 70, seed + 61, 3) * 90;
			const shore = edge < reach ? (reach - edge) / 60 : 0;
			const rough = (fbm(px / 46, py / 46, seed + 71, 5) - 0.5) * 0.85;
			if (field[mine] + rough - shore - other * 0.8 > THR) owner[gy * GW + gx] = best;
		}
	}
	tidy(owner, regions);

	// Distance to the coast, in cells
	const coastDist = distanceToCoast(owner);

	// Mountains: high where two realms share a border but few links
	const wild = new Float32Array(N);
	for (let gy = 1; gy < GH - 1; gy++) {
		for (let gx = 1; gx < GW - 1; gx++) {
			const c = gy * GW + gx;
			const o = owner[c];
			if (o < 0) continue;
			for (const d of [1, GW]) {
				const q = owner[c + d];
				if (q >= 0 && q !== o) {
					const tie = between[o * R + q] / Math.sqrt(regions[o].count * regions[q].count);
					wild[c] = Math.max(wild[c], Math.max(0.12, 1 - tie * 3));
				}
			}
		}
	}
	const height = blur(wild, 5);
	for (let c = 0; c < N; c++) {
		if (owner[c] < 0) continue;
		const gx = c % GW;
		const gy = Math.floor(c / GW);
		const ridge = 1 - Math.abs(fbm(gx / 34, gy / 34, seed + 501, 4) - 0.5) * 5;
		height[c] = height[c] * 3.4 + Math.max(0, ridge - 0.52) * 1.15;
		if (coastDist[c] < 4) height[c] *= coastDist[c] / 5;
	}

	const towns = placeTowns(notes, regions, regionOf, near, inbound, owner, coastDist, height, opt);
	const rivers = carveRivers(owner, coastDist, height, seed);
	const roads = buildRoads(towns, regions, between, owner, height);

	// Scenery keeps clear of towns, roads and rivers
	const busy = new Uint8Array(N);
	const mark = (x: number, y: number, r: number) => {
		const cx = Math.floor(x / CELL);
		const cy = Math.floor(y / CELL);
		for (let yy = cy - r; yy <= cy + r; yy++) for (let xx = cx - r; xx <= cx + r; xx++) if (xx >= 0 && yy >= 0 && xx < GW && yy < GH) busy[yy * GW + xx] = 1;
	};
	for (const t of towns) mark(t.x, t.y - 3, t.kind === "capital" ? 4 : t.kind === "city" ? 3 : t.kind === "town" ? 2 : 1);
	for (const p of [...rivers, ...roads]) if (!p.sea) for (let i = 0; i < p.pts.length; i += 2) mark(p.pts[i], p.pts[i + 1], 1);

	const peaks: World["peaks"] = [];
	const trees: World["trees"] = [];
	const pick = rng(seed + 9);
	for (let y = 24; y < MAP_H - 20; y += 13) {
		for (let x = 24; x < MAP_W - 20; x += 17) {
			const px = x + (pick() - 0.5) * 12;
			const py = y + (pick() - 0.5) * 8;
			const v = pick();
			const c = Math.floor(py / CELL) * GW + Math.floor(px / CELL);
			if (owner[c] < 0 || busy[c]) continue;
			if (height[c] > 0.44) peaks.push({ x: px, y: py, s: 0.7 + Math.min(1.1, height[c]) * 0.75, v });
		}
	}
	for (let y = 24; y < MAP_H - 20; y += 8) {
		for (let x = 24; x < MAP_W - 20; x += 9) {
			const px = x + (pick() - 0.5) * 8;
			const py = y + (pick() - 0.5) * 6;
			const v = pick();
			const c = Math.floor(py / CELL) * GW + Math.floor(px / CELL);
			if (owner[c] < 0 || busy[c] || coastDist[c] < 2 || height[c] > 0.36) continue;
			if (fbm(px / 95, py / 95, seed + 900, 3) > 0.565) trees.push({ x: px, y: py, s: 0.75 + v * 0.45, v });
		}
	}

	placeRegionLabels(regions, towns, owner, coastDist);

	// Outlines
	const W = GW + 1;
	const coastEdges = new Map<number, number[]>();
	const borderEdges = new Map<number, number[]>();
	const join = (map: Map<number, number[]>, a: number, b: number) => {
		(map.get(a) ?? map.set(a, []).get(a))?.push(b);
		(map.get(b) ?? map.set(b, []).get(b))?.push(a);
	};
	for (let gy = 0; gy < GH; gy++) {
		for (let gx = 0; gx < GW; gx++) {
			const o = owner[gy * GW + gx];
			if (gx + 1 < GW) {
				const q = owner[gy * GW + gx + 1];
				if (q !== o) join(q < 0 || o < 0 ? coastEdges : borderEdges, gy * W + gx + 1, (gy + 1) * W + gx + 1);
			}
			if (gy + 1 < GH) {
				const q = owner[(gy + 1) * GW + gx];
				if (q !== o) join(q < 0 || o < 0 ? coastEdges : borderEdges, (gy + 1) * W + gx, (gy + 1) * W + gx + 1);
			}
		}
	}
	const coast = chain(coastEdges).map((l) => smooth(wobble(relax(l.pts, true, 4), seed, 7, true), 1, true));
	const borders = chain(borderEdges).map((l) => ({ pts: wobble(relax(l.pts, l.closed, 6), seed + 3, 8, l.closed), width: 1 }));

	return {
		width: MAP_W,
		height: MAP_H,
		regions,
		towns,
		byPath,
		owner,
		coastDist,
		coast,
		borders,
		rivers,
		roads,
		peaks,
		trees,
		seed,
		stats: {
			notes: notes.length,
			links: linkCount,
			ruins: towns.filter((t) => t.kind === "ruin").length,
			huts: towns.filter((t) => t.neighbours.length === 0).length,
			fresh: towns.filter((t) => t.fresh).length,
		},
	};
}

/** Fills puddles, drops crumbs, and makes sure every realm has ground to stand on. */
function tidy(owner: Int16Array, regions: Region[]): void {
	const N = GW * GH;
	const seen = new Uint8Array(N);
	const stack: number[] = [];
	for (let s = 0; s < N; s++) {
		if (seen[s]) continue;
		const land = owner[s] >= 0;
		const cells: number[] = [];
		let edge = false;
		let around = -1;
		seen[s] = 1;
		stack.push(s);
		while (stack.length > 0) {
			const c = stack.pop() as number;
			cells.push(c);
			const x = c % GW;
			const y = (c - x) / GW;
			if (x === 0 || y === 0 || x === GW - 1 || y === GH - 1) edge = true;
			for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				const xx = x + dx;
				const yy = y + dy;
				if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
				const q = yy * GW + xx;
				if (owner[q] >= 0 !== land) {
					if (!land) around = owner[q];
					continue;
				}
				if (!seen[q]) {
					seen[q] = 1;
					stack.push(q);
				}
			}
		}
		if (land && cells.length < 14) for (const c of cells) owner[c] = -1;
		if (!land && !edge && cells.length < 70) for (const c of cells) owner[c] = around;
	}
	const count = new Int32Array(regions.length);
	for (let c = 0; c < N; c++) if (owner[c] >= 0) count[owner[c]]++;
	regions.forEach((r, i) => {
		if (count[i] >= 40) return;
		const rad = Math.max(5, r.r / CELL / 1.4);
		const cx = Math.round(r.x / CELL);
		const cy = Math.round(r.y / CELL);
		for (let y = Math.max(8, Math.floor(cy - rad)); y <= Math.min(GH - 9, cy + rad); y++) {
			for (let x = Math.max(8, Math.floor(cx - rad)); x <= Math.min(GW - 9, cx + rad); x++) {
				if (Math.hypot(x - cx, y - cy) <= rad * (0.75 + 0.35 * noise(x / 3, y / 3, i + 5))) owner[y * GW + x] = i;
			}
		}
	});
	regions.forEach((r) => (r.cells = 0));
	for (let c = 0; c < N; c++) if (owner[c] >= 0) regions[owner[c]].cells++;
}

function distanceToCoast(owner: Int16Array): Float32Array {
	const N = GW * GH;
	const dist = new Float32Array(N);
	const INF = 1e6;
	for (let c = 0; c < N; c++) dist[c] = INF;
	for (let y = 0; y < GH; y++) {
		for (let x = 0; x < GW; x++) {
			const c = y * GW + x;
			const land = owner[c] >= 0;
			if ((x + 1 < GW && owner[c + 1] >= 0 !== land) || (x > 0 && owner[c - 1] >= 0 !== land) || (y + 1 < GH && owner[c + GW] >= 0 !== land) || (y > 0 && owner[c - GW] >= 0 !== land)) dist[c] = 0.5;
		}
	}
	const D = Math.SQRT2;
	for (let y = 0; y < GH; y++) {
		for (let x = 0; x < GW; x++) {
			const c = y * GW + x;
			if (x > 0) dist[c] = Math.min(dist[c], dist[c - 1] + 1);
			if (y > 0) dist[c] = Math.min(dist[c], dist[c - GW] + 1);
			if (x > 0 && y > 0) dist[c] = Math.min(dist[c], dist[c - GW - 1] + D);
			if (x + 1 < GW && y > 0) dist[c] = Math.min(dist[c], dist[c - GW + 1] + D);
		}
	}
	for (let y = GH - 1; y >= 0; y--) {
		for (let x = GW - 1; x >= 0; x--) {
			const c = y * GW + x;
			if (x + 1 < GW) dist[c] = Math.min(dist[c], dist[c + 1] + 1);
			if (y + 1 < GH) dist[c] = Math.min(dist[c], dist[c + GW] + 1);
			if (x + 1 < GW && y + 1 < GH) dist[c] = Math.min(dist[c], dist[c + GW + 1] + D);
			if (x > 0 && y + 1 < GH) dist[c] = Math.min(dist[c], dist[c + GW - 1] + D);
		}
	}
	for (let c = 0; c < N; c++) if (owner[c] < 0) dist[c] = -dist[c];
	return dist;
}

function blur(src: Float32Array, radius: number): Float32Array {
	let a = src;
	for (let pass = 0; pass < 2; pass++) {
		const b = new Float32Array(a.length);
		for (let y = 0; y < GH; y++) {
			for (let x = 0; x < GW; x++) {
				let s = 0;
				for (let k = -radius; k <= radius; k++) {
					const xx = pass === 0 ? Math.min(GW - 1, Math.max(0, x + k)) : x;
					const yy = pass === 1 ? Math.min(GH - 1, Math.max(0, y + k)) : y;
					s += a[yy * GW + xx];
				}
				b[y * GW + x] = s / (2 * radius + 1);
			}
		}
		a = b;
	}
	return a;
}

function placeTowns(notes: NoteInfo[], regions: Region[], regionOf: Int16Array, near: Set<number>[], inbound: Int32Array, owner: Int16Array, coastDist: Float32Array, height: Float32Array, opt: WorldOptions): Town[] {
	const cellsOf: number[][] = regions.map(() => []);
	for (let c = 0; c < owner.length; c++) if (owner[c] >= 0 && coastDist[c] >= 1.5) cellsOf[owner[c]].push(c);
	for (let c = 0; c < owner.length; c++) if (owner[c] >= 0 && cellsOf[owner[c]].length < 12) cellsOf[owner[c]].push(c);

	const order = notes.map((_, i) => i);
	const score = notes.map((n, i) => inbound[i] * 2 + near[i].size + (hash(n.path) % 1000) / 2000);
	order.sort((a, b) => score[b] - score[a]);

	const DAY = 86400000;
	const BIN = 16;
	const bw = Math.ceil(MAP_W / BIN) + 1;
	const bins = new Map<number, number[]>();
	const towns: Town[] = new Array<Town>(notes.length);
	const anchors = new Map<string, [number, number]>();
	const seenInRegion = new Int32Array(regions.length);
	const spacing = regions.map((r, i) => {
		const even = Math.sqrt((cellsOf[i].length * CELL * CELL) / Math.max(1, r.count)) * 0.86;
		// A few notes in a wide realm spread out, but not to a perfect grid
		return even < 34 ? even : Math.min(110, 34 + (even - 34) * 0.7);
	});

	order.forEach((i, rank) => {
		const n = notes[i];
		const reg = regionOf[i];
		const r = regions[reg];
		const cells = cellsOf[reg];
		const rand = rng(hash(n.path));
		const first = seenInRegion[reg] === 0;
		const pos = seenInRegion[reg]++;
		if (!anchors.has(n.folder) && cells.length > 0) {
			const h = rng(hash(n.folder) + 3);
			const c = cells[Math.floor(h() * cells.length)];
			anchors.set(n.folder, [(c % GW) * CELL, Math.floor(c / GW) * CELL]);
		}
		const anchor = anchors.get(n.folder) ?? [r.x, r.y];
		let bestX = r.x;
		let bestY = r.y;
		let best = 1e18;
		const tries = first ? 160 : notes.length > 5000 ? 14 : notes.length > 400 ? 26 : 90;
		const gap = pos < 4 ? Math.max(spacing[reg], 40) : spacing[reg];
		const linked = [...near[i]].filter((j) => towns[j] !== undefined && regionOf[j] === reg).slice(0, 5);
		for (let k = 0; k < tries && cells.length > 0; k++) {
			const c = cells[Math.floor(rand() * cells.length)];
			const x = (c % GW) * CELL + rand() * CELL;
			const y = Math.floor(c / GW) * CELL + rand() * CELL;
			let s = height[c] * 26;
			if (first) s += Math.hypot(x - r.x, y - r.y) * 0.8 + Math.max(0, 7 - coastDist[c]) * 6;
			else {
				s += Math.hypot(x - anchor[0], y - anchor[1]) * 0.1;
				for (const j of linked) s += (Math.hypot(x - towns[j].x, y - towns[j].y) * 0.16) / linked.length;
				const bx = Math.floor(x / BIN);
				const by = Math.floor(y / BIN);
				const reach = Math.ceil(gap / BIN);
				for (let yy = by - reach; yy <= by + reach; yy++) {
					for (let xx = bx - reach; xx <= bx + reach; xx++) {
						for (const j of bins.get(yy * bw + xx) ?? []) {
							const d = Math.hypot(x - towns[j].x, y - towns[j].y);
							if (d < gap) s += (gap - d) * 6;
						}
					}
				}
			}
			if (s < best) {
				best = s;
				bestX = x;
				bestY = y;
			}
		}
		const age = (opt.now - n.mtime) / DAY;
		const share = pos / Math.max(1, r.count);
		let kind: TownKind = "village";
		if (first) kind = "capital";
		else if (age > opt.ruinDays) kind = "ruin";
		else if (near[i].size === 0) kind = "hut";
		else if (rank < 40 && share < 0.12 && inbound[i] > 2) kind = "city";
		else if (share < 0.32 && near[i].size > 1) kind = "town";
		if (first) r.capital = i;
		towns[i] = { note: n, x: bestX, y: bestY, region: reg, kind, rank, inbound: inbound[i], neighbours: [...near[i]], fresh: age <= opt.freshDays };
		const key = Math.floor(bestY / BIN) * bw + Math.floor(bestX / BIN);
		const list = bins.get(key);
		if (list) list.push(i);
		else bins.set(key, [i]);
	});
	return towns;
}

function carveRivers(owner: Int16Array, coastDist: Float32Array, height: Float32Array, seed: number): Path2[] {
	const N = GW * GH;
	const cost = new Float32Array(N).fill(1e9);
	const next = new Int32Array(N).fill(-1);
	const heap = new Heap(4096);
	for (let c = 0; c < N; c++) {
		if (owner[c] >= 0 && coastDist[c] <= 0.5) {
			cost[c] = 0;
			heap.push(0, c);
		}
	}
	const step = [1, -1, GW, -GW, GW + 1, GW - 1, -GW + 1, -GW - 1];
	while (heap.size > 0) {
		const key = heap.topKey();
		const c = heap.pop();
		if (key > cost[c]) continue;
		for (let k = 0; k < 8; k++) {
			const q = c + step[k];
			if (q < 0 || q >= N || owner[q] < 0) continue;
			const w = (k < 4 ? 1 : 1.41) * (0.3 + 3.4 * noise((q % GW) / 7, Math.floor(q / GW) / 7, seed + 333)) * (1 + height[q] * 3);
			if (cost[c] + w < cost[q]) {
				cost[q] = cost[c] + w;
				next[q] = c;
				heap.push(cost[q], q);
			}
		}
	}
	const flow = new Uint16Array(N);
	const pick = rng(seed + 77);
	const sources: number[] = [];
	const land: number[] = [];
	for (let c = 0; c < N; c++) if (owner[c] >= 0 && coastDist[c] > 11 && height[c] > 0.25) land.push(c);
	const want = Math.min(16, Math.floor(land.length / 260));
	for (let t = 0; t < 400 && sources.length < want && land.length > 0; t++) {
		const c = land[Math.floor(pick() * land.length)];
		if (sources.some((s) => Math.hypot((s % GW) - (c % GW), Math.floor(s / GW) - Math.floor(c / GW)) < 22)) continue;
		sources.push(c);
	}
	const lines: number[][] = [];
	for (const s of sources) {
		const line: number[] = [];
		let c = s;
		let joined = false;
		while (c >= 0) {
			if (flow[c] > 0) joined = true;
			flow[c]++;
			if (!joined || line.length === 0 || flow[line[line.length - 1]] === 1) line.push(c);
			c = next[c];
		}
		lines.push(line);
	}
	return lines
		.filter((l) => l.length > 8)
		.map((l) => {
			const pts: number[] = [];
			for (let i = 0; i < l.length; i += i + 2 < l.length ? 2 : 1) pts.push(((l[i] % GW) + 0.5) * CELL, (Math.floor(l[i] / GW) + 0.5) * CELL);
			return { pts: smooth(wobble(relax(pts, false, 2), seed + 12, 16, false), 1, false), width: 1 + Math.min(1.8, l.length / 40) };
		});
}

function buildRoads(towns: Town[], regions: Region[], between: Float32Array, owner: Int16Array, height: Float32Array): Path2[] {
	const W = Math.floor(GW / 2);
	const H = Math.floor(GH / 2);
	const N = W * H;
	const S = CELL * 2;
	const base = new Float32Array(N);
	const sea = new Uint8Array(N);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const c = y * 2 * GW + x * 2;
			sea[y * W + x] = owner[c] < 0 ? 1 : 0;
			base[y * W + x] = owner[c] < 0 ? 5.5 : 0.7 + height[c] * 9 + noise(x / 5, y / 5, 99) * 1.3;
		}
	}
	const R = regions.length;
	const jobs: { a: number; b: number; w: number }[] = [];
	const seen = new Set<number>();
	const propose = (a: number, b: number, w: number) => {
		const key = Math.min(a, b) * towns.length + Math.max(a, b);
		if (a === b || seen.has(key)) return;
		seen.add(key);
		jobs.push({ a, b, w });
	};
	for (let i = 0; i < R; i++) for (let j = 0; j < i; j++) if (between[i * R + j] > 0) propose(regions[i].capital, regions[j].capital, 1000 + between[i * R + j]);
	jobs.sort((p, q) => q.w - p.w);
	jobs.length = Math.min(jobs.length, 26);
	const ranked = towns.map((_, i) => i).sort((p, q) => towns[p].rank - towns[q].rank);
	for (const i of ranked.slice(0, 170)) {
		const t = towns[i];
		const best = t.neighbours
			.map((j) => ({ j, s: Math.hypot(towns[j].x - t.x, towns[j].y - t.y) * (towns[j].rank < t.rank ? 0.55 : 1) }))
			.sort((p, q) => p.s - q.s);
		for (const e of best.slice(0, t.kind === "capital" ? 4 : 2)) if (e.s < 420) propose(i, e.j, 500 - t.rank);
	}
	jobs.length = Math.min(jobs.length, 230);

	const used = new Uint8Array(N);
	const g = new Float32Array(N);
	const stamp = new Int32Array(N);
	const prev = new Int32Array(N);
	const step = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1];
	const out: Path2[] = [];
	jobs.forEach((job, n) => {
		const mark = n + 1;
		const at = (t: Town) => Math.min(H - 1, Math.floor(t.y / S)) * W + Math.min(W - 1, Math.floor(t.x / S));
		const from = at(towns[job.a]);
		const to = at(towns[job.b]);
		if (from === to) return;
		const tx = to % W;
		const ty = Math.floor(to / W);
		const heap = new Heap(1024);
		g[from] = 0;
		stamp[from] = mark;
		prev[from] = -1;
		heap.push(0, from);
		let ok = false;
		while (heap.size > 0) {
			const c = heap.pop();
			if (c === to) {
				ok = true;
				break;
			}
			const x = c % W;
			for (let k = 0; k < 8; k++) {
				const q = c + step[k];
				if (q < 0 || q >= N || Math.abs((q % W) - x) > 1) continue;
				const w = (k < 4 ? 1 : 1.41) * (used[q] ? 0.4 : base[q]) + (sea[q] !== sea[c] ? 7 : 0);
				const cost = g[c] + w;
				if (stamp[q] !== mark || cost < g[q]) {
					stamp[q] = mark;
					g[q] = cost;
					prev[q] = c;
					heap.push(cost + Math.hypot((q % W) - tx, Math.floor(q / W) - ty) * 0.4, q);
				}
			}
		}
		if (!ok) return;
		const cells: number[] = [];
		for (let c = to; c >= 0; c = prev[c]) cells.push(c);
		cells.reverse();
		const width = job.w >= 1000 ? 1.5 : 1;
		const point = (i: number): [number, number] => {
			if (i === 0) return [towns[job.a].x, towns[job.a].y];
			if (i === cells.length - 1) return [towns[job.b].x, towns[job.b].y];
			return [((cells[i] % W) + 0.5) * S, (Math.floor(cells[i] / W) + 0.5) * S];
		};
		let run: number[] = [];
		let runSea = false;
		const flush = () => {
			if (run.length >= 4) out.push({ pts: smooth(relax(run, false, 2), 1, false), width, sea: runSea });
			run = [];
		};
		for (let i = 1; i < cells.length; i++) {
			// Where a road already runs, share it instead of drawing it twice
			if (used[cells[i]] === 1 && used[cells[i - 1]] === 1) {
				flush();
				continue;
			}
			const isSea = sea[cells[i]] === 1 && sea[cells[i - 1]] === 1;
			if (isSea !== runSea) flush();
			runSea = isSea;
			if (run.length === 0) run.push(...point(i - 1));
			run.push(...point(i));
		}
		flush();
		for (const c of cells) used[c] = 1;
	});
	return out;
}

function placeRegionLabels(regions: Region[], towns: Town[], owner: Int16Array, coastDist: Float32Array): void {
	const best = new Float32Array(regions.length).fill(-1e9);
	const big: Town[][] = regions.map(() => []);
	for (const t of towns) if (t.kind === "capital" || t.kind === "city") big[t.region].push(t);
	for (let gy = 6; gy < GH - 6; gy += 2) {
		for (let gx = 6; gx < GW - 6; gx += 3) {
			const o = owner[gy * GW + gx];
			if (o < 0) continue;
			const r = regions[o];
			let left = gx;
			let right = gx;
			while (left > 0 && owner[gy * GW + left - 1] === o) left--;
			while (right < GW - 1 && owner[gy * GW + right + 1] === o) right++;
			const span = Math.min(gx - left, right - gx) * 2;
			const s = Math.min(span, 62) * 1.4 + Math.min(12, coastDist[gy * GW + gx]) - Math.hypot(gx * CELL - r.x, gy * CELL - r.y) * 0.05;
			let near = 0;
			for (const t of big[o]) {
				const dx = Math.abs(t.x - gx * CELL);
				const dy = Math.abs(t.y - 8 - gy * CELL);
				if (dx < 130 && dy < 44) near += (t.kind === "capital" ? 90 : 30) * (1 - dy / 50);
			}
			if (s - near > best[o]) {
				best[o] = s - near;
				r.labelX = (gx + 0.5) * CELL;
				r.labelY = (gy + 0.5) * CELL;
				r.labelW = span * CELL;
			}
		}
	}
	for (const r of regions) if (r.labelW === 0) [r.labelX, r.labelY, r.labelW] = [r.x, r.y, r.r];
}
