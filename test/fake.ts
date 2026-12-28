import { NoteInfo, rng } from "../src/world";
const A = "Amber Quiet Iron Hollow Silver Night Winter Old Broken Hidden Salt Green Red Far Little High Stone River Paper Glass".split(" ");
const B = "Garden Engine Letters Harbour Theory Notes Method Archive Meeting Draft Ledger Compass Atlas Orchard Signal Bridge Recipe Sketch Review Index".split(" ");
export function fake(n: number, folders: string[], now: number, seed = 1): NoteInfo[] {
	const p = rng(seed); const out: NoteInfo[] = [];
	for (let i = 0; i < n; i++) {
		const f = folders[Math.floor(Math.pow(p(), 1.7) * folders.length)];
		const sub = p() < 0.5 && f ? `${f}/${B[Math.floor(p() * 6)]}` : f;
		const title = `${A[Math.floor(p() * 20)]} ${B[Math.floor(p() * 20)]}${p() < 0.4 ? " " + Math.floor(p() * 99) : ""}`;
		out.push({ path: `${sub}/${title}-${i}.md`, title, folder: sub, mtime: now - Math.pow(p(), 2.5) * 900 * 864e5, links: [] });
	}
	out.forEach((x, i) => { if (p() < 0.2) return; const k = Math.floor(p() * 4) + 1; for (let j = 0; j < k; j++) { let t = Math.floor(Math.pow(p(), 3) * n); if (p() < 0.75) for (let q = 0; q < 12 && out[t].folder.split("/")[0] !== x.folder.split("/")[0]; q++) t = Math.floor(Math.pow(p(), 2) * n); if (t !== i) x.links.push(out[t].path); } });
	return out;
}
