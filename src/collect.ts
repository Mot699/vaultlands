import { App, TFile } from "obsidian";
import { NoteInfo } from "./world";

export function isIgnored(path: string, ignored: string[]): boolean {
	return ignored.some((f) => path === f || path.startsWith(f + "/"));
}

export function collectNotes(app: App, scope: string, ignored: string[]): NoteInfo[] {
	const links = app.metadataCache.resolvedLinks;
	const inScope = (f: TFile) => (scope === "" || f.path.startsWith(scope + "/")) && !isIgnored(f.path, ignored);
	return app.vault
		.getMarkdownFiles()
		.filter(inScope)
		.sort((a, b) => (a.path < b.path ? -1 : 1))
		.map((f) => ({
			path: f.path,
			title: f.basename,
			folder: f.parent && !f.parent.isRoot() ? f.parent.path : "",
			mtime: f.stat.mtime,
			links: Object.keys(links[f.path] ?? {}).filter((p) => p.endsWith(".md")),
		}));
}
