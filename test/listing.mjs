// Takes the listing pictures in the real app: five at 1200 x 800 and two phone pictures at 900 x 1600.
import { start } from "./app.mjs"; import fs from "fs"; import { execSync } from "child_process";
const phone = process.argv[2] === "phone"; const D = `/tmp/vl/shots${phone ? "-phone" : ""}`; const V = `${D}/Commonplace`; fs.rmSync(D, { recursive: true, force: true }); execSync(`python3 test/vault.py ${V}`); fs.mkdirSync("images", { recursive: true });
const a = await start(V, 1200, 800); const { page } = a; const wait = (n) => page.waitForTimeout(n); const run = (c) => page.evaluate((c) => { app.commands.executeCommandById(c); }, c);
let cdp = null;
const shot = async (n) => { if (!cdp) return page.screenshot({ path: `images/${n}.png` }); const r = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 450, height: 800, scale: 1 } }); fs.writeFileSync(`images/${n}.png`, Buffer.from(r.data, "base64")); };
const style = (s) => page.evaluate(async (s) => { const p = app.plugins.plugins.vaultlands; p.settings.style = s; await p.saveSettings(); p.refreshViews(true); }, s);
try {
	if (phone) {
		cdp = await page.context().newCDPSession(page); await page.evaluate(() => { app.emulateMobile(true); }); await wait(4500);
		await cdp.send("Emulation.setDeviceMetricsOverride", { width: 450, height: 800, deviceScaleFactor: 2, mobile: true }); await wait(800); await run("vaultlands:open"); await wait(1800); await shot("phone-1");
		await run("vaultlands:ruin"); await wait(1800); await shot("phone-2");
	} else {
		await page.setViewportSize({ width: 1200, height: 800 }).catch(() => {}); await page.evaluate(() => { app.workspace.leftSplit.collapse(); }); await run("vaultlands:open"); await wait(1700); await shot("map");
		const at = (title) => page.evaluate((k) => { const v = app.workspace.getLeavesOfType("vaultlands-map")[0].view; const t = v.world.towns.find((t) => t.note.title === k); const q = v.scale(); const r = document.querySelector(".vaultlands-top").getBoundingClientRect(); return [r.left + (t.x - v.ox) * q, r.top + (t.y - v.oy) * q - 3]; }, title);
		let [x, y] = await at("Trieste"); await page.mouse.move(x, y); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -160); await wait(120); } await wait(700); [x, y] = await at("Trieste"); await page.mouse.move(x, y, { steps: 3 }); await wait(500); await shot("town");
		await page.mouse.move(5, 5); await page.locator('[aria-label="Show the whole map"]').click(); await style("midnight"); await wait(1200); await shot("midnight");
		await style("copperplate"); await wait(1200); await shot("copperplate"); await style("parchment"); await wait(600);
		await page.evaluate(() => { app.plugins.plugins.vaultlands.openMap("World of Aldermoor"); }); await page.mouse.move(600, 400); await wait(1700); await shot("world");
	}
} finally { await a.stop(); }
