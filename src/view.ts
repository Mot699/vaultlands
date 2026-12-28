import { FuzzySuggestModal, ItemView, Keymap, Menu, Notice, TFile, ViewStateResult, WorkspaceLeaf, debounce, setIcon, setTooltip } from "obsidian";
import type VaultlandsPlugin from "./main";
import { STYLES, Style, drawWorld, symbolScale, townSize } from "./draw";
import { CREDIT, ExportModal } from "./export";
import { collectNotes } from "./collect";
import { MAP_H, MAP_W, Town, World, buildWorld } from "./world";

export const VIEW_TYPE = "vaultlands-map";
const MAX_ZOOM = 14;

class TownSearch extends FuzzySuggestModal<number> {
	constructor(private view: MapView, private world: World) {
		super(view.app);
		this.setPlaceholder("Find a note on the map");
	}
	getItems(): number[] {
		return this.world.towns.map((_, i) => i);
	}
	getItemText(i: number): string {
		return this.world.towns[i].note.title;
	}
	onChooseItem(i: number): void {
		this.view.visit(i);
	}
}

export class MapView extends ItemView {
	private area = "";
	private world: World | null = null;
	private base!: HTMLCanvasElement;
	private top!: HTMLCanvasElement;
	private stage!: HTMLElement;
	private card!: HTMLElement;
	private empty!: HTMLElement;
	// Where the map sits: pixels for each map unit at zoom 1, zoom, and the map position of the top left corner
	private fit = 1;
	private zoom = 1;
	private ox = 0;
	private oy = 0;
	// What the base canvas currently shows
	private shown = { scale: 1, ox: 0, oy: 0 };
	private hover = -1;
	private pinned = -1;
	private pointers = new Map<number, { x: number; y: number }>();
	private moved = 0;
	private frame = 0;
	private flight = 0;
	private redrawSoon = debounce(() => this.redraw(), 140, true);
	private surveySoon = debounce(() => {
		if (this.stage?.isShown()) void this.survey(false);
		else this.stale = true;
	}, 4000, true);
	private stale = false;
	private waiting = false;
	private closed = false;

	constructor(leaf: WorkspaceLeaf, private plugin: VaultlandsPlugin) {
		super(leaf);
		this.navigation = false;
	}

