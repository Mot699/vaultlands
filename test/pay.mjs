// What a buyer does after paying, in the real app: finds the way to the shop, enters the code in all the ways people do, and gets it back when it is lost.
import { start } from "./app.mjs"; import fs from "fs"; import { execSync } from "child_process";
const phone = process.argv[2] === "phone"; const V = `/tmp/vl/vault-pay${phone ? "-p" : ""}`; fs.rmSync(V, { recursive: true, force: true }); execSync(`python3 test/vault.py ${V}`);
const code = process.env.VAULTLANDS_CODE; const note = fs.readFileSync(process.env.VAULTLANDS_FILE, "utf8");
const a = await start(V); const { page, errors } = a; const ok = (n, c, x = "") => console.log(phone ? "[phone]" : "[desktop]", c ? "PASS" : "FAIL", n, x);
const pro = () => page.evaluate(() => app.plugins.plugins.vaultlands.isPro());
const saved = () => page.evaluate(async () => (await app.plugins.plugins.vaultlands.loadData())?.code ?? "");
const settings = async () => { await page.evaluate(() => { app.plugins.plugins.vaultlands.openSettings(); }); for (let i = 0; i < 25; i++) { for (const q of page.context().pages()) if (await q.locator('.setting-item-name:text-is("Vaultlands Pro")').count().catch(() => 0)) return q; await page.waitForTimeout(200); } throw new Error("no settings page"); };
const close = async () => { await page.evaluate(() => { app.setting.close(); }); await page.waitForTimeout(300); };
try {
	if (phone) { await page.evaluate(() => { app.emulateMobile(true); }); await page.waitForTimeout(4000); await page.waitForFunction(() => window.app?.plugins?.plugins?.vaultlands, null, { timeout: 15000 }); await page.setViewportSize({ width: 412, height: 860 }).catch(() => {}); }
	const spy = (q) => q.evaluate(() => { window.opened = []; window.open = (u) => { window.opened.push(String(u)); return null; }; }); await spy(page);
	const opened = async (q) => [...(await page.evaluate(() => window.opened)), ...(q && q !== page ? await q.evaluate(() => window.opened ?? []) : [])];
	await page.evaluate(() => { app.commands.executeCommandById("vaultlands:open"); }); await page.waitForTimeout(1500); await page.evaluate(() => { app.commands.executeCommandById("vaultlands:save"); }); await page.waitForTimeout(400);
	await page.locator(".modal select:not(.is-measuring)").first().selectOption("a2"); await page.waitForTimeout(200); await page.screenshot({ path: `/tmp/vl/pay-lock${phone ? "-p" : ""}.png` });
	await page.locator(".modal button", { hasText: "Get Pro" }).click(); await page.waitForTimeout(200); ok("Get Pro leads to the shop page", (await opened()).some((u) => u === "https://vaultlands.jsonic.io/#pro"));
	await page.locator(".modal button", { hasText: "Enter code" }).click(); await page.waitForTimeout(800); let q = await settings(); if (q !== page) await spy(q);
	const box = () => q.locator('input[placeholder="VL-…"]'); const press = () => q.locator("button", { hasText: "Unlock" }).click(); const notice = async () => (await Promise.all(page.context().pages().map((x) => x.locator(".notice").allTextContents().catch(() => [])))).flat().join(" | ");
	ok("Enter code leads to the box", (await box().count()) === 1); await box().scrollIntoViewIfNeeded(); await q.screenshot({ path: `/tmp/vl/pay-set${phone ? "-p" : ""}.png` });
	await press(); await page.waitForTimeout(200); ok("empty box says what to do", (await notice()).includes("Paste the code"));
	for (const [n, t] of [["wrong code", "VL-ABCD-EFGH-12JK-LMNP"], ["code cut short", code.slice(0, -1)], ["one letter wrong", code.slice(0, -1) + (code.endsWith("A") ? "B" : "A")]]) { await box().fill(t); await press(); await page.waitForTimeout(250); ok(`${n} is refused and not kept`, !(await pro()) && (await saved()) === ""); }
	ok("the refusal says what to do", (await notice()).includes("Copy it again")); await q.locator("button", { hasText: "Get it back" }).click(); await page.waitForTimeout(200); ok("lost code leads to our help", (await opened(q)).some((u) => u === "https://vaultlands.jsonic.io/#lost"));
	const wide = [...code].map((c) => (/[A-Z0-9]/.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join("");
	for (const [n, t] of [["exact code", code], ["spaces around it", `  ${code}\u00a0 `], ["small letters", code.toLowerCase()], ["no dashes", code.replace(/-/g, "")], ["long dashes", code.replace(/-/g, "—")], ["full-width letters", wide], ["the sentence around it", `Your unlock code: ${code} (thanks)`], ["the whole file", note.replace(/\r?\n/g, " ")]]) {
		await box().fill(t); if (n === "exact code") await box().press("Enter"); else await press(); await page.waitForTimeout(350); ok(`${n} unlocks`, (await pro()) && (await saved()) !== "");
		if (n !== "the whole file") { await q.locator("button", { hasText: "Remove code" }).click(); await page.waitForTimeout(250); }
	}
	await close(); await page.evaluate(async () => { await app.plugins.disablePlugin("vaultlands"); await app.plugins.enablePlugin("vaultlands"); }); await page.waitForTimeout(800); ok("still unlocked after a restart of the plugin", await pro());
	await page.evaluate(() => { app.plugins.plugins.vaultlands.openMap(""); }); await page.waitForTimeout(1500); await page.evaluate(() => { app.commands.executeCommandById("vaultlands:save"); }); await page.waitForTimeout(400); await page.locator(".modal select:not(.is-measuring)").first().selectOption("a2"); await page.waitForTimeout(200); await page.locator(".modal button", { hasText: "Save to vault" }).click();
	const got = () => page.evaluate(() => app.vault.getFiles().filter((f) => f.name.startsWith("Map of")).map((f) => [f.path, f.stat.size])); for (let i = 0; i < 40 && !(await got()).length; i++) await page.waitForTimeout(400); ok("the buyer gets an A2 file", (await got()).length === 1, JSON.stringify(await got()));
	ok("no errors", errors.length === 0, errors.slice(0, 3).join("\n"));
} catch (e) { console.log("CRASH", e.message.slice(0, 400), errors.slice(0, 3)); await page.screenshot({ path: "/tmp/vl/pay-crash.png" }).catch(() => {}); } finally { await a.stop(); }
