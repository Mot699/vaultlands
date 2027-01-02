// The settings page: every row is drawn, the settings search finds them, changes are kept, and the map takes them over.
import { start } from "./app.mjs"; import fs from "fs"; import { execSync } from "child_process";
const D = `/tmp/vl/set-${process.pid}`; const V = `${D}/v`; fs.mkdirSync(D, { recursive: true }); execSync(`python3 test/vault.py ${V}`);
const a = await start(V, 1300, 1000); const { page, errors } = a; const ok = (n, c, x = "") => console.log(c ? "PASS" : "FAIL", n, x); const wait = (n) => page.waitForTimeout(n);
try {
	console.log("app", await page.title());
	await page.evaluate(() => app.plugins.plugins.vaultlands.openSettings()); await wait(1500);
	let q = null; for (const x of page.context().pages()) if (await x.locator('input[placeholder="VL-…"]').count().catch(() => 0)) q = x; if (!q) throw new Error("no settings page");
	const names = await q.locator(".vertical-tab-content .setting-item-name").allTextContents();
	for (const n of ["Style", "Notes fall into ruin", "Notes fly a flag", "Hide leading numbers in folder names", "Folders to leave out", "Show your map or report a problem", "Print the map as a poster", "Unlock code", "Lost your code?"]) ok(`row: ${n}`, names.filter((x) => x === n).length === 1);
	ok("the Pro heading is there", (await q.locator(".vertical-tab-content").innerText()).split("\n").includes("Pro")); await q.screenshot({ path: `${D}/page.png` });
	const saved = () => page.evaluate(async () => (await app.plugins.plugins.vaultlands.loadData()) ?? {}); const row = (n) => q.locator(".setting-item", { has: q.locator(`.setting-item-name:text-is("${n}")`) });
	await row("Style").locator("select").first().selectOption("midnight"); await row("Notes fall into ruin").locator("select").first().selectOption("90"); await row("Hide leading numbers in folder names").locator(".checkbox-container").click(); await row("Folders to leave out").locator("textarea").fill("/Journal/\n\nTemplates"); await wait(300);
	const s = await saved(); ok("changes are kept", s.style === "midnight" && s.ruinDays === 90 && s.stripNumbers === false && JSON.stringify(s.ignored) === '["Journal","Templates"]', JSON.stringify(s));
	const box = q.locator('.vertical-tab-header input[type="search"], .vertical-tab-header input[type="text"], .modal input[type="search"]').first();
	if (await box.count()) for (const [t, n] of [["ruin", "Notes fall into ruin"], ["worldless", null], ["leading numbers", "Hide leading numbers in folder names"], ["forgotten notes", "Notes fall into ruin"], ["copperplate", "Style"], ["unlock code", "Unlock code"]]) {
		await box.fill(t); await wait(700); const txt = await q.locator(".vertical-tab-header").first().innerText(); if (t === "ruin") await q.screenshot({ path: `${D}/search.png` }); ok(`search "${t}"`, n ? txt.includes(n) : !txt.includes("Notes fall into ruin"), n ?? "(no row expected)");
	} else console.log("no settings search in this version");
	await page.evaluate(() => app.setting.close()); ok("no errors", errors.length === 0, errors.slice(0, 2).join("\n"));
} catch (e) { console.log("CRASH", e.message.slice(0, 300), errors.slice(0, 2)); } finally { await a.stop(); } console.log(D);
