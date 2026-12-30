// Runs inside a WebKit browser, the engine of Obsidian on iPhone: draws maps, writes the print files and checks the code entry's text rules.
import { buildWorld } from "../src/world"; import { drawWorld, STYLES } from "../src/draw"; import { drawFile } from "../src/poster"; import { fake } from "./fake";
const world = () => { const now = Date.UTC(2026, 11, 26); return buildWorld(fake(260, ["Work", "Home", "Books", "Ideas"], now), { now, ruinDays: 365, freshDays: 7, rootName: "My Vault", stripNumbers: true, scope: "" }); };
const b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
Object.assign(window, {
	createEl: (t: string) => document.createElement(t),
	screenMap: (style: string) => { const w = world(); const c = document.querySelector("canvas")!; c.width = 1400; c.height = 990; const t = performance.now(); drawWorld(c.getContext("2d")!, w, { style: STYLES.find((s) => s.id === style)!, scale: 1400 / 1600, ox: 0, oy: 0, zoom: 1, labels: true, title: "My Vault", subtitle: "260 notes", credit: "", frame: true }); return Math.round(performance.now() - t); },
	file: async (mm: [number, number] | null, format: "png" | "pdf", style: string) => { const t = performance.now(); const f = await drawFile(world(), { mm, format, style: STYLES.find((s) => s.id === style)!, title: "My Vault", subtitle: "260 notes", credit: "" }); return { ms: Math.round(performance.now() - t), size: f.bytes.length, ext: f.ext, data: b64(f.bytes) }; },
});
