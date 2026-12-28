import esbuild from "esbuild";

await esbuild.build({
	entryPoints: ["src/main.ts"],
	bundle: true,
	outfile: "main.js",
	format: "cjs",
	target: "es2021",
	external: ["obsidian", "electron"],
	loader: { ".woff2": "binary" },
	minify: true,
	legalComments: "none",
	banner: {
		js: "/* Vaultlands. Source: https://github.com/Mot699/vaultlands\nIncludes the IM Fell English typefaces, copyright (c) 2010 Igino Marini (mail@iginomarini.com), SIL Open Font License 1.1: https://openfontlicense.org */",
	},
});