	getViewType(): string {
		return VIEW_TYPE;
	}
	getDisplayText(): string {
		return this.area === "" ? "Vault map" : `Map of ${this.area.slice(this.area.lastIndexOf("/") + 1)}`;
	}
	getIcon(): string {
		return "map";
	}
	getState(): Record<string, unknown> {
		return { scope: this.area };
	}
	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const scope = (state as { scope?: unknown } | null)?.scope;
		if (typeof scope === "string" && scope !== this.area) {
			this.area = scope;
			if (this.world) await this.survey(true);
		}
		await super.setState(state, result);
		this.containerEl.querySelector(".view-header-title")?.setText(this.getDisplayText());
	}

	async onOpen(): Promise<void> {
		this.closed = false;
		const el = this.contentEl;
		el.empty();
		el.addClass("vaultlands-view");
		this.stage = el.createDiv({ cls: "vaultlands-stage" });
		this.base = this.stage.createEl("canvas", { cls: "vaultlands-base" });
		this.top = this.stage.createEl("canvas", { cls: "vaultlands-top" });
		this.card = this.stage.createDiv({ cls: "vaultlands-card" });
		this.card.hide();
		this.empty = this.stage.createDiv({ cls: "vaultlands-empty" });
		const bar = this.stage.createDiv({ cls: "vaultlands-bar" });
		const button = (icon: string, label: string, run: (e: MouseEvent) => void) => {
			const b = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
			setIcon(b, icon);
			setTooltip(b, label, { placement: "left" });
			this.registerDomEvent(b, "click", run);
		};
		button("search", "Find a note", () => this.search());
		button("plus", "Zoom in", () => this.zoomBy(1.6));
		button("minus", "Zoom out", () => this.zoomBy(1 / 1.6));
		button("maximize", "Show the whole map", () => this.whole());
		button("palette", "Style", (e) => this.styleMenu(e));
		button("landmark", "Visit a ruin", () => this.visitRuin());
		button("refresh-cw", "Draw again", () => void this.survey(true));
		button("download", "Save the map", () => this.save());

		this.registerDomEvent(this.stage, "wheel", (e) => {
			if ((e.target as HTMLElement).closest(".vaultlands-bar")) return;
			e.preventDefault();
			const box = this.stage.getBoundingClientRect();
			const amount = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
			this.zoomBy(Math.exp(-amount * (e.ctrlKey ? 0.009 : 0.0018)), e.clientX - box.left, e.clientY - box.top);
		}, { passive: false });
		this.registerDomEvent(this.top, "pointerdown", (e) => this.down(e));
		this.registerDomEvent(this.top, "pointermove", (e) => this.move(e));
		this.registerDomEvent(this.top, "pointerup", (e) => this.up(e));
		this.registerDomEvent(this.top, "pointercancel", (e) => this.pointers.delete(e.pointerId));
		this.registerDomEvent(this.top, "pointerleave", () => {
			if (this.pointers.size === 0) this.setHover(-1);
		});
		this.registerDomEvent(this.top, "contextmenu", (e) => this.context(e));
		this.registerEvent(this.app.metadataCache.on("resolved", () => this.surveySoon()));
		this.registerEvent(this.app.vault.on("delete", () => this.surveySoon()));
		this.registerEvent(this.app.vault.on("rename", () => this.surveySoon()));
		await this.plugin.fontsReady(this.contentEl.doc);
		await this.linksReady();
		if (!this.closed) await this.survey(true);
	}

	/**
	 * Right after a start Obsidian is still reading the links. A map drawn then would change shape a moment later,
	 * under the pointer, so wait until every note has been read. Give up when nothing has moved for a while.
	 */
	private async linksReady(): Promise<void> {
		const { metadataCache, vault } = this.app;
		const unread = () => vault.getMarkdownFiles().filter((f) => !(f.path in metadataCache.resolvedLinks)).length;
		let left = unread();
		if (left === 0) return;
		this.waiting = true;
		this.empty.setText("Obsidian is still reading your notes. The map comes next…");
		this.empty.show();
		for (let still = 0; left > 0 && still < 40 && !this.closed; still++) {
			await sleep(250);
			const now = unread();
			if (now !== left) still = 0;
			left = now;
		}
		this.waiting = false;
	}

	async onClose(): Promise<void> {
		this.closed = true;
		this.contentEl.win.cancelAnimationFrame(this.frame);
		this.contentEl.win.cancelAnimationFrame(this.flight);
	}

	onResize(): void {
		if (this.stale) void this.survey(false);
		else this.layout(false);
	}

	style(): Style {
		return STYLES.find((s) => s.id === this.plugin.settings.style) ?? STYLES[0];
	}

	title(): string {
		return this.area === "" ? this.app.vault.getName() : this.area.slice(this.area.lastIndexOf("/") + 1);
	}

	subtitle(): string {
		if (!this.world) return "";
		const n = this.world.stats.notes;
		const r = this.world.regions.length;
		const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
		return `${n} ${n === 1 ? "note" : "notes"} · ${r} ${r === 1 ? "realm" : "realms"} · ${date}`;
	}

	/** Reads the vault and builds the map. */
	async survey(reset: boolean): Promise<void> {
		if (this.waiting) return;
		const s = this.plugin.settings;
		this.stale = false;
		const notes = collectNotes(this.app, this.area, s.ignored);
		this.empty.toggle(notes.length === 0);
		this.pinned = -1;
		this.setHover(-1);
		if (notes.length === 0) {
			this.world = null;
			this.empty.setText("There are no notes to draw here yet.");
			this.redraw();
			return;
		}
		if (notes.length > 2000 && reset) {
			this.empty.show();
			this.empty.setText("Surveying the land…");
			await sleep(20);
		}
		this.world = buildWorld(notes, {
			now: Date.now(),
			ruinDays: s.ruinDays,
			freshDays: s.freshDays,
			rootName: this.title(),
			stripNumbers: s.stripNumbers,
			scope: this.area,
		});
		this.empty.hide();
		this.layout(reset);
	}

	private layout(reset: boolean): void {
		const w = this.stage.clientWidth;
		const h = this.stage.clientHeight;
		if (w === 0 || h === 0) return;
		const dpr = Math.min(2, this.contentEl.win.devicePixelRatio || 1);
		for (const c of [this.base, this.top]) {
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
		}
		const cx = this.ox + w / this.scale() / 2;
		const cy = this.oy + h / this.scale() / 2;
		const old = this.fit;
		// Fill the pane a little more than an exact fit, so the map is not tiny in a tall pane
		this.fit = Math.min(w / MAP_W, h / MAP_H);
		if (reset || old === 0) this.whole();
		else {
			this.ox = cx - w / this.scale() / 2;
			this.oy = cy - h / this.scale() / 2;
			this.clamp();
			this.redraw();
		}
	}

	private scale(): number {
		return this.fit * this.zoom;
	}

	private clamp(): void {
		const w = this.stage.clientWidth / this.scale();
		const h = this.stage.clientHeight / this.scale();
		this.ox = w >= MAP_W ? (MAP_W - w) / 2 : Math.min(MAP_W - w, Math.max(0, this.ox));
		this.oy = h >= MAP_H ? (MAP_H - h) / 2 : Math.min(MAP_H - h, Math.max(0, this.oy));
	}

	whole(): void {
		this.contentEl.win.cancelAnimationFrame(this.flight);
		this.zoom = 1;
		this.clamp();
		this.redraw();
	}

	private zoomBy(factor: number, px?: number, py?: number): void {
		const x = px ?? this.stage.clientWidth / 2;
		const y = py ?? this.stage.clientHeight / 2;
		const mx = this.ox + x / this.scale();
		const my = this.oy + y / this.scale();
		this.zoom = Math.min(MAX_ZOOM, Math.max(1, this.zoom * factor));
		this.ox = mx - x / this.scale();
		this.oy = my - y / this.scale();
		this.clamp();
		this.nudge();
	}

	/** Moves the picture at once and draws it sharply when the movement stops. */
	private nudge(): void {
		const k = this.scale() / this.shown.scale;
		const dx = (this.shown.ox - this.ox) * this.scale();
		const dy = (this.shown.oy - this.oy) * this.scale();
		this.base.setCssStyles({ transform: `translate(${dx}px, ${dy}px) scale(${k})` });
		this.overlay();
		this.redrawSoon();
	}

	private redraw(): void {
		const ctx = this.base.getContext("2d");
		if (!ctx || this.base.width === 0) return;
		this.base.setCssStyles({ transform: "" });
		if (!this.world) {
			ctx.clearRect(0, 0, this.base.width, this.base.height);
			this.overlay();
			return;
		}
		const dpr = this.base.width / Math.max(1, this.stage.clientWidth);
		drawWorld(ctx, this.world, {
			style: this.style(),
			scale: this.scale() * dpr,
			ox: this.ox,
			oy: this.oy,
			zoom: this.zoom * Math.max(1, Math.min(1.6, this.fit * 0.9)),
			labels: true,
			title: this.title(),
			subtitle: this.subtitle(),
			credit: CREDIT,
			frame: true,
		});
		this.shown = { scale: this.scale(), ox: this.ox, oy: this.oy };
		this.overlay();
	}

	/** Lights up the chosen town and the roads to every linked note. */
	private overlay(): void {
		const ctx = this.top.getContext("2d");
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, this.top.width, this.top.height);
		const id = this.hover >= 0 ? this.hover : this.pinned;
		const t = this.world?.towns[id];
		if (!this.world || !t) {
			this.card.hide();
			return;
		}
		const dpr = this.top.width / Math.max(1, this.stage.clientWidth);
		const s = this.scale();
		const style = this.style();
		const at = (q: Town): [number, number] => [(q.x - this.ox) * s, (q.y - this.oy) * s];
		ctx.scale(dpr, dpr);
		const [x, y] = at(t);
		ctx.strokeStyle = style.accent;
		ctx.fillStyle = style.accent;
		ctx.lineCap = "round";
		ctx.lineWidth = 1.8;
		ctx.setLineDash([1, 5]);
		for (const j of t.neighbours) {
			const [a, b] = at(this.world.towns[j]);
			const bend = Math.min(60, Math.hypot(a - x, b - y) * 0.14);
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.quadraticCurveTo((x + a) / 2, (y + b) / 2 - bend, a, b);
			ctx.stroke();
		}
		ctx.setLineDash([]);
		for (const j of t.neighbours) {
			const [a, b] = at(this.world.towns[j]);
			ctx.beginPath();
			ctx.arc(a, b, 3, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(x, y - 4, Math.max(11, 13 * townSize(t) * symbolScale(this.zoom, this.world?.towns.length ?? 0) * s), 0, Math.PI * 2);
		ctx.stroke();

		this.card.empty();
		this.card.createDiv({ cls: "vaultlands-card-title", text: t.note.title });
		const where = this.world.regions[t.region].name;
		this.card.createDiv({ cls: "vaultlands-card-line", text: `${where} · ${t.neighbours.length} ${t.neighbours.length === 1 ? "link" : "links"}` });
		const date = new Date(t.note.mtime).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
		this.card.createDiv({ cls: "vaultlands-card-line", text: `Last edited ${date}` });
		this.card.show();
		const cw = this.card.offsetWidth;
		const ch = this.card.offsetHeight;
		const left = x + 22 + cw > this.stage.clientWidth ? x - cw - 22 : x + 22;
		const topY = Math.min(this.stage.clientHeight - ch - 8, Math.max(8, y - ch / 2));
		this.card.setCssStyles({ left: `${Math.max(8, left)}px`, top: `${topY}px` });
	}

	private townAt(px: number, py: number, reach: number): number {
		if (!this.world) return -1;
		const s = this.scale();
		let best = -1;
		let bestD = reach;
		this.world.towns.forEach((t, i) => {
			const dx = (t.x - this.ox) * s - px;
			const dy = (t.y - 4 * symbolScale(this.zoom, this.world?.towns.length ?? 0) - this.oy) * s - py;
			const size = t.kind === "capital" ? 0.55 : t.kind === "city" ? 0.75 : 1;
			const d = Math.hypot(dx, dy) * size;
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		});
		return best;
	}

	private setHover(id: number): void {
		if (id === this.hover) return;
		this.hover = id;
		this.top.toggleClass("is-over-town", id >= 0);
		this.contentEl.win.cancelAnimationFrame(this.frame);
		this.frame = this.contentEl.win.requestAnimationFrame(() => this.overlay());
	}

	private down(e: PointerEvent): void {
		this.contentEl.win.cancelAnimationFrame(this.flight);
		if (e.button !== 0) return;
		this.top.setPointerCapture(e.pointerId);
		this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
		if (this.pointers.size === 1) this.moved = 0;
	}

	private move(e: PointerEvent): void {
		const was = this.pointers.get(e.pointerId);
		if (!was) {
			if (e.pointerType === "mouse") this.setHover(this.townAt(e.offsetX, e.offsetY, 15));
			return;
		}
		const now = { x: e.offsetX, y: e.offsetY };
		if (this.pointers.size === 2) {
			const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
			if (other) {
				const before = Math.hypot(was.x - other.x, was.y - other.y);
				const after = Math.hypot(now.x - other.x, now.y - other.y);
				if (before > 0) this.zoomBy(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
				this.moved += 20;
			}
		} else if (this.pointers.size === 1) {
			this.moved += Math.hypot(now.x - was.x, now.y - was.y);
			if (this.moved > 4) {
				this.hover = -1;
				this.ox -= (now.x - was.x) / this.scale();
				this.oy -= (now.y - was.y) / this.scale();
				this.clamp();
				this.nudge();
			}
		}
		this.pointers.set(e.pointerId, now);
	}

	private up(e: PointerEvent): void {
		if (!this.pointers.delete(e.pointerId) || this.moved > 4) return;
		const touch = e.pointerType !== "mouse";
		const id = this.townAt(e.offsetX, e.offsetY, touch ? 26 : 15);
		// On a touch screen the first tap shows the note and the second opens it
		if (id >= 0 && (!touch || id === this.pinned)) {
			this.openTown(id, e);
			return;
		}
		this.pinned = id;
		this.overlay();
	}

	private openTown(id: number, e: MouseEvent | null): void {
		const t = this.world?.towns[id];
		const file = t ? this.app.vault.getAbstractFileByPath(t.note.path) : null;
		if (!(file instanceof TFile)) {
			new Notice("That note has moved. Draw the map again.");
			return;
		}
		const how = e ? Keymap.isModEvent(e) : false;
		void this.app.workspace.getLeaf(how === false ? "tab" : how).openFile(file);
	}

	private context(e: MouseEvent): void {
		const id = this.townAt(e.offsetX, e.offsetY, 18);
		const t = this.world?.towns[id];
		const file = t ? this.app.vault.getAbstractFileByPath(t.note.path) : null;
		if (!file) return;
		e.preventDefault();
		const menu = new Menu();
		menu.addItem((i) => i.setTitle("Open in new tab").setIcon("file-plus").onClick(() => this.openTown(id, null)));
		this.app.workspace.trigger("file-menu", menu, file, "vaultlands", this.leaf);
		menu.showAtMouseEvent(e);
	}

	search(): void {
		if (this.world) new TownSearch(this, this.world).open();
	}

	/** Glides to a town and keeps it lit. */
	visit(id: number): void {
		const t = this.world?.towns[id];
		if (!t) return;
		this.hover = -1;
		this.pinned = id;
		const win = this.contentEl.win;
		win.cancelAnimationFrame(this.flight);
		const from = { z: this.zoom, x: this.ox + this.stage.clientWidth / this.scale() / 2, y: this.oy + this.stage.clientHeight / this.scale() / 2 };
		const goal = Math.max(this.zoom, 3.2);
		const start = win.performance.now();
		const time = win.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 750;
		const tick = (now: number) => {
			const p = Math.min(1, Math.max(0, now - start) / time);
			const q = p < 0.5 ? 2 * p * p : 1 - Math.pow(2 - 2 * p, 2) / 2;
			this.zoom = from.z * Math.pow(goal / from.z, q);
			this.ox = from.x + (t.x - from.x) * q - this.stage.clientWidth / this.scale() / 2;
			this.oy = from.y + (t.y - from.y) * q - this.stage.clientHeight / this.scale() / 2;
			this.clamp();
			this.nudge();
			if (p < 1) this.flight = win.requestAnimationFrame(tick);
		};
		this.flight = win.requestAnimationFrame(tick);
	}

	visitRuin(): void {
		const ruins = (this.world?.towns ?? []).map((t, i) => (t.kind === "ruin" ? i : -1)).filter((i) => i >= 0 && i !== this.pinned);
		if (ruins.length === 0) new Notice("There are no ruins. Every note has been touched recently.");
		else this.visit(ruins[Math.floor(Math.random() * ruins.length)]);
	}

	private styleMenu(e: MouseEvent): void {
		const menu = new Menu();
		for (const s of STYLES) {
			menu.addItem((i) =>
				i
					.setTitle(s.pro && !this.plugin.isPro() ? `${s.name} (Pro, preview)` : s.name)
					.setChecked(this.style().id === s.id)
					.onClick(async () => {
						this.plugin.settings.style = s.id;
						await this.plugin.saveSettings();
						this.plugin.refreshViews();
					}),
			);
		}
		menu.showAtMouseEvent(e);
	}

	repaint(): void {
		this.redraw();
	}

	save(): void {
		if (this.world) new ExportModal(this.plugin, this.world, this.title(), this.subtitle(), this.style()).open();
	}
}
