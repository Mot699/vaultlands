// What happens over time: a folder map, a new note, off and on again. "export" as an argument draws four big files first.
import { start } from "./app.mjs"; import fs from "fs"; import { execSync } from "child_process";
const big = process.argv[2] === "export"; const V = `/tmp/vl/vault-life${big ? "-x" : ""}`; fs.rmSync(V, { recursive: true, force: true }); execSync(`python3 test/vault.py ${V}`);
const a = await start(V); const { page, errors } = a; const ok = (n, c, x = "") => console.log(big ? "[after export]" : "[plain]", c ? "PASS" : "FAIL", n, x);
const mem = () => execSync("ps -eo rss,args --sort=-rss | grep -- '--type=renderer' | grep -v grep | head -1 | cut -c1-9").toString().trim();
page.on("crash", () => console.log("renderer crashed", mem()));
try {
	await page.evaluate((c) => { const p = app.plugins.plugins.vaultlands; p.settings.code = c; return p.checkCode(); }, process.env.VAULTLANDS_CODE);
	await page.evaluate(() => app.commands.executeCommandById("vaultlands:open")); await page.waitForTimeout(1500);
	if (big) for (const paper of ["a2", "18x24", "a2", "18x24"]) { await page.evaluate(() => app.commands.executeCommandById("vaultlands:save")); await page.waitForTimeout(250); await page.locator(".modal select:not(.is-measuring)").first().selectOption(paper); const n = () => page.evaluate(() => app.vault.getFiles().filter((f) => f.name.startsWith("Map of")).length); const n0 = await n(); await page.locator(".modal button", { hasText: "Save to vault" }).click(); for (let i = 0; i < 30 && (await n()) === n0; i++) await page.waitForTimeout(400); console.log("saved", paper, "renderer KB", mem()); }
	await page.evaluate(() => app.plugins.plugins.vaultlands.openMap("World of Aldermoor")); await page.waitForTimeout(1200); await page.screenshot({ path: `/tmp/vl/life${big ? "x" : ""}.png` });
	ok("folder map", (await page.evaluate(() => app.workspace.getLeavesOfType("vaultlands-map").map((l) => [l.getDisplayText(), l.view.world.towns.length]))).some((x) => x[0] === "Map of World of Aldermoor" && x[1] === 18));
	await page.evaluate(() => app.plugins.plugins.vaultlands.openMap("")); await page.waitForTimeout(900); const n = () => page.evaluate(() => app.workspace.getLeavesOfType("vaultlands-map").map((l) => l.view.world?.towns.length)); const n0 = Math.max(...(await n()));
	await page.evaluate(async () => { await app.vault.create("Garden/Fig tree.md", "[[Apple tree]]"); }); await page.waitForTimeout(6500); ok("new note appears", Math.max(...(await n())) === n0 + 1, `${n0} ${await n()}`);
	await page.evaluate(async () => { await app.plugins.disablePlugin("vaultlands"); await app.plugins.enablePlugin("vaultlands"); }); await page.waitForTimeout(1200); ok("off and on again", await page.evaluate(() => !!app.plugins.plugins.vaultlands)); console.log("renderer KB", mem());
	ok("no errors", errors.length === 0, errors.slice(0, 4).join("\n"));
} catch (e) { console.log(big, "CRASH", e.message.slice(0, 300), errors.slice(0, 5)); } finally { await a.stop(); }
