import { buildWorld } from "../src/world"; import { drawWorld, STYLES } from "../src/draw"; import { fake } from "./fake";
(window as any).run = (n: number, folders: string[], styleId: string, scale: number, zoom: number, ox: number, oy: number, w: number, h: number, strip = true) => {
	const now = Date.UTC(2026, 11, 26); const t0 = performance.now();
	const world = buildWorld(fake(n, folders, now), { now, ruinDays: 365, freshDays: 7, rootName: "My Vault", stripNumbers: strip, scope: "" });
	const t1 = performance.now(); const c = document.querySelector("canvas")!; c.width = w; c.height = h;
	drawWorld(c.getContext("2d")!, world, { style: STYLES.find((s) => s.id === styleId)!, scale, ox, oy, zoom, labels: true, title: "My Vault", subtitle: `${n} notes · ${world.regions.length} realms · 26 December 2026`, credit: "Made with Vaultlands for Obsidian", frame: true });
	return [Math.round(t1 - t0), Math.round(performance.now() - t1), world.regions.map((r) => `${r.name}:${r.count}/${r.cells}/c${r.component}`).join(" "), world.roads.length, world.rivers.length, world.peaks.length, world.trees.length, JSON.stringify(world.stats)];
};
