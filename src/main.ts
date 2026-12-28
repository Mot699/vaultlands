import { Notice, Plugin, PluginSettingTab, Setting, TFolder } from "obsidian";
import caps from "../fonts/IMFeENsc28P.woff2";
import roman from "../fonts/IMFeENrm28P.woff2";
import { STYLES } from "./draw";
import { MapView, VIEW_TYPE } from "./view";

const FEEDBACK = "https://github.com/Mot699/vaultlands/issues";
// Our own page, so that the shop behind it can change without a new version of the plugin
const LOST = "https://vaultlands.jsonic.io/#lost";
const SHOP = "https://vaultlands.jsonic.io/#pro";
// SHA-256 of the unlock code. The check runs on this device and nothing is sent anywhere.
const CODE_HASH = "927daf346f16ea9f3899d7d982e4c875267ae57ab6066a85a3f5ea4e9371ebbc";

interface Settings {
	style: string;
	ruinDays: number;
	freshDays: number;
	stripNumbers: boolean;
	ignored: string[];
	code: string;
}

const DEFAULTS: Settings = { style: "parchment", ruinDays: 365, freshDays: 7, stripNumbers: true, ignored: [], code: "" };

async function digest(text: string): Promise<string> {
	const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Finds the unlock code in what was typed or pasted, even with other words, spaces or full-width letters around it. */
async function findCode(typed: string): Promise<string | null> {
	const clean = typed.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4000);
	for (const m of clean.matchAll(/(?=(VL[A-Z0-9]{16}))/g)) if ((await digest(m[1])) === CODE_HASH) return m[1];
	return null;
}

export default class VaultlandsPlugin extends Plugin {
	settings: Settings = { ...DEFAULTS };
	private pro = false;
	private fonts = new WeakMap<Document, Promise<void>>();
	private faces: [Document, FontFace][] = [];

