import { Modal, Notice, Setting, normalizePath } from "obsidian";
import type VaultlandsPlugin from "./main";
import { STYLES, Style } from "./draw";
import { drawFile } from "./poster";
import { World } from "./world";

interface Paper {
	id: string;
	name: string;
	/** Long side and short side in millimetres; null for the free picture. */
	mm: [number, number] | null;
}

const PAPERS: Paper[] = [
	{ id: "picture", name: "Picture, 2400 pixels wide (free)", mm: null },
	{ id: "a4", name: "A4 (Pro)", mm: [297, 210] },
	{ id: "a3", name: "A3 (Pro)", mm: [420, 297] },
	{ id: "a2", name: "A2 (Pro)", mm: [594, 420] },
	{ id: "letter", name: "Letter (Pro)", mm: [279.4, 215.9] },
	{ id: "tabloid", name: "Tabloid (Pro)", mm: [431.8, 279.4] },
	{ id: "18x24", name: "18 × 24 inches (Pro)", mm: [609.6, 457.2] },
];

export const CREDIT = "Made with Vaultlands for Obsidian";

export class ExportModal extends Modal {
	private paper = "picture";
	private format: "png" | "pdf" = "pdf";
	private title: string;
	private style: Style;
	private credit = true;

	constructor(private plugin: VaultlandsPlugin, private world: World, title: string, private subtitle: string, style: Style) {
		super(plugin.app);
		this.title = title;
		this.style = style;
	}

	onOpen(): void {
		this.setTitle("Save the map");
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		const pro = this.plugin.isPro();
		contentEl.empty();
		new Setting(contentEl).setName("Size").addDropdown((d) => {
			for (const p of PAPERS) d.addOption(p.id, p.name);
			d.setValue(this.paper).onChange((v) => {
				this.paper = v;
				this.render();
			});
		});
		new Setting(contentEl).setName("Style").addDropdown((d) => {
			for (const s of STYLES) d.addOption(s.id, s.pro ? `${s.name} (Pro)` : s.name);
			d.setValue(this.style.id).onChange((v) => {
				this.style = STYLES.find((s) => s.id === v) ?? STYLES[0];
				this.render();
			});
		});
		if (this.paper !== "picture") {
			new Setting(contentEl).setName("File type").addDropdown((d) =>
				d
					.addOption("pdf", "PDF")
					.addOption("png", "PNG")
					.setValue(this.format)
					.onChange((v) => {
						this.format = v === "png" ? "png" : "pdf";
					}),
			);
		}
		if (pro) {
			new Setting(contentEl).setName("Title on the map").addText((t) => t.setValue(this.title).onChange((v) => (this.title = v)));
			new Setting(contentEl)
				.setName("Credit line")
				.setDesc("A small line in the corner that names this plugin.")
				.addToggle((t) => t.setValue(this.credit).onChange((v) => (this.credit = v)));
		}
		const needsPro = !pro && (this.paper !== "picture" || this.style.pro);
		if (needsPro) {
			contentEl.createEl("p", { text: "Print sizes, the three extra styles and your own title are part of Vaultlands Pro, a single payment of $6. Exploring the map and saving the free picture cost nothing." });
			new Setting(contentEl)
				.addButton((b) => b.setButtonText("Enter code").onClick(() => {
					this.close();
					this.plugin.openSettings();
				}))
				.addButton((b) => b.setButtonText("Get Pro").setCta().onClick(() => this.plugin.openShop()));
		} else {
			new Setting(contentEl).addButton((b) =>
				b
					.setButtonText("Save to vault")
					.setCta()
					.onClick(async () => {
						b.setDisabled(true).setButtonText("Drawing…");
						await sleep(30);
						try {
							const path = await this.save();
							this.close();
							new Notice(`Saved ${path}`);
						} catch (e) {
							new Notice(`The map could not be saved. ${e instanceof Error ? e.message : ""}`);
							b.setDisabled(false).setButtonText("Save to vault");
						}
					}),
			);
		}
	}

	private async save(): Promise<string> {
		const paper = PAPERS.find((p) => p.id === this.paper) ?? PAPERS[0];
		const { bytes, ext } = await drawFile(this.contentEl.doc, this.world, {
			mm: paper.mm,
			format: this.format,
			style: this.style,
			title: this.title,
			subtitle: this.subtitle,
			credit: this.credit ? CREDIT : "",
		});
		const safe = this.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim() || "Map";
		const { vault, fileManager } = this.app;
		const path = await fileManager.getAvailablePathForAttachment(normalizePath(`Map of ${safe}.${ext}`));
		await vault.createBinary(path, bytes.buffer);
		return path;
	}
}
