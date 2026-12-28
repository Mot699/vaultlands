// Moves the project page: node scripts/site.mjs <https address of the page> [other files that mention it]
// Then run the build and the tests. The address is in the plugin, so do this before a release.
import fs from "fs";
const [to, ...others] = process.argv.slice(2);
if (!/^https:\/\/[a-z0-9.-]+\.[a-z]+(\/[^\s"<>#?]*)?\/$/.test(to ?? "")) throw new Error("Give an https address that ends with a slash.");
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const from = manifest.authorUrl;
const files = ["manifest.json", "src/main.ts", "README.md", "docs/index.html", "test/pay.mjs", ...others];
for (const file of files) {
	const text = fs.readFileSync(file, "utf8");
	if (!text.includes(from)) throw new Error(`${file} does not mention ${from}. Nothing was changed.`);
}
for (const file of files) fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll(from, to));
// GitHub Pages serves the page at its own domain when this file is there.
const { hostname } = new URL(to);
if (hostname.endsWith("github.io")) fs.rmSync("docs/CNAME", { force: true });
else fs.writeFileSync("docs/CNAME", `${hostname}\n`);
console.log(`${from} is now ${to} in ${files.length} files`);
