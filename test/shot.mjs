import { chromium } from "playwright-core"; import { build } from "esbuild"; import fs from "fs";
await build({ entryPoints: ["test/page.ts"], bundle: true, outfile: "/tmp/vl/page.js", define: {} });
const b64 = (f) => fs.readFileSync(`fonts/${f}.woff2`).toString("base64");
const html = `<style>@font-face{font-family:"Vaultlands Caps";src:url(data:font/woff2;base64,${b64("IMFeENsc28P")})}@font-face{font-family:"Vaultlands Roman";src:url(data:font/woff2;base64,${b64("IMFeENrm28P")})}body{margin:0}</style><canvas></canvas>`;
const br = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] }); const p = await br.newPage({ viewport: { width: 1600, height: 1131 } });
p.on("pageerror", (e) => console.log("ERR", e.stack)); await p.setContent(html);
await p.evaluate(() => { Object.defineProperty(document, "win", { value: { createEl: (t) => document.createElement(t) } }); return Promise.all([document.fonts.load('20px "Vaultlands Caps"'), document.fonts.load('20px "Vaultlands Roman"')]); });
await p.addScriptTag({ path: "/tmp/vl/page.js" });
for (const j of JSON.parse(process.argv[2])) { console.log(j[0], await p.evaluate((a) => window.run(...a), j.slice(1))); fs.writeFileSync(`/tmp/vl/${j[0]}.jpg`, Buffer.from((await p.evaluate(() => document.querySelector("canvas").toDataURL("image/jpeg", 0.88))).split(",")[1], "base64")); }
await br.close();
