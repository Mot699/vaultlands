// The free features in the real app on this machine's own system. Used by the workflow for Windows and macOS.
import { start } from "./app.mjs"; import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync } from "child_process";
const V = fs.mkdtempSync(path.join(os.tmpdir(), "vault-")); execFileSync(process.platform === "win32" ? "python" : "python3", ["test/vault.py", V]);
let bad = 0; const ok = (n, c, x = "") => { if (!c) bad++; console.log(process.platform, c ? "PASS" : "FAIL", n, x); };
const a = await start(V); const { page, errors } = a; const view = () => page.evaluate(() => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0]?.view; return { towns: v?.world?.towns.length, zoom: v?.zoom, hover: v?.hover }; });
try {
	page.setDefaultTimeout(15000);
	// Act as if Obsidian had read only half of the links when the map opens. The map must wait, and must not change shape afterwards.
	const shape = () => page.evaluate(() => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0]?.view; return v?.world ? v.world.towns.map((t) => `${t.note.path} ${Math.round(t.x)} ${Math.round(t.y)}`).join() : ""; });
	await page.waitForFunction(() => app.vault.getMarkdownFiles().every((f) => f.path in app.metadataCache.resolvedLinks), null, { timeout: 60000 });
	await page.evaluate(() => { const links = app.metadataCache.resolvedLinks; window.held = {}; Object.keys(links).forEach((k, i) => { if (i % 2) { window.held[k] = links[k]; delete links[k]; } }); app.commands.executeCommandById("vaultlands:open"); });
	await page.waitForTimeout(2500); ok("the map waits for the links", (await shape()) === "" && (await page.locator(".vaultlands-empty").innerText()).includes("still reading"));
	await page.evaluate(() => { Object.assign(app.metadataCache.resolvedLinks, window.held); app.metadataCache.trigger("resolved"); }); await page.waitForTimeout(3000); const first = await shape(); await page.waitForTimeout(5000); ok("the map keeps its shape", first !== "" && first === (await shape()));
	ok("the map has every note", (await view()).towns === 259, JSON.stringify(await view()));
	const spot = await page.evaluate(() => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0].view; const t = v.world.towns.find((t) => t.kind === "capital"); const r = document.querySelector(".vaultlands-top").getBoundingClientRect(); return [r.left + (t.x - v.ox) * v.scale(), r.top + (t.y - v.oy) * v.scale() - 3, t.note.path]; });
	await page.mouse.move(spot[0], spot[1]); await page.waitForTimeout(400); ok("pointing finds a town", (await view()).hover >= 0); await page.screenshot({ path: "ci-map.png" });
	await page.mouse.wheel(0, -500); await page.waitForTimeout(600); ok("the wheel zooms", (await view()).zoom > 1.2); await page.locator('[aria-label="Show the whole map"]').click(); await page.waitForTimeout(600);
	await page.mouse.click(spot[0], spot[1]); await page.waitForTimeout(1200); ok("a click opens the note", (await page.evaluate(() => app.workspace.getActiveFile()?.path)) === spot[2], spot[2]);
	await page.evaluate(() => { app.commands.executeCommandById("vaultlands:open"); }); await page.waitForTimeout(900); await page.evaluate(() => { app.commands.executeCommandById("vaultlands:save"); }); await page.waitForTimeout(500); await page.locator(".modal button", { hasText: "Save to vault" }).click(); let f = []; for (let i = 0; i < 40 && !f.length; i++) { await page.waitForTimeout(500); f = fs.readdirSync(V).filter((n) => n.startsWith("Map of")); } ok("the picture is on disk", f.length === 1 && fs.statSync(path.join(V, f[0])).size > 1e6, f[0]);
	ok("no errors", errors.length === 0, errors.slice(0, 3).join("\n"));
} catch (e) { bad++; console.log("CRASH", e.message.slice(0, 400), errors.slice(0, 3)); await page.screenshot({ path: "ci-crash.png" }).catch(() => {}); } finally { await a.stop(); }
process.exit(bad ? 1 : 0);
