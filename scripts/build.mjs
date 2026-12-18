import { build, context } from "esbuild";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { watch } from "node:fs";
import assert from "node:assert/strict";
const json = async (f) => JSON.parse(await readFile(f, "utf8"));
const [m, p, v] = await Promise.all(
  ["manifest.json", "package.json", "versions.json"].map(json),
);
assert.equal(m.name, "Locus");
assert.equal(m.id, "locus");
assert.equal(m.version, p.version);
assert.equal(m.minAppVersion, v[m.version]);
const out = "dist/" + m.id;
await mkdir(out, { recursive: true });
const assets = ["manifest.json", "styles.css"];
const copy = (f) => copyFile(f, out + "/" + f);
await Promise.all(assets.map(copy));
const opts = {
  entryPoints: ["src/main.ts"],
  external: ["obsidian"],
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2022",
  outfile: out + "/main.js",
  logLevel: "info",
};
if (process.argv.includes("--watch")) {
  const ctx = await context(opts);
  await ctx.watch();
  for (const f of assets) watch(f, () => copy(f).catch(console.error));
} else await build(opts);
