// Runs the built plugin inside the real Obsidian desktop app.
import { chromium } from "playwright-core"; import { spawn, execSync } from "child_process"; import fs from "fs"; import os from "os"; import path from "path";
export async function start(vault, w = 1400, h = 900) {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "obs-")); const cfg = process.platform === "win32" ? path.join(home, "obsidian") : process.platform === "darwin" ? path.join(home, "data") : `${home}/.config/obsidian`; fs.mkdirSync(cfg, { recursive: true });
	fs.writeFileSync(`${cfg}/obsidian.json`, JSON.stringify({ vaults: { abcdef0123456789: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));
	const dir = `${vault}/.obsidian/plugins/vaultlands`; fs.mkdirSync(dir, { recursive: true });
	for (const f of ["main.js", "manifest.json", "styles.css"]) fs.copyFileSync(f, `${dir}/${f}`);
	fs.writeFileSync(`${vault}/.obsidian/community-plugins.json`, '["vaultlands"]');
	const port = 9300 + Math.floor(Math.random() * 500);
	// OBSIDIAN_LAUNCHER is a script that starts another build, such as the Windows one, given the vault and the port
	const own = process.env.OBSIDIAN_LAUNCHER;
	const p = own ? spawn("xvfb-run", ["-a", "-s", `-screen 0 ${w}x${h}x24`, own, vault, String(port)], { detached: true, stdio: "ignore" })
		: process.platform === "linux" ? spawn("xvfb-run", ["-a", "-s", `-screen 0 ${w}x${h}x24`, process.env.OBSIDIAN || "obsidian", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${port}`], { env: { ...process.env, HOME: home, XDG_CONFIG_HOME: `${home}/.config` }, detached: true, stdio: "ignore" })
		: spawn(process.env.OBSIDIAN, [`--remote-debugging-port=${port}`, `--user-data-dir=${cfg}`], { env: { ...process.env, APPDATA: home }, stdio: "ignore" });
	let br; for (let i = 0; i < 120 && !br; i++) { await new Promise((r) => setTimeout(r, 500)); br = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null); }
	if (!br) throw new Error("no app");
	let page; for (let i = 0; i < 100; i++) { page = br.contexts()[0].pages().find((q) => q.url().startsWith("app://")); if (page) break; await new Promise((r) => setTimeout(r, 300)); }
	page.setDefaultTimeout(4000); const errors = []; page.on("pageerror", (e) => errors.push(e.stack)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
	await page.waitForFunction(() => window.app?.workspace?.layoutReady, null, { timeout: 30000 });
	const trust = page.getByRole("button", { name: /trust author/i }); await trust.waitFor({ timeout: 6000 }).then(() => trust.click()).catch(() => {});
	await page.waitForFunction(() => window.app.plugins?.plugins?.vaultlands, null, { timeout: 15000 });
	await page.evaluate(([w, h]) => window.electronWindow?.setBounds?.({ x: 0, y: 0, width: w, height: h }), [w, h]).catch(() => {});
	await page.waitForTimeout(700); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
	return { page, errors, home, stop: async () => { await br.close().catch(() => {}); try { if (process.platform === "linux") process.kill(-p.pid); else p.kill(); } catch {} } };
}
