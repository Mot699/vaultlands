import { start } from "./app.mjs"; import fs from "fs"; import { execSync } from "child_process";
const V = "/tmp/vl/vault"; fs.rmSync(V, { recursive: true, force: true }); console.log(execSync(`python3 test/vault.py ${V}`).toString().trim(), "notes");
const a = await start(V); const { page, errors } = a; const ok = (n, c, x = "") => console.log(c ? "PASS" : "FAIL", n, x);
const shot = (n) => page.screenshot({ path: `/tmp/vl/${n}.png` });
try {
	console.log(await page.evaluate(() => [navigator.userAgent.match(/obsidian\/\S+/)?.[0], app.plugins.enabledPlugins.size]));
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:open")); await page.waitForTimeout(1800);
	const view = () => page.evaluate(() => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0].view; return { towns: v.world?.towns.length, stats: v.world?.stats, regions: v.world?.regions.map((r) => r.name), zoom: v.zoom, pinned: v.pinned, hover: v.hover, ox: v.ox }; });
	let s = await view(); ok("map drawn, every note is a town", s.towns === (await page.evaluate(() => app.vault.getMarkdownFiles().length)), JSON.stringify(s));
	await shot("o1");
	const box = await page.locator(".vaultlands-top").boundingBox();
	const at = (kind) => page.evaluate((k) => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0].view; const i = v.world.towns.findIndex((t) => t.kind === k); const t = v.world.towns[i]; const q = v.scale(); return { i, x: (t.x - v.ox) * q, y: (t.y - v.oy) * q - 3, title: t.note.title, path: t.note.path }; }, kind);
	let t = await at("capital"); await page.mouse.move(box.x + t.x, box.y + t.y); await page.waitForTimeout(250); s = await view(); ok("hover finds the capital", s.hover === t.i); ok("card shows its name", (await page.locator(".vaultlands-card-title").textContent()) === t.title); await shot("o2");
	await page.mouse.wheel(0, -900); await page.waitForTimeout(500); s = await view(); ok("wheel zooms in", s.zoom > 2, s.zoom); await shot("o3");
	const b4 = s.ox; await page.mouse.down(); await page.mouse.move(box.x + t.x - 150, box.y + t.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); s = await view(); ok("drag moves the map", s.ox > b4); ok("drag does not open a note", (await page.evaluate(() => app.workspace.getActiveFile())) === null);
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:ruin")); await page.waitForTimeout(1300); s = await view(); ok("visit a ruin", s.pinned >= 0); await shot("o4");
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:find")); await page.waitForTimeout(300); await page.keyboard.type("Trieste"); await page.waitForTimeout(300); await page.keyboard.press("Enter"); await page.waitForTimeout(1300); ok("find a note", (await page.locator(".vaultlands-card-title").textContent()) === "Trieste");
	await page.locator('[aria-label="Show the whole map"]').click(); await page.waitForTimeout(300);
	t = await at("city"); if (t.i < 0) t = await at("town"); await page.mouse.click(box.x + t.x, box.y + t.y); await page.waitForTimeout(700); ok("click opens the note", (await page.evaluate(() => app.workspace.getActiveFile()?.path)) === t.path, t.path);
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:open")); await page.waitForTimeout(500); ok("command reuses the open map", (await page.evaluate(() => app.workspace.getLeavesOfType("vaultlands-map").length)) === 1);
	// free export
	const saveBtn = () => page.locator(".modal button", { hasText: "Save to vault" });
	const files = () => page.evaluate(() => app.vault.getFiles().filter((f) => f.name.startsWith("Map of")).map((f) => [f.path, f.stat.size]));
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:save")); await page.waitForTimeout(300); await saveBtn().click(); await page.waitForTimeout(2500); ok("free picture saved", (await files()).length === 1, JSON.stringify(await files()));
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:save")); await page.waitForTimeout(300); await page.locator(".modal select:not(.is-measuring)").first().selectOption("a3"); await page.waitForTimeout(200); ok("A3 is held back without a code", (await saveBtn().count()) === 0 && (await page.locator(".modal button", { hasText: "Get Pro" }).count()) === 1); await shot("o5"); await page.keyboard.press("Escape");
	// code; on desktop the settings open in a window of their own
	const setwin = async () => { await page.evaluate(() => app.plugins.plugins.vaultlands.openSettings()); for (let i = 0; i < 20; i++) { for (const q of page.context().pages()) if (await q.locator('input[placeholder="VL-…"]').count().catch(() => 0)) return q; await page.waitForTimeout(200); } throw new Error("no settings page"); };
	const sw = await setwin(); const inp = sw.locator('input[placeholder="VL-…"]'); const unlock = sw.locator("button", { hasText: "Unlock" }); await inp.fill("VL-WRONG"); await unlock.click(); await page.waitForTimeout(300); ok("wrong code refused", !(await page.evaluate(() => app.plugins.plugins.vaultlands.isPro()))); await sw.screenshot({ path: "/tmp/vl/o6.png" }).catch(() => {});
	await inp.fill(process.env.VAULTLANDS_CODE); await unlock.click(); await page.waitForTimeout(400); ok("right code accepted", await page.evaluate(() => app.plugins.plugins.vaultlands.isPro())); await page.evaluate(() => app.setting.close()); await page.waitForTimeout(400);
	for (const [paper, fmt, sty] of [["a2", "pdf", "midnight"], ["letter", "png", "copperplate"], ["18x24", "pdf", "verdant"]]) { await page.evaluate(() => app.commands.executeCommandById("vaultlands:save")); await page.waitForTimeout(300); await page.locator(".modal select:not(.is-measuring)").nth(1).selectOption(sty); await page.locator(".modal select:not(.is-measuring)").first().selectOption(paper); await page.waitForTimeout(150); await page.locator(".modal select:not(.is-measuring)").nth(2).selectOption(fmt); const n = (await files()).length; await saveBtn().click(); for (let i = 0; i < 40 && (await files()).length === n; i++) await page.waitForTimeout(500); ok(`Pro ${paper} ${fmt} saved`, (await files()).length === n + 1); }
	console.log(JSON.stringify(await files()));
	// folder map, live update, empty folder, reload
	await page.evaluate(() => app.plugins.plugins.vaultlands.openMap("World of Aldermoor")); await page.waitForTimeout(1200); await shot("o7");
	ok("folder map", (await page.evaluate(() => app.workspace.getLeavesOfType("vaultlands-map").map((l) => [l.getDisplayText(), l.view.world.towns.length]))).some((x) => x[0] === "Map of World of Aldermoor" && x[1] === 18));
	const n0 = s.towns; await page.evaluate(async () => { await app.vault.create("Garden/Fig tree.md", "[[Apple tree]]"); }); await page.waitForTimeout(6500); await page.evaluate(() => app.plugins.plugins.vaultlands.openMap("")); await page.waitForTimeout(1200); s = await view(); ok("new note appears", s.towns === n0 + 1, `${n0} ${s.towns}`);
	await page.evaluate(async () => { await app.plugins.disablePlugin("vaultlands"); await app.plugins.enablePlugin("vaultlands"); }); await page.waitForTimeout(1200); ok("disable and enable", await page.evaluate(() => !!app.plugins.plugins.vaultlands && app.plugins.plugins.vaultlands.isPro()));
	ok("no errors", errors.length === 0, errors.slice(0, 4).join("\n"));
} catch (e) { console.log("CRASH", e.message.slice(0, 500), errors.slice(0, 5)); await shot("crash"); } finally { await a.stop(); }