	async onload(): Promise<void> {
		this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<Settings> | null) };
		await this.checkCode();
		this.registerView(VIEW_TYPE, (leaf) => new MapView(leaf, this));
		this.addRibbonIcon("map", "Open vault map", () => void this.openMap(""));
		this.addCommand({ id: "open", name: "Open vault map", callback: () => void this.openMap("") });
		this.addCommand({
			id: "open-folder",
			name: "Open map of the current folder",
			checkCallback: (checking) => {
				const folder = this.app.workspace.getActiveFile()?.parent;
				if (!folder || folder.isRoot()) return false;
				if (!checking) void this.openMap(folder.path);
				return true;
			},
		});
		const onMap = (id: string, name: string, run: (v: MapView) => void) =>
			this.addCommand({
				id,
				name,
				checkCallback: (checking) => {
					const view = this.app.workspace.getActiveViewOfType(MapView);
					if (view && !checking) run(view);
					return view !== null;
				},
			});
		onMap("find", "Find a note on the map", (v) => v.search());
		onMap("ruin", "Visit a ruin", (v) => v.visitRuin());
		onMap("save", "Save the map", (v) => v.save());
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (file instanceof TFolder && !file.isRoot()) menu.addItem((i) => i.setTitle("Open as map").setIcon("map").onClick(() => void this.openMap(file.path)));
			}),
		);
		this.addSettingTab(new VaultlandsSettings(this));
	}

	onunload(): void {
		for (const [doc, face] of this.faces) doc.fonts.delete(face);
	}

	isPro(): boolean {
		return this.pro;
	}

	async checkCode(): Promise<boolean> {
		this.pro = (await findCode(this.settings.code)) !== null;
		return this.pro;
	}

	/** Turns Pro on if the text holds the code. A wrong code leaves everything as it was. */
	async unlock(typed: string): Promise<boolean> {
		const code = await findCode(typed);
		if (code === null) return false;
		this.settings.code = code;
		await this.saveSettings();
		return this.checkCode();
	}

	/** Loads the map lettering into a window. Pop-out windows need their own copy. */
	fontsReady(doc: Document): Promise<void> {
		const have = this.fonts.get(doc);
		if (have) return have;
		const load = async () => {
			for (const [name, data] of [["Vaultlands Caps", caps], ["Vaultlands Roman", roman]] as const) {
				try {
					const face = await new FontFace(name, data.buffer).load();
					doc.fonts.add(face);
					this.faces.push([doc, face]);
				} catch {
					// The map still works with the system serif
				}
			}
		};
		const p = load();
		this.fonts.set(doc, p);
		return p;
	}

	async openMap(scope: string): Promise<void> {
		const { workspace } = this.app;
		const open = workspace.getLeavesOfType(VIEW_TYPE).find((l) => (l.getViewState().state?.scope ?? "") === scope);
		if (open) {
			await workspace.revealLeaf(open);
			workspace.setActiveLeaf(open, { focus: true });
			return;
		}
		const leaf = workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { scope } });
		await workspace.revealLeaf(leaf);
	}

	refreshViews(survey = false): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (!(leaf.view instanceof MapView)) continue;
			if (survey) void leaf.view.survey(false);
			else leaf.view.repaint();
		}
	}

	openShop(): void {
		window.open(SHOP);
	}

	openSettings(): void {
		const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
		setting?.open();
		setting?.openTabById(this.manifest.id);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

class VaultlandsSettings extends PluginSettingTab {
	constructor(private plugin: VaultlandsPlugin) {
		super(plugin.app, plugin);
	}

	hide(): void {
		this.plugin.refreshViews(true);
		super.hide();
	}

	display(): void {
		const { containerEl, plugin } = this;
		const s = plugin.settings;
		containerEl.empty();
		new Setting(containerEl).setName("Style").addDropdown((d) => {
			for (const st of STYLES) d.addOption(st.id, st.pro && !plugin.isPro() ? `${st.name} (Pro, preview)` : st.name);
			d.setValue(s.style).onChange(async (v) => {
				s.style = v;
				await plugin.saveSettings();
			});
		});
		const days = (name: string, desc: string, options: Record<string, string>, get: () => number, set: (n: number) => void) =>
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addDropdown((d) =>
					d
						.addOptions(options)
						.setValue(String(get()))
						.onChange(async (v) => {
							set(Number(v));
							await plugin.saveSettings();
						}),
				);
		days("Notes fall into ruin", "How long a note can go without an edit before it is drawn as a ruin.", { "90": "After 3 months", "180": "After 6 months", "365": "After a year", "730": "After 2 years", "100000": "Never" }, () => s.ruinDays, (n) => (s.ruinDays = n));
		days("Notes fly a flag", "How recently a note must have been edited to fly a flag.", { "1": "Last day", "7": "Last week", "30": "Last month", "0": "Never" }, () => s.freshDays, (n) => (s.freshDays = n));
		new Setting(containerEl)
			.setName("Hide leading numbers in folder names")
			.setDesc("Writes “01 Projects” as “Projects” on the map.")
			.addToggle((t) =>
				t.setValue(s.stripNumbers).onChange(async (v) => {
					s.stripNumbers = v;
					await plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Folders to leave out")
			.setDesc("One folder path on each line.")
			.addTextArea((t) =>
				t
					.setPlaceholder("Templates")
					.setValue(s.ignored.join("\n"))
					.onChange(async (v) => {
						s.ignored = v
							.split("\n")
							.map((l) => l.trim().replace(/^\/+|\/+$/g, ""))
							.filter((l) => l !== "");
						await plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Show your map or report a problem")
			.setDesc("Vaultlands cannot see how it is used, so a picture of your map or a line about what went wrong helps. Opens GitHub in your browser.")
			.addButton((b) => b.setButtonText("Open").onClick(() => window.open(FEEDBACK)));

		new Setting(containerEl).setName("Vaultlands Pro").setHeading();
		if (plugin.isPro()) {
			new Setting(containerEl)
				.setName("Pro is on")
				.setDesc("Print sizes, all styles and your own title are unlocked. Thank you.")
				.addButton((b) =>
					b.setButtonText("Remove code").onClick(async () => {
						s.code = "";
						await plugin.saveSettings();
						await plugin.checkCode();
						this.display();
					}),
				);
			return;
		}
		new Setting(containerEl)
			.setName("Print the map as a poster")
			.setDesc("Pro adds files for paper up to A2 at 300 dots per inch, three more styles, your own title and no credit line. It is a single payment of $6.")
			.addButton((b) => b.setButtonText("Get Pro").onClick(() => plugin.openShop()));
		let typed = "";
		const unlock = async () => {
			if (typed.trim() === "") {
				new Notice("Paste the code from the file you bought first.");
				return;
			}
			const ok = await plugin.unlock(typed);
			new Notice(ok ? "Vaultlands Pro is on." : "That code does not match. Copy it again from the file you downloaded, from VL to the last letter.");
			if (ok) this.display();
		};
		new Setting(containerEl)
			.setName("Unlock code")
			.setDesc("The code is checked on this device. Nothing is sent.")
			.addText((t) => {
				t.setPlaceholder("VL-…").onChange((v) => (typed = v));
				t.inputEl.addEventListener("keydown", (e) => {
					if (e.key === "Enter" && !e.isComposing) void unlock();
				});
			})
			.addButton((b) => b.setButtonText("Unlock").onClick(unlock));
		new Setting(containerEl)
			.setName("Lost your code?")
			.setDesc("This page shows how to get the file you bought again.")
			.addButton((b) => b.setButtonText("Get it back").onClick(() => window.open(LOST)));
	}
}
